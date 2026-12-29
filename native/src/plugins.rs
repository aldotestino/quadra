//! Readers for payslips that the app doesn't know, made by whoever has them.
//!
//! Each one is a JavaScript module that gets a PDF's text and rows. It runs in a
//! QuickJS of its own, which has no files, no network and no other modules.

use std::{
    collections::BTreeSet,
    hash::{DefaultHasher, Hash, Hasher},
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

use rquickjs::{CatchResultExt, Context, Function, Module, Runtime, Value as JsValue};
use serde_json::{Value, json};

use crate::settings;

const MEMORY: usize = 64 * 1024 * 1024;
/// For one PDF. A plugin that takes longer is stuck.
const PATIENCE: Duration = Duration::from_secs(1);

/// Asks a plugin about a PDF. It answers `null` when it's not for that plugin.
const RUN: &str = r#"(plugin, input) => {
  if (typeof plugin?.matches !== "function" || typeof plugin.read !== "function") {
    throw new Error("it has to export default an object with `matches` and `read`");
  }
  const document = JSON.parse(input);
  if (!plugin.matches(document)) return "null";
  const { country, format } = plugin;
  const answer = (reading, error) => JSON.stringify({ format, country, reading, error });
  try {
    return answer(plugin.read(document) ?? null, null);
  } catch (error) {
    return answer(null, String(error));
  }
}"#;

pub struct Plugin {
    file: String,
    source: String,
}

impl Plugin {
    pub fn load(path: &Path) -> Result<Self, String> {
        let source = std::fs::read_to_string(path).map_err(|error| format!("{}: {error}", path.display()))?;
        Ok(Self { file: name(path), source })
    }

    fn ask(&self, input: &str) -> Result<Value, String> {
        let text = |error: rquickjs::Error| error.to_string();
        let runtime = Runtime::new().map_err(text)?;
        runtime.set_memory_limit(MEMORY);
        let deadline = Instant::now() + PATIENCE;
        runtime.set_interrupt_handler(Some(Box::new(move || Instant::now() > deadline)));
        let context = Context::full(&runtime).map_err(text)?;
        let answer = context.with(|ctx| {
            let run = || -> rquickjs::Result<String> {
                let (module, evaluated) =
                    Module::declare(ctx.clone(), self.file.as_str(), self.source.as_str())?.eval()?;
                evaluated.finish::<()>()?;
                let plugin: JsValue = module.get("default")?;
                ctx.eval::<Function, _>(RUN)?.call((plugin, input))
            };
            run().catch(&ctx).map_err(|error| error.to_string().trim().to_string())
        });
        if Instant::now() > deadline {
            return Err("it takes too long".into());
        }
        serde_json::from_str(&answer?).map_err(|error| error.to_string())
    }
}

/// `BUSTE_PAGA_PLUGINS`, else a folder next to the settings.
pub fn folder() -> PathBuf {
    std::env::var_os("BUSTE_PAGA_PLUGINS").map_or_else(|| settings::beside("plugins"), PathBuf::from)
}

fn name(path: &Path) -> String {
    path.file_name().unwrap_or_default().to_string_lossy().into_owned()
}

/// The names of the plugins that are off. It's in their folder, which the window watches.
fn off_file() -> PathBuf {
    folder().join("disabled.json")
}

fn off() -> BTreeSet<String> {
    let saved = std::fs::read_to_string(off_file()).ok();
    saved.and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default()
}

/// Every plugin in the folder, by name, on or off.
fn paths() -> Vec<PathBuf> {
    let mut paths: Vec<PathBuf> = std::fs::read_dir(folder())
        .into_iter()
        .flatten()
        .filter_map(|entry| entry.ok().map(|entry| entry.path()))
        .filter(|path| {
            let hidden = path.file_name().is_none_or(|name| name.to_string_lossy().starts_with('.'));
            !hidden && path.extension().is_some_and(|extension| extension == "js")
        })
        .collect();
    paths.sort();
    paths
}

fn active_paths() -> Vec<PathBuf> {
    let off = off();
    paths().into_iter().filter(|path| !off.contains(&name(path))).collect()
}

/// What is in the folder, and whether each one is on.
pub fn installed() -> Value {
    let off = off();
    let names = paths().iter().map(|path| name(path)).collect::<Vec<_>>();
    names.into_iter().map(|file| json!({ "on": !off.contains(&file), "file": file })).collect()
}

/// A plugin's file. Only one that is in the folder, whatever the name says.
fn find(file: &str) -> Result<PathBuf, String> {
    paths().into_iter().find(|path| name(path) == file).ok_or_else(|| format!("il plugin {file} non è installato"))
}

/// Saves which plugins are off, without the ones that aren't there any more.
fn save_off(mut after: BTreeSet<String>) -> Result<(), String> {
    let names: BTreeSet<String> = paths().iter().map(|path| name(path)).collect();
    after.retain(|file| names.contains(file));
    if after == off() { Ok(()) } else { settings::write(&off_file(), &json!(after)) }
}

/// Turns a plugin on or off. Its file stays where it is.
pub fn switch(file: &str, on: bool) -> Result<(), String> {
    find(file)?;
    let mut after = off();
    if on {
        after.remove(file);
    } else {
        after.insert(file.into());
    }
    save_off(after)
}

/// Takes a plugin out of the folder with `discard`. One with its name starts on again.
pub fn remove(file: &str, discard: impl FnOnce(&Path) -> Result<(), String>) -> Result<(), String> {
    discard(&find(file)?)?;
    save_off(off())
}

/// The plugins that are on, by name.
pub fn active() -> Vec<Plugin> {
    active_paths().iter().filter_map(|path| Plugin::load(path).inspect_err(|error| eprintln!("plugin {error}")).ok()).collect()
}

/// Changes when a plugin that is on does, or when one is turned on or off, so what was read
/// before has to be read again.
pub fn stamp() -> u64 {
    let mut hasher = DefaultHasher::new();
    for path in active_paths() {
        let meta = path.metadata().ok();
        (&path, meta.as_ref().map(|meta| (meta.modified().ok(), meta.len()))).hash(&mut hasher);
    }
    hasher.finish()
}

/// Adds what the first plugin that wants this PDF reads in it, as `plugin`. The ones that
/// broke before saying whether they want it are in `pluginErrors`. `whole` is what they get.
pub fn apply(document: &mut Value, whole: &Value, plugins: &[Plugin]) {
    let input = json!({ "pages": whole["pages"], "text": whole["text"], "rows": whole["rows"] }).to_string();
    let mut errors = Vec::new();
    for plugin in plugins {
        match plugin.ask(&input) {
            Ok(Value::Null) => {}
            Ok(answer) => {
                document["plugin"] = json!({
                    "file": plugin.file,
                    "format": answer["format"],
                    "country": answer["country"],
                    "reading": answer["reading"],
                    "error": answer["error"],
                });
                break;
            }
            Err(error) => errors.push(format!("{}: {error}", plugin.file)),
        }
    }
    if !errors.is_empty() {
        document["pluginErrors"] = json!(errors);
    }
}

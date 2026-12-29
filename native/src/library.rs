//! The payslip folder: watches it, reads new files, and copies PDFs in.
//!
//! The `library` element wraps the whole window. Its events carry documents
//! to the app; its `actions` prop carries the app's requests back.

use std::{
    collections::{BTreeMap, HashSet},
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard, OnceLock, mpsc},
    time::{Duration, SystemTime},
};

use effect_gpui::{
    Custom, Emitter,
    gpui_kit::{
        AnyElement, App, AppContext as _, ClipboardItem, ExternalPaths, InteractiveElement, IntoElement, ParentElement,
        PathPromptOptions, Window,
        component::{Theme as Widgets, ThemeMode}, div,
    },
};
use notify::{RecursiveMode, Watcher};
use objc2_foundation::{NSFileManager, NSFileManagerItemReplacementOptions, NSSearchPathDirectory, NSSearchPathDomainMask, NSString, NSURL};
use serde_json::{Value, json};

use crate::{
    agents, control, daily, deel, field, menu, news, pdf, plugins,
    settings::{Settings, Theme},
    update, widget,
};

/// A file's date and size, and the plugins that it was read with.
type Stamp = (SystemTime, u64, u64);

#[derive(Default)]
struct State {
    /// The node that listens now. A hot reload replaces it.
    node: Option<u64>,
    emit: Option<Emitter>,
    dark: Option<bool>,
    settings: Settings,
    /// By path, because another folder can have a file with the same name.
    files: BTreeMap<PathBuf, (Stamp, Value)>,
    /// The installed plugins, as last told to the app.
    plugins: Option<Value>,
    handled: HashSet<u64>,
    /// A clicked notification that the app isn't ready to answer yet.
    clicked: Option<Value>,
}

fn state() -> MutexGuard<'static, State> {
    static STATE: OnceLock<Mutex<State>> = OnceLock::new();
    STATE.get_or_init(Mutex::default).lock().expect("library state poisoned")
}

pub fn emit(name: &str, payload: Value) {
    let emitter = state().emit.clone();
    if let Some(emitter) = emitter {
        emitter.emit(name, payload);
    }
}

/// Tells the app which payslip a clicked notification is about, as soon as it's ready.
pub fn open_news(about: Value) {
    let mut state = state();
    if state.emit.is_none() {
        state.clicked = Some(about);
        return;
    }
    drop(state);
    emit("news", about);
}

/// `BUSTE_PAGA_DIR`, else the folder chosen in the settings, else
/// `~/Documents/payslips`. The command line reads the same settings.
pub fn folder() -> PathBuf {
    std::env::var_os("BUSTE_PAGA_DIR")
        .map(PathBuf::from)
        .or_else(|| Settings::load().folder)
        .unwrap_or_else(|| std::env::home_dir().unwrap_or_default().join("Documents/payslips"))
}

/// Reads the payslips from another folder from now on. No file is moved.
pub fn move_to(folder: PathBuf) -> Result<(), String> {
    change_settings(|settings| settings.folder = Some(folder))?;
    request_scan(true);
    Ok(())
}

pub fn is_pdf(path: &Path) -> bool {
    let hidden = path.file_name().is_none_or(|name| name.to_string_lossy().starts_with('.'));
    !hidden && path.extension().is_some_and(|extension| extension.eq_ignore_ascii_case("pdf"))
}

pub fn pdfs(folder: &Path) -> std::io::Result<Vec<PathBuf>> {
    let mut paths: Vec<PathBuf> = std::fs::read_dir(folder)?
        .filter_map(|entry| entry.ok().map(|entry| entry.path()))
        .filter(|path| is_pdf(path))
        .collect();
    paths.sort();
    Ok(paths)
}

/// Reads new and changed files, then sends the folder's contents. Unless
/// `force` is set, nothing is sent when nothing changed.
fn scan(folder: &Path, paths: std::io::Result<Vec<PathBuf>>, force: bool) {
    let installed = plugins::installed();
    if state().plugins.replace(installed.clone()).as_ref() != Some(&installed) || force {
        emit("plugins", installed);
    }
    let paths = match paths {
        Ok(paths) => paths,
        Err(error) => {
            emit("library", json!({ "folder": folder, "error": error.to_string(), "documents": [], "unreadable": [] }));
            return;
        }
    };

    let mut known = std::mem::take(&mut state().files);
    let mut files = BTreeMap::new();
    let mut changed = force;
    // The same ones for every file, even if one is turned off in the meantime.
    let (plugins, active) = (plugins::stamp(), plugins::active());
    for path in paths {
        let Ok(meta) = path.metadata() else { continue };
        let stamp = (meta.modified().unwrap_or(SystemTime::UNIX_EPOCH), meta.len(), plugins);
        let entry = match known.remove(&path) {
            Some(entry) if entry.0 == stamp => entry,
            _ => {
                changed = true;
                (stamp, pdf::read_with(&path, &active).unwrap_or(Value::Null))
            }
        };
        files.insert(path, entry);
    }
    changed |= !known.is_empty();

    let payload = changed.then(|| {
        let documents: Vec<&Value> = files.values().map(|(_, value)| value).filter(|value| !value.is_null()).collect();
        let unreadable: Vec<_> = files
            .iter()
            .filter(|(_, (_, value))| value.is_null())
            .map(|(path, _)| path.file_name().unwrap_or_default().to_string_lossy())
            .collect();
        json!({ "folder": folder, "error": null, "documents": documents, "unreadable": unreadable })
    });
    state().files = files;
    if let Some(payload) = payload {
        emit("library", payload);
    }
}

/// Asks the folder's thread for a scan. The first call starts the thread.
fn request_scan(force: bool) {
    static SCANS: OnceLock<mpsc::Sender<bool>> = OnceLock::new();
    let sender = SCANS.get_or_init(|| {
        let (sender, scans) = mpsc::channel::<bool>();
        let changes = sender.clone();
        std::thread::Builder::new()
            .name("library".into())
            .spawn(move || {
                let watcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
                    if event.is_ok() {
                        let _ = changes.send(false);
                    }
                });
                let mut watcher = watcher.inspect_err(|error| eprintln!("cannot watch: {error}")).ok();
                let plugins = plugins::folder();
                if let Some(watcher) = watcher.as_mut().filter(|_| std::fs::create_dir_all(&plugins).is_ok()) {
                    let _ = watcher.watch(&plugins, RecursiveMode::NonRecursive);
                }
                let mut watched: Option<PathBuf> = None;
                loop {
                    let Ok(mut force) = scans.recv() else { return };
                    // Let a burst of writes settle, such as a copy in Finder.
                    while let Ok(more) = scans.recv_timeout(Duration::from_millis(250)) {
                        force |= more;
                    }
                    let folder = folder();
                    let ready = std::fs::create_dir_all(&folder);
                    if let Some(watcher) = watcher.as_mut().filter(|_| watched.as_ref() != Some(&folder)) {
                        if let Some(old) = watched.take() {
                            let _ = watcher.unwatch(&old);
                        }
                        let watching = watcher.watch(&folder, RecursiveMode::NonRecursive).is_ok();
                        watched = watching.then(|| folder.clone());
                    }
                    scan(&folder, ready.and_then(|()| pdfs(&folder)), force);
                }
            })
            .expect("failed to start the library thread");
        sender
    });
    let _ = sender.send(force);
}

/// Reads PDFs from outside the folder and offers them to the app.
pub fn offer(paths: Vec<PathBuf>) {
    std::thread::spawn(move || {
        let (mut documents, mut unreadable) = (Vec::new(), Vec::new());
        for path in paths {
            match is_pdf(&path).then(|| pdf::read(&path)).flatten() {
                Some(document) => documents.push(document),
                None => unreadable.push(path.file_name().unwrap_or_default().to_string_lossy().into_owned()),
            }
        }
        emit("offered", json!({ "documents": documents, "unreadable": unreadable }));
    });
}

pub fn trash(path: &Path) -> Result<(), String> {
    let url = NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()));
    NSFileManager::defaultManager()
        .trashItemAtURL_resultingItemURL_error(&url, None)
        .map_err(|error| error.localizedDescription().to_string())
}

/// Writes a file whole or not at all: one that was there stays as it is if this fails, and
/// passes on who can read it if it doesn't.
fn save(to: &Path, contents: &str) -> Result<(), String> {
    let url_of = |path: &Path| NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()));
    let manager = NSFileManager::defaultManager();
    let url = url_of(to);
    // macOS makes a new folder for this, on the same disk. A file beside `to` could need a
    // permission that the save dialog didn't give.
    let staging = manager
        .URLForDirectory_inDomain_appropriateForURL_create_error(
            NSSearchPathDirectory::ItemReplacementDirectory,
            NSSearchPathDomainMask::UserDomainMask,
            Some(&url),
            true,
        )
        .map_err(|error| error.localizedDescription().to_string())?;
    let staging = PathBuf::from(staging.path().ok_or("nessuna cartella temporanea")?.to_string());
    let staged = staging.join("export");
    let result = std::fs::write(&staged, contents).map_err(|error| error.to_string()).and_then(|()| {
        if !to.exists() {
            return std::fs::rename(&staged, to).map_err(|error| error.to_string());
        }
        // Unlike a rename, this keeps the old file's permissions.
        manager
            .replaceItemAtURL_withItemAtURL_backupItemName_options_resultingItemURL_error(
                &url,
                &url_of(&staged),
                None,
                NSFileManagerItemReplacementOptions::empty(),
                None,
            )
            .map_err(|error| error.localizedDescription().to_string())
    });
    let _ = std::fs::remove_dir_all(&staging);
    result
}

/// Copies `from` into the folder as `name`. A replaced file goes to the Trash.
pub fn import(from: &Path, name: &str, replace: bool) -> Result<(), String> {
    if name.contains('/') {
        return Err("nome non valido".into());
    }
    let to = folder().join(name);
    std::fs::create_dir_all(folder()).map_err(|error| error.to_string())?;
    let staged = folder().join(format!(".{name}.tmp"));
    std::fs::copy(from, &staged).map_err(|error| error.to_string())?;
    let result = (|| {
        if to.exists() {
            if !replace {
                return Err(format!("{name} esiste già"));
            }
            trash(&to)?;
        }
        std::fs::rename(&staged, &to).map_err(|error| error.to_string())
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&staged);
    } else {
        deel::settle(from);
    }
    result
}

fn change_settings(change: impl FnOnce(&mut Settings)) -> Result<(), String> {
    let mut state = state();
    change(&mut state.settings);
    state.settings.save()
}

/// Milliseconds since 1970.
fn now() -> u64 {
    SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default().as_millis() as u64
}

/// Tells the app the time now and then, so it knows when to check Deel. The
/// system's clock keeps going while the Mac sleeps.
fn tick() {
    std::thread::spawn(|| {
        loop {
            emit("clock", json!(now()));
            std::thread::sleep(Duration::from_secs(5 * 60));
        }
    });
}

fn act(id: u64, action: &Value, cx: &mut App) {
    let text = |name: &str| action.get(name).and_then(Value::as_str).unwrap_or_default().to_string();
    let done = move |result: Result<(), String>| {
        emit("done", json!({ "id": id, "error": result.err() }));
    };
    match action.get("type").and_then(Value::as_str) {
        Some("choose") => {
            let chosen = cx.prompt_for_paths(PathPromptOptions {
                files: true,
                directories: false,
                multiple: true,
                prompt: Some("Aggiungi".into()),
            });
            cx.background_spawn(async move {
                if let Ok(Ok(Some(paths))) = chosen.await {
                    offer(paths);
                }
                done(Ok(()));
            })
            .detach();
        }
        Some("choose-folder") => {
            if std::env::var_os("BUSTE_PAGA_DIR").is_some() {
                return done(Err("la cartella è decisa da BUSTE_PAGA_DIR".into()));
            }
            let chosen = cx.prompt_for_paths(PathPromptOptions {
                files: false,
                directories: true,
                multiple: false,
                prompt: Some("Scegli".into()),
            });
            cx.background_spawn(async move {
                let folder = match chosen.await {
                    Ok(Ok(Some(paths))) => paths.into_iter().next(),
                    _ => None,
                };
                done(folder.map_or(Ok(()), move_to));
            })
            .detach();
        }
        Some("import") => {
            let replace = action.get("replace").and_then(Value::as_bool).unwrap_or(false);
            done(import(Path::new(&text("from")), &text("name"), replace));
            request_scan(false);
        }
        Some("reveal") => {
            cx.reveal_path(Path::new(&text("path")));
            done(Ok(()));
        }
        Some("open") => {
            let opened = std::process::Command::new("/usr/bin/open").arg(text("path")).spawn();
            done(opened.map(|_| ()).map_err(|error| error.to_string()));
        }
        Some("copy") => {
            cx.write_to_clipboard(ClipboardItem::new_string(text("text")));
            done(Ok(()));
        }
        Some("export") => {
            let documents = std::env::home_dir().unwrap_or_default().join("Documents");
            let chosen = cx.prompt_for_new_path(&documents, Some(&text("name")));
            let contents = text("text");
            cx.background_spawn(async move {
                done(match chosen.await {
                    // The dialog has already asked before replacing a file.
                    Ok(Ok(Some(path))) => save(&path, &contents),
                    Ok(Err(error)) => Err(error.to_string()),
                    _ => Ok(()),
                });
            })
            .detach();
        }
        Some("deel-check") => {
            std::thread::spawn(move || {
                emit("deel", deel::status());
                done(Ok(()));
            });
        }
        Some("deel-import") => {
            let auto = action["auto"] == true;
            std::thread::spawn(move || {
                let result = deel::fetch(&deel::downloads(), auto);
                let failure = result.as_ref().err();
                emit(
                    "deel-imported",
                    json!({
                        "auto": auto,
                        "at": now(),
                        "error": failure.map(deel::Failure::text),
                        "lasting": failure.is_some_and(deel::Failure::lasting),
                        "fetched": result.ok(),
                    }),
                );
                done(Ok(()));
            });
        }
        Some("theme") => {
            let theme = Theme::parse(&text("theme")).unwrap_or_default();
            theme.apply(cx);
            done(change_settings(|settings| settings.theme = theme));
        }
        Some("auto-sync") => {
            let on = action["on"] == true;
            let saved = change_settings(|settings| settings.auto_sync = on);
            let notifies = state().settings.notifications;
            std::thread::spawn(move || {
                done(saved.and_then(|()| daily::set(on)));
                if on && notifies {
                    // Whoever says no knows it.
                    let _ = news::ask();
                }
            });
        }
        Some("notifications") => {
            let on = action["on"] == true;
            let saved = change_settings(|settings| settings.notifications = on);
            std::thread::spawn(move || done(saved.and_then(|()| if on { news::ask() } else { Ok(()) })));
        }
        Some("notify") => {
            let news = action["news"].clone();
            let wanted = state().settings.notifications;
            std::thread::spawn(move || {
                // The first check can end before the person allows notifications, and macOS
                // drops the ones sent until then. The window says it too, if they say no.
                let sent = if wanted { news::ask().and_then(|()| news::send(&news)) } else { Ok(()) };
                if let Err(error) = sent {
                    eprintln!("notify: {error}");
                }
                done(Ok(()));
            });
        }
        Some("hide-amounts") => {
            let on = action["on"] == true;
            done(change_settings(|settings| settings.hide_amounts = on));
        }
        Some("dismissed") => {
            let texts = crate::settings::texts(&action["texts"]);
            done(change_settings(|settings| settings.dismissed = texts));
        }
        Some("widget") => done(widget::show(&action["glance"]).map(|_| ())),
        Some("plugin") => {
            done(plugins::switch(&text("name"), action["on"] == true));
            // The app waits for it, whether or not there is something to read again.
            request_scan(true);
        }
        Some("plugin-remove") => {
            done(plugins::remove(&text("name"), trash));
            request_scan(true);
        }
        Some("agents-check") => {
            std::thread::spawn(move || {
                emit("agents", agents::status());
                done(Ok(()));
            });
        }
        Some("agent-connect") => {
            let id = text("name");
            std::thread::spawn(move || {
                let result = agents::connect(&id);
                emit("agents", agents::status());
                done(result);
            });
        }
        Some("update-check") => {
            std::thread::spawn(move || {
                emit("update", update::check());
                done(Ok(()));
            });
        }
        Some("update-install") => {
            let installed = cx.background_spawn(async { update::install() });
            cx.spawn(async move |cx| match installed.await {
                Ok(()) => cx.update(|cx| cx.restart()),
                Err(error) => {
                    emit("update", json!({ "current": update::current(), "found": null, "error": error }));
                    done(Ok(()));
                }
            })
            .detach();
        }
        Some("decline") => {
            deel::settle(Path::new(&text("from")));
            done(Ok(()));
        }
        _ => done(Err("azione sconosciuta".into())),
    }
}

/// The `library` element.
pub fn element(custom: Custom<'_>, window: &mut Window, cx: &mut App) -> AnyElement {
    let (first, connected, recolored, dark, settings) = {
        let mut state = state();
        let first = state.node.is_none();
        if first {
            state.settings = Settings::load();
        }
        let settings = state.settings.clone();
        let dark = settings.theme.is_dark(window);
        let connected = state.node != Some(custom.record.id);
        if connected {
            state.node = Some(custom.record.id);
            state.emit = Some(custom.emit.clone());
            state.handled.clear();
        }
        let recolored = state.dark.replace(dark) != Some(dark);
        (first, connected, recolored, dark, settings)
    };
    if first {
        window.observe_window_appearance(|window, _| window.refresh()).detach();
        settings.theme.apply(cx);
        // Left by an import that was never confirmed.
        let _ = std::fs::remove_dir_all(deel::downloads());
        menu::install(cx);
        control::listen();
        tick();
        std::thread::spawn(|| {
            if let Err(error) = widget::renew() {
                eprintln!("widget: {error}");
            }
        });
        if settings.auto_sync {
            // Turned on before there were notifications, or the app has moved.
            std::thread::spawn(move || {
                if let Err(error) = daily::set(true) {
                    eprintln!("daily check: {error}");
                }
                if settings.notifications {
                    let _ = news::ask();
                }
            });
        }
    }
    if recolored {
        Widgets::change(if dark { ThemeMode::Dark } else { ThemeMode::Light }, Some(window), cx);
        field::color_selection(cx);
    }
    if connected || recolored {
        custom.emit.emit("appearance", json!(dark));
    }
    if connected {
        custom.emit.emit("settings", settings.json());
        let clicked = state().clicked.take();
        if let Some(about) = clicked {
            custom.emit.emit("news", about);
        }
        request_scan(true);
    }

    if let Some(status) = custom.record.prop("status") {
        control::publish(status);
    }
    for action in custom.record.prop("actions").and_then(Value::as_array).into_iter().flatten() {
        let Some(id) = action.get("id").and_then(Value::as_u64) else { continue };
        if state().handled.insert(id) {
            act(id, action, cx);
        }
    }

    custom
        .style(div())
        .id(custom.id)
        .on_drop(|paths: &ExternalPaths, _, _| offer(paths.paths().to_vec()))
        .children(custom.children)
        .into_any_element()
}

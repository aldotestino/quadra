//! Updates the app from its releases on GitHub.
//!
//! The repository is private, so GitHub's own command downloads them with the
//! person's login, which never passes through here.

#[cfg(target_os = "macos")]
#[path = "update/mac.rs"]
mod here;
#[cfg(windows)]
#[path = "update/windows.rs"]
mod here;

pub use here::{current, install, installed, restart};

use std::{
    ffi::{OsStr, OsString},
    path::{Path, PathBuf},
    process::Command,
    time::Duration,
};

use serde_json::{Value, json};

use crate::deel::{Failure, find, run, search_path};

#[cfg(target_os = "macos")]
pub const SITE: &str = "https://github.com/aldotestino/buste-paga";
#[cfg(target_os = "macos")]
pub const RELEASES: &str = "https://github.com/aldotestino/buste-paga/releases";
const REPOSITORY: &str = "github.com/aldotestino/buste-paga";
/// The end of the name of what a release has for this system. See `scripts/dmg.sh` and
/// `scripts/installer.iss`.
pub const IMAGE: &str = if cfg!(windows) { "-x64-setup.exe" } else { "-arm64.dmg" };

const PATIENCE: Duration = Duration::from_secs(60);
/// For the download, which is tens of MB.
const LONG_PATIENCE: Duration = Duration::from_secs(15 * 60);

/// What to tell the person when GitHub's command fails.
fn explain(failure: &Failure) -> String {
    let says = |texts: &[&str]| texts.iter().any(|text| failure.message.contains(text));
    if failure.code == "timeout" || says(&["dial tcp", "error connecting", "githubstatus.com"]) {
        "GitHub non risponde. Controlla la connessione e riprova.".into()
    } else if says(&["gh auth login", "GH_TOKEN"]) {
        "Per aggiornare l'app accedi a GitHub: scrivi «gh auth login» nel Terminale, poi riprova.".into()
    } else if says(&["release not found", "HTTP 404", "Could not resolve to a Repository"]) {
        "Il tuo account GitHub non può vedere le versioni di Buste Paga.".into()
    } else {
        format!("GitHub: {}", failure.message)
    }
}

/// The three numbers of a version such as `v1.2.3`.
fn numbers(version: &str) -> Option<[u32; 3]> {
    let parts: Vec<u32> =
        version.trim_start_matches('v').split('.').map(|part| part.parse().ok()).collect::<Option<_>>()?;
    parts.try_into().ok()
}

pub fn is_newer(version: &str, than: &str) -> bool {
    matches!((numbers(version), numbers(than)), (Some(version), Some(than)) if version > than)
}

#[derive(Debug, PartialEq)]
pub struct Release {
    pub version: String,
    pub url: String,
    /// The name of its disk image, or of its installer on Windows, and its SHA-256.
    pub image: String,
    pub sha256: String,
}

/// The `gh` command.
pub struct Cli {
    pub program: PathBuf,
    pub path: OsString,
}

impl Cli {
    fn find() -> Result<Self, String> {
        let path = search_path();
        let program = find(&path, "gh").ok_or(
            if cfg!(windows) {
                "Per aggiornare l'app serve la CLI di GitHub: scrivi «winget install GitHub.cli» nel Terminale, poi «gh auth login» in uno nuovo, e riprova."
            } else {
                "Per aggiornare l'app serve la CLI di GitHub: scrivi «brew install gh» e «gh auth login» nel Terminale, poi riprova."
            },
        )?;
        Ok(Self { program, path })
    }

    fn call(&self, arguments: &[&str], patience: Duration) -> Result<Vec<u8>, String> {
        let mut command = Command::new(&self.program);
        command.args(arguments).args(["--repo", REPOSITORY]).env("PATH", &self.path).env("GH_NO_UPDATE_NOTIFIER", "1");
        run(&mut command, "", patience).map_err(|failure| explain(&failure))
    }

    pub fn latest(&self) -> Result<Release, String> {
        let reply = self.call(&["release", "view", "--json", "tagName,url,assets"], PATIENCE)?;
        let reply: Value = serde_json::from_slice(&reply).unwrap_or_default();
        let text = |value: &Value| value.as_str().map(str::to_string);
        let release = || {
            let image = reply["assets"]
                .as_array()?
                .iter()
                .find(|asset| asset["name"].as_str().is_some_and(|name| name.ends_with(IMAGE)))?;
            let version = text(&reply["tagName"])?.trim_start_matches('v').to_string();
            numbers(&version)?;
            Some(Release {
                version,
                url: text(&reply["url"])?,
                image: text(&image["name"])?,
                sha256: image["digest"].as_str()?.strip_prefix("sha256:")?.to_string(),
            })
        };
        release().ok_or_else(|| format!(
                "L'ultima versione su GitHub non ha {} da scaricare.",
                if cfg!(windows) { "un programma di installazione" } else { "un'immagine disco" }
            ))
    }

    fn download(&self, release: &Release, to: &Path) -> Result<PathBuf, String> {
        let tag = format!("v{}", release.version);
        let folder = to.to_string_lossy();
        self.call(&["release", "download", &tag, "--pattern", &release.image, "--dir", &folder], LONG_PATIENCE)?;
        let image = to.join(&release.image);
        if here::sha256(&image)? != release.sha256 {
            return Err("Il file scaricato non è quello pubblicato. Riprova.".into());
        }
        Ok(image)
    }
}

/// Runs one of the system's commands.
fn tool(program: impl AsRef<OsStr>, arguments: &[&str]) -> Result<Vec<u8>, String> {
    let program = Path::new(program.as_ref());
    run(Command::new(program).args(arguments), "", PATIENCE * 5).map_err(|failure| {
        let name = program.file_name().unwrap_or_default().to_string_lossy();
        let said = if failure.code == "timeout" { "non risponde" } else { &failure.message };
        format!("{name}: {said}")
    })
}

/// The version that is running and the latest one, when that's newer.
pub fn check() -> Value {
    let current = current().unwrap_or_default();
    let latest = installed().and_then(|_| Cli::find()?.latest());
    let (found, error) = match latest {
        Ok(release) if is_newer(&release.version, &current) => {
            (json!({ "version": release.version, "url": release.url }), None)
        }
        Ok(_) => (Value::Null, None),
        Err(error) => (Value::Null, Some(error)),
    };
    json!({ "current": current, "found": found, "error": error })
}

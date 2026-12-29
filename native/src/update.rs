//! Updates the app from its releases on GitHub.
//!
//! The repository is private, so GitHub's own command downloads them with the
//! person's login, which never passes through here.

use std::{
    ffi::OsString,
    path::{Path, PathBuf},
    process::Command,
    time::Duration,
};

use objc2_foundation::{
    NSBundle, NSFileManager, NSFileManagerItemReplacementOptions, NSSearchPathDirectory, NSSearchPathDomainMask,
    NSString, NSURL, ns_string,
};
use serde_json::{Value, json};

use crate::deel::{Failure, find, run, search_path};

pub const SITE: &str = "https://github.com/aldotestino/buste-paga";
pub const RELEASES: &str = "https://github.com/aldotestino/buste-paga/releases";
const REPOSITORY: &str = "github.com/aldotestino/buste-paga";
/// The end of the disk image's name. See `scripts/dmg.sh`.
const IMAGE: &str = "-arm64.dmg";

const PATIENCE: Duration = Duration::from_secs(60);
/// For the download, which is about 60 MB.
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
    /// The disk image's name and its SHA-256.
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
            "Per aggiornare l'app serve la CLI di GitHub: scrivi «brew install gh» e «gh auth login» nel Terminale, poi riprova.",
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
        release().ok_or_else(|| "L'ultima versione su GitHub non ha un'immagine disco da scaricare.".into())
    }

    fn download(&self, release: &Release, to: &Path) -> Result<PathBuf, String> {
        let tag = format!("v{}", release.version);
        let folder = to.to_string_lossy();
        self.call(&["release", "download", &tag, "--pattern", &release.image, "--dir", &folder], LONG_PATIENCE)?;
        let image = to.join(&release.image);
        let sum = tool("/usr/bin/shasum", &["-a", "256", &image.to_string_lossy()])?;
        if String::from_utf8_lossy(&sum).split_whitespace().next() != Some(release.sha256.as_str()) {
            return Err("Il file scaricato non è quello pubblicato. Riprova.".into());
        }
        Ok(image)
    }
}

/// Runs one of the system's commands.
fn tool(program: &str, arguments: &[&str]) -> Result<Vec<u8>, String> {
    run(Command::new(program).args(arguments), "", PATIENCE * 5).map_err(|failure| {
        let name = program.rsplit('/').next().unwrap_or(program);
        let said = if failure.code == "timeout" { "non risponde" } else { &failure.message };
        format!("{name}: {said}")
    })
}

fn version_of(bundle: &NSBundle) -> Option<String> {
    let version = bundle.objectForInfoDictionaryKey(ns_string!("CFBundleShortVersionString"))?;
    Some(version.downcast::<NSString>().ok()?.to_string())
}

/// The version that is running, or `None` outside the packaged app.
pub fn current() -> Option<String> {
    version_of(&NSBundle::mainBundle())
}

/// Where the app is, if it can be replaced there.
pub fn installed() -> Result<PathBuf, String> {
    let path = PathBuf::from(NSBundle::mainBundle().bundlePath().to_string());
    if path.extension().is_none_or(|extension| extension != "app") {
        return Err("Gli aggiornamenti funzionano solo nell'app installata.".into());
    }
    // macOS runs a downloaded app from a read-only copy until it's moved.
    if path.starts_with("/Volumes") || path.components().any(|part| part.as_os_str() == "AppTranslocation") {
        return Err("Sposta Buste Paga nella cartella Applicazioni, poi riprova.".into());
    }
    Ok(path)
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

fn url(path: &Path) -> objc2::rc::Retained<NSURL> {
    NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()))
}

/// Copies the app out of its disk image into `to`, and makes sure it's whole.
fn unpack(image: &Path, version: &str, to: &Path) -> Result<PathBuf, String> {
    let (volume, app) = (to.join("volume"), to.join("Buste Paga.app"));
    let (from, mount) = (volume.join("Buste Paga.app"), volume.to_string_lossy());
    tool("/usr/bin/hdiutil", &["attach", "-nobrowse", "-readonly", "-mountpoint", &mount, &image.to_string_lossy()])?;
    let copied = tool("/usr/bin/ditto", &[&from.to_string_lossy(), &app.to_string_lossy()]);
    // Left mounted, it would only be in the way until the Mac restarts.
    let _ = tool("/usr/bin/hdiutil", &["detach", "-force", &mount]);
    copied?;

    tool("/usr/bin/codesign", &["--verify", "--deep", "--strict", &app.to_string_lossy()])?;
    let bundle = NSBundle::bundleWithPath(&NSString::from_str(&app.to_string_lossy()));
    if bundle.and_then(|bundle| version_of(&bundle)).as_deref() != Some(version) {
        return Err(format!("L'app scaricata non è la versione {version}."));
    }
    Ok(app)
}

/// Replaces the app with its latest version. It has to restart afterwards. Until
/// the new one is ready, the old one stays as it is.
pub fn install() -> Result<(), String> {
    let app = installed()?;
    let cli = Cli::find()?;
    let release = cli.latest()?;
    let files = NSFileManager::defaultManager();
    // On the same disk as the app, so that the two can be swapped.
    let work = files
        .URLForDirectory_inDomain_appropriateForURL_create_error(
            NSSearchPathDirectory::ItemReplacementDirectory,
            NSSearchPathDomainMask::UserDomainMask,
            Some(&url(&app)),
            true,
        )
        .map_err(|error| error.localizedDescription().to_string())?;
    let work = PathBuf::from(work.path().ok_or("cartella temporanea non valida")?.to_string());

    let result = cli.download(&release, &work).and_then(|image| unpack(&image, &release.version, &work)).and_then(
        |new| {
            files
                .replaceItemAtURL_withItemAtURL_backupItemName_options_resultingItemURL_error(
                    &url(&app),
                    &url(&new),
                    None,
                    NSFileManagerItemReplacementOptions::UsingNewMetadataOnly,
                    None,
                )
                .map_err(|error| error.localizedDescription().to_string())
        },
    );
    let _ = std::fs::remove_dir_all(&work);
    result
}

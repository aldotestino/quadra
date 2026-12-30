use std::path::{Path, PathBuf};

use effect_gpui::gpui_kit::App;
use objc2::rc::Retained;
use objc2_foundation::{
    NSBundle, NSFileManager, NSFileManagerItemReplacementOptions, NSSearchPathDirectory, NSSearchPathDomainMask,
    NSString, NSURL, ns_string,
};

use super::{Cli, tool};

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
        return Err("Sposta Quadra nella cartella Applicazioni, poi riprova.".into());
    }
    // Opened from a link, as the one that `renamed.rs` leaves, what is replaced is the app.
    Ok(path.canonicalize().unwrap_or(path))
}

fn url(path: &Path) -> Retained<NSURL> {
    NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()))
}

/// Copies the app out of its disk image into `to`, and makes sure it's whole.
fn unpack(image: &Path, version: &str, to: &Path) -> Result<PathBuf, String> {
    let (volume, app) = (to.join("volume"), to.join("Quadra.app"));
    let (from, mount) = (volume.join("Quadra.app"), volume.to_string_lossy());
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

/// Opens the version that took this one's place.
pub fn restart(cx: &mut App) {
    cx.restart();
}

pub fn sha256(file: &Path) -> Result<String, String> {
    let sum = tool("/usr/bin/shasum", &["-a", "256", &file.to_string_lossy()])?;
    Ok(String::from_utf8_lossy(&sum).split_whitespace().next().unwrap_or_default().into())
}

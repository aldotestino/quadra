//! What the widget shows. `native/widget/Widget.swift` draws it, from a file that it
//! can read outside its sandbox.

#[cfg(target_os = "macos")]
use std::{
    ffi::{CString, c_char, c_int, c_void},
    path::Path,
    process::Command,
    time::Duration,
};

use serde_json::Value;
#[cfg(target_os = "macos")]
use serde_json::json;

#[cfg(target_os = "macos")]
use crate::{deel::run, settings, update};

#[cfg(target_os = "macos")]
unsafe extern "C" {
    fn dlopen(path: *const c_char, mode: c_int) -> *mut c_void;
    fn dlsym(library: *mut c_void, name: *const c_char) -> *mut c_void;
}
#[cfg(target_os = "macos")]
const RTLD_NOW: c_int = 2;

/// Asks macOS to draw the widget again. Only Swift can, and only from the app's own
/// executable, so the packaged app has a library for it: `native/widget/Reload.swift`.
#[cfg(target_os = "macos")]
fn reload() {
    let library = std::env::current_exe()
        .ok()
        .and_then(|program| Some(program.parent()?.parent()?.join("Frameworks/libreload.dylib")))
        .filter(|library| library.is_file())
        .and_then(|library| CString::new(library.to_string_lossy().as_bytes()).ok());
    let Some(library) = library else { return };
    // SAFETY: both strings end with a zero, and the function takes and returns nothing.
    unsafe {
        let library = dlopen(library.as_ptr(), RTLD_NOW);
        if library.is_null() {
            return;
        }
        let function = dlsym(library, c"reload_widget".as_ptr());
        if !function.is_null() {
            std::mem::transmute::<*mut c_void, extern "C" fn()>(function)();
        }
    }
}

/// Which of the command line's two glances to show: the one with its figures, or the one
/// without them while the app hides them. None leaves the widget as it is, when a command
/// that doesn't know about hiding sends only the first.
pub fn pick(plain: Value, hidden: Option<Value>, hides: bool) -> Option<Value> {
    if hides { hidden } else { Some(plain) }
}

/// Changes what the widget shows. Returns whether it was different, because macOS limits
/// how often it's drawn again. `News.ts` has the shape of `glance`.
#[cfg(target_os = "macos")]
pub fn show(glance: &Value) -> Result<bool, String> {
    let path = settings::beside("widget.json");
    let shown = std::fs::read(&path).ok().and_then(|text| serde_json::from_slice::<Value>(&text).ok());
    if shown.as_ref() == Some(glance) {
        return Ok(false);
    }
    settings::write(&path, glance)?;
    reload();
    Ok(true)
}

/// There are none on Windows.
#[cfg(windows)]
pub fn show(_: &Value) -> Result<bool, String> {
    Ok(false)
}

/// Makes macOS take the widgets from this version, the first time it opens. The process that
/// draws them outlives an update: macOS asks the old one which widgets there are, keeps that
/// answer for the new version, and refuses what it draws. It takes a few seconds.
#[cfg(target_os = "macos")]
pub fn renew() -> Result<(), String> {
    let (Ok(app), Some(version)) = (update::installed(), update::current()) else { return Ok(()) };
    let widget = app.join("Contents/PlugIns/BustePagaWidget.appex");
    let path = settings::beside("widget-version.json");
    if !widget.is_dir() || !is_new(&path, &version) {
        return Ok(());
    }
    // It fails when there is none, which is fine.
    let _ = call("/usr/bin/pkill", &["-x", "BustePagaWidget"]);
    let widget = widget.to_string_lossy();
    // Only taking the widgets away makes macOS forget them. They stay on the desktop.
    let _ = call("/usr/bin/pluginkit", &["-r", &widget]);
    // Added back at once, they can be missed.
    std::thread::sleep(Duration::from_secs(3));
    call("/usr/bin/pluginkit", &["-a", &widget])?;
    settings::write(&path, &json!(version))
}

/// Makes macOS forget the widgets of an app that isn't in `app` anymore. `renew` has it take
/// them from the new place.
#[cfg(target_os = "macos")]
pub fn moved(app: &Path) {
    let _ = std::fs::remove_file(settings::beside("widget-version.json"));
    let _ = call("/usr/bin/pluginkit", &["-r", &app.join("Contents/PlugIns/BustePagaWidget.appex").to_string_lossy()]);
}

/// Whether `version` isn't the one written in `path`.
#[cfg(target_os = "macos")]
pub fn is_new(path: &Path, version: &str) -> bool {
    let known = std::fs::read(path).ok().and_then(|text| serde_json::from_slice::<Value>(&text).ok());
    known != Some(json!(version))
}

#[cfg(target_os = "macos")]
fn call(program: &str, arguments: &[&str]) -> Result<(), String> {
    run(Command::new(program).args(arguments), "", Duration::from_secs(15))
        .map(|_| ())
        .map_err(|failure| format!("{program}: {}", failure.message))
}

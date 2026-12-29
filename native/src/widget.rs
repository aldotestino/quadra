//! What the widget shows. `native/widget/Widget.swift` draws it, from a file that it
//! can read outside its sandbox.

use std::ffi::{CString, c_char, c_int, c_void};

use serde_json::Value;

use crate::settings;

unsafe extern "C" {
    fn dlopen(path: *const c_char, mode: c_int) -> *mut c_void;
    fn dlsym(library: *mut c_void, name: *const c_char) -> *mut c_void;
}
const RTLD_NOW: c_int = 2;

/// Asks macOS to draw the widget again. Only Swift can, and only from the app's own
/// executable, so the packaged app has a library for it: `native/widget/Reload.swift`.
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

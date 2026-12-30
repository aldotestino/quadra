//! What each system does in its own way.

#[cfg(target_os = "macos")]
#[path = "system/mac.rs"]
mod here;
#[cfg(windows)]
#[path = "system/windows.rs"]
mod here;

pub use here::*;

/// A variable of the app's: `QUADRA_DIR` for `DIR`, or `BUSTE_PAGA_DIR`, as it was called
/// before the app's new name.
pub fn variable(name: &str) -> Option<std::ffi::OsString> {
    ["QUADRA", "BUSTE_PAGA"].iter().find_map(|app| std::env::var_os(format!("{app}_{name}")))
}

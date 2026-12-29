//! What each system does in its own way.

#[cfg(target_os = "macos")]
#[path = "system/mac.rs"]
mod here;
#[cfg(windows)]
#[path = "system/windows.rs"]
mod here;

pub use here::*;

//! A release's installer replaces the app. It waits for this one to close, and opens the new
//! one: see `scripts/installer.iss`.

use std::{
    path::{Path, PathBuf},
    process::Command,
};

use effect_gpui::gpui_kit::App;
use serde_json::Value;

use super::{Cli, tool};
use crate::system;

fn folder() -> Option<PathBuf> {
    Some(std::env::current_exe().ok()?.parent()?.to_path_buf())
}

/// The version that is running, or `None` outside the packaged app.
pub fn current() -> Option<String> {
    let config = std::fs::read(folder()?.join("app").join("effect-gpui.json")).ok()?;
    Some(serde_json::from_slice::<Value>(&config).ok()?["version"].as_str()?.into())
}

/// Where the app is, if the installer put it there.
pub fn installed() -> Result<PathBuf, String> {
    folder()
        .filter(|folder| folder.join("unins000.exe").is_file())
        .ok_or_else(|| "Gli aggiornamenti funzionano solo nell'app installata.".into())
}

/// The second line is the sum, and the others are in the system's language.
pub fn sha256(file: &Path) -> Result<String, String> {
    let sum = tool(system::tool("certutil.exe"), &["-hashfile", &file.to_string_lossy(), "SHA256"])?;
    Ok(String::from_utf8_lossy(&sum).lines().nth(1).unwrap_or_default().replace(char::is_whitespace, ""))
}

/// Downloads the latest version and starts its installer. The app has to close afterwards.
pub fn install() -> Result<(), String> {
    installed()?;
    let cli = Cli::find()?;
    let release = cli.latest()?;
    // Only one is ever kept: the installer can't delete itself.
    let work = std::env::temp_dir().join("buste-paga-update");
    let _ = std::fs::remove_dir_all(&work);
    system::private_folder(&work).map_err(|error| error.to_string())?;
    let setup = cli.download(&release, &work)?;
    Command::new(setup)
        .args(["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART"])
        .arg(format!("/UPDATES={}", std::process::id()))
        .spawn()
        .map(|_| ())
        .map_err(|error| error.to_string())
}

/// Makes room for the installer, which opens the app again.
pub fn restart(cx: &mut App) {
    cx.quit();
}

//! Looks for new payslips on Deel once a day, even while the app is closed.
//!
//! macOS runs it, from a file in `~/Library/LaunchAgents`. `SMAppService` would keep that
//! file inside the app, but without a developer's signature it stops at every update.

use std::{
    os::unix::fs::MetadataExt,
    path::{Path, PathBuf},
    process::Command,
    time::Duration,
};

use crate::{deel::run, update};

const LABEL: &str = "ai.aldotestino.buste-paga.daily";

/// Runs at 10, or when the Mac wakes up after that.
pub fn agent(app: &Path) -> String {
    let program = app.join("Contents/MacOS/Buste Paga").to_string_lossy().replace('&', "&amp;").replace('<', "&lt;");
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>Label</key>
	<string>{LABEL}</string>
	<key>AssociatedBundleIdentifiers</key>
	<string>ai.aldotestino.buste-paga</string>
	<key>ProgramArguments</key>
	<array>
		<string>{program}</string>
		<string>background</string>
	</array>
	<key>StartCalendarInterval</key>
	<dict>
		<key>Hour</key>
		<integer>10</integer>
		<key>Minute</key>
		<integer>0</integer>
	</dict>
</dict>
</plist>
"#
    )
}

fn launchctl(arguments: &[&str]) -> Result<(), String> {
    run(Command::new("/bin/launchctl").args(arguments), "", Duration::from_secs(15))
        .map(|_| ())
        .map_err(|failure| format!("launchctl: {}", failure.message))
}

/// Turns the daily check on or off. Outside the packaged app there's nothing to run.
pub fn set(on: bool) -> Result<(), String> {
    let Ok(app) = update::installed() else { return Ok(()) };
    let home = std::env::home_dir().ok_or("cartella utente sconosciuta")?;
    let user = home.metadata().map_err(|error| error.to_string())?.uid();
    let (domain, service) = (format!("gui/{user}"), format!("gui/{user}/{LABEL}"));
    let file: PathBuf = home.join("Library/LaunchAgents").join(format!("{LABEL}.plist"));
    let agent = agent(&app);

    let loaded = launchctl(&["print", &service]).is_ok();
    if on && loaded && std::fs::read_to_string(&file).is_ok_and(|known| known == agent) {
        return Ok(());
    }
    if loaded {
        launchctl(&["bootout", &service])?;
    }
    if !on {
        return match std::fs::remove_file(&file) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(error.to_string()),
            _ => Ok(()),
        };
    }
    std::fs::create_dir_all(home.join("Library/LaunchAgents"))
        .and_then(|()| std::fs::write(&file, agent))
        .map_err(|error| error.to_string())?;
    launchctl(&["bootstrap", &domain, &file.to_string_lossy()])
}

/// Runs the check, which is in the `buste-paga` command. This process stays its parent, so
/// that macOS lets it read the payslips as it lets the app.
pub fn check() -> Result<(), String> {
    let program = std::env::current_exe().map_err(|error| error.to_string())?.with_file_name("buste-paga");
    let status = Command::new(program).arg("background").status().map_err(|error| error.to_string())?;
    if status.success() { Ok(()) } else { Err("the check failed".into()) }
}

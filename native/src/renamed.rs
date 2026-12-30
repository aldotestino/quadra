//! Brings an app that was installed as Buste Paga to its new name, the first time that it
//! opens. Up to version 1.3.0 an update replaces what is inside `Buste Paga.app`, and leaves
//! its name.

use std::{
    os::unix::fs::symlink,
    path::Path,
    process::Command,
    time::{Duration, Instant},
};

use objc2_app_kit::NSRunningApplication;
use objc2_foundation::{NSBundle, NSString};

use crate::{system, update, widget};

const ID: &str = "ai.aldotestino.buste-paga";
const OLD: &str = "Buste Paga.app";
const NEW: &str = "Quadra.app";

/// Whether an app is there, and not a link to one.
fn is_app(path: &Path) -> bool {
    path.symlink_metadata().is_ok_and(|known| known.is_dir())
}

fn is_ours(app: &Path) -> bool {
    let bundle = NSBundle::bundleWithPath(&NSString::from_str(&app.to_string_lossy()));
    bundle.and_then(|bundle| bundle.bundleIdentifier()).is_some_and(|id| id.to_string() == ID)
}

/// Gives `app` its new name, or takes away the old app that is beside it. Where the old one
/// was there is a hidden link, for the assistants, the links and the settings that know that
/// place. A `buste-paga` command in `commands` gets a `quadra` beside it.
///
/// Returns whether `app` has moved.
pub fn settle(app: &Path, commands: &Path, remove: impl Fn(&Path) -> Result<(), String>) -> Result<bool, String> {
    let (old, new) = (app.with_file_name(OLD), app.with_file_name(NEW));
    if !is_app(&old) {
        return Ok(false);
    }
    let moves = app == old;
    if moves {
        // Whoever has both chooses by opening the new one.
        if new.symlink_metadata().is_ok() {
            return Ok(false);
        }
        std::fs::rename(&old, &new).map_err(|error| error.to_string())?;
    } else if app == new && is_ours(&old) {
        remove(&old)?;
    } else {
        return Ok(false);
    }

    // The app is in its place by now: what fails from here on doesn't stop it.
    let linked = symlink(NEW, &old).map_err(|error| error.to_string());
    let _ = Command::new("/usr/bin/chflags").args(["-h", "hidden"]).arg(&old).status();
    if let Err(error) = linked.and_then(|()| link(&old, &new, commands)) {
        eprintln!("new name: {error}");
    }
    Ok(moves)
}

/// Makes the `quadra` command, for whoever had made `buste-paga`.
fn link(old: &Path, new: &Path, commands: &Path) -> Result<(), String> {
    let command = commands.join("quadra");
    let had = std::fs::read_link(commands.join("buste-paga")).is_ok_and(|to| to.starts_with(old));
    // `exists` follows a link, so one that leads nowhere is made again.
    if !had || command.exists() {
        return Ok(());
    }
    if command.is_symlink() {
        std::fs::remove_file(&command).map_err(|error| error.to_string())?;
    }
    symlink(system::command(&new.join("Contents/MacOS/Quadra")), &command).map_err(|error| error.to_string())
}

/// Closes the old app, if it's open, and moves it to the Trash.
fn remove(old: &Path) -> Result<(), String> {
    let path = old.to_string_lossy();
    let is_open = || {
        NSRunningApplication::runningApplicationsWithBundleIdentifier(&NSString::from_str(ID)).into_iter().find(|one| {
            one.bundleURL().and_then(|url| url.path()).is_some_and(|known| known.to_string() == path)
        })
    };
    if let Some(open) = is_open() {
        open.terminate();
        let since = Instant::now();
        let id = open.processIdentifier().to_string();
        let runs = || Command::new("/bin/kill").args(["-0", &id]).output().is_ok_and(|said| said.status.success());
        while runs() {
            if since.elapsed() > Duration::from_secs(5) {
                return Err("Buste Paga is still open".into());
            }
            std::thread::sleep(Duration::from_millis(100));
        }
    }
    system::trash(old)
}

/// Settles the installed app. Returns whether it's opening again from its new place, and this
/// process has to end. When something goes wrong the app goes on from where it is.
pub fn reopens() -> bool {
    let (Ok(app), Some(home)) = (update::installed(), std::env::home_dir()) else { return false };
    let moved = settle(&app, &home.join(".local/bin"), remove).unwrap_or_else(|error| {
        eprintln!("new name: {error}");
        false
    });
    if !moved {
        return false;
    }
    widget::moved(&app);
    // `-n`, because this one is still open.
    Command::new("/usr/bin/open").arg("-n").arg(app.with_file_name(NEW)).status().is_ok_and(|status| status.success())
}

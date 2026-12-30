use std::{
    os::unix::{fs::DirBuilderExt, process::CommandExt},
    path::{Path, PathBuf},
    process::{Child, Command},
};

use objc2::rc::Retained;
use objc2_foundation::{
    NSFileManager, NSFileManagerItemReplacementOptions, NSSearchPathDirectory, NSSearchPathDomainMask, NSString, NSURL,
};

/// As `Model.ts` knows it.
pub const NAME: &str = "mac";

fn home() -> PathBuf {
    std::env::home_dir().unwrap_or_default()
}

/// Where the app keeps its files: in a folder with its first name, so that an update finds them.
pub fn data() -> PathBuf {
    home().join("Library/Application Support/Buste Paga")
}

pub fn documents() -> PathBuf {
    home().join("Documents")
}

/// The `quadra` command, given the app's own program. They can't be in the same folder,
/// where a Mac takes `Quadra` and `quadra` for one file.
pub fn command(program: &Path) -> PathBuf {
    let contents = program.parent().and_then(Path::parent).unwrap_or(program);
    contents.join("Helpers/quadra")
}

/// The file names that a command can have.
pub fn commands(name: &str) -> Vec<String> {
    vec![name.into()]
}

/// Opens a file, a folder or a page with whatever the person uses for it.
pub fn open(target: &str) -> Result<(), String> {
    Command::new("/usr/bin/open").arg(target).spawn().map(|_| ()).map_err(|error| error.to_string())
}

/// Gives a command its own group, so that stopping it also stops what it started.
pub fn apart(command: &mut Command) -> &mut Command {
    command.process_group(0)
}

/// Stops a command that was started `apart`.
pub fn stop(child: &Child) {
    let _ = Command::new("/bin/kill").args(["-KILL", "--", &format!("-{}", child.id())]).status();
}

/// Makes a folder that only this person can open.
pub fn private_folder(path: &Path) -> std::io::Result<()> {
    std::fs::DirBuilder::new().recursive(true).mode(0o700).create(path)
}

fn url(path: &Path) -> Retained<NSURL> {
    NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()))
}

pub fn trash(path: &Path) -> Result<(), String> {
    NSFileManager::defaultManager()
        .trashItemAtURL_resultingItemURL_error(&url(path), None)
        .map_err(|error| error.localizedDescription().to_string())
}

/// Writes a file whole or not at all: one that was there stays as it is if this fails, and
/// passes on who can read it if it doesn't.
pub fn save(to: &Path, contents: &str) -> Result<(), String> {
    let manager = NSFileManager::defaultManager();
    // macOS makes a new folder for this, on the same disk. A file beside `to` could need a
    // permission that the save dialog didn't give.
    let staging = manager
        .URLForDirectory_inDomain_appropriateForURL_create_error(
            NSSearchPathDirectory::ItemReplacementDirectory,
            NSSearchPathDomainMask::UserDomainMask,
            Some(&url(to)),
            true,
        )
        .map_err(|error| error.localizedDescription().to_string())?;
    let staging = PathBuf::from(staging.path().ok_or("nessuna cartella temporanea")?.to_string());
    let staged = staging.join("export");
    let result = std::fs::write(&staged, contents).map_err(|error| error.to_string()).and_then(|()| {
        if !to.exists() {
            return std::fs::rename(&staged, to).map_err(|error| error.to_string());
        }
        // Unlike a rename, this keeps the old file's permissions.
        manager
            .replaceItemAtURL_withItemAtURL_backupItemName_options_resultingItemURL_error(
                &url(to),
                &url(&staged),
                None,
                NSFileManagerItemReplacementOptions::empty(),
                None,
            )
            .map_err(|error| error.localizedDescription().to_string())
    });
    let _ = std::fs::remove_dir_all(&staging);
    result
}

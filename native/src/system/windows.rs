use std::{
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Child, Command},
};

use effect_gpui::gpui_kit::Window;
use raw_window_handle::{HasWindowHandle, RawWindowHandle};
use windows::{
    Win32::{
        Foundation::HWND,
        Graphics::Dwm::{DWMWA_USE_IMMERSIVE_DARK_MODE, DwmSetWindowAttribute},
        Storage::FileSystem::{REPLACE_FILE_FLAGS, ReplaceFileW},
        System::Com::{COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE, CoInitializeEx, CoTaskMemFree, CoUninitialize},
        UI::{
            Shell::{
                FO_DELETE, FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_NOERRORUI, FOF_SILENT, FOF_WANTNUKEWARNING,
                FOLDERID_Documents, KF_FLAG_DEFAULT, SHFILEOPSTRUCTW, SHFileOperationW, SHGetKnownFolderPath,
                ShellExecuteW,
            },
            WindowsAndMessaging::SW_SHOWNORMAL,
        },
    },
    core::{BOOL, HSTRING, PCWSTR, w},
};

/// As `Model.ts` knows it.
pub const NAME: &str = "windows";

fn home() -> PathBuf {
    std::env::home_dir().unwrap_or_default()
}

/// Where the app keeps its files.
pub fn data() -> PathBuf {
    let local = std::env::var_os("LOCALAPPDATA").map_or_else(|| home().join(r"AppData\Local"), PathBuf::from);
    local.join("Buste Paga")
}

/// The person can move it, and OneDrive does.
pub fn documents() -> PathBuf {
    let usual = home().join("Documents");
    // Tests have a home of their own, which Windows doesn't know about.
    if cfg!(test) {
        return usual;
    }
    // SAFETY: Windows gives a string that ends with a zero, and wants it back.
    unsafe {
        let Ok(path) = SHGetKnownFolderPath(&FOLDERID_Documents, KF_FLAG_DEFAULT, None) else { return usual };
        let documents = path.to_string();
        CoTaskMemFree(Some(path.as_ptr().cast()));
        documents.map_or(usual, PathBuf::from)
    }
}

/// The file name of one of the app's own programs.
pub fn program(name: &str) -> String {
    format!("{name}.exe")
}

/// The file names that a command can have. npm also makes one without an extension, which
/// Windows can't run.
pub fn commands(name: &str) -> Vec<String> {
    ["exe", "cmd", "bat"].map(|extension| format!("{name}.{extension}")).into()
}

/// One of the commands that come with Windows, wherever the search path leads.
pub fn tool(name: &str) -> PathBuf {
    let windows = std::env::var_os("SystemRoot").map_or_else(|| r"C:\Windows".into(), PathBuf::from);
    windows.join("System32").join(name)
}

/// Runs something that needs COM on this thread.
fn with_com<A>(run: impl FnOnce() -> A) -> A {
    // SAFETY: what this starts, if it does, ends on the same thread.
    unsafe {
        let started = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        let result = run();
        if started.is_ok() {
            CoUninitialize();
        }
        result
    }
}

/// Opens a file, a folder or a page with whatever the person uses for it. What it opens
/// doesn't get this program's output, so nobody who reads that waits for it to end.
pub fn open(target: &str) -> Result<(), String> {
    let file = HSTRING::from(target);
    // On its own thread, because it can handle the window's messages while it works.
    let opened = std::thread::spawn(move || {
        // SAFETY: the strings end with a zero and outlive the call.
        with_com(|| unsafe { ShellExecuteW(None, w!("open"), &file, None, None, SW_SHOWNORMAL) }.0 as usize)
    });
    match opened.join() {
        // "If the function succeeds, it returns a value greater than 32."
        Ok(code) if code > 32 => Ok(()),
        Ok(code) => Err(format!("Windows non riesce ad aprire {target} (errore {code})")),
        Err(_) => Err(format!("Windows non riesce ad aprire {target}")),
    }
}

/// Runs a command without a console of its own, which would flash over the app.
pub fn apart(command: &mut Command) -> &mut Command {
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    command.creation_flags(CREATE_NO_WINDOW)
}

/// Stops a command and what it started.
pub fn stop(child: &Child) {
    let mut kill = Command::new(tool("taskkill.exe"));
    let _ = apart(kill.args(["/T", "/F", "/PID", &child.id().to_string()])).output();
}

/// Makes a folder that only this person can open, as is anything in their temporary folder.
pub fn private_folder(path: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(path)
}

/// Moves a file to the Recycle Bin.
pub fn trash(path: &Path) -> Result<(), String> {
    let path = std::path::absolute(path).map_err(|error| error.to_string())?;
    // A list of files, which ends with two zeros.
    let mut from: Vec<u16> = HSTRING::from(path.as_path()).to_vec();
    from.extend([0, 0]);
    let moved = std::thread::spawn(move || {
        // Windows asks before deleting a file for good, where there's no Recycle Bin.
        let flags = FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_NOERRORUI | FOF_SILENT | FOF_WANTNUKEWARNING;
        let mut operation = SHFILEOPSTRUCTW {
            wFunc: FO_DELETE,
            pFrom: PCWSTR(from.as_ptr()),
            fFlags: flags.0 as u16,
            ..Default::default()
        };
        // SAFETY: `from` ends as it has to, and outlives the call.
        let code = with_com(|| unsafe { SHFileOperationW(&mut operation) });
        (code, operation.fAnyOperationsAborted.as_bool())
    });
    match moved.join() {
        Ok((0, false)) => Ok(()),
        Ok((0, true)) => Err("il file non è stato spostato nel Cestino".into()),
        Ok((code, _)) => Err(format!("Windows non riesce a spostare il file nel Cestino (errore {code})")),
        Err(_) => Err("Windows non riesce a spostare il file nel Cestino".into()),
    }
}

/// Writes a file whole or not at all: one that was there stays as it is if this fails, and
/// passes on who can read it if it doesn't.
pub fn save(to: &Path, contents: &str) -> Result<(), String> {
    let name = to.file_name().ok_or("nome non valido")?.to_string_lossy();
    let staged = to.with_file_name(format!(".{name}.{}.tmp", std::process::id()));
    let result = std::fs::write(&staged, contents).map_err(|error| error.to_string()).and_then(|()| {
        if !to.exists() {
            return std::fs::rename(&staged, to).map_err(|error| error.to_string());
        }
        let (old, new) = (HSTRING::from(to), HSTRING::from(staged.as_path()));
        // SAFETY: both strings end with a zero and outlive the call.
        unsafe { ReplaceFileW(&old, &new, None, REPLACE_FILE_FLAGS(0), None, None) }.map_err(|error| error.message())
    });
    if result.is_err() {
        let _ = std::fs::remove_file(&staged);
    }
    result
}

/// Makes the window's title bar match the app's theme, whatever the system's is.
pub fn color_title_bar(window: &Window, dark: bool) {
    let Ok(handle) = HasWindowHandle::window_handle(window) else { return };
    let RawWindowHandle::Win32(handle) = handle.as_raw() else { return };
    let dark = BOOL::from(dark);
    // SAFETY: the window is open, and this attribute is a `BOOL`.
    let _ = unsafe {
        DwmSetWindowAttribute(
            HWND(handle.hwnd.get() as *mut _),
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            (&raw const dark).cast(),
            size_of::<BOOL>() as u32,
        )
    };
}

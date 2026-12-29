//! A local socket the `buste-paga` command uses to drive the open window.
//!
//! Each connection sends one JSON line and gets one back. Only this user can
//! open the socket.

#[cfg(unix)]
use std::os::unix::net::{UnixListener, UnixStream};
use std::{
    io::{BufRead, BufReader, Write},
    path::PathBuf,
    sync::{Condvar, Mutex},
    time::Duration,
};

use serde_json::{Value, json};
#[cfg(windows)]
use uds_windows::{UnixListener, UnixStream};

use crate::{library, system};

/// What the app shows now, with the number of the last request it answered.
static STATUS: Mutex<Value> = Mutex::new(Value::Null);
static CHANGED: Condvar = Condvar::new();
/// How long the app may take to answer, which includes reading the folder.
const PATIENCE: Duration = Duration::from_secs(8);
/// How long to wait before repeating what the window last showed.
const GLANCE: Duration = Duration::from_secs(1);

/// `BUSTE_PAGA_SOCKET`, else a file with the app's other ones.
pub fn path() -> PathBuf {
    std::env::var_os("BUSTE_PAGA_SOCKET").map_or_else(|| system::data().join("control.sock"), PathBuf::from)
}

pub fn publish(status: &Value) {
    let mut current = STATUS.lock().expect("status poisoned");
    if *current != *status {
        *current = status.clone();
        CHANGED.notify_all();
    }
}

fn answered(status: &Value) -> u64 {
    status.get("answered").and_then(Value::as_u64).unwrap_or(0)
}

fn serve(stream: UnixStream, seq: u64) -> std::io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(2)))?;
    let mut line = String::new();
    BufReader::new(&stream).read_line(&mut line)?;
    let reply = match serde_json::from_str::<Value>(&line) {
        // A click on a notification, which on Windows starts the app again.
        Ok(request) if request["type"] == "news" => {
            library::open_news(request["about"].clone());
            json!({})
        }
        Ok(request) => {
            library::emit("control", json!({ "seq": seq, "request": &request }));
            let asks = request.get("type").and_then(Value::as_str) == Some("status");
            let patience = if asks { GLANCE } else { PATIENCE };
            let status = STATUS.lock().expect("status poisoned");
            let (status, wait) = CHANGED
                .wait_timeout_while(status, patience, |status| answered(status) < seq)
                .expect("status poisoned");
            // macOS doesn't draw a window that others cover, and the app's
            // answer arrives with a frame. What it last showed still holds.
            if wait.timed_out() && !(asks && status.is_object()) {
                json!({ "error": "The app did not answer. If macOS asks to let Buste Paga read Documents, allow it" })
            } else {
                json!({ "status": *status })
            }
        }
        Err(error) => json!({ "error": error.to_string() }),
    };
    writeln!(&stream, "{reply}")
}

/// Sends one request to the open window. `None` when there's no window.
pub fn send(request: &str) -> std::io::Result<Option<String>> {
    let Ok(mut stream) = UnixStream::connect(path()) else { return Ok(None) };
    stream.set_read_timeout(Some(PATIENCE * 2))?;
    writeln!(stream, "{request}")?;
    let mut reply = String::new();
    BufReader::new(stream).read_line(&mut reply)?;
    Ok(Some(reply))
}

pub fn listen() {
    let path = path();
    if UnixStream::connect(&path).is_ok() {
        eprintln!("another window already owns {}", path.display());
        return;
    }
    let bound = (|| {
        std::fs::create_dir_all(path.parent().unwrap_or(&path))?;
        let _ = std::fs::remove_file(&path);
        let listener = UnixListener::bind(&path)?;
        // On Windows nobody else can open the folder that it's in.
        #[cfg(unix)]
        std::fs::set_permissions(&path, std::os::unix::fs::PermissionsExt::from_mode(0o600))?;
        Ok::<_, std::io::Error>(listener)
    })();
    match bound {
        Ok(listener) => {
            std::thread::spawn(move || {
                // One request at a time, so answers can't cross.
                for (seq, stream) in (1..).zip(listener.incoming().flatten()) {
                    if let Err(error) = serve(stream, seq) {
                        eprintln!("control: {error}");
                    }
                }
            });
        }
        Err(error) => eprintln!("cannot listen on {}: {error}", path.display()),
    }
}

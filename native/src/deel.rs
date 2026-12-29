//! Downloads payslips from Deel with Deel's own command, which keeps the login
//! in the Keychain. The login itself never passes through here.

use std::{
    collections::BTreeSet,
    ffi::{OsStr, OsString},
    io::{Read, Write},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{
        Mutex,
        atomic::{AtomicUsize, Ordering},
        mpsc,
    },
    time::{Duration, Instant},
};

use serde_json::{Value, json};

use crate::{library, pdf, settings, system};

/// Deel allows 5 requests a second, shared by the whole organization.
const AT_ONCE: usize = 3;
const ATTEMPTS: u32 = 5;
const PATIENCE: Duration = Duration::from_secs(60);

#[derive(Debug)]
pub struct Failure {
    pub code: String,
    pub message: String,
}

impl Failure {
    fn new(code: &str, message: impl Into<String>) -> Self {
        Self { code: code.into(), message: message.into() }
    }

    fn unexpected() -> Self {
        Self::new("unexpected", "risposta inattesa")
    }

    /// From what the command prints when it fails.
    fn parse(output: &[u8]) -> Self {
        let parsed = serde_json::from_slice::<Value>(output).ok();
        let field = |name: &str| parsed.as_ref()?.get("error")?.get(name)?.as_str();
        match field("code") {
            Some(code) => Self::new(code, field("message").unwrap_or_default()),
            None => {
                let text = String::from_utf8_lossy(output);
                Self::new("unknown", text.trim().lines().last().unwrap_or("errore sconosciuto"))
            }
        }
    }

    fn signed_out(&self) -> bool {
        matches!(self.code.as_str(), "auth.missing" | "auth.expired" | "http.401")
    }

    fn rate_limited(&self) -> bool {
        matches!(self.code.as_str(), "RATE_LIMITED" | "http.429")
    }

    /// Trying again won't help until the person does something.
    pub fn lasting(&self) -> bool {
        self.signed_out() || matches!(self.code.as_str(), "missing" | "http.403")
    }

    pub fn text(&self) -> String {
        match self.code.as_str() {
            "missing" => "La CLI di Deel non è installata.".into(),
            "timeout" => "Deel non risponde. Riprova tra poco.".into(),
            "http.403" => "Deel non permette di leggere le buste paga con questo accesso.".into(),
            _ if self.signed_out() => "L'accesso a Deel manca o è scaduto. Accedi di nuovo.".into(),
            _ if self.rate_limited() => "Troppe richieste a Deel. Riprova tra un minuto.".into(),
            _ => format!("Deel: {}", self.message),
        }
    }
}

/// Runs a command to its end and returns what it printed, or how it failed.
pub fn run(command: &mut Command, input: &str, patience: Duration) -> Result<Vec<u8>, Failure> {
    let broken = |error: std::io::Error| Failure::new("io", error.to_string());
    let mut child = system::apart(command)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(broken)?;
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(input.as_bytes());
    }
    let collect = |stream: Option<Box<dyn Read + Send>>| {
        let (sender, output) = mpsc::channel();
        std::thread::spawn(move || {
            let mut bytes = Vec::new();
            if let Some(mut stream) = stream {
                let _ = stream.read_to_end(&mut bytes);
            }
            let _ = sender.send(bytes);
        });
        output
    };
    let out = collect(child.stdout.take().map(|stream| Box::new(stream) as _));
    let err = collect(child.stderr.take().map(|stream| Box::new(stream) as _));

    let deadline = Instant::now() + patience;
    let status = loop {
        match child.try_wait().map_err(broken)? {
            Some(status) => break status,
            None if Instant::now() > deadline => {
                system::stop(&child);
                let _ = child.wait();
                return Err(Failure::new("timeout", ""));
            }
            None => std::thread::sleep(Duration::from_millis(15)),
        }
    };
    let read = |output: mpsc::Receiver<Vec<u8>>| output.recv_timeout(Duration::from_secs(2)).unwrap_or_default();
    if status.success() { Ok(read(out)) } else { Err(Failure::parse(&read(err))) }
}

pub fn find(path: &OsStr, name: &str) -> Option<PathBuf> {
    let names = system::commands(name);
    std::env::split_paths(path)
        .flat_map(|folder| names.iter().map(move |name| folder.join(name)).collect::<Vec<_>>())
        .find(|file| file.is_file())
}

/// Where commands are. Apps opened from the Finder don't get the terminal's
/// `PATH`, so this asks the person's shell, which also knows about nvm and such.
#[cfg(unix)]
pub fn search_path() -> OsString {
    let own = std::env::var_os("PATH").unwrap_or_default();
    if find(&own, "deel").is_some() {
        return own;
    }
    const MARK: &str = "__PATH__";
    let shell = std::env::var_os("SHELL").unwrap_or_else(|| "/bin/zsh".into());
    let printed = run(
        Command::new(shell).args(["-ilc", &format!("printf '\\n{MARK}%s\\n' \"$PATH\"")]).env("TERM", "dumb"),
        "",
        Duration::from_secs(10),
    )
    .unwrap_or_default();
    let printed = String::from_utf8_lossy(&printed);
    let theirs = printed.lines().find_map(|line| line.strip_prefix(MARK)).unwrap_or_default();
    let home = std::env::home_dir().unwrap_or_default();
    let usual = [home.join(".local/bin"), "/opt/homebrew/bin".into(), "/usr/local/bin".into()];
    std::env::join_paths(std::env::split_paths(theirs).chain(std::env::split_paths(&own)).chain(usual)).unwrap_or(own)
}

/// Where commands are. Apps on Windows get the same `PATH` as the terminal, except for what was
/// installed since the person signed in.
#[cfg(windows)]
pub fn search_path() -> OsString {
    let own = std::env::var_os("PATH").unwrap_or_default();
    let folder = |variable: &str, inside: &str| std::env::var_os(variable).map(|base| Path::new(&base).join(inside));
    let usual = [
        folder("APPDATA", "npm"),
        folder("ProgramFiles", "nodejs"),
        folder("ProgramFiles", "GitHub CLI"),
        folder("LOCALAPPDATA", r"Microsoft\WinGet\Links"),
        folder("LOCALAPPDATA", r"Programs\Microsoft VS Code\bin"),
        folder("USERPROFILE", r".local\bin"),
    ];
    std::env::join_paths(std::env::split_paths(&own).chain(usual.into_iter().flatten())).unwrap_or(own)
}

/// An ID from Deel that is safe to use as an argument.
fn id(value: &Value) -> Result<String, Failure> {
    let text = value.as_str().map(str::to_string).or_else(|| value.as_u64().map(|number| number.to_string()));
    text.filter(|text| {
        text.starts_with(|c: char| c.is_ascii_alphanumeric())
            && text.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    })
    .ok_or_else(Failure::unexpected)
}

/// The `deel` command.
pub struct Cli {
    pub program: PathBuf,
    /// The command starts with `node`, which has to be found too.
    pub path: OsString,
}

impl Cli {
    fn call(&self, arguments: &[&str]) -> Result<Value, Failure> {
        let mut attempt = 1;
        loop {
            let mut command = Command::new(&self.program);
            command.args(arguments).arg("--json").env("PATH", &self.path);
            match run(&mut command, "", PATIENCE) {
                Err(failure) if failure.rate_limited() && attempt < ATTEMPTS => {
                    std::thread::sleep(Duration::from_millis(700) * attempt);
                    attempt += 1;
                }
                Err(failure) => return Err(failure),
                Ok(output) => {
                    return serde_json::from_slice::<Value>(&output)
                        .ok()
                        .and_then(|mut reply| reply.get_mut("data").map(Value::take))
                        .ok_or_else(Failure::unexpected);
                }
            }
        }
    }

    /// Who is signed in, or `None`.
    pub fn account(&self) -> Result<Option<Value>, Failure> {
        match self.call(&["auth", "status"]) {
            Ok(status) if status["valid"] == true => {
                let identity = &status["identity"];
                let text = |name: &str| identity[name].as_str().unwrap_or_default();
                Ok(Some(json!({ "name": text("full_name"), "organization": text("organization_name") })))
            }
            Ok(_) => Ok(None),
            Err(failure) if failure.signed_out() => Ok(None),
            Err(failure) => Err(failure),
        }
    }

    /// The signed-in worker's ID, and each published payslip's ID and month.
    pub fn payslips(&self) -> Result<(String, Vec<(String, String)>), Failure> {
        let worker = id(&self.call(&["people", "me", "get"])?["hris_profile_id"])?;
        let list = self.call(&["payroll", "payslips", "list", &worker, "--worker-type", "eor"])?;
        let payslips = list
            .as_array()
            .ok_or_else(Failure::unexpected)?
            .iter()
            .filter(|payslip| !payslip["status"].as_str().is_some_and(|status| status.eq_ignore_ascii_case("pending")))
            .map(|payslip| {
                let month: String = payslip["from"].as_str().unwrap_or_default().chars().take(7).collect();
                Ok((id(&payslip["id"])?, id(&Value::String(month))?))
            })
            .collect::<Result<_, Failure>>()?;
        Ok((worker, payslips))
    }

    fn download(&self, worker: &str, payslip: &str, to: &Path) -> Result<(), Failure> {
        let kind = ["--worker-type", "eor", "--file-format", "pdf"];
        let reply = self.call(&[&["payroll", "payslips", "get", worker, payslip], &kind[..]].concat())?;
        get(reply["url"].as_str().unwrap_or_default(), to)
    }

    /// The tax documents that the app reads, which are Italy's "Certificazione Unica": each
    /// one's ID, the year it is about, and the link to its PDF.
    pub fn certificates(&self) -> Result<Vec<(String, String, String)>, Failure> {
        let list = self.call(&["documents", "tax-documents", "list", "--worker-type", "eor", "--as", "worker"])?;
        let is = |value: &Value, wanted: &str| value.as_str().is_some_and(|text| text.eq_ignore_ascii_case(wanted));
        Ok(list
            .as_array()
            .ok_or_else(Failure::unexpected)?
            .iter()
            .filter(|document| is(&document["type"], "CU") && is(&document["country"], "IT"))
            .filter_map(|document| {
                let year = document["year"].as_u64().filter(|year| (2000..2100).contains(year))?;
                Some((id(&document["id"]).ok()?, year.to_string(), document["url"].as_str()?.to_string()))
            })
            .collect())
    }
}

/// Downloads what a link from Deel leads to.
fn get(url: &str, to: &Path) -> Result<(), Failure> {
    if !url.starts_with("https://") || url.contains(|c: char| c == '"' || c == '\\' || c.is_control()) {
        return Err(Failure::unexpected());
    }
    // The link opens the PDF for anyone, so it goes through standard
    // input: other programs can see a command's arguments.
    #[cfg(unix)]
    let mut curl = Command::new("/usr/bin/curl");
    #[cfg(windows)]
    let mut curl = Command::new(system::tool("curl.exe"));
    curl.args(["-q", "--silent", "--show-error", "--fail", "--location", "--proto", "=https"])
        .args(["--max-filesize", "50000000", "--config", "-", "--output"])
        .arg(to);
    run(&mut curl, &format!("url = \"{url}\"\n"), PATIENCE).map(|_| ())
}

/// What is installed and who is signed in.
pub fn status() -> Value {
    let path = search_path();
    let version = |name: &str| {
        let output = run(
            Command::new(find(&path, name)?).arg("--version").env("PATH", &path),
            "",
            Duration::from_secs(15),
        );
        let output = String::from_utf8(output.ok()?).ok()?;
        Some(output.split_whitespace().last()?.trim_start_matches('v').to_string())
    };
    let deel = version("deel");
    let account = match (&deel, find(&path, "deel")) {
        (Some(_), Some(program)) => Cli { program, path: path.clone() }.account(),
        _ => Ok(None),
    };
    json!({
        "node": version("node"),
        "version": deel,
        "error": account.as_ref().err().map(Failure::text),
        "account": account.ok().flatten(),
    })
}

/// Where the window keeps downloads until they are copied into the folder.
pub fn downloads() -> PathBuf {
    std::env::temp_dir().join("buste-paga-deel")
}

static SEEN: Mutex<()> = Mutex::new(());

/// The payslips on Deel that were already added, turned down, or found in the
/// folder. Only their IDs are kept, so that automatic checks can skip them.
pub fn seen() -> BTreeSet<String> {
    std::fs::read(settings::beside("deel-seen.json"))
        .ok()
        .and_then(|text| serde_json::from_slice(&text).ok())
        .unwrap_or_default()
}

fn remember(payslip: &str) {
    let _guard = SEEN.lock().expect("seen payslips poisoned");
    let mut seen = seen();
    if seen.insert(payslip.to_string()) {
        // At worst it is downloaded once more.
        let _ = settings::write(&settings::beside("deel-seen.json"), &json!(seen));
    }
}

/// A download's name in the folder it waits in: its month, or `CU-` and its year for a
/// certificate, and then its ID. Both are as long before the ID, which `settle` counts on.
fn waiting(month: &str, payslip: &str) -> String {
    format!("{month}-{payslip}.pdf")
}

/// Ends the wait of a file that was added or turned down. Other files aren't
/// from Deel, and stay as they are.
pub fn settle(file: &Path) {
    if !file.starts_with(downloads()) {
        return;
    }
    let name = file.file_stem().unwrap_or_default().to_string_lossy();
    if let Some(payslip) = name.get("YYYY-MM-".len()..) {
        remember(payslip);
    }
    let _ = std::fs::remove_file(file);
}

/// Downloads the payslips into `to`, keeping and reading only those whose exact
/// PDF isn't in the folder yet. `only_new` skips the ones seen before.
pub fn fetch(to: &Path, only_new: bool) -> Result<Value, Failure> {
    let path = search_path();
    let program = find(&path, "deel").ok_or_else(|| Failure::new("missing", ""))?;
    fetch_with(&Cli { program, path }, to, only_new)
}

pub fn fetch_with(cli: &Cli, to: &Path, only_new: bool) -> Result<Value, Failure> {
    let (worker, mut payslips) = cli.payslips()?;
    let total = payslips.len();
    let seen = if only_new { seen() } else { BTreeSet::new() };
    payslips.retain(|(payslip, _)| !seen.contains(payslip));

    let _ = std::fs::remove_dir_all(to);
    system::private_folder(to).map_err(|error| Failure::new("io", error.to_string()))?;

    let next = AtomicUsize::new(0);
    let results = Mutex::new(Vec::new());
    std::thread::scope(|scope| {
        for _ in 0..AT_ONCE {
            scope.spawn(|| {
                while let Some((payslip, month)) = payslips.get(next.fetch_add(1, Ordering::Relaxed)) {
                    let file = to.join(waiting(month, payslip));
                    let result = cli.download(&worker, payslip, &file).map(|()| file);
                    results.lock().expect("results poisoned").push((month, payslip, result));
                }
            });
        }
    });
    let mut results = results.into_inner().expect("results poisoned");
    results.sort_by_key(|(month, ..)| *month);
    if !results.is_empty() && results.iter().all(|(.., result)| result.is_err()) {
        return results.swap_remove(0).2.map(|_| Value::Null);
    }

    let hash = |path: &Path| std::fs::read(path).ok().map(|bytes| pdf::hash(&bytes));
    let known: Vec<String> =
        library::pdfs(&library::folder()).unwrap_or_default().iter().filter_map(|path| hash(path)).collect();
    let (mut documents, mut unreadable, mut failed) = (Vec::new(), Vec::new(), Vec::new());
    let mut same = total - payslips.len();
    for (month, payslip, result) in results {
        let Ok(file) = result else {
            failed.push(month);
            continue;
        };
        if hash(&file).is_some_and(|hash| known.contains(&hash)) {
            same += 1;
            remember(payslip);
            let _ = std::fs::remove_file(file);
        } else if let Some(document) = pdf::read(&file) {
            documents.push(document);
        } else {
            remember(payslip);
            unreadable.push(file.file_name().unwrap_or_default().to_string_lossy().into_owned());
        }
    }
    // The certificates that Deel lists come the same way. There are few of them, one a
    // year: one at a time, and what goes wrong with them takes nothing from the payslips.
    // They aren't counted among those either.
    for (certificate, year, url) in cli.certificates().unwrap_or_default() {
        if seen.contains(&certificate) {
            continue;
        }
        let file = to.join(waiting(&format!("CU-{year}"), &certificate));
        if get(&url, &file).is_err() {
            continue;
        }
        if hash(&file).is_some_and(|hash| known.contains(&hash)) {
            remember(&certificate);
            let _ = std::fs::remove_file(file);
        } else if let Some(document) = pdf::read(&file) {
            documents.push(document);
        } else {
            remember(&certificate);
            unreadable.push(file.file_name().unwrap_or_default().to_string_lossy().into_owned());
        }
    }
    Ok(json!({
        "total": total,
        "same": same,
        "failed": failed,
        "documents": documents,
        "unreadable": unreadable,
    }))
}

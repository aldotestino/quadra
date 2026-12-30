//! Connects AI assistants on this computer to the MCP server, each through its own
//! command, so that its settings stay in the shape it expects.

use std::{
    path::{Path, PathBuf},
    process::Command,
    time::Duration,
};

use serde_json::{Value, json};

use crate::{
    deel::{find, run, search_path},
    system,
};

const NAME: &str = "quadra";
/// What the server was called before. Assistants connected then still are, while `before` is there.
const OLD_NAME: &str = "buste-paga";

struct Agent {
    id: &'static str,
    program: &'static str,
    /// Where its settings for every project are, from the home folder.
    files: &'static [&'static str],
}

#[cfg(target_os = "macos")]
const VS_CODE: &str = "Library/Application Support/Code/User/mcp.json";
#[cfg(windows)]
const VS_CODE: &str = "AppData/Roaming/Code/User/mcp.json";

const AGENTS: [Agent; 4] = [
    Agent { id: "claude", program: "claude", files: &[".claude.json"] },
    Agent { id: "codex", program: "codex", files: &[".codex/config.toml"] },
    Agent {
        id: "opencode",
        program: "opencode",
        files: &[".config/opencode/opencode.json", ".config/opencode/opencode.jsonc"],
    },
    Agent { id: "vscode", program: "code", files: &[VS_CODE] },
];

impl Agent {
    fn connected(&self, home: &Path, names: &[&str]) -> bool {
        self.files.iter().filter_map(|file| std::fs::read_to_string(home.join(file)).ok()).any(|text| {
            names.iter().any(|name| match self.id {
                // This file also lists projects, with servers of their own.
                "claude" => serde_json::from_str::<Value>(&text).is_ok_and(|all| !all["mcpServers"][*name].is_null()),
                "codex" => text.contains(&format!("[mcp_servers.{name}]")),
                _ => text.contains(&format!("\"{name}\"")),
            })
        })
    }

    fn arguments(&self, server: &str) -> Vec<String> {
        let add: &[&str] = match self.id {
            "claude" => &["mcp", "add", "--scope", "user", NAME, "--", server, "mcp"],
            "codex" => &["mcp", "add", NAME, "--", server, "mcp"],
            "opencode" => &["mcp", "add", "--global", NAME, "--", server, "mcp"],
            _ => {
                let server = json!({ "name": NAME, "command": server, "args": ["mcp"] });
                return vec!["--add-mcp".into(), server.to_string()];
            }
        };
        add.iter().map(ToString::to_string).collect()
    }
}

/// The command inside the app. Assistants may not search `~/.local/bin`.
pub fn server() -> PathBuf {
    std::env::current_exe()
        .ok()
        .map(|program| system::command(&program))
        .filter(|program| program.is_file())
        .unwrap_or_else(installed)
}

/// Where it is once the app is installed, for a build that doesn't have it.
#[cfg(target_os = "macos")]
fn installed() -> PathBuf {
    "/Applications/Quadra.app/Contents/Helpers/quadra".into()
}
#[cfg(windows)]
fn installed() -> PathBuf {
    // `data` is the folder with the settings, and programs are in the one beside it.
    system::command(&system::data().with_file_name("Programs").join("Quadra").join(system::program("Quadra")))
}

/// Where the command was before the app's new name. An app that updated itself still has it.
#[cfg(target_os = "macos")]
fn before() -> PathBuf {
    "/Applications/Buste Paga.app/Contents/MacOS/buste-paga".into()
}
#[cfg(windows)]
fn before() -> PathBuf {
    system::data().with_file_name("Programs").join("Buste Paga").join("buste-paga.exe")
}

/// Which of `installed` are connected, given their settings in `home`. `before` is whether
/// the command they were connected to before the app's new name is still there.
pub fn connections(home: &Path, installed: impl Fn(&str) -> bool, before: bool) -> Value {
    let names: &[&str] = if before { &[NAME, OLD_NAME] } else { &[NAME] };
    AGENTS
        .iter()
        .filter(|agent| installed(agent.program))
        .map(|agent| json!({ "id": agent.id, "connected": agent.connected(home, names) }))
        .collect()
}

/// The assistants installed on this computer, and whether they are connected.
pub fn status() -> Value {
    let path = search_path();
    connections(&std::env::home_dir().unwrap_or_default(), |program| find(&path, program).is_some(), before().is_file())
}

pub fn connect(id: &str) -> Result<(), String> {
    let agent = AGENTS.iter().find(|agent| agent.id == id).ok_or("assistente sconosciuto")?;
    let path = search_path();
    let program = find(&path, agent.program).ok_or_else(|| format!("{} non è installato", agent.program))?;
    let mut command = Command::new(program);
    command.args(agent.arguments(&server().to_string_lossy())).env("PATH", &path);
    run(&mut command, "", Duration::from_secs(60)).map_err(|failure| {
        let said = if failure.code == "timeout" { "non risponde" } else { &failure.message };
        format!("{}: {said}", agent.program)
    })?;
    Ok(())
}

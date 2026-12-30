//! Looks for new payslips on Deel once a day, even while the app is closed. Windows runs it,
//! as one of the person's scheduled tasks.

use std::{path::Path, process::Command, time::Duration};

use serde_json::json;

use crate::{deel::run, settings, system, update};

/// `scripts/installer.iss` has this name too, to take the task away with the app. It's the
/// app's first name: with another one, an update would leave the old task there.
const TASK: &str = "Buste Paga";

/// Runs at 10, or as soon as the PC is on after that.
pub fn task(program: &Path) -> String {
    let program = program.to_string_lossy().replace('&', "&amp;").replace('<', "&lt;");
    format!(
        r#"<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Cerca buste paga nuove su Deel.</Description>
  </RegistrationInfo>
  <Triggers>
    <CalendarTrigger>
      <StartBoundary>2026-01-01T10:00:00</StartBoundary>
      <ScheduleByDay>
        <DaysInterval>1</DaysInterval>
      </ScheduleByDay>
    </CalendarTrigger>
  </Triggers>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable>
    <ExecutionTimeLimit>PT1H</ExecutionTimeLimit>
  </Settings>
  <Actions>
    <Exec>
      <Command>{program}</Command>
      <Arguments>background</Arguments>
    </Exec>
  </Actions>
</Task>
"#
    )
}

fn schtasks(arguments: &[&str]) -> Result<(), String> {
    run(Command::new(system::tool("schtasks.exe")).args(arguments), "", Duration::from_secs(15))
        .map(|_| ())
        .map_err(|failure| format!("schtasks: {}", failure.message))
}

/// Gives Windows a task, instead of the one that has its name.
pub fn schedule(name: &str, task: &str) -> Result<(), String> {
    let file = std::env::temp_dir().join(format!("quadra-task-{}.xml", std::process::id()));
    // With the mark that says it's UTF-16, which is what this command reads.
    let bytes: Vec<u8> = std::iter::once(0xFEFF).chain(task.encode_utf16()).flat_map(u16::to_le_bytes).collect();
    std::fs::write(&file, bytes).map_err(|error| error.to_string())?;
    let result = schtasks(&["/Create", "/F", "/TN", name, "/XML", &file.to_string_lossy()]);
    let _ = std::fs::remove_file(&file);
    result
}

pub fn is_scheduled(name: &str) -> bool {
    schtasks(&["/Query", "/TN", name]).is_ok()
}

pub fn forget(name: &str) -> Result<(), String> {
    schtasks(&["/Delete", "/F", "/TN", name])
}

/// Turns the daily check on or off. Outside the installed app there's nothing to run.
pub fn set(on: bool) -> Result<(), String> {
    let Ok(app) = update::installed() else { return Ok(()) };
    // Windows writes the task again in its own way, so this is what tells if it changed.
    let known = settings::beside("daily.json");
    let scheduled = is_scheduled(TASK);
    if !on {
        let _ = std::fs::remove_file(&known);
        return if scheduled { forget(TASK) } else { Ok(()) };
    }
    let task = json!(task(&app.join(system::program("Quadra"))));
    let same = std::fs::read(&known).is_ok_and(|text| serde_json::from_slice(&text).is_ok_and(|known: serde_json::Value| known == task));
    if scheduled && same {
        return Ok(());
    }
    schedule(TASK, task.as_str().unwrap_or_default())?;
    settings::write(&known, &task)
}

/// Runs the check, which is in the `quadra` command.
pub fn check() -> Result<(), String> {
    let program = std::env::current_exe().map_err(|error| error.to_string())?;
    let mut command = Command::new(system::command(&program));
    let status = system::apart(command.arg("background")).status().map_err(|error| error.to_string())?;
    if status.success() { Ok(()) } else { Err("the check failed".into()) }
}

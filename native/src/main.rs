//! Quadra's native side: the effect-gpui host with a payslip folder, a
//! PDF page and a title bar added to it, plus the commands the `quadra` CLI runs.

// No console opens with the window. A build for development keeps it, for its messages.
#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

mod agents;
mod area;
mod control;
#[cfg_attr(windows, path = "windows/daily.rs")]
mod daily;
mod dashes;
mod deel;
mod dropzone;
mod field;
mod hint;
mod library;
mod menu;
#[cfg_attr(windows, path = "windows/news.rs")]
mod news;
mod pdf;
mod plugins;
#[cfg(target_os = "macos")]
mod renamed;
mod ribbons;
mod scroller;
mod select;
mod settings;
mod stepper;
mod system;
#[cfg(test)]
mod tests;
mod titlebar;
mod update;
mod viewer;
mod widget;

use std::path::{Path, PathBuf};

use serde_json::{Value, json};

/// `extract [--plugin <js> | --whole] <pdf or folder>...`: prints what each PDF contains, as
/// JSON. `--plugin` tries a plugin that isn't installed, instead of those that are on, and
/// `--whole` prints what plugins get.
fn extract(arguments: &[String]) -> Result<(), String> {
    let (plugins, whole, arguments) = match arguments {
        [flag, path, rest @ ..] if flag == "--plugin" => (vec![plugins::Plugin::load(Path::new(path))?], false, rest),
        [flag, rest @ ..] if flag == "--whole" => (Vec::new(), true, rest),
        _ => (plugins::active(), false, arguments),
    };
    let mut paths = Vec::new();
    for argument in arguments {
        let path = PathBuf::from(argument);
        if path.is_dir() {
            paths.extend(library::pdfs(&path).map_err(|error| format!("{argument}: {error}"))?);
        } else {
            paths.push(path);
        }
    }
    let (mut documents, mut unreadable): (Vec<Value>, Vec<String>) = Default::default();
    for path in paths {
        let document = if whole { pdf::read_whole(&path) } else { pdf::read_with(&path, &plugins) };
        match document {
            Some(document) => documents.push(document),
            None => unreadable.push(path.file_name().unwrap_or_default().to_string_lossy().into_owned()),
        }
    }
    println!("{}", json!({ "documents": documents, "unreadable": unreadable }));
    Ok(())
}

/// `render <pdf> <page> <width> <out.png>`: draws one page, counted from 0.
fn render(arguments: &[String]) -> Result<(), String> {
    let [path, page, width, out] = arguments else {
        return Err("usage: render <pdf> <page> <width> <out.png>".into());
    };
    let page = page.parse().map_err(|_| "invalid page")?;
    let width = width.parse().map_err(|_| "invalid width")?;
    pdf::save_png(Path::new(path), page, width, Path::new(out))
}

/// `import <pdf> <name> [--replace]`: copies a PDF into the folder.
fn import(arguments: &[String]) -> Result<(), String> {
    let [from, name, rest @ ..] = arguments else {
        return Err("usage: import <pdf> <name> [--replace]".into());
    };
    library::import(Path::new(from), name, rest.iter().any(|argument| argument == "--replace"))
}

/// `folder`: prints where the payslips are, after making sure it exists.
fn folder() -> Result<(), String> {
    let folder = library::folder();
    std::fs::create_dir_all(&folder).map_err(|error| format!("{}: {error}", folder.display()))?;
    println!("{}", folder.display());
    Ok(())
}

/// `hidden`: prints whether the app hides its figures, for what shows them outside its
/// window. Only the settings know.
fn hidden() -> Result<(), String> {
    println!("{}", settings::Settings::load().hide_amounts);
    Ok(())
}

/// `plugins`: prints where the plugins are, after making sure it exists, and which ones are on.
/// `plugins on <file>` turns one on.
fn plugins(arguments: &[String]) -> Result<(), String> {
    match arguments {
        [] => {
            let folder = plugins::folder();
            std::fs::create_dir_all(&folder).map_err(|error| format!("{}: {error}", folder.display()))?;
            println!("{}", json!({ "folder": folder, "installed": plugins::installed() }));
            Ok(())
        }
        [command, file] if command == "on" => plugins::switch(file, true),
        _ => Err("usage: plugins [on <file>]".into()),
    }
}

/// `control <json>`: sends a request to the open window and prints its reply.
fn control(arguments: &[String]) -> Result<(), String> {
    let request = arguments.first().ok_or("usage: control <json>")?;
    let reply = control::send(request).map_err(|error| error.to_string())?;
    println!("{}", reply.as_deref().unwrap_or("null").trim());
    Ok(())
}

/// `deel status`, or `deel fetch <folder> [--new]`: downloads what isn't in the payslip
/// folder into it. `--new` skips the payslips seen before.
fn deel(arguments: &[String]) -> Result<(), String> {
    let reply = match arguments {
        [command] if command == "status" => deel::status(),
        [command, to, rest @ ..] if command == "fetch" => {
            deel::fetch(Path::new(to), rest.iter().any(|argument| argument == "--new")).map_err(|failure| failure.text())?
        }
        _ => return Err("usage: deel status | deel fetch <folder> [--new]".into()),
    };
    println!("{reply}");
    Ok(())
}

fn parse(arguments: &[String]) -> Result<Value, String> {
    let text = arguments.first().ok_or("missing JSON")?;
    serde_json::from_str(text).map_err(|error| error.to_string())
}

/// `widget <json> [<json>]`: changes what the widget shows. The second one is the same
/// without its figures, for when the app hides them: only the settings know.
fn widget(arguments: &[String]) -> Result<(), String> {
    let hidden = arguments.get(1).map(|text| serde_json::from_str(text).map_err(|error| error.to_string()));
    let hides = settings::Settings::load().hide_amounts;
    let Some(glance) = widget::pick(parse(arguments)?, hidden.transpose()?, hides) else { return Ok(()) };
    if widget::show(&glance)? {
        // The request to draw it again leaves in the background.
        std::thread::sleep(std::time::Duration::from_secs(1));
    }
    Ok(())
}

/// PDFKit makes macOS treat this process as the app, with its icon in the Dock.
/// Says it's a background process instead, which only works before PDFKit starts.
/// `LSUIElement` in Info.plist would do it too, but then the window opens behind the others.
#[cfg(target_os = "macos")]
fn stay_out_of_the_dock() {
    use objc2::msg_send;
    use objc2_foundation::{NSBundle, ns_string};

    let Some(info) = NSBundle::mainBundle().infoDictionary() else { return };
    // The bundle's own dictionary, which is mutable whatever its type says.
    unsafe {
        let _: () = msg_send![&*info, setObject: ns_string!("1"), forKey: ns_string!("LSBackgroundOnly")];
    }
}

/// `launch`: opens the window. It doesn't get this command's output, so whoever reads that
/// doesn't wait for the window to close.
#[cfg(windows)]
fn launch() -> Result<(), String> {
    system::open(&std::env::current_exe().map_err(|error| error.to_string())?.to_string_lossy())
}

fn main() {
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    let command: Option<fn(&[String]) -> Result<(), String>> = match arguments.first().map(String::as_str) {
        Some("extract") => Some(extract),
        Some("render") => Some(render),
        Some("import") => Some(import),
        Some("control") => Some(control),
        Some("deel") => Some(deel),
        Some("folder") => Some(|_| folder()),
        Some("hidden") => Some(|_| hidden()),
        Some("plugins") => Some(plugins),
        Some("notify") => Some(|arguments| news::send(&parse(arguments)?)),
        Some("widget") => Some(widget),
        Some("background") => Some(|_| daily::check()),
        // Mac's `open` finds the app by its ID.
        #[cfg(windows)]
        Some("launch") => Some(|_| launch()),
        _ => None,
    };
    let result = match command {
        Some(command) => {
            #[cfg(target_os = "macos")]
            stay_out_of_the_dock();
            command(&arguments[1..])
        }
        None => {
            #[cfg(target_os = "macos")]
            if renamed::reopens() {
                return;
            }
            // Before the app starts, or it would miss the click that opened it.
            #[cfg(target_os = "macos")]
            news::listen();
            #[cfg(windows)]
            let arguments = {
                if news::answer(&arguments) {
                    return;
                }
                // The host doesn't know about a notification's link.
                if arguments.first().is_some_and(|link| news::about(link).is_some()) { Vec::new() } else { arguments }
            };
            effect_gpui::Host::new()
                .element("library", library::element)
                .element("pdf", viewer::element)
                .element("area", area::element)
                .element("hint", hint::element)
                .element("dashes", dashes::element)
                .element("ribbons", ribbons::element)
                .element("select", select::element)
                .element("stepper", stepper::element)
                .element("dropzone", dropzone::element)
                .element("titlebar", titlebar::element)
                .element("scroller", scroller::element)
                .run(&arguments)
        }
    };
    if let Err(error) = result {
        eprintln!("quadra-host: {error}");
        std::process::exit(1);
    }
}

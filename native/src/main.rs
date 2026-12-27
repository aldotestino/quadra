//! Buste Paga's native side: the effect-gpui host with a payslip folder, a
//! PDF page and a title bar added to it, plus the commands the `buste-paga` CLI runs.

mod agents;
mod area;
mod control;
mod dashes;
mod deel;
mod dropzone;
mod hint;
mod library;
mod pdf;
mod settings;
#[cfg(test)]
mod tests;
mod titlebar;
mod viewer;

use std::path::{Path, PathBuf};

use serde_json::{Value, json};

/// `extract <pdf or folder>...`: prints what each PDF contains, as JSON.
fn extract(arguments: &[String]) -> Result<(), String> {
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
        match pdf::read(&path) {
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

/// `control <json>`: sends a request to the open window and prints its reply.
fn control(arguments: &[String]) -> Result<(), String> {
    let request = arguments.first().ok_or("usage: control <json>")?;
    let reply = control::send(request).map_err(|error| error.to_string())?;
    println!("{}", reply.as_deref().unwrap_or("null").trim());
    Ok(())
}

/// `deel status`, or `deel fetch <folder>`: downloads what is new into it.
fn deel(arguments: &[String]) -> Result<(), String> {
    let reply = match arguments {
        [command] if command == "status" => deel::status(),
        [command, to] if command == "fetch" => deel::fetch(Path::new(to), false).map_err(|failure| failure.text())?,
        _ => return Err("usage: deel status | deel fetch <folder>".into()),
    };
    println!("{reply}");
    Ok(())
}

fn main() {
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    let result = match arguments.first().map(String::as_str) {
        Some("extract") => extract(&arguments[1..]),
        Some("render") => render(&arguments[1..]),
        Some("import") => import(&arguments[1..]),
        Some("control") => control(&arguments[1..]),
        Some("deel") => deel(&arguments[1..]),
        Some("folder") => folder(),
        _ => effect_gpui::Host::new()
            .element("library", library::element)
            .element("pdf", viewer::element)
            .element("area", area::element)
            .element("hint", hint::element)
            .element("dashes", dashes::element)
            .element("dropzone", dropzone::element)
            .element("titlebar", titlebar::element)
            .run(&arguments),
    };
    if let Err(error) = result {
        eprintln!("buste-paga-host: {error}");
        std::process::exit(1);
    }
}

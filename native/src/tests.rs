//! The native elements in a headless window.

use std::{
    path::{Path, PathBuf},
    rc::Rc,
    sync::mpsc::{Receiver, channel},
    time::Duration,
};

use effect_gpui::{Registry, runtime::Message, view::EffectView};
use gpui_kit::{component::{Theme as Widgets, ThemeMode}, Bounds, ExternalPaths, FileDropEvent, Modifiers, ScrollDelta, ScrollEvent, TestAppContext, point, px, size};
use serde_json::{Value, json};

use crate::{
    agents, area, daily, deel, dropzone, field, hint, library, pdf, plugins, scroller, select, settings::{Settings, Theme}, stepper,
    update, viewer, widget};

/// A one-page PDF with one line of text.
fn sample(text: &str) -> Vec<u8> {
    let content = format!("BT /F1 12 Tf 50 700 Td ({text}) Tj ET");
    let objects = [
        "<< /Type /Catalog /Pages 2 0 R >>".to_string(),
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>".to_string(),
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R \
         /Resources << /Font << /F1 5 0 R >> >> >>"
            .to_string(),
        format!("<< /Length {} >>\nstream\n{content}\nendstream", content.len()),
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".to_string(),
    ];
    let mut out = String::from("%PDF-1.4\n");
    let mut offsets = Vec::new();
    for (i, object) in objects.iter().enumerate() {
        offsets.push(out.len());
        out += &format!("{} 0 obj\n{object}\nendobj\n", i + 1);
    }
    let start = out.len();
    out += &format!("xref\n0 {}\n0000000000 65535 f \n", objects.len() + 1);
    for offset in offsets {
        out += &format!("{offset:010} 00000 n \n");
    }
    out += &format!("trailer << /Size {} /Root 1 0 R >>\nstartxref\n{start}\n%%EOF\n", objects.len() + 1);
    out.into_bytes()
}

fn folder(name: &str) -> PathBuf {
    let path = std::env::temp_dir().join(format!("quadra-test-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&path);
    std::fs::create_dir_all(&path).unwrap();
    path
}

/// The key that shortcuts have, as `secondary` in `menu.rs`.
const COMMAND: &str = if cfg!(windows) { "ctrl" } else { "cmd" };

/// Events from the window, in order, keeping the ones a test hasn't asked for.
struct Events {
    receiver: Receiver<Message>,
    skipped: Vec<(String, Value)>,
}

impl Events {
    fn new(receiver: Receiver<Message>) -> Self {
        Self { receiver, skipped: Vec::new() }
    }

    /// The payload of the first unread event called `name`.
    fn next(&mut self, name: &str) -> Value {
        if let Some(i) = self.skipped.iter().position(|(skipped, _)| skipped == name) {
            return self.skipped.remove(i).1;
        }
        loop {
            match self.receiver.recv_timeout(Duration::from_secs(10)) {
                Ok(Message::Event(event)) if event.name == name => return event.payload,
                Ok(Message::Event(event)) => self.skipped.push((event.name.to_string(), event.payload)),
                Ok(_) => {}
                Err(error) => panic!("no `{name}` event: {error}; got {:?}", self.skipped),
            }
        }
    }
}

#[cfg(windows)]
#[test]
fn gives_the_daily_check_to_windows() {
    let name = format!("Quadra test {}", std::process::id());
    assert!(!daily::is_scheduled(&name));
    let task = daily::task(Path::new(r"C:\Users\Nicolò\A & B\Quadra.exe"));
    // Twice, as after an update that moved the app.
    daily::schedule(&name, &task).unwrap();
    daily::schedule(&name, &task).unwrap();
    let query = std::process::Command::new(crate::system::tool("schtasks.exe")).args(["/Query", "/XML", "/TN", &name]).output();
    let kept = String::from_utf8_lossy(&query.unwrap().stdout).replace('\0', "");
    let scheduled = daily::is_scheduled(&name);
    daily::forget(&name).unwrap();
    assert!(scheduled && !daily::is_scheduled(&name));
    assert!(kept.contains(r"A &amp; B\Quadra.exe") && kept.contains("<Arguments>background</Arguments>"), "{kept}");
    assert!(kept.contains("T10:00:00"), "{kept}");
}

#[cfg(windows)]
#[test]
fn a_figure_slightly_off_level_is_not_sideways() {
    use std::f32::consts::{FRAC_PI_2, PI};
    // The tax office's form for 2026 has some at 6.276, just short of a whole turn.
    assert!([-1., 0., 0.007, 6.276].into_iter().all(|angle| !pdf::pdfium::is_sideways(angle)));
    assert!([FRAC_PI_2, PI, 3. * FRAC_PI_2].into_iter().all(pdf::pdfium::is_sideways));
}

#[cfg(windows)]
#[test]
fn a_window_goes_inside_the_screen() {
    use windows::Win32::Foundation::RECT;
    let rect = |left, top, right, bottom| RECT { left, top, right, bottom };
    let screen = rect(0, 0, 1024, 720);
    let inside = |window| crate::system::inside(window, screen);
    // Larger both ways, as it opens on a small screen.
    assert_eq!(inside(rect(-108, -46, 1132, 814)), screen);
    assert_eq!(inside(rect(100, -20, 500, 300)), rect(100, 0, 500, 320));
    // One that is all there stays where it is.
    assert_eq!(inside(rect(100, 50, 500, 300)), rect(100, 50, 500, 300));
}

#[cfg(windows)]
#[test]
fn a_notification_is_a_link_to_its_payslip() {
    use crate::news;
    let about = json!({ "type": "payslip", "month": "2026-12 & «è»" });
    let link = news::link(&about);
    assert_eq!(news::about(&link), Some(about.clone()));
    // Windows can add a slash to it, and any page can have one that says nothing.
    assert_eq!(news::about(&format!("{link}/")), Some(about));
    assert_eq!(news::about("buste-paga:è"), Some(Value::Null));
    assert_eq!(news::about("run"), None);

    let toast = news::toast("Netto <1.234 €>", "\"Dicembre\" & altro", &link).unwrap();
    assert_eq!(toast.InnerText().unwrap().to_string(), "Netto <1.234 €>\"Dicembre\" & altro");
}

#[cfg(target_os = "macos")]
#[test]
fn describes_the_daily_check_to_macos() {
    let file = folder("daily").join("agent.plist");
    std::fs::write(&file, daily::agent(Path::new("/Applications/A & <B>.app"))).unwrap();
    let read = |key: &str| {
        let output = std::process::Command::new("/usr/bin/plutil").args(["-extract", key, "raw"]).arg(&file).output();
        String::from_utf8(output.unwrap().stdout).unwrap().trim().to_string()
    };
    assert_eq!(read("ProgramArguments.0"), "/Applications/A & <B>.app/Contents/MacOS/Quadra");
    assert_eq!(read("ProgramArguments.1"), "background");
    assert_eq!(read("StartCalendarInterval.Hour"), "10");
}

#[test]
fn reads_and_draws_a_pdf() {
    let path = folder("pdf").join("a.pdf");
    std::fs::write(&path, sample("Gennaio 2027")).unwrap();

    let document = pdf::read(&path).unwrap();
    assert_eq!(document["text"].as_str().unwrap().trim(), "Gennaio 2027");
    let row = &document["rows"][0];
    assert_eq!(row["tokens"][0]["text"], "Gennaio 2027");
    assert!((row["y"].as_f64().unwrap() - 700.).abs() < 12.);

    let bitmap = pdf::draw(&path, 0, 595).unwrap();
    let dark: Vec<usize> = bitmap
        .bgra
        .chunks_exact(4)
        .enumerate()
        .filter(|(_, pixel)| pixel[0] < 128)
        .map(|(i, _)| i / 595)
        .collect();
    // The text is near the top, and the top row comes first.
    assert!(!dark.is_empty() && dark.iter().all(|y| (120..150).contains(y)));

    std::fs::write(&path, "not a pdf").unwrap();
    assert!(pdf::read(&path).is_none());
}

#[test]
fn draws_what_is_written_in_a_form() {
    let field = "<< /Type /Annot /Subtype /Widget /FT /Tx /T (n) /V (CIAO) /F 4 /Rect [100 400 300 420] \
                 /DA (/F1 14 Tf 0 g) >>";
    let form = "/AcroForm << /Fields [6 0 R] /DA (/F1 14 Tf 0 g) /DR << /Font << /F1 5 0 R >> >> >>";
    let path = folder("pdf-form").join("a.pdf");
    let mut document = String::from_utf8(sample("Gennaio 2027")).unwrap();
    document.truncate(document.find("xref\n").unwrap());
    let document = document
        .replace("/Type /Catalog", &format!("/Type /Catalog {form}"))
        .replace("/Type /Page /Parent", "/Type /Page /Annots [6 0 R] /Parent");
    // Without the table of where each object is, which readers make again.
    std::fs::write(&path, format!("{document}6 0 obj\n{field}\nendobj\ntrailer << /Size 7 /Root 1 0 R >>\n%%EOF\n")).unwrap();

    let bitmap = pdf::draw(&path, 0, 595).unwrap();
    let rows: Vec<usize> =
        bitmap.bgra.chunks_exact(4).enumerate().filter(|(_, pixel)| pixel[0] < 128).map(|(i, _)| i / 595).collect();
    let inside = |from: usize, to: usize| rows.iter().filter(|y| (from..to).contains(*y)).count();
    // The page's own text, then the field's, which is 400 points from the bottom.
    assert!(inside(120, 150) > 20 && inside(420, 444) > 20, "{} {}", inside(120, 150), inside(420, 444));
}

/// What a plugin adds to the sample PDF.
fn plugged(name: &str, source: &str) -> Value {
    let home = folder(name);
    let (pdf, js) = (home.join("a.pdf"), home.join("mine.js"));
    std::fs::write(&pdf, sample("Gennaio 2027")).unwrap();
    std::fs::write(&js, source).unwrap();
    pdf::read_with(&pdf, &[plugins::Plugin::load(&js).unwrap()]).unwrap()
}

#[test]
fn a_plugin_reads_the_pdfs_that_it_knows() {
    let document = plugged(
        "plugin",
        r#"const month = (text) => text.match(/Gennaio (\d+)/)?.[1];
        export default {
            format: 1,
            country: "it",
            matches: ({ text }) => month(text) !== undefined,
            read: ({ rows, text }) => ({ year: Number(month(text)), first: rows[0].tokens[0].text }),
        };"#,
    );
    assert_eq!(
        document["plugin"],
        json!({
            "file": "mine.js", "format": 1, "country": "it", "error": null,
            "reading": { "year": 2027, "first": "Gennaio 2027" },
        })
    );
    assert_eq!(document["pluginErrors"], Value::Null);

    let other = plugged("plugin-other", "export default { matches: () => false, read: () => ({}) };");
    assert_eq!((&other["plugin"], &other["pluginErrors"]), (&Value::Null, &Value::Null));
}

#[test]
fn a_plugin_gets_what_the_app_leaves_out() {
    let home = folder("plugin-whole");
    let (pdf, js) = (home.join("a.pdf"), home.join("mine.js"));
    let text = format!("Teamsystem {}", "0".repeat(66));
    std::fs::write(&pdf, sample(&text)).unwrap();
    std::fs::write(&js, "export default { matches: () => true, read: ({ rows }) => rows[0].tokens[0].text };").unwrap();
    let document = pdf::read_with(&pdf, &[plugins::Plugin::load(&js).unwrap()]).unwrap();
    assert_eq!(document["plugin"]["reading"], text);
    assert_eq!(pdf::read_whole(&pdf).unwrap()["rows"][0]["tokens"][0]["text"], text);
    // The app's own reader still has a part of it.
    assert!(document["rows"][0]["tokens"][0]["text"].as_str().unwrap().len() < text.len());
}

#[test]
fn a_broken_plugin_says_why() {
    let reading = plugged("plugin-throws", "export default { matches: () => true, read: () => { throw new Error('no net') } };");
    assert_eq!(reading["plugin"]["error"], "Error: no net");

    let why = |name: &str, source: &str| {
        let document = plugged(name, source);
        assert_eq!(document["plugin"], Value::Null, "{name}");
        document["pluginErrors"][0].as_str().unwrap().to_string()
    };
    assert!(why("plugin-syntax", "export default {").starts_with("mine.js: "));
    assert!(why("plugin-shape", "export const read = 1;").contains("export default"));
    assert!(why("plugin-stuck", "export default { matches() { for (;;) {} }, read() {} };").contains("too long"));
}

#[test]
fn a_plugin_cannot_reach_anything_else() {
    let names = "['fetch', 'require', 'process', 'std', 'os', 'Bun', 'Deno', 'WebSocket', 'XMLHttpRequest', '__host']";
    let source = format!(
        "export default {{ matches: () => true, read: () => {names}.filter((name) => name in globalThis) }};"
    );
    assert_eq!(plugged("plugin-globals", &source)["plugin"]["reading"], json!([]));
    for module in ["fs", "std", "os", "./other.js"] {
        let source = format!("import * as all from '{module}'; export default {{ matches: () => true, read: () => 1 }};");
        let document = plugged("plugin-imports", &source);
        assert_eq!(document["plugin"], Value::Null, "{module}");
        assert!(document["pluginErrors"][0].is_string(), "{module}");
    }
}

// One test, because the folder is chosen once per process.
#[gpui_kit::test]
fn a_dropped_file_reaches_the_app_and_the_folder(cx: &mut TestAppContext) {
    let home = folder("home");
    let library = home.join("Documents/payslips");
    let outside = folder("outside").join("cedolino.pdf");
    std::fs::write(&outside, sample("Gennaio 2027")).unwrap();
    // SAFETY: no other thread of this test reads the environment yet.
    unsafe {
        std::env::remove_var("QUADRA_DIR");
        std::env::set_var(if cfg!(windows) { "USERPROFILE" } else { "HOME" }, &home);
        std::env::set_var("LOCALAPPDATA", home.join("AppData/Local"));
        std::env::set_var("QUADRA_SOCKET", home.join("control.sock"));
    }

    cx.update(gpui_kit::init);
    let (sender, receiver) = channel();
    let mut events = Events::new(receiver);
    let mut registry = Registry::default();
    registry.insert("library", library::element);
    registry.insert("pdf", viewer::element);
    registry.insert("dropzone", dropzone::element);
    let (view, cx) = cx.add_window_view(|_, _| EffectView::new(sender, Rc::new(registry)));
    let show = |actions: Value| {
        serde_json::from_value(json!({
            "root": [1],
            "upsert": [
                { "id": 1, "tag": "library", "children": [2, 3], "style": { "size_full": true },
                  "props": { "actions": actions } },
                { "id": 2, "tag": "pdf", "style": { "w": 332, "h": 874 },
                  "props": { "path": library.join("2026-12.pdf"), "hash": "a", "pages": [{ "width": 595, "height": 842 }] } },
                { "id": 3, "tag": "dropzone", "style": { "w": 220, "h": 400 },
                  "props": { "title": "Rilascia", "accent": "#2A6FC9", "background": "#FFFFFF" } },
            ],
        }))
        .unwrap()
    };
    view.update_in(cx, |view, window, cx| view.apply(show(json!([])), window, cx));
    cx.run_until_parked();
    // The folder is created when it's missing, and watched from then on.
    let found = events.next("library");
    assert_eq!((&found["error"], &found["documents"]), (&Value::Null, &json!([])));
    std::fs::write(library.join("2026-12.pdf"), sample("Dicembre 2026")).unwrap();
    assert_eq!(events.next("library")["documents"].as_array().unwrap().len(), 1);

    // The page fills the pane's width, less the margins.
    let scale = events.next("scaled").as_f64().unwrap();
    assert!((scale - 300. / 595.).abs() < 0.001);

    // Drop a file on the window.
    let position = point(px(100.), px(100.));
    let paths = ExternalPaths([outside.clone()].into_iter().collect());
    assert!(cx.debug_bounds("dropzone").is_none());
    cx.simulate_event(FileDropEvent::Entered { position, paths: paths.clone() });
    assert!(cx.debug_bounds("dropzone").is_some());
    cx.simulate_event(FileDropEvent::Exited);
    assert!(cx.debug_bounds("dropzone").is_none());
    cx.simulate_event(FileDropEvent::Entered { position, paths });
    cx.simulate_event(FileDropEvent::Submit { position });
    assert!(cx.debug_bounds("dropzone").is_none());
    let offered = events.next("offered");
    assert_eq!(offered["documents"][0]["file"], "cedolino.pdf");
    assert!(!library.join("2027-01.pdf").exists());

    // The app answers by asking for a copy, once however often it's drawn.
    let copy = json!([{ "id": 1, "type": "import", "from": outside, "name": "2027-01.pdf" }]);
    for _ in 0..2 {
        view.update_in(cx, |view, window, cx| view.apply(show(copy.clone()), window, cx));
        cx.run_until_parked();
    }
    assert_eq!(events.next("done"), json!({ "id": 1, "error": null }));
    assert_eq!(events.next("library")["documents"].as_array().unwrap().len(), 2);

    // A chosen theme is applied and kept.
    assert_eq!(Settings::load(), Settings::default());
    assert_eq!(events.next("appearance"), json!(false));
    let theme = json!([{ "id": 2, "type": "theme", "theme": "dark" }]);
    view.update_in(cx, |view, window, cx| view.apply(show(theme), window, cx));
    cx.run_until_parked();
    assert_eq!(Settings::load().theme, Theme::Dark);
    assert_eq!(events.next("appearance"), json!(true));

    // So is automatic sync, next to the theme.
    let auto = json!([{ "id": 3, "type": "auto-sync", "on": true }]);
    view.update_in(cx, |view, window, cx| view.apply(show(auto), window, cx));
    cx.run_until_parked();
    assert_eq!(Settings::load(), Settings { theme: Theme::Dark, auto_sync: true, ..Settings::default() });

    // And the figures that are hidden, with the things to check that were put away.
    let hidden = json!([
        { "id": 31, "type": "hide-amounts", "on": true },
        { "id": 32, "type": "dismissed", "texts": ["PIN.pdf: ignorato.", "Mancano buste paga.", 7] },
    ]);
    view.update_in(cx, |view, window, cx| view.apply(show(hidden), window, cx));
    cx.run_until_parked();
    let kept = Settings {
        theme: Theme::Dark,
        auto_sync: true,
        hide_amounts: true,
        dismissed: vec!["PIN.pdf: ignorato.".into(), "Mancano buste paga.".into()],
        ..Settings::default()
    };
    assert_eq!(Settings::load(), kept);
    // The window gets them back when it opens, under the names it knows.
    assert_eq!(kept.json()["hideAmounts"], json!(true));
    assert_eq!(kept.json()["dismissed"], json!(["PIN.pdf: ignorato.", "Mancano buste paga."]));
    // Showing them again, and an empty list, are kept too.
    let shown = json!([{ "id": 33, "type": "hide-amounts", "on": false }, { "id": 34, "type": "dismissed", "texts": [] }]);
    view.update_in(cx, |view, window, cx| view.apply(show(shown), window, cx));
    cx.run_until_parked();
    assert_eq!(Settings::load(), Settings { theme: Theme::Dark, auto_sync: true, ..Settings::default() });

    // What is written for a year's 730 is kept as it was typed, without what isn't a text.
    let here = library::folder();
    let typed = json!([{
        "id": 35,
        "type": "declared",
        "path": here,
        "years": {
            "2031": { "medical": "1.250", "resident": "it", "credits": null, "deductible": 40 },
            "2032": { "medical": null },
            "2033": "tutto",
        },
    }]);
    view.update_in(cx, |view, window, cx| view.apply(show(typed), window, cx));
    cx.run_until_parked();
    let written = json!({ "2031": { "medical": "1.250", "resident": "it" } });
    assert_eq!(Settings::load().json()["declared"], written);
    // It is about the payslips of the window's folder. The window gets it back when it opens
    // on them, and not on those of another folder, chosen since or set by `QUADRA_DIR`.
    assert_eq!(Settings::load().declared_for.as_deref(), Some(here.as_path()));
    assert_eq!(Settings::load().told(&here)["declared"], written);
    assert_eq!(Settings::load().told(&outside)["declared"], json!({}));
    assert_eq!(Settings::load().told(&outside)["theme"], json!("dark"));
    // The other settings are as they were, and a change of theirs leaves it there.
    assert_eq!(Settings::load().theme, Theme::Dark);
    let again = json!([{ "id": 36, "type": "hide-amounts", "on": false }]);
    view.update_in(cx, |view, window, cx| view.apply(show(again), window, cx));
    cx.run_until_parked();
    assert_eq!(Settings::load().json()["declared"], written);
    // Emptying the fields empties it.
    let emptied = json!([{ "id": 37, "type": "declared", "years": {} }]);
    view.update_in(cx, |view, window, cx| view.apply(show(emptied), window, cx));
    cx.run_until_parked();
    assert_eq!(Settings::load(), Settings { theme: Theme::Dark, auto_sync: true, ..Settings::default() });

    // The menu's shortcuts reach the app by the names that `Menu.ts` knows.
    for (keys, item) in [("6", "lines"), ("shift-h", "hide"), ("5", "forecast")] {
        cx.simulate_keystrokes(&format!("{COMMAND}-{keys}"));
        assert_eq!(events.next("menu"), json!(item));
    }

    // An automatic check skips a payslip from Deel that was turned down.
    let cli = fake_deel(
        "deel-seen",
        r#"case "$*" in
    "people me get --json") echo '{"data":{"hris_profile_id":"af37"}}' ;;
    *list*) echo '{"data":[{"id":"x-p","from":"2026-12-01","status":"PUBLISHED"}]}' ;;
    *) exit 1 ;;
esac"#,
    );
    let downloads = folder("deel-downloads");
    assert!(deel::fetch_with(&cli, &downloads, true).is_err());
    std::fs::create_dir_all(deel::downloads()).unwrap();
    let declined = deel::downloads().join("2026-12-x-p.pdf");
    std::fs::write(&declined, sample("Dicembre 2026")).unwrap();
    let decline = json!([{ "id": 4, "type": "decline", "from": declined }, { "id": 5, "type": "decline", "from": outside }]);
    view.update_in(cx, |view, window, cx| view.apply(show(decline), window, cx));
    cx.run_until_parked();
    assert!(!declined.exists() && outside.exists());
    assert_eq!(deel::seen().into_iter().collect::<Vec<_>>(), ["x-p"]);
    // A certificate that was turned down is remembered by its ID too.
    let certificate = deel::downloads().join("CU-2025-vg41.pdf");
    std::fs::write(&certificate, sample("Dicembre 2026")).unwrap();
    let decline = json!([{ "id": 41, "type": "decline", "from": certificate }]);
    view.update_in(cx, |view, window, cx| view.apply(show(decline), window, cx));
    cx.run_until_parked();
    assert!(!certificate.exists());
    assert_eq!(deel::seen().into_iter().collect::<Vec<_>>(), ["vg41", "x-p"]);
    let fetched = deel::fetch_with(&cli, &downloads, true).unwrap();
    assert_eq!((&fetched["total"], &fetched["same"]), (&json!(1), &json!(1)));
    // Asking for an import still tries everything.
    assert!(deel::fetch_with(&cli, &downloads, false).is_err());

    // A new plugin reads the PDFs again, without any of them changing.
    let plugin = plugins::folder().join("mine.js");
    assert!(plugin.starts_with(&home));
    std::fs::write(&plugin, "export default { matches: () => true, read: () => 1 };").unwrap();
    assert_eq!(events.next("library")["documents"][0]["plugin"]["reading"], 1);

    // Turned off, it stays there and reads nothing. It's the same for the command line.
    events.skipped.clear();
    let switch = |id: u64, name: &str, on: bool| json!([{ "id": id, "type": "plugin", "name": name, "on": on }]);
    view.update_in(cx, |view, window, cx| view.apply(show(switch(6, "mine.js", false)), window, cx));
    cx.run_until_parked();
    assert_eq!(events.next("done"), json!({ "id": 6, "error": null }));
    assert_eq!(events.next("plugins"), json!([{ "file": "mine.js", "on": false }]));
    assert_eq!(events.next("library")["documents"][0]["plugin"], Value::Null);
    assert!(plugin.exists() && plugins::active().is_empty());
    view.update_in(cx, |view, window, cx| view.apply(show(switch(7, "mine.js", true)), window, cx));
    cx.run_until_parked();
    assert_eq!(events.next("done"), json!({ "id": 7, "error": null }));
    assert_eq!(events.next("plugins"), json!([{ "file": "mine.js", "on": true }]));
    assert_eq!(events.next("library")["documents"][0]["plugin"]["reading"], 1);
    assert!(plugins::switch("other.js", false).is_err());

    // Taken away, it also forgets that it was off. The app uses the Trash, which tests leave alone.
    plugins::switch("mine.js", false).unwrap();
    let delete = |path: &Path| std::fs::remove_file(path).map_err(|error| error.to_string());
    assert!(plugins::remove("../settings.json", delete).is_err());
    assert!(plugins::remove("mine.js", |_| Err("no".into())).is_err() && plugin.exists());
    plugins::remove("mine.js", delete).unwrap();
    assert_eq!(std::fs::read_to_string(plugins::folder().join("disabled.json")).unwrap(), "[]");
    let remove = json!([{ "id": 8, "type": "plugin-remove", "name": "mine.js" }]);
    view.update_in(cx, |view, window, cx| view.apply(show(remove), window, cx));
    cx.run_until_parked();
    assert_eq!(events.next("done"), json!({ "id": 8, "error": "il plugin mine.js non è installato" }));
    while events.next("plugins") != json!([]) {}
    while events.next("library")["documents"][0]["plugin"] != Value::Null {}

    // An export goes where the dialog says, over a file that it asked about, or nowhere.
    let exported = folder("exported").join("voci.csv");
    std::fs::write(&exported, "old").unwrap();
    // Another name for the old file, which shows whether anything writes inside it.
    let old = exported.with_file_name("old.csv");
    std::fs::hard_link(&exported, &old).unwrap();
    // Who can read it: its mode, and a list of who else.
    #[cfg(target_os = "macos")]
    let access = || {
        let listed = std::process::Command::new("/bin/ls").arg("-le").arg(&exported).output().unwrap();
        let listed = String::from_utf8(listed.stdout).unwrap();
        (listed[..10].to_string(), listed.lines().skip(1).map(str::to_string).collect::<Vec<_>>())
    };
    #[cfg(target_os = "macos")]
    for change in [["600"].as_slice(), &["+a", "group:staff allow read"]] {
        assert!(std::process::Command::new("/bin/chmod").args(change).arg(&exported).status().unwrap().success());
    }
    #[cfg(target_os = "macos")]
    let private = access();
    #[cfg(target_os = "macos")]
    assert_eq!((private.0.as_str(), private.1.len()), ("-rw-------", 1));
    let export = |id: u64| json!([{ "id": id, "type": "export", "name": "buste-paga.csv", "text": "Voce;Importo\n" }]);
    view.update_in(cx, |view, window, cx| view.apply(show(export(9)), window, cx));
    cx.simulate_new_path_selection(|_| None);
    cx.run_until_parked();
    assert_eq!(events.next("done"), json!({ "id": 9, "error": null }));
    assert_eq!(std::fs::read_to_string(&exported).unwrap(), "old");
    view.update_in(cx, |view, window, cx| view.apply(show(export(10)), window, cx));
    cx.simulate_new_path_selection(|directory| {
        assert_eq!(directory, home.join("Documents"));
        Some(exported.clone())
    });
    cx.run_until_parked();
    assert_eq!(events.next("done"), json!({ "id": 10, "error": null }));
    assert_eq!(std::fs::read_to_string(&exported).unwrap(), "Voce;Importo\n");
    // The new file took its place whole, so a write that fails halfway would have left it.
    assert_eq!(std::fs::read_to_string(&old).unwrap(), "old");
    assert_eq!(std::fs::read_dir(exported.parent().unwrap()).unwrap().count(), 2);
    // And whoever couldn't read the old one can't read this one.
    #[cfg(target_os = "macos")]
    assert_eq!(access(), private);
    view.update_in(cx, |view, window, cx| view.apply(show(export(11)), window, cx));
    cx.simulate_new_path_selection(|_| Some(home.join("missing/voci.csv")));
    cx.run_until_parked();
    assert!(events.next("done")["error"].is_string());
    // Where there was nothing, there is a new file.
    let new = exported.with_file_name("new.csv");
    view.update_in(cx, |view, window, cx| view.apply(show(export(12)), window, cx));
    cx.simulate_new_path_selection(|_| Some(new.clone()));
    cx.run_until_parked();
    assert_eq!(events.next("done"), json!({ "id": 12, "error": null }));
    assert_eq!(std::fs::read_to_string(&new).unwrap(), "Voce;Importo\n");

    // A file already there stays as it is.
    assert!(library::import(&outside, "2026-12.pdf", false).is_err());
    assert_eq!(std::fs::read(library.join("2026-12.pdf")).unwrap(), sample("Dicembre 2026"));

    // Another folder can have the same file, down to its date, and is watched too.
    let other = folder("other");
    let (from, copy) = (library.join("2026-12.pdf"), other.join("2026-12.pdf"));
    std::fs::copy(&from, &copy).unwrap();
    let date = std::fs::metadata(&from).unwrap().modified().unwrap();
    std::fs::File::options().write(true).open(&copy).unwrap().set_modified(date).unwrap();
    library::move_to(other.clone()).unwrap();
    assert_eq!(library::folder(), other);
    let moved = events.next("library");
    assert_eq!(moved["folder"], json!(other));
    assert_eq!(moved["documents"].as_array().unwrap().len(), 1);
    assert_eq!(moved["documents"][0]["path"], json!(other.join("2026-12.pdf")));
    std::fs::write(other.join("2027-01.pdf"), sample("Gennaio 2027")).unwrap();
    assert_eq!(events.next("library")["documents"].as_array().unwrap().len(), 2);
    assert!(library.join("2027-01.pdf").exists());
}

#[test]
fn the_widget_has_no_figures_while_the_app_hides_them() {
    let (plain, hidden) = (json!({ "net": "1.234,56 €" }), json!({ "net": "••• €" }));
    assert_eq!(widget::pick(plain.clone(), Some(hidden.clone()), false), Some(plain.clone()));
    assert_eq!(widget::pick(plain.clone(), Some(hidden.clone()), true), Some(hidden));
    // A command that sends only the one with figures doesn't get to show it.
    assert_eq!(widget::pick(plain.clone(), None, true), None);
    assert_eq!(widget::pick(plain.clone(), None, false), Some(plain));
}

#[cfg(target_os = "macos")]
#[test]
fn the_widgets_are_renewed_once_for_each_version() {
    let path = folder("widget-version").join("widget-version.json");
    assert!(widget::is_new(&path, "1.3.0"));
    crate::settings::write(&path, &json!("1.3.0")).unwrap();
    assert!(!widget::is_new(&path, "1.3.0"));
    assert!(widget::is_new(&path, "1.4.0"));
}

#[test]
fn fits_a_page_in_its_pane() {
    use viewer::Fit;
    let page = (600., 800.);
    let (wide, tall) = ((1232., 432.), (332., 832.));
    assert_eq!(Fit::Page.scale(wide, page), 0.5);
    assert_eq!(Fit::Width.scale(wide, page), 2.);
    assert_eq!(Fit::Page.scale(tall, page), 0.5);
    assert_eq!(Fit::Scale(1.5).scale(tall, page), 1.5);
}

#[gpui_kit::test]
fn scrolls_through_the_pages(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let (sender, receiver) = channel();
    let mut events = Events::new(receiver);
    let mut registry = Registry::default();
    registry.insert("pdf", viewer::element);
    let (view, cx) = cx.add_window_view(|_, _| EffectView::new(sender, Rc::new(registry)));
    // Two pages at half size: 16 px of margin, 421 px of page, 16 px between.
    let show = |jump: u64, mark: Value| {
        let page = json!({ "width": 595, "height": 842 });
        serde_json::from_value(json!({
            "root": [1],
            "upsert": [{ "id": 1, "tag": "pdf", "style": { "w": 400, "h": 453 }, "props": {
                "path": "/none.pdf", "hash": "a", "pages": [page, page], "fit": "page",
                "jump": { "id": jump, "page": 1 - jump % 2 }, "mark": mark,
            } }],
        }))
        .unwrap()
    };
    let apply = |cx: &mut gpui_kit::VisualTestContext, jump, mark| {
        view.update_in(cx, |view, window, cx| view.apply(show(jump, mark), window, cx));
        cx.run_until_parked();
    };
    apply(cx, 0, Value::Null);
    assert_eq!(events.next("scaled"), json!(0.5));
    // The jump that was there from the start is ignored.
    assert_eq!(events.next("turned"), json!(0));

    let position = point(px(200.), px(200.));
    let delta = ScrollDelta::Pixels(point(px(0.), px(-300.)));
    cx.simulate_event(ScrollEvent { position, delta, ..Default::default() });
    cx.run_until_parked();
    assert_eq!(events.next("turned"), json!(1));

    apply(cx, 1, Value::Null);
    assert_eq!(events.next("turned"), json!(0));
    apply(cx, 2, Value::Null);
    assert_eq!(events.next("turned"), json!(1));
    // A highlighted line on the other page comes into view.
    apply(cx, 2, json!({ "page": 0, "y": 800 }));
    assert_eq!(events.next("turned"), json!(0));
}

#[gpui_kit::test]
fn a_list_brings_the_chosen_row_into_sight(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let (sender, receiver) = channel();
    let mut events = Events::new(receiver);
    let mut registry = Registry::default();
    registry.insert("scroller", scroller::element);
    let (view, cx) = cx.add_window_view(|_, _| EffectView::new(sender, Rc::new(registry)));
    // Ten rows of 40 px in a list of 100: two and a half fit. Only the first row answers a
    // press, and only the ninth a click, so each tells that it is under the pointer.
    let show = |shown: Value| {
        let rows = (0..10u64).map(|row| {
            let events: &[&str] = match row {
                0 => &["mouse_down"],
                8 => &["click"],
                _ => &[],
            };
            json!({ "id": 2 + row, "tag": "div", "style": { "h": 40, "w": 200, "flex_none": true }, "events": events })
        });
        let list = json!({
            "id": 1, "tag": "scroller", "children": (2..12).collect::<Vec<u64>>(),
            "style": { "w": 200, "h": 100, "flex": true, "flex_col": true },
            "props": { "shown": shown },
        });
        serde_json::from_value(json!({ "root": [1], "upsert": std::iter::once(list).chain(rows).collect::<Vec<_>>() })).unwrap()
    };
    let apply = |cx: &mut gpui_kit::VisualTestContext, shown| {
        view.update_in(cx, |view, window, cx| view.apply(show(shown), window, cx));
        cx.run_until_parked();
    };
    let (top, bottom) = (point(px(100.), px(10.)), point(px(100.), px(90.)));

    // Nothing asked: the list is at its top, with the first row under the pointer.
    apply(cx, Value::Null);
    cx.simulate_click(top, Modifiers::default());
    events.next("mouse_down");

    // The ninth row comes up from below, only as far as the list's bottom.
    apply(cx, json!({ "index": 8, "key": "a" }));
    cx.simulate_click(bottom, Modifiers::default());
    events.next("click");

    // The same thing at another place, as when rows are added above it, moves nothing.
    apply(cx, json!({ "index": 0, "key": "a" }));
    cx.simulate_click(bottom, Modifiers::default());
    events.next("click");

    // Scrolled away by hand, it stays away while the same thing is asked for.
    let delta = ScrollDelta::Pixels(point(px(0.), px(400.)));
    cx.simulate_event(ScrollEvent { position: top, delta, ..Default::default() });
    cx.run_until_parked();
    apply(cx, json!({ "index": 8, "key": "a" }));
    cx.simulate_click(top, Modifiers::default());
    events.next("mouse_down");

    // Something else at the same place is worth going to.
    apply(cx, json!({ "index": 8, "key": "b" }));
    cx.simulate_click(bottom, Modifiers::default());
    events.next("click");
    // And back up to the first.
    apply(cx, json!({ "index": 0, "key": "c" }));
    cx.simulate_click(top, Modifiers::default());
    events.next("mouse_down");
}

#[test]
fn lays_pages_out_in_the_middle() {
    use viewer::Layout;
    let page = (100., 200.);
    // Both ends count as the first and last page, even when more is in sight.
    let pages = Layout::new(&[page; 3], 1., (300., 400.));
    assert_eq!((pages.current(0., 400.), pages.current(100., 400.), pages.current(264., 400.)), (0, 1, 2));
}

/// A stand-in for Deel's command that answers with `body`, a shell script.
#[cfg(unix)]
fn fake_deel(name: &str, body: &str) -> deel::Cli {
    use std::os::unix::fs::PermissionsExt;
    let program = folder(name).join("deel");
    std::fs::write(&program, format!("#!/bin/sh\n{body}\n")).unwrap();
    std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o755)).unwrap();
    deel::Cli { program, path: "/usr/bin:/bin".into() }
}

/// The same script, run by Git's shell from a `.cmd`, which is what npm makes of a command.
#[cfg(windows)]
fn fake_deel(name: &str, body: &str) -> deel::Cli {
    let folder = folder(name);
    std::fs::write(folder.join("deel"), format!("{body}\n")).unwrap();
    let shell = Path::new(&std::env::var_os("ProgramFiles").unwrap()).join(r"Git\bin\sh.exe");
    std::fs::write(folder.join("deel.cmd"), format!("@\"{}\" \"%~dp0deel\" %*\r\n", shell.display())).unwrap();
    let path = std::env::var_os("PATH").unwrap();
    let program = deel::find(folder.as_os_str(), "deel").unwrap();
    deel::Cli { program, path }
}

#[test]
fn lists_payslips_on_deel() {
    // Turns down the first request, as Deel does when there are too many.
    let cli = fake_deel(
        "deel-list",
        r#"if [ ! -e "$0.asked" ]; then
    touch "$0.asked"; echo '{"error":{"code":"RATE_LIMITED","message":"Too many"}}' >&2; exit 1
fi
case "$*" in
    "people me get --json") echo '{"data":{"hris_profile_id":"af37-1"}}' ;;
    "payroll payslips list af37-1 --worker-type eor --json") echo '{"data":[
        {"id":"xp","from":"2026-12-01","status":"PUBLISHED"},{"id":"yk","from":"2027-01-01","status":"PENDING"}]}' ;;
    *) exit 1 ;;
esac"#,
    );
    let (worker, payslips) = cli.payslips().unwrap();
    assert_eq!(worker, "af37-1");
    assert_eq!(payslips, [("xp".to_string(), "2026-12".to_string())]);

    // An ID that could pass for an option is refused.
    let cli = fake_deel("deel-odd", r#"echo '{"data":{"hris_profile_id":"--env=demo"}}'"#);
    assert_eq!(cli.payslips().unwrap_err().code, "unexpected");
}

#[test]
fn lists_the_certificates_on_deel() {
    // Italy's certificate is the one the app reads. Another country's, another kind of
    // document, and one with an ID or a year that can't be one, are left where they are.
    let cli = fake_deel(
        "deel-tax",
        r#"case "$*" in
    "documents tax-documents list --worker-type eor --as worker --json") echo '{"data":[
        {"id":"cu25","url":"https://example.com/a.pdf","type":"CU","year":2025,"country":"IT"},
        {"id":"cu24","url":"https://example.com/b.pdf","type":"cu","year":2024,"country":"it"},
        {"id":"es25","url":"https://example.com/c.pdf","type":"CERTIFICADO","year":2025,"country":"ES"},
        {"id":"w2","url":"https://example.com/d.pdf","type":"W2","year":2025,"country":"IT"},
        {"id":"cuxx","url":"https://example.com/g.pdf","type":"CU","year":2025,"country":"XX"},
        {"id":"--env=demo","url":"https://example.com/e.pdf","type":"CU","year":2025,"country":"IT"},
        {"id":"old","url":"https://example.com/f.pdf","type":"CU","year":25,"country":"IT"}]}' ;;
    *) exit 1 ;;
esac"#,
    );
    let found = cli.certificates().unwrap();
    assert_eq!(
        found,
        [
            ("cu25".to_string(), "2025".to_string(), "https://example.com/a.pdf".to_string()),
            ("cu24".to_string(), "2024".to_string(), "https://example.com/b.pdf".to_string()),
        ]
    );
    // A command from before tax documents has no such list, which is no certificates.
    assert!(fake_deel("deel-old", "exit 1").certificates().is_err());
}

#[test]
fn reads_a_certificate_word_by_word() {
    // A form is read box by box: each word is a token of its own, where it is on the page.
    let path = folder("pdf-cu").join("cu.pdf");
    std::fs::write(&path, sample("COMMI 6-ter e 6-quater 21 1.234,56")).unwrap();
    let document = pdf::read(&path).unwrap();
    let tokens = document["rows"][0]["tokens"].as_array().unwrap();
    let words: Vec<&str> = tokens.iter().map(|token| token["text"].as_str().unwrap()).collect();
    assert_eq!(words, ["COMMI", "6-ter", "e", "6-quater", "21", "1.234,56"]);
    let starts: Vec<f64> = tokens.iter().map(|token| token["x0"].as_f64().unwrap()).collect();
    assert!(starts.windows(2).all(|pair| pair[0] < pair[1]) && (starts[0] - 50.).abs() < 2., "{starts:?}");
    assert!(tokens.iter().all(|token| token["x1"].as_f64() > token["x0"].as_f64()));

    // The pages about a job and about fees say it too: a copy of the tax office's can have
    // nothing else.
    for title in [
        "CERTIFICAZIONE LAVORO DIPENDENTE, ASSIMILATI ED ASSISTENZA FISCALE",
        "CERTIFICAZIONE LAVORO AUTONOMO, PROVVIGIONI E REDDITI DIVERSI",
    ] {
        std::fs::write(&path, sample(title)).unwrap();
        assert_eq!(pdf::read(&path).unwrap()["rows"][0]["tokens"][0]["text"], "CERTIFICAZIONE", "{title}");
    }

    // Anything else keeps the words that are close in one token, as payslips need them.
    std::fs::write(&path, sample("COMMI 6-ter 21")).unwrap();
    assert_eq!(pdf::read(&path).unwrap()["rows"][0]["tokens"][0]["text"], "COMMI 6-ter 21");
}

#[test]
fn knows_who_is_signed_in_to_deel() {
    let signed_in = r#"echo '{"data":{"valid":true,"identity":{"full_name":"Ada","organization_name":"Acme"}}}'"#;
    assert_eq!(
        fake_deel("deel-in", signed_in).account().unwrap(),
        Some(json!({ "name": "Ada", "organization": "Acme" }))
    );
    let signed_out = r#"echo '{"error":{"code":"auth.missing","message":"No API token found."}}' >&2; exit 1"#;
    assert!(fake_deel("deel-out", signed_out).account().unwrap().is_none());
    let broken = "echo 'cannot connect' >&2; exit 1";
    assert_eq!(fake_deel("deel-broken", broken).account().unwrap_err().text(), "Deel: cannot connect");
}

/// The test window can't move, and says so with a panic: proof that it was asked.
#[cfg(target_os = "macos")]
#[gpui_kit::test]
#[should_panic(expected = "not implemented")]
fn dragging_the_title_bar_moves_the_window(cx: &mut TestAppContext) {
    use gpui_kit::MouseButton;
    cx.update(gpui_kit::init);
    let (sender, _events) = channel();
    let mut registry = Registry::default();
    registry.insert("titlebar", crate::titlebar::element);
    let (view, cx) = cx.add_window_view(|_, _| EffectView::new(sender, Rc::new(registry)));
    let bar = json!({ "root": [1], "upsert": [{ "id": 1, "tag": "titlebar", "style": { "h": 44, "w_full": true } }] });
    view.update_in(cx, |view, window, cx| view.apply(serde_json::from_value(bar).unwrap(), window, cx));
    cx.run_until_parked();
    cx.simulate_mouse_down(point(px(50.), px(20.)), MouseButton::Left, Modifiers::default());
    cx.simulate_mouse_move(point(px(60.), px(25.)), MouseButton::Left, Modifiers::default());
}

#[test]
fn a_line_goes_through_the_middle_of_its_columns() {
    let bounds = Bounds::new(point(px(10.), px(20.)), size(px(200.), px(100.)));
    let line = area::points(&[0., 0.5, 1., 0.25], bounds);
    let expected = [(35., 120.), (85., 70.), (135., 20.), (185., 95.)].map(|(x, y)| point(px(x), px(y)));
    assert_eq!(line, expected);
    assert!(area::points(&[], bounds).is_empty());
}

#[gpui_kit::test]
fn hovering_marks_a_point_of_the_line(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let (sender, _receiver) = channel();
    let mut registry = Registry::default();
    registry.insert("area", area::element);
    let (view, cx) = cx.add_window_view(|_, _| EffectView::new(sender, Rc::new(registry)));
    let show = serde_json::from_value(json!({
        "root": [1],
        "upsert": [{ "id": 1, "tag": "area", "style": { "w": 200, "h": 100 },
                     "props": { "values": [0.25, 0.75], "color": "#2A6FC9" } }],
    }))
    .unwrap();
    view.update_in(cx, |view, window, cx| view.apply(show, window, cx));
    cx.run_until_parked();
    let mut dots = |x: f32, y: f32| {
        cx.simulate_mouse_move(point(px(x), px(y)), None, Modifiers::default());
        cx.run_until_parked();
        ["dot-0", "dot-1"].map(|dot| cx.debug_bounds(dot).map(|bounds| bounds.center()))
    };
    // Anywhere in a column marks its point.
    assert_eq!(dots(10., 5.), [Some(point(px(50.), px(75.))), None]);
    assert_eq!(dots(120., 90.), [None, Some(point(px(150.), px(25.)))]);
    assert_eq!(dots(300., 90.), [None, None]);
}

#[gpui_kit::test]
fn a_line_lets_the_pointer_reach_the_columns_under_it(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let (sender, receiver) = channel();
    let mut events = Events::new(receiver);
    let mut registry = Registry::default();
    registry.insert("hint", hint::element);
    registry.insert("area", area::element);
    let (view, cx) = cx.add_window_view(|_, _| EffectView::new(sender, Rc::new(registry)));
    let cover = json!({ "absolute": true, "top": 0, "left": 0, "w": 100, "h": 100 });
    let show = serde_json::from_value(json!({
        "root": [1],
        "upsert": [
            { "id": 1, "tag": "div", "children": [2, 4], "style": { "relative": true, "w": 100, "h": 100 } },
            { "id": 2, "tag": "div", "children": [3], "style": cover, "events": ["click"] },
            { "id": 3, "tag": "hint", "style": cover, "props": { "title": "Maggio 2026", "rows": [] } },
            { "id": 4, "tag": "area", "style": cover, "props": { "values": [0.5], "color": "#2A6FC9" } },
        ],
    }))
    .unwrap();
    view.update_in(cx, |view, window, cx| view.apply(show, window, cx));
    cx.run_until_parked();
    let position = point(px(50.), px(50.));
    cx.simulate_mouse_move(position, None, Modifiers::default());
    cx.executor().advance_clock(Duration::from_secs(2));
    cx.run_until_parked();
    cx.update(|window, _| window.refresh());
    cx.run_until_parked();
    assert!(cx.debug_bounds("dot-0").is_some() && cx.debug_bounds("hint").is_some());
    cx.simulate_click(position, Modifiers::default());
    events.next("click");
}

#[gpui_kit::test]
fn hovering_shows_the_details_of_a_chart(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let (sender, _receiver) = channel();
    let mut registry = Registry::default();
    registry.insert("hint", hint::element);
    let (view, cx) = cx.add_window_view(|_, _| EffectView::new(sender, Rc::new(registry)));
    let show = serde_json::from_value(json!({
        "root": [1],
        "upsert": [{ "id": 1, "tag": "hint", "style": { "w": 100, "h": 100 }, "props": {
            "title": "Maggio 2026",
            "note": "Una spiegazione abbastanza lunga da non stare tutta quanta su una sola riga.",
            "rows": [{ "name": "RAL", "value": "60.000 €", "color": "#2A6FC9" }, { "name": "Totale", "value": "1 €", "strong": true }],
        } }],
    }))
    .unwrap();
    view.update_in(cx, |view, window, cx| view.apply(show, window, cx));
    cx.run_until_parked();
    assert!(cx.debug_bounds("hint").is_none());
    cx.simulate_mouse_move(point(px(50.), px(50.)), None, Modifiers::default());
    cx.executor().advance_clock(Duration::from_secs(2));
    cx.run_until_parked();
    cx.update(|window, _| window.refresh());
    cx.run_until_parked();
    // The title, two rows, and a note that wraps.
    let shown = cx.debug_bounds("hint").unwrap().size;
    assert!(shown.width < px(300.) && shown.height > px(17. * 5.));
}

#[test]
fn knows_which_assistants_are_connected() {
    let home = folder("agents");
    let known = |before| agents::connections(&home, |program| program != "code", before);
    let status = || known(true);
    let write = |file: &str, text: &str| {
        let file = home.join(file);
        std::fs::create_dir_all(file.parent().unwrap()).unwrap();
        std::fs::write(file, text).unwrap();
    };
    // A project in a folder with the same name isn't a connection.
    write(".claude.json", r#"{ "projects": { "/x/quadra": { "mcpServers": { "quadra": {} } } } }"#);
    // Connected before the app's new name, which still works.
    write(".codex/config.toml", "[mcp_servers.buste-paga]\ncommand = \"x\"\n");
    let agent = |id: &str, connected: bool| json!({ "id": id, "connected": connected });
    assert_eq!(status(), json!([agent("claude", false), agent("codex", true), agent("opencode", false)]));
    // Without the old app there is nothing for it to run, so it can be connected again.
    assert_eq!(known(false), json!([agent("claude", false), agent("codex", false), agent("opencode", false)]));

    write(".claude.json", r#"{ "mcpServers": { "quadra": { "command": "x" } } }"#);
    write(".config/opencode/opencode.jsonc", r#"{ "mcp": { "servers": { "quadra": {} } } } // mine"#);
    assert_eq!(status(), json!([agent("claude", true), agent("codex", true), agent("opencode", true)]));
}

#[cfg(target_os = "macos")]
#[test]
fn an_app_called_buste_paga_gets_its_new_name() {
    use crate::renamed;
    use std::os::unix::fs::symlink;

    let place = |name: &str| {
        let place = folder(name);
        let (apps, commands) = (place.join("Applications"), place.join("bin"));
        std::fs::create_dir_all(&commands).unwrap();
        (apps.join("Buste Paga.app"), apps.join("Quadra.app"), commands)
    };
    let install = |app: &Path, id: &str| {
        for file in ["Contents/MacOS/buste-paga", "Contents/Helpers/quadra"] {
            std::fs::create_dir_all(app.join(file).parent().unwrap()).unwrap();
            std::fs::write(app.join(file), app.to_string_lossy().as_bytes()).unwrap();
        }
        let info = format!(r#"<plist version="1.0"><dict><key>CFBundleIdentifier</key><string>{id}</string></dict></plist>"#);
        std::fs::write(app.join("Contents/Info.plist"), info).unwrap();
    };
    const ID: &str = "ai.aldotestino.buste-paga";
    let delete = |app: &Path| std::fs::remove_dir_all(app).map_err(|error| error.to_string());
    let kept = |_: &Path| -> Result<(), String> { panic!("nothing to remove") };

    // It has updated itself. The link that the README had was made too early, and leads nowhere.
    let (old, new, commands) = place("renamed-update");
    install(&old, ID);
    symlink(old.join("Contents/MacOS/buste-paga"), commands.join("buste-paga")).unwrap();
    symlink(new.join("Contents/Helpers/quadra"), commands.join("quadra")).unwrap();
    assert_eq!(renamed::settle(&old, &commands, kept), Ok(true));
    assert!(new.join("Contents/Helpers/quadra").is_file() && old.is_symlink());
    for command in ["buste-paga", "quadra"] {
        assert!(commands.join(command).is_file(), "{command}");
    }
    // Once only, wherever it's opened from.
    assert_eq!(renamed::settle(&new, &commands, kept), Ok(false));
    assert_eq!(renamed::settle(&old, &commands, kept), Ok(false));

    // The new one was dragged in beside it.
    let (old, new, commands) = place("renamed-both");
    install(&old, ID);
    install(&new, ID);
    symlink(old.join("Contents/MacOS/buste-paga"), commands.join("buste-paga")).unwrap();
    assert_eq!(renamed::settle(&old, &commands, kept), Ok(false));
    assert_eq!(renamed::settle(&new, &commands, delete), Ok(false));
    assert_eq!(std::fs::read_link(&old).unwrap(), Path::new("Quadra.app"));
    assert_eq!(std::fs::read_link(commands.join("quadra")).unwrap(), new.join("Contents/Helpers/quadra"));

    // Somebody else's app with that name stays, and nobody gets a command they never had.
    let (old, new, commands) = place("renamed-other");
    install(&old, "com.example.other");
    install(&new, ID);
    assert_eq!(renamed::settle(&new, &commands, kept), Ok(false));
    assert!(old.is_dir() && !old.is_symlink() && !commands.join("quadra").is_symlink());
}

#[test]
fn finds_the_latest_version() {
    let gh = |name: &str, body: &str| {
        let deel::Cli { program, path } = fake_deel(name, body);
        update::Cli { program, path }.latest()
    };
    let release = |assets: &str| {
        format!(r#"echo '{{"tagName":"v0.10.0","url":"https://example.com","assets":[{assets}]}}'"#)
    };
    let image = format!(
        r#"{{"name":"notes.txt"}},{{"name":"Quadra-0.10.0-other.zip","digest":"sha256:cd34"}},{{"name":"Quadra-0.10.0{}","digest":"sha256:ab12"}}"#,
        update::IMAGE
    );
    let found = gh("gh-new", &release(&image)).unwrap();
    assert_eq!((found.version.as_str(), found.sha256.as_str()), ("0.10.0", "ab12"));
    assert!(update::is_newer("0.10.0", "0.9.1"));
    assert!(!update::is_newer("0.10.0", "0.10.0") && !update::is_newer("0.10.0", "1.0.0"));

    assert!(gh("gh-empty", &release("")).unwrap_err().contains("da scaricare"));
    // What the command really says without a login, and without access.
    let signed_out = "echo 'To get started with GitHub CLI, please run:  gh auth login' >&2
        echo 'Alternatively, populate the GH_TOKEN environment variable with a GitHub API authentication token.' >&2; exit 4";
    assert!(gh("gh-out", signed_out).unwrap_err().contains("«gh auth login»"));
    assert!(gh("gh-hidden", "echo 'release not found' >&2; exit 1").unwrap_err().contains("non può vedere"));
}

/// Selected text was there, in a gray that couldn't be told from the field.
#[gpui_kit::test]
fn selected_text_is_colored(cx: &mut TestAppContext) {
    cx.update(|cx| {
        gpui_kit::init(cx);
        for mode in [ThemeMode::Light, ThemeMode::Dark] {
            Widgets::change(mode, None, cx);
            field::color_selection(cx);
            let tokens = gpui_kit::base::Theme::global(cx).tokens;
            let selection = gpui_kit::base::input::InputEditorStyle::default().resolved(&tokens).selection;
            assert!(selection.s > 0.5 && selection.a > 0.3, "{selection:?}");
        }
    });
}

#[gpui_kit::test]
fn a_menu_sends_the_choice_made_with_the_keyboard(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let (sender, receiver) = channel();
    let mut events = Events::new(receiver);
    let mut registry = Registry::default();
    registry.insert("select", select::element);
    let (view, cx) = cx.add_window_view(|_, _| EffectView::new(sender, Rc::new(registry)));
    let show = serde_json::from_value(json!({
        "root": [1],
        "upsert": [{ "id": 1, "tag": "select", "style": { "w": 200, "h": 32 }, "events": ["choose"], "props": {
            "label": "Dove lavori",
            "options": [{ "name": "Italia", "selected": true }, { "name": "Spagna", "selected": false }],
        } }],
    }))
    .unwrap();
    view.update_in(cx, |view, window, cx| view.apply(show, window, cx));
    cx.run_until_parked();
    cx.simulate_click(point(px(50.), px(16.)), Modifiers::default());
    cx.run_until_parked();
    cx.simulate_keystrokes("down down enter");
    cx.run_until_parked();
    assert_eq!(events.next("choose"), 1);
}

#[gpui_kit::test]
fn a_menu_can_be_pressed_by_voiceover_and_says_what_is_chosen(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let (sender, _receiver) = channel();
    let mut registry = Registry::default();
    registry.insert("select", select::element);
    let (view, cx) = cx.add_window_view(|_, _| EffectView::new(sender, Rc::new(registry)));
    let show = serde_json::from_value(json!({
        "root": [1],
        "upsert": [{ "id": 1, "tag": "select", "style": { "w": 200, "h": 32 }, "events": ["choose"], "props": {
            "label": "Dove lavori",
            "options": [{ "name": "Italia", "selected": true }, { "name": "Spagna", "selected": false }],
        } }],
    }))
    .unwrap();
    view.update_in(cx, |view, window, cx| view.apply(show, window, cx));
    cx.simulate_accessibility_activation();
    cx.run_until_parked();
    let tree = cx.update(|window, _| window.debug_a11y_tree_json()).unwrap();
    let tree: Value = serde_json::from_str(&tree).unwrap();
    let button = tree["nodes"].as_object().unwrap().values().find(|node| node["aria"]["role"] == "Button").unwrap();
    assert_eq!(button["aria"]["label"], "Dove lavori, Italia");
    let actions = button["aria"]["on_action"].as_array().unwrap();
    assert!(actions.contains(&json!("Click")), "{actions:?}");
}

#[gpui_kit::test]
fn the_arrows_change_a_number_and_not_its_field(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let (sender, receiver) = channel();
    let mut events = Events::new(receiver);
    let mut registry = Registry::default();
    registry.insert("stepper", stepper::element);
    let (view, cx) = cx.add_window_view(|_, _| EffectView::new(sender, Rc::new(registry)));
    let show = serde_json::from_value(json!({
        "root": [1],
        "upsert": [
            { "id": 1, "tag": "div", "children": [2], "events": ["key_down"], "props": { "key_filter": { "keys": ["up", "down"] } } },
            { "id": 2, "tag": "stepper", "children": [3], "style": { "w": 200, "h": 32 }, "events": ["step"],
              "props": { "label": "RAL", "value": 34020, "step": 1000, "min": 0, "max": 1000000 } },
            { "id": 3, "tag": "input", "style": { "w": 200, "h": 32 }, "events": ["change"], "props": { "value": "34.020" } },
        ],
    }))
    .unwrap();
    view.update_in(cx, |view, window, cx| view.apply(show, window, cx));
    cx.run_until_parked();
    cx.simulate_click(point(px(50.), px(16.)), Modifiers::default());
    cx.run_until_parked();
    for (keys, by) in [("up", 1.), ("down", -1.), ("alt-up", 0.1), ("alt-down", -0.1)] {
        cx.simulate_keystrokes(keys);
        cx.run_until_parked();
        assert_eq!(events.next("step"), by, "{keys}");
    }
    // The page around it doesn't get them, and typing still works.
    cx.simulate_keystrokes(&format!("{COMMAND}-a 5"));
    cx.run_until_parked();
    assert_eq!(events.next("change"), "5");
    assert!(!events.skipped.iter().any(|(name, _)| name == "key_down"), "{:?}", events.skipped);
}

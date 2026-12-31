//! Reads and draws PDFs, with PDFKit on a Mac and PDFium on Windows.

#[cfg(target_os = "macos")]
mod pdfkit;
#[cfg(windows)]
pub mod pdfium;

use std::{
    hash::{DefaultHasher, Hash, Hasher},
    path::Path,
};

#[cfg(target_os = "macos")]
use pdfkit as engine;
#[cfg(windows)]
use pdfium as engine;
use serde_json::{Value, json};

use crate::plugins::{self, Plugin};

/// Characters closer than this to the previous one belong to the same token.
const TOKEN_GAP: f64 = 8.;
/// A smaller gap that still reads as a space.
const SPACE_GAP: f64 = 1.2;
/// Characters whose middles are closer than this share a row.
const ROW_HEIGHT: f64 = 4.;
/// Teamsystem payslips print an attendance calendar right of the amounts.
const TEAMSYSTEM: (&str, f64) = ("teamsystem", 445.);
/// What a "Certificazione Unica" says of itself, whoever prints it: the law it is for, or the
/// title of its page about a job or about fees. The tax office's own copies can have the first
/// as a drawing.
const CERTIFICATE: [&str; 3] = [
    "COMMI 6-ter e 6-quater",
    "CERTIFICAZIONE LAVORO DIPENDENTE, ASSIMILATI ED ASSISTENZA FISCALE",
    "CERTIFICAZIONE LAVORO AUTONOMO, PROVVIGIONI E REDDITI DIVERSI",
];

/// A character, with where it starts, its width and the height of its middle.
#[derive(Clone)]
struct Glyph {
    c: char,
    x: f64,
    w: f64,
    y: f64,
    /// Whether the file has a space before it, however narrow.
    spaced: bool,
}

/// A word, with where it starts and ends and the height of its middle.
pub struct Word {
    text: String,
    x0: f64,
    x1: f64,
    y: f64,
}

/// A page's size, in points, and what is written in it.
pub struct Page {
    width: f64,
    height: f64,
    text: String,
    glyphs: Vec<Glyph>,
}

/// Tells one PDF's contents from another's.
pub fn hash(bytes: &[u8]) -> String {
    let mut hasher = DefaultHasher::new();
    bytes.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

/// The document's pages, text, and rows of positioned tokens, or `None` when
/// the file isn't a readable PDF. Has what a plugin that is on reads in it, too.
pub fn read(path: &Path) -> Option<Value> {
    read_with(path, &plugins::active())
}

/// The same, with these plugins instead of the ones that are on.
pub fn read_with(path: &Path, plugins: &[Plugin]) -> Option<Value> {
    let mut document = lay_out(path, true)?;
    if !plugins.is_empty() {
        let is_cropped = document["text"].as_str().is_some_and(is_teamsystem);
        let whole = if is_cropped { read_whole(path)? } else { document.clone() };
        plugins::apply(&mut document, &whole, plugins);
    }
    Some(document)
}

/// The same without plugins, and with all of its rows: what plugins get.
pub fn read_whole(path: &Path) -> Option<Value> {
    lay_out(path, false)
}

fn is_teamsystem(text: &str) -> bool {
    text.to_lowercase().contains(TEAMSYSTEM.0)
}

/// A line can break anywhere in those words.
fn is_certificate(text: &str) -> bool {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    CERTIFICATE.iter().any(|said| text.contains(said))
}

/// `crop` leaves out what the app's own reader of Teamsystem's payslips can't have.
fn lay_out(path: &Path, crop: bool) -> Option<Value> {
    let bytes = std::fs::read(path).ok()?;
    let pages = engine::pages(path)?;
    let text = pages.iter().map(|page| page.text.as_str()).collect::<Vec<_>>().join("\n");
    let crop = if crop && is_teamsystem(&text) { TEAMSYSTEM.1 } else { f64::INFINITY };
    let sizes: Vec<Value> =
        pages.iter().map(|page| json!({ "width": page.width, "height": page.height })).collect();
    let rows: Vec<Value> = if is_certificate(&text) {
        engine::words(path)?.into_iter().enumerate().flat_map(|(index, words)| form_rows(index, words)).collect()
    } else {
        pages.into_iter().enumerate().flat_map(|(index, page)| rows(index, page.glyphs, crop)).collect()
    };

    Some(json!({
        "file": path.file_name()?.to_string_lossy(),
        "path": path.to_string_lossy(),
        "hash": hash(&bytes),
        "pages": sizes,
        "text": text,
        "rows": rows,
    }))
}

/// Characters on the same line, in runs: where each one starts and ends. The line's `y` is the
/// height of its middle.
struct Line {
    y: f64,
    tokens: Vec<(String, f64, f64)>,
}

/// A page's lines, from its top.
fn lines(mut glyphs: Vec<Glyph>, crop: f64) -> Vec<Line> {
    glyphs.sort_by(|a, b| b.y.total_cmp(&a.y));

    let mut lines: Vec<(f64, Vec<Glyph>)> = Vec::new();
    for glyph in glyphs {
        match lines.last_mut() {
            Some((y, line)) if (*y - glyph.y).abs() < ROW_HEIGHT => line.push(glyph),
            _ => lines.push((glyph.y, vec![glyph])),
        }
    }

    lines
        .into_iter()
        .map(|(y, mut line)| {
            line.sort_by(|a, b| a.x.total_cmp(&b.x));
            let mut tokens: Vec<(String, f64, f64)> = Vec::new();
            for glyph in line.into_iter().filter(|glyph| glyph.x < crop) {
                let end = glyph.x + glyph.w;
                match tokens.last_mut() {
                    Some((text, _, last)) if glyph.x - *last <= TOKEN_GAP => {
                        if glyph.spaced || glyph.x - *last > SPACE_GAP {
                            text.push(' ');
                        }
                        text.push(glyph.c);
                        *last = end;
                    }
                    _ => tokens.push((glyph.c.to_string(), glyph.x, end)),
                }
            }
            Line { y, tokens }
        })
        .filter(|line| !line.tokens.is_empty())
        .collect()
}

fn rows(index: usize, glyphs: Vec<Glyph>, crop: f64) -> Vec<Value> {
    let token = |(text, x0, x1): (String, f64, f64)| json!({ "text": text, "x0": x0, "x1": x1 });
    lines(glyphs, crop)
        .into_iter()
        .map(|Line { y, tokens }| json!({ "page": index, "y": y, "tokens": tokens.into_iter().map(token).collect::<Vec<_>>() }))
        .collect()
}

/// A form's rows, with a token for each word. A form is read box by box, so its words aren't
/// joined into longer tokens.
fn form_rows(index: usize, mut words: Vec<Word>) -> Vec<Value> {
    words.sort_by(|a, b| b.y.total_cmp(&a.y));

    let mut lines: Vec<(f64, Vec<Word>)> = Vec::new();
    for word in words {
        match lines.last_mut() {
            Some((y, line)) if (*y - word.y).abs() < ROW_HEIGHT => line.push(word),
            _ => lines.push((word.y, vec![word])),
        }
    }
    lines
        .into_iter()
        .map(|(y, mut line)| {
            line.sort_by(|a, b| a.x0.total_cmp(&b.x0));
            let tokens: Vec<Value> =
                line.into_iter().map(|Word { text, x0, x1, .. }| json!({ "text": text, "x0": x0, "x1": x1 })).collect();
            json!({ "page": index, "y": y, "tokens": tokens })
        })
        .collect()
}

/// One drawn page: BGRA pixels, top row first.
pub struct Bitmap {
    pub width: u32,
    pub height: u32,
    pub bgra: Vec<u8>,
}

/// Draws a page `width` pixels wide, on white.
pub fn draw(path: &Path, page: usize, width: u32) -> Option<Bitmap> {
    engine::draw(path, page, width)
}

/// Saves a drawn page as a PNG.
pub fn save_png(path: &Path, page: usize, width: u32, out: &Path) -> Result<(), String> {
    let mut bitmap = draw(path, page, width).ok_or("cannot draw this page")?;
    for pixel in bitmap.bgra.chunks_exact_mut(4) {
        pixel.swap(0, 2);
    }
    image::RgbaImage::from_raw(bitmap.width, bitmap.height, bitmap.bgra)
        .ok_or("unexpected bitmap size")?
        .save(out)
        .map_err(|error| error.to_string())
}

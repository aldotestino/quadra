//! Reads and draws PDFs with macOS's own PDFKit.

use std::{
    ffi::c_void,
    hash::{DefaultHasher, Hash, Hasher},
    path::Path,
};

use objc2::{AnyThread, rc::Retained};
use objc2_core_foundation::{CGPoint, CGRect, CGSize};
use objc2_core_graphics::{CGBitmapContextCreate, CGColorSpace, CGContext};
use objc2_foundation::{NSRange, NSString, NSURL};
use objc2_pdf_kit::{PDFDisplayBox, PDFDocument, PDFPage};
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
/// What every "Certificazione Unica" says of itself, whoever prints it: the law it is for.
const CERTIFICATE: &str = "COMMI 6-ter e 6-quater";

struct Glyph {
    c: char,
    x: f64,
    w: f64,
    y: f64,
}

fn open(path: &Path) -> Option<Retained<PDFDocument>> {
    let url = NSURL::fileURLWithPath(&NSString::from_str(path.to_str()?));
    unsafe { PDFDocument::initWithURL(PDFDocument::alloc(), &url) }
}

fn size(page: &PDFPage) -> CGRect {
    unsafe { page.boundsForBox(PDFDisplayBox::MediaBox) }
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
    text.split_whitespace().collect::<Vec<_>>().join(" ").contains(CERTIFICATE)
}

/// `crop` leaves out what the app's own reader of Teamsystem's payslips can't have.
fn lay_out(path: &Path, crop: bool) -> Option<Value> {
    let bytes = std::fs::read(path).ok()?;
    let document = open(path)?;

    let pages: Vec<Retained<PDFPage>> = (0..unsafe { document.pageCount() })
        .filter_map(|index| unsafe { document.pageAtIndex(index) })
        .collect();
    let texts: Vec<String> = pages
        .iter()
        .map(|page| unsafe { page.string() }.map(|text| text.to_string()).unwrap_or_default())
        .collect();
    let text = texts.join("\n");
    let crop = if crop && is_teamsystem(&text) { TEAMSYSTEM.1 } else { f64::INFINITY };

    let certificate = is_certificate(&text);
    let rows: Vec<Value> = pages
        .iter()
        .zip(&texts)
        .enumerate()
        .flat_map(|(index, (page, text))| {
            if certificate { words(index, page, text) } else { rows(index, page, text, crop) }
        })
        .collect();

    Some(json!({
        "file": path.file_name()?.to_string_lossy(),
        "path": path.to_string_lossy(),
        "hash": hash(&bytes),
        "pages": pages.iter().map(|page| {
            let size = size(page).size;
            json!({ "width": size.width, "height": size.height })
        }).collect::<Vec<_>>(),
        "text": text,
        "rows": rows,
    }))
}

fn rows(index: usize, page: &PDFPage, text: &str, crop: f64) -> Vec<Value> {
    // PDFKit doesn't count line breaks in its character index.
    let units: Vec<u16> = text.encode_utf16().filter(|unit| *unit != u16::from(b'\n')).collect();
    let mut glyphs: Vec<Glyph> = Vec::with_capacity(units.len());
    for (i, unit) in units.iter().enumerate() {
        let c = char::from_u32(u32::from(*unit)).unwrap_or(char::REPLACEMENT_CHARACTER);
        if c.is_whitespace() {
            continue;
        }
        let b = unsafe { page.characterBoundsAtIndex(i as isize) };
        if b.size.width > 0. {
            glyphs.push(Glyph { c, x: b.origin.x, w: b.size.width, y: b.origin.y + b.size.height / 2. });
        }
    }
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
        .filter_map(|(y, mut line)| {
            line.sort_by(|a, b| a.x.total_cmp(&b.x));
            let mut tokens: Vec<(String, f64, f64)> = Vec::new();
            for glyph in line.into_iter().filter(|glyph| glyph.x < crop) {
                let end = glyph.x + glyph.w;
                match tokens.last_mut() {
                    Some((text, _, last)) if glyph.x - *last <= TOKEN_GAP => {
                        if glyph.x - *last > SPACE_GAP {
                            text.push(' ');
                        }
                        text.push(glyph.c);
                        *last = end;
                    }
                    _ => tokens.push((glyph.c.to_string(), glyph.x, end)),
                }
            }
            (!tokens.is_empty()).then(|| {
                let tokens: Vec<Value> =
                    tokens.into_iter().map(|(text, x0, x1)| json!({ "text": text, "x0": x0, "x1": x1 })).collect();
                json!({ "page": index, "y": y, "tokens": tokens })
            })
        })
        .collect()
}

/// A form's rows, with a token for each word. PDFKit gives some characters of the tax
/// office's forms the place of the words around them, so a figure loses its last digit to
/// another row. The place of a whole word, as PDFKit selects it, is right. A form is read
/// box by box, so its words aren't joined into longer tokens either.
fn words(index: usize, page: &PDFPage, text: &str) -> Vec<Value> {
    // A selection counts in UTF-16, line breaks too.
    let units: Vec<u16> = text.encode_utf16().collect();
    let is_space = |i: usize| {
        units.get(i).is_none_or(|unit| char::from_u32(u32::from(*unit)).is_some_and(char::is_whitespace))
    };
    let mut found: Vec<(String, f64, f64, f64)> = Vec::new();
    let mut start = None;
    for i in 0..=units.len() {
        match (start, is_space(i)) {
            (None, false) => start = Some(i),
            (Some(from), true) => {
                start = None;
                let Some(selection) = (unsafe { page.selectionForRange(NSRange::new(from, i - from)) }) else {
                    continue;
                };
                let b = unsafe { selection.boundsForPage(page) };
                if b.size.width > 0. {
                    let word = String::from_utf16_lossy(&units[from..i]);
                    found.push((word, b.origin.x, b.origin.x + b.size.width, b.origin.y + b.size.height / 2.));
                }
            }
            _ => {}
        }
    }
    found.sort_by(|a, b| b.3.total_cmp(&a.3));

    let mut lines: Vec<(f64, Vec<(String, f64, f64)>)> = Vec::new();
    for (word, x0, x1, y) in found {
        match lines.last_mut() {
            Some((line, words)) if (*line - y).abs() < ROW_HEIGHT => words.push((word, x0, x1)),
            _ => lines.push((y, vec![(word, x0, x1)])),
        }
    }
    lines
        .into_iter()
        .map(|(y, mut line)| {
            line.sort_by(|a, b| a.1.total_cmp(&b.1));
            let tokens: Vec<Value> =
                line.into_iter().map(|(text, x0, x1)| json!({ "text": text, "x0": x0, "x1": x1 })).collect();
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
    /// `kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Little`: BGRA in memory.
    const BGRA: u32 = 2 | (2 << 12);

    let document = open(path)?;
    let page = unsafe { document.pageAtIndex(page) }?;
    let bounds = size(&page);
    if bounds.size.width <= 0. || width == 0 {
        return None;
    }
    let scale = f64::from(width) / bounds.size.width;
    let height = (bounds.size.height * scale).round() as u32;
    let stride = width as usize * 4;
    let mut bgra = vec![0u8; stride * height as usize];

    let space = CGColorSpace::new_device_rgb()?;
    // SAFETY: `bgra` is `stride * height` bytes and outlives the context.
    let context = unsafe {
        CGBitmapContextCreate(
            bgra.as_mut_ptr().cast::<c_void>(),
            width as usize,
            height as usize,
            8,
            stride,
            Some(&space),
            BGRA,
        )
    }?;
    CGContext::set_rgb_fill_color(Some(&context), 1., 1., 1., 1.);
    let whole = CGRect::new(CGPoint::new(0., 0.), CGSize::new(f64::from(width), f64::from(height)));
    CGContext::fill_rect(Some(&context), whole);
    CGContext::scale_ctm(Some(&context), scale, scale);
    unsafe { page.drawWithBox_toContext(PDFDisplayBox::MediaBox, &context) };
    drop(context);

    Some(Bitmap { width, height, bgra })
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

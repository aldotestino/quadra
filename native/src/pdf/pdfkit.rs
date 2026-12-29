//! macOS's own PDFKit.

use std::{ffi::c_void, path::Path};

use objc2::{AnyThread, rc::Retained};
use objc2_core_foundation::{CGPoint, CGRect, CGSize};
use objc2_core_graphics::{CGBitmapContextCreate, CGColorSpace, CGContext};
use objc2_foundation::{NSRange, NSString, NSURL};
use objc2_pdf_kit::{PDFDisplayBox, PDFDocument, PDFPage};

use super::{Bitmap, Glyph, Page, Word};

fn open(path: &Path) -> Option<Retained<PDFDocument>> {
    let url = NSURL::fileURLWithPath(&NSString::from_str(path.to_str()?));
    unsafe { PDFDocument::initWithURL(PDFDocument::alloc(), &url) }
}

fn size(page: &PDFPage) -> CGRect {
    unsafe { page.boundsForBox(PDFDisplayBox::MediaBox) }
}

/// What `read` finds in each page, with the page's text.
fn each<A>(path: &Path, read: impl Fn(&PDFPage, String) -> A) -> Option<Vec<A>> {
    let document = open(path)?;
    let pages = (0..unsafe { document.pageCount() }).filter_map(|index| unsafe { document.pageAtIndex(index) });
    Some(
        pages
            .map(|page| {
                let text = unsafe { page.string() }.map(|text| text.to_string()).unwrap_or_default();
                read(&page, text)
            })
            .collect(),
    )
}

pub fn pages(path: &Path) -> Option<Vec<Page>> {
    each(path, |page, text| {
        let size = size(page).size;
        Page { width: size.width, height: size.height, glyphs: glyphs(page, &text), text }
    })
}

/// Each page's words. PDFKit gives some characters of the tax office's forms the place of the
/// words around them, so a figure loses its last digit to another row. The place of a whole
/// word, as PDFKit selects it, is right.
pub fn words(path: &Path) -> Option<Vec<Vec<Word>>> {
    each(path, |page, text| {
        // A selection counts in UTF-16, line breaks too.
        let units: Vec<u16> = text.encode_utf16().collect();
        let is_space = |i: usize| {
            units.get(i).is_none_or(|unit| char::from_u32(u32::from(*unit)).is_some_and(char::is_whitespace))
        };
        let mut words = Vec::new();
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
                        words.push(Word {
                            text: String::from_utf16_lossy(&units[from..i]),
                            x0: b.origin.x,
                            x1: b.origin.x + b.size.width,
                            y: b.origin.y + b.size.height / 2.,
                        });
                    }
                }
                _ => {}
            }
        }
        words
    })
}

fn glyphs(page: &PDFPage, text: &str) -> Vec<Glyph> {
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
            let y = b.origin.y + b.size.height / 2.;
            // Its bounds are narrow enough to leave room for a space.
            glyphs.push(Glyph { c, x: b.origin.x, w: b.size.width, y, spaced: false });
        }
    }
    glyphs
}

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

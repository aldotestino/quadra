//! macOS's own PDFKit.

use std::{ffi::c_void, path::Path};

use objc2::{AnyThread, rc::Retained};
use objc2_core_foundation::{CGPoint, CGRect, CGSize};
use objc2_core_graphics::{CGBitmapContextCreate, CGColorSpace, CGContext};
use objc2_foundation::{NSString, NSURL};
use objc2_pdf_kit::{PDFDisplayBox, PDFDocument, PDFPage};

use super::{Bitmap, Glyph, Page};

fn open(path: &Path) -> Option<Retained<PDFDocument>> {
    let url = NSURL::fileURLWithPath(&NSString::from_str(path.to_str()?));
    unsafe { PDFDocument::initWithURL(PDFDocument::alloc(), &url) }
}

fn size(page: &PDFPage) -> CGRect {
    unsafe { page.boundsForBox(PDFDisplayBox::MediaBox) }
}

pub fn pages(path: &Path) -> Option<Vec<Page>> {
    let document = open(path)?;
    let pages = (0..unsafe { document.pageCount() }).filter_map(|index| unsafe { document.pageAtIndex(index) });
    Some(
        pages
            .map(|page| {
                let text = unsafe { page.string() }.map(|text| text.to_string()).unwrap_or_default();
                let size = size(&page).size;
                Page { width: size.width, height: size.height, glyphs: glyphs(&page, &text), text }
            })
            .collect(),
    )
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

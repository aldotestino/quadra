//! PDFium, Chrome's own reader: Windows can draw a PDF but not say what is written in it.
//!
//! `pdfium.dll` sits beside the app. `scripts/pdfium.sh` downloads it.

use std::{
    ffi::{c_char, c_int, c_uchar, c_uint, c_ulong, c_void},
    path::{Path, PathBuf},
    ptr::null,
    sync::{Mutex, MutexGuard, OnceLock, PoisonError},
};

use libloading::Library;

use super::{Bitmap, Glyph, Page, ROW_HEIGHT, TOKEN_GAP, Word, lines};

type Handle = *mut c_void;

/// `FS_RECTF`: a rectangle in the page's points, from its bottom.
#[repr(C)]
#[derive(Default)]
struct Rect {
    left: f32,
    top: f32,
    right: f32,
    bottom: f32,
}

/// `FPDF_FORMFILLINFO`: what PDFium calls while someone fills in a form. Nobody does here, so
/// there's nothing in it, with room for all that the structure has.
#[repr(C)]
struct FormInfo {
    version: c_int,
    calls: [*const c_void; 48],
}

/// Declares the functions this file calls, and finds them all in the library.
macro_rules! functions {
    ($($field:ident = $name:ident($($argument:ty),*) $(-> $result:ty)?;)*) => {
        struct Pdfium {
            $($field: unsafe extern "system" fn($($argument),*) $(-> $result)?,)*
        }

        impl Pdfium {
            /// # Safety
            /// `library` has to be PDFium, whose headers have these signatures.
            unsafe fn find(library: &Library) -> Result<Self, libloading::Error> {
                // SAFETY: up to the caller.
                unsafe { Ok(Self { $($field: *library.get(concat!(stringify!($name), "\0").as_bytes())?,)* }) }
            }
        }
    };
}

functions! {
    start = FPDF_InitLibrary();
    open = FPDF_LoadMemDocument64(*const c_void, usize, *const c_char) -> Handle;
    close = FPDF_CloseDocument(Handle);
    count = FPDF_GetPageCount(Handle) -> c_int;
    open_page = FPDF_LoadPage(Handle, c_int) -> Handle;
    close_page = FPDF_ClosePage(Handle);
    width = FPDF_GetPageWidthF(Handle) -> f32;
    height = FPDF_GetPageHeightF(Handle) -> f32;
    open_text = FPDFText_LoadPage(Handle) -> Handle;
    close_text = FPDFText_ClosePage(Handle);
    characters = FPDFText_CountChars(Handle) -> c_int;
    character = FPDFText_GetUnicode(Handle, c_int) -> c_uint;
    bounds = FPDFText_GetLooseCharBox(Handle, c_int, *mut Rect) -> c_int;
    angle = FPDFText_GetCharAngle(Handle, c_int) -> f32;
    new_bitmap = FPDFBitmap_CreateEx(c_int, c_int, c_int, *mut c_void, c_int) -> Handle;
    fill = FPDFBitmap_FillRect(Handle, c_int, c_int, c_int, c_int, c_ulong) -> c_int;
    render = FPDF_RenderPageBitmap(Handle, Handle, c_int, c_int, c_int, c_int, c_int, c_int);
    close_bitmap = FPDFBitmap_Destroy(Handle);
    open_form = FPDFDOC_InitFormFillEnvironment(Handle, *mut FormInfo) -> Handle;
    close_form = FPDFDOC_ExitFormFillEnvironment(Handle);
    highlight = FPDF_SetFormFieldHighlightAlpha(Handle, c_uchar);
    render_form = FPDF_FFLDraw(Handle, Handle, Handle, c_int, c_int, c_int, c_int, c_int, c_int);
}

/// `BUSTE_PAGA_PDFIUM`, else the one beside the app. Always a full path, so that Windows
/// doesn't look for it anywhere else.
fn library() -> Option<PathBuf> {
    std::env::var_os("BUSTE_PAGA_PDFIUM")
        .map(PathBuf::from)
        .or_else(|| Some(std::env::current_exe().ok()?.with_file_name("pdfium.dll")))
}

/// PDFium, for one thread at a time: it can't work for two.
fn pdfium() -> Option<MutexGuard<'static, Pdfium>> {
    static PDFIUM: OnceLock<Option<Mutex<Pdfium>>> = OnceLock::new();
    let pdfium = PDFIUM.get_or_init(|| {
        let path = library()?;
        // SAFETY: it is the library that comes with the app, and stays loaded for good.
        let found = unsafe {
            Library::new(&path).and_then(|library| {
                let pdfium = Pdfium::find(&library)?;
                std::mem::forget(library);
                (pdfium.start)();
                Ok(pdfium)
            })
        };
        found.map(Mutex::new).inspect_err(|error| eprintln!("{}: {error}", path.display())).ok()
    });
    Some(pdfium.as_ref()?.lock().unwrap_or_else(PoisonError::into_inner))
}

/// Something of PDFium's that has to be closed.
struct Open {
    handle: Handle,
    close: unsafe extern "system" fn(Handle),
}

impl Open {
    fn new(handle: Handle, close: unsafe extern "system" fn(Handle)) -> Option<Self> {
        (!handle.is_null()).then_some(Self { handle, close })
    }
}

impl Drop for Open {
    fn drop(&mut self) {
        // SAFETY: `close` is the function for this kind of handle, which nothing else closes.
        unsafe { (self.close)(self.handle) }
    }
}

pub fn pages(path: &Path) -> Option<Vec<Page>> {
    // PDFium reads from these while the document is open, so they are dropped last.
    let bytes = std::fs::read(path).ok()?;
    let pdfium = pdfium()?;
    // SAFETY: every handle is one that PDFium gave, still open, and only this thread has it.
    unsafe {
        let document = Open::new((pdfium.open)(bytes.as_ptr().cast(), bytes.len(), null()), pdfium.close)?;
        let pages = (0..(pdfium.count)(document.handle)).filter_map(|index| {
            let page = Open::new((pdfium.open_page)(document.handle, index), pdfium.close_page)?;
            let text = Open::new((pdfium.open_text)(page.handle), pdfium.close_text)?;
            let (text, glyphs) = read(&pdfium, &text);
            let (width, height) = ((pdfium.width)(page.handle), (pdfium.height)(page.handle));
            Some(Page { width: width.into(), height: height.into(), text, glyphs })
        });
        Some(pages.collect())
    }
}

/// Each page's words. The file draws a word's characters one after the other, and PDFium says
/// where there's a space: how close they are doesn't tell, because some letters overlap.
pub fn words(path: &Path) -> Option<Vec<Vec<Word>>> {
    let words = |page: Page| {
        let mut words: Vec<Word> = Vec::new();
        for Glyph { c, x, w, y, spaced } in page.glyphs {
            match words.last_mut() {
                Some(word) if !spaced && (word.y - y).abs() < ROW_HEIGHT && (x - word.x1).abs() <= TOKEN_GAP => {
                    word.text.push(c);
                    word.x1 = x + w;
                }
                _ => words.push(Word { text: c.to_string(), x0: x, x1: x + w, y }),
            }
        }
        words
    };
    Some(pages(path)?.into_iter().map(words).collect())
}

/// Whether a character is turned, by its angle in radians, from 0 to a whole turn. PDFium says
/// -1 when it doesn't know. Forms have figures that are slightly off level, either way.
pub fn is_sideways(angle: f32) -> bool {
    const LEVEL: f32 = 0.02;
    (LEVEL..std::f32::consts::TAU - LEVEL).contains(&angle)
}

/// What is written in a page, and where.
///
/// PDFium tells the characters in the order that the file draws them, which can be a column
/// after the other, or all the amounts at the end. So the text is made of the page's lines,
/// as a person reads it and as PDFKit gives it. What is written sideways, in a margin, only
/// goes in the text: each of its characters would be in a line of the page.
///
/// # Safety
/// `page` has to be an open text page.
unsafe fn read(pdfium: &Pdfium, page: &Open) -> (String, Vec<Glyph>) {
    let (mut sideways, mut glyphs, mut spaced) = (String::new(), Vec::new(), false);
    for index in 0..unsafe { (pdfium.characters)(page.handle) } {
        let c = char::from_u32(unsafe { (pdfium.character)(page.handle, index) }).unwrap_or(char::REPLACEMENT_CHARACTER);
        if is_sideways(unsafe { (pdfium.angle)(page.handle, index) }) {
            sideways.push(c);
            continue;
        }
        if c.is_whitespace() {
            spaced = true;
            continue;
        }
        let mut b = Rect::default();
        if c == '\0' || unsafe { (pdfium.bounds)(page.handle, index, &mut b) } == 0 {
            continue;
        }
        if b.right > b.left {
            let (x, w) = (b.left.into(), (b.right - b.left).into());
            glyphs.push(Glyph { c, x, w, y: f64::from(b.top + b.bottom) / 2., spaced });
            spaced = false;
        }
    }
    let written = lines(glyphs.clone(), f64::INFINITY).into_iter().map(|line| {
        line.tokens.into_iter().map(|(text, ..)| text).collect::<Vec<_>>().join(" ")
    });
    (written.chain((!sideways.is_empty()).then_some(sideways)).collect::<Vec<_>>().join("\n"), glyphs)
}

pub fn draw(path: &Path, page: usize, width: u32) -> Option<Bitmap> {
    /// `FPDFBitmap_BGRA`.
    const BGRA: c_int = 4;
    /// `FPDF_ANNOT`: stamps, notes and such too, as PDFKit does.
    const WITH_NOTES: c_int = 1;

    let bytes = std::fs::read(path).ok()?;
    let pdfium = pdfium()?;
    // SAFETY: as above, and `bgra` is `stride * height` bytes that outlive the bitmap.
    unsafe {
        let document = Open::new((pdfium.open)(bytes.as_ptr().cast(), bytes.len(), null()), pdfium.close)?;
        let page = Open::new((pdfium.open_page)(document.handle, page.try_into().ok()?), pdfium.close_page)?;
        let (page_width, page_height) = ((pdfium.width)(page.handle), (pdfium.height)(page.handle));
        if page_width <= 0. || width == 0 {
            return None;
        }
        let height = (f64::from(page_height) * f64::from(width) / f64::from(page_width)).round() as u32;
        let (w, h) = (c_int::try_from(width).ok()?, c_int::try_from(height).ok()?);
        let mut bgra = vec![0u8; width as usize * 4 * height as usize];
        let bitmap = Open::new(
            (pdfium.new_bitmap)(w, h, BGRA, bgra.as_mut_ptr().cast(), w.checked_mul(4)?),
            pdfium.close_bitmap,
        )?;
        (pdfium.fill)(bitmap.handle, 0, 0, w, h, 0xFFFF_FFFF);
        (pdfium.render)(bitmap.handle, page.handle, 0, 0, w, h, 0, WITH_NOTES);
        // What is written in a form's fields is drawn apart.
        let mut info = FormInfo { version: 1, calls: [null(); 48] };
        if let Some(form) = Open::new((pdfium.open_form)(document.handle, &mut info), pdfium.close_form) {
            // Without the color that shows where to write.
            (pdfium.highlight)(form.handle, 0);
            (pdfium.render_form)(form.handle, bitmap.handle, page.handle, 0, 0, w, h, 0, WITH_NOTES);
        }
        drop(bitmap);
        Some(Bitmap { width, height, bgra })
    }
}

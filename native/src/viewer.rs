//! The `pdf` element: a PDF's pages in one scrolling pane, each drawn at the
//! exact size it has on screen.

use std::{cell::RefCell, path::PathBuf, sync::Arc};

use effect_gpui::{
    Custom,
    gpui_kit::{
        AnyElement, App, Bounds, Corners, InteractiveElement, IntoElement, ParentElement, Pixels, RenderImage, ScrollHandle,
        Size, StatefulInteractiveElement, Styled, Window, canvas, div, point, px,
    },
    style,
};
use image::{Frame, RgbaImage};
use serde_json::{Value, json};
use smallvec::smallvec;

use crate::pdf;

#[derive(Clone, PartialEq)]
struct Key {
    path: PathBuf,
    /// Changes with the file's contents.
    hash: String,
    page: usize,
    width: u32,
}

/// How many drawn pages to keep. More than ever fit on screen together.
const KEPT: usize = 12;

thread_local! {
    static DRAWN: RefCell<Vec<(Key, Arc<RenderImage>)>> = const { RefCell::new(Vec::new()) };
}

fn drawn(key: Key, window: &mut Window) -> Option<Arc<RenderImage>> {
    DRAWN.with_borrow_mut(|pages| {
        if let Some(at) = pages.iter().position(|(known, _)| *known == key) {
            let page = pages.remove(at);
            pages.push(page);
        } else {
            let bitmap = pdf::draw(&key.path, key.page, key.width)?;
            // GPUI reads frames as BGRA, whatever the buffer's type says.
            let buffer = RgbaImage::from_raw(bitmap.width, bitmap.height, bitmap.bgra)?;
            pages.push((key, Arc::new(RenderImage::new(smallvec![Frame::new(buffer)]))));
            if pages.len() > KEPT {
                let _ = window.drop_image(pages.remove(0).1);
            }
        }
        pages.last().map(|(_, image)| image.clone())
    })
}

/// Room around and between the pages, in pixels.
const MARGIN: f32 = 16.;

/// How the page's size follows from the pane's.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Fit {
    /// The whole page is visible.
    Page,
    Width,
    /// Pixels per PDF point.
    Scale(f32),
}

impl Fit {
    pub fn scale(self, pane: (f32, f32), page: (f32, f32)) -> f32 {
        let width = (pane.0 - 2. * MARGIN).max(1.) / page.0;
        let height = (pane.1 - 2. * MARGIN).max(1.) / page.1;
        match self {
            Self::Page => width.min(height),
            Self::Width => width,
            Self::Scale(scale) => scale,
        }
    }
}

/// Where the pages are inside the pane's content, one above the other.
pub struct Layout {
    /// Each page's top, width and height.
    pages: Vec<(f32, f32, f32)>,
    width: f32,
    height: f32,
}

impl Layout {
    pub fn new(sizes: &[(f32, f32)], scale: f32, pane: (f32, f32)) -> Self {
        let mut pages = Vec::new();
        let (mut top, mut widest) = (MARGIN, 0f32);
        for (width, height) in sizes {
            let (width, height) = ((width * scale).round(), (height * scale).round());
            pages.push((top, width, height));
            top += height + MARGIN;
            widest = widest.max(width);
        }
        // At least the pane's size, so small pages sit in its middle.
        let spare = ((pane.1 - top) / 2.).max(0.).floor();
        for page in &mut pages {
            page.0 += spare;
        }
        Self { pages, width: (widest + 2. * MARGIN).max(pane.0), height: top.max(pane.1) }
    }

    /// The page at a height, and how far down it that is. Works past its edges too.
    fn at(&self, y: f32) -> (usize, f32) {
        let page = self.pages.iter().rposition(|(top, ..)| *top - MARGIN / 2. <= y).unwrap_or(0);
        let (top, _, height) = self.pages[page];
        (page, (y - top) / height)
    }

    fn y(&self, (page, down): (usize, f32)) -> f32 {
        let (top, _, height) = self.pages[page.min(self.pages.len() - 1)];
        top + down * height
    }

    /// The page being read when scrolled by `y`: the one in the pane's middle,
    /// except that both ends count as the first and last page.
    pub fn current(&self, y: f32, pane: f32) -> usize {
        if y <= 0. {
            0
        } else if y >= self.height - pane - 1. {
            self.pages.len() - 1
        } else {
            self.at(y + pane / 2.).0
        }
    }
}

/// What the last frame knew.
#[derive(Default)]
struct Pane {
    size: Option<Size<Pixels>>,
    scroll: ScrollHandle,
    scale: Option<f32>,
    page: Option<usize>,
    jump: Option<u64>,
    mark: Option<Value>,
}

/// The highlight's height, in PDF points.
const MARK: f32 = 14.;

/// The `pdf` element. `pages` lists every page's size, `mark` highlights a line
/// (`page`, and `y` from the page's bottom) in the `accent` color and scrolls to
/// it, and a new `id` in `jump` scrolls to its `page`.
///
/// Sends `scaled` with the pages' scale, `turned` with the page being read and
/// `pinched` with each step of a trackpad pinch.
pub fn element(custom: Custom<'_>, window: &mut Window, cx: &mut App) -> AnyElement {
    let record = custom.record;
    let path = PathBuf::from(record.string("path").unwrap_or_default());
    let hash = record.string("hash").unwrap_or_default().to_string();
    let number = |value: &Value, name: &str| value.get(name).and_then(Value::as_f64).map(|number| number as f32);
    let sizes: Vec<(f32, f32)> = record
        .prop("pages")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .map(|page| {
            (number(page, "width").unwrap_or(595.).max(1.), number(page, "height").unwrap_or(842.).max(1.))
        })
        .collect();
    let largest = sizes.iter().fold((1f32, 1f32), |most, page| (most.0.max(page.0), most.1.max(page.1)));
    let fit = match record.string("fit") {
        Some("width") => Fit::Width,
        Some("custom") => Fit::Scale(record.number("scale").unwrap_or(1.) as f32),
        _ => Fit::Page,
    };
    let mark = record.prop("mark").filter(|mark| !mark.is_null()).cloned();
    let marked = mark
        .as_ref()
        .and_then(|mark| Some((number(mark, "page")? as usize, number(mark, "y")?)))
        .filter(|(page, _)| *page < sizes.len());
    let accent = record.prop("accent").and_then(style::color).unwrap_or_default().opacity(0.3);
    let jump = record.prop("jump").and_then(|jump| {
        Some((jump.get("id")?.as_u64()?, jump.get("page")?.as_u64()? as usize))
    });

    // The pages' size depends on the pane's, which only layout knows, so each
    // frame uses the last one's and asks for another when it changed.
    let pane = window.use_keyed_state(custom.id.clone(), cx, |_, _| Pane::default());
    let known = pane.read(cx).size;
    let measure = canvas(
        {
            let pane = pane.clone();
            move |bounds: Bounds<Pixels>, window, cx| {
                if pane.read(cx).size != Some(bounds.size) {
                    window.defer(cx, move |_, cx| {
                        pane.update(cx, |pane, cx| {
                            pane.size = Some(bounds.size);
                            cx.notify();
                        });
                    });
                }
            }
        },
        |_, (), _, _| {},
    )
    .absolute()
    .size_full();

    let root = custom.style(div()).relative().child(measure);
    let (Some(size), false) = (known, sizes.is_empty()) else {
        return root.into_any_element();
    };
    let (width, height) = (f32::from(size.width), f32::from(size.height));
    let scale = fit.scale((width, height), largest);
    let layout = Layout::new(&sizes, scale, (width, height));

    let scroll = pane.read(cx).scroll.clone();
    let offset = scroll.offset();
    let (mut x, mut y) = (-f32::from(offset.x), -f32::from(offset.y));
    pane.update(cx, |pane, _| {
        let before = pane.scale.replace(scale);
        if before.is_none_or(|before| (before - scale).abs() > 0.001) {
            custom.emit.emit("scaled", json!(scale));
            if let Some(before) = before {
                // Whatever was in the pane's middle stays there.
                let old = Layout::new(&sizes, before, (width, height));
                y = layout.y(old.at(y + height / 2.)) - height / 2.;
                x = (x + width / 2. - old.width / 2.) * scale / before + layout.width / 2. - width / 2.;
            } else {
                x = (layout.width - width) / 2.;
            }
        }
        // A jump made before this pane existed was for another payslip.
        let first = before.is_none();
        let known = std::mem::replace(&mut pane.jump, jump.map(|(id, _)| id));
        if let Some((id, page)) = jump
            && !first
            && known != Some(id)
        {
            y = layout.y((page, 0.)) - MARGIN;
        }
        if pane.mark != mark {
            pane.mark = mark;
            if let Some((page, up)) = marked {
                let line = layout.y((page, 1. - up / sizes[page].1));
                let room = MARK * scale;
                if line < y + room || line > y + height - room {
                    y = line - height / 2.;
                }
            }
        }
        x = x.clamp(0., layout.width - width);
        y = y.clamp(0., layout.height - height);
        let page = layout.current(y, height);
        if pane.page.replace(page) != Some(page) {
            custom.emit.emit("turned", json!(page));
        }
    });
    let target = point(px(-x), px(-y));
    if target != offset {
        scroll.set_offset(target);
    }

    let sheets = layout.pages.iter().enumerate().map(|(index, (top, page_width, page_height))| {
        let (path, hash) = (path.clone(), hash.clone());
        let highlight = marked.filter(|(page, _)| *page == index).map(|(_, up)| {
            let middle = (1. - up / sizes[index].1) * page_height;
            div()
                .absolute()
                .left(px(page_width * 0.02))
                .right(px(page_width * 0.02))
                .top(px(middle - MARK * scale / 2.))
                .h(px(MARK * scale))
                .rounded(px(3.))
                .bg(accent)
        });
        div()
            .absolute()
            .top(px(*top))
            .left(px(((layout.width - page_width) / 2.).floor()))
            .w(px(*page_width))
            .h(px(*page_height))
            .bg(effect_gpui::gpui_kit::white())
            .shadow_md()
            .child(
                canvas(
                    move |bounds: Bounds<Pixels>, window, _| {
                        // Pages out of sight aren't drawn.
                        if !bounds.intersects(&window.content_mask().bounds) {
                            return None;
                        }
                        let width = (f32::from(bounds.size.width) * window.scale_factor()).round() as u32;
                        drawn(Key { path, hash, page: index, width }, window)
                    },
                    |bounds, image, window, _| {
                        if let Some(image) = image {
                            let _ = window.paint_image(bounds, bounds, Corners::all(px(0.)), image, 0, false);
                        }
                    },
                )
                .absolute()
                .size_full(),
            )
            .children(highlight)
    });
    let emit = custom.emit.clone();
    root.child(
        div()
            .id(custom.id)
            .absolute()
            .inset_0()
            .overflow_scroll()
            .track_scroll(&scroll)
            .on_pinch(move |event, _, cx| {
                cx.stop_propagation();
                emit.emit("pinched", json!(event.delta));
            })
            .child(div().relative().flex_none().w(px(layout.width)).h(px(layout.height)).children(sheets)),
    )
    .into_any_element()
}

//! The `funnel` element: a shape that narrows from the top, one row per step.
//!
//! `steps` holds `{ from, to, color }`, all rows as tall as each other. A row starts
//! as wide as `from` and ends as wide as `to`, from 0 to 1, the whole width. What it
//! loses on the way stays at its sides in the step's `color`.

use effect_gpui::{
    Custom,
    gpui_kit::{
        AnyElement, App, Bounds, Hsla, IntoElement, ParentElement, PathBuilder, Pixels, Styled, Window, canvas, div,
        point, px,
    },
    style,
};
use serde_json::Value;

/// Between a side and the funnel, so that the colors don't touch.
const GAP: f32 = 1.5;

struct Step {
    from: f32,
    to: f32,
    color: Option<Hsla>,
}

pub fn element(custom: Custom<'_>, _: &mut Window, _: &mut App) -> AnyElement {
    let color = custom.record.prop("color").and_then(style::color).unwrap_or_default();
    let number = |step: &Value, name: &str| step[name].as_f64().unwrap_or_default().clamp(0., 1.) as f32;
    let steps: Vec<Step> = custom
        .record
        .prop("steps")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .map(|step| Step { from: number(step, "from"), to: number(step, "to"), color: style::color(&step["color"]) })
        .collect();

    let drawing = canvas(
        |_, _, _| (),
        move |bounds, _, window, _| {
            for (step, row) in steps.iter().zip(rows(steps.len(), bounds)) {
                let (wide, narrow) = (edges(step.from, row), edges(step.to, row));
                let (top, bottom) = (row.top(), row.bottom());
                let middle = row.center().y;

                let mut body = PathBuilder::fill();
                body.move_to(point(wide.0, top));
                body.line_to(point(wide.1, top));
                body.cubic_bezier_to(point(narrow.1, bottom), point(wide.1, middle), point(narrow.1, middle));
                body.line_to(point(narrow.0, bottom));
                body.cubic_bezier_to(point(wide.0, top), point(narrow.0, middle), point(wide.0, middle));
                body.close();
                if let Ok(path) = body.build() {
                    window.paint_path(path, color);
                }

                let Some(lost) = step.color.filter(|_| step.from > step.to) else { continue };
                for (out, inner, gap) in [(wide.0, narrow.0, px(-GAP)), (wide.1, narrow.1, px(GAP))] {
                    let mut side = PathBuilder::fill();
                    side.move_to(point(out + gap, top));
                    side.cubic_bezier_to(
                        point(inner + gap, bottom),
                        point(out + gap, middle),
                        point(inner + gap, middle),
                    );
                    side.line_to(point(out + gap, bottom));
                    side.close();
                    if let Ok(path) = side.build() {
                        window.paint_path(path, lost);
                    }
                }
            }
        },
    );
    custom.style(div()).child(drawing.size_full()).into_any_element()
}

/// The left and right of something this wide, in the middle of its row.
pub fn edges(width: f32, row: Bounds<Pixels>) -> (Pixels, Pixels) {
    let half = (row.size.width - px(2. * GAP)) * width / 2.;
    (row.center().x - half, row.center().x + half)
}

/// The bounds of each row. They meet on whole pixels, so no line shows between them.
pub fn rows(count: usize, bounds: Bounds<Pixels>) -> Vec<Bounds<Pixels>> {
    let at = |i: usize| (bounds.top() + bounds.size.height * (i as f32 / count.max(1) as f32)).round();
    (0..count)
        .map(|i| Bounds::from_corners(point(bounds.left(), at(i)), point(bounds.right(), at(i + 1))))
        .collect()
}

//! The `ribbons` element: bands that flow from its left side to its right one, for a
//! Sankey diagram.
//!
//! `ribbons` holds `{ from, to, size, start, end }`: where a band's top is on each
//! side, how thick it is, in pixels, and the colors it goes between.

use effect_gpui::{
    Custom,
    gpui_kit::{
        AnyElement, App, Bounds, Hsla, IntoElement, ParentElement, PathBuilder, Pixels, Styled, Window, canvas, div,
        linear_color_stop, linear_gradient, point, px,
    },
    style,
};
use serde_json::Value;

const OPACITY: f32 = 0.45;

struct Ribbon {
    from: Pixels,
    to: Pixels,
    size: Pixels,
    start: Hsla,
    end: Hsla,
}

pub fn element(custom: Custom<'_>, _: &mut Window, _: &mut App) -> AnyElement {
    let ribbons: Vec<Ribbon> = custom
        .record
        .prop("ribbons")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .map(|ribbon| {
            let number = |name: &str| px(ribbon[name].as_f64().unwrap_or_default() as f32);
            let color = |name: &str| style::color(&ribbon[name]).unwrap_or_default();
            Ribbon {
                from: number("from"),
                to: number("to"),
                size: number("size"),
                start: color("start"),
                end: color("end"),
            }
        })
        .collect();
    let drawing = canvas(
        |_, _, _| (),
        move |bounds, _, window, _| {
            for ribbon in &ribbons {
                let fade = linear_gradient(
                    90.,
                    linear_color_stop(ribbon.start.opacity(OPACITY), 0.),
                    linear_color_stop(ribbon.end.opacity(OPACITY), 1.),
                );
                if let Ok(path) = band(ribbon.from, ribbon.to, ribbon.size, bounds).build() {
                    window.paint_path(path, fade);
                }
            }
        },
    );
    custom.style(div()).child(drawing.size_full()).into_any_element()
}

/// A band as thick at both ends, level where it leaves and where it arrives.
fn band(from: Pixels, to: Pixels, size: Pixels, bounds: Bounds<Pixels>) -> PathBuilder {
    let (left, middle, right) = (bounds.left(), bounds.center().x, bounds.right());
    let (from, to) = (bounds.top() + from, bounds.top() + to);
    let mut path = PathBuilder::fill();
    path.move_to(point(left, from));
    path.cubic_bezier_to(point(right, to), point(middle, from), point(middle, to));
    path.line_to(point(right, to + size));
    path.cubic_bezier_to(point(left, from + size), point(middle, to + size), point(middle, from + size));
    path.close();
    path
}

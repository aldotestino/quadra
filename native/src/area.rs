//! The `area` element: a line through one value per column, filled to `base`.
//!
//! `values` and `base` go from 0, the bottom and the usual base, to 1, the top. Each sits in the middle of its
//! column, so the line matches columns laid under it. A dot marks the value of the
//! column under the pointer.

use effect_gpui::{
    Custom,
    gpui_kit::{
        self as gpui_kit, AnyElement, App, Bounds, InteractiveElement, IntoElement, ParentElement, PathBuilder, Pixels,
        Point, SharedString, Styled, Window, canvas, div, linear_color_stop, linear_gradient, point, px, relative,
    },
    style,
};
use serde_json::Value;

/// Across, with its white ring.
const DOT: f32 = 12.;

pub fn element(custom: Custom<'_>, _: &mut Window, _: &mut App) -> AnyElement {
    let record = custom.record;
    let color = record.prop("color").and_then(style::color).unwrap_or_default();
    let values: Vec<f32> = record
        .prop("values")
        .and_then(Value::as_array)
        .map(|values| values.iter().filter_map(Value::as_f64).map(|value| value as f32).collect())
        .unwrap_or_default();

    let base = record.prop("base").and_then(Value::as_f64).unwrap_or_default() as f32;

    // Only the dot reacts to the pointer: clicks and details belong to the
    // columns underneath.
    let dots = values.iter().enumerate().map(|(i, value)| {
        let column = SharedString::from(format!("column-{i}"));
        let dot = div()
            .debug_selector(|| format!("dot-{i}"))
            .size(px(DOT))
            .flex_none()
            .rounded_full()
            .bg(color)
            .border_2()
            .border_color(gpui_kit::white());
        div().group(column.clone()).relative().flex_1().min_w_0().h_full().child(
            div()
                .absolute()
                .left_0()
                .right_0()
                .bottom(relative(*value))
                .mb(px(-DOT / 2.))
                .flex()
                .justify_center()
                .invisible()
                .group_hover(column, |style| style.visible())
                .child(dot),
        )
    });
    let dots = div().absolute().inset_0().flex().children(dots.collect::<Vec<_>>());

    let drawing = canvas(
        |_, _, _| (),
        move |bounds, _, window, _| {
            let line = points(&values, bounds);
            let (Some(first), Some(last)) = (line.first(), line.last()) else { return };
            if line.len() < 2 {
                return;
            }
            let base = bounds.bottom() - bounds.size.height * base;
            let mut fill = PathBuilder::fill();
            fill.move_to(point(first.x, base));
            line.iter().for_each(|to| fill.line_to(*to));
            fill.line_to(point(last.x, base));
            fill.close();
            if let Ok(path) = fill.build() {
                let fade = linear_gradient(
                    180.,
                    linear_color_stop(color.opacity(0.35), 0.),
                    linear_color_stop(color.opacity(0.04), 1.),
                );
                window.paint_path(path, fade);
            }
            let mut stroke = PathBuilder::stroke(px(2.));
            stroke.move_to(*first);
            line[1..].iter().for_each(|to| stroke.line_to(*to));
            if let Ok(path) = stroke.build() {
                window.paint_path(path, color);
            }
        },
    );
    custom.style(div()).child(drawing.size_full()).child(dots).into_any_element()
}

pub fn points(values: &[f32], bounds: Bounds<Pixels>) -> Vec<Point<Pixels>> {
    let column = bounds.size.width / values.len().max(1) as f32;
    values
        .iter()
        .enumerate()
        .map(|(i, value)| {
            point(bounds.left() + column * (i as f32 + 0.5), bounds.bottom() - bounds.size.height * *value)
        })
        .collect()
}

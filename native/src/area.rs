//! The `area` element: a line through one value per column, filled down to zero.
//!
//! `values` go from 0, the bottom, to 1, the top. Each sits in the middle of its
//! column, so the line matches columns laid over it.

use effect_gpui::{
    Custom,
    gpui_kit::{
        AnyElement, App, Bounds, IntoElement, ParentElement, PathBuilder, Pixels, Point, Styled, Window, canvas, div,
        linear_color_stop, linear_gradient, point, px,
    },
    style,
};
use serde_json::Value;

pub fn element(custom: Custom<'_>, _: &mut Window, _: &mut App) -> AnyElement {
    let record = custom.record;
    let color = record.prop("color").and_then(style::color).unwrap_or_default();
    let values: Vec<f32> = record
        .prop("values")
        .and_then(Value::as_array)
        .map(|values| values.iter().filter_map(Value::as_f64).map(|value| value as f32).collect())
        .unwrap_or_default();

    let drawing = canvas(
        |_, _, _| (),
        move |bounds, _, window, _| {
            let line = points(&values, bounds);
            let (Some(first), Some(last)) = (line.first(), line.last()) else { return };
            if line.len() < 2 {
                return;
            }
            let mut fill = PathBuilder::fill();
            fill.move_to(point(first.x, bounds.bottom()));
            line.iter().for_each(|to| fill.line_to(*to));
            fill.line_to(point(last.x, bounds.bottom()));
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
    custom.style(div()).child(drawing.size_full()).into_any_element()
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

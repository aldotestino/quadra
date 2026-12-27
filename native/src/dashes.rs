//! The `dashes` element: a dashed line across its width, 2 pixels thick, which
//! the app's own styles can't draw.

use effect_gpui::{
    Custom,
    gpui_kit::{AnyElement, App, IntoElement, ParentElement, PathBuilder, Styled, Window, canvas, div, point, px},
    style,
};

pub fn element(custom: Custom<'_>, _: &mut Window, _: &mut App) -> AnyElement {
    let color = custom.record.prop("color").and_then(style::color).unwrap_or_default();
    let line = canvas(
        |_, _, _| (),
        move |bounds, _, window, _| {
            let mut path = PathBuilder::stroke(px(2.)).dash_array(&[px(6.), px(5.)]);
            let y = bounds.center().y;
            path.move_to(point(bounds.left(), y));
            path.line_to(point(bounds.right(), y));
            if let Ok(path) = path.build() {
                window.paint_path(path, color);
            }
        },
    );
    custom.style(div()).child(line.size_full()).children(custom.children).into_any_element()
}

//! The `hint` element: shows a table when the pointer rests on it, with a dot in
//! each row's color. `rows` holds `{ name, value, color?, strong? }`. A `note` goes above.

use std::rc::Rc;

use effect_gpui::{
    Custom,
    gpui_kit::{
        AnyElement, App, FontWeight, InteractiveElement, IntoElement, ParentElement, StatefulInteractiveElement,
        Styled, Window, component::tooltip::Tooltip, div, px,
    },
    style,
};
use serde_json::Value;

pub fn element(custom: Custom<'_>, _: &mut Window, _: &mut App) -> AnyElement {
    let title: Rc<str> = custom.record.string("title").unwrap_or_default().into();
    let note: Rc<str> = custom.record.string("note").unwrap_or_default().into();
    let rows: Rc<[Value]> = custom.record.prop("rows").and_then(Value::as_array).cloned().unwrap_or_default().into();
    custom
        .style(div())
        .id(custom.id)
        .children(custom.children)
        .tooltip(move |window, cx| {
            let (title, note, rows) = (title.clone(), note.clone(), rows.clone());
            Tooltip::element(move |_, _| table(&title, &note, &rows)).build(window, cx)
        })
        .into_any_element()
}

fn table(title: &str, note: &str, rows: &[Value]) -> AnyElement {
    let row = |row: &Value| {
        let text = |name: &str| row[name].as_str().unwrap_or_default().to_string();
        let color = style::color(&row["color"]);
        let dot = div().size(px(8.)).flex_none().rounded_full();
        let line = div()
            .flex()
            .items_center()
            .justify_between()
            .gap(px(24.))
            .child(
                div()
                    .flex()
                    .items_center()
                    .gap(px(7.))
                    // Without a color, the name still lines up with the others.
                    .child(match color {
                        Some(color) => dot.bg(color),
                        None => dot,
                    })
                    .child(text("name")),
            )
            .child(div().whitespace_nowrap().child(text("value")));
        if row["strong"] == true { line.font_weight(FontWeight::SEMIBOLD) } else { line }
    };
    div()
        .debug_selector(|| "hint".into())
        .flex()
        .flex_col()
        .gap(px(3.))
        .p(px(4.))
        .text_size(px(12.))
        .line_height(px(17.))
        .child(div().pb(px(3.)).text_size(px(13.)).font_weight(FontWeight::SEMIBOLD).child(title.to_string()))
        // Text only wraps at a width of its own.
        .children((!note.is_empty()).then(|| div().w(px(230.)).child(note.to_string())))
        .children(rows.iter().map(row))
        .into_any_element()
}

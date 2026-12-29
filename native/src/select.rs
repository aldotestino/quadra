//! The `select` element: a button that opens a menu with one of its choices ticked.
//!
//! `options` holds `{ name, selected }`. The one chosen is sent as `choose`, by its place in
//! the list. What the button shows are its children.

use effect_gpui::{
    Custom,
    gpui_kit::{
        AnyElement, App, IntoElement, ParentElement, Pixels, SharedString, Styled, Window,
        base::ElementExt,
        component::{
            button::{Button, ButtonCustomVariant, ButtonVariants},
            menu::{DropdownMenu, PopupMenuItem},
        },
        div, px,
    },
    style,
};
use serde_json::{Value, json};

pub fn element(custom: Custom<'_>, window: &mut Window, cx: &mut App) -> AnyElement {
    let record = custom.record;
    let label: SharedString = record.string("label").unwrap_or_default().to_string().into();
    let color = |name: &str| record.prop(name).and_then(style::color).unwrap_or_default();
    let options: Vec<(SharedString, bool)> = record
        .prop("options")
        .and_then(Value::as_array)
        .map(|options| {
            let option = |option: &Value| {
                (option["name"].as_str().unwrap_or_default().to_string().into(), option["selected"] == true)
            };
            options.iter().map(option).collect()
        })
        .unwrap_or_default();

    // The menu is as wide as the button.
    let width = window.use_keyed_state((custom.id.clone(), "width"), cx, |_, _| px(0.));
    let measured = width.clone();
    let emit = custom.emit.clone();
    let looks = ButtonCustomVariant::new(cx)
        .color(color("background"))
        .foreground(color("color"))
        .hover(color("hover"))
        .hover_foreground(color("color"))
        .active(color("hover"));
    // What is chosen is only drawn, so VoiceOver has to be told.
    let named = match options.iter().find(|(_, selected)| *selected) {
        Some((name, _)) => format!("{label}, {name}").into(),
        None => label.clone(),
    };
    let button = custom
        .style(Button::new(custom.id.clone()).custom(looks))
        .accessibility_label(named)
        // The menu opens when the mouse goes down. VoiceOver can only press what has a click,
        // and gpui makes a mouse press of it.
        .on_click(|_, _, _| {});
    let menu = button.children(custom.children).dropdown_menu(move |menu, _, cx| {
        let width: Pixels = *width.read(cx);
        options.iter().enumerate().fold(
            menu.min_w(width).accessibility_label(label.clone()),
            |menu, (index, (name, selected))| {
                let (emit, text) = (emit.clone(), name.clone());
                menu.item(
                    PopupMenuItem::element(move |_, _| div().flex_1().text_size(px(13.)).child(text.clone()))
                        .accessibility_label(name.clone())
                        .checked(*selected)
                        .on_click(move |_, _, _| emit.emit("choose", json!(index))),
                )
            },
        )
    });
    div()
        .flex_none()
        .child(menu)
        .on_prepaint(move |bounds, _, cx| {
            if *measured.read(cx) != bounds.size.width {
                measured.write(cx, bounds.size.width);
            }
        })
        .into_any_element()
}

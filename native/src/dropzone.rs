//! The `dropzone` element: covers itself with a target while files are dragged
//! over the window. The drop itself belongs to the `library` element around it.

use effect_gpui::{
    Custom,
    gpui_kit::{
        AnyElement, App, ExternalPaths, FontWeight, InteractiveElement, IntoElement, ParentElement, Styled, Window,
        div, px, svg, white,
    },
    style,
};

pub fn element(custom: Custom<'_>, _: &mut Window, cx: &mut App) -> AnyElement {
    let record = custom.record;
    let color = |name: &str| record.prop(name).and_then(style::color).unwrap_or_default();
    let text = |name: &str| record.string(name).unwrap_or_default().to_string();
    let (accent, background, muted) = (color("accent"), color("background"), color("muted"));
    let (title, note) = (text("title"), text("note"));

    let root = custom.style(div()).id(custom.id).relative().children(custom.children);
    if !cx.has_active_drag() {
        return root.into_any_element();
    }
    let target = div()
        .id("dropzone-target")
        .debug_selector(|| "dropzone".into())
        .size_full()
        .flex()
        .flex_col()
        .items_center()
        .justify_center()
        .gap(px(4.))
        .p(px(12.))
        .rounded(px(12.))
        .border_2()
        .border_dashed()
        .border_color(accent.opacity(0.55))
        .bg(accent.opacity(0.08))
        .drag_over::<ExternalPaths>(move |style, _, _, _| style.border_color(accent).bg(accent.opacity(0.2)))
        .child(
            div()
                .flex()
                .items_center()
                .justify_center()
                .size(px(46.))
                .mb(px(8.))
                .rounded_full()
                .bg(accent)
                .child(svg().path("icons/inbox.svg").size(px(22.)).text_color(white())),
        )
        .child(div().text_size(px(14.)).font_weight(FontWeight::SEMIBOLD).child(title))
        .child(div().text_size(px(12.)).text_center().text_color(muted).child(note));
    root.child(
        div()
            .absolute()
            .inset_0()
            // Leaves the window's buttons in sight.
            .pt(px(52.))
            .px(px(12.))
            .pb(px(12.))
            .bg(background)
            .child(target),
    )
    .into_any_element()
}

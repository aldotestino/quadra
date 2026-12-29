//! The `scroller` element: a column that scrolls, and brings one of its children into
//! sight when asked to.
//!
//! effect-gpui's own scrolling can't go to a child, so a row chosen with the arrow keys
//! could be out of sight.

use effect_gpui::{
    Custom,
    gpui_kit::{
        AnyElement, App, InteractiveElement, IntoElement, ParentElement, ScrollHandle, StatefulInteractiveElement, Window, div,
    },
};
use serde_json::Value;

/// Where the list is, and what it was last asked to show.
#[derive(Default)]
struct List {
    scroll: ScrollHandle,
    shown: Option<Value>,
}

/// `shown` has the child's `index`, and anything else that makes it worth going there
/// again, such as what the row is about. The same `shown` moves nothing, so the list
/// stays where it was scrolled to by hand.
pub fn element(custom: Custom<'_>, window: &mut Window, cx: &mut App) -> AnyElement {
    let list = window.use_keyed_state(custom.id.clone(), cx, |_, _| List::default());
    let wanted = custom.record.prop("shown").cloned();
    let scroll = list.read(cx).scroll.clone();
    if list.read(cx).shown != wanted {
        if let Some(index) = wanted.as_ref().and_then(|shown| shown["index"].as_u64()) {
            // Only as far as it takes: a child that is in sight moves nothing.
            scroll.scroll_to_item(index as usize);
        }
        list.update(cx, |list, _| list.shown = wanted);
    }

    custom
        .style(div())
        .id(custom.id)
        .overflow_y_scroll()
        .track_scroll(&scroll)
        .children(custom.children)
        .into_any_element()
}

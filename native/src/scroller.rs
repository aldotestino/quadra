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

/// Where the list is, and the `key` of what it was last asked to show.
#[derive(Default)]
struct List {
    scroll: ScrollHandle,
    shown: Option<Value>,
}

/// `shown` has a `key`, which says what to keep in sight, and the `index` of the child
/// that has it now. The list goes there when the key changes. The same key moves nothing:
/// not a list scrolled by hand, and not one whose rows above were added or taken away,
/// which changes the index and not what was chosen.
pub fn element(custom: Custom<'_>, window: &mut Window, cx: &mut App) -> AnyElement {
    let list = window.use_keyed_state(custom.id.clone(), cx, |_, _| List::default());
    let wanted = custom.record.prop("shown");
    let key = wanted.map(|shown| shown["key"].clone());
    let scroll = list.read(cx).scroll.clone();
    if list.read(cx).shown != key {
        if let Some(index) = wanted.and_then(|shown| shown["index"].as_u64()) {
            // Only as far as it takes: a child that is in sight moves nothing.
            scroll.scroll_to_item(index as usize);
        }
        list.update(cx, |list, _| list.shown = key);
    }

    custom
        .style(div())
        .id(custom.id)
        .overflow_y_scroll()
        .track_scroll(&scroll)
        .children(custom.children)
        .into_any_element()
}

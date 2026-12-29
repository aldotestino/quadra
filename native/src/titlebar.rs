//! The `titlebar` element: moves the window when dragged.
//!
//! effect-gpui's own `dragRegion()` only marks an area, which does nothing on
//! macOS: the host opens windows whose app starts the move itself.
//!
//! On Windows the window has the system's own title bar, and this is only an area below it.

use effect_gpui::{
    Custom,
    gpui_kit::{AnyElement, App, IntoElement, ParentElement, Window, div},
};

#[cfg(windows)]
pub fn element(custom: Custom<'_>, _: &mut Window, _: &mut App) -> AnyElement {
    custom.style(div()).children(custom.children).into_any_element()
}

#[cfg(target_os = "macos")]
pub fn element(custom: Custom<'_>, window: &mut Window, cx: &mut App) -> AnyElement {
    use effect_gpui::gpui_kit::{InteractiveElement, MouseButton, MouseMoveEvent, point, px};
    use serde_json::Value;

    // Whether the next movement starts a move.
    let pressed = window.use_keyed_state(custom.id.clone(), cx, |_, _| false);
    let (moved, released) = (pressed.clone(), pressed.clone());

    // The one with the window's own buttons says how far from the corner they go. Without
    // it they are as close as in a window with a thin title bar.
    if let Some([x, y]) = custom.record.prop("buttons").and_then(Value::as_array).map(Vec::as_slice)
        && let (Some(x), Some(y)) = (x.as_f64(), y.as_f64())
    {
        let place = (x as f32, y as f32);
        let placed = window.use_keyed_state((custom.id.clone(), "buttons"), cx, |_, _| None);
        if *placed.read(cx) != Some(place) {
            placed.write(cx, Some(place));
            window.defer(cx, move |window, _| window.set_traffic_light_position(point(px(place.0), px(place.1))));
        }
    }

    custom
        .style(div())
        .id(custom.id)
        .on_mouse_down(MouseButton::Left, move |event, window, cx| {
            // A button inside took the press.
            if window.default_prevented() {
                return;
            }
            if event.click_count == 2 {
                window.titlebar_double_click();
            }
            pressed.write(cx, event.click_count == 1);
        })
        .on_mouse_up(MouseButton::Left, move |_, _, cx| released.write(cx, false))
        .on_mouse_move(move |event: &MouseMoveEvent, window, cx| {
            if *moved.read(cx) {
                moved.write(cx, false);
                if event.pressed_button == Some(MouseButton::Left) {
                    window.start_window_move();
                }
            }
        })
        .children(custom.children)
        .into_any_element()
}

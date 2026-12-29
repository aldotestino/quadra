//! The `stepper` element: goes around a number's field, and changes it with the up and down
//! arrows, or as VoiceOver asks.
//!
//! Sends `step` with how many steps to take: 1 or -1, or a tenth of that with the option key.
//! `value`, `min`, `max` and `step` are what VoiceOver says.

use effect_gpui::{
    Custom,
    gpui_kit::{
        AccessibleAction, AnyElement, App, InteractiveElement, IntoElement, KeyDownEvent, ParentElement, Role,
        StatefulInteractiveElement, Window,
        component::input::{MoveDown, MoveUp},
        div,
    },
};
use serde_json::{Value, json};

pub fn element(custom: Custom<'_>, _: &mut Window, _: &mut App) -> AnyElement {
    let record = custom.record;
    let number = |name: &str| record.prop(name).and_then(Value::as_f64).unwrap_or_default();
    let step = |by: f64| {
        let emit = custom.emit.clone();
        move || emit.emit("step", json!(by))
    };
    let (up, down) = (step(1.), step(-1.));
    let (more, less) = (step(1.), step(-1.));
    let (little_more, little_less) = (step(0.1), step(-0.1));
    custom
        .style(div())
        .id(custom.id.clone())
        .role(Role::SpinButton)
        .aria_label(record.string("label").unwrap_or_default().to_string())
        .aria_numeric_value(number("value"))
        .aria_numeric_value_step(number("step"))
        .aria_min_numeric_value(number("min"))
        .aria_max_numeric_value(number("max"))
        .on_a11y_action(AccessibleAction::Increment, move |_, _, _| more())
        .on_a11y_action(AccessibleAction::Decrement, move |_, _, _| less())
        // Before the field, which would go to the start or the end of its text.
        .capture_action(move |_: &MoveUp, _, cx| {
            cx.stop_propagation();
            up();
        })
        .capture_action(move |_: &MoveDown, _, cx| {
            cx.stop_propagation();
            down();
        })
        // No action has these.
        .on_key_down(move |event: &KeyDownEvent, _, cx| {
            let stroke = &event.keystroke;
            if !stroke.modifiers.alt || stroke.modifiers.number_of_modifiers() != 1 {
                return;
            }
            match stroke.key.as_str() {
                "up" => little_more(),
                "down" => little_less(),
                _ => return,
            }
            cx.stop_propagation();
        })
        .children(custom.children)
        .into_any_element()
}

//! What effect-gpui's text fields leave out.

use effect_gpui::gpui_kit::{App, base, component::ActiveTheme};

/// Makes selected text visible. effect-gpui's fields leave its color out, and what they fall
/// back to is a gray that can't be told from the field.
pub fn color_selection(cx: &mut App) {
    let color = cx.theme().selection;
    // The fallback is drawn at 40%.
    base::Theme::global_mut(cx).tokens.colors.accent = color.alpha(1.);
}

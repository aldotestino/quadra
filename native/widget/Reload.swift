import WidgetKit

/// Draws the widget again. `native/src/widget.rs` calls it.
@_cdecl("reload_widget")
public func reloadWidget() {
    WidgetCenter.shared.reloadAllTimelines()
}

import SwiftUI
import WidgetKit

struct Entry: TimelineEntry {
    let date = Date()
    let glance: Glance?
}

struct Provider: TimelineProvider {
    /// The app writes it: see `native/src/widget.rs`. `Widget.entitlements` lets the widget
    /// read it. The home folder that a sandbox gives isn't the real one.
    private func read() -> Glance? {
        guard let home = getpwuid(getuid())?.pointee.pw_dir else { return nil }
        let file = String(cString: home) + "/Library/Application Support/Buste Paga/widget.json"
        guard let data = FileManager.default.contents(atPath: file) else { return nil }
        return try? JSONDecoder().decode(Glance.self, from: data)
    }

    func placeholder(in context: Context) -> Entry {
        Entry(glance: .sample)
    }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(Entry(glance: read() ?? (context.isPreview ? .sample : nil)))
    }

    /// The app asks for a new one when something changes.
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        completion(Timeline(entries: [Entry(glance: read())], policy: .never))
    }
}

struct LatestView: View {
    @Environment(\.widgetFamily) private var family
    let glance: Glance?

    var body: some View {
        GlanceView(glance: glance, wide: family == .systemMedium)
    }
}

struct Latest: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "latest", provider: Provider()) { entry in
            LatestView(glance: entry.glance).containerBackground(Palette.card, for: .widget)
        }
        .configurationDisplayName("Ultima busta paga")
        .description("Il netto dell'ultima busta paga, e come è cambiato.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct ThisYearView: View {
    @Environment(\.widgetFamily) private var family
    let glance: Glance?

    var body: some View {
        YearView(glance: glance, wide: family == .systemMedium)
    }
}

struct ThisYear: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "year", provider: Provider()) { entry in
            ThisYearView(glance: entry.glance).containerBackground(Palette.card, for: .widget)
        }
        .configurationDisplayName("Quest'anno")
        .description("Il netto dell'anno finora, e quello previsto per la prossima busta paga.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

@main
struct Widgets: WidgetBundle {
    var body: some Widget {
        Latest()
        ThisYear()
    }
}

import SwiftUI
import WidgetKit

/// The latest payslip, already in words. `Glance` in `src/domain/News.ts` has the same shape.
struct Glance: Decodable {
    struct Change: Decodable {
        let text: String
        let up: Bool
    }
    struct Bar: Decodable {
        /// `2026-12`
        let month: String
        let net: Double

        var initial: String {
            let names = Array("GFMAMGLASOND")
            let number = Int(month.suffix(2)) ?? 0
            return names.indices.contains(number - 1) ? String(names[number - 1]) : ""
        }
    }
    let month: String
    let net: String
    let change: Change?
    let bars: [Bar]

    /// For the widget gallery, before there are payslips.
    static let sample = Glance(
        month: "Dicembre 2026",
        net: "1.850,00 €",
        change: Change(text: "+45,00 € su novembre", up: true),
        bars: (1...12).map { month in
            Bar(month: String(format: "2026-%02d", month), net: [1720, 1720, 1745, 1745, 1760, 1905, 2090, 1760, 1780, 1805, 1805, 1850][month - 1])
        }
    )
}

/// The app's colours, from `src/app/Theme.ts`.
enum Palette {
    static let card = color(0xFFFFFF, 0x20201E)
    static let ink = color(0x1C1C1A, 0xF0F0EA)
    static let muted = color(0x63635E, 0xA6A69E)
    static let net = color(0x2A6FC9, 0x4A8BE0)
    static let up = color(0x16805F, 0x45C199)
    static let down = color(0xC23F3F, 0xF08080)

    private static func color(_ light: Int, _ dark: Int) -> Color {
        Color(nsColor: NSColor(name: nil) { appearance in
            let hex = appearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? dark : light
            return NSColor(
                srgbRed: CGFloat(hex >> 16 & 0xFF) / 255,
                green: CGFloat(hex >> 8 & 0xFF) / 255,
                blue: CGFloat(hex & 0xFF) / 255,
                alpha: 1
            )
        })
    }
}

struct Bars: View {
    let bars: [Glance.Bar]
    let named: Bool

    var body: some View {
        let most = max(bars.map(\.net).max() ?? 0, 1)
        HStack(alignment: .bottom, spacing: 4) {
            ForEach(bars, id: \.month) { bar in
                let last = bar.month == bars.last?.month
                VStack(spacing: 4) {
                    GeometryReader { space in
                        RoundedRectangle(cornerRadius: 3)
                            .fill(Palette.net.opacity(last ? 1 : 0.35))
                            .frame(height: max(3, space.size.height * max(0, bar.net) / most))
                            .frame(maxHeight: .infinity, alignment: .bottom)
                    }
                    if named {
                        Text(bar.initial)
                            .font(.system(size: 9, weight: last ? .semibold : .regular))
                            .foregroundStyle(last ? Palette.ink : Palette.muted)
                    }
                }
            }
        }
        .widgetAccentable()
        .accessibilityHidden(true)
    }
}

struct GlanceView: View {
    let glance: Glance?
    let wide: Bool

    var body: some View {
        if let glance {
            if wide {
                HStack(spacing: 20) {
                    VStack(alignment: .leading, spacing: 0) {
                        words(glance)
                        Spacer(minLength: 0)
                        Text("Netto degli ultimi mesi").font(.system(size: 11)).foregroundStyle(Palette.muted)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    Bars(bars: glance.bars, named: true).frame(maxWidth: .infinity).privacySensitive()
                }
            } else {
                VStack(alignment: .leading, spacing: 12) {
                    words(glance)
                    Bars(bars: glance.bars.suffix(6), named: false).privacySensitive()
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        } else {
            VStack(alignment: .leading, spacing: 4) {
                Text("Nessuna busta paga").font(.system(size: 13, weight: .semibold)).foregroundStyle(Palette.ink)
                Text("Apri Buste Paga per aggiungerne una.").font(.system(size: 11)).foregroundStyle(Palette.muted)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
    }

    private func words(_ glance: Glance) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(glance.month).font(.system(size: 12, weight: .medium)).foregroundStyle(Palette.muted)
            Text(glance.net)
                .font(.system(size: 24, weight: .semibold).monospacedDigit())
                .foregroundStyle(Palette.ink)
                .privacySensitive()
            if let change = glance.change {
                Text(change.text)
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(change.up ? Palette.up : Palette.down)
                    .privacySensitive()
            }
        }
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }
}

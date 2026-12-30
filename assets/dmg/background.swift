// Draws the disk image's background. Run it after a change:
//
//     swift assets/dmg/background.swift
//
// It's the end of the site's page: the app's name, as wide as the window, that comes apart
// into dots. Finder writes the icons' names in black or white, depending on the Mac's
// appearance, so the ground is a blue that both can be read on.

import AppKit

let size = CGSize(width: 720, height: 500)
let app = CGPoint(x: 190, y: 212)
let folder = CGPoint(x: 530, y: 212)

func color(_ hex: Int, _ alpha: CGFloat = 1) -> NSColor {
    let part = { (shift: Int) in CGFloat((hex >> shift) & 0xff) / 255 }
    return NSColor(srgbRed: part(16), green: part(8), blue: part(0), alpha: alpha)
}

func line(_ text: String, size points: CGFloat, weight: NSFont.Weight, spacing: CGFloat, color: NSColor) -> NSAttributedString {
    NSAttributedString(string: text, attributes: [
        .font: NSFont.systemFont(ofSize: points, weight: weight),
        .foregroundColor: color,
        .kern: spacing * points,
    ])
}

/// An 8×8 ordered dither, as in `site/page/Mounts.ts`: how dark each dot's place has to be
/// for the dot to be there.
let order: [CGFloat] = (0..<64).map { i in
    let (x, y) = (i % 8, i >> 3)
    let order = (0..<3).reduce(0) { order, bit in
        let (a, b) = ((x >> bit) & 1, (y >> bit) & 1)
        return (order << 2) | ((a ^ b) << 1) | b
    }
    return (CGFloat(order) + 0.5) / 64
}

/// Fills `rect` with dots of 2 points, where `density` is more than each dot's place asks.
func dots(in rect: CGRect, _ density: (CGPoint) -> CGFloat) {
    let side: CGFloat = 2
    for row in 0..<Int(rect.height / side) {
        for column in 0..<Int(rect.width / side) {
            let at = CGPoint(x: rect.minX + CGFloat(column) * side, y: rect.minY + CGFloat(row) * side)
            if density(at) > order[(row % 8) * 8 + column % 8] {
                CGRect(origin: at, size: CGSize(width: side, height: side)).fill()
            }
        }
    }
}

/// The name's letters, as a path as wide as the window.
func name() -> CGPath {
    let text = line("Quadra", size: 200, weight: .bold, spacing: -0.045, color: .white)
    let letters = CGMutablePath()
    for run in CTLineGetGlyphRuns(CTLineCreateWithAttributedString(text)) as! [CTRun] {
        let count = CTRunGetGlyphCount(run)
        var (glyphs, places) = ([CGGlyph](repeating: 0, count: count), [CGPoint](repeating: .zero, count: count))
        CTRunGetGlyphs(run, CFRange(), &glyphs)
        CTRunGetPositions(run, CFRange(), &places)
        let font = (CTRunGetAttributes(run) as NSDictionary)[kCTFontAttributeName] as! CTFont
        for (glyph, place) in zip(glyphs, places) {
            guard let letter = CTFontCreatePathForGlyph(font, glyph, nil) else { continue }
            letters.addPath(letter, transform: CGAffineTransform(translationX: place.x, y: place.y))
        }
    }
    let box = letters.boundingBoxOfPath
    let scale = (size.width + 8) / box.width
    // Glyphs are drawn upwards, and here `y` grows downwards.
    var place = CGAffineTransform(translationX: -4, y: 338).scaledBy(x: scale, y: -scale)
        .translatedBy(x: -box.minX, y: -box.maxY)
    return letters.copy(using: &place)!
}

func draw() {
    NSGradient(starting: color(0x5d80ea), ending: color(0x4a6cda))!
        .draw(in: CGRect(origin: .zero, size: size), angle: 90)

    for (text, top) in [
        (line("Trascina Quadra in Applicazioni", size: 28, weight: .bold, spacing: -0.03, color: .white), CGFloat(40)),
        (line("Le tue buste paga, spiegate al centesimo", size: 14, weight: .medium, spacing: 0, color: color(0xffffff, 0.82)), 80),
    ] {
        text.draw(at: CGPoint(x: (size.width - text.size().width) / 2, y: top))
    }

    // From the app to the folder: the dots gather on the way.
    color(0xffffff).setFill()
    let (from, to) = (app.x + 88, folder.x - 88)
    dots(in: CGRect(x: from, y: app.y - 24, width: to - from, height: 48)) { at in
        let (x, y) = ((at.x + 1 - from) / (to - from), abs(at.y + 1 - app.y))
        let left = to - at.x - 1
        return y <= (left <= 26 ? left * 0.9 : 5) ? 0.04 + 1.1 * x : 0
    }

    let letters = name()
    let context = NSGraphicsContext.current!.cgContext
    context.saveGState()
    context.addPath(letters)
    context.clip()
    let box = letters.boundingBoxOfPath
    // Whole at the top, and in fewer and fewer dots towards the bottom.
    dots(in: CGRect(x: 0, y: 2 * (box.minY / 2).rounded(.down), width: size.width, height: box.height + 2)) { at in
        1.15 - (at.y - box.minY) / 150
    }
    context.restoreGState()
}

let output = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
for (scale, name) in [(1, "background.png"), (2, "background@2x.png")] {
    let image = NSBitmapImageRep(
        bitmapDataPlanes: nil, pixelsWide: Int(size.width) * scale, pixelsHigh: Int(size.height) * scale,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0
    )!.retagging(with: .sRGB)!
    image.size = size
    let context = NSGraphicsContext(bitmapImageRep: image)!
    // Measures from the top, as Finder does with icons.
    context.cgContext.translateBy(x: 0, y: size.height)
    context.cgContext.scaleBy(x: 1, y: -1)
    NSGraphicsContext.current = NSGraphicsContext(cgContext: context.cgContext, flipped: true)
    draw()
    try! image.representation(using: .png, properties: [:])!.write(to: output.appendingPathComponent(name))
}

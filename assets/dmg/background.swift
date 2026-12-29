// Draws the disk image's background. Run it after a change:
//
//     swift assets/dmg/background.swift
//
// Finder writes the icons' names in black or white, depending on the Mac's
// appearance, so the colors here are ones that both can be read on.

import AppKit

let size = CGSize(width: 660, height: 420)
let app = CGPoint(x: 170, y: 220)
let folder = CGPoint(x: 490, y: 220)

func color(_ hex: Int, _ alpha: CGFloat = 1) -> NSColor {
    let part = { (shift: Int) in CGFloat((hex >> shift) & 0xff) / 255 }
    return NSColor(srgbRed: part(16), green: part(8), blue: part(0), alpha: alpha)
}

func write(_ text: String, size points: CGFloat, weight: NSFont.Weight, alpha: CGFloat, top: CGFloat) {
    let line = NSAttributedString(string: text, attributes: [
        .font: NSFont.systemFont(ofSize: points, weight: weight),
        .foregroundColor: NSColor.white.withAlphaComponent(alpha),
    ])
    line.draw(at: CGPoint(x: (size.width - line.size().width) / 2, y: top))
}

func draw() {
    // Neutral, so that the one strong color is the net in the app's icon. Darker behind the
    // white title, lighter behind the names, which Finder often writes in black.
    NSGradient(starting: color(0x666e88), ending: color(0x7c849e))!
        .draw(in: CGRect(origin: .zero, size: size), angle: 90)

    // The app's chart, growing along the bottom of what the window's title bar leaves.
    let bottom = size.height - 32
    let nets: [CGFloat] = [14, 17, 16, 20, 19, 23, 21, 26, 25, 30, 28, 33, 32, 38, 36, 43, 47, 53]
    let step = size.width / CGFloat(nets.count)
    for (i, net) in nets.enumerated() {
        var y = bottom
        for (height, alpha) in [(net, 0.14), (net * 0.24, 0.09), (net * 0.36, 0.06)] {
            y -= height
            color(0xffffff, alpha).setFill()
            let bar = CGRect(x: CGFloat(i) * step + 5, y: y, width: step - 10, height: height - 2)
            NSBezierPath(roundedRect: bar, xRadius: 3, yRadius: 3).fill()
        }
    }

    write("Trascina Buste Paga in Applicazioni", size: 20, weight: .semibold, alpha: 1, top: 48)
    write("Le tue buste paga, spiegate al centesimo", size: 13, weight: .regular, alpha: 0.85, top: 78)

    // From the app to the folder.
    let from = CGPoint(x: app.x + 104, y: app.y), to = CGPoint(x: folder.x - 104, y: folder.y)
    let arrow = NSBezierPath()
    arrow.move(to: from)
    arrow.line(to: to)
    arrow.move(to: CGPoint(x: to.x - 9, y: to.y - 9))
    arrow.line(to: to)
    arrow.line(to: CGPoint(x: to.x - 9, y: to.y + 9))
    arrow.lineWidth = 2.5
    arrow.lineCapStyle = .round
    arrow.lineJoinStyle = .round
    color(0xffffff, 0.9).setStroke()
    arrow.stroke()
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

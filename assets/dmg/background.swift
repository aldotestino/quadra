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
    NSGradient(colors: [color(0x8a63d2), color(0x7a5cc8), color(0x5f66cf)])!
        .draw(in: CGRect(origin: .zero, size: size), angle: 60)

    // A glow behind the app, where the eye should start.
    NSGradient(colors: [color(0xffffff, 0.22), color(0xffffff, 0)])!
        .draw(fromCenter: app, radius: 0, toCenter: app, radius: 190, options: [])

    // The app's chart, growing along the bottom.
    let nets: [CGFloat] = [22, 26, 24, 30, 28, 34, 31, 38, 36, 43, 40, 48, 46, 54, 51, 60, 66, 74]
    let step = size.width / CGFloat(nets.count)
    for (i, net) in nets.enumerated() {
        var y = size.height
        for (height, alpha) in [(net, 0.13), (net * 0.24, 0.20), (net * 0.36, 0.09)] {
            y -= height
            color(0xffffff, alpha).setFill()
            let bar = CGRect(x: CGFloat(i) * step + 4, y: y, width: step - 8, height: height - 2)
            NSBezierPath(roundedRect: bar, xRadius: 2.5, yRadius: 2.5).fill()
        }
    }

    write("Trascina Buste Paga in Applicazioni", size: 23, weight: .bold, alpha: 1, top: 44)
    write("Le tue buste paga, spiegate al centesimo", size: 13.5, weight: .medium, alpha: 0.82, top: 78)

    // From the app to the folder.
    let from = CGPoint(x: app.x + 86, y: app.y - 6), to = CGPoint(x: folder.x - 84, y: folder.y - 6)
    let arrow = NSBezierPath()
    arrow.move(to: from)
    arrow.curve(
        to: to,
        controlPoint1: CGPoint(x: from.x + 45, y: from.y - 42),
        controlPoint2: CGPoint(x: to.x - 45, y: to.y - 42)
    )
    arrow.lineWidth = 4.5
    arrow.lineCapStyle = .round
    NSColor.white.setStroke()
    arrow.setLineDash([0.1, 11.2], count: 2, phase: 0)
    NSGraphicsContext.saveGraphicsState()
    // The dots stop where the head starts.
    NSBezierPath(rect: CGRect(x: 0, y: 0, width: to.x - 14, height: size.height)).addClip()
    arrow.stroke()
    NSGraphicsContext.restoreGraphicsState()
    let head = NSBezierPath()
    head.move(to: CGPoint(x: to.x - 17, y: to.y + 0.5))
    head.line(to: CGPoint(x: to.x + 2, y: to.y + 2))
    head.line(to: CGPoint(x: to.x + 1, y: to.y - 17))
    head.lineWidth = 4.5
    head.lineCapStyle = .round
    head.lineJoinStyle = .round
    head.stroke()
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

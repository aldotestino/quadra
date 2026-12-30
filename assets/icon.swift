// Draws the app's icon, and its copies for the site and Raycast. Run it after a change, and
// then `ico.py` for Windows:
//
//     swift assets/icon.swift
//
// A square Q, for Quadra. The ring is the payslip, and the piece that completes it is the
// net: as in the app, only that has a strong color. The colors are the ones of
// `src/app/Theme.ts`.

import AppKit
import SwiftUI

func color(_ hex: Int, _ alpha: CGFloat = 1) -> NSColor {
    let part = { (shift: Int) in CGFloat((hex >> shift) & 0xff) / 255 }
    return NSColor(srgbRed: part(16), green: part(8), blue: part(0), alpha: alpha)
}

/// With the corners that macOS gives to its own icons.
func rounded(_ rect: CGRect, _ radius: CGFloat) -> NSBezierPath {
    NSBezierPath(cgPath: Path(roundedRect: rect, cornerRadius: radius, style: .continuous).cgPath)
}

func inside(_ change: () -> Void) {
    NSGraphicsContext.saveGraphicsState()
    change()
    NSGraphicsContext.restoreGraphicsState()
}

func draw() {
    // Apple's grid: 824 of 1024.
    let ground = rounded(CGRect(x: 100, y: 100, width: 824, height: 824), 186)
    NSGradient(starting: color(0x2b2e36), ending: color(0x121316))!.draw(in: ground, angle: 90)
    // Tells it from a dark Dock.
    inside {
        ground.addClip()
        color(0xffffff, 0.12).setStroke()
        ground.lineWidth = 8
        ground.stroke()
    }

    let square = CGRect(x: 280, y: 280, width: 464, height: 464)
    let (thickness, gap, side): (CGFloat, CGFloat, CGFloat) = (104, 38, 182)
    let net = CGRect(x: square.maxX - side, y: square.maxY - side, width: side, height: side)

    inside {
        // All but the net's corner.
        let rest = NSBezierPath(rect: CGRect(x: 0, y: 0, width: 1024, height: 1024))
        rest.append(rounded(CGRect(x: net.minX - gap, y: net.minY - gap, width: 400, height: 400), 78))
        rest.windingRule = .evenOdd
        rest.addClip()
        let ring = rounded(square, 132)
        ring.append(rounded(square.insetBy(dx: thickness, dy: thickness), 46))
        ring.windingRule = .evenOdd
        color(0xffffff).setFill()
        ring.fill()
    }
    NSGradient(starting: color(0x6c8ceb), ending: color(0x4468d6))!.draw(in: rounded(net, 54), angle: 90)
}

let project = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
for (side, name) in [(1024, "assets/icon.png"), (256, "site/icon.png"), (512, "raycast/assets/icon.png")] {
    let image = NSBitmapImageRep(
        bitmapDataPlanes: nil, pixelsWide: side, pixelsHigh: side,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0
    )!.retagging(with: .sRGB)!
    let context = NSGraphicsContext(bitmapImageRep: image)!
    let scale = CGFloat(side) / 1024
    context.cgContext.translateBy(x: 0, y: CGFloat(side))
    context.cgContext.scaleBy(x: scale, y: -scale)
    NSGraphicsContext.current = NSGraphicsContext(cgContext: context.cgContext, flipped: true)
    draw()
    try! image.representation(using: .png, properties: [:])!.write(to: project.appendingPathComponent(name))
}

// Draws the app's icon. Run it after a change:
//
//     swift assets/icon.swift
//
// A payslip as the app shows it: what is taken is quiet, and only the net has a strong
// color. The colors are the ones of `src/app/Theme.ts`.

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

func fill(_ x: CGFloat, _ y: CGFloat, _ width: CGFloat, _ height: CGFloat, _ radius: CGFloat, _ color: NSColor) {
    color.setFill()
    rounded(CGRect(x: x, y: y, width: width, height: height), radius).fill()
}

/// A line of text, from afar.
func line(_ x: CGFloat, _ y: CGFloat, _ width: CGFloat, _ height: CGFloat, _ color: NSColor) {
    color.setFill()
    NSBezierPath(roundedRect: CGRect(x: x, y: y, width: width, height: height), xRadius: height / 2, yRadius: height / 2).fill()
}

func inside(_ change: () -> Void) {
    NSGraphicsContext.saveGraphicsState()
    change()
    NSGraphicsContext.restoreGraphicsState()
}

func draw() {
    // Apple's grid: 824 of 1024, with room for a shadow around it.
    let ground = rounded(CGRect(x: 100, y: 100, width: 824, height: 824), 186)
    NSGradient(starting: color(0x30333b), ending: color(0x121316))!.draw(in: ground, angle: 90)
    // Tells it from a dark Dock.
    inside {
        ground.addClip()
        color(0xffffff, 0.12).setStroke()
        ground.lineWidth = 8
        ground.stroke()
    }

    let sheet = CGRect(x: 288, y: 200, width: 448, height: 624)
    inside {
        let shadow = NSShadow()
        shadow.shadowColor = color(0x000000, 0.45)
        shadow.shadowBlurRadius = 48
        shadow.shadowOffset = CGSize(width: 0, height: -20)
        shadow.set()
        fill(sheet.minX, sheet.minY, sheet.width, sheet.height, 56, color(0xffffff))
    }

    // Contributions, the fund and taxes.
    let (left, right) = (sheet.minX + 48, sheet.maxX - 48)
    for (i, (name, amount)) in [(188, 0x8db8ae), (128, 0xada3d6), (158, 0xe0b594)].enumerated() {
        let y = sheet.minY + 66 + CGFloat(i) * 76
        line(left, y, CGFloat(name), 32, color(0xcdd0d8))
        line(right - 88, y, 88, 32, color(amount))
    }

    let net = CGRect(x: left, y: 524, width: right - left, height: 252)
    NSGradient(starting: color(0x6c8ceb), ending: color(0x4468d6))!.draw(in: rounded(net, 34), angle: 90)
    line(net.minX + 44, net.midY - 52, 104, 26, color(0xffffff, 0.6))
    line(net.minX + 44, net.midY - 4, 216, 56, color(0xffffff))
}

let side = 1024
let image = NSBitmapImageRep(
    bitmapDataPlanes: nil, pixelsWide: side, pixelsHigh: side,
    bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
    colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0
)!.retagging(with: .sRGB)!
let context = NSGraphicsContext(bitmapImageRep: image)!
context.cgContext.translateBy(x: 0, y: CGFloat(side))
context.cgContext.scaleBy(x: 1, y: -1)
NSGraphicsContext.current = NSGraphicsContext(cgContext: context.cgContext, flipped: true)
draw()
let output = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
try! image.representation(using: .png, properties: [:])!.write(to: output.appendingPathComponent("icon.png"))

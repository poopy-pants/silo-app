// Gives a file an arrow for an icon: what sits between Silo and the Applications folder when the disk is opened.
// Usage: swift dmg-arrow.swift <the file> [<preview.png>]
// An icon rather than a picture behind the icons, as Finder writes the name under it in a colour that reads in light and in dark mode.
import AppKit

let side = 512.0
func draw(_ px: Int) -> NSBitmapImageRep {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true,
                               isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    rep.size = NSSize(width: side, height: side)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let arrow = NSBezierPath()
    arrow.move(to: NSPoint(x: 50, y: 256))
    arrow.line(to: NSPoint(x: 462, y: 256))
    arrow.move(to: NSPoint(x: 352, y: 366))
    arrow.line(to: NSPoint(x: 462, y: 256))
    arrow.line(to: NSPoint(x: 352, y: 146))
    arrow.lineWidth = 44
    arrow.lineCapStyle = .round
    arrow.lineJoinStyle = .round
    NSColor(deviceRed: 0.09, green: 0.58, blue: 0.55, alpha: 1).setStroke()
    arrow.stroke()
    NSGraphicsContext.restoreGraphicsState()
    return rep
}

let icon = NSImage(size: NSSize(width: side, height: side))
for px in [32, 64, 128, 256, 512] { icon.addRepresentation(draw(px)) }
guard NSWorkspace.shared.setIcon(icon, forFile: CommandLine.arguments[1]) else { fatalError("The arrow couldn't be put on the file.") }

// how it looks, on white and on dark, to check
if CommandLine.arguments.count > 2 {
    let shown = NSWorkspace.shared.icon(forFile: CommandLine.arguments[1])
    let both = NSImage(size: NSSize(width: 400, height: 200))
    both.lockFocus()
    NSColor.white.setFill(); NSRect(x: 0, y: 0, width: 200, height: 200).fill()
    NSColor(white: 0.12, alpha: 1).setFill(); NSRect(x: 200, y: 0, width: 200, height: 200).fill()
    for x in [48.0, 248.0] { shown.draw(in: NSRect(x: x, y: 48, width: 104, height: 104)) }
    both.unlockFocus()
    try! NSBitmapImageRep(data: both.tiffRepresentation!)!.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[2]))
}

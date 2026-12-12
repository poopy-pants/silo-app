// Makes Silo's icon from the person's square artwork: inset and rounded like other Mac apps' icons.
// Usage: swift icon-from.swift <artwork> <out.png> [<size, 1024>] [<full: no inset>]
import AppKit

let args = CommandLine.arguments
let art = NSImage(contentsOfFile: args[1])!
let px = args.count > 3 ? Int(args[3])! : 1024
let full = args.count > 4
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true,
                           isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
let s = Double(px)
rep.size = NSSize(width: s, height: s)
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
NSGraphicsContext.current!.imageInterpolation = .high
// Apple's grid: an 824 tile in 1024, corners about 185
let tile = full ? NSRect(x: 0, y: 0, width: s, height: s) : NSRect(x: s * 100 / 1024, y: s * 100 / 1024, width: s * 824 / 1024, height: s * 824 / 1024)
NSBezierPath(roundedRect: tile, xRadius: tile.width * 0.225, yRadius: tile.width * 0.225).addClip()
art.draw(in: tile, from: .zero, operation: .copy, fraction: 1)
NSGraphicsContext.restoreGraphicsState()
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: args[2]))

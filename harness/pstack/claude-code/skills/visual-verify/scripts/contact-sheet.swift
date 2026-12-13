// Composes one labelled contact sheet PNG from a manifest. ffmpeg here has no drawtext/libass, so labels use CoreText.
// Usage: contact-sheet <manifest.json>
// Manifest: { "out": "...png", "width": 1600, "cols": 6, "tileW": 266, "tileH": 200, "title": "...",
//             "tiles": [ { "path": "...png", "label": "step +120ms", "group": 0 } ] }
import CoreGraphics
import CoreText
import Foundation
import ImageIO
import UniformTypeIdentifiers

struct Tile: Decodable { let path: String; let label: String; let group: Int? }
struct Manifest: Decodable {
  let out: String; let width: Int; let cols: Int; let tileW: Int; let tileH: Int; let title: String?; let tiles: [Tile]
}

guard CommandLine.arguments.count == 2,
      let data = FileManager.default.contents(atPath: CommandLine.arguments[1]),
      let m = try? JSONDecoder().decode(Manifest.self, from: data) else {
  FileHandle.standardError.write("usage: contact-sheet manifest.json\n".data(using: .utf8)!)
  exit(2)
}

let pad = 4, capH = 20, titleH = m.title == nil ? 0 : 26
let rows = (m.tiles.count + m.cols - 1) / m.cols
let cellW = m.tileW + pad, cellH = m.tileH + capH + pad
let W = m.width, H = titleH + rows * cellH + pad
let cs = CGColorSpaceCreateDeviceRGB()
guard let ctx = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: 0, space: cs,
                          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { exit(3) }
ctx.setFillColor(CGColor(red: 0.07, green: 0.07, blue: 0.08, alpha: 1))
ctx.fill(CGRect(x: 0, y: 0, width: W, height: H))

let font = CTFontCreateWithName("Menlo-Bold" as CFString, 12, nil)
func text(_ s: String, x: CGFloat, y: CGFloat, color: CGColor) {
  let attrs: [NSAttributedString.Key: Any] = [
    NSAttributedString.Key(kCTFontAttributeName as String): font,
    NSAttributedString.Key(kCTForegroundColorAttributeName as String): color,
  ]
  let line = CTLineCreateWithAttributedString(NSAttributedString(string: s, attributes: attrs))
  ctx.textPosition = CGPoint(x: x, y: y)
  CTLineDraw(line, ctx)
}
let white = CGColor(red: 1, green: 1, blue: 1, alpha: 1)
let amber = CGColor(red: 1, green: 0.78, blue: 0.25, alpha: 1)
let stripes = [CGColor(red: 0.16, green: 0.2, blue: 0.3, alpha: 1), CGColor(red: 0.2, green: 0.16, blue: 0.3, alpha: 1)]

if let t = m.title { text(t, x: 6, y: CGFloat(H - 18), color: white) }

for (i, tile) in m.tiles.enumerated() {
  let r = i / m.cols, c = i % m.cols
  let x = CGFloat(pad / 2 + c * cellW)
  let topY = CGFloat(titleH + r * cellH + pad / 2)       // distance from the top edge
  let yImg = CGFloat(H) - topY - CGFloat(capH) - CGFloat(m.tileH)
  let yCap = CGFloat(H) - topY - CGFloat(capH)
  ctx.setFillColor(stripes[(tile.group ?? 0) % 2])
  ctx.fill(CGRect(x: x, y: yCap, width: CGFloat(m.tileW), height: CGFloat(capH)))
  text(tile.label, x: x + 4, y: yCap + 6, color: white)
  if let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: tile.path) as CFURL, nil),
     let img = CGImageSourceCreateImageAtIndex(src, 0, nil) {
    ctx.interpolationQuality = .high
    ctx.draw(img, in: CGRect(x: x, y: yImg, width: CGFloat(m.tileW), height: CGFloat(m.tileH)))
  } else {
    text("MISSING", x: x + 8, y: yImg + CGFloat(m.tileH) / 2, color: amber)
  }
}

guard let out = ctx.makeImage(),
      let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: m.out) as CFURL, UTType.png.identifier as CFString, 1, nil) else { exit(4) }
CGImageDestinationAddImage(dest, out, nil)
if !CGImageDestinationFinalize(dest) { exit(5) }

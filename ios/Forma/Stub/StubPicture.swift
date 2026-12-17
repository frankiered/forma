#if DEBUG
import UIKit

/// Draws a plain tee on a plain ground, so screens can be looked at without any shop's photographs.
enum StubPicture {
    static func draw(_ name: String) -> Data {
        let grounds: [UInt32] = [0xD9D2C3, 0xC9CDD2, 0xD6CFC9, 0xCBD0C4]
        let cloths: [UInt32] = [0x27324C, 0x4A4643, 0xEDE6D6, 0x5B6B56, 0x7A7F88]
        let seed = name.unicodeScalars.reduce(0) { $0 + Int($1.value) }
        let size = CGSize(width: 800, height: 1000)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let image = UIGraphicsImageRenderer(size: size, format: format).image { context in
            color(grounds[seed % grounds.count]).setFill()
            context.fill(CGRect(origin: .zero, size: size))
            color(cloths[seed % cloths.count]).setFill()
            let shape = UIBezierPath()
            let points: [(Double, Double)] = [
                (310, 230), (200, 280), (90, 450), (190, 520), (240, 450), (240, 800), (560, 800), (560, 450), (610, 520), (710, 450), (600, 280), (490, 230),
            ]
            for (index, point) in points.enumerated() {
                let spot = CGPoint(x: point.0, y: point.1)
                if index == 0 { shape.move(to: spot) } else { shape.addLine(to: spot) }
            }
            shape.addQuadCurve(to: CGPoint(x: 310, y: 230), controlPoint: CGPoint(x: 400, y: 320))
            shape.close()
            shape.fill()
        }
        return image.jpegData(compressionQuality: 0.8) ?? Data()
    }

    private static func color(_ hex: UInt32) -> UIColor {
        UIColor(red: CGFloat(hex >> 16 & 0xFF) / 255, green: CGFloat(hex >> 8 & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}
#endif

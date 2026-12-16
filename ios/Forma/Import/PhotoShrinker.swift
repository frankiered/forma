import Foundation
import ImageIO
import UniformTypeIdentifiers

/// Makes a photo small enough to send and leaves out everything but the picture: no place, no camera, no date.
enum PhotoShrinker {
    static let longestSide = 2048
    static let maxBytes = 4_000_000

    static func shrink(_ data: Data, longestSide: Int = PhotoShrinker.longestSide, maxBytes: Int = PhotoShrinker.maxBytes) -> Data? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        var side = longestSide
        while side >= 256 {
            guard let image = picture(source, side) else { return nil }
            for quality in [0.82, 0.65] {
                if let jpeg = encode(image, quality), jpeg.count <= maxBytes { return jpeg }
            }
            side /= 2
        }
        return nil
    }

    /// The picture turned the right way up, as plain pixels.
    private static func picture(_ source: CGImageSource, _ side: Int) -> CGImage? {
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: side,
        ]
        return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
    }

    /// Writes only the pixels. Nothing is copied over from the original file.
    private static func encode(_ image: CGImage, _ quality: Double) -> Data? {
        let data = NSMutableData()
        guard let target = CGImageDestinationCreateWithData(data as CFMutableData, UTType.jpeg.identifier as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(target, image, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
        return CGImageDestinationFinalize(target) ? data as Data : nil
    }
}

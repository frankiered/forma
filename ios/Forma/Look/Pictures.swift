import ImageIO
import SwiftUI
import UIKit

/// Loads and keeps pictures in memory only. Nothing is written to disk, and no sign-in is sent to a shop's picture server.
actor Pictures {
    private let session: URLSession
    private let memory = NSCache<NSString, UIImage>()

    init(session: URLSession) {
        self.session = session
        memory.countLimit = 120
    }

    func picture(at address: String, longestSide: CGFloat) async throws -> UIImage {
        let key = "\(Int(longestSide)) \(address)" as NSString
        if let known = memory.object(forKey: key) { return known }
        guard let url = URL(string: address), url.scheme == "https" || url.scheme == "http" else { throw URLError(.badURL) }
        let (data, response) = try await session.data(from: url)
        guard (response as? HTTPURLResponse)?.statusCode == 200, let image = Self.decode(data, longestSide: longestSide) else {
            throw URLError(.cannotDecodeContentData)
        }
        memory.setObject(image, forKey: key)
        return image
    }

    func wipe() { memory.removeAllObjects() }

    /// Decodes at the size that is needed, so a huge photograph does not fill the memory.
    private static func decode(_ data: Data, longestSide: CGFloat) -> UIImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: longestSide,
        ]
        return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary).map { UIImage(cgImage: $0) }
    }
}

/// A photograph filling a 4:5 frame on a card-paper mat.
struct Photograph: View {
    @Environment(AppModel.self) private var model
    let address: String?
    /// Every picture has a description.
    let description: String
    var longestSide: CGFloat = 1200
    @State private var image: UIImage?
    @State private var hasFailed = false

    var body: some View {
        Color.cardPaper
            .aspectRatio(4 / 5, contentMode: .fit)
            .overlay {
                if let image {
                    Image(uiImage: image).resizable().scaledToFill()
                } else if address == nil || hasFailed {
                    Text(address == nil ? "No picture" : "The picture did not load")
                        .font(.footnote)
                        .foregroundStyle(.softInk)
                        .multilineTextAlignment(.center)
                        .padding(8)
                }
            }
            .clipped()
            .contentShape(Rectangle())
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(image == nil ? "\(description), no picture shown" : description)
            .accessibilityAddTraits(.isImage)
            .task(id: address) { await load() }
    }

    private func load() async {
        guard let address else { return }
        hasFailed = false
        do {
            image = try await model.pictures.picture(at: address, longestSide: longestSide)
        } catch {
            hasFailed = !Task.isCancelled
        }
    }
}

import SwiftUI
import UIKit

/// The whole picture, uncropped, with pinch and double-tap to look closer.
struct PictureViewer: View {
    @Environment(\.dismiss) private var dismiss
    let addresses: [String]
    let description: String
    @State var shown: Int

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                if addresses.count > 1 { Text("\(shown + 1) of \(addresses.count)").font(.footnote).foregroundStyle(.softInk) }
                Spacer()
                Button("Close") { dismiss() }.buttonStyle(.quietButton).accessibilityIdentifier("viewer.close")
            }
            .padding(.horizontal, 20)
            TabView(selection: $shown) {
                ForEach(Array(addresses.enumerated()), id: \.offset) { index, address in
                    WholePicture(address: address, description: "\(description), picture \(index + 1)").tag(index)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
        }
        .background(Color.paper.ignoresSafeArea())
    }
}

private struct WholePicture: View {
    @Environment(AppModel.self) private var model
    let address: String
    let description: String
    @State private var image: UIImage?
    @State private var problem: String?

    var body: some View {
        Group {
            if let image {
                ZoomView(image: image, description: description)
            } else if let problem {
                Notice(problem, button: "Try again") { Task { await load() } }.padding(20)
            } else {
                Loading("Loading the picture")
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .task { await load() }
    }

    private func load() async {
        problem = nil
        do {
            image = try await model.pictures.picture(at: address, longestSide: 2400)
        } catch {
            if !Task.isCancelled { problem = "The picture did not load." }
        }
    }
}

private struct ZoomView: UIViewRepresentable {
    let image: UIImage
    let description: String

    func makeUIView(context: Context) -> ZoomingScrollView { ZoomingScrollView(image: image, description: description) }
    func updateUIView(_ view: ZoomingScrollView, context: Context) {}
}

private final class ZoomingScrollView: UIScrollView, UIScrollViewDelegate {
    private let picture = UIImageView()

    init(image: UIImage, description: String) {
        super.init(frame: .zero)
        picture.image = image
        picture.contentMode = .scaleAspectFit
        picture.isAccessibilityElement = true
        picture.accessibilityLabel = description
        picture.accessibilityTraits = .image
        addSubview(picture)
        delegate = self
        minimumZoomScale = 1
        maximumZoomScale = 5
        showsHorizontalScrollIndicator = false
        showsVerticalScrollIndicator = false
        let twice = UITapGestureRecognizer(target: self, action: #selector(toggleZoom(_:)))
        twice.numberOfTapsRequired = 2
        addGestureRecognizer(twice)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("not used") }

    override func layoutSubviews() {
        super.layoutSubviews()
        guard zoomScale == 1 else { return }
        picture.frame = bounds
        contentSize = bounds.size
    }

    func viewForZooming(in scrollView: UIScrollView) -> UIView? { picture }

    @objc private func toggleZoom(_ tap: UITapGestureRecognizer) {
        let isCalm = UIAccessibility.isReduceMotionEnabled
        if zoomScale > 1 {
            setZoomScale(1, animated: !isCalm)
        } else {
            let spot = tap.location(in: picture)
            zoom(to: CGRect(x: spot.x - bounds.width / 5, y: spot.y - bounds.height / 5, width: bounds.width / 2.5, height: bounds.height / 2.5), animated: !isCalm)
        }
    }
}

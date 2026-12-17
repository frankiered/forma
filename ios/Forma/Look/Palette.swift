import SwiftUI
import UIKit

/// The colors of `docs/DESIGN.md`. Each one has a single use.
extension Color {
    private init(hex: UInt32) {
        self.init(red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
    static let paper = Color(hex: 0xF7F2E8)
    static let cardPaper = Color(hex: 0xEFE7D8)
    static let ink = Color(hex: 0x1B2438)
    static let softInk = Color(hex: 0x565C6C)
    static let rule = Color(hex: 0xD8CDB9)
    /// Saved, and only saved.
    static let oxblood = Color(hex: 0x6E1F2B)
    /// Words that say a size works.
    static let olive = Color(hex: 0x47562F)
    /// Words that ask for care.
    static let ochre = Color(hex: 0x7D5210)
}

extension ShapeStyle where Self == Color {
    static var paper: Color { Color.paper }
    static var cardPaper: Color { Color.cardPaper }
    static var ink: Color { Color.ink }
    static var softInk: Color { Color.softInk }
    static var rule: Color { Color.rule }
    static var oxblood: Color { Color.oxblood }
    static var olive: Color { Color.olive }
    static var ochre: Color { Color.ochre }
}

extension Verdict {
    var color: Color {
        switch self {
        case .strong: .olive
        case .tryFirst, .skip: .ochre
        case .insufficient: .softInk
        }
    }
}

extension Verdict {
    /// Where the numbers were estimated, a likely fit is good news too.
    func color(_ likelihood: Double?) -> Color { self == .tryFirst && (likelihood ?? 0) >= 0.6 ? .olive : color }
}

extension Font {
    private static let hasBodoni = UIFont(name: "BodoniSvtyTwoITCTT-Book", size: 20) != nil

    /// Headlines only. It grows with the text size the person chose.
    static func bodoni(_ size: CGFloat, _ style: Font.TextStyle) -> Font {
        hasBodoni ? .custom("BodoniSvtyTwoITCTT-Book", size: size, relativeTo: style) : .system(style, design: .serif)
    }
}

/// One Bodoni line, set left. The only place the letter is used.
struct Headline: View {
    enum Size {
        case page, verdict, part
    }
    let text: String
    var size: Size = .page

    init(_ text: String, size: Size = .page) {
        self.text = text
        self.size = size
    }

    private var font: Font {
        switch size {
        case .page: .bodoni(38, .largeTitle)
        case .verdict: .bodoni(32, .title)
        case .part: .bodoni(25, .title2)
        }
    }

    var body: some View {
        Text(text)
            .font(font)
            .lineSpacing(-2)
            .foregroundStyle(.ink)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityAddTraits(.isHeader)
    }
}

/// Secondary text, never smaller than 13 points.
struct Quiet: View {
    let text: String
    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text)
            .font(.footnote)
            .foregroundStyle(.softInk)
            .fixedSize(horizontal: false, vertical: true)
    }
}

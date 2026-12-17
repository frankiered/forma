import SwiftUI

/// A single hairline between sections. Nothing is boxed.
struct Hairline: View {
    var body: some View {
        Rectangle().fill(Color.rule).frame(height: 1).accessibilityHidden(true)
    }
}

/// Every screen: paper, 20 points of margin, one column that scrolls.
struct Page<Content: View>: View {
    var spacing: CGFloat = 24
    @ViewBuilder var content: Content

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: spacing) { content }
                .padding(.horizontal, 20)
                .padding(.vertical, 16)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .scrollDismissesKeyboard(.interactively)
        .foregroundStyle(.ink)
        .background(Color.paper.ignoresSafeArea())
        // Paper behind the clock, so nothing scrolls through it.
        .safeAreaInset(edge: .top, spacing: 0) { Color.clear.frame(height: 0).background(Color.paper, ignoresSafeAreaEdges: .top) }
    }
}

/// A folded part of a page. It says in words whether it is open.
struct Fold<Content: View>: View {
    let title: String
    @State private var isOpen: Bool
    private let content: () -> Content

    init(_ title: String, isOpen: Bool = false, @ViewBuilder content: @escaping () -> Content) {
        self.title = title
        _isOpen = State(initialValue: isOpen)
        self.content = content
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Hairline()
            Button { isOpen.toggle() } label: {
                HStack(alignment: .firstTextBaseline) {
                    Text(title).font(.body.weight(.medium)).multilineTextAlignment(.leading)
                    Spacer(minLength: 12)
                    Text(isOpen ? "Hide" : "Show").font(.footnote).foregroundStyle(.softInk)
                }
                .padding(.vertical, 14)
                .frame(minHeight: 50)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(title)
            .accessibilityValue(isOpen ? "Open" : "Folded")
            .accessibilityIdentifier("fold.\(title)")
            if isOpen {
                VStack(alignment: .leading, spacing: 16) { content() }
                    .padding(.bottom, 20)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}

/// A name and a value on one line, or on two when the text is large.
struct Fact: View {
    let name: String
    let value: String
    var color: Color = .ink

    init(_ name: String, _ value: String, color: Color = .ink) {
        self.name = name
        self.value = value
        self.color = color
    }

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: 16) {
                Text(name).foregroundStyle(.softInk)
                Spacer(minLength: 16)
                Text(value).foregroundStyle(color).monospacedDigit()
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(name).foregroundStyle(.softInk)
                Text(value).foregroundStyle(color).monospacedDigit()
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .font(.subheadline)
        .accessibilityElement(children: .combine)
    }
}

/// A row that leads somewhere. The whole line is the target.
struct RowLabel: View {
    let title: String
    var detail: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.body).foregroundStyle(.ink)
            if let detail, !detail.isEmpty { Quiet(detail) }
        }
        .multilineTextAlignment(.leading)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, minHeight: 50, alignment: .leading)
        .contentShape(Rectangle())
    }
}

/// Two things side by side, or one above the other when the text is very large.
struct Beside<Content: View>: View {
    @Environment(\.dynamicTypeSize) private var textSize
    var spacing: CGFloat = 16
    @ViewBuilder var content: Content

    private var layout: AnyLayout {
        textSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: spacing)) : AnyLayout(HStackLayout(alignment: .top, spacing: spacing))
    }

    var body: some View { layout { content } }
}

/// Lays short things side by side and starts a new line when one is full.
struct Wrap: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        place(subviews, in: proposal.width ?? .infinity).size
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let placed = place(subviews, in: bounds.width)
        for (index, subview) in subviews.enumerated() {
            let spot = placed.spots[index]
            subview.place(at: CGPoint(x: bounds.minX + spot.minX, y: bounds.minY + spot.minY), proposal: ProposedViewSize(width: spot.width, height: spot.height))
        }
    }

    private func place(_ subviews: Subviews, in width: CGFloat) -> (size: CGSize, spots: [CGRect]) {
        var spots: [CGRect] = []
        var x: CGFloat = 0
        var y: CGFloat = 0
        var line: CGFloat = 0
        var widest: CGFloat = 0
        for subview in subviews {
            var size = subview.sizeThatFits(.unspecified)
            if size.width > width { size = subview.sizeThatFits(ProposedViewSize(width: width, height: nil)) }
            if x > 0, x + size.width > width {
                x = 0
                y += line + spacing
                line = 0
            }
            spots.append(CGRect(origin: CGPoint(x: x, y: y), size: size))
            x += size.width + spacing
            line = max(line, size.height)
            widest = max(widest, x - spacing)
        }
        return (CGSize(width: widest, height: y + line), spots)
    }
}

/// Two columns, or one when the text is very large.
struct Catalog<Item: Identifiable, Cell: View>: View {
    @Environment(\.dynamicTypeSize) private var textSize
    let items: [Item]
    @ViewBuilder var cell: (Item) -> Cell

    private var columns: [GridItem] {
        let one = GridItem(.flexible(), spacing: 14, alignment: .topLeading)
        return textSize.isAccessibilitySize ? [one] : [one, one]
    }

    var body: some View {
        LazyVGrid(columns: columns, alignment: .leading, spacing: 28) {
            ForEach(items) { cell($0) }
        }
    }
}

import SwiftUI

/// A ribbon in oxblood. It draws itself in when something is saved, which is the one movement in the app.
struct SavedMark: View {
    @Environment(\.accessibilityReduceMotion) private var isCalm
    let isSaved: Bool

    var body: some View {
        ZStack {
            Ribbon().stroke(isSaved ? Color.clear : Color.ink, lineWidth: 1.5)
            Ribbon().fill(Color.oxblood).opacity(isSaved ? 1 : 0)
            Ribbon().trim(from: 0, to: isSaved ? 1 : 0).stroke(Color.oxblood, style: StrokeStyle(lineWidth: 2, lineJoin: .miter))
        }
        .frame(width: 14, height: 20)
        .animation(isCalm ? nil : .easeInOut(duration: 0.6), value: isSaved)
        .accessibilityHidden(true)
    }
}

private struct Ribbon: Shape {
    func path(in rect: CGRect) -> Path {
        Path { path in
            path.move(to: CGPoint(x: rect.minX, y: rect.minY))
            path.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
            path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY))
            path.addLine(to: CGPoint(x: rect.midX, y: rect.maxY - rect.height * 0.28))
            path.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
            path.closeSubpath()
        }
    }
}

import SwiftUI

/// The one main action of a screen.
struct InkButton: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.medium))
            .multilineTextAlignment(.center)
            .foregroundStyle(.paper)
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity, minHeight: 50)
            .background(isEnabled ? Color.ink : Color.softInk)
            .clipShape(RoundedRectangle(cornerRadius: 2))
            .opacity(configuration.isPressed ? 0.8 : 1)
            .contentShape(Rectangle())
    }
}

/// A second action beside the main one.
struct LineButton: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body)
            .multilineTextAlignment(.center)
            .foregroundStyle(isEnabled ? Color.ink : Color.softInk)
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity, minHeight: 50)
            .overlay(RoundedRectangle(cornerRadius: 2).stroke(isEnabled ? Color.ink : Color.rule, lineWidth: 1))
            .opacity(configuration.isPressed ? 0.6 : 1)
            .contentShape(Rectangle())
    }
}

/// Words that do something, underlined, with a full-size touch target.
struct QuietButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body)
            .underline()
            .multilineTextAlignment(.leading)
            .foregroundStyle(.ink)
            .frame(minWidth: 44, minHeight: 44, alignment: .leading)
            .opacity(configuration.isPressed ? 0.6 : 1)
            .contentShape(Rectangle())
    }
}

extension ButtonStyle where Self == InkButton {
    static var inkButton: InkButton { InkButton() }
}
extension ButtonStyle where Self == LineButton {
    static var lineButton: LineButton { LineButton() }
}
extension ButtonStyle where Self == QuietButton {
    static var quietButton: QuietButton { QuietButton() }
}

/// A choice among a few words, such as sizes. The chosen one is filled, and VoiceOver says it is selected.
struct ChoiceButton: View {
    let text: String
    var note: String?
    let isChosen: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 2) {
                Text(text).font(.body)
                if let note { Text(note).font(.footnote) }
            }
            .foregroundStyle(isChosen ? Color.paper : Color.ink)
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .frame(minWidth: 48, minHeight: 48)
            .background(isChosen ? Color.ink : Color.paper)
            .overlay(RoundedRectangle(cornerRadius: 2).stroke(Color.ink, lineWidth: 1))
            .clipShape(RoundedRectangle(cornerRadius: 2))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isChosen ? [.isSelected] : [])
    }
}

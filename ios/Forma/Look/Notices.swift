import SwiftUI

/// Loading, empty, refused, offline, retry: every state says what happened and what to do next.
struct Notice: View {
    let text: String
    var detail: String?
    var button: String?
    var action: () -> Void = {}

    init(_ text: String, detail: String? = nil, button: String? = nil, action: @escaping () -> Void = {}) {
        self.text = text
        self.detail = detail
        self.button = button
        self.action = action
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(text).font(.body).fixedSize(horizontal: false, vertical: true)
            if let detail { Quiet(detail) }
            if let button { Button(button, action: action).buttonStyle(.quietButton) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct Loading: View {
    let text: String
    init(_ text: String) { self.text = text }

    var body: some View {
        HStack(spacing: 12) {
            ProgressView().tint(.ink)
            Text(text).font(.subheadline).foregroundStyle(.softInk)
        }
        .accessibilityElement(children: .combine)
        .frame(minHeight: 44)
    }
}

/// A problem in words that ask for care.
struct Problem: View {
    let text: String?
    init(_ text: String?) { self.text = text }

    var body: some View {
        if let text {
            Text(text)
                .font(.subheadline)
                .foregroundStyle(.ochre)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityIdentifier("problem")
        }
    }
}

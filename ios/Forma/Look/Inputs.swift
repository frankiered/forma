import SwiftUI

/// A label above its field. Every field has one.
struct Labeled<Field: View>: View {
    let label: String
    var help: String?
    @ViewBuilder var field: Field

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.subheadline).foregroundStyle(.ink).accessibilityHidden(true)
            field
            if let help { Quiet(help) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

extension View {
    /// The look of every text field.
    func fieldLook() -> some View {
        self
            .font(.body)
            .foregroundStyle(.ink)
            .padding(.horizontal, 12)
            .padding(.vertical, 11)
            .frame(minHeight: 48)
            .background(Color.cardPaper)
            .clipShape(RoundedRectangle(cornerRadius: 2))
    }
}

struct TextLine: View {
    let label: String
    @Binding var text: String
    var hint = ""
    var help: String?
    var keyboard: UIKeyboardType = .default
    var lines: ClosedRange<Int> = 1...1

    init(_ label: String, text: Binding<String>, hint: String = "", help: String? = nil, keyboard: UIKeyboardType = .default, lines: ClosedRange<Int> = 1...1) {
        self.label = label
        _text = text
        self.hint = hint
        self.help = help
        self.keyboard = keyboard
        self.lines = lines
    }

    var body: some View {
        Labeled(label: label, help: help) {
            TextField(label, text: $text, prompt: Text(hint).foregroundStyle(.softInk), axis: lines.upperBound > 1 ? .vertical : .horizontal)
                .lineLimit(lines)
                .keyboardType(keyboard)
                .fieldLook()
                .accessibilityLabel(label)
                .accessibilityIdentifier("field.\(label)")
        }
    }
}

/// One choice from a list of words.
struct Choice<Value: Hashable>: View {
    let label: String
    @Binding var value: Value
    let options: [(value: Value, words: String)]
    var help: String?

    var body: some View {
        Labeled(label: label, help: help) {
            Menu {
                Picker(label, selection: $value) {
                    ForEach(options, id: \.value) { Text($0.words).tag($0.value) }
                }
            } label: {
                HStack {
                    Text(current).multilineTextAlignment(.leading)
                    Spacer(minLength: 8)
                    Text("Change").font(.footnote).foregroundStyle(.softInk)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .fieldLook()
                .contentShape(Rectangle())
            }
            .accessibilityLabel(label)
            .accessibilityValue(current)
        }
    }

    private var current: String { options.first { $0.value == value }?.words ?? "Not chosen" }
}

/// Every word of one kind, ready for a `Choice`.
func options<Word: OpenWord>(_ words: KeyPath<Word, String>) -> [(value: Word, words: String)] {
    Word.allCases.map { (value: $0, words: $0[keyPath: words]) }
}

struct Switch: View {
    let label: String
    @Binding var isOn: Bool
    var help: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Toggle(label, isOn: $isOn).tint(.ink).frame(minHeight: 44)
            if let help { Quiet(help) }
        }
    }
}

/// A day, with the choice of leaving it out.
struct DayField: View {
    let label: String
    @Binding var day: Date

    var body: some View {
        DatePicker(label, selection: $day, in: ...Date.now, displayedComponents: .date)
            .frame(minHeight: 48)
            .tint(.ink)
    }
}

/// How each part felt, from far too tight to far too loose. Not rated means you did not notice.
struct RatingFields: View {
    @Binding var ratings: [String: Int]

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            ForEach(Region.all, id: \.key) { region in
                Choice(label: region.label, value: binding(region.key), options: options(region.key))
            }
        }
    }

    private func options(_ region: String) -> [(value: Int?, words: String)] {
        var list: [(value: Int?, words: String)] = [(value: nil, words: "Not rated")]
        for rating in -3...3 { list.append((value: rating, words: Region.feel(region, rating))) }
        return list
    }
    private func binding(_ region: String) -> Binding<Int?> {
        Binding { ratings[region] } set: { ratings[region] = $0 }
    }
}

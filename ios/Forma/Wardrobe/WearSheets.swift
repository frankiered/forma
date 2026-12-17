import SwiftUI

/// What a wear and an outcome have in common: how it felt, how it moved, and a mark out of ten.
struct FeltFields: View {
    @Binding var felt: Felt

    var body: some View {
        RatingFields(ratings: $felt.ratings)
        TextLine("Overall, out of 10", text: $felt.overall, hint: "Leave empty if you are not sure", keyboard: .decimalPad)
        Choice(label: "Did it ride up?", value: $felt.rideUp, options: rideUps)
        TextLine("How it moved", text: $felt.movement, hint: "Reaching, sitting, driving", lines: 2...6)
        TextLine("Notes", text: $felt.notes, lines: 2...6)
    }

    private var rideUps: [(value: Int?, words: String)] {
        var list: [(value: Int?, words: String)] = [(value: nil, words: "Not noticed")]
        for (index, words) in Region.rideUp.enumerated() { list.append((value: index, words: words)) }
        return list
    }
}

struct Felt {
    var ratings: [String: Int] = [:]
    var overall = ""
    var rideUp: Int?
    var movement = ""
    var notes = ""

    /// Unknown is sent as null, never as zero.
    func fields() throws -> [String: JSONValue] {
        var mark: Double?
        let typed = overall.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")
        if !typed.isEmpty {
            guard let number = Double(typed), (0...10).contains(number) else { throw APIError(code: .invalid, message: "The overall mark goes from 0 to 10.") }
            mark = number
        }
        return [
            "ratings": .ratings(ratings), "overall": .optional(mark), "rideUp": .optional(rideUp.map { Double($0) }), "movement": .string(movement), "notes": .string(notes),
        ]
    }
}

struct WearSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var runner = Runner()
    @State private var day = Date.now
    @State private var felt = Felt()
    let garment: Garment
    let done: (Garment) -> Void

    var body: some View {
        SheetPage(title: "Log a wear", button: "Save the wear", runner: runner, finish: save) {
            DayField(label: "Worn on", day: $day)
            FeltFields(felt: $felt)
        }
    }

    private func save() {
        Task {
            let isSaved = await runner.run {
                var fields = try felt.fields()
                fields["wornOn"] = .string(Day.text(day))
                done(try await model.client.send(API.addWear(to: garment.id, .object(fields))))
            }
            if isSaved { dismiss() }
        }
    }
}

struct WashSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var runner = Runner()
    @State private var day = Date.now
    @State private var method = ""
    @State private var notes = ""
    let garment: Garment
    let done: (Garment) -> Void

    var body: some View {
        SheetPage(title: "Log a wash", button: "Save the wash", runner: runner, finish: save) {
            DayField(label: "Washed on", day: $day)
            TextLine("How", text: $method, hint: "Cold, hung to dry")
            TextLine("Notes", text: $notes, hint: "Did it change size?", lines: 2...6)
        }
    }

    private func save() {
        Task {
            let isSaved = await runner.run {
                let fields: JSONValue = ["washedOn": .string(Day.text(day)), "method": .string(method), "notes": .string(notes)]
                done(try await model.client.send(API.addWash(to: garment.id, fields)))
            }
            if isSaved { dismiss() }
        }
    }
}

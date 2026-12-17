import SwiftUI
import UIKit

/// Every size in one table. The number, and in words where it lies against your range.
struct SizesTable: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dynamicTypeSize) private var textSize
    let product: Product

    private var sizes: [SizeAnalysis] { product.analysis.sizes }
    private var rows: [FieldView] { sizes.first?.fields ?? [] }

    var body: some View {
        if textSize.isAccessibilitySize { stacked } else { table }
    }

    private var table: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            Grid(alignment: .topLeading, horizontalSpacing: 22, verticalSpacing: 12) {
                GridRow {
                    Text("").accessibilityHidden(true)
                    ForEach(sizes) { size in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(size.size).font(.body.weight(.medium))
                            Text(size.verdictText).font(.footnote).foregroundStyle(size.verdict.color(size.likelihood))
                        }
                    }
                }
                ForEach(rows) { row in
                    GridRow {
                        Text(row.label).font(.subheadline).foregroundStyle(.softInk)
                        ForEach(sizes) { size in cell(size, row.field) }
                    }
                }
                GridRow {
                    Text("Score").font(.footnote).foregroundStyle(.softInk)
                    ForEach(sizes) { Text($0.scoreWords).font(.footnote).foregroundStyle(.softInk).monospacedDigit() }
                }
            }
            .padding(.vertical, 4)
        }
    }

    private var stacked: some View {
        ForEach(sizes) { size in
            VStack(alignment: .leading, spacing: 8) {
                Text("\(size.size), \(size.verdictText)").font(.body.weight(.medium)).foregroundStyle(size.verdict.color(size.likelihood))
                ForEach(size.fields) { Fact($0.label, [length($0), $0.placeWords ?? ""].filter { !$0.isEmpty }.joined(separator: ", ")) }
            }
        }
    }

    private func cell(_ size: SizeAnalysis, _ field: String) -> some View {
        let view = size.fields.first { $0.field == field }
        let spoken = "\(size.size), \(view?.label ?? field): \(view.map(length) ?? Measure.length(nil, model.unit)). \(view?.placeWords ?? "")"
        return VStack(alignment: .leading, spacing: 2) {
            Text(view.flatMap { f in f.shownCm.map { (f.cm == nil ? "about " : "") + Measure.number($0, model.unit) } } ?? "–").font(.subheadline).monospacedDigit()
            if let view, let words = view.placeWords, view.position != .unknown {
                Text(words).font(.footnote).foregroundStyle(view.position == .within ? Color.olive : Color.ochre)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    private func length(_ field: FieldView) -> String { field.lengthWords(model.unit) }
}

extension FieldView {
    /// An estimate is never shown like a measurement.
    func lengthWords(_ unit: LengthUnit) -> String { (cm == nil && estimate != nil ? "About " : "") + Measure.length(shownCm, unit) }
}

extension SizeAnalysis {
    var scoreWords: String {
        if let score { return "\(Int(score.rounded())) of 100" }
        if let scoreRange, scoreRange.count == 2 { return "\(Int(scoreRange[0].rounded())) to \(Int(scoreRange[1].rounded()))" }
        return "Withheld"
    }
}

/// The chosen size beside your range and the tee you own.
struct MeasurementTable: View {
    @Environment(AppModel.self) private var model
    let page: ProductModel
    let product: Product

    var body: some View {
        if let size = page.current, !size.fields.isEmpty {
            Quiet(heading(size))
            ForEach(size.fields) { field in
                VStack(alignment: .leading, spacing: 4) {
                    Fact(field.label, field.lengthWords(model.unit))
                    if let words = field.placeWords, field.position != .unknown {
                        Text(words).font(.footnote).foregroundStyle(field.position == .within ? Color.olive : Color.ochre)
                    }
                    ForEach(field.bands, id: \.self) { band in
                        Quiet("Your range\(field.bands.count > 1 ? ", \(band.fabric.words.lowercased())" : ""): \(Measure.range(band.min, band.max, model.unit))")
                    }
                    if field.bands.isEmpty, let aim = field.aim { Quiet("Should fit: \(Measure.range(aim.min, aim.max, model.unit))") }
                    if field.cm == nil, let why = field.estimate?.why, !why.isEmpty { Quiet("Estimated from \(why)") }
                    if let owned = field.ownedCm { Quiet(comparison(field, owned)) }
                }
                .accessibilityElement(children: .combine)
            }
            if !size.missing.isEmpty { Quiet("Not published: \(size.missing.joined(separator: ", ")).") }
        } else if product.measurements.isEmpty {
            Text("The shop publishes no measurements for this product. Paste a size chart, or ask the shop.")
        } else {
            ForEach(product.measurements) { Fact("\($0.size), \($0.label)", Measure.length($0.cm, model.unit)) }
        }
    }

    private func heading(_ size: SizeAnalysis) -> String {
        guard let owned = product.analysis.owned else { return "Size \(size.size)" }
        return "Size \(size.size), beside your \(owned.label)"
    }
    private func comparison(_ field: FieldView, _ owned: Double) -> String {
        let yours = "Yours: \(Measure.length(owned, model.unit))"
        guard field.comparable, let difference = field.differenceCm else { return "\(yours). Taken between different points, so no difference is given." }
        return "\(yours), \(Measure.difference(difference, model.unit)) here"
    }
}

/// Risks, shape, alterations and how sure the advice is.
struct MovementPart: View {
    let size: SizeAnalysis
    let analysis: Analysis

    var body: some View {
        ForEach(size.risks, id: \.self) { risk in
            Text(risk.text).foregroundStyle(risk.severity == .note ? Color.ink : Color.ochre).fixedSize(horizontal: false, vertical: true)
        }
        ForEach(size.reasons + size.shape, id: \.self) { Text($0).fixedSize(horizontal: false, vertical: true) }
        if !size.alterations.isEmpty {
            Text("A tailor could").font(.body.weight(.medium))
            ForEach(size.alterations, id: \.self) { Text($0).fixedSize(horizontal: false, vertical: true) }
        }
        Fact("Confidence", size.confidence.level.words)
        ForEach(size.confidence.reasons, id: \.self) { Quiet($0) }
        Fact("Evidence", size.evidence.level.words)
        ForEach(size.evidence.reasons, id: \.self) { Quiet($0) }
        Fact("Score", size.scoreWords)
        ForEach(analysis.notes, id: \.self) { Quiet($0) }
    }
}

/// Each fact with the words it was read from, what was left out, and the numbers that disagree.
struct SourcesPart: View {
    let product: Product

    var body: some View {
        if product.evidence.isEmpty { Text("Nothing was read from a page. The facts here were typed in.") }
        ForEach(product.evidence, id: \.self) { fact in
            VStack(alignment: .leading, spacing: 3) {
                Fact(Words.spoken(fact.field), fact.value)
                if !fact.excerpt.isEmpty { Quiet("\u{201C}\(fact.excerpt)\u{201D}") }
                Quiet("\(fact.editedByYou ? "Corrected by you" : fact.reliability.words), \(Words.host(fact.sourceUrl)), \(Moment.day(fact.fetchedAt))")
            }
        }
        if !product.leftOut.isEmpty {
            Text("Left out").font(.body.weight(.medium))
            ForEach(product.leftOut, id: \.self) { Quiet("\($0.what): \($0.why)") }
        }
        ForEach(product.importNotes, id: \.self) { Quiet($0) }
    }
}

/// A question worth sending to the shop, with no measurement of yours in it.
struct QuestionPart: View {
    let text: String
    @State private var isCopied = false

    var body: some View {
        if text.isEmpty {
            Text("There is nothing left to ask. The shop publishes what matters.")
        } else {
            Text(text).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
            Button(isCopied ? "Copied" : "Copy the question") {
                UIPasteboard.general.string = text
                isCopied = true
            }
            .buttonStyle(.lineButton)
            ShareLink("Send it", item: text).buttonStyle(.quietButton).labelStyle(.titleOnly)
        }
    }
}

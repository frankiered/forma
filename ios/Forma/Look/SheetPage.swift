import SwiftUI

/// A form over the page: a title, the fields, and one button that finishes it.
struct SheetPage<Content: View>: View {
    @Environment(\.dismiss) private var dismiss
    let title: String
    let button: String
    let runner: Runner
    var canFinish = true
    let finish: () -> Void
    @ViewBuilder var content: Content

    var body: some View {
        NavigationStack {
            Page {
                Headline(title, size: .part)
                content
                Problem(runner.problem)
                Button(runner.isBusy ? "One moment" : button, action: finish)
                    .buttonStyle(.inkButton)
                    .disabled(runner.isBusy || !canFinish)
                    .accessibilityIdentifier("sheet.finish")
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            }
            .navigationBarTitleDisplayMode(.inline)
        }
        .offersBothVersions(runner)
    }
}

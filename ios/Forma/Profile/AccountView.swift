import SwiftUI

/// Deleting the account asks for the words, because it cannot be undone.
struct AccountView: View {
    @Environment(AppModel.self) private var model
    @State private var runner = Runner()
    @State private var typed = ""

    private let words = "delete everything"

    var body: some View {
        Page {
            Headline("Delete account")
            Text("This removes every record, photo and session, here and on the service. It cannot be undone. Export first if you want to keep a copy.")
            Button("Export first") { model.open(.export) }.buttonStyle(.quietButton)
            TextLine("Type \"\(words)\"", text: $typed)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            Button(runner.isBusy ? "Deleting" : "Delete my account") {
                Task { await runner.run { try await model.deleteAccount() } }
            }
            .buttonStyle(.inkButton)
            .disabled(runner.isBusy || typed.trimmingCharacters(in: .whitespaces).lowercased() != words)
            Problem(runner.problem)
        }
    }
}

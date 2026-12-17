import SwiftUI

struct ProfileView: View {
    @Environment(AppModel.self) private var model
    @State private var runner = Runner()
    @State private var isAsking = false

    private let pages: [(route: Route, title: String, detail: String)] = [
        (.bodies, "Body", "Dated measurements. The newest one is in use."),
        (.preferences, "Preferences", "Units, price cap, brands and style."),
        (.fit, "Trial ranges", "What counts as your size, and suggested changes."),
        (.outcomes, "Outcomes", "Ordered, kept, returned, and how it felt."),
        (.stores, "Stores", "What each store allows."),
        (.assistants, "Claude and ChatGPT", "Write a request to paste into a chat."),
        (.export, "Export", "Everything, as one file."),
        (.account, "Delete account", "Removes every record, photo and session."),
    ]

    var body: some View {
        Page {
            Headline("Profile")
            // Smaller rather than broken over two lines with a hyphen that is not part of the address.
            if let me = model.me { Quiet(me.email).lineLimit(1).minimumScaleFactor(0.5) }
            VStack(alignment: .leading, spacing: 0) {
                ForEach(pages, id: \.route) { page in
                    Hairline()
                    Button { model.open(page.route) } label: { RowLabel(title: page.title, detail: page.detail) }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("profile.\(page.title)")
                }
                Hairline()
            }
            Button("Sign out") { isAsking = true }.buttonStyle(.lineButton).accessibilityIdentifier("profile.signout")
            Problem(runner.problem)
        }
        .confirmationDialog("Sign out?", isPresented: $isAsking, titleVisibility: .visible) {
            Button("Sign out on this phone") { signOut(everywhere: false) }
            Button("Sign out everywhere", role: .destructive) { signOut(everywhere: true) }
        } message: {
            Text(question)
        }
    }

    private var question: String {
        let waiting = model.saved.outbox.edits.count
        let copies = "Every private copy on this phone is removed."
        return waiting == 0 ? copies : "\(copies) \(Words.count(waiting, "change has", "changes have")) not been sent yet and would be lost."
    }

    private func signOut(everywhere: Bool) {
        Task { await runner.run { try await model.signOut(everywhere: everywhere) } }
    }
}

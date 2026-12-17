import SwiftUI

/// One field for a link or for words, then what is being read, the results, and the saved pictures.
struct SearchView: View {
    @Environment(AppModel.self) private var model
    @State private var runner = Runner()
    @State private var store: StoreAddress?
    @FocusState private var isFieldFocused: Bool
    private static let button = "look"

    var body: some View {
        @Bindable var search = model.search
        ScrollViewReader { page in
            Page {
                Headline("Paste a link, or say what you want.")
                field(text: $search.text)
                if let waiting = model.inbox.waiting {
                    Notice("A shared link is waiting.", detail: Words.host(waiting.page.url))
                }
                if !model.connection.isOnline {
                    Notice("You are offline.", detail: "Saved pieces can still be opened. Searching and reading links need a connection.")
                }
                JobsView(browse: { store = StoreAddress(url: $0) })
                if search.state != nil || search.isRunning || search.problem != nil {
                    SearchResults(browse: { store = StoreAddress(url: $0) })
                } else {
                    SavedRail()
                    past
                }
            }
            .onChange(of: search.text) {
                // With large text the keyboard covers the end of the field and its button, so the page follows the typing.
                guard isFieldFocused else { return }
                Task { page.scrollTo(Self.button, anchor: .bottom) }
            }
        }
        .fullScreenCover(item: $store) { BrowserView(start: $0.url) }
    }

    private func field(text: Binding<String>) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            TextField("Link or words", text: text, prompt: Text("Navy tee with a straight hem").foregroundStyle(.softInk), axis: .vertical)
                .lineLimit(1...5)
                .focused($isFieldFocused)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.search)
                .fieldLook()
                .accessibilityLabel("Link or words")
                .accessibilityIdentifier("search.field")
                .onChange(of: text.wrappedValue) { _, typed in
                    // A vertical field adds a line break where the search key was pressed.
                    guard typed.contains("\n") else { return }
                    text.wrappedValue = typed.replacingOccurrences(of: "\n", with: " ").trimmingCharacters(in: .whitespaces)
                    look()
                }
            Button(runner.isBusy ? "One moment" : "Look") { look() }
                .buttonStyle(.inkButton)
                .disabled(runner.isBusy || text.wrappedValue.trimmingCharacters(in: .whitespacesAndNewlines).count < 2)
                .accessibilityIdentifier("search.look")
                .id(Self.button)
            Wrap(spacing: 20) {
                PastePage { page in take(page) }
                if !text.wrappedValue.isEmpty {
                    Button("Clear") { model.search.clear() }.buttonStyle(.quietButton)
                }
            }
            Problem(runner.problem)
        }
    }

    /// A link is read. Anything else is searched for.
    private func look() {
        isFieldFocused = false
        let words = model.search.text
        Task {
            if let link = LinkFinder.link(in: words) {
                let isSent = await runner.run { try await model.read(link, via: "paste") }
                if isSent { model.search.clear() }
            } else {
                runner.problem = nil
                await model.search.run()
            }
        }
    }

    private func take(_ page: SharedPage) {
        if page.html == nil {
            model.search.text = page.url
            look()
        } else {
            model.inbox.put(Inbox.Waiting(page: page))
        }
    }

    @ViewBuilder private var past: some View {
        if !model.search.past.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                Headline("Earlier searches", size: .part)
                ForEach(model.search.past.prefix(6)) { search in
                    Button(search.text) {
                        model.search.text = search.text
                        look()
                    }
                    .buttonStyle(.quietButton)
                }
                Button("Forget these searches") { Task { await model.search.forgetPast() } }
                    .buttonStyle(.lineButton)
                    .padding(.top, 8)
            }
        }
    }
}

struct StoreAddress: Identifiable {
    let url: URL
    var id: String { url.absoluteString }
}

/// The saved pieces as large pictures, one beside the next.
private struct SavedRail: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Headline("Saved", size: .part)
            if model.saved.items.isEmpty {
                Quiet("Nothing is saved yet. Open a tee and tap Save.")
            } else {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(alignment: .top, spacing: 14) {
                        ForEach(model.saved.items.prefix(12)) { item in
                            Button { model.open(.product(item.product.id)) } label: {
                                VStack(alignment: .leading, spacing: 8) {
                                    Photograph(address: item.product.imageUrl, description: item.product.title)
                                    Text(item.product.title).font(.subheadline).lineLimit(2).multilineTextAlignment(.leading)
                                }
                                .frame(width: 230)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .scrollClipDisabled()
            }
        }
    }
}

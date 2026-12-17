import SwiftUI
import UIKit

/// Writes a request to paste into Claude or ChatGPT, and reads the answer that is pasted back. Nothing is connected.
struct AssistantsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL
    @State private var runner = Runner()
    @State private var assistants: [Assistant] = []
    @State private var provider = ""
    @State private var picked: Set<String> = []
    @State private var question = ""
    @State private var request: ChatRequest?
    @State private var answer = ""
    @State private var preview: ChatAnswer?
    @State private var chosen: Set<String> = []
    @State private var added: Int?

    private var pieces: [ProductSummary] {
        var seen = Set<String>()
        return model.saved.items.map(\.product).filter { seen.insert($0.id).inserted }
    }

    var body: some View {
        Page {
            Headline("Claude and ChatGPT")
            Quiet("\(AppInfo.name) writes a request. You paste it into the chat, and paste the answer back here. Your measurements, photos and account are left out.")
            if assistants.isEmpty, runner.problem == nil { Loading("One moment") }
            if !assistants.isEmpty { ask }
            if let request { paste(request) }
            if let preview { results(preview) }
            Problem(runner.problem)
        }
        .task { await load() }
    }

    @ViewBuilder private var ask: some View {
        Choice(label: "Which chat?", value: $provider, options: assistants.map { (value: $0.id, words: $0.name) })
        VStack(alignment: .leading, spacing: 10) {
            Text("About which pieces? Up to six.").font(.subheadline)
            if pieces.isEmpty { Quiet("Save a piece first.") }
            Wrap {
                ForEach(pieces) { piece in
                    ChoiceButton(text: piece.title, isChosen: picked.contains(piece.id)) { toggle(piece.id) }
                }
            }
        }
        TextLine("What do you want to know?", text: $question, hint: "Does the cotton one shrink?", lines: 2...6)
        Button("Write the request") { write() }.buttonStyle(.inkButton).disabled(runner.isBusy || picked.isEmpty).accessibilityIdentifier("ai.write")
        if let now = assistants.first(where: { $0.id == provider }), !now.automatic.available { Quiet(now.automatic.reason) }
    }

    @ViewBuilder private func paste(_ request: ChatRequest) -> some View {
        Fold("Read the request") { Text(request.prompt).font(.footnote).textSelection(.enabled) }
        ForEach(request.leftOut, id: \.self) { Quiet("Left out: \($0)") }
        Button(label(of: request)) {
            UIPasteboard.general.setItems([["public.utf8-plain-text": request.prompt]], options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(600)])
            if let url = URL(string: request.openUrl), let link = LinkFinder.webAddress(url) { openURL(link) }
        }
        .buttonStyle(.inkButton)
        .accessibilityIdentifier("ai.open")
        Quiet("The request is copied first. It stays on the clipboard for ten minutes.")
        TextLine("Paste the answer here", text: $answer, lines: 4...12)
        Button("Check the answer") { check(request) }.buttonStyle(.lineButton).disabled(runner.isBusy || answer.isEmpty)
    }

    @ViewBuilder private func results(_ preview: ChatAnswer) -> some View {
        Headline("What the answer says", size: .part)
        if !preview.note.isEmpty { Text(preview.note).fixedSize(horizontal: false, vertical: true) }
        ForEach(preview.items) { item in
            VStack(alignment: .leading, spacing: 4) {
                if item.status == "rejected" {
                    Fact(item.label, item.value)
                } else {
                    Switch(label: "\(item.label): \(item.value)", isOn: choice(item.key))
                }
                Quiet([item.why, item.quote, Words.host(item.sourceUrl)].filter { !$0.isEmpty }.joined(separator: " "))
            }
        }
        ForEach(preview.suggestions, id: \.self) { idea in
            VStack(alignment: .leading, spacing: 4) {
                Text(idea.title).font(.body.weight(.medium))
                Quiet(idea.why)
                Button("Read this link") { read(idea.url) }.buttonStyle(.quietButton)
            }
        }
        if preview.items.contains(where: { $0.status != "rejected" }) {
            Button("Add what is ticked, as unverified") { accept(preview) }.buttonStyle(.inkButton).disabled(runner.isBusy || chosen.isEmpty)
        }
        if let added { Text("\(Words.count(added, "fact was", "facts were")) added, marked as unverified.").foregroundStyle(.olive) }
    }

    private func label(of request: ChatRequest) -> String {
        assistants.first { $0.id == request.provider }?.manual.label ?? "Open chat and paste"
    }
    private func choice(_ key: String) -> Binding<Bool> {
        Binding { chosen.contains(key) } set: { isOn in
            if isOn { chosen.insert(key) } else { chosen.remove(key) }
        }
    }
    private func toggle(_ id: String) {
        if picked.contains(id) { picked.remove(id) } else if picked.count < 6 { picked.insert(id) }
    }

    private func load() async {
        await runner.run {
            assistants = try await model.client.send(API.assistants()).items
            if provider.isEmpty { provider = assistants.first?.id ?? "" }
        }
    }
    private func write() {
        Task {
            await runner.run {
                request = try await model.client.send(API.ask(provider, about: picked.sorted(), question: question))
                preview = nil
                answer = ""
                added = nil
            }
        }
    }
    private func check(_ request: ChatRequest) {
        Task {
            await runner.run {
                let found = try await model.client.send(API.check(answer: answer, to: request.id))
                preview = found
                chosen = Set(found.items.filter { $0.status == "can_add" }.map(\.key))
                added = nil
            }
        }
    }
    private func accept(_ preview: ChatAnswer) {
        Task { await runner.run { added = try await model.client.send(API.accept(chosen.sorted(), from: preview.handoffId)).added } }
    }
    private func read(_ address: String) {
        guard let link = LinkFinder.link(in: address) else { return }
        Task {
            let isSent = await runner.run { try await model.read(link, via: "ai") }
            if isSent { model.tab = .search }
        }
    }
}

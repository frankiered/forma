import SwiftUI

/// The one file with everything. It lies in a protected place, only as long as the screen is open.
enum ExportFile {
    private static let folder = URL.temporaryDirectory.appending(path: "Export", directoryHint: .isDirectory)

    static func write(_ data: Data) throws -> URL {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appending(path: "\(AppInfo.name.lowercased())-\(Day.today).json", directoryHint: .notDirectory)
        try data.write(to: file, options: [.atomic, .completeFileProtection])
        return file
    }
    static func remove() { try? FileManager.default.removeItem(at: folder) }
}

struct ExportView: View {
    @Environment(AppModel.self) private var model
    @State private var runner = Runner()
    @State private var file: URL?
    @State private var size = 0

    var body: some View {
        Page {
            Headline("Export")
            Text("One file with your measurements, wardrobe, products, saved pieces, outcomes and settings. It is private, so keep it somewhere safe.")
            if let file {
                Quiet("Ready, \(size.formatted(.byteCount(style: .file))).")
                ShareLink(item: file) { Text("Save or send the file") }.buttonStyle(.inkButton).accessibilityIdentifier("export.share")
            } else {
                Button(runner.isBusy ? "Preparing the file" : "Prepare the file") { prepare() }
                    .buttonStyle(.inkButton)
                    .disabled(runner.isBusy)
                    .accessibilityIdentifier("export.prepare")
            }
            Problem(runner.problem)
        }
        .onDisappear {
            ExportFile.remove()
            file = nil
        }
    }

    private func prepare() {
        Task {
            await runner.run {
                let data = try await model.client.data(for: API.export())
                size = data.count
                file = try ExportFile.write(data)
            }
        }
    }
}

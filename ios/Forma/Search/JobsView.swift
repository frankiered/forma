import SwiftUI

/// Pages being read, and the ones that need something from the person.
struct JobsView: View {
    @Environment(AppModel.self) private var model
    let browse: (URL) -> Void

    var body: some View {
        let jobs = model.jobs.jobs.filter { $0.kind == "import" }
        if !jobs.isEmpty {
            VStack(alignment: .leading, spacing: 16) {
                ForEach(jobs) { JobRow(job: $0, browse: browse) }
                if !model.jobs.active.isEmpty { Problem(model.jobs.problem) }
            }
        }
    }
}

private struct JobRow: View {
    @Environment(AppModel.self) private var model
    @State private var runner = Runner()
    let job: Job
    let browse: (URL) -> Void

    private var place: String { job.store?.name ?? Words.host(job.url) }
    private var address: URL? { job.url.flatMap { URL(string: $0) } }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Hairline()
            if job.isActive {
                Loading(job.message.isEmpty ? "Reading the page at \(place)" : job.message)
            } else {
                Text(job.message).fixedSize(horizontal: false, vertical: true)
            }
            Quiet(place)
            buttons
            Problem(runner.problem)
        }
    }

    @ViewBuilder private var buttons: some View {
        if let product = job.productId, !job.isActive {
            Button("Open it") {
                model.jobs.dismiss(job)
                model.open(.product(product))
            }
            .buttonStyle(.inkButton)
        } else if job.isActive {
            Button("Stop") { Task { await runner.run { try await model.jobs.cancel(job) } } }.buttonStyle(.quietButton)
        } else {
            if job.wantsPage, let address {
                Button("Open the page here") { browse(address) }.buttonStyle(.inkButton).accessibilityIdentifier("job.browse")
                Quiet("Or open it in Safari and share it to \(AppInfo.name).")
            }
            Wrap(spacing: 24) {
                if job.atHome {
                    Button("See if it is here") { Task { await runner.run { try await model.jobs.look(job) } } }.buttonStyle(.quietButton)
                }
                if !job.wantsPage {
                    Button("Try again") { Task { await runner.run { try await model.jobs.retry(job) } } }.buttonStyle(.quietButton)
                }
                Button("Remove") { model.jobs.dismiss(job) }.buttonStyle(.quietButton)
            }
        }
    }
}

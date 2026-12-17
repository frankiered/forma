import Foundation
import Observation

/// Follows pages being read. Asks every two seconds while one is active and the app is in front, and picks up again after a pause.
@MainActor
@Observable
final class JobCenter {
    private(set) var jobs: [Job] = []
    private(set) var problem: String?

    private let client: APIClient
    private let interval: Duration
    @ObservationIgnored private var loop: Task<Void, Never>?
    @ObservationIgnored private var isInFront = true
    /// Goes up at sign-out, so a late answer is not shown to the next person.
    @ObservationIgnored private var generation = 0
    @ObservationIgnored private var starting: [String: Task<Job, Error>] = [:]
    /// Called once when a job ends.
    @ObservationIgnored var onEnd: (Job) -> Void = { _ in }

    init(client: APIClient, interval: Duration = .seconds(2)) {
        self.client = client
        self.interval = interval
    }

    var active: [Job] { jobs.filter(\.isActive) }
    func job(_ id: String?) -> Job? { jobs.first { $0.id == id } }

    // Starting ------------------------------------------------------------------------

    /// The same link twice gives the same job, also when both arrive before the service answered the first.
    func read(link: URL, via: String, fresh: Bool = false) async throws -> Job {
        let key = LinkFinder.key(for: link)
        if let running = starting[key] { return try await running.value }
        if !fresh, let known = active.first(where: { self.key(of: $0) == key }) { return known }
        let task = Task { [client] in try await client.send(API.read(link: link.absoluteString, via: via, fresh: fresh)) }
        starting[key] = task
        defer { starting[key] = nil }
        let job = try await task.value
        follow(job)
        return job
    }

    private func key(of job: Job) -> String? {
        guard let link = job.url, let url = URL(string: link) else { return nil }
        return LinkFinder.key(for: url)
    }

    func read(page: SharedPage, via: String) async throws -> Job {
        let job = try await client.send(API.read(page: page, via: via))
        follow(job)
        return job
    }

    func refresh(product id: String) async throws -> Job {
        let job = try await client.send(API.refresh(product: id))
        follow(job)
        return job
    }

    func cancel(_ job: Job) async throws { follow(try await client.send(API.cancel(job: job.id))) }
    /// A page that waits for the reader on the owner's computer may have been opened by now.
    func look(_ job: Job) async throws { follow(try await client.send(API.job(job.id))) }
    func retry(_ job: Job) async throws { follow(try await client.send(API.retry(job: job.id))) }

    /// Waits until a job ends. Leaving the screen cancels the wait, not the job.
    func end(of job: Job) async throws -> Job {
        follow(job)
        while let now = self.job(job.id), now.isActive {
            try await Task.sleep(for: .milliseconds(200))
        }
        return self.job(job.id) ?? job
    }

    // Following -----------------------------------------------------------------------

    func follow(_ job: Job) {
        let before = self.job(job.id)
        if let index = jobs.firstIndex(where: { $0.id == job.id }) { jobs[index] = job } else { jobs.insert(job, at: 0) }
        if !job.isActive, before?.isActive ?? true { onEnd(job) }
        poll()
    }

    func dismiss(_ job: Job) { jobs.removeAll { $0.id == job.id } }

    /// Back in front: take up everything that is still running, also from an earlier launch.
    func resume() async {
        isInFront = true
        poll()
        let current = generation
        do {
            let running = try await client.send(API.activeJobs()).items
            guard current == generation else { return }
            for job in running where job.kind != "search" { follow(job) }
            problem = nil
        } catch {
            problem = error.words
        }
    }

    func rest() {
        isInFront = false
        loop?.cancel()
        loop = nil
    }

    func reset() {
        rest()
        generation += 1
        starting.values.forEach { $0.cancel() }
        starting = [:]
        jobs = []
        problem = nil
        isInFront = true
    }

    private func poll() {
        guard loop == nil, isInFront, !active.isEmpty else { return }
        loop = Task { [weak self, interval] in
            while !Task.isCancelled {
                try? await Task.sleep(for: interval)
                guard !Task.isCancelled, let self else { return }
                await self.check()
                if Task.isCancelled { return }
                if self.active.isEmpty {
                    self.loop = nil
                    return
                }
            }
        }
    }

    private func check() async {
        for job in active {
            do {
                let now = try await client.send(API.job(job.id))
                // Signing out or dismissing while asking must not bring the job back.
                if self.job(job.id) != nil { follow(now) }
                problem = nil
            } catch let error as APIError where error.code == .notFound {
                dismiss(job)
            } catch {
                problem = error.words
            }
        }
    }
}

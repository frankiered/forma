#if DEBUG
import Foundation

/// Plays the service with the invented records in `Fixtures`. What is saved stays saved over a restart.
final class StubServer: @unchecked Sendable {
    static let shared = StubServer()

    struct Answer {
        var status = 200
        var data: Data
        var type = "application/json"

        static func json(_ value: JSONValue, status: Int = 200) -> Answer { Answer(status: status, data: (try? JSONEncoder().encode(value)) ?? Data()) }
        static func refusal(_ code: String, _ message: String, status: Int, current: JSONValue? = nil) -> Answer {
            var error: JSONValue = ["code": .string(code), "message": .string(message)]
            if let current { error["current"] = current }
            return json(["error": error], status: status)
        }
        static let ok = Answer.json(["ok": true])
        static let missing = Answer.refusal("not_found", "That is not here any more.", status: 404)
    }

    private let lock = NSLock()
    private var online = true
    private var state: JSONValue = [:]
    private var file: URL?

    var isOnline: Bool { lock.withLock { online } }
    func setOnline(_ isOnline: Bool) { lock.withLock { online = isOnline } }

    static func fixtureData(_ name: String) -> Data {
        guard let file = Bundle.main.url(forResource: "fixture-\(name)", withExtension: "json"), let data = try? Data(contentsOf: file) else {
            fatalError("The fixture \(name) is missing from the app.")
        }
        return data
    }
    static func fixture(_ name: String) -> JSONValue {
        guard let value = try? JSONDecoder().decode(JSONValue.self, from: fixtureData(name)) else { fatalError("The fixture \(name) is not JSON.") }
        return value
    }

    func start(in folder: URL) {
        lock.withLock {
            let place = folder.appending(path: "state.json", directoryHint: .notDirectory)
            file = place
            if let data = try? Data(contentsOf: place), let kept = try? JSONDecoder().decode(JSONValue.self, from: data) {
                state = kept
            } else {
                state = [
                    "saved": Self.fixture("saved")["items"], "garments": Self.fixture("garments")["items"], "body": Self.fixture("body")["items"], "preferences": Self.fixture("preferences"),
                    "outcomes": Self.fixture("outcomes"), "fit": Self.fixture("fit"), "jobs": [:], "product": Self.fixture("product"), "isFresh": false, "searches": Self.fixture("searches")["items"],
                ]
            }
        }
    }

    func answer(_ request: URLRequest, at url: URL) -> Answer {
        if url.host() == "pictures.example" { return Answer(data: StubPicture.draw(url.lastPathComponent), type: "image/jpeg") }
        let parts = url.pathComponents.filter { $0 != "/" }.dropFirst(2)
        let body = (try? JSONDecoder().decode(JSONValue.self, from: request.wholeBody)) ?? [:]
        return lock.withLock {
            let answer = route(request.httpMethod ?? "GET", Array(parts), body)
            if let file, let data = try? JSONEncoder().encode(state) { try? data.write(to: file) }
            return answer
        }
    }

    // Records -------------------------------------------------------------------------

    private func list(_ name: String) -> [JSONValue] { state[name].asArray ?? [] }
    private func find(_ name: String, _ id: String) -> JSONValue? { list(name).first { $0["id"].asString == id } }
    private func put(_ name: String, _ record: JSONValue) {
        var items = list(name)
        if let index = items.firstIndex(where: { $0["id"] == record["id"] }) { items[index] = record } else { items.insert(record, at: 0) }
        state[name] = .array(items)
    }
    private func remove(_ name: String, _ id: String) -> Answer {
        state[name] = .array(list(name).filter { $0["id"].asString != id })
        return .ok
    }
    private func items(_ records: [JSONValue]) -> Answer { .json(["items": .array(records)]) }
    private func newRow() -> JSONValue {
        let now = JSONValue.string(Moment.text(.now))
        return ["id": .string(UUID().uuidString.lowercased()), "version": 1, "createdAt": now, "updatedAt": now]
    }
    private func merge(_ record: JSONValue, _ fields: JSONValue) -> JSONValue {
        .object((record.asObject ?? [:]).merging(fields.asObject ?? [:]) { $1 })
    }
    /// A change names the version it saw. An older one is refused with the newer record.
    private func change(_ record: JSONValue, _ fields: JSONValue, keep: (JSONValue) -> Void) -> Answer {
        guard fields["version"] == record["version"] else { return .refusal("conflict", "Someone changed this first.", status: 409, current: record) }
        var next = merge(record, fields)
        next["version"] = .number((record["version"].asNumber ?? 1) + 1)
        keep(next)
        return .json(next)
    }

    // Calls ---------------------------------------------------------------------------

    private func route(_ method: String, _ parts: [String], _ body: JSONValue) -> Answer {
        let id = parts.first { UUID(uuidString: $0) != nil } ?? ""
        let name = parts.map { UUID(uuidString: $0) == nil ? $0 : ":id" }.joined(separator: "/")
        switch "\(method) \(name)" {
        case "POST auth/code", "POST auth/signout", "DELETE account": return .ok
        case "POST auth/verify":
            guard body["code"].asString == "123456" else { return .refusal("invalid", "That code is not right, or it is too old. Ask for a new one.", status: 400) }
            return .json(Self.fixture("verify"))
        case "POST auth/refresh": return .json(Self.fixture("tokens"))
        case "GET preferences": return .json(state["preferences"])
        case "PATCH preferences": return change(state["preferences"], body) { state["preferences"] = $0 }
        case "GET stores": return .json(Self.fixture("stores"))
        case "GET compare": return .json(Self.fixture("compare"))
        case "POST charts/read": return .json(Self.fixture("chart"))
        case "GET export": return .json(Self.fixture("export"))
        default: return wardrobe(method, name, id, body) ?? shopping(method, name, id, body) ?? learning(method, name, id, body) ?? .missing
        }
    }

    private func wardrobe(_ method: String, _ name: String, _ id: String, _ body: JSONValue) -> Answer? {
        switch "\(method) \(name)" {
        case "GET body": return items(list("body"))
        case "POST body":
            let record = merge(newRow(), body)
            put("body", record)
            return .json(record)
        case "PATCH body/:id":
            guard let record = find("body", id) else { return .missing }
            return change(record, body) { put("body", $0) }
        case "DELETE body/:id": return remove("body", id)
        case "GET garments": return items(list("garments"))
        case "GET garments/:id": return find("garments", id).map { Answer.json($0) } ?? .missing
        case "POST garments":
            var record = merge(merge(list("garments").last ?? [:], newRow()), body)
            for field in ["measurements", "photos", "wears", "washes"] { record[field] = [] }
            record["currentFeedback"] = record["feedback"]
            put("garments", record)
            return .json(record)
        case "PATCH garments/:id":
            guard let record = find("garments", id) else { return .missing }
            var fields = body
            fields["measurements"] = record["measurements"]
            return change(record, fields) { put("garments", $0) }
        case "DELETE garments/:id": return remove("garments", id)
        case "POST garments/:id/wears": return add(to: id, "wears", body)
        case "POST garments/:id/washes": return add(to: id, "washes", body)
        case "POST garments/:id/photos":
            return add(to: id, "photos", ["caption": "", "url": "https://pictures.example/owned-9.jpg", "expiresAt": .string(Moment.text(.now.addingTimeInterval(3600)))])
        default: return nil
        }
    }

    private func add(to id: String, _ list: String, _ entry: JSONValue) -> Answer {
        guard var garment = find("garments", id) else { return .missing }
        garment[list] = .array([merge(newRow(), entry)] + (garment[list].asArray ?? []))
        put("garments", garment)
        return .json(garment)
    }

    private func shopping(_ method: String, _ name: String, _ id: String, _ body: JSONValue) -> Answer? {
        switch "\(method) \(name)" {
        case "POST imports": return .json(importJob(body["url"].asString ?? ""))
        case "POST imports/page": return .json(finished(job(for: body["url"].asString ?? "") ?? newJob(body["url"], kind: "import")))
        case "GET jobs": return items((state["jobs"].asObject ?? [:]).values.filter { ["queued", "running"].contains($0["status"].asString ?? "") })
        case "GET jobs/:id":
            guard state["jobs"][id] != .null else { return .missing }
            return .json(advance(state["jobs"][id]))
        case "POST jobs/:id/cancel": return .json(store(merge(state["jobs"][id], ["status": "cancelled", "code": "cancelled", "message": "Stopped."])))
        case "POST jobs/:id/retry": return .json(store(merge(state["jobs"][id], ["status": "queued", "code": "ok", "attempts": 0])))
        case "GET products": return .json(Self.fixture("products"))
        case "GET products/:id", "PUT products/:id/measurements", "PUT products/:id/body-ranges": return .json(product(id))
        case "PATCH products/:id": return change(product(id), body) { state["product"] = $0 }
        case "DELETE products/:id": return .ok
        case "POST products/:id/refresh":
            state["isFresh"] = true
            return .json(newJob(product(id)["url"], kind: "refresh"))
        case "POST products/:id/checkout": return .json(checkout(body))
        case "GET saved": return items(list("saved"))
        case "POST saved": return .json(save(body))
        case "PATCH saved/:id":
            guard let record = find("saved", id) else { return .missing }
            return change(record, body) { put("saved", $0) }
        case "DELETE saved/:id": return remove("saved", id)
        case "POST search":
            state["searchPolls"] = 0
            return .json(Self.fixture("search"))
        case "GET search/:id":
            let polls = (state["searchPolls"].asNumber ?? 0) + 1
            state["searchPolls"] = .number(polls)
            return .json(Self.fixture(polls < 2 ? "search" : "search-done"))
        case "GET searches": return items(list("searches"))
        case "DELETE searches":
            state["searches"] = []
            return .ok
        default: return nil
        }
    }

    private func learning(_ method: String, _ name: String, _ id: String, _ body: JSONValue) -> Answer? {
        switch "\(method) \(name)" {
        case "GET outcomes": return .json(state["outcomes"])
        case "POST outcomes":
            let title = summary(body["productId"].asString ?? "")["title"]
            let record = merge(merge(newRow(), body), ["productTitle": title, "garmentId": .null, "predictedFirst": true, "verdict": "strong", "review": []])
            state["outcomes"]["items"] = .array([record] + (state["outcomes"]["items"].asArray ?? []))
            return .json(record)
        case "DELETE outcomes/:id":
            state["outcomes"]["items"] = .array((state["outcomes"]["items"].asArray ?? []).filter { $0["id"].asString != id })
            return .ok
        case "POST outcomes/:id/wardrobe": return list("garments").first.map { Answer.json($0) } ?? .missing
        case "GET fit": return .json(state["fit"])
        case "PUT fit":
            state["fit"]["current"]["settings"] = body["settings"]
            state["fit"]["current"]["version"] = .number((state["fit"]["current"]["version"].asNumber ?? 1) + 1)
            return .json(state["fit"]["current"])
        case "POST fit/undo": return .json(state["fit"]["current"])
        case let call where call.hasPrefix("POST fit/suggestions/"):
            state["fit"]["suggestions"] = []
            return .json(state["fit"])
        case "GET ai": return .json(Self.fixture("ai"))
        case "POST ai/handoffs": return .json(Self.fixture("handoff"))
        case "POST ai/handoffs/:id/answer": return .json(Self.fixture("answer"))
        case "POST ai/handoffs/:id/accept": return .json(["added": .number(Double(body["keys"].asArray?.count ?? 0))])
        default: return nil
        }
    }

    // Shops ---------------------------------------------------------------------------

    private func summary(_ id: String) -> JSONValue {
        let known = Self.fixture("products")["items"].asArray ?? []
        return known.first { $0["id"].asString == id } ?? known[0]
    }
    private func product(_ id: String) -> JSONValue {
        if state["product"]["id"].asString == id { return state["product"] }
        var fields = summary(id)
        fields["images"] = [fields["imageUrl"]]
        fields["verdict"] = .null
        return merge(Self.fixture("product"), fields)
    }

    private func job(for url: String) -> JSONValue? { (state["jobs"].asObject ?? [:]).values.first { $0["url"].asString == url && $0["kind"] == "import" } }
    @discardableResult
    private func store(_ job: JSONValue) -> JSONValue {
        state["jobs"][job["id"].asString ?? ""] = job
        return job
    }
    private func newJob(_ url: JSONValue, kind: JSONValue) -> JSONValue {
        store(merge(Self.fixture("job"), ["id": .string(UUID().uuidString.lowercased()), "url": url, "kind": kind]))
    }
    /// A store that refuses servers ends at once and asks for the page. The same link gives the same job.
    private func importJob(_ url: String) -> JSONValue {
        if let known = job(for: url) { return known }
        let job = newJob(.string(url), kind: "import")
        guard url.contains("closedmill") else { return job }
        return store(merge(job, ["status": "failed", "code": "needs_page", "store": ["id": "closedmill", "name": "Closed Mill"], "message": "Closed Mill only opens for real browsers. Open the page yourself and send it."]))
    }
    private func advance(_ job: JSONValue) -> JSONValue {
        switch job["status"].asString {
        case "queued": store(merge(job, ["status": "running", "attempts": 1, "message": "Reading the page at samplehouse.example"]))
        case "running": finished(job)
        default: job
        }
    }
    private func finished(_ job: JSONValue) -> JSONValue {
        store(merge(job, ["status": "done", "code": "ok", "message": "Read.", "productId": Self.fixture("product")["id"]]))
    }
    private func checkout(_ body: JSONValue) -> JSONValue {
        var answer = merge(Self.fixture("checkout"), ["colour": body["colour"], "size": body["size"]])
        if state["isFresh"] == true {
            answer = merge(answer, ["price": 54, "stale": false, "checkedAt": .string(Moment.text(.now))])
        }
        return answer
    }
    private func save(_ body: JSONValue) -> JSONValue {
        let product = summary(body["productId"].asString ?? "")
        if let known = list("saved").first(where: { $0["product"]["id"] == product["id"] && $0["size"] == body["size"] && $0["colour"] == body["colour"] }) { return known }
        let record = merge(newRow(), [
            "product": product, "size": body["size"], "colour": body["colour"], "note": body["note"], "verdict": product["verdict"], "sentence": product["headline"], "predictedAt": .string(Moment.text(.now)),
            "offer": ["price": product["priceFrom"], "currency": "USD", "availability": "in_stock", "checkedAt": .string(Moment.text(.now)), "stale": false, "url": product["url"]],
        ])
        put("saved", record)
        return record
    }
}

extension URLRequest {
    /// Inside a URL protocol the body arrives as a stream.
    var wholeBody: Data {
        if let httpBody { return httpBody }
        guard let stream = httpBodyStream else { return Data() }
        stream.open()
        defer { stream.close() }
        var data = Data()
        var buffer = [UInt8](repeating: 0, count: 65_536)
        while stream.hasBytesAvailable {
            let count = stream.read(&buffer, maxLength: buffer.count)
            guard count > 0 else { break }
            data.append(buffer, count: count)
        }
        return data
    }
}
#endif

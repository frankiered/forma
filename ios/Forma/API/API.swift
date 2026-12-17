import Foundation

/// The calls of version 1 that the app makes. `docs/API.md` lists them all.
enum API {
    // Account
    static func code(email: String) -> Call<Done> { .post("/auth/code", ["email": .string(email)]).open() }
    static func verify(email: String, code: String) -> Call<SignInAnswer> {
        .post("/auth/verify", ["email": .string(email), "code": .string(code), "client": "native"]).open()
    }
    static func refresh(_ token: String) -> Call<Tokens> { .post("/auth/refresh", ["refreshToken": .string(token)]).open() }
    static func signOut(everywhere: Bool) -> Call<Done> { .post("/auth/signout", ["everywhere": .bool(everywhere)]) }
    static func me() -> Call<Me> { .get("/me") }
    static func preferences() -> Call<Preferences> { .get("/preferences") }
    static func change(preferences fields: JSONValue) -> Call<Preferences> { .patch("/preferences", fields) }
    static func deleteAccount() -> Call<Done> { .delete("/account", ["confirm": "delete everything"]).waiting(60) }
    static func export() -> RawCall { RawCall(method: "GET", path: "/export", timeout: 60) }

    // Body
    static func bodies() -> Call<Items<BodySnapshot>> { .get("/body") }
    static func add(body fields: JSONValue) -> Call<BodySnapshot> { .post("/body", fields) }
    static func change(body id: String, _ fields: JSONValue) -> Call<BodySnapshot> { .patch("/body/\(id)", fields) }
    static func remove(body id: String) -> Call<Done> { .delete("/body/\(id)") }

    // Wardrobe
    static func garments() -> Call<Items<Garment>> { .get("/garments") }
    static func garment(_ id: String) -> Call<Garment> { .get("/garments/\(id)") }
    static func add(garment fields: JSONValue) -> Call<Garment> { .post("/garments", fields) }
    static func change(garment id: String, _ fields: JSONValue) -> Call<Garment> { .patch("/garments/\(id)", fields) }
    static func remove(garment id: String) -> Call<Done> { .delete("/garments/\(id)") }
    static func addWear(to id: String, _ fields: JSONValue) -> Call<Garment> { .post("/garments/\(id)/wears", fields) }
    static func addWash(to id: String, _ fields: JSONValue) -> Call<Garment> { .post("/garments/\(id)/washes", fields) }
    static func addPhoto(to id: String, _ jpeg: Data, caption: String) -> Call<Garment> {
        var raw = RawCall(method: "POST", path: "/garments/\(id)/photos", timeout: 60)
        raw.upload = Upload(data: jpeg, fileName: "photo.jpg", mimeType: "image/jpeg", fields: ["caption": caption])
        return Call(raw: raw)
    }
    static func remove(photo id: String) -> Call<Done> { .delete("/photos/\(id)") }

    // Imports and jobs
    static func read(link: String, via: String, fresh: Bool = false) -> Call<Job> {
        .post("/imports", ["url": .string(link), "via": .string(via), "fresh": .bool(fresh)])
    }
    static func read(page: SharedPage, via: String) -> Call<Job> {
        .post("/imports/page", ["url": .string(page.url), "html": .string(page.html ?? ""), "via": .string(via)]).waiting(60)
    }
    static func activeJobs() -> Call<Items<Job>> { .get("/jobs", ["active": "true"]) }
    static func job(_ id: String) -> Call<Job> { .get("/jobs/\(id)") }
    static func cancel(job id: String) -> Call<Job> { .post("/jobs/\(id)/cancel") }
    static func retry(job id: String) -> Call<Job> { .post("/jobs/\(id)/retry") }

    // Products
    static func products() -> Call<Items<ProductSummary>> { .get("/products") }
    static func product(_ id: String, tee: String? = nil) -> Call<Product> { .get("/products/\(id)", tee.map { ["tee": $0] } ?? [:]) }
    static func change(product id: String, _ fields: JSONValue) -> Call<Product> { .patch("/products/\(id)", fields) }
    static func remove(product id: String) -> Call<Done> { .delete("/products/\(id)") }
    static func put(measurements rows: [JSONValue], on id: String) -> Call<Product> { .put("/products/\(id)/measurements", ["rows": .array(rows)]) }
    static func put(bodyRanges rows: [JSONValue], on id: String) -> Call<Product> { .put("/products/\(id)/body-ranges", ["rows": .array(rows)]) }
    static func refresh(product id: String) -> Call<Job> { .post("/products/\(id)/refresh") }
    static func checkout(product id: String, colour: String, size: String) -> Call<Checkout> {
        .post("/products/\(id)/checkout", ["colour": .string(colour), "size": .string(size)])
    }
    static func readChart(_ text: String, options: JSONValue) -> Call<ChartResult> { .post("/charts/read", ["text": .string(text), "options": options]) }

    // Search
    static func search(_ text: String, filters: JSONValue) -> Call<SearchState> { .post("/search", ["text": .string(text), "filters": filters]) }
    static func search(id: String, _ narrowing: Narrowing) -> Call<SearchState> { .get("/search/\(id)", narrowing.query) }
    static func pastSearches() -> Call<Items<PastSearch>> { .get("/searches") }
    static func forgetSearches() -> Call<Done> { .delete("/searches") }
    static func stores() -> Call<StoreList> { .get("/stores") }

    // Saved
    static func saved() -> Call<Items<SavedItem>> { .get("/saved") }
    static func compare(_ a: SavedItem, _ b: SavedItem) -> Call<Comparison> {
        .get("/compare", ["a": a.product.id, "sizeA": a.size, "b": b.product.id, "sizeB": b.size])
    }

    // Outcomes and learning
    static func outcomes() -> Call<OutcomeList> { .get("/outcomes") }
    static func add(outcome fields: JSONValue) -> Call<Outcome> { .post("/outcomes", fields) }
    static func remove(outcome id: String) -> Call<Done> { .delete("/outcomes/\(id)") }
    static func wardrobe(outcome id: String) -> Call<Garment> { .post("/outcomes/\(id)/wardrobe") }
    static func fit() -> Call<FitState> { .get("/fit") }
    static func put(fit fields: JSONValue) -> Call<FitSettings> { .put("/fit", fields) }
    static func undoFit() -> Call<FitSettings> { .post("/fit/undo") }
    static func decide(suggestion id: String, accept: Bool) -> Call<FitState> {
        .post("/fit/suggestions/\(id)", ["decision": .string(accept ? "accepted" : "dismissed")])
    }

    // Chat assistants
    static func assistants() -> Call<Items<Assistant>> { .get("/ai") }
    static func ask(_ provider: String, about products: [String], question: String) -> Call<ChatRequest> {
        .post("/ai/handoffs", ["provider": .string(provider), "productIds": .strings(products), "question": .string(question)])
    }
    static func check(answer text: String, to id: String) -> Call<ChatAnswer> { .post("/ai/handoffs/\(id)/answer", ["text": .string(text)]) }
    static func accept(_ keys: [String], from id: String) -> Call<Added> { .post("/ai/handoffs/\(id)/accept", ["keys": .strings(keys)]) }
}

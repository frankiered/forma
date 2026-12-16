import Foundation

/// Moments arrive as UTC text and are shown as the day and time they were here. Plain dates are shown as written.
enum Moment {
    static func date(_ text: String?) -> Date? {
        guard var text, !text.isEmpty else { return nil }
        // The database writes microseconds, which the system reader does not accept.
        var fraction = 0.0
        if let range = text.range(of: #"\.\d+"#, options: .regularExpression) {
            fraction = Double("0\(text[range])") ?? 0
            text.removeSubrange(range)
        }
        return ISO8601DateFormatter().date(from: text)?.addingTimeInterval(fraction)
    }

    static func text(_ date: Date) -> String { ISO8601DateFormatter().string(from: date) }

    /// "Dec 16, 2026" for a moment or a plain date.
    static func day(_ text: String?) -> String {
        guard let text, !text.isEmpty else { return "Undated" }
        let found = text.count == 10 ? Day.date(text) : date(text)
        return found?.formatted(.dateTime.month(.abbreviated).day().year().locale(Words.locale)) ?? text
    }

    /// "just now", "5 minutes ago", "today at 3:04 PM", "Dec 16 at 3:04 PM".
    static func ago(_ date: Date, now: Date = .now) -> String {
        let seconds = now.timeIntervalSince(date)
        if seconds < 60 { return "just now" }
        if seconds < 3600 {
            let minutes = Int(seconds / 60)
            return minutes == 1 ? "1 minute ago" : "\(minutes) minutes ago"
        }
        let time = date.formatted(.dateTime.hour().minute().locale(Words.locale))
        if Calendar.current.isDate(date, inSameDayAs: now) { return "today at \(time)" }
        let day = date.formatted(.dateTime.month(.abbreviated).day().locale(Words.locale))
        return "\(day) at \(time)"
    }
    static func ago(_ text: String?) -> String? { date(text).map { ago($0) } }
}

/// Plain calendar dates, yyyy-mm-dd, on the local calendar.
enum Day {
    static func text(_ date: Date) -> String {
        let parts = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }
    static func date(_ text: String?) -> Date? {
        guard let numbers = text?.split(separator: "-").compactMap({ Int($0) }), numbers.count == 3 else { return nil }
        return Calendar(identifier: .gregorian).date(from: DateComponents(year: numbers[0], month: numbers[1], day: numbers[2], hour: 12))
    }
    static var today: String { text(.now) }
}

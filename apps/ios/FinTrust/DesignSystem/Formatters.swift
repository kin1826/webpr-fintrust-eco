import Foundation

enum FinTrustFormatters {
    private static let viLocale = Locale(identifier: "vi_VN")

    static func vnd(_ amount: Int) -> String {
        let formatted = amount.formatted(
            .number
                .locale(viLocale)
                .precision(.fractionLength(0))
        )
        return "\(formatted)\u{00A0}₫"
    }

    static func compactMillionVnd(_ amount: Int) -> String {
        if amount >= 1_000_000 && amount % 1_000_000 == 0 {
            return "\(amount / 1_000_000) triệu"
        }
        return vnd(amount)
    }

    static func annualRatePercent(fromBps bps: Int) -> String {
        annualRatePercent(Double(bps) / 100.0)
    }

    static func annualRatePercent(_ percent: Double) -> String {
        let formatted = percent.formatted(
            .number
                .locale(viLocale)
                .precision(.fractionLength(2))
        )
        return "\(formatted)%/năm"
    }

    static func date(_ isoString: String?) -> String {
        guard let isoString, let parsed = parseISO(isoString) else {
            return "Không giới hạn"
        }
        return parsed.formatted(
            .dateTime
                .locale(viLocale)
                .day(.twoDigits)
                .month(.twoDigits)
                .year()
        )
    }

    static func dateTime(_ isoString: String?) -> String {
        guard let isoString, let parsed = parseISO(isoString) else {
            return "—"
        }
        return parsed.formatted(
            .dateTime
                .locale(viLocale)
                .day(.twoDigits)
                .month(.twoDigits)
                .year()
                .hour(.twoDigits(amPM: .omitted))
                .minute(.twoDigits)
        )
    }

    static func parseISO(_ isoString: String) -> Date? {
        if let withFractional = try? Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(isoString) {
            return withFractional
        }
        return try? Date.ISO8601FormatStyle(includingFractionalSeconds: false).parse(isoString)
    }

    static func parseDateOnly(_ yyyyMmDd: String?) -> Date? {
        guard let raw = yyyyMmDd?.trimmingCharacters(in: .whitespacesAndNewlines),
              raw.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil else {
            return nil
        }
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.date(from: raw)
    }

    static func formatDateOnly(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: date)
    }

    static func dateOnlyDisplay(_ yyyyMmDd: String?) -> String {
        guard let date = parseDateOnly(yyyyMmDd) else {
            return "Chưa cập nhật"
        }
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = viLocale
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        formatter.dateFormat = "dd/MM/yyyy"
        return formatter.string(from: date)
    }

    static func normalizedVietnameseSearchText(_ text: String) -> String {
        text
            .replacingOccurrences(of: "đ", with: "d")
            .replacingOccurrences(of: "Đ", with: "d")
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: viLocale)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }
}

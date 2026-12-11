import Foundation

// MARK: - OL-01 Public Package Compare DTOs

enum PackageComparisonSource: String, Codable, Sendable, Equatable {
    case aiProvider = "AI_PROVIDER"
    case ruleBased = "RULE_BASED"

    var labelVi: String {
        switch self {
        case .aiProvider: return "Phân tích AI"
        case .ruleBased: return "Phân tích theo quy tắc"
        }
    }
}

struct PackageComparisonItemDTO: Codable, Sendable, Equatable, Identifiable {
    let id: String
    let name: String
    let annualInterestPct: Double
    let minAmountVnd: Int
    let maxAmountVnd: Int
    let minTermMonths: Int
    let maxTermMonths: Int
}

struct PackageComparisonResponseDTO: Codable, Sendable, Equatable {
    let packages: [PackageComparisonItemDTO]
    let explanation: String
    let source: PackageComparisonSource
}

struct PackageCompareSelection: Equatable, Sendable {
    static let minCount = 2
    static let maxCount = 3

    private(set) var orderedIds: [String] = []

    var count: Int { orderedIds.count }
    var canCompare: Bool { count >= Self.minCount && count <= Self.maxCount }
    var isFull: Bool { count >= Self.maxCount }

    var selectionKey: String {
        orderedIds.joined(separator: "|")
    }

    func contains(_ id: String) -> Bool {
        orderedIds.contains(id)
    }

    mutating func toggle(_ id: String) {
        if let idx = orderedIds.firstIndex(of: id) {
            orderedIds.remove(at: idx)
        } else if orderedIds.count < Self.maxCount {
            orderedIds.append(id)
        }
    }

    mutating func clear() {
        orderedIds.removeAll()
    }
}

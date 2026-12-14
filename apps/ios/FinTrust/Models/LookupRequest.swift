import Foundation

struct LookupRequest: Decodable, Identifiable, Sendable {
    struct Round: Decodable, Sendable {
        let round: Int
        let fts: Int?
        let outcome: String

        var outcomeLabel: String {
            switch outcome {
            case "PASS", "CONTRACT_PASS": return "Đạt điều kiện"
            case "FAIL", "CONTRACT_FAIL", "FLOOR_NOT_MET": return "Chưa đạt điều kiện"
            case "DATA_REQUIRED": return "Cần bổ sung dữ liệu"
            default: return "Đang xử lý"
            }
        }
    }

    enum ConsentDecision: String, Sendable {
        case grant = "GRANT"
        case deny = "DENY"
        case revoke = "REVOKE"
    }

    let id: String
    let applicationId: String?
    let bankName: String?
    let mode: String
    let status: String
    let scopes: [String]
    let purpose: String
    let createdAt: String
    let expiresAt: String?
    let consentStatus: String
    let reason: String?
    let addedFields: [String]
    let rounds: [Round]

    var needsConsent: Bool { status == "AWAITING_CONSENT" && consentStatus == "PENDING" }
    var canRevoke: Bool { consentStatus == "GRANTED" }
    var isProcessing: Bool {
        if needsConsent || status == "QUEUED" || status == "PROCESSING" { return true }
        return mode == "AUTOMATIC" && status == "COMPLETED" && !rounds.contains(where: { $0.round == 2 })
    }

    var statusLabel: String {
        switch status {
        case "AWAITING_CONSENT": return "Chờ bạn cấp quyền"
        case "QUEUED", "PROCESSING": return "Đang tra cứu"
        case "COMPLETED": return "Đã nhận dữ liệu bổ sung"
        case "NO_DATA": return "Ngân hàng không có dữ liệu bổ sung"
        case "UNSUPPORTED": return "Ngân hàng chưa hỗ trợ tra cứu"
        case "NO_ELIGIBLE_BANK": return "Không có nguồn tra cứu phù hợp"
        case "DENIED": return "Bạn đã từ chối quyền tra cứu"
        case "REVOKED": return "Quyền tra cứu đã được thu hồi"
        case "EXPIRED": return "Yêu cầu đã hết hạn"
        case "FAILED": return "Tra cứu chưa thành công"
        default: return "Đang cập nhật trạng thái"
        }
    }

    static func scopeLabel(_ value: String) -> String {
        switch value.uppercased() {
        case "INCOME": return "Thu nhập"
        case "EXPENSES": return "Chi tiêu"
        case "SAVINGS": return "Tiết kiệm"
        case "RESERVE": return "Quỹ dự phòng"
        case "DEBT": return "Dư nợ và nghĩa vụ trả nợ"
        case "PAYMENT_HISTORY", "PAYMENTHISTORY": return "Lịch sử thanh toán"
        default: return value
        }
    }
}

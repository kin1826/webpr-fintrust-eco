import Foundation

enum UserKind: String, Codable, Sendable, Equatable {
    case lender = "LENDER"
    case platformAdmin = "PLATFORM_ADMIN"
    case borrower = "BORROWER"
}

enum OrganizationKind: String, Codable, Sendable, Equatable, CaseIterable {
    case bank = "BANK"
    case financeCompany = "FINANCE_COMPANY"

    var labelVi: String {
        switch self {
        case .bank:
            return "Ngân hàng"
        case .financeCompany:
            return "Công ty tài chính"
        }
    }
}

enum RepaymentMethod: String, Codable, Sendable, Equatable {
    case amortizedFixed = "AMORTIZED_FIXED"

    var labelVi: String {
        switch self {
        case .amortizedFixed:
            return "Trả góp đều theo dư nợ giảm dần"
        }
    }
}

struct PackageTerms: Codable, Sendable, Equatable, Hashable {
    let minAmountVnd: Int
    let maxAmountVnd: Int
    let annualRateBps: Int
    let minTermMonths: Int
    let maxTermMonths: Int
    let minFhs: Int?
    let repaymentMethod: RepaymentMethod
    let conditions: [String]
}

struct PublicOrganization: Codable, Sendable, Equatable, Hashable, Identifiable {
    let id: String
    let name: String
    let kind: OrganizationKind
    let summary: String
}

struct PublicPackage: Codable, Sendable, Equatable, Hashable, Identifiable {
    let id: String
    let name: String
    let description: String
    let terms: PackageTerms
    let publishedAt: String?
    let expiresAt: String?
    let organization: PublicOrganization
}

enum PackageSortOption: String, CaseIterable, Identifiable, Sendable {
    case newest = "NEWEST"
    case rateAsc = "RATE_ASC"
    case amountDesc = "AMOUNT_DESC"

    var id: String { rawValue }

    var labelVi: String {
        switch self {
        case .newest:
            return "Mới nhất"
        case .rateAsc:
            return "Lãi suất thấp"
        case .amountDesc:
            return "Hạn mức cao"
        }
    }
}

enum ApplicationStatus: String, Codable, Sendable, Equatable, CaseIterable {
    case submitted = "SUBMITTED"
    case assessing = "ASSESSING"
    case decisionPending = "DECISION_PENDING"
    case approved = "APPROVED"
    case rejected = "REJECTED"
    case cancelled = "CANCELLED"

    var labelVi: String {
        switch self {
        case .submitted:
            return "Đã gửi"
        case .assessing:
            return "Đang thẩm định"
        case .decisionPending:
            return "Chờ quyết định"
        case .approved:
            return "Đã duyệt"
        case .rejected:
            return "Từ chối"
        case .cancelled:
            return "Đã hủy"
        }
    }
}

struct BorrowerApplication: Codable, Sendable, Equatable, Hashable, Identifiable {
    let id: String
    let orgId: String
    let organizationName: String?
    let packageId: String
    let packageName: String
    let borrowerUserId: String
    let borrowerLabel: String
    let requestedAmountVnd: Int
    let termMonths: Int
    let termsSnapshot: PackageTerms
    let status: ApplicationStatus
    let submittedAt: String
    let requestId: String?
}

struct BorrowerAssessment: Codable, Sendable, Equatable {
    let fhs: Int?
    let mockInsight: String
    let recordedAt: String
}

enum FhsTier: Sendable, Equatable {
    case good
    case fair
    case needsAttention

    init(score: Int) {
        if score >= 700 {
            self = .good
        } else if score >= 550 {
            self = .fair
        } else {
            self = .needsAttention
        }
    }

    var labelVi: String {
        switch self {
        case .good:
            return "Mức tốt (mẫu)"
        case .fair:
            return "Trung bình (mẫu)"
        case .needsAttention:
            return "Cần cải thiện (mẫu)"
        }
    }
}

struct DemoAccount: Codable, Sendable, Equatable, Hashable, Identifiable {
    let userId: String
    let displayName: String
    let email: String
    let role: String
    let orgId: String?
    let selectable: Bool
    let personaNote: String?

    var id: String { userId }
}

struct DemoSession: Codable, Sendable, Equatable {
    let userId: String
    let displayName: String
    let role: String
    let orgId: String?
    let token: String
}

struct Estimate: Codable, Sendable, Equatable {
    let monthlyVnd: Int
    let totalInterestVnd: Int
    let totalPaidVnd: Int
}

enum FinTrustErrorCode: String, Codable, Sendable, Equatable {
    case unauthenticated = "UNAUTHENTICATED"
    case forbidden = "FORBIDDEN"
    case notFound = "NOT_FOUND"
    case validation = "VALIDATION"
    case conflict = "CONFLICT"
    case storageError = "STORAGE_ERROR"
    case notImplemented = "NOT_IMPLEMENTED"
    case networkUnavailable = "NETWORK_UNAVAILABLE"
}

struct FinTrustAppError: LocalizedError, Sendable, Equatable {
    let code: FinTrustErrorCode
    let message: String
    let fieldErrors: [String: String]

    init(code: FinTrustErrorCode, message: String, fieldErrors: [String: String] = [:]) {
        self.code = code
        self.message = message
        self.fieldErrors = fieldErrors
    }

    var errorDescription: String? { message }
}

enum PreviewNetworkMode: String, CaseIterable, Identifiable, Sendable {
    case normal = "NORMAL"
    case loading = "LOADING"
    case empty = "EMPTY"
    case networkError = "ERROR"

    var id: String { rawValue }

    var labelVi: String {
        switch self {
        case .normal:
            return "Bình thường (Fixture)"
        case .loading:
            return "Đang tải (Loading)"
        case .empty:
            return "Trống (Empty)"
        case .networkError:
            return "Lỗi kết nối (Error/Retry)"
        }
    }
}

enum PreviewSubmitBehavior: String, CaseIterable, Identifiable, Sendable {
    case success = "SUCCESS"
    case connectionError = "CONNECTION_ERROR"
    case packageClosedConflict = "PACKAGE_CLOSED"

    var id: String { rawValue }

    var labelVi: String {
        switch self {
        case .success:
            return "Gửi thành công"
        case .connectionError:
            return "Lỗi mạng khi gửi"
        case .packageClosedConflict:
            return "Gói vừa tạm khóa (409)"
        }
    }
}


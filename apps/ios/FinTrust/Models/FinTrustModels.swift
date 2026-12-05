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
    case analyzing = "ANALYZING"
    case waitingFinTrustAdmin = "WAITING_FINTRUST_ADMIN"
    case finTrustApproved = "FINTRUST_APPROVED"
    case finTrustDeclined = "FINTRUST_DECLINED"
    case needsMoreInfo = "NEEDS_MORE_INFO"
    case assessing = "ASSESSING"
    case decisionPending = "DECISION_PENDING"
    case approved = "APPROVED"
    case rejected = "REJECTED"
    case cancelled = "CANCELLED"

    var labelVi: String {
        switch self {
        case .submitted:
            return "Đã gửi"
        case .analyzing:
            return "Đang phân tích"
        case .waitingFinTrustAdmin:
            return "Chờ Admin FinTrust"
        case .finTrustApproved:
            return "FinTrust đã duyệt"
        case .finTrustDeclined:
            return "FinTrust từ chối"
        case .needsMoreInfo:
            return "Cần bổ sung"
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

enum DisbursementStatus: String, Codable, Sendable, Equatable, Hashable {
    case pendingBankConfirmation = "PENDING_BANK_CONFIRMATION"
    case disbursed = "DISBURSED"
    case bankDeclined = "BANK_DECLINED"

    var labelVi: String {
        switch self {
        case .pendingBankConfirmation:
            return "Chờ ngân hàng giải ngân"
        case .disbursed:
            return "Đã giải ngân mô phỏng"
        case .bankDeclined:
            return "Ngân hàng từ chối giải ngân"
        }
    }
}

struct FinTrustAdminDecision: Codable, Sendable, Equatable, Hashable {
    let decision: ApplicationStatus
    let actorLabel: String
    let reason: String
    let decidedAt: String
}

struct DisbursementReceipt: Codable, Sendable, Equatable, Hashable {
    let id: String
    let ledgerEntryId: String
    let applicationId: String
    let payoutAccountId: String
    let payoutAccountLabel: String
    let amountVnd: Int
    let disbursedAt: String
}

struct DisbursementOrder: Codable, Sendable, Equatable, Hashable {
    let status: DisbursementStatus
    let lockedPayoutAccountId: String
    let lockedPayoutAccountLabel: String
    let reason: String?
    let updatedAt: String
    let receipt: DisbursementReceipt?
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
    let lockedPayoutAccountId: String?
    let lockedPayoutAccountLabel: String?
    let aiReportVersion: String?
    let adminDecision: FinTrustAdminDecision?
    let disbursement: DisbursementOrder?

    init(
        id: String,
        orgId: String,
        organizationName: String?,
        packageId: String,
        packageName: String,
        borrowerUserId: String,
        borrowerLabel: String,
        requestedAmountVnd: Int,
        termMonths: Int,
        termsSnapshot: PackageTerms,
        status: ApplicationStatus,
        submittedAt: String,
        requestId: String?,
        lockedPayoutAccountId: String? = nil,
        lockedPayoutAccountLabel: String? = nil,
        aiReportVersion: String? = nil,
        adminDecision: FinTrustAdminDecision? = nil,
        disbursement: DisbursementOrder? = nil
    ) {
        self.id = id
        self.orgId = orgId
        self.organizationName = organizationName
        self.packageId = packageId
        self.packageName = packageName
        self.borrowerUserId = borrowerUserId
        self.borrowerLabel = borrowerLabel
        self.requestedAmountVnd = requestedAmountVnd
        self.termMonths = termMonths
        self.termsSnapshot = termsSnapshot
        self.status = status
        self.submittedAt = submittedAt
        self.requestId = requestId
        self.lockedPayoutAccountId = lockedPayoutAccountId
        self.lockedPayoutAccountLabel = lockedPayoutAccountLabel
        self.aiReportVersion = aiReportVersion
        self.adminDecision = adminDecision
        self.disbursement = disbursement
    }
}

struct BorrowerAssessment: Codable, Sendable, Equatable {
    let fhs: Int?
    let readinessStatus: ScoreReadinessStatus?
    let mockInsight: String
    let recordedAt: String

    init(
        fhs: Int?,
        readinessStatus: ScoreReadinessStatus? = nil,
        mockInsight: String,
        recordedAt: String
    ) {
        self.fhs = fhs
        self.readinessStatus = readinessStatus
        self.mockInsight = mockInsight
        self.recordedAt = recordedAt
    }
}

enum ScoreReadinessStatus: String, Codable, Sendable, Equatable {
    case ready = "READY"
    case incomplete = "INCOMPLETE"
    case insufficientData = "INSUFFICIENT_DATA"

    var labelVi: String {
        switch self {
        case .ready:
            return "Sẵn sàng đánh giá"
        case .incomplete:
            return "Chưa đủ bước sẵn sàng"
        case .insufficientData:
            return "Chưa đủ dữ liệu mô phỏng"
        }
    }
}

enum FinTrustDecisionType: String, Codable, Sendable, Equatable {
    case approve = "APPROVE"
    case decline = "DECLINE"
    case needsMoreInfo = "NEEDS_MORE_INFO"

    var applicationStatus: ApplicationStatus {
        switch self {
        case .approve:
            return .finTrustApproved
        case .decline:
            return .finTrustDeclined
        case .needsMoreInfo:
            return .needsMoreInfo
        }
    }
}

struct BorrowerProfileDTO: Codable, Sendable, Equatable {
    let userId: String
    let fullName: String
    let phone: String?
    let version: Int
    let updatedAt: String
}

struct IdentityVerificationDTO: Codable, Sendable, Equatable {
    let status: KycStatus
    let reference: String?
    let verifiedAt: String?
}

struct DemoBankAccountDTO: Codable, Sendable, Equatable, Identifiable {
    let id: String
    let institutionName: String
    let label: String
    let last4: String
    let status: String
    let linked: Bool
    let isPrimary: Bool
}

struct BankDataConsentDTO: Codable, Sendable, Equatable, Identifiable {
    let id: String
    let userId: String
    let purpose: String
    let scope: [String]
    let version: String
    let accepted: Bool
    let acceptedAt: String?
    let recordedAt: String
}

struct BankAccountLinkResultDTO: Codable, Sendable, Equatable {
    let accountId: String
    let status: String
    let isPrimary: Bool
    let consentId: String
    let linkedAt: String
}

struct BankAccountUnlinkResultDTO: Codable, Sendable, Equatable {
    let accountId: String
    let status: String
    let unlinkedAt: String
}

struct BorrowerScoreDTO: Codable, Sendable, Equatable {
    let fhs: Int?
    let readinessStatus: ScoreReadinessStatus
    let recordedAt: String
}

struct AdminDecisionDTO: Codable, Sendable, Equatable {
    let id: String
    let applicationId: String
    let reportId: String?
    let decision: FinTrustDecisionType
    let reason: String
    let actorId: String
    let decidedAt: String
}

struct DisbursementDTO: Codable, Sendable, Equatable {
    let id: String
    let applicationId: String
    let orgId: String
    let status: DisbursementStatus
    let recipientAccountId: String
    let createdAt: String
    let adminDecisionId: String
    let reason: String?
    let deferredReason: String?
    let decidedBy: String?
    let decidedAt: String?
}

struct DemoReceiptDTO: Codable, Sendable, Equatable {
    let id: String
    let reference: String
    let applicationId: String
    let accountId: String
    let amountVnd: Int
    let creditedAt: String
    let balanceAfterVnd: Int
}

struct BorrowerApplicationOutcomeDTO: Codable, Sendable, Equatable {
    let applicationId: String
    let status: ApplicationStatus
    let decision: AdminDecisionDTO?
    let disbursement: DisbursementDTO?
    let receipt: DemoReceiptDTO?
    let balanceVnd: Int?
}

struct FinTrustNotification: Codable, Sendable, Equatable, Identifiable, Hashable {
    let id: String
    let userId: String
    let orgId: String?
    let message: String
    let createdAt: String
    let kind: String?
    let targetId: String?
}

enum FhsTier: Sendable, Equatable {
    case good
    case fair
    case needsAttention

    init(score: Int, scaleMax: Int = 100) {
        let normalizedPercent: Int
        if scaleMax > 100 {
            normalizedPercent = Int((Double(score) / Double(scaleMax)) * 100.0)
        } else {
            normalizedPercent = score
        }
        if normalizedPercent >= 70 {
            self = .good
        } else if normalizedPercent >= 50 {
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

enum KycStatus: String, Codable, Sendable, Equatable {
    case unverified = "UNVERIFIED"
    case verified = "VERIFIED"
    case retryRequired = "RETRY_REQUIRED"

    var labelVi: String {
        switch self {
        case .unverified:
            return "Chưa xác minh"
        case .verified:
            return "Đã xác minh"
        case .retryRequired:
            return "Cần thử lại"
        }
    }
}

struct BorrowerKycRecord: Codable, Sendable, Equatable {
    var status: KycStatus
    var referenceCode: String?
    var verifiedAt: String?
    var note: String?
}

struct BorrowerProfile: Codable, Sendable, Equatable {
    var fullName: String
    var email: String
    var phoneNumber: String
    var occupationSummary: String
    var version: Int? = nil
    var updatedAt: String? = nil

    var normalizedPhoneForAPI: String {
        phoneNumber
            .replacingOccurrences(of: " ", with: "")
            .replacingOccurrences(of: "-", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    var isValidPhoneForAPI: Bool {
        normalizedPhoneForAPI.range(of: #"^\+?[0-9]{8,15}$"#, options: .regularExpression) != nil
    }

    var isComplete: Bool {
        !fullName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty &&
        isValidPhoneForAPI
    }
}

enum BankLinkStatus: String, Codable, Sendable, Equatable {
    case unlinked = "UNLINKED"
    case linked = "LINKED"
    case disconnected = "DISCONNECTED"

    var labelVi: String {
        switch self {
        case .unlinked:
            return "Chưa liên kết"
        case .linked:
            return "Đã liên kết"
        case .disconnected:
            return "Mất kết nối"
        }
    }
}

struct DemoBankAccount: Codable, Sendable, Equatable, Hashable, Identifiable {
    let id: String
    let bankName: String
    let maskedAccountNumber: String
    let accountPurpose: String
    let isIncomePrimarySuggested: Bool
    var isPrimary: Bool
    var demoBalanceVnd: Int
    var hasKnownBalance: Bool = true
    var isLinked: Bool = true
    var status: String = "ACTIVE"

    var displayLabel: String {
        "\(bankName) (\(maskedAccountNumber))"
    }
}

struct BankLinkState: Codable, Sendable, Equatable {
    var status: BankLinkStatus
    var consentAccepted: Bool
    var consentedAt: String?
    var consentId: String? = nil
    var accounts: [DemoBankAccount]
    var disconnectReason: String?

    var primaryAccount: DemoBankAccount? {
        accounts.first { $0.isPrimary } ?? accounts.first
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
    let email: String?
    let emailVerified: Bool
    let expiresAt: String?

    init(
        userId: String,
        displayName: String,
        role: String,
        orgId: String?,
        token: String,
        email: String? = nil,
        emailVerified: Bool = false,
        expiresAt: String? = nil
    ) {
        self.userId = userId
        self.displayName = displayName
        self.role = role
        self.orgId = orgId
        self.token = token
        self.email = email
        self.emailVerified = emailVerified
        self.expiresAt = expiresAt
    }
}

struct V2OrganizationSummary: Codable, Sendable, Equatable {
    let id: String
    let name: String
    let status: String
}

struct V2AuthRegistrationDTO: Codable, Sendable, Equatable {
    let userId: String
    let kind: UserKind
    let role: String
    let organization: V2OrganizationSummary?
}

struct V2AuthSessionDTO: Codable, Sendable, Equatable {
    let userId: String
    let displayName: String
    let role: String
    let organizationId: String?
    let emailVerified: Bool
}

struct V2AuthLoginDTO: Codable, Sendable, Equatable {
    let token: String
    let expiresAt: String
    let session: V2AuthSessionDTO
}

struct SampleBorrowerTile: Codable, Identifiable, Sendable, Equatable {
    let id: String
    let displayName: String
    let email: String
    let password: String?
    let personaNote: String

    init(
        id: String,
        displayName: String,
        email: String,
        password: String? = nil,
        personaNote: String
    ) {
        self.id = id
        self.displayName = displayName
        self.email = email
        self.password = password
        self.personaNote = personaNote
    }
}

enum V2AuthValidator {
    static let gmailPattern = #"^[a-z0-9._%+-]+@gmail\.com$"#

    static func normalizedGmail(_ raw: String) -> String {
        raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }

    static func isValidGmail(_ normalizedEmail: String) -> Bool {
        normalizedEmail.range(of: gmailPattern, options: .regularExpression) != nil
    }

    static func validateLogin(email rawEmail: String, password: String) -> [String: String] {
        var errors: [String: String] = [:]
        let email = normalizedGmail(rawEmail)
        if !isValidGmail(email) {
            errors["email"] = "Chỉ hỗ trợ địa chỉ Gmail hợp lệ (@gmail.com)."
        }
        if password.count < 12 || password.count > 128 {
            errors["password"] = "Mật khẩu FinTrust phải dài từ 12 đến 128 ký tự."
        }
        return errors
    }

    static func validateRegistration(
        displayName rawName: String,
        email rawEmail: String,
        password: String,
        confirmPassword: String? = nil
    ) -> [String: String] {
        var errors = validateLogin(email: rawEmail, password: password)
        let name = rawName.trimmingCharacters(in: .whitespacesAndNewlines)
        if name.count < 2 || name.count > 100 {
            errors["displayName"] = "Họ và tên phải dài từ 2 đến 100 ký tự."
        }
        if let confirmPassword, confirmPassword != password {
            errors["confirmPassword"] = "Mật khẩu xác nhận không khớp."
        }
        return errors
    }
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
    case invalidState = "INVALID_STATE"
    case idempotencyConflict = "IDEMPOTENCY_CONFLICT"
    case termsStale = "TERMS_STALE"
    case preconditionFailed = "PRECONDITION_FAILED"
    case rateLimited = "RATE_LIMITED"
    case temporarilyUnavailable = "TEMPORARILY_UNAVAILABLE"
    case storageError = "STORAGE_ERROR"
    case notImplemented = "NOT_IMPLEMENTED"
    case networkUnavailable = "NETWORK_UNAVAILABLE"
    case unknown = "UNKNOWN"

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        let raw = (try? container.decode(String.self)) ?? "UNKNOWN"
        self = FinTrustErrorCode(rawValue: raw) ?? .unknown
    }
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

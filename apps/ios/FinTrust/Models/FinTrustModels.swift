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

enum RepaymentMethod: String, Codable, Sendable, Equatable, CaseIterable, Identifiable {
    case amortizedFixed = "AMORTIZED_FIXED"
    case equalPrincipal = "EQUAL_PRINCIPAL"

    var id: String { rawValue }

    var labelVi: String {
        switch self {
        case .amortizedFixed:
            return "Trả góp đều theo dư nợ giảm dần"
        case .equalPrincipal:
            return "Gốc đều, lãi giảm dần"
        }
    }

    var shortLabelVi: String {
        switch self {
        case .amortizedFixed:
            return "Trả góp đều"
        case .equalPrincipal:
            return "Gốc đều"
        }
    }
}

struct PackageTerms: Codable, Sendable, Equatable, Hashable {
    let minAmountVnd: Int
    let maxAmountVnd: Int
    let annualRateBps: Int
    let annualInterestPct: Double
    let minTermMonths: Int
    let maxTermMonths: Int
    let minFts: Int?
    let repaymentMethod: RepaymentMethod
    let conditions: [String]

    init(
        minAmountVnd: Int,
        maxAmountVnd: Int,
        annualRateBps: Int,
        annualInterestPct: Double? = nil,
        minTermMonths: Int,
        maxTermMonths: Int,
        minFts: Int?,
        repaymentMethod: RepaymentMethod,
        conditions: [String]
    ) {
        self.minAmountVnd = minAmountVnd
        self.maxAmountVnd = maxAmountVnd
        self.annualRateBps = annualRateBps
        self.annualInterestPct = annualInterestPct ?? (Double(annualRateBps) / 100.0)
        self.minTermMonths = minTermMonths
        self.maxTermMonths = maxTermMonths
        self.minFts = minFts
        self.repaymentMethod = repaymentMethod
        self.conditions = conditions
    }

    private enum CodingKeys: String, CodingKey {
        case minAmountVnd
        case maxAmountVnd
        case annualRateBps
        case annualInterestPct
        case minTermMonths
        case maxTermMonths
        case minFts
        case repaymentMethod
        case conditions
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.minAmountVnd = try c.decode(Int.self, forKey: .minAmountVnd)
        self.maxAmountVnd = try c.decode(Int.self, forKey: .maxAmountVnd)
        let decodedPct = try c.decodeIfPresent(Double.self, forKey: .annualInterestPct)
        let decodedBps = try c.decodeIfPresent(Int.self, forKey: .annualRateBps)
        if let pct = decodedPct {
            self.annualInterestPct = pct
            self.annualRateBps = decodedBps ?? Int((pct * 100.0).rounded())
        } else if let bps = decodedBps {
            self.annualRateBps = bps
            self.annualInterestPct = Double(bps) / 100.0
        } else {
            self.annualRateBps = 0
            self.annualInterestPct = 0
        }
        self.minTermMonths = try c.decode(Int.self, forKey: .minTermMonths)
        self.maxTermMonths = try c.decode(Int.self, forKey: .maxTermMonths)
        self.minFts = try c.decodeIfPresent(Int.self, forKey: .minFts)
        self.repaymentMethod = try c.decodeIfPresent(RepaymentMethod.self, forKey: .repaymentMethod) ?? .amortizedFixed
        self.conditions = Self.decodeConditions(from: c, forKey: .conditions)
    }

    static func decodeConditions<K: CodingKey>(
        from container: KeyedDecodingContainer<K>,
        forKey key: K
    ) -> [String] {
        if let list = try? container.decodeIfPresent([String].self, forKey: key) {
            return list
                .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                .filter { !$0.isEmpty }
        }
        if let raw = try? container.decodeIfPresent(String.self, forKey: key) {
            return raw
                .components(separatedBy: .newlines)
                .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                .filter { !$0.isEmpty }
        }
        return []
    }
}

struct PublicOrganization: Codable, Sendable, Equatable, Hashable, Identifiable {
    let id: String
    let name: String
    let kind: OrganizationKind
    let summary: String
}

struct PublicPackage: Codable, Sendable, Equatable, Hashable, Identifiable {
    let id: String
    let packageVersionId: String
    let versionNumber: Int?
    let status: String?
    let name: String
    let description: String
    let terms: PackageTerms
    let publishedAt: String?
    let expiresAt: String?
    let organization: PublicOrganization

    init(
        id: String,
        packageVersionId: String? = nil,
        versionNumber: Int? = nil,
        status: String? = "PUBLISHED",
        name: String,
        description: String,
        terms: PackageTerms,
        publishedAt: String?,
        expiresAt: String?,
        organization: PublicOrganization
    ) {
        self.id = id
        self.packageVersionId = packageVersionId ?? "\(id)-v1"
        self.versionNumber = versionNumber
        self.status = status
        self.name = name
        self.description = description
        self.terms = terms
        self.publishedAt = publishedAt
        self.expiresAt = expiresAt
        self.organization = organization
    }

    var isPubliclyVisible: Bool {
        guard let status = status?.uppercased(), !status.isEmpty else {
            return true
        }
        return status == "PUBLISHED" || status == "ACTIVE" || status == "OPEN"
    }

    private enum CodingKeys: String, CodingKey {
        case id
        case packageVersionId
        case versionNumber
        case version
        case status
        case name
        case description
        case terms
        case publishedAt
        case expiresAt
        case organization
        case organizationId
        case organizationName
        case organizationKind
        case organizationSummary
        case minAmountVnd
        case maxAmountVnd
        case minTermMonths
        case maxTermMonths
        case annualInterestPct
        case annualRateBps
        case minFts
        case repaymentMethod
        case conditions
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let id = try c.decode(String.self, forKey: .id)
        self.id = id
        self.packageVersionId = try c.decodeIfPresent(String.self, forKey: .packageVersionId) ?? "\(id)-v1"
        self.versionNumber = try c.decodeIfPresent(Int.self, forKey: .versionNumber)
            ?? (try c.decodeIfPresent(Int.self, forKey: .version))
        self.status = try c.decodeIfPresent(String.self, forKey: .status)
        self.name = try c.decode(String.self, forKey: .name)
        self.description = try c.decodeIfPresent(String.self, forKey: .description) ?? ""
        self.publishedAt = try c.decodeIfPresent(String.self, forKey: .publishedAt)
        self.expiresAt = try c.decodeIfPresent(String.self, forKey: .expiresAt)

        if let nestedTerms = try c.decodeIfPresent(PackageTerms.self, forKey: .terms) {
            self.terms = nestedTerms
        } else {
            let minAmount = try c.decode(Int.self, forKey: .minAmountVnd)
            let maxAmount = try c.decode(Int.self, forKey: .maxAmountVnd)
            let minTerm = try c.decode(Int.self, forKey: .minTermMonths)
            let maxTerm = try c.decode(Int.self, forKey: .maxTermMonths)
            let pct = try c.decodeIfPresent(Double.self, forKey: .annualInterestPct)
            let bps = try c.decodeIfPresent(Int.self, forKey: .annualRateBps)
            let resolvedPct = pct ?? (bps.map { Double($0) / 100.0 } ?? 0)
            let resolvedBps = bps ?? Int((resolvedPct * 100.0).rounded())
            let method = try c.decodeIfPresent(RepaymentMethod.self, forKey: .repaymentMethod) ?? .amortizedFixed
            let minFts = try c.decodeIfPresent(Int.self, forKey: .minFts)
            let conditions = PackageTerms.decodeConditions(from: c, forKey: .conditions)
            self.terms = PackageTerms(
                minAmountVnd: minAmount,
                maxAmountVnd: maxAmount,
                annualRateBps: resolvedBps,
                annualInterestPct: resolvedPct,
                minTermMonths: minTerm,
                maxTermMonths: maxTerm,
                minFts: minFts,
                repaymentMethod: method,
                conditions: conditions
            )
        }

        if let nestedOrg = try c.decodeIfPresent(PublicOrganization.self, forKey: .organization) {
            self.organization = nestedOrg
        } else {
            let orgId = try c.decode(String.self, forKey: .organizationId)
            let orgName = try c.decodeIfPresent(String.self, forKey: .organizationName) ?? orgId
            let orgKind = try c.decodeIfPresent(OrganizationKind.self, forKey: .organizationKind) ?? .bank
            let orgSummary = try c.decodeIfPresent(String.self, forKey: .organizationSummary) ?? ""
            self.organization = PublicOrganization(
                id: orgId,
                name: orgName,
                kind: orgKind,
                summary: orgSummary
            )
        }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id)
        try c.encode(packageVersionId, forKey: .packageVersionId)
        try c.encodeIfPresent(versionNumber, forKey: .versionNumber)
        try c.encodeIfPresent(status, forKey: .status)
        try c.encode(name, forKey: .name)
        try c.encode(description, forKey: .description)
        try c.encode(terms, forKey: .terms)
        try c.encodeIfPresent(publishedAt, forKey: .publishedAt)
        try c.encodeIfPresent(expiresAt, forKey: .expiresAt)
        try c.encode(organization, forKey: .organization)
    }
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

extension BorrowerApplication {
    var borrowerStatus: ApplicationStatus {
        // Older responses carried bank state separately from the application status.
        guard status == .approved || status == .finTrustApproved,
              let order = disbursement else { return status }
        switch order.status {
        case .pendingBankConfirmation: return .pendingBankConfirmation
        case .disbursed: return .disbursed
        case .bankDeclined: return .bankDeclined
        }
    }

    var borrowerStatusLabelVi: String {
        let state = borrowerStatus
        if state == .analyzing,
           let label = adjudication?.processingStatus.borrowerStatusLabelVi {
            return label
        }
        return state.labelVi
    }
}

enum ApplicationStatus: String, Codable, Sendable, Equatable, CaseIterable {
    case draft = "DRAFT"
    case submitted = "SUBMITTED"
    case analyzing = "ANALYZING"
    case waitingFinTrustAdmin = "WAITING_FINTRUST_ADMIN"
    case finTrustApproved = "FINTRUST_APPROVED"
    case finTrustDeclined = "FINTRUST_DECLINED"
    case pendingBankConfirmation = "PENDING_BANK_CONFIRMATION"
    case bankDeclined = "BANK_DECLINED"
    case awaitingTermsAcceptance = "AWAITING_TERMS_ACCEPTANCE"
    case termsExpired = "TERMS_EXPIRED"
    case payoutPending = "PAYOUT_PENDING"
    case payoutUnknown = "PAYOUT_UNKNOWN"
    case payoutFailed = "PAYOUT_FAILED"
    case disbursed = "DISBURSED"
    case needsMoreInfo = "NEEDS_MORE_INFO"
    case assessing = "ASSESSING"
    case decisionPending = "DECISION_PENDING"
    case approved = "APPROVED"
    case rejected = "REJECTED"
    case cancelled = "CANCELLED"
    case unknown = "UNKNOWN"

    init(from decoder: Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        switch raw {
        case "EVALUATING", "REPORT_PENDING", "RPC_RETRY": self = .analyzing
        default: self = Self(rawValue: raw) ?? .unknown
        }
    }

    var labelVi: String {
        switch self {
        case .draft:
            return "Bản nháp"
        case .submitted:
            return "Đã nhận hồ sơ"
        case .analyzing:
            return "Đang thẩm định"
        case .waitingFinTrustAdmin:
            return "Chờ FinTrust duyệt"
        case .finTrustApproved:
            return "FinTrust đã duyệt"
        case .finTrustDeclined:
            return "FinTrust từ chối"
        case .pendingBankConfirmation:
            return "Chờ ngân hàng xác nhận"
        case .bankDeclined:
            return "Ngân hàng từ chối"
        case .awaitingTermsAcceptance:
            return "Chờ xác nhận điều khoản"
        case .termsExpired:
            return "Điều khoản hết hạn"
        case .payoutPending:
            return "Đang giải ngân"
        case .payoutUnknown:
            return "Chờ đối soát giải ngân"
        case .payoutFailed:
            return "Cần xử lý giải ngân"
        case .disbursed:
            return "Đã giải ngân"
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
        case .unknown:
            return "Đang cập nhật"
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
            return "Đã giải ngân"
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

enum BlockchainProofStatus: String, Codable, Sendable, Equatable, Hashable {
    case pending = "PENDING"
    case confirmed = "CONFIRMED"
    case failed = "FAILED"

    var labelVi: String {
        switch self {
        case .pending:
            return "Đang xác thực trên Stellar"
        case .confirmed:
            return "Đã xác thực trên Stellar"
        case .failed:
            return "Chưa thể xác thực trên Stellar"
        }
    }
}

struct BlockchainProof: Codable, Sendable, Equatable, Hashable {
    let status: BlockchainProofStatus
    let network: String?
    let contractId: String?
    let txHash: String?
    let confirmedAt: String?

    var normalizedTxHash: String? {
        guard let raw = txHash?.trimmingCharacters(in: .whitespacesAndNewlines),
              raw.count == 64,
              raw.allSatisfy(\.isHexDigit) else {
            return nil
        }
        return raw
    }

    var isTestnet: Bool {
        normalizedNetwork == "testnet"
    }

    var networkLabelVi: String? {
        switch normalizedNetwork {
        case "testnet": return "Stellar Testnet"
        case "local", "localnet", "soroban-local": return "Môi trường cục bộ"
        default: return nil
        }
    }

    var borrowerStatusLabelVi: String {
        if isTestnet {
            if status == .confirmed && normalizedTxHash == nil {
                return "Chờ mã giao dịch Testnet"
            }
            return status.labelVi
        }

        switch status {
        case .pending: return "Đang ghi nhận bằng chứng"
        case .confirmed: return "Đã ghi nhận bằng chứng"
        case .failed: return "Chưa ghi nhận được bằng chứng"
        }
    }

    private var normalizedNetwork: String? {
        network?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }

    /// Only CONFIRMED proofs on Stellar Testnet with a valid 64-character hex txHash expose an Explorer link.
    var explorerURL: URL? {
        guard status == .confirmed,
              isTestnet,
              let hash = normalizedTxHash else {
            return nil
        }
        return URL(string: "https://stellar.expert/explorer/testnet/tx/\(hash)")
    }

    var shortTxHash: String? {
        guard let hash = normalizedTxHash else { return nil }
        return "\(hash.prefix(8))…\(hash.suffix(8))"
    }
}

enum FtsFloorOutcome: String, Codable, Sendable, Equatable, Hashable {
    case belowFloor = "BELOW_FLOOR"
    case meetsFloor = "MEETS_FLOOR"
    case noFloor = "NO_FLOOR"

    var labelVi: String {
        switch self {
        case .belowFloor:
            return "Dưới ngưỡng gói · Xét duyệt thủ công"
        case .meetsFloor:
            return "Đạt ngưỡng gói"
        case .noFloor:
            return "Gói không đặt ngưỡng FTS"
        }
    }
}

struct FtsFloorAssessment: Codable, Sendable, Equatable, Hashable {
    let score: Int?
    let minFts: Int?
    let outcome: FtsFloorOutcome
}

struct BorrowerEligibilityFloorDTO: Codable, Sendable, Equatable, Hashable {
    let score: Int
    let minFts: Int
    let meetsFloor: Bool
}

struct BorrowerEligibilityDTO: Codable, Sendable, Equatable, Hashable {
    let canSubmit: Bool
    let code: String?
    let message: String?
    let floor: BorrowerEligibilityFloorDTO?
}

enum LendingProcessingStatus: String, Codable, Sendable, Equatable, Hashable {
    case queued = "QUEUED"
    case evaluating = "EVALUATING"
    case dataRequired = "DATA_REQUIRED"
    case rpcRetry = "RPC_RETRY"
    case reportPending = "REPORT_PENDING"
    case complete = "COMPLETE"
    case unknown = "UNKNOWN"

    init(from decoder: Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = Self(rawValue: raw) ?? .unknown
    }

    var borrowerStatusLabelVi: String? {
        switch self {
        case .evaluating: return "Smart Contract đang kiểm tra"
        case .reportPending: return "Đang hoàn tất báo cáo"
        case .rpcRetry: return "Đang đồng bộ kết quả"
        default: return nil
        }
    }

    var borrowerHintVi: String? {
        switch self {
        case .queued:
            return "Hồ sơ đang chờ bước kiểm tra điều kiện vay."
        case .evaluating:
            return "Smart Contract đang kiểm tra hồ sơ theo điều kiện của gói vay."
        case .dataRequired:
            return "Hồ sơ đang chờ bổ sung dữ liệu đối chiếu từ ngân hàng."
        case .rpcRetry:
            return "Đang đồng bộ kết quả phân tích, vui lòng đợi và thử làm mới sau ít phút."
        case .reportPending:
            return "Đang hoàn tất báo cáo phân tích hồ sơ."
        case .complete, .unknown:
            return nil
        }
    }
}

enum LendingAdjudicationOutcome: String, Codable, Sendable, Equatable, Hashable {
    case contractPass = "CONTRACT_PASS"
    case contractFail = "CONTRACT_FAIL"
    case floorNotMet = "FLOOR_NOT_MET"
    case dataRequired = "DATA_REQUIRED"
    case unknown = "UNKNOWN"

    init(from decoder: Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = Self(rawValue: raw) ?? .unknown
    }
}

struct LendingAdjudicationDTO: Codable, Sendable, Equatable, Hashable {
    let processingStatus: LendingProcessingStatus
    let outcome: LendingAdjudicationOutcome?
    let source: String?
    let policyId: String?
    let policyVersion: Int?
    let borrowerRevision: Int?
    let assessedAt: String?
}

struct LendingDecisionDTO: Codable, Sendable, Equatable, Hashable {
    let stage: String
    let decision: String
    let source: String
    let actorId: String?
    let reason: String?
    let decidedAt: String
}

struct LendingDecisionsDTO: Codable, Sendable, Equatable, Hashable {
    let fintrust: LendingDecisionDTO?
    let bank: LendingDecisionDTO?
}

enum LendingPayoutStatus: String, Codable, Sendable, Equatable, Hashable {
    case pending = "PENDING"
    case sent = "SENT"
    case unknown = "UNKNOWN"
    case failed = "FAILED"
    case cancelled = "CANCELLED"
    case success = "SUCCESS"

    var labelVi: String {
        switch self {
        case .pending, .sent: return "Đợi giải ngân"
        case .unknown: return "Đang đối soát"
        case .failed, .cancelled: return "Giải ngân chưa thành công"
        case .success: return "Đã giải ngân"
        }
    }
}

struct LendingPayoutDTO: Codable, Sendable, Equatable, Hashable {
    let id: String?
    let status: LendingPayoutStatus
    let amountVnd: Int
    let confirmedAt: String?

    init(id: String? = nil, status: LendingPayoutStatus, amountVnd: Int, confirmedAt: String?) {
        self.id = id
        self.status = status
        self.amountVnd = amountVnd
        self.confirmedAt = confirmedAt
    }
}

struct LendingApplicationLoanDTO: Codable, Sendable, Equatable {
    let id: String
}

struct V2ApplicationDTO: Codable, Sendable, Equatable {
    let id: String
    let organizationId: String
    let packageId: String
    let packageVersionId: String
    let amountVnd: Int
    let termMonths: Int
    let status: ApplicationStatus
    let submittedAt: String?
    let publicReason: String?
    let blockchainProof: BlockchainProof?
    let ftsFloorAssessment: FtsFloorAssessment?
    let adjudication: LendingAdjudicationDTO?
    let decisions: LendingDecisionsDTO?
    let disbursementMode: String?
    let payout: LendingPayoutDTO?
    let loanId: String?
    let loan: LendingApplicationLoanDTO?
    let updatedAt: String?

    init(
        id: String,
        organizationId: String,
        packageId: String,
        packageVersionId: String,
        amountVnd: Int,
        termMonths: Int,
        status: ApplicationStatus,
        submittedAt: String?,
        publicReason: String?,
        blockchainProof: BlockchainProof? = nil,
        ftsFloorAssessment: FtsFloorAssessment? = nil,
        adjudication: LendingAdjudicationDTO? = nil,
        decisions: LendingDecisionsDTO? = nil,
        disbursementMode: String? = nil,
        payout: LendingPayoutDTO? = nil,
        loanId: String? = nil,
        loan: LendingApplicationLoanDTO? = nil,
        updatedAt: String? = nil
    ) {
        self.id = id
        self.organizationId = organizationId
        self.packageId = packageId
        self.packageVersionId = packageVersionId
        self.amountVnd = amountVnd
        self.termMonths = termMonths
        self.status = status
        self.submittedAt = submittedAt
        self.publicReason = publicReason
        self.blockchainProof = blockchainProof
        self.ftsFloorAssessment = ftsFloorAssessment
        self.adjudication = adjudication
        self.decisions = decisions
        self.disbursementMode = disbursementMode
        self.payout = payout
        self.loanId = loanId
        self.loan = loan
        self.updatedAt = updatedAt
    }
}

struct V2ReceiptDTO: Codable, Sendable, Equatable {
    let applicationId: String
    let reference: String
    let amountVnd: Int
    let accountMask: String
    let payoutAccountId: String?
    let confirmedAt: String
    let simulation: Bool
}

struct V2LoanTermsDTO: Codable, Sendable, Equatable {
    let id: String
    let version: Int
    let amountVnd: Int
    let termMonths: Int
    let annualInterestPct: Double
    let accountMask: String
    let expiresAt: String
    let acceptedAt: String?

    init(
        id: String,
        version: Int,
        amountVnd: Int,
        termMonths: Int,
        annualInterestPct: Double,
        accountMask: String,
        expiresAt: String,
        acceptedAt: String? = nil
    ) {
        self.id = id
        self.version = version
        self.amountVnd = amountVnd
        self.termMonths = termMonths
        self.annualInterestPct = annualInterestPct
        self.accountMask = accountMask
        self.expiresAt = expiresAt
        self.acceptedAt = acceptedAt
    }
}

struct V2DisbursementSummaryDTO: Decodable {
    let totalDisbursedVnd: Int
}

struct V2ApplicationDetailDTO: Codable, Sendable, Equatable {
    let application: V2ApplicationDTO
    let receipt: V2ReceiptDTO?
}

struct BorrowerApplication: Codable, Sendable, Equatable, Hashable, Identifiable {
    let id: String
    let orgId: String
    let organizationName: String?
    let packageId: String
    let packageVersionId: String?
    let packageName: String
    let borrowerUserId: String
    let borrowerLabel: String
    let requestedAmountVnd: Int
    let termMonths: Int
    let termsSnapshot: PackageTerms
    let status: ApplicationStatus
    let submittedAt: String
    let requestId: String?
    let publicReason: String?
    let lockedPayoutAccountId: String?
    let lockedPayoutAccountLabel: String?
    let aiReportVersion: String?
    let adminDecision: FinTrustAdminDecision?
    let disbursement: DisbursementOrder?
    let blockchainProof: BlockchainProof?
    let ftsFloorAssessment: FtsFloorAssessment?
    let adjudication: LendingAdjudicationDTO?
    let decisions: LendingDecisionsDTO?
    let disbursementMode: String?
    let payout: LendingPayoutDTO?
    let loanId: String?
    let updatedAt: String?

    init(
        id: String,
        orgId: String,
        organizationName: String?,
        packageId: String,
        packageVersionId: String? = nil,
        packageName: String,
        borrowerUserId: String,
        borrowerLabel: String,
        requestedAmountVnd: Int,
        termMonths: Int,
        termsSnapshot: PackageTerms,
        status: ApplicationStatus,
        submittedAt: String,
        requestId: String?,
        publicReason: String? = nil,
        lockedPayoutAccountId: String? = nil,
        lockedPayoutAccountLabel: String? = nil,
        aiReportVersion: String? = nil,
        adminDecision: FinTrustAdminDecision? = nil,
        disbursement: DisbursementOrder? = nil,
        blockchainProof: BlockchainProof? = nil,
        ftsFloorAssessment: FtsFloorAssessment? = nil,
        adjudication: LendingAdjudicationDTO? = nil,
        decisions: LendingDecisionsDTO? = nil,
        disbursementMode: String? = nil,
        payout: LendingPayoutDTO? = nil,
        loanId: String? = nil,
        updatedAt: String? = nil
    ) {
        self.id = id
        self.orgId = orgId
        self.organizationName = organizationName
        self.packageId = packageId
        self.packageVersionId = packageVersionId
        self.packageName = packageName
        self.borrowerUserId = borrowerUserId
        self.borrowerLabel = borrowerLabel
        self.requestedAmountVnd = requestedAmountVnd
        self.termMonths = termMonths
        self.termsSnapshot = termsSnapshot
        self.status = status
        self.submittedAt = submittedAt
        self.requestId = requestId
        self.publicReason = publicReason
        self.lockedPayoutAccountId = lockedPayoutAccountId
        self.lockedPayoutAccountLabel = lockedPayoutAccountLabel
        self.aiReportVersion = aiReportVersion
        self.adminDecision = adminDecision
        self.disbursement = disbursement
        self.blockchainProof = blockchainProof
        self.ftsFloorAssessment = ftsFloorAssessment
        self.adjudication = adjudication
        self.decisions = decisions
        self.disbursementMode = disbursementMode
        self.payout = payout
        self.loanId = loanId
        self.updatedAt = updatedAt
    }
}

// MARK: - Lending Demo Loans, Installments & AutoPay (BE-05 / IOS-02)

enum LoanStatus: String, Codable, Sendable, Equatable, Hashable {
    case active = "ACTIVE"
    case settled = "SETTLED"

    var labelVi: String {
        switch self {
        case .active: return "Đang vay"
        case .settled: return "Đã tất toán"
        }
    }
}

enum AutopayStatus: String, Codable, Sendable, Equatable, Hashable {
    case free = "FREE"
    case pending = "PENDING"
    case active = "ACTIVE"
    case cancelled = "CANCELLED"

    var labelVi: String {
        switch self {
        case .free: return "Miễn phí · Trả thủ công"
        case .pending: return "Đang kích hoạt AutoPay"
        case .active: return "AutoPay đang hoạt động"
        case .cancelled: return "Đã hủy AutoPay"
        }
    }
}

enum AutopayFeeStatus: String, Codable, Sendable, Equatable, Hashable {
    case pending = "PENDING"
    case unknown = "UNKNOWN"
    case failed = "FAILED"
    case insufficientFunds = "INSUFFICIENT_FUNDS"
    case success = "SUCCESS"

    init(from decoder: Decoder) throws {
        let raw = (try? decoder.singleValueContainer().decode(String.self)) ?? "UNKNOWN"
        self = AutopayFeeStatus(rawValue: raw) ?? .unknown
    }

    var labelVi: String {
        switch self {
        case .pending: return "Đang xử lý phí"
        case .unknown: return "Đang đối soát phí"
        case .failed: return "Thu phí chưa thành công"
        case .insufficientFunds: return "Tài khoản không đủ số dư thanh toán phí 19.000 ₫"
        case .success: return "Đã thanh toán phí 19.000 ₫"
        }
    }
}

struct BorrowerLoanDTO: Codable, Sendable, Equatable, Hashable, Identifiable {
    let id: String
    let applicationId: String
    let packageVersionId: String
    let status: LoanStatus
    let amountVnd: Int
    let outstandingPrincipalVnd: Int
    let nextDueOn: String?
    let autopayStatus: AutopayStatus
    let disbursedAt: String
    let settledAt: String?
    let packageName: String?
    let organizationName: String?
    let termMonths: Int?
    let annualInterestPct: Double?
    let installmentCount: Int?
    let paidCount: Int?

    private enum CodingKeys: String, CodingKey {
        case id, applicationId, packageVersionId, status
        case amountVnd, principalVnd, outstandingPrincipalVnd
        case nextDueOn, nextDueDate
        case autopayStatus, disbursedAt, settledAt
        case packageName, organizationName
        case termMonths, annualInterestPct, installmentCount, paidCount
    }

    init(
        id: String,
        applicationId: String,
        packageVersionId: String,
        status: LoanStatus,
        amountVnd: Int,
        outstandingPrincipalVnd: Int,
        nextDueOn: String?,
        autopayStatus: AutopayStatus,
        disbursedAt: String,
        settledAt: String?,
        packageName: String? = nil,
        organizationName: String? = nil,
        termMonths: Int? = nil,
        annualInterestPct: Double? = nil,
        installmentCount: Int? = nil,
        paidCount: Int? = nil
    ) {
        self.id = id
        self.applicationId = applicationId
        self.packageVersionId = packageVersionId
        self.status = status
        self.amountVnd = amountVnd
        self.outstandingPrincipalVnd = outstandingPrincipalVnd
        self.nextDueOn = nextDueOn
        self.autopayStatus = autopayStatus
        self.disbursedAt = disbursedAt
        self.settledAt = settledAt
        self.packageName = packageName
        self.organizationName = organizationName
        self.termMonths = termMonths
        self.annualInterestPct = annualInterestPct
        self.installmentCount = installmentCount
        self.paidCount = paidCount
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.id = try c.decode(String.self, forKey: .id)
        self.applicationId = try c.decode(String.self, forKey: .applicationId)
        self.packageVersionId = try c.decode(String.self, forKey: .packageVersionId)
        self.status = try c.decode(LoanStatus.self, forKey: .status)
        if let amount = try c.decodeIfPresent(Int.self, forKey: .amountVnd) {
            self.amountVnd = amount
        } else {
            self.amountVnd = try c.decode(Int.self, forKey: .principalVnd)
        }
        self.outstandingPrincipalVnd = try c.decode(Int.self, forKey: .outstandingPrincipalVnd)
        self.nextDueOn = try c.decodeIfPresent(String.self, forKey: .nextDueOn)
            ?? (try c.decodeIfPresent(String.self, forKey: .nextDueDate))
        self.autopayStatus = try c.decodeIfPresent(AutopayStatus.self, forKey: .autopayStatus) ?? .free
        self.disbursedAt = try c.decode(String.self, forKey: .disbursedAt)
        self.settledAt = try c.decodeIfPresent(String.self, forKey: .settledAt)
        self.packageName = try c.decodeIfPresent(String.self, forKey: .packageName)
        self.organizationName = try c.decodeIfPresent(String.self, forKey: .organizationName)
        self.termMonths = try c.decodeIfPresent(Int.self, forKey: .termMonths)
        self.annualInterestPct = try c.decodeIfPresent(Double.self, forKey: .annualInterestPct)
        self.installmentCount = try c.decodeIfPresent(Int.self, forKey: .installmentCount)
        self.paidCount = try c.decodeIfPresent(Int.self, forKey: .paidCount)
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id)
        try c.encode(applicationId, forKey: .applicationId)
        try c.encode(packageVersionId, forKey: .packageVersionId)
        try c.encode(status, forKey: .status)
        try c.encode(amountVnd, forKey: .amountVnd)
        try c.encode(outstandingPrincipalVnd, forKey: .outstandingPrincipalVnd)
        try c.encodeIfPresent(nextDueOn, forKey: .nextDueOn)
        try c.encode(autopayStatus, forKey: .autopayStatus)
        try c.encode(disbursedAt, forKey: .disbursedAt)
        try c.encodeIfPresent(settledAt, forKey: .settledAt)
        try c.encodeIfPresent(packageName, forKey: .packageName)
        try c.encodeIfPresent(organizationName, forKey: .organizationName)
        try c.encodeIfPresent(termMonths, forKey: .termMonths)
        try c.encodeIfPresent(annualInterestPct, forKey: .annualInterestPct)
        try c.encodeIfPresent(installmentCount, forKey: .installmentCount)
        try c.encodeIfPresent(paidCount, forKey: .paidCount)
    }
}

struct BorrowerLoanDetailEnvelopeDTO: Decodable, Sendable, Equatable {
    let loan: BorrowerLoanDTO
    let installments: [LoanInstallmentDTO]?

    private enum CodingKeys: String, CodingKey {
        case loan
        case installments
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        if let nested = try c.decodeIfPresent(BorrowerLoanDTO.self, forKey: .loan) {
            self.loan = nested
        } else {
            self.loan = try BorrowerLoanDTO(from: decoder)
        }
        self.installments = try c.decodeIfPresent([LoanInstallmentDTO].self, forKey: .installments)
    }
}

enum InstallmentStatus: String, Codable, Sendable, Equatable, Hashable {
    case due = "DUE"
    case overdue = "OVERDUE"
    case paid = "PAID"

    var labelVi: String {
        switch self {
        case .due: return "Đến hạn"
        case .overdue: return "Quá hạn"
        case .paid: return "Đã thanh toán"
        }
    }
}

enum PaymentProcessingStatus: String, Codable, Sendable, Equatable, Hashable {
    case pending = "PENDING"
    case unknown = "UNKNOWN"
    case failed = "FAILED"
    case insufficientFunds = "INSUFFICIENT_FUNDS"
    case success = "SUCCESS"

    init(from decoder: Decoder) throws {
        let raw = (try? decoder.singleValueContainer().decode(String.self)) ?? "UNKNOWN"
        self = PaymentProcessingStatus(rawValue: raw) ?? .unknown
    }

    var labelVi: String {
        switch self {
        case .pending: return "Đang xử lý thanh toán"
        case .unknown: return "Đang đối soát giao dịch"
        case .failed: return "Thanh toán chưa thành công"
        case .insufficientFunds: return "Tài khoản không đủ số dư"
        case .success: return "Thanh toán thành công"
        }
    }
}

enum PaymentMethod: String, Codable, Sendable, Equatable, Hashable {
    case manual = "MANUAL"
    case autopay = "AUTOPAY"

    init(from decoder: Decoder) throws {
        let raw = (try? decoder.singleValueContainer().decode(String.self)) ?? "MANUAL"
        self = PaymentMethod(rawValue: raw) ?? .manual
    }

    var labelVi: String {
        switch self {
        case .manual: return "Trả thủ công"
        case .autopay: return "AutoPay"
        }
    }
}

struct InstallmentPaymentReceiptDTO: Codable, Sendable, Equatable, Hashable {
    let reference: String
    let confirmedAt: String
    let amountVnd: Int
    let simulation: Bool
}

struct InstallmentPaymentDTO: Codable, Sendable, Equatable, Hashable, Identifiable {
    let id: String
    let installmentId: String
    let status: PaymentProcessingStatus
    let amountVnd: Int
    let method: PaymentMethod
    let receipt: InstallmentPaymentReceiptDTO?
    let failureCode: String?

    private enum CodingKeys: String, CodingKey {
        case id, installmentId, status, amountVnd, method, kind, receipt, failureCode
    }

    init(
        id: String,
        installmentId: String,
        status: PaymentProcessingStatus,
        amountVnd: Int,
        method: PaymentMethod,
        receipt: InstallmentPaymentReceiptDTO?,
        failureCode: String? = nil
    ) {
        self.id = id
        self.installmentId = installmentId
        self.status = status
        self.amountVnd = amountVnd
        self.method = method
        self.receipt = receipt
        self.failureCode = failureCode
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.id = try c.decode(String.self, forKey: .id)
        self.installmentId = try c.decode(String.self, forKey: .installmentId)
        self.status = try c.decode(PaymentProcessingStatus.self, forKey: .status)
        self.amountVnd = try c.decode(Int.self, forKey: .amountVnd)
        self.method = try c.decodeIfPresent(PaymentMethod.self, forKey: .method)
            ?? (try c.decodeIfPresent(PaymentMethod.self, forKey: .kind))
            ?? .manual
        self.receipt = try c.decodeIfPresent(InstallmentPaymentReceiptDTO.self, forKey: .receipt)
        self.failureCode = try c.decodeIfPresent(String.self, forKey: .failureCode)
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id)
        try c.encode(installmentId, forKey: .installmentId)
        try c.encode(status, forKey: .status)
        try c.encode(amountVnd, forKey: .amountVnd)
        try c.encode(method, forKey: .method)
        try c.encodeIfPresent(receipt, forKey: .receipt)
        try c.encodeIfPresent(failureCode, forKey: .failureCode)
    }
}

struct InstallmentPaymentResponseEnvelopeDTO: Decodable, Sendable, Equatable {
    let payment: InstallmentPaymentDTO
    let installment: LoanInstallmentDTO?
    let loanStatus: LoanStatus?

    private enum CodingKeys: String, CodingKey {
        case payment, installment, loanStatus
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        if let nested = try c.decodeIfPresent(InstallmentPaymentDTO.self, forKey: .payment) {
            self.payment = nested
        } else {
            self.payment = try InstallmentPaymentDTO(from: decoder)
        }
        self.installment = try c.decodeIfPresent(LoanInstallmentDTO.self, forKey: .installment)
        self.loanStatus = try c.decodeIfPresent(LoanStatus.self, forKey: .loanStatus)
    }
}

struct LoanInstallmentDTO: Codable, Sendable, Equatable, Hashable, Identifiable {
    let id: String
    let loanId: String
    let sequence: Int
    let dueOn: String
    let amountVnd: Int
    let principalVnd: Int
    let interestVnd: Int
    let status: InstallmentStatus
    let paidAt: String?
    let payment: InstallmentPaymentDTO?
    let overdueDays: Int?
    let paidAmountVnd: Int?

    private enum CodingKeys: String, CodingKey {
        case id, loanId
        case sequence, installmentNo
        case dueOn, dueDate
        case amountVnd, principalVnd, interestVnd
        case status, paidAt, payment, overdueDays, paidAmountVnd
    }

    init(
        id: String,
        loanId: String,
        sequence: Int,
        dueOn: String,
        amountVnd: Int,
        principalVnd: Int,
        interestVnd: Int,
        status: InstallmentStatus,
        paidAt: String?,
        payment: InstallmentPaymentDTO?,
        overdueDays: Int? = nil,
        paidAmountVnd: Int? = nil
    ) {
        self.id = id
        self.loanId = loanId
        self.sequence = sequence
        self.dueOn = dueOn
        self.amountVnd = amountVnd
        self.principalVnd = principalVnd
        self.interestVnd = interestVnd
        self.status = status
        self.paidAt = paidAt
        self.payment = payment
        self.overdueDays = overdueDays
        self.paidAmountVnd = paidAmountVnd
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.id = try c.decode(String.self, forKey: .id)
        self.loanId = try c.decode(String.self, forKey: .loanId)
        if let seq = try c.decodeIfPresent(Int.self, forKey: .sequence) {
            self.sequence = seq
        } else {
            self.sequence = try c.decode(Int.self, forKey: .installmentNo)
        }
        if let due = try c.decodeIfPresent(String.self, forKey: .dueOn) {
            self.dueOn = due
        } else {
            self.dueOn = try c.decode(String.self, forKey: .dueDate)
        }
        self.amountVnd = try c.decode(Int.self, forKey: .amountVnd)
        self.principalVnd = try c.decode(Int.self, forKey: .principalVnd)
        self.interestVnd = try c.decode(Int.self, forKey: .interestVnd)
        self.status = try c.decode(InstallmentStatus.self, forKey: .status)
        self.paidAt = try c.decodeIfPresent(String.self, forKey: .paidAt)
        self.payment = try c.decodeIfPresent(InstallmentPaymentDTO.self, forKey: .payment)
        self.overdueDays = try c.decodeIfPresent(Int.self, forKey: .overdueDays)
        self.paidAmountVnd = try c.decodeIfPresent(Int.self, forKey: .paidAmountVnd)
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id)
        try c.encode(loanId, forKey: .loanId)
        try c.encode(sequence, forKey: .sequence)
        try c.encode(dueOn, forKey: .dueOn)
        try c.encode(amountVnd, forKey: .amountVnd)
        try c.encode(principalVnd, forKey: .principalVnd)
        try c.encode(interestVnd, forKey: .interestVnd)
        try c.encode(status, forKey: .status)
        try c.encodeIfPresent(paidAt, forKey: .paidAt)
        try c.encodeIfPresent(payment, forKey: .payment)
        try c.encodeIfPresent(overdueDays, forKey: .overdueDays)
        try c.encodeIfPresent(paidAmountVnd, forKey: .paidAmountVnd)
    }
}

struct LoanAutopayDTO: Codable, Sendable, Equatable, Hashable {
    let loanId: String
    let status: AutopayStatus
    let feeVnd: Int
    let feeStatus: AutopayFeeStatus?
    let authorizationVersion: String?
    let authorizedAt: String?
    let cancelledAt: String?

    init(
        loanId: String,
        status: AutopayStatus,
        feeVnd: Int,
        feeStatus: AutopayFeeStatus?,
        authorizationVersion: String?,
        authorizedAt: String?,
        cancelledAt: String? = nil
    ) {
        self.loanId = loanId
        self.status = status
        self.feeVnd = feeVnd
        self.feeStatus = feeStatus
        self.authorizationVersion = authorizationVersion
        self.authorizedAt = authorizedAt
        self.cancelledAt = cancelledAt
    }
}

struct LoanRoute: Hashable, Sendable {
    let loanId: String
    let highlightedInstallmentId: String?

    init(loanId: String, highlightedInstallmentId: String? = nil) {
        self.loanId = loanId
        self.highlightedInstallmentId = highlightedInstallmentId
    }
}

struct FtsComponents: Codable, Sendable, Equatable {
    let cashFlow: Int?
    let repaymentCapacity: Int?
    let savings: Int?
    let reserve: Int?
    let incomeStability: Int?
}

struct BorrowerAssessment: Codable, Sendable, Equatable {
    let fts: Int?
    let readinessStatus: ScoreReadinessStatus?
    let mockInsight: String
    let recordedAt: String?
    let engineSource: String?
    let modelVersion: String?
    let alreadyCalculated: Bool?
    let borrowerRevision: Int?
    let components: FtsComponents?
    let requiresConsentRefresh: Bool?

    init(
        fts: Int?,
        readinessStatus: ScoreReadinessStatus? = nil,
        mockInsight: String,
        recordedAt: String?,
        engineSource: String? = nil,
        modelVersion: String? = nil,
        alreadyCalculated: Bool? = nil,
        borrowerRevision: Int? = nil,
        components: FtsComponents? = nil,
        requiresConsentRefresh: Bool? = nil
    ) {
        self.fts = fts
        self.readinessStatus = readinessStatus
        self.mockInsight = mockInsight
        self.recordedAt = recordedAt
        self.engineSource = engineSource
        self.modelVersion = modelVersion
        self.alreadyCalculated = alreadyCalculated
        self.borrowerRevision = borrowerRevision
        self.components = components
        self.requiresConsentRefresh = requiresConsentRefresh
    }
}

enum ScoreReadinessStatus: String, Codable, Sendable, Equatable {
    case notLinked = "NOT_LINKED"
    case pending = "PENDING"
    case ready = "READY"
    case incomplete = "INCOMPLETE"
    case insufficientData = "INSUFFICIENT_DATA"

    var labelVi: String {
        switch self {
        case .notLinked:
            return "Chưa liên kết ngân hàng"
        case .pending:
            return "Chưa tính điểm"
        case .ready:
            return "Sẵn sàng đánh giá"
        case .incomplete:
            return "Chưa đủ bước sẵn sàng"
        case .insufficientData:
            return "Chưa đủ dữ liệu"
        }
    }
}

enum ConsentStatus: String, Codable, Sendable, Equatable {
    case missing = "MISSING"
    case active = "ACTIVE"
    case expired = "EXPIRED"
    case revoked = "REVOKED"

    var labelVi: String {
        switch self {
        case .missing:
            return "Chưa đồng ý"
        case .active:
            return "Đã đồng ý"
        case .expired:
            return "Đã hết hạn"
        case .revoked:
            return "Đã thu hồi"
        }
    }
}

enum OnboardingSyncStatus: String, Codable, Sendable, Equatable {
    case notSynced = "NOT_SYNCED"
    case synced = "SYNCED"

    var labelVi: String {
        switch self {
        case .notSynced:
            return "Chưa đồng bộ dữ liệu"
        case .synced:
            return "Đã đồng bộ dữ liệu"
        }
    }
}

struct V2BankAccountDTO: Codable, Sendable, Equatable, Identifiable {
    let id: String
    let label: String
    let accountMask: String
    let linked: Bool
    let primary: Bool
}

struct V2OnboardingDTO: Codable, Sendable, Equatable {
    let identityStatus: KycStatus
    let consentStatus: ConsentStatus
    let syncStatus: OnboardingSyncStatus?
    let accounts: [V2BankAccountDTO]
}

struct V2ConsentCreatedDTO: Codable, Sendable, Equatable {
    let id: String
    let expiresAt: String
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
    let userId: String?
    let fullName: String?
    let dateOfBirth: String?
    let phone: String?
    let occupationSummary: String?
    let version: Int?
    let profileVersion: Int?
    let updatedAt: String?

    var effectiveVersion: Int {
        profileVersion ?? version ?? 0
    }

    init(
        userId: String? = nil,
        fullName: String? = nil,
        dateOfBirth: String? = nil,
        phone: String? = nil,
        occupationSummary: String? = nil,
        version: Int? = nil,
        profileVersion: Int? = nil,
        updatedAt: String? = nil
    ) {
        self.userId = userId
        self.fullName = fullName
        self.dateOfBirth = dateOfBirth
        self.phone = phone
        self.occupationSummary = occupationSummary
        self.version = version
        self.profileVersion = profileVersion
        self.updatedAt = updatedAt
    }
}

enum IdentityCardSide: String, Codable, Sendable, Equatable, CaseIterable {
    case front = "front"
    case back = "back"

    var labelVi: String {
        switch self {
        case .front: return "Mặt trước"
        case .back: return "Mặt sau"
        }
    }
}

struct IdentityVerificationPreview: Codable, Sendable, Equatable {
    let fullName: String
    let dateOfBirth: String
    let sampleIdentityNumber: String

    init(
        fullName: String,
        dateOfBirth: String,
        sampleIdentityNumber: String
    ) {
        self.fullName = fullName
        self.dateOfBirth = dateOfBirth
        self.sampleIdentityNumber = sampleIdentityNumber
    }
}

struct IdentityVerificationSession: Codable, Sendable, Equatable {
    let id: String
    let profileVersion: Int
    var status: String
    var frontCaptured: Bool
    var backCaptured: Bool
    var preview: IdentityVerificationPreview?
    let expiresAt: String?
    let verifiedAt: String?
}

struct IdentityStatusDTO: Codable, Sendable, Equatable {
    let identityStatus: KycStatus
    let verifiedAt: String?
    let session: IdentityVerificationSession?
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
    let fts: Int?
    let readinessStatus: ScoreReadinessStatus
    let recordedAt: String?
    let band: String?
    let snapshotId: String?
    let modelVersion: String?
    let assessmentId: String?
    let engineSource: String?
    let borrowerRevision: Int?
    let components: FtsComponents?
    let requiresConsentRefresh: Bool?

    private enum CodingKeys: String, CodingKey {
        case score
        case readiness
        case assessedAt
        case band
        case snapshotId
        case modelVersion
        case assessmentId
        case engineSource
        case borrowerRevision
        case components
        case requiresConsentRefresh
        case fts
        case readinessStatus
        case recordedAt
    }

    init(
        fts: Int?,
        readinessStatus: ScoreReadinessStatus,
        recordedAt: String?,
        band: String? = nil,
        snapshotId: String? = nil,
        modelVersion: String? = nil,
        assessmentId: String? = nil,
        engineSource: String? = nil,
        borrowerRevision: Int? = nil,
        components: FtsComponents? = nil,
        requiresConsentRefresh: Bool? = nil
    ) {
        self.fts = fts
        self.readinessStatus = readinessStatus
        self.recordedAt = recordedAt
        self.band = band
        self.snapshotId = snapshotId
        self.modelVersion = modelVersion
        self.assessmentId = assessmentId
        self.engineSource = engineSource
        self.borrowerRevision = borrowerRevision
        self.components = components
        self.requiresConsentRefresh = requiresConsentRefresh
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        if let scoreDouble = try c.decodeIfPresent(Double.self, forKey: .score) {
            self.fts = Int(scoreDouble.rounded())
        } else {
            self.fts = try c.decodeIfPresent(Int.self, forKey: .fts)
        }
        self.readinessStatus = try c.decodeIfPresent(ScoreReadinessStatus.self, forKey: .readiness)
            ?? (try c.decodeIfPresent(ScoreReadinessStatus.self, forKey: .readinessStatus))
            ?? .pending
        self.recordedAt = try c.decodeIfPresent(String.self, forKey: .assessedAt)
            ?? (try c.decodeIfPresent(String.self, forKey: .recordedAt))
        self.band = try c.decodeIfPresent(String.self, forKey: .band)
        self.snapshotId = try c.decodeIfPresent(String.self, forKey: .snapshotId)
        self.modelVersion = try c.decodeIfPresent(String.self, forKey: .modelVersion)
        self.assessmentId = try c.decodeIfPresent(String.self, forKey: .assessmentId)
        self.engineSource = try c.decodeIfPresent(String.self, forKey: .engineSource)
        self.borrowerRevision = try c.decodeIfPresent(Int.self, forKey: .borrowerRevision)
        self.components = try c.decodeIfPresent(FtsComponents.self, forKey: .components)
        self.requiresConsentRefresh = try c.decodeIfPresent(Bool.self, forKey: .requiresConsentRefresh)
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encodeIfPresent(fts, forKey: .score)
        try c.encode(readinessStatus, forKey: .readiness)
        try c.encodeIfPresent(recordedAt, forKey: .assessedAt)
        try c.encodeIfPresent(band, forKey: .band)
        try c.encodeIfPresent(snapshotId, forKey: .snapshotId)
        try c.encodeIfPresent(modelVersion, forKey: .modelVersion)
        try c.encodeIfPresent(assessmentId, forKey: .assessmentId)
        try c.encodeIfPresent(engineSource, forKey: .engineSource)
        try c.encodeIfPresent(borrowerRevision, forKey: .borrowerRevision)
        try c.encodeIfPresent(components, forKey: .components)
        try c.encodeIfPresent(requiresConsentRefresh, forKey: .requiresConsentRefresh)
    }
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
    let loanId: String?
    let installmentId: String?
    var readAt: String? = nil

    init(
        id: String,
        userId: String,
        orgId: String?,
        message: String,
        createdAt: String,
        kind: String?,
        targetId: String?,
        loanId: String? = nil,
        installmentId: String? = nil,
        readAt: String? = nil
    ) {
        self.id = id
        self.userId = userId
        self.orgId = orgId
        self.message = message
        self.createdAt = createdAt
        self.kind = kind
        self.targetId = targetId
        self.loanId = loanId
        self.installmentId = installmentId
        self.readAt = readAt
    }
}

struct V2InboxItem: Decodable, Sendable {
    let id: String
    let applicationId: String?
    let loanId: String?
    let installmentId: String?
    let event: String
    let reminderCode: String?
    let businessDay: String?
    let message: String?
    let createdAt: String
    let readAt: String?

    func notification(for userID: String) -> FinTrustNotification {
        let resolvedMessage: String = {
            if let message, !message.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                return message
            }
            switch event {
            case "APPLICATION_SUBMITTED":
                return "Đã nhận hồ sơ · FinTrust đang phân tích."
            case "APPLICATION_ANALYZING":
                return "Đã nhận hồ sơ · FinTrust đang phân tích."
            case "LOOKUP_CONSENT_REQUIRED":
                return "FinTrust cần bạn cấp quyền tra cứu dữ liệu để tiếp tục xét hồ sơ."
            case "FINTRUST_APPROVED", "FINTRUST_AUTO_APPROVED", "CONTRACT_APPROVED":
                return "FinTrust đã tự động phê duyệt hồ sơ vay của bạn."
            case "FINTRUST_DECLINED", "BANK_DECLINED":
                return "Hồ sơ vay đã có kết quả xét duyệt."
            case "AWAITING_TERMS_ACCEPTANCE", "LOAN_TERMS_READY", "TERMS_READY":
                return "Điều khoản khoản vay đã sẵn sàng để xem và chấp thuận."
            case "TERMS_ACCEPTED", "DISBURSEMENT_PENDING":
                return "Đang giải ngân khoản vay vào tài khoản nhận của bạn."
            case "PAYOUT_PENDING":
                return "Đang giải ngân khoản vay vào tài khoản nhận của bạn."
            case "PAYOUT_UNKNOWN":
                return "Đang đối soát kết quả giải ngân với ngân hàng."
            case "PAYOUT_FAILED":
                return "Giải ngân chưa thành công. Vui lòng kiểm tra chi tiết hồ sơ."
            case "PAYOUT_SUCCEEDED", "LOAN_DISBURSED":
                return "Khoản vay đã được giải ngân."
            case "LOAN_PAYMENT_SUCCEEDED":
                return "Đã xác nhận thanh toán kỳ trả nợ thành công."
            case "INSTALLMENT_REMINDER_3D":
                return "Nhắc lịch trả nợ: còn 3 ngày đến hạn thanh toán kỳ này."
            case "INSTALLMENT_REMINDER_1D":
                return "Nhắc lịch trả nợ: còn 1 ngày đến hạn thanh toán kỳ này."
            case "INSTALLMENT_OVERDUE":
                return "Cảnh báo trễ hạn: kỳ thanh toán của bạn đã quá hạn, vui lòng thanh toán ngay."
            case "AUTOPAY_REMINDER_10D":
                return "AutoPay: còn 10 ngày tới lịch trích nợ tự động, hãy chuẩn bị số dư tài khoản."
            case "AUTOPAY_REMINDER_5D":
                return "AutoPay: còn 5 ngày tới lịch trích nợ tự động, vui lòng kiểm tra số dư."
            case "AUTOPAY_REMINDER_3D":
                return "AutoPay: còn 3 ngày tới lịch trích nợ tự động."
            case "AUTOPAY_REMINDER_1D":
                return "AutoPay: ngày mai hệ thống sẽ tự động trích nợ kỳ này."
            case "AUTOPAY_DUE":
                return "AutoPay: hôm nay đến hạn trích nợ tự động cho kỳ trả nợ của bạn."
            case "AUTOPAY_INSUFFICIENT_BALANCE":
                return "AutoPay cảnh báo thiếu số dư: tài khoản liên kết không đủ tiền cho kỳ trích nợ sắp tới."
            case "AUTOPAY_ACTIVATED":
                return "Đã kích hoạt AutoPay (19.000 ₫ trọn kỳ hạn khoản vay)."
            case "AUTOPAY_CANCELLED":
                return "Đã hủy ủy quyền AutoPay. Khoản vay chuyển sang thanh toán thủ công."
            case "AUTOPAY_PAYMENT_SUCCEEDED":
                return "AutoPay đã thanh toán thành công kỳ trả nợ."
            case "AUTOPAY_PAYMENT_FAILED":
                return "Trích nợ AutoPay chưa thành công. Vui lòng kiểm tra kỳ trả nợ và thanh toán thủ công nếu cần."
            default:
                return "Hồ sơ hoặc khoản vay của bạn có cập nhật mới."
            }
        }()
        return FinTrustNotification(
            id: id,
            userId: userID,
            orgId: nil,
            message: resolvedMessage,
            createdAt: createdAt,
            kind: event,
            targetId: applicationId ?? loanId,
            loanId: loanId,
            installmentId: installmentId,
            readAt: readAt
        )
    }
}

enum FtsTier: Sendable, Equatable {
    case good
    case fair
    case average
    case poor

    init(score: Int, scaleMax: Int = 100) {
        let normalizedPercent: Int
        if scaleMax > 100 {
            normalizedPercent = Int((Double(score) / Double(scaleMax)) * 100.0)
        } else {
            normalizedPercent = score
        }
        if normalizedPercent >= 85 {
            self = .good
        } else if normalizedPercent >= 70 {
            self = .fair
        } else if normalizedPercent >= 50 {
            self = .average
        } else {
            self = .poor
        }
    }

    var labelVi: String {
        switch self {
        case .good:
            return "Tốt"
        case .fair:
            return "Khá"
        case .average:
            return "Trung bình"
        case .poor:
            return "Yếu"
        }
    }
}

// MARK: - v0.4 Simulated Bank Link & Scoring Models

struct SimulatedBankSampleAccount: Codable, Sendable, Equatable, Hashable, Identifiable {
    let accountNumber: String
    let label: String
    let scenarioCode: String?

    var id: String { accountNumber }
}

struct SimulatedBankCatalogItem: Codable, Sendable, Equatable, Hashable, Identifiable {
    let code: String
    let name: String
    let simulation: Bool
    let sampleAccounts: [SimulatedBankSampleAccount]

    var id: String { code }
    var displayName: String { name }

    static let previewFallbackCatalog: [SimulatedBankCatalogItem] = [
        SimulatedBankCatalogItem(
            code: "BIDV",
            name: "BIDV",
            simulation: true,
            sampleAccounts: [
                SimulatedBankSampleAccount(accountNumber: "0000000001", label: "Mẫu tốt (điểm 84)", scenarioCode: "VN01"),
                SimulatedBankSampleAccount(accountNumber: "0000000003", label: "Mẫu điểm thấp", scenarioCode: "VN03")
            ]
        ),
        SimulatedBankCatalogItem(
            code: "OCB",
            name: "OCB",
            simulation: true,
            sampleAccounts: [
                SimulatedBankSampleAccount(accountNumber: "0000000005", label: "Mẫu thiếu dữ liệu", scenarioCode: "VN05")
            ]
        ),
        SimulatedBankCatalogItem(
            code: "VPBANK",
            name: "VPBank",
            simulation: true,
            sampleAccounts: [
                SimulatedBankSampleAccount(accountNumber: "0000000002", label: "Mẫu khá", scenarioCode: "VN02")
            ]
        )
    ]
}

struct SimulatedBankCatalogResponseDTO: Codable, Sendable, Equatable {
    let banks: [SimulatedBankCatalogItem]
}

struct BankLinkConsentDTO: Codable, Sendable, Equatable {
    let policyVersion: String
    let durationDays: Int?
    let scopes: [String]
    let purpose: String?
    let access: String?
    let revocation: String?

    var displayScopesVi: [String] {
        guard !scopes.isEmpty else {
            return BankLinkPrepareSession.defaultDemoScopes
        }
        return scopes.map { key in
            switch key {
            case "monthlyIncomeVnd":
                return "Thu nhập hàng tháng (mô phỏng)"
            case "monthlyIncomeHistoryVnd":
                return "Thu nhập ròng sáu tháng đã kết thúc"
            case "monthlyExpenseExcludingDebtVnd":
                return "Chi tiêu tháng chưa gồm trả nợ"
            case "reserveBalanceVnd":
                return "Số dư quỹ dự phòng khả dụng"
            case "monthlyDebtPaymentVnd":
                return "Nghĩa vụ trả nợ tháng"
            case "monthlyEssentialExpenseVnd":
                return "Chi tiêu thiết yếu hàng tháng (mô phỏng)"
            case "hasDebt":
                return "Tình trạng nghĩa vụ nợ hiện tại"
            case "outstandingDebtVnd":
                return "Tổng dư nợ còn lại (VND)"
            case "remainingDebtMonths":
                return "Số tháng còn lại của khoản nợ"
            default:
                return key
            }
        }
    }
}

struct BankLinkRecordDTO: Codable, Sendable, Equatable {
    let id: String
    let status: String
    let bankCode: String
    let bankName: String
    let accountMask: String
    let payoutAccountId: String?
    let consentId: String?
    let snapshotId: String?
    let linkedAt: String?
    let consentExpiresAt: String?
    let simulation: Bool?
}

struct BankLinkPrepareSession: Codable, Sendable, Equatable {
    let id: String
    let status: String
    let bankCode: String
    let bankName: String
    let accountMask: String
    let expiresAt: String?
    let simulation: Bool?
    let consent: BankLinkConsentDTO
    let link: BankLinkRecordDTO?

    static let defaultDemoScopes: [String] = [
        "Thu nhập hàng tháng (mô phỏng)",
        "Chi tiêu thiết yếu hàng tháng (mô phỏng)",
        "Tình trạng nghĩa vụ nợ hiện tại",
        "Tổng dư nợ còn lại (VND)",
        "Số tháng còn lại của khoản nợ"
    ]
}

struct BankLinkStatusDTO: Codable, Sendable, Equatable {
    let status: String // NOT_LINKED | LINKED | CANCELLED | EXPIRED
    let link: BankLinkRecordDTO?
    let pendingSession: BankLinkPrepareSession?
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
    var verifiedFullName: String? = nil
    var verifiedDateOfBirth: String? = nil
    var isSimulated: Bool = true
}

struct BorrowerProfile: Codable, Sendable, Equatable {
    var fullName: String
    var email: String
    var dateOfBirth: String? = nil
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

    var normalizedDateOfBirthForAPI: String? {
        guard let raw = dateOfBirth?.trimmingCharacters(in: .whitespacesAndNewlines),
              !raw.isEmpty else {
            return nil
        }
        return raw
    }

    var isValidDateOfBirthForAPI: Bool {
        guard let dob = normalizedDateOfBirthForAPI,
              dob.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil else {
            return false
        }
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        guard let date = formatter.date(from: dob) else { return false }
        return date <= Date()
    }

    var isComplete: Bool {
        !fullName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty &&
        isValidPhoneForAPI
    }

    var isIdentityProfileReady: Bool {
        fullName.trimmingCharacters(in: .whitespacesAndNewlines).count >= 2 &&
        isValidDateOfBirthForAPI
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
    case applicationInProgress = "APPLICATION_IN_PROGRESS"
    case policySyncPending = "POLICY_SYNC_PENDING"
    case packageVersionStale = "PACKAGE_VERSION_STALE"
    case organizationIntakePaused = "ORGANIZATION_INTAKE_PAUSED"
    case organizationObligationsOpen = "ORGANIZATION_OBLIGATIONS_OPEN"
    case ftsSuggestionStale = "FTS_SUGGESTION_STALE"
    case reportVersionStale = "REPORT_VERSION_STALE"
    case reportViewRequired = "REPORT_VIEW_REQUIRED"
    case profileVersionStale = "PROFILE_VERSION_STALE"
    case identitySessionExpired = "IDENTITY_SESSION_EXPIRED"
    case bankLinkSessionExpired = "BANK_LINK_SESSION_EXPIRED"
    case bankLinkActive = "BANK_LINK_ACTIVE"
    case bankLinkAlreadyInUse = "BANK_LINK_ALREADY_IN_USE"
    case consentPolicyStale = "CONSENT_POLICY_STALE"
    case sampleAccountNotFound = "SAMPLE_ACCOUNT_NOT_FOUND"
    case scoreInputInvalid = "SCORE_INPUT_INVALID"
    case scoreEngineUnavailable = "SCORE_ENGINE_UNAVAILABLE"
    case ftsBelowPackageFloor = "FTS_BELOW_PACKAGE_FLOOR"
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

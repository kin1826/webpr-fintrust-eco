import Foundation
import Observation
import SwiftUI

enum RootTab: Hashable {
    case home
    case packages
    case applications
    case fts
    case account
}

enum HomeRoute: Hashable {
    case kyc
    case bankLink
    case application(BorrowerApplication)
    case package(PublicPackage)
}

enum HomeNextAction: Equatable {
    case guestExploreAndSignIn
    case acceptLoanTerms(BorrowerApplication)
    case verifyIdentity
    case linkBankAccount
    case trackApplication(BorrowerApplication)
    case explorePackages
}

enum LoadPhase: Equatable {
    case idle
    case loading
    case loaded
    case failed(String)
}

enum DemoLifecycleOutcome: String, CaseIterable, Identifiable, Sendable {
    case analyzing
    case waitingFinTrustAdmin
    case needsMoreInfo
    case finTrustDeclined
    case pendingBankConfirmation
    case awaitingTermsAcceptance
    case bankDeclined
    case disbursed

    var id: String { rawValue }

    var labelVi: String {
        switch self {
        case .analyzing: return "Đang phân tích AI"
        case .waitingFinTrustAdmin: return "Chờ Admin FinTrust"
        case .needsMoreInfo: return "Admin yêu cầu bổ sung"
        case .finTrustDeclined: return "Admin FinTrust từ chối"
        case .pendingBankConfirmation: return "Đã duyệt — chờ ngân hàng"
        case .awaitingTermsAcceptance: return "Chờ chấp nhận điều khoản"
        case .bankDeclined: return "Ngân hàng từ chối giải ngân"
        case .disbursed: return "Đã giải ngân mô phỏng"
        }
    }
}

@MainActor
@Observable
final class AppState {
    let isPreview: Bool
    private let api: DemoAPI
    private let tokenStore: SessionTokenStoring
    private var previewRegisteredPasswords: [String: String] = [:]

    enum PreviewAuthFailureMode: String, CaseIterable, Identifiable, Sendable {
        case none = "NONE"
        case wrongPassword401 = "WRONG_PASSWORD"
        case duplicateEmail409 = "DUPLICATE_EMAIL"
        case rateLimited429 = "RATE_LIMITED"
        case serviceUnavailable503 = "SERVICE_UNAVAILABLE"

        var id: String { rawValue }

        var labelVi: String {
            switch self {
            case .none: return "Bình thường"
            case .wrongPassword401: return "Sai mật khẩu (401)"
            case .duplicateEmail409: return "Trùng Gmail (409)"
            case .rateLimited429: return "Giới hạn thử (429)"
            case .serviceUnavailable503: return "Auth tạm gián đoạn (503)"
            }
        }
    }

    init(
        isPreview: Bool = false,
        api: DemoAPI = DemoAPI(),
        tokenStore: SessionTokenStoring? = nil,
        demoConfigStatus: LocalDemoBorrowerConfigStatus? = nil
    ) {
        self.isPreview = isPreview
        self.api = api
        #if DEBUG
        let persistPreview = isPreview && ProcessInfo.processInfo.arguments.contains("--preview-persist")
        self.persistPreviewOnboarding = persistPreview
        if let tokenStore {
            self.tokenStore = tokenStore
        } else if isPreview {
            self.tokenStore = persistPreview
                ? KeychainSessionStore(service: "vn.fintrust.demo.ios.preview.auth.v2")
                : InMemorySessionStore()
        } else {
            self.tokenStore = KeychainSessionStore()
        }
        #else
        self.tokenStore = tokenStore ?? KeychainSessionStore()
        #endif
        let resolvedDemoConfig = demoConfigStatus ?? LocalDemoBorrowerConfig.load(isPreview: isPreview)
        self.demoConfigStatus = resolvedDemoConfig
        if case .loaded(let tiles) = resolvedDemoConfig {
            self.sampleTiles = tiles
        } else {
            self.sampleTiles = []
        }
        self.accounts = isPreview ? PreviewFixtures.demoAccounts : []
        self.packages = isPreview ? PreviewFixtures.publicPackages : []
        self.allApplications = isPreview ? PreviewFixtures.applications : []
    }

    #if DEBUG
    private let persistPreviewOnboarding: Bool
    private static let previewOnboardingDefaultsPrefix = "vn.fintrust.demo.ios.preview.p05."

    private struct PreviewOnboardingSnapshot: Codable {
        let kycRecord: BorrowerKycRecord
        let consentStatus: ConsentStatus
        let bankLinkState: BankLinkState
        let assessment: BorrowerAssessment?
    }
    #endif

    var selectedTab: RootTab = .home
    var homePath = NavigationPath()
    var packagesPath = NavigationPath()
    var applicationsPath = NavigationPath()
    var postAuthReturnTab: RootTab? = nil
    var homeTotalDisbursedVnd: Int? = nil

    // Phase 03 v0.2 Auth & Keychain Session State
    var demoConfigStatus: LocalDemoBorrowerConfigStatus
    var sampleTiles: [SampleBorrowerTile]
    var accounts: [DemoAccount]
    var accountsPhase: LoadPhase = .loaded
    var currentSession: DemoSession?
    var sessionRestorePhase: LoadPhase = .idle
    private(set) var shouldRetryStoredSession = false
    private var isVerifyingStoredSession = false
    var hasRestoredInitialSession: Bool = false
    var authNoticeMessage: String? = nil
    var showAuthSheet: Bool = false
    var pendingAuthPrefillEmail: String = ""
    var pendingAuthPrefillPassword: String = ""
    var pendingAuthPrefillNonce: Int = 0
    var pendingAuthDefaultToRegister: Bool = false

    var storedCredentialMetadata: StoredAuthSession? {
        tokenStore.load()
    }

    var isAwaitingStoredSessionVerification: Bool {
        guard currentSession == nil else { return false }
        switch sessionRestorePhase {
        case .idle: return tokenStore.load() != nil
        case .loading, .failed: return true
        case .loaded: return false
        }
    }

    // Phase 05 v0.2 Onboarding, Consent, Bank Link & Readiness State
    var profile: BorrowerProfile = BorrowerProfile(fullName: "", email: "", phoneNumber: "", occupationSummary: "")
    var kycRecord: BorrowerKycRecord = BorrowerKycRecord(status: .unverified, referenceCode: nil, verifiedAt: nil, note: nil)
    var consentStatus: ConsentStatus = .missing
    var onboardingSyncStatus: OnboardingSyncStatus = .notSynced
    var onboardingPhase: LoadPhase = .idle
    var bankLinkState: BankLinkState = BankLinkState(status: .unlinked, consentAccepted: false, consentedAt: nil, accounts: [], disconnectReason: nil)
    var activeBankLinkRecord: BankLinkRecordDTO? = nil
    var simulatedBanks: [SimulatedBankCatalogItem] = []
    var isCalculatingScore: Bool = false
    private var consentIdempotencyKey: String? = nil
    private var bankLinkIdempotencyKeys: [String: String] = [:]
    private var creditedApplicationIds: Set<String> = ["APP-DEMO-1001"]

    var onboardingProgressCount: Int {
        var count = 0
        if kycRecord.status == .verified { count += 1 }
        if consentStatus == .active || bankLinkState.consentAccepted { count += 1 }
        if bankLinkState.status == .linked && bankLinkState.primaryAccount != nil { count += 1 }
        return count
    }

    // Public packages (Phase 04 catalog v2)
    var packages: [PublicPackage]
    var packagesPhase: LoadPhase = .loaded
    var searchText: String = ""
    var selectedOrgId: String? = nil
    var selectedRepaymentMethod: RepaymentMethod? = nil
    var sortOption: PackageSortOption = .newest
    var selectedPackage: PublicPackage? = nil
    var packageDetailPhase: LoadPhase = .idle

    // Borrower applications
    var allApplications: [BorrowerApplication]
    var applicationsPhase: LoadPhase = .loaded
    var selectedApplicationStatus: ApplicationStatus? = nil

    // Borrower FTS assessment (overall score only)
    var assessment: BorrowerAssessment? = nil
    var assessmentPhase: LoadPhase = .idle

    // Borrower notifications (Phase 12/13)
    var notifications: [FinTrustNotification] = []
    var notificationsPhase: LoadPhase = .idle
    private(set) var lookupRequests: [LookupRequest] = []
    private(set) var lookupRequestsPhase: LoadPhase = .idle
    private var lookupRefreshVersion = 0

    // Preview simulation controls (offline fixture states)
    var previewAccountMode: PreviewNetworkMode = .normal
    var previewPackagesMode: PreviewNetworkMode = .normal
    var previewApplicationsMode: PreviewNetworkMode = .normal
    var previewAssessmentMode: PreviewNetworkMode = .normal
    var previewSubmitBehavior: PreviewSubmitBehavior = .success
    var previewAuthFailureMode: PreviewAuthFailureMode = .none

    // Active submission tracking (idempotent requestId per draft)
    var isSubmittingApplication: Bool = false
    var lastSubmissionError: FinTrustAppError? = nil

    // Lending demo loans, installments & AutoPay (IOS-02 / BE-05)
    var borrowerLoans: [BorrowerLoanDTO] = []
    var loansPhase: LoadPhase = .idle
    var installmentsByLoanId: [String: [LoanInstallmentDTO]] = [:]
    var autopayByLoanId: [String: LoanAutopayDTO] = [:]
    var activePaymentInFlightIds: Set<String> = []
    var isUpdatingAutopay: Bool = false
    private var activeDetailPollAppIds: Set<String> = []

    var linkedBankAccounts: [DemoBankAccount] {
        bankLinkState.accounts.filter { $0.isLinked && $0.status == "ACTIVE" }
    }

    var isEligibleToSubmit: Bool {
        currentSession != nil &&
        kycRecord.status == .verified &&
        consentStatus != .expired &&
        consentStatus != .revoked &&
        bankLinkState.status == .linked &&
        !linkedBankAccounts.isEmpty
    }

    var submissionBlockReasons: [String] {
        var reasons: [String] = []
        if currentSession == nil {
            reasons.append("Bạn cần đăng nhập tài khoản trước khi nộp hồ sơ.")
        }
        if kycRecord.status != .verified {
            reasons.append("Xác minh CCCD đang ở trạng thái: \(kycRecord.status.labelVi).")
        }
        if bankLinkState.status != .linked || bankLinkState.primaryAccount == nil {
            reasons.append("Liên kết ngân hàng đang ở trạng thái: \(bankLinkState.status.labelVi).")
        }
        return reasons
    }

    var currentBorrowerApplications: [BorrowerApplication] {
        guard let session = currentSession else { return [] }
        return allApplications
            .filter { $0.borrowerUserId == session.userId }
            .filter { app in
                if let filter = selectedApplicationStatus {
                    return app.borrowerStatus == filter || (filter == .analyzing && app.borrowerStatus == .assessing)
                }
                return true
            }
            .sorted { $0.submittedAt > $1.submittedAt }
    }

    var latestBorrowerApplication: BorrowerApplication? {
        guard let session = currentSession else { return nil }
        return allApplications
            .filter { $0.borrowerUserId == session.userId }
            .sorted { $0.submittedAt > $1.submittedAt }
            .first
    }

    var featuredHomePackages: [PublicPackage] {
        Array(packages.filter(\.isPubliclyVisible).sorted(by: Self.packageRateAscending).prefix(3))
    }

    private nonisolated static func packageRateAscending(_ lhs: PublicPackage, _ rhs: PublicPackage) -> Bool {
        (lhs.terms.annualInterestPct, lhs.id) < (rhs.terms.annualInterestPct, rhs.id)
    }

    func openPackagesFromHome(query: String) {
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        searchText = trimmed
        selectedOrgId = nil
        selectedRepaymentMethod = nil
        packagesPath = NavigationPath()
        selectedTab = .packages
    }

    var homeNextAction: HomeNextAction {
        guard let session = currentSession else {
            return .guestExploreAndSignIn
        }
        let userApps = allApplications
            .filter { $0.borrowerUserId == session.userId }
            .sorted { $0.submittedAt > $1.submittedAt }

        if let awaitingTerms = userApps.first(where: { $0.status == .awaitingTermsAcceptance }) {
            return .acceptLoanTerms(awaitingTerms)
        }
        if kycRecord.status != .verified {
            return .verifyIdentity
        }
        if bankLinkState.status != .linked || linkedBankAccounts.isEmpty || consentStatus == .expired || consentStatus == .revoked {
            return .linkBankAccount
        }
        let inProgressStatuses: Set<ApplicationStatus> = [
            .submitted, .analyzing, .waitingFinTrustAdmin, .pendingBankConfirmation,
            .finTrustApproved, .approved, .assessing, .decisionPending,
            .needsMoreInfo, .payoutPending, .payoutUnknown
        ]
        if let activeApp = userApps.first(where: {
            inProgressStatuses.contains($0.status) && $0.disbursement?.status != .disbursed && $0.disbursement?.status != .bankDeclined
        }) {
            return .trackApplication(activeApp)
        }
        return .explorePackages
    }

    var availableOrganizations: [PublicOrganization] {
        var seen: Set<String> = []
        return packages.compactMap { pkg in
            guard seen.insert(pkg.organization.id).inserted else { return nil }
            return pkg.organization
        }
    }

    var filteredPackages: [PublicPackage] {
        if previewPackagesMode == .empty {
            return []
        }

        let normalizedQuery = FinTrustFormatters.normalizedVietnameseSearchText(searchText)
        let matching = packages.filter { pkg in
            guard pkg.isPubliclyVisible else { return false }
            if let orgId = selectedOrgId, pkg.organization.id != orgId {
                return false
            }
            if let method = selectedRepaymentMethod, pkg.terms.repaymentMethod != method {
                return false
            }
            guard !normalizedQuery.isEmpty else { return true }
            let haystack = FinTrustFormatters.normalizedVietnameseSearchText(
                "\(pkg.name) \(pkg.id) \(pkg.packageVersionId) \(pkg.organization.name) \(pkg.organization.id) \(pkg.description)"
            )
            return haystack.contains(normalizedQuery)
        }

        switch sortOption {
        case .newest:
            return matching.sorted {
                ($0.publishedAt ?? "") > ($1.publishedAt ?? "") ||
                (($0.publishedAt ?? "") == ($1.publishedAt ?? "") && $0.id < $1.id)
            }
        case .rateAsc:
            return matching.sorted(by: Self.packageRateAscending)
        case .amountDesc:
            return matching.sorted {
                if $0.terms.maxAmountVnd != $1.terms.maxAmountVnd {
                    return $0.terms.maxAmountVnd > $1.terms.maxAmountVnd
                }
                return $0.id < $1.id
            }
        }
    }

    func resetFilters() {
        searchText = ""
        selectedOrgId = nil
        selectedRepaymentMethod = nil
        sortOption = .newest
    }

    func selectPackage(_ package: PublicPackage) {
        selectedPackage = package
    }

    func clearSelectedPackage() {
        selectedPackage = nil
    }

    // MARK: - Phase 03 v0.2 Auth, Keychain Session & User Switch

    func restoreSessionIfNeeded() async {
        guard !hasRestoredInitialSession else { return }
        hasRestoredInitialSession = true
        await verifyStoredSession()
    }

    func verifyStoredSession() async {
        guard !isVerifyingStoredSession else { return }
        guard let stored = tokenStore.load() else {
            shouldRetryStoredSession = false
            sessionRestorePhase = .loaded
            return
        }

        if isPreview {
            let matchingTile = sampleTiles.first { $0.email.lowercased() == stored.email.lowercased() }
            let resolvedUserId = stored.userId
            let session = DemoSession(
                userId: resolvedUserId,
                displayName: matchingTile?.displayName ?? "Borrower Mẫu",
                role: "BORROWER",
                orgId: nil,
                token: stored.token,
                email: stored.email,
                emailVerified: false,
                expiresAt: stored.expiresAt
            )
            currentSession = session
            applyOnboardingFixtures(userId: resolvedUserId, displayName: session.displayName, email: stored.email)
            assessment = PreviewFixtures.assessmentsByUserId[resolvedUserId]
            #if DEBUG
            if persistPreviewOnboarding {
                restorePreviewOnboardingSnapshotIfPresent(for: resolvedUserId)
            }
            #endif
            onboardingPhase = .loaded
            assessmentPhase = .loaded
            homeTotalDisbursedVnd = allApplications
                .filter { $0.borrowerUserId == resolvedUserId && ($0.status == .disbursed || $0.disbursement?.status == .disbursed) }
                .reduce(0) { $0 + ($1.disbursement?.receipt?.amountVnd ?? $1.requestedAmountVnd) }
            sessionRestorePhase = .loaded
            return
        }

        isVerifyingStoredSession = true
        defer { isVerifyingStoredSession = false }
        if !shouldRetryStoredSession { sessionRestorePhase = .loading }
        let result: Result<V2AuthSessionDTO, FinTrustAppError> = await api.request(
            "auth/session",
            token: stored.token,
            timeout: 15
        )
        guard tokenStore.load()?.token == stored.token else { return }
        switch result {
        case .success(let dto):
            guard dto.role == "BORROWER" else {
                let _: Result<DemoAPI.EmptyResponse, FinTrustAppError> = await api.request(
                    "auth/logout",
                    method: "POST",
                    token: stored.token
                )
                guard tokenStore.load()?.token == stored.token else { return }
                wipeLocalSessionAndCaches(clearStoredToken: true)
                authNoticeMessage = "Ứng dụng iOS dành cho Người vay (Borrower). Tài khoản vai trò \(dto.role) vui lòng dùng cổng Web."
                sessionRestorePhase = .loaded
                selectedTab = .account
                return
            }

            let session = DemoSession(
                userId: dto.userId,
                displayName: dto.displayName,
                role: dto.role,
                orgId: dto.organizationId,
                token: stored.token,
                email: stored.email,
                emailVerified: dto.emailVerified,
                expiresAt: stored.expiresAt
            )
            currentSession = session
            profile = BorrowerProfile(
                fullName: dto.displayName,
                email: stored.email,
                dateOfBirth: profile.dateOfBirth,
                phoneNumber: profile.phoneNumber,
                occupationSummary: profile.occupationSummary
            )
            shouldRetryStoredSession = false
            sessionRestorePhase = .loaded
            await refreshProfile()
            await refreshOnboarding()
            await refreshIdentityStatus()
            await refreshBankLinkStatus()
            await refreshAssessment()

        case .failure(let error):
            if error.code == .unauthenticated || error.code == .forbidden {
                wipeLocalSessionAndCaches(clearStoredToken: true)
                authNoticeMessage = "Phiên đăng nhập trước đã hết hạn hoặc bị thu hồi. Vui lòng đăng nhập lại."
                sessionRestorePhase = .loaded
                selectedTab = .account
            } else {
                shouldRetryStoredSession = error.code == .networkUnavailable || error.code == .temporarilyUnavailable
                sessionRestorePhase = .failed(error.message)
            }
        }
    }

    func beginSwitchBorrower(prefillEmail: String, prefillPassword: String = "") async {
        if currentSession != nil || tokenStore.load() != nil {
            await signOut(preserveNotice: true)
        }
        let normalized = V2AuthValidator.normalizedGmail(prefillEmail)
        pendingAuthPrefillEmail = normalized
        pendingAuthPrefillPassword = prefillPassword
        pendingAuthPrefillNonce &+= 1
        pendingAuthDefaultToRegister = false
        if normalized.isEmpty {
            authNoticeMessage = "Đã đăng xuất tài khoản trước. Nhập Email và mật khẩu để đăng nhập."
        } else if !prefillPassword.isEmpty {
            authNoticeMessage = "Đã đăng xuất tài khoản trước. Nhấn Đăng nhập để tiếp tục."
        } else {
            authNoticeMessage = "Đã điền sẵn Email \(normalized). Nhập mật khẩu để đăng nhập."
        }
        selectedTab = .account
        postAuthReturnTab = .home
        showAuthSheet = true
    }

    func openAuthModal(
        prefillEmail: String = "",
        prefillPassword: String = "",
        defaultToRegister: Bool = false,
        returnToTab: RootTab? = nil
    ) {
        if isAwaitingStoredSessionVerification {
            selectedTab = .account
            return
        }
        pendingAuthPrefillEmail = prefillEmail.isEmpty ? "" : V2AuthValidator.normalizedGmail(prefillEmail)
        pendingAuthPrefillPassword = prefillPassword
        pendingAuthPrefillNonce &+= 1
        pendingAuthDefaultToRegister = defaultToRegister
        postAuthReturnTab = returnToTab ?? (selectedTab == .account ? .home : selectedTab)
        showAuthSheet = true
    }

    func clearPendingAuthPrefill() {
        pendingAuthPrefillEmail = ""
        pendingAuthPrefillPassword = ""
    }

    func refreshAccounts() async {
        accountsPhase = .loading
        if !isPreview {
            let status = LocalDemoBorrowerConfig.load(isPreview: false)
            demoConfigStatus = status
            if case .loaded(let tiles) = status {
                sampleTiles = tiles
            } else {
                sampleTiles = []
            }
            await verifyStoredSession()
            accountsPhase = .loaded
            return
        }
        try? await Task.sleep(for: .milliseconds(150))

        switch previewAccountMode {
        case .normal:
            let status = LocalDemoBorrowerConfig.load(isPreview: true)
            demoConfigStatus = status
            if case .loaded(let tiles) = status {
                sampleTiles = tiles
            } else {
                sampleTiles = []
            }
            accountsPhase = .loaded
        case .loading:
            accountsPhase = .loading
        case .empty:
            sampleTiles = []
            accountsPhase = .loaded
        case .networkError:
            accountsPhase = .failed("Không thể kết nối máy chủ FinTrust. Vui lòng thử lại.")
        }
    }

    func registerDemoBorrower(
        displayName: String,
        email: String,
        password: String,
        confirmPassword: String? = nil
    ) async -> Result<DemoSession, FinTrustAppError> {
        let trimmedName = displayName.trimmingCharacters(in: .whitespacesAndNewlines)
        let normalizedEmail = V2AuthValidator.normalizedGmail(email)
        let fieldErrors = V2AuthValidator.validateRegistration(
            displayName: trimmedName,
            email: normalizedEmail,
            password: password,
            confirmPassword: confirmPassword
        )
        if !fieldErrors.isEmpty {
            return .failure(FinTrustAppError(
                code: .validation,
                message: "Thông tin đăng ký chưa hợp lệ.",
                fieldErrors: fieldErrors
            ))
        }

        if currentSession != nil || tokenStore.load() != nil {
            await signOut(preserveNotice: true)
        }

        if !isPreview {
            let regResult: Result<V2AuthRegistrationDTO, FinTrustAppError> = await api.request(
                "auth/register",
                method: "POST",
                body: [
                    "kind": "BORROWER",
                    "credentials": [
                        "email": normalizedEmail,
                        "password": password
                    ],
                    "displayName": trimmedName
                ]
            )
            switch regResult {
            case .failure(let error):
                return .failure(error)
            case .success:
                break
            }

            // Per fintrust-v0.2-auth.1: POST /auth/register returns profile only (no token); client logs in next.
            let loginResult = await performLiveLogin(email: normalizedEmail, password: password)
            if case .failure(let loginError) = loginResult {
                pendingAuthPrefillEmail = normalizedEmail
                return .failure(FinTrustAppError(
                    code: loginError.code,
                    message: "Đã tạo hồ sơ Borrower, nhưng bước đăng nhập kế tiếp thất bại: \(loginError.message)",
                    fieldErrors: loginError.fieldErrors
                ))
            }
            return loginResult
        }

        switch previewAuthFailureMode {
        case .duplicateEmail409:
            return .failure(FinTrustAppError(
                code: .conflict,
                message: "Email này đã được liên kết với một hồ sơ FinTrust.",
                fieldErrors: ["email": "Gmail này đã tồn tại trong hệ thống."]
            ))
        case .rateLimited429:
            return .failure(FinTrustAppError(code: .rateLimited, message: "Thử lại sau ít phút."))
        case .serviceUnavailable503:
            return .failure(FinTrustAppError(code: .temporarilyUnavailable, message: "Dịch vụ Auth tạm thời chưa sẵn sàng."))
        case .wrongPassword401, .none:
            break
        }

        if previewRegisteredPasswords[normalizedEmail] != nil ||
            sampleTiles.contains(where: { $0.email.lowercased() == normalizedEmail }) {
            return .failure(FinTrustAppError(
                code: .conflict,
                message: "Email này đã được đăng ký.",
                fieldErrors: ["email": "Dùng một Gmail khác để đăng ký mới."]
            ))
        }

        let userId = "user-reg-\(UUID().uuidString.prefix(8).lowercased())"
        let expiresAt = ISO8601DateFormatter().string(from: Date().addingTimeInterval(3600))
        let loginDTO = V2AuthLoginDTO(
            token: "fixture-v02-token-\(userId)-\(UUID().uuidString.prefix(6).lowercased())",
            expiresAt: expiresAt,
            session: V2AuthSessionDTO(
                userId: userId,
                displayName: trimmedName,
                role: "BORROWER",
                organizationId: nil,
                emailVerified: false
            )
        )
        previewRegisteredPasswords[normalizedEmail] = password
        sampleTiles.insert(
            SampleBorrowerTile(
                id: userId,
                displayName: trimmedName,
                email: normalizedEmail,
                personaNote: "Tài khoản Borrower mới đăng ký (chỉ điền email; cần nhập mật khẩu khi đổi người)."
            ),
            at: 0
        )

        return completeAuthenticatedSession(loginDTO, email: normalizedEmail, isFreshRegistration: true)
    }

    func signInWithDemoEmail(email: String, password: String) async -> Result<DemoSession, FinTrustAppError> {
        let normalized = V2AuthValidator.normalizedGmail(email)
        let fieldErrors = V2AuthValidator.validateLogin(email: normalized, password: password)
        if !fieldErrors.isEmpty {
            return .failure(FinTrustAppError(
                code: .validation,
                message: "Nhập địa chỉ Gmail hợp lệ và mật khẩu FinTrust từ 12 đến 128 ký tự.",
                fieldErrors: fieldErrors
            ))
        }

        if currentSession != nil || tokenStore.load() != nil {
            await signOut(preserveNotice: true)
        }

        if !isPreview {
            return await performLiveLogin(email: normalized, password: password)
        }

        switch previewAuthFailureMode {
        case .wrongPassword401:
            return .failure(FinTrustAppError(
                code: .unauthenticated,
                message: "Email hoặc mật khẩu FinTrust không đúng."
            ))
        case .rateLimited429:
            return .failure(FinTrustAppError(code: .rateLimited, message: "Thử lại sau ít phút."))
        case .serviceUnavailable503:
            return .failure(FinTrustAppError(code: .temporarilyUnavailable, message: "Dịch vụ Auth tạm thời chưa sẵn sàng."))
        case .duplicateEmail409, .none:
            break
        }

        if let expectedPassword = previewRegisteredPasswords[normalized], expectedPassword != password {
            return .failure(FinTrustAppError(
                code: .unauthenticated,
                message: "Email hoặc mật khẩu FinTrust không đúng."
            ))
        }

        let matchedTile = sampleTiles.first { $0.email.lowercased() == normalized }
        let userId = matchedTile?.id ?? "user-borrower-fixture-\(abs(normalized.hashValue) % 10000)"
        let displayName = matchedTile?.displayName ?? displayNameFromGmail(normalized)
        let expiresAt = ISO8601DateFormatter().string(from: Date().addingTimeInterval(3600))
        let loginDTO = V2AuthLoginDTO(
            token: "fixture-v02-token-\(userId)-\(UUID().uuidString.prefix(6).lowercased())",
            expiresAt: expiresAt,
            session: V2AuthSessionDTO(
                userId: userId,
                displayName: displayName,
                role: "BORROWER",
                organizationId: nil,
                emailVerified: false
            )
        )
        return completeAuthenticatedSession(loginDTO, email: normalized, isFreshRegistration: false)
    }

    private func performLiveLogin(email: String, password: String) async -> Result<DemoSession, FinTrustAppError> {
        let result: Result<V2AuthLoginDTO, FinTrustAppError> = await api.request(
            "auth/login",
            method: "POST",
            body: [
                "email": email,
                "password": password
            ]
        )
        switch result {
        case .failure(let error):
            return .failure(error)
        case .success(let dto):
            guard dto.session.role == "BORROWER" else {
                // Reject non-Borrower accounts cleanly on iOS and revoke the token upstream immediately
                let _: Result<DemoAPI.EmptyResponse, FinTrustAppError> = await api.request(
                    "auth/logout",
                    method: "POST",
                    token: dto.token
                )
                return .failure(FinTrustAppError(
                    code: .forbidden,
                    message: "Ứng dụng iOS dành cho Người vay (Borrower). Tài khoản vai trò \(dto.session.role) vui lòng đăng nhập trên cổng Web."
                ))
            }
            return completeAuthenticatedSession(dto, email: email, isFreshRegistration: false)
        }
    }

    private func completeAuthenticatedSession(
        _ dto: V2AuthLoginDTO,
        email: String,
        isFreshRegistration: Bool
    ) -> Result<DemoSession, FinTrustAppError> {
        let stored = StoredAuthSession(
            token: dto.token,
            expiresAt: dto.expiresAt,
            userId: dto.session.userId,
            email: email
        )
        do {
            try tokenStore.save(stored)
        } catch {
            return .failure(FinTrustAppError(
                code: .storageError,
                message: "Không thể lưu token phiên vào Keychain: \(error.localizedDescription)"
            ))
        }

        // Clear any leftover per-user data from prior sessions before applying this user's state
        wipeLocalSessionAndCaches(clearStoredToken: false)

        let session = DemoSession(
            userId: dto.session.userId,
            displayName: dto.session.displayName,
            role: dto.session.role,
            orgId: dto.session.organizationId,
            token: dto.token,
            email: email,
            emailVerified: dto.session.emailVerified,
            expiresAt: dto.expiresAt
        )
        currentSession = session
        sessionRestorePhase = .loaded
        pendingAuthPrefillEmail = ""
        pendingAuthPrefillPassword = ""
        authNoticeMessage = nil

        if isPreview {
            if isFreshRegistration {
                profile = BorrowerProfile(fullName: dto.session.displayName, email: email, phoneNumber: "", occupationSummary: "")
                kycRecord = BorrowerKycRecord(status: .unverified, referenceCode: nil, verifiedAt: nil, note: nil)
                consentStatus = .missing
                bankLinkState = BankLinkState(status: .unlinked, consentAccepted: false, consentedAt: nil, consentId: nil, accounts: [], disconnectReason: nil)
                assessment = BorrowerAssessment(
                    fts: nil,
                    readinessStatus: .pending,
                    mockInsight: "Tài khoản mới đăng ký. Hoàn tất xác minh CCCD và liên kết ngân hàng để hệ thống đánh giá điểm tổng FTS.",
                    recordedAt: nil
                )
            } else {
                applyOnboardingFixtures(userId: dto.session.userId, displayName: dto.session.displayName, email: email)
                assessment = PreviewFixtures.assessmentsByUserId[dto.session.userId] ?? BorrowerAssessment(
                    fts: 82,
                    readinessStatus: .ready,
                    mockInsight: "Hồ sơ mẫu sẵn sàng dữ liệu (82/100 trong fixture v0.2).",
                    recordedAt: ISO8601DateFormatter().string(from: Date())
                )
            }
            #if DEBUG
            if persistPreviewOnboarding {
                restorePreviewOnboardingSnapshotIfPresent(for: dto.session.userId)
            }
            #endif
            onboardingPhase = .loaded
            assessmentPhase = .loaded
            let disbursedTotal = allApplications
                .filter { $0.borrowerUserId == session.userId && ($0.status == .disbursed || $0.disbursement?.status == .disbursed) }
                .reduce(0) { $0 + ($1.disbursement?.receipt?.amountVnd ?? $1.requestedAmountVnd) }
            homeTotalDisbursedVnd = disbursedTotal
        } else {
            profile = BorrowerProfile(fullName: dto.session.displayName, email: email, phoneNumber: "", occupationSummary: "")
            homeTotalDisbursedVnd = nil
        }

        homePath = NavigationPath()
        if let targetTab = postAuthReturnTab {
            selectedTab = targetTab
            postAuthReturnTab = nil
        } else if selectedTab == .account {
            selectedTab = .home
        }

        return .success(session)
    }

    private func displayNameFromGmail(_ email: String) -> String {
        let local = email.split(separator: "@").first.map(String.init) ?? "Borrower"
        let words = local
            .replacingOccurrences(of: ".", with: " ")
            .replacingOccurrences(of: "_", with: " ")
            .replacingOccurrences(of: "-", with: " ")
            .split(whereSeparator: \.isWhitespace)
            .map { $0.capitalized }
        return words.isEmpty ? "Borrower Demo" : words.joined(separator: " ")
    }

    func refreshProfile() async {
        guard !isPreview, let session = currentSession else { return }
        let result: Result<BorrowerProfileDTO, FinTrustAppError> = await api.request(
            "borrower/profile",
            token: session.token
        )
        guard currentSession?.token == session.token else { return }
        if case .success(let dto) = result {
            applyProfileDTO(dto, fallbackEmail: session.email ?? profile.email)
        }
    }

    private func applyProfileDTO(_ dto: BorrowerProfileDTO, fallbackEmail: String) {
        let resolvedName = dto.fullName ?? currentSession?.displayName ?? profile.fullName
        let merged = BorrowerProfile(
            fullName: resolvedName,
            email: fallbackEmail,
            dateOfBirth: dto.dateOfBirth,
            phoneNumber: dto.phone ?? "",
            occupationSummary: dto.occupationSummary ?? "",
            version: dto.effectiveVersion,
            updatedAt: dto.updatedAt
        )
        profile = merged
        if let session = currentSession, let serverName = dto.fullName, !serverName.isEmpty {
            currentSession = DemoSession(
                userId: session.userId,
                displayName: serverName,
                role: session.role,
                orgId: session.orgId,
                token: session.token,
                email: session.email,
                emailVerified: session.emailVerified,
                expiresAt: session.expiresAt
            )
        }
    }

    func updateProfile(_ updated: BorrowerProfile) async -> Result<BorrowerProfile, FinTrustAppError> {
        let trimmedName = updated.fullName.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedOccupation = updated.occupationSummary.trimmingCharacters(in: .whitespacesAndNewlines)
        let dob = updated.normalizedDateOfBirthForAPI
        var fieldErrors: [String: String] = [:]

        if trimmedName.isEmpty || trimmedName.utf16.count > 120 {
            fieldErrors["fullName"] = "Họ và tên phải dài từ 1 đến 120 ký tự."
        }
        if let dob {
            if !updated.isValidDateOfBirthForAPI {
                fieldErrors["dateOfBirth"] = "Ngày sinh không hợp lệ (định dạng YYYY-MM-DD)."
            }
        }
        if !updated.isValidPhoneForAPI {
            fieldErrors["phone"] = "Số điện thoại Việt Nam không hợp lệ, ví dụ: 0912345678."
        }
        if trimmedOccupation.utf16.count > 240 {
            fieldErrors["occupationSummary"] = "Nghề nghiệp tối đa 240 ký tự."
        }
        if !fieldErrors.isEmpty {
            return .failure(FinTrustAppError(
                code: .validation,
                message: fieldErrors.values.first ?? "Vui lòng kiểm tra lại thông tin cá nhân.",
                fieldErrors: fieldErrors
            ))
        }

        let previousName = profile.fullName.trimmingCharacters(in: .whitespacesAndNewlines)
        let previousDob = profile.normalizedDateOfBirthForAPI
        let identityFieldsChanged = (previousName != trimmedName) || (previousDob != dob)

        if !isPreview {
            guard let session = currentSession else {
                return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
            }
            let normalizedPhone = updated.normalizedPhoneForAPI
            var body: [String: Any] = [
                "fullName": trimmedName,
                "phone": normalizedPhone,
                "occupationSummary": trimmedOccupation
            ]
            if let dob {
                body["dateOfBirth"] = dob
            }
            let result: Result<BorrowerProfileDTO, FinTrustAppError> = await api.request(
                "borrower/profile",
                method: "PUT",
                token: session.token,
                body: body
            )
            switch result {
            case .success(let dto):
                let fallbackEmail = updated.email.isEmpty ? (session.email ?? profile.email) : updated.email
                let resolvedName = dto.fullName ?? trimmedName
                let merged = BorrowerProfile(
                    fullName: resolvedName,
                    email: fallbackEmail,
                    dateOfBirth: dto.dateOfBirth ?? dob,
                    phoneNumber: dto.phone ?? normalizedPhone,
                    occupationSummary: dto.occupationSummary ?? trimmedOccupation,
                    version: dto.effectiveVersion,
                    updatedAt: dto.updatedAt
                )
                profile = merged
                currentSession = DemoSession(
                    userId: session.userId,
                    displayName: resolvedName,
                    role: session.role,
                    orgId: session.orgId,
                    token: session.token,
                    email: session.email,
                    emailVerified: session.emailVerified,
                    expiresAt: session.expiresAt
                )
                if identityFieldsChanged {
                    await refreshOnboarding()
                    await refreshIdentityStatus()
                }
                return .success(merged)
            case .failure(let error):
                if error.code == .unauthenticated {
                    await handleExpiredOrInvalidSession()
                }
                return .failure(error)
            }
        }

        var local = updated
        local.fullName = trimmedName
        local.dateOfBirth = dob
        local.phoneNumber = updated.normalizedPhoneForAPI
        local.occupationSummary = trimmedOccupation
        local.version = (profile.version ?? 0) + 1
        local.updatedAt = ISO8601DateFormatter().string(from: Date())
        profile = local
        if let session = currentSession {
            currentSession = DemoSession(
                userId: session.userId,
                displayName: trimmedName,
                role: session.role,
                orgId: session.orgId,
                token: session.token,
                email: session.email,
                emailVerified: session.emailVerified,
                expiresAt: session.expiresAt
            )
        }
        if identityFieldsChanged && kycRecord.status == .verified {
            kycRecord = BorrowerKycRecord(
                status: .retryRequired,
                referenceCode: kycRecord.referenceCode,
                verifiedAt: nil,
                note: "Họ tên hoặc ngày sinh đã thay đổi. Vui lòng xác minh căn cước lại.",
                verifiedFullName: nil,
                verifiedDateOfBirth: nil,
                isSimulated: true
            )
        }
        return .success(local)
    }

    func refreshOnboarding() async {
        guard let session = currentSession else {
            onboardingPhase = .idle
            return
        }
        if isPreview {
            onboardingPhase = .loaded
            return
        }

        onboardingPhase = .loading
        let result: Result<V2OnboardingDTO, FinTrustAppError> = await api.request(
            "borrower/onboarding",
            token: session.token
        )
        guard currentSession?.token == session.token else { return }
        switch result {
        case .success(let dto):
            applyOnboardingDTO(dto)
            onboardingPhase = .loaded
        case .failure(let error):
            if error.code == .unauthenticated {
                await handleExpiredOrInvalidSession()
                onboardingPhase = .failed("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.")
            } else if error.code == .notFound {
                onboardingPhase = .failed("Không tìm thấy thông tin xác minh trên máy chủ. Vui lòng thử lại sau.")
            } else {
                onboardingPhase = .failed(error.message)
            }
        }
    }

    private func applyOnboardingDTO(_ dto: V2OnboardingDTO, referenceHint: String? = nil) {
        let note: String? = switch dto.identityStatus {
        case .verified:
            "Đã xác minh căn cước thành công."
        case .retryRequired:
            "Xác minh chưa đạt. Vui lòng kiểm tra thông tin và thử lại."
        case .unverified:
            nil
        }
            kycRecord = BorrowerKycRecord(
                status: dto.identityStatus,
                referenceCode: referenceHint ?? kycRecord.referenceCode ?? (dto.identityStatus == .verified ? "ID-DEMO-001" : nil),
                verifiedAt: dto.identityStatus == .unverified ? nil : (kycRecord.verifiedAt ?? ISO8601DateFormatter().string(from: Date())),
                note: note,
                verifiedFullName: dto.identityStatus == .verified ? kycRecord.verifiedFullName : nil,
                verifiedDateOfBirth: dto.identityStatus == .verified ? kycRecord.verifiedDateOfBirth : nil,
                isSimulated: true
            )
        consentStatus = dto.consentStatus
        let needsReconsent = (dto.consentStatus == .expired || dto.consentStatus == .revoked)
        if needsReconsent {
            consentIdempotencyKey = nil
        }

        let existingById = Dictionary(uniqueKeysWithValues: bankLinkState.accounts.map { ($0.id, $0) })
        let mappedAccounts = dto.accounts.map { acc -> DemoBankAccount in
            let prev = existingById[acc.id]
            let resolvedBankName: String = {
                if let prevName = prev?.bankName, prevName != "Ngân hàng Demo" {
                    return prevName
                }
                if let link = activeBankLinkRecord,
                   acc.linked,
                   (acc.accountMask == link.accountMask || acc.primary) {
                    return link.bankName
                }
                return prev?.bankName ?? "Ngân hàng Demo"
            }()
            return DemoBankAccount(
                id: acc.id,
                bankName: resolvedBankName,
                maskedAccountNumber: acc.accountMask,
                accountPurpose: acc.label,
                isIncomePrimarySuggested: acc.primary,
                isPrimary: acc.primary,
                demoBalanceVnd: prev?.demoBalanceVnd ?? 0,
                hasKnownBalance: prev?.hasKnownBalance ?? false,
                isLinked: acc.linked,
                status: "ACTIVE"
            )
        }
        let hasLinked = mappedAccounts.contains { $0.isLinked }
        onboardingSyncStatus = dto.syncStatus ?? (hasLinked ? .synced : .notSynced)
        let nextStatus: BankLinkStatus = hasLinked ? .linked : .unlinked
        bankLinkState = BankLinkState(
            status: nextStatus,
            consentAccepted: dto.consentStatus == .active,
            consentedAt: needsReconsent ? nil : bankLinkState.consentedAt,
            consentId: needsReconsent ? nil : bankLinkState.consentId,
            accounts: mappedAccounts,
            disconnectReason: needsReconsent
                ? "Đồng ý chia sẻ dữ liệu đã \(dto.consentStatus == .expired ? "hết hạn" : "bị thu hồi"). Vui lòng xác nhận đồng ý lại để tiếp tục."
                : (nextStatus == .linked ? nil : bankLinkState.disconnectReason)
        )
    }

    func submitDemoKyc(referenceCode: String, simulateFailure: Bool = false) async -> Result<BorrowerKycRecord, FinTrustAppError> {
        let trimmed = referenceCode.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        guard !trimmed.isEmpty else {
            return .failure(FinTrustAppError(
                code: .validation,
                message: "Vui lòng nhập số CCCD hoặc mã xác minh."
            ))
        }

        let isRetryScenario = simulateFailure || trimmed.contains("RETRY") || trimmed.contains("FAIL")

        if !isPreview {
            guard let session = currentSession else {
                return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
            }
            let scenario = isRetryScenario ? "RETRY" : "PASS"
            let result: Result<V2OnboardingDTO, FinTrustAppError> = await api.request(
                "borrower/identity/verify",
                method: "POST",
                token: session.token,
                body: ["scenario": scenario]
            )
            switch result {
            case .success(let dto):
                applyOnboardingDTO(dto, referenceHint: isRetryScenario ? "ID-DEMO-RETRY" : trimmed)
                onboardingPhase = .loaded
                if dto.identityStatus == .verified {
                    return .success(kycRecord)
                }
                return .failure(FinTrustAppError(
                    code: .validation,
                    message: kycRecord.note ?? "Xác minh chưa đạt. Vui lòng thử lại."
                ))
            case .failure(let error):
                if error.code == .unauthenticated {
                    await handleExpiredOrInvalidSession()
                }
                return .failure(error)
            }
        }

        let now = ISO8601DateFormatter().string(from: Date())
        if isRetryScenario {
            let record = BorrowerKycRecord(
                status: .retryRequired,
                referenceCode: trimmed,
                verifiedAt: now,
                note: "Thông tin xác minh chưa khớp. Vui lòng kiểm tra lại và thực hiện xác minh lại."
            )
            kycRecord = record
            persistPreviewOnboardingIfEnabled()
            return .failure(FinTrustAppError(code: .validation, message: record.note ?? "Xác minh cần thử lại."))
        }

        let record = BorrowerKycRecord(
            status: .verified,
            referenceCode: trimmed,
            verifiedAt: now,
            note: "Đã xác minh căn cước mô phỏng."
        )
        kycRecord = record
        persistPreviewOnboardingIfEnabled()
        return .success(record)
    }

    // MARK: - v0.4 Simulated Identity Verification Session Flow (fintrust-identity-v1)

    private static func deterministicPreviewSampleId(for userId: String) -> String {
        var hash: UInt64 = 5381
        for byte in userId.utf8 {
            hash = ((hash << 5) &+ hash) &+ UInt64(byte)
        }
        let tenDigits = String(format: "%010llu", hash % 10_000_000_000)
        return "04\(tenDigits)"
    }

    func refreshIdentityStatus() async {
        guard !isPreview, let session = currentSession else { return }
        let result: Result<IdentityStatusDTO, FinTrustAppError> = await api.request(
            "borrower/identity/status",
            token: session.token
        )
        guard currentSession?.token == session.token else { return }
        if case .success(let dto) = result {
            applyIdentityStatusDTO(dto)
        }
    }

    private func applyIdentityStatusDTO(_ dto: IdentityStatusDTO) {
        let preview = dto.session?.preview
        let note: String? = switch dto.identityStatus {
        case .verified:
            "Đã xác minh mô phỏng"
        case .retryRequired:
            "Cần xác minh lại căn cước mẫu."
        case .unverified:
            nil
        }
        kycRecord = BorrowerKycRecord(
            status: dto.identityStatus,
            referenceCode: preview?.sampleIdentityNumber ?? (dto.identityStatus == .verified ? kycRecord.referenceCode : nil),
            verifiedAt: dto.verifiedAt ?? dto.session?.verifiedAt,
            note: note,
            verifiedFullName: preview?.fullName,
            verifiedDateOfBirth: preview?.dateOfBirth,
            isSimulated: true
        )
    }

    func startIdentityVerificationSession() async -> Result<IdentityVerificationSession, FinTrustAppError> {
        guard let session = currentSession else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
        }
        guard profile.isIdentityProfileReady else {
            return .failure(FinTrustAppError(
                code: .validation,
                message: "Vui lòng cập nhật đầy đủ họ tên và ngày sinh trong mục Thông tin cá nhân trước khi xác minh."
            ))
        }

        if isPreview {
            let sessionId = UUID().uuidString.lowercased()
            let expiresAt = ISO8601DateFormatter().string(from: Date().addingTimeInterval(1800))
            return .success(IdentityVerificationSession(
                id: sessionId,
                profileVersion: max(1, profile.version ?? 1),
                status: "PENDING",
                frontCaptured: false,
                backCaptured: false,
                preview: nil,
                expiresAt: expiresAt,
                verifiedAt: nil
            ))
        }

        // Ensure we have latest profileVersion from server before creating session
        if (profile.version ?? 0) <= 0 {
            await refreshProfile()
        }
        let version = profile.version ?? 0
        guard version > 0 else {
            return .failure(FinTrustAppError(
                code: .preconditionFailed,
                message: "Vui lòng lưu Thông tin cá nhân trước khi bắt đầu xác minh căn cước."
            ))
        }

        let result: Result<IdentityVerificationSession, FinTrustAppError> = await api.request(
            "borrower/identity/sessions",
            method: "POST",
            token: session.token,
            body: ["profileVersion": version]
        )
        if case .failure(let error) = result, error.code == .unauthenticated {
            await handleExpiredOrInvalidSession()
        }
        return result
    }

    func loanWizardDraftKey(_ packageVersionId: String) -> String? {
        guard let borrower = currentSession?.userId else { return nil }
        return LoanWizardDraft.key(server: api.baseURL, borrower: borrower, packageVersion: packageVersionId)
    }

    func fetchLoanWizardDraft(_ packageVersionId: String) async -> Result<LoanWizardVersion?, FinTrustAppError> {
        guard let token = currentSession?.token else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
        }
        if isPreview { return .success(nil) }
        return await api.requestOptional("borrower/application-wizard-drafts/\(packageVersionId)", token: token)
    }

    func saveLoanWizardDraft(_ version: LoanWizardVersion, for packageVersionId: String) async -> Result<LoanWizardVersion, FinTrustAppError> {
        guard let token = currentSession?.token else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
        }
        if isPreview { return .success(version) }
        do {
            var body: [String: Any] = ["revision": version.revision, "data": NSNull()]
            if let data = version.data {
                body["data"] = try JSONSerialization.jsonObject(with: JSONEncoder().encode(data))
            }
            return await api.request("borrower/application-wizard-drafts/\(packageVersionId)",
                                     method: "PUT", token: token, body: body)
        } catch {
            return .failure(FinTrustAppError(code: .storageError, message: "Không thể mã hóa bản nháp."))
        }
    }

    func recordIdentityCardCapture(
        session: IdentityVerificationSession,
        side: IdentityCardSide
    ) async -> Result<IdentityVerificationSession, FinTrustAppError> {
        guard let authSession = currentSession else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
        }

        if isPreview {
            var updated = session
            if side == .front {
                updated.frontCaptured = true
            } else {
                updated.backCaptured = true
            }
            if updated.frontCaptured && updated.backCaptured {
                updated.preview = IdentityVerificationPreview(
                    fullName: profile.fullName,
                    dateOfBirth: profile.normalizedDateOfBirthForAPI ?? "",
                    sampleIdentityNumber: Self.deterministicPreviewSampleId(for: authSession.userId)
                )
            }
            return .success(updated)
        }

        let encodedId = session.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? session.id
        let result: Result<IdentityVerificationSession, FinTrustAppError> = await api.request(
            "borrower/identity/sessions/\(encodedId)/captures/\(side.rawValue)",
            method: "PUT",
            token: authSession.token,
            body: ["captured": true]
        )
        if case .failure(let error) = result, error.code == .unauthenticated {
            await handleExpiredOrInvalidSession()
        }
        return result
    }

    func confirmIdentityVerification(session: IdentityVerificationSession) async -> Result<BorrowerKycRecord, FinTrustAppError> {
        guard let authSession = currentSession else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
        }
        guard session.frontCaptured && session.backCaptured else {
            return .failure(FinTrustAppError(
                code: .preconditionFailed,
                message: "Cần ghi nhận cả hai mặt căn cước trước khi xác nhận."
            ))
        }

        if isPreview {
            let now = ISO8601DateFormatter().string(from: Date())
            let sampleId = session.preview?.sampleIdentityNumber ?? Self.deterministicPreviewSampleId(for: authSession.userId)
            let record = BorrowerKycRecord(
                status: .verified,
                referenceCode: sampleId,
                verifiedAt: now,
                note: "Đã xác minh mô phỏng",
                verifiedFullName: session.preview?.fullName ?? profile.fullName,
                verifiedDateOfBirth: session.preview?.dateOfBirth ?? profile.dateOfBirth,
                isSimulated: true
            )
            kycRecord = record
            persistPreviewOnboardingIfEnabled()
            return .success(record)
        }

        let encodedId = session.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? session.id
        let result: Result<IdentityVerificationSession, FinTrustAppError> = await api.request(
            "borrower/identity/sessions/\(encodedId)/complete",
            method: "POST",
            token: authSession.token,
            body: ["confirmed": true]
        )
        switch result {
        case .success(let completed):
            let record = BorrowerKycRecord(
                status: .verified,
                referenceCode: completed.preview?.sampleIdentityNumber ?? session.preview?.sampleIdentityNumber,
                verifiedAt: completed.verifiedAt ?? ISO8601DateFormatter().string(from: Date()),
                note: "Đã xác minh mô phỏng",
                verifiedFullName: completed.preview?.fullName ?? session.preview?.fullName ?? profile.fullName,
                verifiedDateOfBirth: completed.preview?.dateOfBirth ?? session.preview?.dateOfBirth ?? profile.dateOfBirth,
                isSimulated: true
            )
            kycRecord = record
            onboardingPhase = .loaded
            await refreshOnboarding()
            await refreshIdentityStatus()
            return .success(kycRecord)
        case .failure(let error):
            if error.code == .unauthenticated {
                await handleExpiredOrInvalidSession()
            }
            return .failure(error)
        }
    }

    func cancelIdentityVerification(sessionId: String) async {
        guard !isPreview, let authSession = currentSession else { return }
        let encodedId = sessionId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? sessionId
        let _: Result<IdentityVerificationSession, FinTrustAppError> = await api.request(
            "borrower/identity/sessions/\(encodedId)/cancel",
            method: "POST",
            token: authSession.token,
            body: [:]
        )
    }

    func resetKycToUnverified() {
        guard isPreview else { return }
        kycRecord = BorrowerKycRecord(status: .unverified, referenceCode: nil, verifiedAt: nil, note: nil)
        persistPreviewOnboardingIfEnabled()
    }

    func linkDemoBankAccounts(
        consentAccepted: Bool,
        targetAccountId: String? = nil,
        simulateFailure: Bool = false
    ) async -> Result<BankLinkState, FinTrustAppError> {
        guard consentAccepted else {
            return .failure(FinTrustAppError(
                code: .validation,
                message: "Bạn cần đọc phạm vi chia sẻ dữ liệu và xác nhận đồng ý trước khi liên kết ngân hàng."
            ))
        }

        if !isPreview {
            guard let session = currentSession else {
                return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
            }

            if simulateFailure {
                let message = "Không thể kết nối cổng ngân hàng demo (lỗi mô phỏng). Vui lòng thử lại."
                bankLinkState.status = .disconnected
                bankLinkState.disconnectReason = message
                return .failure(FinTrustAppError(code: .networkUnavailable, message: message))
            }

            // 1. Record consent BEFORE syncing/linking bank account (idempotent; new key if expired/revoked)
            let resolvedConsentId: String
            if let existingConsentId = bankLinkState.consentId, consentStatus == .active {
                resolvedConsentId = existingConsentId
            } else {
                if consentStatus == .expired || consentStatus == .revoked {
                    consentIdempotencyKey = nil
                }
                let consentKey = consentIdempotencyKey ?? "consent-\(session.userId)-\(UUID().uuidString.prefix(12).lowercased())"
                consentIdempotencyKey = consentKey
                let consentResult: Result<V2ConsentCreatedDTO, FinTrustAppError> = await api.request(
                    "borrower/consents",
                    method: "POST",
                    token: session.token,
                    headers: ["Idempotency-Key": consentKey],
                    body: [
                        "purpose": "BANK_READ",
                        "recipientOrganizationId": NSNull(),
                        "policyVersion": "DEMO-1",
                        "scopes": ["balances", "transactions"]
                    ]
                )
                switch consentResult {
                case .success(let createdConsent):
                    resolvedConsentId = createdConsent.id
                    consentStatus = .active
                    bankLinkState.consentAccepted = true
                    bankLinkState.consentId = createdConsent.id
                    bankLinkState.consentedAt = ISO8601DateFormatter().string(from: Date())
                    bankLinkState.disconnectReason = nil
                case .failure(let error):
                    if error.code == .unauthenticated {
                        await handleExpiredOrInvalidSession()
                    }
                    return .failure(error)
                }
            }

            // 2. Ensure owned mock bank accounts are loaded from /borrower/onboarding
            if bankLinkState.accounts.isEmpty {
                await refreshOnboarding()
            }
            guard let chosenAccount = bankLinkState.accounts.first(where: { $0.id == targetAccountId })
                    ?? bankLinkState.accounts.first(where: { $0.status == "ACTIVE" && $0.isPrimary })
                    ?? bankLinkState.accounts.first(where: { $0.status == "ACTIVE" }) else {
                return .failure(FinTrustAppError(
                    code: .notFound,
                    message: "Không tìm thấy tài khoản ngân hàng khả dụng để liên kết."
                ))
            }

            // 3. Link owned account with stable Idempotency-Key so retries never duplicate
            let linkKey = bankLinkIdempotencyKeys[chosenAccount.id]
                ?? "link-\(session.userId)-\(chosenAccount.id)-\(UUID().uuidString.prefix(8).lowercased())"
            bankLinkIdempotencyKeys[chosenAccount.id] = linkKey
            let encodedAccountId = chosenAccount.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? chosenAccount.id
            let linkResult: Result<V2OnboardingDTO, FinTrustAppError> = await api.request(
                "borrower/bank-accounts/\(encodedAccountId)/link",
                method: "POST",
                token: session.token,
                headers: ["Idempotency-Key": linkKey],
                body: [
                    "consentId": resolvedConsentId,
                    "primary": true
                ]
            )
            switch linkResult {
            case .success(let dto):
                applyOnboardingDTO(dto)
                bankLinkState.disconnectReason = nil
                onboardingPhase = .loaded
                await refreshAssessment()
                return .success(bankLinkState)
            case .failure(let error):
                if error.code == .preconditionFailed {
                    // Consent may have expired/been revoked; force user to re-consent with a fresh Idempotency-Key
                    bankLinkState.consentId = nil
                    bankLinkState.consentAccepted = false
                    consentIdempotencyKey = nil
                    bankLinkIdempotencyKeys.removeValue(forKey: chosenAccount.id)
                    await refreshOnboarding()
                }
                bankLinkState.disconnectReason = error.message
                if error.code == .unauthenticated {
                    await handleExpiredOrInvalidSession()
                }
                return .failure(error)
            }
        }

        if simulateFailure {
            let message = "Không thể kết nối cổng ngân hàng demo (lỗi mô phỏng). Vui lòng thử lại."
            bankLinkState = BankLinkState(
                status: .disconnected,
                consentAccepted: true,
                consentedAt: nil,
                consentId: nil,
                accounts: bankLinkState.accounts,
                disconnectReason: message
            )
            persistPreviewOnboardingIfEnabled()
            return .failure(FinTrustAppError(code: .networkUnavailable, message: message))
        }

        let now = ISO8601DateFormatter().string(from: Date())
        let accountsList = bankLinkState.accounts.isEmpty ? PreviewFixtures.defaultDemoBankAccounts() : bankLinkState.accounts
        consentStatus = .active
        bankLinkState = BankLinkState(
            status: .linked,
            consentAccepted: true,
            consentedAt: now,
            consentId: bankLinkState.consentId ?? "preview-consent",
            accounts: accountsList,
            disconnectReason: nil
        )

        if let session = currentSession, assessment == nil || assessment?.readinessStatus == .pending {
            assessment = PreviewFixtures.assessmentsByUserId[session.userId] ?? BorrowerAssessment(
                fts: nil,
                readinessStatus: .pending,
                mockInsight: "Đã liên kết tài khoản ngân hàng mô phỏng. Điểm tổng FTS đang chờ hệ thống đánh giá theo bảng quy đổi đã duyệt.",
                recordedAt: now
            )
            assessmentPhase = .loaded
        }

        persistPreviewOnboardingIfEnabled()
        return .success(bankLinkState)
    }

    func selectPrimaryBankAccount(id: String) async {
        // Marking primary account does NOT automatically add points to FTS score
        if !isPreview {
            _ = await linkDemoBankAccounts(consentAccepted: true, targetAccountId: id)
            return
        }
        bankLinkState.accounts = bankLinkState.accounts.map { account in
            var copy = account
            copy.isPrimary = (account.id == id)
            return copy
        }
        persistPreviewOnboardingIfEnabled()
    }

    func disconnectDemoBank() async {
        if !isPreview, let session = currentSession {
            if let activeLink = activeBankLinkRecord {
                let encodedId = activeLink.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? activeLink.id
                let result: Result<BankLinkRecordDTO, FinTrustAppError> = await api.request(
                    "borrower/bank-link/links/\(encodedId)/cancel",
                    method: "POST",
                    token: session.token,
                    body: [:]
                )
                switch result {
                case .success:
                    activeBankLinkRecord = nil
                    await refreshOnboarding()
                    await refreshBankLinkStatus()
                    await refreshAssessment()
                    bankLinkState.disconnectReason = "Bạn đã hủy liên kết tài khoản ngân hàng. Hãy liên kết lại trước khi tính điểm mới hoặc nộp hồ sơ."
                case .failure(let error):
                    bankLinkState.disconnectReason = error.message
                }
                return
            }
            if let target = bankLinkState.accounts.first(where: { $0.isLinked && $0.isPrimary })
                ?? bankLinkState.accounts.first(where: { $0.isLinked }) {
                let result: Result<BankAccountUnlinkResultDTO, FinTrustAppError> = await api.request(
                    "borrower/bank-accounts/unlink",
                    method: "POST",
                    token: session.token,
                    body: ["accountId": target.id]
                )
                switch result {
                case .success:
                    await refreshOnboarding()
                    await refreshAssessment()
                    bankLinkState.disconnectReason = "Bạn đã hủy liên kết tài khoản ngân hàng. Hãy liên kết lại trước khi nộp hồ sơ."
                case .failure(let error):
                    bankLinkState.disconnectReason = error.message
                }
                return
            }
        }
        activeBankLinkRecord = nil
        bankLinkState.status = .disconnected
        bankLinkState.disconnectReason = "Kết nối ngân hàng đã ngắt. Hãy liên kết lại trước khi nộp hồ sơ."
        persistPreviewOnboardingIfEnabled()
    }

    // MARK: - v0.4 Simulated Bank Link (fintrust-bank-link-v1) & Score Calculate

    func refreshBankLinkStatus() async {
        guard !isPreview, let session = currentSession else { return }
        let result: Result<BankLinkStatusDTO, FinTrustAppError> = await api.request(
            "borrower/bank-link",
            token: session.token
        )
        guard currentSession?.token == session.token else { return }
        if case .success(let dto) = result {
            applyBankLinkStatusDTO(dto)
        }
    }

    private func applyBankLinkStatusDTO(_ dto: BankLinkStatusDTO) {
        if dto.status == "LINKED", let link = dto.link {
            activeBankLinkRecord = link
            // The link ID is only for unlinking. Loan submission must send the payout account ID.
            guard let payoutAccountId = link.payoutAccountId else { return }
            let mapped = DemoBankAccount(
                id: payoutAccountId,
                bankName: link.bankName,
                maskedAccountNumber: link.accountMask,
                accountPurpose: "Tài khoản liên kết mô phỏng",
                isIncomePrimarySuggested: true,
                isPrimary: true,
                demoBalanceVnd: 0,
                hasKnownBalance: false,
                isLinked: true,
                status: "ACTIVE"
            )
            consentStatus = .active
            onboardingSyncStatus = .synced
            bankLinkState = BankLinkState(
                status: .linked,
                consentAccepted: true,
                consentedAt: link.linkedAt,
                consentId: link.consentId,
                accounts: [mapped],
                disconnectReason: nil
            )
        } else {
            activeBankLinkRecord = nil
            if dto.status == "EXPIRED" {
                consentStatus = .expired
                bankLinkState.status = .disconnected
                bankLinkState.disconnectReason = "Đồng ý chia sẻ dữ liệu đã hết hạn. Vui lòng liên kết lại."
            } else if dto.status == "CANCELLED" {
                bankLinkState.status = .disconnected
            } else if bankLinkState.accounts.isEmpty {
                bankLinkState.status = .unlinked
            }
        }
    }

    func fetchSimulatedBanks() async -> Result<[SimulatedBankCatalogItem], FinTrustAppError> {
        guard let session = currentSession else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
        }

        if isPreview {
            let catalog = SimulatedBankCatalogItem.previewFallbackCatalog
            simulatedBanks = catalog
            return .success(catalog)
        }

        let result: Result<SimulatedBankCatalogResponseDTO, FinTrustAppError> = await api.request(
            "borrower/banks",
            token: session.token
        )
        guard currentSession?.token == session.token else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Phiên đăng nhập đã thay đổi."))
        }
        switch result {
        case .success(let response):
            simulatedBanks = response.banks
            return .success(response.banks)
        case .failure(let error):
            if error.code == .unauthenticated {
                await handleExpiredOrInvalidSession()
            }
            return .failure(error)
        }
    }

    func prepareBankLinkSession(
        bank: SimulatedBankCatalogItem,
        sampleAccountNumber: String
    ) async -> Result<BankLinkPrepareSession, FinTrustAppError> {
        guard let session = currentSession else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
        }
        guard kycRecord.status == .verified else {
            return .failure(FinTrustAppError(
                code: .preconditionFailed,
                message: "Bạn cần hoàn tất xác minh căn cước trước khi liên kết ngân hàng."
            ))
        }
        let cleanedNumber = sampleAccountNumber
            .replacingOccurrences(of: " ", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanedNumber.isEmpty, cleanedNumber.allSatisfy(\.isNumber) else {
            return .failure(FinTrustAppError(
                code: .validation,
                message: "Vui lòng nhập số tài khoản mẫu hợp lệ (chỉ gồm chữ số)."
            ))
        }

        if isPreview {
            try? await Task.sleep(for: .milliseconds(350))
            guard bank.sampleAccounts.contains(where: { $0.accountNumber == cleanedNumber }) else {
                return .failure(FinTrustAppError(
                    code: .sampleAccountNotFound,
                    message: "Số tài khoản mẫu không khớp với ngân hàng \(bank.displayName)."
                ))
            }
            let last4 = String(cleanedNumber.suffix(4))
            let prepared = BankLinkPrepareSession(
                id: UUID().uuidString.lowercased(),
                status: "PENDING",
                bankCode: bank.code,
                bankName: bank.displayName,
                accountMask: "****\(last4)",
                expiresAt: ISO8601DateFormatter().string(from: Date().addingTimeInterval(900)),
                simulation: true,
                consent: BankLinkConsentDTO(
                    policyVersion: "FINTRUST-BANK-DEMO-2",
                    durationDays: 30,
                    scopes: ["monthlyEssentialExpenseVnd", "hasDebt", "outstandingDebtVnd", "remainingDebtMonths", "monthlyIncomeHistoryVnd", "monthlyExpenseExcludingDebtVnd", "reserveBalanceVnd", "monthlyDebtPaymentVnd"],
                    purpose: "Tính điểm sức khỏe tài chính mô phỏng",
                    access: "FinTrust xử lý dữ liệu mẫu. Đối tác xem kết quả theo quyền chia sẻ của từng hồ sơ vay.",
                    revocation: "Hủy liên kết trong Tài khoản để ngừng sử dụng nguồn dữ liệu này."
                ),
                link: nil
            )
            return .success(prepared)
        }

        let result: Result<BankLinkPrepareSession, FinTrustAppError> = await api.request(
            "borrower/bank-link/sessions",
            method: "POST",
            token: session.token,
            body: [
                "bankCode": bank.code,
                "accountNumber": cleanedNumber
            ]
        )
        if case .failure(let error) = result, error.code == .unauthenticated {
            await handleExpiredOrInvalidSession()
        }
        return result
    }

    func confirmBankLinkSession(_ prepared: BankLinkPrepareSession) async -> Result<BankLinkState, FinTrustAppError> {
        guard let session = currentSession else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
        }

        if isPreview {
            try? await Task.sleep(for: .milliseconds(450))
            let now = ISO8601DateFormatter().string(from: Date())
            let link = BankLinkRecordDTO(
                id: UUID().uuidString.lowercased(),
                status: "LINKED",
                bankCode: prepared.bankCode,
                bankName: prepared.bankName,
                accountMask: prepared.accountMask,
                payoutAccountId: UUID().uuidString.lowercased(),
                consentId: UUID().uuidString.lowercased(),
                snapshotId: UUID().uuidString.lowercased(),
                linkedAt: now,
                consentExpiresAt: ISO8601DateFormatter().string(from: Date().addingTimeInterval(30 * 86400)),
                simulation: true
            )
            applyBankLinkStatusDTO(BankLinkStatusDTO(status: "LINKED", link: link, pendingSession: nil))
            assessment = BorrowerAssessment(
                fts: nil,
                readinessStatus: .pending,
                mockInsight: "Tài khoản ngân hàng mẫu đã liên kết. Bấm Tính điểm sức khỏe tài chính để xem kết quả.",
                recordedAt: nil
            )
            assessmentPhase = .loaded
            persistPreviewOnboardingIfEnabled()
            return .success(bankLinkState)
        }

        let encodedId = prepared.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? prepared.id
        let result: Result<BankLinkRecordDTO, FinTrustAppError> = await api.request(
            "borrower/bank-link/sessions/\(encodedId)/confirm",
            method: "POST",
            token: session.token,
            body: [
                "accepted": true,
                "consentPolicyVersion": prepared.consent.policyVersion
            ]
        )
        switch result {
        case .success(let link):
            applyBankLinkStatusDTO(BankLinkStatusDTO(status: "LINKED", link: link, pendingSession: nil))
            await refreshOnboarding()
            await refreshBankLinkStatus()
            await refreshAssessment()
            return .success(bankLinkState)
        case .failure(let error):
            if error.code == .unauthenticated {
                await handleExpiredOrInvalidSession()
            }
            return .failure(error)
        }
    }

    func cancelBankLinkSession(sessionId: String) async {
        guard !isPreview, let session = currentSession else { return }
        let encodedId = sessionId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? sessionId
        let _: Result<BankLinkPrepareSession, FinTrustAppError> = await api.request(
            "borrower/bank-link/sessions/\(encodedId)/cancel",
            method: "POST",
            token: session.token,
            body: [:]
        )
    }

    func calculateFinancialHealthScore() async -> Result<BorrowerAssessment, FinTrustAppError> {
        guard !isCalculatingScore else {
            if let existing = assessment {
                return .success(existing)
            }
            return .failure(FinTrustAppError(code: .conflict, message: "Đang tính điểm sức khỏe tài chính..."))
        }
        guard let session = currentSession else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
        }
        isCalculatingScore = true
        defer { isCalculatingScore = false }

        if isPreview {
            try? await Task.sleep(for: .milliseconds(250))
            let alreadyScored = assessment?.fts != nil
            let computed = BorrowerAssessment(
                fts: 92,
                readinessStatus: .ready,
                mockInsight: "Điểm FTS mô phỏng 92/100 từ bốn thành phần tài chính trong sáu tháng.",
                recordedAt: ISO8601DateFormatter().string(from: Date()),
                engineSource: "DEMO_PREVIEW",
                modelVersion: "FTS-DEMO-0.2",
                alreadyCalculated: alreadyScored,
                components: FtsComponents(cashFlow: 80, repaymentCapacity: 85, savings: 85, reserve: 100, incomeStability: 100)
            )
            assessment = computed
            assessmentPhase = .loaded
            return .success(computed)
        }

        let hadPreviousScore = assessment?.fts != nil
        let result: Result<BorrowerScoreDTO, FinTrustAppError> = await api.request(
            "borrower/score/calculate",
            method: "POST",
            token: session.token,
            body: [:]
        )
        guard currentSession?.token == session.token else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Phiên đăng nhập đã thay đổi."))
        }
        switch result {
        case .success(let dto):
            let insight: String
            if let fts = dto.fts {
                insight = "Điểm tổng FTS mô phỏng \(fts)/100 (\(FtsTier(score: fts).labelVi)). Dữ liệu tổng hợp từ tài khoản ngân hàng mẫu đã liên kết."
            } else if dto.readinessStatus == .insufficientData {
                insight = "Chưa đủ dữ liệu sáu tháng, chi tiêu, dự phòng hoặc nghĩa vụ nợ đã xác nhận để tính FTS."
            } else {
                insight = "Chưa thể tính điểm FTS ở trạng thái hiện tại (\(dto.readinessStatus.labelVi))."
            }
            let mapped = BorrowerAssessment(
                fts: dto.fts,
                readinessStatus: dto.readinessStatus,
                mockInsight: insight,
                recordedAt: dto.recordedAt,
                engineSource: dto.engineSource,
                modelVersion: dto.modelVersion,
                alreadyCalculated: hadPreviousScore && dto.fts != nil,
                borrowerRevision: dto.borrowerRevision,
                components: dto.components,
                requiresConsentRefresh: dto.requiresConsentRefresh
            )
            assessment = mapped
            assessmentPhase = .loaded
            return .success(mapped)
        case .failure(let error):
            if error.code == .unauthenticated {
                await handleExpiredOrInvalidSession()
            }
            return .failure(error)
        }
    }

    func hydrateBorrowerSessionData(emailHint: String?) async {
        guard !isPreview, let session = currentSession else { return }
        let token = session.token
        await fetchLiveProfile(token: token, fallbackEmail: emailHint ?? profile.email, fallbackName: session.displayName)
        await refreshProfile()
        await refreshOnboarding()
        await refreshAssessment()
        await refreshApplications()
        await refreshNotifications()
    }

    private func fetchLiveProfile(token: String, fallbackEmail: String, fallbackName: String) async {
        let result: Result<BorrowerProfileDTO?, FinTrustAppError> = await api.requestOptional(
            "borrower/profile",
            token: token
        )
        guard currentSession?.token == token else { return }
        if case .success(let dto) = result, let dto {
            profile = BorrowerProfile(
                fullName: dto.fullName ?? fallbackName,
                email: fallbackEmail,
                dateOfBirth: dto.dateOfBirth,
                phoneNumber: dto.phone ?? "",
                occupationSummary: dto.occupationSummary ?? profile.occupationSummary,
                version: dto.effectiveVersion,
                updatedAt: dto.updatedAt
            )
        } else {
            profile = BorrowerProfile(fullName: fallbackName, email: fallbackEmail, phoneNumber: "", occupationSummary: "")
        }
    }

    private func fetchLiveIdentity(token: String) async {
        let result: Result<IdentityVerificationDTO, FinTrustAppError> = await api.request(
            "borrower/identity",
            token: token
        )
        guard currentSession?.token == token else { return }
        if case .success(let dto) = result {
            let note: String? = switch dto.status {
            case .verified:
                "Đã xác minh danh tính mô phỏng thành công."
            case .retryRequired:
                "Xác minh mẫu chưa đạt. Hãy thử lại với mã hợp lệ ID-DEMO-001."
            case .unverified:
                nil
            }
            kycRecord = BorrowerKycRecord(
                status: dto.status,
                referenceCode: dto.reference,
                verifiedAt: dto.verifiedAt,
                note: note
            )
        }
    }

    private func fetchLiveBankAccounts(token: String) async {
        let result: Result<[DemoBankAccountDTO], FinTrustAppError> = await api.request(
            "borrower/bank-accounts",
            token: token
        )
        guard currentSession?.token == token else { return }
        if case .success(let dtos) = result {
            let existingById = Dictionary(uniqueKeysWithValues: bankLinkState.accounts.map { ($0.id, $0) })
            let mapped = dtos.map { dto -> DemoBankAccount in
                let prev = existingById[dto.id]
                let balance = prev?.hasKnownBalance == true ? (prev?.demoBalanceVnd ?? 0) : 0
                let hasKnown = prev?.hasKnownBalance ?? false
                return DemoBankAccount(
                    id: dto.id,
                    bankName: dto.institutionName,
                    maskedAccountNumber: "•••• \(dto.last4)",
                    accountPurpose: dto.label,
                    isIncomePrimarySuggested: dto.isPrimary || dto.last4 == "1001" || dto.last4 == "0000",
                    isPrimary: dto.isPrimary,
                    demoBalanceVnd: balance,
                    hasKnownBalance: hasKnown,
                    isLinked: dto.linked,
                    status: dto.status
                )
            }
            let hasLinkedPrimary = mapped.contains { $0.isLinked && $0.isPrimary && $0.status == "ACTIVE" }
            let nextStatus: BankLinkStatus = hasLinkedPrimary ? .linked : .unlinked
            bankLinkState = BankLinkState(
                status: nextStatus,
                consentAccepted: hasLinkedPrimary || bankLinkState.consentAccepted,
                consentedAt: bankLinkState.consentedAt,
                consentId: bankLinkState.consentId,
                accounts: mapped,
                disconnectReason: nextStatus == .linked ? nil : bankLinkState.disconnectReason
            )
        }
    }

    func refreshNotifications() async {
        notificationsPhase = .loading
        guard let session = currentSession else {
            notifications = []
            notificationsPhase = .loaded
            return
        }
        if !isPreview {
            let result: Result<[FinTrustNotification], FinTrustAppError>
            if usesV2Inbox {
                let inbox: Result<[V2InboxItem], FinTrustAppError> = await api.request("inbox", token: session.token)
                result = inbox.map { items in items.map { $0.notification(for: session.userId) } }
            } else {
                result = await api.request("notifications", token: session.token)
            }
            guard currentSession?.token == session.token else { return }
            switch result {
            case .success(let list):
                notifications = list
                notificationsPhase = .loaded
            case .failure(let error):
                notificationsPhase = .failed(error.message)
            }
            return
        }
        notificationsPhase = .loaded
    }

    private var usesV2Inbox: Bool {
        api.baseURL.path.split(separator: "/").contains("v2")
    }

    var supportsLookupRequests: Bool { !isPreview && usesV2Inbox }

    func refreshLookupRequests() async {
        guard supportsLookupRequests, let session = currentSession else { return }
        lookupRefreshVersion += 1
        let version = lookupRefreshVersion
        lookupRequestsPhase = .loading
        let result: Result<[LookupRequest], FinTrustAppError> = await api.request(
            "borrower/lookup-requests", token: session.token
        )
        guard currentSession?.token == session.token, lookupRefreshVersion == version else { return }
        switch result {
        case .success(let requests):
            lookupRequests = requests
            lookupRequestsPhase = .loaded
        case .failure(let error):
            lookupRequestsPhase = .failed(error.message)
        }
    }

    func updateLookupConsent(id: String, decision: LookupRequest.ConsentDecision) async -> FinTrustAppError? {
        guard supportsLookupRequests, let session = currentSession else {
            return FinTrustAppError(code: .unauthenticated, message: "Đăng nhập để quản lý quyền tra cứu.")
        }
        let result: Result<LookupRequest, FinTrustAppError> = await api.request(
            "borrower/lookup-requests/\(id)/consent", method: "POST", token: session.token,
            body: ["decision": decision.rawValue]
        )
        guard currentSession?.token == session.token else { return nil }
        switch result {
        case .success(let request):
            lookupRefreshVersion += 1
            lookupRequestsPhase = .loaded
            if let index = lookupRequests.firstIndex(where: { $0.id == id }) {
                lookupRequests[index] = request
            } else {
                lookupRequests.insert(request, at: 0)
            }
            await refreshNotifications()
            return nil
        case .failure(let error):
            return error
        }
    }

    func markNotificationRead(_ id: String) async {
        guard !isPreview, usesV2Inbox, let session = currentSession,
              notifications.contains(where: { $0.id == id && $0.readAt == nil })
        else { return }
        let result: Result<V2InboxItem, FinTrustAppError> = await api.request(
            "inbox/\(id)/read", method: "PUT", token: session.token
        )
        guard currentSession?.token == session.token, case .success(let item) = result,
              let index = notifications.firstIndex(where: { $0.id == id }) else { return }
        notifications[index] = item.notification(for: session.userId)
    }

    private func applyOnboardingFixtures(userId: String, displayName: String, email: String) {
        profile = PreviewFixtures.initialProfile(for: userId, displayName: displayName, email: email)
        kycRecord = PreviewFixtures.initialKyc(for: userId)
        bankLinkState = PreviewFixtures.initialBankLink(for: userId)
        consentStatus = bankLinkState.consentAccepted ? .active : .missing
    }

    private func persistPreviewOnboardingIfEnabled() {
        #if DEBUG
        guard isPreview, persistPreviewOnboarding, let userId = currentSession?.userId else { return }
        let snapshot = PreviewOnboardingSnapshot(
            kycRecord: kycRecord,
            consentStatus: consentStatus,
            bankLinkState: bankLinkState,
            assessment: assessment
        )
        if let data = try? JSONEncoder().encode(snapshot) {
            UserDefaults.standard.set(data, forKey: Self.previewOnboardingDefaultsPrefix + userId)
        }
        #endif
    }

    #if DEBUG
    private func restorePreviewOnboardingSnapshotIfPresent(for userId: String) {
        guard let data = UserDefaults.standard.data(forKey: Self.previewOnboardingDefaultsPrefix + userId),
              let snapshot = try? JSONDecoder().decode(PreviewOnboardingSnapshot.self, from: data) else {
            return
        }
        kycRecord = snapshot.kycRecord
        consentStatus = snapshot.consentStatus
        bankLinkState = snapshot.bankLinkState
        if let savedAssessment = snapshot.assessment {
            assessment = savedAssessment
        }
    }
    #endif

    func signOut(preserveNotice: Bool = false) async {
        let tokenToRevoke = currentSession?.token ?? tokenStore.load()?.token
        wipeLocalSessionAndCaches(clearStoredToken: true)
        selectedTab = .account
        var logoutWarning: String? = nil

        if !isPreview, let tokenToRevoke {
            let result: Result<DemoAPI.EmptyResponse, FinTrustAppError> = await api.request(
                "auth/logout",
                method: "POST",
                token: tokenToRevoke
            )
            if case .failure(let error) = result,
               error.code == .networkUnavailable || error.code == .temporarilyUnavailable {
                logoutWarning = "Đã xóa phiên và token Keychain trên thiết bị; máy chủ chưa phản hồi khi thu hồi từ xa."
            }
        }

        if !preserveNotice, currentSession == nil, tokenStore.load() == nil {
            authNoticeMessage = logoutWarning ?? "Đã đăng xuất và xóa phiên khỏi Keychain."
        }
    }

    func handleExpiredOrInvalidSession() async {
        wipeLocalSessionAndCaches(clearStoredToken: true)
        authNoticeMessage = "Phiên đăng nhập không hợp lệ, đã hết hạn hoặc bị thu hồi. Vui lòng đăng nhập lại."
        selectedTab = .account
    }

    func wipeLocalSessionAndCaches(clearStoredToken: Bool) {
        if clearStoredToken {
            try? tokenStore.clear()
        }
        URLCache.shared.removeAllCachedResponses()
        shouldRetryStoredSession = false
        currentSession = nil
        pendingAuthPrefillPassword = ""
        selectedPackage = nil
        selectedApplicationStatus = nil
        homePath = NavigationPath()
        packagesPath = NavigationPath()
        applicationsPath = NavigationPath()
        postAuthReturnTab = nil
        homeTotalDisbursedVnd = nil
        allApplications = isPreview ? PreviewFixtures.applications : []
        borrowerLoans = []
        loansPhase = .idle
        installmentsByLoanId = [:]
        autopayByLoanId = [:]
        activePaymentInFlightIds = []
        isUpdatingAutopay = false
        activeDetailPollAppIds = []
        assessment = nil
        assessmentPhase = .idle
        notifications = []
        notificationsPhase = .idle
        lookupRequests = []
        lookupRequestsPhase = .idle
        lookupRefreshVersion += 1
        lastSubmissionError = nil
        profile = BorrowerProfile(fullName: "", email: "", phoneNumber: "", occupationSummary: "")
        kycRecord = BorrowerKycRecord(status: .unverified, referenceCode: nil, verifiedAt: nil, note: nil)
        consentStatus = .missing
        onboardingSyncStatus = .notSynced
        onboardingPhase = .idle
        consentIdempotencyKey = nil
        bankLinkIdempotencyKeys = [:]
        bankLinkState = BankLinkState(status: .unlinked, consentAccepted: false, consentedAt: nil, consentId: nil, accounts: [], disconnectReason: nil)
        sessionRestorePhase = .loaded
    }

    func refreshPackages() async {
        packagesPhase = .loading
        if !isPreview {
            let result: Result<[PublicPackage], FinTrustAppError> = await api.request("public/packages")
            switch result {
            case .success(let value):
                packages = value.filter(\.isPubliclyVisible)
                packagesPhase = .loaded
            case .failure(let error):
                packages = []
                if error.code == .notFound {
                    packagesPhase = .failed("Danh mục gói vay hiện chưa khả dụng. Vui lòng thử lại sau.")
                } else {
                    packagesPhase = .failed(error.message)
                }
            }
            return
        }
        try? await Task.sleep(for: .milliseconds(400))

        switch previewPackagesMode {
        case .normal:
            packages = PreviewFixtures.publicPackages.filter(\.isPubliclyVisible)
            packagesPhase = .loaded
        case .loading:
            packagesPhase = .loading
        case .empty:
            packages = []
            packagesPhase = .loaded
        case .networkError:
            packagesPhase = .failed("Không thể tải danh mục gói vay. Vui lòng kiểm tra kết nối và thử lại.")
        }
    }

    func fetchPublicPackageDetail(id: String) async -> Result<PublicPackage, FinTrustAppError> {
        packageDetailPhase = .loading
        if !isPreview {
            let encodedId = id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? id
            let result: Result<PublicPackage, FinTrustAppError> = await api.request("public/packages/\(encodedId)")
            switch result {
            case .success(let pkg):
                guard pkg.isPubliclyVisible else {
                    let err = FinTrustAppError(code: .notFound, message: "Gói vay này hiện chưa được công bố công khai.")
                    packageDetailPhase = .failed(err.message)
                    return .failure(err)
                }
                if let idx = packages.firstIndex(where: { $0.id == pkg.id }) {
                    packages[idx] = pkg
                }
                packageDetailPhase = .loaded
                return .success(pkg)
            case .failure(let error):
                packageDetailPhase = .failed(error.message)
                return .failure(error)
            }
        }

        if let found = packages.first(where: { $0.id == id && $0.isPubliclyVisible }) {
            packageDetailPhase = .loaded
            return .success(found)
        }
        let notFound = FinTrustAppError(code: .notFound, message: "Không tìm thấy gói vay công khai.")
        packageDetailPhase = .failed(notFound.message)
        return .failure(notFound)
    }

    func refreshApplications() async {
        applicationsPhase = .loading
        if !isPreview {
            guard let session = currentSession else {
                applicationsPhase = .loaded
                return
            }
            let result: Result<[V2ApplicationDTO], FinTrustAppError> = await api.request(
                "borrower/applications", token: session.token
            )
            guard currentSession?.token == session.token else { return }
            switch result {
            case .success(let dtos):
                allApplications = dtos.map { mapV2Application($0, preserveExistingBlockchainProof: true) }
                applicationsPhase = .loaded
            case .failure(let error):
                if error.code == .unauthenticated {
                    await handleExpiredOrInvalidSession()
                    applicationsPhase = .failed("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.")
                } else if error.code == .notFound {
                    applicationsPhase = .failed("Danh sách hồ sơ hiện chưa khả dụng. Vui lòng thử lại sau.")
                } else {
                    applicationsPhase = .failed(error.message)
                }
            }
            return
        }
        try? await Task.sleep(for: .milliseconds(350))

        switch previewApplicationsMode {
        case .normal:
            applicationsPhase = .loaded
        case .loading:
            applicationsPhase = .loading
        case .empty:
            applicationsPhase = .loaded
        case .networkError:
            applicationsPhase = .failed("Không thể tải danh sách hồ sơ của bạn. Vui lòng thử lại.")
        }
    }

    func refreshApplicationDetail(id: String) async -> Result<BorrowerApplication, FinTrustAppError> {
        guard !isPreview else {
            if let existing = allApplications.first(where: { $0.id == id }) {
                return .success(existing)
            }
            return .failure(FinTrustAppError(code: .notFound, message: "Không tìm thấy hồ sơ."))
        }
        guard let session = currentSession else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
        }
        let encodedId = id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? id
        let result: Result<V2ApplicationDetailDTO, FinTrustAppError> = await api.request(
            "borrower/applications/\(encodedId)",
            token: session.token
        )
        guard currentSession?.token == session.token else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Phiên đăng nhập đã thay đổi."))
        }
        switch result {
        case .success(let detail):
            let mapped = mapV2Application(detail.application, receipt: detail.receipt)
            if let idx = allApplications.firstIndex(where: { $0.id == mapped.id }) {
                allApplications[idx] = mapped
            } else {
                allApplications.insert(mapped, at: 0)
            }
            return .success(mapped)
        case .failure(let error):
            if error.code == .unauthenticated {
                await handleExpiredOrInvalidSession()
            }
            return .failure(error)
        }
    }

    func fetchLoanTerms(id: String) async -> Result<V2LoanTermsDTO, FinTrustAppError> {
        guard let session = currentSession else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
        }
        if isPreview {
            let app = allApplications.first(where: { $0.id == id })
            let expires = ISO8601DateFormatter().string(from: Date().addingTimeInterval(7 * 86400))
            return .success(V2LoanTermsDTO(
                id: "terms-\(id)",
                version: 1,
                amountVnd: app?.requestedAmountVnd ?? 10_000_000,
                termMonths: app?.termMonths ?? 12,
                annualInterestPct: app?.termsSnapshot.annualInterestPct ?? 12.0,
                accountMask: bankLinkState.primaryAccount?.maskedAccountNumber ?? "****0001",
                expiresAt: expires,
                acceptedAt: nil
            ))
        }
        let result: Result<V2LoanTermsDTO, FinTrustAppError> = await api.request(
            "borrower/applications/\(id)/terms", token: session.token
        )
        guard currentSession?.token == session.token else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Phiên đăng nhập đã thay đổi."))
        }
        return result
    }

    func acceptLoanTerms(id: String, versionId: String) async -> Result<V2ApplicationDetailDTO, FinTrustAppError> {
        guard let session = currentSession else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
        }
        if isPreview {
            let now = ISO8601DateFormatter().string(from: Date())
            if let idx = allApplications.firstIndex(where: { $0.id == id }) {
                let old = allApplications[idx]
                let loanId = old.loanId ?? "loan-preview-\(id.prefix(8))"
                let receipt = V2ReceiptDTO(
                    applicationId: id,
                    reference: "DEMO-PAYOUT-\(id.prefix(6).uppercased())",
                    amountVnd: old.requestedAmountVnd,
                    accountMask: bankLinkState.primaryAccount?.maskedAccountNumber ?? "****0001",
                    payoutAccountId: old.lockedPayoutAccountId,
                    confirmedAt: now,
                    simulation: true
                )
                let dto = V2ApplicationDTO(
                    id: old.id,
                    organizationId: old.orgId,
                    packageId: old.packageId,
                    packageVersionId: old.packageVersionId ?? "\(old.packageId)-v1",
                    amountVnd: old.requestedAmountVnd,
                    termMonths: old.termMonths,
                    status: .disbursed,
                    submittedAt: old.submittedAt,
                    publicReason: nil,
                    blockchainProof: old.blockchainProof,
                    ftsFloorAssessment: old.ftsFloorAssessment,
                    adjudication: old.adjudication,
                    decisions: old.decisions,
                    disbursementMode: old.disbursementMode,
                    payout: LendingPayoutDTO(id: "payout-\(id.prefix(8))", status: .success, amountVnd: old.requestedAmountVnd, confirmedAt: now),
                    loanId: loanId,
                    updatedAt: now
                )
                allApplications[idx] = mapV2Application(dto, receipt: receipt)
                if !borrowerLoans.contains(where: { $0.id == loanId }) {
                    let loan = PreviewFixtures.makeDisbursedLoan(
                        loanId: loanId,
                        applicationId: old.id,
                        packageVersionId: old.packageVersionId ?? "\(old.packageId)-v1",
                        amountVnd: old.requestedAmountVnd,
                        termMonths: old.termMonths,
                        packageName: old.packageName,
                        organizationName: old.organizationName,
                        disbursedAt: now
                    )
                    borrowerLoans.insert(loan, at: 0)
                    installmentsByLoanId[loanId] = PreviewFixtures.makeInstallments(for: loan, termMonths: old.termMonths)
                    autopayByLoanId[loanId] = LoanAutopayDTO(
                        loanId: loanId,
                        status: .free,
                        feeVnd: 19_000,
                        feeStatus: nil,
                        authorizationVersion: nil,
                        authorizedAt: nil
                    )
                }
                return .success(V2ApplicationDetailDTO(application: dto, receipt: receipt))
            }
            return .failure(FinTrustAppError(code: .notFound, message: "Không tìm thấy hồ sơ."))
        }
        let result: Result<V2ApplicationDetailDTO, FinTrustAppError> = await api.request(
            "borrower/applications/\(id)/terms/accept", method: "POST", token: session.token,
            headers: ["Idempotency-Key": "accept-\(versionId)"], body: ["termsVersionId": versionId]
        )
        guard currentSession?.token == session.token else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Phiên đăng nhập đã thay đổi."))
        }
        if case .success(let detail) = result {
            let mapped = mapV2Application(detail.application, receipt: detail.receipt)
            if let index = allApplications.firstIndex(where: { $0.id == detail.application.id }) {
                allApplications[index] = mapped
            } else {
                allApplications.insert(mapped, at: 0)
            }
            if detail.application.status == .disbursed || detail.application.loanId != nil {
                await refreshLoans()
                await refreshAssessment()
            }
        }
        return result
    }

    // MARK: - Lending Demo Eligibility, Loans, Installments & AutoPay (IOS-01 / IOS-02)

    func fetchApplicationEligibility(packageVersionId: String) async -> Result<BorrowerEligibilityDTO, FinTrustAppError> {
        guard let session = currentSession else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
        }
        if isPreview {
            let hasOpen = allApplications.contains { app in
                app.borrowerUserId == session.userId && [
                    ApplicationStatus.submitted, .analyzing, .waitingFinTrustAdmin,
                    .pendingBankConfirmation, .awaitingTermsAcceptance,
                    .payoutPending, .payoutUnknown, .payoutFailed
                ].contains(app.status)
            }
            if hasOpen {
                return .success(BorrowerEligibilityDTO(
                    canSubmit: false,
                    code: FinTrustErrorCode.applicationInProgress.rawValue,
                    message: "Bạn đang có gói vay cần xử lý, vui lòng đợi",
                    floor: nil
                ))
            }
            let pkg = packages.first(where: { $0.packageVersionId == packageVersionId })
            let floorInfo: BorrowerEligibilityFloorDTO? = {
                guard let score = assessment?.fts, let minFts = pkg?.terms.minFts else { return nil }
                return BorrowerEligibilityFloorDTO(score: score, minFts: minFts, meetsFloor: score >= minFts)
            }()
            return .success(BorrowerEligibilityDTO(canSubmit: true, code: nil, message: nil, floor: floorInfo))
        }

        let encoded = packageVersionId.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? packageVersionId
        let result: Result<BorrowerEligibilityDTO, FinTrustAppError> = await api.request(
            "borrower/application-eligibility?packageVersionId=\(encoded)",
            token: session.token
        )
        guard currentSession?.token == session.token else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Phiên đăng nhập đã thay đổi."))
        }
        if case .failure(let error) = result, error.code == .unauthenticated {
            await handleExpiredOrInvalidSession()
        }
        return result
    }

    func refreshLoans() async {
        guard let session = currentSession else {
            borrowerLoans = []
            loansPhase = .idle
            return
        }
        if isPreview {
            if borrowerLoans.isEmpty {
                let seeded = PreviewFixtures.loansByUserId[session.userId] ?? []
                borrowerLoans = seeded
                for loan in seeded {
                    if installmentsByLoanId[loan.id] == nil {
                        installmentsByLoanId[loan.id] = PreviewFixtures.installmentsByLoanId[loan.id] ?? []
                    }
                    if autopayByLoanId[loan.id] == nil {
                        autopayByLoanId[loan.id] = PreviewFixtures.autopayByLoanId[loan.id]
                    }
                }
            }
            loansPhase = .loaded
            return
        }

        loansPhase = .loading
        let result: Result<[BorrowerLoanDTO], FinTrustAppError> = await api.request(
            "borrower/loans",
            token: session.token
        )
        guard currentSession?.token == session.token else { return }
        switch result {
        case .success(let loans):
            borrowerLoans = loans.sorted { $0.disbursedAt > $1.disbursedAt }
            loansPhase = .loaded
        case .failure(let error):
            if error.code == .unauthenticated {
                await handleExpiredOrInvalidSession()
                loansPhase = .failed("Phiên đăng nhập đã hết hạn.")
            } else if error.code == .notFound || error.code == .notImplemented {
                // BE-05 not yet enabled on this server instance; degrade cleanly without breaking IOS-01
                borrowerLoans = []
                loansPhase = .loaded
            } else {
                loansPhase = .failed(error.message)
            }
        }
    }

    func fetchLoanDetail(id: String) async -> Result<BorrowerLoanDTO, FinTrustAppError> {
        guard let session = currentSession else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
        }
        if isPreview {
            if borrowerLoans.isEmpty {
                await refreshLoans()
            }
            if let existing = borrowerLoans.first(where: { $0.id == id }) {
                return .success(existing)
            }
            return .failure(FinTrustAppError(code: .notFound, message: "Không tìm thấy khoản vay."))
        }
        let encoded = id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? id
        let result: Result<BorrowerLoanDetailEnvelopeDTO, FinTrustAppError> = await api.request(
            "borrower/loans/\(encoded)",
            token: session.token
        )
        guard currentSession?.token == session.token else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Phiên đăng nhập đã thay đổi."))
        }
        switch result {
        case .success(let envelope):
            let loan = envelope.loan
            if let idx = borrowerLoans.firstIndex(where: { $0.id == loan.id }) {
                borrowerLoans[idx] = loan
            } else {
                borrowerLoans.insert(loan, at: 0)
            }
            if let embeddedInstallments = envelope.installments {
                installmentsByLoanId[loan.id] = embeddedInstallments.sorted { $0.sequence < $1.sequence }
            }
            return .success(loan)
        case .failure(let error):
            if error.code == .unauthenticated {
                await handleExpiredOrInvalidSession()
            }
            return .failure(error)
        }
    }

    func fetchLoanInstallments(loanId: String) async -> Result<[LoanInstallmentDTO], FinTrustAppError> {
        guard let session = currentSession else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
        }
        if isPreview {
            let list = installmentsByLoanId[loanId] ?? PreviewFixtures.installmentsByLoanId[loanId] ?? []
            installmentsByLoanId[loanId] = list
            return .success(list)
        }
        let encoded = loanId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? loanId
        let result: Result<[LoanInstallmentDTO], FinTrustAppError> = await api.request(
            "borrower/loans/\(encoded)/installments",
            token: session.token
        )
        guard currentSession?.token == session.token else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Phiên đăng nhập đã thay đổi."))
        }
        if case .success(let items) = result {
            installmentsByLoanId[loanId] = items.sorted { $0.sequence < $1.sequence }
        } else if case .failure(let error) = result, error.code == .unauthenticated {
            await handleExpiredOrInvalidSession()
        }
        return result
    }

    func payInstallment(
        loanId: String,
        installmentId: String,
        idempotencyKey: String
    ) async -> Result<InstallmentPaymentDTO, FinTrustAppError> {
        guard let session = currentSession else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
        }
        guard !activePaymentInFlightIds.contains(installmentId) else {
            return .failure(FinTrustAppError(code: .conflict, message: "Kỳ thanh toán này đang được xử lý, vui lòng đợi."))
        }
        activePaymentInFlightIds.insert(installmentId)
        defer { activePaymentInFlightIds.remove(installmentId) }

        if isPreview {
            try? await Task.sleep(for: .milliseconds(350))
            let now = ISO8601DateFormatter().string(from: Date())
            var items = installmentsByLoanId[loanId] ?? PreviewFixtures.installmentsByLoanId[loanId] ?? []
            guard let idx = items.firstIndex(where: { $0.id == installmentId }) else {
                return .failure(FinTrustAppError(code: .notFound, message: "Không tìm thấy kỳ trả nợ."))
            }
            let target = items[idx]
            if target.status == .paid, let existingPayment = target.payment {
                return .success(existingPayment)
            }
            let payment = InstallmentPaymentDTO(
                id: "pay-\(installmentId.prefix(8))",
                installmentId: installmentId,
                status: .success,
                amountVnd: target.amountVnd,
                method: .manual,
                receipt: InstallmentPaymentReceiptDTO(
                    reference: "DEMO-RCPT-\(target.sequence)-\(String(idempotencyKey.prefix(6)).uppercased())",
                    confirmedAt: now,
                    amountVnd: target.amountVnd,
                    simulation: true
                )
            )
            items[idx] = LoanInstallmentDTO(
                id: target.id,
                loanId: target.loanId,
                sequence: target.sequence,
                dueOn: target.dueOn,
                amountVnd: target.amountVnd,
                principalVnd: target.principalVnd,
                interestVnd: target.interestVnd,
                status: .paid,
                paidAt: now,
                payment: payment
            )
            installmentsByLoanId[loanId] = items
            if let loanIdx = borrowerLoans.firstIndex(where: { $0.id == loanId }) {
                let loan = borrowerLoans[loanIdx]
                let remaining = max(0, loan.outstandingPrincipalVnd - target.principalVnd)
                let nextUnpaid = items.first(where: { $0.status != .paid })
                let isSettled = nextUnpaid == nil
                borrowerLoans[loanIdx] = BorrowerLoanDTO(
                    id: loan.id,
                    applicationId: loan.applicationId,
                    packageVersionId: loan.packageVersionId,
                    status: isSettled ? .settled : .active,
                    amountVnd: loan.amountVnd,
                    outstandingPrincipalVnd: isSettled ? 0 : remaining,
                    nextDueOn: nextUnpaid?.dueOn,
                    autopayStatus: loan.autopayStatus,
                    disbursedAt: loan.disbursedAt,
                    settledAt: isSettled ? now : nil,
                    packageName: loan.packageName,
                    organizationName: loan.organizationName
                )
            }
            return .success(payment)
        }

        let encLoan = loanId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? loanId
        let encInst = installmentId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? installmentId
        let result: Result<InstallmentPaymentResponseEnvelopeDTO, FinTrustAppError> = await api.request(
            "borrower/loans/\(encLoan)/installments/\(encInst)/payments",
            method: "POST",
            token: session.token,
            headers: ["Idempotency-Key": idempotencyKey],
            body: [:]
        )
        guard currentSession?.token == session.token else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Phiên đăng nhập đã thay đổi."))
        }
        switch result {
        case .success(let envelope):
            let payment = envelope.payment
            // Refresh authoritative loan & installment schedule from server; only API-confirmed SUCCESS marks PAID
            _ = await fetchLoanDetail(id: loanId)
            _ = await fetchLoanInstallments(loanId: loanId)
            if payment.status == .success {
                await refreshAssessment()
            }
            return .success(payment)
        case .failure(let error):
            if error.code == .unauthenticated {
                await handleExpiredOrInvalidSession()
            }
            return .failure(error)
        }
    }

    func fetchLoanAutopay(loanId: String) async -> Result<LoanAutopayDTO, FinTrustAppError> {
        guard let session = currentSession else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
        }
        if isPreview {
            let dto = autopayByLoanId[loanId]
                ?? PreviewFixtures.autopayByLoanId[loanId]
                ?? LoanAutopayDTO(loanId: loanId, status: .free, feeVnd: 19_000, feeStatus: nil, authorizationVersion: nil, authorizedAt: nil)
            autopayByLoanId[loanId] = dto
            return .success(dto)
        }
        let encoded = loanId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? loanId
        let result: Result<LoanAutopayDTO, FinTrustAppError> = await api.request(
            "borrower/loans/\(encoded)/autopay",
            token: session.token
        )
        guard currentSession?.token == session.token else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Phiên đăng nhập đã thay đổi."))
        }
        if case .success(let dto) = result {
            autopayByLoanId[loanId] = dto
        } else if case .failure(let error) = result, error.code == .unauthenticated {
            await handleExpiredOrInvalidSession()
        }
        return result
    }

    func registerLoanAutopay(
        loanId: String,
        idempotencyKey: String
    ) async -> Result<LoanAutopayDTO, FinTrustAppError> {
        guard let session = currentSession else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
        }
        guard !isUpdatingAutopay else {
            return .failure(FinTrustAppError(code: .conflict, message: "Đang xử lý yêu cầu AutoPay, vui lòng đợi."))
        }
        isUpdatingAutopay = true
        defer { isUpdatingAutopay = false }

        if isPreview {
            try? await Task.sleep(for: .milliseconds(350))
            let now = ISO8601DateFormatter().string(from: Date())
            let dto = LoanAutopayDTO(
                loanId: loanId,
                status: .active,
                feeVnd: 19_000,
                feeStatus: .success,
                authorizationVersion: "AUTOPAY-DEMO-1",
                authorizedAt: now
            )
            autopayByLoanId[loanId] = dto
            if let idx = borrowerLoans.firstIndex(where: { $0.id == loanId }) {
                let old = borrowerLoans[idx]
                borrowerLoans[idx] = BorrowerLoanDTO(
                    id: old.id,
                    applicationId: old.applicationId,
                    packageVersionId: old.packageVersionId,
                    status: old.status,
                    amountVnd: old.amountVnd,
                    outstandingPrincipalVnd: old.outstandingPrincipalVnd,
                    nextDueOn: old.nextDueOn,
                    autopayStatus: .active,
                    disbursedAt: old.disbursedAt,
                    settledAt: old.settledAt,
                    packageName: old.packageName,
                    organizationName: old.organizationName
                )
            }
            return .success(dto)
        }

        let encoded = loanId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? loanId
        let result: Result<LoanAutopayDTO, FinTrustAppError> = await api.request(
            "borrower/loans/\(encoded)/autopay",
            method: "POST",
            token: session.token,
            headers: ["Idempotency-Key": idempotencyKey],
            body: [
                "feeVnd": 19_000,
                "authorizationVersion": "AUTOPAY-DEMO-1",
                "authorized": true
            ]
        )
        guard currentSession?.token == session.token else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Phiên đăng nhập đã thay đổi."))
        }
        if case .success(let dto) = result {
            autopayByLoanId[loanId] = dto
            _ = await fetchLoanDetail(id: loanId)
        } else if case .failure(let error) = result, error.code == .unauthenticated {
            await handleExpiredOrInvalidSession()
        }
        return result
    }

    func cancelLoanAutopay(
        loanId: String,
        idempotencyKey: String
    ) async -> Result<LoanAutopayDTO, FinTrustAppError> {
        guard let session = currentSession else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
        }
        guard !isUpdatingAutopay else {
            return .failure(FinTrustAppError(code: .conflict, message: "Đang xử lý yêu cầu AutoPay, vui lòng đợi."))
        }
        isUpdatingAutopay = true
        defer { isUpdatingAutopay = false }

        if isPreview {
            try? await Task.sleep(for: .milliseconds(250))
            let existing = autopayByLoanId[loanId]
            let dto = LoanAutopayDTO(
                loanId: loanId,
                status: .cancelled,
                feeVnd: 19_000,
                feeStatus: existing?.feeStatus ?? .success,
                authorizationVersion: existing?.authorizationVersion,
                authorizedAt: existing?.authorizedAt
            )
            autopayByLoanId[loanId] = dto
            if let idx = borrowerLoans.firstIndex(where: { $0.id == loanId }) {
                let old = borrowerLoans[idx]
                borrowerLoans[idx] = BorrowerLoanDTO(
                    id: old.id,
                    applicationId: old.applicationId,
                    packageVersionId: old.packageVersionId,
                    status: old.status,
                    amountVnd: old.amountVnd,
                    outstandingPrincipalVnd: old.outstandingPrincipalVnd,
                    nextDueOn: old.nextDueOn,
                    autopayStatus: .cancelled,
                    disbursedAt: old.disbursedAt,
                    settledAt: old.settledAt,
                    packageName: old.packageName,
                    organizationName: old.organizationName
                )
            }
            return .success(dto)
        }

        let encoded = loanId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? loanId
        let result: Result<LoanAutopayDTO, FinTrustAppError> = await api.request(
            "borrower/loans/\(encoded)/autopay/cancel",
            method: "POST",
            token: session.token,
            headers: ["Idempotency-Key": idempotencyKey],
            body: [:]
        )
        guard currentSession?.token == session.token else {
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Phiên đăng nhập đã thay đổi."))
        }
        if case .success(let dto) = result {
            autopayByLoanId[loanId] = dto
            _ = await fetchLoanDetail(id: loanId)
        } else if case .failure(let error) = result, error.code == .unauthenticated {
            await handleExpiredOrInvalidSession()
        }
        return result
    }

    static func shouldAutoPollApplication(_ application: BorrowerApplication) -> Bool {
        switch application.borrowerStatus {
        case .submitted, .analyzing, .assessing, .decisionPending, .waitingFinTrustAdmin,
             .finTrustApproved, .approved, .pendingBankConfirmation, .payoutPending, .payoutUnknown:
            return true
        default:
            return false
        }
    }

    /// Refreshes an open application while FinTrust or the lender is processing it.
    /// The view cancels the task in the background and restarts it on foreground entry.
    func pollAutoApplicationDetail(
        id: String,
        pollInterval: Duration? = nil,
        maxIterations: Int = 120,
        onRefresh: ((FinTrustAppError?) -> Void)? = nil
    ) async {
        guard !isPreview, let initialToken = currentSession?.token else { return }
        guard !activeDetailPollAppIds.contains(id) else { return }
        activeDetailPollAppIds.insert(id)
        defer { activeDetailPollAppIds.remove(id) }

        var iterations = 0
        while !Task.isCancelled && iterations < maxIterations {
            guard currentSession?.token == initialToken else { break }
            guard let current = allApplications.first(where: { $0.id == id }),
                  Self.shouldAutoPollApplication(current) else {
                break
            }

            let previousStatus = current.status
            let previousPayoutStatus = current.payout?.status
            let previousLoanId = current.loanId

            let waitingForReviewer = current.borrowerStatus == .waitingFinTrustAdmin
                || current.borrowerStatus == .pendingBankConfirmation || current.borrowerStatus == .decisionPending
            let delay = pollInterval ?? (waitingForReviewer ? .seconds(10) : .seconds(2.5))
            do {
                try await Task.sleep(for: delay)
            } catch {
                break
            }

            guard !Task.isCancelled, currentSession?.token == initialToken else { break }
            iterations += 1

            let result = await refreshApplicationDetail(id: id)
            guard !Task.isCancelled, currentSession?.token == initialToken else { break }

            switch result {
            case .success(let updated):
                onRefresh?(nil)
                let changed = updated.status != previousStatus
                    || updated.payout?.status != previousPayoutStatus
                    || updated.loanId != previousLoanId
                if changed {
                    await refreshNotifications()
                    if updated.status == .disbursed || updated.loanId != nil {
                        await refreshLoans()
                        await refreshAssessment()
                    }
                }
                if !Self.shouldAutoPollApplication(updated) {
                    return
                }
            case .failure(let error):
                onRefresh?(error)
                // Keep existing UI data on transient network errors; stop on auth/not-found
                if error.code == .unauthenticated || error.code == .forbidden || error.code == .notFound {
                    return
                }
            }
        }
    }

    func openNotificationTarget(_ notice: FinTrustNotification) {
        if let loanId = notice.loanId, !loanId.isEmpty {
            selectedTab = .applications
            applicationsPath = NavigationPath()
            applicationsPath.append(LoanRoute(loanId: loanId, highlightedInstallmentId: notice.installmentId))
            return
        }
        // For payout/disbursement success notifications, open the disbursed loan directly if available
        if let kind = notice.kind,
           (kind == "PAYOUT_SUCCEEDED" || kind == "LOAN_DISBURSED"),
           let appId = notice.targetId {
            if let matchedLoan = borrowerLoans.first(where: { $0.applicationId == appId }) {
                selectedTab = .applications
                applicationsPath = NavigationPath()
                applicationsPath.append(LoanRoute(loanId: matchedLoan.id))
                return
            }
            if let matchedApp = allApplications.first(where: { $0.id == appId }),
               let loanId = matchedApp.loanId, !loanId.isEmpty {
                selectedTab = .applications
                applicationsPath = NavigationPath()
                applicationsPath.append(LoanRoute(loanId: loanId))
                return
            }
        }
        if let appId = notice.targetId,
           let matchedApp = allApplications.first(where: { $0.id == appId }) {
            selectedTab = .applications
            applicationsPath = NavigationPath()
            applicationsPath.append(matchedApp)
            return
        }
        selectedTab = .applications
    }

    func fetchDisbursementTotal() async -> Int? {
        guard !isPreview, let session = currentSession else { return nil }
        let result: Result<V2DisbursementSummaryDTO, FinTrustAppError> = await api.request(
            "borrower/disbursement-summary", token: session.token
        )
        guard currentSession?.token == session.token, case .success(let summary) = result else { return nil }
        return summary.totalDisbursedVnd
    }

    func refreshHomeData() async {
        if packages.isEmpty && packagesPhase != .loading {
            await refreshPackages()
        }
        guard let session = currentSession else {
            homeTotalDisbursedVnd = nil
            return
        }
        if isPreview {
            homeTotalDisbursedVnd = allApplications
                .filter { $0.borrowerUserId == session.userId && ($0.status == .disbursed || $0.disbursement?.status == .disbursed) }
                .reduce(0) { $0 + ($1.disbursement?.receipt?.amountVnd ?? $1.requestedAmountVnd) }
            return
        }
        await refreshProfile()
        await refreshOnboarding()
        await refreshAssessment()
        await refreshApplications()
        if currentSession?.token == session.token {
            homeTotalDisbursedVnd = await fetchDisbursementTotal()
        }
    }

    func refreshApplicationOutcome(id: String) async {
        guard !isPreview else { return }
        _ = await refreshApplicationDetail(id: id)
    }

    private func mapV2Application(
        _ dto: V2ApplicationDTO,
        receipt: V2ReceiptDTO? = nil,
        packageHint: PublicPackage? = nil,
        payoutAccountHint: DemoBankAccount? = nil,
        requestIdHint: String? = nil,
        preserveExistingBlockchainProof: Bool = false
    ) -> BorrowerApplication {
        let existing = allApplications.first(where: { $0.id == dto.id })
        let matchedPackage = packageHint
            ?? packages.first(where: { $0.packageVersionId == dto.packageVersionId || $0.id == dto.packageId })
        let fallbackTerms = PackageTerms(
            minAmountVnd: dto.amountVnd,
            maxAmountVnd: dto.amountVnd,
            annualRateBps: 0,
            annualInterestPct: 0,
            minTermMonths: dto.termMonths,
            maxTermMonths: dto.termMonths,
            minFts: nil,
            repaymentMethod: .amortizedFixed,
            conditions: []
        )

        let mappedDisbursement: DisbursementOrder? = receipt.map { rcpt in
            let maskLabel = payoutAccountHint?.displayLabel ?? existing?.lockedPayoutAccountLabel ?? "Tài khoản \(rcpt.accountMask)"
            return DisbursementOrder(
                status: .disbursed,
                lockedPayoutAccountId: rcpt.payoutAccountId ?? payoutAccountHint?.id ?? existing?.lockedPayoutAccountId ?? "",
                lockedPayoutAccountLabel: maskLabel,
                reason: nil,
                updatedAt: rcpt.confirmedAt,
                receipt: DisbursementReceipt(
                    id: rcpt.reference,
                    ledgerEntryId: rcpt.reference,
                    applicationId: rcpt.applicationId,
                    payoutAccountId: rcpt.payoutAccountId ?? payoutAccountHint?.id ?? existing?.lockedPayoutAccountId ?? "",
                    payoutAccountLabel: maskLabel,
                    amountVnd: rcpt.amountVnd,
                    disbursedAt: rcpt.confirmedAt
                )
            )
        } ?? existing?.disbursement

        return BorrowerApplication(
            id: dto.id,
            orgId: dto.organizationId,
            organizationName: matchedPackage?.organization.name ?? existing?.organizationName ?? dto.organizationId,
            packageId: dto.packageId,
            packageVersionId: dto.packageVersionId,
            packageName: matchedPackage?.name ?? existing?.packageName ?? "Gói vay (\(dto.packageId))",
            borrowerUserId: currentSession?.userId ?? existing?.borrowerUserId ?? "",
            borrowerLabel: currentSession?.displayName ?? existing?.borrowerLabel ?? "Borrower",
            requestedAmountVnd: dto.amountVnd,
            termMonths: dto.termMonths,
            termsSnapshot: matchedPackage?.terms ?? existing?.termsSnapshot ?? fallbackTerms,
            status: dto.status,
            submittedAt: dto.submittedAt ?? existing?.submittedAt ?? "",
            requestId: requestIdHint ?? existing?.requestId,
            publicReason: dto.publicReason ?? existing?.publicReason,
            lockedPayoutAccountId: payoutAccountHint?.id ?? existing?.lockedPayoutAccountId,
            lockedPayoutAccountLabel: payoutAccountHint?.displayLabel ?? existing?.lockedPayoutAccountLabel,
            aiReportVersion: nil,
            adminDecision: nil,
            disbursement: mappedDisbursement,
            blockchainProof: preserveExistingBlockchainProof ? (dto.blockchainProof ?? existing?.blockchainProof) : dto.blockchainProof,
            ftsFloorAssessment: dto.ftsFloorAssessment ?? existing?.ftsFloorAssessment,
            adjudication: dto.adjudication ?? existing?.adjudication,
            decisions: dto.decisions ?? existing?.decisions,
            disbursementMode: dto.disbursementMode ?? existing?.disbursementMode,
            payout: dto.payout ?? existing?.payout,
            loanId: dto.loanId ?? dto.loan?.id ?? existing?.loanId,
            updatedAt: dto.updatedAt ?? existing?.updatedAt
        )
    }

    private func hydrateApplicationOutcomes(for applicationIds: [String], token: String) async {
        for appId in applicationIds {
            let result: Result<BorrowerApplicationOutcomeDTO, FinTrustAppError> = await api.request(
                "borrower/applications/\(appId)/outcome",
                token: token
            )
            guard currentSession?.token == token else { return }
            if case .success(let outcome) = result {
                applyOutcome(outcome)
            }
        }
    }

    private func applyOutcome(_ outcome: BorrowerApplicationOutcomeDTO) {
        if let balance = outcome.balanceVnd {
            let targetAccountId = outcome.disbursement?.recipientAccountId ?? outcome.receipt?.accountId
            if let targetAccountId,
               let accIdx = bankLinkState.accounts.firstIndex(where: { $0.id == targetAccountId }) {
                bankLinkState.accounts[accIdx].demoBalanceVnd = balance
                bankLinkState.accounts[accIdx].hasKnownBalance = true
            }
        }

        guard let index = allApplications.firstIndex(where: { $0.id == outcome.applicationId }) else { return }
        let existing = allApplications[index]

        let mappedDecision: FinTrustAdminDecision? = outcome.decision.map { dto in
            FinTrustAdminDecision(
                decision: dto.decision.applicationStatus,
                actorLabel: "Admin FinTrust (\(dto.actorId))",
                reason: dto.reason,
                decidedAt: dto.decidedAt
            )
        }

        let targetAccount = outcome.disbursement.flatMap { disb in
            bankLinkState.accounts.first(where: { $0.id == disb.recipientAccountId })
        }
        let targetAccountLabel = targetAccount?.displayLabel ?? existing.lockedPayoutAccountLabel ?? "Tài khoản demo đã chọn"

        let mappedReceipt: DisbursementReceipt? = outcome.receipt.map { dto in
            DisbursementReceipt(
                id: dto.id,
                ledgerEntryId: dto.reference,
                applicationId: dto.applicationId,
                payoutAccountId: dto.accountId,
                payoutAccountLabel: targetAccount?.displayLabel ?? targetAccountLabel,
                amountVnd: dto.amountVnd,
                disbursedAt: dto.creditedAt
            )
        }

        let mappedDisbursement: DisbursementOrder? = outcome.disbursement.map { dto in
            DisbursementOrder(
                status: dto.status,
                lockedPayoutAccountId: dto.recipientAccountId,
                lockedPayoutAccountLabel: targetAccountLabel,
                reason: dto.reason ?? dto.deferredReason,
                updatedAt: dto.decidedAt ?? dto.createdAt,
                receipt: mappedReceipt
            )
        }

        let updated = BorrowerApplication(
            id: existing.id,
            orgId: existing.orgId,
            organizationName: existing.organizationName,
            packageId: existing.packageId,
            packageName: existing.packageName,
            borrowerUserId: existing.borrowerUserId,
            borrowerLabel: existing.borrowerLabel,
            requestedAmountVnd: existing.requestedAmountVnd,
            termMonths: existing.termMonths,
            termsSnapshot: existing.termsSnapshot,
            status: outcome.status,
            submittedAt: existing.submittedAt,
            requestId: existing.requestId,
            lockedPayoutAccountId: outcome.disbursement?.recipientAccountId ?? existing.lockedPayoutAccountId ?? bankLinkState.primaryAccount?.id,
            lockedPayoutAccountLabel: outcome.disbursement != nil ? targetAccountLabel : existing.lockedPayoutAccountLabel,
            aiReportVersion: outcome.decision?.reportId ?? existing.aiReportVersion,
            adminDecision: mappedDecision ?? existing.adminDecision,
            disbursement: mappedDisbursement ?? existing.disbursement,
            blockchainProof: existing.blockchainProof
        )
        allApplications[index] = updated
    }

    func refreshAssessment() async {
        assessmentPhase = .loading
        guard let session = currentSession else {
            assessment = nil
            assessmentPhase = .loaded
            return
        }

        if !isPreview {
            let result: Result<BorrowerScoreDTO?, FinTrustAppError> = await api.requestOptional(
                "borrower/score", token: session.token
            )
            guard currentSession?.token == session.token else { return }
            switch result {
            case .success(let dto):
                if let dto {
                    let insight: String
                    if let fts = dto.fts {
                        insight = "Điểm tổng FTS \(fts)/100 (\(dto.readinessStatus.labelVi)). Dữ liệu được tổng hợp từ tài khoản đã liên kết."
                    } else if dto.readinessStatus == .pending {
                        insight = "Hệ thống đang tính toán điểm sức khỏe tài chính (FTS). Vui lòng kiểm tra lại sau."
                    } else {
                        insight = "Chưa đủ dữ liệu để tính điểm tổng FTS (\(dto.readinessStatus.labelVi)). Hãy hoàn tất xác minh CCCD và liên kết tài khoản nhận thu nhập chính."
                    }
                    assessment = BorrowerAssessment(
                        fts: dto.fts,
                        readinessStatus: dto.readinessStatus,
                        mockInsight: insight,
                        recordedAt: dto.recordedAt,
                        engineSource: dto.engineSource,
                        modelVersion: dto.modelVersion,
                        borrowerRevision: dto.borrowerRevision,
                        components: dto.components,
                        requiresConsentRefresh: dto.requiresConsentRefresh
                    )
                } else {
                    assessment = nil
                }
                assessmentPhase = .loaded
            case .failure(let error):
                if error.code == .unauthenticated {
                    await handleExpiredOrInvalidSession()
                    assessmentPhase = .failed("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.")
                } else if error.code == .notFound {
                    assessmentPhase = .failed("Chỉ số FTS sẽ mở sau khi Backend phát hành API đánh giá.")
                } else {
                    assessmentPhase = .failed(error.message)
                }
            }
            return
        }

        try? await Task.sleep(for: .milliseconds(300))

        switch previewAssessmentMode {
        case .normal:
            if assessment == nil || PreviewFixtures.assessmentsByUserId[session.userId] != nil {
                assessment = PreviewFixtures.assessmentsByUserId[session.userId] ?? assessment
            }
            assessmentPhase = .loaded
        case .loading:
            assessmentPhase = .loading
        case .empty:
            assessment = nil
            assessmentPhase = .loaded
        case .networkError:
            assessmentPhase = .failed("Không thể tải đánh giá FTS. Vui lòng thử lại.")
        }
    }

    func submitApplication(
        package: PublicPackage,
        amountVnd: Int,
        termMonths: Int,
        requestId: String,
        payoutAccountId: String? = nil,
        loanProfile: LoanProfilePayload? = nil
    ) async -> Result<BorrowerApplication, FinTrustAppError> {
        guard let session = currentSession else {
            return .failure(FinTrustAppError(
                code: .unauthenticated,
                message: "Vui lòng đăng nhập tài khoản trước khi gửi hồ sơ."
            ))
        }

        guard kycRecord.status == .verified else {
            return .failure(FinTrustAppError(
                code: .preconditionFailed,
                message: "Bạn cần hoàn tất xác minh CCCD trước khi nộp hồ sơ."
            ))
        }

        guard consentStatus != .expired && consentStatus != .revoked else {
            return .failure(FinTrustAppError(
                code: .preconditionFailed,
                message: "Đồng ý chia sẻ dữ liệu đã hết hạn hoặc bị thu hồi. Vui lòng đồng ý lại trước khi nộp hồ sơ."
            ))
        }

        guard bankLinkState.status == .linked, !linkedBankAccounts.isEmpty else {
            return .failure(FinTrustAppError(
                code: .preconditionFailed,
                message: "Bạn cần liên kết ít nhất một tài khoản ngân hàng trước khi nộp hồ sơ.",
                fieldErrors: ["payoutAccountId": "Liên kết tài khoản ngân hàng để nhận giải ngân."]
            ))
        }

        let chosenPayoutAccount = if let payoutAccountId {
            linkedBankAccounts.first(where: { $0.id == payoutAccountId })
        } else {
            linkedBankAccounts.first(where: { $0.isPrimary }) ?? linkedBankAccounts.first
        }
        guard let payoutAccount = chosenPayoutAccount else {
            return .failure(FinTrustAppError(
                code: .validation,
                message: "Tài khoản nhận giải ngân không còn khả dụng.",
                fieldErrors: ["payoutAccountId": "Vui lòng chọn lại tài khoản nhận giải ngân."]
            ))
        }

        guard !isSubmittingApplication else {
            return .failure(FinTrustAppError(
                code: .conflict,
                message: "Hồ sơ đang được gửi, vui lòng chờ kết quả."
            ))
        }

        let fieldErrors = LoanEstimator.validate(
            amountVnd: amountVnd,
            termMonths: termMonths,
            against: package.terms
        )
        if !fieldErrors.isEmpty {
            return .failure(FinTrustAppError(
                code: .validation,
                message: "Thông tin vay chưa nằm trong điều kiện của gói.",
                fieldErrors: fieldErrors
            ))
        }

        isSubmittingApplication = true
        lastSubmissionError = nil
        defer { isSubmittingApplication = false }

        if !isPreview {
            var requestBody: [String: Any] = [
                "packageVersionId": package.packageVersionId,
                "amountVnd": amountVnd,
                "termMonths": termMonths,
                "payoutAccountId": payoutAccount.id,
                "consentPolicyVersion": "DEMO-1"
            ]
            if let loanProfile {
                requestBody["loanProfile"] = loanProfile.jsonDictionary
            }
            let result: Result<V2ApplicationDTO, FinTrustAppError> = await api.request(
                "borrower/applications",
                method: "POST",
                token: session.token,
                headers: ["Idempotency-Key": requestId],
                body: requestBody
            )
            if currentSession?.token == session.token {
                switch result {
                case .success(let dto):
                    let mapped = mapV2Application(
                        dto,
                        packageHint: package,
                        payoutAccountHint: payoutAccount,
                        requestIdHint: requestId
                    )
                    allApplications.removeAll { $0.id == mapped.id }
                    allApplications.insert(mapped, at: 0)
                    return .success(mapped)
                case .failure(let error):
                    lastSubmissionError = error
                    if error.code == .unauthenticated {
                        await handleExpiredOrInvalidSession()
                    }
                    return .failure(error)
                }
            }
            return .failure(FinTrustAppError(code: .unauthenticated, message: "Phiên đăng nhập đã thay đổi."))
        }

        try? await Task.sleep(for: .milliseconds(700))

        // Idempotent retry check matching contract: same Idempotency-Key & same payload returns existing application
        if let existing = allApplications.first(where: {
            $0.borrowerUserId == session.userId && $0.requestId == requestId
        }) {
            if existing.packageId == package.id &&
                (existing.packageVersionId ?? package.packageVersionId) == package.packageVersionId &&
                existing.requestedAmountVnd == amountVnd &&
                existing.termMonths == termMonths &&
                (existing.lockedPayoutAccountId ?? payoutAccount.id) == payoutAccount.id {
                return .success(existing)
            } else {
                let conflict = FinTrustAppError(
                    code: .idempotencyConflict,
                    message: "Khóa chống nộp trùng (Idempotency-Key) đã được dùng cho nội dung khác."
                )
                lastSubmissionError = conflict
                return .failure(conflict)
            }
        }

        switch previewSubmitBehavior {
        case .success:
            let nextNumber = 3000 + allApplications.count + 1
            let newApp = BorrowerApplication(
                id: "APP-DEMO-\(nextNumber)",
                orgId: package.organization.id,
                organizationName: package.organization.name,
                packageId: package.id,
                packageVersionId: package.packageVersionId,
                packageName: package.name,
                borrowerUserId: session.userId,
                borrowerLabel: session.displayName,
                requestedAmountVnd: amountVnd,
                termMonths: termMonths,
                termsSnapshot: package.terms,
                status: .waitingFinTrustAdmin,
                submittedAt: ISO8601DateFormatter().string(from: Date()),
                requestId: requestId,
                publicReason: nil,
                lockedPayoutAccountId: payoutAccount.id,
                lockedPayoutAccountLabel: payoutAccount.displayLabel,
                aiReportVersion: nil,
                adminDecision: nil,
                disbursement: nil
            )
            allApplications.insert(newApp, at: 0)
            return .success(newApp)

        case .connectionError:
            let error = FinTrustAppError(
                code: .networkUnavailable,
                message: "Mất kết nối khi gửi hồ sơ. Thông tin đã nhập vẫn được giữ nguyên để bạn thử lại."
            )
            lastSubmissionError = error
            return .failure(error)

        case .packageClosedConflict:
            let error = FinTrustAppError(
                code: .conflict,
                message: "Gói vay vừa tạm khóa hoặc hết hạn trước khi gửi. Vui lòng chọn gói khả dụng khác."
            )
            lastSubmissionError = error
            return .failure(error)
        }
    }

    // MARK: - Phase 10-13 Preview Lifecycle Simulation (for reviewing Admin & Bank outcomes prior to BE-09..BE-12)

    func simulateApplicationLifecycle(id: String, outcome: DemoLifecycleOutcome) {
        guard let index = allApplications.firstIndex(where: { $0.id == id }) else { return }
        let existing = allApplications[index]
        let now = ISO8601DateFormatter().string(from: Date())
        let lockedAccountId = existing.lockedPayoutAccountId ?? bankLinkState.primaryAccount?.id ?? "bank-acc-income-01"
        let lockedAccountLabel = existing.lockedPayoutAccountLabel ?? bankLinkState.primaryAccount?.displayLabel ?? "Ngân hàng Demo Hải Đăng (•••• 1289)"

        let updated: BorrowerApplication
        switch outcome {
        case .analyzing:
            updated = BorrowerApplication(
                id: existing.id, orgId: existing.orgId, organizationName: existing.organizationName,
                packageId: existing.packageId, packageName: existing.packageName,
                borrowerUserId: existing.borrowerUserId, borrowerLabel: existing.borrowerLabel,
                requestedAmountVnd: existing.requestedAmountVnd, termMonths: existing.termMonths,
                termsSnapshot: existing.termsSnapshot, status: .analyzing,
                submittedAt: existing.submittedAt, requestId: existing.requestId,
                lockedPayoutAccountId: lockedAccountId, lockedPayoutAccountLabel: lockedAccountLabel,
                aiReportVersion: nil, adminDecision: nil, disbursement: nil
            )
        case .waitingFinTrustAdmin:
            updated = BorrowerApplication(
                id: existing.id, orgId: existing.orgId, organizationName: existing.organizationName,
                packageId: existing.packageId, packageName: existing.packageName,
                borrowerUserId: existing.borrowerUserId, borrowerLabel: existing.borrowerLabel,
                requestedAmountVnd: existing.requestedAmountVnd, termMonths: existing.termMonths,
                termsSnapshot: existing.termsSnapshot, status: .waitingFinTrustAdmin,
                submittedAt: existing.submittedAt, requestId: existing.requestId,
                lockedPayoutAccountId: lockedAccountId, lockedPayoutAccountLabel: lockedAccountLabel,
                aiReportVersion: "v1.0", adminDecision: nil, disbursement: nil
            )
        case .needsMoreInfo:
            updated = BorrowerApplication(
                id: existing.id, orgId: existing.orgId, organizationName: existing.organizationName,
                packageId: existing.packageId, packageName: existing.packageName,
                borrowerUserId: existing.borrowerUserId, borrowerLabel: existing.borrowerLabel,
                requestedAmountVnd: existing.requestedAmountVnd, termMonths: existing.termMonths,
                termsSnapshot: existing.termsSnapshot, status: .needsMoreInfo,
                submittedAt: existing.submittedAt, requestId: existing.requestId,
                lockedPayoutAccountId: lockedAccountId, lockedPayoutAccountLabel: lockedAccountLabel,
                aiReportVersion: "v1.0",
                adminDecision: FinTrustAdminDecision(
                    decision: .needsMoreInfo,
                    actorLabel: "Admin FinTrust Demo",
                    reason: "Cần xác nhận thêm thông tin mục đích vay hoặc làm mới liên kết ngân hàng.",
                    decidedAt: now
                ),
                disbursement: nil
            )
        case .finTrustDeclined:
            updated = BorrowerApplication(
                id: existing.id, orgId: existing.orgId, organizationName: existing.organizationName,
                packageId: existing.packageId, packageName: existing.packageName,
                borrowerUserId: existing.borrowerUserId, borrowerLabel: existing.borrowerLabel,
                requestedAmountVnd: existing.requestedAmountVnd, termMonths: existing.termMonths,
                termsSnapshot: existing.termsSnapshot, status: .finTrustDeclined,
                submittedAt: existing.submittedAt, requestId: existing.requestId,
                lockedPayoutAccountId: lockedAccountId, lockedPayoutAccountLabel: lockedAccountLabel,
                aiReportVersion: "v1.0",
                adminDecision: FinTrustAdminDecision(
                    decision: .finTrustDeclined,
                    actorLabel: "Admin FinTrust Demo",
                    reason: "Hồ sơ chưa đáp ứng điều kiện xét duyệt của Admin FinTrust.",
                    decidedAt: now
                ),
                disbursement: nil
            )
        case .pendingBankConfirmation:
            updated = BorrowerApplication(
                id: existing.id, orgId: existing.orgId, organizationName: existing.organizationName,
                packageId: existing.packageId, packageName: existing.packageName,
                borrowerUserId: existing.borrowerUserId, borrowerLabel: existing.borrowerLabel,
                requestedAmountVnd: existing.requestedAmountVnd, termMonths: existing.termMonths,
                termsSnapshot: existing.termsSnapshot, status: .finTrustApproved,
                submittedAt: existing.submittedAt, requestId: existing.requestId,
                lockedPayoutAccountId: lockedAccountId, lockedPayoutAccountLabel: lockedAccountLabel,
                aiReportVersion: "v1.0",
                adminDecision: FinTrustAdminDecision(
                    decision: .finTrustApproved,
                    actorLabel: "Admin FinTrust Demo",
                    reason: "Admin FinTrust đã phê duyệt hồ sơ. Đang chờ ngân hàng xác nhận giải ngân.",
                    decidedAt: now
                ),
                disbursement: DisbursementOrder(
                    status: .pendingBankConfirmation,
                    lockedPayoutAccountId: lockedAccountId,
                    lockedPayoutAccountLabel: lockedAccountLabel,
                    reason: nil,
                    updatedAt: now,
                    receipt: nil
                )
            )
        case .awaitingTermsAcceptance:
            updated = BorrowerApplication(
                id: existing.id, orgId: existing.orgId, organizationName: existing.organizationName,
                packageId: existing.packageId, packageName: existing.packageName,
                borrowerUserId: existing.borrowerUserId, borrowerLabel: existing.borrowerLabel,
                requestedAmountVnd: existing.requestedAmountVnd, termMonths: existing.termMonths,
                termsSnapshot: existing.termsSnapshot, status: .awaitingTermsAcceptance,
                submittedAt: existing.submittedAt, requestId: existing.requestId,
                lockedPayoutAccountId: lockedAccountId, lockedPayoutAccountLabel: lockedAccountLabel,
                aiReportVersion: "v1.0",
                adminDecision: existing.adminDecision,
                disbursement: nil
            )
        case .bankDeclined:
            // Bank declined preserves Admin approval, creates NO receipt and does NOT modify demo balance
            let preservedAdmin = existing.adminDecision ?? FinTrustAdminDecision(
                decision: .finTrustApproved,
                actorLabel: "Admin FinTrust Demo",
                reason: "Admin FinTrust đã phê duyệt hồ sơ.",
                decidedAt: now
            )
            updated = BorrowerApplication(
                id: existing.id, orgId: existing.orgId, organizationName: existing.organizationName,
                packageId: existing.packageId, packageName: existing.packageName,
                borrowerUserId: existing.borrowerUserId, borrowerLabel: existing.borrowerLabel,
                requestedAmountVnd: existing.requestedAmountVnd, termMonths: existing.termMonths,
                termsSnapshot: existing.termsSnapshot, status: .finTrustApproved,
                submittedAt: existing.submittedAt, requestId: existing.requestId,
                lockedPayoutAccountId: lockedAccountId, lockedPayoutAccountLabel: lockedAccountLabel,
                aiReportVersion: "v1.0",
                adminDecision: preservedAdmin,
                disbursement: DisbursementOrder(
                    status: .bankDeclined,
                    lockedPayoutAccountId: lockedAccountId,
                    lockedPayoutAccountLabel: lockedAccountLabel,
                    reason: "Ngân hàng từ chối giải ngân mô phỏng do chính sách hạn mức tạm thời.",
                    updatedAt: now,
                    receipt: nil
                )
            )
        case .disbursed:
            let preservedAdmin = existing.adminDecision ?? FinTrustAdminDecision(
                decision: .finTrustApproved,
                actorLabel: "Admin FinTrust Demo",
                reason: "Admin FinTrust đã phê duyệt hồ sơ.",
                decidedAt: now
            )
            let receipt = existing.disbursement?.receipt ?? DisbursementReceipt(
                id: "DISB-SIM-\(existing.id.suffix(4))",
                ledgerEntryId: "LEDGER-SIM-\(existing.id.suffix(4))",
                applicationId: existing.id,
                payoutAccountId: lockedAccountId,
                payoutAccountLabel: lockedAccountLabel,
                amountVnd: existing.requestedAmountVnd,
                disbursedAt: now
            )
            // Idempotent ledger credit: only credit demo balance once per application ID on DISBURSED
            if !creditedApplicationIds.contains(existing.id),
               let accIdx = bankLinkState.accounts.firstIndex(where: { $0.id == lockedAccountId }) {
                bankLinkState.accounts[accIdx].demoBalanceVnd += existing.requestedAmountVnd
                creditedApplicationIds.insert(existing.id)
            }
            updated = BorrowerApplication(
                id: existing.id, orgId: existing.orgId, organizationName: existing.organizationName,
                packageId: existing.packageId, packageName: existing.packageName,
                borrowerUserId: existing.borrowerUserId, borrowerLabel: existing.borrowerLabel,
                requestedAmountVnd: existing.requestedAmountVnd, termMonths: existing.termMonths,
                termsSnapshot: existing.termsSnapshot, status: .finTrustApproved,
                submittedAt: existing.submittedAt, requestId: existing.requestId,
                lockedPayoutAccountId: lockedAccountId, lockedPayoutAccountLabel: lockedAccountLabel,
                aiReportVersion: "v1.0",
                adminDecision: preservedAdmin,
                disbursement: DisbursementOrder(
                    status: .disbursed,
                    lockedPayoutAccountId: lockedAccountId,
                    lockedPayoutAccountLabel: lockedAccountLabel,
                    reason: nil,
                    updatedAt: now,
                    receipt: receipt
                )
            )
        }

        allApplications[index] = updated
    }

    func resetPreviewData() {
        allApplications = PreviewFixtures.applications
        packages = PreviewFixtures.publicPackages
        accounts = PreviewFixtures.demoAccounts
        creditedApplicationIds = ["APP-DEMO-1001"]
        previewAccountMode = .normal
        previewPackagesMode = .normal
        previewApplicationsMode = .normal
        previewAssessmentMode = .normal
        previewSubmitBehavior = .success
        accountsPhase = .loaded
        packagesPhase = .loaded
        applicationsPhase = .loaded
        assessmentPhase = .loaded
        if let session = currentSession {
            applyOnboardingFixtures(userId: session.userId, displayName: session.displayName, email: "")
            assessment = PreviewFixtures.assessmentsByUserId[session.userId]
        }
        resetFilters()
    }

    // MARK: - OL-02 Loan Application PDF

    func downloadLoanApplicationPDF(applicationId: String) async -> Result<Data, FinTrustAppError> {
        guard let session = currentSession else {
            return .failure(FinTrustAppError(
                code: .unauthenticated,
                message: "Vui lòng đăng nhập để tải Giấy đề nghị vay vốn."
            ))
        }
        if isPreview {
            return .failure(FinTrustAppError(
                code: .notFound,
                message: "Bản PDF chỉ khả dụng khi kết nối máy chủ FinTrust."
            ))
        }
        return await api.requestBinary(
            "borrower/applications/\(applicationId)/loan-application/pdf",
            token: session.token,
            accept: "application/pdf"
        )
    }

    // MARK: - OL-01 Public Package Compare

    func comparePublicPackages(packageIds: [String]) async -> Result<PackageComparisonResponseDTO, FinTrustAppError> {
        let uniqueIds = Array(NSOrderedSet(array: packageIds).compactMap { $0 as? String })
        guard uniqueIds.count == packageIds.count,
              uniqueIds.count >= PackageCompareSelection.minCount,
              uniqueIds.count <= PackageCompareSelection.maxCount else {
            return .failure(FinTrustAppError(
                code: .validation,
                message: "Vui lòng chọn từ 2 đến 3 gói vay khác nhau để so sánh."
            ))
        }

        if isPreview {
            let matched = uniqueIds.compactMap { id in
                packages.first(where: { $0.id == id })
            }
            guard matched.count == uniqueIds.count else {
                return .failure(FinTrustAppError(
                    code: .notFound,
                    message: "Một hoặc nhiều gói vay đã chọn hiện không khả dụng."
                ))
            }
            let items = matched.map { pkg in
                PackageComparisonItemDTO(
                    id: pkg.id,
                    name: pkg.name,
                    annualInterestPct: pkg.terms.annualInterestPct,
                    minAmountVnd: pkg.terms.minAmountVnd,
                    maxAmountVnd: pkg.terms.maxAmountVnd,
                    minTermMonths: pkg.terms.minTermMonths,
                    maxTermMonths: pkg.terms.maxTermMonths
                )
            }
            let lowestRate = items.min(by: { $0.annualInterestPct < $1.annualInterestPct })
            let explanation = lowestRate.map {
                "Gói \($0.name) có lãi suất thấp nhất (\(FinTrustFormatters.annualRatePercent($0.annualInterestPct))) trong nhóm đã chọn. Hãy cân nhắc thêm hạn mức và kỳ hạn phù hợp với kế hoạch trả nợ của bạn."
            } ?? "Đã tổng hợp thông số của các gói vay đã chọn."
            return .success(PackageComparisonResponseDTO(
                packages: items,
                explanation: explanation,
                source: .ruleBased
            ))
        }

        return await api.request(
            "public/packages/compare",
            method: "POST",
            token: currentSession?.token,
            body: ["packageIds": uniqueIds],
            timeout: 50
        )
    }
}

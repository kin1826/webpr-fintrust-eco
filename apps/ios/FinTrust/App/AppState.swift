import Foundation
import Observation
import SwiftUI

enum RootTab: Hashable {
    case packages
    case applications
    case fhs
    case account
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

    init(isPreview: Bool = false, api: DemoAPI = DemoAPI()) {
        self.isPreview = isPreview
        self.api = api
        accounts = isPreview ? PreviewFixtures.demoAccounts : []
        packages = isPreview ? PreviewFixtures.publicPackages : []
        allApplications = isPreview ? PreviewFixtures.applications : []
    }

    var selectedTab: RootTab = .account
    var packagesPath = NavigationPath()
    var applicationsPath = NavigationPath()

    // Demo session & accounts
    var accounts: [DemoAccount]
    var accountsPhase: LoadPhase = .loaded
    var currentSession: DemoSession?

    // Full-demo onboarding, profile, KYC, and bank link states (Phases 01-07)
    var profile: BorrowerProfile = BorrowerProfile(fullName: "", email: "", phoneNumber: "", occupationSummary: "")
    var kycRecord: BorrowerKycRecord = BorrowerKycRecord(status: .unverified, referenceCode: nil, verifiedAt: nil, note: nil)
    var bankLinkState: BankLinkState = BankLinkState(status: .unlinked, consentAccepted: false, consentedAt: nil, accounts: [], disconnectReason: nil)
    private var creditedApplicationIds: Set<String> = ["APP-DEMO-1001"]

    // Public packages
    var packages: [PublicPackage]
    var packagesPhase: LoadPhase = .loaded
    var searchText: String = ""
    var selectedOrgId: String? = nil
    var sortOption: PackageSortOption = .newest

    // Borrower applications
    var allApplications: [BorrowerApplication]
    var applicationsPhase: LoadPhase = .loaded
    var selectedApplicationStatus: ApplicationStatus? = nil

    // Borrower FHS assessment (overall score only)
    var assessment: BorrowerAssessment? = nil
    var assessmentPhase: LoadPhase = .idle

    // Borrower notifications (Phase 12/13)
    var notifications: [FinTrustNotification] = []
    var notificationsPhase: LoadPhase = .idle

    // Preview simulation controls (for testing UI states prior to BE-01..BE-12)
    var previewAccountMode: PreviewNetworkMode = .normal
    var previewPackagesMode: PreviewNetworkMode = .normal
    var previewApplicationsMode: PreviewNetworkMode = .normal
    var previewAssessmentMode: PreviewNetworkMode = .normal
    var previewSubmitBehavior: PreviewSubmitBehavior = .success

    // Active submission tracking (idempotent requestId per draft)
    var isSubmittingApplication: Bool = false
    var lastSubmissionError: FinTrustAppError? = nil

    var isEligibleToSubmit: Bool {
        currentSession != nil &&
        kycRecord.status == .verified &&
        bankLinkState.status == .linked &&
        bankLinkState.primaryAccount != nil
    }

    var submissionBlockReasons: [String] {
        var reasons: [String] = []
        if currentSession == nil {
            reasons.append("Chưa đăng nhập hoặc chọn tài khoản người vay mẫu.")
        }
        if kycRecord.status != .verified {
            reasons.append("Xác minh căn cước giả lập đang ở trạng thái: \(kycRecord.status.labelVi).")
        }
        if bankLinkState.status != .linked || bankLinkState.primaryAccount == nil {
            reasons.append("Liên kết ngân hàng demo đang ở trạng thái: \(bankLinkState.status.labelVi).")
        }
        return reasons
    }

    var currentBorrowerApplications: [BorrowerApplication] {
        guard let session = currentSession else { return [] }
        return allApplications
            .filter { $0.borrowerUserId == session.userId }
            .filter { app in
                if let filter = selectedApplicationStatus {
                    return app.status == filter
                }
                return true
            }
            .sorted { $0.submittedAt > $1.submittedAt }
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
            if let orgId = selectedOrgId, pkg.organization.id != orgId {
                return false
            }
            guard !normalizedQuery.isEmpty else { return true }
            let haystack = FinTrustFormatters.normalizedVietnameseSearchText(
                "\(pkg.name) \(pkg.organization.name) \(pkg.description)"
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
            return matching.sorted {
                if $0.terms.annualRateBps != $1.terms.annualRateBps {
                    return $0.terms.annualRateBps < $1.terms.annualRateBps
                }
                return $0.id < $1.id
            }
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
        sortOption = .newest
    }

    func refreshAccounts() async {
        accountsPhase = .loading
        if !isPreview {
            let result: Result<[DemoAccount], FinTrustAppError> = await api.request("demo/accounts?client=ios")
            switch result {
            case .success(let value):
                accounts = value
                accountsPhase = .loaded
            case .failure(let error):
                accountsPhase = .failed(error.message)
            }
            return
        }
        try? await Task.sleep(for: .milliseconds(350))

        switch previewAccountMode {
        case .normal:
            let existingRegistered = accounts.filter { $0.userId.hasPrefix("borrower-reg-") }
            accounts = existingRegistered + PreviewFixtures.demoAccounts
            accountsPhase = .loaded
        case .loading:
            accountsPhase = .loading
        case .empty:
            accounts = []
            accountsPhase = .loaded
        case .networkError:
            accountsPhase = .failed("Không thể kết nối máy chủ demo (Preview giả lập). Vui lòng thử lại.")
        }
    }

    func selectAccount(_ account: DemoAccount) async -> Result<DemoSession, FinTrustAppError> {
        guard account.selectable else {
            let error = FinTrustAppError(
                code: .forbidden,
                message: "Tài khoản mẫu này đang bị khóa và không thể chọn."
            )
            accountsPhase = .failed(error.message)
            return .failure(error)
        }

        if !isPreview {
            accountsPhase = .loading
            let result: Result<DemoAPI.SessionResponse, FinTrustAppError> = await api.request(
                "demo/sessions", method: "POST", body: ["client": "ios", "userId": account.userId]
            )
            switch result {
            case .success(let response):
                let identity = response.session
                let session = DemoSession(
                    userId: identity.userId, displayName: identity.displayName,
                    role: identity.role, orgId: identity.orgId, token: response.token
                )
                allApplications = []
                notifications = []
                assessment = nil
                assessmentPhase = .idle
                packagesPath = NavigationPath()
                applicationsPath = NavigationPath()
                currentSession = session
                applyOnboardingFixtures(userId: identity.userId, displayName: identity.displayName, email: account.email)
                await hydrateBorrowerSessionData(emailHint: account.email)
                accountsPhase = .loaded
                return .success(session)
            case .failure(let error):
                accountsPhase = .failed(error.message)
                return .failure(error)
            }
        }

        if previewAccountMode == .networkError {
            let message = "Không thể khởi tạo phiên đăng nhập mẫu do lỗi kết nối (Preview)."
            accountsPhase = .failed(message)
            return .failure(FinTrustAppError(code: .networkUnavailable, message: message))
        }

        accountsPhase = .loading
        try? await Task.sleep(for: .milliseconds(250))

        let session = DemoSession(
            userId: account.userId,
            displayName: account.displayName,
            role: account.role,
            orgId: account.orgId,
            token: "preview-token-\(account.userId)"
        )
        currentSession = session
        packagesPath = NavigationPath()
        applicationsPath = NavigationPath()
        applyOnboardingFixtures(userId: account.userId, displayName: account.displayName, email: account.email)
        assessment = PreviewFixtures.assessmentsByUserId[account.userId]
        assessmentPhase = .loaded
        accountsPhase = .loaded
        return .success(session)
    }

    // MARK: - Phase 02, 06, 07 Onboarding / Profile / KYC / Bank Link

    func registerDemoBorrower(
        displayName: String,
        email: String,
        password: String
    ) async -> Result<DemoSession, FinTrustAppError> {
        let trimmedName = displayName.trimmingCharacters(in: .whitespacesAndNewlines)
        let normalizedEmail = email.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()

        var fieldErrors: [String: String] = [:]
        if trimmedName.count < 2 || trimmedName.count > 100 {
            fieldErrors["displayName"] = "Tên hiển thị phải dài từ 2 đến 100 ký tự."
        }
        if !normalizedEmail.contains("@") || !normalizedEmail.hasSuffix(".invalid") {
            fieldErrors["email"] = "Tài khoản demo cần dùng email @example.invalid (ví dụ: ten@example.invalid)."
        }
        if password.count < 8 || password.count > 128 {
            fieldErrors["password"] = "Mật khẩu demo phải dài từ 8 đến 128 ký tự."
        }
        if !fieldErrors.isEmpty {
            return .failure(FinTrustAppError(
                code: .validation,
                message: "Thông tin đăng ký mẫu chưa hợp lệ.",
                fieldErrors: fieldErrors
            ))
        }

        if !isPreview {
            let result: Result<DemoAPI.SessionResponse, FinTrustAppError> = await api.request(
                "auth/register",
                method: "POST",
                body: [
                    "kind": "BORROWER",
                    "email": normalizedEmail,
                    "password": password,
                    "displayName": trimmedName
                ]
            )
            switch result {
            case .success(let response):
                let identity = response.session
                let session = DemoSession(
                    userId: identity.userId,
                    displayName: identity.displayName,
                    role: identity.role,
                    orgId: identity.orgId,
                    token: response.token
                )
                currentSession = session
                packagesPath = NavigationPath()
                applicationsPath = NavigationPath()
                await refreshAccounts()
                await hydrateBorrowerSessionData(emailHint: normalizedEmail)
                return .success(session)
            case .failure(let error):
                return .failure(error)
            }
        }

        let userId = "borrower-reg-\(UUID().uuidString.prefix(8).lowercased())"
        let newAccount = DemoAccount(
            userId: userId,
            displayName: trimmedName,
            email: normalizedEmail,
            role: "BORROWER",
            orgId: nil,
            selectable: true,
            personaNote: "Tài khoản mới đăng ký (chưa xác minh căn cước, chưa liên kết ngân hàng)."
        )
        accounts.insert(newAccount, at: 0)

        let session = DemoSession(
            userId: userId,
            displayName: trimmedName,
            role: "BORROWER",
            orgId: nil,
            token: "preview-reg-\(userId)"
        )
        currentSession = session
        packagesPath = NavigationPath()
        applicationsPath = NavigationPath()
        profile = BorrowerProfile(fullName: trimmedName, email: normalizedEmail, phoneNumber: "", occupationSummary: "")
        kycRecord = BorrowerKycRecord(status: .unverified, referenceCode: nil, verifiedAt: nil, note: nil)
        bankLinkState = BankLinkState(status: .unlinked, consentAccepted: false, consentedAt: nil, consentId: nil, accounts: [], disconnectReason: nil)
        assessment = BorrowerAssessment(
            fhs: nil,
            readinessStatus: .incomplete,
            mockInsight: "Tài khoản mới chưa có điểm FHS. Hãy xác minh căn cước và liên kết ngân hàng thu nhập chính.",
            recordedAt: ISO8601DateFormatter().string(from: Date())
        )
        assessmentPhase = .loaded
        return .success(session)
    }

    func signInWithDemoEmail(email: String, password: String) async -> Result<DemoSession, FinTrustAppError> {
        let normalized = email.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !normalized.isEmpty, password.count >= 8 else {
            return .failure(FinTrustAppError(
                code: .validation,
                message: "Nhập email demo (.invalid) và mật khẩu tối thiểu 8 ký tự."
            ))
        }

        if !isPreview {
            let result: Result<DemoAPI.SessionResponse, FinTrustAppError> = await api.request(
                "auth/login",
                method: "POST",
                body: [
                    "email": normalized,
                    "password": password,
                    "client": "ios"
                ]
            )
            switch result {
            case .success(let response):
                let identity = response.session
                let session = DemoSession(
                    userId: identity.userId,
                    displayName: identity.displayName,
                    role: identity.role,
                    orgId: identity.orgId,
                    token: response.token
                )
                currentSession = session
                packagesPath = NavigationPath()
                applicationsPath = NavigationPath()
                await refreshAccounts()
                await hydrateBorrowerSessionData(emailHint: normalized)
                return .success(session)
            case .failure(let error):
                return .failure(error)
            }
        }

        guard let account = accounts.first(where: { $0.email.lowercased() == normalized }) else {
            return .failure(FinTrustAppError(
                code: .notFound,
                message: "Không tìm thấy tài khoản demo khớp email này. Hãy chọn tài khoản mẫu hoặc đăng ký mới."
            ))
        }

        guard account.selectable else {
            return .failure(FinTrustAppError(
                code: .forbidden,
                message: "Tài khoản mẫu này đang bị khóa."
            ))
        }

        let session = DemoSession(
            userId: account.userId,
            displayName: account.displayName,
            role: account.role,
            orgId: account.orgId,
            token: "preview-login-\(account.userId)"
        )
        currentSession = session
        packagesPath = NavigationPath()
        applicationsPath = NavigationPath()
        applyOnboardingFixtures(userId: account.userId, displayName: account.displayName, email: account.email)
        assessment = PreviewFixtures.assessmentsByUserId[account.userId]
        assessmentPhase = .loaded
        return .success(session)
    }

    func updateProfile(_ updated: BorrowerProfile) async -> Result<BorrowerProfile, FinTrustAppError> {
        let trimmedName = updated.fullName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmedName.count >= 2, trimmedName.count <= 100 else {
            return .failure(FinTrustAppError(
                code: .validation,
                message: "Họ và tên phải dài từ 2 đến 100 ký tự."
            ))
        }
        guard updated.isValidPhoneForAPI else {
            return .failure(FinTrustAppError(
                code: .validation,
                message: "Số điện thoại demo phải gồm 8–15 chữ số (có thể bắt đầu bằng +), ví dụ: 0900000101 hoặc +84000000001."
            ))
        }

        if !isPreview {
            guard let session = currentSession else {
                return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
            }
            let normalizedPhone = updated.normalizedPhoneForAPI
            let result: Result<BorrowerProfileDTO, FinTrustAppError> = await api.request(
                "borrower/profile",
                method: "PUT",
                token: session.token,
                body: ["fullName": trimmedName, "phone": normalizedPhone]
            )
            switch result {
            case .success(let dto):
                let merged = BorrowerProfile(
                    fullName: dto.fullName,
                    email: updated.email.isEmpty ? profile.email : updated.email,
                    phoneNumber: dto.phone ?? normalizedPhone,
                    occupationSummary: updated.occupationSummary,
                    version: dto.version,
                    updatedAt: dto.updatedAt
                )
                profile = merged
                currentSession = DemoSession(
                    userId: session.userId,
                    displayName: dto.fullName,
                    role: session.role,
                    orgId: session.orgId,
                    token: session.token
                )
                return .success(merged)
            case .failure(let error):
                if error.code == .unauthenticated {
                    signOut()
                    selectedTab = .account
                }
                return .failure(error)
            }
        }

        var local = updated
        local.fullName = trimmedName
        local.phoneNumber = updated.normalizedPhoneForAPI
        local.version = (profile.version ?? 0) + 1
        profile = local
        if let session = currentSession {
            currentSession = DemoSession(
                userId: session.userId,
                displayName: trimmedName,
                role: session.role,
                orgId: session.orgId,
                token: session.token
            )
        }
        return .success(local)
    }

    func submitDemoKyc(referenceCode: String, simulateFailure: Bool = false) async -> Result<BorrowerKycRecord, FinTrustAppError> {
        let trimmed = referenceCode.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        guard !trimmed.isEmpty else {
            return .failure(FinTrustAppError(
                code: .validation,
                message: "Vui lòng nhập mã thẻ demo (ví dụ: ID-DEMO-001)."
            ))
        }

        if !isPreview {
            guard let session = currentSession else {
                return .failure(FinTrustAppError(code: .unauthenticated, message: "Vui lòng đăng nhập lại."))
            }
            let apiRef = simulateFailure ? "ID-DEMO-RETRY" : trimmed
            let result: Result<IdentityVerificationDTO, FinTrustAppError> = await api.request(
                "borrower/identity/verify",
                method: "POST",
                token: session.token,
                body: ["reference": apiRef]
            )
            switch result {
            case .success(let dto):
                let note = dto.status == .verified
                    ? "Đã xác minh danh tính mô phỏng thành công."
                    : "Xác minh mẫu chưa đạt (mã \(dto.reference ?? apiRef)). Vui lòng thử lại với mã hợp lệ ID-DEMO-001."
                let record = BorrowerKycRecord(
                    status: dto.status,
                    referenceCode: dto.reference,
                    verifiedAt: dto.verifiedAt,
                    note: note
                )
                kycRecord = record
                if dto.status == .verified {
                    return .success(record)
                }
                return .failure(FinTrustAppError(code: .validation, message: note))
            case .failure(let error):
                if error.code == .unauthenticated {
                    signOut()
                    selectedTab = .account
                }
                return .failure(error)
            }
        }

        let now = ISO8601DateFormatter().string(from: Date())
        if simulateFailure || trimmed.contains("RETRY") || trimmed.contains("FAIL") {
            let record = BorrowerKycRecord(
                status: .retryRequired,
                referenceCode: trimmed,
                verifiedAt: now,
                note: "Xác minh mẫu chưa đạt (mã \(trimmed)). Vui lòng thử lại với mã hợp lệ như ID-DEMO-001."
            )
            kycRecord = record
            return .failure(FinTrustAppError(code: .validation, message: record.note ?? "Xác minh cần thử lại."))
        }

        let record = BorrowerKycRecord(
            status: .verified,
            referenceCode: trimmed,
            verifiedAt: now,
            note: "Đã xác minh danh tính mô phỏng thành công."
        )
        kycRecord = record
        return .success(record)
    }

    func resetKycToUnverified() {
        guard isPreview else { return }
        kycRecord = BorrowerKycRecord(status: .unverified, referenceCode: nil, verifiedAt: nil, note: nil)
    }

    func linkDemoBankAccounts(
        consentAccepted: Bool,
        targetAccountId: String? = nil,
        simulateFailure: Bool = false
    ) async -> Result<BankLinkState, FinTrustAppError> {
        guard consentAccepted else {
            return .failure(FinTrustAppError(
                code: .validation,
                message: "Bạn cần đọc phạm vi chia sẻ dữ liệu và xác nhận đồng ý trước khi liên kết ngân hàng demo."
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

            let consentResult: Result<BankDataConsentDTO, FinTrustAppError> = await api.request(
                "borrower/bank-consents",
                method: "POST",
                token: session.token,
                body: [
                    "purpose": "LOAN_APPLICATION_ASSESSMENT",
                    "scope": ["ACCOUNT_BALANCE", "TRANSACTION_HISTORY"],
                    "version": "demo-v1",
                    "accepted": true
                ]
            )
            let consent: BankDataConsentDTO
            switch consentResult {
            case .success(let createdConsent):
                consent = createdConsent
            case .failure(let error):
                if error.code == .unauthenticated {
                    signOut()
                    selectedTab = .account
                }
                return .failure(error)
            }

            if bankLinkState.accounts.isEmpty {
                await fetchLiveBankAccounts(token: session.token)
            }
            guard let chosenAccount = bankLinkState.accounts.first(where: { $0.id == targetAccountId })
                    ?? bankLinkState.accounts.first(where: { $0.status == "ACTIVE" && $0.isPrimary })
                    ?? bankLinkState.accounts.first(where: { $0.status == "ACTIVE" }) else {
                return .failure(FinTrustAppError(
                    code: .notFound,
                    message: "Không tìm thấy tài khoản ngân hàng demo khả dụng để liên kết."
                ))
            }

            let linkResult: Result<BankAccountLinkResultDTO, FinTrustAppError> = await api.request(
                "borrower/bank-accounts/link",
                method: "POST",
                token: session.token,
                body: [
                    "accountId": chosenAccount.id,
                    "consentId": consent.id
                ]
            )
            switch linkResult {
            case .success:
                bankLinkState.consentAccepted = true
                bankLinkState.consentedAt = consent.acceptedAt ?? consent.recordedAt
                bankLinkState.consentId = consent.id
                bankLinkState.disconnectReason = nil
                await fetchLiveBankAccounts(token: session.token)
                await refreshAssessment()
                return .success(bankLinkState)
            case .failure(let error):
                bankLinkState.disconnectReason = error.message
                if error.code == .unauthenticated {
                    signOut()
                    selectedTab = .account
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
            return .failure(FinTrustAppError(code: .networkUnavailable, message: message))
        }

        let now = ISO8601DateFormatter().string(from: Date())
        let accountsList = bankLinkState.accounts.isEmpty ? PreviewFixtures.defaultDemoBankAccounts() : bankLinkState.accounts
        bankLinkState = BankLinkState(
            status: .linked,
            consentAccepted: true,
            consentedAt: now,
            consentId: "preview-consent",
            accounts: accountsList,
            disconnectReason: nil
        )

        // Note: linking demo bank data provides overall score readiness in preview if account has no score yet
        if isPreview, assessment?.fhs == nil {
            assessment = BorrowerAssessment(
                fhs: 720,
                readinessStatus: .ready,
                mockInsight: "Dữ liệu giao dịch mô phỏng đã sẵn sàng để tính điểm tổng FHS.",
                recordedAt: now
            )
            assessmentPhase = .loaded
        }

        return .success(bankLinkState)
    }

    func selectPrimaryBankAccount(id: String) async {
        // Marking primary account does NOT automatically add points to FHS score
        if !isPreview {
            _ = await linkDemoBankAccounts(consentAccepted: true, targetAccountId: id)
            return
        }
        bankLinkState.accounts = bankLinkState.accounts.map { account in
            var copy = account
            copy.isPrimary = (account.id == id)
            return copy
        }
    }

    func disconnectDemoBank() async {
        if !isPreview, let session = currentSession,
           let target = bankLinkState.accounts.first(where: { $0.isLinked && $0.isPrimary })
                ?? bankLinkState.accounts.first(where: { $0.isLinked }) {
            let result: Result<BankAccountUnlinkResultDTO, FinTrustAppError> = await api.request(
                "borrower/bank-accounts/unlink",
                method: "POST",
                token: session.token,
                body: ["accountId": target.id]
            )
            switch result {
            case .success:
                await fetchLiveBankAccounts(token: session.token)
                bankLinkState.disconnectReason = "Bạn đã hủy liên kết tài khoản ngân hàng demo. Hãy liên kết lại trước khi nộp hồ sơ."
            case .failure(let error):
                bankLinkState.disconnectReason = error.message
            }
            return
        }
        bankLinkState.status = .disconnected
        bankLinkState.disconnectReason = "Kết nối ngân hàng demo đã ngắt. Hãy liên kết lại trước khi nộp hồ sơ."
    }

    func hydrateBorrowerSessionData(emailHint: String?) async {
        guard !isPreview, let session = currentSession else { return }
        let token = session.token
        await fetchLiveProfile(token: token, fallbackEmail: emailHint ?? profile.email, fallbackName: session.displayName)
        await fetchLiveIdentity(token: token)
        await fetchLiveBankAccounts(token: token)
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
                fullName: dto.fullName,
                email: fallbackEmail,
                phoneNumber: dto.phone ?? "",
                occupationSummary: profile.occupationSummary,
                version: dto.version,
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
            let result: Result<[FinTrustNotification], FinTrustAppError> = await api.request(
                "notifications",
                token: session.token
            )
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

    private func applyOnboardingFixtures(userId: String, displayName: String, email: String) {
        profile = PreviewFixtures.initialProfile(for: userId, displayName: displayName, email: email)
        kycRecord = PreviewFixtures.initialKyc(for: userId)
        bankLinkState = PreviewFixtures.initialBankLink(for: userId)
    }

    func signOut() {
        let token = currentSession?.token
        currentSession = nil
        selectedApplicationStatus = nil
        packagesPath = NavigationPath()
        applicationsPath = NavigationPath()
        assessment = nil
        assessmentPhase = .idle
        notifications = []
        notificationsPhase = .idle
        profile = BorrowerProfile(fullName: "", email: "", phoneNumber: "", occupationSummary: "")
        kycRecord = BorrowerKycRecord(status: .unverified, referenceCode: nil, verifiedAt: nil, note: nil)
        bankLinkState = BankLinkState(status: .unlinked, consentAccepted: false, consentedAt: nil, consentId: nil, accounts: [], disconnectReason: nil)
        if !isPreview {
            allApplications = []
            if let token {
                Task {
                    let _: Result<DemoAPI.EmptyResponse, FinTrustAppError> = await api.request(
                        "demo/session", method: "DELETE", token: token
                    )
                }
            }
        }
    }

    func refreshPackages() async {
        packagesPhase = .loading
        if !isPreview {
            let result: Result<[PublicPackage], FinTrustAppError> = await api.request("public/packages")
            switch result {
            case .success(let value):
                packages = value
                packagesPhase = .loaded
            case .failure(let error):
                packagesPhase = .failed(error.message)
            }
            return
        }
        try? await Task.sleep(for: .milliseconds(400))

        switch previewPackagesMode {
        case .normal:
            packages = PreviewFixtures.publicPackages
            packagesPhase = .loaded
        case .loading:
            packagesPhase = .loading
        case .empty:
            packages = []
            packagesPhase = .loaded
        case .networkError:
            packagesPhase = .failed("Không thể tải danh mục gói vay từ dữ liệu mẫu. Vui lòng kiểm tra kết nối và thử lại.")
        }
    }

    func refreshApplications() async {
        applicationsPhase = .loading
        if !isPreview {
            guard let session = currentSession else {
                applicationsPhase = .loaded
                return
            }
            let result: Result<[BorrowerApplication], FinTrustAppError> = await api.request(
                "borrower/applications", token: session.token
            )
            guard currentSession?.token == session.token else { return }
            switch result {
            case .success(let value):
                allApplications = value
                await hydrateApplicationOutcomes(for: value.map(\.id), token: session.token)
                await refreshNotifications()
                applicationsPhase = .loaded
            case .failure(let error):
                if error.code == .unauthenticated {
                    signOut()
                    selectedTab = .account
                }
                applicationsPhase = .failed(error.message)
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
            applicationsPhase = .failed("Không thể đồng bộ danh sách hồ sơ của bạn (Preview giả lập).")
        }
    }

    func refreshApplicationOutcome(id: String) async {
        guard !isPreview, let session = currentSession else { return }
        await hydrateApplicationOutcomes(for: [id], token: session.token)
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
            disbursement: mappedDisbursement ?? existing.disbursement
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
                    if let fhs = dto.fhs {
                        insight = "Điểm tổng FHS mô phỏng \(fhs)/1.000 (\(dto.readinessStatus.labelVi)). Chỉ hiển thị điểm tổng cho người vay."
                    } else {
                        insight = "Chưa có điểm tổng FHS (\(dto.readinessStatus.labelVi)). Hãy liên kết tài khoản nhận thu nhập chính để có dữ liệu đầy đủ hơn."
                    }
                    assessment = BorrowerAssessment(
                        fhs: dto.fhs,
                        readinessStatus: dto.readinessStatus,
                        mockInsight: insight,
                        recordedAt: dto.recordedAt
                    )
                } else {
                    assessment = nil
                }
                assessmentPhase = .loaded
            case .failure(let error):
                if error.code == .unauthenticated {
                    signOut()
                    selectedTab = .account
                }
                assessmentPhase = .failed(error.message)
            }
            return
        }

        try? await Task.sleep(for: .milliseconds(300))

        switch previewAssessmentMode {
        case .normal:
            if assessment == nil || session.userId == "borrower-minh-anh" || session.userId == "borrower-quoc-bao" {
                assessment = PreviewFixtures.assessmentsByUserId[session.userId] ?? assessment
            }
            assessmentPhase = .loaded
        case .loading:
            assessmentPhase = .loading
        case .empty:
            assessment = nil
            assessmentPhase = .loaded
        case .networkError:
            assessmentPhase = .failed("Không thể tải đánh giá FHS (Preview giả lập). Vui lòng thử lại.")
        }
    }

    func submitApplication(
        package: PublicPackage,
        amountVnd: Int,
        termMonths: Int,
        requestId: String
    ) async -> Result<BorrowerApplication, FinTrustAppError> {
        guard let session = currentSession else {
            return .failure(FinTrustAppError(
                code: .unauthenticated,
                message: "Vui lòng chọn hoặc đăng nhập một tài khoản người vay mẫu trước khi gửi hồ sơ."
            ))
        }

        guard kycRecord.status == .verified else {
            return .failure(FinTrustAppError(
                code: .forbidden,
                message: "Bạn cần hoàn tất xác minh căn cước giả lập trước khi nộp hồ sơ."
            ))
        }

        guard bankLinkState.status == .linked, let payoutAccount = bankLinkState.primaryAccount else {
            return .failure(FinTrustAppError(
                code: .forbidden,
                message: "Bạn cần liên kết ngân hàng demo và chọn tài khoản chính trước khi nộp hồ sơ."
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
            let result: Result<BorrowerApplication, FinTrustAppError> = await api.request(
                "borrower/applications", method: "POST", token: session.token,
                body: ["packageId": package.id, "amountVnd": amountVnd,
                       "termMonths": termMonths, "requestId": requestId]
            )
            if currentSession?.token == session.token {
                switch result {
                case .success(let application):
                    allApplications.removeAll { $0.id == application.id }
                    allApplications.insert(application, at: 0)
                    await refreshApplicationOutcome(id: application.id)
                    await refreshNotifications()
                case .failure(let error):
                    lastSubmissionError = error
                    if error.code == .unauthenticated {
                        signOut()
                        selectedTab = .account
                    }
                }
            }
            return result
        }

        try? await Task.sleep(for: .milliseconds(700))

        // Idempotent retry check matching contract: same requestId & same payload returns existing application
        if let existing = allApplications.first(where: {
            $0.borrowerUserId == session.userId && $0.requestId == requestId
        }) {
            if existing.packageId == package.id &&
                existing.requestedAmountVnd == amountVnd &&
                existing.termMonths == termMonths {
                return .success(existing)
            } else {
                let conflict = FinTrustAppError(
                    code: .conflict,
                    message: "Mã yêu cầu (requestId) đã được dùng cho nội dung khác."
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
                packageName: package.name,
                borrowerUserId: session.userId,
                borrowerLabel: session.displayName,
                requestedAmountVnd: amountVnd,
                termMonths: termMonths,
                termsSnapshot: package.terms,
                status: .analyzing,
                submittedAt: ISO8601DateFormatter().string(from: Date()),
                requestId: requestId,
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
                message: "Mất kết nối khi gửi hồ sơ (Preview giả lập). Dữ liệu đã nhập vẫn được giữ nguyên để bạn thử lại với cùng mã requestId."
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
}

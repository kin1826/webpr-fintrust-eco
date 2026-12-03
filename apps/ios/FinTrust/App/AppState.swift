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

    // Borrower FHS assessment
    var assessment: BorrowerAssessment? = nil
    var assessmentPhase: LoadPhase = .idle

    // Preview simulation controls (for testing UI states prior to API P0 checkpoint)
    var previewAccountMode: PreviewNetworkMode = .normal
    var previewPackagesMode: PreviewNetworkMode = .normal
    var previewApplicationsMode: PreviewNetworkMode = .normal
    var previewAssessmentMode: PreviewNetworkMode = .normal
    var previewSubmitBehavior: PreviewSubmitBehavior = .success

    // Active submission tracking (idempotent requestId per draft)
    var isSubmittingApplication: Bool = false
    var lastSubmissionError: FinTrustAppError? = nil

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
            accounts = PreviewFixtures.demoAccounts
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
                assessment = nil
                assessmentPhase = .idle
                packagesPath = NavigationPath()
                applicationsPath = NavigationPath()
                currentSession = session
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
        assessment = PreviewFixtures.assessmentsByUserId[account.userId]
        assessmentPhase = .loaded
        accountsPhase = .loaded
        return .success(session)
    }

    func signOut() {
        let token = currentSession?.token
        currentSession = nil
        selectedApplicationStatus = nil
        packagesPath = NavigationPath()
        applicationsPath = NavigationPath()
        assessment = nil
        assessmentPhase = .idle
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

    func refreshAssessment() async {
        assessmentPhase = .loading
        guard let session = currentSession else {
            assessment = nil
            assessmentPhase = .loaded
            return
        }

        if !isPreview {
            let result: Result<BorrowerAssessment?, FinTrustAppError> = await api.requestOptional(
                "borrower/assessment", token: session.token
            )
            guard currentSession?.token == session.token else { return }
            switch result {
            case .success(let value):
                assessment = value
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
            assessment = PreviewFixtures.assessmentsByUserId[session.userId]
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
                message: "Vui lòng chọn một tài khoản người vay mẫu trước khi gửi hồ sơ."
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
                status: .submitted,
                submittedAt: ISO8601DateFormatter().string(from: Date()),
                requestId: requestId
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

    func resetPreviewData() {
        allApplications = PreviewFixtures.applications
        packages = PreviewFixtures.publicPackages
        accounts = PreviewFixtures.demoAccounts
        previewAccountMode = .normal
        previewPackagesMode = .normal
        previewApplicationsMode = .normal
        previewAssessmentMode = .normal
        previewSubmitBehavior = .success
        accountsPhase = .loaded
        packagesPhase = .loaded
        applicationsPhase = .loaded
        assessmentPhase = .loaded
        assessment = currentSession.flatMap { PreviewFixtures.assessmentsByUserId[$0.userId] }
        resetFilters()
    }
}


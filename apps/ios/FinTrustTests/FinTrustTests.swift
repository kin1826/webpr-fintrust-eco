import Foundation
import Testing
@testable import FinTrust

private final class MockURLProtocol: URLProtocol, @unchecked Sendable {
    private static let lock = NSLock()
    nonisolated(unsafe) private static var handlers: [String: (URLRequest) throws -> (HTTPURLResponse, Data)] = [:]

    static func register(
        host: String,
        handler: @escaping (URLRequest) throws -> (HTTPURLResponse, Data)
    ) {
        lock.lock()
        handlers[host] = handler
        lock.unlock()
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        let host = request.url?.host ?? "default"
        Self.lock.lock()
        let handler = Self.handlers[host]
        Self.lock.unlock()
        guard let handler else {
            client?.urlProtocol(self, didFailWithError: URLError(.unknown))
            return
        }
        do {
            let (response, data) = try handler(request)
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
            client?.urlProtocolDidFinishLoading(self)
        } catch {
            client?.urlProtocol(self, didFailWithError: error)
        }
    }

    override func stopLoading() {}
}

@Suite(.serialized)
struct FinTrustTests {
    private func makeMockedAPI(
        handler: @escaping (URLRequest) throws -> (HTTPURLResponse, Data)
    ) -> DemoAPI {
        let host = "mock-\(UUID().uuidString.lowercased()).local"
        MockURLProtocol.register(host: host, handler: handler)
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [MockURLProtocol.self]
        let session = URLSession(configuration: config)
        return DemoAPI(baseURL: URL(string: "http://\(host):4010/api/v1/")!, session: session)
    }

    @Test
    func estimatorZeroRateMatchesT09() throws {
        let estimate = try #require(
            LoanEstimator.estimate(amountVnd: 12_000_000, termMonths: 12, annualRateBps: 0)
        )
        #expect(estimate.monthlyVnd == 1_000_000)
        #expect(estimate.totalInterestVnd == 0)
        #expect(estimate.totalPaidVnd == 12_000_000)
    }

    @Test
    func estimatorStandardRateMatchesT09() throws {
        let estimate = try #require(
            LoanEstimator.estimate(amountVnd: 10_000_000, termMonths: 12, annualRateBps: 1200)
        )
        #expect(estimate.monthlyVnd == 888_488)
        #expect(estimate.totalInterestVnd == 661_855)
        #expect(estimate.totalPaidVnd == 10_661_855)
    }

    @Test
    func validateTermsBoundaries() {
        let terms = PreviewFixtures.publicPackages[0].terms

        let validErrors = LoanEstimator.validate(
            amountVnd: terms.minAmountVnd,
            termMonths: terms.maxTermMonths,
            against: terms
        )
        #expect(validErrors.isEmpty)

        let outOfRangeErrors = LoanEstimator.validate(
            amountVnd: terms.minAmountVnd - 1,
            termMonths: terms.maxTermMonths + 1,
            against: terms
        )
        #expect(outOfRangeErrors["amountVnd"] != nil)
        #expect(outOfRangeErrors["termMonths"] != nil)
    }

    @Test
    func vietnameseSearchNormalizationHandlesDiacriticsAndD() {
        let normalized = FinTrustFormatters.normalizedVietnameseSearchText("Hải Đăng — Tiêu Dùng")
        #expect(normalized == "hai dang — tieu dung")
    }

    @MainActor
    @Test
    func selectDemoAccountAndFilterPackages() async throws {
        let state = AppState(isPreview: true)
        #expect(state.currentSession == nil)

        let lockedAccount = try #require(state.accounts.first { !$0.selectable })
        let lockedResult = await state.selectAccount(lockedAccount)
        if case .success = lockedResult {
            Issue.record("Locked account should not be selectable")
        }

        let validAccount = try #require(state.accounts.first { $0.selectable })
        let validResult = await state.selectAccount(validAccount)
        switch validResult {
        case .success(let session):
            #expect(session.userId == validAccount.userId)
        case .failure(let error):
            Issue.record("Unexpected error: \(error.message)")
        }

        state.searchText = "hai dang"
        #expect(state.filteredPackages.allSatisfy { $0.organization.id == PreviewFixtures.haiDangOrg.id })
        #expect(!state.filteredPackages.isEmpty)
    }

    @MainActor
    @Test
    func submitApplicationIdempotentAndErrorHandling() async throws {
        let state = AppState(isPreview: true)
        let account = try #require(state.accounts.first { $0.selectable })
        _ = await state.selectAccount(account)

        let pkg = PreviewFixtures.publicPackages[0]
        let initialCount = state.currentBorrowerApplications.count
        let requestId = "test-req-id-001"

        // Simulate connection error first
        state.previewSubmitBehavior = .connectionError
        let errResult = await state.submitApplication(
            package: pkg,
            amountVnd: 20_000_000,
            termMonths: 12,
            requestId: requestId
        )
        if case .success = errResult {
            Issue.record("Expected simulated connection error")
        }
        #expect(state.currentBorrowerApplications.count == initialCount)

        // Retry with same requestId under success mode
        state.previewSubmitBehavior = .success
        let firstSuccess = await state.submitApplication(
            package: pkg,
            amountVnd: 20_000_000,
            termMonths: 12,
            requestId: requestId
        )
        guard case .success(let created) = firstSuccess else {
            Issue.record("Expected submission success on retry")
            return
        }
        #expect(state.currentBorrowerApplications.count == initialCount + 1)

        // Retry again with same requestId and same payload -> returns same application without duplicating
        let idempotentRetry = await state.submitApplication(
            package: pkg,
            amountVnd: 20_000_000,
            termMonths: 12,
            requestId: requestId
        )
        guard case .success(let retried) = idempotentRetry else {
            Issue.record("Expected idempotent success")
            return
        }
        #expect(retried.id == created.id)
        #expect(state.currentBorrowerApplications.count == initialCount + 1)
    }

    @MainActor
    @Test
    func assessmentPreviewScoredMissingAndErrorStates() async throws {
        let state = AppState(isPreview: true)

        let minhAnh = try #require(state.accounts.first { $0.userId == "borrower-minh-anh" })
        _ = await state.selectAccount(minhAnh)
        await state.refreshAssessment()
        #expect(state.assessmentPhase == .loaded)
        #expect(state.assessment?.fhs == 720)
        #expect(FhsTier(score: 720) == .good)

        let quocBao = try #require(state.accounts.first { $0.userId == "borrower-quoc-bao" })
        _ = await state.selectAccount(quocBao)
        await state.refreshAssessment()
        #expect(state.assessmentPhase == .loaded)
        #expect(state.assessment?.fhs == nil)

        state.previewAssessmentMode = .networkError
        await state.refreshAssessment()
        if case .failed = state.assessmentPhase {
            // Expected failure state
        } else {
            Issue.record("Expected failed assessment phase on network error mode")
        }
    }

    @MainActor
    @Test
    func assessmentAPIDecodesScoreNullDataAndNetworkErrors() async throws {
        // 1. Scored response (/borrower/score)
        let scoredJSON = #"{"ok":true,"data":{"fhs":720,"readinessStatus":"READY","recordedAt":"2026-12-03T10:00:00Z"}}"#
        let scoredAPI = makeMockedAPI { request in
            #expect(request.url?.path.hasSuffix("/borrower/score") == true)
            #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer tok-1")
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (response, Data(scoredJSON.utf8))
        }
        let scoredState = AppState(isPreview: false, api: scoredAPI)
        scoredState.currentSession = DemoSession(userId: "user-borrower-1", displayName: "Minh Anh", role: "BORROWER", orgId: nil, token: "tok-1")
        await scoredState.refreshAssessment()
        #expect(scoredState.assessmentPhase == .loaded)
        #expect(scoredState.assessment?.fhs == 720)
        #expect(scoredState.assessment?.readinessStatus == .ready)

        // 2. Null data envelope ({"ok":true,"data":null})
        let nullDataJSON = #"{"ok":true,"data":null}"#
        let nullAPI = makeMockedAPI { request in
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (response, Data(nullDataJSON.utf8))
        }
        let nullState = AppState(isPreview: false, api: nullAPI)
        nullState.currentSession = DemoSession(userId: "user-borrower-2", displayName: "Khánh Linh", role: "BORROWER", orgId: nil, token: "tok-2")
        await nullState.refreshAssessment()
        #expect(nullState.assessmentPhase == .loaded)
        #expect(nullState.assessment == nil)

        // 3. Network connection failure
        let offlineAPI = makeMockedAPI { _ in
            throw URLError(.cannotConnectToHost)
        }
        let offlineState = AppState(isPreview: false, api: offlineAPI)
        offlineState.currentSession = DemoSession(userId: "user-borrower-1", displayName: "Minh Anh", role: "BORROWER", orgId: nil, token: "tok-1")
        await offlineState.refreshAssessment()
        if case .failed(let msg) = offlineState.assessmentPhase {
            #expect(msg.contains("Không kết nối được"))
        } else {
            Issue.record("Expected failed state when network throws URLError")
        }

        // 4. Unauthenticated error clears session & redirects to account tab
        let unauthJSON = #"{"ok":false,"error":{"code":"UNAUTHENTICATED","message":"Phiên hết hạn"}}"#
        let unauthAPI = makeMockedAPI { request in
            let response = HTTPURLResponse(url: request.url!, statusCode: 401, httpVersion: nil, headerFields: nil)!
            return (response, Data(unauthJSON.utf8))
        }
        let unauthState = AppState(isPreview: false, api: unauthAPI)
        unauthState.selectedTab = .fhs
        unauthState.currentSession = DemoSession(userId: "user-borrower-1", displayName: "Minh Anh", role: "BORROWER", orgId: nil, token: "expired")
        await unauthState.refreshAssessment()
        #expect(unauthState.currentSession == nil)
        #expect(unauthState.selectedTab == .account)
    }

    @MainActor
    @Test
    func contractPackagesAndApplicationSubmitPreservesRequestId() async throws {
        let pkg = PreviewFixtures.publicPackages[0]
        let pkgData = try JSONEncoder().encode(pkg)
        let pkgString = String(data: pkgData, encoding: .utf8)!
        let packagesJSON = "{\"ok\":true,\"data\":[\(pkgString)]}"

        let packagesAPI = makeMockedAPI { request in
            #expect(request.url?.path.hasSuffix("/public/packages") == true)
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (response, Data(packagesJSON.utf8))
        }
        let pkgState = AppState(isPreview: false, api: packagesAPI)
        await pkgState.refreshPackages()
        #expect(pkgState.packagesPhase == .loaded)
        #expect(pkgState.packages.count == 1)
        #expect(pkgState.packages[0].id == pkg.id)

        let createdApp = BorrowerApplication(
            id: "app-contract-01",
            orgId: pkg.organization.id,
            organizationName: pkg.organization.name,
            packageId: pkg.id,
            packageName: pkg.name,
            borrowerUserId: "user-borrower-1",
            borrowerLabel: "Minh Anh Demo",
            requestedAmountVnd: 20_000_000,
            termMonths: 12,
            termsSnapshot: pkg.terms,
            status: .waitingFinTrustAdmin,
            submittedAt: "2026-12-04T03:50:00Z",
            requestId: "req-stable-123"
        )
        let appData = try JSONEncoder().encode(createdApp)
        let appString = String(data: appData, encoding: .utf8)!
        let submitJSON = "{\"ok\":true,\"data\":\(appString)}"
        let listJSON = "{\"ok\":true,\"data\":[\(appString)]}"
        let outcomeJSON = #"{"ok":true,"data":{"applicationId":"app-contract-01","status":"WAITING_FINTRUST_ADMIN","decision":null,"disbursement":null,"receipt":null,"balanceVnd":25000000}}"#
        let notificationsJSON = #"{"ok":true,"data":[]}"#

        var observedRequestIds: [String] = []
        let appAPI = makeMockedAPI { request in
            let path = request.url?.path ?? ""
            if request.httpMethod == "POST", path.hasSuffix("/borrower/applications") {
                let bodyData: Data?
                if let directBody = request.httpBody {
                    bodyData = directBody
                } else if let stream = request.httpBodyStream {
                    stream.open()
                    defer { stream.close() }
                    var buffer = [UInt8](repeating: 0, count: 4096)
                    var data = Data()
                    while stream.hasBytesAvailable {
                        let count = stream.read(&buffer, maxLength: buffer.count)
                        if count <= 0 { break }
                        data.append(buffer, count: count)
                    }
                    bodyData = data
                } else {
                    bodyData = nil
                }
                if let bodyData,
                   let obj = try? JSONSerialization.jsonObject(with: bodyData) as? [String: Any],
                   let reqId = obj["requestId"] as? String {
                    observedRequestIds.append(reqId)
                }
                let response = HTTPURLResponse(url: request.url!, statusCode: 201, httpVersion: nil, headerFields: nil)!
                return (response, Data(submitJSON.utf8))
            }
            if path.hasSuffix("/borrower/applications/app-contract-01/outcome") {
                let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
                return (response, Data(outcomeJSON.utf8))
            }
            if path.hasSuffix("/notifications") {
                let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
                return (response, Data(notificationsJSON.utf8))
            }
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (response, Data(listJSON.utf8))
        }

        let appState = AppState(isPreview: false, api: appAPI)
        appState.currentSession = DemoSession(userId: "user-borrower-1", displayName: "Minh Anh Demo", role: "BORROWER", orgId: nil, token: "tok-1")
        appState.kycRecord = PreviewFixtures.initialKyc(for: "user-borrower-1")
        appState.bankLinkState = PreviewFixtures.initialBankLink(for: "user-borrower-1")

        let first = await appState.submitApplication(package: pkg, amountVnd: 20_000_000, termMonths: 12, requestId: "req-stable-123")
        let second = await appState.submitApplication(package: pkg, amountVnd: 20_000_000, termMonths: 12, requestId: "req-stable-123")
        guard case .success(let app1) = first, case .success(let app2) = second else {
            Issue.record("Expected both idempotent submissions to succeed")
            return
        }
        #expect(app1.id == "app-contract-01")
        #expect(app2.id == "app-contract-01")
        #expect(observedRequestIds == ["req-stable-123", "req-stable-123"])
        #expect(appState.currentBorrowerApplications.count == 1)

        await appState.refreshApplications()
        #expect(appState.applicationsPhase == .loaded)
        #expect(appState.currentBorrowerApplications.first?.id == "app-contract-01")
    }

    @MainActor
    @Test
    func onboardingRegistrationKycBankLinkAndSubmissionGate() async throws {
        let state = AppState(isPreview: true)
        let pkg = PreviewFixtures.publicPackages[0]

        // 1. Register new borrower -> starts UNVERIFIED & UNLINKED
        let regResult = await state.registerDemoBorrower(
            displayName: "Phạm Gia Huy",
            email: "giahuy@example.invalid",
            password: "demo1234"
        )
        guard case .success = regResult else {
            Issue.record("Expected registration success")
            return
        }
        #expect(!state.isEligibleToSubmit)
        #expect(state.kycRecord.status == .unverified)
        #expect(state.bankLinkState.status == .unlinked)

        // Package viewing is allowed, but submit must be blocked
        let blocked1 = await state.submitApplication(package: pkg, amountVnd: 20_000_000, termMonths: 12, requestId: "gate-1")
        if case .success = blocked1 {
            Issue.record("Submit must be blocked before KYC and bank link")
        }

        // 2. KYC retry branch then verified branch
        let kycRetry = await state.submitDemoKyc(referenceCode: "ID-DEMO-RETRY")
        if case .success = kycRetry {
            Issue.record("Expected RETRY_REQUIRED on ID-DEMO-RETRY")
        }
        #expect(state.kycRecord.status == .retryRequired)
        #expect(!state.isEligibleToSubmit)

        let kycOk = await state.submitDemoKyc(referenceCode: "ID-DEMO-001")
        guard case .success(let kycRecord) = kycOk else {
            Issue.record("Expected KYC verification success")
            return
        }
        #expect(kycRecord.status == .verified)
        #expect(!state.isEligibleToSubmit) // Still unlinked

        // 3. Bank link requires consent and handles failure
        let noConsent = await state.linkDemoBankAccounts(consentAccepted: false)
        if case .success = noConsent {
            Issue.record("Consent should be required")
        }

        let failedLink = await state.linkDemoBankAccounts(consentAccepted: true, simulateFailure: true)
        if case .success = failedLink {
            Issue.record("Simulated link failure should fail")
        }
        #expect(state.bankLinkState.status == .disconnected)

        let linked = await state.linkDemoBankAccounts(consentAccepted: true, simulateFailure: false)
        guard case .success = linked else {
            Issue.record("Expected bank link success")
            return
        }
        #expect(state.isEligibleToSubmit)

        let fhsBeforePrimarySwitch = state.assessment?.fhs
        if let secondary = state.bankLinkState.accounts.last {
            await state.selectPrimaryBankAccount(id: secondary.id)
            #expect(state.bankLinkState.primaryAccount?.id == secondary.id)
            // Selecting primary account does NOT automatically add points
            #expect(state.assessment?.fhs == fhsBeforePrimarySwitch)
        }
    }

    @MainActor
    @Test
    func applicationLifecycleBankDeclineVsDisbursementReceiptAndBalance() async throws {
        let state = AppState(isPreview: true)
        let minhAnh = try #require(state.accounts.first { $0.userId == "borrower-minh-anh" })
        _ = await state.selectAccount(minhAnh)

        let pkg = PreviewFixtures.publicPackages[0]
        let lockedAccount = try #require(state.bankLinkState.primaryAccount)
        let initialBalance = lockedAccount.demoBalanceVnd

        // Submit App A -> test bank declined (Admin approval preserved, NO receipt, NO balance change)
        let resA = await state.submitApplication(package: pkg, amountVnd: 20_000_000, termMonths: 12, requestId: "life-a")
        guard case .success(let appA) = resA else {
            Issue.record("Expected App A submission")
            return
        }
        state.simulateApplicationLifecycle(id: appA.id, outcome: .waitingFinTrustAdmin)
        state.simulateApplicationLifecycle(id: appA.id, outcome: .pendingBankConfirmation)
        state.simulateApplicationLifecycle(id: appA.id, outcome: .bankDeclined)

        let declinedApp = try #require(state.allApplications.first { $0.id == appA.id })
        #expect(declinedApp.status == .finTrustApproved)
        #expect(declinedApp.disbursement?.status == .bankDeclined)
        #expect(declinedApp.disbursement?.receipt == nil)
        let balanceAfterDecline = state.bankLinkState.accounts.first { $0.id == lockedAccount.id }?.demoBalanceVnd
        #expect(balanceAfterDecline == initialBalance)

        // Submit App B -> test disbursed twice (idempotent single credit & receipt)
        let resB = await state.submitApplication(package: pkg, amountVnd: 30_000_000, termMonths: 12, requestId: "life-b")
        guard case .success(let appB) = resB else {
            Issue.record("Expected App B submission")
            return
        }
        state.simulateApplicationLifecycle(id: appB.id, outcome: .disbursed)
        state.simulateApplicationLifecycle(id: appB.id, outcome: .disbursed)

        let disbursedApp = try #require(state.allApplications.first { $0.id == appB.id })
        #expect(disbursedApp.disbursement?.status == .disbursed)
        let receipt = try #require(disbursedApp.disbursement?.receipt)
        #expect(receipt.amountVnd == 30_000_000)
        let balanceAfterDisburse = state.bankLinkState.accounts.first { $0.id == lockedAccount.id }?.demoBalanceVnd
        #expect(balanceAfterDisburse == initialBalance + 30_000_000)
    }

    @MainActor
    @Test
    func fullDemoContractOnboardingProfileConsentAndOutcomeSync() async throws {
        let pkg = PreviewFixtures.publicPackages[0]
        var isLinked = false
        let appDTO = BorrowerApplication(
            id: "app-live-mock-01",
            orgId: pkg.organization.id,
            organizationName: pkg.organization.name,
            packageId: pkg.id,
            packageName: pkg.name,
            borrowerUserId: "user-reg-01",
            borrowerLabel: "Phạm Gia Huy",
            requestedAmountVnd: 15_000_000,
            termMonths: 12,
            termsSnapshot: pkg.terms,
            status: .finTrustApproved,
            submittedAt: "2026-12-04T10:00:00.000Z",
            requestId: nil
        )
        let appData = try JSONEncoder().encode([appDTO])
        let appListJSON = "{\"ok\":true,\"data\":\(String(data: appData, encoding: .utf8)!)}"

        let api = makeMockedAPI { request in
            let path = request.url?.path ?? ""
            let method = request.httpMethod ?? "GET"
            let url = request.url!

            func ok(_ json: String, status: Int = 200) -> (HTTPURLResponse, Data) {
                (HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: nil)!, Data("{\"ok\":true,\"data\":\(json)}".utf8))
            }

            switch (method, true) {
            case ("POST", path.hasSuffix("/auth/register")):
                return ok(#"{"token":"tok-reg","session":{"userId":"user-reg-01","displayName":"Phạm Gia Huy","role":"BORROWER","orgId":null}}"#, status: 201)
            case ("GET", path.hasSuffix("/demo/accounts")):
                return ok(#"[{"userId":"user-reg-01","displayName":"Phạm Gia Huy","role":"BORROWER","orgId":null,"email":"giahuy@example.invalid","selectable":true}]"#)
            case ("GET", path.hasSuffix("/borrower/profile")):
                return ok(#"{"userId":"user-reg-01","fullName":"Phạm Gia Huy","phone":null,"version":1,"updatedAt":"2026-12-04T09:00:00.000Z"}"#)
            case ("PUT", path.hasSuffix("/borrower/profile")):
                return ok(#"{"userId":"user-reg-01","fullName":"Phạm Gia Huy","phone":"+84900000101","version":2,"updatedAt":"2026-12-04T09:05:00.000Z"}"#)
            case ("GET", path.hasSuffix("/borrower/identity")):
                return ok(#"{"status":"UNVERIFIED","reference":null,"verifiedAt":null}"#)
            case ("POST", path.hasSuffix("/borrower/identity/verify")):
                return ok(#"{"status":"VERIFIED","reference":"ID-DEMO-001","verifiedAt":"2026-12-04T09:06:00.000Z"}"#)
            case ("GET", path.hasSuffix("/borrower/bank-accounts")):
                return ok(#"[{"id":"bank-acc-1","institutionName":"Ngân hàng Demo","label":"Tài khoản thanh toán demo","last4":"0000","status":"ACTIVE","linked":\#(isLinked),"isPrimary":\#(isLinked)}]"#)
            case ("POST", path.hasSuffix("/borrower/bank-consents")):
                return ok(#"{"id":"consent-01","userId":"user-reg-01","purpose":"LOAN_APPLICATION_ASSESSMENT","scope":["ACCOUNT_BALANCE","TRANSACTION_HISTORY"],"version":"demo-v1","accepted":true,"acceptedAt":"2026-12-04T09:07:00.000Z","recordedAt":"2026-12-04T09:07:00.000Z"}"#, status: 201)
            case ("POST", path.hasSuffix("/borrower/bank-accounts/link")):
                isLinked = true
                return ok(#"{"accountId":"bank-acc-1","status":"LINKED","isPrimary":true,"consentId":"consent-01","linkedAt":"2026-12-04T09:07:01.000Z"}"#)
            case ("POST", path.hasSuffix("/borrower/bank-accounts/unlink")):
                isLinked = false
                return ok(#"{"accountId":"bank-acc-1","status":"UNLINKED","unlinkedAt":"2026-12-04T09:08:00.000Z"}"#)
            case ("GET", path.hasSuffix("/borrower/score")):
                return ok(#"{"fhs":null,"readinessStatus":"INCOMPLETE","recordedAt":"2026-12-04T09:07:01.000Z"}"#)
            case ("GET", path.hasSuffix("/borrower/applications")):
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(appListJSON.utf8))
            case ("GET", path.hasSuffix("/borrower/applications/app-live-mock-01/outcome")):
                return ok(#"{"applicationId":"app-live-mock-01","status":"FINTRUST_APPROVED","decision":{"id":"dec-1","applicationId":"app-live-mock-01","reportId":"rep-1","decision":"APPROVE","reason":"Đủ điều kiện demo","actorId":"user-admin","decidedAt":"2026-12-04T10:05:00.000Z"},"disbursement":{"id":"disb-1","applicationId":"app-live-mock-01","orgId":"org-hai-dang","status":"DISBURSED","recipientAccountId":"bank-acc-1","createdAt":"2026-12-04T10:05:00.000Z","adminDecisionId":"dec-1","decidedBy":"user-hd-owner","decidedAt":"2026-12-04T10:06:00.000Z"},"receipt":{"id":"rcpt-1","reference":"SIM-CREDIT-1111","applicationId":"app-live-mock-01","accountId":"bank-acc-1","amountVnd":15000000,"creditedAt":"2026-12-04T10:06:00.000Z","balanceAfterVnd":15000000},"balanceVnd":15000000}"#)
            case ("GET", path.hasSuffix("/notifications")):
                return ok(#"[{"id":"notice-1","userId":"user-reg-01","orgId":null,"message":"Khoản vay mô phỏng đã được giải ngân.","createdAt":"2026-12-04T10:06:00.000Z","kind":"DEMO_DISBURSED","targetId":"app-live-mock-01"}]"#)
            default:
                return ok("null")
            }
        }

        let state = AppState(isPreview: false, api: api)
        let reg = await state.registerDemoBorrower(displayName: "Phạm Gia Huy", email: "giahuy@example.invalid", password: "demo1234")
        guard case .success = reg else {
            Issue.record("Expected live mocked registration to succeed")
            return
        }

        let profileResult = await state.updateProfile(BorrowerProfile(
            fullName: "Phạm Gia Huy",
            email: "giahuy@example.invalid",
            phoneNumber: "+84900000101",
            occupationSummary: ""
        ))
        guard case .success(let savedProfile) = profileResult else {
            Issue.record("Expected profile update to succeed")
            return
        }
        #expect(savedProfile.version == 2)

        _ = await state.submitDemoKyc(referenceCode: "ID-DEMO-001")
        #expect(state.kycRecord.status == .verified)

        let linkRes = await state.linkDemoBankAccounts(consentAccepted: true)
        guard case .success(let linkState) = linkRes else {
            Issue.record("Expected consent+link to succeed")
            return
        }
        #expect(linkState.status == .linked)
        #expect(state.isEligibleToSubmit)

        await state.refreshApplications()
        let app = try #require(state.allApplications.first { $0.id == "app-live-mock-01" })
        #expect(app.disbursement?.status == .disbursed)
        #expect(app.disbursement?.receipt?.ledgerEntryId == "SIM-CREDIT-1111")
        #expect(state.bankLinkState.primaryAccount?.demoBalanceVnd == 15_000_000)
        #expect(state.bankLinkState.primaryAccount?.hasKnownBalance == true)
        #expect(state.notifications.count == 1)

        await state.disconnectDemoBank()
        #expect(state.bankLinkState.status == .unlinked)
    }
}

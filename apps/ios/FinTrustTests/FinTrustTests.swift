import Foundation
import Testing
@testable import FinTrust

private final class MockURLProtocol: URLProtocol, @unchecked Sendable {
    nonisolated(unsafe) static var handler: ((URLRequest) throws -> (HTTPURLResponse, Data))?

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        guard let handler = Self.handler else {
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

struct FinTrustTests {
    private func makeMockedAPI(
        handler: @escaping (URLRequest) throws -> (HTTPURLResponse, Data)
    ) -> DemoAPI {
        MockURLProtocol.handler = handler
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [MockURLProtocol.self]
        let session = URLSession(configuration: config)
        return DemoAPI(baseURL: URL(string: "http://127.0.0.1:4010/api/v1/")!, session: session)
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
        // 1. Scored response
        let scoredJSON = #"{"ok":true,"data":{"fhs":720,"mockInsight":"Ổn định","recordedAt":"2026-12-03T10:00:00Z"}}"#
        let scoredAPI = makeMockedAPI { request in
            #expect(request.url?.path.hasSuffix("/borrower/assessment") == true)
            #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer tok-1")
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (response, Data(scoredJSON.utf8))
        }
        let scoredState = AppState(isPreview: false, api: scoredAPI)
        scoredState.currentSession = DemoSession(userId: "user-borrower-1", displayName: "Minh Anh", role: "BORROWER", orgId: nil, token: "tok-1")
        await scoredState.refreshAssessment()
        #expect(scoredState.assessmentPhase == .loaded)
        #expect(scoredState.assessment?.fhs == 720)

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
}

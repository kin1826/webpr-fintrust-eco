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
        basePath: String = "/api/v2/",
        handler: @escaping (URLRequest) throws -> (HTTPURLResponse, Data)
    ) -> DemoAPI {
        let host = "mock-\(UUID().uuidString.lowercased()).local"
        MockURLProtocol.register(host: host, handler: handler)
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [MockURLProtocol.self]
        let session = URLSession(configuration: config)
        return DemoAPI(baseURL: URL(string: "http://\(host):4020\(basePath)")!, session: session)
    }

    private func readBodyJSON(_ request: URLRequest) -> [String: Any]? {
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
        guard let bodyData else { return nil }
        return try? JSONSerialization.jsonObject(with: bodyData) as? [String: Any]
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

    @Test
    func v02AuthValidatorEnforcesGmailAnd12CharPasswordRules() {
        let badDomain = V2AuthValidator.validateRegistration(
            displayName: "Nguyễn Minh Anh",
            email: "minhanh@example.invalid",
            password: "ValidPassword12"
        )
        #expect(badDomain["email"] != nil)

        let shortPass = V2AuthValidator.validateLogin(
            email: "minhanh@gmail.com",
            password: "short11char"
        )
        #expect(shortPass["password"] != nil)

        let shortName = V2AuthValidator.validateRegistration(
            displayName: "A",
            email: "minhanh@gmail.com",
            password: "ValidPassword12"
        )
        #expect(shortName["displayName"] != nil)

        let ok = V2AuthValidator.validateRegistration(
            displayName: "Nguyễn Minh Anh",
            email: "  MinhAnh.Demo+01@gmail.com ",
            password: "ValidPassword12"
        )
        #expect(ok.isEmpty)
    }

    @Test
    func keychainSessionStoreSavesRestoresAndDeletesTokenOnly() throws {
        let service = "vn.fintrust.demo.ios.tests.\(UUID().uuidString.lowercased())"
        let store = KeychainSessionStore(service: service, account: "testBorrowerSession")
        try store.clear()
        #expect(store.load() == nil)

        let credential = StoredAuthSession(
            token: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.sample",
            expiresAt: "2026-12-05T09:00:00Z",
            userId: "user-new-borrower",
            email: "fintrust.demo.minhanh@gmail.com"
        )
        try store.save(credential)

        let restored = try #require(store.load())
        #expect(restored == credential)

        let encoded = try JSONEncoder().encode(restored)
        let jsonString = try #require(String(data: encoded, encoding: .utf8))
        #expect(!jsonString.contains("password"))

        try store.clear()
        #expect(store.load() == nil)
    }

    @MainActor
    @Test
    func v02RegisterBorrowerLoginSessionAndLogoutContract() async throws {
        let sharedStore = InMemorySessionStore()
        var recordedPaths: [String] = []
        var sawLogoutBearer = false

        let api = makeMockedAPI { request in
            let url = request.url!
            let path = url.path
            let method = request.httpMethod ?? "GET"
            recordedPaths.append("\(method) \(path)")

            func respond(_ json: String, status: Int = 200) -> (HTTPURLResponse, Data) {
                (HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
            }

            if method == "POST", path == "/api/v2/auth/register" {
                let body = readBodyJSON(request)
                #expect(body?["kind"] as? String == "BORROWER")
                #expect(body?["displayName"] as? String == "Borrower tổng hợp")
                #expect(body?["email"] == nil) // must be nested in credentials
                let creds = body?["credentials"] as? [String: Any]
                #expect(creds?["email"] as? String == "borrower.v02@gmail.com")
                #expect(creds?["password"] as? String == "MatKhauFinTrust123")
                return respond(#"{"ok":true,"data":{"userId":"user-new-borrower","kind":"BORROWER","role":"BORROWER","organization":null}}"#, status: 201)
            }

            if method == "POST", path == "/api/v2/auth/login" {
                let body = readBodyJSON(request)
                #expect(body?["email"] as? String == "borrower.v02@gmail.com")
                #expect(body?["password"] as? String == "MatKhauFinTrust123")
                #expect(body?["client"] == nil)
                return respond(#"{"ok":true,"data":{"token":"v2-tok-001","expiresAt":"2026-12-05T09:00:00Z","session":{"userId":"user-new-borrower","displayName":"Borrower tổng hợp","role":"BORROWER","organizationId":null,"emailVerified":false}}}"#, status: 200)
            }

            if method == "GET", path == "/api/v2/auth/session" {
                #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer v2-tok-001")
                return respond(#"{"ok":true,"data":{"userId":"user-new-borrower","displayName":"Borrower tổng hợp","role":"BORROWER","organizationId":null,"emailVerified":false}}"#, status: 200)
            }

            if method == "POST", path == "/api/v2/auth/logout" {
                if request.value(forHTTPHeaderField: "Authorization") == "Bearer v2-tok-001" {
                    sawLogoutBearer = true
                }
                return respond(#"{"ok":true,"data":null}"#, status: 200)
            }

            return respond(#"{"ok":false,"error":{"code":"NOT_FOUND","message":"Not found"}}"#, status: 404)
        }

        let state1 = AppState(isPreview: false, api: api, tokenStore: sharedStore)
        let reg = await state1.registerDemoBorrower(
            displayName: "Borrower tổng hợp",
            email: "borrower.v02@gmail.com",
            password: "MatKhauFinTrust123"
        )
        guard case .success(let session1) = reg else {
            Issue.record("Expected 2-step v0.2 registration + login to succeed")
            return
        }
        #expect(session1.userId == "user-new-borrower")
        #expect(session1.token == "v2-tok-001")
        #expect(session1.emailVerified == false)
        #expect(sharedStore.load()?.token == "v2-tok-001")

        // Restore session on fresh AppState launch using Keychain/TokenStore + GET /auth/session
        let state2 = AppState(isPreview: false, api: api, tokenStore: sharedStore)
        await state2.restoreSessionIfNeeded()
        #expect(state2.currentSession?.userId == "user-new-borrower")
        #expect(state2.currentSession?.email == "borrower.v02@gmail.com")
        #expect(state2.sessionRestorePhase == .loaded)

        // Logout calls POST /api/v2/auth/logout and wipes Keychain + caches
        await state2.signOut()
        #expect(sawLogoutBearer == true)
        #expect(state2.currentSession == nil)
        #expect(sharedStore.load() == nil)
        #expect(recordedPaths == [
            "POST /api/v2/auth/register",
            "POST /api/v2/auth/login",
            "GET /api/v2/auth/session",
            "POST /api/v2/auth/logout"
        ])
    }

    @MainActor
    @Test
    func v02AuthRejectsNonBorrowerClears401AndWipesCachesOnSwitchUser() async throws {
        let store = InMemorySessionStore()
        var loggedOutTokens: [String] = []

        let api = makeMockedAPI { request in
            let url = request.url!
            let path = url.path
            let method = request.httpMethod ?? "GET"

            if method == "POST", path == "/api/v2/auth/login" {
                let body = readBodyJSON(request)
                let email = body?["email"] as? String ?? ""
                if email == "owner@gmail.com" {
                    return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!,
                            Data(#"{"ok":true,"data":{"token":"lender-tok","expiresAt":"2026-12-05T09:00:00Z","session":{"userId":"owner-1","displayName":"Owner tổng hợp","role":"LENDER_OWNER","organizationId":"org-1","emailVerified":false}}}"#.utf8))
                }
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!,
                        Data(#"{"ok":true,"data":{"token":"borrower-tok-a","expiresAt":"2026-12-05T09:00:00Z","session":{"userId":"borrower-a","displayName":"Borrower A","role":"BORROWER","organizationId":null,"emailVerified":false}}}"#.utf8))
            }

            if method == "POST", path == "/api/v2/auth/logout" {
                if let auth = request.value(forHTTPHeaderField: "Authorization") {
                    loggedOutTokens.append(auth)
                }
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(#"{"ok":true,"data":null}"#.utf8))
            }

            if method == "GET", path == "/api/v2/auth/session" {
                return (HTTPURLResponse(url: url, statusCode: 401, httpVersion: nil, headerFields: nil)!,
                        Data(#"{"ok":false,"error":{"code":"UNAUTHENTICATED","message":"Phiên đã bị thu hồi."}}"#.utf8))
            }

            return (HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: nil)!, Data())
        }

        // A. Non-borrower login rejected and immediately revoked upstream, never saved in store
        let state = AppState(isPreview: false, api: api, tokenStore: store)
        let lenderAttempt = await state.signInWithDemoEmail(email: "owner@gmail.com", password: "ValidPassword12")
        if case .success = lenderAttempt {
            Issue.record("Non-borrower role must be rejected on iOS")
        }
        #expect(state.currentSession == nil)
        #expect(store.load() == nil)
        #expect(loggedOutTokens == ["Bearer lender-tok"])

        // B. Login as Borrower A, populate user data, then switch borrower -> revokes token, clears cache, ONLY prefills email
        let borrowerLogin = await state.signInWithDemoEmail(email: "borrower.a@gmail.com", password: "ValidPassword12")
        guard case .success = borrowerLogin else {
            Issue.record("Expected borrower A login to succeed")
            return
        }
        state.allApplications = PreviewFixtures.applications
        state.assessment = PreviewFixtures.assessmentsByUserId["user-borrower-1"]
        #expect(store.load()?.token == "borrower-tok-a")

        await state.beginSwitchBorrower(prefillEmail: "fintrust.demo.khanhlinh@gmail.com")
        #expect(loggedOutTokens.contains("Bearer borrower-tok-a"))
        #expect(store.load() == nil)
        #expect(state.currentSession == nil)
        #expect(state.allApplications.isEmpty)
        #expect(state.assessment == nil)
        #expect(state.profile.fullName.isEmpty)
        #expect(state.pendingAuthPrefillEmail == "fintrust.demo.khanhlinh@gmail.com")
        #expect(state.showAuthSheet == true)

        // C. Expired 401 token during session restore wipes stored Keychain token and private caches
        try store.save(StoredAuthSession(token: "revoked-tok", expiresAt: "2026-12-05T09:00:00Z", userId: "borrower-a", email: "borrower.a@gmail.com"))
        state.allApplications = PreviewFixtures.applications
        await state.verifyStoredSession()
        #expect(store.load() == nil)
        #expect(state.currentSession == nil)
        #expect(state.allApplications.isEmpty)
        #expect(state.authNoticeMessage != nil)
    }

    @MainActor
    @Test
    func v02ErrorEnvelopeDecodesAllContractErrorCodes() async throws {
        let codes: [(Int, String, FinTrustErrorCode)] = [
            (409, "CONFLICT", .conflict),
            (422, "VALIDATION", .validation),
            (429, "RATE_LIMITED", .rateLimited),
            (503, "TEMPORARILY_UNAVAILABLE", .temporarilyUnavailable),
            (409, "IDEMPOTENCY_CONFLICT", .idempotencyConflict),
            (409, "TERMS_STALE", .termsStale),
            (412, "PRECONDITION_FAILED", .preconditionFailed)
        ]

        for (status, rawCode, expected) in codes {
            let api = makeMockedAPI { request in
                let payload = #"{"ok":false,"error":{"code":"\#(rawCode)","message":"Lỗi \#(rawCode)"}}"#
                return (HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!, Data(payload.utf8))
            }
            let result: Result<V2AuthLoginDTO, FinTrustAppError> = await api.request("auth/login", method: "POST", body: [:])
            guard case .failure(let error) = result else {
                Issue.record("Expected failure for \(rawCode)")
                return
            }
            #expect(error.code == expected)
        }
    }

    @MainActor
    @Test
    func previewSignInSwitchAndFilterPackages() async throws {
        let state = AppState(isPreview: true)
        #expect(state.currentSession == nil)
        #expect(!state.sampleTiles.isEmpty)

        let tile1 = try #require(state.sampleTiles.first { $0.id == "user-borrower-1" })
        let login1 = await state.signInWithDemoEmail(email: tile1.email, password: "FinTrustDemo1234")
        guard case .success(let session1) = login1 else {
            Issue.record("Expected preview sample sign-in to succeed")
            return
        }
        #expect(session1.userId == "user-borrower-1")
        #expect(state.assessment?.fhs == 82)
        #expect(state.storedCredentialMetadata != nil)

        state.searchText = "hai dang"
        #expect(state.filteredPackages.allSatisfy { $0.organization.id == PreviewFixtures.haiDangOrg.id })
        #expect(!state.filteredPackages.isEmpty)

        // Switching user clears session + stored token before opening next Gmail prefill
        let tileMissing = try #require(state.sampleTiles.first { $0.id == "user-borrower-missing" })
        await state.beginSwitchBorrower(prefillEmail: tileMissing.email)
        #expect(state.currentSession == nil)
        #expect(state.storedCredentialMetadata == nil)
        #expect(state.pendingAuthPrefillEmail == tileMissing.email)
    }

    @MainActor
    @Test
    func submitApplicationIdempotentAndErrorHandling() async throws {
        let state = AppState(isPreview: true)
        let tile1 = try #require(state.sampleTiles.first { $0.id == "user-borrower-1" })
        _ = await state.signInWithDemoEmail(email: tile1.email, password: "FinTrustDemo1234")

        let pkg = PreviewFixtures.publicPackages[0]
        let initialCount = state.currentBorrowerApplications.count
        let requestId = "test-req-id-001"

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

        let tile1 = try #require(state.sampleTiles.first { $0.id == "user-borrower-1" })
        _ = await state.signInWithDemoEmail(email: tile1.email, password: "FinTrustDemo1234")
        await state.refreshAssessment()
        #expect(state.assessmentPhase == .loaded)
        #expect(state.assessment?.fhs == 82)
        #expect(FhsTier(score: 82) == .good)

        let missingTile = try #require(state.sampleTiles.first { $0.id == "user-borrower-missing" })
        _ = await state.signInWithDemoEmail(email: missingTile.email, password: "FinTrustDemo1234")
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
        let scoredJSON = #"{"ok":true,"data":{"fhs":82,"readinessStatus":"READY","recordedAt":"2026-12-04T09:00:00Z"}}"#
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
        #expect(scoredState.assessment?.fhs == 82)
        #expect(scoredState.assessment?.readinessStatus == .ready)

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

        let unauthJSON = #"{"ok":false,"error":{"code":"UNAUTHENTICATED","message":"Phiên hết hạn"}}"#
        let unauthAPI = makeMockedAPI { request in
            let response = HTTPURLResponse(url: request.url!, statusCode: 401, httpVersion: nil, headerFields: nil)!
            return (response, Data(unauthJSON.utf8))
        }
        let unauthState = AppState(isPreview: false, api: unauthAPI, tokenStore: InMemorySessionStore())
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
                if let obj = readBodyJSON(request), let reqId = obj["requestId"] as? String {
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

        let regResult = await state.registerDemoBorrower(
            displayName: "Phạm Gia Huy",
            email: "giahuy@gmail.com",
            password: "FinTrustPass1234"
        )
        guard case .success = regResult else {
            Issue.record("Expected registration success")
            return
        }
        #expect(!state.isEligibleToSubmit)
        #expect(state.kycRecord.status == .unverified)
        #expect(state.bankLinkState.status == .unlinked)

        let blocked1 = await state.submitApplication(package: pkg, amountVnd: 20_000_000, termMonths: 12, requestId: "gate-1")
        if case .success = blocked1 {
            Issue.record("Submit must be blocked before KYC and bank link")
        }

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
        #expect(!state.isEligibleToSubmit)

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
            #expect(state.assessment?.fhs == fhsBeforePrimarySwitch)
        }
    }

    @MainActor
    @Test
    func applicationLifecycleBankDeclineVsDisbursementReceiptAndBalance() async throws {
        let state = AppState(isPreview: true)
        let tile1 = try #require(state.sampleTiles.first { $0.id == "user-borrower-1" })
        _ = await state.signInWithDemoEmail(email: tile1.email, password: "FinTrustDemo1234")

        let pkg = PreviewFixtures.publicPackages[0]
        let lockedAccount = try #require(state.bankLinkState.primaryAccount)
        let initialBalance = lockedAccount.demoBalanceVnd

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
                return ok(#"{"userId":"user-reg-01","kind":"BORROWER","role":"BORROWER","organization":null}"#, status: 201)
            case ("POST", path.hasSuffix("/auth/login")):
                return ok(#"{"token":"tok-reg","expiresAt":"2026-12-05T09:00:00Z","session":{"userId":"user-reg-01","displayName":"Phạm Gia Huy","role":"BORROWER","organizationId":null,"emailVerified":false}}"#, status: 200)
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

        let state = AppState(isPreview: false, api: api, tokenStore: InMemorySessionStore())
        let reg = await state.registerDemoBorrower(displayName: "Phạm Gia Huy", email: "giahuy@gmail.com", password: "FinTrustPass1234")
        guard case .success = reg else {
            Issue.record("Expected v0.2 register + login to succeed")
            return
        }

        let profileResult = await state.updateProfile(BorrowerProfile(
            fullName: "Phạm Gia Huy",
            email: "giahuy@gmail.com",
            phoneNumber: "+84900000101",
            occupationSummary: ""
        ))
        guard case .success(let savedProfile) = profileResult else {
            Issue.record("Expected profile update to succeed")
            return
        }
        #expect(savedProfile.version == 2)

        await state.hydrateBorrowerSessionData(emailHint: "giahuy@gmail.com")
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

    @Test
    func v02AuthValidatorChecksConfirmPasswordMismatchAndMatch() {
        let mismatch = V2AuthValidator.validateRegistration(
            displayName: "Nguyễn Minh Anh",
            email: "minhanh@gmail.com",
            password: "ValidPassword12",
            confirmPassword: "DifferentPass12"
        )
        #expect(mismatch["confirmPassword"] != nil)

        let matched = V2AuthValidator.validateRegistration(
            displayName: "Nguyễn Minh Anh",
            email: "minhanh@gmail.com",
            password: "ValidPassword12",
            confirmPassword: "ValidPassword12"
        )
        #expect(matched.isEmpty)
    }

    @MainActor
    @Test
    func debugLocalDemoConfigLoadsEnvJSONAndNeverFallsBackToStaleFixtureWhenMissing() {
        let disabledStatus = LocalDemoBorrowerConfig.load(
            isPreview: false,
            environment: ["FINTRUST_DISABLE_DEBUG_DEMO_CONFIG": "1"]
        )
        if case .missing(let message) = disabledStatus {
            #expect(message.contains("nhập tay"))
        } else {
            Issue.record("Expected .missing when Debug demo config is disabled")
        }

        let missingState = AppState(isPreview: false, demoConfigStatus: disabledStatus)
        #expect(missingState.sampleTiles.isEmpty)

        let validJSON = """
        [
          {
            "id": "user-borrower-1",
            "displayName": "Minh Anh Local",
            "email": "local.b1@gmail.com",
            "password": "LocalProvisionedPass123!",
            "personaNote": "Synthetic local borrower 1"
          }
        ]
        """
        let loadedStatus = LocalDemoBorrowerConfig.load(
            isPreview: false,
            environment: ["FINTRUST_DEBUG_DEMO_BORROWERS_JSON": validJSON]
        )
        guard case .loaded(let tiles) = loadedStatus else {
            Issue.record("Expected .loaded from FINTRUST_DEBUG_DEMO_BORROWERS_JSON")
            return
        }
        #expect(tiles.count == 1)
        #expect(tiles[0].email == "local.b1@gmail.com")
        #expect(tiles[0].password == "LocalProvisionedPass123!")
    }

    @MainActor
    @Test
    func switchBorrowerWithPrefillPasswordClearsSessionAndWipesPrefillAfterSignIn() async throws {
        let store = InMemorySessionStore()
        var loggedOutTokens: [String] = []

        let api = makeMockedAPI { request in
            let url = request.url!
            let path = url.path
            let method = request.httpMethod ?? "GET"

            if method == "POST", path == "/api/v2/auth/login" {
                let body = readBodyJSON(request)
                let email = body?["email"] as? String ?? ""
                if email == "b2.local@gmail.com" {
                    return (
                        HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!,
                        Data(#"{"ok":true,"data":{"token":"tok-b2","expiresAt":"2026-12-05T18:00:00Z","session":{"userId":"user-borrower-2","displayName":"Khánh Linh Demo","role":"BORROWER","organizationId":null,"emailVerified":false}}}"#.utf8)
                    )
                }
                return (
                    HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!,
                    Data(#"{"ok":true,"data":{"token":"tok-b1","expiresAt":"2026-12-05T18:00:00Z","session":{"userId":"user-borrower-1","displayName":"Minh Anh Demo","role":"BORROWER","organizationId":null,"emailVerified":false}}}"#.utf8)
                )
            }

            if method == "POST", path == "/api/v2/auth/logout" {
                if let auth = request.value(forHTTPHeaderField: "Authorization") {
                    loggedOutTokens.append(auth)
                }
                return (
                    HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!,
                    Data(#"{"ok":true,"data":null}"#.utf8)
                )
            }

            return (HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: nil)!, Data())
        }

        let state = AppState(isPreview: false, api: api, tokenStore: store)
        let first = await state.signInWithDemoEmail(email: "b1.local@gmail.com", password: "LocalPassBorrower1!")
        guard case .success(let s1) = first else {
            Issue.record("Expected Borrower 1 login to succeed")
            return
        }
        #expect(s1.userId == "user-borrower-1")
        #expect(store.load()?.token == "tok-b1")

        await state.beginSwitchBorrower(prefillEmail: "b2.local@gmail.com", prefillPassword: "LocalPassBorrower2!")
        #expect(loggedOutTokens == ["Bearer tok-b1"])
        #expect(state.currentSession == nil)
        #expect(store.load() == nil)
        #expect(state.pendingAuthPrefillEmail == "b2.local@gmail.com")
        #expect(state.pendingAuthPrefillPassword == "LocalPassBorrower2!")
        #expect(state.showAuthSheet == true)

        let second = await state.signInWithDemoEmail(
            email: state.pendingAuthPrefillEmail,
            password: state.pendingAuthPrefillPassword
        )
        guard case .success(let s2) = second else {
            Issue.record("Expected Borrower 2 login to succeed")
            return
        }
        #expect(s2.userId == "user-borrower-2")
        #expect(store.load()?.token == "tok-b2")
        #expect(state.pendingAuthPrefillEmail.isEmpty)
        #expect(state.pendingAuthPrefillPassword.isEmpty)
    }

    @Test
    func loanEstimatorEqualPrincipalFormulaMatchesContract() throws {
        let estimate = try #require(
            LoanEstimator.estimate(
                amountVnd: 12_000_000,
                termMonths: 12,
                annualInterestPct: 12.0,
                repaymentMethod: .equalPrincipal
            )
        )
        // Monthly principal = 1,000,000; month 1 interest = 12,000,000 * 1% = 120,000 -> 1,120,000
        #expect(estimate.monthlyVnd == 1_120_000)
        // Total interest = 12,000,000 * 0.01 * (12 + 1) / 2 = 780,000
        #expect(estimate.totalInterestVnd == 780_000)
        #expect(estimate.totalPaidVnd == 12_780_000)

        let zeroRate = try #require(
            LoanEstimator.estimate(
                amountVnd: 12_000_000,
                termMonths: 12,
                annualInterestPct: 0,
                repaymentMethod: .equalPrincipal
            )
        )
        #expect(zeroRate.monthlyVnd == 1_000_000)
        #expect(zeroRate.totalInterestVnd == 0)
        #expect(zeroRate.totalPaidVnd == 12_000_000)
    }

    @MainActor
    @Test
    func v02PublicCatalogDecodesFlatOpenAPISchemaFiltersDraftsAndFetchesDetail() async throws {
        let listJSON = """
        {
          "ok": true,
          "data": [
            {
              "id": "pkg-v2-published-01",
              "organizationId": "org-hai-dang",
              "organizationName": "Hải Đăng Demo",
              "packageVersionId": "pkg-ver-v2-001",
              "versionNumber": 2,
              "name": "Gói Tiêu Dùng V2",
              "minAmountVnd": 10000000,
              "maxAmountVnd": 100000000,
              "minTermMonths": 6,
              "maxTermMonths": 24,
              "annualInterestPct": 11.5,
              "repaymentMethod": "AMORTIZED_FIXED"
            },
            {
              "id": "pkg-v2-equal-02",
              "organizationId": "org-moc-anh",
              "organizationName": "Mộc Ánh Demo",
              "packageVersionId": "pkg-ver-v2-002",
              "name": "Gói Gốc Đều V2",
              "minAmountVnd": 20000000,
              "maxAmountVnd": 250000000,
              "minTermMonths": 12,
              "maxTermMonths": 36,
              "annualInterestPct": 13.25,
              "repaymentMethod": "EQUAL_PRINCIPAL"
            },
            {
              "id": "pkg-v2-draft-hidden",
              "organizationId": "org-hai-dang",
              "packageVersionId": "pkg-ver-draft-003",
              "status": "DRAFT",
              "name": "Gói Nháp Không Công Bố",
              "minAmountVnd": 5000000,
              "maxAmountVnd": 50000000,
              "minTermMonths": 3,
              "maxTermMonths": 12,
              "annualInterestPct": 9.0,
              "repaymentMethod": "AMORTIZED_FIXED"
            }
          ]
        }
        """

        let detailJSON = """
        {
          "ok": true,
          "data": {
            "id": "pkg-v2-published-01",
            "organizationId": "org-hai-dang",
            "organizationName": "Hải Đăng Demo",
            "packageVersionId": "pkg-ver-v2-001",
            "versionNumber": 2,
            "name": "Gói Tiêu Dùng V2",
            "minAmountVnd": 10000000,
            "maxAmountVnd": 100000000,
            "minTermMonths": 6,
            "maxTermMonths": 24,
            "annualInterestPct": 11.5,
            "repaymentMethod": "AMORTIZED_FIXED"
          }
        }
        """

        let api = makeMockedAPI { request in
            let url = request.url!
            let path = url.path
            if path == "/api/v2/public/packages" {
                // Public catalog must work for Guest without Authorization header
                #expect(request.value(forHTTPHeaderField: "Authorization") == nil)
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(listJSON.utf8))
            }
            if path == "/api/v2/public/packages/pkg-v2-published-01" {
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(detailJSON.utf8))
            }
            if path == "/api/v2/public/packages/pkg-v2-draft-hidden" {
                return (
                    HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: nil)!,
                    Data(#"{"ok":false,"error":{"code":"NOT_FOUND","message":"Không tìm thấy gói vay công khai."}}"#.utf8)
                )
            }
            return (HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: nil)!, Data())
        }

        let state = AppState(isPreview: false, api: api, tokenStore: InMemorySessionStore())
        #expect(state.currentSession == nil) // Guest

        await state.refreshPackages()
        #expect(state.packagesPhase == .loaded)
        #expect(state.packages.count == 2)
        #expect(!state.packages.contains { $0.id == "pkg-v2-draft-hidden" })

        let p1 = try #require(state.packages.first { $0.id == "pkg-v2-published-01" })
        #expect(p1.packageVersionId == "pkg-ver-v2-001")
        #expect(p1.versionNumber == 2)
        #expect(p1.terms.annualInterestPct == 11.5)
        #expect(p1.terms.annualRateBps == 1150)
        #expect(p1.terms.repaymentMethod == .amortizedFixed)

        // Filter by repayment method EQUAL_PRINCIPAL
        state.selectedRepaymentMethod = .equalPrincipal
        #expect(state.filteredPackages.map(\.id) == ["pkg-v2-equal-02"])

        // Search by packageVersionId
        state.resetFilters()
        state.searchText = "pkg-ver-v2-001"
        #expect(state.filteredPackages.map(\.id) == ["pkg-v2-published-01"])

        // Fetch detail by ID (published) vs draft (404)
        let detailRes = await state.fetchPublicPackageDetail(id: "pkg-v2-published-01")
        guard case .success(let detailed) = detailRes else {
            Issue.record("Expected published package detail to succeed")
            return
        }
        #expect(detailed.packageVersionId == "pkg-ver-v2-001")

        let draftRes = await state.fetchPublicPackageDetail(id: "pkg-v2-draft-hidden")
        if case .success = draftRes {
            Issue.record("Draft package detail must fail with NOT_FOUND")
        }

        // Select package stops cleanly at selection
        state.selectPackage(detailed)
        #expect(state.selectedPackage?.id == "pkg-v2-published-01")
        #expect(state.selectedPackage?.packageVersionId == "pkg-ver-v2-001")
    }
}

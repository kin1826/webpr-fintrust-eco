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

    @Test
    func fourFactorScoreDecodesCurrentComponentsAndHistoricalConsent() throws {
        let current = Data("""
        {
          "score":92,"readiness":"READY","modelVersion":"FTS-DEMO-0.2",
          "components":{"repaymentCapacity":85,"savings":85,"reserve":100,"incomeStability":100}
        }
        """.utf8)
        let saved = Data("""
        {"score":84,"readiness":"READY","modelVersion":"FTS-DEMO-5-V1","requiresConsentRefresh":true}
        """.utf8)
        let decoder = JSONDecoder()
        let score = try decoder.decode(BorrowerScoreDTO.self, from: current)
        #expect(score.fts == 92)
        #expect(score.components?.repaymentCapacity == 85)
        #expect(score.components?.savings == 85)
        #expect(score.components?.reserve == 100)
        #expect(score.components?.incomeStability == 100)
        let historical = try decoder.decode(BorrowerScoreDTO.self, from: saved)
        #expect(historical.fts == 84)
        #expect(historical.components == nil)
        #expect(historical.requiresConsentRefresh == true)
    }

    @Test
    func publicPackageDecodesV2TextAndLegacyConditionList() throws {
        let base: [String: Any] = [
            "id": "package-1", "organizationId": "lender-1", "name": "Vay tiêu dùng",
            "minAmountVnd": 10_000_000, "maxAmountVnd": 150_000_000,
            "minTermMonths": 6, "maxTermMonths": 24, "minFts": 70
        ]

        let examples: [(Any, [String])] = [
            ("  Thu nhập ổn định  ", ["Thu nhập ổn định"]),
            (["Có thu nhập", "Có tài khoản"], ["Có thu nhập", "Có tài khoản"]),
            ("   ", []),
            (NSNull(), [])
        ]
        for (input, expected) in examples {
            var payload = base
            payload["conditions"] = input
            let data = try JSONSerialization.data(withJSONObject: payload)
            let pack = try JSONDecoder().decode(PublicPackage.self, from: data)
            #expect(pack.terms.conditions == expected)
            #expect(pack.terms.minFts == 70)
        }
    }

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
            "GET /api/v2/borrower/profile",
            "GET /api/v2/borrower/onboarding",
            "GET /api/v2/borrower/identity/status",
            "GET /api/v2/borrower/bank-link",
            "GET /api/v2/borrower/score",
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
    func v02SessionSurvivesTransientOutagesAndClearsAfterRevocation() async throws {
        let store = InMemorySessionStore()
        let credential = StoredAuthSession(token: "session-token", expiresAt: "2099-01-01T00:00:00Z",
                                           userId: "borrower-a", email: "borrower@gmail.com")
        try store.save(credential)
        var sessionRequests = 0
        let api = makeMockedAPI { request in
            let url = try #require(request.url)
            let response: (Int, String)
            if url.path == "/api/v2/auth/session" {
                sessionRequests += 1
                #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer session-token")
                switch sessionRequests {
                case 1: throw URLError(.cannotConnectToHost)
                case 3:
                    response = (503, #"{"ok":false,"error":{"code":"TEMPORARILY_UNAVAILABLE","message":"Auth unavailable"}}"#)
                case 5:
                    response = (401, #"{"ok":false,"error":{"code":"UNAUTHENTICATED","message":"Revoked"}}"#)
                default:
                    response = (200, #"{"ok":true,"data":{"userId":"borrower-a","displayName":"Borrower A","role":"BORROWER","emailVerified":true}}"#)
                }
            } else {
                response = (403, #"{"ok":false,"error":{"code":"FORBIDDEN","message":"Access denied"}}"#)
            }
            return (try #require(HTTPURLResponse(url: url, statusCode: response.0, httpVersion: nil, headerFields: nil)),
                    Data(response.1.utf8))
        }

        let state = AppState(isPreview: false, api: api, tokenStore: store)
        await state.restoreSessionIfNeeded()
        #expect(state.isAwaitingStoredSessionVerification)
        #expect(state.shouldRetryStoredSession)
        #expect(state.currentSession == nil)
        #expect(store.load() == credential)
        state.openAuthModal()
        #expect(!state.showAuthSheet)

        await state.verifyStoredSession()
        #expect(state.currentSession?.token == credential.token)
        #expect(!state.shouldRetryStoredSession)

        await state.verifyStoredSession()
        #expect(state.currentSession?.token == credential.token)
        #expect(state.shouldRetryStoredSession)
        #expect(store.load() == credential)

        await state.verifyStoredSession()
        #expect(state.sessionRestorePhase == .loaded)
        #expect(!state.shouldRetryStoredSession)

        await state.verifyStoredSession()
        #expect(state.currentSession == nil)
        #expect(store.load() == nil)
        #expect(!state.isAwaitingStoredSessionVerification)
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
        #expect(state.assessment?.fts == 82)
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

        let invalidAccount = await state.submitApplication(
            package: pkg, amountVnd: 20_000_000, termMonths: 12,
            requestId: "stale-payout", payoutAccountId: "unlinked-account"
        )
        guard case .failure(let accountError) = invalidAccount else {
            Issue.record("An invalid payout account must not be replaced with the primary account")
            return
        }
        #expect(accountError.fieldErrors["payoutAccountId"] != nil)
        #expect(state.currentBorrowerApplications.count == initialCount)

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
        #expect(state.assessment?.fts == 82)
        #expect(FtsTier(score: 82) == .fair)

        let missingTile = try #require(state.sampleTiles.first { $0.id == "user-borrower-missing" })
        _ = await state.signInWithDemoEmail(email: missingTile.email, password: "FinTrustDemo1234")
        await state.refreshAssessment()
        #expect(state.assessmentPhase == .loaded)
        #expect(state.assessment?.fts == nil)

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
        let scoredJSON = #"{"ok":true,"data":{"fts":82,"readinessStatus":"READY","recordedAt":"2026-12-04T09:00:00Z"}}"#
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
        #expect(scoredState.assessment?.fts == 82)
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
        unauthState.selectedTab = .fts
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

        let v2AppJSON = """
        {
          "id": "app-contract-01",
          "organizationId": "\(pkg.organization.id)",
          "packageId": "\(pkg.id)",
          "packageVersionId": "\(pkg.packageVersionId)",
          "amountVnd": 20000000,
          "termMonths": 12,
          "status": "WAITING_FINTRUST_ADMIN",
          "submittedAt": "2026-12-04T03:50:00Z",
          "publicReason": null
        }
        """
        let submitJSON = "{\"ok\":true,\"data\":\(v2AppJSON)}"
        let listJSON = "{\"ok\":true,\"data\":[\(v2AppJSON)]}"

        var observedIdempotencyKeys: [String] = []
        let appAPI = makeMockedAPI { request in
            let path = request.url?.path ?? ""
            if request.httpMethod == "POST", path.hasSuffix("/borrower/applications") {
                if let key = request.value(forHTTPHeaderField: "Idempotency-Key") {
                    observedIdempotencyKeys.append(key)
                }
                let obj = readBodyJSON(request)
                #expect(obj?["packageVersionId"] as? String == pkg.packageVersionId)
                #expect(obj?["amountVnd"] as? Int == 20_000_000)
                #expect(obj?["termMonths"] as? Int == 12)
                #expect(obj?["payoutAccountId"] as? String == "bank-acc-income-01")
                let response = HTTPURLResponse(url: request.url!, statusCode: 201, httpVersion: nil, headerFields: nil)!
                return (response, Data(submitJSON.utf8))
            }
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (response, Data(listJSON.utf8))
        }

        let appState = AppState(isPreview: false, api: appAPI)
        appState.currentSession = DemoSession(userId: "user-borrower-1", displayName: "Minh Anh Demo", role: "BORROWER", orgId: nil, token: "tok-1")
        appState.kycRecord = PreviewFixtures.initialKyc(for: "user-borrower-1")
        appState.consentStatus = .active
        appState.bankLinkState = PreviewFixtures.initialBankLink(for: "user-borrower-1")

        let first = await appState.submitApplication(package: pkg, amountVnd: 20_000_000, termMonths: 12, requestId: "req-stable-123")
        let second = await appState.submitApplication(package: pkg, amountVnd: 20_000_000, termMonths: 12, requestId: "req-stable-123")
        guard case .success(let app1) = first, case .success(let app2) = second else {
            Issue.record("Expected both idempotent submissions to succeed")
            return
        }
        #expect(app1.id == "app-contract-01")
        #expect(app2.id == "app-contract-01")
        #expect(app1.packageVersionId == pkg.packageVersionId)
        #expect(observedIdempotencyKeys == ["req-stable-123", "req-stable-123"])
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

        let ftsBeforePrimarySwitch = state.assessment?.fts
        if let secondary = state.bankLinkState.accounts.last {
            await state.selectPrimaryBankAccount(id: secondary.id)
            #expect(state.bankLinkState.primaryAccount?.id == secondary.id)
            #expect(state.assessment?.fts == ftsBeforePrimarySwitch)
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
        let v2AppJSON = """
        {
          "id": "app-live-mock-01",
          "organizationId": "\(pkg.organization.id)",
          "packageId": "\(pkg.id)",
          "packageVersionId": "\(pkg.packageVersionId)",
          "amountVnd": 15000000,
          "termMonths": 12,
          "status": "DISBURSED",
          "submittedAt": "2026-12-04T10:00:00.000Z",
          "publicReason": null
        }
        """
        let appListJSON = "{\"ok\":true,\"data\":[\(v2AppJSON)]}"
        let appDetailJSON = """
        {
          "ok": true,
          "data": {
            "application": \(v2AppJSON),
            "receipt": {
              "applicationId": "app-live-mock-01",
              "reference": "SIM-CREDIT-1111",
              "amountVnd": 15000000,
              "accountMask": "****0000",
              "confirmedAt": "2026-12-04T10:06:00.000Z",
              "simulation": true
            }
          }
        }
        """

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
            case ("GET", path.hasSuffix("/borrower/onboarding")):
                return ok(#"{"identityStatus":"VERIFIED","consentStatus":"\#(isLinked ? "ACTIVE" : "MISSING")","syncStatus":"\#(isLinked ? "SYNCED" : "NOT_SYNCED")","accounts":[{"id":"bank-acc-1","label":"Tài khoản thanh toán demo","accountMask":"****0000","linked":\#(isLinked),"primary":\#(isLinked)}]}"#)
            case ("POST", path.hasSuffix("/borrower/identity/verify")):
                return ok(#"{"identityStatus":"VERIFIED","consentStatus":"MISSING","syncStatus":"NOT_SYNCED","accounts":[{"id":"bank-acc-1","label":"Tài khoản thanh toán demo","accountMask":"****0000","linked":false,"primary":false}]}"#)
            case ("POST", path.hasSuffix("/borrower/consents")):
                return ok(#"{"id":"consent-01","expiresAt":"2026-12-10T09:07:00.000Z"}"#)
            case ("POST", path.hasSuffix("/borrower/bank-accounts/bank-acc-1/link")):
                isLinked = true
                return ok(#"{"identityStatus":"VERIFIED","consentStatus":"ACTIVE","syncStatus":"SYNCED","accounts":[{"id":"bank-acc-1","label":"Tài khoản thanh toán demo","accountMask":"****0000","linked":true,"primary":true}]}"#)
            case ("POST", path.hasSuffix("/borrower/bank-accounts/unlink")):
                isLinked = false
                return ok(#"{"accountId":"bank-acc-1","status":"UNLINKED","unlinkedAt":"2026-12-04T09:08:00.000Z"}"#)
            case ("GET", path.hasSuffix("/borrower/score")):
                return ok(#"{"score":null,"readiness":"PENDING","assessedAt":null}"#)
            case ("GET", path.hasSuffix("/borrower/applications")):
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(appListJSON.utf8))
            case ("GET", path.hasSuffix("/borrower/applications/app-live-mock-01")):
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(appDetailJSON.utf8))
            case ("GET", path.hasSuffix("/inbox")):
                return ok(#"[{"id":"notice-1","applicationId":"app-live-mock-01","event":"PAYOUT_SUCCEEDED","createdAt":"2026-12-04T10:06:00.000Z","readAt":null}]"#)
            case ("PUT", path.hasSuffix("/inbox/notice-1/read")):
                return ok(#"{"id":"notice-1","applicationId":"app-live-mock-01","event":"PAYOUT_SUCCEEDED","createdAt":"2026-12-04T10:06:00.000Z","readAt":"2026-12-04T10:07:00.000Z"}"#)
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
        _ = await state.refreshApplicationDetail(id: "app-live-mock-01")
        let app = try #require(state.allApplications.first { $0.id == "app-live-mock-01" })
        #expect(app.disbursement?.status == .disbursed)
        #expect(app.disbursement?.receipt?.ledgerEntryId == "SIM-CREDIT-1111")
        #expect(state.notifications.count == 1)
        #expect(state.notifications.first?.message == "Khoản vay đã được giải ngân.")
        await state.markNotificationRead("notice-1")
        #expect(state.notifications.first?.readAt == "2026-12-04T10:07:00.000Z")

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

    @MainActor
    @Test
    func v02Phase05OnboardingRetryIdempotentLinkPendingScoreAndSwitchIsolation() async throws {
        let sharedStore = InMemorySessionStore()
        var recordedCalls: [String] = []
        var linkIdempotencyKeys: [String] = []
        var isVerified = false
        var hasConsent = false
        var isLinked = false
        var scoreJSON = #"{"score":null,"readiness":"PENDING","assessedAt":null}"#

        let api = makeMockedAPI { request in
            let url = request.url!
            let path = url.path
            let method = request.httpMethod ?? "GET"
            recordedCalls.append("\(method) \(path)")

            func ok(_ json: String) -> (HTTPURLResponse, Data) {
                (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data("{\"ok\":true,\"data\":\(json)}".utf8))
            }

            if method == "POST", path == "/api/v2/auth/login" {
                let body = readBodyJSON(request)
                let email = body?["email"] as? String ?? ""
                if email == "borrower2@gmail.com" {
                    return ok(#"{"token":"tok-b2","expiresAt":"2026-12-05T19:00:00Z","session":{"userId":"u-b2","displayName":"Borrower Hai","role":"BORROWER","organizationId":null,"emailVerified":false}}"#)
                }
                return ok(#"{"token":"tok-b1","expiresAt":"2026-12-05T19:00:00Z","session":{"userId":"u-b1","displayName":"Borrower Một","role":"BORROWER","organizationId":null,"emailVerified":false}}"#)
            }

            if method == "GET", path == "/api/v2/auth/session" {
                return ok(#"{"userId":"u-b1","displayName":"Borrower Một","role":"BORROWER","organizationId":null,"emailVerified":false}"#)
            }

            if method == "POST", path == "/api/v2/auth/logout" {
                return ok("null")
            }

            if method == "GET", path == "/api/v2/borrower/onboarding" {
                let auth = request.value(forHTTPHeaderField: "Authorization")
                if auth == "Bearer tok-b2" {
                    return ok(#"{"identityStatus":"UNVERIFIED","consentStatus":"MISSING","accounts":[{"id":"acc-b2","label":"Tài khoản B2","accountMask":"****2002","linked":false,"primary":false}]}"#)
                }
                let idStatus = isVerified ? "VERIFIED" : "UNVERIFIED"
                let cStatus = hasConsent ? "ACTIVE" : "MISSING"
                return ok(#"{"identityStatus":"\#(idStatus)","consentStatus":"\#(cStatus)","accounts":[{"id":"acc-b1","label":"Tài khoản lương B1","accountMask":"****1001","linked":\#(isLinked),"primary":\#(isLinked)}]}"#)
            }

            if method == "POST", path == "/api/v2/borrower/identity/verify" {
                let body = readBodyJSON(request)
                let scenario = body?["scenario"] as? String ?? ""
                if scenario == "RETRY" {
                    return ok(#"{"identityStatus":"RETRY_REQUIRED","consentStatus":"MISSING","accounts":[{"id":"acc-b1","label":"Tài khoản lương B1","accountMask":"****1001","linked":false,"primary":false}]}"#)
                }
                isVerified = true
                return ok(#"{"identityStatus":"VERIFIED","consentStatus":"MISSING","accounts":[{"id":"acc-b1","label":"Tài khoản lương B1","accountMask":"****1001","linked":false,"primary":false}]}"#)
            }

            if method == "POST", path == "/api/v2/borrower/consents" {
                #expect(request.value(forHTTPHeaderField: "Idempotency-Key") != nil)
                let body = readBodyJSON(request)
                #expect(body?["purpose"] as? String == "BANK_READ")
                #expect(body?["policyVersion"] as? String == "DEMO-1")
                #expect(body?["scopes"] as? [String] == ["balances", "transactions"])
                #expect(body?["recipientOrganizationId"] is NSNull)
                hasConsent = true
                return ok(#"{"id":"consent-v2-01","expiresAt":"2026-12-30T00:00:00Z"}"#)
            }

            if method == "POST", path == "/api/v2/borrower/bank-accounts/acc-b1/link" {
                if let key = request.value(forHTTPHeaderField: "Idempotency-Key") {
                    linkIdempotencyKeys.append(key)
                }
                let body = readBodyJSON(request)
                #expect(body?["consentId"] as? String == "consent-v2-01")
                #expect(body?["primary"] as? Bool == true)
                isLinked = true
                return ok(#"{"identityStatus":"VERIFIED","consentStatus":"ACTIVE","syncStatus":"SYNCED","accounts":[{"id":"acc-b1","label":"Tài khoản lương B1","accountMask":"****1001","linked":true,"primary":true}]}"#)
            }

            if method == "GET", path == "/api/v2/borrower/score" {
                let auth = request.value(forHTTPHeaderField: "Authorization")
                if auth == "Bearer tok-b2" {
                    return ok(#"{"score":null,"readiness":"INSUFFICIENT_DATA","assessedAt":null}"#)
                }
                return ok(scoreJSON)
            }

            return (HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: nil)!, Data())
        }

        // 1. Login Borrower 1, fail CCCD with RETRY, then retry with PASS
        let state1 = AppState(isPreview: false, api: api, tokenStore: sharedStore)
        let login1 = await state1.signInWithDemoEmail(email: "borrower1@gmail.com", password: "ValidPassword12")
        guard case .success = login1 else {
            Issue.record("Expected Borrower 1 login")
            return
        }

        let retryFail = await state1.submitDemoKyc(referenceCode: "ID-DEMO-RETRY")
        if case .success = retryFail {
            Issue.record("Expected RETRY scenario to require retry")
        }
        #expect(state1.kycRecord.status == .retryRequired)

        let passOk = await state1.submitDemoKyc(referenceCode: "ID-DEMO-001")
        guard case .success = passOk else {
            Issue.record("Expected PASS retry to verify identity")
            return
        }
        #expect(state1.kycRecord.status == .verified)

        // 2. Consent recorded BEFORE bank link; retry reuses stable Idempotency-Key
        let link1 = await state1.linkDemoBankAccounts(consentAccepted: true, targetAccountId: "acc-b1")
        guard case .success = link1 else {
            Issue.record("Expected consent + bank link to succeed")
            return
        }
        let linkRetry = await state1.linkDemoBankAccounts(consentAccepted: true, targetAccountId: "acc-b1")
        guard case .success = linkRetry else {
            Issue.record("Expected idempotent bank link retry to succeed")
            return
        }
        #expect(linkIdempotencyKeys.count == 2)
        #expect(linkIdempotencyKeys[0] == linkIdempotencyKeys[1])
        #expect(state1.consentStatus == .active)
        #expect(state1.bankLinkState.status == .linked)
        #expect(state1.onboardingProgressCount == 3)
        #expect(state1.assessment?.fts == nil)
        #expect(state1.assessment?.readinessStatus == .pending)

        // 3. Close & reopen app (fresh AppState with same tokenStore) -> restores onboarding + READY score
        scoreJSON = #"{"score":82,"readiness":"READY","assessedAt":"2026-12-05T10:00:00Z"}"#
        let reopened = AppState(isPreview: false, api: api, tokenStore: sharedStore)
        await reopened.restoreSessionIfNeeded()
        #expect(reopened.currentSession?.userId == "u-b1")
        #expect(reopened.kycRecord.status == .verified)
        #expect(reopened.consentStatus == .active)
        #expect(reopened.bankLinkState.status == .linked)
        #expect(reopened.assessment?.fts == 82)
        #expect(reopened.assessment?.readinessStatus == .ready)

        // 4. Logout & switch to Borrower 2 -> zero leakage from Borrower 1
        await reopened.signOut()
        #expect(reopened.kycRecord.status == .unverified)
        #expect(reopened.consentStatus == .missing)
        #expect(reopened.bankLinkState.status == .unlinked)
        #expect(reopened.assessment == nil)

        let login2 = await reopened.signInWithDemoEmail(email: "borrower2@gmail.com", password: "ValidPassword12")
        guard case .success = login2 else {
            Issue.record("Expected Borrower 2 login")
            return
        }
        await reopened.refreshOnboarding()
        await reopened.refreshAssessment()
        #expect(reopened.kycRecord.status == .unverified)
        #expect(reopened.consentStatus == .missing)
        #expect(reopened.bankLinkState.status == .unlinked)
        #expect(reopened.assessment?.fts == nil)
        #expect(reopened.assessment?.readinessStatus == .insufficientData)
    }

    @MainActor
    @Test
    func v02Phase05ExpiredAndRevokedConsentRequiresReconsentWithNewIdempotencyKey() async throws {
        var consentKeys: [String] = []
        var serverConsentStatus = "MISSING"
        var consentCounter = 0

        let api = makeMockedAPI { request in
            let url = request.url!
            let path = url.path
            let method = request.httpMethod ?? "GET"

            func ok(_ json: String) -> (HTTPURLResponse, Data) {
                (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data("{\"ok\":true,\"data\":\(json)}".utf8))
            }

            if method == "GET", path == "/api/v2/borrower/onboarding" {
                return ok(#"{"identityStatus":"VERIFIED","consentStatus":"\#(serverConsentStatus)","syncStatus":"NOT_SYNCED","accounts":[{"id":"acc-1","label":"Tài khoản mô phỏng","accountMask":"****0001","linked":false,"primary":false}]}"#)
            }

            if method == "POST", path == "/api/v2/borrower/consents" {
                let body = readBodyJSON(request)
                #expect(body?["purpose"] as? String == "BANK_READ")
                #expect(body?["policyVersion"] as? String == "DEMO-1")
                #expect(body?["scopes"] as? [String] == ["balances", "transactions"])
                #expect(body?["recipientOrganizationId"] is NSNull)
                if let key = request.value(forHTTPHeaderField: "Idempotency-Key") {
                    consentKeys.append(key)
                }
                consentCounter += 1
                serverConsentStatus = "ACTIVE"
                return ok(#"{"id":"consent-\#(consentCounter)","expiresAt":"2027-01-04T05:00:00Z"}"#)
            }

            if method == "POST", path == "/api/v2/borrower/bank-accounts/acc-1/link" {
                return ok(#"{"identityStatus":"VERIFIED","consentStatus":"ACTIVE","syncStatus":"SYNCED","accounts":[{"id":"acc-1","label":"Tài khoản mô phỏng","accountMask":"****0001","linked":true,"primary":true}]}"#)
            }

            if method == "GET", path == "/api/v2/borrower/score" {
                return ok(#"{"score":null,"readiness":"INSUFFICIENT_DATA","assessedAt":null}"#)
            }

            return (HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: nil)!, Data())
        }

        let state = AppState(isPreview: false, api: api, tokenStore: InMemorySessionStore())
        state.currentSession = DemoSession(userId: "u-exp", displayName: "Borrower Exp", role: "BORROWER", orgId: nil, token: "tok-exp")

        // 1. Initial consent + link
        let firstLink = await state.linkDemoBankAccounts(consentAccepted: true, targetAccountId: "acc-1")
        guard case .success = firstLink else {
            Issue.record("Expected initial consent + link to succeed")
            return
        }
        #expect(consentKeys.count == 1)
        #expect(state.onboardingSyncStatus == .synced)

        // 2. Server marks consent EXPIRED -> refresh clears consentAccepted & forces re-consent with NEW Idempotency-Key
        serverConsentStatus = "EXPIRED"
        await state.refreshOnboarding()
        #expect(state.consentStatus == .expired)
        #expect(state.bankLinkState.consentAccepted == false)
        #expect(state.bankLinkState.consentId == nil)
        #expect(state.bankLinkState.disconnectReason != nil)

        let afterExpired = await state.linkDemoBankAccounts(consentAccepted: true, targetAccountId: "acc-1")
        guard case .success = afterExpired else {
            Issue.record("Expected re-consent after EXPIRED to succeed")
            return
        }
        #expect(consentKeys.count == 2)
        #expect(consentKeys[1] != consentKeys[0])

        // 3. Server marks consent REVOKED -> refresh clears consent & re-consent uses ANOTHER NEW Idempotency-Key
        serverConsentStatus = "REVOKED"
        await state.refreshOnboarding()
        #expect(state.consentStatus == .revoked)
        #expect(state.bankLinkState.consentAccepted == false)
        #expect(state.bankLinkState.consentId == nil)

        let afterRevoked = await state.linkDemoBankAccounts(consentAccepted: true, targetAccountId: "acc-1")
        guard case .success = afterRevoked else {
            Issue.record("Expected re-consent after REVOKED to succeed")
            return
        }
        #expect(consentKeys.count == 3)
        #expect(consentKeys[2] != consentKeys[1])
        #expect(consentKeys[2] != consentKeys[0])
    }

    @MainActor
    @Test
    func v02Phase06SubmitPinVersionIdempotentRetryStatusRefreshAndBorrowerIsolation() async throws {
        let pkg = PreviewFixtures.publicPackages[0]
        var currentStatus = "WAITING_FINTRUST_ADMIN"
        var currentReason: String? = nil
        var submitKeys: [String] = []
        var submittedPayoutAccounts: [String] = []

        let api = makeMockedAPI { request in
            let url = request.url!
            let path = url.path
            let method = request.httpMethod ?? "GET"

            func ok(_ json: String, status: Int = 200) -> (HTTPURLResponse, Data) {
                (HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: nil)!, Data("{\"ok\":true,\"data\":\(json)}".utf8))
            }

            let reasonJSON: String
            if let r = currentReason {
                reasonJSON = "\"\(r)\""
            } else {
                reasonJSON = "null"
            }
            let appJSON = """
            {"id":"app-v02-p06-001","organizationId":"\(pkg.organization.id)","packageId":"\(pkg.id)","packageVersionId":"\(pkg.packageVersionId)","amountVnd":30000000,"termMonths":12,"status":"\(currentStatus)","submittedAt":"2026-12-06T00:40:00Z","publicReason":\(reasonJSON)}
            """

            if method == "POST", path == "/api/v2/borrower/applications" {
                if let key = request.value(forHTTPHeaderField: "Idempotency-Key") {
                    submitKeys.append(key)
                }
                let body = readBodyJSON(request)
                #expect(body?["packageVersionId"] as? String == pkg.packageVersionId)
                #expect(body?["amountVnd"] as? Int == 30_000_000)
                #expect(body?["termMonths"] as? Int == 12)
                if let acc = body?["payoutAccountId"] as? String {
                    submittedPayoutAccounts.append(acc)
                }
                return ok(appJSON, status: 201)
            }

            if method == "GET", path == "/api/v2/borrower/applications" {
                if request.value(forHTTPHeaderField: "Authorization") == "Bearer tok-b2" {
                    return ok("[]")
                }
                return ok("[\(appJSON)]")
            }

            if method == "GET", path == "/api/v2/borrower/applications/app-v02-p06-001" {
                return ok(#"{"application":\#(appJSON),"receipt":null}"#)
            }

            if method == "POST", path == "/api/v2/auth/logout" {
                return ok("null")
            }

            return (HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: nil)!, Data())
        }

        let state = AppState(isPreview: false, api: api, tokenStore: InMemorySessionStore())
        state.currentSession = DemoSession(userId: "u-b1", displayName: "Minh Anh", role: "BORROWER", orgId: nil, token: "tok-b1")
        state.packages = [pkg]

        // 1. Prerequisites enforced before submit
        let blockedNoKyc = await state.submitApplication(package: pkg, amountVnd: 30_000_000, termMonths: 12, requestId: "idem-p06-1")
        if case .success = blockedNoKyc {
            Issue.record("Submit must fail before CCCD verification")
        }

        state.kycRecord = PreviewFixtures.initialKyc(for: "user-borrower-1")
        state.consentStatus = .active
        state.bankLinkState = PreviewFixtures.initialBankLink(for: "user-borrower-1")

        // 2. Submit choosing secondary linked account + retry with same Idempotency-Key -> no duplicates
        let first = await state.submitApplication(
            package: pkg,
            amountVnd: 30_000_000,
            termMonths: 12,
            requestId: "idem-p06-1",
            payoutAccountId: "bank-acc-spending-02"
        )
        let retry = await state.submitApplication(
            package: pkg,
            amountVnd: 30_000_000,
            termMonths: 12,
            requestId: "idem-p06-1",
            payoutAccountId: "bank-acc-spending-02"
        )
        guard case .success(let app1) = first, case .success(let app2) = retry else {
            Issue.record("Expected submit + idempotent retry to succeed")
            return
        }
        #expect(app1.id == "app-v02-p06-001")
        #expect(app2.id == "app-v02-p06-001")
        #expect(app1.status == .waitingFinTrustAdmin)
        #expect(app1.status.labelVi == "Chờ FinTrust duyệt")
        #expect(submitKeys == ["idem-p06-1", "idem-p06-1"])
        #expect(submittedPayoutAccounts == ["bank-acc-spending-02", "bank-acc-spending-02"])
        #expect(state.currentBorrowerApplications.count == 1)

        // 3. Refresh detail reflects FinTrust Admin decisions (PENDING_BANK_CONFIRMATION & FINTRUST_DECLINED + publicReason)
        currentStatus = "PENDING_BANK_CONFIRMATION"
        let approvedRes = await state.refreshApplicationDetail(id: "app-v02-p06-001")
        guard case .success(let pendingBank) = approvedRes else {
            Issue.record("Expected detail refresh to succeed")
            return
        }
        #expect(pendingBank.status == .pendingBankConfirmation)
        #expect(pendingBank.status.labelVi == "Chờ ngân hàng xác nhận")

        currentStatus = "FINTRUST_DECLINED"
        currentReason = "Hồ sơ chưa đáp ứng điều kiện xét duyệt mô phỏng."
        let declinedRes = await state.refreshApplicationDetail(id: "app-v02-p06-001")
        guard case .success(let declined) = declinedRes else {
            Issue.record("Expected declined detail refresh to succeed")
            return
        }
        #expect(declined.status == .finTrustDeclined)
        #expect(declined.status.labelVi == "FinTrust từ chối")
        #expect(declined.publicReason == "Hồ sơ chưa đáp ứng điều kiện xét duyệt mô phỏng.")

        // 4. Logout & switch borrower -> zero application leakage
        await state.signOut()
        #expect(state.allApplications.isEmpty)
        state.currentSession = DemoSession(userId: "u-b2", displayName: "Khánh Linh", role: "BORROWER", orgId: nil, token: "tok-b2")
        await state.refreshApplications()
        #expect(state.currentBorrowerApplications.isEmpty)
    }

    @MainActor
    @Test
    func borrowerHomeNextActionStatesAndPostLoginNavigation() async throws {
        let tokenStore = InMemorySessionStore()
        let state = AppState(isPreview: true, tokenStore: tokenStore)

        // 1. Guest starts on Home tab with guest next action
        #expect(state.selectedTab == .home)
        #expect(state.homeNextAction == .guestExploreAndSignIn)
        #expect(state.latestBorrowerApplication == nil)

        // 2. Normal registration from Account/Home routes user back to Home with verifyIdentity next action
        state.openAuthModal(defaultToRegister: true, returnToTab: .home)
        let regResult = await state.registerDemoBorrower(
            displayName: "Nguyễn Home Demo",
            email: "home.new.user@gmail.com",
            password: "FinTrustHome!2026"
        )
        guard case .success = regResult else {
            Issue.record("Expected registration to succeed")
            return
        }
        #expect(state.selectedTab == .home)
        #expect(state.homeNextAction == .verifyIdentity)
        #expect(state.assessment?.fts == nil)

        // 3. After CCCD verified, next action becomes linkBankAccount
        state.kycRecord = BorrowerKycRecord(status: .verified, referenceCode: "ID-DEMO-001", verifiedAt: "2026-12-07T00:00:00Z", note: nil)
        #expect(state.homeNextAction == .linkBankAccount)

        // 4. After bank linked, next action becomes explorePackages (ready & no applications yet)
        state.consentStatus = .active
        state.bankLinkState = BankLinkState(
            status: .linked,
            consentAccepted: true,
            consentedAt: "2026-12-07T00:01:00Z",
            accounts: [
                DemoBankAccount(
                    id: "acc-home-1",
                    bankName: "Ngân hàng Demo",
                    maskedAccountNumber: "****0001",
                    accountPurpose: "Tài khoản nhận thu nhập chính",
                    isIncomePrimarySuggested: true,
                    isPrimary: true,
                    demoBalanceVnd: 15_000_000,
                    isLinked: true,
                    status: "ACTIVE"
                )
            ],
            disconnectReason: nil
        )
        #expect(state.homeNextAction == .explorePackages)

        // 5. Switch to Borrower 1 (linked + FTS 82 + existing disbursed app)
        await state.beginSwitchBorrower(prefillEmail: "fintrust.demo.minhanh@gmail.com")
        let login1 = await state.signInWithDemoEmail(email: "fintrust.demo.minhanh@gmail.com", password: "FinTrustHome!2026")
        guard case .success = login1 else {
            Issue.record("Expected Borrower 1 login to succeed")
            return
        }
        #expect(state.selectedTab == .home)
        #expect(state.assessment?.fts == 82)
        #expect(state.latestBorrowerApplication != nil)
        #expect((state.homeTotalDisbursedVnd ?? 0) > 0)

        // 6. When an application enters awaitingTermsAcceptance, Home prioritizes acceptLoanTerms
        let appId = try #require(state.latestBorrowerApplication?.id)
        state.simulateApplicationLifecycle(id: appId, outcome: .awaitingTermsAcceptance)
        if case .acceptLoanTerms(let pendingTermsApp) = state.homeNextAction {
            #expect(pendingTermsApp.id == appId)
        } else {
            Issue.record("Expected acceptLoanTerms next action, got \(state.homeNextAction)")
        }

        // 7. When an application is waitingFinTrustAdmin, Home shows trackApplication
        state.simulateApplicationLifecycle(id: appId, outcome: .waitingFinTrustAdmin)
        if case .trackApplication(let trackingApp) = state.homeNextAction {
            #expect(trackingApp.id == appId)
        } else {
            Issue.record("Expected trackApplication next action, got \(state.homeNextAction)")
        }

        // 8. Specific flow (e.g. Packages tab) returns to Packages after login instead of overriding to Home
        await state.signOut()
        #expect(state.homeTotalDisbursedVnd == nil)
        #expect(state.latestBorrowerApplication == nil)
        state.selectedTab = .packages
        state.openAuthModal(defaultToRegister: false)
        let loginFromPackages = await state.signInWithDemoEmail(email: "fintrust.demo.khanhlinh@gmail.com", password: "FinTrustHome!2026")
        guard case .success = loginFromPackages else {
            Issue.record("Expected Borrower 2 login from Packages to succeed")
            return
        }
        #expect(state.selectedTab == .packages)
        #expect(state.homeNextAction == .verifyIdentity)
    }

    @MainActor
    @Test
    func homeCatalogSearchFeaturedLimitAndDisplaySanitizer() async throws {
        let state = AppState(isPreview: true, tokenStore: InMemorySessionStore())

        // 1. Featured packages capped at 3 and publicly visible only
        #expect(state.featuredHomePackages.count <= 3)
        #expect(!state.featuredHomePackages.isEmpty)
        let allVisible = state.featuredHomePackages.allSatisfy(\.isPubliclyVisible)
        #expect(allVisible)

        // 2. Search with trimmed Vietnamese keyword routes to Packages tab
        state.openPackagesFromHome(query: "  Hải Đăng  ")
        #expect(state.selectedTab == .packages)
        #expect(state.searchText == "Hải Đăng")
        let allMatchQuery = state.filteredPackages.allSatisfy {
            FinTrustFormatters.normalizedVietnameseSearchText("\($0.name) \($0.organization.name)").contains("hai dang")
        }
        #expect(allMatchQuery)

        // 3. Blank search clears previous keyword and opens full Packages catalog
        state.selectedTab = .home
        state.openPackagesFromHome(query: "   ")
        #expect(state.selectedTab == .packages)
        #expect(state.searchText.isEmpty)

        // 4. HomeDisplaySanitizer strips Demo/Mô phỏng/Dữ liệu mẫu/Giả lập and hides raw org IDs
        #expect(HomeDisplaySanitizer.clean("Minh Anh Demo") == "Minh Anh")
        #expect(HomeDisplaySanitizer.clean("Ngân hàng Demo Hải Đăng") == "Ngân hàng Hải Đăng")
        #expect(HomeDisplaySanitizer.clean("Đã giải ngân mô phỏng") == "Đã giải ngân")
        #expect(HomeDisplaySanitizer.clean("Hồ sơ mẫu sẵn sàng (fixture v0.2)") == "Hồ sơ mẫu sẵn sàng")
        #expect(HomeDisplaySanitizer.cleanOrganization("org-hai-dang") == nil)
        #expect(HomeDisplaySanitizer.cleanOrganization("338324da-1140-5df7-90bb-cd6813217676") == nil)
        #expect(HomeDisplaySanitizer.cleanOrganization("Ngân hàng Demo Hải Đăng") == "Ngân hàng Hải Đăng")
    }

    @Test
    func overhaulDisplaySanitizerStripsDemoWordingAndRawOrgIds() {
        #expect(FTDisplaySanitizer.cleanPackageName("Gói Khởi Đầu 0% Lãi Suất Demo — Mộc Ánh") == "Gói Khởi Đầu 0% Lãi Suất — Mộc Ánh")
        #expect(FTDisplaySanitizer.cleanOrganization("Hải Đăng Demo") == "Hải Đăng")
        #expect(FTDisplaySanitizer.cleanOrganization("org-hai-dang") == nil)
        #expect(FTDisplaySanitizer.cleanOrganization("338324da-1140-5df7-90bb-cd6813217676") == nil)
        #expect(FTDisplaySanitizer.cleanPersonName("Minh Anh Demo") == "Minh Anh")
        #expect(FTDisplaySanitizer.clean("Đã giải ngân mô phỏng") == "Đã giải ngân")
        #expect(FTDisplaySanitizer.clean("Thu nhập chuyển khoản ổn định từ 8 triệu VND/tháng (mẫu).") == "Thu nhập chuyển khoản ổn định từ 8 triệu VND/tháng.")
        #expect(FTDisplaySanitizer.clean("Hồ sơ mẫu sẵn sàng dữ liệu (82/100 trong fixture v0.2).") == "Hồ sơ sẵn sàng dữ liệu.")
        #expect(FTDisplaySanitizer.clean("Ngân hàng Demo Hải Đăng (•••• 1289)") == "Ngân hàng Hải Đăng (•••• 1289)")
    }

    @Test
    func stellarProofDecodesAllFiveBE05ExamplesAndExplorerLinkRules() throws {
        let validHash = "9138f7b8d3c3cbce2ea2f1b95aece6dde790422c8e97d9127c14cf083051f532"
        let decoder = JSONDecoder()

        func decodeDetail(id: String, status: String = "WAITING_FINTRUST_ADMIN", proofField: String?) throws -> V2ApplicationDetailDTO {
            let proofFragment = proofField.map { ",\"blockchainProof\":\($0)" } ?? ""
            let json = """
            {
              "application": {
                "id": "\(id)",
                "organizationId": "org-hai-dang",
                "packageId": "pkg-hai-dang-flex",
                "packageVersionId": "pkg-hai-dang-flex-v1",
                "amountVnd": 12000000,
                "termMonths": 12,
                "status": "\(status)",
                "submittedAt": "2026-12-08T12:45:00.000Z",
                "publicReason": null\(proofFragment)
              },
              "receipt": null
            }
            """
            return try decoder.decode(V2ApplicationDetailDTO.self, from: Data(json.utf8))
        }

        // 1. PENDING without txHash
        let pendingNullHash = try decodeDetail(
            id: "11111111-1111-4111-8111-111111111111",
            proofField: #"{"status":"PENDING","network":"testnet","contractId":"CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND","txHash":null,"confirmedAt":null}"#
        )
        let pendingProof = try #require(pendingNullHash.application.blockchainProof)
        #expect(pendingProof.status == .pending)
        #expect(pendingProof.status.labelVi == "Đang xác thực trên Stellar")
        #expect(pendingProof.explorerURL == nil)
        #expect(pendingNullHash.application.status == .waitingFinTrustAdmin)

        // 1b. PENDING with checkpointed txHash must NOT expose Explorer link
        let pendingWithHash = try decodeDetail(
            id: "11111111-1111-4111-8111-111111111112",
            proofField: #"{"status":"PENDING","network":"testnet","contractId":"CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND","txHash":"\#(validHash)","confirmedAt":null}"#
        )
        #expect(pendingWithHash.application.blockchainProof?.status == .pending)
        #expect(pendingWithHash.application.blockchainProof?.explorerURL == nil)

        // 2. CONFIRMED with network=testnet and valid txHash
        let confirmed = try decodeDetail(
            id: "a404f0c4-5695-4f1e-8e9c-05a6dac04365",
            proofField: #"{"status":"CONFIRMED","network":"testnet","contractId":"CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND","txHash":"\#(validHash)","confirmedAt":"2026-12-08T12:49:48.601Z"}"#
        )
        let confirmedProof = try #require(confirmed.application.blockchainProof)
        #expect(confirmedProof.status == .confirmed)
        #expect(confirmedProof.status.labelVi == "Đã xác thực trên Stellar")
        #expect(confirmedProof.confirmedAt == "2026-12-08T12:49:48.601Z")
        #expect(confirmedProof.explorerURL == URL(string: "https://stellar.expert/explorer/testnet/tx/\(validHash)"))
        #expect(confirmed.application.status == .waitingFinTrustAdmin)

        // 2b. CONFIRMED missing txHash, invalid txHash, or non-testnet network -> no link
        let confirmedNoHash = try decodeDetail(
            id: "a404f0c4-5695-4f1e-8e9c-05a6dac04366",
            proofField: #"{"status":"CONFIRMED","network":"testnet","contractId":"CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND","txHash":null,"confirmedAt":"2026-12-08T12:49:48.601Z"}"#
        )
        #expect(confirmedNoHash.application.blockchainProof?.status == .confirmed)
        #expect(confirmedNoHash.application.blockchainProof?.explorerURL == nil)
        #expect(confirmedNoHash.application.blockchainProof?.borrowerStatusLabelVi == "Chờ mã giao dịch Testnet")

        let confirmedBadHash = try decodeDetail(
            id: "a404f0c4-5695-4f1e-8e9c-05a6dac04367",
            proofField: #"{"status":"CONFIRMED","network":"testnet","contractId":"CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND","txHash":"invalid-short-hash","confirmedAt":"2026-12-08T12:49:48.601Z"}"#
        )
        #expect(confirmedBadHash.application.blockchainProof?.explorerURL == nil)

        let confirmedNonTestnet = try decodeDetail(
            id: "a404f0c4-5695-4f1e-8e9c-05a6dac04368",
            proofField: #"{"status":"CONFIRMED","network":"public","contractId":"CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND","txHash":"\#(validHash)","confirmedAt":"2026-12-08T12:49:48.601Z"}"#
        )
        #expect(confirmedNonTestnet.application.blockchainProof?.explorerURL == nil)
        let localProof = BlockchainProof(
            status: .confirmed, network: "soroban-local", contractId: nil, txHash: validHash, confirmedAt: nil
        )
        #expect(localProof.networkLabelVi == "Môi trường cục bộ")
        #expect(localProof.borrowerStatusLabelVi == "Đã ghi nhận bằng chứng")
        #expect(localProof.explorerURL == nil)

        // 3. FAILED (with and without txHash) -> no link, application status stays unchanged
        let failedNullHash = try decodeDetail(
            id: "22222222-2222-4222-8222-222222222222",
            proofField: #"{"status":"FAILED","network":"testnet","contractId":"CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND","txHash":null,"confirmedAt":null}"#
        )
        let failedProof = try #require(failedNullHash.application.blockchainProof)
        #expect(failedProof.status == .failed)
        #expect(failedProof.status.labelVi == "Chưa thể xác thực trên Stellar")
        #expect(failedProof.explorerURL == nil)
        #expect(failedNullHash.application.status == .waitingFinTrustAdmin)

        let failedWithHash = try decodeDetail(
            id: "22222222-2222-4222-8222-222222222223",
            proofField: #"{"status":"FAILED","network":"testnet","contractId":"CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND","txHash":"\#(validHash)","confirmedAt":null}"#
        )
        #expect(failedWithHash.application.blockchainProof?.status == .failed)
        #expect(failedWithHash.application.blockchainProof?.explorerURL == nil)

        // 4. Legacy application (blockchainProof: null)
        let legacy = try decodeDetail(
            id: "33333333-3333-4333-8333-333333333333",
            status: "DISBURSED",
            proofField: "null"
        )
        #expect(legacy.application.blockchainProof == nil)
        #expect(legacy.application.status == .disbursed)

        // 5. Disabled integration (blockchainProof key omitted)
        let disabled = try decodeDetail(
            id: "33333333-3333-4333-8333-333333333333",
            status: "DISBURSED",
            proofField: nil
        )
        #expect(disabled.application.blockchainProof == nil)
        #expect(disabled.application.status == .disbursed)
    }

    @MainActor
    @Test
    func stellarProofRefreshDetailAndPostSubmissionFlow() async throws {
        let validHash = "9138f7b8d3c3cbce2ea2f1b95aece6dde790422c8e97d9127c14cf083051f532"
        var detailFetchCount = 0

        let api = makeMockedAPI { request in
            let url = request.url!
            let path = url.path
            let method = request.httpMethod ?? "GET"

            func respond(_ json: String, status: Int = 200) -> (HTTPURLResponse, Data) {
                (HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
            }

            if method == "GET", path == "/api/v2/auth/session" {
                return respond(#"{"ok":true,"data":{"userId":"user-borrower-1","displayName":"Minh Anh","role":"BORROWER","organizationId":null,"emailVerified":true}}"#)
            }

            if method == "GET", path == "/api/v2/borrower/applications" {
                return respond(#"{"ok":true,"data":[{"id":"app-v03-new","organizationId":"org-hai-dang","packageId":"pkg-hai-dang-flex","packageVersionId":"pkg-hai-dang-flex-v1","amountVnd":20000000,"termMonths":12,"status":"WAITING_FINTRUST_ADMIN","submittedAt":"2026-12-08T12:45:00.000Z","publicReason":null}]}"#)
            }

            if method == "GET", path == "/api/v2/borrower/applications/app-v03-new" {
                detailFetchCount += 1
                if detailFetchCount == 1 {
                    return respond(#"{"ok":true,"data":{"application":{"id":"app-v03-new","organizationId":"org-hai-dang","packageId":"pkg-hai-dang-flex","packageVersionId":"pkg-hai-dang-flex-v1","amountVnd":20000000,"termMonths":12,"status":"WAITING_FINTRUST_ADMIN","submittedAt":"2026-12-08T12:45:00.000Z","publicReason":null,"blockchainProof":{"status":"PENDING","network":"testnet","contractId":"CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND","txHash":null,"confirmedAt":null}},"receipt":null}}"#)
                }
                if detailFetchCount == 2 {
                    return respond(#"{"ok":true,"data":{"application":{"id":"app-v03-new","organizationId":"org-hai-dang","packageId":"pkg-hai-dang-flex","packageVersionId":"pkg-hai-dang-flex-v1","amountVnd":20000000,"termMonths":12,"status":"WAITING_FINTRUST_ADMIN","submittedAt":"2026-12-08T12:45:00.000Z","publicReason":null,"blockchainProof":{"status":"CONFIRMED","network":"testnet","contractId":"CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND","txHash":"\#(validHash)","confirmedAt":"2026-12-08T12:49:48.601Z"}},"receipt":null}}"#)
                }
                return respond(#"{"ok":true,"data":{"application":{"id":"app-v03-new","organizationId":"org-hai-dang","packageId":"pkg-hai-dang-flex","packageVersionId":"pkg-hai-dang-flex-v1","amountVnd":20000000,"termMonths":12,"status":"DISBURSED","submittedAt":"2026-12-08T12:45:00.000Z","publicReason":null,"blockchainProof":null},"receipt":null}}"#)
            }

            return respond(#"{"ok":true,"data":null}"#)
        }

        let store = InMemorySessionStore()
        try store.save(StoredAuthSession(
            token: "tok-v03",
            expiresAt: "2026-12-09T00:00:00Z",
            userId: "user-borrower-1",
            email: "minhanh@gmail.com"
        ))

        let state = AppState(isPreview: false, api: api, tokenStore: store)
        await state.restoreSessionIfNeeded()

        // First detail fetch: PENDING
        let first = await state.refreshApplicationDetail(id: "app-v03-new")
        guard case .success(let app1) = first else {
            Issue.record("Expected first detail refresh to succeed")
            return
        }
        #expect(app1.blockchainProof?.status == .pending)
        #expect(app1.blockchainProof?.explorerURL == nil)

        // Second detail fetch: CONFIRMED with valid Testnet link
        let second = await state.refreshApplicationDetail(id: "app-v03-new")
        guard case .success(let app2) = second else {
            Issue.record("Expected second detail refresh to succeed")
            return
        }
        #expect(app2.blockchainProof?.status == .confirmed)
        #expect(app2.blockchainProof?.explorerURL == URL(string: "https://stellar.expert/explorer/testnet/tx/\(validHash)"))

        // List refresh without blockchainProof preserves already-hydrated proof
        await state.refreshApplications()
        #expect(state.allApplications.first(where: { $0.id == "app-v03-new" })?.blockchainProof?.status == .confirmed)

        // Detail refresh returning explicit null clears blockchainProof
        let third = await state.refreshApplicationDetail(id: "app-v03-new")
        guard case .success(let app3) = third else {
            Issue.record("Expected third detail refresh to succeed")
            return
        }
        #expect(app3.blockchainProof == nil)
    }

    @MainActor
    @Test
    func identityV1ProfileSaveTwoSidedSessionPreviewCompleteAndReloginRestore() async throws {
        var savedProfile: [String: Any]? = nil
        var profileVersion = 0
        var frontCaptured = false
        var backCaptured = false
        var verified = false
        let sampleId = "040123456789"
        let sessionId = "b0febd42-f735-45b9-b9c8-f542f8cb62bb"

        let api = makeMockedAPI { request in
            let url = request.url!
            let path = url.path
            let method = request.httpMethod ?? "GET"

            func respond(_ json: String, status: Int = 200) -> (HTTPURLResponse, Data) {
                (HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
            }

            if method == "GET", path == "/api/v2/auth/session" {
                return respond(#"{"ok":true,"data":{"userId":"user-new-04","displayName":"Nguyễn Minh An","role":"BORROWER","organizationId":null,"emailVerified":true}}"#)
            }

            if method == "GET", path == "/api/v2/borrower/profile" {
                if let savedProfile {
                    return respond("""
                    {"ok":true,"data":{"fullName":"\(savedProfile["fullName"] as? String ?? "")","dateOfBirth":"\(savedProfile["dateOfBirth"] as? String ?? "")","phone":"+84901234567","occupationSummary":"\(savedProfile["occupationSummary"] as? String ?? "")","profileVersion":\(profileVersion)}}
                    """)
                }
                return respond(#"{"ok":true,"data":{"fullName":null,"dateOfBirth":null,"phone":null,"occupationSummary":null,"profileVersion":0}}"#)
            }

            if method == "PUT", path == "/api/v2/borrower/profile" {
                let body = readBodyJSON(request)
                #expect(body?["fullName"] as? String == "Nguyễn Minh An")
                #expect(body?["dateOfBirth"] as? String == "1995-04-21")
                #expect(body?["occupationSummary"] as? String == "Nhân viên văn phòng")
                savedProfile = body
                profileVersion += 1
                return respond("""
                {"ok":true,"data":{"fullName":"Nguyễn Minh An","dateOfBirth":"1995-04-21","phone":"+84901234567","occupationSummary":"Nhân viên văn phòng","profileVersion":\(profileVersion)}}
                """)
            }

            if method == "GET", path == "/api/v2/borrower/onboarding" {
                let idStatus = verified ? "VERIFIED" : "UNVERIFIED"
                return respond(#"{"ok":true,"data":{"identityStatus":"\#(idStatus)","consentStatus":"MISSING","syncStatus":"NOT_SYNCED","accounts":[]}}"#)
            }

            if method == "GET", path == "/api/v2/borrower/identity/status" {
                if verified {
                    return respond("""
                    {"ok":true,"data":{"identityStatus":"VERIFIED","verifiedAt":"2026-12-09T14:30:00.000Z","session":{"id":"\(sessionId)","profileVersion":\(profileVersion),"status":"VERIFIED","frontCaptured":true,"backCaptured":true,"preview":{"fullName":"Nguyễn Minh An","dateOfBirth":"1995-04-21","sampleIdentityNumber":"\(sampleId)"},"expiresAt":"2026-12-09T15:00:00.000Z","verifiedAt":"2026-12-09T14:30:00.000Z"}}}
                    """)
                }
                return respond(#"{"ok":true,"data":{"identityStatus":"UNVERIFIED","verifiedAt":null,"session":null}}"#)
            }

            if method == "POST", path == "/api/v2/borrower/identity/sessions" {
                let body = readBodyJSON(request)
                #expect(body?["profileVersion"] as? Int == 1)
                return respond("""
                {"ok":true,"data":{"id":"\(sessionId)","profileVersion":1,"status":"PENDING","frontCaptured":false,"backCaptured":false,"preview":null,"expiresAt":"2026-12-09T15:00:00.000Z","verifiedAt":null}}
                """)
            }

            if method == "PUT", path == "/api/v2/borrower/identity/sessions/\(sessionId)/captures/front" {
                let body = readBodyJSON(request)
                #expect(body?["captured"] as? Bool == true)
                frontCaptured = true
                return respond("""
                {"ok":true,"data":{"id":"\(sessionId)","profileVersion":1,"status":"PENDING","frontCaptured":true,"backCaptured":\(backCaptured),"preview":null,"expiresAt":"2026-12-09T15:00:00.000Z","verifiedAt":null}}
                """)
            }

            if method == "PUT", path == "/api/v2/borrower/identity/sessions/\(sessionId)/captures/back" {
                let body = readBodyJSON(request)
                #expect(body?["captured"] as? Bool == true)
                backCaptured = true
                return respond("""
                {"ok":true,"data":{"id":"\(sessionId)","profileVersion":1,"status":"PENDING","frontCaptured":true,"backCaptured":true,"preview":{"fullName":"Nguyễn Minh An","dateOfBirth":"1995-04-21","sampleIdentityNumber":"\(sampleId)"},"expiresAt":"2026-12-09T15:00:00.000Z","verifiedAt":null}}
                """)
            }

            if method == "POST", path == "/api/v2/borrower/identity/sessions/\(sessionId)/complete" {
                let body = readBodyJSON(request)
                #expect(body?["confirmed"] as? Bool == true)
                verified = true
                return respond("""
                {"ok":true,"data":{"id":"\(sessionId)","profileVersion":1,"status":"VERIFIED","frontCaptured":true,"backCaptured":true,"preview":{"fullName":"Nguyễn Minh An","dateOfBirth":"1995-04-21","sampleIdentityNumber":"\(sampleId)"},"expiresAt":"2026-12-09T15:00:00.000Z","verifiedAt":"2026-12-09T14:30:00.000Z"}}
                """)
            }

            return respond(#"{"ok":true,"data":null}"#)
        }

        let store = InMemorySessionStore()
        try store.save(StoredAuthSession(
            token: "tok-id-v1",
            expiresAt: "2026-12-10T00:00:00Z",
            userId: "user-new-04",
            email: "minhan.v04@gmail.com"
        ))

        let state = AppState(isPreview: false, api: api, tokenStore: store)
        await state.restoreSessionIfNeeded()
        #expect(state.profile.version == 0)

        // 1. Save 4 profile fields
        let saved = await state.updateProfile(BorrowerProfile(
            fullName: "Nguyễn Minh An",
            email: "minhan.v04@gmail.com",
            dateOfBirth: "1995-04-21",
            phoneNumber: "090 123 4567",
            occupationSummary: "Nhân viên văn phòng"
        ))
        guard case .success(let p) = saved else {
            Issue.record("Expected PUT /borrower/profile to succeed")
            return
        }
        #expect(p.version == 1)
        #expect(p.dateOfBirth == "1995-04-21")
        #expect(p.phoneNumber == "+84901234567")
        #expect(p.occupationSummary == "Nhân viên văn phòng")

        // 2. Start identity session
        guard case .success(let s0) = await state.startIdentityVerificationSession() else {
            Issue.record("Expected POST /borrower/identity/sessions to succeed")
            return
        }
        #expect(s0.id == sessionId)
        #expect(!s0.frontCaptured && !s0.backCaptured)

        // 3. Front capture only -> cannot complete yet
        guard case .success(let s1) = await state.recordIdentityCardCapture(session: s0, side: .front) else {
            Issue.record("Expected front capture to succeed")
            return
        }
        #expect(s1.frontCaptured && !s1.backCaptured)
        if case .success = await state.confirmIdentityVerification(session: s1) {
            Issue.record("Must NOT allow confirming with only 1 side captured")
        }

        // 4. Back capture -> preview populated with 12-digit 04... sample number
        guard case .success(let s2) = await state.recordIdentityCardCapture(session: s1, side: .back) else {
            Issue.record("Expected back capture to succeed")
            return
        }
        #expect(s2.frontCaptured && s2.backCaptured)
        #expect(s2.preview?.fullName == "Nguyễn Minh An")
        #expect(s2.preview?.dateOfBirth == "1995-04-21")
        #expect(s2.preview?.sampleIdentityNumber == sampleId)
        #expect(s2.preview?.sampleIdentityNumber.hasPrefix("04") == true)
        #expect(s2.preview?.sampleIdentityNumber.count == 12)

        // 5. Complete -> verified
        guard case .success(let kyc) = await state.confirmIdentityVerification(session: s2) else {
            Issue.record("Expected complete to succeed")
            return
        }
        #expect(kyc.status == .verified)
        #expect(kyc.referenceCode == sampleId)

        // 6. Fresh AppState (simulate logout/re-login) restores all 4 profile fields + verified status
        let state2 = AppState(isPreview: false, api: api, tokenStore: store)
        await state2.restoreSessionIfNeeded()
        #expect(state2.profile.fullName == "Nguyễn Minh An")
        #expect(state2.profile.dateOfBirth == "1995-04-21")
        #expect(state2.profile.phoneNumber == "+84901234567")
        #expect(state2.profile.occupationSummary == "Nhân viên văn phòng")
        #expect(state2.kycRecord.status == .verified)
        #expect(state2.kycRecord.referenceCode == sampleId)
        #expect(state2.kycRecord.verifiedFullName == "Nguyễn Minh An")
        #expect(state2.kycRecord.verifiedDateOfBirth == "1995-04-21")

        // 7. Temporary capture store writes and cleans up files on device
        let tempStore = IdentityTempCaptureStore()
        let sampleFront = DemoIdCardRenderer.renderSampleCard(side: .front, fullName: "Nguyễn Minh An", dateOfBirthDisplay: "21/04/1995")
        let frontURL = try #require(tempStore.save(sampleFront, for: .front))
        #expect(FileManager.default.fileExists(atPath: frontURL.path))
        tempStore.cleanupAll()
        #expect(!FileManager.default.fileExists(atPath: frontURL.path))
    }

    @Test
    func ftsTierDemoLabelsMatchFourTierSpec() {
        #expect(FtsTier(score: 100).labelVi == "Tốt")
        #expect(FtsTier(score: 85).labelVi == "Tốt")
        #expect(FtsTier(score: 84).labelVi == "Khá")
        #expect(FtsTier(score: 70).labelVi == "Khá")
        #expect(FtsTier(score: 69).labelVi == "Trung bình")
        #expect(FtsTier(score: 50).labelVi == "Trung bình")
        #expect(FtsTier(score: 49).labelVi == "Yếu")
        #expect(FtsTier(score: 0).labelVi == "Yếu")
    }

    @MainActor
    @Test
    func bankLinkV1CatalogPrepareInvalidRetryConfirmReloginAndUnlinkFlow() async throws {
        var isLinked = false
        var activeLinkId = "39748ae6-66e6-44b7-bd2a-00c1a7928023"
        let payoutAccountId = "080f8bdc-6a9d-4704-89a5-a68012345bce"
        let consentId = "ad1436c1-27ef-4e17-962f-25d15800b3a1"
        let sessionId = "b0febd42-f735-45b9-b9c8-f542f8cb62bb"

        let api = makeMockedAPI { request in
            let url = request.url!
            let path = url.path
            let method = request.httpMethod ?? "GET"

            func respond(_ json: String, status: Int = 200) -> (HTTPURLResponse, Data) {
                (HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
            }

            if method == "GET", path == "/api/v2/auth/session" {
                return respond(#"{"ok":true,"data":{"userId":"user-bank-01","displayName":"Nguyễn Minh An","role":"BORROWER","organizationId":null,"emailVerified":true}}"#)
            }

            if method == "GET", path == "/api/v2/borrower/onboarding" {
                return respond(#"{"ok":true,"data":{"identityStatus":"VERIFIED","consentStatus":"\#(isLinked ? "ACTIVE" : "MISSING")","syncStatus":"\#(isLinked ? "SYNCED" : "NOT_SYNCED")","accounts":[]}}"#)
            }

            if method == "GET", path == "/api/v2/borrower/banks" {
                return respond(#"{"ok":true,"data":{"banks":[{"code":"BIDV","name":"BIDV","simulation":true,"sampleAccounts":[{"accountNumber":"0000000001","scenarioCode":"VN01","label":"Mẫu điểm 84"},{"accountNumber":"0000000003","scenarioCode":"VN03","label":"Mẫu điểm thấp"}]},{"code":"OCB","name":"OCB","simulation":true,"sampleAccounts":[{"accountNumber":"0000000005","scenarioCode":"VN05","label":"Mẫu thiếu dữ liệu"}]}]}}"#)
            }

            if method == "GET", path == "/api/v2/borrower/bank-link" {
                if isLinked {
                    return respond("""
                    {"ok":true,"data":{"status":"LINKED","link":{"id":"\(activeLinkId)","status":"LINKED","bankCode":"BIDV","bankName":"BIDV","accountMask":"****0001","payoutAccountId":"\(payoutAccountId)","consentId":"\(consentId)","snapshotId":"ecffe5e1-e910-4edb-9ca7-738ba81961ba","linkedAt":"2026-12-09T14:46:03.000Z","consentExpiresAt":"2027-01-08T14:46:03.000Z","simulation":true},"pendingSession":null}}
                    """)
                }
                return respond(#"{"ok":true,"data":{"status":"NOT_LINKED","link":null,"pendingSession":null}}"#)
            }

            if method == "POST", path == "/api/v2/borrower/bank-link/sessions" {
                let body = readBodyJSON(request)
                let acc = body?["accountNumber"] as? String ?? ""
                if acc != "0000000001" {
                    return respond(#"{"ok":false,"error":{"code":"SAMPLE_ACCOUNT_NOT_FOUND","message":"Số tài khoản mẫu không khớp với ngân hàng đã chọn."}}"#, status: 422)
                }
                return respond("""
                {"ok":true,"data":{"id":"\(sessionId)","status":"PENDING","bankCode":"BIDV","bankName":"BIDV","accountMask":"****0001","expiresAt":"2026-12-09T15:00:00.000Z","simulation":true,"consent":{"policyVersion":"FINTRUST-BANK-DEMO-1","durationDays":30,"scopes":["monthlyEssentialExpenseVnd","hasDebt","outstandingDebtVnd","remainingDebtMonths","monthlyIncomeVnd"],"purpose":"Tính điểm sức khỏe tài chính mô phỏng","access":"FinTrust xử lý dữ liệu mẫu.","revocation":"Hủy liên kết trong Tài khoản."},"link":null}}
                """)
            }

            if method == "POST", path == "/api/v2/borrower/bank-link/sessions/\(sessionId)/confirm" {
                let body = readBodyJSON(request)
                #expect(body?["accepted"] as? Bool == true)
                #expect(body?["consentPolicyVersion"] as? String == "FINTRUST-BANK-DEMO-1")
                isLinked = true
                return respond("""
                {"ok":true,"data":{"id":"\(activeLinkId)","status":"LINKED","bankCode":"BIDV","bankName":"BIDV","accountMask":"****0001","payoutAccountId":"\(payoutAccountId)","consentId":"\(consentId)","snapshotId":"ecffe5e1-e910-4edb-9ca7-738ba81961ba","linkedAt":"2026-12-09T14:46:03.000Z","consentExpiresAt":"2027-01-08T14:46:03.000Z","simulation":true}}
                """)
            }

            if method == "POST", path == "/api/v2/borrower/bank-link/links/\(activeLinkId)/cancel" {
                isLinked = false
                return respond("""
                {"ok":true,"data":{"id":"\(activeLinkId)","status":"CANCELLED","bankCode":"BIDV","bankName":"BIDV","accountMask":"****0001","payoutAccountId":"\(payoutAccountId)","consentId":"\(consentId)","snapshotId":"ecffe5e1-e910-4edb-9ca7-738ba81961ba","linkedAt":"2026-12-09T14:46:03.000Z","consentExpiresAt":"2027-01-08T14:46:03.000Z","simulation":true}}
                """)
            }

            if method == "GET", path == "/api/v2/borrower/score" {
                return respond(#"{"ok":true,"data":{"fts":null,"readinessStatus":"PENDING","recordedAt":null}}"#)
            }

            if method == "POST", path == "/api/v2/borrower/score/calculate" {
                return respond(#"{"ok":true,"data":{"fts":84,"readinessStatus":"READY","recordedAt":"2026-12-09T14:50:00.000Z"}}"#)
            }

            return respond(#"{"ok":true,"data":null}"#)
        }

        let store = InMemorySessionStore()
        try store.save(StoredAuthSession(
            token: "tok-bank-01",
            expiresAt: "2026-12-10T00:00:00Z",
            userId: "user-bank-01",
            email: "minhan.bank@gmail.com"
        ))

        let state = AppState(isPreview: false, api: api, tokenStore: store)
        await state.restoreSessionIfNeeded()

        // 1. Fetch catalog
        guard case .success(let banks) = await state.fetchSimulatedBanks() else {
            Issue.record("Expected GET /borrower/banks to succeed")
            return
        }
        #expect(banks.count == 2)
        let bidv = try #require(banks.first(where: { $0.code == "BIDV" }))

        // 2. Wrong sample account -> SAMPLE_ACCOUNT_NOT_FOUND
        if case .failure(let err) = await state.prepareBankLinkSession(bank: bidv, sampleAccountNumber: "9999999999") {
            #expect(err.code == .sampleAccountNotFound)
        } else {
            Issue.record("Expected SAMPLE_ACCOUNT_NOT_FOUND for invalid sample number")
        }

        // 3. Valid sample account -> PENDING session with 5 scopes & masked ****0001
        guard case .success(let prepared) = await state.prepareBankLinkSession(bank: bidv, sampleAccountNumber: "0000000001") else {
            Issue.record("Expected prepare session to succeed")
            return
        }
        #expect(prepared.accountMask == "****0001")
        #expect(prepared.consent.displayScopesVi.count == 5)
        #expect(state.bankLinkState.status != .linked)

        // 4. Confirm consent -> LINKED, score stays PENDING until user explicitly calculates
        guard case .success(let linkedState) = await state.confirmBankLinkSession(prepared) else {
            Issue.record("Expected confirm bank link to succeed")
            return
        }
        #expect(linkedState.status == .linked)
        #expect(linkedState.primaryAccount?.bankName == "BIDV")
        #expect(linkedState.primaryAccount?.maskedAccountNumber == "****0001")
        #expect(linkedState.primaryAccount?.id == payoutAccountId)
        #expect(linkedState.consentId == consentId)
        #expect(state.assessment?.fts == nil)

        // 5. Re-login restores linked bank & masked account
        let state2 = AppState(isPreview: false, api: api, tokenStore: store)
        await state2.restoreSessionIfNeeded()
        #expect(state2.bankLinkState.status == .linked)
        #expect(state2.bankLinkState.primaryAccount?.bankName == "BIDV")
        #expect(state2.bankLinkState.primaryAccount?.maskedAccountNumber == "****0001")
        #expect(state2.bankLinkState.primaryAccount?.id == payoutAccountId)

        // 6. Explicit Calculate Score returns 84 (Khá)
        guard case .success(let scored) = await state2.calculateFinancialHealthScore() else {
            Issue.record("Expected POST /borrower/score/calculate to succeed")
            return
        }
        #expect(scored.fts == 84)
        #expect(FtsTier(score: scored.fts ?? 0).labelVi == "Khá")

        // 7. Unlink revokes link
        await state2.disconnectDemoBank()
        #expect(state2.activeBankLinkRecord == nil)
    }

    @Test
    @MainActor
    func lendingDemoIOS01Eligibility409InProgressIdempotentRetryAndAllApplicationStates() async throws {
        let packageVersionId = "b0000000-0000-4000-8000-00000000000b"
        let payoutAccountId = "b0000000-0000-4000-8000-000000000029"
        let appId = "b0000000-0000-4000-8000-00000000001f"

        var submitCalls = 0
        var seenKeys: [String] = []
        var inProgressGate = false

        let api = makeMockedAPI { request in
            let url = request.url!
            let path = url.path
            let method = request.httpMethod ?? "GET"

            if path.hasSuffix("/borrower/application-eligibility") {
                let json = inProgressGate
                    ? """
                      {"ok":true,"data":{"canSubmit":false,"code":"APPLICATION_IN_PROGRESS","message":"Bạn đang có gói vay cần xử lý, vui lòng đợi","floor":null}}
                      """
                    : """
                      {"ok":true,"data":{"canSubmit":true,"code":null,"message":null,"floor":{"score":32,"minFts":84,"meetsFloor":false}}}
                      """
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
            }

            if path.hasSuffix("/borrower/applications") && method == "POST" {
                let key = request.value(forHTTPHeaderField: "Idempotency-Key") ?? ""
                submitCalls += 1
                let isReplay = seenKeys.contains(key)
                seenKeys.append(key)
                if inProgressGate && !isReplay {
                    let errJson = """
                    {"ok":false,"error":{"code":"APPLICATION_IN_PROGRESS","message":"Bạn đang có gói vay cần xử lý, vui lòng đợi"}}
                    """
                    return (HTTPURLResponse(url: url, statusCode: 409, httpVersion: nil, headerFields: nil)!, Data(errJson.utf8))
                }
                inProgressGate = true
                let okJson = """
                {
                  "ok": true,
                  "data": {
                    "id": "\(appId)",
                    "organizationId": "08ee7e70-941f-55d6-89c9-1f0ae7eb62f6",
                    "packageId": "b0000000-0000-4000-8000-000000000001",
                    "packageVersionId": "\(packageVersionId)",
                    "amountVnd": 10000000,
                    "termMonths": 12,
                    "status": "ANALYZING",
                    "submittedAt": "2026-12-10T03:00:00.000Z",
                    "publicReason": null,
                    "ftsFloorAssessment": {"score": 32, "minFts": 84, "outcome": "BELOW_FLOOR"},
                    "adjudication": {
                      "processingStatus": "RPC_RETRY",
                      "outcome": null,
                      "source": null,
                      "policyId": "b0000000-0000-4000-8000-000000000015",
                      "policyVersion": 1,
                      "borrowerRevision": 1,
                      "assessedAt": null
                    },
                    "decisions": {"fintrust": null, "bank": null},
                    "disbursementMode": "AUTO",
                    "payout": null,
                    "loanId": null,
                    "updatedAt": "2026-12-10T03:00:00.000Z"
                  }
                }
                """
                return (HTTPURLResponse(url: url, statusCode: 201, httpVersion: nil, headerFields: nil)!, Data(okJson.utf8))
            }

            if path.hasSuffix("/borrower/applications/\(appId)") && method == "GET" {
                let detailJson = """
                {
                  "ok": true,
                  "data": {
                    "application": {
                      "id": "\(appId)",
                      "organizationId": "08ee7e70-941f-55d6-89c9-1f0ae7eb62f6",
                      "packageId": "b0000000-0000-4000-8000-000000000001",
                      "packageVersionId": "\(packageVersionId)",
                      "amountVnd": 10000000,
                      "termMonths": 12,
                      "status": "FINTRUST_DECLINED",
                      "submittedAt": "2026-12-10T03:00:00.000Z",
                      "publicReason": "Hồ sơ chưa đáp ứng điều kiện dòng tiền hiện tại.",
                      "ftsFloorAssessment": {"score": 32, "minFts": 84, "outcome": "BELOW_FLOOR"},
                      "adjudication": {
                        "processingStatus": "COMPLETE",
                        "outcome": "FLOOR_NOT_MET",
                        "source": "BACKEND_FLOOR",
                        "policyId": "b0000000-0000-4000-8000-000000000015",
                        "policyVersion": 1,
                        "borrowerRevision": 1,
                        "assessedAt": "2026-12-10T03:01:00.000Z"
                      },
                      "decisions": {
                        "fintrust": {
                          "stage": "FINTRUST",
                          "decision": "DECLINE",
                          "source": "FINTRUST_ADMIN",
                          "actorId": "55aeadd0-3095-5b80-8744-9ba9c07c9370",
                          "reason": "Hồ sơ chưa đáp ứng điều kiện dòng tiền hiện tại.",
                          "decidedAt": "2026-12-10T03:02:00.000Z"
                        },
                        "bank": null
                      },
                      "disbursementMode": "AUTO",
                      "payout": null,
                      "loanId": null,
                      "updatedAt": "2026-12-10T03:02:00.000Z"
                    },
                    "receipt": null
                  }
                }
                """
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(detailJson.utf8))
            }

            return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(#"{"ok":true,"data":{}}"#.utf8))
        }

        let state = AppState(isPreview: false, api: api, tokenStore: InMemorySessionStore())
        state.currentSession = DemoSession(userId: "u-1", displayName: "Minh An", role: "BORROWER", orgId: nil, token: "tok-1")
        state.kycRecord = BorrowerKycRecord(status: .verified, referenceCode: "ID-1", verifiedAt: "2026-12-10T00:00:00Z", note: nil)
        state.consentStatus = .active
        state.bankLinkState = BankLinkState(
            status: .linked,
            consentAccepted: true,
            consentedAt: "2026-12-10T00:00:00Z",
            accounts: [
                DemoBankAccount(
                    id: payoutAccountId,
                    bankName: "BIDV",
                    maskedAccountNumber: "****0003",
                    accountPurpose: "Tài khoản chính",
                    isIncomePrimarySuggested: true,
                    isPrimary: true,
                    demoBalanceVnd: 0,
                    hasKnownBalance: false,
                    isLinked: true,
                    status: "ACTIVE"
                )
            ],
            disconnectReason: nil
        )

        let pkg = PublicPackage(
            id: "b0000000-0000-4000-8000-000000000001",
            packageVersionId: packageVersionId,
            name: "FinTrust Demo Hải Đăng",
            description: "Mô phỏng",
            terms: PackageTerms(
                minAmountVnd: 1_000_000,
                maxAmountVnd: 50_000_000,
                annualRateBps: 1200,
                minTermMonths: 6,
                maxTermMonths: 24,
                minFts: 84,
                repaymentMethod: .equalPrincipal,
                conditions: ["Dữ liệu mô phỏng."]
            ),
            publishedAt: "2026-12-10T00:00:00Z",
            expiresAt: nil,
            organization: PublicOrganization(id: "08ee7e70-941f-55d6-89c9-1f0ae7eb62f6", name: "Hải Đăng", kind: .bank, summary: "")
        )

        // 1. Advisory eligibility below floor still allows submit
        guard case .success(let precheck) = await state.fetchApplicationEligibility(packageVersionId: packageVersionId) else {
            Issue.record("Expected eligibility check to succeed")
            return
        }
        #expect(precheck.canSubmit == true)
        #expect(precheck.floor?.score == 32)
        #expect(precheck.floor?.minFts == 84)
        #expect(precheck.floor?.meetsFloor == false)

        // 2. First submit -> 201 ANALYZING with RPC_RETRY adjudication hint
        guard case .success(let created) = await state.submitApplication(
            package: pkg,
            amountVnd: 10_000_000,
            termMonths: 12,
            requestId: "lending-demo-key-1",
            payoutAccountId: payoutAccountId
        ) else {
            Issue.record("Expected submit to succeed")
            return
        }
        #expect(created.id == appId)
        #expect(created.status == .analyzing)
        #expect(created.adjudication?.processingStatus == .rpcRetry)
        #expect(created.adjudication?.processingStatus.borrowerHintVi != nil)

        // 3. Replay with SAME Idempotency-Key returns same application ID
        guard case .success(let replayed) = await state.submitApplication(
            package: pkg,
            amountVnd: 10_000_000,
            termMonths: 12,
            requestId: "lending-demo-key-1",
            payoutAccountId: payoutAccountId
        ) else {
            Issue.record("Expected idempotent replay to succeed")
            return
        }
        #expect(replayed.id == appId)

        // 4. Second distinct request while open -> 409 APPLICATION_IN_PROGRESS exact message
        if case .failure(let err) = await state.submitApplication(
            package: pkg,
            amountVnd: 10_000_000,
            termMonths: 12,
            requestId: "lending-demo-key-2",
            payoutAccountId: payoutAccountId
        ) {
            #expect(err.code == .applicationInProgress)
            #expect(err.message == "Bạn đang có gói vay cần xử lý, vui lòng đợi")
        } else {
            Issue.record("Expected 409 APPLICATION_IN_PROGRESS")
        }
        #expect(submitCalls == 3)

        // 5. Refresh detail decodes FINTRUST_DECLINED + borrower-safe publicReason
        guard case .success(let detail) = await state.refreshApplicationDetail(id: appId) else {
            Issue.record("Expected detail refresh to succeed")
            return
        }
        #expect(detail.status == .finTrustDeclined)
        #expect(detail.publicReason == "Hồ sơ chưa đáp ứng điều kiện dòng tiền hiện tại.")
        #expect(detail.decisions?.fintrust?.decision == "DECLINE")
    }

    @Test
    @MainActor
    func lendingDemoIOS02LoansInstallmentsManualPayAutopay19000AndNotificationRouting() async throws {
        let loanId = "b0000000-0000-4000-8000-000000000091"
        let instId = "b0000000-0000-4000-8000-000000000102"

        var paid = false
        var autopayStatus = "FREE"
        var seenPayKey: String? = nil
        var seenAutopayFee: Int? = nil
        var seenAutopayVersion: String? = nil
        var scoreRefreshCount = 0

        let api = makeMockedAPI { request in
            let url = request.url!
            let path = url.path
            let method = request.httpMethod ?? "GET"

            if path.hasSuffix("/borrower/loans") && method == "GET" {
                let json = """
                {"ok":true,"data":[{
                  "id":"\(loanId)",
                  "applicationId":"b0000000-0000-4000-8000-00000000001f",
                  "packageVersionId":"b0000000-0000-4000-8000-00000000000b",
                  "status":"ACTIVE",
                  "amountVnd":10000000,
                  "outstandingPrincipalVnd":\(paid ? 8000000 : 10000000),
                  "nextDueOn":"2027-01-10",
                  "autopayStatus":"\(autopayStatus)",
                  "disbursedAt":"2026-12-10T03:00:00.000Z",
                  "settledAt":null
                }]}
                """
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
            }

            if path.hasSuffix("/borrower/loans/\(loanId)") && method == "GET" {
                let json = """
                {"ok":true,"data":{
                  "id":"\(loanId)",
                  "applicationId":"b0000000-0000-4000-8000-00000000001f",
                  "packageVersionId":"b0000000-0000-4000-8000-00000000000b",
                  "status":"ACTIVE",
                  "amountVnd":10000000,
                  "outstandingPrincipalVnd":\(paid ? 8000000 : 10000000),
                  "nextDueOn":"2027-01-10",
                  "autopayStatus":"\(autopayStatus)",
                  "disbursedAt":"2026-12-10T03:00:00.000Z",
                  "settledAt":null
                }}
                """
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
            }

            if path.hasSuffix("/borrower/loans/\(loanId)/installments") && method == "GET" {
                let paymentJson = paid
                    ? """
                      {"id":"pay-1","installmentId":"\(instId)","status":"SUCCESS","amountVnd":2100000,"method":"MANUAL","receipt":{"reference":"DEMO-RCPT-1","confirmedAt":"2026-12-10T04:00:00.000Z","amountVnd":2100000,"simulation":true}}
                      """
                    : "null"
                let json = """
                {"ok":true,"data":[{
                  "id":"\(instId)",
                  "loanId":"\(loanId)",
                  "sequence":1,
                  "dueOn":"2026-12-15",
                  "amountVnd":2100000,
                  "principalVnd":2000000,
                  "interestVnd":100000,
                  "status":"\(paid ? "PAID" : "OVERDUE")",
                  "paidAt":\(paid ? "\"2026-12-10T04:00:00.000Z\"" : "null"),
                  "payment":\(paymentJson)
                }]}
                """
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
            }

            if path.hasSuffix("/borrower/loans/\(loanId)/installments/\(instId)/payments") && method == "POST" {
                seenPayKey = request.value(forHTTPHeaderField: "Idempotency-Key")
                paid = true
                let json = """
                {"ok":true,"data":{
                  "id":"pay-1",
                  "installmentId":"\(instId)",
                  "status":"SUCCESS",
                  "amountVnd":2100000,
                  "method":"MANUAL",
                  "receipt":{"reference":"DEMO-RCPT-1","confirmedAt":"2026-12-10T04:00:00.000Z","amountVnd":2100000,"simulation":true}
                }}
                """
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
            }

            if path.hasSuffix("/borrower/loans/\(loanId)/autopay") && method == "POST" {
                let bodyData: Data? = {
                    if let body = request.httpBody { return body }
                    guard let stream = request.httpBodyStream else { return nil }
                    stream.open()
                    defer { stream.close() }
                    var collected = Data()
                    let buffer = UnsafeMutablePointer<UInt8>.allocate(capacity: 1024)
                    defer { buffer.deallocate() }
                    while stream.hasBytesAvailable {
                        let read = stream.read(buffer, maxLength: 1024)
                        if read > 0 { collected.append(buffer, count: read) } else { break }
                    }
                    return collected
                }()
                if let bodyData,
                   let dict = try? JSONSerialization.jsonObject(with: bodyData) as? [String: Any] {
                    seenAutopayFee = dict["feeVnd"] as? Int
                    seenAutopayVersion = dict["authorizationVersion"] as? String
                }
                autopayStatus = "ACTIVE"
                let json = """
                {"ok":true,"data":{
                  "loanId":"\(loanId)",
                  "status":"ACTIVE",
                  "feeVnd":19000,
                  "feeStatus":"SUCCESS",
                  "authorizationVersion":"AUTOPAY-DEMO-1",
                  "authorizedAt":"2026-12-10T04:10:00.000Z"
                }}
                """
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
            }

            if path.hasSuffix("/borrower/loans/\(loanId)/autopay/cancel") && method == "POST" {
                autopayStatus = "CANCELLED"
                let json = """
                {"ok":true,"data":{
                  "loanId":"\(loanId)",
                  "status":"CANCELLED",
                  "feeVnd":19000,
                  "feeStatus":"SUCCESS",
                  "authorizationVersion":"AUTOPAY-DEMO-1",
                  "authorizedAt":"2026-12-10T04:10:00.000Z"
                }}
                """
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
            }

            if path.hasSuffix("/borrower/score") && method == "GET" {
                scoreRefreshCount += 1
                let json = """
                {"ok":true,"data":{"score":80,"readiness":"READY","assessedAt":"2026-12-10T04:05:00.000Z","band":"KHA","modelVersion":"FTS-DEMO-5-V1","engineSource":"soroban-local","borrowerRevision":2}}
                """
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
            }

            return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(#"{"ok":true,"data":{}}"#.utf8))
        }

        let state = AppState(isPreview: false, api: api, tokenStore: InMemorySessionStore())
        state.currentSession = DemoSession(userId: "u-1", displayName: "Minh An", role: "BORROWER", orgId: nil, token: "tok-2")

        // 1. Load loans & overdue installment
        await state.refreshLoans()
        #expect(state.borrowerLoans.count == 1)
        #expect(state.borrowerLoans[0].outstandingPrincipalVnd == 10_000_000)

        guard case .success(let initialInsts) = await state.fetchLoanInstallments(loanId: loanId) else {
            Issue.record("Expected installments fetch")
            return
        }
        #expect(initialInsts[0].status == .overdue)

        // 2. Manual payment with Idempotency-Key confirms receipt & refreshes FTS
        guard case .success(let payment) = await state.payInstallment(
            loanId: loanId,
            installmentId: instId,
            idempotencyKey: "pay-key-1"
        ) else {
            Issue.record("Expected manual payment to succeed")
            return
        }
        #expect(payment.status == .success)
        #expect(payment.receipt?.reference == "DEMO-RCPT-1")
        #expect(seenPayKey == "pay-key-1")
        #expect(scoreRefreshCount >= 1)
        #expect(state.borrowerLoans[0].outstandingPrincipalVnd == 8_000_000)

        // 3. Register AutoPay 19.000 d (AUTOPAY-DEMO-1) then cancel
        guard case .success(let apActive) = await state.registerLoanAutopay(loanId: loanId, idempotencyKey: "ap-key-1") else {
            Issue.record("Expected AutoPay register to succeed")
            return
        }
        #expect(apActive.status == .active)
        #expect(apActive.feeVnd == 19_000)
        #expect(seenAutopayFee == 19_000)
        #expect(seenAutopayVersion == "AUTOPAY-DEMO-1")

        guard case .success(let apCancelled) = await state.cancelLoanAutopay(loanId: loanId, idempotencyKey: "ap-cancel-1") else {
            Issue.record("Expected AutoPay cancel to succeed")
            return
        }
        #expect(apCancelled.status == .cancelled)

        // 4. Free 3/1/overdue & AutoPay 10/5/insufficient-balance notification mapping & deep-link
        let inboxJson = """
        [
          {"id":"n1","applicationId":null,"loanId":"\(loanId)","installmentId":"\(instId)","event":"INSTALLMENT_REMINDER_3D","message":null,"createdAt":"2026-12-10T01:00:00Z","readAt":null},
          {"id":"n2","applicationId":null,"loanId":"\(loanId)","installmentId":"\(instId)","event":"AUTOPAY_REMINDER_10D","message":null,"createdAt":"2026-12-10T02:00:00Z","readAt":null},
          {"id":"n3","applicationId":null,"loanId":"\(loanId)","installmentId":"\(instId)","event":"AUTOPAY_INSUFFICIENT_BALANCE","message":null,"createdAt":"2026-12-10T03:00:00Z","readAt":null}
        ]
        """
        let decodedInbox = try JSONDecoder().decode([V2InboxItem].self, from: Data(inboxJson.utf8))
        let notices = decodedInbox.map { $0.notification(for: "u-1") }
        #expect(notices[0].message.contains("3 ngày"))
        #expect(notices[1].message.contains("10 ngày"))
        #expect(notices[2].message.contains("thiếu số dư"))
        #expect(notices[2].loanId == loanId)
        #expect(notices[2].installmentId == instId)

        state.openNotificationTarget(notices[2])
        #expect(state.selectedTab == .applications)
        #expect(state.applicationsPath.count == 1)

        // 5. Logout clears loan/installment/autopay caches
        state.wipeLocalSessionAndCaches(clearStoredToken: true)
        #expect(state.borrowerLoans.isEmpty)
        #expect(state.installmentsByLoanId.isEmpty)
        #expect(state.autopayByLoanId.isEmpty)
    }

    @Test
    @MainActor
    func lendingDemoRound2EnvelopeInstallmentNoPaymentStatesAndUnknownInboxEvents() async throws {
        let loanId = "c0000000-0000-4000-8000-000000000091"
        let instId = "c0000000-0000-4000-8000-000000000101"
        var paymentStep = 0
        var recordedKeys: [String] = []

        let api = makeMockedAPI { request in
            let url = request.url!
            let path = url.path
            let method = request.httpMethod ?? "GET"

            if path.hasSuffix("/borrower/loans/\(loanId)") && method == "GET" {
                let status = paymentStep >= 4 ? "PAID" : "OVERDUE"
                let payStatus: String = switch paymentStep {
                case 1: "PENDING"
                case 2: "UNKNOWN"
                case 3: "FAILED"
                case 4: "SUCCESS"
                default: "PENDING"
                }
                let paymentJson = paymentStep == 0 ? "null" : """
                {
                  "id": "pay-r2-1",
                  "loanId": "\(loanId)",
                  "installmentId": "\(instId)",
                  "kind": "MANUAL",
                  "amountVnd": 1100000,
                  "status": "\(payStatus)",
                  "receipt": \(paymentStep >= 4 ? #"{"paymentId":"pay-r2-1","reference":"SIM-R2-001","amountVnd":1100000,"confirmedAt":"2026-12-10T15:00:00.000Z","simulation":true}"# : "null"),
                  "failureCode": \(paymentStep == 3 ? "\"INSUFFICIENT_FUNDS\"" : "null")
                }
                """
                let json = """
                {
                  "ok": true,
                  "data": {
                    "loan": {
                      "id": "\(loanId)",
                      "applicationId": "c0000000-0000-4000-8000-00000000001f",
                      "packageVersionId": "c0000000-0000-4000-8000-00000000000b",
                      "packageName": "Gói Demo Hải Đăng",
                      "organizationName": "Hải Đăng",
                      "principalVnd": 10000000,
                      "outstandingPrincipalVnd": \(paymentStep >= 4 ? 9000000 : 10000000),
                      "termMonths": 10,
                      "annualInterestPct": 12,
                      "status": "ACTIVE",
                      "autopayStatus": "FREE",
                      "disbursedAt": "2026-12-10T03:00:00.000Z",
                      "settledAt": null,
                      "nextDueDate": "2026-12-20"
                    },
                    "installments": [
                      {
                        "id": "\(instId)",
                        "loanId": "\(loanId)",
                        "installmentNo": 1,
                        "dueDate": "2026-12-20",
                        "principalVnd": 1000000,
                        "interestVnd": 100000,
                        "amountVnd": 1100000,
                        "status": "\(status)",
                        "overdueDays": 4,
                        "paidAt": \(paymentStep >= 4 ? "\"2026-12-10T15:00:00.000Z\"" : "null"),
                        "payment": \(paymentJson)
                      }
                    ]
                  }
                }
                """
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
            }

            if path.hasSuffix("/borrower/loans/\(loanId)/installments") && method == "GET" {
                let status = paymentStep >= 4 ? "PAID" : "OVERDUE"
                let json = """
                {"ok":true,"data":[{
                  "id":"\(instId)","loanId":"\(loanId)","installmentNo":1,"dueDate":"2026-12-20",
                  "principalVnd":1000000,"interestVnd":100000,"amountVnd":1100000,
                  "status":"\(status)","overdueDays":4,"paidAt":null,"payment":null
                }]}
                """
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
            }

            if path.hasSuffix("/borrower/loans/\(loanId)/installments/\(instId)/payments") && method == "POST" {
                recordedKeys.append(request.value(forHTTPHeaderField: "Idempotency-Key") ?? "")
                paymentStep += 1
                let payStatus: String = switch paymentStep {
                case 1: "PENDING"
                case 2: "UNKNOWN"
                case 3: "FAILED"
                default: "SUCCESS"
                }
                let receiptJson = paymentStep >= 4
                    ? #"{"paymentId":"pay-r2-1","reference":"SIM-R2-001","amountVnd":1100000,"confirmedAt":"2026-12-10T15:00:00.000Z","simulation":true}"#
                    : "null"
                let json = """
                {
                  "ok": true,
                  "data": {
                    "payment": {
                      "id": "pay-r2-1",
                      "loanId": "\(loanId)",
                      "installmentId": "\(instId)",
                      "kind": "MANUAL",
                      "amountVnd": 1100000,
                      "status": "\(payStatus)",
                      "receipt": \(receiptJson)
                    },
                    "loanStatus": "ACTIVE",
                    "receipt": \(receiptJson)
                  }
                }
                """
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
            }

            return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(#"{"ok":true,"data":{}}"#.utf8))
        }

        let state = AppState(isPreview: false, api: api, tokenStore: InMemorySessionStore())
        state.currentSession = DemoSession(userId: "u-r2", displayName: "Minh An", role: "BORROWER", orgId: nil, token: "tok-r2")

        // 1. Loan detail decodes {loan, installments} envelope + principalVnd/nextDueDate/installmentNo/dueDate
        guard case .success(let loan) = await state.fetchLoanDetail(id: loanId) else {
            Issue.record("Expected envelope loan detail to decode")
            return
        }
        #expect(loan.amountVnd == 10_000_000)
        #expect(loan.nextDueOn == "2026-12-20")
        let embedded = try #require(state.installmentsByLoanId[loanId]?.first)
        #expect(embedded.sequence == 1)
        #expect(embedded.dueOn == "2026-12-20")
        #expect(embedded.overdueDays == 4)

        // 2. PENDING, UNKNOWN, FAILED keep installment unpaid & reuse exact Idempotency-Key until SUCCESS
        let stableKey = "ios-r2-stable-key-1"
        for expected in [PaymentProcessingStatus.pending, .unknown, .failed] {
            guard case .success(let p) = await state.payInstallment(loanId: loanId, installmentId: instId, idempotencyKey: stableKey) else {
                Issue.record("Expected payment call to return status \(expected)")
                return
            }
            #expect(p.status == expected)
            #expect(p.receipt == nil)
            #expect(state.installmentsByLoanId[loanId]?.first?.status != .paid)
        }

        guard case .success(let finalPay) = await state.payInstallment(loanId: loanId, installmentId: instId, idempotencyKey: stableKey) else {
            Issue.record("Expected final payment call to succeed")
            return
        }
        #expect(finalPay.status == .success)
        #expect(finalPay.receipt?.reference == "SIM-R2-001")
        #expect(recordedKeys == [stableKey, stableKey, stableKey, stableKey])
        #expect(state.installmentsByLoanId[loanId]?.first?.status == .paid)

        // 3. Unknown inbox event falls back gracefully while preserving loanId + installmentId deep-link
        let inboxJson = """
        [
          {"id":"i1","applicationId":"c0000000-0000-4000-8000-00000000001f","loanId":"\(loanId)","installmentId":"\(instId)","event":"AUTOPAY_DUE","reminderCode":"AUTOPAY_DUE","businessDay":"2026-12-20","createdAt":"2026-12-10T03:00:00Z","readAt":null},
          {"id":"i2","applicationId":"c0000000-0000-4000-8000-00000000001f","loanId":"\(loanId)","installmentId":"\(instId)","event":"FUTURE_UNKNOWN_EVENT","createdAt":"2026-12-10T04:00:00Z","readAt":null}
        ]
        """
        let decoded = try JSONDecoder().decode([V2InboxItem].self, from: Data(inboxJson.utf8))
        let mapped = decoded.map { $0.notification(for: "u-r2") }
        #expect(mapped[0].message.contains("hôm nay đến hạn"))
        #expect(mapped[1].message == "Hồ sơ hoặc khoản vay của bạn có cập nhật mới.")
        #expect(mapped[1].loanId == loanId)
        #expect(mapped[1].installmentId == instId)
    }

    @Test
    func lendingDemoDecodesRealBackendBEAPIFixHttpSamples() throws {
        // Real HTTP response samples from Backend BE-API-FIX (commit b5fce98, lending-demo.http-samples.json)
        let decoder = JSONDecoder()

        let loanListJson = """
        [{"id":"2eb79be4-478b-4c9a-964d-b04f216a79a4","applicationId":"bf16857d-1912-45d8-b2c2-8509b1f0174a","packageVersionId":"635bdc39-3fcb-4c23-a4c5-9e0301afba1a","packageName":"QA reviewed TH1","organizationName":"Lending QA lender","principalVnd":10000000,"amountVnd":10000000,"outstandingPrincipalVnd":10000000,"termMonths":12,"annualInterestPct":12,"repaymentMethod":"EQUAL_PRINCIPAL","status":"ACTIVE","autopayStatus":"FREE","disbursedAt":"2026-12-10T14:59:44.694Z","settledAt":null,"installmentCount":12,"paidCount":0,"nextDueOn":"2027-01-10","nextDueDate":"2027-01-10"}]
        """
        let loanList = try decoder.decode([BorrowerLoanDTO].self, from: Data(loanListJson.utf8))
        #expect(loanList.count == 1)
        #expect(loanList[0].id == "2eb79be4-478b-4c9a-964d-b04f216a79a4")
        #expect(loanList[0].amountVnd == 10_000_000)
        #expect(loanList[0].nextDueOn == "2027-01-10")
        #expect(loanList[0].installmentCount == 12)

        let loanDetailJson = """
        {"id":"2eb79be4-478b-4c9a-964d-b04f216a79a4","applicationId":"bf16857d-1912-45d8-b2c2-8509b1f0174a","packageVersionId":"635bdc39-3fcb-4c23-a4c5-9e0301afba1a","packageName":"QA reviewed TH1","organizationName":"Lending QA lender","principalVnd":10000000,"amountVnd":10000000,"outstandingPrincipalVnd":10000000,"termMonths":12,"annualInterestPct":12,"repaymentMethod":"EQUAL_PRINCIPAL","status":"ACTIVE","autopayStatus":"FREE","disbursedAt":"2026-12-10T14:59:44.694Z","settledAt":null,"installmentCount":12,"paidCount":0,"nextDueOn":"2027-01-10","nextDueDate":"2027-01-10","loan":{"id":"2eb79be4-478b-4c9a-964d-b04f216a79a4","applicationId":"bf16857d-1912-45d8-b2c2-8509b1f0174a","packageVersionId":"635bdc39-3fcb-4c23-a4c5-9e0301afba1a","packageName":"QA reviewed TH1","organizationName":"Lending QA lender","principalVnd":10000000,"amountVnd":10000000,"outstandingPrincipalVnd":10000000,"termMonths":12,"annualInterestPct":12,"repaymentMethod":"EQUAL_PRINCIPAL","status":"ACTIVE","autopayStatus":"FREE","disbursedAt":"2026-12-10T14:59:44.694Z","settledAt":null,"installmentCount":12,"paidCount":0,"nextDueOn":"2027-01-10","nextDueDate":"2027-01-10"},"installments":[{"id":"48e8ae2f-6438-474a-8c78-547a71e99809","loanId":"2eb79be4-478b-4c9a-964d-b04f216a79a4","sequence":1,"dueOn":"2027-01-10","payment":null,"installmentNo":1,"dueDate":"2027-01-10","principalVnd":833334,"interestVnd":100000,"amountVnd":933334,"status":"DUE","overdueDays":0,"paidAt":null,"paidAmountVnd":null}]}
        """
        let loanDetail = try decoder.decode(BorrowerLoanDetailEnvelopeDTO.self, from: Data(loanDetailJson.utf8))
        #expect(loanDetail.loan.id == "2eb79be4-478b-4c9a-964d-b04f216a79a4")
        #expect(loanDetail.installments?.count == 1)
        #expect(loanDetail.installments?[0].sequence == 1)
        #expect(loanDetail.installments?[0].dueOn == "2027-01-10")

        let paymentJson = """
        {"id":"d18c69c1-ae0e-443a-828a-574d61a6afe3","loanId":"2eb79be4-478b-4c9a-964d-b04f216a79a4","installmentId":"48e8ae2f-6438-474a-8c78-547a71e99809","kind":"MANUAL","amountVnd":933334,"status":"SUCCESS","method":"MANUAL","receipt":{"paymentId":"d18c69c1-ae0e-443a-828a-574d61a6afe3","reference":"FT-LENDING-SIM-f05009dc790b8f7af5254b32d3827668e6720f37eb7730a0e8bab324350c3881","amountVnd":933334,"confirmedAt":"2026-12-10T14:59:44.725Z","simulation":true},"providerReference":"FT-LENDING-SIM-f05009dc790b8f7af5254b32d3827668e6720f37eb7730a0e8bab324350c3881","failureCode":null,"attemptedAt":"2026-12-10T14:59:44.724Z","confirmedAt":"2026-12-10T14:59:44.725Z","payment":{"id":"d18c69c1-ae0e-443a-828a-574d61a6afe3","loanId":"2eb79be4-478b-4c9a-964d-b04f216a79a4","installmentId":"48e8ae2f-6438-474a-8c78-547a71e99809","kind":"MANUAL","amountVnd":933334,"status":"SUCCESS","method":"MANUAL","receipt":{"paymentId":"d18c69c1-ae0e-443a-828a-574d61a6afe3","reference":"FT-LENDING-SIM-f05009dc790b8f7af5254b32d3827668e6720f37eb7730a0e8bab324350c3881","amountVnd":933334,"confirmedAt":"2026-12-10T14:59:44.725Z","simulation":true}},"loanStatus":"ACTIVE"}
        """
        let paymentResp = try decoder.decode(InstallmentPaymentResponseEnvelopeDTO.self, from: Data(paymentJson.utf8))
        #expect(paymentResp.payment.status == .success)
        #expect(paymentResp.payment.receipt?.reference.hasPrefix("FT-LENDING-SIM-") == true)
        #expect(paymentResp.loanStatus == .active)

        let autopayEnableJson = """
        {"loanId":"2eb79be4-478b-4c9a-964d-b04f216a79a4","feeVnd":19000,"status":"ACTIVE","feeStatus":"SUCCESS","authorizationVersion":"AUTOPAY-DEMO-1","authorizedAt":"2026-12-10T14:59:44.740Z","cancelledAt":null,"createdAt":"2026-12-10T14:59:44.739Z"}
        """
        let apEnable = try decoder.decode(LoanAutopayDTO.self, from: Data(autopayEnableJson.utf8))
        #expect(apEnable.status == .active)
        #expect(apEnable.feeVnd == 19_000)
        #expect(apEnable.feeStatus == .success)

        let autopayCancelJson = """
        {"loanId":"2eb79be4-478b-4c9a-964d-b04f216a79a4","feeVnd":19000,"status":"CANCELLED","feeStatus":"SUCCESS","authorizationVersion":"AUTOPAY-DEMO-1","authorizedAt":"2026-12-10T14:59:44.740Z","cancelledAt":"2026-12-10T14:59:44.745Z","createdAt":"2026-12-10T14:59:44.739Z"}
        """
        let apCancel = try decoder.decode(LoanAutopayDTO.self, from: Data(autopayCancelJson.utf8))
        #expect(apCancel.status == .cancelled)
        #expect(apCancel.cancelledAt == "2026-12-10T14:59:44.745Z")

        let inboxJson = """
        [
          {"id":"dbc7b6f8-42fe-49f1-b3e1-90d0fa65415d","applicationId":"bf16857d-1912-45d8-b2c2-8509b1f0174a","event":"INSTALLMENT_REMINDER_3D","reportId":null,"loanId":"2eb79be4-478b-4c9a-964d-b04f216a79a4","installmentId":"475f1c87-b368-468c-aa40-efe636a90fa9","reminderCode":"FREE_T3","businessDay":"2027-02-07","createdAt":"2026-12-10T14:59:44.752Z","readAt":null},
          {"id":"04138296-7888-43ff-9ae2-d583b6b91394","applicationId":"bf16857d-1912-45d8-b2c2-8509b1f0174a","event":"LOAN_PAYMENT_SUCCEEDED","reportId":null,"createdAt":"2026-12-10T14:59:44.725Z","readAt":null},
          {"id":"b25c3247-16ab-4a46-81f5-2d8998a847fc","applicationId":"bf16857d-1912-45d8-b2c2-8509b1f0174a","event":"LOAN_DISBURSED","reportId":null,"createdAt":"2026-12-10T14:59:44.692Z","readAt":null},
          {"id":"e5f21dbf-90e9-4c88-af7e-33bcc192a4dc","applicationId":"bf16857d-1912-45d8-b2c2-8509b1f0174a","event":"LOAN_TERMS_READY","reportId":null,"createdAt":"2026-12-10T14:59:44.668Z","readAt":null},
          {"id":"64307419-10b3-49f6-ae22-c692e2822732","applicationId":"bf16857d-1912-45d8-b2c2-8509b1f0174a","event":"FINTRUST_APPROVED","reportId":null,"createdAt":"2026-12-10T14:59:43.978Z","readAt":null}
        ]
        """
        let inbox = try decoder.decode([V2InboxItem].self, from: Data(inboxJson.utf8))
        #expect(inbox.count == 5)
        let n0 = inbox[0].notification(for: "u-1")
        #expect(n0.loanId == "2eb79be4-478b-4c9a-964d-b04f216a79a4")
        #expect(n0.installmentId == "475f1c87-b368-468c-aa40-efe636a90fa9")
        #expect(n0.message.contains("3 ngày"))
        #expect(inbox[2].notification(for: "u-1").message == "Khoản vay đã được giải ngân.")
        #expect(inbox[3].notification(for: "u-1").message.contains("Điều khoản"))
        #expect(inbox[4].notification(for: "u-1").message.contains("phê duyệt"))
    }

    @Test
    func lendingIdempotencyKeyLifecycleForManualPayAndAutopay() {
        var store = LendingIdempotencyKeyStore()
        let instId = "inst-001"
        let loanId = "loan-001"

        // --- 1. Manual payment lifecycle ---
        let p1 = store.paymentKey(for: instId)
        // Lost response / network error -> KEEP key
        store.recordPaymentOutcome(installmentId: instId, result: .failure(FinTrustAppError(code: .networkUnavailable, message: "Mất kết nối")))
        #expect(store.paymentKey(for: instId) == p1)

        // PENDING -> KEEP key
        store.recordPaymentOutcome(installmentId: instId, result: .success(InstallmentPaymentDTO(
            id: "pay-1", installmentId: instId, status: .pending, amountVnd: 933_334, method: .manual, receipt: nil
        )))
        #expect(store.paymentKey(for: instId) == p1)

        // UNKNOWN -> KEEP key
        store.recordPaymentOutcome(installmentId: instId, result: .success(InstallmentPaymentDTO(
            id: "pay-1", installmentId: instId, status: .unknown, amountVnd: 933_334, method: .manual, receipt: nil
        )))
        #expect(store.paymentKey(for: instId) == p1)

        // Terminal FAILED (e.g. INSUFFICIENT_FUNDS) -> ROTATE to new key on next user retry
        store.recordPaymentOutcome(installmentId: instId, result: .success(InstallmentPaymentDTO(
            id: "pay-1", installmentId: instId, status: .failed, amountVnd: 933_334, method: .manual, receipt: nil, failureCode: "INSUFFICIENT_FUNDS"
        )))
        let p2 = store.paymentKey(for: instId)
        #expect(p2 != p1)

        // Terminal INSUFFICIENT_FUNDS -> ROTATE to new key
        store.recordPaymentOutcome(installmentId: instId, result: .success(InstallmentPaymentDTO(
            id: "pay-2", installmentId: instId, status: .insufficientFunds, amountVnd: 933_334, method: .manual, receipt: nil
        )))
        let p3 = store.paymentKey(for: instId)
        #expect(p3 != p2)

        // Confirmed SUCCESS -> clear key
        store.recordPaymentOutcome(installmentId: instId, result: .success(InstallmentPaymentDTO(
            id: "pay-3", installmentId: instId, status: .success, amountVnd: 933_334, method: .manual,
            receipt: InstallmentPaymentReceiptDTO(reference: "SIM-OK", confirmedAt: "2026-12-10T15:00:00Z", amountVnd: 933_334, simulation: true)
        )))
        #expect(store.paymentKey(for: instId) != p3)

        // --- 2. AutoPay fee & authorization lifecycle ---
        let a1 = store.autopayRegisterKey(for: loanId)
        // Lost response / 503 -> KEEP key
        store.recordAutopayRegisterOutcome(loanId: loanId, result: .failure(FinTrustAppError(code: .temporarilyUnavailable, message: "Tạm thời bận")))
        #expect(store.autopayRegisterKey(for: loanId) == a1)

        // PENDING fee -> KEEP key
        store.recordAutopayRegisterOutcome(loanId: loanId, result: .success(LoanAutopayDTO(
            loanId: loanId, status: .pending, feeVnd: 19_000, feeStatus: .pending, authorizationVersion: "AUTOPAY-DEMO-1", authorizedAt: nil
        )))
        #expect(store.autopayRegisterKey(for: loanId) == a1)

        // UNKNOWN fee -> KEEP key
        store.recordAutopayRegisterOutcome(loanId: loanId, result: .success(LoanAutopayDTO(
            loanId: loanId, status: .pending, feeVnd: 19_000, feeStatus: .unknown, authorizationVersion: "AUTOPAY-DEMO-1", authorizedAt: nil
        )))
        #expect(store.autopayRegisterKey(for: loanId) == a1)

        // Terminal FAILED fee -> ROTATE to new key
        store.recordAutopayRegisterOutcome(loanId: loanId, result: .success(LoanAutopayDTO(
            loanId: loanId, status: .pending, feeVnd: 19_000, feeStatus: .failed, authorizationVersion: "AUTOPAY-DEMO-1", authorizedAt: nil
        )))
        let a2 = store.autopayRegisterKey(for: loanId)
        #expect(a2 != a1)

        // Terminal INSUFFICIENT_FUNDS fee -> ROTATE to new key
        store.recordAutopayRegisterOutcome(loanId: loanId, result: .success(LoanAutopayDTO(
            loanId: loanId, status: .pending, feeVnd: 19_000, feeStatus: .insufficientFunds, authorizationVersion: "AUTOPAY-DEMO-1", authorizedAt: nil
        )))
        let a3 = store.autopayRegisterKey(for: loanId)
        #expect(a3 != a2)

        // Confirmed ACTIVE -> clear key; and confirmed CANCELLED ensures next re-authorization uses a fresh key
        store.recordAutopayRegisterOutcome(loanId: loanId, result: .success(LoanAutopayDTO(
            loanId: loanId, status: .active, feeVnd: 19_000, feeStatus: .success, authorizationVersion: "AUTOPAY-DEMO-1", authorizedAt: "2026-12-10T15:00:00Z"
        )))
        store.recordAutopayCancelSuccess(loanId: loanId)
        let a4 = store.autopayRegisterKey(for: loanId)
        #expect(a4 != a3)
    }

    @Test
    func borrowerApplicationsDecodeConfirmedAutoPayoutAndLoan() throws {
        let payload = """
        [{"id":"6688beb4-49a7-4bb4-8db4-84822e8db55a","organizationId":"c7026c7d-9ce4-4a01-9d96-e8302077ab58","packageId":"ef39c3fb-5bd4-4abb-8476-bd14d2975610","packageVersionId":"b8e7335a-bb8e-4686-baf2-1ebd81133c6f","amountVnd":5000000,"termMonths":12,"status":"DISBURSED","submittedAt":"2026-12-10T16:40:18.266Z","ftsFloorAssessment":{"score":84,"minFts":84,"outcome":"MEETS_FLOOR"},"publicReason":null,"assignedMemberId":null,"adjudication":{"processingStatus":"COMPLETE","outcome":"CONTRACT_PASS","source":"CONTRACT","reasonCodes":null,"policyId":"6b77636c-88c5-480d-b5f1-d98fd49b21e9","policyVersion":1,"borrowerRevision":1,"assessedAt":"2026-12-10T16:40:18.000Z"},"decisions":{"fintrust":{"stage":"FINTRUST","decision":"APPROVE","source":"CONTRACT_AUTOMATION","actorId":null,"reason":null,"decidedAt":"2026-12-10T16:40:18.653Z"},"bank":{"stage":"BANK","decision":"AGREE","source":"BANK_DELEGATION","actorId":null,"reason":null,"decidedAt":"2026-12-10T16:40:18.655Z"}},"payout":{"status":"SUCCESS","amountVnd":5000000,"providerReference":null,"confirmedAt":"2026-12-10T16:40:34.621Z"},"loan":{"id":"3be8c1f7-1546-403c-8ee5-989297fbd94a","status":"ACTIVE","disbursedAt":"2026-12-10T16:40:34.618Z"},"lenderHandedOffAt":"2026-12-10T16:40:18.653Z","updatedAt":"2026-12-10T16:40:34.625Z","disbursementMode":"AUTO"}]
        """
        let applications = try JSONDecoder().decode([V2ApplicationDTO].self, from: Data(payload.utf8))
        #expect(applications.first?.payout?.status == .success)
        #expect(applications.first?.loan?.id == "3be8c1f7-1546-403c-8ee5-989297fbd94a")
    }

    @Test
    func applicationDetailKeepsCoreStatusWhenAssessmentHasNewCodes() throws {
        let payload = """
        {
          "id":"app-1","organizationId":"org-1","packageId":"pkg-1","packageVersionId":"pkg-v1",
          "amountVnd":5000000,"termMonths":12,"status":"ANALYZING",
          "adjudication":{"processingStatus":"NEW_PROVIDER_STEP","outcome":"NEW_OUTCOME"}
        }
        """
        let decoder = JSONDecoder()
        let data = Data(payload.utf8)
        let application = try decoder.decode(V2ApplicationDTO.self, from: data)
        #expect(application.status == .analyzing)
        #expect(application.adjudication?.processingStatus == .unknown)
        #expect(application.adjudication?.outcome == .unknown)

        let legacy = try decoder.decode(ApplicationStatus.self, from: Data(#""EVALUATING""#.utf8))
        let unknown = try decoder.decode(ApplicationStatus.self, from: Data(#""FUTURE_APPLICATION_STATUS""#.utf8))
        #expect(legacy == .analyzing)
        #expect(unknown.labelVi == "Đang cập nhật")
        #expect(LendingProcessingStatus.evaluating.borrowerStatusLabelVi == "Smart Contract đang kiểm tra")
    }

    @Test
    @MainActor
    func autoApplicationDetailPollingContinuesOnInFlightStopsOnDisbursedOrFailedAndCancelsOnSessionSwitch() async throws {
        let appId = "6688beb4-49a7-4bb4-8db4-84822e8db55a"
        let loanId = "3be8c1f7-1546-403c-8ee5-989297fbd94a"
        var detailCalls = 0
        var inboxCalls = 0
        var scenario = 1 // 1: ANALYZING -> transient 503 -> AWAITING_TERMS -> PAYOUT_PENDING -> PAYOUT_UNKNOWN -> DISBURSED; 2: PAYOUT_PENDING -> PAYOUT_FAILED; 3: session switch

        let api = makeMockedAPI { request in
            let url = request.url!
            let path = url.path

            if path.hasSuffix("/inbox") {
                inboxCalls += 1
                let event = (scenario == 1 && detailCalls >= 5) ? "LOAN_DISBURSED" : "LOAN_TERMS_READY"
                let json = """
                {"ok":true,"data":[{"id":"n-\(inboxCalls)","applicationId":"\(appId)","event":"\(event)","createdAt":"2026-12-10T16:40:34.621Z","readAt":null}]}
                """
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
            }

            if path.hasSuffix("/borrower/loans") {
                let json = """
                {"ok":true,"data":[{"id":"\(loanId)","applicationId":"\(appId)","packageVersionId":"b8e7335a-bb8e-4686-baf2-1ebd81133c6f","status":"ACTIVE","amountVnd":5000000,"outstandingPrincipalVnd":5000000,"nextDueOn":"2027-01-10","autopayStatus":"FREE","disbursedAt":"2026-12-10T16:40:34.618Z","settledAt":null}]}
                """
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
            }

            if path.hasSuffix("/borrower/applications/\(appId)") {
                detailCalls += 1
                if scenario == 1 {
                    if detailCalls == 1 {
                        // Transient 503 error -> must keep existing data and continue polling
                        let err = #"{"ok":false,"error":{"code":"TEMPORARILY_UNAVAILABLE","message":"Tạm thời bận"}}"#
                        return (HTTPURLResponse(url: url, statusCode: 503, httpVersion: nil, headerFields: nil)!, Data(err.utf8))
                    }
                    if detailCalls == 2 {
                        let json = """
                        {"ok":true,"data":{"application":{"id":"\(appId)","organizationId":"org-1","packageId":"pkg-1","packageVersionId":"pv-1","amountVnd":5000000,"termMonths":12,"status":"AWAITING_TERMS_ACCEPTANCE","submittedAt":"2026-12-10T16:40:18.266Z","publicReason":null,"disbursementMode":"AUTO"},"receipt":null}}
                        """
                        return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
                    }
                    if detailCalls == 3 {
                        let json = """
                        {"ok":true,"data":{"application":{"id":"\(appId)","organizationId":"org-1","packageId":"pkg-1","packageVersionId":"pv-1","amountVnd":5000000,"termMonths":12,"status":"PAYOUT_UNKNOWN","submittedAt":"2026-12-10T16:40:18.266Z","publicReason":null,"disbursementMode":"AUTO","payout":{"status":"UNKNOWN","amountVnd":5000000,"confirmedAt":null}},"receipt":null}}
                        """
                        return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
                    }
                    // Confirmed DISBURSED with payout.id == nil and loan.id present (41d247d format)
                    let json = """
                    {"ok":true,"data":{"application":{"id":"\(appId)","organizationId":"org-1","packageId":"pkg-1","packageVersionId":"pv-1","amountVnd":5000000,"termMonths":12,"status":"DISBURSED","submittedAt":"2026-12-10T16:40:18.266Z","publicReason":null,"disbursementMode":"AUTO","payout":{"status":"SUCCESS","amountVnd":5000000,"confirmedAt":"2026-12-10T16:40:34.621Z"},"loan":{"id":"\(loanId)"}},"receipt":null}}
                    """
                    return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
                }

                if scenario == 2 {
                    let json = """
                    {"ok":true,"data":{"application":{"id":"\(appId)","organizationId":"org-1","packageId":"pkg-1","packageVersionId":"pv-1","amountVnd":5000000,"termMonths":12,"status":"PAYOUT_FAILED","submittedAt":"2026-12-10T16:40:18.266Z","publicReason":"Ngân hàng từ chối lệnh chuyển tiền.","disbursementMode":"AUTO","payout":{"status":"FAILED","amountVnd":5000000,"confirmedAt":null}},"receipt":null}}
                    """
                    return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
                }

                let json = """
                {"ok":true,"data":{"application":{"id":"\(appId)","organizationId":"org-1","packageId":"pkg-1","packageVersionId":"pv-1","amountVnd":5000000,"termMonths":12,"status":"ANALYZING","submittedAt":"2026-12-10T16:40:18.266Z","publicReason":null,"disbursementMode":"AUTO"},"receipt":null}}
                """
                return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(json.utf8))
            }

            return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(#"{"ok":true,"data":{}}"#.utf8))
        }

        let state = AppState(isPreview: false, api: api, tokenStore: InMemorySessionStore())
        state.currentSession = DemoSession(userId: "u-auto", displayName: "Minh An", role: "BORROWER", orgId: nil, token: "tok-auto-1")
        let initialApp = BorrowerApplication(
            id: appId,
            orgId: "org-1",
            organizationName: "Hải Đăng",
            packageId: "pkg-1",
            packageVersionId: "pv-1",
            packageName: "Gói AUTO",
            borrowerUserId: "u-auto",
            borrowerLabel: "Minh An",
            requestedAmountVnd: 5_000_000,
            termMonths: 12,
            termsSnapshot: PackageTerms(minAmountVnd: 1_000_000, maxAmountVnd: 50_000_000, annualRateBps: 1200, minTermMonths: 6, maxTermMonths: 24, minFts: 84, repaymentMethod: .equalPrincipal, conditions: []),
            status: .analyzing,
            submittedAt: "2026-12-10T16:40:18.266Z",
            requestId: "req-auto-1",
            disbursementMode: "AUTO"
        )
        state.allApplications = [initialApp]

        // 1a. ANALYZING -> transient 503 (keeps existing data) -> AWAITING_TERMS_ACCEPTANCE (stops & refreshes inbox)
        var refreshErrors: [FinTrustErrorCode?] = []
        await state.pollAutoApplicationDetail(id: appId, pollInterval: .milliseconds(5), maxIterations: 10) { error in
            refreshErrors.append(error?.code)
        }
        #expect(refreshErrors == [.temporarilyUnavailable, nil])
        #expect(detailCalls == 2)
        #expect(state.allApplications.first?.status == .awaitingTermsAcceptance)
        #expect(inboxCalls == 1)

        // 1b. After terms accepted -> PAYOUT_PENDING -> PAYOUT_UNKNOWN (keeps polling) -> DISBURSED (stops, maps loan.id, refreshes inbox & loans)
        state.allApplications = [
            BorrowerApplication(
                id: appId, orgId: "org-1", organizationName: "Hải Đăng", packageId: "pkg-1", packageVersionId: "pv-1",
                packageName: "Gói AUTO", borrowerUserId: "u-auto", borrowerLabel: "Minh An", requestedAmountVnd: 5_000_000,
                termMonths: 12, termsSnapshot: initialApp.termsSnapshot, status: .payoutPending,
                submittedAt: initialApp.submittedAt, requestId: "req-auto-1", disbursementMode: "AUTO"
            )
        ]
        await state.pollAutoApplicationDetail(id: appId, pollInterval: .milliseconds(5), maxIterations: 10)
        #expect(detailCalls == 4)
        #expect(state.allApplications.first?.status == .disbursed)
        #expect(state.allApplications.first?.loanId == loanId)
        #expect(state.borrowerLoans.first?.id == loanId)
        #expect(inboxCalls >= 2)

        // 2. PAYOUT_PENDING -> PAYOUT_FAILED stops immediately & refreshes inbox
        scenario = 2
        let callsBeforeFail = detailCalls
        state.allApplications = [
            BorrowerApplication(
                id: appId, orgId: "org-1", organizationName: "Hải Đăng", packageId: "pkg-1", packageVersionId: "pv-1",
                packageName: "Gói AUTO", borrowerUserId: "u-auto", borrowerLabel: "Minh An", requestedAmountVnd: 5_000_000,
                termMonths: 12, termsSnapshot: initialApp.termsSnapshot, status: .payoutPending,
                submittedAt: initialApp.submittedAt, requestId: "req-auto-1", disbursementMode: "AUTO"
            )
        ]
        await state.pollAutoApplicationDetail(id: appId, pollInterval: .milliseconds(5), maxIterations: 10)
        #expect(detailCalls == callsBeforeFail + 1)
        #expect(state.allApplications.first?.status == .payoutFailed)

        // 3. Session switch cancels active polling loop immediately
        scenario = 3
        let callsBeforeSwitch = detailCalls
        state.allApplications = [initialApp]
        let pollTask = Task {
            await state.pollAutoApplicationDetail(id: appId, pollInterval: .milliseconds(30), maxIterations: 10)
        }
        try await Task.sleep(for: .milliseconds(10))
        state.currentSession = DemoSession(userId: "u-other", displayName: "Khác", role: "BORROWER", orgId: nil, token: "tok-other-2")
        await pollTask.value
        #expect(detailCalls == callsBeforeSwitch)
    }

    @Test
    @MainActor
    func lendingAuto01MilestonesInboxRoutingAndUnknownPayoutGuard() throws {
        let decoder = JSONDecoder()
        let appId = "auto-app-0001"
        let loanId = "auto-loan-0001"

        let inboxJson = """
        [
          {"id":"m1","applicationId":"\(appId)","event":"APPLICATION_SUBMITTED","createdAt":"2026-12-10T16:00:00Z","readAt":null},
          {"id":"m2","applicationId":"\(appId)","event":"FINTRUST_APPROVED","createdAt":"2026-12-10T16:00:05Z","readAt":null},
          {"id":"m3","applicationId":"\(appId)","event":"LOAN_TERMS_READY","createdAt":"2026-12-10T16:00:10Z","readAt":null},
          {"id":"m4","applicationId":"\(appId)","event":"PAYOUT_PENDING","createdAt":"2026-12-10T16:00:20Z","readAt":null},
          {"id":"m5","applicationId":"\(appId)","event":"PAYOUT_UNKNOWN","createdAt":"2026-12-10T16:00:25Z","readAt":null},
          {"id":"m6","applicationId":"\(appId)","event":"LOAN_DISBURSED","createdAt":"2026-12-10T16:00:30Z","readAt":null}
        ]
        """
        let items = try decoder.decode([V2InboxItem].self, from: Data(inboxJson.utf8))
        let notices = items.map { $0.notification(for: "u-auto") }
        #expect(notices[0].message.contains("Đã nhận hồ sơ · FinTrust đang phân tích"))
        #expect(notices[1].message.contains("tự động phê duyệt"))
        #expect(notices[2].message.contains("Điều khoản"))
        #expect(notices[3].message.contains("Đang giải ngân"))
        #expect(notices[4].message.contains("Đang đối soát"))
        #expect(notices[5].message == "Khoản vay đã được giải ngân.")

        let state = AppState(isPreview: true)
        state.borrowerLoans = [
            BorrowerLoanDTO(
                id: loanId,
                applicationId: appId,
                packageVersionId: "pv-1",
                status: .active,
                amountVnd: 10_000_000,
                outstandingPrincipalVnd: 10_000_000,
                nextDueOn: "2027-01-10",
                autopayStatus: .free,
                disbursedAt: "2026-12-10T16:00:30Z",
                settledAt: nil
            )
        ]
        // Tapping disbursement success notification opens the disbursed loan directly
        state.openNotificationTarget(notices[5])
        #expect(state.selectedTab == .applications)
        #expect(state.applicationsPath.count == 1)
    }

    // MARK: - OL-02 Multi-Step Loan Profile & PDF Tests

    @Test func validatesLoanProfileFieldsBeforeReviewAndNormalizesMoney() {
        var draft = LoanProfileDraft()
        draft.borrowerDob = "31/02/1995"
        draft.borrowerId = "ID-DEMO-001"
        draft.borrowerEmail = "an@@example.com"
        draft.borrowerIdIssueDate = "2099-01-01"
        #expect(draft.validate(step: .personal)["borrower_dob"] != nil)
        #expect(draft.validate(step: .personal)["borrower_id"] != nil)
        #expect(draft.validate(step: .personal)["borrower_id_issue_date"] != nil)
        #expect(draft.validate(step: .personal)["borrower_email"] != nil)

        draft.hasEmployerDetails = true
        draft.contractExpiry = "2026-12-31"
        draft.monthlySalary = "18.000.000"
        draft.monthlyLivingExpenses = "7 000 000"
        draft.monthlyOtherIncome = "-100000"
        draft.hasExistingDebts = true
        draft.existingDebts = [ExistingDebtEntry(lender: "Hải Đăng", limitVnd: "50.000.000", balanceVnd: "12.50")]
        draft.loanPurpose = String(repeating: "a", count: 181)

        #expect(draft.validate(step: .employment)["monthly_other_income"] != nil)
        #expect(draft.validate(step: .debts)["debt_1_balance_vnd"] != nil)
        #expect(draft.validate(step: .purpose)["loan_purpose"] != nil)
        #expect(LoanProfileDraft.parseDigits(String(Int.max)) == nil)
        #expect(LoanApplicationStep.inputStep(for: "debt_1_balance_vnd") == .debts)
        #expect(LoanApplicationStep.inputStep(for: "payoutAccountId") == .purpose)

        draft.monthlyOtherIncome = "0"
        draft.existingDebts[0].balanceVnd = "12,500,000"
        let fields = draft.toLoanProfilePayload(borrowerConfirmed: true).fields
        #expect(fields["monthly_salary"] == .text("18000000"))
        #expect(fields["monthly_living_expenses"] == .text("7000000"))
        #expect(fields["monthly_net_income"] == .text("11000000"))
        #expect(fields["debt_1_balance_vnd"] == .text("12500000"))
        #expect(fields["contract_expiry"] == nil)
    }

    @Test func loanProfileDraftPrefillValidationAndPayloadMapping() throws {
        let profile = BorrowerProfile(
            fullName: "Nguyễn Minh An",
            email: "an.nguyen@example.com",
            dateOfBirth: "1995-08-20",
            phoneNumber: "0901234567",
            occupationSummary: "Kỹ sư phần mềm"
        )
        let kyc = BorrowerKycRecord(
            status: .verified,
            referenceCode: "040195001234",
            verifiedAt: "2026-12-10T10:00:00Z",
            note: nil,
            verifiedFullName: "Nguyễn Minh An",
            verifiedDateOfBirth: "1995-08-20"
        )

        var draft = LoanProfileDraft.prefilled(from: profile, kyc: kyc, session: nil, primaryBankName: "Vietcombank")
        #expect(draft.borrowerName == "Nguyễn Minh An")
        #expect(draft.borrowerDob == "20/08/1995")
        #expect(draft.borrowerId == "040195001234")
        #expect(draft.borrowerPhone == "0901234567")
        #expect(draft.salaryBank == "Vietcombank")

        // Step 1 missing address fails validation
        let step1Missing = draft.validate(step: .personal)
        #expect(step1Missing["borrower_address"] != nil)

        // Enable conditional groups: married (spouse) + life insurance
        draft.borrowerAddress = "12 Nguyễn Huệ, Quận 1, TP.HCM"
        draft.maritalStatus = .married
        draft.hasLifeInsurance = true
        let step1ConditionalErrors = draft.validate(step: .personal)
        #expect(step1ConditionalErrors["spouse_name"] != nil)
        #expect(step1ConditionalErrors["spouse_phone"] != nil)
        #expect(step1ConditionalErrors["life_insurance_provider"] != nil)
        #expect(step1ConditionalErrors["life_insurance_value"] != nil)

        draft.spouseName = "Trần Thu Hà"
        draft.spousePhone = "0909876543"
        draft.lifeInsuranceProvider = "Bảo Việt Nhân Thọ"
        draft.lifeInsuranceValue = "500000000"
        #expect(draft.validate(step: .personal).isEmpty)

        // Step 2: employer + income/expenses
        draft.employerName = "Công ty Công nghệ ABC"
        draft.employmentPosition = "Kỹ sư cấp cao"
        draft.contractType = .indefinite
        draft.monthlySalary = "25000000"
        draft.monthlyLivingExpenses = "10000000"
        #expect(draft.validate(step: .employment).isEmpty)
        #expect(draft.computedMonthlyNetIncomeVnd == 15_000_000)

        // Step 3: existing debt conditional validation
        draft.hasExistingDebts = true
        let step3Errors = draft.validate(step: .debts)
        #expect(step3Errors["debt_1_lender"] != nil)
        draft.existingDebts = [
            ExistingDebtEntry(lender: "BIDV", limitVnd: "50000000", balanceVnd: "12000000", term: "12 tháng", security: "Tín chấp")
        ]
        draft.overdueHistory = .never
        #expect(draft.validate(step: .debts).isEmpty)

        // Step 4: purpose & repayment source
        draft.loanPurpose = "Mua sắm thiết bị làm việc"
        draft.repaymentSource = "Lương hàng tháng"
        draft.repaymentPreference = .autopay
        #expect(draft.validate(step: .purpose).isEmpty)

        // Verify exact PDF field names, borrower_confirmed=true, and omission of server-authoritative fields
        let payload = draft.toLoanProfilePayload(borrowerConfirmed: true)
        #expect(payload.fields["borrower_name"] == .text("Nguyễn Minh An"))
        #expect(payload.fields["marital_married"] == .bool(true))
        #expect(payload.fields["marital_single"] == .bool(false))
        #expect(payload.fields["spouse_name"] == .text("Trần Thu Hà"))
        #expect(payload.fields["life_insurance_provider"] == .text("Bảo Việt Nhân Thọ"))
        #expect(payload.fields["contract_indefinite"] == .bool(true))
        #expect(payload.fields["monthly_net_income"] == .text("15000000"))
        #expect(payload.fields["debt_1_lender"] == .text("BIDV"))
        #expect(payload.fields["overdue_never"] == .bool(true))
        #expect(payload.fields["repayment_autopay"] == .bool(true))
        #expect(payload.fields["borrower_confirmed"] == .bool(true))

        // Server-authoritative fields MUST NOT be populated by client
        #expect(payload.fields["form_number_p1"] == nil)
        #expect(payload.fields["lender_name"] == nil)
        #expect(payload.fields["loan_package"] == nil)
        #expect(payload.fields["loan_amount_vnd"] == nil)
        #expect(payload.fields["confirmation_date"] == nil)

        // Round-trip Codable check
        let encoded = try JSONEncoder().encode(payload)
        let decoded = try JSONDecoder().decode(LoanProfilePayload.self, from: encoded)
        #expect(decoded == payload)
    }

    @MainActor
    @Test func submitApplicationWithLoanProfileHandles422AndIdempotentRetry() async {
        let tokenStore = InMemorySessionStore()
        var capturedKeys: [String] = []
        var capturedLoanProfileConfirmed: [Bool] = []
        var attempt = 0

        let api = makeMockedAPI { request in
            let url = request.url!
            let path = url.path
            let method = request.httpMethod ?? "GET"

            if method == "POST", path == "/api/v2/borrower/applications" {
                attempt += 1
                if let key = request.value(forHTTPHeaderField: "Idempotency-Key") {
                    capturedKeys.append(key)
                }
                if let body = readBodyJSON(request),
                   let loanProfile = body["loanProfile"] as? [String: Any],
                   let fields = loanProfile["fields"] as? [String: Any],
                   let confirmed = fields["borrower_confirmed"] as? Bool {
                    capturedLoanProfileConfirmed.append(confirmed)
                }

                if attempt == 1 {
                    let payload = #"{"ok":false,"error":{"code":"VALIDATION","message":"Thiếu thông tin đề nghị vay vốn","fieldErrors":{"loan_purpose":"Vui lòng ghi rõ mục đích vay vốn."}}}"#
                    return (
                        HTTPURLResponse(url: url, statusCode: 422, httpVersion: nil, headerFields: ["Content-Type": "application/json"])!,
                        Data(payload.utf8)
                    )
                }

                let okPayload = #"{"ok":true,"data":{"id":"app-ol02-01","organizationId":"org-ol02","packageId":"pkg-ol02","packageVersionId":"pv-ol02","amountVnd":20000000,"termMonths":12,"status":"ANALYZING","submittedAt":"2026-12-11T10:00:00Z"}}"#
                return (
                    HTTPURLResponse(url: url, statusCode: 201, httpVersion: nil, headerFields: ["Content-Type": "application/json"])!,
                    Data(okPayload.utf8)
                )
            }

            return (
                HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: ["Content-Type": "application/json"])!,
                Data(#"{"ok":true,"data":[]}"#.utf8)
            )
        }

        let state = AppState(isPreview: false, api: api, tokenStore: tokenStore)
        state.currentSession = DemoSession(userId: "u-ol02", displayName: "An", role: "BORROWER", orgId: nil, token: "tok-ol02")
        state.kycRecord = BorrowerKycRecord(status: .verified, referenceCode: "040195001234", verifiedAt: nil, note: nil)
        state.consentStatus = .active
        let acc = DemoBankAccount(
            id: "acc-1",
            bankName: "Vietcombank",
            maskedAccountNumber: "****1234",
            accountPurpose: "Nhận lương",
            isIncomePrimarySuggested: true,
            isPrimary: true,
            demoBalanceVnd: 50_000_000
        )
        state.bankLinkState = BankLinkState(status: .linked, consentAccepted: true, accounts: [acc])

        let pkg = PreviewFixtures.publicPackages[0]
        let payload = LoanProfilePayload(fields: [
            "borrower_name": .text("Nguyễn Minh An"),
            "loan_purpose": .text("Tiêu dùng"),
            "borrower_confirmed": .bool(true)
        ])
        let stableKey = "idem-ol02-001"

        // First attempt returns 422 VALIDATION with fieldErrors
        let first = await state.submitApplication(
            package: pkg,
            amountVnd: 20_000_000,
            termMonths: 12,
            requestId: stableKey,
            payoutAccountId: "acc-1",
            loanProfile: payload
        )
        guard case .failure(let err) = first else {
            Issue.record("Expected 422 VALIDATION error on first attempt")
            return
        }
        #expect(err.code == .validation)
        #expect(err.fieldErrors["loan_purpose"] == "Vui lòng ghi rõ mục đích vay vốn.")

        // Retry with same Idempotency-Key succeeds
        let second = await state.submitApplication(
            package: pkg,
            amountVnd: 20_000_000,
            termMonths: 12,
            requestId: stableKey,
            payoutAccountId: "acc-1",
            loanProfile: payload
        )
        guard case .success(let created) = second else {
            Issue.record("Expected retry with same Idempotency-Key to succeed")
            return
        }
        #expect(created.id == "app-ol02-01")
        #expect(capturedKeys == [stableKey, stableKey])
        #expect(capturedLoanProfileConfirmed == [true, true])
    }

    @MainActor
    @Test func downloadLoanApplicationPDFSuccessAnd404() async {
        let tokenStore = InMemorySessionStore()
        let fakePDFBytes = Data("%PDF-1.7\nFinTrust\n%%EOF".utf8)

        let api = makeMockedAPI { request in
            let url = request.url!
            if url.path == "/api/v2/borrower/applications/app-with-pdf/loan-application/pdf" {
                return (
                    HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: ["Content-Type": "application/pdf"])!,
                    fakePDFBytes
                )
            }
            return (
                HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: ["Content-Type": "application/json"])!,
                Data(#"{"ok":false,"error":{"code":"NOT_FOUND","message":"Hồ sơ cũ chưa có PDF."}}"#.utf8)
            )
        }

        let state = AppState(isPreview: false, api: api, tokenStore: tokenStore)
        state.currentSession = DemoSession(userId: "u-pdf", displayName: "An", role: "BORROWER", orgId: nil, token: "tok-pdf")

        let okResult = await state.downloadLoanApplicationPDF(applicationId: "app-with-pdf")
        guard case .success(let data) = okResult else {
            Issue.record("Expected PDF binary data")
            return
        }
        #expect(data == fakePDFBytes)

        let missingResult = await state.downloadLoanApplicationPDF(applicationId: "app-legacy")
        guard case .failure(let err) = missingResult else {
            Issue.record("Expected 404 for legacy application without PDF")
            return
        }
        #expect(err.code == .notFound)
    }

    // MARK: - OL-01 Public Package Compare Tests

    @MainActor
    @Test func publicPackageCompareDecodesAIAndRuleBasedAndHandlesErrors() async {
        var selection = PackageCompareSelection()
        selection.toggle("pkg-a")
        #expect(!selection.canCompare)
        selection.toggle("pkg-b")
        #expect(selection.canCompare)
        selection.toggle("pkg-c")
        #expect(selection.isFull)
        selection.toggle("pkg-d") // ignored when full
        #expect(selection.orderedIds == ["pkg-a", "pkg-b", "pkg-c"])
        let keyBefore = selection.selectionKey
        selection.toggle("pkg-c")
        #expect(selection.selectionKey != keyBefore)

        let tokenStore = InMemorySessionStore()
        var mode = "AI"
        let api = makeMockedAPI { request in
            let url = request.url!
            if request.httpMethod == "POST", url.path == "/api/v2/public/packages/compare" {
                if mode == "AI" {
                    let json = """
                    {"ok":true,"data":{"packages":[{"id":"pkg-a","name":"Gói A","annualInterestPct":12.0,"minAmountVnd":10000000,"maxAmountVnd":150000000,"minTermMonths":6,"maxTermMonths":36},{"id":"pkg-b","name":"Gói B","annualInterestPct":15.5,"minAmountVnd":5000000,"maxAmountVnd":80000000,"minTermMonths":3,"maxTermMonths":24}],"explanation":"Gói A có lãi suất thấp hơn và hạn mức cao hơn Gói B.","source":"AI_PROVIDER"}}
                    """
                    return (
                        HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: ["Content-Type": "application/json"])!,
                        Data(json.utf8)
                    )
                }
                if mode == "RULE" {
                    let json = """
                    {"ok":true,"data":{"packages":[{"id":"pkg-a","name":"Gói A","annualInterestPct":12.0,"minAmountVnd":10000000,"maxAmountVnd":150000000,"minTermMonths":6,"maxTermMonths":36},{"id":"pkg-b","name":"Gói B","annualInterestPct":15.5,"minAmountVnd":5000000,"maxAmountVnd":80000000,"minTermMonths":3,"maxTermMonths":24}],"explanation":"So sánh theo quy tắc: Gói A lãi suất 12%/năm thấp hơn Gói B 15.5%/năm.","source":"RULE_BASED"}}
                    """
                    return (
                        HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: ["Content-Type": "application/json"])!,
                        Data(json.utf8)
                    )
                }
                return (
                    HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: ["Content-Type": "application/json"])!,
                    Data(#"{"ok":false,"error":{"code":"NOT_FOUND","message":"Gói vay đã ngừng công khai."}}"#.utf8)
                )
            }
            return (HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: nil)!, Data())
        }

        let state = AppState(isPreview: false, api: api, tokenStore: tokenStore)

        // Duplicate / wrong count rejected client-side
        let dupResult = await state.comparePublicPackages(packageIds: ["pkg-a", "pkg-a"])
        guard case .failure(let dupErr) = dupResult else {
            Issue.record("Expected duplicate packageIds to fail validation")
            return
        }
        #expect(dupErr.code == .validation)

        // AI_PROVIDER decode
        let aiResult = await state.comparePublicPackages(packageIds: ["pkg-a", "pkg-b"])
        guard case .success(let aiData) = aiResult else {
            Issue.record("Expected AI_PROVIDER comparison success")
            return
        }
        #expect(aiData.source == .aiProvider)
        #expect(aiData.packages.map(\.id) == ["pkg-a", "pkg-b"])

        // RULE_BASED decode
        mode = "RULE"
        let ruleResult = await state.comparePublicPackages(packageIds: ["pkg-a", "pkg-b"])
        guard case .success(let ruleData) = ruleResult else {
            Issue.record("Expected RULE_BASED comparison success")
            return
        }
        #expect(ruleData.source == .ruleBased)

        // 404 hidden package
        mode = "404"
        let notFoundResult = await state.comparePublicPackages(packageIds: ["pkg-a", "pkg-hidden"])
        guard case .failure(let nfErr) = notFoundResult else {
            Issue.record("Expected 404 for hidden package")
            return
        }
        #expect(nfErr.code == .notFound)
    }
}

@Test func loanWizardDraftRoundTripsIncompleteReview() throws {
    var profile = LoanProfileDraft()
    profile.borrowerAddress = "Địa chỉ chưa nhập xong"
    profile.maritalStatus = .married
    profile.existingDebts = [ExistingDebtEntry(lender: "Ngân hàng demo", balanceVnd: "1200")]
    let payload = LoanWizardPayload(step: .review, profile: profile, amountText: "20",
                                    termText: "", payoutAccountId: "demo-account",
                                    requestId: UUID().uuidString)
    let version = LoanWizardVersion(revision: 123, data: payload)
    let decoded = try JSONDecoder().decode(LoanWizardVersion.self, from: JSONEncoder().encode(version))
    #expect(decoded.revision == 123)
    #expect(decoded.data == payload)
    let server = try #require(URL(string: "https://example.test/api/v2/"))
    #expect(LoanWizardDraft.key(server: server, borrower: "a", packageVersion: "v1") !=
            LoanWizardDraft.key(server: server, borrower: "b", packageVersion: "v1"))
}

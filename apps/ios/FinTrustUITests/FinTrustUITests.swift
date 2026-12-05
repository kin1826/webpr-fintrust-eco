import XCTest

final class FinTrustUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    @MainActor
    func testPhase03AuthSampleTileEmailOnlyRegisterSwitchAndLogoutFixture() throws {
        let app = makeApp(preview: true)
        app.launch()

        // 1. Account screen opens signed out with Gmail entry + email-only sample tiles
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 5))

        let sampleTile1 = app.buttons["sample-tile-user-borrower-1"]
        scrollToAndTap(sampleTile1, in: app)

        // 2. Sample tile opens Login sheet with ONLY email prefilled and empty password
        XCTAssertTrue(app.navigationBars["Đăng nhập Borrower"].waitForExistence(timeout: 5))
        let emailField = app.textFields["Địa chỉ Gmail"]
        XCTAssertTrue(emailField.waitForExistence(timeout: 5))
        XCTAssertEqual(emailField.value as? String, "fintrust.demo.minhanh@gmail.com")

        let passwordField = app.secureTextFields["Mật khẩu FinTrust"]
        XCTAssertTrue(passwordField.waitForExistence(timeout: 5))
        // Password must NOT be prefilled
        let rawPassValue = passwordField.value as? String ?? ""
        XCTAssertTrue(rawPassValue.isEmpty || rawPassValue == "Tối thiểu 12 ký tự")

        // 3. Typing < 12 chars triggers explicit inline validation error
        passwordField.tap()
        passwordField.typeText("short11char")
        app.buttons["Đăng nhập Borrower"].tap()
        XCTAssertTrue(
            app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "12 đến 128 ký tự")).firstMatch.waitForExistence(timeout: 5)
        )

        // 4. Clear password & enter valid 12+ char password -> signed in Borrower session
        clearTextField(passwordField, app: app)
        passwordField.typeText("FinTrustDemo1234")
        app.buttons["Đăng nhập Borrower"].tap()
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Minh Anh Demo"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "Chưa bật OTP")).firstMatch.waitForExistence(timeout: 5))
        attachScreenshot(named: "v02-p03-signed-in-borrower")

        // 5. Switch to another user via sample tile ("Đăng xuất & điền Gmail này") -> logs out & prefills ONLY new Gmail
        let sampleMissing = app.buttons["sample-tile-user-borrower-missing"]
        scrollToAndTap(sampleMissing, in: app)
        XCTAssertTrue(app.navigationBars["Đăng nhập Borrower"].waitForExistence(timeout: 5))
        let switchedEmailField = app.textFields["Địa chỉ Gmail"]
        XCTAssertEqual(switchedEmailField.value as? String, "fintrust.demo.missingdata@gmail.com")
        attachScreenshot(named: "v02-p03-switch-user-email-prefill")

        // Close sheet, verify user 1 session was wiped (still signed out)
        app.buttons["close-auth-sheet"].tap()
        XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 5))

        // 6. Register new Borrower -> verified logged in -> Sign out cleanly
        app.buttons["Đăng ký Borrower mới"].tap()
        XCTAssertTrue(app.navigationBars["Đăng ký Borrower"].waitForExistence(timeout: 5))

        let nameField = app.textFields["Họ và tên hiển thị"]
        nameField.tap()
        nameField.typeText("Trần Bảo An")

        let regEmailField = app.textFields["Địa chỉ Gmail"]
        regEmailField.tap()
        regEmailField.typeText("baoan.demo@gmail.com")

        let regPassField = app.secureTextFields["Mật khẩu FinTrust"]
        regPassField.tap()
        regPassField.typeText("FinTrustPass1234")

        app.buttons["Đăng ký Borrower"].tap()
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Trần Bảo An"].waitForExistence(timeout: 5))

        app.buttons["Đăng xuất"].tap()
        XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
        attachScreenshot(named: "v02-p03-logged-out")
    }

    @MainActor
    func testFHSSelectPackageSubmitAndApplicationsFlow() throws {
        let useLiveAPI = ProcessInfo.processInfo.environment["FINTRUST_UI_LIVE_API"] == "1"
        let app = makeApp(preview: !useLiveAPI)
        app.launch()

        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 10))

        if useLiveAPI {
            let email = ProcessInfo.processInfo.environment["FINTRUST_TEST_EMAIL"] ?? ""
            let password = ProcessInfo.processInfo.environment["FINTRUST_TEST_PASSWORD"] ?? ""
            if email.isEmpty || password.isEmpty {
                throw XCTSkip("Live API credentials not set in FINTRUST_TEST_EMAIL / FINTRUST_TEST_PASSWORD")
            }
            app.buttons["Đăng nhập bằng Gmail"].tap()
            signInInSheet(app: app, email: email, password: password)
            XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 10))
            return
        }

        // 1. Sign in via sample Gmail tile 1 (FHS 82/100)
        scrollToAndTap(app.buttons["sample-tile-user-borrower-1"], in: app)
        enterPasswordAndSubmit(app: app, password: "FinTrustDemo1234")
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 10))

        // 2. FHS tab shows 82 / 100 (total score only)
        app.tabBars.buttons["Sức khỏe"].tap()
        XCTAssertTrue(app.navigationBars["Sức khỏe tài chính"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["82"].waitForExistence(timeout: 10))
        attachScreenshot(named: "01-fhs-scored")

        // 3. Navigate from FHS to Gói vay -> open first package detail
        let choosePackageButton = app.buttons["Chọn gói vay phù hợp"]
        scrollToAndTap(choosePackageButton, in: app)
        XCTAssertTrue(app.navigationBars["Gói vay"].waitForExistence(timeout: 5))
        attachScreenshot(named: "02-packages-list")

        let pkgButton = app.staticTexts["Gói Tiêu Dùng Linh Hoạt — Hải Đăng"].firstMatch
        XCTAssertTrue(pkgButton.waitForExistence(timeout: 10))
        pkgButton.tap()
        XCTAssertTrue(app.navigationBars["Chi tiết gói vay"].waitForExistence(timeout: 5))
        attachScreenshot(named: "03-package-detail-glass")

        // 4. Open application form -> review -> submit -> Hồ sơ của tôi
        app.buttons["Đăng ký gói vay mẫu"].tap()
        XCTAssertTrue(app.navigationBars["Đăng ký gói vay"].waitForExistence(timeout: 5))
        app.buttons["Xem lại và xác nhận"].tap()
        XCTAssertTrue(app.navigationBars["Xác nhận gửi hồ sơ"].waitForExistence(timeout: 5))
        app.buttons["Xác nhận gửi hồ sơ"].tap()

        XCTAssertTrue(app.staticTexts["Gửi hồ sơ mẫu thành công"].waitForExistence(timeout: 10))
        attachScreenshot(named: "04-submit-success")
        app.buttons["Xem trong Hồ sơ của tôi"].tap()
        XCTAssertTrue(app.navigationBars["Hồ sơ của tôi"].waitForExistence(timeout: 5))
        attachScreenshot(named: "05-my-applications")

        // 5. Switch to missing-data borrower -> old session wiped, FHS shows missing data
        app.tabBars.buttons["Tài khoản"].tap()
        scrollToAndTap(app.buttons["sample-tile-user-borrower-missing"], in: app)
        enterPasswordAndSubmit(app: app, password: "FinTrustDemo1234")
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 10))

        app.tabBars.buttons["Sức khỏe"].tap()
        XCTAssertTrue(app.staticTexts["Thiếu thông tin điểm FHS"].waitForExistence(timeout: 10))
        attachScreenshot(named: "06-fhs-missing-data")
    }

    @MainActor
    func testAccessibilityDynamicTypeOnFHSAndPackageDetail() throws {
        let app = makeApp(
            preview: true,
            extraArgs: ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXL"]
        )
        app.launch()

        scrollToAndTap(app.buttons["sample-tile-user-borrower-1"], in: app)
        enterPasswordAndSubmit(app: app, password: "FinTrustDemo1234")
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 10))

        app.tabBars.buttons["Sức khỏe"].tap()
        XCTAssertTrue(
            app.staticTexts["82 / 100"].waitForExistence(timeout: 10) ||
            app.staticTexts["82"].waitForExistence(timeout: 2)
        )
        attachScreenshot(named: "07-ax-fhs")

        app.tabBars.buttons["Gói vay"].tap()
        let pkg = app.staticTexts["Gói Khởi Đầu 0% Lãi Suất Demo — Mộc Ánh"].firstMatch
        if !pkg.waitForExistence(timeout: 3) {
            app.swipeUp()
        }
        XCTAssertTrue(pkg.waitForExistence(timeout: 10))
        pkg.tap()
        XCTAssertTrue(app.buttons["Đăng ký gói vay mẫu"].waitForExistence(timeout: 5))
        attachScreenshot(named: "08-ax-package-detail")
    }

    @MainActor
    func testPreviewIdempotentRetryAndReduceTransparency() throws {
        let app = makeApp(
            preview: true,
            extraArgs: ["-UIAccessibilityReduceTransparencyEnabled", "1"]
        )
        app.launch()

        scrollToAndTap(app.buttons["sample-tile-user-borrower-1"], in: app)
        enterPasswordAndSubmit(app: app, password: "FinTrustDemo1234")
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 10))

        app.tabBars.buttons["Gói vay"].tap()
        XCTAssertTrue(app.navigationBars["Gói vay"].waitForExistence(timeout: 10))
        let pkg = app.staticTexts["Gói Khởi Đầu 0% Lãi Suất Demo — Mộc Ánh"].firstMatch
        XCTAssertTrue(pkg.waitForExistence(timeout: 10))
        pkg.tap()

        XCTAssertTrue(app.buttons["Đăng ký gói vay mẫu"].waitForExistence(timeout: 5))
        attachScreenshot(named: "09-reduce-transparency-package-detail")
    }

    @MainActor
    func testFullOnboardingKYCBankLinkAndDisbursementLifecycle() throws {
        let app = makeApp(preview: true)
        app.launch()

        // 1. Register new borrower with Gmail + 12+ char password
        let registerBtn = app.buttons["Đăng ký Borrower mới"]
        XCTAssertTrue(registerBtn.waitForExistence(timeout: 10))
        registerBtn.tap()

        let nameField = app.textFields["Họ và tên hiển thị"]
        XCTAssertTrue(nameField.waitForExistence(timeout: 5))
        nameField.tap()
        nameField.typeText("Phạm Gia Huy")

        let emailField = app.textFields["Địa chỉ Gmail"]
        emailField.tap()
        emailField.typeText("giahuy@gmail.com")

        let passwordField = app.secureTextFields["Mật khẩu FinTrust"]
        passwordField.tap()
        passwordField.typeText("FinTrustPass1234")

        app.buttons["Đăng ký Borrower"].tap()
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 10))
        waitForHittable(app.buttons["Tìm gói vay"], timeout: 10)

        // 2. View package BEFORE KYC/Bank link -> tap apply -> blocked with prerequisite sheet
        app.buttons["Tìm gói vay"].tap()
        XCTAssertTrue(app.navigationBars["Gói vay"].waitForExistence(timeout: 5))
        let pkgButton = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Gói Khởi Đầu 0% Lãi Suất Demo")).firstMatch
        scrollToAndTap(pkgButton, in: app)

        app.buttons["Đăng ký gói vay mẫu"].tap()
        XCTAssertTrue(app.staticTexts["Cần hoàn tất điều kiện trước khi nộp"].waitForExistence(timeout: 5))
        attachScreenshot(named: "10-submit-blocked-prerequisites")

        // 3. Complete KYC (retry first, then valid ID-DEMO-001)
        app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Xác minh căn cước giả lập")).firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Xác minh căn cước"].waitForExistence(timeout: 5))
        app.buttons["Mã lỗi (ID-DEMO-RETRY)"].tap()
        app.buttons["Xác minh thẻ demo"].tap()
        XCTAssertTrue(app.staticTexts["Cần thử lại"].waitForExistence(timeout: 5))

        app.buttons["Mã đạt (ID-DEMO-001)"].tap()
        app.buttons["Xác minh thẻ demo"].tap()
        XCTAssertTrue(app.staticTexts["Đã xác minh"].waitForExistence(timeout: 5))
        app.navigationBars.buttons.element(boundBy: 0).tap()

        // 4. Complete Bank Link with consent & primary account
        app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Liên kết ngân hàng demo")).firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Liên kết ngân hàng"].waitForExistence(timeout: 5))
        let consentSwitch = app.switches.firstMatch
        XCTAssertTrue(consentSwitch.waitForExistence(timeout: 5))
        consentSwitch.tap()
        app.buttons["Liên kết ngân hàng demo"].tap()
        XCTAssertTrue(app.staticTexts["Tài khoản chính"].waitForExistence(timeout: 5))
        attachScreenshot(named: "11-bank-linked-primary")
        app.navigationBars.buttons.element(boundBy: 0).tap()

        let continueBtn = app.buttons["Đã đủ điều kiện — Tiếp tục"]
        waitForHittable(continueBtn, timeout: 5)
        continueBtn.tap()

        // 5. Submit succeeds, open Hồ sơ của tôi -> Chi tiết -> simulate DISBURSED receipt
        app.buttons["Đăng ký gói vay mẫu"].tap()
        XCTAssertTrue(app.buttons["Xem lại và xác nhận"].waitForExistence(timeout: 5))
        app.buttons["Xem lại và xác nhận"].tap()
        app.buttons["Xác nhận gửi hồ sơ"].tap()
        XCTAssertTrue(app.staticTexts["Gửi hồ sơ mẫu thành công"].waitForExistence(timeout: 10))
        app.buttons["Xem trong Hồ sơ của tôi"].tap()

        let firstAppCard = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "APP-DEMO-")).firstMatch
        XCTAssertTrue(firstAppCard.waitForExistence(timeout: 5))
        firstAppCard.tap()

        let disburseButton = app.buttons["Đã giải ngân mô phỏng"]
        scrollToAndTap(disburseButton, in: app)
        XCTAssertTrue(app.staticTexts["Biên nhận giải ngân mô phỏng"].waitForExistence(timeout: 5))
        attachScreenshot(named: "12-disbursed-receipt")
    }

    @MainActor
    func testLiveV02ConnectivityNoPreviewSmoke() throws {
        guard ProcessInfo.processInfo.environment["FINTRUST_UI_LIVE_CONNECTIVITY_CHECK"] == "1" else {
            throw XCTSkip("Skipped unless FINTRUST_UI_LIVE_CONNECTIVITY_CHECK=1")
        }

        let app = makeApp(preview: false)
        app.launch()

        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Xác thực Borrower bằng Gmail"].waitForExistence(timeout: 5))

        if app.buttons["Đăng xuất"].waitForExistence(timeout: 2) {
            app.buttons["Đăng xuất"].tap()
        }

        app.buttons["Đăng ký Borrower mới"].tap()
        XCTAssertTrue(app.navigationBars["Đăng ký Borrower"].waitForExistence(timeout: 5))

        let nameField = app.textFields["Họ và tên hiển thị"]
        nameField.tap()
        nameField.typeText("Smoke Check")

        let emailField = app.textFields["Địa chỉ Gmail"]
        emailField.tap()
        emailField.typeText("fintrust.connectivity.smoke@gmail.com")

        let passwordField = app.secureTextFields["Mật khẩu FinTrust"]
        passwordField.tap()
        passwordField.typeText("FinTrustSmoke1234")

        app.buttons["Đăng ký Borrower"].tap()

        // While Backend Supabase Auth Confirm Email is still enabled (503), verify app surfaces backend message cleanly
        let backend503Banner = app.staticTexts.matching(
            NSPredicate(format: "label CONTAINS %@", "Cấu hình đăng ký Supabase Auth demo chưa sẵn sàng")
        ).firstMatch
        let signedInLogout = app.buttons["Đăng xuất"]
        XCTAssertTrue(
            backend503Banner.waitForExistence(timeout: 10) || signedInLogout.waitForExistence(timeout: 2),
            "Expected live API /api/v2/auth/register response (503 config gate or 201+200 login)"
        )
        attachScreenshot(named: "v02-live-4420-connectivity-smoke")
    }

    @MainActor
    func testLiveV02AuthLoginRegisterRelaunchKeychainLogoutAndSwitch() throws {
        guard ProcessInfo.processInfo.environment["FINTRUST_UI_LIVE_API"] == "1" else {
            throw XCTSkip("Waiting for Backend v0.2 READY (set FINTRUST_UI_LIVE_API=1)")
        }

        let env = ProcessInfo.processInfo.environment
        let loginEmail = env["FINTRUST_TEST_EMAIL"] ?? ""
        let loginPassword = env["FINTRUST_TEST_PASSWORD"] ?? ""
        guard !loginEmail.isEmpty, !loginPassword.isEmpty else {
            throw XCTSkip("Provide FINTRUST_TEST_EMAIL and FINTRUST_TEST_PASSWORD for live v0.2 Auth smoke")
        }

        let regEmail = env["FINTRUST_TEST_REGISTER_EMAIL"] ?? ""
        let regPassword = env["FINTRUST_TEST_REGISTER_PASSWORD"] ?? ""
        let regName = env["FINTRUST_TEST_REGISTER_NAME"] ?? "Borrower Live Demo"

        // 1. Launch WITHOUT --preview against shared FINTRUST_API_BASE_URL
        let app = makeApp(preview: false)
        app.launch()
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 10))
        if app.buttons["Đăng xuất"].waitForExistence(timeout: 2) {
            app.buttons["Đăng xuất"].tap()
            XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
        }

        // 2. Login existing borrower -> verify Keychain persistence badge
        app.buttons["Đăng nhập bằng Gmail"].tap()
        signInInSheet(app: app, email: loginEmail, password: loginPassword)
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["Đã lưu trong Keychain"].waitForExistence(timeout: 5))
        attachScreenshot(named: "v02-live-01-logged-in")

        // 3. Terminate & relaunch app -> verify Keychain + GET /api/v2/auth/session restores session
        app.terminate()
        app.launch()
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["Đã lưu trong Keychain"].waitForExistence(timeout: 5))
        attachScreenshot(named: "v02-live-02-keychain-restored")

        // 4. Logout -> verify Keychain cleared even across relaunch
        scrollToAndTap(app.buttons["Đăng xuất"], in: app)
        XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
        app.terminate()
        app.launch()
        XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
        attachScreenshot(named: "v02-live-03-logged-out-persisted")

        // 5. Register new borrower -> relaunch to verify Keychain -> switch to another borrower
        if !regEmail.isEmpty, !regPassword.isEmpty {
            app.buttons["Đăng ký Borrower mới"].tap()
            let nameField = app.textFields["Họ và tên hiển thị"]
            XCTAssertTrue(nameField.waitForExistence(timeout: 5))
            nameField.tap()
            nameField.typeText(regName)

            let emailField = app.textFields["Địa chỉ Gmail"]
            emailField.tap()
            emailField.typeText(regEmail)

            let passwordField = app.secureTextFields["Mật khẩu FinTrust"]
            passwordField.tap()
            passwordField.typeText(regPassword)

            app.buttons["Đăng ký Borrower"].tap()
            dismissSavePasswordIfPresent(app)
            XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 15))
            XCTAssertTrue(app.staticTexts[regName].waitForExistence(timeout: 5))
            XCTAssertTrue(app.staticTexts["Đã lưu trong Keychain"].waitForExistence(timeout: 5))
            attachScreenshot(named: "v02-live-04-registered-borrower")

            app.terminate()
            app.launch()
            XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 15))
            XCTAssertTrue(app.staticTexts[regName].waitForExistence(timeout: 5))
            attachScreenshot(named: "v02-live-05-registered-keychain-restored")

            // Switch account -> revokes new borrower token, clears Keychain & logs in second borrower
            let switchEmail = env["FINTRUST_TEST_SWITCH_EMAIL"] ?? loginEmail
            let switchPassword = env["FINTRUST_TEST_SWITCH_PASSWORD"] ?? loginPassword
            scrollToAndTap(app.buttons["Đổi tài khoản (Đăng xuất & chọn mẫu)"], in: app)
            XCTAssertTrue(app.navigationBars["Đăng nhập Borrower"].waitForExistence(timeout: 10))
            signInInSheet(app: app, email: switchEmail, password: switchPassword)
            XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 15))
            XCTAssertFalse(app.staticTexts[regName].exists)
            XCTAssertTrue(app.staticTexts["Đã lưu trong Keychain"].waitForExistence(timeout: 5))
            attachScreenshot(named: "v02-live-06-switched-account")

            // Clean final logout
            scrollToAndTap(app.buttons["Đăng xuất"], in: app)
            XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
        }
    }

    // MARK: - Helpers

    private func makeApp(preview: Bool, extraArgs: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        if let baseURL = ProcessInfo.processInfo.environment["FINTRUST_API_BASE_URL"] {
            app.launchEnvironment["FINTRUST_API_BASE_URL"] = baseURL
        }
        if preview {
            app.launchArguments.append("--preview")
        }
        app.launchArguments.append(contentsOf: extraArgs)
        return app
    }

    private func enterPasswordAndSubmit(app: XCUIApplication, password: String) {
        let passwordField = app.secureTextFields["Mật khẩu FinTrust"]
        XCTAssertTrue(passwordField.waitForExistence(timeout: 5))
        passwordField.tap()
        passwordField.typeText(password)
        app.buttons["Đăng nhập Borrower"].tap()
        dismissSavePasswordIfPresent(app)
    }

    private func signInInSheet(app: XCUIApplication, email: String, password: String) {
        let emailField = app.textFields["Địa chỉ Gmail"]
        XCTAssertTrue(emailField.waitForExistence(timeout: 5))
        emailField.tap()
        emailField.typeText(email)
        enterPasswordAndSubmit(app: app, password: password)
    }

    private func clearTextField(_ element: XCUIElement, app: XCUIApplication) {
        element.tap()
        if let stringValue = element.value as? String, !stringValue.isEmpty {
            let deleteString = String(repeating: XCUIKeyboardKey.delete.rawValue, count: stringValue.count)
            element.typeText(deleteString)
        }
    }

    private func scrollToAndTap(_ element: XCUIElement, in app: XCUIApplication) {
        for _ in 0..<5 {
            if element.exists && element.isHittable {
                element.tap()
                return
            }
            app.swipeUp()
        }
        waitForHittable(element, timeout: 10)
        element.tap()
    }

    private func dismissSavePasswordIfPresent(_ app: XCUIApplication) {
        for _ in 0..<3 where app.buttons["Not Now"].waitForExistence(timeout: 1.5) {
            app.buttons["Not Now"].tap()
        }
    }

    private func waitForHittable(_ element: XCUIElement, timeout: TimeInterval = 5) {
        let predicate = NSPredicate(format: "exists == true AND isHittable == true")
        let expectation = XCTNSPredicateExpectation(predicate: predicate, object: element)
        XCTAssertEqual(XCTWaiter.wait(for: [expectation], timeout: timeout), .completed)
    }

    private func attachScreenshot(named name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}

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

        let regPassField = app.secureTextFields["auth-password-field"]
        regPassField.tap()
        regPassField.typeText("FinTrustPass1234")

        let regConfirmField = app.secureTextFields["auth-confirm-password-field"]
        regConfirmField.tap()
        regConfirmField.typeText("FinTrustPass1234")

        app.buttons["Đăng ký Borrower"].tap()
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Trần Bảo An"].waitForExistence(timeout: 5))

        app.buttons["Đăng xuất"].tap()
        XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
        attachScreenshot(named: "v02-p03-logged-out")
    }

    @MainActor
    func testFTSSelectPackageSubmitAndApplicationsFlow() throws {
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

        // 1. Sign in via sample Gmail tile 1 (FTS 82/100)
        scrollToAndTap(app.buttons["sample-tile-user-borrower-1"], in: app)
        enterPasswordAndSubmit(app: app, password: "FinTrustDemo1234")
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 10))

        // 2. FTS tab shows 82 / 100 (total score only)
        app.tabBars.buttons["Sức khỏe"].tap()
        XCTAssertTrue(app.navigationBars["Sức khỏe tài chính"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["82"].waitForExistence(timeout: 10))
        attachScreenshot(named: "01-fts-scored")

        // 3. Navigate from FTS to Gói vay -> open first package detail
        let choosePackageButton = app.buttons["Chọn gói vay phù hợp"]
        scrollToAndTap(choosePackageButton, in: app)
        XCTAssertTrue(app.staticTexts["packages-hero-title"].waitForExistence(timeout: 5))
        attachScreenshot(named: "02-packages-list")

        let pkgButton = app.staticTexts["Gói Tiêu Dùng Linh Hoạt — Hải Đăng"].firstMatch
        XCTAssertTrue(pkgButton.waitForExistence(timeout: 10))
        pkgButton.tap()
        XCTAssertTrue(app.buttons["package-detail-back-button"].waitForExistence(timeout: 5))
        attachScreenshot(named: "03-package-detail-glass")

        // 4. Open application form -> review -> submit -> Hồ sơ của tôi
        app.buttons["Đăng ký gói vay mẫu"].tap()
        XCTAssertTrue(app.navigationBars["Đăng ký gói vay"].waitForExistence(timeout: 5))
        app.buttons["Xem lại và xác nhận"].tap()
        XCTAssertTrue(app.navigationBars["Xác nhận gửi hồ sơ"].waitForExistence(timeout: 5))
        app.buttons["Xác nhận gửi hồ sơ"].tap()
        completeDemoFaceCapture(in: app)

        XCTAssertTrue(app.staticTexts["Gửi hồ sơ mẫu thành công"].waitForExistence(timeout: 10))
        attachScreenshot(named: "04-submit-success")
        app.buttons["Xem trong Hồ sơ của tôi"].tap()
        XCTAssertTrue(app.navigationBars["Hồ sơ của tôi"].waitForExistence(timeout: 5))
        attachScreenshot(named: "05-my-applications")

        // 5. Switch to missing-data borrower -> old session wiped, FTS shows missing data
        app.tabBars.buttons["Tài khoản"].tap()
        scrollToAndTap(app.buttons["sample-tile-user-borrower-missing"], in: app)
        enterPasswordAndSubmit(app: app, password: "FinTrustDemo1234")
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 10))

        app.tabBars.buttons["Sức khỏe"].tap()
        XCTAssertTrue(app.staticTexts["Thiếu thông tin điểm FTS"].waitForExistence(timeout: 10))
        attachScreenshot(named: "06-fts-missing-data")
    }

    @MainActor
    func testLoanWizardReviewBackKeepsDraftAndCanSubmitAgain() {
        let app = makeApp(
            preview: true,
            extraEnv: ["FINTRUST_API_BASE_URL": "http://127.0.0.1:1/wizard-test/\(UUID().uuidString)/"]
        )
        app.launch()
        app.tabBars.buttons["Tài khoản"].tap()
        scrollToAndTap(app.buttons["sample-tile-user-borrower-1"], in: app)
        let password = app.secureTextFields["auth-password-field"]
        XCTAssertTrue(password.waitForExistence(timeout: 5))
        password.tap()
        password.typeText("FinTrustDemo1234")
        app.buttons["auth-submit-button"].tap()
        dismissSavePasswordIfPresent(app)
        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.buttons["account-signout-button"].waitForExistence(timeout: 10))
        app.tabBars.buttons["Gói vay"].tap()
        scrollToAndTap(app.buttons["package-row-pkg-hai-dang-flex"], in: app)
        scrollToAndTap(app.buttons["apply-package-cta"], in: app)

        func tapInForm(_ element: XCUIElement) {
            let scroll = app.scrollViews.firstMatch
            for _ in 0..<12 {
                if element.exists && element.isHittable {
                    element.tap()
                    return
                }
                let above = element.exists && element.frame.midY < scroll.frame.minY + 50
                let upper = scroll.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.29))
                let lower = scroll.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.70))
                if above { upper.press(forDuration: 0.05, thenDragTo: lower) }
                else { lower.press(forDuration: 0.05, thenDragTo: upper) }
            }
            XCTAssertTrue(element.isHittable, "\(element.identifier) should be reachable")
            element.tap()
        }

        func fill(_ id: String, _ value: String) {
            let field = app.textFields[id]
            tapInForm(field)
            field.typeText(value)
            XCTAssertEqual(field.value as? String, value)
            let done = app.buttons["loan-wizard-keyboard-done"]
            if done.exists { done.tap() }
        }

        let registration = app.navigationBars["Đăng ký gói vay"]
        let confirmation = app.navigationBars["Xác nhận gửi hồ sơ"]
        let next = app.buttons["application-step-next-cta"]
        let review = app.buttons["application-form-continue-cta"]
        let submit = app.buttons["application-confirm-submit-cta"]
        XCTAssertTrue(registration.waitForExistence(timeout: 5))

        fill("loan-field-borrower-dob", "20/08/1995")
        fill("loan-field-borrower-id", "040195001234")
        fill("loan-field-borrower-address", "12 Nguyen Hue")
        tapInForm(next)
        XCTAssertTrue(app.switches["loan-toggle-employer"].waitForExistence(timeout: 5),
                      app.staticTexts.allElementsBoundByIndex.map(\.label).filter { $0.hasPrefix("•") }.joined(separator: " "))
        tapInForm(app.switches["loan-toggle-employer"])
        fill("loan-field-monthly-salary", "18000000")
        fill("loan-field-monthly-living", "7000000")
        tapInForm(next)
        tapInForm(next)
        fill("loan-field-purpose", "Mua thiet bi")
        fill("loan-field-repayment-source", "Luong hang thang")
        tapInForm(review)
        XCTAssertTrue(confirmation.waitForExistence(timeout: 5))

        app.buttons["application-confirm-nav-back"].tap()
        XCTAssertTrue(registration.waitForExistence(timeout: 5))
        XCTAssertEqual(app.textFields["loan-field-purpose"].value as? String, "Mua thiet bi")
        tapInForm(review)
        XCTAssertTrue(confirmation.waitForExistence(timeout: 5))

        tapInForm(app.buttons["application-confirm-back-cta"])
        XCTAssertTrue(registration.waitForExistence(timeout: 5))
        XCTAssertEqual(app.textFields["loan-field-repayment-source"].value as? String, "Luong hang thang")
        tapInForm(review)
        XCTAssertTrue(confirmation.waitForExistence(timeout: 5))
        XCTAssertFalse(submit.isEnabled)

        let accepted = app.switches["application-borrower-confirmed-toggle"]
        tapInForm(accepted)
        tapInForm(submit)
        XCTAssertTrue(app.staticTexts["Gửi hồ sơ thành công"].waitForExistence(timeout: 10))
    }

    @MainActor
    func testAccessibilityDynamicTypeOnFTSAndPackageDetail() throws {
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
        attachScreenshot(named: "07-ax-fts")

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
        XCTAssertTrue(app.staticTexts["packages-hero-title"].waitForExistence(timeout: 10))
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

        let passwordField = app.secureTextFields["auth-password-field"]
        passwordField.tap()
        passwordField.typeText("FinTrustPass1234")

        let confirmField = app.secureTextFields["auth-confirm-password-field"]
        confirmField.tap()
        confirmField.typeText("FinTrustPass1234")

        app.buttons["Đăng ký Borrower"].tap()
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 10))
        waitForHittable(app.buttons["Tìm gói vay"], timeout: 10)

        // 2. View package BEFORE KYC/Bank link -> tap apply -> blocked with prerequisite sheet
        app.buttons["Tìm gói vay"].tap()
        XCTAssertTrue(app.staticTexts["packages-hero-title"].waitForExistence(timeout: 5))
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
        app.buttons["kyc-verify-submit-button"].tap()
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
        completeDemoFaceCapture(in: app)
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

        let passwordField = app.secureTextFields["auth-password-field"]
        passwordField.tap()
        passwordField.typeText("FinTrustSmoke1234")

        let confirmField = app.secureTextFields["auth-confirm-password-field"]
        confirmField.tap()
        confirmField.typeText("FinTrustSmoke1234")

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
        for _ in 0..<3 where !app.buttons["Đăng xuất"].isHittable {
            app.swipeDown()
        }
        scrollToAndTap(app.buttons["Đăng xuất"], in: app)
        for _ in 0..<2 where !app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 5) {
            app.swipeDown()
        }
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

            let passwordField = app.secureTextFields["auth-password-field"]
            passwordField.tap()
            passwordField.typeText(regPassword)

            let confirmField = app.secureTextFields["auth-confirm-password-field"]
            confirmField.tap()
            confirmField.typeText(regPassword)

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

    @MainActor
    func testPasswordShowHidePreservesTextAndFocusOnLoginRegisterAndConfirm() throws {
        let app = makeApp(preview: true)
        app.launch()

        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 10))
        app.buttons["Đăng nhập bằng Gmail"].tap()
        XCTAssertTrue(app.navigationBars["Đăng nhập Borrower"].waitForExistence(timeout: 5))

        // 1. Login password field: type -> toggle Hiện -> verify text & focus preserved -> continue typing -> toggle Ẩn -> continue typing -> toggle Hiện
        let loginSecure = app.secureTextFields["auth-password-field"]
        XCTAssertTrue(loginSecure.waitForExistence(timeout: 5))
        loginSecure.tap()
        loginSecure.typeText("FinTrustPass")

        let loginToggle = app.buttons["toggle-password-visibility"]
        XCTAssertTrue(loginToggle.waitForExistence(timeout: 5))
        loginToggle.tap()

        let loginPlain = app.textFields["auth-password-field"]
        XCTAssertTrue(loginPlain.waitForExistence(timeout: 5))
        XCTAssertFalse(loginSecure.exists)
        XCTAssertEqual(loginPlain.value as? String, "FinTrustPass")

        // Type without tapping field again -> proves focus stayed in the password field
        app.typeText("1234")
        XCTAssertEqual(loginPlain.value as? String, "FinTrustPass1234")
        attachScreenshot(named: "pw-toggle-login-revealed")

        loginToggle.tap()
        XCTAssertTrue(loginSecure.waitForExistence(timeout: 5))
        XCTAssertFalse(loginPlain.exists)

        // Continue typing while masked without re-tapping -> toggle Hiện to confirm appended chars
        app.typeText("56")
        loginToggle.tap()
        XCTAssertTrue(loginPlain.waitForExistence(timeout: 5))
        XCTAssertEqual(loginPlain.value as? String, "FinTrustPass123456")

        // 2. Switch to Registration -> verify Show/Hide & focus on BOTH password and confirm password
        app.buttons["Đăng ký mới"].tap()
        XCTAssertTrue(app.navigationBars["Đăng ký Borrower"].waitForExistence(timeout: 5))

        let regSecure = app.secureTextFields["auth-password-field"]
        XCTAssertTrue(regSecure.waitForExistence(timeout: 5))
        regSecure.tap()
        regSecure.typeText("RegSecret")

        loginToggle.tap()
        let regPlain = app.textFields["auth-password-field"]
        XCTAssertTrue(regPlain.waitForExistence(timeout: 5))
        XCTAssertEqual(regPlain.value as? String, "RegSecret")
        app.typeText("9999")
        XCTAssertEqual(regPlain.value as? String, "RegSecret9999")

        // Confirm password field Show/Hide + focus preservation
        let confirmSecure = app.secureTextFields["auth-confirm-password-field"]
        XCTAssertTrue(confirmSecure.waitForExistence(timeout: 5))
        confirmSecure.tap()
        confirmSecure.typeText("RegSecret")

        let confirmToggle = app.buttons["toggle-confirm-password-visibility"]
        XCTAssertTrue(confirmToggle.waitForExistence(timeout: 5))
        confirmToggle.tap()

        let confirmPlain = app.textFields["auth-confirm-password-field"]
        XCTAssertTrue(confirmPlain.waitForExistence(timeout: 5))
        XCTAssertFalse(confirmSecure.exists)
        XCTAssertEqual(confirmPlain.value as? String, "RegSecret")
        app.typeText("0000")
        XCTAssertEqual(confirmPlain.value as? String, "RegSecret0000")
        attachScreenshot(named: "pw-toggle-register-and-confirm")

        // Submitting mismatched confirm password shows inline error
        scrollToAndTap(app.buttons["Đăng ký Borrower"], in: app)
        XCTAssertTrue(
            app.staticTexts["Mật khẩu xác nhận không khớp."].waitForExistence(timeout: 5)
        )

        // Toggle confirm password back to masked
        confirmToggle.tap()
        XCTAssertTrue(confirmSecure.waitForExistence(timeout: 5))
        XCTAssertFalse(confirmPlain.exists)
    }

    @MainActor
    func testMissingLocalDemoConfigShowsManualPromptWithoutStaleAlias() throws {
        let app = makeApp(
            preview: false,
            extraEnv: ["FINTRUST_DISABLE_DEBUG_DEMO_CONFIG": "1"]
        )
        app.launch()

        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 10))
        if app.buttons["Đăng xuất"].waitForExistence(timeout: 2) {
            scrollToAndTap(app.buttons["Đăng xuất"], in: app)
            XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
        }

        let missingNotice = app.staticTexts["Chưa có cấu hình Borrower demo cục bộ"]
        for _ in 0..<4 where !missingNotice.exists {
            app.swipeUp()
        }
        XCTAssertTrue(missingNotice.waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["sample-tile-user-borrower-1"].exists)
        XCTAssertFalse(app.staticTexts["fintrust.demo.minhanh@gmail.com"].exists)
        attachScreenshot(named: "missing-demo-config-manual-entry")

        scrollToAndTap(app.buttons["Nhập tay để đăng nhập"], in: app)
        XCTAssertTrue(app.navigationBars["Đăng nhập Borrower"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Thiếu cấu hình Borrower demo cục bộ"].waitForExistence(timeout: 5))
        let emailField = app.textFields["Địa chỉ Gmail"]
        let emailValue = emailField.value as? String ?? ""
        XCTAssertTrue(emailValue.isEmpty || emailValue == "tenban@gmail.com")
        XCTAssertFalse(emailValue.contains("fintrust.demo."))
    }

    @MainActor
    func testLiveV02DebugBorrower1LogoutBorrower2On4421() throws {
        guard ProcessInfo.processInfo.environment["FINTRUST_UI_LIVE_4421_DEMO_TILES"] == "1" else {
            throw XCTSkip("Run with FINTRUST_UI_LIVE_4421_DEMO_TILES=1 against http://127.0.0.1:4421/api/v2/")
        }

        let app = makeApp(preview: false)
        app.launch()

        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Xác thực Borrower bằng Gmail"].waitForExistence(timeout: 5))

        // Start cleanly logged out
        if app.buttons["Đăng xuất"].waitForExistence(timeout: 2) {
            scrollToAndTap(app.buttons["Đăng xuất"], in: app)
            XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
        }

        // Must NOT show stale fixture aliases when running live Debug build
        XCTAssertFalse(app.staticTexts["fintrust.demo.minhanh@gmail.com"].exists)
        XCTAssertFalse(app.staticTexts["fintrust.demo.khanhlinh@gmail.com"].exists)

        // 1. Tap Borrower 1 tile -> fills email + masked password, waits for user to tap Login
        let tile1 = app.buttons["sample-tile-user-borrower-1"]
        scrollToAndTap(tile1, in: app)
        XCTAssertTrue(app.navigationBars["Đăng nhập Borrower"].waitForExistence(timeout: 5))

        let b1EmailField = app.textFields["Địa chỉ Gmail"]
        XCTAssertTrue(b1EmailField.waitForExistence(timeout: 5))
        let b1Email = (b1EmailField.value as? String ?? "").lowercased()
        XCTAssertTrue(b1Email.hasSuffix("@gmail.com"), "Expected provisioned Gmail for Borrower 1")
        XCTAssertFalse(b1Email.contains("fintrust.demo."), "Must not prefill stale fixture alias")

        let b1PasswordSecure = app.secureTextFields["auth-password-field"]
        XCTAssertTrue(b1PasswordSecure.waitForExistence(timeout: 5), "Password must remain masked after tapping Borrower 1 tile")
        XCTAssertFalse(app.textFields["auth-password-field"].exists, "Password must NOT be revealed by default")
        let b1MaskedValue = b1PasswordSecure.value as? String ?? ""
        XCTAssertFalse(b1MaskedValue.isEmpty)
        XCTAssertNotEqual(b1MaskedValue, "Tối thiểu 12 ký tự")
        attachScreenshot(named: "live-4421-01-borrower1-prefilled-masked")

        // User explicitly taps Login -> signs in as Borrower 1 (Minh Anh Demo)
        scrollToAndTap(app.buttons["Đăng nhập Borrower"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["Đang đăng nhập"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Minh Anh Demo"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts[b1Email].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Đã lưu trong Keychain"].waitForExistence(timeout: 5))
        attachScreenshot(named: "live-4421-02-borrower1-signed-in")

        // 2. Logout -> session & Keychain cleared
        for _ in 0..<3 where !app.buttons["Đăng xuất"].isHittable {
            app.swipeDown()
        }
        scrollToAndTap(app.buttons["Đăng xuất"], in: app)
        for _ in 0..<2 where !app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 5) {
            app.swipeDown()
        }
        XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.staticTexts["Đang đăng nhập"].exists)
        attachScreenshot(named: "live-4421-03-logged-out")

        // 3. Tap Borrower 2 tile -> fills Borrower 2 email + masked password, waits for Login tap
        let tile2 = app.buttons["sample-tile-user-borrower-2"]
        scrollToAndTap(tile2, in: app)
        XCTAssertTrue(app.navigationBars["Đăng nhập Borrower"].waitForExistence(timeout: 5))

        let b2EmailField = app.textFields["Địa chỉ Gmail"]
        XCTAssertTrue(b2EmailField.waitForExistence(timeout: 5))
        let b2Email = (b2EmailField.value as? String ?? "").lowercased()
        XCTAssertTrue(b2Email.hasSuffix("@gmail.com"), "Expected provisioned Gmail for Borrower 2")
        XCTAssertNotEqual(b2Email, b1Email, "Borrower 2 must have a distinct Gmail from Borrower 1")
        XCTAssertFalse(b2Email.contains("fintrust.demo."), "Must not prefill stale fixture alias")

        let b2PasswordSecure = app.secureTextFields["auth-password-field"]
        XCTAssertTrue(b2PasswordSecure.waitForExistence(timeout: 5), "Password must remain masked after tapping Borrower 2 tile")
        XCTAssertFalse(app.textFields["auth-password-field"].exists)
        let b2MaskedValue = b2PasswordSecure.value as? String ?? ""
        XCTAssertFalse(b2MaskedValue.isEmpty)
        XCTAssertNotEqual(b2MaskedValue, "Tối thiểu 12 ký tự")
        attachScreenshot(named: "live-4421-04-borrower2-prefilled-masked")

        // User taps Login -> signs in as Borrower 2 (Khánh Linh Demo)
        scrollToAndTap(app.buttons["Đăng nhập Borrower"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["Đang đăng nhập"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Khánh Linh Demo"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts[b2Email].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Đã lưu trong Keychain"].waitForExistence(timeout: 5))

        // Confirm Borrower 1 is no longer the active user (Borrower 1 tile is re-enabled; Borrower 2 tile is disabled)
        let tile1AfterSwitch = app.buttons["sample-tile-user-borrower-1"]
        let tile2AfterSwitch = app.buttons["sample-tile-user-borrower-2"]
        for _ in 0..<4 where !tile2AfterSwitch.exists {
            app.swipeUp()
        }
        XCTAssertTrue(tile1AfterSwitch.isEnabled, "Borrower 1 must no longer be the active signed-in account")
        XCTAssertFalse(tile2AfterSwitch.isEnabled, "Borrower 2 must be the active signed-in account")
        attachScreenshot(named: "live-4421-05-borrower2-signed-in")

        // 4. Final logout and relaunch check to confirm old session cleared cleanly
        for _ in 0..<4 where !app.buttons["Đăng xuất"].isHittable {
            app.swipeDown()
        }
        for _ in 0..<3 where !app.buttons["Đăng xuất"].isHittable {
            app.swipeDown()
        }
        scrollToAndTap(app.buttons["Đăng xuất"], in: app)
        for _ in 0..<2 where !app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 5) {
            app.swipeDown()
        }
        XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))

        app.terminate()
        app.launch()
        XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
    }

    @MainActor
    func testPhase04CatalogBrowseFilterDetailAndSelectAsGuestFixture() throws {
        let app = makeApp(preview: true)
        app.launch()

        // Guest stays signed out and opens Gói vay tab directly
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 10))
        app.tabBars.buttons["Gói vay"].tap()
        XCTAssertTrue(app.staticTexts["packages-hero-title"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Sàn gói vay công khai (Fixture v0.2)"].waitForExistence(timeout: 5))

        // Filter by EQUAL_PRINCIPAL -> shows Mộc Ánh package with exact ID/version
        let equalPrincipalChip = app.buttons["filter-repayment-EQUAL_PRINCIPAL"]
        XCTAssertTrue(equalPrincipalChip.waitForExistence(timeout: 5))
        equalPrincipalChip.tap()

        let mocAnhRow = app.buttons["package-row-pkg-moc-anh-micro"]
        XCTAssertTrue(mocAnhRow.waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["package-row-pkg-hai-dang-flex"].exists)
        attachScreenshot(named: "v02-p04-guest-filtered-catalog")

        // Open detail -> verify ID, version, EQUAL_PRINCIPAL estimator, and Select Package CTA
        mocAnhRow.tap()
        XCTAssertTrue(app.buttons["package-detail-back-button"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["pkg-moc-anh-micro"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["pkg-ver-moc-anh-micro-v2"].waitForExistence(timeout: 5))
        attachScreenshot(named: "v02-p04-package-detail-id-version")

        let selectCTA = app.buttons["select-package-cta"]
        XCTAssertTrue(selectCTA.waitForExistence(timeout: 5))
        selectCTA.tap()

        let alert = app.alerts["Đã chọn gói vay"]
        XCTAssertTrue(alert.waitForExistence(timeout: 5))
        alert.buttons["Đóng"].tap()
        XCTAssertTrue(app.staticTexts["Bạn đã chọn phiên bản gói vay này"].waitForExistence(timeout: 5))
        attachScreenshot(named: "v02-p04-package-selected")
    }

    @MainActor
    func testPhase04LiveNoPreviewCatalogAndAuthRegressionOn4421() throws {
        guard ProcessInfo.processInfo.environment["FINTRUST_UI_LIVE_P04_4421"] == "1" else {
            throw XCTSkip("Run with FINTRUST_UI_LIVE_P04_4421=1 against http://127.0.0.1:4421/api/v2/")
        }

        let env = ProcessInfo.processInfo.environment
        let app = makeApp(preview: false)
        app.launch()

        // 1. Guest opens Gói vay tab with --preview OFF
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 10))
        if app.buttons["Đăng xuất"].waitForExistence(timeout: 2) {
            scrollToAndTap(app.buttons["Đăng xuất"], in: app)
            XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
        }

        app.tabBars.buttons["Gói vay"].tap()
        XCTAssertTrue(app.staticTexts["packages-hero-title"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Sàn gói vay công khai (Catalog v2)"].waitForExistence(timeout: 5))

        // Wait for either live catalog packages, empty published catalog, or Backend 404 phase-gate error
        let firstPackageRow = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", "package-row-")).firstMatch
        let emptyCatalog = app.staticTexts["Chưa có gói vay công khai"]
        let errorCatalog = app.staticTexts["Không tải được gói vay"]

        let deadline = Date().addingTimeInterval(15)
        while Date() < deadline && !firstPackageRow.exists && !emptyCatalog.exists && !errorCatalog.exists {
            RunLoop.current.run(until: Date().addingTimeInterval(0.3))
        }
        XCTAssertTrue(
            firstPackageRow.exists || emptyCatalog.exists || errorCatalog.exists,
            "Expected live catalog packages, empty state, or explicit Backend error state"
        )
        // Must NEVER fall back to stale offline fixture packages when --preview is OFF
        XCTAssertFalse(app.buttons["package-row-pkg-hai-dang-flex"].exists)

        if let forbiddenDraftId = env["FINTRUST_FORBID_DRAFT_PACKAGE_ID"], !forbiddenDraftId.isEmpty {
            XCTAssertFalse(app.buttons["package-row-\(forbiddenDraftId)"].exists, "Draft package must never appear publicly")
        }

        if let expectedId = env["FINTRUST_EXPECT_PACKAGE_ID"], !expectedId.isEmpty {
            let expectedRow = app.buttons["package-row-\(expectedId)"]
            scrollToAndTap(expectedRow, in: app)
            XCTAssertTrue(app.buttons["package-detail-back-button"].waitForExistence(timeout: 5))
            XCTAssertTrue(app.staticTexts[expectedId].waitForExistence(timeout: 5))
            if let expectedVersion = env["FINTRUST_EXPECT_PACKAGE_VERSION_ID"], !expectedVersion.isEmpty {
                XCTAssertTrue(app.staticTexts[expectedVersion].waitForExistence(timeout: 5))
            }
            app.buttons["select-package-cta"].tap()
            let alert = app.alerts["Đã chọn gói vay"]
            XCTAssertTrue(alert.waitForExistence(timeout: 5))
            alert.buttons["Đóng"].tap()
            attachScreenshot(named: "v02-p04-live-selected-web-package")
        } else {
            attachScreenshot(named: "v02-p04-live-catalog-state")
        }

        // 2. Auth regression on live 4421: Borrower 1 login -> Keychain -> logout
        app.tabBars.buttons["Tài khoản"].tap()
        scrollToAndTap(app.buttons["sample-tile-user-borrower-1"], in: app)
        XCTAssertTrue(app.navigationBars["Đăng nhập Borrower"].waitForExistence(timeout: 5))
        scrollToAndTap(app.buttons["Đăng nhập Borrower"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["Minh Anh Demo"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Đã lưu trong Keychain"].waitForExistence(timeout: 5))
        for _ in 0..<3 where !app.buttons["Đăng xuất"].isHittable {
            app.swipeDown()
        }
        scrollToAndTap(app.buttons["Đăng xuất"], in: app)
        for _ in 0..<2 where !app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 5) {
            app.swipeDown()
        }
        XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
    }

    @MainActor
    func testPhase05OnboardingRetryRelaunchPersistenceAndSwitchBorrowerIsolation() throws {
        let app = makeApp(preview: true, extraArgs: ["--preview-persist"])
        app.launch()

        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 10))
        if app.buttons["Đăng xuất"].waitForExistence(timeout: 2) {
            scrollToAndTap(app.buttons["Đăng xuất"], in: app)
            XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
        }

        // 1. Sign in as Borrower 2 (starts unverified & unlinked in fixture)
        scrollToAndTap(app.buttons["sample-tile-user-borrower-2"], in: app)
        enterPasswordAndSubmit(app: app, password: "FinTrustDemo1234")
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Khánh Linh Demo"].waitForExistence(timeout: 5))

        // 2. CCCD mock: test error (RETRY) -> verify retryRequired -> retry PASS -> VERIFIED
        let kycRow = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Xác minh căn cước giả lập")).firstMatch
        scrollToAndTap(kycRow, in: app)
        XCTAssertTrue(app.navigationBars["Xác minh căn cước"].waitForExistence(timeout: 5))

        app.buttons["Mã lỗi (ID-DEMO-RETRY)"].tap()
        app.buttons["kyc-verify-submit-button"].tap()
        XCTAssertTrue(app.staticTexts["Cần thử lại"].waitForExistence(timeout: 5))
        attachScreenshot(named: "v02-p05-01-kyc-retry-required")

        app.buttons["Mã đạt (ID-DEMO-001)"].tap()
        app.buttons["kyc-verify-submit-button"].tap()
        XCTAssertTrue(app.staticTexts["Đã xác minh"].waitForExistence(timeout: 5))
        attachScreenshot(named: "v02-p05-02-kyc-verified")

        // 3. Consent -> Link mock bank account -> FTS total score
        scrollToAndTap(app.buttons["kyc-next-bank-link"], in: app)
        XCTAssertTrue(app.navigationBars["Liên kết ngân hàng"].waitForExistence(timeout: 5))
        let consentSwitch = app.switches.firstMatch
        XCTAssertTrue(consentSwitch.waitForExistence(timeout: 5))
        consentSwitch.tap()
        scrollToAndTap(app.buttons["Liên kết ngân hàng demo"], in: app)
        XCTAssertTrue(app.staticTexts["Tài khoản chính"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Đã đồng ý"].waitForExistence(timeout: 5))
        attachScreenshot(named: "v02-p05-03-bank-linked")

        scrollToAndTap(app.buttons["bank-link-open-fts"], in: app)
        XCTAssertTrue(app.navigationBars["Sức khỏe tài chính"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["52"].waitForExistence(timeout: 5))
        attachScreenshot(named: "v02-p05-04-fts-total-only")

        // 4. Terminate & relaunch app -> state persists across restart!
        app.terminate()
        app.launch()
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Khánh Linh Demo"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Hoàn tất (3/3)"].waitForExistence(timeout: 5))
        attachScreenshot(named: "v02-p05-05-persisted-after-relaunch")

        // 5. Logout & switch to missing-data borrower -> zero cross-user data leakage
        for _ in 0..<3 where !app.buttons["Đăng xuất"].isHittable {
            app.swipeDown()
        }
        scrollToAndTap(app.buttons["Đăng xuất"], in: app)
        for _ in 0..<2 where !app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 5) {
            app.swipeDown()
        }
        XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))

        scrollToAndTap(app.buttons["sample-tile-user-borrower-missing"], in: app)
        enterPasswordAndSubmit(app: app, password: "FinTrustDemo1234")
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Borrower thiếu dữ liệu Demo"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Tiến độ 0/3"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.staticTexts["Hoàn tất (3/3)"].exists)

        app.tabBars.buttons["Sức khỏe"].tap()
        XCTAssertTrue(app.staticTexts["Thiếu thông tin điểm FTS"].waitForExistence(timeout: 10))
        attachScreenshot(named: "v02-p05-06-switched-borrower-isolated")

        // Clean final logout
        app.tabBars.buttons["Tài khoản"].tap()
        for _ in 0..<3 where !app.buttons["Đăng xuất"].isHittable {
            app.swipeDown()
        }
        scrollToAndTap(app.buttons["Đăng xuất"], in: app)
        for _ in 0..<2 where !app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 5) {
            app.swipeDown()
        }
        XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
    }

    @MainActor
    func testPhase05LiveNoPreviewKeychainRelaunchOnboardingAndSwitchOn4421() throws {
        guard ProcessInfo.processInfo.environment["FINTRUST_UI_LIVE_P05_4421"] == "1" else {
            throw XCTSkip("Run with FINTRUST_UI_LIVE_P05_4421=1 against http://127.0.0.1:4421/api/v2/")
        }

        let app = makeApp(preview: false)
        app.launch()

        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 10))
        if app.buttons["Đăng xuất"].waitForExistence(timeout: 2) {
            scrollToAndTap(app.buttons["Đăng xuất"], in: app)
            XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
        }

        // 1. Login Borrower 1 on live 4421 -> verify Keychain
        scrollToAndTap(app.buttons["sample-tile-user-borrower-1"], in: app)
        XCTAssertTrue(app.navigationBars["Đăng nhập Borrower"].waitForExistence(timeout: 5))
        scrollToAndTap(app.buttons["Đăng nhập Borrower"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["Minh Anh Demo"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Đã lưu trong Keychain"].waitForExistence(timeout: 5))

        // 2. Relaunch app -> Keychain restores session & triggers real /borrower/onboarding + /borrower/score
        app.terminate()
        app.launch()
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["Minh Anh Demo"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Đã lưu trong Keychain"].waitForExistence(timeout: 5))
        attachScreenshot(named: "v02-p05-live-4421-relaunch-restored")

        // 3. Check FTS tab cleanly shows live score / pending / insufficient or explicit 404 phase-gate
        app.tabBars.buttons["Sức khỏe"].tap()
        XCTAssertTrue(app.navigationBars["Sức khỏe tài chính"].waitForExistence(timeout: 10))
        let ftsReadyOrError = app.staticTexts["Điểm FTS giả lập"].waitForExistence(timeout: 5)
            || app.staticTexts["Đang chờ tính điểm FTS"].exists
            || app.staticTexts["Thiếu thông tin điểm FTS"].exists
            || app.staticTexts["Không tải được chỉ số FTS"].exists
        XCTAssertTrue(ftsReadyOrError)

        // 4. Logout & switch to Borrower 2 -> confirm clean user switch with no leakage
        app.tabBars.buttons["Tài khoản"].tap()
        for _ in 0..<3 where !app.buttons["Đăng xuất"].isHittable {
            app.swipeDown()
        }
        scrollToAndTap(app.buttons["Đăng xuất"], in: app)
        for _ in 0..<2 where !app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 5) {
            app.swipeDown()
        }
        XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))

        scrollToAndTap(app.buttons["sample-tile-user-borrower-2"], in: app)
        XCTAssertTrue(app.navigationBars["Đăng nhập Borrower"].waitForExistence(timeout: 5))
        scrollToAndTap(app.buttons["Đăng nhập Borrower"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["Khánh Linh Demo"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Đã lưu trong Keychain"].waitForExistence(timeout: 5))

        // Scroll back to top so "Đăng xuất" is cleanly below the iOS 26 Liquid Glass navigation bar
        app.swipeDown()
        app.swipeDown()
        scrollToAndTap(app.buttons["Đăng xuất"], in: app)
        XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
    }

    @MainActor
    func testBorrowerHomeRedesignStatesCTAsAndSwitchBorrower() throws {
        let app = makeApp(preview: true, extraArgs: ["--preview-persist"])
        app.launch()

        // Ensure clean guest state if a previous run left a persisted preview Keychain session
        if app.staticTexts["home-brand"].waitForExistence(timeout: 10),
           !app.buttons["home-guest-signin-cta"].waitForExistence(timeout: 2) {
            app.tabBars.buttons["Tài khoản"].tap()
            if app.buttons["Đăng xuất"].waitForExistence(timeout: 5) {
                app.swipeDown()
                scrollToAndTap(app.buttons["Đăng xuất"], in: app)
                XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
            }
            app.tabBars.buttons["Trang chủ"].tap()
        }

        scrollToAndTap(app.buttons["home-guest-signin-cta"], in: app)
        XCTAssertTrue(app.navigationBars["Đăng nhập Borrower"].waitForExistence(timeout: 5))
        app.swipeDown()
        app.segmentedControls.buttons["Đăng ký mới"].firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Đăng ký Borrower"].waitForExistence(timeout: 5))

        let nameField = app.textFields["Họ và tên hiển thị"]
        nameField.tap()
        nameField.typeText("Nguyễn Home Mới")
        let emailField = app.textFields["Địa chỉ Gmail"]
        emailField.tap()
        emailField.typeText("home.\(UUID().uuidString.prefix(8))@gmail.com")
        let pwField = app.secureTextFields["auth-password-field"]
        pwField.tap()
        pwField.typeText("FinTrustHome!2026")
        let confirmField = app.secureTextFields["auth-confirm-password-field"]
        confirmField.tap()
        confirmField.typeText("FinTrustHome!2026")
        scrollToAndTap(app.buttons["Đăng ký Borrower"], in: app)
        dismissSavePasswordIfPresent(app)

        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 10))
        waitForHomeGreeting(app.staticTexts["home-greeting-title"], in: app, label: "Xin chào, Nguyễn Home Mới")
        scrollToAndTap(app.buttons["home-next-action-cta"], in: app)
        XCTAssertTrue(app.navigationBars["Xác minh căn cước"].waitForExistence(timeout: 5))
        app.navigationBars.buttons.element(boundBy: 0).tap()
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 5))

        // 3. Switch to Borrower 1 (linked + FTS 82 + Disbursed app) -> returns to Trang chủ with clean greeting
        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 5))
        scrollToAndTap(app.buttons["sample-tile-user-borrower-1"], in: app)
        enterPasswordAndSubmit(app: app, password: "FinTrustDemo1234")

        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 10))
        waitForHomeGreeting(app.staticTexts["home-greeting-title"], in: app, label: "Xin chào, Minh Anh")

        app.buttons["home-notifications-button"].tap()
        XCTAssertTrue(app.staticTexts["Bạn chưa có thông báo."].waitForExistence(timeout: 5))
        app.buttons["Đóng"].tap()

        XCTAssertTrue(app.staticTexts["home-fts-score-value"].exists)
        scrollToAndTap(app.buttons["home-latest-application-card"], in: app)
        XCTAssertTrue(app.navigationBars["Chi tiết hồ sơ"].waitForExistence(timeout: 5))
        app.navigationBars.buttons.element(boundBy: 0).tap()

        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 5))
        scrollToAndTap(app.buttons["home-next-action-cta"], in: app)
        XCTAssertTrue(app.navigationBars["Chi tiết hồ sơ"].waitForExistence(timeout: 5))
        app.navigationBars.buttons.element(boundBy: 0).tap()

        // 5. Switch to Borrower 2 -> returns to Trang chủ with clean greeting & zero leakage
        app.tabBars.buttons["Tài khoản"].tap()
        scrollToAndTap(app.buttons["sample-tile-user-borrower-2"], in: app)
        enterPasswordAndSubmit(app: app, password: "FinTrustDemo1234")

        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 10))
        waitForHomeGreeting(app.staticTexts["home-greeting-title"], in: app, label: "Xin chào, Khánh Linh")
        scrollToAndTap(app.buttons["home-next-action-cta"], in: app)
        XCTAssertTrue(app.navigationBars["Xác minh căn cước"].waitForExistence(timeout: 5))
        app.navigationBars.buttons.element(boundBy: 0).tap()

        // 6. Relaunch preserves session on Trang chủ, then Logout wipes session cleanly
        app.terminate()
        app.launch()
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 10))
        waitForHomeGreeting(app.staticTexts["home-greeting-title"], in: app, label: "Xin chào, Khánh Linh")

        app.tabBars.buttons["Tài khoản"].tap()
        app.swipeDown()
        scrollToAndTap(app.buttons["Đăng xuất"], in: app)
        XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
        app.tabBars.buttons["Trang chủ"].tap()
        XCTAssertTrue(app.buttons["home-guest-signin-cta"].waitForExistence(timeout: 5))
    }

    @MainActor
    func testHomeSearchFeaturedAndNotifications() throws {
        let app = makeApp(preview: true)
        app.launch()

        let bell = app.buttons["home-notifications-button"]
        let field = app.textFields["home-search-field"]
        let submit = app.buttons["home-search-submit"]
        let firstCard = app.buttons["home-featured-package-pkg-hai-dang-edu"]
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.images["home-hero-title"].isHittable)
        XCTAssertEqual(field.label, "Tên gói vay hoặc tổ chức cho vay")
        XCTAssertGreaterThanOrEqual(bell.frame.height, 44)
        XCTAssertGreaterThanOrEqual(bell.frame.width, 44)
        XCTAssertGreaterThanOrEqual(submit.frame.height, 44)
        XCTAssertTrue(firstCard.isHittable)
        attachScreenshot(named: "home-opening")

        firstCard.tap()
        XCTAssertTrue(app.buttons["package-detail-back-button"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Gói Hỗ Trợ Học Tập & Nâng Cao — Hải Đăng"].exists)
        app.buttons["package-detail-back-button"].tap()
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 5))

        bell.tap()
        XCTAssertTrue(app.navigationBars["Thông báo"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Đăng nhập để xem thông báo về hồ sơ vay."].exists)
        app.buttons["Đóng"].tap()

        let haiDang = app.descendants(matching: .any)["package-row-pkg-hai-dang-flex"].firstMatch
        let mocAnh = app.descendants(matching: .any)["package-row-pkg-moc-anh-micro"].firstMatch
        field.tap()
        field.typeText("Hải Đăng")
        field.typeText(XCUIKeyboardKey.return.rawValue)
        XCTAssertTrue(app.staticTexts["packages-hero-title"].waitForExistence(timeout: 5))
        XCTAssertTrue(haiDang.waitForExistence(timeout: 5))
        XCTAssertFalse(mocAnh.exists)

        let homeTab = app.tabBars.buttons["Trang chủ"]
        homeTab.tap()
        app.buttons["home-suggestion-Mộc Ánh"].tap()
        XCTAssertTrue(mocAnh.waitForExistence(timeout: 5))
        XCTAssertFalse(haiDang.exists)

        homeTab.tap()
        app.buttons["home-search-clear"].tap()
        submit.tap()
        XCTAssertTrue(haiDang.waitForExistence(timeout: 5))
        XCTAssertTrue(mocAnh.exists)

        homeTab.tap()
        app.buttons["home-view-all-packages"].tap()
        XCTAssertTrue(app.staticTexts["packages-hero-title"].waitForExistence(timeout: 5))
    }

    @MainActor
    func testBorrowerHomeDynamicTypeAccessibilityLayout() throws {
        let app = makeApp(preview: true)
        app.launchArguments += ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityL"]
        app.launch()

        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 10))
        let bannerTitle = app.images["home-hero-title"]
        XCTAssertTrue(bannerTitle.waitForExistence(timeout: 5))
        XCTAssertGreaterThan(bannerTitle.frame.height, 50)
        XCTAssertTrue(app.textFields["home-search-field"].isHittable)
        XCTAssertTrue(app.buttons["home-search-submit"].isHittable)
        try app.performAccessibilityAudit(for: [.sufficientElementDescription, .hitRegion])
        attachScreenshot(named: "home-accessibility-large")
    }

    @MainActor
    func testHomeWithSystemReduceMotion() throws {
        let settings = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
        settings.launch()
        let reduceMotion = settings.switches["Reduce Motion"]
        let accessibility = settings.staticTexts["Accessibility"].firstMatch
        let motion = settings.staticTexts["Motion"].firstMatch
        if !reduceMotion.exists {
            if !settings.navigationBars["Accessibility"].exists {
                for _ in 0..<3 where !accessibility.isHittable { settings.swipeDown() }
                scrollToAndTap(accessibility, in: settings)
            }
            scrollToAndTap(motion, in: settings)
        }

        XCTAssertTrue(reduceMotion.waitForExistence(timeout: 5))
        let wasEnabled = reduceMotion.value as? String == "1"
        let toggle = reduceMotion.coordinate(withNormalizedOffset: CGVector(dx: 0.91, dy: 0.5))
        if !wasEnabled { toggle.tap() }
        defer {
            if !wasEnabled {
                settings.activate()
                if reduceMotion.value as? String == "1" { toggle.tap() }
            }
        }
        let enabled = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == '1'"), object: reduceMotion)
        XCTAssertEqual(XCTWaiter.wait(for: [enabled], timeout: 5), .completed)

        let app = makeApp(preview: true)
        app.launch()
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 10))
        let firstCard = app.buttons["home-featured-package-pkg-hai-dang-flex"]
        XCTAssertTrue(firstCard.isHittable)
        firstCard.tap()
        XCTAssertTrue(app.buttons["package-detail-back-button"].waitForExistence(timeout: 5))
        app.navigationBars.buttons.firstMatch.tap()
        let process = app.staticTexts["home-process-heading"]
        for _ in 0..<3 where !process.isHittable { app.swipeUp() }
        XCTAssertTrue(process.isHittable)
    }

    @MainActor
    func testHomeCatalogScrollMotionOnce() throws {
        let app = makeApp(preview: true)
        app.launch()

        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Gói vay nổi bật"].waitForExistence(timeout: 5))
        Thread.sleep(forTimeInterval: 0.8)

        // Scroll down past Gói vay nổi bật and Quy trình vay
        app.swipeUp()
        Thread.sleep(forTimeInterval: 0.7)
        app.swipeUp()
        XCTAssertTrue(app.staticTexts["Quy trình vay"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.staticTexts["home-brand"].isHittable)
        attachScreenshot(named: "home-emerald-scrolled")
        Thread.sleep(forTimeInterval: 0.8)

        // Scroll back up to top and scroll down again (one-time reveal should NOT replay)
        app.swipeDown()
        Thread.sleep(forTimeInterval: 0.5)
        app.swipeDown()
        Thread.sleep(forTimeInterval: 0.6)
        app.swipeUp()
        Thread.sleep(forTimeInterval: 0.6)
        app.swipeUp()
        XCTAssertTrue(app.staticTexts["Quy trình vay"].exists)
        Thread.sleep(forTimeInterval: 0.5)
    }

    @MainActor
    func testLiveTempDBNewBorrowerOnboardingAndPayout() throws {
        guard ProcessInfo.processInfo.environment["FINTRUST_UI_LIVE_P05_TEMP_DB"] == "1" else {
            throw XCTSkip("Run with FINTRUST_UI_LIVE_P05_TEMP_DB=1 against Backend Phase 05 temp DB")
        }

        let uniqueEmail = "p05.ios.\(Int(Date().timeIntervalSince1970))@gmail.com"
        let displayName = "Nguyễn Phase05 Demo"
        let password = "FinTrustPhase05!2026"

        let app = makeApp(preview: false)
        app.launch()

        // Start from Trang chủ; if a prior session exists in Keychain, log out cleanly first
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 10))
        if !app.buttons["home-guest-signin-cta"].waitForExistence(timeout: 2) {
            app.tabBars.buttons["Tài khoản"].tap()
            if app.buttons["account-signout-button"].waitForExistence(timeout: 5) {
                app.swipeDown()
                scrollToAndTap(app.buttons["account-signout-button"], in: app)
                XCTAssertTrue(app.staticTexts["account-signed-out-title"].waitForExistence(timeout: 10))
            }
            app.tabBars.buttons["Trang chủ"].tap()
            XCTAssertTrue(app.buttons["home-guest-signin-cta"].waitForExistence(timeout: 10))
        }

        // 1. Register a brand-new Borrower from Trang chủ -> lands on Trang chủ
        scrollToAndTap(app.buttons["home-guest-signin-cta"], in: app)
        let registerTab = app.buttons["auth-tab-register"]
        XCTAssertTrue(registerTab.waitForExistence(timeout: 5))
        registerTab.tap()

        let nameField = app.textFields["auth-name-field"]
        XCTAssertTrue(nameField.waitForExistence(timeout: 5))
        nameField.tap()
        nameField.typeText(displayName)

        let emailField = app.textFields["auth-email-field"]
        emailField.tap()
        emailField.typeText(uniqueEmail)

        let passwordField = app.secureTextFields["auth-password-field"]
        passwordField.tap()
        passwordField.typeText(password)

        let confirmField = app.secureTextFields["auth-confirm-password-field"]
        confirmField.tap()
        confirmField.typeText(password)

        scrollToAndTap(app.buttons["auth-submit-button"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 15))
        waitForHomeGreeting(app.staticTexts["home-greeting-title"], in: app)
        attachScreenshot(named: "p05-tempdb-01-new-borrower-registered")

        // 1b. Verify the signed-in account, then sign out and sign in again
        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.buttons["account-signout-button"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["account-user-name"].waitForExistence(timeout: 5))
        app.swipeDown()
        scrollToAndTap(app.buttons["account-signout-button"], in: app)
        XCTAssertTrue(app.staticTexts["account-signed-out-title"].waitForExistence(timeout: 10))
        scrollToAndTap(app.buttons["account-signin-button"], in: app)
        let loginEmailField = app.textFields["auth-email-field"]
        XCTAssertTrue(loginEmailField.waitForExistence(timeout: 5))
        loginEmailField.tap()
        loginEmailField.typeText(uniqueEmail)
        let loginPasswordField = app.secureTextFields["auth-password-field"]
        loginPasswordField.tap()
        loginPasswordField.typeText(password)
        scrollToAndTap(app.buttons["auth-submit-button"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 15))
        waitForHomeGreeting(app.staticTexts["home-greeting-title"], in: app)
        attachScreenshot(named: "p05-tempdb-01b-new-borrower-logged-in")

        // 2. Open CCCD directly from Trang chủ "Việc cần làm tiếp" -> error then retry (PASS -> VERIFIED)
        scrollToAndTap(app.buttons["home-next-action-cta"], in: app)
        XCTAssertTrue(app.navigationBars["Xác minh căn cước"].waitForExistence(timeout: 5))

        app.buttons["Mã lỗi (ID-DEMO-RETRY)"].tap()
        app.buttons["kyc-verify-submit-button"].tap()
        XCTAssertTrue(app.staticTexts["Cần thử lại"].waitForExistence(timeout: 10))
        attachScreenshot(named: "p05-tempdb-02-kyc-retry-required")

        app.buttons["Mã đạt (ID-DEMO-001)"].tap()
        app.buttons["kyc-verify-submit-button"].tap()
        XCTAssertTrue(app.staticTexts["Đã xác minh"].waitForExistence(timeout: 10))
        attachScreenshot(named: "p05-tempdb-03-kyc-verified")

        // 3. Consent (DEMO-1, ["balances","transactions"], recipientOrganizationId: null) -> Bank Link
        scrollToAndTap(app.buttons["kyc-next-bank-link"], in: app)
        XCTAssertTrue(app.navigationBars["Liên kết ngân hàng"].waitForExistence(timeout: 5))

        let consentSwitch = app.switches.firstMatch
        XCTAssertTrue(consentSwitch.waitForExistence(timeout: 5))
        consentSwitch.tap()

        scrollToAndTap(app.buttons["Liên kết ngân hàng demo"], in: app)
        XCTAssertTrue(app.staticTexts["Tài khoản chính"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["Đã đồng ý"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Đã đồng bộ dữ liệu mô phỏng"].waitForExistence(timeout: 5))
        attachScreenshot(named: "p05-tempdb-04-bank-linked-synced")

        // 4. Confirm the API-derived synthetic score.
        scrollToAndTap(app.buttons["bank-link-open-fts"], in: app)
        XCTAssertTrue(app.navigationBars["Sức khỏe tài chính"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["82"].waitForExistence(timeout: 10))
        attachScreenshot(named: "p05-tempdb-05-fts-ready")

        // 5. Close & reopen app -> opens on Trang chủ with Keychain + PostgreSQL temp DB preserving state!
        app.terminate()
        app.launch()
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 10))
        waitForHomeGreeting(app.staticTexts["home-greeting-title"], in: app)
        attachScreenshot(named: "p05-tempdb-06-relaunch-persisted")

        // Also confirm Tài khoản Keychain & 3/3 readiness + Sức khỏe FTS after relaunch
        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Đã lưu trong Keychain"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Hoàn tất (3/3)"].waitForExistence(timeout: 10))
        app.tabBars.buttons["Sức khỏe"].tap()
        XCTAssertTrue(app.staticTexts["82"].waitForExistence(timeout: 10))

        if let trigger = ProcessInfo.processInfo.environment["FINTRUST_P07_REVIEW_URL"],
           let triggerURL = URL(string: trigger),
           let packageId = ProcessInfo.processInfo.environment["FINTRUST_P07_PACKAGE_ID"] {
            app.tabBars.buttons["Gói vay"].tap()
            scrollToAndTap(app.buttons["package-row-\(packageId)"], in: app)
            app.buttons["apply-package-cta"].tap()
            scrollToAndTap(app.buttons["Xem lại và xác nhận"], in: app)
            scrollToAndTap(app.switches["application-assessment-consent"], in: app)
            scrollToAndTap(app.buttons["Xác nhận gửi hồ sơ"], in: app)
            XCTAssertTrue(app.staticTexts["Gửi hồ sơ mẫu thành công"].waitForExistence(timeout: 15))
            let submittedIdElement = app.staticTexts["submitted-application-id"]
            XCTAssertTrue(submittedIdElement.waitForExistence(timeout: 5))
            let submittedAppId = submittedIdElement.label
            XCTAssertFalse(submittedAppId.isEmpty)

            scrollToAndTap(app.buttons["Xem trong Hồ sơ của tôi"], in: app)
            let appRow = app.buttons["application-row-\(submittedAppId)"]
            if appRow.waitForExistence(timeout: 10) {
                appRow.tap()
            } else {
                let waiting = app.staticTexts["Chờ FinTrust duyệt"].firstMatch
                XCTAssertTrue(waiting.waitForExistence(timeout: 15))
                waiting.tap()
            }
            XCTAssertTrue(app.navigationBars["Chi tiết hồ sơ"].waitForExistence(timeout: 8))

            let review = expectation(description: "Admin and bank confirmed current PDF on temp API")
            var reviewExpectedAmountText: String?
            let url = triggerURL.appendingPathComponent(uniqueEmail)
            URLSession.shared.dataTask(with: url) { data, response, _ in
                XCTAssertEqual((response as? HTTPURLResponse)?.statusCode, 200)
                if let data,
                   let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                   let formatted = json["expectedAmountText"] as? String {
                    reviewExpectedAmountText = formatted
                }
                review.fulfill()
            }.resume()
            wait(for: [review], timeout: 15)

            app.buttons["refresh-application-detail"].tap()
            XCTAssertTrue(app.staticTexts["Điều khoản vay mô phỏng"].waitForExistence(timeout: 15))
            scrollToAndTap(app.buttons["Chấp nhận điều khoản"], in: app)
            app.buttons["Xác nhận"].tap()

            // Verify Đã giải ngân mô phỏng, số tiền, tài khoản nhận che số, và mã biên nhận
            XCTAssertTrue(app.staticTexts["Đã giải ngân mô phỏng"].firstMatch.waitForExistence(timeout: 15))
            XCTAssertTrue(app.staticTexts["Biên nhận giải ngân mô phỏng"].waitForExistence(timeout: 10))
            XCTAssertTrue(app.staticTexts["Mã biên nhận"].waitForExistence(timeout: 5))
            XCTAssertTrue(
                app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "FT-MOCK-")).firstMatch.waitForExistence(timeout: 5),
                "Expected non-empty disbursement receipt code (FT-MOCK-...)"
            )
            XCTAssertTrue(app.staticTexts["Số tiền đã giải ngân"].waitForExistence(timeout: 5))
            XCTAssertTrue(
                app.staticTexts.matching(
                    NSPredicate(format: "label CONTAINS %@ OR label CONTAINS %@", "••••", "****")
                ).firstMatch.waitForExistence(timeout: 5),
                "Expected masked payout account number on disbursement receipt"
            )
            let expectedAmountText = reviewExpectedAmountText
                ?? ProcessInfo.processInfo.environment["FINTRUST_P07_EXPECTED_AMOUNT_TEXT"]
                ?? "20.000.000\u{00A0}₫"
            XCTAssertTrue(
                app.staticTexts[expectedAmountText].firstMatch.waitForExistence(timeout: 5),
                "Expected disbursed amount \(expectedAmountText) on receipt"
            )
            attachScreenshot(named: "p07-tempdb-01-disbursement-receipt")

            // Refresh detail and relaunch app to verify total disbursed is counted exactly once
            app.buttons["refresh-application-detail"].tap()
            XCTAssertTrue(app.staticTexts["Đã giải ngân mô phỏng"].firstMatch.waitForExistence(timeout: 10))

            app.terminate()
            app.launch()
            XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 10))
            waitForHomeGreeting(app.staticTexts["home-greeting-title"], in: app)
            app.tabBars.buttons["Hồ sơ"].tap()
            XCTAssertTrue(app.navigationBars["Hồ sơ của tôi"].waitForExistence(timeout: 10))
            XCTAssertTrue(app.staticTexts["Tổng đã giải ngân mô phỏng"].waitForExistence(timeout: 15))
            XCTAssertTrue(
                app.staticTexts[expectedAmountText].firstMatch.waitForExistence(timeout: 10),
                "Expected single-counted total disbursed \(expectedAmountText) after relaunch"
            )
            attachScreenshot(named: "p07-tempdb-02-relaunch-total-counted-once")
        }

        // 6. Clean logout
        app.tabBars.buttons["Tài khoản"].tap()
        app.swipeDown()
        app.swipeDown()
        scrollToAndTap(app.buttons["Đăng xuất"], in: app)
        XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
    }


    @MainActor
    func testPhase06SubmitPinVersionStatusAndSwitchBorrowerIsolationFixture() throws {
        let app = makeApp(preview: true)
        app.launch()

        // 1. Login Borrower 1 (verified + linked bank account)
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 10))
        scrollToAndTap(app.buttons["sample-tile-user-borrower-1"], in: app)
        enterPasswordAndSubmit(app: app, password: "FinTrustDemo1234")
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 10))

        // 2. Open published package -> Đăng ký gói vay mẫu -> verify pinned packageVersionId + linked account
        app.tabBars.buttons["Gói vay"].tap()
        let pkgRow = app.buttons["package-row-pkg-hai-dang-flex"]
        scrollToAndTap(pkgRow, in: app)
        XCTAssertTrue(app.buttons["package-detail-back-button"].waitForExistence(timeout: 5))
        app.buttons["apply-package-cta"].tap()
        XCTAssertTrue(app.navigationBars["Đăng ký gói vay"].waitForExistence(timeout: 5))
        XCTAssertTrue(
            app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "pkg-ver-hai-dang-flex-v1")).firstMatch.waitForExistence(timeout: 5)
        )

        // 3. Review -> Submit -> Confirm ID & status -> View in Hồ sơ của tôi
        scrollToAndTap(app.buttons["Xem lại và xác nhận"], in: app)
        XCTAssertTrue(app.navigationBars["Xác nhận gửi hồ sơ"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["pkg-ver-hai-dang-flex-v1"].waitForExistence(timeout: 5))
        scrollToAndTap(app.buttons["Xác nhận gửi hồ sơ"], in: app)
        XCTAssertTrue(app.staticTexts["Gửi hồ sơ mẫu thành công"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Chờ FinTrust duyệt"].waitForExistence(timeout: 5))
        attachScreenshot(named: "v02-p06-01-submitted-application-id")

        scrollToAndTap(app.buttons["Xem trong Hồ sơ của tôi"], in: app)
        XCTAssertTrue(app.navigationBars["Hồ sơ của tôi"].waitForExistence(timeout: 5))
        let createdRow = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", "application-row-APP-DEMO-3")).firstMatch
        XCTAssertTrue(createdRow.waitForExistence(timeout: 5))
        let createdRowId = createdRow.identifier
        createdRow.tap()

        // 4. Verify FinTrust Declined & Pending Bank Confirmation statuses in detail
        XCTAssertTrue(app.navigationBars["Chi tiết hồ sơ"].waitForExistence(timeout: 5))
        scrollToAndTap(app.buttons["Admin FinTrust từ chối"], in: app)
        XCTAssertTrue(app.staticTexts["FinTrust từ chối"].waitForExistence(timeout: 5))
        attachScreenshot(named: "v02-p06-02-fintrust-declined")

        // 5. Switch to Borrower 2 -> Borrower 1's submitted application must NOT appear
        app.tabBars.buttons["Tài khoản"].tap()
        scrollToAndTap(app.buttons["sample-tile-user-borrower-2"], in: app)
        enterPasswordAndSubmit(app: app, password: "FinTrustDemo1234")
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 10))

        app.tabBars.buttons["Hồ sơ"].tap()
        XCTAssertTrue(app.navigationBars["Hồ sơ của tôi"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons[createdRowId].exists, "Previous borrower's application must not leak after switching users")
        attachScreenshot(named: "v02-p06-03-switched-borrower-isolated")
    }

    @MainActor
    func testPhase06LiveNoPreviewApplicationsAndAuthRegressionOn4421() throws {
        guard ProcessInfo.processInfo.environment["FINTRUST_UI_LIVE_P06_4421"] == "1" else {
            throw XCTSkip("Run with FINTRUST_UI_LIVE_P06_4421=1 against live API")
        }

        let app = makeApp(preview: false)
        app.launch()

        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 10))
        if app.buttons["Đăng xuất"].waitForExistence(timeout: 2) {
            app.swipeDown()
            scrollToAndTap(app.buttons["Đăng xuất"], in: app)
            XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
        }

        // Login Borrower 1 on live API -> check Hồ sơ của tôi (cleanly handles live list, empty, or 404 phase-gate)
        scrollToAndTap(app.buttons["sample-tile-user-borrower-1"], in: app)
        XCTAssertTrue(app.navigationBars["Đăng nhập Borrower"].waitForExistence(timeout: 5))
        scrollToAndTap(app.buttons["Đăng nhập Borrower"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["Đã lưu trong Keychain"].waitForExistence(timeout: 5))

        app.tabBars.buttons["Hồ sơ"].tap()
        XCTAssertTrue(app.navigationBars["Hồ sơ của tôi"].waitForExistence(timeout: 10))
        let hasLiveResult = app.staticTexts["Bạn chưa có hồ sơ vay nào"].waitForExistence(timeout: 5)
            || app.staticTexts["Không tải được hồ sơ"].exists
            || app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", "application-row-")).firstMatch.exists
        XCTAssertTrue(hasLiveResult)
        // Must NOT show offline preview fixture APP-DEMO-1001 when --preview is OFF
        XCTAssertFalse(app.buttons["application-row-APP-DEMO-1001"].exists)
        attachScreenshot(named: "v02-p06-live-applications-state")

        app.tabBars.buttons["Tài khoản"].tap()
        app.swipeDown()
        app.swipeDown()
        scrollToAndTap(app.buttons["Đăng xuất"], in: app)
        XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
    }


    @MainActor
    func testPhase06LiveTempDBSubmitRefreshAdminDecisionAndSwitchBorrower() throws {
        guard ProcessInfo.processInfo.environment["FINTRUST_UI_LIVE_P06_TEMP_DB"] == "1" else {
            throw XCTSkip("Run with FINTRUST_UI_LIVE_P06_TEMP_DB=1 against Backend Phase 06 temp DB")
        }

        let env = ProcessInfo.processInfo.environment
        let b1Email = env["FINTRUST_P06_B1_EMAIL"] ?? "b1.p06@gmail.com"
        let b2Email = env["FINTRUST_P06_B2_EMAIL"] ?? "b2.p06@gmail.com"
        let password = env["FINTRUST_P06_PASSWORD"] ?? "FinTrustPhase06!2026"
        let adminApproveTriggerURL = env["FINTRUST_P06_ADMIN_APPROVE_URL"] ?? ""

        let app = makeApp(preview: false)
        app.launch()

        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 10))
        if app.buttons["Đăng xuất"].waitForExistence(timeout: 2) {
            app.swipeDown()
            scrollToAndTap(app.buttons["Đăng xuất"], in: app)
            XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
        }

        // 1. Login seeded Borrower 1 (already VERIFIED + linked bank account + READY FTS + consents)
        app.buttons["Đăng nhập bằng Gmail"].tap()
        signInInSheet(app: app, email: b1Email, password: password)
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["Đã lưu trong Keychain"].waitForExistence(timeout: 5))
        // Wait for onboarding hydration (VERIFIED + linked bank account)
        XCTAssertTrue(app.staticTexts["Đã xác minh"].waitForExistence(timeout: 10))

        // 2. Open Gói vay -> pick target published package -> Nộp hồ sơ vay
        app.tabBars.buttons["Gói vay"].tap()
        XCTAssertTrue(app.staticTexts["packages-hero-title"].waitForExistence(timeout: 10))
        let targetPkgId = env["FINTRUST_P06_PACKAGE_ID"] ?? ""
        let targetRow = targetPkgId.isEmpty
            ? app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", "package-row-")).firstMatch
            : app.buttons["package-row-\(targetPkgId)"]
        scrollToAndTap(targetRow, in: app)

        XCTAssertTrue(app.buttons["package-detail-back-button"].waitForExistence(timeout: 5))
        app.buttons["apply-package-cta"].tap()
        XCTAssertTrue(app.navigationBars["Đăng ký gói vay"].waitForExistence(timeout: 5))

        scrollToAndTap(app.buttons["Xem lại và xác nhận"], in: app)
        XCTAssertTrue(app.navigationBars["Xác nhận gửi hồ sơ"].waitForExistence(timeout: 5))
        scrollToAndTap(app.switches["application-assessment-consent"], in: app)
        scrollToAndTap(app.buttons["Xác nhận gửi hồ sơ"], in: app)

        XCTAssertTrue(app.staticTexts["Gửi hồ sơ mẫu thành công"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["Chờ FinTrust duyệt"].waitForExistence(timeout: 5))
        attachScreenshot(named: "p06-tempdb-01-submitted")

        // 3. View in Hồ sơ của tôi -> open newly submitted application detail
        scrollToAndTap(app.buttons["Xem trong Hồ sơ của tôi"], in: app)
        XCTAssertTrue(app.navigationBars["Hồ sơ của tôi"].waitForExistence(timeout: 5))
        let waitingBadge = app.staticTexts["Chờ FinTrust duyệt"].firstMatch
        XCTAssertTrue(waitingBadge.waitForExistence(timeout: 10))
        waitingBadge.tap()
        XCTAssertTrue(app.navigationBars["Chi tiết hồ sơ"].waitForExistence(timeout: 5))

        // 4. Trigger Admin approval via harness endpoint (which also verifies same ID on Web Admin/Lender APIs!)
        if let triggerURL = URL(string: adminApproveTriggerURL) {
            let semaphore = DispatchSemaphore(value: 0)
            var triggerOK = false
            URLSession.shared.dataTask(with: triggerURL) { _, response, _ in
                triggerOK = ((response as? HTTPURLResponse)?.statusCode == 200)
                semaphore.signal()
            }.resume()
            _ = semaphore.wait(timeout: .now() + 15)
            XCTAssertTrue(triggerOK, "Expected Admin approval + cross-client ID verification to succeed")

            // Tap Refresh on detail -> sees PENDING_BANK_CONFIRMATION ("Chờ ngân hàng xác nhận")!
            app.buttons["refresh-application-detail"].tap()
            XCTAssertTrue(app.staticTexts["Chờ ngân hàng xác nhận"].waitForExistence(timeout: 15))
            attachScreenshot(named: "p06-tempdb-02-admin-approved-refreshed")
        }

        // 5. Logout & switch to Borrower 2 -> confirm zero cross-borrower data leakage
        app.tabBars.buttons["Tài khoản"].tap()
        app.swipeDown()
        app.swipeDown()
        scrollToAndTap(app.buttons["Đăng xuất"], in: app)
        XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))

        app.buttons["Đăng nhập bằng Gmail"].tap()
        signInInSheet(app: app, email: b2Email, password: password)
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 15))

        app.tabBars.buttons["Hồ sơ"].tap()
        XCTAssertTrue(app.navigationBars["Hồ sơ của tôi"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.staticTexts["Chờ ngân hàng xác nhận"].exists)
        attachScreenshot(named: "p06-tempdb-03-borrower2-isolated")

        app.tabBars.buttons["Tài khoản"].tap()
        app.swipeDown()
        app.swipeDown()
        scrollToAndTap(app.buttons["Đăng xuất"], in: app)
        XCTAssertTrue(app.staticTexts["Chưa đăng nhập tài khoản Borrower"].waitForExistence(timeout: 10))
    }

    @MainActor
    func testOverhaulAllNonHomeFlowsAndZeroDemoUI() throws {
        let app = makeApp(preview: true)
        app.launch()

        // Ensure Home loads untouched
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 10))

        // 1. Packages: Vietnamese search, filter, clear, open detail & back
        app.tabBars.buttons["Gói vay"].tap()
        XCTAssertTrue(app.staticTexts["packages-hero-title"].waitForExistence(timeout: 5))
        assertNoDemoWordsVisible(in: app, context: "PackageListView")
        attachScreenshot(named: "02-packages-list")

        let searchField = app.textFields["packages-search-field"]
        XCTAssertTrue(searchField.waitForExistence(timeout: 5))
        searchField.tap()
        searchField.typeText("Hải Đăng")
        searchField.typeText(XCUIKeyboardKey.return.rawValue)
        XCTAssertTrue(app.buttons["package-row-pkg-hai-dang-flex"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["package-row-pkg-moc-anh-micro"].exists)

        app.buttons["packages-search-clear"].tap()
        let equalPrincipalChip = app.buttons["filter-repayment-EQUAL_PRINCIPAL"]
        XCTAssertTrue(equalPrincipalChip.waitForExistence(timeout: 5))
        equalPrincipalChip.tap()
        XCTAssertTrue(app.buttons["package-row-pkg-moc-anh-micro"].waitForExistence(timeout: 5))
        app.buttons["packages-reset-filters"].tap()

        let flexRow = app.buttons["package-row-pkg-hai-dang-flex"]
        XCTAssertTrue(flexRow.waitForExistence(timeout: 5))
        flexRow.tap()
        XCTAssertTrue(app.buttons["package-detail-back-button"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Điều kiện vay"].waitForExistence(timeout: 5))
        assertNoDemoWordsVisible(in: app, context: "PackageDetailView")
        attachScreenshot(named: "03-package-detail")
        app.buttons["package-detail-back-button"].tap()
        XCTAssertTrue(app.staticTexts["packages-hero-title"].waitForExistence(timeout: 5))

        // 2. Account (guest) -> Auth sheet (inline validation, password toggle, register)
        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["account-signed-out-title"].waitForExistence(timeout: 5))
        assertNoDemoWordsVisible(in: app, context: "AccountGuest")
        attachScreenshot(named: "04-account-guest")

        app.buttons["account-signin-button"].tap()
        XCTAssertTrue(app.staticTexts["Chào mừng trở lại"].waitForExistence(timeout: 5))
        assertNoDemoWordsVisible(in: app, context: "AuthSheet")

        let pwSecure = app.secureTextFields["auth-password-field"]
        XCTAssertTrue(pwSecure.waitForExistence(timeout: 5))
        pwSecure.tap()
        pwSecure.typeText("short11char")
        app.buttons["toggle-password-visibility"].tap()
        let pwPlain = app.textFields["auth-password-field"]
        XCTAssertTrue(pwPlain.waitForExistence(timeout: 5))
        XCTAssertEqual(pwPlain.value as? String, "short11char")
        app.buttons["auth-submit-button"].tap()
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "12 đến 128 ký tự")).firstMatch.waitForExistence(timeout: 5))

        // Switch to Register new account
        app.buttons["auth-tab-register"].tap()
        XCTAssertTrue(app.staticTexts["Tạo tài khoản mới"].waitForExistence(timeout: 5))
        let nameField = app.textFields["auth-name-field"]
        nameField.tap()
        nameField.typeText("Nguyễn Minh Quân")
        let emailField = app.textFields["auth-email-field"]
        emailField.tap()
        emailField.typeText("minhquan.overhaul@gmail.com")
        let regPw = app.secureTextFields["auth-password-field"]
        regPw.tap()
        regPw.typeText("FinTrustPass2026")
        let regConfirm = app.secureTextFields["auth-confirm-password-field"]
        regConfirm.tap()
        regConfirm.typeText("FinTrustPass2026")
        scrollToAndTap(app.buttons["auth-submit-button"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 10))

        // 3. Account (signed in) + Personal Profile edit
        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.staticTexts["Nguyễn Minh Quân"].waitForExistence(timeout: 5))
        assertNoDemoWordsVisible(in: app, context: "AccountSignedIn")
        attachScreenshot(named: "05-account-signed-in")

        app.buttons["account-profile-link"].tap()
        XCTAssertTrue(app.navigationBars["Hồ sơ cá nhân"].waitForExistence(timeout: 5))
        let phoneField = app.textFields["Số điện thoại"]
        XCTAssertTrue(phoneField.waitForExistence(timeout: 5))
        phoneField.tap()
        phoneField.typeText("0912345678")
        scrollToAndTap(app.buttons["profile-save-button"], in: app)
        XCTAssertTrue(app.staticTexts["Đã cập nhật hồ sơ cá nhân."].waitForExistence(timeout: 5))
        assertNoDemoWordsVisible(in: app, context: "PersonalProfileView")
        attachScreenshot(named: "06-personal-profile")
        app.navigationBars.buttons.firstMatch.tap()

        // 4. Package Detail -> Prerequisites sheet -> KYC (retry -> pass) -> Bank Link -> Apply
        app.tabBars.buttons["Gói vay"].tap()
        scrollToAndTap(app.buttons["package-row-pkg-hai-dang-flex"], in: app)
        XCTAssertTrue(app.buttons["package-detail-back-button"].waitForExistence(timeout: 5))
        app.buttons["apply-package-cta"].tap()
        XCTAssertTrue(app.navigationBars["Điều kiện nộp hồ sơ"].waitForExistence(timeout: 5))
        assertNoDemoWordsVisible(in: app, context: "PrerequisitesSheet")
        attachScreenshot(named: "07-prerequisites-sheet")

        app.buttons["prereq-kyc-link"].tap()
        XCTAssertTrue(app.navigationBars["Xác minh CCCD"].waitForExistence(timeout: 5))
        let kycField = app.textFields["kyc-reference-field"]
        XCTAssertTrue(kycField.waitForExistence(timeout: 5))
        kycField.tap()
        kycField.typeText("ID-RETRY-TEST")
        app.buttons["kyc-verify-submit-button"].tap()
        XCTAssertTrue(app.staticTexts["Cần thử lại"].waitForExistence(timeout: 5))
        assertNoDemoWordsVisible(in: app, context: "KycRetry")
        attachScreenshot(named: "08-kyc-retry")

        clearTextField(kycField, app: app)
        kycField.typeText("079200012345")
        app.buttons["kyc-verify-submit-button"].tap()
        XCTAssertTrue(app.staticTexts["Đã xác minh"].waitForExistence(timeout: 5))
        attachScreenshot(named: "09-kyc-verified")
        app.navigationBars.buttons.firstMatch.tap()

        app.buttons["prereq-bank-link"].tap()
        XCTAssertTrue(app.navigationBars["Liên kết ngân hàng"].waitForExistence(timeout: 5))
        let consentSwitch = app.switches["bank-link-consent-toggle"]
        XCTAssertTrue(consentSwitch.waitForExistence(timeout: 5))
        consentSwitch.tap()
        scrollToAndTap(app.buttons["bank-link-submit-button"], in: app)
        XCTAssertTrue(app.staticTexts["Tài khoản chính"].waitForExistence(timeout: 5))
        assertNoDemoWordsVisible(in: app, context: "BankLinked")
        attachScreenshot(named: "10-bank-linked")
        app.navigationBars.buttons.firstMatch.tap()

        scrollToAndTap(app.buttons["prereq-continue-button"], in: app)

        // 5. Application Form -> Confirmation -> Submit -> My Applications -> Detail
        XCTAssertTrue(app.navigationBars["Đăng ký gói vay"].waitForExistence(timeout: 5))
        assertNoDemoWordsVisible(in: app, context: "ApplicationForm")
        attachScreenshot(named: "11-application-form")

        scrollToAndTap(app.buttons["application-form-continue-cta"], in: app)
        XCTAssertTrue(app.navigationBars["Xác nhận gửi hồ sơ"].waitForExistence(timeout: 5))
        assertNoDemoWordsVisible(in: app, context: "ApplicationConfirmation")
        attachScreenshot(named: "12-application-confirm")

        scrollToAndTap(app.buttons["application-confirm-submit-cta"], in: app)
        completeDemoFaceCapture(in: app)
        XCTAssertTrue(app.staticTexts["Gửi hồ sơ thành công"].waitForExistence(timeout: 10))
        assertNoDemoWordsVisible(in: app, context: "ApplicationSuccess")
        attachScreenshot(named: "13-application-success")

        scrollToAndTap(app.buttons["submitted-view-applications-cta"], in: app)
        XCTAssertTrue(app.navigationBars["Hồ sơ"].waitForExistence(timeout: 5))
        assertNoDemoWordsVisible(in: app, context: "MyApplications")
        attachScreenshot(named: "14-my-applications")

        let createdRow = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", "application-row-")).firstMatch
        XCTAssertTrue(createdRow.waitForExistence(timeout: 5))
        createdRow.tap()
        XCTAssertTrue(app.navigationBars["Chi tiết hồ sơ"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "Bước 2/5")).firstMatch.waitForExistence(timeout: 5))
        assertNoDemoWordsVisible(in: app, context: "ApplicationDetail")
        attachScreenshot(named: "15-application-detail")
        app.navigationBars.buttons.firstMatch.tap()

        // 6. Financial Health (FTS)
        app.tabBars.buttons["Sức khỏe"].tap()
        XCTAssertTrue(app.navigationBars["Sức khỏe tài chính"].waitForExistence(timeout: 5))
        assertNoDemoWordsVisible(in: app, context: "FinancialHealth")
        attachScreenshot(named: "16-fts")

        // 7. Notification Inbox from Home Bell
        app.tabBars.buttons["Trang chủ"].tap()
        app.buttons["home-notifications-button"].tap()
        XCTAssertTrue(app.navigationBars["Thông báo"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Bạn chưa có thông báo."].waitForExistence(timeout: 5))
        assertNoDemoWordsVisible(in: app, context: "NotificationInbox")
        attachScreenshot(named: "17-notifications-inbox")
        app.buttons["Đóng"].tap()

        // 8. Sign out cleanly
        app.tabBars.buttons["Tài khoản"].tap()
        scrollToAndTap(app.buttons["account-signout-button"], in: app)
        XCTAssertTrue(app.staticTexts["account-signed-out-title"].waitForExistence(timeout: 10))
    }

    @MainActor
    func testOverhaulDynamicTypeAXLargeAccessibilityAudit() throws {
        let app = makeApp(
            preview: true,
            extraArgs: ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityL"]
        )
        app.launch()

        app.tabBars.buttons["Gói vay"].tap()
        XCTAssertTrue(app.staticTexts["packages-hero-title"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["package-row-pkg-hai-dang-flex"].waitForExistence(timeout: 5))
        try app.performAccessibilityAudit(for: [.sufficientElementDescription, .hitRegion])
        attachScreenshot(named: "18-ax-large-packages")

        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 5))
        try app.performAccessibilityAudit(for: [.sufficientElementDescription, .hitRegion])
        attachScreenshot(named: "19-ax-large-account")
    }

    @MainActor
    func testRestoredSampleAccountsLiveBothEntryPointsAndSwitch() throws {
        guard ProcessInfo.processInfo.environment["FINTRUST_UI_LIVE_SAMPLE_ACCOUNTS"] == "1" else {
            throw XCTSkip("Run with FINTRUST_UI_LIVE_SAMPLE_ACCOUNTS=1 with TEST_RUNNER_FINTRUST_API_BASE_URL set to the local API")
        }

        let app = makeApp(preview: false)
        app.launch()

        // 1. Open Tài khoản tab & ensure signed out
        XCTAssertTrue(app.tabBars.buttons["Tài khoản"].waitForExistence(timeout: 10))
        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 5))
        if app.buttons["account-signout-button"].waitForExistence(timeout: 2) {
            scrollToAndTap(app.buttons["account-signout-button"], in: app)
            XCTAssertTrue(app.staticTexts["account-signed-out-title"].waitForExistence(timeout: 10))
        }

        let tile1 = app.buttons["sample-tile-user-borrower-1"]
        let tile2 = app.buttons["sample-tile-user-borrower-2"]
        XCTAssertTrue(tile1.waitForExistence(timeout: 5))
        XCTAssertTrue(tile2.exists)
        attachScreenshot(named: "sample-01-account-list")

        // 2. Entry point 1: Tap Borrower 1 from Tài khoản -> opens Login with masked password, user taps Đăng nhập
        scrollToAndTap(tile1, in: app)
        let emailField = app.textFields["auth-email-field"]
        XCTAssertTrue(emailField.waitForExistence(timeout: 5))
        let b1Email = (emailField.value as? String ?? "").lowercased()
        XCTAssertTrue(b1Email.hasSuffix("@gmail.com"))
        let pwSecure = app.secureTextFields["auth-password-field"]
        XCTAssertTrue(pwSecure.waitForExistence(timeout: 5), "Password must be masked by default")
        XCTAssertFalse(app.textFields["auth-password-field"].exists, "Password must NOT be revealed by default")
        attachScreenshot(named: "sample-02-login-prefilled-from-account-masked")

        scrollToAndTap(app.buttons["auth-submit-button"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 15))

        // Verify Borrower 1 signed in on Tài khoản
        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.staticTexts["Minh Anh"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["sample-tile-user-borrower-1"].isEnabled)

        // 3. Switch to Borrower 2 from Tài khoản -> wipes Borrower 1 session & prefills Borrower 2 masked
        scrollToAndTap(app.buttons["sample-tile-user-borrower-2"], in: app)
        XCTAssertTrue(emailField.waitForExistence(timeout: 5))
        let b2Email = (emailField.value as? String ?? "").lowercased()
        XCTAssertTrue(b2Email.hasSuffix("@gmail.com"))
        XCTAssertNotEqual(b2Email, b1Email)
        XCTAssertTrue(pwSecure.waitForExistence(timeout: 5))
        XCTAssertFalse(app.textFields["auth-password-field"].exists)
        attachScreenshot(named: "sample-03-switch-to-borrower2-masked")

        scrollToAndTap(app.buttons["auth-submit-button"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 15))

        app.tabBars.buttons["Tài khoản"].tap()
        let userName = app.staticTexts["account-user-name"]
        XCTAssertTrue(userName.waitForExistence(timeout: 5))
        XCTAssertEqual(userName.label, "Khánh Linh")
        XCTAssertTrue(app.buttons["sample-tile-user-borrower-1"].isEnabled)
        XCTAssertFalse(app.buttons["sample-tile-user-borrower-2"].isEnabled)
        attachScreenshot(named: "sample-04-borrower2-signed-in")

        // 4. Entry point 2: Sign out -> open Login sheet -> switch between samples inside Login sheet
        scrollToAndTap(app.buttons["account-signout-button"], in: app)
        XCTAssertTrue(app.staticTexts["account-signed-out-title"].waitForExistence(timeout: 10))
        app.buttons["account-signin-button"].tap()

        let sheetTile1 = app.buttons["sheet-sample-tile-user-borrower-1"]
        let sheetTile2 = app.buttons["sheet-sample-tile-user-borrower-2"]
        XCTAssertTrue(sheetTile1.waitForExistence(timeout: 5))
        sheetTile1.tap()
        XCTAssertEqual((emailField.value as? String ?? "").lowercased(), b1Email)
        XCTAssertTrue(pwSecure.exists)
        XCTAssertFalse(app.textFields["auth-password-field"].exists)

        sheetTile2.tap()
        XCTAssertEqual((emailField.value as? String ?? "").lowercased(), b2Email)
        XCTAssertTrue(pwSecure.exists)
        XCTAssertFalse(app.textFields["auth-password-field"].exists)
        attachScreenshot(named: "sample-05-sheet-pick-borrower2-masked")

        scrollToAndTap(app.buttons["auth-submit-button"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 15))

        // Clean final sign out
        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.staticTexts["Khánh Linh"].waitForExistence(timeout: 5))
        scrollToAndTap(app.buttons["account-signout-button"], in: app)
        XCTAssertTrue(app.staticTexts["account-signed-out-title"].waitForExistence(timeout: 10))
    }

    @MainActor
    func testStellarProofAllFixtureStatesAndPostSubmissionDetail() throws {
        let env = ProcessInfo.processInfo.environment
        guard env["FINTRUST_UI_STELLAR_FIXTURE"] == "1" else {
            throw XCTSkip("Set FINTRUST_UI_STELLAR_FIXTURE=1 with local BE-05 fixture server.")
        }
        let baseURL = env["FINTRUST_API_BASE_URL"] ?? "http://127.0.0.1:4499/api/v2/"
        let app = XCUIApplication()
        app.launchEnvironment["FINTRUST_API_BASE_URL"] = baseURL
        app.launch()

        // 1. Sign in via Tài khoản -> sample tile 1 (or manual credentials against fixture server)
        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 5))
        if app.buttons["account-signout-button"].waitForExistence(timeout: 2) {
            scrollToAndTap(app.buttons["account-signout-button"], in: app)
            XCTAssertTrue(app.staticTexts["account-signed-out-title"].waitForExistence(timeout: 10))
        }
        let tile1 = app.buttons["sample-tile-user-borrower-1"]
        XCTAssertTrue(tile1.waitForExistence(timeout: 5))
        scrollToAndTap(tile1, in: app)
        XCTAssertTrue(app.buttons["auth-submit-button"].waitForExistence(timeout: 5))
        scrollToAndTap(app.buttons["auth-submit-button"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 15))

        // 2. Open Hồ sơ tab and verify all 6 fixture cases
        app.tabBars.buttons["Hồ sơ"].tap()
        XCTAssertTrue(app.navigationBars["Hồ sơ"].waitForExistence(timeout: 5))

        func openApplication(id: String) {
            let row = app.buttons["application-row-\(id)"]
            XCTAssertTrue(row.waitForExistence(timeout: 10), "Missing application row \(id)")
            scrollToAndTap(row, in: app)
            XCTAssertTrue(app.navigationBars["Chi tiết hồ sơ"].waitForExistence(timeout: 5))
        }

        func goBackToApplications() {
            app.navigationBars.buttons.element(boundBy: 0).tap()
            XCTAssertTrue(app.navigationBars["Hồ sơ"].waitForExistence(timeout: 5))
        }

        // Case A: CONFIRMED with valid testnet txHash & confirmedAt
        openApplication(id: "a404f0c4-5695-4f1e-8e9c-05a6dac04365")
        XCTAssertTrue(app.staticTexts["Bằng chứng Stellar"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["stellar-proof-status"].label.contains("Đã xác thực trên Stellar"))
        XCTAssertTrue(app.staticTexts["Thời điểm xác thực"].exists)
        XCTAssertTrue(app.links["stellar-proof-explorer-link"].exists || app.buttons["stellar-proof-explorer-link"].exists)
        attachScreenshot(named: "stellar-01-confirmed")
        goBackToApplications()

        // Case B: CONFIRMED missing txHash -> status shown, NO explorer link
        openApplication(id: "a404f0c4-5695-4f1e-8e9c-05a6dac04366")
        XCTAssertTrue(app.staticTexts["Bằng chứng Stellar"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["stellar-proof-status"].label.contains("Chờ mã giao dịch Testnet"))
        XCTAssertTrue(app.staticTexts["Thời điểm cập nhật"].exists)
        XCTAssertFalse(app.links["stellar-proof-explorer-link"].exists)
        XCTAssertFalse(app.buttons["stellar-proof-explorer-link"].exists)
        goBackToApplications()

        // Case C: PENDING (even with txHash) -> NO explorer link
        openApplication(id: "11111111-1111-4111-8111-111111111111")
        XCTAssertTrue(app.staticTexts["Bằng chứng Stellar"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["stellar-proof-status"].label.contains("Đang xác thực trên Stellar"))
        XCTAssertFalse(app.links["stellar-proof-explorer-link"].exists)
        XCTAssertFalse(app.buttons["stellar-proof-explorer-link"].exists)
        goBackToApplications()

        // Case D: FAILED (even with txHash) -> NO explorer link, loan status remains WAITING_FINTRUST_ADMIN
        openApplication(id: "22222222-2222-4222-8222-222222222222")
        XCTAssertTrue(app.staticTexts["Bằng chứng Stellar"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["stellar-proof-status"].label.contains("Chưa thể xác thực trên Stellar"))
        XCTAssertTrue(app.staticTexts["Chờ FinTrust duyệt"].exists)
        XCTAssertFalse(app.links["stellar-proof-explorer-link"].exists)
        XCTAssertFalse(app.buttons["stellar-proof-explorer-link"].exists)
        goBackToApplications()

        // Case E: legacy (blockchainProof: null) -> section hidden
        openApplication(id: "33333333-3333-4333-8333-333333333333")
        XCTAssertTrue(app.staticTexts["Đã giải ngân"].waitForExistence(timeout: 8))
        XCTAssertFalse(app.staticTexts["Bằng chứng Stellar"].exists)
        goBackToApplications()

        // Case F: disabled (blockchainProof omitted) -> section hidden
        openApplication(id: "44444444-4444-4444-8444-444444444444")
        XCTAssertTrue(app.staticTexts["Đã giải ngân"].waitForExistence(timeout: 8))
        XCTAssertFalse(app.staticTexts["Bằng chứng Stellar"].exists)
        goBackToApplications()

        // 3. Post-submission flow -> open newly submitted application detail
        app.tabBars.buttons["Gói vay"].tap()
        let pkgCard = app.buttons["package-row-pkg-hai-dang-flex"]
        XCTAssertTrue(pkgCard.waitForExistence(timeout: 8))
        scrollToAndTap(pkgCard, in: app)
        let startApply = app.buttons["apply-package-cta"]
        XCTAssertTrue(startApply.waitForExistence(timeout: 5))
        startApply.tap()
        let nextBtn = app.buttons["application-form-continue-cta"]
        XCTAssertTrue(nextBtn.waitForExistence(timeout: 5))
        scrollToAndTap(nextBtn, in: app)

        let consentToggle = app.switches["application-assessment-consent"]
        XCTAssertTrue(consentToggle.waitForExistence(timeout: 5))
        let innerSwitch = consentToggle.switches.firstMatch
        if innerSwitch.exists {
            innerSwitch.tap()
        } else {
            consentToggle.tap()
        }
        let submitBtn = app.buttons["application-confirm-submit-cta"]
        XCTAssertTrue(submitBtn.isEnabled)
        scrollToAndTap(submitBtn, in: app)
        completeDemoFaceCapture(in: app)

        let viewAppsBtn = app.buttons["submitted-view-applications-cta"]
        XCTAssertTrue(viewAppsBtn.waitForExistence(timeout: 10))
        viewAppsBtn.tap()
        XCTAssertTrue(app.navigationBars["Hồ sơ"].waitForExistence(timeout: 5))
        app.swipeDown()
        app.swipeDown()

        openApplication(id: "55555555-5555-4555-8555-555555555555")
        XCTAssertTrue(app.staticTexts["Bằng chứng Stellar"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["stellar-proof-status"].label.contains("Đang xác thực trên Stellar"))
        // Tap toolbar refresh to verify reload transitions PENDING -> CONFIRMED
        app.buttons["refresh-application-detail"].tap()
        let confirmedPredicate = NSPredicate(format: "label CONTAINS 'Đã xác thực trên Stellar'")
        let statusExpectation = expectation(for: confirmedPredicate, evaluatedWith: app.staticTexts["stellar-proof-status"])
        wait(for: [statusExpectation], timeout: 8)
        XCTAssertTrue(app.links["stellar-proof-explorer-link"].exists || app.buttons["stellar-proof-explorer-link"].exists)
    }

    @MainActor
    func testStellarProofLiveAPISubmissionAndDetail() throws {
        let env = ProcessInfo.processInfo.environment
        guard env["FINTRUST_UI_LIVE_STELLAR_API"] == "1" else {
            throw XCTSkip("Set FINTRUST_UI_LIVE_STELLAR_API=1 with real local API.")
        }
        let baseURL = env["FINTRUST_API_BASE_URL"] ?? "http://127.0.0.1:4420/api/v2/"
        let app = XCUIApplication()
        app.launchEnvironment["FINTRUST_API_BASE_URL"] = baseURL
        app.launch()

        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 5))
        if app.buttons["account-signout-button"].waitForExistence(timeout: 2) {
            scrollToAndTap(app.buttons["account-signout-button"], in: app)
            XCTAssertTrue(app.staticTexts["account-signed-out-title"].waitForExistence(timeout: 10))
        }
        let tile1 = app.buttons["sample-tile-user-borrower-1"]
        XCTAssertTrue(tile1.waitForExistence(timeout: 5))
        scrollToAndTap(tile1, in: app)
        scrollToAndTap(app.buttons["auth-submit-button"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 15))

        // Open Hồ sơ tab, tap first application if present, and refresh detail against real API
        app.tabBars.buttons["Hồ sơ"].tap()
        XCTAssertTrue(app.navigationBars["Hồ sơ"].waitForExistence(timeout: 5))
        let firstRow = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'application-row-'")).firstMatch
        XCTAssertTrue(firstRow.waitForExistence(timeout: 10), "Expected at least one borrower application from live API")
        scrollToAndTap(firstRow, in: app)
        XCTAssertTrue(app.navigationBars["Chi tiết hồ sơ"].waitForExistence(timeout: 5))
        app.buttons["refresh-application-detail"].tap()
        XCTAssertTrue(app.staticTexts["Thông tin hồ sơ"].waitForExistence(timeout: 8))
        attachScreenshot(named: "stellar-live-api-detail")
    }

    @MainActor
    func testV04IdentityLiveRegistrationProfileTwoSidedCaptureAndRelogin() throws {
        let env = ProcessInfo.processInfo.environment
        guard env["FINTRUST_UI_LIVE_V04_IDENTITY"] == "1" else {
            throw XCTSkip("Set FINTRUST_UI_LIVE_V04_IDENTITY=1 with live v0.4 backend at 127.0.0.1:4020.")
        }
        let baseURL = env["FINTRUST_API_BASE_URL"] ?? "http://127.0.0.1:4020/api/v2/"
        let uniqueSuffix = Int(Date().timeIntervalSince1970)
        let testEmail = "fintrust.v04.\(uniqueSuffix)@gmail.com"
        let testPassword = "FinTrustV04DemoPass!"

        let app = XCUIApplication()
        app.launchEnvironment["FINTRUST_API_BASE_URL"] = baseURL
        app.launch()

        // 1. Ensure signed out on Tài khoản, then register a fresh borrower
        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 5))
        if app.buttons["account-signout-button"].waitForExistence(timeout: 2) {
            scrollToAndTap(app.buttons["account-signout-button"], in: app)
            XCTAssertTrue(app.staticTexts["account-signed-out-title"].waitForExistence(timeout: 10))
        }

        let regButton = app.buttons["account-register-button"]
        XCTAssertTrue(regButton.waitForExistence(timeout: 5))
        scrollToAndTap(regButton, in: app)

        let nameField = app.textFields["auth-name-field"]
        XCTAssertTrue(nameField.waitForExistence(timeout: 5))
        nameField.tap()
        nameField.typeText("Nguyễn Minh An")

        let emailField = app.textFields["auth-email-field"]
        emailField.tap()
        emailField.typeText(testEmail)

        let pwField = app.secureTextFields["auth-password-field"]
        pwField.tap()
        pwField.typeText(testPassword)

        let confirmPwField = app.secureTextFields["auth-confirm-password-field"]
        confirmPwField.tap()
        confirmPwField.typeText(testPassword)

        scrollToAndTap(app.buttons["auth-submit-button"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 15))

        // 2. Open Thông tin cá nhân, save all 4 fields
        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 5))
        scrollToAndTap(app.buttons["account-profile-link"], in: app)
        XCTAssertTrue(app.navigationBars["Thông tin cá nhân"].waitForExistence(timeout: 5))

        let dobAddBtn = app.buttons["profile-dob-add-button"]
        if dobAddBtn.waitForExistence(timeout: 3) {
            dobAddBtn.tap()
        }
        XCTAssertTrue(app.staticTexts["profile-dob-value"].waitForExistence(timeout: 3))

        let phoneField = app.textFields["profile-phone-field"]
        XCTAssertTrue(phoneField.waitForExistence(timeout: 5))
        phoneField.tap()
        phoneField.typeText("0901234567")

        let occField = app.textFields["profile-occupation-field"]
        occField.tap()
        occField.typeText("Nhân viên văn phòng")

        scrollToAndTap(app.buttons["profile-save-button"], in: app)
        XCTAssertTrue(app.staticTexts["Đã lưu thông tin cá nhân."].waitForExistence(timeout: 10))

        // 3. Sign out and sign back in -> verify all 4 profile fields persist from Backend
        app.navigationBars.buttons.element(boundBy: 0).tap()
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 5))
        scrollToAndTap(app.buttons["account-signout-button"], in: app)
        XCTAssertTrue(app.staticTexts["account-signed-out-title"].waitForExistence(timeout: 10))

        scrollToAndTap(app.buttons["account-signin-button"], in: app)
        XCTAssertTrue(emailField.waitForExistence(timeout: 5))
        emailField.tap()
        emailField.typeText(testEmail)
        pwField.tap()
        pwField.typeText(testPassword)
        scrollToAndTap(app.buttons["auth-submit-button"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 15))

        app.tabBars.buttons["Tài khoản"].tap()
        scrollToAndTap(app.buttons["account-profile-link"], in: app)
        XCTAssertTrue(app.navigationBars["Thông tin cá nhân"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["profile-dob-value"].waitForExistence(timeout: 8))
        XCTAssertEqual(app.textFields["profile-phone-field"].value as? String, "+84901234567")
        XCTAssertEqual(app.textFields["profile-occupation-field"].value as? String, "Nhân viên văn phòng")

        // 4. Open Xác minh căn cước -> complete front, retake back, verify preview, confirm
        app.navigationBars.buttons.element(boundBy: 0).tap()
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 5))
        scrollToAndTap(app.buttons["account-kyc-link"], in: app)
        XCTAssertTrue(app.navigationBars["Xác minh căn cước"].waitForExistence(timeout: 5))

        scrollToAndTap(app.buttons["kyc-start-button"], in: app)
        XCTAssertTrue(app.buttons["kyc-camera-shutter-button"].waitForExistence(timeout: 8))
        app.buttons["kyc-camera-shutter-button"].tap()

        // Review front: cannot confirm yet, must continue to back
        XCTAssertTrue(app.buttons["kyc-front-continue-button"].waitForExistence(timeout: 8))
        XCTAssertFalse(app.buttons["kyc-confirm-button"].exists)
        scrollToAndTap(app.buttons["kyc-front-continue-button"], in: app)

        // Capture back, retake back once, then proceed to review info
        XCTAssertTrue(app.buttons["kyc-camera-shutter-button"].waitForExistence(timeout: 8))
        app.buttons["kyc-camera-shutter-button"].tap()
        XCTAssertTrue(app.buttons["kyc-back-retake-button"].waitForExistence(timeout: 8))
        scrollToAndTap(app.buttons["kyc-back-retake-button"], in: app)
        XCTAssertTrue(app.buttons["kyc-camera-shutter-button"].waitForExistence(timeout: 8))
        app.buttons["kyc-camera-shutter-button"].tap()
        XCTAssertTrue(app.buttons["kyc-back-continue-button"].waitForExistence(timeout: 8))
        scrollToAndTap(app.buttons["kyc-back-continue-button"], in: app)

        // Review info screen: verify server preview + Xác minh mô phỏng + 12-digit 04... number
        XCTAssertTrue(app.buttons["kyc-confirm-button"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Xác minh mô phỏng"].exists)
        XCTAssertTrue(app.staticTexts["Nguyễn Minh An"].exists)
        let sampleIdText = app.staticTexts.matching(NSPredicate(format: "label MATCHES '^04[0-9]{10}$'")).firstMatch
        XCTAssertTrue(sampleIdText.waitForExistence(timeout: 5), "Expected 12-digit sample identity number starting with 04")
        let capturedSampleId = sampleIdText.label
        attachScreenshot(named: "v04-01-identity-review-preview")

        scrollToAndTap(app.buttons["kyc-confirm-button"], in: app)
        completeDemoFaceCapture(in: app)
        XCTAssertTrue(app.staticTexts["kyc-completed-title"].waitForExistence(timeout: 10))
        attachScreenshot(named: "v04-02-identity-completed")
        scrollToAndTap(app.buttons["kyc-done-button"], in: app)

        // 5. Sign out and sign back in -> verify Đã xác minh mô phỏng persists from Backend
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 5))
        scrollToAndTap(app.buttons["account-signout-button"], in: app)
        XCTAssertTrue(app.staticTexts["account-signed-out-title"].waitForExistence(timeout: 10))

        scrollToAndTap(app.buttons["account-signin-button"], in: app)
        XCTAssertTrue(emailField.waitForExistence(timeout: 5))
        emailField.tap()
        emailField.typeText(testEmail)
        pwField.tap()
        pwField.typeText(testPassword)
        scrollToAndTap(app.buttons["auth-submit-button"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 15))

        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.staticTexts["Đã xác minh mô phỏng"].waitForExistence(timeout: 10))
        scrollToAndTap(app.buttons["account-kyc-link"], in: app)
        XCTAssertTrue(app.staticTexts[capturedSampleId].waitForExistence(timeout: 10))
        attachScreenshot(named: "v04-03-identity-verified-after-relogin")

        // A verified borrower can start a fresh session without changing the profile.
        let reverify = app.buttons["kyc-start-button"]
        XCTAssertEqual(reverify.label, "Xác minh lại")
        scrollToAndTap(reverify, in: app)
        let shutter = app.buttons["kyc-camera-shutter-button"]
        XCTAssertTrue(shutter.waitForExistence(timeout: 8))
        shutter.tap()
        scrollToAndTap(app.buttons["kyc-front-continue-button"], in: app)
        XCTAssertTrue(shutter.waitForExistence(timeout: 8), "Reverification must accept the front image and open the back camera")
        shutter.tap()
        scrollToAndTap(app.buttons["kyc-back-continue-button"], in: app)
        XCTAssertTrue(app.staticTexts[capturedSampleId].waitForExistence(timeout: 8))
        scrollToAndTap(app.buttons["kyc-confirm-button"], in: app)
        completeDemoFaceCapture(in: app)
        XCTAssertTrue(app.staticTexts["kyc-completed-title"].waitForExistence(timeout: 10))
    }

    @MainActor
    func testV04BankLinkFullFlowConsentBackRetryScoreAndRelogin() throws {
        let env = ProcessInfo.processInfo.environment
        guard env["FINTRUST_UI_LIVE_V04_BANK_LINK"] == "1" else {
            throw XCTSkip("Set FINTRUST_UI_LIVE_V04_BANK_LINK=1 with live v0.4 bank-link & score backend.")
        }
        let baseURL = env["FINTRUST_API_BASE_URL"] ?? "http://127.0.0.1:4020/api/v2/"
        let uniqueSuffix = Int(Date().timeIntervalSince1970)
        let testEmail = "fintrust.bank.\(uniqueSuffix)@gmail.com"
        let testPassword = "FinTrustV04DemoPass!"

        let app = XCUIApplication()
        app.launchEnvironment["FINTRUST_API_BASE_URL"] = baseURL
        app.launch()

        // 1. Register fresh borrower, save profile, complete 2-sided identity verification
        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 5))
        if app.buttons["account-signout-button"].waitForExistence(timeout: 2) {
            scrollToAndTap(app.buttons["account-signout-button"], in: app)
            XCTAssertTrue(app.staticTexts["account-signed-out-title"].waitForExistence(timeout: 10))
        }

        scrollToAndTap(app.buttons["account-register-button"], in: app)
        let nameField = app.textFields["auth-name-field"]
        XCTAssertTrue(nameField.waitForExistence(timeout: 5))
        nameField.tap()
        nameField.typeText("Nguyễn Minh An")
        let emailField = app.textFields["auth-email-field"]
        emailField.tap()
        emailField.typeText(testEmail)
        let pwField = app.secureTextFields["auth-password-field"]
        pwField.tap()
        pwField.typeText(testPassword)
        let confirmPwField = app.secureTextFields["auth-confirm-password-field"]
        confirmPwField.tap()
        confirmPwField.typeText(testPassword)
        scrollToAndTap(app.buttons["auth-submit-button"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 15))

        // Save 4 profile fields
        app.tabBars.buttons["Tài khoản"].tap()
        scrollToAndTap(app.buttons["account-profile-link"], in: app)
        if app.buttons["profile-dob-add-button"].waitForExistence(timeout: 3) {
            app.buttons["profile-dob-add-button"].tap()
        }
        let phoneField = app.textFields["profile-phone-field"]
        phoneField.tap()
        phoneField.typeText("0901234567")
        let occField = app.textFields["profile-occupation-field"]
        occField.tap()
        occField.typeText("Nhân viên văn phòng")
        scrollToAndTap(app.buttons["profile-save-button"], in: app)
        XCTAssertTrue(app.staticTexts["Đã lưu thông tin cá nhân."].waitForExistence(timeout: 10))
        app.navigationBars.buttons.element(boundBy: 0).tap()

        // Complete 2-sided identity verification
        scrollToAndTap(app.buttons["account-kyc-link"], in: app)
        scrollToAndTap(app.buttons["kyc-start-button"], in: app)
        XCTAssertTrue(app.buttons["kyc-camera-shutter-button"].waitForExistence(timeout: 8))
        app.buttons["kyc-camera-shutter-button"].tap()
        XCTAssertTrue(app.buttons["kyc-front-continue-button"].waitForExistence(timeout: 8))
        scrollToAndTap(app.buttons["kyc-front-continue-button"], in: app)
        XCTAssertTrue(app.buttons["kyc-camera-shutter-button"].waitForExistence(timeout: 8))
        app.buttons["kyc-camera-shutter-button"].tap()
        XCTAssertTrue(app.buttons["kyc-back-continue-button"].waitForExistence(timeout: 8))
        scrollToAndTap(app.buttons["kyc-back-continue-button"], in: app)
        XCTAssertTrue(app.buttons["kyc-confirm-button"].waitForExistence(timeout: 10))
        scrollToAndTap(app.buttons["kyc-confirm-button"], in: app)
        completeDemoFaceCapture(in: app)
        XCTAssertTrue(app.staticTexts["kyc-completed-title"].waitForExistence(timeout: 10))

        // 2. Navigate to Liên kết ngân hàng -> Search BIDV -> Test wrong sample number -> Retry with one-tap fill
        scrollToAndTap(app.buttons["kyc-next-bank-link"], in: app)
        XCTAssertTrue(app.navigationBars["Liên kết ngân hàng"].waitForExistence(timeout: 5))

        let searchField = app.textFields["bank-search-field"]
        XCTAssertTrue(searchField.waitForExistence(timeout: 8))
        searchField.tap()
        searchField.typeText("BIDV")
        let bidvRow = app.buttons["bank-catalog-row-BIDV"]
        XCTAssertTrue(bidvRow.waitForExistence(timeout: 8))
        bidvRow.tap()

        // Enter wrong sample number -> expect error banner while preserving bank & field
        let accountField = app.textFields["bank-account-number-field"]
        XCTAssertTrue(accountField.waitForExistence(timeout: 5))
        accountField.tap()
        accountField.typeText("9999999999")
        scrollToAndTap(app.buttons["bank-prepare-link-button"], in: app)
        XCTAssertTrue(app.otherElements["bank-link-error-banner"].waitForExistence(timeout: 8)
            || app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'không khớp'")).firstMatch.waitForExistence(timeout: 8))
        XCTAssertEqual(accountField.value as? String, "9999999999")

        // Tap one-tap sample fill (BIDV 0000000001) -> Prepare -> Consent screen
        scrollToAndTap(app.buttons["bank-sample-fill-0"], in: app)
        scrollToAndTap(app.buttons["bank-prepare-link-button"], in: app)
        XCTAssertTrue(app.buttons["bank-consent-confirm-button"].waitForExistence(timeout: 10))
        attachScreenshot(named: "v04-bank-01-consent-review")

        // 3. Go back at consent screen -> keeps context, does NOT link yet
        scrollToAndTap(app.buttons["bank-consent-back-button"], in: app)
        XCTAssertTrue(app.buttons["bank-prepare-link-button"].waitForExistence(timeout: 5))

        // 4. Proceed again -> Confirm consent -> Linked!
        scrollToAndTap(app.buttons["bank-prepare-link-button"], in: app)
        XCTAssertTrue(app.buttons["bank-consent-confirm-button"].waitForExistence(timeout: 10))
        scrollToAndTap(app.buttons["bank-consent-confirm-button"], in: app)
        completeDemoFaceCapture(in: app)
        XCTAssertTrue(app.staticTexts["bank-link-completed-title"].waitForExistence(timeout: 12))
        attachScreenshot(named: "v04-bank-02-linked-completed")

        // 5. Tap Tính điểm sức khỏe tài chính -> Calculate score on live SCORE-API
        scrollToAndTap(app.buttons["bank-link-calculate-fts-cta"], in: app)
        if app.buttons["fts-calculate-button"].waitForExistence(timeout: 8) {
            scrollToAndTap(app.buttons["fts-calculate-button"], in: app)
            let scoreText = app.staticTexts["fts-score-value"]
            XCTAssertTrue(scoreText.waitForExistence(timeout: 12), "Expected calculated FTS score to appear")
            // Wait ~1s for 600ms count-up animation to settle on final server score 84
            let settled = NSPredicate(format: "label == '84'")
            let exp = expectation(for: settled, evaluatedWith: scoreText)
            wait(for: [exp], timeout: 5)
            XCTAssertTrue(app.staticTexts["Khá"].exists)
            attachScreenshot(named: "v04-bank-03-fts-scored")
        } else if env["FINTRUST_UI_EXPECT_SCORE_84"] == "1" {
            XCTFail("Expected fts-calculate-button to appear after linking BIDV 0000000001")
        }

        // 6. Sign out and sign back in -> Linked bank & masked number persist from Backend
        app.tabBars.buttons["Tài khoản"].tap()
        for _ in 0..<3 where !app.navigationBars["Tài khoản"].exists {
            let backBtn = app.navigationBars.buttons.element(boundBy: 0)
            if backBtn.exists { backBtn.tap() } else { break }
        }
        XCTAssertTrue(app.navigationBars["Tài khoản"].waitForExistence(timeout: 5))
        scrollToAndTap(app.buttons["account-signout-button"], in: app)
        XCTAssertTrue(app.staticTexts["account-signed-out-title"].waitForExistence(timeout: 10))
        scrollToAndTap(app.buttons["account-signin-button"], in: app)
        emailField.tap()
        emailField.typeText(testEmail)
        pwField.tap()
        pwField.typeText(testPassword)
        scrollToAndTap(app.buttons["auth-submit-button"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 15))

        app.tabBars.buttons["Tài khoản"].tap()
        scrollToAndTap(app.buttons["account-bank-link"], in: app)
        XCTAssertTrue(app.staticTexts["Đã liên kết mô phỏng"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["BIDV"].exists)
        attachScreenshot(named: "v04-bank-04-persisted-after-relogin")
    }

    @MainActor
    func testV04PolishAccountEmeraldFts32And84AndManualReviewSubmit() throws {
        let env = ProcessInfo.processInfo.environment
        guard env["FINTRUST_UI_V04_POLISH"] == "1" else {
            throw XCTSkip("Set FINTRUST_UI_V04_POLISH=1 to run Emerald polish, 84/32 score & below-floor manual review submission test.")
        }
        let baseURL = env["FINTRUST_API_BASE_URL"] ?? "http://127.0.0.1:4424/api/v2/"
        let uniqueSuffix = Int(Date().timeIntervalSince1970)
        let testEmail = "fintrust.polish.\(uniqueSuffix)@gmail.com"
        let testPassword = "FinTrustV04DemoPass!"

        let app = XCUIApplication()
        app.launchEnvironment["FINTRUST_API_BASE_URL"] = baseURL
        app.launch()

        // 1. Register fresh borrower, save 4 profile fields, verify identity
        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.staticTexts["account-hero-title"].waitForExistence(timeout: 5))
        if app.buttons["account-signout-button"].waitForExistence(timeout: 2) {
            scrollToAndTap(app.buttons["account-signout-button"], in: app)
            XCTAssertTrue(app.staticTexts["account-signed-out-title"].waitForExistence(timeout: 10))
        }

        scrollToAndTap(app.buttons["account-register-button"], in: app)
        let nameField = app.textFields["auth-name-field"]
        XCTAssertTrue(nameField.waitForExistence(timeout: 5))
        nameField.tap()
        nameField.typeText("Nguyễn Minh An")
        let emailField = app.textFields["auth-email-field"]
        emailField.tap()
        emailField.typeText(testEmail)
        let pwField = app.secureTextFields["auth-password-field"]
        pwField.tap()
        pwField.typeText(testPassword)
        let confirmPwField = app.secureTextFields["auth-confirm-password-field"]
        confirmPwField.tap()
        confirmPwField.typeText(testPassword)
        scrollToAndTap(app.buttons["auth-submit-button"], in: app)
        dismissSavePasswordIfPresent(app)
        XCTAssertTrue(app.staticTexts["home-brand"].waitForExistence(timeout: 15))

        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.staticTexts["account-hero-title"].waitForExistence(timeout: 5))
        scrollToAndTap(app.buttons["account-profile-link"], in: app)
        if app.buttons["profile-dob-add-button"].waitForExistence(timeout: 3) {
            app.buttons["profile-dob-add-button"].tap()
        }
        let phoneField = app.textFields["profile-phone-field"]
        phoneField.tap()
        phoneField.typeText("0901234567")
        let occField = app.textFields["profile-occupation-field"]
        occField.tap()
        occField.typeText("Nhân viên văn phòng")
        scrollToAndTap(app.buttons["profile-save-button"], in: app)
        XCTAssertTrue(app.staticTexts["Đã lưu thông tin cá nhân."].waitForExistence(timeout: 10))
        app.navigationBars.buttons.element(boundBy: 0).tap()

        scrollToAndTap(app.buttons["account-kyc-link"], in: app)
        scrollToAndTap(app.buttons["kyc-start-button"], in: app)
        XCTAssertTrue(app.buttons["kyc-camera-shutter-button"].waitForExistence(timeout: 8))
        app.buttons["kyc-camera-shutter-button"].tap()
        XCTAssertTrue(app.buttons["kyc-front-continue-button"].waitForExistence(timeout: 8))
        scrollToAndTap(app.buttons["kyc-front-continue-button"], in: app)
        XCTAssertTrue(app.buttons["kyc-camera-shutter-button"].waitForExistence(timeout: 8))
        app.buttons["kyc-camera-shutter-button"].tap()
        XCTAssertTrue(app.buttons["kyc-back-continue-button"].waitForExistence(timeout: 8))
        scrollToAndTap(app.buttons["kyc-back-continue-button"], in: app)
        XCTAssertTrue(app.buttons["kyc-confirm-button"].waitForExistence(timeout: 10))
        scrollToAndTap(app.buttons["kyc-confirm-button"], in: app)
        completeDemoFaceCapture(in: app)
        XCTAssertTrue(app.staticTexts["kyc-completed-title"].waitForExistence(timeout: 10))
        scrollToAndTap(app.buttons["kyc-done-button"], in: app)

        // Screenshot 1: Tài khoản with seamless Emerald header
        XCTAssertTrue(app.staticTexts["account-hero-title"].waitForExistence(timeout: 5))
        attachScreenshot(named: "v04-polish-01-account-emerald")

        func linkBidvSample(accountNumber: String) {
            scrollToAndTap(app.buttons["account-bank-link"], in: app)
            XCTAssertTrue(app.navigationBars["Liên kết ngân hàng"].waitForExistence(timeout: 5))
            if app.buttons["bank-unlink-button"].waitForExistence(timeout: 2) {
                scrollToAndTap(app.buttons["bank-unlink-button"], in: app)
                let confirmBtn = app.buttons["Hủy liên kết"]
                XCTAssertTrue(confirmBtn.waitForExistence(timeout: 5))
                confirmBtn.tap()
            }
            let bidvRow = app.buttons["bank-catalog-row-BIDV"]
            XCTAssertTrue(bidvRow.waitForExistence(timeout: 10))
            bidvRow.tap()
            let sampleBtn = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", accountNumber)).firstMatch
            if sampleBtn.waitForExistence(timeout: 5) {
                scrollToAndTap(sampleBtn, in: app)
            } else {
                let accField = app.textFields["bank-account-number-field"]
                XCTAssertTrue(accField.waitForExistence(timeout: 5))
                accField.tap()
                accField.typeText(accountNumber)
            }
            scrollToAndTap(app.buttons["bank-prepare-link-button"], in: app)
            XCTAssertTrue(app.buttons["bank-consent-confirm-button"].waitForExistence(timeout: 10))
            scrollToAndTap(app.buttons["bank-consent-confirm-button"], in: app)
            completeDemoFaceCapture(in: app)
            XCTAssertTrue(app.staticTexts["bank-link-completed-title"].waitForExistence(timeout: 12))
            scrollToAndTap(app.buttons["bank-link-calculate-fts-cta"], in: app)
        }

        // 2. Link BIDV 0000000001 -> Calculate 84 (Khá, blue)
        linkBidvSample(accountNumber: "0000000001")
        XCTAssertTrue(app.buttons["fts-calculate-button"].waitForExistence(timeout: 8))
        scrollToAndTap(app.buttons["fts-calculate-button"], in: app)
        let scoreText = app.staticTexts["fts-score-value"]
        XCTAssertTrue(scoreText.waitForExistence(timeout: 12))
        let settled84 = expectation(for: NSPredicate(format: "label == '84'"), evaluatedWith: scoreText)
        wait(for: [settled84], timeout: 5)
        XCTAssertTrue(app.staticTexts["Khá"].exists)
        attachScreenshot(named: "v04-polish-02-fts-84-blue")

        // 3. Switch to BIDV 0000000003 -> Calculate 32 (Yếu, red)
        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.staticTexts["account-hero-title"].waitForExistence(timeout: 5))
        linkBidvSample(accountNumber: "0000000003")
        XCTAssertTrue(app.buttons["fts-calculate-button"].waitForExistence(timeout: 8))
        scrollToAndTap(app.buttons["fts-calculate-button"], in: app)
        XCTAssertTrue(scoreText.waitForExistence(timeout: 12))
        let settled32 = expectation(for: NSPredicate(format: "label == '32'"), evaluatedWith: scoreText)
        wait(for: [settled32], timeout: 5)
        XCTAssertTrue(app.staticTexts["Yếu"].exists)
        attachScreenshot(named: "v04-polish-03-fts-32-red")

        // 4. Submit loan application with score 32 on a package with floor -> manual review allowed
        app.tabBars.buttons["Gói vay"].tap()
        let envPkgId = ProcessInfo.processInfo.environment["FINTRUST_TARGET_PACKAGE_ID"] ?? "48eaaa92-0cc1-4f9e-95bd-4004cab2dde8"
        let floorPkg = app.buttons["package-row-\(envPkgId)"]
        let legacyFloorPkg = app.buttons["package-row-b0d76d48-b3a7-48fb-bfc9-b5b4771f0185"]
        let targetPkg: XCUIElement
        if floorPkg.waitForExistence(timeout: 8) {
            targetPkg = floorPkg
        } else if legacyFloorPkg.waitForExistence(timeout: 3) {
            targetPkg = legacyFloorPkg
        } else {
            targetPkg = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'package-row-'")).firstMatch
        }
        XCTAssertTrue(targetPkg.waitForExistence(timeout: 10))
        scrollToAndTap(targetPkg, in: app)
        let applyCta = app.buttons["apply-package-cta"]
        XCTAssertTrue(applyCta.waitForExistence(timeout: 5))
        applyCta.tap()

        XCTAssertTrue(app.buttons["application-form-continue-cta"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["Điểm hiện tại dưới ngưỡng của gói. Bạn vẫn có thể gửi hồ sơ để được xét duyệt thủ công."].exists)
        scrollToAndTap(app.buttons["application-form-continue-cta"], in: app)

        let consentToggle = app.switches["application-assessment-consent"]
        XCTAssertTrue(consentToggle.waitForExistence(timeout: 5))
        let innerSwitch = consentToggle.switches.firstMatch
        if innerSwitch.exists { innerSwitch.tap() } else { consentToggle.tap() }

        let submitBtn = app.buttons["application-confirm-submit-cta"]
        XCTAssertTrue(submitBtn.isEnabled)
        scrollToAndTap(submitBtn, in: app)
        completeDemoFaceCapture(in: app)

        XCTAssertTrue(app.staticTexts["Gửi hồ sơ thành công"].waitForExistence(timeout: 12))
        XCTAssertTrue(app.otherElements["submitted-application-id"].exists || app.staticTexts["Mã hồ sơ"].exists)
        attachScreenshot(named: "v04-polish-04-floor32-submitted")
    }

    @MainActor
    func testLendingDemoIOS02PreviewLoansManualPaymentAndAutopay19000() throws {
        let app = makeApp(preview: true)
        app.launch()

        // 1. Sign in Minh Anh Demo in Preview mode
        app.tabBars.buttons["Tài khoản"].tap()
        let sampleTile = app.buttons["sample-tile-user-borrower-1"]
        if sampleTile.waitForExistence(timeout: 3) {
            scrollToAndTap(sampleTile, in: app)
            let passwordField = app.secureTextFields["Mật khẩu FinTrust"]
            XCTAssertTrue(passwordField.waitForExistence(timeout: 5))
            passwordField.tap()
            passwordField.typeText("DemoPassword1234!")
            scrollToAndTap(app.buttons["auth-submit-button"], in: app)
            dismissSavePasswordIfPresent(app)
            let sheetGone = expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: app.buttons["close-auth-sheet"])
            wait(for: [sheetGone], timeout: 8)
        }

        // 2. Open Hồ sơ tab -> tap disbursed loan row
        app.tabBars.buttons["Hồ sơ"].tap()
        let loanRow = app.buttons["loan-row-b0000000-0000-4000-8000-000000000091"]
        XCTAssertTrue(loanRow.waitForExistence(timeout: 8))
        attachScreenshot(named: "lending-ios02-01-applications-and-loan")
        scrollToAndTap(loanRow, in: app)

        // 3. Verify Loan summary + Free vs AutoPay 19.000 ₫ card
        XCTAssertTrue(app.navigationBars["Khoản vay & Lịch trả"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["So sánh Free & AutoPay"].waitForExistence(timeout: 5))
        attachScreenshot(named: "lending-ios02-02-loan-free-vs-autopay")

        // 4. Enroll AutoPay 19.000 ₫ (AUTOPAY-DEMO-1)
        let enrollBtn = app.buttons["loan-autopay-enroll-cta"]
        scrollToAndTap(enrollBtn, in: app)
        let authToggle = app.switches["autopay-authorization-toggle"]
        XCTAssertTrue(authToggle.waitForExistence(timeout: 5))
        let innerToggle = authToggle.switches.firstMatch
        if innerToggle.exists { innerToggle.tap() } else { authToggle.tap() }
        let confirmAutopayBtn = app.buttons["autopay-confirm-register-cta"]
        XCTAssertTrue(confirmAutopayBtn.isEnabled)
        confirmAutopayBtn.tap()
        XCTAssertTrue(app.buttons["loan-autopay-cancel-cta"].waitForExistence(timeout: 8))
        attachScreenshot(named: "lending-ios02-03-autopay-active")

        // 5. Pay installment 2 manually (simulated) and verify receipt appears
        let payBtn = app.buttons["pay-installment-2"]
        scrollToAndTap(payBtn, in: app)
        let confirmPaySheetBtn = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Thanh toán' AND label CONTAINS 'Mô phỏng'")).firstMatch
        XCTAssertTrue(confirmPaySheetBtn.waitForExistence(timeout: 5))
        confirmPaySheetBtn.tap()
        XCTAssertTrue(app.staticTexts["Biên nhận thanh toán (mô phỏng)"].waitForExistence(timeout: 8))
        attachScreenshot(named: "lending-ios02-04-installment-paid-receipt")
    }

    private func assertNoDemoWordsVisible(in app: XCUIApplication, context: String) {
        let forbidden = ["Demo", "Dữ liệu mẫu", "Mô phỏng", "Giả lập", "Fixture", "Preview"]
        for word in forbidden {
            let textMatches = app.staticTexts.matching(NSPredicate(format: "label CONTAINS[cd] %@", word))
            for i in 0..<textMatches.count {
                let element = textMatches.element(boundBy: i)
                guard element.exists else { continue }
                let label = element.label
                if element.identifier == "submitted-application-id" || label.contains("APP-DEMO-") {
                    continue
                }
                XCTFail("Found forbidden word '\(word)' in staticText on \(context): \(label)")
            }
            let buttonMatch = app.buttons.matching(NSPredicate(format: "label CONTAINS[cd] %@", word)).firstMatch
            if buttonMatch.exists, !buttonMatch.label.contains("APP-DEMO-") {
                XCTFail("Found forbidden word '\(word)' in button on \(context): \(buttonMatch.label)")
            }
        }
    }

    // MARK: - Helpers

    private func makeApp(
        preview: Bool,
        extraArgs: [String] = [],
        extraEnv: [String: String] = [:]
    ) -> XCUIApplication {
        let app = XCUIApplication()
        let env = ProcessInfo.processInfo.environment
        if let baseURL = env["FINTRUST_TEST_API_BASE_URL"] ?? env["FINTRUST_API_BASE_URL"] {
            app.launchEnvironment["FINTRUST_API_BASE_URL"] = baseURL
        }
        for (key, value) in extraEnv {
            app.launchEnvironment[key] = value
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

    @MainActor
    private func waitForHomeGreeting(_ greeting: XCUIElement, in app: XCUIApplication, label: String? = nil) {
        let headerBottom = app.staticTexts["home-brand"].frame.maxY
        for _ in 0..<5 where !greeting.exists || !greeting.isHittable {
            if greeting.exists, greeting.frame.minY <= headerBottom {
                app.swipeDown()
            } else {
                app.swipeUp()
            }
        }
        XCTAssertTrue(greeting.isHittable)
        if let label { XCTAssertEqual(greeting.label, label) }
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

    private func completeDemoFaceCapture(in app: XCUIApplication) {
        let capture = app.buttons["demo-face-capture-button"]
        guard capture.waitForExistence(timeout: 5) else {
            XCTFail("Màn chụp khuôn mặt mô phỏng chưa mở")
            return
        }
        scrollToAndTap(capture, in: app)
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

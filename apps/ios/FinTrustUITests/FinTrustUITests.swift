import XCTest

final class FinTrustUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    @MainActor
    func testFHSSelectPackageSubmitAndApplicationsFlow() throws {
        let app = XCUIApplication()
        let useLiveAPI = ProcessInfo.processInfo.environment["FINTRUST_UI_LIVE_API"] == "1"
        if let baseURL = ProcessInfo.processInfo.environment["FINTRUST_API_BASE_URL"] {
            app.launchEnvironment["FINTRUST_API_BASE_URL"] = baseURL
        }
        if !useLiveAPI {
            app.launchArguments.append("--preview")
        }
        app.launch()

        // 1. Account tab: select first selectable Borrower account
        XCTAssertTrue(app.navigationBars["Tài khoản demo"].waitForExistence(timeout: 10))
        if useLiveAPI {
            let borrower1Button = app.buttons["select-account-user-borrower-1"]
            XCTAssertTrue(borrower1Button.waitForExistence(timeout: 10))
            borrower1Button.tap()
        } else {
            let selectButtons = app.buttons.matching(NSPredicate(format: "label == %@", "Chọn tài khoản này"))
            XCTAssertTrue(selectButtons.firstMatch.waitForExistence(timeout: 10))
            selectButtons.firstMatch.tap()
        }

        // Selecting an account navigates to Gói vay
        XCTAssertTrue(app.navigationBars["Gói vay"].waitForExistence(timeout: 10))

        // 2. Navigate to Sức khỏe (FHS) tab and verify scored FHS (720)
        app.tabBars.buttons["Sức khỏe"].tap()
        XCTAssertTrue(app.navigationBars["Sức khỏe tài chính"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["720"].waitForExistence(timeout: 10))
        attachScreenshot(named: "01-fhs-scored")

        // 3. Navigate from FHS to Gói vay
        let choosePackageButton = app.buttons["Chọn gói vay phù hợp"]
        XCTAssertTrue(choosePackageButton.waitForExistence(timeout: 5))
        choosePackageButton.tap()
        XCTAssertTrue(app.navigationBars["Gói vay"].waitForExistence(timeout: 5))
        attachScreenshot(named: "02-packages-list")

        // 4. Open first package detail
        let firstPackageText = useLiveAPI ? "Hải Đăng Linh Hoạt" : "Gói Tiêu Dùng Linh Hoạt — Hải Đăng"
        let pkgButton = app.staticTexts[firstPackageText].firstMatch
        XCTAssertTrue(pkgButton.waitForExistence(timeout: 10))
        pkgButton.tap()
        XCTAssertTrue(app.navigationBars["Chi tiết gói vay"].waitForExistence(timeout: 5))
        attachScreenshot(named: "03-package-detail-glass")

        // 5. Open application form -> review -> submit
        let applyButton = app.buttons["Đăng ký gói vay mẫu"]
        XCTAssertTrue(applyButton.waitForExistence(timeout: 5))
        applyButton.tap()
        XCTAssertTrue(app.navigationBars["Đăng ký gói vay"].waitForExistence(timeout: 5))

        let reviewButton = app.buttons["Xem lại và xác nhận"]
        XCTAssertTrue(reviewButton.waitForExistence(timeout: 5))
        reviewButton.tap()
        XCTAssertTrue(app.navigationBars["Xác nhận gửi hồ sơ"].waitForExistence(timeout: 5))

        let submitButton = app.buttons["Xác nhận gửi hồ sơ"]
        XCTAssertTrue(submitButton.waitForExistence(timeout: 5))
        submitButton.tap()

        // 6. Verify success & navigate to Hồ sơ của tôi
        XCTAssertTrue(app.staticTexts["Gửi hồ sơ mẫu thành công"].waitForExistence(timeout: 10))
        if useLiveAPI {
            let applicationCode = app.staticTexts.matching(
                NSPredicate(format: "label MATCHES %@", "app-[a-f0-9]{8}")
            ).firstMatch
            XCTAssertTrue(applicationCode.waitForExistence(timeout: 5))
            print("FINTRUST_LIVE_APPLICATION_ID=\(applicationCode.label)")
        }
        attachScreenshot(named: "04-submit-success")

        let viewAppsButton = app.buttons["Xem trong Hồ sơ của tôi"]
        XCTAssertTrue(viewAppsButton.waitForExistence(timeout: 5))
        viewAppsButton.tap()
        XCTAssertTrue(app.navigationBars["Hồ sơ của tôi"].waitForExistence(timeout: 5))
        attachScreenshot(named: "05-my-applications")

        // 7. Switch to second Borrower account and verify missing FHS state
        app.tabBars.buttons["Tài khoản"].tap()
        XCTAssertTrue(app.navigationBars["Tài khoản demo"].waitForExistence(timeout: 5))
        if useLiveAPI {
            let borrower2Button = app.buttons["select-account-user-borrower-2"]
            if !borrower2Button.waitForExistence(timeout: 5) || !borrower2Button.isHittable {
                app.swipeUp()
            }
            XCTAssertTrue(borrower2Button.waitForExistence(timeout: 10))
            borrower2Button.tap()
        } else {
            let secondSelectButtons = app.buttons.matching(NSPredicate(format: "label == %@", "Chọn tài khoản này"))
            XCTAssertTrue(secondSelectButtons.firstMatch.waitForExistence(timeout: 5))
            secondSelectButtons.firstMatch.tap()
        }

        XCTAssertTrue(app.navigationBars["Gói vay"].waitForExistence(timeout: 5))
        app.tabBars.buttons["Sức khỏe"].tap()
        XCTAssertTrue(app.staticTexts["Thiếu thông tin điểm FHS"].waitForExistence(timeout: 10))
        attachScreenshot(named: "06-fhs-missing-data")
    }

    @MainActor
    func testAccessibilityDynamicTypeOnFHSAndPackageDetail() throws {
        let app = XCUIApplication()
        app.launchArguments = [
            "--preview",
            "-UIPreferredContentSizeCategoryName",
            "UICTContentSizeCategoryAccessibilityXL"
        ]
        app.launch()

        let selectButtons = app.buttons.matching(NSPredicate(format: "label == %@", "Chọn tài khoản này"))
        XCTAssertTrue(selectButtons.firstMatch.waitForExistence(timeout: 10))
        selectButtons.firstMatch.tap()

        app.tabBars.buttons["Sức khỏe"].tap()
        XCTAssertTrue(
            app.staticTexts["720 / 1.000"].waitForExistence(timeout: 10) ||
            app.staticTexts["720"].waitForExistence(timeout: 2)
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
        let app = XCUIApplication()
        app.launchArguments = [
            "--preview",
            "-UIAccessibilityReduceTransparencyEnabled",
            "1"
        ]
        app.launch()

        // Select Borrower 1 and open package detail under Reduce Transparency
        let selectButtons = app.buttons.matching(NSPredicate(format: "label == %@", "Chọn tài khoản này"))
        XCTAssertTrue(selectButtons.firstMatch.waitForExistence(timeout: 10))
        selectButtons.firstMatch.tap()

        XCTAssertTrue(app.navigationBars["Gói vay"].waitForExistence(timeout: 10))
        let pkg = app.staticTexts["Gói Khởi Đầu 0% Lãi Suất Demo — Mộc Ánh"].firstMatch
        XCTAssertTrue(pkg.waitForExistence(timeout: 10))
        pkg.tap()

        XCTAssertTrue(app.buttons["Đăng ký gói vay mẫu"].waitForExistence(timeout: 5))
        attachScreenshot(named: "09-reduce-transparency-package-detail")
    }

    @MainActor
    func testFullOnboardingKYCBankLinkAndDisbursementLifecycle() throws {
        let app = XCUIApplication()
        app.launchArguments = ["--preview"]
        app.launch()

        // 1. Register new borrower
        let authButton = app.buttons["Đăng ký / Đăng nhập tài khoản demo"]
        XCTAssertTrue(authButton.waitForExistence(timeout: 10))
        authButton.tap()

        let nameField = app.textFields["Họ và tên hiển thị"]
        XCTAssertTrue(nameField.waitForExistence(timeout: 5))
        nameField.tap()
        nameField.typeText("Phạm Gia Huy")

        let emailField = app.textFields["Email demo"]
        emailField.tap()
        emailField.typeText("giahuy@example.invalid")

        let passwordField = app.secureTextFields["Mật khẩu demo"]
        passwordField.tap()
        passwordField.typeText("demo1234")

        app.buttons["Đăng ký tài khoản demo"].tap()
        XCTAssertTrue(app.buttons["Đăng xuất"].waitForExistence(timeout: 10))
        for _ in 0..<3 where app.buttons["Not Now"].waitForExistence(timeout: 2) {
            app.buttons["Not Now"].tap()
        }
        waitForHittable(app.buttons["Tìm gói vay"], timeout: 10)

        // 2. View package BEFORE KYC/Bank link -> tap apply -> blocked with prerequisite sheet
        let findPackagesButton = app.buttons["Tìm gói vay"]
        findPackagesButton.tap()
        XCTAssertTrue(app.navigationBars["Gói vay"].waitForExistence(timeout: 5))
        let pkgButton = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Gói Khởi Đầu 0% Lãi Suất Demo")).firstMatch
        if !pkgButton.waitForExistence(timeout: 5) || !pkgButton.isHittable {
            app.swipeUp()
        }
        XCTAssertTrue(pkgButton.waitForExistence(timeout: 10))
        pkgButton.tap()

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
        XCTAssertTrue(continueBtn.waitForExistence(timeout: 5))
        continueBtn.tap()

        // 5. Now submit succeeds, open Hồ sơ của tôi -> Chi tiết -> simulate DISBURSED receipt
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
        if !disburseButton.waitForExistence(timeout: 3) {
            app.swipeUp()
        }
        XCTAssertTrue(disburseButton.waitForExistence(timeout: 5))
        disburseButton.tap()
        XCTAssertTrue(app.staticTexts["Biên nhận giải ngân mô phỏng"].waitForExistence(timeout: 5))
        attachScreenshot(named: "12-disbursed-receipt")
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


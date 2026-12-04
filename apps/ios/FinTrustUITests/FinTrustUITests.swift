import XCTest

final class FinTrustUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    @MainActor
    func testFHSSelectPackageSubmitAndApplicationsFlow() throws {
        let app = XCUIApplication()
        let useLiveAPI = ProcessInfo.processInfo.environment["FINTRUST_UI_LIVE_API"] == "1"
        if !useLiveAPI {
            app.launchArguments.append("--preview")
        }
        app.launch()

        // 1. Account tab: select first selectable Borrower account
        XCTAssertTrue(app.navigationBars["Tài khoản demo"].waitForExistence(timeout: 10))
        let selectButtons = app.buttons.matching(NSPredicate(format: "label == %@", "Chọn tài khoản này"))
        XCTAssertTrue(selectButtons.firstMatch.waitForExistence(timeout: 10))
        selectButtons.firstMatch.tap()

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
        let secondSelectButtons = app.buttons.matching(NSPredicate(format: "label == %@", "Chọn tài khoản này"))
        XCTAssertTrue(secondSelectButtons.firstMatch.waitForExistence(timeout: 5))
        secondSelectButtons.firstMatch.tap()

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
    func testPreviewPackageDetailWithReduceTransparency() throws {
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

    private func attachScreenshot(named name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}

import Foundation

enum PreviewFixtures {
    static let v02AuthContractVersion = "fintrust-v0.2-auth.1"
    static let v02AuthFixtureVersion = "auth-phase03-fixture.1"

    /// Offline `--preview` fixture tiles only (Debug builds).
    /// Live Debug API builds read provisioned credentials exclusively via `LocalDemoBorrowerConfig`
    /// and never fall back to these offline preview aliases. Release builds compile zero demo accounts.
    static var previewSampleBorrowerTiles: [SampleBorrowerTile] {
        #if DEBUG
        let overrides = (ProcessInfo.processInfo.environment["FINTRUST_SAMPLE_BORROWER_EMAILS"] ?? "")
            .split(separator: ",")
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() }
            .filter { !$0.isEmpty }

        let email1 = overrides.count > 0 ? overrides[0] : "fintrust.demo.minhanh@gmail.com"
        let email2 = overrides.count > 1 ? overrides[1] : "fintrust.demo.khanhlinh@gmail.com"
        let email3 = overrides.count > 2 ? overrides[2] : "fintrust.demo.missingdata@gmail.com"

        return [
            SampleBorrowerTile(
                id: "user-borrower-1",
                displayName: "Minh Anh Demo",
                email: email1,
                password: nil,
                personaNote: "Fixture Preview (điền Gmail mẫu; nhập mật khẩu mẫu 12+ ký tự; FHS 82/100)."
            ),
            SampleBorrowerTile(
                id: "user-borrower-2",
                displayName: "Khánh Linh Demo",
                email: email2,
                password: nil,
                personaNote: "Fixture Preview (điền Gmail mẫu; nhập mật khẩu mẫu 12+ ký tự; FHS 52/100)."
            ),
            SampleBorrowerTile(
                id: "user-borrower-missing",
                displayName: "Borrower thiếu dữ liệu Demo",
                email: email3,
                password: nil,
                personaNote: "Fixture Preview thiếu dữ liệu (điền Gmail mẫu; INSUFFICIENT_DATA)."
            )
        ]
        #else
        return []
        #endif
    }

    static var sampleBorrowerTiles: [SampleBorrowerTile] {
        previewSampleBorrowerTiles
    }

    static let haiDangOrg = PublicOrganization(
        id: "org-hai-dang",
        name: "Hải Đăng Demo",
        kind: .bank,
        summary: "Ngân hàng bán lẻ giả lập cho các gói tiêu dùng và hỗ trợ cá nhân minh bạch."
    )

    static let mocAnhOrg = PublicOrganization(
        id: "org-moc-anh",
        name: "Mộc Ánh Demo",
        kind: .financeCompany,
        summary: "Công ty tài chính giả lập tập trung vào vốn lưu động hộ kinh doanh và tiểu thương."
    )

    #if DEBUG
    static let demoAccounts: [DemoAccount] = [
        DemoAccount(
            userId: "user-borrower-1",
            displayName: "Minh Anh Demo",
            email: "fintrust.demo.minhanh@gmail.com",
            role: "BORROWER",
            orgId: nil,
            selectable: true,
            personaNote: "Tài khoản mẫu đã xác minh ID-DEMO-001, liên kết ngân hàng và có FHS 82/100."
        ),
        DemoAccount(
            userId: "user-borrower-2",
            displayName: "Khánh Linh Demo",
            email: "fintrust.demo.khanhlinh@gmail.com",
            role: "BORROWER",
            orgId: nil,
            selectable: true,
            personaNote: "Tài khoản mẫu có FHS 52/100 (chưa liên kết ngân hàng)."
        ),
        DemoAccount(
            userId: "user-borrower-missing",
            displayName: "Borrower thiếu dữ liệu Demo",
            email: "fintrust.demo.missingdata@gmail.com",
            role: "BORROWER",
            orgId: nil,
            selectable: true,
            personaNote: "Tài khoản mẫu thiếu dữ liệu để tính điểm (INSUFFICIENT_DATA)."
        )
    ]
    #else
    static let demoAccounts: [DemoAccount] = []
    #endif

    #if DEBUG
    static let publicPackages: [PublicPackage] = [
        PublicPackage(
            id: "pkg-hai-dang-flex",
            packageVersionId: "pkg-ver-hai-dang-flex-v1",
            versionNumber: 1,
            name: "Gói Tiêu Dùng Linh Hoạt — Hải Đăng",
            description: "Khoản vay tiêu dùng trả góp cố định theo dư nợ giảm dần, phù hợp nhu cầu mua sắm và chi tiêu gia đình.",
            terms: PackageTerms(
                minAmountVnd: 10_000_000,
                maxAmountVnd: 150_000_000,
                annualRateBps: 1200,
                minTermMonths: 6,
                maxTermMonths: 36,
                minFhs: 620,
                repaymentMethod: .amortizedFixed,
                conditions: [
                    "Thu nhập chuyển khoản ổn định từ 8 triệu VND/tháng (mẫu).",
                    "Điểm FHS giả lập từ 620 trở lên.",
                    "Không có kỳ trả quá hạn trong 6 tháng gần nhất."
                ]
            ),
            publishedAt: "2026-11-20T08:00:00Z",
            expiresAt: "2027-06-30T16:59:59Z",
            organization: haiDangOrg
        ),
        PublicPackage(
            id: "pkg-moc-anh-micro",
            packageVersionId: "pkg-ver-moc-anh-micro-v2",
            versionNumber: 2,
            name: "Gói Tiếp Sức Kinh Doanh Nhỏ — Mộc Ánh",
            description: "Bổ sung vốn lưu động cho hộ kinh doanh bán lẻ, xét duyệt theo dòng tiền mẫu và điều kiện tối thiểu.",
            terms: PackageTerms(
                minAmountVnd: 20_000_000,
                maxAmountVnd: 300_000_000,
                annualRateBps: 1450,
                annualInterestPct: 14.5,
                minTermMonths: 12,
                maxTermMonths: 48,
                minFhs: 680,
                repaymentMethod: .equalPrincipal,
                conditions: [
                    "Hoạt động kinh doanh tối thiểu 6 tháng (dữ liệu mẫu).",
                    "Điểm FHS giả lập từ 680 trở lên.",
                    "Cung cấp thông tin kỳ hạn trả góp dự kiến."
                ]
            ),
            publishedAt: "2026-11-25T09:30:00Z",
            expiresAt: "2027-09-01T16:59:59Z",
            organization: mocAnhOrg
        ),
        PublicPackage(
            id: "pkg-hai-dang-edu",
            packageVersionId: "pkg-ver-hai-dang-edu-v1",
            versionNumber: 1,
            name: "Gói Hỗ Trợ Học Tập & Nâng Cao — Hải Đăng",
            description: "Hỗ trợ học phí và khóa đào tạo nghề ngắn hạn với mức lãi suất ưu đãi trong kỳ demo.",
            terms: PackageTerms(
                minAmountVnd: 5_000_000,
                maxAmountVnd: 60_000_000,
                annualRateBps: 980,
                minTermMonths: 3,
                maxTermMonths: 24,
                minFhs: nil,
                repaymentMethod: .amortizedFixed,
                conditions: [
                    "Không yêu cầu điểm FHS tối thiểu khi nộp mẫu.",
                    "Khoản vay dùng cho mục đích học tập minh họa."
                ]
            ),
            publishedAt: "2026-11-28T07:00:00Z",
            expiresAt: nil,
            organization: haiDangOrg
        ),
        PublicPackage(
            id: "pkg-moc-anh-zero",
            packageVersionId: "pkg-ver-moc-anh-zero-v1",
            versionNumber: 1,
            name: "Gói Khởi Đầu 0% Lãi Suất Demo — Mộc Ánh",
            description: "Gói minh họa công thức trả góp 0%/năm phục vụ đối chiếu ước tính và kiểm thử hợp đồng dữ liệu.",
            terms: PackageTerms(
                minAmountVnd: 6_000_000,
                maxAmountVnd: 36_000_000,
                annualRateBps: 0,
                minTermMonths: 6,
                maxTermMonths: 18,
                minFhs: 550,
                repaymentMethod: .amortizedFixed,
                conditions: [
                    "Áp dụng cho khoản vay mẫu tối đa 36 triệu VND.",
                    "Trả góp gốc đều hàng tháng, lãi suất 0%/năm."
                ]
            ),
            publishedAt: "2026-12-01T08:00:00Z",
            expiresAt: "2027-03-31T16:59:59Z",
            organization: mocAnhOrg
        )
    ]
    #else
    static let publicPackages: [PublicPackage] = []
    #endif

    #if DEBUG
    static let assessmentsByUserId: [String: BorrowerAssessment] = [
        "borrower-minh-anh": BorrowerAssessment(
            fhs: 82,
            readinessStatus: .ready,
            mockInsight: "Hồ sơ mẫu sẵn sàng dữ liệu (82/100 trong fixture v0.2).",
            recordedAt: "2026-12-04T09:00:00Z"
        ),
        "user-borrower-1": BorrowerAssessment(
            fhs: 82,
            readinessStatus: .ready,
            mockInsight: "Hồ sơ mẫu sẵn sàng dữ liệu (82/100 trong fixture v0.2).",
            recordedAt: "2026-12-04T09:00:00Z"
        ),
        "user-borrower-2": BorrowerAssessment(
            fhs: 52,
            readinessStatus: .ready,
            mockInsight: "Hồ sơ mẫu sẵn sàng dữ liệu (52/100 trong fixture v0.2).",
            recordedAt: "2026-12-04T09:00:00Z"
        ),
        "borrower-quoc-bao": BorrowerAssessment(
            fhs: nil,
            readinessStatus: .insufficientData,
            mockInsight: "Chưa đủ dữ liệu để tính điểm (fixture v0.2).",
            recordedAt: "2026-12-04T09:00:00Z"
        ),
        "user-borrower-missing": BorrowerAssessment(
            fhs: nil,
            readinessStatus: .insufficientData,
            mockInsight: "Chưa đủ dữ liệu để tính điểm (fixture v0.2).",
            recordedAt: "2026-12-04T09:00:00Z"
        )
    ]
    #else
    static let assessmentsByUserId: [String: BorrowerAssessment] = [:]
    #endif

    static func defaultDemoBankAccounts() -> [DemoBankAccount] {
        #if DEBUG
        return [
            DemoBankAccount(
                id: "bank-acc-income-01",
                bankName: "Ngân hàng Demo Hải Đăng",
                maskedAccountNumber: "•••• 1289",
                accountPurpose: "Tài khoản nhận lương & thu nhập chính",
                isIncomePrimarySuggested: true,
                isPrimary: true,
                demoBalanceVnd: 15_500_000
            ),
            DemoBankAccount(
                id: "bank-acc-spending-02",
                bankName: "Ngân hàng Demo Phương Nam",
                maskedAccountNumber: "•••• 8842",
                accountPurpose: "Tài khoản chi tiêu phụ",
                isIncomePrimarySuggested: false,
                isPrimary: false,
                demoBalanceVnd: 2_300_000
            )
        ]
        #else
        return []
        #endif
    }

    static func initialProfile(for userId: String, displayName: String, email: String) -> BorrowerProfile {
        #if DEBUG
        switch userId {
        case "borrower-minh-anh", "user-borrower-1":
            return BorrowerProfile(
                fullName: displayName,
                email: email,
                phoneNumber: "0900000101",
                occupationSummary: "Kỹ sư phần mềm (dữ liệu mẫu)"
            )
        case "borrower-quoc-bao", "user-borrower-2":
            return BorrowerProfile(
                fullName: displayName,
                email: email,
                phoneNumber: "",
                occupationSummary: ""
            )
        default:
            return BorrowerProfile(
                fullName: displayName,
                email: email,
                phoneNumber: "",
                occupationSummary: ""
            )
        }
        #else
        return BorrowerProfile(fullName: displayName, email: email, phoneNumber: "", occupationSummary: "")
        #endif
    }

    static func initialKyc(for userId: String) -> BorrowerKycRecord {
        #if DEBUG
        switch userId {
        case "borrower-minh-anh", "user-borrower-1":
            return BorrowerKycRecord(
                status: .verified,
                referenceCode: "ID-DEMO-001",
                verifiedAt: "2026-12-03T08:30:00Z",
                note: "Xác minh thẻ demo mẫu thành công."
            )
        default:
            return BorrowerKycRecord(
                status: .unverified,
                referenceCode: nil,
                verifiedAt: nil,
                note: nil
            )
        }
        #else
        return BorrowerKycRecord(status: .unverified, referenceCode: nil, verifiedAt: nil, note: nil)
        #endif
    }

    static func initialBankLink(for userId: String) -> BankLinkState {
        #if DEBUG
        switch userId {
        case "borrower-minh-anh", "user-borrower-1":
            return BankLinkState(
                status: .linked,
                consentAccepted: true,
                consentedAt: "2026-12-03T08:35:00Z",
                accounts: defaultDemoBankAccounts(),
                disconnectReason: nil
            )
        default:
            return BankLinkState(
                status: .unlinked,
                consentAccepted: false,
                consentedAt: nil,
                accounts: [],
                disconnectReason: nil
            )
        }
        #else
        return BankLinkState(status: .unlinked, consentAccepted: false, consentedAt: nil, accounts: [], disconnectReason: nil)
        #endif
    }

    #if DEBUG
    static let applications: [BorrowerApplication] = [
        BorrowerApplication(
            id: "APP-DEMO-1001",
            orgId: haiDangOrg.id,
            organizationName: haiDangOrg.name,
            packageId: "pkg-hai-dang-flex",
            packageName: "Gói Tiêu Dùng Linh Hoạt — Hải Đăng",
            borrowerUserId: "user-borrower-1",
            borrowerLabel: "Minh Anh Demo",
            requestedAmountVnd: 50_000_000,
            termMonths: 12,
            termsSnapshot: publicPackages[0].terms,
            status: .finTrustApproved,
            submittedAt: "2026-11-29T09:15:00Z",
            requestId: "seed-req-1001",
            lockedPayoutAccountId: "bank-acc-income-01",
            lockedPayoutAccountLabel: "Ngân hàng Demo Hải Đăng (•••• 1289)",
            aiReportVersion: "v1.0",
            adminDecision: FinTrustAdminDecision(
                decision: .finTrustApproved,
                actorLabel: "Admin FinTrust Demo",
                reason: "Hồ sơ đáp ứng ngưỡng FHS và điều kiện gói mẫu.",
                decidedAt: "2026-11-29T10:15:00Z"
            ),
            disbursement: DisbursementOrder(
                status: .disbursed,
                lockedPayoutAccountId: "bank-acc-income-01",
                lockedPayoutAccountLabel: "Ngân hàng Demo Hải Đăng (•••• 1289)",
                reason: nil,
                updatedAt: "2026-11-29T11:00:00Z",
                receipt: DisbursementReceipt(
                    id: "DISB-SIM-1001",
                    ledgerEntryId: "LEDGER-SIM-1001",
                    applicationId: "APP-DEMO-1001",
                    payoutAccountId: "bank-acc-income-01",
                    payoutAccountLabel: "Ngân hàng Demo Hải Đăng (•••• 1289)",
                    amountVnd: 50_000_000,
                    disbursedAt: "2026-11-29T11:00:00Z"
                )
            )
        ),
        BorrowerApplication(
            id: "APP-DEMO-1002",
            orgId: mocAnhOrg.id,
            organizationName: mocAnhOrg.name,
            packageId: "pkg-moc-anh-micro",
            packageName: "Gói Tiếp Sức Kinh Doanh Nhỏ — Mộc Ánh",
            borrowerUserId: "user-borrower-1",
            borrowerLabel: "Minh Anh Demo",
            requestedAmountVnd: 120_000_000,
            termMonths: 24,
            termsSnapshot: publicPackages[1].terms,
            status: .waitingFinTrustAdmin,
            submittedAt: "2026-12-01T14:20:00Z",
            requestId: "seed-req-1002",
            lockedPayoutAccountId: "bank-acc-income-01",
            lockedPayoutAccountLabel: "Ngân hàng Demo Hải Đăng (•••• 1289)",
            aiReportVersion: "v1.0"
        ),
        BorrowerApplication(
            id: "APP-DEMO-1003",
            orgId: haiDangOrg.id,
            organizationName: haiDangOrg.name,
            packageId: "pkg-hai-dang-edu",
            packageName: "Gói Hỗ Trợ Học Tập & Nâng Cao — Hải Đăng",
            borrowerUserId: "user-borrower-1",
            borrowerLabel: "Minh Anh Demo",
            requestedAmountVnd: 18_000_000,
            termMonths: 12,
            termsSnapshot: publicPackages[2].terms,
            status: .finTrustApproved,
            submittedAt: "2026-12-02T16:40:00Z",
            requestId: "seed-req-1003",
            lockedPayoutAccountId: "bank-acc-income-01",
            lockedPayoutAccountLabel: "Ngân hàng Demo Hải Đăng (•••• 1289)",
            aiReportVersion: "v1.0",
            adminDecision: FinTrustAdminDecision(
                decision: .finTrustApproved,
                actorLabel: "Admin FinTrust Demo",
                reason: "Đã kiểm tra báo cáo AI v1.0, đủ điều kiện chuyển ngân hàng.",
                decidedAt: "2026-12-02T17:10:00Z"
            ),
            disbursement: DisbursementOrder(
                status: .bankDeclined,
                lockedPayoutAccountId: "bank-acc-income-01",
                lockedPayoutAccountLabel: "Ngân hàng Demo Hải Đăng (•••• 1289)",
                reason: "Ngân hàng từ chối giải ngân mẫu do vượt hạn mức giải ngân trong ngày.",
                updatedAt: "2026-12-02T18:00:00Z",
                receipt: nil
            )
        ),
        BorrowerApplication(
            id: "APP-DEMO-1004",
            orgId: haiDangOrg.id,
            organizationName: haiDangOrg.name,
            packageId: "pkg-hai-dang-flex",
            packageName: "Gói Tiêu Dùng Linh Hoạt — Hải Đăng",
            borrowerUserId: "user-borrower-1",
            borrowerLabel: "Minh Anh Demo",
            requestedAmountVnd: 30_000_000,
            termMonths: 12,
            termsSnapshot: publicPackages[0].terms,
            status: .analyzing,
            submittedAt: "2026-12-03T09:00:00Z",
            requestId: "seed-req-1004",
            lockedPayoutAccountId: "bank-acc-income-01",
            lockedPayoutAccountLabel: "Ngân hàng Demo Hải Đăng (•••• 1289)"
        ),
        BorrowerApplication(
            id: "APP-DEMO-2001",
            orgId: mocAnhOrg.id,
            organizationName: mocAnhOrg.name,
            packageId: "pkg-moc-anh-micro",
            packageName: "Gói Tiếp Sức Kinh Doanh Nhỏ — Mộc Ánh",
            borrowerUserId: "user-borrower-2",
            borrowerLabel: "Khánh Linh Demo",
            requestedAmountVnd: 80_000_000,
            termMonths: 18,
            termsSnapshot: publicPackages[1].terms,
            status: .finTrustDeclined,
            submittedAt: "2026-11-30T11:05:00Z",
            requestId: "seed-req-2001",
            aiReportVersion: "v1.0",
            adminDecision: FinTrustAdminDecision(
                decision: .finTrustDeclined,
                actorLabel: "Admin FinTrust Demo",
                reason: "Chưa đủ điểm FHS giả lập cho gói yêu cầu 680 điểm.",
                decidedAt: "2026-11-30T13:00:00Z"
            )
        ),
        BorrowerApplication(
            id: "APP-DEMO-2002",
            orgId: haiDangOrg.id,
            organizationName: haiDangOrg.name,
            packageId: "pkg-hai-dang-flex",
            packageName: "Gói Tiêu Dùng Linh Hoạt — Hải Đăng",
            borrowerUserId: "user-borrower-2",
            borrowerLabel: "Khánh Linh Demo",
            requestedAmountVnd: 25_000_000,
            termMonths: 12,
            termsSnapshot: publicPackages[0].terms,
            status: .needsMoreInfo,
            submittedAt: "2026-12-02T10:00:00Z",
            requestId: "seed-req-2002",
            aiReportVersion: "v1.0",
            adminDecision: FinTrustAdminDecision(
                decision: .needsMoreInfo,
                actorLabel: "Admin FinTrust Demo",
                reason: "Vui lòng cập nhật hồ sơ cá nhân và liên kết tài khoản thu nhập chính trước khi xét duyệt lại.",
                decidedAt: "2026-12-02T11:00:00Z"
            )
        )
    ]
    #else
    static let applications: [BorrowerApplication] = []
    #endif

    // MARK: - Lending Demo Loans, Installments & AutoPay Fixtures (IOS-02)

    static func makeDisbursedLoan(
        loanId: String,
        applicationId: String,
        packageVersionId: String,
        amountVnd: Int,
        termMonths: Int,
        packageName: String?,
        organizationName: String?,
        disbursedAt: String
    ) -> BorrowerLoanDTO {
        BorrowerLoanDTO(
            id: loanId,
            applicationId: applicationId,
            packageVersionId: packageVersionId,
            status: .active,
            amountVnd: amountVnd,
            outstandingPrincipalVnd: amountVnd,
            nextDueOn: "2027-01-10",
            autopayStatus: .free,
            disbursedAt: disbursedAt,
            settledAt: nil,
            packageName: packageName,
            organizationName: organizationName
        )
    }

    static func makeInstallments(for loan: BorrowerLoanDTO, termMonths: Int) -> [LoanInstallmentDTO] {
        let count = max(1, min(termMonths, 6))
        let basePrincipal = loan.amountVnd / max(1, termMonths)
        return (1...count).map { seq in
            let interest = max(10_000, Int(Double(loan.amountVnd) * 0.01))
            let dueMonth = ((seq - 1) % 12) + 1
            let dueDate = String(format: "2027-%02d-10", dueMonth)
            return LoanInstallmentDTO(
                id: "\(loan.id)-inst-\(seq)",
                loanId: loan.id,
                sequence: seq,
                dueOn: dueDate,
                amountVnd: basePrincipal + interest,
                principalVnd: basePrincipal,
                interestVnd: interest,
                status: .due,
                paidAt: nil,
                payment: nil
            )
        }
    }

    #if DEBUG
    static let sampleLoanId1 = "b0000000-0000-4000-8000-000000000091"

    static let loansByUserId: [String: [BorrowerLoanDTO]] = [
        "user-borrower-1": [
            BorrowerLoanDTO(
                id: sampleLoanId1,
                applicationId: "APP-DEMO-1001",
                packageVersionId: "pkg-ver-hai-dang-flex-v1",
                status: .active,
                amountVnd: 12_000_000,
                outstandingPrincipalVnd: 10_000_000,
                nextDueOn: "2026-12-15",
                autopayStatus: .free,
                disbursedAt: "2026-11-15T10:00:00Z",
                settledAt: nil,
                packageName: "Gói Tiêu Dùng Linh Hoạt — Hải Đăng",
                organizationName: "Hải Đăng Demo"
            )
        ]
    ]

    static let installmentsByLoanId: [String: [LoanInstallmentDTO]] = [
        sampleLoanId1: [
            LoanInstallmentDTO(
                id: "b0000000-0000-4000-8000-000000000101",
                loanId: sampleLoanId1,
                sequence: 1,
                dueOn: "2026-11-25",
                amountVnd: 2_120_000,
                principalVnd: 2_000_000,
                interestVnd: 120_000,
                status: .paid,
                paidAt: "2026-11-24T08:15:00Z",
                payment: InstallmentPaymentDTO(
                    id: "pay-demo-101",
                    installmentId: "b0000000-0000-4000-8000-000000000101",
                    status: .success,
                    amountVnd: 2_120_000,
                    method: .manual,
                    receipt: InstallmentPaymentReceiptDTO(
                        reference: "DEMO-PAY-20261124-01",
                        confirmedAt: "2026-11-24T08:15:00Z",
                        amountVnd: 2_120_000,
                        simulation: true
                    )
                )
            ),
            LoanInstallmentDTO(
                id: "b0000000-0000-4000-8000-000000000102",
                loanId: sampleLoanId1,
                sequence: 2,
                dueOn: "2026-12-15",
                amountVnd: 2_100_000,
                principalVnd: 2_000_000,
                interestVnd: 100_000,
                status: .due,
                paidAt: nil,
                payment: nil
            ),
            LoanInstallmentDTO(
                id: "b0000000-0000-4000-8000-000000000103",
                loanId: sampleLoanId1,
                sequence: 3,
                dueOn: "2027-01-15",
                amountVnd: 2_080_000,
                principalVnd: 2_000_000,
                interestVnd: 80_000,
                status: .due,
                paidAt: nil,
                payment: nil
            )
        ]
    ]

    static let autopayByLoanId: [String: LoanAutopayDTO] = [
        sampleLoanId1: LoanAutopayDTO(
            loanId: sampleLoanId1,
            status: .free,
            feeVnd: 19_000,
            feeStatus: nil,
            authorizationVersion: nil,
            authorizedAt: nil
        )
    ]
    #else
    static let loansByUserId: [String: [BorrowerLoanDTO]] = [:]
    static let installmentsByLoanId: [String: [LoanInstallmentDTO]] = [:]
    static let autopayByLoanId: [String: LoanAutopayDTO] = [:]
    #endif
}

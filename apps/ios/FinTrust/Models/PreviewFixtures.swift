import Foundation

enum PreviewFixtures {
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

    static let demoAccounts: [DemoAccount] = [
        DemoAccount(
            userId: "borrower-minh-anh",
            displayName: "Nguyễn Minh Anh",
            email: "minhanh.demo@example.invalid",
            role: "BORROWER",
            orgId: nil,
            selectable: true,
            personaNote: "Hồ sơ mẫu có 2 đơn vay ở Hải Đăng & Mộc Ánh (FHS đạt chuẩn)."
        ),
        DemoAccount(
            userId: "borrower-quoc-bao",
            displayName: "Trần Quốc Bảo",
            email: "quocbao.demo@example.invalid",
            role: "BORROWER",
            orgId: nil,
            selectable: true,
            personaNote: "Hồ sơ mẫu có đơn bị từ chối và thiếu một phần dữ liệu FHS."
        ),
        DemoAccount(
            userId: "borrower-revoked-demo",
            displayName: "Lê Thu Hà (Đã khóa mẫu)",
            email: "thuha.locked@example.invalid",
            role: "BORROWER",
            orgId: nil,
            selectable: false,
            personaNote: "Minh họa trạng thái tài khoản không thể chọn trong bản demo."
        )
    ]

    static let publicPackages: [PublicPackage] = [
        PublicPackage(
            id: "pkg-hai-dang-flex",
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
            name: "Gói Tiếp Sức Kinh Doanh Nhỏ — Mộc Ánh",
            description: "Bổ sung vốn lưu động cho hộ kinh doanh bán lẻ, xét duyệt theo dòng tiền mẫu và điều kiện tối thiểu.",
            terms: PackageTerms(
                minAmountVnd: 20_000_000,
                maxAmountVnd: 300_000_000,
                annualRateBps: 1450,
                minTermMonths: 12,
                maxTermMonths: 48,
                minFhs: 680,
                repaymentMethod: .amortizedFixed,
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

    static let assessmentsByUserId: [String: BorrowerAssessment] = [
        "borrower-minh-anh": BorrowerAssessment(
            fhs: 720,
            mockInsight: "Hồ sơ demo có lịch sử thanh toán mô phỏng ổn định.",
            recordedAt: "2026-12-03T09:00:00Z"
        ),
        "borrower-quoc-bao": BorrowerAssessment(
            fhs: nil,
            mockInsight: "Chưa có đánh giá mô phỏng cho tài khoản này.",
            recordedAt: "2026-12-03T09:00:00Z"
        )
    ]

    static let applications: [BorrowerApplication] = [
        BorrowerApplication(
            id: "APP-DEMO-1001",
            orgId: haiDangOrg.id,
            organizationName: haiDangOrg.name,
            packageId: "pkg-hai-dang-flex",
            packageName: "Gói Tiêu Dùng Linh Hoạt — Hải Đăng",
            borrowerUserId: "borrower-minh-anh",
            borrowerLabel: "Nguyễn Minh Anh",
            requestedAmountVnd: 50_000_000,
            termMonths: 12,
            termsSnapshot: publicPackages[0].terms,
            status: .approved,
            submittedAt: "2026-11-29T09:15:00Z",
            requestId: "seed-req-1001"
        ),
        BorrowerApplication(
            id: "APP-DEMO-1002",
            orgId: mocAnhOrg.id,
            organizationName: mocAnhOrg.name,
            packageId: "pkg-moc-anh-micro",
            packageName: "Gói Tiếp Sức Kinh Doanh Nhỏ — Mộc Ánh",
            borrowerUserId: "borrower-minh-anh",
            borrowerLabel: "Nguyễn Minh Anh",
            requestedAmountVnd: 120_000_000,
            termMonths: 24,
            termsSnapshot: publicPackages[1].terms,
            status: .assessing,
            submittedAt: "2026-12-01T14:20:00Z",
            requestId: "seed-req-1002"
        ),
        BorrowerApplication(
            id: "APP-DEMO-1003",
            orgId: haiDangOrg.id,
            organizationName: haiDangOrg.name,
            packageId: "pkg-hai-dang-edu",
            packageName: "Gói Hỗ Trợ Học Tập & Nâng Cao — Hải Đăng",
            borrowerUserId: "borrower-minh-anh",
            borrowerLabel: "Nguyễn Minh Anh",
            requestedAmountVnd: 18_000_000,
            termMonths: 12,
            termsSnapshot: publicPackages[2].terms,
            status: .submitted,
            submittedAt: "2026-12-02T16:40:00Z",
            requestId: "seed-req-1003"
        ),
        BorrowerApplication(
            id: "APP-DEMO-2001",
            orgId: mocAnhOrg.id,
            organizationName: mocAnhOrg.name,
            packageId: "pkg-moc-anh-micro",
            packageName: "Gói Tiếp Sức Kinh Doanh Nhỏ — Mộc Ánh",
            borrowerUserId: "borrower-quoc-bao",
            borrowerLabel: "Trần Quốc Bảo",
            requestedAmountVnd: 80_000_000,
            termMonths: 18,
            termsSnapshot: publicPackages[1].terms,
            status: .rejected,
            submittedAt: "2026-11-30T11:05:00Z",
            requestId: "seed-req-2001"
        ),
        BorrowerApplication(
            id: "APP-DEMO-2002",
            orgId: haiDangOrg.id,
            organizationName: haiDangOrg.name,
            packageId: "pkg-hai-dang-flex",
            packageName: "Gói Tiêu Dùng Linh Hoạt — Hải Đăng",
            borrowerUserId: "borrower-quoc-bao",
            borrowerLabel: "Trần Quốc Bảo",
            requestedAmountVnd: 25_000_000,
            termMonths: 12,
            termsSnapshot: publicPackages[0].terms,
            status: .decisionPending,
            submittedAt: "2026-12-02T10:00:00Z",
            requestId: "seed-req-2002"
        )
    ]
}


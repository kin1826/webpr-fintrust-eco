import SwiftUI

struct PackageDetailView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    let initialPackage: PublicPackage

    @State private var currentPackage: PublicPackage
    @State private var detailLoadError: String? = nil
    @State private var isRefreshingDetail: Bool = false
    @State private var previewAmount: Double
    @State private var previewTerm: Int
    @State private var showApplicationForm: Bool = false
    @State private var showAccountRequiredAlert: Bool = false
    @State private var showPrerequisiteSheet: Bool = false
    @State private var showSelectionConfirmation: Bool = false

    init(package: PublicPackage) {
        self.initialPackage = package
        _currentPackage = State(initialValue: package)
        let defaultAmount = min(
            max(package.terms.minAmountVnd, 20_000_000),
            package.terms.maxAmountVnd
        )
        let defaultTerm = min(
            max(package.terms.minTermMonths, 12),
            package.terms.maxTermMonths
        )
        _previewAmount = State(initialValue: Double(defaultAmount))
        _previewTerm = State(initialValue: defaultTerm)
    }

    private var package: PublicPackage {
        currentPackage
    }

    private var isSelectedPackage: Bool {
        appState.selectedPackage?.id == package.id
            && appState.selectedPackage?.packageVersionId == package.packageVersionId
    }

    private var estimate: Estimate? {
        LoanEstimator.estimate(
            amountVnd: Int(previewAmount),
            termMonths: previewTerm,
            annualInterestPct: package.terms.annualInterestPct,
            repaymentMethod: package.terms.repaymentMethod
        )
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                if isRefreshingDetail {
                    FinTrustLoadingView("Đang đồng bộ phiên bản mới nhất từ Catalog v2...")
                }

                if let detailLoadError {
                    FinTrustErrorView(
                        title: "Không thể đồng bộ chi tiết gói vay",
                        message: detailLoadError,
                        retryTitle: "Thử tải lại"
                    ) {
                        Task { await refreshPackageDetail() }
                    }
                }

                if isSelectedPackage {
                    selectedConfirmationBanner
                }

                headerCard
                termsCard
                estimatorCard
                if !package.terms.conditions.isEmpty {
                    conditionsCard
                }
            }
            .padding(BrandSpacing.md)
            .padding(.bottom, 96)
        }
        .background(BrandColors.groupedBackground)
        .navigationTitle("Chi tiết gói vay")
        .navigationBarTitleDisplayMode(.inline)
        .safeAreaInset(edge: .bottom) {
            floatingActionBar
        }
        .task {
            if !appState.isPreview {
                await refreshPackageDetail()
            }
        }
        .refreshable {
            await refreshPackageDetail()
        }
        .sheet(isPresented: $showApplicationForm) {
            NavigationStack {
                ApplicationFormView(
                    package: package,
                    initialAmountVnd: Int(previewAmount),
                    initialTermMonths: previewTerm
                )
            }
        }
        .alert("Cần đăng nhập tài khoản Borrower", isPresented: $showAccountRequiredAlert) {
            Button("Đi tới đăng nhập") {
                appState.selectedTab = .account
            }
            Button("Để sau", role: .cancel) {}
        } message: {
            Text("Vui lòng đăng nhập bằng Gmail và mật khẩu FinTrust ở tab Tài khoản trước khi gửi hồ sơ vay.")
        }
        .alert("Đã chọn gói vay", isPresented: $showSelectionConfirmation) {
            if appState.currentSession == nil {
                Button("Đi tới tab Tài khoản") {
                    appState.selectedTab = .account
                }
            }
            Button("Đóng", role: .cancel) {}
        } message: {
            Text("Đã lưu lựa chọn \(package.name) (Mã \(package.id) • Phiên bản \(package.packageVersionId)). Bước nộp hồ sơ sẽ mở ở Phase 06.")
        }
        .sheet(isPresented: $showPrerequisiteSheet) {
            NavigationStack {
                SubmissionPrerequisiteSheet(
                    onDoneDismiss: { showPrerequisiteSheet = false }
                )
            }
        }
    }

    private func refreshPackageDetail() async {
        isRefreshingDetail = true
        defer { isRefreshingDetail = false }
        let result = await appState.fetchPublicPackageDetail(id: initialPackage.id)
        switch result {
        case .success(let refreshed):
            currentPackage = refreshed
            detailLoadError = nil
            previewAmount = min(
                max(previewAmount, Double(refreshed.terms.minAmountVnd)),
                Double(refreshed.terms.maxAmountVnd)
            )
            previewTerm = min(
                max(previewTerm, refreshed.terms.minTermMonths),
                refreshed.terms.maxTermMonths
            )
        case .failure(let error):
            detailLoadError = error.message
        }
    }

    private var selectedConfirmationBanner: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                Label("Bạn đã chọn phiên bản gói vay này", systemImage: "checkmark.seal.fill")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.success)
                Text("Mã gói: \(package.id) • Phiên bản: \(package.packageVersionId). Bước nộp hồ sơ sẽ mở ở Phase 06.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
        .accessibilityIdentifier("detail-selected-banner")
    }

    private var headerCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("\(package.organization.name) • \(package.organization.kind.labelVi)")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(BrandColors.green)
                        Text(package.name)
                            .font(.title3.weight(.bold))
                            .foregroundStyle(BrandColors.navy)
                    }
                    Spacer()
                    StatusBadge.availability(isOpen: true)
                }

                if !package.description.isEmpty {
                    Text(package.description)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }

                if !package.organization.summary.isEmpty {
                    Text(package.organization.summary)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .padding(.top, 2)
                }

                Divider()

                VStack(alignment: .leading, spacing: 4) {
                    KeyValueRow("Mã gói vay (ID)", value: package.id)
                        .accessibilityIdentifier("detail-package-id")
                    KeyValueRow("Phiên bản công bố", value: package.packageVersionId)
                        .accessibilityIdentifier("detail-package-version-id")
                    if let versionNumber = package.versionNumber {
                        KeyValueRow("Số phiên bản", value: "v\(versionNumber)")
                    }
                }
            }
        }
    }

    private var termsCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                Text("Thông số gói vay")
                    .font(.headline)
                    .foregroundStyle(BrandColors.navy)

                KeyValueRow("Hạn mức vay", value: "\(FinTrustFormatters.vnd(package.terms.minAmountVnd)) – \(FinTrustFormatters.vnd(package.terms.maxAmountVnd))", emphasize: true)
                Divider()
                KeyValueRow("Lãi suất danh nghĩa", value: FinTrustFormatters.annualRatePercent(package.terms.annualInterestPct), emphasize: true)
                Divider()
                KeyValueRow("Kỳ hạn cho phép", value: "\(package.terms.minTermMonths) – \(package.terms.maxTermMonths) tháng")
                Divider()
                KeyValueRow("Phương thức trả", value: package.terms.repaymentMethod.labelVi)
                Divider()
                KeyValueRow(
                    "Điểm FHS tối thiểu",
                    value: package.terms.minFhs.map { "\($0) điểm (giả lập)" } ?? "Không yêu cầu"
                )
                if package.publishedAt != nil {
                    Divider()
                    KeyValueRow("Ngày công bố", value: FinTrustFormatters.date(package.publishedAt))
                }
                if package.expiresAt != nil {
                    Divider()
                    KeyValueRow("Ngày hết hạn", value: FinTrustFormatters.date(package.expiresAt))
                }
            }
        }
    }

    private var estimatorCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack {
                    Text("Ước tính khoản trả minh họa")
                        .font(.headline)
                        .foregroundStyle(BrandColors.navy)
                    Spacer()
                    Text("Dữ liệu giả lập")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(BrandColors.info)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(Capsule().fill(BrandColors.infoSoft))
                }

                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text("Số tiền dự kiến")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                        Spacer()
                        Text(FinTrustFormatters.vnd(Int(previewAmount)))
                            .font(.subheadline.weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(BrandColors.navy)
                    }

                    if package.terms.maxAmountVnd > package.terms.minAmountVnd {
                        Slider(
                            value: $previewAmount,
                            in: Double(package.terms.minAmountVnd)...Double(package.terms.maxAmountVnd),
                            step: 1_000_000
                        )
                        .tint(BrandColors.green)
                        .accessibilityLabel("Số tiền dự kiến")
                        .accessibilityValue(FinTrustFormatters.vnd(Int(previewAmount)))
                    }
                }

                if package.terms.maxTermMonths > package.terms.minTermMonths {
                    Stepper(value: $previewTerm, in: package.terms.minTermMonths...package.terms.maxTermMonths) {
                        HStack {
                            Text("Kỳ hạn")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                            Spacer()
                            Text("\(previewTerm) tháng")
                                .font(.subheadline.weight(.bold))
                                .monospacedDigit()
                        }
                    }
                } else {
                    KeyValueRow("Kỳ hạn cố định", value: "\(previewTerm) tháng")
                }

                if let estimate {
                    Divider()
                    KeyValueRow(
                        package.terms.repaymentMethod == .equalPrincipal
                            ? "Kỳ đầu (ước tính)"
                            : "Trả hàng tháng (ước tính)",
                        value: FinTrustFormatters.vnd(estimate.monthlyVnd),
                        emphasize: true
                    )
                    KeyValueRow("Tổng tiền lãi (ước tính)", value: FinTrustFormatters.vnd(estimate.totalInterestVnd))
                    KeyValueRow("Tổng phải trả (ước tính)", value: FinTrustFormatters.vnd(estimate.totalPaidVnd))
                }

                Text("Lưu ý: Công cụ tính \(package.terms.repaymentMethod.labelVi.lowercased()) chỉ phục vụ minh họa, không cấu thành cam kết hạn mức hay quyết định cấp vốn.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
    }

    private var conditionsCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                Text("Điều kiện tham khảo")
                    .font(.headline)
                    .foregroundStyle(BrandColors.navy)

                ForEach(package.terms.conditions, id: \.self) { condition in
                    HStack(alignment: .top, spacing: BrandSpacing.xs) {
                        Image(systemName: "checkmark.circle.fill")
                            .font(.subheadline)
                            .foregroundStyle(BrandColors.green)
                            .padding(.top, 2)
                            .accessibilityHidden(true)
                        Text(condition)
                            .font(.subheadline)
                            .foregroundStyle(.primary)
                    }
                }
            }
        }
    }

    private var floatingActionBar: some View {
        FinTrustFloatingBar {
            Group {
                if dynamicTypeSize.isAccessibilitySize {
                    VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                        KeyValueRow(
                            package.terms.repaymentMethod == .equalPrincipal ? "Kỳ đầu ước tính" : "Ước tính/tháng",
                            value: estimate.map { FinTrustFormatters.vnd($0.monthlyVnd) } ?? "—",
                            emphasize: true
                        )
                        primaryActionButtons
                    }
                } else {
                    HStack(spacing: BrandSpacing.sm) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(package.terms.repaymentMethod == .equalPrincipal ? "Kỳ đầu ước tính" : "Ước tính/tháng")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                            Text(estimate.map { FinTrustFormatters.vnd($0.monthlyVnd) } ?? "—")
                                .font(.headline)
                                .monospacedDigit()
                                .foregroundStyle(BrandColors.navy)
                                .lineLimit(1)
                                .minimumScaleFactor(0.85)
                        }

                        primaryActionButtons
                    }
                }
            }
        }
        .padding(.horizontal, BrandSpacing.md)
        .padding(.bottom, BrandSpacing.xs)
    }

    @ViewBuilder
    private var primaryActionButtons: some View {
        if appState.isPreview {
            VStack(spacing: BrandSpacing.xs) {
                FinTrustPrimaryButton("Đăng ký gói vay mẫu", systemImage: "square.and.pencil") {
                    if appState.currentSession == nil {
                        showAccountRequiredAlert = true
                    } else if !appState.isEligibleToSubmit {
                        showPrerequisiteSheet = true
                    } else {
                        showApplicationForm = true
                    }
                }
                FinTrustSecondaryButton(
                    isSelectedPackage ? "Đã chọn gói này" : "Chọn gói vay này",
                    systemImage: isSelectedPackage ? "checkmark.seal.fill" : "hand.tap"
                ) {
                    appState.selectPackage(package)
                    showSelectionConfirmation = true
                }
                .accessibilityIdentifier("select-package-cta")
            }
        } else {
            FinTrustPrimaryButton(
                isSelectedPackage ? "Đã chọn gói này" : "Chọn gói vay này",
                systemImage: isSelectedPackage ? "checkmark.seal.fill" : "hand.tap"
            ) {
                appState.selectPackage(package)
                showSelectionConfirmation = true
            }
            .accessibilityIdentifier("select-package-cta")
        }
    }
}

private struct SubmissionPrerequisiteSheet: View {
    @Environment(AppState.self) private var appState
    let onDoneDismiss: () -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                FinTrustCard {
                    VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                        Label("Cần hoàn tất điều kiện trước khi nộp", systemImage: "lock.shield")
                            .font(.headline)
                            .foregroundStyle(BrandColors.navy)
                        Text("Bạn có thể xem mọi gói vay và ước tính khoản trả trước. Để nộp hồ sơ, tài khoản cần xác minh căn cước giả lập và liên kết một tài khoản ngân hàng demo.")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)

                        ForEach(appState.submissionBlockReasons, id: \.self) { reason in
                            HStack(alignment: .top, spacing: BrandSpacing.xs) {
                                Image(systemName: "exclamationmark.circle.fill")
                                    .foregroundStyle(BrandColors.warning)
                                    .font(.caption)
                                    .padding(.top, 3)
                                    .accessibilityHidden(true)
                                Text(reason)
                                    .font(.subheadline)
                            }
                        }
                    }
                }

                if appState.kycRecord.status != .verified {
                    NavigationLink {
                        KycVerificationView()
                    } label: {
                        FinTrustCard {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Xác minh căn cước giả lập")
                                        .font(.headline)
                                        .foregroundStyle(BrandColors.navy)
                                    Text("Dùng thẻ mẫu ID-DEMO-001")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                StatusBadge.kyc(appState.kycRecord.status)
                                Image(systemName: "chevron.right")
                                    .foregroundStyle(.tertiary)
                                    .accessibilityHidden(true)
                            }
                        }
                    }
                    .buttonStyle(.plain)
                }

                if appState.bankLinkState.status != .linked || appState.bankLinkState.primaryAccount == nil {
                    NavigationLink {
                        BankLinkView()
                    } label: {
                        FinTrustCard {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Liên kết ngân hàng demo")
                                        .font(.headline)
                                        .foregroundStyle(BrandColors.navy)
                                    Text("Đồng ý chia sẻ dữ liệu và chọn tài khoản thu nhập chính")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                StatusBadge.bankLink(appState.bankLinkState.status)
                                Image(systemName: "chevron.right")
                                    .foregroundStyle(.tertiary)
                                    .accessibilityHidden(true)
                            }
                        }
                    }
                    .buttonStyle(.plain)
                }

                if appState.isEligibleToSubmit {
                    FinTrustPrimaryButton("Đã đủ điều kiện — Tiếp tục", systemImage: "checkmark.circle.fill") {
                        onDoneDismiss()
                    }
                }
            }
            .padding(BrandSpacing.md)
        }
        .background(BrandColors.groupedBackground)
        .navigationTitle("Điều kiện nộp hồ sơ")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Đóng") { onDoneDismiss() }
            }
        }
    }
}


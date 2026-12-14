import SwiftUI

struct PackageDetailView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency

    let initialPackage: PublicPackage

    @State private var currentPackage: PublicPackage
    @State private var detailLoadError: String? = nil
    @State private var isRefreshingDetail: Bool = false
    @State private var previewAmount: Double
    @State private var previewTerm: Int
    @State private var showApplicationForm: Bool = false
    @State private var showPrerequisiteSheet: Bool = false
    @State private var heroStatusBarOpacity: Double = 1.0
    @State private var heroVisibleBottomY: CGFloat = 280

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

    private var displayTitle: String {
        FTDisplaySanitizer.cleanPackageName(package.name, organizationName: displayOrg)
    }

    private var displayOrg: String? {
        package.organization.name == package.organization.id
            ? nil
            : FTDisplaySanitizer.cleanOrganization(package.organization.name)
    }

    private var cleanDescription: String {
        FTDisplaySanitizer.clean(package.description)
    }

    private var cleanConditions: [String] {
        package.terms.conditions
            .map { FTDisplaySanitizer.clean($0) }
            .filter { !$0.isEmpty }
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
        GeometryReader { viewport in
            ScrollView {
                VStack(spacing: 0) {
                    emeraldHeroSection
                        .onGeometryChange(for: CGFloat.self) { geometry in
                            geometry.frame(in: .named("package-detail-scroll")).maxY
                        } action: { maxY in
                            heroVisibleBottomY = max(0, maxY)
                            heroStatusBarOpacity = min(max(Double(maxY / 44.0), 0.0), 1.0)
                        }

                    VStack(alignment: .leading, spacing: BrandSpacing.md) {
                        if isRefreshingDetail {
                            FTLoadingCard("Đang cập nhật thông tin gói vay...")
                        }

                        if let detailLoadError {
                            FTErrorCard(
                                title: "Không thể cập nhật chi tiết gói vay",
                                message: FTDisplaySanitizer.clean(detailLoadError),
                                retryTitle: "Thử tải lại"
                            ) {
                                Task { await refreshPackageDetail() }
                            }
                        }

                        estimatorCard

                        if !cleanConditions.isEmpty {
                            conditionsCard
                        }

                        termsCard
                    }
                    .frame(maxWidth: 640)
                    .padding(.horizontal, BrandSpacing.md)
                    .padding(.top, BrandSpacing.md)
                    .padding(.bottom, 108)
                    .frame(maxWidth: .infinity)
                }
            }
            .coordinateSpace(name: "package-detail-scroll")
            .background(alignment: .top) {
                BrandColors.greenDeep
                    .frame(height: max(0, heroVisibleBottomY - 24))
                    .ignoresSafeArea(edges: .top)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
            .refreshable {
                await refreshPackageDetail()
            }
            .overlay(alignment: .top) {
                ZStack {
                    BrandColors.canvas
                    BrandColors.greenDeep.opacity(heroStatusBarOpacity)
                }
                .frame(height: viewport.safeAreaInsets.top)
                .frame(maxHeight: .infinity, alignment: .top)
                .ignoresSafeArea(edges: .top)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            }
        }
        .background(BrandColors.canvas)
        .navigationTitle("Chi tiết gói vay")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .navigationBar)
        .safeAreaInset(edge: .bottom) {
            bottomActionBar
        }
        .task {
            if !appState.isPreview {
                await refreshPackageDetail()
            }
        }
        .sheet(isPresented: $showApplicationForm, onDismiss: {
            if !appState.isPreview { Task { await refreshPackageDetail() } }
        }) {
            NavigationStack {
                ApplicationFormView(
                    package: package,
                    initialAmountVnd: Int(previewAmount),
                    initialTermMonths: previewTerm
                )
            }
        }
        .sheet(isPresented: $showPrerequisiteSheet) {
            NavigationStack {
                SubmissionPrerequisiteSheet(
                    onContinueToApply: {
                        showPrerequisiteSheet = false
                        if appState.isEligibleToSubmit {
                            showApplicationForm = true
                        }
                    },
                    onDismiss: {
                        showPrerequisiteSheet = false
                    }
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

    // MARK: - 1. Emerald Hero Section (Top Package Summary)

    private var emeraldHeroSection: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.sm) {
            ZStack {
                HStack {
                    Button {
                        dismiss()
                    } label: {
                        Image(systemName: "chevron.left")
                            .font(.body.weight(.semibold))
                            .foregroundStyle(.white)
                            .frame(minWidth: 44, minHeight: 44)
                            .background(Color.white.opacity(0.14), in: Circle())
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Quay lại")
                    .accessibilityIdentifier("package-detail-back-button")

                    Spacer()
                }

                Text("Chi tiết gói vay")
                    .font(.headline)
                    .foregroundStyle(.white)
                    .accessibilityAddTraits(.isHeader)
            }
            .frame(minHeight: 44)

            HStack(alignment: .top, spacing: BrandSpacing.xs) {
                VStack(alignment: .leading, spacing: 4) {
                    if let displayOrg {
                        Text("\(displayOrg) · \(package.organization.kind.labelVi)")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(BrandColors.mint)
                    }
                    Text(displayTitle)
                        .font(.title3.weight(.bold))
                        .foregroundStyle(.white)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: BrandSpacing.xs)
                StatusBadge(
                    label: "Đang mở",
                    systemImage: "checkmark.seal.fill",
                    foreground: BrandColors.greenDeep,
                    background: BrandColors.mint
                )
            }

            Text(FinTrustFormatters.annualRatePercent(package.terms.annualInterestPct))
                .font(.title.weight(.bold))
                .monospacedDigit()
                .foregroundStyle(BrandColors.mint)

            if !cleanDescription.isEmpty {
                Text(cleanDescription)
                    .font(.subheadline)
                    .foregroundStyle(Color.white.opacity(0.86))
                    .fixedSize(horizontal: false, vertical: true)
            }

            Rectangle()
                .fill(Color.white.opacity(0.18))
                .frame(height: 1)
                .padding(.vertical, 2)

            let metricsLayout = dynamicTypeSize.isAccessibilitySize
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: BrandSpacing.xs))
                : AnyLayout(HStackLayout(alignment: .top, spacing: BrandSpacing.sm))

            metricsLayout {
                emeraldMetricCell(
                    label: "Hạn mức vay",
                    value: "\(FinTrustFormatters.compactMillionVnd(package.terms.minAmountVnd)) – \(FinTrustFormatters.compactMillionVnd(package.terms.maxAmountVnd))"
                )
                emeraldMetricCell(
                    label: "Kỳ hạn vay",
                    value: "\(package.terms.minTermMonths) – \(package.terms.maxTermMonths) tháng"
                )
            }
        }
        .frame(maxWidth: 640)
        .padding(.horizontal, BrandSpacing.md)
        .padding(.top, BrandSpacing.xs)
        .padding(.bottom, 22)
        .frame(maxWidth: .infinity)
        .background {
            PackageDetailHeroBackground()
                .fill(BrandColors.greenDeep)
        }
    }

    private func emeraldMetricCell(label: String, value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label)
                .font(.caption)
                .foregroundStyle(Color.white.opacity(0.75))
            Text(value)
                .font(.subheadline.weight(.semibold))
                .monospacedDigit()
                .foregroundStyle(.white)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    // MARK: - 2. Eligibility Conditions (Prioritized!)

    private var conditionsCard: some View {
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                FTSectionHeader("Điều kiện vay", subtitle: "Kiểm tra điều kiện áp dụng trước khi nộp hồ sơ.")

                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    ForEach(cleanConditions, id: \.self) { condition in
                        HStack(alignment: .top, spacing: BrandSpacing.xs) {
                            Image(systemName: "checkmark.circle.fill")
                                .font(.subheadline)
                                .foregroundStyle(BrandColors.green)
                                .padding(.top, 2)
                                .accessibilityHidden(true)
                            Text(condition)
                                .font(.subheadline)
                                .foregroundStyle(BrandColors.textPrimary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
            }
        }
    }

    // MARK: - 3. Key Loan Parameters

    private var termsCard: some View {
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                FTSectionHeader("Thông số chính")

                FTKeyValueRow(
                    "Hạn mức",
                    value: "\(FinTrustFormatters.vnd(package.terms.minAmountVnd)) – \(FinTrustFormatters.vnd(package.terms.maxAmountVnd))",
                    emphasize: true
                )
                Divider()
                FTKeyValueRow(
                    "Lãi suất năm",
                    value: FinTrustFormatters.annualRatePercent(package.terms.annualInterestPct),
                    emphasize: true,
                    valueColor: BrandColors.greenDeep
                )
                Divider()
                FTKeyValueRow("Kỳ hạn", value: "\(package.terms.minTermMonths) – \(package.terms.maxTermMonths) tháng")
                Divider()
                FTKeyValueRow("Phương thức trả", value: package.terms.repaymentMethod.labelVi)
                Divider()
                FTKeyValueRow(
                    "Điểm FTS tối thiểu",
                    value: package.terms.minFts.map { "\($0) điểm" } ?? "Không yêu cầu"
                )
                if package.publishedAt != nil {
                    Divider()
                    FTKeyValueRow("Ngày công bố", value: FinTrustFormatters.date(package.publishedAt))
                }
                if package.expiresAt != nil {
                    Divider()
                    FTKeyValueRow("Hiệu lực đến", value: FinTrustFormatters.date(package.expiresAt))
                }
            }
        }
    }

    // MARK: - 4. Loan Estimator

    private var estimatorCard: some View {
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                FTSectionHeader("Ước tính khoản trả", subtitle: "Điều chỉnh số tiền và kỳ hạn để xem mức trả dự kiến.")

                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    HStack {
                        Text("Số tiền dự kiến")
                            .font(.subheadline)
                            .foregroundStyle(BrandColors.textSecondary)
                        Spacer()
                        Text(FinTrustFormatters.vnd(Int(previewAmount)))
                            .font(.subheadline.weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(BrandColors.textPrimary)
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
                                .foregroundStyle(BrandColors.textSecondary)
                            Spacer()
                            Text("\(previewTerm) tháng")
                                .font(.subheadline.weight(.bold))
                                .monospacedDigit()
                                .foregroundStyle(BrandColors.textPrimary)
                        }
                    }
                    .frame(minHeight: 44)
                } else {
                    FTKeyValueRow("Kỳ hạn cố định", value: "\(previewTerm) tháng")
                }

                if let estimate {
                    VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                        FTKeyValueRow(
                            package.terms.repaymentMethod == .equalPrincipal
                                ? "Kỳ đầu ước tính"
                                : "Trả hàng tháng (ước tính)",
                            value: FinTrustFormatters.vnd(estimate.monthlyVnd),
                            emphasize: true,
                            valueColor: BrandColors.greenDeep
                        )
                        Divider()
                        FTKeyValueRow("Tổng lãi dự kiến", value: FinTrustFormatters.vnd(estimate.totalInterestVnd))
                        FTKeyValueRow("Tổng tiền phải trả", value: FinTrustFormatters.vnd(estimate.totalPaidVnd))
                    }
                    .padding(BrandSpacing.sm)
                    .background(
                        RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                            .fill(BrandColors.surfaceMuted)
                    )
                }

                Text("Số liệu ước tính theo công thức \(package.terms.repaymentMethod.labelVi.lowercased()) để tham khảo, không phải cam kết phê duyệt khoản vay.")
                    .font(.caption)
                    .foregroundStyle(BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    // MARK: - Bottom Action Bar

    private var bottomActionBar: some View {
        let layout = dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: BrandSpacing.xs))
            : AnyLayout(HStackLayout(alignment: .center, spacing: BrandSpacing.sm))

        return layout {
            VStack(alignment: .leading, spacing: 2) {
                Text(package.terms.repaymentMethod == .equalPrincipal ? "Kỳ đầu ước tính" : "Ước tính/tháng")
                    .font(.caption)
                    .foregroundStyle(BrandColors.textSecondary)
                Text(estimate.map { FinTrustFormatters.vnd($0.monthlyVnd) } ?? "—")
                    .font(.headline)
                    .monospacedDigit()
                    .foregroundStyle(BrandColors.textPrimary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
            }

            FTPrimaryButton("Nộp hồ sơ vay", systemImage: "square.and.pencil") {
                handleApplyTap()
            }
            .accessibilityIdentifier("apply-package-cta")
        }
        .padding(.horizontal, BrandSpacing.md)
        .padding(.vertical, BrandSpacing.sm)
        .background {
            if reduceTransparency {
                BrandColors.surface
            } else {
                Rectangle().fill(.regularMaterial)
            }
        }
        .overlay(alignment: .top) {
            Divider()
        }
    }

    private func handleApplyTap() {
        if appState.currentSession == nil {
            appState.openAuthModal(defaultToRegister: false, returnToTab: appState.selectedTab)
        } else if !appState.isEligibleToSubmit {
            showPrerequisiteSheet = true
        } else {
            showApplicationForm = true
        }
    }
}

// MARK: - Submission Prerequisites Sheet

private struct SubmissionPrerequisiteSheet: View {
    @Environment(AppState.self) private var appState

    let onContinueToApply: () -> Void
    let onDismiss: () -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                FTCard(accentColor: BrandColors.warning, borderColor: BrandColors.warningBorder) {
                    VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                        Label("Hoàn tất điều kiện để nộp hồ sơ", systemImage: "checkmark.shield")
                            .font(.headline)
                            .foregroundStyle(BrandColors.textPrimary)

                        Text("Để gửi hồ sơ vay, bạn cần xác minh CCCD và liên kết tài khoản ngân hàng nhận giải ngân.")
                            .font(.subheadline)
                            .foregroundStyle(BrandColors.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }

                NavigationLink {
                    KycVerificationView()
                } label: {
                    prerequisiteRow(
                        stepNumber: "1",
                        title: "Xác minh CCCD",
                        subtitle: appState.kycRecord.status == .verified
                            ? "Đã hoàn tất xác minh danh tính"
                            : "Xác minh thông tin căn cước công dân",
                        badge: StatusBadge.kyc(appState.kycRecord.status)
                    )
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("prereq-kyc-link")

                NavigationLink {
                    BankLinkView()
                } label: {
                    prerequisiteRow(
                        stepNumber: "2",
                        title: "Liên kết tài khoản ngân hàng",
                        subtitle: appState.bankLinkState.status == .linked
                            ? (appState.bankLinkState.primaryAccount.map { FTDisplaySanitizer.clean($0.displayLabel) } ?? "Đã liên kết tài khoản")
                            : "Đồng ý chia sẻ dữ liệu và chọn tài khoản nhận giải ngân",
                        badge: StatusBadge.bankLink(appState.bankLinkState.status)
                    )
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("prereq-bank-link")

                if appState.isEligibleToSubmit {
                    FTPrimaryButton("Đã đủ điều kiện — Tiếp tục nộp hồ sơ", systemImage: "arrow.right.circle.fill") {
                        onContinueToApply()
                    }
                    .accessibilityIdentifier("prereq-continue-button")
                }
            }
            .padding(BrandSpacing.md)
        }
        .background(BrandColors.canvas)
        .navigationTitle("Điều kiện nộp hồ sơ")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Đóng") { onDismiss() }
            }
        }
    }

    private func prerequisiteRow(stepNumber: String, title: String, subtitle: String, badge: StatusBadge) -> some View {
        FTCard {
            HStack(alignment: .center, spacing: BrandSpacing.sm) {
                Text(stepNumber)
                    .font(.caption.weight(.bold))
                    .monospacedDigit()
                    .foregroundStyle(BrandColors.greenDeep)
                    .frame(width: 26, height: 26)
                    .background(
                        RoundedRectangle(cornerRadius: BrandRadius.xs, style: .continuous)
                            .fill(BrandColors.mintSoft)
                    )
                    .accessibilityHidden(true)

                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(BrandColors.textPrimary)
                    Text(subtitle)
                        .font(.caption)
                        .foregroundStyle(BrandColors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }

                Spacer(minLength: BrandSpacing.xs)

                badge

                Image(systemName: "chevron.right")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(BrandColors.textMuted)
                    .accessibilityHidden(true)
            }
            .frame(minHeight: 44)
        }
    }
}

private struct PackageDetailHeroBackground: Shape {
    func path(in rect: CGRect) -> Path {
        let shoulder = min(20, rect.height * 0.15)
        let edge = rect.maxY - shoulder

        var path = Path()
        path.move(to: CGPoint(x: rect.minX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX, y: edge))
        path.addQuadCurve(
            to: CGPoint(x: rect.maxX - shoulder, y: rect.maxY),
            control: CGPoint(x: rect.maxX, y: rect.maxY)
        )
        path.addLine(to: CGPoint(x: rect.minX + shoulder, y: rect.maxY))
        path.addQuadCurve(
            to: CGPoint(x: rect.minX, y: edge),
            control: CGPoint(x: rect.minX, y: rect.maxY)
        )
        path.closeSubpath()
        return path
    }
}

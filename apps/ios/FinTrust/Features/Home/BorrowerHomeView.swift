import SwiftUI

struct BorrowerHomeView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    @State private var hasAppeared = false

    private var latestApp: BorrowerApplication? {
        appState.latestBorrowerApplication
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                headerSection
                nextActionCard
                fhsOverviewCard
                latestApplicationCard
            }
            .padding(.horizontal, BrandSpacing.md)
            .padding(.vertical, BrandSpacing.md)
            .opacity(reduceMotion || hasAppeared ? 1 : 0)
            .offset(y: reduceMotion || hasAppeared ? 0 : 8)
        }
        .background(BrandColors.canvas)
        .navigationTitle("Trang chủ")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task {
                        await appState.refreshHomeData()
                    }
                } label: {
                    Label("Làm mới", systemImage: "arrow.clockwise")
                }
                .accessibilityIdentifier("home-refresh-button")
            }
        }
        .onAppear {
            guard !hasAppeared else { return }
            if reduceMotion {
                hasAppeared = true
            } else {
                withAnimation(.easeOut(duration: 0.28)) {
                    hasAppeared = true
                }
            }
        }
        .task(id: appState.currentSession?.userId) {
            await appState.refreshHomeData()
        }
        .refreshable {
            await appState.refreshHomeData()
        }
    }

    // MARK: - 1. Compact Header

    @ViewBuilder
    private var headerSection: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.xs) {
            if let session = appState.currentSession {
                Text("Xin chào, \(session.displayName)")
                    .font(.title2.weight(.bold))
                    .foregroundStyle(BrandColors.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("home-greeting-title")

                Text("Theo dõi bước tiếp theo, điểm sức khỏe tài chính và hồ sơ vay của bạn.")
                    .font(.subheadline)
                    .foregroundStyle(BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                Text("Khám phá gói vay")
                    .font(.title2.weight(.bold))
                    .foregroundStyle(BrandColors.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("home-guest-title")

                Text("So sánh điều kiện công khai từ các tổ chức tài chính hoặc đăng nhập để quản lý hồ sơ.")
                    .font(.subheadline)
                    .foregroundStyle(BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)

                guestHeaderActions
                    .padding(.top, BrandSpacing.xs)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private var guestHeaderActions: some View {
        let layout = dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: BrandSpacing.xs))
            : AnyLayout(HStackLayout(spacing: BrandSpacing.sm))

        layout {
            homeCtaButton("Khám phá gói vay", systemImage: "banknote") {
                appState.selectedTab = .packages
            }
            .accessibilityIdentifier("home-guest-explore-cta")

            homeSecondaryButton("Đăng nhập", systemImage: "person.crop.circle") {
                appState.openAuthModal(defaultToRegister: false, returnToTab: .home)
            }
            .accessibilityIdentifier("home-guest-signin-cta")
        }
    }

    // MARK: - 2. Next Action Card ("Việc cần làm tiếp")

    private var nextActionCard: some View {
        let model = nextActionPresentation(for: appState.homeNextAction)

        return VStack(alignment: .leading, spacing: BrandSpacing.sm) {
            HStack(alignment: .center, spacing: BrandSpacing.xs) {
                Image(systemName: model.symbolName)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(model.accentColor)
                    .accessibilityHidden(true)

                Text("Việc cần làm tiếp")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(model.accentColor)
            }

            Text(model.title)
                .font(.headline)
                .foregroundStyle(BrandColors.textPrimary)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier("home-next-action-title")

            Text(model.message)
                .font(.subheadline)
                .foregroundStyle(BrandColors.textSecondary)
                .fixedSize(horizontal: false, vertical: true)

            homeCtaButton(model.ctaTitle, systemImage: model.ctaSymbol) {
                performNextAction(appState.homeNextAction)
            }
            .padding(.top, BrandSpacing.xxs)
            .accessibilityIdentifier("home-next-action-cta")
            .accessibilityHint(model.accessibilityHint)
        }
        .padding(BrandSpacing.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: BrandRadius.card, style: .continuous)
                .fill(BrandColors.surface)
        )
        .overlay(alignment: .leading) {
            RoundedRectangle(cornerRadius: 2, style: .continuous)
                .fill(model.accentColor)
                .frame(width: 3)
                .padding(.vertical, BrandSpacing.sm)
                .padding(.leading, 1)
                .accessibilityHidden(true)
        }
        .overlay(
            RoundedRectangle(cornerRadius: BrandRadius.card, style: .continuous)
                .stroke(model.borderColor, lineWidth: 1)
        )
    }

    private struct NextActionPresentation {
        let symbolName: String
        let title: String
        let message: String
        let ctaTitle: String
        let ctaSymbol: String
        let accessibilityHint: String
        let accentColor: Color
        let surfaceTint: Color
        let borderColor: Color
    }

    private func nextActionPresentation(for action: HomeNextAction) -> NextActionPresentation {
        switch action {
        case .guestExploreAndSignIn:
            return NextActionPresentation(
                symbolName: "person.badge.key.fill",
                title: "Đăng nhập để kiểm tra hồ sơ vay",
                message: "Đăng nhập tài khoản Người vay để xác minh căn cước, liên kết ngân hàng và nhận điểm sức khỏe tài chính.",
                ctaTitle: "Đăng nhập ngay",
                ctaSymbol: "arrow.right.circle.fill",
                accessibilityHint: "Mở màn hình đăng nhập hoặc đăng ký người vay",
                accentColor: BrandColors.green,
                surfaceTint: BrandColors.mintSoft,
                borderColor: BrandColors.successBorder
            )
        case .acceptLoanTerms(let app):
            return NextActionPresentation(
                symbolName: "signature",
                title: "Điều khoản khoản vay đã sẵn sàng",
                message: "Ngân hàng đã đồng ý hồ sơ \(app.packageName) (\(FinTrustFormatters.vnd(app.requestedAmountVnd))). Mở chi tiết để xem và chấp nhận điều khoản.",
                ctaTitle: "Xem và chấp nhận điều khoản",
                ctaSymbol: "checkmark.seal.fill",
                accessibilityHint: "Mở chi tiết hồ sơ đang chờ chấp nhận điều khoản",
                accentColor: BrandColors.warning,
                surfaceTint: BrandColors.warningSoft.opacity(0.45),
                borderColor: BrandColors.warningBorder
            )
        case .verifyIdentity:
            return NextActionPresentation(
                symbolName: "person.text.rectangle.fill",
                title: "Xác minh căn cước giả lập",
                message: "Hoàn tất xác minh CCCD mẫu để mở bước liên kết ngân hàng và nộp hồ sơ vay.",
                ctaTitle: "Xác minh CCCD",
                ctaSymbol: "checkmark.shield.fill",
                accessibilityHint: "Mở màn hình xác minh căn cước giả lập",
                accentColor: BrandColors.green,
                surfaceTint: BrandColors.mintSoft,
                borderColor: BrandColors.successBorder
            )
        case .linkBankAccount:
            return NextActionPresentation(
                symbolName: "building.columns.fill",
                title: "Liên kết tài khoản ngân hàng",
                message: "Đồng ý sử dụng dữ liệu và liên kết tài khoản nhận giải ngân để hệ thống tính điểm FHS tổng.",
                ctaTitle: "Liên kết ngân hàng",
                ctaSymbol: "link.circle.fill",
                accessibilityHint: "Mở màn hình đồng ý dữ liệu và liên kết ngân hàng",
                accentColor: BrandColors.green,
                surfaceTint: BrandColors.mintSoft,
                borderColor: BrandColors.successBorder
            )
        case .trackApplication(let app):
            return NextActionPresentation(
                symbolName: "doc.text.magnifyingglass",
                title: "Hồ sơ đang được xử lý",
                message: "\(app.packageName) hiện ở trạng thái \(app.status.labelVi). Kiểm tra chi tiết hoặc làm mới để xem cập nhật.",
                ctaTitle: "Theo dõi hồ sơ",
                ctaSymbol: "arrow.right.circle.fill",
                accessibilityHint: "Mở chi tiết hồ sơ đang xử lý",
                accentColor: BrandColors.info,
                surfaceTint: BrandColors.infoSoft.opacity(0.55),
                borderColor: BrandColors.infoBorder
            )
        case .explorePackages:
            return NextActionPresentation(
                symbolName: "sparkles",
                title: "Bạn đã sẵn sàng chọn gói vay",
                message: "Các bước chuẩn bị đã hoàn tất. Xem danh sách gói vay công bố để chọn hạn mức và kỳ hạn phù hợp.",
                ctaTitle: "Khám phá gói vay",
                ctaSymbol: "banknote.fill",
                accessibilityHint: "Chuyển sang tab Gói vay",
                accentColor: BrandColors.green,
                surfaceTint: BrandColors.mintSoft,
                borderColor: BrandColors.successBorder
            )
        }
    }

    private func performNextAction(_ action: HomeNextAction) {
        switch action {
        case .guestExploreAndSignIn:
            appState.openAuthModal(defaultToRegister: false, returnToTab: .home)
        case .acceptLoanTerms(let app), .trackApplication(let app):
            appState.homePath.append(HomeRoute.application(app))
        case .verifyIdentity:
            appState.homePath.append(HomeRoute.kyc)
        case .linkBankAccount:
            appState.homePath.append(HomeRoute.bankLink)
        case .explorePackages:
            appState.selectedTab = .packages
        }
    }

    // MARK: - 3. Overall FHS Score Card (No sub-scores on Home)

    private var fhsOverviewCard: some View {
        flatCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .firstTextBaseline) {
                    Label("Điểm sức khỏe tài chính (FHS)", systemImage: "heart.text.square.fill")
                        .font(.headline)
                        .foregroundStyle(BrandColors.textPrimary)
                    Spacer(minLength: BrandSpacing.xs)
                    Button("Chi tiết") {
                        appState.selectedTab = .fhs
                    }
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.green)
                    .frame(minHeight: 44)
                    .accessibilityIdentifier("home-open-fhs-button")
                    .accessibilityLabel("Mở tab Sức khỏe tài chính")
                }

                if appState.currentSession == nil {
                    Text("Đăng nhập và liên kết ngân hàng để hệ thống tính điểm tổng FHS từ dữ liệu mô phỏng.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                } else if appState.assessmentPhase == .loading {
                    HStack(spacing: BrandSpacing.sm) {
                        ProgressView()
                            .accessibilityHidden(true)
                        Text("Đang tải điểm tổng FHS...")
                            .font(.subheadline)
                            .foregroundStyle(BrandColors.textSecondary)
                    }
                    .padding(.vertical, BrandSpacing.xs)
                    .accessibilityElement(children: .combine)
                } else if let assessment = appState.assessment, let score = assessment.fhs {
                    let maxScale = score > 100 ? 1000 : 100
                    let scaleText = score > 100 ? "1.000" : "100"
                    let ratio = min(max(Double(score) / Double(maxScale), 0), 1)

                    scoreSummaryLayout(score: score, scaleText: scaleText, readiness: assessment.readinessStatus)

                    GeometryReader { geo in
                        ZStack(alignment: .leading) {
                            Capsule()
                                .fill(BrandColors.surfaceMuted)
                                .frame(height: 8)
                            Capsule()
                                .fill(BrandColors.green)
                                .frame(width: max(8, geo.size.width * ratio), height: 8)
                        }
                    }
                    .frame(height: 8)
                    .accessibilityHidden(true)

                    Text(assessment.mockInsight)
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                } else if case .failed(let message) = appState.assessmentPhase {
                    Text(message)
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)

                    Button("Mở màn hình Sức khỏe") {
                        appState.selectedTab = .fhs
                    }
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.green)
                    .frame(minHeight: 44)
                } else {
                    Text("Chưa có điểm FHS")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(BrandColors.textPrimary)
                        .accessibilityIdentifier("home-fhs-unavailable")

                    Text(appState.assessment?.mockInsight ?? "Hoàn tất xác minh căn cước và liên kết tài khoản ngân hàng để nhận điểm tổng FHS.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    @ViewBuilder
    private func scoreSummaryLayout(score: Int, scaleText: String, readiness: ScoreReadinessStatus?) -> some View {
        let layout = dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: BrandSpacing.xs))
            : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: BrandSpacing.sm))

        layout {
            HStack(alignment: .firstTextBaseline, spacing: BrandSpacing.xxs) {
                Text("\(score)")
                    .font(.largeTitle.weight(.bold))
                    .monospacedDigit()
                    .foregroundStyle(BrandColors.green)
                    .accessibilityIdentifier("home-fhs-score-value")
                Text("/ \(scaleText)")
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(BrandColors.textMuted)
            }
            .accessibilityElement(children: .combine)
            .accessibilityLabel("Điểm tổng FHS \(score) trên \(scaleText)")

            if !dynamicTypeSize.isAccessibilitySize {
                Spacer(minLength: BrandSpacing.xs)
            }

            if let readiness {
                StatusBadge(
                    label: readiness == .ready ? "Đã có điểm" : readiness.labelVi,
                    systemImage: readiness == .ready ? "checkmark.circle.fill" : "clock.fill",
                    foreground: readiness == .ready ? BrandColors.success : BrandColors.warning,
                    background: readiness == .ready ? BrandColors.successSoft : BrandColors.warningSoft
                )
            }
        }
    }

    // MARK: - 4. Latest Application Card

    private var latestApplicationCard: some View {
        flatCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .firstTextBaseline) {
                    Label("Hồ sơ gần nhất", systemImage: "doc.text.fill")
                        .font(.headline)
                        .foregroundStyle(BrandColors.textPrimary)
                    Spacer(minLength: BrandSpacing.xs)
                    if appState.currentSession != nil {
                        Button("Xem tất cả") {
                            appState.selectedTab = .applications
                        }
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(BrandColors.green)
                        .frame(minHeight: 44)
                        .accessibilityIdentifier("home-view-all-applications")
                    }
                }

                if let app = latestApp {
                    Button {
                        appState.homePath.append(HomeRoute.application(app))
                    } label: {
                        latestApplicationRow(app)
                    }
                    .buttonStyle(.plain)
                    .frame(minHeight: 44)
                    .accessibilityIdentifier("home-latest-application-card")
                    .accessibilityLabel("Hồ sơ \(app.packageName), số tiền \(FinTrustFormatters.vnd(app.requestedAmountVnd)), trạng thái \(app.status.labelVi)")
                    .accessibilityHint("Chạm để mở chi tiết hồ sơ")

                    if let total = appState.homeTotalDisbursedVnd, total > 0 {
                        Divider()
                        KeyValueRow(
                            "Đã giải ngân mô phỏng",
                            value: FinTrustFormatters.vnd(total),
                            emphasize: true
                        )
                        .accessibilityIdentifier("home-total-disbursed-row")
                    }
                } else if appState.currentSession != nil && appState.applicationsPhase == .loading {
                    HStack(spacing: BrandSpacing.sm) {
                        ProgressView()
                            .accessibilityHidden(true)
                        Text("Đang tải danh sách hồ sơ...")
                            .font(.subheadline)
                            .foregroundStyle(BrandColors.textSecondary)
                    }
                    .padding(.vertical, BrandSpacing.xs)
                } else {
                    Text("Bạn chưa có hồ sơ vay nào.")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(BrandColors.textPrimary)
                        .accessibilityIdentifier("home-no-application-title")

                    Text("Khám phá danh sách gói vay công bố để ước tính khoản trả và nộp hồ sơ khi sẵn sàng.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)

                    homeSecondaryButton("Khám phá gói vay", systemImage: "banknote") {
                        appState.selectedTab = .packages
                    }
                    .padding(.top, BrandSpacing.xxs)
                    .accessibilityIdentifier("home-empty-explore-packages")
                }
            }
        }
    }

    @ViewBuilder
    private func latestApplicationRow(_ app: BorrowerApplication) -> some View {
        HStack(alignment: .center, spacing: BrandSpacing.sm) {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                Text(app.packageName)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)

                let metricsLayout = dynamicTypeSize.isAccessibilitySize
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: BrandSpacing.xxs))
                    : AnyLayout(HStackLayout(spacing: BrandSpacing.xs))

                metricsLayout {
                    Text(FinTrustFormatters.vnd(app.requestedAmountVnd))
                        .font(.headline)
                        .monospacedDigit()
                        .foregroundStyle(BrandColors.green)

                    StatusBadge.application(app.status)
                }

                Text("Gửi lúc \(FinTrustFormatters.dateTime(app.submittedAt))")
                    .font(.caption)
                    .foregroundStyle(BrandColors.textMuted)
            }

            Spacer(minLength: BrandSpacing.xs)

            Image(systemName: "chevron.right")
                .font(.caption.weight(.semibold))
                .foregroundStyle(BrandColors.textMuted)
                .accessibilityHidden(true)
        }
        .padding(BrandSpacing.sm)
        .background(
            RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                .fill(BrandColors.surfaceMuted)
        )
    }

    // MARK: - Flat Card & Design-System Buttons (docs/FINTRUST-UI-UX.md §4)

    private func flatCard<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        content()
            .padding(BrandSpacing.md)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(
                RoundedRectangle(cornerRadius: BrandRadius.card, style: .continuous)
                    .fill(BrandColors.surface)
            )
            .overlay(
                RoundedRectangle(cornerRadius: BrandRadius.card, style: .continuous)
                    .stroke(BrandColors.borderSubtle, lineWidth: 1)
            )
    }

    private func homeCtaButton(_ title: String, systemImage: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: BrandSpacing.xs) {
                Image(systemName: systemImage)
                    .font(.subheadline.weight(.semibold))
                    .accessibilityHidden(true)
                Text(title)
                    .font(.subheadline.weight(.semibold))
                    .multilineTextAlignment(.center)
            }
            .foregroundStyle(Color.white)
            .frame(maxWidth: .infinity, minHeight: 44)
            .padding(.horizontal, BrandSpacing.md)
            .padding(.vertical, BrandSpacing.xs)
            .background(
                RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                    .fill(BrandColors.green)
            )
            .contentShape(RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous))
        }
        .buttonStyle(.plain)
    }

    private func homeSecondaryButton(_ title: String, systemImage: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: BrandSpacing.xs) {
                Image(systemName: systemImage)
                    .font(.subheadline.weight(.semibold))
                    .accessibilityHidden(true)
                Text(title)
                    .font(.subheadline.weight(.semibold))
                    .multilineTextAlignment(.center)
            }
            .foregroundStyle(BrandColors.textPrimary)
            .frame(maxWidth: .infinity, minHeight: 44)
            .padding(.horizontal, BrandSpacing.md)
            .padding(.vertical, BrandSpacing.xs)
            .background(
                RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                    .fill(BrandColors.surface)
            )
            .overlay(
                RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                    .stroke(BrandColors.borderStrong, lineWidth: 1)
            )
            .contentShape(RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous))
        }
        .buttonStyle(.plain)
    }
}

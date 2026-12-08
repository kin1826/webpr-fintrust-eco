import SwiftUI

/// Presentation-only sanitizer for the Home tab: strips internal/demo wording
/// without mutating underlying records, IDs, or non-Home screens.
enum HomeDisplaySanitizer {
    private static let patterns: [String] = [
        #"\(\s*(?i:fixture|preview|demo|giả lập|mô phỏng|dữ liệu mẫu)[^)]*\)"#,
        #"(?i)\bdữ\s+liệu\s+mẫu\b"#,
        #"(?i)\bmô\s+phỏng\b"#,
        #"(?i)\bgiả\s+lập\b"#,
        #"(?i)\bdemo\b"#,
        #"(?i)\bpreview\b"#,
        #"(?i)\bfixture\b"#
    ]

    static func clean(_ raw: String) -> String {
        var result = raw
        for pattern in patterns {
            result = result.replacingOccurrences(
                of: pattern,
                with: "",
                options: .regularExpression
            )
        }
        result = result.replacingOccurrences(of: #"\s{2,}"#, with: " ", options: .regularExpression)
        result = result.replacingOccurrences(of: #"\s+([,.;:!?])"#, with: "$1", options: .regularExpression)
        result = result.replacingOccurrences(of: #"\s*[—–-]\s*$"#, with: "", options: .regularExpression)
        result = result.replacingOccurrences(of: #"^\s*[—–-]\s*"#, with: "", options: .regularExpression)
        return result.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Returns cleaned organization display name, or `nil` if empty or an internal ID.
    static func cleanOrganization(_ raw: String?) -> String? {
        guard let raw else { return nil }
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        // Hide raw IDs / UUIDs / technical slugs from the Home surface
        if trimmed.range(of: #"(?i)^org[-_]"#, options: .regularExpression) != nil
            || UUID(uuidString: trimmed) != nil {
            return nil
        }
        let cleaned = clean(trimmed)
        return cleaned.isEmpty ? nil : cleaned
    }
}

private struct HomeScrollReveal: ViewModifier {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOverEnabled
    let viewportHeight: CGFloat
    let hasRevealed: Bool
    let reveal: () -> Void

    func body(content: Content) -> some View {
        let isStatic = reduceMotion || voiceOverEnabled
        let visible = isStatic || hasRevealed

        let styled = content
            .opacity(visible ? 1 : 0)
            .offset(y: visible ? 0 : 16)
            .animation(isStatic ? nil : .easeOut(duration: 0.32), value: hasRevealed)

        if #available(iOS 18, *) {
            styled.onScrollVisibilityChange(threshold: 0.08) { revealIfVisible($0) }
        } else {
            styled.onGeometryChange(for: Bool.self) { geometry in
                let frame = geometry.frame(in: .named("home-scroll"))
                return frame.minY < viewportHeight - 12 && frame.maxY > 0
            } action: { inViewport in
                revealIfVisible(inViewport)
            }
        }
    }

    private func revealIfVisible(_ inViewport: Bool) {
        guard inViewport, !hasRevealed else { return }
        reveal()
    }
}

struct BorrowerHomeView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    @Binding var heroUnderStatusBar: Bool
    @State private var heroStatusBarOpacity: Double = 1.0
    @State private var heroVisibleBottomY: CGFloat = 320
    @State private var revealedItems: Set<RevealItem> = []

    private enum RevealItem: Hashable {
        case package(String)
        case step(Int)
    }

    private var latestApp: BorrowerApplication? {
        appState.latestBorrowerApplication
    }

    var body: some View {
        GeometryReader { viewport in
            ScrollView {
                VStack(spacing: 0) {
                    HomeHeroSection(
                        width: viewport.size.width,
                        bannerHeight: viewport.size.width <= 390 || viewport.size.height < 500 ? 100 : 124
                    )
                    .onGeometryChange(for: CGFloat.self) { geometry in
                        geometry.frame(in: .named("home-scroll")).maxY
                    } action: { maxY in
                        heroVisibleBottomY = max(0, maxY)
                        let opacity = min(max(Double(maxY / 44.0), 0.0), 1.0)
                        heroStatusBarOpacity = opacity
                        heroUnderStatusBar = opacity > 0.35
                    }

                    VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                        featuredPackagesSection(viewportHeight: viewport.size.height)
                        loanProcessSection(viewportHeight: viewport.size.height)
                            .padding(.top, BrandSpacing.sm)
                        personalAreaSection
                            .padding(.top, BrandSpacing.sm)
                    }
                    .frame(maxWidth: 600)
                    .padding(.horizontal, BrandSpacing.md)
                    .padding(.top, BrandSpacing.md)
                    .padding(.bottom, BrandSpacing.lg)
                    .frame(maxWidth: .infinity)
                }
            }
            .coordinateSpace(name: "home-scroll")
            .scrollDismissesKeyboard(.interactively)
            .background(alignment: .top) {
                BrandColors.greenDeep
                    .frame(height: max(0, heroVisibleBottomY - 24))
                    .ignoresSafeArea(edges: .top)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
            .refreshable {
                await appState.refreshHomeData()
                await appState.refreshNotifications()
            }
            .overlay(alignment: .top) {
                ZStack {
                    HomeColors.canvas
                    BrandColors.greenDeep.opacity(heroStatusBarOpacity)
                }
                .frame(height: viewport.safeAreaInsets.top)
                .frame(maxHeight: .infinity, alignment: .top)
                .ignoresSafeArea(edges: .top)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            }
        }
        .background(HomeColors.canvas)
        .navigationTitle("Trang chủ")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .navigationBar)
        .task(id: appState.currentSession?.userId) {
            await appState.refreshHomeData()
        }
    }

    // MARK: - 2. Featured Packages ("Gói vay nổi bật")

    private func featuredPackagesSection(viewportHeight: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: BrandSpacing.sm) {
            let headerLayout = dynamicTypeSize.isAccessibilitySize
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: BrandSpacing.xxs))
                : AnyLayout(HStackLayout(alignment: .firstTextBaseline))

            headerLayout {
                Text("Gói vay nổi bật")
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(HomeColors.navy)
                    .accessibilityAddTraits(.isHeader)

                if !dynamicTypeSize.isAccessibilitySize {
                    Spacer(minLength: BrandSpacing.xs)
                }

                Button("Xem tất cả gói vay") {
                    appState.openPackagesFromHome(query: "")
                }
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(HomeColors.emerald)
                .frame(minHeight: 44)
                .contentShape(Rectangle())
                .accessibilityIdentifier("home-view-all-packages")
            }

            switch appState.packagesPhase {
            case .loading where appState.featuredHomePackages.isEmpty:
                flatCard {
                    HStack(spacing: BrandSpacing.sm) {
                        ProgressView()
                            .accessibilityHidden(true)
                        Text("Đang tải danh sách gói vay...")
                            .font(.subheadline)
                            .foregroundStyle(BrandColors.textSecondary)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.vertical, BrandSpacing.xs)
                }
                .accessibilityIdentifier("home-packages-loading")

            case .failed where appState.featuredHomePackages.isEmpty:
                flatCard {
                    VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                        Text("Không thể tải gói vay nổi bật")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(HomeColors.navy)
                        Text("Kết nối tạm gián đoạn. Vui lòng thử lại để xem các gói vay đang mở.")
                            .font(.subheadline)
                            .foregroundStyle(BrandColors.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                        homeSecondaryButton("Thử lại", systemImage: "arrow.clockwise") {
                            Task {
                                await appState.refreshPackages()
                            }
                        }
                        .accessibilityIdentifier("home-packages-retry-button")
                    }
                }
                .accessibilityIdentifier("home-packages-error")

            default:
                let featured = appState.featuredHomePackages
                if featured.isEmpty {
                    flatCard {
                        VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                            Text("Hiện chưa có gói vay nổi bật")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(HomeColors.navy)
                            Text("Bạn vẫn có thể mở danh mục gói vay hoặc thử tải lại sau ít phút.")
                                .font(.subheadline)
                                .foregroundStyle(BrandColors.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                            homeSecondaryButton("Thử lại", systemImage: "arrow.clockwise") {
                                Task {
                                    await appState.refreshPackages()
                                }
                            }
                            .accessibilityIdentifier("home-packages-retry-button")
                        }
                    }
                    .accessibilityIdentifier("home-packages-empty")
                } else {
                    VStack(spacing: BrandSpacing.sm) {
                        ForEach(featured) { pkg in
                            if pkg.id == featured.first?.id {
                                featuredPackageCard(pkg)
                            } else {
                                featuredPackageCard(pkg)
                                    .modifier(reveal(.package(pkg.id), viewportHeight: viewportHeight))
                            }
                        }
                    }
                }
            }
        }
    }

    private func featuredPackageCard(_ pkg: PublicPackage) -> some View {
        let cleanOrg = pkg.organization.name == pkg.organization.id
            ? nil
            : HomeDisplaySanitizer.cleanOrganization(pkg.organization.name)
        let displayTitle = FTDisplaySanitizer.cleanPackageName(pkg.name, organizationName: cleanOrg)
        let rateText = FinTrustFormatters.annualRatePercent(pkg.terms.annualInterestPct)
        let amountRangeText = "\(FinTrustFormatters.compactMillionVnd(pkg.terms.minAmountVnd)) – \(FinTrustFormatters.compactMillionVnd(pkg.terms.maxAmountVnd))"
        let termRangeText = "\(pkg.terms.minTermMonths) – \(pkg.terms.maxTermMonths) tháng"

        return Button {
            appState.homePath.append(HomeRoute.package(pkg))
        } label: {
            ZStack {
                RoundedRectangle(cornerRadius: BrandRadius.card, style: .continuous)
                    .fill(BrandColors.surface)

                PackageCardWaveAccent()

                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    VStack(alignment: .leading, spacing: BrandSpacing.xxs) {
                        Text(displayTitle)
                            .font(.headline)
                            .foregroundStyle(HomeColors.navy)
                            .fixedSize(horizontal: false, vertical: true)
                            .multilineTextAlignment(.leading)

                        if let cleanOrg {
                            Text(cleanOrg)
                                .font(.subheadline)
                                .foregroundStyle(BrandColors.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                                .multilineTextAlignment(.leading)
                        }
                    }

                    HStack(spacing: BrandSpacing.xs) {
                        Text(rateText)
                            .font(.title2.weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(HomeColors.emerald)
                            .fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: 0)
                        Image(systemName: "chevron.right")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(HomeColors.emerald)
                            .accessibilityHidden(true)
                    }

                    Divider()

                    packageMetricsGrid(
                        amountRangeText: amountRangeText,
                        termRangeText: termRangeText
                    )
                }
                .padding(BrandSpacing.md)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .overlay(
                RoundedRectangle(cornerRadius: BrandRadius.card, style: .continuous)
                    .stroke(BrandColors.borderSubtle, lineWidth: 1)
            )
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("home-featured-package-\(pkg.id)")
        .accessibilityLabel(
            "\(displayTitle)\(cleanOrg.map { ", \($0)" } ?? ""), lãi suất \(rateText), hạn mức \(amountRangeText), kỳ hạn \(termRangeText)"
        )
        .accessibilityHint("Chạm để xem điều kiện vay của gói này")
    }

    @ViewBuilder
    private func packageMetricsGrid(
        amountRangeText: String,
        termRangeText: String
    ) -> some View {
        let layout = dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: BrandSpacing.xs))
            : AnyLayout(HStackLayout(alignment: .top, spacing: BrandSpacing.sm))

        layout {
            metricCell(label: "Hạn mức", value: amountRangeText)
            metricCell(label: "Kỳ hạn", value: termRangeText)
        }
    }

    private func metricCell(label: String, value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label)
                .font(.caption)
                .foregroundStyle(BrandColors.textSecondary)
            Text(value)
                .font(.subheadline.weight(.semibold))
                .monospacedDigit()
                .foregroundStyle(HomeColors.navy)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: - 3. Loan Process ("Quy trình vay")

    private func loanProcessSection(viewportHeight: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: BrandSpacing.sm) {
            Text("Quy trình vay")
                .font(.title3.weight(.semibold))
                .foregroundStyle(HomeColors.navy)
                .accessibilityAddTraits(.isHeader)
                .accessibilityIdentifier("home-process-heading")

            flatCard {
                VStack(alignment: .leading, spacing: BrandSpacing.md) {
                    processStepRow(
                        stepNumber: "1",
                        title: "Tìm gói vay",
                        detail: "Tìm theo tên gói hoặc tổ chức cho vay để đối chiếu lãi suất và hạn mức."
                    )
                    .modifier(reveal(.step(1), viewportHeight: viewportHeight))
                    Divider()
                    processStepRow(
                        stepNumber: "2",
                        title: "Xem điều kiện vay",
                        detail: "Kiểm tra điều kiện áp dụng, kỳ hạn và ước tính khoản trả hằng tháng."
                    )
                    .modifier(reveal(.step(2), viewportHeight: viewportHeight))
                    Divider()
                    processStepRow(
                        stepNumber: "3",
                        title: "Nộp và theo dõi hồ sơ",
                        detail: "Hoàn tất xác minh, gửi hồ sơ và theo dõi kết quả ngay trên ứng dụng."
                    )
                    .modifier(reveal(.step(3), viewportHeight: viewportHeight))
                }
            }
        }
    }

    private func reveal(_ item: RevealItem, viewportHeight: CGFloat) -> HomeScrollReveal {
        HomeScrollReveal(viewportHeight: viewportHeight, hasRevealed: revealedItems.contains(item)) {
            _ = revealedItems.insert(item)
        }
    }

    private func processStepRow(stepNumber: String, title: String, detail: String) -> some View {
        HStack(alignment: .top, spacing: BrandSpacing.sm) {
            Text(stepNumber)
                .font(.caption.weight(.bold))
                .monospacedDigit()
                .foregroundStyle(HomeColors.emerald)
                .padding(BrandSpacing.xxs)
                .frame(minWidth: 24, minHeight: 24)
                .background(
                    RoundedRectangle(cornerRadius: BrandRadius.xs, style: .continuous)
                        .fill(BrandColors.mintSoft)
                )
                .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(HomeColors.navy)
                    .fixedSize(horizontal: false, vertical: true)
                Text(detail)
                    .font(.caption)
                    .foregroundStyle(BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Bước \(stepNumber): \(title). \(detail)")
    }

    // MARK: - 4. Personal Area (Next Action, FHS Total, Latest Application)

    private var personalAreaSection: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.md) {
            if let session = appState.currentSession {
                let name = HomeDisplaySanitizer.clean(session.displayName)
                Text("Xin chào, \(name.isEmpty ? "bạn" : name)")
                    .font(.headline)
                    .foregroundStyle(HomeColors.navy)
                    .accessibilityIdentifier("home-greeting-title")

                nextActionCard
                fhsOverviewCard
                latestApplicationCard
            } else {
                homeCtaButton("Đăng nhập", systemImage: "person.crop.circle") {
                    performNextAction(.guestExploreAndSignIn)
                }
                .accessibilityIdentifier("home-guest-signin-cta")
            }
        }
    }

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
                .foregroundStyle(HomeColors.navy)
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
        let borderColor: Color
    }

    private func nextActionPresentation(for action: HomeNextAction) -> NextActionPresentation {
        switch action {
        case .guestExploreAndSignIn:
            return NextActionPresentation(
                symbolName: "person.badge.key.fill",
                title: "Đăng nhập để kiểm tra hồ sơ vay",
                message: "Đăng nhập tài khoản để xác minh căn cước, liên kết ngân hàng và xem điểm sức khỏe tài chính.",
                ctaTitle: "Đăng nhập ngay",
                ctaSymbol: "arrow.right.circle.fill",
                accessibilityHint: "Mở màn hình đăng nhập hoặc đăng ký",
                accentColor: BrandColors.green,
                borderColor: BrandColors.successBorder
            )
        case .acceptLoanTerms(let app):
            let cleanPkg = HomeDisplaySanitizer.clean(app.packageName)
            return NextActionPresentation(
                symbolName: "signature",
                title: "Điều khoản khoản vay đã sẵn sàng",
                message: "Ngân hàng đã đồng ý hồ sơ \(cleanPkg) (\(FinTrustFormatters.vnd(app.requestedAmountVnd))). Mở chi tiết để xem và chấp nhận điều khoản.",
                ctaTitle: "Xem và chấp nhận điều khoản",
                ctaSymbol: "checkmark.seal.fill",
                accessibilityHint: "Mở chi tiết hồ sơ đang chờ chấp nhận điều khoản",
                accentColor: BrandColors.warning,
                borderColor: BrandColors.warningBorder
            )
        case .verifyIdentity:
            return NextActionPresentation(
                symbolName: "person.text.rectangle.fill",
                title: "Xác minh căn cước",
                message: "Hoàn tất xác minh CCCD để mở bước liên kết ngân hàng và nộp hồ sơ vay.",
                ctaTitle: "Xác minh CCCD",
                ctaSymbol: "checkmark.shield.fill",
                accessibilityHint: "Mở màn hình xác minh căn cước",
                accentColor: BrandColors.green,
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
                borderColor: BrandColors.successBorder
            )
        case .trackApplication(let app):
            let cleanPkg = HomeDisplaySanitizer.clean(app.packageName)
            let cleanStatus = HomeDisplaySanitizer.clean(app.status.labelVi)
            return NextActionPresentation(
                symbolName: "doc.text.magnifyingglass",
                title: "Hồ sơ đang được xử lý",
                message: "\(cleanPkg) hiện ở trạng thái \(cleanStatus). Mở chi tiết để theo dõi tiến độ mới nhất.",
                ctaTitle: "Theo dõi hồ sơ",
                ctaSymbol: "arrow.right.circle.fill",
                accessibilityHint: "Mở chi tiết hồ sơ đang xử lý",
                accentColor: BrandColors.info,
                borderColor: BrandColors.infoBorder
            )
        case .explorePackages:
            return NextActionPresentation(
                symbolName: "banknote.fill",
                title: "Bạn đã sẵn sàng chọn gói vay",
                message: "Các bước chuẩn bị đã hoàn tất. Mở danh mục gói vay để chọn hạn mức và kỳ hạn phù hợp.",
                ctaTitle: "Khám phá gói vay",
                ctaSymbol: "banknote.fill",
                accessibilityHint: "Chuyển sang tab Gói vay",
                accentColor: BrandColors.green,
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
            appState.openPackagesFromHome(query: "")
        }
    }

    // MARK: - Overall FHS Card (No sub-scores on Home)

    private var fhsOverviewCard: some View {
        flatCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .firstTextBaseline) {
                    Label("Điểm sức khỏe tài chính (FHS)", systemImage: "heart.text.square.fill")
                        .font(.headline)
                        .foregroundStyle(HomeColors.navy)
                    Spacer(minLength: BrandSpacing.xs)
                    Button("Chi tiết") {
                        appState.selectedTab = .fhs
                    }
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(HomeColors.emerald)
                    .frame(minHeight: 44)
                    .accessibilityIdentifier("home-open-fhs-button")
                    .accessibilityLabel("Mở tab Sức khỏe tài chính")
                }

                if appState.currentSession == nil {
                    Text("Đăng nhập và liên kết ngân hàng để hệ thống tính điểm tổng FHS của bạn.")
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
                                .fill(HomeColors.emeraldFill)
                                .frame(width: max(8, geo.size.width * ratio), height: 8)
                        }
                    }
                    .frame(height: 8)
                    .accessibilityHidden(true)

                    Text("Điểm tổng hợp từ dữ liệu tài chính đã liên kết của bạn.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                } else if case .failed = appState.assessmentPhase {
                    Text("Không thể tải điểm tổng FHS lúc này. Mở mục Sức khỏe để thử lại.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)

                    Button("Mở màn hình Sức khỏe") {
                        appState.selectedTab = .fhs
                    }
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(HomeColors.emerald)
                    .frame(minHeight: 44)
                } else {
                    Text("Chưa có điểm FHS")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(HomeColors.navy)
                        .accessibilityIdentifier("home-fhs-unavailable")

                    Text("Hoàn tất xác minh căn cước và liên kết tài khoản ngân hàng để nhận điểm tổng FHS.")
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
                    .foregroundStyle(HomeColors.emerald)
                    .accessibilityIdentifier("home-fhs-score-value")
                Text("/ \(scaleText)")
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(BrandColors.textSecondary)
            }
            .accessibilityElement(children: .combine)
            .accessibilityLabel("Điểm tổng FHS \(score) trên \(scaleText)")

            if !dynamicTypeSize.isAccessibilitySize {
                Spacer(minLength: BrandSpacing.xs)
            }

            if let readiness {
                StatusBadge(
                    label: readiness == .ready ? "Đã có điểm" : HomeDisplaySanitizer.clean(readiness.labelVi),
                    systemImage: readiness == .ready ? "checkmark.circle.fill" : "clock.fill",
                    foreground: readiness == .ready ? BrandColors.success : BrandColors.warning,
                    background: readiness == .ready ? BrandColors.successSoft : BrandColors.warningSoft
                )
            }
        }
    }

    // MARK: - Latest Application Card

    private var latestApplicationCard: some View {
        flatCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .firstTextBaseline) {
                    Label("Hồ sơ gần nhất", systemImage: "doc.text.fill")
                        .font(.headline)
                        .foregroundStyle(HomeColors.navy)
                    Spacer(minLength: BrandSpacing.xs)
                    if appState.currentSession != nil {
                        Button("Xem tất cả") {
                            appState.selectedTab = .applications
                        }
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(HomeColors.emerald)
                        .frame(minHeight: 44)
                        .accessibilityIdentifier("home-view-all-applications")
                    }
                }

                if let app = latestApp {
                    let cleanPkg = HomeDisplaySanitizer.clean(app.packageName)
                    let cleanStatusLabel = HomeDisplaySanitizer.clean(app.status.labelVi)
                    Button {
                        appState.homePath.append(HomeRoute.application(app))
                    } label: {
                        latestApplicationRow(app, cleanPackageName: cleanPkg, cleanStatusLabel: cleanStatusLabel)
                    }
                    .buttonStyle(.plain)
                    .frame(minHeight: 44)
                    .accessibilityIdentifier("home-latest-application-card")
                    .accessibilityLabel("Hồ sơ \(cleanPkg), số tiền \(FinTrustFormatters.vnd(app.requestedAmountVnd)), trạng thái \(cleanStatusLabel)")
                    .accessibilityHint("Chạm để mở chi tiết hồ sơ")

                    if let total = appState.homeTotalDisbursedVnd, total > 0 {
                        Divider()
                        KeyValueRow(
                            "Tổng đã giải ngân",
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
                        .foregroundStyle(HomeColors.navy)
                        .accessibilityIdentifier("home-no-application-title")

                    Text("Khám phá danh sách gói vay công bố để ước tính khoản trả và nộp hồ sơ khi sẵn sàng.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)

                    homeSecondaryButton("Khám phá gói vay", systemImage: "banknote") {
                        appState.openPackagesFromHome(query: "")
                    }
                    .padding(.top, BrandSpacing.xxs)
                    .accessibilityIdentifier("home-empty-explore-packages")
                }
            }
        }
    }

    @ViewBuilder
    private func latestApplicationRow(
        _ app: BorrowerApplication,
        cleanPackageName: String,
        cleanStatusLabel: String
    ) -> some View {
        HStack(alignment: .center, spacing: BrandSpacing.sm) {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                Text(cleanPackageName)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(HomeColors.navy)
                    .fixedSize(horizontal: false, vertical: true)

                let metricsLayout = dynamicTypeSize.isAccessibilitySize
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: BrandSpacing.xxs))
                    : AnyLayout(HStackLayout(spacing: BrandSpacing.xs))

                metricsLayout {
                    Text(FinTrustFormatters.vnd(app.requestedAmountVnd))
                        .font(.headline)
                        .monospacedDigit()
                        .foregroundStyle(HomeColors.emerald)

                    StatusBadge(
                        label: cleanStatusLabel,
                        systemImage: app.status == .disbursed ? "checkmark.seal.fill" : "clock.fill",
                        foreground: app.status == .disbursed ? BrandColors.success : BrandColors.info,
                        background: app.status == .disbursed ? BrandColors.successSoft : BrandColors.infoSoft
                    )
                }

                Text("Gửi lúc \(FinTrustFormatters.dateTime(app.submittedAt))")
                    .font(.caption)
                    .foregroundStyle(BrandColors.textSecondary)
            }

            Spacer(minLength: BrandSpacing.xs)

            Image(systemName: "chevron.right")
                .font(.caption.weight(.semibold))
                .foregroundStyle(BrandColors.textSecondary)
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
                    .fill(HomeColors.emeraldFill)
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
            .foregroundStyle(HomeColors.navy)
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

import SwiftUI
import UIKit

struct FinancialHealthView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var displayedScore: Int = 0
    @State private var animatedTargetScore: Int? = nil
    @State private var scoreAnimationTask: Task<Void, Never>? = nil
    @State private var calculateError: String? = nil
    @State private var statusBanner: String? = nil
    @State private var heroStatusBarOpacity: Double = 1.0
    @State private var heroVisibleBottomY: CGFloat = 240

    private var isBankLinked: Bool {
        appState.bankLinkState.status == .linked
            && appState.consentStatus != .expired
            && appState.consentStatus != .revoked
    }

    var body: some View {
        GeometryReader { viewport in
            ScrollView {
                VStack(spacing: 0) {
                    emeraldHeroSection
                        .onGeometryChange(for: CGFloat.self) { geometry in
                            geometry.frame(in: .named("fts-scroll")).maxY
                        } action: { maxY in
                            heroVisibleBottomY = max(0, maxY)
                            heroStatusBarOpacity = min(max(Double(maxY / 44.0), 0.0), 1.0)
                        }

                    VStack(alignment: .leading, spacing: BrandSpacing.md) {
                        if appState.isAwaitingStoredSessionVerification {
                            Button("Kiểm tra kết nối tài khoản") { appState.selectedTab = .account }
                        } else if appState.currentSession == nil {
                            unauthenticatedPrompt
                        } else {
                            if isBankLinked {
                                linkedBankSummaryCard
                            } else {
                                bankLinkTipCard
                            }

                            if isBankLinked && appState.assessment?.requiresConsentRefresh == true {
                                FTCard(accentColor: BrandColors.warning) {
                                    VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                                        Text("Cần cấp quyền dữ liệu sáu tháng để tính FTS theo công thức mới.")
                                            .font(.subheadline)
                                        NavigationLink("Cập nhật quyền ngân hàng") {
                                            BankLinkView(renewFTSConsent: true)
                                        }
                                        .font(.subheadline.weight(.semibold))
                                    }
                                }
                            }

                            if let calculateError {
                                FTErrorCard(
                                    title: "Chưa thể tính điểm sức khỏe tài chính",
                                    message: calculateError,
                                    retryTitle: "Thử lại"
                                ) {
                                    Task { await performCalculateScore() }
                                }
                                .accessibilityIdentifier("fts-calculate-error-card")
                            }

                            if let banner = statusBanner {
                                FTInlineBanner(tone: .info, message: banner) {
                                    statusBanner = nil
                                }
                                .accessibilityIdentifier("fts-status-banner")
                            }

                            lowerContentSection
                        }
                    }
                    .frame(maxWidth: 640)
                    .padding(.horizontal, BrandSpacing.md)
                    .padding(.top, BrandSpacing.md)
                    .padding(.bottom, BrandSpacing.lg)
                    .frame(maxWidth: .infinity)
                }
            }
            .coordinateSpace(name: "fts-scroll")
            .background(alignment: .top) {
                BrandColors.greenDeep
                    .frame(height: max(0, heroVisibleBottomY - 24))
                    .ignoresSafeArea(edges: .top)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
            .refreshable {
                await appState.refreshOnboarding()
                await appState.refreshBankLinkStatus()
                await appState.refreshAssessment()
                syncScoreDisplay(animate: false)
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
        .navigationTitle("Sức khỏe tài chính")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .navigationBar)
        .task(id: "\(appState.selectedTab.hashValue)-\(appState.currentSession?.userId ?? "none")") {
            if appState.selectedTab == .fts, appState.currentSession != nil {
                await appState.refreshOnboarding()
                await appState.refreshBankLinkStatus()
                await appState.refreshAssessment()
                syncScoreDisplay(animate: false)
            }
        }
        .onChange(of: appState.assessment?.fts) { _, newValue in
            if let newValue {
                if animatedTargetScore != newValue {
                    syncScoreDisplay(animate: false)
                }
            } else {
                displayedScore = 0
                animatedTargetScore = nil
            }
        }
        .onDisappear {
            scoreAnimationTask?.cancel()
        }
    }

    // MARK: - Seamless Emerald Hero (Title + Score Card inside Emerald)

    private var emeraldHeroSection: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.sm) {
            Text("Sức khỏe tài chính")
                .font(.title2.weight(.bold))
                .foregroundStyle(.white)
                .frame(minHeight: 36, alignment: .leading)
                .accessibilityAddTraits(.isHeader)
                .accessibilityIdentifier("fts-hero-title")

            if appState.currentSession != nil {
                heroScoreCardContent
            } else {
                Text("Theo dõi điểm sức khỏe tài chính mô phỏng và đối chiếu điều kiện gói vay.")
                    .font(.subheadline)
                    .foregroundStyle(Color.white.opacity(0.86))
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: 640, alignment: .leading)
        .padding(.horizontal, BrandSpacing.md)
        .padding(.top, BrandSpacing.xs)
        .padding(.bottom, 22)
        .frame(maxWidth: .infinity)
        .background {
            FTSHeroBackground()
                .fill(BrandColors.greenDeep)
        }
    }

    @ViewBuilder
    private var heroScoreCardContent: some View {
        switch appState.assessmentPhase {
        case .idle, .loading:
            HStack(spacing: BrandSpacing.sm) {
                ProgressView()
                    .tint(BrandColors.greenDeep)
                Text("Đang tải chỉ số sức khỏe tài chính...")
                    .font(.subheadline)
                    .foregroundStyle(BrandColors.textSecondary)
                Spacer()
            }
            .padding(BrandSpacing.md)
            .background(
                RoundedRectangle(cornerRadius: BrandRadius.card, style: .continuous)
                    .fill(BrandColors.surface)
            )

        case .failed:
            HStack(spacing: BrandSpacing.sm) {
                Image(systemName: "exclamationmark.triangle.fill")
                    .foregroundStyle(BrandColors.warning)
                Text("Không tải được chỉ số FTS. Kéo xuống hoặc bấm Thử lại bên dưới.")
                    .font(.subheadline)
                    .foregroundStyle(BrandColors.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(BrandSpacing.md)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(
                RoundedRectangle(cornerRadius: BrandRadius.card, style: .continuous)
                    .fill(BrandColors.surface)
            )

        case .loaded:
            if let assessment = appState.assessment, let score = assessment.fts {
                scoreCardInsideHero(score: score)
            } else {
                missingHeroScoreCard(assessment: appState.assessment)
            }
        }
    }

    private struct ScoreCardPalette {
        let cardBackground: Color
        let cardBorder: Color
        let scoreForeground: Color
        let subtitleForeground: Color
        let badgeBackground: Color
        let badgeForeground: Color
        let barFill: Color
        let barTrack: Color
        let tickForeground: Color
    }

    private func palette(for tier: FtsTier) -> ScoreCardPalette {
        switch tier {
        case .good:
            // 85–100: Xanh lá (Tốt)
            return ScoreCardPalette(
                cardBackground: Color(red: 0.925, green: 0.992, blue: 0.961), // #ECFDF5
                cardBorder: Color(red: 0.655, green: 0.953, blue: 0.816),     // #A7F3D0
                scoreForeground: Color(red: 0.016, green: 0.471, blue: 0.341), // #047857
                subtitleForeground: Color(red: 0.024, green: 0.373, blue: 0.275),
                badgeBackground: Color(red: 0.020, green: 0.588, blue: 0.412), // #059669
                badgeForeground: .white,
                barFill: Color(red: 0.020, green: 0.588, blue: 0.412),
                barTrack: Color(red: 0.820, green: 0.980, blue: 0.898),
                tickForeground: Color(red: 0.024, green: 0.373, blue: 0.275).opacity(0.85)
            )
        case .fair:
            // 70–84: Xanh dương (Khá)
            return ScoreCardPalette(
                cardBackground: Color(red: 0.937, green: 0.965, blue: 1.000), // #EFF6FF
                cardBorder: Color(red: 0.749, green: 0.859, blue: 0.996),     // #BFDBFE
                scoreForeground: Color(red: 0.114, green: 0.306, blue: 0.847), // #1D4ED8
                subtitleForeground: Color(red: 0.118, green: 0.251, blue: 0.686),
                badgeBackground: Color(red: 0.145, green: 0.388, blue: 0.922), // #2563EB
                badgeForeground: .white,
                barFill: Color(red: 0.145, green: 0.388, blue: 0.922),
                barTrack: Color(red: 0.859, green: 0.918, blue: 0.996),
                tickForeground: Color(red: 0.118, green: 0.251, blue: 0.686).opacity(0.85)
            )
        case .average:
            // 50–69: Cam (Trung bình)
            return ScoreCardPalette(
                cardBackground: Color(red: 1.000, green: 0.969, blue: 0.929), // #FFF7ED
                cardBorder: Color(red: 0.996, green: 0.843, blue: 0.667),     // #FED7AA
                scoreForeground: Color(red: 0.761, green: 0.255, blue: 0.047), // #C2410C
                subtitleForeground: Color(red: 0.604, green: 0.204, blue: 0.071),
                badgeBackground: Color(red: 0.918, green: 0.345, blue: 0.047), // #EA580C
                badgeForeground: .white,
                barFill: Color(red: 0.918, green: 0.345, blue: 0.047),
                barTrack: Color(red: 1.000, green: 0.929, blue: 0.835),
                tickForeground: Color(red: 0.604, green: 0.204, blue: 0.071).opacity(0.85)
            )
        case .poor:
            // 0–49: Đỏ (Yếu)
            return ScoreCardPalette(
                cardBackground: Color(red: 0.996, green: 0.949, blue: 0.949), // #FEF2F2
                cardBorder: Color(red: 0.996, green: 0.792, blue: 0.792),     // #FECACA
                scoreForeground: Color(red: 0.725, green: 0.110, blue: 0.110), // #B91C1C
                subtitleForeground: Color(red: 0.600, green: 0.106, blue: 0.106),
                badgeBackground: Color(red: 0.863, green: 0.149, blue: 0.149), // #DC2626
                badgeForeground: .white,
                barFill: Color(red: 0.863, green: 0.149, blue: 0.149),
                barTrack: Color(red: 0.996, green: 0.886, blue: 0.886),
                tickForeground: Color(red: 0.600, green: 0.106, blue: 0.106).opacity(0.85)
            )
        }
    }

    private func scoreCardInsideHero(score: Int) -> some View {
        let scaleMax = score > 100 ? 1000 : 100
        let clampedScore = min(max(score, 0), scaleMax)
        let shown = min(max(displayedScore, 0), scaleMax)
        let tier = FtsTier(score: clampedScore, scaleMax: scaleMax)
        let colors = palette(for: tier)
        let maxText = scaleMax == 100 ? "100" : "1.000"
        let ratio = min(max(Double(shown) / Double(scaleMax), 0), 1)

        return VStack(alignment: .leading, spacing: BrandSpacing.md) {
            HStack(alignment: .top, spacing: BrandSpacing.xs) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Điểm sức khỏe tài chính (Mô phỏng)")
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(colors.subtitleForeground)

                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Text("\(shown)")
                            .font(.system(.largeTitle, design: .rounded).weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(colors.scoreForeground)
                            .contentTransition(.numericText())
                            .accessibilityIdentifier("fts-score-value")
                        Text("/ \(maxText)")
                            .font(.headline.weight(.semibold))
                            .foregroundStyle(colors.subtitleForeground.opacity(0.82))
                    }
                }
                Spacer(minLength: BrandSpacing.xs)

                Text(tier.labelVi)
                    .font(.caption.weight(.bold))
                    .foregroundStyle(colors.badgeForeground)
                    .padding(.horizontal, BrandSpacing.sm)
                    .padding(.vertical, 6)
                    .background(Capsule().fill(colors.badgeBackground))
                    .accessibilityIdentifier("fts-tier-badge")
            }
            .accessibilityElement(children: .combine)
            .accessibilityLabel("Điểm sức khỏe tài chính \(clampedScore) trên \(maxText), xếp loại mô phỏng \(tier.labelVi)")

            // Proportional 0–100 score bar axis (ticks and labels at exact 0%, 50%, 70%, 85%, 100%)
            VStack(alignment: .leading, spacing: 6) {
                GeometryReader { geo in
                    let width = geo.size.width
                    ZStack(alignment: .leading) {
                        Capsule()
                            .fill(colors.barTrack)
                            .frame(height: 10)

                        if shown > 0 {
                            Capsule()
                                .fill(colors.barFill)
                                .frame(width: max(8, width * ratio), height: 10)
                        }

                        // Reference tick marks at exact 50%, 70%, 85%
                        ForEach([0.50, 0.70, 0.85], id: \.self) { mark in
                            Rectangle()
                                .fill(colors.cardBackground.opacity(0.9))
                                .frame(width: 2, height: 10)
                                .offset(x: width * mark - 1)
                        }
                    }
                }
                .frame(height: 10)
                .accessibilityHidden(true)

                // Proportional tick labels placed at exact 0%, 50%, 70%, 85%, 100%
                GeometryReader { geo in
                    let width = geo.size.width
                    let labels: [(String, CGFloat)] = scaleMax == 100
                        ? [("0", 0.0), ("50", 0.50), ("70", 0.70), ("85", 0.85), ("100", 1.0)]
                        : [("0", 0.0), ("500", 0.50), ("700", 0.70), ("850", 0.85), ("1.000", 1.0)]

                    ZStack(alignment: .topLeading) {
                        ForEach(labels, id: \.0) { label, fraction in
                            Text(label)
                                .font(.caption2.weight(.semibold).monospacedDigit())
                                .foregroundStyle(colors.tickForeground)
                                .fixedSize()
                                .position(
                                    x: tickLabelX(for: fraction, totalWidth: width, label: label),
                                    y: 8
                                )
                        }
                    }
                }
                .frame(height: 16)
                .accessibilityHidden(true)
            }
        }
        .padding(BrandSpacing.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: BrandRadius.card, style: .continuous)
                .fill(colors.cardBackground)
        )
        .overlay(
            RoundedRectangle(cornerRadius: BrandRadius.card, style: .continuous)
                .stroke(colors.cardBorder, lineWidth: 1.5)
        )
        .accessibilityIdentifier("fts-score-hero-card")
    }

    private func tickLabelX(for fraction: CGFloat, totalWidth: CGFloat, label: String) -> CGFloat {
        if fraction <= 0 {
            return 6
        }
        if fraction >= 1 {
            return max(16, totalWidth - (label.count > 3 ? 18 : 12))
        }
        return totalWidth * fraction
    }

    private func missingHeroScoreCard(assessment: BorrowerAssessment?) -> some View {
        let isInsufficient = assessment?.readinessStatus == .insufficientData
        let isPending = assessment?.readinessStatus == .pending || (isBankLinked && !isInsufficient)
        let title: String = if isInsufficient {
            "Chưa đủ dữ liệu"
        } else if isPending {
            "Chưa tính điểm"
        } else {
            "Chưa có điểm FTS"
        }

        return VStack(alignment: .leading, spacing: BrandSpacing.sm) {
            HStack(alignment: .top, spacing: BrandSpacing.sm) {
                Image(systemName: isInsufficient ? "exclamationmark.triangle.fill" : (isPending ? "sparkles" : "heart.text.square"))
                    .font(.title2)
                    .foregroundStyle(isInsufficient ? BrandColors.warning : BrandColors.green)
                    .accessibilityHidden(true)

                VStack(alignment: .leading, spacing: 4) {
                    Text(title)
                        .font(.headline)
                        .foregroundStyle(BrandColors.textPrimary)
                        .accessibilityIdentifier("fts-missing-title")

                    let fallbackText: String = if isInsufficient {
                        "Dữ liệu tài chính mẫu hiện thiếu thông tin bắt buộc nên chưa thể tính điểm FTS."
                    } else if isPending {
                        "Tài khoản ngân hàng mẫu đã sẵn sàng. Bấm nút bên dưới để tính điểm."
                    } else {
                        "Hoàn tất xác minh căn cước và liên kết ngân hàng mẫu để tính điểm FTS."
                    }
                    let cleanInsight = assessment.map { FTDisplaySanitizer.clean($0.mockInsight) } ?? ""
                    Text(cleanInsight.isEmpty ? fallbackText : cleanInsight)
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }

            if isBankLinked && !isInsufficient && assessment?.requiresConsentRefresh != true {
                FTPrimaryButton(
                    appState.isCalculatingScore ? "Đang tính điểm..." : "Tính điểm sức khỏe tài chính",
                    systemImage: "sparkles",
                    isLoading: appState.isCalculatingScore,
                    isDisabled: appState.isCalculatingScore
                ) {
                    Task { await performCalculateScore() }
                }
                .accessibilityIdentifier("fts-calculate-button")
            }
        }
        .padding(BrandSpacing.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: BrandRadius.card, style: .continuous)
                .fill(BrandColors.surface)
        )
    }

    // MARK: - Light Surface Content (Below Score Card)

    private var unauthenticatedPrompt: some View {
        FTEmptyCard(
            title: "Đăng nhập để xem điểm FTS",
            message: "Đăng nhập tài khoản FinTrust và liên kết ngân hàng mẫu để tính điểm sức khỏe tài chính của bạn.",
            systemImage: "heart.text.square",
            actionTitle: "Đăng nhập"
        ) {
            appState.openAuthModal(defaultToRegister: false, returnToTab: .fts)
        }
        .accessibilityIdentifier("fts-guest-prompt")
    }

    private var linkedBankSummaryCard: some View {
        let primaryAcc = appState.bankLinkState.primaryAccount ?? appState.bankLinkState.accounts.first
        return FTCard(accentColor: BrandColors.success) {
            HStack(spacing: BrandSpacing.sm) {
                Image(systemName: "building.columns.fill")
                    .font(.headline)
                    .foregroundStyle(BrandColors.green)
                    .accessibilityHidden(true)

                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: BrandSpacing.xs) {
                        Text(primaryAcc?.bankName ?? "Ngân hàng mẫu")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(BrandColors.textPrimary)
                        Text("Mô phỏng")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(BrandColors.info)
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(Capsule().fill(BrandColors.infoSoft))
                    }
                    Text(primaryAcc?.maskedAccountNumber ?? "Đã liên kết")
                        .font(.caption)
                        .monospacedDigit()
                        .foregroundStyle(BrandColors.textSecondary)
                }

                Spacer()

                NavigationLink {
                    BankLinkView()
                } label: {
                    Text("Quản lý")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(BrandColors.greenDeep)
                        .frame(minHeight: 44)
                }
                .accessibilityIdentifier("fts-manage-bank-link")
            }
        }
    }

    private var bankLinkTipCard: some View {
        FTCard(accentColor: BrandColors.green) {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                Label("Liên kết ngân hàng mẫu", systemImage: "building.columns.fill")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.textPrimary)

                Text("Liên kết tài khoản ngân hàng mẫu để hệ thống có dữ liệu tính điểm sức khỏe tài chính (FTS).")
                    .font(.subheadline)
                    .foregroundStyle(BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)

                NavigationLink {
                    BankLinkView()
                } label: {
                    HStack(spacing: BrandSpacing.xs) {
                        Text("Liên kết ngân hàng")
                            .font(.subheadline.weight(.semibold))
                        Image(systemName: "chevron.right")
                            .font(.caption.weight(.semibold))
                            .accessibilityHidden(true)
                    }
                    .foregroundStyle(BrandColors.green)
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("fts-link-bank-cta")
            }
        }
    }

    @ViewBuilder
    private var lowerContentSection: some View {
        switch appState.assessmentPhase {
        case .idle, .loading:
            EmptyView()

        case .failed(let message):
            FTErrorCard(
                title: "Không tải được chỉ số FTS",
                message: FTDisplaySanitizer.clean(message),
                retryTitle: "Thử lại"
            ) {
                Task {
                    if appState.previewAssessmentMode == .networkError {
                        appState.previewAssessmentMode = .normal
                    }
                    await appState.refreshAssessment()
                    syncScoreDisplay(animate: false)
                }
            }

        case .loaded:
            if let assessment = appState.assessment, let score = assessment.fts {
                let scaleMax = score > 100 ? 1000 : 100
                let clampedScore = min(max(score, 0), scaleMax)
                let tier = FtsTier(score: clampedScore, scaleMax: scaleMax)
                let maxText = scaleMax == 100 ? "100" : "1.000"

                // Assessment Details
                FTCard {
                    VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                        HStack {
                            FTSectionHeader("Đánh giá tổng quan")
                            Spacer()
                            if assessment.alreadyCalculated == true {
                                Text("Đã tính trước đó")
                                    .font(.caption2.weight(.semibold))
                                    .foregroundStyle(BrandColors.textSecondary)
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 4)
                                    .background(Capsule().fill(BrandColors.surfaceMuted))
                            }
                        }

                        let cleanInsight = FTDisplaySanitizer.clean(assessment.mockInsight)
                        if !cleanInsight.isEmpty {
                            Text(cleanInsight)
                                .font(.subheadline)
                                .foregroundStyle(BrandColors.textPrimary)
                                .fixedSize(horizontal: false, vertical: true)
                        }

                        Divider()

                        if let session = appState.currentSession {
                            FTKeyValueRow("Chủ tài khoản", value: FTDisplaySanitizer.cleanPersonName(session.displayName))
                        }
                        FTKeyValueRow("Xếp loại (mô phỏng)", value: "\(tier.labelVi) (85–100 Tốt · 70–84 Khá · 50–69 TB · 0–49 Yếu)")
                        if let readiness = assessment.readinessStatus {
                            FTKeyValueRow("Trạng thái dữ liệu", value: readiness.labelVi)
                        }
                        if let model = assessment.modelVersion, !model.isEmpty {
                            FTKeyValueRow("Mô hình tính", value: model)
                        }
                        if assessment.modelVersion == "FTS-DEMO-0.2", let components = assessment.components {
                            FTKeyValueRow("Khả năng trả nợ · 30%", value: componentText(components.repaymentCapacity))
                            FTKeyValueRow("Khả năng tích lũy · 25%", value: componentText(components.savings))
                            FTKeyValueRow("Quỹ dự phòng · 25%", value: componentText(components.reserve))
                            FTKeyValueRow("Ổn định thu nhập · 20%", value: componentText(components.incomeStability))
                        }
                        FTKeyValueRow("Cập nhật lúc", value: FinTrustFormatters.dateTime(assessment.recordedAt))

                        if isBankLinked && assessment.requiresConsentRefresh != true {
                            FTSecondaryButton(
                                appState.isCalculatingScore ? "Đang kiểm tra điểm..." : "Kiểm tra / Tính lại điểm",
                                systemImage: "arrow.clockwise",
                                isDisabled: appState.isCalculatingScore
                            ) {
                                Task { await performCalculateScore() }
                            }
                            .accessibilityIdentifier("fts-recalculate-button")
                        }
                    }
                }

                // Package Guidance
                FTCard {
                    VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                        FTSectionHeader("Gợi ý theo điều kiện gói vay")
                        Text("Bạn có thể tham khảo các gói vay có điểm sàn từ \(clampedScore)/\(maxText) trở xuống, hoặc gửi hồ sơ xét duyệt thủ công với các gói có ngưỡng cao hơn.")
                            .font(.subheadline)
                            .foregroundStyle(BrandColors.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)

                        FTPrimaryButton("Chọn gói vay phù hợp", systemImage: "arrow.right.circle.fill") {
                            appState.selectedTab = .packages
                        }
                        .accessibilityIdentifier("fts-explore-packages-cta")
                    }
                }
            } else {
                FTCard {
                    VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                        FTSectionHeader("Bước tiếp theo")
                        Text("Bạn vẫn có thể xem toàn bộ gói vay hiện có, đặc biệt các gói không yêu cầu điểm FTS tối thiểu.")
                            .font(.subheadline)
                            .foregroundStyle(BrandColors.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)

                        FTSecondaryButton("Xem danh mục gói vay", systemImage: "banknote") {
                            appState.selectedTab = .packages
                        }
                    }
                }
            }
        }
    }

    private func componentText(_ value: Int?) -> String {
        value.map { "\($0)/100" } ?? "Chưa đủ dữ liệu"
    }

    // MARK: - Score Calculation & Animation (500–700 ms, Reduce Motion & VoiceOver)

    private func performCalculateScore() async {
        calculateError = nil
        statusBanner = nil
        let result = await appState.calculateFinancialHealthScore()
        switch result {
        case .success(let updated):
            if let finalScore = updated.fts {
                if updated.alreadyCalculated == true {
                    statusBanner = "Hiển thị kết quả điểm sức khỏe tài chính đã tính trước đó cho dữ liệu hiện tại."
                }
                animateScore(to: finalScore)
                let scaleMax = finalScore > 100 ? 1000 : 100
                let tier = FtsTier(score: finalScore, scaleMax: scaleMax)
                UIAccessibility.post(
                    notification: .announcement,
                    argument: "Điểm sức khỏe tài chính \(finalScore) trên \(scaleMax), xếp loại mô phỏng \(tier.labelVi)"
                )
            } else if updated.readinessStatus == .insufficientData {
                displayedScore = 0
                animatedTargetScore = nil
                UIAccessibility.post(
                    notification: .announcement,
                    argument: "Chưa đủ dữ liệu để tính điểm sức khỏe tài chính"
                )
            }
        case .failure(let error):
            calculateError = error.message
        }
    }

    private func syncScoreDisplay(animate: Bool) {
        guard let target = appState.assessment?.fts else {
            displayedScore = 0
            animatedTargetScore = nil
            return
        }
        if animate {
            animateScore(to: target)
        } else {
            scoreAnimationTask?.cancel()
            displayedScore = target
            animatedTargetScore = target
        }
    }

    /// Animates displayedScore from 0 to target over ~600 ms (within 500–700 ms spec).
    /// Immediately snaps to target when Reduce Motion is enabled.
    private func animateScore(to target: Int) {
        scoreAnimationTask?.cancel()
        animatedTargetScore = target

        if reduceMotion || target <= 0 {
            displayedScore = target
            return
        }

        displayedScore = 0
        let totalFrames = 36 // 36 frames × ~16.6ms ≈ 600 ms
        scoreAnimationTask = Task { @MainActor in
            for frame in 1...totalFrames {
                if Task.isCancelled { return }
                let progress = Double(frame) / Double(totalFrames)
                let eased = 1.0 - pow(1.0 - progress, 3.0)
                displayedScore = Int((Double(target) * eased).rounded())
                try? await Task.sleep(for: .milliseconds(16))
            }
            if !Task.isCancelled {
                displayedScore = target
            }
        }
    }
}

private struct FTSHeroBackground: Shape {
    func path(in rect: CGRect) -> Path {
        let shoulder = min(20, rect.height * 0.12)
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

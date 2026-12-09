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

    private var isBankLinked: Bool {
        appState.bankLinkState.status == .linked
            && appState.consentStatus != .expired
            && appState.consentStatus != .revoked
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                if appState.currentSession == nil {
                    unauthenticatedPrompt
                } else {
                    if isBankLinked {
                        linkedBankSummaryCard
                    } else {
                        bankLinkTipCard
                    }

                    if let calculateError {
                        FTErrorCard(
                            title: "Chưa thể tính điểm sức khỏe tài chính",
                            message: calculateError,
                            retryTitle: "Thử lại"
                        ) {
                            Task { await performCalculateScore() }
                        }
                        .accessibilityIdentifier("fhs-calculate-error-card")
                    }

                    if let banner = statusBanner {
                        FTInlineBanner(tone: .info, message: banner) {
                            statusBanner = nil
                        }
                        .accessibilityIdentifier("fhs-status-banner")
                    }

                    assessmentContent
                }
            }
            .frame(maxWidth: 640)
            .padding(.horizontal, BrandSpacing.md)
            .padding(.top, BrandSpacing.sm)
            .padding(.bottom, BrandSpacing.lg)
            .frame(maxWidth: .infinity)
        }
        .background(BrandColors.canvas)
        .navigationTitle("Sức khỏe tài chính")
        .navigationBarTitleDisplayMode(dynamicTypeSize.isAccessibilitySize ? .inline : .large)
        .task(id: "\(appState.selectedTab.hashValue)-\(appState.currentSession?.userId ?? "none")") {
            if appState.selectedTab == .fhs, appState.currentSession != nil {
                await appState.refreshOnboarding()
                await appState.refreshBankLinkStatus()
                await appState.refreshAssessment()
                syncScoreDisplay(animate: false)
            }
        }
        .onChange(of: appState.assessment?.fhs) { _, newValue in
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
        .refreshable {
            await appState.refreshOnboarding()
            await appState.refreshAssessment()
            syncScoreDisplay(animate: false)
        }
    }

    private var unauthenticatedPrompt: some View {
        FTEmptyCard(
            title: "Đăng nhập để xem điểm FHS",
            message: "Đăng nhập tài khoản FinTrust và liên kết ngân hàng mẫu để tính điểm sức khỏe tài chính của bạn.",
            systemImage: "heart.text.square",
            actionTitle: "Đăng nhập"
        ) {
            appState.openAuthModal(defaultToRegister: false, returnToTab: .fhs)
        }
        .accessibilityIdentifier("fhs-guest-prompt")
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
                .accessibilityIdentifier("fhs-manage-bank-link")
            }
        }
    }

    private var bankLinkTipCard: some View {
        FTCard(accentColor: BrandColors.green) {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                Label("Liên kết ngân hàng mẫu", systemImage: "building.columns.fill")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.textPrimary)

                Text("Liên kết tài khoản ngân hàng mẫu để hệ thống có dữ liệu tính điểm sức khỏe tài chính (FHS).")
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
                .accessibilityIdentifier("fhs-link-bank-cta")
            }
        }
    }

    @ViewBuilder
    private var assessmentContent: some View {
        switch appState.assessmentPhase {
        case .idle, .loading:
            FTLoadingCard("Đang tải chỉ số sức khỏe tài chính...")

        case .failed(let message):
            FTErrorCard(
                title: "Không tải được chỉ số FHS",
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
            if let assessment = appState.assessment, let score = assessment.fhs {
                scoreLoadedView(score: score, assessment: assessment)
            } else {
                missingAssessmentView(assessment: appState.assessment)
            }
        }
    }

    @ViewBuilder
    private func scoreLoadedView(score: Int, assessment: BorrowerAssessment) -> some View {
        let scaleMax = score > 100 ? 1000 : 100
        let clampedScore = min(max(score, 0), scaleMax)
        let shown = min(max(displayedScore, 0), scaleMax)
        let tier = FhsTier(score: clampedScore, scaleMax: scaleMax)
        let maxText = scaleMax == 100 ? "100" : "1.000"
        let ratio = min(max(Double(shown) / Double(scaleMax), 0), 1)

        // Emerald Score Hero Card
        VStack(alignment: .leading, spacing: BrandSpacing.md) {
            HStack(alignment: .top, spacing: BrandSpacing.xs) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Điểm sức khỏe tài chính (Mô phỏng)")
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(Color.white.opacity(0.88))

                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Text("\(shown)")
                            .font(.system(.largeTitle, design: .rounded).weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(Color.white)
                            .contentTransition(.numericText())
                            .accessibilityIdentifier("fhs-score-value")
                        Text("/ \(maxText)")
                            .font(.headline.weight(.medium))
                            .foregroundStyle(Color.white.opacity(0.82))
                    }
                }
                Spacer(minLength: BrandSpacing.xs)

                Text(tier.labelVi)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(tierForeground(tier))
                    .padding(.horizontal, BrandSpacing.sm)
                    .padding(.vertical, 6)
                    .background(Capsule().fill(tierBackground(tier)))
                    .accessibilityIdentifier("fhs-tier-badge")
            }
            .accessibilityElement(children: .combine)
            .accessibilityLabel("Điểm sức khỏe tài chính \(clampedScore) trên \(maxText), xếp loại mô phỏng \(tier.labelVi)")

            VStack(alignment: .leading, spacing: 6) {
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule()
                            .fill(Color.white.opacity(0.22))
                            .frame(height: 8)
                        Capsule()
                            .fill(BrandColors.mint)
                            .frame(width: max(8, geo.size.width * ratio), height: 8)
                    }
                }
                .frame(height: 8)
                .accessibilityHidden(true)

                HStack {
                    Text("0")
                    Spacer()
                    Text(scaleMax == 100 ? "50" : "550")
                    Spacer()
                    Text(scaleMax == 100 ? "70" : "700")
                    Spacer()
                    Text(scaleMax == 100 ? "85" : "850")
                    Spacer()
                    Text(maxText)
                }
                .font(.caption2.monospacedDigit())
                .foregroundStyle(Color.white.opacity(0.75))
                .accessibilityHidden(true)
            }
        }
        .padding(BrandSpacing.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: BrandRadius.card, style: .continuous)
                .fill(BrandColors.greenDeep)
        )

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
                FTKeyValueRow("Xếp loại (mô phỏng)", value: "\(tier.labelVi) (85–100 Tốt · 70–84 Khá · 50–69 TB · 0–49 Xấu)")
                if let readiness = assessment.readinessStatus {
                    FTKeyValueRow("Trạng thái dữ liệu", value: readiness.labelVi)
                }
                if let model = assessment.modelVersion, !model.isEmpty {
                    FTKeyValueRow("Mô hình tính", value: model)
                }
                FTKeyValueRow("Cập nhật lúc", value: FinTrustFormatters.dateTime(assessment.recordedAt))

                if isBankLinked {
                    FTSecondaryButton(
                        appState.isCalculatingScore ? "Đang kiểm tra điểm..." : "Kiểm tra / Tính lại điểm",
                        systemImage: "arrow.clockwise",
                        isDisabled: appState.isCalculatingScore
                    ) {
                        Task { await performCalculateScore() }
                    }
                    .accessibilityIdentifier("fhs-recalculate-button")
                }
            }
        }

        // Package Guidance
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                FTSectionHeader("Gợi ý theo điều kiện gói vay")
                Text("Bạn có thể tham khảo các gói vay có điểm sàn từ \(clampedScore)/\(maxText) trở xuống hoặc không yêu cầu điểm sàn.")
                    .font(.subheadline)
                    .foregroundStyle(BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)

                FTPrimaryButton("Chọn gói vay phù hợp", systemImage: "arrow.right.circle.fill") {
                    appState.selectedTab = .packages
                }
                .accessibilityIdentifier("fhs-explore-packages-cta")
            }
        }
    }

    private func missingAssessmentView(assessment: BorrowerAssessment?) -> some View {
        let isInsufficient = assessment?.readinessStatus == .insufficientData
        let isPending = assessment?.readinessStatus == .pending || (isBankLinked && !isInsufficient)

        let title: String = if isInsufficient {
            "Chưa đủ dữ liệu"
        } else if isPending {
            "Chưa tính điểm"
        } else {
            "Chưa có điểm FHS"
        }

        return VStack(alignment: .leading, spacing: BrandSpacing.md) {
            FTCard(accentColor: isInsufficient ? BrandColors.warning : (isPending ? BrandColors.info : BrandColors.borderStrong)) {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    HStack(alignment: .top, spacing: BrandSpacing.sm) {
                        Image(systemName: isInsufficient ? "exclamationmark.triangle.fill" : (isPending ? "sparkles" : "heart.text.square"))
                            .font(.title2)
                            .foregroundStyle(isInsufficient ? BrandColors.warning : (isPending ? BrandColors.green : BrandColors.warning))
                            .accessibilityHidden(true)

                        VStack(alignment: .leading, spacing: 4) {
                            Text(title)
                                .font(.headline)
                                .foregroundStyle(BrandColors.textPrimary)
                                .accessibilityIdentifier("fhs-missing-title")

                            let fallbackText: String = if isInsufficient {
                                "Dữ liệu tài chính mẫu hiện thiếu thông tin bắt buộc (như thu nhập hoặc chi tiêu thiết yếu) nên chưa thể tính điểm FHS."
                            } else if isPending {
                                "Tài khoản ngân hàng mẫu đã sẵn sàng. Bấm nút bên dưới để tính điểm sức khỏe tài chính."
                            } else {
                                "Hãy hoàn tất xác minh căn cước và liên kết tài khoản ngân hàng mẫu để tính điểm FHS."
                            }
                            let cleanInsight = assessment.map { FTDisplaySanitizer.clean($0.mockInsight) } ?? ""
                            Text(cleanInsight.isEmpty ? fallbackText : cleanInsight)
                                .font(.subheadline)
                                .foregroundStyle(BrandColors.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }

                    Divider()

                    FTKeyValueRow("Trạng thái", value: title)
                    if let readiness = assessment?.readinessStatus {
                        FTKeyValueRow("Trạng thái dữ liệu", value: readiness.labelVi)
                    }
                    if let recordedAt = assessment?.recordedAt {
                        FTKeyValueRow("Cập nhật lúc", value: FinTrustFormatters.dateTime(recordedAt))
                    }

                    if isBankLinked && !isInsufficient {
                        FTPrimaryButton(
                            appState.isCalculatingScore ? "Đang tính điểm..." : "Tính điểm sức khỏe tài chính",
                            systemImage: "sparkles",
                            isLoading: appState.isCalculatingScore,
                            isDisabled: appState.isCalculatingScore
                        ) {
                            Task { await performCalculateScore() }
                        }
                        .accessibilityIdentifier("fhs-calculate-button")
                    }
                }
            }

            FTCard {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    FTSectionHeader("Bước tiếp theo")
                    Text("Bạn vẫn có thể xem toàn bộ gói vay hiện có, đặc biệt các gói không yêu cầu điểm FHS tối thiểu.")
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

    // MARK: - Helpers & Animation (500–700 ms, Reduce Motion & VoiceOver)

    private func tierForeground(_ tier: FhsTier) -> Color {
        switch tier {
        case .good, .fair:
            return BrandColors.greenDeep
        case .average:
            return BrandColors.warning
        case .poor:
            return BrandColors.danger
        }
    }

    private func tierBackground(_ tier: FhsTier) -> Color {
        switch tier {
        case .good, .fair:
            return BrandColors.mint
        case .average:
            return BrandColors.warningSoft
        case .poor:
            return BrandColors.dangerSoft
        }
    }

    private func performCalculateScore() async {
        calculateError = nil
        statusBanner = nil
        let result = await appState.calculateFinancialHealthScore()
        switch result {
        case .success(let updated):
            if let finalScore = updated.fhs {
                if updated.alreadyCalculated == true {
                    statusBanner = "Hiển thị kết quả điểm sức khỏe tài chính đã tính trước đó cho dữ liệu hiện tại."
                }
                animateScore(to: finalScore)
                let scaleMax = finalScore > 100 ? 1000 : 100
                let tier = FhsTier(score: finalScore, scaleMax: scaleMax)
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
        guard let target = appState.assessment?.fhs else {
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
                // Ease-out cubic for natural deceleration onto server score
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

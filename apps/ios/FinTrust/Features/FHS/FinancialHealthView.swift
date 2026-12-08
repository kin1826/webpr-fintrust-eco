import SwiftUI

struct FinancialHealthView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                if appState.currentSession == nil {
                    unauthenticatedPrompt
                } else {
                    if appState.bankLinkState.status != .linked {
                        bankLinkTipCard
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
                await appState.refreshAssessment()
            }
        }
        .refreshable {
            await appState.refreshAssessment()
        }
    }

    private var unauthenticatedPrompt: some View {
        FTEmptyCard(
            title: "Đăng nhập để xem điểm FHS",
            message: "Đăng nhập tài khoản FinTrust và liên kết ngân hàng để hệ thống tổng hợp điểm sức khỏe tài chính của bạn.",
            systemImage: "heart.text.square",
            actionTitle: "Đăng nhập"
        ) {
            appState.openAuthModal(defaultToRegister: false, returnToTab: .fhs)
        }
        .accessibilityIdentifier("fhs-guest-prompt")
    }

    private var bankLinkTipCard: some View {
        FTCard(accentColor: BrandColors.green) {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                Label("Liên kết tài khoản thu nhập chính", systemImage: "building.columns.fill")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.textPrimary)

                Text("Chọn tài khoản bạn thường nhận thu nhập để hệ thống có đầy đủ dữ liệu đánh giá điểm FHS.")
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
        let tier = FhsTier(score: clampedScore, scaleMax: scaleMax)
        let maxText = scaleMax == 100 ? "100" : "1.000"
        let ratio = min(max(Double(clampedScore) / Double(scaleMax), 0), 1)

        // Emerald Score Hero Card
        VStack(alignment: .leading, spacing: BrandSpacing.md) {
            HStack(alignment: .top, spacing: BrandSpacing.xs) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Điểm sức khỏe tài chính")
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(Color.white.opacity(0.88))

                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Text("\(clampedScore)")
                            .font(.system(.largeTitle, design: .rounded).weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(Color.white)
                            .accessibilityIdentifier("fhs-score-value")
                        Text("/ \(maxText)")
                            .font(.headline.weight(.medium))
                            .foregroundStyle(Color.white.opacity(0.82))
                    }
                }
                Spacer(minLength: BrandSpacing.xs)

                Text(tier.labelVi)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(BrandColors.greenDeep)
                    .padding(.horizontal, BrandSpacing.sm)
                    .padding(.vertical, 6)
                    .background(Capsule().fill(BrandColors.mint))
            }
            .accessibilityElement(children: .combine)
            .accessibilityLabel("Điểm sức khỏe tài chính \(clampedScore) trên \(maxText), xếp loại \(tier.labelVi)")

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
                FTSectionHeader("Đánh giá tổng quan")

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
                if let readiness = assessment.readinessStatus {
                    FTKeyValueRow("Trạng thái dữ liệu", value: FTDisplaySanitizer.clean(readiness.labelVi))
                }
                FTKeyValueRow("Cập nhật lúc", value: FinTrustFormatters.dateTime(assessment.recordedAt))
            }
        }

        // Package Guidance
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                FTSectionHeader("Gợi ý theo điều kiện gói vay")
                Text("Bạn có thể tham khảo các gói vay có ngưỡng FHS từ \(clampedScore) trở xuống hoặc không yêu cầu điểm FHS tối thiểu.")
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
        let isPending = assessment?.readinessStatus == .pending

        return VStack(alignment: .leading, spacing: BrandSpacing.md) {
            FTCard(accentColor: isPending ? BrandColors.info : BrandColors.warning) {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    HStack(alignment: .top, spacing: BrandSpacing.sm) {
                        Image(systemName: isPending ? "clock.badge.checkmark" : "heart.text.square")
                            .font(.title2)
                            .foregroundStyle(isPending ? BrandColors.info : BrandColors.warning)
                            .accessibilityHidden(true)

                        VStack(alignment: .leading, spacing: 4) {
                            Text(isPending ? "Đang tính điểm FHS" : "Chưa có điểm FHS")
                                .font(.headline)
                                .foregroundStyle(BrandColors.textPrimary)
                                .accessibilityIdentifier("fhs-missing-title")

                            let fallbackText = isPending
                                ? "Hệ thống đang tổng hợp dữ liệu để tính điểm sức khỏe tài chính của bạn."
                                : "Tài khoản chưa đủ dữ liệu tài chính để tính điểm FHS. Hãy hoàn tất xác minh CCCD và liên kết tài khoản ngân hàng."
                            let cleanInsight = assessment.map { FTDisplaySanitizer.clean($0.mockInsight) } ?? ""
                            Text(cleanInsight.isEmpty ? fallbackText : cleanInsight)
                                .font(.subheadline)
                                .foregroundStyle(BrandColors.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }

                    Divider()

                    FTKeyValueRow("Điểm FHS", value: isPending ? "Đang xử lý" : "Chưa có dữ liệu")
                    if let readiness = assessment?.readinessStatus {
                        FTKeyValueRow("Trạng thái dữ liệu", value: FTDisplaySanitizer.clean(readiness.labelVi))
                    }
                    if let recordedAt = assessment?.recordedAt {
                        FTKeyValueRow("Cập nhật lúc", value: FinTrustFormatters.dateTime(recordedAt))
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

                    FTPrimaryButton("Xem danh mục gói vay", systemImage: "banknote") {
                        appState.selectedTab = .packages
                    }
                }
            }
        }
    }
}

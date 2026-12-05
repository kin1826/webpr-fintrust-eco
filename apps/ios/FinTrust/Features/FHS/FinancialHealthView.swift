import SwiftUI

struct FinancialHealthView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                DemoDataBanner(
                    modeTitle: "Sức khỏe tài chính FHS (Chỉ hiển thị điểm tổng)",
                    detail: "Người vay chỉ xem điểm tổng FHS (0–100) và trạng thái sẵn sàng dữ liệu. Điểm thành phần chỉ dành cho Admin FinTrust và đơn vị đánh giá."
                )

                if appState.currentSession != nil, appState.bankLinkState.status != .linked {
                    bankLinkTipCard
                }

                if appState.currentSession == nil {
                    unauthenticatedPrompt
                } else {
                    assessmentContent
                }
            }
            .padding(BrandSpacing.md)
        }
        .background(BrandColors.groupedBackground)
        .navigationTitle("Sức khỏe tài chính")
        .navigationBarTitleDisplayMode(dynamicTypeSize.isAccessibilitySize ? .inline : .automatic)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if let session = appState.currentSession {
                    Button {
                        appState.selectedTab = .account
                    } label: {
                        Text(session.displayName)
                            .font(.caption.weight(.semibold))
                            .lineLimit(1)
                    }
                    .accessibilityLabel("Tài khoản hiện tại: \(session.displayName)")
                }
            }
        }
        .task(id: "\(appState.selectedTab.hashValue)-\(appState.currentSession?.userId ?? "none")") {
            if appState.selectedTab == .fhs, appState.currentSession != nil {
                await appState.refreshAssessment()
            }
        }
        .refreshable {
            await appState.refreshAssessment()
        }
    }

    private var bankLinkTipCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                Label("Gợi ý liên kết tài khoản thu nhập", systemImage: "building.columns")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.navy)
                Text("Hãy chọn tài khoản chính mà bạn thường nhận thu nhập qua. Nếu lịch sử giao dịch đầy đủ hơn, kết quả đánh giá có thể thuận lợi hơn.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                NavigationLink("Đi tới liên kết ngân hàng demo") {
                    BankLinkView()
                }
                .font(.caption.weight(.semibold))
                .tint(BrandColors.green)
            }
        }
    }

    private var unauthenticatedPrompt: some View {
        FinTrustEmptyView(
            title: "Chưa đăng nhập tài khoản Borrower",
            message: "Đăng nhập bằng Gmail và mật khẩu FinTrust ở tab Tài khoản để xem chỉ số sức khỏe tài chính FHS.",
            systemImage: "person.crop.circle.badge.exclamationmark",
            actionTitle: "Đi tới đăng nhập"
        ) {
            appState.selectedTab = .account
        }
    }

    @ViewBuilder
    private var assessmentContent: some View {
        switch appState.assessmentPhase {
        case .idle, .loading:
            FinTrustLoadingView("Đang tải chỉ số sức khỏe tài chính...")

        case .failed(let message):
            FinTrustErrorView(
                title: "Không tải được chỉ số FHS",
                message: message,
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
        let tierBadge = badge(for: tier)

        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                scoreHeader(clampedScore: clampedScore, scaleMax: scaleMax, badge: tierBadge)

                ProgressView(value: Double(clampedScore), total: Double(scaleMax))
                    .tint(tierColor(tier))
                    .scaleEffect(x: 1, y: 1.6, anchor: .center)
                    .accessibilityLabel("Thang điểm FHS \(clampedScore) trên \(scaleMax)")

                HStack {
                    Text("0")
                        .font(.caption)
                        .monospacedDigit()
                        .foregroundStyle(.secondary)
                    Spacer()
                    Text(scaleMax == 100 ? "50" : "550")
                        .font(.caption)
                        .monospacedDigit()
                        .foregroundStyle(.secondary)
                    Spacer()
                    Text(scaleMax == 100 ? "100" : "1.000")
                        .font(.caption)
                        .monospacedDigit()
                        .foregroundStyle(.secondary)
                }
                .accessibilityHidden(true)

                Divider()

                KeyValueRow("Tài khoản", value: appState.currentSession?.displayName ?? "—")
                if let readiness = assessment.readinessStatus {
                    KeyValueRow("Mức sẵn sàng dữ liệu", value: readiness.labelVi)
                }
                KeyValueRow("Cập nhật lúc", value: FinTrustFormatters.dateTime(assessment.recordedAt))
            }
        }

        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                Label("Nhận xét mô phỏng", systemImage: "text.bubble")
                    .font(.headline)
                    .foregroundStyle(BrandColors.navy)
                Text(assessment.mockInsight)
                    .font(.subheadline)
                    .foregroundStyle(.primary)
                Text("Nguồn: Fixture đánh giá giả lập từ API FinTrust.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }

        packageGuidanceCard(score: clampedScore)
    }

    @ViewBuilder
    private func scoreHeader(clampedScore: Int, scaleMax: Int, badge: StatusBadge) -> some View {
        let maxText = scaleMax == 100 ? "100" : "1.000"
        if dynamicTypeSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                Text("Điểm FHS giả lập")
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(.secondary)
                Text("\(clampedScore) / \(maxText)")
                    .font(.largeTitle.weight(.bold))
                    .monospacedDigit()
                    .foregroundStyle(BrandColors.navy)
                badge
            }
            .accessibilityElement(children: .combine)
        } else {
            HStack(alignment: .top, spacing: BrandSpacing.sm) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Điểm FHS giả lập")
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(.secondary)
                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Text("\(clampedScore)")
                            .font(.system(.largeTitle, design: .rounded).weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(BrandColors.navy)
                        Text("/ \(maxText)")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(.secondary)
                    }
                }
                Spacer(minLength: BrandSpacing.xs)
                badge
            }
        }
    }

    private func missingAssessmentView(assessment: BorrowerAssessment?) -> some View {
        let isPending = assessment?.readinessStatus == .pending
        return VStack(alignment: .leading, spacing: BrandSpacing.md) {
            FinTrustCard {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    HStack(alignment: .top, spacing: BrandSpacing.sm) {
                        Image(systemName: isPending ? "clock.badge.checkmark" : "questionmark.circle.fill")
                            .font(.title2)
                            .foregroundStyle(isPending ? BrandColors.info : BrandColors.warning)
                            .accessibilityHidden(true)

                        VStack(alignment: .leading, spacing: 4) {
                            Text(isPending ? "Đang chờ tính điểm FHS" : "Thiếu thông tin điểm FHS")
                                .font(.headline)
                                .foregroundStyle(BrandColors.navy)
                            Text(
                                assessment?.mockInsight
                                    ?? (isPending
                                        ? "Hệ thống đang chờ tính điểm tổng FHS theo bảng quy đổi đã duyệt. Ứng dụng không tự tính điểm cục bộ."
                                        : "Tài khoản mẫu này chưa có điểm đánh giá sức khỏe tài chính.")
                            )
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                        }

                        Spacer(minLength: 0)
                    }

                    Divider()

                    KeyValueRow("Điểm FHS", value: isPending ? "Chờ API trả kết quả" : "Chưa có dữ liệu")
                    if let readiness = assessment?.readinessStatus {
                        KeyValueRow("Mức sẵn sàng dữ liệu", value: readiness.labelVi)
                    }
                    if let recordedAt = assessment?.recordedAt {
                        KeyValueRow("Thời điểm kiểm tra", value: FinTrustFormatters.dateTime(recordedAt))
                    }
                    KeyValueRow("Trạng thái nhãn", value: "Dữ liệu giả lập")
                }
            }

            FinTrustCard {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    Text("Hướng tiếp theo")
                        .font(.headline)
                        .foregroundStyle(BrandColors.navy)
                    Text("Bạn vẫn có thể xem toàn bộ gói vay công khai, đặc biệt các gói không yêu cầu điểm FHS tối thiểu, và nộp hồ sơ mẫu để tổ chức xem xét.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)

                    FinTrustPrimaryButton("Xem gói vay công khai", systemImage: "banknote") {
                        appState.selectedTab = .packages
                    }
                }
            }
        }
    }

    private func packageGuidanceCard(score: Int) -> some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                Text("Gợi ý theo điều kiện gói vay")
                    .font(.headline)
                    .foregroundStyle(BrandColors.navy)
                Text("Các gói vay công khai có ngưỡng FHS tối thiểu từ \(score) trở xuống (hoặc không yêu cầu FHS) đều phù hợp để bạn tham khảo và gửi hồ sơ mẫu.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)

                FinTrustPrimaryButton("Chọn gói vay phù hợp", systemImage: "arrow.right.circle.fill") {
                    appState.selectedTab = .packages
                }
            }
        }
    }

    private func badge(for tier: FhsTier) -> StatusBadge {
        switch tier {
        case .good:
            return StatusBadge(
                label: tier.labelVi,
                systemImage: "checkmark.seal.fill",
                foreground: BrandColors.success,
                background: BrandColors.successSoft
            )
        case .fair:
            return StatusBadge(
                label: tier.labelVi,
                systemImage: "chart.bar.fill",
                foreground: BrandColors.info,
                background: BrandColors.infoSoft
            )
        case .needsAttention:
            return StatusBadge(
                label: tier.labelVi,
                systemImage: "exclamationmark.circle.fill",
                foreground: BrandColors.warning,
                background: BrandColors.warningSoft
            )
        }
    }

    private func tierColor(_ tier: FhsTier) -> Color {
        switch tier {
        case .good: return BrandColors.success
        case .fair: return BrandColors.info
        case .needsAttention: return BrandColors.warning
        }
    }
}

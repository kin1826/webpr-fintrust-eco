import SwiftUI

struct MyApplicationsView: View {
    @Environment(AppState.self) private var appState
    @State private var totalDisbursedVnd: Int?

    private var actionRequiredApp: BorrowerApplication? {
        guard let session = appState.currentSession else { return nil }
        return appState.allApplications
            .filter { $0.borrowerUserId == session.userId }
            .first { $0.status == .awaitingTermsAcceptance || $0.status == .needsMoreInfo }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                if appState.currentSession == nil {
                    unauthenticatedPrompt
                } else {
                    if let actionApp = actionRequiredApp {
                        actionRequiredBanner(actionApp)
                    }

                    if let totalDisbursedVnd, totalDisbursedVnd > 0 {
                        disbursedSummaryCard(totalDisbursedVnd)
                    }

                    statusFilterBar

                    applicationsContent
                }
            }
            .frame(maxWidth: 640)
            .padding(.horizontal, BrandSpacing.md)
            .padding(.top, BrandSpacing.sm)
            .padding(.bottom, BrandSpacing.lg)
            .frame(maxWidth: .infinity)
        }
        .background(BrandColors.canvas)
        .navigationTitle("Hồ sơ")
        .navigationBarTitleDisplayMode(.large)
        .task(id: appState.currentSession?.userId) {
            totalDisbursedVnd = nil
            totalDisbursedVnd = await appState.fetchDisbursementTotal()
        }
        .onChange(of: appState.allApplications.filter { $0.status == .disbursed }.count) { _, _ in
            Task { totalDisbursedVnd = await appState.fetchDisbursementTotal() }
        }
        .task(id: appState.selectedTab) {
            if !appState.isPreview, appState.selectedTab == .applications {
                await appState.refreshApplications()
            }
        }
        .refreshable {
            await appState.refreshApplications()
            totalDisbursedVnd = await appState.fetchDisbursementTotal()
        }
    }

    private var unauthenticatedPrompt: some View {
        FTEmptyCard(
            title: "Đăng nhập để theo dõi hồ sơ",
            message: "Đăng nhập tài khoản FinTrust để xem tiến độ xét duyệt, xác nhận điều khoản và quản lý các hồ sơ vay của bạn.",
            systemImage: "doc.text.magnifyingglass",
            actionTitle: "Đăng nhập"
        ) {
            appState.openAuthModal(defaultToRegister: false, returnToTab: .applications)
        }
        .accessibilityIdentifier("applications-guest-prompt")
    }

    private func actionRequiredBanner(_ application: BorrowerApplication) -> some View {
        let isTerms = application.status == .awaitingTermsAcceptance
        let cleanPkg = FTDisplaySanitizer.cleanPackageName(application.packageName)

        return NavigationLink(value: application) {
            FTCard(accentColor: BrandColors.warning, borderColor: BrandColors.warningBorder) {
                HStack(alignment: .center, spacing: BrandSpacing.sm) {
                    VStack(alignment: .leading, spacing: 4) {
                        Label(
                            isTerms ? "Cần xác nhận điều khoản" : "Cần bổ sung thông tin",
                            systemImage: isTerms ? "signature" : "exclamationmark.bubble.fill"
                        )
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(BrandColors.warning)

                        Text(cleanPkg)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(BrandColors.textPrimary)
                            .fixedSize(horizontal: false, vertical: true)

                        Text(
                            isTerms
                                ? "Ngân hàng đã gửi điều khoản khoản vay. Mở hồ sơ để xem và xác nhận."
                                : "Mở chi tiết hồ sơ để xem yêu cầu bổ sung mới nhất."
                        )
                        .font(.caption)
                        .foregroundStyle(BrandColors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                    }

                    Spacer(minLength: BrandSpacing.xs)

                    Image(systemName: "chevron.right")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(BrandColors.warning)
                        .accessibilityHidden(true)
                }
            }
        }
        .buttonStyle(.plain)
    }

    private func disbursedSummaryCard(_ amount: Int) -> some View {
        FTCard(accentColor: BrandColors.green) {
            FTKeyValueRow(
                "Tổng đã giải ngân",
                value: FinTrustFormatters.vnd(amount),
                emphasize: true,
                valueColor: BrandColors.greenDeep
            )
        }
        .accessibilityIdentifier("applications-total-disbursed")
    }

    private var statusFilterBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: BrandSpacing.xs) {
                FTFilterChip("Tất cả", isSelected: appState.selectedApplicationStatus == nil) {
                    appState.selectedApplicationStatus = nil
                }

                ForEach([
                    ApplicationStatus.awaitingTermsAcceptance,
                    .waitingFinTrustAdmin,
                    .pendingBankConfirmation,
                    .disbursed,
                    .submitted,
                    .analyzing,
                    .finTrustDeclined,
                    .bankDeclined
                ], id: \.self) { status in
                    FTFilterChip(
                        FTDisplaySanitizer.clean(status.labelVi),
                        isSelected: appState.selectedApplicationStatus == status
                    ) {
                        appState.selectedApplicationStatus = (appState.selectedApplicationStatus == status) ? nil : status
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var applicationsContent: some View {
        switch appState.applicationsPhase {
        case .loading where appState.currentBorrowerApplications.isEmpty:
            FTLoadingCard("Đang tải danh sách hồ sơ...")

        case .failed(let message) where appState.currentBorrowerApplications.isEmpty:
            FTErrorCard(
                title: "Không tải được danh sách hồ sơ",
                message: FTDisplaySanitizer.clean(message),
                retryTitle: "Thử lại"
            ) {
                Task {
                    if appState.previewApplicationsMode == .networkError {
                        appState.previewApplicationsMode = .normal
                    }
                    await appState.refreshApplications()
                }
            }

        default:
            let items = appState.previewApplicationsMode == .empty ? [] : appState.currentBorrowerApplications
            if items.isEmpty {
                let isFiltered = appState.selectedApplicationStatus != nil
                FTEmptyCard(
                    title: isFiltered ? "Không có hồ sơ theo trạng thái này" : "Bạn chưa có hồ sơ vay nào",
                    message: isFiltered
                        ? "Thử bỏ bộ lọc trạng thái để xem toàn bộ hồ sơ của bạn."
                        : "Khám phá danh mục gói vay để ước tính khoản trả và nộp hồ sơ đầu tiên.",
                    systemImage: "doc.text",
                    actionTitle: isFiltered ? "Xem tất cả" : "Khám phá gói vay"
                ) {
                    if isFiltered {
                        appState.selectedApplicationStatus = nil
                    } else if appState.previewApplicationsMode == .empty {
                        appState.previewApplicationsMode = .normal
                        Task { await appState.refreshApplications() }
                    } else {
                        appState.selectedTab = .packages
                    }
                }
            } else {
                LazyVStack(spacing: BrandSpacing.sm) {
                    ForEach(items) { application in
                        NavigationLink(value: application) {
                            ApplicationRowCard(application: application)
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("application-row-\(application.id)")
                    }
                }
            }
        }
    }
}

private struct ApplicationRowCard: View {
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    let application: BorrowerApplication

    private var cleanPackageName: String {
        FTDisplaySanitizer.cleanPackageName(application.packageName)
    }

    private var cleanOrgName: String? {
        FTDisplaySanitizer.cleanOrganization(application.organizationName)
    }

    private var effectiveStatusBadge: StatusBadge {
        if let disbursement = application.disbursement {
            return StatusBadge.disbursement(disbursement.status)
        }
        return StatusBadge.application(application.status)
    }

    var body: some View {
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .top, spacing: BrandSpacing.xs) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(cleanPackageName)
                            .font(.headline)
                            .foregroundStyle(BrandColors.textPrimary)
                            .fixedSize(horizontal: false, vertical: true)
                            .multilineTextAlignment(.leading)

                        if let cleanOrgName {
                            Text(cleanOrgName)
                                .font(.subheadline)
                                .foregroundStyle(BrandColors.textSecondary)
                        }
                    }

                    Spacer(minLength: BrandSpacing.xs)

                    Image(systemName: "chevron.right")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(BrandColors.green)
                        .padding(.top, 4)
                        .accessibilityHidden(true)
                }

                HStack(spacing: BrandSpacing.xs) {
                    effectiveStatusBadge
                    Spacer(minLength: 0)
                }

                Divider()

                let metricsLayout = dynamicTypeSize.isAccessibilitySize
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: BrandSpacing.xs))
                    : AnyLayout(HStackLayout(alignment: .top, spacing: BrandSpacing.sm))

                metricsLayout {
                    FTMetricCell(
                        label: "Số tiền đề nghị",
                        value: FinTrustFormatters.vnd(application.requestedAmountVnd),
                        accent: BrandColors.greenDeep
                    )
                    FTMetricCell(
                        label: "Kỳ hạn · Lãi suất",
                        value: "\(application.termMonths) tháng · \(FinTrustFormatters.annualRatePercent(fromBps: application.termsSnapshot.annualRateBps))"
                    )
                }

                if let publicReason = application.publicReason, !publicReason.isEmpty {
                    let cleanReason = FTDisplaySanitizer.clean(publicReason)
                    if !cleanReason.isEmpty {
                        Text(cleanReason)
                            .font(.caption)
                            .foregroundStyle(
                                application.status == .finTrustDeclined || application.status == .bankDeclined
                                    ? BrandColors.danger
                                    : BrandColors.textSecondary
                            )
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }

                Text("Nộp lúc \(FinTrustFormatters.dateTime(application.submittedAt))")
                    .font(.caption)
                    .foregroundStyle(BrandColors.textMuted)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

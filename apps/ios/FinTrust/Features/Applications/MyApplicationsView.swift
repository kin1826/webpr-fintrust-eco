import SwiftUI

struct MyApplicationsView: View {
    @Environment(AppState.self) private var appState
    @State private var totalDisbursedVnd: Int?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                DemoDataBanner(
                    modeTitle: "Hồ sơ của tôi",
                    detail: "Theo dõi trạng thái và snapshot điều khoản tại thời điểm gửi. Kéo xuống để làm mới."
                )

                if appState.currentSession == nil {
                    unauthenticatedPrompt
                } else {
                    if let totalDisbursedVnd {
                        FinTrustCard {
                            KeyValueRow("Tổng đã giải ngân mô phỏng", value: FinTrustFormatters.vnd(totalDisbursedVnd), emphasize: true)
                        }
                    }
                    statusFilterBar
                    applicationsContent
                }
            }
            .padding(BrandSpacing.md)
        }
        .background(BrandColors.groupedBackground)
        .navigationTitle("Hồ sơ của tôi")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if let session = appState.currentSession {
                    Button {
                        appState.selectedTab = .account
                    } label: {
                        Text(session.displayName)
                            .font(.caption.weight(.semibold))
                    }
                    .accessibilityLabel("Tài khoản hiện tại: \(session.displayName)")
                }
            }
        }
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
        FinTrustEmptyView(
            title: "Chưa đăng nhập tài khoản Borrower",
            message: "Đăng nhập bằng Gmail và mật khẩu FinTrust ở tab Tài khoản để xem danh sách đơn vay đã gửi.",
            systemImage: "person.crop.circle.badge.exclamationmark",
            actionTitle: "Đi tới đăng nhập"
        ) {
            appState.selectedTab = .account
        }
    }

    private var statusFilterBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            FinTrustGlassChipGroup(spacing: BrandSpacing.xs) {
                FinTrustFilterChip("Tất cả", isSelected: appState.selectedApplicationStatus == nil) {
                    appState.selectedApplicationStatus = nil
                }

                ForEach([
                    ApplicationStatus.submitted,
                    .analyzing,
                    .waitingFinTrustAdmin,
                    .finTrustDeclined,
                    .pendingBankConfirmation,
                    .bankDeclined,
                    .disbursed
                ], id: \.self) { status in
                    FinTrustFilterChip(
                        status.labelVi,
                        isSelected: appState.selectedApplicationStatus == status
                    ) {
                        if appState.selectedApplicationStatus == status {
                            appState.selectedApplicationStatus = nil
                        } else {
                            appState.selectedApplicationStatus = status
                        }
                    }
                }
            }
            .padding(.vertical, 2)
        }
    }

    @ViewBuilder
    private var applicationsContent: some View {
        switch appState.applicationsPhase {
        case .loading:
            FinTrustLoadingView("Đang tải danh sách hồ sơ...")

        case .failed(let message):
            FinTrustErrorView(
                title: "Không tải được hồ sơ",
                message: message,
                retryTitle: "Thử lại"
            ) {
                Task {
                    if appState.previewApplicationsMode == .networkError {
                        appState.previewApplicationsMode = .normal
                    }
                    await appState.refreshApplications()
                }
            }

        case .idle, .loaded:
            let items = appState.previewApplicationsMode == .empty ? [] : appState.currentBorrowerApplications
            if items.isEmpty {
                let isFiltered = appState.selectedApplicationStatus != nil
                FinTrustEmptyView(
                    title: isFiltered ? "Không có hồ sơ theo trạng thái này" : "Bạn chưa có hồ sơ vay nào",
                    message: isFiltered
                        ? "Thử bỏ bộ lọc trạng thái để xem toàn bộ hồ sơ của bạn."
                        : "Tìm gói vay phù hợp ở tab Gói vay để gửi hồ sơ mẫu đầu tiên.",
                    systemImage: "doc.text.magnifyingglass",
                    actionTitle: isFiltered ? "Xem tất cả" : "Tìm gói vay"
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

    var body: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .top, spacing: BrandSpacing.xs) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(application.id)
                            .font(.caption.weight(.bold))
                            .monospaced()
                            .foregroundStyle(BrandColors.green)
                        Text(application.packageName)
                            .font(.headline)
                            .foregroundStyle(BrandColors.navy)
                            .multilineTextAlignment(.leading)
                        Text(application.organizationName ?? "Tổ chức demo")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }

                    Spacer(minLength: BrandSpacing.xs)

                    VStack(alignment: .trailing, spacing: 4) {
                        StatusBadge.application(application.status)
                        if let disbursement = application.disbursement {
                            StatusBadge.disbursement(disbursement.status)
                        }
                    }
                }

                Divider()

                if dynamicTypeSize.isAccessibilitySize {
                    VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                        KeyValueRow("Số tiền đề nghị", value: FinTrustFormatters.vnd(application.requestedAmountVnd), emphasize: true)
                        KeyValueRow(
                            "Kỳ hạn • Lãi snapshot",
                            value: "\(application.termMonths) tháng • \(FinTrustFormatters.annualRatePercent(fromBps: application.termsSnapshot.annualRateBps))"
                        )
                    }
                } else {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Số tiền đề nghị")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                            Text(FinTrustFormatters.vnd(application.requestedAmountVnd))
                                .font(.subheadline.weight(.semibold))
                                .monospacedDigit()
                                .foregroundStyle(BrandColors.navy)
                        }

                        Spacer()

                        VStack(alignment: .trailing, spacing: 2) {
                            Text("Kỳ hạn • Lãi snapshot")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                            Text("\(application.termMonths) tháng • \(FinTrustFormatters.annualRatePercent(fromBps: application.termsSnapshot.annualRateBps))")
                                .font(.subheadline.weight(.medium))
                                .monospacedDigit()
                        }
                    }
                }

                if let versionId = application.packageVersionId {
                    Text("Phiên bản gói: \(versionId)")
                        .font(.caption2)
                        .monospaced()
                        .foregroundStyle(.secondary)
                }

                if let publicReason = application.publicReason, !publicReason.isEmpty {
                    Text(publicReason)
                        .font(.caption)
                        .foregroundStyle(application.status == .finTrustDeclined || application.status == .bankDeclined ? BrandColors.danger : .secondary)
                        .lineLimit(2)
                }

                Text("Ngày gửi: \(FinTrustFormatters.dateTime(application.submittedAt))")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
    }
}


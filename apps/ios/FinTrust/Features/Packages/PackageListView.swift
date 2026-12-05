import SwiftUI

struct PackageListView: View {
    @Environment(AppState.self) private var appState

    var body: some View {
        @Bindable var state = appState

        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                DemoDataBanner(
                    modeTitle: "Danh mục gói vay công khai",
                    detail: "Hiển thị dữ liệu giả lập theo hợp đồng PublicPackage. Chọn gói để ước tính khoản trả hoặc gửi hồ sơ."
                )

                if appState.currentSession != nil && !appState.isEligibleToSubmit {
                    readinessPromptBanner
                }

                filterAndSortBar

                contentSection
            }
            .padding(BrandSpacing.md)
        }
        .background(BrandColors.groupedBackground)
        .navigationTitle("Gói vay")
        .searchable(text: $state.searchText, prompt: "Tìm gói vay hoặc tổ chức...")
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                accountStatusPill
            }

            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Picker("Sắp xếp", selection: $state.sortOption) {
                        ForEach(PackageSortOption.allCases) { option in
                            Text(option.labelVi).tag(option)
                        }
                    }
                } label: {
                    Label("Sắp xếp", systemImage: "arrow.up.arrow.down")
                }
                .accessibilityLabel("Sắp xếp danh sách gói vay")
            }
        }
        .task(id: appState.selectedTab) {
            if !appState.isPreview, appState.selectedTab == .packages {
                await appState.refreshPackages()
            }
        }
        .refreshable {
            await appState.refreshPackages()
        }
    }

    private var readinessPromptBanner: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                Label("Bạn có thể xem gói vay trước khi xác minh", systemImage: "info.circle")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.navy)
                Text("Khi muốn nộp hồ sơ, hãy hoàn tất xác minh căn cước giả lập và liên kết ngân hàng demo trong tab Tài khoản.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Button("Mở hoàn thiện hồ sơ") {
                    appState.selectedTab = .account
                }
                .font(.caption.weight(.semibold))
                .tint(BrandColors.green)
            }
        }
    }

    private var accountStatusPill: some View {
        Button {
            appState.selectedTab = .account
        } label: {
            HStack(spacing: 4) {
                Image(systemName: appState.currentSession == nil ? "person.crop.circle.badge.questionmark" : "person.crop.circle.fill")
                Text(appState.currentSession?.displayName ?? "Đăng nhập")
                    .font(.caption.weight(.semibold))
                    .lineLimit(1)
            }
        }
        .accessibilityLabel(
            appState.currentSession.map { "Tài khoản đang đăng nhập: \($0.displayName)" } ?? "Chưa đăng nhập tài khoản Borrower"
        )
    }

    private var filterAndSortBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            FinTrustGlassChipGroup(spacing: BrandSpacing.xs) {
                FinTrustFilterChip("Tất cả", isSelected: appState.selectedOrgId == nil) {
                    appState.selectedOrgId = nil
                }

                ForEach(appState.availableOrganizations) { org in
                    FinTrustFilterChip(
                        org.name,
                        systemImage: org.kind == .bank ? "building.columns" : "building.2",
                        isSelected: appState.selectedOrgId == org.id
                    ) {
                        if appState.selectedOrgId == org.id {
                            appState.selectedOrgId = nil
                        } else {
                            appState.selectedOrgId = org.id
                        }
                    }
                }
            }
            .padding(.vertical, 2)
        }
    }

    @ViewBuilder
    private var contentSection: some View {
        switch appState.packagesPhase {
        case .loading:
            FinTrustLoadingView("Đang tải danh sách gói vay công khai...")

        case .failed(let message):
            FinTrustErrorView(
                title: "Không tải được gói vay",
                message: message,
                retryTitle: "Thử lại"
            ) {
                Task {
                    if appState.previewPackagesMode == .networkError {
                        appState.previewPackagesMode = .normal
                    }
                    await appState.refreshPackages()
                }
            }

        case .idle, .loaded:
            let results = appState.filteredPackages
            if results.isEmpty {
                let hasActiveFilters = !appState.searchText.isEmpty || appState.selectedOrgId != nil
                FinTrustEmptyView(
                    title: hasActiveFilters ? "Không tìm thấy gói vay phù hợp" : "Chưa có gói vay công khai",
                    message: hasActiveFilters
                        ? "Thử đổi từ khóa hoặc xóa bộ lọc tổ chức để xem toàn bộ gói vay đang mở."
                        : "Danh mục gói vay hiện đang trống trong chế độ xem trước.",
                    systemImage: hasActiveFilters ? "magnifyingglass" : "tray",
                    actionTitle: hasActiveFilters ? "Xóa bộ lọc" : "Tải lại dữ liệu mẫu"
                ) {
                    if hasActiveFilters {
                        appState.resetFilters()
                    } else {
                        appState.previewPackagesMode = .normal
                        Task { await appState.refreshPackages() }
                    }
                }
            } else {
                LazyVStack(spacing: BrandSpacing.sm) {
                    ForEach(results) { pkg in
                        NavigationLink(value: pkg) {
                            PackageRowCard(package: pkg)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
    }
}

extension PackageListView {
    @ViewBuilder
    static func destination(for package: PublicPackage) -> some View {
        PackageDetailView(package: package)
    }
}

private struct PackageRowCard: View {
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    let package: PublicPackage

    var body: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .top, spacing: BrandSpacing.xs) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(package.organization.name)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(BrandColors.green)
                        Text(package.name)
                            .font(.headline)
                            .foregroundStyle(BrandColors.navy)
                            .multilineTextAlignment(.leading)
                    }

                    Spacer(minLength: BrandSpacing.xs)

                    StatusBadge.availability(isOpen: true)
                }

                Text(package.description)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 2)
                    .multilineTextAlignment(.leading)

                Divider()

                if dynamicTypeSize.isAccessibilitySize {
                    VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                        KeyValueRow(
                            "Lãi suất",
                            value: FinTrustFormatters.annualRatePercent(fromBps: package.terms.annualRateBps),
                            emphasize: true
                        )
                        KeyValueRow(
                            "Hạn mức",
                            value: "\(FinTrustFormatters.compactMillionVnd(package.terms.minAmountVnd)) – \(FinTrustFormatters.compactMillionVnd(package.terms.maxAmountVnd))"
                        )
                        KeyValueRow(
                            "Kỳ hạn",
                            value: "\(package.terms.minTermMonths)–\(package.terms.maxTermMonths) tháng"
                        )
                    }
                } else {
                    HStack(spacing: BrandSpacing.md) {
                        metricBlock(
                            title: "Lãi suất",
                            value: FinTrustFormatters.annualRatePercent(fromBps: package.terms.annualRateBps)
                        )
                        metricBlock(
                            title: "Hạn mức",
                            value: "\(FinTrustFormatters.compactMillionVnd(package.terms.minAmountVnd)) – \(FinTrustFormatters.compactMillionVnd(package.terms.maxAmountVnd))"
                        )
                        metricBlock(
                            title: "Kỳ hạn",
                            value: "\(package.terms.minTermMonths)–\(package.terms.maxTermMonths) tháng"
                        )
                    }
                }

                if let minFhs = package.terms.minFhs {
                    HStack(spacing: BrandSpacing.xxs) {
                        Image(systemName: "shield.lefthalf.filled")
                            .font(.caption)
                            .foregroundStyle(BrandColors.info)
                            .accessibilityHidden(true)
                        Text("FHS tối thiểu (mẫu): \(minFhs)")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
            }
        }
    }

    private func metricBlock(title: String, value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title)
                .font(.caption)
                .foregroundStyle(.secondary)
            Text(value)
                .font(.subheadline.weight(.semibold))
                .monospacedDigit()
                .foregroundStyle(BrandColors.navy)
                .lineLimit(1)
                .minimumScaleFactor(0.85)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}


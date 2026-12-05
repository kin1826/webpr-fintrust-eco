import SwiftUI

struct PackageListView: View {
    @Environment(AppState.self) private var appState

    var body: some View {
        @Bindable var state = appState

        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                DemoDataBanner(
                    modeTitle: appState.isPreview
                        ? "Sàn gói vay công khai (Fixture v0.2)"
                        : "Sàn gói vay công khai (Catalog v2)",
                    detail: appState.isPreview
                        ? "Hiển thị dữ liệu giả lập theo hợp đồng gói vay v0.2. Khách và Người vay đều có thể tìm, lọc, xem chi tiết và chọn gói."
                        : "Chỉ hiển thị phiên bản gói vay đã công bố từ tổ chức đang hoạt động. Khách và Người vay đều có thể tìm, lọc và chọn gói."
                )

                if let selected = appState.selectedPackage {
                    selectedPackageBanner(selected)
                }

                filterAndSortBar

                contentSection
            }
            .padding(BrandSpacing.md)
        }
        .background(BrandColors.groupedBackground)
        .navigationTitle("Gói vay")
        .searchable(text: $state.searchText, prompt: "Tìm tên gói, mã gói, phiên bản hoặc tổ chức...")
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

    private func selectedPackageBanner(_ package: PublicPackage) -> some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                HStack {
                    Label("Gói vay đang chọn", systemImage: "checkmark.seal.fill")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(BrandColors.green)
                    Spacer()
                    Button("Bỏ chọn") {
                        appState.clearSelectedPackage()
                    }
                    .font(.caption.weight(.semibold))
                    .accessibilityIdentifier("clear-selected-package-button")
                }

                Text(package.name)
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(BrandColors.navy)

                Text("Mã gói: \(package.id) • Phiên bản: \(package.packageVersionId)")
                    .font(.caption2)
                    .monospaced()
                    .foregroundStyle(.secondary)

                Text("Lượt hiện tại dừng ở xem và chọn gói; bước nộp hồ sơ sẽ mở ở Phase 06.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
        .accessibilityIdentifier("selected-package-banner")
    }

    private var accountStatusPill: some View {
        Button {
            appState.selectedTab = .account
        } label: {
            HStack(spacing: 4) {
                Image(systemName: appState.currentSession == nil ? "person.crop.circle.badge.questionmark" : "person.crop.circle.fill")
                Text(appState.currentSession?.displayName ?? "Khách")
                    .font(.caption.weight(.semibold))
                    .lineLimit(1)
            }
        }
        .accessibilityLabel(
            appState.currentSession.map { "Tài khoản đang đăng nhập: \($0.displayName)" } ?? "Đang xem với vai trò Khách. Chạm để mở tab Tài khoản."
        )
    }

    private var filterAndSortBar: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.xs) {
            ScrollView(.horizontal, showsIndicators: false) {
                FinTrustGlassChipGroup(spacing: BrandSpacing.xs) {
                    FinTrustFilterChip("Tất cả tổ chức", isSelected: appState.selectedOrgId == nil) {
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

            ScrollView(.horizontal, showsIndicators: false) {
                FinTrustGlassChipGroup(spacing: BrandSpacing.xs) {
                    FinTrustFilterChip("Mọi phương thức", isSelected: appState.selectedRepaymentMethod == nil) {
                        appState.selectedRepaymentMethod = nil
                    }

                    ForEach(RepaymentMethod.allCases) { method in
                        FinTrustFilterChip(
                            method.shortLabelVi,
                            systemImage: method == .amortizedFixed ? "equal.circle" : "chart.line.downtrend.xyaxis",
                            isSelected: appState.selectedRepaymentMethod == method
                        ) {
                            if appState.selectedRepaymentMethod == method {
                                appState.selectedRepaymentMethod = nil
                            } else {
                                appState.selectedRepaymentMethod = method
                            }
                        }
                        .accessibilityIdentifier("filter-repayment-\(method.rawValue)")
                    }
                }
                .padding(.vertical, 2)
            }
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
                let hasActiveFilters = !appState.searchText.isEmpty
                    || appState.selectedOrgId != nil
                    || appState.selectedRepaymentMethod != nil
                FinTrustEmptyView(
                    title: hasActiveFilters ? "Không tìm thấy gói vay phù hợp" : "Chưa có gói vay công khai",
                    message: hasActiveFilters
                        ? "Thử đổi từ khóa hoặc xóa bộ lọc để xem toàn bộ gói vay đang công bố."
                        : (appState.isPreview
                            ? "Danh mục gói vay hiện đang trống trong chế độ xem trước."
                            : "Hiện chưa có phiên bản gói vay nào được công bố công khai từ tổ chức hoạt động."),
                    systemImage: hasActiveFilters ? "magnifyingglass" : "tray",
                    actionTitle: hasActiveFilters ? "Xóa bộ lọc" : "Tải lại"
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
                        let isSelected = appState.selectedPackage?.id == pkg.id
                            && appState.selectedPackage?.packageVersionId == pkg.packageVersionId
                        NavigationLink(value: pkg) {
                            PackageRowCard(package: pkg, isSelected: isSelected)
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("package-row-\(pkg.id)")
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
    let isSelected: Bool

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

                    if isSelected {
                        StatusBadge(
                            label: "Đã chọn",
                            systemImage: "checkmark.seal.fill",
                            foreground: BrandColors.success,
                            background: BrandColors.successSoft
                        )
                    } else {
                        StatusBadge.availability(isOpen: true)
                    }
                }

                if !package.description.isEmpty {
                    Text(package.description)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 2)
                        .multilineTextAlignment(.leading)
                }

                HStack(spacing: BrandSpacing.xs) {
                    Text("ID: \(package.id)")
                        .font(.caption2)
                        .monospaced()
                        .foregroundStyle(.secondary)
                    Text("•")
                        .font(.caption2)
                        .foregroundStyle(.tertiary)
                    Text("Ver: \(package.packageVersionId)")
                        .font(.caption2)
                        .monospaced()
                        .foregroundStyle(.secondary)
                }
                .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 1)

                Divider()

                if dynamicTypeSize.isAccessibilitySize {
                    VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                        KeyValueRow(
                            "Lãi suất",
                            value: FinTrustFormatters.annualRatePercent(package.terms.annualInterestPct),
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
                        KeyValueRow(
                            "Phương thức",
                            value: package.terms.repaymentMethod.shortLabelVi
                        )
                    }
                } else {
                    HStack(spacing: BrandSpacing.md) {
                        metricBlock(
                            title: "Lãi suất",
                            value: FinTrustFormatters.annualRatePercent(package.terms.annualInterestPct)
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

                HStack(spacing: BrandSpacing.sm) {
                    Label(package.terms.repaymentMethod.shortLabelVi, systemImage: "calendar.badge.clock")
                        .font(.caption)
                        .foregroundStyle(.secondary)

                    if let minFhs = package.terms.minFhs {
                        Label("FHS ≥ \(minFhs)", systemImage: "shield.lefthalf.filled")
                            .font(.caption)
                            .foregroundStyle(BrandColors.info)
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


import SwiftUI

struct PackageListView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @FocusState private var isSearchFocused: Bool
    @State private var heroStatusBarOpacity: Double = 1.0
    @State private var heroVisibleBottomY: CGFloat = 240
    @State private var isCompareMode = false
    @State private var compareSelection = PackageCompareSelection()
    @State private var showCompareSheet = false

    private var hasActiveFilters: Bool {
        !appState.searchText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            || appState.selectedOrgId != nil
            || appState.selectedRepaymentMethod != nil
    }

    var body: some View {
        @Bindable var state = appState

        GeometryReader { viewport in
            ScrollView {
                VStack(spacing: 0) {
                    emeraldHeroSection(state: state)
                        .onGeometryChange(for: CGFloat.self) { geometry in
                            geometry.frame(in: .named("packages-scroll")).maxY
                        } action: { maxY in
                            heroVisibleBottomY = max(0, maxY)
                            heroStatusBarOpacity = min(max(Double(maxY / 44.0), 0.0), 1.0)
                        }

                    VStack(alignment: .leading, spacing: BrandSpacing.md) {
                        if isCompareMode {
                            compareSelectionBar
                        }
                        resultsHeader
                        contentSection
                    }
                    .frame(maxWidth: 640)
                    .padding(.horizontal, BrandSpacing.md)
                    .padding(.top, BrandSpacing.md)
                    .padding(.bottom, BrandSpacing.lg)
                    .frame(maxWidth: .infinity)
                }
            }
            .coordinateSpace(name: "packages-scroll")
            .scrollDismissesKeyboard(.interactively)
            .background(alignment: .top) {
                BrandColors.greenDeep
                    .frame(height: max(0, heroVisibleBottomY - 24))
                    .ignoresSafeArea(edges: .top)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
            .refreshable {
                await appState.refreshPackages()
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
        .navigationTitle("Gói vay")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .navigationBar)
        .onChange(of: appState.selectedTab) { _, tab in
            if tab != .packages { isSearchFocused = false }
        }
        .task(id: appState.selectedTab) {
            if !appState.isPreview, appState.selectedTab == .packages {
                await appState.refreshPackages()
            }
        }
        .sheet(isPresented: $showCompareSheet) {
            PackageCompareView(packageIds: compareSelection.orderedIds)
        }
    }

    // MARK: - Emerald Hero Header (Title + Search + Filters)

    private func emeraldHeroSection(state: AppState) -> some View {
        @Bindable var bindableState = state

        return VStack(alignment: .leading, spacing: BrandSpacing.sm) {
            HStack(spacing: BrandSpacing.xs) {
                Text("Gói vay")
                    .font(.title2.weight(.bold))
                    .foregroundStyle(.white)
                    .accessibilityAddTraits(.isHeader)
                    .accessibilityIdentifier("packages-hero-title")

                Spacer(minLength: BrandSpacing.xs)

                Button {
                    isCompareMode.toggle()
                    if !isCompareMode {
                        compareSelection.clear()
                    }
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: isCompareMode ? "checkmark.circle.fill" : "square.split.2x1")
                            .font(.caption.weight(.semibold))
                        Text(isCompareMode ? "Xong" : "So sánh")
                            .font(.caption.weight(.semibold))
                    }
                    .foregroundStyle(isCompareMode ? BrandColors.greenDeep : .white)
                    .padding(.horizontal, BrandSpacing.sm)
                    .frame(minHeight: 44)
                    .background(
                        isCompareMode ? BrandColors.mint : Color.white.opacity(0.14),
                        in: RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                    )
                }
                .buttonStyle(.plain)
                .accessibilityLabel(isCompareMode ? "Thoát chế độ so sánh gói vay" : "So sánh 2 đến 3 gói vay")
                .accessibilityIdentifier("packages-compare-mode-toggle")

                Menu {
                    Picker("Sắp xếp", selection: $bindableState.sortOption) {
                        ForEach(PackageSortOption.allCases) { option in
                            Text(option.labelVi).tag(option)
                        }
                    }
                } label: {
                    Image(systemName: "arrow.up.arrow.down")
                        .font(.body.weight(.semibold))
                        .foregroundStyle(.white)
                        .frame(minWidth: 44, minHeight: 44)
                        .background(
                            Color.white.opacity(0.14),
                            in: RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                        )
                        .contentShape(Rectangle())
                }
                .accessibilityLabel("Sắp xếp danh sách gói vay")
                .accessibilityIdentifier("packages-sort-menu")
            }
            .frame(minHeight: 44)

            searchBar(text: $bindableState.searchText)

            filterSection
        }
        .frame(maxWidth: 640)
        .padding(.horizontal, BrandSpacing.md)
        .padding(.top, BrandSpacing.xs)
        .padding(.bottom, 20)
        .frame(maxWidth: .infinity)
        .background {
            PackagesHeroBackground()
                .fill(BrandColors.greenDeep)
        }
    }

    // MARK: - Search Bar

    private func searchBar(text: Binding<String>) -> some View {
        HStack(spacing: 0) {
            TextField(
                "Tìm gói vay",
                text: text,
                prompt: Text("Tìm theo tên gói hoặc tổ chức...")
                    .foregroundStyle(HomeColors.searchPlaceholder)
            )
            .font(.body)
            .foregroundStyle(BrandColors.navy)
            .submitLabel(.search)
            .focused($isSearchFocused)
            .onSubmit { isSearchFocused = false }
            .frame(minHeight: 48)
            .padding(.leading, BrandSpacing.sm)
            .accessibilityLabel("Tìm kiếm gói vay")
            .accessibilityIdentifier("packages-search-field")

            if !text.wrappedValue.isEmpty {
                Button {
                    text.wrappedValue = ""
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .font(.subheadline)
                        .foregroundStyle(HomeColors.searchPlaceholder)
                        .frame(minWidth: 44, minHeight: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Xóa từ khóa tìm kiếm")
                .accessibilityIdentifier("packages-search-clear")
            }

            Button {
                isSearchFocused = false
            } label: {
                Image(systemName: "magnifyingglass")
                    .font(.body.weight(.semibold))
                    .foregroundStyle(.white)
                    .frame(minWidth: 44, minHeight: 44)
                    .background(BrandColors.green, in: RoundedRectangle(cornerRadius: BrandRadius.card))
            }
            .buttonStyle(.plain)
            .padding(BrandSpacing.xxs)
            .accessibilityLabel("Tìm gói vay")
        }
        .background(HomeColors.searchSurface, in: RoundedRectangle(cornerRadius: BrandRadius.card))
    }

    // MARK: - Filters (On Emerald Surface)

    private var filterSection: some View {
        VStack(alignment: .leading, spacing: 2) {
            if !appState.availableOrganizations.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: BrandSpacing.xs) {
                        emeraldFilterChip("Tất cả tổ chức", isSelected: appState.selectedOrgId == nil) {
                            appState.selectedOrgId = nil
                        }
                        .accessibilityIdentifier("filter-org-all")

                        ForEach(appState.availableOrganizations) { org in
                            let cleanName = FTDisplaySanitizer.cleanOrganization(org.name) ?? org.kind.labelVi
                            emeraldFilterChip(
                                cleanName,
                                systemImage: org.kind == .bank ? "building.columns" : "building.2",
                                isSelected: appState.selectedOrgId == org.id
                            ) {
                                appState.selectedOrgId = (appState.selectedOrgId == org.id) ? nil : org.id
                            }
                            .accessibilityIdentifier("filter-org-\(org.id)")
                        }
                    }
                }
            }

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: BrandSpacing.xs) {
                    emeraldFilterChip("Mọi phương thức", isSelected: appState.selectedRepaymentMethod == nil) {
                        appState.selectedRepaymentMethod = nil
                    }
                    .accessibilityIdentifier("filter-repayment-all")

                    ForEach(RepaymentMethod.allCases) { method in
                        emeraldFilterChip(
                            method.shortLabelVi,
                            systemImage: method == .amortizedFixed ? "equal.circle" : "chart.line.downtrend.xyaxis",
                            isSelected: appState.selectedRepaymentMethod == method
                        ) {
                            appState.selectedRepaymentMethod = (appState.selectedRepaymentMethod == method) ? nil : method
                        }
                        .accessibilityIdentifier("filter-repayment-\(method.rawValue)")
                    }
                }
            }
        }
    }

    private func emeraldFilterChip(
        _ title: String,
        systemImage: String? = nil,
        isSelected: Bool,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            HStack(spacing: BrandSpacing.xxs) {
                if let systemImage {
                    Image(systemName: systemImage)
                        .font(.caption.weight(.semibold))
                        .accessibilityHidden(true)
                }
                Text(title)
                    .font(.footnote.weight(isSelected ? .semibold : .medium))
                    .lineLimit(1)
            }
            .foregroundStyle(isSelected ? BrandColors.greenDeep : Color.white)
            .padding(.horizontal, BrandSpacing.sm)
            .padding(.vertical, 7)
            .background(
                Capsule()
                    .fill(isSelected ? BrandColors.mint : Color.white.opacity(0.14))
            )
            .overlay(
                Capsule()
                    .stroke(isSelected ? BrandColors.mint : Color.white.opacity(0.28), lineWidth: 1)
            )
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isSelected ? [.isButton, .isSelected] : [.isButton])
    }

    // MARK: - Compare Selection Bar

    private var compareSelectionBar: some View {
        FTCard(accentColor: BrandColors.green) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack {
                    Text("Chọn 2–3 gói để so sánh (\(compareSelection.count)/3)")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(BrandColors.textPrimary)
                    Spacer()
                    if compareSelection.count > 0 {
                        Button("Bỏ chọn") {
                            compareSelection.clear()
                        }
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(BrandColors.textSecondary)
                    }
                }

                FTPrimaryButton(
                    compareSelection.canCompare
                        ? "So sánh \(compareSelection.count) gói đã chọn"
                        : "Chọn thêm \(max(0, 2 - compareSelection.count)) gói nữa",
                    systemImage: "sparkles",
                    isDisabled: !compareSelection.canCompare
                ) {
                    showCompareSheet = true
                }
                .accessibilityIdentifier("packages-compare-submit-cta")
            }
        }
        .accessibilityIdentifier("packages-compare-bar")
    }

    // MARK: - Results Header

    private var resultsHeader: some View {
        let layout = dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: BrandSpacing.xxs))
            : AnyLayout(HStackLayout(alignment: .firstTextBaseline))

        return layout {
            Text("\(appState.filteredPackages.count) gói vay phù hợp")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(BrandColors.textSecondary)
                .accessibilityIdentifier("packages-result-count")

            if !dynamicTypeSize.isAccessibilitySize {
                Spacer(minLength: BrandSpacing.xs)
            }

            if hasActiveFilters {
                Button("Xóa bộ lọc") {
                    isSearchFocused = false
                    appState.resetFilters()
                }
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(BrandColors.green)
                .frame(minHeight: 44)
                .contentShape(Rectangle())
                .accessibilityIdentifier("packages-reset-filters")
            } else {
                Text("Sắp xếp: \(appState.sortOption.labelVi)")
                    .font(.caption)
                    .foregroundStyle(BrandColors.textMuted)
            }
        }
    }

    // MARK: - Content

    @ViewBuilder
    private var contentSection: some View {
        switch appState.packagesPhase {
        case .loading where appState.packages.isEmpty:
            FTLoadingCard("Đang tải danh sách gói vay...")

        case .failed(let message) where appState.packages.isEmpty:
            FTErrorCard(
                title: "Không tải được danh sách gói vay",
                message: FTDisplaySanitizer.clean(message),
                retryTitle: "Thử lại"
            ) {
                Task {
                    if appState.previewPackagesMode == .networkError {
                        appState.previewPackagesMode = .normal
                    }
                    await appState.refreshPackages()
                }
            }

        default:
            let results = appState.filteredPackages
            if results.isEmpty {
                FTEmptyCard(
                    title: hasActiveFilters ? "Không tìm thấy gói vay phù hợp" : "Hiện chưa có gói vay đang mở",
                    message: hasActiveFilters
                        ? "Thử đổi từ khóa hoặc xóa bộ lọc để xem toàn bộ gói vay hiện có."
                        : "Danh mục gói vay sẽ xuất hiện ngay khi tổ chức cho vay công bố sản phẩm mới.",
                    systemImage: hasActiveFilters ? "magnifyingglass" : "banknote",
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
                VStack(spacing: BrandSpacing.sm) {
                    ForEach(results) { pkg in
                        if isCompareMode {
                            let isPicked = compareSelection.contains(pkg.id)
                            let isDisabled = !isPicked && compareSelection.isFull
                            Button {
                                compareSelection.toggle(pkg.id)
                            } label: {
                                HStack(alignment: .center, spacing: BrandSpacing.sm) {
                                    Image(systemName: isPicked ? "checkmark.circle.fill" : "circle")
                                        .font(.title3)
                                        .foregroundStyle(isPicked ? BrandColors.green : BrandColors.textMuted)
                                        .accessibilityHidden(true)
                                    PackageCatalogCard(package: pkg)
                                }
                                .opacity(isDisabled ? 0.55 : 1.0)
                            }
                            .buttonStyle(.plain)
                            .disabled(isDisabled)
                            .accessibilityIdentifier("package-compare-select-\(pkg.id)")
                            .accessibilityAddTraits(isPicked ? [.isSelected] : [])
                        } else {
                            NavigationLink(value: pkg) {
                                PackageCatalogCard(package: pkg)
                            }
                            .buttonStyle(.plain)
                            .accessibilityIdentifier("package-row-\(pkg.id)")
                        }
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

private struct PackagesHeroBackground: Shape {
    func path(in rect: CGRect) -> Path {
        let shoulder = min(20, rect.height * 0.15)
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

private struct PackageCatalogCard: View {
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    let package: PublicPackage

    private var displayTitle: String {
        FTDisplaySanitizer.cleanPackageName(package.name, organizationName: displayOrg)
    }

    private var displayOrg: String? {
        package.organization.name == package.organization.id
            ? nil
            : FTDisplaySanitizer.cleanOrganization(package.organization.name)
    }

    private var rateText: String {
        FinTrustFormatters.annualRatePercent(package.terms.annualInterestPct)
    }

    private var amountRangeText: String {
        "\(FinTrustFormatters.compactMillionVnd(package.terms.minAmountVnd)) – \(FinTrustFormatters.compactMillionVnd(package.terms.maxAmountVnd))"
    }

    private var termRangeText: String {
        "\(package.terms.minTermMonths) – \(package.terms.maxTermMonths) tháng"
    }

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: BrandRadius.card, style: .continuous)
                .fill(BrandColors.surface)

            PackageCardWaveAccent()

            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .top, spacing: BrandSpacing.xs) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(displayTitle)
                            .font(.headline)
                            .foregroundStyle(BrandColors.textPrimary)
                            .fixedSize(horizontal: false, vertical: true)
                            .multilineTextAlignment(.leading)

                        if let displayOrg {
                            Text(displayOrg)
                                .font(.subheadline)
                                .foregroundStyle(BrandColors.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }

                    Spacer(minLength: BrandSpacing.xs)

                    Image(systemName: "chevron.right")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(BrandColors.green)
                        .padding(.top, 4)
                        .accessibilityHidden(true)
                }

                HStack(alignment: .firstTextBaseline, spacing: BrandSpacing.xs) {
                    Text(rateText)
                        .font(.title2.weight(.bold))
                        .monospacedDigit()
                        .foregroundStyle(BrandColors.greenDeep)
                        .fixedSize(horizontal: false, vertical: true)
                }

                Divider()

                let metricsLayout = dynamicTypeSize.isAccessibilitySize
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: BrandSpacing.xs))
                    : AnyLayout(HStackLayout(alignment: .top, spacing: BrandSpacing.sm))

                metricsLayout {
                    FTMetricCell(label: "Hạn mức", value: amountRangeText)
                    FTMetricCell(label: "Kỳ hạn", value: termRangeText)
                }

                HStack(spacing: BrandSpacing.xs) {
                    metaPill(
                        package.terms.repaymentMethod.shortLabelVi,
                        systemImage: "calendar.badge.clock",
                        foreground: BrandColors.textSecondary,
                        background: BrandColors.surfaceMuted
                    )

                    if let minFts = package.terms.minFts {
                        metaPill(
                            "FTS ≥ \(minFts)",
                            systemImage: "heart.text.square",
                            foreground: BrandColors.greenDeep,
                            background: BrandColors.mintSoft
                        )
                    }
                }
            }
            .padding(BrandSpacing.md)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .overlay(
            RoundedRectangle(cornerRadius: BrandRadius.card, style: .continuous)
                .stroke(BrandColors.borderSubtle, lineWidth: 1)
        )
        .accessibilityElement(children: .combine)
        .accessibilityLabel(
            "\(displayTitle)\(displayOrg.map { ", \($0)" } ?? ""), lãi suất \(rateText), hạn mức \(amountRangeText), kỳ hạn \(termRangeText)"
        )
        .accessibilityHint("Chạm để xem điều kiện vay và ước tính khoản trả")
    }

    private func metaPill(_ text: String, systemImage: String, foreground: Color, background: Color) -> some View {
        HStack(spacing: 4) {
            Image(systemName: systemImage)
                .font(.caption2.weight(.semibold))
                .accessibilityHidden(true)
            Text(text)
                .font(.caption.weight(.medium))
        }
        .foregroundStyle(foreground)
        .padding(.horizontal, BrandSpacing.xs)
        .padding(.vertical, 4)
        .background(
            RoundedRectangle(cornerRadius: BrandRadius.xs, style: .continuous)
                .fill(background)
        )
    }
}

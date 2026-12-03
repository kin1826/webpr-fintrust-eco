import SwiftUI

struct DemoAccountView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @State private var isSelectingAccountId: String? = nil
    @State private var selectionAlertMessage: String? = nil
    @State private var showPreviewControls: Bool = false

    var body: some View {
        @Bindable var state = appState

        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                DemoDataBanner(
                    modeTitle: "Phiên Borrower giả lập",
                    detail: "Chọn tài khoản người vay mẫu để xem hồ sơ cá nhân và nộp đơn vay thử nghiệm (dữ liệu giả lập)."
                )

                currentSessionSection

                accountsSection

                if appState.isPreview { previewSimulationSection }
            }
            .padding(BrandSpacing.md)
        }
        .background(BrandColors.groupedBackground)
        .navigationTitle("Tài khoản demo")
        .task(id: appState.selectedTab) {
            if !appState.isPreview, appState.selectedTab == .account {
                await appState.refreshAccounts()
            }
        }
        .refreshable {
            await appState.refreshAccounts()
        }
        .alert("Thông báo chọn tài khoản", isPresented: Binding(
            get: { selectionAlertMessage != nil },
            set: { if !$0 { selectionAlertMessage = nil } }
        )) {
            Button("Đóng", role: .cancel) { selectionAlertMessage = nil }
        } message: {
            Text(selectionAlertMessage ?? "")
        }
    }

    @ViewBuilder
    private var currentSessionSection: some View {
        if let session = appState.currentSession {
            FinTrustCard {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Đang đăng nhập (Demo)")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(BrandColors.green)
                            Text(session.displayName)
                                .font(.title3.weight(.bold))
                                .foregroundStyle(BrandColors.navy)
                        }
                        Spacer()
                        StatusBadge(
                            label: session.role,
                            systemImage: "person.badge.shield.checkmark.fill",
                            foreground: BrandColors.success,
                            background: BrandColors.successSoft
                        )
                    }

                    Divider()

                    if dynamicTypeSize.isAccessibilitySize {
                        VStack(spacing: BrandSpacing.xs) {
                            FinTrustPrimaryButton("Tìm gói vay", systemImage: "magnifyingglass") {
                                appState.selectedTab = .packages
                            }

                            FinTrustSecondaryButton("Xem Sức khỏe FHS", systemImage: "heart.text.square") {
                                appState.selectedTab = .fhs
                            }

                            FinTrustSecondaryButton("Đăng xuất", systemImage: "rectangle.portrait.and.arrow.right") {
                                appState.signOut()
                            }
                        }
                    } else {
                        VStack(spacing: BrandSpacing.xs) {
                            HStack(spacing: BrandSpacing.sm) {
                                FinTrustPrimaryButton("Tìm gói vay", systemImage: "magnifyingglass") {
                                    appState.selectedTab = .packages
                                }

                                FinTrustSecondaryButton("Đăng xuất", systemImage: "rectangle.portrait.and.arrow.right") {
                                    appState.signOut()
                                }
                            }

                            FinTrustSecondaryButton("Xem Sức khỏe tài chính (FHS)", systemImage: "heart.text.square") {
                                appState.selectedTab = .fhs
                            }
                        }
                    }
                }
            }
        } else {
            FinTrustCard {
                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    Text("Chưa chọn tài khoản Borrower")
                        .font(.headline)
                        .foregroundStyle(BrandColors.navy)
                    Text("Bạn vẫn có thể xem danh sách gói vay công khai, nhưng cần chọn một tài khoản người vay mẫu bên dưới để gửi và theo dõi hồ sơ.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
            }
        }
    }

    @ViewBuilder
    private var accountsSection: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.sm) {
            HStack {
                Text("Hồ sơ người vay mẫu")
                    .font(.headline)
                    .foregroundStyle(BrandColors.navy)
                Spacer()
                Button {
                    Task { await appState.refreshAccounts() }
                } label: {
                    Label("Làm mới", systemImage: "arrow.clockwise")
                        .font(.subheadline.weight(.medium))
                }
            }

            switch appState.accountsPhase {
            case .loading:
                FinTrustLoadingView("Đang tải danh sách tài khoản mẫu...")

            case .failed(let message):
                FinTrustErrorView(
                    title: "Lỗi kết nối danh sách tài khoản",
                    message: message,
                    retryTitle: "Thử lại"
                ) {
                    Task {
                        if appState.previewAccountMode == .networkError {
                            appState.previewAccountMode = .normal
                        }
                        await appState.refreshAccounts()
                    }
                }

            case .idle, .loaded:
                if appState.accounts.isEmpty {
                    FinTrustEmptyView(
                        title: "Không có tài khoản mẫu",
                        message: "Danh sách tài khoản người vay đang trống trong chế độ giả lập.",
                        systemImage: "person.slash",
                        actionTitle: "Tải lại dữ liệu mẫu"
                    ) {
                        appState.previewAccountMode = .normal
                        Task { await appState.refreshAccounts() }
                    }
                } else {
                    ForEach(appState.accounts) { account in
                        accountRow(account)
                    }
                }
            }
        }
    }

    private func accountRow(_ account: DemoAccount) -> some View {
        let isCurrent = appState.currentSession?.userId == account.userId
        let isLoadingThis = isSelectingAccountId == account.userId

        return FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .top, spacing: BrandSpacing.sm) {
                    Image(systemName: isCurrent ? "person.crop.circle.badge.checkmark" : "person.crop.circle")
                        .font(.title2)
                        .foregroundStyle(account.selectable ? BrandColors.green : BrandColors.neutral)
                        .accessibilityHidden(true)

                    VStack(alignment: .leading, spacing: 2) {
                        Text(account.displayName)
                            .font(.headline)
                            .foregroundStyle(BrandColors.navy)
                        Text(account.email)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }

                    Spacer()

                    if isCurrent {
                        StatusBadge(
                            label: "Đang chọn",
                            systemImage: "checkmark.circle.fill",
                            foreground: BrandColors.success,
                            background: BrandColors.successSoft
                        )
                    } else if !account.selectable {
                        StatusBadge(
                            label: "Không khả dụng",
                            systemImage: "lock.fill",
                            foreground: BrandColors.neutral,
                            background: BrandColors.neutralSoft
                        )
                    }
                }

                Text(account.personaNote ?? "Tài khoản người vay mô phỏng")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)

                Button {
                    Task {
                        isSelectingAccountId = account.userId
                        let result = await appState.selectAccount(account)
                        isSelectingAccountId = nil
                        switch result {
                        case .success:
                            appState.selectedTab = .packages
                        case .failure(let error):
                            selectionAlertMessage = error.message
                        }
                    }
                } label: {
                    HStack {
                        if isLoadingThis {
                            ProgressView()
                                .controlSize(.small)
                        }
                        Text(isCurrent ? "Đang dùng tài khoản này" : (account.selectable ? "Chọn tài khoản này" : "Tài khoản bị khóa"))
                            .font(.subheadline.weight(.semibold))
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, BrandSpacing.xs)
                }
                .buttonStyle(.borderedProminent)
                .tint(account.selectable ? BrandColors.green : BrandColors.neutral)
                .disabled(!account.selectable || isLoadingThis)
            }
        }
    }

    private var previewSimulationSection: some View {
        @Bindable var state = appState

        return FinTrustCard {
            DisclosureGroup(isExpanded: $showPreviewControls) {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    Text("Dùng bảng này để kiểm nhanh các trạng thái Loading, Empty, Error/Retry và lỗi gửi hồ sơ trước khi nối API thật.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .padding(.top, BrandSpacing.xs)

                    VStack(alignment: .leading, spacing: BrandSpacing.xxs) {
                        Text("Trạng thái Tài khoản demo")
                            .font(.caption.weight(.semibold))
                        Picker("Tài khoản demo", selection: $state.previewAccountMode) {
                            ForEach(PreviewNetworkMode.allCases) { mode in
                                Text(mode.labelVi).tag(mode)
                            }
                        }
                        .pickerStyle(.menu)
                        .onChange(of: state.previewAccountMode) { _, _ in
                            Task { await appState.refreshAccounts() }
                        }
                    }

                    VStack(alignment: .leading, spacing: BrandSpacing.xxs) {
                        Text("Trạng thái Danh sách gói vay")
                            .font(.caption.weight(.semibold))
                        Picker("Gói vay", selection: $state.previewPackagesMode) {
                            ForEach(PreviewNetworkMode.allCases) { mode in
                                Text(mode.labelVi).tag(mode)
                            }
                        }
                        .pickerStyle(.menu)
                        .onChange(of: state.previewPackagesMode) { _, _ in
                            Task { await appState.refreshPackages() }
                        }
                    }

                    VStack(alignment: .leading, spacing: BrandSpacing.xxs) {
                        Text("Trạng thái Hồ sơ của tôi")
                            .font(.caption.weight(.semibold))
                        Picker("Hồ sơ của tôi", selection: $state.previewApplicationsMode) {
                            ForEach(PreviewNetworkMode.allCases) { mode in
                                Text(mode.labelVi).tag(mode)
                            }
                        }
                        .pickerStyle(.menu)
                        .onChange(of: state.previewApplicationsMode) { _, _ in
                            Task { await appState.refreshApplications() }
                        }
                    }

                    VStack(alignment: .leading, spacing: BrandSpacing.xxs) {
                        Text("Trạng thái Sức khỏe tài chính (FHS)")
                            .font(.caption.weight(.semibold))
                        Picker("Sức khỏe tài chính", selection: $state.previewAssessmentMode) {
                            ForEach(PreviewNetworkMode.allCases) { mode in
                                Text(mode.labelVi).tag(mode)
                            }
                        }
                        .pickerStyle(.menu)
                        .onChange(of: state.previewAssessmentMode) { _, _ in
                            Task { await appState.refreshAssessment() }
                        }
                    }

                    VStack(alignment: .leading, spacing: BrandSpacing.xxs) {
                        Text("Kết quả gửi hồ sơ mẫu")
                            .font(.caption.weight(.semibold))
                        Picker("Gửi hồ sơ", selection: $state.previewSubmitBehavior) {
                            ForEach(PreviewSubmitBehavior.allCases) { behavior in
                                Text(behavior.labelVi).tag(behavior)
                            }
                        }
                        .pickerStyle(.menu)
                    }

                    FinTrustSecondaryButton("Khôi phục dữ liệu Preview", systemImage: "arrow.counterclockwise") {
                        appState.resetPreviewData()
                    }
                }
            } label: {
                Label("Chế độ Preview (Mô phỏng trạng thái)", systemImage: "slider.horizontal.3")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.navy)
            }
        }
    }
}


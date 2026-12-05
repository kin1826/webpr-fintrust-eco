import SwiftUI

struct DemoAccountView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    @State private var isBusyAction: Bool = false
    @State private var verificationFeedback: String? = nil
    #if DEBUG
    @State private var showPreviewControls: Bool = false
    #endif

    var body: some View {
        @Bindable var state = appState

        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                DemoDataBanner(
                    modeTitle: appState.isPreview
                        ? "Tài khoản Borrower (Fixture cục bộ)"
                        : "Xác thực Borrower bằng Gmail",
                    detail: "Đăng ký và đăng nhập bằng Gmail cùng mật khẩu FinTrust. Token phiên lưu trong Keychain; đổi người sẽ đăng xuất và xóa phiên cũ."
                )

                if let notice = appState.authNoticeMessage {
                    noticeBannerCard(notice)
                }

                if case .loading = appState.sessionRestorePhase {
                    FinTrustLoadingView("Đang xác minh phiên đăng nhập từ Keychain...")
                } else if case .failed(let message) = appState.sessionRestorePhase {
                    sessionVerificationErrorCard(message)
                }

                currentSessionSection

                if appState.currentSession != nil {
                    onboardingChecklistSection
                }

                if !appState.notifications.isEmpty {
                    notificationsSection
                }

                #if DEBUG
                sampleGmailTilesSection

                if appState.isPreview {
                    previewSimulationSection
                }
                #endif
            }
            .padding(BrandSpacing.md)
        }
        .background(BrandColors.groupedBackground)
        .navigationTitle("Tài khoản")
        .task(id: appState.selectedTab) {
            if appState.selectedTab == .account {
                await appState.refreshAccounts()
            }
        }
        .task(id: appState.currentSession?.userId) {
            if !appState.isPreview, appState.currentSession != nil {
                await appState.refreshOnboarding()
            }
        }
        .refreshable {
            await appState.refreshAccounts()
        }
        .sheet(isPresented: $state.showAuthSheet) {
            NavigationStack {
                DemoAuthSheet()
            }
        }
    }

    private func noticeBannerCard(_ message: String) -> some View {
        FinTrustCard {
            HStack(alignment: .top, spacing: BrandSpacing.xs) {
                Image(systemName: "info.circle.fill")
                    .foregroundStyle(BrandColors.info)
                    .accessibilityHidden(true)
                Text(message)
                    .font(.subheadline)
                    .foregroundStyle(.primary)
                Spacer(minLength: BrandSpacing.xs)
                Button("Đóng") {
                    appState.authNoticeMessage = nil
                }
                .font(.caption.weight(.semibold))
            }
        }
    }

    private func sessionVerificationErrorCard(_ message: String) -> some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                Label("Chưa xác minh được phiên trong Keychain", systemImage: "exclamationmark.triangle.fill")
                    .font(.headline)
                    .foregroundStyle(BrandColors.warning)
                Text(message)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)

                FinTrustPrimaryButton("Thử kiểm tra lại phiên", systemImage: "arrow.clockwise", isLoading: isBusyAction) {
                    Task {
                        isBusyAction = true
                        await appState.verifyStoredSession()
                        isBusyAction = false
                    }
                }
                .disabled(isBusyAction)

                FinTrustSecondaryButton("Xóa phiên cục bộ & Keychain", systemImage: "trash") {
                    Task {
                        isBusyAction = true
                        await appState.signOut()
                        isBusyAction = false
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var currentSessionSection: some View {
        if let session = appState.currentSession {
            FinTrustCard {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    HStack(alignment: .top) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Đang đăng nhập")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(BrandColors.green)
                            Text(session.displayName)
                                .font(.title3.weight(.bold))
                                .foregroundStyle(BrandColors.navy)
                            if let email = session.email, !email.isEmpty {
                                Text(email)
                                    .font(.caption)
                                    .monospaced()
                                    .foregroundStyle(.secondary)
                            }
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

                    KeyValueRow("Mã định danh", value: session.userId)
                    KeyValueRow("Token phiên", value: appState.storedCredentialMetadata != nil ? "Đã lưu trong Keychain" : "Phiên bộ nhớ tạm")
                    if let expiresAt = session.expiresAt {
                        KeyValueRow("Hết hạn phiên", value: FinTrustFormatters.dateTime(expiresAt))
                    }

                    HStack {
                        Text("Xác minh Email (OTP)")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                        Spacer()
                        StatusBadge(
                            label: session.emailVerified ? "Đã xác minh" : "Chưa bật OTP (Demo)",
                            systemImage: session.emailVerified ? "checkmark.seal.fill" : "clock.badge.questionmark",
                            foreground: session.emailVerified ? BrandColors.success : BrandColors.neutral,
                            background: session.emailVerified ? BrandColors.successSoft : BrandColors.neutralSoft
                        )
                    }

                    Text("Chỗ nối xác minh Email / OTP được thiết kế sẵn và giữ tắt trong bản demo không OTP.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)

                    if let verificationFeedback {
                        Text(verificationFeedback)
                            .font(.caption)
                            .foregroundStyle(BrandColors.info)
                    }

                    Divider()

                    if dynamicTypeSize.isAccessibilitySize {
                        VStack(spacing: BrandSpacing.xs) {
                            FinTrustPrimaryButton("Đổi tài khoản khác", systemImage: "person.2.badge.gearshape", isLoading: isBusyAction) {
                                Task { await switchToAnotherAccount() }
                            }

                            FinTrustSecondaryButton("Kiểm tra phiên (/auth/session)", systemImage: "checkmark.shield") {
                                Task { await verifyCurrentSessionAction() }
                            }

                            FinTrustSecondaryButton("Xem Sức khỏe FHS", systemImage: "heart.text.square") {
                                appState.selectedTab = .fhs
                            }

                            FinTrustSecondaryButton("Đăng xuất", systemImage: "rectangle.portrait.and.arrow.right") {
                                Task { await performSignOut() }
                            }
                        }
                    } else {
                        VStack(spacing: BrandSpacing.xs) {
                            FinTrustPrimaryButton(
                                {
                                    #if DEBUG
                                    return "Đổi tài khoản (Đăng xuất & chọn mẫu)"
                                    #else
                                    return "Đổi tài khoản khác"
                                    #endif
                                }(),
                                systemImage: "person.2.badge.gearshape",
                                isLoading: isBusyAction
                            ) {
                                Task { await switchToAnotherAccount() }
                            }
                            .disabled(isBusyAction)

                            HStack(spacing: BrandSpacing.sm) {
                                FinTrustSecondaryButton("Kiểm tra phiên", systemImage: "checkmark.shield") {
                                    Task { await verifyCurrentSessionAction() }
                                }

                                FinTrustSecondaryButton("Đăng xuất", systemImage: "rectangle.portrait.and.arrow.right") {
                                    Task { await performSignOut() }
                                }
                            }
                            .disabled(isBusyAction)

                            FinTrustSecondaryButton("Tìm gói vay", systemImage: "magnifyingglass") {
                                appState.selectedTab = .packages
                            }
                        }
                    }
                }
            }
        } else {
            FinTrustCard {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    Text("Chưa đăng nhập tài khoản Borrower")
                        .font(.headline)
                        .foregroundStyle(BrandColors.navy)
                    Text("Bạn vẫn có thể xem gói vay công khai trước. Để lưu trạng thái cá nhân và nộp hồ sơ, hãy đăng nhập bằng Gmail hoặc đăng ký Borrower mới.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)

                    FinTrustPrimaryButton("Đăng nhập bằng Gmail", systemImage: "person.crop.circle.badge.checkmark") {
                        appState.openAuthModal(defaultToRegister: false)
                    }

                    FinTrustSecondaryButton("Đăng ký Borrower mới", systemImage: "person.badge.plus") {
                        appState.openAuthModal(defaultToRegister: true)
                    }
                }
            }
        }
    }

    private var onboardingChecklistSection: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack {
                    Text("Hoàn thiện hồ sơ người vay")
                        .font(.headline)
                        .foregroundStyle(BrandColors.navy)
                    Spacer()
                    StatusBadge(
                        label: appState.isEligibleToSubmit
                            ? "Hoàn tất (\(appState.onboardingProgressCount)/3)"
                            : "Tiến độ \(appState.onboardingProgressCount)/3",
                        systemImage: appState.isEligibleToSubmit ? "checkmark.seal.fill" : "exclamationmark.circle",
                        foreground: appState.isEligibleToSubmit ? BrandColors.success : BrandColors.warning,
                        background: appState.isEligibleToSubmit ? BrandColors.successSoft : BrandColors.warningSoft
                    )
                }

                if case .loading = appState.onboardingPhase {
                    ProgressView("Đang đồng bộ tiến độ onboarding...")
                        .font(.caption)
                } else if case .failed(let message) = appState.onboardingPhase {
                    VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                        Label(message, systemImage: "exclamationmark.triangle.fill")
                            .font(.caption)
                            .foregroundStyle(BrandColors.warning)
                        Button("Thử đồng bộ lại") {
                            Task { await appState.refreshOnboarding() }
                        }
                        .font(.caption.weight(.semibold))
                    }
                }

                Divider()

                NavigationLink {
                    PersonalProfileView()
                } label: {
                    onboardingLinkRow(
                        title: "1. Hồ sơ cá nhân mẫu",
                        subtitle: appState.profile.isComplete ? appState.profile.phoneNumber : "Bổ sung số điện thoại và thông tin mẫu",
                        badge: StatusBadge(
                            label: appState.profile.isComplete ? "Đầy đủ" : "Chưa đủ",
                            systemImage: appState.profile.isComplete ? "checkmark.circle.fill" : "pencil.circle",
                            foreground: appState.profile.isComplete ? BrandColors.success : BrandColors.neutral,
                            background: appState.profile.isComplete ? BrandColors.successSoft : BrandColors.neutralSoft
                        )
                    )
                }
                .buttonStyle(.plain)

                Divider()

                NavigationLink {
                    KycVerificationView()
                } label: {
                    onboardingLinkRow(
                        title: "2. Xác minh căn cước giả lập",
                        subtitle: appState.kycRecord.referenceCode.map { "Mã tham chiếu: \($0)" } ?? "Dùng mã mẫu ID-DEMO-001",
                        badge: StatusBadge.kyc(appState.kycRecord.status)
                    )
                }
                .buttonStyle(.plain)

                Divider()

                NavigationLink {
                    BankLinkView()
                } label: {
                    onboardingLinkRow(
                        title: "3. Liên kết ngân hàng demo",
                        subtitle: appState.bankLinkState.primaryAccount.map { acc in
                            if acc.hasKnownBalance {
                                return "\(acc.displayLabel) • Số dư demo: \(FinTrustFormatters.vnd(acc.demoBalanceVnd))"
                            }
                            return "\(acc.displayLabel) • \(acc.isLinked ? "Đã liên kết chính" : "Chưa liên kết")"
                        } ?? "Chưa chọn tài khoản nhận thu nhập chính",
                        badge: StatusBadge.bankLink(appState.bankLinkState.status)
                    )
                }
                .buttonStyle(.plain)
            }
        }
    }

    private var notificationsSection: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                HStack {
                    Label("Thông báo từ FinTrust", systemImage: "bell.badge.fill")
                        .font(.headline)
                        .foregroundStyle(BrandColors.navy)
                    Spacer()
                    if !appState.isPreview {
                        Button("Làm mới") {
                            Task { await appState.refreshNotifications() }
                        }
                        .font(.caption.weight(.semibold))
                    }
                }

                ForEach(appState.notifications.prefix(5)) { notice in
                    Divider()
                    VStack(alignment: .leading, spacing: 2) {
                        Text(notice.message)
                            .font(.subheadline)
                            .foregroundStyle(.primary)
                        Text(FinTrustFormatters.dateTime(notice.createdAt))
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }
            }
        }
    }

    #if DEBUG
    private var sampleGmailTilesSection: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.sm) {
            HStack {
                Text(
                    appState.isPreview
                        ? "Tài khoản mẫu (Fixture Preview)"
                        : "Tài khoản Borrower demo (Debug cục bộ)"
                )
                .font(.headline)
                .foregroundStyle(BrandColors.navy)
                Spacer()
                StatusBadge(
                    label: appState.isPreview ? "Fixture cục bộ" : "Debug cục bộ",
                    systemImage: appState.isPreview ? "doc.text.magnifyingglass" : "wrench.and.screwdriver",
                    foreground: BrandColors.info,
                    background: BrandColors.infoSoft
                )
            }

            Text(
                appState.isPreview
                    ? "Chọn một ô mẫu để điền sẵn Gmail fixture vào màn đăng nhập."
                    : "Lấy đúng email và mật khẩu đã provision từ cấu hình cục bộ. Bấm một ô để điền sẵn cả hai (giữ mật khẩu được che) rồi bấm Đăng nhập. Nếu đang đăng nhập tài khoản khác, ứng dụng sẽ đăng xuất và xóa phiên cũ trước."
            )
            .font(.caption)
            .foregroundStyle(.secondary)

            switch appState.accountsPhase {
            case .loading:
                FinTrustLoadingView("Đang làm mới danh sách Borrower demo...")

            case .failed(let message):
                FinTrustErrorView(
                    title: "Không tải được danh sách Borrower demo",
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
                switch appState.demoConfigStatus {
                case .missing(let message):
                    FinTrustCard {
                        VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                            Label("Chưa có cấu hình Borrower demo cục bộ", systemImage: "exclamationmark.triangle.fill")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(BrandColors.warning)
                            Text(message)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                            FinTrustSecondaryButton("Nhập tay để đăng nhập", systemImage: "keyboard") {
                                appState.openAuthModal(defaultToRegister: false)
                            }
                        }
                    }
                    .accessibilityIdentifier("missing-demo-config-notice")

                case .disabledInRelease:
                    EmptyView()

                case .loaded:
                    if appState.sampleTiles.isEmpty {
                        FinTrustEmptyView(
                            title: "Chưa có ô Borrower demo",
                            message: "Bạn vẫn có thể bấm Đăng nhập hoặc Đăng ký và tự nhập địa chỉ Gmail cùng mật khẩu.",
                            systemImage: "envelope.open",
                            actionTitle: "Mở đăng nhập Gmail"
                        ) {
                            appState.openAuthModal(defaultToRegister: false)
                        }
                    } else {
                        ForEach(appState.sampleTiles) { tile in
                            sampleTileRow(tile)
                        }
                    }
                }
            }
        }
    }

    private func sampleTileRow(_ tile: SampleBorrowerTile) -> some View {
        let isCurrentEmail = appState.currentSession?.email?.lowercased() == tile.email.lowercased()
        let isSignedInOther = appState.currentSession != nil && !isCurrentEmail
        let hasProvisionedPassword = !(tile.password ?? "").isEmpty

        return FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .top, spacing: BrandSpacing.sm) {
                    Image(systemName: isCurrentEmail ? "person.crop.circle.badge.checkmark" : "person.crop.circle")
                        .font(.title2)
                        .foregroundStyle(isCurrentEmail ? BrandColors.success : BrandColors.green)
                        .accessibilityHidden(true)

                    VStack(alignment: .leading, spacing: 2) {
                        Text(tile.displayName)
                            .font(.headline)
                            .foregroundStyle(BrandColors.navy)
                        Text(tile.email)
                            .font(.caption)
                            .monospaced()
                            .foregroundStyle(.secondary)
                    }

                    Spacer()

                    if isCurrentEmail {
                        StatusBadge(
                            label: "Đang đăng nhập",
                            systemImage: "checkmark.circle.fill",
                            foreground: BrandColors.success,
                            background: BrandColors.successSoft
                        )
                    }
                }

                Text(tile.personaNote)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)

                Button {
                    Task {
                        if isSignedInOther {
                            isBusyAction = true
                            await appState.beginSwitchBorrower(
                                prefillEmail: tile.email,
                                prefillPassword: tile.password ?? ""
                            )
                            isBusyAction = false
                        } else {
                            appState.openAuthModal(
                                prefillEmail: tile.email,
                                prefillPassword: tile.password ?? "",
                                defaultToRegister: false
                            )
                        }
                    }
                } label: {
                    Text(
                        isCurrentEmail
                            ? "Đang sử dụng tài khoản này"
                            : (isSignedInOther
                                ? (hasProvisionedPassword ? "Đăng xuất & điền tài khoản demo" : "Đăng xuất & điền Gmail này")
                                : (hasProvisionedPassword ? "Điền email & mật khẩu demo" : "Điền Gmail này để đăng nhập"))
                    )
                    .font(.subheadline.weight(.semibold))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, BrandSpacing.xs)
                }
                .buttonStyle(.borderedProminent)
                .tint(isCurrentEmail ? BrandColors.neutral : BrandColors.green)
                .disabled(isCurrentEmail || isBusyAction)
                .accessibilityIdentifier("sample-tile-\(tile.id)")
            }
        }
    }
    #endif

    private func onboardingLinkRow(title: String, subtitle: String, badge: StatusBadge) -> some View {
        HStack(alignment: .center, spacing: BrandSpacing.sm) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.navy)
                Text(subtitle)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.leading)
            }
            Spacer(minLength: BrandSpacing.xs)
            badge
            Image(systemName: "chevron.right")
                .font(.caption.weight(.semibold))
                .foregroundStyle(.tertiary)
                .accessibilityHidden(true)
        }
        .padding(.vertical, BrandSpacing.xxs)
    }

    #if DEBUG
    private var previewSimulationSection: some View {
        @Bindable var state = appState

        return FinTrustCard {
            DisclosureGroup(isExpanded: $showPreviewControls) {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    Text("Dùng bảng này trong chế độ Preview để mô phỏng các mã lỗi Auth và trạng thái dữ liệu UI.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .padding(.top, BrandSpacing.xs)

                    VStack(alignment: .leading, spacing: BrandSpacing.xxs) {
                        Text("Mô phỏng phản hồi Auth (v0.2)")
                            .font(.caption.weight(.semibold))
                        Picker("Phản hồi Auth", selection: $state.previewAuthFailureMode) {
                            ForEach(AppState.PreviewAuthFailureMode.allCases) { mode in
                                Text(mode.labelVi).tag(mode)
                            }
                        }
                        .pickerStyle(.menu)
                    }

                    VStack(alignment: .leading, spacing: BrandSpacing.xxs) {
                        Text("Trạng thái danh sách gói vay")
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
                }
            } label: {
                Label("Công cụ giả lập trạng thái UI (Preview)", systemImage: "slider.horizontal.3")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.navy)
            }
        }
    }
    #endif

    private func verifyCurrentSessionAction() async {
        isBusyAction = true
        await appState.verifyStoredSession()
        isBusyAction = false
        if appState.currentSession != nil {
            verificationFeedback = "Phiên đang hợp lệ và khớp tài khoản trong hệ thống."
        } else {
            verificationFeedback = nil
        }
    }

    private func performSignOut() async {
        isBusyAction = true
        verificationFeedback = nil
        await appState.signOut()
        isBusyAction = false
    }

    private func switchToAnotherAccount() async {
        isBusyAction = true
        verificationFeedback = nil
        await appState.beginSwitchBorrower(prefillEmail: "")
        isBusyAction = false
    }
}

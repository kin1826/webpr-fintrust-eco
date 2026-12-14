import SwiftUI

struct DemoAccountView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    @State private var isBusyAction: Bool = false
    @State private var showNotificationInbox: Bool = false
    @State private var heroStatusBarOpacity: Double = 1.0
    @State private var heroVisibleBottomY: CGFloat = 180

    private var userNotifications: [FinTrustNotification] {
        guard let userId = appState.currentSession?.userId else { return [] }
        return appState.notifications.filter { $0.userId == userId }
    }

    private var profileSummarySubtitle: String {
        var parts: [String] = []
        if let dob = appState.profile.normalizedDateOfBirthForAPI {
            parts.append(FinTrustFormatters.dateOnlyDisplay(dob))
        }
        if !appState.profile.phoneNumber.isEmpty {
            parts.append(appState.profile.phoneNumber)
        }
        if !appState.profile.occupationSummary.isEmpty {
            parts.append(FTDisplaySanitizer.clean(appState.profile.occupationSummary))
        }
        return parts.isEmpty ? "Bổ sung họ tên, ngày sinh, điện thoại và nghề nghiệp" : parts.joined(separator: " · ")
    }

    private var kycSummarySubtitle: String {
        switch appState.kycRecord.status {
        case .verified:
            if let ref = appState.kycRecord.referenceCode, !ref.isEmpty {
                return "Số mẫu \(ref) · Xác minh mô phỏng"
            }
            return "Đã hoàn tất xác minh mô phỏng"
        case .retryRequired:
            return "Cần xác minh lại căn cước mẫu"
        case .unverified:
            return "Chụp 2 mặt thẻ mẫu và xác nhận thông tin"
        }
    }

    var body: some View {
        GeometryReader { viewport in
            ScrollView {
                VStack(spacing: 0) {
                    emeraldHeroSection
                        .onGeometryChange(for: CGFloat.self) { geometry in
                            geometry.frame(in: .named("account-scroll")).maxY
                        } action: { maxY in
                            heroVisibleBottomY = max(0, maxY)
                            heroStatusBarOpacity = min(max(Double(maxY / 44.0), 0.0), 1.0)
                        }

                    VStack(alignment: .leading, spacing: BrandSpacing.md) {
                        if let notice = appState.authNoticeMessage {
                            FTInlineBanner(tone: .info, message: FTDisplaySanitizer.clean(notice)) {
                                appState.authNoticeMessage = nil
                            }
                        }

                        if case .failed(let message) = appState.sessionRestorePhase {
                            sessionVerificationErrorCard(message)
                        } else if appState.isAwaitingStoredSessionVerification {
                            FTLoadingCard("Đang kiểm tra phiên đăng nhập...")
                        }

                        if appState.currentSession != nil {
                            onboardingChecklistSection
                            notificationsCard
                            accountActionsCard
                        } else if !appState.isAwaitingStoredSessionVerification {
                            signedOutAuthCard
                        }

                        #if DEBUG
                        if !appState.isAwaitingStoredSessionVerification {
                            sampleAccountsSection
                        }
                        #endif
                    }
                    .frame(maxWidth: 640)
                    .padding(.horizontal, BrandSpacing.md)
                    .padding(.top, BrandSpacing.md)
                    .padding(.bottom, BrandSpacing.lg)
                    .frame(maxWidth: .infinity)
                }
            }
            .coordinateSpace(name: "account-scroll")
            .background(alignment: .top) {
                BrandColors.greenDeep
                    .frame(height: max(0, heroVisibleBottomY - 24))
                    .ignoresSafeArea(edges: .top)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
            .refreshable {
                await appState.refreshAccounts()
                if appState.isAwaitingStoredSessionVerification || appState.shouldRetryStoredSession {
                    await appState.verifyStoredSession()
                }
                if appState.currentSession != nil {
                    await appState.refreshProfile()
                    await appState.refreshOnboarding()
                    await appState.refreshIdentityStatus()
                    await appState.refreshBankLinkStatus()
                    await appState.refreshNotifications()
                }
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
        .navigationTitle("Tài khoản")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .navigationBar)
        .sheet(isPresented: $showNotificationInbox) {
            NotificationInboxSheet(
                userID: appState.currentSession?.userId,
                readIDs: [],
                onMarkRead: { _ in },
                onClose: { showNotificationInbox = false }
            )
            .environment(appState)
        }
        .task(id: appState.selectedTab) {
            if appState.selectedTab == .account {
                await appState.refreshAccounts()
            }
        }
        .task(id: appState.currentSession?.userId) {
            if !appState.isPreview, appState.currentSession != nil {
                await appState.refreshProfile()
                await appState.refreshOnboarding()
                await appState.refreshIdentityStatus()
                await appState.refreshBankLinkStatus()
                await appState.refreshNotifications()
            }
        }
    }

    private var emeraldHeroSection: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.sm) {
            Text("Tài khoản")
                .font(.title2.weight(.bold))
                .foregroundStyle(.white)
                .frame(minHeight: 36, alignment: .leading)
                .accessibilityAddTraits(.isHeader)
                .accessibilityIdentifier("account-hero-title")

            if let session = appState.currentSession {
                let cleanName = FTDisplaySanitizer.cleanPersonName(session.displayName)
                let initials = String(cleanName.prefix(1)).uppercased()

                HStack(alignment: .center, spacing: BrandSpacing.sm) {
                    Text(initials)
                        .font(.title3.weight(.bold))
                        .foregroundStyle(BrandColors.greenDeep)
                        .frame(width: 48, height: 48)
                        .background(Circle().fill(BrandColors.mint))
                        .accessibilityHidden(true)

                    VStack(alignment: .leading, spacing: 2) {
                        Text(cleanName)
                            .font(.headline.weight(.bold))
                            .foregroundStyle(Color.white)
                            .fixedSize(horizontal: false, vertical: true)
                            .accessibilityIdentifier("account-user-name")

                        if let email = session.email, !email.isEmpty {
                            Text(email)
                                .font(.caption)
                                .foregroundStyle(Color.white.opacity(0.86))
                                .lineLimit(1)
                                .truncationMode(.middle)
                        }
                    }

                    Spacer(minLength: BrandSpacing.xs)

                    Text("Người vay")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(BrandColors.greenDeep)
                        .padding(.horizontal, BrandSpacing.xs)
                        .padding(.vertical, 4)
                        .background(Capsule().fill(BrandColors.mint))
                }
                .padding(BrandSpacing.sm)
                .background(
                    RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                        .fill(Color.white.opacity(0.12))
                )
            } else {
                Text("Quản lý hồ sơ cá nhân, xác minh căn cước và liên kết ngân hàng.")
                    .font(.subheadline)
                    .foregroundStyle(Color.white.opacity(0.86))
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: 640, alignment: .leading)
        .padding(.horizontal, BrandSpacing.md)
        .padding(.top, BrandSpacing.xs)
        .padding(.bottom, 22)
        .frame(maxWidth: .infinity)
        .background {
            AccountHeroBackground()
                .fill(BrandColors.greenDeep)
        }
    }

    private func sessionVerificationErrorCard(_ message: String) -> some View {
        FTCard(accentColor: BrandColors.warning, borderColor: BrandColors.warningBorder) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                Label(appState.shouldRetryStoredSession ? "Đang kết nối lại" : "Không thể xác minh phiên đăng nhập",
                      systemImage: "exclamationmark.triangle.fill")
                    .font(.headline)
                    .foregroundStyle(BrandColors.warning)
                    .accessibilityIdentifier("account-session-verification-status")

                Text(FTDisplaySanitizer.clean(message))
                    .font(.subheadline)
                    .foregroundStyle(BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)

                FTPrimaryButton("Thử lại", systemImage: "arrow.clockwise", isLoading: isBusyAction) {
                    Task {
                        isBusyAction = true
                        await appState.verifyStoredSession()
                        isBusyAction = false
                    }
                }
                .disabled(isBusyAction)

                FTSecondaryButton("Đăng xuất trên thiết bị này", systemImage: "rectangle.portrait.and.arrow.right") {
                    Task {
                        isBusyAction = true
                        await appState.signOut()
                        isBusyAction = false
                    }
                }
            }
        }
    }

    private var signedOutAuthCard: some View {
        FTCard(accentColor: BrandColors.greenDeep) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                Text("Đăng nhập tài khoản FinTrust")
                    .font(.headline)
                    .foregroundStyle(BrandColors.textPrimary)
                    .accessibilityIdentifier("account-signed-out-title")

                Text("Đăng nhập để hoàn tất xác minh căn cước, liên kết ngân hàng, xem điểm FTS và theo dõi hồ sơ vay của bạn.")
                    .font(.subheadline)
                    .foregroundStyle(BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)

                FTPrimaryButton("Đăng nhập", systemImage: "person.crop.circle.badge.checkmark") {
                    appState.openAuthModal(defaultToRegister: false)
                }
                .accessibilityIdentifier("account-signin-button")

                FTSecondaryButton("Tạo tài khoản mới", systemImage: "person.badge.plus") {
                    appState.openAuthModal(defaultToRegister: true)
                }
                .accessibilityIdentifier("account-register-button")
            }
        }
    }

    private var onboardingChecklistSection: some View {
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack {
                    FTSectionHeader("Hoàn thiện hồ sơ người vay")
                    Spacer()
                    StatusBadge(
                        label: appState.isEligibleToSubmit
                            ? "Hoàn tất (\(appState.onboardingProgressCount)/3)"
                            : "Tiến độ \(appState.onboardingProgressCount)/3",
                        systemImage: appState.isEligibleToSubmit ? "checkmark.seal.fill" : "clock.fill",
                        foreground: appState.isEligibleToSubmit ? BrandColors.success : BrandColors.warning,
                        background: appState.isEligibleToSubmit ? BrandColors.successSoft : BrandColors.warningSoft
                    )
                }

                if case .loading = appState.onboardingPhase {
                    HStack(spacing: BrandSpacing.xs) {
                        ProgressView()
                            .tint(BrandColors.green)
                        Text("Đang cập nhật trạng thái hồ sơ...")
                            .font(.caption)
                            .foregroundStyle(BrandColors.textSecondary)
                    }
                } else if case .failed(let message) = appState.onboardingPhase {
                    VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                        FTInlineBanner(tone: .warning, message: FTDisplaySanitizer.clean(message))
                        Button("Thử tải lại") {
                            Task { await appState.refreshOnboarding() }
                        }
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(BrandColors.green)
                        .frame(minHeight: 44)
                    }
                }

                Divider()

                NavigationLink {
                    PersonalProfileView()
                } label: {
                    onboardingLinkRow(
                        icon: "person.text.rectangle",
                        title: "Thông tin cá nhân",
                        subtitle: profileSummarySubtitle,
                        badge: StatusBadge(
                            label: appState.profile.isIdentityProfileReady && appState.profile.isValidPhoneForAPI ? "Đầy đủ" : "Chưa đủ",
                            systemImage: appState.profile.isIdentityProfileReady && appState.profile.isValidPhoneForAPI ? "checkmark.circle.fill" : "pencil.circle",
                            foreground: appState.profile.isIdentityProfileReady && appState.profile.isValidPhoneForAPI ? BrandColors.success : BrandColors.neutral,
                            background: appState.profile.isIdentityProfileReady && appState.profile.isValidPhoneForAPI ? BrandColors.successSoft : BrandColors.neutralSoft
                        )
                    )
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("account-profile-link")

                Divider()

                NavigationLink {
                    KycVerificationView()
                } label: {
                    onboardingLinkRow(
                        icon: "checkmark.shield",
                        title: "Xác minh căn cước",
                        subtitle: kycSummarySubtitle,
                        badge: appState.kycRecord.status == .verified
                            ? StatusBadge(
                                label: "Đã xác minh mô phỏng",
                                systemImage: "checkmark.shield.fill",
                                foreground: BrandColors.success,
                                background: BrandColors.successSoft
                            )
                            : StatusBadge.kyc(appState.kycRecord.status)
                    )
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("account-kyc-link")

                Divider()

                NavigationLink {
                    BankLinkView()
                } label: {
                    onboardingLinkRow(
                        icon: "building.columns",
                        title: "Liên kết ngân hàng",
                        subtitle: appState.bankLinkState.primaryAccount.map { acc in
                            let cleanLabel = FTDisplaySanitizer.clean(acc.displayLabel)
                            if acc.hasKnownBalance {
                                return "\(cleanLabel) · \(FinTrustFormatters.vnd(acc.demoBalanceVnd))"
                            }
                            return cleanLabel
                        } ?? "Chọn tài khoản nhận thu nhập và giải ngân",
                        badge: StatusBadge.bankLink(appState.bankLinkState.status)
                    )
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("account-bank-link")
            }
        }
    }

    private var notificationsCard: some View {
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack {
                    FTSectionHeader("Thông báo")
                    Spacer()
                    Button("Xem tất cả") {
                        showNotificationInbox = true
                    }
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.green)
                    .frame(minHeight: 44)
                    .accessibilityIdentifier("account-open-notifications")
                }

                if userNotifications.isEmpty {
                    Text("Bạn chưa có thông báo mới.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textSecondary)
                } else {
                    ForEach(userNotifications.prefix(3)) { notice in
                        Divider()
                        VStack(alignment: .leading, spacing: 2) {
                            let cleanMsg = FTDisplaySanitizer.clean(notice.message)
                            Text(cleanMsg.isEmpty ? "Thông báo từ FinTrust" : cleanMsg)
                                .font(.subheadline)
                                .foregroundStyle(BrandColors.textPrimary)
                                .fixedSize(horizontal: false, vertical: true)
                            Text(FinTrustFormatters.dateTime(notice.createdAt))
                                .font(.caption)
                                .foregroundStyle(BrandColors.textMuted)
                        }
                    }
                }
            }
        }
    }

    private var accountActionsCard: some View {
        FTCard {
            VStack(spacing: BrandSpacing.xs) {
                FTSecondaryButton("Đổi tài khoản", systemImage: "person.2", isDisabled: isBusyAction) {
                    Task { await switchToAnotherAccount() }
                }
                .accessibilityIdentifier("account-switch-button")

                FTDestructiveButton("Đăng xuất", systemImage: "rectangle.portrait.and.arrow.right", isDisabled: isBusyAction) {
                    Task { await performSignOut() }
                }
                .accessibilityIdentifier("account-signout-button")
            }
        }
    }

    private func onboardingLinkRow(icon: String, title: String, subtitle: String, badge: StatusBadge) -> some View {
        HStack(alignment: .center, spacing: BrandSpacing.sm) {
            Image(systemName: icon)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(BrandColors.green)
                .frame(width: 32, height: 32)
                .background(
                    RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                        .fill(BrandColors.mintSoft)
                )
                .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.textPrimary)
                Text(subtitle)
                    .font(.caption)
                    .foregroundStyle(BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
                    .multilineTextAlignment(.leading)
            }

            Spacer(minLength: BrandSpacing.xs)

            if !dynamicTypeSize.isAccessibilitySize {
                badge
            }

            Image(systemName: "chevron.right")
                .font(.caption.weight(.semibold))
                .foregroundStyle(BrandColors.textMuted)
                .accessibilityHidden(true)
        }
        .frame(minHeight: 44)
        .contentShape(Rectangle())
    }

    private func performSignOut() async {
        isBusyAction = true
        await appState.signOut()
        isBusyAction = false
    }

    private func switchToAnotherAccount() async {
        isBusyAction = true
        await appState.beginSwitchBorrower(prefillEmail: "")
        isBusyAction = false
    }

    #if DEBUG
    @ViewBuilder
    private var sampleAccountsSection: some View {
        switch appState.demoConfigStatus {
        case .disabledInRelease:
            EmptyView()

        case .missing(let message):
            FTCard(accentColor: BrandColors.warning, borderColor: BrandColors.warningBorder) {
                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    FTSectionHeader("Tài khoản mẫu")
                    Text(message)
                        .font(.caption)
                        .foregroundStyle(BrandColors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .accessibilityIdentifier("missing-demo-config-notice")

        case .loaded:
            if !appState.sampleTiles.isEmpty {
                FTCard {
                    VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                        FTSectionHeader(
                            "Tài khoản mẫu",
                            subtitle: appState.currentSession != nil
                                ? "Chạm để đăng xuất phiên hiện tại và điền sẵn thông tin vào màn Đăng nhập."
                                : "Chạm để mở màn Đăng nhập với thông tin đã điền sẵn."
                        )

                        ForEach(Array(appState.sampleTiles.enumerated()), id: \.element.id) { index, tile in
                            if index > 0 {
                                Divider()
                            }
                            sampleAccountRow(tile)
                        }
                    }
                }
            }
        }
    }

    private func sampleAccountRow(_ tile: SampleBorrowerTile) -> some View {
        let isCurrentEmail = appState.currentSession?.email?.lowercased() == tile.email.lowercased()
        let isSignedInOther = appState.currentSession != nil && !isCurrentEmail
        let cleanName = FTDisplaySanitizer.cleanPersonName(tile.displayName)
        let initial = String(cleanName.prefix(1)).uppercased()

        return Button {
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
            HStack(alignment: .center, spacing: BrandSpacing.sm) {
                Text(initial)
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(isCurrentEmail ? Color.white : BrandColors.greenDeep)
                    .frame(width: 34, height: 34)
                    .background(
                        Circle().fill(isCurrentEmail ? BrandColors.green : BrandColors.mintSoft)
                    )
                    .accessibilityHidden(true)

                VStack(alignment: .leading, spacing: 2) {
                    Text(cleanName)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(BrandColors.textPrimary)
                        .lineLimit(1)
                    Text(tile.email)
                        .font(.caption)
                        .foregroundStyle(BrandColors.textSecondary)
                        .lineLimit(1)
                        .truncationMode(.middle)
                }

                Spacer(minLength: BrandSpacing.xs)

                if isCurrentEmail {
                    StatusBadge(
                        label: "Đang dùng",
                        systemImage: "checkmark.circle.fill",
                        foreground: BrandColors.success,
                        background: BrandColors.successSoft
                    )
                } else {
                    HStack(spacing: 4) {
                        Text(isSignedInOther ? "Đổi" : "Chọn")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(BrandColors.greenDeep)
                        Image(systemName: "chevron.right")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(BrandColors.green)
                            .accessibilityHidden(true)
                    }
                }
            }
            .frame(minHeight: 48)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(isCurrentEmail || isBusyAction)
        .accessibilityIdentifier("sample-tile-\(tile.id)")
        .accessibilityLabel("Tài khoản mẫu \(cleanName), \(tile.email)")
    }
    #endif
}

private struct AccountHeroBackground: Shape {
    func path(in rect: CGRect) -> Path {
        let shoulder = min(20, rect.height * 0.14)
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

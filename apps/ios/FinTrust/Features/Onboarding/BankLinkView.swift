import SwiftUI

struct BankLinkView: View {
    @Environment(AppState.self) private var appState

    @State private var consentChecked: Bool = false
    @State private var selectedAccountId: String? = nil
    @State private var isBusy: Bool = false
    @State private var actionFeedback: String? = nil
    @State private var isError: Bool = false
    @State private var confirmUnlink: Bool = false

    private var isActiveLinked: Bool {
        appState.bankLinkState.status == .linked
            && appState.consentStatus != .expired
            && appState.consentStatus != .revoked
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                statusHeaderCard

                if isActiveLinked {
                    linkedAccountsSection
                } else {
                    consentAndLinkSection
                }
            }
            .frame(maxWidth: 640)
            .padding(BrandSpacing.md)
            .frame(maxWidth: .infinity)
        }
        .background(BrandColors.canvas)
        .navigationTitle("Liên kết ngân hàng")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            let needsReconsent = (appState.consentStatus == .expired || appState.consentStatus == .revoked)
            consentChecked = !needsReconsent && (appState.bankLinkState.consentAccepted || appState.consentStatus == .active)
            if selectedAccountId == nil {
                selectedAccountId = appState.bankLinkState.accounts.first(where: { $0.status == "ACTIVE" })?.id
            }
        }
        .onChange(of: appState.consentStatus) { _, newStatus in
            if newStatus == .expired || newStatus == .revoked {
                consentChecked = false
            }
        }
        .task {
            if !appState.isPreview {
                await appState.refreshOnboarding()
            }
        }
    }

    private var statusHeaderCard: some View {
        let accent: Color = switch appState.bankLinkState.status {
        case .linked: BrandColors.success
        case .disconnected: BrandColors.danger
        case .unlinked: BrandColors.borderStrong
        }

        return FTCard(accentColor: accent) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack {
                    FTSectionHeader("Trạng thái liên kết")
                    Spacer()
                    StatusBadge.bankLink(appState.bankLinkState.status)
                }

                if let reason = appState.bankLinkState.disconnectReason {
                    let cleanReason = FTDisplaySanitizer.clean(reason)
                    if !cleanReason.isEmpty {
                        FTInlineBanner(tone: .danger, message: cleanReason)
                    }
                }

                Divider()

                FTKeyValueRow("Đồng ý chia sẻ dữ liệu", value: appState.consentStatus.labelVi)
                FTKeyValueRow("Đồng bộ giao dịch", value: FTDisplaySanitizer.clean(appState.onboardingSyncStatus.labelVi))

                if let consentedAt = appState.bankLinkState.consentedAt {
                    FTKeyValueRow("Thời điểm đồng ý", value: FinTrustFormatters.dateTime(consentedAt))
                }
            }
        }
    }

    private var consentAndLinkSection: some View {
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                FTSectionHeader(
                    "Phạm vi chia sẻ dữ liệu",
                    subtitle: "FinTrust chỉ đọc dữ liệu tài chính để đánh giá điểm FHS và xác nhận tài khoản nhận giải ngân."
                )

                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    scopeBullet("Đọc số dư và lịch sử giao dịch ở chế độ chỉ đọc.")
                    scopeBullet("Dùng để tính điểm sức khỏe tài chính (FHS) và nhận giải ngân khoản vay.")
                    scopeBullet("Ưu tiên chọn tài khoản chính nơi bạn thường xuyên nhận thu nhập.")
                }

                Divider()

                Toggle(isOn: $consentChecked) {
                    Text("Tôi đồng ý phạm vi chia sẻ dữ liệu để liên kết tài khoản ngân hàng")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .tint(BrandColors.green)
                .accessibilityIdentifier("bank-link-consent-toggle")

                if appState.bankLinkState.accounts.count > 1 {
                    VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                        Text("Chọn tài khoản liên kết")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(BrandColors.textPrimary)

                        Picker("Tài khoản ngân hàng", selection: $selectedAccountId) {
                            ForEach(appState.bankLinkState.accounts.filter { $0.status == "ACTIVE" }) { account in
                                let cleanLabel = FTDisplaySanitizer.clean(account.displayLabel)
                                let cleanPurpose = FTDisplaySanitizer.clean(account.accountPurpose)
                                Text("\(cleanLabel) — \(cleanPurpose)")
                                    .tag(Optional(account.id))
                            }
                        }
                        .pickerStyle(.menu)
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .padding(.horizontal, BrandSpacing.sm)
                        .background(
                            RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                                .fill(BrandColors.surfaceMuted)
                        )
                    }
                }

                if let actionFeedback {
                    FTInlineBanner(
                        tone: isError ? .danger : .success,
                        message: FTDisplaySanitizer.clean(actionFeedback)
                    )
                }

                FTPrimaryButton(
                    "Liên kết ngân hàng",
                    systemImage: "link.badge.plus",
                    isLoading: isBusy
                ) {
                    Task { await performLink() }
                }
                .disabled(isBusy)
                .accessibilityIdentifier("bank-link-submit-button")
            }
        }
    }

    private var linkedAccountsSection: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.md) {
            FTCard(accentColor: BrandColors.info) {
                VStack(alignment: .leading, spacing: BrandSpacing.xxs) {
                    Label("Tài khoản nhận thu nhập chính", systemImage: "info.circle.fill")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(BrandColors.textPrimary)
                    Text("Chọn tài khoản thường xuyên nhận thu nhập để hồ sơ có lịch sử giao dịch đầy đủ. Việc đánh dấu tài khoản chính không tự động cộng điểm FHS.")
                        .font(.caption)
                        .foregroundStyle(BrandColors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }

            ForEach(appState.bankLinkState.accounts) { account in
                bankAccountCard(account)
            }

            FTPrimaryButton("Xem sức khỏe tài chính (FHS)", systemImage: "heart.text.square") {
                appState.selectedTab = .fhs
            }
            .accessibilityIdentifier("bank-link-open-fhs")

            FTDestructiveButton("Hủy liên kết ngân hàng", systemImage: "wifi.slash", isDisabled: isBusy) {
                confirmUnlink = true
            }
            .accessibilityIdentifier("bank-unlink-button")
            .confirmationDialog(
                "Hủy liên kết tài khoản ngân hàng?",
                isPresented: $confirmUnlink,
                titleVisibility: .visible
            ) {
                Button("Hủy liên kết", role: .destructive) {
                    Task {
                        isBusy = true
                        await appState.disconnectDemoBank()
                        isBusy = false
                        actionFeedback = nil
                    }
                }
                Button("Giữ nguyên", role: .cancel) {}
            } message: {
                Text("Bạn sẽ cần liên kết lại tài khoản ngân hàng trước khi nộp hồ sơ vay mới.")
            }
        }
    }

    private func bankAccountCard(_ account: DemoBankAccount) -> some View {
        let cleanBankName = FTDisplaySanitizer.clean(account.bankName)
        let cleanPurpose = FTDisplaySanitizer.clean(account.accountPurpose)

        return FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .top, spacing: BrandSpacing.xs) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(cleanBankName.isEmpty ? "Tài khoản ngân hàng" : cleanBankName)
                            .font(.headline)
                            .foregroundStyle(BrandColors.textPrimary)
                        Text(account.maskedAccountNumber)
                            .font(.caption.weight(.semibold))
                            .monospaced()
                            .foregroundStyle(BrandColors.textSecondary)
                    }
                    Spacer(minLength: BrandSpacing.xs)
                    if account.isPrimary {
                        StatusBadge(
                            label: "Tài khoản chính",
                            systemImage: "star.fill",
                            foreground: BrandColors.success,
                            background: BrandColors.successSoft
                        )
                    }
                }

                if !cleanPurpose.isEmpty {
                    Text(cleanPurpose)
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textSecondary)
                }

                Divider()

                FTKeyValueRow(
                    "Số dư khả dụng",
                    value: account.hasKnownBalance ? FinTrustFormatters.vnd(account.demoBalanceVnd) : "Chưa có dữ liệu",
                    emphasize: account.hasKnownBalance
                )

                if !account.isPrimary && account.status == "ACTIVE" {
                    FTSecondaryButton("Chọn làm tài khoản chính", systemImage: "star", isDisabled: isBusy) {
                        Task {
                            isBusy = true
                            await appState.selectPrimaryBankAccount(id: account.id)
                            isBusy = false
                        }
                    }
                }
            }
        }
    }

    private func scopeBullet(_ text: String) -> some View {
        HStack(alignment: .top, spacing: BrandSpacing.xs) {
            Image(systemName: "checkmark.circle.fill")
                .font(.caption)
                .foregroundStyle(BrandColors.green)
                .padding(.top, 3)
                .accessibilityHidden(true)
            Text(text)
                .font(.subheadline)
                .foregroundStyle(BrandColors.textPrimary)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func performLink() async {
        isBusy = true
        defer { isBusy = false }
        let result = await appState.linkDemoBankAccounts(
            consentAccepted: consentChecked,
            targetAccountId: selectedAccountId,
            simulateFailure: false
        )
        switch result {
        case .success:
            isError = false
            actionFeedback = "Đã liên kết tài khoản ngân hàng thành công."
        case .failure(let error):
            isError = true
            actionFeedback = error.message
        }
    }
}

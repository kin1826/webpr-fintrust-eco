import SwiftUI

struct BankLinkView: View {
    @Environment(AppState.self) private var appState

    @State private var consentChecked: Bool = false
    @State private var selectedAccountId: String? = nil
    @State private var isBusy: Bool = false
    @State private var actionFeedback: String? = nil
    @State private var isError: Bool = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                DemoDataBanner(
                    modeTitle: "Liên kết ngân hàng demo (Dữ liệu mô phỏng)",
                    detail: "Không sử dụng tài khoản ngân hàng thật hay mật khẩu đăng nhập ngân hàng. Chỉ dùng tài khoản sandbox giả lập."
                )

                statusHeaderCard

                if appState.bankLinkState.status == .linked
                    && appState.consentStatus != .expired
                    && appState.consentStatus != .revoked {
                    linkedAccountsSection
                } else {
                    consentAndLinkSection
                }
            }
            .padding(BrandSpacing.md)
        }
        .background(BrandColors.groupedBackground)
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
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack {
                    Text("Trạng thái liên kết")
                        .font(.headline)
                        .foregroundStyle(BrandColors.navy)
                    Spacer()
                    StatusBadge.bankLink(appState.bankLinkState.status)
                }

                if let reason = appState.bankLinkState.disconnectReason {
                    Label(reason, systemImage: "exclamationmark.triangle.fill")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.danger)
                }

                KeyValueRow("Trạng thái đồng ý dữ liệu", value: appState.consentStatus.labelVi)
                KeyValueRow("Trạng thái đồng bộ", value: appState.onboardingSyncStatus.labelVi)

                if let consentedAt = appState.bankLinkState.consentedAt {
                    KeyValueRow("Thời điểm đồng ý", value: FinTrustFormatters.dateTime(consentedAt))
                }
            }
        }
    }

    private var consentAndLinkSection: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                Text("Phạm vi & mục đích chia sẻ dữ liệu")
                    .font(.headline)
                    .foregroundStyle(BrandColors.navy)

                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    scopeBullet("Đọc số dư demo và lịch sử giao dịch mô phỏng ở chế độ chỉ đọc.")
                    scopeBullet("Dùng để tính điểm tổng sức khỏe tài chính FHS và khóa tài khoản nhận giải ngân mô phỏng.")
                    scopeBullet("Hãy chọn tài khoản chính mà bạn thường nhận thu nhập qua. Nếu lịch sử giao dịch đầy đủ hơn, kết quả đánh giá có thể thuận lợi hơn.")
                }

                Toggle(isOn: $consentChecked) {
                    Text("Tôi đồng ý phạm vi chia sẻ dữ liệu demo để liên kết ngân hàng giả lập")
                        .font(.subheadline)
                }
                .tint(BrandColors.green)

                if appState.bankLinkState.accounts.count > 1 {
                    VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                        Text("Chọn tài khoản demo để liên kết")
                            .font(.subheadline.weight(.medium))
                        Picker("Tài khoản demo", selection: $selectedAccountId) {
                            ForEach(appState.bankLinkState.accounts.filter { $0.status == "ACTIVE" }) { account in
                                Text("\(account.displayLabel) — \(account.accountPurpose)")
                                    .tag(Optional(account.id))
                            }
                        }
                        .pickerStyle(.menu)
                    }
                }

                if let actionFeedback {
                    Label(
                        actionFeedback,
                        systemImage: isError ? "exclamationmark.triangle.fill" : "checkmark.circle.fill"
                    )
                    .font(.subheadline)
                    .foregroundStyle(isError ? BrandColors.danger : BrandColors.success)
                }

                FinTrustPrimaryButton(
                    "Liên kết ngân hàng demo",
                    systemImage: "link.badge.plus",
                    isLoading: isBusy
                ) {
                    Task { await performLink(simulateFailure: false) }
                }
                .disabled(isBusy)

                if appState.isPreview {
                    FinTrustSecondaryButton("Thử mô phỏng lỗi kết nối", systemImage: "wifi.exclamationmark") {
                        Task { await performLink(simulateFailure: true) }
                    }
                }
            }
        }
    }

    private var linkedAccountsSection: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.md) {
            FinTrustCard {
                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    Label("Chọn tài khoản nhận thu nhập chính", systemImage: "lightbulb.fill")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(BrandColors.navy)
                    Text("Hãy chọn tài khoản chính mà bạn thường nhận thu nhập qua. Nếu lịch sử giao dịch đầy đủ hơn, kết quả đánh giá có thể thuận lợi hơn.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                    Text("Lưu ý: Tài khoản được đánh dấu chính không tự cộng điểm FHS.")
                        .font(.caption)
                        .foregroundStyle(BrandColors.info)
                }
            }

            ForEach(appState.bankLinkState.accounts) { account in
                bankAccountCard(account)
            }

            FinTrustPrimaryButton("Xem sức khỏe tài chính FHS", systemImage: "heart.text.square") {
                appState.selectedTab = .fhs
            }
            .accessibilityIdentifier("bank-link-open-fhs")

            FinTrustSecondaryButton("Ngắt kết nối ngân hàng demo (Kiểm trạng thái lỗi)", systemImage: "wifi.slash") {
                Task {
                    isBusy = true
                    await appState.disconnectDemoBank()
                    isBusy = false
                    actionFeedback = nil
                }
            }
            .disabled(isBusy)
        }
    }

    private func bankAccountCard(_ account: DemoBankAccount) -> some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(account.bankName)
                            .font(.headline)
                            .foregroundStyle(BrandColors.navy)
                        Text(account.maskedAccountNumber)
                            .font(.caption.weight(.semibold))
                            .monospaced()
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                    if account.isPrimary {
                        StatusBadge(
                            label: "Tài khoản chính",
                            systemImage: "star.fill",
                            foreground: BrandColors.success,
                            background: BrandColors.successSoft
                        )
                    }
                }

                Text(account.accountPurpose)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)

                Divider()

                KeyValueRow(
                    "Số dư demo",
                    value: account.hasKnownBalance ? FinTrustFormatters.vnd(account.demoBalanceVnd) : "Chưa có giao dịch giải ngân",
                    emphasize: account.hasKnownBalance
                )

                if !account.isPrimary && account.status == "ACTIVE" {
                    FinTrustSecondaryButton("Chọn làm tài khoản chính", systemImage: "star") {
                        Task {
                            isBusy = true
                            await appState.selectPrimaryBankAccount(id: account.id)
                            isBusy = false
                        }
                    }
                    .disabled(isBusy)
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
                .foregroundStyle(.primary)
        }
    }

    private func performLink(simulateFailure: Bool) async {
        isBusy = true
        defer { isBusy = false }
        let result = await appState.linkDemoBankAccounts(
            consentAccepted: consentChecked,
            targetAccountId: selectedAccountId,
            simulateFailure: simulateFailure
        )
        switch result {
        case .success:
            isError = false
            actionFeedback = "Đã liên kết tài khoản ngân hàng demo thành công."
        case .failure(let error):
            isError = true
            actionFeedback = error.message
        }
    }
}

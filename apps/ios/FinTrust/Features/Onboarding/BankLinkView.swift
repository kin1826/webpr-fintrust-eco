import SwiftUI

struct BankLinkView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    let renewFTSConsent: Bool

    init(renewFTSConsent: Bool = false) {
        self.renewFTSConsent = renewFTSConsent
    }

    private enum FlowStep: Equatable {
        case selectBank
        case enterAccount
        case checkingAccount
        case reviewConsent
        case linkingAccount
        case completed
    }

    @State private var showingDemoFaceCapture = false
    @State private var step: FlowStep = .selectBank
    @State private var bankSearchText: String = ""
    @State private var isLoadingCatalog: Bool = false
    @State private var catalogError: String? = nil

    @State private var selectedBank: SimulatedBankCatalogItem? = nil
    @State private var sampleAccountNumber: String = ""
    @State private var preparedSession: BankLinkPrepareSession? = nil

    @State private var isBusyUnlink: Bool = false
    @State private var confirmUnlink: Bool = false
    @State private var stepError: String? = nil
    @FocusState private var isAccountNumberFocused: Bool

    private var isActiveLinked: Bool {
        appState.bankLinkState.status == .linked
            && appState.consentStatus != .expired
            && appState.consentStatus != .revoked
    }

    private var filteredBanks: [SimulatedBankCatalogItem] {
        let query = FinTrustFormatters.normalizedVietnameseSearchText(bankSearchText)
        let source = appState.simulatedBanks
        guard !query.isEmpty else { return source }
        return source.filter { bank in
            let haystack = FinTrustFormatters.normalizedVietnameseSearchText("\(bank.displayName) \(bank.name) \(bank.code)")
            return haystack.contains(query)
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                if appState.kycRecord.status != .verified {
                    kycRequiredCard
                } else if step == .completed {
                    completedLinkCard
                } else if isActiveLinked && !renewFTSConsent {
                    linkedOverviewSection
                } else {
                    switch step {
                    case .selectBank:
                        selectBankStepView
                    case .enterAccount:
                        enterAccountStepView
                    case .checkingAccount:
                        loaderStepCard(
                            title: "Đang kiểm tra tài khoản",
                            subtitle: "Hệ thống đang đối chiếu ngân hàng và số tài khoản mẫu. Chưa ghi nhận đồng ý chia sẻ dữ liệu.",
                            identifier: "bank-checking-loader"
                        )
                    case .reviewConsent:
                        reviewConsentStepView
                    case .linkingAccount:
                        loaderStepCard(
                            title: "Đang liên kết",
                            subtitle: "Đang ghi nhận đồng ý chia sẻ dữ liệu và đồng bộ dữ liệu tài chính mẫu.",
                            identifier: "bank-linking-loader"
                        )
                    case .completed:
                        completedLinkCard
                    }
                }
            }
            .frame(maxWidth: 640)
            .padding(BrandSpacing.md)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(BrandColors.canvas)
        .navigationTitle("Liên kết ngân hàng")
        .navigationBarTitleDisplayMode(.inline)
        .demoFaceCapture(isPresented: $showingDemoFaceCapture) {
            Task { await performConfirmLink() }
        }
        .task {
            if !appState.isPreview {
                await appState.refreshOnboarding()
                await appState.refreshBankLinkStatus()
            }
            if (!isActiveLinked || renewFTSConsent) && appState.kycRecord.status == .verified {
                await loadBankCatalog()
            }
        }
    }

    // MARK: - Precondition: KYC Required

    private var kycRequiredCard: some View {
        FTCard(accentColor: BrandColors.warning, borderColor: BrandColors.warningBorder) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                Label("Cần xác minh căn cước trước", systemImage: "checkmark.shield.fill")
                    .font(.headline)
                    .foregroundStyle(BrandColors.warning)

                Text("Vui lòng hoàn tất bước Xác minh căn cước trước khi liên kết tài khoản ngân hàng mẫu.")
                    .font(.subheadline)
                    .foregroundStyle(BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)

                NavigationLink {
                    KycVerificationView()
                } label: {
                    HStack {
                        Label("Đi tới Xác minh căn cước", systemImage: "arrow.right.circle.fill")
                            .font(.subheadline.weight(.semibold))
                        Spacer()
                        Image(systemName: "chevron.right")
                            .font(.caption.weight(.semibold))
                    }
                    .foregroundStyle(BrandColors.greenDeep)
                    .padding(.horizontal, BrandSpacing.sm)
                    .frame(minHeight: 44)
                    .background(
                        RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                            .fill(BrandColors.successSoft)
                    )
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("bank-link-go-kyc")
            }
        }
    }

    // MARK: - Step 1: Select & Search Bank

    private var selectBankStepView: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.md) {
            if let reason = appState.bankLinkState.disconnectReason, !reason.isEmpty {
                FTInlineBanner(tone: .warning, message: FTDisplaySanitizer.clean(reason))
            }

            FTCard {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    HStack {
                        FTSectionHeader(
                            "Chọn ngân hàng",
                            subtitle: renewFTSConsent
                                ? "Chọn lại đúng ngân hàng và số tài khoản mẫu đã liên kết."
                                : "Chọn ngân hàng mẫu để liên kết dữ liệu tài chính chỉ đọc."
                        )
                        Spacer()
                        simulatedBadge
                    }

                    // Search field
                    HStack(spacing: BrandSpacing.xs) {
                        Image(systemName: "magnifyingglass")
                            .font(.subheadline)
                            .foregroundStyle(BrandColors.textMuted)
                            .accessibilityHidden(true)
                        TextField("Tìm ngân hàng (VD: BIDV, OCB, VPBank)", text: $bankSearchText)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .accessibilityLabel("Tìm ngân hàng")
                            .accessibilityIdentifier("bank-search-field")
                        if !bankSearchText.isEmpty {
                            Button {
                                bankSearchText = ""
                            } label: {
                                Image(systemName: "xmark.circle.fill")
                                    .foregroundStyle(BrandColors.textMuted)
                            }
                            .accessibilityLabel("Xóa từ khóa tìm kiếm")
                        }
                    }
                    .padding(.horizontal, BrandSpacing.sm)
                    .frame(minHeight: 44)
                    .background(
                        RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                            .fill(BrandColors.surfaceMuted)
                    )
                }
            }

            if isLoadingCatalog && appState.simulatedBanks.isEmpty {
                FTLoadingCard("Đang tải danh mục ngân hàng mẫu...")
            } else if let catalogError, appState.simulatedBanks.isEmpty {
                FTErrorCard(
                    title: "Không tải được danh mục ngân hàng",
                    message: catalogError,
                    retryTitle: "Thử lại"
                ) {
                    Task { await loadBankCatalog() }
                }
            } else if filteredBanks.isEmpty {
                FTEmptyCard(
                    title: "Không tìm thấy ngân hàng phù hợp",
                    message: "Thử tìm với tên khác như BIDV, OCB hoặc VPBank.",
                    systemImage: "building.columns",
                    actionTitle: "Xóa tìm kiếm"
                ) {
                    bankSearchText = ""
                }
            } else {
                VStack(spacing: BrandSpacing.sm) {
                    ForEach(filteredBanks) { bank in
                        bankCatalogRow(bank)
                    }
                }
            }
        }
    }

    private func bankCatalogRow(_ bank: SimulatedBankCatalogItem) -> some View {
        Button {
            selectedBank = bank
            stepError = nil
            preparedSession = nil
            sampleAccountNumber = ""
            step = .enterAccount
        } label: {
            FTCard {
                HStack(spacing: BrandSpacing.sm) {
                    Text(String(bank.displayName.prefix(2)).uppercased())
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(BrandColors.greenDeep)
                        .frame(width: 44, height: 44)
                        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(BrandColors.mint))
                        .accessibilityHidden(true)

                    VStack(alignment: .leading, spacing: 2) {
                        HStack(spacing: BrandSpacing.xs) {
                            Text(bank.displayName)
                                .font(.headline)
                                .foregroundStyle(BrandColors.textPrimary)
                            if bank.simulation {
                                simulatedBadge
                            }
                        }
                        Text("\(bank.sampleAccounts.count) số tài khoản mẫu")
                            .font(.caption)
                            .foregroundStyle(BrandColors.textSecondary)
                            .lineLimit(1)
                    }

                    Spacer(minLength: BrandSpacing.xs)

                    Image(systemName: "chevron.right")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(BrandColors.green)
                        .accessibilityHidden(true)
                }
            }
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("bank-catalog-row-\(bank.code)")
        .accessibilityLabel("\(bank.displayName), Mô phỏng")
    }

    // MARK: - Step 2: Enter Sample Account Number (NO OTP, CVV, Password)

    private var enterAccountStepView: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.md) {
            if let stepError {
                FTInlineBanner(tone: .danger, message: stepError)
                    .accessibilityIdentifier("bank-link-error-banner")
            }

            if let bank = selectedBank {
                FTCard(accentColor: BrandColors.green) {
                    HStack(spacing: BrandSpacing.sm) {
                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: BrandSpacing.xs) {
                                Text(bank.displayName)
                                    .font(.headline)
                                    .foregroundStyle(BrandColors.textPrimary)
                                simulatedBadge
                            }
                            Text(bank.name)
                                .font(.caption)
                                .foregroundStyle(BrandColors.textSecondary)
                        }
                        Spacer()
                        Button("Đổi") {
                            stepError = nil
                            step = .selectBank
                        }
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(BrandColors.greenDeep)
                        .frame(minHeight: 44)
                        .accessibilityIdentifier("bank-change-button")
                    }
                }

                FTCard {
                    VStack(alignment: .leading, spacing: BrandSpacing.md) {
                        FTSectionHeader(
                            "Nhập số tài khoản mẫu",
                            subtitle: "Chỉ cần số tài khoản mẫu để kiểm tra liên kết. FinTrust không yêu cầu mật khẩu ngân hàng, OTP, số thẻ hay CVV."
                        )

                        if !appState.profile.fullName.isEmpty {
                            FTKeyValueRow("Người yêu cầu liên kết", value: appState.profile.fullName, emphasize: true)
                            Divider()
                        }

                        FTFormField(
                            label: "Số tài khoản mẫu",
                            helperText: "Nhập bằng bàn phím số hoặc chọn nhanh một số mẫu bên dưới.",
                            isFocused: isAccountNumberFocused
                        ) {
                            TextField("Ví dụ: 012010001001", text: $sampleAccountNumber)
                                .keyboardType(.numberPad)
                                .monospacedDigit()
                                .focused($isAccountNumberFocused)
                                .accessibilityLabel("Số tài khoản mẫu")
                                .accessibilityIdentifier("bank-account-number-field")
                        }

                        if !bank.sampleAccounts.isEmpty {
                            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                                Text("Điền nhanh số tài khoản mẫu")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(BrandColors.textSecondary)

                                ForEach(Array(bank.sampleAccounts.enumerated()), id: \.element.id) { index, sample in
                                    Button {
                                        sampleAccountNumber = sample.accountNumber
                                        stepError = nil
                                        isAccountNumberFocused = false
                                    } label: {
                                        HStack(spacing: BrandSpacing.xs) {
                                            VStack(alignment: .leading, spacing: 1) {
                                                Text(sample.accountNumber)
                                                    .font(.subheadline.weight(.semibold))
                                                    .monospacedDigit()
                                                    .foregroundStyle(BrandColors.greenDeep)
                                                Text(sample.label)
                                                    .font(.caption)
                                                    .foregroundStyle(BrandColors.textSecondary)
                                            }
                                            Spacer()
                                            Text("Điền")
                                                .font(.caption.weight(.semibold))
                                                .foregroundStyle(BrandColors.greenDeep)
                                                .padding(.horizontal, BrandSpacing.xs)
                                                .padding(.vertical, 4)
                                                .background(Capsule().fill(BrandColors.mint))
                                        }
                                        .padding(.horizontal, BrandSpacing.sm)
                                        .padding(.vertical, BrandSpacing.xs)
                                        .frame(minHeight: 44)
                                        .background(
                                            RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                                                .fill(BrandColors.surfaceMuted)
                                        )
                                    }
                                    .buttonStyle(.plain)
                                    .accessibilityIdentifier("bank-sample-fill-\(index)")
                                    .accessibilityLabel("Điền số tài khoản mẫu \(sample.accountNumber), \(sample.label)")
                                }
                            }
                        }

                        FTPrimaryButton("Liên kết", systemImage: "link.badge.plus") {
                            isAccountNumberFocused = false
                            Task { await performPrepareCheck() }
                        }
                        .accessibilityIdentifier("bank-prepare-link-button")

                        HStack(spacing: BrandSpacing.sm) {
                            FTSecondaryButton("Quay lại", systemImage: "chevron.left") {
                                stepError = nil
                                step = .selectBank
                            }
                            .accessibilityIdentifier("bank-enter-back-button")

                            Button("Hủy") {
                                cancelAndDismiss()
                            }
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(BrandColors.textSecondary)
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .accessibilityIdentifier("bank-enter-cancel-button")
                        }
                    }
                }
            }
        }
    }

    // MARK: - Step 3 & 5: Dedicated Loaders

    private func loaderStepCard(title: String, subtitle: String, identifier: String) -> some View {
        FTCard(accentColor: BrandColors.green) {
            VStack(spacing: BrandSpacing.md) {
                ProgressView()
                    .scaleEffect(1.2)
                    .tint(BrandColors.green)
                    .padding(.top, BrandSpacing.sm)

                Text(title)
                    .font(.headline)
                    .foregroundStyle(BrandColors.textPrimary)
                    .accessibilityIdentifier(identifier)

                Text(subtitle)
                    .font(.subheadline)
                    .foregroundStyle(BrandColors.textSecondary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, BrandSpacing.lg)
        }
    }

    // MARK: - Step 4: Consent & Scope Review

    private var reviewConsentStepView: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.md) {
            if let stepError {
                FTInlineBanner(tone: .danger, message: stepError)
                    .accessibilityIdentifier("bank-consent-error-banner")
            }

            if let prepared = preparedSession {
                FTCard(accentColor: BrandColors.green) {
                    VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                        HStack {
                            FTSectionHeader("Xác nhận quyền truy cập dữ liệu")
                            Spacer()
                            simulatedBadge
                        }

                        Divider()

                        FTKeyValueRow("Ngân hàng", value: prepared.bankName, emphasize: true)
                        FTKeyValueRow("Số tài khoản", value: prepared.accountMask, emphasize: true, valueColor: BrandColors.greenDeep)
                            .accessibilityIdentifier("bank-consent-masked-account")
                        if !appState.profile.fullName.isEmpty {
                            FTKeyValueRow("Người yêu cầu liên kết", value: appState.profile.fullName)
                        }
                    }
                }

                FTCard {
                    VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                        FTSectionHeader(
                            "Dữ liệu sẽ sử dụng",
                            subtitle: "Chế độ chỉ đọc — phục vụ tính điểm sức khỏe tài chính mô phỏng."
                        )

                        ForEach(prepared.consent.displayScopesVi, id: \.self) { scope in
                            scopeBullet(scope)
                        }

                        Divider()

                        FTKeyValueRow(
                            "Mục đích",
                            value: prepared.consent.purpose ?? "Tính điểm sức khỏe tài chính mô phỏng"
                        )
                        if let days = prepared.consent.durationDays {
                            FTKeyValueRow("Thời hạn hiệu lực", value: "\(days) ngày")
                        }
                        FTKeyValueRow(
                            "Người được xem",
                            value: prepared.consent.access ?? "FinTrust xử lý dữ liệu mẫu. Đối tác xem kết quả theo quyền chia sẻ của từng hồ sơ vay."
                        )
                        FTKeyValueRow(
                            "Cách hủy",
                            value: prepared.consent.revocation ?? "Hủy liên kết trong Tài khoản để ngừng sử dụng nguồn dữ liệu này."
                        )
                    }
                }

                VStack(spacing: BrandSpacing.sm) {
                    FTPrimaryButton("Đồng ý và liên kết", systemImage: "checkmark.shield.fill") {
                        showingDemoFaceCapture = true
                    }
                    .accessibilityIdentifier("bank-consent-confirm-button")

                    FTSecondaryButton("Quay lại", systemImage: "chevron.left") {
                        // Going back does NOT record consent and preserves selectedBank & sampleAccountNumber
                        stepError = nil
                        step = .enterAccount
                    }
                    .accessibilityIdentifier("bank-consent-back-button")

                    Button("Hủy liên kết") {
                        cancelAndDismiss()
                    }
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.textSecondary)
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .accessibilityIdentifier("bank-consent-cancel-button")
                }
            }
        }
    }

    // MARK: - Step 6: Completed

    private var completedLinkCard: some View {
        let primaryAcc = appState.bankLinkState.primaryAccount ?? appState.bankLinkState.accounts.first
        let bankName = primaryAcc?.bankName ?? preparedSession?.bankName ?? "Ngân hàng mẫu"
        let masked = primaryAcc?.maskedAccountNumber ?? preparedSession?.accountMask ?? "••••"

        return VStack(alignment: .leading, spacing: BrandSpacing.md) {
            FTCard(accentColor: BrandColors.success, borderColor: BrandColors.successBorder) {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    HStack(spacing: BrandSpacing.sm) {
                        Image(systemName: "checkmark.seal.fill")
                            .font(.largeTitle)
                            .foregroundStyle(BrandColors.green)
                            .accessibilityHidden(true)

                        VStack(alignment: .leading, spacing: 2) {
                            Text("Đã liên kết mô phỏng")
                                .font(.title3.weight(.bold))
                                .foregroundStyle(BrandColors.textPrimary)
                                .accessibilityIdentifier("bank-link-completed-title")
                            Text("Dữ liệu tài chính mẫu đã sẵn sàng để tính điểm.")
                                .font(.caption)
                                .foregroundStyle(BrandColors.textSecondary)
                        }
                    }

                    Divider()

                    FTKeyValueRow("Ngân hàng", value: bankName, emphasize: true)
                    FTKeyValueRow("Số tài khoản", value: masked, emphasize: true, valueColor: BrandColors.greenDeep)
                        .accessibilityIdentifier("bank-link-completed-masked")
                    FTKeyValueRow("Trạng thái", value: "Đã liên kết mô phỏng")
                }
            }

            FTPrimaryButton("Tính điểm sức khỏe tài chính", systemImage: "heart.text.square.fill") {
                appState.selectedTab = .fts
                dismiss()
            }
            .accessibilityIdentifier("bank-link-calculate-fts-cta")

            FTSecondaryButton("Quay lại Tài khoản") {
                dismiss()
            }
        }
    }

    // MARK: - Linked Overview (When Returning Later / After Re-login)

    private var linkedOverviewSection: some View {
        let primaryAcc = appState.bankLinkState.primaryAccount ?? appState.bankLinkState.accounts.first

        return VStack(alignment: .leading, spacing: BrandSpacing.md) {
            FTCard(accentColor: BrandColors.success, borderColor: BrandColors.successBorder) {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    HStack {
                        FTSectionHeader("Tài khoản đã liên kết")
                        Spacer()
                        StatusBadge(
                            label: "Đã liên kết mô phỏng",
                            systemImage: "checkmark.seal.fill",
                            foreground: BrandColors.success,
                            background: BrandColors.successSoft
                        )
                        .accessibilityIdentifier("bank-linked-status-badge")
                    }

                    Divider()

                    if let acc = primaryAcc {
                        FTKeyValueRow("Ngân hàng", value: acc.bankName, emphasize: true)
                        FTKeyValueRow("Số tài khoản", value: acc.maskedAccountNumber, emphasize: true, valueColor: BrandColors.greenDeep)
                            .accessibilityIdentifier("bank-linked-masked-number")
                    }
                    FTKeyValueRow("Đồng ý chia sẻ dữ liệu", value: appState.consentStatus.labelVi)
                    if let consentedAt = appState.bankLinkState.consentedAt {
                        FTKeyValueRow("Thời điểm liên kết", value: FinTrustFormatters.dateTime(consentedAt))
                    }
                }
            }

            FTPrimaryButton("Tính điểm sức khỏe tài chính", systemImage: "heart.text.square.fill") {
                appState.selectedTab = .fts
                dismiss()
            }
            .accessibilityIdentifier("bank-link-open-fts")

            FTDestructiveButton("Hủy liên kết ngân hàng", systemImage: "wifi.slash", isDisabled: isBusyUnlink) {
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
                        isBusyUnlink = true
                        await appState.disconnectDemoBank()
                        isBusyUnlink = false
                        preparedSession = nil
                        selectedBank = nil
                        sampleAccountNumber = ""
                        step = .selectBank
                        await loadBankCatalog()
                    }
                }
                Button("Giữ nguyên", role: .cancel) {}
            } message: {
                Text("Bạn sẽ cần liên kết lại tài khoản ngân hàng mẫu trước khi tính điểm mới hoặc nộp hồ sơ vay.")
            }
        }
    }

    // MARK: - Helpers & Actions

    private var simulatedBadge: some View {
        Text("Mô phỏng")
            .font(.caption2.weight(.semibold))
            .foregroundStyle(BrandColors.info)
            .padding(.horizontal, BrandSpacing.xs)
            .padding(.vertical, 4)
            .background(Capsule().fill(BrandColors.infoSoft))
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

    private func loadBankCatalog() async {
        isLoadingCatalog = true
        catalogError = nil
        defer { isLoadingCatalog = false }
        let result = await appState.fetchSimulatedBanks()
        if case .failure(let error) = result {
            catalogError = error.message
        }
    }

    private func performPrepareCheck() async {
        guard let bank = selectedBank else { return }
        stepError = nil
        step = .checkingAccount

        let result = await appState.prepareBankLinkSession(
            bank: bank,
            sampleAccountNumber: sampleAccountNumber
        )
        switch result {
        case .success(let prepared):
            preparedSession = prepared
            stepError = nil
            step = .reviewConsent
        case .failure(let error):
            // Keep selectedBank and sampleAccountNumber intact for easy retry!
            stepError = error.message
            step = .enterAccount
        }
    }

    private func performConfirmLink() async {
        guard let prepared = preparedSession else {
            stepError = "Phiên liên kết không còn hiệu lực. Vui lòng kiểm tra lại tài khoản."
            step = .enterAccount
            return
        }
        stepError = nil
        step = .linkingAccount

        let result = await appState.confirmBankLinkSession(prepared)
        switch result {
        case .success:
            stepError = nil
            step = .completed
        case .failure(let error):
            stepError = error.message
            if error.code == .bankLinkAlreadyInUse {
                preparedSession = nil
                step = .enterAccount
                await appState.cancelBankLinkSession(sessionId: prepared.id)
            } else {
                step = .reviewConsent
            }
        }
    }

    private func cancelAndDismiss() {
        let sessionId = preparedSession?.id
        preparedSession = nil
        stepError = nil
        if let sessionId {
            Task { await appState.cancelBankLinkSession(sessionId: sessionId) }
        }
        dismiss()
    }
}

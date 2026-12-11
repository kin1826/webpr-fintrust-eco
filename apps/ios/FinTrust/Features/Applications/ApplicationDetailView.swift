import SwiftUI

struct ApplicationDetailView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    let application: BorrowerApplication
    @State private var terms: V2LoanTermsDTO?
    @State private var termsError: String?
    @State private var accepting = false
    @State private var confirmTerms = false
    @State private var loadingTerms = false
    @State private var isDownloadingPDF = false
    @State private var downloadedPDFURL: URL?
    @State private var pdfDownloadError: String?

    private var liveApplication: BorrowerApplication {
        appState.allApplications.first(where: { $0.id == application.id }) ?? application
    }

    private var estimatedSnapshotPayment: Estimate? {
        LoanEstimator.estimate(
            amountVnd: liveApplication.requestedAmountVnd,
            termMonths: liveApplication.termMonths,
            annualRateBps: liveApplication.termsSnapshot.annualRateBps
        )
    }

    private var cleanPackageName: String {
        FTDisplaySanitizer.cleanPackageName(liveApplication.packageName)
    }

    private var cleanOrgName: String? {
        FTDisplaySanitizer.cleanOrganization(liveApplication.organizationName)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                statusAndProgressCard

                if liveApplication.status == .awaitingTermsAcceptance {
                    offeredTermsCard
                }

                if let resolvedLoanId = resolvedLoanIdForNavigation {
                    FTCard(accentColor: BrandColors.green, borderColor: BrandColors.successBorder) {
                        VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                            FTSectionHeader(
                                "Khoản vay đã giải ngân (mô phỏng)",
                                subtitle: "Xem lịch trả nợ, dư nợ gốc, thanh toán thủ công hoặc đăng ký AutoPay 19.000 ₫."
                            )
                            NavigationLink(value: LoanRoute(loanId: resolvedLoanId)) {
                                HStack(spacing: BrandSpacing.xs) {
                                    Image(systemName: "calendar.badge.clock")
                                        .font(.subheadline.weight(.semibold))
                                    Text("Xem khoản vay & lịch trả")
                                        .font(.subheadline.weight(.semibold))
                                    Spacer()
                                    Image(systemName: "chevron.right")
                                        .font(.caption.weight(.bold))
                                }
                                .foregroundStyle(.white)
                                .padding(.horizontal, BrandSpacing.md)
                                .padding(.vertical, 10)
                                .frame(maxWidth: .infinity, minHeight: 46)
                                .background(
                                    RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                                        .fill(BrandColors.greenDeep)
                                )
                            }
                            .buttonStyle(.plain)
                            .accessibilityIdentifier("application-open-loan-cta")
                        }
                    }
                }

                if let disbursement = liveApplication.disbursement {
                    disbursementCard(disbursement)
                } else if let payout = liveApplication.payout {
                    payoutStatusCard(payout)
                }

                milestonesCard

                if let blockchainProof = liveApplication.blockchainProof {
                    stellarProofCard(blockchainProof)
                }

                overviewCard

                loanApplicationPDFCard

                termsSnapshotCard

                fhsSummaryCard
            }
            .frame(maxWidth: 640)
            .padding(.horizontal, BrandSpacing.md)
            .padding(.top, BrandSpacing.sm)
            .padding(.bottom, BrandSpacing.lg)
            .frame(maxWidth: .infinity)
        }
        .background(BrandColors.canvas)
        .navigationTitle("Chi tiết hồ sơ")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task {
                        _ = await appState.refreshApplicationDetail(id: liveApplication.id)
                    }
                } label: {
                    Label("Làm mới", systemImage: "arrow.clockwise")
                }
                .accessibilityIdentifier("refresh-application-detail")
            }
        }
        .task(id: "\(liveApplication.id)-\(appState.currentSession?.token ?? "guest")") {
            guard !appState.isPreview, appState.currentSession != nil else { return }
            let previousStatus = liveApplication.status
            if case .success(let refreshed) = await appState.refreshApplicationDetail(id: liveApplication.id) {
                if refreshed.status != previousStatus {
                    await appState.refreshNotifications()
                }
                if refreshed.status == .disbursed || refreshed.loanId != nil {
                    await appState.refreshLoans()
                    await appState.refreshAssessment()
                }
            }
            if AppState.shouldAutoPollApplication(liveApplication) {
                await appState.pollAutoApplicationDetail(id: liveApplication.id)
            }
        }
        .refreshable {
            let previousStatus = liveApplication.status
            if case .success(let refreshed) = await appState.refreshApplicationDetail(id: liveApplication.id) {
                if refreshed.status != previousStatus {
                    await appState.refreshNotifications()
                }
                if refreshed.status == .disbursed || refreshed.loanId != nil {
                    await appState.refreshLoans()
                    await appState.refreshAssessment()
                }
            }
        }
    }

    private var resolvedLoanIdForNavigation: String? {
        if let loanId = liveApplication.loanId, !loanId.isEmpty {
            return loanId
        }
        if let matched = appState.borrowerLoans.first(where: { $0.applicationId == liveApplication.id }) {
            return matched.id
        }
        return nil
    }

    // MARK: - OL-02 Loan Application PDF Card

    private var loanApplicationPDFCard: some View {
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                FTSectionHeader(
                    "Giấy đề nghị vay vốn (PDF)",
                    subtitle: "Tải bản PDF được lập từ thông tin bạn đã xác nhận khi nộp hồ sơ."
                )

                if let pdfDownloadError {
                    FTInlineBanner(tone: .warning, message: pdfDownloadError)
                        .accessibilityIdentifier("application-pdf-error")
                }

                if let pdfURL = downloadedPDFURL {
                    ShareLink(item: pdfURL) {
                        Label("Lưu hoặc chia sẻ PDF", systemImage: "square.and.arrow.up")
                            .font(.subheadline.weight(.semibold))
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .foregroundStyle(.white)
                            .background(BrandColors.green, in: RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous))
                    }
                    .accessibilityIdentifier("application-pdf-share-link")
                }

                FTSecondaryButton(
                    isDownloadingPDF ? "Đang tải PDF..." : (downloadedPDFURL == nil ? "Tải Giấy đề nghị vay vốn (PDF)" : "Tải lại PDF"),
                    systemImage: "doc.fill"
                ) {
                    downloadPDF()
                }
                .disabled(isDownloadingPDF)
                .accessibilityIdentifier("application-pdf-download-cta")
            }
        }
    }

    private func downloadPDF() {
        isDownloadingPDF = true
        pdfDownloadError = nil
        Task {
            defer { isDownloadingPDF = false }
            let result = await appState.downloadLoanApplicationPDF(applicationId: liveApplication.id)
            switch result {
            case .success(let data):
                let safeId = liveApplication.id.replacingOccurrences(of: "/", with: "_")
                let fileURL = FileManager.default.temporaryDirectory
                    .appendingPathComponent("FinTrust-GiayDeNghiVayVon-\(safeId).pdf")
                do {
                    try data.write(to: fileURL, options: .atomic)
                    downloadedPDFURL = fileURL
                } catch {
                    pdfDownloadError = "Không thể lưu tệp PDF tạm thời trên thiết bị."
                }
            case .failure(let error):
                pdfDownloadError = error.message
            }
        }
    }

    // MARK: - 1. Status & Progress Stepper

    private var progressStepIndex: Int {
        if liveApplication.status == .disbursed || liveApplication.disbursement?.status == .disbursed {
            return 4
        }
        if liveApplication.status == .pendingBankConfirmation
            || liveApplication.status == .awaitingTermsAcceptance
            || liveApplication.status == .payoutPending
            || liveApplication.status == .payoutUnknown
            || liveApplication.status == .payoutFailed
            || liveApplication.status == .bankDeclined
            || liveApplication.disbursement != nil {
            return 3
        }
        if liveApplication.status == .analyzing
            || liveApplication.status == .waitingFinTrustAdmin
            || liveApplication.status == .finTrustApproved
            || liveApplication.status == .finTrustDeclined
            || liveApplication.status == .needsMoreInfo
            || liveApplication.status == .assessing
            || liveApplication.status == .decisionPending
            || liveApplication.status == .approved
            || liveApplication.status == .rejected {
            return 2
        }
        return 1
    }

    private var isTerminalDeclined: Bool {
        switch liveApplication.status {
        case .finTrustDeclined, .bankDeclined, .rejected, .termsExpired, .payoutFailed, .cancelled:
            return true
        default:
            return liveApplication.disbursement?.status == .bankDeclined
        }
    }

    private var statusAndProgressCard: some View {
        let accent: Color = isTerminalDeclined
            ? BrandColors.danger
            : (progressStepIndex == 4 ? BrandColors.success : BrandColors.greenDeep)
        let border: Color = isTerminalDeclined ? BrandColors.dangerBorder : BrandColors.borderSubtle

        return FTCard(accentColor: accent, borderColor: border) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .top, spacing: BrandSpacing.xs) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(cleanPackageName)
                            .font(.headline)
                            .foregroundStyle(BrandColors.textPrimary)
                            .fixedSize(horizontal: false, vertical: true)

                        if let cleanOrgName {
                            Text(cleanOrgName)
                                .font(.subheadline)
                                .foregroundStyle(BrandColors.textSecondary)
                        }
                    }
                    Spacer(minLength: BrandSpacing.xs)
                    if let disbursement = liveApplication.disbursement {
                        StatusBadge.disbursement(disbursement.status)
                    } else {
                        StatusBadge.application(liveApplication.status)
                    }
                }

                // Compact 4-step progress bar
                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    HStack(spacing: 6) {
                        ForEach(1...4, id: \.self) { step in
                            Capsule()
                                .fill(stepBarColor(step))
                                .frame(height: 6)
                        }
                    }
                    .accessibilityHidden(true)

                    Text("Bước \(progressStepIndex)/4 · \(stepLabel(for: progressStepIndex))")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(isTerminalDeclined ? BrandColors.danger : BrandColors.greenDeep)
                }

                Text(statusDescription)
                    .font(.subheadline)
                    .foregroundStyle(isTerminalDeclined ? BrandColors.danger : BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)

                if liveApplication.status == .analyzing,
                   let hint = liveApplication.adjudication?.processingStatus.borrowerHintVi {
                    FTInlineBanner(tone: .info, message: hint)
                        .accessibilityIdentifier("application-adjudication-hint")
                }

                if let publicReason = liveApplication.publicReason, !publicReason.isEmpty {
                    let cleanReason = FTDisplaySanitizer.clean(publicReason)
                    if !cleanReason.isEmpty {
                        Divider()
                        Text("Thông báo: \(cleanReason)")
                            .font(.subheadline)
                            .foregroundStyle(BrandColors.textPrimary)
                            .fixedSize(horizontal: false, vertical: true)
                            .accessibilityIdentifier("application-public-reason")
                    }
                } else if let decision = liveApplication.adminDecision {
                    let cleanReason = FTDisplaySanitizer.clean(decision.reason)
                    if !cleanReason.isEmpty {
                        Divider()
                        FTKeyValueRow("Thời điểm cập nhật", value: FinTrustFormatters.dateTime(decision.decidedAt))
                        Text("Nội dung: \(cleanReason)")
                            .font(.subheadline)
                            .foregroundStyle(BrandColors.textPrimary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
    }

    private func stepBarColor(_ step: Int) -> Color {
        if step < progressStepIndex {
            return BrandColors.green
        }
        if step == progressStepIndex {
            return isTerminalDeclined ? BrandColors.danger : BrandColors.greenDeep
        }
        return BrandColors.borderSubtle
    }

    private func stepLabel(for step: Int) -> String {
        switch step {
        case 1: return "Tiếp nhận hồ sơ"
        case 2: return "Xét duyệt hồ sơ"
        case 3: return "Ngân hàng xác nhận"
        default: return "Hoàn tất giải ngân"
        }
    }

    private var statusDescription: String {
        if let disbursement = liveApplication.disbursement {
            switch disbursement.status {
            case .disbursed:
                return "Khoản vay đã được giải ngân thành công vào tài khoản nhận của bạn."
            case .bankDeclined:
                return "Ngân hàng đã từ chối giải ngân cho hồ sơ này."
            case .pendingBankConfirmation:
                return "Hồ sơ đã được FinTrust phê duyệt và đang chờ ngân hàng xác nhận giải ngân."
            }
        }

        switch liveApplication.status {
        case .draft:
            return "Hồ sơ đang ở trạng thái bản nháp."
        case .submitted:
            return "Hồ sơ đã nộp thành công và đang chờ hệ thống tiếp nhận xử lý."
        case .analyzing:
            return "Hồ sơ đang được phân tích trước khi chuyển tới bộ phận xét duyệt."
        case .waitingFinTrustAdmin:
            return "Hồ sơ đang chờ FinTrust xét duyệt. Kéo xuống để cập nhật trạng thái mới nhất."
        case .pendingBankConfirmation, .finTrustApproved, .approved:
            return "FinTrust đã phê duyệt hồ sơ và chuyển tới ngân hàng xác nhận giải ngân."
        case .finTrustDeclined, .rejected:
            return "Hồ sơ chưa đáp ứng điều kiện xét duyệt của FinTrust."
        case .bankDeclined:
            return "Ngân hàng đã từ chối giải ngân cho hồ sơ này."
        case .awaitingTermsAcceptance:
            return "Ngân hàng đã đồng ý đề nghị vay. Vui lòng xem và xác nhận điều khoản bên dưới."
        case .termsExpired:
            return "Điều khoản đề nghị cho hồ sơ này đã hết hiệu lực."
        case .payoutPending:
            return "Lệnh giải ngân đang được xử lý tới tài khoản ngân hàng đã liên kết."
        case .payoutUnknown:
            return "Đang đối soát kết quả giải ngân từ ngân hàng. Tiền chỉ được xác nhận khi hệ thống báo thành công."
        case .payoutFailed:
            return "Lệnh giải ngân chưa thành công. Vui lòng kiểm tra thông báo từ FinTrust."
        case .disbursed:
            return "Khoản vay đã được giải ngân thành công vào tài khoản nhận của bạn."
        case .needsMoreInfo:
            return "FinTrust yêu cầu bổ sung thêm thông tin trước khi tiếp tục xét duyệt."
        case .assessing, .decisionPending:
            return "Hồ sơ đang trong quá trình thẩm định và chờ quyết định."
        case .cancelled:
            return "Hồ sơ đã được hủy."
        }
    }

    // MARK: - 2. Offered Terms (Action Required)

    private var offeredTermsCard: some View {
        FTCard(accentColor: BrandColors.warning, borderColor: BrandColors.warningBorder) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                FTSectionHeader("Điều khoản khoản vay", subtitle: "Xem kỹ thông số và xác nhận để tiếp tục giải ngân.")

                if let terms {
                    FTKeyValueRow("Số tiền duyệt", value: FinTrustFormatters.vnd(terms.amountVnd), emphasize: true, valueColor: BrandColors.greenDeep)
                    Divider()
                    FTKeyValueRow("Kỳ hạn", value: "\(terms.termMonths) tháng")
                    Divider()
                    FTKeyValueRow("Lãi suất năm", value: FinTrustFormatters.annualRatePercent(terms.annualInterestPct))
                    Divider()
                    FTKeyValueRow("Tài khoản nhận", value: terms.accountMask)
                    Divider()
                    FTKeyValueRow("Hiệu lực đến", value: FinTrustFormatters.dateTime(terms.expiresAt))

                    FTPrimaryButton(
                        "Chấp nhận điều khoản",
                        systemImage: "checkmark.seal.fill",
                        isLoading: accepting,
                        isDisabled: accepting
                    ) {
                        confirmTerms = true
                    }
                    .padding(.top, BrandSpacing.xs)
                    .confirmationDialog(
                        "Xác nhận chấp nhận điều khoản khoản vay?",
                        isPresented: $confirmTerms,
                        titleVisibility: .visible
                    ) {
                        Button("Xác nhận") {
                            Task {
                                accepting = true
                                termsError = nil
                                defer { accepting = false }
                                switch await appState.acceptLoanTerms(id: application.id, versionId: terms.id) {
                                case .failure(let error):
                                    termsError = error.message
                                    _ = await appState.refreshApplicationDetail(id: application.id)
                                case .success(let detail):
                                    await appState.refreshNotifications()
                                    if AppState.shouldAutoPollApplication(liveApplication) || detail.application.status == .payoutPending || detail.application.status == .payoutUnknown {
                                        await appState.pollAutoApplicationDetail(id: application.id)
                                    }
                                }
                            }
                        }
                    }
                } else if loadingTerms {
                    HStack(spacing: BrandSpacing.xs) {
                        ProgressView()
                            .tint(BrandColors.green)
                        Text("Đang tải điều khoản...")
                            .font(.subheadline)
                            .foregroundStyle(BrandColors.textSecondary)
                    }
                } else {
                    FTSecondaryButton("Tải điều khoản", systemImage: "arrow.clockwise") {
                        Task { await loadTerms() }
                    }
                }

                if let termsError {
                    FTInlineBanner(tone: .danger, message: FTDisplaySanitizer.clean(termsError))
                }
            }
        }
        .task { await loadTerms() }
    }

    private func loadTerms() async {
        loadingTerms = true
        termsError = nil
        defer { loadingTerms = false }
        switch await appState.fetchLoanTerms(id: application.id) {
        case .success(let value): terms = value
        case .failure(let error): termsError = error.message
        }
    }

    // MARK: - 3. Disbursement & Receipt

    @ViewBuilder
    private func disbursementCard(_ disbursement: DisbursementOrder) -> some View {
        let accent: Color = disbursement.status == .disbursed
            ? BrandColors.success
            : (disbursement.status == .bankDeclined ? BrandColors.danger : BrandColors.warning)

        FTCard(accentColor: accent) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack {
                    FTSectionHeader("Thông tin giải ngân")
                    Spacer()
                    StatusBadge.disbursement(disbursement.status)
                }

                FTKeyValueRow("Tài khoản nhận", value: FTDisplaySanitizer.clean(disbursement.lockedPayoutAccountLabel))
                FTKeyValueRow("Cập nhật lúc", value: FinTrustFormatters.dateTime(disbursement.updatedAt))

                switch disbursement.status {
                case .pendingBankConfirmation:
                    Text("Hồ sơ đang chờ ngân hàng xác nhận lệnh giải ngân.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)

                case .bankDeclined:
                    if let reason = disbursement.reason {
                        let cleanReason = FTDisplaySanitizer.clean(reason)
                        if !cleanReason.isEmpty {
                            FTInlineBanner(tone: .danger, message: "Lý do từ chối: \(cleanReason)")
                        }
                    }

                case .disbursed:
                    if let receipt = disbursement.receipt {
                        Divider()
                        Text("Biên nhận giải ngân")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(BrandColors.greenDeep)
                        FTKeyValueRow("Mã biên nhận", value: receipt.id, emphasize: true)
                        FTKeyValueRow("Mã giao dịch", value: receipt.ledgerEntryId)
                        FTKeyValueRow(
                            "Số tiền đã giải ngân",
                            value: FinTrustFormatters.vnd(receipt.amountVnd),
                            emphasize: true,
                            valueColor: BrandColors.greenDeep
                        )
                        FTKeyValueRow("Thời điểm giải ngân", value: FinTrustFormatters.dateTime(receipt.disbursedAt))

                        if let linkedAcc = appState.bankLinkState.accounts.first(where: { $0.id == receipt.payoutAccountId }),
                           linkedAcc.hasKnownBalance {
                            Divider()
                            FTKeyValueRow(
                                "Số dư cập nhật (\(linkedAcc.maskedAccountNumber))",
                                value: FinTrustFormatters.vnd(linkedAcc.demoBalanceVnd),
                                emphasize: true
                            )
                        }
                    }
                }
            }
        }
    }

    private var milestonesCard: some View {
        let status = liveApplication.status
        let isAutoApproved = liveApplication.decisions?.fintrust?.source == "CONTRACT_AUTOMATION"
            || liveApplication.adjudication?.outcome == .contractPass
        let reachedApproved = [
            ApplicationStatus.finTrustApproved, .approved, .pendingBankConfirmation,
            .awaitingTermsAcceptance, .payoutPending, .payoutUnknown, .payoutFailed, .disbursed
        ].contains(status)
        let reachedTerms = [
            ApplicationStatus.awaitingTermsAcceptance, .termsExpired,
            .payoutPending, .payoutUnknown, .payoutFailed, .disbursed
        ].contains(status)
        let reachedPayout = [
            ApplicationStatus.payoutPending, .payoutUnknown, .payoutFailed, .disbursed
        ].contains(status)
        let payoutDone = status == .disbursed || liveApplication.payout?.status == .success

        let payoutLabel: String = {
            if status == .payoutUnknown || liveApplication.payout?.status == .unknown {
                return "Đang đối soát"
            }
            return "Đang giải ngân"
        }()

        let resultLabel: String = {
            if payoutDone { return "Kết quả giải ngân · Tiền về mô phỏng thành công" }
            if status == .payoutFailed || liveApplication.payout?.status == .failed {
                return "Kết quả giải ngân · Chưa thành công"
            }
            return "Kết quả giải ngân"
        }()

        let items: [(title: String, done: Bool, active: Bool)] = [
            ("Đã nhận hồ sơ · FinTrust đang phân tích", true, status == .submitted || status == .analyzing),
            (isAutoApproved ? "FinTrust tự động duyệt" : "FinTrust xét duyệt", reachedApproved, status == .waitingFinTrustAdmin),
            ("Điều khoản đã sẵn sàng", reachedTerms, status == .awaitingTermsAcceptance),
            (payoutLabel, reachedPayout, status == .payoutPending || status == .payoutUnknown),
            (resultLabel, payoutDone, status == .payoutFailed)
        ]

        return FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                FTSectionHeader("Các mốc xử lý hồ sơ")
                ForEach(Array(items.enumerated()), id: \.offset) { _, step in
                    HStack(spacing: BrandSpacing.xs) {
                        Image(systemName: step.done ? "checkmark.circle.fill" : (step.active ? "clock.fill" : "circle"))
                            .font(.subheadline)
                            .foregroundStyle(
                                step.done ? BrandColors.success : (step.active ? BrandColors.warning : BrandColors.textMuted)
                            )
                            .accessibilityHidden(true)
                        Text(step.title)
                            .font(.subheadline.weight(step.active || step.done ? .semibold : .regular))
                            .foregroundStyle(step.done || step.active ? BrandColors.textPrimary : BrandColors.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
    }

    private func payoutStatusCard(_ payout: LendingPayoutDTO) -> some View {
        let accent: Color = {
            switch payout.status {
            case .success: return BrandColors.success
            case .failed, .cancelled: return BrandColors.danger
            case .pending, .sent, .unknown: return BrandColors.warning
            }
        }()
        return FTCard(accentColor: accent) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                FTSectionHeader("Trạng thái giải ngân (mô phỏng)")
                FTKeyValueRow("Trạng thái", value: payout.status.labelVi, emphasize: true)
                FTKeyValueRow("Số tiền", value: FinTrustFormatters.vnd(payout.amountVnd), emphasize: true, valueColor: BrandColors.greenDeep)
                if let confirmedAt = payout.confirmedAt {
                    FTKeyValueRow("Xác nhận lúc", value: FinTrustFormatters.dateTime(confirmedAt))
                }
            }
        }
        .accessibilityIdentifier("application-payout-status-card")
    }

    // MARK: - 3b. Stellar Blockchain Proof

    private func stellarProofAccentColor(for status: BlockchainProofStatus) -> Color {
        switch status {
        case .pending:
            return BrandColors.info
        case .confirmed:
            return BrandColors.success
        case .failed:
            return BrandColors.warning
        }
    }

    private func stellarProofBorderColor(for status: BlockchainProofStatus) -> Color {
        switch status {
        case .failed:
            return BrandColors.warningBorder
        case .pending, .confirmed:
            return BrandColors.borderSubtle
        }
    }

    private func stellarProofDescription(for status: BlockchainProofStatus) -> String {
        switch status {
        case .pending:
            return "Bằng chứng nộp hồ sơ đang được ghi nhận lên mạng Stellar. Trạng thái xét duyệt hồ sơ vẫn xử lý bình thường; bạn có thể kéo xuống hoặc bấm làm mới để cập nhật."
        case .confirmed:
            return "Bằng chứng nộp hồ sơ đã được ghi nhận trên mạng Stellar và độc lập với kết quả xét duyệt khoản vay."
        case .failed:
            return "Hệ thống chưa thể hoàn tất ghi nhận bằng chứng trên Stellar. Điều này không đồng nghĩa hồ sơ vay bị từ chối — hồ sơ của bạn vẫn được xử lý bình thường."
        }
    }

    @ViewBuilder
    private func stellarProofCard(_ proof: BlockchainProof) -> some View {
        FTCard(
            accentColor: stellarProofAccentColor(for: proof.status),
            borderColor: stellarProofBorderColor(for: proof.status)
        ) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                FTSectionHeader("Bằng chứng Stellar")
                    .accessibilityIdentifier("stellar-proof-section-title")

                StatusBadge.blockchainProof(proof.status)
                    .accessibilityIdentifier("stellar-proof-status")
                    .accessibilityLabel("Trạng thái bằng chứng Stellar: \(proof.status.labelVi)")

                Text(stellarProofDescription(for: proof.status))
                    .font(.subheadline)
                    .foregroundStyle(BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("stellar-proof-description")

                if proof.status == .confirmed {
                    if let confirmedAt = proof.confirmedAt,
                       FinTrustFormatters.parseISO(confirmedAt) != nil {
                        Divider()
                        FTKeyValueRow("Thời điểm xác thực", value: FinTrustFormatters.dateTime(confirmedAt))
                            .accessibilityIdentifier("stellar-proof-confirmed-at")
                    }

                    if let shortTxHash = proof.shortTxHash {
                        Divider()
                        FTKeyValueRow("Mã giao dịch", value: shortTxHash)
                            .accessibilityLabel("Mã giao dịch Stellar: \(shortTxHash)")
                            .accessibilityIdentifier("stellar-proof-tx-hash")
                    }

                    if let explorerURL = proof.explorerURL {
                        Link(destination: explorerURL) {
                            HStack(spacing: BrandSpacing.xs) {
                                Image(systemName: "arrow.up.right.square")
                                    .font(.subheadline.weight(.semibold))
                                    .accessibilityHidden(true)
                                Text("Xem giao dịch")
                                    .font(.subheadline.weight(.semibold))
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                            .frame(maxWidth: .infinity)
                            .frame(minHeight: 44)
                            .padding(.horizontal, BrandSpacing.sm)
                            .padding(.vertical, BrandSpacing.xs)
                            .foregroundStyle(BrandColors.greenDeep)
                            .background(
                                RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                                    .fill(BrandColors.successSoft)
                            )
                            .overlay(
                                RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                                    .stroke(BrandColors.green.opacity(0.25), lineWidth: 1)
                            )
                        }
                        .accessibilityIdentifier("stellar-proof-explorer-link")
                        .accessibilityLabel("Xem giao dịch trên Stellar Explorer Testnet")
                        .accessibilityHint("Mở trình duyệt ngoài để kiểm tra giao dịch xác thực trên Stellar Testnet")
                    }
                }
            }
        }
    }

    // MARK: - 4. Application Overview

    private var overviewCard: some View {
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                FTSectionHeader("Thông tin hồ sơ")

                FTKeyValueRow("Mã hồ sơ", value: liveApplication.id, emphasize: true)
                Divider()
                FTKeyValueRow("Người vay", value: FTDisplaySanitizer.cleanPersonName(liveApplication.borrowerLabel))
                Divider()
                FTKeyValueRow(
                    "Số tiền đề nghị",
                    value: FinTrustFormatters.vnd(liveApplication.requestedAmountVnd),
                    emphasize: true,
                    valueColor: BrandColors.greenDeep
                )
                Divider()
                FTKeyValueRow("Kỳ hạn đề nghị", value: "\(liveApplication.termMonths) tháng")
                Divider()
                FTKeyValueRow("Thời điểm nộp", value: FinTrustFormatters.dateTime(liveApplication.submittedAt))
                if let lockedPayout = liveApplication.lockedPayoutAccountLabel {
                    Divider()
                    FTKeyValueRow("Tài khoản nhận", value: FTDisplaySanitizer.clean(lockedPayout))
                }
                if let estimatedSnapshotPayment {
                    Divider()
                    FTKeyValueRow("Ước tính trả/tháng", value: FinTrustFormatters.vnd(estimatedSnapshotPayment.monthlyVnd), emphasize: true)
                }
            }
        }
    }

    // MARK: - 5. Locked Terms at Submission

    private var termsSnapshotCard: some View {
        let cleanConditions = liveApplication.termsSnapshot.conditions
            .map { FTDisplaySanitizer.clean($0) }
            .filter { !$0.isEmpty }

        return FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                FTSectionHeader(
                    "Điều khoản gói khi nộp",
                    subtitle: "Thông số áp dụng cố định theo thời điểm bạn gửi hồ sơ."
                )

                FTKeyValueRow(
                    "Lãi suất năm",
                    value: FinTrustFormatters.annualRatePercent(fromBps: liveApplication.termsSnapshot.annualRateBps),
                    emphasize: true
                )
                Divider()
                FTKeyValueRow(
                    "Hạn mức gói",
                    value: "\(FinTrustFormatters.compactMillionVnd(liveApplication.termsSnapshot.minAmountVnd)) – \(FinTrustFormatters.compactMillionVnd(liveApplication.termsSnapshot.maxAmountVnd))"
                )
                Divider()
                FTKeyValueRow(
                    "Kỳ hạn gói",
                    value: "\(liveApplication.termsSnapshot.minTermMonths) – \(liveApplication.termsSnapshot.maxTermMonths) tháng"
                )
                Divider()
                FTKeyValueRow("Phương thức trả", value: liveApplication.termsSnapshot.repaymentMethod.labelVi)
                Divider()
                FTKeyValueRow(
                    "FHS tối thiểu",
                    value: liveApplication.termsSnapshot.minFhs.map { "\($0) điểm" } ?? "Không yêu cầu"
                )

                if !cleanConditions.isEmpty {
                    Divider()
                    Text("Điều kiện áp dụng")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(BrandColors.textPrimary)
                    ForEach(cleanConditions, id: \.self) { condition in
                        HStack(alignment: .top, spacing: BrandSpacing.xs) {
                            Image(systemName: "checkmark.circle.fill")
                                .font(.caption)
                                .foregroundStyle(BrandColors.green)
                                .padding(.top, 3)
                                .accessibilityHidden(true)
                            Text(condition)
                                .font(.caption)
                                .foregroundStyle(BrandColors.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
            }
        }
    }

    // MARK: - 6. FHS Summary Link

    private var fhsSummaryCard: some View {
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                FTSectionHeader("Sức khỏe tài chính (FHS)")

                if let assessment = appState.assessment {
                    if let fhs = assessment.fhs {
                        let scaleText = fhs > 100 ? "1.000" : "100"
                        FTKeyValueRow("Điểm tổng FHS", value: "\(fhs) / \(scaleText)", emphasize: true, valueColor: BrandColors.greenDeep)
                    } else {
                        FTKeyValueRow("Điểm tổng FHS", value: "Chưa có dữ liệu")
                    }
                    let cleanInsight = FTDisplaySanitizer.clean(assessment.mockInsight)
                    if !cleanInsight.isEmpty {
                        Text(cleanInsight)
                            .font(.subheadline)
                            .foregroundStyle(BrandColors.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                } else {
                    Text("Mở mục Sức khỏe để theo dõi điểm tổng FHS của tài khoản.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textSecondary)
                }

                FTSecondaryButton("Xem Sức khỏe tài chính", systemImage: "heart.text.square") {
                    appState.selectedTab = .fhs
                    dismiss()
                }
            }
        }
    }
}

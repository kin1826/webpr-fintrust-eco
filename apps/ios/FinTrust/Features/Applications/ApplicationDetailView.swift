import SwiftUI

struct ApplicationDetailView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase

    let application: BorrowerApplication
    @State private var terms: V2LoanTermsDTO?
    @State private var termsError: String?
    @State private var accepting = false
    @State private var confirmTerms = false
    @State private var loadingTerms = false
    @State private var isDownloadingPDF = false
    @State private var downloadedPDFURL: URL?
    @State private var pdfDownloadError: String?
    @State private var detailRefreshError: FinTrustAppError?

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

                ForEach(appState.lookupRequests.filter { $0.applicationId == liveApplication.id }) { request in
                    LookupRequestCard(request: request)
                }

                if let detailRefreshError {
                    FTErrorCard(
                        title: "Chưa cập nhật được tiến độ",
                        message: detailRefreshError.message,
                        retryTitle: "Thử lại"
                    ) {
                        Task { await refreshDetail() }
                    }
                    .accessibilityIdentifier("application-detail-refresh-error")
                }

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

                if liveApplication.borrowerStatus == .disbursed, let disbursement = liveApplication.disbursement {
                    disbursementCard(disbursement)
                } else if let payout = liveApplication.payout {
                    payoutStatusCard(payout)
                } else if let disbursement = liveApplication.disbursement, disbursement.status != .disbursed {
                    disbursementCard(disbursement)
                }

                if let step = progressStepIndex {
                    milestonesCard(currentStep: step)
                }

                if let blockchainProof = liveApplication.blockchainProof {
                    stellarProofCard(blockchainProof)
                }

                overviewCard

                loanApplicationPDFCard

                termsSnapshotCard

                ftsSummaryCard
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
                    Task { await refreshDetail() }
                } label: {
                    Label("Làm mới", systemImage: "arrow.clockwise")
                }
                .accessibilityIdentifier("refresh-application-detail")
            }
        }
        .task(id: foregroundRefreshKey) {
            guard scenePhase == .active, !appState.isPreview, appState.currentSession != nil else { return }
            await refreshDetail()
        }
        .task(id: foregroundPollKey) {
            guard scenePhase == .active, !appState.isPreview, appState.currentSession != nil,
                  AppState.shouldAutoPollApplication(liveApplication) else { return }
            await appState.pollAutoApplicationDetail(id: liveApplication.id) { error in
                detailRefreshError = error
            }
        }
        .task(id: foregroundRefreshKey) {
            guard scenePhase == .active, appState.supportsLookupRequests else { return }
            for _ in 0..<180 {
                if Task.isCancelled { return }
                let request = appState.lookupRequests.first { $0.applicationId == liveApplication.id }
                guard request?.isProcessing == true || AppState.shouldAutoPollApplication(liveApplication) else { return }
                do { try await Task.sleep(for: .seconds(5)) } catch { return }
                await appState.refreshLookupRequests()
            }
        }
        .refreshable { await refreshDetail() }
    }

    private var foregroundRefreshKey: String {
        "\(application.id)-\(appState.currentSession?.token ?? "guest")-\(scenePhase)"
    }

    private var foregroundPollKey: String {
        "\(foregroundRefreshKey)-\(AppState.shouldAutoPollApplication(liveApplication))"
    }

    private func refreshDetail() async {
        let previousStatus = liveApplication.status
        let result = await appState.refreshApplicationDetail(id: application.id)
        guard !Task.isCancelled else { return }
        await appState.refreshLookupRequests()
        switch result {
        case .success(let refreshed):
            detailRefreshError = nil
            if refreshed.status != previousStatus {
                await appState.refreshNotifications()
            }
            if refreshed.status == .disbursed || refreshed.loanId != nil {
                await appState.refreshLoans()
                await appState.refreshAssessment()
            }
        case .failure(let error):
            detailRefreshError = error
        }
    }

    private var resolvedLoanIdForNavigation: String? {
        guard liveApplication.borrowerStatus == .disbursed else { return nil }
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

    private var progressStepIndex: Int? {
        switch liveApplication.borrowerStatus {
        case .draft, .cancelled, .unknown: return nil
        case .submitted: return 1
        case .analyzing, .assessing, .waitingFinTrustAdmin, .decisionPending, .needsMoreInfo,
             .finTrustDeclined, .rejected: return 2
        case .finTrustApproved, .approved, .pendingBankConfirmation, .bankDeclined: return 3
        case .awaitingTermsAcceptance, .termsExpired: return 4
        case .payoutPending, .payoutUnknown, .payoutFailed, .disbursed: return 5
        }
    }

    private var isTerminalProblem: Bool {
        switch liveApplication.borrowerStatus {
        case .finTrustDeclined, .bankDeclined, .rejected, .termsExpired, .payoutFailed:
            return true
        default:
            return false
        }
    }

    private var statusAndProgressCard: some View {
        let accent: Color = isTerminalProblem
            ? BrandColors.danger
            : (liveApplication.borrowerStatus == .disbursed ? BrandColors.success : BrandColors.greenDeep)
        let border: Color = isTerminalProblem ? BrandColors.dangerBorder : BrandColors.borderSubtle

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
                    StatusBadge.application(liveApplication)
                }

                if let step = progressStepIndex {
                    VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                        HStack(spacing: 6) {
                            ForEach(1...5, id: \.self) { segment in
                                Capsule()
                                    .fill(stepBarColor(segment, current: step))
                                    .frame(height: 6)
                            }
                        }
                        .accessibilityHidden(true)

                        Text("Bước \(step)/5 · \(stepLabel(for: step))")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(isTerminalProblem ? BrandColors.danger : BrandColors.greenDeep)
                            .accessibilityIdentifier("application-progress-phase")
                    }
                }

                Text(statusDescription)
                    .font(.subheadline)
                    .foregroundStyle(isTerminalProblem ? BrandColors.danger : BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("application-status-description")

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
                }
            }
        }
    }

    private func stepBarColor(_ step: Int, current: Int) -> Color {
        if step < current { return BrandColors.green }
        if step == current { return isTerminalProblem ? BrandColors.danger : BrandColors.greenDeep }
        return BrandColors.borderSubtle
    }

    private func stepLabel(for step: Int) -> String {
        switch step {
        case 1: return "Tiếp nhận hồ sơ"
        case 2: return "Thẩm định FinTrust"
        case 3: return "Ngân hàng xác nhận"
        case 4: return "Xác nhận điều khoản"
        default: return "Giải ngân"
        }
    }

    private var statusDescription: String {
        switch liveApplication.borrowerStatus {
        case .draft:
            return "Hồ sơ đang ở trạng thái bản nháp."
        case .submitted:
            return "FinTrust đã nhận hồ sơ. Hệ thống sẽ bắt đầu kiểm tra điều kiện vay."
        case .analyzing:
            return liveApplication.adjudication?.processingStatus.borrowerHintVi
                ?? "FinTrust đang thẩm định hồ sơ theo điều kiện của gói vay."
        case .waitingFinTrustAdmin:
            return "Hồ sơ cần FinTrust xét duyệt thủ công. Bạn có thể theo dõi kết quả tại đây."
        case .finTrustApproved, .approved:
            return "FinTrust đã duyệt hồ sơ. Hệ thống đang chuẩn bị bước xử lý tiếp theo."
        case .pendingBankConfirmation:
            return "FinTrust đã duyệt hồ sơ. Hồ sơ đang chờ ngân hàng xác nhận."
        case .finTrustDeclined, .rejected:
            return "FinTrust đã từ chối hồ sơ."
        case .bankDeclined:
            return "Ngân hàng đã từ chối hồ sơ."
        case .awaitingTermsAcceptance:
            return "Vui lòng xem và xác nhận điều khoản để tiếp tục giải ngân."
        case .termsExpired:
            return "Điều khoản đề nghị cho hồ sơ này đã hết hiệu lực."
        case .payoutPending:
            return "Lệnh giải ngân đang được xử lý tới tài khoản đã liên kết."
        case .payoutUnknown:
            return "FinTrust đang đối soát kết quả. Khi giải ngân được xác nhận, biên nhận sẽ xuất hiện tại đây."
        case .payoutFailed:
            return "Giải ngân chưa thành công. Vui lòng kiểm tra thông báo từ FinTrust."
        case .disbursed:
            return "Khoản vay đã được giải ngân thành công vào tài khoản nhận của bạn."
        case .needsMoreInfo:
            return "FinTrust yêu cầu bổ sung thêm thông tin để tiếp tục xét duyệt."
        case .assessing, .decisionPending:
            return "Hồ sơ đang trong quá trình thẩm định và chờ quyết định."
        case .cancelled:
            return "Hồ sơ đã được hủy."
        case .unknown:
            return "FinTrust đang cập nhật thông tin xử lý hồ sơ."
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
                                case .success:
                                    await appState.refreshNotifications()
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

    private func milestonesCard(currentStep: Int) -> some View {
        let status = liveApplication.borrowerStatus

        return FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                FTSectionHeader("Các mốc xử lý hồ sơ")
                ForEach(1...5, id: \.self) { step in
                    let done = step == 1 || step < currentStep || (step == 5 && status == .disbursed)
                    let active = !done && step == currentStep
                    let problem = active && isTerminalProblem
                    let icon = done ? "checkmark.circle.fill" : (problem ? "exclamationmark.circle.fill" : (active ? "clock.fill" : "circle"))
                    let color: Color = done ? BrandColors.success
                        : (problem ? BrandColors.danger : (active ? BrandColors.warning : BrandColors.textMuted))
                    HStack(spacing: BrandSpacing.xs) {
                        Image(systemName: icon)
                            .font(.subheadline)
                            .foregroundStyle(color)
                            .accessibilityHidden(true)
                        Text(milestoneLabel(for: step, currentStep: currentStep))
                            .font(.subheadline.weight(active || done ? .semibold : .regular))
                            .foregroundStyle(done || active ? BrandColors.textPrimary : BrandColors.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityValue(done ? "Đã hoàn tất" : (problem ? "Đã dừng" : (active ? "Bước hiện tại" : "Sắp tới")))
                }
            }
        }
    }

    private func milestoneLabel(for step: Int, currentStep: Int) -> String {
        if step == currentStep {
            return liveApplication.borrowerStatusLabelVi
        }
        if step == 2 && currentStep > 2 {
            return liveApplication.decisions?.fintrust?.source == "CONTRACT_AUTOMATION"
                ? "FinTrust đã duyệt tự động" : "FinTrust đã duyệt"
        }
        if step == 1 { return "Đã nhận hồ sơ" }
        if step == 3 && currentStep > 3 { return "Đã qua bước xác nhận ngân hàng" }
        if step == 4 && currentStep > 4 { return "Đã hoàn tất bước điều khoản" }
        return stepLabel(for: step)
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

    private func stellarProofDescription(for proof: BlockchainProof) -> String {
        switch proof.status {
        case .pending:
            return proof.isTestnet
                ? "Bằng chứng nộp hồ sơ đang được ghi nhận lên Stellar Testnet."
                : "Hệ thống đang ghi nhận bằng chứng nộp hồ sơ."
        case .confirmed:
            if proof.isTestnet {
                return proof.normalizedTxHash == nil
                    ? "Hệ thống đang cập nhật mã giao dịch để đối chiếu trên Testnet."
                    : "Mở giao dịch để đối chiếu bằng chứng nộp hồ sơ trên Stellar Testnet."
            }
            return "Hệ thống đã ghi nhận bằng chứng nộp hồ sơ."
        case .failed:
            return "Hệ thống chưa ghi nhận được bằng chứng nộp hồ sơ. Tiến độ khoản vay được hiển thị ở trên."
        }
    }

    @ViewBuilder
    private func stellarProofCard(_ proof: BlockchainProof) -> some View {
        FTCard(
            accentColor: stellarProofAccentColor(for: proof.status),
            borderColor: stellarProofBorderColor(for: proof.status)
        ) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                FTSectionHeader(
                    proof.isTestnet ? "Bằng chứng Stellar" : "Bằng chứng nộp hồ sơ",
                    subtitle: proof.networkLabelVi
                )
                    .accessibilityIdentifier("stellar-proof-section-title")

                StatusBadge.blockchainProof(proof)
                    .accessibilityIdentifier("stellar-proof-status")

                Text(stellarProofDescription(for: proof))
                    .font(.subheadline)
                    .foregroundStyle(BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("stellar-proof-description")

                if proof.status == .confirmed {
                    if let confirmedAt = proof.confirmedAt,
                       FinTrustFormatters.parseISO(confirmedAt) != nil {
                        Divider()
                        FTKeyValueRow(
                            proof.isTestnet && proof.normalizedTxHash == nil ? "Thời điểm cập nhật" : "Thời điểm xác thực",
                            value: FinTrustFormatters.dateTime(confirmedAt)
                        )
                            .accessibilityIdentifier("stellar-proof-confirmed-at")
                    }

                    if proof.isTestnet, let shortTxHash = proof.shortTxHash {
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
                    "FTS tối thiểu",
                    value: liveApplication.termsSnapshot.minFts.map { "\($0) điểm" } ?? "Không yêu cầu"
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

    // MARK: - 6. FTS Summary Link

    private var ftsSummaryCard: some View {
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                FTSectionHeader("Sức khỏe tài chính (FTS)")

                if let assessment = appState.assessment {
                    if let fts = assessment.fts {
                        let scaleText = fts > 100 ? "1.000" : "100"
                        FTKeyValueRow("Điểm tổng FTS", value: "\(fts) / \(scaleText)", emphasize: true, valueColor: BrandColors.greenDeep)
                    } else {
                        FTKeyValueRow("Điểm tổng FTS", value: "Chưa có dữ liệu")
                    }
                    let cleanInsight = FTDisplaySanitizer.clean(assessment.mockInsight)
                    if !cleanInsight.isEmpty {
                        Text(cleanInsight)
                            .font(.subheadline)
                            .foregroundStyle(BrandColors.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                } else {
                    Text("Mở mục Sức khỏe để theo dõi điểm tổng FTS của tài khoản.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textSecondary)
                }

                FTSecondaryButton("Xem Sức khỏe tài chính", systemImage: "heart.text.square") {
                    appState.selectedTab = .fts
                    dismiss()
                }
            }
        }
    }
}

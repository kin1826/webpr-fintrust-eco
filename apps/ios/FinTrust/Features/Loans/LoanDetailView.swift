import SwiftUI

struct LoanDetailView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    let route: LoanRoute

    @State private var loan: BorrowerLoanDTO?
    @State private var installments: [LoanInstallmentDTO] = []
    @State private var autopay: LoanAutopayDTO?
    @State private var isLoading = false
    @State private var loadError: String?

    // Idempotency-Key lifecycle store for manual repayment and AutoPay fee/authorization
    @State private var idempotencyKeys = LendingIdempotencyKeyStore()
    @State private var confirmingInstallment: LoanInstallmentDTO?
    @State private var paymentFeedback: (tone: FTInlineBanner.Tone, message: String)?

    // AutoPay 19.000 ₫ flow state
    @State private var showAutopayEnrollmentSheet = false
    @State private var autopayAuthorizedChecked = false
    @State private var confirmCancelAutopay = false
    @State private var autopayFeedback: (tone: FTInlineBanner.Tone, message: String)?

    private var activeLoan: BorrowerLoanDTO? {
        appState.borrowerLoans.first(where: { $0.id == route.loanId }) ?? loan
    }

    private var activeInstallments: [LoanInstallmentDTO] {
        appState.installmentsByLoanId[route.loanId] ?? installments
    }

    private var activeAutopay: LoanAutopayDTO? {
        appState.autopayByLoanId[route.loanId] ?? autopay
    }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: BrandSpacing.md) {
                    if isLoading && activeLoan == nil {
                        FTLoadingCard("Đang tải thông tin khoản vay và lịch trả nợ...")
                    } else if let loadError, activeLoan == nil {
                        FTErrorCard(
                            title: "Không tải được thông tin khoản vay",
                            message: FTDisplaySanitizer.clean(loadError),
                            retryTitle: "Thử lại"
                        ) {
                            Task { await loadAll() }
                        }
                    } else if let currentLoan = activeLoan {
                        loanSummaryCard(currentLoan)

                        autopayComparisonCard(currentLoan)

                        if let paymentFeedback {
                            FTInlineBanner(tone: paymentFeedback.tone, message: paymentFeedback.message)
                                .accessibilityIdentifier("loan-payment-feedback")
                        }

                        installmentsSection(currentLoan)
                    } else {
                        FTEmptyCard(
                            title: "Chưa có dữ liệu khoản vay",
                            message: "Khoản vay sẽ hiển thị ngay khi lệnh giải ngân được xác nhận.",
                            systemImage: "banknote"
                        )
                    }
                }
                .frame(maxWidth: 640)
                .padding(.horizontal, BrandSpacing.md)
                .padding(.top, BrandSpacing.sm)
                .padding(.bottom, BrandSpacing.lg)
                .frame(maxWidth: .infinity)
            }
            .background(BrandColors.canvas)
            .navigationTitle("Khoản vay & Lịch trả")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        Task { await loadAll() }
                    } label: {
                        Label("Làm mới", systemImage: "arrow.clockwise")
                    }
                    .accessibilityIdentifier("refresh-loan-detail")
                }
            }
            .task(id: route.loanId) {
                await loadAll()
                if let targetId = route.highlightedInstallmentId {
                    if reduceMotion {
                        proxy.scrollTo(targetId, anchor: .center)
                    } else {
                        withAnimation(.easeInOut(duration: 0.25)) {
                            proxy.scrollTo(targetId, anchor: .center)
                        }
                    }
                }
            }
            .refreshable {
                await loadAll()
            }
        }
        .confirmationDialog(
            "Xác nhận thanh toán kỳ trả nợ?",
            isPresented: Binding(
                get: { confirmingInstallment != nil },
                set: { if !$0 { confirmingInstallment = nil } }
            ),
            titleVisibility: .visible
        ) {
            if let item = confirmingInstallment {
                Button("Thanh toán \(FinTrustFormatters.vnd(item.amountVnd)) (Mô phỏng)") {
                    confirmingInstallment = nil
                    Task { await performManualPayment(for: item) }
                }
            }
            Button("Hủy", role: .cancel) {
                confirmingInstallment = nil
            }
        } message: {
            if let item = confirmingInstallment {
                Text("Kỳ \(item.sequence) · Hạn \(item.dueOn). Giao dịch mô phỏng sẽ chỉ chuyển sang Đã thanh toán sau khi máy chủ xác nhận.")
            }
        }
        .confirmationDialog(
            "Hủy ủy quyền AutoPay?",
            isPresented: $confirmCancelAutopay,
            titleVisibility: .visible
        ) {
            Button("Xác nhận hủy AutoPay", role: .destructive) {
                Task { await performCancelAutopay() }
            }
            Button("Giữ AutoPay", role: .cancel) {}
        } message: {
            Text("Sau khi hủy ủy quyền, các kỳ tiếp theo sẽ quay về thanh toán thủ công và nhắc lịch 3/1 ngày.")
        }
        .sheet(isPresented: $showAutopayEnrollmentSheet) {
            NavigationStack {
                autopayEnrollmentSheet
            }
        }
    }

    // MARK: - 1. Loan Overview

    private func loanSummaryCard(_ currentLoan: BorrowerLoanDTO) -> some View {
        let isSettled = currentLoan.status == .settled
        let title = FTDisplaySanitizer.cleanPackageName(currentLoan.packageName ?? "Khoản vay FinTrust")

        return FTCard(accentColor: isSettled ? BrandColors.success : BrandColors.greenDeep) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .top, spacing: BrandSpacing.xs) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(title)
                            .font(.headline)
                            .foregroundStyle(BrandColors.textPrimary)
                            .fixedSize(horizontal: false, vertical: true)

                        if let org = currentLoan.organizationName.flatMap({ FTDisplaySanitizer.cleanOrganization($0) }) {
                            Text(org)
                                .font(.subheadline)
                                .foregroundStyle(BrandColors.textSecondary)
                        }
                    }
                    Spacer(minLength: BrandSpacing.xs)
                    StatusBadge(
                        label: currentLoan.status.labelVi,
                        systemImage: isSettled ? "checkmark.seal.fill" : "banknote.fill",
                        foreground: isSettled ? BrandColors.success : BrandColors.greenDeep,
                        background: isSettled ? BrandColors.successSoft : BrandColors.successSoft
                    )
                }

                FTInlineBanner(
                    tone: .info,
                    message: "Tiền về mô phỏng · Số liệu khoản vay, dư nợ và lịch trả được đồng bộ từ hệ thống FinTrust."
                )

                Divider()

                FTKeyValueRow("Mã khoản vay", value: currentLoan.id)
                FTKeyValueRow(
                    "Số tiền giải ngân",
                    value: FinTrustFormatters.vnd(currentLoan.amountVnd),
                    emphasize: true,
                    valueColor: BrandColors.greenDeep
                )
                FTKeyValueRow(
                    "Dư nợ gốc còn lại",
                    value: FinTrustFormatters.vnd(currentLoan.outstandingPrincipalVnd),
                    emphasize: true,
                    valueColor: currentLoan.outstandingPrincipalVnd > 0 ? BrandColors.textPrimary : BrandColors.success
                )
                if let nextDue = currentLoan.nextDueOn, !nextDue.isEmpty {
                    FTKeyValueRow("Kỳ đến hạn tiếp theo", value: nextDue, emphasize: true)
                }
                FTKeyValueRow("Gói nhắc & thanh toán", value: (activeAutopay?.status ?? currentLoan.autopayStatus).labelVi)
                FTKeyValueRow("Giải ngân lúc", value: FinTrustFormatters.dateTime(currentLoan.disbursedAt))
                if let settledAt = currentLoan.settledAt {
                    FTKeyValueRow("Tất toán lúc", value: FinTrustFormatters.dateTime(settledAt))
                }
            }
        }
        .accessibilityIdentifier("loan-summary-card")
    }

    // MARK: - 2. Free vs AutoPay (19.000 ₫)

    private func autopayComparisonCard(_ currentLoan: BorrowerLoanDTO) -> some View {
        let status = activeAutopay?.status ?? currentLoan.autopayStatus
        let isActive = status == .active
        let isPending = status == .pending

        return FTCard(
            accentColor: isActive ? BrandColors.green : BrandColors.info,
            borderColor: isActive ? BrandColors.successBorder : BrandColors.borderSubtle
        ) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .top) {
                    FTSectionHeader(
                        "So sánh Free & AutoPay",
                        subtitle: "AutoPay thu phí 19.000 ₫ một lần duy nhất cho toàn kỳ hạn khoản vay này."
                    )
                    Spacer(minLength: BrandSpacing.xs)
                    StatusBadge(
                        label: status.labelVi,
                        systemImage: isActive ? "bolt.badge.checkmark.fill" : (isPending ? "clock.fill" : "hand.tap.fill"),
                        foreground: isActive ? BrandColors.success : (isPending ? BrandColors.warning : BrandColors.info),
                        background: isActive ? BrandColors.successSoft : (isPending ? BrandColors.warningSoft : BrandColors.infoSoft)
                    )
                }

                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    planComparisonRow(
                        title: "Gói Free · Miễn phí",
                        badge: status == .free || status == .cancelled ? "Đang dùng" : nil,
                        bullets: [
                            "Thanh toán thủ công từng kỳ trên ứng dụng.",
                            "Nhắc lịch trước 3 ngày, 1 ngày và nhắc khi trễ hạn."
                        ],
                        highlighted: status == .free || status == .cancelled
                    )

                    planComparisonRow(
                        title: "AutoPay · 19.000 ₫ trọn kỳ hạn một khoản",
                        badge: isActive ? "Đang dùng" : "19.000 ₫ / khoản",
                        bullets: [
                            "Thu phí 19.000 ₫ một lần duy nhất cho toàn bộ kỳ hạn của khoản vay này.",
                            "Tự động trích nợ đúng kỳ sau khi bạn ủy quyền.",
                            "Nhắc trước 10 ngày, 5 ngày, 3 ngày, 1 ngày, cảnh báo thiếu số dư và nhắc trễ hạn."
                        ],
                        highlighted: isActive
                    )
                }

                if let feeStatus = activeAutopay?.feeStatus {
                    FTKeyValueRow("Trạng thái phí AutoPay", value: feeStatus.labelVi)
                }
                if let authorizedAt = activeAutopay?.authorizedAt {
                    FTKeyValueRow("Ủy quyền lúc", value: FinTrustFormatters.dateTime(authorizedAt))
                }

                if let autopayFeedback {
                    FTInlineBanner(tone: autopayFeedback.tone, message: autopayFeedback.message)
                        .accessibilityIdentifier("loan-autopay-feedback")
                }

                if currentLoan.status == .active {
                    let isAutopayFeeTerminalFailure = activeAutopay?.feeStatus == .failed || activeAutopay?.feeStatus == .insufficientFunds
                    if isActive {
                        FTDestructiveButton(
                            "Hủy ủy quyền AutoPay",
                            systemImage: "xmark.circle",
                            isDisabled: appState.isUpdatingAutopay
                        ) {
                            confirmCancelAutopay = true
                        }
                        .accessibilityIdentifier("loan-autopay-cancel-cta")
                    } else if isPending && !isAutopayFeeTerminalFailure {
                        FTInlineBanner(
                            tone: .warning,
                            message: "Yêu cầu kích hoạt AutoPay đang được xử lý hoặc đối soát phí 19.000 ₫."
                        )
                    } else {
                        if isAutopayFeeTerminalFailure {
                            FTInlineBanner(
                                tone: .danger,
                                message: activeAutopay?.feeStatus == .insufficientFunds
                                    ? "Tài khoản không đủ số dư cho phí AutoPay 19.000 ₫. Bạn có thể thử đăng ký lại."
                                    : "Thu phí AutoPay 19.000 ₫ chưa thành công. Bạn có thể thử đăng ký lại."
                            )
                        }
                        FTPrimaryButton(
                            isAutopayFeeTerminalFailure ? "Thử đăng ký AutoPay lại (19.000 ₫)" : "Đăng ký AutoPay (19.000 ₫)",
                            systemImage: "bolt.shield.fill",
                            isDisabled: appState.isUpdatingAutopay
                        ) {
                            autopayAuthorizedChecked = false
                            autopayFeedback = nil
                            showAutopayEnrollmentSheet = true
                        }
                        .accessibilityIdentifier("loan-autopay-enroll-cta")
                    }
                }
            }
        }
    }

    private func planComparisonRow(
        title: String,
        badge: String?,
        bullets: [String],
        highlighted: Bool
    ) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: BrandSpacing.xs) {
                Text(title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 4)
                if let badge {
                    Text(badge)
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(highlighted ? BrandColors.greenDeep : BrandColors.textSecondary)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(
                            Capsule().fill(highlighted ? BrandColors.successSoft : BrandColors.surfaceMuted)
                        )
                }
            }
            ForEach(bullets, id: \.self) { bullet in
                HStack(alignment: .top, spacing: 6) {
                    Image(systemName: "checkmark.circle.fill")
                        .font(.caption2)
                        .foregroundStyle(highlighted ? BrandColors.green : BrandColors.textMuted)
                        .padding(.top, 3)
                        .accessibilityHidden(true)
                    Text(bullet)
                        .font(.caption)
                        .foregroundStyle(BrandColors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .padding(BrandSpacing.sm)
        .background(
            RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                .fill(highlighted ? BrandColors.successSoft.opacity(0.45) : BrandColors.surfaceMuted)
        )
        .overlay(
            RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                .stroke(highlighted ? BrandColors.successBorder : BrandColors.borderSubtle, lineWidth: 1)
        )
    }

    private var autopayEnrollmentSheet: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                FTCard(accentColor: BrandColors.greenDeep) {
                    VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                        FTSectionHeader(
                            "Kích hoạt AutoPay (Mô phỏng)",
                            subtitle: "Phí 19.000 ₫ chỉ thu một lần cho toàn kỳ hạn của khoản vay này."
                        )
                        FTKeyValueRow("Phí dịch vụ", value: "19.000 ₫", emphasize: true, valueColor: BrandColors.greenDeep)
                        Divider()
                        FTKeyValueRow("Phạm vi áp dụng", value: "Toàn kỳ hạn 1 khoản vay")
                        Divider()
                        FTKeyValueRow("Nhắc lịch tự động", value: "Trước 10, 5, 3, 1 ngày & thiếu số dư")
                        Divider()
                        FTKeyValueRow("Phiên bản ủy quyền", value: "AUTOPAY-DEMO-1")
                    }
                }

                FTCard {
                    Toggle(isOn: $autopayAuthorizedChecked) {
                        Text("Tôi đồng ý thanh toán phí mẫu 19.000 ₫ một lần cho toàn kỳ hạn khoản vay này và ủy quyền FinTrust trích nợ tự động đúng kỳ.")
                            .font(.subheadline)
                            .foregroundStyle(BrandColors.textPrimary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .tint(BrandColors.green)
                    .accessibilityIdentifier("autopay-authorization-toggle")
                }

                if let autopayFeedback {
                    FTInlineBanner(tone: autopayFeedback.tone, message: autopayFeedback.message)
                }

                FTPrimaryButton(
                    appState.isUpdatingAutopay ? "Đang kích hoạt AutoPay..." : "Thanh toán 19.000 ₫ & Ủy quyền",
                    systemImage: "checkmark.shield.fill",
                    isLoading: appState.isUpdatingAutopay,
                    isDisabled: !autopayAuthorizedChecked || appState.isUpdatingAutopay
                ) {
                    Task { await performRegisterAutopay() }
                }
                .accessibilityIdentifier("autopay-confirm-register-cta")

                FTSecondaryButton("Đóng") {
                    showAutopayEnrollmentSheet = false
                }
            }
            .padding(BrandSpacing.md)
        }
        .background(BrandColors.canvas)
        .navigationTitle("Đăng ký AutoPay")
        .navigationBarTitleDisplayMode(.inline)
    }

    // MARK: - 3. Repayment Schedule & Manual Payment

    private func installmentsSection(_ currentLoan: BorrowerLoanDTO) -> some View {
        VStack(alignment: .leading, spacing: BrandSpacing.sm) {
            FTSectionHeader(
                "Lịch trả nợ (\(activeInstallments.count) kỳ)",
                subtitle: "Trạng thái đến hạn và quá hạn được cập nhật trực tiếp từ hệ thống."
            )

            if activeInstallments.isEmpty {
                FTEmptyCard(
                    title: "Chưa có lịch trả nợ",
                    message: "Kéo xuống để tải lại lịch trả nợ từ hệ thống.",
                    systemImage: "calendar"
                )
            } else {
                ForEach(activeInstallments) { item in
                    installmentCard(item, loan: currentLoan)
                        .id(item.id)
                }
            }
        }
    }

    private func installmentCard(_ item: LoanInstallmentDTO, loan: BorrowerLoanDTO) -> some View {
        let isHighlighted = route.highlightedInstallmentId == item.id
        let isInFlight = appState.activePaymentInFlightIds.contains(item.id)
            || item.payment?.status == .pending
            || item.payment?.status == .unknown
        let accent: Color = {
            if isHighlighted { return BrandColors.greenDeep }
            switch item.status {
            case .paid: return BrandColors.success
            case .overdue: return BrandColors.danger
            case .due: return BrandColors.warning
            }
        }()

        return FTCard(
            accentColor: accent,
            borderColor: isHighlighted ? BrandColors.green : (item.status == .overdue ? BrandColors.dangerBorder : BrandColors.borderSubtle)
        ) {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                HStack(alignment: .center) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Kỳ \(item.sequence)")
                            .font(.headline)
                            .foregroundStyle(BrandColors.textPrimary)
                        Text("Hạn thanh toán: \(item.dueOn)")
                            .font(.caption)
                            .foregroundStyle(item.status == .overdue ? BrandColors.danger : BrandColors.textSecondary)
                        if item.status == .overdue, let days = item.overdueDays, days > 0 {
                            Text("Quá hạn \(days) ngày")
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(BrandColors.danger)
                        }
                    }
                    Spacer(minLength: BrandSpacing.xs)
                    StatusBadge(
                        label: item.status.labelVi,
                        systemImage: item.status == .paid ? "checkmark.circle.fill" : (item.status == .overdue ? "exclamationmark.triangle.fill" : "calendar"),
                        foreground: item.status == .paid ? BrandColors.success : (item.status == .overdue ? BrandColors.danger : BrandColors.warning),
                        background: item.status == .paid ? BrandColors.successSoft : (item.status == .overdue ? BrandColors.dangerSoft : BrandColors.warningSoft)
                    )
                }

                Divider()

                FTKeyValueRow("Tổng thanh toán kỳ", value: FinTrustFormatters.vnd(item.amountVnd), emphasize: true, valueColor: BrandColors.greenDeep)
                FTKeyValueRow("Tiền gốc", value: FinTrustFormatters.vnd(item.principalVnd))
                FTKeyValueRow("Tiền lãi", value: FinTrustFormatters.vnd(item.interestVnd))

                if let payment = item.payment {
                    if payment.status == .pending || payment.status == .unknown {
                        FTInlineBanner(
                            tone: .warning,
                            message: "\(payment.status.labelVi) (\(payment.method.labelVi)). Vui lòng làm mới để kiểm tra kết quả xác nhận."
                        )
                    } else if (payment.status == .failed || payment.status == .insufficientFunds) && item.status != .paid {
                        FTInlineBanner(
                            tone: .danger,
                            message: (payment.status == .insufficientFunds || payment.failureCode == "INSUFFICIENT_FUNDS")
                                ? "Tài khoản liên kết không đủ số dư cho kỳ thanh toán này. Vui lòng kiểm tra số dư và thử lại."
                                : "Lần thanh toán gần nhất chưa thành công. Bạn có thể thử thanh toán lại."
                        )
                    }

                    if item.status == .paid, let receipt = payment.receipt {
                        Divider()
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Biên nhận thanh toán (mô phỏng)")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(BrandColors.greenDeep)
                            FTKeyValueRow("Mã biên nhận", value: receipt.reference, emphasize: true)
                            FTKeyValueRow("Phương thức", value: payment.method.labelVi)
                            FTKeyValueRow("Xác nhận lúc", value: FinTrustFormatters.dateTime(receipt.confirmedAt))
                        }
                        .accessibilityIdentifier("installment-receipt-\(item.sequence)")
                    }
                }

                if item.status != .paid && loan.status == .active {
                    FTPrimaryButton(
                        isInFlight ? "Đang xử lý thanh toán..." : "Thanh toán kỳ \(item.sequence) (Mô phỏng)",
                        systemImage: "creditcard.fill",
                        isLoading: appState.activePaymentInFlightIds.contains(item.id),
                        isDisabled: isInFlight
                    ) {
                        confirmingInstallment = item
                    }
                    .padding(.top, BrandSpacing.xxs)
                    .accessibilityIdentifier("pay-installment-\(item.sequence)")
                }
            }
        }
    }

    // MARK: - Actions

    private func loadAll() async {
        isLoading = true
        loadError = nil
        defer { isLoading = false }

        switch await appState.fetchLoanDetail(id: route.loanId) {
        case .success(let fetched):
            loan = fetched
        case .failure(let error):
            loadError = error.message
        }

        if case .success(let list) = await appState.fetchLoanInstallments(loanId: route.loanId) {
            installments = list
        }

        if case .success(let ap) = await appState.fetchLoanAutopay(loanId: route.loanId) {
            autopay = ap
        }
    }

    private func performManualPayment(for item: LoanInstallmentDTO) async {
        paymentFeedback = nil
        let key = idempotencyKeys.paymentKey(for: item.id)

        let result = await appState.payInstallment(loanId: route.loanId, installmentId: item.id, idempotencyKey: key)
        idempotencyKeys.recordPaymentOutcome(installmentId: item.id, result: result)

        switch result {
        case .success(let payment):
            if payment.status == .success {
                paymentFeedback = (.success, "Đã thanh toán thành công kỳ \(item.sequence) (mô phỏng).")
            } else if payment.status == .pending || payment.status == .unknown {
                paymentFeedback = (.warning, "\(payment.status.labelVi). Hệ thống sẽ cập nhật khi ngân hàng xác nhận.")
            } else if payment.status == .insufficientFunds || payment.failureCode == "INSUFFICIENT_FUNDS" {
                paymentFeedback = (.danger, "Tài khoản không đủ số dư để thanh toán kỳ \(item.sequence). Vui lòng kiểm tra và thử lại.")
            } else {
                paymentFeedback = (.danger, "Thanh toán kỳ \(item.sequence) chưa thành công. Bạn có thể thử lại.")
            }
            await loadAll()
        case .failure(let error):
            paymentFeedback = (.danger, FTDisplaySanitizer.clean(error.message))
        }
    }

    private func performRegisterAutopay() async {
        autopayFeedback = nil
        let key = idempotencyKeys.autopayRegisterKey(for: route.loanId)
        let result = await appState.registerLoanAutopay(loanId: route.loanId, idempotencyKey: key)
        idempotencyKeys.recordAutopayRegisterOutcome(loanId: route.loanId, result: result)

        switch result {
        case .success(let dto):
            autopay = dto
            if dto.status == .active {
                autopayFeedback = (.success, "Đã kích hoạt AutoPay (19.000 ₫ trọn kỳ hạn khoản vay).")
                showAutopayEnrollmentSheet = false
            } else if dto.feeStatus == .failed || dto.feeStatus == .insufficientFunds {
                autopayFeedback = (.danger, dto.feeStatus?.labelVi ?? "Thu phí AutoPay 19.000 ₫ chưa thành công. Bạn có thể thử lại.")
                showAutopayEnrollmentSheet = false
            } else {
                autopayFeedback = (.warning, "Yêu cầu AutoPay đang ở trạng thái: \(dto.status.labelVi).")
                showAutopayEnrollmentSheet = false
            }
            await loadAll()
        case .failure(let error):
            autopayFeedback = (.danger, FTDisplaySanitizer.clean(error.message))
        }
    }

    private func performCancelAutopay() async {
        autopayFeedback = nil
        let key = "ios-autopay-cancel-\(route.loanId.prefix(12))-\(UUID().uuidString.prefix(8))"
        switch await appState.cancelLoanAutopay(loanId: route.loanId, idempotencyKey: key) {
        case .success(let dto):
            autopay = dto
            if dto.status == .cancelled {
                idempotencyKeys.recordAutopayCancelSuccess(loanId: route.loanId)
            }
            autopayFeedback = (.info, "Đã hủy ủy quyền AutoPay. Khoản vay chuyển sang thanh toán thủ công.")
            await loadAll()
        case .failure(let error):
            autopayFeedback = (.danger, FTDisplaySanitizer.clean(error.message))
        }
    }
}

/// Manages `Idempotency-Key` lifecycle for manual repayment and AutoPay fee/authorization:
/// - Keeps the same key while in-flight, on transport/timeout errors, or on `PENDING`/`UNKNOWN`.
/// - Rotates to a fresh key when Backend confirms a terminal failure (`FAILED`/`INSUFFICIENT_FUNDS`),
///   after confirmed success, or after a confirmed AutoPay cancellation before re-authorizing.
struct LendingIdempotencyKeyStore: Sendable {
    private var paymentKeys: [String: String] = [:]
    private var autopayRegisterKeys: [String: String] = [:]
    private let keyFactory: @Sendable (String) -> String

    init(keyFactory: @escaping @Sendable (String) -> String = { prefix in
        "\(prefix)-\(UUID().uuidString.prefix(12).lowercased())"
    }) {
        self.keyFactory = keyFactory
    }

    mutating func paymentKey(for installmentId: String) -> String {
        if let existing = paymentKeys[installmentId] {
            return existing
        }
        let created = keyFactory("ios-pay-\(installmentId.prefix(12))")
        paymentKeys[installmentId] = created
        return created
    }

    mutating func recordPaymentOutcome(
        installmentId: String,
        result: Result<InstallmentPaymentDTO, FinTrustAppError>
    ) {
        switch result {
        case .success(let payment):
            switch payment.status {
            case .pending, .unknown:
                // Keep exact key for in-flight / reconciliation retries
                break
            case .success, .failed, .insufficientFunds:
                // Terminal outcome confirmed by server -> clear so a deliberate user retry uses a new key
                paymentKeys.removeValue(forKey: installmentId)
            }
        case .failure:
            // Lost response / network / 5xx -> keep exact key for safe replay
            break
        }
    }

    mutating func autopayRegisterKey(for loanId: String) -> String {
        if let existing = autopayRegisterKeys[loanId] {
            return existing
        }
        let created = keyFactory("ios-autopay-\(loanId.prefix(12))")
        autopayRegisterKeys[loanId] = created
        return created
    }

    mutating func recordAutopayRegisterOutcome(
        loanId: String,
        result: Result<LoanAutopayDTO, FinTrustAppError>
    ) {
        switch result {
        case .success(let dto):
            if dto.feeStatus == .failed || dto.feeStatus == .insufficientFunds {
                autopayRegisterKeys.removeValue(forKey: loanId)
            } else if dto.status == .pending || dto.feeStatus == .pending || dto.feeStatus == .unknown {
                // Keep exact key while fee/authorization is pending or unknown
                break
            } else {
                // ACTIVE, CANCELLED, or FREE -> clear so any future re-authorization uses a new key
                autopayRegisterKeys.removeValue(forKey: loanId)
            }
        case .failure:
            // Lost response / network / 5xx -> keep exact key for safe replay
            break
        }
    }

    mutating func recordAutopayCancelSuccess(loanId: String) {
        autopayRegisterKeys.removeValue(forKey: loanId)
    }
}

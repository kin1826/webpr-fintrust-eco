import SwiftUI

struct ApplicationFormView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    let package: PublicPackage

    enum Field: Hashable {
        case amount
        case term
    }

    @State private var amountText: String
    @State private var termText: String
    @State private var selectedPayoutAccountId: String = ""
    @State private var fieldErrors: [String: String] = [:]
    @State private var requestId: String = UUID().uuidString
    @State private var confirmationRequest: DraftApplication? = nil
    @State private var eligibility: BorrowerEligibilityDTO? = nil
    @FocusState private var focusedField: Field?

    struct DraftApplication: Identifiable, Hashable {
        let id = UUID()
        let package: PublicPackage
        let amountVnd: Int
        let termMonths: Int
        let payoutAccountId: String
        let payoutAccountLabel: String
        let requestId: String
    }

    init(package: PublicPackage, initialAmountVnd: Int? = nil, initialTermMonths: Int? = nil) {
        self.package = package
        let defaultAmount = initialAmountVnd ?? min(max(package.terms.minAmountVnd, 20_000_000), package.terms.maxAmountVnd)
        let defaultTerm = initialTermMonths ?? min(max(package.terms.minTermMonths, 12), package.terms.maxTermMonths)
        _amountText = State(initialValue: "\(defaultAmount)")
        _termText = State(initialValue: "\(defaultTerm)")
    }

    private var parsedAmount: Int? {
        let digits = amountText.filter(\.isNumber)
        return Int(digits)
    }

    private var parsedTerm: Int? {
        let digits = termText.filter(\.isNumber)
        return Int(digits)
    }

    private var liveEstimate: Estimate? {
        guard let amount = parsedAmount, let term = parsedTerm else { return nil }
        let errors = LoanEstimator.validate(amountVnd: amount, termMonths: term, against: package.terms)
        guard errors.isEmpty else { return nil }
        return LoanEstimator.estimate(
            amountVnd: amount,
            termMonths: term,
            annualInterestPct: package.terms.annualInterestPct,
            repaymentMethod: package.terms.repaymentMethod
        )
    }

    private var selectedPayoutAccount: DemoBankAccount? {
        appState.linkedBankAccounts.first(where: { $0.id == selectedPayoutAccountId })
            ?? appState.linkedBankAccounts.first(where: { $0.isPrimary })
            ?? appState.linkedBankAccounts.first
    }

    private var minFhsFloorWarningMessage: String? {
        if let floor = eligibility?.floor, !floor.meetsFloor {
            return "Điểm hiện tại dưới ngưỡng của gói. Bạn vẫn có thể gửi hồ sơ để được xét duyệt thủ công."
        }
        guard let minFhs = package.terms.minFhs else { return nil }
        let scaleMax = minFhs > 100 ? 1000 : 100
        let unit = scaleMax == 100 ? "/100" : "/1.000"
        if let assessment = appState.assessment, let currentScore = assessment.fhs {
            if currentScore < minFhs {
                return "Điểm hiện tại dưới ngưỡng của gói. Bạn vẫn có thể gửi hồ sơ để được xét duyệt thủ công."
            }
            return nil
        }
        if appState.assessment?.readinessStatus == .insufficientData {
            return "Tài khoản chưa đủ dữ liệu tính điểm FHS để đối chiếu điểm sàn tối thiểu \(minFhs)\(unit) của gói vay này."
        }
        return "Gói vay yêu cầu điểm sàn FHS tối thiểu \(minFhs)\(unit). Bạn nên tính điểm sức khỏe tài chính trước khi nộp hồ sơ."
    }

    private var inProgressBlockMessage: String? {
        guard let eligibility, !eligibility.canSubmit else { return nil }
        if eligibility.code == FinTrustErrorCode.applicationInProgress.rawValue {
            return eligibility.message ?? "Bạn đang có gói vay cần xử lý, vui lòng đợi"
        }
        return eligibility.message
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                packageSummaryStrip

                if let blockMessage = inProgressBlockMessage {
                    FTCard(accentColor: BrandColors.warning, borderColor: BrandColors.warningBorder) {
                        VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                            FTInlineBanner(tone: .warning, message: blockMessage)
                                .accessibilityIdentifier("application-in-progress-banner")

                            if eligibility?.code == FinTrustErrorCode.applicationInProgress.rawValue {
                                FTSecondaryButton("Xem hồ sơ đang xử lý", systemImage: "doc.text.fill") {
                                    appState.selectedTab = .applications
                                    dismiss()
                                }
                                .accessibilityIdentifier("application-view-existing-cta")
                            }
                        }
                    }
                }

                if let floorWarning = minFhsFloorWarningMessage {
                    FTInlineBanner(tone: .warning, message: floorWarning)
                        .accessibilityIdentifier("application-min-fhs-warning")
                }

                formInputsCard

                if let liveEstimate {
                    estimatePreviewCard(liveEstimate)
                }

                FTPrimaryButton("Xem lại và xác nhận", systemImage: "arrow.right.circle.fill") {
                    focusedField = nil
                    validateAndContinue()
                }
                .accessibilityIdentifier("application-form-continue-cta")
            }
            .frame(maxWidth: 640)
            .padding(BrandSpacing.md)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(BrandColors.canvas)
        .navigationTitle("Đăng ký gói vay")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Đóng") {
                    dismiss()
                }
            }
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("Xong") {
                    focusedField = nil
                }
                .fontWeight(.semibold)
            }
        }
        .onAppear {
            if selectedPayoutAccountId.isEmpty {
                selectedPayoutAccountId = selectedPayoutAccount?.id ?? ""
            }
        }
        .task(id: package.packageVersionId) {
            if case .success(let value) = await appState.fetchApplicationEligibility(packageVersionId: package.packageVersionId) {
                eligibility = value
            }
        }
        .onChange(of: amountText) { _, _ in
            requestId = UUID().uuidString
            fieldErrors.removeValue(forKey: "amountVnd")
        }
        .onChange(of: termText) { _, _ in
            requestId = UUID().uuidString
            fieldErrors.removeValue(forKey: "termMonths")
        }
        .onChange(of: selectedPayoutAccountId) { _, _ in
            requestId = UUID().uuidString
            fieldErrors.removeValue(forKey: "payoutAccountId")
        }
        .navigationDestination(item: $confirmationRequest) { draft in
            ApplicationConfirmationView(
                package: draft.package,
                amountVnd: draft.amountVnd,
                termMonths: draft.termMonths,
                payoutAccountId: draft.payoutAccountId,
                payoutAccountLabel: draft.payoutAccountLabel,
                requestId: draft.requestId,
                onFinishDismiss: {
                    dismiss()
                }
            )
        }
    }

    private var packageSummaryStrip: some View {
        let cleanName = FTDisplaySanitizer.cleanPackageName(package.name)
        let cleanOrg = FTDisplaySanitizer.cleanOrganization(package.organization.name)

        return FTCard(accentColor: BrandColors.greenDeep) {
            VStack(alignment: .leading, spacing: BrandSpacing.xxs) {
                if let cleanOrg {
                    Text(cleanOrg)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(BrandColors.green)
                }
                Text(cleanName)
                    .font(.headline)
                    .foregroundStyle(BrandColors.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)

                HStack(spacing: BrandSpacing.sm) {
                    Text("Lãi suất \(FinTrustFormatters.annualRatePercent(package.terms.annualInterestPct))")
                        .font(.caption.weight(.semibold))
                        .monospacedDigit()
                        .foregroundStyle(BrandColors.greenDeep)

                    Text("·")
                        .foregroundStyle(BrandColors.textMuted)
                        .accessibilityHidden(true)

                    Text(package.terms.repaymentMethod.shortLabelVi)
                        .font(.caption)
                        .foregroundStyle(BrandColors.textSecondary)
                }
            }
        }
    }

    private var formInputsCard: some View {
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                FTSectionHeader("Thông tin khoản vay đề nghị")

                FTFormField(
                    label: "Số tiền muốn vay (VND)",
                    helperText: "Giới hạn: \(FinTrustFormatters.compactMillionVnd(package.terms.minAmountVnd)) – \(FinTrustFormatters.compactMillionVnd(package.terms.maxAmountVnd))"
                        + (parsedAmount.map { " · Đang nhập: \(FinTrustFormatters.vnd($0))" } ?? ""),
                    errorText: fieldErrors["amountVnd"],
                    isFocused: focusedField == .amount
                ) {
                    TextField("Ví dụ: 20000000", text: $amountText)
                        .keyboardType(.numberPad)
                        .monospacedDigit()
                        .focused($focusedField, equals: .amount)
                        .accessibilityLabel("Số tiền muốn vay tính bằng VND")
                        .accessibilityIdentifier("application-amount-field")
                }

                Divider()

                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    FTFormField(
                        label: "Kỳ hạn vay (tháng)",
                        helperText: "Kỳ hạn hợp lệ: \(package.terms.minTermMonths) – \(package.terms.maxTermMonths) tháng",
                        errorText: fieldErrors["termMonths"],
                        isFocused: focusedField == .term
                    ) {
                        HStack(spacing: BrandSpacing.sm) {
                            TextField("Ví dụ: 12", text: $termText)
                                .keyboardType(.numberPad)
                                .monospacedDigit()
                                .focused($focusedField, equals: .term)
                                .accessibilityLabel("Kỳ hạn vay tính bằng tháng")
                                .accessibilityIdentifier("application-term-field")

                            Stepper(
                                "",
                                value: Binding(
                                    get: { parsedTerm ?? package.terms.minTermMonths },
                                    set: { newValue in
                                        let clamped = min(max(newValue, package.terms.minTermMonths), package.terms.maxTermMonths)
                                        termText = "\(clamped)"
                                    }
                                ),
                                in: package.terms.minTermMonths...package.terms.maxTermMonths
                            )
                            .labelsHidden()
                        }
                    }
                }

                Divider()

                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    Text("Tài khoản nhận giải ngân")
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(BrandColors.textPrimary)

                    if appState.linkedBankAccounts.isEmpty {
                        FTInlineBanner(
                            tone: .danger,
                            message: "Chưa có tài khoản ngân hàng đã liên kết. Vui lòng liên kết tài khoản trước khi nộp hồ sơ."
                        )
                    } else if appState.linkedBankAccounts.count == 1, let single = appState.linkedBankAccounts.first {
                        HStack(spacing: BrandSpacing.sm) {
                            Image(systemName: "building.columns.fill")
                                .foregroundStyle(BrandColors.green)
                                .accessibilityHidden(true)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(FTDisplaySanitizer.clean(single.displayLabel))
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(BrandColors.textPrimary)
                                Text(FTDisplaySanitizer.clean(single.accountPurpose))
                                    .font(.caption)
                                    .foregroundStyle(BrandColors.textSecondary)
                            }
                            Spacer()
                            if single.isPrimary {
                                StatusBadge(
                                    label: "Chính",
                                    systemImage: "star.fill",
                                    foreground: BrandColors.success,
                                    background: BrandColors.successSoft
                                )
                            }
                        }
                        .padding(BrandSpacing.sm)
                        .background(
                            RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                                .fill(BrandColors.surfaceMuted)
                        )
                    } else {
                        Picker("Tài khoản nhận giải ngân", selection: $selectedPayoutAccountId) {
                            ForEach(appState.linkedBankAccounts) { account in
                                let cleanLabel = FTDisplaySanitizer.clean(account.displayLabel)
                                Text("\(cleanLabel)\(account.isPrimary ? " (Chính)" : "")")
                                    .tag(account.id)
                            }
                        }
                        .pickerStyle(.menu)
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .padding(.horizontal, BrandSpacing.sm)
                        .background(
                            RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                                .fill(BrandColors.surfaceMuted)
                        )
                        .accessibilityIdentifier("payout-account-picker")
                    }

                    if let error = fieldErrors["payoutAccountId"] {
                        Label(error, systemImage: "exclamationmark.circle.fill")
                            .font(.caption)
                            .foregroundStyle(BrandColors.danger)
                    }
                }
            }
        }
    }

    private func estimatePreviewCard(_ estimate: Estimate) -> some View {
        FTCard(accentColor: BrandColors.green) {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                FTSectionHeader("Ước tính khoản trả")
                FTKeyValueRow(
                    package.terms.repaymentMethod == .equalPrincipal ? "Kỳ đầu dự kiến" : "Trả hàng tháng",
                    value: FinTrustFormatters.vnd(estimate.monthlyVnd),
                    emphasize: true,
                    valueColor: BrandColors.greenDeep
                )
                FTKeyValueRow("Tổng lãi dự kiến", value: FinTrustFormatters.vnd(estimate.totalInterestVnd))
                FTKeyValueRow("Tổng phải trả", value: FinTrustFormatters.vnd(estimate.totalPaidVnd))
            }
        }
    }

    private func validateAndContinue() {
        var errors = LoanEstimator.validate(
            amountVnd: parsedAmount,
            termMonths: parsedTerm,
            against: package.terms
        )
        guard let payoutAccount = selectedPayoutAccount else {
            errors["payoutAccountId"] = "Vui lòng chọn tài khoản ngân hàng đã liên kết."
            fieldErrors = errors
            return
        }
        fieldErrors = errors
        guard errors.isEmpty, let amount = parsedAmount, let term = parsedTerm else {
            return
        }

        confirmationRequest = DraftApplication(
            package: package,
            amountVnd: amount,
            termMonths: term,
            payoutAccountId: payoutAccount.id,
            payoutAccountLabel: FTDisplaySanitizer.clean(payoutAccount.displayLabel),
            requestId: requestId
        )
    }
}

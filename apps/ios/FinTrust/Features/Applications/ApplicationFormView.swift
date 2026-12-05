import SwiftUI

struct ApplicationFormView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    let package: PublicPackage

    @State private var amountText: String
    @State private var termText: String
    @State private var selectedPayoutAccountId: String = ""
    @State private var fieldErrors: [String: String] = [:]
    @State private var requestId: String = UUID().uuidString
    @State private var confirmationRequest: DraftApplication? = nil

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

    var body: some View {
        @Bindable var state = appState

        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                DemoDataBanner(
                    modeTitle: "Gửi hồ sơ mẫu",
                    detail: "Hồ sơ mô phỏng sẽ xuất hiện trong Lender Web sau khi gửi."
                )

                packageSummaryCard

                formInputsCard

                if let liveEstimate {
                    estimatePreviewCard(liveEstimate)
                }

                if appState.isPreview { previewBehaviorCard(state: state) }

                FinTrustPrimaryButton("Xem lại và xác nhận", systemImage: "arrow.right.circle.fill") {
                    validateAndContinue()
                }
            }
            .padding(BrandSpacing.md)
        }
        .background(BrandColors.groupedBackground)
        .navigationTitle("Đăng ký gói vay")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Đóng") {
                    dismiss()
                }
            }
        }
        .onAppear {
            if selectedPayoutAccountId.isEmpty {
                selectedPayoutAccountId = selectedPayoutAccount?.id ?? ""
            }
        }
        .onChange(of: amountText) { _, _ in
            requestId = UUID().uuidString
        }
        .onChange(of: termText) { _, _ in
            requestId = UUID().uuidString
        }
        .onChange(of: selectedPayoutAccountId) { _, _ in
            requestId = UUID().uuidString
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

    private var packageSummaryCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                Text(package.organization.name)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(BrandColors.green)
                Text(package.name)
                    .font(.headline)
                    .foregroundStyle(BrandColors.navy)
                Text("Mã gói: \(package.id) • Phiên bản: \(package.packageVersionId)")
                    .font(.caption2)
                    .monospaced()
                    .foregroundStyle(.secondary)
                if let session = appState.currentSession {
                    Text("Người vay: \(session.displayName)")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
                Text("Lãi suất gói: \(FinTrustFormatters.annualRatePercent(package.terms.annualInterestPct))")
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.secondary)
            }
        }
    }

    private var formInputsCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                Text("Thông tin khoản vay đề nghị")
                    .font(.headline)
                    .foregroundStyle(BrandColors.navy)

                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    Text("Số tiền muốn vay (VND)")
                        .font(.subheadline.weight(.medium))
                    TextField("Ví dụ: 20000000", text: $amountText)
                        .keyboardType(.numberPad)
                        .textFieldStyle(.roundedBorder)
                        .monospacedDigit()
                        .accessibilityLabel("Số tiền muốn vay tính bằng VND")

                    HStack {
                        Text("Giới hạn: \(FinTrustFormatters.compactMillionVnd(package.terms.minAmountVnd)) – \(FinTrustFormatters.compactMillionVnd(package.terms.maxAmountVnd))")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        Spacer()
                        if let amount = parsedAmount {
                            Text(FinTrustFormatters.vnd(amount))
                                .font(.caption.weight(.semibold))
                                .monospacedDigit()
                                .foregroundStyle(BrandColors.navy)
                        }
                    }

                    if let error = fieldErrors["amountVnd"] {
                        Label(error, systemImage: "exclamationmark.circle.fill")
                            .font(.caption)
                            .foregroundStyle(BrandColors.danger)
                    }
                }

                Divider()

                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    Text("Kỳ hạn vay (tháng)")
                        .font(.subheadline.weight(.medium))

                    HStack(spacing: BrandSpacing.sm) {
                        TextField("Ví dụ: 12", text: $termText)
                            .keyboardType(.numberPad)
                            .textFieldStyle(.roundedBorder)
                            .monospacedDigit()
                            .accessibilityLabel("Kỳ hạn vay tính bằng tháng")

                        Stepper(
                            "",
                            value: Binding(
                                get: { parsedTerm ?? package.terms.minTermMonths },
                                set: { newValue in
                                    let clamped = min(max(newValue, package.terms.minTermMonths), package.terms.maxTermMonths)
                                    termText = "\(clamped)"
                                    fieldErrors.removeValue(forKey: "termMonths")
                                }
                            ),
                            in: package.terms.minTermMonths...package.terms.maxTermMonths
                        )
                        .labelsHidden()
                    }

                    Text("Kỳ hạn hợp lệ: \(package.terms.minTermMonths) – \(package.terms.maxTermMonths) tháng")
                        .font(.caption)
                        .foregroundStyle(.secondary)

                    if let error = fieldErrors["termMonths"] {
                        Label(error, systemImage: "exclamationmark.circle.fill")
                            .font(.caption)
                            .foregroundStyle(BrandColors.danger)
                    }
                }

                Divider()

                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    Text("Tài khoản nhận đã liên kết")
                        .font(.subheadline.weight(.medium))

                    if appState.linkedBankAccounts.isEmpty {
                        Label("Chưa có tài khoản ngân hàng đã liên kết.", systemImage: "exclamationmark.triangle.fill")
                            .font(.caption)
                            .foregroundStyle(BrandColors.danger)
                    } else if appState.linkedBankAccounts.count == 1, let single = appState.linkedBankAccounts.first {
                        HStack {
                            Image(systemName: "building.columns.fill")
                                .foregroundStyle(BrandColors.green)
                                .accessibilityHidden(true)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(single.displayLabel)
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(BrandColors.navy)
                                Text(single.accountPurpose)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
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
                        .padding(BrandSpacing.xs)
                        .background(
                            RoundedRectangle(cornerRadius: BrandRadius.sm, style: .continuous)
                                .fill(BrandColors.groupedBackground)
                        )
                    } else {
                        Picker("Tài khoản nhận giải ngân", selection: $selectedPayoutAccountId) {
                            ForEach(appState.linkedBankAccounts) { account in
                                Text("\(account.displayLabel)\(account.isPrimary ? " (Chính)" : "")")
                                    .tag(account.id)
                            }
                        }
                        .pickerStyle(.menu)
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
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                Text("Ước tính nhanh")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.navy)
                KeyValueRow("Trả hàng tháng", value: FinTrustFormatters.vnd(estimate.monthlyVnd), emphasize: true)
                KeyValueRow("Tổng lãi dự kiến", value: FinTrustFormatters.vnd(estimate.totalInterestVnd))
            }
        }
    }

    private func previewBehaviorCard(state: AppState) -> some View {
        @Bindable var bindableState = state
        return FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                Text("Kịch bản gửi Preview")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
                Picker("Kịch bản gửi", selection: $bindableState.previewSubmitBehavior) {
                    ForEach(PreviewSubmitBehavior.allCases) { behavior in
                        Text(behavior.labelVi).tag(behavior)
                    }
                }
                .pickerStyle(.segmented)

                Text("Request ID hiện tại: \(requestId)")
                    .font(.caption2)
                    .monospaced()
                    .foregroundStyle(.secondary)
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
            payoutAccountLabel: payoutAccount.displayLabel,
            requestId: requestId
        )
    }
}


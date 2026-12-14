import SwiftUI

struct ApplicationConfirmationView: View {
    @Environment(AppState.self) private var appState

    let package: PublicPackage
    let amountVnd: Int
    let termMonths: Int
    let payoutAccountId: String
    let payoutAccountLabel: String
    let requestId: String
    var loanProfileDraft: LoanProfileDraft? = nil
    var draftStatus: String = ""
    var onSaveDraft: (() -> Void)? = nil
    var onSubmitted: (() -> Void)? = nil
    let onEdit: (LoanApplicationStep?, [String: String]) -> Void
    let onFinishDismiss: () -> Void

    @State private var isSending = false
    @State private var allowsAssessment = false
    @State private var borrowerConfirmed = false
    @State private var submittedApplication: BorrowerApplication? = nil
    @State private var submissionError: FinTrustAppError? = nil

    private var estimate: Estimate? {
        LoanEstimator.estimate(
            amountVnd: amountVnd,
            termMonths: termMonths,
            annualInterestPct: package.terms.annualInterestPct,
            repaymentMethod: package.terms.repaymentMethod
        )
    }

    private var cleanOrgName: String {
        FTDisplaySanitizer.cleanOrganization(package.organization.name) ?? package.organization.kind.labelVi
    }

    private var canSubmit: Bool {
        !isSending && !appState.isSubmittingApplication && (appState.isPreview || allowsAssessment)
            && (loanProfileDraft == nil || borrowerConfirmed)
    }

    private var reviewFieldErrors: [String: String] {
        var errors = loanProfileDraft?.validateAllInputSteps() ?? [:]
        errors.merge(LoanEstimator.validate(amountVnd: amountVnd, termMonths: termMonths, against: package.terms)) {
            current, _ in current
        }
        if !appState.linkedBankAccounts.contains(where: { $0.id == payoutAccountId }) {
            errors["payoutAccountId"] = "Tài khoản nhận giải ngân không còn khả dụng. Vui lòng chọn lại."
        }
        return errors
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                if let submittedApplication {
                    successStateView(submittedApplication)
                } else {
                    reviewStateView
                }
            }
            .frame(maxWidth: 640)
            .padding(BrandSpacing.md)
            .frame(maxWidth: .infinity)
        }
        .background(BrandColors.canvas)
        .navigationTitle(submittedApplication == nil ? "Xác nhận gửi hồ sơ" : "Đã gửi hồ sơ")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if submittedApplication == nil {
                ToolbarItem(placement: .topBarLeading) {
                    Button {
                        onEdit(nil, [:])
                    } label: {
                        Label("Quay lại", systemImage: "chevron.left")
                    }
                    .disabled(isSending)
                    .accessibilityIdentifier("application-confirm-nav-back")
                }
            }
            if let onSaveDraft, submittedApplication == nil {
                ToolbarItem(placement: .primaryAction) {
                    Button("Lưu nháp", action: onSaveDraft)
                        .disabled(isSending)
                }
            }
        }
        .navigationBarBackButtonHidden()
        .interactiveDismissDisabled(isSending)
    }

    private var isBelowPackageFloor: Bool {
        guard let minFts = package.terms.minFts,
              let currentScore = appState.assessment?.fts else {
            return false
        }
        return currentScore < minFts
    }

    @ViewBuilder
    private var reviewStateView: some View {
        if !draftStatus.isEmpty {
            Text(draftStatus).font(.caption).foregroundStyle(BrandColors.textSecondary)
                .accessibilityIdentifier("application-confirmation-draft-status")
        }
        if let submissionError {
            let isInProgress = submissionError.code == .applicationInProgress
            let isStalePackage = submissionError.code == .packageVersionStale
            let displayMessage = isInProgress
                ? (submissionError.message.isEmpty ? "Bạn đang có gói vay cần xử lý, vui lòng đợi" : submissionError.message)
                : FTDisplaySanitizer.clean(submissionError.message)
            let returnToEdit = !submissionError.fieldErrors.isEmpty ||
                [.validation, .preconditionFailed, .invalidState, .notFound, .idempotencyConflict].contains(submissionError.code)
            let actionTitle: String = {
                if submissionError.code == .unauthenticated { return "Đăng nhập lại" }
                if isInProgress { return "Xem hồ sơ đang xử lý" }
                if isStalePackage { return "Mở phiên bản mới" }
                return returnToEdit ? "Quay lại chỉnh sửa" : "Thử gửi lại"
            }()

            FTErrorCard(
                title: isStalePackage ? "Gói vay đã cập nhật" : isInProgress ? "Đã có hồ sơ đang xử lý" : "Gửi hồ sơ chưa thành công",
                message: displayMessage,
                retryTitle: actionTitle
            ) {
                if submissionError.code == .unauthenticated {
                    appState.selectedTab = .account
                    onFinishDismiss()
                } else if isInProgress {
                    appState.selectedTab = .applications
                    onFinishDismiss()
                } else if isStalePackage {
                    onSaveDraft?()
                    onFinishDismiss()
                } else if returnToEdit {
                    onEdit(nil, submissionError.fieldErrors)
                } else {
                    performSubmit()
                }
            }
            .accessibilityIdentifier(isInProgress ? "application-in-progress-error-card" : "application-submit-error-card")

            if !submissionError.fieldErrors.isEmpty {
                FTCard(accentColor: BrandColors.danger, borderColor: BrandColors.danger) {
                    VStack(alignment: .leading, spacing: BrandSpacing.xxs) {
                        Text("Chi tiết trường cần bổ sung")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(BrandColors.danger)
                        ForEach(submissionError.fieldErrors.keys.sorted(), id: \.self) { key in
                            if let msg = submissionError.fieldErrors[key] {
                                Text("• \(msg)")
                                    .font(.caption)
                                    .foregroundStyle(BrandColors.textPrimary)
                            }
                        }
                    }
                }
            }
        }

        if !isSending {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                Text("Bước 5/5 · Xem lại và xác nhận")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.textSecondary)
                ForEach(LoanApplicationStep.inputSteps) { step in
                    Button {
                        onEdit(step, [:])
                    } label: {
                        Label("Sửa bước \(step.rawValue) · \(step.shortTitleVi)", systemImage: "pencil")
                    }
                    .font(.subheadline)
                    .tint(BrandColors.greenDeep)
                    .accessibilityIdentifier("application-confirm-edit-step-\(step.rawValue)")
                }
            }
            .padding(.vertical, BrandSpacing.xs)
        }

        if isBelowPackageFloor {
            FTInlineBanner(
                tone: .warning,
                message: "Điểm hiện tại dưới ngưỡng của gói. Bạn vẫn có thể gửi hồ sơ để được xét duyệt thủ công."
            )
            .accessibilityIdentifier("confirmation-min-fts-warning")
        }

        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                FTSectionHeader("Tóm tắt hồ sơ vay", subtitle: "Kiểm tra lại thông tin trước khi xác nhận gửi.")

                if let session = appState.currentSession {
                    FTKeyValueRow("Người vay", value: FTDisplaySanitizer.cleanPersonName(session.displayName), emphasize: true)
                    Divider()
                }
                FTKeyValueRow("Tổ chức cho vay", value: cleanOrgName)
                Divider()
                FTKeyValueRow("Gói vay", value: FTDisplaySanitizer.cleanPackageName(package.name))
                Divider()
                FTKeyValueRow("Số tiền đề nghị", value: FinTrustFormatters.vnd(amountVnd), emphasize: true, valueColor: BrandColors.greenDeep)
                Divider()
                FTKeyValueRow("Kỳ hạn", value: "\(termMonths) tháng", emphasize: true)
                Divider()
                FTKeyValueRow("Lãi suất năm", value: FinTrustFormatters.annualRatePercent(package.terms.annualInterestPct))
                Divider()
                FTKeyValueRow("Phương thức trả", value: package.terms.repaymentMethod.labelVi)
                Divider()
                FTKeyValueRow("Tài khoản nhận", value: FTDisplaySanitizer.clean(payoutAccountLabel))
                if let estimate {
                    Divider()
                    FTKeyValueRow(
                        package.terms.repaymentMethod == .equalPrincipal ? "Kỳ đầu ước tính" : "Ước tính/tháng",
                        value: FinTrustFormatters.vnd(estimate.monthlyVnd),
                        emphasize: true,
                        valueColor: BrandColors.greenDeep
                    )
                }
            }
        }

        if let loanProfileDraft {
            FTCard {
                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    FTSectionHeader(
                        "Bước 5/5 · Hồ sơ đề nghị vay vốn",
                        subtitle: "Dữ liệu này được gửi kèm để lập Giấy đề nghị vay vốn (PDF)."
                    )
                    FTKeyValueRow("Họ và tên", value: loanProfileDraft.borrowerName, emphasize: true)
                    Divider()
                    FTKeyValueRow("Nghề nghiệp", value: loanProfileDraft.borrowerOccupation)
                    if let net = loanProfileDraft.computedMonthlyNetIncomeVnd {
                        Divider()
                        FTKeyValueRow("Thu nhập ròng/tháng", value: FinTrustFormatters.vnd(net), emphasize: true, valueColor: BrandColors.greenDeep)
                    }
                    Divider()
                    FTKeyValueRow("Lịch sử quá hạn", value: loanProfileDraft.overdueHistory.labelVi)
                    Divider()
                    FTKeyValueRow("Mục đích vay", value: loanProfileDraft.loanPurpose)
                    Divider()
                    FTKeyValueRow("Nguồn trả nợ", value: loanProfileDraft.repaymentSource)
                }
            }

            FTCard {
                Toggle(isOn: $borrowerConfirmed) {
                    Text("Tôi xác nhận toàn bộ thông tin trong Giấy đề nghị vay vốn là trung thực và đồng ý gửi hồ sơ.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .tint(BrandColors.green)
                .accessibilityIdentifier("application-borrower-confirmed-toggle")
            }
        }

        if !appState.isPreview {
            FTCard {
                Toggle(isOn: $allowsAssessment) {
                    Text("Tôi đồng ý để FinTrust đánh giá dữ liệu tài chính và chia sẻ kết quả với \(cleanOrgName) trong 30 ngày.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .tint(BrandColors.green)
                .accessibilityIdentifier("application-assessment-consent")
            }
        }

        VStack(spacing: BrandSpacing.sm) {
            FTPrimaryButton(
                isSending ? "Đang gửi hồ sơ..." : "Xác nhận gửi hồ sơ",
                systemImage: "paperplane.fill",
                isLoading: isSending,
                isDisabled: !canSubmit
            ) {
                performSubmit()
            }
            .accessibilityIdentifier("application-confirm-submit-cta")

            if !isSending {
                FTSecondaryButton("Quay lại chỉnh sửa", systemImage: "chevron.left") {
                    onEdit(nil, [:])
                }
                .accessibilityIdentifier("application-confirm-back-cta")

                if !borrowerConfirmed || (!appState.isPreview && !allowsAssessment) {
                    Text("Kiểm tra và chọn các ô xác nhận ở trên để gửi hồ sơ.")
                        .font(.footnote)
                        .foregroundStyle(BrandColors.textSecondary)
                }
            }
        }
    }

    private func successStateView(_ application: BorrowerApplication) -> some View {
        VStack(alignment: .leading, spacing: BrandSpacing.md) {
            FTCard(accentColor: BrandColors.success, borderColor: BrandColors.successBorder) {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    HStack(spacing: BrandSpacing.sm) {
                        Image(systemName: "checkmark.seal.fill")
                            .font(.largeTitle)
                            .foregroundStyle(BrandColors.green)
                            .accessibilityHidden(true)

                        VStack(alignment: .leading, spacing: 2) {
                            Text("Gửi hồ sơ thành công")
                                .font(.title3.weight(.bold))
                                .foregroundStyle(BrandColors.textPrimary)
                            Text("Theo dõi tiến độ trong Hồ sơ của tôi.")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(BrandColors.greenDeep)
                            .fixedSize(horizontal: false, vertical: true)
                            .accessibilityIdentifier("submitted-analyzing-message")
                        }
                    }

                    Divider()

                    FTKeyValueRow("Mã hồ sơ", value: application.id, emphasize: true)
                        .accessibilityIdentifier("submitted-application-id")
                    FTKeyValueRow("Trạng thái", value: FTDisplaySanitizer.clean(application.borrowerStatusLabelVi))
                    if let floor = application.ftsFloorAssessment, floor.outcome == .belowFloor {
                        FTKeyValueRow("Đối chiếu điểm sàn", value: floor.outcome.labelVi)
                    }
                    FTKeyValueRow("Gói vay", value: FTDisplaySanitizer.cleanPackageName(application.packageName))
                    FTKeyValueRow("Số tiền", value: FinTrustFormatters.vnd(application.requestedAmountVnd), emphasize: true, valueColor: BrandColors.greenDeep)
                    FTKeyValueRow("Kỳ hạn", value: "\(application.termMonths) tháng")
                    if let lockedAccount = application.lockedPayoutAccountLabel {
                        FTKeyValueRow("Tài khoản nhận", value: FTDisplaySanitizer.clean(lockedAccount))
                    }
                    FTKeyValueRow("Thời điểm gửi", value: FinTrustFormatters.dateTime(application.submittedAt))
                }
            }

            FTPrimaryButton("Xem trong Hồ sơ của tôi", systemImage: "doc.text.fill") {
                appState.selectedTab = .applications
                onFinishDismiss()
            }
            .accessibilityIdentifier("submitted-view-applications-cta")

            FTSecondaryButton("Đóng") {
                onFinishDismiss()
            }
        }
    }

    private func performSubmit() {
        guard canSubmit else { return }
        let errors = reviewFieldErrors
        guard errors.isEmpty else {
            onEdit(nil, errors)
            return
        }
        isSending = true
        submissionError = nil
        let loanProfile = loanProfileDraft?.toLoanProfilePayload(borrowerConfirmed: borrowerConfirmed)
        Task {
            defer { isSending = false }
            let result = await appState.submitApplication(
                package: package,
                amountVnd: amountVnd,
                termMonths: termMonths,
                requestId: requestId,
                payoutAccountId: payoutAccountId,
                loanProfile: loanProfile
            )
            switch result {
            case .success(let created):
                onSubmitted?()
                submittedApplication = created
            case .failure(let error):
                submissionError = error
            }
        }
    }
}

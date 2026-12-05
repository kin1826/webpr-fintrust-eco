import SwiftUI

struct ApplicationConfirmationView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    let package: PublicPackage
    let amountVnd: Int
    let termMonths: Int
    let payoutAccountId: String
    let payoutAccountLabel: String
    let requestId: String
    let onFinishDismiss: () -> Void

    @State private var allowsAssessment = false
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

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                if let submittedApplication {
                    successStateView(submittedApplication)
                } else {
                    reviewStateView
                }
            }
            .padding(BrandSpacing.md)
        }
        .background(BrandColors.groupedBackground)
        .navigationTitle(submittedApplication == nil ? "Xác nhận gửi hồ sơ" : "Đã gửi hồ sơ mẫu")
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden(appState.isSubmittingApplication || submittedApplication != nil)
    }

    @ViewBuilder
    private var reviewStateView: some View {
        DemoDataBanner(
            modeTitle: "Xác nhận trước khi gửi",
            detail: "Khi nhấn gửi, nút thao tác được khóa để tránh gửi lặp và giữ nguyên requestId nếu cần thử lại."
        )

        if let submissionError {
            FinTrustErrorView(
                title: "Gửi hồ sơ chưa thành công",
                message: submissionError.message,
                retryTitle: submissionError.code == .unauthenticated ? "Chọn lại tài khoản mẫu" : "Thử gửi lại (giữ requestId)"
            ) {
                if submissionError.code == .unauthenticated {
                    appState.selectedTab = .account
                    onFinishDismiss()
                } else {
                    performSubmit()
                }
            }
        }

        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                Text("Tóm tắt hồ sơ vay")
                    .font(.headline)
                    .foregroundStyle(BrandColors.navy)

                KeyValueRow("Người vay", value: appState.currentSession?.displayName ?? "—", emphasize: true)
                Divider()
                KeyValueRow("Tổ chức cho vay", value: package.organization.name)
                Divider()
                KeyValueRow("Gói vay", value: package.name)
                Divider()
                KeyValueRow("Phiên bản gói (cố định)", value: package.packageVersionId)
                Divider()
                KeyValueRow("Số tiền đề nghị", value: FinTrustFormatters.vnd(amountVnd), emphasize: true)
                Divider()
                KeyValueRow("Kỳ hạn", value: "\(termMonths) tháng", emphasize: true)
                Divider()
                KeyValueRow("Lãi suất snapshot", value: FinTrustFormatters.annualRatePercent(package.terms.annualInterestPct))
                Divider()
                KeyValueRow("Tài khoản nhận đã chọn", value: payoutAccountLabel)
                Divider()
                KeyValueRow("Phương thức trả", value: package.terms.repaymentMethod.labelVi)
                if let estimate {
                    Divider()
                    KeyValueRow("Ước tính/tháng", value: FinTrustFormatters.vnd(estimate.monthlyVnd), emphasize: true)
                }
                Divider()
                KeyValueRow("Khóa chống trùng", value: String(requestId.prefix(14)) + "…")
            }
        }

        if !appState.isPreview {
            Toggle("Tôi đồng ý để FinTrust đánh giá dữ liệu mô phỏng và chia sẻ kết quả với \(package.organization.name) trong 30 ngày.", isOn: $allowsAssessment)
                .accessibilityIdentifier("application-assessment-consent")
        }
        VStack(spacing: BrandSpacing.sm) {
            FinTrustPrimaryButton(
                appState.isSubmittingApplication ? "Đang gửi hồ sơ..." : "Xác nhận gửi hồ sơ",
                systemImage: "paperplane.fill",
                isLoading: appState.isSubmittingApplication,
                isDisabled: appState.isSubmittingApplication || (!appState.isPreview && !allowsAssessment)
            ) {
                performSubmit()
            }

            if !appState.isSubmittingApplication {
                FinTrustSecondaryButton("Quay lại chỉnh sửa", systemImage: "chevron.left") {
                    dismiss()
                }
            }
        }
    }

    private func successStateView(_ application: BorrowerApplication) -> some View {
        VStack(alignment: .leading, spacing: BrandSpacing.md) {
            FinTrustCard {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    HStack(spacing: BrandSpacing.sm) {
                        Image(systemName: "checkmark.seal.fill")
                            .font(.largeTitle)
                            .foregroundStyle(BrandColors.green)
                            .accessibilityHidden(true)

                        VStack(alignment: .leading, spacing: 2) {
                            Text("Gửi hồ sơ mẫu thành công")
                                .font(.title3.weight(.bold))
                                .foregroundStyle(BrandColors.navy)
                            Text("Mã hồ sơ của bạn đã được ghi nhận.")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                    }

                    Divider()

                    KeyValueRow("Mã hồ sơ", value: application.id, emphasize: true)
                        .accessibilityIdentifier("submitted-application-id")
                    KeyValueRow("Trạng thái", value: application.status.labelVi)
                    if let versionId = application.packageVersionId {
                        KeyValueRow("Phiên bản gói", value: versionId)
                    }
                    if let lockedAccount = application.lockedPayoutAccountLabel {
                        KeyValueRow("Tài khoản nhận đã khóa", value: lockedAccount)
                    }
                    KeyValueRow("Gói vay", value: application.packageName)
                    KeyValueRow("Số tiền", value: FinTrustFormatters.vnd(application.requestedAmountVnd), emphasize: true)
                    KeyValueRow("Kỳ hạn", value: "\(application.termMonths) tháng")
                    KeyValueRow("Ngày gửi", value: FinTrustFormatters.dateTime(application.submittedAt))
                }
            }

            DemoDataBanner(
                modeTitle: "Tra cứu trên Lender Web",
                detail: "Mã hồ sơ \(application.id) có thể được tra cứu trên Lender Web của tổ chức cho vay."
            )

            FinTrustPrimaryButton("Xem trong Hồ sơ của tôi", systemImage: "doc.text.fill") {
                appState.selectedTab = .applications
                onFinishDismiss()
            }

            FinTrustSecondaryButton("Đóng") {
                onFinishDismiss()
            }
        }
    }

    private func performSubmit() {
        guard appState.isPreview || allowsAssessment else { return }
        submissionError = nil
        Task {
            let result = await appState.submitApplication(
                package: package,
                amountVnd: amountVnd,
                termMonths: termMonths,
                requestId: requestId,
                payoutAccountId: payoutAccountId
            )
            switch result {
            case .success(let created):
                submittedApplication = created
            case .failure(let error):
                submissionError = error
            }
        }
    }
}


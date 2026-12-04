import SwiftUI

struct ApplicationConfirmationView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    let package: PublicPackage
    let amountVnd: Int
    let termMonths: Int
    let requestId: String
    let onFinishDismiss: () -> Void

    @State private var submittedApplication: BorrowerApplication? = nil
    @State private var submissionError: FinTrustAppError? = nil

    private var estimate: Estimate? {
        LoanEstimator.estimate(
            amountVnd: amountVnd,
            termMonths: termMonths,
            annualRateBps: package.terms.annualRateBps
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
                KeyValueRow("Số tiền đề nghị", value: FinTrustFormatters.vnd(amountVnd), emphasize: true)
                Divider()
                KeyValueRow("Kỳ hạn", value: "\(termMonths) tháng", emphasize: true)
                Divider()
                KeyValueRow("Lãi suất snapshot", value: FinTrustFormatters.annualRatePercent(fromBps: package.terms.annualRateBps))
                if let payout = appState.bankLinkState.primaryAccount {
                    Divider()
                    KeyValueRow("Tài khoản nhận (sẽ khóa)", value: payout.displayLabel)
                }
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

        VStack(spacing: BrandSpacing.sm) {
            FinTrustPrimaryButton(
                appState.isSubmittingApplication ? "Đang gửi hồ sơ..." : "Xác nhận gửi hồ sơ",
                systemImage: "paperplane.fill",
                isLoading: appState.isSubmittingApplication,
                isDisabled: appState.isSubmittingApplication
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
                    KeyValueRow("Trạng thái", value: application.status.labelVi)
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
        submissionError = nil
        Task {
            let result = await appState.submitApplication(
                package: package,
                amountVnd: amountVnd,
                termMonths: termMonths,
                requestId: requestId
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


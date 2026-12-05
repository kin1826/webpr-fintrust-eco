import SwiftUI

struct KycVerificationView: View {
    @Environment(AppState.self) private var appState

    @State private var referenceCode: String = "ID-DEMO-001"
    @State private var isVerifying: Bool = false
    @State private var statusMessage: String? = nil
    @State private var isError: Bool = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                DemoDataBanner(
                    modeTitle: "Xác minh căn cước giả lập (Mô phỏng)",
                    detail: "Chỉ lưu kết quả xác minh, mã tham chiếu mẫu và mốc thời gian. Không dùng giấy tờ thật hoặc sinh trắc học."
                )

                currentStatusCard

                verificationFormCard
            }
            .padding(BrandSpacing.md)
        }
        .background(BrandColors.groupedBackground)
        .navigationTitle("Xác minh căn cước")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            if let existing = appState.kycRecord.referenceCode, !existing.isEmpty {
                referenceCode = existing
            }
        }
        .task {
            if !appState.isPreview {
                await appState.refreshOnboarding()
            }
        }
    }

    private var currentStatusCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack {
                    Text("Trạng thái xác minh")
                        .font(.headline)
                        .foregroundStyle(BrandColors.navy)
                    Spacer()
                    StatusBadge.kyc(appState.kycRecord.status)
                }

                Divider()

                KeyValueRow("Mã tham chiếu mẫu", value: appState.kycRecord.referenceCode ?? "Chưa có")
                KeyValueRow("Thời điểm", value: FinTrustFormatters.dateTime(appState.kycRecord.verifiedAt))

                if let note = appState.kycRecord.note {
                    Text(note)
                        .font(.caption)
                        .foregroundStyle(appState.kycRecord.status == .retryRequired ? BrandColors.warning : .secondary)
                }
            }
        }
    }

    private var verificationFormCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                Text("Thẻ xác minh demo")
                    .font(.headline)
                    .foregroundStyle(BrandColors.navy)

                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    Text("Mã tham chiếu thẻ demo")
                        .font(.subheadline.weight(.medium))
                    TextField("ID-DEMO-001", text: $referenceCode)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                        .textFieldStyle(.roundedBorder)
                        .accessibilityLabel("Mã tham chiếu thẻ demo")
                    Text("Dùng ID-DEMO-001 để đạt xác minh, hoặc ID-DEMO-RETRY để thử nhánh cần xác minh lại.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }

                HStack(spacing: BrandSpacing.xs) {
                    Button("Mã đạt (ID-DEMO-001)") {
                        referenceCode = "ID-DEMO-001"
                    }
                    .buttonStyle(.bordered)
                    .font(.caption.weight(.medium))

                    Button("Mã lỗi (ID-DEMO-RETRY)") {
                        referenceCode = "ID-DEMO-RETRY"
                    }
                    .buttonStyle(.bordered)
                    .font(.caption.weight(.medium))
                }

                if let statusMessage {
                    Label(
                        statusMessage,
                        systemImage: isError ? "exclamationmark.triangle.fill" : "checkmark.shield.fill"
                    )
                    .font(.subheadline)
                    .foregroundStyle(isError ? BrandColors.danger : BrandColors.success)
                }

                FinTrustPrimaryButton(
                    appState.kycRecord.status == .retryRequired ? "Thử xác minh lại" : "Xác minh thẻ demo",
                    systemImage: "checkmark.shield.fill",
                    isLoading: isVerifying
                ) {
                    Task {
                        isVerifying = true
                        defer { isVerifying = false }
                        let result = await appState.submitDemoKyc(referenceCode: referenceCode)
                        switch result {
                        case .success(let record):
                            isError = false
                            statusMessage = "Xác minh thành công với mã \(record.referenceCode ?? "ID-DEMO-001")."
                        case .failure(let error):
                            isError = true
                            statusMessage = error.message
                        }
                    }
                }
                .disabled(isVerifying)
                .accessibilityIdentifier("kyc-verify-submit-button")

                if appState.kycRecord.status == .verified {
                    NavigationLink {
                        BankLinkView()
                    } label: {
                        HStack {
                            Label("Tiếp tục: Đồng ý dữ liệu & Liên kết ngân hàng", systemImage: "building.columns")
                                .font(.subheadline.weight(.semibold))
                            Spacer()
                            Image(systemName: "chevron.right")
                                .font(.caption.weight(.semibold))
                        }
                        .padding(BrandSpacing.sm)
                        .frame(maxWidth: .infinity)
                        .background(
                            RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                                .fill(BrandColors.successSoft)
                        )
                        .foregroundStyle(BrandColors.green)
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("kyc-next-bank-link")
                }

                if appState.isPreview && appState.kycRecord.status != .unverified {
                    FinTrustSecondaryButton("Đặt lại trạng thái Chưa xác minh", systemImage: "arrow.counterclockwise") {
                        appState.resetKycToUnverified()
                        statusMessage = nil
                    }
                }
            }
        }
    }
}

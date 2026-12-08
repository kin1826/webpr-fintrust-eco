import SwiftUI

struct KycVerificationView: View {
    @Environment(AppState.self) private var appState

    @State private var referenceCode: String = ""
    @State private var isVerifying: Bool = false
    @State private var statusMessage: String? = nil
    @State private var isError: Bool = false
    @FocusState private var isCodeFocused: Bool

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                currentStatusCard

                verificationFormCard

                if appState.kycRecord.status == .verified {
                    nextStepCard
                }
            }
            .frame(maxWidth: 640)
            .padding(BrandSpacing.md)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(BrandColors.canvas)
        .navigationTitle("Xác minh CCCD")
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
        let accent: Color = switch appState.kycRecord.status {
        case .verified: BrandColors.success
        case .retryRequired: BrandColors.warning
        case .unverified: BrandColors.borderStrong
        }

        return FTCard(accentColor: accent) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack {
                    FTSectionHeader("Trạng thái xác minh")
                    Spacer()
                    StatusBadge.kyc(appState.kycRecord.status)
                }

                Divider()

                FTKeyValueRow("Mã định danh", value: appState.kycRecord.referenceCode ?? "Chưa xác minh")
                FTKeyValueRow("Thời điểm xác minh", value: FinTrustFormatters.dateTime(appState.kycRecord.verifiedAt))

                if let note = appState.kycRecord.note {
                    let cleanNote = FTDisplaySanitizer.clean(note)
                    if !cleanNote.isEmpty {
                        Text(cleanNote)
                            .font(.caption)
                            .foregroundStyle(appState.kycRecord.status == .retryRequired ? BrandColors.warning : BrandColors.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
    }

    private var verificationFormCard: some View {
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                FTSectionHeader(
                    "Thông tin căn cước công dân",
                    subtitle: "Nhập số CCCD hoặc mã định danh để xác minh tài khoản người vay."
                )

                FTFormField(
                    label: "Số CCCD / Mã xác minh",
                    helperText: "Thông tin được dùng để đối chiếu danh tính trước khi nộp hồ sơ vay.",
                    isFocused: isCodeFocused
                ) {
                    TextField("Nhập số CCCD hoặc mã xác minh", text: $referenceCode)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                        .submitLabel(.done)
                        .focused($isCodeFocused)
                        .onSubmit { isCodeFocused = false }
                        .accessibilityLabel("Số CCCD hoặc mã xác minh")
                        .accessibilityIdentifier("kyc-reference-field")
                }

                if let statusMessage {
                    FTInlineBanner(
                        tone: isError ? .danger : .success,
                        message: FTDisplaySanitizer.clean(statusMessage)
                    )
                }

                FTPrimaryButton(
                    appState.kycRecord.status == .retryRequired ? "Thử xác minh lại" : "Xác minh CCCD",
                    systemImage: "checkmark.shield.fill",
                    isLoading: isVerifying
                ) {
                    isCodeFocused = false
                    Task { await verifyIdentity() }
                }
                .disabled(isVerifying)
                .accessibilityIdentifier("kyc-verify-submit-button")
            }
        }
    }

    private var nextStepCard: some View {
        NavigationLink {
            BankLinkView()
        } label: {
            FTCard(accentColor: BrandColors.green, borderColor: BrandColors.successBorder) {
                HStack(spacing: BrandSpacing.sm) {
                    Image(systemName: "building.columns.fill")
                        .font(.headline)
                        .foregroundStyle(BrandColors.green)
                        .accessibilityHidden(true)

                    VStack(alignment: .leading, spacing: 2) {
                        Text("Bước tiếp theo: Liên kết ngân hàng")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(BrandColors.textPrimary)
                        Text("Đồng ý chia sẻ dữ liệu và chọn tài khoản nhận giải ngân.")
                            .font(.caption)
                            .foregroundStyle(BrandColors.textSecondary)
                    }

                    Spacer(minLength: BrandSpacing.xs)

                    Image(systemName: "chevron.right")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(BrandColors.green)
                        .accessibilityHidden(true)
                }
                .frame(minHeight: 44)
            }
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("kyc-next-bank-link")
    }

    private func verifyIdentity() async {
        isVerifying = true
        defer { isVerifying = false }
        let result = await appState.submitDemoKyc(referenceCode: referenceCode)
        switch result {
        case .success:
            isError = false
            statusMessage = "Xác minh CCCD thành công."
        case .failure(let error):
            isError = true
            statusMessage = error.message
        }
    }
}

import SwiftUI

struct DemoAuthSheet: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    enum AuthMode: String, CaseIterable, Identifiable {
        case signIn = "Đăng nhập"
        case register = "Đăng ký mới"
        var id: String { rawValue }
    }

    enum FocusedField: Hashable {
        case displayName
        case email
        case password
    }

    @State private var mode: AuthMode = .signIn
    @State private var displayName: String = ""
    @State private var email: String = ""
    @State private var password: String = ""
    @State private var isSubmitting: Bool = false
    @State private var errorMessage: String? = nil
    @State private var fieldErrors: [String: String] = [:]
    @FocusState private var focusedField: FocusedField?
    @AccessibilityFocusState private var errorSummaryFocused: Bool

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                DemoDataBanner(
                    modeTitle: appState.isPreview
                        ? "Xác thực Borrower (Fixture cục bộ)"
                        : "Xác thực Borrower bằng Gmail",
                    detail: "Dùng địa chỉ Gmail (@gmail.com) và mật khẩu FinTrust (12–128 ký tự). Token phiên lưu trong Keychain; không lưu mật khẩu."
                )

                Picker("Chế độ xác thực", selection: $mode) {
                    ForEach(AuthMode.allCases) { item in
                        Text(item.rawValue).tag(item)
                    }
                }
                .pickerStyle(.segmented)
                .onChange(of: mode) { _, _ in
                    errorMessage = nil
                    fieldErrors = [:]
                }

                if let errorMessage {
                    FinTrustCard {
                        Label(errorMessage, systemImage: "exclamationmark.triangle.fill")
                            .font(.subheadline)
                            .foregroundStyle(BrandColors.danger)
                            .accessibilityLabel("Lỗi xác thực: \(errorMessage)")
                    }
                    .accessibilityFocused($errorSummaryFocused)
                }

                if mode == .signIn, !appState.sampleTiles.isEmpty {
                    sampleEmailQuickFillCard
                }

                credentialsFormCard

                otpFutureNoticeCard

                FinTrustPrimaryButton(
                    mode == .register ? "Đăng ký Borrower" : "Đăng nhập Borrower",
                    systemImage: mode == .register ? "person.badge.plus" : "person.crop.circle.badge.checkmark",
                    isLoading: isSubmitting
                ) {
                    Task { await submit() }
                }
                .disabled(isSubmitting)
            }
            .padding(BrandSpacing.md)
        }
        .background(BrandColors.groupedBackground)
        .navigationTitle(mode == .register ? "Đăng ký Borrower" : "Đăng nhập Borrower")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Đóng") { dismiss() }
                    .accessibilityIdentifier("close-auth-sheet")
            }
        }
        .onAppear {
            applyInitialState()
        }
        .onChange(of: appState.pendingAuthPrefillEmail) { _, newValue in
            if !newValue.isEmpty {
                mode = .signIn
                email = newValue
                password = ""
                errorMessage = nil
                fieldErrors = [:]
                focusedField = .password
            }
        }
    }

    private var sampleEmailQuickFillCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                Label("Ô mẫu (chỉ điền Gmail)", systemImage: "envelope.badge")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.navy)
                Text("Chạm một mẫu bên dưới để điền Gmail. Mật khẩu không được lưu sẵn.")
                    .font(.caption)
                    .foregroundStyle(.secondary)

                ForEach(appState.sampleTiles) { tile in
                    Button {
                        email = tile.email
                        password = ""
                        errorMessage = nil
                        fieldErrors = [:]
                        focusedField = .password
                    } label: {
                        HStack(spacing: BrandSpacing.xs) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(tile.displayName)
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(BrandColors.navy)
                                Text(tile.email)
                                    .font(.caption2)
                                    .monospaced()
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            Text("Điền email")
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(BrandColors.green)
                        }
                        .padding(BrandSpacing.xs)
                        .frame(minHeight: 44)
                        .background(
                            RoundedRectangle(cornerRadius: BrandRadius.sm, style: .continuous)
                                .fill(BrandColors.groupedBackground)
                        )
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("sheet-sample-tile-\(tile.id)")
                    .accessibilityLabel("Điền Gmail mẫu \(tile.displayName): \(tile.email)")
                }
            }
        }
    }

    private var credentialsFormCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                if mode == .register {
                    VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                        Text("Họ và tên hiển thị (2–100 ký tự)")
                            .font(.subheadline.weight(.medium))
                        TextField("Ví dụ: Nguyễn Minh Anh", text: $displayName)
                            .textFieldStyle(.roundedBorder)
                            .textContentType(.name)
                            .focused($focusedField, equals: .displayName)
                            .accessibilityLabel("Họ và tên hiển thị")
                        if let err = fieldErrors["displayName"] {
                            Text(err)
                                .font(.caption)
                                .foregroundStyle(BrandColors.danger)
                        }
                    }
                }

                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    Text("Địa chỉ Gmail (@gmail.com)")
                        .font(.subheadline.weight(.medium))
                    TextField("tenban@gmail.com", text: $email)
                        .keyboardType(.emailAddress)
                        .textContentType(.emailAddress)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .textFieldStyle(.roundedBorder)
                        .focused($focusedField, equals: .email)
                        .accessibilityLabel("Địa chỉ Gmail")
                    if let err = fieldErrors["email"] {
                        Text(err)
                            .font(.caption)
                            .foregroundStyle(BrandColors.danger)
                    }
                }

                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    Text("Mật khẩu FinTrust (12–128 ký tự)")
                        .font(.subheadline.weight(.medium))
                    SecureField("Tối thiểu 12 ký tự", text: $password)
                        .textContentType(.oneTimeCode)
                        .textFieldStyle(.roundedBorder)
                        .focused($focusedField, equals: .password)
                        .accessibilityLabel("Mật khẩu FinTrust")
                    Text("Hỗ trợ dán mật khẩu; không sử dụng mật khẩu ngân hàng thật.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                    if let err = fieldErrors["password"] {
                        Text(err)
                            .font(.caption)
                            .foregroundStyle(BrandColors.danger)
                    }
                }
            }
        }
    }

    private var otpFutureNoticeCard: some View {
        FinTrustCard {
            HStack(alignment: .top, spacing: BrandSpacing.xs) {
                Image(systemName: "envelope.badge.shield.half.filled")
                    .foregroundStyle(BrandColors.info)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Xác minh Email / OTP")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(BrandColors.navy)
                    Text("Chưa bật OTP ở bản demo hiện tại; trạng thái emailVerified giữ false cho tới đợt xác minh OTP.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }
        }
    }

    private func applyInitialState() {
        mode = appState.pendingAuthDefaultToRegister ? .register : .signIn
        if !appState.pendingAuthPrefillEmail.isEmpty {
            email = appState.pendingAuthPrefillEmail
            password = ""
            focusedField = .password
        } else if mode == .register {
            focusedField = .displayName
        } else {
            focusedField = .email
        }
    }

    private func submit() async {
        errorMessage = nil
        fieldErrors = [:]
        isSubmitting = true
        defer { isSubmitting = false }

        let result: Result<DemoSession, FinTrustAppError>
        switch mode {
        case .register:
            result = await appState.registerDemoBorrower(
                displayName: displayName,
                email: email,
                password: password
            )
        case .signIn:
            result = await appState.signInWithDemoEmail(email: email, password: password)
        }

        switch result {
        case .success:
            password = ""
            dismiss()
        case .failure(let error):
            errorMessage = error.message
            fieldErrors = error.fieldErrors
            errorSummaryFocused = true
        }
    }
}

struct PersonalProfileView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    @State private var fullName: String = ""
    @State private var email: String = ""
    @State private var phoneNumber: String = ""
    @State private var occupationSummary: String = ""
    @State private var isSaving: Bool = false
    @State private var feedbackMessage: String? = nil
    @State private var isError: Bool = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                DemoDataBanner(
                    modeTitle: "Hồ sơ cá nhân mẫu",
                    detail: "Thông tin định danh dùng tên và số điện thoại giả lập cho bản demo, không thu thập dữ liệu thật."
                )

                if let feedbackMessage {
                    FinTrustCard {
                        Label(
                            feedbackMessage,
                            systemImage: isError ? "exclamationmark.triangle.fill" : "checkmark.circle.fill"
                        )
                        .font(.subheadline)
                        .foregroundStyle(isError ? BrandColors.danger : BrandColors.success)
                    }
                }

                FinTrustCard {
                    VStack(alignment: .leading, spacing: BrandSpacing.md) {
                        fieldRow("Họ và tên", text: $fullName, placeholder: "Nguyễn Văn Mẫu")
                        Divider()
                        fieldRow("Email đăng nhập (Gmail)", text: $email, placeholder: "tenban@gmail.com", keyboard: .emailAddress)
                            .disabled(true)
                        Divider()
                        fieldRow("Số điện thoại mẫu (8–15 chữ số)", text: $phoneNumber, placeholder: "0900000101", keyboard: .phonePad)
                        Divider()
                        fieldRow("Nghề nghiệp / ghi chú mẫu", text: $occupationSummary, placeholder: "Nhân viên văn phòng (mẫu)")
                    }
                }

                FinTrustPrimaryButton(
                    "Lưu hồ sơ cá nhân",
                    systemImage: "checkmark.circle.fill",
                    isLoading: isSaving
                ) {
                    Task {
                        isSaving = true
                        defer { isSaving = false }
                        let result = await appState.updateProfile(
                            BorrowerProfile(
                                fullName: fullName,
                                email: email,
                                phoneNumber: phoneNumber,
                                occupationSummary: occupationSummary
                            )
                        )
                        switch result {
                        case .success(let saved):
                            isError = false
                            phoneNumber = saved.phoneNumber
                            feedbackMessage = "Đã cập nhật hồ sơ cá nhân giả lập."
                        case .failure(let error):
                            isError = true
                            feedbackMessage = error.message
                        }
                    }
                }
                .disabled(isSaving)
            }
            .padding(BrandSpacing.md)
        }
        .background(BrandColors.groupedBackground)
        .navigationTitle("Hồ sơ cá nhân")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            fullName = appState.profile.fullName
            email = appState.currentSession?.email ?? appState.profile.email
            phoneNumber = appState.profile.phoneNumber
            occupationSummary = appState.profile.occupationSummary
        }
    }

    private func fieldRow(
        _ title: String,
        text: Binding<String>,
        placeholder: String,
        keyboard: UIKeyboardType = .default
    ) -> some View {
        VStack(alignment: .leading, spacing: BrandSpacing.xs) {
            Text(title)
                .font(.subheadline.weight(.medium))
            TextField(placeholder, text: text)
                .keyboardType(keyboard)
                .textFieldStyle(.roundedBorder)
                .accessibilityLabel(title)
        }
    }
}

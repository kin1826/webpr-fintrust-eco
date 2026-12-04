import SwiftUI

struct DemoAuthSheet: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    enum AuthMode: String, CaseIterable, Identifiable {
        case register = "Đăng ký mới"
        case signIn = "Đăng nhập"
        var id: String { rawValue }
    }

    @State private var mode: AuthMode = .register
    @State private var displayName: String = ""
    @State private var email: String = ""
    @State private var password: String = ""
    @State private var isSubmitting: Bool = false
    @State private var errorMessage: String? = nil
    @State private var fieldErrors: [String: String] = [:]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                DemoDataBanner(
                    modeTitle: appState.isPreview
                        ? "Tài khoản người vay demo (Chế độ Preview)"
                        : "Tài khoản người vay demo (API cục bộ)",
                    detail: "Dữ liệu dùng email @example.invalid và chỉ phục vụ bản demo. Không dùng thông tin thật."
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
                    }
                }

                FinTrustCard {
                    VStack(alignment: .leading, spacing: BrandSpacing.md) {
                        if mode == .register {
                            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                                Text("Họ và tên hiển thị")
                                    .font(.subheadline.weight(.medium))
                                TextField("Ví dụ: Phạm Gia Huy", text: $displayName)
                                    .textFieldStyle(.roundedBorder)
                                    .accessibilityLabel("Họ và tên hiển thị")
                                if let err = fieldErrors["displayName"] {
                                    Text(err)
                                        .font(.caption)
                                        .foregroundStyle(BrandColors.danger)
                                }
                            }
                        }

                        VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                            Text("Email demo (.invalid)")
                                .font(.subheadline.weight(.medium))
                            TextField("ten@example.invalid", text: $email)
                                .keyboardType(.emailAddress)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .textFieldStyle(.roundedBorder)
                                .accessibilityLabel("Email demo")
                            if let err = fieldErrors["email"] {
                                Text(err)
                                    .font(.caption)
                                    .foregroundStyle(BrandColors.danger)
                            }
                        }

                        VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                            Text("Mật khẩu demo (tối thiểu 8 ký tự)")
                                .font(.subheadline.weight(.medium))
                            SecureField("••••••••", text: $password)
                                .textContentType(.oneTimeCode)
                                .textFieldStyle(.roundedBorder)
                                .accessibilityLabel("Mật khẩu demo")
                            if let err = fieldErrors["password"] {
                                Text(err)
                                    .font(.caption)
                                    .foregroundStyle(BrandColors.danger)
                            }
                        }
                    }
                }

                FinTrustPrimaryButton(
                    mode == .register ? "Đăng ký tài khoản demo" : "Đăng nhập demo",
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
        .navigationTitle(mode == .register ? "Đăng ký demo" : "Đăng nhập demo")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Đóng") { dismiss() }
            }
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
            dismiss()
        case .failure(let error):
            errorMessage = error.message
            fieldErrors = error.fieldErrors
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
                        fieldRow("Email demo", text: $email, placeholder: "nguoidung@example.invalid", keyboard: .emailAddress)
                            .disabled(!appState.isPreview)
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
            email = appState.profile.email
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


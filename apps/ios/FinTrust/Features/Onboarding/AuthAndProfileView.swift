import SwiftUI
import UIKit

private struct FinTrustPasswordInputRepresentable: UIViewRepresentable {
    let placeholder: String
    let accessibilityFieldName: String
    let fieldIdentifier: String
    @Binding var text: String
    let isRevealed: Bool
    let shouldBeFocused: Bool
    let onFocusChange: (Bool) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(self)
    }

    func makeUIView(context: Context) -> UITextField {
        let textField = UITextField(frame: .zero)
        textField.delegate = context.coordinator
        textField.placeholder = placeholder
        textField.font = UIFont.preferredFont(forTextStyle: .body)
        textField.adjustsFontForContentSizeCategory = true
        textField.textColor = .label
        textField.borderStyle = .none
        textField.textContentType = .oneTimeCode
        textField.autocapitalizationType = .none
        textField.autocorrectionType = .no
        textField.spellCheckingType = .no
        textField.smartQuotesType = .no
        textField.smartDashesType = .no
        textField.smartInsertDeleteType = .no
        textField.clearsOnBeginEditing = false
        textField.clearsOnInsertion = false
        textField.returnKeyType = .done
        textField.isSecureTextEntry = !isRevealed
        textField.accessibilityLabel = accessibilityFieldName
        textField.accessibilityIdentifier = fieldIdentifier
        textField.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        textField.setContentHuggingPriority(.defaultLow, for: .horizontal)
        textField.setContentHuggingPriority(.required, for: .vertical)
        textField.addTarget(
            context.coordinator,
            action: #selector(Coordinator.editingChanged(_:)),
            for: .editingChanged
        )
        return textField
    }

    func updateUIView(_ uiView: UITextField, context: Context) {
        context.coordinator.parent = self
        uiView.placeholder = placeholder
        uiView.accessibilityLabel = accessibilityFieldName
        uiView.accessibilityIdentifier = fieldIdentifier

        let desiredSecure = !isRevealed
        if uiView.isSecureTextEntry != desiredSecure {
            context.coordinator.isUpdatingProgrammatically = true
            let existingText = text
            let wasFirstResponder = uiView.isFirstResponder
            let savedSelection = uiView.selectedTextRange

            uiView.isSecureTextEntry = desiredSecure
            uiView.clearsOnInsertion = false

            if wasFirstResponder {
                // Re-insert existing text inside the active editing session so UIKit does not
                // clear previously typed characters when resuming input in secure mode.
                uiView.text = ""
                if !existingText.isEmpty {
                    uiView.insertText(existingText)
                }
                if let savedSelection {
                    uiView.selectedTextRange = savedSelection
                }
            } else {
                uiView.text = existingText
            }
            context.coordinator.isUpdatingProgrammatically = false
            UIAccessibility.post(notification: .layoutChanged, argument: nil)
        } else if uiView.text != text {
            context.coordinator.isUpdatingProgrammatically = true
            uiView.text = text
            context.coordinator.isUpdatingProgrammatically = false
        }

        if shouldBeFocused && !uiView.isFirstResponder && uiView.window != nil {
            DispatchQueue.main.async {
                if self.shouldBeFocused && !uiView.isFirstResponder {
                    uiView.becomeFirstResponder()
                }
            }
        }
    }

    final class Coordinator: NSObject, UITextFieldDelegate {
        var parent: FinTrustPasswordInputRepresentable
        var isUpdatingProgrammatically = false

        init(_ parent: FinTrustPasswordInputRepresentable) {
            self.parent = parent
        }

        @objc func editingChanged(_ textField: UITextField) {
            guard !isUpdatingProgrammatically else { return }
            let next = textField.text ?? ""
            if parent.text != next {
                parent.text = next
            }
        }

        func textFieldDidBeginEditing(_ textField: UITextField) {
            textField.clearsOnInsertion = false
            parent.onFocusChange(true)
        }

        func textFieldDidEndEditing(_ textField: UITextField) {
            parent.onFocusChange(false)
        }

        func textFieldShouldReturn(_ textField: UITextField) -> Bool {
            textField.resignFirstResponder()
            return true
        }
    }
}

private struct FinTrustPasswordField: View {
    let title: String
    let placeholder: String
    let accessibilityFieldName: String
    let fieldIdentifier: String
    let toggleIdentifier: String
    @Binding var text: String
    @Binding var isRevealed: Bool
    let isFocused: Bool
    let onFocusChange: (Bool) -> Void
    let helperText: String?
    let errorText: String?

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.xs) {
            Text(title)
                .font(.subheadline.weight(.medium))

            HStack(spacing: BrandSpacing.xs) {
                FinTrustPasswordInputRepresentable(
                    placeholder: placeholder,
                    accessibilityFieldName: accessibilityFieldName,
                    fieldIdentifier: fieldIdentifier,
                    text: $text,
                    isRevealed: isRevealed,
                    shouldBeFocused: isFocused,
                    onFocusChange: onFocusChange
                )
                .frame(maxWidth: .infinity, minHeight: 36, alignment: .leading)

                Button {
                    isRevealed.toggle()
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: isRevealed ? "eye.slash" : "eye")
                            .imageScale(.medium)
                            .accessibilityHidden(true)
                        if !dynamicTypeSize.isAccessibilitySize {
                            Text(isRevealed ? "Ẩn" : "Hiện")
                                .font(.caption.weight(.semibold))
                        }
                    }
                    .foregroundStyle(BrandColors.navy)
                    .padding(.horizontal, BrandSpacing.xs)
                    .frame(minWidth: 44, minHeight: 44)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier(toggleIdentifier)
                .accessibilityLabel(isRevealed ? "Ẩn \(accessibilityFieldName)" : "Hiện \(accessibilityFieldName)")
                .accessibilityHint(isRevealed ? "Chạm để che mật khẩu" : "Chạm để hiển thị mật khẩu đang nhập")
            }
            .padding(.leading, BrandSpacing.sm)
            .padding(.trailing, 2)
            .background(
                RoundedRectangle(cornerRadius: BrandRadius.sm, style: .continuous)
                    .fill(BrandColors.surface)
            )
            .overlay(
                RoundedRectangle(cornerRadius: BrandRadius.sm, style: .continuous)
                    .stroke(
                        errorText != nil
                            ? BrandColors.danger
                            : (isFocused ? BrandColors.green : BrandColors.border),
                        lineWidth: (isFocused || errorText != nil) ? 1.5 : 1
                    )
            )

            if let helperText {
                Text(helperText)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }

            if let errorText {
                Text(errorText)
                    .font(.caption)
                    .foregroundStyle(BrandColors.danger)
            }
        }
    }
}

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
    }

    enum ActivePasswordField: Hashable {
        case password
        case confirmPassword
    }

    @State private var mode: AuthMode = .signIn
    @State private var displayName: String = ""
    @State private var email: String = ""
    @State private var password: String = ""
    @State private var confirmPassword: String = ""
    @State private var isPasswordRevealed: Bool = false
    @State private var isConfirmPasswordRevealed: Bool = false
    @State private var activePasswordField: ActivePasswordField? = nil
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
                    detail: "Dùng địa chỉ Gmail (@gmail.com) và mật khẩu FinTrust (12–128 ký tự). Token phiên lưu trong Keychain; mật khẩu chỉ giữ tạm trong màn đăng nhập."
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
                    password = ""
                    confirmPassword = ""
                    isPasswordRevealed = false
                    isConfirmPasswordRevealed = false
                    activePasswordField = nil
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

                #if DEBUG
                if mode == .signIn {
                    debugDemoQuickFillSection
                }
                #endif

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
                Button("Đóng") {
                    clearSensitiveInputs()
                    dismiss()
                }
                .accessibilityIdentifier("close-auth-sheet")
            }
        }
        .onAppear {
            applyInitialState()
        }
        .onDisappear {
            clearSensitiveInputs()
        }
        .onChange(of: appState.pendingAuthPrefillNonce) { _, _ in
            applyPendingPrefillIfPresent()
        }
    }

    #if DEBUG
    @ViewBuilder
    private var debugDemoQuickFillSection: some View {
        switch appState.demoConfigStatus {
        case .loaded:
            if !appState.sampleTiles.isEmpty {
                sampleEmailQuickFillCard
            }
        case .missing(let message):
            FinTrustCard {
                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    Label("Thiếu cấu hình Borrower demo cục bộ", systemImage: "exclamationmark.circle.fill")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(BrandColors.warning)
                    Text(message)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            .accessibilityIdentifier("sheet-missing-demo-config-notice")
        case .disabledInRelease:
            EmptyView()
        }
    }

    private var sampleEmailQuickFillCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                Label(
                    appState.isPreview ? "Ô mẫu (Fixture Preview)" : "Borrower demo (Debug cục bộ)",
                    systemImage: "person.badge.key"
                )
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(BrandColors.navy)
                Text(
                    appState.isPreview
                        ? "Chạm một mẫu bên dưới để điền Gmail fixture."
                        : "Chạm một ô Borrower demo để điền sẵn Gmail và mật khẩu đã provision (giữ mật khẩu được che), sau đó bấm Đăng nhập."
                )
                .font(.caption)
                .foregroundStyle(.secondary)

                ForEach(appState.sampleTiles) { tile in
                    Button {
                        email = tile.email
                        password = tile.password ?? ""
                        isPasswordRevealed = false
                        errorMessage = nil
                        fieldErrors = [:]
                        focusedField = nil
                        activePasswordField = (tile.password?.isEmpty == false) ? nil : .password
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
                            Text(tile.password?.isEmpty == false ? "Điền sẵn" : "Điền email")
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
                    .accessibilityLabel("Điền tài khoản demo \(tile.displayName): \(tile.email)")
                }
            }
        }
    }
    #endif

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

                FinTrustPasswordField(
                    title: "Mật khẩu FinTrust (12–128 ký tự)",
                    placeholder: "Tối thiểu 12 ký tự",
                    accessibilityFieldName: "Mật khẩu FinTrust",
                    fieldIdentifier: "auth-password-field",
                    toggleIdentifier: "toggle-password-visibility",
                    text: $password,
                    isRevealed: $isPasswordRevealed,
                    isFocused: activePasswordField == .password,
                    onFocusChange: { focused in
                        if focused {
                            activePasswordField = .password
                        } else if activePasswordField == .password {
                            activePasswordField = nil
                        }
                    },
                    helperText: "Hỗ trợ dán mật khẩu; không sử dụng mật khẩu ngân hàng thật.",
                    errorText: fieldErrors["password"]
                )

                if mode == .register {
                    FinTrustPasswordField(
                        title: "Xác nhận mật khẩu FinTrust",
                        placeholder: "Nhập lại mật khẩu FinTrust",
                        accessibilityFieldName: "Xác nhận mật khẩu FinTrust",
                        fieldIdentifier: "auth-confirm-password-field",
                        toggleIdentifier: "toggle-confirm-password-visibility",
                        text: $confirmPassword,
                        isRevealed: $isConfirmPasswordRevealed,
                        isFocused: activePasswordField == .confirmPassword,
                        onFocusChange: { focused in
                            if focused {
                                activePasswordField = .confirmPassword
                            } else if activePasswordField == .confirmPassword {
                                activePasswordField = nil
                            }
                        },
                        helperText: nil,
                        errorText: fieldErrors["confirmPassword"]
                    )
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
        isPasswordRevealed = false
        isConfirmPasswordRevealed = false
        if !appState.pendingAuthPrefillEmail.isEmpty {
            email = appState.pendingAuthPrefillEmail
            password = appState.pendingAuthPrefillPassword
            confirmPassword = ""
            focusedField = nil
            activePasswordField = appState.pendingAuthPrefillPassword.isEmpty ? .password : nil
        } else if mode == .register {
            activePasswordField = nil
            focusedField = .displayName
        } else {
            activePasswordField = nil
            focusedField = .email
        }
    }

    private func applyPendingPrefillIfPresent() {
        guard !appState.pendingAuthPrefillEmail.isEmpty else { return }
        mode = .signIn
        email = appState.pendingAuthPrefillEmail
        password = appState.pendingAuthPrefillPassword
        confirmPassword = ""
        isPasswordRevealed = false
        isConfirmPasswordRevealed = false
        errorMessage = nil
        fieldErrors = [:]
        focusedField = nil
        activePasswordField = appState.pendingAuthPrefillPassword.isEmpty ? .password : nil
    }

    private func clearSensitiveInputs() {
        password = ""
        confirmPassword = ""
        isPasswordRevealed = false
        isConfirmPasswordRevealed = false
        activePasswordField = nil
        appState.clearPendingAuthPrefill()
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
                password: password,
                confirmPassword: confirmPassword
            )
        case .signIn:
            result = await appState.signInWithDemoEmail(email: email, password: password)
        }

        switch result {
        case .success:
            clearSensitiveInputs()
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

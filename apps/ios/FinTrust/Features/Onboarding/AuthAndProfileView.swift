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
    let leadingIcon: String
    let accessibilityFieldName: String
    let fieldIdentifier: String
    let toggleIdentifier: String
    @Binding var text: String
    @Binding var isRevealed: Bool
    let isFocused: Bool
    let onFocusChange: (Bool) -> Void
    let helperText: String?
    let errorText: String?

    var body: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.xs) {
            Text(title)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(BrandColors.textPrimary)

            HStack(spacing: BrandSpacing.xs) {
                Image(systemName: leadingIcon)
                    .font(.subheadline)
                    .foregroundStyle(isFocused ? BrandColors.green : BrandColors.textMuted)
                    .frame(width: 22)
                    .accessibilityHidden(true)

                FinTrustPasswordInputRepresentable(
                    placeholder: placeholder,
                    accessibilityFieldName: accessibilityFieldName,
                    fieldIdentifier: fieldIdentifier,
                    text: $text,
                    isRevealed: isRevealed,
                    shouldBeFocused: isFocused,
                    onFocusChange: onFocusChange
                )
                .frame(maxWidth: .infinity, minHeight: 40, alignment: .leading)

                Button {
                    isRevealed.toggle()
                } label: {
                    Image(systemName: isRevealed ? "eye" : "eye.slash")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textSecondary)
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
            .frame(minHeight: 50)
            .background(
                RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                    .fill(BrandColors.surface)
            )
            .overlay(
                RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                    .stroke(
                        errorText != nil
                            ? BrandColors.danger
                            : (isFocused ? BrandColors.green : BrandColors.borderSubtle),
                        lineWidth: (isFocused || errorText != nil) ? 1.5 : 1
                    )
            )

            if let helperText, !helperText.isEmpty {
                Text(helperText)
                    .font(.caption)
                    .foregroundStyle(BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }

            if let errorText, !errorText.isEmpty {
                Label(errorText, systemImage: "exclamationmark.circle.fill")
                    .font(.caption)
                    .foregroundStyle(BrandColors.danger)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}

struct DemoAuthSheet: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    enum AuthMode: String, CaseIterable, Identifiable {
        case signIn = "Đăng nhập"
        case register = "Đăng ký"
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
        ZStack(alignment: .bottom) {
            BrandColors.canvas
                .ignoresSafeArea()

            AuthBottomWaveAccent()
                .frame(height: 110)
                .ignoresSafeArea(edges: .bottom)

            ScrollView {
                VStack(spacing: 0) {
                    emeraldHeroHeader

                    VStack(alignment: .leading, spacing: BrandSpacing.md) {
                        modeSwitcher

                        if let errorMessage {
                            FTInlineBanner(tone: .danger, message: FTDisplaySanitizer.clean(errorMessage))
                                .accessibilityFocused($errorSummaryFocused)
                        }

                        #if DEBUG
                        if mode == .signIn {
                            sheetSampleAccountsSection
                        }
                        #endif

                        credentialsFields

                        submitButton

                        bottomSwitchPrompt
                    }
                    .frame(maxWidth: 520)
                    .padding(.horizontal, BrandSpacing.md)
                    .padding(.top, BrandSpacing.lg)
                    .padding(.bottom, BrandSpacing.xl)
                    .frame(maxWidth: .infinity)
                }
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .toolbar(.hidden, for: .navigationBar)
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

    // MARK: - Top Emerald Hero Header (Matches Home Hero)

    private var emeraldHeroHeader: some View {
        VStack(spacing: BrandSpacing.sm) {
            HStack {
                Button {
                    clearSensitiveInputs()
                    dismiss()
                } label: {
                    Image(systemName: "chevron.left")
                        .font(.body.weight(.semibold))
                        .foregroundStyle(.white)
                        .frame(minWidth: 44, minHeight: 44)
                        .background(Color.white.opacity(0.14), in: Circle())
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Đóng")
                .accessibilityIdentifier("close-auth-sheet")

                Spacer()
            }

            HStack(spacing: BrandSpacing.xs) {
                Text("F")
                    .font(.headline.weight(.bold))
                    .foregroundStyle(BrandColors.greenDeep)
                    .frame(width: 32, height: 32)
                    .background(.white, in: RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous))
                    .accessibilityHidden(true)

                Text("FinTrust")
                    .font(.title3.weight(.bold))
                    .foregroundStyle(.white)
            }

            VStack(spacing: BrandSpacing.xxs) {
                Text(mode == .register ? "Tạo tài khoản mới" : "Chào mừng trở lại")
                    .font(.title2.weight(.bold))
                    .foregroundStyle(.white)
                    .multilineTextAlignment(.center)
                    .accessibilityAddTraits(.isHeader)

                Text(
                    mode == .register
                        ? "Đăng ký để bắt đầu khám phá gói vay FinTrust"
                        : "Đăng nhập để tiếp tục sử dụng FinTrust"
                )
                .font(.subheadline)
                .foregroundStyle(Color.white.opacity(0.86))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.top, 2)
        }
        .frame(maxWidth: 520)
        .padding(.horizontal, BrandSpacing.md)
        .padding(.top, BrandSpacing.sm)
        .padding(.bottom, 24)
        .frame(maxWidth: .infinity)
        .background {
            AuthHeroBackground()
                .fill(BrandColors.greenDeep)
                .ignoresSafeArea(edges: .top)
        }
    }

    // MARK: - Pill Mode Switcher

    private var modeSwitcher: some View {
        HStack(spacing: 4) {
            ForEach(AuthMode.allCases) { item in
                let isSelected = (mode == item)
                Button {
                    switchMode(to: item)
                } label: {
                    Text(item.rawValue)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(isSelected ? Color.white : BrandColors.textPrimary)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .background(
                            RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                                .fill(isSelected ? BrandColors.greenDeep : Color.clear)
                        )
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(isSelected ? [.isButton, .isSelected] : [.isButton])
                .accessibilityIdentifier(item == .signIn ? "auth-tab-signin" : "auth-tab-register")
            }
        }
        .padding(4)
        .background(
            RoundedRectangle(cornerRadius: BrandRadius.md + 2, style: .continuous)
                .fill(BrandColors.surfaceMuted)
        )
    }

    // MARK: - Form Inputs

    private var credentialsFields: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.md) {
            if mode == .register {
                authTextField(
                    label: "Họ và tên",
                    icon: "person",
                    placeholder: "Nhập họ và tên",
                    text: $displayName,
                    errorText: fieldErrors["displayName"],
                    isFocused: focusedField == .displayName
                ) {
                    TextField("Nhập họ và tên", text: $displayName)
                        .textContentType(.name)
                        .focused($focusedField, equals: .displayName)
                        .accessibilityLabel("Họ và tên hiển thị")
                        .accessibilityIdentifier("auth-name-field")
                }
            }

            authTextField(
                label: "Địa chỉ Gmail",
                icon: "envelope",
                placeholder: "tenban@gmail.com",
                text: $email,
                errorText: fieldErrors["email"],
                isFocused: focusedField == .email
            ) {
                TextField("tenban@gmail.com", text: $email)
                    .keyboardType(.emailAddress)
                    .textContentType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .focused($focusedField, equals: .email)
                    .accessibilityLabel("Địa chỉ Gmail")
                    .accessibilityIdentifier("auth-email-field")
            }

            FinTrustPasswordField(
                title: "Mật khẩu",
                placeholder: "Nhập mật khẩu (tối thiểu 12 ký tự)",
                leadingIcon: "lock",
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
                helperText: mode == .register ? "Mật khẩu từ 12 đến 128 ký tự." : nil,
                errorText: fieldErrors["password"]
            )

            if mode == .register {
                FinTrustPasswordField(
                    title: "Xác nhận mật khẩu",
                    placeholder: "Nhập lại mật khẩu",
                    leadingIcon: "lock.shield",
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

    private func authTextField<Input: View>(
        label: String,
        icon: String,
        placeholder: String,
        text: Binding<String>,
        errorText: String?,
        isFocused: Bool,
        @ViewBuilder input: () -> Input
    ) -> some View {
        VStack(alignment: .leading, spacing: BrandSpacing.xs) {
            Text(label)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(BrandColors.textPrimary)

            HStack(spacing: BrandSpacing.xs) {
                Image(systemName: icon)
                    .font(.subheadline)
                    .foregroundStyle(isFocused ? BrandColors.green : BrandColors.textMuted)
                    .frame(width: 22)
                    .accessibilityHidden(true)

                input()
                    .font(.body)
                    .foregroundStyle(BrandColors.textPrimary)
            }
            .padding(.horizontal, BrandSpacing.sm)
            .frame(minHeight: 50)
            .background(
                RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                    .fill(BrandColors.surface)
            )
            .overlay(
                RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                    .stroke(
                        errorText != nil
                            ? BrandColors.danger
                            : (isFocused ? BrandColors.green : BrandColors.borderSubtle),
                        lineWidth: (isFocused || errorText != nil) ? 1.5 : 1
                    )
            )

            if let errorText, !errorText.isEmpty {
                Label(errorText, systemImage: "exclamationmark.circle.fill")
                    .font(.caption)
                    .foregroundStyle(BrandColors.danger)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    // MARK: - Primary Button & Footer Prompt

    private var submitButton: some View {
        Button {
            Task { await submit() }
        } label: {
            HStack(spacing: BrandSpacing.xs) {
                if isSubmitting {
                    ProgressView()
                        .tint(.white)
                        .accessibilityHidden(true)
                }
                Text(mode == .register ? "Đăng ký" : "Đăng nhập")
                    .font(.headline)
            }
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(
                RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                    .fill(isSubmitting ? BrandColors.greenDeep.opacity(0.55) : BrandColors.greenDeep)
            )
            .contentShape(RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous))
        }
        .buttonStyle(.plain)
        .disabled(isSubmitting)
        .accessibilityIdentifier("auth-submit-button")
    }

    private var bottomSwitchPrompt: some View {
        HStack(spacing: 4) {
            Spacer()
            Text(mode == .register ? "Đã có tài khoản?" : "Bạn chưa có tài khoản?")
                .font(.subheadline)
                .foregroundStyle(BrandColors.textSecondary)

            Button(mode == .register ? "Đăng nhập ngay" : "Đăng ký ngay") {
                switchMode(to: mode == .register ? .signIn : .register)
            }
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(BrandColors.greenDeep)
            .frame(minHeight: 44)
            Spacer()
        }
        .padding(.top, BrandSpacing.xs)
    }

    private func switchMode(to next: AuthMode) {
        guard mode != next else { return }
        mode = next
        errorMessage = nil
        fieldErrors = [:]
        password = ""
        confirmPassword = ""
        isPasswordRevealed = false
        isConfirmPasswordRevealed = false
        activePasswordField = nil
    }

    #if DEBUG
    @ViewBuilder
    private var sheetSampleAccountsSection: some View {
        switch appState.demoConfigStatus {
        case .disabledInRelease:
            EmptyView()

        case .missing(let message):
            FTCard(accentColor: BrandColors.warning, borderColor: BrandColors.warningBorder, padding: BrandSpacing.sm) {
                VStack(alignment: .leading, spacing: BrandSpacing.xxs) {
                    Text("Tài khoản mẫu")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(BrandColors.textPrimary)
                    Text(message)
                        .font(.caption2)
                        .foregroundStyle(BrandColors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .accessibilityIdentifier("sheet-missing-demo-config-notice")

        case .loaded:
            if !appState.sampleTiles.isEmpty {
                FTCard(padding: BrandSpacing.sm) {
                    VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                        HStack {
                            Text("Tài khoản mẫu")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(BrandColors.textPrimary)
                            Spacer()
                            Text("Chạm để điền nhanh")
                                .font(.caption2)
                                .foregroundStyle(BrandColors.textSecondary)
                        }

                        ForEach(Array(appState.sampleTiles.enumerated()), id: \.element.id) { index, tile in
                            if index > 0 {
                                Divider()
                            }
                            sheetSampleRow(tile)
                        }
                    }
                }
            }
        }
    }

    private func sheetSampleRow(_ tile: SampleBorrowerTile) -> some View {
        let isSelected = email.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == tile.email.lowercased()
        let cleanName = FTDisplaySanitizer.cleanPersonName(tile.displayName)
        let hasPassword = !(tile.password ?? "").isEmpty

        return Button {
            let nextPassword = tile.password ?? ""
            email = tile.email
            password = nextPassword
            isPasswordRevealed = false
            errorMessage = nil
            fieldErrors = [:]
            focusedField = nil
            activePasswordField = nextPassword.isEmpty ? .password : nil
        } label: {
            HStack(spacing: BrandSpacing.xs) {
                Image(systemName: isSelected ? "checkmark.circle.fill" : "person.crop.circle")
                    .font(.subheadline)
                    .foregroundStyle(isSelected ? BrandColors.green : BrandColors.textMuted)
                    .accessibilityHidden(true)

                VStack(alignment: .leading, spacing: 1) {
                    Text(cleanName)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(BrandColors.textPrimary)
                        .lineLimit(1)
                    Text(tile.email)
                        .font(.caption2)
                        .foregroundStyle(BrandColors.textSecondary)
                        .lineLimit(1)
                        .truncationMode(.middle)
                }

                Spacer(minLength: BrandSpacing.xs)

                Text(hasPassword ? "Điền sẵn" : "Điền email")
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(BrandColors.greenDeep)
                    .padding(.horizontal, BrandSpacing.xs)
                    .padding(.vertical, 4)
                    .background(
                        Capsule().fill(isSelected ? BrandColors.mint : BrandColors.mintSoft)
                    )
            }
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("sheet-sample-tile-\(tile.id)")
        .accessibilityLabel("Điền tài khoản mẫu \(cleanName): \(tile.email)")
    }
    #endif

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

    enum Field: Hashable {
        case fullName
        case phone
        case occupation
    }

    @State private var fullName: String = ""
    @State private var email: String = ""
    @State private var hasDateOfBirth: Bool = false
    @State private var dateOfBirthValue: Date = Calendar(identifier: .gregorian).date(from: DateComponents(year: 1998, month: 1, day: 15)) ?? Date()
    @State private var phoneNumber: String = ""
    @State private var occupationSummary: String = ""
    @State private var isLoadingProfile: Bool = false
    @State private var isSaving: Bool = false
    @State private var feedbackMessage: String? = nil
    @State private var fieldErrors: [String: String] = [:]
    @State private var isError: Bool = false
    @FocusState private var focusedField: Field?

    private var currentDateOfBirthString: String? {
        hasDateOfBirth ? FinTrustFormatters.formatDateOnly(dateOfBirthValue) : nil
    }

    private var willInvalidateVerifiedKyc: Bool {
        guard appState.kycRecord.status == .verified else { return false }
        let nameChanged = fullName.trimmingCharacters(in: .whitespacesAndNewlines) != appState.profile.fullName.trimmingCharacters(in: .whitespacesAndNewlines)
        let dobChanged = currentDateOfBirthString != appState.profile.normalizedDateOfBirthForAPI
        return nameChanged || dobChanged
    }

    private var dobDateRange: ClosedRange<Date> {
        let cal = Calendar(identifier: .gregorian)
        let minDate = cal.date(from: DateComponents(year: 1920, month: 1, day: 1)) ?? Date.distantPast
        return minDate...Date()
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                if let feedbackMessage {
                    FTInlineBanner(
                        tone: isError ? .danger : .success,
                        message: FTDisplaySanitizer.clean(feedbackMessage)
                    )
                    .accessibilityIdentifier("profile-feedback-banner")
                }

                if willInvalidateVerifiedKyc {
                    FTInlineBanner(
                        tone: .warning,
                        message: "Thay đổi họ tên hoặc ngày sinh sẽ đưa trạng thái xác minh căn cước về cần xác minh lại."
                    )
                }

                FTCard {
                    VStack(alignment: .leading, spacing: BrandSpacing.md) {
                        HStack {
                            FTSectionHeader(
                                "Thông tin cá nhân",
                                subtitle: "Cập nhật họ tên, ngày sinh, số điện thoại và nghề nghiệp cho hồ sơ vay."
                            )
                            if isLoadingProfile {
                                Spacer()
                                ProgressView()
                                    .tint(BrandColors.green)
                            }
                        }

                        FTFormField(
                            label: "Họ và tên",
                            errorText: fieldErrors["fullName"],
                            isFocused: focusedField == .fullName
                        ) {
                            TextField("Nguyễn Minh Anh", text: $fullName)
                                .textContentType(.name)
                                .focused($focusedField, equals: .fullName)
                                .accessibilityLabel("Họ và tên")
                                .accessibilityIdentifier("profile-fullname-field")
                        }

                        VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                            Text("Ngày sinh")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(BrandColors.textPrimary)

                            if hasDateOfBirth {
                                HStack {
                                    DatePicker(
                                        "Ngày sinh",
                                        selection: $dateOfBirthValue,
                                        in: dobDateRange,
                                        displayedComponents: .date
                                    )
                                    .labelsHidden()
                                    .environment(\.locale, Locale(identifier: "vi_VN"))
                                    .tint(BrandColors.green)
                                    .accessibilityLabel("Chọn ngày sinh")
                                    .accessibilityIdentifier("profile-dob-picker")

                                    Spacer()

                                    Text(FinTrustFormatters.dateOnlyDisplay(currentDateOfBirthString))
                                        .font(.subheadline.weight(.medium))
                                        .foregroundStyle(BrandColors.textSecondary)
                                        .accessibilityIdentifier("profile-dob-value")
                                }
                                .padding(.horizontal, BrandSpacing.sm)
                                .frame(minHeight: 48)
                                .background(
                                    RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                                        .fill(BrandColors.surface)
                                )
                                .overlay(
                                    RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                                        .stroke(
                                            fieldErrors["dateOfBirth"] != nil ? BrandColors.danger : BrandColors.borderSubtle,
                                            lineWidth: 1
                                        )
                                )
                            } else {
                                Button {
                                    hasDateOfBirth = true
                                } label: {
                                    HStack {
                                        Label("Chọn ngày sinh", systemImage: "calendar")
                                            .font(.body)
                                            .foregroundStyle(BrandColors.greenDeep)
                                        Spacer()
                                        Text("Chưa chọn")
                                            .font(.subheadline)
                                            .foregroundStyle(BrandColors.textMuted)
                                    }
                                    .padding(.horizontal, BrandSpacing.sm)
                                    .frame(minHeight: 48)
                                    .background(
                                        RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                                            .fill(BrandColors.surface)
                                    )
                                    .overlay(
                                        RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                                            .stroke(
                                                fieldErrors["dateOfBirth"] != nil ? BrandColors.danger : BrandColors.borderSubtle,
                                                lineWidth: 1
                                            )
                                    )
                                }
                                .buttonStyle(.plain)
                                .accessibilityIdentifier("profile-dob-add-button")
                            }

                            if let dobError = fieldErrors["dateOfBirth"], !dobError.isEmpty {
                                Label(dobError, systemImage: "exclamationmark.circle.fill")
                                    .font(.caption)
                                    .foregroundStyle(BrandColors.danger)
                            } else {
                                Text("Ngày sinh được dùng để đối chiếu khi xác minh căn cước.")
                                    .font(.caption)
                                    .foregroundStyle(BrandColors.textSecondary)
                            }
                        }

                        FTFormField(
                            label: "Email đăng nhập",
                            helperText: "Email gắn với tài khoản hiện tại và không thể thay đổi."
                        ) {
                            TextField("tenban@gmail.com", text: $email)
                                .disabled(true)
                                .foregroundStyle(BrandColors.textSecondary)
                                .accessibilityLabel("Email đăng nhập")
                        }

                        FTFormField(
                            label: "Số điện thoại",
                            helperText: "Số điện thoại Việt Nam, ví dụ: 0912345678.",
                            errorText: fieldErrors["phone"],
                            isFocused: focusedField == .phone
                        ) {
                            TextField("0912345678", text: $phoneNumber)
                                .keyboardType(.phonePad)
                                .textContentType(.telephoneNumber)
                                .focused($focusedField, equals: .phone)
                                .accessibilityLabel("Số điện thoại")
                                .accessibilityIdentifier("profile-phone-field")
                        }

                        FTFormField(
                            label: "Nghề nghiệp",
                            errorText: fieldErrors["occupationSummary"],
                            isFocused: focusedField == .occupation
                        ) {
                            TextField("Nhân viên văn phòng", text: $occupationSummary)
                                .focused($focusedField, equals: .occupation)
                                .accessibilityLabel("Nghề nghiệp")
                                .accessibilityIdentifier("profile-occupation-field")
                        }
                    }
                }

                FTPrimaryButton(
                    "Lưu thông tin cá nhân",
                    systemImage: "checkmark.circle.fill",
                    isLoading: isSaving
                ) {
                    focusedField = nil
                    Task { await saveProfile() }
                }
                .disabled(isSaving)
                .accessibilityIdentifier("profile-save-button")
            }
            .frame(maxWidth: 640)
            .padding(BrandSpacing.md)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(BrandColors.canvas)
        .navigationTitle("Thông tin cá nhân")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            syncFromAppState()
        }
        .task {
            isLoadingProfile = true
            await appState.refreshProfile()
            isLoadingProfile = false
            syncFromAppState()
        }
    }

    private func syncFromAppState() {
        fullName = FTDisplaySanitizer.clean(appState.profile.fullName)
        email = appState.currentSession?.email ?? appState.profile.email
        if let parsedDob = FinTrustFormatters.parseDateOnly(appState.profile.dateOfBirth) {
            dateOfBirthValue = parsedDob
            hasDateOfBirth = true
        } else {
            hasDateOfBirth = false
        }
        phoneNumber = appState.profile.phoneNumber
        occupationSummary = FTDisplaySanitizer.clean(appState.profile.occupationSummary)
    }

    private func saveProfile() async {
        fieldErrors = [:]
        if !hasDateOfBirth {
            isError = true
            fieldErrors["dateOfBirth"] = "Vui lòng chọn ngày sinh."
            feedbackMessage = "Vui lòng chọn ngày sinh trước khi lưu."
            return
        }
        if occupationSummary.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            isError = true
            fieldErrors["occupationSummary"] = "Vui lòng nhập nghề nghiệp."
            feedbackMessage = "Vui lòng nhập nghề nghiệp trước khi lưu."
            return
        }

        isSaving = true
        defer { isSaving = false }
        let result = await appState.updateProfile(
            BorrowerProfile(
                fullName: fullName,
                email: email,
                dateOfBirth: currentDateOfBirthString,
                phoneNumber: phoneNumber,
                occupationSummary: occupationSummary
            )
        )
        switch result {
        case .success(let saved):
            isError = false
            fullName = saved.fullName
            phoneNumber = saved.phoneNumber
            occupationSummary = saved.occupationSummary
            if let parsedDob = FinTrustFormatters.parseDateOnly(saved.dateOfBirth) {
                dateOfBirthValue = parsedDob
                hasDateOfBirth = true
            }
            feedbackMessage = "Đã lưu thông tin cá nhân."
        case .failure(let error):
            isError = true
            fieldErrors = error.fieldErrors
            feedbackMessage = error.message
        }
    }
}

private struct AuthHeroBackground: Shape {
    func path(in rect: CGRect) -> Path {
        let shoulder = min(20, rect.height * 0.15)
        let edge = rect.maxY - shoulder

        var path = Path()
        path.move(to: CGPoint(x: rect.minX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX, y: edge))
        path.addQuadCurve(
            to: CGPoint(x: rect.maxX - shoulder, y: rect.maxY),
            control: CGPoint(x: rect.maxX, y: rect.maxY)
        )
        path.addLine(to: CGPoint(x: rect.minX + shoulder, y: rect.maxY))
        path.addQuadCurve(
            to: CGPoint(x: rect.minX, y: edge),
            control: CGPoint(x: rect.minX, y: rect.maxY)
        )
        path.closeSubpath()
        return path
    }
}

private struct AuthBottomWaveAccent: View {
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width
            let h = geo.size.height

            ZStack {
                Path { path in
                    path.move(to: CGPoint(x: 0, y: h * 0.30))
                    path.addCurve(
                        to: CGPoint(x: w, y: h * 0.35),
                        control1: CGPoint(x: w * 0.32, y: h * 0.92),
                        control2: CGPoint(x: w * 0.68, y: h * 0.08)
                    )
                    path.addLine(to: CGPoint(x: w, y: h))
                    path.addLine(to: CGPoint(x: 0, y: h))
                    path.closeSubpath()
                }
                .fill(BrandColors.mint.opacity(colorScheme == .dark ? 0.10 : 0.45))

                Path { path in
                    path.move(to: CGPoint(x: 0, y: h * 0.58))
                    path.addCurve(
                        to: CGPoint(x: w, y: h * 0.50),
                        control1: CGPoint(x: w * 0.35, y: h * 0.25),
                        control2: CGPoint(x: w * 0.68, y: h * 0.92)
                    )
                    path.addLine(to: CGPoint(x: w, y: h))
                    path.addLine(to: CGPoint(x: 0, y: h))
                    path.closeSubpath()
                }
                .fill(BrandColors.mint.opacity(colorScheme == .dark ? 0.16 : 0.72))
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

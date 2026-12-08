import SwiftUI

/// Presentation-only sanitizer for non-Home FinTrust screens.
/// Removes internal/demo/fixture suffixes and wording without mutating underlying records or IDs.
enum FTDisplaySanitizer {
    private static let patterns: [String] = [
        #"\([^)]*(?i:fixture|preview|demo|giả lập|mô phỏng|dữ liệu mẫu|mẫu|sandbox)[^)]*\)"#,
        #"(?i)\bdữ\s+liệu\s+mẫu\b"#,
        #"(?i)\bmô\s+phỏng\b"#,
        #"(?i)\bgiả\s+lập\b"#,
        #"(?i)\bsandbox\b"#,
        #"(?i)\bdemo\b"#,
        #"(?i)\bpreview\b"#,
        #"(?i)\bfixture\b"#,
        #"(?i)\b(gói|hồ sơ|tài khoản|thẻ|số điện thoại|dòng tiền|khoản vay)\s+mẫu\b"#
    ]

    static func clean(_ raw: String) -> String {
        var result = raw
        // Preserve the noun when stripping "<noun> mẫu"
        result = result.replacingOccurrences(
            of: #"(?i)\b(gói|hồ sơ|tài khoản|thẻ|số điện thoại|dòng tiền|khoản vay)\s+mẫu\b"#,
            with: "$1",
            options: .regularExpression
        )
        for pattern in patterns.dropLast() {
            result = result.replacingOccurrences(
                of: pattern,
                with: "",
                options: .regularExpression
            )
        }
        result = result.replacingOccurrences(of: #"\s{2,}"#, with: " ", options: .regularExpression)
        result = result.replacingOccurrences(of: #"\s+([,.;:!?])"#, with: "$1", options: .regularExpression)
        result = result.replacingOccurrences(of: #"\s*[—–-]\s*$"#, with: "", options: .regularExpression)
        result = result.replacingOccurrences(of: #"^\s*[—–-]\s*"#, with: "", options: .regularExpression)
        return result.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func cleanPackageName(_ raw: String, organizationName: String? = nil) -> String {
        let cleaned = clean(clean(raw).replacingOccurrences(
            of: #"(?i)\borg[-_][a-z0-9_-]+\b"#,
            with: NSRegularExpression.escapedTemplate(for: organizationName ?? ""),
            options: .regularExpression
        ))
        return cleaned.isEmpty ? "Gói vay" : cleaned
    }

    static func cleanOrganization(_ raw: String?) -> String? {
        guard let raw else { return nil }
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        if trimmed.range(of: #"(?i)^org[-_]"#, options: .regularExpression) != nil
            || UUID(uuidString: trimmed) != nil {
            return nil
        }
        let cleaned = clean(trimmed)
        return cleaned.isEmpty ? nil : cleaned
    }

    static func cleanPersonName(_ raw: String, fallback: String = "Người dùng FinTrust") -> String {
        let cleaned = clean(raw)
        return cleaned.isEmpty ? fallback : cleaned
    }
}

// MARK: - Flat Card Container (aligned with approved Home design)

struct FTCard<Content: View>: View {
    private let accentColor: Color?
    private let borderColor: Color
    private let padding: CGFloat
    private let content: Content

    init(
        accentColor: Color? = nil,
        borderColor: Color = BrandColors.borderSubtle,
        padding: CGFloat = BrandSpacing.md,
        @ViewBuilder content: () -> Content
    ) {
        self.accentColor = accentColor
        self.borderColor = borderColor
        self.padding = padding
        self.content = content()
    }

    var body: some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(
                RoundedRectangle(cornerRadius: BrandRadius.card, style: .continuous)
                    .fill(BrandColors.surface)
            )
            .overlay(alignment: .leading) {
                if let accentColor {
                    RoundedRectangle(cornerRadius: 2, style: .continuous)
                        .fill(accentColor)
                        .frame(width: 3)
                        .padding(.vertical, BrandSpacing.sm)
                        .padding(.leading, 1)
                        .accessibilityHidden(true)
                }
            }
            .overlay(
                RoundedRectangle(cornerRadius: BrandRadius.card, style: .continuous)
                    .stroke(borderColor, lineWidth: 1)
            )
    }
}

/// Subtle layered mint wave decoration for the bottom-right corner of loan package cards.
struct PackageCardWaveAccent: View {
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width
            let h = geo.size.height

            ZStack {
                // Back softer wave
                Path { path in
                    path.move(to: CGPoint(x: w * 0.22, y: h))
                    path.addCurve(
                        to: CGPoint(x: w, y: h * 0.42),
                        control1: CGPoint(x: w * 0.56, y: h * 0.96),
                        control2: CGPoint(x: w * 0.72, y: h * 0.46)
                    )
                    path.addLine(to: CGPoint(x: w, y: h))
                    path.closeSubpath()
                }
                .fill(BrandColors.mint.opacity(colorScheme == .dark ? 0.10 : 0.45))

                // Front deeper mint wave
                Path { path in
                    path.move(to: CGPoint(x: w * 0.42, y: h))
                    path.addCurve(
                        to: CGPoint(x: w, y: h * 0.58),
                        control1: CGPoint(x: w * 0.68, y: h * 0.96),
                        control2: CGPoint(x: w * 0.78, y: h * 0.60)
                    )
                    path.addLine(to: CGPoint(x: w, y: h))
                    path.closeSubpath()
                }
                .fill(BrandColors.mint.opacity(colorScheme == .dark ? 0.16 : 0.72))
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: BrandRadius.card, style: .continuous))
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

// MARK: - Section Header

struct FTSectionHeader: View {
    let title: String
    let subtitle: String?

    init(_ title: String, subtitle: String? = nil) {
        self.title = title
        self.subtitle = subtitle
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title)
                .font(.headline)
                .foregroundStyle(BrandColors.textPrimary)
                .accessibilityAddTraits(.isHeader)
            if let subtitle, !subtitle.isEmpty {
                Text(subtitle)
                    .font(.caption)
                    .foregroundStyle(BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}

// MARK: - Buttons (>= 44pt touch target, flat 6pt radius)

private struct FTPressableButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .opacity(configuration.isPressed ? 0.86 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

struct FTPrimaryButton: View {
    let title: String
    let systemImage: String?
    let isLoading: Bool
    let isDisabled: Bool
    let action: () -> Void

    init(
        _ title: String,
        systemImage: String? = nil,
        isLoading: Bool = false,
        isDisabled: Bool = false,
        action: @escaping () -> Void
    ) {
        self.title = title
        self.systemImage = systemImage
        self.isLoading = isLoading
        self.isDisabled = isDisabled
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            HStack(spacing: BrandSpacing.xs) {
                if isLoading {
                    ProgressView()
                        .tint(.white)
                        .accessibilityHidden(true)
                } else if let systemImage {
                    Image(systemName: systemImage)
                        .font(.subheadline.weight(.semibold))
                        .accessibilityHidden(true)
                }
                Text(title)
                    .font(.subheadline.weight(.semibold))
                    .multilineTextAlignment(.center)
            }
            .foregroundStyle(Color.white)
            .frame(maxWidth: .infinity, minHeight: 48)
            .padding(.horizontal, BrandSpacing.md)
            .padding(.vertical, BrandSpacing.xs)
            .background(
                RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                    .fill((isDisabled || isLoading) ? BrandColors.green.opacity(0.45) : BrandColors.green)
            )
            .contentShape(RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous))
        }
        .buttonStyle(FTPressableButtonStyle())
        .disabled(isDisabled || isLoading)
        .accessibilityValue(isLoading ? "Đang xử lý" : "")
    }
}

struct FTSecondaryButton: View {
    let title: String
    let systemImage: String?
    let isDisabled: Bool
    let action: () -> Void

    init(
        _ title: String,
        systemImage: String? = nil,
        isDisabled: Bool = false,
        action: @escaping () -> Void
    ) {
        self.title = title
        self.systemImage = systemImage
        self.isDisabled = isDisabled
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            HStack(spacing: BrandSpacing.xs) {
                if let systemImage {
                    Image(systemName: systemImage)
                        .font(.subheadline.weight(.semibold))
                        .accessibilityHidden(true)
                }
                Text(title)
                    .font(.subheadline.weight(.semibold))
                    .multilineTextAlignment(.center)
            }
            .foregroundStyle(isDisabled ? BrandColors.textMuted : BrandColors.textPrimary)
            .frame(maxWidth: .infinity, minHeight: 46)
            .padding(.horizontal, BrandSpacing.md)
            .padding(.vertical, BrandSpacing.xs)
            .background(
                RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                    .fill(BrandColors.surface)
            )
            .overlay(
                RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                    .stroke(BrandColors.borderStrong, lineWidth: 1)
            )
            .contentShape(RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous))
        }
        .buttonStyle(FTPressableButtonStyle())
        .disabled(isDisabled)
    }
}

struct FTDestructiveButton: View {
    let title: String
    let systemImage: String?
    let isDisabled: Bool
    let action: () -> Void

    init(
        _ title: String,
        systemImage: String? = nil,
        isDisabled: Bool = false,
        action: @escaping () -> Void
    ) {
        self.title = title
        self.systemImage = systemImage
        self.isDisabled = isDisabled
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            HStack(spacing: BrandSpacing.xs) {
                if let systemImage {
                    Image(systemName: systemImage)
                        .font(.subheadline.weight(.semibold))
                        .accessibilityHidden(true)
                }
                Text(title)
                    .font(.subheadline.weight(.semibold))
                    .multilineTextAlignment(.center)
            }
            .foregroundStyle(BrandColors.danger)
            .frame(maxWidth: .infinity, minHeight: 46)
            .padding(.horizontal, BrandSpacing.md)
            .padding(.vertical, BrandSpacing.xs)
            .background(
                RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                    .fill(BrandColors.dangerSoft.opacity(0.6))
            )
            .overlay(
                RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                    .stroke(BrandColors.dangerBorder, lineWidth: 1)
            )
            .contentShape(RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous))
        }
        .buttonStyle(FTPressableButtonStyle())
        .disabled(isDisabled)
    }
}

// MARK: - Filter Chip (>= 44pt tap target)

struct FTFilterChip: View {
    let title: String
    let systemImage: String?
    let isSelected: Bool
    let action: () -> Void

    init(
        _ title: String,
        systemImage: String? = nil,
        isSelected: Bool,
        action: @escaping () -> Void
    ) {
        self.title = title
        self.systemImage = systemImage
        self.isSelected = isSelected
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            HStack(spacing: BrandSpacing.xxs) {
                if let systemImage {
                    Image(systemName: systemImage)
                        .font(.caption.weight(.semibold))
                        .accessibilityHidden(true)
                }
                Text(title)
                    .font(.subheadline.weight(isSelected ? .semibold : .medium))
                    .lineLimit(1)
            }
            .foregroundStyle(isSelected ? Color.white : BrandColors.textPrimary)
            .padding(.horizontal, BrandSpacing.sm)
            .padding(.vertical, BrandSpacing.xs)
            .background(
                Capsule()
                    .fill(isSelected ? BrandColors.greenDeep : BrandColors.surface)
            )
            .overlay(
                Capsule()
                    .stroke(isSelected ? BrandColors.greenDeep : BrandColors.borderSubtle, lineWidth: 1)
            )
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(FTPressableButtonStyle())
        .accessibilityAddTraits(isSelected ? [.isButton, .isSelected] : [.isButton])
    }
}

// MARK: - Inline Feedback Banner

struct FTInlineBanner: View {
    enum Tone {
        case info
        case success
        case warning
        case danger

        var foreground: Color {
            switch self {
            case .info: return BrandColors.info
            case .success: return BrandColors.success
            case .warning: return BrandColors.warning
            case .danger: return BrandColors.danger
            }
        }

        var background: Color {
            switch self {
            case .info: return BrandColors.infoSoft.opacity(0.65)
            case .success: return BrandColors.mintSoft
            case .warning: return BrandColors.warningSoft.opacity(0.75)
            case .danger: return BrandColors.dangerSoft.opacity(0.75)
            }
        }

        var border: Color {
            switch self {
            case .info: return BrandColors.infoBorder
            case .success: return BrandColors.successBorder
            case .warning: return BrandColors.warningBorder
            case .danger: return BrandColors.dangerBorder
            }
        }

        var icon: String {
            switch self {
            case .info: return "info.circle.fill"
            case .success: return "checkmark.circle.fill"
            case .warning: return "exclamationmark.triangle.fill"
            case .danger: return "xmark.octagon.fill"
            }
        }
    }

    let tone: Tone
    let title: String?
    let message: String
    let onDismiss: (() -> Void)?

    init(
        tone: Tone,
        title: String? = nil,
        message: String,
        onDismiss: (() -> Void)? = nil
    ) {
        self.tone = tone
        self.title = title
        self.message = message
        self.onDismiss = onDismiss
    }

    var body: some View {
        HStack(alignment: .top, spacing: BrandSpacing.xs) {
            Image(systemName: tone.icon)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(tone.foreground)
                .padding(.top, 2)
                .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 2) {
                if let title, !title.isEmpty {
                    Text(title)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(BrandColors.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Text(message)
                    .font(.subheadline)
                    .foregroundStyle(tone == .danger ? BrandColors.danger : BrandColors.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
            }

            Spacer(minLength: 0)

            if let onDismiss {
                Button {
                    onDismiss()
                } label: {
                    Image(systemName: "xmark")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(BrandColors.textSecondary)
                        .frame(minWidth: 44, minHeight: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Đóng thông báo")
            }
        }
        .padding(BrandSpacing.sm)
        .background(
            RoundedRectangle(cornerRadius: BrandRadius.card, style: .continuous)
                .fill(tone.background)
        )
        .overlay(
            RoundedRectangle(cornerRadius: BrandRadius.card, style: .continuous)
                .stroke(tone.border, lineWidth: 1)
        )
        .accessibilityElement(children: onDismiss == nil ? .combine : .contain)
    }
}

// MARK: - Key-Value & Metric Cells

struct FTKeyValueRow: View {
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    let label: String
    let value: String
    let emphasize: Bool
    let valueColor: Color?

    init(
        _ label: String,
        value: String,
        emphasize: Bool = false,
        valueColor: Color? = nil
    ) {
        self.label = label
        self.value = value
        self.emphasize = emphasize
        self.valueColor = valueColor
    }

    private var resolvedValueColor: Color {
        if let valueColor { return valueColor }
        return emphasize ? BrandColors.textPrimary : BrandColors.textPrimary
    }

    var body: some View {
        Group {
            if dynamicTypeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 2) {
                    Text(label)
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textSecondary)
                    Text(value)
                        .font(emphasize ? .subheadline.weight(.semibold) : .subheadline)
                        .monospacedDigit()
                        .foregroundStyle(resolvedValueColor)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                HStack(alignment: .firstTextBaseline, spacing: BrandSpacing.sm) {
                    Text(label)
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.textSecondary)
                    Spacer(minLength: BrandSpacing.xs)
                    Text(value)
                        .font(emphasize ? .subheadline.weight(.semibold) : .subheadline)
                        .monospacedDigit()
                        .foregroundStyle(resolvedValueColor)
                        .multilineTextAlignment(.trailing)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

struct FTMetricCell: View {
    let label: String
    let value: String
    let accent: Color

    init(label: String, value: String, accent: Color = BrandColors.textPrimary) {
        self.label = label
        self.value = value
        self.accent = accent
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label)
                .font(.caption)
                .foregroundStyle(BrandColors.textSecondary)
            Text(value)
                .font(.subheadline.weight(.semibold))
                .monospacedDigit()
                .foregroundStyle(accent)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

// MARK: - State Views (Loading, Empty, Error)

struct FTLoadingCard: View {
    let message: String

    init(_ message: String = "Đang tải dữ liệu...") {
        self.message = message
    }

    var body: some View {
        FTCard {
            HStack(spacing: BrandSpacing.sm) {
                ProgressView()
                    .tint(BrandColors.green)
                    .accessibilityHidden(true)
                Text(message)
                    .font(.subheadline)
                    .foregroundStyle(BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.vertical, BrandSpacing.xs)
        }
        .accessibilityElement(children: .combine)
    }
}

struct FTEmptyCard: View {
    let title: String
    let message: String
    let systemImage: String
    let actionTitle: String?
    let action: (() -> Void)?

    init(
        title: String,
        message: String,
        systemImage: String = "tray",
        actionTitle: String? = nil,
        action: (() -> Void)? = nil
    ) {
        self.title = title
        self.message = message
        self.systemImage = systemImage
        self.actionTitle = actionTitle
        self.action = action
    }

    var body: some View {
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(spacing: BrandSpacing.xs) {
                    Image(systemName: systemImage)
                        .font(.title3.weight(.semibold))
                        .foregroundStyle(BrandColors.green)
                        .frame(width: 36, height: 36)
                        .background(
                            RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                                .fill(BrandColors.mintSoft)
                        )
                        .accessibilityHidden(true)

                    Text(title)
                        .font(.headline)
                        .foregroundStyle(BrandColors.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                }

                Text(message)
                    .font(.subheadline)
                    .foregroundStyle(BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)

                if let actionTitle, let action {
                    FTPrimaryButton(actionTitle, action: action)
                        .padding(.top, BrandSpacing.xxs)
                }
            }
        }
    }
}

struct FTErrorCard: View {
    let title: String
    let message: String
    let retryTitle: String
    let onRetry: () -> Void

    init(
        title: String = "Không thể tải dữ liệu",
        message: String,
        retryTitle: String = "Thử lại",
        onRetry: @escaping () -> Void
    ) {
        self.title = title
        self.message = message
        self.retryTitle = retryTitle
        self.onRetry = onRetry
    }

    var body: some View {
        FTCard(accentColor: BrandColors.danger, borderColor: BrandColors.dangerBorder) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(spacing: BrandSpacing.xs) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .foregroundStyle(BrandColors.danger)
                        .accessibilityHidden(true)
                    Text(title)
                        .font(.headline)
                        .foregroundStyle(BrandColors.textPrimary)
                }

                Text(message)
                    .font(.subheadline)
                    .foregroundStyle(BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)

                FTSecondaryButton(retryTitle, systemImage: "arrow.clockwise", action: onRetry)
            }
        }
    }
}

// MARK: - Form Field Wrapper

struct FTFormField<Input: View>: View {
    let label: String
    let helperText: String?
    let errorText: String?
    let isFocused: Bool
    let input: Input

    init(
        label: String,
        helperText: String? = nil,
        errorText: String? = nil,
        isFocused: Bool = false,
        @ViewBuilder input: () -> Input
    ) {
        self.label = label
        self.helperText = helperText
        self.errorText = errorText
        self.isFocused = isFocused
        self.input = input()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.xs) {
            Text(label)
                .font(.subheadline.weight(.medium))
                .foregroundStyle(BrandColors.textPrimary)

            input
                .padding(.horizontal, BrandSpacing.sm)
                .frame(minHeight: 46)
                .background(
                    RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                        .fill(BrandColors.surfaceMuted)
                )
                .overlay(
                    RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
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

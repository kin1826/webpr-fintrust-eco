import SwiftUI

/// Selective Liquid Glass container for iOS 26+ with accessible SwiftUI native fallback for iOS 17-18.
struct FinTrustFloatingBar<Content: View>: View {
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    private let content: Content

    init(@ViewBuilder content: () -> Content) {
        self.content = content()
    }

    var body: some View {
        if #available(iOS 26.0, *), !reduceTransparency {
            content
                .padding(.horizontal, BrandSpacing.md)
                .padding(.vertical, BrandSpacing.sm)
                .glassEffect(.regular.interactive(), in: RoundedRectangle(cornerRadius: BrandRadius.lg, style: .continuous))
                .shadow(color: Color.black.opacity(0.08), radius: 12, x: 0, y: 4)
        } else {
            fallbackBody
        }
    }

    @ViewBuilder
    private var fallbackBody: some View {
        if reduceTransparency {
            content
                .padding(.horizontal, BrandSpacing.md)
                .padding(.vertical, BrandSpacing.sm)
                .background(
                    RoundedRectangle(cornerRadius: BrandRadius.lg, style: .continuous)
                        .fill(BrandColors.surface)
                )
                .overlay(
                    RoundedRectangle(cornerRadius: BrandRadius.lg, style: .continuous)
                        .stroke(BrandColors.border, lineWidth: 1)
                )
                .shadow(color: Color.black.opacity(0.08), radius: 10, x: 0, y: 3)
        } else {
            content
                .padding(.horizontal, BrandSpacing.md)
                .padding(.vertical, BrandSpacing.sm)
                .background(
                    .regularMaterial,
                    in: RoundedRectangle(cornerRadius: BrandRadius.lg, style: .continuous)
                )
                .overlay(
                    RoundedRectangle(cornerRadius: BrandRadius.lg, style: .continuous)
                        .stroke(BrandColors.border.opacity(0.45), lineWidth: 0.75)
                )
                .shadow(color: Color.black.opacity(0.08), radius: 10, x: 0, y: 3)
        }
    }
}

/// Groups multiple glass chips on iOS 26+ via GlassEffectContainer, and uses a clean HStack on iOS 17-18.
struct FinTrustGlassChipGroup<Content: View>: View {
    private let spacing: CGFloat
    private let content: Content

    init(spacing: CGFloat = BrandSpacing.xs, @ViewBuilder content: () -> Content) {
        self.spacing = spacing
        self.content = content()
    }

    var body: some View {
        if #available(iOS 26.0, *) {
            GlassEffectContainer(spacing: spacing) {
                HStack(spacing: spacing) {
                    content
                }
            }
        } else {
            HStack(spacing: spacing) {
                content
            }
        }
    }
}

struct FinTrustFilterChip: View {
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency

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
            }
            .padding(.horizontal, BrandSpacing.sm)
            .padding(.vertical, BrandSpacing.xs)
            .foregroundStyle(isSelected ? Color.white : Color.primary)
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .modifier(ChipBackgroundModifier(isSelected: isSelected, reduceTransparency: reduceTransparency))
        .accessibilityAddTraits(isSelected ? [.isButton, .isSelected] : [.isButton])
    }
}

private struct ChipBackgroundModifier: ViewModifier {
    let isSelected: Bool
    let reduceTransparency: Bool

    func body(content: Content) -> some View {
        if #available(iOS 26.0, *), !reduceTransparency {
            if isSelected {
                content
                    .glassEffect(.regular.tint(BrandColors.green).interactive(), in: Capsule())
            } else {
                content
                    .glassEffect(.regular.interactive(), in: Capsule())
            }
        } else {
            if isSelected {
                content
                    .background(Capsule().fill(BrandColors.green))
            } else if reduceTransparency {
                content
                    .background(Capsule().fill(BrandColors.surface))
                    .overlay(Capsule().stroke(BrandColors.border, lineWidth: 1))
            } else {
                content
                    .background(.thinMaterial, in: Capsule())
                    .overlay(Capsule().stroke(BrandColors.border.opacity(0.45), lineWidth: 0.75))
            }
        }
    }
}

/// Primary CTA button that uses iOS 26 glassProminent style when available and borderedProminent fallback on iOS 17-18.
struct FinTrustPrimaryButton: View {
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
                        .accessibilityHidden(true)
                }
                Text(title)
                    .font(.headline)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, BrandSpacing.sm)
        }
        .modifier(PrimaryButtonStyleModifier())
        .tint(BrandColors.green)
        .disabled(isDisabled || isLoading)
        .accessibilityValue(isLoading ? "Đang xử lý" : "")
    }
}

private struct PrimaryButtonStyleModifier: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content.buttonStyle(.glassProminent)
        } else {
            content.buttonStyle(.borderedProminent)
        }
    }
}

struct FinTrustSecondaryButton: View {
    let title: String
    let systemImage: String?
    let action: () -> Void

    init(_ title: String, systemImage: String? = nil, action: @escaping () -> Void) {
        self.title = title
        self.systemImage = systemImage
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            HStack(spacing: BrandSpacing.xs) {
                if let systemImage {
                    Image(systemName: systemImage)
                        .accessibilityHidden(true)
                }
                Text(title)
                    .font(.subheadline.weight(.semibold))
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, BrandSpacing.sm)
        }
        .modifier(SecondaryButtonStyleModifier())
    }
}

private struct SecondaryButtonStyleModifier: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content.buttonStyle(.glass)
        } else {
            content.buttonStyle(.bordered)
        }
    }
}

/// High-contrast solid readable card surface for numbers, forms, terms, and FHS content.
struct FinTrustCard<Content: View>: View {
    private let content: Content

    init(@ViewBuilder content: () -> Content) {
        self.content = content()
    }

    var body: some View {
        content
            .padding(BrandSpacing.md)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(
                RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                    .fill(BrandColors.surface)
            )
            .overlay(
                RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                    .stroke(BrandColors.border.opacity(0.35), lineWidth: 0.75)
            )
    }
}

struct DemoDataBanner: View {
    let modeTitle: String
    let detail: String

    init(modeTitle: String = "Dữ liệu giả lập", detail: String = "Đang dùng fixture preview cục bộ (chưa nối API)") {
        self.modeTitle = modeTitle
        self.detail = detail
    }

    var body: some View {
        HStack(alignment: .top, spacing: BrandSpacing.xs) {
            Image(systemName: "info.circle.fill")
                .foregroundStyle(BrandColors.info)
                .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 2) {
                Text(modeTitle)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(BrandColors.navy)
                Text(detail)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
        }
        .padding(BrandSpacing.sm)
        .background(
            RoundedRectangle(cornerRadius: BrandRadius.sm, style: .continuous)
                .fill(BrandColors.infoSoft.opacity(0.55))
        )
        .overlay(
            RoundedRectangle(cornerRadius: BrandRadius.sm, style: .continuous)
                .stroke(BrandColors.info.opacity(0.25), lineWidth: 0.75)
        )
        .accessibilityElement(children: .combine)
    }
}


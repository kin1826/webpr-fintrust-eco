import SwiftUI

struct FinTrustLoadingView: View {
    let message: String

    init(_ message: String = "Đang tải dữ liệu...") {
        self.message = message
    }

    var body: some View {
        VStack(spacing: BrandSpacing.sm) {
            ProgressView()
                .controlSize(.large)
                .tint(BrandColors.green)
            Text(message)
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity, minHeight: 220)
        .padding(BrandSpacing.lg)
        .accessibilityElement(children: .combine)
    }
}

struct FinTrustEmptyView: View {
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
        ContentUnavailableView {
            Label(title, systemImage: systemImage)
        } description: {
            Text(message)
        } actions: {
            if let actionTitle, let action {
                Button(actionTitle, action: action)
                    .buttonStyle(.borderedProminent)
                    .tint(BrandColors.green)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 240)
    }
}

struct FinTrustErrorView: View {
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
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(spacing: BrandSpacing.xs) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .foregroundStyle(BrandColors.danger)
                        .accessibilityHidden(true)
                    Text(title)
                        .font(.headline)
                }

                Text(message)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)

                FinTrustPrimaryButton(retryTitle, systemImage: "arrow.clockwise", action: onRetry)
            }
        }
        .padding(BrandSpacing.md)
    }
}

struct KeyValueRow: View {
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    let label: String
    let value: String
    let emphasize: Bool

    init(_ label: String, value: String, emphasize: Bool = false) {
        self.label = label
        self.value = value
        self.emphasize = emphasize
    }

    var body: some View {
        Group {
            if dynamicTypeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 2) {
                    Text(label)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                    Text(value)
                        .font(emphasize ? .subheadline.weight(.semibold) : .subheadline)
                        .monospacedDigit()
                        .foregroundStyle(emphasize ? BrandColors.navy : .primary)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                HStack(alignment: .firstTextBaseline, spacing: BrandSpacing.sm) {
                    Text(label)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                    Spacer(minLength: BrandSpacing.xs)
                    Text(value)
                        .font(emphasize ? .subheadline.weight(.semibold) : .subheadline)
                        .monospacedDigit()
                        .foregroundStyle(emphasize ? BrandColors.navy : .primary)
                        .multilineTextAlignment(.trailing)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}


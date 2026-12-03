import SwiftUI

struct StatusBadge: View {
    let label: String
    let systemImage: String
    let foreground: Color
    let background: Color

    var body: some View {
        HStack(spacing: BrandSpacing.xxs) {
            Image(systemName: systemImage)
                .font(.caption2.weight(.bold))
                .accessibilityHidden(true)
            Text(label)
                .font(.caption.weight(.semibold))
        }
        .foregroundStyle(foreground)
        .padding(.horizontal, BrandSpacing.xs)
        .padding(.vertical, BrandSpacing.xxs)
        .background(
            Capsule().fill(background)
        )
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Trạng thái: \(label)")
    }
}

extension StatusBadge {
    static func application(_ status: ApplicationStatus) -> StatusBadge {
        switch status {
        case .submitted:
            return StatusBadge(
                label: status.labelVi,
                systemImage: "paperplane.fill",
                foreground: BrandColors.info,
                background: BrandColors.infoSoft
            )
        case .assessing:
            return StatusBadge(
                label: status.labelVi,
                systemImage: "magnifyingglass",
                foreground: BrandColors.warning,
                background: BrandColors.warningSoft
            )
        case .decisionPending:
            return StatusBadge(
                label: status.labelVi,
                systemImage: "clock.fill",
                foreground: BrandColors.warning,
                background: BrandColors.warningSoft
            )
        case .approved:
            return StatusBadge(
                label: status.labelVi,
                systemImage: "checkmark.circle.fill",
                foreground: BrandColors.success,
                background: BrandColors.successSoft
            )
        case .rejected:
            return StatusBadge(
                label: status.labelVi,
                systemImage: "xmark.circle.fill",
                foreground: BrandColors.danger,
                background: BrandColors.dangerSoft
            )
        case .cancelled:
            return StatusBadge(
                label: status.labelVi,
                systemImage: "slash.circle",
                foreground: BrandColors.neutral,
                background: BrandColors.neutralSoft
            )
        }
    }

    static func availability(isOpen: Bool = true) -> StatusBadge {
        if isOpen {
            return StatusBadge(
                label: "Đang mở",
                systemImage: "checkmark.seal.fill",
                foreground: BrandColors.success,
                background: BrandColors.successSoft
            )
        }
        return StatusBadge(
            label: "Tạm đóng",
            systemImage: "pause.circle.fill",
            foreground: BrandColors.neutral,
            background: BrandColors.neutralSoft
        )
    }
}


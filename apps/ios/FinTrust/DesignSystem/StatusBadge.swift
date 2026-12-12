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
                .fixedSize(horizontal: false, vertical: true)
                .multilineTextAlignment(.leading)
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
    static func application(_ application: BorrowerApplication) -> StatusBadge {
        applicationBadge(status: application.borrowerStatus, label: application.borrowerStatusLabelVi)
    }

    private static func applicationBadge(status: ApplicationStatus, label: String) -> StatusBadge {
        switch status {
        case .draft, .unknown:
            return StatusBadge(
                label: label,
                systemImage: "doc.badge.ellipsis",
                foreground: BrandColors.neutral,
                background: BrandColors.neutralSoft
            )
        case .submitted:
            return StatusBadge(
                label: label,
                systemImage: "paperplane.fill",
                foreground: BrandColors.info,
                background: BrandColors.infoSoft
            )
        case .analyzing, .assessing, .payoutPending:
            return StatusBadge(
                label: label,
                systemImage: "sparkles",
                foreground: BrandColors.info,
                background: BrandColors.infoSoft
            )
        case .waitingFinTrustAdmin, .pendingBankConfirmation, .awaitingTermsAcceptance, .payoutUnknown, .decisionPending, .needsMoreInfo:
            return StatusBadge(
                label: label,
                systemImage: status == .pendingBankConfirmation
                    ? "building.columns.fill"
                    : (status == .needsMoreInfo ? "exclamationmark.bubble.fill" : "clock.fill"),
                foreground: BrandColors.warning,
                background: BrandColors.warningSoft
            )
        case .finTrustApproved, .approved, .disbursed:
            return StatusBadge(
                label: label,
                systemImage: status == .disbursed ? "checkmark.seal.fill" : "checkmark.circle.fill",
                foreground: BrandColors.success,
                background: BrandColors.successSoft
            )
        case .finTrustDeclined, .bankDeclined, .termsExpired, .payoutFailed, .rejected:
            return StatusBadge(
                label: label,
                systemImage: "xmark.circle.fill",
                foreground: BrandColors.danger,
                background: BrandColors.dangerSoft
            )
        case .cancelled:
            return StatusBadge(
                label: label,
                systemImage: "slash.circle",
                foreground: BrandColors.neutral,
                background: BrandColors.neutralSoft
            )
        }
    }

    static func disbursement(_ status: DisbursementStatus) -> StatusBadge {
        switch status {
        case .pendingBankConfirmation:
            return StatusBadge(
                label: status.labelVi,
                systemImage: "building.columns.fill",
                foreground: BrandColors.warning,
                background: BrandColors.warningSoft
            )
        case .disbursed:
            return StatusBadge(
                label: status.labelVi,
                systemImage: "checkmark.seal.fill",
                foreground: BrandColors.success,
                background: BrandColors.successSoft
            )
        case .bankDeclined:
            return StatusBadge(
                label: status.labelVi,
                systemImage: "xmark.octagon.fill",
                foreground: BrandColors.danger,
                background: BrandColors.dangerSoft
            )
        }
    }

    static func kyc(_ status: KycStatus) -> StatusBadge {
        switch status {
        case .unverified:
            return StatusBadge(
                label: status.labelVi,
                systemImage: "person.badge.clock",
                foreground: BrandColors.neutral,
                background: BrandColors.neutralSoft
            )
        case .verified:
            return StatusBadge(
                label: status.labelVi,
                systemImage: "checkmark.shield.fill",
                foreground: BrandColors.success,
                background: BrandColors.successSoft
            )
        case .retryRequired:
            return StatusBadge(
                label: status.labelVi,
                systemImage: "exclamationmark.triangle.fill",
                foreground: BrandColors.warning,
                background: BrandColors.warningSoft
            )
        }
    }

    static func bankLink(_ status: BankLinkStatus) -> StatusBadge {
        switch status {
        case .unlinked:
            return StatusBadge(
                label: status.labelVi,
                systemImage: "link.badge.plus",
                foreground: BrandColors.neutral,
                background: BrandColors.neutralSoft
            )
        case .linked:
            return StatusBadge(
                label: status.labelVi,
                systemImage: "link",
                foreground: BrandColors.success,
                background: BrandColors.successSoft
            )
        case .disconnected:
            return StatusBadge(
                label: status.labelVi,
                systemImage: "wifi.exclamationmark",
                foreground: BrandColors.danger,
                background: BrandColors.dangerSoft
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

    static func blockchainProof(_ proof: BlockchainProof) -> StatusBadge {
        switch proof.status {
        case .pending:
            return StatusBadge(
                label: proof.borrowerStatusLabelVi,
                systemImage: "clock.fill",
                foreground: BrandColors.info,
                background: BrandColors.infoSoft
            )
        case .confirmed:
            return StatusBadge(
                label: proof.borrowerStatusLabelVi,
                systemImage: "checkmark.shield.fill",
                foreground: proof.isTestnet && proof.normalizedTxHash == nil ? BrandColors.warning : BrandColors.success,
                background: proof.isTestnet && proof.normalizedTxHash == nil ? BrandColors.warningSoft : BrandColors.successSoft
            )
        case .failed:
            return StatusBadge(
                label: proof.borrowerStatusLabelVi,
                systemImage: "exclamationmark.triangle.fill",
                foreground: BrandColors.warning,
                background: BrandColors.warningSoft
            )
        }
    }
}

import SwiftUI

struct LookupRequestCard: View {
    @Environment(AppState.self) private var appState
    @State private var sending = false
    @State private var errorMessage: String?

    let request: LookupRequest

    var body: some View {
        FTCard(accentColor: request.needsConsent ? BrandColors.green : nil) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                FTSectionHeader(
                    request.needsConsent ? "Yêu cầu cấp quyền tra cứu" : "Tra cứu tài chính",
                    subtitle: request.statusLabel
                )
                if let bank = request.bankName {
                    detail("Ngân hàng nguồn", bank)
                }
                if !request.purpose.isEmpty {
                    detail("Mục đích", request.purpose)
                }
                if !request.scopes.isEmpty {
                    detail("Dữ liệu được yêu cầu", request.scopes.map(LookupRequest.scopeLabel).joined(separator: ", "))
                }
                if let expiresAt = request.expiresAt, request.needsConsent || request.canRevoke {
                    detail("Quyền tra cứu có hiệu lực đến", FinTrustFormatters.dateTime(expiresAt))
                }
                if !request.addedFields.isEmpty {
                    detail("Dữ liệu đã bổ sung", request.addedFields.map(LookupRequest.scopeLabel).joined(separator: ", "))
                }
                if let reason = request.reason, !reason.isEmpty {
                    Text(reason)
                        .font(.footnote)
                        .foregroundStyle(BrandColors.textSecondary)
                }
                ForEach(request.rounds, id: \.round) { evaluation in
                    let score = evaluation.fts.map { "FTS \($0)/100. " } ?? ""
                    detail("Vòng \(evaluation.round)", score + evaluation.outcomeLabel)
                }
                if let errorMessage {
                    Text(errorMessage)
                        .font(.footnote)
                        .foregroundStyle(BrandColors.textSecondary)
                        .accessibilityIdentifier("lookup-consent-error")
                }
                if request.needsConsent {
                    FTPrimaryButton(sending ? "Đang cập nhật…" : "Đồng ý tra cứu", isDisabled: sending) {
                        respond(.grant)
                    }
                    .accessibilityIdentifier("lookup-consent-grant")
                    FTSecondaryButton("Từ chối", isDisabled: sending) { respond(.deny) }
                        .accessibilityIdentifier("lookup-consent-deny")
                } else if request.canRevoke {
                    FTSecondaryButton("Thu hồi quyền tra cứu", isDisabled: sending) { respond(.revoke) }
                        .accessibilityIdentifier("lookup-consent-revoke")
                }
            }
        }
        .accessibilityIdentifier("lookup-request-\(request.id)")
    }

    private func detail(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: BrandSpacing.xxs) {
            Text(label)
                .font(.caption.weight(.semibold))
                .foregroundStyle(BrandColors.textSecondary)
            Text(value)
                .font(.subheadline)
                .foregroundStyle(BrandColors.textPrimary)
        }
        .accessibilityElement(children: .combine)
    }

    private func respond(_ decision: LookupRequest.ConsentDecision) {
        guard !sending else { return }
        sending = true
        errorMessage = nil
        Task {
            let error = await appState.updateLookupConsent(id: request.id, decision: decision)
            errorMessage = error?.message
            sending = false
        }
    }
}

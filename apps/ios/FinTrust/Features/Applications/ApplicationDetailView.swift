import SwiftUI

struct ApplicationDetailView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    let application: BorrowerApplication

    private var liveApplication: BorrowerApplication {
        appState.allApplications.first(where: { $0.id == application.id }) ?? application
    }

    private var estimatedSnapshotPayment: Estimate? {
        LoanEstimator.estimate(
            amountVnd: liveApplication.requestedAmountVnd,
            termMonths: liveApplication.termMonths,
            annualRateBps: liveApplication.termsSnapshot.annualRateBps
        )
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                overviewCard
                lifecycleAndDecisionCard
                if let disbursement = liveApplication.disbursement {
                    disbursementCard(disbursement)
                }
                if appState.isPreview {
                    previewLifecycleSimulatorCard
                }
                termsSnapshotCard
                fhsSummaryCard
            }
            .padding(BrandSpacing.md)
        }
        .background(BrandColors.groupedBackground)
        .navigationTitle("Chi tiết hồ sơ")
        .navigationBarTitleDisplayMode(.inline)
        .task(id: liveApplication.id) {
            if !appState.isPreview {
                await appState.refreshApplicationOutcome(id: liveApplication.id)
                await appState.refreshNotifications()
            }
        }
        .refreshable {
            await appState.refreshApplicationOutcome(id: liveApplication.id)
            await appState.refreshNotifications()
        }
    }

    private var overviewCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(liveApplication.id)
                            .font(.caption.weight(.bold))
                            .monospaced()
                            .foregroundStyle(BrandColors.green)
                        Text(liveApplication.packageName)
                            .font(.title3.weight(.bold))
                            .foregroundStyle(BrandColors.navy)
                        Text(liveApplication.organizationName ?? "Tổ chức demo")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                    StatusBadge.application(liveApplication.status)
                }

                Divider()

                KeyValueRow("Người vay", value: liveApplication.borrowerLabel)
                KeyValueRow("Số tiền đề nghị", value: FinTrustFormatters.vnd(liveApplication.requestedAmountVnd), emphasize: true)
                KeyValueRow("Kỳ hạn đề nghị", value: "\(liveApplication.termMonths) tháng")
                KeyValueRow("Thời điểm gửi", value: FinTrustFormatters.dateTime(liveApplication.submittedAt))
                if let lockedPayout = liveApplication.lockedPayoutAccountLabel {
                    KeyValueRow("Tài khoản nhận đã khóa", value: lockedPayout)
                }
                if let estimatedSnapshotPayment {
                    Divider()
                    KeyValueRow("Ước tính trả/tháng", value: FinTrustFormatters.vnd(estimatedSnapshotPayment.monthlyVnd), emphasize: true)
                }
            }
        }
    }

    private var lifecycleAndDecisionCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack {
                    Text("Trạng thái xét duyệt FinTrust")
                        .font(.headline)
                        .foregroundStyle(BrandColors.navy)
                    Spacer()
                    StatusBadge.application(liveApplication.status)
                }

                switch liveApplication.status {
                case .submitted:
                    Text("Hồ sơ đã được ghi nhận và khóa snapshot điều khoản. Đang chuẩn bị phân tích mô phỏng.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                case .analyzing:
                    Text("Đang chạy phân tích AI mô phỏng từ dữ liệu giao dịch giả lập để gửi báo cáo cho Admin FinTrust và ngân hàng.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                case .waitingFinTrustAdmin:
                    Text("Báo cáo AI \(liveApplication.aiReportVersion ?? "v1.0") đã sẵn sàng. Hồ sơ đang chờ Admin FinTrust xét duyệt thủ công.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                case .finTrustApproved, .approved:
                    Text("Admin FinTrust đã phê duyệt hồ sơ. Chỉ Admin FinTrust mới có quyền duyệt trước bước ngân hàng giải ngân.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                case .finTrustDeclined, .rejected:
                    Text("Admin FinTrust đã từ chối hồ sơ. Hồ sơ từ chối không chuyển sang lệnh giải ngân của ngân hàng.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.danger)
                case .needsMoreInfo:
                    Text("Admin FinTrust yêu cầu bổ sung thông tin trước khi xét duyệt tiếp.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.warning)
                case .assessing, .decisionPending:
                    Text("Hồ sơ đang trong quá trình thẩm định và chờ quyết định.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                case .cancelled:
                    Text("Hồ sơ đã được hủy.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }

                if let decision = liveApplication.adminDecision {
                    Divider()
                    KeyValueRow("Người quyết định", value: decision.actorLabel)
                    KeyValueRow("Thời điểm quyết định", value: FinTrustFormatters.dateTime(decision.decidedAt))
                    Text("Lý do: \(decision.reason)")
                        .font(.subheadline)
                        .foregroundStyle(.primary)
                }
            }
        }
    }

    @ViewBuilder
    private func disbursementCard(_ disbursement: DisbursementOrder) -> some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack {
                    Text("Giải ngân mô phỏng (Ngân hàng)")
                        .font(.headline)
                        .foregroundStyle(BrandColors.navy)
                    Spacer()
                    StatusBadge.disbursement(disbursement.status)
                }

                KeyValueRow("Tài khoản nhận đã khóa", value: disbursement.lockedPayoutAccountLabel)
                KeyValueRow("Cập nhật lúc", value: FinTrustFormatters.dateTime(disbursement.updatedAt))

                switch disbursement.status {
                case .pendingBankConfirmation:
                    Text("Admin FinTrust đã duyệt. Hồ sơ đang chờ ngân hàng xác nhận đồng ý hoặc từ chối giải ngân mô phỏng.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)

                case .bankDeclined:
                    if let reason = disbursement.reason {
                        Label("Lý do ngân hàng từ chối: \(reason)", systemImage: "xmark.octagon.fill")
                            .font(.subheadline)
                            .foregroundStyle(BrandColors.danger)
                    }
                    Text("Quyết định duyệt của Admin FinTrust vẫn được giữ trong lịch sử. Ngân hàng từ chối giải ngân nên không tạo biên nhận, không phát sinh bút toán và không thay đổi số dư demo.")
                        .font(.caption)
                        .foregroundStyle(.secondary)

                case .disbursed:
                    if let receipt = disbursement.receipt {
                        Divider()
                        Text("Biên nhận giải ngân mô phỏng")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(BrandColors.green)
                        KeyValueRow("Mã biên nhận", value: receipt.id, emphasize: true)
                        KeyValueRow("Mã bút toán", value: receipt.ledgerEntryId, emphasize: true)
                        KeyValueRow("Số tiền đã giải ngân", value: FinTrustFormatters.vnd(receipt.amountVnd), emphasize: true)
                        KeyValueRow("Thời điểm giải ngân", value: FinTrustFormatters.dateTime(receipt.disbursedAt))

                        if let linkedAcc = appState.bankLinkState.accounts.first(where: { $0.id == receipt.payoutAccountId }),
                           linkedAcc.hasKnownBalance {
                            Divider()
                            KeyValueRow("Số dư demo mới (\(linkedAcc.maskedAccountNumber))", value: FinTrustFormatters.vnd(linkedAcc.demoBalanceVnd), emphasize: true)
                        }
                    }
                }
            }
        }
    }

    private var previewLifecycleSimulatorCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                Text("Mô phỏng trạng thái vòng đời (Preview)")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.navy)
                Text("Chuyển nhanh trạng thái trong chế độ Preview để kiểm giao diện xét duyệt Admin FinTrust & Ngân hàng giải ngân.")
                    .font(.caption)
                    .foregroundStyle(.secondary)

                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: BrandSpacing.xs) {
                    ForEach(DemoLifecycleOutcome.allCases) { outcome in
                        Button(outcome.labelVi) {
                            appState.simulateApplicationLifecycle(id: liveApplication.id, outcome: outcome)
                        }
                        .buttonStyle(.bordered)
                        .font(.caption.weight(.medium))
                    }
                }
            }
        }
    }

    private var termsSnapshotCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack {
                    Text("Snapshot điều khoản khi nộp")
                        .font(.headline)
                        .foregroundStyle(BrandColors.navy)
                    Spacer()
                    Text("Bất biến")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(BrandColors.info)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(Capsule().fill(BrandColors.infoSoft))
                }

                Text("Điều khoản được sao chép tại thời điểm nộp hồ sơ và không thay đổi nếu tổ chức chỉnh sửa gói sau đó.")
                    .font(.caption)
                    .foregroundStyle(.secondary)

                Divider()

                KeyValueRow("Lãi suất năm", value: FinTrustFormatters.annualRatePercent(fromBps: liveApplication.termsSnapshot.annualRateBps), emphasize: true)
                KeyValueRow("Hạn mức gói", value: "\(FinTrustFormatters.compactMillionVnd(liveApplication.termsSnapshot.minAmountVnd)) – \(FinTrustFormatters.compactMillionVnd(liveApplication.termsSnapshot.maxAmountVnd))")
                KeyValueRow("Kỳ hạn gói", value: "\(liveApplication.termsSnapshot.minTermMonths) – \(liveApplication.termsSnapshot.maxTermMonths) tháng")
                KeyValueRow("Phương thức trả", value: liveApplication.termsSnapshot.repaymentMethod.labelVi)
                KeyValueRow(
                    "FHS tối thiểu",
                    value: liveApplication.termsSnapshot.minFhs.map { "\($0) điểm" } ?? "Không yêu cầu"
                )

                if !liveApplication.termsSnapshot.conditions.isEmpty {
                    Divider()
                    Text("Điều kiện tại thời điểm nộp")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(BrandColors.navy)
                    ForEach(liveApplication.termsSnapshot.conditions, id: \.self) { condition in
                        HStack(alignment: .top, spacing: BrandSpacing.xs) {
                            Image(systemName: "circle.fill")
                                .font(.system(size: 5))
                                .padding(.top, 6)
                                .foregroundStyle(BrandColors.green)
                                .accessibilityHidden(true)
                            Text(condition)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            }
        }
    }

    private var fhsSummaryCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                Label("Sức khỏe tài chính FHS (Giả lập)", systemImage: "heart.text.square")
                    .font(.headline)
                    .foregroundStyle(BrandColors.navy)

                if let assessment = appState.assessment {
                    if let fhs = assessment.fhs {
                        let scaleText = fhs > 100 ? "1.000" : "100"
                        KeyValueRow("Điểm tổng FHS tài khoản", value: "\(fhs) / \(scaleText)", emphasize: true)
                    } else {
                        KeyValueRow("Điểm tổng FHS tài khoản", value: "Chưa có dữ liệu")
                    }
                    Text(assessment.mockInsight)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                } else {
                    Text("Xem điểm tổng FHS giả lập của tài khoản Borrower tại tab Sức khỏe.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }

                FinTrustSecondaryButton("Mở màn hình Sức khỏe tài chính", systemImage: "heart.text.square") {
                    appState.selectedTab = .fhs
                    dismiss()
                }
            }
        }
    }
}

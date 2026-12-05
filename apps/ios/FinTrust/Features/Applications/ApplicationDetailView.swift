import SwiftUI

struct ApplicationDetailView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    let application: BorrowerApplication
    @State private var terms: V2LoanTermsDTO?
    @State private var termsError: String?
    @State private var accepting = false
    @State private var confirmTerms = false
    @State private var loadingTerms = false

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
                if !appState.isPreview && liveApplication.status == .awaitingTermsAcceptance {
                    offeredTermsCard
                }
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
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task {
                        _ = await appState.refreshApplicationDetail(id: liveApplication.id)
                    }
                } label: {
                    Label("Làm mới", systemImage: "arrow.clockwise")
                }
                .accessibilityIdentifier("refresh-application-detail")
            }
        }
        .task(id: liveApplication.id) {
            if !appState.isPreview {
                _ = await appState.refreshApplicationDetail(id: liveApplication.id)
            }
        }
        .refreshable {
            _ = await appState.refreshApplicationDetail(id: liveApplication.id)
        }
    }

    private var offeredTermsCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                Text("Điều khoản vay mô phỏng").font(.headline)
                if let terms {
                    KeyValueRow("Phiên bản", value: "v\(terms.version)")
                    KeyValueRow("Số tiền", value: FinTrustFormatters.vnd(terms.amountVnd))
                    KeyValueRow("Kỳ hạn", value: "\(terms.termMonths) tháng")
                    KeyValueRow("Lãi suất năm", value: FinTrustFormatters.annualRatePercent(terms.annualInterestPct))
                    KeyValueRow("Tài khoản nhận", value: terms.accountMask)
                    KeyValueRow("Hiệu lực đến", value: FinTrustFormatters.dateTime(terms.expiresAt))
                    FinTrustPrimaryButton("Chấp nhận điều khoản", systemImage: "checkmark.seal",
                                          isLoading: accepting, isDisabled: accepting) {
                        confirmTerms = true
                    }
                    .confirmationDialog("Chấp nhận điều khoản vay mô phỏng?", isPresented: $confirmTerms, titleVisibility: .visible) {
                        Button("Xác nhận") {
                            Task {
                                accepting = true
                                termsError = nil
                                defer { accepting = false }
                                if case .failure(let error) = await appState.acceptLoanTerms(id: application.id, versionId: terms.id) {
                                    termsError = error.message
                                    _ = await appState.refreshApplicationDetail(id: application.id)
                                }
                            }
                        }
                    }
                } else if loadingTerms {
                    ProgressView("Đang tải điều khoản")
                } else {
                    Button("Tải điều khoản") { Task { await loadTerms() } }
                }
                if let termsError { Text(termsError).foregroundStyle(.red) }
            }
        }
        .task { await loadTerms() }
    }

    private func loadTerms() async {
        loadingTerms = true
        termsError = nil
        defer { loadingTerms = false }
        switch await appState.fetchLoanTerms(id: application.id) {
        case .success(let value): terms = value
        case .failure(let error): termsError = error.message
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
                if let versionId = liveApplication.packageVersionId {
                    KeyValueRow("Phiên bản gói", value: versionId)
                }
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
                case .draft:
                    Text("Hồ sơ đang ở trạng thái bản nháp.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                case .submitted:
                    Text("Hồ sơ đã nộp thành công và khóa phiên bản gói vay. Hệ thống đang chuẩn bị phân tích.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                case .analyzing:
                    Text("Hồ sơ đang được phân tích từ dữ liệu mô phỏng để chuyển tới đội ngũ xét duyệt.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                case .waitingFinTrustAdmin:
                    Text("Hồ sơ đang chờ FinTrust xét duyệt thủ công. Kéo xuống để làm mới trạng thái.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                case .pendingBankConfirmation:
                    Text("FinTrust đã phê duyệt hồ sơ. Hồ sơ đang chờ ngân hàng xác nhận giải ngân.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                case .finTrustApproved, .approved:
                    Text("Admin FinTrust đã phê duyệt hồ sơ và chuyển bước xác nhận ngân hàng.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                case .finTrustDeclined, .rejected:
                    Text("FinTrust đã từ chối hồ sơ. Hồ sơ từ chối không chuyển sang bước giải ngân.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.danger)
                case .bankDeclined:
                    Text("Ngân hàng đã từ chối giải ngân mô phỏng cho hồ sơ này.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.danger)
                case .awaitingTermsAcceptance:
                    Text("Ngân hàng đã đồng ý. Đang chờ người vay xác nhận điều khoản khoản vay.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                case .termsExpired:
                    Text("Điều khoản đề nghị cho hồ sơ này đã hết hiệu lực.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.danger)
                case .payoutPending:
                    Text("Đang xử lý lệnh giải ngân mô phỏng vào tài khoản đã liên kết.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                case .payoutUnknown:
                    Text("Lệnh giải ngân mô phỏng đang chờ đối soát kết quả.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.warning)
                case .payoutFailed:
                    Text("Lệnh giải ngân mô phỏng chưa thành công.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.danger)
                case .disbursed:
                    Text("Khoản vay mô phỏng đã được giải ngân thành công.")
                        .font(.subheadline)
                        .foregroundStyle(BrandColors.success)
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

                if let publicReason = liveApplication.publicReason, !publicReason.isEmpty {
                    Divider()
                    Text("Thông báo từ FinTrust: \(publicReason)")
                        .font(.subheadline)
                        .foregroundStyle(.primary)
                        .accessibilityIdentifier("application-public-reason")
                } else if let decision = liveApplication.adminDecision {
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

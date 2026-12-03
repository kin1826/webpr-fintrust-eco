import SwiftUI

struct ApplicationDetailView: View {
    let application: BorrowerApplication

    private var estimatedSnapshotPayment: Estimate? {
        LoanEstimator.estimate(
            amountVnd: application.requestedAmountVnd,
            termMonths: application.termMonths,
            annualRateBps: application.termsSnapshot.annualRateBps
        )
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                overviewCard
                termsSnapshotCard
                fhsPlaceholderCard
            }
            .padding(BrandSpacing.md)
        }
        .background(BrandColors.groupedBackground)
        .navigationTitle("Chi tiết hồ sơ")
        .navigationBarTitleDisplayMode(.inline)
    }

    private var overviewCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(application.id)
                            .font(.caption.weight(.bold))
                            .monospaced()
                            .foregroundStyle(BrandColors.green)
                        Text(application.packageName)
                            .font(.title3.weight(.bold))
                            .foregroundStyle(BrandColors.navy)
                        Text(application.organizationName ?? "Tổ chức demo")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                    StatusBadge.application(application.status)
                }

                Divider()

                KeyValueRow("Người vay", value: application.borrowerLabel)
                KeyValueRow("Số tiền đề nghị", value: FinTrustFormatters.vnd(application.requestedAmountVnd), emphasize: true)
                KeyValueRow("Kỳ hạn đề nghị", value: "\(application.termMonths) tháng")
                KeyValueRow("Thời điểm gửi", value: FinTrustFormatters.dateTime(application.submittedAt))
                if let estimatedSnapshotPayment {
                    Divider()
                    KeyValueRow("Ước tính trả/tháng", value: FinTrustFormatters.vnd(estimatedSnapshotPayment.monthlyVnd), emphasize: true)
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

                KeyValueRow("Lãi suất năm", value: FinTrustFormatters.annualRatePercent(fromBps: application.termsSnapshot.annualRateBps), emphasize: true)
                KeyValueRow("Hạn mức gói", value: "\(FinTrustFormatters.compactMillionVnd(application.termsSnapshot.minAmountVnd)) – \(FinTrustFormatters.compactMillionVnd(application.termsSnapshot.maxAmountVnd))")
                KeyValueRow("Kỳ hạn gói", value: "\(application.termsSnapshot.minTermMonths) – \(application.termsSnapshot.maxTermMonths) tháng")
                KeyValueRow("Phương thức trả", value: application.termsSnapshot.repaymentMethod.labelVi)
                KeyValueRow(
                    "FHS tối thiểu",
                    value: application.termsSnapshot.minFhs.map { "\($0) điểm" } ?? "Không yêu cầu"
                )

                if !application.termsSnapshot.conditions.isEmpty {
                    Divider()
                    Text("Điều kiện tại thời điểm nộp")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(BrandColors.navy)
                    ForEach(application.termsSnapshot.conditions, id: \.self) { condition in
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

    private var fhsPlaceholderCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                Label("Đánh giá FHS giả lập (Chờ mục 7)", systemImage: "heart.text.square")
                    .font(.headline)
                    .foregroundStyle(BrandColors.navy)
                Text("Màn hình và dữ liệu FHS của Borrower sẽ được nối trực tiếp sau khi nhận checkpoint API P0 và API FHS từ Codex.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
        }
    }
}


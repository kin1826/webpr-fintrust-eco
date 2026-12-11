import SwiftUI

struct PackageCompareView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    let packageIds: [String]

    @State private var comparison: PackageComparisonResponseDTO? = nil
    @State private var isLoading = false
    @State private var error: FinTrustAppError? = nil
    @State private var reloadToken = 0

    private var requestKey: String {
        "\(packageIds.joined(separator: "|"))#\(reloadToken)"
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: BrandSpacing.md) {
                    if isLoading {
                        FTCard {
                            HStack(spacing: BrandSpacing.sm) {
                                ProgressView()
                                    .tint(BrandColors.green)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Đang so sánh \(packageIds.count) gói vay...")
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(BrandColors.textPrimary)
                                    Text("Hệ thống đang tổng hợp lãi suất, hạn mức và diễn giải.")
                                        .font(.caption)
                                        .foregroundStyle(BrandColors.textSecondary)
                                }
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.vertical, BrandSpacing.sm)
                        }
                        .accessibilityIdentifier("package-compare-loading")
                    } else if let error {
                        FTErrorCard(
                            title: "Chưa thể so sánh gói vay",
                            message: FTDisplaySanitizer.clean(error.message),
                            retryTitle: "Thử lại"
                        ) {
                            reloadToken += 1
                        }
                        .accessibilityIdentifier("package-compare-error")
                    } else if let comparison {
                        explanationCard(comparison)
                        comparisonTableCard(comparison.packages)
                    }
                }
                .frame(maxWidth: 640)
                .padding(BrandSpacing.md)
                .frame(maxWidth: .infinity)
            }
            .background(BrandColors.canvas)
            .navigationTitle("So sánh gói vay")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Đóng") {
                        dismiss()
                    }
                }
            }
            .task(id: requestKey) {
                // Discard stale result whenever packageIds or reloadToken changes.
                comparison = nil
                error = nil
                isLoading = true
                let expectedIds = packageIds
                let result = await appState.comparePublicPackages(packageIds: expectedIds)
                guard expectedIds == packageIds else { return }
                isLoading = false
                switch result {
                case .success(let value):
                    comparison = value
                case .failure(let err):
                    error = err
                }
            }
        }
    }

    private func explanationCard(_ data: PackageComparisonResponseDTO) -> some View {
        FTCard(accentColor: BrandColors.green) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .center, spacing: BrandSpacing.xs) {
                    Text("Nhận xét so sánh")
                        .font(.headline)
                        .foregroundStyle(BrandColors.textPrimary)
                    Spacer()
                    StatusBadge(
                        label: data.source.labelVi,
                        systemImage: data.source == .aiProvider ? "sparkles" : "checklist",
                        foreground: BrandColors.greenDeep,
                        background: BrandColors.successSoft
                    )
                    .accessibilityIdentifier("package-compare-source-badge")
                }

                Text(data.explanation)
                    .font(.subheadline)
                    .foregroundStyle(BrandColors.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("package-compare-explanation")
            }
        }
    }

    private func comparisonTableCard(_ items: [PackageComparisonItemDTO]) -> some View {
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                FTSectionHeader(
                    "Bảng đối chiếu \(items.count) gói vay",
                    subtitle: "Hiển thị theo đúng thứ tự các gói bạn đã chọn."
                )

                ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                    if index > 0 {
                        Divider()
                    }
                    VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                        Text("\(index + 1). \(FTDisplaySanitizer.cleanPackageName(item.name))")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(BrandColors.textPrimary)
                            .fixedSize(horizontal: false, vertical: true)

                        FTKeyValueRow(
                            "Lãi suất năm",
                            value: FinTrustFormatters.annualRatePercent(item.annualInterestPct),
                            emphasize: true,
                            valueColor: BrandColors.greenDeep
                        )
                        FTKeyValueRow(
                            "Hạn mức vay",
                            value: "\(FinTrustFormatters.compactMillionVnd(item.minAmountVnd)) – \(FinTrustFormatters.compactMillionVnd(item.maxAmountVnd))"
                        )
                        FTKeyValueRow(
                            "Kỳ hạn vay",
                            value: "\(item.minTermMonths) – \(item.maxTermMonths) tháng"
                        )
                    }
                    .padding(.vertical, BrandSpacing.xxs)
                    .accessibilityIdentifier("package-compare-item-\(item.id)")
                }
            }
        }
    }
}

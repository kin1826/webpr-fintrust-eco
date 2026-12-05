import SwiftUI

struct PackageDetailView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    let package: PublicPackage

    @State private var previewAmount: Double
    @State private var previewTerm: Int
    @State private var showApplicationForm: Bool = false
    @State private var showAccountRequiredAlert: Bool = false
    @State private var showPrerequisiteSheet: Bool = false

    init(package: PublicPackage) {
        self.package = package
        let defaultAmount = min(
            max(package.terms.minAmountVnd, 20_000_000),
            package.terms.maxAmountVnd
        )
        let defaultTerm = min(
            max(package.terms.minTermMonths, 12),
            package.terms.maxTermMonths
        )
        _previewAmount = State(initialValue: Double(defaultAmount))
        _previewTerm = State(initialValue: defaultTerm)
    }

    private var estimate: Estimate? {
        LoanEstimator.estimate(
            amountVnd: Int(previewAmount),
            termMonths: previewTerm,
            annualRateBps: package.terms.annualRateBps
        )
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                headerCard
                termsCard
                estimatorCard
                conditionsCard
            }
            .padding(BrandSpacing.md)
            .padding(.bottom, 96)
        }
        .background(BrandColors.groupedBackground)
        .navigationTitle("Chi tiết gói vay")
        .navigationBarTitleDisplayMode(.inline)
        .safeAreaInset(edge: .bottom) {
            floatingActionBar
        }
        .sheet(isPresented: $showApplicationForm) {
            NavigationStack {
                ApplicationFormView(
                    package: package,
                    initialAmountVnd: Int(previewAmount),
                    initialTermMonths: previewTerm
                )
            }
        }
        .alert("Cần đăng nhập tài khoản Borrower", isPresented: $showAccountRequiredAlert) {
            Button("Đi tới đăng nhập") {
                appState.selectedTab = .account
            }
            Button("Để sau", role: .cancel) {}
        } message: {
            Text("Vui lòng đăng nhập bằng Gmail và mật khẩu FinTrust ở tab Tài khoản trước khi gửi hồ sơ vay.")
        }
        .sheet(isPresented: $showPrerequisiteSheet) {
            NavigationStack {
                SubmissionPrerequisiteSheet(
                    onDoneDismiss: { showPrerequisiteSheet = false }
                )
            }
        }
    }

    private var headerCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("\(package.organization.name) • \(package.organization.kind.labelVi)")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(BrandColors.green)
                        Text(package.name)
                            .font(.title3.weight(.bold))
                            .foregroundStyle(BrandColors.navy)
                    }
                    Spacer()
                    StatusBadge.availability(isOpen: true)
                }

                Text(package.description)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)

                Text(package.organization.summary)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .padding(.top, 2)
            }
        }
    }

    private var termsCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                Text("Thông số gói vay")
                    .font(.headline)
                    .foregroundStyle(BrandColors.navy)

                KeyValueRow("Hạn mức vay", value: "\(FinTrustFormatters.vnd(package.terms.minAmountVnd)) – \(FinTrustFormatters.vnd(package.terms.maxAmountVnd))", emphasize: true)
                Divider()
                KeyValueRow("Lãi suất danh nghĩa", value: FinTrustFormatters.annualRatePercent(fromBps: package.terms.annualRateBps), emphasize: true)
                Divider()
                KeyValueRow("Kỳ hạn cho phép", value: "\(package.terms.minTermMonths) – \(package.terms.maxTermMonths) tháng")
                Divider()
                KeyValueRow("Phương thức trả", value: package.terms.repaymentMethod.labelVi)
                Divider()
                KeyValueRow(
                    "Điểm FHS tối thiểu",
                    value: package.terms.minFhs.map { "\($0) điểm (giả lập)" } ?? "Không yêu cầu"
                )
                Divider()
                KeyValueRow("Ngày công bố", value: FinTrustFormatters.date(package.publishedAt))
                Divider()
                KeyValueRow("Ngày hết hạn", value: FinTrustFormatters.date(package.expiresAt))
            }
        }
    }

    private var estimatorCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack {
                    Text("Ước tính khoản trả minh họa")
                        .font(.headline)
                        .foregroundStyle(BrandColors.navy)
                    Spacer()
                    Text("Dữ liệu giả lập")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(BrandColors.info)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(Capsule().fill(BrandColors.infoSoft))
                }

                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text("Số tiền dự kiến")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                        Spacer()
                        Text(FinTrustFormatters.vnd(Int(previewAmount)))
                            .font(.subheadline.weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(BrandColors.navy)
                    }

                    Slider(
                        value: $previewAmount,
                        in: Double(package.terms.minAmountVnd)...Double(package.terms.maxAmountVnd),
                        step: 1_000_000
                    )
                    .tint(BrandColors.green)
                    .accessibilityLabel("Số tiền dự kiến")
                    .accessibilityValue(FinTrustFormatters.vnd(Int(previewAmount)))
                }

                Stepper(value: $previewTerm, in: package.terms.minTermMonths...package.terms.maxTermMonths) {
                    HStack {
                        Text("Kỳ hạn")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                        Spacer()
                        Text("\(previewTerm) tháng")
                            .font(.subheadline.weight(.bold))
                            .monospacedDigit()
                    }
                }

                if let estimate {
                    Divider()
                    KeyValueRow("Trả hàng tháng (ước tính)", value: FinTrustFormatters.vnd(estimate.monthlyVnd), emphasize: true)
                    KeyValueRow("Tổng tiền lãi (ước tính)", value: FinTrustFormatters.vnd(estimate.totalInterestVnd))
                    KeyValueRow("Tổng phải trả (ước tính)", value: FinTrustFormatters.vnd(estimate.totalPaidVnd))
                }

                Text("Lưu ý: Công cụ tính trả góp đều theo dư nợ giảm dần chỉ phục vụ minh họa, không cấu thành cam kết hạn mức hay quyết định cấp vốn.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
    }

    private var conditionsCard: some View {
        FinTrustCard {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                Text("Điều kiện tham khảo")
                    .font(.headline)
                    .foregroundStyle(BrandColors.navy)

                ForEach(package.terms.conditions, id: \.self) { condition in
                    HStack(alignment: .top, spacing: BrandSpacing.xs) {
                        Image(systemName: "checkmark.circle.fill")
                            .font(.subheadline)
                            .foregroundStyle(BrandColors.green)
                            .padding(.top, 2)
                            .accessibilityHidden(true)
                        Text(condition)
                            .font(.subheadline)
                            .foregroundStyle(.primary)
                    }
                }
            }
        }
    }

    private var floatingActionBar: some View {
        FinTrustFloatingBar {
            Group {
                if dynamicTypeSize.isAccessibilitySize {
                    VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                        KeyValueRow(
                            "Ước tính/tháng",
                            value: estimate.map { FinTrustFormatters.vnd($0.monthlyVnd) } ?? "—",
                            emphasize: true
                        )
                        FinTrustPrimaryButton("Đăng ký gói vay mẫu", systemImage: "square.and.pencil") {
                            if appState.currentSession == nil {
                                showAccountRequiredAlert = true
                            } else if !appState.isEligibleToSubmit {
                                showPrerequisiteSheet = true
                            } else {
                                showApplicationForm = true
                            }
                        }
                    }
                } else {
                    HStack(spacing: BrandSpacing.sm) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Ước tính/tháng")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                            Text(estimate.map { FinTrustFormatters.vnd($0.monthlyVnd) } ?? "—")
                                .font(.headline)
                                .monospacedDigit()
                                .foregroundStyle(BrandColors.navy)
                                .lineLimit(1)
                                .minimumScaleFactor(0.85)
                        }

                        FinTrustPrimaryButton("Đăng ký gói vay mẫu", systemImage: "square.and.pencil") {
                            if appState.currentSession == nil {
                                showAccountRequiredAlert = true
                            } else if !appState.isEligibleToSubmit {
                                showPrerequisiteSheet = true
                            } else {
                                showApplicationForm = true
                            }
                        }
                    }
                }
            }
        }
        .padding(.horizontal, BrandSpacing.md)
        .padding(.bottom, BrandSpacing.xs)
    }
}

private struct SubmissionPrerequisiteSheet: View {
    @Environment(AppState.self) private var appState
    let onDoneDismiss: () -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                FinTrustCard {
                    VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                        Label("Cần hoàn tất điều kiện trước khi nộp", systemImage: "lock.shield")
                            .font(.headline)
                            .foregroundStyle(BrandColors.navy)
                        Text("Bạn có thể xem mọi gói vay và ước tính khoản trả trước. Để nộp hồ sơ, tài khoản cần xác minh căn cước giả lập và liên kết một tài khoản ngân hàng demo.")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)

                        ForEach(appState.submissionBlockReasons, id: \.self) { reason in
                            HStack(alignment: .top, spacing: BrandSpacing.xs) {
                                Image(systemName: "exclamationmark.circle.fill")
                                    .foregroundStyle(BrandColors.warning)
                                    .font(.caption)
                                    .padding(.top, 3)
                                    .accessibilityHidden(true)
                                Text(reason)
                                    .font(.subheadline)
                            }
                        }
                    }
                }

                if appState.kycRecord.status != .verified {
                    NavigationLink {
                        KycVerificationView()
                    } label: {
                        FinTrustCard {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Xác minh căn cước giả lập")
                                        .font(.headline)
                                        .foregroundStyle(BrandColors.navy)
                                    Text("Dùng thẻ mẫu ID-DEMO-001")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                StatusBadge.kyc(appState.kycRecord.status)
                                Image(systemName: "chevron.right")
                                    .foregroundStyle(.tertiary)
                                    .accessibilityHidden(true)
                            }
                        }
                    }
                    .buttonStyle(.plain)
                }

                if appState.bankLinkState.status != .linked || appState.bankLinkState.primaryAccount == nil {
                    NavigationLink {
                        BankLinkView()
                    } label: {
                        FinTrustCard {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Liên kết ngân hàng demo")
                                        .font(.headline)
                                        .foregroundStyle(BrandColors.navy)
                                    Text("Đồng ý chia sẻ dữ liệu và chọn tài khoản thu nhập chính")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                StatusBadge.bankLink(appState.bankLinkState.status)
                                Image(systemName: "chevron.right")
                                    .foregroundStyle(.tertiary)
                                    .accessibilityHidden(true)
                            }
                        }
                    }
                    .buttonStyle(.plain)
                }

                if appState.isEligibleToSubmit {
                    FinTrustPrimaryButton("Đã đủ điều kiện — Tiếp tục", systemImage: "checkmark.circle.fill") {
                        onDoneDismiss()
                    }
                }
            }
            .padding(BrandSpacing.md)
        }
        .background(BrandColors.groupedBackground)
        .navigationTitle("Điều kiện nộp hồ sơ")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Đóng") { onDoneDismiss() }
            }
        }
    }
}


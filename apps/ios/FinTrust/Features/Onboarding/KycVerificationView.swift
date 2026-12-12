import SwiftUI
import UIKit

struct KycVerificationView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    private enum FlowStep: Equatable {
        case intro
        case reviewFront
        case reviewBack
        case reviewInfo
        case completed
    }

    @State private var showingDemoFaceCapture = false
    @State private var step: FlowStep = .intro
    @State private var activeCameraSide: IdentityCardSide? = nil
    @State private var retakeReturningToReviewInfo: Bool = false

    @State private var tempStore = IdentityTempCaptureStore()
    @State private var frontImage: UIImage? = nil
    @State private var backImage: UIImage? = nil

    @State private var activeSession: IdentityVerificationSession? = nil
    @State private var isBusy: Bool = false
    @State private var errorMessage: String? = nil
    @State private var requiresRestartSession: Bool = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                if let errorMessage {
                    errorCard(errorMessage)
                }

                if !requiresRestartSession {
                    switch step {
                    case .intro:
                        introStepView
                    case .reviewFront:
                        reviewSideStepView(side: .front)
                    case .reviewBack:
                        reviewSideStepView(side: .back)
                    case .reviewInfo:
                        reviewInfoStepView
                    case .completed:
                        completedStepView
                    }
                }
            }
            .frame(maxWidth: 640)
            .padding(BrandSpacing.md)
            .frame(maxWidth: .infinity)
        }
        .background(BrandColors.canvas)
        .navigationTitle("Xác minh căn cước")
        .navigationBarTitleDisplayMode(.inline)
        .demoFaceCapture(isPresented: $showingDemoFaceCapture) {
            Task { await confirmVerification() }
        }
        .fullScreenCover(item: Binding(
            get: { activeCameraSide.map { CameraSheetItem(side: $0) } },
            set: { item in activeCameraSide = item?.side }
        )) { item in
            IdentityCameraCaptureView(
                side: item.side,
                stepIndex: item.side == .front ? 1 : 2,
                totalSteps: 3,
                fullNameForDemo: appState.profile.fullName,
                dateOfBirthDisplayForDemo: FinTrustFormatters.dateOnlyDisplay(appState.profile.dateOfBirth),
                onCaptured: { capturedImage in
                    handleCapturedImage(capturedImage, side: item.side)
                },
                onCancel: {
                    activeCameraSide = nil
                    if !retakeReturningToReviewInfo && frontImage == nil && backImage == nil {
                        Task { await cancelFlow() }
                    }
                    retakeReturningToReviewInfo = false
                }
            )
        }
        .task {
            if !appState.isPreview {
                await appState.refreshProfile()
                await appState.refreshOnboarding()
                await appState.refreshIdentityStatus()
            }
        }
        .onDisappear {
            // Ensure temporary images are always wiped if the user navigates away
            if activeCameraSide == nil && !showingDemoFaceCapture {
                tempStore.cleanupAll()
            }
        }
    }

    private struct CameraSheetItem: Identifiable {
        let side: IdentityCardSide
        var id: String { side.rawValue }
    }

    // MARK: - Error Banner

    private func errorCard(_ message: String) -> some View {
        FTCard(accentColor: BrandColors.danger, borderColor: BrandColors.dangerBorder) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                Label("Không thể tiếp tục", systemImage: "exclamationmark.triangle.fill")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.danger)

                Text(message)
                    .font(.subheadline)
                    .foregroundStyle(BrandColors.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("kyc-error-message")

                HStack(spacing: BrandSpacing.sm) {
                    if requiresRestartSession {
                        FTPrimaryButton("Bắt đầu phiên mới", systemImage: "arrow.clockwise", isLoading: isBusy, isDisabled: isBusy) {
                            Task {
                                guard !isBusy else { return }
                                isBusy = true
                                await appState.refreshProfile()
                                isBusy = false
                                await beginVerificationFlow()
                            }
                        }
                        .accessibilityIdentifier("kyc-restart-session-button")
                    } else {
                        FTSecondaryButton("Đóng thông báo") {
                            errorMessage = nil
                        }
                    }
                }
            }
        }
    }

    // MARK: - Step 0: Intro & Current Status

    @ViewBuilder
    private var introStepView: some View {
        currentStatusCard

        if !appState.profile.isIdentityProfileReady {
            missingProfilePromptCard
        }

        guideCard

        if appState.kycRecord.status == .verified {
            nextStepCard
        }
    }

    private var currentStatusCard: some View {
        let accent: Color = switch appState.kycRecord.status {
        case .verified: BrandColors.success
        case .retryRequired: BrandColors.warning
        case .unverified: BrandColors.borderStrong
        }

        return FTCard(accentColor: accent) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                HStack(alignment: .center, spacing: BrandSpacing.xs) {
                    FTSectionHeader("Trạng thái xác minh")
                    Spacer()
                    if appState.kycRecord.status == .verified {
                        StatusBadge(
                            label: "Đã xác minh mô phỏng",
                            systemImage: "checkmark.shield.fill",
                            foreground: BrandColors.success,
                            background: BrandColors.successSoft
                        )
                        .accessibilityIdentifier("kyc-status-badge")
                    } else {
                        StatusBadge.kyc(appState.kycRecord.status)
                            .accessibilityIdentifier("kyc-status-badge")
                    }
                }

                Divider()

                if appState.kycRecord.status == .verified {
                    FTKeyValueRow("Chế độ", value: "Xác minh mô phỏng")
                    if let verifiedName = appState.kycRecord.verifiedFullName ?? (appState.profile.fullName.isEmpty ? nil : appState.profile.fullName) {
                        FTKeyValueRow("Họ và tên", value: FTDisplaySanitizer.cleanPersonName(verifiedName))
                    }
                    if let verifiedDob = appState.kycRecord.verifiedDateOfBirth ?? appState.profile.dateOfBirth {
                        FTKeyValueRow("Ngày sinh", value: FinTrustFormatters.dateOnlyDisplay(verifiedDob))
                    }
                    FTKeyValueRow(
                        "Số căn cước mẫu",
                        value: appState.kycRecord.referenceCode ?? "—",
                        emphasize: true,
                        valueColor: BrandColors.greenDeep
                    )
                    .accessibilityIdentifier("kyc-verified-sample-id")
                    FTKeyValueRow("Thời điểm xác minh", value: FinTrustFormatters.dateTime(appState.kycRecord.verifiedAt))
                } else {
                    FTKeyValueRow("Họ và tên hồ sơ", value: appState.profile.fullName.isEmpty ? "Chưa cập nhật" : appState.profile.fullName)
                    FTKeyValueRow("Ngày sinh", value: FinTrustFormatters.dateOnlyDisplay(appState.profile.dateOfBirth))
                    if let note = appState.kycRecord.note, !note.isEmpty {
                        Text(note)
                            .font(.caption)
                            .foregroundStyle(appState.kycRecord.status == .retryRequired ? BrandColors.warning : BrandColors.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
    }

    private var missingProfilePromptCard: some View {
        FTCard(accentColor: BrandColors.warning, borderColor: BrandColors.warningBorder) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                Label("Cần hoàn thiện thông tin cá nhân", systemImage: "person.text.rectangle.fill")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.warning)

                Text("Vui lòng nhập đầy đủ họ tên và ngày sinh trong mục Thông tin cá nhân trước khi bắt đầu xác minh căn cước.")
                    .font(.subheadline)
                    .foregroundStyle(BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)

                NavigationLink {
                    PersonalProfileView()
                } label: {
                    HStack {
                        Label("Cập nhật thông tin cá nhân", systemImage: "pencil.circle.fill")
                            .font(.subheadline.weight(.semibold))
                        Spacer()
                        Image(systemName: "chevron.right")
                            .font(.caption.weight(.semibold))
                    }
                    .foregroundStyle(BrandColors.greenDeep)
                    .padding(.horizontal, BrandSpacing.sm)
                    .frame(minHeight: 44)
                    .background(
                        RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                            .fill(BrandColors.successSoft)
                    )
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("kyc-go-profile-link")
            }
        }
    }

    private var guideCard: some View {
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                HStack {
                    FTSectionHeader(
                        "Hướng dẫn xác minh căn cước",
                        subtitle: "Quy trình 3 bước sử dụng thẻ căn cước mẫu (Xác minh mô phỏng)."
                    )
                    Spacer()
                }

                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    guideRow(
                        number: "1",
                        title: "Chụp mặt trước thẻ mẫu",
                        detail: "Đặt thẳng thẻ căn cước mẫu vào khung, rõ nét và đủ ánh sáng."
                    )
                    Divider()
                    guideRow(
                        number: "2",
                        title: "Chụp mặt sau thẻ mẫu",
                        detail: "Bắt buộc hoàn tất đủ cả hai mặt trước khi xem bản kiểm tra."
                    )
                    Divider()
                    guideRow(
                        number: "3",
                        title: "Kiểm tra & xác nhận",
                        detail: "Đối chiếu họ tên, ngày sinh và số căn cước mẫu 12 chữ số đầu 04 do hệ thống cấp."
                    )
                }

                FTInlineBanner(
                    tone: .info,
                    message: "Xác minh mô phỏng: ảnh chụp chỉ lưu tạm trên thiết bị và được xóa tự động ngay khi hoàn tất hoặc hủy."
                )

                FTPrimaryButton(
                    appState.kycRecord.status == .verified
                        ? "Xác minh lại"
                        : (appState.kycRecord.status == .retryRequired ? "Thử xác minh lại" : "Bắt đầu xác minh"),
                    systemImage: "camera.viewfinder",
                    isLoading: isBusy,
                    isDisabled: isBusy || !appState.profile.isIdentityProfileReady
                ) {
                    Task { await beginVerificationFlow() }
                }
                .accessibilityIdentifier("kyc-start-button")
            }
        }
    }

    private func guideRow(number: String, title: String, detail: String) -> some View {
        HStack(alignment: .top, spacing: BrandSpacing.sm) {
            Text(number)
                .font(.caption.weight(.bold))
                .foregroundStyle(BrandColors.greenDeep)
                .frame(width: 24, height: 24)
                .background(Circle().fill(BrandColors.mint))
                .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.textPrimary)
                Text(detail)
                    .font(.caption)
                    .foregroundStyle(BrandColors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    // MARK: - Step 1 & 2: Review Captured Front / Back Image

    private func reviewSideStepView(side: IdentityCardSide) -> some View {
        let image = side == .front ? frontImage : backImage
        let stepNum = side == .front ? 1 : 2

        return VStack(alignment: .leading, spacing: BrandSpacing.md) {
            stepProgressBar(currentStep: stepNum, title: side == .front ? "Kiểm tra ảnh mặt trước" : "Kiểm tra ảnh mặt sau")

            FTCard {
                VStack(alignment: .leading, spacing: BrandSpacing.md) {
                    FTSectionHeader(
                        side == .front ? "Ảnh mặt trước đã chụp" : "Ảnh mặt sau đã chụp",
                        subtitle: "Đảm bảo thẻ mẫu nằm gọn trong khung và nhìn rõ chữ trước khi tiếp tục."
                    )

                    if let image {
                        Image(uiImage: image)
                            .resizable()
                            .scaledToFit()
                            .clipShape(RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous))
                            .overlay(
                                RoundedRectangle(cornerRadius: BrandRadius.md, style: .continuous)
                                    .stroke(BrandColors.borderSubtle, lineWidth: 1)
                            )
                            .accessibilityLabel(side == .front ? "Ảnh mặt trước thẻ mẫu đã chụp" : "Ảnh mặt sau thẻ mẫu đã chụp")
                    }

                    if side == .front {
                        FTPrimaryButton(
                            "Dùng ảnh này · Chụp mặt sau",
                            systemImage: "arrow.right.circle.fill",
                            isLoading: isBusy,
                            isDisabled: isBusy || image == nil
                        ) {
                            Task { await submitCapturedSide(.front) }
                        }
                        .accessibilityIdentifier("kyc-front-continue-button")

                        FTSecondaryButton("Chụp lại mặt trước", systemImage: "camera.rotate") {
                            retakeReturningToReviewInfo = false
                            activeCameraSide = .front
                        }
                        .accessibilityIdentifier("kyc-front-retake-button")
                    } else {
                        FTPrimaryButton(
                            "Dùng ảnh này · Kiểm tra thông tin",
                            systemImage: "checkmark.circle.fill",
                            isLoading: isBusy,
                            isDisabled: isBusy || image == nil
                        ) {
                            Task { await submitCapturedSide(.back) }
                        }
                        .accessibilityIdentifier("kyc-back-continue-button")

                        FTSecondaryButton("Chụp lại mặt sau", systemImage: "camera.rotate") {
                            retakeReturningToReviewInfo = false
                            activeCameraSide = .back
                        }
                        .accessibilityIdentifier("kyc-back-retake-button")
                    }

                    Button("Hủy xác minh") {
                        Task { await cancelFlow() }
                    }
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.textSecondary)
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .accessibilityIdentifier("kyc-flow-cancel-button")
                }
            }
        }
    }

    // MARK: - Step 3: Review Server Preview & Confirm

    private var reviewInfoStepView: some View {
        let preview = activeSession?.preview

        return VStack(alignment: .leading, spacing: BrandSpacing.md) {
            stepProgressBar(currentStep: 3, title: "Kiểm tra thông tin & xác nhận")

            FTCard(accentColor: BrandColors.green) {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    HStack(alignment: .center, spacing: BrandSpacing.xs) {
                        FTSectionHeader("Thông tin xác minh")
                        Spacer()
                        StatusBadge(
                            label: "Xác minh mô phỏng",
                            systemImage: "checkmark.shield.fill",
                            foreground: BrandColors.info,
                            background: BrandColors.infoSoft
                        )
                        .accessibilityIdentifier("kyc-preview-mode-badge")
                    }

                    Text("Vui lòng đối chiếu thông tin từ hồ sơ cá nhân và số căn cước mẫu do hệ thống cấp trước khi xác nhận.")
                        .font(.caption)
                        .foregroundStyle(BrandColors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)

                    Divider()

                    FTKeyValueRow("Họ và tên", value: preview?.fullName ?? appState.profile.fullName, emphasize: true)
                        .accessibilityIdentifier("kyc-preview-fullname")
                    Divider()
                    FTKeyValueRow("Ngày sinh", value: FinTrustFormatters.dateOnlyDisplay(preview?.dateOfBirth ?? appState.profile.dateOfBirth))
                        .accessibilityIdentifier("kyc-preview-dob")
                    Divider()
                    FTKeyValueRow(
                        "Số căn cước mẫu",
                        value: preview?.sampleIdentityNumber ?? "—",
                        emphasize: true,
                        valueColor: BrandColors.greenDeep
                    )
                    .accessibilityIdentifier("kyc-preview-sample-id")
                    Divider()
                    FTKeyValueRow("Trạng thái", value: "Xác minh mô phỏng")
                }
            }

            FTCard {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    FTSectionHeader("Ảnh đã chụp (lưu tạm)")

                    HStack(spacing: BrandSpacing.sm) {
                        capturedThumbnail(side: .front, image: frontImage)
                        capturedThumbnail(side: .back, image: backImage)
                    }
                }
            }

            VStack(spacing: BrandSpacing.sm) {
                FTPrimaryButton(
                    "Xác nhận thông tin",
                    systemImage: "checkmark.seal.fill",
                    isLoading: isBusy,
                    isDisabled: isBusy || activeSession?.frontCaptured != true || activeSession?.backCaptured != true
                ) {
                    showingDemoFaceCapture = true
                }
                .accessibilityIdentifier("kyc-confirm-button")

                FTSecondaryButton("Hủy xác minh", systemImage: "xmark.circle") {
                    Task { await cancelFlow() }
                }
                .disabled(isBusy)
                .accessibilityIdentifier("kyc-review-cancel-button")
            }
        }
    }

    private func capturedThumbnail(side: IdentityCardSide, image: UIImage?) -> some View {
        VStack(alignment: .leading, spacing: BrandSpacing.xs) {
            if let image {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFill()
                    .frame(height: 86)
                    .frame(maxWidth: .infinity)
                    .clipShape(RoundedRectangle(cornerRadius: BrandRadius.sm, style: .continuous))
            } else {
                RoundedRectangle(cornerRadius: BrandRadius.sm, style: .continuous)
                    .fill(BrandColors.surfaceMuted)
                    .frame(height: 86)
            }

            HStack {
                Text(side.labelVi)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(BrandColors.textPrimary)
                Spacer()
                Button("Chụp lại") {
                    retakeReturningToReviewInfo = true
                    activeCameraSide = side
                }
                .font(.caption.weight(.semibold))
                .foregroundStyle(BrandColors.greenDeep)
                .accessibilityIdentifier(side == .front ? "kyc-retake-front-from-review" : "kyc-retake-back-from-review")
            }
        }
        .frame(maxWidth: .infinity)
    }

    // MARK: - Step 4: Completed

    private var completedStepView: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.md) {
            FTCard(accentColor: BrandColors.success, borderColor: BrandColors.successBorder) {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    HStack(spacing: BrandSpacing.sm) {
                        Image(systemName: "checkmark.seal.fill")
                            .font(.largeTitle)
                            .foregroundStyle(BrandColors.green)
                            .accessibilityHidden(true)

                        VStack(alignment: .leading, spacing: 2) {
                            Text("Đã xác minh mô phỏng")
                                .font(.title3.weight(.bold))
                                .foregroundStyle(BrandColors.textPrimary)
                                .accessibilityIdentifier("kyc-completed-title")
                            Text("Ảnh chụp tạm đã được xóa khỏi thiết bị.")
                                .font(.caption)
                                .foregroundStyle(BrandColors.textSecondary)
                        }
                    }

                    Divider()

                    FTKeyValueRow("Họ và tên", value: appState.kycRecord.verifiedFullName ?? appState.profile.fullName, emphasize: true)
                    FTKeyValueRow("Ngày sinh", value: FinTrustFormatters.dateOnlyDisplay(appState.kycRecord.verifiedDateOfBirth ?? appState.profile.dateOfBirth))
                    FTKeyValueRow(
                        "Số căn cước mẫu",
                        value: appState.kycRecord.referenceCode ?? "—",
                        emphasize: true,
                        valueColor: BrandColors.greenDeep
                    )
                    .accessibilityIdentifier("kyc-completed-sample-id")
                    FTKeyValueRow("Thời điểm xác minh", value: FinTrustFormatters.dateTime(appState.kycRecord.verifiedAt))
                }
            }

            nextStepCard

            FTPrimaryButton("Quay lại Tài khoản", systemImage: "checkmark.circle.fill") {
                dismiss()
            }
            .accessibilityIdentifier("kyc-done-button")
        }
    }

    // MARK: - Shared Helpers

    private func stepProgressBar(currentStep: Int, title: String) -> some View {
        VStack(alignment: .leading, spacing: BrandSpacing.xs) {
            HStack(spacing: 6) {
                ForEach(1...3, id: \.self) { index in
                    Capsule()
                        .fill(index <= currentStep ? BrandColors.green : BrandColors.borderSubtle)
                        .frame(height: 6)
                }
            }
            .accessibilityHidden(true)

            Text("Bước \(currentStep)/3 · \(title)")
                .font(.caption.weight(.semibold))
                .foregroundStyle(BrandColors.greenDeep)
        }
    }

    private var nextStepCard: some View {
        NavigationLink {
            BankLinkView()
        } label: {
            FTCard(accentColor: BrandColors.green, borderColor: BrandColors.successBorder) {
                HStack(spacing: BrandSpacing.sm) {
                    Image(systemName: "building.columns.fill")
                        .font(.headline)
                        .foregroundStyle(BrandColors.green)
                        .accessibilityHidden(true)

                    VStack(alignment: .leading, spacing: 2) {
                        Text("Bước tiếp theo: Liên kết ngân hàng")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(BrandColors.textPrimary)
                        Text("Đồng ý chia sẻ dữ liệu và chọn tài khoản nhận giải ngân.")
                            .font(.caption)
                            .foregroundStyle(BrandColors.textSecondary)
                    }

                    Spacer(minLength: BrandSpacing.xs)

                    Image(systemName: "chevron.right")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(BrandColors.green)
                        .accessibilityHidden(true)
                }
                .frame(minHeight: 44)
            }
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("kyc-next-bank-link")
    }

    // MARK: - Actions

    private func beginVerificationFlow() async {
        guard !isBusy else { return }
        isBusy = true
        errorMessage = nil
        requiresRestartSession = false
        defer { isBusy = false }

        let result = await appState.startIdentityVerificationSession()
        switch result {
        case .success(let session):
            guard session.status == "PENDING" else {
                requireRestart("Phiên xác minh đã đóng. Vui lòng bắt đầu phiên mới.")
                return
            }
            activeSession = session
            tempStore.cleanupAll()
            frontImage = nil
            backImage = nil
            retakeReturningToReviewInfo = false
            activeCameraSide = .front
        case .failure(let error):
            handleSessionError(error)
        }
    }

    private func handleCapturedImage(_ image: UIImage, side: IdentityCardSide) {
        _ = tempStore.save(image, for: side)
        if side == .front {
            frontImage = image
        } else {
            backImage = image
        }
        activeCameraSide = nil

        if retakeReturningToReviewInfo {
            retakeReturningToReviewInfo = false
            Task { await submitCapturedSide(side, returnToReviewInfo: true) }
        } else {
            step = side == .front ? .reviewFront : .reviewBack
        }
    }

    private func submitCapturedSide(_ side: IdentityCardSide, returnToReviewInfo: Bool = false) async {
        guard !isBusy, !requiresRestartSession else { return }
        guard let session = activeSession else {
            requireRestart("Phiên xác minh không còn hiệu lực. Vui lòng bắt đầu lại.")
            return
        }
        isBusy = true
        errorMessage = nil
        requiresRestartSession = false
        defer { isBusy = false }

        let result = await appState.recordIdentityCardCapture(session: session, side: side)
        switch result {
        case .success(let updated):
            activeSession = updated
            if returnToReviewInfo {
                step = .reviewInfo
            } else if side == .front {
                activeCameraSide = .back
            } else {
                step = .reviewInfo
            }
        case .failure(let error):
            handleSessionError(error)
        }
    }

    private func confirmVerification() async {
        guard !isBusy, !requiresRestartSession else { return }
        guard let session = activeSession else {
            requireRestart("Phiên xác minh không còn hiệu lực. Vui lòng bắt đầu lại.")
            return
        }
        isBusy = true
        errorMessage = nil
        requiresRestartSession = false
        defer { isBusy = false }

        let result = await appState.confirmIdentityVerification(session: session)
        switch result {
        case .success:
            tempStore.cleanupAll()
            frontImage = nil
            backImage = nil
            activeSession = nil
            step = .completed
        case .failure(let error):
            handleSessionError(error)
        }
    }

    private func handleSessionError(_ error: FinTrustAppError) {
        switch error.code {
        case .profileVersionStale, .identitySessionExpired, .invalidState, .conflict, .notFound:
            requireRestart(error.message)
        default:
            errorMessage = error.message
        }
    }

    private func requireRestart(_ message: String) {
        activeSession = nil
        activeCameraSide = nil
        retakeReturningToReviewInfo = false
        tempStore.cleanupAll()
        frontImage = nil
        backImage = nil
        step = .intro
        errorMessage = message
        requiresRestartSession = true
    }

    private func cancelFlow() async {
        let oldSessionId = activeSession?.id
        tempStore.cleanupAll()
        frontImage = nil
        backImage = nil
        activeSession = nil
        activeCameraSide = nil
        retakeReturningToReviewInfo = false
        errorMessage = nil
        requiresRestartSession = false
        step = .intro
        if let oldSessionId {
            await appState.cancelIdentityVerification(sessionId: oldSessionId)
        }
    }
}

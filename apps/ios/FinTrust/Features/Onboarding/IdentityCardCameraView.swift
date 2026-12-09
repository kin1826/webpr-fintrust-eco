@preconcurrency import AVFoundation
import SwiftUI
import UIKit

/// Manages temporary on-device ID capture images.
/// All files live strictly in the OS temporary directory and are removed on completion, cancel, or teardown.
@MainActor
final class IdentityTempCaptureStore {
    private let directoryURL: URL
    private(set) var frontURL: URL?
    private(set) var backURL: URL?

    init() {
        let dir = FileManager.default.temporaryDirectory
            .appendingPathComponent("fintrust-identity-\(UUID().uuidString)", isDirectory: true)
        self.directoryURL = dir
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    }

    func save(_ image: UIImage, for side: IdentityCardSide) -> URL? {
        guard let jpegData = image.jpegData(compressionQuality: 0.82) else { return nil }
        try? FileManager.default.createDirectory(at: directoryURL, withIntermediateDirectories: true)
        let filename = side == .front ? "id-front-\(UUID().uuidString).jpg" : "id-back-\(UUID().uuidString).jpg"
        let targetURL = directoryURL.appendingPathComponent(filename)

        // Remove previous file for this side before writing the new one
        if side == .front, let old = frontURL {
            try? FileManager.default.removeItem(at: old)
        } else if side == .back, let old = backURL {
            try? FileManager.default.removeItem(at: old)
        }

        do {
            try jpegData.write(to: targetURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            if side == .front {
                frontURL = targetURL
            } else {
                backURL = targetURL
            }
            return targetURL
        } catch {
            return nil
        }
    }

    func image(for side: IdentityCardSide) -> UIImage? {
        let url = side == .front ? frontURL : backURL
        guard let url, let data = try? Data(contentsOf: url) else { return nil }
        return UIImage(data: data)
    }

    func remove(side: IdentityCardSide) {
        if side == .front, let url = frontURL {
            try? FileManager.default.removeItem(at: url)
            frontURL = nil
        } else if side == .back, let url = backURL {
            try? FileManager.default.removeItem(at: url)
            backURL = nil
        }
    }

    func cleanupAll() {
        if let url = frontURL {
            try? FileManager.default.removeItem(at: url)
            frontURL = nil
        }
        if let url = backURL {
            try? FileManager.default.removeItem(at: url)
            backURL = nil
        }
        try? FileManager.default.removeItem(at: directoryURL)
    }
}

/// Renders clearly watermarked "MẪU" sample ID card images for Simulator demo capture.
enum DemoIdCardRenderer {
    @MainActor
    static func renderSampleCard(
        side: IdentityCardSide,
        fullName: String,
        dateOfBirthDisplay: String
    ) -> UIImage {
        let size = CGSize(width: 960, height: 606)
        let renderer = UIGraphicsImageRenderer(size: size)
        return renderer.image { context in
            let cg = context.cgContext
            let rect = CGRect(origin: .zero, size: size)

            // Card background gradient
            let bgColors = [
                UIColor(red: 0.93, green: 0.98, blue: 0.96, alpha: 1).cgColor,
                UIColor(red: 0.84, green: 0.95, blue: 0.90, alpha: 1).cgColor
            ]
            if let gradient = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: bgColors as CFArray, locations: [0, 1]) {
                cg.drawLinearGradient(gradient, start: .zero, end: CGPoint(x: size.width, y: size.height), options: [])
            }

            // Border
            let borderPath = UIBezierPath(roundedRect: rect.insetBy(dx: 14, dy: 14), cornerRadius: 28)
            UIColor(red: 0.02, green: 0.42, blue: 0.27, alpha: 0.35).setStroke()
            borderPath.lineWidth = 4
            borderPath.stroke()

            // Header bar
            let headerRect = CGRect(x: 34, y: 32, width: size.width - 68, height: 64)
            let headerPath = UIBezierPath(roundedRect: headerRect, cornerRadius: 14)
            UIColor(red: 0.02, green: 0.42, blue: 0.27, alpha: 1).setFill()
            headerPath.fill()

            let headerTitle = side == .front
                ? "THẺ CĂN CƯỚC MẪU · MẶT TRƯỚC (MÔ PHỎNG)"
                : "THẺ CĂN CƯỚC MẪU · MẶT SAU (MÔ PHỎNG)"
            let headerAttrs: [NSAttributedString.Key: Any] = [
                .font: UIFont.systemFont(ofSize: 24, weight: .bold),
                .foregroundColor: UIColor.white
            ]
            headerTitle.draw(in: CGRect(x: 54, y: 49, width: size.width - 108, height: 34), withAttributes: headerAttrs)

            if side == .front {
                // Portrait placeholder
                let photoRect = CGRect(x: 48, y: 130, width: 220, height: 290)
                let photoPath = UIBezierPath(roundedRect: photoRect, cornerRadius: 18)
                UIColor(red: 0.78, green: 0.90, blue: 0.85, alpha: 1).setFill()
                photoPath.fill()

                let avatarAttrs: [NSAttributedString.Key: Any] = [
                    .font: UIFont.systemFont(ofSize: 22, weight: .semibold),
                    .foregroundColor: UIColor(red: 0.02, green: 0.38, blue: 0.24, alpha: 0.9)
                ]
                "ẢNH MẪU".draw(in: CGRect(x: 96, y: 260, width: 140, height: 30), withAttributes: avatarAttrs)

                let labelAttrs: [NSAttributedString.Key: Any] = [
                    .font: UIFont.systemFont(ofSize: 20, weight: .medium),
                    .foregroundColor: UIColor(red: 0.24, green: 0.34, blue: 0.30, alpha: 1)
                ]
                let valueAttrs: [NSAttributedString.Key: Any] = [
                    .font: UIFont.systemFont(ofSize: 28, weight: .bold),
                    .foregroundColor: UIColor(red: 0.06, green: 0.14, blue: 0.11, alpha: 1)
                ]

                let displayName = fullName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                    ? "NGƯỜI VAY MẪU"
                    : fullName.uppercased()
                let displayDob = dateOfBirthDisplay.isEmpty ? "Chưa cập nhật" : dateOfBirthDisplay

                "Họ và tên (hồ sơ demo)".draw(in: CGRect(x: 304, y: 140, width: 600, height: 28), withAttributes: labelAttrs)
                displayName.draw(in: CGRect(x: 304, y: 172, width: 600, height: 42), withAttributes: valueAttrs)

                "Ngày sinh".draw(in: CGRect(x: 304, y: 244, width: 600, height: 28), withAttributes: labelAttrs)
                displayDob.draw(in: CGRect(x: 304, y: 276, width: 600, height: 42), withAttributes: valueAttrs)

                "Số thẻ mẫu".draw(in: CGRect(x: 304, y: 348, width: 600, height: 28), withAttributes: labelAttrs)
                "04•••••••••• (Cấp bởi máy chủ)".draw(in: CGRect(x: 304, y: 380, width: 600, height: 38), withAttributes: labelAttrs)
            } else {
                // Chip box + QR placeholder + MRZ lines
                let chipRect = CGRect(x: 54, y: 140, width: 150, height: 112)
                let chipPath = UIBezierPath(roundedRect: chipRect, cornerRadius: 16)
                UIColor(red: 0.85, green: 0.76, blue: 0.42, alpha: 1).setFill()
                chipPath.fill()

                let descAttrs: [NSAttributedString.Key: Any] = [
                    .font: UIFont.systemFont(ofSize: 22, weight: .medium),
                    .foregroundColor: UIColor(red: 0.16, green: 0.28, blue: 0.23, alpha: 1)
                ]
                "Mặt sau thẻ căn cước minh họa dùng cho Simulator.\nẢnh chỉ lưu tạm trên thiết bị và tự xóa khi hoàn tất hoặc hủy."
                    .draw(in: CGRect(x: 240, y: 148, width: 660, height: 100), withAttributes: descAttrs)

                let mrzRect = CGRect(x: 54, y: 416, width: size.width - 108, height: 120)
                let mrzPath = UIBezierPath(roundedRect: mrzRect, cornerRadius: 14)
                UIColor.white.withAlphaComponent(0.72).setFill()
                mrzPath.fill()

                let mrzAttrs: [NSAttributedString.Key: Any] = [
                    .font: UIFont.monospacedSystemFont(ofSize: 22, weight: .semibold),
                    .foregroundColor: UIColor(red: 0.12, green: 0.22, blue: 0.18, alpha: 1)
                ]
                "IDVNM040000000000<<<<<<<<<<<<<<\n9801150M3601150VNM<<<<<<<<<<<0\nFINTRUST<<DEMO<<MAU<<<<<<<<<<<<"
                    .draw(in: CGRect(x: 74, y: 432, width: size.width - 148, height: 92), withAttributes: mrzAttrs)
            }

            // Diagonal "MẪU" watermark
            cg.saveGState()
            cg.translateBy(x: size.width / 2, y: size.height / 2)
            cg.rotate(by: -.pi / 8)
            let wmAttrs: [NSAttributedString.Key: Any] = [
                .font: UIFont.systemFont(ofSize: 120, weight: .black),
                .foregroundColor: UIColor(red: 0.02, green: 0.42, blue: 0.27, alpha: 0.11)
            ]
            let wm = "MẪU" as NSString
            let wmSize = wm.size(withAttributes: wmAttrs)
            wm.draw(at: CGPoint(x: -wmSize.width / 2, y: -wmSize.height / 2), withAttributes: wmAttrs)
            cg.restoreGState()
        }
    }
}

// MARK: - Camera Controller (Real iPhone AVFoundation)

#if !targetEnvironment(simulator)
@MainActor
private final class LiveCameraController: NSObject, ObservableObject, @preconcurrency AVCapturePhotoCaptureDelegate {
    let session = AVCaptureSession()
    private let output = AVCapturePhotoOutput()
    private var isConfigured = false
    private var captureCompletion: ((UIImage?) -> Void)?

    @Published var torchEnabled = false
    @Published var isCapturing = false

    func configureAndStart() {
        if !isConfigured {
            session.beginConfiguration()
            session.sessionPreset = .photo
            if let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
               let input = try? AVCaptureDeviceInput(device: device),
               session.canAddInput(input) {
                session.addInput(input)
            }
            if session.canAddOutput(output) {
                session.addOutput(output)
            }
            session.commitConfiguration()
            isConfigured = true
        }
        let captureSession = session
        DispatchQueue.global(qos: .userInitiated).async {
            if !captureSession.isRunning {
                captureSession.startRunning()
            }
        }
    }

    func stop() {
        setTorch(false)
        let captureSession = session
        DispatchQueue.global(qos: .userInitiated).async {
            if captureSession.isRunning {
                captureSession.stopRunning()
            }
        }
    }

    func toggleTorch() {
        setTorch(!torchEnabled)
    }

    private func setTorch(_ enabled: Bool) {
        guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
              device.hasTorch else {
            torchEnabled = false
            return
        }
        do {
            try device.lockForConfiguration()
            device.torchMode = enabled ? .on : .off
            device.unlockForConfiguration()
            torchEnabled = enabled
        } catch {
            torchEnabled = false
        }
    }

    func capturePhoto(completion: @escaping (UIImage?) -> Void) {
        guard !isCapturing else { return }
        isCapturing = true
        captureCompletion = completion
        let settings = AVCapturePhotoSettings()
        output.capturePhoto(with: settings, delegate: self)
    }

    func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
        let image = photo.fileDataRepresentation().flatMap(UIImage.init(data:))
        isCapturing = false
        let completion = captureCompletion
        captureCompletion = nil
        completion?(image)
    }
}

private struct CameraPreviewRepresentable: UIViewRepresentable {
    let session: AVCaptureSession

    final class PreviewUIView: UIView {
        override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
        var previewLayer: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
    }

    func makeUIView(context: Context) -> PreviewUIView {
        let view = PreviewUIView()
        view.backgroundColor = .black
        view.previewLayer.session = session
        view.previewLayer.videoGravity = .resizeAspectFill
        return view
    }

    func updateUIView(_ uiView: PreviewUIView, context: Context) {
        uiView.previewLayer.session = session
    }
}
#endif

// MARK: - Unified Camera / Simulator Capture View

struct IdentityCameraCaptureView: View {
    let side: IdentityCardSide
    let stepIndex: Int
    let totalSteps: Int
    let fullNameForDemo: String
    let dateOfBirthDisplayForDemo: String
    let onCaptured: (UIImage) -> Void
    let onCancel: () -> Void

    @State private var authorizationStatus: AVAuthorizationStatus = AVCaptureDevice.authorizationStatus(for: .video)
    @State private var simulatedCameraDenied: Bool = false
    @State private var isRequestingPermission: Bool = false
    @State private var captureError: String? = nil

    #if !targetEnvironment(simulator)
    @StateObject private var cameraController = LiveCameraController()
    #endif

    private var isSimulatorDemo: Bool {
        #if targetEnvironment(simulator)
        return true
        #else
        return false
        #endif
    }

    private var isPermissionDenied: Bool {
        if isSimulatorDemo {
            return simulatedCameraDenied
        }
        return authorizationStatus == .denied || authorizationStatus == .restricted
    }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()

            if isPermissionDenied {
                cameraDeniedView
            } else {
                cameraActiveView
            }
        }
        .task {
            await checkCameraAuthorization()
        }
        .onDisappear {
            #if !targetEnvironment(simulator)
            cameraController.stop()
            #endif
        }
    }

    private var cameraActiveView: some View {
        VStack(spacing: 0) {
            // Top bar
            HStack {
                Button {
                    onCancel()
                } label: {
                    Label("Hủy", systemImage: "xmark")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, BrandSpacing.sm)
                        .padding(.vertical, BrandSpacing.xs)
                        .background(Capsule().fill(Color.white.opacity(0.18)))
                }
                .accessibilityIdentifier("kyc-camera-cancel-button")

                Spacer()

                Text("Bước \(stepIndex)/\(totalSteps) · \(side.labelVi)")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.white)
                    .accessibilityIdentifier("kyc-camera-step-label")

                Spacer()

                #if !targetEnvironment(simulator)
                Button {
                    cameraController.toggleTorch()
                } label: {
                    Image(systemName: cameraController.torchEnabled ? "bolt.fill" : "bolt.slash")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(cameraController.torchEnabled ? BrandColors.mint : .white)
                        .frame(width: 40, height: 40)
                        .background(Circle().fill(Color.white.opacity(0.18)))
                }
                .accessibilityLabel(cameraController.torchEnabled ? "Tắt đèn flash" : "Bật đèn flash")
                #else
                Text("MẪU")
                    .font(.caption.weight(.bold))
                    .foregroundStyle(BrandColors.greenDeep)
                    .padding(.horizontal, BrandSpacing.xs)
                    .padding(.vertical, 4)
                    .background(Capsule().fill(BrandColors.mint))
                #endif
            }
            .padding(.horizontal, BrandSpacing.md)
            .padding(.top, BrandSpacing.sm)
            .padding(.bottom, BrandSpacing.md)

            Spacer(minLength: BrandSpacing.sm)

            // Viewfinder + ID Frame Overlay
            ZStack {
                #if !targetEnvironment(simulator)
                if authorizationStatus == .authorized {
                    CameraPreviewRepresentable(session: cameraController.session)
                        .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
                } else {
                    RoundedRectangle(cornerRadius: 20, style: .continuous)
                        .fill(Color.white.opacity(0.08))
                        .overlay {
                            ProgressView()
                                .tint(.white)
                        }
                }
                #else
                Image(uiImage: DemoIdCardRenderer.renderSampleCard(
                    side: side,
                    fullName: fullNameForDemo,
                    dateOfBirthDisplay: dateOfBirthDisplayForDemo
                ))
                .resizable()
                .scaledToFit()
                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                .padding(10)
                #endif

                RoundedRectangle(cornerRadius: 20, style: .continuous)
                    .stroke(BrandColors.mint, lineWidth: 3)
            }
            .aspectRatio(1.586, contentMode: .fit)
            .padding(.horizontal, BrandSpacing.md)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Khung chụp \(side.labelVi) thẻ căn cước mẫu")

            VStack(spacing: BrandSpacing.xs) {
                Text(side == .front ? "Đặt mặt trước thẻ mẫu vào khung" : "Lật sang mặt sau thẻ mẫu")
                    .font(.headline)
                    .foregroundStyle(.white)
                    .multilineTextAlignment(.center)

                Text(
                    isSimulatorDemo
                        ? "Simulator dùng ảnh thẻ minh họa có chữ MẪU. Trên iPhone thật sẽ dùng camera trực tiếp."
                        : "Đặt thẻ in mẫu ngay ngắn, đủ sáng, không bị lóa rồi chạm nút chụp."
                )
                .font(.caption)
                .foregroundStyle(Color.white.opacity(0.8))
                .multilineTextAlignment(.center)
                .padding(.horizontal, BrandSpacing.lg)

                if let captureError {
                    Text(captureError)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(BrandColors.warning)
                        .multilineTextAlignment(.center)
                        .padding(.top, 4)
                }
            }
            .padding(.top, BrandSpacing.lg)

            Spacer(minLength: BrandSpacing.md)

            // Capture trigger
            VStack(spacing: BrandSpacing.sm) {
                Button {
                    triggerCapture()
                } label: {
                    ZStack {
                        Circle()
                            .stroke(.white, lineWidth: 4)
                            .frame(width: 74, height: 74)
                        Circle()
                            .fill(BrandColors.mint)
                            .frame(width: 60, height: 60)
                        Image(systemName: "camera.fill")
                            .font(.title3.weight(.bold))
                            .foregroundStyle(BrandColors.greenDeep)
                    }
                }
                .accessibilityLabel(side == .front ? "Chụp mặt trước thẻ mẫu" : "Chụp mặt sau thẻ mẫu")
                .accessibilityIdentifier("kyc-camera-shutter-button")

                Text(side == .front ? "Chụp mặt trước" : "Chụp mặt sau")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(.white)
            }
            .padding(.bottom, BrandSpacing.xl)
        }
    }

    private var cameraDeniedView: some View {
        VStack(spacing: BrandSpacing.md) {
            Image(systemName: "camera.fill")
                .font(.system(size: 44))
                .foregroundStyle(BrandColors.mint)
                .accessibilityHidden(true)

            Text("Chưa có quyền truy cập camera")
                .font(.title3.weight(.bold))
                .foregroundStyle(.white)
                .multilineTextAlignment(.center)
                .accessibilityIdentifier("kyc-camera-denied-title")

            Text("FinTrust cần quyền camera để chụp hai mặt thẻ căn cước mẫu. Bạn có thể mở Cài đặt iPhone để cấp quyền rồi quay lại thử lại.")
                .font(.subheadline)
                .foregroundStyle(Color.white.opacity(0.85))
                .multilineTextAlignment(.center)
                .padding(.horizontal, BrandSpacing.lg)

            VStack(spacing: BrandSpacing.sm) {
                FTPrimaryButton("Mở Cài đặt", systemImage: "gearshape.fill") {
                    if let settingsURL = URL(string: UIApplication.openSettingsURLString) {
                        UIApplication.shared.open(settingsURL)
                    }
                }
                .accessibilityIdentifier("kyc-camera-open-settings")

                FTSecondaryButton("Thử lại", systemImage: "arrow.clockwise") {
                    simulatedCameraDenied = false
                    Task { await checkCameraAuthorization() }
                }
                .accessibilityIdentifier("kyc-camera-retry-permission")

                Button("Hủy xác minh") {
                    onCancel()
                }
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Color.white.opacity(0.9))
                .frame(minHeight: 44)
                .accessibilityIdentifier("kyc-camera-denied-cancel")
            }
            .padding(.horizontal, BrandSpacing.lg)
            .padding(.top, BrandSpacing.sm)
        }
        .padding(BrandSpacing.md)
    }

    private func checkCameraAuthorization() async {
        #if targetEnvironment(simulator)
        if ProcessInfo.processInfo.arguments.contains("--simulate-camera-denied") {
            simulatedCameraDenied = true
        }
        return
        #else
        let status = AVCaptureDevice.authorizationStatus(for: .video)
        authorizationStatus = status
        switch status {
        case .authorized:
            cameraController.configureAndStart()
        case .notDetermined:
            guard !isRequestingPermission else { return }
            isRequestingPermission = true
            let granted = await AVCaptureDevice.requestAccess(for: .video)
            isRequestingPermission = false
            authorizationStatus = granted ? .authorized : .denied
            if granted {
                cameraController.configureAndStart()
            }
        case .denied, .restricted:
            break
        @unknown default:
            break
        }
        #endif
    }

    private func triggerCapture() {
        captureError = nil
        #if targetEnvironment(simulator)
        let sampleImage = DemoIdCardRenderer.renderSampleCard(
            side: side,
            fullName: fullNameForDemo,
            dateOfBirthDisplay: dateOfBirthDisplayForDemo
        )
        onCaptured(sampleImage)
        #else
        guard authorizationStatus == .authorized else {
            captureError = "Vui lòng cấp quyền camera trước khi chụp."
            return
        }
        cameraController.capturePhoto { image in
            if let image {
                onCaptured(image)
            } else {
                captureError = "Không thể chụp ảnh. Vui lòng giữ chắc thiết bị và thử lại."
            }
        }
        #endif
    }
}

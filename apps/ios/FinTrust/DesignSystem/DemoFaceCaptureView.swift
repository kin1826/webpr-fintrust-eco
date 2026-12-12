import SwiftUI

private struct DemoFaceCaptureView: View {
    let onCancel: () -> Void
    let onCapture: () -> Void

    var body: some View {
        ScrollView {
            VStack(spacing: 24) {
                HStack {
                    Button(action: onCancel) {
                        Image(systemName: "chevron.left")
                            .font(.headline)
                            .frame(width: 44, height: 44)
                    }
                    .accessibilityLabel("Quay lại")
                    Spacer()
                }

                Text("Chụp ảnh khuôn mặt")
                    .font(.title2.bold())
                    .accessibilityAddTraits(.isHeader)

                Text("Mô phỏng")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(BrandColors.greenDeep)

                Circle()
                    .fill(.black)
                    .overlay {
                        Ellipse()
                            .strokeBorder(Color.mint, style: StrokeStyle(lineWidth: 3, dash: [7, 5]))
                            .padding(.horizontal, 58)
                            .padding(.vertical, 34)
                    }
                    .overlay { Circle().strokeBorder(.gray.opacity(0.28), lineWidth: 4) }
                    .frame(maxWidth: 300)
                    .aspectRatio(1, contentMode: .fit)
                    .accessibilityHidden(true)

                Text("Nhấn chụp để tiếp tục. Camera đang tắt.")
                    .font(.subheadline)
                    .foregroundStyle(BrandColors.textSecondary)
                    .multilineTextAlignment(.center)

                Button(action: onCapture) {
                    Circle()
                        .fill(Color.blue)
                        .padding(5)
                        .background(Color.blue.opacity(0.16), in: Circle())
                        .frame(width: 76, height: 76)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Chụp mô phỏng")
                .accessibilityIdentifier("demo-face-capture-button")
                .padding(.top, 24)
            }
            .padding(24)
            .frame(maxWidth: 500)
            .frame(maxWidth: .infinity)
        }
        .background(BrandColors.canvas.ignoresSafeArea())
    }
}

private struct DemoFaceCaptureModifier: ViewModifier {
    @Binding var presented: Bool
    let onConfirmed: () -> Void
    @State private var confirmed = false

    func body(content: Content) -> some View {
        content.fullScreenCover(isPresented: $presented, onDismiss: {
            guard confirmed else { return }
            confirmed = false
            onConfirmed()
        }) {
            DemoFaceCaptureView(
                onCancel: { presented = false },
                onCapture: {
                    guard !confirmed else { return }
                    confirmed = true
                    presented = false
                }
            )
        }
    }
}

extension View {
    func demoFaceCapture(isPresented: Binding<Bool>, onConfirmed: @escaping () -> Void) -> some View {
        modifier(DemoFaceCaptureModifier(presented: isPresented, onConfirmed: onConfirmed))
    }
}

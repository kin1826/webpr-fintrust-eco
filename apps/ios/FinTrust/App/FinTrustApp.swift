import SwiftUI

@main
struct FinTrustApp: App {
    @State private var appState = AppState(
        isPreview: Self.shouldLaunchInPreviewMode
    )

    private static var shouldLaunchInPreviewMode: Bool {
        #if DEBUG
        return ProcessInfo.processInfo.arguments.contains("--preview")
        #else
        return false
        #endif
    }

    var body: some Scene {
        WindowGroup {
            RootTabView()
                .environment(appState)
        }
    }
}

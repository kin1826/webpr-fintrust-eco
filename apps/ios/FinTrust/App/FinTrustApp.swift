import SwiftUI

@main
struct FinTrustApp: App {
    @State private var appState = AppState(
        isPreview: ProcessInfo.processInfo.arguments.contains("--preview")
    )

    var body: some Scene {
        WindowGroup {
            RootTabView()
                .environment(appState)
        }
    }
}

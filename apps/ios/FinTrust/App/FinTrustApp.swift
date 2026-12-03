import SwiftUI

@main
struct FinTrustApp: App {
    @State private var appState = AppState()

    var body: some Scene {
        WindowGroup {
            RootTabView()
                .environment(appState)
        }
    }
}


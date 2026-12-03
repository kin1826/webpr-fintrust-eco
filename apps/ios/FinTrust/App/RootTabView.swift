import SwiftUI

struct RootTabView: View {
    @Environment(AppState.self) private var appState

    var body: some View {
        @Bindable var state = appState

        TabView(selection: $state.selectedTab) {
            NavigationStack {
                PackageListView()
            }
            .tabItem {
                Label("Gói vay", systemImage: "banknote")
            }
            .tag(RootTab.packages)

            NavigationStack {
                MyApplicationsView()
            }
            .tabItem {
                Label("Hồ sơ", systemImage: "doc.text.fill")
            }
            .tag(RootTab.applications)

            NavigationStack {
                DemoAccountView()
            }
            .tabItem {
                Label("Tài khoản", systemImage: "person.crop.circle")
            }
            .tag(RootTab.account)
        }
        .tint(BrandColors.green)
    }
}


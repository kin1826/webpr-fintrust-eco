import SwiftUI

struct RootTabView: View {
    @Environment(AppState.self) private var appState

    var body: some View {
        @Bindable var state = appState

        TabView(selection: $state.selectedTab) {
            NavigationStack(path: $state.homePath) {
                BorrowerHomeView()
                    .navigationDestination(for: HomeRoute.self) { route in
                        switch route {
                        case .kyc:
                            KycVerificationView()
                        case .bankLink:
                            BankLinkView()
                        case .application(let app):
                            ApplicationDetailView(application: app)
                        case .package(let pkg):
                            PackageDetailView(package: pkg)
                        }
                    }
            }
            .tabItem {
                Label("Trang chủ", systemImage: "house.fill")
            }
            .tag(RootTab.home)

            NavigationStack(path: $state.packagesPath) {
                PackageListView()
                    .navigationDestination(for: PublicPackage.self) { pkg in
                        PackageDetailView(package: pkg)
                    }
            }
            .tabItem {
                Label("Gói vay", systemImage: "banknote")
            }
            .tag(RootTab.packages)

            NavigationStack(path: $state.applicationsPath) {
                MyApplicationsView()
                    .navigationDestination(for: BorrowerApplication.self) { app in
                        ApplicationDetailView(application: app)
                    }
            }
            .tabItem {
                Label("Hồ sơ", systemImage: "doc.text.fill")
            }
            .tag(RootTab.applications)

            NavigationStack {
                FinancialHealthView()
            }
            .tabItem {
                Label("Sức khỏe", systemImage: "heart.text.square")
            }
            .tag(RootTab.fhs)

            NavigationStack {
                DemoAccountView()
            }
            .tabItem {
                Label("Tài khoản", systemImage: "person.crop.circle")
            }
            .tag(RootTab.account)
        }
        .tint(BrandColors.green)
        .sheet(isPresented: $state.showAuthSheet) {
            NavigationStack {
                DemoAuthSheet()
            }
            .environment(appState)
        }
        .task {
            await appState.restoreSessionIfNeeded()
        }
    }
}

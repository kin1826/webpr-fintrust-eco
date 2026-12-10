import SwiftUI

struct RootTabView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.scenePhase) private var scenePhase
    @State private var heroUnderStatusBar = true

    private var isShowingHome: Bool {
        appState.selectedTab == .home && appState.homePath.isEmpty && !appState.showAuthSheet
    }

    var body: some View {
        @Bindable var state = appState

        TabView(selection: $state.selectedTab) {
            NavigationStack(path: $state.homePath) {
                BorrowerHomeView(heroUnderStatusBar: $heroUnderStatusBar)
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
                    .navigationDestination(for: LoanRoute.self) { route in
                        LoanDetailView(route: route)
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
                    .navigationDestination(for: LoanRoute.self) { route in
                        LoanDetailView(route: route)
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
        // Style the system status bar for the surface behind it while keeping Home and the tab bar light.
        .environment(\.colorScheme, isShowingHome ? .light : colorScheme)
        .preferredColorScheme(isShowingHome ? (heroUnderStatusBar ? .dark : .light) : nil)
        .sheet(isPresented: $state.showAuthSheet) {
            NavigationStack {
                DemoAuthSheet()
            }
            .environment(appState)
        }
        .task {
            await appState.restoreSessionIfNeeded()
        }
        .onChange(of: scenePhase) { _, newPhase in
            guard newPhase == .active, appState.currentSession != nil, !appState.isPreview else { return }
            Task {
                await appState.refreshApplications()
                await appState.refreshLoans()
                await appState.refreshNotifications()
            }
        }
    }
}

import SwiftUI

struct HomeNotificationButton: View {
    @Environment(AppState.self) private var appState
    @AppStorage private var readIDsData: Data
    @State private var showInbox = false

    let userID: String?
    let onOpen: () -> Void

    init(userID: String?, isPreview: Bool, onOpen: @escaping () -> Void) {
        self.userID = userID
        self.onOpen = onOpen
        let namespace = isPreview ? "preview" : "live"
        _readIDsData = AppStorage(wrappedValue: Data(), "home.notificationReads.\(namespace).\(userID ?? "guest")")
    }

    private var notices: [FinTrustNotification] {
        guard let userID else { return [] }
        return appState.notifications.filter { $0.userId == userID }
    }

    private var readIDs: Set<String> {
        (try? JSONDecoder().decode(Set<String>.self, from: readIDsData)) ?? []
    }

    private var hasUnread: Bool {
        let seen = readIDs
        return notices.contains { $0.readAt == nil && !seen.contains($0.id) }
            || (userID != nil && appState.lookupRequests.contains(where: \.needsConsent))
    }

    var body: some View {
        Button {
            onOpen()
            showInbox = true
        } label: {
            Image(systemName: "bell")
                .font(.body.weight(.semibold))
                .foregroundStyle(.white)
                .overlay(alignment: .topTrailing) {
                    if hasUnread {
                        Circle()
                            .fill(BrandColors.mint)
                            .frame(width: 6, height: 6)
                            .offset(x: 3, y: -2)
                    }
                }
                .frame(minWidth: 44, minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Thông báo")
        .accessibilityValue(hasUnread ? "Có thông báo chưa đọc" : "")
        .accessibilityIdentifier("home-notifications-button")
        .sheet(isPresented: $showInbox) {
            NotificationInboxSheet(
                userID: userID,
                readIDs: readIDs,
                onMarkRead: markRead,
                onClose: { showInbox = false }
            )
            .environment(appState)
        }
    }

    private func markRead(_ id: String) {
        var seen = readIDs
        guard seen.insert(id).inserted,
              let encoded = try? JSONEncoder().encode(seen) else { return }
        readIDsData = encoded
    }
}

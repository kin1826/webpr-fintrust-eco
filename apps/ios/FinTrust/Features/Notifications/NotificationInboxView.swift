import SwiftUI

struct NotificationInboxSheet: View {
    @Environment(AppState.self) private var appState

    let userID: String?
    let readIDs: Set<String>
    let onMarkRead: (String) -> Void
    let onClose: () -> Void

    private var notices: [FinTrustNotification] {
        guard let userID else { return [] }
        return appState.notifications.filter { $0.userId == userID }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    if userID != nil, appState.supportsLookupRequests {
                        if !appState.lookupRequests.isEmpty {
                            FTSectionHeader("Lịch sử tra cứu")
                            ForEach(appState.lookupRequests) { request in
                                LookupRequestCard(request: request)
                            }
                        } else if case .failed(let message) = appState.lookupRequestsPhase {
                            FTErrorCard(title: "Chưa tải được yêu cầu tra cứu", message: message, retryTitle: "Thử lại") {
                                Task { await appState.refreshLookupRequests() }
                            }
                        }
                    }
                    if userID == nil {
                        FTEmptyCard(
                            title: "Đăng nhập để xem thông báo",
                            message: "Đăng nhập để xem thông báo về hồ sơ vay.",
                            systemImage: "bell.badge",
                            actionTitle: "Đăng nhập"
                        ) {
                            onClose()
                            appState.openAuthModal(defaultToRegister: false, returnToTab: appState.selectedTab)
                        }
                    } else if case .failed(let message) = appState.notificationsPhase, notices.isEmpty {
                        FTErrorCard(
                            title: "Chưa thể tải thông báo.",
                            message: FTDisplaySanitizer.clean(message),
                            retryTitle: "Thử lại"
                        ) {
                            Task { await appState.refreshNotifications() }
                        }
                    } else if notices.isEmpty {
                        if appState.notificationsPhase == .loaded {
                            FTEmptyCard(
                                title: "Bạn chưa có thông báo.",
                                message: "Các cập nhật về hồ sơ vay, điều khoản và giải ngân sẽ hiển thị tại đây.",
                                systemImage: "bell"
                            )
                        } else {
                            FTLoadingCard("Đang tải thông báo...")
                        }
                    } else {
                        LazyVStack(spacing: BrandSpacing.sm) {
                            ForEach(notices) { notice in
                                let isUnread = notice.readAt == nil && !readIDs.contains(notice.id)
                                notificationCard(notice, isUnread: isUnread)
                                    .task {
                                        guard isUnread else { return }
                                        onMarkRead(notice.id)
                                        await appState.markNotificationRead(notice.id)
                                    }
                            }
                        }
                    }
                }
                .frame(maxWidth: 640)
                .padding(BrandSpacing.md)
                .frame(maxWidth: .infinity)
            }
            .background(BrandColors.canvas)
            .navigationTitle("Thông báo")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Đóng") { onClose() }
                }
            }
            .refreshable {
                if userID != nil {
                    await appState.refreshNotifications()
                    await appState.refreshLookupRequests()
                }
            }
        }
        .task {
            if userID != nil {
                await appState.refreshNotifications()
                await appState.refreshLookupRequests()
            }
        }
    }

    private func notificationCard(_ notice: FinTrustNotification, isUnread: Bool) -> some View {
        let message = FTDisplaySanitizer.clean(notice.message)
        let displayMessage = message.isEmpty ? "Thông báo từ FinTrust" : message
        let hasDeepLink = (notice.loanId != nil && !(notice.loanId ?? "").isEmpty) || (notice.targetId != nil && !(notice.targetId ?? "").isEmpty)

        return Button {
            onMarkRead(notice.id)
            Task { await appState.markNotificationRead(notice.id) }
            onClose()
            appState.openNotificationTarget(notice)
        } label: {
            FTCard(
                accentColor: isUnread ? BrandColors.green : nil,
                borderColor: isUnread ? BrandColors.successBorder : BrandColors.borderSubtle
            ) {
                HStack(alignment: .top, spacing: BrandSpacing.sm) {
                    Image(systemName: isUnread ? "bell.badge.fill" : "bell.fill")
                        .font(.subheadline)
                        .foregroundStyle(isUnread ? BrandColors.green : BrandColors.textMuted)
                        .padding(.top, 2)
                        .accessibilityHidden(true)

                    VStack(alignment: .leading, spacing: BrandSpacing.xxs) {
                        Text(displayMessage)
                            .font(.subheadline.weight(isUnread ? .semibold : .regular))
                            .foregroundStyle(BrandColors.textPrimary)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)

                        Text(FinTrustFormatters.dateTime(notice.createdAt))
                            .font(.caption)
                            .foregroundStyle(BrandColors.textSecondary)
                    }

                    Spacer(minLength: 0)

                    if hasDeepLink {
                        Image(systemName: "chevron.right")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(BrandColors.textMuted)
                            .padding(.top, 3)
                            .accessibilityHidden(true)
                    }
                }
            }
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("notification-item-\(notice.id)")
        .accessibilityElement(children: .combine)
    }
}

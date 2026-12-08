import SwiftUI

struct HomeHeroSection: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @State private var searchQuery = ""
    @FocusState private var isSearchFocused: Bool

    let width: CGFloat
    let bannerHeight: CGFloat

    var body: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.sm) {
            VStack(alignment: .leading, spacing: BrandSpacing.xxs) {
                homeHeader
                searchSection
            }
            banner(width: min(600, width - 2 * BrandSpacing.md), height: bannerHeight)
        }
        .frame(maxWidth: 600)
        .padding(.horizontal, BrandSpacing.md)
        .padding(.bottom, 20)
        .frame(maxWidth: .infinity)
        .onChange(of: appState.selectedTab) { _, tab in
            if tab != .home { isSearchFocused = false }
        }
        .background {
            HomeHeroBackground()
                .fill(BrandColors.greenDeep)
        }
    }

    private var homeHeader: some View {
        HStack(spacing: BrandSpacing.xs) {
            Text("F")
                .font(.headline.weight(.bold))
                .foregroundStyle(BrandColors.greenDeep)
                .padding(.horizontal, BrandSpacing.xs)
                .padding(.vertical, BrandSpacing.xxs)
                .background(.white, in: RoundedRectangle(cornerRadius: BrandRadius.button))
                .accessibilityHidden(true)

            Text("FinTrust")
                .font(.title3.weight(.bold))
                .foregroundStyle(.white)
                .accessibilityAddTraits(.isHeader)
                .accessibilityIdentifier("home-brand")

            Spacer(minLength: BrandSpacing.xxs)

            HomeNotificationButton(userID: appState.currentSession?.userId, isPreview: appState.isPreview) {
                isSearchFocused = false
            }
            .id(appState.currentSession?.userId)
        }
        .frame(minHeight: 44)
    }

    private var searchSection: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.xxs) {
            Text("Tên gói vay hoặc tổ chức cho vay")
                .font(.subheadline.weight(.medium))
                .fixedSize(horizontal: false, vertical: true)
                .foregroundStyle(.white)
                .accessibilityHidden(true)

            HStack(spacing: 0) {
                TextField(
                    "Tên gói vay hoặc tổ chức cho vay",
                    text: $searchQuery,
                    prompt: Text("Ví dụ: Tiêu dùng").foregroundStyle(HomeColors.searchPlaceholder)
                )
                    .font(.body)
                    .foregroundStyle(BrandColors.navy)
                    .submitLabel(.search)
                    .focused($isSearchFocused)
                    .onSubmit { submitHomeSearch(searchQuery) }
                    .accessibilityLabel("Tên gói vay hoặc tổ chức cho vay")
                    .accessibilityIdentifier("home-search-field")
                    .frame(minHeight: 48)
                    .padding(.leading, BrandSpacing.sm)

                if !searchQuery.isEmpty {
                    Button {
                        searchQuery = ""
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .font(.subheadline)
                            .foregroundStyle(HomeColors.searchPlaceholder)
                            .frame(minWidth: 44, minHeight: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Xóa từ khóa tìm kiếm")
                    .accessibilityIdentifier("home-search-clear")
                }

                Button {
                    submitHomeSearch(searchQuery)
                } label: {
                    Image(systemName: "magnifyingglass")
                        .font(.body.weight(.semibold))
                        .foregroundStyle(.white)
                        .frame(minWidth: 44, minHeight: 44)
                        .background(BrandColors.green, in: RoundedRectangle(cornerRadius: BrandRadius.card))
                }
                .buttonStyle(.plain)
                .padding(BrandSpacing.xxs)
                .accessibilityLabel("Tìm gói vay")
                .accessibilityIdentifier("home-search-submit")
            }
            .background(HomeColors.searchSurface, in: RoundedRectangle(cornerRadius: BrandRadius.card))

            ViewThatFits(in: .horizontal) {
                HStack(spacing: BrandSpacing.xs) { searchSuggestions }
                VStack(alignment: .leading, spacing: 0) { searchSuggestions }
            }
        }
    }

    private var searchSuggestions: some View {
        ForEach(["Tiêu dùng", "Hải Đăng", "Mộc Ánh"], id: \.self) { suggestion in
            Button {
                searchQuery = suggestion
                submitHomeSearch(suggestion)
            } label: {
                Text(suggestion)
                    .font(.footnote.weight(.medium))
                    .fixedSize()
                    .padding(.horizontal, BrandSpacing.sm)
                    .padding(.vertical, BrandSpacing.xxs)
                    .background(BrandColors.mint, in: Capsule())
                    .frame(minWidth: 44, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .foregroundStyle(BrandColors.greenDeep)
            .accessibilityIdentifier("home-suggestion-\(suggestion)")
        }
    }

    private func banner(width: CGFloat, height: CGFloat) -> some View {
        let bannerShape = UnevenRoundedRectangle(
            topLeadingRadius: BrandRadius.card,
            bottomLeadingRadius: 16,
            bottomTrailingRadius: 16,
            topTrailingRadius: BrandRadius.card,
            style: .continuous
        )

        return Image("HomePlanning")
            .resizable()
            .scaledToFit()
            .frame(width: max(0, width))
            .clipShape(bannerShape)
            .accessibilityLabel("Tìm gói vay phù hợp với bạn")
            .accessibilityIdentifier("home-hero-title")
    }

    private func submitHomeSearch(_ query: String) {
        isSearchFocused = false
        appState.openPackagesFromHome(query: query)
    }

}

private struct HomeHeroBackground: Shape {
    func path(in rect: CGRect) -> Path {
        let shoulder = min(20, rect.height * 0.15)
        let edge = rect.maxY - shoulder

        var path = Path()
        path.move(to: CGPoint(x: rect.minX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX, y: edge))
        path.addQuadCurve(
            to: CGPoint(x: rect.maxX - shoulder, y: rect.maxY),
            control: CGPoint(x: rect.maxX, y: rect.maxY)
        )
        path.addLine(to: CGPoint(x: rect.minX + shoulder, y: rect.maxY))
        path.addQuadCurve(
            to: CGPoint(x: rect.minX, y: edge),
            control: CGPoint(x: rect.minX, y: rect.maxY)
        )
        path.closeSubpath()
        return path
    }
}

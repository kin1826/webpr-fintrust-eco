import SwiftUI

enum BrandColors {
    static let navy = Color(red: 15 / 255, green: 23 / 255, blue: 42 / 255)        // #0F172A
    static let green = Color(red: 4 / 255, green: 120 / 255, blue: 87 / 255)      // #047857
    static let mint = Color(red: 209 / 255, green: 250 / 255, blue: 229 / 255)    // #D1FAE5
    static let background = Color("BrandBackground")
    static let surface = Color(uiColor: .secondarySystemGroupedBackground)
    static let groupedBackground = Color(uiColor: .systemGroupedBackground)
    static let border = Color(uiColor: .separator)

    static let success = Color(red: 4 / 255, green: 120 / 255, blue: 87 / 255)
    static let successSoft = Color(red: 209 / 255, green: 250 / 255, blue: 229 / 255)
    static let warning = Color(red: 180 / 255, green: 83 / 255, blue: 9 / 255)
    static let warningSoft = Color(red: 254 / 255, green: 243 / 255, blue: 199 / 255)
    static let danger = Color(red: 185 / 255, green: 28 / 255, blue: 28 / 255)
    static let dangerSoft = Color(red: 254 / 255, green: 226 / 255, blue: 226 / 255)
    static let info = Color(red: 29 / 255, green: 78 / 255, blue: 216 / 255)
    static let infoSoft = Color(red: 219 / 255, green: 234 / 255, blue: 254 / 255)
    static let neutral = Color(uiColor: .secondaryLabel)
    static let neutralSoft = Color(uiColor: .tertiarySystemFill)
}

enum BrandSpacing {
    static let xxs: CGFloat = 4
    static let xs: CGFloat = 8
    static let sm: CGFloat = 12
    static let md: CGFloat = 16
    static let lg: CGFloat = 24
    static let xl: CGFloat = 32
    static let xxl: CGFloat = 48
}

enum BrandRadius {
    static let sm: CGFloat = 8
    static let md: CGFloat = 12
    static let lg: CGFloat = 16
    static let pill: CGFloat = 999
}


import SwiftUI
import UIKit

enum BrandColors {
    // Core FinTrust Palette (mapped from FINTRUST Global UI Design System)
    static let navy = Color(red: 15 / 255, green: 23 / 255, blue: 42 / 255)          // #0F172A
    static let navySoft = Color(red: 30 / 255, green: 41 / 255, blue: 59 / 255)      // #1E293B
    static let green = Color(red: 4 / 255, green: 120 / 255, blue: 87 / 255)         // #047857
    static let greenDeep = Color(red: 6 / 255, green: 95 / 255, blue: 70 / 255)      // #065F46
    static let mint = Color(red: 209 / 255, green: 250 / 255, blue: 229 / 255)       // #D1FAE5
    static let mintSoft = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 6 / 255, green: 78 / 255, blue: 59 / 255, alpha: 0.28)
            : UIColor(red: 236 / 255, green: 253 / 255, blue: 245 / 255, alpha: 1)   // #ECFDF5
    })

    // Adaptive Surfaces & Canvas
    static let background = Color("BrandBackground")
    static let canvas = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? .systemGroupedBackground
            : UIColor(red: 248 / 255, green: 250 / 255, blue: 252 / 255, alpha: 1)   // #F8FAFC
    })
    static let surface = Color(uiColor: .secondarySystemGroupedBackground)
    static let surfaceMuted = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? .tertiarySystemGroupedBackground
            : UIColor(red: 241 / 255, green: 245 / 255, blue: 249 / 255, alpha: 1)   // #F1F5F9
    })
    static let groupedBackground = Color(uiColor: .systemGroupedBackground)
    static let border = Color(uiColor: .separator)
    static let borderSubtle = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? .separator
            : UIColor(red: 226 / 255, green: 232 / 255, blue: 240 / 255, alpha: 1)   // #E2E8F0
    })
    static let borderStrong = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? .separator
            : UIColor(red: 203 / 255, green: 213 / 255, blue: 225 / 255, alpha: 1)   // #CBD5E1
    })

    // Adaptive Typography Colors
    static let textPrimary = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? .label
            : UIColor(red: 15 / 255, green: 23 / 255, blue: 42 / 255, alpha: 1)      // #0F172A
    })
    static let textSecondary = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? .secondaryLabel
            : UIColor(red: 71 / 255, green: 85 / 255, blue: 105 / 255, alpha: 1)     // #475569
    })
    static let textMuted = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? .tertiaryLabel
            : UIColor(red: 100 / 255, green: 116 / 255, blue: 139 / 255, alpha: 1)   // #64748B
    })

    // Semantic Status Colors
    static let success = Color(red: 4 / 255, green: 120 / 255, blue: 87 / 255)
    static let successSoft = Color(red: 209 / 255, green: 250 / 255, blue: 229 / 255)
    static let successBorder = Color(red: 167 / 255, green: 243 / 255, blue: 208 / 255) // #A7F3D0
    static let warning = Color(red: 180 / 255, green: 83 / 255, blue: 9 / 255)
    static let warningSoft = Color(red: 254 / 255, green: 243 / 255, blue: 199 / 255)
    static let warningBorder = Color(red: 253 / 255, green: 230 / 255, blue: 138 / 255) // #FDE68A
    static let danger = Color(red: 185 / 255, green: 28 / 255, blue: 28 / 255)
    static let dangerSoft = Color(red: 254 / 255, green: 226 / 255, blue: 226 / 255)
    static let dangerBorder = Color(red: 254 / 255, green: 202 / 255, blue: 202 / 255)  // #FECACA
    static let info = Color(red: 29 / 255, green: 78 / 255, blue: 216 / 255)
    static let infoSoft = Color(red: 219 / 255, green: 234 / 255, blue: 254 / 255)
    static let infoBorder = Color(red: 186 / 255, green: 230 / 255, blue: 253 / 255)    // #BAE6FD
    static let neutral = Color(uiColor: .secondaryLabel)
    static let neutralSoft = Color(uiColor: .tertiarySystemFill)
}

enum HomeColors {
    static let canvas = BrandColors.canvas
    static let searchSurface = Color(red: 241 / 255, green: 245 / 255, blue: 249 / 255)
    static let searchPlaceholder = Color(red: 100 / 255, green: 116 / 255, blue: 139 / 255)
    static let navy = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? .label
            : UIColor(red: 20 / 255, green: 38 / 255, blue: 58 / 255, alpha: 1)
    })
    static let emerald = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 114 / 255, green: 218 / 255, blue: 182 / 255, alpha: 1)
            : UIColor(red: 0, green: 102 / 255, blue: 76 / 255, alpha: 1)
    })
    static let emeraldFill = Color(red: 0, green: 102 / 255, blue: 76 / 255)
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
    static let xs: CGFloat = 4
    static let button: CGFloat = 6
    static let card: CGFloat = 8
    static let sm: CGFloat = 8
    static let md: CGFloat = 12
    static let lg: CGFloat = 16
    static let pill: CGFloat = 999
}

import Foundation

enum LocalDemoBorrowerConfigStatus: Sendable, Equatable {
    case loaded([SampleBorrowerTile])
    case missing(String)
    case disabledInRelease
}

/// Loads provisioned Borrower demo accounts strictly in Debug builds from local untracked configuration.
/// Release builds never compile or bundle any demo credentials.
enum LocalDemoBorrowerConfig {
    static func load(
        isPreview: Bool,
        environment: [String: String] = ProcessInfo.processInfo.environment,
        bundle: Bundle = .main
    ) -> LocalDemoBorrowerConfigStatus {
        #if DEBUG
        if environment["FINTRUST_DISABLE_DEBUG_DEMO_CONFIG"] == "1" {
            return .missing(missingConfigMessage)
        }

        if let rawJSON = environment["FINTRUST_DEBUG_DEMO_BORROWERS_JSON"]?.trimmingCharacters(in: .whitespacesAndNewlines),
           !rawJSON.isEmpty,
           let data = rawJSON.data(using: .utf8),
           let decoded = decodeTiles(from: data),
           !decoded.isEmpty {
            return .loaded(decoded)
        }

        if !isPreview {
            if let url = bundle.url(forResource: "LocalDemoBorrowers.debug", withExtension: "json"),
               let data = try? Data(contentsOf: url),
               let decoded = decodeTiles(from: data),
               !decoded.isEmpty {
                return .loaded(decoded)
            }
            return .missing(missingConfigMessage)
        }

        return .loaded(PreviewFixtures.previewSampleBorrowerTiles)
        #else
        return .disabledInRelease
        #endif
    }

    #if DEBUG
    private static let missingConfigMessage =
        "Chưa có cấu hình tài khoản Borrower demo cục bộ (chưa tìm thấy demo-accounts.md hoặc LocalConfig/demo-borrowers.local.json khi build Debug). Vui lòng nhập tay địa chỉ Gmail và mật khẩu FinTrust để đăng nhập."

    private static func decodeTiles(from data: Data) -> [SampleBorrowerTile]? {
        guard let tiles = try? JSONDecoder().decode([SampleBorrowerTile].self, from: data) else {
            return nil
        }
        let valid = tiles.filter { tile in
            let normalizedEmail = V2AuthValidator.normalizedGmail(tile.email)
            let password = tile.password ?? ""
            return V2AuthValidator.isValidGmail(normalizedEmail) && password.count >= 12 && password.count <= 128
        }
        return valid.isEmpty ? nil : valid
    }
    #endif
}

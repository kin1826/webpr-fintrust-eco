import CryptoKit
import Foundation

struct LoanWizardPayload: Codable, Equatable, Sendable {
    var step: LoanApplicationStep
    var profile: LoanProfileDraft
    var amountText: String
    var termText: String
    var payoutAccountId: String
    var requestId: String

    func hasSameInputs(as other: Self) -> Bool {
        profile == other.profile && amountText == other.amountText &&
            termText == other.termText && payoutAccountId == other.payoutAccountId
    }
}

struct LoanWizardVersion: Codable, Sendable {
    var revision: Int
    var data: LoanWizardPayload?
}

struct LoanWizardDraft: Codable, Sendable {
    var version: LoanWizardVersion
    var pending: Bool

    static func key(server: URL, borrower: String, packageVersion: String) -> String {
        let source = Data("\(server.absoluteString)|\(borrower)|\(packageVersion)".utf8)
        return SHA256.hash(data: source).map { String(format: "%02x", $0) }.joined()
    }

    private static func file(for key: String) throws -> URL {
        let base = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                               appropriateFor: nil, create: true)
        return base.appendingPathComponent("LoanWizardDrafts", isDirectory: true)
            .appendingPathComponent(key, isDirectory: false).appendingPathExtension("json")
    }

    static func load(key: String) -> Self? {
        guard let data = try? Data(contentsOf: file(for: key)) else { return nil }
        return try? JSONDecoder().decode(Self.self, from: data)
    }

    func save(key: String) throws {
        let url = try Self.file(for: key)
        var directory = url.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        var attributes = URLResourceValues()
        attributes.isExcludedFromBackup = true
        try directory.setResourceValues(attributes)
        try JSONEncoder().encode(self).write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
}

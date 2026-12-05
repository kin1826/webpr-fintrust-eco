import Foundation
import Security

struct StoredAuthSession: Codable, Sendable, Equatable {
    let token: String
    let expiresAt: String
    let userId: String
    let email: String
}

enum KeychainStoreError: LocalizedError, Equatable {
    case encodingFailed
    case unexpectedStatus(OSStatus)

    var errorDescription: String? {
        switch self {
        case .encodingFailed:
            return "Không thể mã hóa thông tin phiên để lưu vào Keychain."
        case .unexpectedStatus(let status):
            return "Lỗi Keychain (mã \(status))."
        }
    }
}

protocol SessionTokenStoring: Sendable {
    func load() -> StoredAuthSession?
    func save(_ credential: StoredAuthSession) throws
    func clear() throws
}

/// Persists only the current Bearer access token and non-secret session metadata in iOS Keychain.
/// Passwords are never persisted.
final class KeychainSessionStore: SessionTokenStoring, @unchecked Sendable {
    private let service: String
    private let account: String

    init(
        service: String = "vn.fintrust.demo.ios.auth.v2",
        account: String = "currentBorrowerSession"
    ) {
        self.service = service
        self.account = account
    }

    func load() -> StoredAuthSession? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]

        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data else {
            return nil
        }
        return try? JSONDecoder().decode(StoredAuthSession.self, from: data)
    }

    func save(_ credential: StoredAuthSession) throws {
        guard let encoded = try? JSONEncoder().encode(credential) else {
            throw KeychainStoreError.encodingFailed
        }

        let baseQuery: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(baseQuery as CFDictionary)

        var addQuery = baseQuery
        addQuery[kSecValueData as String] = encoded
        addQuery[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly

        let status = SecItemAdd(addQuery as CFDictionary, nil)
        guard status == errSecSuccess else {
            throw KeychainStoreError.unexpectedStatus(status)
        }
    }

    func clear() throws {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            throw KeychainStoreError.unexpectedStatus(status)
        }
    }
}

/// Deterministic in-memory token store for Preview mode and unit tests that mock auth transitions cleanly.
final class InMemorySessionStore: SessionTokenStoring, @unchecked Sendable {
    private let lock = NSLock()
    private var current: StoredAuthSession?

    init(initial: StoredAuthSession? = nil) {
        self.current = initial
    }

    func load() -> StoredAuthSession? {
        lock.lock()
        defer { lock.unlock() }
        return current
    }

    func save(_ credential: StoredAuthSession) throws {
        lock.lock()
        defer { lock.unlock() }
        current = credential
    }

    func clear() throws {
        lock.lock()
        defer { lock.unlock() }
        current = nil
    }
}

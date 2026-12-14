import Foundation

struct DemoAPI: Sendable {
    let baseURL: URL
    private let session: URLSession

    static func defaultBaseURL() -> URL {
        if let raw = ProcessInfo.processInfo.environment["FINTRUST_API_BASE_URL"]?
            .trimmingCharacters(in: .whitespacesAndNewlines),
           !raw.isEmpty {
            let normalized = raw.hasSuffix("/") ? raw : raw + "/"
            if let custom = URL(string: normalized) {
                return custom
            }
        }
        return URL(string: "http://127.0.0.1:4427/api/v2/")!
    }

    init(
        baseURL: URL = DemoAPI.defaultBaseURL(),
        session: URLSession = .shared
    ) {
        self.baseURL = baseURL
        self.session = session
    }

    struct Identity: Decodable, Sendable {
        let userId: String
        let displayName: String
        let role: String
        let orgId: String?
    }

    struct SessionResponse: Decodable, Sendable {
        let token: String
        let session: Identity
    }

    struct EmptyResponse: Decodable, Sendable {}

    private struct APIError: Decodable {
        let code: FinTrustErrorCode
        let message: String
        let fieldErrors: [String: String]?
    }

    private struct Envelope<Value: Decodable>: Decodable {
        let ok: Bool
        let data: Value?
        let error: APIError?
    }

    func request<Value: Decodable>(
        _ path: String,
        method: String = "GET",
        token: String? = nil,
        headers: [String: String] = [:],
        body: [String: Any]? = nil,
        timeout: TimeInterval = 8
    ) async -> Result<Value, FinTrustAppError> {
        let result: Result<Value?, FinTrustAppError> = await requestOptional(
            path,
            method: method,
            token: token,
            headers: headers,
            body: body,
            timeout: timeout
        )
        switch result {
        case .success(let value):
            if let value {
                return .success(value)
            }
            if let empty = EmptyResponse() as? Value {
                return .success(empty)
            }
            return .failure(FinTrustAppError(
                code: .storageError,
                message: "API FinTrust trả về dữ liệu chưa đầy đủ."
            ))
        case .failure(let error):
            return .failure(error)
        }
    }

    func requestOptional<Value: Decodable>(
        _ path: String,
        method: String = "GET",
        token: String? = nil,
        headers: [String: String] = [:],
        body: [String: Any]? = nil,
        timeout: TimeInterval = 8
    ) async -> Result<Value?, FinTrustAppError> {
        guard let url = URL(string: path, relativeTo: baseURL) else {
            return .failure(FinTrustAppError(code: .validation, message: "Địa chỉ máy chủ không hợp lệ."))
        }

        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        for (headerKey, headerValue) in headers {
            request.setValue(headerValue, forHTTPHeaderField: headerKey)
        }

        var capturedStatusCode: Int?
        do {
            if let body {
                request.httpBody = try JSONSerialization.data(withJSONObject: body)
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            }

            let (data, response) = try await session.data(for: request)
            capturedStatusCode = (response as? HTTPURLResponse)?.statusCode
            let envelope = try JSONDecoder().decode(Envelope<Value>.self, from: data)
            if envelope.ok {
                return .success(envelope.data)
            }
            if let error = envelope.error {
                return .failure(FinTrustAppError(
                    code: error.code, message: error.message, fieldErrors: error.fieldErrors ?? [:]
                ))
            }
        } catch is URLError {
            return .failure(FinTrustAppError(
                code: .networkUnavailable, message: "Không kết nối được máy chủ FinTrust. Vui lòng kiểm tra kết nối và thử lại."
            ))
        } catch {
            if let status = capturedStatusCode {
                switch status {
                case 401:
                    return .failure(FinTrustAppError(code: .unauthenticated, message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn."))
                case 403:
                    return .failure(FinTrustAppError(code: .forbidden, message: "Tài khoản không có quyền truy cập thao tác này."))
                case 404:
                    return .failure(FinTrustAppError(code: .notFound, message: "Tính năng hiện chưa khả dụng."))
                case 429:
                    return .failure(FinTrustAppError(code: .rateLimited, message: "Thao tác quá nhanh, vui lòng thử lại sau ít phút."))
                case 500...:
                    return .failure(FinTrustAppError(code: .temporarilyUnavailable, message: "Dịch vụ FinTrust tạm thời chưa sẵn sàng."))
                default:
                    break
                }
            }
            return .failure(FinTrustAppError(code: .storageError, message: "Không đọc được dữ liệu từ API FinTrust."))
        }
        return .failure(FinTrustAppError(code: .storageError, message: "API FinTrust trả về dữ liệu chưa đầy đủ."))
    }

    func requestBinary(
        _ path: String,
        token: String? = nil,
        accept: String = "application/pdf"
    ) async -> Result<Data, FinTrustAppError> {
        guard let url = URL(string: path, relativeTo: baseURL) else {
            return .failure(FinTrustAppError(code: .validation, message: "Địa chỉ máy chủ không hợp lệ."))
        }

        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.httpMethod = "GET"
        request.setValue(accept, forHTTPHeaderField: "Accept")
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }

        do {
            let (data, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse else {
                return .failure(FinTrustAppError(code: .storageError, message: "Không nhận được phản hồi hợp lệ từ máy chủ."))
            }
            if (200...299).contains(http.statusCode), !data.isEmpty {
                return .success(data)
            }
            if let envelope = try? JSONDecoder().decode(Envelope<EmptyResponse>.self, from: data),
               let error = envelope.error {
                return .failure(FinTrustAppError(
                    code: error.code,
                    message: error.message,
                    fieldErrors: error.fieldErrors ?? [:]
                ))
            }
            switch http.statusCode {
            case 401:
                return .failure(FinTrustAppError(code: .unauthenticated, message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn."))
            case 403:
                return .failure(FinTrustAppError(code: .forbidden, message: "Bạn không có quyền tải tài liệu này."))
            case 404:
                return .failure(FinTrustAppError(code: .notFound, message: "Hồ sơ này chưa có bản PDF giấy đề nghị vay vốn."))
            default:
                return .failure(FinTrustAppError(code: .temporarilyUnavailable, message: "Không thể tải PDF lúc này. Vui lòng thử lại."))
            }
        } catch is URLError {
            return .failure(FinTrustAppError(
                code: .networkUnavailable,
                message: "Không kết nối được máy chủ FinTrust. Vui lòng kiểm tra kết nối và thử lại."
            ))
        } catch {
            return .failure(FinTrustAppError(code: .storageError, message: "Không đọc được tệp PDF từ máy chủ."))
        }
    }
}

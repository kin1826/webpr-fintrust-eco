import Foundation

struct DemoAPI {
    private let baseURL = URL(string: "http://127.0.0.1:4010/api/v1/")!

    struct Identity: Decodable {
        let userId: String
        let displayName: String
        let role: String
        let orgId: String?
    }

    struct SessionResponse: Decodable {
        let token: String
        let session: Identity
    }

    struct EmptyResponse: Decodable {}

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
        body: [String: Any]? = nil
    ) async -> Result<Value, FinTrustAppError> {
        guard let url = URL(string: path, relativeTo: baseURL) else {
            return .failure(FinTrustAppError(code: .validation, message: "Địa chỉ API demo không hợp lệ."))
        }

        var request = URLRequest(url: url, timeoutInterval: 8)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }

        do {
            if let body {
                request.httpBody = try JSONSerialization.data(withJSONObject: body)
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            }

            let (data, _) = try await URLSession.shared.data(for: request)
            let envelope = try JSONDecoder().decode(Envelope<Value>.self, from: data)
            if envelope.ok, let value = envelope.data { return .success(value) }
            if envelope.ok, let value = EmptyResponse() as? Value { return .success(value) }
            if let error = envelope.error {
                return .failure(FinTrustAppError(
                    code: error.code, message: error.message, fieldErrors: error.fieldErrors ?? [:]
                ))
            }
        } catch is URLError {
            return .failure(FinTrustAppError(
                code: .networkUnavailable, message: "Không kết nối được API FinTrust trên máy Mac. Kiểm tra máy chủ demo rồi thử lại."
            ))
        } catch {
            return .failure(FinTrustAppError(code: .storageError, message: "Không đọc được dữ liệu từ API FinTrust."))
        }
        return .failure(FinTrustAppError(code: .storageError, message: "API FinTrust trả về dữ liệu chưa đầy đủ."))
    }
}

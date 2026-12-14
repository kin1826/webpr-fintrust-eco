import Foundation
import Testing
@testable import FinTrust

struct LookupRequestTests {
    @Test
    func distinguishesConsentAndSecondRound() throws {
        let base = """
        {
            "id":"lookup-1","applicationId":"application-1","bankName":"Ngân hàng mẫu",
            "mode":"AUTOMATIC","scopes":["DEBT"],"purpose":"Xác minh nghĩa vụ trả nợ",
            "createdAt":"2026-12-13T10:00:00Z","expiresAt":"2026-12-13T10:15:00Z",
            "addedFields":["paymentHistory"],
            "status":"AWAITING_CONSENT","consentStatus":"PENDING",
            "rounds":[{"round":1,"fts":84,"outcome":"CONTRACT_PASS"}]
        }
        """
        let decoder = JSONDecoder()
        let waiting = try decoder.decode(LookupRequest.self, from: Data(base.utf8))
        #expect(waiting.needsConsent)
        #expect(!waiting.canRevoke)
        #expect(waiting.rounds.first?.fts == 84)
        #expect(LookupRequest.scopeLabel(waiting.addedFields[0]) == "Lịch sử thanh toán")

        let completing = base.replacingOccurrences(of: "AWAITING_CONSENT", with: "COMPLETED")
            .replacingOccurrences(of: "PENDING", with: "GRANTED")
        let processing = try decoder.decode(LookupRequest.self, from: Data(completing.utf8))
        #expect(processing.canRevoke)
        #expect(processing.isProcessing)

        let completed = completing.replacingOccurrences(of: "\"outcome\":\"CONTRACT_PASS\"}]",
            with: "\"outcome\":\"CONTRACT_PASS\"},{\"round\":2,\"fts\":66,\"outcome\":\"CONTRACT_FAIL\"}]")
        let result = try decoder.decode(LookupRequest.self, from: Data(completed.utf8))
        #expect(!result.isProcessing)
        #expect(result.rounds.last?.outcomeLabel == "Chưa đạt điều kiện")
    }
}

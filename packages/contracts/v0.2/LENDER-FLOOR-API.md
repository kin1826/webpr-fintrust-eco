# API v2 · Gợi ý và xác nhận điểm sàn của đối tác

Hợp đồng `fintrust-lender-floor-v1`. Thao tác quản lý gói dùng Bearer token `LENDER_OWNER` hoặc `LENDER_MANAGER` của tổ chức đang hoạt động. Mọi path có tiền tố `/api/v2`.

## Gợi ý

`POST /lender/fts-floor/suggestions` trả HTTP 200. Request chỉ chứa thông tin gói. `productType` và `conditions` có thể bỏ qua hoặc gửi `null`.

```json
{
  "name": "Vay tiêu dùng",
  "productType": "Tín chấp",
  "minAmountVnd": 10000000,
  "maxAmountVnd": 100000000,
  "minTermMonths": 6,
  "maxTermMonths": 24,
  "annualInterestPct": 12,
  "repaymentMethod": "EQUAL_PRINCIPAL",
  "conditions": "Thu nhập ổn định"
}
```

Ví dụ response:

```json
{
  "ok": true,
  "data": {
    "suggestedMinFts": 55,
    "reason": "Gợi ý mô phỏng dựa trên hạn mức tối đa, kỳ hạn tối đa và lãi suất của gói.",
    "source": "DEMO_FALLBACK",
    "suggestionFingerprint": "290cbdaccc9a37c2a28c1a9415091d2842bf514c7cebd85f562d1d982b35972f"
  }
}
```

`source` là `AI_PROVIDER` hoặc `DEMO_FALLBACK`. Web hiển thị **Gợi ý mô phỏng** khi nhận fallback. `reason` là văn bản ngắn, hiển thị như chữ thường. Server chỉ gửi các trường request đã chuẩn hóa đến nhà cung cấp và kiểm `suggestedMinFts` là số nguyên 0–100. Lỗi dịch vụ trả 503 `FTS_SUGGESTION_UNAVAILABLE`; form vẫn cho nhập tay.

## Lưu và công bố

`POST /lender/package-versions` dùng DTO gói ở trên, thêm `packageId` (UUID hoặc `null` để tạo gói mới), và giữ header `Idempotency-Key`. Các trường điểm sàn tùy chọn:

```json
{
  "minFts": 70,
  "floorConfirmed": true,
  "suggestionFingerprint": "290cbdaccc9a37c2a28c1a9415091d2842bf514c7cebd85f562d1d982b35972f"
}
```

Web cho sửa gợi ý. Sau khi người có quyền xác nhận, gửi `minFts` đã chọn và `floorConfirmed: true`. Gửi fingerprint do API trả nếu sử dụng gợi ý cho thông số hiện tại. Khi đổi thông số gói, yêu cầu xác nhận lại và lấy fingerprint mới nếu dùng lại chức năng gợi ý. Nhập tay gửi ngưỡng và xác nhận, bỏ fingerprint. Body cũ hoặc `minFts: null` giữ gói không có điểm sàn.

`POST /lender/package-versions/{id}/publish` giữ cách gọi hiện có. Gói đã công bố giữ đúng ngưỡng của phiên bản. `GET /lender/package-versions`, `GET /public/packages` và `GET /public/packages/{id}` trả thêm `minFts` (số nguyên hoặc `null`), `productType` và `conditions`. Thay đổi ngưỡng sau công bố đi qua phiên bản mới.

## Lỗi và nộp hồ sơ

| HTTP | Mã | Điều kiện |
| --- | --- | --- |
| 401 / 403 | `UNAUTHENTICATED` / `FORBIDDEN` | Phiên hoặc quyền quản lý gói không phù hợp |
| 409 | `FTS_SUGGESTION_STALE` | Fingerprint thuộc bộ thông số gói khác |
| 422 | `VALIDATION` | Thông số sai hoặc ngưỡng được gửi mà thiếu xác nhận |
| 422 | `PRECONDITION_FAILED` | Người vay thiếu điểm còn hiệu lực từ snapshot của tài khoản nhận hoặc dữ liệu chưa đủ |
| 503 | `FTS_SUGGESTION_UNAVAILABLE` | Chưa cấu hình hoặc lỗi nhà cung cấp. Có thể nhập tay. |

`POST /borrower/applications` dùng điểm đã lưu từ snapshot còn consent của chính người vay và tài khoản nhận đã chọn. Điểm dưới sàn vẫn vào hàng chờ FinTrust xét duyệt thủ công nếu đủ điều kiện nộp. Nộp thành công giữ assessment, phiên bản gói và kết quả đối chiếu, kể cả khi hủy liên kết sau đó. Với gói không có sàn, điều kiện tương thích của tài khoản demo cũ vẫn được hỗ trợ.

[DTO hồ sơ và ví dụ điểm dưới sàn](FLOOR-MANUAL-REVIEW.md).

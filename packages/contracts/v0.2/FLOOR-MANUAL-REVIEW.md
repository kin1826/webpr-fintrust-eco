# API v2 · Xét duyệt thủ công với hồ sơ dưới sàn FHS

Phiên bản bàn giao `fintrust-floor-manual-review-v1`. `POST /api/v2/borrower/applications` trả HTTP 201 khi điểm FHS hợp lệ và hồ sơ đủ điều kiện nộp, kể cả khi dưới sàn của phiên bản gói. Hồ sơ vào trạng thái `WAITING_FINTRUST_ADMIN` và chỉ chuyển sang chờ ngân hàng khi Admin có scope đã xem PDF hiện hành và quyết định phê duyệt. Luồng hiện có áp dụng cho cả ca dưới sàn, đạt sàn và gói không đặt sàn.

DTO hồ sơ thêm `fhsFloorAssessment`, gồm điểm thực tế `score`, điểm sàn `minFhs` và cờ `outcome`. `BELOW_FLOOR` ứng với điểm thấp hơn sàn. `MEETS_FLOOR` áp dụng khi điểm bằng hoặc cao hơn sàn. `NO_FLOOR` có `minFhs: null`. Các giá trị được khóa khi nộp. Khi tính lại điểm hoặc liên kết nguồn khác, hồ sơ đã nộp giữ nguyên kết quả đối chiếu.

Người vay đọc trường này qua response nộp hồ sơ, danh sách và chi tiết của mình. FinTrust Admin có scope và Owner/Manager của đúng tổ chức đọc trong DTO hồ sơ của các route xét duyệt hiện có. `fhsFloorAssessment` là `null` cho Staff, bản nháp và hồ sơ lịch sử thiếu điểm tại lần nộp. Admin ngoài scope tiếp tục nhận DTO trạng thái rút gọn.

Ví dụ response của `POST /api/v2/borrower/applications` khi điểm 32 và sàn 70.

```json
{
  "ok": true,
  "data": {
    "id": "39837f04-e9ae-47f4-9933-5413918286cb",
    "organizationId": "500a8f08-c09f-47b4-bf4e-7f6f2c785be2",
    "packageId": "a7297615-0123-4d1a-b777-60e7a706f064",
    "packageVersionId": "8ce695f6-f230-4f73-9104-9e41c1a4aeb7",
    "amountVnd": 10000000,
    "termMonths": 12,
    "status": "WAITING_FINTRUST_ADMIN",
    "submittedAt": "2026-12-10T03:00:00.000Z",
    "publicReason": null,
    "assignedMemberId": null,
    "fhsFloorAssessment": {"score": 32, "minFhs": 70, "outcome": "BELOW_FLOOR"}
  }
}
```

Điểm chưa có, thiếu dữ liệu hoặc snapshot không còn hiệu lực vẫn chặn nộp với 422 `PRECONDITION_FAILED`. Retry cùng body và `Idempotency-Key` trả lại cùng mã hồ sơ và kết quả nộp. Yêu cầu trùng với một key khác vẫn trả 409 `CONFLICT`.

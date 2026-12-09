# API v2 · Điểm sức khỏe tài chính mô phỏng

Hợp đồng `fintrust-score-v1`. Cả hai route dùng Bearer token `BORROWER` và tiền tố `/api/v2`. `GET /borrower/score` chỉ đọc. `POST /borrower/score/calculate` nhận body rỗng hoặc `{}` và chạy model `FHS-DEMO-5-V1` trên snapshot đang có consent của người vay. POST trả lại kết quả đã lưu cho cùng snapshot/model, kể cả khi retry hoặc gửi đồng thời.

```json
{
  "ok": true,
  "data": {
    "readiness": "READY",
    "score": 84,
    "band": "FAIR",
    "snapshotId": "ecffe5e1-e910-4edb-9ca7-738ba81961ba",
    "modelVersion": "FHS-DEMO-5-V1",
    "assessmentId": "343a835a-14c6-4dc5-a983-2b8c1ac6b82f",
    "assessedAt": "2026-12-09T15:10:00.000Z",
    "engineSource": "soroban-local"
  }
}
```

| `readiness` | Ý nghĩa |
| --- | --- |
| `NOT_LINKED` | Chưa có nguồn đang hiệu lực. Các trường điểm, model và snapshot là `null`. |
| `PENDING` | Đã có `snapshotId` và `modelVersion`. Các trường điểm và assessment là `null` cho tới sau khi người vay bấm tính. |
| `READY` | `score` là số nguyên 0–100. `band` là `GOOD` (Tốt, 85–100), `FAIR` (Khá, 70–84), `AVERAGE` (Trung bình, 50–69) hoặc `POOR` (Xấu, 0–49). |
| `INSUFFICIENT_DATA` | Thiếu trường chuẩn hoặc thu nhập bằng 0. Điểm và band là `null`. Kết quả đã lưu có assessment, timestamp và engine. |

`engineSource` là `soroban-local` khi thực thi WASM cục bộ, `backend-local` khi runtime được cấu hình dùng thuật toán số nguyên Backend, hoặc `null` trước khi tính. Tài khoản fixture cũ còn dùng luồng Phase 05 có thể nhận điểm fixture hoặc `INSUFFICIENT_DATA` với engine/model/snapshot/assessment là `null`. Soroban local chạy mô phỏng và không phát sinh giao dịch Stellar.

POST trả 422 `PRECONDITION_FAILED` khi CCCD chưa xác minh hoặc không có liên kết có hiệu lực, 422 `SCORE_INPUT_INVALID` khi ba trường nợ mâu thuẫn, 422 `VALIDATION` khi body có trường, và 503 `SCORE_ENGINE_UNAVAILABLE` khi runner lỗi/hết hạn. API dùng envelope lỗi chung và trả 401/403 cho phiên đăng nhập/vai trò không phù hợp. Sau khi hủy hoặc hết consent, GET trở về `NOT_LINKED`, còn hồ sơ vay đã nộp giữ kết quả đã dùng.

Dữ liệu smoke gồm BIDV `0000000001` → 84, BIDV `0000000003` → 32 và OCB `0000000005` → `INSUFFICIENT_DATA`. [Hợp đồng liên kết](BANK-LINK-API.md).

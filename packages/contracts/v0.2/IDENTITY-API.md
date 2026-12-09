# FinTrust v2 · Hồ sơ và xác minh căn cước mô phỏng

Phiên bản bàn giao `fintrust-identity-v1`. Mọi đường dẫn bên dưới có tiền tố `/api/v2`, dùng `Authorization: Bearer <accessToken>` của tài khoản `BORROWER`. Request có body dùng `Content-Type: application/json`. Thành công trả HTTP 200 và envelope `{"ok":true,"data":…}`.

## Hồ sơ cá nhân

| Method và path | Request | `data` |
|---|---|---|
| `GET /borrower/profile` | — | Profile |
| `PUT /borrower/profile` | Object đủ bốn trường bên dưới | Profile đã lưu |

Ví dụ body của PUT:

```json
{
  "fullName": "Nguyễn Minh An",
  "dateOfBirth": "1995-04-21",
  "phone": "090 123 4567",
  "occupationSummary": "Nhân viên văn phòng"
}
```

Ví dụ response:

```json
{
  "ok": true,
  "data": {
    "fullName": "Nguyễn Minh An",
    "dateOfBirth": "1995-04-21",
    "phone": "+84901234567",
    "occupationSummary": "Nhân viên văn phòng",
    "profileVersion": 1
  }
}
```

Trước lần lưu đầu, bốn trường trả `null`, `profileVersion` là `0`. PUT nhận đúng bốn trường kiểu chuỗi. Backend bỏ khoảng trắng đầu/cuối, chuẩn hóa Unicode NFC cho họ tên và nghề nghiệp. Họ tên dài 1–120, nghề nghiệp dài 1–240 (đơn vị UTF-16). Ngày sinh là ngày lịch hợp lệ từ `0001-01-01` đến ngày hiện tại tại Việt Nam, theo định dạng `YYYY-MM-DD`. Số di động Việt Nam nhận đầu `0`, `84` hoặc `+84`, cho phép dấu cách, dấu chấm và dấu gạch ngang giữa các chữ số, và lưu dạng `+84` theo sau 9 chữ số (đầu 3, 5, 7, 8 hoặc 9).

`profileVersion` tăng khi ít nhất một giá trị chuẩn hóa thay đổi. Gửi lại cùng dữ liệu giữ nguyên phiên bản. Lưu hồ sơ lần đầu hoặc đổi họ tên/ngày sinh đưa xác minh về `UNVERIFIED` và làm mất hiệu lực phiên cũ. Đổi điện thoại hoặc nghề nghiệp giữ hiệu lực phiên và kết quả xác minh hiện tại.

## Phiên xác minh

| Method và path | Request | `data` |
|---|---|---|
| `GET /borrower/identity/status` | — | `{identityStatus, verifiedAt, session}` |
| `POST /borrower/identity/sessions` | `{"profileVersion":1}` | Session |
| `GET /borrower/identity/sessions/{id}` | — | Session thuộc tài khoản |
| `PUT /borrower/identity/sessions/{id}/captures/{side}` | `{"captured":true}` | Session cập nhật |
| `POST /borrower/identity/sessions/{id}/complete` | `{"confirmed":true}` | Session đã hoàn tất |
| `POST /borrower/identity/sessions/{id}/cancel` | Body rỗng hoặc `{}` | Session đã hủy |

`identityStatus` là `UNVERIFIED`, `VERIFIED` hoặc `RETRY_REQUIRED` (trạng thái demo cũ). `verifiedAt` là thời điểm ISO 8601 hoặc `null`. `session` ưu tiên lần xác minh đã hoàn tất gần nhất cho thông tin định danh hiện tại. Nếu chưa hoàn tất lần nào, trả phiên đang chờ còn hiệu lực hoặc `null`. Đọc endpoint status sau khi đăng nhập để khôi phục màn Tài khoản.

Tạo phiên yêu cầu đã lưu hồ sơ và gửi phiên bản hiện tại. Endpoint dùng lại phiên đang chờ còn hiệu lực hoặc tạo phiên mới, kể cả khi thông tin hiện tại đã được xác minh. Phiên chờ hết hạn sau 30 phút kể từ lúc tạo. Phiên đã hoàn tất vẫn đọc được và có thể gửi lại complete với cùng xác nhận. Sau khi hủy, hết hạn hoặc đổi họ tên/ngày sinh, iOS gọi tạo phiên mới. `{id}` là UUID. `{side}` nhận `front` hoặc `back`. Có thể ghi lại mỗi mặt khi phiên đang chờ, theo bất kỳ thứ tự nào. iOS gửi cờ xác nhận thao tác chụp và giữ ảnh mẫu tạm trên thiết bị.

Ví dụ Session sau khi đủ hai mặt:

```json
{
  "ok": true,
  "data": {
    "id": "b0febd42-f735-45b9-b9c8-f542f8cb62bb",
    "profileVersion": 1,
    "status": "PENDING",
    "frontCaptured": true,
    "backCaptured": true,
    "preview": {
      "fullName": "Nguyễn Minh An",
      "dateOfBirth": "1995-04-21",
      "sampleIdentityNumber": "040123456789"
    },
    "expiresAt": "2026-12-09T14:30:00.000Z",
    "verifiedAt": null
  }
}
```

Phiên mới có hai cờ `false` và `preview: null`. Preview xuất hiện khi đủ hai mặt và giữ theo phiên đã tạo. `sampleIdentityNumber` là chuỗi 12 chữ số bắt đầu bằng `04`, ổn định cho mỗi người vay trong môi trường demo. Giá trị trên chỉ minh họa. iOS hiển thị nhãn **Xác minh mô phỏng**.

`status` nhận `PENDING`, `VERIFIED`, `CANCELLED`, `EXPIRED`, `STALE`. GET theo ID trả cả phiên đã đóng để iOS phân biệt nguyên nhân. `preview` là `null` cho phiên hủy, hết hạn hoặc lỗi thời. Complete yêu cầu hai mặt và `confirmed: true`, sau đó trả `VERIFIED` cùng `verifiedAt` ISO 8601 và lưu trạng thái người vay. Hủy có thể gửi lại an toàn khi phiên đã hủy. POST cũ `/borrower/identity/verify` trả `409 INVALID_STATE` với tài khoản mới hoặc đã lưu hồ sơ qua API này.

## Lỗi

```json
{
  "ok": false,
  "error": {
    "code": "PROFILE_VERSION_STALE",
    "message": "Hồ sơ đã thay đổi. Hãy đọc lại hồ sơ và tạo phiên mới."
  }
}
```

| HTTP | `error.code` | Điều kiện |
|---|---|---|
| 401 | `UNAUTHENTICATED` | Thiếu token hoặc phiên đăng nhập hết hiệu lực |
| 403 | `FORBIDDEN` | Tài khoản không có vai trò người vay |
| 404 | `NOT_FOUND` | ID sai, không tồn tại hoặc thuộc người vay khác |
| 409 | `PROFILE_VERSION_STALE` | Phiên bản tạo phiên cũ hoặc họ tên/ngày sinh đổi từ lúc tạo |
| 409 | `IDENTITY_SESSION_EXPIRED` | Phiên chờ đã hết hạn |
| 409 | `INVALID_STATE` | Thao tác trên phiên đã hủy/hoàn tất hoặc gọi endpoint xác minh cũ |
| 422 | `VALIDATION` | Body hoặc giá trị trường sai, kể cả `captured` / `confirmed` khác `true` |
| 422 | `PRECONDITION_FAILED` | Chưa lưu hồ sơ hoặc hoàn tất khi chưa đủ hai mặt |
| 429 | `RATE_LIMITED` | Nhà cung cấp xác thực giới hạn tần suất |
| 503 | `TEMPORARILY_UNAVAILABLE` | Dịch vụ hoặc nhà cung cấp xác thực tạm thời không sẵn sàng |

Ví dụ body không đủ hai mặt khi complete:

```json
{"ok":false,"error":{"code":"PRECONDITION_FAILED","message":"Cần ghi nhận cả hai mặt căn cước trước khi xác nhận."}}
```

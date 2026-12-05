# Phase 04 · Contract READY cho Web và iOS

Version `fintrust-v0.2-phase04.1`. Dùng [OpenAPI](openapi.yaml) và [fixture Phase 04](phase04.fixture.json) để dựng UI. Prefix `/api/v2`. Các route Auth và xác minh tổ chức giữ nguyên wire format.

| Route | Quyền và ý nghĩa |
|---|---|
| GET `/lender/members` | Owner/Manager đọc thành viên trong tenant ACTIVE |
| GET/POST `/lender/invitations` | Owner xem/gửi lời mời Manager/Staff trong tenant ACTIVE. POST trả token demo chia sẻ riêng, danh sách không trả token |
| POST `/lender/invitations/accept` | Nhận token, credentials Gmail + mật khẩu và displayName. Chỉ đúng Gmail được mời. Mời có hạn 7 ngày và dùng một lần. Sau khi nhận thành công, gọi login riêng |
| PATCH `/lender/members/{id}` | Owner dùng member ID để đổi Manager/Staff hoặc thu hồi. Token hiện tại của người bị thu hồi mất hiệu lực |
| GET/POST `/lender/package-versions` | Owner/Manager xem phiên bản hoặc tạo DRAFT trong tenant ACTIVE. `packageId: null` tạo gói mới, ID có sẵn tạo version mới |
| POST `/lender/package-versions/{id}/publish` | Owner/Manager dùng version ID. Publish một lần, bản cũ chuyển SUPERSEDED. Nội dung đã publish bất biến |
| GET `/public/packages`, `/public/packages/{id}` | Guest/Borrower. Chỉ bản published còn hiệu lực của tenant ACTIVE. Lookup bằng package ID ổn định. `packageVersionId` chỉ bản đang công bố |

Public list hỗ trợ `q` tìm theo chuỗi con trong tên gói/tổ chức, không phân biệt hoa thường. Các filter kết hợp AND. `organizationId` lọc theo tenant, `amountVnd` và `termMonths` phải nằm trong khoảng bao gồm hai đầu, `maxAnnualInterestPct` là lãi tối đa. Kết quả rỗng trả `data: []`. Tiền là số nguyên VND, kỳ hạn là số nguyên tháng, `annualInterestPct` là phần trăm năm (12.5 nghĩa là 12,5%/năm). Tạo nháp bắt buộc gửi tên, hai đầu khoảng tiền và tháng, lãi và phương thức trả.

Các mutation Phase 04 cần `Idempotency-Key` (1–120 ký tự). Cùng phạm vi, key và payload hợp lệ trả kết quả cũ. Đổi payload cùng key trả 409. Publish cùng phiên bản đang published bằng key khác vẫn trả cùng gói, không publish lần nữa. Nhận lời mời đã dùng bằng key khác trả 409. Client dùng `{ok,data}` hoặc `{ok:false,error:{code,message}}`. Mã lỗi gồm 401 UNAUTHENTICATED, 403 FORBIDDEN, 404 NOT_FOUND (resource ngoài phạm vi hoặc gói không công khai), 409 CONFLICT / INVALID_STATE / IDEMPOTENCY_CONFLICT và 422 VALIDATION. API có thể trả 429 hoặc 503 khi Auth giới hạn hoặc tạm gián đoạn.

Để chạy phát lời mời, cấu hình riêng `FINTRUST_INVITATION_SECRET` (ít nhất 32 byte ngẫu nhiên) cho API backend. Dùng cùng khóa trên các instance và giữ ổn định trong thời gian lời mời còn hiệu lực. DB lưu hash token. Dùng cổng localhost riêng và DB tạm khi kiểm thử; deploy Supabase demo do Leader thực hiện.

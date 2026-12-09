# FinTrust — demo từ đăng ký đến giải ngân mô phỏng

Đề xuất mở phase mới từ `develop` tại `c76c815`. Bản hiện tại đã có danh mục gói, FHS mẫu, tạo và tiếp nhận hồ sơ, phân công và tiến độ nội bộ. API Staff đã có. UI Staff và quyết định cho vay, bàn giao giải ngân thuộc phần cần hoàn thiện. Lệnh mở phase và thay đổi Supabase được duyệt riêng.

## Vai trò và luồng nghiệp vụ

1. **Công ty cho vay** đăng ký tài khoản Owner và gửi hồ sơ tổ chức. Admin FinTrust kích hoạt tổ chức demo. Owner mời Staff, người được mời xác nhận theo luồng demo, Owner hoặc Manager thêm và công bố gói vay. Ở demo, ngân hàng là một tổ chức cho vay trong Lender Web. Web mới tận dụng API Staff đã nghiệm thu.
2. **Người vay** đăng ký và đăng nhập trên iOS. Xác minh danh tính bằng thẻ demo có nhãn mô phỏng, dùng mã như `ID-DEMO-001`. Có trường hợp đạt và cần thử lại. Người vay hoàn thiện hồ sơ cá nhân và xem danh mục, điều khoản, khoản trả ước tính trên trang chủ app. Đăng nhập và xác minh danh tính là hai trạng thái riêng. Chỉ lưu kết quả xác minh, mã tham chiếu mẫu và mốc thời gian.
3. **Khi muốn nộp hồ sơ vay**, người vay cần xác minh thành công và liên kết một tài khoản ngân hàng demo đang hoạt động. Trước liên kết, hiển thị phạm vi chia sẻ dữ liệu, mục đích và xác nhận đồng ý. Copy đề xuất: “Hãy chọn tài khoản chính mà bạn thường nhận thu nhập qua. Nếu lịch sử giao dịch đầy đủ hơn, kết quả đánh giá có thể thuận lợi hơn.” Tài khoản được đánh dấu chính không tự cộng điểm. Có thể xem gói trước khi liên kết.
4. **FinTrust** dùng hồ sơ giao dịch và tín dụng giả lập để tạo điểm tổng FHS và các thành phần như dòng tiền, nghĩa vụ nợ, lịch sử trả nợ và độ đầy đủ dữ liệu. Người vay chỉ nhận điểm tổng và trạng thái sẵn sàng của dữ liệu. Điểm thành phần và kết quả phân tích đi qua endpoint riêng, chỉ dành cho FinTrust Admin có quyền và người đánh giá của đúng tổ chức xử lý hồ sơ. Fixture có ít nhất hai người vay với kết quả khác nhau. Tránh dùng giấy tờ thật, sinh trắc học, thông tin đăng nhập ngân hàng, dữ liệu CIC hoặc dữ liệu khách hàng.
5. **Người vay nộp hồ sơ.** API khóa điều khoản gói, phiên bản dữ liệu và mã tài khoản nhận tiền. AI mô phỏng tạo một báo cáo có phiên bản cho hồ sơ. Khi báo cáo sẵn sàng, hệ thống thông báo song song cho **Admin FinTrust** và **ngân hàng của gói vay**. Cả hai xem cùng phiên bản báo cáo, có điểm thành phần và nhận xét theo quyền.
6. **Admin FinTrust duyệt thủ công.** Admin xem báo cáo rồi bấm duyệt, từ chối hoặc yêu cầu bổ sung, kèm lý do. Backend ghi người duyệt và thời điểm. AI chỉ cung cấp báo cáo. Quyết định không phụ thuộc bước ngân hàng gửi nhận xét. App hiển thị kết quả phù hợp theo trạng thái hồ sơ.
7. **Ngân hàng xác nhận hoặc từ chối giải ngân.** Sau khi Admin FinTrust duyệt, người có quyền giải ngân của ngân hàng nhận thông báo và chọn **Đồng ý giải ngân mô phỏng** hoặc **Từ chối giải ngân**, có lý do. Nếu từ chối, hệ thống thông báo người vay và Admin, giữ nguyên quyết định FinTrust trong lịch sử và không tạo bút toán. Nếu đồng ý, tạo một bút toán demo cho đúng tài khoản đã khóa theo hồ sơ. iOS hiển thị trạng thái, số dư demo và biên nhận. Khi bấm đồng ý lặp lại cùng yêu cầu, trả về cùng biên nhận.

Tham khảo [NIST về quy trình xác minh danh tính](https://pages.nist.gov/800-63-4/sp800-63a.html), [Plaid về dữ liệu Sandbox](https://plaid.com/docs/sandbox/) và [Supabase Auth](https://supabase.com/docs/guides/auth). Dùng chúng làm mẫu luồng, không gọi các hệ thống bên ngoài trong demo.

## Mô hình trạng thái và hợp đồng đề xuất

- Tổ chức: `PENDING_VERIFICATION → ACTIVE`, có nhánh từ chối và tạm khóa.
- Xác minh danh tính: `UNVERIFIED → VERIFIED` hoặc `RETRY_REQUIRED`.
- Kết nối ngân hàng: `UNLINKED → LINKED`, có trạng thái mất kết nối.
- Hồ sơ: `SUBMITTED → ANALYZING → WAITING_FINTRUST_ADMIN → FINTRUST_APPROVED / FINTRUST_DECLINED / NEEDS_MORE_INFO`.
- Lệnh giải ngân riêng: `PENDING_BANK_CONFIRMATION → DISBURSED / BANK_DECLINED`, có nhánh lỗi mô phỏng và thử lại có kiểm soát. `BANK_DECLINED` kết thúc lượt giải ngân demo. Hồ sơ từ chối không có lệnh giải ngân. ID tài khoản nhận tiền cố định sau quyết định. Nếu kết nối đó không còn hợp lệ, hoãn giải ngân và ghi lý do demo.
- API hiện có giữ prefix `/api/v1` và envelope `Result`. Các operation đề xuất để BE chốt OpenAPI trước khi FE nối gồm đăng ký và đăng nhập, hồ sơ cá nhân/xác minh/liên kết demo, `getBorrowerScore` với điểm tổng, `getAssessmentReport` với DTO phân quyền, `recordFinTrustAdminDecision`, `getFinTrustDecision`, `confirmDemoDisbursement`, `declineDemoDisbursement` và `listNotifications`.
- Backend là nơi kiểm trạng thái, vai trò và tổ chức, ghi audit theo actor và mốc thời gian. Báo cáo AI, quyết định của Admin FinTrust, quyết định giải ngân của ngân hàng và bút toán là các bản ghi riêng. Ghi chuyển trạng thái, thông báo và bút toán cùng giao dịch theo nghiệp vụ. Mỗi thao tác tài chính mô phỏng có khóa idempotency.
- Đề xuất Supabase Auth và PostgreSQL cho auth/persistence, RLS theo chủ hồ sơ và tổ chức, API FinTrust vẫn là đường xử lý nghiệp vụ. Migration đặt trong `supabase/migrations/`. Làm local trước. Nếu dùng Supabase của nhóm, chốt đúng project dev, baseline schema, credentials qua kênh riêng và review migration trước khi áp dụng. Dữ liệu demo cũ là fixture hồi quy; xác minh và giải ngân chạy bằng adapter mô phỏng. Quyền Developer đã được cấp, kết nối và baseline chưa được xác minh trong lượt lập kế hoạch này.

## Chia phase và bàn giao

Dùng Leader và ba worker hiện tại. Codex sở hữu `services/api/`, `packages/contracts/`, `supabase/` và smoke scripts. Antigravity Web sở hữu `apps/web/`, Antigravity iOS sở hữu `apps/ios/`. Mỗi worker chịu trách nhiệm report trong thư mục vai trò của mình. Leader giữ kế hoạch, checkpoint, review và tích hợp.

| Phase | Backend Codex | Antigravity Web | Antigravity iOS | Phụ thuộc và đầu ra |
|---|---|---|---|---|
| 01 | Chốt auth, DTO và trạng thái | Sơ đồ vai trò, điều hướng | Sơ đồ onboarding, trang chủ | Leader duyệt contract và mẫu lỗi, ba nhánh chạy song song |
| 02 | `BE-01` Auth và baseline migration local | Form công ty, đăng nhập theo fixture | Form đăng ký/đăng nhập theo fixture | FE dựng trước; nối thật sau `BE-01` READY |
| 03 | `BE-02` Onboarding tổ chức, Admin kích hoạt | Đăng ký công ty, Admin xét tổ chức | Hồ sơ người vay chưa xác minh | Web nối sau `BE-01` và `BE-02` |
| 04 | `BE-03` Chuẩn hóa lời mời và membership trên auth mới | Nối Staff UI với API mời, nhận lời, đổi và thu hồi | Các trạng thái onboarding | Web cần `BE-03`; iOS làm độc lập |
| 05 | `BE-04` Gói vay và danh mục công khai qua API hiện có | Tạo, sửa, công bố gói | Trang chủ và chi tiết gói | Kiểm gói đã công bố xuất hiện ở cả hai client |
| 06 | `BE-05` Hồ sơ cá nhân và xác minh ID demo | Thông tin trạng thái cần cho portal | Xác minh chứng từ mẫu, kết quả và thử lại | iOS nối sau `BE-05` |
| 07 | `BE-06` Consent, link ngân hàng, tài khoản demo | Danh sách hồ sơ và trạng thái chờ | Link, chọn tài khoản chính, lỗi/thử lại | iOS nối sau `BE-06` |
| 08 | `BE-07` Điểm tổng, điểm thành phần, DTO phân quyền | Dựng màn phân tích với fixture | Màn điểm tổng và điều kiện nộp | Đồng bộ fixture có điểm và thiếu dữ liệu |
| 09 | `BE-08` Gửi hồ sơ, khóa snapshot, idempotency | Danh sách và chi tiết hồ sơ | Form gửi, xem mã và theo dõi | Cần `BE-05/06/07/08` cho luồng gửi tích hợp |
| 10 | `BE-09` Một báo cáo AI demo, thông báo Admin và ngân hàng | Nối báo cáo theo quyền và thông báo hai bên | Trạng thái đang phân tích | Web phase 10 cần cả `BE-07` và `BE-09`; iOS có thể làm các trạng thái không phụ thuộc |
| 11 | `BE-10` Danh sách hồ sơ chờ Admin và quyền đọc báo cáo | Hàng đợi Admin, báo cáo chỉ đọc phía ngân hàng | Trạng thái chờ Admin | Cần `BE-09`; hai bên nhận cùng phiên bản báo cáo |
| 12 | `BE-11` Ghi quyết định thủ công của Admin FinTrust | Duyệt/từ chối/yêu cầu bổ sung trong Admin Web | Lý do và kết quả hiển thị | Cần `BE-10`; chỉ Admin có quyền ra quyết định |
| 13 | `BE-12` Đồng ý/từ chối giải ngân, ledger và số dư demo | Hai nút giải ngân theo quyền và trạng thái | Biên nhận, số dư hoặc lý do ngân hàng từ chối | Cần `BE-11`; chỉ khi đồng ý mới ghi có đúng một lần |
| 14 | Regression API, phân quyền và audit | Browser regression và vai trò | Simulator, lỗi và fallback | Dùng chung một bộ seed và mã hồ sơ xuyên suốt |
| 15 | Tích hợp ba nhánh, chuẩn bị dữ liệu demo | Báo cáo kiểm và hướng dẫn Web | Báo cáo kiểm và hướng dẫn Xcode | Leader nghiệm thu ba kịch bản duyệt và giải ngân, duyệt nhưng ngân hàng từ chối, Admin từ chối và chứng cứ |

Điểm nghiệm thu tối thiểu: tài khoản mới đi hết luồng, gói do công ty tạo xuất hiện trên iOS, hồ sơ bị chặn trước khi KYC/link đủ, người vay không nhận điểm thành phần trong response, ngân hàng chỉ thấy hồ sơ đúng tổ chức, một báo cáo hiển thị cho Admin và ngân hàng, AI không đổi trạng thái duyệt, chỉ Admin được ra quyết định, ngân hàng từ chối không tạo bút toán, hồ sơ Admin từ chối không thể giải ngân, nhấn hai lần chỉ tạo một bút toán, số dư chỉ đổi trên tài khoản demo đã gắn với hồ sơ. Thử lỗi xác minh, link thất bại và dữ liệu điểm chưa đủ.

## Cách chạy ba phiên

Chọn phương án local cho lần thử trên một máy. Dùng [mẫu mes.md](../mes.md) và thư mục chung cạnh các worktree sau khi duyệt. Commit dùng lưu baseline và checkpoint đã review. Thông báo phụ thuộc dùng event local. Luồng push Git chỉ cần khi ba worker ở nhiều máy, với cơ chế nhận webhook hoặc polling remote riêng.

Một lần khởi chạy cho toàn đợt là một run có nhiều lượt xử lý, không yêu cầu mỗi chat giữ một lượt sinh liên tục. Thử trước bằng dependency chờ và checkpoint READY giả. Xác nhận worker đích nhận đúng một lượt, ACK và tiếp tục đúng phase. Chỉ bật tự tiếp tục khi adapter CLI, quyền workspace và khả năng resume đã qua thử. Scheduler cục bộ theo dõi tệp, giữ hàng chờ và ACK trên đĩa. Worker làm phần độc lập trước. Khi hết việc sẵn sàng, ghi checkpoint và chuyển WAITING. Supervisor của worker vẫn chạy, theo dõi file bằng I/O cục bộ và không gọi model khi chưa đủ dependency. Khi có việc, watcher gọi đúng phiên hoặc khởi chạy lượt kế tiếp trong đúng worktree với checkpoint đã lưu. Chờ lâu chỉ phát cảnh báo, supervisor tiếp tục theo dõi. Tự dừng khi mọi phase được giao đã qua gate. Bằng có thể dừng thủ công.

Mỗi worker nhận một [prompt khởi chạy toàn đợt](prompts/FULL-DEMO-RUN.md), tự đọc bảng 01–15 theo thứ tự phụ thuộc và chỉ báo DONE sau khi hoàn thành mọi mục thuộc vai trò hoặc Leader ghi rõ mục được hoãn. Gate kỹ thuật đặt theo rủi ro. Thay đổi nhỏ ưu tiên check nhanh theo phạm vi. Auth, quyền, trạng thái, quyết định và ledger cần test có bằng chứng trước READY. Phase 14–15 chạy hồi quy tích hợp bắt buộc.

Codex CLI hiện có `codex queue --resume` nhưng kết quả gửi cần ACK để chứng minh agent thực sự tiếp tục. Antigravity CLI hỗ trợ chế độ chạy prompt và tiếp tục conversation theo tài liệu, cần xác minh CLI trên máy và chọn đúng session trước khi bật tự động. IDE đang mở và một file thay đổi không tạo lượt chat mới tự động. [Codex CLI](https://developers.openai.com/codex/cli/reference) · [Antigravity CLI](https://antigravity.google/docs/cli/conversations/)

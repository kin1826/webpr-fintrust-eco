# FinTrust — Báo cáo Security Audit

**Ngày đánh giá** 14/12/2026 · **Branch** `develop` · **Commit** `7e55f5916b863cb77b71915edc181eab7a5a0712`

## I. Executive Summary

FinTrust có các lớp kiểm soát phân quyền theo hồ sơ và tổ chức, xác thực phiên phía máy chủ, khóa phiên bản chính sách, kiểm tra Smart Contract và chống ghi trùng trong PostgreSQL. Smoke test cục bộ xác nhận các cơ chế này trên những ca đã chạy. Hai phát hiện mức **High** cần xử lý ngay gồm mật khẩu database runtime xuất hiện trong ngữ cảnh phiên làm việc và khả năng mở nghiệp vụ mô phỏng ra Internet theo cấu hình demo. Hiệu lực hiện tại của mật khẩu và tình trạng xâm nhập chưa được xác minh.

| Severity | CONFIRMED | POTENTIAL | Tổng |
| --- | ---: | ---: | ---: |
| Critical | 0 | 0 | 0 |
| High | 2 | 0 | 2 |
| Medium | 5 | 2 | 7 |
| Low | 1 | 0 | 1 |
| Informational | 0 | 0 | 0 |
| **Tổng** | **8** | **2** | **10** |

Severity xét quyền hoặc cấu hình cần có, khả năng xảy ra và tác động lên tính riêng tư, tính toàn vẹn nghiệp vụ tài chính và tính sẵn sàng. **CONFIRMED** là hành vi đã xác minh qua mã, kiểm thử hoặc bằng chứng tiếp xúc cụ thể. Với cấu hình có điều kiện, trạng thái thực tế trên Render được đánh giá riêng. **FALSE POSITIVE** và **NOT TESTED** nằm ngoài bảng đếm, xem mục VII.

**Quyết định phát hành.** Có thể duy trì trang giới thiệu và catalog đã công bố. Nên giới hạn phần đăng nhập và nghiệp vụ demo trên Render cho đến khi đổi bí mật và xác minh cấu hình. Live Demo phù hợp sau P0 và một lượt diễn tập trên dữ liệu tổng hợp. Pilot giới hạn với dữ liệu tổng hợp cần đạt các mục P1. Pilot dùng định danh, dữ liệu tài chính hoặc tiền thật cần các điều kiện P3.

**Phạm vi và phương pháp.** Public Website, Lender Portal, Admin Portal, Workflow Visualizer, iOS, Backend, Auth/Email OTP, PostgreSQL/Supabase, FinTrustAI, Mock Banking, Stellar/Soroban, Docker/Render, biến môi trường và Git. Đã mô hình hóa trust boundary, theo dõi quyền, dữ liệu và trạng thái xuyên tầng, phân loại và kiểm chứng theo workflow đọc trực tiếp từ skill `security-scan`. Công cụ managed scan không có trong phiên. Đây là audit thủ công có regression local, dùng OWASP Top 10:2025 và OWASP API Security Top 10:2023 để đối chiếu phạm vi. [OWASP Top 10](https://owasp.org/projects/top-ten/) · [OWASP API Security Top 10](https://api-security.owasp.org/editions/2023/en/0x11-t10/)

## II. Security Architecture

| Trust boundary | Dữ liệu, bề mặt truy cập và kiểm soát |
| --- | --- |
| Web/iOS → API → Auth | `/api/v2` kiểm bearer token với Supabase Auth và digest, hạn, thu hồi và vai trò trong PostgreSQL. Borrower dùng quyền theo chủ hồ sơ. Lender dùng membership, tenant, trạng thái tổ chức và phân công Staff. Admin dùng vai trò nền tảng và scope đối với hồ sơ. Catalog và so sánh gói có route công khai. |
| Onboarding → tài liệu và email | Borrower dùng eKYC mô phỏng. Lender Owner xác minh email bằng OTP, tải tài liệu pháp lý, chờ quyết định Admin. Repo có adapter Resend. OTP dùng HMAC, có hạn, giới hạn số lần thử và dùng một lần. Tài liệu dạng `bytea` đi qua route tải xuống có phân quyền. Logo có route công bố riêng. |
| API và worker → PostgreSQL/Supabase | API dùng schema `fintrust` và role runtime tách migrator/provisioner. Dữ liệu cá nhân, tài chính, consent, FTS, chính sách, hồ sơ, PDF và audit lưu off-chain. Quyền theo hồ sơ và tenant chủ yếu do API kiểm trước khi truy vấn. Phần quyền có hiệu lực trên Supabase Data API/Storage cần kiểm từ dashboard. |
| Mock Banking → FTS → xét duyệt | Backend ghim snapshot tài chính và phiên bản policy. FTS, nghĩa vụ và DTI dự kiến dùng snapshot. Auto Lookup chỉ chạy khi thiếu dữ liệu bắt buộc, qua nguồn đủ điều kiện và consent. Dữ liệu bổ sung được dùng để tính lại ở vòng riêng, giữ các kết quả đã lưu. Nguồn ngân hàng, giải ngân, thu nợ và AutoPay hiện mô phỏng. |
| Backend → Soroban/Stellar | Bằng chứng nộp hồ sơ dùng digest có salt. Runner WASM nội bộ chạy contract trong chế độ local. Adapter LendingRules Testnet chỉ dùng fixture tổng hợp theo allowlist, đối chiếu fingerprint, receipt và event. Giao dịch Stellar `SUCCESS` xác nhận thực thi giao dịch. Kết quả PASS/FAIL/DATA_REQUIRED lấy từ quyết định nghiệp vụ. |
| Backend → FinTrustAI | Ollama hỗ trợ diễn giải và so sánh gói khi bật. Gemini có thể tạo câu diễn giải PDF demo khi cấu hình. Dữ liệu báo cáo dùng danh sách trường cố định, kiểm nguồn tổng hợp. AI không có chức năng ghi FTS hay quyết định duyệt. Provider lỗi hoặc dữ liệu đầu ra không hợp lệ sẽ dùng nội dung dự phòng. |
| Git → Docker → Render | Docker build Web và API, kiểm checksum WASM, chạy bằng user non-root. Cấu hình trong repo khai báo secret ngoài source, đặt chế độ demo, mặc định chạy Soroban local và tắt Ollama. Cấu hình có hiệu lực, TLS, log, header và phân quyền provider của instance Render cần xác minh riêng. |

[Kiến trúc](../03-ARCHITECTURE.md) · [API entry point](../../services/api/src/v02-server.mjs#L171) · [Authorization](../../services/api/src/application-access-v02.mjs#L66) · [Dockerfile](../../Dockerfile#L29) · [Render](../../render.yaml)

**Mức triển khai.** Auth provider, API, quyền theo role/tenant, lưu hồ sơ, pipeline FTS và cơ chế báo cáo hiện có trong code. Mô hình demo thực thi Smart Contract cục bộ hoặc với fixture trên Testnet, còn eKYC, liên kết ngân hàng, giải ngân, thanh toán và AutoPay sử dụng dữ liệu hoặc dịch vụ mô phỏng. Xác minh danh tính/nguồn tiền thật, tích hợp provider thanh toán và vận hành signer theo chuẩn production thuộc điều kiện trước pilot thật ở mục VI.

**Các nhóm OWASP cần ưu tiên.** FT-SEC-04 thuộc Broken Object Level Authorization. FT-SEC-05/06/07 liên quan đến Unrestricted Resource Consumption và khả năng phục hồi. FT-SEC-01/02/03/09/10 liên quan đến cấu hình, xác thực hoặc bảo vệ bí mật. FT-SEC-08 là rủi ro riêng tư ở lớp dữ liệu công khai. Supply chain được rà giới hạn do thiếu advisory hiện hành.

## III. Security Findings

### FT-SEC-01 — Mật khẩu database runtime xuất hiện trong ngữ cảnh phiên làm việc

**High · CONFIRMED · Deployment, PostgreSQL · P0**

- **Bằng chứng và nguyên nhân.** Chuỗi kết nối trong ngữ cảnh IDE của cuộc hội thoại chứa mật khẩu role runtime. Repo nạp DSN qua biến môi trường. Migration tách runtime khỏi migrator và cấp quyền đọc/ghi cần cho nhiều nghiệp vụ. [Runtime grants](../../supabase/migrations/202612040003_v02_runtime_grants.sql#L19) · [Runtime loader](../../scripts/persistent-demo-v02.mjs#L4) · [Kiểm quyền lúc boot](../../services/api/src/v02-server.mjs#L516)
- **Điều kiện và ảnh hưởng.** Nếu mật khẩu còn hiệu lực và DB truy cập được qua mạng, credential có thể cho phép đọc hoặc ghi dữ liệu theo quyền runtime ngoài lớp lọc API. Chưa thử credential, chưa xác nhận quyền live hoặc việc sử dụng trái phép.
- **Khắc phục và test.** Đổi mật khẩu, cập nhật dịch vụ được cấp quyền, thu hồi kết nối cũ theo cơ chế provider và rà log liên quan. Kiểm metadata cấu hình phiên bản mới, health check, quyền tối thiểu và việc đóng pool cũ.

### FT-SEC-02 — Bí mật ký lời mời nhân viên xuất hiện trong ngữ cảnh phiên làm việc

**Medium · CONFIRMED · Auth, Lender Portal · P0**

- **Bằng chứng và nguyên nhân.** `FINTRUST_INVITATION_SECRET` xuất hiện trong ngữ cảnh IDE. Backend tạo token lời mời bằng HMAC. Quy trình chấp nhận đối chiếu digest, email, hạn, trạng thái và loại tài khoản. [Tạo và chấp nhận lời mời](../../services/api/src/staff-v02.mjs#L57)
- **Điều kiện và ảnh hưởng.** Rủi ro tập trung vào lời mời Manager/Staff còn hiệu lực nếu bên ngoài cũng có đủ thông tin cần thiết để tái tạo token. Membership bị giới hạn bởi vai trò và tổ chức trên lời mời, còn tài khoản đã tồn tại phải xác thực. Chưa có bằng chứng sử dụng trái phép hoặc dữ liệu lời mời chờ live.
- **Khắc phục và test.** Đổi secret và vô hiệu hóa, phát hành lại lời mời chờ theo danh sách đã duyệt. Đổi secret riêng lẻ vẫn để lại digest cũ. Kiểm fixture rằng lời mời bị thu hồi không tạo membership, lời mời mới chỉ cấp đúng email, tenant và vai trò.

### FT-SEC-03 — Chế độ demo hướng Internet cho phép dùng định danh và tài khoản ngân hàng mô phỏng

**High · CONFIRMED · Deployment, Auth, iOS, Mock Banking · P0**

- **Bằng chứng và nguyên nhân.** Docker đặt chế độ demo và lắng nghe kết nối bên ngoài. Route Borrower tự đăng ký có kiểm tra Supabase auto-confirm. Xác minh định danh mô phỏng ghi trạng thái verified khi đạt điều kiện fixture. Quy trình link bank kiểm consent, phạm vi và tình trạng tài khoản mẫu, còn bằng chứng sở hữu tài khoản ngân hàng thật nằm ngoài mô hình demo. [Dockerfile](../../Dockerfile#L31) · [Đăng ký](../../services/api/src/v02-server.mjs#L235) · [Định danh mô phỏng](../../services/api/src/borrower-identity-v04.mjs#L170) · [Link bank](../../services/api/src/bank-link-v04.mjs#L124)
- **Điều kiện và ảnh hưởng.** Nếu route ghi mở cho Internet, tài khoản đăng ký mới có thể dùng fixture còn trống và tạo hồ sơ với lịch sử tài chính tổng hợp. Việc chiếm fixture làm gián đoạn demo và tạo nhiễu dữ liệu. Chưa xác minh cấu hình Render hiện tại hoặc đăng ký như khách truy cập thật. Cơ chế trong scope sử dụng dữ liệu tổng hợp.
- **Khắc phục và test.** Giới hạn route ghi và portal theo nhóm thử nghiệm được cấp quyền. Trên staging xác nhận khách chưa được phép chỉ dùng catalog đã công bố, tài khoản mẫu dành cho development không cấp phiên Admin/Lender thực, kịch bản đã cấp quyền vẫn chạy. Thay mock eKYC, auto-confirm và link mẫu trước pilot thật.

### FT-SEC-04 — SSE Admin có nhánh chỉ kiểm vai trò và bỏ phạm vi hồ sơ

**Medium · CONFIRMED · Admin Portal, Workflow Visualizer, Backend · P1**

- **Bằng chứng và nguyên nhân.** Route ánh xạ hai scope được biết. Scope thiếu hoặc ngoài tập hợp khiến cả hai cờ tắt. Service chỉ kiểm vai trò Platform Admin rồi lấy luồng toàn cục, trong khi các nhánh có scope dùng `admin_review_scopes`. Hồ sơ mới mặc định cấp scope cho các Admin hoạt động. [Route](../../services/api/src/v02-server.mjs#L191) · [Query và DTO](../../services/api/src/lending-preview.mjs#L14) · [Quyền chi tiết](../../services/api/src/application-access-v02.mjs#L66) · [Gán scope](../../services/api/src/applications-v02.mjs#L238)
- **Điều kiện và ảnh hưởng.** Admin hợp lệ có thể nhận UUID, gói, trạng thái, thời điểm và chi tiết rule có trong DTO của hồ sơ không nằm trong phạm vi được cấp. Tác động phân quyền tồn tại khi các Admin có tập hồ sơ khác nhau. Smoke xác nhận nhánh có scope hoạt động với ca thử. Chưa có bằng chứng Lender/Borrower nhận luồng này.
- **Khắc phục và test.** Áp scope mặc định ở Backend, từ chối scope không hợp lệ và xác định quyền toàn cục riêng nếu cần. Kiểm hai Admin khác phạm vi, reconnect và thay đổi quyền giữa phiên. Chốt thêm phạm vi Admin Lookup đối với khoản vay đang hoạt động. [Admin Lookup](../../services/api/src/lending-lookup.mjs#L103)

### FT-SEC-05 — Thiếu quota lưu trữ cho phiên bản tài liệu tổ chức

**Medium · CONFIRMED · Lender Onboarding, PostgreSQL · P1**

- **Bằng chứng và nguyên nhân.** Upload yêu cầu Owner có hồ sơ phù hợp, giới hạn kích thước từng file, kiểm dấu hiệu định dạng PDF/ảnh và tải dạng attachment. Thay tài liệu làm phiên bản cũ mất trạng thái hiện hành nhưng vẫn giữ nội dung `bytea`. Luồng upload chưa có quota tổng theo tenant hoặc chính sách dọn phiên bản. [Upload](../../services/api/src/lender-onboarding.mjs#L197) · [Giới hạn API](../../services/api/src/v02-server.mjs#L153) · [Lưu nội dung](../../supabase/migrations/202612120001_v02_lender_onboarding.sql#L30) · [Tải xuống](../../services/api/src/v02-server.mjs#L286)
- **Điều kiện và ảnh hưởng.** Owner có quyền upload có thể tạo lượng bản cũ vượt dự kiến, tăng I/O, dung lượng DB và backup. Chưa có bằng chứng sự cố dung lượng hay thực thi mã khi mở file. Kiểm malware và chất lượng PDF cần bằng chứng riêng.
- **Khắc phục và test.** Đặt quota phát sinh theo Owner/tenant, quota lưu, giới hạn vòng đời theo yêu cầu hồ sơ, cân nhắc quét file trước khi phân phối. Dùng tài liệu fixture kiểm quota, retry, lịch sử, quyền tải và phiên bản hiện hành.

### FT-SEC-06 — So sánh gói công khai chưa giới hạn tổng tải khi bật Ollama

**Medium · CONFIRMED, có điều kiện cấu hình · FinTrustAI, Backend · P1**

- **Bằng chứng và nguyên nhân.** API công khai gửi tối đa ba gói tới Ollama với timeout tới 45 giây mỗi request. Luồng chưa giới hạn số lượt hoặc request đang xử lý chung ở tầng ứng dụng. Docker mặc định tắt Ollama. [Route](../../services/api/src/v02-server.mjs#L416) · [So sánh](../../services/api/src/catalog-v02.mjs#L80) · [Ollama](../../services/api/src/ollama.mjs#L30) · [Docker](../../Dockerfile#L34)
- **Điều kiện và ảnh hưởng.** Khi bật provider và mở route trên Internet, request đồng thời có thể vượt tài nguyên Mac/Ollama hoặc kết nối Backend. Tác động phụ thuộc giới hạn gateway. Chưa kiểm tải hoặc tunnel thực tế.
- **Khắc phục và test.** Giới hạn tần suất và số request đồng thời, dùng hàng đợi hữu hạn, cache hoặc fallback rule. Trong sandbox dùng provider giả lập chậm/ngắt kết nối và xác nhận catalog, xét duyệt vẫn hoạt động.

### FT-SEC-07 — Job xét duyệt và báo cáo có thể retry vô hạn với lỗi cố định

**Medium · CONFIRMED · Backend, Soroban, Workflow Visualizer · P1**

- **Bằng chứng và nguyên nhân.** Worker đếm số lần thử, tăng khoảng chờ tối đa 300 giây nhưng không có điểm dừng ở nhánh đưa job lỗi về hàng đợi. DB chỉ cho một hồ sơ mở mỗi Borrower. [Lease](../../services/api/src/lending-review-worker.mjs#L14) · [Retry](../../services/api/src/lending-review-worker.mjs#L379) · [Một hồ sơ mở](../../supabase/migrations/202612100002_lending_demo_intake.sql#L195)
- **Điều kiện và ảnh hưởng.** Lỗi cố định có thể giữ hồ sơ mở và người vay không tiếp tục được. Với trạng thái Stellar chưa xác định, cần đối soát trước khi gửi lại. Adapter đã có logic lưu và truy vấn giao dịch Testnet. [Adapter Testnet](../../services/api/src/lending-stellar-testnet.mjs#L45)
- **Khắc phục và test.** Phân loại lỗi, thêm ngưỡng retry và trạng thái cần vận hành, giữ fingerprint khi đối soát. Kiểm lỗi thoáng qua, lỗi cố định và giao dịch chưa rõ kết quả. Preview cần phân biệt chờ đối soát với cần xử lý.

### FT-SEC-08 — Dữ liệu tài chính tổng hợp có thể công khai trên Testnet

**Medium · POTENTIAL · Blockchain, Data Privacy · P1**

- **Bằng chứng và nguyên nhân.** Proof nộp hồ sơ dùng digest có salt. LendingRules nhận thêm tham chiếu dẫn xuất, các điểm thành phần và giá trị dùng cho rule, gồm nghĩa vụ và thu nhập ở những nhánh đánh giá tương ứng. Adapter Testnet kiểm nguồn tổng hợp, allowlist fixture và borrower ref. [Digest proof](../../services/api/src/blockchain-proof-v03.mjs#L7) · [Payload quyết định](../../services/api/src/lending-review-worker.mjs#L29) · [Adapter Testnet](../../services/api/src/lending-stellar-testnet.mjs#L89)
- **Điều kiện và ảnh hưởng.** Nếu dữ liệu thật lọt vào pipeline tổng hợp hoặc mã dẫn xuất liên kết được với danh tính từ nguồn khác, metadata đã ghi lên chain khó thu hồi. Các tuyến đã đọc không truyền trực tiếp tên, CCCD, email hoặc PDF vào contract. Chưa kiểm toàn bộ giao dịch từng phát hoặc cấu hình Testnet live.
- **Khắc phục và test.** Giữ allowlist, kiểm provenance trước khi ký, lập danh sách trường on-chain và đánh giá giảm dữ liệu. Kiểm XDR, storage và event của giao dịch fixture trên sandbox, đối chiếu danh sách trường và khả năng liên kết với danh tính trước pilot thật.

### FT-SEC-09 — Trigger có quyền nâng cao dùng tên bảng chưa định danh schema

**Medium · POTENTIAL · PostgreSQL, Mock Banking · P1**

- **Bằng chứng và nguyên nhân.** Trigger chống link trùng dùng `SECURITY DEFINER` với `search_path=pg_catalog,fintrust`, thân hàm dùng các tên bảng chưa kèm schema. Cần xác minh cách phân giải relation tạm và quyền `TEMP` hiệu lực của role liên quan. Hàm đã thu hồi quyền thực thi từ `PUBLIC`. [Trigger và quyền](../../supabase/migrations/202612140006_exclusive_demo_bank_link.sql#L4)
- **Điều kiện và ảnh hưởng.** Có khả năng làm suy yếu ràng buộc DB nếu role thực thi có quyền bổ sung và điều kiện phù hợp. Chưa xác minh quyền `TEMP` live, tác động cụ thể hoặc khả năng tiếp cận từ API.
- **Khắc phục và test.** Định danh schema cho các bảng dùng trong hàm đặc quyền, đặt thứ tự schema an toàn và rà quyền hiệu lực. Kiểm metadata migration và role grants. Chạy regression hai yêu cầu đồng thời chỉ tạo một liên kết hợp lệ.

### FT-SEC-10 — Token trong sessionStorage và header bảo vệ chưa đầy đủ ở ứng dụng Web

**Low · CONFIRMED ở source · Web, Deployment · P2**

- **Bằng chứng và nguyên nhân.** Web lưu bearer trong `sessionStorage`. Static server có `nosniff`, chưa cấu hình CSP, frame restriction và Referrer-Policy tại đoạn phục vụ assets được đọc. Edge có thể bổ sung header. [Token cache](../../apps/web/src/services/v2SessionCache.ts#L68) · [Static server](../../services/api/src/web-dist.mjs#L41)
- **Điều kiện và ảnh hưởng.** Script chạy trong cùng origin có quyền đọc token của tab. Chưa xác minh XSS hay header thiếu tại edge. CORS wildcard ở API dùng bearer và đoạn cấu hình đã rà không bật credential qua CORS. Chưa có bằng chứng CSRF từ thiết lập này.
- **Khắc phục và test.** Bổ sung header trên ứng dụng hoặc edge, đánh giá CSP với assets thực tế, thu hẹp CORS theo client cần phục vụ. Đánh giá HttpOnly trong mô hình phiên phù hợp với kiểm soát CSRF. Kiểm header, nhúng trang, đăng xuất và SSE trên staging.

## IV. Module Security Assessment

Chưa chấm điểm trên 100. Bằng chứng đủ để đánh giá từng kiểm soát dưới đây, còn thiếu ma trận kiểm thử và thông số cấu hình live đủ để tạo điểm có thể tái lập.

| Module | Đánh giá và bằng chứng | Khoảng trống |
| --- | --- | --- |
| Web | **Có kiểm soát, cần hardening.** 101 test trên 28 file gồm session/cache, Workflow Visualizer và UI nghiệp vụ. Scoped SSE qua smoke API. | Header live, CORS, DOM sinks, cấu hình asset build. |
| Backend | **Cô lập luồng chính đã kiểm.** Smoke kiểm Borrower, tenant, Staff, Admin scope, PDF, khóa policy và xử lý đồng thời. | SSE cũ, quota upload, traffic abuse và retry lỗi cố định. |
| iOS | **Có kiểm soát lưu trữ cục bộ.** Keychain dùng `AfterFirstUnlockThisDeviceOnly`. File nháp loại khỏi backup, bảo vệ đến lần mở khóa đầu. QA lịch sử có 52 unit test và ca mở lại/reload. | Chưa chạy lại iOS trong audit. Kiểm vòng đời draft/ảnh tạm, đăng xuất/đổi tài khoản và thiết bị thật. |
| Database | **Có phân vai và ràng buộc.** Smoke runtime không sửa trực tiếp users hoặc chạy provisioning. Unique index, foreign key và transaction dùng cho các luồng ghi chính. | RLS/Data API, Storage, quyền live, role kế thừa, `TEMP` và log. |
| Authentication | **Kiểm soát API có bằng chứng local.** Smoke OTP tổ chức, xác thực lỗi, role từ DB, logout và membership. Borrower demo dùng auto-confirm có điều kiện cấu hình. | Rate limit đăng nhập, account recovery, MFA, refresh và IP thật sau proxy. |
| Financial Business Logic | **Kiểm soát demo có bằng chứng.** Bộ tài chính 9/9 với WASM. Smoke qua nộp đồng thời, PASS/FAIL, giải ngân, payment và AutoPay mô phỏng. | Đối soát với nguồn tiền thật, ngoại lệ theo chuẩn production và tải đa worker. |
| Blockchain | **Kiểm provenance và idempotency đã triển khai.** Contract có auth/fingerprint và replay, adapter đối chiếu receipt. Đã chạy WASM cục bộ. | Contract/signer hiện hành, kiểm toàn bộ XDR, rotation, TTL và phục hồi live. |
| AI | **Giới hạn quyền nghiệp vụ.** Payload cố định, schema, fallback và smoke với provider giả lập. | Tải Ollama, quality check diễn giải và prompt injection trên các input được provider tiếp nhận. |
| Deployment | **Cần P0 trước khi tiếp tục mở nghiệp vụ.** Non-root, checksum, secret ngoài source. Hai bí mật xuất hiện trong ngữ cảnh phiên làm việc. | Render/Supabase live, nguồn build, trạng thái bí mật và advisory cập nhật. |

### Trả lời các câu hỏi quyết định phát hành

| Câu hỏi | Kết luận |
| --- | --- |
| Người dùng có xem hồ sơ người khác? | Borrower A/B được cô lập qua smoke. Có nhánh SSE Admin vượt scope đã xác nhận. Chưa đủ bằng chứng cho mọi đường dữ liệu trên bản live. |
| Ngân hàng A có xem dữ liệu ngân hàng B? | Smoke qua cô lập tenant với hồ sơ, phân công, PDF và quản lý tổ chức. Chưa phát hiện Lender đọc chéo tenant. Quyền Data API/Storage live chưa được xác minh. |
| Có gian lận FTS hoặc kết quả xét duyệt? | Chưa phát hiện cách Borrower/Lender ghi tùy ý điểm hoặc quyết định. Backend tính từ snapshot, ghim policy, lưu kết quả contract và tách ngoại lệ có lý do, phạm vi và chốt hard rule. Demo cho phép sử dụng fixture còn trống với lịch sử tài chính tổng hợp. |
| Có giải ngân/thanh toán trùng? | Test các ca lặp/đồng thời, payout `UNKNOWN`, payment và AutoPay trong mô phỏng đã qua. Unique key và khóa bảo vệ lần ghi, commission lưu một dòng theo hồ sơ. Chưa xác minh cơ chế với provider tiền thật. |
| Dữ liệu nhạy cảm có lên Blockchain? | LendingRules/Testnet có metadata tài chính tổng hợp và opaque refs khi đủ điều kiện fixture. Tuyến đã đọc chưa cho thấy CCCD, email, định danh thô hoặc PDF trong contract. Chưa xác minh toàn bộ giao dịch từng phát. |
| Có lộ API Key hoặc Secret Key? | Xác nhận mật khẩu DB runtime và secret ký lời mời xuất hiện trong ngữ cảnh phiên làm việc. Chưa có bằng chứng tương đương cho Resend API key hay Stellar signing key. Chưa xác minh việc sử dụng trái phép hoặc hiệu lực hiện tại. |

[Snapshot và phiên bản](../../services/api/src/applications-v02.mjs#L73) · [Lifecycle](../../services/api/src/lending-lifecycle.mjs#L210) · [Unique keys](../../supabase/migrations/202612100011_lending_demo_lifecycle.sql#L53) · [Ngoại lệ và hard rule](../../supabase/migrations/202612140003_lending_exception_controls.sql#L42) · [Keychain](../../apps/ios/FinTrust/App/KeychainSessionStore.swift#L76) · [Draft iOS](../../apps/ios/FinTrust/Models/LoanWizardDraft.swift#L49)

## V. Existing Security Strengths

- **Phiên và role.** Supabase xác thực token, DB đối chiếu digest/hạn/thu hồi và quyết định role. Borrower tự đăng ký không nhận role Admin. Fixture có role Admin trong client phát triển không tự cấp phiên API, vốn cần Auth và membership DB. [Auth](../../services/api/src/auth-v02.mjs#L306) · [Loader development](../../apps/web/scripts/devDemoAccountsPlugin.mjs#L439)
- **OTP và hồ sơ tổ chức.** OTP dùng nguồn ngẫu nhiên crypto, HMAC, so sánh thời gian hằng, giới hạn gửi/xác nhận, tối đa năm lần nhập sai mỗi challenge và dùng một lần. Quyền tải tài liệu theo đối tượng và vai trò đã đi qua smoke. [Email OTP](../../services/api/src/email-otp.mjs#L48) · [Onboarding](../../services/api/src/lender-onboarding.mjs#L197)
- **Snapshot, policy và consent.** API nhận các trường đã định, parameterize các truy vấn chính được rà, dùng scope và giữ lịch sử policy. Auto Lookup chạy khi thiếu dữ liệu bắt buộc, nguồn đủ điều kiện và consent, ghi riêng lần tính lại. DB có trigger chống link cùng tài khoản mẫu đang hoạt động. [Quyền hồ sơ](../../services/api/src/application-access-v02.mjs#L66) · [Điều kiện Lookup](../../services/api/src/lending-lookup.mjs#L83) · [Worker vòng hai](../../services/api/src/lending-review-worker.mjs#L173)
- **Tính toàn vẹn giao dịch.** Contract dùng `require_auth`, kiểm tham số và fingerprint, xử lý replay. Backend kiểm receipt, khóa theo đối tượng, lưu trạng thái chưa xác định để đối soát và giới hạn payment trùng ở DB. Ngoại lệ đi theo record riêng, có rule giới hạn trong migration. [Contract](../../blockchain/lending/src/lib.rs#L130) · [Fingerprint](../../blockchain/lending/src/lib.rs#L232) · [Receipt](../../services/api/src/lending-stellar-testnet.mjs#L103) · [Payment](../../services/api/src/lending-lifecycle.mjs#L285)
- **AI tách khỏi quyết định.** Báo cáo dùng nguồn tổng hợp, danh sách trường/rule, quyết định đã lưu và validation đầu ra. Fallback giữ báo cáo hoạt động khi provider lỗi. Validation cấu trúc chưa xác nhận độ chính xác ngữ nghĩa của mọi câu AI. [Diễn giải PDF](../../services/api/src/lending-report-demo.mjs#L20) · [Worker quyết định và báo cáo](../../services/api/src/lending-review-worker.mjs#L320)

## VI. Remediation Roadmap

| Ưu tiên | Chủ trì đề xuất | Việc thực hiện và tiêu chí đầu ra |
| --- | --- | --- |
| **P0 — ngay** | **Leader + Backend** | Đổi mật khẩu DB runtime và secret lời mời, thu hồi/phát lại lời mời chờ, rà kết nối và log. Xác nhận dịch vụ chạy bằng bí mật mới và quyền runtime tối thiểu. |
| **P0 — ngay** | **Leader + Web + Backend** | Giới hạn portal và nghiệp vụ demo theo danh sách được cấp quyền. Xác minh Render profile, Auth auto-confirm, debug, fixture Admin/Owner, database đích và biến đưa vào bundle public. |
| **P1 — trước ngày thi** | **Backend + Web** | Đóng SSE bỏ scope, chốt Admin Lookup, chạy các ca Admin khác scope/reconnect. Đặt quota upload tài liệu, rà retention và quyền runtime/`TEMP`/hàm đặc quyền. |
| **P1 — trước ngày thi** | **Backend + Blockchain** | Đặt trạng thái phục hồi cho job retry, kiểm signer/contract Testnet, allowlist, XDR, receipt và đối soát. Đối chiếu PASS/FAIL/DATA_REQUIRED giữa contract, báo cáo, Preview, Web và iOS trên staging. |
| **P1 — trước ngày thi** | **Backend + Leader** | Giới hạn đồng thời, thời gian chờ và tần suất nếu bật AI local. Kiểm Mac offline, fallback, catalog và quyết định vay. Chạy dependency scan theo dữ liệu advisory hiện hành. |
| **P2 — tăng độ bền** | **Web + Backend + iOS** | Hoàn thiện header, CORS và rate limit Auth. Kiểm vòng đời phiên, Keychain, nháp và ảnh tạm. Bổ sung giám sát hàng đợi, file upload và lọc dữ liệu nhạy cảm trong log. |
| **P3 — trước production** | **Leader + Backend + iOS + Blockchain** | Xác minh danh tính và quyền sở hữu tài khoản ngân hàng thật, MFA quản trị và chính sách consent/retention. Tách dữ liệu/test signing, rà toàn bộ quyền Supabase, đối soát provider tiền thật và đánh giá độc lập release candidate. |

Các tên Agent là đề xuất trách nhiệm. Đợt audit không giao việc hoặc thực hiện các thay đổi này.

## VII. Limitations

### Kiểm tra đã chạy

| Kiểm tra | Kết quả | Phạm vi |
| --- | --- | --- |
| Web Vitest | **101 PASS / 28 file** | Unit/regression cục bộ, không kết nối website public. |
| Tài chính cùng Soroban WASM | **9/9 PASS** | FTS v1/v2, DTI tại ngưỡng, thiếu dữ liệu, vòng hai và tương thích lịch sử. |
| Smoke Auth/API/lending/AUTO01 | **PASS** | PostgreSQL tạm, Auth/email mô phỏng local và Soroban local. Qua OTP, phiên, scope, tenant, PDF, policy, concurrent submission, SSE reconnect, giải ngân mô phỏng `SUCCESS`/`UNKNOWN`/`FAILED`, payment, AutoPay và AI fallback. Sandbox ban đầu chặn bộ nhớ chia sẻ PostgreSQL. Lần chạy local được cấp quyền đã hoàn tất. |
| Quét bí mật theo mẫu trên Git local | **Không có hit với các mẫu áp dụng** | 1.802 blob văn bản đến 4 MB từ refs local, thêm kiểm tên file. Chưa bao phủ refs chỉ có ở remote, dữ liệu lớn, nén/mã hóa hoặc bí mật định dạng khác. |
| npm audit offline | **NOT TESTED theo advisory hiện hành** | Lệnh offline báo 0 mục. Độ mới và coverage của cache chưa được xác minh, vì vậy số 0 không xác nhận dependencies an toàn. |

[Smoke Auth](../../scripts/smoke-auth-v02.mjs) · [Smoke Lending](../../services/api/test/smoke-lending-review.mjs) · [QA lịch sử](../leader/fintrust-full-system-qa-2026-12-14.md)

### Phạm vi chưa xác minh

- **FALSE POSITIVE trong các luồng đã kiểm.** Hiển thị lựa chọn tài khoản mẫu không cấp role Admin cho phiên API. Stellar `SUCCESS` không tự chuyển quyết định nghiệp vụ thành PASS. Việc cấu hình CORS wildcard hoặc gửi PDF dưới dạng attachment chưa đủ bằng chứng để kết luận có CSRF hoặc thực thi mã.
- **POTENTIAL.** FT-SEC-08 và FT-SEC-09 cần thêm bằng chứng về dữ liệu, cấu hình và quyền hiệu lực. SQL injection, XSS, CSRF, SSRF và mass assignment đã được rà ở các luồng chính qua truy vấn có tham số, input schema, CORS và các đích HTTP. Chưa có fuzzing hoặc kiểm tất cả sinks. Prompt injection, tính chính xác diễn giải, mức tải SSE/upload và PDF độc hại cần kiểm thử phòng thủ riêng.
- **NOT TESTED.** Chưa đối chiếu dashboard Render/Supabase, TLS/header/log live, provider Auth rate limit/recovery/MFA/refresh, Data API/RLS/Storage, bản iOS release, signer hoặc địa chỉ contract hiệu lực. Không dùng lại bí mật, gửi giao dịch Testnet mới hoặc kiểm thử tấn công website public trong đợt này. Các kết quả iOS, Supabase và Testnet trước đó chỉ là bằng chứng lịch sử.
- **Giới hạn công cụ.** Đã đọc skill `security-scan` và các hướng dẫn threat model/validation. Phiên thiếu công cụ gọi managed scan. Đây là review thủ công có regression, chưa có reviewer độc lập. `gitleaks`, `trivy`, `osv-scanner` và `semgrep` không có trong môi trường.
- **Workspace.** Chỉ thêm báo cáo này. Không sửa source, đổi schema/dữ liệu live, cấu hình Render/Supabase hoặc deploy contract. Không commit hoặc push.

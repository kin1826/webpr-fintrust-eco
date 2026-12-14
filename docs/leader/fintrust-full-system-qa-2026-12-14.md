# FinTrust — Báo cáo QA hệ thống ngày 14/12/2026

Phạm vi gồm iOS Simulator, Web Admin và Lender, Backend, Supabase demo, tài chính, Soroban cục bộ, Stellar Testnet, FinTrustAI và Workflow Visualizer. Mốc Git là `dbc1531` trên `develop`. Phiên demo chạy từ cây làm việc có thay đổi chưa commit, vì vậy SHA này chỉ xác định commit nền. Backend dùng API v0.2 và LendingRules `lending-demo-api-v1`.

**Mức bằng chứng.** Live UI là thao tác trong app hoặc trình duyệt. Live API/DB là HTTP và dữ liệu Supabase thật. Isolated là hành vi chạy được trên PostgreSQL tạm hoặc XCUITest với fixture. Source chỉ là kết luận đọc mã. BLOCKED nghĩa là thiếu bằng chứng để xác nhận kết quả mong đợi. Các bài unit được đếm riêng với ma trận nghiệm thu. Tổng cộng 33 nhóm kiểm chứng, 22 PASS, 5 FAIL, 6 BLOCKED. Sổ theo dõi có 8 mục gồm 3 High và 5 Medium, trong đó các kết luận từ mã nguồn được ghi rõ.

## 1. Đồng bộ toàn hệ thống

- Đối chiếu sổ migration Supabase với repo. Supabase ghi nhận các migration tài chính, DTI, ngoại lệ, giao dịch Testnet, bộ hồ sơ sạch và ràng buộc liên kết độc quyền tới `202612140006`. Bộ thử nâng cấp PostgreSQL tạm giữ được hồ sơ và điểm thành phần lịch sử.
- Danh mục live có 6 phiên bản công bố. Hai bản có LendingRules đều ghim Soroban cục bộ. Bốn bản công bố còn lại thiếu policy LendingRules, gồm một gói QA có chữ FHS. BIV v5 có lãi 10%/năm, 1–30 triệu đồng, 1–12 tháng, FTS sàn 70, trần nghĩa vụ 3 triệu đồng/tháng. V5 và gói 15 hồ sơ hiện chưa đặt ngưỡng `PROJECTED_DTI`. Việc thiếu ngưỡng khi chính sách cho phép để trống là cấu hình, không tính là lỗi.
- FTS v2 dùng 30% trả nợ, 25% tích lũy, 25% dự phòng và 20% ổn định thu nhập. Điểm dòng tiền vẫn có thể là điều kiện riêng của gói. DTI trong FTS dùng nghĩa vụ hiện tại. `PROJECTED_DTI` cộng khoản trả kỳ đầu nếu policy có ngưỡng.
- Launcher live trả FTS nguồn `backend-local`. Báo cáo release cũ chạy bằng một script có cấu hình `FINTRUST_SCORE_ENGINE=soroban-local`. Hai cấu hình cần được phân biệt khi đối chiếu bằng chứng engine. Health live chỉ liệt kê profile `testnet` trong khi gói công bố thực thi LendingRules cục bộ.
- Web Vitest **101 PASS**, TypeScript **PASS**. iOS Swift Testing **52 PASS**. Bộ tài chính **9/9 PASS**, gồm Soroban WASM đối chiếu điểm v2, tương thích v1 và kiểm DTI tại ngưỡng, thiếu thu nhập và vòng 2. Đã kiểm tra hợp đồng dữ liệu liên quan trong các bộ test. Chưa rà thực tế từng biến thể DTO trên mọi màn hình.

## 2. Dữ liệu demo

Supabase có **10 kịch bản v1**, **15 kịch bản v2** và **15 số ngân hàng mẫu** thuộc BIDV, OCB, VPBank. Mười số đầu còn tham chiếu danh mục v1, nhưng Backend khóa snapshot mới bằng dữ liệu v2 theo mã kịch bản. Không dùng riêng cột `demo_bank_accounts.dataset_version` để suy ra công thức FTS của một hồ sơ.

Số tiền trong bảng tính theo triệu đồng mỗi tháng, trừ quỹ dự phòng tính theo số dư triệu đồng. FTS và DTI được tính lại từ các dòng v2, không ghi vào Supabase.

| Kịch bản | Ngân hàng · đuôi | Thu nhập | Chi chưa gồm nợ | Quỹ | Nghĩa vụ | FTS | DTI hiện tại |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| VN01 | BIDV · 0001 | 15 | 9 | 36 | 3 | 92 | 20,00% |
| VN02 | BIDV · 0002 | 22 | 12,5 | 58 | 0 | 100 | 0% |
| VN03 | BIDV · 0003 | 11 | 10 | 0,7 | 0,9 | 60 | 8,18% |
| VN04 | OCB · 0004 | 15 | 7,5 | 24 | 6 | 63 | 40,00% |
| VN05 | OCB · 0005 | Thiếu | 8 | Thiếu | 1 | Thiếu | — |
| VN06 | OCB · 0006 | 16 | 10 | 5,5 | 3 | 77 | 18,75% |
| VN07 | VPBank · 0007 | 12,5 | 9 | 1,7 | 4,3 | 40 | 34,40% |
| VN08 | VPBank · 0008 | 14 | 8,5 | 16 | 0 | 71 | 0% |
| VN09 | VPBank · 0009 | 19 | 12,5 | 12,5 | Thiếu | Thiếu | — |
| VN10 | VPBank · 0010 | 32 | 16 | 40 | 12 | 70 | 37,50% |
| VN11 | BIDV · 0011 | 32 | 18,7 | 72 | 0 | 100 | 0% |
| VN12 | BIDV · 0012 | 36 | 21,7 | 82 | 0 | 100 | 0% |
| VN13 | OCB · 0013 | 40 | 24,5 | 90 | 0 | 100 | 0% |
| VN14 | OCB · 0014 | 45 | 27,9 | 97 | 0 | 100 | 0% |
| VN15 | VPBank · 0015 | 52 | 32,5 | 110 | 0 | 100 | 0% |

Tại lần đọc đầu, số 0001 có hai người dùng liên kết hoạt động và số 0012 có một liên kết. Không tháo liên kết của người dùng. Tệp runtime của launcher có 8 mục iOS và 7 mục Web. Đã kiểm tra số mục ở đầu ra launcher, chưa xác nhận chọn đủ từng tile trên giao diện.

## 3. Luồng người vay iOS → Admin → Lender

| Bước trong prompt | Bằng chứng trong đợt audit |
| --- | --- |
| 1–4. Đăng nhập, danh tính, liên kết, FTS | Live API xác thực QA riêng vốn đã VERIFIED, liên kết VN11 và tính FTS 100, DTI 0%. Signup, retry xác minh CCCD và hết hạn consent chạy trong API isolated. XCUITest live đã chọn tile QA, đăng nhập và xác nhận phiên khôi phục sau khi đóng/mở lại. Onboarding từ đầu trên Simulator với Supabase còn chờ. |
| 5–8. Chọn gói, điền, đổi khoản vay, bản nháp và mở lại | Danh mục live và fixture UI được kiểm tra riêng. XCUITest đã chạy trên iPhone 17 Pro với fixture và xác nhận điền wizard, quay lại từ màn xác nhận, giữ bản nháp và thử gửi lại. Chưa kiểm tra hết thao tác đổi số tiền, kỳ hạn, đóng app và khôi phục draft với Supabase. |
| 9–12. Nộp, Admin nhận, Preview, snapshot | QA live đã tạo hồ sơ, gửi lại cùng khóa trả về cùng ID. Báo cáo Admin sẵn sàng. SSE và tiếp tục từ cursor qua harness isolated. Auto-open qua UI chưa có bằng chứng. |
| 13. Smart Contract Testnet | Đối chiếu trực tiếp giao dịch QA lịch sử `351d9b94503a714370610efc269106384b7ffa3f01ab7a2693867837dbb9f39d`. RPC trả SUCCESS, ledger 6237686, event `lookup_round_recorded`, Contract `CD2P5PF6XWMNW7WXPASTABIPS7W7B7OWEZTW5AQ2V3ZRQRMIHXK7DZK5`. Hồ sơ QA live dùng Soroban cục bộ. Lượt tích hợp riêng sau đó đạt bốn giao dịch Testnet mới với dữ liệu tổng hợp, ghi ở dưới. |
| 14–17. AI, chi tiết, ngân hàng | QA live có báo cáo READY, FinTrustAI trạng thái READY, nguồn báo cáo TEMPLATE_FALLBACK. Đã tải PDF bằng vai trò Lender và xác minh định dạng PDF. Chưa đối chiếu nội dung PDF đã tải với phần diễn giải AI hiển thị. Kiểm thử quyền, chặn PDF trước bàn giao và yêu cầu mở đúng PDF đã chạy ở môi trường isolated. |
| 18–22. Điều khoản, giải ngân, khoản vay, trả nợ, tất toán | Luồng thành công, đối soát UNKNOWN và thất bại giải ngân đã chạy qua API isolated. Hồ sơ QA live `8b627319-93a3-497a-a9a4-e9bca81157cc` vay mô phỏng 10 triệu đồng trong 6 tháng. Lender chấp thuận, người vay xác nhận điều khoản, hệ thống giải ngân mô phỏng, ghi 6 kỳ thanh toán thủ công và chuyển khoản vay sang SETTLED. DTI dự kiến 5,52%, ngưỡng 35%. Đã ẩn gói QA và thu hồi liên kết VN11 sau khi tất toán. |

Lượt tích hợp riêng chạy trên cùng Contract Testnet, với dữ liệu tổng hợp và PostgreSQL tạm. Cả bốn giao dịch trả event `lookup_round_recorded`. Ca FAIL có lý do `PROJECTED_DTI` mã 12. Vòng 1 thiếu dữ liệu và vòng 2 đạt.

| Ca Testnet | Ledger | Transaction hash |
| --- | ---: | --- |
| PASS | 6240668 | `89829a570ef212b54a0f3e15451f8ae0006e67ca459df3891d002b124082ee3b` |
| FAIL | 6240670 | `1badb17df936f10fccc965719f0c6961f2dae8e8b8a3552367869eac85a5f84a` |
| ROUND_1 | 6240671 | `896c05b7292b943390d47a707f4ced058c85314889db6cf075790ff01a635d04` |
| ROUND_2 | 6240673 | `8a4682704fa16b9aca63b037d7aa80383ca86365f7f09fb758bb60d6da1aa23b` |

Điều khiển Chrome bị gián đoạn khi trạng thái cửa sổ thay đổi, sau đó hết thời gian chờ. Trên Simulator, công cụ tương tác gặp lỗi ScreenCaptureKit `-3811` ngay khi mở app. Vì vậy audit chưa đạt tiêu chí **một vòng thao tác tay xuyên iOS, Admin và Lender trên cùng hồ sơ live**. XCUITest live trên bản QA riêng đã thao tác đăng nhập, mở lại app, mở hồ sơ đã tất toán và bấm làm mới. XCUITest và API không được quy đổi thành một vòng thao tác tay xuyên ba giao diện.

## 4. Các nhánh xét duyệt

- API isolated xác nhận hồ sơ đạt vòng đầu, hồ sơ vượt nghĩa vụ, hồ sơ không đạt FTS, hai nhánh quyết định Admin, quyền PDF, chống nộp trùng và ba trạng thái giải ngân. Ca FTS thấp vẫn được gửi vào xét duyệt thay vì bị chặn ngay tại form.
- Supabase có 5 cấu hình nguồn bật tra cứu và 5 dòng quan sát mẫu. Một yêu cầu tự động ở `NO_ELIGIBLE_BANK` tại lần kiểm tra đầu. Chưa có yêu cầu hoàn tất hoặc vòng hai trong dữ liệu live. Bộ regression cũ tái hiện va chạm tài khoản mẫu. Đã chạy riêng với harness tạm cấp số mẫu riêng. Ca thiếu dữ liệu DTI chuyển từ DATA_REQUIRED sang PASS sau khi nhận dữ liệu, DTI dự kiến 19,62% dưới ngưỡng 25%, FTS từ 81 lên 96, lưu hai attempt và PDF. Các ca FTS thấp, dữ liệu đủ và ngoại lệ được cấu hình không tự kích hoạt tra cứu. Nhánh vượt DTI và hard rule có bằng chứng từng phần. Phạm vi live hoàn chỉnh cho từng rule vẫn cần kiểm tra. Chưa có vòng hai live hay đối chiếu UI khi người vay từ chối, không có dữ liệu mới hoặc có thêm nghĩa vụ nợ.
- Repo chưa thấy hành động hủy **hồ sơ đang thẩm định** dành cho người vay trong route v2 và màn hồ sơ. Có hủy AutoPay và có trạng thái `CANCELLED` nội bộ. Đây là khoảng trống kiểm thử/nghiệp vụ cần xác nhận trước khi đưa vào demo.

## 5. Loading, Reload và State

- Swift unit xác nhận giữ phiên khi mất mạng hoặc Auth tạm thời lỗi, xóa phiên khi nhận 401 do thu hồi. API isolated xác nhận phiên sau Backend restart, chống xử lý kép và các trạng thái chậm của giải ngân.
- SSE isolated nhận 62 sự kiện, tiếp tục từ cursor 17 sang 18 và không nhận event bất thường trong cửa sổ timeout của ca thử. Web dùng SSE cho Admin và kết hợp tải định kỳ trong Preview. Các hiện tượng race do trình duyệt có nhiều tab và loading khi RPC/AI chậm chưa được tái hiện xuyên cả ba giao diện. Review mã ghi nhận overlay Live giữ hồ sơ mở và cursor trong bộ nhớ. Khi reload toàn trang, nó lọc sự kiện trước thời điểm stream mới bắt đầu. Chi tiết và timeline Backend vẫn có thể mở từ hồ sơ.
- Job thẩm định ghi `RPC_RETRY` cho nhiều lỗi kỹ thuật rồi lùi tối đa 300 giây/lần. Chưa thấy giới hạn số vòng cho nhánh này. Hồ sơ từng kẹt đã đóng theo audit lịch sử, không được tính là job còn kẹt ở lần đọc Supabase hôm nay.

## 6. Admin Portal và Lender Portal

- Các ca API isolated xác nhận phân quyền tổ chức, Staff, Admin, scope hồ sơ, phiên bản PDF và từ chối tài khoản ngoài phạm vi. App API không được phép dùng lớp DB runtime để sửa danh tính hoặc gọi quyền provisioner.
- QA live đối chiếu API của người vay, Admin và Lender cùng hồ sơ. Ba vai trò trả cùng policy version, số tiền 10 triệu đồng, kỳ hạn 6 tháng, kết quả CONTRACT_PASS và trạng thái hồ sơ DISBURSED. Chi tiết khoản vay ghi SETTLED. Lender tải PDF hợp lệ 115.130 byte. Những mục cần tiếp tục quan sát trên trình duyệt là cập nhật tự động của danh sách/chi tiết, dashboard theo filter, empty/error UI, auto-open Preview và hồ sơ đã xử lý có còn xuất hiện trong mục chờ không.
- PDF phải được kiểm tra theo cùng `pdfVersionId`, policy và snapshot. Có bằng chứng kiểm tra phiên bản và quyền đọc PDF trong API isolated. Chưa đối chiếu trực quan từng con số PDF với iOS và hai Portal cùng lúc.

## 7. Workflow Visualizer

- Web unit kiểm chứng thứ tự tiếp nhận, snapshot vòng 1/2, từ chối tra cứu, hiện FTS 4 thành phần, DTI từng vòng và trạng thái hủy lịch sử. API isolated kiểm tra stream, phân quyền và nối lại cursor. SSE live của hồ sơ QA trả 8 mốc phân biệt được, từ SUBMITTED/ANALYZING tới PAYOUT/DISBURSED. Lịch sử Admin sau tất toán có mốc SETTLEMENT.
- RPC xác nhận hash, ledger, Contract Address và event của bằng chứng Testnet lịch sử. Hồ sơ QA local phải xem ở `workflow.rounds[].execution.network` và `blockchain.evaluationMode`. `assessment.execution` có thể vắng đối với local, vì vậy dùng riêng trường này sẽ gây hiểu nhầm hoặc vỡ harness.
- Replay đọc timeline đã ghi theo review mã nguồn. Công cụ xuất PNG có trong Web. Chưa xác nhận tệp PNG sinh ra bằng thao tác giao diện trong đợt này. Chưa xác nhận tự bật đúng hồ sơ khi người dùng đang ở màn Admin.

## 8. Toàn vẹn dữ liệu

- Truy vấn live lần đầu cho kết quả **0** người vay có hai hồ sơ LendingRules mở, quyết định Admin trùng theo hồ sơ, khoản vay trùng theo hồ sơ, sai policy version và fingerprint quyết định lệch với bản ghi attempt.
- API isolated kiểm tra idempotency, bảo toàn snapshot/policy cũ, phiên bản báo cáo, chống giải ngân lặp và thanh toán. Đối soát live bổ sung cho kết quả 0 kỳ thanh toán thành công lặp và 0 hồ sơ có hai giải ngân thành công. Số 0001 có hai liên kết lịch sử đồng thời còn hiệu lực. Đây là tồn dư trước quy tắc chống trùng, cần xử lý có chủ đích.
- Audit giữ nguyên dữ liệu lịch sử và năm hồ sơ sạch. Chỉ sử dụng hồ sơ QA riêng cho lần chạy live và chọn nguồn VN11 tạm thời. Kiểm tra cuối xác nhận gói QA đã WITHDRAWN, hồ sơ QA không giữ liên kết ngân hàng đang hoạt động và 5 hồ sơ fixture sạch vẫn tồn tại. Không reset Supabase.

## 9. Sổ lỗi và giới hạn

| ID · Mức · Nhóm | Tái hiện và bằng chứng | Mong đợi | Phương án và ảnh hưởng |
| --- | --- | --- | --- |
| FT-QA-01 · High · Dữ liệu demo | Supabase live, VN01/BIDV 0001 có 2 hồ sơ liên kết hiệu lực. Kịch bản A01 được giữ từ trước. Nhiều dòng trong tài liệu cũ tiếp tục dùng chung số 0001. | Một liên kết hiệu lực mỗi số, vẫn giữ A01 và lịch sử. | Chốt chủ thể giữ liên kết trước khi thu hồi phần dư, phát hành số mẫu riêng cho các hồ sơ cần chạy song song. Backend, seed, iOS, tài liệu. |
| FT-QA-02 · High · QA Dataset/API | Hai suite hiện hành dừng (409 `BANK_LINK_ALREADY_IN_USE`) tại `smoke-lending-intake-demo.mjs:72` và `smoke-fts-lookup.mjs:100`. Fixture tái sử dụng số đã gắn với người khác. | Harness đi tới kết quả nghiệp vụ theo từng nhánh. | Seed số riêng cho từng người vay của harness, giữ cùng kịch bản tài chính, kiểm tra dành riêng cho chống trùng. Test Backend, tra cứu, DTI. |
| FT-QA-03 · High · State/Blockchain · Review mã | `lending-review-worker.mjs:386–390` gộp lỗi vào `RPC_RETRY` với backoff tối đa 300 giây mà không có điểm dừng cho nhánh này. Trước audit, FT-60066CA1 đã lặp do fixture Testnet không hợp lệ. Hôm nay không có job đang kẹt lúc đọc đầu. | Tách lỗi có thể thử lại với lỗi vĩnh viễn, có trạng thái terminal hoặc quy trình đối soát rõ. | Phân loại trước khi ghi retry, lưu mã nguyên nhân và xử lý snapshot hết hạn an toàn. Backend, Blockchain, iOS, Preview. |
| FT-QA-04 · Medium · Tài liệu/data | Tài liệu 15 hồ sơ ghi VN01 FTS 84 và VN08 FTS 100, dữ liệu live v2 cho 92 và 71. Văn bản còn dùng chung số giữa hồ sơ. | Bảng demo khớp v2 và chính sách đang công bố. | Tái xuất bảng từ snapshot và policy, đánh dấu bảng lịch sử. Tài liệu demo, kịch bản QA. |
| FT-QA-05 · Medium · Cấu hình/đồng bộ | Health live báo profile Testnet, gói BIV v5 và gói 15 hồ sơ lại thực thi local. Launcher live trả nguồn FTS `backend-local`, phần chuẩn bị release khác từng đòi `soroban-local`. | Hiển thị rõ profile khả dụng, deployment của gói và engine FTS thực. | Mô tả nguồn theo từng hồ sơ, tách công việc ghi bằng chứng khỏi LendingRules và dùng cùng cấu hình nếu cần tái lập. Backend, Launcher, Web, Blockchain. |
| FT-QA-06 · Medium · Nội dung/QA | QA live đọc Admin detail của ca local, `assessment.execution` vắng dù workflow có nguồn local và `blockchain.evaluationMode` chỉ rõ Soroban Local. Harness cũ dừng khi lấy `network` từ trường chỉ có bằng chứng Testnet. | Các bên có nguồn nhất quán để phân biệt local và Testnet. | Chuẩn hóa DTO hoặc quy ước đọc nguồn và cập nhật harness. Backend API, Web, iOS, Preview. |
| FT-QA-07 · Medium · Nghiệp vụ · Review mã | Tìm route và màn iOS không thấy thao tác hủy hồ sơ đang xét, dù đặc tả audit có ca hủy và DB có trạng thái `CANCELLED`. | Nếu nghiệp vụ cho phép hủy vào thời điểm này, UI/API cần thể hiện kết quả và đóng job an toàn. | Xác nhận yêu cầu trước khi thiết kế và kiểm quyền; không mô phỏng hủy bằng SQL như một ca UI PASS. Backend, iOS, Admin. |
| FT-QA-08 · Medium · Loading/Reload/State · Review mã | Quan sát mã `AdminDemoPreview.tsx`. Mở overlay Live rồi reload toàn trang. `current`, lịch sử overlay và cursor không được lưu bền, chỉ tùy chọn bật/tắt được lưu. Stream mới lọc các sự kiện đã xảy ra trước khi mở. Chưa tái hiện bằng browser. | Có cách tiếp tục xem hồ sơ đang theo dõi và hiển thị rõ lịch sử. | Khôi phục hồ sơ được chọn hoặc liên kết mở lại từ danh sách. Kiểm thử reload, đóng/mở và đổi tài khoản. Web, Preview, kiểm quyền đọc. |

Không ghi nhận lỗi Critical có bằng chứng. Giới hạn điều khiển Chrome và ScreenCaptureKit là trở ngại của lần kiểm thử, chưa được coi là lỗi FinTrust.

## 10. Ma trận nghiệm thu và thứ tự xử lý

Ma trận tổng hợp theo nhóm kiểm chứng, không cộng trực tiếp số unit test với số ca live. Những bước UI chưa thực hiện được xếp BLOCKED ngay cả khi API lớp dưới chạy thành công.

| Mã | Ca kiểm chứng | Bằng chứng | Kết quả |
| --- | --- | --- | --- |
| Q01 | Web unit và kiểm tra TypeScript | 101 unit, typecheck | PASS |
| Q02 | iOS unit | 52 unit | PASS |
| Q03 | Khôi phục phiên, thu hồi và scope tài khoản | iOS unit, API isolated | PASS |
| Q04 | Danh tính, retry, consent và quyền liên kết | API isolated | PASS |
| Q05 | Kiểm đủ 15 bộ v2 và đối chiếu 10 dòng v1 còn giữ | Supabase và tính lại | PASS |
| Q06 | Tính FTS VN11 | Live QA 100 / DTI 0 | PASS |
| Q07 | Trùng liên kết lịch sử VN01 | Supabase 2 người dùng hoạt động | FAIL |
| Q08 | Tài liệu dữ liệu demo khớp v2 | So sánh mã VN01 và VN08 | FAIL |
| Q09 | Khớp phiên bản gói và ngưỡng công bố | Supabase | PASS |
| Q10 | Hồ sơ đạt, trượt nghĩa vụ và trượt sàn | API isolated TH1–TH3 | PASS |
| Q11 | Gửi trùng và PDF trước bàn giao | API isolated | PASS |
| Q12 | Owner/Staff/Admin và cô lập tenant | API isolated | PASS |
| Q13 | Giải ngân SUCCESS, UNKNOWN, FAILED | API isolated AUTO01 | PASS |
| Q14 | Payment và AutoPay | API isolated | PASS |
| Q15 | Kiểm trực tiếp receipt Testnet lịch sử | RPC SUCCESS + ledger + event + contract | PASS |
| Q16 | Kết nối SSE và nối lại cursor | API isolated | PASS |
| Q17 | Model Preview vòng 1/2, FTS, DTI và hủy | Web unit | PASS |
| Q18 | Bộ regression intake/lookup nguyên bản chạy xuyên suốt | Hai suite dừng 409 | FAIL |
| Q19 | Xuyên iOS → Web Admin → Lender trên Supabase bằng UI | Điều khiển giao diện bị gián đoạn | BLOCKED |
| Q20 | Auto-open, replay và tải PNG trong trình duyệt | Chưa tái hiện trên browser | BLOCKED |
| Q21 | Dashboard và reload nhiều tab theo cùng hồ sơ live | Chưa quan sát trực tiếp các màn | BLOCKED |
| Q22 | Hủy hồ sơ đang xét từ iOS | Chưa có hành động sản phẩm xác định được | BLOCKED |
| Q23 | Ngăn kẹt vĩnh viễn hoặc phục hồi timeout Testnet | Review mã và trường hợp lịch sử | FAIL |
| Q24 | Không trùng hồ sơ mở, quyết định, khoản vay và policy trên live | Supabase 0 sai lệch theo các truy vấn mục 8 | PASS |
| Q25 | Trường nguồn thực thi rõ và nhất quán | Health live + API QA local | FAIL |
| Q26 | Wizard quay lại, giữ nháp, thử gửi lại trên Simulator | XCUITest fixture, 1 ca | PASS |
| Q27 | Nộp, duyệt, PDF, giải ngân và tất toán trên Supabase | Live API hồ sơ QA, 6 kỳ | PASS |
| Q28 | Tra cứu khi thiếu dữ liệu và xét duyệt vòng hai | PostgreSQL tạm, Soroban cục bộ, harness dùng số riêng | PASS |
| Q29 | Tạo giao dịch LendingRules Testnet mới xuyên UI trong đợt audit | Có RPC lịch sử và tích hợp Testnet mới riêng, chưa thực hiện giao dịch mới xuyên UI | BLOCKED |
| Q30 | Tra cứu từ chối, không có dữ liệu hoặc thêm nợ trên cùng môi trường live | Có unit mô hình và dữ liệu NO_ELIGIBLE_BANK, thiếu ca live đầy đủ | BLOCKED |
| Q31 | Chọn tài khoản QA, đăng nhập, mở lại và reload hồ sơ trên iOS | XCUITest live dùng bundle QA riêng, iPhone 17 Pro iOS 26.5, đúng hồ sơ Supabase đã tất toán | PASS |
| Q32 | Tính điểm FTS v1/v2 và DTI tại ngưỡng, thiếu dữ liệu, tra cứu vòng 2 | Bộ test tài chính với WASM Soroban cục bộ, 9/9 | PASS |
| Q33 | Giao dịch LendingRules Testnet mới cho PASS, FAIL DTI, thiếu dữ liệu và vòng hai | RPC Testnet, dữ liệu tổng hợp và PostgreSQL tạm | PASS |

Ưu tiên demo là **FT-QA-01/02/04** để các tài khoản và kịch bản dùng được lặp lại, tiếp đến **FT-QA-03** để tránh kẹt Demo, sau đó **FT-QA-05/06** để màn hình và artefact phản ánh đúng nguồn. Backend chịu phần phân loại lỗi và job, Web/iOS nhận trạng thái và hiển thị, Blockchain chốt quy trình đối soát/expiry, nhóm QA và dữ liệu chuẩn hóa fixture. FT-QA-07 cần quyết định nghiệp vụ riêng.

Bằng chứng có thể đối chiếu qua hồ sơ QA `8b627319-93a3-497a-a9a4-e9bca81157cc`, giao dịch Testnet ở mục 3 và log tạm `fintrust-qa-live-resume.log`, `fintrust-qa-ios-ui.log`, `fintrust-qa-ios-live-ui.log` và `fintrust-qa-lookup-isolated-fixtures.log`. Không đưa thông tin đăng nhập, email, tên người dùng hoặc dữ liệu nhận dạng vào báo cáo.

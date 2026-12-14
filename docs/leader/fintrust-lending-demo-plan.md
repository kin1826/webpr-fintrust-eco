# FinTrust · Kế hoạch hoàn thiện demo vay và cho vay

**Run `fintrust-lending-demo-01` · Baseline `develop` `6ee7f27` · 10/12/2026**

## 1. Kết quả cần bàn giao

Một người vay trên iOS xác minh CCCD mẫu, liên kết tài khoản mẫu, xem FTS tổng, chọn gói và nộp hồ sơ. Trên Web, ngân hàng tạo gói bằng wizard năm bước, chọn điểm sàn và chế độ giải ngân. Backend phân nhánh TH1, TH2, TH3, dùng Soroban khi hồ sơ đủ sàn và tạo báo cáo cho đúng bên. Ngân hàng mô phỏng chuyển tiền, Backend ghi hoa hồng, cập nhật dư nợ và mở quyền vay lần sau. Người vay theo dõi khoản vay, thanh toán và thử cả Free và AutoPay. Web Admin và Lender Portal cùng đọc đúng hồ sơ, quyết định và khoản vay từ API.

Demo dùng dữ liệu giả lập và một PostgreSQL chung cho Web/iOS. Phạm vi chính là TH1–TH3, hai kiểu giải ngân, khóa hồ sơ, hoa hồng, AutoPay và ghi chậm trả. Wizard, versioning gói, thống kê/Excel, quyền Staff và việc tạm dừng tổ chức có nghiệm thu riêng. Giao dịch bank, KYC và thu phí AutoPay chạy qua adapter mô phỏng. Kế hoạch tái sử dụng [sơ đồ LendingRules](./fintrust-lending-rules.md), hợp đồng v2, Proof Contract, báo cáo PDF, outbox và bộ seed v0.4. Bản đặc tả gửi kèm là tài liệu tham chiếu. Các quyết định cụ thể dưới đây theo yêu cầu trong chat.

## 2. Đội, worktree và phạm vi ghi

| Đợt | Người phụ trách | Worktree và phạm vi | Prompt |
| --- | --- | --- | --- |
| A · Nền tảng | Leader | `fintrust-pr/` · tài liệu, sổ giao việc, review và tích hợp | Kế hoạch này |
| A → B | Codex Backend | `../fintrust-worktree-codex` · `services/api/`, `supabase/`, hợp đồng HTTP trong `packages/contracts/v0.2/`, smoke Backend | [CODEX(BACKEND)](../prompts/lending-demo/BACKEND.md) |
| A | Codex Blockchain | `../fintrust-worktree-blockchain` · `blockchain/`, ABI, vector, bằng chứng chạy contract | [CODEX(BLOCKCHAIN)](../prompts/lending-demo/BLOCKCHAIN.md) |
| B | Antigravity Web | `../fintrust-worktree-web-lender-floor` · `apps/web/`, cả Lender Portal và FinTrust Admin | [WEB](../prompts/lending-demo/WEB.md) |
| B | Antigravity iOS | `../fintrust-worktree-gemini-ios` · `apps/ios/`, hành trình người vay | [IOS](../prompts/lending-demo/IOS.md) |

Đợt A có ba phiên gồm Leader và hai Codex. Đợt B có bốn phiên gồm Leader, Backend, Web và iOS sau khi Blockchain đã bàn giao ABI, mã contract, vectors và local smoke. Backend duy trì cùng phiên. Nếu cần Blockchain sửa qua review, Leader luân phiên một vị trí worker đang chờ vào đợt sửa. Mỗi worker chỉ nhận prompt đúng vai trò. `READY`/`ACK` chuyển đầu vào theo phạm vi đã giao.

### Baseline đã kiểm trước khi phát lệnh

| Worktree | HEAD đã thấy | Xử lý khi mở phiên |
| --- | --- | --- |
| Backend | `43e1317` | Có chỉnh sửa `docs/prompts/CODEX.md`. Giữ nguyên. Kiểm đường baseline có chạm file đó hay không. Chỉ cập nhật baseline khi giữ được diff; nếu có giao nhau, báo Leader và làm phần đọc/thiết kế trước. |
| Blockchain | `d1fe65d` | Sạch tại lần kiểm. `develop 6ee7f27` đã chứa scoring. Chuẩn bị nhánh `feat/lending-demo-blockchain` trên baseline chung. |
| Web điểm sàn | `e2f0794` | Sạch tại lần kiểm. Chuẩn bị nhánh `feat/lending-demo-web` trên baseline chung. Worktree Web cũ có WIP Admin/Lender. Leader đối chiếu WIP với các màn cần sửa và chỉ nhận bàn giao khi diff đã được review. |
| iOS | `7e3436f` | Sạch tại lần kiểm. `develop` đã chứa bản iOS hiện có. Chuẩn bị nhánh `feat/lending-demo-ios` trên baseline chung. |

Backend dùng nhánh `feat/lending-demo-backend`. Trước khi đổi nhánh, kiểm lại `pwd`, `git status --short --branch`, `git rev-parse HEAD` và `git merge-base --is-ancestor HEAD 6ee7f27`. Giữ nhánh cũ và mọi diff của người dùng. Worker không merge `develop`, force-push, reset, stash hay cherry-pick hộ worker khác. Nếu mã ngoài phạm vi thực sự cần sửa, ghi đường dẫn và đề nghị chuyển đúng vai trò. [Quy trình Git của repo](../06-GIT-WORKFLOW.md)

## 3. Quyết định nghiệp vụ và hợp đồng cần khóa ở M0

| Phần | Quy ước để các worker dùng chung |
| --- | --- |
| Mức điểm | FTS tổng là số nguyên `0–100`. Tái sử dụng `FTS-DEMO-5-V1` và đưa hai điểm thành phần dòng tiền/khả năng trả nợ hiện có ra từ engine để lưu. Điểm tiết kiệm, dự phòng, ổn định thu nhập chỉ đi vào rule khi có fixture và quy tắc đã định nghĩa, dùng `null` khi thiếu. Mỗi policy ghi rõ rule nào bật, ngưỡng nào bắt buộc. Đặt ngưỡng thử trong fixture demo có phiên bản. |
| Tài chính và FTS | Lưu snapshot nguồn, assessment theo phiên bản model, thành phần, phiên bản trạng thái dư nợ và lịch sử trả. Chuẩn hóa tất cả số tiền bằng VND nguyên, tỷ lệ so sánh dùng basis point nếu cần. Gộp nợ ngoài FinTrust có xác nhận với nợ FinTrust theo mã tham chiếu nguồn để tránh đếm hai lần. Lưu thời điểm cập nhật, dùng assessment mới khi nộp lại. |
| Hiệu lực và khóa hồ sơ | Một hồ sơ chưa xử lý xong theo mỗi người vay, qua tất cả gói và tổ chức. Request retry cùng idempotency key trả hồ sơ cũ. Request khác khi gate đang khóa trả `409 APPLICATION_IN_PROGRESS` và câu “Bạn đang có gói vay cần xử lý, vui lòng đợi”. Khóa từ lúc nhận tới lúc từ chối/hủy hợp lệ hoặc hoàn tất giải ngân và cập nhật nghĩa vụ/FTS. Lỗi chưa rõ giữ gate cho đến đối soát. |
| Công bố gói | Bản nháp có thể sửa. Phiên bản đã công bố lưu điều khoản, điểm sàn, kỳ vọng, chế độ giải ngân, người/thời gian xác nhận và phiên bản policy. Chỉ hiển thị công khai sau khi policy đã đồng bộ. Ẩn chặn nộp mới, giữ hồ sơ và kỳ trả cũ. Nếu cần thay điều khoản thì tạo phiên bản mới. Gói lịch sử chưa có policy tiếp tục chạy theo hợp đồng cũ. |
| Kết quả xét duyệt | `CONTRACT_PASS`, `CONTRACT_FAIL`, `FLOOR_NOT_MET` là outcome có nguồn tương ứng. `DATA_REQUIRED`, lỗi RPC và lỗi đầu vào là trạng thái xử lý, tách khỏi kết quả xét. Lý do của Admin/ngân hàng là bản ghi quyết định có actor, timestamp và audit. Giữ nguyên outcome nguồn khi Admin duyệt ngoại lệ. |
| Giải ngân | Ngân hàng xác nhận trong wizard rằng `AUTO` áp dụng cho cả duyệt Contract và ngoại lệ Admin. `MANUAL` đưa hồ sơ vào hàng chờ ngân hàng. Điều khoản được người vay chấp thuận trước khi gửi yêu cầu chuyển tiền. Ghi đúng người hoặc quyền ủy quyền trong quyết định. Khoản vay chỉ `ACTIVE` sau xác nhận ngân hàng. Dùng khóa giao dịch giải ngân để yêu cầu gửi lại an toàn, đối soát kết quả chưa rõ trước khi thử lại. |
| Báo cáo | Sau khi có kết quả TH1–TH3, Backend chốt dữ liệu, dùng Gemini tạo phần diễn giải và template render PDF. Bản Admin đọc theo quyền. Lender chỉ thấy thông báo đang phân tích cho tới khi có sự kiện chuyển giao. Lỗi Gemini dùng dữ liệu đã chốt để render fallback, ghi rõ nguồn `GEMINI`/`TEMPLATE_FALLBACK`. Điểm và kết quả chính thức đến từ Backend/Contract. |
| Hoa hồng | 50 basis points trên số tiền thực tế giải ngân. Demo đề xuất làm tròn nửa lên tới đồng bằng phép toán nguyên, để ghi sổ nhất quán. Ghi một bản ghi cho một lần xác nhận giải ngân theo mã provider/payout. Tách phát sinh, đối soát, đã nhận và đảo bút toán. |
| Lịch trả và AutoPay | Free nhận nhắc 3/1 ngày. AutoPay thêm 10/5 ngày, kiểm số dư và thanh toán theo ủy quyền. Giả định triển khai là 19.000 ₫ thu một lần cho toàn kỳ hạn của khoản vay được chọn. Bank mô phỏng xác nhận trả trước/sau hạn. Tác vụ theo lịch dùng ngày nghiệp vụ `Asia/Ho_Chi_Minh`, khóa theo kỳ trả và loại sự kiện để gửi lặp an toàn. |
| Phân quyền và dữ liệu | Owner/Manager thống kê và Excel theo tổ chức. Staff chỉ xử lý hồ sơ thủ công được phân công. Admin xét ngoại lệ, quản trị tổ chức và đối soát. iOS nhận FTS tổng và lý do phù hợp với người vay. CCCD, dữ liệu thật, chi tiết báo cáo và khóa nằm ngoài payload Gemini free, giao dịch Testnet và nhật ký điều phối. |

### 3.1. Ranh giới ABI `lending-rules-v1`

Blockchain viết đặc tả tại `blockchain/lending/docs/ABI.md` hoặc đường dẫn tương đương trong `blockchain/`, rồi Backend đối chiếu với adapter trước khi khóa. Đặc tả phải chốt tên Soroban, kiểu byte, đơn vị, trật tự input, role được phép gọi, TTL, event schema, cách tăng phiên bản dữ liệu và cách lấy kết quả sau RPC timeout. Gói dữ liệu tối thiểu gồm mã hồ sơ opaque, mã policy/phiên bản, mã borrower demo opaque, revision, hạn hiệu lực, tổng điểm, điểm thành phần bắt buộc, dư nợ/nghĩa vụ dự kiến, lịch sử trễ, số tiền và số tháng. Contract tự so sánh và trả `PASS`/`FAIL` cùng mã rule. Dữ liệu cũ/sai quyền/sai định dạng trả lỗi riêng. Gửi lại cùng hồ sơ/lần xét và cùng hash đầu vào đọc cùng quyết định. Kết hợp cùng mã lần xét với payload khác trả xung đột. Các tác vụ dấu vết giải ngân hoặc chậm trả có thể dùng Proof Contract có sẵn với event reference và dữ liệu hash riêng theo loại.

Điều kiện kiểm phân biệt tối thiểu gồm `FTS_FLOOR`, các rule thành phần đã bật, `PROJECTED_OBLIGATION`, `ACTIVE_OVERDUE`, `LATE_HISTORY`. Policy có ngưỡng sàn, số tiền/kỳ hạn được phép, ngưỡng từng điểm được bật, giới hạn nghĩa vụ và điều kiện trễ. Backend precheck sàn để giữ luồng TH3, Contract vẫn kiểm sàn khi được gọi. Trường hợp điểm bằng sàn đạt kiểm tra sàn. Dư nợ đang hoạt động tham gia quyết định qua mức nghĩa vụ và lịch sử. Blockchain cung cấp tối thiểu một vector có khoản vay hiện hữu vẫn đạt và một vector dư nợ mới làm không đạt.

### 3.2. Ranh giới HTTP `lending-demo-api-v1` trên API v2

Backend sở hữu OpenAPI, contract Markdown và fixture trong `packages/contracts/v0.2/`. Bảng dưới là các nhóm giao diện phải công bố. Backend giữ path/method hiện có khi tương thích, ghi đường dẫn thật trong checkpoint `BE-01` và cập nhật ví dụ ở từng mốc. Web/iOS căn cứ vào hợp đồng đã xác nhận.

| Nhóm | Request và phản hồi phải chốt | Quyền và trạng thái biên cần ví dụ |
| --- | --- | --- |
| Catalog và policy | Draft CRUD theo khả năng hiện có, xác nhận sàn/nội dung, gợi ý AI có kỳ vọng, `suggestionFingerprint`, chọn chế độ, xem policy, publish, hide, tạo version mới. | Owner/Manager phù hợp, lỗi sửa bản public, gợi ý cũ, policy chưa đồng bộ, tạm dừng tổ chức. |
| Borrower và hồ sơ | FTS tổng, khả năng nộp, submit hiện có, idempotency key, response ổn định có application ID, trạng thái và thông báo. Accept terms, khoản vay, kỳ trả, thanh toán và AutoPay. | 409 khi đang có hồ sơ, 422 khi thiếu điều kiện bắt buộc, lỗi dữ liệu tài chính còn làm lại được, lý do từ chối công khai đúng quyền. |
| Quyết định và báo cáo | Chốt trường outcome, mã lý do, xử lý RPC, view PDF/version, xét ngoại lệ, xét ngân hàng, xem tình trạng giải ngân. | View Admin, Owner/Manager, Staff được phân công, lender chưa nhận hồ sơ, tổ chức khác và borrower. |
| Dashboard và xuất dữ liệu | Số lượng hồ sơ/trạng thái, số tiền giải ngân, khoản vay hoạt động/quá hạn, hoa hồng theo phạm vi, bộ lọc, tệp `.xlsx`. | Đúng tổ chức, đúng khoảng thời gian, số 0, dữ liệu trống, API từ chối Staff. |
| Runtime demo | Seed/fixture, khởi động API và Bank mô phỏng, thiết lập đồng hồ demo, kích hoạt job và reset cục bộ. | Idempotency webhook, pending/unknown/reconciled, xử lý nhiều kỳ cùng ngày, cách nhận biết môi trường demo. |

Trạng thái UI ưu tiên mapping từ DTO, gồm **Đang phân tích**, **Chờ Admin**, **Chờ ngân hàng**, **Chờ chấp thuận điều khoản**, **Đợi giải ngân**, **Đang đối soát**, **Đang vay**, **Đã từ chối** và **Đã tất toán**. Backend chốt enum thực lưu và mapping legacy trong contract. Web/iOS giữ trạng thái tải/lỗi/thử lại tách khỏi trạng thái hồ sơ. CTA lấy khả năng từ API hoặc xác minh lại khi thao tác.

## 4. Các mốc và điều kiện mở việc

| Mốc | Gói việc | Làm song song được | Đạt mốc khi |
| --- | --- | --- | --- |
| **M0 · Baseline và hợp đồng** | `BE-01`, `BC-01` | Backend draft OpenAPI/state/fixtures. Blockchain draft ABI/vectors. Leader review tính tương thích và những điều kiện tài chính có thể sửa theo phiên bản. | Chốt contract `lending-demo-api-v1`, `lending-rules-v1`, phân loại lỗi, khóa hồ sơ và cách đối chiếu revision. |
| **M1 · Nền xét duyệt** | `BE-02`, `BC-02`, `BC-03` | Backend migration, ledger trạng thái, seed, precheck. Blockchain contract/module, auth, version và lỗi. Adapter Backend chạy với vectors rồi nối ký/xác nhận thật. | Local có thể tạo policy, đánh giá ca đạt/không đạt/dữ liệu cũ và lấy lại kết quả; luồng v0.4 cũ qua smoke. Blockchain bàn giao để mở slot Web/iOS. |
| **M2 · Luồng hồ sơ và wizard** | `BE-03`, `WEB-01`, `WEB-02`, `IOS-01` | Web dựng wizard/portal với fixture đã khóa và nối từng API khi sẵn. iOS nối nộp và theo dõi hồ sơ. Backend hoàn thiện ba nhánh và báo cáo. | Cùng application ID nhìn được trên iOS và Web đúng quyền. TH1, TH2, TH3 và cả hai kết quả Admin chạy được. |
| **M3 · Giải ngân và vòng đời** | `BE-04`, `BE-05`, `WEB-03`, `IOS-02` | Backend bank simulator, hoa hồng và lịch xử lý. Web nối hiển thị giải ngân/hoa hồng; iOS nối chấp thuận điều khoản, khoản vay, thanh toán và AutoPay. | Có giải ngân `AUTO`/`MANUAL`, một hoa hồng mỗi payout, FTS cập nhật, nhắc đủ mốc, proof sự kiện trễ và ca vay lại. |
| **M4 · Quản trị và đóng gói demo** | `BE-06`, `WEB-04`, `IOS-03`, `GATE-04` | Bổ sung quyền export, dashboard, tạm dừng tổ chức, bộ smoke end-to-end và runbook. Checklist trên một API; review diff/tích hợp sau từng checkpoint. | Leader chạy nghiệm thu, khóa mốc commit và ghi tình trạng từng ca, gồm chế độ legacy và giới hạn môi trường. |

### 4.1. Breakdown theo owner

| ID | Owner | Công việc và kết quả cụ thể | Phụ thuộc và nghiệm thu |
| --- | --- | --- | --- |
| `BE-01` | Backend | Lập bảng transition và nguồn quyết định, đề xuất schema/giao dịch/DTO, fixture mẫu cho cả ba nhánh. Ghi rõ call path tái sử dụng và cách migration dữ liệu cũ. | M0. Leader và Blockchain kiểm ABI mapping, Web/iOS đọc được fixture. |
| `BC-01` | Blockchain | ABI, policy schema, attestation revision, event, lỗi, storage và bộ vector Rust/Backend. | M0. Backend chạy vector hoặc kiểm bằng script, ACK trước khi nối. |
| `BE-02` | Backend | Migration trạng thái adjudication, borrower gate, snapshot/điểm thành phần, policy bất biến, seed theo version. Nối create/suggest/publish/hide và worker policy sync. | `BE-01`, `BC-01`. Migrate dữ liệu cũ, hai hồ sơ khác gói chỉ một hồ sơ được nhận. Chống ghi đúp và test ngưỡng bằng sàn. |
| `BC-02` | Blockchain | Code `LendingRules`, quyền tách, phiên bản gói/borrower, evaluate và readback. Giữ scoring/proof cũ qua regression. | `BC-01`. Test PASS, đủ sàn trượt thành phần, nợ mới, quá hạn, snapshot lỗi, thiếu chữ ký và lặp request. |
| `BC-03` | Blockchain | Đóng gói WASM, lệnh chạy, event/proof convention, nghiệm thu local/Stellar demo theo môi trường. Gửi bytes format, tx hash đã xác nhận nếu có, cách restore/reconcile. | `BC-02`. Backend xác minh payload, đã đọc kết quả, và bàn giao để mở đợt B. |
| `BE-03` | Backend | Branch TH1–TH3, worker đánh giá, report payload bất biến, Gemini/fallback, xem PDF theo quyền, quyết định Admin, notify ngân hàng theo hai pha, audit và retry. | `BE-02`, `BC-02`. TH3 không phát job `evaluate`. Không đưa lỗi RPC vào Admin như tín dụng fail. Lender chưa được xem PDF trước chuyển giao. |
| `WEB-01` | Web | Wizard 5 bước, bản nháp, lời kỳ vọng, hướng dẫn điểm, hai đường AI/nhập tay, confirmation theo bước, phiên bản mới/ẩn, trạng thái đồng bộ. | `BE-01` fixture. `BE-02` để nối API. Kiểm browser đường manual/AI và hủy panel tự động. |
| `WEB-02` | Web | Hàng chờ Admin ngoại lệ, trạng thái lender đang phân tích và từng kết quả, PDF theo quyền, lý do duyệt/từ chối, phân công Staff khi duyệt thủ công. | `BE-03` API. Kiểm cùng application ID từ iOS và Staff/Owner khác vai trò. |
| `IOS-01` | iOS | FTS tổng, cảnh báo điểm sàn, submit retry, khóa hồ sơ, lịch sử trạng thái, lý do từ chối, làm mới FTS, nhãn mô phỏng. | `BE-01` fixture, `BE-03` live. Thử hai hồ sơ, retry và mở lại sau đăng nhập. |
| `BE-04` | Backend | Terms và Auto/Manual, Bank simulator và callback/reconcile, atomic settlement khoản vay/lịch trả/hoa hồng và cập nhật snapshot. | `BE-03`. Hai chế độ và ba nguồn xét đúng quyền; callback gửi lại không ghi trùng; unknown không nhả gate. |
| `BE-05` | Backend | Trả tay, AutoPay thu phí/ủy quyền riêng từng loan, đồng hồ demo, mốc nhắc, cảnh báo số dư, ghi overdue hằng ngày và recompute FTS. | `BE-04`. Kiểm paid skip, insufficient, late mỗi ngày, trả bù, tất toán, proof retry. |
| `WEB-03` | Web | Màn theo dõi giải ngân, hoa hồng, giao dịch chưa rõ, dashboard theo kỳ và chỉ số hợp lệ theo role. | `BE-04`, `BE-05`. Kiểm đúng số tiếp nhận/giải ngân/hoa hồng và có filter. |
| `IOS-02` | iOS | Accept terms, nhận tiền mô phỏng, khoản vay/kỳ trả/biên nhận, trả tay, mua AutoPay, hủy ủy quyền và nhắc quá hạn. | `BE-04`, `BE-05`. Kiểm 19K/mỗi loan, thông báo tới đúng khoản, quyền và trạng thái lỗi mạng. |
| `BE-06` | Backend | Thống kê + `.xlsx` theo quyền, pause/stop guard, migrate/seed có thể chạy lại, smoke demo và runbook. | `BE-03`–`BE-05`. Test lịch sử, tổ chức khác, staff 403, stop còn nghĩa vụ bị chặn. |
| `WEB-04` | Web | Hoàn tất Excel và chức năng tạm dừng/ngừng tổ chức, regression responsive và quyền đối tác. | `BE-06`. Xuất tệp hợp lệ, ẩn gói public, giữ truy cập hồ sơ cũ đúng quyền. |
| `IOS-03` | iOS | Simulator full flow, VoiceOver/Reduce Motion, đăng nhập lại, đọc cùng bản dữ liệu, báo cáo lỗi/ảnh nghiệm thu. | `IOS-01`, `IOS-02`. Có bằng chứng tại scheme `FinTrust` và tên simulator đã dùng. |
| `GATE-04` | Leader | Xác minh branch/migration/fixture, gộp checkpoint vào nhánh review, chạy smoke và demo chéo. Chốt candidate, báo các giới hạn đã quan sát. | Toàn bộ mốc liên quan đã review, trạng thái `Done` có bằng chứng độc lập. |

## 5. Quy trình giao việc và tích hợp

1. **Phát prompt.** Leader gửi nguyên file prompt qua phiên trong worktree tương ứng. Lần mở đầu mỗi worker xác nhận `ACK` kèm `pwd`, branch, HEAD, diff đang có và mốc đầu tiên. Chỉ xác nhận worker đã nhận khi có output từ phiên đó. Repo chính dùng để đọc tài liệu và review qua Git.
2. **Một checkpoint theo mốc.** Worker ghi status `Todo`, `Doing`, `Blocked`, `Review` hoặc `Done` trong report. `READY` gồm `runId`, ID mốc, revision hợp đồng, commit, branch/worktree, cách chạy, kết quả test và hạn chế. Người dùng checkpoint mở đúng commit/fixture, chạy smoke tối thiểu và ghi `ACK`. Khi có vấn đề cần xử lý ghi `BLOCKED`/`NEEDS_REVIEW` với log tóm tắt và người sở hữu phụ thuộc.
3. **Trao đổi tín hiệu.** Dùng sổ của run này trong [checkpoint Leader](./fintrust-lending-demo-checkpoint.md) và cơ chế `mes.md` hiện có nếu phiên có quyền. Watcher cũ mặc định run khác và giới hạn phase; giai đoạn này Leader chuyển tín hiệu qua phiên worker và kiểm checkpoint thủ công. Team nhận đúng prompt mới để mở phần việc khác phạm vi.
4. **Commit và review.** Mỗi worker commit theo ID mốc nếu quyền Git cho phép. Leader review `git diff --stat`, nội dung thay đổi và bằng chứng test. Nếu Git metadata khóa ghi, worker báo diff/file và môi trường đã test. Leader giữ `develop` ở mốc tốt gần nhất, mở nhánh ứng viên `integration/lending-demo` để kiểm tổ hợp trước khi cập nhật nhánh tích hợp chính. Gộp tài liệu contract → Blockchain → Backend/schema → Web/iOS. Nếu cần tách commit dữ liệu, migrate từ baseline đã có v0.4 và từ DB trống.
5. **Đối soát hai phía.** Mỗi lần tạo hồ sơ kiểm ID từ iOS, API, Admin và Lender. So outcome, quyết định, khoản vay và giao dịch. Với test lỗi, kiểm cả bản ghi DB/outbox và phản hồi UI. Một `Done` worker cần Leader xác minh trước khi đóng mốc chung.
6. **Môi trường chạy.** PostgreSQL cục bộ, Auth demo, API v2 và Web chọn cổng rảnh, iOS Simulator trỏ cùng API. Khi có cấu hình Testnet/Gemini demo phù hợp, dùng dữ liệu giả lập và ghi nguồn kết quả. Khi chạy local, báo rõ mode `Soroban local`, `template fallback` hoặc `bank simulator`. Không dùng reset/seed của run này vào database đang phục vụ demo khác.

## 6. Ma trận nghiệm thu demo

| Ca | Hành động | Kết quả quan sát và bằng chứng |
| --- | --- | --- |
| `D01` Onboarding | Xác minh mẫu, liên kết, tính điểm, đăng nhập lại. | iOS hiển thị FTS tổng. DB có snapshot/điểm thành phần/version đúng người. |
| `D02` Wizard | Tạo gói thủ công, thử panel Công thức → Đồng ý, thử panel → AI, sửa kỳ vọng làm stale gợi ý, hủy rồi chấp thuận policy tự động. | Điều hướng năm bước, checkbox hoạt động đúng, lưu đúng ngưỡng và policy, ghi actor + timestamp. |
| `D03` TH1 | Nộp hồ sơ FTS bằng sàn và vượt các rule. | PASS Soroban, PDF, tự duyệt FinTrust. Lender thấy đúng hồ sơ, Admin không có tác vụ phải duyệt. |
| `D04` TH2 | Đủ sàn nhưng thiếu ngưỡng thành phần hoặc vượt nghĩa vụ. | FAIL và lý do đúng rule. Thử Admin từ chối có lý do và chấp thuận trên hai hồ sơ mẫu. Lender chỉ nhận báo cáo sau chấp thuận. |
| `D05` TH3 | Dưới sàn vẫn nộp được khi các precheck khác đạt. | `FLOOR_NOT_MET`, số lần gọi `evaluate` bằng 0. Thử hai quyết định Admin và kiểm quyền báo cáo. |
| `D06` Retry và đa hồ sơ | Nộp song song hai gói; gửi lại cùng key; mô phỏng RPC timeout và payout UNKNOWN. | Một hồ sơ mới, các request lặp an toàn, khóa giữ tới đối soát và cập nhật assessment. Sau giải ngân hồ sơ kế tiếp dùng revision mới. |
| `D07` Giải ngân và commission | Chạy `AUTO` cho PASS và ngoại lệ, `MANUAL` với Staff/Owner, callback thành công gửi lặp. | Có chấp thuận điều khoản, tôn trọng ủy quyền, có lịch trả, một bút toán hoa hồng và số đúng, Admin xem được. |
| `D08` Free / AutoPay | Tiến đồng hồ qua 10/5/3/1 ngày, thử thiếu số dư, trả tay trước AutoPay, retry thanh toán. | Free chỉ nhận 3/1, AutoPay nhận 10/5/3/1, alerts đúng khoản, một lần kích hoạt 19K/loan, tránh trả hai lần. |
| `D09` Trễ nợ | Ngân hàng xác nhận chậm, chạy lại cùng ngày rồi tiến một ngày, trả bù, nộp lại. | Một proof và một thông báo cho mỗi ngày/kỳ, trả bù giữ lịch sử, điểm hoặc kết quả rules phản ánh trễ. |
| `D10` Versioning và quyền | Ẩn phiên bản cũ, công bố phiên bản mới, export Owner/Manager, thử Staff và tổ chức khác, pause/stop. | Khoản cũ giữ lãi/điều khoản. Staff chỉ xử lý hồ sơ thủ công được giao. Excel có dữ liệu đúng quyền. Tổ chức còn khoản vay chỉ được tạm dừng. |
| `D11` Lỗi và legacy | Gemini 429, PDF fallback, RPC lỗi, test auth/authz và hồ sơ từ trước migration. | Báo cáo được tạo bằng template. Hồ sơ còn xử lý khi RPC lỗi. Đọc được dữ liệu cũ và quyền truy cập giữ đúng. |

Các lệnh đã có để tái sử dụng gồm `node --test services/api/test/blockchain-proof-v03.test.mjs services/api/test/lender-floor-v04.test.mjs`, `npm run smoke:full-demo`, `npm run typecheck -w @fintrust/web`, `npm run test -w @fintrust/web`, `npm run build -w @fintrust/web`, `cargo test --manifest-path blockchain/Cargo.toml --workspace` và `xcodebuild -list -project apps/ios/FinTrust.xcodeproj`. Worker ghi môi trường/lệnh phù hợp và các smoke mới của đợt trong report. Leader dùng ba lượt trình diễn gồm wizard và nộp → xét duyệt/giải ngân → trả nợ/FTS lần sau, theo một bộ seed có thể lặp lại.

## 7. Các đầu vào có thể bổ sung sau khi code đã chạy demo

| Đầu vào | Cách tiếp tục khi chưa có |
| --- | --- |
| Công thức kinh tế, ngưỡng từng thành phần, giới hạn nghĩa vụ, điểm phạt trễ | Hợp đồng và fixture dùng policy riêng cho demo, có phiên bản và seed số liệu minh họa. Khi có bảng chính thức, thêm model hoặc policy mới và chạy lại vectors. |
| Folder và mẫu PDF của Bằng | Giữ interface render hiện có, dùng một bản PDF demo có cấu trúc. Bàn giao vị trí thay mẫu, dữ liệu truyền vào và test đầu ra để thay sau. |
| Gemini API key và model | Cấu hình server của môi trường demo. Luồng có fallback và ghi rõ nguồn. Khi cấu hình thật, chạy một ca floor và một ca PDF rồi kiểm dữ liệu gửi đi chỉ là giả lập. |
| Stellar Testnet cho deployment mới | Blockchain bàn giao WASM, manifest, lệnh local và bằng chứng local trước. Leader ghi transaction hash Testnet sau khi có RPC, account demo và cấu hình đã xác nhận. |
| Cách tính AutoPay hoặc ngoại lệ cần thay | Thiết kế giữ snapshot điều khoản đã chấp thuận, áp dụng phiên bản mới cho khoản/gói mới theo quyết định tiếp theo. |

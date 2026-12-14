# FinTrust v0.4 · Kế hoạch hoàn thiện vòng đời khoản vay và Stellar Testnet

**11/12/2026 · Đề xuất chờ Bằng xác nhận · Baseline `a6b41a1` trên `integration/lending-demo`**

Phạm vi đợt này gồm khóa trả nợ, vòng đời khoản vay, đồng bộ và bằng chứng Testnet. Gemini thật cho điểm sàn và diễn giải, cùng thay mẫu PDF, chuyển sang đợt sau theo chỉ đạo mới nhất. Giữ gợi ý mô phỏng và PDF hiện có để chạy xuyên luồng. Các khoản vay, ngân hàng và dữ liệu dùng cho Testnet là demo giả lập.

## Hiện trạng đối chiếu

Đối chiếu đặc tả nghiệp vụ mục 1–12, [feedback thanh toán](./fintrust-demo-feedback-2026-12-11.md), [checkpoint tích hợp](./fintrust-lending-demo-checkpoint.md), code tại baseline và bằng chứng test đã lưu. `develop` hiện ở `6ee7f27`; cần xuất phát từ `a6b41a1` để giữ UI Admin/Lender đã hợp nhất, sửa decode iOS, polling và sửa trạng thái ngoại lệ AUTO. Đây là rà soát phục vụ lập kế hoạch, dựa trên code và các lượt kiểm đã ghi nhận.

| Phân loại | Hạng mục | Việc còn lại |
| --- | --- | --- |
| **Đã hoàn thành** | Onboarding CCCD/ngân hàng mẫu, FTS tổng trên iOS, wizard và versioning gói, một hồ sơ đang xử lý, UI Admin/Lender, phân quyền nền, PDF mẫu theo vai trò. Người dùng đã test AUTO-01, xem khoản vay, trả một kỳ và AutoPay. | Tái sử dụng. Chạy hồi quy trên candidate cuối. |
| **Chưa hoàn thiện** | Lịch đã cộng tháng nhưng `prepareInstallmentDebit` chưa khóa theo ngày và thứ tự kỳ. Đã có khóa giao dịch/replay trước và sau provider. Ngày lập lịch hiện lấy ngày nghiệp vụ lúc ghi sổ. | Chốt ngày theo thời điểm giải ngân xác nhận, kiểm khóa ở Backend và trạng thái khóa trên iOS. Giữ cơ chế recovery đang đạt. |
| **Chưa hoàn thiện** | Tái tính nghĩa vụ/FTS có đường chạy khi giải ngân, khi thanh toán và khi cập nhật quá hạn. Có trạng thái khoản vay tất toán và phí AutoPay theo khoản. | Kiểm từ đồng bộ nguồn mới đến đóng khoản, số liệu không trùng, revision mới được dùng khi nộp lại. Kiểm AutoPay ngừng hiệu lực khi tất toán, lịch sử và proof vẫn đọc được. Baseline tính FTS từ nghĩa vụ tài chính và dùng dữ liệu trễ trong rule. Chỉ áp mức phạt FTS nếu có công thức đã chốt. |
| **Chưa hoàn thiện** | Có Proof Contract v0.3, adapter Testnet, outbox và bằng chứng v0.3 lịch sử. v0.4 đã tạo proof giải ngân và quá hạn theo ngày, thử bằng mock. | Xác minh lại deployment hiện dùng được. Nối cả vòng đời vào Testnet và chạy receipt/readback mới. Giao dịch v0.3 lịch sử không đại diện cho test v0.4. |
| **Chưa triển khai** | Adapter Testnet cho **LendingRules**. Backend hiện chọn `soroban-local` hoặc fixture cho đánh giá. Proof riêng cho quyết định ngoại lệ, hoa hồng, khoản trả và tất toán chưa có trong lifecycle hiện tại. | Triển khai RPC Testnet thực, tái sử dụng ABI, proof worker và outbox. Thêm các loại bằng chứng còn thiếu theo bảng dưới. |
| **Cần kiểm thử lại** | TH1/TH2/TH3, từ chối, Staff manual, ngoại lệ AUTO sau sửa `a6b41a1`, terms, payout, hoa hồng, Excel, AutoPay, quá hạn, tất toán, Web/iOS cùng dữ liệu. | Chạy E2E một lần trên bản hợp nhất với API chung, bằng chứng Testnet và ngân hàng mô phỏng. |
| **Chưa triển khai live · để sau** | Gemini thật cho gợi ý điểm sàn và diễn giải báo cáo. Mẫu PDF theo vai trò đã có. | Giữ template/fallback hiện có. Đợt này không thay mẫu hoặc nối API key. |

**Điểm cần chốt khi duyệt plan.** Đặc tả đính kèm yêu cầu ngân hàng xác nhận riêng quyền tự giải ngân ngoại lệ, mặc định tắt. Demo hiện tại dùng một xác nhận AUTO đã ghi rõ bao gồm ngoại lệ và Bằng đã test. Đề xuất giữ căn cứ ủy quyền của phiên bản gói hiện hữu. Với bản gói tạo mới, tách xác nhận ngoại lệ, mặc định tắt. AUTO thiếu quyền ngoại lệ chuyển ngân hàng xét tay. Nếu Bằng xác nhận tiếp tục dùng một xác nhận rõ phạm vi cho cả hai, giữ giao diện hiện tại và chỉ bổ sung ca nghiệm thu theo quyết định đó. Khoản vay và hồ sơ cũ luôn giữ policy đã chốt.

## Ranh giới On-chain / Off-chain

| Nghiệp vụ | Stellar Testnet | Backend/PostgreSQL |
| --- | --- | --- |
| Chính sách và phiên bản gói | **Thực thi** đăng ký/đọc lại phiên bản rule bất biến, ngưỡng số và quyền ghi. Có xác nhận và kiểm lại cùng policy/version trước mở nhận hồ sơ. | Điều khoản đầy đủ, lịch sử ẩn/công bố, kỳ vọng, tenant, nội dung ủy quyền và người chấp thuận. Hồ sơ ghim phiên bản. |
| Bằng chứng hồ sơ | **Proof Contract** ghi commitment cùng mã tham chiếu không mang thông tin nhận dạng, phiên bản và event theo contract hiện có. | Hồ sơ, consent, snapshot, PDF và dữ liệu kiểm chứng commitment. |
| Điều kiện xét duyệt | **LendingRules** kiểm người gửi được ủy quyền, policy, hạn và revision snapshot, sàn/thành phần, số tiền/kỳ hạn, nghĩa vụ và lịch sử trễ theo rule đã chốt. Chỉ dùng input tài chính **giả lập** trên Testnet. | Xác minh CCCD, hợp nhất nghĩa vụ, tính FTS, chuẩn hóa input, khóa hồ sơ và chọn TH3 trước khi gọi evaluate. Dữ liệu thật không được đưa vào adapter Testnet. |
| Tự duyệt và ngoại lệ | **LendingRules** ghi kết quả tự động, mã rule và fingerprint. **Proof Contract** ghi hash của quyết định ngoại lệ hợp lệ. TH3 có proof intake/quyết định ngoại lệ khi có, giữ 0 lệnh `evaluate`. | Lưu PASS/FAIL gốc, lý do nghiệp vụ, tác nhân và quyết định Admin/ngân hàng riêng biệt. RPC lỗi xử lý theo trạng thái kỹ thuật. |
| Xác nhận giải ngân | **Proof Contract** ghi bằng chứng sau ngân hàng mô phỏng xác nhận thành công. | Chấp thuận điều khoản, yêu cầu chuyển tiền, đối soát và xác nhận ngân hàng, khoản vay/lịch trả/biên nhận. `UNKNOWN` chưa có proof thành công. |
| Hoa hồng 0,5% | **Proof Contract** chứng thực bút toán gốc sau payout. Không cần chuyển tài sản hoặc tính hoa hồng lần thứ hai trong contract. | Sổ hoa hồng 50 bps trên tiền thực giải ngân, làm tròn theo công thức đã có, một bút toán cho payout. Đối chiếu trạng thái phát sinh/đối soát/đã thu theo đặc tả, Dashboard và Excel cùng số liệu. |
| Thanh toán, quá hạn từng ngày, tất toán | **Proof Contract** ghi hash thanh toán đã xác nhận, mỗi kỳ/ngày quá hạn có tối đa một proof, tất toán có proof cuối. Dùng lại proof quá hạn sẵn có. | Ngày nghiệp vụ, gate từng kỳ, quyền AutoPay, biên nhận, lịch sử và trạng thái khoản vay; ngày quá hạn dựa trên tình trạng đã đối soát. |
| Trạng thái khoản và cập nhật FTS | **Proof Contract** ghi commitment khi chuyển trạng thái nghiệp vụ chính `ACTIVE`/quá hạn/tất toán. Có thể gắn chung proof nghiệp vụ với chuyển trạng thái trong cùng payload nếu kiểm chứng được cả hai. **LendingRules** nhận revision tổng hợp ở lần xét tiếp theo. | Database là nguồn trạng thái và FTS, tính lại theo dữ kiện đã xác nhận. Trạng thái Blockchain tách khỏi trạng thái nghiệp vụ. |

Payload public chỉ dùng mã ngẫu nhiên hoặc commitment có salt lưu off-chain, phiên bản, loại sự kiện và dữ liệu giả lập cần để thực thi. CCCD, họ tên, tài khoản, dữ liệu tài chính cá nhân, PDF, lý do riêng, dữ liệu ánh xạ với người thật và bí mật ký nằm off-chain. Chốt schema allowlist. Rà payload giao dịch, event và storage trước test. Không thay quy tắc bằng cách chỉ ghi hash cho bước LendingRules.

Chỉ báo `CONFIRMED` khi RPC trả `SUCCESS` và event/giá trị đọc lại khớp hash hoặc fingerprint đã ghim. Ghim network, contract ID, tx hash, ledger, phiên bản và idempotency key. `sendTransaction` chỉ gửi vào hàng xử lý, `getTransaction` xác nhận kết quả. Với `NOT_FOUND`/timeout, đối soát hash và việc đã hết hiệu lực trước khi tạo attempt mới. Bản test cần manifest triển khai và evidence mới nếu Testnet reset hoặc deployment cũ không khả dụng. [Stellar sendTransaction](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/sendTransaction) · [Stellar getTransaction](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getTransaction) · [Stellar networks](https://developers.stellar.org/docs/learn/fundamentals/networks)

## TODO, phụ thuộc và đầu ra

Giữ bốn vai trò đã chọn. Đợt A mở Backend/Blockchain. Đợt B mở Web/iOS song song ngay khi DTO/ABI đã khóa và Blockchain đã bàn giao phần độc lập; Backend tiếp tục tích hợp. Duy trì tối đa ba worker cùng Leader. Nếu Blockchain còn ca bắt buộc cần sửa trong đợt B, luân phiên worker đang chờ phụ thuộc.

| Phase / Agent | Phạm vi và đầu ra | Dependency và điều kiện nghiệm thu |
| --- | --- | --- |
| **P0 · Leader, Backend, Blockchain** | Ghim `a6b41a1`, mở nhánh mới theo vai trò, giữ WIP hiện có. Chốt `READY V04-CONTRACT` gồm DTO/thông báo, quy tắc ngày, matrix trạng thái, mapping hoa hồng và ABI v1/ABI cần bổ sung. | Sau xác nhận của Bằng. Có fixture trước hạn/đến hạn/quá hạn, proof pending/confirmed/failed, và điều kiện ngoại lệ đã chốt. |
| **P1 · Backend** | Ghim ngày nghiệp vụ `Asia/Ho_Chi_Minh` từ xác nhận giải ngân. Giữ ngày gốc khi cộng tháng, kẹp ngày cuối tháng thiếu ngày, giữ lịch của khoản đã tạo. Trong transaction khóa loan/kỳ, kiểm kỳ chưa trả đầu tiên và ngày, tái sử dụng attempt đang xử lý. DTO đề xuất `payable`, `paymentAvailableOn`, `paymentBlockedReason`, `nextPayableInstallmentId` trong các response thích hợp. | P0. API trả lỗi phân biệt chưa tới hạn, kỳ không theo thứ tự, đang đối soát. Ngày 11/01 chỉ trả kỳ đầu, kỳ hai khóa tới 11/02. Ca 31 tháng và tháng 2. Manual/AutoPay đồng thời chỉ một debit. Replay sau đổi ngày vẫn trả đúng attempt. |
| **P1 · Blockchain** | Rà Proof/LendingRules v0.3/v0.4. Chuẩn bị manifest Testnet với network, contract ID, checksum WASM, role ký, thời hạn, schema và vector hash. Dùng lại Proof Contract nếu ABI đủ. | P0. Deploy hoặc xác minh deployment còn dùng được khi triển khai đã được duyệt. Ca txn đăng ký policy, evaluate PASS/FAIL, proof, quyền và đọc lại trên Testnet có bằng chứng. `READY V04-CHAIN` cho Backend. |
| **P2 · Backend** | Nối RPC LendingRules Testnet, outbox ID bền vững, xử lý sequence/timeout/restart. Nối proof ngoại lệ, commission, payment, quá hạn/tất toán. Giữ hợp đồng và quyền đang chạy. Kiểm gate, FTS sau từng sự kiện và thông báo. Chốt dashboard/Excel theo ledger. | P0 làm phần độc lập ngay, P1 Blockchain cho khi nối thật. Migrate DB sạch và DB v0.4 cũ. Không đổi nhánh tín dụng vì lỗi RPC. Mỗi sự kiện có một nghiệp vụ và một proof khớp. `READY V04-LIVE` có URL, version DTO và txn evidence. |
| **P2 · Web** | Dùng shell Admin/Lender hiện có. Nối policy sync/version, quyết định AUTO/manual, trạng thái proof và hoa hồng/Excel theo DTO đã khóa. Thêm xác nhận quyền ngoại lệ nếu Bằng chọn phương án riêng. | P0 lấy fixture, `V04-LIVE` nối thật. Owner/Manager/Staff đúng quyền, cùng hồ sơ/totals với API. Chỉ mở link Stellar khi confirmed Testnet có hash hợp lệ. |
| **P2 · iOS** | Giữ app/flow AUTO đang chạy, dùng `payable` để khóa CTA và ghi ngày mở kỳ, kiểm retry/biên nhận, refresh FTS/khoản vay/inbox, badge proof nếu payload có. | P0 lấy fixture, `V04-LIVE` test cùng API. Mock decode và unit trước. Leader chạy một lượt Simulator sau tích hợp. |
| **P3 · Leader và bốn vai trò** | Gộp ứng viên, chạy ma trận cuối trên cùng DB/runtime, trả lỗi đúng owner, lưu evidence và mốc phát hành. | `V04-LIVE`, Web/iOS build, manifest đã kiểm. Chỉ đóng khi checklist đạt. |

## Thứ tự tích hợp và merge

1. Sau duyệt, tạo candidate `integration/v04-closeout` từ `a6b41a1`. Worker dùng nhánh mới trong worktree của vai trò hoặc worktree sạch riêng nếu có WIP. Ghi baseline/HEAD, không đưa secret/cache/cấu hình tài khoản demo vào Git.
2. Merge hợp đồng/fixture và các thay đổi Blockchain đã review, sau đó Backend/schema/worker. Migration chạy trên DB demo mới và DB nâng cấp. Xác nhận `READY V04-LIVE` trước bước E2E.
3. Merge Web và iOS từ các commit đã test. Giữ các bản sửa tích hợp cũ. Kiểm typecheck/build Web, build/unit iOS và hồi quy Backend/WASM. Deploy cấu hình Testnet của candidate lên runtime demo dùng chung.
4. Chạy checklist dưới đây, lưu commit, application/loan ID và tx hash theo ca. Khi đạt mới đưa candidate lên `develop` qua merge đã review. Gemini/mẫu PDF sang đợt sau.

## Checklist nghiệm thu v0.4

- [ ] Wizard tạo gói, sàn nhập tay, ủy quyền, pending sync, xác nhận version trên Testnet rồi mới public. Ẩn gói/version cũ và tạm dừng tổ chức chặn hồ sơ mới, vẫn phục vụ khoản cũ. Staff đúng quyền.
- [ ] Cùng mã từ iOS đến Admin/Lender. TH1 PASS thật trên Testnet, không tác vụ Admin. TH2 FAIL có rule, kiểm duyệt và từ chối. TH3 dưới sàn không gọi evaluate. Nhánh duyệt ngoại lệ/manual/AUTO đúng quyền và có proof đúng nguồn. Khách nhận lý do từ chối phù hợp.
- [ ] Chấp thuận điều khoản trước chuyển tiền mô phỏng. Thành công tạo một khoản, lịch, receipt và một hoa hồng 0,5%. Kiểm FAILED, UNKNOWN, đối soát, mở lại hồ sơ đúng lúc và gửi lặp không nhân đôi. Dashboard/Excel khớp scope và số liệu.
- [ ] Khóa đúng ngày đầu tháng kế tiếp, tháng ngắn, ngày trước hạn và kỳ thứ hai chưa đến. Thử thanh toán nhiều kỳ và gọi API trực tiếp, manual/AutoPay đồng thời, thiếu số dư, hủy rồi gửi lặp, app mất mạng/restart. Nhắc Free 3/1 và AutoPay 10/5/3/1 theo dữ liệu demo.
- [ ] Quá hạn hai ngày, chạy lại cùng ngày vẫn một proof/kỳ/ngày. Trả bù giữ lịch sử. Tất toán hết nghĩa vụ khoản đó, kết thúc AutoPay, lưu một proof và giữ biên nhận. Sau giải ngân/trả/quá hạn/tất toán/đồng bộ nguồn mới, kiểm revision và FTS hiển thị/tái sử dụng ở lần vay sau. Mức phạt điểm tuân công thức đã chốt.
- [ ] Tx hash Testnet `SUCCESS` và readback khớp cho policy, intake, evaluate, ngoại lệ, payout, commission, payment, overdue và settlement. Thử timeout/mất mạng/restart sau submit, đọc lại hoặc gửi lặp. Web/iOS hiển thị đúng `PENDING`/`CONFIRMED`/`FAILED`. Rà payload không có dữ liệu thật hoặc bí mật.
- [ ] Một lần chạy từ gói Web → nộp Simulator → điều khoản → giải ngân → trả kỳ → tất toán trên cùng DB và API; có ảnh/bằng chứng cùng mã hồ sơ và tham chiếu Testnet. Ghi mode ngân hàng mô phỏng, PDF/template đang dùng và chính xác phạm vi ca đã chạy.

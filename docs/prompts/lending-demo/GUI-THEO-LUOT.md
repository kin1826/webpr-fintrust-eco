# FinTrust · Prompt gửi theo từng lượt

Run `fintrust-lending-demo-01`, baseline `6ee7f27`. Sao chép nguyên khối của từng AI, từ dòng tiền tố đầu tiên. Dùng phiên cùng vai trò đã mở. Nếu phiên đang chạy, để nó hoàn thành phần đang làm rồi gửi prompt tiếp tục trong phiên đó.

Prompt trong file này chia lượt. Phạm vi và tiêu chí đầy đủ vẫn nằm trong [kế hoạch](../../leader/fintrust-lending-demo-plan.md) và [checkpoint](../../leader/fintrust-lending-demo-checkpoint.md).

Khi đổi model hoặc mở phiên mới trong cùng worktree, đọc `FINTRUST-HANDOFF.md` ở thư mục gốc trước khi làm, rồi kiểm HEAD, diff và checkpoint mới nhất. Giữ tên worktree và tiền tố theo vai trò.

| Lượt | Gửi cho | Khi gửi | Mốc kiểm chung |
| --- | --- | --- | --- |
| 1 | Backend và Blockchain | Ngay khi phiên hiện tại nhận được tin tiếp tục. Hai bên đã có draft BE-01/BC-01. | Local Soroban và API chạy TH1/TH2/TH3. Blockchain bàn giao sau khi Backend gọi và đọc được kết quả. |
| 2 | Backend, Web và iOS | Web/iOS mở khi `BC-03` đã bàn giao, Backend đã ACK ABI và `BE-01` có contract/fixture rõ ràng. Backend tiếp phần vòng đời khi `BE-03` đạt. | Test chéo cùng hồ sơ qua Web/iOS, rồi đi hết đến giải ngân, trả nợ, vay lại và nghiệm thu tổng. |

Trong mỗi lượt, worker tự kiểm từng phase, phát `READY` ngay khi có đầu ra dùng được và làm tiếp phase đã giao khi đủ phụ thuộc. Kiểm thử chung dùng để quyết định có thể nhận mốc tích hợp hay cần sửa. Worker có thể tiếp tục phần độc lập trong lúc chờ kết quả kiểm thử chung.

## Lượt 1 · Codex Backend · BE-01 đến BE-03

```text
CODEX(BACKEND)
Tiếp tục run fintrust-lending-demo-01 trong ../fintrust-worktree-codex, nhánh feat/lending-demo-backend, baseline 6ee7f27. Đọc ../fintrust-pr/AGENTS.md, docs/leader/fintrust-lending-demo-plan.md, docs/leader/fintrust-lending-demo-checkpoint.md và docs/prompts/lending-demo/BACKEND.md từ repo chính. Giữ nguyên diff có sẵn của docs/prompts/CODEX.md. Tiếp tục từ bản nháp BE-01 trong packages/contracts/v0.2/.

Đầu vào BC-01 đã có dưới ../fintrust-worktree-blockchain/blockchain/lending/, đọc docs/ABI.md, docs/CHECKPOINT.md và vectors.json. Kiểm kiểu XDR, đơn vị VND, revision và hạn snapshot, mã lỗi/reason, retry và readback. Đối chiếu với fixture/OpenAPI của BE-01. Gửi ACK BC-01 kèm bằng chứng khi khớp, hoặc NEEDS_REVIEW ghi đúng khác biệt. Phát READY BE-01 khi DTO và fixture đủ cho Web/iOS dùng.

Làm tiếp BE-02 rồi BE-03 trong cùng lượt. BE-02 gồm migration tương thích v0.4, lưu FTS thành phần, khóa một hồ sơ đang xử lý, snapshot/revision, gói bất biến, publish và hide. BE-03 gồm ba nhánh xét duyệt, PDF Gemini/fallback, Admin duyệt hoặc từ chối và chuyển hồ sơ đúng quyền sang ngân hàng. Trong lúc chờ BC-02/BC-03, triển khai và tự test precheck, TH3, PDF/fallback, quyền, state và jobs bằng fixtures. Khi WASM có READY, kiểm gọi và đọc quyết định, ACK rồi chạy các nhánh có Contract thật. TH3 phải có 0 lần gọi evaluate, lỗi RPC phải nằm ở nhánh đối soát.

Phát READY từng mốc, gồm branch, commit hoặc diff, DTO, lệnh chạy, kết quả thật, fixture IDs và hạn chế. Chạy chung local: v0.4 cũ còn chạy, hai yêu cầu đồng thời chỉ tạo một hồ sơ, TH1/TH2/TH3 chạy đúng, Admin từ chối có lý do, lender chưa xem PDF trước chuyển giao. Dừng ở READY BE-03 sau khi có bằng chứng trên API và Contract thật ở local, hoặc báo blocker cụ thể khi mọi việc độc lập đã làm hết. Báo sớm nếu chỉ có fixture. Giữ code đúng phạm vi Backend.
```

## Lượt 1 · Codex Blockchain · BC-01 đến BC-03

```text
CODEX(BLOCKCHAIN)
Tiếp tục run fintrust-lending-demo-01 trong ../fintrust-worktree-blockchain, nhánh feat/lending-demo-blockchain, baseline 6ee7f27. Đọc ../fintrust-pr/AGENTS.md, docs/leader/fintrust-lending-demo-plan.md, docs/leader/fintrust-lending-demo-checkpoint.md và docs/prompts/lending-demo/BLOCKCHAIN.md từ repo chính. Tái sử dụng draft ABI, vectors, checker và checkpoint trong blockchain/lending/.

Đối chiếu bản nháp BE-01 tại ../fintrust-worktree-codex/packages/contracts/v0.2/LENDING-DEMO-API.md. Trong lúc chờ ACK BC-01, chuẩn bị phần độc lập gồm fixtures, quyền, test harness và hướng dẫn chạy. Khi Backend ACK chữ ký hàm, revision, lỗi và fingerprint, cập nhật checkpoint rồi làm BC-02 và BC-03 liên tục. Nếu có lệch ABI, báo đúng điểm lệch để hai bên chốt cùng version, sau đó nối tiếp.

BC-02 phải chạy LendingRules thật bằng Soroban. Test đúng sàn, trượt điểm thành phần, vay hiện hữu vẫn đạt hoặc vượt nghĩa vụ, trễ nợ, revision cũ, snapshot hết hạn, sai quyền, call lặp và cùng key khác payload. Kiểm lại scoring và Proof Contract cũ. BC-03 bàn giao WASM, checksum, ABI đã chốt, vectors và lệnh test/run local, hướng dẫn đọc lại khi RPC chưa rõ, quy ước proof giải ngân/chậm trả. Phân biệt checker XDR, WASM local, Testnet simulation và giao dịch đã xác nhận trong report.

Phát READY BC-02 khi có artifact Backend gọi được. Phát READY BC-03 kèm kết quả chạy thật và chờ Backend ACK đã gọi/đọc được quyết định. Chỉ còn dừng để Leader kiểm mốc bàn giao sau BC-03, hoặc báo đúng blocker sau khi làm hết phần độc lập. Nếu metadata Git bị khóa, bàn giao bằng diff và trạng thái worktree đúng như hiện tại.
```

## Lượt 2 · Codex Backend · BE-04 đến BE-06

```text
CODEX(BACKEND)
Tiếp tục run fintrust-lending-demo-01 tại ../fintrust-worktree-codex. Đọc AGENTS.md, kế hoạch và checkpoint trong ../fintrust-pr. Xác minh READY BE-03 và ca TH1–TH3. Tiếp tục BE-04, BE-05, BE-06 trong cùng lượt. Nếu Leader đang kiểm TH1–TH3, có thể triển khai phần vòng đời độc lập, ưu tiên sửa lỗi của gate khi có kết quả.

BE-04: Accept terms, auto cho Contract PASS và ngoại lệ Admin thuộc ủy quyền, manual cần ngân hàng duyệt. Bank simulator có xác nhận và đối soát UNKNOWN. Tạo khoản vay, lịch trả và commission 0,5% đúng một lần. Cập nhật nghĩa vụ và FTS trước khi mở quyền nộp lại. BE-05: trả tay, AutoPay 19.000 ₫ cho toàn kỳ hạn một khoản vay, ủy quyền riêng, nhắc Free 3/1 và AutoPay 10/5/3/1, thiếu số dư, chống trả/nhắc trùng, proof mỗi ngày trễ và cập nhật FTS khi trả bù/tất toán. BE-06: số liệu dashboard, Excel theo tenant/role, tạm dừng và dừng tổ chức, fixtures và smoke toàn luồng.

Phát READY BE-04 và BE-05 ngay khi endpoint có thể nối, gửi Web/iOS fixture, base URL, trạng thái/lỗi và cách chạy đồng hồ demo. Làm tiếp BE-06 trong lúc client nối. Dừng ở READY BE-06 khi đã tự test D06–D11 trên môi trường demo cục bộ, gồm callback lặp, UNKNOWN, AutoPay đã trả tay, trễ hai ngày, vay lại với revision mới, và quyền Excel/stop. Bàn giao report, diff/commit, migration và runbook để Leader chạy test chung.
```

## Lượt 2 · Antigravity Web · WEB-01 đến WEB-04

```text
WEB
Mở đúng ../fintrust-worktree-web-lender-floor, nhánh feat/lending-demo-web. Đọc ../fintrust-pr/AGENTS.md, kế hoạch, checkpoint và docs/prompts/lending-demo/WEB.md từ repo chính. Kiểm BE-01, BC-03 và ACK ABI trước khi bắt đầu. Worktree Web cũ đang có WIP. Dùng worktree điểm sàn đã chỉ định và checkpoint Lead đã review.

Thực hiện WEB-01 đến WEB-04 trong cùng lượt. WEB-01 wizard 5 bước, kỳ vọng, tự nhập/AI, panel công thức, gợi ý stale, xác nhận auto và xác nhận cuối, công bố/ẩn/tạo phiên bản. WEB-02 Admin xét ngoại lệ, thông báo lender đang phân tích, PDF và quyết định đúng quyền, Staff chỉ duyệt thủ công được giao. WEB-03 theo dõi giải ngân, hoa hồng, dashboard và bộ lọc. WEB-04 xuất Excel và giao diện tạm dừng/ngừng tổ chức. Dùng fixtures đã chốt cho phần chưa có API. Sau READY của BE-02 đến BE-06, kiểm contract và ACK rồi nối live từng phần. Có thể làm tiếp phần độc lập khi API còn thiếu.

Phát READY từng phase. Chạy typecheck, test, build và browser. Khi WEB-02 live, chuẩn bị test chung một application ID từ iOS qua Admin tới Lender. Tiếp tục WEB-03/04 nếu đủ dữ liệu trong lúc chờ test chung. Dừng khi sẵn sàng nghiệm thu WEB-04 hoặc mọi phần độc lập đã xong và còn blocker. Bàn giao URL/cổng, routes, ảnh hoặc test log, diff/commit, cùng danh sách phần chạy live và phần còn fixture.
```

## Lượt 2 · Antigravity iOS · IOS-01 đến IOS-03

```text
IOS
Mở đúng ../fintrust-worktree-gemini-ios, nhánh feat/lending-demo-ios. Đọc ../fintrust-pr/AGENTS.md, kế hoạch, checkpoint và docs/prompts/lending-demo/IOS.md từ repo chính. Kiểm BE-01, BC-03 và ACK ABI trước khi bắt đầu. Giữ luồng CCCD và liên kết mẫu đã có.

Thực hiện IOS-01 đến IOS-03 trong cùng lượt. IOS-01 FTS tổng, cảnh báo dưới sàn, nộp/retry an toàn, 409 khi còn hồ sơ, trạng thái và lý do phù hợp. IOS-02 điều khoản, tiền về mô phỏng, khoản vay, lịch trả, biên nhận, trả thủ công, AutoPay 19.000 ₫ cho toàn kỳ hạn một khoản và thông báo đúng kỳ. IOS-03 build/test Simulator, đăng nhập lại, kiểm quyền và khả năng truy cập, chạy cùng API với Web. Dùng fixture đã chốt khi API chưa có. Nối BE-03 rồi BE-04/05 ngay khi API có READY và đã kiểm đầu vào.

Phát READY từng phase. Khi IOS-01 live, bàn giao application ID và URL để test chéo với Admin/Lender. Tiếp tục màn khoản vay và AutoPay nếu đủ đầu vào. Dừng khi sẵn sàng nghiệm thu IOS-03 hoặc phần độc lập đã hết và còn blocker. Bàn giao scheme, simulator, lệnh, diff/commit và bằng chứng cả hồ sơ đang xử lý, khoản đã giải ngân, Free/AutoPay và nộp lại sau khi FTS cập nhật.
```

## Khi đến mốc test

| Mốc | Kiểm với Leader | Sau test |
| --- | --- | --- |
| Kết thúc lượt 1 | WASM local được Backend gọi và đọc, TH1/TH2/TH3 đúng nhánh, fixture API và hành vi v0.4 còn hợp lệ. | Gửi ba prompt lượt 2 khi đủ điều kiện của từng worker. |
| Trong lượt 2 | Tạo gói trên Web, nộp từ iOS, đối chiếu cùng application ID, Admin xem PDF và ngân hàng nhìn thấy sau chuyển giao. | Trả lỗi về đúng owner. Các phase đã giao có thể tiếp tục nếu không phụ thuộc lỗi đó. |
| Kết thúc lượt 2 | Giải ngân auto/manual, 0,5% hoa hồng, FTS sau giải ngân, vay lại, AutoPay, trễ nợ, Excel, versioning và RBAC. | Sửa các ca fail rồi chạy lại đúng ca và regression liên quan trước khi chốt demo. |

Nếu cần lượt sửa, dòng đầu vẫn là tiền tố đúng AI. Kèm ID ca `Dxx`, hiện tượng, kết quả mong đợi và commit hoặc môi trường tái hiện. Gộp các lỗi cùng owner vào một prompt và chạy lại test liên quan trước khi báo `READY`.

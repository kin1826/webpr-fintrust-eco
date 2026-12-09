# FinTrust v0.2 · Kế hoạch giao việc Phase 04–08

Baseline đã nghiệm thu trước lượt này là develop `f48d4c8`. Phase 01–03 đã xong. Owner gửi hồ sơ xác minh và Admin quyết định tổ chức đã được tích hợp và triển khai trên Supabase demo. Phần còn lại của Phase 04 là nhân sự, phiên bản gói và sàn gói vay v2.

## Đội hình

- Leader chốt phạm vi, chuyển giao contract, kiểm tra diff và tích hợp. Dùng lại ba worker hiện tại.
- Backend dùng **GPT-6.2 Sol Medium**. Dùng High cho lần xem lại có vấn đề cụ thể về quyền tenant, giao dịch đồng thời hoặc migration.
- Web và iOS giữ **Gemini 4 Neon Medium**. Chỉ đổi model khi có lỗi cụ thể lặp lại sau khi đã có ca tái hiện và báo cáo.
- Chọn model theo kết quả của các lượt FinTrust trước và công cụ hiện có trên máy Bằng. Các mức trên là đề xuất cho từng loại việc.

## Thứ tự và cổng nghiệm thu

| Lượt | Phạm vi | Điều kiện bàn giao |
|---|---|---|
| 04 · Hoàn tất tổ chức và sàn gói vay | Backend làm nhân sự, version gói và danh mục công khai. Web làm portal + marketplace. iOS làm tìm, lọc và chi tiết gói. | Owner có quyền mời, sửa vai trò và thu hồi theo contract. Manager/Staff bị chặn thao tác ngoài quyền. Gói nháp không hiện công khai. Publish một lần, Web/iOS thấy cùng ID và version. |
| 05 · Hồ sơ người vay | Backend + iOS nối CCCD, consent và thử kết nối ngân hàng mô phỏng. FHS bật sau khi bảng quy đổi đã duyệt. | Retry không tạo bản ghi trùng, dữ liệu đúng chủ thể, thiếu dữ liệu có trạng thái rõ. Bộ quy tắc điểm có version, ca biên và cách làm tròn được duyệt. |
| 06 · Hồ sơ vay và quyết định | Backend mở API nộp hồ sơ, báo cáo, inbox và Admin quyết định. Web làm hàng đợi. iOS làm nộp và theo dõi. | Một mã hồ sơ xuyên hai client. Cùng version báo cáo đến Admin và ngân hàng đúng tenant, có audit. Nhân sự chỉ thấy dữ liệu đúng phạm vi. |
| 07 · Giải ngân | Ngân hàng xác nhận hoặc từ chối, borrower chấp nhận điều khoản, mock provider trả kết quả. | Thử thành công, ngân hàng từ chối, điều khoản hết hạn, request lặp và payout chưa rõ kết quả. iOS chỉ cộng đúng một giao dịch SUCCESS. |
| 08 · Nghiệm thu bản demo | Leader chạy kịch bản trong WORKFLOW trên bản đã gom. Ba worker xử lý lỗi theo phạm vi. | Build/test qua, restart vẫn giữ dữ liệu, đúng người và đúng trạng thái từ iOS qua Web rồi về iOS. |
| Sau P0 | Phase 09 Soroban cho Track 5. Phase 10 OTP, realtime/push và phần mở rộng. | Giao riêng sau khi chốt chính sách và môi trường thử. |

Bằng có thể gửi cả ba prompt Phase 04 ngay. Backend bàn giao contract và fixture trước. Hai UI làm phần độc lập trước và nối API khi có bản bàn giao. Phase 05 có thể chuẩn bị mock onboarding độc lập, phần tính điểm chờ bảng quy đổi. Phase 06 chỉ chạy tích hợp sau 04–05.

## Prompt gửi ngay · Phase 04

### Backend

```text
CODEX(BACKEND)
Hoàn tất FinTrust v0.2 Phase 04 từ develop f48d4c8. Đọc AGENTS.md,
docs/v0.2/PLAN.md và packages/contracts/v0.2/openapi.yaml ở fintrust-pr.
Dùng worktree/nhánh mới hoặc checkpoint riêng dựa đúng baseline. Giữ
diff cũ. Chỉ sửa Backend, contract, migration và test thuộc phần này.

Đầu lượt chốt và bàn giao contract + fixture cho /lender/members,
invitations/accept, package versions và public catalog. Giữ luồng xác
minh tổ chức đã có. Bổ sung contract đọc danh sách/gói hoặc tổ chức công
khai nếu các màn cần và contract hiện tại chưa đủ. Ghi rõ filters,
đơn vị lãi suất, field bắt buộc và mã lỗi. Thông báo READY cho hai UI.

Triển khai Owner mời Manager/Staff, nhận lời mời đúng email và tenant,
đổi vai trò hoặc thu hồi đúng quyền. Owner/Manager xem nhân sự theo
contract. Nối tạo bản nháp, công bố phiên bản, public search/detail từ
PostgreSQL. Phiên bản đã công bố bất biến. Chặn tenant khác, tổ chức chưa
được duyệt/tạm khóa và thao tác vượt quyền. Public chỉ thấy bản đã công
bố của tổ chức hoạt động. Không lấy dữ liệu từ snapshot v1 để fallback.

Smoke trên DB tạm với dữ liệu tổng hợp. Kiểm mời nhận lại, quyền bị thu
hồi, publish đồng thời/lặp và API trả cùng package ID/version. Báo các
migration cần áp dụng, nhưng để Leader đưa lên Supabase demo. Không
commit/push/merge. Bàn giao report reports/codex/v02-p04-*.md.
```

### Web

```text
WEB
Hoàn tất FinTrust v0.2 Phase 04 trên Web từ develop f48d4c8. Đọc AGENTS.md,
docs/v0.2/PLAN.md và contract ở fintrust-pr. Dùng baseline mới có sẵn
luồng xác minh tổ chức; bảo toàn diff worktree cũ. Chỉ sửa apps/web
và report Web.

Làm màn nhân sự theo vai trò, danh sách/giao diện nhận lời mời, tạo bản
nháp và công bố phiên bản gói. Nối marketplace v2, gồm danh sách, chi tiết,
tìm/lọc và các đường dẫn công khai liên quan theo contract Backend.
Bắt đầu bằng UI và trạng thái tải/rỗng/lỗi. Chờ contract mới trước khi cố
định DTO, quyền hoặc đơn vị lãi suất. Dùng API thật khi chạy mode API v2,
giữ lối vào demo v1 để hồi quy.

Kiểm Admin duyệt tổ chức → Owner mời thành viên → đăng nhập tài khoản
được mời → Owner/Manager công bố gói theo quyền → mở gói từ marketplace.
Test lỗi sai tenant và trạng thái gói nháp. Chạy typecheck/lint/test/build
và smoke. Ghi package ID/version, bản contract và test nào dùng API thật.
Không commit/push/merge. Bàn giao reports/gemini-web/v02-p04-*.md.
```

### iOS

```text
IOS
Hoàn tất phần sàn gói vay iOS của Phase 04 từ develop f48d4c8. Đọc
AGENTS.md, docs/v0.2/PLAN.md và contract ở fintrust-pr. Giữ diff worktree
cũ, chỉ sửa apps/ios và report iOS. Giữ đăng nhập Supabase và Keychain.

Dựng danh sách, tìm/lọc, chọn và xem chi tiết gói bằng fixture hợp đồng.
Khi Backend có READY, nối catalog v2 thật cho Guest/Borrower. Dùng cùng
package ID/version với Web và đúng đơn vị giá/lãi/kỳ hạn của contract.
Giữ trạng thái tải/rỗng/lỗi, Liquid Glass và fallback. Bước nộp hồ sơ
thuộc Phase 06, vì vậy dừng luồng hiện tại ở xem/chọn gói.

Build/test Simulator với --preview tắt. Đối chiếu đúng gói vừa publish
trên Web. Kiểm gói DRAFT hoặc đã ẩn không xuất hiện, rồi chạy hồi quy
đăng nhập. Báo runtime thực tế và phiên bản chưa test. Không
commit/push/merge. Bàn giao reports/gemini-ios/v02-p04-*.md.
```

## Prompt gửi ngay · Phase 05

```text
CODEX(BACKEND)
Giao Phase 05 từ develop `0317d6c`, giữ diff worktree cũ. Đọc AGENTS.md, kế hoạch
và contract v0.2. Chốt contract borrower onboarding, CCCD mock, consent,
ngân hàng mock, snapshot và API đọc FHS. Kiểm quyền borrower sở hữu;
consent được ghi trước đồng bộ dữ liệu, retry không tạo liên kết trùng.
Bàn giao fixture trạng thái đạt, lỗi và thiếu dữ liệu cho iOS.

Chỉ kích hoạt điểm FHS khi Bằng đã duyệt bảng quy đổi có version, cách
làm tròn và xử lý dữ liệu thiếu. Khi chờ, làm phần onboarding độc lập
và trả trạng thái chưa đủ dữ liệu. Smoke DB tạm, demo-only, không áp
migration hosted hay push. Bàn giao contract + report v02-p05.
```

```text
IOS
Giao Phase 05 từ develop `0317d6c`, giữ diff worktree cũ. Đọc AGENTS.md và
contract onboarding Backend. Nối màn CCCD mock, đồng ý dữ liệu,
liên kết tài khoản ngân hàng mock, tiến độ và FHS tổng. Có thử lại,
empty/loading/error và trạng thái thiếu dữ liệu. Nếu chưa có bảng điểm
đã duyệt thì hiển thị trạng thái chờ theo API. Không tự tính điểm trong app.

Kiểm thử thông tin mô phỏng, retry an toàn, logout và đổi borrower.
Build/test Simulator, không tự áp migration hay push. Ghi report v02-p05.
```

## Prompt gửi ngay · Phase 06

Baseline `develop e321280`. Backend bàn giao contract và fixture cho Web/iOS trước. Phase 06 kết thúc khi Admin quyết định và iOS đọc được trạng thái mới. Bảng quy đổi FHS vẫn chờ chốt. Nếu ca test cần điểm, dùng fixture mô phỏng trên DB thử và giữ nguyên điều kiện nộp hồ sơ.

### Báo cáo PDF và xác nhận đã xem

- Admin FinTrust và người được phân quyền ở ngân hàng mở panel xem PDF trong chi tiết hồ sơ. Có nút tải xuống đúng PDF đang xem và nút **Đánh dấu đã xem** sau khi preview tải thành công.
- Backend phục vụ PDF theo hồ sơ và phiên bản bất biến. Tách mẫu hiển thị khỏi khâu tạo PDF để thay được bằng mẫu văn bản sau. Bản đầu có mã hồ sơ, ngày lập, phiên bản gói, tóm tắt khoản vay và phân tích mô phỏng.
- Backend lưu xác nhận theo danh tính, phạm vi vai trò/tổ chức, hồ sơ và phiên bản báo cáo. Kiểm tra quyền khi đọc, tải và xác nhận. Phiên bản hiện hành thay đổi thì cần xác nhận lại. Quyết định của Admin yêu cầu chính người ra quyết định đã xác nhận.
- Ngân hàng có thể xem và xác nhận đã xem ở Phase 06. Endpoint quyết định của ngân hàng ở Phase 07 kiểm xác nhận riêng của chính người thao tác trên phiên bản hiện hành. Xác nhận của FinTrust không thay cho ngân hàng.

```text
CODEX(BACKEND)
Giao Phase 06 khi Phase 04–05 đã nghiệm thu và chốt contract trạng thái.
Implement nộp một hồ sơ gắn package/version đã publish và borrower,
báo cáo PDF mô phỏng theo phiên bản, inbox và Admin duyệt/từ chối có audit.
Bàn giao contract và fixture sớm. Mở xem/tải PDF và xác nhận đã xem đúng
quyền cho Admin/ngân hàng. Kiểm chính người quyết định đã xem bản hiện hành.
Smoke DB tạm với nộp lặp, sai tenant, thiếu điều kiện, chưa xem và đổi phiên
bản. Báo report v02-p06.
```

```text
WEB
Giao Phase 06. Đọc AGENTS.md và contract đã bàn giao. Nối hàng đợi Admin,
chi tiết hồ sơ, panel PDF xem/tải và Đánh dấu đã xem, quyết định kèm lý
do và inbox cho Admin/ngân hàng. Chỉ mở nút quyết định của Admin sau xác
nhận hợp lệ. Hiện cùng mã hồ sơ với iOS. Kiểm lỗi tải PDF, đổi phiên bản,
đúng tenant/phân công. Build/test và báo report v02-p06.
```

```text
IOS
Giao Phase 06. Đọc AGENTS.md và contract đã bàn giao. Nối nộp hồ sơ theo
đúng gói/version, trạng thái sau khi nộp, danh sách và chi tiết hồ sơ của
borrower. Dùng khóa chống nộp trùng theo contract. Kiểm cùng mã trên Web,
thoát phiên và đổi người. Build/test Simulator, báo report v02-p06.
```

## Prompt đã soạn · Phase 07

```text
CODEX(BACKEND)
Giao Phase 07 khi Phase 06 đã nghiệm thu. Đọc AGENTS.md và chốt contract
ngân hàng xác nhận/từ chối, điều khoản có version/hạn, borrower chấp nhận
và payout mock. Quyết định ngân hàng yêu cầu chính người thao tác đã xem
phiên bản PDF hiện hành. Giữ audit, quyền tenant, idempotency và đối soát UNKNOWN
trước khi retry. Smoke ca thành công, từ chối, hết hạn, retry và timeout
trên DB tạm. Báo report v02-p07, để Leader điều phối migration.
```

```text
WEB
Giao Phase 07. Đọc AGENTS.md và contract Phase 07. Nối hành động của
ngân hàng sau Admin duyệt, màn trạng thái giải ngân và thông báo. Thể
hiện rõ từ chối, chờ điều khoản, chờ kết quả và thành công. Kiểm quyền,
refresh và thao tác lặp. Build/test và đối chiếu mã biên nhận iOS.
Báo report v02-p07.
```

```text
IOS
Giao Phase 07. Đọc AGENTS.md và contract Phase 07. Nối đọc và chấp nhận
đúng version điều khoản. Hiển thị trạng thái giải ngân, tài khoản nhận
che số và biên nhận mô phỏng. Tổng VND chỉ gồm giao dịch SUCCESS.
Kiểm từ chối, hết hạn, retry, logout và đối chiếu cùng hồ sơ trên Web.
Build/test Simulator, báo report v02-p07.
```

Phase 08 do Leader thực hiện theo [WORKFLOW](WORKFLOW.md). Với các prompt Phase 05–07, ghi thêm commit baseline đã được Leader nghiệm thu khi phát lệnh. Worker giữ diff cũ, dùng dữ liệu tổng hợp, để Leader commit/merge và điều phối migration hosted. Report phải ghi commit baseline, version contract, lệnh đã chạy, kết quả test và phần còn chờ.


## Cải tổ Web và iOS sau Phase 08

Mở lượt này khi đã có một luồng nghiệp vụ hoàn chỉnh chạy được trên bản tích hợp. Web và iOS cùng đề xuất hướng hình ảnh từ bộ màn thực tế. Bằng duyệt các màn đại diện trước khi hai worker triển khai rộng.

- **Web** làm lại khu vực công khai, đăng ký và đăng nhập, sàn gói vay, portal ngân hàng và portal Admin. Rà điều hướng, phân cấp thông tin, biểu mẫu, card, bảng, bộ lọc và trạng thái phản hồi.
- **iOS** làm lại đăng nhập, trang chủ, onboarding, khám phá gói, nộp và theo dõi hồ sơ, điều khoản và biên nhận. Dùng component theo nền tảng, hỗ trợ Dynamic Type, VoiceOver và màn hình nhỏ.
- **Thiết kế chung** thống nhất màu, typography, khoảng cách, trạng thái và ngôn ngữ cho vay. Viết lại các nhãn Phase/P0/v1/v2 theo tác vụ của người dùng. Đưa công cụ debug và tài khoản mẫu vào chế độ kiểm thử. Gắn nhãn mô phỏng ở dữ liệu, tích hợp và giao dịch mô phỏng để người xem hiểu đúng.
- **Nghiệm thu** kiểm bản đồ màn hình theo vai trò, độ nhất quán giữa hai nền tảng, điều hướng trên desktop/mobile, keyboard, contrast, trạng thái loading/rỗng/lỗi/thành công. Chạy lại luồng đăng ký → duyệt tổ chức → công bố → nộp hồ sơ → xét duyệt → giải ngân mô phỏng trên API v2. Bàn giao ảnh trước/sau và bằng chứng test.

Leader duyệt cùng Bằng các màn đại diện gồm Web công khai, cổng ngân hàng, hàng đợi Admin và màn hồ sơ iOS. Sau đó Web và iOS triển khai song song, Leader gom và nghiệm thu phần giao diện ở repo chính.

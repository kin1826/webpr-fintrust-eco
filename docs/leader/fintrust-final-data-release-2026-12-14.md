# FinTrust · dữ liệu và xác nhận phát hành demo

## Baseline

- Ngày kiểm tra 14/12/2026, giờ Việt Nam.
- Git HEAD `dbc153149753b1005fa81a6893f4359eeb29e7de` · `Wire lender registration and verification into portal cards`. Kiểm thử dùng thêm các thay đổi đang có trong workspace.
- Sao lưu trước migration gồm `fintrust`, `auth` và `supabase_migrations`. Supabase Storage có 0 bucket và 0 object. Archive tùy chỉnh có 1.014 mục và 3.770.633 byte. Đã đọc mục lục và giải nén toàn bộ bằng `pg_restore` vào thiết bị bỏ dữ liệu. SHA-256 `8d0590b24f1211820259386fe138e60f17a08900b4e8042cc97ad5ac08a883e4`. Bản lưu riêng tại `docs/private/backups/supabase-demo-before-202612140005.dump`.
- Supabase PostgreSQL 17.12. Migration `202612140001` đến `202612140005` đã qua lượt rollback và áp dụng thành công. Bản ghi chính sách và snapshot trước nâng cấp tiếp tục được giữ theo phiên bản.

## Dữ liệu đã xác minh

Bộ cũ còn đủ 10 hàng v1. Bộ v2 có 15 hàng. Dữ liệu thu nhập, chi tiêu, dự phòng, nghĩa vụ và thời gian quan sát là dữ liệu giả lập. Cửa sổ gồm sáu tháng từ tháng 6 đến tháng 11/2026. Tất cả 15 tài khoản ngân hàng mẫu tham chiếu được tới kịch bản v2. Kho dữ liệu tra cứu có 5 bản ghi nguồn, đủ trường `observation_v2`. Kiểm tra quan hệ không phát hiện tài khoản loại người vay thiếu hàng người vay.

| Kịch bản | FTS v2 |
| --- | ---: |
| VN01 | 92 |
| VN02 | 100 |
| VN03 | 60 |
| VN04 | 63 |
| VN05 | Chưa đủ dữ liệu thu nhập và dự phòng |
| VN06 | 77 |
| VN07 | 40 |
| VN08 | 71 |
| VN09 | Chưa đủ dữ liệu nghĩa vụ đã xác minh |
| VN10 | 70 |

Năm tài khoản mới đã đăng nhập qua Supabase Auth, liên kết tài khoản ngân hàng mẫu bằng consent hiện hành và tính điểm qua Soroban cục bộ. Mỗi tài khoản có **FTS 100, DTI hiện tại 0%, 0 hồ sơ vay và 0 khoản vay** tại thời điểm kiểm tra. Thông tin đăng nhập nằm trong sổ demo cục bộ đã loại khỏi Git.

| Kịch bản | Ngân hàng và số mẫu | Thu nhập ròng/tháng | Chi tiêu/tháng | Quỹ dự phòng |
| --- | --- | ---: | ---: | ---: |
| VN11 | BIDV · 0000000011 | 32 triệu | 18,7 triệu | 72 triệu |
| VN12 | BIDV · 0000000012 | 36 triệu | 21,7 triệu | 82 triệu |
| VN13 | OCB · 0000000013 | 40 triệu | 24,5 triệu | 90 triệu |
| VN14 | OCB · 0000000014 | 45 triệu | 27,9 triệu | 97 triệu |
| VN15 | VPBank · 0000000015 | 52 triệu | 32,5 triệu | 110 triệu |

## Chính sách trần 300.000 đồng

**BIV BANK · Gói vay tiêu dùng v1** được xác nhận lúc **21:24:50 ngày 13/12/2026** theo giờ Việt Nam. Chính sách đã công bố ghi rõ `maxMonthlyObligationVnd=300000`, hạn mức 1–3 triệu, kỳ hạn 1–12 tháng, lãi 10%/năm, lịch trả `AMORTIZED_FIXED`. Seed trong repo chưa có cấu hình 300.000 đồng cho gói này. Hệ thống có bằng chứng đây là giá trị khóa theo policy đã công bố. Dữ liệu hiện có chưa xác định được ý định nghiệp vụ lúc thiết lập.

| Phép thử lịch trả | Kỳ đầu | So trần nếu không có khoản nợ đang mở |
| --- | ---: | --- |
| 1 triệu · 1 tháng | 1.008.333 đồng | Vượt |
| 2 triệu · 6 tháng | 343.123 đồng | Vượt |
| 3 triệu · 12 tháng | 263.748 đồng | Trong trần |

Hồ sơ 2 triệu từng xem có thêm 2,5 triệu nghĩa vụ hiện tại, nên Contract so **2.843.123** với **300.000**. Để điều chỉnh, BIV BANK cần xác nhận trần là điều kiện chủ ý hay lỗi nhập, rà lại ma trận hạn mức và kỳ hạn, rồi công bố phiên bản mới với ngưỡng đã được duyệt. Có thể giữ trần và thu hẹp điều khoản chào vay nếu đó là chủ đích. Đợt này giữ policy đang hoạt động và toàn bộ kết quả cũ.

## Kiến trúc và nghiệp vụ để cập nhật Word

- **Web và iOS** dùng API v2. Web phục vụ tổ chức, Admin, Lookup Center, bảng thẩm định và Workflow Visualizer. iOS phục vụ người vay, liên kết nguồn ngân hàng mô phỏng, cấp quyền, điểm, hồ sơ, xác nhận điều khoản và thanh toán. Supabase Auth xác minh tài khoản. API kiểm vai trò và phạm vi hồ sơ từ PostgreSQL.
- **PostgreSQL và Backend** giữ người dùng, tổ chức, báo cáo, policy bất biến theo phiên bản, consent và từng revision tài chính. Khi nộp, Backend ghim policy, FTS, số tiền, kỳ hạn, nghĩa vụ và lịch trả. `FTS-DEMO-0.2` tính 30% trả nợ, 25% tích lũy, 25% dự phòng, 20% ổn định. DTI trong FTS dùng nợ hiện tại. `PROJECTED_DTI` cộng tiền trả kỳ đầu rồi so ngưỡng phần trăm đã khóa. `PROJECTED_OBLIGATION` so số VND riêng.
- **LendingRules** có ABI thường và ABI dự kiến DTI. Bản Testnet nhận đầu vào tài chính giả lập và mã tham chiếu kỹ thuật. Backend ký envelope, lưu mã giao dịch, gửi RPC, đọc lại quyết định và kiểm event đúng contract. Hai gói công bố trước đợt này vẫn dùng deployment Local từng ghim. Để phát hành trên Testnet, tổ chức tạo một phiên bản chính sách mới. Môi trường demo chỉ cho gửi hồ sơ Testnet có khóa fixture được khai báo.
- **Tra cứu** chỉ tự khởi động khi lượt xét đầu thiếu dữ liệu bắt buộc. Dữ liệu tra cứu được lọc theo tổ chức có quan hệ, phạm vi và thời hạn consent. Lượt hai cần dữ liệu mới hợp lệ, giữ cùng policy, ghim revision mới và chống chạy trùng. Kết quả thiếu dữ liệu tách riêng khỏi kết quả trượt nghiệp vụ và lỗi kỹ thuật.
- **Ngoại lệ** mặc định bị chặn. Gói phải cấu hình giới hạn cho từng Soft Rule mà contract ghi nhận. Quyết định Admin có bản ghi riêng, giữ nguyên FAIL và yêu cầu ngân hàng xác nhận thủ công. Người vay tiếp tục phải chấp nhận điều khoản trước giải ngân.
- **FinTrustScore** tính điểm mô phỏng bằng mô hình đã duyệt. Nhánh demo dùng Soroban cục bộ để so với phép tính Backend. **FinTrustProof** ghi và đọc digest có salt, tách giao dịch bằng chứng khỏi giao dịch LendingRules. **FinTrustAI** diễn giải dữ kiện đã ghim và có báo cáo mẫu khi model tạm thời chưa sẵn sàng. Workflow Visualizer phân biệt Local, Mock và Testnet theo kết quả thực thi.
- **Vòng đời vay** tiếp tục mô phỏng giải ngân, biên nhận, lịch trả, thanh toán, AutoPay và tất toán. Dữ liệu chi tiết và danh tính lưu tại Supabase. Word nên mô tả rõ ranh giới này trong phần Stellar, FTS, xét duyệt hai vòng, ngoại lệ và vòng đời khoản vay.

[Xem tài liệu công thức FTS](fintrust-fts-demo-02.md) · [DTI dự kiến](fintrust-projected-dti.md) · [Tài liệu học ba Smart Contract](../../blockchain/docs/HOC-SMART-CONTRACT-FINTRUST.md)

## Contract được đọc lại trên Stellar Testnet

| Contract | Phiên bản nghiệp vụ | Địa chỉ | WASM SHA-256 |
| --- | --- | --- | --- |
| LendingRules | v1 và v2 DTI, có xét theo vòng | `CD2P5PF6XWMNW7WXPASTABIPS7W7B7OWEZTW5AQ2V3ZRQRMIHXK7DZK5` | `da4279528f499676f99c6dc90d7bd78cf1c87a3959940f07195240fac4c40afa` |
| FinTrustScore | FTS-DEMO-0.2 qua `calculate_score_v2`, giữ ABI cũ | `CBNKFWWO5TL5IJYDNNGGGX4M3EFDHYXYE2QBS7J3VEEDGXD65WSS5YZ5` | `7b72451a9e477e51c1a9c3835e65a3f5f1c2f564c05b6a56cca815f3ff5b2e0f` |
| FinTrustProof | ABI ghi và đọc proof v1 | `CD5SJFWUBNNQBRH77O4GK2YZ3PMQTACFA7NVXUTOXVD5IB3WI5DIP45C` | `2056e6ef1bf823ccd4530ca9525bcfafeb0e228ebd66517f661e09616d77554a` |

API sống trả `testnet` và đúng LendingRules Contract ID. Web dùng cùng nhãn. iOS launcher đọc được 8 tài khoản người vay, gồm 5 tài khoản mới, và 7 tài khoản Web. Bộ kiểm Web qua 100 bài, iOS qua 51 unit test. Bộ PostgreSQL sạch và nâng cấp qua tra cứu hai vòng, ngoại lệ, giải ngân, AutoPay, trả nợ và tất toán mô phỏng.

Hồ sơ QA riêng `13daae6f-e9c0-4864-b946-3fe01e4e48fb` dùng Supabase demo. DTI dự kiến **5,52%**. Contract trả **PASS**, API Admin và Workflow Visualizer khớp hash, ledger và event. Dữ liệu đầu vào đủ nên không có yêu cầu tra cứu. RPC có một lượt envelope chờ quá hạn vì số thứ tự đã được giao dịch khác dùng. Backend đã tra hash, chờ hết hiệu lực rồi tiếp tục và xác nhận một quyết định. [Giao dịch LendingRules · ledger 6237686](https://stellar.expert/explorer/testnet/tx/351d9b94503a714370610efc269106384b7ffa3f01ab7a2693867837dbb9f39d) · [FinTrustProof · tiếp nhận hồ sơ](https://stellar.expert/explorer/testnet/tx/92f7d1aa1cded7eccbd93310e3954bda3ae7ad08f56319c7387dbf96b682ebe3) · [FinTrustProof · giải ngân](https://stellar.expert/explorer/testnet/tx/42f880ab69eba389d67e2d0f1459b514875abc9569cf0e47fb994230bfe66efa)

Hồ sơ QA đã qua đăng nhập Supabase Auth, tính điểm, nộp lại cùng khóa chống trùng, xác nhận chính sách Testnet, xem PDF, quyết định ngân hàng, chấp nhận điều khoản, giải ngân, thanh toán **6/6 kỳ** và tất toán. PostgreSQL lưu **một lần xét với một receipt Testnet**. FinTrustAI hoàn tất bằng `gemma2:9b` với nguồn `AI_PROVIDER`. PDF phát hành đầu tiên dùng `TEMPLATE_FALLBACK` theo luồng phát hành trước khi diễn giải AI hoàn tất. Gói QA đã ở trạng thái `WITHDRAWN`. Một bản nháp QA chưa sử dụng cũng đã được rút.

Luồng thiếu dữ liệu và xét lại vòng hai được chạy qua PostgreSQL tạm trong đợt xác nhận này. Giao dịch Testnet thử vòng hai của đợt chuẩn hóa trước có tại [báo cáo Testnet trước đó](fintrust-chuan-hoa-nghiep-vu-2026-12-14.md). AutoPay được kiểm trong hồi quy cục bộ. Bản demo lưu username và mật khẩu ở sổ tài khoản riêng của máy. Tên nút, bố cục, công thức tài chính và file Word vẫn theo bản hiện hành.

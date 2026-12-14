# FinTrust · Tích hợp Ollama cho ba luồng

## Hiện trạng và phạm vi

- Người dùng đã xác nhận Ollama local phản hồi với `gemma2:9b`. Root `.env` đã có cấu hình điểm sàn ở dạng chú thích. Backend hiện chỉ chấp nhận HTTPS, yêu cầu đủ URL/model/key và dùng timeout 5 giây.
- Web đã có màn chọn và so sánh gói. iOS đã có danh sách và chi tiết gói. Backend v02 đã có catalog, API gợi ý điểm sàn, API PDF theo vai trò và phiên bản báo cáo.
- Dùng `integration/lending-demo` tại `a6b41a1` làm mốc chung nếu Leader xác nhận đây vẫn là bản demo cần giữ. Commit này đã bao gồm `develop` tại `6ee7f27` và các bản sửa tích hợp Web/iOS. Tạo nhánh theo nhiệm vụ từ cùng mốc đã chốt. Kiểm tra WIP trước khi thao tác, giữ các worktree đang có việc và dùng worktree riêng nếu cần.
- Đội thực hiện gồm Leader, Backend, Web và iOS. Blockchain giữ ABI và vai trò xét duyệt hiện có. Dùng dữ liệu giả để nghiệm thu. Báo cáo dùng mẫu PDF Backend hiện hữu. Sử dụng mẫu chính thức khi người dùng cung cấp và chốt nội dung.
- Tệp PDF mẫu và tên chuẩn nằm tại [docs/templates/loan-pdfs](../templates/loan-pdfs/README.md).
- Chuyển sang giao prompt thủ công cho các worktree của Bằng. Các phiên thử trong worktree tạm đã dừng. Mốc mã nguồn chung là `a6b41a1`, hai mẫu PDF nằm trong thư mục mẫu của repo chính.

## Hợp đồng chung OL-01

| Luồng | Hợp đồng |
|---|---|
| So sánh | `POST /api/v2/public/packages/compare`, body `{"packageIds":["idA","idB"]}` với 2–3 ID gói công khai khác nhau. Backend đọc version đang công khai và trả envelope hiện có với `data: { packages, explanation, source }`. `packages` là mảng theo thứ tự request. Mỗi mục có `id, name, annualInterestPct, minAmountVnd, maxAmountVnd, minTermMonths, maxTermMonths`. `explanation` là text tiếng Việt, `source` là `AI_PROVIDER` hoặc `RULE_BASED`. ID trùng hoặc số lượng sai trả 400, gói không công khai hoặc không khả dụng trả 404. Giao diện dùng bảng so sánh hiện có và bỏ kết quả cũ khi đổi tập gói. |
| Điểm sàn | Giữ `POST /api/v2/lender/fts-floor/suggestions`, body và envelope hiện có. Kết quả `suggestedMinFts, reason, source, suggestionFingerprint`. Chỉ gửi điều khoản và kỳ vọng đã kiểm tra của gói. Ngân hàng xem và xác nhận, giữ cơ chế fingerprint và chặn xác nhận gợi ý đã cũ. Ollama lỗi thì giữ đường nhập tay hiện tại và báo lỗi rõ. |
| PDF | Giữ API Admin/Lender về xem, tải, phát hành version và xác nhận đã xem. Backend dùng kết quả có thẩm quyền tại lúc xét và số liệu hồ sơ đã lưu. Tạo PDF mặc định bằng mẫu và câu từ mapping mã lý do. Ví dụ `CASH_FLOW`: điểm 59, ngưỡng 60. Khi bật AI, chỉ gửi bảng dữ kiện tối thiểu và nhận `{ explanation }`; số liệu, mã lý do, trạng thái, tenant và quyền truy cập lấy trực tiếp từ Backend. File PDF và thông báo theo phiên bản vẫn dùng cơ chế hiện hành. |

Các thông tin về phí và tổng tiền trả chỉ hiển thị khi Backend có dữ liệu và công thức tương ứng. Phạm vi so sánh này dùng dữ liệu công khai, theo yêu cầu người dùng. Mỗi lượt gửi hồ sơ, xét duyệt và giải ngân phải chạy độc lập với Ollama. Đối với AI diễn giải hồ sơ, bỏ CCCD, tên, sao kê gốc, số tài khoản, dữ liệu định danh và prompt chứa dữ liệu tài chính khỏi log. Bản PDF theo phạm vi quyền hiện có. Không dùng thông tin nhạy cảm làm đầu vào gợi ý điểm sàn.

## Bổ sung OL-02 · Hồ sơ đề nghị vay trên iOS

- **iOS:** Thêm form nhiều bước vào luồng nộp hồ sơ. Thu thập thông tin cá nhân và liên hệ, nghề nghiệp/hợp đồng, thu nhập/chi phí, nghĩa vụ nợ, mục đích và nguồn trả nợ. Hiển thị có điều kiện các nhóm vợ/chồng, bảo hiểm, việc làm và khoản nợ. Điền sẵn dữ liệu đã xác minh khi có. Người dùng kiểm tra và xác nhận trước khi gửi. Không lưu trường nhạy cảm vào bộ nhớ tùy chọn của ứng dụng.
- **Backend:** Mở rộng `POST /api/v2/borrower/applications` với `loanProfile: {fields: Record<string,string|boolean>}`. Dùng đúng tên trường trong `FinTrust_Loan_Form_Fields.json`, xác thực kiểu, giá trị và tình huống áp dụng. Trình cũ vẫn gửi được. Giá trị gói, số tiền, kỳ hạn, tài khoản đã khóa, mã hồ sơ và metadata xác nhận lấy từ Backend. Snapshot và PDF dùng quyền hiện có, dữ liệu nhạy cảm giữ ngoài log, Ollama và Blockchain.
- **Web/iOS:** Tải hồ sơ đề nghị qua `GET /api/v2/{borrower|admin|lender}/applications/:id/loan-application/pdf`. Web thêm nút trong chi tiết Admin/Ngân hàng cạnh báo cáo thẩm định. iOS có thể thêm nút ở chi tiết hồ sơ cá nhân. Hồ sơ cũ hoặc không đủ quyền trả `404 NOT_FOUND`. Ngân hàng truy cập sau khi FinTrust chuyển hồ sơ.
- **Nghiệm thu:** Nhập và gửi hồ sơ giả có các nhóm tài chính và nợ, kiểm snapshot cùng mã với PDF, kiểm nhập sai, gửi lặp và bản cũ, thử Admin đúng quyền và ngân hàng đúng thời điểm. Tách PDF đề nghị vay khỏi PDF thẩm định. Kiểm tải PDF có tiếng Việt với dữ liệu giả. Sau đó mới chạy ba luồng OL-01 và hồi quy nộp hồ sơ/giải ngân.

## Thứ tự thực hiện

| Phase | Có thể làm song song | Bàn giao và điều kiện qua phase |
|---|---|---|
| 0 · Baseline | Leader chốt base SHA, kiểm tra worktree, giữ OL-01 làm nguồn chung. | `READY OL-01` gồm SHA, fixture response và URL API demo khi sẵn sàng. |
| 1 · Xây dựng | Backend làm adapter local và ba luồng. Web làm nút so sánh và nối luồng điểm sàn bằng fixture. iOS làm chọn 2–3 gói và so sánh bằng fixture. | Backend chạy test theo từng luồng. Web typecheck/build. iOS build/unit với fixture. Cả hai ứng dụng kiểm loading, lỗi và retry. |
| 2 · Nối thật | Backend bàn giao commit và API demo sau khi smoke. Web/iOS thay fixture bằng API, kiểm cùng tập gói và cùng nguồn kết quả. | `READY OL-API` gồm SHA, API URL, lệnh test, bằng chứng gọi model thật và tình huống Ollama tắt. Web/iOS trả `ACK` sau khi đối chiếu payload. |
| 3 · Tích hợp | Leader review rồi gộp Backend → Web → iOS trên nhánh ứng viên. | Kiểm thử một lượt trên Mac chạy Ollama, Backend và Web/iOS trỏ cùng API. Sau đó lưu SHA và kết quả từng ca. |

## Prompt gửi Backend

```text
CODEX(BACKEND)
Làm trong fintrust-worktree-codex. Mốc tích hợp là a6b41a1. Đọc AGENTS.md của fintrust-pr và kế hoạch docs/leader/fintrust-ollama-plan.md (OL-01, OL-02). Tạo nhánh từ mốc này hoặc dùng worktree Backend mới nếu có WIP. Hai PDF và file mapping nằm trong fintrust-pr/docs/templates/loan-pdfs. Chỉ sửa API, migration, dependencies và cấu hình mẫu. Không sửa .env thật.

1. Hoàn thiện hồ sơ đề nghị vay. Mở rộng POST /api/v2/borrower/applications để nhận thêm loanProfile: {fields: Record<string,string|boolean>}. Giữ tương thích với request cũ. Tên trường theo FinTrust_Loan_Form_Fields.json. Validate allowlist, kiểu, độ dài, giá trị và điều kiện áp dụng, từ chối dữ liệu sai theo HTTP 422 VALIDATION hiện có. Dữ liệu gói/số tiền/kỳ hạn/lãi suất/tài khoản đã khóa cùng mã hồ sơ và metadata xác nhận lấy từ Backend. Lưu snapshot riêng, bất biến, cùng transaction và cơ chế gửi lặp hiện có. Dữ liệu định danh và dữ liệu tài chính chi tiết chỉ đi vào đường lưu và tạo tài liệu có phân quyền.
2. Nối hai mẫu PDF. Điền mẫu FinTrust_Giay_De_Nghi_Vay_Von_Fillable.pdf từ snapshot. Thêm GET /api/v2/{borrower|admin|lender}/applications/:id/loan-application/pdf dùng auth hiện có. Người dùng chỉ xem hồ sơ mình, Admin theo scope, ngân hàng đúng tenant sau khi FinTrust chuyển hồ sơ. Hồ sơ cũ thiếu snapshot và yêu cầu ngoài quyền trả 404. Với mẫu assessment-report-template.pdf, nối đúng generator của lending demo đang chạy, giữ phiên bản, quyền, thông báo và xác nhận đã xem. PDF mặc định dùng diễn giải từ mã lý do. Nếu bật Ollama, chỉ gửi dữ kiện tối thiểu và nhận explanation; chạy ngoài transaction và ngoài đường ra quyết định/giải ngân. Dùng font Unicode khi điền PDF tiếng Việt. Kiểm báo cáo dưới sàn, FAIL và quyết định ngoại lệ theo đúng nguồn.
3. Nối Ollama gemma2:9b qua http://127.0.0.1:11434/v1/chat/completions. Chỉ mở đúng endpoint loopback này cho HTTP, giữ HTTPS theo cấu hình cũ, chặn redirect và không nhận URL provider từ client. Kiểm JSON output, đo timeout khi model nạp lần đầu, tránh log nội dung hồ sơ. Bảo đảm chế độ local không gửi báo cáo qua Gemini. Giữ hợp đồng điểm sàn, quyền và fingerprint. Thêm API so sánh theo OL-01, dùng catalog công khai và fallback RULE_BASED khi AI lỗi.
4. Bàn giao API schema và fixture cho Web/iOS khi chốt. Chạy test ca hợp lệ/sai kiểu, gửi lặp, hồ sơ cũ, tải PDF khác tenant, tiếng Việt, CASH_FLOW 59/60 với FTS 70/70, và Ollama tắt. Nếu gọi được gemma2:9b thật bằng dữ liệu giả, ghi bằng chứng riêng. Commit và báo READY OL-API với SHA, migration, cấu hình cần bật, lệnh test và mục còn chờ. Không merge.
```

## Prompt gửi Web

```text
WEB
Làm trong fintrust-worktree-web-lender-floor, hoặc worktree Web riêng từ a6b41a1 nếu có WIP. Đọc AGENTS.md của fintrust-pr và docs/leader/fintrust-ollama-plan.md (OL-01, OL-02). Chỉ sửa apps/web. Làm song song bằng fixture rồi nối API thật khi có READY OL-API.

1. Dùng màn so sánh hiện có, thêm nút AI hỗ trợ so sánh khi chọn được 2–3 gói. Gọi POST /api/v2/public/packages/compare theo OL-01. Hiện diễn giải và nguồn AI_PROVIDER/RULE_BASED. Giữ bảng so sánh khi lỗi, có loading/Thử lại và bỏ kết quả cũ khi tập gói thay đổi. Xử lý gói bị ẩn hoặc mất kết nối.
2. Kiểm FinTrustAI phân tích trong wizard ngân hàng. Dùng API Backend hiện có, hiện điểm và lý do, giữ ngân hàng xác nhận, nhập tay khi AI lỗi và kiểm fingerprint khi sửa điều khoản.
3. Trong chi tiết hồ sơ Admin/Ngân hàng, đặt hành động xem hoặc tải Hồ sơ đề nghị vay cạnh Báo cáo thẩm định. Tải qua GET /api/v2/{admin|lender}/applications/:id/loan-application/pdf bằng client có xác thực. Xử lý 404 cho hồ sơ cũ hoặc ngoài quyền. Giữ luồng xem PDF thẩm định, phiên bản, xác nhận đã xem và quyền quyết định hiện có. Form nhập chi tiết giao cho iOS.
4. Chạy test liên quan và build, kiểm cùng mã hồ sơ với Backend. Bàn giao SHA, lệnh test, kết quả theo vai trò và mục còn chờ. Không merge.
```

## Prompt gửi iOS

```text
IOS
Làm trong fintrust-worktree-gemini-ios, hoặc worktree iOS riêng từ a6b41a1 nếu có WIP. Đọc AGENTS.md của fintrust-pr và docs/leader/fintrust-ollama-plan.md (OL-01, OL-02). Xem FinTrust_Loan_Form_Fields.json và mẫu FinTrust_Giay_De_Nghi_Vay_Von_Fillable.pdf trong fintrust-pr/docs/templates/loan-pdfs. Chỉ sửa apps/ios. Ưu tiên hoàn thành form trước phần AI so sánh.

1. Thêm form SwiftUI nhiều bước vào luồng đăng ký vay trước màn xác nhận, dùng thành phần và phong cách hiện có. Nhóm bước gồm (1) cá nhân và liên hệ, (2) việc làm và thu nhập/chi phí, (3) nghĩa vụ nợ và lịch sử quá hạn, (4) mục đích vay và nguồn trả nợ, (5) xem lại và xác nhận. Điền sẵn dữ liệu đã xác minh nếu có. Hiển thị vợ/chồng, bảo hiểm, chủ sử dụng lao động/hợp đồng và các dòng nợ khi áp dụng. Phân biệt trường bắt buộc theo nhóm với trường tùy chọn. Cho quay lại và sửa, dùng bàn phím đúng loại, báo lỗi tại trường.
2. Gửi qua POST /api/v2/borrower/applications hiện có, thêm loanProfile: {fields: Record<string,string|boolean>} theo đúng tên trường PDF. Gửi borrower_confirmed=true khi người dùng xác nhận. Mã hồ sơ, gói, lãi, tài khoản đã khóa, mốc thời gian và dữ kiện xác nhận do Backend lấy từ nguồn chuẩn. Giữ luồng idempotency, tải lại và điều hướng sau gửi. Không đưa dữ liệu định danh, tài khoản hoặc hồ sơ thô vào log/UserDefaults. Trong chi tiết hồ sơ cá nhân, thêm tải PDF từ GET /api/v2/borrower/applications/:id/loan-application/pdf nếu endpoint đã sẵn sàng.
3. Thêm chọn 2–3 gói công khai và so sánh theo OL-01. Gọi Endpoint Backend, hiện loading/lỗi/Thử lại, bảng so sánh và diễn giải theo đúng tập gói đã chọn. Giữ luồng xem chi tiết và đăng ký đang chạy.
4. Test DTO với fixture, luồng nhập bắt buộc và ca nhóm tùy chọn, giữ đủ giá trị khi quay lại, lỗi 422 và gửi lặp. Build generic Simulator nếu môi trường cho phép. Không cần mở Simulator ở worktree trong lượt này. Bàn giao SHA, lệnh test và mục chưa chạy; Leader chạy Simulator một lần ở lượt tích hợp. Không merge.
```

## Checklist nghiệm thu

- [ ] Backend thực sự gọi Ollama local với `gemma2:9b`, model trả dữ liệu hợp lệ và ghi nhận được chế độ `AI_PROVIDER` với hồ sơ/gói giả.
- [ ] Web và iOS so sánh cùng 2–3 gói, đúng điều khoản và thứ tự. Gói bị ẩn, ID trùng, đổi lựa chọn khi request đang chạy và mất kết nối có hành vi đúng.
- [ ] Ngân hàng nhận điểm sàn và lý do, xác nhận bằng tay. Khi đổi điều khoản, gợi ý cũ mất hiệu lực. Ollama tắt vẫn nhập sàn thủ công.
- [ ] PDF ca đạt, `CASH_FLOW` và dưới sàn mở được, đúng số liệu snapshot. Ca ngoại lệ không ghi AI hay Smart Contract là người duyệt. Kiểm PDF từng vai trò, quyền truy cập chéo tenant, version cũ và thông báo.
- [ ] Khi Ollama tắt, bảng so sánh vẫn xem được và báo cáo mặc định vẫn phát hành. Khi bật diễn giải AI, PDF chỉ nhận câu diễn giải đã kiểm tra, giữ dữ kiện và quyết định từ Backend.
- [ ] Chạy lại luồng xét duyệt và giải ngân demo khi Ollama bật và khi Ollama tắt. Không đổi kết quả nghiệp vụ, không sinh thông báo trùng và không gắn nhãn Stellar cho ca chỉ chạy cục bộ.

## Nghiệm thu bản tích hợp · 11/12/2026

- Nhánh cục bộ `integration/fintrust-ollama` tại `39601d1`. Đã lấy Backend `2dc99b8`, Web `5e82b08` và iOS `7f4fb9e` trên mốc `a6b41a1`.
- Đã sửa loader API đọc cờ Ollama và đường dẫn font từ file env, nâng timeout riêng cho so sánh iOS phù hợp timeout model, cố định ngày của fixture Web và sửa payload mock iOS theo API.
- Web 90/90 test và build đạt. iOS 46/46 unit test chạy trên iPhone 17 Pro Simulator với chữ ký cục bộ. Backend 12/12 test được chạy đạt, một test WASM trong nhóm unit bị skip và luồng HTTP với Soroban WASM local đã kiểm riêng.
- Smoke HTTP trên PostgreSQL tạm đạt khi bật và tắt Ollama, gồm TH1/TH2/TH3, gửi lặp, quyền tải PDF và hai chứng từ. Khi bật, so sánh và phát hành lại báo cáo nhận `AI_PROVIDER`. Khi tắt, so sánh nhận `RULE_BASED` và PDF thẩm định vẫn sinh theo mẫu. Gọi service gợi ý điểm sàn với model thật và quyền giả nhận `AI_PROVIDER` cùng fingerprint.
- Chờ thao tác E2E qua giao diện trên cùng một mã hồ sơ. Một số kịch bản UI iOS cũ đang đi theo nút của form một bước. Checkout `develop` và dữ liệu thật chưa triển khai các thay đổi này. Kết quả Blockchain đang ở mức Soroban local.

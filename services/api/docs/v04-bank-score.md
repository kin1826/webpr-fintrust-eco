# FinTrust v0.4 · Liên kết ngân hàng, FHS và điểm sàn

[Bank-link DTO](../../../packages/contracts/v0.2/BANK-LINK-API.md) · [Score DTO](../../../packages/contracts/v0.2/SCORE-API.md) · [Lender floor DTO](../../../packages/contracts/v0.2/LENDER-FLOOR-API.md) · [OpenAPI](../../../packages/contracts/v0.2/openapi.yaml).

## PostgreSQL local

Chạy bootstrap role và migration theo hướng dẫn trong [bàn giao xác minh](v04-identity.md) nếu tạo database mới. Với local đã chạy đợt căn cước, áp phần tiếp theo bằng role migration:

```sh
psql "$MIGRATION_DATABASE_URL" -X -v ON_ERROR_STOP=1 \
  -f supabase/migrations/202612090003_v04_simulated_bank_link.sql \
  -f supabase/migrations/202612090004_v04_fhs_model.sql \
  -f supabase/migrations/202612090005_v04_lender_fhs_floor.sql \
  -f supabase/migrations/202612090006_v04_floor_manual_review.sql \
  -f supabase/seed_v04_financial_scenarios.sql
```

Seed chạy lại cập nhật cùng 10 mã `VN01`–`VN10`, phiên bản 1, nguồn `FINTRUST_SYNTHETIC_VN`, cùng 10 số mẫu thuộc 3 ngân hàng. Runtime đọc danh mục, tạo phiên và giao dịch liên kết. Runtime thiếu quyền ghi vào seed và quyền xóa liên kết. Snapshot đã chụp giữ dữ liệu và nguồn của thời điểm consent. Khi người vay liên kết lại sau khi hủy/hết hạn, snapshot mới lấy cùng ánh xạ; snapshot cũ tiếp tục phục vụ hồ sơ đã nộp.

## Supabase demo

Script dùng hai file env tách biệt cho role migration và runtime, xác minh TLS, project ref cho cả Auth và session pooler. `check` chạy transaction rồi rollback sau khi seed hai lần. `apply` ghi lịch sử migration, commit rồi đọc lại bằng kết nối `fintrust_runtime` thật.

```sh
FINTRUST_SUPABASE_DB_CA='<đường dẫn CA Supabase đã xác minh>' \
node scripts/apply-supabase-v04-demo.mjs \
  ../fintrust-pr/.env ../fintrust-pr/services/api/.runtime/supabase-v02.env \
  nzvzkjerttdafymokdpu check

FINTRUST_SUPABASE_DB_CA='<đường dẫn CA Supabase đã xác minh>' \
node scripts/apply-supabase-v04-demo.mjs \
  ../fintrust-pr/.env ../fintrust-pr/services/api/.runtime/supabase-v02.env \
  nzvzkjerttdafymokdpu apply
```

Duy trì thư mục migration khi thay schema triển khai. [Hướng dẫn migration của Supabase](https://supabase.com/docs/guides/deployment/database-migrations).

## Tính điểm và gợi ý điểm sàn

Dùng runner và WASM ở commit Blockchain `d1fe65d`; hướng dẫn build nằm tại `blockchain/docs/score-local.md` trong worktree Blockchain. Đặt biến môi trường sau trước khi chạy `npm run dev:api:v02 -- <runtime-env>`.

| Cấu hình | Giá trị |
| --- | --- |
| `FINTRUST_SCORE_ENGINE` | `soroban-local` để chạy WASM, hoặc `backend-local` để tính số nguyên tại Backend |
| `FINTRUST_SCORE_RUNNER` | Đường dẫn tuyệt đối tới `blockchain/target/debug/fintrust-score-local` |
| `FINTRUST_SCORE_WASM` | Đường dẫn tuyệt đối tới `blockchain/target/wasm32v1-none/release/fintrust_score.wasm` |
| `FINTRUST_FLOOR_AI_URL` | Endpoint HTTPS của nhà cung cấp hỗ trợ Chat Completions và JSON object |
| `FINTRUST_FLOOR_AI_MODEL` | Model do nhà cung cấp cấu hình |
| `FINTRUST_FLOOR_AI_KEY` | Khóa API chỉ lưu trong cấu hình server |
| `FINTRUST_FLOOR_DEMO_FALLBACK` | `1` để bật gợi ý mô phỏng khi môi trường chưa cấu hình cả ba biến AI |

API giữ nguồn thực tế của lần tính cùng kết quả. Runner lỗi trả `SCORE_ENGINE_UNAVAILABLE`, client có thể thử lại. Gợi ý từ nhà cung cấp lỗi trả `FHS_SUGGESTION_UNAVAILABLE`, người dùng có thể nhập tay. Gợi ý demo và nhà cung cấp dùng chung DTO. [Chat Completions API](https://platform.openai.com/docs/api-reference/chat/create).

## Kiểm thử với tài khoản mới

1. Đăng ký người vay, lưu hồ sơ và xác minh căn cước. Mở **Liên kết ngân hàng**, chọn BIDV rồi thử số `0000000005` để thấy lỗi sai ngân hàng.
2. Nhập BIDV `0000000001`, mở màn consent rồi hủy. Tạo lại và chọn **Đồng ý và liên kết**. Kiểm mask `****0001`, đăng nhập lại và thấy liên kết còn hiệu lực. Trước khi bấm tính, GET score là `PENDING`.
3. Bấm tính, thấy 84 **Khá**, sau đó gọi lại nhận cùng assessment. Hủy liên kết rồi liên kết BIDV `0000000003` để thấy 32 **Xấu**, hoặc OCB `0000000005` để thấy **Chưa đủ dữ liệu**.
4. Từ tổ chức đối tác đã duyệt, tạo gói, thử gợi ý và chỉnh ngưỡng thành 70 trước khi xác nhận/công bố. Điểm 32 vẫn nộp được và hồ sơ mang cờ `BELOW_FLOOR` trong hàng chờ xét duyệt thủ công. Điểm 70 và 84 mang cờ `MEETS_FLOOR`. Ca thiếu dữ liệu nhận `PRECONDITION_FAILED`. Hồ sơ đã nộp vẫn đọc được sau khi hủy liên kết.

Smoke dành cho API local dùng Auth mô phỏng và PostgreSQL cô lập. Biến admin local bật thêm ca tạo tổ chức test, duyệt fixture và kiểm điểm sàn. Có thể bỏ biến này để chạy riêng ca bank và score.

```sh
FINTRUST_V04_API_URL=http://127.0.0.1:4424/api/v2 \
FINTRUST_V04_TEST_ADMIN_URL=postgresql://postgres@127.0.0.1:55494/postgres \
node services/api/test/smoke-bank-score-v04.mjs
```

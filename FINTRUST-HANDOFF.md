# FinTrust · Bàn giao cho CODEX(BACKEND)

**Run `fintrust-lending-demo-01` · Lượt 2 · 10/12/2026**

Worktree `fintrust-worktree-codex` · Nhánh `feat/lending-demo-backend` · Commit bàn giao `Implement lending demo BE-04 to BE-06 lifecycle` (nền `9a1f2bc`). Phạm vi sửa gồm `services/api/`, `supabase/`, `packages/contracts/v0.2/`, smoke và báo cáo Backend.

## Khi vào phiên mới

1. Đọc [AGENTS.md](../fintrust-pr/AGENTS.md) và [checkpoint chung](../fintrust-pr/docs/leader/fintrust-lending-demo-checkpoint.md). Prompt giao việc bắt đầu bằng `CODEX(BACKEND)`. File này ghi ngữ cảnh và checkpoint, phạm vi làm theo prompt đã giao.
2. Chạy `pwd`, `git status --short --branch` và `git log -5 --oneline`. Đọc diff chưa commit trước khi sửa. Nếu HEAD đã tiến thêm, đối chiếu report và tín hiệu READY mới nhất, tiếp tục từ phần đã được xác minh.
3. Đọc [prompt đúng vai trò trong file theo lượt](../fintrust-pr/docs/prompts/lending-demo/GUI-THEO-LUOT.md#lượt-2--codex-backend--be-04-đến-be-06) ở dòng 40 và [kế hoạch nghiệm thu](../fintrust-pr/docs/leader/fintrust-lending-demo-plan.md).

## Trạng thái và việc tiếp theo

**BE-04 → BE-05 → BE-06 đã xong ở mức READY local.** Đã phát ba report bằng chứng:

- [READY BE-04](reports/codex/fintrust-lending-demo-01-be-04.md) · điều khoản, AUTO/MANUAL, simulator, khoản vay, hoa hồng 0,5%, proof, đối soát `PAYOUT_UNKNOWN`, cập nhật FHS.
- [READY BE-05](reports/codex/fintrust-lending-demo-01-be-05.md) · trả tay, AutoPay `19.000 ₫`/khoản, nhắc 3/1 và 10/5/3/1, thiếu số dư, proof quá hạn theo ngày.
- [READY BE-06](reports/codex/fintrust-lending-demo-01-be-06.md) · dashboard JSON/Excel, pause/stop tổ chức, smoke tổng `D06`–`D13`.

Đã chạy:

```sh
PG_BIN=/opt/homebrew/opt/postgresql@16/bin PSQL_BIN=/opt/homebrew/opt/postgresql@16/bin/psql \
  bash services/api/test/smoke-lending-postgres-demo.sh
PG_BIN=/opt/homebrew/opt/postgresql@16/bin \
  node scripts/smoke-auth-v02.mjs
```

Cả hai database sạch và nâng cấp v0.4 đều qua `D06`–`D13`; auth regression qua Phase 04–07. Chưa gọi Supabase hosted, Gemini live hay mạng thanh toán thật.

Việc tiếp theo cho Leader:

1. Chạy lại hai lệnh trên trong worktree này.
2. Kiểm migration `202612100010_lending_demo_bank_simulator.sql` và `202612100011_lending_demo_lifecycle.sql` trước khi áp lên database demo.
3. Nối Web/iOS theo base URL `http://127.0.0.1:4020/api/v2`; bật `FINTRUST_LENDING_DEMO_CONTROLS=1` chỉ với database local.
4. Chạy nghiệm thu chung: callback lặp, `UNKNOWN`, AutoPay đã trả tay, trễ hai ngày, reloan revision mới, Excel và quyền stop.
5. Commit diff Backend sau khi Leader xác nhận. Giữ nguyên thay đổi riêng trong `docs/prompts/CODEX.md`.

## Khi bàn giao cho AI kế tiếp

Ghi vào file này hoặc report của worktree: phase đã xong, commit hoặc diff, phase đang làm, phụ thuộc còn thiếu, lệnh và kết quả đã chạy, bước đầu tiên cho phiên sau. Gửi READY theo từng mốc và đối chiếu checkpoint chung của Leader. Giữ tên worktree theo vai trò khi đổi model.


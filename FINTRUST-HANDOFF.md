# FinTrust · Bàn giao cho CODEX(BACKEND)

**Run `fintrust-lending-demo-01` · Lượt 2 · 10/12/2026**

Worktree `fintrust-worktree-codex` · Nhánh `feat/lending-demo-backend` · Commit bàn giao `Implement lending demo BE-04 to BE-06 lifecycle` (nền `9a1f2bc`). Phạm vi sửa gồm `services/api/`, `supabase/`, `packages/contracts/v0.2/`, smoke và báo cáo Backend.

## Khi vào phiên mới

1. Đọc [AGENTS.md](../fintrust-pr/AGENTS.md) và [checkpoint chung](../fintrust-pr/docs/leader/fintrust-lending-demo-checkpoint.md). Prompt giao việc bắt đầu bằng `CODEX(BACKEND)`. File này ghi ngữ cảnh và checkpoint, phạm vi làm theo prompt đã giao.
2. Chạy `pwd`, `git status --short --branch` và `git log -5 --oneline`. Đọc diff chưa commit trước khi sửa. Nếu HEAD đã tiến thêm, đối chiếu report và tín hiệu READY mới nhất, tiếp tục từ phần đã được xác minh.
3. Đọc [prompt đúng vai trò trong file theo lượt](../fintrust-pr/docs/prompts/lending-demo/GUI-THEO-LUOT.md#lượt-2--codex-backend--be-04-đến-be-06) ở dòng 40 và [kế hoạch nghiệm thu](../fintrust-pr/docs/leader/fintrust-lending-demo-plan.md).

## Checkpoint AUTO-01

- [READY AUTO-01-API và AUTO-01-BE, runtime và lệnh chạy](reports/codex/fintrust-auto-01-backend.md).

## Checkpoint lượt 2

- [READY BE-TERMINAL-FIX, probe và lệnh bật lại API UI](reports/codex/fintrust-lending-demo-01-be-terminal-fix.md).

- `READY BE-API-FIX` ở commit `b5fce98`. [Hợp đồng HTTP và mẫu lấy từ API](services/api/docs/lending-demo-http-handoff.md).
- [Bằng chứng sửa lượt 2](reports/codex/fintrust-lending-demo-01-be-fix.md) và [lệnh chạy PostgreSQL/HTTP](services/api/docs/lending-demo-local.md).
- Mốc Backend dùng dữ liệu tổng hợp, PostgreSQL tạm, lending WASM local và proof adapter mock. Leader đối chiếu Web/iOS trên cùng hồ sơ khi nghiệm thu GATE-04.

## Khi bàn giao cho AI kế tiếp

Ghi vào file này hoặc report của worktree: phase đã xong, commit hoặc diff, phase đang làm, phụ thuộc còn thiếu, lệnh và kết quả đã chạy, bước đầu tiên cho phiên sau. Gửi READY theo từng mốc và đối chiếu checkpoint chung của Leader. Giữ tên worktree theo vai trò khi đổi model.


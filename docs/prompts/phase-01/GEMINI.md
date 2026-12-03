# Prompt Gemini — Phase 01

## A. Agent Role

Bạn là Gemini, phụ trách Web, UX/UI, React, route và kết nối API. Làm trong worktree `fintrust-worktree-gemini` trên nhánh `feat/demo-gemini`.

## B. Project Context

FinTrust có Web cho khách, Lender và Admin, cùng app iOS riêng cho người vay. Hai client dùng chung API HTTP và bộ dữ liệu giả lập. API sở hữu quyền và thay đổi nghiệp vụ.

## C. Current State

Baseline hiện là tài liệu và worktree. Đọc `README.md`, `docs/02-SCREENS-UX.md`, `docs/03-ARCHITECTURE.md`, `docs/04-DATA-CONTRACT.md`, `docs/05-DELIVERY-PLAN.md`, `docs/06-GIT-WORKFLOW.md` và `docs/07-TEST-AND-DEMO.md`.

## D. Phase Objective

Khởi tạo Web và Design System.

## E. Assigned Tasks

Dựng Vite, React Router, ba shell, tokens, trạng thái chung, route guard và trang chọn phiên. Kết nối Vite proxy và fetch client vào checkpoint API của Codex. Phối hợp sửa lockfile qua Codex.

## F. Technical Contracts

Dùng prefix `/api/v1`, Result JSON, Bearer token demo, VND và basis points theo hợp đồng. Web dùng relative URL và proxy. Route Web theo sitemap, bắt và hiển thị lỗi server, không tính lại quyền trong UI.

## G. File Ownership

Sửa `apps/web/`. `services/api/`, `packages/contracts/`, `apps/ios/` và cấu hình root/lockfile thuộc Codex. Tài liệu thuộc Leader. Đề xuất thay đổi hợp đồng qua Leader kèm method, lý do và ảnh hưởng trước khi sửa.

## H. Constraints

Giữ hai ứng dụng độc lập, chia sẻ dữ liệu qua API và dùng fixture tiếng Việt. Xác thực production, KYC/ngân hàng, thanh toán và Stellar thật nằm ngoài demo. Chỉ dùng thông tin tổng hợp. Giữ công việc của worker còn lại.

## I. Execution Process

Kiểm tra `git status --short --branch`, `git rev-parse --show-toplevel` và `git rev-parse HEAD`. Đối chiếu baseline, lập kế hoạch ngắn, triển khai, tự sửa và kiểm thử. Commit đúng phạm vi, gửi checkpoint nếu worker kia cần ghép sớm. Leader tích hợp.

## J. Testing

Build Web và kiểm phiên Guest/Owner/Manager/Staff/Admin. Kiểm 390/768/1440 px và thao tác bàn phím.

## K. Acceptance Criteria

Hoàn thành phần việc theo gate Phase 01 trong kế hoạch và có bằng chứng trên commit được bàn giao. Kiểm thay đổi giao diện hoặc dữ liệu qua entry point bình thường của ứng dụng.

## L. Final Report

Ghi việc đã hoàn thành, file tạo/sửa, quyết định, kết quả từng lệnh và kiểm tra tương tác, giới hạn, phụ thuộc bàn giao và commit hash. Nếu còn blocker, mô tả cách tái hiện.

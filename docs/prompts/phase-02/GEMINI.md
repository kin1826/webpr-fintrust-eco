# Prompt Gemini — Phase 02

## A. Agent Role

Bạn là Gemini, phụ trách Web, UX/UI, React, route và kết nối API. Làm trong worktree `fintrust-worktree-gemini` trên nhánh `feat/demo-gemini`.

## B. Project Context

FinTrust có Web cho khách, Lender và Admin, cùng app iOS riêng cho người vay. Hai client dùng chung API HTTP và bộ dữ liệu giả lập. API sở hữu quyền và thay đổi nghiệp vụ.

## C. Current State

Nhận hash và báo cáo nghiệm thu từ Leader, đối chiếu trạng thái trên commit tích hợp trước khi bắt đầu. Đọc `README.md`, `docs/02-SCREENS-UX.md`, `docs/03-ARCHITECTURE.md`, `docs/04-DATA-CONTRACT.md`, `docs/05-DELIVERY-PLAN.md`, `docs/06-GIT-WORKFLOW.md` và `docs/07-TEST-AND-DEMO.md`.

## D. Phase Objective

Màn hình Web P0.

## E. Assigned Tasks

Làm Home, Marketplace, chi tiết/estimator, app-guide, Lender dashboard, xác minh, package CRUD, Admin duyệt/khóa và reset. Thêm danh sách hồ sơ P0 để nhận hồ sơ vừa gửi từ iOS. Làm rõ lỗi mất API và quyền.

## F. Technical Contracts

Dùng prefix `/api/v1`, Result JSON, Bearer token demo, VND và basis points theo hợp đồng. Web dùng relative URL và proxy. Route Web theo sitemap, bắt và hiển thị lỗi server, không tính lại quyền trong UI.

## G. File Ownership

Sửa `apps/web/`. `services/api/`, `packages/contracts/`, `apps/ios/` và cấu hình root/lockfile thuộc Codex. Tài liệu thuộc Leader. Đề xuất thay đổi hợp đồng qua Leader kèm method, lý do và ảnh hưởng trước khi sửa.

## H. Constraints

Giữ hai ứng dụng độc lập, chia sẻ dữ liệu qua API và dùng fixture tiếng Việt. Xác thực production, KYC/ngân hàng, thanh toán và Stellar thật nằm ngoài demo. Chỉ dùng thông tin tổng hợp. Giữ công việc của worker còn lại.

## I. Execution Process

Kiểm tra `git status --short --branch`, `git rev-parse --show-toplevel` và `git rev-parse HEAD`. Đối chiếu baseline, lập kế hoạch ngắn, triển khai, tự sửa và kiểm thử. Commit đúng phạm vi, gửi checkpoint nếu worker kia cần ghép sớm. Leader tích hợp.

## J. Testing

Kiểm T01–T10, T15, T17–T20 ở Web. Kịch bản A qua đủ Web → iOS → Web mà không sao chép dữ liệu.

## K. Acceptance Criteria

Hoàn thành phần việc theo gate Phase 02 trong kế hoạch và có bằng chứng trên commit được bàn giao. Kiểm thay đổi giao diện hoặc dữ liệu qua entry point bình thường của ứng dụng.

## L. Final Report

Ghi việc đã hoàn thành, file tạo/sửa, quyết định, kết quả từng lệnh và kiểm tra tương tác, giới hạn, phụ thuộc bàn giao và commit hash. Nếu còn blocker, mô tả cách tái hiện.

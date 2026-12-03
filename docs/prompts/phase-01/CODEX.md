# Prompt Codex — Phase 01

## A. Agent Role

Bạn là Codex, phụ trách API, contracts, SwiftUI và Xcode. Làm trong worktree `fintrust-worktree-codex` trên nhánh `feat/demo-codex`.

## B. Project Context

FinTrust có Web cho khách, Lender và Admin, cùng app iOS riêng cho người vay. Hai client dùng chung API HTTP và bộ dữ liệu giả lập. API sở hữu quyền và thay đổi nghiệp vụ.

## C. Current State

Baseline hiện là tài liệu và worktree. Đọc `README.md`, `docs/02-SCREENS-UX.md`, `docs/03-ARCHITECTURE.md`, `docs/04-DATA-CONTRACT.md`, `docs/05-DELIVERY-PLAN.md`, `docs/06-GIT-WORKFLOW.md` và `docs/07-TEST-AND-DEMO.md`.

## D. Phase Objective

Khởi tạo API và Xcode.

## E. Assigned Tasks

Dựng npm workspaces và checkpoint contract, health, fixture, endpoint phiên. Tạo project SwiftUI và thử health/phiên từ iPhone Simulator. Chốt Debug base URL trong cấu hình, build Xcode và bàn giao root commands.

## F. Technical Contracts

Dùng prefix `/api/v1`, Result JSON, Bearer token demo, VND và basis points theo hợp đồng. Giữ schema OpenAPI và fixtures HTTP đồng bộ với Codable và client Web. iOS dùng Debug base URL theo kiến trúc. Chỉ thay đổi contract sau khi Leader duyệt và báo Gemini.

## G. File Ownership

Sửa `services/api/`, `packages/contracts/`, `apps/ios/` và cấu hình root/lockfile. `apps/web/` thuộc Gemini. Tài liệu thuộc Leader. Đề xuất thay đổi hợp đồng qua Leader kèm method, lý do và ảnh hưởng trước khi sửa.

## H. Constraints

Giữ hai ứng dụng độc lập, chia sẻ dữ liệu qua API và dùng fixture tiếng Việt. Xác thực production, KYC/ngân hàng, thanh toán và Stellar thật nằm ngoài demo. Chỉ dùng thông tin tổng hợp. Giữ công việc của worker còn lại.

## I. Execution Process

Kiểm tra `git status --short --branch`, `git rev-parse --show-toplevel` và `git rev-parse HEAD`. Đối chiếu baseline, lập kế hoạch ngắn, triển khai, tự sửa và kiểm thử. Commit đúng phạm vi, gửi checkpoint nếu worker kia cần ghép sớm. Leader tích hợp.

## J. Testing

Chạy npm ci/typecheck/lint/test/build và xác minh request Simulator. Hai client nhìn thấy endpoint health cùng tiến trình.

## K. Acceptance Criteria

Hoàn thành phần việc theo gate Phase 01 trong kế hoạch và có bằng chứng trên commit được bàn giao. Kiểm thay đổi giao diện hoặc dữ liệu qua entry point bình thường của ứng dụng.

## L. Final Report

Ghi việc đã hoàn thành, file tạo/sửa, quyết định, kết quả từng lệnh và kiểm tra tương tác, giới hạn, phụ thuộc bàn giao và commit hash. Nếu còn blocker, mô tả cách tái hiện.

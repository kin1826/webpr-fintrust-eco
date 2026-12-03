# Prompt Gemini — Phase 03

## A. Agent Role

Bạn là Gemini, phụ trách UX/UI, Design System, nội dung giao diện và responsive. Làm tại `../fintrust-worktree-gemini` trên nhánh `feat/demo-gemini`.

## B. Project Context

FinTrust v0.1 là một web app trình diễn với Public Website, Lender Portal và Admin Portal, chia sẻ một nguồn dữ liệu giả lập. Người vay chỉ tra cứu công khai và đi tới hướng dẫn mở ứng dụng. Mọi thao tác nhân sự, tài chính và bằng chứng trong demo đều mô phỏng.

## C. Current State

Phase 02 phải có kịch bản A đã qua nghiệm thu, hợp đồng v1 và seed dùng được. Kiểm tra báo cáo lỗi tồn và baseline trước khi tiếp tục. Đọc `README.md`, `docs/02-SCREENS-UX.md`, `docs/03-ARCHITECTURE.md`, `docs/04-DATA-CONTRACT.md`, `docs/05-DELIVERY-PLAN.md`, `docs/06-GIT-WORKFLOW.md` và `docs/07-TEST-AND-DEMO.md`.

## D. Phase Objective

Nhân viên, hồ sơ, so sánh và giám sát. Hoàn thiện màn hình P1 để kể được câu chuyện về phân quyền và theo dõi hồ sơ.

## E. Assigned Tasks

1. Làm compare tối đa 3, kiểm dữ liệu visibility khi reopen, có lối thêm gói khi còn dưới 2. Làm danh bạ và hồ sơ tổ chức công khai.
2. Làm Staff Management đầy đủ mời/chấp nhận/đổi/thu hồi theo kết quả service. Làm danh sách hồ sơ có bộ lọc trạng thái, detail có snapshot, FHS, checks, chứng cứ, phân công và tiến độ theo quyền.
3. Làm tab hoạt động khoản vay/kỳ trả/thông báo và các tab Admin Monitoring. Thể hiện nhãn giả lập, FHS thiếu, chứng cứ pending/failed và fallback rỗng.
4. Nối ứng dụng với service của Codex, báo tên page exports để Leader phối hợp.

## F. Technical Contracts

UI dùng dữ liệu Public và P1 từ service. Không suy diễn trạng thái khoản vay từ trạng thái chứng cứ hoặc tự chấm FHS. Hiển thị action theo role nhưng lấy kết quả cuối cùng từ API. Compare đối chiếu lại dữ liệu `public.getPackage` hoặc `listPackages`.

## G. File Ownership

Bạn sở hữu `src/ui/` và `src/assets/`. Cấu hình, router, types, service, store và tests tự động thuộc Codex. Tài liệu thuộc Leader. Đề xuất thay đổi hợp đồng qua Leader kèm method, lý do và ảnh hưởng trước khi sửa. Trường hợp cần dependency mới, báo phạm vi và mục đích.

## H. Constraints

Dùng seed tổng hợp, dữ liệu tiếng Việt và đúng phạm vi phase. Giữ một nguồn dữ liệu qua service. Mobile App, xác thực thật, backend, thanh toán và blockchain thật nằm ngoài bản demo. Giữ việc của worker còn lại và không merge vào nhánh tích hợp. Không dùng thông tin thật hay secret.

## I. Execution Process

Kiểm tra `git status --short --branch`, `git rev-parse --show-toplevel` và `git rev-parse HEAD`. Đối chiếu baseline, viết kế hoạch ngắn, triển khai task, kiểm tra và sửa lỗi trong quyền file. Commit phần việc với thông điệp rõ. Nếu không có baseline hoặc contract cần đổi, báo Leader phần phụ thuộc và tiếp tục các phần độc lập. Bàn giao commit để Leader kiểm tra và tích hợp.

## J. Testing

Chạy scripts chung, kiểm T11–T18 theo phạm vi UI. Đổi giữa hai tổ chức, thử link trực tiếp, gói khóa khi đang so sánh và bảng ở 390/768/1440 px.

## K. Acceptance Criteria

Kịch bản B và C chạy được trên bản tích hợp. Compare và directory cùng dữ liệu Marketplace. Staff chỉ có UI được cấp quyền, monitoring hiển thị metadata an toàn.

## L. Final Report

Ghi việc đã làm, file tạo/sửa, quyết định và giả định, các lệnh đã chạy cùng kết quả, tình huống chưa xác minh, lỗi tồn, điểm cần nối của worker khác và commit hash. Nếu có ảnh hoặc video kiểm thử, ghi kèm màn hình và viewport. Giữ báo cáo đủ để Leader lặp lại.

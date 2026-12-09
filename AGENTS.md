# Hướng dẫn giao việc cho AI FinTrust

## Kiểm tra vai trò trước khi nhận việc

Quy tắc này áp dụng cho các phiên worker Web, iOS, Backend và Blockchain. Leader dùng các tiền tố bên dưới khi phát lệnh cho worker.

| Tiền tố bắt buộc | Worker nhận việc |
|---|---|
| `WEB` | Antigravity Web · `fintrust-worktree-gemini` hoặc worktree Web riêng ghi trong prompt của Leader |
| `IOS` | Antigravity iOS · `fintrust-worktree-gemini-ios` |
| `CODEX(BACKEND)` | Codex Backend · `fintrust-worktree-codex` |
| `CODEX(BLOCKCHAIN)` | Codex Blockchain · `fintrust-worktree-blockchain` |

1. Prompt giao việc phải bắt đầu bằng đúng một tiền tố ở trên, viết hoa. Sau tiền tố là dấu cách, xuống dòng hoặc hết prompt. Đặt tiền tố ở đầu dòng đầu tiên và tránh đặt trong trích dẫn.
2. Worker kiểm tra tiền tố và phạm vi công việc trước khi chạy lệnh, sửa file hoặc chuyển giao công việc. Worker chỉ thực hiện phần thuộc vai trò của mình. Nếu sai hoặc thiếu tiền tố, hoặc prompt có việc ngoài phạm vi, worker dừng và báo tiền tố cùng phạm vi cần giao lại.
3. `READY` và `ACK` trong sổ điều phối chỉ chuyển giao đầu vào cho các phase đã được giao trong prompt. Worker tiếp tục phase đã giao khi đủ phụ thuộc và đã xác minh đầu vào. Công việc ngoài phạm vi cần prompt mới bắt đầu bằng tiền tố đúng vai trò.
4. Khi làm trong worktree chưa có file này, đọc bản tại `fintrust-pr/AGENTS.md` theo đường dẫn repo chính do Leader cung cấp.

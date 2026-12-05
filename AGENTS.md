# Hướng dẫn giao việc cho AI FinTrust

## Kiểm tra vai trò trước khi nhận việc

Quy tắc này áp dụng cho ba phiên worker Web, iOS và Backend. Leader dùng các tiền tố bên dưới khi phát lệnh cho worker.

| Tiền tố bắt buộc | Worker nhận việc |
|---|---|
| `WEB` | Antigravity Web · `fintrust-worktree-gemini` |
| `IOS` | Antigravity iOS · `fintrust-worktree-gemini-ios` |
| `CODEX(BACKEND)` | Codex Backend · `fintrust-worktree-codex` |

1. Prompt giao việc phải bắt đầu bằng đúng một tiền tố ở trên, viết hoa. Sau tiền tố là dấu cách, xuống dòng hoặc hết prompt. Đặt tiền tố ở đầu dòng đầu tiên và tránh đặt trong trích dẫn.
2. Worker kiểm tra tiền tố và phạm vi công việc trước khi chạy lệnh, sửa file hoặc chuyển giao công việc. Worker chỉ thực hiện phần thuộc vai trò của mình. Nếu sai hoặc thiếu tiền tố, hoặc prompt có việc ngoài phạm vi, worker dừng và báo tiền tố cùng phạm vi cần giao lại.
3. Tin nhắn cập nhật tình trạng và bàn giao kết quả chỉ dùng để phối hợp. Khi cần thực hiện bước mới, Leader hoặc Bằng gửi prompt bắt đầu bằng tiền tố đúng vai trò.
4. Khi làm trong worktree chưa có file này, đọc bản tại `fintrust-pr/AGENTS.md` theo đường dẫn repo chính do Leader cung cấp.

# Ba bản phân công demo

Mở mỗi phiên Antigravity trong đúng worktree. Codex làm riêng ở worktree kỹ thuật. Gửi cho mỗi phiên đúng một bản phân công dưới đây, kèm hash baseline Leader đã xác minh.

| Phiên | Worktree | Bản giao việc |
|---|---|---|
| Gemini Antigravity Web | `fintrust-worktree-gemini` | [GEMINI-WEB.md](GEMINI-WEB.md) |
| Gemini Antigravity iOS | `fintrust-worktree-gemini-ios` | [GEMINI-IOS.md](GEMINI-IOS.md) |
| Codex API và nền kỹ thuật | `fintrust-worktree-codex` | [CODEX.md](CODEX.md) |

## Cách chạy một phiên

1. Kiểm tra thư mục gốc, nhánh, hash và trạng thái Git. So với baseline Leader gửi. Đọc [kế hoạch điều phối](../05-DELIVERY-PLAN.md), [màn hình](../02-SCREENS-UX.md) và [hợp đồng API](../04-DATA-CONTRACT.md).
2. Làm lần lượt theo thứ tự 1–10 trong bản được giao. Trước mỗi mục, kiểm tra cột **Cần trước**. Nếu mục 5 thiếu đầu vào, dừng sau mục 4, báo mục 5 bị chặn, đầu vào còn thiếu và người phụ trách. Giữ nguyên thứ tự ở lần chạy sau. Nếu mục đang làm dở, ghi rõ phần đã xong và điểm dừng.
3. Khi kết thúc **mỗi lần chạy**, dù hoàn tất hay bị chặn, tạo một file `reports/<vai-tro>/<YYYY-MM-DD-HHmm>-<chu-de>.md` theo giờ Việt Nam. Đặt `<vai-tro>` là `codex`, `gemini-web` hoặc `gemini-ios`. Mỗi lần chạy có file mới.
4. Report ghi baseline và commit bàn giao nếu có, mục đã xong, file thay đổi, các kiểm tra đã thực hiện và kết quả, mục đang dừng, điều kiện cần để tiếp tục và người phụ trách. Nếu giao diện đã đạt mốc hoàn thành UI của phiên Gemini, bổ sung mục **Cách test** gồm câu lệnh hoặc thao tác mở app, dữ liệu mẫu, các bước, kết quả mong đợi và môi trường đã thử. Nếu UI chưa hoàn thành, chỉ ghi kiểm tra đã thực hiện và tình trạng. Codex báo cách chạy kỹ thuật khi bàn giao API có thể chạy, để hai phiên Gemini tự kết nối.
5. Commit thay đổi trong phạm vi sở hữu và report. Gửi lại đường dẫn report và hash cho Leader. Leader phối hợp tích hợp sau khi kiểm tra.

# FinTrust — bảng bàn giao giữa ba AI

Trạng thái: **Mẫu điều phối, chờ Bằng duyệt phase mới**. Baseline tham chiếu `develop` tại `c76c815`. Xem [kế hoạch demo hoàn chỉnh](docs/08-FULL-LOAN-DEMO-PLAN.md).

## Vị trí đề xuất khi bắt đầu

```text
fintrust-champ-economy/
  fintrust-pr/
  fintrust-worktree-codex/
  fintrust-worktree-gemini/
  fintrust-worktree-gemini-ios/
  fintrust-coordination/
    mes.md
    events/
    reports/
```

Khi chạy thật, `fintrust-coordination/mes.md` là bảng đọc nhanh. Agent gửi một tệp JSON mới trong `events/` cho mỗi sự kiện, ghi vào tệp tạm trước rồi đổi tên. Watcher là tiến trình duy nhất cập nhật bảng tổng hợp. File lưu phase, checkpoint và kết quả test. Bí mật, tài liệu định danh, dữ liệu ngân hàng và nội dung hồ sơ cá nhân nằm ngoài log.

## Quy tắc bàn giao

| Trạng thái | Ai ghi | Ý nghĩa |
|---|---|---|
| `BLOCKED` | Worker đang chờ | Ghi phase, danh sách dependency và phần độc lập có thể tiếp tục |
| `READY` | Worker cung cấp | Ghi contract version, vị trí commit hoặc patch dự kiến, lệnh test, kết quả và URL local nếu cần |
| `ACK` | Worker nhận | Xác nhận đã đọc checkpoint, chạy kiểm tra tối thiểu và biết phase cần tiếp tục |
| `DONE` | Worker nhận hoặc hoàn thành phần mình | Ghi đầu ra và đường dẫn report |
| `NEEDS_REVIEW` | Worker hoặc watcher | Ghi mismatch, hết thời gian chờ, thiếu ACK hoặc lỗi mở phiên |

Ví dụ Web phase 10 phát `BLOCKED` chờ `BE-07` và `BE-09`. Web tiếp tục phần dựng giao diện độc lập trong cùng phiên. Khi các dependency đều `READY` cùng version đã duyệt, watcher gửi một thông báo tới phiên Web. Worker đọc checkpoint, kiểm contract và phản hồi `ACK` rồi nối endpoint. Supervisor của worker vẫn chạy. Khi model đang ngủ, supervisor gọi lại đúng phiên bằng adapter CLI đã xác minh. Nếu adapter mất kết nối, supervisor ghi cảnh báo và giữ phase chờ. Event `READY` chưa phải bằng chứng mã nguồn đã chuyển sang worktree nhận. Agent lấy checkpoint cụ thể theo phương thức bàn giao đã duyệt.

Ví dụ event minh họa:

```json
{
  "eventId": "demo-web-p10-wait-v1",
  "runId": "loan-demo-local-01",
  "from": "web",
  "to": "backend",
  "phase": "WEB-10",
  "state": "BLOCKED",
  "requires": ["BE-07", "BE-09"],
  "contractVersion": "loan-demo-v1",
  "reportPath": "reports/web-phase-10.md"
}
```

Watcher chỉ xử lý trạng thái, phase và người nhận hợp lệ. Watcher dựng thông báo từ mẫu cố định, khử trùng theo ID và chỉ mở công việc khi mọi phụ thuộc sẵn sàng. Lệnh shell và prompt tùy ý trong event được bỏ qua. Tệp `READY` chỉ là tin bàn giao, còn Leader duyệt tích hợp và migration. Nếu agent còn phần độc lập, agent tiếp tục sau khi ghi `BLOCKED`. Nếu toàn bộ phần còn lại chờ dependency, worker chuyển sang WAITING và supervisor vẫn chạy theo dõi file.

## Bảng khởi tạo

| Việc | Chủ trì | Trạng thái |
|---|---|---|
| Duyệt vai trò Admin FinTrust và quyền từ chối giải ngân của ngân hàng | Bằng / Leader | Đã chốt nghiệp vụ |
| Chốt baseline và quyền thư mục điều phối chung | Leader | Chờ duyệt |
| Thử watcher bằng event giả và xác nhận ACK | Leader | Chưa chạy |
| Xác minh Supabase dev, schema baseline và quyền tạo migration | Codex Backend | Chưa giao |

## Chạy trọn đợt và chờ không gọi model

- Leader cấp một `runId`, duyệt danh sách phase và quyền truy cập. Mỗi worker nhận [prompt khởi chạy](docs/prompts/FULL-DEMO-RUN.md) một lần. Tiến trình điều phối theo dõi đến khi ba worker hoàn tất phạm vi và Leader nghiệm thu toàn luồng.
- Worker làm tuần tự các mục của vai trò trong bảng phase. Khi chờ, ghi `BLOCKED`, mã phase, dependency, version, việc đã xong và việc tiếp theo. Tiếp tục các mục độc lập có đầu vào. Khi không còn mục nào sẵn sàng, lưu checkpoint và chuyển sang WAITING. Supervisor của worker vẫn chạy và theo dõi file. Không dùng agent để xem file liên tục, gửi tin định kỳ hoặc gọi model chỉ để kiểm tra trạng thái.
- Watcher ghi hàng chờ và trạng thái xử lý theo bộ `runId + worker + phase + version`. Chỉ đánh thức khi mọi dependency đúng version đã READY và worker chưa có lượt đang xử lý. Worker ghi `ACK` khi bắt đầu. Lỗi adapter, thiếu ACK hoặc quá thời gian chờ được ghi `NEEDS_REVIEW`; watcher giữ trạng thái và tiếp tục xét khi đầu vào thay đổi. Điểm chờ thuần túy không phát sinh token model. Lượt chạy lại có tính token như bình thường.
- `READY` phải có tham chiếu đọc được từ worktree nhận, contract, test phù hợp và cách thử. Mỗi worker chỉ ghi `DONE` và tắt supervisor khi mọi phase được giao đã hoàn tất qua gate. Cảnh báo chờ không tắt supervisor. Leader ghi kết thúc toàn đợt sau Phase 15 và bằng chứng tích hợp. Một phase hoàn thành không kết thúc run.

## Trạng thái run `fintrust-full-demo-01` — ACTIVE

Bằng đã yêu cầu Leader duy trì đồng bộ worktree, review và tích hợp theo dependency đến khi cả ba worker hoàn tất. Baseline tích hợp: `develop` `c76c815`. Dữ liệu và kiểm thử chỉ dùng demo local; không thao tác Supabase hosted. Giữ nguyên mọi diff hiện có.

| Worker | Trạng thái đã xác minh | Việc kế tiếp |
|---|---|---|
| Codex Backend | Chưa có ACK cho run; diff API P1 cũ còn nguyên ở `fintrust-worktree-codex` | Xác nhận run, giữ checkpoint diff, bắt đầu BE-01 và thử watcher/adapter trước khi tự resume |
| Antigravity Web | `WAITING`; baseline cũ và diff địa phương chưa được tích hợp | Làm phần fixture độc lập; đồng bộ chỉ sau checkpoint an toàn do Leader tạo |
| Antigravity iOS | `WAITING`; UI/fixture P01–13 xong, `BLOCKED` chờ BE-01/04/05/06/07/08/09/10/11/12 | Giữ supervisor chờ READY; sau đó ACK, nối API, chạy P14–15 |

Watcher chưa được cài/chạy và cơ chế tự đánh thức phiên Antigravity chưa xác minh. Event file là checkpoint bàn giao; chưa xem là bằng chứng worker đã resume. Leader xác nhận mọi READY và tích hợp theo thứ tự API/contracts → Web → iOS.

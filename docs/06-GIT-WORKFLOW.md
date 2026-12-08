# Git và worktree

Các worktree ngang hàng dưới `fintrust-champ-economy` dùng chung một Git repository. Mỗi worker chỉ mở worktree của mình.

| Thư mục | Nhánh | Người sử dụng |
|---|---|---|
| `fintrust-pr` | `develop` | Leader, tích hợp và trình diễn |
| `fintrust-worktree-codex` | `feat/demo-codex` | Codex |
| `fintrust-worktree-blockchain` | `feat/v03-stellar-contract` | Codex Blockchain từ v0.3 |
| `fintrust-worktree-gemini` | `feat/demo-gemini` | Gemini Antigravity Web |
| `fintrust-worktree-gemini-ios` | `feat/demo-gemini-ios` | Gemini Antigravity iOS |

`main` giữ commit tài liệu ban đầu, cập nhật mốc demo đã được duyệt khi người quản lý yêu cầu. `develop` chỉ nhận checkpoint có chủ đích hoặc phase đã qua review. Giữ tên worktree và nhánh cố định qua các phase để mở đúng workspace. Dùng commit phase làm mốc, và đưa hai nhánh lên cùng mốc tích hợp trước nhiệm vụ mới.

## Khởi tạo từ thư mục trống

Chỉ chạy đoạn này khi tạo lại từ thư mục chưa có repo. Chạy tại `fintrust-pr`, sau khi các file Markdown đã sẵn sàng. Việc tạo Git worktree cần quyền ghi metadata Git và ba thư mục worktree cùng cấp.

```sh
git init -b main
git add README.md docs
git commit -m "docs: plan FinTrust web prototype"
git switch -c develop
git worktree add -b feat/demo-codex ../fintrust-worktree-codex develop
git worktree add -b feat/demo-gemini ../fintrust-worktree-gemini develop
git worktree add -b feat/demo-gemini-ios ../fintrust-worktree-gemini-ios develop
git worktree list
```

## Từ baseline đến tích hợp

1. Trước mỗi phase, Leader kiểm tra `git worktree list`, `git status --short --branch` và `git rev-parse HEAD` tại bốn thư mục. Giao kèm hash baseline và prompt. Worker báo ngay nếu đang có thay đổi ngoài nhiệm vụ.
2. Các mục đầu có một checkpoint API và cấu hình từ Codex. Leader review diff, build cơ bản và nhập commit này trước khi Gemini nối UI. Hai Gemini có thể chuẩn bị Web và project iOS song song khi Codex dựng API và hợp đồng. Worker tách commit có thể review hoặc nhập độc lập, để các commit kỹ thuật phụ thuộc UI ở sau bootstrap.
3. Worker chỉ commit phần được giao. Không force-push, hard reset, ghi đè file đang làm, đưa secret vào Git, hoặc tự merge vào `develop`. Khi cần thay đổi DTO hay quyền sở hữu file, báo method, lý do, ảnh hưởng và commit cho Leader.
4. Leader kiểm `git diff --stat develop...feat/demo-codex` và tương tự cho hai nhánh Gemini. Khi cần xét phần phối hợp trước khi cập nhật `develop`, tạo nhánh review trên máy tích hợp, hợp nhất đúng các commit đã bàn giao, chạy gate rồi đưa `develop` lên commit đã kiểm. Job nhập kỹ thuật trước và UI sau khi có phụ thuộc. Nếu lỗi, giữ `develop` ở baseline đã qua gate gần nhất, trả đúng file cho người phụ trách.
5. Ba worker đồng bộ khi mốc đã nhập các nhánh liên quan. Tại từng worktree sạch chạy `git merge --ff-only develop`. Nếu đang có commit riêng đã review hoặc được nhập bằng cherry-pick, fast-forward có thể thất bại. Leader kiểm nội dung commit và chọn nhập `develop` thông thường vào nhánh có việc đang tiếp tục hoặc tạo nhánh kế tiếp tại baseline sạch, giữ nguyên nhánh cũ. Không reset để ép đồng bộ.
6. Sau nghiệm thu tích hợp, ghi commit hash demo, cách chạy đã test và giới hạn đã biết. Mỗi buổi trình diễn chạy tại `fintrust-pr`, với một API, một trình duyệt/tab, một iPhone Simulator và bộ seed được reset.

Nếu worker đang làm trong đúng worktree nhưng sandbox của phiên tương lai chỉ cho ghi `fintrust-pr`, mở phiên mới với worktree tương ứng làm workspace để quyền ghi bám đúng vị trí. Worktree chia sẻ refs và object Git, nhưng từng thư mục có mã nguồn, index và dependencies cục bộ riêng. [Quy trình phối hợp Backend và Blockchain v0.3](leader/v03-backend-blockchain.md)

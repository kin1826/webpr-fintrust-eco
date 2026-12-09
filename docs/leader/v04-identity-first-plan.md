# FinTrust · Đợt 1 · Xác minh căn cước trên iOS

**Đầu ra của đợt này** là tài khoản người vay mới lưu được hồ sơ cá nhân, chụp đủ hai mặt thẻ mẫu, kiểm tra thông tin và thấy trạng thái xác minh mô phỏng khi đăng nhập lại. Dữ liệu tài chính tổng hợp được seed riêng để chuẩn bị cho đợt sau. Dùng hai worktree hiện có của Backend và iOS. Leader điều phối và chuẩn bị một bản tích hợp để Bằng thử.

## Thứ tự và điểm dừng

| Mốc nội bộ | Backend | iOS |
| --- | --- | --- |
| **1 · Hồ sơ cá nhân** | Thêm `GET/PUT /api/v2/borrower/profile`. Lưu `fullName`, `dateOfBirth`, `phone`, `occupationSummary` theo người đăng nhập. Ngày API dùng `YYYY-MM-DD`. Chuẩn hóa số điện thoại Việt Nam, trả `profileVersion` và công bố ví dụ lỗi. | Sửa form hiện có, thêm ngày sinh, lưu đủ trường qua API v2. Mở lại màn hoặc đăng nhập lại phải nhận đúng dữ liệu từ máy chủ. |
| **2 · Xác minh căn cước** | Công bố API phiên xác minh mẫu với các bước tạo phiên, nhận xác nhận đã chụp từng mặt, trả bản xem trước và hoàn tất. Ràng buộc phiên với người vay, phiên bản hồ sơ và thời hạn. Trả kết quả cho màn Tài khoản. | Làm luồng hướng dẫn → chụp mặt trước → chụp mặt sau → xem và xác nhận → hoàn tất. Cho phép xem lại, chụp lại hoặc hủy từng bước. Dùng camera với thẻ in mẫu trên iPhone và hai ảnh mẫu với Simulator. |
| **3 · Seed và tích hợp** | Seed 10 kịch bản tổng hợp bằng mã ổn định `VN01`–`VN10`. Mỗi kịch bản ghi phiên bản, nguồn và các trường thu nhập, chi tiêu thiết yếu, số dư, nghĩa vụ nợ, dư nợ và lịch sử trả nợ mẫu. Số liệu tín dụng tổng hợp và điểm CIC mẫu nếu có ghi rõ nguồn mô phỏng. Có ca thiếu dữ liệu, thu nhập biến động và trả trễ. | Nối API hoàn tất, kiểm trạng thái sau đăng xuất và xử lý từ chối camera, mất mạng, thử lại, hồ sơ thay đổi. Không cần màn chọn kịch bản tài chính trong đợt này. |

Backend gửi `READY IDENTITY-API` trong `mes.md` kèm commit, hợp đồng request/response, mã lỗi và ví dụ. iOS có thể làm camera và bố cục trong lúc chờ, sau đó kiểm đúng hợp đồng, ghi `ACK` rồi tích hợp. Nếu còn thiếu đầu vào, hoàn thành phần độc lập và kiểm file điều phối mỗi 60 giây khi phiên còn hoạt động. **Chỉ dừng để Bằng test sau mốc 3.**

## Quy tắc cho bản demo

- Bản xem trước dùng **họ tên và ngày sinh của hồ sơ vừa lưu**, kèm một số căn cước mẫu dạng chuỗi **12 chữ số bắt đầu bằng `04`**. Số do Backend cấp và giữ ổn định trong môi trường demo. Màn hiển thị ghi rõ **Xác minh mô phỏng**.
- Cả hai mặt bắt buộc. Backend chỉ cho hoàn tất phiên đã ghi nhận hai bước và thuộc đúng người vay. Hai bước xác nhận từ iOS phục vụ trình diễn thao tác chụp. Ảnh giữ tạm trên thiết bị, bỏ khi hoàn tất hoặc hủy. Dùng ảnh/thẻ minh họa có chữ `MẪU`.
- Lưu kết quả khi người dùng xác nhận, xử lý gửi lại an toàn và yêu cầu phiên mới nếu họ tên hoặc ngày sinh thay đổi trong lúc xác minh. Với người dùng đã xác minh, thay họ tên/ngày sinh đưa hồ sơ về trạng thái cần xác minh lại. Đổi số điện thoại hoặc nghề nghiệp vẫn lưu như thông tin liên hệ.
- Seed chạy lại được và lưu riêng trong môi trường demo. 10 dòng là các kịch bản dữ liệu có thể dùng lại. Ca đăng ký mới vẫn đi qua các bước xác minh, còn việc gắn kịch bản tài chính với tài khoản sau khi người dùng đồng ý liên kết ngân hàng được làm ở đợt sau.

## Một lần kiểm thử của Bằng

1. Đăng ký người vay mới trên iOS. Sửa và lưu họ tên, ngày sinh, điện thoại, nghề nghiệp. Đăng nhập lại và thấy đủ trường đã lưu.
2. Chụp mặt trước thẻ mẫu, kiểm chưa thể hoàn tất. Chụp mặt sau, thử chụp lại một mặt, rồi mở màn kiểm tra.
3. Đối chiếu đúng tên/ngày sinh và số mẫu 12 chữ số đầu `04`. Xác nhận, thoát app hoặc đăng xuất, rồi mở lại và thấy trạng thái **Đã xác minh mô phỏng**.
4. Backend bàn giao bằng chứng 10 kịch bản có mã, phiên bản và dữ liệu tổng hợp. Leader kiểm đường đi chính và một ca hủy hoặc lỗi trước khi đưa Bằng thử.

## Phần để đợt sau

Đợt tiếp theo sẽ nối luồng liên kết ngân hàng và consent. Thiết kế điểm tách thành ba phần. **Smart Contract** chạy phép tính từ đầu vào đã chuẩn hóa, chẳng hạn chỉ số tín dụng và thu nhập, theo công thức có phiên bản. **Backend** nhận dữ liệu được phép, chuẩn hóa và điều phối việc tính điểm. **Web đối tác** có mục hướng dẫn khi đăng ký, giải thích cách tính, dữ liệu cần cung cấp và cách ngân hàng dùng kết quả trong chính sách của mình. Thiết kế đợt sau phải xác định dữ liệu nào được dùng cho từng lớp trước khi đưa bất kỳ đầu vào nào lên mạng công khai.

Các mốc **Tốt, Khá, Trung bình…** phục vụ hiển thị điểm. Điều kiện nộp và duyệt thuộc chính sách đối tác cần chốt riêng. Trong đợt 1, màn iOS dừng tại kết quả xác minh và chưa dùng seed để tính điểm hoặc quyết định nộp vay.

## Prompt để Bằng gửi

### Backend

```text
CODEX(BACKEND)
Làm đợt xác minh căn cước FinTrust theo docs/leader/v04-identity-first-plan.md, trên worktree Backend. Đầu tiên công bố hợp đồng API v2 cho hồ sơ cá nhân và phiên xác minh mẫu, kèm mã lỗi và ví dụ, rồi ghi READY IDENTITY-API vào mes.md để iOS tích hợp. Lưu fullName, dateOfBirth, phone, occupationSummary. Phiên xác minh ràng buộc người vay và profileVersion, trả bản xem trước đúng tên/ngày sinh và số mẫu 12 chữ số đầu 04. Hoàn tất khi đã ghi nhận hai mặt và người dùng xác nhận. Seed riêng 10 kịch bản tài chính tổng hợp VN01–VN10. Giới hạn chỉnh sửa ở services/api/, supabase/ và packages/contracts/v0.2/. Phần tính điểm, liên kết ngân hàng mới, Smart Contract và chính sách đối tác thuộc đợt sau. Làm liền tới lúc có API, seed và bằng chứng cho mốc test chung. Bàn giao commit, cách chạy, hợp đồng API, cách tái hiện đăng ký mới và dữ liệu mẫu.
```

### iOS

```text
IOS
Làm đợt xác minh căn cước FinTrust theo docs/leader/v04-identity-first-plan.md, trong apps/ios/. Khởi động bằng form hồ sơ và luồng camera. Khi Backend báo READY IDENTITY-API, đọc hợp đồng, ghi ACK và nối API v2. Lưu và đọc lại họ tên, ngày sinh, số điện thoại, nghề nghiệp. Từ Tài khoản, thêm hướng dẫn, chụp mặt trước, chụp mặt sau, xem và chụp lại, kiểm tra dữ liệu mẫu do Backend trả rồi xác nhận. Làm bản Simulator với hai ảnh minh họa và bản iPhone dùng camera với thẻ in mẫu. Xử lý hủy, lỗi quyền camera, mất mạng và thử lại. Mốc bàn giao là tài khoản đăng ký mới có thể hoàn tất xác minh và vẫn hiện trạng thái sau đăng nhập lại. Bàn giao commit, thiết bị hoặc Simulator đã dùng và các bước trình diễn.
```

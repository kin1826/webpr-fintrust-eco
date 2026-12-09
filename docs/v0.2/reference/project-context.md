FinTrust — Tổng hợp ngữ cảnh dự án v0.2
Bản tổng hợp này cập nhật những nội dung đã trao đổi sau bản MVP v0.1 ngày 02/12/2026, làm cơ sở thống nhất ngữ cảnh cho AI Leader và các Agent phát triển Web, App, Backend và Blockchain.
1. Tổng quan dự án
Thuộc tính	Nội dung
Tên dự án	FinTrust
Định hướng	Smart Contract-Powered Lending Marketplace
Lĩnh vực	FinTech, AI, Blockchain
Cuộc thi	Ideathon – Ứng dụng Blockchain trong Tài chính trên Stellar
Track	Track 5 – Ứng dụng FinTech chạy bằng Smart Contract
Đội ngũ	4 FinTech + 2 IT
Sản phẩm	Website + Mobile App + Backend + Blockchain
Database đề xuất	PostgreSQL – fintrust_db
Blockchain	Stellar / Soroban
Môi trường thử nghiệm	Stellar Testnet

FinTrust là nền tảng trung gian kết nối người có nhu cầu vay vốn với ngân hàng và công ty tài chính, hỗ trợ đánh giá sức khỏe tài chính, lựa chọn gói vay và tự động hóa quy trình cho vay bằng Smart Contract.

FinTrust không phải ngân hàng, không trực tiếp cung cấp vốn và không giữ tiền của người dùng.
2. Mục tiêu của sản phẩm
Đối với người vay
- Đánh giá sức khỏe tài chính cá nhân thông qua FHS.
- Tìm kiếm và so sánh các gói vay.
- Biết được khả năng đáp ứng điều kiện trước khi vay.
- Đăng ký vay trực tuyến.
- Rút ngắn thời gian xử lý hồ sơ.
- Theo dõi giải ngân, dư nợ và lịch trả nợ.
- Kiểm chứng tính toàn vẹn của kết quả nghiệp vụ thông qua Blockchain.
Đối với ngân hàng
- Tiếp cận thêm khách hàng tiềm năng.
- Tiếp nhận hồ sơ đã được đánh giá tài chính.
- Chủ động thiết lập điều kiện cho vay.
- Tự động hóa quy trình sàng lọc và xét duyệt.
- Kiểm soát hạn mức phân bổ cho từng gói vay.
- Theo dõi và kiểm chứng quá trình thực thi chính sách.
- Không cần chuyển nguồn vốn sang FinTrust quản lý.
Đối với FinTrust
- Vận hành nền tảng kết nối tín dụng.
- Tổng hợp và phân tích dữ liệu tài chính.
- Cung cấp hạ tầng tự động hóa nghiệp vụ.
- Điều phối các dịch vụ tích hợp.
- Bảo đảm tính toàn vẹn, minh bạch và khả năng kiểm chứng của các nghiệp vụ được ghi nhận trên Blockchain.
3. Kiến trúc tổng thể mới
Public Web
Tra cứu công khai

Mobile App
Người vay

Web Portal
Lender & Admin


FinTrust Backend API
Authentication · RBAC · Business Logic

Data Aggregation
Tổng hợp dữ liệu

AI & FHS Engine
Đánh giá tài chính

Loan Management
Nghiệp vụ cho vay

Integration Service
Kết nối ngân hàng


PostgreSQL
Off-chain Storage
55 bảng dữ liệu


Stellar / Soroban
On-chain Execution
Smart Contracts




External Integration ProvidersBank API


CIC / PCB


eKYC


Payment API




4. Phân chia Website và Mobile App
Đây là phần cần thống nhất lại để tránh xây dựng trùng chức năng giữa hai nền tảng.
4.1. Public Website
Website công khai tập trung vào giới thiệu sản phẩm, tra cứu và thu hút người dùng.
Chức năng	Mô tả
Landing Page	Giới thiệu FinTrust
Loan Marketplace	Danh sách gói vay
Loan Package Detail	Điều kiện, lãi suất, hạn mức
Lender Directory	Danh sách tổ chức cho vay
Lender Profile	Thông tin tổ chức
Blockchain Technology	Giải thích cách ứng dụng Stellar
Verification	Kiểm chứng bằng chứng được phép chia sẻ
Download App	Điều hướng tải ứng dụng
Business Registration	Đăng ký tổ chức tham gia
Business Login	Đăng nhập Lender Portal

Người vay không đăng ký tài khoản, liên kết ngân hàng hay đăng ký vay trực tiếp trên Public Website. Các nghiệp vụ cá nhân được thực hiện trên Mobile App.
4.2. Lender Portal — Website
Website dành cho tổ chức cho vay cần có các module:
Module	Chức năng
Dashboard	Tổng quan hoạt động cho vay
Organization	Quản lý thông tin tổ chức
Staff Management	Quản lý nhân viên, quyền hạn
Loan Packages	Tạo, chỉnh sửa và công bố gói vay
Loan Policies	Thiết lập điều kiện xét duyệt
Capital Management	Quản lý ngân sách và hạn mức
Applications	Theo dõi hồ sơ vay
Assessments	Xem kết quả đánh giá được phép chia sẻ
Disbursement	Theo dõi và yêu cầu giải ngân
Active Loans	Quản lý khoản vay
Repayments	Theo dõi nghĩa vụ thanh toán
Smart Contracts	Kiểm chứng trạng thái nghiệp vụ
Blockchain Activity	Lịch sử giao dịch Stellar
Integrations	Trạng thái kết nối API ngân hàng
Settings	Cấu hình tổ chức

Những chức năng mới cần bổ sung vào Website hiện tại

Capital Management
Quản lý ngân sách cam kết, đã giữ, đã giải ngân và còn khả dụng.


Loan Policy Versioning
Quản lý phiên bản điều kiện và lãi suất của gói vay.


Automated Lending
Theo dõi quá trình tự động xét duyệt theo chính sách ngân hàng.


Disbursement Management
Gửi yêu cầu giải ngân và theo dõi xác nhận phía ngân hàng.


Smart Contract Monitoring
Theo dõi kết quả thực thi Contract.


Blockchain Verification
Kiểm chứng bằng chứng, Transaction Hash và trạng thái On-chain.


API Integration
Quản lý trạng thái và phạm vi kết nối hệ thống ngân hàng.


4.3. Borrower Mobile App
App dành cho người vay là nơi thực hiện toàn bộ nghiệp vụ tài chính cá nhân.
Module	Chức năng
Authentication	Đăng ký, đăng nhập
eKYC	Xác thực danh tính
Bank Connection	Liên kết nhiều ngân hàng
Data Consent	Quản lý quyền chia sẻ dữ liệu
Financial Dashboard	Tổng quan sức khỏe tài chính
FHS Analysis	Điểm FHS và các chỉ số thành phần
Marketplace	Tra cứu gói vay
Loan Application	Đăng ký vay
Application Tracking	Theo dõi xét duyệt
Loan Agreement	Xác nhận điều khoản
Disbursement Tracking	Theo dõi giải ngân
My Loans	Quản lý khoản vay
Repayment	Thanh toán khoản vay
Blockchain Verification	Kiểm chứng nghiệp vụ
Notification	Thông báo
Profile & Settings	Quản lý tài khoản

App không cần xây dựng ví điện tử, chức năng nạp tiền, rút tiền hoặc giao dịch Crypto.
4.4. Admin Portal — Website
Admin Portal phục vụ đội vận hành FinTrust.
Module	Chức năng
Overview	Tổng quan hệ thống
Users	Quản lý tài khoản
Organizations	Quản lý tổ chức
Verification	Xác minh tổ chức cho vay
Loan Packages	Giám sát gói vay
Integration Monitoring	Giám sát API
Blockchain Monitoring	Giám sát Smart Contract
Failed Transactions	Theo dõi lỗi giao dịch
Audit Logs	Nhật ký hoạt động
System Settings	Cấu hình nền tảng

Admin không được tự ý sửa điểm FHS, thay đổi kết quả xét duyệt hoặc sử dụng nguồn vốn ngân hàng.
5. Đối tượng và phân quyền
Giữ nguyên sáu vai trò đã thiết kế trong MVP.
Role	Phạm vi hoạt động
GUEST	Tra cứu công khai
BORROWER	Sử dụng App và quản lý dữ liệu cá nhân
LENDER_OWNER	Quản lý toàn bộ tổ chức
LENDER_MANAGER	Quản lý gói vay và nghiệp vụ
LENDER_STAFF	Theo dõi hồ sơ được phân công
PLATFORM_ADMIN	Vận hành nền tảng

Ngân hàng hoặc công ty tài chính là một Organization. Mỗi nhân viên sử dụng tài khoản riêng và được cấp quyền trong tổ chức.

VNeID, CIC, PCB, VietQR và ngân hàng cung cấp dữ liệu là Integration Providers, không cần xây dựng giao diện đăng nhập riêng cho các đối tác này trong MVP.
6. Nguồn dữ liệu
FinTrust cần xác định trước các nguồn dữ liệu dự kiến tích hợp trong tương lai, sau đó xây dựng Mock API tương ứng cho bản demo.
Loại dữ liệu	Nguồn tương lai	Hiện tại
Danh tính cá nhân	VNeID / eKYC Provider	Mock
Tài khoản ngân hàng	Bank Open API	Mock
Số dư	Bank Open API	Synthetic Data
Lịch sử giao dịch	Bank Open API	Synthetic Data
Thu nhập	Phân tích giao dịch	Synthetic Data
Chi tiêu	Phân tích giao dịch	Synthetic Data
Tiền tiết kiệm	Bank Open API	Synthetic Data
Dư nợ	CIC / PCB / Lender	Mock
Lịch sử tín dụng	CIC / PCB	Mock
Lịch sử nợ xấu	CIC / PCB	Mock
Giải ngân	Bank Disbursement API	Mock
Thanh toán	Bank Payment API	Mock

Các nguồn thật chỉ được tích hợp khi đáp ứng điều kiện pháp lý, có thỏa thuận hợp tác và được cấp quyền truy cập.

Kiến trúc Backend phải tách riêng Data Provider Interface và Implementation để có thể chuyển đổi giữa Mock, Sandbox và Live.
7. Financial Health Score — FHS
Điểm sức khỏe tài chính sử dụng thang điểm 0–100.
\[
FHS = 0.30D+0.25A+0.25R+0.20I
\]

30%

25%

25%

20%



D — Debt-to-Income
Tỷ lệ nghĩa vụ nợ trên thu nhập
30%


A — Savings Rate
Tỷ lệ tiết kiệm
25%


R — Emergency Fund
Số tháng dự phòng tài chính
25%


I — Income Stability
Mức độ ổn định thu nhập
20%


AI hỗ trợ phân loại giao dịch, phân tích thu nhập, chi tiêu và giải thích tình trạng tài chính.

FHS Engine thực hiện tính toán dựa trên công thức và bảng quy đổi được nhóm Kinh tế cung cấp.

Không sử dụng AI để tùy ý quyết định điểm số mà không có quy tắc nghiệp vụ rõ ràng.

Bảng quy đổi điểm thành phần vẫn cần hoàn thiện và xác nhận.
8. Mô hình xét duyệt khoản vay mới
FinTrust định hướng sử dụng mô hình Bank-defined Automated Lending.

Ngân hàng thiết lập chính sách cho vay. FinTrust tự động hóa việc thực thi chính sách đó thông qua Backend và Smart Contract.
Ngân hàng tạo gói vay
Điều kiện, lãi suất, hạn mức, ngân sách

Người dùng đăng ký vay trên App
Số tiền, kỳ hạn, mục đích vay

Data Engine
Thu thập dữ liệu ngân hàng và tín dụng

AI & FHS Engine
Phân tích và tính điểm tài chính

Backend Assessment
Kiểm tra điều kiện tài chính riêng tư

Oracle / Financial Attestation
Phát hành bằng chứng đánh giá

Soroban Smart Contract
Kiểm tra bằng chứng, chính sách và hạn mức

Capital Reservation
Tự động giữ hạn mức nếu đủ điều kiện

Bank Confirmation
Ngân hàng xác nhận theo quy trình được cấp quyền

Loan Agreement
Người vay xác nhận điều khoản

Disbursement API
Gửi yêu cầu giải ngân

Loan Management
Theo dõi khoản vay và thanh toán

Ngân hàng không nhất thiết phải duyệt thủ công từng hồ sơ. Tuy nhiên, ngân hàng vẫn là bên chịu trách nhiệm về quyết định cấp tín dụng và phải chấp thuận cơ chế tự động hóa.
9. Quản lý nguồn vốn và giải ngân
Ngân hàng đăng ký một hạn mức ngân sách dành cho gói vay trên FinTrust.

Ví dụ:
Loan Package Capital — Ngân hàng A10.000.000.000 đ





Đã giải ngân

2,5 tỷ


Đang giữ hạn mức

1,5 tỷ


Còn khả dụng

6 tỷ

Dữ liệu minh họa. Ngân sách trên Blockchain không phải tiền thật đang nằm trong FinTrust.
Luồng tiền
LUỒNG ĐIỀU PHỐIFinTrust
Backend
API
Bank System
Giải ngân


LUỒNG TIỀNNgân hàng


Người vay


Giải ngân và trả nợ trực tiếp với ngân hàng. FinTrust không giữ tiền.
Người vay có thể nhận tiền trực tiếp vào tài khoản ngân hàng đã liên kết, nếu tài khoản đó được xác minh và phù hợp với phương thức giải ngân của khoản vay.

Chỉ cập nhật trạng thái DISBURSED khi nhận được xác nhận giải ngân thành công từ ngân hàng hoặc Mock Banking System trong bản demo.
10. Định hướng Blockchain mới — Track 5
Blockchain không còn chỉ đóng vai trò lưu trữ kết quả xét duyệt.

Soroban Smart Contract cần tham gia thực thi các quy tắc tài chính cụ thể.
Smart Contract Module	Nhiệm vụ
Financial Attestation	Quản lý bằng chứng đánh giá tài chính
Loan Policy	Quản lý phiên bản chính sách cho vay
Loan Approval	Kiểm tra điều kiện thực thi khoản vay
Capital Allocation	Kiểm soát ngân sách và giữ hạn mức
Loan Lifecycle	Kiểm soát trạng thái khoản vay
Repayment & Settlement	Ghi nhận thanh toán và xác nhận tất toán

Có thể triển khai dưới dạng một hoặc nhiều Smart Contract tùy kiến trúc kỹ thuật.
Các giá trị Blockchain cần chứng minh
- Điều kiện gói vay không bị thay đổi âm thầm.
- Bằng chứng đánh giá đến từ nguồn được cấp quyền.
- Không xét duyệt hoặc giữ hạn mức trùng lặp.
- Không cấp hạn mức vượt ngân sách.
- Không xác nhận giải ngân hai lần.
- Không chuyển trạng thái khoản vay trái quy trình.
- Các bên có thể kiểm chứng lịch sử thực thi nghiệp vụ.
Đây là trọng tâm kỹ thuật của cuộc thi, thay vì chỉ đưa thật nhiều dữ liệu lên Stellar.
11. Phân chia On-chain và Off-chain
OFF-CHAIN
PostgreSQL / Backend
- Thông tin cá nhân.
- CCCD, hộ chiếu.
- Tài khoản đăng nhập.
- Thông tin ngân hàng.
- Số dư và giao dịch.
- Báo cáo CIC.
- Thu nhập và chi tiêu.
- Điểm FHS.
- DTI, SR, EF, CV.
- Kết quả AI.
- Hồ sơ vay chi tiết.
- Hợp đồng vay.
- Thông tin giải ngân.
- Lịch trả nợ.
- Phân quyền nhân viên.


ON-CHAIN
Stellar / Soroban
- Smart Contract.
- Quyền thực thi Contract.
- Hash hồ sơ.
- Financial Attestation.
- Phiên bản chính sách.
- Hash điều kiện vay.
- Quy tắc tài chính công khai.
- Ngân sách cam kết.
- Giữ hạn mức.
- Trạng thái nghiệp vụ.
- Bằng chứng giải ngân.
- Bằng chứng thanh toán.
- Xác nhận tất toán.
- Contract Events.
- Transaction Hash.



Các dữ liệu nghiệp vụ On-chain có khả năng tiết lộ tình trạng tài chính chỉ sử dụng với dữ liệu giả lập trong Testnet; phải đánh giá lại quyền riêng tư khi triển khai thật.

Không công khai FHS, danh tính hay lịch sử tài chính cá nhân trên Blockchain.
12. Database mới
55
Bảng dữ liệu
8
Nhóm nghiệp vụ
144
Bản ghi mẫu


Authentication & Organization

9




Borrower & Integration

8




Financial Data & FHS

9




Marketplace & Policy

4




Application & Assessment

9




Loan & Payment

6




Blockchain & Synchronization

7




Administration

3





Ba tài liệu Database đã được thiết kế ở bước trước:
File	Nội dung
fintrust_schema.sql	Cấu trúc Database
fintrust_seed.sql	Dữ liệu giả lập
fintrust_database_design.md	Đặc tả Database, ERD và Blockchain

Database này là thiết kế đề xuất, chưa được migration vào Backend hiện tại.

Web và App phải sử dụng chung một Backend, một Database và các API Contract thống nhất.
13. Định hướng UX/UI của Website
Website nên thể hiện FinTrust là một nền tảng tài chính đáng tin cậy, không phải một sàn giao dịch Crypto.
Public Website
FinTrust

Gói vay

Giới thiệu

Tài chính minh bạch. Vay vốn thông minh.
Financial Health · Smart LendingKhám phá gói vay


Vay tiêu dùng
Tìm hiểu thêm

Vay cá nhân
Tìm hiểu thêm



Đơn giản, dễ hiểu, tập trung giá trị người dùng.

Business Dashboard
FinTrust Business


Ngân sách10 tỷ


Khả dụng6 tỷ



Loan Performance

Stellar Smart Contract Activity


Desktop-first, tập trung quản lý nghiệp vụ.


Định hướng màu sắc tham khảo:

Navy
Thương hiệu, sidebar, heading
#0F172A


Emerald
CTA, tài chính, trạng thái thành công
#059669


Slate
Text phụ và metadata
#64748B


Background
Nền sáng
#F8FAFC


Surface
Card và bảng dữ liệu
#FFFFFF


Warning
Chờ xử lý, giữ hạn mức
#D97706


Danger
Lỗi, từ chối, quá hạn
#DC2626


Không bắt buộc thay đổi bộ nhận diện hiện tại nếu Website đã có Design System phù hợp. Đây chỉ là định hướng giao diện tham khảo.
14. Phạm vi demo đi thi
Thành phần	Phương thức triển khai
Website	Hoạt động thật
Mobile App	Hoạt động thật
Backend API	Hoạt động thật
Database	Hoạt động thật
Authentication	Hoạt động thật
Phân quyền	Hoạt động thật
FHS Engine	Công thức thử nghiệm chạy thật
Loan Assessment	Logic nghiệp vụ thật
Smart Contract	Stellar Testnet thật
Blockchain Transaction	Giao dịch Testnet thật
eKYC	Giả lập
Bank Connection	Giả lập
CIC / PCB	Giả lập
Financial Data	Synthetic Data
Bank Disbursement	Mock API
Repayment	Mock API
Tiền thật	Không sử dụng

Nguyên tắc xuyên suốt:

Giả lập nguồn dữ liệu và dịch vụ tài chính bên ngoài, không giả lập toàn bộ khả năng xử lý của sản phẩm.
15. Những thay đổi so với ngữ cảnh Website cũ
Nội dung	Trước đây	Ngữ cảnh mới
Vai trò Blockchain	Lưu bằng chứng	Thực thi quy tắc tài chính
Điểm FHS	0–1000	0–100
Gói vay	Điều kiện cơ bản	Điều kiện có phiên bản
Ngân sách gói vay	Chưa rõ	Có Capital Allocation
Xét duyệt	Backend xử lý toàn bộ	Backend + Oracle + Smart Contract
Giải ngân	Chưa xác định	Ngân hàng trực tiếp giải ngân qua API
Dòng tiền	Chưa xác định	Không đi qua FinTrust
Dữ liệu tài chính	Mock chung	Mock theo từng Data Provider
Database	Phục vụ prototype	Schema quan hệ 55 bảng
Lender Dashboard	Gói vay và hồ sơ	Thêm nguồn vốn, Contract, giải ngân
Admin Dashboard	Quản lý cơ bản	Thêm giám sát API và Blockchain
Người vay trên Web	Tra cứu	Giữ nguyên, nghiệp vụ chuyển sang App
Website/App	Có thể dùng dữ liệu riêng	Bắt buộc dùng chung Backend và DB

16. Những vấn đề chưa chốt
Các Agent không được tự xem những nội dung sau là yêu cầu nghiệp vụ chính thức:
- Bảng quy đổi điểm DTI, SR, EF và CV.
- Chính sách giới hạn số lượng khoản vay.
- Công thức tính lãi và lịch thanh toán.
- Điều kiện pháp lý để ngân hàng sử dụng cơ chế xét duyệt tự động.
- Phạm vi quyền API được ngân hàng cấp.
- Mô hình doanh thu của FinTrust.
- Cơ chế dự phòng rủi ro tín dụng.
- Chính sách Custody và quản lý khóa production.
- Phạm vi dữ liệu nghiệp vụ được công khai trên Mainnet.
- Quyết định cuối cùng về các module Blockchain bổ sung.
17. Định hướng phát triển tiếp theo
01

Project Audit
AI Leader đọc toàn bộ code Web, App và Backend hiện tại, đối chiếu với ngữ cảnh mới.


02

Database Migration
Đối chiếu schema 55 bảng với ORM và kiến trúc Backend.


03

Backend Development
Hoàn thiện API, dữ liệu, phân quyền và nghiệp vụ.


04

Web Refactoring
Cập nhật Public Website, Lender Portal và Admin Portal.


05

Mobile App Integration
Kết nối App với Backend và Database dùng chung.


06

Blockchain Development
Triển khai Soroban Contract, Oracle và Event Synchronization.


07

End-to-End Testing
Kiểm tra toàn bộ luồng từ tạo gói vay đến tất toán.


08

Ideathon Preparation
Chuẩn bị demo, kiến trúc, slide và nội dung phản biện.



Kết luận — Ngữ cảnh cốt lõi cần thống nhất
FinTrust là một Hybrid FinTech Platform, kết hợp hệ thống tài chính truyền thống với Blockchain.
- Website: Công bố gói vay, quản lý tổ chức cho vay và vận hành hệ thống.
- Mobile App: Đánh giá sức khỏe tài chính và thực hiện nghiệp vụ vay.
- Backend: Xử lý dữ liệu, AI, FHS, phân quyền và điều phối API.
- PostgreSQL: Lưu trữ dữ liệu nghiệp vụ và dữ liệu nhạy cảm.
- Soroban: Thực thi các quy tắc tài chính và kiểm soát trạng thái nghiệp vụ.
- Stellar: Cung cấp hạ tầng Blockchain và khả năng kiểm chứng.
- Ngân hàng: Sở hữu nguồn vốn, thiết lập chính sách, chịu trách nhiệm cấp tín dụng và giải ngân.
- FinTrust: Trung gian công nghệ, không trực tiếp giữ tiền.
Tôi đề xuất lấy bản ngữ cảnh này làm FinTrust Project Context v0.2, cập nhật cho AI Leader trước khi tiếp tục phân công Codex Backend, Gemini Web và Gemini iOS.

Không cần xây dựng lại project từ đầu. Leader nên phân tích những gì đã hoàn thành, xác định phần có thể tái sử dụng, phần cần refactor và phần cần bổ sung theo ngữ cảnh mới.
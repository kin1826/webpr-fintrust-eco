# Chạy Web và iOS

Từ nhánh `develop`, chạy:

```sh
npm run demo:web-ios
```

Lệnh chuẩn bị API và PostgreSQL tạm, tạo tài khoản mẫu, build iOS rồi mở Web và Simulator. Web ở `http://127.0.0.1:5177/login` và cả hai dùng Backend cổng `4425`. Giữ Terminal mở trong lúc demo. Dừng lệnh sẽ kết thúc phiên và xóa database tạm. Khi chạy một phiên mới, dùng tài khoản mẫu từ chính phiên đó.

## Ollama và Stellar Testnet

Mặc định bật Ollama qua cổng 11434 với model `gemma2:9b`. Launcher mở ứng dụng Ollama nếu máy chủ local chưa chạy. Tải model bằng `ollama pull gemma2:9b` nếu lần đầu sử dụng. Có thể dùng `FINTRUST_OLLAMA_ENABLED=0 npm run demo:web-ios` để dùng kết quả dự phòng.

Để bật Testnet, tạo `.env.fintrust-demo.local` ở gốc repo:

```sh
FINTRUST_BLOCKCHAIN_MODE=testnet
FINTRUST_STELLAR_CONTRACT_ID=C...
FINTRUST_STELLAR_WRITER_ALIAS=fintrust-demo-writer
```

Dùng Contract ID của FinTrust Proof đã deploy với địa chỉ writer này. Launcher đọc khóa từ Stellar CLI. File local chỉ cần Contract ID công khai và tên tài khoản. Khi chạy không có cấu hình Testnet, launcher dùng mô phỏng blockchain. LendingRules chạy bằng Soroban local. Testnet ghi bằng chứng tiếp nhận và giải ngân, còn giao dịch riêng cho kết quả xét duyệt chưa được tích hợp.

Có thể đổi cổng qua `FINTRUST_DEMO_API_PORT`, `FINTRUST_DEMO_WEB_PORT` và `FINTRUST_LENDING_SMOKE_PG_PORT`. Nếu máy báo thiếu WASM target, chạy `rustup target add wasm32v1-none` một lần.

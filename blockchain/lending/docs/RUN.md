# Chạy LendingRules v1 trên Soroban cục bộ

Dùng dữ liệu tổng hợp từ [vectors.json](../vectors.json). Từ gốc worktree, chạy:

```sh
rustup target add wasm32v1-none
cargo build --locked --manifest-path blockchain/Cargo.toml -p fintrust_lending \
  --target wasm32v1-none --release
cargo build --locked --manifest-path blockchain/Cargo.toml -p fintrust_lending \
  --features local-runner --bin fintrust-lending-local
export FINTRUST_LENDING_SDK_ROOT="$PWD/../fintrust-worktree-codex"
node blockchain/lending/check-vectors.mjs
node blockchain/lending/check-vectors.mjs --wasm
```

`FINTRUST_LENDING_SDK_ROOT` trỏ đến dự án có `@stellar/stellar-sdk` đã cài. Có thể đặt đường dẫn tuyệt đối `FINTRUST_LENDING_RUNNER` và `FINTRUST_LENDING_WASM` nếu build ra thư mục khác. File WASM mặc định ở `blockchain/target/wasm32v1-none/release/fintrust_lending.wasm`. Runner mặc định ở `blockchain/target/debug/fintrust-lending-local`.

## Xây dựng vòng tra cứu

Giữ nguyên file WASM đang phục vụ v1 để giữ SHA-256 của các policy và attempt đã ghi. Build bản tra cứu từ cùng mã nguồn, với target riêng:

```sh
CARGO_TARGET_DIR="$PWD/blockchain/target/lookup" \
  cargo build --locked --manifest-path blockchain/Cargo.toml -p fintrust_lending \
  --features lookup-rounds --target wasm32v1-none --release
export FINTRUST_LENDING_RUNNER="$PWD/blockchain/target/debug/fintrust-lending-local"
export FINTRUST_LENDING_WASM="$PWD/blockchain/target/wasm32v1-none/release/fintrust_lending.wasm"
export FINTRUST_LENDING_LOOKUP_WASM="$PWD/blockchain/target/lookup/wasm32v1-none/release/fintrust_lending.wasm"
node blockchain/lending/check-lookup.mjs
```

Sandbox mới có thể build v1 bằng lệnh ở trên. Giữ bản WASM gốc khi tiếp tục một cơ sở dữ liệu đã ghim deployment cũ. Nếu cấu hình một WASM chung cho môi trường mới, nó cần bật feature `lookup-rounds`.

## Gọi từ Backend

Runner là công cụ kiểm thử Soroban cục bộ. Mỗi tiến trình tạo một instance mới với ba vai trò giả lập. Truyền một mảng JSON qua stdin rồi đóng stdin. Mỗi phần tử có `function`, `args` (mảng từng `ScVal` XDR base64 theo thứ tự ABI), `ledger_time` (chuỗi giây Unix tùy chọn), và `auth` (`policy_writer`, `revision_writer`, `evaluator`, hoặc null). Có thể gửi chuỗi đăng ký policy, đồng bộ revision, evaluate và get_decision trong cùng tiến trình để giữ trạng thái. Vai trò runner chỉ dùng cho fixture. Trên mạng, dùng chữ ký thực theo [ABI](ABI.md).

Runner trả mảng receipt theo đúng thứ tự. `result_xdr` là một `ScVal` XDR base64. `events_xdr` là mảng `ContractEvent` XDR base64 của lời gọi tương ứng. Đọc `result_xdr` với `decodeReceipt` trong checker cho PASS, FAIL, lỗi và lookup rỗng. Các hàm setup thành công cũng trả Void. Lỗi chạy runner, lỗi RPC và lỗi contract cần có đường xử lý riêng.

```sh
cargo test --locked --manifest-path blockchain/Cargo.toml --workspace
cargo build --locked --manifest-path blockchain/Cargo.toml --workspace \
  --target wasm32v1-none --release
node blockchain/scoring/check-vectors.mjs
```

## Kiểm artifact

Release WASM bàn giao được build với Rust 1.100.1, target `wasm32v1-none` và Cargo.lock trong worktree. Từ thư mục gốc, chạy:

```sh
shasum -a 256 -c blockchain/lending/SHA256SUMS
stellar contract info interface \
  --wasm blockchain/target/wasm32v1-none/release/fintrust_lending.wasm --output json
```

Khi tích hợp RPC, ghim network và Contract ID của attempt trước khi gửi. Đối chiếu fingerprint với `get_decision` trên deployment đó nếu trạng thái bị gián đoạn. [Trình tự đối soát, restore và công thức proof lifecycle](ABI.md#fingerprint-event-và-đối-soát).

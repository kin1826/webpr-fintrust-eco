# FinTrust Proof trên Stellar Testnet

ABI và kiểu XDR được mô tả trong [ABI FinTrust Proof v1](abi-v1.md). Chạy các lệnh từ worktree Blockchain. Công cụ kiểm thử gồm Rust có target `wasm32v1-none` và Stellar CLI 30.0.1.

```sh
rustup target add wasm32v1-none
cargo test --locked --manifest-path blockchain/Cargo.toml
cargo build --locked --manifest-path blockchain/Cargo.toml --target wasm32v1-none --release
WASM=blockchain/target/wasm32v1-none/release/fintrust_proof.wasm
stellar contract info interface --wasm "$WASM" --output json-formatted
stellar contract info hash --wasm "$WASM"
```

## Deploy và ghi thử

Dùng tài khoản dự án đã được cấp XLM trên Testnet. `WRITER` là địa chỉ công khai khớp checkpoint BE-01. `WRITER_ALIAS` là tên identity đã cấu hình trong runtime có quyền ký cho địa chỉ đó. Dùng tài khoản này làm nguồn deploy và ký lần ghi mẫu. Nếu Bằng ký trong môi trường riêng, gửi lại Contract ID, deploy hash, write hash, ledger và bằng chứng đọc cùng digest để worker kiểm tra.

```sh
: "${WRITER:?Đặt địa chỉ công khai BE-01}"
: "${WRITER_ALIAS:?Đặt tên identity ký Testnet đã cấu hình}"
test "$(stellar keys public-key "$WRITER_ALIAS")" = "$WRITER" || exit 1
CONTRACT_ID=$(stellar --no-cache contract deploy --network testnet \
  --source-account "$WRITER_ALIAS" --optimize=false --wasm "$WASM" \
  -- --writer "$WRITER")
```

Ghi lại hash giao dịch deploy mà CLI in trên stderr và Contract ID trên stdout. Dùng mã bằng chứng mới và digest tạo từ chuỗi demo. Lưu hai giá trị này cùng version cho bước kiểm tra.

```sh
PROOF_REF=$(openssl rand -hex 32)
DIGEST=$(printf '%s' 'fintrust-testnet-contract-smoke-v1' | shasum -a 256 | cut -d ' ' -f 1)
stellar --no-cache contract invoke --network testnet --id "$CONTRACT_ID" \
  --source-account "$WRITER_ALIAS" --send=yes -- record_proof \
  --proof_ref "$PROOF_REF" --version 1 --digest "$DIGEST"
stellar --no-cache contract invoke --network testnet --id "$CONTRACT_ID" \
  --source-account "$WRITER" --send=no -- get_proof --proof_ref "$PROOF_REF" --version 1
```

So sánh kết quả đọc với `DIGEST`. Đối chiếu trên Testnet bằng các hash công khai từ hai lệnh gửi giao dịch.

```sh
stellar tx fetch result --network testnet --hash "$DEPLOY_TX_HASH"
stellar tx fetch result --network testnet --hash "$WRITE_TX_HASH"
stellar tx fetch events --network testnet --hash "$WRITE_TX_HASH"
stellar contract info hash --network testnet --contract-id "$CONTRACT_ID"
```

Lưu kết quả giao dịch, Contract ID, ledger, mã bằng chứng mẫu, version và digest đọc lại. Event giao dịch ghi cần khớp ABI. Cấu hình khóa ký qua runtime và giữ khóa ngoài Git, events, báo cáo và tham số lệnh.

## Checkpoint BC-02

- `cargo test --locked --manifest-path blockchain/Cargo.toml` đạt 3/3. Kiểm ghi/đọc, event, từ chối thiếu hoặc sai quyền, gửi lặp và xung đột digest.
- Release WASM cho `wasm32v1-none` build thành công với Rust 1.100.1. Stellar CLI đọc spec và xác nhận constructor, kết quả và event khớp ABI.
- SHA-256 của WASM build tại checkpoint này là `2056e6ef1bf823ccd4530ca9525bcfafeb0e228ebd66517f661e09616d77554a`. Build dùng interface protocol 25, RPC Testnet trả về protocol 30 khi kiểm tra.
- `Cargo.lock` giữ `ed25519-dalek` 2.2.0 cho Soroban host 25.0.1. Bản 3.0.0 mà dependency cho phép có kiểu RNG không tương thích với bộ test của host.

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

Dùng tài khoản triển khai dự án đã được cấp XLM trên Testnet qua identity `DEPLOYER_ALIAS`. `WRITER` là địa chỉ công khai khớp checkpoint BE-01. `WRITER_ALIAS` là identity trong runtime ký cho địa chỉ này khi ghi mẫu. Hai identity có thể dùng cùng tài khoản. Nếu tổ chức ký ở hai runtime, chuyển Contract ID và dữ liệu mẫu sang runtime của writer, rồi lấy lại write hash để kiểm tra.

```sh
: "${WRITER:?Đặt địa chỉ công khai BE-01}"
: "${DEPLOYER_ALIAS:?Đặt tên identity triển khai Testnet}"
CONTRACT_ID=$(stellar --no-cache contract deploy --network testnet \
  --source-account "$DEPLOYER_ALIAS" --optimize=false --wasm "$WASM" \
  -- --writer "$WRITER")
```

Ghi lại hash giao dịch deploy mà CLI in trên stderr và Contract ID trên stdout. Dùng mã bằng chứng mới và digest tạo từ chuỗi demo. Lưu hai giá trị này cùng version cho bước kiểm tra.

```sh
: "${WRITER_ALIAS:?Đặt tên identity ghi Testnet đã cấu hình}"
test "$(stellar keys public-key "$WRITER_ALIAS")" = "$WRITER" || exit 1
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

## Deploy đã xác minh cho run `fintrust-v03-stellar-01`

| Dữ liệu | Giá trị |
|---|---|
| Network | Stellar Testnet |
| Contract ID | `CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND` |
| Deploy transaction | `934069650bc8bb5fa6ef0eef5d82181de3a0f0a1e1867426ae5e23a416271057` |
| Deploy ledger | `6140407` |
| WASM upload transaction | `83e813b12260658e6d502f0087bed85f423148d9f4ea2423a9d3426afe969352` |
| Deployer | `GBZFUZAQXNYG4ELWAWT7POEHLMVZGUVBIHUUVJDYA7WPWCNOY7AB4MAU` |
| Writer từ BE-01 | `GCV2TUOHBX774MTL2J7NE3I4D3E7F4QNXXG6F4Y5KNJ7MMFD6IBOLH7S` |

RPC báo deploy `SUCCESS`. Đọc instance xác nhận WASM hash khớp BC-02 và writer khớp BE-01. Đọc mẫu trước khi writer ký trả `null`. Backend nhận cặp `proof_ref` và digest tổng hợp qua event `v03-bc03-waiting-smoke-001`.

### Bằng chứng ghi và đọc BC-03

| Dữ liệu | Giá trị |
|---|---|
| Write transaction | `7ac1dd21bbb804fc4241511eac8cfdaff3526011285639dcefb52b2bddb198f5` |
| Write ledger | `6140423` |
| Proof ref | `9b5640928914b73c82f529f4fa2622b542729a65e8f882ba24706c72b767f0b0` |
| Version | `1` |
| Digest trong event và kết quả đọc | `db558b39c123e4563c46cf580a729d9f37791f7b077f8eb271a744410a8db38b` |

Giao dịch ghi dùng writer BE-01 và có trạng thái RPC `SUCCESS`. Transaction có đúng một event nghiệp vụ `proof_recorded` với Contract ID, proof ref, version và digest như trên. Blockchain mô phỏng `get_proof` với địa chỉ công khai của deployer và `--send=no`. Kết quả trả đủ 32 byte, khớp digest mẫu. Đây là lần gọi contract trực tiếp để kiểm BC-03. Backend dùng hồ sơ mẫu mới qua API cho bằng chứng BE-03.

## Checkpoint BC-05 · Hồi quy và bằng chứng phục hồi BE-04

`cargo test --locked --manifest-path blockchain/Cargo.toml` đạt 5/5. Các ca kiểm yêu cầu chữ ký writer cho lần ghi lặp, ràng buộc chữ ký với digest, cô lập hai biên của `u32`, cùng hash gửi lặp và từ chối hash xung đột. Chạy lại cùng bộ test với release WASM trong Soroban host cũng đạt 5/5. WASM hash vẫn khớp checkpoint BC-02.

| Dữ liệu BE-04 | Giá trị |
|---|---|
| Backend checkpoint | `62604879c97762c8dd01d4cf6372f42379c914c8` |
| Transaction | `9138f7b8d3c3cbce2ea2f1b95aece6dde790422c8e97d9127c14cf083051f532` |
| Ledger | `6142106` |
| Proof ref | `d5c92acc913f9e4a334fef8e5f43ad7c0f722919a7c2e98ea385f3af7dcf34ec` |
| Version | `1` |
| Digest | `7d7bd52f040a039dcda03e8d12b708fed04699335253c830cdd4896463fff6af` |

Transaction có trạng thái `SUCCESS` và đúng một event `proof_recorded` từ contract dùng chung. Proof ref và version của event khớp checkpoint Backend. Digest event khớp cả checkpoint và kết quả `get_proof` đọc bằng địa chỉ công khai. Dùng [lệnh đối chiếu sau gián đoạn](testnet-recovery.md) để tái hiện.

## Bàn giao BC-06 · Hồ sơ tích hợp BE-05

Checkpoint Backend `ad92262c762d3c11502206411fd0a9fb29aa7db8` dùng lại bằng chứng phục hồi trong bảng BC-05. Blockchain kiểm lại trên Testnet và xác nhận `SUCCESS` tại ledger `6142106`, đúng một event nghiệp vụ và digest đọc lại khớp từng byte. Backend ghi nhận API của hồ sơ mẫu ở trạng thái `CONFIRMED` sau khi worker khởi động lại. Contract ID, deploy hash và writer nằm trong bảng deploy. [ABI v1](abi-v1.md) và [hướng dẫn phục hồi](testnet-recovery.md) dùng cùng WASM đã kiểm ở BC-02.

Đối chiếu hồ sơ mẫu đã bàn giao bằng lệnh sau. `READ_SOURCE` là tài khoản Testnet công khai đã được cấp XLM. Ví dụ dùng địa chỉ công khai của deployer.

```sh
CONTRACT_ID=CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND
READ_SOURCE=GBZFUZAQXNYG4ELWAWT7POEHLMVZGUVBIHUUVJDYA7WPWCNOY7AB4MAU
WRITE_TX_HASH=9138f7b8d3c3cbce2ea2f1b95aece6dde790422c8e97d9127c14cf083051f532
PROOF_REF=d5c92acc913f9e4a334fef8e5f43ad7c0f722919a7c2e98ea385f3af7dcf34ec
EXPECTED_DIGEST=7d7bd52f040a039dcda03e8d12b708fed04699335253c830cdd4896463fff6af
stellar --no-cache tx fetch result --network testnet --hash "$WRITE_TX_HASH"
stellar --no-cache tx fetch events --network testnet --hash "$WRITE_TX_HASH"
ACTUAL=$(stellar --no-cache contract invoke --network testnet --id "$CONTRACT_ID" \
  --source-account "$READ_SOURCE" --send=no -- get_proof \
  --proof_ref "$PROOF_REF" --version 1)
test "$ACTUAL" = "\"$EXPECTED_DIGEST\""
```

Tạo lại hồ sơ mẫu từ worktree Backend ở checkpoint trên bằng `FINTRUST_SMOKE_PORT=4435 bash services/api/test/demo-blockchain-v03.sh` sau khi nạp cấu hình Testnet và PostgreSQL thử theo tài liệu Backend. Đối chiếu transaction hash, ledger, proof ref và digest mới do script in ra bằng các lệnh tương ứng ở trên.

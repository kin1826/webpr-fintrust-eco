# Phục hồi contract FinTrust trên Stellar Testnet

Contract dùng chung có ID `CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND`. Đối chiếu writer, WASM hash và giao dịch triển khai với [checkpoint Testnet](testnet.md). ABI v1 lưu writer trong instance và digest trong persistent storage theo cặp `(proof_ref, version)`.

## Đối chiếu sau khi RPC gián đoạn

Dùng `CONTRACT_ID`, `PROOF_REF`, `PROOF_VERSION`, `EXPECTED_DIGEST` và `WRITE_TX_HASH` từ checkpoint của hồ sơ mẫu. `READ_SOURCE` là địa chỉ công khai của tài khoản Testnet đã được cấp XLM. Lệnh đọc chỉ mô phỏng.

```sh
stellar network health --network testnet
stellar --no-cache contract info hash --network testnet --id "$CONTRACT_ID"
stellar --no-cache tx fetch result --network testnet --hash "$WRITE_TX_HASH"
stellar --no-cache tx fetch events --network testnet --hash "$WRITE_TX_HASH"
ACTUAL=$(stellar --no-cache contract invoke --network testnet --id "$CONTRACT_ID" \
  --source-account "$READ_SOURCE" --send=no -- get_proof \
  --proof_ref "$PROOF_REF" --version "$PROOF_VERSION")
test "$ACTUAL" = "\"$EXPECTED_DIGEST\""
```

Đối chiếu event `proof_recorded` theo Contract ID, proof ref, version và digest. Nếu RPC timeout hoặc lịch sử giao dịch đã hết hạn, lưu trạng thái đối chiếu và đọc lại tuple từ đúng contract. Lỗi RPC và `NOT_FOUND` của transaction hash chưa đủ kết luận về giao dịch đã gửi. Nếu có kết quả `null`, kiểm network, instance và trạng thái lưu trữ trước khi quyết định gửi lại. Với digest khác, lưu bằng chứng và chuyển kiểm tra xung đột.

## TTL và khôi phục dữ liệu đã lưu trữ

TTL còn lại là `liveUntilLedgerSeq - latestLedger`. Theo dõi riêng WASM, instance chứa writer và từng proof persistent. `get_proof` không gia hạn TTL. Lấy storage key của proof dưới dạng `ScVal` XDR bằng lệnh sau.

```sh
KEY=$(printf '{"vec":[{"symbol":"Proof"},{"bytes":"%s"},{"u32":%s}]}\n' \
  "$PROOF_REF" "$PROOF_VERSION" | stellar xdr encode --type ScVal)
stellar --no-cache contract read --network testnet --id "$CONTRACT_ID" --output json
stellar --no-cache contract read --network testnet --id "$CONTRACT_ID" \
  --key-xdr "$KEY" --durability persistent --output json
```

Kiểm WASM TTL qua RPC `getLedgerEntries` bằng key tạo từ `printf '{"contract_code":{"hash":"%s"}}\n' "$WASM_HASH" | stellar xdr encode --type LedgerKey`. Hai cột cuối của `stellar contract read` là ledger sửa gần nhất và live-until ledger. Chọn mức TTL trong giới hạn mạng. Dùng identity trả phí Testnet `FEE_PAYER` đã cấu hình trong runtime.

```sh
# Gia hạn riêng proof còn live.
stellar --no-cache contract extend --network testnet --id "$CONTRACT_ID" \
  --key-xdr "$KEY" --durability persistent --ledgers-to-extend 250000 \
  --source-account "$FEE_PAYER"
```

Khi xác định entry đã archive, dùng hai lệnh dưới đây cho đúng entry bị archive rồi đọc lại và so sánh digest. Từ protocol 23, mô phỏng lời gọi có thể đưa entry vào danh sách restore của giao dịch. Mô phỏng `--send=no` không ghi trạng thái phục hồi lên mạng. [Stellar State Archival](https://developers.stellar.org/docs/learn/fundamentals/contract-development/storage/state-archival)

```sh
# Nếu instance hoặc code đã archive.
stellar --no-cache contract restore --network testnet --id "$CONTRACT_ID" \
  --durability persistent --source-account "$FEE_PAYER"
# Nếu riêng proof đã archive.
stellar --no-cache contract restore --network testnet --id "$CONTRACT_ID" \
  --key-xdr "$KEY" --durability persistent --source-account "$FEE_PAYER"
```

## Triển khai lại

Dùng lệnh build và deploy trong [hướng dẫn Testnet](testnet.md) với tài khoản triển khai của môi trường thử và writer đã xác minh. Instance mới có Contract ID và storage riêng. Kiểm mã WASM, đọc instance để khớp writer, ghi tuple mẫu rồi đọc lại. Nếu Testnet reset, kiểm tài khoản đã được cấp XLM và upload lại WASM từ build đã khóa. Phối hợp với Backend và Leader trước khi đổi cấu hình dùng chung hoặc phát lại bằng chứng từ PostgreSQL. Giữ Contract ID và transaction hash cũ cùng bản ghi lịch sử.

## Kết quả BC-04

- Giao dịch hồ sơ tích hợp ở cổng PHASE-03 `2ae9c9495143f64d7fdb07268c8469c73e093337463e4553afbcc7b92b996490` thành công tại ledger `6141750`. Event và `get_proof` cùng digest `1f599cca7dab1b08da50811ec83627599ae2b134b56878e48ff80261d67b2842`.
- Deploy instance cô lập `CBNKA3G6N7TWWRME6EDCTKSWYK3M43EIHVA5TDEI4SCR35VJ2N2HCOX6` bằng WASM đã dùng ở Phase 3. Deploy hash `b21fb92dd62a6389753422b995eea730a6e6c3fc29f839bd576e122731408f51`. Writer cô lập là `GBZFUZAQXNYG4ELWAWT7POEHLMVZGUVBIHUUVJDYA7WPWCNOY7AB4MAU`.
- Writer cô lập ghi mẫu thành công ở transaction `e3cf110b37a5b173ae6575afe0f726609f079f23ff5f3c8f63caa86a9dabb84c`. Mô phỏng từ tài khoản khác với `authMode=enforce` và thiếu chữ ký writer trả `Error(Auth, InvalidAction)`. Đọc công khai trả đúng digest mẫu sau khi đổi từ endpoint cục bộ bị từ chối kết nối về Testnet RPC.
- Live-until của proof mẫu tăng từ `6263056` lên `6392099` qua transaction `9e4a54416cc673fca788e12cb3127472799aa8527c8e90ed5d7a75562e5a8bf3`. Instance cô lập có live-until `6263053`; WASM có live-until `6261364` khi đọc tại ledger `6142108`.
- Đã thử lỗi kết nối có kiểm soát, đọc lại, gia hạn proof còn live và deploy instance mới. Hướng dẫn restore áp dụng khi entry thật sự archive. Các entry dùng trong lượt kiểm này vẫn live.

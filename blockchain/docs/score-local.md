# Chạy scorer FTS trên Soroban cục bộ

Chạy từ thư mục gốc worktree. Cần Rust có target `wasm32v1-none` và Node.js để chạy bộ đối chiếu. Chỉ truyền dữ liệu tổng hợp theo [ABI](score-abi-v1.md).

```sh
rustup target add wasm32v1-none
cargo build --locked --manifest-path blockchain/Cargo.toml \
  -p fintrust_score --target wasm32v1-none --release
cargo build --locked --manifest-path blockchain/Cargo.toml \
  -p fintrust_score --features local-runner --bin fintrust-score-local
node blockchain/scoring/check-vectors.mjs
```

Backend dùng đường dẫn tuyệt đối đến runner và WASM, gọi trực tiếp tiến trình rồi đóng stdin sau khi truyền JSON. Đề xuất timeout 5 giây cho mỗi lượt gọi. Lệnh sau kiểm chức năng tương thích với vector tổng hợp FTS-DEMO-5-V1.

```sh
printf '%s\n' '{"monthlyEssentialExpenseVnd":"7500000","hasDebt":true,"outstandingDebtVnd":"35000000","remainingDebtMonths":14,"monthlyIncomeVnd":"18000000"}' |
  blockchain/target/debug/fintrust-score-local \
    blockchain/target/wasm32v1-none/release/fintrust_score.wasm
```

Kết quả vector mẫu.

```json
{"modelVersion":"FTS-DEMO-5-V1","engineSource":"soroban-local","status":"READY","score":84}
```

Runner nạp WASM vào Soroban host trong bộ nhớ và gọi `calculate_score`. Nhãn `soroban-local` tương ứng với đường chạy này. Backend giữ `modelVersion` và `engineSource` của lần tính thực tế. `INSUFFICIENT_DATA` và `INVALID_DEBT` trả JSON với điểm `null`. Lỗi định dạng, lỗi engine hoặc timeout là lỗi vận hành. Đường chạy này thực thi cục bộ và không tạo giao dịch Stellar.

[Vector JSON](../scoring/vectors.json) chứa kết quả kỳ vọng đầy đủ. Lệnh kiểm in status và điểm thực tế cho từng vector. Dùng cùng file JSON khi đối chiếu adapter Backend.

## Kiểm thử FTS-DEMO-0.2

Gửi `modelVersion=FTS-DEMO-0.2` trong JSON để runner gọi `calculate_score_v2`. Thu nhập sáu tháng, chi tiêu ngoài trả nợ, chi thiết yếu, quỹ dự phòng và nghĩa vụ trả nợ được truyền bằng chuỗi VND nguyên. Backend đối chiếu tổng và bốn điểm thành phần từ WASM với kết quả JS.

```sh
export FINTRUST_SCORE_RUNNER="$PWD/blockchain/target/debug/fintrust-score-local"
export FINTRUST_SCORE_WASM="$PWD/blockchain/target/wasm32v1-none/release/fintrust_score.wasm"
node --test services/api/test/fts-four-factor.test.mjs
```

Xem [công thức và dữ liệu mẫu FTS-DEMO-0.2](../../docs/leader/fintrust-fts-demo-02.md).

## Kết quả kiểm thử lịch sử FTS-DEMO-5-V1

- Scorer WASM qua 18/18 vector. Kết quả gồm 8 lượt có điểm, 6 lượt thiếu dữ liệu và 4 lượt có trạng thái nợ mâu thuẫn. Kiểm đủ điểm 0, phép chia nợ làm tròn lên, điểm cuối làm tròn nửa lên và biên `u64`/`u32`.
- SHA-256 của scorer WASM tại lượt build này là `e0a74ce8e65cf3d7b635ee8481cf7406abbbc0b4dc6dbe3f9dfa22de2dcc7be0`. Có thể kiểm bằng `stellar contract info hash --wasm blockchain/target/wasm32v1-none/release/fintrust_score.wasm`.
- Contract bằng chứng v0.3 qua 5/5 test với `cargo test --locked --manifest-path blockchain/Cargo.toml`. Build mặc định của contract v0.3 vẫn cho WASM hash `2056e6ef1bf823ccd4530ca9525bcfafeb0e228ebd66517f661e09616d77554a`.

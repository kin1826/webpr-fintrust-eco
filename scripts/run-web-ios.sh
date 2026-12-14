#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
root="$PWD"
export FINTRUST_LENDING_SMOKE_PG_PORT="${FINTRUST_LENDING_SMOKE_PG_PORT:-55489}"

temporary=0
if [[ "${1:-}" == --temporary ]]; then temporary=1
elif [[ $# != 0 ]]; then echo 'Dùng npm run demo:web-ios [-- --temporary]' >&2; exit 1
fi
if [[ "$temporary" == 1 ]]; then
  api_port="${FINTRUST_DEMO_API_PORT:-4425}"
  web_port="${FINTRUST_DEMO_WEB_PORT:-5177}"
else
  api_port="${FINTRUST_DEMO_API_PORT:-4427}"
  web_port="${FINTRUST_DEMO_WEB_PORT:-5178}"
fi
ports=("$api_port" "$web_port")
if [[ "$temporary" == 1 ]]; then ports+=("$FINTRUST_LENDING_SMOKE_PG_PORT"); fi
for port in "${ports[@]}"; do
  if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "Cổng $port đang được dùng. Giữ phiên đó hoặc chọn cổng khác." >&2
    exit 1
  fi
done

# Optional local configuration. Keep the signing key in Stellar CLI.
if [[ -f .env.fintrust-demo.local ]]; then
  set -a
  source .env.fintrust-demo.local
  set +a
fi
if [[ "$temporary" == 0 ]]; then
  node --env-file=.env --env-file-if-exists=.env.fintrust-runtime.local scripts/persistent-demo-v02.mjs check
fi
export FINTRUST_BLOCKCHAIN_MODE="${FINTRUST_BLOCKCHAIN_MODE:-mock}"
if [[ "$FINTRUST_BLOCKCHAIN_MODE" == testnet ]]; then
  : "${FINTRUST_STELLAR_CONTRACT_ID:?Đặt Contract ID Testnet trong .env.fintrust-demo.local}"
  writer="${FINTRUST_STELLAR_WRITER_ALIAS:-fintrust-demo-writer}"
  FINTRUST_STELLAR_SIGNER_ADDRESS="$(stellar keys public-key "$writer")"
  FINTRUST_STELLAR_SIGNER_SECRET="$(stellar keys secret "$writer")"
  export FINTRUST_STELLAR_SIGNER_ADDRESS FINTRUST_STELLAR_SIGNER_SECRET
fi

export FINTRUST_OLLAMA_ENABLED="${FINTRUST_OLLAMA_ENABLED:-1}"
if [[ "$FINTRUST_OLLAMA_ENABLED" == 1 ]]; then
  ollama_tags=http://127.0.0.1:11434/api/tags
  if ! curl -fsS --max-time 3 "$ollama_tags" >/dev/null 2>&1; then
    open -a Ollama 2>/dev/null || true
    for ((attempt=0; attempt<20; attempt++)); do
      if curl -fsS --max-time 2 "$ollama_tags" >/dev/null 2>&1; then break; fi
      sleep 1
    done
  fi
  if ! curl -fsS --max-time 3 "$ollama_tags" | node -e '
let input = "";
process.stdin.on("data", chunk => input += chunk);
process.stdin.on("end", () => {
  if (!input || !JSON.parse(input).models.some(model => model.name === "gemma2:9b")) process.exitCode = 1;
});'; then
    echo 'Cần Ollama đang chạy và model gemma2:9b. Chạy ollama pull gemma2:9b nếu chưa tải model.' >&2
    exit 1
  fi
fi

if ! node --input-type=module -e "for (const name of ['vite', 'pg', 'pdf-lib', '@pdf-lib/fontkit', '@stellar/stellar-sdk']) import.meta.resolve(name)" 2>/dev/null; then
  npm ci
fi

if [[ "$temporary" == 1 ]]; then export PG_BIN="${PG_BIN:-$(brew --prefix postgresql@16)/bin}"; fi
export FINTRUST_LENDING_RUNNER="${FINTRUST_LENDING_RUNNER:-$root/blockchain/target/debug/fintrust-lending-local}"
export FINTRUST_LENDING_WASM="${FINTRUST_LENDING_WASM:-$root/blockchain/target/wasm32v1-none/release/fintrust_lending.wasm}"
lookup_target="$root/blockchain/target/lookup"
export FINTRUST_LENDING_LOOKUP_WASM="${FINTRUST_LENDING_LOOKUP_WASM:-$lookup_target/wasm32v1-none/release/fintrust_lending.wasm}"
if [[ ! -x "$FINTRUST_LENDING_RUNNER" ]]; then
  cargo build --locked --manifest-path blockchain/Cargo.toml -p fintrust_lending \
    --features local-runner --bin fintrust-lending-local
fi
if [[ ! -f "$FINTRUST_LENDING_WASM" ]]; then
  cargo build --locked --manifest-path blockchain/Cargo.toml -p fintrust_lending \
    --target wasm32v1-none --release
fi
if [[ ! -f "$FINTRUST_LENDING_LOOKUP_WASM" ]]; then
  CARGO_TARGET_DIR="$lookup_target" cargo build --locked --manifest-path blockchain/Cargo.toml \
    -p fintrust_lending --features lookup-rounds --target wasm32v1-none --release
fi

dti_target="$root/blockchain/target/projected-dti"
export FINTRUST_LENDING_DTI_WASM="${FINTRUST_LENDING_DTI_WASM:-$dti_target/wasm32v1-none/release/fintrust_lending.wasm}"
if [[ ! -f "$FINTRUST_LENDING_DTI_WASM" ]]; then
  CARGO_TARGET_DIR="$dti_target" cargo build --locked --manifest-path blockchain/Cargo.toml \
    -p fintrust_lending --features projected-dti --target wasm32v1-none --release
fi

sim="${FINTRUST_IOS_SIMULATOR_ID:-$(xcrun simctl list devices available --json | node -e '
let input = "";
process.stdin.on("data", chunk => input += chunk);
process.stdin.on("end", () => {
  const devices = Object.values(JSON.parse(input).devices).flat();
  const phones = devices.filter(device => device.name.startsWith("iPhone"));
  console.log((phones.find(device => device.state === "Booted") ?? phones[0])?.udid ?? "");
});')}"
: "${sim:?Mở iPhone Simulator hoặc đặt FINTRUST_IOS_SIMULATOR_ID}"
if ! xcrun simctl bootstatus "$sim" -b; then
  exit 1
fi

umask 077
run_dir="$(mktemp -d "${TMPDIR:-/tmp}/fintrust-web-ios.XXXXXX")"
pids=()
cleanup() {
  for pid in "${pids[@]}"; do kill -TERM "$pid" 2>/dev/null || true; done
  wait || true
  rm -f "$run_dir/session.json" "$run_dir/web.json" "$run_dir/ios.json"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [[ "$temporary" == 1 ]]; then
  FINTRUST_LENDING_KEEP_UI=1 FINTRUST_LENDING_UI_PORT="$api_port" \
  FINTRUST_LENDING_DEMO_SESSION_FILE="$run_dir/session.json" \
  FINTRUST_RUN_LENDING_REVIEW_SMOKE=1 FINTRUST_RUN_AUTO01_SMOKE=1 \
  FINTRUST_LENDING_MODE=soroban-local FINTRUST_OLLAMA_SMOKE_STUB=0 \
  FINTRUST_LENDING_DEMO_OLLAMA_ENABLED="$FINTRUST_OLLAMA_ENABLED" FINTRUST_OLLAMA_ENABLED=0 \
  node scripts/smoke-auth-v02.mjs > "$run_dir/api.log" 2>&1 &
else
  export FINTRUST_LENDING_MODE="${FINTRUST_LENDING_MODE:-testnet}"
  if [[ "$FINTRUST_LENDING_MODE" == testnet ]]; then
    : "${FINTRUST_LENDING_TESTNET_CONTRACT_ID:?Đặt Contract ID LendingRules Testnet}"
    : "${FINTRUST_LENDING_TESTNET_FIXTURES:?Chỉ định fixture giả lập được phép gửi lên Testnet}"
    if [[ -z "${FINTRUST_LENDING_TESTNET_SIGNER_SECRET:-}" ]]; then
      FINTRUST_LENDING_TESTNET_SIGNER_SECRET="$(stellar keys secret "${FINTRUST_LENDING_WRITER_ALIAS:-fintrust-demo-writer}")"
      export FINTRUST_LENDING_TESTNET_SIGNER_SECRET
    fi
  fi
  FINTRUST_ENV=demo PORT="$api_port" FINTRUST_LENDING_MODE="${FINTRUST_LENDING_MODE:-testnet}" \
  node --env-file=.env --env-file-if-exists=.env.fintrust-runtime.local scripts/persistent-demo-v02.mjs serve > "$run_dir/api.log" 2>&1 &
fi
api_pid=$!
pids+=("$api_pid")

derived="$root/node_modules/.cache/fintrust-ios"
xcodebuild -project apps/ios/FinTrust.xcodeproj -scheme FinTrust \
  -destination "platform=iOS Simulator,id=$sim" -derivedDataPath "$derived" \
  CODE_SIGN_IDENTITY=- -quiet build > "$run_dir/ios.log" 2>&1 &
build_pid=$!
pids+=("$build_pid")

echo "Đang chuẩn bị Backend và build iOS. Log: $run_dir"
for ((attempt=0; attempt<480; attempt++)); do
  if [[ "$temporary" == 1 ]]; then
    if [[ -s "$run_dir/session.json" ]] && grep -q 'Local lending UI API:' "$run_dir/api.log"; then break; fi
  elif curl -fsS --max-time 2 "http://127.0.0.1:$api_port/api/v2/health" >/dev/null 2>&1; then
    break
  fi
  if ! kill -0 "$api_pid" 2>/dev/null; then tail -25 "$run_dir/api.log" >&2; exit 1; fi
  sleep 1
done
if [[ "$temporary" == 1 ]] && ! grep -q 'Local lending UI API:' "$run_dir/api.log"; then
  echo "Backend chưa sẵn sàng. Xem $run_dir/api.log." >&2
  exit 1
fi

if [[ "$temporary" == 1 ]]; then
node --input-type=module - "$run_dir" <<'JS'
import fs from 'node:fs';
import path from 'node:path';

const folder = process.argv[2];
const { logins } = JSON.parse(fs.readFileSync(path.join(folder, 'session.json'), 'utf8'));
const web = {
  'user-admin': logins.admin,
  'user-hd-owner': logins.owner,
  'user-hd-manager': logins.manager,
  'user-hd-staff': logins.staff,
};
const ios = [{ ...logins.borrower, id: 'user-borrower-1', displayName: 'Người vay demo', personaNote: 'FTS 84/100 · gói AUTO-01' }];
for (const [name, data] of [['web.json', web], ['ios.json', ios]]) {
  fs.writeFileSync(path.join(folder, name), JSON.stringify(data), { mode: 0o600 });
}
JS
else
  if ! curl -fsS --max-time 3 "http://127.0.0.1:$api_port/api/v2/health" >/dev/null; then
    tail -25 "$run_dir/api.log" >&2
    exit 1
  fi
  PORT="$api_port" node --env-file=.env --env-file-if-exists=.env.fintrust-runtime.local scripts/persistent-demo-v02.mjs accounts "$run_dir"
fi

(
  cd apps/web
  exec env FINTRUST_DEMO_ACCOUNTS_FILE="$run_dir/web.json" \
    FINTRUST_V2_API_TARGET="http://127.0.0.1:$api_port" VITE_FINTRUST_AUTH_MODE=api \
    node "$root/node_modules/vite/bin/vite.js" --port "$web_port"
) > "$run_dir/web.log" 2>&1 &
pids+=("$!")

if ! wait "$build_pid"; then tail -25 "$run_dir/ios.log" >&2; exit 1; fi
xcrun simctl terminate "$sim" vn.fintrust.demo.ios >/dev/null 2>&1 || true
xcrun simctl install "$sim" "$derived/Build/Products/Debug-iphonesimulator/FinTrust.app"
SIMCTL_CHILD_FINTRUST_API_BASE_URL="http://127.0.0.1:$api_port/api/v2/" \
SIMCTL_CHILD_FINTRUST_DEBUG_DEMO_BORROWERS_JSON="$(cat "$run_dir/ios.json")" \
xcrun simctl launch "$sim" vn.fintrust.demo.ios
open -a Simulator
for ((attempt=0; attempt<30; attempt++)); do
  if curl -fsS --max-time 2 "http://127.0.0.1:$web_port/api/v2/health" >/dev/null; then break; fi
  sleep 1
done
curl -fsS --max-time 2 "http://127.0.0.1:$web_port/api/v2/health" >/dev/null
open "http://127.0.0.1:$web_port/login"
echo "Web http://127.0.0.1:$web_port/login · API $api_port · Blockchain $FINTRUST_BLOCKCHAIN_MODE"
if [[ "$temporary" == 1 ]]; then
  echo 'Ctrl+C dừng phiên và dọn database tạm.'
else
  echo 'Ctrl+C dừng Web và Backend. Hồ sơ vẫn nằm trong PostgreSQL chính.'
fi
wait "$api_pid"

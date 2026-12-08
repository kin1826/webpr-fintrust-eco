#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")/../../.." && pwd)
smoke="$root/services/api/test/smoke-blockchain-v03.mjs"
export FINTRUST_BLOCKCHAIN_MODE=testnet

# The same source account signs serially. The healthy run tests submission and
# replay; the outage run confirms the same application after RPC is restored.
FINTRUST_SMOKE_SCENARIO=normal node "$smoke"
FINTRUST_SMOKE_SCENARIO=outage node "$smoke"

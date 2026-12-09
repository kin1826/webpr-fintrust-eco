import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { modelVersion, vectors } = JSON.parse(
  readFileSync(new URL('./vectors.json', import.meta.url), 'utf8'),
);
const [runner, wasm] = [
  '../target/debug/fintrust-score-local',
  '../target/wasm32v1-none/release/fintrust_score.wasm',
].map((path) => fileURLToPath(new URL(path, import.meta.url)));

for (const { id, input, expected } of vectors) {
  const output = JSON.parse(execFileSync(runner, [wasm], {
    input: JSON.stringify(input),
    encoding: 'utf8',
    timeout: 5_000,
  }));
  assert.deepEqual(output, { modelVersion, engineSource: 'soroban-local', ...expected }, id);
  console.log(`${id} ${output.status} ${output.score ?? '-'}`);
}
console.log(`${vectors.length}/${vectors.length} vectors passed on local Soroban WASM`);

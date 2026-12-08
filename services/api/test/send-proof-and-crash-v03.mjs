import { Pool } from 'pg';
import { blockchainConfig, createStellarProofAdapter } from '../src/blockchain-adapter-v03.mjs';
import { processProof } from '../src/blockchain-worker-v03.mjs';

// The smoke harness checks PostgreSQL after this worker is killed. The KILL
// happens after Stellar accepted the envelope and before processProof can finish.
const applicationId = process.argv[2];
const pool = new Pool({ connectionString: process.env.FINTRUST_SMOKE_RUNTIME_URL });
try {
  const config = blockchainConfig(process.env);
  if (config?.network !== 'testnet') throw new Error('Restart smoke requires Stellar Testnet.');
  const stellar = await createStellarProofAdapter(config, process.env);
  await processProof(pool, config, {
    ...stellar,
    prepare(proof) {
      if (proof.application_id !== applicationId) throw new Error('Unexpected proof selected by the smoke worker.');
      return stellar.prepare(proof);
    },
    async send(envelope, hash) {
      await stellar.send(envelope, hash);
      process.kill(process.pid, 'SIGKILL');
    }
  });
} finally {
  await pool.end();
}

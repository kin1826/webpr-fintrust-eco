import { createHash } from 'node:crypto';

export function blockchainConfig(env) {
  const mode = env.FINTRUST_BLOCKCHAIN_MODE ?? 'off';
  if (mode === 'off') return null;
  if (mode === 'mock') return { network: 'mock', contractId: 'mock-fintrust-proof-v1' };
  if (mode !== 'testnet') throw new Error('FINTRUST_BLOCKCHAIN_MODE must be off, mock or testnet.');
  const contractId = env.FINTRUST_STELLAR_CONTRACT_ID;
  if (!/^C[A-Z2-7]{55}$/.test(contractId ?? '')) throw new Error('FINTRUST_STELLAR_CONTRACT_ID must be a contract address.');
  return { network: 'testnet', contractId };
}

export function createMockProofAdapter() {
  const transactions = new Map();
  const records = new Map();
  const keyOf = proof => `${proof.proof_ref.toString('hex')}:${proof.proof_version}`;
  let ledger = 1;
  return {
    async prepare(proof) {
      const validFrom = Math.floor(Date.now() / 1000);
      const validUntil = validFrom + 90;
      const envelope = JSON.stringify([keyOf(proof), proof.digest.toString('hex'), validFrom]);
      return { hash: createHash('sha256').update(envelope).digest('hex'), envelope, validFrom, validUntil };
    },
    async send(envelope, hash) {
      if (transactions.has(hash)) return;
      const [key, digest] = JSON.parse(envelope);
      if (records.has(key) && records.get(key) !== digest) {
        transactions.set(hash, { status: 'FAILED' });
        return;
      }
      records.set(key, digest);
      transactions.set(hash, { status: 'SUCCESS', ledger: ledger++ });
    },
    async getTransaction(hash) {
      return transactions.get(hash) ?? {
        status: 'NOT_FOUND', latestCloseTime: Math.floor(Date.now() / 1000), oldestCloseTime: 1
      };
    },
    async read(proof) {
      const digest = records.get(keyOf(proof));
      return digest ? Buffer.from(digest, 'hex') : null;
    }
  };
}

export async function createStellarProofAdapter(config, env) {
  const { Account, BASE_FEE, Contract, Keypair, Networks, StrKey, TransactionBuilder, rpc, scValToNative, xdr }
    = await import('@stellar/stellar-sdk');
  if (!StrKey.isValidContract(config.contractId)) throw new Error('Invalid Stellar contract checksum.');
  let signer;
  try {
    signer = Keypair.fromSecret(env.FINTRUST_STELLAR_SIGNER_SECRET ?? '');
  } catch {
    throw new Error('FINTRUST_STELLAR_SIGNER_SECRET must be a valid Testnet signing key.');
  }
  const address = signer.publicKey();
  if (address !== env.FINTRUST_STELLAR_SIGNER_ADDRESS) {
    throw new Error('FINTRUST_STELLAR_SIGNER_ADDRESS must match the configured key.');
  }
  const endpoint = new URL(env.FINTRUST_STELLAR_RPC_URL ?? 'https://soroban-testnet.stellar.org');
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password) {
    throw new Error('Stellar RPC must use HTTPS with a credential-free URL.');
  }
  const server = new rpc.Server(endpoint.href, { timeout: 8000 });
  const contract = new Contract(config.contractId);
  const key = proof => [xdr.ScVal.scvBytes(proof.proof_ref), xdr.ScVal.scvU32(proof.proof_version)];
  const build = (source, operation, min, max) => new TransactionBuilder(source, {
    fee: BASE_FEE, networkPassphrase: Networks.TESTNET
  }).addOperation(operation).setTimebounds(min, max).build();

  return {
    async prepare(proof) {
      const network = await server.getNetwork();
      if (network.passphrase !== Networks.TESTNET) throw new Error('Stellar RPC network mismatch.');
      const source = await server.getAccount(address);
      const now = Math.floor(Date.now() / 1000);
      const validFrom = now - 10;
      const validUntil = now + 90;
      const unsigned = build(source, contract.call('record_proof', ...key(proof), xdr.ScVal.scvBytes(proof.digest)),
        validFrom, validUntil);
      const tx = await server.prepareTransaction(unsigned);
      tx.sign(signer);
      return { hash: Buffer.from(tx.hash()).toString('hex'), envelope: tx.toXDR(), validFrom, validUntil };
    },
    async send(envelope, expectedHash) {
      const tx = TransactionBuilder.fromXDR(envelope, Networks.TESTNET);
      const result = await server.sendTransaction(tx);
      if (result.hash !== expectedHash || !['PENDING', 'DUPLICATE'].includes(result.status)) {
        throw new Error('Stellar RPC did not accept the transaction.');
      }
    },
    async getTransaction(hash) {
      const result = await server.getTransaction(hash);
      return { status: result.status, ledger: result.ledger, latestCloseTime: Number(result.latestLedgerCloseTime),
        oldestCloseTime: Number(result.oldestLedgerCloseTime) };
    },
    async read(proof) {
      const now = Math.floor(Date.now() / 1000);
      const tx = build(new Account(address, '0'), contract.call('get_proof', ...key(proof)), now - 10, now + 90);
      const simulation = await server.simulateTransaction(tx);
      if (!rpc.Api.isSimulationSuccess(simulation) || rpc.Api.isSimulationRestore(simulation) || !simulation.result) {
        throw new Error('Stellar proof read simulation unavailable.');
      }
      const value = simulation.result.retval;
      if (value.type === 'scvVoid') return null;
      if (value.type !== 'scvBytes') throw new Error('Unrecognized Stellar proof.');
      const digest = scValToNative(value);
      if (digest.length !== 32) throw new Error('Unrecognized Stellar proof length.');
      return Buffer.from(digest);
    }
  };
}

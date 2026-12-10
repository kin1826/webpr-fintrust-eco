import { createHash } from 'node:crypto';
import { first, transaction } from './phase04-db.mjs';

export const bankSimulatorProvider = 'FINTRUST_BANK_SIMULATOR';
const operationTypes = new Set(['PAYOUT','PAYMENT','AUTOPAY_FEE']);
const scenarios = new Set(['SUCCESS','FAILED','UNKNOWN','INSUFFICIENT_FUNDS']);

function receipt(row) {
  const status = row.scenario==='UNKNOWN' ? 'SUCCESS' : row.scenario;
  return {
    provider: bankSimulatorProvider, providerKey: row.provider_key, status,
    providerReference: row.provider_reference, amountVnd: Number(row.amount_vnd),
    confirmedAt: status==='SUCCESS' ? row.recorded_at.toISOString() : null
  };
}

// The caller runs this provider operation outside its business transaction.
// On an ambiguous acknowledgement it can retry the same key or read it back.
export function createLendingBankSimulator(pool) {
  return {
    async submit({ providerKey, operation, accountRef, amountVnd, scenario = 'SUCCESS' }) {
      if (typeof providerKey!=='string' || providerKey.length<1 || providerKey.length>160
        || !operationTypes.has(operation) || typeof accountRef!=='string' || !/^[0-9a-f]{64}$/.test(accountRef)
        || !Number.isSafeInteger(amountVnd) || amountVnd<1 || !scenarios.has(scenario)
        || (operation==='PAYOUT' && scenario==='INSUFFICIENT_FUNDS')) {
        throw new TypeError('Invalid bank simulator request.');
      }
      const providerReference = 'FT-LENDING-SIM-'+createHash('sha256').update(providerKey).digest('hex');
      const row = await transaction(pool, async db => {
        await db.query(`INSERT INTO fintrust.lending_bank_simulator_operations
          (provider_key,operation,account_ref,amount_vnd,scenario,provider_reference)
          VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT (provider_key) DO NOTHING`,
        [providerKey,operation,accountRef,amountVnd,scenario,providerReference]);
        const recorded = await first(db,'SELECT * FROM fintrust.lending_bank_simulator_operations WHERE provider_key=$1',[providerKey]);
        if (recorded.operation!==operation || recorded.account_ref!==accountRef || Number(recorded.amount_vnd)!==amountVnd) {
          throw new Error('BANK_SIMULATOR_KEY_CONFLICT');
        }
        return recorded;
      });
      if (row.scenario==='UNKNOWN') {
        return { provider: bankSimulatorProvider, providerKey, status:'UNKNOWN',
          providerReference:null, amountVnd, confirmedAt:null };
      }
      return receipt(row);
    },
    async reconcile(providerKey) {
      const row = await first(pool,'SELECT * FROM fintrust.lending_bank_simulator_operations WHERE provider_key=$1',[providerKey]);
      return row ? receipt(row) : null;
    }
  };
}

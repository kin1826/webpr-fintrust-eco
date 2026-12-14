import { spawn } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { calculateFourFactor, currentScoreModel, normalizeFourFactorInput } from './score-engine-fts.mjs';

export const scoreModel = 'FTS-DEMO-5-V1';
const maxU64 = (1n << 64n) - 1n;
const invalidInput = () => { throw new Error('Invalid normalized score input'); };

function amount(value) {
  if (value === null) return null;
  if (!(typeof value === 'string' && /^(0|[1-9][0-9]{0,19})$/.test(value))
    && !(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)) invalidInput();
  const parsed = BigInt(value);
  if (parsed > maxU64) invalidInput();
  return parsed.toString();
}

export function normalizeScoreInput(input) {
  const { hasDebt, remainingDebtMonths } = input;
  if (hasDebt !== null && typeof hasDebt !== 'boolean') invalidInput();
  if (remainingDebtMonths !== null && (!Number.isSafeInteger(remainingDebtMonths)
    || remainingDebtMonths < 0 || remainingDebtMonths > 0xffffffff)) invalidInput();
  return {
    monthlyEssentialExpenseVnd: amount(input.monthlyEssentialExpenseVnd), hasDebt,
    outstandingDebtVnd: amount(input.outstandingDebtVnd), remainingDebtMonths,
    monthlyIncomeVnd: amount(input.monthlyIncomeVnd)
  };
}

const clamp = n => n < 0n ? 0n : n > 100n ? 100n : n;

export function scoreWithMonthlyPayment(income, essentials, payment) {
  const surplus = income - essentials - payment;
  const cash = surplus <= 0n ? 0n : clamp(surplus * 200n / income);
  const debtScore = clamp(100n - payment * 200n / income);
  return {
    status: 'READY',
    score: Number((7n * cash + 3n * debtScore + 5n) / 10n),
    components: { cashFlow: Number(cash), repaymentCapacity: Number(debtScore) }
  };
}

export function calculateLocally(input) {
  const data = normalizeScoreInput(input);
  if (Object.values(data).includes(null) || data.monthlyIncomeVnd === '0') return { status: 'INSUFFICIENT_DATA', score: null };
  const debt = BigInt(data.outstandingDebtVnd);
  const months = BigInt(data.remainingDebtMonths);
  if (data.hasDebt ? (debt === 0n || months === 0n) : (debt !== 0n || months !== 0n)) {
    return { status: 'INVALID_DEBT', score: null };
  }
  const payment = data.hasDebt ? (debt + months - 1n) / months : 0n;
  return scoreWithMonthlyPayment(BigInt(data.monthlyIncomeVnd),BigInt(data.monthlyEssentialExpenseVnd),payment);
}

function runSoroban(executable, wasm, input) {
  return new Promise((resolve, reject) => {
    const controller = new AbortController();
    const child = spawn(executable, [wasm], {
      env: {}, stdio: ['pipe', 'pipe', 'ignore'], signal: controller.signal
    });
    const timer = setTimeout(() => controller.abort(), 5000);
    let output = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      output += chunk;
      if (output.length > 4096) controller.abort();
    });
    child.stdin.on('error', reject);
    child.once('error', error => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('close', code => {
      clearTimeout(timer);
      if (code !== 0 || controller.signal.aborted) return reject(new Error('Score runner failed'));
      try { resolve(JSON.parse(output)); } catch (error) { reject(error); }
    });
    child.stdin.end(JSON.stringify(input) + '\n');
  });
}

export function createScoreEngine(env) {
  const engineSource = env.FINTRUST_SCORE_ENGINE || 'backend-local';
  if (engineSource === 'backend-local') {
    return { engineSource, calculate: async (input, model = scoreModel) =>
      model === currentScoreModel ? calculateFourFactor(input) : calculateLocally(input) };
  }
  const runner = env.FINTRUST_SCORE_RUNNER || '';
  const wasm = env.FINTRUST_SCORE_WASM || '';
  if (engineSource !== 'soroban-local' || !isAbsolute(runner) || !isAbsolute(wasm)) {
    throw new Error('Configure FINTRUST_SCORE_ENGINE and absolute FINTRUST_SCORE_RUNNER / FINTRUST_SCORE_WASM paths.');
  }
  return {
    engineSource,
    async calculate(input, model = scoreModel) {
      const fourFactor = model === currentScoreModel;
      const normalized = fourFactor ? normalizeFourFactorInput(input) : normalizeScoreInput(input);
      const result = await runSoroban(runner, wasm, fourFactor ? { ...normalized, modelVersion:model } : normalized);
      const expected = fourFactor ? calculateFourFactor(normalized) : calculateLocally(normalized);
      if (result?.engineSource !== engineSource || result.modelVersion !== model
        || result.status !== expected.status || result.score !== expected.score
        || (fourFactor && expected.components && ['repaymentCapacity','savings','reserve','incomeStability']
          .some(key => result.components?.[key] !== expected.components[key]))) {
        throw new Error('Soroban score result does not match the model');
      }
      // The versioned JS projection derives the components from the same
      // normalized inputs after checking the Soroban total.
      return expected;
    }
  };
}

import { renderReportPdf } from './report-pdf-v02.mjs';
import { scoreModel } from './score-engine-v04.mjs';

export const lendingReportTemplateVersion = 'lending-demo-report-v1';
const outcomeLabels = {
  CONTRACT_PASS: 'The contract evaluation passed the configured rules.',
  CONTRACT_FAIL: 'The contract evaluation flagged rules for FinTrust review.',
  FLOOR_NOT_MET: 'The FHS was below the package floor and the case went to FinTrust review.'
};
const ruleCodes = new Set([
  'FHS_FLOOR', 'CASH_FLOW', 'REPAYMENT_CAPACITY', 'SAVINGS', 'RESERVE', 'INCOME_STABILITY',
  'PROJECTED_OBLIGATION', 'ACTIVE_OVERDUE', 'LATE_HISTORY', 'AMOUNT', 'TERM'
]);
const componentNames = ['cashFlow', 'repaymentCapacity', 'savings', 'reserve', 'incomeStability'];
const isScore = value => Number.isInteger(value) && value >= 0 && value <= 100;
const isMoney = value => Number.isSafeInteger(value) && value >= 0;

function demoFacts(input) {
  const { amountVnd, termMonths, score, minFhs, outcome, reasonCodes } = input;
  if (input.source !== 'FINTRUST_SYNTHETIC_VN' || input.modelVersion !== scoreModel
    || !isMoney(amountVnd) || amountVnd === 0 || !Number.isSafeInteger(termMonths) || termMonths < 1
    || !isScore(score) || !isScore(minFhs) || !Object.hasOwn(outcomeLabels, outcome)
    || !Array.isArray(reasonCodes) || reasonCodes.some(code => !ruleCodes.has(code))) {
    throw new TypeError('Lending report requires a finalized synthetic assessment.');
  }
  const components = Object.fromEntries(componentNames.map(name => {
    const value = input.components?.[name] ?? null;
    if (value !== null && !isScore(value)) throw new TypeError('Invalid demo report component.');
    return [name, value];
  }));
  return {
    modelVersion: scoreModel, amountVnd, termMonths, score, minFhs, outcome, reasonCodes: [...new Set(reasonCodes)],
    components
  };
}

const summarySchema = {
  type: 'object', required: ['summary'], additionalProperties: false,
  properties: { summary: { type: 'string', maxLength: 220 } }
};

export function createLendingNarrative(env, fetchImpl = fetch) {
  const key = env.FINTRUST_LENDING_GEMINI_KEY;
  const model = env.FINTRUST_LENDING_GEMINI_MODEL;
  if ((key || model) && (!key || !/^gemini-[a-z0-9.-]+$/.test(model ?? ''))) {
    throw new Error('Configure FINTRUST_LENDING_GEMINI_KEY and FINTRUST_LENDING_GEMINI_MODEL together.');
  }
  return async input => {
    const facts = demoFacts(input);
    const fallback = { source: 'TEMPLATE_FALLBACK', narrativeModel: null,
      summary: outcomeLabels[facts.outcome], fallbackReason: 'UNCONFIGURED' };
    if (!key) return fallback;

    try {
      const response = await fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: 'Write one short Vietnamese sentence describing this synthetic assessment. Use the supplied outcome without recalculating it. Do not give a decision, quote numbers, infer identity, or recommend lending.' }] },
            contents: [{ parts: [{ text: JSON.stringify(facts) }] }],
            generationConfig: { responseMimeType: 'application/json', responseJsonSchema: summarySchema, maxOutputTokens: 512 }
          })
        }
      );
      if (!response.ok) return { ...fallback, fallbackReason: response.status === 429 ? 'RATE_LIMITED' : 'PROVIDER_ERROR' };
      const result = await response.json();
      const candidate = result.candidates?.[0];
      const parts = candidate?.content?.parts?.filter(part => !part.thought) ?? [];
      const payload = JSON.parse(parts.map(part => part.text ?? '').join(''));
      const summary = typeof payload?.summary === 'string' ? payload.summary.trim().replace(/\s+/gu, ' ') : '';
      if (candidate?.finishReason !== 'STOP' || Object.keys(payload ?? {}).length !== 1
        || summary.length === 0 || summary.length > 220 || /[\p{N}\p{Cc}]/u.test(summary)) {
        return { ...fallback, fallbackReason: 'INVALID_RESPONSE' };
      }
      return { source: 'GEMINI', narrativeModel: model, summary, fallbackReason: null };
    } catch (error) {
      const fallbackReason = error?.name === 'TimeoutError' ? 'TIMEOUT'
        : error instanceof SyntaxError ? 'INVALID_RESPONSE' : 'PROVIDER_ERROR';
      return { ...fallback, fallbackReason };
    }
  };
}

export function renderLendingReport({ assessment, narrative, audience, applicationId, versionNumber, generatedAt }) {
  if (audience !== 'ADMIN' && audience !== 'LENDER') throw new TypeError('Invalid lending report audience.');
  const facts = demoFacts(assessment);
  const amount = new Intl.NumberFormat('en-US').format(facts.amountVnd);
  const reference = {
    heading: 'APPLICATION',
    lines: [`Application: ${applicationId}`, `Report version: ${versionNumber}`,
      `Generated at (UTC): ${generatedAt.toISOString()}`, `Requested: ${amount} VND over ${facts.termMonths} months`]
  };
  const review = audience === 'ADMIN' ? {
    heading: 'FINTRUST REVIEW',
    lines: [
      `Model: ${facts.modelVersion}. FHS: ${facts.score}. Package floor: ${facts.minFhs}.`,
      `Cash flow: ${facts.components.cashFlow ?? 'unavailable'}. Repayment capacity: ${facts.components.repaymentCapacity ?? 'unavailable'}.`,
      outcomeLabels[facts.outcome],
      ...(facts.reasonCodes.length ? [`Rule flags: ${facts.reasonCodes.join(', ')}`] : [])
    ]
  } : {
    heading: 'LENDER REVIEW',
    lines: ['FinTrust has released this application for lender review.',
      'Use the authorized application workflow to continue.']
  };
  const sections = [reference, review];
  // Model-generated narrative is confined to Admin. The shared lender PDF
  // also serves assigned Staff, so it uses the scoped template only.
  if (audience === 'ADMIN') sections.push({ heading: 'NARRATIVE', lines: [narrative.summary] });
  return renderReportPdf({
    title: 'FinTrust | Simulated loan assessment',
    sections,
    footer: `FINTRUST DEMO | SYNTHETIC DATA | ${audience === 'ADMIN' ? narrative.source : 'TEMPLATE_FALLBACK'} | 1 / 1`
  });
}

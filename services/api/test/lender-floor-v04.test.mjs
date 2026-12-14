import assert from 'node:assert/strict';
import test from 'node:test';
import { confirmedFloor, createLenderFloorService, packageTerms } from '../src/lender-floor-v04.mjs';

const actor = { userId: 'owner-test', organizationId: 'organization-test' };
const terms = {
  name: 'Gói mẫu', minAmountVnd: 1_000_000, maxAmountVnd: 20_000_000, minTermMonths: 6, maxTermMonths: 24,
  annualInterestPct: 12, repaymentMethod: 'EQUAL_PRINCIPAL', productType: 'Tín chấp', conditions: 'Dữ liệu mẫu'
};
const env = {
  FINTRUST_FLOOR_AI_URL: 'https://example.invalid/v1/chat/completions',
  FINTRUST_FLOOR_AI_MODEL: 'test-model',
  FINTRUST_FLOOR_AI_KEY: 'test-key',
  FINTRUST_FLOOR_DEMO_FALLBACK: '1'
};
function pool(role = 'LENDER_OWNER') {
  return { connect: async () => ({
    release() {},
    async query(sql) {
      if (sql.includes('fintrust.organizations')) return { rows: [{ id: actor.organizationId, status: 'ACTIVE' }] };
      if (sql.includes('fintrust.members')) return { rows: [{ id: 'member-test', role }] };
      return { rows: [] };
    }
  }) };
}
const answer = content => Response.json({ choices: [{ message: { content: JSON.stringify(content) } }] });

test('sends only normalized package terms and validates the provider result', async () => {
  const service = createLenderFloorService(pool(), env, async (url, options) => {
    assert.equal(url.href, env.FINTRUST_FLOOR_AI_URL);
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, 'Bearer test-key');
    const body = JSON.parse(options.body);
    assert.deepEqual(JSON.parse(body.messages[1].content), terms);
    assert.ok(!options.body.includes(actor.userId));
    assert.ok(!options.body.includes(actor.organizationId));
    return answer({ suggestedMinFts: 70, reason: ' Hạn mức và kỳ hạn ' });
  });
  const result = await service.suggest(actor, { ...terms, name: '  Gói mẫu  ' });
  assert.equal(result.source, 'AI_PROVIDER');
  assert.equal(result.suggestedMinFts, 70);
  assert.equal(result.reason, 'Hạn mức và kỳ hạn');
  assert.equal(confirmedFloor({ minFts: 60, floorConfirmed: true, suggestionFingerprint: result.suggestionFingerprint }, packageTerms(terms)), 60);
});

test('rejects out-of-range or malformed provider results and leaves manual entry available', async () => {
  for (const result of [
    { suggestedMinFts: 101, reason: 'Lỗi' },
    { suggestedMinFts: 69.5, reason: 'Lỗi' },
    { suggestedMinFts: '60', reason: 'Lỗi' },
    { suggestedMinFts: 60, reason: '', extra: 'Lỗi' }
  ]) {
    const service = createLenderFloorService(pool(), env, async () => answer(result));
    await assert.rejects(service.suggest(actor, terms), { code: 'FTS_SUGGESTION_UNAVAILABLE' });
  }
  assert.equal(confirmedFloor({ minFts: 0, floorConfirmed: true }, packageTerms(terms)), 0);
});

test('staff cannot send package data and unconfigured demo fallback is clearly labeled', async () => {
  const staff = createLenderFloorService(pool('LENDER_STAFF'), env, async () => assert.fail('provider called for staff'));
  await assert.rejects(staff.suggest(actor, terms), { code: 'FORBIDDEN' });
  const demo = createLenderFloorService(pool(), { FINTRUST_FLOOR_DEMO_FALLBACK: '1' });
  assert.equal((await demo.suggest(actor, terms)).source, 'DEMO_FALLBACK');
});

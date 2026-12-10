import { createHash } from 'node:crypto';

function reference(value) {
  if (typeof value!=='string' || !/^[a-f0-9]{64}$/.test(value) || /^0+$/.test(value)) {
    throw new TypeError('Expected a nonzero opaque lending reference.');
  }
  return Buffer.from(value,'hex');
}

function uint64(value) {
  if (!(typeof value==='bigint' || Number.isSafeInteger(value) ||
    (typeof value==='string' && /^(0|[1-9][0-9]{0,19})$/.test(value)))) {
    throw new TypeError('Expected an unsigned 64-bit integer.');
  }
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64BE(BigInt(value));
  return bytes;
}

function hash(domain, pieces) {
  const digest = createHash('sha256').update(domain+'\0','ascii');
  for (const piece of pieces) digest.update(piece);
  return digest.digest('hex');
}

export function disbursementProof({ payoutRef, applicationRef, loanRef, actualAmountVnd, confirmedAt }) {
  const payout = reference(payoutRef);
  return {
    proofRef:hash('fintrust/proof/disbursement/ref/v1',[payout]),
    digest:hash('fintrust/proof/disbursement/digest/v1',[
      payout,reference(applicationRef),reference(loanRef),uint64(actualAmountVnd),uint64(confirmedAt)
    ])
  };
}

export function overdueDayProof({ installmentRef, loanRef, businessDay, overdueDays, overdueAmountVnd }) {
  if (typeof businessDay!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(businessDay)
    || new Date(businessDay+'T00:00:00.000Z').toISOString().slice(0,10)!==businessDay
    || !Number.isInteger(overdueDays) || overdueDays<1 || overdueDays>0xffffffff) {
    throw new TypeError('Expected a valid business date and positive number of overdue days.');
  }
  const installment = reference(installmentRef);
  const day = Buffer.from(businessDay,'ascii');
  const days = Buffer.alloc(4);
  days.writeUInt32BE(overdueDays);
  return {
    proofRef:hash('fintrust/proof/overdue-day/ref/v1',[installment,day]),
    digest:hash('fintrust/proof/overdue-day/digest/v1',[installment,reference(loanRef),day,days,uint64(overdueAmountVnd)])
  };
}

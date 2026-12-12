import { createHash, createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { AuthApiError } from './auth-v02.mjs';

const windowSeconds = 3600;
const expirySeconds = 300;
const resendSeconds = 60;

export async function inTransaction(pool, run) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export function createEmailAdapter(env, fetchImpl = fetch) {
  if (env.EMAIL_PROVIDER !== 'resend' || !env.EMAIL_FROM || !env.RESEND_API_KEY) return null;
  return {
    async send({ to, subject, message, html, id }) {
      const response = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': id },
        body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject, text: message, ...(html ? { html } : {}) }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error('Email provider declined delivery');
    },
  };
}

function unavailable() {
  return new AuthApiError(503, 'TEMPORARILY_UNAVAILABLE', 'Dịch vụ gửi mã email chưa sẵn sàng.');
}

export function createEmailOtp(pool, { secret, mail }) {
  const enabled = Boolean(mail && Buffer.byteLength(secret ?? '') >= 32);
  const hash = (id, account, code) => createHmac('sha256', secret)
    .update(JSON.stringify([id, account.userId, account.email, account.purpose, code])).digest();

  async function limit(client, account, action) {
    const scopes = [
      [`user:${account.userId}`, action === 'send' ? 5 : 15],
      [`email:${account.email}`, action === 'send' ? 5 : 15],
      [`ip:${account.ip || 'unknown'}`, action === 'send' ? 30 : 90],
    ].map(([value, max]) => ({ key: createHash('sha256').update(value).digest('hex'), max }))
      .sort((a, b) => a.key.localeCompare(b.key));
    // Lock all dimensions in deterministic order across processes.
    for (const { key } of scopes) {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`otp:${key}`]);
    }
    for (const { key, max } of scopes) {
      await client.query(`DELETE FROM fintrust.email_otp_limits
        WHERE scope=$1 AND happened_at < now()-make_interval(secs=>$2)`, [key, windowSeconds]);
      const { rows: [row] } = await client.query(`SELECT count(*)::int AS count FROM fintrust.email_otp_limits
        WHERE scope=$1 AND action=$2`, [key, action]);
      if (row.count >= max) return new AuthApiError(429, 'RATE_LIMITED', 'Bạn đã vượt giới hạn OTP. Vui lòng thử lại sau.');
    }
    await client.query(`INSERT INTO fintrust.email_otp_limits(scope,action)
      SELECT unnest($1::text[]),$2`, [scopes.map(({ key }) => key), action]);
    return null;
  }

  function latest(client, account) {
    return client.query(`SELECT *, created_at+make_interval(secs=>$4) AS resend_at
      FROM fintrust.email_otp_challenges WHERE user_id=$1 AND email=$2 AND purpose=$3
      ORDER BY created_at DESC,id DESC LIMIT 1`, [account.userId, account.email, account.purpose, resendSeconds])
      .then(({ rows }) => rows[0]);
  }

  return {
    enabled,
    assertEnabled() { if (!enabled) throw unavailable(); },
    async status(account) {
      const challenge = await latest(pool, account);
      return challenge && !challenge.invalidated_at && !challenge.consumed_at
        ? { expiresAt: challenge.expires_at, resendAt: challenge.resend_at } : null;
    },
    async send(account, checkAccount) {
      if (!enabled) throw unavailable();
      const prepared = await inTransaction(pool, async (client) => {
        const limited = await limit(client, account, 'send');
        if (limited) return { error: limited };
        await checkAccount(client);
        const current = await latest(client, account);
        if (current && !current.invalidated_at && Date.now() < +current.resend_at) {
          return { error: new AuthApiError(429, 'RATE_LIMITED', 'Vui lòng đợi 60 giây trước khi gửi mã mới.') };
        }
        await client.query(`UPDATE fintrust.email_otp_challenges SET invalidated_at=now()
          WHERE user_id=$1 AND purpose=$2 AND invalidated_at IS NULL AND consumed_at IS NULL`,
        [account.userId, account.purpose]);
        const id = randomUUID();
        let code;
        do {
          code = String(randomInt(1_000_000)).padStart(6, '0');
        } while (current && timingSafeEqual(current.digest, hash(current.id, account, code)));
        const { rows: [times] } = await client.query(`INSERT INTO fintrust.email_otp_challenges
          (id,user_id,email,purpose,digest,expires_at)
          VALUES($1,$2,$3,$4,$5,now()+make_interval(secs=>$6))
          RETURNING expires_at AS "expiresAt", created_at+make_interval(secs=>$7) AS "resendAt"`,
        [id, account.userId, account.email, account.purpose, hash(id, account, code), expirySeconds, resendSeconds]);
        return { id, code, times };
      });
      if (prepared.error) throw prepared.error;
      try {
        await mail.send({
          id: prepared.id, to: account.email, subject: 'FinTrust | Xác thực địa chỉ email',
          message: `Mã xác thực FinTrust: ${prepared.code}\nMã có hiệu lực trong 5 phút. Không chia sẻ mã này. Nếu bạn không yêu cầu, hãy bỏ qua email.`,
          html: `<div style="font:16px system-ui;color:#0f172a;max-width:520px;margin:auto">
            <strong style="font-size:24px;color:#047857">FinTrust</strong>
            <h1 style="font-size:22px">Xác thực địa chỉ email</h1>
            <p style="font-size:32px;font-weight:700;letter-spacing:0.25em">${prepared.code}</p>
            <p>Mã có hiệu lực trong 5 phút. Không chia sẻ mã này.</p>
            <p>Nếu bạn không yêu cầu, hãy bỏ qua email.</p>
          </div>`,
        });
      } catch {
        await pool.query('UPDATE fintrust.email_otp_challenges SET invalidated_at=now() WHERE id=$1 AND consumed_at IS NULL', [prepared.id]);
        throw unavailable();
      }
      return prepared.times;
    },
    async verify(account, code, checkAccount, onVerified) {
      if (!enabled) throw unavailable();
      if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
        throw new AuthApiError(422, 'VALIDATION', 'Nhập mã gồm 6 chữ số.');
      }
      const error = await inTransaction(pool, async (client) => {
        const limited = await limit(client, account, 'verify');
        if (limited) return limited;
        await checkAccount(client);
        const challenge = await latest(client, account);
        if (!challenge || challenge.consumed_at || challenge.invalidated_at || +challenge.expires_at <= Date.now()) {
          return new AuthApiError(422, 'VALIDATION', 'Mã OTP hết hiệu lực. Vui lòng yêu cầu mã mới.');
        }
        if (challenge.attempts >= 5) return new AuthApiError(429, 'RATE_LIMITED', 'Mã OTP đã vượt quá số lần thử.');
        if (!timingSafeEqual(challenge.digest, hash(challenge.id, account, code))) {
          await client.query('UPDATE fintrust.email_otp_challenges SET attempts=attempts+1 WHERE id=$1', [challenge.id]);
          return new AuthApiError(422, 'VALIDATION', 'Mã OTP không đúng.');
        }
        await client.query('UPDATE fintrust.email_otp_challenges SET consumed_at=now() WHERE id=$1', [challenge.id]);
        await onVerified(client, challenge.id);
        return null;
      });
      if (error) throw error;
    },
  };
}

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
const ID = /^[a-zA-Z0-9_-]{1,96}$/;
export function issueRelayTicket(key, admission, now = Date.now()) {
  if (!Buffer.isBuffer(key) || key.length !== 32 || !ID.test(admission.roomId) ||
      !['host', 'guest'].includes(admission.role)) throw new Error('Invalid relay admission');
  const body = Buffer.from(JSON.stringify({ roomId: admission.roomId, role: admission.role,
    exp: now + 10000, nonce: randomBytes(16).toString('hex') })).toString('base64url');
  return `${body}.${createHmac('sha256', key).update(body).digest('base64url')}`;
}
export function createRelayTicketVerifier(key, now = Date.now) {
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('Relay key must be 32 bytes');
  const used = new Map();
  return (token) => {
    if (typeof token !== 'string' || token.length > 1024) return null;
    const [body, signature, extra] = token.split('.');
    if (!body || !signature || extra !== undefined) return null;
    const expected = createHmac('sha256', key).update(body).digest();
    const supplied = Buffer.from(signature, 'base64url');
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
    let value; try { value = JSON.parse(Buffer.from(body, 'base64url')); } catch { return null; }
    const time = now();
    for (const [nonce, expiry] of used) if (expiry <= time) used.delete(nonce);
    if (!ID.test(value.roomId || '') || !['host', 'guest'].includes(value.role) ||
        !/^[a-f0-9]{32}$/.test(value.nonce || '') || !Number.isFinite(value.exp) ||
        value.exp <= time || value.exp > time + 10000 || used.has(value.nonce) || used.size >= 1024) return null;
    used.set(value.nonce, value.exp);
    return { roomId: value.roomId, role: value.role };
  };
}

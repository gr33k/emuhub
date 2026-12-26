import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { issueRelayTicket, createRelayTicketVerifier } from './relay-ticket.mjs';
test('private relay admissions are signed, short-lived and single-use', () => {
  const key = randomBytes(32); let now = 1000;
  const verify = createRelayTicketVerifier(key, () => now);
  const ticket = issueRelayTicket(key, { roomId: 'room-one', role: 'host' }, now);
  assert.deepEqual(verify(ticket), { roomId: 'room-one', role: 'host' });
  assert.equal(verify(ticket), null);
  const expired = issueRelayTicket(key, { roomId: 'room-one', role: 'guest' }, now);
  now += 10001; assert.equal(verify(expired), null);
});
test('tampered, unsigned, oversized and wrong-key tickets are denied', () => {
  const key = randomBytes(32); const verify = createRelayTicketVerifier(key);
  const ticket = issueRelayTicket(randomBytes(32), { roomId: 'room', role: 'guest' });
  for (const value of [ticket, '', 'unsigned', 'x'.repeat(1025), 'e30.e30', null]) assert.equal(verify(value), null);
});

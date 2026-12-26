import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { shouldAutoLaunch, showJoinNotice } from './join-flow.mjs';
import { playerAvatar } from './avatar.mjs';

test('guest launches automatically only after approval and host connection, once', () => {
  const ready = { role: 'guest', participantId: 'approved', session: 'connected', booted: false, starting: false, stopped: false };
  assert.equal(shouldAutoLaunch(ready), true);
  for (const override of [{ role: 'host' }, { participantId: '' }, { session: '' }, { booted: true }, { starting: true }, { stopped: true }]) assert.equal(shouldAutoLaunch({ ...ready, ...override }), false);
});
test('join notice is obvious without taking focus or pausing gameplay, and supports direct approval', async () => {
  const dom = new JSDOM('<div id="game" tabindex="0"></div>'); const doc = dom.window.document;
  doc.getElementById('game').focus(); let decision;
  showJoinNotice(doc, [{ id: 'one', name: 'Guest' }], async (...args) => { decision = args; });
  assert.equal(doc.activeElement.id, 'game'); assert.match(doc.getElementById('np-join-notice').textContent, /Guest wants to join/);
  doc.querySelector('button').click(); await Promise.resolve(); assert.deepEqual(decision, ['one', true]);
  showJoinNotice(doc, [], () => {}); assert.equal(doc.getElementById('np-join-notice'), null); dom.window.close();
});
test('photos are same-origin only; fallback avatars are stable, varied and never HTML from names', () => {
  const dom = new JSDOM(); const doc = dom.window.document;
  const first = playerAvatar(doc, { name: 'Alice' }).outerHTML;
  assert.equal(playerAvatar(doc, { name: 'Alice' }).outerHTML, first);
  assert.notEqual(playerAvatar(doc, { name: 'Bob' }).outerHTML, first);
  assert.equal(playerAvatar(doc, { name: '<script>bad</script>', avatarUrl: 'https://tracking.invalid/pixel' }).querySelector('img'), null);
  const avatar = playerAvatar(doc, { avatarUrl: '/api/remote/avatar/registered-user' });
  assert.ok(avatar.querySelector('img')); avatar.querySelector('img').dispatchEvent(new dom.window.Event('error'));
  assert.equal(avatar.querySelectorAll('i').length, 25); assert.equal(avatar.querySelector('img'), null); dom.window.close();
});

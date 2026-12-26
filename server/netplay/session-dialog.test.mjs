import { test } from 'node:test';
import assert from 'node:assert/strict';
import { confirmSessionAction } from './session-dialog.mjs';

function fixture() {
  const elements = Object.fromEntries(['h2', 'p', '.muted', '#accept', '#cancel'].map(key =>
    [key, { textContent: '', hidden: false, focus() { this.focused = true; } }]));
  const dialog = new EventTarget();
  Object.assign(dialog, {
    querySelector: key => elements[key],
    showModal() { this.open = true; },
    close(value = '') { this.returnValue = value; this.open = false; this.dispatchEvent(new Event('close')); },
  });
  return { dialog, elements };
}

test('ending a room uses a nonblocking dialog and defaults focus to cancel', async () => {
  const { dialog, elements } = fixture();
  const result = confirmSessionAction(dialog, 'end');
  assert.equal(dialog.open, true);
  assert.equal(elements['h2'].textContent, 'End this room?');
  assert.equal(elements['.muted'].hidden, true);
  assert.equal(elements['#cancel'].focused, true);
  let callbackRan = false;
  await Promise.resolve().then(() => { callbackRan = true; });
  assert.equal(callbackRan, true);
  elements['#cancel'].onclick();
  assert.equal(await result, false);
  assert.equal(elements['#accept'].onclick, null);
});

test('confirmation is explicit and reusing the dialog restores the restart warning', async () => {
  const { dialog, elements } = fixture();
  const ending = confirmSessionAction(dialog, 'end');
  elements['#accept'].onclick();
  assert.equal(await ending, true);
  const starting = confirmSessionAction(dialog);
  assert.equal(dialog.returnValue, '');
  assert.equal(elements['.muted'].hidden, false);
  assert.match(elements.p.textContent, /core restart/);
  assert.equal(elements['#accept'].textContent, 'Start Netplay');
  dialog.close();
  assert.equal(await starting, false);
});

test('guest exit warns without ending the host room', async () => {
  const { dialog, elements } = fixture();
  const leaving = confirmSessionAction(dialog, 'leave');
  assert.match(elements['h2'].textContent, /Leave/i);
  elements['#cancel'].onclick(); assert.equal(await leaving, false);
});

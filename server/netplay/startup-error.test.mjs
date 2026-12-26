import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOptionalUpdateFailure } from './startup-error.mjs';
test('only the optional runtime update-check rejection is nonfatal', () => {
  const error = new TypeError('Failed to fetch');
  error.stack = 'TypeError: Failed to fetch\n at EmulatorJS.checkForUpdates (runtime/src/emulator.js:181:9)';
  assert.equal(isOptionalUpdateFailure(error), true);
  assert.equal(isOptionalUpdateFailure(new TypeError('Failed to fetch')), false);
  assert.equal(isOptionalUpdateFailure(new WebAssembly.RuntimeError('unreachable')), false);
  assert.equal(isOptionalUpdateFailure(new Error('Game download failed')), false);
});

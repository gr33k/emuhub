import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..');
const playerSource = readFileSync(resolve(root, 'public', 'emulator-player.html'), 'utf8');

function neocdLaneBlock() {
  const start = playerSource.indexOf("        neocd: Object.freeze({");
  assert.notEqual(start, -1, 'missing Neo Geo CD launch lane');
  const end = playerSource.indexOf('\n        }),', start);
  assert.notEqual(end, -1, 'unterminated Neo Geo CD launch lane');
  return playerSource.slice(start, end);
}

test('Neo Geo CD owns an isolated path-based shader sublane', () => {
  const block = neocdLaneBlock();
  assert.match(block, /coreIds: \['neocd', 'neocd-ra-casual'\]/);
  assert.match(block, /preferPathShaderCommand: true/);
  assert.match(block, /runtimeShaderAliasWrite: true/);
  assert.match(block, /runtimeRetroArchShaderKeeper: true/);
  assert.match(block, /runtimeShaderRetoggle: true/);
  assert.match(block, /quietRuntimeShaderStartup: true/);
});

test('path shader bridge stays policy-gated instead of becoming a global core mutation', () => {
  assert.match(
    playerSource,
    /if \(launchLanePolicy\?\.preferPathShaderCommand && typeof module\._cmd_set_shader === 'function'\)/,
  );
});

test('slow Neo Geo CD construction keeps a core-scoped shader bridge poll alive', () => {
  const scheduleStart = playerSource.indexOf('function scheduleRuntimeShaderCommandBridge(');
  const scheduleEnd = playerSource.indexOf('function scheduleBlueMsxLateShaderKick(', scheduleStart);
  assert.ok(scheduleStart >= 0 && scheduleEnd > scheduleStart);
  const scheduler = playerSource.slice(scheduleStart, scheduleEnd);
  assert.match(scheduler, /if \(!launchLanePolicy\?\.preferPathShaderCommand\) return/);
  assert.match(scheduler, /__emuhubRuntimeShaderBridgePoll:\$\{systemId\}/);
  assert.match(scheduler, /Date\.now\(\) - startedAt > 120000/);
  assert.match(scheduler, /applyRuntimeShaderSelection\(selectedShader/);
});

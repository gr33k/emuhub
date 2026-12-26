import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const serverSource = fs.readFileSync(new URL('./server.js', import.meta.url), 'utf8');
const saveSyncSource = fs.readFileSync(new URL('./save-sync.js', import.meta.url), 'utf8');
const playerSource = fs.readFileSync(new URL('../public/emulator-player.html', import.meta.url), 'utf8');
const curationSource = fs.readFileSync(new URL('../scripts/curate_vic20_collection.py', import.meta.url), 'utf8');

test('VIC-20 scanner admits real media and rejects cleanup scripts', () => {
  assert.match(serverSource, /vic20:\s+new Set\(\['\.zip', '\.crt', '\.prg', '\.d64', '\.t64', '\.tap'\]\)/);
  assert.doesNotMatch(serverSource, /vic20:\s+new Set\([^\n]*'\.py'/);
});

test('VIC-20 has an isolated state-cloud target', () => {
  assert.match(saveSyncSource, /vic20:\s+Object\.freeze\(\{\s+cores:\s+Object\.freeze\(\['vice_xvic'\]\),\s+extension:\s+'\.state'/s);
});

test('VIC-20 input modes isolate native keyboard passthrough from RetroPad', () => {
  assert.match(playerSource, /systemId === 'vic20'[\s\S]*vice_physical_keyboard_pass_through:\s+requestedKeyboardMode === 'raw' \? 'enabled' : 'disabled'/);
});

test('VIC-20 curation emits real generic CRT containers and quarantines originals', () => {
  assert.match(curationSource, /CRT_SIGNATURE = b"VIC20 CARTRIDGE "/);
  assert.match(curationSource, /GENERIC_CARTRIDGE_TYPE = 0/);
  assert.match(curationSource, /_quarantine_vic20_precuration_/);
  assert.match(curationSource, /ambiguous raw cartridge size/);
});

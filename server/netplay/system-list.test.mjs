import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { summarizeNetplaySystems } from './system-list.mjs';

test('lists non-beta web systems without claiming unsupported games are hostable', () => {
  const systems = summarizeNetplaySystems([
    { id: 'main', name: 'Main', gameCount: 10 },
    { id: 'atari2600', name: 'Atari 2600', gameCount: 602 },
    { id: 'lynx', name: 'Atari Lynx', gameCount: 184 },
    { id: 'n64', name: 'Nintendo 64', gameCount: 288 },
    { id: 'snes', name: 'Super Nintendo', gameCount: 813 },
    { id: 'segaMD', name: 'Sega Genesis', gameCount: 816 },
    { id: 'gamecube', name: 'GameCube', gameCount: 50 },
    { id: 'wii', name: 'Wii', gameCount: 50 },
    { id: 'empty', name: 'Empty', gameCount: 0 },
  ], [
    { systemId: 'atari2600', available: true },
    { systemId: 'lynx', available: true },
    { systemId: 'snes', available: true },
    { systemId: 'snes', available: false },
  ]);
  assert.deepEqual(systems.map(system => system.id), ['atari2600', 'lynx', 'n64', 'segaMD', 'snes']);
  assert.equal(systems.find(system => system.id === 'atari2600').netplayGameCount, 1);
  assert.equal(systems.find(system => system.id === 'lynx').netplayGameCount, 1);
  assert.equal(systems.find(system => system.id === 'snes').netplayGameCount, 1);
  assert.equal(systems.find(system => system.id === 'n64').netplayGameCount, 0);
  assert.match(systems.find(system => system.id === 'n64').unavailableReason, /Streamed-host/);
});

test('Netplay beta exclusions match the web system registry', () => {
  const source = fs.readFileSync(new URL('../../src/config/systems.ts', import.meta.url), 'utf8');
  const beta = [...source.matchAll(/^  (\w+): \{([\s\S]*?)^  \},/gm)]
    .filter(match => match[2].includes("releaseStatus: 'beta'"))
    .map(match => match[1]);
  const visible = summarizeNetplaySystems(beta.map(id => ({ id, gameCount: 1 })), []);
  assert.deepEqual(visible, []);
  assert.deepEqual(beta.sort(), [
    'dreamcast', 'gamecube', 'ps2', 'ps3', 'psp', 'switch',
    'vita', 'wii', 'wiiu', 'xbox', 'xbox360',
  ]);
});

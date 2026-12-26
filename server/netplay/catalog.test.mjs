import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadCatalog } from './catalog.mjs';

for (const [core, systemId, gameFile] of [
  ['nestopia', 'nes', 'game.nes'],
  ['fceumm', 'nes', 'game.nes'],
  ['mame2003_plus', 'arcade', 'game.zip'],
  ['fbneo', 'arcade', 'game.zip'],
  ['fbneo', 'neogeoaes', 'game.zip'],
  ['snes9x', 'snes', 'game.sfc'],
  ['snes9x', 'snes', 'game.smc'],
  ['genesis_plus_gx', 'segaMD', 'game.md'],
  ['genesis_plus_gx', 'segaMS', 'game.sms'],
  ['genesis_plus_gx', 'segaGG', 'game.gg'],
  ['genesis_plus_gx', 'segaSG', 'game.sg'],
  ['genesis_plus_gx', 'segaCD', 'game.chd'],
  ['picodrive', 'sega32x', 'game.32x'],
  ['stella2014', 'atari2600', 'game.a26'],
  ['stella2014', 'atari2600', 'game.bin'],
  ['stella2014', 'atari2600', 'game.zip'],
  ['beetle_vb', 'vb', 'game.vb'],
  ['beetle_vb', 'vb', 'game.vboy'],
  ['beetle_vb', 'vb', 'game.bin'],
  ['virtualjaguar', 'jaguar', 'game.jag'],
  ['virtualjaguar', 'jaguar', 'game.j64'],
  ['virtualjaguar', 'jaguar', 'game.zip'],
  ['mednafen_ngp', 'ngp', 'game.ngp'],
  ['mednafen_ngp', 'ngp', 'game.ngc'],
  ['mednafen_pce_fast', 'pce', 'game.pce'],
  ['mednafen_supergrafx', 'supergrafx', 'game.zip'],
  ['mednafen_supergrafx', 'supergrafx', 'game.sgx'],
  ['gearcoleco', 'colecovision', 'game.col'],
  ['handy', 'lynx', 'game.lnx'],
  ['gambatte', 'gb', 'game.gb'],
  ['gambatte', 'gbc', 'game.gbc'],
]) {
  test(`catalog accepts ${systemId} ${core} ${gameFile}`, t => {
    const data = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-netplay-catalog-'));
    t.after(() => fs.rmSync(data, { recursive: true, force: true }));
    const id = `${systemId}-test`;
    const root = path.join(data, 'netplay/candidates', id);
    fs.mkdirSync(root, { recursive: true });
    const manifest = { id, core, systemId, gameId: 'game', title: 'Game', sourceFile: gameFile,
      gameFile, compatibility: 'a'.repeat(64), files: { 'core.data': { sha256: 'b'.repeat(64), bytes: 1 } } };
    if (systemId === 'segaCD') {
      manifest.biosFile = 'bios_CD_U.bin';
      manifest.files[manifest.biosFile] = { sha256: 'c'.repeat(64), bytes: 131072 };
    }
    if (systemId === 'neogeoaes') {
      manifest.biosFile = 'neogeo.zip';
      manifest.files[manifest.biosFile] = { sha256: 'c'.repeat(64), bytes: 1862445 };
    }
    fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify(manifest));
    assert.equal(loadCatalog(data, { candidateId: id }).initial.candidate.core, core);
  });
}

test('catalog refuses a cross-system core or unsupported game format', t => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-netplay-catalog-'));
  t.after(() => fs.rmSync(data, { recursive: true, force: true }));
  const root = path.join(data, 'netplay/candidates', 'bad');
  fs.mkdirSync(root, { recursive: true });
  const manifest = { id: 'bad', core: 'snes9x', systemId: 'segaMD', gameId: 'game', title: 'Game',
    sourceFile: 'game.md', gameFile: 'game.md', compatibility: 'a'.repeat(64),
    files: { 'core.data': { sha256: 'b'.repeat(64), bytes: 1 } } };
  fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify(manifest));
  assert.throws(() => loadCatalog(data, { candidateId: 'bad' }), /Invalid candidate/);
  manifest.core = 'genesis_plus_gx'; manifest.gameFile = 'game.zip';
  fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify(manifest));
  assert.throws(() => loadCatalog(data, { candidateId: 'bad' }), /Invalid candidate/);
});

test('Neo Geo Netplay requires a pinned BIOS and FBNeo', t => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-netplay-neogeo-'));
  t.after(() => fs.rmSync(data, { recursive: true, force: true }));
  const id = 'neogeoaes-test';
  const root = path.join(data, 'netplay/candidates', id);
  fs.mkdirSync(root, { recursive: true });
  const candidate = { id, core: 'fbneo', systemId: 'neogeoaes', gameId: 'game',
    title: 'Game', sourceFile: 'game.zip', gameFile: 'game.zip', compatibility: 'a'.repeat(64),
    files: { 'core.data': { sha256: 'b'.repeat(64), bytes: 1 } } };
  const write = () => fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify(candidate));
  write();
  assert.throws(() => loadCatalog(data, { candidateId: id }), /Invalid candidate/);
  candidate.biosFile = 'neogeo.zip';
  candidate.files['neogeo.zip'] = { sha256: 'c'.repeat(64), bytes: 1862445 };
  write();
  assert.equal(loadCatalog(data, { candidateId: id }).initial.candidate.systemId, 'neogeoaes');
  candidate.core = 'mame2003_plus';
  write();
  assert.throws(() => loadCatalog(data, { candidateId: id }), /Invalid candidate/);
});

test('ColecoVision BIOS metadata is pinned and cannot name another asset', t => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-netplay-bios-'));
  t.after(() => fs.rmSync(data, { recursive: true, force: true }));
  const id = 'colecovision-test';
  const root = path.join(data, 'netplay/candidates', id);
  fs.mkdirSync(root, { recursive: true });
  const candidate = { id, core: 'gearcoleco', systemId: 'colecovision', gameId: 'game',
    title: 'Game', sourceFile: 'game.col', gameFile: 'game.col', compatibility: 'a'.repeat(64),
    biosFile: '../private.rom', files: { 'core.data': { sha256: 'b'.repeat(64), bytes: 1 } } };
  const write = () => fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify(candidate));
  write();
  assert.throws(() => loadCatalog(data, { candidateId: id }), /Invalid candidate/);
  candidate.biosFile = 'colecovision.rom';
  candidate.files['colecovision.rom'] = { sha256: 'c'.repeat(64), bytes: 8192 };
  write();
  assert.equal(loadCatalog(data, { candidateId: id }).initial.candidate.biosFile, 'colecovision.rom');
  candidate.files['colecovision.rom'].bytes = 8191;
  write();
  assert.throws(() => loadCatalog(data, { candidateId: id }), /Invalid candidate/);
});

test('Sega CD requires an exact pinned region BIOS', t => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-netplay-segacd-'));
  t.after(() => fs.rmSync(data, { recursive: true, force: true }));
  const id = 'segaCD-test';
  const root = path.join(data, 'netplay/candidates', id);
  fs.mkdirSync(root, { recursive: true });
  const candidate = { id, core: 'genesis_plus_gx', systemId: 'segaCD', gameId: 'game',
    title: 'Game', sourceFile: 'game.chd', gameFile: 'game.chd', compatibility: 'a'.repeat(64),
    files: { 'core.data': { sha256: 'b'.repeat(64), bytes: 1 } } };
  const write = () => fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify(candidate));
  write();
  assert.throws(() => loadCatalog(data, { candidateId: id }), /Invalid candidate/);
  candidate.biosFile = 'bios_CD_U.bin';
  candidate.files[candidate.biosFile] = { sha256: 'c'.repeat(64), bytes: 131072 };
  write();
  assert.equal(loadCatalog(data, { candidateId: id }).initial.candidate.biosFile, 'bios_CD_U.bin');
  candidate.biosFile = '../bios_CD_U.bin';
  write();
  assert.throws(() => loadCatalog(data, { candidateId: id }), /Invalid candidate/);
});

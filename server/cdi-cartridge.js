'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const execFile = require('node:util').promisify(require('node:child_process').execFile);

const cartridge = Object.freeze({
  filename: 'vmpega.rom', description: 'Digital Video Cartridge (MPEG-1)',
  required: false, size: 262144, md5: '53ba3bf7443187a657baa272d01d3771',
});

// Build a runtime copy only. The original archive is the fallback, including
// for existing custom sets that already include a cartridge.
async function withCartridge(archive, rom, pack) {
  if (!archive || !rom) return null;
  try {
    const stat = fs.lstatSync(rom);
    const player = fs.lstatSync(archive);
    if (!stat.isFile() || stat.size !== cartridge.size || !player.isFile() || player.size > 4194304) return null;
    const bytes = fs.readFileSync(rom);
    if (bytes.length !== cartridge.size ||
        crypto.createHash('sha256').update(bytes).digest('hex') !==
        '4aed8f33a557cec13f4267acfd9f969eafd9cccf6270f16f389a16e89eb5c6f6') return null;
    return await packPlayer(archive, bytes, pack);
  } catch {
    return null;
  }
}

async function packPlayer(archive, bytes, pack) {
    const listing = await execFile('unzip', ['-Z1', archive], { maxBuffer: 4096, timeout: 2000 });
    const names = listing.stdout.trimEnd().split(/\r?\n/);
    if (names.length > 12 || names.some(name => !/^[a-z0-9][a-z0-9._-]{0,150}$/i.test(name))) return null;
    const lower = new Set(names.map(name => name.toLowerCase()));
    if (lower.size !== names.length || lower.has(cartridge.filename)
        || !(lower.has('cdi200.rom') || lower.has('cdi220b.rom'))) return null;
    const entries = [];
    for (const name of names) {
      const { stdout } = await execFile('unzip', ['-p', archive, name],
        { maxBuffer: 1048576, timeout: 2000, encoding: 'buffer' });
      if (!stdout.length) return null;
      entries.push({ name, data: stdout });
    }
    return pack([...entries, { name: cartridge.filename, data: bytes }]);
}


// Edition-specific MPEG-1 program streams. A sequel, soundtrack or different
// region must not inherit a match simply because it shares part of a title.
const mpegDiscs = new Map([
  ['7th Guest, The (Europe) (Disc 1) (The Game)', 'pal'],
  ['The 7th Guest (Europe) (Disc 1) (The Game)', 'pal'],
  ['Black Rain (USA) (Disc 1)', 'ntsc'],
  ['BrainDead 13 (Europe)', 'pal'],
  ['Chaos Control (USA)', 'ntsc'],
  ["Dragon's Lair (USA)", 'ntsc'],
  ["Dragon's Lair II - Time Warp (USA)", 'ntsc'],
  ['Hanna-Barbera Cartoon Carnival (USA, Europe)', 'ntsc'],
  ['Litil Divil (USA)', 'ntsc'],
  ['Thunder in Paradise (USA) (Disc 1) (The Game)', 'ntsc'],
].map(([name, region]) => [name.toLowerCase(), region]));

// This build is separate from the updater's stock and custom cores. Never
// replace a local installation, or serve a corrupted release asset.
const runtime = path.join(__dirname, 'same_cdi-legacy-wasm.data');
const runtimeHash = '40e8fcc29c3c47bdee93695c59a90aa74cc97c3fbd33ea17d3c97c74e029d318';
const originals = {
  'same_cdi-legacy-wasm.data': '818d90267a673070f54f7e019d4c1e7dafb5bb4ec425c89218710edd7d3dada6',
  'same_cdi-wasm.data': 'ecaab54bb61a05bcf02e240f3aca4d8b4b3a5085911225822347ee0daf3a9d91',
};
const hashes = new Map();
function digest(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isFile() || stat.size > 8 * 1024 * 1024) return false;
  const key = [stat.dev, stat.ino, stat.size, stat.ctimeMs, stat.mtimeMs].join(':');
  if (hashes.get(file)?.key !== key) {
    hashes.set(file, { key, value: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') });
  }
  return hashes.get(file).value;
}

function canUseRuntime(coresDir, read = digest) {
  try {
    return read(runtime) === runtimeHash && Object.entries(originals).every(([name, hash]) => {
      const local = read(path.join(coresDir, name));
      return local === null || local === hash;
    });
  } catch {
    return false;
  }
}

function catalog(items, coresDir) {
  const result = { ...items };
  for (const [key, item] of Object.entries(items || {})) {
    if (item?.type !== 'game') continue;
    const game = { ...item };
    delete game.cdi_mpeg_region;
    delete game.cdi_mpeg_web;
    const source = String(item.source_file || key).split(/[\\/]/).pop().replace(/\.(7z|zip|chd|iso)$/i, '');
    const region = mpegDiscs.get(source.trim().toLowerCase());
    if (region) game.cdi_mpeg_region = region;
    if (region && coresDir && canUseRuntime(coresDir)) game.cdi_mpeg_web = true;
    result[key] = game;
  }
  return result;
}

module.exports = { cartridge, withCartridge, packPlayer, catalog, canUseRuntime, runtime, runtimeHash };

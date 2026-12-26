import fs from 'node:fs';
import path from 'node:path';
import { RoomError } from './rooms.mjs';

const ID = /^[a-zA-Z0-9_-]{1,96}$/;
const coreSystems = new Map([
  ['fceumm', 'nes'],
  ['nestopia', 'nes'],
  ['mame2003_plus', 'arcade'],
  ['fbneo', new Set(['arcade', 'neogeoaes'])],
  ['snes9x', 'snes'],
  ['genesis_plus_gx', new Set(['segaMD', 'segaMS', 'segaGG', 'segaSG', 'segaCD'])],
  ['picodrive', 'sega32x'],
  ['stella2014', 'atari2600'],
  ['beetle_vb', 'vb'],
  ['virtualjaguar', 'jaguar'],
  ['mednafen_ngp', 'ngp'],
  ['mednafen_pce_fast', 'pce'],
  ['mednafen_supergrafx', 'supergrafx'],
  ['gearcoleco', 'colecovision'],
  ['handy', 'lynx'],
  ['gambatte', new Set(['gb', 'gbc'])],
]);
const gameExtensions = new Map([
  ['nes', new Set(['nes'])],
  ['arcade', new Set(['zip'])],
  ['neogeoaes', new Set(['zip'])],
  ['snes', new Set(['sfc', 'smc'])],
  ['segaMD', new Set(['md', 'gen', 'bin', 'smd'])],
  ['segaMS', new Set(['sms'])],
  ['segaGG', new Set(['gg'])],
  ['segaSG', new Set(['sg'])],
  ['segaCD', new Set(['chd'])],
  ['sega32x', new Set(['32x'])],
  ['atari2600', new Set(['a26', 'bin', 'zip'])],
  ['vb', new Set(['vb', 'vboy', 'bin'])],
  ['jaguar', new Set(['jag', 'j64', 'zip'])],
  ['ngp', new Set(['ngp', 'ngc'])],
  ['pce', new Set(['pce'])],
  ['supergrafx', new Set(['pce', 'sgx', 'zip'])],
  ['colecovision', new Set(['col'])],
  ['lynx', new Set(['lnx'])],
  ['gb', new Set(['gb'])],
  ['gbc', new Set(['gbc'])],
]);
const coreSupportsSystem = (core, systemId) => {
  const systems = coreSystems.get(core);
  return typeof systems === 'string' ? systems === systemId : systems?.has(systemId) ?? false;
};
const validGameFile = (systemId, file) => typeof file === 'string' &&
  /^[^/\\]+\.[A-Za-z0-9]+$/.test(file) &&
  gameExtensions.get(systemId)?.has(file.slice(file.lastIndexOf('.') + 1).toLowerCase());
export function loadCatalog(dataDir, config) {
  const base = path.join(dataDir, 'netplay/candidates');
  const read = (file, limit) => {
    if (fs.statSync(file).size > limit) throw new Error('Catalog size limit');
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  };
  const cache = new Map();
  let entries;
  if (config.catalogId) {
    if (!ID.test(config.catalogId)) throw new Error('Invalid catalog');
    entries = read(path.join(dataDir, 'netplay/catalogs', `${config.catalogId}.json`), 2 * 1024 * 1024).games;
    if (!Array.isArray(entries) || !entries.length || entries.length > 8192) throw new Error('Catalog game limit');
    const seen = new Set();
    for (const item of entries) {
      if (!ID.test(item.id) || seen.has(item.id) || !coreSupportsSystem(item.core, item.systemId) || !item.sourceFile ||
          (item.available !== undefined && typeof item.available !== 'boolean') ||
          ['title', 'gameId', 'sourceFile'].some(key => typeof item[key] !== 'string' || item[key].length > 256)) throw new Error('Invalid catalog entry');
      seen.add(item.id);
    }
  }
  function get(id) {
    if (!ID.test(id || '') || (entries ? !entries.some(item => item.id === id) : id !== config.candidateId)) {
      throw new RoomError('GAME_UNAVAILABLE', 'This game is not available for Netplay yet.', 404);
    }
    if (entries?.find(item => item.id === id)?.available === false) {
      throw new RoomError('GAME_UNAVAILABLE', 'This game needs hard-drive Netplay support.', 404);
    }
    if (cache.has(id)) return cache.get(id);
    const root = path.join(base, id);
    const candidate = read(path.join(root, 'manifest.json'), 4 * 1024 * 1024);
    candidate.core ||= 'fceumm'; candidate.gameFile ||= 'game.nes';
    const biosSpec = candidate.systemId === 'neogeoaes' && candidate.core === 'fbneo'
      ? { name: 'neogeo.zip', minBytes: 1, maxBytes: 16 * 1024 * 1024 }
      : candidate.systemId === 'colecovision' && candidate.core === 'gearcoleco'
      ? { name: 'colecovision.rom', bytes: 8192 }
      : candidate.systemId === 'segaCD' && candidate.core === 'genesis_plus_gx'
        ? { name: 'bios_CD_U.bin', bytes: 131072 } : null;
    const validBios = candidate.biosFile === undefined
      ? candidate.systemId !== 'segaCD' && candidate.systemId !== 'neogeoaes'
      : biosSpec?.name === candidate.biosFile &&
        (biosSpec.bytes !== undefined
          ? candidate.files?.[candidate.biosFile]?.bytes === biosSpec.bytes
          : Number.isSafeInteger(candidate.files?.[candidate.biosFile]?.bytes)
            && candidate.files[candidate.biosFile].bytes >= biosSpec.minBytes
            && candidate.files[candidate.biosFile].bytes <= biosSpec.maxBytes) &&
        /^[a-f0-9]{64}$/.test(candidate.files[candidate.biosFile].sha256 || '');
    if (candidate.id !== id || !coreSupportsSystem(candidate.core, candidate.systemId) || !/^[a-f0-9]{64}$/.test(candidate.compatibility || '') ||
        !candidate.files?.['core.data'] || !validGameFile(candidate.systemId, candidate.gameFile) || !validBios) throw new Error('Invalid candidate');
    const entry = entries?.find(item => item.id === id);
    if (entry && ['systemId', 'gameId', 'sourceFile', 'core', 'title'].some(key => candidate[key] !== entry[key])) throw new Error('Candidate catalog mismatch');
    if (cache.size >= 8) cache.delete(cache.keys().next().value);
    const value = { candidate, root }; cache.set(id, value); return value;
  }
  const initial = get(config.candidateId);
  entries ||= [initial.candidate];
  return { entries, get, initial };
}

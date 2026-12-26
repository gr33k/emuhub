'use strict';
// Standalone, one exact-disc job. No server routes, scans, or service lifecycle.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const MIB = 1024 * 1024;
const SYSTEMS = Object.freeze({ ps2: 58, ps3: 59 });
const DEFAULT_ROOT = '/config/disc-media-private-v1';
class Failure extends Error { constructor(code) { super(code); this.code = code; } }
const fail = code => { throw new Failure(code); };
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const fold = value => String(value).normalize('NFKD').replace(/[\u0300-\u036f®™]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
function identity(input) {
  if (!input || !Object.hasOwn(SYSTEMS, input.system) ||
      !(input.system === 'ps2' ? /^[A-Z]{4}-[0-9]{5}$/ : /^[A-Z]{4}[0-9]{5}$/).test(input.discId || '') ||
      typeof input.title !== 'string' || input.title.length > 180 || !fold(input.title) ||
      /[\x00-\x1f\x7f]/.test(input.title)) fail('invalid-input');
  return { system: input.system, discId: input.discId, title: input.title };
}
function serial(value) {
  return typeof value === 'string' && /^[A-Z]{4}-?[0-9]{5}$/.test(value) ? value.replace('-', '') : null;
}
function validateGame(data, wanted) {
  const game = data?.response?.jeu;
  if (!game || !/^[1-9][0-9]{0,9}$/.test(String(game.id)) ||
      String(game.systeme?.id) !== String(SYSTEMS[wanted.system]) ||
      serial(game.rom?.romserial) !== serial(wanted.discId) ||
      !Array.isArray(game.noms) || !game.noms.some(n => typeof n.text === 'string' && fold(n.text) === fold(wanted.title)) ||
      ![undefined, false, 'false', 0, '0'].includes(game.notgame)) fail('identity-unverified');
  if (!Array.isArray(game.medias) || game.medias.length > 2000) fail('invalid-media-list');
  return game;
}
function credentials() {
  try {
    const settings = JSON.parse(fs.readFileSync('/config/settings.json', 'utf8'));
    const { devId, devPass, softname } = require('./screenscraper-developer-credentials').getCompiledScreenScraperDeveloperCredentials();
    const auth = { devid: devId, devpassword: devPass, softname,
      ssid: settings?.screenscraper?.user, sspassword: settings?.screenscraper?.pass };
    if (Object.values(auth).some(v => typeof v !== 'string' || !v || v.length > 1024)) fail('credentials-unavailable');
    return auth;
  } catch { fail('credentials-unavailable'); }
}
// URLs from the provider are never followed or persisted. Build only fixed API routes.
async function transfer(endpoint, args, auth, destination, limit, mime, fetcher = fetch) {
  if (!['jeuInfos.php', 'mediaJeu.php', 'mediaVideoJeu.php'].includes(endpoint)) fail('invalid-endpoint');
  const url = new URL(`https://api.screenscraper.fr/api2/${endpoint}`);
  for (const [key, value] of Object.entries({ ...auth, ...args })) url.searchParams.set(key, String(value));
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), endpoint === 'jeuInfos.php' ? 30000 : 45000);
  let fd, reader;
  try {
    const response = await fetcher(url, { redirect: 'error', signal: abort.signal,
      headers: { 'User-Agent': 'EmuHub-DiscMedia/1', 'Accept-Encoding': 'identity' } });
    if ([401, 403, 429].includes(response.status)) fail('provider-access-or-rate-limit');
    if (response.status !== 200) fail(`provider-http-${response.status}`);
    const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!mime.includes(type)) fail('media-type');
    const declared = response.headers.get('content-length');
    if (declared !== null && (!/^[0-9]+$/.test(declared) || +declared < 1 || +declared > limit)) fail('body-size');
    if (!response.body) fail('empty-body');
    if (destination) fd = fs.openSync(destination, 'wx', 0o600);
    const chunks = [];
    reader = response.body.getReader();
    let size = 0;
    const hash = crypto.createHash('sha256');
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) fail('body-size');
      hash.update(value);
      if (fd === undefined) chunks.push(Buffer.from(value));
      else {
        let offset = 0;
        while (offset < value.byteLength) offset += fs.writeSync(fd, value, offset, value.byteLength - offset);
      }
    }
    if (!size || (declared !== null && size !== +declared)) fail('body-size');
    if (fd !== undefined) fs.fsyncSync(fd);
    return { bytes: size, sha256: hash.digest('hex'), ...(destination ? {} : { body: Buffer.concat(chunks) }) };
  } catch (error) {
    if (error instanceof Failure) throw error;
    fail('transport-failed'); // Never forward exception text, URLs, provider bodies or credentials.
  } finally {
    clearTimeout(timer);
    if (reader) { try { await reader.cancel(); } catch {} }
    if (fd !== undefined) fs.closeSync(fd);
  }
}
function hashFile(file) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > 40 * MIB) fail('cache-invalid');
    const hash = crypto.createHash('sha256'); const chunk = Buffer.alloc(65536);
    let n; while ((n = fs.readSync(fd, chunk, 0, chunk.length, null))) hash.update(chunk.subarray(0, n));
    return hash.digest('hex');
  } finally { fs.closeSync(fd); }
}
function privateDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stat = fs.lstatSync(dir);
  if (!stat.isDirectory() || fs.realpathSync(dir) !== path.resolve(dir) || (stat.mode & 0o077) || stat.uid !== process.getuid()) fail('unsafe-cache-root');
}
function syncDir(dir) { const fd = fs.openSync(dir, 'r'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); } }
function publish(file, directory, extension, expected) {
  if (hashFile(file) !== expected) fail('hash-mismatch');
  const target = path.join(directory, `${expected}.${extension}`);
  fs.chmodSync(file, 0o400);
  try { fs.linkSync(file, target); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  if (hashFile(target) !== expected) fail('cache-corrupt');
  syncDir(directory);
  return target;
}
function probe(file, format) {
  try {
    const fd = fs.openSync(file, 'r'); const header = Buffer.alloc(12);
    try { fs.readSync(fd, header, 0, 12, 0); } finally { fs.closeSync(fd); }
    if (format === 'png' ? !header.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) : header.toString('ascii', 4, 8) !== 'ftyp') fail('invalid-media');
    const info = JSON.parse(execFileSync('/usr/bin/ffprobe', ['-v', 'error', '-max_alloc', '67108864',
      '-probesize', '4194304', '-analyzeduration', '5000000', '-protocol_whitelist', 'file',
      '-show_entries', 'stream=codec_type,codec_name,width,height:format=duration', '-of', 'json', file],
    { timeout: 12000, maxBuffer: 32768, stdio: ['ignore', 'pipe', 'pipe'] }));
    const streams = info.streams || []; const video = streams.filter(s => s.codec_type === 'video');
    if (video.length !== 1 || video[0].codec_name !== (format === 'png' ? 'png' : 'h264') ||
        !(video[0].width > 0 && video[0].width <= 4096 && video[0].height > 0 && video[0].height <= 4096) ||
        (format === 'mp4' && (!(+info.format?.duration > 0 && +info.format.duration <= 600) ||
          streams.some(s => s.codec_type === 'audio' && s.codec_name !== 'aac')))) fail('invalid-media');
    return { width: video[0].width, height: video[0].height };
  } catch { fail('invalid-media'); }
}
function select(media, type, format) {
  return media.filter(m => m.type === type && m.format === format &&
      (m.region === undefined || /^[a-z0-9-]{1,12}$/.test(m.region)))
    .sort((a, b) => (a.region === 'us' ? 0 : a.region === 'wor' ? 1 : 2) -
      (b.region === 'us' ? 0 : b.region === 'wor' ? 1 : 2) || String(a.region || '').localeCompare(String(b.region || '')))[0];
}
async function run(input, options = {}) {
  const wanted = identity(input);
  const root = path.resolve(options.root || DEFAULT_ROOT);
  let locked = false, work;
  try {
    privateDir(root);
    try { fs.mkdirSync(path.join(root, 'worker.lock'), { mode: 0o700 }); locked = true; }
    catch { fail('worker-busy'); }
    privateDir(path.join(root, 'objects')); privateDir(path.join(root, 'manifests'));
    const disk = fs.statfsSync(root);
    if (disk.bavail * disk.bsize < 64 * MIB) fail('insufficient-space');
    work = fs.mkdtempSync(path.join(root, '.job-'));
    const auth = options.auth || credentials();
    const get = (endpoint, args, file, limit, mime) => transfer(endpoint, args, auth, file, limit, mime, options.fetcher);
    const detail = await get('jeuInfos.php', { output: 'json', systemeid: SYSTEMS[wanted.system], serialnum: wanted.discId }, null, 2 * MIB, ['application/json', 'text/json']);
    let data; try { data = JSON.parse(detail.body.toString('utf8')); } catch { fail('invalid-json'); }
    const game = validateGame(data, wanted);
    // Provider account fields and URLs remain memory-only; no raw response checkpoint.
    const artifacts = {}; const missing = {};
    for (const [role, types, format, limit] of [
      ['logo', ['wheel-hd', 'wheel'], 'png', 2 * MIB],
      ['cover', ['box-3D', 'box-2D'], 'png', 4 * MIB],
      ['video', ['video'], 'mp4', 32 * MIB],
    ]) {
      missing[role] = 'unavailable';
      for (const type of types) {
        const item = select(game.medias, type, format); if (!item) continue;
        const file = path.join(work, `${role}-${type}.${format}`);
        try {
          const result = await get(format === 'mp4' ? 'mediaVideoJeu.php' : 'mediaJeu.php',
            { systemeid: SYSTEMS[wanted.system], jeuid: String(game.id), media: type + (item.region ? `(${item.region})` : ''), mediaformat: format },
            file, limit, [format === 'mp4' ? 'video/mp4' : 'image/png']);
          const dimensions = (options.probe || probe)(file, format);
          const target = publish(file, path.join(root, 'objects'), format, result.sha256);
          artifacts[role] = { ...result, ...dimensions, type, format, region: item.region || null,
            path: `objects/${path.basename(target)}` };
          delete missing[role]; break;
        } catch (error) {
          if (!(error instanceof Failure) || ['provider-access-or-rate-limit', 'cache-corrupt', 'hash-mismatch'].includes(error.code)) throw error;
          missing[role] = error.code;
        } finally { if (fs.existsSync(file)) fs.unlinkSync(file); }
      }
    }
    const manifest = { schema: 1, ...wanted, provider: 'screenscraper', providerGameId: String(game.id),
      identityEvidence: 'response.jeu.systeme.id+rom.romserial+noms', artifacts, missing };
    const bytes = Buffer.from(JSON.stringify(manifest) + '\n'); const sha256 = digest(bytes);
    const file = path.join(work, 'manifest.json'); fs.writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 });
    const fd = fs.openSync(file, 'r'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    publish(file, path.join(root, 'manifests'), 'json', sha256);
    return { status: Object.keys(missing).length ? 'partial' : 'ready', manifest: `manifests/${sha256}.json`, sha256, ...manifest };
  } catch (error) {
    // Public API guarantees only fixed error codes even for filesystem/helper failures.
    throw new Failure(error instanceof Failure ? error.code : 'worker-failed');
  } finally {
    try {
      if (work) fs.rmSync(work, { recursive: true, force: true });
      if (locked) fs.rmdirSync(path.join(root, 'worker.lock'));
    } catch { fail('cleanup-required'); }
  }
}
module.exports = { run, identity, validateGame, transfer, probe, select, Failure };
if (require.main === module) {
  const [system, discId, title] = process.argv.slice(2);
  run({ system, discId, title }).then(result => process.stdout.write(JSON.stringify(result) + '\n'))
    .catch(error => { process.stderr.write(JSON.stringify({ status: 'blocked', code: error instanceof Failure ? error.code : 'worker-failed' }) + '\n'); process.exitCode = 1; });
}

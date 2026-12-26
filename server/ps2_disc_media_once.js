'use strict';

// Run inside emuhub-admin for a verified PS2 disc serial/title. Never put
// ScreenScraper credentials in the title, HTTP requests, or script output.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const serial = process.argv[2];
const title = process.argv[3];
if (!/^[A-Z]{4}-[0-9]{5}$/.test(serial || '') || !title ||
    title.length > 120 || /[\x00-\x1f]/.test(title)) {
  console.error('usage: node ps2_disc_media_once.js SERIAL "verified title"');
  process.exit(2);
}

function normalized(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function credentials() {
  const settings = JSON.parse(fs.readFileSync('/config/settings.json', 'utf8'));
  const { devId, devPass, softname } = require('./screenscraper-developer-credentials').getCompiledScreenScraperDeveloperCredentials();
  if (!settings?.screenscraper?.user || !settings?.screenscraper?.pass || !devId || !devPass || !softname)
    throw new Error('ScreenScraper credentials are unavailable');
  return { devid: devId, devpassword: devPass, softname,
    ssid: settings.screenscraper.user, sspassword: settings.screenscraper.pass };
}

async function request(endpoint, args, auth) {
  if (!['jeuRecherche.php', 'jeuInfos.php'].includes(endpoint)) throw new Error('Unexpected endpoint');
  const url = new URL(`https://api.screenscraper.fr/api2/${endpoint}`);
  for (const [key, value] of Object.entries({ ...auth, output: 'json', ...args }))
    url.searchParams.set(key, String(value));
  const response = await fetch(url, { headers: { 'User-Agent': 'EmuHub/1.0' },
    redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`ScreenScraper status ${response.status}`);
  return JSON.parse((await readBounded(response, 5 * 1024 * 1024)).toString('utf8'));
}

async function readBounded(response, maximum) {
  if (!response.body) throw new Error('Empty ScreenScraper response');
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.length;
    if (total > maximum) throw new Error('ScreenScraper response exceeds cap');
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks, total);
}

function choose(media, types, formats) {
  for (const type of types) {
    for (const region of ['us', 'wor', null]) {
      const item = media.find(candidate => candidate.type === type &&
        formats.includes(String(candidate.format).toLowerCase()) &&
        (region === null || candidate.region === region));
      if (item) return item;
    }
  }
  return null;
}

async function download(item, role, maximum) {
  const source = new URL(item.url);
  if (source.protocol !== 'https:' || !/(^|\.)screenscraper\.fr$/i.test(source.hostname))
    throw new Error(`Unexpected ${role} media host`);
  const video = role === 'videos';
  const jpeg = role === 'backgrounds' && ['jpg', 'jpeg'].includes(String(item.format).toLowerCase());
  const destination = path.join('/data/ps2-disc', role, `${serial}.${video ? 'mp4' : 'png'}`);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  if (fs.existsSync(destination)) return { role, status: 'already-present' };
  const response = await fetch(source, { redirect: 'error',
    signal: AbortSignal.timeout(45000) });
  if (!response.ok) throw new Error(`${role} download status ${response.status}`);
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maximum)
    throw new Error(`${role} response exceeds cap`);
  const bytes = await readBounded(response, maximum);
  const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex');
  if (!bytes.length || bytes.length > maximum ||
      (video ? bytes.toString('ascii', 4, 8) !== 'ftyp' :
       jpeg ? bytes[0] !== 0xff || bytes[1] !== 0xd8 :
       !bytes.subarray(0, 8).equals(pngSignature)))
    throw new Error(`${role} response has invalid format or size`);
  const temporary = `${destination}.${process.pid}.tmp`;
  try {
    if (jpeg) {
      const input = `${temporary}.jpg`;
      try {
        fs.writeFileSync(input, bytes, { flag: 'wx', mode: 0o644 });
        execFileSync('/usr/bin/ffmpeg', ['-v', 'error', '-nostdin', '-threads', '1',
          '-i', input, '-frames:v', '1', '-f', 'image2', '-vcodec', 'png', temporary],
        { timeout: 15000, maxBuffer: 4096 });
      } finally { try { fs.unlinkSync(input); } catch {} }
      const converted = fs.readFileSync(temporary);
      if (converted.length > 8 * 1024 * 1024 ||
          !converted.subarray(0, 8).equals(pngSignature))
        throw new Error('Converted screenshot is not a bounded PNG');
    } else {
      fs.writeFileSync(temporary, bytes, { flag: 'wx', mode: 0o644 });
    }
    if (video) {
      const probe = JSON.parse(execFileSync('/usr/bin/ffprobe', ['-v', 'error',
        '-show_entries', 'format=duration:stream=codec_type,codec_name,width,height',
        '-of', 'json', temporary], { timeout: 10000, maxBuffer: 8192 }).toString());
      const stream = probe.streams?.find(entry => entry.codec_type === 'video');
      const duration = Number(probe.format?.duration);
      if (stream?.codec_name !== 'h264' || !stream.width || !stream.height ||
          stream.width > 4096 || stream.height > 2304 ||
          !(duration > 0 && duration <= 600))
        throw new Error('Video is not a bounded H.264 MP4');
    }
    fs.renameSync(temporary, destination);
  } finally { try { fs.unlinkSync(temporary); } catch {} }
  const published = fs.readFileSync(destination);
  return { role, bytes: published.length,
    sha256: crypto.createHash('sha256').update(published).digest('hex') };
}

async function main() {
  const auth = credentials();
  const search = await request('jeuRecherche.php', { systemeid: 58, recherche: title }, auth);
  const games = Array.isArray(search?.response?.jeux) ? search.response.jeux : [];
  const wanted = normalized(title);
  const exact = games.filter(game => Array.isArray(game.noms) &&
    game.noms.some(name => normalized(name.text) === wanted));
  if (exact.length !== 1) {
    console.log(JSON.stringify({ serial, title, status: 'ambiguous-or-no-exact-match',
      candidates: games.slice(0, 8).map(game => ({ id: game.id,
        names: (game.noms || []).slice(0, 5).map(name => name.text) })) }));
    return;
  }
  const detail = await request('jeuInfos.php', { gameid: exact[0].id }, auth);
  const game = detail?.response?.jeu;
  if (!game || String(game.id) !== String(exact[0].id))
    throw new Error('ScreenScraper game ID changed during lookup');
  const media = Array.isArray(game.medias) ? game.medias : [];
  console.log(JSON.stringify({ serial, title, gameId: game.id, status: 'exact-match' }));
  const selections = [
    ['logos', ['wheel'], 2 * 1024 * 1024],
    ['backgrounds', ['ss'], 4 * 1024 * 1024],
    ['corners', ['box-3D', 'box-2D'], 4 * 1024 * 1024],
    ['videos', ['video-normalized', 'video'], 32 * 1024 * 1024],
  ];
  for (const [role, types, maximum] of selections) {
    const item = choose(media, types,
      role === 'videos' ? ['mp4'] : role === 'backgrounds' ? ['png', 'jpg', 'jpeg'] : ['png']);
    if (!item) { console.log(JSON.stringify({ role, status: 'unavailable' })); continue; }
    console.log(JSON.stringify(await download(item, role, maximum)));
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });

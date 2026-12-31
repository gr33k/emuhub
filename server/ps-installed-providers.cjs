'use strict';

const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { createIgdbFileAuth } = require('../verified-media-adapter/providers');
const { createSteamGridDBLogo } = require('./switch2-steamgriddb-logo');
const { linkedProduct, sonyImages } = require('./ps-installed-sony.cjs');
const { linkedApp, steamImages } = require('./ps-installed-steam.cjs');
const run = promisify(execFile);
const MiB = 1024 * 1024;
const systems = { ps2: [58], ps3: [59], ps4: [60, 'PlayStation 4'], ps5: [284, 'PlayStation 5'] };
const roles = {
  logo: [2, 'wheel-hd', 'wheel'],
  box3d: [4, 'box-3D'],
  box2d: [4, 'box-2D'],
  screenshot: [6, 'ss'],
  video: [32, 'video-normalized', 'video'],
};
const limit = (role) => roles[role][0] * MiB;
const fold = (title) =>
  String(title || '')
    .replace(/[\u00ae\u2122]/gu, '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/&/gu, 'and')
    .replace(/[^\p{L}\p{N}]/gu, '');
const unavailable = () => {
  throw new Error('provider unavailable');
};

async function download(fetcher, url, max, options = {}) {
  const r = await fetcher(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(25000) });
  const size = r.headers.get('content-length');
  if (!r.body || !r.ok || (size && (!/^\d+$/.test(size) || +size > max))) {
    await r.body?.cancel();
    unavailable();
  }
  let length = 0;
  const chunks = [];
  for await (const chunk of r.body) {
    if ((length += chunk.length) > max) unavailable();
    chunks.push(chunk);
  }
  if (!length || (size && !r.headers.get('content-encoding') && length !== +size)) unavailable();
  return Buffer.concat(chunks, length);
}

// Never follow provider-supplied URLs. Rebuild requests from validated IDs and fixed endpoints.
async function screenSearch(wanted, account, fetcher) {
  const [systemeid] = systems[wanted.system];
  const request = (name, args, max) => {
    const params = new URLSearchParams({
      systemeid,
      devid: account.devId,
      devpassword: account.devPass,
      ssid: account.user,
      sspassword: account.pass,
      softname: account.softname || 'EmuHub',
      ...args,
    });
    return download(fetcher, 'https://api.screenscraper.fr/api2/' + name + '.php?' + params, max);
  };
  const meta = async (name, args) =>
    JSON.parse((await request(name, { output: 'json', ...args }, 2 * MiB)).toString()).response;
  const matches = (game) =>
    /^\d{1,10}$/.test(game?.id) &&
    +game.systeme?.id === systemeid &&
    [undefined, false, 'false', 0, '0'].includes(game.notgame) &&
    Array.isArray(game.noms) &&
    game.noms.some((n) => fold(n?.text) === fold(wanted.title));
  const base = wanted.title.replace(/\s+Remastered[\u00ae\u2122]?\s*$/i, '');
  let game;
  const disc = wanted.system === 'ps2' || wanted.system === 'ps3';
  if (disc) {
    game = (await meta('jeuInfos', { serialnum: wanted.id }))?.jeu;
    const serial = game?.rom?.romserial;
    if (!matches(game) || typeof serial !== 'string' || !/^[A-Z]{4}-?\d{5}$/.test(serial)
        || serial.replace('-', '') !== wanted.id.replace('-', '')) return null;
  }
  for (const recherche of disc ? [] : new Set([wanted.title, base])) {
    const rows = (await meta('jeuRecherche', { recherche }))?.jeux || [];
    if (!Array.isArray(rows) || rows.length > 30) unavailable();
    const exact = rows.filter(matches);
    if (exact.length > 1) return null;
    if (exact.length) {
      const gameid = exact[0].id;
      game = (await meta('jeuInfos', { gameid }))?.jeu;
      if (!matches(game) || String(game.id) !== String(gameid)) return null;
      break;
    }
  }
  if (!game) return null;
  const roms = Array.isArray(game.roms) ? game.roms : game.roms?.rom;
  const ids = [game.rom, ...[roms || []].flat()]
    .map((rom) =>
      String(rom?.romserial || '')
        .toUpperCase()
        .replace(/[-_ ]/g, ''),
    )
    .filter((id) => /^(CUSA|PPSA)\d{5}$/.test(id));
  if (ids.length && !ids.includes(wanted.id)) return { conflict: true };
  const media = Array.isArray(game.medias) ? game.medias : [];
  const sources = {};
  for (const [role, [, ...types]] of Object.entries(roles)) {
    if (disc && role !== 'logo') continue;
    const formats = role === 'video' ? ['mp4'] : role === 'logo' ? ['png'] : ['png', 'jpg', 'jpeg'];
    const rank = (m) => (m.region === 'us' ? 0 : m.region === 'wor' ? 1 : 2);
    sources[role] = [];
    for (const type of types) {
      const item = media
        .filter(
          (m) =>
            m?.type === type &&
            formats.includes(m.format) &&
            (!m.region || /^[a-z0-9-]{1,12}$/.test(m.region)),
        )
        .sort((a, b) => rank(a) - rank(b))[0];
      if (!item) continue;
      sources[role].push(async () => {
        const bytes = await request(
          role === 'video' ? 'mediaVideoJeu' : 'mediaJeu',
          {
            jeuid: game.id,
            media: type + (item.region ? '(' + item.region + ')' : ''),
            mediaformat: item.format,
          },
          limit(role),
        );
        if (!item.format.startsWith('jp')) return bytes;
        return toPng(bytes, 'jpeg_pipe', limit(role));
      });
    }
  }
  return sources;
}

async function igdbSearch(wanted, auth, fetcher) {
  const { clientId, accessToken } = await auth.credentials();
  const api = async (endpoint, body) =>
    JSON.parse(
      (
        await download(fetcher, 'https://api.igdb.com/v4/' + endpoint, MiB, {
          method: 'POST',
          headers: {
            'Client-ID': clientId,
            Authorization: 'Bearer ' + accessToken,
            'Content-Type': 'text/plain',
            Accept: 'application/json',
          },
          body,
        })
      ).toString(),
    );
  const platform = systems[wanted.system][1];
  const found = (
    await api('platforms', 'fields id,name; where name = "' + platform + '"; limit 5;')
  ).filter((p) => p.name === platform && Number.isSafeInteger(p.id));
  if (found.length !== 1) return null;
  const games = await api(
    'games',
    'search ' +
      JSON.stringify(wanted.title) +
      '; fields name,platforms,cover.image_id,screenshots.image_id,websites.url; limit 20;',
  );
  const exact = games.filter(
    (g) =>
      fold(g.name) === fold(wanted.title) &&
      Array.isArray(g.platforms) &&
      g.platforms.includes(found[0].id),
  );
  if (exact.length !== 1) return null;
  const sources = {};
  for (const [role, asset] of [
    ['box2d', exact[0].cover],
    ['screenshot', exact[0].screenshots?.[0]],
  ]) {
    if (typeof asset?.image_id === 'string' && /^[a-zA-Z0-9]{1,48}$/.test(asset.image_id))
      sources[role] = [
        () =>
          download(
            fetcher,
            'https://images.igdb.com/igdb/image/upload/t_1080p/' + asset.image_id + '.png',
            limit(role),
          ),
      ];
  }
  return { sources, product: linkedProduct(wanted.id, exact[0].websites), app: linkedApp(exact[0].websites) };
}

// Force a single demuxer and pipe only the downloaded bytes. No playlists or network input.
async function pipe(program, args, bytes, maxBuffer) {
  const proc = run(program, args, { timeout: 12000, maxBuffer, encoding: 'buffer' });
  proc.child.stdin.on('error', () => {});
  proc.child.stdin.end(bytes);
  return (await proc).stdout;
}
async function validate(role, bytes, requireWheel = false) {
  const video = role === 'video';
  if (
    !bytes.length ||
    bytes.length > limit(role) ||
    (video
      ? bytes.toString('ascii', 4, 8) !== 'ftyp'
      : bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a')
  )
    unavailable();
  await probe(bytes, video ? 'mov' : 'png_pipe', video ? 'h264' : 'png');
  if (role === 'logo' && requireWheel) await checkWheel(bytes);
}
async function probe(bytes, format, codec) {
  const args = [
    '-v',
    'error',
    '-max_alloc',
    '67108864',
    '-protocol_whitelist',
    'pipe',
    '-f',
    format,
    '-show_entries',
    'stream=codec_type,codec_name,width,height:format=duration',
    '-of',
    'json',
    'pipe:0',
  ];
  const info = JSON.parse(await pipe('ffprobe', args, bytes, 32768));
  const streams = info.streams.filter((s) => s.codec_type === 'video');
  const s = streams[0];
  if (
    streams.length !== 1 ||
    s.codec_name !== codec ||
    !(s.width > 0 && s.width <= 4096 && s.height > 0 && s.height <= 4096) ||
    (codec === 'h264' &&
      (!(+info.format.duration > 0 && +info.format.duration <= 600) ||
        info.streams.some((v) => v.codec_type === 'audio' && v.codec_name !== 'aac')))
  )
    unavailable();
}

async function toPng(bytes, format, max, bounds) {
  await probe(bytes, format, format === 'jpeg_pipe' ? 'mjpeg' : 'png');
  const filter = bounds
    ? ['-vf', "scale=w='min(iw," + bounds[0] + ")':h='min(ih," + bounds[1] + ")':force_original_aspect_ratio=decrease"]
    : [];
  return pipe('ffmpeg', [
    '-v', 'error', '-max_alloc', '67108864', '-protocol_whitelist', 'pipe',
    '-threads', '1', '-f', format, '-i', 'pipe:0', '-frames:v', '1',
    ...filter, '-threads', '1', '-c:v', 'png', '-f', 'image2pipe', 'pipe:1',
  ], bytes, max);
}

async function storeAsset(role, url, read) {
  let bytes = await read(url, limit(role));
  const jpg = /\.jpe?g$/i.test(url);
  const bounds = role === 'logo' ? [1200, 700] : [1920, 1080];
  if (jpg || (bytes.length >= 24 && (bytes.readUInt32BE(16) > bounds[0] || bytes.readUInt32BE(20) > bounds[1]))) {
    bytes = await toPng(bytes, jpg ? 'jpeg_pipe' : 'png_pipe', limit(role), bounds);
  }
  return bytes;
}

async function checkWheel(bytes) {
  // A provider's logo label alone does not exclude opaque tiles or empty art.
  const alpha = await pipe('ffmpeg', [
    '-v', 'error', '-max_alloc', '67108864', '-protocol_whitelist', 'pipe',
    '-threads', '1', '-f', 'png_pipe', '-i', 'pipe:0', '-frames:v', '1',
    '-vf', 'format=rgba,alphaextract,scale=64:64:flags=area', '-threads', '1',
    '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1',
  ], bytes, 4096);
  if (alpha.length !== 4096 || !alpha.some(a => a < 16) || !alpha.some(a => a > 128)) unavailable();
}

function createScraper({
  configDir,
  credentials,
  fetcher = fetch,
  igdb = createIgdbFileAuth({ configDir, fetchImpl: fetcher }),
  logos = createSteamGridDBLogo({ configDir, fetchImpl: fetcher }),
  check = validate,
}) {
  return async (wanted, only = null) => {
    const disc = wanted.system === 'ps2' || wanted.system === 'ps3';
    const result = new Map();
    const needs = role => (!only || only.includes(role)) && !result.has(role);
    let attempted = false,
      failed = false,
      matched = false;
    async function collect(sources) {
      if (sources) matched = true;
      for (const [role, candidates] of Object.entries(sources || {})) {
        if (!needs(role)) continue;
        for (const fetchAsset of candidates) {
          try {
            const bytes = await fetchAsset();
            await check(role, bytes, !disc);
            if (!disc && [...result.values()].some(previous => previous.equals(bytes))) continue;
            result.set(role, bytes);
            break;
          } catch {
            failed = true;
          }
        }
      }
    }
    try {
      const ss = credentials();
      if (ss?.user && ss.pass && ss.devId && ss.devPass) {
        attempted = true;
        const sources = await screenSearch(wanted, ss, fetcher);
        if (sources?.conflict) return result;
        await collect(sources);
      }
    } catch {
      failed = true;
    }
    let product = wanted.contentId, app;
    if (!disc && (needs('screenshot') || needs('box2d') || needs('logo')) && igdb.available()) {
      attempted = true;
      try {
        const found = await igdbSearch(wanted, igdb, fetcher);
        if (found) {
          product ||= found.product;
          app = found.app;
          await collect(found.sources);
        }
      } catch {
        failed = true;
      }
    }
    if (!disc && matched && needs('logo')) {
      try {
        const logo = await logos.exactLogo(wanted.title);
        if (logo.status === 'logo-candidate' && fold(logo.gameTitle) === fold(wanted.title))
          await collect({ logo: [logo.fetchLogo] });
      } catch {
        failed = true;
      }
    }
    async function storeFallback(lookup) {
      if (disc || (!needs('logo') && !needs('screenshot'))) return;
      attempted = true;
      const read = (url, max) => download(fetcher, url, max);
      try {
        const images = await lookup(read);
        for (const role of ['logo', 'screenshot']) {
          if (images?.[role] && needs(role))
            await collect({ [role]: [() => storeAsset(role, images[role], read)] });
        }
      } catch {
        failed = true;
      }
    }
    if (product) await storeFallback(async read => {
      const paths = await sonyImages(wanted, product, fold, read);
      if (!paths) return null;
      return Object.fromEntries(Object.entries(paths).map(([key, value]) =>
        [key, 'https://image.api.playstation.com/' + value]));
    });
    if (app) await storeFallback(read => steamImages(app, wanted.title, fold, read));
    if ((!attempted || failed) && !result.size) unavailable();
    return result;
  };
}

module.exports = { createScraper, fold, limit, roles, validate };

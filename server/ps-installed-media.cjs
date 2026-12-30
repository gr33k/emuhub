'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { isTrustedHouseholdRequest } = require('./household-security');
const { paired } = require('./ps5-game-digest.cjs');
const { createScraper, fold, roles, limit } = require('./ps-installed-providers.cjs');
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const day = 86400000;
const digest = /^[0-9a-f]{64}$/;
const base = '/api/remote/ps5/installed-media';

function parseRequest(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length > 512) return null;
  const disc =
    /^PS23LOGO1\nsystem=(ps2|ps3)\nid=([A-Z]{4}-?\d{5})\ntitle_hex=((?:[a-f0-9]{2}){1,180})\n$/.exec(bytes.toString('latin1'));
  const match = disc ||
    /^PS45MEDIA1\nsystem=(ps4|ps5)\nid=((?:CUSA|PPSA)\d{5})\ntitle_hex=((?:[a-f0-9]{2}){1,180})\n$/.exec(
      bytes.toString('latin1'),
    );
  if (!match) return null;
  const [, system, id, hex] = match;
  if (disc ? (id.includes('-') !== (system === 'ps2')) : !id.startsWith(system === 'ps4' ? 'CUSA' : 'PPSA')) return null;
  const title = Buffer.from(hex, 'hex').toString('utf8');
  if (Buffer.from(title).toString('hex') !== hex || !fold(title) || /[\x00-\x1f\x7f-\x9f]/.test(title))
    return null;
  return { system, id, title };
}

// Only this cache is disposable. Never use the library, game paths or the console's own files.
async function ensureDir(dir) {
  try {
    await fs.mkdir(dir, { mode: 0o700 });
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
  }
  const st = await fs.lstat(dir);
  if (!st.isDirectory() || st.mode & 0o077 || (process.getuid && st.uid !== process.getuid()))
    throw new Error('unsafe media cache');
}

async function readFile(file, max) {
  const fd = await fs.open(
    file,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK,
  );
  try {
    const st = await fd.stat();
    if (!st.isFile() || st.nlink !== 1 || !st.size || st.size > max)
      throw new Error('invalid cache file');
    return await fd.readFile();
  } finally {
    await fd.close();
  }
}

function createJobs({ configDir, scraper, now = Date.now }) {
  const root = path.join(configDir, 'ps-installed-media-v1');
  const jobs = new Map();
  let busy = false,
    next = 0;
  async function readAssets(dir) {
    const list = JSON.parse(await readFile(path.join(dir, 'index.json'), 2048));
    if (!Array.isArray(list) || list.length > Object.keys(roles).length) throw new Error('bad index');
    const output = [];
    for (const { role, hash, size } of list) {
      if (
        typeof role !== 'string' ||
        !Object.hasOwn(roles, role) ||
        typeof hash !== 'string' ||
        !digest.test(hash) ||
        !Number.isSafeInteger(size) ||
        !(size > 0 && size <= limit(role))
      )
        throw new Error('bad role');
      const data = await readFile(path.join(dir, hash), limit(role));
      if (size !== data.length || hash !== sha(data)) throw new Error('bad object');
      output.push({ role, hash, size });
    }
    return output;
  }
  async function populate(job) {
    await ensureDir(root);
    const dir = job.dir;
    const st = await fs.lstat(dir).catch((err) => {
      if (err.code !== 'ENOENT') throw err;
    });
    if (st && !st.isDirectory()) throw new Error('unsafe cache entry');
    const cached = st && (await readAssets(dir).catch(() => null));
    const missingLogo = cached?.length > 0 && !cached.some(a => a.role === 'logo');
    if (cached && now() - st.mtimeMs < (cached.length && !missingLogo ? 7 * day : day)) return cached;
    const prior = cached || [];
    if (now() < next) return prior.length ? prior : null;
    const disk = await fs.statfs(root);
    if (disk.bavail * disk.bsize < 128 * 1024 ** 2) throw new Error('insufficient cache space');
    next = now() + 45000;
    let results;
    try {
      results = await scraper(job.wanted, missingLogo);
      if (missingLogo) results = new Map([...results].filter(([role]) => role === 'logo'));
    } catch (err) {
      if (prior.length) return prior;
      throw err;
    }
    const stage = await fs.mkdtemp(path.join(root, '.stage-'));
    try {
      const list = [];
      for (const [role, data] of results) {
        if (
          !Object.hasOwn(roles, role) ||
          !Buffer.isBuffer(data) ||
          !data.length ||
          data.length > limit(role)
        )
          throw new Error('invalid asset');
        const hash = sha(data);
        if (!list.some((a) => a.hash === hash))
          await fs.writeFile(path.join(stage, hash), data, { flag: 'wx', mode: 0o600 });
        list.push({ role, hash, size: data.length });
      }
      for (const item of prior) {
        if (results.has(item.role)) continue;
        if (!list.some((a) => a.hash === item.hash))
          await fs.copyFile(path.join(dir, item.hash), path.join(stage, item.hash));
        list.push(item);
      }
      await fs.writeFile(path.join(stage, 'index.json'), JSON.stringify(list), {
        flag: 'wx',
        mode: 0o600,
      });
      const files = await fs.readdir(root, { withFileTypes: true });
      const entries = [];
      let total = list.reduce((n, r) => n + r.size, 0);
      for (const f of files) {
        if (!f.isDirectory() || !digest.test(f.name) || f.name === path.basename(dir)) continue;
        const target = path.join(root, f.name);
        const st = await fs.lstat(target);
        const size =
          (await readFile(path.join(target, 'index.json'), 2048)
            .then((bytes) => JSON.parse(bytes).reduce((n, r) => n + Number(r.size), 0))
            .catch(() => 0)) || 0;
        entries.push({ target, size, time: st.mtimeMs });
        total += size;
      }
      // One writer; evict only our generated entries, never any imported media.
      entries.sort((a, b) => b.time - a.time);
      while (entries.length && (entries.length >= 512 || total > 2 * 1024 ** 3)) {
        const oldest = entries.pop();
        await fs.rm(oldest.target, { recursive: true, force: true });
        total -= oldest.size;
      }
      await fs.rm(dir, { recursive: true, force: true });
      await fs.rename(stage, dir);
      return list;
    } finally {
      await fs.rm(stage, { recursive: true, force: true });
    }
  }
  function request(wanted, key, owner) {
    const clock = now();
    for (const [k, job] of jobs) if (job.until <= clock) jobs.delete(k);
    const id = owner + ':' + key;
    const existing = jobs.get(id);
    if (existing) return existing;
    if (busy || jobs.size >= 256) return { status: 429 };
    const job = { owner, wanted, dir: path.join(root, key), status: 202, until: Infinity };
    jobs.set(id, job);
    busy = true;
    job.done = populate(job)
      .then((assets) => {
        if (!assets) {
          job.status = 429;
          return;
        }
        job.assets = assets;
        job.status = assets.length ? 200 : 204;
      })
      .catch(() => {
        job.status = 503;
      })
      .finally(() => {
        job.until = job.status === 429 ? next : now() + (job.status === 503 ? 60000 : 600000);
        busy = false;
      });
    return job;
  }
  async function asset(owner, hash, allowDisc = false) {
    if (!digest.test(hash)) return null;
    for (const job of jobs.values()) {
      if (job.owner !== owner || job.until <= now() || job.status !== 200) continue;
      if (!allowDisc && ['ps2','ps3'].includes(job.wanted.system)) continue;
      const item = job.assets.find((a) => a.hash === hash);
      if (!item) continue;
      const st = await fs.lstat(job.dir);
      if (!st.isDirectory()) return null;
      const data = await readFile(path.join(job.dir, hash), item.size);
      if (data.length === item.size && sha(data) === hash) return { data, role: item.role };
    }
    return null;
  }
  return { request, asset };
}

function mountInstalledMedia(server, options) {
  const { authenticatePaired, raw } = options;
  const jobs = createJobs({ ...options, scraper: options.scraper || createScraper(options) });
  function guard(req, res, next) {
    res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    const auth =
      isTrustedHouseholdRequest(req) &&
      req.get('X-EmuHub-Client') === 'ps5-native' &&
      /^Bearer [A-Za-z0-9._~-]+$/.test(req.get('Authorization') || '') &&
      authenticatePaired(req);
    if (
      !auth ||
      auth.device?.revokedAt ||
      auth.device?.platform !== 'ps5' ||
      auth.device?.clientId !== 'ps5-native' ||
      auth.user?.status !== 'active' ||
      !auth.payload?.pairId ||
      !auth.user.id
    )
      return res.status(403).end();
    res.locals.mediaOwner = sha(JSON.stringify([auth.payload.pairId, auth.user.id]));
    next();
  }
  server.post(base, guard, raw({ type: 'text/plain', limit: 512, inflate: false }), (req, res) => {
    const wanted = parseRequest(req.body);
    if (!wanted) return res.status(400).end();
    const disc = wanted.system === 'ps2' || wanted.system === 'ps3';
    if (disc && (!options.authenticateDisc || !paired(req, options.authenticateDisc))) return res.status(403).end();
    const job = jobs.request(wanted, sha(req.body), res.locals.mediaOwner);
    if (job.status !== 200) {
      if (job.status === 202 || job.status === 429)
        res.set('Retry-After', job.status === 202 ? '3' : '15');
      return res.status(job.status).end();
    }
    const rows = job.assets.map((a) => [a.role, a.size, a.hash].join('\t'));
    res
      .type('text/plain')
      .send([disc ? 'PS23LOGO1' : 'PS45MEDIA1', wanted.system, wanted.id].join('\t') + '\n' + rows.join('\n') + '\n');
  });
  server.get(base + '/:hash', guard, async (req, res) => {
    const disc = options.authenticateDisc && paired(req, options.authenticateDisc);
    const found = await jobs.asset(res.locals.mediaOwner, req.params.hash, Boolean(disc)).catch(() => null);
    if (!found) return res.status(404).end();
    res.type(found.role === 'video' ? 'video/mp4' : 'image/png').send(found.data);
  });
}

module.exports = { mountInstalledMedia, parseRequest, createJobs };

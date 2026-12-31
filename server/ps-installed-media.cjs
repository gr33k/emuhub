'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { isTrustedHouseholdRequest } = require('./household-security');
const { paired } = require('./ps5-game-digest.cjs');
const { createScraper, fold, roles, limit, needsResize } = require('./ps-installed-providers.cjs');
const { productFor } = require('./ps-installed-sony.cjs');
const { MediaBackoff, pool, pacedScraper } = require('./ps-installed-schedule.cjs');
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const day = 86400000;
const retryStills = 600000;
function missingStills(wanted, assets) {
  if (wanted.system !== 'ps4' && wanted.system !== 'ps5') return [];
  return ['logo', 'screenshot'].filter(role => !assets.some(a => a.role === role));
}
const digest = /^[0-9a-f]{64}$/;
const base = '/api/remote/ps5/installed-media';

function parseRequest(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length > 512) return null;
  const disc =
    /^PS23LOGO1\nsystem=(ps2|ps3)\nid=([A-Z]{4}-?\d{5})\ntitle_hex=((?:[a-f0-9]{2}){1,180})\n$/.exec(bytes.toString('latin1'));
  const match = disc ||
    /^PS45MEDIA1\nsystem=(ps4|ps5)\nid=((?:CUSA|PPSA)\d{5})\ntitle_hex=((?:[a-f0-9]{2}){1,180})\n(?:content_id=([A-Z0-9_-]{36})\n)?$/.exec(
      bytes.toString('latin1'),
    );
  if (!match) return null;
  const [, system, id, hex] = match;
  if (disc ? (id.includes('-') !== (system === 'ps2')) : !id.startsWith(system === 'ps4' ? 'CUSA' : 'PPSA')) return null;
  const title = Buffer.from(hex, 'hex').toString('utf8');
  if (Buffer.from(title).toString('hex') !== hex || !fold(title) || /[\x00-\x1f\x7f-\x9f]/.test(title))
    return null;
  if (!match[4]) return { system, id, title };
  if (!productFor(id, match[4])) return null;
  return { system, id, title, contentId: match[4] };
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
  const flights = new Map();
  const read = pool(2, 16, now);
  const write = pool(1, 8, now);
  async function readAssets(dir, installed) {
    const list = JSON.parse(await readFile(path.join(dir, 'index.json'), 2048));
    if (!Array.isArray(list) || list.length > Object.keys(roles).length) throw new Error('bad index');
    const output = [];
    for (const { role, hash, size } of list) {
      if (
        typeof role !== 'string' ||
        !Object.hasOwn(roles, role) ||
        output.some(item => item.role === role || item.hash === hash) ||
        typeof hash !== 'string' ||
        !digest.test(hash) ||
        !Number.isSafeInteger(size) ||
        !(size > 0 && size <= limit(role))
      )
        throw new Error('bad role');
      const data = await readFile(path.join(dir, hash), limit(role));
      if (size !== data.length || hash !== sha(data)) throw new Error('bad object');
      output.push({ role, hash, size, invalid: installed && role !== 'video' && needsResize(data) });
    }
    return output;
  }
  async function inspect(job) {
    await ensureDir(root);
    const dir = job.dir;
    const st = await fs.lstat(dir).catch((err) => {
      if (err.code !== 'ENOENT') throw err;
    });
    if (st && !st.isDirectory()) throw new Error('unsafe cache entry');
    const installed = ['ps4', 'ps5'].includes(job.wanted.system);
    const cached = st && (await readAssets(dir, installed).catch(() => null));
    // Never advertise an oversized digest. Re-fetch the failed role on the
    // normal repair path, keeping unrelated working assets.
    const prior = (cached || []).filter(a => !a.invalid).map(({role, hash, size}) => ({role, hash, size}));
    const missing = missingStills(job.wanted, prior);
    const ttl = missing.length ? retryStills : prior.length ? 7 * day : day;
    return { prior, missing, fresh: cached && cached.length === prior.length && now() - st.mtimeMs < ttl };
  }
  async function populate(job) {
    const { prior, missing, fresh } = await read(() => inspect(job));
    if (fresh) return prior;
    try {
      return await write(() => refresh(job, prior, missing));
    } catch (err) {
      if (err instanceof MediaBackoff && prior.length) return prior;
      throw err;
    }
  }
  async function refresh(job, prior, missing) {
    const dir = job.dir;
    const disk = await fs.statfs(root);
    if (disk.bavail * disk.bsize < 128 * 1024 ** 2) throw new Error('insufficient cache space');
    let results;
    try {
      // A first fetch may bring optional roles. Repairs must never displace working art.
      const repair = prior.length && missing.length ? missing : null;
      results = await scraper(job.wanted, repair);
      if (repair) results = new Map([...results].filter(([role]) => repair.includes(role)));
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
        // A repaired role must not reuse the other role's bytes.
        if (list.some(a => a.hash === hash) ||
            prior.some(a => a.hash === hash && role !== a.role)) continue;
        await fs.writeFile(path.join(stage, hash), data, { flag: 'wx', mode: 0o600 });
        list.push({ role, hash, size: data.length });
      }
      for (const item of prior) {
        if (list.some(a => a.role === item.role)) continue;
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
        entries.push({ target, size, time: st.mtimeMs, key: f.name });
        total += size;
      }
      // One writer; evict only our generated entries, never any imported media.
      entries.sort((a, b) => b.time - a.time);
      let count = entries.length;
      while (count >= 512 || total > 2 * 1024 ** 3) {
        const oldest = entries.pop();
        if (!oldest) throw new Error('media cache busy');
        if (flights.has(oldest.key)) continue;
        await fs.rm(oldest.target, { recursive: true, force: true });
        count--;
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
    for (const [k, job] of jobs) if ((job.expire ?? job.until) <= clock) jobs.delete(k);
    const id = owner + ':' + key;
    const existing = jobs.get(id);
    if (existing) return existing;
    if (jobs.size >= 256) return { status: 429, until: clock + 5000 };
    const job = { owner, wanted, dir: path.join(root, key), status: 202, until: Infinity };
    jobs.set(id, job);
    // Only the full authenticated request digest may coalesce. Grants, status
    // and owner-specific asset reads remain distinct even on simultaneous hits.
    let flight = flights.get(key);
    if (!flight) {
      flight = populate(job).finally(() => flights.delete(key));
      flights.set(key, flight);
    }
    job.done = flight
      .then((assets) => {
        job.assets = assets;
        job.missing = missingStills(wanted, assets);
        job.status = assets.length ? 200 : 204;
      })
      .catch(err => {
        if (err instanceof MediaBackoff) {
          job.status = 429;
          job.until = Math.max(now() + 1000, err.until);
        } else job.status = 503;
      })
      .finally(() => {
        if (job.status !== 429) job.until = now() + (job.status === 503 ? 60000 : 600000);
        // Keep deferred status long enough for polling but don't pin a grant
        // slot for a long upstream pause. The provider enforces the full delay.
        else if (job.until > now() + 60000) job.expire = now() + 60000;
      });
    // Share a single short wait across polls. Verified disk hits usually finish
    // before it elapses, so a warm scan does not cost one poll per game.
    job.quick = new Promise(resolve => {
      const timer = setTimeout(resolve, 35);
      job.done.then(() => { clearTimeout(timer); resolve(); });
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
  const scraper = options.scraper || pacedScraper(
    fetcher => createScraper({ ...options, fetcher }), options);
  const jobs = createJobs({ ...options, scraper });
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
  server.post(base, guard, raw({ type: 'text/plain', limit: 512, inflate: false }), async (req, res) => {
    const wanted = parseRequest(req.body);
    if (!wanted) return res.status(400).end();
    const disc = wanted.system === 'ps2' || wanted.system === 'ps3';
    if (disc && (!options.authenticateDisc || !paired(req, options.authenticateDisc))) return res.status(403).end();
    const job = jobs.request(wanted, sha(req.body), res.locals.mediaOwner);
    if (job.status === 202) await job.quick;
    // Keep legacy clients able to consume good rows, not perpetual 202s.
    if (!disc && job.missing) {
      res.set('X-EmuHub-Missing-Stills', job.missing.join(',') || 'none');
      if (job.missing.length) res.set('Retry-After', String(retryStills / 1000));
    }
    if (job.status !== 200) {
      if ([202, 429, 503].includes(job.status)) {
        const remaining = job.status === 202 ? 1000 : job.until - (options.now || Date.now)();
        const seconds = String(Math.max(1, Math.ceil(remaining / 1000)));
        res.set('Retry-After', seconds);
        if (!disc && job.status !== 503)
          return res.status(job.status).type('text/plain').send(seconds + '\n');
      }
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

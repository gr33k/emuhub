'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { parseRequest, createJobs } = require('./ps-installed-media.cjs');
const { createScraper, validate } = require('./ps-installed-providers.cjs');

const wanted = { system: 'ps5', id: 'PPSA12345', title: 'Orbit Test' };
const raw = 'PS45MEDIA1\nsystem=ps5\nid=PPSA12345\ntitle_hex=4f726269742054657374\n';
const credentials = () => ({ user: 'test', pass: 'test', devId: 'test', devPass: 'test' });
const json = (data) => new Response(JSON.stringify(data));
const mock = {
  configDir: os.tmpdir(),
  credentials,
  igdb: { available: () => false },
  logos: { exactLogo: async () => ({}) },
  check: async () => {},
};
const game = {
  id: '82',
  systeme: { id: '284' },
  noms: [{ text: wanted.title }],
  rom: { romserial: 'PPSA-12345' },
};
const key = createHash('sha256').update(raw).digest('hex');

test('request accepts exact installed IDs and valid UTF8 only', () => {
  assert.deepEqual(parseRequest(Buffer.from(raw)), wanted);
  assert.equal(
    parseRequest(Buffer.from(raw.replace('ps5', 'ps4').replace('PPSA', 'CUSA'))).system,
    'ps4',
  );
  for (const body of [
    raw + 'extra',
    raw + raw,
    raw.slice(0, -1),
    raw.replace('PPSA', 'CUSA'),
    raw.replace('ps5', 'ps3'),
    raw.replace('4f', 'ff'),
    raw.replace('4f', '00'),
    raw.replace('4f', '01'.repeat(190)),
    raw.replace('id=', 'id=../'),
  ])
    assert.equal(parseRequest(Buffer.from(body)), null);
});

test('mixed role responses keep both boxes; no framed wheels, composites, external URLs or trailers', async () => {
  const calls = [];
  const scraper = createScraper({
    ...mock,
    fetcher: async (url) => {
      const u = new URL(url);
      assert.equal(u.host, 'api.screenscraper.fr');
      if (u.pathname.includes('Recherche')) return json({ response: { jeux: [game] } });
      if (u.pathname.includes('Infos'))
        return json({
          response: {
            jeu: {
              ...game,
              medias: [
                'wheel-steel',
                'wheel-carbon',
                'mixrbv2',
                'box-2D',
                'box-3D',
                'ss',
                'wheel',
                'video-normalized',
              ].map((type) => ({
                type,
                format: type.startsWith('video') ? 'mp4' : 'png',
                url: 'http://invalid.example/ignored',
              })),
            },
          },
        });
      calls.push(u.searchParams.get('media'));
      return new Response('fixture');
    },
  });
  assert.deepEqual([...(await scraper(wanted))].map(([k]) => k).sort(), [
    'box2d',
    'box3d',
    'logo',
    'screenshot',
    'video',
  ]);
  assert.deepEqual(calls.sort(), ['box-2D', 'box-3D', 'ss', 'video-normalized', 'wheel']);
});

test('wrong system, different edition, serial conflict or ambiguous name never selects an image', async () => {
  for (const rows of [
    [{ ...game, systeme: { id: 60 } }],
    [{ ...game, noms: [{ text: 'Orbit Test Remastered' }] }],
    [game, game],
    [{ ...game, rom: { romserial: 'PPSA00001' } }],
  ]) {
    const scraper = createScraper({
      ...mock,
      fetcher: async (url) =>
        url.includes('Recherche')
          ? json({ response: { jeux: rows } })
          : json({ response: { jeu: { ...rows[0], medias: [{ type: 'wheel', format: 'png' }] } } }),
    });
    assert.equal((await scraper(wanted)).size, 0);
  }
});

test('IGDB only supplies stills for the exact platform and title, never trailers', async () => {
  const scraper = createScraper({
    ...mock,
    credentials: () => ({}),
    igdb: { available: () => true, credentials: async () => ({}) },
    fetcher: async (url) => {
      if (url.endsWith('platforms')) return json([{ id: 167, name: 'PlayStation 5' }]);
      if (url.endsWith('games'))
        return json([
          {
            name: wanted.title,
            platforms: [167],
            cover: { image_id: 'co1' },
            screenshots: [{ image_id: 'sc1' }],
            videos: [{ video_id: 'trailer' }],
          },
        ]);
      assert.equal(new URL(url).host, 'images.igdb.com');
      return new Response('fixture');
    },
  });
  assert.deepEqual([...(await scraper(wanted)).keys()], ['box2d', 'screenshot']);
});
test('malformed data, oversize and unavailable credentials fail closed', async () => {
  await assert.rejects(validate('logo', Buffer.from('html')));
  await assert.rejects(validate('logo', Buffer.alloc(2097153)));
  await assert.rejects(createScraper({ ...mock, credentials: () => ({}) })(wanted));
  await assert.rejects(
    createScraper({ ...mock, fetcher: async () => new Response('bad', { status: 429 }) })(wanted),
  );
});

async function store(t) {
  const configDir = await fs.mkdtemp(path.join(os.tmpdir(), 'installed-test-'));
  t.after(() => fs.rm(configDir, { recursive: true, force: true }));
  return configDir;
}
test('one job per request, digest and owner scoped reads, no repeat download after restart', async (t) => {
  const configDir = await store(t);
  let count = 0;
  const data = Buffer.from('fixture');
  const scraper = async () => {
    count++;
    return new Map([['logo', data]]);
  };
  const jobs = createJobs({ configDir, scraper });
  const job = jobs.request(wanted, key, 'a');
  assert.equal(job.status, 202);
  assert.equal(jobs.request(wanted, key, 'a'), job);
  assert.equal(jobs.request(wanted, 'b'.repeat(64), 'b').status, 429);
  await job.done;
  assert.equal(job.status, 200);
  const hash = job.assets[0].hash;
  assert.equal(await jobs.asset('b', hash), null);
  assert.deepEqual((await jobs.asset('a', hash)).data, data);
  const second = createJobs({ configDir, scraper });
  assert.equal(await second.asset('a', hash), null);
  const cached = second.request(wanted, key, 'a');
  await cached.done;
  assert.equal(cached.status, 200);
  assert.equal(count, 1);
  await fs.writeFile(path.join(cached.dir, hash), 'damaged');
  assert.equal(await second.asset('a', hash), null);
});

test('cache refuses symlinks and never edits an existing library', async (t) => {
  const configDir = await store(t);
  await fs.symlink(configDir, path.join(configDir, 'ps-installed-media-v1'));
  const job = createJobs({ configDir, scraper: async () => new Map() }).request(wanted, key, 'a');
  await job.done;
  assert.equal(job.status, 503);
  assert.deepEqual(await fs.readdir(configDir), ['ps-installed-media-v1']);
});

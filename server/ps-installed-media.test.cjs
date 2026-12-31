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
const product = 'UP1234-PPSA12345_00-ABCDEFGHIJKLMNOP';

function storePage(media, name = wanted.title, id = product) {
  const entry = { id, name, personalizedMeta: { media } };
  const body = JSON.stringify({ cache: { ['Product:' + product]: entry } });
  return new Response('<script type="application/json">' + body + '</script>');
}

test('optional public product is bound to the installed ID, never a client URL or arbitrary suffix', () => {
  const parse = value => parseRequest(Buffer.from(raw + 'content_id=' + value + '\n'));
  assert.deepEqual(parse(product), { ...wanted, contentId: product });
  for (const bad of ['https://example.org/a', product.replace('PPSA', 'CUSA'), product.replace('5_', '6_'),
    product.replace('UP', 'ZZ'), product + '\ntitle=x', product + ' ', product.replace('ABC', '../')])
    assert.equal(parse(bad), null);
});

test('original PS45 request can use a unique exact Store link, preserves existing art and refuses substitutions', async () => {
  const root = 'https://store.playstation.com/en-us/product/';
  const image = 'https://image.api.playstation.com/vulcan/img/rnd/';
  const calls = [];
  const run = (urls, logoOnly = false) => createScraper({
    ...mock,
    credentials: () => ({}),
    igdb: { available: () => true, credentials: async () => ({}) },
    fetcher: async (url, options) => {
      calls.push(url);
      assert.equal(options.redirect, 'error');
      if (url.endsWith('/platforms')) return json([{ id: 167, name: 'PlayStation 5' }]);
      if (url.endsWith('/games')) return json([{ name: wanted.title, platforms: [167],
        websites: urls.map(url => ({ url })), cover: { image_id: 'one' } }]);
      if (url.startsWith('https://images.igdb.com/')) return new Response('existing cover');
      if (url === root + product) return storePage([
        { role: 'MASTER', type: 'IMAGE', url: image + 'icon.png' },
        { role: 'PREVIEW', type: 'VIDEO', url: image + 'movie.mp4' },
        { role: 'SCREENSHOT', type: 'IMAGE', url: image + 'scene.png' },
      ]);
      if (url === image + 'scene.png') return new Response('scene');
      throw Error('unexpected fetch');
    },
  })(wanted, logoOnly ? ['logo'] : null);
  assert.deepEqual([...(await run([root + product])).keys()], ['box2d', 'screenshot']);
  assert.equal(calls.filter(x => x.startsWith(image)).length, 1);
  assert.equal((await run([root + product], true)).size, 0);
  assert.equal(calls.filter(x => x.startsWith(image)).length, 1);
  for (const urls of [[root + product, root + product.replace('ABC','BCD')],
    [root + product.replace('PPSA','CUSA')], [root.replace('.com/', '.com.example/') + product]]) {
    calls.length = 0;
    assert.deepEqual([...(await run(urls)).keys()], ['box2d']);
    assert.equal(calls.some(url => url.startsWith(root)), false);
  }
});

test('wrong edition, redirect, invalid host and cover or trailer only cannot produce a wheel', async () => {
  const media = [{ type: 'IMAGE', role: 'LOGO', url: 'https://image.api.playstation.com/vulcan/logo.png' }];
  for (const page of [storePage(media, 'Orbit Test II'), storePage(media, wanted.title, 'other'),
    storePage([{...media[0],role:'GAMEHUB_COVER_ART'}, {...media[0],type:'VIDEO',role:'PREVIEW'}]),
    storePage([{...media[0],url:'https://image.api.playstation.com.example/vulcan/logo.png'}]),
    storePage([{...media[0],url:'https://image.api.playstation.com/vulcan/../logo.png'}])]) {
    const calls = [];
    const scraper = createScraper({ ...mock, credentials: () => ({}),
      fetcher: async url => { calls.push(url); return page; } });
    assert.equal((await scraper({ ...wanted, contentId: product })).size, 0);
    assert.equal(calls.length, 1);
  }
  await assert.rejects(createScraper({ ...mock, credentials: () => ({}),
    fetcher: async () => Response.redirect('https://example.org') })({ ...wanted, contentId: product }));
});

test('a Store LOGO must have both visible and transparent pixels', async t => {
  const { spawnSync } = require('node:child_process');
  if (['ffmpeg', 'ffprobe'].some(bin => spawnSync(bin, ['-version']).error?.code === 'ENOENT'))
    return t.skip('media tools are supplied by the Docker runtime');
  const url = 'https://image.api.playstation.com/vulcan/img/game.png';
  for (const [alpha, valid] of [['255', false], ['0', false], ['if(lt(X,32),0,255)', true]]) {
    const img = spawnSync('ffmpeg', [
      '-v','error','-f','lavfi','-i',"color=white:s=64x64,format=rgba,geq=r=255:g=255:b=255:a='" + alpha + "'",
      '-threads','1','-frames:v','1','-c:v','png','-pix_fmt','rgba','-f','image2pipe','pipe:1',
    ]);
    assert.equal(img.status, 0, img.stderr.toString());
    const scraper = createScraper({ ...mock, credentials: () => ({}), check: validate,
      fetcher: async link => link === url ? new Response(img.stdout) : storePage([{ type: 'IMAGE', role: 'LOGO', url }]),
    });
    const get = scraper({ ...wanted, contentId: product }, ['logo']);
    if (valid) assert.deepEqual((await get).get('logo'), img.stdout);
    else await assert.rejects(get);
  }
});

test('Sony cannot displace a standard wheel or bypass a ScreenScraper serial conflict', async () => {
  for (const conflict of [false, true]) {
    const calls = [];
    const scraper = createScraper({ ...mock, fetcher: async url => {
      calls.push(url);
      if (url.includes('jeuRecherche')) return json({ response: { jeux: [game] } });
      if (url.includes('jeuInfos')) return json({ response: { jeu: { ...game,
        rom: conflict ? { romserial: 'PPSA00000' } : game.rom, medias: [{ type:'wheel',format:'png' }] } } });
      return new Response('standard');
    } });
    const result = await scraper({ ...wanted, contentId: product }, ['logo']);
    assert.equal(result.get('logo')?.toString(), conflict ? undefined : 'standard');
    assert.ok(calls.every(url => new URL(url).host === 'api.screenscraper.fr'));
  }
});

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
      return new Response(u.searchParams.get('media'));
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
      return new Response(new URL(url).pathname);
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
  const peer = jobs.request(wanted, key, 'peer');
  assert.notEqual(job, peer);
  await peer.done;
  await job.done;
  assert.equal(job.status, 200);
  const hash = job.assets[0].hash;
  assert.equal(await jobs.asset('b', hash), null);
  assert.deepEqual((await jobs.asset('peer', hash)).data, data);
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

test('disc logo requires the exact system, normalized serial and title, never falls back to title alone', async () => {
  for (const [system, id, systemeid] of [['ps2','SLUS-12345',58],['ps3','BLUS12345',59]]) {
    const body = raw.replace('PS45MEDIA1','PS23LOGO1').replace('ps5',system).replace('PPSA12345',id);
    const disc = parseRequest(Buffer.from(body));
    assert.deepEqual(disc,{system,id,title:wanted.title});
    assert.equal(parseRequest(Buffer.from(body.replace(system,system==='ps2'?'ps3':'ps2'))),null);
    const detail = {...game,systeme:{id:systemeid},rom:{romserial:id.replace('-','')},
      medias:['wheel-carbon','wheel-steel','ss','wheel','wheel-hd'].map(type=>({type,format:'png'}))};
    const calls = [];
    let record = detail;
    const scraper = createScraper({...mock,fetcher:async url=>{
      const u = new URL(url);
      assert.equal(u.searchParams.get('systemeid'),String(systemeid));
      if(u.pathname.endsWith('/jeuInfos.php')){
        assert.equal(u.searchParams.get('serialnum'),id);
        return json({response:{jeu:record}});
      }
      calls.push(u.searchParams.get('media'));
      return new Response('fixture');
    },check:async (role)=>{
      assert.equal(role,'logo');
      if(calls.length===1) throw Error('invalid HD logo');
    },logos:{exactLogo:async()=>calls.push('unexpected fallback')}});
    for(const bad of [{rom:{}},{rom:{romserial:'AAAA00000'}},{systeme:{id:60}},{noms:[{text:'Orbit II'}]}]){
      record={...detail,...bad};
      assert.equal((await scraper(disc)).size,0);
    }
    assert.deepEqual(calls,[]);
    record=detail;
    assert.deepEqual([...(await scraper(disc)).keys()],['logo']);
    assert.deepEqual(calls,['wheel-hd','wheel']);
  }
});

test('PS4/5 missing-logo retry is bounded, keeps working art and reads by owner',async t=>{
  for (const [system,id] of [['ps4','CUSA12345'],['ps5','PPSA12345']]) {
    const configDir=await store(t);
    let time=Date.now();
    const calls=[];
    const jobs=createJobs({configDir,now:()=>time,scraper:async (_,only)=>{
      calls.push(only);
      return only?new Map([['logo',Buffer.from('logo')],['box2d',Buffer.from('other')]]):new Map([['box2d',Buffer.from('cover')]]);
    }});
    async function poll(){
      const job=jobs.request({...wanted,system,id},key,'original');
      await job.done;
      assert.equal(job.status,200);
      return job.assets;
    }
    const [cover]=await poll();
    time+=9*60000;
    assert.deepEqual(await poll(),[cover]);
    time+=2*60000;
    const [logo,prior]=await poll();
    assert.equal(logo.role,'logo');
    assert.deepEqual(prior,cover);
    assert.equal(await jobs.asset('other',logo.hash),null);
    assert.equal((await jobs.asset('original',cover.hash)).data.toString(),'cover');
    await poll();
    assert.deepEqual(calls,[null,['logo','screenshot']]);
  }
});

test('PS4/5 require two distinct stills; video absence does not trigger repairs', async t => {
  for (const [system,id] of [['ps4','CUSA12345'],['ps5','PPSA12345']]) {
    for (const missing of ['logo','screenshot']) {
      const configDir = await store(t);
      const title = {...wanted,system,id};
      const good = missing === 'logo' ? 'screenshot' : 'logo';
      let time = Date.now();
      const calls = [];
      const start = () => createJobs({configDir,now:()=>time,scraper:async (_,only)=>{
        calls.push(only);
        const next = new Map([[good,Buffer.from(only ? 'wrong' : 'original')]]);
        if (only) next.set(missing,Buffer.from('new'));
        return next;
      }});
      const first = start().request(title,key,'device');
      await first.done;
      assert.deepEqual(first.missing,[missing]);
      const {mtimeMs} = await fs.stat(first.dir);
      time = mtimeMs + 590000;
      const cached = start().request(title,key,'device');
      await cached.done;
      assert.deepEqual(cached.missing,[missing]);
      time = mtimeMs + 610000;
      const jobs = start();
      const complete = jobs.request(title,key,'device');
      await complete.done;
      assert.deepEqual(complete.missing,[]);
      assert.equal(complete.assets.length,2);
      assert.equal((await jobs.asset('device',first.assets[0].hash)).data.toString(),'original');
      time += 3600000;
      const warm = start().request(title,key,'device');
      await warm.done;
      assert.deepEqual(warm.missing,[]);
      assert.deepEqual(calls,[null,[missing]]);
    }
  }
});

test('repair only downloads the missing screenshot, never a video or a second logo', async () => {
  const calls = [];
  const scrape = createScraper({...mock,fetcher:async url=>{
    if (url.includes('jeuRecherche')) return json({response:{jeux:[game]}});
    if (url.includes('jeuInfos')) return json({response:{jeu:{...game,medias:[
      {type:'ss',format:'png'},{type:'wheel',format:'png'},{type:'video',format:'mp4'}]}}});
    calls.push(new URL(url).searchParams.get('media'));
    return new Response('still');
  }});
  assert.deepEqual([...(await scrape(wanted,['screenshot'])).keys()],['screenshot']);
  assert.deepEqual(calls,['ss']);
});

test('a cover or repeated logo cannot fill the missing screenshot across a repair', async t => {
  const configDir = await store(t);
  let time = Date.now();
  const jobs = createJobs({configDir,now:()=>time,scraper:async (_,only)=>
    new Map([[only ? 'screenshot' : 'logo',Buffer.from('same')]])});
  for (let pass=0; pass<2; pass++) {
    const job = jobs.request(wanted,key,'paired');
    await job.done;
    assert.equal(job.status,200);
    assert.deepEqual(job.missing,['screenshot']);
    assert.deepEqual(job.assets.map(a=>a.role),['logo']);
    time += 610000;
  }
});

test('unique platform link, Steam app ID and exact edition required; no trailer/image substitutions', async () => {
  const {linkedApp, steamImages} = require('./ps-installed-steam.cjs');
  const root = 'https://store.steampowered.com/app/';
  const shot = 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/123/ss_' + 'a'.repeat(40) + '.1920x1080.jpg';
  assert.equal(linkedApp([{url:root+'123/Orbit_Test/'}]),'123');
  assert.equal(linkedApp([{url:root+'123/'},{url:root+'456/'}]),null);
  assert.equal(linkedApp([{url:root.replace('.com/','.com.other/')+'123/'}]),null);
  const data = {steam_appid:123,type:'game',name:wanted.title,screenshots:[{path_full:shot+'?t=1'}]};
  const run = changes => steamImages('123',wanted.title,s=>s,async url=>{
    assert.equal(url,'https://store.steampowered.com/api/appdetails?appids=123&l=english');
    return Buffer.from(JSON.stringify({123:{success:true,data:{...data,...changes}}}));
  });
  assert.equal((await run({})).screenshot,shot);
  for (const changes of [{steam_appid:456},{type:'dlc'},{name:'Orbit Test Deluxe'}])
    assert.equal(await run(changes),null);
  for (const url of [shot.replace('/123/','/456/'),shot.replace('shared.','other.'),shot+'?redirect=1'])
    assert.equal((await run({screenshots:[{path_full:url}]})).screenshot,undefined);
});

test('legacy PS45MEDIA1 uses a linked exact Steam logo only if the primary sources lack one', async () => {
  const calls = [];
  const scrape = createScraper({...mock,credentials:()=>({}),
    igdb:{available:()=>true,credentials:async()=>({})},fetcher:async (url,options)=>{
      calls.push(url);
      assert.equal(options.redirect,'error');
      if (url.endsWith('/platforms')) return json([{id:167,name:'PlayStation 5'}]);
      if (url.endsWith('/games')) return json([{name:wanted.title,platforms:[167],
        websites:[{url:'https://store.steampowered.com/app/123/Orbit/'}]}]);
      if (url.startsWith('https://store.steampowered.com/api/appdetails?'))
        return json({123:{success:true,data:{steam_appid:123,type:'game',name:wanted.title}}});
      if (url === 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/123/logo.png')
        return new Response('test-logo');
      throw Error('unexpected call');
    }});
  assert.equal((await scrape(wanted,['logo'])).get('logo').toString(),'test-logo');
  assert.equal(calls.length,4);
});

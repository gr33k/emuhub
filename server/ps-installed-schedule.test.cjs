'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createJobs, mountInstalledMedia, parseRequest } = require('./ps-installed-media.cjs');
const { createScraper } = require('./ps-installed-providers.cjs');
const { pacedScraper, MediaBackoff } = require('./ps-installed-schedule.cjs');

async function directory(t) {
  const configDir = await fs.mkdtemp(path.join(os.tmpdir(), 'installed-pacing-'));
  t.after(() => fs.rm(configDir, { recursive: true, force: true }));
  return configDir;
}
function item(i) {
  const system = i < 15 ? 'ps4' : 'ps5';
  const id = (system === 'ps4' ? 'CUSA' : 'PPSA') + String(i).padStart(5, '0');
  const title = Buffer.from('Fixture ' + i).toString('hex');
  const body = Buffer.from('PS45MEDIA1\nsystem=' + system + '\nid=' + id + '\ntitle_hex=' + title + '\n');
  return { body, wanted:parseRequest(body), key:createHash('sha256').update(body).digest('hex') };
}
function clock() {
  const start = Math.floor(Date.now()/1000)*1000;
  let time = start;
  return { start, now:()=>time, wait:async ms=>{time+=ms;} };
}
function request(jobs,i,owner='a') {
  const { wanted, key } = item(i);
  return jobs.request(wanted,key,owner);
}

test('73 cold title searches + detail + two stills, then warm verified files in a new job manager', async t=>{
  const configDir = await directory(t);
  const time = clock();
  const starts = [];
  const scraper = pacedScraper(fetcher=>createScraper({
    configDir, fetcher, check:async()=>{}, igdb:{available:()=>false},
    logos:{exactLogo:async()=>assert.fail('unexpected fallback')},
    credentials:()=>({user:'fixture',pass:'fixture',devId:'fixture',devPass:'fixture'}),
  }), { ...time, fetcher:async url=>{
    const {hostname,searchParams:p} = new URL(url);
    assert.equal(hostname,'api.screenscraper.fr');
    starts.push(time.now());
    const i = Number(p.get('recherche')?.split(' ')[1] ?? p.get('gameid') ?? p.get('jeuid'));
    const { wanted } = item(i);
    const game = { id:String(i), systeme:{id:p.get('systemeid')}, noms:[{text:wanted.title}],
      rom:{romserial:wanted.id}, medias:['wheel','ss'].map(type=>({type,format:'png'})) };
    if (p.has('media')) return new Response(Buffer.alloc(8192, i*2 + Number(p.get('media')==='ss')));
    return Response.json({response:p.has('recherche')?{jeux:[game]}:{jeu:game}});
  }});
  const cold = createJobs({configDir,scraper,now:time.now});
  for(let i=0;i<73;i++) {
    const job = request(cold,i);
    await job.done;
    assert.equal(job.status,200);
    assert.deepEqual(job.missing,[]);
    assert.equal(job.assets.length,2);
  }
  assert.equal(starts.length,292);
  assert.equal(time.now()-time.start,291000);
  assert.ok(starts.every((ms,i)=>!i || ms-starts[i-1]>=1000));
  const warm = createJobs({configDir,scraper,now:time.now});
  const begin = performance.now();
  let hits = 0;
  for(let i=0;i<73;i++) {
    const job = request(warm,i,'b');
    await job.quick;
    if (job.status===200) hits++;
    await job.done;
    assert.equal(job.status,200);
    assert.deepEqual(job.missing,[]);
  }
  assert.equal(starts.length,292);
  t.diagnostic('Simulated cold 291 s; warm 73 pairs of 8KiB buffers in ' +
    (performance.now()-begin).toFixed(1)+' ms wall; '+hits+' within immediate window; zero extra calls');
});

test('bounded work and one writer; verified warm read bypasses a saturated queue', async t=>{
  const configDir = await directory(t);
  const hold = Promise.withResolvers();
  const began = Promise.withResolvers();
  let running=0, peak=0, calls=0;
  const jobs = createJobs({configDir,scraper:async wanted=>{
    peak=Math.max(peak,++running);
    calls++;
    if (wanted.id===item(1).wanted.id) { began.resolve(); await hold.promise; }
    running--;
    return new Map([['logo',Buffer.from('logo')],['screenshot',Buffer.from('shot')]]);
  }});
  await request(jobs,0).done;
  const active=request(jobs,1);
  await began.promise;
  const peer=request(jobs,1,'b');
  const queue=Array.from({length:10},(_,i)=>request(jobs,i+2));
  try {
    const warm=request(jobs,0,'c');
    await warm.done;
    assert.equal(warm.status,200);
    assert.equal(calls,2);
    assert.equal(active.status,202);
    assert.equal(peer.status,202);
  } finally {
    hold.resolve();
    await Promise.all([active,peer,...queue].map(j=>j.done));
  }
  assert.equal(peak,1);
  assert.equal(calls,9);
  assert.equal(queue.filter(j=>j.status===429).length,3);
  assert.equal(peer.status,200);
  assert.equal(await jobs.asset('unrelated',peer.assets[0].hash),null);
});

test('provider pauses include HTTP date, seconds, default, and shared API/CDN without blocking other providers',async()=>{
  for (const seconds of [17,75,null]) {
    const time=clock();
    const until=time.start+(seconds??60)*1000;
    const calls=[];
    const scrape=pacedScraper(fetcher=>async url=>{
      await fetcher(url);
      return new Map();
    },{...time,fetcher:async url=>{
      calls.push(url);
      if(calls.length===1) return new Response('',{status:seconds===75?503:429,
        headers:seconds?{'Retry-After':seconds===75?new Date(until).toUTCString():String(seconds)}:{}});
      return new Response('ok');
    }});
    const api='https://api.igdb.com/v4/games';
    const cdn='https://images.igdb.com/test';
    const paused=err=>err instanceof MediaBackoff && err.until===until;
    await assert.rejects(scrape(api),paused);
    await scrape('https://store.playstation.com/stub');
    await time.wait(until-time.now()-1);
    await assert.rejects(scrape(cdn),paused);
    assert.equal(calls.length,2);
    await time.wait(1);
    await scrape(cdn);
    await scrape(api);
    assert.equal(time.now(),until+500);
    assert.equal(calls.length,4);
  }
});

test('paired exact POST polls use matching header and LF; a revoked pair cannot poll or reuse a grant',async t=>{
  const configDir=await directory(t);
  const before=process.env.NATIVE_GUEST_LAN_CIDR;
  process.env.NATIVE_GUEST_LAN_CIDR='192.0.2.0/24';
  t.after(()=>{
    if(before===undefined) delete process.env.NATIVE_GUEST_LAN_CIDR;
    else process.env.NATIVE_GUEST_LAN_CIDR=before;
  });
  const time=clock();
  let guard,post,revoked=false,calls=0;
  const wait=Promise.withResolvers();
  const released=Promise.withResolvers();
  mountInstalledMedia({
    post(route,check,raw,handler){
      assert.equal(route,'/api/remote/ps5/installed-media');
      guard=check;
      post=handler;
    },
    get(){},
  },{
    configDir, ...time, raw:()=>{}, credentials:()=>({user:'x',pass:'x',devId:'x',devPass:'x'}),
    igdb:{available:()=>false},
    authenticatePaired:()=>({
      device:{platform:'ps5',clientId:'ps5-native',revokedAt:revoked?1:null},
      user:{status:'active',id:'fixture'}, payload:{pairId:'pair'},
    }),
    fetcher:async()=>{
      calls++;
      await wait.promise;
      released.resolve();
      return new Response('',{status:429,headers:{'Retry-After':'23'}});
    },
  });
  async function poll(i) {
    const req={socket:{encrypted:true,remoteAddress:'192.0.2.10'},body:item(i).body,
      get:k=>k==='Authorization'?'Bearer fixture':'ps5-native'};
    const res={locals:{},headers:{},code:200,set(k,v){
      if(typeof k==='object') Object.assign(this.headers,k);
      else this.headers[k]=v;
      return this;
    },type(v){this.mime=v;return this;},status(n){this.code=n;return this;},
    send(v){this.body=v;},end(){}};
    let allowed=false;
    guard(req,res,()=>{allowed=true;});
    if(allowed) await post(req,res);
    return res;
  }
  const first=await poll(0);
  wait.resolve();
  assert.equal(first.code,202);
  assert.equal(first.body,'1\n');
  assert.equal(first.headers['Retry-After'],'1');
  await released.promise;
  await new Promise(resolve=>setImmediate(resolve));
  const blocked=await poll(0);
  assert.equal(blocked.code,429);
  assert.equal(blocked.mime,'text/plain');
  assert.equal(blocked.headers['Retry-After'],'23');
  assert.equal(blocked.body,'23\n');
  await time.wait(3000);
  assert.equal((await poll(0)).body,'20\n');
  assert.equal((await poll(1)).body,'20\n');
  assert.equal(calls,1);
  revoked=true;
  assert.equal((await poll(0)).code,403);
});

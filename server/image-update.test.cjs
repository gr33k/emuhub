const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createImageCheck, checkList } = require('./image-update.cjs');
const installed = 'v1.0.0-beta.9';
const latest = 'v1.0.0-beta.10';
const list = [installed,latest].map((tag,i) => tag+' sha256:'+String(i).repeat(64)).join('\n');

test('respect channel order, numeric versions, pinned versions and stable promotion', () => {
  assert.deepEqual(checkList(installed,list),{status:'available',installed,latest,digest:'sha256:'+'1'.repeat(64)});
  assert.equal(checkList(latest,list).status,'current');
  assert.equal(checkList('v1.0.0-beta.8',list).status,'unknown');
  assert.equal(checkList(latest,list.split('\n').reverse().join('\n')).status,'unknown');
  assert.equal(checkList(installed,list.replace(latest,'v1.0.0')).status,'available');
});

test('nightly checks never fall back to beta and unknown tracks do not fetch', async () => {
  const urls = [];
  const request = async url => {
    urls.push(url);
    return urls.length === 1 ? new Response('', {status:503}) : new Response(list);
  };
  const update = await createImageCheck({installed, track:'nightly', request})();
  assert.equal(update.channel, 'nightly');
  assert.equal(update.latest, latest);
  assert.equal(urls.length, 2);
  for (const url of urls) assert.equal(new URL(url).pathname.endsWith('/nightly-releases.txt'), true);
  assert.equal((await createImageCheck({installed, track:'invalid', request})()).status, 'unknown');
  assert.equal(urls.length, 2);
});

test('nightly upgrades do not reuse the previous raw list', async () => {
  const cache = new Map();
  const request = async url => {
    if (!cache.has(url)) cache.set(url, cache.size ? list : list.split('\n')[0]);
    return new Response(cache.get(url));
  };
  for (const tag of [installed, latest]) {
    const check = createImageCheck({ installed: tag, request, track: 'nightly' });
    assert.equal((await check()).status, 'current');
  }
  assert.equal(cache.size, 2);
});

test('fallback reads the same file, retries transient failures after one minute', async () => {
  let time=0;
  const calls=[];
  const check=createImageCheck({installed,now:()=>time,request:async (url, options)=>{
    calls.push([url,options]);
    if (calls.length===2) throw Error('offline');
    return calls.length===4 ? new Response(list) : new Response('',{status:503});
  }});
  assert.equal((await check()).status,'unknown');
  time=59999;
  assert.equal((await check()).status,'unknown');
  assert.equal(calls.length,2);
  time++;
  assert.equal((await check()).status,'available');
  assert.equal(calls.length,4);
  const [url,opts]=calls[3];
  assert.equal(url,'https://api.github.com/repos/gr33k/emuhub/contents/scripts/release/compose-releases.txt?ref=main');
  assert.equal(opts.redirect,'error');
  assert.equal(opts.headers.Accept,'application/vnd.github.raw+json');
});

test('do not shop for another answer after a malformed response',async () => {
  let calls=0;
  const check=createImageCheck({installed,request:async()=>new Response(++calls===1?'invalid':list)});
  assert.equal((await check()).status,'unknown');
  assert.equal(calls,1);
});

test('admin confirmation must match the offer and helper session', async () => {
  const { offer, confirm } = require('./image-update.cjs');
  const update = checkList(installed, list);
  const challenge = 'a'.repeat(48);
  const calls = [];
  const send = async data => {
    calls.push(data);
    if (data === 'check') return challenge;
    return data === [challenge, installed, latest, update.digest].join(' ') ? 'accepted' : '';
  };
  assert.equal(await offer(update, async () => ''), update);
  const body = { ...await offer(update, send), confirmed: true };
  for (const change of [{confirmed:false}, {digest:'other'}, {latest:'other'}, {installed:latest}, {challenge:'bad'}]) {
    assert.equal(await confirm(update, {...body,...change}, send),false);
  }
  assert.deepEqual(calls,['check']);
  assert.equal(await confirm(update,{...body,challenge:'b'.repeat(48)},send),false);
  assert.equal(await confirm(update,body,send),true);
});

test('skip unversioned builds, share in-flight checks and expire the cache',async () => {
  let calls=0, time=0;
  const request = async (url,options) => {
    assert.equal(url,'https://raw.githubusercontent.com/gr33k/emuhub/main/scripts/release/compose-releases.txt');
    assert.equal(options.redirect,'error');
    calls++;
    return new Response(list);
  };
  const opts={request,installed,now:()=>time};
  assert.equal((await createImageCheck({...opts,installed:''})()).status,'unversioned');
  assert.equal(calls,0);
  const check=createImageCheck(opts);
  await Promise.all([check(),check()]);
  assert.equal((await check()).status,'available');
  assert.equal(calls,1);
  time+=21600000;
  await check();
  assert.equal(calls,2);
});

test('unavailable, oversized or malformed channel cannot cause a notice',async () => {
  for (const response of [new Response('',{status:503}),new Response('x'.repeat(65537)),new Response(list+'\n'+list),
    new Response(list.replace(latest,'<bad>')),new Response(list.replace('sha256:', 'md5:')),null]) {
    const check=createImageCheck({installed,request:async()=>{if(!response) throw Error('offline'); return response;}});
    assert.deepEqual(await check(),{status:'unknown'});
  }
});

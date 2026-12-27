const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createImageCheck, checkList } = require('./image-update.cjs');
const installed = 'v1.0.0-beta.9';
const latest = 'v1.0.0-beta.10';
const list = [installed,latest].map((tag,i) => tag+' sha256:'+String(i).repeat(64)).join('\n');

test('respect channel order, numeric versions, pinned versions and stable promotion', () => {
  assert.deepEqual(checkList(installed,list),{status:'available',installed,latest});
  assert.equal(checkList(latest,list).status,'current');
  assert.equal(checkList('v1.0.0-beta.8',list).status,'unknown');
  assert.equal(checkList(latest,list.split('\n').reverse().join('\n')).status,'unknown');
  assert.equal(checkList(installed,list.replace(latest,'v1.0.0')).status,'available');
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

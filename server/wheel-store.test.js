'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {createGameLogoIndex} = require('./game-logo-index');
const {createWheelStore} = require('./wheel-store');
async function mock(t) {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'eh-wheels-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const parent=path.join(root,'wiiu','logos');
  const dest=path.join(parent,'Example (USA).png');
  await fs.mkdir(parent,{recursive:true});
  const store=createWheelStore(root,createGameLogoIndex());
  const fetcher=(data,mediaType="wheel")=>async f=>{await fs.writeFile(f,data);return {found:true,mediaType}};
  const variant=s=>path.join(parent,s,path.basename(dest));
  return {parent,dest,store,fetcher,variant};
}
const art=n=>Buffer.concat([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'),Buffer.from([n])]);
test('missing scans activate selected type and preserve other choices',async t=>{
 const {parent,dest,store,fetcher,variant}=await mock(t);
 const n=path.basename(dest).toLowerCase(), initial={logos:new Set([n])};
 await store.use(dest,'steel',false,fetcher(art(1), 'wheel-steel'));
 assert.equal((await store.missingIndex(parent,'wheel',initial)).logos.size,0);
 assert.equal((await store.use(dest,'wheel',false,fetcher(art(2)))).activated,true);
 assert.deepEqual(await fs.readFile(dest),art(2));
 assert.deepEqual(await fs.readFile(variant('transparent')),art(2));
 assert.equal((await store.missingIndex(parent,'wheel',initial)).logos.size,1);
 assert.equal((await store.use(dest,'wheel',true)).cached,true);
 assert.deepEqual(await fs.readFile(dest),art(2));
 assert.deepEqual(await fs.readFile(variant('silver')),art(1));
 await store.use(dest,'carbon',true,fetcher(art(3), 'wheel-carbon'));
 assert.deepEqual(await fs.readFile(variant('carbon')),art(3));
 await store.use(dest,'steel',true);
 assert.deepEqual(await fs.readFile(dest),art(1));
 await fs.unlink(dest);
 assert.equal((await store.missingIndex(parent,'wheel',{logos:new Set()})).logos.size,0);
 await store.use(dest,'wheel',false);
 assert.deepEqual(await fs.readFile(dest),art(2));
});
test('archive original and preserve previous variant on manual retry',async t=>{
 const {store,dest,parent,fetcher}=await mock(t);
 await fs.writeFile(dest,art(0));
 await store.use(dest,'wheel',true,fetcher(art(1)));
 await store.use(dest,'wheel',true,fetcher(art(2)));
 for(const [d,n] of [[parent,0],[path.join(parent,'transparent'),1]]){
  const hash=require('crypto').createHash('sha256').update(art(n)).digest('hex');
  assert.deepEqual(await fs.readFile(path.join(d,'originals',hash,path.basename(dest))),art(n));
 }
});
test('unsafe path, missing style, failed download or concurrent artwork change keeps original intact',async t=>{
 const {store,dest,parent,fetcher,variant}=await mock(t);
 await fs.writeFile(dest,art(0));
 assert.equal((await store.use(dest,'steel',true,async()=>({found:false}))).found,false);
 await assert.rejects(store.use(dest,'wheel',true,fetcher('broken')));
 await assert.rejects(store.use(dest,'../outside',true));
 await assert.rejects(store.use('/tmp/example.png','wheel',true));
 await fs.symlink(parent,path.dirname(variant('carbon')));
 await assert.rejects(store.use(dest,'carbon',true,fetcher(art(3), 'wheel-carbon')));
 assert.deepEqual(await fs.readFile(dest),art(0));
 await assert.rejects(store.use(dest,'wheel',true,async f=>{await fs.writeFile(dest,art(9));return fetcher(art(1))(f)}));
 assert.deepEqual(await fs.readFile(dest),art(9));
});
test('wrong provider type, duplicate and mislabeled cached variant cannot overwrite standard art',async t=>{
 const {store,dest,fetcher,variant}=await mock(t);
 await store.use(dest,'steel',true,fetcher(art(7), 'wheel-steel'));
 await store.use(dest,'wheel',true,fetcher(art(4)));
 await assert.rejects(store.use(dest,'wheel',false,async f=>({...await fetcher(art(8))(f),mediaType:'wheel-carbon'})),/wrong wheel/);
 await assert.rejects(store.use(dest,'wheel',false,fetcher(art(7))),/another style/);
 assert.deepEqual(await fs.readFile(variant('transparent')),art(4));
 await fs.copyFile(variant('silver'),variant('transparent'));
 await assert.rejects(store.use(dest,'wheel',true),/another style/);
 assert.deepEqual(await fs.readFile(dest),art(4));
});
test('existing transparent variant repairs a stale active badge without downloading',async t=>{
 const {parent,dest,store,fetcher}=await mock(t);
 const index={logos:new Set([path.basename(dest).toLowerCase()])};
 await store.use(dest,'wheel',false,fetcher(art(5)));
 await store.use(dest,'carbon',true,fetcher(art(6), 'wheel-carbon'));
 assert.equal((await store.missingIndex(parent,'wheel',index)).logos.size,0);
 assert.equal((await store.use(dest,'wheel',false)).activated,true);
 assert.equal((await store.missingIndex(parent,'wheel',index)).logos.size,1);
 assert.deepEqual(await fs.readFile(dest),art(5));
});
test('normal without matching art offers the title instead of a confirmed alternate, with switch-back intact',async t=>{
 for(const [type,dir] of [['steel','silver'],['carbon','carbon']]){
  const {store,dest,fetcher,variant}=await mock(t);
  await store.use(dest,type,true,fetcher(art(8),'wheel-'+type));
  const missing=await store.use(dest,'wheel',false);
  assert.equal(missing.found,false);
  assert.equal(missing.activated,true);
  await assert.rejects(fs.stat(dest),{code:'ENOENT'});
  assert.deepEqual(await fs.readFile(variant(dir)),art(8));
  assert.equal((await store.use(dest,type,true)).activated,true);
  assert.equal((await store.use(dest,'wheel',true,async()=>({found:false}))).activated,true);
  await assert.rejects(fs.stat(dest),{code:'ENOENT'});
 }
});
test('never accept untyped media and leave unrelated custom logos intact',async t=>{
 const {store,dest,fetcher}=await mock(t);
 await fs.writeFile(dest,art(1));
 await assert.rejects(store.use(dest,'wheel',true,fetcher(art(2),null)),/wrong wheel/);
 assert.equal((await store.use(dest,'wheel',false)).found,false);
 assert.deepEqual(await fs.readFile(dest),art(1));
});

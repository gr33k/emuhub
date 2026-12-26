'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {searchInventoryCandidate,stageUnverifiedPreview}=require('./preview');
const {chooseMedia}=require('./providers');
const dir=__dirname;
const root='/NAS/Consoles/roms/Nintendo_Switch2';
const sourcePath=root+'/Yoshi and the Mysterious Book [0400245021D2C000].nup';
const st=fs.lstatSync(sourcePath,{bigint:true});
const sourceStat={dev:String(st.dev),ino:String(st.ino),size:String(st.size),
  mtimeNs:String(st.mtimeNs),ctimeNs:String(st.ctimeNs)};
const candidate={sourceKind:'nup',sourcePath,
 observedTitleId:'0400245021D2C000',titleHint:'Yoshi and the Mysterious Book',
 sourceStat,sourceSnapshotSha256:'c'.repeat(64)};
const png=execFileSync('magick',['-size','32x32','xc:green','png:-'],{maxBuffer:100000});
const transparentLogo=execFileSync('magick',['-size','32x32','xc:none',
 '-fill','green','-draw','rectangle 3,3 25,20','png:-'],{maxBuffer:100000});
const asset=role=>({imageId:role,url:'https://images.igdb.com/igdb/image/upload/t_original/'+role+'.png'});
function deps(stageRoot){return{stageRoot,
 verifyInventory:async q=>({current:true,sourcePath:q.sourcePath,
  sourceSnapshotSha256:q.sourceSnapshotSha256}),
 screenScraper:{search:async()=>[],lookup:async()=>null},
 igdb:{authenticated:()=>true,search:async()=>[{
  gameId:366883,title:'Yoshi and the Mysterious Book',platform:'Nintendo Switch 2'}],
  lookup:async()=>({gameId:366883,title:'Yoshi and the Mysterious Book',
   platform:'Nintendo Switch 2',assets:{logo:asset('ar1'),background:asset('ar2'),
    corner:asset('co1'),screenshot:asset('sc1')},logoCandidates:[asset('ar1'),asset('arLogo')],
   videoCandidates:['YouTubeID']})},
 fetchAsset:async()=>png}};
test('unverified inventory search returns provider candidates but no association',async()=>{
 const base=fs.mkdtempSync(path.join(dir,'tmp-preview-'));
 try{
  const result=await searchInventoryCandidate(candidate,deps(base));
  assert.equal(result.status,'UNVERIFIED_INVENTORY_PREVIEW');
  assert.equal(result.publishAllowed,false);
  assert.equal(result.observedTitleId,candidate.observedTitleId);
  assert.equal(result.candidates[0].gameId,366883);
  assert.deepEqual(fs.readdirSync(base),[]);
 }finally{fs.rmSync(base,{recursive:true,force:true})}
});
test('selected exact provider stages reviewed preview roles without ready receipt',async()=>{
 const base=fs.mkdtempSync(path.join(dir,'tmp-preview-'));
 try{
  const result=await stageUnverifiedPreview(candidate,{provider:'igdb',gameId:366883,
   title:'Yoshi and the Mysterious Book',artworkImageId:'arLogo'},deps(base));
  const proof=JSON.parse(fs.readFileSync(result.provenancePath));
  assert.equal(proof.publishAllowed,false);
  assert.equal(proof.associationCandidate,null);
  assert.equal(proof.sourceReceiptSha256,null);
  assert.equal(proof.art.artworkCandidate.providerImageId,'arLogo');
  assert.deepEqual(result.roles.sort(),['artworkCandidate','background','corner','screenshot']);
  assert.equal(proof.gameVideoCandidates[0],'YouTubeID');
  assert.equal(fs.existsSync(path.join(path.dirname(result.provenancePath),
   'artwork-candidate-preview.png')),true);
 }finally{fs.rmSync(base,{recursive:true,force:true})}
});
test('exact SteamGridDB logo is staged as an unapproved wheel, not IGDB artwork',async()=>{
 const base=fs.mkdtempSync(path.join(dir,'tmp-preview-'));
 try{
  const d={...deps(base),steamGridDB:{exactLogo:async title=>{
   assert.equal(title,'Yoshi and the Mysterious Book');
   return {status:'logo-candidate',gameId:5510100,logoId:155004,
    fetchLogo:async()=>transparentLogo};
  }}};
  const result=await stageUnverifiedPreview(candidate,{provider:'igdb',gameId:366883,
   title:'Yoshi and the Mysterious Book'},d);
  const proof=JSON.parse(fs.readFileSync(result.provenancePath));
  assert.equal(proof.publishAllowed,false);
  assert.equal(proof.logoApproved,false);
  assert.equal(proof.logoFallbackStatus,'logo-candidate');
  assert.equal(proof.logoStatus,'SGDB_WHEEL_CANDIDATE');
  assert.equal(proof.art.logo.provider,'steamgriddb');
  assert.ok(result.roles.includes('logo'));
  assert.ok(fs.existsSync(path.join(path.dirname(result.provenancePath),'logo-preview.png')));
 }finally{fs.rmSync(base,{recursive:true,force:true})}
});
test('stale exact source stat stops before provider search',async()=>{
 const base=fs.mkdtempSync(path.join(dir,'tmp-preview-'));let called=false;
 try{
  await assert.rejects(searchInventoryCandidate({...candidate,sourceStat:{
   ...candidate.sourceStat,size:'1'}},{...deps(base),
   screenScraper:{search:async()=>{called=true;return []}}}),/INVENTORY_SOURCE_STAT_CHANGED/);
  assert.equal(called,false);
 }finally{fs.rmSync(base,{recursive:true,force:true})}
});
test('archive-only RAR folder cannot enter preview path',async()=>{
 const base=fs.mkdtempSync(path.join(dir,'tmp-preview-'));
 try{
  await assert.rejects(searchInventoryCandidate({...candidate,
   sourceKind:'extracted',observedTitleId:null,
   sourcePath:root+'/Splatoon Raiders Switch 2 [PC Emulation]'},deps(base)),
   /INVENTORY_CANDIDATE_INVALID/);
 }finally{fs.rmSync(base,{recursive:true,force:true})}
});
test('ScreenScraper prefers 3D box, with 2D available as fallback',()=>{
 const entries=[{type:'box-2d',region:'us',url:'x'},
  {type:'box-3d',region:'eu',url:'y'}];
 assert.equal(chooseMedia(entries,['box-3d','box-2d']).type,'box-3d');
 assert.equal(chooseMedia(entries.slice(0,1),['box-3d','box-2d']).type,'box-2d');
});
test('inventory change during preview downloads prevents staging',async()=>{
 const base=fs.mkdtempSync(path.join(dir,'tmp-preview-'));let checks=0;
 try{
  await assert.rejects(stageUnverifiedPreview(candidate,{provider:'igdb',gameId:366883,
   title:'Yoshi and the Mysterious Book'},{
    ...deps(base),verifyInventory:async q=>{checks++;return {
     current:checks===1,sourcePath:q.sourcePath,
     sourceSnapshotSha256:q.sourceSnapshotSha256};}
   }),/INVENTORY_SNAPSHOT_STALE/);
  assert.equal(checks,2);
  assert.deepEqual(fs.readdirSync(base),[]);
 }finally{fs.rmSync(base,{recursive:true,force:true})}
});
test('platform edition suffix gets a bounded second search variant for review only',async()=>{
 const queries=[];
 const d={...deps(dir),screenScraper:{
  search:async q=>{queries.push(q);return q==='Example'?[{gameId:91,title:'Example'}]:[]},
  lookup:async()=>null}};
 const result=await searchInventoryCandidate({...candidate,
  titleHint:'Example Nintendo Switch 2 Edition'},d);
 assert.deepEqual(queries,['Example Nintendo Switch 2 Edition','Example']);
 assert.deepEqual(result.searchedTitleVariants,queries);
 assert.equal(result.candidates[0].gameId,91);
 assert.equal(result.publishAllowed,false);
});

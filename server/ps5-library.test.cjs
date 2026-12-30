'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {mountPs5Library,resolveLaunch}=require('./ps5-library.cjs');
const url='/api/remote/ps5/library/';
process.env.NATIVE_GUEST_LAN_CIDR='127.0.0.1/32';
const row=(source_file,title='Orbit')=>({type:'game',title,source_file,debug:'should not appear'});

function fixture(t,id='xbox') {
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'paired-library-'));
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
  const root=path.join(temp,id);
  fs.mkdirSync(root);
  const file=(name,body='fixture')=>{
    const target=path.join(root,name);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,body);
  };
  const config=(items,extra={})=>fs.writeFileSync(path.join(temp,id+'.json'),JSON.stringify({root:id,items,...extra}));
  const hide=value=>fs.writeFileSync(path.join(temp,id+'-hidden.json'),value);
  const auth={authSource:'bearer',payload:{clientId:'ps5-native',authOrigin:'lan_pair',pairId:'test'},
    user:{status:'active',role:'player',id:'player'},device:{clientId:'ps5-native',platform:'ps5'}};
  const opts={configDir:temp,romsDir:temp,authenticate:()=>auth,allowed:()=>true,visible:()=>true,hidden:()=>new Set()};
  let handler;
  mountPs5Library({get(route,fn){assert.equal(route,url+':systemId');handler=fn;}},opts);
  async function get(change={},overrides={}){
    const headers={authorization:'Bearer test',host:'local','x-emuhub-client':'ps5-native',...change};
    const req={headers,get:name=>headers[name.toLowerCase()],params:{systemId:id},originalUrl:url+id,
      socket:{encrypted:true,remoteAddress:'127.0.0.1'},method:'GET',...overrides};
    const res={req,set(k,v){this[k]=v;return this;},status(s){this.code=s;return this;},end(b){this.bytes=b;}};
    await handler(req,res);
    assert.equal(res['Cache-Control'],'private, no-store');
    if(res.code!==200) assert.equal(res.bytes,undefined);
    else {
      assert.equal(+res['Content-Length'],res.bytes.length);
      assert.equal(res['Content-Type'],'application/json; charset=utf-8');
      res.json=JSON.parse(res.bytes);
    }
    return res;
  }
  return {get,file,root,temp,config,hide,auth,opts};
}

test('Xbox exact key, projection only, hidden, disabled, missing, aliases, case twins',async t=>{
  const {get,file,config,hide,opts}=fixture(t);
  const items={};
  for(const key of ['Exact Key','Hidden','Disabled','Auto','Flag','Missing','Denied','A','a','Twin','Twin2','Menu']){
    const src=(key==='Twin2'?'Twin':key)+'.iso';
    items[key]=row(src);
    if(key!=='Missing')file(src);
  }
  Object.assign(items['Exact Key'],{has_logo:true,preferred_core:'xemu',bios_file:'never'});
  items.Flag.hidden=true;items.Disabled.enabled=false;items.Menu.type='menu';
  config(items);hide('["Hidden"]');opts.hidden=()=>new Set(['Auto']);
  opts.visible=(_who,_id,key)=>key!=='Denied';
  assert.deepEqual((await get()).json.items,{'Exact Key':{type:'game',title:'Orbit',source_file:'Exact Key.iso',rom_extension:'.iso',has_logo:true,preferred_core:'xemu'}});
});

test('Vita requires a matching prepared ZIP and exact key; VPK stays out',async t=>{
  const {get,file,config}=fixture(t,'vita');
  const zip='Vita3K-Ready/ABCD12345.zip';
  const prepared={...row(zip),vita_package_format:'prepared-nonvitamin-zip',vita_title_id:'ABCD12345'};
  for(const f of [zip,'Orbit.vpk','bad.zip'])file(f);
  config({'vita:ABCD12345':prepared,Orbit:row('Orbit.vpk'),Reject:row('bad.zip')});
  assert.deepEqual(Object.keys((await get()).json.items),['vita:ABCD12345']);
  assert.equal((await get()).json.items['vita:ABCD12345'].vita_title_id,'ABCD12345');
  config({Wrong:prepared});
  assert.deepEqual((await get()).json.items,{});
  config({Wrong:{...prepared,vita_title_id:'ABCD12346'}});
  assert.deepEqual((await get()).json.items,{});
});

test('Wii U flat and one folder only, no traversal, links, update or DLC',async t=>{
  const {get,file,root,config}=fixture(t,'wiiu');
  for(const f of ['a.wua','Game/b.WUA','a (DLC).wua','deep/a/b.wua'])file(f);
  fs.symlinkSync('Game',path.join(root,'Link'));
  fs.symlinkSync('a.wua',path.join(root,'Alias.wua'));
  config({A:row('a.wua'),B:row('Game/b.WUA'),C:row('../a.wua'),D:row('a (DLC).wua'),E:row('deep/a/b.wua'),F:row('Link/b.WUA'),G:row('Alias.wua')});
  assert.deepEqual(Object.keys((await get()).json.items),['A','B']);
});

test('direct TLS player only, no forwarded, mismatched origin, admin, expired or revoked',async t=>{
  const {get,opts,auth}=fixture(t);
  for (const h of [{authorization:''},{'x-emuhub-client':'web'},{'x-forwarded-for':'127.0.0.1'},{origin:'https://other'},{'sec-fetch-site':'cross-site'}])
    assert.equal((await get(h)).code,403);
  assert.equal((await get({},{socket:{encrypted:false,remoteAddress:'127.0.0.1'}})).code,403);
  auth.user.role='admin';assert.equal((await get()).code,403);
  auth.user.role='player';auth.device.revokedAt='test';assert.equal((await get()).code,403);
  auth.device.revokedAt='';let n=0;opts.authenticate=()=>++n===1?auth:null;
  assert.equal((await get()).code,403);
});

test('no query paths, no arbitrary system, policy must still be true at send',async t=>{
  const {get,opts}=fixture(t);
  assert.equal((await get({},{originalUrl:url+'xbox?path=a'})).code,404);
  assert.equal((await get({},{params:{systemId:'nes'},originalUrl:url+'nes'})).code,404);
  let n=0;opts.allowed=()=>++n===1;
  assert.equal((await get()).code,404);
  assert.equal((await get()).code,404);
});

test('empty vs denied vs corrupt data',async t=>{
  const {get,config,hide}=fixture(t);
  assert.deepEqual((await get()).json,{root:'xbox',items:{}});
  config({},{enabled:false});assert.equal((await get()).code,404);
  config({},{root:'gba'});assert.equal((await get()).code,503);
  config({});hide('not-json');assert.equal((await get()).code,503);
  hide('{}');assert.equal((await get()).code,503);
});

test('real scanner folder binding survives projection; PS3 ISO stays excluded',async t=>{
  const {get,file,root,config,hide,opts}=fixture(t,'ps3');
  const folder='BLUS12345-[Orbit]';
  const src='GAMES/'+folder+'/PS3_GAME/USRDIR/EBOOT.BIN';
  file(src); file('PS3ISO/Another.ISO'); file('PS3ISO/Configured.iso');
  const [entry]=require('./ps3-scanner').scanPS3LaunchEntries(root).entries;
  const key=entry.key;
  const rows={[key]:{type:'game',...entry},Configured:row('PS3ISO/Configured.iso')};
  config(rows);
  const {req,json}=await get();
  assert.deepEqual(Object.keys(json.items),[key]);
  assert.equal(json.items[key].ps3_content_root,'GAMES/'+folder);
  assert.equal(json.items[key].source_file,src);
  assert.equal(json.items[key].rom_extension,'.ps3dir');
  const launch=()=>resolveLaunch(req,'ps3',src,opts);
  assert.equal((await launch()).gameKey,key);
  assert.equal(json.items[key].serial,'BLUS12345');
  assert.equal(await resolveLaunch(req,'ps3','PS3ISO/Configured.iso',opts),null);
  hide(JSON.stringify([folder]));
  assert.equal(await launch(),null);
  hide('[]');config({[key]:{...rows[key],ps3_content_root:'GAMES/Other'}});
  assert.equal(await launch(),null);
  config(rows);
  fs.renameSync(path.join(root,'GAMES'),path.join(root,'Moved'));
  fs.symlinkSync('Moved',path.join(root,'GAMES'));
  assert.equal(await launch(),null);
});

test('each handoff rechecks exact key, binding, visibility, identity and current source',async t=>{
  for(const [id,source] of [['xbox','Orbit.ISO'],['wiiu','Folder/Orbit.wua'],['vita','Vita3K-Ready/ABCD12345.zip']]){
    const {get,file,config,hide,opts,auth,root}=fixture(t,id);
    const key=id==='vita'?'vita:ABCD12345':'Exact Game';
    const game=id==='vita'?{...row(source),vita_package_format:'prepared-nonvitamin-zip',vita_title_id:'ABCD12345'}:row(source);
    file(source);config({[key]:game});
    const {req,json}=await get();
    assert.equal(json.items[key].source_file,source);
    const check=()=>resolveLaunch(req,id,source,opts);
    assert.equal((await check()).gameKey,key);
    assert.equal(await resolveLaunch(req,id,source.toLowerCase(),opts),null);
    assert.equal(await resolveLaunch(req,id,'Other',opts),null);
    hide(JSON.stringify([key]));assert.equal(await check(),null);hide('[]');
    opts.allowed=()=>false;assert.equal(await check(),null);opts.allowed=()=>true;
    auth.device.revokedAt='now';assert.equal(await check(),null);delete auth.device.revokedAt;
    config({[key]:game,Other:game});assert.equal(await check(),null);
    config({[key]:game});fs.unlinkSync(path.join(root,source));assert.equal(await check(),null);
  }
});
test('Xbox preserves trailing space in a scanner key and honors trimmed denies',async t=>{
  const {get,file,config,hide}=fixture(t);
  file('Orbit .iso');config({'Orbit ':row('Orbit .iso')});
  assert.deepEqual(Object.keys((await get()).json.items),['Orbit ']);
  hide('["Orbit"]');assert.deepEqual((await get()).json.items,{});
});

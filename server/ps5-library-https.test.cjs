'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const https=require('node:https');
const {execFileSync}=require('node:child_process');
const {mountPs5Library}=require('./ps5-library.cjs');
const {isPairedSessionAllowed}=require('./household-security.js');

test('loopback TLS with synthetic trusted bearer and disposable files',async t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'catalog-https-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  process.env.NATIVE_GUEST_LAN_CIDR='127.0.0.1/32';
  const key=path.join(tmp,'test.key'), cert=path.join(tmp,'test.crt');
  execFileSync('openssl',['req','-new','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1',
    '-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1',
    '-keyout',key,'-out',cert],{stdio:'ignore',timeout:4000});
  const ca=fs.readFileSync(cert);
  const fixtures={ps3:'GAMES/Orbit/PS3_GAME/USRDIR/EBOOT.BIN',xbox:'Orbit.ISO',vita:'Vita3K-Ready/ABCD12345.zip',wiiu:'Demo/Orbit.wua'};
  for(const [id,source_file] of Object.entries(fixtures)){
    const file=path.join(tmp,id,source_file);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,'sample');
    const item={type:'game',source_file,title:'Orbit',other:'not returned'};
    if(id==='ps3')Object.assign(item,{ps3_content_root:'GAMES/Orbit',ps3_content_type:'folder',rom_extension:'.ps3dir',preferred_core:'rpcs3'});
    if(id==='vita')Object.assign(item,{vita_title_id:'ABCD12345',vita_package_format:'prepared-nonvitamin-zip'});
    const items={[id==='vita'?'vita:ABCD12345':'Orbit']:item};
    fs.writeFileSync(path.join(tmp,id+'.json'),JSON.stringify({root:id,items}));
  }
  const auth={authSource:'bearer',payload:{clientId:'ps5-native',authOrigin:'lan_pair',pairId:'test'},
    user:{status:'active',role:'player',id:'player',householdVisible:true},device:{clientId:'ps5-native',platform:'ps5'}};
  let active=true,enabled=false,handler;
  const store={isHouseholdDeviceActive:(pair,user,client)=>active && pair==='test' && user==='player' && client==='ps5-native'};
  mountPs5Library({get(route,fn){handler=fn;}},{
    configDir:tmp,romsDir:tmp,hidden:()=>new Set(),
    authenticate:req=>req.get('Authorization')==='Bearer synthetic' &&
      isPairedSessionAllowed(req,auth.payload,store,auth.user)?auth:null,
    allowed:()=>enabled, visible:()=>true
  });
  const server=https.createServer({key:fs.readFileSync(key),cert:ca},(req,res)=>{
    req.originalUrl=req.url;
    req.params={systemId:req.url.split('/').at(-1)};
    req.get=name=>req.headers[name.toLowerCase()];
    res.set=res.setHeader;
    res.status=code=>{res.statusCode=code;return res;};
    handler(req,res);
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const get=(id,headers={})=>new Promise((resolve,reject)=>{
    https.get({host:'127.0.0.1',port:server.address().port,agent:false,ca,
      path:'/api/remote/ps5/library/'+id,headers:{authorization:'Bearer synthetic','X-EmuHub-Client':'ps5-native',...headers}},
      res=>{
        const parts=[];
        res.on('data',b=>parts.push(b));
        res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(parts)}));
      }).on('error',reject);
  });
  assert.equal((await get('ps3')).status,404);
  enabled=true;
  for(const [id,source] of Object.entries(fixtures)){
    const {status,headers,body}=await get(id);
    assert.equal(status,200);
    assert.equal(headers['cache-control'],'private, no-store');
    assert.equal(headers['content-type'],'application/json; charset=utf-8');
    assert.equal(+headers['content-length'],body.length);
    const parsed=JSON.parse(body);
    assert.equal(parsed.root,id);
    const expected={type:'game',title:'Orbit',source_file:source,rom_extension:path.extname(source)};
    if(id==='ps3')Object.assign(expected,{ps3_content_root:'GAMES/Orbit',ps3_content_type:'folder',rom_extension:'.ps3dir',preferred_core:'rpcs3'});
    if(id==='vita')expected.vita_title_id='ABCD12345';
    assert.deepEqual(parsed.items[id==='vita'?'vita:ABCD12345':'Orbit'],expected);
  }
  for(const h of [{authorization:''},{authorization:'Bearer invalid'},{'x-emuhub-client':'web'},{'x-forwarded-proto':'https'}]){
    assert.equal((await get('ps3',h)).status,403);
  }
  fs.writeFileSync(path.join(tmp,'ps3-hidden.json'),'["Orbit"]');
  assert.deepEqual(JSON.parse((await get('ps3')).body).items,{});
  active=false;
  assert.equal((await get('ps3')).status,403);
});

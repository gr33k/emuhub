'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {mkdtemp, rm, writeFile} = require('node:fs/promises');
const {createHash} = require('node:crypto');
const {createJobs} = require('./ps-installed-media.cjs');
const {createScraper, needsResize} = require('./ps-installed-providers.cjs');
const {ratingGrid} = require('./ps-installed-review.cjs');
const wanted = {system:'ps4', id:'CUSA12345', title:'Example Game'};
const credentials = () => ({ user:'fixture', pass:'fixture', devId:'fixture', devPass:'fixture' });
const game = {id:'1234', systeme:{id:60}, noms:[{text:wanted.title}], rom:{romserial:wanted.id}};
const json = object => new Response(JSON.stringify(object));
const check = async (role,data) => {if (data.toString() === 'bad') throw Error('invalid');};
const mock = {credentials, check, igdb:{available:()=>false}, logos:{exactLogo:async()=>({})}};
async function temp(t) {
  const root = await mkdtemp('/tmp/ps-fit-');
  t.after(()=>rm(root,{recursive:true,force:true}));
  return root;
}
function header(w,h) {
  const b = Buffer.alloc(24);
  b.write('89504e470d0a1a0a', 'hex');
  b.writeUInt32BE(w,16);
  b.writeUInt32BE(h,20);
  return b;
}
test('installed media: axis and total pixels are independent constraints', () => {
  assert.equal(needsResize(header(4096,2048)),false);
  for (const d of [[4096,2049],[4097,1],[1,4097],[2836,4096],[2524,4095]])
    assert.equal(needsResize(header(...d)),true);
});
test('rating grids are distinct from an isolated HUD or a title on a plain background',()=>{
  const canvas=Buffer.alloc(576*324,255);
  const star=['    #    ','   ###   ','   ###   ','#########',' ####### ','  #####  ','  #####  ',' ##   ## ',' #     # '];
  const strip=(x,y)=>{
    for(let i=0;i<5;i++)star.forEach((row,j)=>{
      for(let k=0;k<row.length;k++)if(row[k]==='#')canvas[(y+j)*576+x+i*11+k]=0;
    });
  };
  assert.equal(ratingGrid(canvas),false);
  strip(24,24);
  assert.equal(ratingGrid(canvas),false);
  strip(120,24);strip(120,90);
  assert.equal(ratingGrid(canvas),true);
  assert.equal(ratingGrid(canvas.map(v=>255-v)),true);
});
test('warm oversized logo is re-fetched, not reused or allowed to displace screenshot',async t=>{
  const configDir=await temp(t);
  const key='a'.repeat(64);
  const invalid=header(2836,4096);
  const first=createJobs({configDir,scraper:async()=>new Map([['logo',invalid],['screenshot',Buffer.from('good')]])});
  const seed=first.request(wanted,key,'a');
  await seed.done;
  let requested;
  const fresh=createJobs({configDir,scraper:async(w,only)=>{
    requested=only;
    return new Map([['logo',Buffer.from('new')],['screenshot',Buffer.from('wrong')]]);
  }});
  const reply=fresh.request(wanted,key,'a');
  await reply.done;
  assert.deepEqual(requested,['logo']);
  assert.equal(await fresh.asset('a',createHash('sha256').update(invalid).digest('hex')),null);
  for (const {role,hash} of reply.assets) assert.equal((await fresh.asset('a',hash)).data.toString(),role==='logo'?'new':'good');
  assert.equal(reply.assets.length,2);
});
test('one bounded regional fallback within exact ScreenScraper match',async ()=>{
  const calls=[];
  const fetcher=async url=>{
    if(url.includes('Recherche')) return json({response:{jeux:[game]}});
    if(url.includes('Infos')) return json({response:{jeu:{...game,medias:['fr','wor','us'].map(region=>({region,type:'wheel-hd',format:'png'}))}}});
    calls.push(new URL(url).searchParams.get('media'));
    return new Response(calls.length===1?'bad':'good');
  };
  const result=await createScraper({...mock,fetcher})(wanted,['logo']);
  assert.equal(result.get('logo').toString(),'good');
  assert.deepEqual(calls,['wheel-hd(us)','wheel-hd(wor)']);
});
test('title spacing does not drop sequels, editions or change the signed request',async()=>{
  const input={...wanted,title:'Example\u00ae Test2\u2122'};
  const fetcher=async url=>{
    if(url.includes('Recherche')){
      assert.equal(new URL(url).searchParams.get('recherche'),'Example Test 2');
      return json({response:{jeux:[game,{...game,noms:[{text:'Example Test 2'}]}]}});
    }
    if(url.includes('Infos'))return json({response:{jeu:{...game,noms:[{text:'Example Test 2'}],medias:[{type:'wheel',format:'png'}]}}});
    return new Response('good');
  };
  assert.equal((await createScraper({...mock,fetcher})(input,['logo'])).get('logo').toString(),'good');
  assert.equal(input.title,'Example\u00ae Test2\u2122');
});
test('exact IGDB alternate screenshot skips duplicate invalid first choice',async ()=>{
  const calls=[];
  const fetcher=async url=>{
    if(url.endsWith('platforms')) return json([{name:'PlayStation 4',id:48}]);
    if(url.endsWith('games')) return json([{name:wanted.title,platforms:[48],screenshots:['a','a','b'].map(image_id=>({image_id}))}]);
    calls.push(url);
    return new Response(calls.length===1?'bad':'good');
  };
  const result=await createScraper({...mock,credentials:()=>null,igdb:{available:()=>true,credentials:async()=>({})},fetcher})(wanted,['screenshot']);
  assert.equal(result.get('screenshot').toString(),'good');
  assert.equal(calls.length,2);
});
test('only official exact SGDB alternates, in order, without credentials on CDN requests',async t=>{
  const configDir=await temp(t);
  await writeFile(configDir+'/steamgriddb-api-key.txt','x'.repeat(24),{mode:0o600});
  const cdn=[];
  const fetcher=async (url,options)=>{
    if(url.includes('Recherche')) return json({response:{jeux:[game]}});
    if(url.includes('Infos')) return json({response:{jeu:game}});
    if(url.includes('autocomplete')) return json({success:true,data:[{id:3,name:wanted.title}]});
    if(url.includes('logos/game')) return json({success:true,data:['unofficial','official','official','official'].map((style,i)=>({
      id:i+1,width:400,height:200,language:'en',mime:'image/png',style,score:8-i,url:'https://cdn.steamgriddb.com/'+i
    }))});
    cdn.push([url,options.headers.Authorization]);
    return new Response(cdn.length===1?'bad':'good');
  };
  const result=await createScraper({...mock,configDir,logos:undefined,fetcher})(wanted,['logo']);
  assert.equal(result.get('logo').toString(),'good');
  assert.deepEqual(cdn, [1,2].map(i=>['https://cdn.steamgriddb.com/'+i,undefined]));
});

test('installed logo rejects a newer remake and prefers full resolution unannotated art',async t=>{
  const configDir=await temp(t);
  await writeFile(configDir+'/steamgriddb-api-key.txt','x'.repeat(24),{mode:0o600});
  const {createSteamGridDBLogo}=require('./switch2-steamgriddb-logo');
  let searches=0;
  const api=createSteamGridDBLogo({configDir,fetchImpl:async url=>{
    if(url.includes('autocomplete'))return json({success:true,data:[{id:1,name:wanted.title,release_date:1704067200}]});
    searches++;
    return json({success:true,data:[640,4800,1400,4800,6100].map((width,i)=>({
      id:i+1,width,height:390,score:5-i,style:'official',language:'en',mime:'image/png',
      notes:i===2?'Collector edition':'',url:'https://cdn.steamgriddb.com/'+i
    }))});
  }});
  assert.equal((await api.exactLogo(wanted.title,null,true,2015)).status,'no-unique-exact-title');
  assert.equal(searches,0);
  assert.equal((await api.exactLogo(wanted.title,null,true,2024)).width,4800);
  assert.equal((await api.exactLogo(wanted.title)).width,640);
});

test('installed games prefer the exact publisher logo to DLC in a community gallery',async()=>{
  const calls=[];
  const igdb={available:()=>true,credentials:async()=>({})};
  const logos={exactLogo:async()=>{
    calls.push('community');
    return {gameTitle:wanted.title,status:'logo-candidate',fetchLogo:async()=>Buffer.from('wrong')};
  }};
  const fetcher=async url=>{
    if(url.endsWith('platforms'))return json([{name:'PlayStation 4',id:48}]);
    if(url.endsWith('games'))return json([{name:wanted.title,platforms:[48],
      websites:[{url:'https://store.steampowered.com/app/1234/'}]}]);
    if(url.includes('/api/appdetails'))return json({'1234':{success:true,data:{
      steam_appid:1234,name:wanted.title,type:'game'}}});
    calls.push(url);
    return new Response('publisher');
  };
  const result=await createScraper({credentials:()=>null,check,igdb,logos,fetcher})(wanted,['logo']);
  assert.equal(result.get('logo').toString(),'publisher');
  assert.deepEqual(calls,['https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1234/logo.png']);
});

test('regional title logo needs a same-platform product with the known release year',async()=>{
  const {conceptImages}=require('./ps-installed-sony.cjs');
  const {fold}=require('./ps-installed-providers.cjs');
  const media=[{role:'LOGO',type:'IMAGE',url:logoURL}];
  const find=(serial,year)=>conceptImages(wanted,'100',fold,async()=>{
    const id='EP1234-'+serial+'_00-ABCDEFGHIJKLMNOP';
    return page({'Concept:100':{id:'100',name:wanted.title,personalizedMeta:{media}},
      ['Product:'+id]:{id,name:wanted.title+' '+year,personalizedMeta:{media}}});
  },2015);
  assert.deepEqual(await find('CUSA11111',2015),{logo:[logoURL]});
  assert.equal(await find('CUSA11111',2024),null);
  assert.equal(await find('PPSA11111',2015),null);
});

test('a valid but unavailable direct product does not block verified fallback',async()=>{
  const contentId='UP1234-CUSA12345_00-ABCDEFGHIJKLMNOP';
  const calls=[];
  const igdb={available:()=>true,credentials:async()=>({})};
  const fetcher=async url=>{
    if(url.endsWith('platforms'))return json([{name:'PlayStation 4',id:48}]);
    if(url.endsWith('games'))return json([{name:wanted.title,platforms:[48],first_release_date:1440460800,
      websites:[{url:'https://store.playstation.com/en-us/concept/100'}]}]);
    calls.push(url);
    if(url.includes('/product/'))return new Response(null,{status:404});
    if(url.includes('/concept/'))return new Response(page({'Concept:100':{id:'100',name:wanted.title,
      personalizedMeta:{media:[{role:'LOGO',type:'IMAGE',url:logoURL}]}}}));
    return new Response('wordmark');
  };
  const result=await createScraper({...mock,igdb,fetcher,credentials:()=>null})({...wanted,contentId},['logo']);
  assert.equal(result.get('logo').toString(),'wordmark');
  assert.deepEqual(calls,['https://store.playstation.com/en-us/product/'+contentId,
    'https://store.playstation.com/en-us/concept/100','https://store.playstation.com/en-gb/concept/100',logoURL]);
});

const page = cache => Buffer.from('<script type="application/json">'+JSON.stringify({cache})+'</script>');
const logoURL = 'https://image.api.playstation.com/vulcan/img/rnd/test.png';
function productPage(id, name, extra={}) {
  const media = [{role:'LOGO',type:'IMAGE',url:logoURL}];
  return page({'Concept:100':{id:'100',name:wanted.title},
    ['Product:'+id]:{id,name,personalizedMeta:{media}},...extra});
}
test('region lookup needs the exact installed serial, safe edition and unambiguous platform link', async()=>{
  const {conceptImages,linkedConcept}=require('./ps-installed-sony.cjs');
  const {fold}=require('./ps-installed-providers.cjs');
  const url='https://store.playstation.com/en-us/concept/100';
  assert.equal(linkedConcept([{url},{url:url+'0'}]),null);
  assert.equal(linkedConcept([{url:url+'?id=66'}]),null);
  assert.equal(linkedConcept([{url}]),'100');
  const id='EP1234-CUSA12345_00-ABCDEFGHIJKLMNOP';
  const calls=[];
  const result=await conceptImages(wanted,'100',fold,async address=>{
    calls.push(address);
    if(address===url) return productPage(id.replace('12345','12346'),wanted.title);
    return productPage(id,wanted.title+' Standard Edition PS4 & PS5');
  });
  assert.deepEqual(calls,[url,url.replace('en-us','en-gb')]);
  assert.deepEqual(result,{logo:[logoURL]});
  for(const label of [' II',' Ultimate Edition',' Remastered',' 2024']){
    assert.equal(await conceptImages(wanted,'100',fold,async()=>productPage(id,wanted.title+label),2015),null);
  }
  const other=id.replace('ABC','XYZ');
  const ambiguous=productPage(id,wanted.title,{['Product:'+other]:{id:other,name:wanted.title,
    personalizedMeta:{media:[{type:'IMAGE',role:'LOGO',url:logoURL}]}}});
  assert.equal(await conceptImages(wanted,'100',fold,async()=>ambiguous),null);
});
test('delisted concept accepts only identical explicitly labeled regional logos',async()=>{
  const {conceptImages}=require('./ps-installed-sony.cjs');
  const {fold}=require('./ps-installed-providers.cjs');
  const make=(url,name=wanted.title)=>page({'Concept:100':{id:'100',name,personalizedMeta:{media:[
    {role:'LOGO',type:'IMAGE',url},{role:'SCREENSHOT',type:'IMAGE',url:logoURL+'shot.png'}]}}});
  const find=(other,year=2020)=>conceptImages(wanted,'100',fold,
    async url=>url.includes('en-us')?make(logoURL):other,year);
  assert.deepEqual(await find(make(logoURL)),{logo:[logoURL]});
  assert.equal(await find(make(logoURL+'other.png')),null);
  assert.equal(await find(make(logoURL,wanted.title+' 2')),null);
  assert.equal(await find(make(logoURL),null),null);
});
test('console edition can fill a screenshot, but not from a sequel or deluxe edition',async()=>{
  const calls=[];
  const igdb={available:()=>true,credentials:async()=>({})};
  const fetcher=async url=>{
    if(url.endsWith('platforms'))return json([{name:'PlayStation 4',id:48}]);
    if(url.endsWith('games'))return json([' 2',': Console Edition',': Deluxe Edition'].map((suffix,i)=>({
      name:wanted.title+suffix,platforms:[48],screenshots:[{image_id:'shot'+i}]
    })));
    calls.push(url.split('/').pop());
    return new Response('good');
  };
  const result=await createScraper({...mock,credentials:()=>null,igdb,fetcher})(wanted,['screenshot']);
  assert.deepEqual(calls,['shot1.png']);
  assert.ok(result.has('screenshot'));
});

test('cold scraper skips a real review card, tries gameplay, never publishes reviews alone',
  {skip:!process.env.ART_REPLAY}, async ()=>{
    const read=require('node:fs').readFileSync;
    const card=read('/replay/card.png'), scene=read('/replay/scene.png');
    const igdb={available:()=>true,credentials:async()=>({})};
    for(const valid of [true,false]){
      const calls=[];
      const fetcher=async url=>{
        if(url.endsWith('platforms'))return json([{name:'PlayStation 4',id:48}]);
        if(url.endsWith('games'))return json([{name:wanted.title,platforms:[48],
          screenshots:[{image_id:'first'},{image_id:'second'}]}]);
        calls.push(url.split('/').pop());
        return new Response(valid && calls.length===2?scene:card);
      };
      const scrape=createScraper({igdb,fetcher,credentials:()=>null,logos:mock.logos});
      const result=await scrape(wanted,['screenshot']).catch(error=>{
        if(valid)throw error;
        assert.match(error.message,/provider unavailable/);
        return new Map();
      });
      assert.deepEqual(calls,['first.png','second.png']);
      assert.equal(result.has('screenshot'),valid);
      if(valid)assert.ok(result.get('screenshot').equals(scene));
    }
  });

'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createSwitch2SourceMedia } = require('./switch2-source-media');
const { runSwitch2SourceScrapeJob } = require('./switch2-source-scrape-job');

const titleId = '0400245021D2C000';
const title = 'Fixture Quest';
const file = `${title} [${titleId}].nup`;
const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

function fixture(t, primary) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-nup-media-fallback-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const romsDir = path.join(root, 'roms');
  const configDir = path.join(root, 'config');
  const mediaRoot = path.join(root, 'media');
  fs.mkdirSync(path.join(romsDir,'switch2'), { recursive: true });
  fs.mkdirSync(configDir);
  for (const leaf of ['igdb-client-id.txt','igdb-client-secret.txt'])
    fs.writeFileSync(path.join(configDir,leaf), 'private-fixture-value-only', {mode:0o600});
  const toc = Buffer.alloc(112);
  toc.write('TOC\x01',0,'binary');
  toc.writeUInt32LE(1,4);
  toc.writeBigUInt64LE(BigInt('0x'+titleId),48);
  const header = Buffer.alloc(128);
  header.write('NUP\x01',0,'binary');
  header.writeUInt16LE(128,4);
  header.writeBigUInt64LE(128n,8);
  header.writeBigUInt64LE(BigInt(toc.length),16);
  Buffer.from(hash(toc),'hex').copy(header,24);
  header.writeBigUInt64LE(BigInt(header.length+toc.length),64);
  header.writeUInt32LE(1,72);
  fs.writeFileSync(path.join(romsDir,'switch2',file), Buffer.concat([header,toc]));
  const calls = [];
  const pixelFixture = color => execFileSync('convert',['-size','32x32','xc:'+color,'png:-']);
  async function fetchImpl(input, opts) {
    const url = new URL(input);
    calls.push(url.hostname + url.pathname);
    if (url.hostname === 'api.screenscraper.fr') {
      assert.equal(url.searchParams.get('systemeid'),'296');
      if (url.pathname.endsWith('jeuRecherche.php')) {
        const results = primary === 'fuzzy'
          ? Array.from({length:10},(_,i)=>({id:i+1,nom:title+' Sequel '+i}))
          : primary === 'ambiguous'
            ? [{id:1,nom:title},{id:2,nom:title}]
            : [{id:1,nom:title}];
        return Response.json({response:{jeux:results}});
      }
      return Response.json({response:{jeu:{id:1,nom:title,medias:primary === 'empty' ? [] :
        [{type:'ss',region:'us',url:'https://test.screenscraper.fr/fixture.png'}]}}});
    }
    if (url.hostname === 'test.screenscraper.fr') return new Response(pixelFixture('green'));
    if (url.hostname === 'id.twitch.tv') return Response.json({access_token:'fixture-access',expires_in:3600});
    if (url.hostname === 'api.igdb.com' && url.pathname.endsWith('/platforms'))
      return Response.json([{id:999,name:'Nintendo Switch 2'}]);
    if (url.hostname === 'api.igdb.com') {
      assert.match(opts.body,/Fixture Quest/);
      return Response.json([{id:60,name:title,platforms:[999],cover:{image_id:'testcover'},
        artworks:[{image_id:'testart'}],screenshots:[{image_id:'testscreen'}],videos:[{video_id:'testExternal'}]}]);
    }
    if (url.hostname === 'images.igdb.com') return new Response(pixelFixture('blue'));
    throw new Error('Unexpected fixture provider request');
  }
  const service = createSwitch2SourceMedia({
    romsDir, configDir, stageRoot:path.join(root,'preview'), mediaRoot, fetchImpl,
    sourceCatalog:()=>({mediaCandidates:[{titleId,sourceFile:file,query:title,sourceVariants:[]}]}),
    screenScraperCredentials:()=>({devId:'fixture',devPass:'fixture',user:'fixture',pass:'fixture'}),
  });
  const receipt = role => JSON.parse(fs.readFileSync(path.join(configDir,'switch2-auto-media-receipts',titleId+'-'+role+'.json')));
  return { service, calls, receipt, image: field=>fs.readFileSync(path.join(mediaRoot,field,titleId+'.png')) };
}

function scan(svc, ...artTypes) {
  return runSwitch2SourceScrapeJob({}, {scope:'all',artTypes}, svc, ()=>{});
}

test('fuzzy primary results do not crowd out an exact Switch 2 IGDB match', async t => {
  const {service,receipt,calls} = fixture(t,'fuzzy');
  const [result] = (await scan(service,'screenshots','videos')).gameResults;
  assert.equal(result.providerOptions.length,10);
  assert.equal(result.providerOptions[0].provider,'igdb');
  assert.deepEqual(result.savedRoles,['screenshots']);
  assert.equal(receipt('screenshot').roleProvider,'igdb');
  assert.equal(result.videos,'not_found');
  assert.equal(result.playable,false);
  assert.ok(calls[0].startsWith('api.screenscraper.fr/'));
});

test('exact primary art is preserved while IGDB fills only missing selected roles', async t => {
  const {service,receipt,image,calls} = fixture(t,'partial');
  const [result] = (await scan(service,'screenshots','corners','logos','videos')).gameResults;
  assert.equal(result.previewStatus,'media-saved');
  assert.deepEqual(result.savedRoles,['screenshots','corners']);
  assert.equal(receipt('screenshot').roleProvider,'screenscraper');
  assert.equal(receipt('screenshot').imageSha256,hash(image('screenshots')));
  assert.equal(receipt('corner').roleProvider,'igdb');
  assert.equal(receipt('corner').imageSha256,hash(image('corners')));
  assert.equal(result.logos,'not_found');
  assert.equal(result.videos,'not_found');
  assert.equal(result.playable,false);
  assert.equal(calls.filter(call=>call.includes('jeuRecherche.php')).length,2);
  const count = calls.length;
  const [rescan] = (await scan(service,'screenshots','corners','videos')).gameResults;
  assert.equal(rescan.previewStatus,'video-unavailable');
  assert.deepEqual(rescan.savedRoles,[]);
  assert.equal(calls.length,count);
});

test('multiple exact primary matches stay in review without fallback or publication', async t => {
  const {service,calls} = fixture(t,'ambiguous');
  const [result] = (await scan(service,'screenshots')).gameResults;
  assert.equal(result.previewStatus,'review-options');
  assert.equal(result.reviewRequired,true);
  assert.deepEqual(result.savedRoles,[]);
  assert.ok(calls.every(call=>call.includes('jeuRecherche.php')));
  assert.deepEqual(service.existingMedia(titleId),{});
});

test('an exact primary title with no images falls back to the exact alternate', async t => {
  const {service,receipt} = fixture(t,'empty');
  const [result] = (await scan(service,'screenshots')).gameResults;
  assert.equal(result.previewStatus,'media-saved');
  assert.deepEqual(result.savedRoles,['screenshots']);
  assert.equal(receipt('screenshot').roleProvider,'igdb');
});

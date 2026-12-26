'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { exactProvider, normalizePng, identifyPng } = require('./adapter');

const SHA = /^[0-9a-f]{64}$/;
const TITLE_ID = /^[0-9A-F]{16}$/;
const ROOT = '/NAS/Consoles/roms/Nintendo_Switch2';
const roles = ['logo', 'background', 'corner', 'corner2d', 'screenshot'];
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const fail = code => { throw new Error(code); };

async function inventory(candidate, deps) {
  if (typeof deps?.verifyInventory !== 'function') fail('INVENTORY_VERIFIER_REQUIRED');
  const root = path.resolve(deps.sourceRoot || ROOT);
  if (!['nup', 'extracted'].includes(candidate?.sourceKind) ||
      typeof candidate.sourcePath !== 'string' ||
      !path.resolve(candidate.sourcePath).startsWith(root + path.sep) ||
      candidate.sourcePath.includes('[PC Emulation]') ||
      /(?:^|\/)[^/]*\.rar(?:\/|$)/i.test(candidate.sourcePath) ||
      typeof candidate.titleHint !== 'string' ||
      !candidate.titleHint.trim() || candidate.titleHint.length > 160 ||
      /[\x00-\x1f]/.test(candidate.titleHint) ||
      !SHA.test(candidate.sourceSnapshotSha256 || '') ||
      (candidate.sourceKind === 'nup' &&
        (!candidate.sourcePath.toLowerCase().endsWith('.nup') ||
         !TITLE_ID.test(candidate.observedTitleId || ''))) ||
      (candidate.sourceKind === 'extracted' && candidate.observedTitleId != null))
    fail('INVENTORY_CANDIDATE_INVALID');
  let st, real;
  try {
    st=fs.lstatSync(candidate.sourcePath,{bigint:true});
    real=fs.realpathSync(candidate.sourcePath);
  } catch { fail('INVENTORY_SOURCE_MISSING'); }
  const realRoot = fs.realpathSync(root);
  if (!real.startsWith(realRoot + path.sep) ||
      (candidate.sourceKind==='nup' && !st.isFile()) ||
      (candidate.sourceKind==='extracted' && !st.isDirectory()))
    fail('INVENTORY_SOURCE_UNSAFE');
  const fields={dev:String(st.dev),ino:String(st.ino),size:String(st.size),
    mtimeNs:String(st.mtimeNs),ctimeNs:String(st.ctimeNs)};
  if (!candidate.sourceStat ||
      Object.keys(fields).some(k=>candidate.sourceStat[k]!==fields[k]))
    fail('INVENTORY_SOURCE_STAT_CHANGED');
  const current = await deps.verifyInventory(candidate);
  if (current?.current !== true ||
      current.sourcePath !== candidate.sourcePath ||
      current.sourceSnapshotSha256 !== candidate.sourceSnapshotSha256)
    fail('INVENTORY_SNAPSHOT_STALE');
  return current;
}

async function searchInventoryCandidate(candidate, deps, { igdbOnly = false } = {}) {
  await inventory(candidate, deps);
  const query = candidate.titleHint.trim();
  // Package filenames can carry a platform edition suffix. Search the source
  // wording first, then a bounded base-title variant for review. Neither form
  // is an identity or art association.
  const baseQuery = query.replace(/\s+(?:Nintendo\s+)?Switch\s*2\s+Edition$/i, '').trim();
  const queries = baseQuery && baseQuery !== query ? [query, baseQuery] : [query];
  let screenScraper = [], screenScraperStatus = igdbOnly ? 'skipped' : 'none';
  for (const variant of igdbOnly ? [] : queries) {
    try {
      screenScraper = await deps.screenScraper.search(variant, 296);
      screenScraperStatus = screenScraper.length ? 'candidates' : 'none';
      if (screenScraper.length) break;
    } catch { screenScraperStatus = 'unavailable'; }
  }
  let igdb = [], igdbStatus = 'not-needed';
  // A fuzzy primary result must not hide a unique exact fallback. Ambiguous
  // primary exact matches still go to review, never around the primary.
  if (!screenScraper.some(game => exactProvider(game, query, 'screenscraper'))) {
    igdbStatus = deps.igdb?.authenticated?.() === true ? 'none' : 'auth-unavailable';
    if (igdbStatus === 'none') {
      for (const variant of queries) {
        try {
          igdb = await deps.igdb.search(variant, 'Nintendo Switch 2');
          igdbStatus = igdb.length ? 'candidates' : 'none';
          if (igdb.length) break;
        } catch { igdbStatus = 'unavailable'; }
      }
    }
  }
  const options = [...screenScraper.map(g => ({...g,provider:'screenscraper'})),
    ...igdb.map(g => ({...g,provider:'igdb'}))];
  const matches = option => exactProvider(option, query, option.provider);
  return { schema: 'emuhub.switch2.media-candidate-search.v1',
    status: 'UNVERIFIED_INVENTORY_PREVIEW', publishAllowed: false,
    sourceKind: candidate.sourceKind, sourcePath: candidate.sourcePath,
    sourceSnapshotSha256: candidate.sourceSnapshotSha256,
    sourceStat: candidate.sourceStat,
    observedTitleId: candidate.observedTitleId || null,
    titleHint: query, searchedTitleVariants: queries,
    screenScraperStatus, igdbStatus,
    candidates: [...options.filter(matches), ...options.filter(option => !matches(option))].slice(0,10) };
}

function save(file, bytes) {
  try {
    const st=fs.lstatSync(file);
    if (!st.isFile() || st.isSymbolicLink() || st.size !== bytes.length ||
        sha(fs.readFileSync(file)) !== sha(bytes)) fail('PREVIEW_CONFLICT');
    return false;
  } catch(e) { if(e.code !== 'ENOENT') throw e; }
  const fd=fs.openSync(file,fs.constants.O_WRONLY|fs.constants.O_CREAT|
    fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600);
  try {fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);}
  finally {fs.closeSync(fd);}
  return true;
}
async function stageUnverifiedPreview(candidate, selection, deps) {
  await inventory(candidate,deps);
  if (!path.isAbsolute(deps?.stageRoot || '') ||
      typeof deps.fetchAsset !== 'function' ||
      !['screenscraper','igdb'].includes(selection?.provider) ||
      !Number.isSafeInteger(selection.gameId) || selection.gameId < 1 ||
      typeof selection.title !== 'string' || !selection.title.trim() ||
      selection.title.length > 160) fail('PREVIEW_SELECTION_INVALID');
  const provider=selection.provider;
  if (provider==='igdb' && deps.igdb?.authenticated?.() !== true)
    fail('IGDB_AUTH_UNAVAILABLE');
  const found=provider==='screenscraper'
    ? await deps.screenScraper.lookup(selection.title,296)
    : await deps.igdb.lookup(selection.title,'Nintendo Switch 2');
  if (!exactProvider(found,selection.title,provider) ||
      found.gameId!==selection.gameId) fail('PREVIEW_PROVIDER_MISMATCH');
  const selected={};
  for(const role of roles){
    let asset=found.assets?.[role];
    if(role==='logo' && provider==='igdb'){
      const candidates=found.logoCandidates?.length?found.logoCandidates:asset?[asset]:[];
      asset=selection.artworkImageId
        ? candidates.find(x=>x.imageId===selection.artworkImageId) : candidates[0];
    }
    if(!asset)continue;
    const url=new URL(asset.url);
    const hostAllowed=provider==='screenscraper'
      ? url.hostname.endsWith('.screenscraper.fr')
      : url.hostname==='images.igdb.com';
    if(url.protocol!=='https:' || !hostAllowed || url.username || url.password)
      fail('PREVIEW_MEDIA_HOST_REJECTED');
    selected[role]=asset;
  }
  let logoFallbackStatus='not-needed';
  if (provider==='igdb' && deps.steamGridDB) {
    const logoTitle=candidate.titleHint.replace(/\s+(?:Nintendo\s+)?Switch\s*2(?:\s+Edition)?$/i,'').trim();
    try {
      const logo=await deps.steamGridDB.exactLogo(logoTitle,candidate.observedTitleId);
      logoFallbackStatus=logo.status;
      if (logo.status==='logo-candidate') {
        selected.logo={ imageId:'steamgriddb:'+logo.gameId+':'+logo.logoId,
          source:'steamgriddb', fetchLogo:logo.fetchLogo };
      }
    } catch { logoFallbackStatus='provider-unavailable'; }
  }
  if(!Object.keys(selected).length) fail('PREVIEW_NO_MEDIA');
  const images={};
  for(const [role,asset] of Object.entries(selected)){
    try {
      let raw=asset.source==='steamgriddb'
        ? await asset.fetchLogo() : await deps.fetchAsset(asset.url,provider);
      if (asset.source==='steamgriddb' && raw.length>8*1024*1024) {
        raw=execFileSync('convert',['-limit','memory','256MiB','-limit','disk','0',
          'png:-','-thumbnail','1024x1024>','-strip','png:-'],{
          input:raw,timeout:10000,maxBuffer:8*1024*1024 });
      }
      const bytes=normalizePng(raw);
      if (asset.source==='steamgriddb' && execFileSync('identify',[
        '-limit','memory','96MiB','-limit','disk','0','-format','%[opaque]','png:-'
      ],{input:bytes,timeout:5000,maxBuffer:64}).toString('ascii').trim().toLowerCase()!=='false')
        fail('WHEEL_LOGO_OPAQUE');
      images[role]={buffer:bytes,...identifyPng(bytes),providerImageId:asset.imageId,
        source:asset.source||provider};
    } catch (error) {
      if (asset.source!=='steamgriddb') throw error;
      logoFallbackStatus='logo-download-invalid';
      const fallback=found.logoCandidates?.[0]||found.assets?.logo;
      if (fallback) {
        const bytes=normalizePng(await deps.fetchAsset(fallback.url,provider));
        images.logo={buffer:bytes,...identifyPng(bytes),providerImageId:fallback.imageId,
          source:provider};
      }
    }
  }
  await inventory(candidate,deps); // refuse a source stat/snapshot change during downloads
  const dir=path.join(deps.stageRoot,'preview-UNVERIFIED',candidate.sourceKind,
    candidate.sourceSnapshotSha256,provider+'-'+selection.gameId+'-logo-v2'+
      (images.logo?.source==='steamgriddb' ? '-'+images.logo.providerImageId.replace(/:/g,'-') : ''));
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const created=[];
  try{
    for(const [role,image] of Object.entries(images)){
      const file=path.join(dir,(role==='logo' && images.logo?.source==='igdb'
        ? 'artwork-candidate' : role)+'-preview.png');
      if(save(file,image.buffer))created.push(file);
    }
    const proof={
      schema:'emuhub.switch2.media-inventory-preview.v1',
      status:'UNVERIFIED_INVENTORY_PREVIEW',publishAllowed:false,
      associationCandidate:null,sourceReceiptSha256:null,
      sourceKind:candidate.sourceKind,sourcePath:candidate.sourcePath,
      sourceSnapshotSha256:candidate.sourceSnapshotSha256,
      sourceStat:candidate.sourceStat,
      observedTitleId:candidate.observedTitleId||null,
      titleHint:candidate.titleHint,provider,providerGameId:found.gameId,
      providerTitle:found.title,reviewRequired:true,
      art:Object.fromEntries(Object.entries(images).map(([role,x])=>[
        role==='logo' && x.source==='igdb'?'artworkCandidate':role,{
        provider:x.source,providerImageId:x.providerImageId,sha256:x.sha256,
        bytes:x.bytes,width:x.width,height:x.height
      }])),
      logoFallbackStatus,
      logoStatus:images.logo?.source==='steamgriddb'?'SGDB_WHEEL_CANDIDATE':
        provider==='igdb'?'UNREVIEWED_ARTWORK_CANDIDATE':
        images.logo?'SCREEN_SCRAPER_WHEEL_CANDIDATE':'MISSING',
      logoApproved:false,
      artworkCandidateMatchesBackground:images.logo?.source==='igdb' &&
        !!images.logo && !!images.background &&
        images.logo.sha256===images.background.sha256,
      cornerKind:provider==='screenscraper' &&
        found.assets?.corner?.imageId?.includes(':box-3d:')?'3d':'2d-fallback',
      gameVideoStatus:provider==='igdb'?'EXTERNAL_REFERENCE_ONLY':
        found.assets?.gameVideo?'DIRECT_SOURCE_CANDIDATE':'MISSING',
      gameVideoCandidates:provider==='igdb'
        ? found.videoCandidates||[]
        : found.assets?.gameVideo?[found.assets.gameVideo.imageId]:[]
    };
    const bytes=Buffer.from(JSON.stringify(proof,null,2)+'\n');
    const file=path.join(dir,'preview-provenance.json');
    if(save(file,bytes))created.push(file);
    const fd=fs.openSync(dir,fs.constants.O_RDONLY);
    try{fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
    return {status:proof.status,publishAllowed:false,
      provenancePath:file,provenanceSha256:sha(bytes),
      roles:Object.keys(images).map(role=>role==='logo' && images.logo?.source==='igdb'
        ? 'artworkCandidate':role),reviewRequired:true};
  }catch(e){
    for(const file of created.reverse())try{fs.unlinkSync(file)}catch{}
    throw e;
  }
}
module.exports={searchInventoryCandidate,stageUnverifiedPreview,inventory};

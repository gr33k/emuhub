'use strict';
const { listSwitch2RootNups } = require('./switch2-package-inventory');
const { projectSourceCatalog } = require('./switch2-source-catalog');
const fs=require('node:fs');
const {fork}=require('node:child_process');
const crypto=require('node:crypto');
const path=require('node:path');
function mountSwitch2AdminPrep(mgmt,{romsDir,extracted,references,guardConfigCheck,
  nupManager=null,converterCapability=null,now=Date.now,settleMs=120000}) {
  const actor=req=>req.accountAuth?.user?.id || null;
  const fail=(res,error)=>{
    const code=/^[A-Z0-9_]{3,64}$/.test(error?.code||'')?error.code:'SWITCH2_PREP_FAILED';
    return res.status(code==='REFERENCE_NOT_FOUND'?404:409).json({code});
  };
  const pairs=()=>new Map(references.recorded().map(row=>[row.titleId,row]));
  const ready=()=>typeof nupManager?.catalogReady==='function'?
    nupManager.catalogReady().filter(row=>{
      try {
        const st=fs.lstatSync(path.join(romsDir,'switch2',row.sourceFile),{bigint:true});
        return st.isFile() && st.nlink===1n && row.sourceStat &&
          ['dev','ino','size','mtimeNs','ctimeNs'].every(k=>String(st[k])===row.sourceStat[k]);
      } catch { return false; }
    }):[];
  const jobs=new Map();
  const observations=new Map();
  function stableRoot(name) {
    let stat;
    try { stat=fs.lstatSync(path.join(romsDir,'switch2',name),{bigint:true}); }
    catch { return false; }
    if(!stat.isFile()||stat.nlink!==1n||stat.size<=0n)return false;
    const identity=[stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(':');
    const time=now(),old=observations.get(name);
    if(!old||old.identity!==identity||time<old.first){
      observations.set(name,{identity,first:time});return false;
    }
    return time-old.first>=settleMs;
  }
  mgmt.get('/api/admin/switch2-preparations',(req,res)=>{
    if(!actor(req))return res.status(401).json({code:'UNAUTHORIZED'});
    res.setHeader('Cache-Control','no-store');
    const paired=pairs();
    const prepared=new Map(ready().map(row=>[row.sourceFile,row]));
    const packages=listSwitch2RootNups(romsDir).map(pkg=>({
      ...pkg,sourceStable:stableRoot(pkg.sourceFile),
      preparedBase:paired.has(pkg.titleId)||pkg.duplicateTitleId?null:(prepared.get(pkg.sourceFile)?{
        state:prepared.get(pkg.sourceFile).largeNeedsDeepValidation?
          'nas-base-deep-check-required':'nas-base-only-ready',
        packageSummary:prepared.get(pkg.sourceFile).packageSummary||[],
        updateAndAddonState:'source-present-unprepared',
        clientLaunchReady:false,publicWheelReady:false,
        receiptSha256:prepared.get(pkg.sourceFile).receiptSha256,
        sourceSha256:prepared.get(pkg.sourceFile).sourceSha256,
        layoutDigest:prepared.get(pkg.sourceFile).layoutDigest}:null),
      contentReference:pkg.duplicateTitleId?null:paired.get(pkg.titleId)||null,
      prepareBlockedReason:paired.has(pkg.titleId)?'BASE_PLUS_UPDATE_REFERENCE_USE_EXTRACTED_ROUTE':null,
    }));
    return res.json({packages,admitted:extracted.readRecorded().length,
      contentRoute:'NAS_EXTRACTED_REFERENCE',converterCapability:converterCapability ||
        {enabled:false,reason:'NUP_CONVERTER_NOT_CONFIGURED'},
      clientLaunchReady:false,publicWheelReady:false});
  });
  mgmt.get('/api/admin/switch2-source-catalog',(req,res)=>{
    if(!actor(req))return res.status(401).json({code:'UNAUTHORIZED'});
    res.setHeader('Cache-Control','no-store');
    try{return res.json(projectSourceCatalog({
      packages:listSwitch2RootNups(romsDir),folders:extracted.list(),
      references:references.recorded(),prepared:ready()
    }));}catch(error){return fail(res,error);}
  });
  mgmt.get('/api/admin/switch2-source-media-candidates',(req,res)=>{
    if(!actor(req))return res.status(401).json({code:'UNAUTHORIZED'});
    res.setHeader('Cache-Control','no-store');
    try{return res.json({candidates:projectSourceCatalog({
      packages:listSwitch2RootNups(romsDir),folders:extracted.list(),
      references:references.recorded(),prepared:ready()
    }).mediaCandidates,playable:false});}catch(error){return fail(res,error);}
  });
  mgmt.post('/api/admin/switch2-preparations',guardConfigCheck,(req,res)=>{
    if(!actor(req))return res.status(401).json({code:'UNAUTHORIZED'});
    const pkg=listSwitch2RootNups(romsDir).find(x=>x.sourceFile===req.body?.sourceFile);
    if(!pkg||!pkg.titleId||pkg.duplicateTitleId)
      return res.status(409).json({code:'ROOT_IDENTITY_NOT_UNIQUE'});
    if(pairs().has(pkg.titleId))
      return res.status(409).json({code:'BASE_PLUS_UPDATE_REFERENCE_USE_EXTRACTED_ROUTE'});
    if(!nupManager||typeof nupManager.capability!=='function'||
      nupManager.capability()?.enabled!==true)
      return res.status(409).json({code:'NUP_CONVERTER_NOT_CONFIGURED'});
    if(!stableRoot(pkg.sourceFile))
      return res.status(409).json({code:'SOURCE_STILL_SETTLING'});
    try{return res.status(202).json(nupManager.start(pkg.sourceFile,'admin:'+actor(req)));}
    catch(error){return fail(res,error);}
  });
  mgmt.get('/api/admin/switch2-extracted-candidates',(req,res)=>{
    if(!actor(req))return res.status(401).json({code:'UNAUTHORIZED'});
    res.setHeader('Cache-Control','no-store');
    try {
      const paired=pairs();
      const admitted=extracted.readRecorded().map(row=>({
        folder:row.sourceFolder,titleId:row.titleId,receiptSha256:row.receiptSha256,
        layoutDigest:row.layoutDigest,contentBytes:row.contentBytes,
        contentSelection:row.contentSelection,updateVersions:row.updateVersions,
        paired:paired.get(row.titleId)?.receiptSha256===row.receiptSha256,
        state:paired.get(row.titleId)?.receiptSha256===row.receiptSha256?
          paired.get(row.titleId).state:row.state,
        verifiedAtUtc:paired.get(row.titleId)?.verifiedAtUtc||null,
        adminReady:paired.get(row.titleId)?.adminReady===true,
        clientLaunchReady:false,publicWheelReady:false,
      }));
      return res.json({candidates:extracted.list(),admitted,
        publicationStatus:'per-client-launch-and-source-bound-art-pending'});
    } catch(error){return fail(res,error);}
  });
  mgmt.post('/api/admin/switch2-extracted-admissions',guardConfigCheck,async(req,res)=>{
    if(!actor(req))return res.status(401).json({code:'UNAUTHORIZED'});
    try {
      const row=await extracted.admit(req.body?.folder,req.body?.titleId);
      return res.status(201).json({folder:row.sourceFolder,titleId:row.titleId,
        receiptSha256:row.receiptSha256,layoutDigest:row.layoutDigest,
        contentSelection:row.contentSelection,updateVersions:row.updateVersions,
        state:'reference-recorded',adminReady:false,clientLaunchReady:false,publicWheelReady:false});
    } catch(error){return fail(res,error);}
  });
  mgmt.post('/api/admin/switch2-extracted-admissions/:titleId/verify',guardConfigCheck,(req,res)=>{
    const owner=actor(req);
    if(!owner)return res.status(401).json({code:'UNAUTHORIZED'});
    const row=references.recorded().find(x=>x.titleId===req.params.titleId);
    if(!row)return res.status(404).json({code:'REFERENCE_NOT_FOUND'});
    const existing=[...jobs.values()].find(x=>x.titleId===row.titleId&&x.state==='verifying');
    if(existing)return res.status(409).json({code:'VERIFY_ALREADY_RUNNING',jobId:existing.id});
    for(const [key,job] of jobs) if(job.state!=='verifying' &&
      Date.now()-Date.parse(job.endedAtUtc||job.startedAtUtc)>600000)jobs.delete(key);
    if(jobs.size>=8)return res.status(409).json({code:'VERIFY_QUEUE_FULL'});
    const id=crypto.randomUUID();
    const job={id,titleId:row.titleId,owner,state:'verifying',startedAtUtc:new Date().toISOString()};
    jobs.set(id,job);
    const worker=fork(path.join(__dirname,'switch2-admin-verify-worker.js'),
      [row.titleId,'/roms/switch2','/data/switch2/prepared','/data/switch2/prepared/reference-bindings.json'],
      {stdio:['ignore','ignore','ignore','ipc']});
    const timeout=setTimeout(()=>worker.kill('SIGKILL'),180000);
    worker.on('message',result=>{
      if(job.state!=='verifying')return;
      Object.assign(job,result,{state:result.ok?'ready':'failed',endedAtUtc:new Date().toISOString()});
    });
    worker.on('error',()=>{if(job.state==='verifying')Object.assign(job,{state:'failed',code:'VERIFY_WORKER_ERROR'});});
    worker.on('exit',()=>{
      clearTimeout(timeout);
      if(job.state==='verifying')Object.assign(job,{state:'failed',code:'VERIFY_WORKER_EXIT'});
    });
    return res.status(202).json({jobId:id,state:'verifying',titleId:row.titleId});
  });
  mgmt.get('/api/admin/switch2-extracted-admissions/verify/:jobId',(req,res)=>{
    const owner=actor(req);
    if(!owner)return res.status(401).json({code:'UNAUTHORIZED'});
    const job=jobs.get(req.params.jobId);
    if(!job||job.owner!==owner)return res.status(404).json({code:'JOB_NOT_FOUND'});
    return res.json(job);
  });
}
module.exports={mountSwitch2AdminPrep};

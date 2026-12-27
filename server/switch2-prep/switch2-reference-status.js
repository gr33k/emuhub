'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ID = /^[A-F0-9]{16}$/;
const SHA = /^[a-f0-9]{64}$/;
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
const identity = s => ({ dev:String(s.dev), ino:String(s.ino), size:String(s.size), mtimeNs:String(s.mtimeNs), ctimeNs:String(s.ctimeNs) });
const same = (a,b) => a && b && Object.keys(a).every(k => a[k] === b[k]);
function createReferenceStatus({ sourceRoot, managedRoot, bindingFile, extracted }) {
  if (![sourceRoot, managedRoot, bindingFile].every(path.isAbsolute)) throw new Error('absolute paths required');
  const cache = new Map();
  function recorded() {
    let bindings;
    try {
      const file = fs.lstatSync(bindingFile);
      if (!file.isFile() || file.isSymbolicLink() || file.size > 64 * 1024) return [];
      bindings = JSON.parse(fs.readFileSync(bindingFile, 'utf8'));
    } catch { return []; }
    if (bindings.schema !== 'emuhub.switch2.reference-bindings.v1' || !Array.isArray(bindings.items) || bindings.items.length > 64) return [];
    const seen = new Set(), rows = [];
    for (const b of bindings.items) {
      try {
        if (!ID.test(b.titleId || '') || seen.has(b.titleId) || !SHA.test(b.receiptSha256 || '') ||
            !SHA.test(b.layoutDigest || '') || !SHA.test(b.nupSha256 || '') || !SHA.test(b.equivalenceSha256 || '') ||
            b.sourceRoot !== sourceRoot || typeof b.sourceFolder !== 'string' ||
            path.basename(b.sourceFolder) !== b.sourceFolder || b.sourceFolder === '.' || b.sourceFolder === '..' ||
            typeof b.nupFile !== 'string' || path.basename(b.nupFile) !== b.nupFile ||
            !b.nupFile.endsWith('.nup') || !b.nupFile.includes('['+b.titleId+']') ||
            !Array.isArray(b.updateVersions) || !b.updateVersions.length ||
            !b.updateVersions.every(v => /^[1-9][0-9]{0,9}$/.test(v)) ||
            b.contentSelection !== 'base-plus-separate-updates' ||
            b.outputName !== b.titleId+'-'+b.layoutDigest+'.ref') continue;
        seen.add(b.titleId);
        const receiptFile = path.join(managedRoot,b.outputName,'receipt.json');
        const source = path.join(sourceRoot,b.sourceFolder);
        const nup = path.join(sourceRoot,b.nupFile);
        const rst = fs.lstatSync(receiptFile,{bigint:true});
        const sst = fs.lstatSync(source,{bigint:true});
        const nst = fs.lstatSync(nup,{bigint:true});
        if (!rst.isFile() || rst.isSymbolicLink() || rst.size > 64n*1024n*1024n ||
            !sst.isDirectory() || sst.isSymbolicLink() || !nst.isFile() || nst.isSymbolicLink() ||
            nst.nlink !== 1n || !same(identity(sst),b.sourceStat) || !same(identity(nst),b.nupStat)) continue;
        const key = [identity(rst),identity(sst),identity(nst),identity(fs.lstatSync(bindingFile,{bigint:true}))]
          .map(JSON.stringify).join('|');
        let hit = cache.get(b.titleId);
        if (!hit || hit.key !== key) {
          const bytes = fs.readFileSync(receiptFile);
          if (hash(bytes) !== b.receiptSha256) continue;
          const receipt = JSON.parse(bytes);
          if (receipt.schema !== 'emuhub.switch2.extracted-reference.v1' ||
              receipt.titleId !== b.titleId || receipt.sourceRoot !== sourceRoot ||
              receipt.sourceFolder !== b.sourceFolder || receipt.outputName !== b.outputName ||
              receipt.layoutDigest !== b.layoutDigest || receipt.contentSelection !== b.contentSelection ||
              JSON.stringify(receipt.updateVersions) !== JSON.stringify(b.updateVersions) ||
              !same(receipt.sourceStat,b.sourceStat) || !Array.isArray(receipt.files) ||
              receipt.files.length !== b.fileCount || receipt.contentBytes !== b.contentBytes ||
              receipt.clientLaunchMetadata !== null) continue;
          hit = { key, row: { titleId:b.titleId, sourceFolder:b.sourceFolder, sourceFile:b.nupFile,
            sourceVariants:['root-nup','extracted-folder'], contentSelection:b.contentSelection,
            updateVersions:b.updateVersions, contentBytes:b.contentBytes, fileCount:b.fileCount,
            layoutDigest:b.layoutDigest, receiptSha256:b.receiptSha256, nupSha256:b.nupSha256,
            equivalenceSha256:b.equivalenceSha256, state:'reference-recorded',
            launch:'not-launchable', clientLaunchMetadata:null, publicLaunchReady:false } };
          cache.set(b.titleId,hit);
        }
        let ready = null;
        try {
          const proofFile=path.join(managedRoot,b.outputName,'verified.json');
          const proofStat=fs.lstatSync(proofFile);
          if (proofStat.isFile() && !proofStat.isSymbolicLink() && proofStat.size <= 4096) {
            const proofBytes=fs.readFileSync(proofFile), proof=JSON.parse(proofBytes);
            if (proof.schema==='emuhub.switch2.admin-content-ready.v1' &&
                proof.titleId===b.titleId && proof.sourceRoot===sourceRoot &&
                proof.sourceFolder===b.sourceFolder && proof.receiptSha256===b.receiptSha256 &&
                proof.layoutDigest===b.layoutDigest && proof.fileCount===b.fileCount &&
                proof.contentBytes===b.contentBytes &&
                JSON.stringify(proof.updateVersions)===JSON.stringify(b.updateVersions) &&
                same(proof.sourceStat,b.sourceStat) && same(proof.nupStat,b.nupStat) &&
                typeof proof.verifiedAtUtc==='string' && proof.verifiedAtUtc.length < 48)
              ready={state:'nas-content-ready',adminReady:true,verifiedAtUtc:proof.verifiedAtUtc,
                verifiedReceiptSha256:hash(proofBytes)};
          }
        } catch { /* no durable full-tree proof: keep recorded state */ }
        rows.push(ready ? { ...hit.row, ...ready } : hit.row);
      } catch { /* Changed or unreadable source withdraws the row. */ }
    }
    return rows;
  }
  function verify(titleId) {
    if (!ID.test(titleId || '')) throw Object.assign(new Error('INVALID_TITLE_ID'),{code:'INVALID_TITLE_ID'});
    const row = recorded().find(x => x.titleId === titleId);
    if (!row) throw Object.assign(new Error('REFERENCE_NOT_FOUND'),{code:'REFERENCE_NOT_FOUND'});
    const full = extracted.readReady().find(x => x.titleId === titleId && x.sourceFolder === row.sourceFolder &&
      x.receiptSha256 === row.receiptSha256 && x.layoutDigest === row.layoutDigest);
    if (!full) throw Object.assign(new Error('REFERENCE_CHANGED'),{code:'REFERENCE_CHANGED'});
    const binding=JSON.parse(fs.readFileSync(bindingFile,'utf8')).items.find(x=>x.titleId===titleId);
    if (!binding || binding.receiptSha256!==row.receiptSha256) throw Object.assign(new Error('REFERENCE_CHANGED'),{code:'REFERENCE_CHANGED'});
    const proof={schema:'emuhub.switch2.admin-content-ready.v1',titleId,sourceRoot,
      sourceFolder:row.sourceFolder,sourceStat:binding.sourceStat,nupStat:binding.nupStat,
      receiptSha256:row.receiptSha256,layoutDigest:row.layoutDigest,
      fileCount:row.fileCount,contentBytes:row.contentBytes,updateVersions:row.updateVersions,
      verifiedAtUtc:new Date().toISOString(),clientLaunchMetadata:null,publicLaunchReady:false};
    const outputDir=path.join(managedRoot,titleId+'-'+row.layoutDigest+'.ref');
    const bytes=Buffer.from(JSON.stringify(proof)+'\n');
    const tmp=path.join(outputDir,'.verified-'+crypto.randomBytes(8).toString('hex')+'.tmp');
    const fd=fs.openSync(tmp,'wx',0o600);
    try { fs.writeFileSync(fd,bytes);fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    try { fs.renameSync(tmp,path.join(outputDir,'verified.json'));
      const d=fs.openSync(outputDir,'r');try{fs.fsyncSync(d);}finally{fs.closeSync(d);}
    } catch(error) { try {fs.unlinkSync(tmp);}catch{} throw error; }
    return { ...row, state:'nas-content-ready',adminReady:true,
      verifiedAtUtc:proof.verifiedAtUtc,verifiedReceiptSha256:hash(bytes) };
  }
  return { recorded, verify };
}
module.exports = { createReferenceStatus };

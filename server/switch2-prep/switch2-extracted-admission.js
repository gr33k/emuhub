'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { hashFile } = require('./switch2-nas-prepared');
const ID = /^[A-F0-9]{16}$/;
const SHA = /^[a-f0-9]{64}$/;
const LIMIT_FILES = 250000;
const LIMIT_BYTES = 128n * 1024n ** 3n;
const RESERVE = 32n * 1024n ** 3n;
const fail = name => Object.assign(new Error(name), { code: name });
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const statId = stat => ({ dev:String(stat.dev), ino:String(stat.ino), size:String(stat.size),
  mtimeNs:String(stat.mtimeNs), ctimeNs:String(stat.ctimeNs) });
const same = (a,b) => a && b && Object.keys(a).every(k => a[k] === b[k]);
const safeFolder = name => typeof name === 'string' && name.length <= 240 && name === path.basename(name) &&
  name !== '.' && name !== '..' && !/[\\\0-\x1f]/.test(name);
const claimedId = name => {
  const ids = [...name.matchAll(/\[([A-Fa-f0-9]{16})\]/g)];
  return ids.length === 1 ? ids[0][1].toUpperCase() : ids.length ? 'AMBIGUOUS' : null;
};
function npdmId(file) {
  const st = fs.lstatSync(file, { bigint:true });
  if (!st.isFile() || st.nlink !== 1n || st.size < 152n) throw fail('NPDM_UNSAFE');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const head = Buffer.alloc(128);
    if (fs.readSync(fd, head, 0, 128, 0) !== 128 || head.toString('ascii',0,4) !== 'META') throw fail('NPDM_META_MISSING');
    const offset = head.readUInt32LE(112);
    if (offset < 128 || BigInt(offset + 24) > st.size) throw fail('NPDM_ACI0_OFFSET');
    const aci = Buffer.alloc(24);
    if (fs.readSync(fd, aci, 0, 24, offset) !== 24 || aci.toString('ascii',0,4) !== 'ACI0') throw fail('NPDM_ACI0_MISSING');
    return aci.readBigUInt64LE(16).toString(16).toUpperCase().padStart(16,'0');
  } finally { fs.closeSync(fd); }
}
function verifiedExe(source, rel, expectedId = null) {
  const exefs = path.join(source, rel, 'exefs');
  const mainFile = path.join(exefs, 'main');
  const npdmFile = path.join(exefs, 'main.npdm');
  const dir = fs.lstatSync(path.join(source, rel), { bigint:true });
  const exeDir = fs.lstatSync(exefs, { bigint:true });
  const main = fs.lstatSync(mainFile, { bigint:true });
  if (!dir.isDirectory() || dir.isSymbolicLink() || !exeDir.isDirectory() ||
      exeDir.isSymbolicLink() || !main.isFile() || main.nlink !== 1n || main.size <= 0n)
    throw fail('EXEFS_UNSAFE');
  const id = npdmId(npdmFile);
  if (!ID.test(id) || (expectedId && id !== expectedId)) throw fail('TITLE_ID_MISMATCH');
  return id;
}
function entry(sourceRoot, name) {
  if (!safeFolder(name)) throw fail('FOLDER_UNSAFE');
  const root = path.join(sourceRoot, name);
  const st = fs.lstatSync(root, { bigint:true });
  if (!st.isDirectory() || st.isSymbolicLink()) throw fail('FOLDER_UNSAFE');
  const immediate = fs.readdirSync(root, { withFileTypes:true });
  if (immediate.length > 256) return { folder:name, state:'inspection-required', playable:false };
  const archives = immediate.filter(x => x.isFile() && /\.rar$/i.test(x.name)).length;
  const layered = immediate.some(x => x.name === 'base');
  const rel = layered ? 'base' : '';
  if (!fs.existsSync(path.join(root,rel,'exefs','main')) ||
      !fs.existsSync(path.join(root,rel,'exefs','main.npdm')))
    return { folder:name, state:archives ? 'archive-only-pending' : 'no-direct-exefs',
      archiveCount:archives, playable:false };
  try {
    const id = verifiedExe(root,rel), claim = claimedId(name);
    if (claim === 'AMBIGUOUS' || (claim && claim !== id)) throw fail('TITLE_ID_MISMATCH');
    const updates=[];
    if (layered && fs.existsSync(path.join(root,'updates'))) {
      const updateRoot=path.join(root,'updates');
      const updateStat=fs.lstatSync(updateRoot,{bigint:true});
      if (!updateStat.isDirectory() || updateStat.isSymbolicLink()) throw fail('UPDATE_ROOT_UNSAFE');
      const names=fs.readdirSync(updateRoot);
      if (names.length > 64) throw fail('UPDATE_COUNT_EXCEEDED');
      for (const version of names) {
        if (!/^[1-9][0-9]{0,9}$/.test(version)) throw fail('UPDATE_VERSION_UNSAFE');
        verifiedExe(root,path.join('updates',version),id);
        updates.push(version);
      }
    }
    return { folder:name, titleId:id, state:'direct-extracted-candidate',
      layout:layered ? 'base-with-updates' : 'direct', updateVersions:updates.sort((a,b)=>Number(a)-Number(b)),
      sourceStat:statId(st), archiveCount:archives, playable:false };
  } catch (error) { return { folder:name, state:error.code || 'IDENTITY_UNVERIFIED',
    archiveCount:archives, playable:false }; }
}
function listExtractedCandidates(sourceRoot) {
  let dirs;
  try {
    dirs = fs.readdirSync(sourceRoot, { withFileTypes:true }).filter(x => x.isDirectory());
  } catch (error) {
    // The Switch 2 volume is optional on a fresh installation.
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  if (dirs.length > 256) throw fail('SOURCE_ROOT_TOO_MANY_FOLDERS');
  return dirs.map(x => entry(sourceRoot, x.name))
    .filter(row => row.state === 'direct-extracted-candidate');
}
function tree(source) {
  const files = [], stack = ['']; let total = 0n;
  const top = fs.readdirSync(source);
  const layered = top.includes('base');
  if (top.some(name => layered ? name !== 'base' && name !== 'updates' :
      name !== 'exefs' && name !== 'romfs')) throw fail('EXTRACTED_TOP_LEVEL_UNSAFE');
  let dirs=0;
  while (stack.length) {
    const rel = stack.pop();
    for (const item of fs.readdirSync(path.join(source, rel), { withFileTypes:true })) {
      const child = rel ? rel+'/'+item.name : item.name;
      if (!child.split('/').every(p => p && p !== '.' && p !== '..' && p.length <= 255 && !/[\\\0-\x1f]/.test(p)))
        throw fail('EXTRACTED_PATH_UNSAFE');
      const st = fs.lstatSync(path.join(source,child), { bigint:true });
      if (st.isSymbolicLink()) throw fail('EXTRACTED_SYMLINK');
      if (st.isDirectory()) { if (++dirs > LIMIT_FILES) throw fail('EXTRACTED_BUDGET_EXCEEDED'); stack.push(child); }
      else if (st.isFile() && st.nlink === 1n) {
        files.push({ path:child, bytes:Number(st.size), sourceStat:statId(st) });
        total += st.size;
        if (files.length > LIMIT_FILES || total > LIMIT_BYTES) throw fail('EXTRACTED_BUDGET_EXCEEDED');
      } else throw fail('EXTRACTED_NODE_UNSAFE');
    }
  }
  return { files:files.sort((a,b) => a.path.localeCompare(b.path)), total };
}
async function ioGate() {
  const start = Date.now();
  while (true) {
    const pressure = await fs.promises.readFile('/proc/pressure/io','utf8');
    const value = Number(pressure.match(/full avg10=([0-9.]+)/)?.[1]);
    if (!Number.isFinite(value)) throw fail('IO_PRESSURE_UNKNOWN');
    if (value <= 15) return;
    if (Date.now()-start > 600000) throw fail('IO_PRESSURE_TIMEOUT');
    await new Promise(r => setTimeout(r,10000));
  }
}
function createExtractedAdmission({ sourceRoot, managedRoot, reserveBytes = RESERVE }) {
  if (![sourceRoot, managedRoot].every(path.isAbsolute)) throw new Error('absolute source/output roots required');
  function preflight(bytes) {
    const st = fs.lstatSync(managedRoot);
    if (!st.isDirectory() || st.isSymbolicLink()) throw fail('OUTPUT_ROOT_UNSAFE');
    const actual = fs.realpathSync(managedRoot), src = fs.realpathSync(sourceRoot);
    if (actual === src || actual.startsWith(src + path.sep)) throw fail('OUTPUT_OVERLAPS_SOURCE');
    const space = fs.statfsSync(managedRoot,{bigint:true});
    if (space.bavail*space.bsize < bytes + reserveBytes) throw fail('NO_SPACE');
  }
  async function hashedTree(source, planned) {
    const rows=[];
    for (const item of planned.files) {
      if (rows.length % 128 === 0) await ioGate();
      const file=path.join(source,item.path);
      const hashed=await hashFile(file,item.sourceStat,()=>false,ioGate);
      if (hashed.bytes !== item.bytes) throw fail('EXTRACTED_CHANGED');
      rows.push({ ...item, sha256:hashed.sha256 });
    }
    const after=tree(source);
    if (after.files.length !== rows.length || after.files.some((r,i)=>r.path!==rows[i].path || !same(r.sourceStat,rows[i].sourceStat)))
      throw fail('EXTRACTED_CHANGED');
    return rows;
  }
  // At most eight transfer indexes live for ten seconds. A fresh process always
  // rebuilds from the complete source tree before any file request.
  const transferIndexes = new Map();
  // Cheap Admin status: receipt and source-folder identity only. This does not
  // certify every nested source file; readReady() remains the full-tree gate.
  function readRecorded() {
    let names;
    try { names=fs.readdirSync(managedRoot).filter(n=>/^[A-F0-9]{16}-[a-f0-9]{64}\.ref$/.test(n)); }
    catch { return []; }
    if (names.length > 64) return [];
    return names.flatMap(name => {
      try {
        const dir=fs.lstatSync(path.join(managedRoot,name),{bigint:true});
        const file=path.join(managedRoot,name,'receipt.json'), st=fs.lstatSync(file,{bigint:true});
        if (!dir.isDirectory() || dir.isSymbolicLink() || !st.isFile() || st.isSymbolicLink() ||
            st.size > 64n*1024n*1024n) return [];
        const bytes=fs.readFileSync(file), row=JSON.parse(bytes);
        if (row.schema!=='emuhub.switch2.extracted-reference.v1' || row.outputName!==name ||
            row.sourceRoot!==sourceRoot || row.format!=='extracted-dir-reference' ||
            !ID.test(row.titleId || '') || !SHA.test(row.layoutDigest || '') ||
            name!==row.titleId+'-'+row.layoutDigest+'.ref' || !safeFolder(row.sourceFolder) ||
            !Array.isArray(row.files) || row.files.length > LIMIT_FILES ||
            !Number.isSafeInteger(row.contentBytes) || row.contentBytes < 0 ||
            row.clientLaunchMetadata!==null) return [];
        const current=entry(sourceRoot,row.sourceFolder);
        if (current.state!=='direct-extracted-candidate' || current.titleId!==row.titleId ||
            current.layout!==row.layout ||
            JSON.stringify(current.updateVersions)!==JSON.stringify(row.updateVersions) ||
            !same(current.sourceStat,row.sourceStat)) return [];
        return [{ sourceFolder:row.sourceFolder, titleId:row.titleId,
          layoutDigest:row.layoutDigest, receiptSha256:sha(bytes),
          contentBytes:row.contentBytes, contentSelection:row.contentSelection,
          updateVersions:row.updateVersions, state:'reference-recorded',
          clientLaunchMetadata:null, publicLaunchReady:false }];
      } catch { return []; }
    });
  }
  function readReady() {
    let names;
    try { names=fs.readdirSync(managedRoot).filter(n=>/^[A-F0-9]{16}-[a-f0-9]{64}\.ref$/.test(n)); }
    catch { return []; }
    if (names.length > 64) return [];
    return names.flatMap(name => {
      try {
        const file=path.join(managedRoot,name,'receipt.json'), st=fs.lstatSync(file);
        if (!st.isFile() || st.size > 64*1024*1024) return [];
        const bytes=fs.readFileSync(file), row=JSON.parse(bytes);
        if (row.schema!=='emuhub.switch2.extracted-reference.v1' || row.outputName!==name ||
            row.sourceRoot!==sourceRoot || row.format!=='extracted-dir-reference' ||
            !ID.test(row.titleId || '') || !SHA.test(row.layoutDigest || '') || !safeFolder(row.sourceFolder) ||
            !Array.isArray(row.files) || row.files.length > LIMIT_FILES ||
            !Number.isSafeInteger(row.contentBytes) || row.contentBytes < 0 ||
            row.clientLaunchMetadata !== null) return [];
        const paths=new Set();
        let bytesTotal=0;
        for (const item of row.files) {
          if (typeof item.path!=='string' || !item.path.split('/').every(part =>
                part && part!=='.' && part!=='..' && !/[\\\0-\x1f]/.test(part)) ||
              paths.has(item.path) || !Number.isSafeInteger(item.bytes) || item.bytes < 0 ||
              !SHA.test(item.sha256 || '') || !item.sourceStat) return [];
          paths.add(item.path); bytesTotal += item.bytes;
        }
        if (bytesTotal!==row.contentBytes ||
            row.layoutDigest!==sha(Buffer.from(JSON.stringify(row.files.map(({path,bytes,sha256})=>({path,bytes,sha256}))))))
          return [];
        const current=entry(sourceRoot,row.sourceFolder);
        if (current.state!=='direct-extracted-candidate' || current.titleId!==row.titleId ||
            current.layout!==row.layout ||
            JSON.stringify(current.updateVersions)!==JSON.stringify(row.updateVersions) ||
            !same(current.sourceStat,row.sourceStat)) return [];
        const planned=tree(path.join(sourceRoot,row.sourceFolder));
        if (planned.total!==BigInt(row.contentBytes) || planned.files.length!==row.files.length ||
            planned.files.some((r,i)=>r.path!==row.files[i].path ||
              r.bytes!==row.files[i].bytes || !same(r.sourceStat,row.files[i].sourceStat))) return [];
        row.receiptSha256=sha(bytes);
        return [row];
      } catch { return []; }
    });
  }
  async function admit(folder, expectedTitleId) {
    if (!ID.test(expectedTitleId || '')) throw fail('TITLE_ID_REQUIRED');
    const candidate=entry(sourceRoot,folder);
    if (candidate.state==='archive-only-pending') throw fail('ARCHIVE_ONLY_PENDING');
    if (candidate.state!=='direct-extracted-candidate' || candidate.titleId!==expectedTitleId)
      throw fail('EXTRACTED_IDENTITY_MISMATCH');
    if (readRecorded().some(r=>r.sourceFolder===folder && r.titleId===expectedTitleId)) throw fail('ALREADY_ADMITTED');
    const source=path.join(sourceRoot,folder), planned=tree(source);
    const manifestBudget=BigInt(Math.max(1024*1024,planned.files.length*320));
    preflight(manifestBudget);
    const files=await hashedTree(source,planned);
    if (!same(statId(fs.lstatSync(source,{bigint:true})),candidate.sourceStat) ||
        entry(sourceRoot,folder).state !== 'direct-extracted-candidate')
      throw fail('EXTRACTED_CHANGED');
    const layoutDigest=sha(Buffer.from(JSON.stringify(files.map(({path,bytes,sha256})=>({path,bytes,sha256})))));
    const outputName=expectedTitleId+'-'+layoutDigest+'.ref';
    const receipt={ schema:'emuhub.switch2.extracted-reference.v1', titleId:expectedTitleId,
      sourceFolder:folder, sourceRoot, sourceStat:candidate.sourceStat, format:'extracted-dir-reference',
      contentSelection:candidate.layout === 'base-with-updates' ? 'base-plus-separate-updates' : 'direct-extracted',
      layout:candidate.layout, updateVersions:candidate.updateVersions, outputName, layoutDigest, contentBytes:Number(planned.total),
      files, clientLaunchMetadata:null, createdUtc:new Date().toISOString() };
    const bytes=Buffer.from(JSON.stringify(receipt)+'\n');
    if (bytes.length > 64*1024*1024) throw fail('MANIFEST_TOO_LARGE');
    preflight(BigInt(bytes.length));
    const tmp=path.join(managedRoot,'.'+crypto.randomBytes(16).toString('hex')+'.tmp');
    fs.mkdirSync(tmp,{mode:0o700});
    const fd=fs.openSync(path.join(tmp,'receipt.json'),'wx',0o600);
    try { fs.writeFileSync(fd,bytes); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    const tmpFd=fs.openSync(tmp,'r'); try { fs.fsyncSync(tmpFd); } finally { fs.closeSync(tmpFd); }
    if (fs.existsSync(path.join(managedRoot,outputName))) throw fail('REFERENCE_EXISTS');
    fs.renameSync(tmp,path.join(managedRoot,outputName));
    const rootFd=fs.openSync(managedRoot,'r'); try { fs.fsyncSync(rootFd); } finally { fs.closeSync(rootFd); }
    return { ...receipt, receiptSha256:sha(bytes) };
  }
  async function manifest(titleId) {
    if (!ID.test(titleId || '')) throw fail('INVALID_TITLE_ID');
    const row=readReady().find(r=>r.titleId===titleId);
    if (!row) throw fail('REFERENCE_NOT_FOUND');
    const source=path.join(sourceRoot,row.sourceFolder);
    const actual=await hashedTree(source,{files:row.files});
    const digest=sha(Buffer.from(JSON.stringify(actual.map(({path,bytes,sha256})=>({path,bytes,sha256})))));
    if (digest!==row.layoutDigest) throw fail('EXTRACTED_CHANGED');
    return row;
  }
  function transferIndex(titleId) {
    if (!ID.test(titleId || '')) throw fail('INVALID_TITLE_ID');
    let cached=transferIndexes.get(titleId);
    if (!cached || Date.now()>=cached.expiresAt) {
      const row=readReady().find(item=>item.titleId===titleId);
      if (!row) throw fail('REFERENCE_NOT_FOUND');
      const receiptFile=path.join(managedRoot,row.outputName,'receipt.json');
      cached={ row, files:new Map(row.files.map(item=>[item.path,item])),
        receiptStat:statId(fs.lstatSync(receiptFile,{bigint:true})),
        expiresAt:Date.now()+10000 };
      transferIndexes.delete(titleId);
      transferIndexes.set(titleId,cached);
      while (transferIndexes.size>8) transferIndexes.delete(transferIndexes.keys().next().value);
    }
    const receiptFile=path.join(managedRoot,cached.row.outputName,'receipt.json');
    try {
      if (!same(statId(fs.lstatSync(receiptFile,{bigint:true})),cached.receiptStat) ||
          !same(statId(fs.lstatSync(path.join(sourceRoot,cached.row.sourceFolder),{bigint:true})),
            cached.row.sourceStat)) throw fail('EXTRACTED_CHANGED');
    } catch (error) {
      transferIndexes.delete(titleId);
      throw error;
    }
    return cached;
  }
  async function fileFor(titleId, relative) {
    if (typeof relative!=='string' || !relative.split('/').every(p=>p && p!=='.' && p!=='..' && !/[\\\0-\x1f]/.test(p)))
      throw fail('INVALID_PATH');
    const index=transferIndex(titleId);
    const expected=index.files.get(relative);
    if (!expected) throw fail('INVALID_PATH');
    const file=path.join(sourceRoot,index.row.sourceFolder,relative);
    const actual=await hashFile(file,expected.sourceStat,()=>false,ioGate);
    if (actual.bytes!==expected.bytes || actual.sha256!==expected.sha256) {
      transferIndexes.delete(titleId);
      throw fail('EXTRACTED_CHANGED');
    }
    return { file, row:index.row, fileSha256:actual.sha256 };
  }
  return { list:()=>listExtractedCandidates(sourceRoot), admit, readRecorded, readReady, manifest, fileFor };
}
module.exports={ createExtractedAdmission, listExtractedCandidates, npdmId };

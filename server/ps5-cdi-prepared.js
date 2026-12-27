'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const rows = new Map(require('./native-media-catalog.cjs').load('cdi-catalog.json', 'rows').map(row => [row.source, row]));
const jobs = new Map();
const failedAt = new Map();
let active = null;
function ioFull() {
  try {
    const line = fs.readFileSync('/proc/pressure/io', 'utf8').split('\n')[1] || '';
    return Number(line.match(/avg10=([0-9.]+)/)?.[1] ?? 0);
  } catch { return 0; }
}
const id = source => crypto.createHash('sha256').update(source).digest('hex').slice(0, 24);
function identity(st) { return { dev: Number(st.dev), ino: Number(st.ino), size: Number(st.size), mtimeNs: st.mtimeNs.toString(), ctimeNs: st.ctimeNs.toString() }; }
function stat(file) { const s=fs.lstatSync(file,{bigint:true}); if (!s.isFile() || s.isSymbolicLink() || s.nlink!==1n) throw Error('non_regular'); return identity(s); }
function same(a,b) { return ['dev','ino','size','mtimeNs','ctimeNs'].every(k=>a[k]===b[k]); }
function cached(row, romsRoot, dataRoot) {
  try {
    const root=path.join(dataRoot,'ps5-prepared','cdi'); const stem=id(row.source);
    const file=path.join(root,stem+'.chd'); const record=JSON.parse(fs.readFileSync(path.join(root,stem+'.json'),'utf8'));
    if (record.version!==1 || record.source!==row.source || !same(stat(path.join(romsRoot,'cdi',row.source)),record.sourceStat) ||
        !same(stat(file),record.chdStat) || record.chdBytes<16) return null;
    const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
    const magic=Buffer.alloc(8); fs.readSync(fd,magic,0,8,0); fs.closeSync(fd);
    return magic.toString('ascii')==='MComprHD' ? { filePath:file, bytes:record.chdBytes } : null;
  } catch { return null; }
}
function status(source, romsRoot, dataRoot, opts={}) {
  const row=rows.get(source);
  if (!row) return 'UNKNOWN';
  if (!row.eligible) return 'HELD_SOLID_MULTITRACK';
  if (cached(row,romsRoot,dataRoot)) return 'READY';
  const existing=jobs.get(source);
  if (existing==='FAILED' && Date.now()-failedAt.get(source)>30000) jobs.delete(source);
  else if (existing) return existing==='READY' ? 'FAILED' : existing;
  if (active) return 'BUSY';
  if (opts.start===false) return 'MISSING';
  if ((opts.ioFull ?? ioFull()) >= 10) return 'BUSY';
  active=source; jobs.set(source,'PREPARING');
  const child=(opts.spawn ?? spawn)('python3',[path.join(__dirname,'ps5-cdi-worker.py'),source,path.join(romsRoot,'cdi'),dataRoot,require('./native-media-catalog.cjs').file('cdi-catalog.json')],{stdio:'ignore'});
  child.once('error',()=>{ jobs.set(source,'FAILED'); failedAt.set(source,Date.now()); active=null; });
  child.once('exit',code=>{ const state=code===0 && cached(row,romsRoot,dataRoot) ? 'READY':'FAILED'; jobs.set(source,state); if (state==='FAILED') failedAt.set(source,Date.now()); active=null; });
  return 'PREPARING';
}
function resolve(source, romsRoot, dataRoot) { const row=rows.get(source); return row && row.eligible ? cached(row,romsRoot,dataRoot) : null; }
module.exports={status,resolve,rows};

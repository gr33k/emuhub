'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const folders = new Map([['wheel','transparent'],['steel','silver'],['carbon','carbon']]);
const types = new Map([['wheel',['wheel','wheel-hd']],['steel',['wheel-steel']],['carbon',['wheel-carbon']]]);
async function stat(file) {
  try { return await fs.lstat(file); }
  catch (e) { if (e.code !== 'ENOENT') throw e; return null; }
}
async function safeDir(dir, create) {
  let st = await stat(dir);
  if (!st && create) {
    await fs.mkdir(dir).catch(e => { if (e.code !== 'EEXIST') throw e; });
    st = await stat(dir);
  }
  if (st && !st.isDirectory()) throw new Error('Invalid wheel folder');
  return Boolean(st);
}
async function identity(file) {
  const s = await stat(file);
  if (!s) return null;
  if (!s.isFile() || s.size > 32 * 1024 * 1024) throw new Error('Invalid wheel file');
  return [s.dev,s.ino,s.size,s.ctimeMs,s.mtimeMs].join('-');
}
async function replace(src, dst, prior) {
  const tmp = path.join(path.dirname(dst), '.wheel-' + randomUUID() + '.tmp');
  try {
    await fs.copyFile(src, tmp, fs.constants.COPYFILE_EXCL);
    if (await identity(dst) !== prior) throw new Error('Wheel changed during scrape');
    await fs.rename(tmp,dst);
  } finally { await fs.rm(tmp,{force:true}); }
}
const digest = async file => createHash('sha256').update(await fs.readFile(file)).digest('hex');
function createWheelStore(root, index) {
  function paths(dest,style) {
    const parent = path.dirname(dest);
    const system = path.dirname(parent);
    const folder = folders.get(style);
    if (!folder || path.dirname(system) !== path.resolve(root) || path.basename(parent) !== 'logos' ||
        path.extname(dest) !== '.png' || path.resolve(dest) !== dest) throw new Error('Invalid wheel path');
    return { parent, system, dir:path.join(parent,folder), file:path.join(parent,folder,path.basename(dest)) };
  }
  async function missingIndex(parent,style,art) {
    const {system,dir} = paths(path.join(parent,'sample.png'),style);
    const logos = new Set();
    if (await safeDir(system,false) && await safeDir(parent,false) && await safeDir(dir,false)) {
      const names = (await fs.readdir(dir,{withFileTypes:true}))
        .filter(v => v.isFile() && v.name.endsWith('.png')).map(v => v.name);
      const valid = (await index.scan(dir,names,{fullPng:true,fresh:true})).valid;
      // An old active badge and a saved clear logo are different selections.
      // Limit comparisons to this scan and stream one pair at a time.
      for (const name of names) {
        const key = name.toLowerCase();
        if (!valid.has(key) || !art.logos?.has(key)) continue;
        const active = path.join(parent,name), selected = path.join(dir,name);
        const a = await stat(active), b = await stat(selected);
        if (a?.isFile() && b?.isFile() && a.size===b.size && a.size<=32*1024*1024 &&
            await digest(active)===await digest(selected)) logos.add(key);
      }
    }
    return {...art,logos};
  }
  async function use(dest,style,_activate,fetchLogo) {
    const {system,parent,dir,file} = paths(dest,style);
    if (!await safeDir(system,false) || !await safeDir(parent,false)) throw new Error('Missing wheel directory');
    const current = await identity(dest);

    const exists = await safeDir(dir,Boolean(fetchLogo));
    const old = exists && await identity(file);
    let result;
    // A normal scan must not leave a known alternate on the shared URL
    // when ScreenScraper has no plain wheel. Preserve untyped custom art.
    async function missing(result) {
      if (style !== 'wheel' || !current || !await matchesOther(dest)) return result;
      await preserve(dest,parent);
      if (await identity(dest)!==current) throw new Error('Wheel changed during selection');
      await fs.unlink(dest);
      return {...result,activated:true};
    }
    async function matchesOther(candidate) {
      const checked = await identity(candidate);
      if (!checked) throw new Error('Missing wheel variant');
      for (const name of folders.values()) {
        const other = path.join(parent,name);
        if (other===dir || !await safeDir(other,false)) continue;
        const variant = path.join(other,path.basename(dest));
        if (await identity(variant) && (await stat(variant)).size === (await stat(candidate)).size &&
            await digest(variant)===await digest(candidate))
          return true;
      }
      return false;
    }
    async function rejectConflictingVariant(candidate) {
      const checked = await identity(candidate);
      if (await matchesOther(candidate)) throw new Error('Wheel already belongs to another style');
      if (await identity(candidate)!==checked) throw new Error('Wheel changed during selection');
    }
    if (fetchLogo) {
      // Stage next to the active file to retain the normal logo optimizer.
      const tmp = path.join(parent,'.wheel-' + randomUUID() + '.png');
      try {
        result = await fetchLogo(tmp);
        if (!result.found) return missing(result);
        if (!types.get(style).includes(result.mediaType))
          throw new Error('Provider returned the wrong wheel style');
        if (!await identity(tmp) || !(await index.inspect(tmp)).valid) throw new Error('Invalid downloaded wheel');
        await rejectConflictingVariant(tmp);
        if (await identity(dest) !== current) throw new Error('Wheel changed during download');
        if (old && (await index.inspect(file)).valid && await digest(file) !== await digest(tmp))
          await preserve(file,dir);
        await replace(tmp,file,old);
      } finally { await fs.rm(tmp,{force:true}); }
    } else {
      if (!old || !(await index.inspect(file)).valid) return missing({found:false});
      await rejectConflictingVariant(file);
      result = {found:true,cached:true};
    }
    // A successful missing scan must also activate the selected style.
    if (await identity(dest)!==current) throw new Error('Wheel changed during selection');
    if (current && await digest(dest) === await digest(file)) return result;
    if (current) {
      const hash = await digest(dest);
      let retained = false;
      for (const name of folders.values()) {
        const other = path.join(parent,name);
        const variant = path.join(other,path.basename(dest));
        if (await safeDir(other,false) && await identity(variant) && await digest(variant) === hash) {
          retained = true; break;
        }
      }
      if (!retained) await preserve(dest,parent);
    }
    await replace(file,dest,current);
    return {...result,activated:true};
  }
  async function preserve(src,parent) {
    const dir = path.join(parent,'originals');
    await safeDir(dir,true);
    const hash = await digest(src);
    const backup = path.join(dir,hash);
    await safeDir(backup,true);
    const target = path.join(backup,path.basename(src));
    if (!await identity(target)) await replace(src,target,null);
    if (await digest(target) !== hash) throw new Error('Original wheel was not preserved');
  }
  return { missingIndex, use };
}
module.exports = {createWheelStore};

'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {listSwitch2RootNups}=require('./switch2-package-inventory');
const ID=/^[0-9A-F]{16}$/;
function createNativeBetaCatalog({romsDir}) {
  if (!path.isAbsolute(romsDir)) throw new Error('SWITCH2_CATALOG_ROOT_INVALID');
  function project() {
    const roots=listSwitch2RootNups(romsDir);
    if (roots.length>128) throw new Error('SWITCH2_ROOT_COUNT_INVALID');
    const rows=[];
    for(const root of roots) {
      if (!ID.test(root.titleId||'')||root.duplicateTitleId||
          root.launch!=='not-launchable'||typeof root.sourceFile!=='string'||
          root.sourceFile.includes('/')||root.sourceFile.includes('\\')||
          /[\t\r\n\x00-\x1f]/.test(root.sourceFile)||
          !root.sourceFile.toLowerCase().endsWith('.nup')) continue;
      const file=path.join(romsDir,'switch2',root.sourceFile);
      const stat=fs.lstatSync(file,{bigint:true});
      if (!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1n||
          stat.size<128n||stat.size>BigInt(Number.MAX_SAFE_INTEGER)) continue;
      const title=root.sourceFile.replace(/\.nup$/i,'')
        .replace(/\[[0-9A-Fa-f]{16}\]/g,'')
        .replace(/\[v[0-9]+\]/gi,'').trim();
      if (!title||title.length>120||/[\x00-\x1f]/.test(title)) continue;
      const identity=[stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs]
        .map(String).join(':');
      rows.push({key:'nup:'+root.titleId,titleId:root.titleId,title,
        sourceFile:root.sourceFile,bytes:String(stat.size),
        sourceUrl:'/roms/switch2/'+encodeURIComponent(root.sourceFile),
        sourceRevision:crypto.createHash('sha256').update(identity).digest('hex'),
        nativeBetaStatus:'beta',playReady:false,mediaStatus:'pending'});
    }
    rows.sort((a,b)=>a.titleId.localeCompare(b.titleId));
    return {schema:'emuhub.switch2.native-beta.catalog.v1',
      sourceInventoryOnly:true,playReady:false,rows};
  }
  function body() {
    const rows=project().rows;
    return 'EHNS2CAT1\n'+rows.map(row=>[
      row.key,row.title,row.sourceFile,row.bytes,row.titleId,
    ].join('\t')+'\n').join('');
  }
  return {project,body};
}
module.exports={createNativeBetaCatalog};

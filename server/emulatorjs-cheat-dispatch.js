'use strict';

// Only patch recognized EmulatorJS shapes. Do not leave a custom build half-rewritten.
function replaceTogether(source, edits) {
  let result = source;
  for (const [before, after] of edits) {
    if (result.indexOf(before) < 0 || result.indexOf(before) !== result.lastIndexOf(before)) return source;
    result = result.replace(before, () => after);
  }
  return result;
}

function checkedOnly(source, minified, threeDS) {
  if (source.includes('syncEnabledCheats()')) return source;
  const player = threeDS ? 'this.ejs' : 'this';
  const start = minified ? 'updateCheatUI(){' : '    updateCheatUI() {';
  const pos = source.indexOf(start);
  if (pos === -1) return source;
  const reset = player + '.gameManager.resetCheat();';
  const end = source.indexOf(reset, pos);
  if (end < 0 || end - pos > 4096) return source;
  const body = source.slice(pos, end + reset.length);
  const index = threeDS ? 'n' : 's';
  const flag = threeDS ? 't' : 'e';
  // Some cores install even disabled entries. Clear on each change and replay
  // only explicit selections, preserving the UI's indexes and saved choices.
  const fixed = replaceTogether(body, minified ? [
    [player + '.cheatChanged(a.checked,i,' + index + ')', 'this.syncEnabledCheats()'],
    [player + '.cheatChanged(!1,i,' + index + '),', ''],
    [',' + player + '.cheatChanged(' + flag + ',i,' + index + ')', ''],
    [reset, 'this.syncEnabledCheats();'],
    [start, 'syncEnabledCheats(){const r=' + player + ';if(!r.gameManager)return;r.gameManager.resetCheat();r.cheats.forEach((c,i)=>{if(c.checked===true)r.cheatChanged(true,c.code,i)})}' + start],
  ] : [
    [player + '.cheatChanged(input.checked, code, i);', 'this.syncEnabledCheats();'],
    ['                    ' + player + '.cheatChanged(false, code, i);\n', ''],
    ['            ' + player + '.cheatChanged(checked, code, i);\n', ''],
    [reset, 'this.syncEnabledCheats();'],
    [start, `    syncEnabledCheats() {
        const runtime = ${player};
        if (!runtime.gameManager) return;
        // Some cores install even disabled codes. Clear first and replay checked entries only.
        runtime.gameManager.resetCheat();
        runtime.cheats.forEach((entry, index) => {
            if (entry.checked === true) runtime.cheatChanged(true, entry.code, index);
        });
    }
${start}`],
  ]);
  return source.slice(0, pos) + fixed + source.slice(pos + body.length);
}

function repairCheatDispatch(source, { minified = false, threeDS = false } = {}) {
  const fixed = checkedOnly(source, minified, threeDS);
  if (threeDS || fixed.includes('const legacyRev')) return fixed;
  // FCEUmm shares its build report across graphics variants. Refresh only
  // the legacy package, not unrelated caches or explicitly mapped URLs.
  return replaceTogether(fixed, minified ? [
    ['if(!this.debug){const i=await this.storage.core.get(s);',
      'const legacyRev="fceumm-legacy-wasm.data"===s&&!this.config.filePaths?.[s]?"?rev=f1054b094e71":"";if(legacyRev)e.buildStart+=legacyRev;if(!this.debug){const i=await this.storage.core.get(s);'],
    ['const o="cores/"+s;', 'const o="cores/"+s+legacyRev;'],
  ] : [
    ['            if (!this.debug) {\n                const result = await this.storage.core.get(filename);',
      `            // The legacy FCEUmm package shares its report with the WebGL2 build.
            const legacyRev = filename === "fceumm-legacy-wasm.data" && !this.config.filePaths?.[filename] ? "?rev=f1054b094e71" : "";
            if (legacyRev) rep.buildStart += legacyRev;
            if (!this.debug) {
                const result = await this.storage.core.get(filename);`],
    ['const corePath = "cores/" + filename;', 'const corePath = "cores/" + filename + legacyRev;'],
  ]);
}

module.exports = { repairCheatDispatch };

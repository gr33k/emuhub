'use strict';

// Offline evidence for the release review. Never grant publication based on a hash.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function report(inventory, server, kit) {
  const manifest = json(path.join(kit, 'manifest.json'));
  const builds = json(path.join(server, 'core-notices/web-builds.json'));
  const checked = new Map();
  function source(record) {
    assert.ok(record && /^[a-f0-9]{40}$/.test(record.rev), 'Missing exact source');
    const { id, rev, sha256 } = record;
    assert.match(id, /^[\w.-]+\/[\w.-]+$/);
    const file = path.join(kit, 'sources', id.replace('/', '_') + '-' + rev + '.tar.gz');
    if (!checked.has(file)) checked.set(file, sha(file));
    assert.equal(checked.get(file), sha256, id + ' source mismatch');
    return { id, rev, file };
  }
  const frontends = new Map();
  const rows = [];
  for (const item of inventory.artifacts) {
    if (!item.gaps.includes('review use restrictions')) continue;
    const name = path.basename(item.path);
    const dir = path.dirname(item.path);
    assert.ok(!path.isAbsolute(dir) && !dir.split(path.sep).includes('..'));
    const pair = builds.entries.find(x => x.path === item.path);
    let core, frontend;
    if (Object.hasOwn(manifest.pins, name)) {
      assert.equal(item.sha256, manifest.pins[name], name);
      const pins = manifest.top.filter(x => x.files.includes(name));
      core = source(pins.find(x => !/\/(RetroArch|rcheevos)$/i.test(x.id)));
      frontend = source(pins.find(x => x.id === 'EmulatorJS/RetroArch'));
    } else if (pair) {
      assert.equal(item.sha256, pair.sha256, name);
      assert.equal(pair.match, 'embedded');
      core = source(builds.inputs.find(x => x.rev === pair.core));
      frontend = source(builds.inputs.find(x => x.rev === pair.frontend));
    } else {
      const meta = path.join(server, dir, 'build.json');
      assert.equal(item.sha256, sha(path.join(server, item.path)), name);
      assert.equal(item.buildInfoSha256, sha(meta), name);
      const data = json(meta);
      const link = field => source(manifest.additionalSources.find(x =>
        x.rev === data[field] && x.files.includes(path.basename(dir) + '/' + field)));
      core = link('upstreamCommit');
      frontend = link('retroarchCommit');
    }
    assert.equal(frontend.id, 'EmulatorJS/RetroArch');
    if (!frontends.has(frontend.rev)) {
      const read = file => execFileSync('tar', ['-xOzf', frontend.file,
        'RetroArch-' + frontend.rev + '/' + file], { encoding: 'utf8', timeout: 30000 });
      const make = read('Makefile.emulatorjs').split('\n');
      const line = make.findIndex(x => x.includes('$(LD)') &&
        x.includes('$(RARCH_OBJ)') && x.includes('$(libretro_new)'));
      assert.ok(line >= 0 && make.some(x => x.includes('libretro_emscripten.a')),
        'Recheck link recipe: ' + frontend.rev);
      assert.match(read('COPYING'), /Version 3, 29 June 2007/);
      frontends.set(frontend.rev, { revision: frontend.rev, makefileLine: line + 1 });
    }
    rows.push({ name, sha256: item.sha256, core: core.id, revision: core.rev, frontend: frontend.rev });
  }
  assert.ok(rows.length, 'No restricted items found; check the inventory first');
  return { status: 'review required', frontends: [...frontends.values()], rows };
}

if (require.main === module) {
  const [inventory, server, kit] = process.argv.slice(2);
  console.log(JSON.stringify(report(json(inventory), server, kit), null, 2));
  process.exitCode = 2;
}
module.exports = { report };

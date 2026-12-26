const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const route = source.split("mgmt.get('/api/admin/media-list/:system', ")[1].split('\n});')[0] + '\n}';

test('Library Manager reconciles PS3ISO against config without creating launch entries', async (t) => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'library-ps3-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'ps3', 'PS3ISO');
  const items = { Folder: { title: 'Folder' }, alias: { source_file: 'PS3ISO/Other.iso' } };
  const art = { logos: new Set(['bejeweled 3.png']), backgrounds: new Set(), corners: new Set(), videos: new Set(), bezels: new Set() };
  const handler = vm.runInNewContext(source.match(/function isSafeMediaKey[^]*?\n\}/)[0] + '\n(' + route + ')', {
    fs, path, ROMS_DIR: root, getConfigPath: () => root, readJson: () => ({ items }),
    accountStore: { listFavorites: () => [] }, getArtIndex: () => art,
    prettifyRemoteGameTitle: (title, key) => title || key, getKnownGameCompatibility: () => null,
    mediaStorageIndex: { getSnapshot: () => ({ systems: {} }) },
  });
  async function list() {
    let games;
    await handler({ params: { system: 'ps3' }, accountAuth: { user: { id: 'fixture' } } },
      { setHeader() {}, json(data) { games = Array.from(data.games); } });
    return games;
  }
  assert.equal((await list()).length, 2);
  fs.mkdirSync(dir, { recursive: true });
  for (const file of ['Bejeweled 3.ISO', 'folder.iso', 'other.iso', '.hidden.iso', 'disc.iso.part']) {
    fs.writeFileSync(path.join(dir, file), '');
  }
  fs.mkdirSync(path.join(dir, 'not-a-file.iso'));
  fs.symlinkSync('Bejeweled 3.ISO', path.join(dir, 'link.iso'));
  const rows = await list();
  assert.deepEqual(rows.map(g => g.name), ['Folder', 'alias', 'Bejeweled 3']);
  assert.equal(rows[2].ps3Iso, true);
  assert.equal(rows[2].hasLogo, true);
  assert.equal(rows[2].sourceFile, 'PS3ISO/Bejeweled 3.ISO');
  assert.deepEqual(Object.keys(items), ['Folder', 'alias']);
  fs.unlinkSync(path.join(dir, 'Bejeweled 3.ISO'));
  assert.equal((await list()).length, 2);
});

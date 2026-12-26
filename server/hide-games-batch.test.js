'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const start = source.indexOf("mgmt.post('/api/admin/hide-games-batch'");
const end = source.indexOf('// Get hidden games for a system', start);
assert.ok(start > 0 && end > start, 'batch route must exist');

function setup(items = { first: {}, second: {} }) {
  const saves = [];
  const routes = new Map();
  const context = vm.createContext({
    mgmt: { post: (route, handler) => routes.set(route, handler) },
    sanitizeId: (value) => String(value).replace(/[^a-z0-9_-]/gi, ''),
    getConfigPath: () => '/config/test.json',
    fs: { existsSync: () => true },
    readJson: () => ({ items }),
    loadHiddenGames: () => new Set(['previous']),
    saveHiddenGames: (_system, hidden) => saves.push([...hidden]),
    serverLog: () => {},
  });
  vm.runInContext(source.slice(start, end), context);
  const handler = routes.get('/api/admin/hide-games-batch');
  const run = (body) => {
    const response = { code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
    handler({ body }, response);
    return response;
  };
  return { run, saves };
}

test('deduplicates known games and writes the hidden set once', () => {
  const { run, saves } = setup();
  const response = run({ systemId: 'nes', gameNames: ['first', 'first', 'second'] });
  assert.equal(response.code, 200);
  assert.equal(response.data.hidden, 2);
  assert.equal(saves.length, 1);
  assert.deepEqual(saves[0], ['previous', 'first', 'second']);
});

test('rejects an unknown title or unsafe system without writing', () => {
  const { run, saves } = setup();
  assert.equal(run({ systemId: 'nes', gameNames: ['other'] }).code, 400);
  assert.equal(run({ systemId: '../nes', gameNames: ['first'] }).code, 400);
  assert.equal(saves.length, 0);
});

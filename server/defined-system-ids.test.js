'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const definitions = source.slice(
  source.indexOf('function getDefinedSystemIds()'),
  source.indexOf('function isSystemMounted('),
);

test('native desktop systems are recognized without changing existing system IDs', () => {
  const context = vm.createContext({
    CORE_MAP: { nes: 'fceumm', '3ds': 'azahar' },
    EJS_SYSTEM_IDS: {},
    UNSUPPORTED_EJS_SYSTEMS: [],
    EXTRA_CORE_SYSTEM_MAP: {},
    SYSTEM_CATEGORIES: {},
    REMOVED_SYSTEM_IDS: new Set(),
  });
  vm.runInContext(definitions, context);
  const ids = vm.runInContext('getDefinedSystemIds()', context);
  for (const id of ['nes', '3ds', 'wiiu', 'vita']) {
    assert.equal(ids.has(id), true, `${id} must be recognized by the scanner`);
  }
});

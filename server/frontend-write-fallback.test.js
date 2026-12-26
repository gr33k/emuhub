'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const start = source.indexOf("['post', 'put', 'delete', 'patch'].forEach(method => {");
const end = source.indexOf('// ============================================================\n// --- Management Server', start);
assert.ok(start >= 0 && end > start, 'frontend write fallback must be present');

function handlers() {
  const routes = {};
  const app = Object.fromEntries(['post', 'put', 'delete', 'patch'].map((method) => [
    method,
    (pattern, handler) => {
      assert.equal(pattern, '*');
      routes[method] = handler;
    },
  ]));
  vm.runInNewContext(source.slice(start, end), { app });
  return routes;
}

function response() {
  return {
    code: null,
    body: null,
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('disabled optional iOS preparation returns 404 so the client uses synchronous fallback', () => {
  const routes = handlers();
  const res = response();
  routes.post({ path: '/api/ios-native/session/preparations' }, res);
  assert.equal(res.code, 404);
  assert.equal(res.body.error, 'Not found');
});

test('other frontend writes remain read-only', () => {
  const routes = handlers();
  for (const [method, route] of [
    ['post', '/api/remote/saves/runtime/session'],
    ['put', '/api/ios-native/session/preparations'],
    ['delete', '/api/ios-native/session/preparations'],
    ['patch', '/api/ios-native/session/preparations'],
  ]) {
    const res = response();
    routes[method]({ path: route }, res);
    assert.equal(res.code, 405);
  }
});

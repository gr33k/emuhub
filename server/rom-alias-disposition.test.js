const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const start = source.indexOf('  function setRomAliasDisposition(');
const end = source.indexOf("  server.get('/api/rom-alias/:systemId/:gameKey.:ext'", start);
assert.ok(start >= 0 && end > start, 'ROM alias disposition helper exists');

const setDisposition = vm.runInNewContext(
  `${source.slice(start, end)}\nsetRomAliasDisposition`,
  { path, encodeURIComponent },
);

function headerFor(name) {
  let value;
  setDisposition({ setHeader(key, header) {
    assert.equal(key, 'Content-Disposition');
    http.validateHeaderValue(key, header);
    value = header;
  } }, name);
  return value;
}

test('ROM alias headers preserve ASCII and safely encode accented game titles', () => {
  assert.equal(headerFor('1942.tzx'), 'inline; filename="1942.tzx"; filename*=UTF-8\'\'1942.tzx');
  const unicode = headerFor('Útok bílé myšky (1993).tzx');
  assert.match(unicode, /^inline; filename="_tok b_l_ my_ky \(1993\)\.tzx";/);
  assert.match(unicode, /filename\*=UTF-8''%C3%9Atok%20b%C3%ADl%C3%A9%20my%C5%A1ky%20%281993%29\.tzx$/);
  assert.match(headerFor("O'Brien.tzx"), /filename\*=UTF-8''O%27Brien\.tzx$/);
});

test('every ROM alias response uses the safe disposition helper', () => {
  const route = source.slice(end, source.indexOf("  server.get('/api/scummvm-system-manifest'", end));
  assert.doesNotMatch(route, /setHeader\('Content-Disposition'/);
  assert.equal((route.match(/setRomAliasDisposition\(res,/g) || []).length, 8);
});

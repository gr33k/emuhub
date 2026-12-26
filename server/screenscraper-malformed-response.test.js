'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const pick = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
const functions = [
  pick('async function ssApiRequest(', 'async function downloadFile('),
  pick('function createScreenScraperRequestScheduler(', 'function getExistingMediaCount('),
].join('\n');

function setup(responses) {
  const calls = [];
  const delays = [];
  const logs = [];
  const context = vm.createContext({
    URL,
    fetch: async (url) => {
      calls.push(url);
      const body = responses.shift();
      return { ok: true, text: async () => body };
    },
    setTimeout: (callback, delay) => { delays.push(delay); callback(); },
    appendScrapeLog: (_job, message) => logs.push(message),
    isScreenScraperThrottleError: () => false,
  });
  vm.runInContext(functions, context);
  const request = vm.runInContext('createScreenScraperRequestScheduler({ current: "", quota: null }, { maxRequestsPerMinute: null })', context);
  return { request, calls, delays, logs };
}

test('retries malformed provider HTML twice through the request admission path', async () => {
  const html = '<br><b>Warning</b>: imagecreatefrompng(): truncated data in /var/www/html/private';
  const { request, calls, delays, logs } = setup([html, html, '{"response":{"game":1}}']);
  const result = await request('jeuInfos.php', { extra: { romnom: 'test' } });
  assert.equal(result.response.game, 1);
  assert.equal(calls.length, 3);
  assert.deepEqual(delays, [750, 1500]);
  assert.equal(logs.length, 2);
  assert.ok(logs.every((message) => !message.includes('/var/www')));
});

test('stops after three malformed responses and does not expose provider internals', async () => {
  const html = '<br>Warning: /var/www/html/private-path';
  const { request, calls, logs } = setup([html, html, html, '{"unexpected":true}']);
  await assert.rejects(request('jeuInfos.php', {}), (error) => {
    assert.equal(error.code, 'SS_MALFORMED_RESPONSE');
    assert.match(error.message, /existing media was kept/);
    assert.doesNotMatch(error.message, /var\/www/);
    return true;
  });
  assert.equal(calls.length, 3);
  assert.equal(logs.length, 2);
});

'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { PassThrough } = require('node:stream');
const { finished } = require('node:stream/promises');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

test('ScummVM archive streaming skips synchronous size lookups while DOS retains them', () => {
  const stream = source.match(/function streamScummVMArchiveEntry\([\s\S]*?\n}\n\nfunction listDosArchiveEntries/);
  assert.ok(stream, 'shared archive streamer must exist');
  assert.match(stream[0], /includeContentLength = false/);
  assert.match(stream[0], /if \(includeContentLength && lowerExt === '\.zip' && !res\.headersSent\)/);
  assert.match(stream[0], /getZipArchiveEntrySize\(archivePath, normalizedEntry\)/);
  assert.match(source, /function streamDosArchiveEntry\([\s\S]*?streamScummVMArchiveEntry\(archivePath, entryName, res, true\)/);
  assert.match(source, /return streamScummVMArchiveEntry\(sourcePath, archiveEntry\.entry_name, res\)/);
});

test('both archive paths stream intact ZIP entry bytes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-scummvm-stream-'));
  try {
    const payload = Buffer.from('ScummVM archive stream test\n');
    const archive = path.join(dir, 'test.zip');
    fs.writeFileSync(path.join(dir, 'entry.bin'), payload);
    execFileSync('zip', ['-q', archive, 'entry.bin'], { cwd: dir });

    let sizeLookups = 0;
    const streamSource = source.match(/function streamScummVMArchiveEntry\([\s\S]*?\n}\n\nfunction listDosArchiveEntries/)[0]
      .replace(/\n\nfunction listDosArchiveEntries$/, '');
    const streamEntry = vm.runInNewContext(`(${streamSource})`, {
      path,
      require,
      getSevenZipCommand: () => '7z',
      getZipArchiveEntrySize: () => {
        sizeLookups += 1;
        return payload.length;
      },
    });

    async function readEntry(includeContentLength) {
      const response = new PassThrough();
      const chunks = [];
      const headers = new Map();
      response.headersSent = false;
      response.setHeader = (name, value) => headers.set(name.toLowerCase(), value);
      response.on('data', (chunk) => chunks.push(chunk));
      streamEntry(archive, 'entry.bin', response, includeContentLength);
      await finished(response);
      assert.deepEqual(Buffer.concat(chunks), payload);
      return headers;
    }

    const scummvmHeaders = await readEntry(false);
    assert.equal(sizeLookups, 0);
    assert.equal(scummvmHeaders.has('content-length'), false);

    const dosHeaders = await readEntry(true);
    assert.equal(sizeLookups, 1);
    assert.equal(dosHeaders.get('content-length'), String(payload.length));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

test('media inventory separates new, changed, and verified files', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-media-inventory-'));
  try {
    const logoDir = path.join(dataDir, 'scraped', 'main', 'logos');
    const videoDir = path.join(dataDir, 'uploaded', 'main', 'videos');
    fs.mkdirSync(logoDir, { recursive: true });
    fs.mkdirSync(videoDir, { recursive: true });
    const verified = path.join(logoDir, 'verified.png');
    const changed = path.join(logoDir, 'changed.png');
    const added = path.join(videoDir, 'new.mp4');
    fs.writeFileSync(verified, Buffer.alloc(100));
    fs.writeFileSync(changed, Buffer.alloc(200));
    fs.writeFileSync(added, Buffer.alloc(300));
    const verifiedStat = fs.statSync(verified);
    fs.writeFileSync(path.join(dataDir, '.media-optimization-manifest.jsonl'), [
      JSON.stringify({ filePath: verified, fingerprint: { size: 100, mtimeMs: Math.floor(verifiedStat.mtimeMs) } }),
      JSON.stringify({ filePath: changed, fingerprint: { size: 100, mtimeMs: 0 } }),
    ].join('\n') + '\n');

    const inventory = await new Promise((resolve, reject) => {
      const worker = fork(path.join(__dirname, 'wallpaper-optimize-worker.js'), [], {
        env: { ...process.env, EMUHUB_DATA_DIR: dataDir },
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      });
      let result;
      worker.on('message', (message) => {
        if (message.type === 'inventory') result = message.inventory;
        if (message.type === 'error') reject(new Error(message.error));
      });
      worker.on('exit', (code) => code === 0 && result ? resolve(result) : reject(new Error(`Worker exited ${code}`)));
      worker.send({ type: 'start', mode: 'inventory' });
    });

    assert.equal(inventory.totalFiles, 3);
    assert.equal(inventory.totalBytes, 600);
    assert.equal(inventory.verifiedFiles, 1);
    assert.equal(inventory.verifiedBytes, 100);
    assert.equal(inventory.changedFiles, 1);
    assert.equal(inventory.changedBytes, 200);
    assert.equal(inventory.newFiles, 1);
    assert.equal(inventory.newBytes, 300);
    assert.ok(!Number.isNaN(Date.parse(inventory.checkedAt)));
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('completed optimization returns an updated inventory snapshot', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-media-run-'));
  try {
    const logoDir = path.join(dataDir, 'scraped', 'main', 'logos');
    fs.mkdirSync(logoDir, { recursive: true });
    fs.writeFileSync(path.join(logoDir, 'invalid.png'), Buffer.alloc(100));
    const result = await new Promise((resolve, reject) => {
      const worker = fork(path.join(__dirname, 'wallpaper-optimize-worker.js'), [], {
        env: { ...process.env, EMUHUB_DATA_DIR: dataDir },
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      });
      let done;
      worker.on('message', (message) => {
        if (message.type === 'done') done = message;
        if (message.type === 'error') reject(new Error(message.error));
      });
      worker.on('exit', (code) => code === 0 && done ? resolve(done) : reject(new Error(`Worker exited ${code}`)));
      worker.send({ type: 'start', mode: 'all' });
    });
    assert.equal(result.summary.invalid, 1);
    assert.equal(result.inventory.totalFiles, 1);
    assert.equal(result.inventory.newFiles, 1);
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

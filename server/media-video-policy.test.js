const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { fork } = require('node:child_process');
const test = require('node:test');

const { isEfficientBrowserVideo } = require('./media-video-policy');

test('video policy skips already efficient browser previews only', () => {
  const efficient = {
    streams: [
      { codec_type: 'video', codec_name: 'h264', pix_fmt: 'yuv420p', width: 1280, height: 720 },
      { codec_type: 'audio', codec_name: 'aac' },
    ],
    format: { bit_rate: '2400000' },
  };
  assert.equal(isEfficientBrowserVideo(efficient), true);
  assert.equal(isEfficientBrowserVideo({ ...efficient, format: { bit_rate: '4200000' } }), false);
  assert.equal(isEfficientBrowserVideo({ ...efficient, streams: [{ ...efficient.streams[0], width: 1920 }] }), false);
  assert.equal(isEfficientBrowserVideo({ ...efficient, streams: [{ ...efficient.streams[0], codec_name: 'hevc' }] }), false);
  assert.equal(isEfficientBrowserVideo({ ...efficient, streams: [efficient.streams[0], { codec_type: 'audio', codec_name: 'mp3' }] }), false);
  assert.equal(isEfficientBrowserVideo({ streams: [], format: {} }), false);
});

test('manual all-media worker visits known media folders but not ROMs', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-media-opt-'));
  try {
    for (const folder of ['main/backgrounds', 'nes/logos', 'nes/roms']) {
      fs.mkdirSync(path.join(dataDir, folder), { recursive: true });
    }
    const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(128)]);
    fs.writeFileSync(path.join(dataDir, 'main/backgrounds', 'wall.png'), png);
    fs.writeFileSync(path.join(dataDir, 'main/backgrounds', '.download-leftover.png'), png);
    fs.writeFileSync(path.join(dataDir, 'nes/logos', 'game.png'), png);
    fs.writeFileSync(path.join(dataDir, 'nes/logos', 'game.opt.png'), png);
    fs.writeFileSync(path.join(dataDir, 'nes/roms', 'never-touch.png'), png);

    const result = await new Promise((resolve, reject) => {
      const child = fork(path.join(__dirname, 'wallpaper-optimize-worker.js'), [], {
        env: { ...process.env, EMUHUB_DATA_DIR: dataDir },
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      });
      let total = null;
      const timer = setTimeout(() => { child.kill(); reject(new Error('worker timed out')); }, 10000);
      child.on('message', (message) => {
        if (message.type === 'started') total = message.total;
        if (message.type === 'done') {
          clearTimeout(timer);
          resolve({ total, completed: message.completed });
        }
      });
      child.on('error', reject);
      child.send({ type: 'start', mode: 'all' });
    });

    assert.deepEqual(result, { total: 2, completed: 2 });
    assert.equal(fs.readFileSync(path.join(dataDir, 'nes/roms', 'never-touch.png')).compare(png), 0);
    assert.equal(fs.existsSync(path.join(dataDir, '.media-optimization-manifest.jsonl')), true);
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('scrape path awaits bounded optimization and preserves earlier sync paths', () => {
  const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  assert.match(source, /await optimizeScrapedMediaAsset\(temporaryPath/);
  assert.match(source, /await optimizeScrapedMediaAsset\(primaryDest/);
  assert.match(source, /scrapedMediaOptimizationQueue\.then\(optimize, optimize\)/);
  assert.match(source, /'-threads:v', '2'/);
  assert.match(source, /OMP_NUM_THREADS: '2'/);
  assert.match(source, /isScrapedVideoAlreadyEfficient\(filePath\)/);
});

test('scraped downloads serialize encoders without blocking the event loop', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-scrape-opt-'));
  try {
    const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
    const start = source.indexOf('let scrapedMediaOptimizationQueue = Promise.resolve();');
    const end = source.indexOf('\nfunction getPngquantQualityRange', start);
    assert.ok(start > 0 && end > start);
    let active = 0;
    let maxActive = 0;
    const context = {
      fs, path, setTimeout, clearTimeout,
      process: { env: {} },
      MEDIA_OPTIMIZATION_ENABLED: true,
      FFMPEG_BIN: 'test-ffmpeg',
      FFPROBE_BIN: '',
      PNGQUANT_BIN: '',
      isNonEmptyFile: (filePath, minBytes) => fs.existsSync(filePath) && fs.statSync(filePath).size >= minBytes,
      isValidAssetFile: () => true,
      detectExtFromBytes: () => '.png',
      execFile: () => {},
      spawn: (_command, args) => {
        const child = new EventEmitter();
        child.kill = () => {};
        active += 1;
        maxActive = Math.max(maxActive, active);
        setTimeout(() => {
          fs.writeFileSync(args.at(-1), Buffer.alloc(20000));
          active -= 1;
          child.emit('exit', 0);
        }, 20);
        return child;
      },
    };
    vm.runInNewContext(`${source.slice(start, end)}\nthis.optimize = optimizeScrapedMediaAsset;`, context);
    const first = path.join(dataDir, 'first.mp4');
    const second = path.join(dataDir, 'second.mp4');
    fs.writeFileSync(first, Buffer.alloc(30000));
    fs.writeFileSync(second, Buffer.alloc(30000));

    let yielded = false;
    setImmediate(() => { yielded = true; });
    const results = await Promise.all([context.optimize(first, 'videos'), context.optimize(second, 'videos')]);
    assert.equal(yielded, true);
    assert.deepEqual(results, [true, true]);
    assert.equal(maxActive, 1);
    assert.equal(fs.statSync(first).size, 20000);
    assert.equal(fs.statSync(second).size, 20000);
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

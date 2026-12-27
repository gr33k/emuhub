'use strict';

const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const RELEASE_LABEL = 'web-admin-beta';
const DIGEST = /^sha256:[a-f0-9]{64}$/;
const REVISION = /^[a-f0-9]{40}$/;
const PUBLISHED_REF = /^[a-z0-9][a-z0-9.-]*(?::[0-9]+)?(?:\/[a-z0-9]+(?:[._-]+[a-z0-9]+)*)+@sha256:[a-f0-9]{64}$/;
const PACKAGED_FILES = Object.freeze({
  'server/bundled-core-archives/dosbox_pure/dosbox_pure-red-alert-9747e4c2fec951bd-thread-legacy-wasm.data':
    'server/bundled-core-archives/dosbox_pure/dosbox_pure-red-alert-9747e4c2fec951bd-thread-legacy-wasm.data',
  'server/server.js': 'server/server.js',
  'server/image-update.cjs': 'server/image-update.cjs',
  'server/web-achievement-pack.js': 'server/web-achievement-pack.js',
  'server/web-achievement-pins.json': 'server/web-achievement-pins.json',
  'server/game-launches.js': 'server/game-launches.js',
  'server/access-overview.js': 'server/access-overview.js',
  'server/remote-access.js': 'server/remote-access.js',
  'server/system-config-check.js': 'server/system-config-check.js',
  'server/retroachievements-coleco-canary.js': 'server/retroachievements-coleco-canary.js',
  'server/retroachievements-neogeo-canary-content.js': 'server/retroachievements-neogeo-canary-content.js',
  'server/retroachievements-neogeo-content-access.js': 'server/retroachievements-neogeo-content-access.js',
  'server/retroachievements-supergrafx-canary.js': 'server/retroachievements-supergrafx-canary.js',
  'server/retroachievements-sega-core-readiness.js': 'server/retroachievements-sega-core-readiness.js',
  'server/retroachievements-support-matrix.js': 'server/retroachievements-support-matrix.js',
  'server/retroachievements-runtime-status-cache.js': 'server/retroachievements-runtime-status-cache.js',
  'server/dist/retroachievements-canary.js': 'public/retroachievements-canary.js',
  'server/screenscraper-developer-credentials.js': 'server/screenscraper-developer-credentials.js',
  'server/save-sync.js': 'server/save-sync.js',
  'server/web-shader-config-check.js': 'server/web-shader-config-check.js',
  'server/switch2-package-inventory.js': 'server/switch2-package-inventory.js',
  'server/switch2-source-media.js': 'server/switch2-source-media.js',
  'server/switch2-source-scrape-job.js': 'server/switch2-source-scrape-job.js',
  'server/switch2-auto-media.js': 'server/switch2-auto-media.js',
  'verified-media-adapter/preview.js': 'verified-media-adapter/preview.js',
  'verified-media-adapter/providers.js': 'verified-media-adapter/providers.js',
  'public/emulator-player.html': 'public/emulator-player.html',
  'public/cdi-player.html': 'public/cdi-player.html',
  'public/quake-player.html': 'public/quake-player.html',
  'server/dist/quake-player.html': 'public/quake-player.html',
  'server/dist/emuhub-save-sync.js': 'public/emuhub-save-sync.js',
});

function validateReference(ref, revision) {
  if (typeof ref !== 'string' || ref !== ref.trim() || !PUBLISHED_REF.test(ref)) {
    throw Error('Use a namespaced repository with an immutable sha256 digest, not a tag.');
  }
  if (typeof revision !== 'string' || revision.length !== 40 || !REVISION.test(revision)) {
    throw Error('Pass the complete reviewed Git commit SHA.');
  }
}

function validateImage(raw, ref, revision) {
  validateReference(ref, revision);
  const images = JSON.parse(raw);
  if (!Array.isArray(images) || images.length !== 1 || !DIGEST.test(images[0]?.Id || '')) {
    throw Error('Docker did not identify one local image.');
  }
  const [image] = images;
  const labels = image.Config?.Labels || {};
  if (labels['org.emuhub.release'] !== RELEASE_LABEL) {
    throw Error('Refusing an unlabeled, QA, or operator image. Expected a Web/Admin beta release artifact.');
  }
  if (labels['org.opencontainers.image.revision'] !== revision) throw Error('Image source revision does not match the reviewed commit.');
  const normalize = value => value.replace(/^(?:docker\.io|index\.docker\.io)\//, '');
  if (!Array.isArray(image.RepoDigests) ||
    !image.RepoDigests.some(value => typeof value === 'string' && normalize(value) === normalize(ref))) {
    throw Error('The requested repository digest was not pulled locally.');
  }
  if (image.Os !== 'linux' || !['amd64', 'arm64'].includes(image.Architecture)) {
    throw Error('The local image is not a supported Linux Docker artifact.');
  }
  if ((image.Config?.Env || []).some(value => /^(?:SCREENSCRAPER_.+|EMUHUB_SCREENSCRAPER_.+|ADMIN_PASSWORD|IGDB_CLIENT_SECRET|STEAMGRIDDB_API_KEY)=/i.test(value))) {
    throw Error('An account or provider setting was baked into the image environment.');
  }
  return image.Id;
}

function readExpected(revision, repo) {
  if (typeof revision !== 'string' || revision.length !== 40 || !REVISION.test(revision)) {
    throw Error('Pass the complete reviewed Git commit SHA.');
  }
  const expected = {};
  for (const [installed, tracked] of Object.entries(PACKAGED_FILES)) {
    let bytes;
    try {
      bytes = execFileSync('git', ['-C', repo, 'show', revision + ':' + tracked], {
        stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000, maxBuffer: 8 * 1024 * 1024,
      });
    } catch {
      throw Error('The reviewed revision is unavailable or missing a packaged file: ' + tracked);
    }
    expected[installed] = createHash('sha256').update(bytes).digest('hex');
    if (installed === 'server/web-achievement-pins.json') {
      const { location } = require('../../server/web-achievement-pack');
      const pins = Object.entries(JSON.parse(bytes));
      if (!pins.length) throw Error('Missing achievement archives');
      for (const [name, hash] of pins) {
        const { dir } = location(name);
        expected['server/bundled-core-archives/' + dir + '/' + name] = hash;
      }
    }
  }
  return expected;
}

function verifyPayload(root, expected, credentials, fs = require('node:fs')) {
  const path = require('node:path');
  const { createHash } = require('node:crypto');
  for (const key of ['devId', 'devPass', 'softname']) {
    const value = credentials?.[key];
    if (typeof value !== 'string' || !value.trim() || /^(?:emuhub-nonfunctional-qa-|dummy[-_ ]|placeholder[-_ ])/i.test(value.trim())) {
      throw Error('The provider helper is missing a real developer identity or contains a QA fixture.');
    }
  }
  for (const [name, sha] of Object.entries(expected)) {
    if (!/^(?:public|server|verified-media-adapter)\/[A-Za-z0-9._/-]+$/.test(name) || name.split('/').includes('..')) {
      throw Error('Unexpected packaged-file verification path.');
    }
    const target = path.join(root, name);
    const stat = fs.lstatSync(target);
    if (!stat.isFile()) throw Error('Packaged file is not a regular file: ' + name);
    if (createHash('sha256').update(fs.readFileSync(target)).digest('hex') !== sha) {
      throw Error('Packaged file differs from the reviewed source: ' + name);
    }
  }
}

if (require.main === module) {
  try {
    const [mode, first, second] = process.argv.slice(2);
    if (mode === 'reference') validateReference(first, second);
    else if (mode === 'identity') console.log(validateImage(readFileSync(0, 'utf8'), first, second));
    else if (mode === 'expected') console.log(JSON.stringify(readExpected(first, path.join(__dirname, '../..'))));
    else if (mode === 'payload-program') {
      // Executed in a read-only, networkless test container. Only a pass/fail
      // result leaves the process, never the helper output or credentials.
      const program = `
        const verify = ${verifyPayload.toString()};
        try {
          const fs = require("node:fs");
          const expected = JSON.parse(fs.readFileSync(0, "utf8"));
          const helper = require("/app/server/screenscraper-developer-credentials.js");
          const credentials = helper.getCompiledScreenScraperDeveloperCredentials({
            helperPath: "/usr/local/libexec/emuhub-screenscraper-credentials"
          });
          verify("/app", expected, credentials, fs);
          for (const name of ["/config", "/data", "/roms"]) {
            if (fs.readdirSync(name).length) throw { code: "NONEMPTY_PRIVATE_STATE" };
          }
          console.log("PASS release payload: pinned source files, configured developer helper, empty state directories");
        } catch (error) {
          const detail = error?.message || "";
          const fileFailure = /^Packaged file (?:is not a regular file|differs from the reviewed source): [A-Za-z0-9._/-]+$/.test(detail);
          console.error(fileFailure ? detail : "Release payload failed its source, provider-helper, or empty-state check.");
          process.exitCode = 1;
        }`;
      console.log(program);
    } else throw Error('Unknown release contract check.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { validateReference, validateImage, readExpected, verifyPayload };

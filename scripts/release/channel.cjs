#!/usr/bin/env node
'use strict';

// Maintainer tool. Run from a fresh checkout of main, not a development server.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { checkList } = require('../../server/image-update.cjs');
const repo = 'gr33k420/emuhub';
const validDigest = value => /^sha256:[a-f0-9]{64}$/.test(value);
const run = (...args) => execFileSync('docker', args, { timeout: 90000, encoding: 'utf8' });
const inspect = ref => run('buildx','imagetools','inspect','--raw',repo + ref);
function hash(body) {
  return 'sha256:' + createHash('sha256').update(body).digest('hex');
}
function copyArgs(tag, digest, preview) {
  return ['buildx','imagetools','create','--prefer-index=false', ...(preview ? ['--dry-run'] : []),
    '--tag', repo + ':' + tag, repo + '@' + digest];
}
function plan({ target, version, digest, previous, beta, nightly }) {
  if (!['nightly','beta'].includes(target) || !/^v\d+\.\d+\.\d+-beta\.\d+$/.test(version) ||
      !validDigest(digest) || !validDigest(previous) || digest === previous) {
    throw Error('Specify a beta build ID, exact candidate digest and previous channel digest.');
  }
  const releases = target === 'nightly' ? nightly : beta;
  const [last, current] = releases.trim().split('\n').at(-1).split(/\s+/);
  const row = version + ' ' + digest;
  if (previous !== current || checkList(last, releases.trim() + '\n' + row).status !== 'available') {
    throw Error('Channel changed or candidate is not newer.');
  }
  if (target === 'beta') {
    if (!nightly.trim().split(/\r?\n/).includes(row)) throw Error('Not a registered nightly.');
    checkList(version, nightly);
  }
  return { target, version, digest, previous, row, tags:target === 'beta' ? [version, target, 'latest'] : [target] };
}
function publish(p, apply, docker = run, read = inspect) {
  const source = read('@' + p.digest);
  if (hash(source) !== p.digest || !JSON.parse(source).config?.digest) throw Error('Invalid source manifest.');
  const checkHead = (expected = p.previous) => {
    if (hash(read(':' + p.target)) !== expected ||
        (p.target === 'beta' && hash(read(':latest')) !== p.previous)) {
      throw Error('Destination moved; update your checkout.');
    }
  };
  // An interrupted promotion may have published the numbered tag and beta only.
  const resume = p.target === 'beta' && hash(read(':beta')) === p.digest &&
    hash(read(':' + p.version)) === p.digest;
  checkHead(resume ? p.digest : p.previous);
  // Pull by immutable digest, then verify the embedded updater ID and source revision.
  const ref = repo + '@' + p.digest;
  docker('pull',ref);
  const meta = JSON.parse(docker('image','inspect',ref))[0];
  if (meta.Id !== JSON.parse(source).config.digest || meta.Os !== 'linux' || meta.Architecture !== 'amd64' ||
      !meta.Config.Env.includes('EMUHUB_RELEASE=' + p.version) ||
      meta.Config.Labels['org.opencontainers.image.version'] !== p.version ||
      !/^[a-f0-9]{40}$/.test(meta.Config.Labels['org.opencontainers.image.revision'])) {
    throw Error('Image does not match the requested build.');
  }
  for (const tag of p.tags) {
    const result = docker(...copyArgs(tag, p.digest, true));
    if (result !== source && result !== source + '\n') throw Error('Promotion would change the manifest.');
  }
  if (!apply) return;
  for (const tag of p.tags) {
    if (resume && tag !== 'latest') continue;
    checkHead(tag === 'latest' ? p.digest : p.previous);
    if (tag === 'latest' && hash(read(':' + p.version)) !== p.digest) throw Error('Numbered tag moved.');
    if (tag === p.version) {
      // Do not replace a numbered release, even if publication was interrupted.
      let existing;
      try { existing = read(':' + tag); } catch (e) {
        if (!/manifest unknown|not found/i.test(String(e.stderr)) || !String(e.stderr).includes(tag)) throw e;
      }
      if (existing !== undefined) {
        if (hash(existing) !== p.digest) throw Error('Version tag already exists with another digest.');
        continue;
      }
    }
    docker(...copyArgs(tag, p.digest, false));
    if (hash(read(':' + tag)) !== p.digest) throw Error('Registry readback failed for ' + tag);
  }
  for (const tag of p.tags) {
    if (hash(read(':' + tag)) !== p.digest) throw Error('Final registry mismatch for ' + tag);
  }
}
if (require.main === module) {
  const [target, version, digest, previous, flag, ...extra] = process.argv.slice(2);
  if (extra.length || (flag && flag !== '--publish')) throw Error('Only --publish enables writes.');
  const file = track => path.join(__dirname, (track === 'beta' ? 'compose' : 'nightly') + '-releases.txt');
  const load = track => fs.readFileSync(file(track),'utf8');
  const p = plan({ target, version, digest, previous, beta:load('beta'), nightly:load('nightly') });
  const apply = flag === '--publish';
  publish(p, apply);
  console.log(apply ? 'Published and verified:' : 'Preview only:', repo + ':' + target, digest);
  if (apply) console.log('Append this line to', path.basename(file(target)), 'and merge via PR:\n' + p.row);
}
module.exports = { plan, publish, hash };

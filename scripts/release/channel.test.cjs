'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { plan, publish, hash } = require('./channel.cjs');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

test('each published build has one changelog entry on its own channel, newest first', () => {
  const read = file => readFileSync(resolve(__dirname, file), 'utf8');
  const sections = read('../../CHANGELOG.md').split(/^## /m);
  for (const [channel, registry] of [['Beta', 'compose'], ['Nightly', 'nightly']]) {
    const builds = read(registry + '-releases.txt').trim().split(/\r?\n/).map(line => {
      const [id] = line.split(/\s+/);
      assert.match(id, /^v\d+\.\d+\.\d+-beta\.\d+$/);
      return id.split('.').at(-1);
    });
    const section = sections.find(text => text.split(/\r?\n/, 1)[0] === channel);
    assert.ok(section, 'Missing ' + channel + ' changelog section');
    const entries = [...section.matchAll(/^\| (\d+) \| \S[^\n]* \|\r?$/gm)].map(row => row[1]);
    assert.deepEqual(entries, builds.reverse(), 'Update CHANGELOG.md for ' + channel);
  }
});
const version = 'v0.1.0-beta.12';
const source = JSON.stringify({config:{digest:hash('config')}});
const digest = hash(source);
const previous = hash('old');
const beta = 'v0.1.0-beta.11 ' + previous;
const nightly = beta + '\n' + version + ' ' + digest;
const opts = {target:'beta', version, digest, previous, beta, nightly};
function registry(extra={}) {
  const tags = {':beta':'old', ':latest':'old', ':nightly':source, ['@'+digest]:source, ...extra};
  const writes = [];
  function read(ref) {
    if (!(ref in tags)) throw Object.assign(Error(), {stderr:'manifest unknown '+ref});
    return tags[ref];
  }
  function docker(...args) {
    if (args[0]==='pull') return;
    if (args[0]==='image') return JSON.stringify([{Id:hash('config'),Os:'linux',Architecture:'amd64',
      Config:{Env:['EMUHUB_RELEASE='+version],Labels:{'org.opencontainers.image.version':version,
        'org.opencontainers.image.revision':'a'.repeat(40)}}}]);
    assert.deepEqual(args.slice(0,4),['buildx','imagetools','create','--prefer-index=false']);
    assert.equal(args.at(-1),'gr33k420/emuhub@'+digest);
    if (args.includes('--dry-run')) return source+'\n';
    const tag = args.at(-2).slice('gr33k420/emuhub'.length);
    writes.push(tag);
    tags[tag] = source;
  }
  return {read,docker,writes};
}
test('preview never writes; promotion copies the registered digest without rebuilding',()=>{
  const r=registry(), p=plan(opts);
  publish(p,false,r.docker,r.read);
  assert.deepEqual(r.writes,[]);
  publish(p,true,r.docker,r.read);
  assert.deepEqual(r.writes,[':'+version,':beta',':latest']);
  assert.equal(hash(r.read(':beta')),digest);
  assert.equal(hash(r.read(':latest')),digest);
});
test('resume only the missing latest tag after an interrupted beta promotion',()=>{
  const r=registry({':beta':source,[':'+version]:source});
  publish(plan(opts),true,r.docker,r.read);
  assert.deepEqual(r.writes,[':latest']);
});
test('nightly never publishes beta, latest or numbered releases',()=>{
  const r=registry({':nightly':'old'});
  publish(plan({...opts,target:'nightly',nightly:beta}),true,r.docker,r.read);
  assert.deepEqual(r.writes,[':nightly']);
});
test('reject unregistered, mismatched, invalid and reused candidates',()=>{
  for(const change of [{nightly:beta},{previous:digest},{digest:previous},{target:'other'},
    {nightly:nightly+'\n'+beta},{version:'v0.1.0-beta.10'},{digest:hash('other')}])
    assert.throws(()=>plan({...opts,...change}));
});
test('fail closed on registry drift, changed manifest, or numbered tag collision',()=>{
  for (const extra of [{':beta':'moved'},{['@'+digest]:'changed'},{[':'+version]:'collision'},
    {':latest':'moved'},{':beta':source},{':beta':source,[':'+version]:source,':latest':'moved'}]) {
    const r=registry(extra);
    assert.throws(()=>publish(plan(opts),true,r.docker,r.read));
    assert.deepEqual(r.writes,[]);
  }
});

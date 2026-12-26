const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const serverSource = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const editorSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'ThemeEditor.tsx'), 'utf8');

test('Theme Editor keeps preview URLs stable until artwork changes', () => {
  assert.match(editorSource, /localStorage\.getItem\(THEME_MEDIA_VERSION_KEY\)/);
  assert.match(editorSource, /withCacheBust\(url, cb\)/);
  assert.doesNotMatch(editorSource, /cacheBustRef = useRef\(Date\.now\(\)\)/);
});

test('Neo Geo AES is not advertised as a downloadable Bezel Project pack', () => {
  const mapping = serverSource.match(/const BEZEL_PROJECT_SYSTEMS = Object\.freeze\(\{([\s\S]*?)\}\);/)?.[1];
  assert.ok(mapping);
  assert.doesNotMatch(mapping, /\bneogeoaes\s*:/);
  assert.doesNotMatch(mapping, /\bneogeo\s*:/);
  assert.match(mapping, /\bneocd\s*:/);
  assert.match(serverSource, /listConfigEntries\(\)\.filter\(\(entry\) => entry\.id !== 'neogeo'\)\.map/);
});

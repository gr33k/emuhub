const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');

test('FDS language badge modes classify translations without changing titles', async () => {
  const { getFdsLanguageBadge, normalizeFdsLanguageLabelMode } = await import('../src/lib/fdsLanguageBadge.ts');

  assert.equal(normalizeFdsLanguageLabelMode(undefined), 'english');
  assert.equal(getFdsLanguageBadge('fds', 'Metroid (Japan) (En) (1.1).fds', 'english'), 'English Translation');
  assert.equal(getFdsLanguageBadge('fds', 'Metroid (Japan).fds', 'english'), null);
  assert.equal(getFdsLanguageBadge('fds', 'Metroid (Japan).fds', 'both'), 'Japanese');
  assert.equal(getFdsLanguageBadge('fds', 'Metroid (Japan) (En).fds', 'none'), null);
  assert.equal(getFdsLanguageBadge('fds', 'Michael English Daibouken (Japan).fds', 'english'), null);
  assert.equal(getFdsLanguageBadge('nes', 'Metroid (Japan) (En).nes', 'both'), null);
});

test('FDS label preference stays isolated to presentation surfaces and config', () => {
  const gameWheel = fs.readFileSync(path.join(root, 'src/pages/GameWheel.tsx'), 'utf8');
  const configManager = fs.readFileSync(path.join(root, 'src/pages/admin/ConfigManager.tsx'), 'utf8');
  const libraryManager = fs.readFileSync(path.join(root, 'src/pages/admin/LibraryManager.tsx'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

  assert.match(gameWheel, /getFdsLanguageBadge\([\s\S]{0,180}game\.source_file[\s\S]{0,180}fds_language_label_mode/);
  assert.match(gameWheel, /badgePlacement: \(discLabel \|\| fdsLanguageBadge\) \? 'below-right' : undefined/);
  assert.match(configManager, /No language labels[\s\S]{0,300}English translations only[\s\S]{0,300}English and Japanese/);
  assert.match(configManager, /selectedSystem === 'fds'[\s\S]{0,140}fds_language_label_mode = fdsLanguageLabelMode/);
  assert.match(libraryManager, /getFdsLanguageBadge\(selectedSystem, game\.sourceFile, systemMedia\?\.fdsLanguageLabelMode\)/);
  assert.match(server, /systemId === 'fds'[\s\S]{0,100}fds_language_label_mode: 'english'/);
  assert.match(server, /sysId === 'fds'[\s\S]{0,120}fdsLanguageLabelMode: config\?\.defaults\?\.fds_language_label_mode \|\| 'english'/);
});

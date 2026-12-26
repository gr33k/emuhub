const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const gameWheel = fs.readFileSync(path.join(__dirname, '../src/pages/GameWheel.tsx'), 'utf8');

test('disc and FDS labels use lower-right placement without moving unrelated badges', () => {
  assert.match(gameWheel, /const badgeParts: string\[\] = \[\];\s+let discLabel: string \| null = null;/);
  assert.match(gameWheel, /if \(showPlatformOverlay && systemId === 'scummvm' && rawPlatform\)[\s\S]{0,320}badgeParts\.push/);
  assert.match(gameWheel, /if \(systemId === 'segaCD'\)[\s\S]{0,270}if \(variantLabel\) badgeParts\.push\(variantLabel\)/);
  assert.match(gameWheel, /discLabel =\s+getDiscBadge\(game\.title\)[\s\S]{0,250}if \(discLabel\) badgeParts\.push\(discLabel\)/);
  assert.match(gameWheel, /badgePlacement: \(discLabel \|\| fdsLanguageBadge\) \? 'below-right' : undefined/);
  assert.doesNotMatch(gameWheel, /badgePlacement: badgeParts\.length \?/);
});


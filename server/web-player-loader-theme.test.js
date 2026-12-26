const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'pages', 'EmulatorPlayer.tsx'), 'utf8');

test('second-stage player loader uses the saved artwork mode and themed backdrop', () => {
  assert.match(source, /const \[loaderArtworkMode\] = useState\(readWebLoaderArtworkMode\)/);
  assert.match(source, /resolveWebLoaderArtwork\(window\.location\.pathname, loaderArtworkMode\)/);
  assert.match(source, /data-player-loading-backdrop/);
  assert.match(source, /backgroundImage: `linear-gradient[\s\S]{0,350}loaderArtwork\.background/);
  assert.match(source, /loaderArtworkMode === 'game' && launchArt\?\.sources\?\.length/);
  assert.match(source, /loaderArtworkMode === 'theme' \|\| loaderArtworkMode === 'game'/);
  assert.match(source, /src="\/retro-paradise-lockup\.webp"/);
  assert.match(source, /LogoReadabilityHalo/);
});

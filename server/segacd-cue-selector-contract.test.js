const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const serverSource = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

test('Sega CD cue selection includes the isolated PicoDrive and Genesis Plus GX achievement cores', () => {
  assert.match(
    serverSource,
    /\["segaCD","picodrive","picodrive-ra-casual","genesis_plus_gx","genesis-plus-gx-ra-casual"\]\.includes\(this\.getCore\(\)\)/,
  );
  assert.match(
    serverSource,
    /\["picodrive", "picodrive-ra-casual", "genesis_plus_gx", "genesis-plus-gx-ra-casual"\]\.includes\(opticalCueCore\)/,
  );
  assert.match(
    serverSource,
    /replaceAll\(previousSegaCdBlock, minifiedSegaCdCueFirstBlock\(segaMarker\)\)/,
  );
  assert.match(
    serverSource,
    /if \(!next\.includes\('\[EmuHub EJS\] Sega CD launch file'\)\)/,
  );
  assert.doesNotMatch(serverSource, /if \(!next\.includes\(segaMarker\)\)/);
});

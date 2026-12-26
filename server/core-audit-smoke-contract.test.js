const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const source = fs.readFileSync(
  path.resolve(__dirname, '../scripts/core-audit-smoke.mjs'),
  'utf8',
);

test('core smoke records the actual browser graphics API', () => {
  assert.match(source, /canvas\.getContext\('webgl2'\) \|\| canvas\.getContext\('webgl'\)/);
  assert.match(source, /webglVersion = String\(gl\.getParameter\(gl\.VERSION\)/);
  assert.match(source, /shadingLanguageVersion/);
  assert.match(source, /gameUrl: window\.EJS_gameUrl \|\| ''/);
});

test('core smoke retries only near-black screenshots and retains the brightest frame', () => {
  assert.match(source, /function isVisuallyBlankScreenshot\(luma\)/);
  assert.match(source, /const isolatedBrightPixelsOnly = averageLuma < 1/);
  assert.match(source, /centerLitRatio < 0\.002/);
  assert.match(source, /centerMaxLuma < 40/);
  assert.match(source, /centerLumaStdDev < 12/);
  assert.match(source, /function isNearBlackScreenshot\(luma\)/);
  assert.match(source, /for \(let sampleIndex = 0; sampleIndex < 3; sampleIndex \+= 1\)/);
  assert.match(source, /screenshotLumaScore\(sampleLuma\) > screenshotLumaScore\(screenshotLuma\)/);
  assert.match(source, /inner\.screenshotLumaSamples = screenshotLumaSamples/);
});

test('core smoke rejects stalled first-frame loaders and blank patterned canvases', () => {
  assert.match(source, /FIRST_PLAYABLE_FRAME_STALLED/);
  assert.match(source, /if \(firstPlayableFrameStalled && !screenshotLit\)/);
  assert.match(source, /inner\?\.started && screenshotIsVisuallyBlank/);
  assert.match(source, /outer = await page\.evaluate\(\(\) => \(\{/);
});

test('core smoke budgets hard timeouts above each lane sample window', () => {
  assert.match(source, /function getEffectiveRouteHardTimeoutMs\(systemId\)/);
  assert.match(source, /activeBudgetMs \+ POST_START_SETTLE_MS \+ getInputProbeExtraBudgetMs\(systemId\)/);
  assert.match(source, /getEffectiveInputPostSettleMs\(systemId\)/);
  assert.match(source, /dos: '\/play\/dos\/10rogue-1984'/);
});

test('core smoke can retain the post-input frame for real interaction evidence', () => {
  assert.match(source, /EMUHUB_AUDIT_INPUT_POST_SETTLE_MS/);
  assert.match(source, /--input-post-settle-ms/);
  assert.match(source, /frame\.waitForTimeout\(getEffectiveInputPostSettleMs\(systemId\)\)/);
});

test('core smoke gives CD-i its proven slow staged boot sequence', () => {
  assert.match(source, /const CDI_MIN_PRE_INPUT_WAIT_MS = 150000/);
  assert.match(source, /const CDI_INPUT_STAGE_SETTLE_MS = 13000/);
  assert.match(source, /const CDI_MIN_INPUT_POST_SETTLE_MS = 52000/);
  assert.match(source, /const CDI_INPUT_KEYS = \['x', 'z', 'x', 'z', 'Enter'\]/);
  assert.match(source, /cdi: CDI_MIN_PRE_INPUT_WAIT_MS/);
  assert.match(source, /CDI_INPUT_KEYS\.slice\(0, 2\)/);
  assert.match(source, /frame\.waitForTimeout\(CDI_INPUT_STAGE_SETTLE_MS\)/);
  assert.match(source, /CDI_INPUT_KEYS\.slice\(2\)/);
  assert.match(source, /CDI_MIN_PRE_INPUT_WAIT_MS - routeElapsedMs/);
});

test('core smoke gives Saturn a slow two-stage launch sequence', () => {
  assert.match(source, /const SATURN_MIN_PRE_INPUT_WAIT_MS = 75000/);
  assert.match(source, /const SATURN_INPUT_STAGE_SETTLE_MS = 45000/);
  assert.match(source, /const SATURN_MIN_INPUT_POST_SETTLE_MS = 55000/);
  assert.match(source, /const SATURN_INPUT_KEYS = \['x', 'Enter'\]/);
  assert.match(source, /systemId === 'segaSaturn'/);
  assert.match(source, /target\.press\(SATURN_INPUT_KEYS\[0\], \{ delay: 180 \}\)/);
  assert.match(source, /frame\.waitForTimeout\(SATURN_INPUT_STAGE_SETTLE_MS\)/);
  assert.match(source, /target\.press\(SATURN_INPUT_KEYS\[1\], \{ delay: 180 \}\)/);
  assert.match(source, /SATURN_MIN_PRE_INPUT_WAIT_MS - routeElapsedMs/);
});

test('core smoke gives Sega CD a protected BIOS-to-game launch sequence', () => {
  assert.match(source, /const SEGACD_MIN_PRE_INPUT_WAIT_MS = 75000/);
  assert.match(source, /const SEGACD_MIN_INPUT_POST_SETTLE_MS = 60000/);
  assert.match(source, /const SEGACD_INPUT_KEYS = \['Enter'\]/);
  assert.match(source, /segaCD: SEGACD_MIN_PRE_INPUT_WAIT_MS/);
  assert.match(source, /target\.press\(SEGACD_INPUT_KEYS\[0\], \{ delay: 180 \}\)/);
  assert.match(source, /SEGACD_MIN_PRE_INPUT_WAIT_MS - routeElapsedMs/);
  assert.match(source, /SEGACD_MIN_INPUT_POST_SETTLE_MS/);
  assert.doesNotMatch(source, /systemId === 'segaCD'\s*\? \['z', 'x', 'c'/);
});

test('core smoke gives every sublane a fresh page lifecycle', () => {
  assert.match(source, /for \(let targetIndex = 0; targetIndex < targets\.length; targetIndex \+= 1\)/);
  assert.match(source, /Never navigate that same page into the next sublane/);
  assert.match(source, /if \(targetIndex < targets\.length - 1\) \{/);
  assert.match(source, /page = await context\.newPage\(\)/);
});

test('qualification bearer injection is restricted to account APIs on the audited origin', () => {
  assert.match(source, /const expectedOrigin = new URL\(BASE_URL\)\.origin/);
  assert.match(source, /context\.route\(`\$\{expectedOrigin\}\/api\/remote\/\*\*`/);
  assert.match(source, /context\.route\(`\$\{expectedOrigin\}\/api\/player\/cheats\*\*`/);
  assert.doesNotMatch(source, /context\.route\(`\$\{expectedOrigin\}\/\*\*`/);
  assert.match(source, /authorization: `Bearer \$\{token\}`/);
});

test('core smoke records achievement launch and config-patch diagnostics', () => {
  assert.match(source, /retroAchievementsMode: document\.body\.dataset\.emuhubRaMode/);
  assert.match(source, /resolvedLaunchCore: document\.body\.dataset\.emuhubLaunchCore/);
  assert.match(source, /resolvedThreadMode: document\.body\.dataset\.emuhubThreadMode/);
  assert.match(source, /retroAchievementsConfigPatchInstalled:/);
  assert.match(source, /retroAchievementsConfigProbe/);
  assert.match(source, /runtimeRetroAchievementsConfigPresence/);
  assert.match(source, /tokenConfigured:/);
  assert.doesNotMatch(source, /retroAchievementsConfigProbe[\s\S]{0,1600}cheevos_token[^\n]+slice/);
});

test('private HTTPS canaries require an explicit certificate-error opt-in', () => {
  assert.match(source, /EMUHUB_AUDIT_IGNORE_HTTPS_ERRORS === '1'/);
  assert.match(source, /ignoreHTTPSErrors: IGNORE_HTTPS_ERRORS/);
  assert.match(source, /ignoreHttpsErrors: IGNORE_HTTPS_ERRORS/);
});

test('core smoke uses the approved FDS real-game canary', () => {
  assert.match(source, /fds: '\/play\/fds\/super-mario-brothers-2'/);
});

test('core smoke uses the approved mGBA real-game canary', () => {
  assert.match(source, /gba: '\/play\/gba\/mario-kart-super-circuit-usa'/);
});

test('core smoke uses deterministic Sega cartridge canaries', () => {
  assert.match(source, /segaMD: '\/play\/segaMD\/sonic-the-hedgehog-usa-europe'/);
  assert.match(source, /segaMS: '\/play\/segaMS\/sonic-the-hedgehog-usa-europe'/);
  assert.match(source, /segaGG: '\/play\/segaGG\/sonic-the-hedgehog-world-v1-1'/);
  assert.match(source, /sega32x: '\/play\/sega32x\/virtua-racing-deluxe-usa'/);
});

test('core smoke uses deterministic Nintendo canaries', () => {
  assert.match(source, /nes: '\/play\/nes\/10-yard-fight-usa-europe'/);
  assert.match(source, /snes: '\/play\/snes\/super-mario-world-usa'/);
  assert.match(source, /gb: '\/play\/gb\/super-mario-land-world-rev-a'/);
  assert.match(source, /gbc: '\/play\/gbc\/super-mario-bros-deluxe-usa-europe-rev-b'/);
  assert.match(source, /nds: '\/play\/nds\/mario-kart-ds'/);
  assert.match(source, /vb: '\/play\/vb\/3d-tetris-u'/);
  assert.match(source, /pokemini: '\/play\/pokemini\/lunch-time-usa-gamecube'/);
});

test('core smoke rejects SG-1000 primary wrapper substitutions', () => {
  assert.match(source, /PRIMARY_WRAPPER_ALIAS_DISABLED_SYSTEMS = new Set\(\['segaSG'\]\)/);
  assert.match(source, /!PRIMARY_WRAPPER_ALIAS_DISABLED_SYSTEMS\.has\(systemId\)/);
});

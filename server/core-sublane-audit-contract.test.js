const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { execFileSync } = require('node:child_process');
const { getDesktopNativeProvider } = require('./desktop-native-session');

const repoRoot = path.resolve(__dirname, '..');

test('structural audit covers current declared core lanes without missing mappings', () => {
  const output = execFileSync(
    process.execPath,
    [path.join(repoRoot, 'scripts/audit-core-sublanes.mjs')],
    { cwd: repoRoot, encoding: 'utf8' },
  );
  const report = JSON.parse(output);

  assert.equal(report.failures.length, 0);
  assert.equal(report.declaredPrimaryAndAlternateCores, 128);
  assert.equal(report.betaDeclaredPrimaryAndAlternateCores, 9);
  assert.equal(report.nonBetaDeclaredPrimaryAndAlternateCores, 119);
  assert.deepEqual(report.missingDeclaredCoreSublanes, []);
  assert.deepEqual(report.betaDeclaredCoreLanes, [
    '3ds/azahar',
    'gamecube/dolphin',
    'gamecube/ishiiruka',
    'wii/dolphin',
    'wii/ishiiruka',
    'dreamcast/flycast',
    'ps2/play',
    'ps3/rpcs3',
    'psp/ppsspp',
  ]);
});

test('configured 3DS system alias maps to Azahar without hiding unknown cores', () => {
  assert.equal(getDesktopNativeProvider('3ds').provider, 'azahar');
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-core-audit-'));
  const configPath = path.join(configDir, '3ds.json');
  const audit = () => execFileSync(
    process.execPath,
    [path.join(repoRoot, 'scripts/audit-core-sublanes.mjs'), configDir],
    { cwd: repoRoot, encoding: 'utf8' },
  );
  try {
    fs.writeFileSync(configPath, JSON.stringify({ defaults: { emulator: '3ds', preferred_core: '3ds' } }));
    const report = JSON.parse(audit());
    assert.equal(report.configuredCoresAudited, 1);
    assert.deepEqual(report.configuredSystemAliases, [
      { systemId: '3ds', configuredAlias: '3ds', mappedCore: 'azahar' },
    ]);
    assert.deepEqual(report.failures, []);

    fs.writeFileSync(configPath, JSON.stringify({ defaults: { preferred_core: 'unknown' } }));
    assert.throws(audit, (error) => {
      const failedReport = JSON.parse(error.stdout);
      assert.deepEqual(failedReport.configuredSystemAliases, []);
      assert.deepEqual(failedReport.failures, ['3ds/unknown: configured core has no explicit sublane']);
      return true;
    });
  } finally {
    fs.rmSync(configDir, { recursive: true, force: true });
  }
});

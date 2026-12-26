'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  collectWebOsNativeSystemAssets,
} = require('./webos-native-system-assets');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-native-assets-test-'));

try {
  fs.mkdirSync(path.join(root, 'PPSSPP', 'flash0', 'font'), { recursive: true });
  fs.writeFileSync(path.join(root, 'PPSSPP', 'flash0', 'font', 'ltn0.pgf'), 'font');
  fs.writeFileSync(path.join(root, 'PPSSPP', 'compat.ini'), 'compat');
  fs.mkdirSync(path.join(root, 'blueMSX', 'Databases'), { recursive: true });
  fs.mkdirSync(path.join(root, 'blueMSX', 'Machines', 'MSX2'), { recursive: true });
  fs.writeFileSync(path.join(root, 'blueMSX', 'Databases', 'SoftwareDB.xml'), 'database');
  fs.writeFileSync(path.join(root, 'blueMSX', 'Machines', 'MSX2', 'config.ini'), 'machine');

  assert.deepEqual(
    collectWebOsNativeSystemAssets({
      systemId: 'psp',
      systemAssetsDir: root,
    }).map((entry) => entry.targetPath),
    ['PPSSPP/compat.ini', 'PPSSPP/flash0/font/ltn0.pgf'],
  );
  assert.deepEqual(
    collectWebOsNativeSystemAssets({
      systemId: 'msx2',
      systemAssetsDir: root,
    }).map((entry) => entry.targetPath),
    ['Databases/SoftwareDB.xml', 'Machines/MSX2/config.ini'],
  );
  assert.deepEqual(
    collectWebOsNativeSystemAssets({
      systemId: 'nes',
      systemAssetsDir: root,
    }),
    [],
  );
  assert.throws(
    () => collectWebOsNativeSystemAssets({
      systemId: 'psp',
      systemAssetsDir: root,
      maxFiles: 1,
    }),
    /bounded staging limit/,
  );
  assert.throws(
    () => collectWebOsNativeSystemAssets({
      systemId: 'psp',
      systemAssetsDir: root,
      maxBytes: 4,
    }),
    /bounded staging limit/,
  );

  fs.symlinkSync(
    path.join(root, 'PPSSPP', 'compat.ini'),
    path.join(root, 'PPSSPP', 'unsafe-link'),
  );
  assert.throws(
    () => collectWebOsNativeSystemAssets({
      systemId: 'psp',
      systemAssetsDir: root,
    }),
    /Symlink/,
  );

  console.log('webOS native system asset tests passed');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

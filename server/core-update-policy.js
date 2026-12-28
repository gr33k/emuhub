'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function selection(body, enabled) {
  const { coreIds, includeRuntime } = body || {};
  // An old dashboard must re-check before it can modify any files.
  if (!Array.isArray(coreIds) || typeof includeRuntime !== 'boolean'
      || !coreIds.every(id => typeof id === 'string' && enabled.includes(id))) return null;
  return { coreIds: [...new Set(coreIds)], includeRuntime };
}

function present(file) {
  return !!fs.lstatSync(file, { throwIfNoEntry: false });
}

function unexpectedMissing(channel, core, missing, usable) {
  if (channel !== 'stable' || !usable.includes(core + '-thread-wasm.data')) return missing;
  const expected = {
    ppsspp: ['wasm', 'legacy-wasm', 'thread-legacy-wasm'],
    dosbox_pure: ['wasm', 'legacy-wasm'],
  };
  return missing.filter(name => !expected[core]?.some(suffix => name === core + '-' + suffix + '.data'));
}

function digest(file, algorithm = 'sha256') {
  if (!fs.lstatSync(file).isFile()) throw new Error('Not a regular file');
  return crypto.createHash(algorithm).update(fs.readFileSync(file)).digest('hex');
}

function artifacts(id) {
  return ['wasm', 'legacy-wasm', 'thread-wasm', 'thread-legacy-wasm']
    .map(suffix => id + '-' + suffix + '.data').concat('reports/' + id + '.json');
}

function receipt(root, files) {
  return Object.fromEntries(files.filter(name => present(path.join(root, name)))
    .map(name => [name, digest(path.join(root, name))]));
}

// Never infer ownership from an archive being playable or having a familiar name.
function protectedReason(root, id, bundled) {
  try {
    const manifest = path.join(root, id + '-manifest.json');
    if (present(manifest) && !fs.lstatSync(manifest).isFile()) return 'local manifest';
    const record = present(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : null;
    if (record && record.coreId !== id) return 'unrecognized manifest';
    if (present(path.join(root, 'reports')) && !fs.lstatSync(path.join(root, 'reports')).isDirectory()) return 'local reports';
    for (const name of artifacts(id)) {
      const file = path.join(root, name);
      if (!present(file)) continue;
      if (!fs.lstatSync(file).isFile()) return 'local file link';
      const pin = bundled.get(name);
      if (pin && digest(file) === pin.sha256) return 'bundled build';
      if (record?.installedSha256) {
        if (record.installedSha256[name] !== digest(file)) return 'modified ' + name;
        continue;
      }
      // Older receipts identify only the main archive and its legacy alias.
      // A threaded build without an installed digest must not be guessed at.
      if (name.startsWith('reports/')) {
        const report = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (report.core !== id || report.source !== 'thec0de.com' || !record?.hash
            || report.hash !== record.hash || Object.keys(report).some(k =>
              !['buildDate', 'buildStart', 'core', 'source', 'hash', 'shimVersion'].includes(k))) return 'local report';
      } else {
        const expected = name === id + '-wasm.data' ? record?.hash
          : name === id + '-legacy-wasm.data' ? (record?.legacyHash || record?.hash) : null;
        if (!expected || digest(file, 'md5').slice(0, 12) !== expected) return 'unverified ' + name;
      }
    }
    return null;
  } catch {
    return 'unreadable local package';
  }
}

module.exports = { selection, present, unexpectedMissing, protectedReason, receipt, artifacts };

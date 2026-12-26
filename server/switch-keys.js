const fs = require('fs');
const path = require('path');

const KEY_NAMES = Object.freeze(['prod.keys', 'title.keys']);
const MAX_KEY_BYTES = 128 * 1024;

function keyPath(configDir, filename) {
  if (!KEY_NAMES.includes(filename)) throw new RangeError('Unknown Switch key file');
  return path.join(configDir, 'desktop-native', 'switch', filename);
}

function validateKeyFile(filename, buffer) {
  if (!KEY_NAMES.includes(filename)) throw new RangeError('Unknown Switch key file');
  if (!Buffer.isBuffer(buffer) || buffer.length < 32 || buffer.length > MAX_KEY_BYTES) {
    throw new RangeError('Invalid Switch key file size');
  }
  const lines = buffer.toString('utf8').split(/\r?\n/);
  const entries = lines.filter((line) => line.trim() && !line.trim().startsWith('#'));
  if (!entries.length || !entries.every((line) => /^[a-zA-Z0-9_]+\s*=\s*[0-9a-fA-F]+\s*$/.test(line))) {
    throw new RangeError('Invalid Switch key file format');
  }
  return entries.length;
}

function keyStatus(configDir) {
  return Object.fromEntries(KEY_NAMES.map((filename) => {
    const file = keyPath(configDir, filename);
    try {
      const stats = fs.statSync(file);
      if (!stats.isFile() || stats.size < 32 || stats.size > MAX_KEY_BYTES) return [filename, false];
      validateKeyFile(filename, fs.readFileSync(file));
      return [filename, true];
    } catch {
      return [filename, false];
    }
  }));
}

function storeKeyFile(configDir, filename, buffer) {
  validateKeyFile(filename, buffer);
  const target = keyPath(configDir, filename);
  const directory = path.dirname(target);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  fs.chmodSync(directory, 0o700);
  const temporary = path.join(directory, `.${filename}.${process.pid}.${Date.now()}.tmp`);
  try {
    fs.writeFileSync(temporary, buffer, { flag: 'wx', mode: 0o600 });
    fs.renameSync(temporary, target);
    fs.chmodSync(target, 0o600);
  } finally {
    try { fs.unlinkSync(temporary); } catch {}
  }
  return target;
}

module.exports = { KEY_NAMES, MAX_KEY_BYTES, keyPath, keyStatus, storeKeyFile, validateKeyFile };

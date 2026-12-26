'use strict';

const fs = require('fs');

const SCUMMVM_VKEYBD_ARCHIVE_ENTRY = 'scummvm/extra/vkeybd_default.zip';

function stageMinimalScummVMPlayerAssets(entries, options = {}) {
  if (!(entries instanceof Map)) {
    throw new TypeError('entries must be a Map');
  }

  const systemZipPath = String(options.systemZipPath || '');
  const readArchiveEntry = options.readArchiveEntry;
  const logWarning = typeof options.logWarning === 'function' ? options.logWarning : () => {};
  const fileExists = typeof options.fileExists === 'function' ? options.fileExists : fs.existsSync;
  if (!systemZipPath || !fileExists(systemZipPath) || typeof readArchiveEntry !== 'function') {
    return false;
  }

  try {
    const data = readArchiveEntry(systemZipPath, SCUMMVM_VKEYBD_ARCHIVE_ENTRY);
    if (!Buffer.isBuffer(data) || data.length === 0) {
      throw new Error('archive entry is empty');
    }
    entries.set(SCUMMVM_VKEYBD_ARCHIVE_ENTRY, data);
    return true;
  } catch (error) {
    logWarning(`Failed to stage ScummVM virtual-keyboard asset: ${error.message}`);
    return false;
  }
}

module.exports = {
  SCUMMVM_VKEYBD_ARCHIVE_ENTRY,
  stageMinimalScummVMPlayerAssets,
};

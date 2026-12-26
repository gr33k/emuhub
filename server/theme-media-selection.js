const fs = require('node:fs');

function isDestinationAtLeastAsNew(sourcePath, destinationPath) {
  try {
    const sourceStat = fs.statSync(sourcePath);
    const destinationStat = fs.statSync(destinationPath);
    return sourceStat.isFile()
      && destinationStat.isFile()
      && destinationStat.size > 0
      && destinationStat.mtimeMs >= sourceStat.mtimeMs;
  } catch {
    return false;
  }
}

function copyThemeAssetIfChanged(sourcePath, destinationPath) {
  let sourceFd;
  let destinationFd;
  try {
    const source = fs.statSync(sourcePath);
    const destination = fs.statSync(destinationPath);
    if (source.isFile() && destination.isFile() && source.size === destination.size) {
      sourceFd = fs.openSync(sourcePath, 'r');
      destinationFd = fs.openSync(destinationPath, 'r');
      const sourceChunk = Buffer.allocUnsafe(64 * 1024);
      const destinationChunk = Buffer.allocUnsafe(64 * 1024);
      let identical = true;
      for (let offset = 0; offset < source.size; offset += sourceChunk.length) {
        const length = Math.min(sourceChunk.length, source.size - offset);
        const sourceRead = fs.readSync(sourceFd, sourceChunk, 0, length, offset);
        const destinationRead = fs.readSync(destinationFd, destinationChunk, 0, length, offset);
        if (sourceRead !== length || destinationRead !== length
          || !sourceChunk.subarray(0, length).equals(destinationChunk.subarray(0, length))) {
          identical = false;
          break;
        }
      }
      if (identical) return false;
    }
  } catch {
    // Missing or unreadable destination must be replaced by the selected asset.
  } finally {
    if (sourceFd !== undefined) fs.closeSync(sourceFd);
    if (destinationFd !== undefined) fs.closeSync(destinationFd);
  }
  fs.copyFileSync(sourcePath, destinationPath);
  return true;
}

module.exports = {
  isDestinationAtLeastAsNew,
  copyThemeAssetIfChanged,
};

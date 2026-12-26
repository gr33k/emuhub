const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const CORE_COMMIT = 'd5f072e147cfd01cb7c095470fd9c5c2697753d8';
const MAX_ZIP_BYTES = 512 * 1024 * 1024;
const HASH_PATTERN = /^[0-9a-f]{64}$/;

async function hashRegularFile(filePath) {
  const handle = await fs.promises.open(filePath, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const before = await handle.stat({ bigint: true });
    if (!before.isFile() || before.size < 1n || before.size > BigInt(MAX_ZIP_BYTES)) return null;
    const hash = crypto.createHash('sha256');
    for await (const chunk of handle.createReadStream({ autoClose: false })) hash.update(chunk);
    const after = await handle.stat({ bigint: true });
    if (before.dev !== after.dev || before.ino !== after.ino || before.size !== after.size
      || before.mtimeNs !== after.mtimeNs || before.ctimeNs !== after.ctimeNs) return null;
    return hash.digest('hex');
  } finally {
    await handle.close();
  }
}

async function resolveNeoGeoCanaryContent({ dataDir, romsDir, gameKey, sourceFile }) {
  if (!/^[a-z0-9]{1,32}$/.test(gameKey || '') || sourceFile !== `${gameKey}.zip`) return null;
  const root = path.join(dataDir, 'cache', 'ra-neogeo-canary');
  const manifestPath = path.join(root, `${gameKey}.json`);
  const zipPath = path.join(root, `${gameKey}.zip`);
  const ownerPath = path.join(romsDir, 'neogeoaes', sourceFile);
  try {
    const manifestStat = await fs.promises.lstat(manifestPath);
    if (!manifestStat.isFile() || manifestStat.size < 1 || manifestStat.size > 4096) return null;
    const manifest = JSON.parse(await fs.promises.readFile(manifestPath, 'utf8'));
    if (manifest.schema !== 1 || manifest.gameKey !== gameKey || manifest.coreCommit !== CORE_COMMIT
      || !HASH_PATTERN.test(manifest.sourceSha256 || '')
      || !HASH_PATTERN.test(manifest.normalizedSha256 || '')) return null;
    const [sourceHash, normalizedHash] = await Promise.all([
      hashRegularFile(ownerPath), hashRegularFile(zipPath),
    ]);
    if (sourceHash !== manifest.sourceSha256 || normalizedHash !== manifest.normalizedSha256) return null;
    return zipPath;
  } catch {
    return null;
  }
}

module.exports = { CORE_COMMIT, resolveNeoGeoCanaryContent };

// Pure catalog projection for the PS5 Switch wheel. The caller must authenticate
// the device and serve the result over the paired HTTPS transport.
const MAX_ROWS = 512;
const MAX_FIELD = 300;

function safeField(value) {
  return typeof value === 'string' && value.length > 0 &&
    value.length <= MAX_FIELD && !/[\t\r\n\x00-\x1f\x7f]/.test(value);
}

function safeSource(value) {
  if (!safeField(value) || value.includes('\\') ||
      !/\.(?:nsp|xci)$/i.test(value)) return false;
  // The scanner visits three directory levels. Keep its relative source path
  // so a game dropped into a system subfolder reaches the native wheel.
  const parts = value.split('/');
  return parts.length <= 4 && parts.every(part =>
    part && part !== '.' && part !== '..' && !part.startsWith('.'));
}

function buildSwitchWheelCatalog(config) {
  const items = config?.items;
  if (!items || Array.isArray(items) || typeof items !== 'object') {
    throw new TypeError('Switch scanner config is missing items');
  }
  const entries = Object.entries(items);
  if (entries.length > MAX_ROWS) throw new RangeError('Switch catalog exceeds PS5 limit');
  const rows = [];
  for (const [key, game] of entries) {
    const title = game?.title;
    const source = game?.source_file;
    if (!safeField(key) || !safeField(title) || !safeSource(source)) {
      throw new TypeError('Switch catalog contains an unsafe or unsupported row');
    }
    // The scanner game key is the NAS media asset basename. No client-local
    // title-to-art map or per-game report is needed.
    rows.push(`${key}\t${title}\t${source}\t\t${key}`);
  }
  // A single newline is an explicit empty snapshot. The PS5 validates and
  // caches it, so removing every ROM cannot resurrect packaged stale rows.
  return { count: rows.length, tsv: rows.length ? `${rows.join('\n')}\n` : '\n' };
}

module.exports = { buildSwitchWheelCatalog, MAX_ROWS };

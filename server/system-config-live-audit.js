'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { NATIVE_ONLY_SYSTEMS } = require('./system-config-check');

const configDir = process.env.EMUHUB_CONFIG_DIR || '/config';
const baseUrl = process.env.EMUHUB_FRONTEND_URL || 'http://127.0.0.1:89';
const fields = ['preferred_core', 'preferred_shader', 'webgl2_enabled', 'vsync_enabled', 'threads'];

async function main() {
  const candidates = [];
  for (const file of fs.readdirSync(configDir).filter((name) => name.endsWith('.json'))) {
    const systemId = path.basename(file, '.json');
    if (NATIVE_ONLY_SYSTEMS.has(systemId) || systemId === 'main' || systemId === 'settings') continue;
    let config;
    try { config = JSON.parse(fs.readFileSync(path.join(configDir, file), 'utf8')); }
    catch { continue; }
    if (!config?.defaults || !config?.items) continue;
    const gameKey = Object.keys(config.items).find((key) => key && key.length <= 512 && !/[\\/]/.test(key));
    if (gameKey) candidates.push({ systemId, gameKey, defaults: config.defaults });
  }
  const failures = [];
  let checked = 0;
  let cursor = 0;
  async function worker() {
    while (cursor < candidates.length) {
      const { systemId, gameKey, defaults } = candidates[cursor++];
      try {
        const url = new URL(`/api/launch-config/${encodeURIComponent(systemId)}/${encodeURIComponent(gameKey)}`, baseUrl);
        url.searchParams.set('gameKey', gameKey);
        const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const launch = await response.json();
        if (launch.resolved_game_key !== gameKey) throw new Error('resolved a different game');
        for (const field of fields) {
          if (JSON.stringify(launch.defaults?.[field]) !== JSON.stringify(defaults[field])) {
            throw new Error(`${field} differs between saved config and launch response`);
          }
        }
        checked++;
      } catch (error) {
        failures.push({ systemId, gameKey, error: error.message });
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, candidates.length) }, () => worker()));
  console.log(JSON.stringify({ candidates: candidates.length, checked, failures }, null, 2));
  if (failures.length) process.exitCode = 1;
}

main().catch((error) => { console.error(error); process.exitCode = 1; });

#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const playerPath = path.join(root, 'public', 'emulator-player.html');
const systemsPath = path.join(root, 'src', 'config', 'systems.ts');
const source = fs.readFileSync(playerPath, 'utf8');
const systemsSource = fs.readFileSync(systemsPath, 'utf8');
const start = source.indexOf('const EXTRA_CORE_LANE_CONFIGS = Object.freeze({');
const end = source.indexOf('const CORE_SUBLANE_CONFIG_OVERRIDES = Object.freeze({');
if (start < 0 || end <= start) throw new Error('Core sublane registry was not found');

const registrySource = source.slice(start, end);
const registry = new Map();
let currentSystem = '';
for (const line of registrySource.split(/\r?\n/)) {
  const systemMatch = line.match(/^\s{8}((?:'[^']+')|(?:[A-Za-z0-9_]+)):\s*Object\.freeze\(\{/);
  if (systemMatch) {
    currentSystem = systemMatch[1].replace(/^'|'$/g, '');
    registry.set(currentSystem, []);
    continue;
  }
  if (!currentSystem) continue;
  const coreMatch = line.match(/coreIds:\s*\[([^\]]*)\]/);
  if (!coreMatch) continue;
  const coreIds = [...coreMatch[1].matchAll(/['"]([^'"]+)['"]/g)]
    .map((match) => match[1].toLowerCase());
  registry.set(currentSystem, coreIds);
}

function canonicalCoreId(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[-_]+/g, '-');
}

// Keep this audit dependency-free so it can run before Vite/TypeScript during
// NAS builds. System entries are deliberately parsed from their stable,
// two-space-indented registry shape instead of evaluating application code.
const declaredSystems = new Map();
const betaSystems = new Set();
const nativeOnlySystems = new Set();
const systemEntryPattern = /^  (?:(\w+)|'([^']+)'): \{\n([\s\S]*?)(?=^  (?:(?:\w+)|(?:'[^']+')): \{|^};)/gm;
let systemMatch;
while ((systemMatch = systemEntryPattern.exec(systemsSource))) {
  const systemId = systemMatch[1] || systemMatch[2];
  const body = systemMatch[3];
  const primary = body.match(/retroarchCore:\s*'([^']+)'/)?.[1] || '';
  const altBody = body.match(/altCores:\s*\[([^\]]*)\]/)?.[1] || '';
  const alternatives = [...altBody.matchAll(/'([^']+)'/g)].map((match) => match[1]);
  declaredSystems.set(systemId, [primary, ...alternatives].filter(Boolean));
  if (/releaseStatus:\s*'beta'/.test(body)) betaSystems.add(systemId);
  if (/nativeOnly:\s*true/.test(body)) nativeOnlySystems.add(systemId);
}

const failures = [];
for (const [systemId, coreIds] of registry) {
  if (!coreIds.length) failures.push(`${systemId}: no core IDs registered`);
  const laneIds = coreIds.map((coreId) => `${systemId}/${coreId.replace(/[^a-z0-9]+/g, '-')}`);
  if (new Set(laneIds).size !== laneIds.length) failures.push(`${systemId}: duplicate core sublane identity`);
}

const declaredCoreLanes = [];
const betaDeclaredCoreLanes = [];
const nonBetaDeclaredCoreLanes = [];
const missingDeclaredCoreLanes = [];
for (const [systemId, coreIds] of declaredSystems) {
  if (nativeOnlySystems.has(systemId)) continue;
  const laneCoreIds = registry.get(systemId) || [];
  const canonicalLaneCoreIds = new Set(laneCoreIds.map(canonicalCoreId));
  for (const coreId of coreIds) {
    const laneId = `${systemId}/${canonicalCoreId(coreId)}`;
    declaredCoreLanes.push(laneId);
    if (betaSystems.has(systemId)) betaDeclaredCoreLanes.push(laneId);
    else nonBetaDeclaredCoreLanes.push(laneId);
    if (!canonicalLaneCoreIds.has(canonicalCoreId(coreId))) {
      missingDeclaredCoreLanes.push(laneId);
    }
  }
}
for (const laneId of missingDeclaredCoreLanes) {
  failures.push(`${laneId}: declared primary/alternate core has no explicit inherited sublane`);
}

const requiredRuntimeMarkers = [
  'function getConfiguredCoreLaneConfig(',
  'function resolveGenericExtraCoreLaunchLane(',
  'perCoreSublane: !!config && !!normalizedConfiguredCore',
  'coreLane: normalizedConfiguredCore',
  'createLaunchLaneRecord(`${systemId}/${laneCore}`',
];
for (const marker of requiredRuntimeMarkers) {
  if (!source.includes(marker)) failures.push(`runtime marker missing: ${marker}`);
}

const configDir = process.argv[2] ? path.resolve(process.argv[2]) : '';
let configuredCount = 0;
const configuredSystemAliases = [];
if (configDir && fs.existsSync(configDir)) {
  const ignoredConfigIds = new Set([
    'settings', 'main', 'extra-cores', 'emulatorjs-cores', 'scan-results',
    'remote-access-state', 'emulatorjs-core-file-metadata', 'retroarch-assets-metadata',
    'scummvm-compatibility', 'scummvm-official-ids', 'scummvm-id-overrides',
  ]);
  for (const filename of fs.readdirSync(configDir).filter((name) => name.endsWith('.json') && !name.endsWith('-hidden.json'))) {
    const systemId = filename.slice(0, -5);
    if (ignoredConfigIds.has(systemId) || systemId.startsWith('curated-list-')) continue;
    let config;
    try {
      config = JSON.parse(fs.readFileSync(path.join(configDir, filename), 'utf8'));
    } catch {
      continue;
    }
    const preferredCore = String(config?.defaults?.preferred_core || config?.defaults?.emulator || '').toLowerCase();
    if (!preferredCore) continue;
    if (nativeOnlySystems.has(systemId)) continue;
    configuredCount += 1;
    const laneCores = registry.get(systemId) || [];
    if (!laneCores.includes(preferredCore)) {
      // 3DS stores the EJS system ID; its native desktop provider is Azahar.
      if (systemId === '3ds' && preferredCore === '3ds' && laneCores.includes('azahar')) {
        configuredSystemAliases.push({ systemId, configuredAlias: preferredCore, mappedCore: 'azahar' });
      } else {
        failures.push(`${systemId}/${preferredCore}: configured core has no explicit sublane`);
      }
    }
  }
}

const coreCount = [...registry.values()].reduce((total, coreIds) => total + coreIds.length, 0);
const report = {
  declaredSystemsAudited: declaredSystems.size,
  declaredPrimaryAndAlternateCores: declaredCoreLanes.length,
  betaDeclaredPrimaryAndAlternateCores: betaDeclaredCoreLanes.length,
  nonBetaDeclaredPrimaryAndAlternateCores: nonBetaDeclaredCoreLanes.length,
  betaDeclaredCoreLanes,
  nativeOnlySystemsExcluded: [...nativeOnlySystems].sort(),
  systemsWithSublanes: registry.size,
  explicitCoreSublanes: coreCount,
  inheritedDeclaredCoreSublanes: declaredCoreLanes.length - missingDeclaredCoreLanes.length,
  missingDeclaredCoreSublanes: missingDeclaredCoreLanes,
  configuredCoresAudited: configuredCount,
  configuredSystemAliases,
  failures,
};
console.log(JSON.stringify(report, null, 2));
if (failures.length) process.exitCode = 1;

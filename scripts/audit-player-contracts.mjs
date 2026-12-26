#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (...segments) => fs.readFileSync(path.join(root, ...segments), 'utf8');
const host = read('src', 'pages', 'EmulatorPlayer.tsx');
const systemsSource = read('src', 'config', 'systems.ts');
const genericPlayer = read('public', 'emulator-player.html');
const dolphinPlayer = read('public', 'dolphin-player.html');
const controlProfiles = read('src', 'lib', 'playerControlProfiles.ts');

const failures = [];
const systemIds = [...systemsSource.matchAll(/^  (?:(\w+)|'([^']+)'): \{/gm)]
  .map((match) => match[1] || match[2]);
const sublaneSlice = genericPlayer.slice(
  genericPlayer.indexOf('const EXTRA_CORE_LANE_CONFIGS = Object.freeze({'),
  genericPlayer.indexOf('const CORE_SUBLANE_CONFIG_OVERRIDES = Object.freeze({'),
);
const sublaneSystems = [...sublaneSlice.matchAll(/^\s{8}((?:'[^']+')|(?:[A-Za-z0-9_]+)):\s*Object\.freeze\(\{/gm)]
  .map((match) => match[1].replace(/^'|'$/g, ''));
const auditedSystemIds = Array.from(new Set([...systemIds, ...sublaneSystems]));

const dedicatedPlayerDocuments = {
  quake: 'quake-player.html',
  gamecube: 'dolphin-player.html',
  wii: 'dolphin-player.html',
  dreamcast: 'dreamcast-player.html',
  segaCD: 'segacd-player.html',
  '3do': '3do-player.html',
  cdi: 'cdi-player.html',
  pcecd: 'pcecd-player.html',
  pcfx: 'pcfx-player.html',
};
const hostCoveredPlayerDocuments = Array.from(new Set([
  'emulator-player.html',
  ...Object.values(dedicatedPlayerDocuments).filter((name) => name !== 'dolphin-player.html'),
]));

for (const name of hostCoveredPlayerDocuments) {
  const source = read('public', name);
  for (const marker of [
    "querySelector('.ejs_loading_text')",
    'reportLoadingProgress(runtimeText)',
    'window.EJS_defaultControls =',
  ]) {
    if (!source.includes(marker)) failures.push(`${name}: missing ${marker}`);
  }
}

for (const marker of [
  '<LogoReadabilityHalo',
  'prettifyGameDisplayTitle(',
  "query.set('launchTitle'",
  "query.append('launchLogo'",
  "controlsButton.dataset.emuhubIntegratedControls = 'true'",
  "controlsButton.setAttribute('aria-label', 'Game controls')",
  "controlsButton.title = 'Game controls: input mode, button mapping, and help'",
  "controlsLabel.textContent = 'Game controls'",
  '__emuhubControlsToolbarListenerDocument',
  'frameWindow.__emuhubOpenNativeControlMapping = () =>',
  "menu.dataset.emuhubFallbackContextMenu = 'true'",
]) {
  if (!host.includes(marker)) failures.push(`host player: missing ${marker}`);
}

for (const marker of [
  'emuhub-status-art-wrap::before',
  'function prettifyLaunchTitle(',
  'function inferProgressFromMessage(',
  'function hasPaintedDolphinFrame(runtimeVisual)',
  'function installDolphinControlsHelp()',
  "link.textContent = 'Default controls'",
  'window.EJS_defaultControls = DEFAULT_CONTROLS',
]) {
  if (!dolphinPlayer.includes(marker)) failures.push(`dolphin-player.html: missing ${marker}`);
}

const visualType = controlProfiles.match(/export type PlayerControlVisual\s*=\s*([^;]+);/);
const visualVariants = visualType
  ? [...visualType[1].matchAll(/'([^']+)'/g)]
    .map((match) => match[1])
  : [];
for (const visual of ['computer', 'nes', 'standard', 'sega-six', 'arcade-six', 'n64', 'dual-analog']) {
  if (!visualVariants.includes(visual)) failures.push(`control profiles: missing visual ${visual}`);
}
for (const marker of [
  'export function resolvePlayerControlProfile(',
  'export function listDeclaredPlayerControlLanes()',
]) {
  if (!controlProfiles.includes(marker)) failures.push(`control profiles: missing ${marker}`);
}

for (const systemId of auditedSystemIds) {
  const playerDocument = dedicatedPlayerDocuments[systemId] || 'emulator-player.html';
  if (!fs.existsSync(path.join(root, 'public', playerDocument))) {
    failures.push(`${systemId}: missing player document ${playerDocument}`);
  }
}

const report = {
  systemsAudited: auditedSystemIds.length,
  hostCoveredSystems: auditedSystemIds.filter((id) => dedicatedPlayerDocuments[id] !== 'dolphin-player.html').length,
  directDolphinSystems: auditedSystemIds.filter((id) => dedicatedPlayerDocuments[id] === 'dolphin-player.html').length,
  hostCoveredPlayerDocuments: hostCoveredPlayerDocuments.length,
  loadingSequence: ['game wheel selection', 'branded logo loader', 'painted gameplay'],
  controlsDiscovery: ['native EmulatorJS bottom toolbar', 'native EmulatorJS context menu', 'ScummVM fallback context menu', 'Dolphin direct context menu'],
  failures,
};

console.log(JSON.stringify(report, null, 2));
if (failures.length) process.exitCode = 1;

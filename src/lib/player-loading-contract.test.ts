import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const PLAYER_DOCUMENTS = [
  '3do-player.html',
  'cdi-player.html',
  'dreamcast-player.html',
  'emulator-player.html',
  'pcecd-player.html',
  'pcfx-player.html',
  'quake-player.html',
  'segacd-player.html',
];
const hostSource = readFileSync(resolve(process.cwd(), 'src', 'pages', 'EmulatorPlayer.tsx'), 'utf8');
const dolphinSource = playerSource('dolphin-player.html');

function playerSource(name: string) {
  return readFileSync(resolve(process.cwd(), 'public', name), 'utf8');
}

describe('player loading contract', () => {
  it.each(PLAYER_DOCUMENTS)('%s mirrors EmulatorJS loading text to the host progress overlay', (name) => {
    const source = playerSource(name);
    expect(source).toContain("querySelector('.ejs_loading_text')");
    expect(source).toContain("reportLoadingProgress(runtimeText)");
    expect(source).toContain("[/loading emulator/i, 30]");
  });

  it.each(PLAYER_DOCUMENTS)('%s gives large game download and decompression separate progress ranges', (name) => {
    const source = playerSource(name);
    expect(source).toContain('if (/Download Game Data/i.test(text)) return clampLoadingProgress(60 + (normalized * 0.20));');
    expect(source).toContain('if (/Decompress Game Data/i.test(text)) return clampLoadingProgress(80 + (normalized * 0.16));');
    expect(source).toContain('if (/Starting game/i.test(text)) return clampLoadingProgress(96 + (normalized * 0.03));');
    expect(source).not.toContain('if (/Download Game Data/i.test(text)) return clampLoadingProgress(60 + (normalized * 0.32));');
  });

  it('keeps Sega CD covered until a stable runtime canvas is available', () => {
    const source = playerSource('segacd-player.html');
    expect(source).toContain("runtimeVisual = emulatorContainer?.querySelector('canvas, video')");
    expect(source).toContain("(Date.now() - visualReadyAt) >= 1500");
    expect(source).toContain("reportLoadingProgress('Waiting for first playable frame…', 98)");
    expect(source).not.toContain("if (statusEl) statusEl.remove();\n              scheduleRuntimeShaderCatalogSync('script-load');");
  });

  it('lets the dedicated CD-i player honor an enabled threaded-core preference', () => {
    const source = playerSource('cdi-player.html');
    const threadingPolicy = source.slice(
      source.indexOf('function shouldUseThreadsForSystem'),
      source.indexOf('function resolveLaunchPreflightMode'),
    );

    expect(threadingPolicy).toContain(
      'const configuredThreads = normalizeBoolLike(game?.threads ?? defaults?.threads, false);',
    );
    expect(threadingPolicy).toContain(': configuredThreads);');
    expect(threadingPolicy).not.toContain(
      "THREAD_DISABLED_BY_DEFAULT_SYSTEMS.has(systemId) && !threadOverrideEnabled",
    );
    expect(source).toContain("const THREAD_DISABLED_BY_DEFAULT_SYSTEMS = new Set(['cdi']);");
  });

  it('only bypasses black-frame sampling for the established started canvas lanes', () => {
    const visualGate = hostSource.slice(hostSource.indexOf('if (!doc || !childWindow?.__emuhubGameStarted)'), hostSource.indexOf("const sampleCanvas = doc.createElement('canvas')"));
    expect(visualGate).toContain('if (!doc || !childWindow?.__emuhubGameStarted) return false;');
    expect(visualGate).toContain('if (statusVisible) return false;');
    expect(visualGate).toContain('if (rect.width < 64 || rect.height < 64) return false;');
    expect(visualGate).toContain("if (systemId === '3do' || systemId === 'pc88' || systemId === 'segaCD' || systemId === 'segaSaturn') return true;");
    expect(hostSource).toContain("if (systemId === 'pc88' && keyboardMode !== 'raw') return;");
  });

  it('uses the N64 core-start marker instead of an unreadable WebGL luma copy', () => {
    expect(hostSource).toContain("if (systemId === 'n64') return childWindow.EJS_emulator?.started === true;");
  });

  it('assigns the EightyOne Sinclair keyboard to port two without changing other cores', () => {
    const source = playerSource('emulator-player.html');
    const configPatch = source.slice(
      source.indexOf('function installVsyncGameManagerRetroArchPatch'),
      source.indexOf('function scheduleVsyncGameManagerRetroArchPatch'),
    );
    expect(configPatch).toContain("if (systemId === 'zx81') {");
    expect(configPatch).toContain('input_libretro_device_p2 = "259"');
    expect(configPatch).toContain("requestedKeyboardMode === 'retropad' ? '257' : '0'");
    expect(source).toContain('function scheduleZx81RuntimeKeyboardDevice()');
    expect(source).toContain('setDevice(1, 259)');
  });

  it('uses configured shaders as defaults without locking player shader controls', () => {
    const source = playerSource('emulator-player.html');
    expect(source).toContain('respectPersistedShaderSelection: config?.respectPersistedShaderSelection !== false');
    expect(source).toContain('const disableShaderFromPersisted = !explicitShaderParam');
    expect(source).toContain('|| activePersistedRuntimeShader');
    expect(source).toContain("window.__emuhubPlayerShaderOverride = selectedShader;");
    expect(source).toMatch(/const observedMethods = \(systemId === 'msx' \|\| systemId === 'msx2'\)\s*\? \['changeSettingOption'\]\s*:\s*\['changeSettingOption', 'menuOptionChanged'\];/);
    expect(source).toContain('for (const methodName of observedMethods)');
    expect(source).toContain('withManagedRuntimeShaderMutation(() => {');
    expect(source).toContain('if (hasPlayerRuntimeShaderSelection()) return false;');
    expect(source).toContain("? (requestedRuntimeShader || runtimeShader || effectiveLaunchLaneForcedRuntimeShader)");
    expect(source).toContain("!deferRuntimeShaderUntilGameStart && !launchLane.policy?.respectPersistedShaderSelection");
    const msxHostSanitizer = hostSource.slice(
      hostSource.indexOf('function sanitizeMsxCoreSettingsStorage'),
      hostSource.indexOf('function normalizeMsxSettingsKeyToken'),
    );
    const msxHostSeed = hostSource.slice(
      hostSource.indexOf('function seedMsxCoreSettingsStorage'),
      hostSource.indexOf('function buildGenericCoreSettingsSeedKeys'),
    );
    expect(msxHostSanitizer).not.toContain('settings.shader =');
    expect(msxHostSeed).not.toContain('settings.shader =');
  });

  it('selects the visible Mesen canvas before revealing Famicom Disk System gameplay', () => {
    expect(hostSource).toContain("systemId === 'fds'");
    expect(hostSource).toContain("querySelectorAll<HTMLElement>('canvas, video')");
    expect(hostSource).toContain('candidateRect.width >= 64 && candidateRect.height >= 64');
    expect(hostSource).toContain("'v428-fds-stable-timing-control-migration'");
  });

  it('does not fabricate 99 percent while a large game transfer is still active', () => {
    expect(hostSource).toContain('const ACTIVE_LOADING_TRANSFER_PATTERN');
    expect(hostSource).toContain('percent: current.percent');
    expect(hostSource).toContain('ACTIVE_LOADING_TRANSFER_PATTERN.test(current.message)');
    expect(hostSource).not.toContain('percent: Math.max(current.percent, 99)');
  });

  it('keeps loading labels monotonic and caps malformed runtime percentages', () => {
    const source = playerSource('emulator-player.html');
    expect(source).toContain("replace(/\\b(\\d{3,})%/g");
    expect(source).toContain('Math.max(0, Math.min(100, percent))');
    expect(hostSource).toContain('message: nextPercent < current.percent ? current.message : nextMessage');
  });

  it('defaults PC-88 directions to arrows while retaining optional numpad and disk controls', () => {
    expect(hostSource).toContain("localStorage.getItem(PC88_DIRECTION_MODE_STORAGE_KEY) === 'numpad' ? 'numpad' : 'arrows'");
    expect(hostSource).toContain("ArrowUp: { key: '8', code: 'Numpad8', keyCode: 104 }");
    expect(hostSource).toContain("const shoulderButton = event.shiftKey ? 11 : 10;");
    expect(hostSource).toContain("`PC-88 directions: ${pc88DirectionMode === 'arrows' ? 'Arrow keys' : 'Numpad'}`");
  });

  it('keeps P2000 on its isolated real-shader post-boot lane', () => {
    const source = playerSource('emulator-player.html');
    const p2000Lane = source.slice(source.indexOf("p2000: Object.freeze({"), source.indexOf("pc88: Object.freeze({"));
    expect(p2000Lane).toContain("coreIds: ['m2000']");
    expect(p2000Lane).toContain('deferRuntimeShaderUntilGameStart: true');
    expect(p2000Lane).toContain('runtimeRetroArchShaderKeeper: true');
    expect(p2000Lane).toContain('quietRuntimeShaderStartup: true');
    expect(p2000Lane).not.toContain('frontendShaderFallback');
  });

  it('keeps Retro8 startup shader resets out of the visible boot path', () => {
    const source = playerSource('emulator-player.html');
    const retro8Lane = source.slice(source.indexOf("retro8: Object.freeze({"), source.indexOf("scummvm: Object.freeze({"));
    expect(retro8Lane).toContain("coreIds: ['retro8']");
    expect(retro8Lane).toContain('deferRuntimeShaderUntilGameStart: true');
    expect(retro8Lane).toContain('runtimeRetroArchShaderKeeper: true');
    expect(retro8Lane).toContain('completeRuntimeShaderCatalog: true');
    expect(retro8Lane).toContain('quietRuntimeShaderStartup: true');
    expect(retro8Lane).not.toContain('frontendShaderFallback');
  });

  it('passes friendly title and wheel art into the direct Dolphin loader before core startup', () => {
    expect(hostSource).toContain("query.set('launchTitle', formatLaunchDisplayTitle");
    expect(hostSource).toContain("query.append('launchLogo', source)");
    expect(dolphinSource).toContain("params.get('launchTitle')");
    expect(dolphinSource).toContain("params.getAll('launchLogo')");
    expect(dolphinSource).toContain('emuhub-status-art-wrap::before');
    expect(dolphinSource).toContain('drop-shadow(0 0 3px rgba(255, 255, 255, 0.98))');
    expect(dolphinSource).toContain('function hasPaintedDolphinFrame(runtimeVisual)');
    expect(dolphinSource).toContain("statusMessageEl.textContent = 'Waiting for first painted frame…'");
  });
});

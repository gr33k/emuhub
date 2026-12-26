import { describe, expect, it } from 'vitest';
import {
  applyClientPerformanceLaunchOverrides,
  detectClientPerformanceProfile,
  detectClientRuntimeProfile,
  getClientRuntimeProfile,
  getWebOsPackagedReleaseVersion,
  normalizeWebOsGameplayQuality,
  resolveWebOsCanvasMode,
  resolveClientMediaUrl,
  resolveClientCoreLane,
} from './clientPerformance';
import {
  applyClientPerformanceMediaSettings,
  DEFAULT_FRONTEND_MEDIA_SETTINGS,
} from './frontendSettings';

describe('client performance profile', () => {
  it('selects the legacy profile for the installed AFTN client and the new explicit marker', () => {
    expect(detectClientPerformanceProfile('Mozilla/5.0 EmuHubFireTV/0.2.2 (AFTN)')).toBe('legacy-fire-tv');
    expect(detectClientPerformanceProfile(
      'Mozilla/5.0 EmuHubFireTV/0.2.3 (model=AFTN; device=needle; performance=legacy)',
    )).toBe('legacy-fire-tv');
  });

  it('selects the enhanced profile for the Fire TV Stick 4K Plus model or marker', () => {
    const previousClientUa =
      'Mozilla/5.0 EmuHubFireTV/0.2.3 (model=AFTMA08C15; device=karat; performance=standard)';
    expect(detectClientPerformanceProfile(previousClientUa)).toBe('enhanced-fire-tv');
    expect(detectClientRuntimeProfile(previousClientUa)).toEqual({
      family: 'fire-tv',
      performance: 'enhanced-fire-tv',
    });
    expect(detectClientPerformanceProfile(
      'Mozilla/5.0 EmuHubFireTV/0.3.0 (model=AFTMA08C15; device=karat; performance=enhanced)',
    )).toBe('enhanced-fire-tv');
  });

  it('leaves other newer Fire TV, ordinary Safari, and ordinary web clients on the default path', () => {
    expect(detectClientPerformanceProfile(
      'Mozilla/5.0 EmuHubFireTV/0.2.3 (model=AFTKA; device=mantis; performance=standard)',
    )).toBe('default');
    expect(detectClientPerformanceProfile('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)')).toBe('default');
    expect(detectClientPerformanceProfile('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/138')).toBe('default');
  });

  it('keeps future native shells in explicit client families without inheriting Fire TV quirks', () => {
    expect(detectClientRuntimeProfile('Mozilla/5.0 EmuHubIOS/1.0')).toEqual({ family: 'ios', performance: 'ios-native' });
    expect(detectClientRuntimeProfile('Mozilla/5.0 EmuHubAndroid/1.0')).toEqual({ family: 'android', performance: 'default' });
    expect(detectClientRuntimeProfile('Mozilla/5.0 EmuHubWebOS/1.0')).toEqual({ family: 'webos', performance: 'webos-tv' });
    expect(detectClientRuntimeProfile('Mozilla/5.0 EmuHubDesktopWindows/1.0')).toEqual({ family: 'desktop-windows', performance: 'default' });
    expect(detectClientRuntimeProfile('Mozilla/5.0 EmuHubDesktopMacOS/1.0')).toEqual({ family: 'desktop-macos', performance: 'default' });
  });

  it('recognizes the native iOS launch marker even if WebKit changes the user-agent suffix', () => {
    const safariUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)';
    expect(detectClientRuntimeProfile(safariUa, '?embeddedClient=ios&nativeControls=1')).toEqual({
      family: 'ios',
      performance: 'ios-native',
    });
    expect(detectClientRuntimeProfile(safariUa, '?clientCoreLane=ios')).toEqual({
      family: 'ios',
      performance: 'ios-native',
    });
  });

  it('detects the hosted LG webOS shell from launch query markers', () => {
    const webOsUa = 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/120 Safari/537.36';
    expect(detectClientRuntimeProfile(webOsUa, '?client=webos&shell=lg-webos')).toEqual({
      family: 'webos',
      performance: 'webos-tv',
    });
    expect(detectClientPerformanceProfile(webOsUa, '?shell=lg-webos')).toBe('webos-tv');
  });

  it('keeps the LG app profile after SPA navigation drops the launch query', () => {
    const webOsUa = 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/120 Safari/537.36';
    expect(detectClientRuntimeProfile(webOsUa, '', true)).toEqual({
      family: 'webos',
      performance: 'webos-tv',
    });
    expect(detectClientPerformanceProfile(webOsUa, '', true)).toBe('webos-tv');
  });

  it('retains the packaged LG bundle version after SPA navigation drops the launch query', () => {
    const originalUrl = window.location.href;
    window.sessionStorage.clear();
    try {
      window.history.replaceState({}, '', '/?client=webos&shell=lg-webos&clientVersion=1.25.56');
      getClientRuntimeProfile();
      window.history.replaceState({}, '', '/profile');
      expect(getWebOsPackagedReleaseVersion()).toBe('1.25.56');
    } finally {
      window.sessionStorage.clear();
      window.history.replaceState({}, '', originalUrl);
    }
  });

  it('does not classify an unmarked webOS browser session as the packaged LG app', () => {
    const webOsUa = 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/120 Safari/537.36';
    expect(detectClientRuntimeProfile(webOsUa)).toEqual({
      family: 'web',
      performance: 'default',
    });
  });

  it('keeps independent core-lane identities while web remains the canonical default', () => {
    expect(resolveClientCoreLane({ family: 'web', performance: 'default' })).toBe('web');
    expect(resolveClientCoreLane({ family: 'webos', performance: 'webos-tv' })).toBe('lg-webos');
    expect(resolveClientCoreLane({ family: 'fire-tv', performance: 'legacy-fire-tv' })).toBe('fire-tv-legacy');
    expect(resolveClientCoreLane({ family: 'fire-tv', performance: 'default' })).toBe('fire-tv-standard');
    expect(resolveClientCoreLane({ family: 'fire-tv', performance: 'enhanced-fire-tv' })).toBe('fire-tv-enhanced');
    expect(resolveClientCoreLane({ family: 'android', performance: 'default' })).toBe('android');
    expect(resolveClientCoreLane({ family: 'ios', performance: 'ios-native' })).toBe('ios');
  });

  it('keeps web media canonical and routes only the LG lane through its fast-start cache', () => {
    const originalWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { location: { origin: 'https://emuhub.tv' } },
    });
    try {
      const source = '/data/main/videos/arcade.mp4?v=42';
      expect(resolveClientMediaUrl(source, 'web')).toBe(source);
      expect(resolveClientMediaUrl(source, 'fire-tv-enhanced')).toBe(source);
      expect(resolveClientMediaUrl(source, 'lg-webos')).toBe(
        '/api/client-media/lg-webos/faststart?src=%2Fdata%2Fmain%2Fvideos%2Farcade.mp4&v=42',
      );
      expect(resolveClientMediaUrl(source, 'lg-webos', 1.7303)).toBe(
        '/api/client-media/lg-webos/faststart?src=%2Fdata%2Fmain%2Fvideos%2Farcade.mp4%3Ffit%3D1730&v=42',
      );
      expect(resolveClientMediaUrl('https://cdn.example/video.mp4', 'lg-webos')).toBe(
        'https://cdn.example/video.mp4',
      );
    } finally {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: originalWindow,
      });
    }
  });

  it('keeps Fire TV speed-first while preserving configured webOS shaders', () => {
    const legacy = applyClientPerformanceLaunchOverrides(
      new URLSearchParams('shader=crt-easymode.glslp&opt.webgl2Enabled=enabled'),
      'legacy-fire-tv',
    );
    expect(legacy.get('clientPerformance')).toBe('legacy-fire-tv');
    expect(legacy.get('shader')).toBe('none');
    expect(legacy.get('opt.shader')).toBe('disabled');
    expect(legacy.get('opt.webgl2Enabled')).toBe('disabled');

    const enhanced = applyClientPerformanceLaunchOverrides(
      new URLSearchParams(),
      'enhanced-fire-tv',
    );
    expect(enhanced.get('clientPerformance')).toBe('enhanced-fire-tv');
    expect(enhanced.get('shader')).toBe('none');
    expect(enhanced.has('opt.shader')).toBe(false);
    expect(enhanced.has('opt.webgl2Enabled')).toBe(false);

    const enhancedDiagnostic = applyClientPerformanceLaunchOverrides(
      new URLSearchParams('shader=crt-easymode.glslp'),
      'enhanced-fire-tv',
    );
    expect(enhancedDiagnostic.get('clientPerformance')).toBe('enhanced-fire-tv');
    expect(enhancedDiagnostic.get('shader')).toBe('crt-easymode.glslp');
    expect(enhancedDiagnostic.has('opt.shader')).toBe(false);
    expect(enhancedDiagnostic.has('opt.webgl2Enabled')).toBe(false);

    const webos = applyClientPerformanceLaunchOverrides(
      new URLSearchParams(),
      'webos-tv',
      'lg-webos',
    );
    expect(webos.get('clientPerformance')).toBe('webos-tv');
    expect(webos.get('clientCoreLane')).toBe('lg-webos');
    expect(webos.has('shader')).toBe(false);
    expect(webos.get('webosCanvas')).toBe('1080p');
    expect(webos.has('opt.shader')).toBe(false);
    expect(webos.has('opt.webgl2Enabled')).toBe(false);

    const webosDiagnostic = applyClientPerformanceLaunchOverrides(
      new URLSearchParams('shader=crt-easymode.glslp'),
      'webos-tv',
      'lg-webos',
    );
    expect(webosDiagnostic.get('clientPerformance')).toBe('webos-tv');
    expect(webosDiagnostic.get('shader')).toBe('crt-easymode.glslp');
    expect(webosDiagnostic.get('webosCanvas')).toBe('1080p');
    expect(webosDiagnostic.has('opt.shader')).toBe(false);
    expect(webosDiagnostic.has('opt.webgl2Enabled')).toBe(false);

    const webosGameBoy = applyClientPerformanceLaunchOverrides(
      new URLSearchParams('system=gb'),
      'webos-tv',
      'lg-webos',
      'auto',
    );
    expect(webosGameBoy.has('shader')).toBe(false);
    expect(webosGameBoy.get('webosCanvas')).toBe('720p');

    const webosGameBoyQuality = applyClientPerformanceLaunchOverrides(
      new URLSearchParams('system=gb'),
      'webos-tv',
      'lg-webos',
      'quality',
    );
    expect(webosGameBoyQuality.get('shader')).toBe('gb-palette-light.glslp');
    expect(webosGameBoyQuality.get('webosCanvas')).toBe('1080p');

    const webosGameBoyPerformance = applyClientPerformanceLaunchOverrides(
      new URLSearchParams('system=gb'),
      'webos-tv',
      'lg-webos',
      'performance',
    );
    expect(webosGameBoyPerformance.has('shader')).toBe(false);
    expect(webosGameBoyPerformance.get('webosCanvas')).toBe('540p');

    const webosScummAuto = applyClientPerformanceLaunchOverrides(
      new URLSearchParams('system=scummvm'),
      'webos-tv',
      'lg-webos',
      'auto',
    );
    expect(webosScummAuto.get('scummAudio')).toBe('mt32-efficient');

    const webosScummQuality = applyClientPerformanceLaunchOverrides(
      new URLSearchParams('system=scummvm'),
      'webos-tv',
      'lg-webos',
      'quality',
    );
    expect(webosScummQuality.get('scummAudio')).toBe('mt32-full');

    const webosScummPerformance = applyClientPerformanceLaunchOverrides(
      new URLSearchParams('system=scummvm'),
      'webos-tv',
      'lg-webos',
      'performance',
    );
    expect(webosScummPerformance.get('scummAudio')).toBe('adlib');

    const ios = applyClientPerformanceLaunchOverrides(
      new URLSearchParams(),
      'ios-native',
      'ios',
    );
    expect(ios.get('clientPerformance')).toBe('ios-native');
    expect(ios.get('clientCoreLane')).toBe('ios');
    expect(ios.has('opt.webgl2Enabled')).toBe(false);
    expect(ios.has('shader')).toBe(false);

    const normal = new URLSearchParams('shader=crt-easymode.glslp&opt.webgl2Enabled=enabled');
    applyClientPerformanceLaunchOverrides(normal, 'default', 'web');
    expect(normal.toString()).toBe('shader=crt-easymode.glslp&opt.webgl2Enabled=enabled');
  });

  it('keeps LG gameplay quality local to the webOS lane and preserves explicit diagnostics', () => {
    expect(normalizeWebOsGameplayQuality('QUALITY')).toBe('quality');
    expect(normalizeWebOsGameplayQuality('unexpected')).toBe('auto');
    expect(resolveWebOsCanvasMode('gb', 'auto')).toBe('720p');
    expect(resolveWebOsCanvasMode('nes', 'auto')).toBe('720p');
    expect(resolveWebOsCanvasMode('snes', 'auto')).toBe('720p');
    expect(resolveWebOsCanvasMode('segaMD', 'auto')).toBe('720p');
    expect(resolveWebOsCanvasMode('pcecd', 'auto')).toBe('720p');
    expect(resolveWebOsCanvasMode('psx', 'auto')).toBe('720p');
    expect(resolveWebOsCanvasMode('scummvm', 'auto')).toBe('720p');
    expect(resolveWebOsCanvasMode('segaSaturn', 'auto')).toBe('540p');
    expect(resolveWebOsCanvasMode('gb', 'balanced')).toBe('720p');
    expect(resolveWebOsCanvasMode('segaSaturn', 'quality')).toBe('1080p');
    expect(resolveWebOsCanvasMode('nes', 'performance')).toBe('540p');

    const explicit = applyClientPerformanceLaunchOverrides(
      new URLSearchParams('system=segaSaturn&webosCanvas=720p'),
      'webos-tv',
      'lg-webos',
      'performance',
    );
    expect(explicit.get('webosCanvas')).toBe('720p');

    const fireTv = applyClientPerformanceLaunchOverrides(
      new URLSearchParams('system=segaSaturn'),
      'enhanced-fire-tv',
      'fire-tv-enhanced',
      'performance',
    );
    expect(fireTv.has('webosCanvas')).toBe(false);
  });

  it('does not overwrite an explicit enhanced Fire TV shader-off request', () => {
    const enhanced = applyClientPerformanceLaunchOverrides(
      new URLSearchParams('shader=off'),
      'enhanced-fire-tv',
    );
    expect(enhanced.get('clientPerformance')).toBe('enhanced-fire-tv');
    expect(enhanced.get('shader')).toBe('off');
    expect(enhanced.has('opt.shader')).toBe(false);
    expect(enhanced.has('opt.webgl2Enabled')).toBe(false);
  });

  it('keeps explicit enhanced Fire TV shaders available for the later shader pass', () => {
    const enhanced = applyClientPerformanceLaunchOverrides(
      new URLSearchParams('shader=crt-easymode.glslp'),
      'enhanced-fire-tv',
    );
    expect(enhanced.get('clientPerformance')).toBe('enhanced-fire-tv');
    expect(enhanced.get('shader')).toBe('crt-easymode.glslp');
    expect(enhanced.has('opt.shader')).toBe(false);
    expect(enhanced.has('opt.webgl2Enabled')).toBe(false);
  });

  it('disables expensive wheel media only for the legacy profile', () => {
    const configured = {
      ...DEFAULT_FRONTEND_MEDIA_SETTINGS,
      gameWheelPerGameWallpapersEnabled: true,
      gameWheelPreviewVideosEnabled: true,
    };
    expect(applyClientPerformanceMediaSettings(configured, 'legacy-fire-tv')).toEqual({
      ...configured,
      gameWheelPerGameWallpapersEnabled: false,
      gameWheelPreviewVideosEnabled: false,
    });
    expect(applyClientPerformanceMediaSettings(configured, 'default')).toBe(configured);
    expect(applyClientPerformanceMediaSettings(configured, 'enhanced-fire-tv')).toBe(configured);
  });
});

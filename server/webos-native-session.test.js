'use strict';

const assert = require('assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const express = require('express');
const {
  createWebOsNativeSessionService,
} = require('./webos-native-session');
const { resolveIOSNativeDOSCoreOptions } = require('./ios-native-dos-options');

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-webos-native-test-'));
  const dataDir = path.join(root, 'data');
  const romsDir = path.join(root, 'roms');
  const nativeCacheDir = path.join(root, 'native-cache');
  const nativeSourceDir = path.join(root, 'native-source');
  const coreDirectory = path.join(nativeCacheDir, 'cores', 'aarch64');
  const armv7CoreDirectory = path.join(nativeCacheDir, 'cores', 'armv7a');
  const romDirectory = path.join(romsDir, 'gb');
  const dreamcastDirectory = path.join(romsDir, 'dreamcast');
  const gamecubeDirectory = path.join(romsDir, 'gamecube');
  const wiiDirectory = path.join(romsDir, 'wii');
  const pspDirectory = path.join(romsDir, 'psp');
  const ps2Directory = path.join(romsDir, 'ps2');
  const dosDirectory = path.join(romsDir, 'dos');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(nativeSourceDir, { recursive: true });
  fs.mkdirSync(coreDirectory, { recursive: true });
  fs.mkdirSync(armv7CoreDirectory, { recursive: true });
  fs.mkdirSync(romDirectory, { recursive: true });
  fs.mkdirSync(dreamcastDirectory, { recursive: true });
  fs.mkdirSync(gamecubeDirectory, { recursive: true });
  fs.mkdirSync(wiiDirectory, { recursive: true });
  fs.mkdirSync(pspDirectory, { recursive: true });
  fs.mkdirSync(ps2Directory, { recursive: true });
  fs.mkdirSync(dosDirectory, { recursive: true });

  const coreArchive = Buffer.from('locked-native-core-archive');
  const flycastCoreArchive = Buffer.from('locked-flycast-core-archive');
  const dolphinCoreArchive = Buffer.from('locked-dolphin-core-archive');
  const ppssppCoreArchive = Buffer.from('locked-ppsspp-core-archive');
  const pcsx2CoreArchive = Buffer.from('locked-pcsx2-core-archive');
  const dosCoreArchive = Buffer.from('locked-dosbox-pure-core-archive');
  const rom = Buffer.from('native-game-content');
  const dreamcastChd = Buffer.alloc(128, 0x44);
  const gamecubeRvz = Buffer.from('verified-gamecube-rvz');
  const wiiRvz = Buffer.alloc(128, 0x57);
  const wiiWbfs = Buffer.alloc(128, 0x42);
  const wiiConvertedRvz = Buffer.alloc(128, 0x52);
  const pspIso = Buffer.alloc(128, 0x50);
  const ps2Iso = Buffer.alloc(128, 0x32);
  const ps2Bios = Buffer.from('test-ps2-bios');
  const coreArchiveName = 'gambatte_libretro.so.zip';
  const armv7CoreArchiveName = 'gambatte_libretro.armv7.so.zip';
  const flycastCoreArchiveName = 'flycast_libretro.so.zip';
  const dolphinCoreArchiveName = 'dolphin_libretro.so.zip';
  const ppssppCoreArchiveName = 'ppsspp_libretro.so.zip';
  const pcsx2CoreArchiveName = 'pcsx2_libretro.so.zip';
  const dosCoreArchiveName = 'dosbox_pure_libretro.so.zip';
  fs.writeFileSync(path.join(coreDirectory, coreArchiveName), coreArchive);
  fs.writeFileSync(path.join(armv7CoreDirectory, armv7CoreArchiveName), coreArchive);
  fs.writeFileSync(path.join(coreDirectory, flycastCoreArchiveName), flycastCoreArchive);
  fs.writeFileSync(path.join(coreDirectory, dolphinCoreArchiveName), dolphinCoreArchive);
  fs.writeFileSync(path.join(coreDirectory, ppssppCoreArchiveName), ppssppCoreArchive);
  fs.writeFileSync(path.join(coreDirectory, pcsx2CoreArchiveName), pcsx2CoreArchive);
  fs.writeFileSync(path.join(coreDirectory, dosCoreArchiveName), dosCoreArchive);
  fs.writeFileSync(path.join(romDirectory, 'Four-in-One.gb'), rom);
  fs.writeFileSync(
    path.join(dreamcastDirectory, "Army Men - Sarge's Heroes (U).rar"),
    'legacy-dreamcast-rar',
  );
  fs.writeFileSync(
    path.join(dreamcastDirectory, "Army Men - Sarge's Heroes (U).chd"),
    dreamcastChd,
  );
  fs.writeFileSync(path.join(gamecubeDirectory, "Luigi's Mansion.rvz"), gamecubeRvz);
  fs.writeFileSync(path.join(wiiDirectory, 'External Storage Test.rvz'), wiiRvz);
  fs.writeFileSync(path.join(wiiDirectory, 'Skyward Range Test.wbfs'), wiiWbfs);
  fs.writeFileSync(path.join(wiiDirectory, 'Skyward Range Test.rvz'), wiiConvertedRvz);
  fs.writeFileSync(path.join(pspDirectory, 'Assassins Creed.iso'), pspIso);
  fs.writeFileSync(path.join(ps2Directory, 'Cars.iso'), ps2Iso);
  fs.writeFileSync(path.join(root, 'scph39001.bin'), ps2Bios);
  fs.writeFileSync(path.join(dosDirectory, 'Audio Choice.dosz'), 'dos-audio-test-content');
  fs.writeFileSync(
    path.join(nativeSourceDir, 'NATIVE_SESSION_MAP.json'),
    JSON.stringify({
      schemaVersion: 1,
      systems: {
        gb: {
          profile: 'gameboy-dmg',
          default: {
            architecture: 'aarch64',
            core: 'gambatte',
          },
          variants: {
            gambatte: {
              architecture: 'aarch64',
              core: 'gambatte',
            },
          },
        },
        dreamcast: {
          profile: 'modern-3d',
          default: {
            architecture: 'aarch64',
            core: 'flycast',
          },
          variants: {
            flycast: {
              architecture: 'aarch64',
              core: 'flycast',
            },
          },
        },
        gamecube: {
          profile: 'modern-3d',
          default: {
            architecture: 'aarch64',
            core: 'dolphin',
          },
          variants: {
            dolphin: {
              architecture: 'aarch64',
              core: 'dolphin',
            },
          },
        },
        wii: {
          profile: 'modern-3d',
          default: {
            architecture: 'aarch64',
            core: 'dolphin',
          },
          variants: {
            dolphin: {
              architecture: 'aarch64',
              core: 'dolphin',
            },
          },
        },
        psp: {
          profile: 'modern-3d',
          default: {
            architecture: 'aarch64',
            core: 'ppsspp',
          },
          variants: {
            ppsspp: {
              architecture: 'aarch64',
              core: 'ppsspp',
            },
          },
        },
        ps2: {
          profile: 'modern-3d',
          default: {
            architecture: 'aarch64',
            core: 'pcsx2',
          },
          variants: {
            pcsx2: {
              architecture: 'aarch64',
              core: 'pcsx2',
            },
          },
        },
        dos: {
          profile: 'computer',
          default: { architecture: 'aarch64', core: 'dosbox_pure' },
          variants: { dosbox_pure: { architecture: 'aarch64', core: 'dosbox_pure' } },
        },
      },
    }),
  );
  fs.writeFileSync(
    path.join(nativeSourceDir, 'CORE_RUNTIME_INDEX.tsv'),
    [
      '# EmuHub native runtime core index v1',
      [
        'aarch64',
        'gambatte',
        coreArchiveName,
        String(coreArchive.length),
        sha256(coreArchive),
        'gambatte_libretro.so',
        '1',
        '0'.repeat(64),
        '2026-07-28',
        'test',
      ].join('\t'),
      [
        'armv7a',
        'gambatte',
        armv7CoreArchiveName,
        String(coreArchive.length),
        sha256(coreArchive),
        'gambatte_libretro.so',
        '1',
        '0'.repeat(64),
        '2026-07-28',
        'test',
      ].join('\t'),
      [
        'aarch64',
        'flycast',
        flycastCoreArchiveName,
        String(flycastCoreArchive.length),
        sha256(flycastCoreArchive),
        'flycast_libretro.so',
        '1',
        '0'.repeat(64),
        '2026-07-28',
        'test',
      ].join('\t'),
      [
        'aarch64',
        'dolphin',
        dolphinCoreArchiveName,
        String(dolphinCoreArchive.length),
        sha256(dolphinCoreArchive),
        'dolphin_libretro.so',
        '1',
        '0'.repeat(64),
        '2026-07-28',
        'test',
      ].join('\t'),
      [
        'aarch64',
        'ppsspp',
        ppssppCoreArchiveName,
        String(ppssppCoreArchive.length),
        sha256(ppssppCoreArchive),
        'ppsspp_libretro.so',
        '1',
        '0'.repeat(64),
        '2026-07-28',
        'test',
      ].join('\t'),
      [
        'aarch64',
        'pcsx2',
        pcsx2CoreArchiveName,
        String(pcsx2CoreArchive.length),
        sha256(pcsx2CoreArchive),
        'pcsx2_libretro.so',
        '1',
        '0'.repeat(64),
        '2026-10-18',
        '247e9ce1',
      ].join('\t'),
      [
        'aarch64',
        'dosbox_pure',
        dosCoreArchiveName,
        String(dosCoreArchive.length),
        sha256(dosCoreArchive),
        'dosbox_pure_libretro.so',
        '1',
        '0'.repeat(64),
        '2026-07-28',
        'test',
      ].join('\t'),
      '',
    ].join('\n'),
  );

  const runtimeGame = {
    systemId: 'gb',
    gameKey: 'Four in One',
    game: {
      source_file: 'Four-in-One.gb',
      preferred_core: 'gambatte',
    },
    defaults: {
      preferred_core: 'gambatte',
      preferred_shader: 'lcd-grid-v2.glslp',
    },
  };
  const dreamcastGame = {
    systemId: 'dreamcast',
    gameKey: "Army Men - Sarge's Heroes (U)",
    game: {
      source_file: "Army Men - Sarge's Heroes (U).rar",
      preferred_core: 'flycast',
    },
    defaults: {
      preferred_core: 'flycast',
    },
  };
  const gamecubeGame = {
    systemId: 'gamecube',
    gameKey: "Luigi's Mansion",
    game: {
      source_file: "Luigi's Mansion.rvz",
      preferred_core: 'dolphin',
      core_options: {
        dolphin_wait_for_shaders: 'enabled',
      },
    },
    defaults: {
      preferred_core: 'dolphin',
      core_options: {
        dolphin_texture_cache_accuracy: '512',
      },
    },
  };
  const wiiGame = {
    systemId: 'wii',
    gameKey: 'External Storage Test',
    game: {
      source_file: 'External Storage Test.rvz',
      preferred_core: 'dolphin',
    },
    defaults: {
      preferred_core: 'dolphin',
    },
  };
  const wiiWbfsGame = {
    systemId: 'wii',
    gameKey: 'Skyward Range Test',
    game: {
      source_file: 'Skyward Range Test.wbfs',
      preferred_core: 'dolphin',
    },
    defaults: {
      preferred_core: 'dolphin',
    },
  };
  const pspGame = {
    systemId: 'psp',
    gameKey: 'Assassins Creed Bloodlines',
    game: {
      source_file: 'Assassins Creed.iso',
      preferred_core: 'ppsspp',
    },
    defaults: {
      preferred_core: 'ppsspp',
      preferred_shader: 'lcd-shader-psp-color.glslp',
    },
  };
  const ps2Game = {
    systemId: 'ps2',
    gameKey: 'Cars',
    game: {
      source_file: 'Cars.iso',
      preferred_core: 'pcsx2',
    },
    defaults: {
      preferred_core: 'pcsx2',
    },
  };
  const dosGame = {
    systemId: 'dos',
    gameKey: 'Audio Choice',
    game: { source_file: 'Audio Choice.dosz', preferred_core: 'dosbox_pure' },
    defaults: { preferred_core: 'dosbox_pure' },
  };
  let accountFeaturesEnabled = true;
  let achievementMode = 'softcore';
  let userShaderPreference = '';
  const service = createWebOsNativeSessionService({
    dataDir,
    romsDir,
    nativeCacheDir,
    nativeSourceDir,
    maxContentBytes: 64,
    resolveGame: (systemId, gameKey) => {
      if (systemId === 'gb' && gameKey === 'Four in One') return runtimeGame;
      if (
        systemId === 'dreamcast'
        && gameKey === "Army Men - Sarge's Heroes (U)"
      ) {
        return dreamcastGame;
      }
      if (systemId === 'gamecube' && gameKey === "Luigi's Mansion") {
        return gamecubeGame;
      }
      if (systemId === 'wii' && gameKey === 'External Storage Test') {
        return wiiGame;
      }
      if (systemId === 'wii' && gameKey === 'Skyward Range Test') {
        return wiiWbfsGame;
      }
      if (systemId === 'psp' && gameKey === 'Assassins Creed Bloodlines') {
        return pspGame;
      }
      if (systemId === 'ps2' && gameKey === 'Cars') return ps2Game;
      if (systemId === 'dos' && gameKey === 'Audio Choice') return dosGame;
      return null;
    },
    resolvePreferences: ({ userId, runtimeGame: resolvedGame, settings }) => {
      assert.equal(userId, 'test-user');
      assert.ok(
        resolvedGame === runtimeGame
        || resolvedGame === dreamcastGame
        || resolvedGame === gamecubeGame
        || resolvedGame === pspGame
        || resolvedGame === ps2Game
        || resolvedGame === dosGame,
      );
      assert.equal(settings.keyboardMode, 'raw');
      const requested = userShaderPreference === 'disabled'
        ? {
            'video.shader': 'crt-aperture.glslp',
            'video.shaderEnabled': false,
          }
        : userShaderPreference === 'easymode'
          ? {
              'video.shader': 'crt-easymode.glslp',
              'video.shaderEnabled': true,
            }
          : {};
      return {
        requested,
        sources: {
          'video.shader': 'system',
          'video.shaderEnabled': 'system',
        },
        effective: {
          'achievements.mode': achievementMode,
          'achievements.syncEnabled': accountFeaturesEnabled,
          'cloudSaves.enabled': accountFeaturesEnabled,
          'gameplay.cheatsEnabled': accountFeaturesEnabled,
          'video.shader': 'crt-aperture.glslp',
          'video.shaderEnabled': true,
        },
      };
    },
    resolveAchievements: ({ userId, preferences }) => {
      assert.equal(userId, 'test-user');
      assert.equal(
        preferences.effective['achievements.syncEnabled'],
        accountFeaturesEnabled,
      );
      return { username: 'AchievementPlayer', token: 'runtime-token-secret', mode: achievementMode };
    },
    resolveCheats: ({ userId, preferences }) => {
      assert.equal(userId, 'test-user');
      assert.equal(
        preferences.effective['gameplay.cheatsEnabled'],
        accountFeaturesEnabled,
      );
      return [
        { id: 'infinite-lives', title: 'Infinite lives', code: '00C0:09', enabled: false },
        { id: 'start-rich', title: 'Start rich', code: '00C1:FF', enabled: true },
        { id: 'duplicate', title: 'Start rich', code: '00C1:FF', enabled: false },
      ];
    },
    resolveCloudSavePolicy: ({ userId }) => {
      assert.equal(userId, 'test-user');
      return { enabled: accountFeaturesEnabled };
    },
    resolveBiosFiles: (resolvedGame) => resolvedGame === ps2Game
      ? [{ sourcePath: path.join(root, 'scph39001.bin'), targetPath: 'scph39001.bin' }]
      : [],
    resolveDOSCoreOptions: () => resolveIOSNativeDOSCoreOptions({
      selectedAudioMode: 'gus',
      gusAvailable: true,
    }),
    maxContentBytes: 64,
  });
  const app = express();
  app.use((req, _res, next) => {
    if (req.get('X-Test-Auth') === 'yes') {
      req.accountAuth = { user: { id: 'test-user' } };
    }
    next();
  });
  service.registerRoutes(app);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function createSession(
    core = '',
    systemId = 'gb',
    gameKey = 'Four in One',
    returnTo = 'favorites',
    settings = { keyboardMode: 'raw' },
  ) {
    return fetch(`${baseUrl}/api/webos-native/session`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-EmuHub-Client': 'lg-webos-native',
        'X-Test-Auth': 'yes',
      },
      body: JSON.stringify({
        systemId,
        gameKey,
        core,
        returnTo,
        settings,
      }),
    });
  }

  try {
    const ps2Created = await createSession('', 'ps2', 'Cars');
    assert.equal(ps2Created.status, 201);
    const ps2Session = await ps2Created.json();
    assert.equal(ps2Session.contentStorage, 'range');
    const ps2Metadata = service.readSession(ps2Session.sessionId);
    assert.equal(ps2Metadata.core, 'pcsx2');
    assert.equal(ps2Metadata.content.delivery, 'range');
    assert.ok(ps2Metadata.systemBundle);
    const ps2Options = await (
      await fetch(
        `${baseUrl}/api/webos-native/session/${ps2Session.sessionId}/core-options.cfg`,
      )
    ).text();
    assert.match(ps2Options, /^pcsx2_bios = "scph39001\.bin"$/m);
    assert.match(ps2Options, /^pcsx2_fastmem = "enabled"$/m);
    assert.match(ps2Options, /^pcsx2_mtvu = "enabled"$/m);
    assert.match(ps2Options, /^pcsx2_upscale_multiplier = "1x \(Native\)"$/m);
    const ps2Content = await fetch(
      `${baseUrl}/api/webos-native/session/${ps2Session.sessionId}/content`,
      { headers: { Range: 'bytes=7-14' } },
    );
    assert.equal(ps2Content.status, 206);
    assert.deepEqual(
      Buffer.from(await ps2Content.arrayBuffer()),
      ps2Iso.subarray(7, 15),
    );
    const ps2SystemBundle = await fetch(
      `${baseUrl}/api/webos-native/session/${ps2Session.sessionId}/system.tar.gz`,
    );
    assert.equal(ps2SystemBundle.status, 200);
    const ps2SystemBundlePath = path.join(root, 'ps2-system.tar.gz');
    fs.writeFileSync(
      ps2SystemBundlePath,
      Buffer.from(await ps2SystemBundle.arrayBuffer()),
    );
    const ps2SystemListing = spawnSync(
      'tar',
      ['-tzf', ps2SystemBundlePath],
      { encoding: 'utf8' },
    );
    assert.equal(ps2SystemListing.status, 0, ps2SystemListing.stderr);
    assert.match(
      ps2SystemListing.stdout,
      /^system\/pcsx2\/bios\/scph39001\.bin$/m,
    );
    assert.equal((await fetch(
      `${baseUrl}/api/webos-native/session/${ps2Session.sessionId}/complete`,
      { method: 'POST' },
    )).status, 204);

    const dosCreated = await createSession('', 'dos', 'Audio Choice');
    assert.equal(dosCreated.status, 201);
    const dosSession = await dosCreated.json();
    const dosOptions = await fetch(
      `${baseUrl}/api/webos-native/session/${dosSession.sessionId}/core-options.cfg`,
    );
    assert.equal(dosOptions.status, 200);
    const dosOptionsText = await dosOptions.text();
    assert.match(dosOptionsText, /dosbox_pure_gus = "true"/);
    assert.match(dosOptionsText, /dosbox_pure_midi = "disabled"/);
    assert.equal((await fetch(
      `${baseUrl}/api/webos-native/session/${dosSession.sessionId}/complete`,
      { method: 'POST' },
    )).status, 204);

    const unauthenticated = await fetch(`${baseUrl}/api/webos-native/session`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-EmuHub-Client': 'lg-webos-native',
      },
      body: JSON.stringify({
        systemId: 'gb',
        gameKey: 'Four in One',
        returnTo: 'favorites',
        settings: { keyboardMode: 'raw' },
      }),
    });
    assert.equal(unauthenticated.status, 201);
    const guestCreated = await unauthenticated.json();
    assert.equal(guestCreated.accountFeaturesEnabled, false);
    assert.match(guestCreated.sessionId, /^[A-Za-z0-9_-]{43}$/);
    const guestSession = service.readSession(guestCreated.sessionId);
    assert.equal(guestSession.authenticated, false);
    assert.equal(guestSession.userId, null);
    assert.equal(guestSession.cloudSavesEnabled, false);
    assert.equal(guestSession.savePath, '');
    assert.equal(guestSession.returnTarget, 'wheel');
    const guestManifest = (
      await (
        await fetch(
          `${baseUrl}/api/webos-native/session/${guestCreated.sessionId}/manifest.tsv`,
        )
      ).text()
    ).trim().split('\t');
    assert.equal(guestManifest[12], '0');
    assert.equal(guestManifest[13], '-');
    const guestFrontendConfig = await (
      await fetch(
        `${baseUrl}/api/webos-native/session/${guestCreated.sessionId}/frontend.cfg`,
      )
    ).text();
    assert.match(guestFrontendConfig, /^input_auto_game_focus = "2"$/m);
    assert.match(guestFrontendConfig, /^cheevos_enable = "false"$/m);
    assert.match(guestFrontendConfig, /^video_shader_enable = "true"$/m);
    assert.match(
      guestFrontendConfig,
      /\/shaders\/emuhub\/handheld\/lcd-grid-v2\.glslp/,
    );
    assert.doesNotMatch(guestFrontendConfig, /runtime-token-secret/);

    const powerVrResponse = await createSession(
      '',
      'gb',
      'Four in One',
      'wheel',
      { keyboardMode: 'raw', webOsModelName: '43UT8000AUA.BUSYLJM' },
    );
    assert.equal(powerVrResponse.status, 201);
    const powerVrCreated = await powerVrResponse.json();
    const powerVrSession = service.readSession(powerVrCreated.sessionId);
    assert.equal(powerVrSession.architecture, 'armv7a');
    assert.equal(powerVrSession.compatibilityProfile, 'powervr-armv7');
    assert.equal(powerVrSession.coreResource.filename, armv7CoreArchiveName);
    assert.equal(
      (await fetch(
        `${baseUrl}/api/webos-native/session/${guestCreated.sessionId}/cheats.manifest.tsv`,
      )).status,
      404,
    );
    const guestCompleted = await fetch(
      `${baseUrl}/api/webos-native/session/${guestCreated.sessionId}/complete`,
      { method: 'POST' },
    );
    assert.equal(guestCompleted.status, 204);

    const externalDisabled = await fetch(`${baseUrl}/api/webos-native/session`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-EmuHub-Client': 'lg-webos-native',
      },
      body: JSON.stringify({
        systemId: 'wii',
        gameKey: 'External Storage Test',
        settings: { externalStorage: false },
      }),
    });
    assert.equal(externalDisabled.status, 201);
    const rangeCreated = await externalDisabled.json();
    assert.equal(rangeCreated.contentStorage, 'range');
    assert.equal(rangeCreated.contentBytes, wiiRvz.length);
    const rangeSession = service.readSession(rangeCreated.sessionId);
    assert.equal(rangeSession.contentStorage, 'range');
    assert.equal(rangeSession.content.delivery, 'range');
    const wiiFrontend = await (
      await fetch(
        `${baseUrl}/api/webos-native/session/${rangeCreated.sessionId}/frontend.cfg`,
      )
    ).text();
    const wiiCoreOptions = await (
      await fetch(
        `${baseUrl}/api/webos-native/session/${rangeCreated.sessionId}/core-options.cfg`,
      )
    ).text();
    assert.match(wiiCoreOptions, /^dolphin_save_load_settings = "enabled"$/m);
    assert.match(wiiCoreOptions, /^dolphin_widescreen = "enabled"$/m);
    const rangeManifest = (
      await (
        await fetch(
          `${baseUrl}/api/webos-native/session/${rangeCreated.sessionId}/manifest.tsv`,
        )
      ).text()
    ).trim().split('\t');
    assert.equal(rangeManifest.length, 17);
    assert.equal(rangeManifest[0], '2');
    assert.equal(rangeManifest[8], 'range');
    const rangedContent = await fetch(
      `${baseUrl}/api/webos-native/session/${rangeCreated.sessionId}/content`,
      { headers: { Range: 'bytes=5-12' } },
    );
    assert.equal(rangedContent.status, 206);
    assert.equal(rangedContent.headers.get('accept-ranges'), 'bytes');
    assert.equal(rangedContent.headers.get('content-range'), `bytes 5-12/${wiiRvz.length}`);
    assert.equal(rangedContent.headers.get('x-content-sha256'), sha256(wiiRvz));
    assert.deepEqual(
      Buffer.from(await rangedContent.arrayBuffer()),
      wiiRvz.subarray(5, 13),
    );
    assert.equal((await fetch(
      `${baseUrl}/api/webos-native/session/${rangeCreated.sessionId}/complete`,
      { method: 'POST' },
    )).status, 204);

    const wbfsCreatedResponse = await fetch(
      `${baseUrl}/api/webos-native/session`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-EmuHub-Client': 'lg-webos-native',
        },
        body: JSON.stringify({
          systemId: 'wii',
          gameKey: 'Skyward Range Test',
          settings: { externalStorage: false },
        }),
      },
    );
    assert.equal(wbfsCreatedResponse.status, 201);
    const wbfsCreated = await wbfsCreatedResponse.json();
    assert.equal(wbfsCreated.contentStorage, 'range');
    assert.equal(wbfsCreated.contentBytes, wiiConvertedRvz.length);
    const wbfsRange = await fetch(
      `${baseUrl}/api/webos-native/session/${wbfsCreated.sessionId}/content`,
      { headers: { Range: 'bytes=9-16' } },
    );
    assert.equal(wbfsRange.status, 206);
    assert.deepEqual(
      Buffer.from(await wbfsRange.arrayBuffer()),
      wiiConvertedRvz.subarray(9, 17),
    );
    assert.equal((await fetch(
      `${baseUrl}/api/webos-native/session/${wbfsCreated.sessionId}/complete`,
      { method: 'POST' },
    )).status, 204);

    const pspCreated = await createSession(
      '',
      'psp',
      'Assassins Creed Bloodlines',
      'wheel',
    );
    assert.equal(pspCreated.status, 201);
    const pspSession = await pspCreated.json();
    assert.equal(pspSession.contentStorage, 'range');
    assert.equal(pspSession.contentBytes, pspIso.length);
    const pspManifest = (
      await (
        await fetch(
          `${baseUrl}/api/webos-native/session/${pspSession.sessionId}/manifest.tsv`,
        )
      ).text()
    ).trim().split('\t');
    assert.equal(pspManifest[0], '2');
    assert.equal(pspManifest[1], 'psp');
    assert.equal(pspManifest[3], 'ppsspp');
    assert.equal(pspManifest[8], 'range');
    const pspCoreOptions = await (
      await fetch(
        `${baseUrl}/api/webos-native/session/${pspSession.sessionId}/core-options.cfg`,
      )
    ).text();
    for (const expected of [
      'ppsspp_auto_frameskip = "disabled"',
      'ppsspp_cheats = "disabled"',
      'ppsspp_cpu_core = "jit"',
      'ppsspp_fast_memory = "enabled"',
      'ppsspp_frameskip = "0"',
      'ppsspp_internal_resolution = "480x272"',
      'ppsspp_texture_anisotropic_filtering = "off"',
      'ppsspp_texture_deposterize = "disabled"',
      'ppsspp_texture_filtering = "auto"',
      'ppsspp_texture_scaling_level = "0"',
    ]) {
      assert.match(pspCoreOptions, new RegExp(`^${expected}$`, 'm'));
    }
    const pspFrontendConfig = await (
      await fetch(
        `${baseUrl}/api/webos-native/session/${pspSession.sessionId}/frontend.cfg`,
      )
    ).text();
    assert.match(pspFrontendConfig, /^video_shader_enable = "false"$/m);
    assert.doesNotMatch(pspFrontendConfig, /^video_shader = /m);
    for (const expected of [
      'input_player1_b = "z"',
      'input_player1_y = "a"',
      'input_player1_a = "x"',
      'input_player1_x = "s"',
      'input_player1_l = "q"',
      'input_player1_r = "w"',
      'input_player1_l2 = "e"',
      'input_player1_r2 = "r"',
      'input_player1_l_x_plus = "right"',
      'input_player1_l_y_minus = "up"',
      'input_player1_r_x_plus = "l"',
      'input_player1_r_y_minus = "i"',
    ]) {
      assert.match(pspFrontendConfig, new RegExp(`^${expected}$`, 'm'));
    }
    const pspRange = await fetch(
      `${baseUrl}/api/webos-native/session/${pspSession.sessionId}/content`,
      { headers: { Range: 'bytes=7-14' } },
    );
    assert.equal(pspRange.status, 206);
    assert.deepEqual(
      Buffer.from(await pspRange.arrayBuffer()),
      pspIso.subarray(7, 15),
    );
    assert.equal((await fetch(
      `${baseUrl}/api/webos-native/session/${pspSession.sessionId}/complete`,
      { method: 'POST' },
    )).status, 204);

    const pspBalancedCreated = await createSession(
      '',
      'psp',
      'Assassins Creed Bloodlines',
      'wheel',
      { keyboardMode: 'raw', pspQuality: 'balanced' },
    );
    assert.equal(pspBalancedCreated.status, 201);
    const pspBalancedSession = await pspBalancedCreated.json();
    const pspBalancedCoreOptions = await (
      await fetch(
        `${baseUrl}/api/webos-native/session/${pspBalancedSession.sessionId}/core-options.cfg`,
      )
    ).text();
    assert.match(
      pspBalancedCoreOptions,
      /^ppsspp_internal_resolution = "960x544"$/m,
    );
    const pspBalancedFrontendConfig = await (
      await fetch(
        `${baseUrl}/api/webos-native/session/${pspBalancedSession.sessionId}/frontend.cfg`,
      )
    ).text();
    assert.match(pspBalancedFrontendConfig, /^video_shader_enable = "true"$/m);
    assert.match(pspBalancedFrontendConfig, /^video_shader = ".+\.glslp"$/m);
    assert.equal((await fetch(
      `${baseUrl}/api/webos-native/session/${pspBalancedSession.sessionId}/complete`,
      { method: 'POST' },
    )).status, 204);

    const externalEnabled = await fetch(`${baseUrl}/api/webos-native/session`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-EmuHub-Client': 'lg-webos-native',
      },
      body: JSON.stringify({
        systemId: 'wii',
        gameKey: 'External Storage Test',
        settings: { externalStorage: true },
      }),
    });
    assert.equal(externalEnabled.status, 201);
    const externalCreated = await externalEnabled.json();
    assert.equal(externalCreated.contentStorage, 'external');
    assert.equal(externalCreated.contentBytes, wiiRvz.length);
    const externalSession = service.readSession(externalCreated.sessionId);
    assert.equal(externalSession.contentStorage, 'external');
    assert.equal(externalSession.content.size, wiiRvz.length);
    assert.equal(externalSession.content.delivery, undefined);
    assert.equal((await fetch(
      `${baseUrl}/api/webos-native/session/${externalCreated.sessionId}/complete`,
      { method: 'POST' },
    )).status, 204);

    const unavailableVariant = await createSession('not-a-core');
    assert.equal(unavailableVariant.status, 409);
    assert.equal(
      (await unavailableVariant.json()).code,
      'WEBOS_NATIVE_CORE_VARIANT_UNAVAILABLE',
    );

    const created = await createSession();
    assert.equal(created.status, 201);
    const authenticatedCreated = await created.json();
    assert.equal(authenticatedCreated.accountFeaturesEnabled, true);
    const { sessionId } = authenticatedCreated;
    assert.match(sessionId, /^[A-Za-z0-9_-]{43}$/);

    const manifestResponse = await fetch(
      `${baseUrl}/api/webos-native/session/${sessionId}/manifest.tsv`,
    );
    assert.equal(manifestResponse.status, 200);
    const manifest = (await manifestResponse.text()).trim().split('\t');
    assert.equal(manifest.length, 16);
    assert.deepEqual(manifest.slice(0, 6), [
      '1',
      'gb',
      'aarch64',
      'gambatte',
      'gameboy-dmg',
      'Four-in-One.gb',
    ]);
    assert.equal(manifest[6], String(rom.length));
    assert.equal(manifest[7], sha256(rom));

    const returnTargetResponse = await fetch(
      `${baseUrl}/api/webos-native/session/${sessionId}/return-target.txt`,
    );
    assert.equal(returnTargetResponse.status, 200);
    assert.equal(await returnTargetResponse.text(), 'favorites\n');

    const cheatManifestResponse = await fetch(
      `${baseUrl}/api/webos-native/session/${sessionId}/cheats.manifest.tsv`,
    );
    assert.equal(cheatManifestResponse.status, 200);
    const cheatManifest = (await cheatManifestResponse.text()).trim().split('\t');
    assert.equal(cheatManifest.length, 2);
    assert.ok(Number(cheatManifest[0]) > 0);
    assert.match(cheatManifest[1], /^[a-f0-9]{64}$/);
    const cheatConfigResponse = await fetch(
      `${baseUrl}/api/webos-native/session/${sessionId}/cheats.cht`,
    );
    assert.equal(cheatConfigResponse.status, 200);
    const cheatConfig = await cheatConfigResponse.text();
    assert.match(cheatConfig, /^cheats = 2$/m);
    assert.match(cheatConfig, /^cheat0_desc = "Infinite lives"$/m);
    assert.match(cheatConfig, /^cheat0_enable = "false"$/m);
    assert.match(cheatConfig, /^cheat1_enable = "true"$/m);
    assert.equal(sha256(Buffer.from(cheatConfig)), cheatManifest[1]);

    const frontendResponse = await fetch(
      `${baseUrl}/api/webos-native/session/${sessionId}/frontend.cfg`,
    );
    assert.equal(frontendResponse.status, 200);
    const frontendConfig = await frontendResponse.text();
    assert.match(frontendConfig, /^input_auto_game_focus = "2"$/m);
    assert.match(frontendConfig, /^input_max_users = "8"$/m);
    assert.match(frontendConfig, /^input_player1_joypad_index = "0"$/m);
    assert.match(frontendConfig, /^input_player2_joypad_index = "1"$/m);
    assert.match(frontendConfig, /^input_player8_joypad_index = "7"$/m);
    assert.match(frontendConfig, /^video_scale_integer = "false"$/m);
    assert.doesNotMatch(frontendConfig, /^video_scale_integer = "true"$/m);
    assert.match(frontendConfig, /^video_vsync = "false"$/m);
    assert.match(frontendConfig, /^video_shader_enable = "true"$/m);
    assert.match(frontendConfig, /^cheevos_enable = "true"$/m);
    assert.match(frontendConfig, /^cheevos_username = "AchievementPlayer"$/m);
    assert.match(frontendConfig, /^cheevos_token = "runtime-token-secret"$/m);
    assert.match(frontendConfig, /^cheevos_hardcore_mode_enable = "false"$/m);
    assert.match(
      frontendConfig,
      /\/shaders\/emuhub\/crt\/crt-aperture\.glslp/,
    );

    userShaderPreference = 'disabled';
    const shaderDisabled = await createSession();
    assert.equal(shaderDisabled.status, 201);
    const shaderDisabledSession = await shaderDisabled.json();
    const shaderDisabledConfig = await fetch(
      `${baseUrl}/api/webos-native/session/${shaderDisabledSession.sessionId}/frontend.cfg`,
    );
    assert.equal(shaderDisabledConfig.status, 200);
    const shaderDisabledText = await shaderDisabledConfig.text();
    assert.match(shaderDisabledText, /^video_shader_enable = "false"$/m);
    assert.doesNotMatch(shaderDisabledText, /^video_shader = /m);

    userShaderPreference = 'easymode';
    const shaderChanged = await createSession();
    assert.equal(shaderChanged.status, 201);
    const shaderChangedSession = await shaderChanged.json();
    const shaderChangedConfig = await fetch(
      `${baseUrl}/api/webos-native/session/${shaderChangedSession.sessionId}/frontend.cfg`,
    );
    assert.equal(shaderChangedConfig.status, 200);
    const shaderChangedText = await shaderChangedConfig.text();
    assert.match(shaderChangedText, /^video_shader_enable = "true"$/m);
    assert.match(shaderChangedText, /\/shaders\/emuhub\/crt\/crt-easymode\.glslp/);
    userShaderPreference = '';

    achievementMode = 'hardcore';
    const hardcore = await createSession();
    assert.equal(hardcore.status, 201);
    const hardcoreSession = await hardcore.json();
    const hardcoreFrontend = await fetch(
      `${baseUrl}/api/webos-native/session/${hardcoreSession.sessionId}/frontend.cfg`,
    );
    assert.equal(hardcoreFrontend.status, 200);
    const hardcoreText = await hardcoreFrontend.text();
    assert.match(hardcoreText, /^cheevos_hardcore_mode_enable = "true"$/m);
    assert.match(hardcoreText, /^rewind_enable = "false"$/m);
    assert.match(hardcoreText, /^input_load_state = "nul"$/m);
    assert.match(hardcoreText, /^input_cheat_toggle = "nul"$/m);
    assert.equal(
      (await fetch(`${baseUrl}/api/webos-native/session/${hardcoreSession.sessionId}/cheats.manifest.tsv`)).status,
      404,
    );
    achievementMode = 'softcore';

    const contentResponse = await fetch(
      `${baseUrl}/api/webos-native/session/${sessionId}/content`,
    );
    assert.equal(contentResponse.status, 200);
    assert.deepEqual(Buffer.from(await contentResponse.arrayBuffer()), rom);

    const coreResponse = await fetch(
      `${baseUrl}/api/webos-native/session/${sessionId}/core/aarch64/${coreArchiveName}`,
    );
    assert.equal(coreResponse.status, 200);
    assert.deepEqual(Buffer.from(await coreResponse.arrayBuffer()), coreArchive);

    const saveStaging = path.join(root, 'save-staging');
    fs.mkdirSync(path.join(saveStaging, 'saves'), { recursive: true });
    fs.mkdirSync(path.join(saveStaging, 'states'), { recursive: true });
    fs.writeFileSync(path.join(saveStaging, 'saves', 'Four-in-One.srm'), 'save-data');
    const saveArchive = path.join(root, 'save-upload.tar.gz');
    const tarResult = spawnSync('tar', [
      '-czf',
      saveArchive,
      '-C',
      saveStaging,
      'saves',
      'states',
    ]);
    assert.equal(tarResult.status, 0, tarResult.stderr?.toString('utf8'));
    const saveUpload = await fetch(
      `${baseUrl}/api/webos-native/session/${sessionId}/saves`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/gzip' },
        body: fs.readFileSync(saveArchive),
      },
    );
    assert.equal(saveUpload.status, 204);

    const completed = await fetch(
      `${baseUrl}/api/webos-native/session/${sessionId}/complete`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'exitCode=0',
      },
    );
    assert.equal(completed.status, 204);
    assert.equal(
      (await fetch(`${baseUrl}/api/webos-native/session/${sessionId}/manifest.tsv`)).status,
      404,
    );

    const restored = await createSession();
    assert.equal(restored.status, 201);
    const restoredSessionId = (await restored.json()).sessionId;
    const restoredManifest = (
      await (
        await fetch(`${baseUrl}/api/webos-native/session/${restoredSessionId}/manifest.tsv`)
      ).text()
    ).trim().split('\t');
    assert.ok(Number(restoredManifest[12]) > 0);
    assert.match(restoredManifest[13], /^[a-f0-9]{64}$/);

    const storedSavePath = service.readSession(restoredSessionId).savePath;
    const storedSaveHash = sha256(fs.readFileSync(storedSavePath));
    accountFeaturesEnabled = false;
    const disabledFeatures = await createSession('', 'gb', 'Four in One', 'wheel');
    assert.equal(disabledFeatures.status, 201);
    const disabledSessionId = (await disabledFeatures.json()).sessionId;
    const disabledManifest = (
      await (
        await fetch(`${baseUrl}/api/webos-native/session/${disabledSessionId}/manifest.tsv`)
      ).text()
    ).trim().split('\t');
    assert.equal(disabledManifest[12], '0');
    assert.equal(disabledManifest[13], '-');
    const disabledFrontendConfig = await (
      await fetch(`${baseUrl}/api/webos-native/session/${disabledSessionId}/frontend.cfg`)
    ).text();
    assert.match(disabledFrontendConfig, /^cheevos_enable = "false"$/m);
    assert.doesNotMatch(disabledFrontendConfig, /runtime-token-secret/);
    assert.equal(
      (await fetch(`${baseUrl}/api/webos-native/session/${disabledSessionId}/cheats.manifest.tsv`)).status,
      404,
    );
    const discardedUpload = await fetch(
      `${baseUrl}/api/webos-native/session/${disabledSessionId}/saves`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/gzip' },
        body: fs.readFileSync(saveArchive),
      },
    );
    assert.equal(discardedUpload.status, 204);
    assert.equal(sha256(fs.readFileSync(storedSavePath)), storedSaveHash);
    accountFeaturesEnabled = true;

    const gamecubeCreated = await createSession(
      '',
      'gamecube',
      "Luigi's Mansion",
    );
    assert.equal(gamecubeCreated.status, 201);
    const gamecubeSessionId = (await gamecubeCreated.json()).sessionId;
    const gamecubeManifest = (
      await (
        await fetch(
          `${baseUrl}/api/webos-native/session/${gamecubeSessionId}/manifest.tsv`,
        )
      ).text()
    ).trim().split('\t');
    assert.deepEqual(gamecubeManifest.slice(0, 6), [
      '1',
      'gamecube',
      'aarch64',
      'dolphin',
      'modern-3d',
      'Luigi-s-Mansion.rvz',
    ]);
    const gamecubeCoreOptions = await (
      await fetch(
        `${baseUrl}/api/webos-native/session/${gamecubeSessionId}/core-options.cfg`,
      )
    ).text();
    assert.match(gamecubeCoreOptions, /^dolphin_aspect_ratio = "0"$/m);
    assert.match(gamecubeCoreOptions, /^dolphin_cpu_core = "4"$/m);
    assert.match(gamecubeCoreOptions, /^dolphin_efb_scale = "1"$/m);
    assert.match(gamecubeCoreOptions, /^dolphin_defer_efb_copies = "disabled"$/m);
    assert.match(gamecubeCoreOptions, /^dolphin_early_xfb_output = "disabled"$/m);
    assert.match(gamecubeCoreOptions, /^dolphin_efb_scaled_copy = "disabled"$/m);
    assert.match(gamecubeCoreOptions, /^dolphin_fastmem = "enabled"$/m);
    assert.match(gamecubeCoreOptions, /^dolphin_immediate_xfb = "disabled"$/m);
    assert.match(gamecubeCoreOptions, /^dolphin_main_cpu_thread = "enabled"$/m);
    assert.match(gamecubeCoreOptions, /^dolphin_skip_dupe_frames = "disabled"$/m);
    assert.match(gamecubeCoreOptions, /^dolphin_texture_cache_accuracy = "512"$/m);
    assert.match(gamecubeCoreOptions, /^dolphin_wait_for_shaders = "enabled"$/m);
    assert.match(gamecubeCoreOptions, /^dolphin_vi_skip = "disabled"$/m);
    assert.match(gamecubeCoreOptions, /^dolphin_widescreen = "disabled"$/m);
    assert.match(gamecubeCoreOptions, /^dolphin_widescreen_hack = "disabled"$/m);
    const gamecubeCompleted = await fetch(
      `${baseUrl}/api/webos-native/session/${gamecubeSessionId}/complete`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'exitCode=0',
      },
    );
    assert.equal(gamecubeCompleted.status, 204);

    const gamecubeBalancedCreated = await createSession(
      '',
      'gamecube',
      "Luigi's Mansion",
      'wheel',
      {
        keyboardMode: 'raw',
        dolphinQuality: 'balanced',
        dolphinWidescreen: true,
      },
    );
    assert.equal(gamecubeBalancedCreated.status, 201);
    const gamecubeBalancedSessionId = (await gamecubeBalancedCreated.json()).sessionId;
    const gamecubeBalancedCoreOptions = await (
      await fetch(
        `${baseUrl}/api/webos-native/session/${gamecubeBalancedSessionId}/core-options.cfg`,
      )
    ).text();
    assert.match(gamecubeBalancedCoreOptions, /^dolphin_efb_scale = "2"$/m);
    assert.match(gamecubeBalancedCoreOptions, /^dolphin_widescreen = "enabled"$/m);
    assert.equal((await fetch(
      `${baseUrl}/api/webos-native/session/${gamecubeBalancedSessionId}/complete`,
      { method: 'POST' },
    )).status, 204);

    for (const removeLegacyArchive of [false, true]) {
      if (removeLegacyArchive) {
        fs.rmSync(
          path.join(dreamcastDirectory, "Army Men - Sarge's Heroes (U).rar"),
        );
      }
      const dreamcastSettings = removeLegacyArchive
        ? {
            keyboardMode: 'raw',
            dreamcastQuality: 'invalid',
            dreamcastWidescreen: 'true',
          }
        : {
            keyboardMode: 'raw',
            dreamcastQuality: 'balanced',
            dreamcastWidescreen: true,
          };
      const dreamcastCreated = await createSession(
        '',
        'dreamcast',
        "Army Men - Sarge's Heroes (U)",
        'favorites',
        dreamcastSettings,
      );
      assert.equal(dreamcastCreated.status, 201);
      const dreamcastSessionId = (await dreamcastCreated.json()).sessionId;
      const dreamcastManifest = (
        await (
          await fetch(
            `${baseUrl}/api/webos-native/session/${dreamcastSessionId}/manifest.tsv`,
          )
        ).text()
      ).trim().split('\t');
      assert.deepEqual(dreamcastManifest.slice(0, 6), [
        '2',
        'dreamcast',
        'aarch64',
        'flycast',
        'modern-3d',
        "Army-Men---Sarge-s-Heroes-U.chd",
      ]);
      assert.equal(dreamcastManifest[6], String(dreamcastChd.length));
      assert.equal(dreamcastManifest[7], sha256(dreamcastChd));
      assert.equal(dreamcastManifest[8], 'range');
      const dreamcastFrontend = await (
        await fetch(
          `${baseUrl}/api/webos-native/session/${dreamcastSessionId}/frontend.cfg`,
        )
      ).text();
      assert.doesNotMatch(dreamcastFrontend, /^video_vsync = "false"$/m);
      assert.match(dreamcastFrontend, /^audio_latency = "96"$/m);
      const dreamcastCoreOptions = await (
        await fetch(
          `${baseUrl}/api/webos-native/session/${dreamcastSessionId}/core-options.cfg`,
        )
      ).text();
      assert.match(dreamcastCoreOptions, /^reicast_threaded_rendering = "enabled"$/m);
      assert.match(dreamcastCoreOptions, /^reicast_synchronous_rendering = "disabled"$/m);
      assert.match(dreamcastCoreOptions, /^reicast_delay_frame_swapping = "enabled"$/m);
      assert.match(dreamcastCoreOptions, /^reicast_frame_skipping = "disabled"$/m);
      assert.match(
        dreamcastCoreOptions,
        new RegExp(`^reicast_internal_resolution = "${
          removeLegacyArchive ? '1440x1080' : '1280x960'
        }"$`, 'm'),
      );
      assert.match(
        dreamcastCoreOptions,
        new RegExp(`^reicast_widescreen_cheats = "${
          removeLegacyArchive ? 'disabled' : 'enabled'
        }"$`, 'm'),
      );
      assert.match(dreamcastCoreOptions, /^reicast_widescreen_hack = "disabled"$/m);
      const dreamcastContent = await fetch(
        `${baseUrl}/api/webos-native/session/${dreamcastSessionId}/content`,
        { headers: { Range: 'bytes=9-20' } },
      );
      assert.equal(dreamcastContent.status, 206);
      assert.deepEqual(
        Buffer.from(await dreamcastContent.arrayBuffer()),
        dreamcastChd.subarray(9, 21),
      );
      const dreamcastCompleted = await fetch(
        `${baseUrl}/api/webos-native/session/${dreamcastSessionId}/complete`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'exitCode=0',
        },
      );
      assert.equal(dreamcastCompleted.status, 204);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }

  console.log('webOS native session contract tests passed');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

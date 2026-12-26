'use strict';

const assert = require('assert/strict');
const childProcess = require('child_process');
const crypto = require('crypto');
const express = require('express');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const {
  IOSNativeSessionError,
  createIOSNativeSessionService,
  sanitizeCoreOptions,
} = require('./ios-native-session');
const {
  IOS_PLAY_BETA_SYSTEM_ID,
  isIOSPlayBetaRequest,
} = require('./ios-play-canary');

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function md5(buffer) {
  return crypto.createHash('md5').update(buffer).digest('hex');
}

async function main() {
  assert.deepEqual(
    sanitizeCoreOptions({ systemId: 'amstradcpc', defaults: {}, game: {} }),
    {
      cap32_autorun: 'enabled',
      cap32_gfx_colors: '16bit',
      cap32_model: '6128',
      cap32_retrojoy0: 'joystick',
    },
  );
  assert.deepEqual(
    sanitizeCoreOptions({ systemId: 'nes', defaults: {}, game: {} }),
    {},
  );
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ios-native-test-'));
  const dataDir = path.join(root, 'data');
  const romsDir = path.join(root, 'roms');
  const coreMapPath = path.join(root, 'ios-native-core-map.json');
  const biosDirectory = path.join(root, 'bios');
  const romDirectory = path.join(romsDir, 'gb');
  const fdsDirectory = path.join(romsDir, 'fds');
  const arcadeDirectory = path.join(romsDir, 'arcade');
  const gameCubeDirectory = path.join(romsDir, 'gamecube');
  const dolphinSystemDirectory = path.join(root, 'dolphin-system');
  const ps2Directory = path.join(romsDir, 'ps2');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(biosDirectory, { recursive: true });
  fs.mkdirSync(romDirectory, { recursive: true });
  fs.mkdirSync(fdsDirectory, { recursive: true });
  fs.mkdirSync(arcadeDirectory, { recursive: true });
  fs.mkdirSync(gameCubeDirectory, { recursive: true });
  fs.mkdirSync(dolphinSystemDirectory, { recursive: true });
  fs.mkdirSync(ps2Directory, { recursive: true });

  const rom = Buffer.from('verified-native-game-content');
  const bios = Buffer.from('verified-native-bios');
  const fdsBios = Buffer.from('verified-fds-bios');
  const fdsDisk = Buffer.concat([
    Buffer.from([0x46, 0x44, 0x53, 0x1a, 0x02]),
    Buffer.alloc(11),
    Buffer.alloc(131000),
  ]);
  const gameCubeDisc = Buffer.from('verified-sideload-disc-content');
  const arcadeMameROM = Buffer.from('verified-mame2003-plus-romset');
  const arcadeFBNeoROM = Buffer.from('verified-fbneo-romset');
  const arcadeCps2ROM = Buffer.from('verified-fbalpha2012-cps2-romset');
  const ps2Disc = Buffer.from('verified-read-only-ps2-range-content');
  const preparedGameCubeBundle = Buffer.from('verified-prepared-content-bundle');
  const preparedGameCubePath = path.join(root, 'Pilot.emuhub-content.tar.gz');
  const dolphinApprovedInis = Buffer.from('{"approved":true}\n');
  const dolphinWiitdb = Buffer.from('GAME01 = Pilot\n');
  fs.writeFileSync(path.join(romDirectory, 'Four-in-One.gb'), rom);
  fs.writeFileSync(path.join(biosDirectory, 'gb_bios.bin'), bios);
  fs.writeFileSync(path.join(biosDirectory, 'disksys.rom'), fdsBios);
  fs.writeFileSync(path.join(fdsDirectory, 'Dandy.fds'), fdsDisk);
  fs.writeFileSync(path.join(arcadeDirectory, '1941.zip'), arcadeMameROM);
  fs.writeFileSync(path.join(arcadeDirectory, 'dkrdemo.zip'), arcadeFBNeoROM);
  fs.writeFileSync(path.join(arcadeDirectory, '19xx.zip'), arcadeCps2ROM);
  fs.writeFileSync(path.join(gameCubeDirectory, 'Pilot.iso'), gameCubeDisc);
  fs.writeFileSync(path.join(ps2Directory, 'Beta Game.iso'), ps2Disc);
  fs.writeFileSync(preparedGameCubePath, preparedGameCubeBundle);
  fs.writeFileSync(path.join(dolphinSystemDirectory, 'ApprovedInis.json'), dolphinApprovedInis);
  fs.writeFileSync(path.join(dolphinSystemDirectory, 'wiitdb-en.txt'), dolphinWiitdb);
  fs.writeFileSync(coreMapPath, JSON.stringify({
    schemaVersion: 1,
    minimumIOS: '15.0',
    systems: {
      gb: {
        name: 'Game Boy',
        coreId: 'gambatte',
        distribution: 'app-store-bundle',
        limitation: '',
        qualification: 'unverified',
      },
      fds: {
        name: 'Famicom Disk System',
        coreId: 'nestopia',
        distribution: 'app-store-bundle',
        limitation: 'Mesen crashes during FDS content startup on iOS.',
        qualification: 'unverified',
      },
      arcade: {
        name: 'Arcade (MAME)',
        coreId: 'mame2003_plus',
        allowedCoreIds: ['mame2003_plus', 'fbneo', 'fbalpha2012_cps2'],
        launchCorePolicy: 'preferred-core',
        distribution: 'app-store-bundle',
        limitation: '',
        qualification: 'unverified',
      },
      gamecube: {
        name: 'Nintendo GameCube',
        coreId: 'dolphin',
        distribution: 'sideload-experimental',
        limitation: 'JIT is required for playable speed.',
        qualification: 'unverified',
      },
      ps2: {
        name: 'PlayStation 2',
        coreId: 'play',
        distribution: 'sideload-experimental',
        limitation: 'JIT and OpenGL ES 3 are required.',
        qualification: 'unverified',
      },
    },
  }));

  const runtimeGame = {
    systemId: 'gb',
    gameKey: 'Four in One',
    title: '4 in 1 Funpak',
    game: {
      source_file: 'Four-in-One.gb',
      preferred_core: 'gambatte',
      core_options: {
        gambatte_gb_colorization: 'internal',
      },
      client_core_options: {
        ios_native: {
          gambatte_gb_colorization: 'auto',
        },
      },
    },
    defaults: {
      preferred_core: 'gambatte',
      client_core_options: {
        ios_native: {
          gambatte_gb_colorization: 'gbc',
          'ignored object': { unsafe: true },
        },
      },
    },
  };
  const gameCubeRuntimeGame = {
    systemId: 'gamecube',
    gameKey: 'Pilot',
    title: 'Pilot',
    game: {
      source_file: 'Pilot.iso',
      preferred_core: 'dolphin',
      core_options: {},
    },
    defaults: {
      preferred_core: 'dolphin',
    },
  };
  const arcadeMameRuntimeGame = {
    systemId: 'arcade',
    gameKey: '1941',
    title: '1941: Counter Attack',
    game: {
      source_file: '1941.zip',
      core_options: {},
    },
    defaults: {
      preferred_core: 'mame2003_plus',
    },
  };
  const arcadeFBNeoRuntimeGame = {
    systemId: 'arcade',
    gameKey: 'dkrdemo',
    title: 'Donggul Donggul Haerong',
    game: {
      source_file: 'dkrdemo.zip',
      preferred_core: 'fbneo',
      core_options: {},
    },
    defaults: {
      preferred_core: 'mame2003_plus',
    },
  };
  const arcadeCps2RuntimeGame = {
    systemId: 'arcade',
    gameKey: '19xx',
    title: '19XX: The War Against Destiny',
    game: {
      source_file: '19xx.zip',
      preferred_core: 'fbalpha2012_cps2',
      core_options: {},
    },
    defaults: {
      preferred_core: 'mame2003_plus',
    },
  };
  const fdsRuntimeGame = {
    systemId: 'fds',
    gameKey: 'Dandy',
    title: 'Dandy: Zeuon no Fukkatsu',
    game: {
      source_file: 'Dandy.fds',
      preferred_core: 'mesen',
      core_options: {},
    },
    defaults: {
      preferred_core: 'mesen',
    },
  };
  const ps2RuntimeGame = {
    systemId: IOS_PLAY_BETA_SYSTEM_ID,
    gameKey: 'Beta Game',
    title: 'Beta Game',
    game: {
      source_file: 'Beta Game.iso',
      preferred_core: 'play',
      core_options: {},
    },
    defaults: {
      preferred_core: 'play',
    },
  };
  let cloudPS2Save = null;
  let cloudPS2Revision = 0;
  let cloudTicketSequence = 0;
  const cloudTickets = new Map();
  const cloudSaveStore = {
    describeTarget(systemId, coreId) {
      if (systemId === IOS_PLAY_BETA_SYSTEM_ID && coreId === 'play') {
        return { systemId, coreId, kind: 'memory-card', extension: '.ps2', maxBytes: 32 };
      }
      const error = new Error('Unsupported target');
      error.code = 'SAVE_SYNC_UNSUPPORTED_TARGET';
      throw error;
    },
    issueTicket(target) {
      const token = `cloud-ticket-${++cloudTicketSequence}`;
      cloudTickets.set(token, target);
      return { token };
    },
    readCurrentForTicket(token, userId) {
      const target = cloudTickets.get(token);
      assert.equal(target?.userId, userId);
      if (!cloudPS2Save) return null;
      return {
        version: { revision: cloudPS2Revision },
        buffer: Buffer.from(cloudPS2Save),
      };
    },
    syncForTicket(token, userId, body, { baseRevision }) {
      const target = cloudTickets.get(token);
      assert.equal(target?.userId, userId);
      if (cloudPS2Save && baseRevision !== cloudPS2Revision) {
        return {
          conflict: true,
          version: { revision: cloudPS2Revision + 1 },
          current: { revision: cloudPS2Revision },
        };
      }
      cloudPS2Save = Buffer.from(body);
      cloudPS2Revision += 1;
      return {
        conflict: false,
        version: { revision: cloudPS2Revision },
        current: { revision: cloudPS2Revision },
      };
    },
    revokeTicket(token) {
      return cloudTickets.delete(token);
    },
  };
  const service = createIOSNativeSessionService({
    dataDir,
    romsDir,
    coreMapPath,
    maxContentBytes: 200000,
    maxSaveRAMBytes: 32,
    maxStateBytes: 64,
    systemBundleMinimumFiles: 2,
    resolveGame: (systemId, gameKey) => {
      if (systemId === 'gb' && gameKey === 'GBA VC') {
        throw Object.assign(new Error('This is a GBA Virtual Console package. Use the original GBA ROM in Game Boy Advance instead.'), {
          code: 'THREEDS_GBA_VC_UNSUPPORTED',
          status: 409,
        });
      }
      if (systemId === 'gb' && gameKey === 'Four in One') return runtimeGame;
      if (systemId === 'fds' && gameKey === 'Dandy') return fdsRuntimeGame;
      if (systemId === 'arcade' && gameKey === '1941') return arcadeMameRuntimeGame;
      if (systemId === 'arcade' && gameKey === 'dkrdemo') return arcadeFBNeoRuntimeGame;
      if (systemId === 'arcade' && gameKey === '19xx') return arcadeCps2RuntimeGame;
      if (systemId === 'gamecube' && gameKey === 'Pilot') return gameCubeRuntimeGame;
      if (systemId === IOS_PLAY_BETA_SYSTEM_ID && gameKey === 'Beta Game') return ps2RuntimeGame;
      return null;
    },
    validateRequest: ({ req, systemId, capabilities }) => {
      assert.equal(req.get('X-EmuHub-Client'), 'ios-native');
      assert.ok(['gb', 'fds', 'arcade', 'gamecube', IOS_PLAY_BETA_SYSTEM_ID].includes(systemId));
      assert.ok(['app-store', 'sideload'].includes(capabilities.distribution));
      if (systemId === IOS_PLAY_BETA_SYSTEM_ID && !isIOSPlayBetaRequest(req)) {
        throw new IOSNativeSessionError(
          'Native content was not found',
          'IOS_NATIVE_CONTENT_NOT_FOUND',
          404,
        );
      }
    },
    inspectContent: ({ runtimeGame: resolvedGame }) => (
      resolvedGame.systemId === IOS_PLAY_BETA_SYSTEM_ID
        ? {
          expectedMD5: md5(ps2Disc),
          integrityErrorCode: 'IOS_NATIVE_PS2_DISC_INTEGRITY_FAILED',
          integrityErrorMessage: 'The test PS2 disc checksum is invalid.',
          coreOptions: {
            emuhub_ps2_disc_serial: 'PBPX-95503',
            emuhub_ps2_redump_verified: true,
            emuhub_ps2_automatic_game_fixes: true,
            emuhub_ps2_minimum_blending_accuracy: 1,
          },
        }
        : null
    ),
    resolvePreferences: ({ userId, runtimeGame: resolvedGame, settings }) => {
      assert.ok(['player-one', 'player-two'].includes(userId));
      assert.ok([
        runtimeGame,
        fdsRuntimeGame,
        arcadeMameRuntimeGame,
        arcadeFBNeoRuntimeGame,
        arcadeCps2RuntimeGame,
        gameCubeRuntimeGame,
        ps2RuntimeGame,
      ].includes(resolvedGame));
      assert.equal(settings.shaderEnabled, true);
      const shaderEnabled = settings.testConfigShaderDisabled !== true;
      return {
        effective: {
          'video.shader': 'gb-dot-matrix-DMG.glslp',
          'video.shaderEnabled': shaderEnabled,
          'ignored.object': { unsafe: true },
        },
      };
    },
    resolveCoreOptions: (resolvedGame, mapping, source) => ({
      ...sanitizeCoreOptions(resolvedGame),
      ios_resolved_core: `${mapping.coreId}:${path.extname(source.sourceFile)}`,
      'ignored object': { unsafe: true },
    }),
    resolveSystemFiles: (resolvedGame) => {
      if (resolvedGame.systemId === 'gb') return [
        {
          sourcePath: path.join(biosDirectory, 'gb_bios.bin'),
          targetPath: 'gambatte/gb_bios.bin',
        },
        {
          sourcePath: path.join(biosDirectory, 'gb_bios.bin'),
          targetPath: '../unsafe.bin',
        },
      ];
      if (resolvedGame.systemId === 'fds') return [
        {
          sourcePath: path.join(biosDirectory, 'disksys.rom'),
          targetPath: 'disksys.rom',
        },
      ];
      if (resolvedGame.systemId === 'gamecube') return [
        {
          sourcePath: path.join(dolphinSystemDirectory, 'ApprovedInis.json'),
          targetPath: 'dolphin-emu/Sys/ApprovedInis.json',
        },
        {
          sourcePath: path.join(dolphinSystemDirectory, 'wiitdb-en.txt'),
          targetPath: 'dolphin-emu/Sys/wiitdb-en.txt',
        },
      ];
      return [];
    },
    resolveCloudSavePolicy: ({ runtimeGame: resolvedGame }) => ({
      enabled: resolvedGame.systemId === IOS_PLAY_BETA_SYSTEM_ID,
    }),
    saveSyncStore: cloudSaveStore,
    prepareContentResource: async (resolvedGame, mapping, source) => {
      if (resolvedGame.systemId !== 'gamecube') return null;
      assert.equal(mapping.coreId, 'dolphin');
      assert.equal(source.sourcePath, path.join(gameCubeDirectory, 'Pilot.iso'));
      return {
        path: preparedGameCubePath,
        filename: 'Pilot.emuhub-content.tar.gz',
        size: preparedGameCubeBundle.length,
        sha256: sha256(preparedGameCubeBundle),
      };
    },
  });

  const app = express();
  app.use((req, _res, next) => {
    const userId = req.get('X-Test-User');
    if (userId) req.accountAuth = { user: { id: userId } };
    next();
  });
  service.registerRoutes(app);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseURL = `http://127.0.0.1:${server.address().port}`;

  function authHeaders(userId = 'player-one') {
    return {
      'X-Test-User': userId,
      'X-EmuHub-Client': 'ios-native',
    };
  }

  async function createSession(overrides = {}, userId = 'player-one', requestHeaders = {}) {
    return fetch(`${baseURL}/api/ios-native/session`, {
      method: 'POST',
      headers: {
        ...authHeaders(userId),
        ...requestHeaders,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        systemId: 'gb',
        gameKey: 'Four in One',
        requestedCore: 'gambatte',
        capabilities: {
          osVersion: '15.0',
          distribution: 'app-store',
          installedCoreIds: ['gambatte'],
        },
        settings: { shaderEnabled: true },
        ...overrides,
      }),
    });
  }

  try {
    const unsupportedVirtualConsole = await createSession({ gameKey: 'GBA VC' });
    assert.equal(unsupportedVirtualConsole.status, 409);
    assert.deepEqual(await unsupportedVirtualConsole.json(), {
      code: 'THREEDS_GBA_VC_UNSUPPORTED',
      error: 'This is a GBA Virtual Console package. Use the original GBA ROM in Game Boy Advance instead.',
    });

    const unauthenticated = await createSession({}, '');
    assert.equal(unauthenticated.status, 401);
    assert.equal((await unauthenticated.json()).code, 'ACCOUNT_AUTH_REQUIRED');

    const wrongHeader = await fetch(`${baseURL}/api/ios-native/session`, {
      method: 'POST',
      headers: {
        'X-Test-User': 'player-one',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ systemId: 'gb', gameKey: 'Four in One' }),
    });
    assert.equal(wrongHeader.status, 403);

    const oldOS = await createSession({
      capabilities: {
        osVersion: '14.8',
        distribution: 'app-store',
        installedCoreIds: ['gambatte'],
      },
    });
    assert.equal(oldOS.status, 409);
    assert.equal((await oldOS.json()).code, 'IOS_NATIVE_OS_UNSUPPORTED');

    const missingCore = await createSession({
      capabilities: {
        osVersion: '15.0',
        distribution: 'app-store',
        installedCoreIds: [],
      },
    });
    assert.equal(missingCore.status, 409);
    assert.equal((await missingCore.json()).code, 'IOS_NATIVE_CORE_NOT_BUNDLED');

    const fdsSession = await createSession({
      systemId: 'fds',
      gameKey: 'Dandy',
      requestedCore: 'nestopia',
      capabilities: {
        osVersion: '15.0',
        distribution: 'app-store',
        installedCoreIds: ['nestopia'],
      },
    });
    assert.equal(fdsSession.status, 201);
    const fdsDescriptor = await fdsSession.json();
    assert.equal(fdsDescriptor.coreId, 'nestopia');
    assert.equal(fdsDescriptor.content.sha256, sha256(fdsDisk));
    assert.equal(fdsDescriptor.content.launchRelativePath, 'Dandy.fds');
    assert.equal(fdsDescriptor.systemFiles.length, 1);
    assert.equal(fdsDescriptor.systemBundle, null);
    assert.equal(fdsDescriptor.systemFiles[0].targetPath, 'disksys.rom');
    assert.equal(fdsDescriptor.systemFiles[0].resource.sha256, sha256(fdsBios));
    const fdsBiosResponse = await fetch(
      `${baseURL}${fdsDescriptor.systemFiles[0].resource.url}`,
      { headers: authHeaders() },
    );
    assert.equal(fdsBiosResponse.status, 200);
    assert.deepEqual(Buffer.from(await fdsBiosResponse.arrayBuffer()), fdsBios);

    const wrongCore = await createSession({ requestedCore: 'mgba' });
    assert.equal(wrongCore.status, 409);
    assert.equal((await wrongCore.json()).code, 'IOS_NATIVE_CORE_NOT_ALLOWED');

    const arcadeMameSession = await createSession({
      systemId: 'arcade',
      gameKey: '1941',
      requestedCore: 'mame2003_plus',
      capabilities: {
        osVersion: '15.0',
        distribution: 'app-store',
        installedCoreIds: ['mame2003_plus', 'fbneo', 'fbalpha2012_cps2'],
      },
    });
    assert.equal(arcadeMameSession.status, 201);
    const arcadeMameDescriptor = await arcadeMameSession.json();
    assert.equal(arcadeMameDescriptor.coreId, 'mame2003_plus');
    assert.equal(arcadeMameDescriptor.content.sha256, sha256(arcadeMameROM));

    const arcadeWrongCore = await createSession({
      systemId: 'arcade',
      gameKey: '1941',
      requestedCore: 'fbneo',
      capabilities: {
        osVersion: '15.0',
        distribution: 'app-store',
        installedCoreIds: ['mame2003_plus', 'fbneo'],
      },
    });
    assert.equal(arcadeWrongCore.status, 409);
    assert.equal((await arcadeWrongCore.json()).code, 'IOS_NATIVE_CORE_NOT_ALLOWED');

    const arcadeFBNeoSession = await createSession({
      systemId: 'arcade',
      gameKey: 'dkrdemo',
      requestedCore: 'fbneo',
      capabilities: {
        osVersion: '15.0',
        distribution: 'app-store',
        installedCoreIds: ['mame2003_plus', 'fbneo'],
      },
    });
    assert.equal(arcadeFBNeoSession.status, 201);
    const arcadeFBNeoDescriptor = await arcadeFBNeoSession.json();
    assert.equal(arcadeFBNeoDescriptor.coreId, 'fbneo');
    assert.equal(arcadeFBNeoDescriptor.content.sha256, sha256(arcadeFBNeoROM));

    const arcadeCps2Session = await createSession({
      systemId: 'arcade',
      gameKey: '19xx',
      requestedCore: '',
      capabilities: {
        osVersion: '15.0',
        distribution: 'app-store',
        installedCoreIds: ['mame2003_plus', 'fbneo', 'fbalpha2012_cps2'],
      },
    });
    assert.equal(arcadeCps2Session.status, 201);
    const arcadeCps2Descriptor = await arcadeCps2Session.json();
    assert.equal(arcadeCps2Descriptor.coreId, 'fbalpha2012_cps2');
    assert.equal(arcadeCps2Descriptor.content.sha256, sha256(arcadeCps2ROM));

    const appStoreSideloadCore = await createSession({
      systemId: 'gamecube',
      gameKey: 'Pilot',
      requestedCore: 'dolphin',
      capabilities: {
        osVersion: '15.0',
        distribution: 'app-store',
        installedCoreIds: ['dolphin'],
      },
    });
    assert.equal(appStoreSideloadCore.status, 409);
    assert.equal((await appStoreSideloadCore.json()).code, 'IOS_NATIVE_SIDELOAD_REQUIRED');

    const sideloadCore = await createSession({
      systemId: 'gamecube',
      gameKey: 'Pilot',
      requestedCore: 'dolphin',
      capabilities: {
        osVersion: '15.0',
        distribution: 'sideload',
        installedCoreIds: ['dolphin'],
      },
    });
    assert.equal(sideloadCore.status, 201);
    const sideloadDescriptor = await sideloadCore.json();
    assert.equal(sideloadDescriptor.coreId, 'dolphin');
    assert.equal(sideloadDescriptor.coreDistribution, 'sideload-experimental');
    assert.equal(sideloadDescriptor.content.sha256, sha256(preparedGameCubeBundle));
    assert.equal(sideloadDescriptor.content.format, 'emuhub-content-tar-gzip-v1');
    assert.equal(sideloadDescriptor.content.launchRelativePath, null);
    assert.equal(sideloadDescriptor.systemFiles.length, 0);
    assert.equal(sideloadDescriptor.systemBundle.format, 'emuhub-system-tar-gzip-v1');
    assert.match(sideloadDescriptor.systemBundle.sha256, /^[a-f0-9]{64}$/);
    const preparedResponse = await fetch(`${baseURL}${sideloadDescriptor.content.url}`, {
      headers: authHeaders(),
    });
    assert.equal(preparedResponse.status, 200);
    assert.deepEqual(
      Buffer.from(await preparedResponse.arrayBuffer()),
      preparedGameCubeBundle,
    );
    const unauthenticatedSystemBundle = await fetch(
      `${baseURL}${sideloadDescriptor.systemBundle.url}`,
    );
    assert.equal(unauthenticatedSystemBundle.status, 401);
    const systemBundleResponse = await fetch(
      `${baseURL}${sideloadDescriptor.systemBundle.url}`,
      { headers: authHeaders() },
    );
    assert.equal(systemBundleResponse.status, 200);
    const systemBundle = Buffer.from(await systemBundleResponse.arrayBuffer());
    assert.equal(systemBundle.length, sideloadDescriptor.systemBundle.size);
    assert.equal(sha256(systemBundle), sideloadDescriptor.systemBundle.sha256);
    const extractedSystemRoot = path.join(root, 'extracted-system');
    fs.mkdirSync(extractedSystemRoot, { recursive: true });
    const downloadedSystemBundle = path.join(root, 'downloaded-system.tar.gz');
    fs.writeFileSync(downloadedSystemBundle, systemBundle);
    childProcess.execFileSync(
      'tar',
      ['-xzf', downloadedSystemBundle, '-C', extractedSystemRoot],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
    assert.deepEqual(
      fs.readFileSync(path.join(
        extractedSystemRoot,
        'system',
        'dolphin-emu',
        'Sys',
        'ApprovedInis.json',
      )),
      dolphinApprovedInis,
    );
    assert.deepEqual(
      fs.readFileSync(path.join(
        extractedSystemRoot,
        'system',
        'dolphin-emu',
        'Sys',
        'wiitdb-en.txt',
      )),
      dolphinWiitdb,
    );

    const appStorePS2 = await createSession({
      systemId: IOS_PLAY_BETA_SYSTEM_ID,
      gameKey: 'Beta Game',
      requestedCore: 'play',
      capabilities: {
        osVersion: '15.0',
        distribution: 'app-store',
        installedCoreIds: ['play'],
      },
    }, 'player-one', {
      'X-EmuHub-iOS-Distribution': 'app-store',
    });
    assert.equal(appStorePS2.status, 404);
    assert.equal((await appStorePS2.json()).code, 'IOS_NATIVE_CONTENT_NOT_FOUND');

    cloudPS2Save = Buffer.from('existing-cloud-ps2-card');
    cloudPS2Revision = 7;
    const sideloadPS2 = await createSession({
      systemId: IOS_PLAY_BETA_SYSTEM_ID,
      gameKey: 'Beta Game',
      requestedCore: 'play',
      capabilities: {
        osVersion: '15.0',
        distribution: 'sideload',
        installedCoreIds: ['play'],
      },
    }, 'player-one', {
      'X-EmuHub-iOS-Distribution': 'sideload',
    });
    assert.equal(sideloadPS2.status, 201);
    const ps2Descriptor = await sideloadPS2.json();
    assert.equal(ps2Descriptor.coreId, 'play');
    assert.equal(ps2Descriptor.coreDistribution, 'sideload-experimental');
    assert.equal(ps2Descriptor.content.sha256, sha256(ps2Disc));
    assert.equal(ps2Descriptor.content.launchRelativePath, 'Beta-Game.iso');
    assert.equal(ps2Descriptor.saveRAMSource, 'cloud');
    assert.equal(ps2Descriptor.saveRAMRevision, 7);
    assert.equal(ps2Descriptor.saveRAM.sha256, sha256(cloudPS2Save));

    const restoredPS2Card = await fetch(`${baseURL}${ps2Descriptor.saveRAM.url}`, {
      headers: authHeaders(),
    });
    assert.equal(restoredPS2Card.status, 200);
    assert.deepEqual(Buffer.from(await restoredPS2Card.arrayBuffer()), cloudPS2Save);

    const updatedPS2Card = Buffer.from('updated-cloud-ps2-card');
    const ps2SaveUpload = await fetch(`${baseURL}${ps2Descriptor.saveRAMUploadUrl}`, {
      method: 'PUT',
      headers: authHeaders(),
      body: updatedPS2Card,
    });
    assert.equal(ps2SaveUpload.status, 204);
    assert.deepEqual(cloudPS2Save, updatedPS2Card);
    assert.equal(cloudPS2Revision, 8);

    const ps2FrontendResponse = await fetch(`${baseURL}${ps2Descriptor.frontendConfig.url}`, {
      headers: authHeaders(),
    });
    assert.equal(ps2FrontendResponse.status, 200);
    const ps2Frontend = await ps2FrontendResponse.json();
    assert.equal(ps2Frontend.coreOptions.emuhub_ps2_disc_serial, 'PBPX-95503');
    assert.equal(ps2Frontend.coreOptions.emuhub_ps2_redump_verified, true);
    assert.equal(ps2Frontend.coreOptions.emuhub_ps2_automatic_game_fixes, true);
    assert.equal(ps2Frontend.coreOptions.emuhub_ps2_minimum_blending_accuracy, 1);

    const ps2RangeResponse = await fetch(`${baseURL}${ps2Descriptor.content.url}`, {
      headers: {
        ...authHeaders(),
        Range: 'bytes=4-15',
      },
    });
    assert.equal(ps2RangeResponse.status, 206);
    assert.equal(ps2RangeResponse.headers.get('content-range'), `bytes 4-15/${ps2Disc.length}`);
    assert.deepEqual(
      Buffer.from(await ps2RangeResponse.arrayBuffer()),
      ps2Disc.subarray(4, 16),
    );

    fs.writeFileSync(path.join(ps2Directory, 'Beta Game.iso'), Buffer.alloc(ps2Disc.length, 0x7f));
    const corruptedTime = new Date(Date.now() + 2_000);
    fs.utimesSync(path.join(ps2Directory, 'Beta Game.iso'), corruptedTime, corruptedTime);
    const corruptedPS2 = await createSession({
      systemId: IOS_PLAY_BETA_SYSTEM_ID,
      gameKey: 'Beta Game',
      requestedCore: 'play',
      capabilities: {
        osVersion: '15.0',
        distribution: 'sideload',
        installedCoreIds: ['play'],
      },
    }, 'player-one', {
      'X-EmuHub-iOS-Distribution': 'sideload',
    });
    assert.equal(corruptedPS2.status, 409);
    assert.equal((await corruptedPS2.json()).code, 'IOS_NATIVE_PS2_DISC_INTEGRITY_FAILED');
    fs.writeFileSync(path.join(ps2Directory, 'Beta Game.iso'), ps2Disc);

    const created = await createSession();
    assert.equal(created.status, 201);
    const descriptor = await created.json();
    assert.match(descriptor.sessionId, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(descriptor.systemId, 'gb');
    assert.equal(descriptor.coreId, 'gambatte');
    assert.equal(descriptor.content.size, rom.length);
    assert.equal(descriptor.content.sha256, sha256(rom));
    assert.equal(descriptor.content.format, 'single-file');
    assert.equal(descriptor.content.launchRelativePath, 'Four-in-One.gb');
    assert.equal(descriptor.systemFiles.length, 1);
    assert.equal(descriptor.systemBundle, null);
    assert.equal(descriptor.systemFiles[0].targetPath, 'gambatte/gb_bios.bin');
    assert.equal(descriptor.systemFiles[0].resource.sha256, sha256(bios));
    assert.equal(descriptor.saveRAM, null);
    assert.equal(descriptor.stateSlots.length, 11);

    const unauthenticatedContent = await fetch(`${baseURL}${descriptor.content.url}`);
    assert.equal(unauthenticatedContent.status, 401);

    const wrongOwnerContent = await fetch(`${baseURL}${descriptor.content.url}`, {
      headers: authHeaders('player-two'),
    });
    assert.equal(wrongOwnerContent.status, 404);

    const contentResponse = await fetch(`${baseURL}${descriptor.content.url}`, {
      headers: authHeaders(),
    });
    assert.equal(contentResponse.status, 200);
    assert.equal(contentResponse.headers.get('x-content-sha256'), sha256(rom));
    assert.deepEqual(Buffer.from(await contentResponse.arrayBuffer()), rom);

    const rangeResponse = await fetch(`${baseURL}${descriptor.content.url}`, {
      headers: {
        ...authHeaders(),
        Range: 'bytes=2-9',
      },
    });
    assert.equal(rangeResponse.status, 206);
    assert.equal(rangeResponse.headers.get('accept-ranges'), 'bytes');
    assert.equal(rangeResponse.headers.get('content-range'), `bytes 2-9/${rom.length}`);
    assert.deepEqual(Buffer.from(await rangeResponse.arrayBuffer()), rom.subarray(2, 10));

    const biosResponse = await fetch(`${baseURL}${descriptor.systemFiles[0].resource.url}`, {
      headers: authHeaders(),
    });
    assert.equal(biosResponse.status, 200);
    assert.equal(biosResponse.headers.get('x-content-sha256'), sha256(bios));
    assert.deepEqual(Buffer.from(await biosResponse.arrayBuffer()), bios);

    const missingSystemFile = await fetch(
      `${baseURL}/api/ios-native/session/${descriptor.sessionId}/system-files/9999`,
      { headers: authHeaders() },
    );
    assert.equal(missingSystemFile.status, 404);

    const configResponse = await fetch(`${baseURL}${descriptor.frontendConfig.url}`, {
      headers: authHeaders(),
    });
    assert.equal(configResponse.status, 200);
    const config = JSON.parse(await configResponse.text());
    assert.equal(config.coreOptions.gambatte_gb_colorization, 'auto');
    assert.equal(config.coreOptions.ios_resolved_core, 'gambatte:.gb');
    assert.equal(config.coreOptions['ignored object'], undefined);
    assert.equal(config.preferences['video.shader'], 'gb-dot-matrix-DMG.glslp');
    assert.equal(config.preferences['video.shaderEnabled'], true);
    assert.equal(config.preferences['ignored.object'], undefined);

    const shaderDisabledResponse = await createSession({
      settings: {
        shaderEnabled: true,
        testConfigShaderDisabled: true,
      },
    });
    assert.equal(shaderDisabledResponse.status, 201);
    const shaderDisabledDescriptor = await shaderDisabledResponse.json();
    const shaderDisabledConfigResponse = await fetch(
      `${baseURL}${shaderDisabledDescriptor.frontendConfig.url}`,
      { headers: authHeaders() },
    );
    assert.equal(shaderDisabledConfigResponse.status, 200);
    const shaderDisabledConfig = JSON.parse(await shaderDisabledConfigResponse.text());
    assert.equal(shaderDisabledConfig.preferences['video.shaderEnabled'], false);

    const saveRAM = Buffer.from('persistent-save');
    const saveUpload = await fetch(`${baseURL}${descriptor.saveRAMUploadUrl}`, {
      method: 'PUT',
      headers: authHeaders(),
      body: saveRAM,
    });
    assert.equal(saveUpload.status, 204);

    const state = Buffer.from('serialized-core-state');
    const stateUpload = await fetch(`${baseURL}${descriptor.stateSlots[3].uploadUrl}`, {
      method: 'PUT',
      headers: authHeaders(),
      body: state,
    });
    assert.equal(stateUpload.status, 204);

    const tooLargeSave = await fetch(`${baseURL}${descriptor.saveRAMUploadUrl}`, {
      method: 'PUT',
      headers: authHeaders(),
      body: Buffer.alloc(33),
    });
    assert.equal(tooLargeSave.status, 413);

    const restoredResponse = await createSession();
    assert.equal(restoredResponse.status, 201);
    const restored = await restoredResponse.json();
    assert.equal(restored.saveRAM.size, saveRAM.length);
    assert.equal(restored.saveRAM.sha256, sha256(saveRAM));
    assert.equal(restored.stateSlots[3].resource.size, state.length);
    assert.equal(restored.stateSlots[3].resource.sha256, sha256(state));

    const restoredSave = await fetch(`${baseURL}${restored.saveRAM.url}`, {
      headers: authHeaders(),
    });
    assert.deepEqual(Buffer.from(await restoredSave.arrayBuffer()), saveRAM);

    const completed = await fetch(`${baseURL}${descriptor.completeUrl}`, {
      method: 'POST',
      headers: authHeaders(),
    });
    assert.equal(completed.status, 204);
    const completedLookup = await fetch(
      `${baseURL}/api/ios-native/session/${descriptor.sessionId}`,
      { headers: authHeaders() },
    );
    assert.equal(completedLookup.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }

  console.log('iOS native session contract tests passed');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

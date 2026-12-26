const childProcess = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const util = require('util');

const execFile = util.promisify(childProcess.execFile);
const CAPABILITY_VERSION = 1;
const MAX_ARCHIVE_BYTES = 256 * 1024 * 1024;
const MAX_WASM_BYTES = 192 * 1024 * 1024;
const PROBE_TIMEOUT_MS = 90_000;
const REQUIRED_WASM_MARKER = Buffer.from('cheevos_enable');
let activeCapabilityRefresh = null;
let lastCapabilityRefresh = null;

function lane(value) {
  return Object.freeze({
    eventTransport: 'broker-poll',
    threadMode: 'preserve',
    ...value,
    contentExtensions: Object.freeze(value.contentExtensions),
    standardCoreIds: Object.freeze(value.standardCoreIds),
    artifactFlavors: Object.freeze(value.artifactFlavors),
  });
}

const STOCK_RA_LANES = Object.freeze({
  arduboy: lane({
    systemId: 'arduboy',
    coreId: 'ardens',
    consoleId: 71,
    contentExtensions: ['hex', 'arduboy'],
    standardCoreIds: ['arduboy', 'ardens'],
    artifactFlavors: ['wasm'],
    maxContentBytes: 64 * 1024 * 1024,
  }),
  arcade: lane({
    systemId: 'arcade',
    coreId: 'fbneo',
    consoleId: 27,
    contentExtensions: ['zip'],
    standardCoreIds: [
      'arcade',
      'mame2003_plus',
      'mame2003',
      'mame2000',
      'fbneo',
      'fbalpha2012',
      'fbalpha2012_neogeo',
      'fbalpha2012_cps1',
      'fbalpha2012_cps2',
    ],
    artifactFlavors: ['wasm', 'thread-wasm'],
    maxContentBytes: 512 * 1024 * 1024,
    contentTransform: 'arcade-filename',
  }),
  neogeoaes: lane({
    systemId: 'neogeoaes',
    coreId: 'fbneo',
    consoleId: 27,
    contentExtensions: ['zip'],
    standardCoreIds: ['fbneo'],
    artifactFlavors: ['wasm', 'thread-wasm'],
    maxContentBytes: 512 * 1024 * 1024,
    contentTransform: 'arcade-filename',
  }),
  nds: lane({
    systemId: 'nds',
    coreId: 'melonds',
    consoleId: 18,
    contentExtensions: ['nds'],
    standardCoreIds: ['nds', 'melonds'],
    artifactFlavors: ['wasm', 'thread-wasm'],
    maxContentBytes: 512 * 1024 * 1024,
  }),
  segaSaturn: lane({
    systemId: 'segaSaturn',
    coreId: 'yabause',
    consoleId: 39,
    contentExtensions: ['cue', 'iso', 'ccd', 'mds', 'chd', 'm3u'],
    standardCoreIds: ['segaSaturn', 'yabause', 'mednafen_saturn'],
    artifactFlavors: ['wasm', 'thread-wasm'],
    maxContentBytes: 1536 * 1024 * 1024,
    archiveMemberStrategy: 'disc-set',
  }),
  psp: lane({
    systemId: 'psp',
    coreId: 'ppsspp',
    consoleId: 41,
    contentExtensions: ['iso', 'cso', 'pbp'],
    standardCoreIds: ['psp', 'ppsspp'],
    artifactFlavors: ['thread-wasm'],
    maxContentBytes: 2 * 1024 * 1024 * 1024,
    contentTransform: 'psp-cso',
    threadMode: 'required',
  }),
  dreamcast: lane({
    systemId: 'dreamcast',
    coreId: 'flycast',
    consoleId: 40,
    contentExtensions: ['gdi', 'cue', 'ccd', 'toc', 'm3u', 'chd'],
    standardCoreIds: ['dreamcast', 'flycast'],
    artifactFlavors: ['wasm', 'thread-wasm'],
    maxContentBytes: 2 * 1024 * 1024 * 1024,
    archiveMemberStrategy: 'disc-set',
    contentTransform: 'dreamcast-chd',
  }),
});

function artifactFilename(laneDefinition, flavor) {
  return `${laneDefinition.coreId}-${flavor}.data`;
}

function capabilityFilename(laneDefinition, flavor) {
  return `${laneDefinition.coreId}-${flavor}-ra-capability.json`;
}

function statFingerprint(stat) {
  return {
    dev: String(stat.dev),
    ino: String(stat.ino),
    size: stat.size,
    mtimeMs: stat.mtimeMs,
    ctimeMs: stat.ctimeMs,
  };
}

function fingerprintMatches(left, right) {
  return left?.dev === right.dev
    && left?.ino === right.ino
    && left?.size === right.size
    && left?.mtimeMs === right.mtimeMs
    && left?.ctimeMs === right.ctimeMs;
}

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function regularArtifact(filePath) {
  const lstat = fs.lstatSync(filePath);
  const realPath = fs.realpathSync(filePath);
  const stat = fs.statSync(realPath);
  if (!lstat.isFile() || lstat.isSymbolicLink() || !stat.isFile()
      || stat.size < 1024 || stat.size > MAX_ARCHIVE_BYTES) {
    throw new Error('Stock core artifact is not a bounded regular file');
  }
  return { filePath: realPath, stat };
}

async function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath, { highWaterMark: 256 * 1024 });
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

async function extractArchiveMember(sevenZipPath, archivePath, member, maxBuffer) {
  const { stdout } = await execFile(sevenZipPath, ['e', '-so', archivePath, member], {
    encoding: null,
    maxBuffer,
    timeout: PROBE_TIMEOUT_MS,
    windowsHide: true,
  });
  return Buffer.from(stdout);
}

async function probeStockRetroAchievementsCore({
  coresDir,
  systemId,
  reportsDir = path.join(coresDir || '', 'reports'),
  sevenZipPath = process.env.SEVEN_ZIP_BIN || '7z',
} = {}) {
  const laneDefinition = STOCK_RA_LANES[String(systemId || '')];
  if (!laneDefinition || !coresDir) throw new TypeError('A stock RetroAchievements lane and coresDir are required');
  fs.mkdirSync(reportsDir, { recursive: true });
  const results = [];

  for (const flavor of laneDefinition.artifactFlavors) {
    const requestedPath = path.resolve(path.join(coresDir, artifactFilename(laneDefinition, flavor)));
    const { filePath, stat } = regularArtifact(requestedPath);
    const expectedJs = `${laneDefinition.coreId}_libretro.js`;
    const expectedWasm = `${laneDefinition.coreId}_libretro.wasm`;
    const coreBuffer = await extractArchiveMember(sevenZipPath, filePath, 'core.json', 512 * 1024);
    const jsBuffer = await extractArchiveMember(sevenZipPath, filePath, expectedJs, 8 * 1024 * 1024);
    const wasmBuffer = await extractArchiveMember(sevenZipPath, filePath, expectedWasm, MAX_WASM_BYTES);
    if (!jsBuffer.length || jsBuffer.indexOf(Buffer.from('var EJS_Runtime')) < 0) {
      throw new Error(`${laneDefinition.coreId}/${flavor} does not expose the EmulatorJS runtime`);
    }
    if (wasmBuffer.length < 8 || wasmBuffer.length > MAX_WASM_BYTES
        || !wasmBuffer.subarray(0, 4).equals(Buffer.from([0x00, 0x61, 0x73, 0x6d]))
        || wasmBuffer.indexOf(REQUIRED_WASM_MARKER) < 0) {
      throw new Error(`${laneDefinition.coreId}/${flavor} does not expose the RetroAchievements runtime`);
    }
    let core;
    try {
      core = JSON.parse(coreBuffer.toString('utf8'));
    } catch {
      throw new Error(`${laneDefinition.coreId}/${flavor} core metadata is invalid`);
    }
    if (core?.name !== laneDefinition.coreId || !Array.isArray(core?.extensions)) {
      throw new Error(`${laneDefinition.coreId}/${flavor} core metadata does not match`);
    }

    const capability = {
      version: CAPABILITY_VERSION,
      coreId: laneDefinition.coreId,
      systemIds: laneDefinition.coreId === 'fbneo' ? ['arcade', 'neogeoaes'] : [laneDefinition.systemId],
      flavor,
      artifact: path.basename(filePath),
      fingerprint: statFingerprint(stat),
      sha256: await sha256File(filePath),
      jsMember: expectedJs,
      wasmMember: expectedWasm,
      rcheevos: true,
      probedAt: new Date().toISOString(),
    };
    const destination = path.join(reportsDir, capabilityFilename(laneDefinition, flavor));
    const temporary = `${destination}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    try {
      fs.writeFileSync(temporary, `${JSON.stringify(capability, null, 2)}\n`, { mode: 0o600 });
      fs.renameSync(temporary, destination);
    } finally {
      fs.rmSync(temporary, { force: true });
    }
    results.push(capability);
  }
  return results;
}

async function refreshStockRetroAchievementsCoreCapabilities(options = {}) {
  const results = {};
  for (const systemId of Object.keys(STOCK_RA_LANES)) {
    if (systemId === 'neogeoaes' && results.arcade) {
      results[systemId] = results.arcade;
      continue;
    }
    try {
      results[systemId] = {
        ready: true,
        capabilities: await probeStockRetroAchievementsCore({ ...options, systemId }),
      };
    } catch (error) {
      results[systemId] = {
        ready: false,
        code: 'RA_STOCK_CORE_PROBE_FAILED',
        reason: String(error?.message || error || 'Stock core probe failed').slice(0, 240),
      };
    }
  }
  return results;
}

function scheduleStockRetroAchievementsCoreCapabilityRefresh(options = {}) {
  if (activeCapabilityRefresh) return activeCapabilityRefresh;
  activeCapabilityRefresh = Promise.resolve()
    .then(() => refreshStockRetroAchievementsCoreCapabilities(options))
    .then((results) => {
      lastCapabilityRefresh = {
        completedAt: new Date().toISOString(),
        results,
      };
      return results;
    })
    .finally(() => {
      activeCapabilityRefresh = null;
    });
  return activeCapabilityRefresh;
}

function getStockRetroAchievementsCoreCapabilityRefreshStatus() {
  return {
    active: Boolean(activeCapabilityRefresh),
    last: lastCapabilityRefresh,
  };
}

function checkStockRetroAchievementsCoreReadiness({
  coresDir,
  systemId,
  reportsDir = path.join(coresDir || '', 'reports'),
} = {}) {
  const laneDefinition = STOCK_RA_LANES[String(systemId || '')];
  const base = {
    systemId: String(systemId || ''),
    coreId: laneDefinition?.coreId || '',
    checkedAt: new Date().toISOString(),
  };
  if (!laneDefinition || !coresDir) {
    return { ...base, ready: false, code: 'RA_STOCK_CORE_UNSUPPORTED' };
  }
  try {
    const capabilities = laneDefinition.artifactFlavors.map((flavor) => {
      const { filePath, stat } = regularArtifact(path.resolve(
        path.join(coresDir, artifactFilename(laneDefinition, flavor)),
      ));
      const capabilityPath = path.join(reportsDir, capabilityFilename(laneDefinition, flavor));
      const capability = readJson(capabilityPath);
      if (capability?.version !== CAPABILITY_VERSION
          || capability?.coreId !== laneDefinition.coreId
          || capability?.flavor !== flavor
          || capability?.artifact !== path.basename(filePath)
          || capability?.rcheevos !== true
          || !/^[0-9a-f]{64}$/.test(String(capability?.sha256 || ''))
          || !fingerprintMatches(capability?.fingerprint, statFingerprint(stat))) {
        throw new Error(`RetroAchievements capability probe is stale for ${laneDefinition.coreId}/${flavor}`);
      }
      return capability;
    });
    return {
      ...base,
      ready: true,
      code: 'RA_STOCK_CORE_READY',
      filePath: path.join(coresDir, artifactFilename(laneDefinition, laneDefinition.artifactFlavors[0])),
      artifactFlavors: [...laneDefinition.artifactFlavors],
      capabilities,
    };
  } catch (error) {
    return {
      ...base,
      ready: false,
      code: 'RA_STOCK_CORE_UNPROBED',
      reason: String(error?.message || error || 'Stock core is not qualified').slice(0, 240),
    };
  }
}

module.exports = {
  CAPABILITY_VERSION,
  STOCK_RA_LANES,
  checkStockRetroAchievementsCoreReadiness,
  getStockRetroAchievementsCoreCapabilityRefreshStatus,
  probeStockRetroAchievementsCore,
  refreshStockRetroAchievementsCoreCapabilities,
  scheduleStockRetroAchievementsCoreCapabilityRefresh,
};

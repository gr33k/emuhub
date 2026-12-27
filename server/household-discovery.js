'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SETTINGS_FILE = 'household-settings.json';
const IDENTITY_FILE = 'household-server-id';
const ADVERTISEMENT_DIR = 'discovery-advertisement';
const ADVERTISEMENT_FILE = 'advertisement.json';
const DEFAULT_SETTINGS = Object.freeze({
  announceEnabled: false,
  pickerEnabled: false,
  nativeLanEasyLogin: false,
  name: 'EmuHub',
});

function readSmallPrivateFile(filePath, maxBytes = 8192) {
  const stat = fs.lstatSync(filePath);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > maxBytes) {
    throw new Error(`Unsafe household settings file: ${filePath}`);
  }
  return fs.readFileSync(filePath, 'utf8');
}

function getServerId(configDir) {
  const filePath = path.join(configDir, IDENTITY_FILE);
  try {
    const id = readSmallPrivateFile(filePath, 128).trim();
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('Invalid household server identity');
    return id;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  fs.mkdirSync(configDir, { recursive: true });
  const id = crypto.randomUUID();
  try {
    fs.writeFileSync(filePath, `${id}\n`, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    return id;
  } catch (error) {
    if (error.code === 'EEXIST') return getServerId(configDir);
    throw error;
  }
}

function readHouseholdSettings(configDir) {
  try {
    const parsed = JSON.parse(readSmallPrivateFile(path.join(configDir, SETTINGS_FILE)));
    return normalizeSettings(parsed);
  } catch (error) {
    if (error.code === 'ENOENT') return { ...DEFAULT_SETTINGS };
    throw error;
  }
}

function normalizeSettings(value) {
  const name = String(value?.name || DEFAULT_SETTINGS.name).trim();
  if (!name || name.length > 64 || /[\x00-\x1f\x7f]/.test(name)) {
    throw new Error('Discovery name must be 1 to 64 printable characters');
  }
  if (typeof value?.announceEnabled !== 'boolean' || typeof value?.pickerEnabled !== 'boolean') {
    throw new Error('Household settings must use boolean switches');
  }
  if (value?.nativeLanEasyLogin !== undefined && typeof value.nativeLanEasyLogin !== 'boolean') {
    throw new Error('Native LAN easy login must be a boolean switch');
  }
  return {
    announceEnabled: value.announceEnabled,
    pickerEnabled: value.pickerEnabled,
    nativeLanEasyLogin: value.nativeLanEasyLogin === undefined
      ? DEFAULT_SETTINGS.nativeLanEasyLogin
      : value.nativeLanEasyLogin,
    name,
  };
}

function writeHouseholdSettings(configDir, value) {
  const settings = normalizeSettings(value);
  fs.mkdirSync(configDir, { recursive: true });
  const filePath = path.join(configDir, SETTINGS_FILE);
  if (fs.existsSync(filePath) && fs.lstatSync(filePath).isSymbolicLink()) {
    throw new Error('Refusing to replace household settings symlink');
  }
  const tempPath = `${filePath}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tempPath, `${JSON.stringify(settings, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    fs.renameSync(tempPath, filePath);
  } finally {
    try { fs.unlinkSync(tempPath); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return settings;
}

function buildDiscoveryDocument({ configDir, publicOrigin = '', lanOrigin = '', isLan = false }) {
  const settings = readHouseholdSettings(configDir);
  const document = {
    protocolVersion: 1,
    serverId: getServerId(configDir),
    name: settings.name,
    capabilities: {
      pairing: settings.pickerEnabled,
      householdProfiles: settings.pickerEnabled,
      nativeLanEasyLogin: Boolean(isLan && settings.pickerEnabled && settings.nativeLanEasyLogin),
      passwordLogin: true,
    },
  };
  if (publicOrigin) document.publicOrigin = new URL(publicOrigin).origin;
  if (isLan && lanOrigin) document.lanOrigin = new URL(lanOrigin).origin;
  return document;
}

function buildPairingTrustDocument({ configDir, certificatePem, port }) {
  const certificate = new crypto.X509Certificate(certificatePem);
  return {
    protocolVersion: 1,
    serverId: getServerId(configDir),
    httpsPort: port,
    certificateFingerprintSha256: certificate.fingerprint256.replaceAll(':', '').toLowerCase(),
    certificateExpiresAt: new Date(certificate.validTo).toISOString(),
  };
}

function writeAdvertisementSnapshot(configDir, port, { forceDisabled = false } = {}) {
  const settings = readHouseholdSettings(configDir);
  const announceEnabled = settings.announceEnabled && !forceDisabled;
  if (!Number.isInteger(port) || port < 0 || port > 65535
    || (announceEnabled && port === 0)) {
    throw new Error('A published LAN HTTPS port is required for discovery');
  }
  const directory = path.join(configDir, ADVERTISEMENT_DIR);
  fs.mkdirSync(directory, { recursive: true, mode: 0o755 });
  if (!fs.lstatSync(directory).isDirectory() || fs.lstatSync(directory).isSymbolicLink()) {
    throw new Error('Unsafe discovery snapshot directory');
  }
  const destination = path.join(directory, ADVERTISEMENT_FILE);
  if (fs.existsSync(destination) && fs.lstatSync(destination).isSymbolicLink()) {
    throw new Error('Refusing to replace symbolic-link discovery snapshot');
  }
  const snapshot = {
    protocolVersion: 1,
    serverId: getServerId(configDir),
    name: settings.name,
    announceEnabled,
    port,
  };
  const temporary = `${destination}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(temporary, `${JSON.stringify(snapshot)}\n`, { mode: 0o644, flag: 'wx' });
    fs.renameSync(temporary, destination);
  } finally {
    try { fs.unlinkSync(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return snapshot;
}

function updateHouseholdSettingsAndAdvertisement(configDir, requested, port) {
  const previous = readHouseholdSettings(configDir);
  const settings = writeHouseholdSettings(configDir, requested);
  try {
    writeAdvertisementSnapshot(configDir, port);
  } catch (error) {
    try {
      writeHouseholdSettings(configDir, previous);
    } catch (rollbackError) {
      throw new AggregateError([error, rollbackError], 'Household settings rollback failed');
    }
    throw error;
  }
  return settings;
}

function readAdvertisementSnapshot(filePath) {
  try {
    const value = JSON.parse(readSmallPrivateFile(filePath, 4096));
    if (value.protocolVersion !== 1
      || !/^[0-9a-f-]{36}$/.test(value.serverId)
      || typeof value.announceEnabled !== 'boolean'
      || !Number.isInteger(value.port) || value.port < 0 || value.port > 65535
      || (value.announceEnabled && value.port === 0)) {
      throw new Error('Invalid discovery snapshot');
    }
    return { ...normalizeSettings({
      name: value.name,
      announceEnabled: value.announceEnabled,
      pickerEnabled: false,
    }), serverId: value.serverId, port: value.port };
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

module.exports = {
  DEFAULT_SETTINGS,
  buildDiscoveryDocument,
  buildPairingTrustDocument,
  readAdvertisementSnapshot,
  updateHouseholdSettingsAndAdvertisement,
  writeAdvertisementSnapshot,
  getServerId,
  readHouseholdSettings,
  writeHouseholdSettings,
};

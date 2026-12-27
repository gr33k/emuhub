'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { execFileSync } = require('node:child_process');
const {
  buildDiscoveryDocument,
  buildPairingTrustDocument,
  getServerId,
  readAdvertisementSnapshot,
  readHouseholdSettings,
  updateHouseholdSettingsAndAdvertisement,
  writeAdvertisementSnapshot,
  writeHouseholdSettings,
} = require('./household-discovery');

test('discovery defaults off and never publishes profiles, secrets, or LAN URL on WAN', () => {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-discovery-'));
  try {
    assert.deepEqual(readHouseholdSettings(configDir), {
      announceEnabled: false, pickerEnabled: false, nativeLanEasyLogin: false, name: 'EmuHub',
    });
    const firstId = getServerId(configDir);
    assert.equal(getServerId(configDir), firstId);
    writeHouseholdSettings(configDir, {
      announceEnabled: true, pickerEnabled: true, name: 'Living Room',
    });
    const wan = buildDiscoveryDocument({
      configDir,
      publicOrigin: 'https://emuhub.example/play',
      lanOrigin: 'https://192.168.1.10:8444',
      isLan: false,
    });
    assert.equal(wan.serverId, firstId);
    assert.equal(wan.publicOrigin, 'https://emuhub.example');
    assert.equal(wan.lanOrigin, undefined);
    assert.doesNotMatch(JSON.stringify(wan), /username|avatar|token|192\.168/);
    const lan = buildDiscoveryDocument({
      configDir, lanOrigin: 'https://192.168.1.10:8444', isLan: true,
    });
    assert.equal(lan.lanOrigin, 'https://192.168.1.10:8444');
  } finally {
    fs.rmSync(configDir, { recursive: true, force: true });
  }
});

test('public advertisement snapshot contains only discovery fields and follows opt-in', () => {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-advertisement-'));
  try {
    const advertisementFile = path.join(configDir, 'discovery-advertisement', 'advertisement.json');
    const disabled = writeAdvertisementSnapshot(configDir, 0);
    assert.equal(disabled.announceEnabled, false);
    assert.equal(readAdvertisementSnapshot(advertisementFile).announceEnabled, false);
    writeHouseholdSettings(configDir, { announceEnabled: true, pickerEnabled: true, name: 'Living Room' });
    assert.throws(() => writeAdvertisementSnapshot(configDir, 0), /port/);
    const enabled = writeAdvertisementSnapshot(configDir, 8444);
    assert.equal(enabled.serverId, getServerId(configDir));
    assert.equal(readAdvertisementSnapshot(advertisementFile).port, 8444);
    assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(advertisementFile, 'utf8'))).sort(),
      ['announceEnabled', 'name', 'port', 'protocolVersion', 'serverId']);
    assert.equal(fs.statSync(advertisementFile).mode & 0o777, 0o644);
    const unavailable = writeAdvertisementSnapshot(configDir, 0, { forceDisabled: true });
    assert.equal(unavailable.announceEnabled, false);
  } finally {
    fs.rmSync(configDir, { recursive: true, force: true });
  }
});

test('failed public snapshot write restores previous household settings', () => {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-advertisement-rollback-'));
  try {
    const previous = readHouseholdSettings(configDir);
    fs.writeFileSync(path.join(configDir, 'discovery-advertisement'), 'blocked');
    assert.throws(() => updateHouseholdSettingsAndAdvertisement(configDir, {
      announceEnabled: true, pickerEnabled: true, name: 'Test Room',
    }, 8444));
    assert.deepEqual(readHouseholdSettings(configDir), previous);
  } finally {
    fs.rmSync(configDir, { recursive: true, force: true });
  }
});

test('admin pairing trust pins the leaf certificate and stable server ID', () => {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-trust-'));
  try {
    const certPath = path.join(configDir, 'cert.pem');
    const keyPath = path.join(configDir, 'key.pem');
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256',
      '-days', '1', '-keyout', keyPath, '-out', certPath, '-subj', '/CN=EmuHub Test'],
    { stdio: 'ignore' });
    const certificatePem = fs.readFileSync(certPath);
    const expected = new crypto.X509Certificate(certificatePem).fingerprint256.replaceAll(':', '').toLowerCase();
    const trust = buildPairingTrustDocument({ configDir, certificatePem, port: 8444 });
    assert.equal(trust.serverId, getServerId(configDir));
    assert.equal(trust.certificateFingerprintSha256, expected);
    assert.equal(trust.httpsPort, 8444);
    assert.equal(typeof trust.certificateExpiresAt, 'string');
    assert.doesNotMatch(JSON.stringify(trust), /key|username|token/i);
  } finally {
    fs.rmSync(configDir, { recursive: true, force: true });
  }
});

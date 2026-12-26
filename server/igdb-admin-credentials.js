'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

class IgdbCredentialError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}

const FIELDS = Object.freeze({
  clientId: 'igdb-client-id.txt',
  clientSecret: 'igdb-client-secret.txt',
});
const FORMAT = /^[A-Za-z0-9_-]{16,128}$/;

function secureRead(file) {
  let stat;
  try { stat = fs.lstatSync(file); }
  catch (error) {
    if (error.code === 'ENOENT') return '';
    throw new IgdbCredentialError('CREDENTIAL_STORAGE_UNAVAILABLE', 503);
  }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.uid !== 0 ||
      (stat.mode & 0o077) !== 0 || stat.size > 256) {
    throw new IgdbCredentialError('CREDENTIAL_STORAGE_UNSAFE', 503);
  }
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.ino !== stat.ino || opened.dev !== stat.dev ||
        opened.uid !== 0 || (opened.mode & 0o077) !== 0 || opened.size > 256) {
      throw new IgdbCredentialError('CREDENTIAL_STORAGE_UNSAFE', 503);
    }
    return fs.readFileSync(fd, 'utf8').trim();
  } catch (error) {
    if (error instanceof IgdbCredentialError) throw error;
    throw new IgdbCredentialError('CREDENTIAL_STORAGE_UNAVAILABLE', 503);
  } finally { if (fd !== undefined) fs.closeSync(fd); }
}

function validate(value, field) {
  if (typeof value !== 'string') throw new IgdbCredentialError(`INVALID_${field.toUpperCase()}`);
  const trimmed = value.trim();
  if (!FORMAT.test(trimmed)) throw new IgdbCredentialError(`INVALID_${field.toUpperCase()}`);
  return trimmed;
}

function checkedInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(key => !Object.hasOwn(FIELDS, key))) {
    throw new IgdbCredentialError('INVALID_REQUEST');
  }
  const next = {};
  for (const field of Object.keys(FIELDS)) {
    if (Object.hasOwn(body, field)) {
      if (typeof body[field] !== 'string') throw new IgdbCredentialError('INVALID_REQUEST');
      if (body[field].trim()) next[field] = validate(body[field], field);
    }
  }
  return next;
}

function writeTemporary(file, value) {
  const temporary = path.join(path.dirname(file),
    `.${path.basename(file)}.${process.pid}.${crypto.randomBytes(8).toString('hex')}.tmp`);
  let fd;
  try {
    fd = fs.openSync(temporary, fs.constants.O_WRONLY | fs.constants.O_CREAT |
      fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW || 0), 0o600);
    fs.writeFileSync(fd, value ? `${value}\n` : '');
    fs.fsyncSync(fd);
    fs.fchmodSync(fd, 0o600);
    return temporary;
  } catch (error) {
    try { fs.unlinkSync(temporary); } catch {}
    throw error;
  } finally { if (fd !== undefined) fs.closeSync(fd); }
}

function createIgdbCredentialStore({ directory, fetchImpl = fetch } = {}) {
  if (!directory || !path.isAbsolute(directory)) throw new TypeError('absolute credential directory required');
  const files = Object.fromEntries(Object.entries(FIELDS).map(([field, name]) => [field, path.join(directory, name)]));
  const readPair = () => ({ clientId: secureRead(files.clientId), clientSecret: secureRead(files.clientSecret) });
  const status = () => {
    const pair = readPair();
    return { clientIdConfigured: Boolean(pair.clientId),
      clientSecretConfigured: Boolean(pair.clientSecret),
      ready: Boolean(pair.clientId && pair.clientSecret) };
  };

  function replacePair(next) {
    const before = readPair();
    const changes = Object.keys(FIELDS).filter(field => next[field] !== before[field]);
    if (!changes.length) return status();
    const stages = [], backups = [], replaced = [];
    try {
      for (const field of changes) {
        const file = files[field];
        const temporary = writeTemporary(file, next[field]);
        stages.push(temporary);
        if (fs.existsSync(file)) {
          const backup = `${file}.${process.pid}.${crypto.randomBytes(8).toString('hex')}.rollback`;
          fs.linkSync(file, backup);
          backups.push({ file, backup });
        }
      }
      for (const field of changes) {
        const file = files[field];
        if (secureRead(file) !== before[field]) throw new IgdbCredentialError('CREDENTIAL_CHANGED', 409);
        fs.renameSync(stages[0], file);
        stages.shift();
        replaced.push(field);
      }
      for (const { backup } of backups) { try { fs.unlinkSync(backup); } catch {} }
      return status();
    } catch (error) {
      let rollbackFailed = false;
      for (const field of replaced.reverse()) {
        const file = files[field];
        const saved = backups.find(item => item.file === file);
        try {
          if (saved) { fs.renameSync(saved.backup, file); backups.splice(backups.indexOf(saved), 1); }
          else fs.unlinkSync(file);
        } catch { rollbackFailed = true; }
      }
      for (const temporary of stages) { try { fs.unlinkSync(temporary); } catch {} }
      if (!rollbackFailed) for (const { backup } of backups) { try { fs.unlinkSync(backup); } catch {} }
      if (rollbackFailed) throw new IgdbCredentialError('CREDENTIAL_ROLLBACK_REQUIRED', 503);
      if (error instanceof IgdbCredentialError) throw error;
      throw new IgdbCredentialError('CREDENTIAL_STORAGE_UNAVAILABLE', 503);
    }
  }

  function save(body) {
    const updates = checkedInput(body);
    const next = { ...readPair(), ...updates };
    if (!next.clientId || !next.clientSecret) throw new IgdbCredentialError('CREDENTIAL_PAIR_REQUIRED');
    validate(next.clientId, 'clientId');
    validate(next.clientSecret, 'clientSecret');
    return replacePair(next);
  }

  function clear() { return replacePair({ clientId: '', clientSecret: '' }); }

  async function testConnection(body = {}) {
    const pair = { ...readPair(), ...checkedInput(body) };
    if (!pair.clientId || !pair.clientSecret) throw new IgdbCredentialError('CREDENTIAL_PAIR_REQUIRED');
    validate(pair.clientId, 'clientId');
    validate(pair.clientSecret, 'clientSecret');
    let token;
    try {
      const response = await fetchImpl('https://id.twitch.tv/oauth2/token', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: pair.clientId,
          client_secret: pair.clientSecret, grant_type: 'client_credentials' }),
      });
      if (!response.ok) throw new Error('oauth-rejected');
      const data = await response.json();
      token = data?.access_token;
      if (typeof token !== 'string' || token.length < 16 || token.length > 2048) throw new Error('invalid-token');
      const igdb = await fetchImpl('https://api.igdb.com/v4/games', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
        headers: { 'Client-ID': pair.clientId, Authorization: `Bearer ${token}`,
          'Content-Type': 'text/plain' },
        body: 'fields id; limit 1;',
      });
      if (!igdb.ok) throw new Error('igdb-rejected');
      const result = await igdb.json();
      if (!Array.isArray(result)) throw new Error('igdb-invalid');
      return { ok: true };
    } catch {
      throw new IgdbCredentialError('IGDB_CONNECTION_FAILED', 502);
    } finally { token = undefined; }
  }

  return { status, save, clear, testConnection };
}

module.exports = { createIgdbCredentialStore, IgdbCredentialError };

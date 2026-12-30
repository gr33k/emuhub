'use strict';

const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');
const { createHash } = require('node:crypto');
const { isTrustedHouseholdRequest } = require('./household-security');

const endpoint = '/api/remote/ps5/bug-reports';
const categories = ['crash', 'freeze', 'login', 'controls', 'storage', 'launch', 'saves', 'other'];
const stages = ['none', 'start', 'settings', 'launch-request', 'launch-accepted', 'launch-rejected',
  'transfer', 'transfer-done', 'return-to-wheel', 'export-usb', 'export-local', 'export-failed', 'clean-exit'];

function releaseVersion(value) {
  if (typeof value === 'string' && /^v(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){2}(?:-beta\.[1-9]\d{0,4})?$/.test(value)) {
    return value;
  }
  return undefined;
}

function exact(value, fields) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));
}

function optionalVersion(value) {
  return value === null || (typeof value === 'string' && /^\d{1,4}(?:\.\d{1,4}){1,3}$/.test(value));
}

function parseReport(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length > 1024) return null;
  const raw = bytes.toString('utf8');
  // Four envelope keys, eight reviewed fields and two independently optional statuses.
  // Reject escaped or repeated keys rather than using JSON's last-value-wins semantics.
  if (raw.includes('\\')) return null;
  let data;
  try { data = JSON.parse(raw); } catch { return null; }
  if (!exact(data, ['version', 'confirmed', 'reportId', 'report']) || data.version !== 1 ||
      data.confirmed !== true || typeof data.reportId !== 'string' || !/^[0-9a-f]{32}$/.test(data.reportId)) return null;
  const r = data.report;
  const optional = ['ps5Upload', 'shadowMount'].filter(key => Object.hasOwn(r ?? {}, key));
  if (!exact(r, ['clientVersion', 'build', 'serverVersion', 'firmware', 'kstuff', 'category', 'stage', 'code', ...optional]) ||
      (raw.match(/:/g) || []).length !== 12 + optional.length ||
      optional.some(key => !['running', 'inactive'].includes(r[key])) ||
      !releaseVersion(r.clientVersion) || typeof r.build !== 'string' || !/^R[1-9]\d{0,5}$/.test(r.build) ||
      (r.serverVersion !== null && !releaseVersion(r.serverVersion)) ||
      !optionalVersion(r.firmware) || !optionalVersion(r.kstuff) ||
      !categories.includes(r.category) || !stages.includes(r.stage) ||
      !['PREVIOUS_INTERRUPTION', 'USER_REPORT'].includes(r.code)) return null;

  // Construct the outbound message from the review fields, never the request or session.
  const issue = {
    title: 'PS5: ' + r.category + ' (' + r.build + ')',
    body: [
      'Client: ' + r.clientVersion, 'Build: ' + r.build,
      'Server: ' + (r.serverVersion ?? 'Unavailable'),
      'Firmware (reported or player corrected): ' + (r.firmware ?? 'Unavailable'),
      'kstuff (user-reported): ' + (r.kstuff ?? 'Unavailable'),
      'Category: ' + r.category, 'Stage: ' + r.stage, 'Code: ' + r.code,
      ...optional.map(key => (key === 'ps5Upload' ? 'PS5Upload: ' : 'ShadowMount: ') + r[key]),
    ].join('\n\n'),
  };
  return { reportId: data.reportId, issue };
}

function paired(req, authenticate, authorize) {
  if (!isTrustedHouseholdRequest(req) || req.originalUrl !== endpoint || req.get('Origin') ||
      req.get('Cookie') || req.get('X-EmuHub-Client') !== 'ps5-native' ||
      !/^Bearer [A-Za-z0-9._~-]+$/.test(req.get('Authorization') || '')) return null;
  const auth = authenticate(req);
  const p = auth?.payload;
  const u = auth?.user;
  if (auth?.authSource !== 'bearer' || p?.authOrigin !== 'lan_pair' || p.clientId !== 'ps5-native' ||
      !p.pairId || !u?.id || p.sub !== u.id || u.role !== 'player' || u.status !== 'active' ||
      !u.householdVisible || u.mustChangePassword || !auth.device?.id || auth.device.id !== p.deviceId ||
      auth.device.revokedAt || auth.device.platform !== 'ps5' || auth.device.clientId !== 'ps5-native') return null;
  const id = req.get('X-EmuHub-Household-Device');
  const secret = req.get('X-EmuHub-Household-Secret');
  if (id !== p.pairId || !secret) return null;
  const device = authorize(id, secret);
  if (device?.id !== id || device.revokedAt || device.clientId !== 'ps5-native' || device.platform !== 'ps5' ||
      !Array.isArray(device.allowedUserIds) || !device.allowedUserIds.includes(u.id)) return null;
  return { id, user: u.id };
}

// Explicit operator opt-in on the frontend only. No dashboard, API or response contains a token.
function readApproval() {
  if (process.env.EMUHUB_PS5_BUG_REPORTS !== 'enabled') return null;
  const fd = fs.openSync('/run/secrets/emuhub_ps5_issues', fs.constants.O_RDONLY |
    fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || (stat.mode & 0o077) || stat.uid !== process.getuid() || stat.size > 512) return null;
    const token = fs.readFileSync(fd, 'utf8').trim();
    return /^[A-Za-z0-9_-]{20,500}$/.test(token) ? token : null;
  } finally { fs.closeSync(fd); }
}

function postIssue(issue, token, request = https.request) {
  // One fixed origin, one POST. In particular, never follow a redirect with this credential.
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(issue);
    const req = request({
      hostname: 'api.github.com', path: '/repos/gr33k/emuhub-ps5/issues', method: 'POST',
      agent: false, rejectUnauthorized: true,
      headers: { Authorization: 'Bearer ' + token, 'User-Agent': 'EmuHub-PS5-Relay',
        Accept: 'application/vnd.github+json', 'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body) },
    }, res => {
      if (res.statusCode !== 201) { res.destroy(); reject(); return; }
      let json = '';
      res.setEncoding('utf8');
      res.on('error', reject);
      res.on('data', chunk => {
        if (json.length + chunk.length > 65536) { res.destroy(); reject(); return; }
        json += chunk;
      });
      res.on('end', () => {
        try {
          const { number } = JSON.parse(json);
          if (Number.isSafeInteger(number) && number > 0) resolve(number);
          else reject();
        } catch { reject(); }
      });
    });
    const timer = setTimeout(() => { req.destroy(); reject(); }, 10000);
    req.once('close', () => clearTimeout(timer));
    req.once('error', reject);
    req.end(body);
  });
}

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Commit the reservation BEFORE the POST. A crash or lost reply must never cause a second issue.
function reserve(db, pair, report, now) {
  const key = hash([pair.id, report.reportId]);
  const device = hash(pair.id);
  const fingerprint = hash([pair.user, report.issue]);
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('DELETE FROM receipts WHERE submitted <= ?').run(now - 86400000);
    const prior = db.prepare('SELECT fingerprint, number FROM receipts WHERE id=?').get(key);
    if (prior) {
      return prior.fingerprint === fingerprint && prior.number
        ? { status: 200, number: prior.number } : { status: 409 };
    }
    const count = db.prepare('SELECT count(*) AS n FROM receipts');
    const recent = db.prepare('SELECT count(*) AS n FROM receipts WHERE submitted >= ? AND device=?');
    if (recent.get(now - 3600000, device).n >= 2 || count.get().n >= 10) return { status: 429 };
    db.prepare('INSERT INTO receipts(id, device, fingerprint, submitted) VALUES(?, ?, ?, ?)')
      .run(key, device, fingerprint, now);
    return { key };
  } finally { db.exec('COMMIT'); }
}

function mountReports(server, { raw, configDir, authenticate, authorize, approval = readApproval,
  submit = postIssue, clock = Date.now }) {
  const read = raw({ type: 'application/json', limit: 1024, inflate: false });
  server.post(endpoint, (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    read(req, res, err => err ? res.status(400).end() : next());
  }, async (req, res) => {
    let pair;
    try { pair = paired(req, authenticate, authorize); } catch {}
    if (!pair) return res.status(403).end();
    const report = parseReport(req.body);
    if (!report) return res.status(400).end();
    let db;
    try {
      const token = approval();
      if (!token) return res.status(404).end();
      const { DatabaseSync } = require('node:sqlite');
      const dir = path.join(configDir, '.ps5-reports');
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      db = new DatabaseSync(path.join(dir, 'receipts.sqlite'));
      db.exec('CREATE TABLE IF NOT EXISTS receipts (id TEXT PRIMARY KEY, device TEXT NOT NULL, ' +
        'fingerprint TEXT NOT NULL, submitted INTEGER NOT NULL, number INTEGER)');
      const entry = reserve(db, pair, report, clock());
      if (entry.number) return res.status(200).json({ version: 1, issueNumber: entry.number });
      if (entry.status) return res.status(entry.status).end();
      let number;
      try { number = await submit(report.issue, token); }
      catch { return res.status(409).end(); }
      db.prepare('UPDATE receipts SET number=? WHERE id=?').run(number, entry.key);
      return res.status(201).json({ version: 1, issueNumber: number });
    } catch {
      return res.status(503).end();
    } finally { db?.close(); }
  });
}

module.exports = { mountReports, releaseVersion, postIssue };

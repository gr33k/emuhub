'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function terminalProof(token, expires) {
  const signature = crypto.createHmac('sha256', token).update('emuhub:first-admin:' + expires).digest('hex');
  return 't.' + expires + '.' + signature;
}

// A generated Compose file holds a verifier, never the browser's private link.
// A terminal link is instead bound to the current installation's bootstrap file.
function validSetupLink(proof, token, verifier, now = Date.now()) {
  if (typeof proof !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return false;
  const parts = /^([bt])\.(\d{13})\.([a-f0-9]{64})$/.exec(proof);
  if (!parts) return false;
  const remaining = Number(parts[2]) - now;
  if (remaining <= 0 || remaining > (parts[1] === 't' ? 15 : 60) * 60000) return false;
  if (parts[1] === 't') {
    return crypto.timingSafeEqual(Buffer.from(proof), Buffer.from(terminalProof(token, parts[2])));
  }
  if (typeof verifier !== 'string' || !/^[a-f0-9]{64}$/.test(verifier)) return false;
  return crypto.timingSafeEqual(crypto.createHash('sha256').update(proof).digest(), Buffer.from(verifier, 'hex'));
}

module.exports = { terminalProof, validSetupLink };

async function printSetupLink() {
  if (process.env.SERVER_MODE !== 'management') throw new Error('Run this in the Admin container.');
  const [host, port] = process.argv.slice(2);
  if (!(host === 'localhost' || (require('node:net').isIPv4(host) &&
        /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|127\.)/.test(host))) ||
      !/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535) {
    throw new Error('Use localhost or the private IPv4 address of your Docker host.');
  }
  const address = 'http://' + host + ':' + port + '/';
  const api = 'http://127.0.0.1:' + (process.env.MANAGEMENT_PORT || 3000) + '/api/admin/accounts/bootstrap';
  for (let i = 0; i < 60; i++) {
    const response = await fetch(api, { redirect: 'error', signal: AbortSignal.timeout(2000) }).catch(() => null);
    if (response?.ok) {
      const state = await response.json();
      if (state.bootstrapRequired === false) return console.log('Sign in to Admin: ' + address);
      if (state.bootstrapRequired !== true) break;
      const file = path.join(process.env.CONFIG_DIR || '/config', 'secrets', 'account-bootstrap.token');
      const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      try {
        const stat = fs.fstatSync(fd);
        if (!stat.isFile() || stat.size !== 65 || (stat.mode & 0o077)) break;
        const token = fs.readFileSync(fd, 'utf8').trim();
        if (!/^[a-f0-9]{64}$/.test(token)) break;
        console.log('Open this private link within 15 minutes. Do not share it.');
        console.log(address + '#setup=' + terminalProof(token, Date.now() + 900000));
        return;
      } finally {
        fs.closeSync(fd);
      }
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error('Admin is not ready. Check docker compose ps, then try again.');
}

if (require.main === module) printSetupLink().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

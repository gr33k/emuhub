'use strict';
const path = require('node:path');
const crypto = require('node:crypto');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const HEX64 = /^[a-f0-9]{64}$/;
const ID = /^[A-F0-9]{16}$/;
const fail = code => Object.assign(new Error(code), { code });
function createNupConverter({ python, pythonPath, script, scriptSha256,
  timeoutSeconds = 21600 } = {}) {
  if (![python, pythonPath, script].every(v => typeof v === 'string' && path.isAbsolute(v)) ||
      !HEX64.test(scriptSha256 || '') || !Number.isInteger(timeoutSeconds) || timeoutSeconds < 60)
    throw new Error('exact converter paths and SHA-256 required');
  const actual = crypto.createHash('sha256').update(fs.readFileSync(script)).digest('hex');
  if (actual !== scriptSha256) throw fail('CONVERTER_SCRIPT_CHANGED');
  async function execute(args, { cancel = () => false, lock = null, seconds = timeoutSeconds } = {}) {
    const command = lock ? ['flock', '-n', lock] : [];
    command.push('timeout', '--signal=TERM', '--kill-after=60s', `${seconds}s`,
      'ionice', '-c3', 'nice', '-n', '15', python, '-u', script, ...args);
    const child = spawn(command[0], command.slice(1), {
      env: { ...process.env, PYTHONPATH: pythonPath }, stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    });
    let stdout = '', stderr = '', overflow = false;
    child.stdout.on('data', b => { stdout += b.toString(); if (stdout.length > 16384) overflow = true; });
    child.stderr.on('data', b => { stderr += b.toString(); if (stderr.length > 32768) stderr = stderr.slice(-32768); });
    const timer = setInterval(() => { if (cancel()) {
      try { process.kill(-child.pid, 'SIGTERM'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
    } }, 1000);
    try {
      const exit = await new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('close', (code, signal) => resolve({ code, signal }));
      });
      if (cancel()) throw fail('CANCELLED');
      if (stderr.includes('BASE_FILE_COUNT_LIMIT_EXCEEDED')) throw fail('BASE_FILE_COUNT_LIMIT_EXCEEDED');
      if (overflow || exit.code !== 0) throw fail(exit.code === 75 ? 'CONVERTER_BUSY' :
        exit.code === 124 ? 'CONVERTER_TIMEOUT' : 'NUP_CONVERTER_FAILED');
      const lines = stdout.trim().split('\n');
      if (lines.length !== 1) throw fail('CONVERTER_OUTPUT_INVALID');
      return JSON.parse(lines[0]);
    } finally { clearInterval(timer); }
  }
  return {
    qualified: true,
    async plan({ source, titleId }) {
      if (!path.isAbsolute(source) || !ID.test(titleId || '')) throw fail('INVALID_SOURCE');
      const data = await execute(['plan', '--source', source, '--title-id', titleId], { seconds: 90 });
      if (data.format !== 'extracted-dir' || data.selection !== 'base-only' ||
          !Number.isSafeInteger(data.maxOutputBytes) || data.maxOutputBytes <= 0 ||
          !HEX64.test(data.planDigest || '') || !HEX64.test(data.tocSha256 || ''))
        throw fail('CONVERTER_PLAN_INVALID');
      return data;
    },
    async prepare({ source, output, plan, sourceSha256, titleId, cancelled }) {
      if (![source, output].every(path.isAbsolute) || !ID.test(titleId || '') ||
          !HEX64.test(sourceSha256 || '') || !HEX64.test(plan?.planDigest || '') ||
          plan.selection !== 'base-only') throw fail('INVALID_PREPARE_INPUT');
      const data = await execute(['prepare', '--source', source, '--title-id', titleId,
        '--output', output, '--source-sha', sourceSha256, '--plan-digest', plan.planDigest],
      { cancel: cancelled, lock: path.join(path.dirname(output), '.converter.lock') });
      if (data.verifiedTitleId !== titleId || !HEX64.test(data.identityEvidenceSha256 || '') ||
          data.selection !== 'base-only' || data.tocSha256 !== plan.tocSha256)
        throw fail('CONVERTER_RESULT_INVALID');
      const evidence = fs.readFileSync(path.join(output, 'converter-evidence.json'));
      if (crypto.createHash('sha256').update(evidence).digest('hex') !== data.identityEvidenceSha256)
        throw fail('CONVERTER_EVIDENCE_CHANGED');
      return data;
    },
  };
}
module.exports = { createNupConverter };

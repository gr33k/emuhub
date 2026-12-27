'use strict';
const path = require('node:path');
const { spawn } = require('node:child_process');
const { resolvePS5PreparedDisc } = require('./ps5-prepared-disc');

function createPreparedDiscOnDemand({ dataRoot, configRoot, romsRoot,
  workerFile = path.join(__dirname, 'ps5-prepared-disc-worker.py'), spawnWorker = spawn, enabled = false }) {
  const jobs = new Map();
  let active = null;
  function valid(system, source) {
    return (system === 'pcfx' || system === 'pcecd' || system === 'segaSaturn') && typeof source === 'string' &&
      source.length > 0 && source.length <= 200 && !/[\\/\x00-\x1f\x7f]/.test(source) &&
      source !== '.' && source !== '..' &&
      source.toLowerCase().endsWith(system === 'pcfx' ? '.rar' : system === 'segaSaturn' ? '.zip' : '.cue');
  }
  function status(system, source) {
    if (!valid(system, source)) return 'UNSUPPORTED';
    if (resolvePS5PreparedDisc(dataRoot, system, source)) return 'READY';
    if (!enabled) return 'UNAVAILABLE';
    const key = JSON.stringify([system, source]);
    const previous = jobs.get(key);
    if (previous) {
      if (previous.state === 'PREPARING') return 'PREPARING';
      jobs.delete(key);
      return previous.state;
    }
    if (active) return 'BUSY';
    let child;
    try {
      child = spawnWorker('/usr/bin/ionice', ['-c3', '/usr/bin/nice', '-n', '15',
        '/usr/bin/python3', workerFile, system, source,
        configRoot, romsRoot, dataRoot], { stdio: ['ignore', 'pipe', 'ignore'] });
    } catch { return 'FAILED'; }
    const job = { state: 'PREPARING', child };
    jobs.set(key, job); active = key;
    let output = '';
    child.stdout.on('data', chunk => {
      output += chunk.toString('utf8');
      if (output.length > 2048) { output = ''; child.kill(); }
    });
    child.on('error', () => {
      job.state = 'FAILED';
      if (active === key) active = null;
    });
    child.on('close', code => {
      let result;
      try { result = JSON.parse(output); } catch { result = {}; }
      job.state = code === 0 && result.status === 'READY' &&
        resolvePS5PreparedDisc(dataRoot, system, source) ? 'READY' :
        result.status === 'BUSY' ? 'BUSY' : 'FAILED';
      if (active === key) active = null;
    });
    return 'PREPARING';
  }
  return { status };
}
module.exports = { createPreparedDiscOnDemand };

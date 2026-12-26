const { fork } = require('child_process');

function createCdPreparationQueue({ workerFile, env, maxJobs = 8, readyTimeoutMs = 60_000, jobTimeoutMs = 15 * 60_000, spawnWorker = fork }) {
  let child = null;
  let ready = false;
  let active = null;
  let nextId = 0;
  let readyTimer = null;
  const waiting = [];
  const jobsByKey = new Map();

  function settle(job, error, result) {
    clearTimeout(job.timer);
    jobsByKey.delete(job.key);
    if (error) job.reject(error);
    else job.resolve(result);
  }

  function failAll(error) {
    clearTimeout(readyTimer);
    readyTimer = null;
    ready = false;
    child = null;
    if (active) settle(active, error);
    active = null;
    for (const job of waiting.splice(0)) settle(job, error);
  }

  function dispatch() {
    if (!ready || active || waiting.length === 0) return;
    active = waiting.shift();
    const job = active;
    job.timer = setTimeout(() => {
      // Do not kill a writer midway through a cache file. Its own subprocesses
      // have timeouts; the request fails while the worker finishes or reports an error.
      job.reject(Object.assign(new Error('Disc preparation timed out'), { status: 503 }));
      job.timedOut = true;
    }, jobTimeoutMs);
    try {
      child.send({ type: 'prepare', id: job.id, ...job.input });
    } catch (error) {
      active = null;
      settle(job, error);
      dispatch();
    }
  }

  function start() {
    if (child) return;
    let worker;
    try {
      worker = spawnWorker(workerFile, [], {
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        env: { ...env, SERVER_MODE: 'cdworker', EMUHUB_SKIP_THEME_RESTORE: '1' },
      });
    } catch (error) {
      failAll(error);
      return;
    }
    child = worker;
    readyTimer = setTimeout(() => {
      if (child !== worker || ready) return;
      worker.kill();
      failAll(Object.assign(new Error('Disc worker did not start'), { status: 503 }));
    }, readyTimeoutMs);
    worker.on('message', (message) => {
      if (child !== worker || !message || typeof message !== 'object') return;
      if (message.type === 'ready') {
        clearTimeout(readyTimer);
        readyTimer = null;
        ready = true;
        dispatch();
      } else if (message.type === 'result' && active?.id === message.id) {
        const job = active;
        active = null;
        if (job.timedOut) {
          clearTimeout(job.timer);
          jobsByKey.delete(job.key);
        } else if (message.error) {
          settle(job, Object.assign(new Error(message.error), { status: message.status || 500 }));
        } else {
          settle(job, null, message.result);
        }
        dispatch();
      }
    });
    worker.once('error', (error) => {
      if (child === worker) failAll(error);
    });
    worker.once('exit', () => {
      if (child === worker) failAll(Object.assign(new Error('Disc worker exited'), { status: 503 }));
    });
  }

  function prepare(input) {
    const key = JSON.stringify([input.systemId, input.rawKey, input.wantsDirectChd]);
    const existing = jobsByKey.get(key);
    if (existing) return existing.promise;
    if (waiting.length + Number(Boolean(active)) >= maxJobs) {
      return Promise.reject(Object.assign(new Error('Disc preparation queue is full'), { status: 503 }));
    }
    const job = { id: ++nextId, key, input };
    job.promise = new Promise((resolve, reject) => {
      job.resolve = resolve;
      job.reject = reject;
    });
    jobsByKey.set(key, job);
    waiting.push(job);
    start();
    dispatch();
    return job.promise;
  }

  return { prepare };
}

module.exports = { createCdPreparationQueue };

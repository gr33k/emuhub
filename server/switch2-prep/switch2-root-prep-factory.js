"use strict";
const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const { createNupConverter } = require("./nup-converter-adapter");
const { createNasPrepared } = require("./switch2-nas-prepared");

function createRootPrep({ romsDir, dataDir, preparedRoot, mediaFile, scanEntries,
  env = process.env }) {
  const disabled = reason => ({ manager: null, capability: { enabled: false, reason } });
  if (env.SWITCH2_NAS_NUP_CONVERTER_ENABLED !== "1")
    return disabled("NUP_CONVERTER_NOT_CONFIGURED");
  const python = env.SWITCH2_NAS_NUP_PYTHON;
  const pythonPath = env.SWITCH2_NAS_NUP_PYTHONPATH;
  const script = env.SWITCH2_NAS_NUP_SCRIPT;
  const scriptSha256 = env.SWITCH2_NAS_NUP_SCRIPT_SHA256;
  if (![romsDir, dataDir, preparedRoot, mediaFile, python, pythonPath, script]
    .every(v => typeof v === "string" && path.isAbsolute(v)) ||
    !/^[a-f0-9]{64}$/.test(scriptSha256 || "") || typeof scanEntries !== "function")
    return disabled("NUP_CONVERTER_CONFIG_INVALID");
  if (![python, pythonPath, script].every(v => fs.existsSync(v)))
    return disabled("NUP_RUNTIME_DEPENDENCY_MISSING");
  try {
    execFileSync(python, ["-c", "import nup.read, zstandard"], {
      env: { ...env, PYTHONPATH: pythonPath }, timeout: 3000,
      stdio: ["ignore", "ignore", "ignore"],
    });
  } catch { return disabled("NUP_RUNTIME_DEPENDENCY_MISSING"); }
  let converter;
  try { converter = createNupConverter({ python, pythonPath, script, scriptSha256 }); }
  catch { return disabled("NUP_CONVERTER_SCRIPT_UNVERIFIED"); }
  const manager = createNasPrepared({
    romsDir, dataDir, preparedRoot, mediaFile, scanEntries, converter,
  });
  let snapshot = null, until = 0, jobStamp = '';
  manager.catalogReady = () => {
    const nextStamp = [...manager.jobs.values()].map(j => j.id + ':' + j.state).join('|');
    if (snapshot && Date.now() < until && nextStamp === jobStamp) return snapshot;
    snapshot = manager.readReady();
    until = Date.now() + 30000;
    jobStamp = nextStamp;
    return snapshot;
  };
  return { manager, capability: manager.capability() };
}
module.exports = { createRootPrep };

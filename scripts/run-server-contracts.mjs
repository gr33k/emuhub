#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const repoRoot = path.resolve(import.meta.dirname, '..');
const serverDir = path.join(repoRoot, 'server');
const files = fs.readdirSync(serverDir)
  .filter((name) => name.endsWith('.test.js') || name.endsWith('.test.cjs'))
  .sort();

let failedFiles = 0;
let tests = 0;

for (const name of files) {
  const relativePath = path.join('server', name);
  const result = spawnSync(
    process.execPath,
    ['--test', '--test-concurrency=1', relativePath],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      env: { ...process.env, NO_COLOR: '1' },
      maxBuffer: 16 * 1024 * 1024,
    },
  );
  const output = `${result.stdout || ''}${result.stderr || ''}`;
  const match = output.match(/(?:^|\n)[^\n]*tests\s+(\d+)\s*(?:\n|$)/);
  if (match) tests += Number(match[1]);
  if (result.status === 0) continue;

  failedFiles += 1;
  console.error(`\nFAIL ${relativePath}`);
  console.error(output.trim());
}

console.log(JSON.stringify({ files: files.length, tests, failedFiles }, null, 2));
if (failedFiles) process.exitCode = 1;

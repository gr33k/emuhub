import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..');
const serverSource = readFileSync(resolve(root, 'server', 'server.js'), 'utf8');
const profileSource = readFileSync(resolve(root, 'src', 'lib', 'clientPerformance.ts'), 'utf8');

test('all client lanes inherit the canonical HTTPS threaded-core envelope', () => {
  const httpsRedirect = serverSource.indexOf("app.use(maybeRedirectHttps('frontend'");
  const coopHeader = serverSource.indexOf(
    "res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')",
    httpsRedirect,
  );
  const coepHeader = serverSource.indexOf(
    "res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp')",
    httpsRedirect,
  );
  const corsMiddleware = serverSource.indexOf('app.use(cors({', httpsRedirect);
  const dataRoutes = serverSource.indexOf('mountDataRoutes(app)', httpsRedirect);
  const coreRoutes = serverSource.indexOf("app.use('/emulatorjs'", dataRoutes);

  assert.ok(httpsRedirect >= 0);
  assert.ok(coopHeader > httpsRedirect);
  assert.ok(coepHeader > httpsRedirect);
  assert.ok(corsMiddleware > coopHeader && corsMiddleware > coepHeader);
  assert.ok(dataRoutes > corsMiddleware);
  assert.ok(coreRoutes > dataRoutes);
  assert.match(serverSource, /origin: process\.env\.CORS_ORIGIN \|\| false/);
  assert.match(serverSource, /Enable SharedArrayBuffer for threaded emulator cores/);
});

test('client lane routing changes query policy without changing the application origin', () => {
  assert.match(profileSource, /if \(coreLane !== 'web'\) query\.set\('clientCoreLane', coreLane\)/);
  assert.doesNotMatch(profileSource, /window\.location\.(?:origin|host|protocol)\s*=/);
  assert.doesNotMatch(profileSource, /query\.set\(['"](?:origin|host|protocol)['"]/);
});

test('LG fast-start media remains same-origin and cross-origin isolated', () => {
  assert.match(serverSource, /server\.get\('\/api\/client-media\/lg-webos\/faststart'/);
  assert.match(serverSource, /res\.setHeader\('Cross-Origin-Resource-Policy', 'same-origin'\)/);
});

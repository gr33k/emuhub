// Compile the standalone lobby's imports; do not expose server modules as routes.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const output = path.resolve(process.argv[2] || path.join(root, 'build/netplay-client'));
await mkdir(output, { recursive: true });
await build({ entryPoints: [path.join(root, 'server/netplay/qualification.js')],
  outfile: path.join(output, 'qualification.js'), bundle: true, platform: 'browser',
  format: 'esm', target: 'chrome120', logLevel: 'warning' });
const bundle = await readFile(path.join(output, 'qualification.js'));
const version = createHash('sha256').update(bundle).digest('hex').slice(0, 16);
const template = await readFile(path.join(root, 'server/netplay/qualification.html'), 'utf8');
const script = /\/api\/netplay\/qualification\.js\?v=[^"']+/;
if (!script.test(template)) throw new Error('Netplay player HTML has no versioned client script');
await writeFile(path.join(output, 'qualification.html'),
  template.replace(script, `/api/netplay/qualification.js?v=${version}`));
await copyFile(path.join(root, 'src/assets/netplay-emblem.png'), path.join(output, 'netplay-emblem.png'));
console.log(`Netplay browser bundle, versioned player HTML and emblem prepared in ${output}`);

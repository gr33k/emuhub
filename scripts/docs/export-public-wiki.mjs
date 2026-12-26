import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const source = path.join(root, 'docs/public-wiki');
const destination = process.argv[2] && path.resolve(process.argv[2]);
if (!destination || destination === source || destination.startsWith(source + path.sep)) {
  throw new Error('Pass a separate empty export directory. This command never pushes or changes visibility.');
}
if (fs.existsSync(destination) && fs.readdirSync(destination).length) throw new Error('Export directory must be empty');
fs.mkdirSync(destination, { recursive: true });
const assets = ['help-controls.jpg', 'help-system-controls.jpg'];
const urls = new Map(assets.map(name => {
  const file = path.join(source, 'assets', name);
  if (!fs.lstatSync(file).isFile()) throw new Error('Expected regular image: ' + name);
  const hash = createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 8);
  return [name, 'https://emuhub.tv/assets/' + path.parse(name).name + '-' + hash + '.jpg'];
}));
const currentImages = new Set(urls.values());
function checkHelpLinks(page, markdown) {
  const links = /(?:\]\(|(?:src|href)=")([^)"\s]*\bhelp-(?:system-)?controls(?:-[a-f0-9]+)?\.jpg(?:\?[^)"\s]*)?)/gi;
  for (const [, link] of markdown.matchAll(links)) {
    if (!currentImages.has(link)) {
      throw new Error(page + ': stale Help image ' + link + '. Use ' + [...currentImages].join(' or '));
    }
  }
}
checkHelpLinks('README.md', fs.readFileSync(path.join(root, 'README.md'), 'utf8'));
let pages = 0;
for (const name of fs.readdirSync(source)) {
  if (!name.endsWith('.md')) continue;
  const file = path.join(source, name);
  if (fs.lstatSync(file).isSymbolicLink()) throw new Error('Symlinks are not publication inputs');
  const markdown = fs.readFileSync(file, 'utf8')
    .replace(/\]\(([A-Za-z0-9_-]+)\.md(#[^)]*)?\)/g, ']($1$2)')
    .replace(/\]\(examples\//g, '](https://github.com/gr33k/emuhub/blob/main/docs/public-wiki/examples/');
  checkHelpLinks(name, markdown);
  if (markdown.includes('](../')) throw new Error('Wiki link escapes export: ' + name);
  fs.writeFileSync(path.join(destination, name), markdown);
  pages++;
}
fs.mkdirSync(path.join(destination, 'assets'));
for (const name of assets) {
  const asset = path.join(source, 'assets', name);
  if (fs.lstatSync(asset).isSymbolicLink()) throw new Error('Symlinks are not publication inputs');
  fs.copyFileSync(asset, path.join(destination, 'assets', name));
}
fs.mkdirSync(path.join(destination, 'examples'));
const examples = ['compose.lan.yml', 'compose.lan.all.yml', 'compose.proxy-manager.all.yml', 'compose.proxy-manager.yml', 'compose.nginx.yml', 'nginx.conf'];
for (const name of examples) {
  const file = path.join(source, 'examples', name);
  if (fs.lstatSync(file).isSymbolicLink()) throw new Error('Symlinks are not publication inputs');
  fs.copyFileSync(file, path.join(destination, 'examples', name));
}
console.log(JSON.stringify({ pages, assets: 2, examples: examples.length, status: 'EXPORTED ONLY; no publication performed' }));

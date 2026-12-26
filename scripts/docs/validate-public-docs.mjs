import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const wiki = path.join(root, 'docs/public-wiki');
const files = fs.readdirSync(wiki).filter(f => f.endsWith('.md')).map(f => path.join(wiki, f));
files.push(path.join(root, 'README.md'));
const markdownCount = files.length;
const examples = ['compose.lan.yml', 'compose.lan.all.yml', 'compose.proxy-manager.all.yml', 'compose.proxy-manager.yml', 'compose.nginx.yml', 'nginx.conf'];
files.push(...examples.map(name => path.join(wiki, 'examples', name)));
const errors = [];
let links = 0;
const privatePatterns = [
  /\/Users\/[A-Za-z0-9_.-]+\//,
  /\/(?:Data\/(?:Containers|dockerprojects)|NAS)\//,
  /\b192\.168\.\d{1,3}\.\d{1,3}\b/,
  /\b10\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/,
  /\b172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}\b/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /\b(?:dckr_pat_|ghp_|github_pat_|sk-proj-)[A-Za-z0-9_]{16,}/,
  /https?:\/\/[^\s/@]+:[^\s/@]+@/,
];
for (const file of files) {
  if (fs.lstatSync(file).isSymbolicLink()) { errors.push('Symlink: ' + path.relative(root, file)); continue; }
  const content = fs.readFileSync(file, 'utf8');
  for (const pattern of privatePatterns) if (pattern.test(content)) errors.push('Private pattern: ' + path.relative(root, file));
  for (const match of content.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = match[1];
    if (/^(https?:|mailto:|#)/.test(target)) continue;
    const pathname = decodeURIComponent(target.split('#')[0]);
    let resolved = path.resolve(path.dirname(file), pathname);
    if (!path.extname(resolved) && path.dirname(file) === wiki) resolved += '.md';
    if (!resolved.startsWith(root + path.sep) || !fs.existsSync(resolved)) errors.push('Broken local link: ' + path.relative(root, file) + ' → ' + target);
    links++;
  }
  if (/\/(?:System|Core)-/.test(file)) {
    for (const required of ['RetroAchievements', 'Cloud', 'Cheats', 'Maximum players']) if (!content.includes(required)) errors.push('Missing ' + required + ': ' + path.basename(file));
  }
}
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log(JSON.stringify({ markdownFiles: markdownCount, exampleFiles: examples.length, localLinks: links, status: 'PASS', scope: 'link/field/privacy-pattern validation; not a release or gameplay audit' }));

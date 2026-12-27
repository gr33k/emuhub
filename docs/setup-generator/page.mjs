import { makePlan, setupAddress } from './generator.mjs';

const byId = id => document.getElementById(id);
const response = await fetch('./systems.json');
if (!response.ok) throw new Error('Could not load the system catalog');
const catalog = await response.json();
let proxyPassword = '';
let lastPlan = null;
let generation = 0;
let setupLink = '';
let expires = 0;
const selected = new Set(['nes', 'snes']);
const systemList = byId('systems');

function renderSystems() {
  const filter = byId('search').value.trim().toLowerCase();
  systemList.replaceChildren();
  for (const system of catalog.systems) {
    if (!system.name.toLowerCase().includes(filter) && !system.id.toLowerCase().includes(filter)) continue;
    const row = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = selected.has(system.id);
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) selected.add(system.id);
      else selected.delete(system.id);
      byId('selected-count').textContent = String(selected.size);
    });
    row.append(checkbox, document.createTextNode(system.name));
    if (system.beta) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = 'Beta';
      row.append(badge);
    }
    systemList.append(row);
  }
  byId('selected-count').textContent = String(selected.size);
}

function networkMode() {
  return document.querySelector('input[name="mode"]:checked').value;
}

function randomPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789_-';
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, byte => alphabet[byte % alphabet.length]).join('');
}

function addStep(text) {
  const li = document.createElement('li');
  li.textContent = text;
  byId('steps').append(li);
}

function showPlan(plan) {
  byId('compose').textContent = plan.compose;
  byId('env-panel').classList.toggle('hidden', !plan.needsEnv);
  byId('env').textContent = plan.needsEnv ? plan.env : '';
  byId('status').classList.remove('error');
  byId('status').textContent = plan.needsEnv ? 'Save compose.yml and .env together.' : 'Save as compose.yml in a new folder.';
  byId('steps').replaceChildren();
  addStep('Replace /mnt/games/... on the left with your full game folder paths.');
  addStep('In that folder, run docker compose up -d. Docker downloads the image automatically.');
  if (plan.mode === 'public-npm') {
    addStep(`Point ${plan.domain} DNS at your public address. Forward only TCP 80/443 to this host. Open http://localhost:81 on the Docker host and sign in with the generated proxy credentials.`);
    addStep(`In Nginx Proxy Manager create a Proxy Host for ${plan.domain}: forward to frontend port 80, enable Websockets, request a Let's Encrypt certificate, and force SSL. Do not proxy management.`);
    addStep(`Open https://${plan.domain}. Open Management only on the Docker host at http://localhost:${plan.managementPort}.`);
  } else if (plan.mode === 'lan-https') {
    addStep(`Trust config/tls/emuhub-local.crt on each client device, then open https://${plan.lanHost}:8443 and Management at https://${plan.lanHost}:3443.`);
  } else {
    addStep(`Open Admin at http://${plan.lanHost}:${plan.managementPort} and the player at http://${plan.lanHost}:${plan.frontendPort}. On another device, use your server address.`);
  }
  addStep('Once Docker starts, use Open Admin below to create your administrator account. Then run ROM Scanner.');
  byId('download').disabled = false;
  byId('open-admin').classList.remove('hidden');
  byId('expiry').textContent = setupAddress(plan) + ' · Private setup link valid until ' + new Date(expires).toLocaleTimeString() + '. Keep this tab open. Never share this link.';
  byId('warnings').replaceChildren();
  for (const warning of plan.warnings) {
    const li = document.createElement('li');
    li.textContent = warning;
    byId('warnings').append(li);
  }
}

function invalidate() {
  generation++;
  setupLink = '';
  byId('open-admin').classList.add('hidden');
  byId('download').disabled = true;
  byId('expiry').textContent = '';
  lastPlan = null;
  for (const id of ['env', 'compose', 'steps', 'warnings']) byId(id).replaceChildren();
  byId('env-panel').classList.add('hidden');
  byId('status').textContent = 'Generate Compose to see your changes.';
}
byId('settings-title').closest('section').addEventListener('input', event => {
  if (event.target.id !== 'search') invalidate();
});
byId('search').addEventListener('input', renderSystems);
byId('select-all').addEventListener('click', () => { invalidate(); for (const s of catalog.systems) selected.add(s.id); renderSystems(); });
byId('select-none').addEventListener('click', () => { invalidate(); selected.clear(); renderSystems(); });
function updateTarget() {
  const proxy = networkMode() === 'public-npm';
  byId('install-target').disabled = proxy;
  byId('remote-fields').classList.toggle('hidden', proxy || byId('install-target').value === 'local');
  byId('frontend-port').disabled = proxy;
  byId('public-fields').classList.toggle('hidden', !proxy);
  byId('port-hint').textContent = proxy ? 'Open Admin on the Docker host. Only the player uses the proxy.'
    : networkMode() === 'lan-https' ? 'These are HTTP ports. HTTPS uses 8443 for the player and 3443 for Admin.'
    : 'Keep these ports unless another app already uses them.';
}
for (const input of document.querySelectorAll('#install-target, input[name="mode"]')) input.addEventListener('change', updateTarget);
updateTarget();
byId('generate').addEventListener('click', async () => {
  invalidate();
  const current = generation;
  try {
    if (!window.isSecureContext || !crypto.subtle) throw new Error('Open the Setup Builder over HTTPS or localhost.');
    const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    expires = Date.now() + 3600000;
    const proof = 'b.' + expires + '.' + hex(crypto.getRandomValues(new Uint8Array(32)));
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(proof));
    if (current !== generation) return;
    if (networkMode() === 'public-npm' && !proxyPassword) proxyPassword = randomPassword();
    const remote = networkMode() !== 'public-npm' && byId('install-target').value === 'remote';
    const lanHost = remote ? byId('lan-host').value.trim() : 'localhost';
    if (remote && (!lanHost || /^(localhost|127\.)/i.test(lanHost))) throw new Error('Enter the private IP of your NAS or other computer.');
    lastPlan = makePlan({
      setupVerifier: hex(new Uint8Array(digest)),
      mode: networkMode(), image: byId('image').value, lanHost,
      frontendPort: byId('frontend-port').value, managementPort: byId('management-port').value,
      domain: byId('domain').value, npmEmail: byId('npm-email').value, npmPassword: proxyPassword,
      proxySubnet: byId('proxy-subnet').value, proxyIp: byId('proxy-ip').value,
      systemIds: [...selected],
    }, catalog);
    setupLink = setupAddress(lastPlan) + '/#setup=' + proof;
    showPlan(lastPlan);
  } catch (error) {
    invalidate();
    byId('status').classList.add('error');
    byId('status').textContent = error.message;
  }
});
for (const button of document.querySelectorAll('.copy')) button.addEventListener('click', async () => {
  if (!lastPlan) return;
  await navigator.clipboard.writeText(lastPlan[button.dataset.copy]);
  button.textContent = 'Copied';
  setTimeout(() => { button.textContent = 'Copy'; }, 1600);
});
byId('open-admin').addEventListener('click', () => {
  if (!setupLink || Date.now() >= expires) {
    byId('expiry').textContent = 'Link expired. Run sh emuhub.sh start in your install folder for a new link, or open Admin directly to use a setup code.';
    return;
  }
  window.open(setupLink, '_blank', 'noopener,noreferrer');
});
byId('download').addEventListener('click', () => {
  if (!lastPlan) return;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([lastPlan.compose], { type: 'text/yaml' }));
  link.download = 'compose.yml';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
});
renderSystems();

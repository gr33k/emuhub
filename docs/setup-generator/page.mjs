import { makePlan } from './generator.mjs';

const byId = id => document.getElementById(id);
const response = await fetch('./systems.json');
if (!response.ok) throw new Error('Could not load the system catalog');
const catalog = await response.json();
let proxyPassword = '';
let lastPlan = null;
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
  addStep('For the first account, open Admin, then read config/secrets/account-bootstrap.token on the Docker host as an administrator. Paste the code into the setup form and run ROM Scanner.');
  byId('warnings').replaceChildren();
  for (const warning of plan.warnings) {
    const li = document.createElement('li');
    li.textContent = warning;
    byId('warnings').append(li);
  }
}

function invalidate() {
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
for (const input of document.querySelectorAll('input[name="mode"]')) input.addEventListener('change', () => {
  byId('frontend-port').disabled = networkMode() === 'public-npm';
  byId('public-fields').classList.toggle('hidden', networkMode() !== 'public-npm');
});
byId('generate').addEventListener('click', () => {
  try {
    if (networkMode() === 'public-npm' && !proxyPassword) proxyPassword = randomPassword();
    lastPlan = makePlan({
      mode: networkMode(), image: byId('image').value, lanHost: byId('lan-host').value,
      frontendPort: byId('frontend-port').value, managementPort: byId('management-port').value,
      domain: byId('domain').value, npmEmail: byId('npm-email').value, npmPassword: proxyPassword,
      proxySubnet: byId('proxy-subnet').value, proxyIp: byId('proxy-ip').value,
      systemIds: [...selected],
    }, catalog);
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
renderSystems();

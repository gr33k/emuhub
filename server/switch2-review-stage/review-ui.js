'use strict';
const base = '/api/admin/switch2-source-media';
const status = document.getElementById('status');
const roles = document.getElementById('roles');
const identity = document.getElementById('identity');
const sourceFields = document.getElementById('sourceFields');
const input = document.getElementById('titleId');
const acquireButton = document.getElementById('acquire');
const params = new URLSearchParams(location.search);
if (/^[A-F0-9]{16}$/.test(params.get('titleId') || '')) input.value = params.get('titleId');
const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = String(text);
  if (className) node.className = className;
  return node;
};
function field(container, label, value) {
  container.append(el('dt', label), el('dd', value));
}
async function load() {
  const id = input.value.trim().toUpperCase();
  roles.replaceChildren(); sourceFields.replaceChildren(); identity.hidden = true;
  if (!/^[A-F0-9]{16}$/.test(id)) { status.textContent = 'Enter a 16-digit uppercase title ID.'; return; }
  status.textContent = 'Checking source receipt and private images…';
  const response = await fetch(`${base}/${id}/review-candidate`, { cache: 'no-store', credentials: 'same-origin' });
  const data = await response.json();
  if (!response.ok) { status.textContent = `Review unavailable: ${data.code || response.status}`; return; }
  const candidate = data.candidate;
  status.textContent = `Review-only: ${candidate.title} / ${candidate.titleId}`;
  identity.hidden = false;
  field(sourceFields, 'Verified title', candidate.title);
  field(sourceFields, 'Title ID', candidate.titleId);
  field(sourceFields, 'Exact source', candidate.sourceFile);
  field(sourceFields, 'Source stat', `${candidate.sourceStat.dev}:${candidate.sourceStat.ino} / ${candidate.sourceStat.size} bytes`);
  field(sourceFields, 'Source receipt SHA-256', candidate.sourceReceiptSha256);
  field(sourceFields, 'Prior verified NUP SHA-256', candidate.sourceDigest);
  field(sourceFields, 'Preview provenance SHA-256', candidate.previewProvenanceSha256);
  for (const [role, art] of Object.entries(candidate.roles)) {
    const card = el('article', null, 'role');
    card.append(el('h3', role));
    const frame = el('div', null, 'preview');
    const img = el('img');
    img.alt = `${candidate.title} ${role} private preview`;
    img.src = `${base}/${candidate.titleId}/role-image/${role}`;
    frame.append(img); card.append(frame);
    const meta = el('div', null, 'meta');
    for (const [key, value] of Object.entries({ Provider: art.provider,
      'Provider image ID': art.providerImageId, 'Image SHA-256': art.sha256,
      Size: `${art.width} × ${art.height} / ${art.bytes} bytes` })) {
      const p = el('p'); p.append(el('strong', `${key}: `), document.createTextNode(value)); meta.append(p);
    }
    card.append(meta);
    const published = data.publicationStatus?.[role];
    if (published === 'already-published-exact')
      card.append(el('p', 'Already published: exact image hash; no overwrite needed.', 'decision'));
    if (published === 'incumbent-conflict')
      card.append(el('p', 'Conflict: existing public image differs or is unsafe. Publication refused.', 'decision'));
    const existing = data.decisions?.[role];
    if (existing) {
      card.append(el('p', `Decision recorded: ${existing.action} by ${existing.actor}`, 'decision'));
      if (existing.action === 'approve') {
        const publish = el('button', 'Publish reviewed role', 'publish');
        publish.type = 'button';
        publish.addEventListener('click', async () => {
          publish.disabled = true;
          try {
            const res = await fetch(`${base}/${candidate.titleId}/publish-role`, {
              method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ role }),
            });
            const out = await res.json();
            if (!res.ok) throw Error(out.code || `HTTP ${res.status}`);
            await load();
            status.textContent = out.status === 'already-published-exact'
              ? `${role} already published with exact hash; no overwrite performed.`
              : `${role} published after reviewed-role checks.`;
          } catch (error) { status.textContent = `Publication refused: ${error.message}`; publish.disabled = false; }
        });
        card.append(publish);
      }
    } else {
      const reason = el('textarea'); reason.placeholder = 'Why does this role fit or not fit this exact title?';
      reason.setAttribute('aria-label', `${role} review reason`);
      const checked = el('input'); checked.type = 'checkbox';
      const checkLabel = el('label'); checkLabel.append(checked, document.createTextNode('I inspected this image for the exact title and role.'));
      const actions = el('div', null, 'actions');
      for (const action of ['approve', 'reject']) {
        const button = el('button', action === 'approve' ? 'Approve privately' : 'Reject', action === 'reject' ? 'reject' : '');
        button.type = 'button';
        button.addEventListener('click', async () => {
          if (reason.value.trim().length < 12 || (action === 'approve' && !checked.checked)) {
            status.textContent = 'A specific reason and visual confirmation are required for approval.'; return;
          }
          button.disabled = true;
          try {
            const res = await fetch(`${base}/${candidate.titleId}/role-decision`, {
              method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action, role, sha256: art.sha256,
                reason: reason.value.trim(), visualReviewed: checked.checked }),
            });
            const out = await res.json();
            if (!res.ok) throw Error(out.code || `HTTP ${res.status}`);
            status.textContent = `${role} ${action} recorded privately. No media published.`;
            await load();
          } catch (error) { status.textContent = `Decision refused: ${error.message}`; button.disabled = false; }
        });
        actions.append(button);
      }
      card.append(reason, checkLabel, actions);
    }
    roles.append(card);
  }
}
document.getElementById('lookup').addEventListener('submit', event => {
  event.preventDefault(); history.replaceState(null, '', `?titleId=${encodeURIComponent(input.value.trim().toUpperCase())}`);
  load().catch(error => { status.textContent = `Review unavailable: ${error.message}`; });
});
acquireButton.addEventListener('click', async () => {
  acquireButton.disabled = true;
  status.textContent = 'Checking exact source and ScreenScraper 296 first…';
  try {
    const id = input.value.trim().toUpperCase();
    const res = await fetch(`${base}/${id}/acquire`, {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const out = await res.json();
    if (!res.ok) throw Error(out.code || `HTTP ${res.status}`);
    await load();
    status.textContent = out.staged
      ? `Private exact-title candidates staged for ${id}; visual review required.`
      : `No exact-title images staged: ${(out.refusals || []).join(', ') || 'provider had no exact art'}.`;
  } catch (error) { status.textContent = `Acquisition refused: ${error.message}`; }
  finally { acquireButton.disabled = false; }
});
load().catch(error => { status.textContent = `Review unavailable: ${error.message}`; });

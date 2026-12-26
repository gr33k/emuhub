export function installNetplayToolbar(doc, { iconUrl, onOpen }) {
  const menu = doc.querySelector('.ejs_menu_bar');
  if (!menu) return false;
  let button = menu.querySelector('[data-emuhub-netplay]');
  if (!button) {
    button = doc.createElement('button'); button.type = 'button';
    button.className = 'ejs_menu_button'; button.dataset.emuhubNetplay = 'true';
    button.setAttribute('aria-label', 'Netplay'); button.title = 'Netplay: play with friends';
    const icon = doc.createElement('img'); icon.src = iconUrl; icon.alt = '';
    Object.assign(icon.style, { width: '26px', height: '26px', objectFit: 'contain', pointerEvents: 'none' });
    const label = doc.createElement('span'); label.className = 'ejs_menu_text'; label.textContent = 'Netplay';
    button.append(icon, label); menu.append(button);
  }
  button.onclick = event => { event.preventDefault(); event.stopPropagation(); void onOpen(); };
  return true;
}

export function confirmNetplayRestart(doc) {
  if (doc.querySelector('[data-netplay-confirm]')) return Promise.resolve(false);
  const dialog = doc.createElement('dialog'); dialog.dataset.netplayConfirm = 'true';
  dialog.setAttribute('aria-labelledby', 'netplay-confirm-title');
  Object.assign(dialog.style, { background: '#121820', color: '#e8edf3', border: '1px solid #394653', borderRadius: '6px', padding: '20px', maxWidth: '390px', font: '14px/1.5 "Trebuchet MS", sans-serif' });
  const title = doc.createElement('h2'); title.id = 'netplay-confirm-title'; title.textContent = 'Switch to Netplay?';
  Object.assign(title.style, { margin: '0 0 8px', fontSize: '18px' });
  const detail = doc.createElement('p'); detail.textContent = 'This closes your current game. Save your progress first. Your normal core stays selected for single-player.';
  const cancel = doc.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Keep playing';
  const accept = doc.createElement('button'); accept.type = 'button'; accept.textContent = 'Open Netplay';
  for (const button of [cancel, accept]) Object.assign(button.style, { padding: '8px 12px', marginRight: '8px', border: '1px solid #465563', borderRadius: '4px', color: '#e8edf3', background: '#1e2832', cursor: 'pointer' });
  Object.assign(accept.style, { background: '#efad27', color: '#18130a' });
  dialog.append(title, detail, cancel, accept); doc.body.append(dialog);
  return new Promise(resolve => {
    cancel.onclick = () => dialog.close('cancel'); accept.onclick = () => dialog.close('yes');
    dialog.addEventListener('close', () => { const accepted = dialog.returnValue === 'yes'; dialog.remove(); resolve(accepted); }, { once: true });
    dialog.showModal(); cancel.focus();
  });
}

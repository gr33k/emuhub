import { playerAvatar } from './avatar.mjs';
export function shouldAutoLaunch({ role, participantId, session, booted, starting, stopped }) {
  return role === 'guest' && Boolean(participantId && session) && !booted && !starting && !stopped;
}

export function showJoinNotice(doc, requests, decide) {
  let notice = doc.getElementById('np-join-notice');
  const request = requests[0];
  if (!request) { notice?.remove(); return; }
  if (notice?.dataset.request === request.id) return;
  notice?.remove();
  notice = doc.createElement('aside'); notice.id = 'np-join-notice'; notice.dataset.request = request.id;
  notice.setAttribute('aria-live', 'polite');
  Object.assign(notice.style, { position: 'absolute', zIndex: '25', top: '12px', right: '12px', width: '290px', maxWidth: 'calc(100% - 24px)', padding: '10px 12px', border: '1px solid #5ed5df', borderRadius: '4px', color: '#e8edf3', background: '#101820f5', font: '13px/1.4 "Trebuchet MS", sans-serif' });
  const title = doc.createElement('div'); title.textContent = `${request.name} wants to join`;
  Object.assign(title.style, { display: 'flex', alignItems: 'center', gap: '9px' }); title.prepend(playerAvatar(doc, request));
  const hint = doc.createElement('small'); hint.textContent = 'Esc or Select + Start to review'; hint.style.color = '#96aab9';
  notice.append(title);
  for (const [label, approve] of [['Allow', true], ['Deny', false]]) {
    const button = doc.createElement('button'); button.type = 'button'; button.textContent = label;
    Object.assign(button.style, { padding: '5px 12px', margin: '7px 7px 7px 0', border: '1px solid #465b65', borderRadius: '3px', color: approve ? '#101820' : '#e8edf3', background: approve ? '#5ed5df' : '#202b34' });
    button.onclick = async event => {
      event.stopPropagation();
      for (const action of notice.querySelectorAll('button')) action.disabled = true;
      try { await decide(request.id, approve); notice.remove(); }
      catch { title.textContent = 'Could not reply. Open Players to retry.'; }
    };
    notice.append(button);
  }
  notice.append(doc.createElement('br'), hint);
  doc.getElementById('game').append(notice);
}

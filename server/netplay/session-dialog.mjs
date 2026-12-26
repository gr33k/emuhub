export function confirmSessionAction(dialog, action = 'start') {
  const ending = action === 'end';
  const leaving = action === 'leave';
  dialog.querySelector('h2').textContent = ending ? 'End this room?' : leaving ? 'Leave Netplay?' : 'Start Netplay?';
  dialog.querySelector('p').textContent = ending
    ? 'All players will disconnect. Your normal single-player session is unchanged.'
    : leaving ? 'You will disconnect from this multiplayer game. Your single-player saves are unchanged.'
    : 'Switching from single-player requires a core restart. Save your progress first; this test starts a separate session.';
  dialog.querySelector('.muted').hidden = ending || leaving;
  const accept = dialog.querySelector('#accept');
  const cancel = dialog.querySelector('#cancel');
  accept.textContent = ending ? 'End room' : leaving ? 'Leave Netplay' : 'Start Netplay';
  dialog.returnValue = '';
  return new Promise(resolve => {
    const complete = () => {
      accept.onclick = cancel.onclick = null;
      resolve(dialog.returnValue === 'yes');
    };
    dialog.addEventListener('close', complete, { once: true });
    accept.onclick = () => dialog.close('yes');
    cancel.onclick = () => dialog.close('no');
    // HTML dialogs keep emulator/network callbacks running, unlike confirm().
    dialog.showModal();
    cancel.focus();
  });
}

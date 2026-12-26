document.getElementById('join').onclick = () => {
  const link = document.getElementById('host').contentDocument?.getElementById('invite')?.value;
  if (!link) { document.getElementById('error').textContent = 'Host a room first.'; return; }
  document.getElementById('error').textContent = '';
  document.getElementById('guest').src = link;
  document.getElementById('join').disabled = true;
};

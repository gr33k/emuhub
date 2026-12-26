(() => {
  const params = new URLSearchParams(window.location.search);
  const lane = (params.get('clientCoreLane') || 'web').trim().toLowerCase();
  if (lane !== 'web') return;

  const themeBackground = '/retro-paradise-backdrop.webp';
  const systemId = params.get('system') || '';
  const gameKey = params.get('game') || '';
  const safeSystem = /^[a-zA-Z0-9_.-]+$/.test(systemId) && !systemId.includes('..');
  let mode = 'theme';
  try {
    const saved = window.localStorage.getItem('emuhub.web.loader-artwork');
    if (['game', 'game-clean', 'system'].includes(saved)) mode = saved;
  } catch (_error) {}

  let layers = `url("${themeBackground}")`;
  if (safeSystem && mode !== 'theme') {
    const systemBackground = `/data/main/backgrounds/${encodeURIComponent(systemId)}.png`;
    let background = systemBackground;
    if ((mode === 'game' || mode === 'game-clean') && gameKey && gameKey.length <= 512) {
      try {
        const hint = JSON.parse(window.sessionStorage.getItem('emuhub.web.loader-launch') || 'null');
        if (hint?.systemId === systemId && hint.gameKey === gameKey && hint.hasBackground === true) {
          background = `/data/${encodeURIComponent(systemId)}/backgrounds/${encodeURIComponent(gameKey)}.png`;
        }
      } catch (_error) {}
    }
    layers = `url("${background}")${background === systemBackground ? '' : `, url("${systemBackground}")`}, url("${themeBackground}")`;
  }
  document.documentElement.style.setProperty('--emuhub-loader-wallpaper', layers);

  const style = document.createElement('style');
  style.textContent = `
    #status {
      background-color: #020611 !important;
      background-image: linear-gradient(180deg, rgba(2, 6, 17, .27), rgba(2, 6, 17, .52)), var(--emuhub-loader-wallpaper) !important;
      background-position: center !important;
      background-repeat: no-repeat !important;
      background-size: cover !important;
    }
    #status .emuhub-loader-art-wrap { position: relative; display: flex; width: min(92vw, 480px); min-height: 8rem; align-items: center; justify-content: center; }
    #status .emuhub-loader-art-wrap[hidden] { display: none; }
    #status .emuhub-loader-art-wrap::before { content: ''; position: absolute; inset: -2rem -3rem; border-radius: 999px; background: radial-gradient(ellipse at center, rgba(255, 255, 255, .28), rgba(186, 230, 253, .1) 38%, transparent 72%); filter: blur(18px); pointer-events: none; }
    #status .emuhub-loader-game-logo { position: relative; max-width: 100%; max-height: 10rem; object-fit: contain; filter: drop-shadow(0 0 18px rgba(255, 255, 255, .48)) drop-shadow(0 16px 28px rgba(0, 0, 0, .48)); }
  `;
  document.head.appendChild(style);

  document.addEventListener('DOMContentLoaded', () => {
    const brand = document.querySelector('#status .emuhub-status-logo');
    if (!brand) return;
    brand.alt = 'EmuHub';
    if (brand.getAttribute('src') === '/emuhub-logo.png') brand.src = '/retro-paradise-lockup.webp';
    if (!safeSystem || !['theme', 'game'].includes(mode)) return;

    const requested = params.getAll('launchLogo').filter((value) => {
      if (!value.startsWith('/data/') && !value.startsWith('/api/launch-art/')) return false;
      try {
        return new URL(value, window.location.origin).origin === window.location.origin;
      } catch (_error) {
        return false;
      }
    });
    const sources = [...new Set([...requested, `/data/main/logos/${encodeURIComponent(systemId)}.png`])];
    if (sources.length === 0) return;

    const wrap = document.createElement('div');
    wrap.className = 'emuhub-loader-art-wrap';
    wrap.hidden = true;
    const image = document.createElement('img');
    image.className = 'emuhub-loader-game-logo';
    image.alt = params.get('launchTitle') || 'Selected game';
    image.onload = () => { wrap.hidden = false; };
    let index = 0;
    image.onerror = () => {
      index += 1;
      if (index < sources.length) image.src = sources[index];
    };
    wrap.appendChild(image);
    brand.insertAdjacentElement('afterend', wrap);
    image.src = sources[0];
  });
})();

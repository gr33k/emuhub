'use strict';

function isNeoGeoCanaryCookieAuth({ auth, enabled, origin, requestOrigin } = {}) {
  return enabled === true
    && auth?.authSource === 'cookie'
    && auth?.user?.role === 'player'
    && Boolean(auth.user.id)
    && typeof origin === 'string'
    && origin === requestOrigin;
}

function isNeoGeoCanaryContentAllowed({
  auth, gameKey, enabled, linked, referer, fetchSite, requestOrigin,
} = {}) {
  if (!auth?.user) return false;
  if (auth.user.role === 'admin') return true;
  if (auth.user.role !== 'player' || auth.authSource !== 'cookie'
      || enabled !== true || linked !== true || gameKey !== 'mslug') return false;
  if (fetchSite && fetchSite !== 'same-origin') return false;
  if (!referer) return fetchSite === 'same-origin';
  try {
    const source = new URL(referer);
    return source.origin === requestOrigin
      && source.pathname === '/emulator-player.html'
      && source.searchParams.get('system') === 'neogeoaes'
      && source.searchParams.get('game') === 'mslug';
  } catch {
    return false;
  }
}

module.exports = { isNeoGeoCanaryContentAllowed, isNeoGeoCanaryCookieAuth };

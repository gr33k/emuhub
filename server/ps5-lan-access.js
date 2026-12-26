'use strict';

function canServePS5LanResource({ directLan, clientHeader, settings, auth, requireHeader = true }) {
  if (!directLan || settings?.allowedClients?.['ps5-native'] !== true) return false;
  if (requireHeader && String(clientHeader || '').trim().toLowerCase() !== 'ps5-native') return false;
  if (settings.ps5RequireLogin && auth?.device?.clientId !== 'ps5-native') return false;
  return true;
}

module.exports = { canServePS5LanResource };

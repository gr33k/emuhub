const SERVER_TITLES = Object.freeze({
  frontend: 'EmuHub-Web',
  management: 'EmuHub-Admin',
  'scanner-worker': 'EmuHub-Scan',
});

function titleForServerMode(mode) {
  return SERVER_TITLES[mode] || 'EmuHub-Server';
}

function applyServerProcessTitle(mode) {
  process.title = titleForServerMode(mode);
}

module.exports = { applyServerProcessTitle, titleForServerMode };

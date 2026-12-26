'use strict';

function detectBeavisArchive(zipName, files) {
  const name = String(zipName || '').toLowerCase();
  const basenames = new Set((files || []).map((file) =>
    String(file).replace(/\\/g, '/').split('/').pop().toLowerCase()
  ));

  if (/beavis.*butt.*do[\s._-]*u\b/.test(name) && basenames.has('000d0001.scr')) {
    return { gameId: 'bbdou', engine: 'illusions', method: 'beavis-content' };
  }
  if (/beavis.*butt.*virtual[\s._-]*stupidity/.test(name)
      && (basenames.has('vspr0001.vnm') || basenames.has('vspr0007.vnm'))) {
    return { gameId: 'bbvs', engine: 'bbvs', method: 'beavis-content' };
  }
  return null;
}

module.exports = { detectBeavisArchive };

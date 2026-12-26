'use strict';

function formatDreamcastTitle(title, sourceFile = '') {
  const sourceName = String(sourceFile).replace(/\\/g, '/').split('/').pop() || '';
  const disc = sourceName.match(/\(\s*disc\s+(\d+)\s+of\s+(\d+)\s*\)/i);
  const cleaned = String(title || '')
    .replace(/\s+v\d+(?:\.\d+)+(?=\s|$|\[)/gi, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!disc || /\bdisc\s+\d+\s+of\s+\d+\b/i.test(cleaned)) return cleaned;
  return `${cleaned} (Disc ${disc[1]} of ${disc[2]})`;
}

module.exports = { formatDreamcastTitle };

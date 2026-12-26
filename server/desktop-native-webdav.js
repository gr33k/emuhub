'use strict';

const fs = require('fs');
const {
  DesktopNativeSessionError,
  resolveDesktopNativeStreamPath,
} = require('./desktop-native-session');

function escapeXml(value) {
  return String(value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function encodeHref(baseHref, relativePath, directory) {
  const suffix = relativePath.split('/').filter(Boolean).map(encodeURIComponent).join('/');
  return `${baseHref}${suffix}${directory && suffix ? '/' : ''}`;
}

function makeResponse(href, name, stat) {
  const directory = stat.isDirectory();
  return `<D:response><D:href>${escapeXml(href)}</D:href><D:propstat><D:prop>`
    + `<D:displayname>${escapeXml(name)}</D:displayname>`
    + `<D:resourcetype>${directory ? '<D:collection/>' : ''}</D:resourcetype>`
    + `<D:getcontentlength>${directory ? 0 : stat.size}</D:getcontentlength>`
    + `<D:getlastmodified>${stat.mtime.toUTCString()}</D:getlastmodified>`
    + '</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>';
}

function buildDesktopNativeWebDavListing(content, relativePath, baseHref, depth = '1') {
  if (depth !== '0' && depth !== '1') {
    throw new DesktopNativeSessionError('Only shallow directory listings are supported.', 'DESKTOP_NATIVE_DEPTH_UNSUPPORTED');
  }
  const normalized = String(relativePath || '').replace(/\/$/, '');
  const target = resolveDesktopNativeStreamPath(content, normalized);
  const stat = fs.statSync(target);
  const name = normalized.split('/').filter(Boolean).at(-1) || content.filename;
  const responses = [makeResponse(encodeHref(baseHref, normalized, stat.isDirectory()), name, stat)];
  if (depth === '1' && stat.isDirectory()) {
    const entries = content.contentType === 'file' && !normalized
      ? [content.filename]
      : fs.readdirSync(target);
    if (entries.length > 10000) {
      throw new DesktopNativeSessionError('This directory contains too many entries.', 'DESKTOP_NATIVE_DIRECTORY_TOO_LARGE');
    }
    for (const entry of entries) {
      const childPath = normalized ? `${normalized}/${entry}` : entry;
      let child;
      try {
        child = resolveDesktopNativeStreamPath(content, childPath);
      } catch {
        continue;
      }
      const childStat = fs.statSync(child);
      if (!childStat.isDirectory() && !childStat.isFile()) continue;
      responses.push(makeResponse(encodeHref(baseHref, childPath, childStat.isDirectory()), entry, childStat));
    }
  }
  return `<?xml version="1.0" encoding="utf-8"?><D:multistatus xmlns:D="DAV:">${responses.join('')}</D:multistatus>`;
}

module.exports = { buildDesktopNativeWebDavListing };

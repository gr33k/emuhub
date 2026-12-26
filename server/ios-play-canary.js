'use strict';

const fs = require('node:fs');

const IOS_PLAY_BETA_SYSTEM_ID = 'ps2';
const NATIVE_BETA_SYSTEM_IDS = new Set(['ps2', 'ps3', 'xbox', 'xbox360', 'wiiu', 'vita', 'switch', 'switch2']);
const WINDOWS_ONLY_NATIVE_SYSTEM_IDS = new Set(['xbox', 'xbox360', 'wiiu', 'vita', 'switch']);
const QUALIFICATION_GATED_WINDOWS_SYSTEM_IDS = new Set(['xbox360', 'wiiu', 'vita', 'switch']);
const IOS_BROWSE_ONLY_SYSTEM_IDS = new Set(['ps3', 'xbox', 'xbox360', 'wiiu', 'vita', 'switch']);

function windowsNativeTestEnabled(systemId) {
  if (systemId === 'switch') {
    const flag = process.env.EMUHUB_WINDOWS_SWITCH_TEST_ENABLE_FILE || '/config/desktop-native/switch-test-enable.flag';
    try { return fs.readFileSync(flag, 'utf8').trim() === 'SWITCH_WINDOWS_TEST=1'; }
    catch { return false; }
  }
  if (systemId === 'xbox360') {
    const flag = process.env.EMUHUB_WINDOWS_XBOX360_TEST_ENABLE_FILE || '/config/desktop-native/xbox360-test-enable.flag';
    try { return fs.readFileSync(flag, 'utf8').trim() === 'XBOX360_WINDOWS_TEST=1'; }
    catch { return false; }
  }
  if (process.env.EMUHUB_WINDOWS_WIIU_VITA_READY === '1') return true;
  if (systemId !== 'vita' && systemId !== 'wiiu') return false;
  const flag = systemId === 'vita'
    ? process.env.EMUHUB_WINDOWS_VITA_TEST_ENABLE_FILE || '/config/desktop-native/vita-test-enable.flag'
    : process.env.EMUHUB_WINDOWS_WIIU_TEST_ENABLE_FILE || '/config/desktop-native/wiiu-test-enable.flag';
  const expected = systemId === 'vita' ? 'VITA_WINDOWS_TEST=1' : 'WIIU_WINDOWS_TEST=1';
  try {
    return fs.readFileSync(flag, 'utf8').trim() === expected;
  } catch {
    return false;
  }
}

function requestHeader(req, name) {
  if (typeof req?.get === 'function') return String(req.get(name) || '').trim().toLowerCase();
  return String(req?.headers?.[name.toLowerCase()] || '').trim().toLowerCase();
}

function isIOSPlayBetaRequest(req) {
  return requestHeader(req, 'X-EmuHub-Client') === 'ios-native'
    && requestHeader(req, 'X-EmuHub-iOS-Distribution') === 'sideload';
}

function isIOSBrowseOnlySystem(req, systemId) {
  return requestHeader(req, 'X-EmuHub-Client') === 'ios-native'
    && IOS_BROWSE_ONLY_SYSTEM_IDS.has(String(systemId || '').trim().toLowerCase());
}

function isIOSPlayBetaSystem(systemId) {
  return String(systemId || '').trim().toLowerCase() === IOS_PLAY_BETA_SYSTEM_ID;
}

function isDesktopNativeRequest(req) {
  return requestHeader(req, 'X-EmuHub-Client') === 'desktop-native'
    || /(?:^|\s)emuhubdesktop(?:windows|macos)?\//i.test(requestHeader(req, 'User-Agent'));
}

function isNativeBetaSystem(systemId) {
  return NATIVE_BETA_SYSTEM_IDS.has(String(systemId || '').trim().toLowerCase());
}

function shouldBrowseWebNativePreview(req, systemId) {
  const normalizedSystemId = String(systemId || '').trim().toLowerCase();
  // 3DS has a native catalog but no qualified Web core; keep its existing
  // native-client launch gates separate from the Web browse-only preview.
  return req?.query?.webPreview === '1'
    && (normalizedSystemId === '3ds' || normalizedSystemId === 'wii' || isNativeBetaSystem(normalizedSystemId));
}

function shouldListSystemOnWheel(req, systemId, gameCount) {
  return gameCount > 0 || shouldBrowseWebNativePreview(req, systemId);
}

function shouldExposeIOSPlayBetaSystem(req, systemId) {
  const normalizedSystemId = String(systemId || '').trim().toLowerCase();
  if (normalizedSystemId === 'switch2') {
    return requestHeader(req, 'X-EmuHub-Client') === 'ps5-native';
  }
  if (QUALIFICATION_GATED_WINDOWS_SYSTEM_IDS.has(normalizedSystemId)
    && !windowsNativeTestEnabled(normalizedSystemId)) return false;
  // PS5 and LG webOS have title-local/native PS2 providers. Keep the other
  // native beta systems under their existing distribution gates.
  if (normalizedSystemId === 'ps2'
    && ['ps5-native', 'lg-webos-native'].includes(
      requestHeader(req, 'X-EmuHub-Client'),
    )) return true;
  if (WINDOWS_ONLY_NATIVE_SYSTEM_IDS.has(normalizedSystemId)) {
    return isDesktopNativeRequest(req)
      && /\bemuhubdesktopwindows\//i.test(requestHeader(req, 'User-Agent'));
  }
  return !isNativeBetaSystem(systemId) || isIOSPlayBetaRequest(req) || isDesktopNativeRequest(req);
}

function shouldBrowsePendingWindowsNativeSystem(req, systemId) {
  const normalizedSystemId = String(systemId || '').trim().toLowerCase();
  if (normalizedSystemId === 'switch2') return true;
  if (isIOSBrowseOnlySystem(req, normalizedSystemId)) return true;
  if (normalizedSystemId === 'switch') return true;
  if (shouldExposeIOSPlayBetaSystem(req, normalizedSystemId)) return true;
  return QUALIFICATION_GATED_WINDOWS_SYSTEM_IDS.has(normalizedSystemId)
    && isDesktopNativeRequest(req)
    && /\bemuhubdesktopwindows\//i.test(requestHeader(req, 'User-Agent'));
}

module.exports = {
  IOS_PLAY_BETA_SYSTEM_ID,
  IOS_BROWSE_ONLY_SYSTEM_IDS,
  NATIVE_BETA_SYSTEM_IDS,
  isDesktopNativeRequest,
  isIOSBrowseOnlySystem,
  isIOSPlayBetaRequest,
  isIOSPlayBetaSystem,
  isNativeBetaSystem,
  shouldBrowseWebNativePreview,
  shouldListSystemOnWheel,
  shouldBrowsePendingWindowsNativeSystem,
  shouldExposeIOSPlayBetaSystem,
};

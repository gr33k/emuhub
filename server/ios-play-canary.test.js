'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  IOS_PLAY_BETA_SYSTEM_ID,
  IOS_BROWSE_ONLY_SYSTEM_IDS,
  isDesktopNativeRequest,
  isIOSBrowseOnlySystem,
  isIOSPlayBetaRequest,
  isIOSPlayBetaSystem,
  isNativeBetaSystem,
  shouldBrowseWebNativePreview,
  shouldListSystemOnWheel,
  shouldBrowsePendingWindowsNativeSystem,
  shouldExposeIOSPlayBetaSystem,
} = require('./ios-play-canary');

function request(client = '', distribution = '', userAgent = '') {
  return {
    headers: {
      'x-emuhub-client': client,
      'x-emuhub-ios-distribution': distribution,
      'user-agent': userAgent,
    },
  };
}

test('Web native previews expose browse metadata only when requested, never launch permission', () => {
  const web = request();
  const preview = { ...web, query: { webPreview: '1' } };
  for (const id of ['ps2', 'ps3', 'xbox', 'xbox360', 'wiiu', 'vita', 'switch']) {
    assert.equal(shouldBrowseWebNativePreview(web, id), false);
    assert.equal(shouldBrowseWebNativePreview(preview, id), true);
    assert.equal(shouldExposeIOSPlayBetaSystem(preview, id), false);
  }
  assert.equal(shouldBrowseWebNativePreview(web, '3ds'), false);
  assert.equal(shouldBrowseWebNativePreview(preview, '3ds'), true);
  assert.equal(isNativeBetaSystem('3ds'), false);
  assert.equal(shouldBrowseWebNativePreview(web, 'wii'), false);
  assert.equal(shouldBrowseWebNativePreview(preview, 'wii'), true);
  assert.equal(shouldExposeIOSPlayBetaSystem(web, 'wii'), true);
  assert.equal(isNativeBetaSystem('wii'), false);
  assert.equal(shouldBrowseWebNativePreview(preview, 'snes'), false);
  assert.equal(shouldListSystemOnWheel(preview, 'switch2', 0), true);
  assert.equal(shouldListSystemOnWheel(preview, '3ds', 0), true);
  assert.equal(shouldListSystemOnWheel(web, 'switch2', 0), false);
  assert.equal(shouldListSystemOnWheel(preview, 'snes', 0), false);
  assert.equal(shouldListSystemOnWheel(web, 'snes', 1), true);
});

test('Play Beta requires exact iOS-native and sideload headers', () => {
  assert.equal(isIOSPlayBetaRequest(request('ios-native', 'sideload')), true);
  assert.equal(isIOSPlayBetaRequest(request('ios-native', 'app-store')), false);
  assert.equal(isIOSPlayBetaRequest(request('ios-native', '')), false);
  assert.equal(isIOSPlayBetaRequest(request('webos-native', 'sideload')), false);
  assert.equal(isIOSPlayBetaRequest(request('', '')), false);
});

test('unready systems are browse-only on iOS without opening other clients or launch gates', () => {
  const ios = request('ios-native', 'sideload');
  const web = request('', '');
  for (const id of IOS_BROWSE_ONLY_SYSTEM_IDS) {
    assert.equal(isIOSBrowseOnlySystem(ios, id), true);
    assert.equal(shouldBrowsePendingWindowsNativeSystem(ios, id), true);
    assert.equal(isIOSBrowseOnlySystem(web, id), false);
  }
  assert.equal(isIOSBrowseOnlySystem(ios, 'ps2'), false);
  assert.equal(isIOSBrowseOnlySystem(ios, 'gamecube'), false);
  assert.equal(shouldExposeIOSPlayBetaSystem(ios, 'xbox'), false);
  assert.equal(shouldExposeIOSPlayBetaSystem(ios, 'wiiu'), false);
  assert.equal(shouldExposeIOSPlayBetaSystem(ios, 'vita'), false);
  assert.equal(shouldExposeIOSPlayBetaSystem(ios, 'switch'), false);
});

test('Play Beta identifies only the PS2 system', () => {
  assert.equal(IOS_PLAY_BETA_SYSTEM_ID, 'ps2');
  assert.equal(isIOSPlayBetaSystem('ps2'), true);
  assert.equal(isIOSPlayBetaSystem('PS2'), true);
  assert.equal(isIOSPlayBetaSystem('psx'), false);
  assert.equal(isIOSPlayBetaSystem(''), false);
});

test('native Beta identifies native-only desktop systems without widening the PS2 helper', () => {
  assert.equal(isNativeBetaSystem('ps2'), true);
  assert.equal(isNativeBetaSystem('PS3'), true);
  assert.equal(isNativeBetaSystem('Xbox'), true);
  assert.equal(isNativeBetaSystem('Xbox360'), true);
  assert.equal(isNativeBetaSystem('wiiu'), true);
  assert.equal(isNativeBetaSystem('vita'), true);
  assert.equal(isNativeBetaSystem('psx'), false);
  assert.equal(isIOSPlayBetaSystem('ps3'), false);
});

test('Xbox 360 requires its own Windows-only qualification flag', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-xbox360-canary-'));
  const flag = path.join(root, 'xbox360-test-enable.flag');
  const previousFlag = process.env.EMUHUB_WINDOWS_XBOX360_TEST_ENABLE_FILE;
  const previousCombined = process.env.EMUHUB_WINDOWS_WIIU_VITA_READY;
  process.env.EMUHUB_WINDOWS_XBOX360_TEST_ENABLE_FILE = flag;
  process.env.EMUHUB_WINDOWS_WIIU_VITA_READY = '1';
  try {
    const windows = request('desktop-native', '', 'EmuHubDesktopWindows/0.1');
    assert.equal(shouldBrowsePendingWindowsNativeSystem(windows, 'xbox360'), true);
    assert.equal(shouldExposeIOSPlayBetaSystem(windows, 'xbox360'), false);
    fs.writeFileSync(flag, 'wrong value\n');
    assert.equal(shouldExposeIOSPlayBetaSystem(windows, 'xbox360'), false);
    fs.writeFileSync(flag, 'XBOX360_WINDOWS_TEST=1\n');
    assert.equal(shouldExposeIOSPlayBetaSystem(windows, 'xbox360'), true);
    assert.equal(shouldExposeIOSPlayBetaSystem(request('', ''), 'xbox360'), false);
    assert.equal(shouldExposeIOSPlayBetaSystem(request('ios-native', 'sideload'), 'xbox360'), false);
    assert.equal(shouldExposeIOSPlayBetaSystem(request('desktop-native', '', 'EmuHubDesktopMacOS/0.1'), 'xbox360'), false);
  } finally {
    if (previousFlag === undefined) delete process.env.EMUHUB_WINDOWS_XBOX360_TEST_ENABLE_FILE;
    else process.env.EMUHUB_WINDOWS_XBOX360_TEST_ENABLE_FILE = previousFlag;
    if (previousCombined === undefined) delete process.env.EMUHUB_WINDOWS_WIIU_VITA_READY;
    else process.env.EMUHUB_WINDOWS_WIIU_VITA_READY = previousCombined;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Switch is browsable on every client while launch stays Windows-only and qualification-gated', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-switch-canary-'));
  const flag = path.join(root, 'switch-test-enable.flag');
  const previousFlag = process.env.EMUHUB_WINDOWS_SWITCH_TEST_ENABLE_FILE;
  process.env.EMUHUB_WINDOWS_SWITCH_TEST_ENABLE_FILE = flag;
  try {
    const windows = request('desktop-native', '', 'EmuHubDesktopWindows/0.1');
    assert.equal(shouldBrowsePendingWindowsNativeSystem(windows, 'switch'), true);
    assert.equal(shouldBrowsePendingWindowsNativeSystem(request('', ''), 'switch'), true);
    assert.equal(shouldBrowsePendingWindowsNativeSystem(request('ios-native', 'sideload'), 'switch'), true);
    assert.equal(shouldBrowsePendingWindowsNativeSystem(request('desktop-native', '', 'EmuHubDesktopMacOS/0.1'), 'switch'), true);
    assert.equal(shouldExposeIOSPlayBetaSystem(windows, 'switch'), false);
    fs.writeFileSync(flag, 'SWITCH_WINDOWS_TEST=1\n');
    assert.equal(shouldExposeIOSPlayBetaSystem(windows, 'switch'), true);
    assert.equal(shouldExposeIOSPlayBetaSystem(request('', ''), 'switch'), false);
    assert.equal(shouldExposeIOSPlayBetaSystem(request('ios-native', 'sideload'), 'switch'), false);
  } finally {
    if (previousFlag === undefined) delete process.env.EMUHUB_WINDOWS_SWITCH_TEST_ENABLE_FILE;
    else process.env.EMUHUB_WINDOWS_SWITCH_TEST_ENABLE_FILE = previousFlag;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('desktop native identity accepts an explicit header or desktop user agent', () => {
  assert.equal(isDesktopNativeRequest(request('desktop-native')), true);
  assert.equal(isDesktopNativeRequest(request('', '', 'Mozilla/5.0 EmuHubDesktop/0.1 WebView2')), true);
  assert.equal(isDesktopNativeRequest(request('', '', 'Mozilla/5.0 EmuHubDesktopWindows/0.1 WebView2')), true);
  assert.equal(isDesktopNativeRequest(request('', '', 'Mozilla/5.0 EmuHubDesktopMacOS/0.1 WebKit')), true);
  assert.equal(isDesktopNativeRequest(request('webos-native', '', 'Mozilla/5.0')), false);
});

test('native Beta stays hidden from ordinary web while LG sees only PS2', () => {
  assert.equal(shouldExposeIOSPlayBetaSystem(request('ios-native', 'sideload'), 'ps2'), true);
  assert.equal(shouldExposeIOSPlayBetaSystem(request('ios-native', 'sideload'), 'ps3'), true);
  assert.equal(shouldExposeIOSPlayBetaSystem(request('ios-native', 'app-store'), 'ps2'), false);
  assert.equal(shouldExposeIOSPlayBetaSystem(request('desktop-native'), 'ps3'), true);
  assert.equal(shouldExposeIOSPlayBetaSystem(request('', '', 'EmuHubDesktopWindows/0.1'), 'ps3'), true);
  assert.equal(shouldExposeIOSPlayBetaSystem(request('lg-webos-native'), 'ps2'), true);
  assert.equal(shouldExposeIOSPlayBetaSystem(request('webos-native', 'sideload'), 'ps2'), false);
  assert.equal(shouldExposeIOSPlayBetaSystem(request('webos-native', 'sideload'), 'ps3'), false);
  assert.equal(shouldExposeIOSPlayBetaSystem(request('', ''), 'ps2'), false);
  assert.equal(shouldExposeIOSPlayBetaSystem(request('', ''), 'ps3'), false);
  assert.equal(shouldExposeIOSPlayBetaSystem(request('', ''), 'xbox'), false);
  assert.equal(shouldExposeIOSPlayBetaSystem(request('ios-native', 'sideload'), 'xbox'), false);
  assert.equal(shouldExposeIOSPlayBetaSystem(request('desktop-native', '', 'EmuHubDesktopMacOS/0.1'), 'xbox'), false);
  assert.equal(shouldExposeIOSPlayBetaSystem(request('desktop-native', '', 'EmuHubDesktopWindows/0.1'), 'xbox'), true);
  for (const systemId of ['wiiu', 'vita']) {
    assert.equal(shouldExposeIOSPlayBetaSystem(request('', ''), systemId), false);
    assert.equal(shouldExposeIOSPlayBetaSystem(request('ios-native', 'sideload'), systemId), false);
    assert.equal(shouldExposeIOSPlayBetaSystem(request('desktop-native', '', 'EmuHubDesktopMacOS/0.1'), systemId), false);
    assert.equal(shouldExposeIOSPlayBetaSystem(request('desktop-native', '', 'EmuHubDesktopWindows/0.1'), systemId), false);
  }
  assert.equal(shouldExposeIOSPlayBetaSystem(request('', ''), 'psx'), true);
});

test('PS5 native identity can read PS2 launch settings without opening other beta systems', () => {
  const ps5 = request('ps5-native');
  assert.equal(shouldExposeIOSPlayBetaSystem(ps5, 'ps2'), true);
  assert.equal(shouldExposeIOSPlayBetaSystem(ps5, 'PS2'), true);
  for (const systemId of ['ps3', 'xbox', 'xbox360', 'wiiu', 'vita', 'switch']) {
    assert.equal(shouldExposeIOSPlayBetaSystem(ps5, systemId), false);
  }
  assert.equal(shouldExposeIOSPlayBetaSystem(request('lg-webos-native'), 'ps2'), true);
  assert.equal(shouldExposeIOSPlayBetaSystem(request('webos-native'), 'ps2'), false);
});

test('new native systems require explicit Windows qualification flag', () => {
  const previous = process.env.EMUHUB_WINDOWS_WIIU_VITA_READY;
  process.env.EMUHUB_WINDOWS_WIIU_VITA_READY = '1';
  try {
    for (const systemId of ['wiiu', 'vita']) {
      assert.equal(shouldExposeIOSPlayBetaSystem(request('desktop-native', '', 'EmuHubDesktopWindows/0.1'), systemId), true);
      assert.equal(shouldExposeIOSPlayBetaSystem(request('desktop-native', '', 'EmuHubDesktopMacOS/0.1'), systemId), false);
      assert.equal(shouldExposeIOSPlayBetaSystem(request('ios-native', 'sideload'), systemId), false);
      assert.equal(shouldExposeIOSPlayBetaSystem(request('', ''), systemId), false);
    }
  } finally {
    if (previous === undefined) delete process.env.EMUHUB_WINDOWS_WIIU_VITA_READY;
    else process.env.EMUHUB_WINDOWS_WIIU_VITA_READY = previous;
  }
});

test('private Vita test flag enables Windows Vita without exposing Wii U or other clients', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-vita-canary-'));
  const flag = path.join(root, 'vita-test-enable.flag');
  const previousFlag = process.env.EMUHUB_WINDOWS_VITA_TEST_ENABLE_FILE;
  const previousCombined = process.env.EMUHUB_WINDOWS_WIIU_VITA_READY;
  process.env.EMUHUB_WINDOWS_VITA_TEST_ENABLE_FILE = flag;
  delete process.env.EMUHUB_WINDOWS_WIIU_VITA_READY;
  try {
    const windows = request('desktop-native', '', 'EmuHubDesktopWindows/0.1');
    assert.equal(shouldExposeIOSPlayBetaSystem(windows, 'vita'), false);
    fs.writeFileSync(flag, 'wrong value\n');
    assert.equal(shouldExposeIOSPlayBetaSystem(windows, 'vita'), false);
    fs.writeFileSync(flag, 'VITA_WINDOWS_TEST=1\n');
    assert.equal(shouldExposeIOSPlayBetaSystem(windows, 'vita'), true);
    assert.equal(shouldExposeIOSPlayBetaSystem(windows, 'wiiu'), false);
    assert.equal(shouldExposeIOSPlayBetaSystem(request('', ''), 'vita'), false);
    assert.equal(shouldExposeIOSPlayBetaSystem(request('ios-native', 'sideload'), 'vita'), false);
    fs.unlinkSync(flag);
    assert.equal(shouldExposeIOSPlayBetaSystem(windows, 'vita'), false);
  } finally {
    if (previousFlag === undefined) delete process.env.EMUHUB_WINDOWS_VITA_TEST_ENABLE_FILE;
    else process.env.EMUHUB_WINDOWS_VITA_TEST_ENABLE_FILE = previousFlag;
    if (previousCombined === undefined) delete process.env.EMUHUB_WINDOWS_WIIU_VITA_READY;
    else process.env.EMUHUB_WINDOWS_WIIU_VITA_READY = previousCombined;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('private Wii U test flag enables only Windows Wii U during an isolated replay', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-wiiu-canary-'));
  const flag = path.join(root, 'wiiu-test-enable.flag');
  const previousFlag = process.env.EMUHUB_WINDOWS_WIIU_TEST_ENABLE_FILE;
  const previousCombined = process.env.EMUHUB_WINDOWS_WIIU_VITA_READY;
  process.env.EMUHUB_WINDOWS_WIIU_TEST_ENABLE_FILE = flag;
  delete process.env.EMUHUB_WINDOWS_WIIU_VITA_READY;
  try {
    const windows = request('desktop-native', '', 'EmuHubDesktopWindows/0.1');
    assert.equal(shouldExposeIOSPlayBetaSystem(windows, 'wiiu'), false);
    fs.writeFileSync(flag, 'VITA_WINDOWS_TEST=1\n');
    assert.equal(shouldExposeIOSPlayBetaSystem(windows, 'wiiu'), false);
    fs.writeFileSync(flag, 'WIIU_WINDOWS_TEST=1\n');
    assert.equal(shouldExposeIOSPlayBetaSystem(windows, 'wiiu'), true);
    assert.equal(shouldExposeIOSPlayBetaSystem(windows, 'vita'), false);
    assert.equal(shouldExposeIOSPlayBetaSystem(request('desktop-native', '', 'EmuHubDesktopMacOS/0.1'), 'wiiu'), false);
    assert.equal(shouldExposeIOSPlayBetaSystem(request('ios-native', 'sideload'), 'wiiu'), false);
    fs.unlinkSync(flag);
    assert.equal(shouldExposeIOSPlayBetaSystem(windows, 'wiiu'), false);
  } finally {
    if (previousFlag === undefined) delete process.env.EMUHUB_WINDOWS_WIIU_TEST_ENABLE_FILE;
    else process.env.EMUHUB_WINDOWS_WIIU_TEST_ENABLE_FILE = previousFlag;
    if (previousCombined === undefined) delete process.env.EMUHUB_WINDOWS_WIIU_VITA_READY;
    else process.env.EMUHUB_WINDOWS_WIIU_VITA_READY = previousCombined;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('pending Wii U and Vita browse on Windows while launches stay gated', () => {
  const previous = process.env.EMUHUB_WINDOWS_WIIU_VITA_READY;
  delete process.env.EMUHUB_WINDOWS_WIIU_VITA_READY;
  try {
    const windows = request('desktop-native', '', 'EmuHubDesktopWindows/0.1');
    const mac = request('desktop-native', '', 'EmuHubDesktopMacOS/0.1');
    for (const systemId of ['wiiu', 'vita']) {
      assert.equal(shouldBrowsePendingWindowsNativeSystem(windows, systemId), true);
      assert.equal(shouldExposeIOSPlayBetaSystem(windows, systemId), false);
      assert.equal(shouldBrowsePendingWindowsNativeSystem(mac, systemId), false);
      assert.equal(shouldBrowsePendingWindowsNativeSystem(request('', ''), systemId), false);
    }
    assert.equal(shouldBrowsePendingWindowsNativeSystem(windows, 'xbox'), true);
  } finally {
    if (previous === undefined) delete process.env.EMUHUB_WINDOWS_WIIU_VITA_READY;
    else process.env.EMUHUB_WINDOWS_WIIU_VITA_READY = previous;
  }
});

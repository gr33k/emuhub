const assert = require('node:assert/strict');
const test = require('node:test');

const {
  REMOTE_CONTROL_CONTRACT_VERSION,
  REMOTE_CONTROL_SYSTEM_IDS,
  getRemoteControlProfile,
} = require('./remote-control-profiles');

test('publishes a complete versioned control contract for every supported client system', () => {
  assert.equal(REMOTE_CONTROL_SYSTEM_IDS.length, 70);
  assert.equal(new Set(REMOTE_CONTROL_SYSTEM_IDS).size, 70);
  assert.equal(getRemoteControlProfile('supergrafx').layoutFamily, 'pce');
  for (const systemId of REMOTE_CONTROL_SYSTEM_IDS) {
    const profile = getRemoteControlProfile(systemId);
    assert.equal(profile.contractVersion, REMOTE_CONTROL_CONTRACT_VERSION, systemId);
    assert.notEqual(profile.layoutFamily, 'generic', systemId);
    if (systemId !== 'tamagotchi') {
      assert.ok(profile.buttons.includes('up'), systemId);
      assert.ok(profile.buttons.includes('down'), systemId);
      assert.ok(profile.buttons.includes('left'), systemId);
      assert.ok(profile.buttons.includes('right'), systemId);
    }
    assert.equal(new Set(profile.buttons).size, profile.buttons.length, systemId);
    assert.deepEqual(
      profile.analogSticks,
      Object.entries(profile.stickModes).filter(([, mode]) => mode === 'analog').map(([stick]) => stick),
      systemId,
    );
  }
});

test('normalizes mixed-case system ids before selecting a controller family', () => {
  assert.equal(getRemoteControlProfile('N64').layoutFamily, 'n64');
  assert.equal(getRemoteControlProfile('segaCD').layoutFamily, 'sega-six');
  assert.equal(getRemoteControlProfile('neoCD').layoutFamily, 'neo-geo-four');
  assert.equal(getRemoteControlProfile('ps2').layoutFamily, 'playstation');
  assert.equal(getRemoteControlProfile('segaGG').orientationHint, 'portrait');
});

test('keeps arcade and dpad-only sticks digital while analog cores stay radial', () => {
  assert.deepEqual(getRemoteControlProfile('arcade').stickModes, { left: 'digital8' });
  assert.deepEqual(getRemoteControlProfile('nes').stickModes, { left: 'digital8' });
  assert.deepEqual(getRemoteControlProfile('n64').stickModes, { left: 'analog', right: 'analog' });
  assert.deepEqual(getRemoteControlProfile('atari5200').stickModes, { left: 'analog' });
  assert.deepEqual(getRemoteControlProfile('vectrex').stickModes, { left: 'analog' });
});

test('publishes arcade coin and player-start controls', () => {
  const arcade = getRemoteControlProfile('arcade');
  assert.ok(arcade.buttons.includes('select'), 'Arcade COIN maps to RetroPad Select');
  assert.ok(arcade.buttons.includes('start'), 'Arcade 1P START maps to RetroPad Start');
});

test('PS2 exposes the complete DualShock control contract', () => {
  const profile = getRemoteControlProfile('ps2');
  assert.deepEqual(profile.stickModes, { left: 'analog', right: 'analog' });
  for (const button of ['a', 'b', 'x', 'y', 'l1', 'r1', 'l2', 'r2', 'l3', 'r3', 'start', 'select']) {
    assert.ok(profile.buttons.includes(button), `PS2 ${button}`);
  }
});

test('PS3 inherits the complete dual-analog PlayStation contract', () => {
  const profile = getRemoteControlProfile('ps3');
  assert.equal(profile.layoutFamily, 'playstation');
  assert.deepEqual(profile.stickModes, { left: 'analog', right: 'analog' });
  for (const button of ['a', 'b', 'x', 'y', 'l1', 'r1', 'l2', 'r2', 'l3', 'r3', 'start', 'select']) {
    assert.ok(profile.buttons.includes(button), `PS3 ${button}`);
  }
});

test('uses original-console face assignments for special layouts', () => {
  const n64 = getRemoteControlProfile('n64');
  assert.ok(n64.buttons.includes('b'), 'N64 A maps to RetroPad B');
  assert.ok(n64.buttons.includes('y'), 'N64 B maps to RetroPad Y');
  assert.ok(!n64.buttons.includes('a'), 'N64 C-right is an axis, not RetroPad A');

  const threeDO = getRemoteControlProfile('3do');
  for (const binding of ['y', 'b', 'a', 'select', 'x', 'l1']) {
    assert.ok(threeDO.buttons.includes(binding), `3DO ${binding}`);
  }

  assert.deepEqual(
    getRemoteControlProfile('pokemini').buttons,
    ['up', 'down', 'left', 'right', 'a', 'b', 'l1', 'r1', 'select'],
  );
  assert.deepEqual(
    getRemoteControlProfile('ngp').buttons,
    ['up', 'down', 'left', 'right', 'a', 'b', 'start'],
  );
  assert.deepEqual(
    getRemoteControlProfile('lynx').buttons,
    ['up', 'down', 'left', 'right', 'a', 'b', 'l1', 'r1', 'start'],
  );
  assert.deepEqual(getRemoteControlProfile('tamagotchi').buttons, ['a', 'b', 'y']);
  assert.deepEqual(
    getRemoteControlProfile('cdi').buttons,
    ['up', 'down', 'left', 'right', 'a', 'b', 'y', 'select', 'start'],
  );
});

test('publishes the machine-specific keys shown on computer joystick decks', () => {
  for (const binding of ['a', 'b', 'y']) {
    assert.ok(getRemoteControlProfile('dos').buttons.includes(binding), `DOS ${binding}`);
  }
  assert.ok(getRemoteControlProfile('scummvm').buttons.includes('keyboard_escape'));
  assert.ok(getRemoteControlProfile('msx').buttons.includes('keyboard_space'));
  assert.ok(getRemoteControlProfile('amiga').buttons.includes('keyboard_alt'));
  assert.ok(getRemoteControlProfile('c64').buttons.includes('keyboard_enter'));
});

test('ScummVM publishes mouse actions and an analog cursor stick', () => {
  const profile = getRemoteControlProfile('scummvm');
  assert.equal(profile.profile, 'pointer_required');
  assert.deepEqual(profile.stickModes, { left: 'analog' });
  assert.deepEqual(profile.analogSticks, ['left']);
  assert.ok(profile.buttons.includes('primary'));
  assert.ok(profile.buttons.includes('secondary'));
  assert.ok(!profile.buttons.includes('a'));
  assert.ok(!profile.buttons.includes('b'));
  assert.equal(profile.flags.pointerPrimary, true);
  assert.equal(profile.flags.pointerRelative, true);
});

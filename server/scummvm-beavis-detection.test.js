'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { detectBeavisArchive } = require('./scummvm-beavis-detection');

test('Do U uses the Illusions ID only with its game file', () => {
  assert.deepEqual(
    detectBeavisArchive('Beavis and Butt-head Do U (Windows).zip', ['RESOURCE/000D0001.SCR']),
    { gameId: 'bbdou', engine: 'illusions', method: 'beavis-content' },
  );
  assert.equal(detectBeavisArchive('Beavis and Butt-head Do U.zip', ['BEAVIS.EXE']), null);
});

test('Virtual Stupidity keeps its distinct BBVS ID', () => {
  assert.deepEqual(
    detectBeavisArchive('Beavis and Butt-head in Virtual Stupidity.zip', ['VNM/VSPR0001.VNM']),
    { gameId: 'bbvs', engine: 'bbvs', method: 'beavis-content' },
  );
  assert.equal(detectBeavisArchive('Other Game.zip', ['RESOURCE/000D0001.SCR']), null);
});

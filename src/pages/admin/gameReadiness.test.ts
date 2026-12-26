import { expect, it } from 'vitest';
import { catalogReadinessRows, switch2ReadinessRows } from './gameReadiness';

it('uses ScummVM audit rather than ZIP extension as preparation proof', () => {
  const catalog = { items: { good: { title: 'Good', source_file: 'Good.zip' }, unknown: { title: 'Unknown', source_file: 'Unknown.zip' } } };
  const rows = catalogReadinessRows('scummvm', catalog, {
    scummvm: { compatibility: { Good: { status: 'compatible' } } },
  });
  expect(rows.find(row => row.key === 'good')?.preparation.label).toBe('Audit compatible');
  expect(rows.find(row => row.key === 'good')?.launch.label).toBe('Gameplay untested');
  expect(rows.find(row => row.key === 'unknown')?.preparation.label).toBe('Audit needed');
  expect(rows.find(row => row.key === 'unknown')?.launch.label).toBe('Not tested');
});

it('keeps 3DS preparation separate from gameplay qualification', () => {
  const catalog = { items: { ready: { source_file: 'Ready.3ds' }, cia: { source_file: 'Package.cia' } } };
  const rows = catalogReadinessRows('3ds', catalog, { threeDS: [
    { gameKey: 'ready', state: 'converted' },
    { gameKey: 'cia', state: 'unsupported' },
  ] });
  expect(rows.find(row => row.key === 'ready')?.preparation.label).toBe('Prepared');
  expect(rows.find(row => row.key === 'ready')?.launch.label).toBe('Gameplay untested');
  expect(rows.find(row => row.key === 'cia')?.launch.label).toBe('Not qualified');
});

it('does not grant Switch gameplay from a source preflight', () => {
  const catalog = { items: { key: { source_file: 'Game.nsp' } } };
  expect(catalogReadinessRows('switch', catalog)[0].preparation.label).toBe('Source unchecked');
  const rows = catalogReadinessRows('switch', catalog, { switchPreflight: [{ gameKey: 'key', status: 'NAS_NAMES_PRESENT' }] });
  expect(rows[0].preparation.label).toBe('Source check passed');
  expect(rows[0].launch.label).toBe('Gameplay untested');
});

it('explains a failed Switch preflight without exposing its internal status code', () => {
  const catalog = { items: { key: { source_file: 'Game.nsp' } } };
  const [row] = catalogReadinessRows('switch', catalog, { switchPreflight: [{ gameKey: 'key', status: 'MISSING_TITLE_KEYS' }] });
  expect(row.preparation.label).toBe('Needs action');
  expect(row.preparation.detail).toContain('BIOS Manager');
  expect(row.preparation.detail).not.toContain('MISSING_TITLE_KEYS');
  expect(row.launch.label).toBe('Not qualified');
});

it('indexes root Switch 2 NUPs without claiming native gameplay', () => {
  const sources = [
    'Super Mario Bros Wonders Switch 2 Edition [010015100B514000].nup',
    'The Legend of Zelda Ocarina of Time [0400486024DEC000][v131072].nup',
    'Yoshi and the Mysterious Book [0400245021D2C000].nup',
  ];
  const rows = switch2ReadinessRows(sources.map(sourceFile => ({
    sourceFile, title: sourceFile.replace(/\.nup$/i, ''), titleId: sourceFile.match(/\[([0-9A-F]{16})\]/)?.[1], sourceValidation: { state: 'valid' }, preparation: 'nup-only', launch: 'not-launchable',
  })));
  expect(rows.map(row => row.source).sort()).toEqual(sources.sort());
  expect(rows.every(row => row.preparation.label === 'Direct NUP' && row.launch.label === 'Native launch unverified')).toBe(true);
  expect(rows.every(row => row.preparation.tone === 'green')).toBe(true);
});

it('does not mark an unidentifiable NUP ready', () => {
  const [row] = switch2ReadinessRows([{ sourceFile: 'Unknown.nup', title: 'Unknown', preparation: 'nup-only', launch: 'not-launchable' }]);
  expect(row.preparation.label).toBe('Check package');
  expect(row.preparation.tone).toBe('red');
});

it('rejects a malformed NUP even when its filename has a valid title ID', () => {
  const [row] = switch2ReadinessRows([{ sourceFile: 'Bad [010015100B514000].nup', title: 'Bad',
    titleId: '010015100B514000', sourceValidation: { state: 'invalid', reason: 'NUP_TOC_BOUNDS_INVALID' },
    preparation: 'nup-only', launch: 'not-launchable' }]);
  expect(row.preparation.label).toBe('Check package');
  expect(row.preparation.detail).toContain('malformed');
});

it('keeps duplicate Switch 2 IDs out of ready preparation', () => {
  const [row] = switch2ReadinessRows([{ sourceFile: 'Duplicate [010015100B514000].nup', title: 'Duplicate',
    titleId: '010015100B514000', duplicateTitleId: true, preparation: 'nup-only', launch: 'not-launchable' }]);
  expect(row.preparation.label).toBe('Duplicate ID');
  expect(row.preparation.tone).toBe('red');
});

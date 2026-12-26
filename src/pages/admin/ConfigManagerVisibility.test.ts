import { expect, it } from 'vitest';
import { visibleConfigSystems, visibleConfigSystemId } from './ConfigManager';

it('shows one Neo Geo cartridge system while retaining Neo Geo CD', () => {
  expect(visibleConfigSystems([
    { id: 'neogeo', name: 'Neo Geo MVS' },
    { id: 'neogeoaes', name: 'Neo Geo AES' },
    { id: 'neocd', name: 'Neo Geo CD' },
  ])).toEqual([
    { id: 'neogeoaes', name: 'Neo Geo AES' },
    { id: 'neocd', name: 'Neo Geo CD' },
  ]);
  expect(visibleConfigSystemId('neogeo')).toBe('neogeoaes');
  expect(visibleConfigSystemId('psp')).toBe('psp');
});

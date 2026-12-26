import { expect, it } from 'vitest';
import { mergeLegacyNeoGeoStorage } from './neoGeoStorageSummary';

it('shows one cartridge storage entry without losing legacy MVS bytes', () => {
  const source = { neogeo: 25, neogeoaes: 40, neocd: 10 };
  const visible = mergeLegacyNeoGeoStorage(source);
  expect(visible).toEqual({ neogeoaes: 65, neocd: 10 });
  expect(Object.values(visible).reduce((sum, size) => sum + size, 0)).toBe(75);
  expect(source.neogeo).toBe(25);
});

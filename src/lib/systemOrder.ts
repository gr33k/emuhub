export type SystemSortMode = 'manufacturer_year' | 'alphabetical' | 'manufacturer_alpha' | 'release_year';

export const DEFAULT_SYSTEM_SORT_MODE: SystemSortMode = 'manufacturer_year';

export function normalizeSystemSortMode(value: string | undefined): SystemSortMode {
  if (value === 'alpha') return 'alphabetical';
  if (value === 'manufacturer') return 'manufacturer_alpha';
  if (value === 'alphabetical' || value === 'manufacturer_alpha' || value === 'release_year') return value;
  return DEFAULT_SYSTEM_SORT_MODE;
}

type OrderedSystem = {
  id: string;
  name: string;
  orderIndex?: Partial<Record<SystemSortMode, number>>;
};

const pin = (id: string) => id === 'favorites' ? 0 : id === 'arcade' ? 1 : 2;

export function sortSystemList<T extends OrderedSystem>(systems: T[], requestedMode: string | undefined): T[] {
  const mode = normalizeSystemSortMode(requestedMode);
  const hasRanks = systems.every((system) => pin(system.id) < 2 || Number.isFinite(system.orderIndex?.[mode]));
  return [...systems].sort((a, b) => {
    const pinned = pin(a.id) - pin(b.id);
    if (pinned) return pinned;
    if (pin(a.id) < 2) return 0;
    if (hasRanks) {
      const rank = (a.orderIndex?.[mode] ?? 0) - (b.orderIndex?.[mode] ?? 0);
      if (rank) return rank;
    }
    return a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true }) || a.id.localeCompare(b.id, 'en');
  });
}

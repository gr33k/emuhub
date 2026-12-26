import PlatformIcon from '@/components/PlatformIcon';
import { PLATFORM_ICONS } from '@/config/platformIcons';

const ICON_IDS = Object.keys(PLATFORM_ICONS).filter(id => id !== 'ps2-disc');
const ICON_INDEX = new Map(ICON_IDS.map((id, index) => [id, index]));
const INDIVIDUAL_ICON_IDS = new Set([
  'odyssey2', 'segaMD', 'pce', 'pcecd', 'segaCD', 'snes', 'nes', 'quake', 'quake2',
]);
const COLUMNS = 11;
const TILE_SIZE = 16;

export default function AdminPlatformIcon({ systemId, className = 'h-4 w-4' }: { systemId: string; className?: string }) {
  const index = ICON_INDEX.get(systemId);
  if (index === undefined || INDIVIDUAL_ICON_IDS.has(systemId)) {
    return <PlatformIcon systemId={systemId} className={className} />;
  }

  return (
    <span
      role="img"
      aria-label={systemId}
      className={`${className} inline-block shrink-0`}
      style={{
        backgroundImage: `url("/admin-assets/platform-icons-atlas.png?v=${ICON_IDS.length}")`,
        backgroundSize: `${COLUMNS * TILE_SIZE}px ${Math.ceil(ICON_IDS.length / COLUMNS) * TILE_SIZE}px`,
        backgroundPosition: `-${(index % COLUMNS) * TILE_SIZE}px -${Math.floor(index / COLUMNS) * TILE_SIZE}px`,
        backgroundRepeat: 'no-repeat',
      }}
    />
  );
}

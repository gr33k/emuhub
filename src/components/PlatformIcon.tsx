import { useState } from 'react';
import { PLATFORM_ICONS } from '@/config/platformIcons';

interface PlatformIconProps {
  systemId: string;
  className?: string;
  loading?: 'eager' | 'lazy';
}

export default function PlatformIcon({ systemId, className = 'w-4 h-4', loading = 'eager' }: PlatformIconProps) {
  const primarySrc = PLATFORM_ICONS[systemId];
  const [loadState, setLoadState] = useState<{ systemId: string; stage: 'primary' | 'bundled' | 'failed' }>({ systemId, stage: 'primary' });
  const stage = loadState.systemId === systemId ? loadState.stage : 'primary';
  const bundledSrc = `/default-theme/icons/${systemId}.png`;
  if (!primarySrc || stage === 'failed') return null;
  return (
    <span className={`${className} inline-flex shrink-0 items-center justify-center align-middle overflow-hidden`}>
      <img
        src={stage === 'bundled' ? bundledSrc : primarySrc}
        alt={systemId}
        className="block max-h-full max-w-full object-contain"
        style={systemId === 'quake' || systemId === 'quake2' ? {
          filter: `brightness(${systemId === 'quake2' ? 2.8 : 1.8}) drop-shadow(0 0 0.35px #e7c99b)`,
        } : undefined}
        loading={loading}
        decoding="async"
        onError={() => setLoadState({
          systemId,
          stage: stage === 'primary' && primarySrc !== bundledSrc ? 'bundled' : 'failed',
        })}
      />
    </span>
  );
}

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type LogoReadabilityHaloProps = {
  children: ReactNode;
  className?: string;
  compact?: boolean;
};

export function LogoReadabilityHalo({ children, className, compact = false }: LogoReadabilityHaloProps) {
  return (
    <span
      className={cn('relative flex shrink-0 items-center justify-center overflow-visible', className)}
      data-logo-readability-halo={compact ? 'compact' : 'launch'}
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute rounded-[999px] bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.78)_0%,rgba(255,255,255,0.48)_20%,rgba(147,197,253,0.28)_40%,rgba(59,130,246,0.17)_55%,rgba(255,255,255,0.07)_70%,rgba(255,255,255,0)_88%)]',
          compact
            ? '-inset-x-4 -inset-y-3 blur-[13px]'
            : 'inset-x-[-18%] inset-y-[-8%] blur-[48px]',
        )}
      />
      {children}
    </span>
  );
}

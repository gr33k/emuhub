import type { ReactNode } from 'react';

export type HelpGlyphName = 'pad' | 'keyboard' | 'game' | 'player' | 'about' | 'manual' | 'rights' | 'back' | 'external';

export function HelpGlyph({ kind }: { kind: HelpGlyphName }) {
  const shapes = {
    pad: <>
      <path d="M6 7h12v2h2v2h1v7h-4v-2H7v2H3v-7h1V9h2z" />
      <path d="M8 11v5M6 13h4" /><path d="M16 11h1v1h-1zM18 13h1v1h-1z" />
    </>,
    keyboard: <>
      <path d="M3 6h18v12H3zM6 9h2v2H6zM11 9h2v2h-2zM16 9h2v2h-2zM6 14h12v2H6z" />
    </>,
    game: <>
      <path d="M3 4h18v13H3zM6 7h12v7H6zM12 17v3M8 20h8" />
      <path d="M10 9v3M14 9v3" />
    </>,
    player: <>
      <path d="M5 3h14v18H5zM8 6h8v7H8zM7 18v-2h2v-1h6v1h2v2z" />
      <path d="M10 9h4M9 20h6" />
    </>,
    about: <>
      <path d="M7 4h10v2h2v12h-2v2H7v-2H5V6h2zM3 9h2M3 15h2M19 9h2M19 15h2" />
      <path d="M11 8h2v2h-2zM11 12h2v5h-2z" />
    </>,
    manual: <>
      <path d="M3 5h8v14H3zM13 5h8v14h-8zM11 7h2v12h-2zM5 9h4M5 12h4M15 9h4M15 12h4" />
    </>,
    rights: <>
      <path d="M12 2l8 3v7c0 5-3 8-8 10-5-2-8-5-8-10V5zM8 12l3 3 5-6" />
    </>,
    back: <path d="M11 4L3 12l8 8M4 12h17" />,
    external: <path d="M8 5h11v11M19 5L7 17M17 17v3H4V7h3" />,
  } satisfies Record<HelpGlyphName, ReactNode>;

  return <svg data-help-glyph={kind} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.5" strokeLinecap="square" strokeLinejoin="miter" shapeRendering="crispEdges" aria-hidden="true">
    {shapes[kind]}
  </svg>;
}

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

const source = readFileSync(resolve(process.cwd(), 'src/pages/GameWheel.tsx'), 'utf8');

it('keeps the Web empty-native panel to a single NATIVE status', () => {
  const panel = source.match(/\{emptyWebNativeWheel && \([\s\S]*?<\/section>\s*\)\}/)?.[0];
  expect(panel).toBeDefined();
  expect(panel).toMatch(/<span[^>]*>\s*NATIVE\s*<\/span>/);
  expect(panel).not.toMatch(/BETA|releaseStatus/);
});

it('does not mount the game video player for an empty Web native-only wheel', () => {
  const player = source.match(/\{!emptyWebNativeWheel && <VideoPlayer[\s\S]*?\/>\}/)?.[0];
  expect(player).toBeDefined();
  expect(player).toContain('src={activeVideoSrc}');
  expect(source).toContain('{emptyWebNativeWheel && (');
});

it('retains the dark lower-right native-client notice', () => {
  const start = source.indexOf("toast.info('Native client required'");
  const end = source.indexOf("if (systemId === 'switch'", start);
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  const notice = source.slice(start, end);
  expect(notice).toContain("position: 'bottom-right'");
  expect(notice).toContain("background: '#090909'");
  expect(notice).toContain("color: '#fff'");
  expect(notice).toContain("border: '1px solid #3f3f46'");
});

it('keeps the Web logo fixed with a small Back link and system-wheel utility controls', () => {
  const start = source.indexOf('<div className="web-ps5-header web-ps5-game-header">');
  const end = source.indexOf('{webOsClient && nativeLaunchArt', start);
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  const header = source.slice(start, end);
  expect(header).toContain('aria-label="Back to systems"');
  expect(header).toContain('className="web-ps5-back-link">Back</button>');
  expect(header).toContain('<AccountButton />');
  expect(header).toContain('<NetplayButton');
  expect(header).toContain('{favoriteButton}');
  expect(header).toContain('aria-label="Help & About"');
  expect(header).toContain('aria-label="Toggle fullscreen"');
  expect(header).not.toContain('web-ps5-back-pill');
});

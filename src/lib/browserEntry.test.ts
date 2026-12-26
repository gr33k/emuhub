import { afterEach, describe, expect, it } from 'vitest';
import { claimBrowserEntry } from './browserEntry';

afterEach(() => { document.body.innerHTML = ''; });

describe('claimBrowserEntry', () => {
  it('does not mount an older entry imported by a lazy chunk', () => {
    document.body.innerHTML = '<div id="root"></div><script type="module" src="/assets/index-current.js"></script>';
    expect(claimBrowserEntry(document, `${location.origin}/assets/index-older.js`)).toBeNull();
    expect(document.getElementById('root')).not.toHaveAttribute('data-emuhub-mounted');
  });

  it('claims the document entry once, including a Vite development query suffix', () => {
    document.body.innerHTML = '<div id="root"></div><script type="module" src="/src/main.tsx"></script>';
    const root = document.getElementById('root');
    expect(claimBrowserEntry(document, `${location.origin}/src/main.tsx?t=123`)).toBe(root);
    expect(claimBrowserEntry(document, `${location.origin}/src/main.tsx?t=123`)).toBeNull();
  });
});

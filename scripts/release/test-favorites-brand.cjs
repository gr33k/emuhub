// Run against a local Web Player: node scripts/release/test-favorites-brand.cjs http://127.0.0.1:8080
const { chromium, expect } = require('@playwright/test');

async function checkWheel(browser, origin, viewport) {
  const page = await browser.newPage({ viewport, serviceWorkers: 'block' });
  try {
    // A signed-in player with one favorite, even on an empty installation.
    await page.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      switch (url.pathname) {
        case '/api/remote/me':
          return route.fulfill({ json: { user: { id: 'fixture', username: 'Player', role: 'player' } } });
        case '/api/remote/library/favorites':
          return route.fulfill({ json: { favorites: [{ systemId: 'nes', gameKey: 'Example', title: 'Example' }] } });
        case '/api/systems':
          return route.fulfill({ json: [{ id: 'nes', name: 'NES', gameCount: 2 }] });
        default:
          return ['GET', 'HEAD'].includes(request.method()) ? route.continue() : route.fulfill({ json: {} });
      }
    });
    await page.addInitScript(() => sessionStorage.setItem('emuhub-last-system', 'nes'));
    await Promise.all([
      page.waitForResponse(origin + '/api/remote/library/favorites'),
      page.goto(origin, { waitUntil: 'domcontentloaded' }),
    ]);

    const brand = page.locator('.web-ps5-system-brand');
    const logo = brand.locator('img');
    async function logoBox(id) {
      await expect(page.locator('[data-wheel-subtitle="' + id + '"]')).toBeAttached();
      await expect(brand).toHaveText('');
      await expect(logo).toHaveAttribute('src', '/retro-paradise-lockup.webp');
      await expect(logo).toBeVisible();
      await logo.evaluate(img => img.decode());
      return logo.boundingBox();
    }

    const regular = await logoBox('nes');
    await page.keyboard.press('ArrowUp');
    expect(await logoBox('__favorites__')).toEqual(regular);
    console.log('PASS: Favorites matches NES at ' + viewport.width + 'x' + viewport.height);
  } finally {
    await page.close();
  }
}

async function main() {
  const url = new URL(process.argv[2]);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname)) {
    throw new Error('Use a local Web Player URL');
  }
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await checkWheel(browser, url.origin, { width: 1200, height: 675 });
    await checkWheel(browser, url.origin, { width: 390, height: 844 });
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

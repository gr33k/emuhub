'use strict';

const assert = require('node:assert/strict');

// Run on an authenticated, disposable Admin page with the default expanded sidebar.
module.exports = async function checkAdminSidebar(page) {
  const tile = page.locator('[data-sidebar="content"] .admin-brand-tile');
  const trigger = page.locator('[data-sidebar="trigger"]');
  const initial = page.viewportSize();

  async function checkArt() {
    await tile.waitFor({ state: 'visible' });
    const art = await tile.evaluate(async element => {
      const style = getComputedStyle(element);
      const logo = element.querySelector('img[alt="EmuHub"]');
      await logo.decode();
      const url = style.backgroundImage.match(/url\("([^"]+)"\)/)?.[1];
      if (!url) throw new Error('Missing Admin sidebar backdrop');
      const backdrop = new Image();
      backdrop.src = url;
      await backdrop.decode();
      return {
        logo: new URL(logo.currentSrc).pathname,
        backdrop: new URL(url).pathname,
        fade: style.backgroundImage.includes('linear-gradient'),
        fullWidth: element.clientWidth === element.parentElement.clientWidth,
        containsLogo: logo.clientHeight > 0 && logo.clientHeight <= element.clientHeight,
      };
    });
    assert.deepEqual(art, {
      logo: '/retro-paradise-lockup.webp',
      backdrop: '/retro-paradise-backdrop.webp',
      fade: true, fullWidth: true, containsLogo: true,
    });
  }

  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await checkArt();
    await trigger.click();
    await tile.waitFor({ state: 'detached' });
    await page.locator('header img[alt="EmuHub"]').waitFor({ state: 'visible' });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-sidebar="sidebar"]').waitFor({ state: 'detached' });
    await trigger.click();
    await checkArt();
    await page.keyboard.press('Escape');
    await tile.waitFor({ state: 'detached' });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('[data-state="collapsed"][data-collapsible="icon"]').waitFor({ state: 'visible' });
    await trigger.click();
    await checkArt();
  } finally {
    if (initial) await page.setViewportSize(initial);
  }
};

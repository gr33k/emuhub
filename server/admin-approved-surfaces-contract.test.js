'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const repoRoot = path.resolve(__dirname, '..');

function read(relativePath) {
  return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

const settingsSource = read('src/pages/admin/AdminSettings.tsx');
const accountsSource = read('src/components/admin/AdminUserManager.tsx');
const adminLayoutSource = read('src/components/AdminLayout.tsx');
const configsSource = read('src/pages/admin/ConfigManager.tsx');
const dosProfilesSource = read('src/pages/admin/ConfigManagerDosGameProfilesDialog.tsx');
const themeManagerSource = read('src/pages/admin/ThemeManager.tsx');
const themeEditorSource = read('src/components/ThemeEditor.tsx');
const layoutEditorSource = read('src/components/LayoutEditor.tsx');
const platformMediaSource = read('src/components/PlatformScraper.tsx');
const frontendSettingsSource = read('src/lib/frontendSettings.ts');
const hyperspinWheelSource = read('src/components/HyperspinWheel.tsx');
const systemWheelSource = read('src/pages/SystemWheel.tsx');
const gameWheelSource = read('src/pages/GameWheel.tsx');
const searchWheelSource = read('src/pages/SearchWheel.tsx');
const serverSource = read('server/server.js');

test('Settings and Accounts retain the approved compact production structure', () => {
  assert.match(settingsSource, />Settings<\/h1>/);
  assert.match(settingsSource, /Save settings/);
  assert.match(settingsSource, /Service setup/);
  assert.match(settingsSource, /Achievement play/);
  assert.match(settingsSource, /Supported systems/);
  assert.match(settingsSource, /Advanced proxy details/);
  assert.match(settingsSource, /settings\.coreChannel === 'stable'[\s\S]{0,80}\? 'Stable'/);
  assert.match(settingsSource, /<SelectItem value="stable">Stable \(recommended\)<\/SelectItem>/);
  assert.doesNotMatch(settingsSource, /Stable — recommended/);

  assert.match(accountsSource, /useDeferredValue/);
  assert.match(accountsSource, /Search name or username/);
  assert.match(accountsSource, /Account activity/);
  assert.match(accountsSource, /Users per page/);
  assert.match(accountsSource, /100 rows/);
  assert.match(accountsSource, /Reset password/);
  assert.match(accountsSource, /Delete user/);
  assert.match(adminLayoutSource, /<AvatarImage src=\{user\.avatarUrl\}/);
  assert.match(adminLayoutSource, /\{accountInitials\}/);
  assert.match(adminLayoutSource, /rounded-md border border-border\/90/);
  assert.doesNotMatch(adminLayoutSource, /<UserRound/);
  assert.match(serverSource, /server\.get\('\/api\/remote\/avatar\/:userId'/);
  assert.match(serverSource, /allowFrontendCookie: !includeAdminDiagnostics/);
  assert.match(serverSource, /allowAdminCookie: includeAdminDiagnostics/);
});

test('Configs uses a direct-logo system rail and one advanced disclosure', () => {
  assert.match(configsSource, /Emulator settings/);
  assert.match(configsSource, /Search systems/);
  assert.match(configsSource, /grid-cols-\[28px_minmax\(0,1fr\)\]/);
  assert.match(configsSource, /<PlatformIcon systemId={system\.id} className="h-6 w-7"/);
  assert.match(configsSource, /Advanced details/);
  assert.match(configsSource, /Threaded mode/);
  assert.match(configsSource, /Save changes/);
  assert.doesNotMatch(configsSource, /SystemSelectLabel/);
  assert.match(dosProfilesSource, /'dos_cpu_type', 'CPU type'/);
  assert.match(dosProfilesSource, />VSync</);
  assert.match(dosProfilesSource, /handleFieldChange\('vsync_enabled'/);
  assert.match(dosProfilesSource, /Disable when synchronized video disrupts a game's timing/);
  assert.match(serverSource, /key === 'webgl2_enabled' \|\| key === 'vsync_enabled'/);
});

test('Themes preserves visual selection while keeping its tools compact', () => {
  assert.match(themeManagerSource, />Bezels</);
  assert.doesNotMatch(themeManagerSource, /Community Media|HyperSpin Browser/);
  assert.match(themeManagerSource, /border-b-2 border-transparent/);
  assert.match(layoutEditorSource, /lg:grid-cols-\[270px_minmax\(0,1fr\)\]/);
  assert.match(layoutEditorSource, /Drag to move/);
  assert.match(layoutEditorSource, /Position and size/);
  assert.match(platformMediaSource, /Download media/);
  assert.match(platformMediaSource, /Platform Results/);
  assert.match(platformMediaSource, /Platform Scrape Log/);

  const assetLabels = themeEditorSource.match(/const ASSET_LABELS[\s\S]*?\n};/)?.[0] || '';
  assert.match(assetLabels, /backgrounds/);
  assert.match(assetLabels, /logos/);
  assert.match(assetLabels, /videos/);
  assert.doesNotMatch(assetLabels, /corners/);
  assert.match(themeEditorSource, /api\/admin\/theme\/corners\/status/);
  assert.match(frontendSettingsSource, /systemWheelCornerArtEnabled: false/);
  assert.match(frontendSettingsSource, /raw\?\.systemWheelCornerArtEnabled === true/);
  assert.match(frontendSettingsSource, /systemWheelLogoNormalizationEnabled: true/);
  assert.match(frontendSettingsSource, /raw\?\.systemWheelLogoNormalizationEnabled !== false/);
  assert.match(frontendSettingsSource, /gameWheelLogoNormalizationEnabled: false/);
  assert.match(frontendSettingsSource, /raw\?\.gameWheelLogoNormalizationEnabled === true/);
  assert.match(settingsSource, /Normalize System Wheel Logos/);
  assert.match(settingsSource, /Normalize Game Wheel Logos/);
  assert.match(systemWheelSource, /normalizeLogoSize={frontendMediaSettings\.systemWheelLogoNormalizationEnabled}/);
  assert.match(gameWheelSource, /normalizeLogoSize={frontendMediaSettings\.gameWheelLogoNormalizationEnabled}/);
  assert.match(searchWheelSource, /normalizeLogoSize={frontendMediaSettings\.gameWheelLogoNormalizationEnabled}/);
  assert.match(systemWheelSource, /withCacheBust\(assetUrl\(s\.id, 'logo'\), themeMediaVersion\)/);
  assert.match(gameWheelSource, /withCacheBust\(assetUrl\(systemId!, 'logo', `\$\{key\}\.png`\), themeMediaVersion\)/);
  assert.match(searchWheelSource, /withCacheBust\([\s\S]{0,120}assetUrl\(entry\.systemId, 'logo', `\$\{entry\.gameKey\}\.png`\),[\s\S]{0,80}themeMediaVersion/);
  assert.match(hyperspinWheelSource, /data-logo-sizing={normalizeLogoSize \? 'normalized' : 'source'}/);
  assert.match(hyperspinWheelSource, /normalizeLogoSize \? 'h-full w-full' : 'h-auto w-auto'/);
  assert.match(gameWheelSource, /frontendMediaSettings\.systemWheelCornerArtEnabled === true/);
  assert.match(searchWheelSource, /frontendMediaSettings\.systemWheelCornerArtEnabled === true/);
  assert.match(serverSource, /next\.systemWheelCornerArtEnabled = next\.systemWheelCornerArtEnabled === true/);
  assert.match(serverSource, /next\.systemWheelLogoNormalizationEnabled = next\.systemWheelLogoNormalizationEnabled !== false/);
  assert.match(serverSource, /next\.gameWheelLogoNormalizationEnabled = next\.gameWheelLogoNormalizationEnabled === true/);
});

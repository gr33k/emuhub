const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const serverSource = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const libraryManagerSource = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'pages', 'admin', 'LibraryManager.tsx'),
  'utf8',
);

test('Library Manager receives administrator favorite state in one media-list request', () => {
  const routeStart = serverSource.indexOf("mgmt.get('/api/admin/media-list/:system'");
  const routeEnd = serverSource.indexOf("mgmt.post('/api/admin/library/favorites'", routeStart);
  assert.ok(routeStart >= 0 && routeEnd > routeStart);
  const route = serverSource.slice(routeStart, routeEnd);

  assert.match(route, /accountStore\.listFavorites\(req\.accountAuth\.user\.id\)/);
  assert.match(route, /favoriteKeys = new Set\(/);
  assert.match(route, /favorite: favoriteKeys\.has\(`\$\{sysId\}:\$\{name\}`\)/);
  assert.equal((route.match(/accountStore\.listFavorites/g) || []).length, 1);
});

test('administrator favorite mutation remains account-scoped and library-resolved', () => {
  const routeStart = serverSource.indexOf("mgmt.post('/api/admin/library/favorites'");
  const routeEnd = serverSource.indexOf("mgmt.post('/api/admin/media-upload'", routeStart);
  assert.ok(routeStart >= 0 && routeEnd > routeStart);
  const route = serverSource.slice(routeStart, routeEnd);

  assert.match(route, /req\.accountAuth\?\.user\?\.id/);
  assert.match(route, /resolveAccountFavoriteFromLibrary\(systemId, gameKey\)/);
  assert.match(route, /accountStore\.setFavorite\(userId, favorite, enabled\)/);
  assert.match(route, /favoriteCount: favorites\.length/);
});

test('Library Manager star is accessible, optimistic, and rolls back on failure', () => {
  assert.match(libraryManagerSource, /aria-pressed=\{Boolean\(game\.favorite\)\}/);
  assert.match(libraryManagerSource, /className=\{`flex size-4/);
  assert.doesNotMatch(libraryManagerSource, /className=\{`[^`]*size-4[^`]*border/);
  assert.match(libraryManagerSource, /<Star className=\{`size-3 /);
  assert.match(libraryManagerSource, /Add \$\{game\.title\} to favorites/);
  assert.match(libraryManagerSource, /Remove \$\{game\.title\} from favorites/);
  assert.match(libraryManagerSource, /fetch\(`\$\{API_BASE\}\/api\/admin\/library\/favorites`/);
  assert.match(libraryManagerSource, /candidate\.name === game\.name \? \{ \.\.\.candidate, favorite: enabled \}/);
  assert.match(libraryManagerSource, /candidate\.name === game\.name \? \{ \.\.\.candidate, favorite: !enabled \}/);
});

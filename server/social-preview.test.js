'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { injectGameSocialPreview } = require('./social-preview');
const { readFileSync } = require('node:fs');

const BASE_HTML = `<!doctype html><html><head>
<title>EmuHub - Retro Paradise</title>
<link rel="canonical" href="https://example.test/">
<link rel="image_src" href="https://example.test/og-image.jpg">
<meta name="description" content="Default description">
<meta property="og:title" content="EmuHub - Retro Paradise">
<meta name="twitter:title" content="EmuHub - Retro Paradise">
<meta property="og:image" content="https://example.test/og-image.jpg">
<meta property="og:image:secure_url" content="https://example.test/og-image.jpg">
<meta property="og:image:type" content="image/jpeg">
<meta name="twitter:image" content="https://example.test/og-image.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
</head><body></body></html>`;

test('injects a game wheel logo and route-specific social metadata', () => {
  const result = injectGameSocialPreview(BASE_HTML, {
    title: '007 The World Is Not Enough',
    systemId: 'psx',
    systemName: 'PlayStation',
    canonicalUrl: 'https://emuhub.example/play/psx/007-the-world-is-not-enough',
    imageUrl: 'https://emuhub.example/data/psx/logos/007%20-%20The%20World%20Is%20Not%20Enough.png?v=abc-123',
    imageWidth: 600,
    imageHeight: 210,
  });

  assert.match(result, /<title>007 The World Is Not Enough \| PlayStation \| EmuHub<\/title>/);
  assert.match(result, /property="og:url" content="https:\/\/emuhub\.example\/play\/psx\/007-the-world-is-not-enough"/);
  assert.match(result, /rel="canonical" href="https:\/\/emuhub\.example\/play\/psx\/007-the-world-is-not-enough"/);
  assert.match(result, /rel="image_src" href="https:\/\/emuhub\.example\/data\/psx\/logos\/007%20-%20The%20World%20Is%20Not%20Enough\.png\?v=abc-123"/);
  assert.match(result, /property="og:image" content="https:\/\/emuhub\.example\/data\/psx\/logos\/007%20-%20The%20World%20Is%20Not%20Enough\.png\?v=abc-123"/);
  assert.match(result, /property="og:image:url" content="https:\/\/emuhub\.example\/data\/psx\/logos\/007%20-%20The%20World%20Is%20Not%20Enough\.png\?v=abc-123"/);
  assert.match(result, /name="twitter:image" content="https:\/\/emuhub\.example\/data\/psx\/logos\/007%20-%20The%20World%20Is%20Not%20Enough\.png\?v=abc-123"/);
  assert.match(result, /property="og:image:type" content="image\/png"/);
  assert.match(result, /property="og:image:width" content="600"/);
  assert.match(result, /property="og:image:height" content="210"/);
  assert.match(result, /content="007 The World Is Not Enough game wheel logo"/);
});

test('leaves the global card untouched without a complete game preview', () => {
  assert.equal(injectGameSocialPreview(BASE_HTML, null), BASE_HTML);
  assert.equal(injectGameSocialPreview(BASE_HTML, { title: 'Missing image' }), BASE_HTML);
});

test('escapes untrusted configured titles before inserting metadata', () => {
  const result = injectGameSocialPreview(BASE_HTML, {
    title: 'Game <script> & "Friends"',
    systemName: 'Console',
    canonicalUrl: 'https://emuhub.example/play/test/game',
    imageUrl: 'https://emuhub.example/data/test/backgrounds/game.png',
  });
  assert.doesNotMatch(result, /<script>/);
  assert.match(result, /Game &lt;script&gt; &amp; &quot;Friends&quot;/);
});

test('server keeps direct-link shell access scoped to public-browse policy', () => {
  const serverSource = readFileSync(require.resolve('./server'), 'utf8');
  assert.match(serverSource, /policy === 'public_browse_auth_to_play'/);
  assert.match(serverSource, /publicDirectLinkShell/);
  assert.match(serverSource, /resolveSocialPreviewGameKey/);
  assert.match(serverSource, /injectGameSocialPreview\(runtimeHtml, resolveGameSocialPreview\(req\)\)/);
});

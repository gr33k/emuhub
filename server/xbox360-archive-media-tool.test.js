'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  mediaKey, searchTitle, normalizedTitle, gameTitle, flattenMedia, selectMedia,
} = require('./xbox360-archive-media-tool');

test('archive media keys preserve regions and disc variants without extension', () => {
  assert.equal(mediaKey('Forza Motorsport 4 (USA) (Disc 2) (Content Install Disc).7z'),
    'Forza Motorsport 4 (USA) (Disc 2) (Content Install Disc)');
  assert.equal(mediaKey('../unsafe.7z'), '');
  assert.equal(mediaKey('game.iso'), '');
});

test('search titles discard ROM metadata but retain game edition', () => {
  assert.equal(searchTitle('Amazing Spider-Man 2, The (USA, Europe) (En,Fr).7z'), 'The Amazing Spider-Man 2');
  assert.equal(searchTitle('Forza Motorsport 4 (USA) (Disc 2) (Content Install Disc).7z'), 'Forza Motorsport 4');
  assert.equal(searchTitle('Bully - Scholarship Edition (USA).7z'), 'Bully - Scholarship Edition');
  assert.equal(normalizedTitle('Bully: Scholarship Edition'), normalizedTitle('Bully - Scholarship Edition'));
  assert.equal(normalizedTitle('Simpsons Game, The'), normalizedTitle('The Simpsons Game'));
});

test('media selection never substitutes a generic video', () => {
  const medias = flattenMedia({
    video: [{ url: 'https://screenscraper.fr/a.mp4', type: 'video', region: 'wor' }],
    wheel: [{ url: 'https://screenscraper.fr/a.png', type: 'wheel', region: 'us' }],
  });
  assert.equal(selectMedia(medias, 'videos').url, 'https://screenscraper.fr/a.mp4');
  assert.equal(selectMedia(medias, 'logos').url, 'https://screenscraper.fr/a.png');
  assert.equal(selectMedia([], 'videos'), null);
});

test('ScreenScraper game title chooses a useful region', () => {
  assert.equal(gameTitle({ noms: [
    { region: 'jp', text: 'Japanese title' },
    { region: 'us', text: 'Halo Reach' },
  ] }), 'Halo Reach');
});

'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { isFrontendDeniedAdminAsset, isFrontendDeniedDotPath } = require('./frontend-admin-assets');

test('frontend denies unhashed and Vite-hashed admin chunks', () => {
  for (const asset of [
    'AdminLayout.js',
    'AdminAccess-B14SsTXZ.js',
    'AdminClients-a1_b2-C3.js',
    'BiosManager-BZqr1fCM.js',
    'CheatManager-CkmD_8gz.js',
    'ConfigManagerDosGameProfilesDialog-Vpuimvq2.js',
    'LibraryManager-DN48Ty_D.js',
    'MediaScraper-Ntp0EZCr.js',
    'RomScanner-BITGkIMX.js',
    'ThemeManager-DOF12FsR.js',
    'admin-auth-context-v2.js',
    '/assets/RomScanner-abcd.css',
    '/assets/AdminLayout-Bad.js',
    '../AdminLayout-Bad.js',
  ]) assert.equal(isFrontendDeniedAdminAsset(asset), true, asset);
});

test('frontend keeps player chunks available', () => {
  for (const asset of [
    'AccountButton-DMAKaYZJ.js',
    'wheelSettings-DavbI_3e.js',
    'index-DzI9ul6e.js',
    'AdminLayout.css',
    '/assets/AccountButton-DMAKaYZJ.js',
  ]) assert.equal(isFrontendDeniedAdminAsset(asset), false, asset);
});

test('hidden paths do not fall through to the player shell', () => {
  assert.equal(isFrontendDeniedDotPath('/assets/.hidden'), true);
  assert.equal(isFrontendDeniedDotPath('/play/nes/super-mario-bros.'), false);
  assert.equal(isFrontendDeniedDotPath('/help'), false);
});

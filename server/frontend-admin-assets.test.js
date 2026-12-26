'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { isFrontendDeniedAdminAsset } = require('./frontend-admin-assets');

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
  ]) assert.equal(isFrontendDeniedAdminAsset(asset), true, asset);
});

test('frontend keeps player chunks available', () => {
  for (const asset of [
    'AccountButton-DMAKaYZJ.js',
    'wheelSettings-DavbI_3e.js',
    'index-DzI9ul6e.js',
    'AdminLayout.css',
    '../AdminLayout-Bad.js',
  ]) assert.equal(isFrontendDeniedAdminAsset(asset), false, asset);
});

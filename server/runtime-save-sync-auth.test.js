const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = resolve(__dirname, '..');
const serverSource = readFileSync(resolve(root, 'server', 'server.js'), 'utf8');
const saveSyncClientSource = readFileSync(resolve(root, 'public', 'emuhub-save-sync.js'), 'utf8');
const playerSource = readFileSync(resolve(root, 'public', 'emulator-player.html'), 'utf8');

function routeBlock(method, route) {
  const startPattern = new RegExp(`server\\.${method}\\(\\s*'${route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'`);
  const match = startPattern.exec(serverSource);
  const start = match?.index ?? -1;
  assert.notEqual(start, -1, `${route} route should exist`);
  const next = serverSource.indexOf('\n  server.', start + match[0].length);
  return serverSource.slice(start, next === -1 ? undefined : next);
}

test('save choice needs a matching account, approved pair and ticket, or a same-origin profile', () => {
  const block = routeBlock('post', '/api/remote/saves/versions/:versionId/resolve');
  let resolve, writes = 0;
  const paired = { user: {id:'player'}, payload:{clientId:'ps5-native', authOrigin:'lan_pair', pairId:'approved'} };
  const profile = { user: {id:'player'}, authSource:'cookie' };
  vm.runInNewContext(block, {
    server:{post: (_, _middleware, handler) => { resolve = handler; }},
    express:{json:()=>{}}, accountStoreReady:true,
    authenticateRemoteRequest:req=>req.auth,
    authenticatePs5NativeSaveRequest:req=>req.allowed,
    isSameOriginCookieMutation:req=>req.sameOrigin,
    getCloudSavePolicy:()=>({enabled:true}),
    authorizePs3SaveTicket:()=>true,
    buildRemoteAuthError:(_,status)=>status,
    saveSyncStore:{
      verifyTicket:token=>token && {pairId:token,sourceClient:'ps5-native'},
      resolveConflictForUser:(id,versionId,opts)=>{
        writes++;
        assert.equal(id,'player');
        assert.equal(versionId,'other');
        assert.equal(opts.expectedCurrentId,'head');
        assert.equal(opts.keep,'current');
        return {version:{id:'head'}};
      },
    },
  });
  const call = (auth, ticket, allowed = true, sameOrigin = true) => resolve({
    auth, allowed, sameOrigin, params:{versionId:'other'}, get:()=>ticket,
    body:{ keep:'current', expectedCurrentId:'head', userId:'ignored', ticket:'ignored' },
  }, {setHeader:(_,value)=>assert.equal(value,'private, no-store'), json:result=>result.version.id});
  assert.equal(call(null),401);
  assert.equal(call(paired,'approved',false),403);
  assert.equal(call(paired,'wrong'),403);
  assert.equal(call(paired),403);
  assert.equal(call(profile,null,true,false),403);
  assert.equal(writes,0);
  assert.equal(call(profile),'head');
  assert.equal(call(paired,'approved'),'head');
  assert.equal(writes,2);
});

test('runtime save session is guest-safe and frontend-cookie aware', () => {
  const block = routeBlock('post', '/api/remote/saves/runtime/session');
  assert.match(block, /authenticateRemoteRequest\(req,\s*\{\s*allowFrontendCookie:\s*true\s*\}\)/);
  assert.match(block, /getBearerToken\(req\)[\s\S]*buildRemoteAuthError\(res,\s*401/);
  assert.match(block, /authenticated:\s*false/);
  assert.match(block, /enabled:\s*false/);
  assert.match(block, /getCloudSavePolicy\(auth\.user\.id\)/);
  assert.match(block, /Cloud saves are disabled in this player profile/);
  assert.match(block, /getArcadeSavePolicy\(\)\.enabled/);
  assert.match(block, /Arcade score retention is disabled by the EmuHub administrator/);
  assert.match(block, /X-EmuHub-Remote-Session/);
  assert.match(block, /X-EmuHub-Launch-Token/);
  assert.match(block, /verifyRemoteLaunchForRequest\(req, launchToken, launchSessionId\)/);
  const verifier = serverSource.match(/function verifyRemoteLaunchForRequest\([^]*?\n\}/)?.[0] || '';
  assert.match(verifier, /verifyRemoteLaunchToken\(CONFIG_DIR, token, sessionId, getRemoteAccessSettings\(\)\)/);
  assert.match(verifier, /if \(!verified\) return null/);
  assert.match(verifier, /isPairedSessionAllowed\(req, session,[^\n]+\)\s*\? verified : null/);
  assert.match(block, /SAVE_SYNC_SESSION_MISMATCH/);
});

test('runtime save restore and upload are ticket-authorized after session issuance', () => {
  const latestBlock = routeBlock('get', '/api/remote/saves/runtime/latest');
  assert.doesNotMatch(latestBlock, /authenticateRemoteRequest|buildRemoteAuthError/);
  assert.match(latestBlock, /readCurrentForTicket\(req\.get\('X-EmuHub-Save-Ticket'\)\)/);

  const uploadBlock = routeBlock('put', '/api/remote/saves/runtime');
  assert.doesNotMatch(uploadBlock, /authenticateRemoteRequest|automaticSaveAuth|buildRemoteAuthError/);
  assert.match(uploadBlock, /syncForTicket\(\s*req\.get\('X-EmuHub-Save-Ticket'\),\s*''/);
  assert.match(saveSyncClientSource, /SAVE_SYNC_RESET/);
  assert.match(saveSyncClientSource, /state\.blocked = true/);
});

test('configured wrapper aliases may issue save tickets without widening the core allowlist', () => {
  assert.match(serverSource, /const wrapperCores = AUTOMATIC_SAVE_WRAPPER_CORES\[runtimeGame\.systemId\]/);
  assert.match(serverSource, /wrapperCores\?\.has\(coreId\) && wrapperCores\.has\(configuredCoreId\)/);
  assert.match(serverSource, /if \(!coreId \|\| !matchesConfiguredLane\)[\s\S]{0,900}supportedCanary/);
  assert.match(serverSource, /'3do': new Set\(\['3do', 'opera'\]\)/);
});

test('Arcade save policy covers every compatibility core and protects factory reset', () => {
  assert.match(serverSource, /arcade:\s*new Set\(\['arcade'\]\)/);
  assert.match(serverSource, /systemId === 'arcade' && preferredCore === 'arcade'\) return 'mame2003_plus'/);
  assert.match(serverSource, /mgmt\.delete\('\/api\/admin\/saves\/arcade'/);
  assert.match(serverSource, /deleteSystemData\('arcade'\)/);
});

test('only the unified player shell auto-prepares shared cloud save sync', () => {
  assert.match(saveSyncClientSource, /SESSION_ENDPOINT = '\/api\/remote\/saves\/runtime\/session'/);
  assert.match(saveSyncClientSource, /launchCredentialHeaders\(\)/);
  assert.match(saveSyncClientSource, /setLaunchCredentials/);
  assert.match(playerSource, /window\.EmuHubSaveSync\?\.prepare/);
  assert.match(playerSource, /<script src="\/emuhub-save-sync\.js"><\/script>/);
});

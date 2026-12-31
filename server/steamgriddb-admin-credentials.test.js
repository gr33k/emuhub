'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const express = require('express');
const { mountSteamGridCredentials } = require('./steamgriddb-admin-credentials');
const { readKey, KEY_FILE } = require('./switch2-steamgriddb-logo');

const original = 'A'.repeat(32), next = 'b'.repeat(32);
async function setup(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(),'steamgrid-'));
  const file = path.join(directory, KEY_FILE);
  const app = express(), calls = [];
  mountSteamGridCredentials(app, {
    directory, json: express.json,
    requireAdminAccount(req,res) {
      if (req.get('Authorization') === 'admin') return true;
      res.sendStatus(403);
      return false;
    },
    fetchImpl: async (url,options) => {
      calls.push([url,options.headers.Authorization,options.redirect]);
      if (options.headers.Authorization.includes(next)) throw Error(next);
      return Response.json({success:true,data:[]});
    },
  });
  const server = app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  t.after(()=>{server.close();server.closeAllConnections();fs.rmSync(directory,{recursive:true,force:true});});
  const origin = 'http://127.0.0.1:'+server.address().port;
  async function request(method='GET',body={},headers={}) {
    const result=await fetch(origin+'/api/admin/steamgriddb-credentials'+(method==='POST'?'/test':''),{
      method, headers:{Authorization:'admin','X-EmuHub-Credentials':'manage',
        Origin:origin, 'Content-Type':'application/json', ...headers},
      body:method==='GET'?undefined:typeof body==='string'?body:JSON.stringify(body),
    });
    assert.match(result.headers.get('Cache-Control'),/no-store/);
    const text=await result.text();
    assert.ok(!text.includes(original) && !text.includes(next));
    return [result.status,result.ok?JSON.parse(text):null];
  }
  return {directory,file,calls,request};
}

test('preserves existing owner key and tests saved or draft without exposing either',async t=>{
  const {file,directory,calls,request}=await setup(t);
  fs.writeFileSync(file,original+'\n',{mode:0o600});
  const ino=fs.statSync(file).ino;
  assert.deepEqual(await request(),[200,{configured:true}]);
  assert.equal(calls.length,0);
  assert.deepEqual(await request('POST'),[200,{verified:true}]);
  assert.deepEqual(await request('POST',{apiKey:next}),[502,null]);
  assert.deepEqual(calls,[original,next].map(k=>['https://www.steamgriddb.com/api/v2/search/autocomplete/EmuHub','Bearer '+k,'error']));
  assert.equal(fs.statSync(file).ino,ino);
  assert.equal(readKey(directory),original);
  assert.deepEqual(await request('PUT',{apiKey:next}),[200,{configured:true}]);
  assert.equal(fs.statSync(file).mode & 0o777,0o600);
  assert.equal(readKey(directory),next);
  assert.deepEqual(fs.readdirSync(directory),[KEY_FILE]);
  assert.deepEqual(await request('DELETE'),[200,{configured:false}]);
  assert.equal(readKey(directory),null);
  assert.deepEqual(await request('PUT',{apiKey:original}),[200,{configured:true}]);
});

test('admin only, same-origin changes, bounded requests and strict fields',async t=>{
  const {request,calls,file}=await setup(t);
  for(const method of ['GET','PUT','DELETE','POST'])
    assert.equal((await request(method,{}, {Authorization:'player'}))[0],403);
  for(const headers of [{Origin:'https://other.invalid'},{'X-EmuHub-Credentials':'no'}])
    assert.equal((await request('PUT',{apiKey:original},headers))[0],403);
  for(const body of [{},{apiKey:''},{apiKey:original,url:'other'},[], '{junk'])
    assert.equal((await request('PUT',body))[0],400);
  assert.equal((await request('POST',{apiKey:'x'.repeat(2048)}))[0],413);
  assert.equal(calls.length,0);
  assert.equal(fs.existsSync(file),false);
});

test('unsafe links or readable credentials fail closed',async t=>{
  const {request,file}=await setup(t);
  const target=file+'.fixture';
  fs.writeFileSync(target,original,{mode:0o600});
  for(const link of [fs.symlinkSync,fs.linkSync]){
    link(target,file);
    assert.equal((await request('DELETE'))[0],503);
    assert.equal((await request('PUT',{apiKey:next}))[0],503);
    fs.unlinkSync(file);
  }
  fs.renameSync(target,file);
  fs.chmodSync(file,0o644);
  assert.equal((await request())[0],503);
  assert.equal(fs.readFileSync(file,'utf8'),original);
});

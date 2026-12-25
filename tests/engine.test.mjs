import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createEngine} from '../extension/engine.mjs';
import {vault,ref} from '../extension/vault.mjs';
import {loadPackage,adapter,safeView} from '../extension/runner.mjs';
import {TunnelError} from '../extension/tunnel.mjs';

function area(){
  const data=new Map();
  return {get:async k=>structuredClone(data.get(k)),put:async(k,v)=>data.set(k,structuredClone(v)),
    remove:async k=>data.delete(k)};
}
const credential={id:'tunnel_'+'3'.repeat(32),key:'runtime-fixture',expires:500000,persist:true};
const profile={project:'game',name:'demo',allow:['armor__state','armor__advance']};
const rpc=(name,args={})=>({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}});
const list={jsonrpc:'2.0',id:2,method:'tools/list'};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

// Only test the checked-in demo bytes in Node. Production executes in an opaque worker.
let seq=0;
async function demo(source,input,action) {
  if(action==='legacy')return null;
  const module=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64')+'#'+seq++);
  let result;
  globalThis.postMessage=v=>{result=JSON.parse(JSON.stringify(v));};
  try {await globalThis.onmessage({data:structuredClone(input)});}
  finally {delete globalThis.postMessage;delete globalThis.onmessage;}
  return result;
}
async function fixture(){
  const db={settings:area(),secrets:area()};
  const opts={time:1000,connections:[],operator:{until:Infinity}};
  const localFetch=globalThis.fetch;
  globalThis.chrome={runtime:{getURL:path=>new URL('../extension/'+path,import.meta.url)}};
  globalThis.fetch=async url=>new Response(await readFile(url));
  const pkg=await loadPackage('armor',null,demo);
  globalThis.fetch=localFetch;
  delete globalThis.chrome;
  assert.ok(pkg.source.endsWith(adapter));
  opts.restart=async()=>{
    const engine=createEngine(db,{
      now:()=>opts.time,
      load:async(id,pin)=>{
        if(opts.changed || (pin&&pin!==pkg.digest))throw Error();
        return structuredClone(pkg);
      },
      execute:async(source,input,signal,action)=>{
        if(action==='legacy')return opts.legacy??null;
        if (input.action==='call'&&opts.interrupt) await opts.interrupt();
        const result=await demo(source,input);
        if (input.action==='call' && opts.fakeDirty) result.dirty=true;
        return result;
      },
      connect:config=>new Promise((resolve,reject)=>{
        opts.connections.push({...config,reject});
        config.signal.addEventListener('abort',resolve,{once:true});
        config.report('已连接');
      })
    });
    await engine.boot();
    opts.engine=engine;
    opts.do=(action,params={})=>engine.manage({action,...params},opts.operator);
  };
  opts.begin=async()=>{
    await opts.do('enable',{id:'armor'});
    await opts.do('credential',credential);
    const s=await opts.do('profile',profile);
    opts.profileId=s.profiles[0].id;
  };
  opts.issue=(args={})=>opts.do('issue',{minutes:4,auto:true,profileId:opts.profileId,...args});
  opts.remote=(req)=>{const conn=opts.connections.at(-1);return conn.handle(req,conn.signal,Infinity);};
  await opts.restart();
  return {...db,opts};
}

test('vault binds AES-GCM ciphertext to one exact secret, survives restart, expires and clears',async()=>{
  let time=1;
  const local=area(), v=vault(local,()=>time);
  const info=await v.save(credential);
  const record=await local.get(ref);
  assert.equal(record.deviceKey.extractable,false);
  assert.equal(record.deviceKey.algorithm.length,256);
  assert.ok(!JSON.stringify([record,info]).includes(credential.key));
  assert.equal(await vault(local,()=>time).open(info),credential.key);
  await assert.rejects(v.open({...info,ref:'other'}));
  const next=await v.save({...credential,key:'new-fixture'});
  await assert.rejects(v.open(info));
  const modified=await local.get(ref);
  new Uint8Array(modified.ciphertext)[0]^=1;
  await local.put(ref,modified);
  await assert.rejects(v.open(next));
  await v.save(credential);
  time=credential.expires;
  assert.equal(await v.metadata(),null);
  assert.equal(await local.get(ref),undefined);
});
test('memory-only key never reaches persistent settings and cannot enable automatic restore',async()=>{
  const {opts,secrets}=await fixture();
  await opts.begin();
  await opts.do('credential',{...credential,persist:false});
  assert.equal(await secrets.get(ref),undefined);
  await assert.rejects(opts.issue(),/自动恢复/);
  await opts.issue({auto:false});
  await opts.restart();
  assert.equal(opts.connections.length,1);
  assert.equal((await opts.do('info')).credential,null);
});
test('locked management rejects authority changes, password unlock expires, no secret in UI or audit',async()=>{
  const {opts,settings}=await fixture();
  opts.operator.until=0;
  await assert.rejects(opts.do('credential',credential),/解锁/);
  await opts.do('unlock',{password:'testing-password'});
  await opts.begin();
  await opts.issue();
  await opts.remote(rpc('armor__state',{private:'do-not-record'}));
  await opts.remote(rpc('admin__issue'));
  const info=await opts.do('info');
  assert.equal(info.audit[0].decision,'deny');
  assert.equal(info.audit[0].capability,'unknown');
  assert.doesNotMatch(JSON.stringify([info,await settings.get('config')]),/runtime-fixture|testing-password|do-not-record/);
  opts.time+=300001;
  await assert.rejects(opts.do('profile',profile),/解锁/);
  await assert.rejects(opts.do('unlock',{password:'wrong-secret'}),/不正确/);
  await opts.do('unlock',{password:'testing-password'});
  await opts.do('forget');
  assert.equal((await opts.do('info')).credential,null);
});
test('profile edits never broaden a session, discovery and execution use the same intersection',async()=>{
  const {opts}=await fixture();
  await opts.begin();
  await opts.issue({deny:['armor__advance']});
  const next=await opts.do('profile',{...profile,allow:[...profile.allow,'armor__smoke']});
  assert.equal(next.profiles[0].revision,2);
  assert.equal(next.session.profile.revision,1);
  assert.deepEqual((await opts.remote(list)).result.tools.map(t=>t.name),['armor__state']);
  for(const name of ['armor__advance','armor__smoke','core__secret','management__unlock']){
    assert.equal((await opts.remote(rpc(name))).error.code,-32602);
  }
  assert.equal((await opts.remote(rpc('armor__state'))).result.isError,undefined);
  await assert.rejects(opts.issue({profileId:next.profiles[0].id,deny:['bogus']}),/限制/);
});
test('restart restores only the pinned revision, same state, same TTL, no automatic renewal',async()=>{
  const {opts}=await fixture();
  opts.legacy=JSON.stringify({turn:12,smoke:{}});
  await opts.begin();
  const s=await opts.issue();
  await opts.remote(rpc('armor__advance'));
  opts.time+=1000;
  await opts.restart();
  assert.equal(opts.connections.length,2);
  assert.equal(opts.connections.at(-1).key,credential.key);
  assert.equal((await opts.do('info')).session.expires,s.session.expires);
  assert.match(opts.engine.view()[0].display.title,/13/);
  opts.time=s.session.expires;
  await opts.engine.tick();
  assert.equal(opts.connections.at(-1).signal.aborted,true);
  assert.equal((await opts.remote(rpc('armor__advance'))).error.code,-32001);
  assert.equal((await opts.do('info')).status,'EXPIRED');
  await opts.restart();
  assert.equal(opts.connections.length,2);
});
test('new package bytes, disabled module, rotated secret and explicit revocation block resume',async()=>{
  for(const action of ['changed','disable','credential','revoke']){
    const {opts}=await fixture();
    await opts.begin();
    await opts.issue();
    if(action==='changed')opts.changed=true;
    else await opts.do(action,action==='credential'?{...credential,key:'replacement'}:{id:'armor'});
    await opts.restart();
    assert.equal(opts.connections.length,1);
    assert.equal((await opts.do('info')).status,'REVOKED');
  }
});
test('an in-flight call revoked before commit cannot mutate state, read-only grants cannot write',async()=>{
  const {opts,settings}=await fixture();
  await opts.begin();
  await opts.issue();
  opts.fakeDirty=true;
  assert.ok((await opts.remote(rpc('armor__state'))).result.isError);
  opts.fakeDirty=false;
  opts.interrupt=()=>opts.do('revoke');
  await opts.remote(rpc('armor__advance'));
  assert.equal(await settings.get('state/armor'),undefined);
});
test('auth errors latch off and temporary network failures reconnect without a second live poller',async()=>{
  for (const text of ['HTTP 401','轮询网络错误']){
    const {opts}=await fixture();
    await opts.begin();
    await opts.issue();
    opts.connections[0].reject(new TunnelError(text));
    await tick();
    opts.time+=31000;
    await Promise.all([opts.engine.tick(),opts.engine.tick()]);
    assert.equal(opts.connections.length,text==='HTTP 401'?1:2);
  }
});
test('view projection is bounded and drops non-display fields',()=>{
  const v=safeView({html:'ignore',token:'never',columns:99,cells:Array(100).fill({tone:'bad',text:'ok',url:'x'})});
  assert.equal(v.columns,12);
  assert.equal(v.cells.length,96);
  assert.deepEqual(Object.keys(v),['title','detail','columns','cells']);
  assert.deepEqual(v.cells[0],{tone:'',text:'ok',highlight:false});
});

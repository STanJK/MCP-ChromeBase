import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readdir, cp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {discover,folders} from '../extension/discovery.mjs';
import {createHost} from '../extension/core.mjs';
import * as armor from '../extension/module/armor/index.mjs';

function entryRoot(entries, batch = 100) {
  return {getDirectory(path, options, pass) {
    assert.equal(path,'module');
    assert.equal(options.create,false);
    pass({createReader() {
      let start = 0;
      return {readEntries(done) {
        done(entries.slice(start,start+batch));
        start += batch;
      }};
    }});
  }};
}
async function scan(base) {
  const names = await readdir(join(base,'module'),{withFileTypes:true});
  const entries = names.map(e=>({name:e.name, isDirectory:e.isDirectory()}));
  return discover(entryRoot(entries),async path=>JSON.parse(await readFile(join(base,path),'utf8')));
}
function setup() {
  const values = new Map();
  const storage = {getItem:k=>values.get(k), setItem:(k,v)=>values.set(k,v)};
  const host = createHost(storage);
  const rpc = (method,params)=>host.handle({jsonrpc:'2.0',id:0,method,params});
  const call = (name,args={})=>rpc('tools/call',{name,arguments:args});
  return {host,rpc,call,storage};
}
test('drop a new folder into an already scanned package, register it and call it',async t=>{
  const temp = await mkdtemp(join(tmpdir(),'module-lab-'));
  t.after(()=>rm(temp,{recursive:true,force:true}));
  await cp(new URL('../extension/',import.meta.url),temp,{recursive:true});
  assert.deepEqual((await scan(temp)).map(x=>x.id),['armor']);
  await cp(new URL('../examples/counter/',import.meta.url),join(temp,'module','counter'),{recursive:true});
  const items = await scan(temp);
  assert.deepEqual(items.map(x=>x.id),['armor','counter']);
  const {host,rpc,call} = setup();
  assert.equal((await rpc('tools/list')).result.tools.length,0);
  for (const item of items) {
    assert.equal(item.error,undefined);
    host.attach(item.id,await import(pathToFileURL(join(temp,'module',item.id,'index.mjs'))));
  }
  const res = await rpc('tools/list');
  assert.equal(res.id,0);
  assert.deepEqual(res.result.tools.map(x=>x.name),['armor__unit_action','armor__turn','armor__fire_support','armor__round','armor__state','counter__add']);
  assert.equal(JSON.parse((await call('counter__add')).result.content[0].text).count,1);
  assert.equal(JSON.parse((await call('armor__state')).result.content[0].text).turn,1);
  host.detach('counter');
  assert.equal((await call('counter__add')).error.code,-32602);
  assert.equal((await rpc('tools/list')).result.tools.length,5);
});
test('full directory reader, including batches beyond one hundred',async()=>{
  const entries = Array.from({length:201},(_,i)=>({name:'x'+i,isDirectory:true}));
  entries.push({name:'README',isDirectory:false});
  assert.equal((await folders(entryRoot(entries))).length,201);
});
test('invalid folder, missing manifest and id mismatch do not break valid modules',async()=>{
  const root = entryRoot(['foo','../oops','okay','missing'].map(name=>({name,isDirectory:true})));
  const paths = [];
  const found = await discover(root,async path=>{
    paths.push(path);
    if (path.includes('missing')) throw Error('file not found');
    return {id:'okay',api:1,title:'Valid'};
  });
  assert.deepEqual(found.filter(x=>!x.error).map(x=>x.id),['okay']);
  assert.ok(!paths.some(x=>x.includes('..')));
});
test('queued smoke resolves, survives through enemy turn and expires on the next own turn, including reload',async()=>{
  const {host,call,storage}=setup();
  const read=host.attach('armor',armor);
  const r02=()=>read().units.find(u=>u.id==='R02');
  const queued=await call('armor__unit_action',{actions:[{unit:'R02',action:'smoke'}]});
  assert.equal(JSON.parse(queued.result.content[0].text),'Success');
  assert.equal(r02().smokeUntil,0);
  await call('armor__turn',{action:'Next'});
  assert.equal(read().phase,2);assert.equal(r02().smokeUntil,3);
  const fresh=createHost(storage),next=fresh.attach('armor',armor);
  assert.deepEqual(next(),read());
  await fresh.handle({jsonrpc:'2.0',method:'tools/call',params:{name:'armor__turn',arguments:{action:'Next'}},id:1});
  assert.equal(next().phase,3);assert.equal(next().units.find(u=>u.id==='R02').smokeUntil,0);
});
test('bad arguments, duplicate operations and notification-shaped calls do not mutate the board',async()=>{
  const {host,call}=setup();const read=host.attach('armor',armor);
  for(const bad of [{},{actions:[{unit:'R07',action:'smoke'}]},{actions:[{unit:'R02',action:'smoke'},{unit:'R02',action:'smoke'}]}]){
    const r=await call('armor__unit_action',bad);assert.equal(JSON.parse(r.result.content[0].text).status,'Error');
  }
  assert.equal(await host.handle({jsonrpc:'2.0',method:'tools/call',params:{name:'armor__turn',arguments:{action:'Next'}}}),null);
  assert.deepEqual(read(),armor.initial);
});
test('reject duplicate registrations, unknown methods, invalid tool names and malformed requests',async()=>{
  const {host,call,rpc} = setup();
  host.attach('armor',armor);
  assert.throws(()=>host.attach('armor',armor));
  assert.throws(()=>host.attach('extra',{tools:[armor.tools[0],armor.tools[0]]}));
  assert.equal((await rpc('other')).error.code,-32601);
  assert.equal((await call('bad')).error.code,-32602);
  assert.equal((await host.handle(null)).error.code,-32600);
  assert.equal((await rpc('initialize')).result.serverInfo.name,'mcp-chromebase');
});

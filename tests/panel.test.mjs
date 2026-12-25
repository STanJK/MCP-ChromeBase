// Small DOM and Chrome API doubles exercise wiring only, not browser layout or permissions.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
class Element {
  constructor(tag) { this.style={};this.value='';this.tag=tag; this.children=[]; this.textContent=''; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children=children; }
  add(option) { this.append(option); }
  setAttribute(name,value) { this[name]=value; }
  querySelectorAll(tag){return this.all().filter(e=>e.tag===tag);}
  all() { return [this,...this.children.flatMap(child=>child.all())]; }
}
async function setupPanel() {
  const base = new URL('../extension/',import.meta.url);
  const html = await readFile(new URL('panel.html',base),'utf8');
  const elements = new Map([...html.matchAll(/id="([^"]+)"/g)].map(([,key])=>[key,new Element('div')]));
  globalThis.document = {querySelectorAll:()=>[],getElementById:key=>elements.get(key),createElement:tag=>new Element(tag)};
  globalThis.Option = class extends Element {constructor(label) { super('option'); this.textContent=label; }};
  const data = new Map();
  globalThis.localStorage = {getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)};
  globalThis.chrome = {runtime:{
    getURL:path=>new URL(path,base).href,
    getPackageDirectoryEntry:async()=>({getDirectory(path,options,pass) {
      let done = false;
      pass({createReader:()=>({readEntries(cb){cb(done?[]:[{name:'armor',isDirectory:true}]);done=true;}})});
    }})
  }};
  globalThis.fetch = async url=>new Response(await readFile(fileURLToPath(url)));
  return {elements,data};
}
function event() {
  const listeners=[];
  return {addListener:fn=>listeners.push(fn),emit:value=>listeners.forEach(fn=>fn(value))};
}
function installMessaging() {
  const connected=event();
  const runtime=globalThis.chrome.runtime;
  runtime.id='test-id';
  globalThis.chrome.sidePanel={setPanelBehavior:async()=>{}};
  const messages=[];
  runtime.onConnect=connected;
  runtime.connect=({name})=>{
    const make=()=>({name,onMessage:event(),onDisconnect:event()});
    const panel=make(),worker=make();
    worker.sender={id:runtime.id,url:runtime.getURL('panel.html')};
    let closed=false;
    for(const [a,b] of [[panel,worker],[worker,panel]]) {
      a.disconnect=()=>{
        if(closed) return;
        closed=true;
        queueMicrotask(()=>b.onDisconnect.emit());
      };
      a.postMessage=msg=>{
        if(closed) throw Error('disconnected');
        const copy=JSON.parse(JSON.stringify(msg));
        if (a===worker) messages.push(copy);
        queueMicrotask(()=>{if(!closed)b.onMessage.emit(copy);});
      };
    }
    connected.emit(worker);
    return panel;
  };
  return messages;
}

import {createEngine} from '../extension/engine.mjs';
import {loadPackage} from '../extension/runner.mjs';
function area(){
  const records=new Map();
  return {get:async k=>records.get(k),put:async(k,v)=>records.set(k,structuredClone(v)),remove:async k=>records.delete(k)};
}
async function setup() {
  const {elements}=await setupPanel();
  const messages=installMessaging();
  const get=id=>elements.get(id);
  const runtime=chrome.runtime;
  let serial=0;
  const execute=async(source,input,signal,action)=>{
    if(action==='legacy')return null;
    await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64')+'#'+(++serial));
    let result;
    globalThis.postMessage=v=>{result=JSON.parse(JSON.stringify(v));};
    await globalThis.onmessage({data:structuredClone(input)});
    return result;
  };
  const posted=[];
  const commands=[
    {id:1,method:'initialize',params:{protocolVersion:'2025-06-18'}},
    {method:'notifications/initialized'},
    {id:2,method:'tools/list'},
    {id:'x',method:'tools/call',params:{name:'armor__unit_action',arguments:{actions:[{unit:'R02',action:'smoke'}]}}},
    {id:'y',method:'tools/call',params:{name:'armor__turn',arguments:{action:'Next'}}}
  ];
  let index=0,complete,disconnected=false;
  const done=new Promise(resolve=>{complete=resolve;});
  async function request(url,init){
    if(init.method==='POST') {
      posted.push(JSON.parse(init.body));
      return Response.json({status:'ok'});
    }
    if(index===commands.length) {
      complete();
      return new Promise((resolve,reject)=>init.signal.addEventListener('abort',()=>{
        disconnected=true;reject(init.signal.reason);
      }));
    }
    const n=index++;
    return Response.json({commands:[{request_id:'command-'+n,command_type:'jsonrpc',channel:'main',
      shard_token:'private-token-'+n,headers:{Authorization:['not-for-module']},
      created_at:'2026-01-01T00:00:00Z',response_timeout:'5s',jsonrpc:{jsonrpc:'2.0',...commands[n]}}]});
  }
  const engine=createEngine({settings:area(),secrets:area()},{execute,load:loadPackage,request});
  runtime.onConnect.addListener(port=>{
    const op={until:0};
    port.onMessage.addListener(async msg=>{
      try{port.postMessage({seq:msg.seq,data:await engine.manage(msg,op)});}
      catch(e){port.postMessage({seq:msg.seq,error:e.message});}
    });
  });
  const interval=globalThis.setInterval;
  globalThis.setInterval=()=>{};
  await import('../extension/panel.mjs?test='+crypto.randomUUID());
  globalThis.setInterval=interval;
  const click=label=>get('modules').all().find(e=>e.tag==='button' && e.textContent===label).onclick();
  const smoked=()=>get('modules').all().filter(e=>e.className?.endsWith(' smoke')).map(e=>e.textContent);
  return {get,click,smoked,done,messages,posted,stopped:()=>disconnected};
}
test('panel with simulated browser: enable, default R02, advance twice and disable',async()=>{
  const {click,smoked,get}=await setup();
  await click('启用');
  assert.equal(get('grants').querySelectorAll('input').length,5);
  await click('UnitAction');
  assert.deepEqual(smoked(),[]);
  await click('Turn');
  assert.deepEqual(smoked(),['R02']);
  await click('Turn');
  assert.deepEqual(smoked(),[]);
  await click('停用');
  assert.equal(get('grants').querySelectorAll('input').length,0);
});
test('panel → engine → simulated poll → armor → result → revoke',{timeout:5000},async()=>{
  const {click,smoked,get,done,messages,posted,stopped}=await setup();
  await click('启用');
  get('admin').value='operator-password';
  await get('unlock').onclick();
  get('id').value='tunnel_'+'1'.repeat(32);
  get('key').value='fake-runtime-value';
  get('expiry').value=new Date(Date.now()+86400000).toISOString();
  get('persist').checked=true;
  await get('saveKey').onclick();
  assert.equal(get('key').value,'');
  for(const c of get('grants').querySelectorAll('input'))c.checked=true;
  await get('saveProfile').onclick();
  get('minutes').value='30';
  await get('issue').onclick();
  assert.ok(!get('notice').className.includes('error'),get('notice').textContent);
  await done;
  await get('lock').onclick();
  assert.equal(posted.length,5);
  assert.equal(posted[0].resp_json.result.protocolVersion,'2025-06-18');
  assert.equal(posted[1].resp_type,'notify_ack');
  assert.equal(posted[2].resp_json.result.tools.length,5);
  assert.equal(posted[3].resp_json.id,'x');
  assert.equal(JSON.parse(posted[3].resp_json.result.content[0].text),'Success');
  assert.ok(JSON.parse(posted[4].resp_json.result.content[0].text).events.some(e=>e.type==='smoke'&&e.unit==='R02'));
  assert.deepEqual(smoked(),['R02']);
  assert.doesNotMatch(JSON.stringify([messages,posted]),/fake-runtime-value|private-token|not-for-module|operator-password/);
  await get('revoke').onclick();
  assert.ok(stopped());
});

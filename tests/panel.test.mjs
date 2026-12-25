// Small DOM and Chrome API doubles exercise wiring only, not browser layout or permissions.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
class Element {
  constructor(tag) { this.tag=tag; this.children=[]; this.textContent=''; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children=children; }
  add(option) { this.append(option); }
  setAttribute(name,value) { this[name]=value; }
  all() { return [this,...this.children.flatMap(child=>child.all())]; }
}
async function setupPanel() {
  const base = new URL('../extension/',import.meta.url);
  const html = await readFile(new URL('panel.html',base),'utf8');
  const elements = new Map([...html.matchAll(/id="([^"]+)"/g)].map(([,key])=>[key,new Element('div')]));
  globalThis.document = {getElementById:key=>elements.get(key),createElement:tag=>new Element(tag)};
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
test('side panel wiring with test doubles: enable, list, default R02, two turns, disable',async()=>{
  const {elements}=await setupPanel();
  await import('../extension/panel.mjs');
  const box = elements.get('modules');
  const click = async label=>box.all().find(e=>e.tag==='button' && e.textContent===label).onclick();
  const count = async()=>{
    await elements.get('list').onclick();
    return JSON.parse(elements.get('output').textContent).response.result.tools.length;
  };
  const smoked = ()=>box.all().filter(e=>e.className?.endsWith(' smoke')).map(e=>e.textContent);
  assert.equal(await count(),0);
  await click('启用');
  assert.equal(await count(),3);
  await click('拉烟');
  assert.deepEqual(smoked(),['R02']);
  await click('下一回合');
  assert.deepEqual(smoked(),['R02']);
  await click('下一回合');
  assert.deepEqual(smoked(),[]);
  await click('停用');
  assert.equal(await count(),0);
});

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

test('panel → worker → mocked poll → real armor tool → panel → response → disconnect',
  {timeout:3500},async()=>{
  const {elements,data}=await setupPanel();
  const get=id=>elements.get(id);
  const messages=installMessaging();
  const local=globalThis.fetch, posted=[];
  const inputs=[
    {id:1,method:'initialize',params:{protocolVersion:'2025-06-18'}},
    {method:'notifications/initialized'},
    {id:2,method:'tools/list'},
    {id:'x',method:'tools/call',params:{name:'armor__smoke',arguments:{unit:'r02'}}}
  ];
  let polled=0, stopped=false, reach;
  const done=new Promise(resolve=>{reach=resolve;});
  globalThis.fetch=async(url,init)=>{
    if(url.startsWith('file:')) return local(url);
    if(init.method==='POST') {
      posted.push(JSON.parse(init.body));
      return Response.json({status:'ok'});
    }
    if(polled===inputs.length) {
      reach();
      return new Promise((resolve,reject)=>init.signal.addEventListener('abort',()=>{
        stopped=true;reject(init.signal.reason);
      }));
    }
    const i=polled++;
    return Response.json({commands:[{request_id:'command-'+i,command_type:'jsonrpc',channel:'main',
      shard_token:'private-token-'+i,headers:{Authorization:['not-for-module']},
      created_at:'2026-01-01T00:00:00Z',response_timeout:'5s',jsonrpc:{jsonrpc:'2.0',...inputs[i]}}]});
  };
  await import('../extension/worker.js');
  await import('../extension/panel.mjs?fresh');
  get('connect').onclick();
  assert.match(get('status').textContent,/至少一个/);
  get('share').all().find(el=>el.type==='checkbox').checked=true;
  get('tunnelId').value='tunnel_'+'1'.repeat(32);
  get('key').value='fake-runtime-value';
  get('connect').onclick();
  assert.equal(get('key').value,'');
  assert.equal(get('setup').hidden,true);
  await done;
  assert.equal(posted.length,4);
  assert.match(get('summary').textContent,/armor__smoke/);
  assert.equal(posted[0].resp_json.result.protocolVersion,'2025-06-18');
  assert.equal(posted[1].resp_type,'notify_ack');
  assert.equal(posted[2].resp_json.result.tools.length,3);
  assert.equal(posted[3].resp_json.id,'x');
  assert.deepEqual(JSON.parse(posted[3].resp_json.result.content[0].text).smoke,{r02:2});
  assert.ok(get('modules').all().some(e=>e.textContent==='R02' && e.className==='r smoke'));
  assert.doesNotMatch(JSON.stringify([messages,posted,[...data],get('output').textContent]),
    /fake-runtime-value|private-token|not-for-module/);
  const extra=chrome.runtime.connect({name:'tunnel'});
  extra.postMessage({type:'prepare',id:'unused',key:'unused'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(messages.at(-1).text,/另一个面板/);
  get('stop').onclick();
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(stopped);
  assert.equal(get('status').textContent,'已断开');
});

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
test('side panel wiring with test doubles: enable, list, default R02, two turns, disable',async()=>{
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

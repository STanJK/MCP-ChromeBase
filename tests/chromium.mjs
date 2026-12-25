// Disposable profiles only. The test copy has no permission to reach the API.
import assert from 'node:assert/strict';
import {cp,mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright';

const temp=await mkdtemp(join(tmpdir(),'chromebase-smoke-'));
const root=join(temp,'extension');
await cp(new URL('../extension/',import.meta.url),root,{recursive:true});
const manifest=JSON.parse(await readFile(join(root,'manifest.json')));
manifest.host_permissions=manifest.optional_host_permissions;
delete manifest.optional_host_permissions;
manifest.content_security_policy.extension_pages=manifest.content_security_policy.extension_pages.replace(' https://api.openai.com','');
await writeFile(join(root,'manifest.json'),JSON.stringify(manifest));
const mock=`
const localFetch=fetch.bind(globalThis);
let sent=false;
globalThis.fetch=async (url,opts)=>{
  if(String(url).startsWith('chrome-extension://')) return localFetch(url,opts);
  if(opts.headers.Authorization!=='Bearer test-runtime')return new Response(null,{status:401});
  if(opts.method==='POST'){
    const payload=JSON.parse(opts.body);
    if(!payload.resp_json?.result?.content?.length) return new Response(null,{status:400});
    globalThis.fixtureResult=JSON.parse(payload.resp_json.result.content[0].text).next.phase;
    return Response.json({status:'ok'});
  }
  await new Promise(resolve=>setTimeout(resolve,400));
  if(sent)return new Response(null,{status:204});
  sent=true;
  return Response.json({commands:[{command_type:'jsonrpc',request_id:'request',shard_token:'route',channel:'main',
    jsonrpc:{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'armor__turn',arguments:{action:'Next'}}}}]});
};
`;
const worker=join(root,'worker.js');
await writeFile(worker,mock+'\n'+await readFile(worker,'utf8'));
const waitForAdvance = async sw=>{
  for(let tries=0;tries<80;tries++) {
    const advanced=await sw.evaluate(()=>globalThis.fixtureResult);
    if(advanced) return advanced;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error('No background tool result');
};
const launch=async(expectTurn=0)=>{
  const context=await chromium.launchPersistentContext(join(temp,'profile'),{
    channel:'chromium',headless:true,args:['--disable-extensions-except='+root,'--load-extension='+root]});
  context.setDefaultTimeout(13000);
  context.on('console',m=>{if(m.type()==='error') console.log('Browser error:',m.text().slice(0,200));});
  const sw=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');
  if(expectTurn) assert.equal(await waitForAdvance(sw),expectTurn);
  const page=await context.newPage();
  await context.route('https://chatgpt.com/**',route=>route.fulfill({contentType:'text/html',body:
    '<html style="background:#000"><body><main><div data-final-response style="width:550px">Fixture</div></main></body></html>'}));
  page.on('pageerror',e=>console.log('UI error:',e.message));
  await page.goto('chrome-extension://'+new URL(sw.url()).host+'/panel.html');
  return {context,page,sw};
};
let instance;
try{
  instance=await launch();
  const {context,page}=instance;
  const click=selector=>page.locator(selector).click();
  await page.getByRole('button',{name:'启用',exact:true}).click();
  await page.getByText('第 1 回合',{exact:false}).first().waitFor();
  await page.getByRole('button',{name:'UnitAction',exact:true}).click();
  await page.getByRole('button',{name:'Turn',exact:true}).click();
  await page.locator('.cb-unit[data-unit="R02"][data-smoke="active"]').waitFor();
  assert.equal(await page.locator('.cb-armor-front .cb-unit').count(),12);
  assert.equal(await page.locator('.cb-armor-rear .cb-unit').count(),4);
  assert.equal(await page.locator('.cb-support').count(),1);
  for (const scheme of ['dark','light']) {
    await page.emulateMedia({colorScheme:scheme});
    const preview=await page.locator('.view').evaluate(el=>{
      const style=getComputedStyle(el);
      return [style.backgroundColor,style.borderTopColor];
    });
    assert.deepEqual(preview,scheme==='dark'?['rgb(33, 33, 33)','rgb(255, 255, 255)']:['rgb(255, 255, 255)','rgb(0, 0, 0)']);
  }
  console.log('Chrome sandbox, offscreen worker, state and board passed');
  const chat=await context.newPage();
  await chat.goto('https://chatgpt.com/c/local-fixture');
  await chat.bringToFront();
  const tabId=await page.evaluate(async()=> (await chrome.tabs.query({url:'https://chatgpt.com/*'}))[0].id);
  await page.evaluate(tabId=>new Promise((resolve,reject)=>{
    const port=chrome.runtime.connect({name:'management'});
    port.onMessage.addListener(m=>{
      if(m.seq!==1)return;
      port.disconnect();
      if(m.error)reject(new Error(m.error));else resolve();
    });
    port.postMessage({seq:1,action:'pin',tabId,position:'right',moduleId:'armor'});
  }),tabId);
  const card=chat.locator('body > div');
  await card.waitFor();
  assert.ok(await card.evaluate(node=>!node.shadowRoot && node.offsetWidth>0));
  // Armor side projection fills the available vertical viewport. Its width
  // stays bounded and shrinking the window does not force off-screen edges.
  for(const height of [1040,720]){
    await chat.setViewportSize({width:1280,height});
    await chat.waitForFunction(h=>{
      const r=document.querySelector('body > div')?.getBoundingClientRect();
      return r&&Math.abs(r.top-48)<1&&Math.abs(r.bottom-(h-8))<1;
    },height);
    const rect=await card.boundingBox();
    assert.ok(rect.width<=430&&Math.abs(rect.height-(height-56))<1);
  }

  // Sample rendered pixels from the local fixture without opening the closed shadow root.
  async function expectFrame(surface,ink) {
    const png=await card.screenshot();
    const {inside,edge}=await chat.evaluate(async data=>{
      const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
      const image=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
      const ctx=new OffscreenCanvas(image.width,image.height).getContext('2d');
      ctx.drawImage(image,0,0);
      const sample=y=>Array.from(ctx.getImageData(Math.floor(image.width/2),y,1,1).data.slice(0,3));
      return {inside:sample(8),edge:[sample(0),sample(1)]};
    },png.toString('base64'));
    assert.deepEqual(inside,[surface,surface,surface]);
    assert.ok(edge.some(pixel=>pixel.every(c=>c===ink)),JSON.stringify(edge));
  }
  await expectFrame(0,255);
  await chat.evaluate(()=>document.documentElement.style.backgroundColor='#fff');
  await expectFrame(255,0);
  await chat.evaluate(()=>{
    document.querySelector('main').style.backgroundColor='#212121';
    document.body.classList.add('theme-changed');
  });
  await expectFrame(33,255);
  await chat.evaluate(()=>{
    document.querySelector('main').style.backgroundColor='transparent';
    document.documentElement.style.cssText='--main-surface-primary: #f5f5f5';
  });
  await expectFrame(245,0);
  console.log('Live theme, neutral frames and sidebar palettes passed');
  await chat.evaluate(()=>history.pushState(null,'','/c/other-fixture'));
  await card.waitFor({state:'detached'});
  console.log('Projection and conversation switch passed on a local page fixture');
  await chat.close();
  await click('[data-tab="access"]');
  await page.fill('#admin','test-passphrase');
  await click('#unlock');
  await page.fill('#id','tunnel_'+'a'.repeat(32));
  await page.fill('#key','test-runtime');
  await page.fill('#expiry','2036-01-01T12:00');
  await page.check('#persist');
  await click('#saveKey');
  await page.getByText(/已加密保存/).waitFor();
  await page.check('#grants input[value="armor__turn"]');
  await click('#saveProfile');
  await page.locator('#allow input').waitFor();
  await click('#developer summary');
  await page.selectOption('#devModule','armor');
  await page.fill('#devPassword','wrong-password');
  await click('#devEnable');
  await page.getByText('管理口令不正确',{exact:true}).waitFor();
  assert.equal(await page.locator('#devPassword').inputValue(),'');
  assert.ok(await page.locator('#devStatus').isHidden());
  await page.fill('#devPassword','test-passphrase');
  await click('#devEnable');
  await page.locator('#devStatus').waitFor();
  assert.equal(await page.locator('#devPassword').inputValue(),'');
  await page.check('#auto');
  await click('#issue');
  await page.locator('#revoke').waitFor({state:'visible'});
  await page.close();
  assert.equal(await waitForAdvance(instance.sw),3);
  console.log('Tool executed with panel closed');
  await context.close();
  const entry=join(root,'module','armor','index.mjs');
  const original=await readFile(entry,'utf8');
  const edited=label=>original.replace('export function view(', 'function baseView(')+
    '\nexport function view(s){const v=baseView(s);v.title+=" '+label+'";return v;}\n';
  await writeFile(entry,edited('Restarted'));
  instance=await launch(4);
  console.log('Tool executed after browser restart before opening any panel');
  await instance.page.locator('#devStatus').waitFor();
  await instance.page.getByText(/第 2 回合.*蓝方.*Restarted/).first().waitFor();
  assert.equal(await instance.page.locator('.cb-unit[data-unit="R02"][data-smoke="active"]').count(),0);
  const reload=instance.page.getByRole('button',{name:'重载',exact:true});
  await writeFile(entry,edited('HotReloaded'));
  await reload.click();
  await instance.page.getByText(/第 2 回合.*蓝方.*HotReloaded/).first().waitFor();
  await writeFile(entry,original+'\nthrow new Error("broken fixture");\n');
  await reload.click();
  await instance.page.getByText(/重载失败，已保留/).waitFor();
  assert.ok(await instance.page.getByText(/第 2 回合.*蓝方.*HotReloaded/).first().isVisible());
  await writeFile(entry,original);
  await reload.click();
  await instance.page.getByText(/armor 已重载/).waitFor();
  await instance.page.click('[data-tab="access"]');
  await instance.page.click('#developer summary');
  instance.page.once('dialog',dialog=>dialog.accept());
  await instance.page.click('#devDisable');
  await instance.page.locator('#devStatus').waitFor({state:'hidden'});
  assert.ok(await instance.page.locator('#revoke').isVisible());
  console.log('Verified password, edited package restore, hot reload, failed edit rollback and strict mode');
  await instance.page.click('#revoke');
  await instance.page.getByText(/REVOKED/).waitFor();
  assert.ok(await instance.page.locator('#devStatus').isHidden());
  await instance.context.close();
  instance=await launch();
  await instance.page.getByText(/REVOKED/).waitFor();
  assert.equal(await instance.page.locator('#key').inputValue(),'');
  console.log('Encrypted restart, automatic resume, TTL-preserving grant and revocation passed');
} catch(e) {
  if (instance&&!instance.page.isClosed())console.log('Panel notice:',await instance.page.locator('#notice').textContent().catch(()=>''));
  throw e;
} finally {
  await instance?.context.close();
  await rm(temp,{recursive:true,force:true});
}

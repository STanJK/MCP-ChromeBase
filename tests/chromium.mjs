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
    return Response.json({status:'ok'});
  }
  await new Promise(resolve=>setTimeout(resolve,400));
  if(sent)return new Response(null,{status:204});
  sent=true;
  return Response.json({commands:[{command_type:'jsonrpc',request_id:'request',shard_token:'route',channel:'main',
    jsonrpc:{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'armor__advance'}}}]});
};
`;
const worker=join(root,'worker.js');
await writeFile(worker,mock+'\n'+await readFile(worker,'utf8'));
const launch=async()=>{
  const context=await chromium.launchPersistentContext(join(temp,'profile'),{
    channel:'chromium',headless:true,args:['--disable-extensions-except='+root,'--load-extension='+root]});
  context.setDefaultTimeout(13000);
  context.on('console',m=>{if(m.type()==='error') console.log('Browser error:',m.text().slice(0,200));});
  const sw=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');
  const page=await context.newPage();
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
  await page.getByRole('button',{name:'拉烟',exact:true}).click();
  await page.locator('.smoke').waitFor();
  assert.equal(await page.locator('.smoke').innerText(),'R02');
  console.log('Chrome sandbox, offscreen worker, state and board passed');
  await click('[data-tab="access"]');
  await page.fill('#admin','test-passphrase');
  await click('#unlock');
  await page.fill('#id','tunnel_'+'a'.repeat(32));
  await page.fill('#key','test-runtime');
  await page.fill('#expiry','2036-01-01T12:00');
  await page.check('#persist');
  await click('#saveKey');
  await page.getByText(/已加密保存/).waitFor();
  await page.check('#grants input[value="armor__advance"]');
  await click('#saveProfile');
  await page.locator('#allow input').waitFor();
  await page.check('#auto');
  await click('#issue');
  await page.getByText(/已连接/).first().waitFor();
  await click('[data-tab="board"]');
  await page.getByText(/第 2 回合/).first().waitFor();
  await context.close();
  instance=await launch();
  await instance.page.getByText(/第 3 回合/).first().waitFor();
  assert.equal(await instance.page.locator('.smoke').count(),0);
  await instance.page.click('#revoke');
  await instance.page.getByText(/REVOKED/).waitFor();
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

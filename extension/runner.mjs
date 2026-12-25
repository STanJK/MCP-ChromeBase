import {requireThat,UserError} from './vault.mjs';
import {validModule} from './policy.mjs';

// Concatenated with a single self-contained ES module, only inside the sandbox.
// The trusted host accepts data, never calls functions supplied by the module.
export const adapter = `
;globalThis.onmessage = async ({data}) => {
  try {
    if (data.action === 'catalog') {
      const catalog = tools.map(({name,description,label,inputSchema,example,readOnly})=>
        ({name,description,label,inputSchema,example,readOnly:readOnly===true}));
      postMessage({catalog,initial:typeof initial==='undefined'?{}:initial});
      return;
    }
    let snapshot = data.snapshot;
    let dirty = false;
    const state = {
      read:()=>structuredClone(snapshot),
      write:value=>{ snapshot=structuredClone(value); dirty=true; }
    };
    let value;
    if (data.action==='call') {
      const tool = tools.find(t=>t.name===data.tool);
      if (!tool || typeof tool.run!=='function') throw Error();
      value = await tool.run(data.args,state,{signal:new AbortController().signal});
    }
    const display = typeof view==='function' ? view(structuredClone(snapshot)) : {title:JSON.stringify(snapshot)};
    postMessage({dirty,snapshot,value,display});
  } catch { postMessage({error:'execution'}); }
};
`;

let runner, creating, connected;
const pending = new Map();
export function registerRunner(port) {
  if (runner) { port.disconnect(); return; }
  runner=port;
  port.onMessage.addListener(msg=>pending.get(msg.id)?.(msg));
  port.onDisconnect.addListener(()=>{
    if (runner!==port) return;
    runner=null;
    for (const finish of [...pending.values()]) finish({error:true});
  });
  connected?.();
}
async function ready() {
  if (runner) return;
  if (!creating) creating=(async()=>{
    let timer;
    const arrived=new Promise(resolve=>{connected=resolve;});
    try {
      const url=chrome.runtime.getURL('offscreen.html');
      const contexts=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[url]});
      if (!contexts.length) await chrome.offscreen.createDocument({
        url:'offscreen.html',reasons:['IFRAME_SCRIPTING','WORKERS','BLOBS','LOCAL_STORAGE'],
        justification:'Run bundled modules in isolated frames and migrate previous local game state.'
      });
      if (contexts.length && !runner) chrome.runtime.sendMessage({type:'connect-runner'}).catch(()=>{});
      if (!runner) await Promise.race([arrived,new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(new UserError('模块宿主未就绪')),6000);
      })]);
    } finally { clearTimeout(timer); connected=null; }
  })().finally(()=>{creating=null;});
  return creating;
}

export async function run(source,input,signal,action='run') {
  await ready();
  signal?.throwIfAborted();
  const id=crypto.randomUUID();
  return new Promise((resolve,reject)=>{
    const port=runner;
    function finish(msg) {
      pending.delete(id);
      clearTimeout(timer);
      signal?.removeEventListener('abort',abort);
      if (msg.error) return reject(new UserError('模块调用已中止或超过限制'));
      if (action==='legacy') return resolve(msg.raw);
      try {
        const result=JSON.parse(msg.body);
        if (result?.error==='module') return reject(new UserError('沙箱无法加载本地 Worker'));
        if (!result || result.error) throw Error();
        resolve(result);
      } catch { reject(new UserError('模块执行失败，请检查参数和模块版本')); }
    }
    function abort() {
      try { port.postMessage({id,action:'cancel'}); } catch {}
      finish({error:true});
    }
    const timer=setTimeout(abort,6000);
    signal?.addEventListener('abort',abort,{once:true});
    pending.set(id,finish);
    try { port.postMessage({id,action,source,input}); } catch { finish({error:true}); }
  });
}

export async function loadPackage(id,pin,execute=run) {
  requireThat(validModule(id),'目录名无效');
  async function asset(file) {
    const r=await fetch(chrome.runtime.getURL('module/'+id+'/'+file),{cache:'no-store',redirect:'error'});
    requireThat(r.ok,'缺少模块文件');
    const text=await r.text();
    requireThat(text.length<=1024*1024,'模块过大');
    return text;
  }
  const [raw,js]=await Promise.all([asset('module.json'),asset('index.mjs')]);
  const meta=JSON.parse(raw);
  requireThat(meta.id===id && meta.api===1 && typeof meta.title==='string' && meta.title.length<=80,'模块声明无效');
  const bytes=new TextEncoder().encode(JSON.stringify([raw,js,adapter]));
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
    n=>n.toString(16).padStart(2,'0')).join('');
  requireThat(!pin || digest===pin,'模块已变化，请重审授权');
  const source=js+'\n'+adapter;
  const {catalog,initial}=await execute(source,{action:'catalog'});
  requireThat(Array.isArray(catalog) && catalog.length>0 && catalog.length<=64 &&
    new Set(catalog.map(t=>t.name)).size===catalog.length,'工具清单无效');
  const tools=catalog.map(t=>{
    requireThat(typeof t.name==='string' && /^[a-z][a-z0-9_]{0,49}$/.test(t.name) &&
      typeof t.description==='string' && t.inputSchema?.type==='object','工具声明无效');
    return {name:t.name,description:t.description.slice(0,500),label:String(t.label||t.name).slice(0,40),
      inputSchema:t.inputSchema,example:t.example,readOnly:t.readOnly===true};
  });
  return {id,title:meta.title,digest,source,initial,tools};
}

export function safeView(display) {
  const string=(s,max=140)=>typeof s==='string'?s.slice(0,max):'';
  const view={title:string(display?.title),detail:string(display?.detail,320),
    columns:Math.max(1,Math.min(12,Number.isInteger(display?.columns)?display.columns:6)),
    cells:Array.isArray(display?.cells)?display.cells.slice(0,96).map(c=>({
      text:string(c?.text,16),tone:['r','b'].includes(c?.tone)?c.tone:'',highlight:c?.highlight===true
    })):[]};
  // Optional typed board. Only bounded primitive values cross into the host renderer.
  if(display?.kind==='armor-board'&&display.board&&typeof display.board==='object'){
    const board={};
    const bounded=(n,max,step=1)=>typeof n==='number'&&Number.isFinite(n)
      ?Math.max(0,Math.min(max,Math.floor(n/step)*step)):0;
    for(const team of ['r','b']){
      const source=display.board[team],seen=new Set(),prefix=team.toUpperCase();
      const slot=(u)=>{
        if(!u||typeof u!=='object'||typeof u.id!=='string'||seen.has(u.id))return null;
        const tank=new RegExp('^'+prefix+'0[1-6]$').test(u.id)&&u.kind==='tank';
        const arv=u.id===prefix+'-ARV'&&u.kind==='arv';
        if(!tank&&!arv)return null;
        seen.add(u.id);
        const hp=bounded(u.hp,arv?3:4),dead=u.dead===true||hp===0;
        return {id:u.id,kind:arv?'arv':'tank',hp:dead?0:hp,
          stars:arv?0:bounded(u.stars,2,.5),
          statuses:(arv?['stun','moving','repair_disabled','tow_disabled']:['stun','moving','fire','mobility']).filter(k=>Array.isArray(u.statuses)&&u.statuses.includes(k)),
          smoke:arv?'spent':['ready','active','spent'].includes(u.smoke)?u.smoke:'spent',
          medal:!arv&&u.medal===true,dead,...(u.tow===true?{tow:true}:{}),
          ...(!dead&&(arv?['idle','tow','repair','resupply']:['repair','resupply']).includes(u.work)?{work:u.work}:{})};
      };
      board[team]={front:Array.from({length:6},(_,i)=>slot(source?.front?.[i])),
        rear:Array.from({length:2},(_,i)=>slot(source?.rear?.[i])),
        ...(source?.repairLost===true?{repairLost:true}:{}),
        ...(Number.isInteger(source?.support)&&source.support>=0&&source.support<=1?{support:source.support}:{})};
    }
    Object.assign(view,{kind:'armor-board',board});
  }
  return view;
}

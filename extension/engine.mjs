import {createHost} from './core.mjs';
import {authenticate,requireThat,UserError,vault} from './vault.mjs';
import {auditEntry,issue,permitted,profileRevision,status,toolName,validModule} from './policy.mjs';
import {loadPackage,run,safeView} from './runner.mjs';
import {runTunnel,TunnelError} from './tunnel.mjs';

export function serial() {
  let tail=Promise.resolve();
  return fn=>{
    const task=tail.then(fn);
    tail=task.catch(()=>{});
    return task;
  };
}

// One private Tunnel is one execution principal. Never infer a ChatGPT conversation
// from the active tab. The operator can bind only one current lease to this channel.
export function createEngine({settings,secrets}, {
  execute=run,load=loadPackage,connect=runTunnel,notify=()=>{},now=Date.now,
  request=fetch,schedule=()=>{}
}={}) {
  const credentials=vault(secrets,now), modules=new Map(), queue=serial(), dispatchQueue=serial();
  const host=createHost({getItem:()=>null});
  let config, keyInfo, audit, admin=false, flight, progress='未连接', retryAt=0, loading;
  const save=()=>settings.put('config',config);
  const emit=()=>notify(progress);
  const live=()=>status(config.session,now())==='ACTIVE';
  const idOf=name=>name.split('__')[0];

  // Only the local binding can opt in. Neither the module nor a tool call sets this flag.
  const developing=entry=>admin && Array.isArray(entry?.development?.readOnly);
  const readOnlyNames=mod=>mod.tools.filter(t=>t.readOnly).map(t=>t.name);
  async function attach(entry) {
    const {id,digest}=entry;
    const dev=developing(entry);
    const mod=await load(id,dev ? undefined : digest,execute);
    mod.development=dev;
    if (dev) {
      for (const tool of mod.tools) {
        if (entry.development.readOnly.includes(tool.name)) tool.readOnly=true;
      }
    }
    let snapshot=modules.has(id) ? modules.get(id).snapshot : await settings.get('state/'+id);
    if (snapshot===undefined) {
      const previous=await execute('',id,null,'legacy');
      snapshot=previous==null ? mod.initial : JSON.parse(previous);
    }
    const result=await execute(mod.source,{action:'view',snapshot});
    mod.snapshot=snapshot;
    mod.display=safeView(result.display);
    host.attach(id,{tools:mod.tools.map(tool=>({...tool,
      async run(args,_state,{signal,context}) {
        const result=await execute(mod.source,{action:'call',tool:tool.name,args,snapshot:mod.snapshot},signal);
        context.check();
        if (result.dirty) {
          requireThat(!tool.readOnly && result.dirty===true && result.snapshot!==undefined,'禁止提交此状态');
          await settings.put('state/'+id,result.snapshot);
          mod.snapshot=result.snapshot;
          mod.display=safeView(result.display);
        }
        return result.value;
      }
    }))},{replace:modules.has(id)});
    modules.set(id,mod);
  }
  const view=()=>[...modules.values()].map(({id,title,display})=>({id,title,display}));
  function snapshot() {
    return {
      admin,progress,connected:!!flight,credential:keyInfo,
      development:config.enabled.filter(developing).map(entry=>entry.id),
      profiles:config.profiles,session:config.session,status:status(config.session,now()),
      modules:[...modules.values()].map(({id,title,tools,display})=>({id,title,tools,display})),
      errors:config.enabled.filter(x=>!modules.has(x.id)).map(x=>x.id),audit
    };
  }
  function halt(reason) {
    const old=flight;
    flight=null;
    old?.abort();
    progress=reason;
  }
  async function revoke(reason='已撤销') {
    halt(reason);
    if (config.session && !config.session.revoked) config.session.revoked=now();
    await save();
  }
  async function dispatch(req,{session=null,signal,deadline=Infinity}={}) {
    const local=!session;
    const current=()=>local || (session===config.session && live() && !signal?.aborted);
    const allowed=cap=>current() && (local || permitted(session,modules,cap,now()));
    if (!current()) return {jsonrpc:'2.0',id:req?.id??null,error:{code:-32001,message:'会话已失效'}};
    const cap=typeof req?.params?.name==='string'?req.params.name:'';
    const mod=modules.get(idOf(cap));
    const check=()=>{
      signal?.throwIfAborted();
      requireThat(performance.now()<deadline && allowed(cap) && mod===modules.get(idOf(cap)),'会话或模块已变更');
    };
    const started=performance.now();
    const result=await host.handle(req,{allowed,signal,context:{check}});
    if (req?.method==='tools/call' && result) {
      const denied=!!result.error;
      const event=auditEntry(session,denied?'unknown':cap,denied?'deny':'allow',
        denied?'denied':result.result?.isError?'tool_error':'ok',started);
      await queue(async()=>{
        audit=[event,...audit].slice(0,100);
        await settings.put('audit',audit);
        if (session && current()) { session.lastUsed=now(); await save(); }
        emit();
      });
    }
    return result;
  }

  function complete(controller,error) {
    return queue(async()=>{
      if (flight!==controller) return;
      halt(error instanceof TunnelError ? error.message : '连接中断');
      if (config.session.auto && /网络错误|HTTP (429|5\d\d)/.test(progress)) {
        retryAt=now()+30000;
        progress='网络中断，等待重连';
      } else {
        config.session.auto=false;
        await save();
      }
      emit();
    });
  }
  async function start() {
    const session=config.session;
    requireThat(live() && !flight,'会话已失效或正在连接');
    for (const cap of session.profile.grants) {
      if (session.deny.includes(cap)) continue;
      const id=idOf(cap),mod=modules.get(id);
      // A removed development tool stays invisible. Other approved tools can still resume.
      if (mod?.development && !mod.tools.some(t=>toolName(id,t)===cap)) continue;
      requireThat(permitted(session,modules,cap,now()),'模块已更改，请重新授权');
    }
    const key=await credentials.open(session.binding);
    requireThat(live(),'会话已过期');
    const controller=new AbortController();
    flight=controller;
    retryAt=0;
    progress='正在连接…';
    const {signal}=controller;
    const report=text=>{
      if (flight===controller) { progress=text; emit(); }
    };
    const handle=(req,cancel,deadline)=>dispatchQueue(()=>dispatch(req,{session,signal:cancel,deadline}));
    // Recheck the grant even after a suspended machine resumes during backoff.
    const guardedFetch=(url,init)=>{
      if (signal.aborted || !live() || session!==config.session) {
        controller.abort();
        throw new UserError('会话已到期');
      }
      return request(url,init);
    };
    void connect({id:session.binding.id,key,handle,signal,report,request:guardedFetch})
      .then(()=>complete(controller),err=>complete(controller,err)).catch(()=>halt('无法保存连接状态'));
  }
  function nextExpiry() {
    const times=[keyInfo?.expires,live() && config.session.expires].filter(t=>t && t>now());
    schedule(times.length?Math.min(...times):null);
  }
  async function tick() {
    const before=keyInfo;
    keyInfo=await credentials.metadata();
    if (config.session && !config.session.revoked && (!live() || !keyInfo)) {
      halt('已到期，请重新授权');
      if (!keyInfo && live()) await revoke('密钥不可用，请重新授权');
      else if (config.session.auto) {config.session.auto=false; await save();}
      if (before || !keyInfo) emit();
    } else if (!flight && live() && config.session.auto && now()>=retryAt) {
      const waiting=config.enabled.some(entry=>developing(entry) && !modules.has(entry.id) &&
        config.session.profile.grants.some(cap=>idOf(cap)===entry.id && !config.session.deny.includes(cap)));
      if (waiting) progress='等待开发模块修复，请在模块页重载';
      else {
        try { await start(); }
        catch { await revoke('恢复失败，请检查凭据和模块版本'); }
      }
      emit();
    } else if (before && !keyInfo) emit();
    nextExpiry();
  }
  function boot() {
    return loading ??= queue(async()=>{
      config=await settings.get('config') ?? {enabled:[],profiles:[],session:null};
      audit=await settings.get('audit') ?? [];
      admin=!!await secrets.get('admin');
      for (const entry of config.enabled) {
        try { await attach(entry); } catch { /* keep unavailable packages detached */ }
      }
      await tick();
    });
  }
  async function development(msg) {
    const entry=config.enabled.find(e=>e.id===msg.id);
    requireThat(entry && validModule(msg.id),'请先启用模块');
    const {id}=entry;
    const mod=modules.get(id);
    if (msg.action==='reloadModule') {
      requireThat(developing(entry),'请先为此模块开启开发者模式');
      // attach validates the catalog and the view before replacing the live instance.
      try { await attach(entry); }
      catch { throw new UserError(mod?'重载失败，已保留原模块和棋盘':'重载失败，请检查模块清单、入口和视图'); }
      await tick();
      return;
    }
    requireThat(typeof msg.enabled==='boolean' && msg.enabled!==developing(entry),'开发状态已改变，请刷新');
    if (msg.enabled) {
      await authenticate(secrets,msg.password,{existingOnly:true});
      const readOnly=mod ? readOnlyNames(mod) : entry.readOnly ?? [];
      const next={...entry,development:{readOnly}};
      // Keep the original digest intact. Persist before permitting a changed package.
      const enabled=config.enabled.map(e=>e===entry?next:e);
      await settings.put('config',{...config,enabled});
      config.enabled=enabled;
      if (mod) mod.development=true;
      else {
        try { await attach(next); } catch { /* repair and retry with Reload */ }
      }
    } else {
      const restored={...entry};
      delete restored.development;
      const enabled=config.enabled.map(e=>e===entry?restored:e);
      const discard=!mod || mod.digest!==entry.digest;
      const pin=config.session?.profile.pins[id];
      const revokeSession=live() && pin && (discard || pin!==mod.digest);
      const session=revokeSession ? {...config.session,revoked:now()} : config.session;
      await settings.put('config',{...config,enabled,session});
      config.enabled=enabled;
      if (discard) {
        modules.delete(id);
        host.detach(id);
      } else mod.development=false;
      if (revokeSession) {
        config.session=session;
        halt('已恢复 SHA 校验，版本不匹配，请重新授权');
      }
    }
  }
  async function manage(msg,operator) {
    await boot();
    if (msg.action==='local') {
      requireThat(typeof msg.name==='string','无效的操作');
      return dispatchQueue(()=>dispatch({jsonrpc:'2.0',id:1,method:'tools/call',
        params:{name:msg.name,arguments:msg.args}}));
    }
    const edit=msg.action==='development' || msg.action==='reloadModule';
    const manageOne=()=>queue(async()=>{
      const open=()=>operator.until>now();
      const info=()=>({...snapshot(),unlocked:open(),until:operator.until||0});
      if (msg.action==='info') return info();
      if (msg.action==='lock') { operator.until=0; return info(); }
      if (msg.action==='unlock') {
        await authenticate(secrets,msg.password);
        admin=true;
        operator.until=now()+300000;
        return info();
      }
      if (edit) {
        await development(msg);
      } else if (msg.action==='enable') {
        requireThat(validModule(msg.id) && !config.enabled.some(x=>x.id===msg.id),'模块已绑定');
        await attach({id:msg.id});
        const mod=modules.get(msg.id);
        config.enabled.push({id:msg.id,digest:mod.digest,readOnly:readOnlyNames(mod)});
        await save();
      } else if (msg.action==='disable') {
        if (config.session?.profile.pins[msg.id]) await revoke('关联模块已停用，会话已撤销');
        modules.delete(msg.id);
        host.detach(msg.id);
        config.enabled=config.enabled.filter(x=>x.id!==msg.id);
        await save();
      } else if (msg.action==='revoke') {
        await revoke();
      } else {
        requireThat(open(),'请先解锁管理操作');
        switch(msg.action) {
          case 'credential':
            credentials.validate(msg);
            if (config.session) await revoke('凭据已变更，需新建会话');
            keyInfo=await credentials.save(msg);
            break;
          case 'forget':
            await revoke('密钥已清除');
            await credentials.clear();
            keyInfo=null;
            break;
          case 'profile': {
            const profile=profileRevision(config.profiles,modules,msg);
            config.profiles=[profile,...config.profiles.filter(p=>p.project!==profile.project||p.name!==profile.name)];
            await save();
            break;
          }
          case 'issue': {
            const profile=config.profiles.find(p=>p.id===msg.profileId);
            const next=issue(profile,await credentials.metadata(),msg,now());
            for (const cap of next.profile.grants) {
              if (!next.deny.includes(cap)) requireThat(permitted(next,modules,cap,now()),'模块版本不匹配，请更新授权配置');
            }
            halt('切换会话');
            config.session=next;
            await save();
            try { await start(); }
            catch (err) { await revoke('启动失败，请重新授权'); throw err; }
            break;
          }
          default: throw new UserError('未知管理操作');
        }
      }
      nextExpiry();
      emit();
      return info();
    });
    // Keep reloads between tool calls. Acquire the dispatch queue before the settings queue.
    return edit ? dispatchQueue(manageOne) : manageOne();
  }
  return {boot,manage,view,tick:async()=>{await boot();return queue(tick);}};
}

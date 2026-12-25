import {scanChrome} from './discovery.mjs';
const find=id=>document.getElementById(id);
const el=(tag,text,cls)=>{
  const node=document.createElement(tag);
  if (text!=null) node.textContent=text;
  if(cls)node.className=cls;
  return node;
};
const date=t=>new Date(t).toLocaleString('zh-CN',{hour12:false});
const port=chrome.runtime.connect({name:'management'});
const pending=new Map();
let seq=0, state, found=[], signature='', profileSignature='', timer, disconnected=false;
function notice(text,error=false) {
  find('notice').hidden=!text;
  find('notice').className=error?'error':'';
  find('notice').textContent=text;
}
function send(action,data={}) {
  return new Promise((resolve,reject)=>{
    if(disconnected)throw Error('后台已重启，请重新打开面板');
    const id=++seq;
    pending.set(id,{resolve,reject});
    port.postMessage({...data,action,seq:id});
  });
}
port.onMessage.addListener(msg=>{
  if(msg.changed) {clearTimeout(timer);timer=setTimeout(refresh,100);return;}
  const task=pending.get(msg.seq);
  if (!task)return;
  pending.delete(msg.seq);
  if(msg.error)task.reject(Error(msg.error));else task.resolve(msg.data);
});
port.onDisconnect.addListener(()=>{
  disconnected=true;
  for(const task of pending.values())task.reject(Error('后台已断开'));
  pending.clear();
  notice('后台已断开，点击「重新扫描」恢复面板',true);
});
function action(button,fn) {
  const node=typeof button==='string'?find(button):button;
  node.onclick=async()=>{
    node.disabled=true;
    notice('');
    try {await fn();}
    catch(e){notice(e.message,true);}
    finally {node.disabled=false;}
  };
}
async function refresh(){
  try{paint(await send('info'));}catch(e){notice(e.message,true);}
}
async function change(method,args,text) {
  paint(await send(method,args));
  if(text)notice(text);
}
function check(root,value,text,checked=false) {
  const label=el('label',null,'check'), input=el('input');
  input.type='checkbox';
  input.value=value;
  input.checked=checked;
  label.append(input,el('span',text));
  root.append(label);
}
const checked=(id,yes=true)=>[...find(id).querySelectorAll('input')].filter(i=>i.checked===yes).map(i=>i.value);
function controls(id, tool, update, report) {
  const row = el('div',undefined,'form');
  const keys = Object.keys(tool.inputSchema.properties ?? {});
  let args = () => ({});
  if (keys.length === 1 && Array.isArray(tool.inputSchema.properties[keys[0]].enum)) {
    const key = keys[0], select = el('select');
    select.setAttribute('aria-label', key);
    const choices = tool.inputSchema.properties[key].enum;
    choices.forEach(value => select.add(new Option(String(value), String(value))));
    select.selectedIndex = Math.max(0,choices.indexOf(tool.example?.[key]));
    args = () => ({[key]:choices[select.selectedIndex]});
    row.append(select);
  } else if (keys.length || tool.inputSchema.additionalProperties !== false) {
    const editor = el('textarea');
    editor.setAttribute('aria-label',tool.name + ' JSON 参数');
    editor.value = JSON.stringify(tool.example ?? {});
    args = () => JSON.parse(editor.value);
    row.append(editor);
  }
  const call = el('button',tool.label || tool.name);
  call.title = tool.description;
  call.onclick = async () => {
    call.disabled = true;
    try {
      report('');
      const response = await send('local',{name:id+'__'+tool.name,args:args()});
      const text = response.error?.message ?? response.result?.content?.[0]?.text;
      find('result').textContent = text ?? '无结果';
      if (response.error || response.result?.isError) throw Error(text);
      if (tool.readOnly) report(text);
      await update();
    } catch (e) { report(e.message); }
    finally { call.disabled = false; }
  };
  row.append(call);
  return row;
}
function display(root,v) {
  root.replaceChildren(el('p',v.title));
  if(v.kind==='armor-board'&&v.board&&globalThis.ChromeBaseArmorView){
    root.append(globalThis.ChromeBaseArmorView.render(v.board));
  }else if(v.cells.length){
    const grid=el('div',null,'slots');
    grid.style.gridTemplateColumns='repeat('+v.columns+',minmax(0,1fr))';
    for(const cell of v.cells)grid.append(el('span',cell.text,cell.tone+(cell.highlight?' smoke':'')));
    root.append(grid);
  }
  if(v.detail)root.append(el('p',v.detail));
}
const views=new Map();
function renderModules(){
  const items=new Map(found.map(x=>[x.id,x]));
  for(const mod of state.modules)items.set(mod.id,mod);
  for(const id of state.errors)items.set(id,{id,error:state.development.includes(id)?
    '开发模块加载失败，修复文件后点「重载」。':'文件缺失或版本已改变，请先停用，再重新审核。',stale:true});
  const previous=find('viewModule').value;
  find('viewModule').replaceChildren(...state.modules.map(m=>new Option(m.title,m.id)));
  if(state.modules.some(m=>m.id===previous))find('viewModule').value=previous;
  find('pin').disabled=!state.modules.length;
  views.clear();
  find('modules').replaceChildren();
  for(const mod of items.values()) {
    const card=el('article'),head=el('div',null,'line'),title=el('div');
    const active=!!mod.tools || mod.stale;
    title.append(el('small',mod.id),el('h2',mod.title||'模块未加载'));
    head.append(title);card.append(head);
    if(mod.error)card.append(el('p',mod.error,'error'));
    if(state.development.includes(mod.id)) {
      const reload=el('button','重载','primary');
      reload.title='重新读取模块文件，保留当前棋盘和会话';
      action(reload,()=>change('reloadModule',{id:mod.id},mod.id+' 已重载'));
      head.append(reload);
    }
    if(!mod.error || mod.stale) {
      const btn=el('button',active?'停用':'启用',active?'':'primary');
      action(btn,async()=>{
        if(active && state.status==='ACTIVE' && state.session.profile.pins[mod.id] &&
            !confirm('停用此模块将撤销当前会话，是否继续？'))return;
        await change(active?'disable':'enable',{id:mod.id});
      });
      head.append(btn);
    }
    if(mod.tools) {
      const view=el('div',null,'view'),actions=el('div',null,'actions'),message=el('p');
      views.set(mod.id,view);
      for(const tool of mod.tools)actions.append(controls(mod.id,tool,refresh,text=>{message.textContent=text;}));
      card.append(view,actions,message);
    }
    find('modules').append(card);
  }
}

function selectProfile(){
  const profile=state.profiles.find(p=>p.id===find('profiles').value);
  find('project').value=profile?.project??'本机';
  find('name').value=profile?.name??'默认';
  find('grants').replaceChildren();find('allow').replaceChildren();
  for(const mod of state.modules) {
    find('grants').append(el('small',mod.title));
    for(const tool of mod.tools) {
      const cap=mod.id+'__'+tool.name;
      check(find('grants'),cap,tool.label+' · '+cap,!!profile?.grants.includes(cap));
    }
  }
  if(!state.modules.length)find('grants').append(el('p','请先到「模块」启用至少一个模块。'));
  for(const cap of profile?.grants??[])check(find('allow'),cap,cap,true);
  find('profileEditor').open=!profile;
}
find('profiles').onchange=selectProfile;

function selectDeveloper(){
  const active=state.development.includes(find('devModule').value);
  find('devPassword').value='';
  find('devStart').hidden=active;
  find('devStop').hidden=!active;
}
find('devModule').onchange=selectDeveloper;
function developerControls(){
  const ids=[...state.modules.map(m=>m.id),...state.errors];
  const select=find('devModule'),previous=select.value;
  select.replaceChildren(...ids.map(id=>new Option(id+(state.development.includes(id)?' · 开发中':''),id)));
  if(ids.includes(previous))select.value=previous;
  find('devStatus').hidden=!state.development.length;
  find('devStatus').textContent='开发者模式 · 跳过 SHA 校验 · '+state.development.join('、');
  find('devHint').textContent=!state.admin?'请先设置管理口令。':!ids.length?'请先启用一个模块。':'';
  find('devControls').hidden=!state.admin || !ids.length;
  selectDeveloper();
}

function paint(next) {
  state=next;
  const {session:s,credential:c}=state;
  find('status').textContent=state.progress;
  find('session').textContent=s ?
    s.profile.project+' / '+s.profile.name+' @'+s.profile.revision+' · '+state.status+
    '\n到期 '+date(s.expires)+(s.auto?' · 自动恢复':'')+
    (s.deny.length?'\n本次禁用 '+s.deny.join('、'):'')+
    (s.lastUsed?'\n上次使用 '+date(s.lastUsed):'') : '本地模式 · 尚未签发会话';
  find('revoke').hidden=state.status!=='ACTIVE';
  find('login').hidden=state.unlocked;
  find('lock').hidden=!state.unlocked;
  find('unlock').textContent=state.admin?'解锁':'设置';
  find('adminHint').textContent=state.unlocked?'已解锁，截止 '+date(state.until):
    state.admin?'解锁后可管理凭据、修改授权和签发会话。':'首次使用请设置本机管理口令。它只用于授权管理，不参与密钥加密。';
  find('forget').hidden=!c;
  find('meta').textContent=c?(c.persist?'已加密保存':'仅后台内存')+' · '+c.id.slice(-8)+' · '+date(c.expires)+' 失效':'尚未配置运行密钥';
  if(c && !find('id').value)find('id').value=c.id;
  find('auto').disabled=!c?.persist;
  if(!c?.persist)find('auto').checked=false;
  const catalog=state.modules.map(m=>[m.id,m.title,m.tools]);
  const sig=JSON.stringify([catalog,state.errors,state.admin,state.development]);
  if(signature!==sig) {
    signature=sig;
    renderModules();
    developerControls();
  }
  const revisions=JSON.stringify([catalog,state.profiles.map(p=>p.id)]);
  if(profileSignature!==revisions) {
    profileSignature=revisions;
    const selected=find('profiles').value;
    const denied=checked('allow',false);
    find('profiles').replaceChildren(...state.profiles.map(p=>new Option(p.project+' / '+p.name+' @'+p.revision,p.id)),new Option('新建配置',''));
    if(selected&&state.profiles.some(p=>p.id===selected))find('profiles').value=selected;
    selectProfile();
    if(selected && selected===find('profiles').value)
      for(const input of find('allow').querySelectorAll('input'))if(denied.includes(input.value))input.checked=false;
  }
  for(const mod of state.modules)display(views.get(mod.id),mod.display);
  find('audit').replaceChildren(...state.audit.map(a=>{
    const item=el('div');
    item.append(el('b',a.capability+' · '+a.result),el('p',date(a.at)+' · '+a.ms+' ms'),
      el('small',a.project+' / '+a.session.slice(0,8)+' · '+a.decision));
    return item;
  }));
}
for(const tab of document.querySelectorAll('[data-tab]')) tab.onclick=()=>{
  find('devPassword').value='';
  for(const node of document.querySelectorAll('main'))node.hidden=node.id!==tab.dataset.tab;
  for(const node of document.querySelectorAll('[data-tab]'))node.setAttribute('aria-pressed',String(node===tab));
  notice('');
};
action('unlock',async()=>{
  const password=find('admin').value;
  find('admin').value='';
  await change('unlock',{password});
  if(!state.credential)find('editor').open=true;
});
action('lock',async()=>{
  find('devPassword').value='';
  find('key').value='';
  await change('lock');
});
action('devEnable',async()=>{
  const id=find('devModule').value,password=find('devPassword').value;
  find('devPassword').value='';
  await change('development',{id,enabled:true,password},id+' 已开启开发者模式');
});
action('devDisable',async()=>{
  const id=find('devModule').value;
  if(!confirm('恢复 '+id+' 的 SHA 校验？版本不符时会卸载模块并撤销关联会话。'))return;
  await change('development',{id,enabled:false},id+' 已恢复 SHA 校验');
});
action('saveKey',async()=>{
  if(state.credential && !confirm('替换凭据会移除旧密钥并撤销现有会话，继续？'))return;
  const key=find('key').value.trim();
  find('key').value='';
  await change('credential',{id:find('id').value.trim(),key,persist:find('persist').checked,
    expires:new Date(find('expiry').value).getTime()},'已保存，请核对授权并签发会话');
  find('editor').open=false;
});
action('forget',async()=>{
  if(!confirm('撤销当前会话并删除本机凭据？'))return;
  await change('forget');
  find('key').value='';find('id').value='';
});
action('saveProfile',async()=>{
  await change('profile',{project:find('project').value,name:find('name').value,allow:checked('grants')},'新版本已保存，当前会话权限不变');
  find('profiles').value=state.profiles[0].id;
  selectProfile();
});
action('issue',async()=>{
  if(state.status==='ACTIVE' && !confirm('签发新会话将替换当前会话。继续？'))return;
  await change('issue',{profileId:find('profiles').value,minutes:Number(find('minutes').value),
    auto:find('auto').checked,deny:checked('allow',false)});
});
action('revoke',()=>change('revoke'));
action('scan',()=>location.reload());
action('pin',async()=>{
  if(!await chrome.permissions.request({origins:['https://chatgpt.com/*']})) throw Error('未授权网页显示');
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  await send('pin',{tabId:tab.id,position:find('position').value,moduleId:find('viewModule').value});
  notice('已投放。可收起侧栏，拖动网页卡片标题移动。');
});
action('unpin',async()=>{await send('unpin');notice('已收回网页显示');});
setInterval(()=>{if(state?.unlocked && state.until<=Date.now())void refresh();},3000);
try {found=await scanChrome();}catch {notice('目录扫描失败，请从扩展选项页重试。',true);}
await refresh();

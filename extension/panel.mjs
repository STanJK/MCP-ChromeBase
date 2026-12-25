import {scanChrome} from './discovery.mjs';
import {createHost} from './core.mjs';
import {validId} from './tunnel.mjs';
const host = createHost(localStorage);
const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const find = id => document.getElementById(id);
let seq = 0, session = null, sealed = false;
const entries = new Map();

// Wipe the setup UI before the first dynamic import. Re-entering a key needs a clean page.
function sealSetup() {
  if (sealed) return;
  sealed = true;
  find('key').value = '';
  find('setup').hidden = true;
  find('setup').replaceChildren();
  find('again').hidden = !!session;
}
async function rpc(method, params = {}) {
  const request = {jsonrpc:'2.0', id:++seq, method, params};
  const response = await host.handle(request);
  const error = response.error?.message || (response.result?.isError && response.result.content[0].text);
  find('summary').className = error ? 'error' : '';
  find('summary').textContent = error || (method === 'tools/list'
    ? '已注册 ' + response.result.tools.length + ' 个工具'
    : params.name + ' · 完成');
  find('output').textContent = JSON.stringify({request, response}, null, 2);
}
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
      await rpc('tools/call', {name:id+'__'+tool.name, arguments:args()});
      update();
    } catch (e) { report(e.message); }
    finally { call.disabled = false; }
  };
  row.append(call);
  return row;
}
function card({id, title, error}) {
  const box = el('article'), head = el('div',undefined,'line'), label = el('div');
  label.append(el('small',id),el('h2',title ?? '未识别的模块'));
  head.append(label);
  const output = el('div'), warning = el('div',error,'error');
  box.append(head,output,warning);
  if (error) return box;
  const toggle = el('button','启用','primary');
  head.append(toggle);
  let active = false;
  const report = text => { warning.textContent = text; };
  const check = el('input');
  check.type = 'checkbox';
  const choice = el('label');
  choice.append(check,el('span',title + ' (' + id + ')'));
  find('share').append(choice);
  const entry = {check,toggle,activate,refresh:null};
  entries.set(id,entry);
  toggle.onclick = () => activate();
  async function activate() {
    sealSetup();
    toggle.disabled = true;
    report('');
    output.replaceChildren();
    try {
      if (active) {
        entry.refresh = null;
        host.detach(id);
        active = false;
      } else {
        const plugin = await import(chrome.runtime.getURL('module/'+id+'/index.mjs'));
        const read = host.attach(id,plugin);
        const view = el('div',undefined,'view'), actions = el('div',undefined,'actions');
        const update = () => {
          view.replaceChildren();
          if (plugin.render) plugin.render(view,read());
          else view.textContent = JSON.stringify(read());
        };
        update();
        for (const tool of plugin.tools) actions.append(controls(id,tool,update,report));
        output.append(view,actions);
        entry.refresh = update;
        active = true;
      }
    } catch (e) {
      host.detach(id);
      active = false;
      report(e.message);
    } finally {
      toggle.textContent = active ? '停用' : '启用';
      toggle.className = active ? '' : 'primary';
      toggle.disabled = !!session;
    }
    return active;
  }
  return box;
}
find('list').onclick = () => rpc('tools/list');
find('rescan').onclick = () => location.reload();
const root = find('modules');
try {
  const items = await scanChrome();
  root.replaceChildren(...items.map(card));
  find('connect').disabled = !entries.size;
  if (!items.length) root.textContent = 'module/ 目录为空。放入模块后重新扫描。';
} catch (e) {
  root.replaceChildren(el('p','读取 module/ 失败。请在扩展管理页重新加载，或从扩展选项页重试。' + e.message,'error'));
}

const status = text => { find('status').textContent = text; };
find('again').onclick = () => location.reload();
find('stop').onclick = () => session?.stop('已断开');
find('connect').onclick = () => {
  if (sealed || session) return;
  const selected = [...entries.values()].filter(entry => entry.check.checked);
  if (!selected.length) return status('请选择至少一个可信模块');
  const id = find('tunnelId').value.trim();
  if (!validId(id) || !find('key').value.trim()) return status('请检查 Tunnel ID 和运行密钥');
  const port = chrome.runtime.connect({name:'tunnel'});
  const jobs = new Map();
  const current = {stop};
  session = current;
  function stop(reason) {
    if (session !== current) return;
    session = null;
    for (const job of jobs.values()) job.abort();
    jobs.clear();
    port.disconnect();
    for (const entry of entries.values()) entry.toggle.disabled = false;
    find('stop').hidden = true;
    find('again').hidden = false;
    status(reason);
  }
  for (const entry of entries.values()) entry.toggle.disabled = true;
  find('stop').hidden = false;
  status('准备连接…');
  port.onDisconnect.addListener(() => stop('后台连接已关闭'));
  port.onMessage.addListener(async msg => {
    if (session !== current) return;
    if (msg.type === 'error') return stop(msg.text);
    if (msg.type === 'status') return status(msg.text);
    if (msg.type === 'cancel') return jobs.get(msg.seq)?.abort();
    if (msg.type === 'ready') {
      for (const entry of selected) {
        if (!await entry.activate()) return stop('模块加载失败，未连接');
        if (session !== current) return;
      }
      port.postMessage({type:'start'});
    }
    if (msg.type !== 'rpc') return;
    const job = new AbortController();
    jobs.set(msg.seq,job);
    try {
      const request = msg.request;
      const response = await host.handle(request,{signal:job.signal,expires:msg.expires});
      if (session !== current || job.signal.aborted) return;
      port.postMessage({type:'reply',seq:msg.seq,response});
      // Do not store remote JSON-RPC arguments, results or metadata in the inspector.
      const method = ['tools/list','tools/call','initialize','ping'].includes(request.method)
        ? request.method : 'MCP';
      const name = request.params?.name;
      const action = method === 'tools/call' && typeof name === 'string' && /^[a-z0-9_-]{1,92}$/.test(name)
        ? name : method;
      find('summary').textContent = '远端 · ' + action +
        (response?.error || response?.result?.isError ? ' · 失败' : ' · 已处理');
      find('output').textContent = '远端请求仅显示方法和处理状态。';
      if (method === 'tools/call') {
        for (const entry of selected) {
          try { entry.refresh?.(); } catch { status('模块视图刷新失败'); }
        }
      }
    } catch {
      stop('远端请求处理失败，已断开');
    } finally {
      jobs.delete(msg.seq);
    }
  });
  try {
    port.postMessage({type:'prepare',id,key:find('key').value.trim()});
  } catch {
    stop('无法连接扩展后台');
  } finally {
    sealSetup();
  }
};

import {scanChrome} from './discovery.mjs';
import {createHost} from './core.mjs';
const host = createHost(localStorage);
const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const find = id => document.getElementById(id);
let seq = 0;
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
  toggle.onclick = async () => {
    toggle.disabled = true;
    report('');
    output.replaceChildren();
    try {
      if (active) {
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
        active = true;
      }
    } catch (e) {
      host.detach(id);
      active = false;
      report(e.message);
    } finally {
      toggle.textContent = active ? '停用' : '启用';
      toggle.className = active ? '' : 'primary';
      toggle.disabled = false;
    }
  };
  return box;
}
find('list').onclick = () => rpc('tools/list');
find('rescan').onclick = () => location.reload();
const root = find('modules');
try {
  const items = await scanChrome();
  root.replaceChildren(...items.map(card));
  if (!items.length) root.textContent = 'module/ 目录为空。放入模块后重新扫描。';
} catch (e) {
  root.replaceChildren(el('p','读取 module/ 失败。请在扩展管理页重新加载，或从扩展选项页重试。' + e.message,'error'));
}

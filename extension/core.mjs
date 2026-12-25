const isRecord = v => v !== null && typeof v === 'object' && !Array.isArray(v);

// In-process subset used to test tool discovery and dispatch. No network listener.
export function createHost(storage) {
  const active = new Map();
  function attach(id, plugin, {replace=false}={}) {
    if (!/^[a-z][a-z0-9-]{0,39}$/.test(id) || (active.has(id) && !replace)) throw Error('模块 ID 无效或重复');
    const tools = new Map();
    for (const tool of plugin.tools ?? []) {
      if (!/^[a-z][a-z0-9_]{0,49}$/.test(tool?.name ?? '') || tools.has(tool.name) ||
          !tool.description || typeof tool.run !== 'function' || tool.inputSchema?.type !== 'object')
        throw Error('工具声明无效或重名');
      tools.set(tool.name, tool);
    }
    if (!tools.size) throw Error('模块没有导出工具');
    const key = 'lab.v1/' + id;
    const read = () => JSON.parse(storage.getItem(key) ?? 'null') ?? structuredClone(plugin.initial ?? {});
    const state = { read, write(value) { storage.setItem(key, JSON.stringify(value)); } };
    active.set(id, {tools, state});
    return read;
  }
  function list(allowed) {
    const result = [];
    for (const [id, mod] of active) {
      for (const [name, tool] of mod.tools) {
        if (allowed(id+'__'+name)) result.push({name:id+'__'+name, description:tool.description,
          inputSchema:tool.inputSchema, annotations:{readOnlyHint:tool.readOnly===true}});
      }
    }
    return result;
  }
  async function handle(req, {signal,expires,allowed=()=>true,context} = {}) {
    const base = {jsonrpc:'2.0', id:req?.id ?? null};
    const fail = (code, message) => ({...base, error:{code, message}});
    if (!isRecord(req) || req.jsonrpc !== '2.0' || typeof req.method !== 'string' ||
        ('id' in req && !['number','string'].includes(typeof req.id))) return fail(-32600, '请求格式无效');
    if (!('id' in req)) return null;
    if (req.method === 'ping') return {...base, result:{}};
    if (req.method === 'initialize') return {...base, result:{
      protocolVersion:['2025-03-26','2025-06-18','2025-11-25'].includes(req.params?.protocolVersion)
        ? req.params.protocolVersion : '2025-11-25',
      capabilities:{tools:{}}, serverInfo:{name:'mcp-chromebase',version:'0.3.2'}
    }};
    if (req.method === 'tools/list') return {...base, result:{tools:list(allowed)}};
    if (req.method !== 'tools/call') return fail(-32601, '未实现该方法');
    const { name, arguments:args = {} } = req.params ?? {};
    if (typeof name !== 'string' || !isRecord(args)) return fail(-32602, '请提供工具名和参数对象');
    const cut = name.indexOf('__');
    const mod = cut > 0 && active.get(name.slice(0,cut));
    const tool = mod?.tools?.get(name.slice(cut+2));
    if (!tool || !allowed(name)) return fail(-32602, '工具未启用或不存在');
    try {
      const check = () => {
        signal?.throwIfAborted();
        if (expires != null && performance.timeOrigin + performance.now() >= expires) throw Error('请求已超时');
      };
      check();
      const state = {read:mod.state.read,write(value) { check(); mod.state.write(value); }};
      const value = await tool.run(args, state, {signal,context});
      return {...base, result:{content:[{type:'text',text:JSON.stringify(value ?? null)}]}};
    } catch (error) {
      return {...base, result:{isError:true,content:[{type:'text',text:String(error.message ?? error)}]}};
    }
  }
  return { attach, detach:id=>active.delete(id), handle };
}

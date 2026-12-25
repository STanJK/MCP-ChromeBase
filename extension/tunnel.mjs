// Secure MCP Tunnel, main channel only. See openai/tunnel-client docs/protocol.md.
const SHARD = 'X-Tunnel-Shard-Token';
const validShard = t => typeof t === 'string' && /^[\x21-\x2b\x2d-\x7e]{1,4096}$/.test(t);
const duration = {ns:1n, us:1000n, ms:1000000n, s:1000000000n, m:60000000000n, h:3600000000000n};
export const validId = id => typeof id === 'string' && /^tunnel_(?:[a-z0-9]{4}_)?[a-z0-9]{32}$/.test(id);
export class TunnelError extends Error {}

export function timeoutMs(value) {
  const match = typeof value === 'string' && /^(\d+)(ns|us|ms|s|m|h)$/.exec(value);
  if (!match) return Infinity;
  const digits = match[1].replace(/^0+/, '') || '0';
  if (digits.length > 19) return Infinity;
  const ns = BigInt(digits) * duration[match[2]];
  return ns > 9223372036854775807n ? Infinity : Number(ns) / 1e6;
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const cancel = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    signal.addEventListener('abort', cancel, {once:true});
  });
}

function retryDelay(res, attempt) {
  const jitter = Math.random() * 250;
  const local = Math.min(8000, 500 * 2 ** attempt);
  const value = [429,503].includes(res?.status) && res.headers.get('Retry-After');
  let server = 0;
  if (value && /^\d+$/.test(value)) server = Number(value) * 1000;
  else if (value && value.endsWith(' GMT')) server = Date.parse(value) - Date.now() || 0;
  return Math.max(local, Math.min(server,60000)) + jitter;
}

// All secrets and routing hints stay on the network side of the port.
export async function runTunnel({id, key, handle, signal, report = () => {},
  request = fetch, sleep = wait, now = () => performance.now()}) {
  if (!validId(id) || typeof key !== 'string' || !/^[!-~]{1,1024}$/.test(key))
    throw new TunnelError('请检查 Tunnel ID 和运行密钥');
  const base = 'https://api.openai.com/v1/tunnels/' + id;
  const common = {
    Authorization:'Bearer ' + key,
    'X-Tunnel-Client-Name':'mcp-chromebase',
    'X-Tunnel-Client-Version':'0.2.0',
    'X-Tunnel-Client-Instance-Id':crypto.randomUUID(),
    'X-Tunnel-MCP-Server-Info':JSON.stringify({version:1,channels:[{name:'main',proc_affinity:true}]})
  };
  let hint;
  const seen = new Set();
  async function exchange(body, token, cancel) {
    const poll = body === undefined;
    const url = base + (poll ? '/poll?limit=1&timeout_ms=12000&channel=main' : '/response');
    const headers = {...common};
    if (token) headers[SHARD] = token;
    if (!poll) headers['Content-Type'] = 'application/json';
    for (let attempt = 0; ; attempt++) {
      cancel.throwIfAborted();
      let res;
      try {
        res = await request(url, {
          method:poll ? 'GET' : 'POST', headers, body, credentials:'omit',
          cache:'no-store', redirect:'error', referrerPolicy:'no-referrer',
          signal:AbortSignal.any([cancel, AbortSignal.timeout(poll ? 22000 : 12000)])
        });
      } catch {
        cancel.throwIfAborted();
      }
      const received = now();
      const status = res?.status;
      if (status === 200 || (poll && status === 204)) {
        let commands = [];
        if (poll && status === 200) {
          try { commands = (await res.json()).commands; }
          catch { throw new TunnelError('轮询未收到有效 JSON'); }
          if (!Array.isArray(commands)) throw new TunnelError('轮询缺少命令列表');
        } else {
          await res.body?.cancel();
        }
        cancel.throwIfAborted();
        const next = res.headers.get(SHARD);
        if (validShard(next)) hint = next;
        return {commands, received};
      }
      await res?.body?.cancel();
      if (!poll && status === 404) return null;
      if (status === 401 || status === 403)
        throw new TunnelError('HTTP ' + status + ' · 检查组织、运行密钥和 Tunnels Read + Use 权限');
      const retry = !res || (poll ? status === 429 || status >= 500 : [408,429,502,503,504].includes(status));
      const reason = (poll ? '轮询' : '回传') + (res ? ' HTTP ' + status : '网络错误');
      if (!retry || attempt >= (poll ? 5 : 2)) throw new TunnelError(reason + '，已停止');
      let delay = retryDelay(res,attempt);
      // Report long waits in chunks so the panel also sees progress during backoff.
      while (delay > 0) {
        report(reason + '，' + Math.ceil(delay/1000) + ' 秒后重试');
        const part = Math.min(delay,12000);
        await sleep(part,cancel);
        delay -= part;
      }
    }
  }

  async function processCommand(cmd, received) {
    if (!cmd || typeof cmd.request_id !== 'string' || !cmd.request_id || !validShard(cmd.shard_token))
      throw new TunnelError('缺少合法的请求标识或路由信息，已停止');
    const {request_id, channel = 'main', command_type, jsonrpc} = cmd;
    if (channel !== 'main' || !['jsonrpc','session_termination'].includes(command_type)) {
      report('已跳过不支持的命令或通道');
      return;
    }
    const deadline = received + timeoutMs(cmd.response_timeout);
    const remaining = deadline - now();
    if (remaining <= 0 || seen.has(request_id)) return;
    // Never rerun an operation on a POST retry or a recent duplicate delivery.
    seen.add(request_id);
    if (seen.size > 256) seen.delete(seen.values().next().value);
    const cancel = remaining <= 2147483647
      ? AbortSignal.any([signal, AbortSignal.timeout(Math.ceil(remaining))]) : signal;
    const payload = {request_id,channel};
    try {
      if (command_type === 'session_termination') {
        // This host is stateless at the MCP session layer. Game state is independent.
        Object.assign(payload,{resp_type:'session_termination_response',resp_code:204});
      } else {
        if (!jsonrpc || typeof jsonrpc !== 'object' || Array.isArray(jsonrpc))
          throw new TunnelError('无效的 JSON-RPC 命令');
        const result = await handle(jsonrpc, cancel, deadline);
        if (result === null) Object.assign(payload,{resp_type:'notify_ack',resp_code:202});
        else Object.assign(payload,{resp_type:'jsonrpc_response',resp_code:200,
          resp_json:result,resp_headers:{'Content-Type':['application/json']}});
      }
      if (now() >= deadline) return;
      const posted = await exchange(JSON.stringify(payload),cmd.shard_token,cancel);
      report(posted ? '已连接 · 已回传结果' : '已连接 · 请求已结束，未重放');
    } catch (error) {
      if (signal.aborted || !cancel.aborted) throw error;
      report('请求已超时，未重放');
    }
  }

  report('正在连接…');
  while (!signal.aborted) {
    const {commands,received} = await exchange(undefined,hint,signal);
    report('已连接 · 正在监听');
    for (const command of commands) {
      signal.throwIfAborted();
      await processCommand(command,received);
    }
  }
}

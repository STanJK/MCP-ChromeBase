import test from 'node:test';
import assert from 'node:assert/strict';
import {runTunnel,validId,timeoutMs} from '../extension/tunnel.mjs';
import {createHost} from '../extension/core.mjs';
import * as armor from '../extension/module/armor/index.mjs';

const id = 'tunnel_ab12_' + 'a'.repeat(32);
const key = 'test-only-placeholder';
const shard = 'X-Tunnel-Shard-Token';
const response = (status, hint) => new Response(null,{status,headers:hint ? {[shard]:hint} : {}});
const command = (n,method='ping',params={}) => ({
  command_type:'jsonrpc', request_id:'req-'+n, shard_token:'original-'+n,
  channel:'main', created_at:'2026-01-01T00:00:00Z',
  jsonrpc:{jsonrpc:'2.0',id:n,method,params}
});
const poll = (...commands) => Response.json({commands},{headers:{[shard]:'poll-hint'}});
const advance = () => command(0,'tools/call',{name:'armor__turn',arguments:{action:'Next'}});
function client(steps, options={}) {
  const controller = new AbortController(), traffic=[], reports=[], waits=[];
  let state = null;
  const host=createHost({getItem:()=>state,setItem:(k,v)=>{state=v;}});
  const read=host.attach('armor',armor);
  const run=()=>runTunnel({id,key,signal:controller.signal,
    handle:request=>host.handle(request),report:text=>reports.push(text),
    sleep:async ms=>waits.push(ms),
    request:async(url,init)=>{
      traffic.push({url,...init});
      if (!steps.length) {
        controller.abort();
        throw controller.signal.reason;
      }
      const step=steps.shift();
      return typeof step === 'function' ? step(init) : step;
    },...options});
  const drain=async()=>{
    await assert.rejects(run(),{name:'AbortError'});
    assert.equal(steps.length,0);
    traffic.pop(); // test driver stopped on the next poll
  };
  return {traffic,reports,waits,read,run,drain,controller};
}

test('accept both IDs, reject URL fragments and never connect with malformed credentials',async()=>{
  assert.equal(validId(id),true);
  assert.equal(validId('tunnel_'+'b'.repeat(32)),true);
  assert.equal(validId(id+'/other'),false);
  for(const options of [{id:'https://example.org'}, {key:'x\nbad-header'}]){
    const c=client([],options);
    await assert.rejects(c.run(),/检查/);
    assert.equal(c.traffic.length,0);
  }
});

test('poll and command routing tokens are distinct, and only the original RPC reaches the host',async()=>{
  const cmd=command(0,'tools/list');
  cmd.headers={Authorization:['redact-me']};
  const c=client([response(204,'first'),poll(cmd),response(200,'next'),response(204)]);
  await c.drain();
  const [a,b,p,d]=c.traffic;
  assert.equal(a.url,'https://api.openai.com/v1/tunnels/'+id+'/poll?limit=1&timeout_ms=12000&channel=main');
  assert.equal(a.headers[shard],undefined);
  assert.equal(b.headers[shard],'first');
  assert.equal(p.headers[shard],'original-0');
  assert.equal(d.headers[shard],'next');
  assert.equal(p.url,'https://api.openai.com/v1/tunnels/'+id+'/response');
  for (const r of c.traffic) {
    assert.equal(r.headers.Authorization,'Bearer '+key);
    assert.equal(r.credentials,'omit');
    assert.equal(r.redirect,'error');
    assert.equal(r.cache,'no-store');
  }
  const data=JSON.parse(p.body);
  assert.equal(data.request_id,'req-0');
  assert.equal(data.resp_json.id,0);
  assert.equal(data.resp_json.result.tools.length,5);
  assert.equal(data.resp_headers['Content-Type'][0],'application/json');
  assert.doesNotMatch(p.body+JSON.stringify(c.reports),/redact-me|original-0|test-only-placeholder/);
});

test('one poll may return a batch, including notifications, session end and unknown commands',async()=>{
  const notification=command(1,'notifications/initialized');
  delete notification.jsonrpc.id;
  const end={...command(2),command_type:'session_termination'};
  delete end.jsonrpc;
  const c=client([poll(notification,end,{...advance(),command_type:'unknown'},
    {...advance(),channel:'other'},command('abc','unknown')),response(200),response(200),response(200)]);
  await c.drain();
  const posted=c.traffic.slice(1).map(r=>JSON.parse(r.body));
  assert.deepEqual(posted.slice(0,2),[
    {channel:'main',request_id:'req-1',resp_type:'notify_ack',resp_code:202},
    {channel:'main',request_id:'req-2',resp_type:'session_termination_response',resp_code:204}
  ]);
  assert.equal(posted[2].resp_json.id,'abc');
  assert.equal(posted[2].resp_json.error.code,-32601);
  assert.equal(c.read().phase,1);
});

test('POST retry reuses the result, 404 and duplicate IDs never advance the game twice',async()=>{
  const c=client([poll(advance()),()=>{throw Error('lost connection');},response(503),response(404),
    poll(advance()),response(204)]);
  await c.drain();
  assert.equal(c.read().phase,2);
  const posts=c.traffic.filter(r=>r.method==='POST');
  assert.equal(posts.length,3);
  assert.equal(new Set(posts.map(p=>p.body)).size,1);
  assert.ok(posts.every(p=>p.headers[shard]==='original-0'));
  assert.equal(c.waits.length,2);
});

test('429 and transient 5xx back off, 401/403 stop polling without logging the body',async()=>{
  for (const code of [401,403]) {
    const c=client([new Response(null,{status:429,headers:{'Retry-After':'4'}}),response(502),
      new Response('sensitive',{status:code})]);
    await assert.rejects(c.run(),new RegExp(String(code)));
    assert.equal(c.traffic.length,3);
    assert.ok(c.waits[0]>=4000);
    assert.doesNotMatch(JSON.stringify(c.reports),/sensitive/);
  }
});
test('a malformed shard fails before execution, POST 400 stops without replay',async()=>{
  const bad=client([poll({...advance(),shard_token:'a,b'})]);
  await assert.rejects(bad.run(),/路由/);
  assert.equal(bad.read().phase,1);
  const c=client([poll(advance()),response(400)]);
  await assert.rejects(c.run(),/400/);
  assert.equal(c.read().phase,2);
  assert.equal(c.traffic.length,2);
});

test('timeouts start at receipt, include body parsing and execution, and fail open on invalid input',async()=>{
  assert.deepEqual(['0s','25ms','1m','1h','1000us','9000000ns','0.1s','1d','99999999999h',null].map(timeoutMs),
    [0,25,60000,3600000,1,9,Infinity,Infinity,Infinity,Infinity]);
  let time=10,calls=0;
  const res=poll({...command(1),response_timeout:'0s'},{...command(2),response_timeout:'50ms'},
    {...command(3),response_timeout:'100ms'},{...command(4),response_timeout:'invalid'});
  const decode=res.json.bind(res);
  res.json=async()=>{time+=60;return decode();};
  const c=client([res,response(200)],{now:()=>time,handle:async req=>{
    calls++; time+=51;return {jsonrpc:'2.0',id:req.id,result:{}};
  }});
  await c.drain();
  assert.equal(calls,2);
  assert.equal(c.traffic.length,2);
  assert.equal(JSON.parse(c.traffic[1].body).request_id,'req-4');
});
test('disconnect aborts a long poll and cancels state writes from an unfinished tool',async()=>{
  const c=client([({signal})=>new Promise((resolve,reject)=>{
    signal.addEventListener('abort',()=>reject(signal.reason));
    c.controller.abort();
  })]);
  await assert.rejects(c.run(),{name:'AbortError'});
  assert.equal(c.traffic.length,1);
  let written=false;
  const host=createHost({getItem:()=>null,setItem:()=>{written=true;}});
  const controller=new AbortController();
  host.attach('tmp',{tools:[{name:'pause',description:'test',inputSchema:{type:'object'},
    async run(args,state){await Promise.resolve();state.write({late:true});}}]});
  const p=host.handle(command(9,'tools/call',{name:'tmp__pause'}).jsonrpc,{signal:controller.signal});
  controller.abort();
  assert.equal((await p).result.isError,true);
  assert.equal(written,false);
});

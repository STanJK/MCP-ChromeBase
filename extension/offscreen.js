// This trusted document brokers ports only. It never evaluates module code.
const jobs = new Map();
let bridge;
function connect(){
if (bridge) return;
bridge = chrome.runtime.connect({name:'runner'});
bridge.onMessage.addListener(({id,action,source,input}) => {
  if (action==='cancel') return jobs.get(id)?.();
  if (action==='legacy') {
    const raw=localStorage.getItem('lab.v1/'+input);
    bridge.postMessage({id,raw});
    return;
  }
  const frame = document.createElement('iframe');
  frame.sandbox='allow-scripts';
  frame.src='sandbox.html';
  const channel=new MessageChannel();
  function cleanup() {
    jobs.delete(id);
    channel.port1.close();
    frame.remove();
  }
  jobs.set(id,cleanup);
  channel.port1.onmessage=e=>{
    cleanup();
    try {
      const body=JSON.stringify(e.data);
      if (body.length>262144) throw Error();
      bridge.postMessage({id,body});
    } catch { bridge.postMessage({id,error:true}); }
  };
  frame.onload=()=>frame.contentWindow.postMessage({source,input},'*',[channel.port2]);
  document.body.append(frame);
});
bridge.onDisconnect.addListener(()=>{
  for (const cleanup of [...jobs.values()]) cleanup();
  bridge=null;
});
}
chrome.runtime.onMessage.addListener((msg,sender)=>{
  if (sender.id===chrome.runtime.id && msg?.type==='connect-runner') connect();
});
connect();

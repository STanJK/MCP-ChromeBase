import {runTunnel, TunnelError} from './tunnel.mjs';

chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true})
  .catch(() => console.error('无法绑定侧栏'));

let owner = null;

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'tunnel' || port.sender?.id !== chrome.runtime.id ||
      port.sender.url !== chrome.runtime.getURL('panel.html')) {
    port.disconnect();
    return;
  }
  const controller = new AbortController();
  let sequence = 0, pending, config, started = false;
  const send = message => {
    if (!controller.signal.aborted) port.postMessage(message);
  };
  function close() {
    controller.abort();
    config = undefined;
    if (owner === port) owner = null;
  }
  port.onDisconnect.addListener(close);
  function dispatch(request, signal, deadline) {
    return new Promise((resolve,reject) => {
      signal.throwIfAborted();
      const seq = ++sequence;
      const cancel = () => {
        pending = undefined;
        reject(signal.reason);
        send({type:'cancel',seq});
      };
      pending = {seq,finish(response) {
        signal.removeEventListener('abort',cancel);
        pending = undefined;
        resolve(response);
      }};
      signal.addEventListener('abort',cancel,{once:true});
      send({type:'rpc',seq,request,expires:Number.isFinite(deadline) ? performance.timeOrigin + deadline : null});
    });
  }
  port.onMessage.addListener(async msg => {
    if (controller.signal.aborted) return;
    if (msg.type === 'prepare' && !config && !started) {
      if (owner) {
        send({type:'error',text:'另一个面板正在使用 Tunnel'});
        close();
        return;
      }
      owner = port;
      config = {id:msg.id,key:msg.key};
      send({type:'ready'});
    } else if (msg.type === 'reply' && pending && msg.seq === pending.seq) {
      pending.finish(msg.response);
    } else if (msg.type === 'start' && config && !started) {
      started = true;
      try {
        await runTunnel({...config,signal:controller.signal,handle:dispatch,
          report:text => send({type:'status',text})});
      } catch (error) {
        send({type:'error',text:error instanceof TunnelError ? error.message : 'Tunnel 已停止，请重新连接'});
      } finally {
        close();
      }
    }
  });
});

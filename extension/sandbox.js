// Opaque origin. Only packaged, digest-pinned module source crosses this port.
// Every invocation gets a disposable worker with no DOM, extension APIs or network.
window.addEventListener('message', event => {
  if (event.source !== parent || event.ports.length !== 1) return;
  const port = event.ports[0];
  const {source,input} = event.data;
  const blob = new Blob([source],{type:'text/javascript'});
  const url = URL.createObjectURL(blob);
  const worker = new Worker(url,{type:'module'});
  let finished = false;
  function finish(result) {
    if (finished) return;
    finished=true;
    worker.terminate();
    URL.revokeObjectURL(url);
    port.postMessage(result);
    port.close();
  }
  worker.onerror = e => { e.preventDefault(); finish({error:'module'}); };
  worker.onmessage = e => finish(e.data);
  worker.postMessage(input);
},{once:true});

// Injected only on operator request. A one-way port, no DOM commands or RPCs.
(() => {
  if (location.origin!=='https://chatgpt.com') return false;
  globalThis.chromeBaseDispose?.();
  const route=location.pathname;
  const host=document.createElement('div');
  const shadow=host.attachShadow({mode:'closed'});
  const make=(tag,text,cls)=>{
    const e=document.createElement(tag);
    if (text) e.textContent=text;
    if (cls) e.className=cls;
    return e;
  };
  const style=make('style',`
    :host{all:initial;box-sizing:border-box;display:block;z-index:1000;color-scheme:dark}
    *{box-sizing:border-box}
    section{color:#eaf5ef;background:#102b29;border:1px solid #74928c66;border-radius:16px;
      box-shadow:0 14px 40px #061e2026;font:14px/1.5 system-ui,sans-serif;max-height:82vh;overflow:auto}
    header{display:flex;align-items:center;gap:4px;padding:10px 12px;cursor:move;touch-action:none}
    strong{flex:1;color:#91dcba;font-size:11px;letter-spacing:2px}
    button{font:18px system-ui;border:0;background:none;color:#b6d7cb;cursor:pointer;width:28px;height:28px}
    button:hover{background:#ffffff20;border-radius:6px}
    article{border-top:1px solid #ffffff17;padding:14px;overflow-wrap:anywhere}
    b{font-size:1.1em} p{margin:4px 0;color:#bfd4cd;font-size:.94em}
    .grid{display:grid;gap:4px;margin:12px 0}
    span{display:grid;place-items:center;min-width:0;overflow:hidden;aspect-ratio:1.1;border:1px solid;
      font:600 .94em monospace;border-radius:6px}
    .b{background:#233f53;color:#a1d4fa}.r{background:#523736;color:#ffb5a6}
    .hi{background:repeating-linear-gradient(130deg,#f8f1d1 0 5px,#ddd3ac 5px 9px);color:#1d3330;border-color:#fff1bf}
    section.full{max-width:930px;margin:auto;max-height:94vh;font-size:clamp(15px,2vw,24px)}
  `);
  const box=make('section'),header=make('header'),body=make('div');
  const minimize=make('button','−'),expand=make('button','⛶'),close=make('button','×');
  minimize.title='收起或展开';expand.title='切换大图';close.title='关闭网页显示';
  header.append(make('strong','CHROMEBASE'),minimize,expand,close);
  box.append(header,body);
  shadow.append(style,box);
  let mode='right',lastMode='right',port,move,xy,raf,timer;
  function position() {
    raf=0;
    if (location.pathname!==route) return dispose();
    const w=innerWidth,h=innerHeight;
    const last=document.querySelectorAll('[data-final-response], [data-message-author-role="assistant"] .markdown');
    const anchor=last[last.length-1];
    const composer=document.querySelector('#prompt-textarea')?.closest('form');
    const inline=mode==='inline' && anchor;
    box.className=mode==='fullscreen'?'full':'';
    if (inline) {
      host.style.cssText='position:relative;width:100%;margin:16px auto;max-width:750px';
      if (anchor.nextElementSibling!==host) anchor.after(host);
      return;
    }
    if (host.parentNode!==document.body) document.body.append(host);
    if (mode==='fullscreen') {
      host.style.cssText='position:fixed;inset:0;display:grid;align-items:center;background:#0009;padding:3vh 4vw;z-index:2147483600';
      box.style.width='100%';
      return;
    }
    box.style.width='';
    const bounds=[anchor,composer].filter(Boolean).map(el=>el.getBoundingClientRect())
      .filter(r=>r.width>=180 && r.width<0.85*w && r.left>=0 && r.right<=w);
    const edge=mode==='left'?Math.min(...bounds.map(r=>r.left)):w-Math.max(...bounds.map(r=>r.right));
    const gutter=Number.isFinite(edge) && edge>=310 && ['left','right'].includes(mode);
    const width=Math.min(w-24, gutter?Math.min(400,edge-32):336);
    const x=mode==='left'?16:w-width-16;
    const left=Math.max(6,Math.min(w-width-6,xy?.x??x));
    const top=Math.max(6,Math.min(h-box.offsetHeight-8,xy?.y??(gutter?(h-box.offsetHeight)/2:72)));
    host.style.cssText='position:fixed;z-index:1000;left:'+left+'px;top:'+top+'px;width:'+width+'px';
  }
  function schedule(){ if (!raf) raf=requestAnimationFrame(position); }
  function paint(views) {
    body.replaceChildren();
    if (!views.length) body.append(make('article','请在扩展中启用模块'));
    for (const {title,display:v} of views) {
      const item=make('article');
      item.append(make('b',title),make('p',v.title));
      if (v.cells.length) {
        const grid=make('div',null,'grid');
        grid.style.gridTemplateColumns='repeat('+v.columns+',minmax(0,1fr))';
        for (const c of v.cells) grid.append(make('span',c.text,c.tone+(c.highlight?' hi':'')));
        item.append(grid);
      }
      if (v.detail) item.append(make('p',v.detail));
      body.append(item);
    }
    position();schedule();
  }
  function fullscreen() {
    if (mode==='fullscreen') mode=lastMode;
    else {lastMode=mode;mode='fullscreen';}
    schedule();
  }
  minimize.onclick=()=>{body.hidden=!body.hidden;minimize.textContent=body.hidden?'+':'−';schedule();};
  expand.onclick=fullscreen;
  close.onclick=()=>dispose();
  header.onpointerdown=e=>{
    if (e.target.closest('button')||mode==='fullscreen') return;
    const r=host.getBoundingClientRect();
    move={x:e.clientX-r.left,y:e.clientY-r.top};
    header.setPointerCapture(e.pointerId);
  };
  header.onpointermove=e=>{
    if(!move)return;
    mode='overlay';xy={x:e.clientX-move.x,y:e.clientY-move.y};schedule();
  };
  header.onlostpointercapture=()=>{move=null;};
  function escape(e){ if(e.key==='Escape' && mode==='fullscreen')fullscreen(); }
  function bind(p) {
    if(p.name!=='chromebase-view'||p.sender?.id!==chrome.runtime.id||port)return;
    port=p;
    port.onMessage.addListener(msg=>{
      if(msg.position) mode=msg.position;
      if(msg.views)paint(msg.views);
    });
    port.onDisconnect.addListener(dispose);
    timer=setInterval(schedule,900);
    addEventListener('resize',schedule);
    addEventListener('keydown',escape);
    addEventListener('pagehide',dispose);
  }
  function dispose() {
    if(globalThis.chromeBaseDispose!==dispose)return;
    delete globalThis.chromeBaseDispose;
    clearInterval(timer);cancelAnimationFrame(raf);host.remove();
    removeEventListener('resize',schedule);
    removeEventListener('keydown',escape);
    removeEventListener('pagehide',dispose);
    chrome.runtime.onConnect.removeListener(bind);
    port?.disconnect();
  }
  globalThis.chromeBaseDispose=dispose;
  chrome.runtime.onConnect.addListener(bind);
  return true;
})();

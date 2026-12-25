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
    :host{all:initial;box-sizing:border-box;display:block;z-index:1000}
    *{box-sizing:border-box}
    section{color-scheme:light;--ink:#000;--subtle:color-mix(in srgb,var(--ink) 76%,var(--surface));
      color:var(--ink);background:var(--surface);border:1px solid var(--ink);border-radius:16px;
      box-shadow:0 12px 36px #0002;font:14px/1.5 system-ui,sans-serif;max-height:82vh;overflow:auto}
    section[data-dark]{color-scheme:dark;--ink:#fff}
    header{display:flex;align-items:center;gap:4px;padding:10px 12px;cursor:move;touch-action:none;user-select:none}
    strong{flex:1;color:var(--subtle);font-size:11px;letter-spacing:2px}
    button{font:18px system-ui;border:0;background:none;color:var(--subtle);cursor:pointer;width:28px;height:28px}
    button:hover{background:color-mix(in srgb,var(--ink) 12%,transparent);color:var(--ink);border-radius:6px}
    article{border-top:1px solid color-mix(in srgb,var(--ink) 24%,var(--surface));padding:14px;overflow-wrap:anywhere}
    b{font-size:1.1em} p{margin:4px 0;color:var(--subtle);font-size:.94em}
    .grid{display:grid;gap:4px;margin:12px 0}
    span{display:grid;place-items:center;min-width:0;overflow:hidden;aspect-ratio:1.1;
      border:1px solid color-mix(in srgb,var(--ink) 48%,var(--surface));
      font:600 .94em monospace;border-radius:6px}
    .b{background:#e5efff;color:#184e94}.r{background:#fce7e5;color:#952d29}
    [data-dark] .b{background:#17293f;color:#a7d4ff}[data-dark] .r{background:#3b2021;color:#ffb8ad}
    .grid .hi{background:repeating-linear-gradient(130deg,#f8f1d1 0 5px,#ddd3ac 5px 9px);color:#222}
    section.full{max-width:930px;margin:auto;max-height:94vh;font-size:clamp(15px,2vw,24px)}
    /* A single armor board in a side/float projection uses viewport height.
       Preserve the card's intrinsic width and all tile aspect ratios; only the
       central battlefield grows. Short windows scroll normally. */
    section.armor-tall{display:flex;flex-direction:column;max-height:none;overflow:hidden}
    section.armor-tall>header{flex:none}
    section.armor-tall>.projection-body:not([hidden]){display:flex;flex-direction:column;flex:1;min-height:0;overflow:auto}
    section.armor-tall article{display:flex;flex-direction:column;flex:1 0 auto;min-height:0}
    section.armor-tall .cb-armor-board{display:flex!important;flex:1 0 auto;flex-direction:column}
    section.armor-tall .cb-armor-board>*{flex:none}
    section.armor-tall .cb-armor-gap{flex:1 0 auto}

  `);
  const box=make('section'),header=make('header'),body=make('div',null,'projection-body');
  const minimize=make('button','−'),expand=make('button','⛶'),close=make('button','×');
  minimize.title='收起或展开';expand.title='切换大图';close.title='关闭网页显示';
  header.append(make('strong','CHROMEBASE'),minimize,expand,close);
  box.append(header,body);
  shadow.append(style,box);
  let mode='right',lastMode='right',port,move,xy,raf,timer,armorBoard=false,singleArmor=false;
  // Composite CSS colors only. The scratch pixel never contains page content.
  const pixel=new OffscreenCanvas(1,1).getContext('2d',{willReadFrequently:true});
  let palette;
  function syncTheme() {
    const root=document.documentElement;
    const main=document.querySelector('main #thread') || document.querySelector('main') || document.body;
    const css=getComputedStyle(main);
    const dark=root.classList.contains('dark') || root.dataset.theme==='dark' ||
      (css.colorScheme==='dark' || (css.colorScheme==='normal' && !root.matches('.light,[data-theme="light"]') &&
        matchMedia('(prefers-color-scheme: dark)').matches));
    const token=css.getPropertyValue('--main-surface-primary').trim() || css.getPropertyValue('--bg-primary').trim();
    const colors=[];
    for(let node=main;node;node=node.parentElement) colors.unshift(getComputedStyle(node).backgroundColor);
    const key=JSON.stringify([dark,token,colors]);
    if(palette===key)return;
    palette=key;
    pixel.fillStyle=dark?'#212121':'#fff';
    pixel.fillRect(0,0,1,1);
    for(const color of [token,...colors]) {
      if(!color || color==='rgba(0, 0, 0, 0)')continue;
      pixel.fillStyle=color;
      pixel.fillRect(0,0,1,1);
    }
    const rgb=pixel.getImageData(0,0,1,1).data.slice(0,3);
    const [r,g,b]=Array.from(rgb,n=>n/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
    const luminance=.2126*r+.7152*g+.0722*b;
    box.style.setProperty('--surface','rgb('+rgb.join(',')+')');
    box.toggleAttribute('data-dark',luminance<0.179);
  }
  const themeObserver=new MutationObserver(syncTheme);
  function position() {
    raf=0;
    if (location.pathname!==route) return dispose();
    const w=innerWidth,h=innerHeight;
    const last=document.querySelectorAll('[data-final-response], [data-message-author-role="assistant"] .markdown');
    const anchor=last[last.length-1];
    const composer=document.querySelector('#prompt-textarea')?.closest('form');
    const inline=mode==='inline' && anchor;
    const tall=singleArmor&&!body.hidden&&['right','left','overlay'].includes(mode);
    box.className=mode==='fullscreen'?'full':tall?'armor-tall':'';
    // Leave the page's header row clear and keep a small bottom gutter.
    const tallTop=h>=520?48:8;
    box.style.height=tall?Math.max(0,h-tallTop-8)+'px':'';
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
    const width=Math.min(w-24, gutter?Math.min(armorBoard?430:400,edge-(armorBoard?20:32)):armorBoard?430:336);
    const x=mode==='left'?16:w-width-16;
    const left=Math.max(6,Math.min(w-width-6,xy?.x??x));
    const top=tall?tallTop:Math.max(6,Math.min(h-box.offsetHeight-8,xy?.y??(gutter?(h-box.offsetHeight)/2:72)));
    host.style.cssText='position:fixed;z-index:1000;left:'+left+'px;top:'+top+'px;width:'+width+'px';
  }
  function schedule(){ if (!raf) raf=requestAnimationFrame(position); }
  function paint(views) {
    armorBoard=views.some(({display:v})=>v.kind==='armor-board'&&v.board);
    singleArmor=armorBoard&&views.length===1;
    body.replaceChildren();
    if (!views.length) body.append(make('article','请在扩展中启用模块'));
    for (const {title,display:v} of views) {
      const item=make('article');
      item.append(make('b',title),make('p',v.title));
      if(v.kind==='armor-board'&&v.board&&globalThis.ChromeBaseArmorView){
        item.append(globalThis.ChromeBaseArmorView.render(v.board));
      } else if (v.cells.length) {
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
    syncTheme();
    for(const node of [document.documentElement,document.body])
      themeObserver.observe(node,{attributes:true,attributeFilter:['class','style','data-theme']});
    timer=setInterval(()=>{syncTheme();schedule();},900);
    addEventListener('resize',schedule);
    addEventListener('keydown',escape);
    addEventListener('pagehide',dispose);
  }
  function dispose() {
    if(globalThis.chromeBaseDispose!==dispose)return;
    delete globalThis.chromeBaseDispose;
    themeObserver.disconnect();clearInterval(timer);cancelAnimationFrame(raf);host.remove();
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

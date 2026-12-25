import {createEngine} from './engine.mjs';
import {database,UserError,requireThat} from './vault.mjs';
import {registerRunner} from './runner.mjs';

const admins=new Set();
let display=null, pinnedId, expiryTimer, previous;
const engine=createEngine(database(),{
  schedule(when) {
    clearTimeout(expiryTimer);
    if (when) expiryTimer=setTimeout(check,Math.min(2147483647, Math.max(0,when-Date.now())));
  },
  notify(progress) {
    // Status updates are also visible while the operator UI is closed.
    void chrome.action.setBadgeText({text:progress.startsWith('已连接')?'ON':''});
    for (const port of admins) {
      try { port.postMessage({changed:true}); } catch { admins.delete(port); }
    }
    render();
  }
});
async function check() {
  try { await engine.tick(); }
  catch { await chrome.action.setBadgeText({text:'!'}); }
}

function render() {
  if (!display) return;
  const views=engine.view().filter(v=>v.id===pinnedId);
  if (!views.length) return unpin();
  const body=JSON.stringify(views);
  if (body===previous) return;
  previous=body;
  try { display.postMessage({views}); } catch { display=null; }
}
function unpin() {
  display?.disconnect();
  display=null;
  previous=null;
}
async function pin(tabId,position,moduleId) {
  requireThat(engine.view().some(v=>v.id===moduleId),'请选择已启用的显示模块');
  requireThat(Number.isInteger(tabId) && ['right','left','inline','overlay','fullscreen'].includes(position),'请选择显示位置');
  const tab=await chrome.tabs.get(tabId);
  requireThat(tab.active && tab.url?.startsWith('https://chatgpt.com/'),'请切回 ChatGPT 网页，再从侧栏投放');
  unpin();
  await chrome.scripting.executeScript({target:{tabId},world:'ISOLATED',files:['board-view.js']});
  const [frame]=await chrome.scripting.executeScript({target:{tabId},world:'ISOLATED',files:['web-view.js']});
  requireThat(frame?.documentId && frame.result===true,'无法挂载网页视图，请刷新页面');
  const port=chrome.tabs.connect(tabId,{name:'chromebase-view',documentId:frame.documentId});
  port.onDisconnect.addListener(()=>{if(display===port)display=null;});
  pinnedId=moduleId;
  display=port;
  port.postMessage({position});
  render();
}

chrome.runtime.onConnect.addListener(port=>{
  const {sender}=port;
  if (sender?.id!==chrome.runtime.id) return port.disconnect();
  if (port.name==='runner' && sender.url===chrome.runtime.getURL('offscreen.html')) {
    registerRunner(port);
    return;
  }
  if (port.name!=='management' || sender.url!==chrome.runtime.getURL('panel.html') || sender.frameId>0)
    return port.disconnect();
  const operator={until:0};
  admins.add(port);
  port.onDisconnect.addListener(()=>{admins.delete(port);operator.until=0;});
  port.onMessage.addListener(async msg=>{
    if (!msg || !Number.isInteger(msg.seq)) return;
    let reply;
    try {
      if (msg.action==='pin') { await engine.boot(); await pin(msg.tabId,msg.position,msg.moduleId); }
      else if (msg.action==='unpin') unpin();
      else reply={data:await engine.manage(msg,operator)};
    } catch (err) {
      reply={error:err instanceof UserError ? err.message : '操作未完成，请检查扩展权限、模块及本地存储'};
    }
    if (admins.has(port)) port.postMessage({seq:msg.seq,...reply});
  });
});

async function start() {
  await chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true});
  if (!await chrome.alarms.get('lease')) await chrome.alarms.create('lease',{periodInMinutes:0.5});
  await check();
}
chrome.runtime.onStartup.addListener(start);
chrome.runtime.onInstalled.addListener(start);
chrome.alarms.onAlarm.addListener(alarm=>{if(alarm.name==='lease')void check();});

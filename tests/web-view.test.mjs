import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

test('armor side projection uses viewport height, collapse and generic projections retain natural flow',async()=>{
  const source=await readFile(new URL('../extension/web-view.js',import.meta.url),'utf8');
  class Element{
    constructor(tag){this.tag=tag;this.className='';this.children=[];this.style={cssText:'',setProperty(){}};this.offsetHeight=500;this.hidden=false;}
    append(...nodes){for(const n of nodes){n.parentNode=this;this.children.push(n);}}
    replaceChildren(...nodes){this.children=[];this.append(...nodes);}
    attachShadow(){return this.shadow=new Element('shadow');}
    toggleAttribute(){} getBoundingClientRect(){return {left:0,right:550,width:550};}
  }
  const body=new Element('body'),root=new Element('html');root.classList={contains:()=>false};root.dataset={};root.matches=()=>false;
  const listener={};let callback;let raf;
  const env={
    location:{origin:'https://chatgpt.com',pathname:'/c/local'},innerWidth:1280,innerHeight:1040,
    document:{createElement:tag=>new Element(tag),documentElement:root,body,querySelector:()=>null,querySelectorAll:()=>[]},
    chrome:{runtime:{id:'x',onConnect:{addListener:fn=>callback=fn,removeListener(){}}}},
    MutationObserver:class{observe(){} disconnect(){}},OffscreenCanvas:class{getContext(){return {fillRect(){},getImageData:()=>({data:[0,0,0,255]})};}},
    getComputedStyle:()=>({colorScheme:'dark',getPropertyValue:()=>'',backgroundColor:'transparent'}),
    matchMedia:()=>({matches:true}),setInterval:()=>1,clearInterval(){},addEventListener(){},removeEventListener(){},
    requestAnimationFrame:fn=>{raf=fn;return 1;},cancelAnimationFrame(){},
    ChromeBaseArmorView:{render:()=>new Element('board')}
  };
  runInNewContext(source,env);
  callback({name:'chromebase-view',sender:{id:'x'},onMessage:{addListener:fn=>listener.message=fn},onDisconnect:{addListener(){}},disconnect(){}});
  const armor={title:'Armor',display:{kind:'armor-board',board:{},title:'第 1 回合',detail:'',cells:[]}};
  const generic={title:'Counter',display:{kind:'cells',title:'Counter',detail:'',cells:[]}};
  listener.message({position:'right',views:[armor]});
  const host=body.children[0],box=host.shadow.children[1];
  assert.equal(box.className,'armor-tall');assert.equal(box.style.height,'984px');
  assert.match(host.style.cssText,/top:48px/);assert.match(host.style.cssText,/width:430px/);
  env.innerHeight=720;raf();assert.equal(box.style.height,'664px');
  const collapse=box.children[0].children[1];collapse.onclick();raf();
  assert.equal(box.className,'');assert.equal(box.style.height,'');
  collapse.onclick();raf();assert.equal(box.className,'armor-tall');
  listener.message({position:'right',views:[generic]});
  assert.equal(box.className,'');assert.equal(box.style.height,'');
  listener.message({position:'right',views:[armor,generic]});assert.equal(box.className,'');
});

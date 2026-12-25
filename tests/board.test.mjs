import test from 'node:test';
import assert from 'node:assert/strict';
import {initial,newGame,view} from '../extension/module/armor/index.mjs';
import {safeView} from '../extension/runner.mjs';

function scene(){
  const s=newGame();
  Object.assign(s.units.find(u=>u.id==='R01'),{hp:2,stars:2,medal:true,statuses:['stun','fire','mobility'],smokeReady:false});
  Object.assign(s.units.find(u=>u.id==='R05'),{slot:'R-REPAIR',hp:2,stars:2,medal:true,statuses:['stun','fire','mobility'],smokeUntil:3});
  Object.assign(s.units.find(u=>u.id==='B01'),{hp:0,dead:true,tow:true});
  Object.assign(s.units.find(u=>u.id==='B02'),{hp:3,smokeUntil:2});
  return s;
}
test('initial armor view starts a full match; legacy smoke-only Demo migrates without mutation',()=>{
  const s=structuredClone(initial),v=safeView(view(s));
  assert.equal(v.kind,'armor-board');assert.match(v.title,/第 1 回合 · 红方/);
  assert.deepEqual(s,initial);
  for(const side of [v.board.r,v.board.b]){
    assert.equal(side.front.length,6);assert.equal(side.rear.length,2);assert.equal(side.rear[0].kind,'arv');
    assert.equal(side.support,1);assert.ok(side.front.every(u=>u.hp===4&&u.smoke==='ready'));
    assert.equal(side.rear[1],null);
  }
  assert.deepEqual(safeView(view({turn:9,smoke:{r02:10}})),v);
});

test('board sanitization bounds the shape and rejects untrusted fields and invalid IDs',()=>{
  const raw={kind:'armor-board',board:{r:{front:[
    {id:'R01',kind:'tank',hp:90,stars:1.7,statuses:['fire','fire','html','stun'],smoke:'javascript:',medal:true,html:'<svg>'},
    {id:'R01',kind:'tank',hp:4},
    {id:'B01',kind:'tank',hp:4},
    {id:'R03',kind:'tank',hp:4,dead:true}
  ],rear:[{id:'R-ARV',kind:'arv',hp:4,stars:8,smoke:'active'}]}}};
  const v=safeView(raw);
  assert.deepEqual(v.board.r.front[0],{id:'R01',kind:'tank',hp:4,stars:1.5,statuses:['stun','fire'],smoke:'spent',medal:true,dead:false});
  assert.equal(v.board.r.front[1],null);
  assert.equal(v.board.r.front[2],null);
  assert.equal(v.board.r.front[3].hp,0);
  assert.equal(v.board.r.rear[0].hp,3);
  assert.equal(v.board.r.rear[0].stars,0);
  assert.equal(v.board.r.rear[0].smoke,'spent');
  assert.deepEqual(v.board.b.front,Array(6).fill(null));
});

test('renderer draws both sides facing inward and keeps smoke below status overlays',async()=>{
  class Element{
    constructor(tag){this.tag=tag;this.attrs={};this.children=[];this.style={};}
    setAttribute(key,value){this.attrs[key]=value;}
    append(...children){this.children.push(...children);}
  }
  globalThis.document={createElement:tag=>new Element(tag),createElementNS:(_,tag)=>new Element(tag)};
  try{
    await import('../extension/board-view.js');
    const root=globalThis.ChromeBaseArmorView.render(safeView(view(scene())).board);
    const [support,redRear,redFront,divider,blueFront,blueRear]=root.children;
    assert.equal(support.className,'cb-support');
    assert.deepEqual([redRear,redFront,blueFront,blueRear].map(row=>row.children.length),[2,6,6,2]);
    assert.ok(redFront.children[0].children[0].attrs.transform.includes('rotate(-90)'));
    assert.ok(blueFront.children[1].children[0].attrs.transform.includes('rotate(90)'));
    const red=redFront.children[0];
    assert.equal(red.children.filter(n=>n.attrs['data-status']).length,3);
    assert.ok(red.children.some(n=>n.attrs['data-medal']==='true'));
    const smoked=blueFront.children[1].children;
    const haze=smoked.findIndex(n=>n.attrs['data-layer']==='smoke');
    assert.ok(haze>0&&haze<smoked.findIndex(n=>n.tag==='text'));
    assert.equal(smoked[haze].attrs['fill-opacity'],'0.7');
    assert.equal(smoked[haze].attrs.fill,'#d3d3d3');
    assert.equal(red.attrs.viewBox,'0 0 256 512');
    assert.ok(red.children[0].attrs.transform.includes('scale(2.18)'));
    assert.equal(red.children.find(n=>n.attrs['data-label']).attrs.stroke,undefined);
    const r05=redRear.children[1],arv=redRear.children[0],repair=blueRear.children[1];
    assert.equal(r05.attrs.viewBox,'0 0 512 256');
    assert.equal(r05.style.gridColumn,'4 / span 2');
    assert.ok(r05.children[0].attrs.transform.includes('rotate(180)'));
    const id=r05.children.find(n=>n.attrs['data-label']);
    assert.equal(id.attrs['text-anchor'],'start');
    assert.equal(id.attrs.transform,undefined);
    assert.ok(r05.children.find(n=>n.attrs['data-medal']).attrs.transform.includes('182'));
    const hp=r05.children.filter(n=>n.attrs['data-hp']);
    assert.equal(hp.length,4);
    assert.ok(hp.every(n=>n.attrs.x==='488'));
    assert.ok(Number(hp[1].attrs.y)>Number(hp[0].attrs.y));
    const rank=r05.children.filter(n=>n.attrs['data-rank']);
    assert.equal(rank.length,2);
    assert.ok(rank.every(n=>!n.attrs.transform.includes('rotate')));
    assert.deepEqual(r05.children.filter(n=>n.attrs['data-status']).map(n=>n.attrs['data-status']),['stun','mobility','fire']);
    assert.ok(arv.children.some(n=>n.attrs['data-cover']==='wall'));
    assert.ok(repair.children.some(n=>n.attrs['data-terrain']==='grass'));
    assert.ok(repair.children.some(n=>n.attrs['data-placeholder']==='repair'));
    assert.ok(divider.style.cssText.includes('(100% - 20px) / 3 - 10px'));
    assert.ok(divider.children[0].style.cssText.includes('height:1px'));
    const wreck=blueFront.children[0],cross=wreck.children.find(n=>n.attrs['data-destroyed']);
    const n=cross.attrs.d.match(/-?\d+(?:\.\d+)?/g).map(Number);
    assert.ok(Math.abs((n[2]-n[0])-(n[3]-n[1]))<1e-6);
    assert.ok(wreck.children.some(n=>n.attrs['data-tow']));
  }finally{
    delete globalThis.document;
    delete globalThis.ChromeBaseArmorView;
  }
});

test('ARV work states, ability faults and moving markers are whitelisted; dragging hides the wall',async()=>{
  const s=newGame(),u=s.units.find(u=>u.id==='R-ARV');
  u.statuses=['repair_disabled','tow_disabled'];u.movingUntil=3;
  s.jobs.r={kind:'clear_wreck',target:'R01',due:3};
  const board=safeView(view(s)).board;
  assert.equal(board.r.rear[0].work,'tow');
  assert.deepEqual(board.r.rear[0].statuses,['moving','repair_disabled','tow_disabled']);
  class E{constructor(tag){this.tag=tag;this.attrs={};this.children=[];this.style={};}setAttribute(k,v){this.attrs[k]=v;}append(...nodes){this.children.push(...nodes);}}
  globalThis.document={createElement:tag=>new E(tag),createElementNS:(_,tag)=>new E(tag)};
  try{
    const {readFile}=await import('node:fs/promises');
    const source=await readFile(new URL('../extension/board-view.js',import.meta.url),'utf8');
    await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
    const root=globalThis.ChromeBaseArmorView.render(board);
    const arv=root.children[1].children[0];
    assert.ok(arv.children.some(n=>n.attrs['data-work']==='tow'));
    assert.ok(!arv.children.some(n=>n.attrs['data-cover']==='wall'));
    assert.ok(arv.children.some(n=>n.attrs['data-status']==='moving'));
    assert.ok(arv.children[0].children.some(n=>n.attrs['data-art']==='arv'));
    assert.ok(root.children[3].children.some(n=>n.attrs['data-terrain']==='decoration'));
    assert.ok(root.children[5].children[0].children.some(n=>n.attrs['data-cover']==='wall'));
  }finally{delete globalThis.document;delete globalThis.ChromeBaseArmorView;}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {newGame,tools,nextTurn,view, initial} from '../extension/module/armor/index.mjs';
import {safeView,adapter} from '../extension/runner.mjs';

function harness(snapshot=newGame()){
  let state=structuredClone(snapshot);
  const storage={read:()=>structuredClone(state),write:v=>{state=structuredClone(v);}};
  const call=(name,args={})=>tools.find(t=>t.name===name).run(args,storage);
  return {call,get:()=>structuredClone(state),unit:id=>state.units.find(u=>u.id===id),
    plan:(...actions)=>call('unit_action',{actions}),next:()=>call('turn',{action:'Next'}),back:()=>call('turn',{action:'Back'}),state:()=>call('state')};
}
const unit=(s,id)=>s.units.find(u=>u.id===id);
const dead=(s,id)=>Object.assign(unit(s,id),{dead:true,hp:0,statuses:[]});
const shot=(unit,target)=>({unit,action:'attack',target});
const move=(unit,slot)=>({unit,action:'move',slot});
const events=(res,type)=>res.events.filter(e=>e.type===type);

test('four tools; transactional draft, no rolls before Next, exact half-turn and deterministic Back',()=>{
  const h=harness();
  assert.deepEqual(tools.map(t=>t.name),['unit_action','turn','fire_support','state']);
  assert.equal(h.state().side,'r');
  assert.equal(h.plan(shot('R01','B01'),{unit:'R02',action:'smoke'}),'Success');
  const queued=h.get();
  const rejected=h.plan(shot('R01','B01'),shot('B02','R02'));
  assert.equal(rejected.status,'Error');
  assert.deepEqual(h.get(),queued);
  assert.equal(h.unit('R02').smokeReady,true);
  const a=h.next();assert.equal(a.status,'Success');assert.equal(a.next.side,'b');assert.equal(a.next.turn,1);
  assert.ok(events(a,'shot')[0].dice.some(d=>d.die==='D100'));
  assert.equal(h.unit('R02').smokeReady,false);
  const nextState=h.get();
  assert.equal(h.back().side,'r');
  assert.deepEqual(h.state().pending,queued.pending);
  assert.deepEqual(h.next(),a);
  assert.deepEqual(h.get(),nextState);
  assert.equal(h.next().next.turn,2);assert.equal(h.state().side,'r');
  assert.equal(h.unit('R02').smokeUntil,0);
  assert.equal(h.unit('R02').smokeReady,false);
  assert.equal(h.plan({unit:'R02',action:'smoke'}).status,'Error');
  assert.equal('rng' in h.state(),false);
});

test('move and smoke share a batch; stunned units cannot act, clear at own end; fresh repair survives opponent',()=>{
  const s=newGame();
  Object.assign(unit(s,'R04'),{hp:2,statuses:['fire'],smokeReady:false});
  unit(s,'R02').statuses=['stun'];
  const h=harness(s);
  assert.equal(h.plan(shot('R02','B01')).status,'Error');
  assert.equal(h.plan(move('R04','R-REPAIR'),{unit:'R04',action:'repair'}),'Success');
  assert.equal(h.next().next.side,'b');
  assert.deepEqual(h.unit('R02').statuses,[]);
  assert.equal(h.unit('R04').hp,2);
  assert.equal(h.unit('R04').slot,'R-REPAIR');
  assert.ok(h.unit('R04').repairDue);
  const r=h.next();assert.ok(events(r,'repaired').some(e=>e.unit==='R04'));
  assert.equal(h.unit('R04').hp,4);
  assert.equal(h.unit('R04').smokeReady,true);
  assert.equal(h.unit('R04').statuses.length,0);
  assert.equal(h.plan(move('R04','R04'),{unit:'R04',action:'smoke'},shot('R04','B01')),'Success');
});

test('clear a wreck with all six front spaces occupied; completion after enemy phase',()=>{
  const s=newGame();dead(s,'R03');
  const h=harness(s);
  assert.equal(h.plan({unit:'R-ARV',action:'clear_wreck',target:'R03'}),'Success');
  h.next();assert.equal(h.unit('R03').tow,true);
  assert.equal(h.unit('R03').slot,'R03');
  assert.equal(safeView(view(h.get())).board.r.front[2].tow,true);
  const r=h.next();assert.ok(events(r,'wreck_cleared').some(e=>e.unit==='R03'));
  assert.equal(h.unit('R03').slot,null);assert.equal(h.unit('R03').tow,false);
  assert.equal(h.plan(move('R-ARV','R03')),'Success');
});

test('tow an immobilized tank via adjacent vacant slot, then separate repair cycle',()=>{
  const s=newGame();unit(s,'R03').slot=null;unit(s,'R03').dead=true;unit(s,'R03').hp=0;
  Object.assign(unit(s,'R04'),{hp:2,statuses:['mobility']});
  const h=harness(s);
  assert.equal(h.plan(move('R-ARV','R03'),{unit:'R-ARV',action:'tow',target:'R04'}),'Success');
  h.next();assert.equal(h.unit('R04').tow,true);assert.equal(h.unit('R-ARV').slot,'R03');
  h.next();assert.equal(h.unit('R04').slot,'R-REPAIR');assert.equal(h.unit('R-ARV').slot,'R-HOME');
  assert.equal(h.unit('R04').hp,2);assert.ok(h.unit('R04').repairDue);
  h.next();h.next();assert.equal(h.unit('R04').hp,4);assert.ok(!h.unit('R04').statuses.includes('mobility'));
});

test('support reserves then spends exactly once, rolls only front vehicles and survives Back',()=>{
  const s=newGame();unit(s,'B06').slot='B-REPAIR';unit(s,'B04').statuses=['mobility'];
  unit(s,'B-ARV').slot='B06';
  const h=harness(s);
  assert.equal(h.call('fire_support',{support:'clu'}),'Success');assert.equal(h.state().support.r,1);
  const a=h.next();assert.equal(h.state().support.r,0);
  const rolls=events(a,'clu');assert.equal(rolls.length,6);
  assert.ok(rolls.some(e=>e.target==='B04'&&e.hitChance===85));
  assert.ok(rolls.some(e=>e.target==='B-ARV'&&e.hitChance===10));
  assert.ok(!rolls.some(e=>e.target==='B06'));
  assert.equal(h.back().pendingSupport,true);assert.equal(h.state().support.r,1);
  assert.deepEqual(h.next(),a);h.next();
  assert.equal(h.call('fire_support',{support:'clu'}).status,'Error');
});

test('HP and all dice outcomes are auditable; half-star does not modify hit chance',()=>{
  const s=newGame();s.rng=123;unit(s,'R01').stars=.5;
  const h=harness(s);assert.equal(h.plan(shot('R01','B01')),'Success');
  const r=h.next();const d=events(r,'shot')[0];assert.equal(d.hitChance,80);
  assert.ok(d.dice.every(x=>x.point>=1&&x.point<=Number(x.die.slice(1))&&x.value===x.point+x.modifier));
  assert.ok(h.unit('B01').hp>=0&&h.unit('B01').hp<=4);
});

test('loss of all permanently functioning guns ends the game; stun and mobility alone do not',()=>{
  let s=newGame();
  for(const u of s.units.filter(u=>u.side==='b'&&u.kind==='tank'))u.statuses=['stun','mobility'];
  let h=harness(s);h.next();assert.equal(h.state().winner,null);
  s=newGame();
  for(const u of s.units.filter(u=>u.side==='b'&&u.kind==='tank'))u.statuses=['fire'];
  h=harness(s);h.next();assert.equal(h.state().winner,'r');assert.equal(h.next().status,'Error');
  assert.equal(h.back().winner,null);
});

test('ARV death collapses repair bay: a full front abandons the tank, a free front permits return',()=>{
  function fixture(full,seed){
    const s=newGame();s.phase=2;s.rng=seed;
    unit(s,'R05').slot='R-REPAIR';unit(s,'R-ARV').slot='R05';unit(s,'R-ARV').hp=1;
    if(!full){dead(s,'R06');unit(s,'R06').slot=null;}
    return s;
  }
  // Find a reproducible toy-game roll in a small deterministic seed range.
  let found;
  for(let seed=1;seed<400;seed++){
    const s=fixture(true,seed),h=harness(s);h.plan(shot('B01','R-ARV'));const r=h.next();
    if(h.unit('R-ARV').dead){found={seed,h,r};break;}
  }
  assert.ok(found,'expected a seed that eliminates a 1-HP target');
  assert.ok(found.h.state().board.r.repairLost);
  assert.equal(found.h.unit('R05').dead,true);assert.equal(found.h.unit('R05').slot,null);
  assert.ok(events(found.r,'abandoned').some(e=>e.unit==='R05'));
  const h=harness(fixture(false,found.seed));
  h.plan(shot('B01','R-ARV'));const r=h.next();
  assert.equal(h.unit('R05').dead,false);assert.equal(h.unit('R05').slot,'R06');
  assert.ok(events(r,'evacuated').some(e=>e.unit==='R05'));
});

test('module executes via the production adapter format, current game initializes in the sandbox',async()=>{
  const {readFile}=await import('node:fs/promises');
  const source=await readFile(new URL('../extension/module/armor/index.mjs',import.meta.url),'utf8');
  // Use a data module in Node, exactly as the existing adapter test does.
  await import('data:text/javascript;base64,'+Buffer.from(source+'\n'+adapter).toString('base64'));
  let output;globalThis.postMessage=x=>output=JSON.parse(JSON.stringify(x));
  try{
    await globalThis.onmessage({data:{action:'catalog'}});
    assert.deepEqual(output.catalog.map(x=>x.name),tools.map(x=>x.name));
    assert.deepEqual(output.initial,initial);
    await globalThis.onmessage({data:{action:'call',snapshot:output.initial,tool:'unit_action',args:{actions:[{unit:'R01',action:'smoke'}]}}});
    assert.equal(output.value,'Success');assert.equal(output.dirty,true);
    await globalThis.onmessage({data:{action:'call',snapshot:output.snapshot,tool:'turn',args:{action:'Next'}}});
    assert.equal(output.value.status,'Success');assert.equal(output.snapshot.phase,2);
    assert.ok(JSON.stringify(output).length<262144);
  }finally{delete globalThis.postMessage;delete globalThis.onmessage;}
});

test('deterministic tabletop boundary fixtures: HP, critical, chip and zero-effect exception',()=>{
  for(const [seed,hp,result,star] of [[1,0,/Critical/,1],[3,3,/擦伤|HP -1/,0],[5,3,/震慑/,.5],[19,4,/无后效/,0]]){
    const s=newGame();s.phase=2;s.rng=seed;
    const h=harness(s);assert.equal(h.plan(shot('B01','R01')),'Success');
    const attack=events(h.next(),'shot')[0];
    assert.match(attack.result,result);assert.equal(h.unit('R01').hp,hp);assert.equal(h.unit('B01').stars,star);
    if(seed===19){assert.equal(attack.penetration,'failed');assert.equal(attack.dice.find(d=>d.name==='普通后效').value,0);assert.ok(!attack.dice.some(d=>d.name==='擦伤'));}
  }
});
test('long idle games remain below sandbox transport bound with bounded reversible history',()=>{
  const s=newGame();s.rng=345;
  for(let i=0;i<120;i++)assert.equal(nextTurn(s).status,'Success');
  assert.equal(s.phase,121);assert.ok(s.history.length<=40);
  assert.ok(JSON.stringify({snapshot:s,display:view(s),value:s.last}).length<262144);
  const h=harness(s);const back=h.back();assert.equal(back.status,'Success');assert.equal(back.phase,120);
});

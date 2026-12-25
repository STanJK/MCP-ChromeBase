// A fictional tabletop dice game. All probabilities below are game balance
// constants, not real-world vehicle performance. The packaged module is self
// contained because ChromeBase executes it in a disposable, isolated worker.
const VERSION=2, SIDES=['r','b'], TYPES=['smoke','move','repair','tow','clear_wreck','attack'];
const other=t=>t==='r'?'b':'r';
const upper=t=>t.toUpperCase();
const frontSlots=t=>Array.from({length:6},(_,i)=>upper(t)+'0'+(i+1));
const home=t=>upper(t)+'-HOME', repair=t=>upper(t)+'-REPAIR';
const ids=SIDES.flatMap(t=>[...frontSlots(t),upper(t)+'-ARV']);
const copy=structuredClone;
const isRecord=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>isRecord(v)&&Object.keys(v).every(k=>keys.includes(k));
const hpMax=u=>u.kind==='arv'?3:4;
const present=u=>u&&u.slot!==null;
const alive=u=>present(u)&&u.hp>0&&!u.dead;
const status=(u,k)=>u.statuses.includes(k);
const front=u=>present(u)&&frontSlots(u.side).includes(u.slot);
const rear=u=>present(u)&&!front(u);
const mobile=u=>alive(u)&&!status(u,'mobility');
const shooter=u=>alive(u)&&u.kind==='tank'&&!status(u,'fire');
const position=(s,id)=>s.units.find(u=>u.id===id);
const at=(s,slot)=>s.units.find(u=>u.slot===slot);
const arv=(s,t)=>position(s,upper(t)+'-ARV');
const sideUnits=(s,t)=>s.units.filter(u=>u.side===t);
const normalizeID=v=>typeof v==='string'&&v.length<=16?v.toUpperCase():'';
const bound=(n,min,max)=>Math.max(min,Math.min(max,n));
const roundOf=p=>Math.floor((p-1)/2)+1;
const phaseSide=p=>p%2?'r':'b';
const label=t=>t==='r'?'红方':'蓝方';
const ok='Success';
const err=(errors)=>({status:'Error',errors:Array.isArray(errors)?errors:[errors]});

export const RULES=Object.freeze({
  hit:80,movingHit:60,starBonus:10,smokeMultiplier:.25,repairMultiplier:.7,
  penetration:4,critical:5,chip:2,supportMobile:10,supportImmobile:85,
  maxStars:2
});

function newUnit(id,t,kind,slot){
  return {id,side:t,kind,slot,hp:kind==='arv'?3:4,dead:false,statuses:[],stars:0,
    medal:false,smokeReady:kind==='tank',smokeUntil:0,forcedUntil:0,repairDue:0,tow:false};
}
export function newGame(){
  return {version:VERSION,phase:1,rng:0,units:SIDES.flatMap(t=>[
    ...frontSlots(t).map(id=>newUnit(id,t,'tank',id)),
    newUnit(upper(t)+'-ARV',t,'arv',home(t))
  ]),support:{r:1,b:1},repairLost:{r:false,b:false},jobs:{r:null,b:null},
    pending:[],pendingSupport:false,winner:null,last:null,history:[]};
}
export const initial=newGame();
// The old smoke-only sample was not a game. It never stored combat data.
function game(snapshot){return snapshot?.version===VERSION?copy(snapshot):newGame();}
function current(s){return phaseSide(s.phase);}
function descriptor(s){return {phase:s.phase,turn:roundOf(s.phase),side:current(s),sideName:label(current(s))};}
function combatReady(u){return shooter(u)&&front(u)&&!status(u,'stun')&&!u.tow;}
function canTarget(s,u,team){
  return alive(u)&&u.side!==team&&(front(u)||(u.kind==='tank'&&!s.repairLost[u.side]));
}
function canRepair(s,t){
  const a=arv(s,t);
  return !s.repairLost[t]&&!s.jobs[t]&&alive(a)&&a.slot===home(t)&&!status(a,'mobility');
}
function damaged(u){return u.hp<hpMax(u)||status(u,'fire')||status(u,'mobility')||!u.smokeReady;}
function event(events,type,fields={}){events.push({type,...fields});}
function fail(message){return {message};}

function validatePlan(s,raw){
  if(s.winner)return {errors:[fail('游戏已结束，可使用 Turn Back 回退。')]};
  if(!Array.isArray(raw)||raw.length>28)return {errors:[fail('actions 必须是数组，最多 28 条。')]};
  const team=current(s),items=[],errors=[],seen=new Set(),work=new Set();
  for(let i=0;i<raw.length;i++){
    const a=raw[i],id=normalizeID(a?.unit),type=typeof a?.action==='string'?a.action.slice(0,32):'';
    const reject=message=>errors.push({index:i,unit:id||null,action:type||null,message});
    if(!exact(a,['unit','action','target','slot'])||!TYPES.includes(type)){reject('未知操作或参数。');continue;}
    const u=position(s,id);
    if(!alive(u)||u.side!==team){reject('单位不存在、已退出战斗或不属于当前阵营。');continue;}
    if(status(u,'stun')){reject('单位处于震慑，本半回合不能行动。');continue;}
    if(u.tow){reject('单位正在被拖曳。');continue;}
    if(seen.has(id+':'+type)){reject('同一单位不能重复提交相同操作。');continue;}
    seen.add(id+':'+type);
    if(['move','repair','tow','clear_wreck'].includes(type)){
      // One work action, except moving into position then performing a tow or
      // explicitly requesting repair in that slot is legal.
      const key=id+':'+(type==='move'?'move':'work');
      if(work.has(key)){reject('同一单位只能提交一次移动和一次工作指令。');continue;}
      work.add(key);
    }
    const needsTarget=['attack','tow','clear_wreck'].includes(type),needsSlot=type==='move';
    if(needsTarget!==('target' in a)||needsSlot!==('slot' in a)){reject(needsTarget?'必须指定 target，不能附带 slot。':needsSlot?'必须指定 slot，不能附带 target。':'操作不接受 target 或 slot。');continue;}
    items.push({unit:id,action:type,...(needsTarget?{target:normalizeID(a.target)}:{}),...(needsSlot?{slot:normalizeID(a.slot)}:{})});
  }
  if(errors.length)return {errors};
  // Work on a throwaway projection. No dice and no persisted state changes.
  const sim=copy(s);
  const byType=type=>items.filter(a=>a.action===type);
  const reject=(a,message)=>errors.push({unit:a.unit,action:a.action,target:a.target,slot:a.slot,message});
  for(const a of byType('smoke')){
    const u=position(sim,a.unit);
    if(u.kind!=='tank'||!u.smokeReady)reject(a,'没有可用烟幕。');
    else u.smokeReady=false;
  }
  // Resolve simultaneous moves: reserve unique destinations and release all
  // moving origins first. This permits swaps, but not entering a wreck slot.
  const moves=byType('move'),destinations=new Set(),moving=new Set(moves.map(a=>a.unit));
  for(const a of moves){
    const u=position(sim,a.unit),owner=at(sim,a.slot);
    const permitted=frontSlots(team).includes(a.slot)||(!sim.repairLost[team]&&(u.kind==='arv'?a.slot===home(team):a.slot===repair(team)));
    if(!mobile(u))reject(a,'动力损坏，无法自主移动。');
    else if(!permitted||u.slot===a.slot)reject(a,'目标格不合法或就是当前格。');
    else if(destinations.has(a.slot)||owner&&!moving.has(owner.id))reject(a,'目标格被占用或已被本批次预留。');
    else if(u.kind==='arv'&&sim.jobs[team])reject(a,'维修车正在进行拖曳工作。');
    destinations.add(a.slot);
  }
  if(errors.length)return {errors};
  for(const a of moves)position(sim,a.unit).slot=null;
  for(const a of moves)position(sim,a.unit).slot=a.slot;
  for(const a of byType('repair')){
    const u=position(sim,a.unit);
    if(u.kind!=='tank'||u.slot!==repair(team)||!canRepair(sim,team))reject(a,'维修需要坦克及可用 ARV 均在己方维修区。');
    else if(!damaged(u))reject(a,'车辆不需要维修或补充烟幕。');
  }
  for(const a of items.filter(a=>['tow','clear_wreck'].includes(a.action))){
    const u=position(sim,a.unit),v=position(sim,a.target),t=team;
    if(u.kind!=='arv'||!mobile(u)||sim.jobs[t]||sim.repairLost[t]){reject(a,'需要可用且未执行其它拖曳工作的 ARV。');continue;}
    if(!present(v)||v.side!==t||v.kind!=='tank'||!front(v)){reject(a,'目标必须是己方前线战斗车辆。');continue;}
    if(a.action==='clear_wreck'){
      if(!v.dead){reject(a,'清理残骸只能用于已退出战斗的车辆。');continue;}
      // Wreck removal does not need an empty front slot or a repair slot.
    }else{
      if(!alive(v)||!status(v,'mobility')){reject(a,'拖救必须是存活且失去动力的车辆。');continue;}
      if(!front(u)||Math.abs(frontSlots(t).indexOf(u.slot)-frontSlots(t).indexOf(v.slot))!==1){reject(a,'拖救时 ARV 必须处在目标相邻前线格。');continue;}
      if(at(sim,repair(t))||at(sim,home(t))){reject(a,'拖救需要后方维修位及 ARV 位空闲。');continue;}
    }
    sim.jobs[t]={kind:a.action,target:v.id};
    v.tow=true;
  }
  if(byType('repair').length&&sim.jobs[team])errors.push(fail('ARV 正在拖曳，本批次不能同时执行维修。'));
  // A pending tow job reserves the two rear bays until it returns.
  if(s.jobs[team]?.kind==='tow'&&moves.some(a=>[home(team),repair(team)].includes(a.slot)))errors.push(fail('拖救正在进行，维修位已为拖救返回预留。'));
  for(const a of byType('attack')){
    const u=position(sim,a.unit),v=position(sim,a.target);
    if(!combatReady(u))reject(a,'单位无法开火（维修中、火力损坏或拖曳中）。');
    else if(!canTarget(sim,v,team))reject(a,'目标无效，维修位内的 ARV 受硬掩体保护。');
  }
  return errors.length?{errors}:{items};
}

// Pseudorandom state is internal; it is seeded once using the platform's random
// source and is restored by Back. Rejection sampling avoids modulo bias.
function seed(s){if(!s.rng)s.rng=crypto.getRandomValues(new Uint32Array(1))[0]||0x9e3779b9;}
function die(s,n){
  const limit=0x100000000-(0x100000000%n);
  let x;
  do{x=s.rng>>>0;x^=x<<13;x^=x>>>17;x^=x<<5;s.rng=x>>>0;x=s.rng;}while(x>=limit);
  return x%n+1;
}
function roll(s,record,name,sides,mod=0){
  const point=die(s,sides),value=point+mod;
  record.dice.push({name,die:'D'+sides,point,modifier:mod,value});
  return value;
}
function destroy(u){
  u.hp=0;u.dead=true;u.statuses=[];u.smokeUntil=0;u.repairDue=0;
}
function award(u,n){
  u.stars=Math.min(RULES.maxStars,u.stars+n);
  if(u.stars===2)u.medal=true;
}
function applyStatus(u,k){
  if(u.dead||status(u,k))return false;
  u.statuses.push(k);return true;
}
function health(u){
  u.hp=Math.max(0,u.hp-1);
  if(!u.hp)destroy(u);
}
function chip(s,r,target,shooterUnit){
  if(roll(s,r,'擦伤',2)===RULES.chip){
    health(target);
    r.result=target.dead?'擦伤耗尽HP，退出战斗':'未穿透，HP -1';
    if(target.dead)award(shooterUnit,1);
  }else r.result='未穿透，无伤';
}

function shot(s,a,events,moved,shootingStars){
  const u=position(s,a.unit),v=position(s,a.target);
  const r={type:'shot',unit:u.id,target:v.id,dice:[],result:''};
  // A submitted shot is committed; never secretly retarget after overkill.
  if(!alive(v)){r.result='目标已退出战斗，本次射击不转移目标';events.push(r);return;}
  const stars=shootingStars[u.id]??u.stars;
  const special=u.side==='r'&&roll(s,r,'特殊弹种',4)===4?1:0;
  let probability=(moved.has(u.id)||u.forcedUntil===s.phase?RULES.movingHit:RULES.hit)+Math.floor(stars)*RULES.starBonus;
  if(v.smokeUntil>s.phase)probability*=RULES.smokeMultiplier;
  if(rear(v))probability*=RULES.repairMultiplier;
  probability=bound(Math.round(probability),0,100);r.hitChance=probability;
  if(roll(s,r,'命中',100)>probability){r.result='未命中';events.push(r);return;}
  // Abstract unit-class zone rules from the agreed dice table.
  const zone=roll(s,r,'部位',6);
  const lower=v.side==='r'?zone>=5:zone<=5;
  r.zone=lower?'lower':'upper';
  if(v.side==='b'&&!lower&&!(u.side==='r'&&stars>=2)){
    r.penetration='ricochet';chip(s,r,v,u);events.push(r);return;
  }
  const penalty=v.side==='r'&&lower?-1:0;
  const pen=roll(s,r,'穿透',6,special+(u.side==='b'&&stars>=2?0:penalty));
  if(pen<=0){r.penetration='failed';r.result='修正后无效，未穿透且不扣HP';events.push(r);return;}
  if(pen<RULES.penetration){r.penetration='failed';chip(s,r,v,u);events.push(r);return;}
  r.penetration='success';
  const rearMod=rear(v)?-1:0;
  const critical=roll(s,r,'Critical',6,penalty+rearMod);
  if(critical>=RULES.critical){
    destroy(v);award(u,1);r.result='Critical：退出战斗';events.push(r);return;
  }
  const after=roll(s,r,'普通后效',6,penalty+rearMod);
  if(after<=0){r.penetration='failed';r.result='修正后无后效，未穿透且不扣HP';events.push(r);return;}
  health(v);
  if(v.dead||after>=5){destroy(v);award(u,1);r.result='穿透，HP -1，退出战斗';events.push(r);return;}
  const k=after<=2?'stun':(roll(s,r,'损坏类型',2)===1?'fire':'mobility');
  const newly=applyStatus(v,k);
  if(newly)award(u,.5);
  r.result='穿透，HP -1，'+({stun:'震慑',fire:'火力损坏',mobility:'动力损坏'}[k])+(newly?'':'（已有状态）');
  events.push(r);
}
function air(s,team,events){
  s.support[team]--;
  event(events,'support',{side:team,support:'clu',remaining:s.support[team]});
  for(const target of sideUnits(s,other(team)).filter(u=>alive(u)&&front(u))){
    const r={type:'clu',target:target.id,dice:[],result:''};
    const avoid=mobile(target);
    if(avoid)target.forcedUntil=s.phase+1;
    r.hitChance=avoid?RULES.supportMobile:RULES.supportImmobile;
    if(roll(s,r,'CLU命中',100)>r.hitChance){r.result=avoid?'避险成功，下一轮移动命中修正':'未命中';events.push(r);continue;}
    const after=roll(s,r,'CLU后效',9);
    if(after>=7){destroy(target);r.result='退出战斗';}
    else{
      const k=after<=3?'stun':roll(s,r,'损坏类型',2)===1?'fire':'mobility';
      applyStatus(target,k);r.result=({stun:'震慑',fire:'火力损坏',mobility:'动力损坏'}[k]);
    }
    events.push(r);
  }
}
function cancelJob(s,t,events){
  const j=s.jobs[t];if(!j)return;
  const u=position(s,j.target);if(u)u.tow=false;
  s.jobs[t]=null;event(events,'tow_cancelled',{side:t,target:j.target});
}
function collapse(s,t,events){
  if(s.repairLost[t]||alive(arv(s,t)))return;
  s.repairLost[t]=true;cancelJob(s,t,events);
  event(events,'repair_lost',{side:t});
  const u=at(s,repair(t));
  if(!u)return;
  u.repairDue=0;
  if(!mobile(u)||!frontSlots(t).some(slot=>!at(s,slot))){
    destroy(u);u.slot=null;event(events,'abandoned',{unit:u.id,reason:'维修区失效且无法返回前线'});
  }else event(events,'evacuate_pending',{unit:u.id});
}
function recover(s,t,events){
  const a=arv(s,t),j=s.jobs[t];
  if(j&&j.due<=s.phase){
    const v=position(s,j.target);
    if(!mobile(a)||!present(v)||(j.kind==='tow'&&(!alive(v)||at(s,repair(t))||at(s,home(t)))))cancelJob(s,t,events);
    else{
      v.tow=false;s.jobs[t]=null;
      if(j.kind==='clear_wreck'){v.slot=null;event(events,'wreck_cleared',{unit:v.id,arv:a.id});}
      else{a.slot=home(t);v.slot=repair(t);event(events,'tow_completed',{unit:v.id,arv:a.id});}
    }
  }
  const u=at(s,repair(t));
  if(s.repairLost[t]&&u){
    const slot=frontSlots(t).find(x=>!at(s,x));
    if(mobile(u)&&slot){u.slot=slot;u.repairDue=0;event(events,'evacuated',{unit:u.id,slot});}
    else{destroy(u);u.slot=null;event(events,'abandoned',{unit:u.id,reason:'维修区失效，无法返回前线'});}
  }else if(alive(u)&&u.repairDue&&u.repairDue<=s.phase&&canRepair(s,t)){
    u.hp=hpMax(u);u.statuses=[];u.smokeReady=true;u.smokeUntil=0;u.repairDue=0;
    event(events,'repaired',{unit:u.id});
  }
  // Newly towed units have arrived; begin a separate repair cycle.
  const now=at(s,repair(t));
  if(alive(now)&&canRepair(s,t)&&damaged(now)&&!now.repairDue){
    now.repairDue=s.phase+2;event(events,'repair_started',{unit:now.id,due:now.repairDue});
  }
}
function afterStart(s,events){
  const team=current(s);
  for(const u of sideUnits(s,team)){
    if(u.smokeUntil&&u.smokeUntil<=s.phase){u.smokeUntil=0;event(events,'smoke_expired',{unit:u.id});}
  }
  recover(s,team,events);
}
function victory(s){
  const capable=t=>sideUnits(s,t).some(u=>shooter(u)||(alive(u)&&u.kind==='tank'&&u.slot===repair(t)&&canRepair(s,t)));
  const r=capable('r'),b=capable('b');
  s.winner=r&&b?null:r?'r':b?'b':'draw';
}
function snapshot(s){
  const {history,...data}=s;return copy(data);
}
function saveHistory(s){
  s.history.push(snapshot(s));
  while(s.history.length>40||JSON.stringify(s.history).length>145000)s.history.shift();
}
export function nextTurn(s){
  if(s.winner)return err('游戏已结束。');
  const validation=validatePlan(s,s.pending);
  if(validation.errors)return err(validation.errors);
  if(s.pendingSupport&&s.support[current(s)]!==1)return err('支援已用完。');
  seed(s);saveHistory(s);
  const team=current(s),before=descriptor(s),events=[],moved=new Set(),
    shootingStars=Object.fromEntries(sideUnits(s,team).map(u=>[u.id,u.stars]));
  const plan=validation.items,byType=type=>plan.filter(a=>a.action===type);
  for(const a of byType('smoke')){
    const u=position(s,a.unit);u.smokeReady=false;u.smokeUntil=s.phase+2;event(events,'smoke',{unit:u.id,until:u.smokeUntil});
  }
  const moves=byType('move');
  for(const a of moves){const u=position(s,a.unit);u.slot=null;u.repairDue=0;}
  for(const a of moves){position(s,a.unit).slot=a.slot;moved.add(a.unit);event(events,'move',{unit:a.unit,slot:a.slot});}
  for(const a of plan.filter(a=>['tow','clear_wreck'].includes(a.action))){
    s.jobs[team]={kind:a.action,target:a.target,due:s.phase+2};
    position(s,a.target).tow=true;
    event(events,'tow_started',{unit:a.unit,target:a.target,kind:a.action,due:s.phase+2});
  }
  const bay=at(s,repair(team));
  if(alive(bay)&&!canRepair(s,team))bay.repairDue=0;
  if(alive(bay)&&canRepair(s,team)&&damaged(bay)&&!bay.repairDue){
    bay.repairDue=s.phase+2;event(events,'repair_started',{unit:bay.id,due:bay.repairDue});
  }
  for(const a of byType('attack').sort((a,b)=>a.unit.localeCompare(b.unit)))shot(s,a,events,moved,shootingStars);
  if(s.pendingSupport)air(s,team,events);
  for(const t of SIDES){
    collapse(s,t,events);
    const j=s.jobs[t];if(j&&!mobile(arv(s,t)))cancelJob(s,t,events);
  }
  for(const u of sideUnits(s,team)){
    if(status(u,'stun')){u.statuses=u.statuses.filter(x=>x!=='stun');event(events,'stun_expired',{unit:u.id});}
    if(u.forcedUntil===s.phase)u.forcedUntil=0;
  }
  s.pending=[];s.pendingSupport=false;s.phase++;
  afterStart(s,events);victory(s);
  const result={status:ok,resolved:before,next:descriptor(s),events,winner:s.winner};
  s.last=copy(result);return result;
}
function back(s){
  if(!s.history.length)return err('已到达最早可回退的回合。');
  const previous=s.history.pop(),history=s.history;
  const result={...previous,history};
  return {snapshot:result,value:{status:ok,...descriptor(result),pending:copy(result.pending),pendingSupport:result.pendingSupport,winner:result.winner,backCount:history.length}};
}

function projectedUnit(u,p){
  return u?{id:u.id,kind:u.kind,hp:u.hp,stars:u.stars,statuses:u.statuses,
    smoke:u.smokeUntil>p?'active':u.smokeReady?'ready':'spent',medal:u.medal,dead:u.dead,tow:u.tow}:null;
}
function board(s){
  return Object.fromEntries(SIDES.map(t=>[t,{front:frontSlots(t).map(slot=>projectedUnit(at(s,slot),s.phase)),
    rear:[home(t),repair(t)].map(slot=>projectedUnit(at(s,slot),s.phase)),repairLost:s.repairLost[t],support:s.support[t]}]));
}
function publicState(s){
  return {status:ok,...descriptor(s),board:board(s),units:s.units.map(u=>({...projectedUnit(u,s.phase),side:u.side,slot:u.slot,
    forced:u.forcedUntil===s.phase,repairDue:u.repairDue,available:alive(u)&&u.side===current(s)&&!status(u,'stun')&&!u.tow&&!(u.kind==='arv'&&s.jobs[u.side])})),
    support:copy(s.support),jobs:copy(s.jobs),pending:copy(s.pending),pendingSupport:s.pendingSupport,winner:s.winner,
    backCount:s.history.length,last:s.last};
}
const empty={type:'object',properties:{},additionalProperties:false};
const actionSchema={type:'object',properties:{unit:{type:'string',maxLength:16,description:'单位 ID，如 R01、R-ARV'},
  action:{type:'string',enum:TYPES},target:{type:'string',maxLength:16,description:'攻击、拖救或清理目标单位 ID'},
  slot:{type:'string',maxLength:16,description:'己方前线格 R01-R06 或 R-HOME（ARV）、R-REPAIR（坦克），蓝方用 B 前缀'}},
  required:['unit','action'],additionalProperties:false};
export const tools=[
  {name:'unit_action',label:'UnitAction',description:'批量提交当前半回合完整命令草稿；再次调用覆盖，空数组清除。只校验，不投骰。move 可与 smoke、attack 或 repair/tow 配合。返回 Success 或详细错误。',
    inputSchema:{type:'object',properties:{actions:{type:'array',items:actionSchema,maxItems:28}},required:['actions'],additionalProperties:false},
    example:{actions:[{unit:'R02',action:'smoke'}]},
    run(args,state){
      if(!exact(args,['actions']))return err('只接受 actions 数组。');
      const s=game(state.read()),v=validatePlan(s,args.actions);if(v.errors)return err(v.errors);
      s.pending=v.items;state.write(s);return ok;
    }},
  {name:'turn',label:'Turn',description:'Next 结算当前半回合，返回全部投骰与判定结果；Back 回退一整个已结算的半回合，并恢复随机数、状态与草稿。',
    inputSchema:{type:'object',properties:{action:{type:'string',enum:['Next','Back']}},required:['action'],additionalProperties:false},example:{action:'Next'},
    run(args,state){
      if(!exact(args,['action'])||!['Next','Back'].includes(args.action))return err('请选择 Next 或 Back。');
      const s=game(state.read());
      if(args.action==='Back'){const r=back(s);if(r.snapshot){state.write(r.snapshot);return r.value;}return r;}
      const result=nextTurn(s);if(result.status===ok)state.write(s);return result;
    }},
  {name:'fire_support',label:'FireSupport',description:'暂存当前阵营一次 CLU 支援或取消暂存；实际结算时消耗；每方全局一次。仅影响前线。',
    inputSchema:{type:'object',properties:{support:{type:'string',enum:['clu','cancel']}},required:['support'],additionalProperties:false},example:{support:'clu'},
    run(args,state){
      if(!exact(args,['support'])||!['clu','cancel'].includes(args.support))return err('请选择 clu 或 cancel。');
      const s=game(state.read());if(s.winner)return err('游戏已结束。');
      if(args.support==='clu'&&s.support[current(s)]!==1)return err('当前阵营已用完 CLU。');
      s.pendingSupport=args.support==='clu';state.write(s);return ok;
    }},
  {name:'state',label:'State',readOnly:true,description:'只读查询正式棋盘、当前阵营、单位资格、草稿、维修拖曳、支援余量与上一轮投骰；不暴露随机数内部状态。',
    inputSchema:empty,run(args,state){if(!exact(args,[]))return err('无需参数。');return publicState(game(state.read()));}}
];

export function view(snapshot){
  const s=game(snapshot),b=board(s),d=descriptor(s);
  return {title:'第 '+d.turn+' 回合 · '+d.sideName,kind:'armor-board',board:b,columns:6,
    cells:SIDES.flatMap(t=>b[t].front.map((u,i)=>({text:u?.id||frontSlots(t)[i],tone:t,highlight:u?.smoke==='active'}))),
    detail:s.winner?'游戏结束 · '+(s.winner==='draw'?'平局':label(s.winner)+'获胜'):
      '待执行 '+s.pending.length+' 条'+(s.pendingSupport?' · CLU 待命':'')};
}

// Simplified smoke-duration example. No movement, firing or battle resolution.
export const initial = { turn:1, smoke:{} };
const empty = { type:'object', properties:{}, additionalProperties:false };
const units = ['r','b'].flatMap(team=>Array.from({length:6}, (_,i)=>team+'0'+(i+1)));

function noArgs(args) {
  if (Object.keys(args).length) throw Error('此工具无需参数');
}
export const tools = [
  { name:'smoke', label:'拉烟', description:'给一个前线单位施放烟幕，持续到下一回合结束。',
    inputSchema:{type:'object',properties:{unit:{type:'string',enum:units}},required:['unit'],additionalProperties:false},
    example:{unit:'r02'},
    run(args, state) {
      if (Object.keys(args).length !== 1 || !units.includes(args.unit)) throw Error('请指定 r01–r06 或 b01–b06');
      const s = state.read();
      if (s.smoke[args.unit]) throw Error('已有烟幕');
      s.smoke[args.unit] = s.turn + 1;
      state.write(s);
      return s;
    }
  },
  { name:'advance', label:'下一回合', description:'结束本回合，移除到期烟幕。',inputSchema:empty,
    run(args, state) {
      noArgs(args);
      const s = state.read();
      s.turn++;
      for (const [id, end] of Object.entries(s.smoke)) if (end < s.turn) delete s.smoke[id];
      state.write(s);
      return s;
    }
  },
  { name:'state', readOnly:true, label:'读盘', description:'读取当前回合和烟幕的最后有效回合。',inputSchema:empty,
    run(args, state) { noArgs(args); return state.read(); }
  }
];

// Presentation fixture only: no invented combat results enter the saved smoke state.
function demoBoard(s) {
  const tank=(id,hp=4,stars=0,statuses=[],smoke='ready',medal=false)=>({
    id,kind:'tank',hp,stars,statuses,smoke:s.smoke[id.toLowerCase()]?'active':smoke,medal,dead:hp===0
  });
  const arv=(id,hp=3)=>({id,kind:'arv',hp,stars:0,statuses:[],smoke:'spent',medal:false,dead:false});
  return {
    r:{front:[
      tank('R01',2,2,['stun','fire','mobility'],'spent',true),
      tank('R02',4,.5),
      tank('R03',0),
      tank('R04',3,1,['fire'],'spent'),
      null,
      tank('R06',2,.5,['mobility'])
    ],rear:[arv('R-ARV'),tank('R05',2,2,['stun','fire','mobility'],s.turn<3?'active':'spent',true)]},
    b:{front:[
      tank('B01',0),
      tank('B02',3,.5,[],s.turn<3?'active':'spent'),
      tank('B03',4),
      tank('B04',2,2,['stun','mobility'],'spent',true),
      tank('B05',3,1,['fire']),
      tank('B06',4)
    ],rear:[arv('B-ARV',2),null]}
  };
}

export function view(s) {
  return {
    title:'第 '+s.turn+' 回合　·　中盘 DEMO',
    kind:'armor-board',
    board:demoBoard(s),
    columns:6,
    cells:units.map(id=>({
      text:id.toUpperCase(),tone:id[0],highlight:!!s.smoke[id]
    })),
    detail:('演示棋盘 · 仅烟幕与回合为可操作状态。 '+Object.entries(s.smoke).map(([id,end])=>id.toUpperCase()+' 烟幕持续至第 '+end+' 回合结束').join(' · ')).trim()
  };
}

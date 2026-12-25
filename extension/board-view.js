// Trusted, data-only renderer. Never mounts module-supplied HTML, URLs or code.
// Reference-based silhouettes are bundled here, not received from MCP modules.
(() => {
  const ns='http://www.w3.org/2000/svg';
  let uid=0;
  const node=(tag,attrs={},text)=>{
    const e=document.createElementNS(ns,tag);
    for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));
    if(text!=null)e.textContent=text;
    return e;
  };
  const add=(parent,tag,attrs,text)=>{const e=node(tag,attrs,text);parent.append(e);return e;};
  const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
  // Original reference-based T-80BV, facing left before rotation.
  function bv(prefix) { return `
    <defs><clipPath id="${prefix}-h"><path d="M76 -51 Q74 -51 74 -45 V-30 H83 V30 H74 V45 Q74 51 78 51 H273 V-51Z"/></clipPath>
    <clipPath id="${prefix}-t"><path d="M138 -15 Q146 -37 173 -43 Q194 -48 213 -36 Q225 -25 225 0 Q225 24 208 37 Q190 47 164 40 Q144 33 138 15Z"/></clipPath></defs>
    <rect x="86" y="-55" width="186" height="18" rx="4" fill="#41483d" stroke="#30382e" stroke-width=".8"/>
    <rect x="86" y="37" width="186" height="18" rx="4" fill="#41483d" stroke="#30382e" stroke-width=".8"/>
    ${repeat(31,i=>`<path d="M${89+i*6} -54 V-38 M${89+i*6} 38 V54" stroke="#7b8170" stroke-width="1.1"/>`)}
    <path d="M76 -51 Q74 -51 74 -45 V-30 H83 V30 H74 V45 Q74 51 78 51 H273 V-51Z" fill="#83916a" stroke="#3d4837" stroke-width="1"/>
    <g clip-path="url(#${prefix}-h)">
    <path d="M69 -54 H113 L145 -31 L130 -6 L105 -19 L68 -13Z" fill="#998061"/>
    <path d="M86 -52 L100 -20 L80 -7 L108 21 L137 19 L131 52 H65Z" fill="#829d98"/>
    <path d="M129 -55 L169 -55 L158 -32 L131 -25 L122 -36Z" fill="#77864d"/>
    <path d="M162 -53 L201 -53 L215 -30 L199 -4 L175 -21 Z" fill="#90a59e"/>
    <path d="M193 55 L207 21 L233 13 L252 29 L249 55Z" fill="#896d51"/>
    <path d="M222 -55 L264 -55 L247 -24 L275 -17 L275 13 L244 4 L227 -17Z" fill="#927250"/>
    <path d="M261 4 L276 16 V56 H230 L255 30Z" fill="#72908b"/>
    </g>
    <path d="M86 -30 H272 M86 30 H272" stroke="#59654b" stroke-width=".9" fill="none"/>
    <g fill="none" stroke="#4e5d45" stroke-width=".65">
    <rect x="87" y="-49" width="27" height="17"/><rect x="118" y="-49" width="19" height="17"/><rect x="141" y="-49" width="31" height="17"/>
    <rect x="87" y="32" width="30" height="17"/><rect x="121" y="32" width="27" height="17"/><rect x="153" y="32" width="20" height="17"/>
    <rect x="237" y="-49" width="33" height="17"/><rect x="237" y="32" width="33" height="17"/>
    <path d="M89 -44 H110 M89 -40 H110 M89 38 H113 M89 42 H113"/></g>
    ${repeat(5,i=>`<rect x="${99+i*10}" y="-28" width="9" height="9" rx=".3" fill="${i%2?"#839166":"#9b9e7b"}" stroke="#596045" stroke-width=".55"/><rect x="${99+i*10}" y="19" width="9" height="9" rx=".3" fill="${i%2?"#829891":"#939f8b"}" stroke="#596045" stroke-width=".55"/>`)}
    <path d="M91 -15 H116 V15 H91Z" fill="#849264" stroke="#5d6b4b" stroke-width=".6"/>
    <rect x="118" y="-7" width="13" height="14" rx="2" fill="#697952" stroke="#4e5e40" stroke-width=".8"/>
    <rect x="234" y="-29" width="35" height="58" rx="1" fill="#65795b" stroke="#4c5a43" stroke-width=".7"/>
    <path d="M237 -25 V25 M241 -25 V25 M245 -25 V25 M249 -25 V25 M253 -25 V25 M257 -25 V25 M261 -25 V25 M265 -25 V25" stroke="#8e9880" stroke-width=".8"/>
    <path d="M271 -43 H279 M271 -31 H280 M271 31 H280 M271 43 H279" stroke="#616d5b" stroke-width="1.8"/>
    <ellipse cx="181" cy="1" rx="46" ry="44" fill="#263629" opacity=".25" transform="translate(3,2)"/>
    <path d="M138 -15 Q146 -37 173 -43 Q194 -48 213 -36 Q225 -25 225 0 Q225 24 208 37 Q190 47 164 40 Q144 33 138 15Z" fill="#7e926d" stroke="#45563f" stroke-width="1"/>
    <g clip-path="url(#${prefix}-t)">
    <path d="M167 -45 L188 -45 L181 -15 L151 -3 L138 -18Z" fill="#9ba67f"/>
    <path d="M186 -46 L217 -42 L225 -15 L203 3 L179 -6Z" fill="#7f9896"/>
    <path d="M195 6 L217 -5 L227 17 L207 37 L180 45 L181 23Z" fill="#937455"/>
    <path d="M139 12 L164 2 L184 24 L168 42 L141 31Z" fill="#899b63"/></g>
    <g stroke="#4a563c" stroke-width=".65">
    <rect x="146" y="-21" width="13" height="9" transform="rotate(-51 152 -17)" fill="#a0a77d"/>
    <rect x="152" y="-29" width="13" height="9" transform="rotate(-40 158 -25)" fill="#b0a38a"/>
    <rect x="161" y="-36" width="14" height="9" transform="rotate(-25 168 -32)" fill="#a79679"/>
    <rect x="172" y="-40" width="14" height="9" transform="rotate(-10 179 -35)" fill="#8f936c"/>
    <rect x="146" y="12" width="13" height="9" transform="rotate(51 152 17)" fill="#91a074"/>
    <rect x="152" y="20" width="13" height="9" transform="rotate(40 158 25)" fill="#89995d"/>
    <rect x="161" y="27" width="14" height="9" transform="rotate(25 168 32)" fill="#a98c6c"/>
    <rect x="172" y="31" width="14" height="9" transform="rotate(10 179 35)" fill="#98795a"/>
    ${repeat(3,i=>`<rect x="${148+i*12}" y="-12" width="11" height="24" fill="${i===2?"#8f9f92":"#98a278"}"/><path d="M${153+i*12} -11 V11" stroke="#63704e"/>`)}
    </g>
    <path d="M131 -6 L146 -11 V11 L131 6Z" fill="#9d8260" stroke="#64563f" stroke-width=".8"/>
    <path d="M0 -2 H134 V2 H0Z" fill="#81956b" stroke="#4d6248" stroke-width=".5"/>
    <path d="M18 -2 H42 V2 H18Z" fill="#849d96"/>
    <rect x="46" y="-3.4" width="22" height="6.8" fill="#987d5b" stroke="#6b684d" stroke-width=".6"/>
    <rect x="47" y="-3.4" width="2" height="6.8" fill="#b3ab84"/><rect x="0" y="-2.5" width="4" height="5" fill="#71835a"/>
    <path d="M94 -2 H113 V2 H94Z" fill="#93a6a0"/>
    <circle cx="189" cy="-17" r="11" fill="#586c59" stroke="#445747" stroke-width=".9"/>
    <circle cx="189" cy="-17" r="8.4" fill="#8a9e88" stroke="#637963" stroke-width=".6"/>
    <path d="M183 -24 L194 -22 L196 -12 L186 -9" fill="none" stroke="#4b6050" stroke-width="1.2"/>
    <circle cx="193" cy="15" r="11" fill="#718e83" stroke="#526757" stroke-width=".9"/>
    <path d="M193 4 A11 11 0 0 1 201 22 L193 15Z" fill="#ad906c" stroke="#736b55" stroke-width=".6"/>
    <circle cx="180" cy="22" r="6" fill="#7d998d" stroke="#536e60" stroke-width=".8"/>
    <rect x="171" y="-20" width="9" height="9" fill="#65784e" stroke="#46583b" stroke-width=".7"/>
    <rect x="169" y="-17" width="23" height="3.3" fill="#556849" stroke="#43543a" stroke-width=".6"/>
    <path d="M178 -18 H167" stroke="#394a36" stroke-width="1.5"/>
    <rect x="171" y="16" width="10" height="10" rx="1" fill="#8da076" stroke="#556a46" stroke-width=".6"/>
    <path d="M207 -32 L220 -20 V-10 L209 -16Z M211 15 L221 24 L207 37 L199 33Z" fill="#81958d" stroke="#566b5b" stroke-width=".8"/>
    <rect x="224" y="-34" width="11" height="68" rx="5" fill="#849b8e" stroke="#4d6457" stroke-width=".8"/>
    <path d="M224 -22 H235 M224 8 H235 M224 25 H235" stroke="#5c7564" stroke-width="1.2"/>
    <path d="M229 -33 V-27 M229 28 V34" stroke="#a1a994" stroke-width="2"/>`;
  }
  // Early M1, same approved reference-based silhouette, facing left before rotation.
  function m1(prefix) { return `
    <defs><linearGradient id="${prefix}-d"><stop offset="0" stop-color="#889077"/><stop offset="1" stop-color="#626c56"/></linearGradient>
    <linearGradient id="${prefix}-r"><stop offset="0" stop-color="#a0a58a"/><stop offset="1" stop-color="#798369"/></linearGradient></defs>
    <rect x="59" y="-55" width="228" height="18" rx="4" fill="#353b30" stroke="#282e26" stroke-width=".8"/>
    <rect x="59" y="37" width="228" height="18" rx="4" fill="#353b30" stroke="#282e26" stroke-width=".8"/>
    ${repeat(37,i=>`<path d="M${63+i*6} -54 V-38 M${63+i*6} 38 V54" stroke="#73786a" stroke-width="1.1"/>`)}
    <path d="M56 -52 H283 V52 H56 Q54 52 54 49 V-49Q54 -52 56 -52Z" fill="url(#${prefix}-d)" stroke="#434c3d" stroke-width="1.1"/>
    <path d="M54 -30 H105 L120 -17 V17 L105 30 H54Z" fill="#929b7e" stroke="#5e6952" stroke-width=".7"/>
    <path d="M83 -30 V30" stroke="#6a755d" stroke-width=".6"/>
    <path d="M55 -49 H79 V-31 H55Z M55 31 H79 V49 H55Z" fill="#90987c" stroke="#58634c" stroke-width=".8"/>
    <path d="M58 -44 Q67 -31 76 -44 M58 44 Q67 31 76 44" stroke="#626e53" fill="none" stroke-width=".7"/>
    <path d="M80 -49 H99 V-31 H80Z M80 31 H99 V49 H80Z" fill="#79876b" stroke="#59664e" stroke-width=".6"/>
    <path d="M99 -50 L126 -32 L97 -31Z M99 50 L126 32 L97 31Z" fill="#8c977a" stroke="#5d6a51" stroke-width=".6"/>
    <rect x="57" y="-52" width="225" height="2.5" fill="#b0b49c" opacity=".7"/><rect x="57" y="49.5" width="225" height="2.5" fill="#a2aa91" opacity=".7"/>
    <path d="M55 -52 V52 M282 -52 V52" stroke="#47523f" stroke-width=".9"/>
    <rect x="238" y="-34" width="44" height="68" fill="#7f8d70" stroke="#526049" stroke-width=".8"/>
    <rect x="241" y="-28" width="14" height="15" fill="#3c4738" stroke="#5a694e" stroke-width=".8"/>
    <rect x="241" y="13" width="14" height="15" fill="#3c4738" stroke="#5a694e" stroke-width=".8"/>
    ${repeat(6,i=>`<path d="M242 ${-26+i*2.3} H254 M242 ${15+i*2.3} H254" stroke="#849077" stroke-width=".7"/>`)}
    <rect x="255" y="-30" width="26" height="60" fill="#8a9578" stroke="#56634d" stroke-width=".7"/>
    <rect x="282" y="-32" width="6" height="64" rx="1" fill="#667659" stroke="#43523c" stroke-width=".8"/>
    <path d="M238 -41 H278 M238 41 H278" stroke="#536249" stroke-width=".7"/>
    <circle cx="276" cy="-43" r="4" fill="#617054" stroke="#44533c" stroke-width=".8"/><circle cx="276" cy="43" r="4" fill="#617054" stroke="#44533c" stroke-width=".8"/>
    <path d="M104 -11 L110 -24 L125 -49 L163 -48 L229 -44 L238 -38 V38 L229 44 L163 48 H132 L110 24 L104 11Z" fill="#273026" opacity=".28" transform="translate(3,2)"/>
    <path d="M104 -11 L110 -24 L122 -49 L161 -48 L228 -44 L238 -38 V38 L228 44 L161 48 H132 L110 24 L104 11Z" fill="url(#${prefix}-r)" stroke="#495640" stroke-width="1.1"/>
    <path d="M104 -11 L110 -24 L122 -49 L129 -38 L118 -12Z" fill="#a7ad94" stroke="#59664d" stroke-width=".75"/>
    <path d="M104 11 L110 24 L132 48 L137 37 L118 12Z" fill="#8d9a7b" stroke="#53634a" stroke-width=".75"/>
    <path d="M118 -12 L129 -38 L161 -36 L176 -23 L174 -10 H128Z" fill="#949e82" stroke="#69785b" stroke-width=".6"/>
    <path d="M118 12 L137 37 H170 L182 27 L178 10 H128Z" fill="#9ca68a" stroke="#68775b" stroke-width=".6"/>
    <path d="M162 -47 L163 -37 H228 L238 -38 L228 -44Z" fill="#8b967b" stroke="#5f6d54" stroke-width=".7"/>
    <path d="M161 48 L162 37 H228 L238 38 L228 44Z" fill="#6f7e61" stroke="#4e6046" stroke-width=".7"/>
    <rect x="161" y="-46" width="32" height="11" rx=".6" fill="#828f72" stroke="#536149" stroke-width=".65"/>
    <rect x="165" y="35" width="28" height="10" rx=".6" fill="#78866a" stroke="#526149" stroke-width=".65"/>
    <path d="M197 -36 H234 V36 H197Z" fill="#849275" stroke="#52634a" stroke-width=".7"/>
    <rect x="199" y="-24" width="30" height="11" fill="#929e81" stroke="#617151" stroke-width=".65"/>
    <rect x="199" y="-10" width="30" height="19" fill="#919c80" stroke="#617151" stroke-width=".65"/>
    <rect x="199" y="13" width="30" height="10" fill="#8c997d" stroke="#617151" stroke-width=".65"/>
    <path d="M229 -35 H236 V35 H229Z" fill="#a6ad92" stroke="#647257" stroke-width=".7"/>
    <circle cx="180" cy="-14" r="16" fill="#68785e" stroke="#4a5a40" stroke-width="1"/><circle cx="180" cy="-14" r="12.2" fill="#8b9a7e" stroke="#54654a" stroke-width=".7"/>
    <path d="M173 -22 L186 -22 L190 -16 L187 -7 L174 -7 L170 -16Z" fill="#a5ad91" stroke="#627357" stroke-width=".8"/>
    <circle cx="180" cy="14" r="12.5" fill="#77886b" stroke="#506248" stroke-width=".9"/><circle cx="180" cy="14" r="9.5" fill="#98a386" stroke="#687b5b" stroke-width=".6"/>
    <rect x="175" y="10" width="10" height="8" rx="1" fill="#7e9071" stroke="#566c4f" stroke-width=".7"/>
    <path d="M167 -14 H125" stroke="#52634a" stroke-width="2.6"/><path d="M147 -14 H125" stroke="#333e31" stroke-width="1.2"/>
    <rect x="159" y="-16" width="13" height="4" fill="#79886b" stroke="#4a5b42" stroke-width=".6"/>
    <path d="M174 14 H146" stroke="#3c4b35" stroke-width="1.6"/>
    <rect x="109" y="-10" width="19" height="20" fill="#869477" stroke="#53634b" stroke-width=".8"/>
    <path d="M0 -2.3 H57 V2.3 H0Z" fill="#8b997e" stroke="#54664c" stroke-width=".6"/>
    <rect x="57" y="-3.5" width="17" height="7" rx=".3" fill="#9da88d" stroke="#5c6b50" stroke-width=".7"/>
    <path d="M74 -2.9 L105 -3.3 V3.3 L74 2.9Z" fill="#8a997b" stroke="#56694c" stroke-width=".7"/>
    <rect x="105" y="-1.9" width="8" height="3.8" fill="#7d8d6e" stroke="#4d6044" stroke-width=".6"/>
    <rect x="0" y="-2.8" width="5" height="5.6" fill="#78896a" stroke="#516448" stroke-width=".5"/>
    <path d="M55 -3 V3 M53 -3 V3" stroke="#65795a" stroke-width=".7"/>
    <path d="M146 -45 H157 V-39 H146Z M146 39 H157 V45 H146Z" fill="#68795e" stroke="#4d6044" stroke-width=".65"/>
    <path d="M229 -43 L237 -37 M229 43 L237 37" stroke="#4c5e43" stroke-width="1.4"/>`;
  }
  const colors={stun:'#f0a13b',mobility:'#a986ee',fire:'#ef646a',moving:'#9dd5ff',repair_disabled:'#ef646a',tow_disabled:'#a986ee'};
  const labels={stun:'震慑',mobility:'动力损坏',fire:'火力损坏',moving:'移动中',repair_disabled:'维修能力损坏',tow_disabled:'拖曳能力损坏'};
  const star='M0 -10 L3 -3 L10 -3 L4.6 2 L6.4 10 L0 5.6 L-6.4 10 L-4.6 2 L-10 -3 L-3 -3Z';
  function medal(svg,rear) {
    const g=add(svg,'g',{transform:rear?'translate(50,182) scale(3.2)':'translate(50,66) scale(3.6)','data-medal':'true'});
    add(g,'path',{d:'M-9 -15 H9 L7 -3 L0 3 L-7 -3Z',fill:'#b54848'});
    add(g,'path',{d:'M-2.8 -15 H2.8 V0 H-2.8Z',fill:'#eac479'});
    add(g,'circle',{cy:9,r:9,fill:'#bd903b',stroke:'#f1cb78','stroke-width':'1.4'});
    add(g,'path',{d:star,transform:'translate(0,8) scale(.65)',fill:'#ffe3a1'});
  }
  function status(svg,type,x,y,scale) {
    const c=colors[type],g=add(svg,'g',{transform:`translate(${x},${y}) scale(${scale})`,'data-status':type});
    add(g,'title',{},labels[type]);
    if(type==='stun'){
      add(g,'path',{d:'M0 -14 L15 12 H-15Z',fill:c,stroke:'#29251f','stroke-width':1.4,'stroke-linejoin':'round'});
      add(g,'path',{d:'M0 -5 V3',stroke:'#29251f','stroke-width':3.4,'stroke-linecap':'round'});
      add(g,'circle',{cy:7,r:1.9,fill:'#29251f'});
    } else if(type==='moving'){
      add(g,'path',{d:'M-13 0 H13 M3 -10 L13 0 L3 10',stroke:'#203d52','stroke-width':6,fill:'none','stroke-linecap':'round','stroke-linejoin':'round'});
      add(g,'path',{d:'M-13 0 H13 M3 -10 L13 0 L3 10',stroke:c,'stroke-width':3.6,'stroke-dasharray':'5 3',fill:'none','stroke-linecap':'round','stroke-linejoin':'round'});
    } else if(type==='repair_disabled'||type==='tow_disabled'){
      if(type==='repair_disabled'){
        add(g,'path',{d:'M-13 -11 Q-17 -2 -9 3 L5 16 L11 10 L-2 -5 Q1 -13 -7 -15 L-7 -7Z',fill:c,stroke:'#30232a','stroke-width':1.4});
      }else{
        add(g,'rect',{x:-15,y:-5,width:19,height:10,rx:5,transform:'rotate(-35 -5 0)',fill:'none',stroke:c,'stroke-width':3});
        add(g,'rect',{x:-4,y:-5,width:19,height:10,rx:5,transform:'rotate(-35 5 0)',fill:'none',stroke:c,'stroke-width':3});
      }
      add(g,'path',{d:'M-13 13 L13 -13',stroke:'#30232a','stroke-width':6,'stroke-linecap':'round'});
      add(g,'path',{d:'M-13 13 L13 -13',stroke:c,'stroke-width':3.2,'stroke-linecap':'round'});
    } else if(type==='fire'){
      add(g,'path',{d:'M-5 -5 L0 -15 L5 -5 V13 H-5Z',fill:c,stroke:'#3b1d20','stroke-width':1.2});
      add(g,'path',{d:'M-11 11 L11 -11',stroke:'#3b1d20','stroke-width':5,'stroke-linecap':'round'});
      add(g,'path',{d:'M-11 11 L11 -11',stroke:c,'stroke-width':3.2,'stroke-linecap':'round'});
    } else {
      const d='M-11 -7 H3 L9 -2 H14 V9 H-11Z M-16 -3 H-11 M-16 4 H-11 M-5 -13 H5 M0 -13 V-7';
      add(g,'path',{d,stroke:'#251931',fill:'none','stroke-width':5,'stroke-linejoin':'round'});
      add(g,'path',{d,stroke:c,fill:'none','stroke-width':3,'stroke-linejoin':'round'});
    }
  }
  function drawStatuses(svg,unit,rear) {
    const upper=['stun','moving'].filter(k=>unit.statuses.includes(k));
    const faults=['mobility','fire','tow_disabled','repair_disabled'].filter(s=>unit.statuses.includes(s));
    const cx=rear?256:128,cy=rear?128:256;
    const normal=rear?3.4:4.4,small=rear?2.4:2.6;
    const line=(items,y)=>items.forEach((type,i)=>status(svg,type,cx+(items.length===1?0:i===0?-62:62),y,items.length===1?normal:small));
    if(upper.length)line(upper,faults.length?(rear?73:190):cy);
    if(faults.length)line(faults,upper.length?(rear?172:320):cy);
  }
  // A generic original tracked recovery-vehicle token, not a specific vehicle blueprint.
  function recoveryArt(art,team,rear){
    const g=add(art,'g',{transform:rear?'translate(256,128) rotate(-90) scale(1.09)':team==='r'?'translate(128,256) scale(1.09)':'translate(128,256) rotate(180) scale(1.09)','data-art':'arv'});
    const body=team==='r'?'#78896b':'#a59e78',panel=team==='r'?'#acaa83':'#c4b998';
    for(const x of [-99,61]){
      add(g,'rect',{x,y:-222,width:38,height:444,rx:10,fill:'#383d34',stroke:'#252922','stroke-width':3});
      for(let y=-211;y<215;y+=15)add(g,'path',{d:'M'+(x+4)+' '+y+' H'+(x+34),stroke:'#74786c','stroke-width':3});
    }
    add(g,'path',{d:'M-90 -208 H90 V175 L73 213 H-73 L-90 175Z',fill:body,stroke:'#384438','stroke-width':4});
    add(g,'rect',{x:-70,y:-195,width:140,height:100,rx:5,fill:'#626d55',stroke:'#424a3c','stroke-width':3});
    for(let y=-185;y<-100;y+=12)add(g,'path',{d:'M-60 '+y+' H60',stroke:'#a5aa8c','stroke-width':3});
    add(g,'path',{d:'M-66 -78 H64 L75 -44 V103 H-76 V-44Z',fill:panel,stroke:'#4b5543','stroke-width':4});
    for(const x of [-49,20])add(g,'rect',{x,y:-64,width:34,height:41,rx:5,fill:body,stroke:'#555c48','stroke-width':3});
    add(g,'rect',{x:-63,y:118,width:126,height:72,rx:5,fill:body,stroke:'#4b5543','stroke-width':3});
    add(g,'path',{d:'M-57 167 L57 167 M-57 143 L57 143',stroke:'#545e4a','stroke-width':4});
    add(g,'circle',{cx:0,cy:2,r:34,fill:'#555e4d',stroke:'#343b31','stroke-width':5});
    add(g,'path',{d:'M-16 0 H16 L24 151 H-24Z',fill:body,stroke:'#374135','stroke-width':5});
    add(g,'path',{d:'M-13 13 H13 L10 123 H-10Z',fill:panel,stroke:'#58614c','stroke-width':2});
    add(g,'rect',{x:-26,y:145,width:52,height:20,rx:3,fill:'#4b5141',stroke:'#343b32','stroke-width':3});
  }
  function workMark(svg,unit,rear,width,height){
    if(!unit.work)return;
    const label={idle:'Idle',tow:'拖曳',repair:'维修',resupply:'补给'}[unit.work];
    const c={idle:'#bfc6c4',tow:'#9dd5ff',repair:'#8fe1ae',resupply:'#ffd37e'}[unit.work];
    const x=rear?115:width/2,y=rear?height-18:height-57;
    const g=add(svg,'g',{'data-work':unit.work});
    add(g,'rect',{x:x-52,y:y-35,width:104,height:42,rx:7,fill:'#202522','fill-opacity':.86});
    add(g,'text',{x,y,'text-anchor':'middle','font-size':29,'font-weight':800,fill:c},label);
  }

  function grass(svg) {
    add(svg,'path',{d:'M0 12 Q16 -9 32 12 Q48 -9 64 12 Q80 -9 96 12 Q112 -9 128 12',
      transform:'translate(192,8)',stroke:'#42a66a','stroke-width':6,fill:'none','stroke-linecap':'round','data-terrain':'grass'});
  }
  function wrench(svg) {
    add(svg,'path',{d:'M-9 -12 A10 10 0 0 0 3 1 L15 13 A4 4 0 0 0 21 7 L9 -5 A10 10 0 0 0 5 -16 L5 -8 L-1 -6 L-7 -11 Z',
      transform:'translate(241,129) scale(3)',fill:'currentColor',opacity:.85,'data-placeholder':'repair'});
  }
  function wall(svg,team) {
    const y=team==='r'?268:-12;
    add(svg,'path',{d:`M1 ${y} H511`,stroke:'currentColor','stroke-width':12,'data-cover':'wall'});
  }
  function outline(svg,width,height,empty=false) {
    add(svg,'rect',{x:1,y:1,width:width-2,height:height-2,rx:7,fill:'none',stroke:'currentColor',
      'stroke-opacity':empty ? .3 : .55,'stroke-width':2,...(empty?{'stroke-dasharray':'13 8'}:{})});
  }
  function rankStar(svg,x,y,rank){
    const g=add(svg,'g',{transform:`translate(${x},${y}) scale(2.6)`,'data-rank':'true'});
    add(g,'path',{d:star,fill:rank>=1?'#eab308':'none',stroke:'#eab308','stroke-width':1});
    if(rank===.5){
      const clip='cb-star-'+(++uid),defs=add(g,'defs'),cp=add(defs,'clipPath',{id:clip});
      add(cp,'rect',{x:-11,y:-11,width:11,height:22});
      add(g,'path',{d:star,fill:'#eab308','clip-path':`url(#${clip})`});
    }
  }
  function bars(svg,unit,rear,width,height) {
    const hpMax=unit.kind==='arv'?3:4,step=(248+4)/hpMax,w=step-4;
    for(let i=0;i<hpMax;i++) {
      const offset=4+i*step;
      add(svg,'rect',{...(rear?{x:width-24,y:offset,width:18,height:w}:{x:offset,y:height-24,width:w,height:18}),
        rx:2,fill:i<unit.hp?'#269b68':'currentColor',opacity:i<unit.hp?1:.22,'data-hp':i+1});
    }
    for(let i=0;i<2;i++){
      const rank=unit.stars-i;if(rank<=0)continue;
      const center=4+(rear?i:hpMax-1-i)*step+w/2;
      rankStar(svg,rear?width-58:center,rear?center:height-50,rank);
    }
  }
  function towMark(svg,width,height){
    const g=add(svg,'g',{transform:`translate(${width*.5},${height*.77}) scale(3.6)`,'data-tow':'true',
      fill:'none',stroke:'#c5e7ff','stroke-width':3.4,'stroke-linejoin':'round'});
    add(g,'title',{},'拖曳中');
    add(g,'rect',{x:-17,y:-5,width:20,height:10,rx:5,transform:'rotate(-35 -7 0)'});
    add(g,'rect',{x:-3,y:-5,width:20,height:10,rx:5,transform:'rotate(-35 7 0)'});
  }
  function supportBar(board){
    const bar=document.createElement('div');
    bar.className='cb-support';
    bar.style.cssText='display:flex;justify-content:space-between;align-items:center;gap:4px;font:600 12px system-ui,sans-serif';
    for(const t of ['r','b']){
      if(!Number.isInteger(board[t].support))continue;
      const label=document.createElement('div');
      label.style.cssText='display:flex;gap:4px;align-items:center;color:'+(t==='r'?'#ff7777':'#75aaff');
      const icon=node('svg',{viewBox:'0 0 24 24',width:18,height:18,role:'img','aria-label':'CLU'});
      add(icon,'path',{d:'M12 2 L14 9 L22 14 L22 17 L14 15 L14 20 L17 22 L17 23 L12 22 L7 23 L7 22 L10 20 L10 15 L2 17 L2 14 L10 9 Z',fill:'currentColor',opacity:board[t].support?1:.35});
      // Use a div rather than the generic legacy cell's span styles.
      const word=document.createElement('div');word.textContent=(t==='r'?'红方':'蓝方')+' CLU '+board[t].support+'/1';label.append(icon,word);
      bar.append(label);
    }
    return bar;
  }
  function tile(unit,team,rear=false,index=0,exposed=false) {
    const width=rear?512:256,height=rear?256:512;
    const svg=node('svg',{viewBox:`0 0 ${width} ${height}`,role:'img',class:'cb-unit','data-unit':unit?.id||'empty','data-orientation':rear?'horizontal':'vertical'});
    svg.style.cssText=`width:100%;height:auto;aspect-ratio:${rear?'2':'1/2'};display:block;overflow:visible;min-width:0`;
    const col=team==='r'?'#ff7777':'#75aaff';
    if(!unit){
      outline(svg,width,height,true);
      if(rear&&index===1){grass(svg);wrench(svg);}
      if(rear&&index===0&&!exposed)wall(svg,team);
      return svg;
    }
    const hpMax=unit.kind==='arv'?3:4;
    svg.setAttribute('data-smoke',unit.smoke);
    svg.setAttribute('aria-label',unit.id+(unit.dead?' 退出战斗':` ${unit.hp}/${hpMax} HP ${unit.stars}星 ${unit.statuses.map(s=>labels[s]).join(' ')}`));
    const art=add(svg,'g',{'data-layer':'art',opacity:unit.dead ? .16 : 1});
    if(unit.kind==='arv'){
      recoveryArt(art,team,rear);
    } else {
      // The hull fills almost the entire slot width. The gun is intentionally
      // allowed to overhang into the central gap / beyond the repair slot.
      art.setAttribute('transform',rear?(team==='r'?'translate(612,128) scale(2.18) rotate(180)':'translate(628,128) scale(2.18) rotate(180)')
        :team==='r'?'translate(128,612) scale(2.18) rotate(-90)':'translate(128,-116) scale(2.18) rotate(90)');
      const prefix='cb-sprite-'+(++uid);
      art.innerHTML=team==='r'?bv(prefix):m1(prefix);
    }
    if(unit.smoke==='active'&&!unit.dead)add(svg,'rect',{x:2,y:2,width:width-4,height:height-4,rx:7,fill:'#d3d3d3','fill-opacity':.7,'data-layer':'smoke'});
    outline(svg,width,height);
    if(rear&&index===1)grass(svg);
    if(rear&&index===0&&!exposed)wall(svg,team);
    // HUD coordinates rotate with the slot; glyphs themselves remain upright.
    add(svg,'text',{x:rear?14:244,y:52,'text-anchor':rear?'start':'end','font-size':50,'font-weight':800,fill:col,'data-label':'true'},unit.id);
    if(unit.dead){
      const half=Math.min(width,height)*.34,cx=width/2,cy=height/2;
      add(svg,'path',{d:`M${cx-half} ${cy-half} L${cx+half} ${cy+half} M${cx+half} ${cy-half} L${cx-half} ${cy+half}`,stroke:'#e25353','stroke-width':20,'stroke-linecap':'round','data-destroyed':'true'});
      if(unit.tow)towMark(svg,width,height);
      return svg;
    }
    if(unit.medal)medal(svg,rear);
    if(unit.kind!=='arv'&&unit.smoke!=='spent')add(svg,'circle',{cx:rear?144:126,cy:36,r:14.4,fill:unit.smoke==='active'?'#fff':'#bfc3c6','data-smoke-dot':'true'});
    drawStatuses(svg,unit,rear);
    bars(svg,unit,rear,width,height);
    if(unit.tow)towMark(svg,width,height);
    workMark(svg,unit,rear,width,height);
    return svg;
  }
  function render(board){
    const root=document.createElement('div');
    root.className='cb-armor-board';
    root.style.cssText='display:grid;gap:5px;margin:10px 0 4px;min-width:0';
    function row(units,team,rear){
      const line=document.createElement('div');
      line.className=rear?'cb-armor-rear':'cb-armor-front';
      line.style.cssText='display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px;min-width:0;align-items:start';
      units.forEach((u,i)=>{
        const exposed=[...board[team].front,...board[team].rear].some(x=>x?.kind==='arv'&&x.work==='tow');
        const t=tile(u,team,rear,i,exposed);
        if(rear)t.style.gridColumn=i===0?'2 / span 2':'4 / span 2';
        line.append(t);
      });
      root.append(line);
    }
    if(Number.isInteger(board.r.support)||Number.isInteger(board.b.support))root.append(supportBar(board));
    if(!board.r.repairLost)row(board.r.rear,'r',true);
    row(board.r.front,'r',false);
    const divider=document.createElement('div');
    divider.className='cb-armor-gap';
    // Six equal columns have five 4px gaps. One long tile is twice a column.
    // Account for the two 5px row gaps in the full front-to-front distance.
    divider.style.cssText='position:relative;padding-top:max(0px, calc((100% - 20px) / 3 - 10px));min-width:0';
    const center=document.createElement('div');
    center.style.cssText='position:absolute;left:0;right:0;top:50%;height:1px;background:currentColor;opacity:.4';
    divider.append(center);
    const terrain=node('svg',{viewBox:'0 0 600 200','aria-hidden':'true','data-terrain':'decoration'});
    terrain.style.cssText='position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;opacity:.44';
    for(const [x,y] of [[48,70],[230,24],[436,147],[550,70]]){
      const g=add(terrain,'g',{transform:'translate('+x+','+y+')'});
      add(g,'path',{d:'M-32 14 Q-26 -18 -10 -8 Q4 -28 17 -11 Q35 -12 38 14Z',fill:'#507c51',opacity:.65});
      add(g,'path',{d:'M-25 11 Q-20 0 -15 11 Q-10 0 -5 11 Q0 0 5 11 M14 9 Q19 -2 24 9',fill:'none',stroke:'#7db178','stroke-width':2.5,'stroke-linecap':'round'});
    }
    for(const [x,y] of [[144,133],[375,47]]){
      const g=add(terrain,'g',{transform:'translate('+x+','+y+') rotate(-12)'});
      add(g,'rect',{x:-18,y:-15,width:36,height:30,rx:2,fill:'#af8e67',stroke:'#8c745b','stroke-width':2});
      add(g,'path',{d:'M0 -17 V17 M-18 -15 L0 -17 L18 -15',stroke:'#dbc19b','stroke-width':2,fill:'none'});
    }
    add(terrain,'path',{d:'M263 164 Q300 114 341 162 Q320 186 281 181Z',fill:'#72856b',opacity:.65});
    add(terrain,'path',{d:'M279 161 Q303 139 326 163',fill:'none',stroke:'#b0bba3','stroke-width':2});
    divider.append(terrain);root.append(divider);
    row(board.b.front,'b',false);if(!board.b.repairLost)row(board.b.rear,'b',true);
    return root;
  }
  globalThis.ChromeBaseArmorView=Object.freeze({render});
})();

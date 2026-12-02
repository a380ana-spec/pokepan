/*TEAMS-START*/
/* ========== team engine (pure functions; deterministic) ==========
   ctx = { ids:[uid], level:{uid:number|null}, late:{uid:true}, cfg, prevPairs:Set("a|b"), seed:string }
   cfg = { size:4, count:0, method:"level"|"random"|"level_norepeat", minStart:2,
           pins:{uid:teamId}, leaders:{teamId:uid}, avoid:[[a,b],...] } */
const TEAM_IDS="ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const TEAM_DEFAULT={size:4,count:0,method:"level",minStart:2,unanswered:"exclude",pins:{},leaders:{},avoid:[]};
function hashStr(s){let h=2166136261>>>0;for(const c of String(s)){h^=c.charCodeAt(0);h=Math.imul(h,16777619)>>>0}return h>>>0}
function teamCfg(c){return {...TEAM_DEFAULT,...(c||{}),pins:{...((c&&c.pins)||{})},leaders:{...((c&&c.leaders)||{})},avoid:((c&&c.avoid)||[]).slice()}}
function wantCount(n,onTime,cfg){
 if(!n)return 0;let k=cfg.count>0?cfg.count:Math.max(1,Math.round(n/Math.max(2,cfg.size||4)));
 k=Math.min(k,n);const ms=Math.max(1,cfg.minStart||2);
 while(k>1&&onTime<k*ms)k--;          // every team must have >= minStart people at the start time
 return k;
}
function tctx(ctx){
 const cfg=teamCfg(ctx.cfg),ids=[...new Set(ctx.ids)].sort();
 const known=ids.map(i=>ctx.level[i]).filter(v=>v!=null&&!isNaN(v)).sort((a,b)=>a-b);
 const med=known.length?known[Math.floor(known.length/2)]:2.5;
 const lv=i=>{const v=ctx.level[i];return v==null||isNaN(v)?med:v};
 const avoid=new Set();(cfg.avoid||[]).forEach(([a,b])=>{if(a&&b){avoid.add(a+"|"+b);avoid.add(b+"|"+a)}});
 const avg=ids.length?ids.reduce((s,i)=>s+lv(i),0)/ids.length:0;
 return {cfg,ids,lv,late:i=>!!(ctx.late&&ctx.late[i]),avoid,prev:ctx.prevPairs||new Set(),avg,seed:String(ctx.seed||"")};
}
const leaderOf=(t,cfg)=>cfg.leaders&&cfg.leaders[t.id];
const isFixed=(uid,t,cfg)=>!!((cfg.pins&&cfg.pins[uid])||(t&&leaderOf(t,cfg)===uid));
function teamCost(teams,X,useLevel=true){
 let c=0;
 for(const t of teams){
  const m=t.members;
  if(useLevel&&m.length){const a=m.reduce((s,i)=>s+X.lv(i),0)/m.length;c+=(a-X.avg)*(a-X.avg)*10}
  for(let i=0;i<m.length;i++)for(let j=i+1;j<m.length;j++){const k=m[i]+"|"+m[j];if(X.avoid.has(k))c+=1000;if(X.cfg.method==="level_norepeat"&&(X.prev.has(k)||X.prev.has(m[j]+"|"+m[i])))c+=3}
 }
 return c;
}
const onTimeN=(t,X)=>t.members.filter(i=>!X.late(i)).length;
const lateN=(t,X)=>t.members.filter(i=>X.late(i)).length;
function conflicts(uid,t,X){return t.members.some(m=>X.avoid.has(uid+"|"+m))}
/* ---------- full generation ---------- */
function genTeams(ctx){
 const X=tctx(ctx),cfg=X.cfg,ids=X.ids;
 const onTime=ids.filter(i=>!X.late(i)).length;
 const k=wantCount(ids.length,onTime,cfg);if(!k)return [];
 const teams=TEAM_IDS.slice(0,k).map(id=>({id,members:[]}));
 const byId=Object.fromEntries(teams.map(t=>[t.id,t]));
 const placed=new Set();
 // leaders and pins first
 teams.forEach(t=>{const L=cfg.leaders[t.id];if(L&&ids.includes(L)&&!placed.has(L)){t.members.push(L);placed.add(L)}});
 ids.forEach(i=>{const p=cfg.pins[i];if(p&&byId[p]&&!placed.has(i)){byId[p].members.push(i);placed.add(i)}});
 const rest=ids.filter(i=>!placed.has(i));
 const tie=i=>hashStr(i+"#"+X.seed);
 const order=cfg.method==="random"?rest.slice().sort((a,b)=>tie(a)-tie(b)):rest.slice().sort((a,b)=>X.lv(b)-X.lv(a)||tie(a)-tie(b));
 const sumLv=t=>t.members.reduce((s,i)=>s+X.lv(i),0);
 const place=(uid,lateFirst)=>{
  let best=null,bk=null;
  for(const t of teams){
   const key=[t.members.length,conflicts(uid,t,X)?1:0,lateFirst?lateN(t,X):0,cfg.method==="random"?0:sumLv(t),t.id.charCodeAt(0)];
   if(!bk||cmpKey(key,bk)<0){best=t;bk=key}
  }
  best.members.push(uid);
 };
 order.filter(i=>!X.late(i)).forEach(i=>place(i,false));
 order.filter(i=>X.late(i)).forEach(i=>place(i,true));
 improve(teams,X,cfg.method!=="random");
 return finalize(teams,X);
}
function cmpKey(a,b){for(let i=0;i<a.length;i++){if(a[i]<b[i])return -1;if(a[i]>b[i])return 1}return 0}
/* pairwise swap local search: keeps team sizes and late counts (swaps only same-status members) */
function improve(teams,X,useLevel){
 let cost=teamCost(teams,X,useLevel),guard=0,better=true;
 while(better&&guard++<60){better=false;
  for(let a=0;a<teams.length;a++)for(let b=a+1;b<teams.length;b++){
   const A=teams[a],B=teams[b];
   for(let i=0;i<A.members.length;i++)for(let j=0;j<B.members.length;j++){
    const x=A.members[i],y=B.members[j];
    if(isFixed(x,A,X.cfg)||isFixed(y,B,X.cfg)||X.late(x)!==X.late(y))continue;
    A.members[i]=y;B.members[j]=x;const c=teamCost(teams,X,useLevel);
    if(c<cost-1e-9){cost=c;better=true}else{A.members[i]=x;B.members[j]=y}
   }
  }
 }
}
function finalize(teams,X){
 return teams.map(t=>({id:t.id,members:t.members.slice().sort((a,b)=>X.lv(b)-X.lv(a)||(a<b?-1:1)),leader:(leaderOf(t,X.cfg)&&t.members.includes(leaderOf(t,X.cfg)))?leaderOf(t,X.cfg):null}));
}
/* ---------- incremental re-balance (minimum number of people moved) ---------- */
function rebalance(prevTeams,ctx){
 const X=tctx(ctx),cfg=X.cfg,ids=new Set(X.ids);
 if(!prevTeams||!prevTeams.length){const teams=genTeams(ctx);return {teams,moves:[],joined:teams.flatMap(t=>t.members.map(u=>({uid:u,to:t.id}))),left:[],regenerated:true}}
 const before={};prevTeams.forEach(t=>t.members.forEach(u=>before[u]=t.id));
 let teams=prevTeams.map(t=>({id:t.id,members:t.members.filter(u=>ids.has(u))}));
 const left=Object.keys(before).filter(u=>!ids.has(u)).map(u=>({uid:u,from:before[u]}));
 const pool=[];                                   // people who need a seat
 X.ids.forEach(u=>{if(!teams.some(t=>t.members.includes(u)))pool.push(u)});
 const n=X.ids.length,onTime=X.ids.filter(i=>!X.late(i)).length;
 // ---- adjust number of teams only when it is unavoidable ----
 const ms=Math.max(1,cfg.minStart||2),cap=Math.max(2,cfg.size||4)+1;
 const tooMany=()=>teams.length>1&&(onTime<teams.length*ms||(cfg.count>0&&teams.length>cfg.count)||n<teams.length*2);
 while(tooMany()){
  // dissolve the smallest team (fewest people; never the one holding a leader if avoidable)
  const cand=teams.slice().sort((a,b)=>(a.members.length-b.members.length)||((leaderOf(a,cfg)?1:0)-(leaderOf(b,cfg)?1:0))||(b.id<a.id?-1:1));
  const d=cand[0];teams=teams.filter(t=>t!==d);d.members.forEach(u=>pool.push(u));
 }
 const tooFew=()=>cfg.count>0?teams.length<cfg.count&&onTime>=(teams.length+1)*ms&&n>=(teams.length+1)*2:Math.ceil(n/teams.length)>cap&&onTime>=(teams.length+1)*ms;
 while(teams.length<TEAM_IDS.length&&tooFew()){const used=new Set(teams.map(t=>t.id));teams.push({id:TEAM_IDS.find(i=>!used.has(i)),members:[]})}
 if(!teams.length)teams=[{id:"A",members:[]}];
 const byId=()=>Object.fromEntries(teams.map(t=>[t.id,t]));
 // ---- seat pooled people (pins first) ----
 pool.sort((a,b)=>(cfg.pins[b]?1:0)-(cfg.pins[a]?1:0)||(X.late(a)?1:0)-(X.late(b)?1:0)||X.lv(b)-X.lv(a)||(a<b?-1:1));
 for(const u of pool){
  const pin=cfg.pins[u],bt=byId();
  if(pin&&bt[pin]){bt[pin].members.push(u);continue}
  let best=null,bk=null;
  for(const t of teams){const key=[t.members.length,conflicts(u,t,X)?1:0,X.late(u)?lateN(t,X):0,levelDelta(t,u,X),t.id.charCodeAt(0)];if(!bk||cmpKey(key,bk)<0){best=t;bk=key}}
  best.members.push(u);
 }
 // ---- fix violations one move at a time ----
 for(let guard=0;guard<80;guard++){
  const sizes=teams.map(t=>t.members.length),mx=Math.max(...sizes),mn=Math.min(...sizes);
  const short=teams.filter(t=>onTimeN(t,X)<ms).sort((a,b)=>onTimeN(a,X)-onTimeN(b,X)||(a.id<b.id?-1:1))[0];
  if(short){
   // bring one on-time person from the team with the most spare on-time people
   const donors=teams.filter(t=>t!==short&&onTimeN(t,X)>ms).sort((a,b)=>(onTimeN(b,X)-onTimeN(a,X))||(b.members.length-a.members.length)||(a.id<b.id?-1:1));
   const d=donors[0];if(!d)break;
   const m=pickMover(d,short,X,u=>!X.late(u));if(!m)break;
   moveTo(m,d,short);
   if(short.members.length-d.members.length>1){const back=pickMover(short,d,X,u=>X.late(u));if(back)moveTo(back,short,d)}
   continue;
  }
  if(mx-mn>1){
   const recv=teams.filter(t=>t.members.length===mn).sort((a,b)=>(a.id<b.id?-1:1))[0];
   const donors=teams.filter(t=>t.members.length===mx).sort((a,b)=>(onTimeN(b,X)-onTimeN(a,X))||(a.id<b.id?-1:1));
   let done=false;
   for(const d of donors){const m=pickMover(d,recv,X,u=>X.late(u)||onTimeN(d,X)-1>=ms);if(m){moveTo(m,d,recv);done=true;break}}
   if(!done)break;continue;
  }
  const lates=teams.map(t=>lateN(t,X)),lx=Math.max(...lates),ln=Math.min(...lates);
  if(lx-ln>1){
   const L=teams.find(t=>lateN(t,X)===lx),E=teams.find(t=>lateN(t,X)===ln);
   const a=pickMover(L,E,X,u=>X.late(u)),b=onTimeN(E,X)-1>=ms?pickMover(E,L,X,u=>!X.late(u)):null;
   if(a&&b){moveTo(a,L,E);moveTo(b,E,L);continue}
  }
  break;
 }
 const out=finalize(teams,X);
 const after={};out.forEach(t=>t.members.forEach(u=>after[u]=t.id));
 const moves=[],joined=[];
 Object.keys(after).forEach(u=>{if(!before[u])joined.push({uid:u,to:after[u]});else if(before[u]!==after[u])moves.push({uid:u,from:before[u],to:after[u]})});
 const goneTeams=prevTeams.filter(t=>!out.some(o=>o.id===t.id)).map(t=>t.id),newTeams=out.filter(t=>!prevTeams.some(p=>p.id===t.id)).map(t=>t.id);
 return {teams:out,moves,joined,left,goneTeams,newTeams};
}
function levelDelta(t,u,X){const m=t.members;if(!m.length)return 0;const a=(m.reduce((s,i)=>s+X.lv(i),0)+X.lv(u))/(m.length+1);return Math.round(Math.abs(a-X.avg)*1000)}
function moveTo(u,from,to){from.members=from.members.filter(x=>x!==u);to.members.push(u)}
function pickMover(from,to,X,ok){
 let best=null,bc=null;
 for(const u of from.members.slice().sort()){
  if(isFixed(u,from,X.cfg)||!ok(u))continue;
  const fm=from.members.filter(x=>x!==u),tm=[...to.members,u];
  const c=(conflicts(u,to,X)?1000:0)+teamCost([{members:fm},{members:tm}],X,true);
  if(bc==null||c<bc-1e-9){best=u;bc=c}
 }
 return best;
}
const teamName=id=>id+"チーム";
const pairsOf=teams=>{const s=new Set();(teams||[]).forEach(t=>{const m=t.members||[];for(let i=0;i<m.length;i++)for(let j=i+1;j<m.length;j++){s.add(m[i]+"|"+m[j]);s.add(m[j]+"|"+m[i])}});return s};
/*TEAMS-END*/

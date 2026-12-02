const fs=require("fs");const src=fs.readFileSync(__dirname+"/../src/teams.js","utf8");
const T=new Function(src+";return {genTeams,rebalance,tctx,teamCost};")();
const ids=[...Array(12)].map((_,i)=>"u"+String(i).padStart(2,"0"));
const level={};ids.forEach((u,i)=>level[u]=[1,1.5,2,2,2.5,3,3,3.5,4,4,4.5,5][i]);
const avg=t=>t.members.reduce((s,u)=>s+level[u],0)/t.members.length;
const show=ts=>ts.map(t=>`${t.id}:[${t.members.join(",")}] n=${t.members.length} avg=${avg(t).toFixed(2)}`).join("\n");
let ok=true;const check=(c,m)=>{console.log((c?"PASS ":"FAIL ")+m);if(!c)ok=false};
// 1: 12 attend, 4x3
const cfg={size:4,method:"level",minStart:2};
const t1=T.genTeams({ids,level,late:{},cfg,seed:"ev1"});
console.log(show(t1));
const sizes=t1.map(t=>t.members.length),avgs=t1.map(avg);
check(t1.length===3&&Math.max(...sizes)-Math.min(...sizes)===0,"S1 3 teams, size diff 0");
check(Math.max(...avgs)-Math.min(...avgs)<=0.2,"S1 avg level spread "+(Math.max(...avgs)-Math.min(...avgs)).toFixed(3));
const t1b=T.genTeams({ids:ids.slice().reverse(),level,late:{},cfg,seed:"ev1"});
check(JSON.stringify(t1)===JSON.stringify(t1b),"S1 deterministic (input order independent)");
// 2: two people from the same team cancel
const gone=t1[0].members.slice(0,2);
const ids2=ids.filter(u=>!gone.includes(u));
const r2=T.rebalance(t1,{ids:ids2,level,late:{},cfg,seed:"ev1"});
console.log("absent:",gone,"moves:",JSON.stringify(r2.moves));console.log(show(r2.teams));
const s2=r2.teams.map(t=>t.members.length);
check(Math.max(...s2)-Math.min(...s2)<=1,"S2 size diff <=1 "+s2);
check(r2.teams.every(t=>t.members.length>=2),"S2 every team >=2");
check(r2.moves.length===1,"S2 only 1 person moved (minimum)");
// 2b: two cancels from different teams -> 0 moves
const r2b=T.rebalance(t1,{ids:ids.filter(u=>u!==t1[0].members[0]&&u!==t1[1].members[0]),level,late:{},cfg,seed:"ev1"});
check(r2b.moves.length===0,"S2b cancels spread across teams -> 0 moves ("+r2b.moves.length+")");
// 4: 3 late people
const late={};[ids[11],ids[10],ids[9]].forEach(u=>late[u]=true);
const t4=T.genTeams({ids,level,late,cfg,seed:"ev4"});console.log(show(t4));
const lc=t4.map(t=>t.members.filter(u=>late[u]).length);
check(Math.max(...lc)-Math.min(...lc)<=1,"S4 late spread "+lc);
check(t4.every(t=>t.members.filter(u=>!late[u]).length>=2),"S4 >=2 on time per team");
// 4b: late appear after generation, all in one team
const L2={};t1[0].members.slice(0,3).forEach(u=>L2[u]=true);
const r4=T.rebalance(t1,{ids,level,late:L2,cfg,seed:"ev1"});console.log("late in A ->",JSON.stringify(r4.moves));console.log(show(r4.teams));
const lc2=r4.teams.map(t=>t.members.filter(u=>L2[u]).length),ot=r4.teams.map(t=>t.members.filter(u=>!L2[u]).length);
check(Math.max(...lc2)-Math.min(...lc2)<=1&&Math.min(...ot)>=2,"S4b late rebalanced "+lc2+" ontime "+ot);
// pins & leaders are never moved
const cfgP={...cfg,pins:{[t1[0].members[2]]:"A"},leaders:{A:t1[0].members[3]}};
const r5=T.rebalance(t1,{ids:ids2,level,late:{},cfg:cfgP,seed:"ev1"});
check(!r5.moves.some(m=>m.uid===t1[0].members[2]||m.uid===t1[0].members[3]),"pinned/leader not moved");
// avoid pair
const av=[[ids[0],ids[11]]];
const t6=T.genTeams({ids,level,late:{},cfg:{...cfg,avoid:av},seed:"x"});
check(!t6.some(t=>t.members.includes(ids[0])&&t.members.includes(ids[11])),"avoid pair separated");
// shrink: 5 people left -> teams reduce to keep >=2
const r7=T.rebalance(t1,{ids:ids.slice(0,5),level,late:{},cfg,seed:"ev1"});console.log(show(r7.teams));
check(r7.teams.every(t=>t.members.length>=2),"S7 shrink keeps >=2 per team");
// random deterministic
const a=T.genTeams({ids,level,late:{},cfg:{...cfg,method:"random"},seed:"s"}),b=T.genTeams({ids,level,late:{},cfg:{...cfg,method:"random"},seed:"s"});
check(JSON.stringify(a)===JSON.stringify(b),"random method reproducible with same seed");
// growth: 20 people with 3 teams -> adds team
const ids20=[...ids,...[...Array(8)].map((_,i)=>"n"+i)];const r8=T.rebalance(t1,{ids:ids20,level,late:{},cfg,seed:"ev1"});
check(r8.teams.length>=4&&r8.moves.length<=4,"S8 grow 12->20 teams="+r8.teams.length+" moves="+r8.moves.length);
process.exit(ok?0:1);

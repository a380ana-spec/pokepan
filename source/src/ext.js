/* ========== events: RSVP & teams data (one source of truth = Firestore listeners) ========== */
const RSVP_L={going:"出席",late:"遅刻",absent:"欠席",none:"未回答"};
const CHECK_SVG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const EVX={pendingRsvp:{},rsvp:{},teams:{},rsvpReady:{},teamsReady:{},subs:{},want:new Set(),pin:new Set(),autoTried:{},seenHist:{},seenLate:{}};
const evStart=e=>jstMs(e.date,e.start||"00:00");
const evEnd=e=>{if(!e.end)return evStart(e)+2*36e5;let t=jstMs(e.date,e.end);if(e.overnight||t<=evStart(e))t+=864e5;return t};
const evDeadline=e=>evStart(e)-(e.deadlineH==null?3:+e.deadlineH)*36e5;
const evSort=(a,b)=>evStart(a)-evStart(b);
const upcomingEvents=()=>S.events.filter(e=>evEnd(e)>Date.now()).sort(evSort);
// finished activities shown in the lists: the latest two only (older ones are still in the calendar; nothing is deleted)
const PAST_SHOW=2;
const pastEvents=()=>S.events.filter(e=>evEnd(e)<=Date.now()).sort(evSort).reverse().slice(0,PAST_SHOW);
const nextEvent=()=>upcomingEvents()[0]||null;
const activeIds=()=>Object.keys(S.profiles).filter(id=>!S.disabled[id]);
function myRsvp(eid){const r=EVX.rsvp[eid];return r&&r[S.me]||null}
function rsvpOf(eid,uid){const r=EVX.rsvp[eid];return r&&r[uid]||null}
function rsvpCounts(eid){const c={going:0,late:0,absent:0,none:0};activeIds().forEach(u=>{const r=rsvpOf(eid,u);c[r?r.status:"none"]++});return c}
/* events I still have to answer (after the deadline an unanswered person simply counts as absent) */
function unansweredEvents(){const now=Date.now();return upcomingEvents().filter(e=>EVX.rsvpReady[e.id]&&!myRsvp(e.id)&&evDeadline(e)>now)}
const absentByDefault=e=>!myRsvp(e.id)&&Date.now()>=evDeadline(e)&&evEnd(e)>Date.now();
function teamsOf(eid){const t=EVX.teams[eid];return t&&t.generated&&Array.isArray(t.teams)?t.teams:[]}
function myTeam(eid){return teamsOf(eid).find(t=>(t.members||[]).includes(S.me))||null}
function syncEventSubs(){
 if(!S.db||!S.me)return;
 const from=addDays(today(),-2);
 const want=new Set(S.events.filter(e=>e.date>=from).sort(evSort).slice(0,24).map(e=>e.id));EVX.pin.forEach(id=>want.add(id));
 Object.keys(EVX.subs).forEach(id=>{if(!want.has(id)){EVX.subs[id].forEach(f=>{try{f()}catch(e){}});delete EVX.subs[id]}});
 want.forEach(id=>{if(EVX.subs[id])return;
  const u1=S.db.collection(`events/${id}/rsvp`).onSnapshot(s=>{const o={};s.docs.forEach(d=>o[d.id]=dataOf(d));
   // my answer that is still being saved: keep showing it (a snapshot from before the save must not flip it back)
   const pend=EVX.pendingRsvp[id];if(pend){if(o[S.me]&&(o[S.me].at||0)>=pend.at)delete EVX.pendingRsvp[id];else o[S.me]=pend}const first=!EVX.rsvpReady[id];EVX.rsvp[id]=o;EVX.rsvpReady[id]=true;if(!first)lateWatch(id,o);else lateWatch(id,o,true);changed();maybeAutoGen(id)},e=>{dbErr(e);EVX.rsvpReady[id]=true;changed()});
  const u2=S.db.doc(`events/${id}/meta/teams`).onSnapshot(s=>{const d=s.exists?dataOf(s):null;const first=!EVX.teamsReady[id];EVX.teams[id]=d;EVX.teamsReady[id]=true;histWatch(id,d,first);changed();maybeAutoGen(id)},e=>{dbErr(e);EVX.teamsReady[id]=true;changed()});
  EVX.subs[id]=[u1,u2];
 });
}
subs.push(()=>{Object.values(EVX.subs).forEach(a=>a.forEach(f=>{try{f()}catch(e){}}));EVX.subs={}});
/* admins: someone changed their answer after the deadline */
function lateWatch(eid,o,first){
 const k="pp-late:"+eid,seen=+(lsGet(k)||0);let mx=seen;
 Object.entries(o).forEach(([u,r])=>{if(!r||!r.changedLate||u===S.me)return;if((r.at||0)>mx)mx=r.at;
  if(!first&&S.isAdmin&&(r.at||0)>seen&&Date.now()-(r.at||0)<6*36e5){const e=S.events.find(x=>x.id===eid);relayLateChange(eid,u,r).catch(()=>{});appNotify("staff",{icon:"⚠️",bg:"var(--late-t)",title:`直前の変更：${nameOf(u)}さんが「${RSVP_L[r.status]}」`,body:e?`${e.title}（${fmtMD(e.date)}）${r.eta?` ・ ${r.eta}到着予定`:""}`:"",onTap:()=>openEvent(eid)})}});
 if(mx>seen)lsSet(k,String(mx));
}
/* everyone: tell me when my team changed */
function histWatch(eid,d,first){
 if(!d)return;const h=d.history||[];const k="pp-hist:"+eid,seen=+(lsGet(k)||0);
 if(first&&!seen){lsSet(k,String(h.length?h[h.length-1].at:Date.now()));return}
 const fresh=h.filter(x=>x.at>seen);if(!fresh.length)return;
 lsSet(k,String(fresh[fresh.length-1].at));
 const e=S.events.find(x=>x.id===eid);
 fresh.forEach(x=>{
  if(x.by===S.me)return;
  const mine=(x.moves||[]).find(m=>m.uid===S.me);const my=myTeam(eid);
  const touched=!mine&&my&&(x.moves||[]).some(m=>m.from===my.id||m.to===my.id);
  if(x.type==="gen"||x.type==="auto"){if(my)appNotify("team",{icon:"👥",bg:"var(--g-t)",title:`チームが決まりました：${teamName(my.id)}`,body:e?`${e.title}（${fmtMD(e.date)}）`:"",onTap:()=>openEvent(eid)},"#ev="+eid);return}
  if(mine)appNotify("team",{icon:"🔀",bg:"var(--late-t)",title:`チームが変わりました：${teamName(mine.from)} → ${teamName(mine.to)}`,body:e?`${e.title}（${fmtMD(e.date)}）・ 出欠の変更による自動調整`:"",onTap:()=>openEvent(eid)},"#ev="+eid);
  else if(touched){const ins=(x.moves||[]).filter(m=>m.to===my.id).map(m=>nameOf(m.uid)),outs=(x.moves||[]).filter(m=>m.from===my.id).map(m=>nameOf(m.uid));
   appNotify("team",{icon:"🔀",bg:"var(--g-t)",title:`${teamName(my.id)}のメンバーが変わりました`,body:[ins.length?`${ins.join("、")}さんが加入`:"",outs.length?`${outs.join("、")}さんが移動`:""].filter(Boolean).join(" ・ "),onTap:()=>openEvent(eid)},"#ev="+eid)}
 });
 relayTeamPush(eid,d);
}
/* an admin device with the push key relays team-change pushes for changes made from members' phones */
async function relayTeamPush(eid,d){
 if(!S.isAdmin||!pushCanSend())return;
 const want=x=>!x.pushed&&((x.moves||[]).length||x.type==="gen"||x.type==="auto")&&Date.now()-x.at<3*36e5;
 const pend=(d.history||[]).filter(want);if(!pend.length)return;
 const ref=S.db.doc(`events/${eid}/meta/teams`);let todo=[];
 try{await txRun(async tx=>{const sn=await tx.get(ref);if(!sn.exists)return;const t=dataOf(sn);todo=[];const hist=(t.history||[]).map(x=>{if(want(x)){todo.push(x);return {...x,pushed:true}}return x});if(!todo.length)return;tx.update(ref,{history:hist,version:(t.version||0)+1,updatedBy:S.me,updatedAt:Date.now()})})}catch(e){return}
 const e=S.events.find(x=>x.id===eid);
 const ts=teamsOf(eid);
 for(const x of todo){
  if(x.type==="gen"||x.type==="auto"){ts.forEach(t=>broadcastPush("team",`チームが決まりました：${teamName(t.id)}`,e?`${e.title}（${fmtMD(e.date)} ${e.start||""}）${t.leader?` ・ リーダー：${nameOf(t.leader)}`:""}`:"",t.members,"./#ev="+eid,true));continue}
  for(const m of x.moves){broadcastPush("team",`チームが変わりました：${teamName(m.from)} → ${teamName(m.to)}`,e?`${e.title}（${fmtMD(e.date)}）`:"",[m.uid],"./#ev="+eid,true)}
  const touched=new Set();(x.moves||[]).forEach(m=>[m.from,m.to].forEach(id=>touched.add(id)));
  ts.filter(t=>touched.has(t.id)).forEach(t=>{const others=t.members.filter(u=>!(x.moves||[]).some(m=>m.uid===u));if(others.length)broadcastPush("team",`${teamName(t.id)}のメンバーが変わりました`,e?`${e.title}（${fmtMD(e.date)}）`:"",others,"./#ev="+eid,true)});
 }
}
/* ---- transactions (Firestore) with a fallback for the local demo / preview database ---- */
async function txRun(fn){
 if(S.db&&typeof S.db.runTransaction==="function")return S.db.runTransaction(fn);
 // claude.ai db: no transactions -> take a short lease (acquire) on each existing document we read, then read-modify-write
 const holder=(S.me||"x")+":"+rid(),held=new Set();
 const lock=async r=>{if(typeof r.acquire!=="function"||held.has(r.path))return;for(let i=0;i<25;i++){const a=await r.acquire({holder,ttlMs:2500});if(a&&a.acquired){held.add(r.path);return}await sleep(120+Math.random()*380)}throw {code:"resource_exhausted",message:"busy"}};
 const w=[];const tx={get:async r=>{const s0=await r.get();if(!s0.exists||typeof r.acquire!=="function")return s0;await lock(r);return r.get()},set:(r,d)=>{w.push(()=>r.set(d));return tx},update:(r,d)=>{w.push(()=>r.update(d));return tx}};
 const res=await fn(tx);for(const f of w)await f();return res;
}
/* when many people answer at the same moment a transaction can give up (contention, slow network):
   try again a couple of times after a short random wait instead of telling the person it failed */
const TX_RETRY=new Set(["aborted","unavailable","deadline-exceeded","failed-precondition","resource-exhausted","resource_exhausted","internal","unknown"]);
async function txRetry(run,{tries=10,conflict=null}={}){
 for(let i=1;;i++){
  try{return await run()}
  catch(err){const code=err&&err.code;
   // the database rules check "version goes up by exactly 1": a write computed from a version someone else
   // has just replaced is refused as permission-denied. That is a conflict, not a real refusal -> recompute.
   const retry=TX_RETRY.has(code)||(code==="permission-denied"&&conflict&&await conflict().catch(()=>false));
   if(i>=tries||!retry)throw err;console.warn("tx retry",code);
   // when several people answer at the same moment only one write wins each round: wait a random, growing time so the others spread out
   await sleep(Math.min(2500,120*2**(i-1))*(0.5+Math.random()))}
 }
}
function levelMap(ids){const o={};ids.forEach(u=>{const p=S.profiles[u];o[u]=p?levelOf(p.current):null});return o}
function ctxFor(eid,t,att){
 const cfg=teamCfg(t&&t.cfg);
 const ids=activeIds().filter(u=>{const s=att[u];return s==="going"||s==="late"||(!s&&cfg.unanswered==="going")});
 const late={};ids.forEach(u=>{if(att[u]==="late")late[u]=true});
 return {ids,level:levelMap(ids),late,cfg,seed:eid+":"+(cfg.seed||0),prevPairs:t&&t.prevPairs?new Set(t.prevPairs):new Set()};
}
function histEntry(type,cause,r){return {at:Date.now(),by:S.me,type,cause:cause||null,moves:(r&&r.moves)||[],joined:((r&&r.joined)||[]).slice(0,30),left:((r&&r.left)||[]).slice(0,30)}}
async function setRsvp(eid,status,{eta=null,reason=""}={}){
 const e=S.events.find(x=>x.id===eid);if(!e)return;
 const lateChange=Date.now()>evDeadline(e);
 const data={status,eta:status==="late"?(eta||null):null,reason:String(reason||"").slice(0,80),at:Date.now(),changedLate:lateChange};
 const prev=myRsvp(eid);
 EVX.pendingRsvp[eid]=data;EVX.rsvp[eid]={...(EVX.rsvp[eid]||{}),[S.me]:data};changed();   // optimistic
 const rref=S.db.doc(`events/${eid}/rsvp/${S.me}`),tref=S.db.doc(`events/${eid}/meta/teams`);
 try{
  let readV=null;
  const changedSince=async()=>{if(readV==null)return false;const sn=await tref.get(S.mode==="firebase"?{source:"server"}:undefined);return sn.exists&&(dataOf(sn).version||0)!==readV};
  const res=await txRetry(()=>txRun(async tx=>{
   const ts=await tx.get(tref);readV=ts.exists?(dataOf(ts).version||0):null;tx.set(rref,data);
   if(!ts.exists)return null;const t=dataOf(ts);if(!t.generated)return null;
   const att={...(t.att||{}),[S.me]:status};
   const upd={att,version:(t.version||0)+1,updatedBy:S.me,updatedAt:Date.now()};
   let r=null;
   if(!t.locked){r=rebalance(t.teams||[],ctxFor(eid,t,att));upd.teams=r.teams;
    if(r.moves.length||r.joined.length||r.left.length)upd.history=[...(t.history||[]),histEntry("auto-adjust",{uid:S.me,status},r)].slice(-40)}
   tx.update(tref,upd);return r;
  }),{conflict:changedSince});
  setTimeout(()=>{if(EVX.pendingRsvp[eid]===data)delete EVX.pendingRsvp[eid]},15000);   // saved: the listener takes over
  SND.ok();vib([20,40,20]);
  toast(`「${RSVP_L[status]}」で回答しました${lateChange?"（締め切り後の変更として運営に通知されます）":""}`);
  if(res&&res.moves&&res.moves.length)setTimeout(()=>toast(`チームを自動で再調整しました（${res.moves.length}人が移動）`),2500);
  planSoon();
 }catch(err){
  dbErr(err);if(EVX.pendingRsvp[eid]===data)delete EVX.pendingRsvp[eid];const o={...(EVX.rsvp[eid]||{})};if(prev)o[S.me]=prev;else delete o[S.me];EVX.rsvp[eid]=o;changed();
  SND.bad();toast("回答を保存できませんでした。通信状況を確認してもう一度お試しください");
 }
}
async function ensureTeamsDoc(e){
 const ref=S.db.doc(`events/${e.id}/meta/teams`);const sn=await ref.get();
 if(!sn.exists)await ref.set({version:0,generated:false,locked:false,cfg:{...TEAM_DEFAULT},teams:[],att:{},history:[],deadlineAt:evDeadline(e),createdAt:Date.now(),updatedBy:S.me,updatedAt:Date.now()});
 return ref;
}
async function prevPairsFor(e){
 const past=S.events.filter(x=>x.id!==e.id&&evStart(x)<evStart(e)).sort(evSort).reverse().slice(0,1);
 for(const p of past){try{const sn=await S.db.doc(`events/${p.id}/meta/teams`).get();if(sn.exists){const d=dataOf(sn);if(d.generated)return [...pairsOf(d.teams)]}}catch(x){}}
 return [];
}
async function generateTeams(eid,{auto=false,reshuffle=false}={}){
 const e=S.events.find(x=>x.id===eid);if(!e)return;
 const rs=await S.db.collection(`events/${eid}/rsvp`).get();const att={};rs.docs.forEach(d=>{const v=dataOf(d);if(v&&v.status)att[d.id]=v.status});
 const tref=S.db.doc(`events/${eid}/meta/teams`);
 const pp=S.isAdmin?await prevPairsFor(e):[];
 return txRun(async tx=>{
  const ts=await tx.get(tref);if(!ts.exists)throw new Error("no-teams-doc");const t=dataOf(ts);
  if(auto&&(t.generated||t.locked))return null;
  const cfg=teamCfg(t.cfg);if(reshuffle)cfg.seed=(cfg.seed||0)+1;
  const base={...t,cfg,prevPairs:cfg.method==="level_norepeat"?(pp.length?pp:t.prevPairs||[]):[]};
  const teams=genTeams(ctxFor(eid,base,att));
  const upd={teams,att,generated:true,genAt:Date.now(),version:(t.version||0)+1,updatedBy:S.me,updatedAt:Date.now(),history:[...(t.history||[]),histEntry(auto?"auto":"gen",null,null)].slice(-40)};
  if(S.isAdmin){upd.cfg=cfg;upd.prevPairs=base.prevPairs}
  tx.update(tref,upd);return teams;
 });
}
/* first device that sees the RSVP deadline pass creates the teams (no server needed) */
function maybeAutoGen(eid){
 const t=EVX.teams[eid],e=S.events.find(x=>x.id===eid);
 if(!t||!e||t.generated||t.locked||t.cfg&&t.cfg.auto===false||EVX.autoTried[eid]||!EVX.rsvpReady[eid])return;
 if(Date.now()<evDeadline(e)||Date.now()>evEnd(e))return;
 EVX.autoTried[eid]=true;setTimeout(()=>generateTeams(eid,{auto:true}).catch(err=>console.warn("autogen",err)),400+Math.random()*1200);
}
setInterval(()=>{Object.keys(EVX.teams).forEach(maybeAutoGen)},60e3);
async function adminTeamsWrite(eid,fn){
 if(!S.isAdmin){toast("運営のみ操作できます");return}
 const tref=S.db.doc(`events/${eid}/meta/teams`);
 try{const r=await txRun(async tx=>{const ts=await tx.get(tref);if(!ts.exists)throw new Error("no doc");const t=dataOf(ts);const u=fn(t);if(!u)return null;tx.update(tref,{...u,version:(t.version||0)+1,updatedBy:S.me,updatedAt:Date.now()});return u});SND.ok();return r}
 catch(err){dbErr(err);toast("保存できませんでした");return null}
}
/* ========== UI pieces for events ========== */
function rsvpButtons(eid,{compact=false}={}){
 const r=myRsvp(eid),s=r&&r.status;
 return `<div class="rsvp" data-rsvp="${eid}">${["going","late","absent"].map(k=>`<button type="button" class="${k} ${s===k?"on":""}" data-st="${k}" aria-pressed="${s===k}">${s===k?CHECK_SVG:""}${RSVP_L[k]}</button>`).join("")}</div>`;
}
function rsvpLine(e){
 const r=myRsvp(e.id),dl=evDeadline(e),now=Date.now();
 const dlTxt=now<dl?`締め切り ${fmtMD(ymd(jd(dl))).replace(/（.）/,"")} ${fmtHM(dl)}`:"締め切りを過ぎています（変更すると運営に通知されます）";
 if(!r)return now<dl?`<p class="small" style="margin:10px 2px 0;color:var(--late-d);font-weight:800">未回答 ・ ${dlTxt}<br>締め切りまでに回答がないと<u>欠席扱い</u>になります</p>`
  :`<p class="small" style="margin:10px 2px 0;color:var(--ng-d);font-weight:800"><span class="st-chip st-absent">欠席扱い</span> 回答がなかったため欠席扱いです。参加できる場合は「出席」か「遅刻」を押してください</p>`;
 return `<p class="small muted" style="margin:10px 2px 0"><span class="st-chip st-${r.status}">${RSVP_L[r.status]}</span>${r.status==="late"&&r.eta?` <b class="num">${esc(r.eta)}</b> 到着予定`:""}${r.reason?` ・ ${esc(r.reason)}`:""} ・ ${dlTxt}</p>`;
}
function bindRsvp(root){
 $$("[data-rsvp]",root).forEach(w=>{const eid=w.dataset.rsvp;$$("button",w).forEach(b=>b.onclick=async()=>{
  const st=b.dataset.st;if(st==="late"){lateSheet(eid);return}
  const r=myRsvp(eid);if(r&&r.status===st&&!r.changedLate){toast(`すでに「${RSVP_L[st]}」で回答済みです`);return}
  w.classList.add("busy");await setRsvp(eid,st);w.classList.remove("busy")})});
}
function lateSheet(eid){
 const e=S.events.find(x=>x.id===eid);if(!e)return;const r=myRsvp(eid);
 const base=e.start||"19:00";const[h,m]=base.split(":").map(Number);const opts=[15,30,45,60,90].map(d=>{const t=h*60+m+d;return `${pad2(Math.floor(t/60)%24)}:${pad2(t%60)}`});
 let eta=r&&r.status==="late"&&r.eta?r.eta:opts[1];
 openSheet(`<h3>遅刻で回答</h3><p class="small muted" style="margin:0">到着予定の時刻を選んでください（開始 ${esc(base)}）</p>
  <div class="etas" style="margin-top:12px">${opts.map((o,i)=>`<button type="button" class="ck ${o===eta?"on":""}" data-eta="${o}"><span class="num">${o}</span>&nbsp;<small class="muted">+${[15,30,45,60,90][i]}分</small></button>`).join("")}</div>
  <label class="field"><span>時刻を入力</span><input class="in-t" type="time" id="etat" step="300" value="${esc(eta)}"></label>
  <label class="field"><span>理由（任意）</span><input class="in-t" id="etar" maxlength="80" placeholder="例：授業が長引くため" value="${esc(r&&r.reason||"")}"></label>
  <button class="btn block big" id="etago" style="margin-top:16px;background:var(--late)">遅刻で回答する</button>`,(sh,close)=>{
  $$("[data-eta]",sh).forEach(b=>b.onclick=()=>{eta=b.dataset.eta;$("#etat",sh).value=eta;$$("[data-eta]",sh).forEach(x=>x.classList.toggle("on",x===b))});
  $("#etat",sh).oninput=ev=>{eta=ev.target.value;$$("[data-eta]",sh).forEach(x=>x.classList.toggle("on",x.dataset.eta===eta))};
  $("#etago",sh).onclick=async()=>{if(!eta){toast("到着予定の時刻を選んでください");return}close();await setRsvp(eid,"late",{eta,reason:$("#etar",sh).value.trim()})};
 });
}
function evDateBox(e){const d=parseYmd(e.date);return `<div class="evd"><small>${d.getUTCMonth()+1}月</small><b>${d.getUTCDate()}</b><small>${WD[d.getUTCDay()]}曜</small></div>`}
function evCard(e,{rsvp=true,tap=true}={}){
 const c=rsvpCounts(e.id),mt=myTeam(e.id);
 return `<div class="evc" ${tap?`data-ev="${e.id}" role="button" tabindex="0" style="cursor:pointer"`:""}>${evDateBox(e)}<div class="grow"><div class="row" style="gap:6px;flex-wrap:wrap"><span class="evt">${esc(e.title)}</span><span class="chip ${e.status==="confirmed"?"b":"o"}">${e.status==="confirmed"?"確定":"仮予定"}</span></div>
  <div class="muted" style="font-size:15px"><b class="num" style="color:var(--ink)">${esc(e.start||"")}${e.end?"–"+esc(e.end):""}</b>${e.overnight?"（翌日）":""}${e.place?` ・ ${esc(e.place)}`:""}</div>
  <div class="small muted">出席 ${c.going} ・ 遅刻 ${c.late} ・ 欠席 ${c.absent}${c.none?` ・ 未回答 ${c.none}`:""}${mt?` ・ <b style="color:var(--g-d)">あなたは${teamName(mt.id)}</b>`:""}</div></div></div>
  ${rsvp&&evEnd(e)>Date.now()?`<div style="margin-top:14px">${rsvpButtons(e.id)}</div>${rsvpLine(e)}`:""}`;
}
function bindEvCards(root){$$("[data-ev]",root).forEach(x=>{x.onclick=ev=>{if(ev.target.closest("[data-rsvp]"))return;openEvent(x.dataset.ev)};x.onkeydown=ev=>{if(ev.key==="Enter")openEvent(x.dataset.ev)}});bindRsvp(root)}
function teamGrid(eid,{admin=false}={}){
 const ts=teamsOf(eid),mt=myTeam(eid),cfg=teamCfg(EVX.teams[eid]&&EVX.teams[eid].cfg);
 return `<div class="tmg">${ts.map(t=>`<div class="tm ${mt&&mt.id===t.id?"mine":""}"><h4>${teamName(t.id)}<span class="small muted num" style="font-weight:700">${t.members.length}人</span></h4>${t.members.map(u=>{const r=rsvpOf(eid,u);const L=t.leader===u,P=cfg.pins[u];
   return `<${admin?`button type="button" data-mv="${u}"`:"div"} class="mem">${avatar(u,"sm")}<span class="grow" style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(nameOf(u))}${u===S.me?"（あなた）":""}<br><small>${L?"👑リーダー ":""}${P?"📌固定 ":""}${r&&r.status==="late"?`遅刻${r.eta?" "+esc(r.eta):""}`:!r?"未回答":""}</small></span></${admin?"button":"div"}>`}).join("")}</div>`).join("")}</div>`;
}
function myTeamCard(eid,{big=false}={}){
 const t=myTeam(eid),e=S.events.find(x=>x.id===eid);if(!t||!e)return "";
 return `<div class="tmbig"><div class="small" style="font-weight:800;color:var(--g-d)">${fmtMD(e.date)} ${esc(e.title)}</div><div class="tn">${teamName(t.id)}</div>
  ${t.leader?`<div class="small" style="margin-top:2px">👑 リーダー：<b>${esc(nameOf(t.leader))}</b></div>`:""}
  <div class="row" style="flex-wrap:wrap;gap:10px;margin-top:10px">${t.members.map(u=>`<span class="row" style="gap:6px">${avatar(u,"sm")}<span style="font-size:15px;font-weight:700">${esc(nameOf(u))}</span></span>`).join("")}</div></div>`;
}
function histHtml(eid){
 const h=((EVX.teams[eid]||{}).history||[]).slice().reverse().slice(0,12);
 if(!h.length)return `<p class="small muted" style="margin:0">まだ変更はありません</p>`;
 const T={gen:"運営がチームを作成",auto:"締め切り後に自動でチームを作成","auto-adjust":"出欠の変更で自動調整",manual:"運営が手動で変更",apply:"運営が再調整の提案を適用",lock:"運営がチームを確定（ロック）",unlock:"運営がロックを解除"};
 return `<div class="hist">${h.map(x=>`<div><b>${agoTxt(x.at)}</b> ・ ${T[x.type]||"変更"}${x.cause?`（${esc(nameOf(x.cause.uid))}さんが「${RSVP_L[x.cause.status]||""}」）`:""}${(x.moves||[]).map(m=>`<br>🔀 ${esc(nameOf(m.uid))}：${teamName(m.from)} → ${teamName(m.to)}`).join("")}${(x.joined||[]).length&&x.type!=="gen"?`<br>➕ ${x.joined.map(j=>`${esc(nameOf(j.uid))}→${j.to}`).join("、")}`:""}${(x.left||[]).length?`<br>➖ ${x.left.map(j=>esc(nameOf(j.uid))).join("、")}`:""}</div>`).join("")}</div>`;
}
function suggestion(eid){
 const t=EVX.teams[eid];if(!t||!t.generated||!t.locked)return null;
 const att={};activeIds().forEach(u=>{const r=rsvpOf(eid,u);if(r)att[u]=r.status});
 const r=rebalance(t.teams||[],ctxFor(eid,t,att));
 return r.moves.length||r.joined.length||r.left.length?r:null;
}

/* ========== event detail (2nd level) ========== */
function openEvent(eid){
 const e0=S.events.find(x=>x.id===eid);if(!e0){toast("この活動は見つかりませんでした");return}
 EVX.pin.add(eid);syncEventSubs();
 const ov=openOverlay(e0.title,`<div id="evb"></div>`);ov.ev=eid;const box=$("#evb",ov.el);let showHist=false,showRoster=false;
 const draw=()=>{
  const e=S.events.find(x=>x.id===eid);if(!e){setH(box,`<div class="empty" style="margin-top:40px">この活動は削除されました</div>`);return}
  const t=EVX.teams[eid],c=rsvpCounts(eid),ready=EVX.rsvpReady[eid]&&EVX.teamsReady[eid],ended=evEnd(e)<Date.now(),sg=S.isAdmin?suggestion(eid):null;
  const roster=k=>activeIds().filter(u=>{const r=rsvpOf(eid,u);return k==="none"?!r:r&&r.status===k}).sort((a,b)=>nameOf(a).localeCompare(nameOf(b),"ja"));
  setH(box,`<div class="card">${evCard(e,{rsvp:false,tap:false})}${e.note?`<p style="margin:12px 0 0;white-space:pre-wrap">${esc(e.note)}</p>`:""}</div>
   ${ended?`<div class="card"><p class="muted" style="margin:0">この活動は終了しました。</p></div>`:`<div class="card"><h2>あなたの出欠</h2>${ready?rsvpButtons(eid)+rsvpLine(e):`<div class="sk" style="height:60px"></div>`}</div>`}
   <div class="card"><h2>みんなの出欠<span class="sp"></span><button class="btn sm ghost" id="rost">${showRoster?"閉じる":"名簿を見る"}</button></h2>
    <div class="kv" style="margin-top:0"><div><b style="color:var(--ok-d)">${c.going}</b><span>出席</span></div><div><b style="color:var(--late-d)">${c.late}</b><span>遅刻</span></div><div><b style="color:var(--ng-d)">${c.absent}</b><span>欠席</span></div><div><b>${c.none}</b><span>未回答<br>欠席扱い</span></div></div>
    ${showRoster?["going","late","absent","none"].map(k=>{const l=roster(k);return l.length?`<div style="margin-top:12px"><span class="st-chip st-${k}">${k==="none"?"未回答（欠席扱い）":RSVP_L[k]} ${l.length}</span><div class="row" style="flex-wrap:wrap;gap:6px 12px;margin-top:8px">${l.map(u=>{const r=rsvpOf(eid,u);return `<span class="small"><b>${esc(nameOf(u))}</b>${r&&r.eta?` <span class="num">${esc(r.eta)}</span>`:""}${r&&r.changedLate?" ⚠️":""}${S.isAdmin&&r&&r.reason?`<span class="muted">（${esc(r.reason)}）</span>`:""}</span>`}).join("")}</div></div>`:""}).join(""):""}
    ${S.isAdmin&&!ended&&c.none?`<button class="btn block ghost" id="remind" style="margin-top:14px">🔔 未回答の${c.none}人にリマインドを送る</button>`:""}</div>
   ${t&&t.generated?`${myTeam(eid)?`<div style="margin-top:14px">${myTeamCard(eid)}</div>`:""}
    <div class="card"><h2>チーム表${t.locked?'<span class="chip b">確定（ロック中）</span>':""}<span class="sp"></span><span class="small muted">${teamsOf(eid).length}チーム</span></h2>${teamGrid(eid,{admin:S.isAdmin&&!ended})}
     ${S.isAdmin&&!ended?`<p class="small muted" style="margin:10px 2px 0">メンバーをタップすると、チームの移動・リーダー・固定を設定できます。</p>`:""}
     ${sg?`<div class="notice-bar" style="margin-top:14px;display:block">ロック中のため自動では変更していません。再調整の提案：<div class="small" style="margin-top:6px;color:var(--ink)">${sg.moves.map(m=>`🔀 ${esc(nameOf(m.uid))}：${teamName(m.from)} → ${teamName(m.to)}`).join("<br>")}${sg.joined.length?`<br>➕ ${sg.joined.map(j=>`${esc(nameOf(j.uid))} → ${teamName(j.to)}`).join("、")}`:""}${sg.left.length?`<br>➖ 欠席：${sg.left.map(j=>esc(nameOf(j.uid))).join("、")}`:""}</div><button class="btn block" id="apply" style="margin-top:10px">この提案を適用する</button></div>`:""}
     <button class="btn sm ghost" id="hist" style="margin-top:14px">${showHist?"変更履歴を閉じる":"変更履歴を見る"}</button>${showHist?`<div style="margin-top:12px">${histHtml(eid)}</div>`:""}</div>`
   :t?`<div class="card"><h2>チーム分け</h2><p class="muted" style="margin:0">回答の締め切り（${fmtHM(evDeadline(e))}）を過ぎると、出席・遅刻の人で自動的にチームが作られます。${teamCfg(t.cfg).unanswered==="going"?"未回答の人も出席予定として含めます。":"未回答の人は欠席扱いで、チームに入りません。"}</p></div>`:""}
   ${S.isAdmin?`<h3 class="sec-t">運営メニュー</h3><div class="card"><div class="mtiles" style="margin-top:0">
    <button class="mtile" id="aedit"><span class="mi">✏️</span><div><b>活動を編集</b><small>日時・場所・締め切り</small></div></button>
    <button class="mtile" id="acfg"><span class="mi">⚙️</span><div><b>チーム設定</b><small>${t?`${teamCfg(t.cfg).count?teamCfg(t.cfg).count+"チーム":"1チーム"+teamCfg(t.cfg).size+"人"}`:"未設定"}</small></div></button>
    ${t?`<button class="mtile" id="agen"><span class="mi">🎲</span><div><b>${t.generated?"作り直す":"今すぐ作る"}</b><small>${t.generated?"全員を組み直します":"締め切り前でも作成"}</small></div></button>
    <button class="mtile" id="alock"><span class="mi">${t.locked?"🔓":"🔒"}</span><div><b>${t.locked?"ロック解除":"チームを確定"}</b><small>${t.locked?"自動再調整を再開":"自動再調整を止める"}</small></div></button>`:""}
   </div></div>`:""}`);
  bindRsvp(box);
  $("#rost",box).onclick=()=>{showRoster=!showRoster;draw()};
  const hb=$("#hist",box);if(hb)hb.onclick=()=>{showHist=!showHist;draw()};
  const rm=$("#remind",box);if(rm)rm.onclick=()=>remindUnanswered(eid);
  const ap=$("#apply",box);if(ap)ap.onclick=()=>applySuggestion(eid);
  const ed=$("#aedit",box);if(ed)ed.onclick=()=>eventForm(S.events.find(x=>x.id===eid));
  const cf=$("#acfg",box);if(cf)cf.onclick=()=>teamCfgSheet(eid);
  const ag=$("#agen",box);if(ag)ag.onclick=()=>{const t2=EVX.teams[eid];confirmDel(t2&&t2.generated?"チームを全員組み直しますか？固定・リーダーは保たれます":"今の回答でチームを作りますか？",async()=>{await generateTeams(eid,{reshuffle:!!(t2&&t2.generated)});toast("チームを作成しました");SND.success()},t2&&t2.generated?"作り直す":"作る")};
  const al=$("#alock",box);if(al)al.onclick=async()=>{const lk=!(EVX.teams[eid]||{}).locked;await adminTeamsWrite(eid,t2=>({locked:lk,history:[...(t2.history||[]),histEntry(lk?"lock":"unlock")].slice(-40)}));toast(lk?"チームを確定しました。自動では変わりません":"ロックを解除しました")};
  $$("[data-mv]",box).forEach(b=>b.onclick=()=>memberTeamSheet(eid,b.dataset.mv));
 };
 draw();listeners.add(draw);ov.cleanup.push(()=>{listeners.delete(draw);EVX.pin.delete(eid)});
}
async function remindUnanswered(eid){
 const e=S.events.find(x=>x.id===eid);if(!e)return;const ids=activeIds().filter(u=>!rsvpOf(eid,u));if(!ids.length){toast("未回答の人はいません");return}
 const title=`出欠の回答をお願いします：${e.title}`,body=`${fmtMD(e.date)} ${e.start||""}${e.place?" ・ "+e.place:""}\n締め切り：${fmtHM(evDeadline(e))}`;
 try{await S.db.collection("notices").add({title,body,to:ids,by:S.me,at:Date.now(),kind:"rsvp",eid});toast(`${ids.length}人にリマインドを送りました`);SND.ok();setTimeout(()=>broadcastPush("event",title,body,ids,"./#ev="+eid),800)}
 catch(err){dbErr(err);toast("送信できませんでした")}
}
async function applySuggestion(eid){
 await adminTeamsWrite(eid,t=>{const att={};activeIds().forEach(u=>{const r=rsvpOf(eid,u);if(r)att[u]=r.status});const r=rebalance(t.teams||[],ctxFor(eid,t,att));
  return {teams:r.teams,att,history:[...(t.history||[]),histEntry("apply",null,r)].slice(-40)}});
 toast("提案を適用しました");
}
function memberTeamSheet(eid,uid){
 const t=EVX.teams[eid];if(!t)return;const cfg=teamCfg(t.cfg),cur=teamsOf(eid).find(x=>x.members.includes(uid));
 openSheet(`<div class="row" style="gap:12px">${avatar(uid)}<div class="grow"><h3>${esc(nameOf(uid))}</h3><div class="small muted">現在：${cur?teamName(cur.id):"なし"}${cfg.pins[uid]?" ・ 📌固定中":""}</div></div></div>
  <div class="field"><span>移動先のチーム（移動すると固定されます）</span><div class="checks">${teamsOf(eid).map(x=>`<button class="ck ${cur&&cur.id===x.id?"on":""}" data-to="${x.id}">${teamName(x.id)}</button>`).join("")}</div></div>
  <div class="row" style="margin-top:16px;gap:8px;flex-wrap:wrap"><button class="btn ghost grow" id="lead">${cur&&cur.leader===uid?"リーダーを外す":"リーダーにする"}</button><button class="btn ghost grow" id="pin">${cfg.pins[uid]?"固定を外す":"このチームに固定"}</button></div>`,(sh,close)=>{
  $$("[data-to]",sh).forEach(b=>b.onclick=async()=>{const to=b.dataset.to;close();await adminTeamsWrite(eid,t2=>{const c=teamCfg(t2.cfg);const from=(t2.teams||[]).find(x=>x.members.includes(uid));if(from&&from.id===to)return null;
   const teams=(t2.teams||[]).map(x=>({...x,members:x.members.filter(m=>m!==uid),leader:x.leader===uid&&x.id!==to?null:x.leader}));const dst=teams.find(x=>x.id===to);dst.members.push(uid);
   Object.keys(c.leaders).forEach(k=>{if(c.leaders[k]===uid&&k!==to)delete c.leaders[k]});c.pins[uid]=to;
   return {teams,cfg:c,history:[...(t2.history||[]),histEntry("manual",null,{moves:from?[{uid,from:from.id,to}]:[],joined:from?[]:[{uid,to}]})].slice(-40)}});toast(`${nameOf(uid)}さんを${teamName(to)}に移動しました`)});
  $("#lead",sh).onclick=async()=>{close();await adminTeamsWrite(eid,t2=>{const c=teamCfg(t2.cfg);const tm=(t2.teams||[]).find(x=>x.members.includes(uid));if(!tm)return null;const on=tm.leader!==uid;
   Object.keys(c.leaders).forEach(k=>{if(c.leaders[k]===uid)delete c.leaders[k]});if(on)c.leaders[tm.id]=uid;else delete c.leaders[tm.id];
   return {cfg:c,teams:(t2.teams||[]).map(x=>x.id===tm.id?{...x,leader:on?uid:null}:x)}});toast("リーダーを変更しました")};
  $("#pin",sh).onclick=async()=>{close();await adminTeamsWrite(eid,t2=>{const c=teamCfg(t2.cfg);const tm=(t2.teams||[]).find(x=>x.members.includes(uid));if(c.pins[uid])delete c.pins[uid];else if(tm)c.pins[uid]=tm.id;else return null;return {cfg:c}});toast("固定を変更しました")};
 });
}
function teamCfgSheet(eid){
 const e=S.events.find(x=>x.id===eid);if(!e)return;
 const t=EVX.teams[eid],c=teamCfg(t&&t.cfg);let mode=c.count>0?"count":"size",val=c.count>0?c.count:c.size,method=c.method,uns=c.unanswered,ms=c.minStart,avoid=c.avoid.slice();
 const pairTxt=()=>avoid.length?avoid.map((p,i)=>`<div class="li"><span class="grow small"><b>${esc(nameOf(p[0]))}</b> と <b>${esc(nameOf(p[1]))}</b></span><button class="iconbtn" data-rmav="${i}" aria-label="削除">${I.trash}</button></div>`).join(""):`<p class="small muted" style="margin:4px 0 0">設定なし</p>`;
 const opts=activeIds().sort((a,b)=>nameOf(a).localeCompare(nameOf(b),"ja")).map(u=>`<option value="${u}">${esc(nameOf(u))}</option>`).join("");
 openSheet(`<h3>チーム設定</h3><p class="small muted" style="margin:0">${esc(e.title)}（${fmtMD(e.date)}）</p>
  <div class="field"><span>決め方</span><div class="seg" id="tmm"><span class="ind"></span><button data-v="size">1チームの人数</button><button data-v="count">チーム数</button></div></div>
  <div class="field"><div class="stepper"><button type="button" data-d="-1">−</button><b class="num" id="tmv"></b><button type="button" data-d="1">＋</button></div></div>
  <label class="field"><span>分け方</span><select class="in-t" id="tmeth"><option value="level">レベル均等</option><option value="level_norepeat">レベル均等＋前回と同じ組み合わせを避ける</option><option value="random">ランダム</option></select></label>
  <label class="field"><span>開始時点で1チームに必要な最低人数</span><select class="in-t" id="tms">${[1,2,3].map(n=>`<option value="${n}" ${n===ms?"selected":""}>${n}人</option>`).join("")}</select></label>
  <label class="field"><span>未回答の人</span><select class="in-t" id="tun"><option value="exclude">欠席として扱う（チームに入れない）</option><option value="going">出席予定として扱う</option></select></label>
  <div class="field"><span>同じチームにしない組み合わせ</span><div id="avl">${pairTxt()}</div>
   <div class="two" style="margin-top:8px"><select class="in-t" id="av1"><option value="">メンバー1</option>${opts}</select><select class="in-t" id="av2"><option value="">メンバー2</option>${opts}</select></div><button class="btn sm ghost" id="avadd" style="margin-top:8px">組み合わせを追加</button></div>
  <p class="small muted" style="margin:12px 2px 0">リーダーと固定は、チーム表でメンバーをタップして設定します。</p>
  <button class="btn block big" id="tsave" style="margin-top:16px">保存する${t&&t.generated?"（チームを組み直す）":""}</button>`,(sh,close)=>{
  $("#tmeth",sh).value=method;$("#tun",sh).value=uns;
  const seg=$("#tmm",sh),ind=$(".ind",seg);const drawV=()=>{$("#tmv",sh).textContent=mode==="size"?`${val}人`:`${val}チーム`;$$("button",seg).forEach(b=>b.classList.toggle("on",b.dataset.v===mode));const b=$("button.on",seg);requestAnimationFrame(()=>{ind.style.left=b.offsetLeft+"px";ind.style.width=b.offsetWidth+"px"})};drawV();
  $$("button",seg).forEach(b=>b.onclick=()=>{mode=b.dataset.v;val=mode==="size"?4:Math.max(2,Math.round(activeIds().length/4));drawV()});
  $$("[data-d]",sh).forEach(b=>b.onclick=()=>{val=Math.max(mode==="size"?2:1,Math.min(mode==="size"?12:26,val+ +b.dataset.d));drawV()});
  const bindAv=()=>$$("[data-rmav]",sh).forEach(b=>b.onclick=()=>{avoid.splice(+b.dataset.rmav,1);$("#avl",sh).innerHTML=pairTxt();bindAv()});bindAv();
  $("#avadd",sh).onclick=()=>{const a=$("#av1",sh).value,b=$("#av2",sh).value;if(!a||!b||a===b){toast("2人の別々のメンバーを選んでください");return}avoid.push([a,b]);$("#avl",sh).innerHTML=pairTxt();bindAv()};
  $("#tsave",sh).onclick=async()=>{const nc={...c,size:mode==="size"?val:c.size,count:mode==="count"?val:0,method:$("#tmeth",sh).value,minStart:+$("#tms",sh).value,unanswered:$("#tun",sh).value,avoid};
   try{const ref=await ensureTeamsDoc(e);await adminTeamsWrite(eid,()=>({cfg:nc,deadlineAt:evDeadline(e)}));close();
    if((EVX.teams[eid]||{}).generated){await generateTeams(eid);toast("設定を保存し、チームを組み直しました")}else toast("チーム設定を保存しました")}catch(err){dbErr(err);toast("保存できませんでした")}};
 });
}

/* ========== VIEW: 予定 (our own calendar: activities, RSVP, teams, weekly goals, exam day) ========== */
VIEWS.plan=()=>{
 let el,cur=lsGet("pp-cal-month")||today().slice(0,7),sel=lsGet("pp-cal-sel")||today(),who=lsGet("ec-cal-who")||"me",mode=lsGet("pp-cal-mode")||"cal";
 if(sel.slice(0,7)!==cur)sel=cur===today().slice(0,7)?today():cur+"-01";
 const MODE={manual:"手入力",stopwatch:"ストップウォッチ",timer:"タイマー"};
 const v={mount(root){el=root;
  root.innerHTML=`<div class="seg" id="pmode" style="margin:6px 0 4px"><span class="ind"></span><button data-m="cal">カレンダー</button><button data-m="list">予定リスト</button></div>
   ${S.isAdmin?`<button class="btn block big" id="padd" style="margin-top:12px">${I.plus.replace('<svg','<svg width="22" height="22"')}活動日を追加</button>`:""}
   ${STAFF_MT&&S.isAdmin&&S.mode!=="cloud"?`<button class="btn block ghost" id="mtadd" style="margin-top:10px">${I.plus.replace('<svg','<svg width="20" height="20"')}運営ミーティングを追加（運営のみ）</button>`:""}
   <div id="pbody"></div>`;
  $$("#pmode button").forEach(b=>b.onclick=()=>{mode=b.dataset.m;lsSet("pp-cal-mode",mode);el.__built=false;v.update()});
  const pa=$("#padd");if(pa)pa.onclick=()=>eventForm(null,sel>=today()?sel:today());
  const ma=$("#mtadd");if(ma)ma.onclick=()=>meetingForm(null,sel>=today()?sel:today());
  v.update()},
 update(){if(!el)return;
  requestAnimationFrame(()=>{const b=$(`#pmode button[data-m="${mode}"]`);if(!b)return;$$("#pmode button").forEach(x=>x.classList.toggle("on",x===b));const ind=$("#pmode .ind");ind.style.left=b.offsetLeft+"px";ind.style.width=b.offsetWidth+"px"});
  const pb=$("#pbody");
  if(!S.logsReady||!S.eventsReady){setH(pb,`<div class="grid7" style="margin-top:14px">${[...Array(35)].map(()=>`<div class="sk" style="height:58px"></div>`).join("")}</div>`);return}
  if(mode==="list"){listMode(pb);return}
  if(!el.__built||!$("#cw",pb)){pb.innerHTML=`<div class="calhead" style="margin-top:12px"><button class="iconbtn" id="pm" aria-label="前の月">${I.left}</button><b id="mt"></b><button class="btn sm ghost" id="tt">今日</button><button class="iconbtn" id="nm" aria-label="次の月">${I.right}</button></div>
    <div class="legend"><span><i class="mk going">✓</i>出席</span><span><i class="mk late">遅</i>遅刻</span><span><i class="mk absent">✕</i>欠席</span><span><i class="mk none">?</i>未回答</span><span><i class="mk nx">✕</i>欠席扱い</span><span><i class="dot" style="background:var(--g)"></i>学習</span><span>🎯 受験日</span>${STAFF_MT&&S.isAdmin&&S.mode!=="cloud"?`<span><i class="dot" style="background:var(--blue)"></i>運営MTG</span>`:""}</div>
    <div class="calwrap" id="cw"></div><div id="dayd"></div>`;el.__built=true;
   $("#pm").onclick=()=>shift(-1);$("#nm").onclick=()=>shift(1);$("#tt").onclick=()=>{cur=today().slice(0,7);sel=today();save();v.update()};
   let sx=null;const cw=$("#cw");cw.addEventListener("touchstart",e=>{sx=e.touches[0].clientX},{passive:true});cw.addEventListener("touchend",e=>{if(sx==null)return;const dx=e.changedTouches[0].clientX-sx;if(Math.abs(dx)>50)shift(dx<0?1:-1);sx=null},{passive:true})}
  const[y,m]=cur.split("-").map(Number);$("#mt").textContent=`${y}年${m}月`;
  const first=parseYmd(cur+"-01"),start=addDays(cur+"-01",-first.getUTCDay());const t=today();
  const cells=[];for(let i=0;i<42;i++){const k=addDays(start,i);cells.push(k);if(i>=34&&k.slice(0,7)!==cur&&i%7===6)break}
  const byL={},byE={};studies().forEach(l=>(byL[l.date]=(byL[l.date]||0)+l.minutes));S.events.forEach(e=>(byE[e.date]=byE[e.date]||[]).push(e));
  const exam=myProfile()&&myProfile().examDate;
  setH($("#cw"),`<div class="grid7">${WD.map((w,i)=>`<div class="wd ${i===0?"sun":i===6?"sat":""}">${w}</div>`).join("")}${cells.map(k=>{const ev=(byE[k]||[]).sort(evSort);
   let mk="";if(ev.length){const e=ev[0],r=myRsvp(e.id);mk=r?`<i class="mk ${r.status}">${{going:"✓",late:"遅",absent:"✕"}[r.status]}</i>`:evEnd(e)<Date.now()?`<i class="mk ${e.status==="confirmed"?"ev":"tent"}">●</i>`:Date.now()>=evDeadline(e)?`<i class="mk nx">✕</i>`:`<i class="mk none">?</i>`;if(ev.length>1)mk+=`<small class="num" style="font-size:13px;line-height:1">+${ev.length-1}</small>`}
   const mts=meetingsOn(k).length,dots=byL[k]||mts?`<span class="dots">${byL[k]?'<i style="background:var(--g)"></i>':""}${mts?'<i style="background:var(--blue)"></i>':""}</span>`:"";
   return `<button class="day ${k.slice(0,7)!==cur?"out":""} ${k===t?"today":""} ${k===sel?"sel":""}" data-d="${k}" aria-label="${fmtMD(k)}${ev.length?` 活動${ev.length}件`:""}${mts?` 運営ミーティング${mts}件`:""}">${+k.slice(8)}${exam===k?'<span style="font-size:13px;line-height:1">🎯</span>':mk}${dots}</button>`}).join("")}</div>`);
  $$(".day",el).forEach(b=>b.onclick=()=>{sel=b.dataset.d;save();$$(".day",el).forEach(x=>x.classList.toggle("sel",x===b));dayDetail()});
  dayDetail()}};
 function save(){lsSet("pp-cal-month",cur);lsSet("pp-cal-sel",sel)}
 function studies(){const mine=S.logs.map(l=>({...l,by:S.me}));if(who==="me")return mine;return mine.concat(S.activity.filter(a=>a.type==="study"&&a.by!==S.me))}
 function shift(n){const[y,m]=cur.split("-").map(Number);const d=new Date(Date.UTC(y,m-1+n,1));cur=ymd(d).slice(0,7);sel=cur===today().slice(0,7)?today():cur+"-01";save();const cw=$("#cw");cw.classList.remove("slideL","slideR");void cw.offsetWidth;cw.classList.add(n>0?"slideL":"slideR");v.update()}
 function dayDetail(){
  const evs=S.events.filter(e=>e.date===sel).sort(evSort),logs=studies().filter(l=>l.date===sel).sort((a,b)=>(b.at||0)-(a.at||0)),tot=sumMin(logs);
  const wk=weekOf(sel),wp=weekProgress(wk),exam=myProfile()&&myProfile().examDate===sel;
  setH($("#dayd"),`<h3 class="sec-t">${fmtMD(sel)}${sel===today()?"（今日）":""}</h3>
   ${evs.map(e=>`<div class="card">${evCard(e)}</div>`).join("")}
   ${S.isAdmin&&S.meetingsErr?MT_RULE_HINT:meetingsOn(sel).map(mtCard).join("")}
   ${S.isAdmin?`<button class="btn block ghost" id="dadd" style="margin-top:14px">${I.plus.replace('<svg','<svg width="20" height="20"')}この日に活動を追加</button>`:""}
   ${STAFF_MT&&S.isAdmin&&S.mode!=="cloud"&&!S.meetingsErr?`<button class="btn block ghost" id="dmt" style="margin-top:10px">${I.plus.replace('<svg','<svg width="20" height="20"')}この日に運営ミーティングを追加</button>`:""}
   ${!evs.length&&!S.isAdmin?`<div class="card"><p class="muted" style="margin:0">この日の活動予定はありません</p></div>`:""}
   ${exam?`<div class="card row" style="gap:12px"><span style="font-size:30px">🎯</span><div class="grow"><b>受験日：${esc(scoreTxt(myProfile().target))}</b><div class="small muted">目標スコアの画面で変更できます</div></div><button class="btn sm ghost" id="dexam">開く</button></div>`:""}
   <div class="card"><h2>この週の目標<span class="sp"></span><span class="small muted">${fmtMD(wk).replace(/（.）/,"")}〜</span></h2>
    ${wp.items.length?`<div class="row" style="align-items:flex-end;gap:12px"><span class="pctbig num">${wp.pct}<small style="font-size:18px">%</small></span><span class="muted small grow">達成率（${wp.items.length}項目）</span></div>${goalBars(wp,3)}`:`<p class="muted" style="margin:0">まだ目標が設定されていません</p>`}
    <button class="btn block ${wp.goal?"ghost":""}" id="dgoal" style="margin-top:12px">${wp.goal?"この週の目標を見る・変える":"この週の目標を設定する"}</button></div>
   <div class="card"><h2>学習の記録<span class="sp"></span>${tot?`<span class="chip g">${who==="all"?"みんなで ":""}${fmtMin(tot)}</span>`:""}</h2>
    <div class="seg mini" id="cwho" style="margin-bottom:6px"><span class="ind"></span><button data-w="me">自分</button><button data-w="all">みんな</button></div>
    ${logs.length?`<div class="list">${logs.map(l=>{const mine=l.by===S.me;return `<div class="ev">${avatar(l.by,"sm")}<div class="grow"><div class="row" style="gap:6px;flex-wrap:wrap"><b>${mine?"あなた":esc(nameOf(l.by))}</b><b class="num">${fmtMin(l.minutes)}</b><span class="chip g">${esc(l.category||"")}</span></div>
     ${l.comment?`<div class="small">「${esc(l.comment)}」</div>`:""}<div class="small muted">${MODE[l.mode]||""}${l.at?` ・ ${fmtHM(l.at)}に入力`:""}</div></div>${mine&&l.id&&l.id.startsWith("log_")?`<button class="iconbtn" data-del="${l.id}" aria-label="この記録を削除">${I.trash}</button>`:""}</div>`}).join("")}</div>`:`<p class="muted" style="margin:6px 0 0">この日の記録はありません</p>`}
    ${sel<=today()?`<button class="btn block ghost" id="drec" style="margin-top:12px">この日の学習を記録</button>`:""}</div>`);
  bindEvCards($("#dayd"));
  const da=$("#dadd");if(da)da.onclick=()=>eventForm(null,sel);
  const dm=$("#dmt");if(dm)dm.onclick=()=>meetingForm(null,sel);bindMtCards($("#dayd"));
  const dx=$("#dexam");if(dx)dx.onclick=openTargetScore;
  $("#dgoal").onclick=()=>openGoals(wk);
  const dr=$("#drec");if(dr)dr.onclick=()=>{REC.date=sel;TIMER.mode="manual";saveTimer();go("record")};
  requestAnimationFrame(()=>{const s=$("#cwho");if(!s)return;const b=$(`button[data-w="${who}"]`,s);$$("button",s).forEach(x=>x.classList.toggle("on",x===b));const ind=$(".ind",s);ind.style.left=b.offsetLeft+"px";ind.style.width=b.offsetWidth+"px"});
  $$("#cwho button").forEach(b=>b.onclick=()=>{who=b.dataset.w;lsSet("ec-cal-who",who);v.update()});
  $$("[data-del]",$("#dayd")).forEach(b=>b.onclick=()=>confirmDel("この記録を削除しますか？",()=>deleteLog(b.dataset.del)));
 }
 function listMode(pb){
  const up=upcomingEvents(),past=pastEvents(),umt=upcomingMeetings();
  setH(pb,`${S.isAdmin&&S.meetingsErr?MT_RULE_HINT:umt.length?`<h3 class="sec-t">運営ミーティング（運営のみ）</h3>${umt.map(mtCard).join("")}<h3 class="sec-t">活動予定</h3>`:""}${unansweredEvents().length?`<div class="notice-bar" style="margin-top:14px">⚠️ 未回答の活動が ${unansweredEvents().length} 件あります。締め切りまでに回答がないと欠席扱いになります</div>`:""}
   ${up.length?up.map(e=>`<div class="card">${evCard(e)}</div>`).join(""):`<div class="card"><p class="muted" style="margin:0">これからの活動予定はありません</p></div>`}
   ${past.length?`<h3 class="sec-t">終わった活動</h3><div class="card" style="padding:6px 16px"><div class="list">${past.map(e=>`<button class="li" data-ev="${e.id}"><span class="grow"><b>${esc(e.title)}</b><div class="small muted">${fmtMD(e.date)} ${esc(e.start||"")}</div></span>${myRsvp(e.id)?`<span class="st-chip st-${myRsvp(e.id).status}">${RSVP_L[myRsvp(e.id).status]}</span>`:""}</button>`).join("")}</div></div>`:""}`);
  el.__built=false;bindEvCards(pb);bindMtCards(pb);
 }
 return v;
};

/* ========== weekly goals ========== */
const goalOf=(week=weekStartYmd())=>(S.goals||{})[week]||null;
function weekProgress(week=weekStartYmd()){
 const g=goalOf(week),end=addDays(week,6),logs=S.logs.filter(l=>l.date>=week&&l.date<=end),total=sumMin(logs);
 const items=[];
 const tgt=g?g.totalMin:(week===weekStartYmd()?(myProfile()&&myProfile().weekGoalMin)||0:0);
 if(tgt)items.push({type:"total",label:"合計時間",target:tgt,done:total,unit:"min"});
 if(g){Object.entries(g.cats||{}).forEach(([c,m])=>{if(m>0)items.push({type:"cat",label:c,target:m,done:sumMin(logs.filter(l=>(l.category||"その他")===c)),unit:"min"})});
  (g.tasks||[]).forEach((t,i)=>{if(t.label&&t.target>0)items.push({type:"task",i,label:t.label,target:t.target,done:t.count||0,unit:t.unit||"回"})})}
 const pct=items.length?Math.round(items.reduce((s,x)=>s+Math.min(1,x.done/x.target),0)/items.length*100):0;
 return {goal:g,items,pct,total,week};
}
function goalBars(wp,max=99){
 const fmt=(x,v)=>x.unit==="min"?fmtMin(v):`${v}${esc(x.unit)}`;
 return `<div class="gl" style="margin-top:12px">${wp.items.slice(0,max).map(x=>{const p=Math.min(100,Math.round(x.done/x.target*100));return `<div><div class="row"><b class="grow" style="font-size:15px">${x.type==="total"?"⏱️ ":x.type==="task"?"✅ ":""}${esc(x.label)}</b><span class="small"><b class="num">${fmt(x,x.done)}</b> / ${fmt(x,x.target)}</span></div><div class="gbar"><i style="width:${p}%;${p>=100?"":"background:var(--g)"}"></i></div></div>`}).join("")}${wp.items.length>max?`<p class="small muted" style="margin:0">ほか${wp.items.length-max}項目</p>`:""}</div>`;
}
async function saveGoal(week,data){
 const doc={kind:"goal",week,totalMin:Math.max(0,Math.round(data.totalMin||0)),cats:data.cats||{},tasks:(data.tasks||[]).map(t=>({id:t.id||rid(),label:String(t.label||"").slice(0,30),target:Math.max(1,Math.round(+t.target||1)),unit:String(t.unit||"回").slice(0,6),count:Math.max(0,Math.round(+t.count||0))})),updatedAt:Date.now()};
 const prev=(S.goals||{})[week];S.goals={...(S.goals||{}),[week]:{id:"goal_"+week,...doc}};changed();   // optimistic
 try{await S.db.doc(`data/users/${S.me}/goal_${week}`).set(doc);if(week===weekStartYmd()&&doc.totalMin)S.db.doc("profiles/"+S.me).update({weekGoalMin:doc.totalMin}).catch(()=>{})}
 catch(err){const g={...(S.goals||{})};if(prev)g[week]=prev;else delete g[week];S.goals=g;changed();throw err}
}
async function bumpTask(week,i,delta){
 const g=goalOf(week);if(!g)return;const tasks=(g.tasks||[]).map((t,k)=>k===i?{...t,count:Math.max(0,(t.count||0)+delta)}:t);
 const was=g.tasks[i],now=tasks[i];
 try{await saveGoal(week,{...g,tasks});vib(10);if(now.count>=now.target&&(was.count||0)<now.target){SND.success();toast(`「${now.label}」を達成しました`)}}catch(e){toast("保存できませんでした")}
}
function openGoals(week=weekStartYmd(),{prompt=false}={}){
 const lastW=addDays(week,-7),last=goalOf(lastW),lp=weekProgress(lastW);
 const g0=goalOf(week)||(prompt&&last?null:null);
 const st=DRAFT["goal:"+week]||{totalMin:g0?g0.totalMin:Math.max(30,(myProfile()&&myProfile().weekGoalMin)||300),cats:{...(g0&&g0.cats||{})},tasks:(g0&&g0.tasks||[]).map(t=>({...t})),monthMin:monthGoal()};
 DRAFT["goal:"+week]=st;
 const ov=openOverlay(week===weekStartYmd()?"今週の目標":`${fmtMD(week).replace(/（.）/,"")}からの週の目標`,`<div id="gb"></div>`);const box=$("#gb",ov.el);
 const draw=()=>{
  const wp=weekProgress(week);
  box.innerHTML=`${prompt||!goalOf(week)?`<div class="card" style="background:var(--g-tt);border-color:var(--g)"><h2>新しい週がはじまりました</h2>
    ${last?`<p class="small muted" style="margin:0 0 8px">先週の結果：達成率 <b class="num" style="color:var(--ink)">${lp.pct}%</b> ・ 合計 ${fmtMin(lp.total)}</p>${goalBars(lp,4)}<button class="btn block big" id="carry" style="margin-top:14px">先週と同じ目標ではじめる</button><p class="small muted" style="margin:8px 2px 0">または、下で調整してから保存できます。</p>`:`<p class="muted" style="margin:0">今週の目標を決めましょう。あとからいつでも変えられます。</p>`}</div>`:""}
   ${goalOf(week)?`<div class="card"><h2>今の進み具合</h2><div class="row" style="align-items:flex-end;gap:12px"><span class="pctbig num">${wp.pct}<small style="font-size:18px">%</small></span><span class="muted small grow">記録画面で保存した学習は、カテゴリに合う目標に自動で反映されます</span></div>${goalBars(wp)}
    ${(goalOf(week).tasks||[]).length?`<h3 class="sec-t" style="margin-top:18px">タスクを進める</h3>${goalOf(week).tasks.map((t,i)=>`<div class="task ${(t.count||0)>=t.target?"done":""}"><button class="chk2 ${(t.count||0)>=t.target?"on":""}" data-tk="${i}" aria-label="完了にする">${CHECK_SVG}</button><b class="grow">${esc(t.label)}</b><button class="iconbtn" data-tm="${i}" aria-label="1減らす" style="background:var(--surface)">−</button><span class="cnt">${t.count||0}/${t.target}${esc(t.unit||"")}</span><button class="iconbtn" data-tp="${i}" aria-label="1増やす" style="background:var(--surface)">＋</button></div>`).join("")}`:""}</div>`:""}
   <div class="card"><h2>週の合計時間</h2><div class="stepper"><button type="button" data-tot="-30" aria-label="30分減らす">−</button><b class="num" id="gtot">${fmtMin(st.totalMin)}</b><button type="button" data-tot="30" aria-label="30分増やす">＋</button></div></div>
   <div class="card"><h2>カテゴリ別の目標時間</h2><p class="small muted" style="margin:-6px 0 8px">0分のカテゴリは目標に含めません</p>${CATS.map(c=>`<div class="row catrow" style="margin-top:8px"><b style="font-size:15px">${c}</b><div class="stepper" style="padding:4px"><button type="button" data-cat="${c}" data-d="-15" aria-label="${c}を15分減らす">−</button><b class="num" style="font-size:16px">${st.cats[c]?fmtMin(st.cats[c]):"—"}</b><button type="button" data-cat="${c}" data-d="15" aria-label="${c}を15分増やす">＋</button></div></div>`).join("")}</div>
   <div class="card"><h2>回数・量のタスク</h2><p class="small muted" style="margin:-6px 0 8px">例：単語 100個、シャドーイング 3回</p>
    ${st.tasks.map((t,i)=>`<div class="row" style="gap:8px;margin-top:8px"><input class="in-t grow" data-tl="${i}" maxlength="30" value="${esc(t.label)}" placeholder="内容" style="min-width:0"><input class="in-t num" data-tt="${i}" type="number" inputmode="numeric" min="1" max="9999" value="${t.target}" style="width:84px"><input class="in-t" data-tu="${i}" maxlength="6" value="${esc(t.unit||"回")}" style="width:64px"><button class="iconbtn" data-tr="${i}" aria-label="削除">${I.trash}</button></div>`).join("")}
    <button class="btn sm ghost" id="tadd" style="margin-top:10px">${I.plus.replace('<svg','<svg width="18" height="18"')}タスクを追加</button></div>
   ${week===weekStartYmd()?`<div class="card"><h2>月目標（ロケット）</h2><p class="small muted" style="margin:-6px 0 8px">月目標を達成すると、ロケットが「月」に届きます</p><div class="stepper"><button type="button" data-mo="-60" aria-label="1時間減らす">−</button><b class="num" id="gmo">${fmtMin(st.monthMin)}</b><button type="button" data-mo="60" aria-label="1時間増やす">＋</button></div></div>`:""}
   <button class="btn block big" id="gsave" style="margin-top:16px">保存する</button>`;
  const c=$("#carry",box);if(c)c.onclick=async()=>{try{await saveGoal(week,{totalMin:last.totalMin,cats:last.cats,tasks:(last.tasks||[]).map(t=>({...t,id:rid(),count:0}))});delete DRAFT["goal:"+week];lsSet("pp-weekprompt:"+week,"1");SND.success();toast("先週と同じ目標で今週をはじめました");ov.close()}catch(e){toast("保存できませんでした")}};
  $$("[data-tot]",box).forEach(b=>b.onclick=()=>{st.totalMin=Math.max(0,Math.min(60*60,st.totalMin+ +b.dataset.tot));vib(6);$("#gtot",box).textContent=fmtMin(st.totalMin)});
  $$("[data-mo]",box).forEach(b=>b.onclick=()=>{st.monthMin=Math.max(60,Math.min(240*60,st.monthMin+ +b.dataset.mo));vib(6);$("#gmo",box).textContent=fmtMin(st.monthMin)});
  $$("[data-cat]",box).forEach(b=>b.onclick=()=>{const k=b.dataset.cat;st.cats[k]=Math.max(0,Math.min(40*60,(st.cats[k]||0)+ +b.dataset.d));if(!st.cats[k])delete st.cats[k];vib(6);b.parentElement.querySelector("b").textContent=st.cats[k]?fmtMin(st.cats[k]):"—"});
  $$("[data-tl]",box).forEach(i=>i.oninput=()=>st.tasks[+i.dataset.tl].label=i.value);
  $$("[data-tt]",box).forEach(i=>i.oninput=()=>st.tasks[+i.dataset.tt].target=+i.value||1);
  $$("[data-tu]",box).forEach(i=>i.oninput=()=>st.tasks[+i.dataset.tu].unit=i.value);
  $$("[data-tr]",box).forEach(b=>b.onclick=()=>{st.tasks.splice(+b.dataset.tr,1);draw()});
  $("#tadd",box).onclick=()=>{st.tasks.push({id:rid(),label:"",target:3,unit:"回",count:0});draw();const ins=$$("[data-tl]",box);ins[ins.length-1].focus()};
  $$("[data-tp]",box).forEach(b=>b.onclick=()=>bumpTask(week,+b.dataset.tp,1));
  $$("[data-tm]",box).forEach(b=>b.onclick=()=>bumpTask(week,+b.dataset.tm,-1));
  $$("[data-tk]",box).forEach(b=>b.onclick=()=>{const t=goalOf(week).tasks[+b.dataset.tk];bumpTask(week,+b.dataset.tk,(t.count||0)>=t.target?-(t.count||0):t.target-(t.count||0))});
  $("#gsave",box).onclick=async()=>{const tasks=st.tasks.filter(t=>String(t.label).trim());if(!st.totalMin&&!Object.keys(st.cats).length&&!tasks.length){toast("目標を1つ以上設定してください");return}
   const cur=goalOf(week);const keep=Object.fromEntries((cur&&cur.tasks||[]).map(t=>[t.id,t.count||0]));
   const b=$("#gsave",box);b.disabled=true;
   try{await saveGoal(week,{totalMin:st.totalMin,cats:st.cats,tasks:tasks.map(t=>({...t,count:keep[t.id]??t.count??0}))});
    if(week===weekStartYmd()&&st.monthMin!==monthGoal())await S.db.doc("profiles/"+S.me).update({monthGoalMin:st.monthMin});
    delete DRAFT["goal:"+week];lsSet("pp-weekprompt:"+week,"1");SND.ok();vib([20,40,20]);toast("目標を保存しました");ov.close()}
   catch(e){b.disabled=false;toast("保存できませんでした")}};
 };
 draw();
 const live=()=>{if(!box.contains(document.activeElement)&&goalOf(week))draw()};listeners.add(live);ov.cleanup.push(()=>{listeners.delete(live);lsSet("pp-weekprompt:"+week,"1")});
}
function weeklyPromptCheck(){
 const w=weekStartYmd();if(goalOf(w)||lsGet("pp-weekprompt:"+w)||!S.logsReady)return;
 setTimeout(()=>{if(!goalOf(w)&&!lsGet("pp-weekprompt:"+w)&&!$(".tut"))openGoals(w,{prompt:true})},1200);
}
/* keep a summary on the profile so organizers can see it (goal docs themselves are private) */
let statT=null;
function syncWeekStat(){clearTimeout(statT);statT=setTimeout(()=>{const p=myProfile();if(!p||!S.logsReady)return;const wp=weekProgress();const ws={week:wp.week,pct:wp.pct,doneMin:wp.total,targetMin:(wp.goal&&wp.goal.totalMin)||weekGoal(),items:wp.items.length};
 const o=p.weekStat||{};if(o.week===ws.week&&o.pct===ws.pct&&o.doneMin===ws.doneMin&&o.targetMin===ws.targetMin&&o.items===ws.items)return;S.db.doc("profiles/"+S.me).update({weekStat:ws}).catch(()=>{})},1500)}
listeners.add(()=>{if(S.shellMounted)syncWeekStat()});

/* ========== target score ========== */
const HOURS_PER_LEVEL=200;   // rough guided-learning hours per CEFR level (目安)
function targetInfo(p=myProfile()){
 if(!p)return null;const cl=levelOf(p.current),tl=levelOf(p.target);const days=p.examDate?Math.round((parseYmd(p.examDate)-parseYmd(today()))/864e5):null;
 let gapTxt="";if(p.current&&p.target&&p.current.exam===p.target.exam&&EXAMS[p.target.exam].kind==="num"){const d=Number(p.target.value)-Number(p.current.value);gapTxt=d>0?`あと ${d} 点`:"達成しています"}
 else if(cl!=null&&tl!=null)gapTxt=tl>cl?`CEFR換算であと ${(tl-cl).toFixed(1)} レベル`:"達成しています";
 const hrs=cl!=null&&tl!=null&&tl>cl?(tl-cl)*HOURS_PER_LEVEL:0;
 const perWeek=days!=null&&days>0&&hrs?Math.round(hrs*60/Math.max(1,days/7)):null;
 return {cl,tl,days,gapTxt,hrs,perWeek};
}
function scoreChart(hist){
 const h=(hist||[]).slice().sort((a,b)=>a.date.localeCompare(b.date));if(h.length<2)return "";
 const same=h.every(x=>x.exam===h[0].exam)&&EXAMS[h[0].exam]&&EXAMS[h[0].exam].kind==="num";
 const val=x=>same?Number(x.value):levelOf(x);const vs=h.map(val).filter(v=>v!=null);if(vs.length<2)return "";
 const mn=Math.min(...vs),mx=Math.max(...vs),rg=mx-mn||1,W=320,H=160,P=28;
 const pts=h.map((x,i)=>{const v=val(x);return v==null?null:[P+(W-2*P)*i/(h.length-1),H-P-(H-2*P)*(v-mn)/rg,v,x]}).filter(Boolean);
 return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="スコアの推移"><line x1="${P}" y1="${H-P}" x2="${W-P}" y2="${H-P}" stroke="var(--line)" stroke-width="1.5"/>
  <polyline fill="none" stroke="var(--g)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" points="${pts.map(p=>p[0].toFixed(1)+","+p[1].toFixed(1)).join(" ")}"/>
  ${pts.map(p=>`<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="5" fill="var(--card)" stroke="var(--g)" stroke-width="3"/><text x="${p[0].toFixed(1)}" y="${(p[1]-10).toFixed(1)}" text-anchor="middle" font-size="13" font-weight="700" fill="var(--ink)">${same?esc(String(p[3].value)):cefrOf(p[2])}</text><text x="${p[0].toFixed(1)}" y="${H-8}" text-anchor="middle" font-size="13" fill="var(--ink2)">${p[3].date.slice(5).replace("-","/")}</text>`).join("")}</svg>${same?"":`<p class="small muted" style="margin:4px 0 0">試験が混ざっているため、CEFR換算で表示しています</p>`}`;
}
function openTargetScore(){
 const ov=openOverlay("目標スコア",`<div id="tsb"></div>`);const box=$("#tsb",ov.el);
 const draw=()=>{const p=myProfile();if(!p)return;const ti=targetInfo(p),hist=(p.scoreHistory||[]).slice().sort((a,b)=>b.date.localeCompare(a.date));
  box.innerHTML=`<div class="card"><div class="two"><div><div class="small muted">現在</div><b style="font-size:18px">${esc(scoreTxt(p.current))}</b><div class="small muted">CEFR ${cefrOf(ti.cl)}</div></div><div><div class="small muted">目標</div><b style="font-size:18px">${esc(scoreTxt(p.target))}</b><div class="small muted">CEFR ${cefrOf(ti.tl)}</div></div></div>
    <div class="kv" style="grid-template-columns:repeat(2,1fr)"><div><b>${ti.days==null?"—":ti.days<0?"終了":ti.days}</b><span>${ti.days==null?"受験日 未設定":ti.days<0?"受験日":"受験日まで（日）"}</span></div><div><b style="font-size:${ti.perWeek?17:22}px;line-height:1.4">${ti.perWeek?fmtMin(Math.ceil(ti.perWeek/5)*5):"—"}</b><span>1週間の目安</span></div></div>
    <p class="small" style="margin:12px 2px 0"><b>${esc(ti.gapTxt||"現在と目標のスコアを設定してください")}</b>${ti.perWeek?`<br><span class="muted">差を埋める目安：約${Math.round(ti.hrs)}時間（CEFR 1レベル＝約${HOURS_PER_LEVEL}時間で計算した参考値です）</span>`:""}</p>
    ${ti.perWeek?`<button class="btn sm ghost" id="tsw" style="margin-top:10px">週の合計目標を ${fmtMin(Math.ceil(ti.perWeek/30)*30)} にする</button>`:""}</div>
   <form class="card" id="tsf" novalidate><h2>目標と受験予定日</h2>${scoreField("tg2","目標スコア",p.target)}<label class="field"><span>受験予定日</span><input class="in-t" type="date" id="tsd" value="${esc(p.examDate||"")}"></label><button class="btn block" style="margin-top:14px">保存する</button></form>
   <div class="card"><h2>スコアの履歴</h2>${scoreChart(p.scoreHistory)}
    ${hist.length?`<div class="list">${hist.map(h=>`<div class="li"><span class="grow"><b>${esc(scoreTxt(h))}</b><div class="small muted">${fmtMD(h.date)} ・ CEFR ${cefrOf(levelOf(h))}</div></span><button class="iconbtn" data-hd="${esc(h.id)}" aria-label="削除">${I.trash}</button></div>`).join("")}</div>`:`<p class="muted" style="margin:0">まだ記録がありません</p>`}
    <form id="thf" novalidate style="margin-top:8px">${scoreField("th","受験した結果",p.current)}<label class="field"><span>受験日</span><input class="in-t" type="date" id="thd" value="${today()}" max="${today()}"></label>
    <label class="row small" style="margin-top:12px;font-weight:700;gap:10px;min-height:48px"><input type="checkbox" id="thc" checked style="width:24px;height:24px;accent-color:var(--g)">「現在の英語力」もこの結果に更新する</label>
    <button class="btn block ghost" style="margin-top:10px">結果を追加</button></form></div>`;
  const gt=bindScore(box,"tg2",p.target),gh=bindScore(box,"th",p.current);
  const sw=$("#tsw",box);if(sw)sw.onclick=async()=>{const w=weekStartYmd(),g=goalOf(w),m=Math.ceil(ti.perWeek/30)*30;try{await saveGoal(w,{...(g||{}),totalMin:m});toast(`週の合計目標を${fmtMin(m)}にしました`)}catch(e){toast("保存できませんでした")}};
  $("#tsf",box).onsubmit=async ev=>{ev.preventDefault();const t=gt();if(!t){toast("目標スコアを入力してください");return}const d=$("#tsd",box).value||null;
   try{await S.db.doc("profiles/"+S.me).update({target:t,examDate:d,updatedAt:Date.now()});SND.ok();toast("目標スコアを保存しました")}catch(e){toast("保存できませんでした")}};
  $("#thf",box).onsubmit=async ev=>{ev.preventDefault();const r=gh();const d=$("#thd",box).value;if(!r||!d){toast("試験・スコア・受験日を入力してください");return}
   const h=[...(p.scoreHistory||[]),{id:rid(),date:d,exam:r.exam,value:r.value}].sort((a,b)=>a.date.localeCompare(b.date)).slice(-40);
   const upd={scoreHistory:h,updatedAt:Date.now()};if($("#thc",box).checked)upd.current={exam:r.exam,value:r.value};
   try{await S.db.doc("profiles/"+S.me).update(upd);SND.success();toast("スコアを記録しました")}catch(e){toast("保存できませんでした")}};
  $$("[data-hd]",box).forEach(b=>b.onclick=()=>confirmDel("この記録を削除しますか？",()=>S.db.doc("profiles/"+S.me).update({scoreHistory:(myProfile().scoreHistory||[]).filter(x=>x.id!==b.dataset.hd)})));
 };
 draw();const live=()=>{if(!box.contains(document.activeElement))draw()};listeners.add(live);ov.cleanup.push(()=>listeners.delete(live));
}

/* ========== VIEW: メニュー ========== */
VIEWS.menu=()=>{
 let el;
 const v={mount(root){el=root;v.update()},
  update(){if(!el)return;const un=unansweredEvents().length,nu=noticeUnread(),wp=weekProgress(),p=myProfile(),ti=targetInfo();
   const tile=(id,ic,t,sub,badge)=>`<button class="mtile" data-go="${id}"><span class="mi">${ic}</span><div style="min-width:0"><b>${t}</b><small>${sub}</small></div>${badge?`<span class="badge">${badge}</span>`:""}</button>`;
   setH(el,`<div class="row" style="gap:14px;margin:8px 2px 4px">${avatar(S.me,"lg")}<div class="grow"><b style="font-size:19px">${esc(p?p.name:"")}</b><div class="small muted">${esc(p?[p.university,p.grade].filter(Boolean).join(" "):"")}</div></div></div>
    <div class="mtiles">${tile("notice","📣","お知らせ",nu?`未読 ${nu}件`:"すべて既読",nu)}${tile("plan","📅","予定・出欠",un?`未回答 ${un}件`:"回答済み",un)}
     ${tile("goals","🎯","今週の目標",wp.items.length?`達成率 ${wp.pct}%`:"未設定",wp.items.length?0:"!")}${tile("score","📈","目標スコア",ti&&ti.days!=null&&ti.days>=0?`受験まで ${ti.days}日`:esc(scoreTxt(p&&p.target)))}
     ${tile("members","👥","メンバーの様子",`${Object.keys(S.profiles).filter(i=>i!==S.me&&presOf(i).state==="study").length}人が勉強中`)}${tile("split","👥","チーム分け",mySplitTeam()?`あなたは${teamName(mySplitTeam().id)}`:"メンバーを選んで作る")}${tile("play","🎮","あそぶ","単語・文法・ゲーム")}
     ${tile("me","🙂","マイページ","プロフィール")}${tile("notify","🔔","通知設定",PUSH.sub?"プッシュ通知オン":"音・振動・プッシュ")}
     ${tile("tut","📘","使い方","いつでも見返せます")}${S.trial?tile("trial","🧪","お試しモード","切り替え・最初に戻す"):S.mode==="cloud"?tile("trial","🧪","お試しモード","サンプルデータで練習"):""}${S.isAdmin?tile("admin","🛡️","運営者パネル","運営メンバー・予定・設定"):""}</div>
    <p class="small muted" style="text-align:center;margin:22px 0 0">Poke Pan ・ ${S.mode==="firebase"?"オンライン共有モード":S.mode==="cloud"?"claude.ai 共有モード":S.trial?"お試しモード（この端末だけ）":"この端末のみ（開発用）"}</p>`);
   $$("[data-go]",el).forEach(b=>b.onclick=()=>({notice:openNotices,plan:()=>go("plan"),goals:()=>openGoals(),score:openTargetScore,members:openMembers,split:openTeamSplit,play:openPlay,me:openMyPage,notify:()=>openNotifySettings(),tut:()=>openTutorial(false),admin:openAdmin,trial:()=>{if(S.trial)trialSheet();else confirmDel("お試しモードに切り替えますか？サンプルデータで練習できます（共有データはそのまま残ります）",()=>{lsSet("pp-mode","trial");try{location.hash="trial"}catch(e){}location.reload()},"切り替える")}})[b.dataset.go]())}};
 return v;
};
function openNotices(){
 if(S.overlays.some(o=>!o.closed&&o.notices))return;
 const readAt=S.reads.notices||0;
 const ov=openOverlay("お知らせ",`${S.isAdmin?`<button class="btn block ghost" id="nn" style="margin-top:12px">${I.plus.replace('<svg','<svg width="18" height="18"')}お知らせを作成</button>`:""}<div id="nl"></div>`);ov.notices=true;const o=ov.el;
 const b=$("#nn",o);if(b)b.onclick=()=>composeNotice();
 const draw=()=>{const nl=$("#nl",o);if(!S.noticesReady){setH(nl,skCard(3));return}
  const list=S.notices.filter(noticeVisible);
  if(!list.length){setH(nl,`<div class="empty" style="margin-top:30px">お知らせはまだありません</div>`);return}
  setH(nl,list.map(n=>{const isNew=noticeForMe(n)&&n.at>readAt&&n.by!==S.me;return `<article class="card"><div class="row" style="gap:8px;margin-bottom:4px">${isNew?'<span class="chip r">新着</span>':""}<b class="grow" style="font-size:17px">${esc(n.title)}</b><span class="small muted num">${relTime(n.at)}</span></div>
   <p style="margin:0;white-space:pre-wrap">${esc(n.body)}</p>${n.eid&&S.events.some(e=>e.id===n.eid)?`<button class="btn sm" data-nev="${esc(n.eid)}" style="margin-top:10px">活動を開いて回答する</button>`:""}<div class="row small muted" style="margin-top:10px;gap:8px">${avatar(n.by,"sm")}<span class="grow">${n.auto?"自動のお知らせ":esc(nameOf(n.by))}</span>${S.isAdmin?`<span class="chip ${n.to==="all"?"g":"n"}">${n.to==="all"?"全員":`${n.to.length}人に送信`}</span>`:""}</div></article>`}).join(""));
  $$("[data-nev]",nl).forEach(x=>x.onclick=()=>openEvent(x.dataset.nev));
  if(noticeUnread())markRead("notices")};
 draw();listeners.add(draw);ov.cleanup.push(()=>{listeners.delete(draw);if(S.noticesReady)markRead("notices")});
}

/* ========== home cards ========== */
function quickPanel(){
 const nx=nextEvent(),un=unansweredEvents(),td=sumMin(S.logs.filter(l=>l.date===today())),wp=weekProgress();
 const tEv=upcomingEvents().find(e=>e.date===today()&&myTeam(e.id))||upcomingEvents().find(e=>myTeam(e.id));const mt=mySplitTeam()||(tEv&&myTeam(tEv.id));
 const r=nx&&myRsvp(nx.id);
 const rs=!nx?["予定なし",""]:un.length?["未回答","attn"]:r?[RSVP_L[r.status],r.status==="going"?"good":r.status==="late"?"attn":""]:absentByDefault(nx)?["欠席扱い","attn"]:["—",""];
 return `<div class="qp">
  <button class="qt ${rs[1]}" data-q="rsvp"><span class="qi">${I.cal}</span><div><b>出欠を回答</b><div class="qs sm">${rs[0]}</div></div>${un.length?`<span class="badge">${un.length}</span>`:""}</button>
  <button class="qt ${td?"good":""}" data-q="rec"><span class="qi">${I.rec}</span><div><b>学習を記録</b><div class="qs">今日 ${fmtMin(td)}</div></div></button>
  <button class="qt ${mt?"good":""}" data-q="team"><span class="qi">${I.group}</span><div><b>チーム分け</b><div class="qs ${mt?"":"sm"}">${mt?teamName(mt.id):S.isAdmin?"作る":"まだ"}</div></div></button>
  <button class="qt ${wp.pct>=100?"good":""}" data-q="goal"><span class="qi">${I.flag}</span><div><b>今週の目標</b><div class="qs ${wp.items.length?"":"sm"}">${wp.items.length?wp.pct+"%":"未設定"}</div></div></button></div>`;
}
function bindQuick(root){
 $$("[data-q]",root).forEach(b=>b.onclick=()=>{const q=b.dataset.q;
  if(q==="rsvp"){const u=unansweredEvents()[0]||nextEvent();if(u)openEvent(u.id);else go("plan")}
  else if(q==="rec")go("record");
  else if(q==="team")openTeamSplit();
  else openGoals()});
}
function weekGoalCard(){
 const wp=weekProgress();
 if(!wp.items.length)return `<div class="card"><h2>今週のゴール</h2><p class="muted" style="margin:0">まだ設定されていません。時間・カテゴリ・タスクを決めましょう。</p><button class="btn block" id="hwg" style="margin-top:12px">今週の目標を設定</button></div>`;
 const tasks=(wp.goal&&wp.goal.tasks)||[];
 return `<div class="card"><h2>今週のゴール<span class="sp"></span><button class="btn sm ghost" id="hwg">編集</button></h2><div class="row" style="align-items:flex-end;gap:12px"><span class="pctbig num">${wp.pct}<small style="font-size:18px">%</small></span><span class="muted small grow">${wp.pct>=100?"すべて達成！":`残り${daysLeftInWeek()}日`}</span></div>${goalBars(wp,6)}
  ${tasks.length?`<div style="margin-top:10px">${tasks.slice(0,3).map((t,i)=>`<div class="task ${(t.count||0)>=t.target?"done":""}"><b class="grow" style="font-size:15px">${esc(t.label)}</b><span class="cnt">${t.count||0}/${t.target}${esc(t.unit||"")}</span><button class="btn sm" data-htp="${i}" aria-label="${esc(t.label)}を1つ進める">＋1</button></div>`).join("")}</div>`:""}</div>`;
}

/* ========== 運営ミーティング（運営だけが見る予定。Firestore: staffMeetings/{id}、ルールで運営以外は読めない） ========== */
// 運営ミーティングの表示スイッチ：Firebase のルール（staffMeetings）を貼ってもらってから true にして公開する
let STAFF_MT=false;
let mtUnsub=null;
function syncMeetings(){
 const want=!!(STAFF_MT&&S.db&&S.me&&S.isAdmin&&S.mode!=="cloud");
 if(want&&!mtUnsub){S.meetingsErr=false;
  mtUnsub=S.db.collection("staffMeetings").onSnapshot(s=>{S.meetings=s.docs.map(d=>({id:d.id,...dataOf(d)}));S.meetingsErr=false;changed()},
   ()=>{S.meetings=[];S.meetingsErr=true;changed()})}   // permission error = the Firebase rules are still the old ones
 else if(!want&&mtUnsub)stopMeetings();
}
function stopMeetings(){if(mtUnsub){try{mtUnsub()}catch(e){}mtUnsub=null}S.meetings=[];S.meetingsErr=false}
const mtSort=(a,b)=>((a.date||"")+(a.start||"")).localeCompare((b.date||"")+(b.start||""));
const meetingsOn=d=>S.isAdmin?(S.meetings||[]).filter(m=>m.date===d).sort(mtSort):[];
const upcomingMeetings=()=>S.isAdmin?(S.meetings||[]).filter(m=>m.date>=today()).sort(mtSort):[];
const MT_RULE_HINT=`<div class="card"><p class="small" style="margin:0">⚠️ 運営ミーティングを使うには、Firebase のルールの更新が必要です（運営者向け）</p></div>`;
function mtCard(m){
 return `<div class="card mtcard"><div class="row" style="gap:8px;flex-wrap:wrap"><span class="chip b">運営のみ</span><b class="grow">${esc(m.title||"運営ミーティング")}</b></div>
  <div class="small" style="margin-top:6px"><b>${fmtMD(m.date)}</b> ${esc(m.start||"")}${m.end?`〜${esc(m.end)}`:""}${m.place?` ・ ${esc(m.place)}`:""}</div>
  ${m.memo?`<div class="small muted" style="margin-top:4px;white-space:pre-wrap">${esc(m.memo)}</div>`:""}
  <div class="row" style="margin-top:10px;gap:8px"><span class="small muted grow">${m.by?`${esc(nameOf(m.by))}が登録`:""}</span><button class="btn sm ghost" data-mted="${esc(m.id)}">編集</button></div></div>`;
}
function bindMtCards(root){$$("[data-mted]",root).forEach(b=>b.onclick=()=>meetingForm((S.meetings||[]).find(x=>x.id===b.dataset.mted)))}
function meetingForm(m,date){
 if(!S.isAdmin){toast("運営のみ操作できます");return}
 const isNew=!m;m=m||{title:"運営ミーティング",date:date||today(),start:"20:00",end:"21:00",place:"",memo:""};
 openSheet(`<h3>${isNew?"運営ミーティングを追加":"運営ミーティングを編集"}</h3>
  <p class="small muted" style="margin:0 0 4px">運営メンバーだけに見えます（ほかのメンバーには表示されません）</p>
  <label class="field"><span>タイトル<i>*</i></span><input class="in-t" id="mtt" maxlength="40" value="${esc(m.title)}"></label>
  <label class="field"><span>日付<i>*</i></span><input class="in-t" type="date" id="mtd" value="${esc(m.date)}"></label>
  <div class="two"><label class="field"><span>開始<i>*</i></span><input class="in-t" type="time" id="mts" value="${esc(m.start)}"></label><label class="field"><span>終了</span><input class="in-t" type="time" id="mte" value="${esc(m.end||"")}"></label></div>
  <label class="field"><span>場所・URL</span><input class="in-t" id="mtp" maxlength="120" value="${esc(m.place||"")}" placeholder="例：オンライン（Zoom）"></label>
  <label class="field"><span>メモ・話し合うこと</span><textarea class="in-t" id="mtm" maxlength="500" rows="3">${esc(m.memo||"")}</textarea></label>
  <label class="row small" style="margin-top:6px;font-weight:700;gap:10px;min-height:48px"><input type="checkbox" id="mtn" ${isNew?"checked":""} style="width:24px;height:24px;accent-color:var(--g)">運営メンバーにプッシュ通知で知らせる</label>
  <p class="ferr" id="mterr" role="alert"></p>
  <div class="row" style="margin-top:8px">${isNew?"":`<button class="btn danger" id="mtdel" aria-label="削除">${I.trash.replace('<svg','<svg width="20" height="20"')}</button>`}<button class="btn grow big" id="mtsv">${isNew?"追加する":"変更を保存"}</button></div>`,(sh,close)=>{
  $("#mtsv",sh).onclick=async()=>{
   const d={title:$("#mtt",sh).value.trim(),date:$("#mtd",sh).value,start:$("#mts",sh).value,end:$("#mte",sh).value,place:$("#mtp",sh).value.trim(),memo:$("#mtm",sh).value.trim()};
   const er=$("#mterr",sh);if(!d.title||!d.date||!d.start){er.textContent="タイトル・日付・開始時刻を入れてください";return}
   if(d.end&&d.end<=d.start){er.textContent="終了は開始より後の時刻にしてください";return}
   const id=isNew?"mt_"+rid():m.id,now=Date.now();
   try{await S.db.doc("staffMeetings/"+id).set({...d,by:isNew?S.me:(m.by||S.me),at:isNew?now:(m.at||now),updatedAt:now,updatedBy:S.me})}
   catch(e){er.textContent=S.mode==="firebase"?"保存できませんでした。Firebase のルールの更新が必要かもしれません":"保存できませんでした";return}
   const notify=$("#mtn",sh).checked;close();toast(isNew?"運営ミーティングを追加しました":"変更を保存しました");
   if(notify){const to=activeIds().filter(x=>x!==S.me&&isStaff(x));
    if(to.length)broadcastPush("event",`運営ミーティング${isNew?"":"（変更）"}：${d.title}`,`${fmtMD(d.date)} ${d.start}${d.end?"〜"+d.end:""}${d.place?" ・ "+d.place:""}`,to,"./#plan",true)}};
  const del=$("#mtdel",sh);if(del)del.onclick=()=>{close();setTimeout(()=>confirmDel("この運営ミーティングを削除しますか？",()=>S.db.doc("staffMeetings/"+m.id).delete()),300)};
 });
}
function homeMeeting(){
 if(!STAFF_MT||!S.isAdmin||S.mode==="cloud")return "";if(S.meetingsErr)return MT_RULE_HINT;
 const m=upcomingMeetings()[0];if(!m)return "";
 return `<div class="card"><h2>次の運営ミーティング<span class="sp"></span><button class="btn sm ghost" id="hmt">予定へ</button></h2>${mtCard(m).replace('<div class="card mtcard">','<div class="mtcard">')}</div>`;
}

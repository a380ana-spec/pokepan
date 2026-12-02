/* ========== チーム分け (pick people -> balanced teams on the spot) ==========
   Anyone can pick people and try a split on their own phone. Organizers can publish the result
   (settings/teamsplit, organizer-only by the existing rules): everybody then sees their team on the
   home screen and gets notified. Separate from the automatic teams of an activity (events/{id}/meta/teams). */
const SPLIT_DAYS=3;   // a published split is shown on the home screen for this many days
function splitDoc(){const d=S.teamsplit;return d&&Array.isArray(d.teams)&&d.teams.length&&Date.now()-(d.at||0)<SPLIT_DAYS*864e5?d:null}
function mySplitTeam(){const d=splitDoc();return d?d.teams.find(t=>(t.members||[]).includes(S.me))||null:null}
const lvOf=u=>{const p=S.profiles[u];return p?levelOf(p.current):null};
function avgLv(members){const v=members.map(lvOf).filter(x=>x!=null);return v.length?v.reduce((a,b)=>a+b,0)/v.length:null}
function splitState(){if(!DRAFT.split)DRAFT.split={sel:[],mode:"size",val:4,method:"level",seed:0,result:null,title:"",q:""};return DRAFT.split}
function splitGrid(teams,edit){
 return `<div class="tmg">${teams.map(t=>{const a=avgLv(t.members);return `<div class="tm ${t.members.includes(S.me)?"mine":""}"><h4>${teamName(t.id)}<span class="small muted num" style="font-weight:700">${t.members.length}人${a!=null?` ・ ${cefrOf(a)}`:""}</span></h4>
  ${t.members.map(u=>`<${edit?`button type="button" data-mv2="${u}"`:"div"} class="mem">${avatar(u,"sm")}<span class="grow" style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(nameOf(u))}${u===S.me?"（あなた）":""}<br><small>CEFR ${cefrOf(lvOf(u))}</small></span></${edit?"button":"div"}>`).join("")}</div>`}).join("")}</div>`;
}
function mySplitCard(){
 const d=splitDoc(),t=mySplitTeam();if(!d||!t)return "";
 return `<div class="tmbig" data-split role="button" tabindex="0" style="cursor:pointer"><div class="small" style="font-weight:800;color:var(--g-d)">チーム分け${d.title?"："+esc(d.title):""} ・ ${agoTxt(d.at)}</div><div class="tn">${teamName(t.id)}</div>
  <div class="row" style="flex-wrap:wrap;gap:10px;margin-top:10px">${t.members.map(u=>`<span class="row" style="gap:6px">${avatar(u,"sm")}<span style="font-size:15px;font-weight:700">${esc(nameOf(u))}</span></span>`).join("")}</div></div>`;
}
/* notify when an organizer publishes a split I am in */
function splitWatch(d){
 if(!d||!S.me||d.by===S.me)return;const k="pp-split:"+S.me,seen=+(lsGet(k)||0);if((d.at||0)<=seen)return;lsSet(k,String(d.at||Date.now()));
 const t=(d.teams||[]).find(x=>(x.members||[]).includes(S.me));if(!t||Date.now()-(d.at||0)>SPLIT_DAYS*864e5)return;
 setTimeout(()=>appNotify("team",{icon:"👥",bg:"var(--g-t)",title:`チーム分け：あなたは${teamName(t.id)}`,body:`${d.title?d.title+" ・ ":""}${t.members.filter(u=>u!==S.me).map(nameOf).join("、")}`,onTap:openTeamSplit},"#home"),1200);
}
function openTeamSplit(){
 if(S.overlays.some(o=>!o.closed&&o.split))return;
 const st=splitState();
 const ov=openOverlay("チーム分け",`<div id="tsx"></div>`);ov.split=true;const box=$("#tsx",ov.el);
 const people=()=>activeIds().sort((a,b)=>nameOf(a).localeCompare(nameOf(b),"ja"));
 const teamsFor=n=>{if(n<2)return 0;const cfg={...TEAM_DEFAULT,size:st.mode==="size"?st.val:4,count:st.mode==="count"?st.val:0,minStart:1};return wantCount(n,n,cfg)};
 const listHtml=()=>{const q=st.q.trim(),ids=people().filter(u=>!q||nameOf(u).includes(q));
  return ids.map(u=>`<label class="li" style="cursor:pointer;min-height:56px">${avatar(u,"sm")}<div class="grow" style="min-width:0"><b>${esc(nameOf(u))}${u===S.me?"（あなた）":""}</b><div class="small muted">CEFR ${cefrOf(lvOf(u))} ・ ${esc(scoreTxt(S.profiles[u]&&S.profiles[u].current))}</div></div><input type="checkbox" data-u="${u}" ${st.sel.includes(u)?"checked":""} style="width:26px;height:26px;accent-color:var(--g);flex:none" aria-label="${esc(nameOf(u))}を選ぶ"></label>`).join("")||`<div class="empty">見つかりません</div>`};
 const info=()=>{const n=st.sel.length,k=teamsFor(n);const i=$("#tsinfo",box);if(i)i.textContent=n<2?`${n}人を選択中（2人以上選んでください）`:`${n}人を選択中 → ${k}チーム（1チーム${Math.floor(n/k)===Math.ceil(n/k)?Math.floor(n/k):Math.floor(n/k)+"〜"+Math.ceil(n/k)}人）`;const m=$("#tsmake",box);if(m){m.textContent=`この${n}人でチームを作る`;m.disabled=n<2}};
 const make=reshuffle=>{
  const ids=st.sel.filter(u=>S.profiles[u]&&!S.disabled[u]);if(ids.length<2){toast("2人以上選んでください");return}
  const cfg={...TEAM_DEFAULT,size:st.mode==="size"?st.val:4,count:st.mode==="count"?st.val:0,method:st.method,minStart:1,pins:{},leaders:{},avoid:[]};
  let prev=new Set();
  if(reshuffle&&st.result){prev=pairsOf(st.result);if(cfg.method!=="random")cfg.method="level_norepeat"}       // 組み直す = avoid the pairs just shown
  else if(st.method==="level_norepeat"&&splitDoc())prev=pairsOf(splitDoc().teams);                            // avoid last published split
  if(reshuffle)st.seed++;
  const level={};ids.forEach(u=>level[u]=lvOf(u));
  st.result=genTeams({ids,level,late:{},cfg,prevPairs:prev,seed:"split:"+st.seed});
  SND.ok();vib([20,40,20]);draw();requestAnimationFrame(()=>{const r=$("#tsres",box);if(r)r.scrollIntoView({behavior:"smooth",block:"start"})});
 };
 const draw=()=>{
  const d=splitDoc(),my=mySplitTeam(),ev=nextEvent();
  const going=ev&&EVX.rsvpReady[ev.id]?activeIds().filter(u=>{const r=rsvpOf(ev.id,u);return r&&r.status!=="absent"}):[];
  const evT=upcomingEvents().find(e=>teamsOf(e.id).length);
  const spread=st.result?(()=>{const v=st.result.map(t=>avgLv(t.members)).filter(x=>x!=null);return v.length>1?(Math.max(...v)-Math.min(...v)).toFixed(2):"0"})():"";
  box.innerHTML=`${d?`<div class="card"><h2>公開中のチーム分け<span class="sp"></span><span class="small muted">${agoTxt(d.at)}</span></h2>${d.title?`<p style="margin:-4px 0 10px;font-weight:800">${esc(d.title)}</p>`:""}
    ${my?`<div class="tmbig" style="margin-bottom:12px"><div class="small" style="font-weight:800;color:var(--g-d)">あなたのチーム</div><div class="tn">${teamName(my.id)}</div></div>`:`<p class="small muted" style="margin:0 0 10px">あなたはこのチーム分けに入っていません</p>`}
    ${splitGrid(d.teams,false)}${S.isAdmin?`<button class="btn sm ghost" id="tsclr" style="margin-top:12px">公開を取り消す</button>`:""}</div>`:""}
   ${evT?`<button class="card li" id="tsev" style="padding:14px 16px;text-align:left"><span style="font-size:22px">📅</span><div class="grow"><b>活動のチームを見る</b><div class="small muted">${esc(evT.title)}（${fmtMD(evT.date)}）・ 出欠から自動で作られたチーム</div></div>${I.right.replace('<svg','<svg width="20" height="20"')}</button>`:""}
   <h3 class="sec-t">① メンバーを選ぶ</h3>
   <div class="card"><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" data-pick="all">全員を選ぶ</button><button class="btn sm ghost" data-pick="none">選択をはずす</button>${going.length?`<button class="btn sm ghost" data-pick="ev">${esc(ev.title)}の出席者（${going.length}人）</button>`:""}${d?`<button class="btn sm ghost" data-pick="last">前回と同じ人</button>`:""}</div>
    <input class="in-t" id="tsq" placeholder="名前で探す" value="${esc(st.q)}" style="margin-top:12px" autocomplete="off">
    <div class="list" id="tslist" style="margin-top:6px">${listHtml()}</div></div>
   <h3 class="sec-t">② 分け方を決める</h3>
   <div class="card"><div class="seg" id="tsmode"><span class="ind"></span><button data-v="size">1チームの人数</button><button data-v="count">チーム数</button></div>
    <div class="stepper" style="margin-top:12px"><button type="button" data-sd="-1" aria-label="減らす">−</button><b class="num" id="tsval">${st.mode==="size"?`${st.val}人`:`${st.val}チーム`}</b><button type="button" data-sd="1" aria-label="増やす">＋</button></div>
    <label class="field"><span>分け方</span><select class="in-t" id="tsmeth"><option value="level">レベルが均等になるように</option><option value="level_norepeat">レベル均等＋前回の公開と同じ組み合わせを避ける</option><option value="random">ランダム</option></select></label>
    <p class="small muted" id="tsinfo" style="margin:12px 2px 0"></p>
    <button class="btn block big" id="tsmake" style="margin-top:10px"></button></div>
   ${st.result?`<div id="tsres"><h3 class="sec-t">③ 結果</h3><div class="card">${splitGrid(st.result,true)}
    <p class="small muted" style="margin:10px 2px 0">平均レベル（CEFR換算）の差：${spread} ・ メンバーをタップすると別のチームに移せます</p>
    <button class="btn block ghost" id="tsre" style="margin-top:12px">組み直す（別の組み合わせ）</button>
    ${S.isAdmin?`<label class="field"><span>タイトル（任意）</span><input class="in-t" id="tstitle" maxlength="30" placeholder="例：12/5 の練習" value="${esc(st.title)}"></label><button class="btn block big" id="tspub" style="margin-top:12px">みんなに公開する</button><p class="small muted" style="margin:6px 2px 0">公開すると、選んだ人のホームに「あなたのチーム」が表示され、通知が届きます</p>`:`<p class="small muted" style="margin:10px 2px 0">この結果はあなたの画面だけに表示されています。みんなに公開できるのは運営だけです</p>`}</div></div>`:""}`;
  bind();info();
  const seg=$("#tsmode",box),ind=$(".ind",seg);$$("button",seg).forEach(b=>b.classList.toggle("on",b.dataset.v===st.mode));requestAnimationFrame(()=>{const b=$("button.on",seg);if(b){ind.style.left=b.offsetLeft+"px";ind.style.width=b.offsetWidth+"px"}});
  $("#tsmeth",box).value=st.method;
 };
 const bindList=()=>$$("#tslist [data-u]",box).forEach(c=>c.onchange=()=>{const u=c.dataset.u;st.sel=c.checked?[...new Set([...st.sel,u])]:st.sel.filter(x=>x!==u);vib(6);info()});
 const bind=()=>{
  bindList();
  $("#tsq",box).oninput=e=>{st.q=e.target.value;$("#tslist",box).innerHTML=listHtml();bindList()};
  $$("[data-pick]",box).forEach(b=>b.onclick=()=>{const k=b.dataset.pick,ev=nextEvent();
   if(k==="all")st.sel=activeIds();else if(k==="none")st.sel=[];
   else if(k==="ev"&&ev)st.sel=activeIds().filter(u=>{const r=rsvpOf(ev.id,u);return r&&r.status!=="absent"});
   else if(k==="last"&&splitDoc())st.sel=splitDoc().teams.flatMap(t=>t.members).filter(u=>S.profiles[u]&&!S.disabled[u]);
   $("#tslist",box).innerHTML=listHtml();bindList();info();vib(8)});
  $$("#tsmode button",box).forEach(b=>b.onclick=()=>{st.mode=b.dataset.v;st.val=st.mode==="size"?4:Math.max(2,Math.min(26,Math.round((st.sel.length||8)/4)));draw()});
  $$("[data-sd]",box).forEach(b=>b.onclick=()=>{st.val=Math.max(st.mode==="size"?2:2,Math.min(st.mode==="size"?12:26,st.val+ +b.dataset.sd));$("#tsval",box).textContent=st.mode==="size"?`${st.val}人`:`${st.val}チーム`;vib(6);info()});
  $("#tsmeth",box).onchange=e=>{st.method=e.target.value};
  $("#tsmake",box).onclick=()=>make(false);
  const re=$("#tsre",box);if(re)re.onclick=()=>make(true);
  const tt=$("#tstitle",box);if(tt)tt.oninput=e=>{st.title=e.target.value};
  $$("[data-mv2]",box).forEach(b=>b.onclick=()=>moveSheet(b.dataset.mv2));
  const ev=$("#tsev",box);if(ev)ev.onclick=()=>{const e=upcomingEvents().find(x=>teamsOf(x.id).length);if(e)openEvent(e.id)};
  const clr=$("#tsclr",box);if(clr)clr.onclick=()=>confirmDel("公開中のチーム分けを取り消しますか？みんなのホームから消えます",()=>S.db.doc("settings/teamsplit").delete().then(()=>toast("公開を取り消しました")),"取り消す");
  const pub=$("#tspub",box);if(pub)pub.onclick=()=>{const go2=()=>publish();if(splitDoc())confirmDel("いま公開中のチーム分けを、この結果に置き換えますか？",go2,"置き換える");else go2()};
 };
 const moveSheet=u=>{
  const cur=st.result.find(t=>t.members.includes(u));
  openSheet(`<div class="row" style="gap:12px">${avatar(u)}<div class="grow"><h3>${esc(nameOf(u))}</h3><div class="small muted">いま：${cur?teamName(cur.id):"なし"} ・ CEFR ${cefrOf(lvOf(u))}</div></div></div>
   <div class="field"><span>移動先</span><div class="checks">${st.result.map(t=>`<button class="ck ${cur&&cur.id===t.id?"on":""}" data-to="${t.id}">${teamName(t.id)}（${t.members.length}人）</button>`).join("")}</div></div>
   <button class="btn block ghost" id="mvout" style="margin-top:14px">この人をチーム分けから外す</button>`,(sh,close)=>{
   $$("[data-to]",sh).forEach(b=>b.onclick=()=>{close();st.result=st.result.map(t=>({...t,members:t.members.filter(x=>x!==u)}));st.result.find(t=>t.id===b.dataset.to).members.push(u);vib(10);draw()});
   $("#mvout",sh).onclick=()=>{close();st.result=st.result.map(t=>({...t,members:t.members.filter(x=>x!==u)})).filter(t=>t.members.length);st.sel=st.sel.filter(x=>x!==u);draw()};
  });
 };
 const publish=async()=>{
  const title=String(st.title||"").trim().slice(0,30),doc={title,teams:st.result.filter(t=>t.members.length).map(t=>({id:t.id,members:t.members.slice()})),at:Date.now(),by:S.me,method:st.method};
  try{await S.db.doc("settings/teamsplit").set(doc);SND.success();confetti();toast("チーム分けをみんなに公開しました");
   if(PUSH.server&&lsGet("ec-admin-token"))doc.teams.forEach(t=>broadcastPush("team",`チーム分け：あなたは${teamName(t.id)}`,`${title?title+" ・ ":""}${t.members.map(nameOf).join("、")}`,t.members.filter(u=>u!==S.me),"./#home",true));
   st.result=null;draw();box.parentElement.scrollTo({top:0,behavior:"smooth"})}
  catch(err){dbErr(err);toast(err&&(err.code==="permission-denied"||err.code==="invalid_argument")?"公開できるのは運営だけです":"公開できませんでした。通信状況を確認してください")}
 };
 draw();
 // redraw only when what this screen shows really changed (not on every presence/activity update)
 const sig=()=>[(S.teamsplit||{}).at||0,Object.keys(S.profiles).length,Object.keys(S.disabled).length,S.isAdmin,upcomingEvents().filter(e=>teamsOf(e.id).length).length].join("|");let last=sig();
 const live=()=>{const s2=sig();if(s2===last)return;last=s2;if(box.contains(document.activeElement)&&document.activeElement.matches("input,select"))return;const y=box.parentElement.scrollTop;draw();box.parentElement.scrollTop=y};
 listeners.add(live);ov.cleanup.push(()=>listeners.delete(live));
}

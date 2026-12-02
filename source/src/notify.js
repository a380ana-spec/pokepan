/* ========== notifications hub ==========
   Three ways a notification reaches someone:
   1) in-app   : banner + OS notification while the app is open (also in a background tab)       -> nudges()
   2) self-push: pushes this device schedules for itself on the push server (/api/push/schedule)   -> planNotifications()
                 (rsvp reminders, "you are now counted absent", "starting soon", weekly goal, exam day)
   3) relay    : an organizer's device writes notices (inbox) and sends pushes to other members,
                 claimed once per event in Firestore so several organizer devices never send twice -> adminRelay() */
const NCAT=[
 ["notice","お知らせ","運営からのお知らせ",true],
 ["event","活動予定","活動の登録・変更・中止",true],
 ["rsvp","出欠のリマインド","締め切り前の回答のお願い・未回答で欠席扱いになったとき",true],
 ["soon","活動の前のお知らせ","開始の2〜3時間前に、時間・場所・あなたのチームを",true],
 ["team","チーム","チームの決定・変更・リーダーになったとき",true],
 ["chat","チャット","新しいメッセージ",true],
 ["goal","今週の目標","週のはじめ・ペースが遅れているとき・達成したとき・連続記録が途切れそうなとき",true],
 ["exam","受験日","受験日の30・7・1日前と、受験後の結果の記録",true],
 ["member","新しいメンバー","サークルに新しい人が参加したとき",true],
 ["study","メンバーの勉強開始","誰かが勉強を始めたとき",true],
 ["game","ゲームの募集","誰かがゲームの部屋を作ったとき",true],
 ["timer","タイマー終了","画面いっぱいの表示とアラーム",true],
 ["reminder","毎日の学習リマインダー","今日まだ記録がないとき（指定の時刻）",false],
 ["staff","運営向け","直前の出欠変更・締め切り時の集計（運営のみ）",true,"admin"]
];
const nOn=k=>PUSH.prefs[k]!==false&&!(k==="reminder"&&PUSH.prefs.reminder!==true);
const nOnce=k=>{const key=`pp-n:${S.me}:${k}`;if(lsGet(key))return false;lsSet(key,String(Date.now()));return true};
/* keep scheduled pushes between 8:00 and 22:00 (JST); never later than `latest` */
function niceTime(ms,latest=Infinity){
 const d=jd(ms),h=d.getUTCHours(),day=ymd(d);if(h>=8&&h<22)return ms;
 let t=h<8?jstMs(day,"08:00"):jstMs(day,"21:30");
 if(t>latest)t=jstMs(addDays(day,-1),"21:30");
 return t;
}
/* for "after X" messages: a night-time moment moves to the next 8:00, unless that is too late */
function niceAfter(ms,latest=Infinity){const d=jd(ms),h=d.getUTCHours(),day=ymd(d);if(h>=8&&h<22)return ms;const t=jstMs(h<8?day:addDays(day,1),"08:00");return t<latest?t:ms}
const evWhen=e=>`${fmtMD(e.date)} ${e.start||""}${e.end?"–"+e.end:""}${e.place?" ・ "+e.place:""}`;
const dlTxt=e=>{const dl=evDeadline(e);return `${fmtMD(ymd(jd(dl))).replace(/（.）/,"")} ${fmtHM(dl)}`};

/* ---------- 2) pushes this device schedules for itself ---------- */
const SCHED={get(){try{return JSON.parse(lsGet("pp-sched:"+S.me)||"{}")}catch(e){return {}}},set(o){lsSet("pp-sched:"+S.me,JSON.stringify(o))}};
function unschedPush(tag){const o=SCHED.get();if(!o[tag])return;delete o[tag];SCHED.set(o);if(PUSH.sub)pushApi("/cancel",{endpoint:PUSH.sub.endpoint,tag}).catch(()=>{})}
function schedPush(tag,w){
 const o=SCHED.get(),cur=o[tag];if(cur&&cur.at===w.at&&cur.title===w.title&&cur.body===w.body)return;
 const go2=()=>pushApi("/schedule",{endpoint:PUSH.sub.endpoint,at:w.at,tag,title:w.title,body:w.body,url:w.url,category:w.cat}).catch(()=>{});
 o[tag]={at:w.at,cat:w.cat,title:w.title,body:w.body};SCHED.set(o);
 if(cur)pushApi("/cancel",{endpoint:PUSH.sub.endpoint,tag}).then(go2,go2);else go2();
}
let planT=null;function planSoon(){clearTimeout(planT);planT=setTimeout(()=>{try{planNotifications()}catch(e){console.warn(e)}},1500)}
function desiredPushes(now=Date.now()){
 const want={},seen=new Set(),p=myProfile();
 const add=(tag,cat,at,title,body,url)=>{if(!nOn(cat)||!(at>now+60e3))return;want[tag]={cat,at:Math.round(at/6e4)*6e4,title,body,url:url||"./#home"}};
 upcomingEvents().filter(e=>evStart(e)-now<21*864e5).forEach(e=>{
  if(!EVX.rsvpReady[e.id])return;seen.add(e.id);
  const r=myRsvp(e.id),dl=evDeadline(e),st=evStart(e),url="./#ev="+e.id;
  if(!r&&now<dl){
   const a1=niceTime(dl-24*36e5,dl-60*6e4),a2=niceTime(dl-2*36e5,dl-10*6e4);
   if(a1<a2-36e5)add(`ev_${e.id}_r24`,"rsvp",a1,`出欠の回答をお願いします：${e.title}`,`${evWhen(e)}\n締め切り ${dlTxt(e)}（回答がないと欠席扱い）`,url);
   add(`ev_${e.id}_r2`,"rsvp",a2,`回答の締め切りが近づいています：${e.title}`,`締め切り ${dlTxt(e)}。回答がないと欠席扱いになります`,url);
   add(`ev_${e.id}_cl`,"rsvp",niceAfter(dl+5*6e4,st-30*6e4),`欠席扱いになりました：${e.title}`,`回答がなかったため欠席扱いです。参加できる場合はアプリで「出席」か「遅刻」を押してください`,url);
  }
  if(r&&r.status!=="absent"){const mt=myTeam(e.id);
   add(`ev_${e.id}_soon`,"soon",niceTime(st-2*36e5,st-30*6e4),`まもなく活動です：${e.title}`,`${e.start||""}〜 ${e.place||""}${mt?` ・ あなたは${teamName(mt.id)}（変わる場合があります）`:" ・ チームはアプリで確認"}`,url)}
 });
 // weekly goals
 const ws=weekStartYmd(),nextMon=addDays(ws,7),wp=weekProgress();
 add(`wk_${nextMon}_mon`,"goal",jstMs(nextMon,"09:00"),"新しい週がはじまりました","先週の結果を見ながら、今週の目標を決めましょう（ワンタップで先週と同じ目標にできます）","./#home");
 if(wp.items.length&&wp.pct<100){
  if(wp.pct<50)add(`wk_${ws}_thu`,"goal",jstMs(addDays(ws,3),"20:00"),"週の後半です","今週の目標の進み具合を確認して、残りの予定を立てましょう","./#home");
  add(`wk_${ws}_sun`,"goal",jstMs(addDays(ws,6),"19:00"),"今週の目標は今日まで","アプリで達成率を確認して、あと少しがんばりましょう","./#home");
 }
 // exam day
 if(p&&p.examDate){const ex=p.examDate,tg=scoreTxt(p.target);
  [[30,"09:00"],[7,"09:00"],[1,"20:00"]].forEach(([n,hm])=>add(`ex_${ex}_${n}`,"exam",jstMs(addDays(ex,-n),hm),n===1?"明日は受験日です":`受験まであと${n}日`,n===1?`${tg}。体調を整えて、がんばってください`:`目標：${tg}。今週の目標で学習時間を確保しましょう`,"./#home"));
  if(!(p.scoreHistory||[]).some(h=>h.date>=ex))add(`ex_${ex}_after`,"exam",jstMs(addDays(ex,1),"19:00"),"受験おつかれさまでした","結果が出たら、目標スコアの画面で記録しましょう","./#home");
 }
 return {want,seen};
}
function planNotifications(){
 if(!S.shellMounted||!PUSH.sub)return;
 const {want,seen}=desiredPushes(),cur=SCHED.get(),ids=new Set(S.events.map(e=>e.id)),now=Date.now();
 Object.keys(cur).forEach(tag=>{if(want[tag])return;const m=tag.match(/^ev_(.+)_(r24|r2|cl|soon)$/);
  if(cur[tag].at<now){const o=SCHED.get();delete o[tag];SCHED.set(o);return}
  if(!m||seen.has(m[1])||!ids.has(m[1]))unschedPush(tag)});
 Object.entries(want).forEach(([tag,w])=>schedPush(tag,w));
}

/* ---------- 1) in-app notifications when something needs attention ---------- */
let nudgeT=null;function nudgeSoon(){clearTimeout(nudgeT);nudgeT=setTimeout(notifyTick,2500)}
function notifyTick(){if(!S.shellMounted)return;try{nudges()}catch(e){console.warn(e)}planSoon();adminRelay().catch(e=>console.warn("relay",e))}
function nudges(){
 if(!S.logsReady||!S.eventsReady||$(".tut"))return;const now=Date.now();
 upcomingEvents().forEach(e=>{
  if(!EVX.rsvpReady[e.id])return;const r=myRsvp(e.id),dl=evDeadline(e),st=evStart(e),tap=()=>openEvent(e.id),url="#ev="+e.id;
  if(!r&&now<dl&&dl-now<36*36e5&&nOnce("r:"+e.id))appNotify("rsvp",{icon:"📅",bg:"var(--late-t)",title:`出欠の回答をお願いします：${e.title}`,body:`${evWhen(e)} ・ 締め切り ${dlTxt(e)}（回答がないと欠席扱い）`,onTap:tap,ms:7000,skip:()=>!!myRsvp(e.id)},url);
  else if(!r&&now>=dl&&now<st&&nOnce("cl:"+e.id))appNotify("rsvp",{icon:"✕",bg:"var(--ng-t)",title:`欠席扱いになりました：${e.title}`,body:"回答がなかったため欠席扱いです。参加できる場合はタップして回答してください",onTap:tap,ms:7000,skip:()=>!!myRsvp(e.id)},url);
  if(r&&r.status!=="absent"&&now<st&&st-now<3*36e5&&nOnce("soon:"+e.id)){const mt=myTeam(e.id);
   appNotify("soon",{icon:"🔔",bg:"var(--g-t)",title:`まもなく活動です：${e.title}`,body:`${e.start||""}〜 ${e.place||""}${mt?` ・ あなたは${teamName(mt.id)}${mt.leader===S.me?"（リーダー）":""}`:""}${r.status==="late"&&r.eta?` ・ ${r.eta}到着予定で回答済み`:""}`,onTap:tap,ms:7000},url)}
  const mt=myTeam(e.id);if(mt&&mt.leader===S.me&&nOnce(`lead:${e.id}:${mt.id}`))appNotify("team",{icon:"👑",bg:"var(--g-t)",title:`あなたが${teamName(mt.id)}のリーダーになりました`,body:`${e.title}（${fmtMD(e.date)}）`,onTap:tap},url);
  if(S.isAdmin&&now>=dl&&now<st&&nOnce("sum:"+e.id)){const c=rsvpCounts(e.id);appNotify("staff",{icon:"📋",bg:"var(--blue-t)",title:`回答を締め切りました：${e.title}`,body:`出席${c.going} ・ 遅刻${c.late} ・ 欠席${c.absent}${c.none?` ・ 未回答${c.none}（欠席扱い）`:""}`,onTap:tap,ms:7000},url)}
 });
 // weekly goal: behind pace (Thu-Sun, once a day) / everything achieved
 const wp=weekProgress();
 if(wp.items.length){
  const di=(parseYmd(today()).getUTCDay()+6)%7,expect=Math.round((di+1)/7*100);
  if(wp.pct>=100&&nOnce("wdone:"+wp.week)){confetti();appNotify("goal",{icon:"🏆",bg:"var(--g-t)",title:"今週の目標をすべて達成しました",body:"おめでとうございます！来週の目標も決めておきましょう",tone:"success",onTap:()=>openGoals()})}
  else if(di>=3&&wp.pct<expect-20&&jd().getUTCHours()>=12&&nOnce("pace:"+today())){const tot=wp.items.find(x=>x.type==="total"),left=tot?Math.max(0,tot.target-tot.done):0,days=7-di;
   appNotify("goal",{icon:"🎯",bg:"var(--or-t)",title:`今週の目標 ${wp.pct}%`,body:left?`合計時間はあと${fmtMin(left)}（1日あたり約${fmtMin(Math.ceil(left/days/5)*5)}）`:"残りの項目を確認しましょう",onTap:()=>openGoals()})}
 }
 // streak about to break (after 20:00)
 const sk=streakInfo();if(sk.n>=2&&!sk.todayDone&&jd().getUTCHours()>=20&&nOnce("streak:"+today()))appNotify("goal",{icon:"🔥",bg:"var(--or-t)",title:`${sk.n}日連続の記録が途切れそうです`,body:"5分でも記録すると連続日数が続きます",onTap:()=>go("record")});
 // exam day
 const p=myProfile();if(p&&p.examDate){const days=Math.round((parseYmd(p.examDate)-parseYmd(today()))/864e5);
  if([30,14,7,3,1,0].includes(days)&&nOnce(`ex:${p.examDate}:${days}`))appNotify("exam",{icon:"🎯",bg:"var(--blue-t)",title:days===0?"今日は受験日です":days===1?"明日は受験日です":`受験まであと${days}日`,body:`目標：${scoreTxt(p.target)}`,onTap:openTargetScore});
  if(days<0&&days>=-21&&!(p.scoreHistory||[]).some(h=>h.date>=p.examDate)&&nOnce("exr:"+p.examDate))appNotify("exam",{icon:"📈",bg:"var(--blue-t)",title:"受験おつかれさまでした",body:"結果が出たら記録しましょう。スコアの推移がグラフで見られます",onTap:openTargetScore});
 }
 // circle-wide team goal is ending soon
 const t=S.team,tp=teamProgress();if(t&&tp&&tp.active&&tp.pct<100){const left=Math.round((parseYmd(t.end)-parseYmd(today()))/864e5);if(left<=2&&nOnce(`tg:${t.id||t.updatedAt}:${left}`))appNotify("goal",{icon:"🏁",bg:"var(--g-t)",title:`チーム目標の終了まであと${left?left+"日":"今日だけ"}`,body:`${t.title}：${tp.pct}%（${fmtMin(tp.sum)} / ${fmtMin(t.minutes)}）`,onTap:()=>go("home")})}
}
listeners.add(()=>{if(S.shellMounted)nudgeSoon()});

/* ---------- 3) relay: organizer devices notify everybody (claimed once per event) ---------- */
let relayBusy=false;
async function adminRelay(){
 if(!S.isAdmin||relayBusy||!S.eventsReady)return;relayBusy=true;
 try{const now=Date.now();
  for(const e of upcomingEvents()){
   if(!EVX.rsvpReady[e.id])continue;const dl=evDeadline(e),st=evStart(e),keys=[];
   if(now>=dl-24*36e5&&now<dl-3*36e5)keys.push("r24");else if(now>=dl-3*36e5&&now<dl)keys.push("r3");else if(now>=dl&&now<st)keys.push("closed");
   if(now>=st-3*36e5&&now<st)keys.push("soon");
   for(const k of keys){const lk=`pp-relay:${e.id}:${k}`;if(lsGet(lk))continue;const ok=await claimRelay(e.id,k);lsSet(lk,"1");if(ok)await sendRelay(e,k)}
  }
 }finally{relayBusy=false}
}
async function claimRelay(eid,k,extra){
 const ref=S.db.doc(`events/${eid}/meta/notify`);
 try{return await txRun(async tx=>{const sn=await tx.get(ref);const d=sn.exists?dataOf(sn):{};const sent={...(d.sent||{})};
  if(sent[k]&&(!extra||sent[k]>=extra))return false;sent[k]=extra||Date.now();
  if(k==="r3"&&!sent.r24)sent.r24=-1;if(k==="closed"){if(!sent.r24)sent.r24=-1;if(!sent.r3)sent.r3=-1}   // never send stale reminders
  tx.set(ref,{sent,updatedBy:S.me,updatedAt:Date.now()});return true})}
 catch(err){console.warn("claim",err);return false}
}
async function sendRelay(e,k){
 const ids=activeIds(),url="./#ev="+e.id,un=ids.filter(u=>!rsvpOf(e.id,u)),at=Date.now();
 const note=(title,body,to)=>S.db.collection("notices").add({title,body,to,by:S.me,at,kind:"rsvp",eid:e.id,auto:true}).catch(dbErr);
 if(k==="r24"&&un.length){const t=`出欠の回答をお願いします：${e.title}`,b=`${evWhen(e)}\n締め切り：${dlTxt(e)}\n締め切りまでに回答がない場合は欠席扱いになります`;await note(t,b,un);broadcastPush("rsvp",t,b,un,url,true)}
 if(k==="r3"&&un.length)broadcastPush("rsvp",`回答の締め切りまであと3時間：${e.title}`,`締め切り ${dlTxt(e)}。回答がないと欠席扱いになります`,un,url,true);
 if(k==="closed"&&un.length){const t=`欠席扱いになりました：${e.title}`,b=`${evWhen(e)}\n締め切りまでに回答がなかったため、欠席扱いにしました。\n参加できる場合は、アプリで「出席」か「遅刻」を押してください（チームに追加されます）`;await note(t,b,un);broadcastPush("rsvp",t,b,un,url,true)}
 if(k==="soon"){const ts=teamsOf(e.id),going=ids.filter(u=>{const r=rsvpOf(e.id,u);return r&&r.status!=="absent"});
  const seated=new Set();ts.forEach(t=>{const to=t.members.filter(u=>going.includes(u));to.forEach(u=>seated.add(u));if(to.length)broadcastPush("soon",`まもなく活動です：${e.title}`,`${e.start}〜 ${e.place||""} ・ あなたは${teamName(t.id)}${t.leader?`（リーダー：${nameOf(t.leader)}）`:""}`,to,url,true)});
  const rest=going.filter(u=>!seated.has(u));if(rest.length)broadcastPush("soon",`まもなく活動です：${e.title}`,`${e.start}〜 ${e.place||""}`,rest,url,true)}
}
/* organizer devices also push "直前の変更" to the other organizers */
async function relayLateChange(eid,uid,r){
 if(!S.isAdmin||!PUSH.server||!lsGet("ec-admin-token"))return;
 const admins=await adminUids();if(!admins.length)return;
 if(!(await claimRelay(eid,"late_"+uid,r.at)))return;const e=S.events.find(x=>x.id===eid);
 broadcastPush("staff",`直前の変更：${nameOf(uid)}さんが「${RSVP_L[r.status]}」`,e?`${e.title}（${fmtMD(e.date)}）${r.eta?` ・ ${r.eta}到着予定`:""}${r.reason?` ・ ${r.reason}`:""}`:"",admins,"./#ev="+eid,true);
}
async function adminUids(){
 const mails=new Set([...FOUNDERS,...(S.adminEmails||[])]);
 if(S.mode==="firebase"&&!S.emailMap){S.emailMap={};await Promise.all(Object.keys(S.profiles).map(async id=>{try{const sn=await S.db.doc("emails/"+id).get();if(sn.exists)S.emailMap[id]=dataOf(sn).email}catch(e){}}))}
 return Object.keys(S.profiles).filter(id=>id!==S.me&&(mails.has(String((S.emailMap||{})[id]||"").toLowerCase())||(S.adminUids||[]).includes(id)));
}
/* new members */
let knownProfiles=null;
function memberWatch(){
 if(!S.profilesReady)return;const ids=Object.keys(S.profiles);
 if(!knownProfiles){knownProfiles=new Set(ids);return}
 ids.filter(id=>!knownProfiles.has(id)&&id!==S.me).forEach(id=>{const p=S.profiles[id];if(S.shellMounted&&p&&Date.now()-(p.createdAt||0)<36e5)appNotify("member",{iconHtml:avatar(id),title:`${p.name}さんがサークルに参加しました`,body:[p.university,p.grade].filter(Boolean).join(" ")+" ・ タップしてプロフィールを見る",onTap:()=>memberSheet(id)})});
 knownProfiles=new Set(ids);
}

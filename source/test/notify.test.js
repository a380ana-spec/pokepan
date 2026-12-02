// Demo-mode checks for "unanswered = absent" and the notification features.
// The push server is stubbed (pushApi is replaced) so we can see exactly what would be sent to whom.
const {chromium}=require("playwright");const fs=require("fs");
const OUT=process.env.OUT||"/tmp";const URL0="http://localhost:8080/index.html?dev=1";
const results=[];const ok=(c,m,x="")=>{results.push([c?"PASS":"FAIL",m,x]);console.log((c?"PASS ":"FAIL ")+m+(x?" — "+x:""))};
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:844}});const p=await ctx.newPage();
 const errs=[];p.on("pageerror",e=>errs.push(e.message));
 const closeOv=async()=>{for(let i=0;i<6;i++){const o=await p.$(".overlay.show [data-close]");if(!o)break;await o.click();await p.waitForTimeout(450)}};
 await p.goto(URL0);await p.waitForTimeout(400);await p.evaluate(()=>localStorage.setItem("ec-mode","demo"));await p.reload();await p.waitForTimeout(500);
 await p.click('#aseg button[data-m="signup"]');await p.fill("#ae","admin@example.com");await p.fill("#ap","password123");await p.fill("#ac","password123");await p.click("#ago");await p.waitForTimeout(700);
 await p.fill("#pf-name","運営 花子");await p.fill("#pf-bio","-");await p.fill("#pf-uni","U");await p.fill("#pf-fac","F");await p.selectOption("#pf-grade","3年");
 await p.selectOption("#cur-exam","TOEIC");await p.fill("#cur-val","700");await p.selectOption("#tgt-exam","TOEIC");await p.fill("#tgt-val","850");await p.click("#pf-save");await p.waitForTimeout(1300);
 await p.click("#tskip");await p.waitForTimeout(2300);await closeOv();
 // capture banners, pushes and schedules
 await p.evaluate(()=>{window.__B=[];const ob=banner;window.banner=o=>{__B.push(o.title+" | "+(o.body||""));ob(o)};
  window.__P=[];window.pushApi=async(path,body)=>{__P.push({path,...body});return {ok:true,sent:1}};PUSH.server=true;PUSH.sub={endpoint:"ep-admin"};lsSet("ec-admin-token","t")});
 // members + two activities relative to "now"
 const ids=await p.evaluate(async()=>{
  const lv=[350,450,500,550,600,650,700,750,800,850,900];for(let i=0;i<11;i++)await S.db.doc("profiles/m"+i).set({id:"m"+i,name:"メンバー"+(i+1),bio:"-",university:"U",faculty:"F",grade:"1年",current:{exam:"TOEIC",value:String(lv[i])},target:{exam:"TOEIC",value:"900"},totalMinutes:0,createdAt:Date.now()-864e5});
  const at=ms=>{const d=jd(Math.round(ms/3e5)*3e5);return {date:ymd(d),start:`${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`}};
  const mk=async(id,title,startMs)=>{const a=at(startMs),e2=at(startMs+2*36e5);const ev={title,...a,end:e2.date===a.date?e2.start:"23:55",place:"201",status:"confirmed",note:"",deadlineH:3,overnight:false};await S.db.doc("events/"+id).set(ev);
   await S.db.doc(`events/${id}/meta/teams`).set({version:0,generated:false,locked:false,cfg:{...TEAM_DEFAULT},teams:[],att:{},history:[],deadlineAt:evDeadline(ev)})};
  await mk("evR24","来週の準備会",Date.now()+13*36e5);      // deadline in 10h  -> "24h before deadline" window
  await mk("evCl","今日の定例",Date.now()+2*36e5);           // deadline passed  -> "counted absent" + "starting soon"
  for(let i=0;i<6;i++)await S.db.doc(`events/evCl/rsvp/m${i}`).set({status:"going",eta:null,reason:"",at:Date.now(),changedLate:false});
  await S.db.doc(`events/evCl/rsvp/${S.me}`).set({status:"going",eta:null,reason:"",at:Date.now(),changedLate:false});
  return {me:S.me}});
 await p.waitForTimeout(1500);
 // ---- unanswered = absent ----
 ok(await p.evaluate(()=>TEAM_DEFAULT.unanswered==="exclude"),"default setting: unanswered people are treated as absent");
 await p.evaluate(()=>generateTeams("evCl"));await p.waitForTimeout(800);
 const seated=await p.evaluate(()=>teamsOf("evCl").flatMap(t=>t.members));
 ok(seated.length===7&&!seated.some(u=>/^m([6-9]|10)$/.test(u)),"teams contain only 出席/遅刻 (5 unanswered left out)",`${seated.length} seated`);
 // ---- organizer relay: notices + pushes, sent once ----
 await p.evaluate(()=>{__B.length=0;__P.length=0});
 await p.evaluate(()=>adminRelay());await p.waitForTimeout(800);
 const rel=await p.evaluate(()=>({notices:S.notices.filter(n=>n.auto).map(n=>({t:n.title,to:n.to.length,eid:n.eid})),sends:__P.filter(x=>x.path==="/send").map(x=>({c:x.category,t:x.title,to:x.to&&x.to.length,b:x.body}))}));
 const n24=rel.notices.find(n=>n.eid==="evR24"),ncl=rel.notices.find(n=>n.eid==="evCl");
 ok(n24&&/回答をお願いします/.test(n24.t)&&n24.to===12,"24h before the deadline: notice to everyone who has not answered",JSON.stringify(n24));
 ok(ncl&&/欠席扱いになりました/.test(ncl.t)&&ncl.to===5,"after the deadline: '欠席扱いになりました' to the 5 unanswered",JSON.stringify(ncl));
 const soon=rel.sends.filter(x=>x.c==="soon");
 ok(soon.length>=2&&soon.every(x=>/あなたは.チーム/.test(x.b))&&soon.reduce((a,x)=>a+x.to,0)===7,"starting soon: push per team with the team name to the 7 attendees",JSON.stringify(soon.map(x=>x.to+" "+x.b.slice(0,30))));
 ok(rel.sends.some(x=>x.c==="rsvp"&&x.to===12)&&rel.sends.some(x=>x.c==="rsvp"&&x.to===5),"pushes go out together with the notices");
 await p.evaluate(()=>{Object.keys(localStorage).filter(k=>k.startsWith("pp-relay:")).forEach(k=>localStorage.removeItem(k))}); // another organizer device
 const before=rel.notices.length;await p.evaluate(()=>adminRelay());await p.waitForTimeout(600);
 const after=await p.evaluate(()=>S.notices.filter(n=>n.auto).length);
 ok(after===before,"a second organizer device does not send the same reminders again (claimed in Firestore)",`${before} -> ${after}`);
 // ---- in-app notifications on this device ----
 await p.evaluate(()=>{Object.keys(localStorage).filter(k=>k.startsWith("pp-n:")).forEach(k=>localStorage.removeItem(k));__B.length=0;nudges()});await p.waitForTimeout(300);
 let B=await p.evaluate(()=>__B.slice());
 ok(B.some(x=>/^まもなく活動です：今日の定例.*あなたは.チーム/.test(x)),"in-app: 'まもなく活動です' with my team",B.find(x=>/まもなく/.test(x))||"");
 ok(B.some(x=>/^回答を締め切りました：今日の定例.*未回答5（欠席扱い）/.test(x)),"in-app (organizer): deadline summary with 未回答→欠席扱い",B.find(x=>/締め切りました/.test(x))||"");
 ok(B.some(x=>/^出欠の回答をお願いします：来週の準備会.*欠席扱い/.test(x)),"in-app: answer request before the deadline");
 await p.evaluate(()=>{__B.length=0;nudges()});ok((await p.evaluate(()=>__B.length))===0,"in-app notifications are shown only once");
 // member view (m7 has not answered evCl)
 const mv=await p.evaluate(async()=>{const me=S.me;S.me="m7";__B.length=0;try{nudges();go("plan");await new Promise(r=>setTimeout(r,600));openEvent("evCl");await new Promise(r=>setTimeout(r,700));
   return {b:__B.slice(),line:(document.querySelector(".overlay.show .obody")||{}).innerText||"",mk:!!document.querySelector(`.day[data-d="${S.events.find(e=>e.id==="evCl").date}"] .mk.nx`),quick:(go("home"),await new Promise(r=>setTimeout(r,500)),(document.querySelector('[data-q="rsvp"] .qs')||{}).textContent)}}
  finally{closeAllOverlays();S.me=me;await new Promise(r=>setTimeout(r,500));go("home")}});
 ok(mv.b.some(x=>/^欠席扱いになりました：今日の定例/.test(x)),"in-app (member who did not answer): '欠席扱いになりました'");
 ok(/欠席扱い/.test(mv.line)&&mv.mk,"event screen and calendar show 欠席扱い (✕) for the unanswered member");
 ok(mv.quick==="欠席扱い"||mv.quick==="未回答","home quick panel",String(mv.quick));
 // ---- pushes this device schedules for itself ----
 await p.evaluate(async()=>{__P.length=0;lsDel("pp-sched:"+S.me);await S.db.doc("profiles/"+S.me).update({examDate:addDays(today(),10)});});await p.waitForTimeout(400);
 await p.evaluate(()=>planNotifications());await p.waitForTimeout(300);
 let sch=await p.evaluate(()=>__P.filter(x=>x.path==="/schedule").map(x=>({tag:x.tag,at:x.at,t:x.title,h:jd(x.at).getUTCHours()})));
 const tags=sch.map(x=>x.tag);
 ok(tags.includes("ev_evR24_r2")&&tags.includes("ev_evR24_cl"),"self-push: '締め切り前' and '欠席扱いになりました' for my unanswered activity",tags.filter(t=>t.startsWith("ev_")).join(","));
 ok(tags.some(t=>/^wk_.*_mon$/.test(t))&&tags.some(t=>/^ex_.*_7$/.test(t))&&tags.some(t=>/^ex_.*_1$/.test(t)),"self-push: next Monday's goal reminder and exam-day reminders",tags.filter(t=>!t.startsWith("ev_")).join(","));
 ok(sch.filter(x=>!x.tag.endsWith("_cl")).every(x=>x.h>=8&&x.h<22),"self-push times stay between 8:00 and 22:00 JST",JSON.stringify(sch.map(x=>x.tag+"@"+x.h)));
 await p.evaluate(async()=>{__P.length=0;await setRsvp("evR24","going")});await p.waitForTimeout(2200);
 sch=await p.evaluate(()=>__P.map(x=>x.path+" "+x.tag));
 ok(sch.includes("/cancel ev_evR24_r2")&&sch.includes("/cancel ev_evR24_cl")&&sch.includes("/schedule ev_evR24_soon"),"after answering: reminders cancelled, '活動の前' scheduled",sch.join(", "));
 await p.evaluate(async()=>{__P.length=0;await setRsvp("evR24","absent")});await p.waitForTimeout(2200);
 ok((await p.evaluate(()=>__P.map(x=>x.path+" "+x.tag))).includes("/cancel ev_evR24_soon"),"after switching to 欠席: '活動の前' cancelled");
 await p.evaluate(async()=>{__P.length=0;PUSH.prefs.exam=false;planNotifications()});
 ok((await p.evaluate(()=>__P.filter(x=>x.path==="/cancel"&&/^ex_/.test(x.tag)).length))>=2,"turning a category off cancels its scheduled pushes");
 await p.evaluate(()=>{PUSH.prefs.exam=true});
 // ---- organizer flows ----
 await p.evaluate(()=>{__P.length=0;eventForm(S.events.find(e=>e.id==="evR24"))});await p.waitForTimeout(500);
 const chk0=await p.isChecked("#enot");await p.fill("#ep","4号館 301");await p.waitForTimeout(200);const chk1=await p.isChecked("#enot");const lab=(await p.textContent("#enotl")).replace(/\u200B/g,"");
 await p.click("#esv");await p.waitForTimeout(1200);
 const chg=await p.evaluate(()=>S.notices.find(n=>/^活動予定の変更：来週の準備会/.test(n.title)));
 ok(!chk0&&chk1&&/1件の変更/.test(lab)&&chg&&/場所：201 → 4号館 301/.test(chg.body),"editing the place turns on '変更内容を全員に知らせる' and the notice says what changed",chg&&chg.body.split("\n")[0]);
 await p.evaluate(()=>eventForm(S.events.find(e=>e.id==="evR24")));await p.waitForTimeout(400);await p.click("#edel");await p.waitForTimeout(500);await p.click(".sheet.show [data-y]");await p.waitForTimeout(1500);
 const cn=await p.evaluate(()=>S.notices.find(n=>/^活動の中止：来週の準備会/.test(n.title)));
 ok(cn&&Array.isArray(cn.to)&&cn.to.length===11,"cancelling an activity tells everyone except those who said 欠席",cn&&`to ${cn.to.length}`);
 await p.evaluate(()=>teamGoalSheet());await p.waitForTimeout(400);await p.fill("#tgt","今週はみんなで20時間");await p.click("#tgv");await p.waitForTimeout(1000);
 ok(await p.evaluate(()=>S.notices.some(n=>/^チーム目標：今週はみんなで20時間/.test(n.title))),"a new team goal is announced to everyone");
 // ---- new member ----
 await p.evaluate(async()=>{__B.length=0;await S.db.doc("profiles/newbie").set({id:"newbie",name:"新人 さくら",bio:"-",university:"U",faculty:"F",grade:"1年",current:{exam:"TOEIC",value:"500"},target:{exam:"TOEIC",value:"700"},createdAt:Date.now()})});await p.waitForTimeout(800);
 ok((await p.evaluate(()=>__B.slice())).some(x=>/新人 さくらさんがサークルに参加しました/.test(x)),"new member joined -> notification");
 // ---- settings screen ----
 await p.evaluate(()=>openNotifySettings());await p.waitForTimeout(600);
 const toggles=await p.evaluate(()=>[...document.querySelectorAll(".overlay.show [data-p]")].map(i=>i.dataset.p));
 ok(["rsvp","soon","team","goal","exam","member","staff"].every(k=>toggles.includes(k)),"notification settings list the new kinds",toggles.join(","));
 await p.screenshot({path:OUT+"/n-settings.png"});await closeOv();
 ok(!errs.length,"no page errors",errs.join(" | "));
 fs.writeFileSync(OUT+"/notify-results.json",JSON.stringify(results,null,1));
 await b.close();process.exit(results.some(r=>r[0]==="FAIL")?1:0);
})().catch(e=>{console.error(e);process.exit(2)});

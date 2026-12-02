// Continues in the same browser profile: create an activity via the UI, RSVP, generate teams, cancel 2 people, lock.
const {chromium}=require("playwright");
const OUT=process.env.OUT||"/tmp";const URL0="http://localhost:8080/index.html?dev=1";
const fs=require("fs");
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:844}});
 const p=await ctx.newPage();const errs=[];p.on("pageerror",e=>errs.push("pageerror: "+e.message));
 const shot=async n=>p.screenshot({path:OUT+"/"+n+".png"});
 const closeOv=async()=>{for(let i=0;i<5;i++){const o=await p.$(".overlay.show [data-close]");if(!o)break;await o.click();await p.waitForTimeout(450)}};
 // bootstrap a demo account quickly
 await p.goto(URL0);await p.waitForTimeout(500);await p.evaluate(()=>localStorage.setItem("ec-mode","demo"));await p.reload();await p.waitForTimeout(600);
 await p.click('#aseg button[data-m="signup"]');await p.fill("#ae","admin@example.com");await p.fill("#ap","password123");await p.fill("#ac","password123");await p.click("#ago");await p.waitForTimeout(800);
 await p.fill("#pf-name","運営 花子");await p.fill("#pf-bio","-");await p.fill("#pf-uni","U");await p.fill("#pf-fac","F");await p.selectOption("#pf-grade","3年");
 await p.selectOption("#cur-exam","TOEIC");await p.fill("#cur-val","700");await p.selectOption("#tgt-exam","TOEIC");await p.fill("#tgt-val","850");await p.click("#pf-save");await p.waitForTimeout(1400);
 if(await p.$("#tskip"))await p.click("#tskip");await p.waitForTimeout(2200);await closeOv();
 await p.evaluate(async()=>{const lv=[350,450,500,550,600,650,700,750,800,850,900];for(let i=0;i<11;i++){await S.db.doc("profiles/m"+i).set({id:"m"+i,name:"メンバー"+(i+1),bio:"-",university:"U",faculty:"F",grade:"1年",current:{exam:"TOEIC",value:String(lv[i])},target:{exam:"TOEIC",value:"900"},totalMinutes:0,createdAt:Date.now()})}});
 // create an activity tomorrow from the calendar
 await p.click('.tab[data-tab="plan"]');await p.waitForTimeout(700);await shot("03-plan-empty");
 await p.click("#padd");await p.waitForTimeout(500);
 const tmr=await p.evaluate(()=>addDays(today(),1));
 await p.fill("#et","英会話サークル 定例");await p.fill("#ed",tmr);await p.fill("#es","18:30");await p.fill("#ee","18:00");await p.fill("#ep","3号館 201");
 await p.click("#esv");await p.waitForTimeout(300);const err=await p.textContent("#eerr");console.log("end<start validation:",JSON.stringify(err));
 await p.fill("#ee","20:30");await p.selectOption("#erp","2");await p.click("#esv");await p.waitForTimeout(1200);
 const evs=await p.evaluate(()=>S.events.map(e=>[e.id,e.date,e.title]));console.log("events:",evs);
 const eid=await p.evaluate(()=>upcomingEvents()[0].id);
 // everyone answers "going" (11 members + me = 12)
 await p.evaluate(async eid=>{for(let i=0;i<11;i++)await S.db.doc(`events/${eid}/rsvp/m${i}`).set({status:"going",eta:null,reason:"",at:Date.now(),changedLate:false})},eid);
 await p.waitForTimeout(400);
 // my RSVP via the big buttons on the home "次の活動" card
 await p.click('.tab[data-tab="home"]');await p.waitForTimeout(600);await shot("04-home-unanswered");
 await p.click('#h-next .rsvp .going');await p.waitForTimeout(900);
 // open event detail, generate teams
 await p.evaluate(eid=>openEvent(eid),eid);await p.waitForTimeout(800);
 await p.click("#agen");await p.waitForTimeout(400);await p.click(".sheet.show [data-y]");await p.waitForTimeout(1500);
 const t1=await p.evaluate(eid=>({teams:EVX.teams[eid].teams.map(t=>[t.id,t.members.length,(t.members.reduce((s,u)=>s+levelOf(S.profiles[u].current),0)/t.members.length).toFixed(2)])}),eid);
 console.log("S1 generated:",JSON.stringify(t1));
 await shot("05-event-teams");
 await p.evaluate(()=>{const o=document.querySelector(".overlay.show .obody");o.scrollTo(0,o.scrollHeight)});await p.waitForTimeout(300);await shot("06-event-admin");
 // S2: two members of the same team cancel (simulated as those members' own transactions)
 const before=await p.evaluate(eid=>JSON.parse(JSON.stringify(EVX.teams[eid].teams)),eid);
 const victims=before.find(t=>!t.members.includes(await_me())) ; void victims;
 function await_me(){return ""}
 const res=await p.evaluate(async eid=>{const t=EVX.teams[eid].teams.find(t=>!t.members.includes(S.me));const vs=t.members.slice(0,2);const me=S.me;const out=[];
  for(const v of vs){S.me=v;try{await setRsvp(eid,"absent")}finally{S.me=me}await new Promise(r=>setTimeout(r,300))}
  const d=EVX.teams[eid];return {vs,teams:d.teams.map(x=>[x.id,x.members.length]),hist:d.history.slice(-2).map(h=>({type:h.type,moves:h.moves,cause:h.cause}))}},eid);
 console.log("S2 after 2 cancels:",JSON.stringify(res));
 await p.waitForTimeout(800);await shot("07-after-cancel");
 // S5: lock, then a cancel -> no auto change, suggestion shown
 await p.evaluate(()=>{const o=document.querySelector(".overlay.show .obody");o.scrollTo(0,o.scrollHeight)});await p.waitForTimeout(200);
 await p.click("#alock");await p.waitForTimeout(800);
 const lockRes=await p.evaluate(async eid=>{const before=JSON.stringify(EVX.teams[eid].teams);const t=EVX.teams[eid].teams.find(t=>!t.members.includes(S.me));const v=t.members[0];const me=S.me;S.me=v;try{await setRsvp(eid,"absent")}finally{S.me=me}
  await new Promise(r=>setTimeout(r,400));return {unchanged:before===JSON.stringify(EVX.teams[eid].teams),suggest:!!suggestion(eid),moves:(suggestion(eid)||{}).moves}},eid);
 console.log("S5 locked:",JSON.stringify(lockRes));
 await p.waitForTimeout(500);await p.evaluate(()=>{const o=document.querySelector(".overlay.show .obody");o.scrollTo(0,0)});await shot("08-locked-suggest");
 const sgEl=await p.$("#apply");console.log("suggestion button visible:",!!sgEl);
 // back button closes the overlay and keeps us on the home tab
 await p.goBack();await p.waitForTimeout(600);console.log("after back: overlays open =",await p.evaluate(()=>S.overlays.filter(x=>!x.closed).length),"tab =",await p.evaluate(()=>S.tab));
 await p.click('.tab[data-tab="plan"]');await p.waitForTimeout(700);
 await p.click(`.day[data-d="${tmr}"]`);await p.waitForTimeout(500);await shot("09-plan-day");
 await p.goBack();await p.waitForTimeout(600);console.log("back from plan -> tab =",await p.evaluate(()=>S.tab));
 await p.click('.tab[data-tab="menu"]');await p.waitForTimeout(600);await shot("10-menu");
 console.log("errors:",errs);
 fs.writeFileSync(OUT+"/state.json",JSON.stringify(await ctx.storageState()));
 await b.close();
})();

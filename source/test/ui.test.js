// Demo-mode UI checks: S6 goals consistency, S7 week boundary (JST), S11 back/inputs, S2 notification, S12 contrast.
const {chromium}=require("playwright");const fs=require("fs");
const OUT=process.env.OUT||"/tmp";const URL0="http://localhost:8080/index.html?dev=1";
const results=[];const ok=(c,m,x="")=>{results.push([c?"PASS":"FAIL",m,x]);console.log((c?"PASS ":"FAIL ")+m+(x?" — "+x:""))};
(async()=>{
 const b=await chromium.launch();
 const ctx=await b.newContext({viewport:{width:390,height:844}});const p=await ctx.newPage();const errs=[];p.on("pageerror",e=>errs.push(e.message));
 const closeOv=async()=>{for(let i=0;i<5;i++){const o=await p.$(".overlay.show [data-close]");if(!o)break;await o.click();await p.waitForTimeout(450)}};
 await p.goto(URL0);await p.waitForTimeout(400);await p.evaluate(()=>localStorage.setItem("ec-mode","demo"));await p.reload();await p.waitForTimeout(500);
 await p.click('#aseg button[data-m="signup"]');await p.fill("#ae","u@example.com");await p.fill("#ap","password123");await p.fill("#ac","password123");await p.click("#ago");await p.waitForTimeout(700);
 await p.fill("#pf-name","山田 花子");await p.fill("#pf-bio","-");await p.fill("#pf-uni","U");await p.fill("#pf-fac","F");await p.selectOption("#pf-grade","1年");
 await p.selectOption("#cur-exam","TOEIC");await p.fill("#cur-val","600");await p.selectOption("#tgt-exam","TOEIC");await p.fill("#tgt-val","800");await p.click("#pf-save");await p.waitForTimeout(1300);
 await p.click("#tskip");await p.waitForTimeout(2300);
 // ---- S6: weekly goal (prompt opened automatically) ----
 ok(!!(await p.$(".overlay.show")),"S6 weekly-goal screen opens automatically on the first visit of the week");
 await p.click('[data-tot="-30"]');await p.click('[data-tot="-30"]');await p.click('[data-tot="-30"]'); // 5h -> 3.5h
 await p.click('[data-cat="リスニング"][data-d="15"]');await p.click('[data-cat="リスニング"][data-d="15"]');await p.click('[data-cat="リスニング"][data-d="15"]');await p.click('[data-cat="リスニング"][data-d="15"]'); // 60
 await p.click("#tadd");await p.fill('[data-tl="0"]',"単語");await p.fill('[data-tt="0"]',"100");await p.fill('[data-tu="0"]',"個");
 await p.click("#gsave");await p.waitForTimeout(900);
 const read=async()=>p.evaluate(()=>{const wp=weekProgress();return {pct:wp.pct,items:wp.items.map(x=>x.label+":"+x.done+"/"+x.target)}});
 const g1=await read();ok(g1.items.length===3,"S6 goal saved (total, category, task)",JSON.stringify(g1));
 // record 30 min listening via the record screen
 await p.click('.tab[data-tab="record"]');await p.waitForTimeout(500);
 await p.click('[data-c="リスニング"]');await p.click('[data-q="30"]');await p.waitForTimeout(700);await p.click("#msave");await p.waitForTimeout(2800);
 const shown=async()=>p.evaluate(async()=>{const r={};const wp=weekProgress();r.model=wp.pct;
  go("record");await new Promise(x=>setTimeout(x,500));r.record=(document.querySelector("#recGoal .num")||{}).textContent||"";
  go("home");await new Promise(x=>setTimeout(x,500));r.quick=(document.querySelector('[data-q="goal"] .qs')||{}).textContent;r.homeCard=(document.querySelector("#h-goal .pctbig")||{}).textContent;
  go("plan");await new Promise(x=>setTimeout(x,600));r.plan=(document.querySelector("#dayd .pctbig")||{}).textContent;
  go("menu");await new Promise(x=>setTimeout(x,400));r.menu=(([...document.querySelectorAll(".mtile")].find(t=>/今週の目標/.test(t.textContent.replace(/\u200B/g,"")))||{}).textContent||"").replace(/\u200B/g,"");
  r.profile=myProfile().weekStat&&myProfile().weekStat.pct;return r});
 let s1=await shown();await p.waitForTimeout(1800);s1.profile=await p.evaluate(()=>myProfile().weekStat&&myProfile().weekStat.pct);
 const exp=Math.round(((30/210)+(30/60)+0)/3*100);
 ok(s1.model===exp&&s1.record.includes(exp+"%")&&s1.quick===exp+"%"&&s1.homeCard.startsWith(String(exp))&&s1.plan.startsWith(String(exp))&&s1.menu.includes(exp+"%")&&s1.profile===exp,`S6 after recording: every screen shows ${exp}%`,JSON.stringify(s1));
 // task +1 from home, then delete the log
 await p.evaluate(()=>go("home"));await p.waitForTimeout(400);await p.click('[data-htp="0"]');await p.waitForTimeout(600);
 const t1=await p.evaluate(()=>goalOf().tasks[0].count);ok(t1===1,"S6 task +1 from the home card",String(t1));
 const logId=await p.evaluate(()=>S.logs[0].id);await p.evaluate(id=>deleteLog(id),logId);await p.waitForTimeout(2600);
 let s2=await shown();s2.profile=await p.evaluate(async()=>{await new Promise(r=>setTimeout(r,1800));return myProfile().weekStat&&myProfile().weekStat.pct});
 const exp2=Math.round((0+0+0.01)/3*100);
 ok(s2.model===exp2&&s2.record.includes(exp2+"%")&&s2.quick===exp2+"%"&&s2.homeCard.startsWith(String(exp2))&&s2.plan.startsWith(String(exp2))&&s2.menu.includes(exp2+"%")&&s2.profile===exp2,`S6 after deleting: every screen back to ${exp2}%`,JSON.stringify(s2));
 // ---- S7: Sunday 23:50 vs Monday 0:10 (JST), whatever the device time zone is ----
 const s7=await p.evaluate(()=>{const real=Date.now;const at=(iso)=>{Date.now=()=>Date.parse(iso);const r={today:today(),week:weekStartYmd(),wd:WD[parseYmd(today()).getUTCDay()]};Date.now=real;return r};
  return {sun:at("2026-12-06T23:50:00+09:00"),mon:at("2026-12-07T00:10:00+09:00"),nye:at("2026-12-31T23:59:00+09:00"),ny:at("2027-01-01T00:01:00+09:00"),utcEdge:at("2026-12-06T15:30:00Z")}});
 ok(s7.sun.today==="2026-12-06"&&s7.sun.week==="2026-11-30"&&s7.mon.today==="2026-12-07"&&s7.mon.week==="2026-12-07","S7 Sun 23:50 and Mon 0:10 fall in different weeks",JSON.stringify(s7));
 ok(s7.ny.week==="2026-12-28"&&s7.nye.week==="2026-12-28"&&s7.utcEdge.today==="2026-12-07","S7 year end / UTC-midnight edges",JSON.stringify({nye:s7.nye,ny:s7.ny,utc:s7.utcEdge}));
 const s7b=await p.evaluate(()=>{const logs=[{date:"2026-12-06",minutes:20},{date:"2026-12-07",minutes:30}];const wk=w=>logs.filter(l=>weekOf(l.date)===w).reduce((a,l)=>a+l.minutes,0);return [wk("2026-11-30"),wk("2026-12-07")]});
 ok(s7b[0]===20&&s7b[1]===30,"S7 logs summed into the right weeks",JSON.stringify(s7b));
 // ---- S11: back button / inputs kept ----
 await p.evaluate(()=>go("record"));await p.waitForTimeout(300);await p.fill("#cmt","シャドーイング3本");
 await p.click('.tab[data-tab="chat"]');await p.waitForTimeout(300);await p.click('.tab[data-tab="record"]');await p.waitForTimeout(400);
 ok((await p.inputValue("#cmt"))==="シャドーイング3本","S11 record comment kept after switching tabs");
 await p.click('.tab[data-tab="plan"]');await p.waitForTimeout(400);await p.click("#padd");await p.waitForTimeout(400);await p.fill("#et","途中まで入力");
 await p.goBack();await p.waitForTimeout(500);ok(!(await p.$(".sheet.show")),"S11 phone back button closes the sheet");
 await p.click("#padd");await p.waitForTimeout(400);ok((await p.inputValue("#et"))==="途中まで入力","S11 unsaved event form restored");await p.goBack();await p.waitForTimeout(400);
 await p.click('.tab[data-tab="menu"]');await p.waitForTimeout(300);
 await p.click('[data-go="score"]');await p.waitForTimeout(500);
  await p.goBack();await p.waitForTimeout(500);ok((await p.evaluate(()=>S.overlays.filter(x=>!x.closed).length))===0&&(await p.evaluate(()=>S.tab))==="menu","S11 back closes the 2nd-level screen and stays on the menu tab");
 // (in-app links stack up since v2.8, so back walks through the earlier screens and ends on home)
 for(let i=0;i<6&&(await p.evaluate(()=>S.tab))!=="home";i++){await p.goBack();await p.waitForTimeout(500)}
 ok((await p.evaluate(()=>S.tab))==="home","S11 back from a tab returns to home");
 // edge-swipe back on an overlay
 await p.evaluate(()=>openTargetScore());await p.waitForTimeout(500);
 await p.evaluate(()=>{const o=document.querySelector(".overlay.show");const t=(x,y)=>new Touch({identifier:1,target:o,clientX:x,clientY:y});o.dispatchEvent(new TouchEvent("touchstart",{touches:[t(10,400)],changedTouches:[t(10,400)]}));o.dispatchEvent(new TouchEvent("touchend",{touches:[],changedTouches:[t(160,405)]}))});
 await p.waitForTimeout(600);ok((await p.evaluate(()=>S.overlays.filter(x=>!x.closed).length))===0,"S11 swipe from the left edge goes back");
 // scroll position kept per tab
 await p.evaluate(()=>go("home"));await p.waitForTimeout(400);await p.evaluate(()=>window.scrollTo(0,900));await p.waitForTimeout(200);
 await p.click('.tab[data-tab="plan"]');await p.waitForTimeout(300);await p.click('.tab[data-tab="home"]');await p.waitForTimeout(500);
 const y=await p.evaluate(()=>window.scrollY);ok(Math.abs(y-900)<5,"S11 scroll position restored on the home tab",String(y));
 // hash deep link
 await p.evaluate(()=>{location.hash="#notice"});await p.waitForTimeout(600);ok(await p.evaluate(()=>S.overlays.some(o=>!o.closed&&o.notices)),"S11 #notice opens the notices screen");
 await closeOv();
 // ---- S2: the moved member gets told (banner) ----
 const ban=await p.evaluate(async()=>{const eid="ev_fake";S.events.push({id:eid,title:"テスト活動",date:addDays(today(),1),start:"18:30",end:"20:00"});
  histWatch(eid,{history:[{at:1,by:"x"}],teams:[]},true);
  EVX.teams[eid]={generated:true,teams:[{id:"C",members:[S.me]}],history:[{at:1,by:"x"},{at:Date.now(),by:"someone",type:"auto-adjust",cause:{uid:"someone",status:"absent"},moves:[{uid:S.me,from:"A",to:"C"}]}]};
  histWatch(eid,EVX.teams[eid],false);await new Promise(r=>setTimeout(r,700));const t=((document.querySelector(".nb")||{}).textContent||"").replace(/\u200B/g,"");S.events.pop();return t});
 ok(/チームが変わりました：Aチーム → Cチーム/.test(ban),"S2 in-app banner to the moved member",ban.slice(0,60));
 // ---- S13: finished activities: the lists show only the latest two (the calendar still has the rest) ----
 await p.evaluate(()=>{window.__keepEv=S.events;S.events=S.events.filter(e=>evEnd(e)>Date.now()).concat([["ev_p1",-1],["ev_p2",-8],["ev_p3",-15],["ev_f1",3]].map(([id,d])=>({id,title:"活動"+id,date:addDays(today(),d),start:"18:30",end:"20:00",status:"confirmed"})));go("plan")});
 await p.waitForTimeout(500);await p.click('#pmode button[data-m="list"]');await p.waitForTimeout(500);
 const pastIds=await p.evaluate(()=>({...(()=>{const h=[...document.querySelectorAll("#pbody h3.sec-t")].find(x=>x.textContent.replace(/\u200B/g,"").includes("終わった活動"));return {head:!!h,ids:h?[...h.nextElementSibling.querySelectorAll("[data-ev]")].map(b=>b.dataset.ev):[]}})()}));
 await p.click('#pmode button[data-m="cal"]');await p.waitForTimeout(300);
 ok(pastIds.head&&JSON.stringify(pastIds.ids)==='["ev_p1","ev_p2"]',"S13 予定リスト: only the latest two finished activities are shown (newest first)",JSON.stringify(pastIds.ids));
 await p.evaluate(()=>openAdmin("events"));await p.waitForTimeout(700);
 const aids=await p.evaluate(()=>[...document.querySelectorAll('.overlay.show [data-oev]')].map(b=>b.dataset.oev));
 await closeOv();await p.evaluate(()=>{S.events=window.__keepEv;go("home")});await p.waitForTimeout(400);
 ok(aids.includes("ev_f1")&&aids.includes("ev_p1")&&aids.includes("ev_p2")&&!aids.includes("ev_p3"),"S13 運営者パネル: same for 過去の予定",JSON.stringify(aids));
 // ---- S12: contrast of every visible text on the main screens, light & dark ----
 const contrast=async(label)=>p.evaluate((label)=>{
  const parse=c=>{const m=c.match(/rgba?\(([^)]+)\)/);if(!m)return null;const v=m[1].split(/[ ,\/]+/).filter(Boolean).map(Number);return {r:v[0],g:v[1],b:v[2],a:v.length>3?v[3]:1}};
  const lum=({r,g,b})=>{const f=x=>{x/=255;return x<=.03928?x/12.92:Math.pow((x+.055)/1.055,2.4)};return .2126*f(r)+.7152*f(g)+.0722*f(b)};
  const blend=(fg,bg)=>({r:fg.r*fg.a+bg.r*(1-fg.a),g:fg.g*fg.a+bg.g*(1-fg.a),b:fg.b*fg.a+bg.b*(1-fg.a),a:1});
  const bgOf=el=>{const st=[];let e=el;while(e&&e.nodeType===1){const c=parse(getComputedStyle(e).backgroundColor);if(c&&c.a>0)st.push(c);if(c&&c.a>=1)break;e=e.parentElement}
   let bg=parse(getComputedStyle(document.body).backgroundColor);for(let i=st.length-1;i>=0;i--)bg=blend(st[i],bg);return bg};
  const out=[];const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;
  while(n=walker.nextNode()){const t=n.textContent.trim();if(!t)continue;const el=n.parentElement;if(!el)continue;const r=el.getBoundingClientRect();if(!r.width||!r.height||r.bottom<0||r.top>innerHeight)continue;
   const cs=getComputedStyle(el);if(cs.visibility==="hidden"||+cs.opacity===0||el.closest("svg,.scene,.tut,[aria-hidden=true],.sk,.rocketwrap"))continue;
   let op=1;for(let e=el;e;e=e.parentElement)op*=+getComputedStyle(e).opacity;
   const bg=bgOf(el);let fg=parse(cs.color);if(!fg)continue;fg={...fg,a:fg.a*op};fg=blend(fg,bg);
   const L1=lum(fg),L2=lum(bg),cr=(Math.max(L1,L2)+.05)/(Math.min(L1,L2)+.05);const size=parseFloat(cs.fontSize),bold=+cs.fontWeight>=700;
   const large=size>=24||(size>=18.66&&bold);if(el.closest("button:disabled"))continue;
   out.push({t:t.slice(0,18),cr:Math.round(cr*100)/100,size,need:large?3:4.5,cls:el.className||el.tagName})}
  const fails=out.filter(o=>o.cr<o.need);const min=out.reduce((m,o)=>Math.min(m,o.cr),99);const minSize=out.reduce((m,o)=>Math.min(m,o.size),99);
  return {label,n:out.length,min,minSize,fails:fails.slice(0,8)}},label);
 const report=[];
 for(const scheme of ["light","dark"]){
  await p.emulateMedia({colorScheme:scheme});
  for(const [tab,label] of [["home","ホーム"],["record","記録"],["plan","予定"],["chat","チャット"],["menu","メニュー"]]){await p.evaluate(t=>{go(t);window.scrollTo(0,0)},tab);await p.waitForTimeout(700);report.push({scheme,...await contrast(label)});
   if(tab==="home"){await p.evaluate(()=>window.scrollTo(0,1400));await p.waitForTimeout(300);report.push({scheme,...await contrast("ホーム（下部）")})}}
  await p.evaluate(()=>openGoals());await p.waitForTimeout(600);report.push({scheme,...await contrast("今週の目標")});await closeOv();
  await p.evaluate(()=>openMyPage());await p.waitForTimeout(600);report.push({scheme,...await contrast("マイページ")});await closeOv();
  await p.screenshot({path:`${OUT}/contrast-${scheme}.png`});
 }
 report.forEach(r=>ok(!r.fails.length&&r.minSize>=13,`S12 ${r.scheme} ${r.label}: min contrast ${r.min}:1 over ${r.n} texts, min font ${r.minSize}px`,r.fails.length?JSON.stringify(r.fails):""));
 fs.writeFileSync(OUT+"/contrast.json",JSON.stringify(report,null,1));
 // ---- S14: the bottom bar stays put on a phone: hidden while typing (keyboard), page does not bounce or slide sideways ----
 {const mc=await b.newContext({viewport:{width:360,height:740},isMobile:true,hasTouch:true,storageState:await ctx.storageState()});const m=await mc.newPage();m.on("pageerror",e=>errs.push(e.message));
  await m.goto(URL0);await m.waitForSelector(".tabbar",{state:"attached",timeout:15000});await m.waitForTimeout(1200);
  for(let i=0;i<5;i++){const o=await m.$(".overlay.show [data-close]");if(!o)break;await o.click();await m.waitForTimeout(450)}
  const bar=()=>m.evaluate(()=>{const r=document.querySelector(".tabbar").getBoundingClientRect();return {top:Math.round(r.top),vis:r.top<innerHeight-2,kb:document.documentElement.classList.contains("kb")}});
  const b0=await bar();
  await m.evaluate(()=>go("record"));await m.waitForTimeout(500);
  const inp=await m.$("#view input[type=text],#view textarea,#view input:not([type])");
  if(inp){await inp.focus();await m.waitForTimeout(450)}const b1=await bar();
  await m.evaluate(()=>document.activeElement&&document.activeElement.blur());await m.waitForTimeout(450);const b2=await bar();
  ok(b0.vis&&inp&&b1.kb&&!b1.vis&&!b2.kb&&b2.vis&&b2.top===b0.top,"S14 phone: the bottom bar hides while typing and comes back to the same place",JSON.stringify({b0,b1,b2,inp:!!inp}));
  const ob=await m.evaluate(()=>getComputedStyle(document.documentElement).overscrollBehaviorY);
  let wide=[];for(const t of ["home","record","plan","chat","menu"]){await m.evaluate(t=>{go(t);scrollTo(0,0)},t);await m.waitForTimeout(500);if(await m.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))wide.push(t);
   await m.evaluate(()=>scrollBy(300,0));if(await m.evaluate(()=>scrollX>0))wide.push(t+":scrolls")}
  ok(ob==="none"&&!wide.length,"S14 phone: the page doesn't bounce (overscroll none) and never slides sideways",`${ob} ${wide.join(",")}`);
  await mc.close()}
 ok(!errs.length,"no page errors",errs.join(" | "));
 fs.writeFileSync(OUT+"/ui-results.json",JSON.stringify(results,null,1));
 await b.close();process.exit(results.some(r=>r[0]==="FAIL")?1:0);
})().catch(e=>{console.error(e);process.exit(2)});

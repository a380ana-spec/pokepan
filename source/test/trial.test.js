// Opening the built index.html directly (file://, no server, no settings) must start a fully working app.
const {chromium}=require("playwright");const path=require("path");const fs=require("fs");
const OUT=process.env.OUT||"/tmp";const FILE="file://"+path.resolve(__dirname,"../dist/public/index.html");
const results=[];const ok=(c,m,x="")=>{results.push([c?"PASS":"FAIL",m,x]);console.log((c?"PASS ":"FAIL ")+m+(x?" — "+x:""))};
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2});const p=await ctx.newPage();
 const errs=[];p.on("pageerror",e=>errs.push(e.message));
 const t0=Date.now();await p.goto(FILE);
 const tut=await p.waitForSelector(".tut",{timeout:15000}).then(()=>true).catch(()=>false);
 ok(tut,"opening the file starts the app (no setup screen) and shows the guide",`${Date.now()-t0}ms`);
 await p.click("#tskip");await p.waitForTimeout(2600);
 await p.screenshot({path:OUT+"/t1-home.png"});
 const home=await p.evaluate(()=>({trial:!!document.querySelector(".trialcard"),chip:!!document.querySelector("#trialBtn"),members:Object.keys(S.profiles).length,events:S.events.length,quick:[...document.querySelectorAll(".qt .qs")].map(x=>x.textContent),setup:/初期設定/.test(document.body.innerText),admin:S.isAdmin}));
 ok(home.trial&&home.chip&&!home.setup,"home shows the trial card and the お試し chip");
 ok(home.members===12&&home.events===3,"sample data: 12 people, 3 activities",JSON.stringify({m:home.members,e:home.events}));
 ok(home.quick.length===4&&home.quick[0]==="未回答"&&/%/.test(home.quick[3]),"quick panel works with sample data",home.quick.join(" / "));
 const banners=await p.evaluate(()=>[...document.querySelectorAll(".nb b")].map(x=>x.textContent));
 // answer tomorrow's activity from the trial card
 await p.click('[data-trial="rsvp"]');await p.waitForTimeout(900);
 await p.click(".overlay.show .rsvp .going");await p.waitForTimeout(1200);
 ok(await p.evaluate(()=>myRsvp("tr_next")&&myRsvp("tr_next").status==="going"),"RSVP works");
 await p.evaluate(()=>{const o=document.querySelector(".overlay.show .obody");o.scrollTo(0,o.scrollHeight)});await p.waitForTimeout(300);
 await p.click("#agen");await p.waitForTimeout(300);await p.click(".sheet.show [data-y]");await p.waitForTimeout(1500);
 const tm=await p.evaluate(()=>teamsOf("tr_next").map(t=>t.id+":"+t.members.length));
 ok(tm.length>=2,"organizer can make teams right away (unanswered = absent)",tm.join(" "));
 await p.evaluate(()=>{const o=document.querySelector(".overlay.show .obody");o.scrollTo(0,380)});await p.waitForTimeout(300);await p.screenshot({path:OUT+"/t2-event.png"});
 await p.goBack();await p.waitForTimeout(500);
 // record study -> weekly goal moves
 const before=await p.evaluate(()=>weekProgress().pct);
 await p.click('.tab[data-tab="record"]');await p.waitForTimeout(500);await p.click('[data-c="リスニング"]');await p.click('[data-q="30"]');await p.waitForTimeout(600);await p.click("#msave");await p.waitForTimeout(2800);
 const after=await p.evaluate(()=>weekProgress().pct);ok(after>before,"recording study moves this week's goal",`${before}% -> ${after}%`);
 // calendar, chat, menu
 await p.click('.tab[data-tab="plan"]');await p.waitForTimeout(700);await p.screenshot({path:OUT+"/t3-plan.png"});
 ok(await p.evaluate(()=>document.querySelectorAll(".day .mk").length>=2),"calendar shows the activities with RSVP marks");
 await p.click('.tab[data-tab="chat"]');await p.waitForTimeout(600);
 ok(await p.evaluate(()=>S.rooms.some(r=>r.id==="room_all"&&r.lastText)),"sample chat is there");
 // reactions in the trial (local database, read-modify-write path)
 await p.evaluate(()=>openRoom("room_all"));await p.waitForSelector("#msgs .rx",{timeout:8000}).catch(()=>{});
 const rxTxt=()=>p.evaluate(()=>[...document.querySelectorAll("#msgs .rx")].map(b=>b.textContent.replace(/\s/g,"")+(b.classList.contains("on")?"*":"")).join(" "));
 const rx0=await rxTxt();
 await p.click("#msgs .rx");await p.waitForTimeout(600);const rx1=await rxTxt();
 await p.click("#msgs .rx");await p.waitForTimeout(600);const rx2=await rxTxt();
 ok(rx0==="👍2 👏1"&&rx1==="👍3* 👏1"&&rx2==="👍2 👏1","sample message shows reactions; tapping 👍 adds mine, tapping again removes it",[rx0,rx1,rx2].join(" / "));
 await p.screenshot({path:OUT+"/t3b-chat-reactions.png"});
 await p.evaluate(()=>S.overlays.filter(o=>!o.closed).forEach(o=>o.doClose&&o.doClose()));await p.waitForTimeout(500);
 await p.click('.tab[data-tab="menu"]');await p.waitForTimeout(500);await p.click('[data-go="trial"]');await p.waitForTimeout(500);
 ok(!!(await p.$("#tsetup"))&&!!(await p.$("#treset")),"trial menu offers 'サークルで使う設定へ' and 'サンプルを最初に戻す'");
 await p.screenshot({path:OUT+"/t4-trialmenu.png"});
 // persistence across reopen
 await p.goBack();await p.waitForTimeout(400);
 await p.goto(FILE);await p.waitForSelector(".tabbar",{timeout:15000});await p.waitForTimeout(1500);
 ok(await p.evaluate(()=>myRsvp("tr_next")&&myRsvp("tr_next").status==="going"&&!document.querySelector(".tut")),"reopening the file keeps what was done (and no guide again)");
 // reset
 await p.evaluate(()=>trialSheet());await p.waitForTimeout(400);await p.click("#treset");await p.waitForTimeout(400);await p.click(".sheet.show [data-y]");await p.waitForSelector(".tabbar",{timeout:15000});await p.waitForTimeout(1500);
 ok(await p.evaluate(()=>!myRsvp("tr_next")&&teamsOf("tr_next").length===0),"サンプルを最初に戻す restores the sample data");
 // setup path and back
 await p.evaluate(()=>{lsSet("pp-setup","1");location.reload()});await p.waitForTimeout(1500);
 const setup=await p.evaluate(()=>/サークルの初期設定/.test(document.body.innerText.replace(/\u200B/g,""))&&!!document.querySelector("#totrial"));
 ok(setup,"'サークルで使う設定へ' shows the Firebase setup with a way back");
 await p.click("#totrial");await p.waitForSelector(".tabbar",{timeout:15000});ok(true,"back to trial");
 // dark mode look
 await p.emulateMedia({colorScheme:"dark"});await p.evaluate(()=>{go("home");scrollTo(0,0)});await p.waitForTimeout(700);await p.screenshot({path:OUT+"/t5-dark.png"});
 ok(!errs.length,"no page errors",errs.join(" | "));
 fs.writeFileSync(OUT+"/trial-results.json",JSON.stringify(results,null,1));
 await b.close();process.exit(results.some(r=>r[0]==="FAIL")?1:0);
})().catch(e=>{console.error(e);process.exit(2)});

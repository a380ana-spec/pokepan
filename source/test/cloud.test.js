// claude.ai mode with a local stand-in for window.claude (db/user/downloads): trial by default,
// switch to shared mode, set up a profile, add an activity, RSVP, teams (lease path), CSV, back to trial.
const {chromium}=require("playwright");const fs=require("fs");
const OUT=process.env.OUT||"/tmp";const URL0="http://localhost:8080/index.html";
const results=[];const ok=(c,m,x="")=>{results.push([c?"PASS":"FAIL",m,x]);console.log((c?"PASS ":"FAIL ")+m+(x?" — "+x:""))};
const MOCK=`window.claude={use:async(n)=>{await new Promise(r=>setTimeout(r,30));
 if(n==="db"){if(!window.__mdb){const d=createLocalDB("mock-cloud-db");const od=d.doc.bind(d);window.__acq=0;d.doc=p=>{const r=od(p);r.acquire=async()=>{window.__acq++;return {acquired:true,version:1}};return r};delete d.runTransaction;window.__mdb=d}return window.__mdb}
 if(n==="user")return {id:async()=>"u_owner",email:async()=>"owner@example.com",canEdit:async()=>true,isOwner:async()=>true,can:async()=>true,me:async()=>({id:"u_owner"}),profiles:async ids=>Object.fromEntries([].concat(ids).map(i=>[i,{id:i,name:"",email:i==="u_owner"?"owner@example.com":null}]))};
 if(n==="downloads")return {save:async o=>{window.__saved=o.filename}};
 return null}};`;
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:844}});await ctx.addInitScript(MOCK);
 const p=await ctx.newPage();const errs=[];p.on("pageerror",e=>errs.push(e.message));
 await p.goto(URL0);await p.waitForSelector(".tut",{timeout:15000});await p.click("#tskip");await p.waitForTimeout(1500);
 ok(await p.evaluate(()=>S.trial==="cloud"&&S.mode==="demo"),"on claude.ai the link opens in trial mode first");
 await p.evaluate(()=>trialSheet());await p.waitForTimeout(400);
 ok(!!(await p.$("#tshared")),"trial menu offers '共有モードで使う'");
 await p.click("#tshared");await p.waitForSelector("#pf",{timeout:15000});
 ok(await p.evaluate(()=>S.mode==="cloud"&&S.isAdmin),"shared mode: the owner is the organizer and gets the profile form");
 await p.fill("#pf-name","オーナー");await p.fill("#pf-bio","-");await p.fill("#pf-uni","U");await p.fill("#pf-fac","F");await p.selectOption("#pf-grade","3年");
 await p.selectOption("#cur-exam","TOEIC");await p.fill("#cur-val","700");await p.selectOption("#tgt-exam","TOEIC");await p.fill("#tgt-val","850");await p.click("#pf-save");
 await p.waitForSelector(".tabbar",{timeout:15000});await p.waitForTimeout(800);if(await p.$("#tskip"))await p.click("#tskip");await p.waitForTimeout(2200);
 for(let i=0;i<5;i++){const o=await p.$(".overlay.show [data-close]");if(!o)break;await o.click();await p.waitForTimeout(400)}
 // five more people (as if they had joined) and an activity added from the calendar
 await p.evaluate(async()=>{for(let i=0;i<7;i++)await __mdb.doc("profiles/u"+i).set({id:"u"+i,name:"メンバー"+(i+1),bio:"-",university:"U",faculty:"F",grade:"1年",current:{exam:"TOEIC",value:String(400+i*60)},target:{exam:"TOEIC",value:"900"},totalMinutes:0,createdAt:Date.now()-864e5})});
 await p.click('.tab[data-tab="plan"]');await p.waitForTimeout(600);await p.click("#padd");await p.waitForTimeout(400);
 const tmr=await p.evaluate(()=>addDays(today(),1));await p.fill("#et","共有モードの定例");await p.fill("#ed",tmr);await p.fill("#es","18:30");await p.fill("#ee","20:30");await p.click("#esv");await p.waitForTimeout(1500);
 const eid=await p.evaluate(()=>(S.events.find(e=>e.title==="共有モードの定例")||{}).id);ok(!!eid,"organizer adds an activity in shared mode");
 await p.evaluate(async eid=>{for(let i=0;i<7;i++)await __mdb.doc(`events/${eid}/rsvp/u${i}`).set({status:"going",eta:null,reason:"",at:Date.now(),changedLate:false})},eid);
 await p.waitForTimeout(600);await p.evaluate(eid=>openEvent(eid),eid);await p.waitForTimeout(800);
 await p.click(".overlay.show .rsvp .going");await p.waitForTimeout(1200);
 await p.evaluate(()=>{const o=document.querySelector(".overlay.show .obody");o.scrollTo(0,o.scrollHeight)});await p.waitForTimeout(300);
 await p.click("#agen");await p.waitForTimeout(300);await p.click(".sheet.show [data-y]");await p.waitForTimeout(1500);
 const t=await p.evaluate(eid=>({teams:teamsOf(eid).map(x=>x.members.length),acq:__acq}),eid);
 ok(t.teams.reduce((a,b)=>a+b,0)===8&&t.acq>0,"teams are made through the lease (acquire) path",JSON.stringify(t));
 await p.evaluate(async eid=>{const me=S.me;S.me="u0";try{await setRsvp(eid,"absent")}finally{S.me=me}},eid);await p.waitForTimeout(800);
 ok(await p.evaluate(eid=>!teamsOf(eid).some(x=>x.members.includes("u0"))&&EVX.teams[eid].att.u0==="absent",eid),"a member's 欠席 re-balances the teams");
 await p.goBack();await p.waitForTimeout(400);
 await p.evaluate(()=>exportCsv());await p.waitForTimeout(500);
 ok(/pokepan-members-.*\.csv/.test(await p.evaluate(()=>window.__saved||"")),"CSV is saved through the downloads capability");
 ok(await p.evaluate(()=>!S.activity.some(a=>a.type==="login")),"shared mode does not store login records (saves the document budget)");
 await p.click('.tab[data-tab="menu"]');await p.waitForTimeout(500);
 ok(/claude\.ai 共有モード/.test(await p.evaluate(()=>document.body.innerText)),"menu shows 'claude.ai 共有モード'");
 await p.click('[data-go="trial"]');await p.waitForTimeout(400);await p.click(".sheet.show [data-y]");await p.waitForSelector(".tabbar",{timeout:15000});await p.waitForTimeout(800);
 ok(await p.evaluate(()=>S.trial==="cloud"),"and back to trial mode");
 ok(!errs.length,"no page errors",errs.join(" | "));
 await b.close();process.exit(results.some(r=>r[0]==="FAIL")?1:0);
})().catch(e=>{console.error(e);process.exit(2)});

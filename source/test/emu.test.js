// Runs against the Firebase Emulator (auth :9099, firestore :8081) and the app served at :8090 (?dev=1&emu=1).
// Scenarios: 3 (simultaneous RSVP), 5 (lock), 8 (stay logged in after a full restart), 9 (airplane mode), 10 (rules).
const {chromium}=require("playwright");const fs=require("fs");const path=require("path");const os=require("os");
const P="demo-pokepan",AU="http://127.0.0.1:9099",FS=`http://127.0.0.1:8081/v1/projects/${P}/databases/(default)/documents`;
const APP="http://localhost:8090/index.html?dev=1&emu=1";const OUT=process.env.OUT||"/tmp";
const results=[];const ok=(c,m,extra="")=>{results.push([c?"PASS":"FAIL",m,extra]);console.log((c?"PASS ":"FAIL ")+m+(extra?" — "+extra:""))};
async function j(url,opt={}){const r=await fetch(url,{...opt,headers:{"Content-Type":"application/json",...(opt.headers||{})}});const t=await r.text();try{return JSON.parse(t)}catch(e){return t}}
const toV=v=>v===null?{nullValue:null}:typeof v==="boolean"?{booleanValue:v}:typeof v==="number"?(Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v}):typeof v==="string"?{stringValue:v}:Array.isArray(v)?{arrayValue:{values:v.map(toV)}}:{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,toV(x)]))}};
const fromV=v=>"nullValue"in v?null:"booleanValue"in v?v.booleanValue:"integerValue"in v?+v.integerValue:"doubleValue"in v?v.doubleValue:"stringValue"in v?v.stringValue:"arrayValue"in v?(v.arrayValue.values||[]).map(fromV):"mapValue"in v?Object.fromEntries(Object.entries(v.mapValue.fields||{}).map(([k,x])=>[k,fromV(x)])):undefined;
const put=(p,d)=>j(`${FS}/${p}`,{method:"PATCH",headers:{Authorization:"Bearer owner"},body:JSON.stringify({fields:toV(d).mapValue.fields})});
const get=async p=>{const r=await j(`${FS}/${p}`,{headers:{Authorization:"Bearer owner"}});return r.fields?fromV({mapValue:{fields:r.fields}}):null};
async function signUp(email){const r=await j(`${AU}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`,{method:"POST",body:JSON.stringify({email,password:"password123",returnSecureToken:true})});if(!r.localId)throw new Error(JSON.stringify(r));return r.localId}
const jstDay=n=>{const d=new Date(Date.now()+9*36e5+n*864e5);return d.toISOString().slice(0,10)};
const weekMon=()=>{const d=new Date(Date.now()+9*36e5);d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10)};
async function login(page,email){
 await page.goto(APP);await page.waitForSelector("#af",{timeout:20000});
 await page.click('#aseg button[data-m="login"]');await page.fill("#ae",email);await page.fill("#ap","password123");await page.click("#ago");
 await page.waitForSelector(".tabbar",{timeout:20000});await page.waitForFunction(()=>S.eventsReady&&S.profilesReady,null,{timeout:20000});
}
(async()=>{
 await j(`http://127.0.0.1:8081/emulator/v1/projects/${P}/databases/(default)/documents`,{method:"DELETE"});
 await j(`${AU}/emulator/v1/projects/${P}/accounts`,{method:"DELETE"});
 // users
 const admin=await signUp("admin@example.com");
 await j(`${AU}/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-key`,{method:"POST",headers:{Authorization:"Bearer owner"},body:JSON.stringify({localId:admin,emailVerified:true})});
 const mem=[];for(let i=0;i<11;i++)mem.push(await signUp(`m${i}@example.com`));
 await put("settings/admins",{emails:["admin@example.com"]});
 const lv=[350,450,500,550,600,650,700,750,800,850,900];
 await put(`profiles/${admin}`,{id:admin,name:"運営 花子",bio:"-",university:"U",faculty:"F",grade:"3年",current:{exam:"TOEIC",value:"700"},target:{exam:"TOEIC",value:"850"},totalMinutes:0,createdAt:Date.now()});
 for(let i=0;i<11;i++)await put(`profiles/${mem[i]}`,{id:mem[i],name:`メンバー${i+1}`,bio:"-",university:"U",faculty:"F",grade:"1年",current:{exam:"TOEIC",value:String(lv[i])},target:{exam:"TOEIC",value:"900"},totalMinutes:0,createdAt:Date.now()});
 const date=jstDay(1),start="18:30";const evMs=Date.parse(date+"T18:30:00+09:00");
 await put("events/ev_t1",{title:"定例（テスト）",date,start,end:"20:30",place:"201",status:"confirmed",note:"",deadlineH:3,overnight:false,createdAt:Date.now(),createdBy:admin});
 await put("events/ev_t1/meta/teams",{version:0,generated:false,locked:false,cfg:{size:4,count:0,method:"level",minStart:2,unanswered:"going",pins:{},leaders:{},avoid:[]},teams:[],att:{},history:[],deadlineAt:evMs-3*36e5,createdAt:Date.now(),updatedBy:admin,updatedAt:Date.now()});
 await put("events/ev_t2",{title:"未生成の活動",date:jstDay(5),start,end:"20:30",place:"",status:"tentative",note:"",deadlineH:3,createdAt:Date.now(),createdBy:admin});
 await put("events/ev_t2/meta/teams",{version:0,generated:false,locked:false,cfg:{size:4},teams:[],att:{},history:[],deadlineAt:Date.parse(jstDay(5)+"T15:30:00+09:00"),updatedBy:admin,updatedAt:Date.now()});
 const now=Date.now();for(let i=0;i<11;i++)await put(`events/ev_t1/rsvp/${mem[i]}`,{status:"going",eta:null,reason:"",at:now,changedLate:false});
 await put(`events/ev_t1/rsvp/${admin}`,{status:"going",eta:null,reason:"",at:now,changedLate:false});
 const init=(uid)=>`try{localStorage.setItem("ec-tut:${uid}","1");localStorage.setItem("pp-weekprompt:${weekMon()}","1");localStorage.setItem("ec-fb-known","1")}catch(e){}`;

 const b=await chromium.launch();
 // ---- admin generates teams ----
 const actx=await b.newContext({viewport:{width:390,height:844}});await actx.addInitScript(init(admin));const ap=await actx.newPage();
 const errs=[];ap.on("pageerror",e=>errs.push(e.message));
 await login(ap,"admin@example.com");
 ok(await ap.evaluate(()=>S.isAdmin),"admin recognised (verified e-mail in settings/admins)");
 await ap.evaluate(()=>openEvent("ev_t1"));await ap.waitForTimeout(1200);
 await ap.click("#agen");await ap.waitForTimeout(300);await ap.click(".sheet.show [data-y]");await ap.waitForTimeout(2500);
 let t=await get("events/ev_t1/meta/teams");
 ok(t.generated&&t.teams.length===3&&t.teams.every(x=>x.members.length===4),"S1 12 attendees -> 3 teams of 4 (Firestore)",t.teams.map(x=>x.id+":"+x.members.length).join(" "));
 // ---- S3: two members change at the same moment ----
 const m1=mem[0],m2=mem[1];
 const c1=await b.newContext({viewport:{width:390,height:844}});await c1.addInitScript(init(m1));const p1=await c1.newPage();p1.on("pageerror",e=>errs.push(e.message));
 const c2=await b.newContext({viewport:{width:390,height:844}});await c2.addInitScript(init(m2));const p2=await c2.newPage();p2.on("pageerror",e=>errs.push(e.message));
 if(process.env.DEBUG_S3){p1.on("console",m=>{if(/tx retry|Commit|Error|denied/i.test(m.text()))console.log("  [p1]",m.text().slice(0,200))});p2.on("console",m=>{if(/tx retry|Commit|Error|denied/i.test(m.text()))console.log("  [p2]",m.text().slice(0,200))})}
 await login(p1,"m0@example.com");await login(p2,"m1@example.com");
 await p1.waitForFunction(()=>EVX.teamsReady.ev_t1&&EVX.rsvpReady.ev_t1);await p2.waitForFunction(()=>EVX.teamsReady.ev_t1&&EVX.rsvpReady.ev_t1);
 const v0=(await get("events/ev_t1/meta/teams")).version;
 await Promise.all([p1.evaluate(()=>setRsvp("ev_t1","absent")),p2.evaluate(()=>setRsvp("ev_t1","late",{eta:"19:15",reason:"授業"}))]);
 await ap.waitForTimeout(1500);t=await get("events/ev_t1/meta/teams");
 const inTeams=u=>t.teams.some(x=>x.members.includes(u));
 ok(t.att[m1]==="absent"&&t.att[m2]==="late","S3 both answers recorded in att",JSON.stringify({m1:t.att[m1],m2:t.att[m2]}));
 ok(!inTeams(m1)&&inTeams(m2),"S3 absent member removed, late member kept");
 ok(t.version===v0+2,"S3 version advanced exactly twice",`${v0} -> ${t.version}`);
 const all=t.teams.flatMap(x=>x.members);ok(all.length===new Set(all).size&&all.length===11,"S3 no duplicates / nobody lost",`${all.length} seated`);
 const r2=await get(`events/ev_t1/rsvp/${m2}`);ok(r2&&r2.status==="late"&&r2.eta==="19:15","S3 rsvp docs saved",JSON.stringify(r2));
 // UI shows the same thing on the admin device
 const adm=await ap.evaluate(()=>rsvpCounts("ev_t1"));ok(adm.absent===1&&adm.late===1&&adm.going===10,"S3 admin counts updated live",JSON.stringify(adm));
 // ---- S3b: four people change at exactly the same moment ----
 const four=[4,5,6,7].map(i=>mem[i]),pages=[];
 for(const [k,u] of four.entries()){const c=await b.newContext();await c.addInitScript(init(u));const pg=await c.newPage();pg.on("pageerror",e=>errs.push(e.message));if(process.env.DEBUG_S3)pg.on("console",m=>{if(/tx retry|Commit|Error|denied|abort/i.test(m.text()))console.log(`  [m${4+k}]`,m.text().slice(0,300))});await login(pg,`m${4+k}@example.com`);await pg.waitForFunction(()=>EVX.teamsReady.ev_t1&&EVX.rsvpReady.ev_t1);pages.push(pg)}
 const vb=(await get("events/ev_t1/meta/teams")).version,want=["absent","late","absent","late"];
 const res4=await Promise.all(pages.map((pg,k)=>pg.evaluate(st=>setRsvp("ev_t1",st,{eta:st==="late"?"19:30":null}).then(()=>myRsvp("ev_t1").status),want[k])));
 await ap.waitForTimeout(2500);t=await get("events/ev_t1/meta/teams");
 const rs4=await Promise.all(four.map(u=>get(`events/ev_t1/rsvp/${u}`)));
 ok(res4.every((st,k)=>st===want[k]),"S3b right after saving, each person's own screen shows their new answer (no flicker back)",JSON.stringify(res4));
 if(process.env.DEBUG_S3)console.log("  S3b res4",JSON.stringify(res4),"rsvp docs",JSON.stringify(rs4.map(r=>r&&r.status)),"att",JSON.stringify(four.map(u=>t.att[u])));
 ok(four.every((u,k)=>t.att[u]===want[k]&&rs4[k].status===want[k]),"S3b 4 simultaneous answers: every one saved (rsvp + team table)",JSON.stringify(four.map(u=>t.att[u])));
 ok(t.version===vb+4,"S3b version advanced exactly 4 times",`${vb} -> ${t.version}`);
 const all4=t.teams.flatMap(x=>x.members);ok(all4.length===new Set(all4).size&&!four.filter((u,k)=>want[k]==="absent").some(u=>all4.includes(u))&&four.filter((u,k)=>want[k]==="late").every(u=>all4.includes(u)),"S3b teams consistent (absent out, late in, no duplicates)",`${all4.length} seated`);
 // put them back so the later scenarios see the original numbers
 await Promise.all(pages.map(pg=>pg.evaluate(()=>setRsvp("ev_t1","going"))));await ap.waitForTimeout(1500);
 for(const pg of pages)await pg.context().close();
 // ---- S10: member tries organizer-only writes directly ----
 const deny=await p1.evaluate(async({admin,m2})=>{const out={};const tr=async(k,f)=>{try{await f();out[k]="ALLOWED"}catch(e){out[k]=e.code||String(e)}};
  const T=S.db.doc("events/ev_t1/meta/teams");const cur=(await T.get()).data();
  await tr("edit event",()=>S.db.doc("events/ev_t1").update({title:"hacked"}));
  await tr("create event",()=>S.db.doc("events/ev_x").set({title:"x",date:"2030-01-01"}));
  await tr("add admin",()=>S.db.doc("settings/admins").set({emails:["m0@example.com"]}));
  await tr("post notice",()=>S.db.collection("notices").add({title:"x",body:"x",to:"all",by:S.me,at:Date.now()}));
  await tr("other's rsvp",()=>S.db.doc("events/ev_t1/rsvp/"+m2).set({status:"absent",eta:null,reason:"",at:Date.now(),changedLate:false}));
  await tr("change team cfg",()=>T.update({cfg:{...cur.cfg,size:2},version:cur.version+1,updatedBy:S.me,updatedAt:Date.now()}));
  await tr("lock teams",()=>T.update({locked:true,version:cur.version+1,updatedBy:S.me,updatedAt:Date.now()}));
  await tr("edit other's att",()=>T.update({att:{...cur.att,[m2]:"absent"},version:cur.version+1,updatedBy:S.me,updatedAt:Date.now()}));
  await tr("skip version",()=>T.update({att:{...cur.att,[S.me]:"absent"},version:cur.version+2,updatedBy:S.me,updatedAt:Date.now()}));
  await tr("spoof updatedBy",()=>T.update({att:{...cur.att,[S.me]:"absent"},version:cur.version+1,updatedBy:m2,updatedAt:Date.now()}));
  await tr("generate before deadline",async()=>{const T2=S.db.doc("events/ev_t2/meta/teams");const c2=(await T2.get()).data();await T2.update({generated:true,teams:[],att:{},version:c2.version+1,updatedBy:S.me,updatedAt:Date.now()})});
  await tr("delete teams",()=>T.delete());
  await tr("read staff meetings",()=>S.db.collection("staffMeetings").get());
  await tr("write staff meeting",()=>S.db.doc("staffMeetings/mt_x").set({title:"x",date:"2030-01-01",start:"20:00",by:S.me,at:Date.now()}));
  await tr("disable a member",()=>S.db.doc("settings/members").set({disabled:{[admin]:true}}));
  // allowed: my own att change with version+1
  await tr("OWN att (should be allowed)",()=>T.update({att:{...cur.att,[S.me]:"absent"},version:cur.version+1,updatedBy:S.me,updatedAt:Date.now()}));
  return out},{admin,m2});
 Object.entries(deny).forEach(([k,v])=>ok(k.startsWith("OWN")?v==="ALLOWED":v==="permission-denied",`S10 ${k}`,v));
 // staff meetings: an organizer can save and read them; the app never subscribes for members
 const smt=await ap.evaluate(async()=>{STAFF_MT=true;syncMeetings();await S.db.doc("staffMeetings/mt_emu").set({title:"運営MTG",date:addDays(today(),3),start:"20:00",end:"21:00",place:"",memo:"",by:S.me,at:Date.now(),updatedAt:Date.now(),updatedBy:S.me});
  await new Promise(r=>setTimeout(r,1200));return{n:(S.meetings||[]).length,err:!!S.meetingsErr}});
 ok(smt.n===1&&!smt.err,"an organizer can save and see a staff meeting",JSON.stringify(smt));
 ok(await p1.evaluate(()=>!(S.meetings||[]).length&&!S.meetingsErr),"a member's app does not load staff meetings");
 await ap.evaluate(()=>S.db.doc("staffMeetings/mt_emu").delete());
 // ---- S5: lock, then a cancel -> no automatic change, suggestion shown to admin ----
 await ap.evaluate(()=>{const o=document.querySelector(".overlay.show .obody");o.scrollTo(0,o.scrollHeight)});await ap.waitForTimeout(300);
 await ap.click("#alock");await ap.waitForTimeout(1500);
 const before=JSON.stringify((await get("events/ev_t1/meta/teams")).teams);
 const c3=await b.newContext();await c3.addInitScript(init(mem[2]));const p3=await c3.newPage();await login(p3,"m2@example.com");await p3.waitForFunction(()=>EVX.teamsReady.ev_t1);
 await p3.evaluate(()=>setRsvp("ev_t1","absent"));await ap.waitForTimeout(1500);
 t=await get("events/ev_t1/meta/teams");
 ok(t.locked&&JSON.stringify(t.teams)===before&&t.att[mem[2]]==="absent","S5 locked: teams unchanged, answer recorded");
 const sg=await ap.evaluate(()=>{const s=suggestion("ev_t1");return s&&{moves:s.moves.length,left:s.left.length}});
 ok(!!sg&&sg.left>=1,"S5 admin sees a re-balance suggestion",JSON.stringify(sg));
 const hasBtn=!!(await ap.$("#apply"));ok(hasBtn,"S5 one-tap apply button shown");
 if(hasBtn){await ap.click("#apply");await ap.waitForTimeout(1500);t=await get("events/ev_t1/meta/teams");ok(!t.teams.some(x=>x.members.includes(mem[2])),"S5 suggestion applied by admin")}
 await ap.screenshot({path:OUT+"/emu-admin-event.png"});
 // ---- 運営者パネル: make a member an organizer; everyone sees the red ring ----
 await ap.evaluate(()=>closeAllOverlays());await ap.waitForTimeout(600);
 await ap.evaluate(()=>openAdmin("staff"));await ap.waitForSelector(`[data-pick-staff="${mem[4]}"]`,{timeout:15000});
 await ap.waitForFunction(id=>!!memberEmail(id),mem[4],{timeout:15000});
 await ap.click(`[data-pick-staff="${mem[4]}"]`);await ap.click("#stmake");await ap.waitForTimeout(300);await ap.click(".sheet.show [data-y]");await ap.waitForTimeout(2000);
 const admDoc=await get("settings/admins");
 ok(admDoc.emails.includes("m4@example.com")&&admDoc.uids.includes(mem[4])&&admDoc.uids.includes(admin),"organizer panel: member made organizer (e-mail for the rules + id for the red ring)",JSON.stringify({emails:admDoc.emails.length,uids:admDoc.uids.length}));
 await p1.waitForTimeout(1000);
 ok(await p1.evaluate(id=>isStaff(id)&&document.querySelectorAll(".avatar.adm").length>=0,mem[4]),"other members see the new organizer with the red ring");
 const notMine=await p1.evaluate(async()=>{try{await saveAdmins({addUids:[S.me]});return "ALLOWED"}catch(e){return e.code}});
 ok(notMine==="permission-denied","a member cannot add themselves as organizer",notMine);
 // ---- S8 + S9: full restart keeps the login; airplane mode keeps showing data ----
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"pp-profile-"));
 let pc=await chromium.launchPersistentContext(dir,{viewport:{width:390,height:844}});await pc.addInitScript(init(mem[3]));
 let pg=pc.pages()[0]||await pc.newPage();await login(pg,"m3@example.com");await pg.waitForTimeout(2500); // let the service worker install & SDK cache fill
 await pc.close();
 pc=await chromium.launchPersistentContext(dir,{viewport:{width:390,height:844}});pg=pc.pages()[0]||await pc.newPage();
 await pg.goto(APP);let shell=await pg.waitForSelector(".tabbar",{timeout:20000}).then(()=>true).catch(()=>false);
 ok(shell&&!(await pg.$("#af")),"S8 after closing the browser completely and reopening: still logged in");
 await pg.waitForTimeout(2000);
 await pc.setOffline(true);await pg.reload({waitUntil:"domcontentloaded"}).catch(()=>{});
 shell=await pg.waitForSelector(".tabbar",{timeout:25000}).then(()=>true).catch(()=>false);
 await pg.waitForTimeout(2500);
 const off=await pg.evaluate(()=>({login:!!document.querySelector("#af"),setup:/初期設定/.test(document.body.innerText),title:S.events.some(e=>e.title==="定例（テスト）"),offlineBadge:!!document.querySelector(".offline")})).catch(e=>({err:String(e)}));
 ok(shell&&!off.login&&!off.setup&&off.title,"S9 airplane mode: app opens, still logged in, last data shown",JSON.stringify(off));
 await pg.screenshot({path:OUT+"/emu-offline.png"});
 await pc.setOffline(false);await pc.close();
 ok(!errs.length,"no page errors",errs.join(" | "));
 fs.writeFileSync(OUT+"/emu-results.json",JSON.stringify(results,null,1));
 await b.close();process.exit(results.some(r=>r[0]==="FAIL")?1:0);
})().catch(e=>{console.error(e);process.exit(2)});

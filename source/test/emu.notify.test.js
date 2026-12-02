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
 const verify=uid=>j(`${AU}/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-key`,{method:"POST",headers:{Authorization:"Bearer owner"},body:JSON.stringify({localId:uid,emailVerified:true})});
 const a1=await signUp("admin@example.com"),a2=await signUp("admin2@example.com");await verify(a1);await verify(a2);
 const mem=[];for(let i=0;i<6;i++)mem.push(await signUp(`m${i}@example.com`));
 await put("settings/admins",{emails:["admin@example.com","admin2@example.com"]});
 for(const [u,n] of [[a1,"運営 A"],[a2,"運営 B"],...mem.map((u,i)=>[u,"メンバー"+(i+1)])])await put(`profiles/${u}`,{id:u,name:n,bio:"-",university:"U",faculty:"F",grade:"1年",current:{exam:"TOEIC",value:"600"},target:{exam:"TOEIC",value:"800"},totalMinutes:0,createdAt:Date.now()-864e5});
 const st=Date.now()+13*36e5,d=new Date(st+9*36e5),date=d.toISOString().slice(0,10),start=d.toISOString().slice(11,16);
 await put("events/ev_n",{title:"リマインドの確認",date,start,end:start>"21:00"?"23:59":String(+start.slice(0,2)+2).padStart(2,"0")+start.slice(2),place:"201",status:"confirmed",note:"",deadlineH:3,overnight:false,createdAt:Date.now(),createdBy:a1});
 await put(`events/ev_n/rsvp/${mem[0]}`,{status:"going",eta:null,reason:"",at:Date.now(),changedLate:false});
 const b=await chromium.launch();const errs=[];
 const open=async(uid,email)=>{const c=await b.newContext({viewport:{width:390,height:844}});await c.addInitScript(`try{localStorage.setItem("ec-tut:${uid}","1");localStorage.setItem("pp-weekprompt:${weekMon()}","1");localStorage.setItem("ec-fb-known","1")}catch(e){}`);const pg=await c.newPage();pg.on("pageerror",e=>errs.push(e.message));await login(pg,email);return pg};
 // block the automatic relay until both organizer devices are ready, then fire both at the same moment
 const p1=await open(a1,"admin@example.com"),p2=await open(a2,"admin2@example.com");
 for(const pg of [p1,p2])await pg.waitForFunction(()=>S.isAdmin&&EVX.rsvpReady.ev_n);
 const sentBefore=await get("events/ev_n/meta/notify");
 await Promise.all([p1.evaluate(()=>{Object.keys(localStorage).filter(k=>k.startsWith("pp-relay:")).forEach(k=>localStorage.removeItem(k));return adminRelay()}),p2.evaluate(()=>{Object.keys(localStorage).filter(k=>k.startsWith("pp-relay:")).forEach(k=>localStorage.removeItem(k));return adminRelay()})]);
 await p1.waitForTimeout(1500);
 const list=await j(`${FS}:runQuery`,{method:"POST",headers:{Authorization:"Bearer owner"},body:JSON.stringify({structuredQuery:{from:[{collectionId:"notices"}]}})});
 const notes=list.filter(x=>x.document).map(x=>fromV({mapValue:{fields:x.document.fields}})).filter(n=>n.auto&&n.eid==="ev_n");
 ok(notes.length===1,"two organizer devices at the same moment -> the reminder notice is written once",`${notes.length} notice(s)`+(sentBefore?" (relay had already run once on login)":""));
 ok(notes[0]&&notes[0].to.length===7&&!notes[0].to.includes(mem[0]),"sent to the 7 people who have not answered (not to the one who did)",notes[0]&&String(notes[0].to.length));
 const nd=await get("events/ev_n/meta/notify");ok(nd&&nd.sent&&nd.sent.r24>0,"claim recorded in events/{id}/meta/notify",JSON.stringify(nd&&nd.sent));
 // a member receives it in the app (badge + notice) and cannot touch the claim document
 const m=await open(mem[1],"m1@example.com");await m.waitForTimeout(1500);
 const mv=await m.evaluate(async()=>{const r={};r.got=S.notices.some(n=>n.eid==="ev_n"&&n.auto&&noticeForMe(n));r.badge=noticeUnread();
  try{await S.db.doc("events/ev_n/meta/notify").set({sent:{}});r.write="ALLOWED"}catch(e){r.write=e.code}
  try{await S.db.collection("notices").add({title:"x",body:"x",to:"all",by:S.me,at:Date.now(),auto:true});r.notice="ALLOWED"}catch(e){r.notice=e.code}return r});
 ok(mv.got&&mv.badge>=1,"the member sees the reminder in お知らせ (unread badge)",JSON.stringify(mv));
 ok(mv.write==="permission-denied"&&mv.notice==="permission-denied","members cannot write the claim document or automatic notices");
 ok(!errs.length,"no page errors",errs.join(" | "));
 await b.close();process.exit(results.some(r=>r[0]==="FAIL")?1:0);
})().catch(e=>{console.error(e);process.exit(2)});

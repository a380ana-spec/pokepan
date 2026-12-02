// Runs against the Firebase Emulator (auth :9099, firestore :8081) and the app served at :8090 (?dev=1&emu=1).
// Scenarios: 3 (simultaneous RSVP), 5 (lock), 8 (stay logged in after a full restart), 9 (airplane mode), 10 (rules).
const {chromium}=require("playwright");const fs=require("fs");const path=require("path");const os=require("os");
const P="demo-pokepan",AU="http://127.0.0.1:9099",FS=`http://127.0.0.1:8081/v1/projects/${P}/databases/(default)/documents`;
const APP="http://localhost:8090/pokepan/?dev=1&emu=1";   // GitHub Pages project site = served under /<repo>/const OUT=process.env.OUT||"/tmp";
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
 const u=await signUp("m0@example.com");
 await put(`profiles/${u}`,{id:u,name:"メンバー1",bio:"-",university:"U",faculty:"F",grade:"1年",current:{exam:"TOEIC",value:"600"},target:{exam:"TOEIC",value:"800"},totalMinutes:0,createdAt:Date.now()-864e5});
 const date=jstDay(2);await put("events/ev_g",{title:"GitHub版の確認",date,start:"18:30",end:"20:30",place:"201",status:"confirmed",note:"",deadlineH:3,createdAt:Date.now()});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"pp-gh-"));const errs=[];
 let pc=await chromium.launchPersistentContext(dir,{viewport:{width:390,height:844}});
 await pc.addInitScript(`try{localStorage.setItem("ec-tut:${u}","1");localStorage.setItem("pp-weekprompt:${weekMon()}","1");localStorage.setItem("ec-fb-known","1")}catch(e){}`);
 let pg=pc.pages()[0]||await pc.newPage();pg.on("pageerror",e=>errs.push(e.message));
 await login(pg,"m0@example.com");await pg.waitForTimeout(2500);
 const sw=await pg.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();return r&&r.scope});
 ok(sw==="http://localhost:8090/pokepan/","service worker registered for the subpath",sw);
 const mf=await pg.evaluate(async()=>{const m=await (await fetch(document.querySelector('link[rel=manifest]').href)).json();return {start:new URL(m.start_url,document.querySelector('link[rel=manifest]').href).href,scope:new URL(m.scope,document.querySelector('link[rel=manifest]').href).href,icon:(await fetch(new URL(m.icons[0].src,document.querySelector('link[rel=manifest]').href))).status}});
 ok(mf.start==="http://localhost:8090/pokepan/#home"&&mf.scope==="http://localhost:8090/pokepan/"&&mf.icon===200,"manifest start_url / scope / icons resolve inside /pokepan/",JSON.stringify(mf));
 const assets=await pg.evaluate(async()=>{const out={};
  for(const l of document.querySelectorAll('link[rel~="icon"],link[rel="apple-touch-icon"]')){const r=await fetch(l.href);out[l.getAttribute("href")]=r.status}
  const og=document.querySelector('meta[property="og:image"]').content,tw=document.querySelector('meta[name="twitter:image"]').content;
  const r=await fetch(new URL(og,location.href));const bl=await r.blob();const im=await createImageBitmap(bl);out.og=r.status+" "+im.width+"x"+im.height;out.tw=tw===og;out.title=document.querySelector('meta[property="og:title"]').content;return out});
 ok(Object.entries(assets).filter(([k])=>!["og","tw","title"].includes(k)).every(([,v])=>v===200)&&assets.og==="200 1200x630"&&assets.tw&&assets.title==="Poke Pan","favicons, home-screen icon and link-preview image (1200x630) all load",JSON.stringify(assets));
 const links=await pg.evaluate(()=>["./#ev=ev_g","./#notice","./#home"].map(x=>new URL(x,"http://localhost:8090/pokepan/").href));
 ok(links.every(x=>x.startsWith("http://localhost:8090/pokepan/#")),"notification links open inside the app (not the domain root)",links.join(" "));
 await pg.evaluate(()=>{location.hash="#ev=ev_g"});await pg.waitForTimeout(1200);
 ok(await pg.evaluate(()=>S.overlays.some(o=>!o.closed&&o.ev==="ev_g")),"#ev= link opens the activity");
 await pc.close();
 pc=await chromium.launchPersistentContext(dir,{viewport:{width:390,height:844}});pg=pc.pages()[0]||await pc.newPage();pg.on("pageerror",e=>errs.push(e.message));
 await pg.goto(APP);const again=await pg.waitForSelector(".tabbar",{timeout:20000}).then(()=>true).catch(()=>false);
 ok(again&&!(await pg.$("#af")),"browser fully closed and reopened -> still logged in");
 await pg.waitForTimeout(1500);await pc.setOffline(true);await pg.reload({waitUntil:"domcontentloaded"}).catch(()=>{});
 const off=await pg.waitForSelector(".tabbar",{timeout:25000}).then(()=>true).catch(()=>false);await pg.waitForTimeout(2000);
 const st=await pg.evaluate(()=>({login:!!document.querySelector("#af"),ev:S.events.some(e=>e.id==="ev_g"),badge:!!document.querySelector(".offline")}));
 ok(off&&!st.login&&st.ev,"airplane mode: opens from /pokepan/, logged in, data shown",JSON.stringify(st));
 await pc.setOffline(false);await pc.close();
 ok(!errs.length,"no page errors",errs.join(" | "));
 process.exit(results.some(r=>r[0]==="FAIL")?1:0);
})().catch(e=>{console.error(e);process.exit(2)});

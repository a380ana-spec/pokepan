// The Cloudflare push server (source/push-worker, run with `wrangler dev`) against the Firebase Emulator's real rules:
// a member's sign-in token is accepted for their own device, organizers (settings/admins + verified e-mail) may /send,
// members may not; and the app itself (pushApi / broadcastPush) sends the token, so organizers need no 管理者キー.
const {chromium}=require("playwright");const http=require("http");const crypto=require("crypto");const path=require("path");const fs=require("fs");const os=require("os");const {spawn}=require("child_process");
const ece=require(path.join(__dirname,"../server/node_modules/http_ece"));
const P="demo-pokepan",AU="http://127.0.0.1:9099",FSB="http://127.0.0.1:8081",FS=`${FSB}/v1/projects/${P}/databases/(default)/documents`;
const APP="http://localhost:8090/index.html?dev=1&emu=1";
const results=[];const ok=(c,m,x="")=>{results.push([c?"PASS":"FAIL",m,x]);console.log((c?"PASS ":"FAIL ")+m+(x?" — "+x:""))};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
for(const k of ["HTTPS_PROXY","https_proxy","HTTP_PROXY","http_proxy"])delete process.env[k];
async function j(url,opt={}){const r=await fetch(url,{...opt,headers:{"Content-Type":"application/json",...(opt.headers||{})}});const t=await r.text();try{return JSON.parse(t)}catch(e){return t}}
const signUp=async email=>{const r=await j(`${AU}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`,{method:"POST",body:JSON.stringify({email,password:"password123",returnSecureToken:true})});if(!r.localId)throw new Error(JSON.stringify(r));return r.localId};
const signIn=async email=>(await j(`${AU}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`,{method:"POST",body:JSON.stringify({email,password:"password123",returnSecureToken:true})})).idToken;
const verify=uid=>j(`${AU}/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-key`,{method:"POST",headers:{Authorization:"Bearer owner"},body:JSON.stringify({localId:uid,emailVerified:true})});
const devices={},got={};
const push=http.createServer((req,res)=>{const id=req.url.slice(1);const ch=[];req.on("data",c=>ch.push(c));req.on("end",()=>{const d=devices[id];let msg=null;
 try{msg=JSON.parse(ece.decrypt(Buffer.concat(ch),{version:"aes128gcm",privateKey:d.ecdh,authSecret:d.auth}).toString())}catch(e){msg={error:e.message}}(got[id]=got[id]||[]).push(msg);res.writeHead(201);res.end()})});
const device=id=>{const e=crypto.createECDH("prime256v1");e.generateKeys();const a=crypto.randomBytes(16);devices[id]={ecdh:e,auth:a};
 return {endpoint:`http://127.0.0.1:${push.address().port}/${id}`,keys:{p256dh:e.getPublicKey().toString("base64url"),auth:a.toString("base64url")}}};
(async()=>{
 await new Promise(r=>push.listen(0,"127.0.0.1",r));
 await j(`${FSB}/emulator/v1/projects/${P}/databases/(default)/documents`,{method:"DELETE"});await j(`${AU}/emulator/v1/projects/${P}/accounts`,{method:"DELETE"});
 const org=await signUp("org@example.com");await verify(org);const mem=await signUp("mem@example.com");const unv=await signUp("unverified@example.com");
 await j(`${FS}/settings/admins`,{method:"PATCH",headers:{Authorization:"Bearer owner"},body:JSON.stringify({fields:{emails:{arrayValue:{values:[{stringValue:"org@example.com"},{stringValue:"unverified@example.com"}]}}}})});
 const tOrg=await signIn("org@example.com"),tMem=await signIn("mem@example.com"),tUnv=await signIn("unverified@example.com");
 const W=path.join(__dirname,"../push-worker"),port=8900+Math.floor(Math.random()*90),persist=fs.mkdtempSync(path.join(os.tmpdir(),"pp-wk-"));
 const wk=spawn(path.join(W,"node_modules/.bin/wrangler"),["dev","--port",String(port),"--ip","127.0.0.1","--persist-to",persist,"--var",`FIRESTORE_BASE:${FSB}`,"--var",`FIREBASE_PROJECT:${P}`,"--var","ALLOW_HTTP_ENDPOINTS:1"],{cwd:W,env:{...process.env,WRANGLER_SEND_METRICS:"false",CI:"1"},stdio:["ignore","pipe","pipe"]});
 let log="";wk.stdout.on("data",d=>log+=d);wk.stderr.on("data",d=>log+=d);let b=null;
 const end=code=>{try{wk.kill("SIGTERM")}catch(e){}(b?b.close():Promise.resolve()).finally(()=>setTimeout(()=>process.exit(code),300))};
 for(let i=0;i<120&&!/Ready on/.test(log);i++)await sleep(500);
 if(!/Ready on/.test(log)){console.log(log.slice(-2000));ok(false,"wrangler dev started");return end(1)}
 const WB=`http://127.0.0.1:${port}`;
 const call=async(p,body,token)=>{const r=await fetch(WB+"/api/push"+p,{method:"POST",headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},body:JSON.stringify(body||{})});return {status:r.status,...(await r.json().catch(()=>({})))}};
 const M=device("M"),O=device("O");
 ok((await call("/subscribe",{subscription:M,prefs:{}},tMem)).ok,"the rules accept a member's own sign-in token");
 ok((await call("/subscribe",{subscription:O,prefs:{}},"not-a-token")).status===401,"a made-up token is refused");
 ok((await call("/admin-check",{},tOrg)).ok,"an organizer (settings/admins, verified e-mail) is recognised by the rules");
 ok((await call("/admin-check",{},tMem)).status===403,"a member is not an organizer");
 ok((await call("/admin-check",{},tUnv)).status===403,"an organizer whose e-mail is not verified yet is not (same as the rules)");
 ok((await call("/send",{category:"notice",title:"x",body:"y"},tMem)).status===403,"a member can't send to everyone");
 const toV=v=>v===null?{nullValue:null}:typeof v==="boolean"?{booleanValue:v}:typeof v==="number"?(Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v}):typeof v==="string"?{stringValue:v}:Array.isArray(v)?{arrayValue:{values:v.map(toV)}}:{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,toV(x)]))}};
 const put=(p,d)=>j(`${FS}/${p}`,{method:"PATCH",headers:{Authorization:"Bearer owner"},body:JSON.stringify({fields:toV(d).mapValue.fields})});
 for(const [u,n] of [[org,"運営テスト"],[mem,"メンバーM"]])await put(`profiles/${u}`,{id:u,name:n,bio:"-",university:"U",faculty:"F",grade:"1年",current:{exam:"TOEIC",value:"600"},target:{exam:"TOEIC",value:"800"},totalMinutes:0,createdAt:Date.now()-864e5});
 // the app: an organizer signed in, no 管理者キー
 b=await chromium.launch();const pctx=await b.newContext({viewport:{width:390,height:844}});
 const wk0=(()=>{const d=new Date(Date.now()+9*36e5);d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10)})();
 await pctx.addInitScript(`try{localStorage.setItem("ec-tut:${org}","1");localStorage.setItem("pp-weekprompt:${wk0}","1");localStorage.setItem("ec-fb-known","1");localStorage.setItem("pp-rx-hint","1")}catch(e){}`);
 const pg=await pctx.newPage();const errs=[];pg.on("pageerror",e=>errs.push(e.message));
 await pg.goto(APP);await pg.waitForSelector("#af",{timeout:20000});
 await pg.click('#aseg button[data-m="login"]');await pg.fill("#ae","org@example.com");await pg.fill("#ap","password123");await pg.click("#ago");
 await pg.waitForFunction(()=>S.fbUser&&S.isAdmin,null,{timeout:20000}).catch(()=>{});
 const r=await pg.evaluate(async([wb,o])=>{const f=window.fetch.bind(window);window.fetch=(u,opt)=>typeof u==="string"&&u.startsWith("/api/push")?f(wb+u,opt):f(u,opt);   // only the push API (the database's own requests pass through untouched)
  const k=await (await fetch("/api/push/key")).json();PUSH.key=k.publicKey;PUSH.auth=k.auth;PUSH.server=true;
  const s=await pushApi("/subscribe",{subscription:o,memberId:S.me,prefs:{}});PUSH.sub={endpoint:"ep-this-device"};
  const can=pushCanSend(),noKey=!lsGet("ec-admin-token");
  const sent=await pushApi("/send",{category:"notice",title:"運営からのお知らせ",body:"アプリから送信",url:"./#notice"},true);
  return {s,can,noKey,sent,admin:S.isAdmin}},[WB,O]);
 for(let i=0;i<40&&!(got.O&&got.M);i++)await sleep(100);
 ok(r.s.ok&&r.admin,"the app subscribes its device with the signed-in token",JSON.stringify(r.s));
 ok(r.can&&r.noKey&&r.sent.ok&&r.sent.sent===2,"an organizer's app sends pushes without any 管理者キー",JSON.stringify(r.sent));
 ok(got.M&&got.M[0].title==="運営からのお知らせ"&&got.O&&got.O[0].body==="アプリから送信","both devices receive the organizer's notice");
 // chat: a message posted in the app is pushed to the chat's other members (the worker checks it with the real rules)
 await put("chats/grp_t",{type:"group",name:"テスト班",members:[org,mem],createdAt:Date.now(),lastAt:0,createdBy:org});
 await put("chats/grp_x",{type:"group",name:"別の班",members:[org,unv],createdAt:Date.now(),lastAt:0,createdBy:org});
 await pg.evaluate(()=>{try{localStorage.setItem("pp-rx-hint","1")}catch(e){}});
 const nM=(got.M||[]).length,nO=(got.O||[]).length;
 const say=async(room,text)=>{await pg.evaluate(r=>openRoom(r),room);await pg.waitForSelector("#mt",{timeout:10000});await pg.waitForTimeout(600);await pg.fill("#mt",text);await pg.click("#sendb")};
 await say("grp_t","See you tomorrow!");
 for(let i=0;i<80&&(got.M||[]).length<=nM;i++)await sleep(100);
 const cm=(got.M||[])[nM];
 ok(cm&&cm.title==="運営テスト（テスト班）"&&cm.body==="See you tomorrow!"&&cm.url==="./#room=grp_t"&&cm.category==="chat","a message sent in the app reaches the other member's phone (with the sender's name and the chat)",JSON.stringify(cm));
 await say("grp_x","only for another group");await sleep(1500);
 ok((got.M||[]).length===nM+1&&(got.O||[]).length===nO,"no push to people outside that chat, nor to the sender's own phone",`M ${(got.M||[]).length-nM}, O ${(got.O||[]).length-nO}`);
 ok(!errs.length,"no page errors",errs.join(" | "));
 end(results.some(x=>x[0]==="FAIL")?1:0);
})().catch(e=>{console.error(e);process.exit(2)});

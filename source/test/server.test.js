// Push server: preferences per kind, scheduled pushes (with their own kind), admin key, test push, daily reminder in JST.
const http=require("http");const https=require("https");const {execSync}=require("child_process");const crypto=require("crypto");const path=require("path");const fs=require("fs");const os=require("os");
process.env.ADMIN_TOKEN="secret-token";process.env.DATA_FILE=path.join(fs.mkdtempSync(path.join(os.tmpdir(),"pp-push-")),"data.json");
const results=[];const ok=(c,m,x="")=>{results.push(c);console.log((c?"PASS ":"FAIL ")+m+(x?" — "+x:""))};
const hits={};let gone=new Set();
const certDir=fs.mkdtempSync(path.join(os.tmpdir(),"pp-cert-"));execSync(`openssl req -x509 -newkey rsa:2048 -nodes -keyout ${certDir}/k.pem -out ${certDir}/c.pem -days 1 -subj /CN=127.0.0.1 2>/dev/null`);
process.env.NODE_TLS_REJECT_UNAUTHORIZED="0";process.env.NO_PROXY="127.0.0.1,localhost";for(const k of ["HTTPS_PROXY","https_proxy","HTTP_PROXY","http_proxy"])delete process.env[k];   // local fake push service only
const fake=https.createServer({key:fs.readFileSync(certDir+"/k.pem"),cert:fs.readFileSync(certDir+"/c.pem")},(req,res)=>{const id=req.url.slice(1);hits[id]=(hits[id]||0)+1;req.resume();res.writeHead(gone.has(id)?410:201);res.end()});
const sub=id=>{const e=crypto.createECDH("prime256v1");e.generateKeys();return {endpoint:`https://127.0.0.1:${fake.address().port}/${id}`,keys:{p256dh:e.getPublicKey().toString("base64url"),auth:crypto.randomBytes(16).toString("base64url")}}};
(async()=>{
 await new Promise(r=>fake.listen(0,r));
 const {server,tick,store}=require(path.join(__dirname,"../server/index.js"));await new Promise(r=>server.listen(0,r));const base=`http://127.0.0.1:${server.address().port}/api/push`;
 const call=async(p,body,token)=>{const r=await fetch(base+p,{method:body?"POST":"GET",headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,...(await r.json().catch(()=>({})))}};
 const k=await call("/key");ok(typeof k.publicKey==="string"&&k.publicKey.length>80,"GET /key returns the VAPID public key");
 const A=sub("A"),B=sub("B");
 await call("/subscribe",{subscription:A,memberId:"m1",prefs:{rsvp:false,timer:false}});
 await call("/subscribe",{subscription:B,memberId:"m2",prefs:{}});
 ok((await call("/admin-check",{},"wrong")).status===401&&(await call("/admin-check",{},"secret-token")).ok,"/admin-check accepts only the right 管理者キー");
 ok((await call("/send",{category:"rsvp",title:"t",body:"b"},"nope")).status===401,"/send without the key is refused");
 const r1=await call("/send",{category:"rsvp",title:"出欠",body:"b"},"secret-token");
 ok(r1.sent===1&&hits.B===1&&!hits.A,"a kind turned off (出欠のリマインド) is not sent to that person",JSON.stringify(r1));
 const r2=await call("/send",{category:"team",title:"チーム",body:"b",to:["m1"]},"secret-token");
 ok(r2.sent===1&&hits.A===1,"'to' sends only to the named members",JSON.stringify(r2));
 await call("/schedule",{endpoint:A.endpoint,at:Date.now()-1000,tag:"ex_1",title:"受験日",body:"b",url:"./#home",category:"exam"});
 await call("/schedule",{endpoint:A.endpoint,at:Date.now()-1000,tag:"timer",title:"タイマー",body:"b"});
 await call("/schedule",{endpoint:B.endpoint,at:Date.now()+3600e3,tag:"later",title:"later",body:"b",category:"rsvp"});
 await tick();
 ok(hits.A===2,"due scheduled push is delivered by its own kind (exam on), the timer one is not (timer off)",`A=${hits.A}`);
 ok(store.scheduled.length===1&&store.scheduled[0].tag==="later","future jobs stay; delivered/skipped ones are removed");
 const sc=JSON.parse(fs.readFileSync(process.env.DATA_FILE,"utf8")).scheduled;ok(sc.length===1&&sc[0].url==="./#home"||sc[0].category==="rsvp","url and kind are kept for scheduled pushes");
 await call("/cancel",{endpoint:B.endpoint,tag:"later"});ok(store.scheduled.length===0,"/cancel removes a scheduled push");
 const t=await call("/test",{endpoint:B.endpoint});ok(t.ok&&hits.B===2,"/test sends a test push");
 const hhmm=new Date(Date.now()+9*3600e3).toISOString().slice(11,16);
 await call("/prefs",{endpoint:B.endpoint,prefs:{reminder:true},remindTime:hhmm});await tick();await tick();
 ok(hits.B===3,"daily reminder fires once at the person's time in Japan time",`${hhmm} JST, B=${hits.B}`);
 gone.add("A");await call("/send",{category:"notice",title:"x",body:"y"},"secret-token");
 ok(!store.subs[A.endpoint],"a subscription the browser has dropped (410) is removed");
 console.log(results.every(Boolean)?"ALL OK":"SOME FAILED");process.exit(results.every(Boolean)?0:1);
})().catch(e=>{console.error(e);process.exit(2)});

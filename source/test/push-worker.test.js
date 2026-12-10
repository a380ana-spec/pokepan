// Push server on Cloudflare Workers (source/push-worker), run locally with `wrangler dev`:
// sign-in check through (fake) Firestore, organizers only for /send, kinds on/off, 'to', scheduled pushes on time,
// daily reminder, test push, dropped subscriptions, many devices at once, and the messages really decrypt.
const http=require("http");const crypto=require("crypto");const path=require("path");const fs=require("fs");const os=require("os");const {spawn}=require("child_process");
const ece=require(path.join(__dirname,"../server/node_modules/http_ece"));
const results=[];const ok=(c,m,x="")=>{results.push(c);console.log((c?"PASS ":"FAIL ")+m+(x?" — "+x:""))};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
for(const k of ["HTTPS_PROXY","https_proxy","HTTP_PROXY","http_proxy"])delete process.env[k];
const W=path.join(__dirname,"../push-worker");
// ---- fake push service: decrypts every message with the device's own keys ----
const devices={},got={};let gone=new Set();
const push=http.createServer((req,res)=>{const id=req.url.slice(1);const ch=[];req.on("data",c=>ch.push(c));req.on("end",()=>{
 const d=devices[id];let msg=null;try{msg=JSON.parse(ece.decrypt(Buffer.concat(ch),{version:"aes128gcm",privateKey:d.ecdh,authSecret:d.auth}).toString())}catch(e){msg={error:e.message}}
 (got[id]=got[id]||[]).push({at:Date.now(),msg,vapid:/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]{80,}$/.test(req.headers.authorization||""),enc:req.headers["content-encoding"]});
 res.writeHead(gone.has(id)?410:201);res.end()})});
const device=id=>{const e=crypto.createECDH("prime256v1");e.generateKeys();const a=crypto.randomBytes(16);devices[id]={ecdh:e,auth:a};
 return {endpoint:`http://127.0.0.1:${push.address().port}/${id}`,keys:{p256dh:e.getPublicKey().toString("base64url"),auth:a.toString("base64url")}}};
// ---- fake Firestore: answers like the real rules for the two documents the worker asks about ----
let fsReads=0;
const toV=v=>v===null?{nullValue:null}:typeof v==="boolean"?{booleanValue:v}:typeof v==="number"?(Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v}):typeof v==="string"?{stringValue:v}:Array.isArray(v)?{arrayValue:{values:v.map(toV)}}:{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,toV(x)]))}};
const docs={};   // documents the fake Firestore holds: chats (members only, like the rules) and profiles (anyone signed in)
const fsrv=http.createServer((req,res)=>{fsReads++;const t=(req.headers.authorization||"").replace(/^Bearer /,"");let p=null;try{p=JSON.parse(Buffer.from(t.split(".")[1],"base64url"))}catch(e){}
 const send=c=>{res.writeHead(c,{"Content-Type":"application/json"});res.end("{}")};
 if(!p||p.bad)return send(401);
 const m=decodeURIComponent(req.url).match(/documents\/(.+)$/);const doc=m?m[1]:"";
 if(doc.startsWith("data/users/"))return send(doc.split("/")[2]===p.user_id?404:403);
 if(doc==="emails/push-admin-check")return send(p.adm?404:403);
 if(docs[doc]){const rm=doc.match(/^chats\/([^/]+)/);if(rm&&!(docs["chats/"+rm[1]]||{members:[]}).members.includes(p.user_id))return send(403);res.writeHead(200,{"Content-Type":"application/json"});return res.end(JSON.stringify({name:doc,fields:toV(docs[doc]).mapValue.fields}))}
 if(/^(chats|profiles)\//.test(doc))return send(404);
 send(403)});
const tok=(uid,adm=false,extra={})=>[Buffer.from('{"alg":"RS256"}').toString("base64url"),Buffer.from(JSON.stringify({aud:"pokepan-91ae3",user_id:uid,exp:Math.floor(Date.now()/1e3)+3600,adm,...extra})).toString("base64url"),"sig"].join(".");
(async()=>{
 await new Promise(r=>push.listen(0,"127.0.0.1",r));await new Promise(r=>fsrv.listen(0,"127.0.0.1",r));
 const port=8700+Math.floor(Math.random()*200),persist=fs.mkdtempSync(path.join(os.tmpdir(),"pp-wk-"));
 const wk=spawn(path.join(W,"node_modules/.bin/wrangler"),["dev","--port",String(port),"--ip","127.0.0.1","--persist-to",persist,"--var",`FIRESTORE_BASE:http://127.0.0.1:${fsrv.address().port}`,"--var","ALLOW_HTTP_ENDPOINTS:1","--var","ADMIN_TOKEN:secret-token"],{cwd:W,env:{...process.env,WRANGLER_SEND_METRICS:"false",CI:"1"},stdio:["ignore","pipe","pipe"]});
 let log="";wk.stdout.on("data",d=>log+=d);wk.stderr.on("data",d=>log+=d);
 const end=code=>{try{wk.kill("SIGTERM")}catch(e){}setTimeout(()=>process.exit(code),500)};
 for(let i=0;i<120&&!/Ready on/.test(log);i++)await sleep(500);
 if(!/Ready on/.test(log)){console.log(log.slice(-2000));ok(false,"wrangler dev started");return end(1)}
 const base=`http://127.0.0.1:${port}/api/push`;
 const call=async(p,body,token)=>{const r=await fetch(base+p,{method:body?"POST":"GET",headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,...(await r.json().catch(()=>({})))}};
 const waitFor=async(f,ms=6000)=>{const t0=Date.now();while(Date.now()-t0<ms){if(f())return true;await sleep(50)}return f()};
 const m1=tok("m1"),m2=tok("m2"),org=tok("org1",true);

 const k=await call("/key");ok(typeof k.publicKey==="string"&&Buffer.from(k.publicKey,"base64url").length===65&&k.auth==="firebase","GET /key returns the server's public key (made on first use, kept inside Cloudflare)");
 const A=device("A"),B=device("B");
 ok((await call("/subscribe",{subscription:A,memberId:"m1",prefs:{}})).status===401,"without signing in, /subscribe is refused");
 ok((await call("/subscribe",{subscription:A,memberId:"m1",prefs:{}},tok("m1",false,{bad:true}))).status===401,"a token Firebase does not accept is refused");
 ok((await call("/subscribe",{subscription:A,memberId:"m1",prefs:{}},tok("m1",false,{aud:"another-project"}))).status===401,"a token from another Firebase project is refused");
 await call("/subscribe",{subscription:A,memberId:"someone-else",prefs:{rsvp:false,timer:false}},m1);
 await call("/subscribe",{subscription:B,memberId:"m2",prefs:{}},m2);
 ok((await call("/admin-check",{},m1)).status===403&&(await call("/admin-check",{},org)).ok&&(await call("/admin-check",{},"secret-token")).ok,"organizers (by the database rules, or the 管理者キー) pass /admin-check, members don't");
 ok((await call("/send",{category:"rsvp",title:"t",body:"b"},m2)).status===403,"a member can't /send");
 const r1=await call("/send",{category:"rsvp",title:"出欠のお願い",body:"明日の活動",url:"./#plan"},org);
 await waitFor(()=>got.B);
 ok(r1.sent===1&&got.B&&got.B.length===1&&!got.A,"a kind turned off (出欠) is not sent to that person",JSON.stringify(r1));
 const mb=got.B&&got.B[0];
 ok(mb&&mb.msg.title==="出欠のお願い"&&mb.msg.body==="明日の活動"&&mb.msg.url==="./#plan"&&mb.vapid&&mb.enc==="aes128gcm","the message decrypts on the device (aes128gcm) and is signed (VAPID)",JSON.stringify(mb&&mb.msg));
 const r2=await call("/send",{category:"team",title:"チーム",body:"b",to:["m1"]},org);await waitFor(()=>got.A);
 ok(r2.sent===1&&got.A&&got.A.length===1&&got.B.length===1,"'to' sends only to the named members (the member id comes from the sign-in, not from the request)");
 // scheduled pushes arrive on time
 const at=Date.now()+2500;
 await call("/schedule",{endpoint:A.endpoint,at,tag:"ex_1",title:"受験日",body:"b",url:"./#home",category:"exam"},m1);
 await call("/schedule",{endpoint:A.endpoint,at:Date.now()+1000,tag:"timer",title:"タイマー",body:"b"},m1);
 await call("/schedule",{endpoint:B.endpoint,at:Date.now()+3600e3,tag:"later",title:"later",body:"b",category:"rsvp"},m2);
 ok((await call("/schedule",{endpoint:B.endpoint,at:Date.now()+1000,tag:"x",title:"x",body:"x"},m1)).status===403,"a member can't schedule pushes on someone else's device");
 await waitFor(()=>got.A.length>=2,6000);
 const late=got.A[1]?got.A[1].at-at:null;
 ok(got.A.length===2&&got.A[1].msg.title==="受験日"&&got.A[1].msg.url==="./#home"&&late>=0&&late<1000,"a scheduled push arrives at its time (alarm), with its page",`${late} ms after the set time`);
 await sleep(800);
 ok(got.A.length===2,"the timer push is not sent (timer off for that person)");
 await call("/cancel",{endpoint:B.endpoint,tag:"later"},m2);
 const t=await call("/test",{endpoint:B.endpoint},m2);
 ok(t.ok&&got.B.length===2&&got.B[1].msg.title==="テスト通知","/test sends a test push right away");
 // daily reminder at the person's time (Japan time)
 const hhmm=new Date(Date.now()+9*3600e3).toISOString().slice(11,16);
 await call("/prefs",{endpoint:B.endpoint,prefs:{reminder:true},remindTime:hhmm},m2);
 await waitFor(()=>got.B.length>=3,4000);await call("/prefs",{endpoint:B.endpoint,prefs:{reminder:true},remindTime:hhmm},m2);await sleep(1500);
 ok(got.B.length===3&&got.B[2].msg.category==="reminder","daily reminder fires once at the person's time in Japan time",`${hhmm} JST, B got ${got.B.length}`);
 // chat messages: pushed to the chat's other members, checked against the database with the sender's own token
 docs["chats/r1"]={type:"group",name:"勉強会",members:["m1","m2"]};docs["profiles/m1"]={name:"メンバー1"};
 docs["chats/r1/messages/x1"]={by:"m1",text:"Hello! 明日よろしく",at:Date.now()};docs["chats/r1/messages/x2"]={by:"m2",text:"hi",at:Date.now()};
 docs["chats/r1/messages/old"]={by:"m1",text:"old",at:Date.now()-3600e3};
 const nB=got.B.length,nA=got.A.length;
 const c1=await call("/chat",{room:"r1",message:"x1"},m1);await waitFor(()=>got.B.length>nB);
 const cb=got.B[nB];
 ok(c1.ok&&c1.sent===1&&cb&&cb.msg.title==="メンバー1（勉強会）"&&cb.msg.body==="Hello! 明日よろしく"&&cb.msg.url==="./#room=r1"&&cb.msg.category==="chat"&&cb.msg.tag==="chat-r1","a chat message is pushed to the other member (name, chat, text, opens that chat)",JSON.stringify(c1)+" "+JSON.stringify(cb&&cb.msg));
 await sleep(300);ok(got.A.length===nA,"… but not to the sender's own device");
 const c2=await call("/chat",{room:"r1",message:"x1"},m1);ok(c2.ok&&c2.sent===0&&c2.duplicate,"the same message is never pushed twice",JSON.stringify(c2));
 ok((await call("/chat",{room:"r1",message:"x2"},m1)).status===403,"you can't push someone else's message");
 ok((await call("/chat",{room:"r1",message:"x1"},tok("m3"))).status===403,"someone outside the chat can't push to it (the database rules say no)");
 const c3=await call("/chat",{room:"r1",message:"old"},m1);ok(c3.ok&&c3.sent===0,"an old message is not pushed",JSON.stringify(c3));
 ok((await call("/chat",{room:"../x",message:"x1"},m1)).status===400,"bad room ids are refused");
 docs["chats/r1/messages/v1"]={by:"m1",text:"",audio:"data:audio/mp4;base64,AAAAGGZ0eXA=",dur:72,at:Date.now()};const nB2=got.B.length;
 const cv=await call("/chat",{room:"r1",message:"v1"},m1);await waitFor(()=>got.B.length>nB2);
 ok(cv.sent===1&&got.B[nB2]&&got.B[nB2].msg.body==="🎤 音声メッセージ（1:12）","a voice message is pushed as 🎤 音声メッセージ with its length",JSON.stringify(got.B[nB2]&&got.B[nB2].msg.body));
 await call("/prefs",{endpoint:B.endpoint,prefs:{reminder:true,chat:false},remindTime:hhmm},m2);
 docs["chats/r1/messages/x3"]={by:"m1",text:"second",at:Date.now()};const c4=await call("/chat",{room:"r1",message:"x3"},m1);await sleep(500);
 ok(c4.sent===0&&got.B.length===nB+2,"a member who turned チャット off gets no chat pushes",JSON.stringify(c4));
 await call("/prefs",{endpoint:B.endpoint,prefs:{reminder:true},remindTime:hhmm},m2);
 // many devices at once (a free Worker may only make 50 requests per call -> sent in batches)
 const many=[];for(let i=0;i<95;i++){const d=device("C"+i);many.push("C"+i);await call("/subscribe",{subscription:d,prefs:{}},tok("c"+i))}
 const t0=Date.now(),r3=await call("/send",{category:"notice",title:"お知らせ",body:"全員へ"},org);
 await waitFor(()=>many.every(id=>got[id]),15000);
 ok(r3.sent===97&&many.every(id=>got[id]&&got[id].length===1&&got[id][0].msg.title==="お知らせ"),"a notice to everyone reaches all 97 devices (in batches of 40)",`sent ${r3.sent}, ${many.filter(id=>got[id]).length}/95 extra devices in ${Date.now()-t0} ms`);
 // a device the browser dropped (410) is removed
 gone.add("A");await call("/send",{category:"notice",title:"x",body:"y",to:["m1"]},org);await sleep(800);
 ok((await call("/schedule",{endpoint:A.endpoint,at:Date.now()+1e4,tag:"z",title:"z",body:"z"},m1)).status===404,"a subscription the browser has dropped (410) is removed");
 await call("/unsubscribe",{endpoint:B.endpoint},m2);
 ok((await call("/test",{endpoint:B.endpoint},m2)).status===404,"/unsubscribe removes the device");
 ok(fsReads<=2*(4+95+2)+40,"sign-in checks are cached (few database reads)",`${fsReads} reads`);
 console.log(results.every(Boolean)?"ALL OK":"SOME FAILED");end(results.every(Boolean)?0:1);
})().catch(e=>{console.error(e);process.exit(2)});

// Reactions on chat messages, against the Firebase Emulator's real rules and the app at :8090 (?dev=1&emu=1):
// rules (only your own reaction, only the 6 kinds, text can't be changed, members only, new messages carry none),
// and two people's screens: long-press menu, chips, counts, switching, removing, live on the other phone.
const {chromium}=require("playwright");
const P="demo-pokepan",AU="http://127.0.0.1:9099",FS=`http://127.0.0.1:8081/v1/projects/${P}/databases/(default)/documents`;
const APP="http://localhost:8090/index.html?dev=1&emu=1";const OUT=process.env.OUT||"/tmp";
const results=[];const ok=(c,m,x="")=>{results.push([c?"PASS":"FAIL",m,x]);console.log((c?"PASS ":"FAIL ")+m+(x?" — "+x:""))};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
for(const k of ["HTTPS_PROXY","https_proxy","HTTP_PROXY","http_proxy"])delete process.env[k];
async function j(url,opt={}){const r=await fetch(url,{...opt,headers:{"Content-Type":"application/json",...(opt.headers||{})}});const t=await r.text();try{return JSON.parse(t)}catch(e){return t}}
const toV=v=>v===null?{nullValue:null}:typeof v==="boolean"?{booleanValue:v}:typeof v==="number"?(Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v}):typeof v==="string"?{stringValue:v}:Array.isArray(v)?{arrayValue:{values:v.map(toV)}}:{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,toV(x)]))}};
const fromV=v=>"nullValue"in v?null:"booleanValue"in v?v.booleanValue:"integerValue"in v?+v.integerValue:"doubleValue"in v?v.doubleValue:"stringValue"in v?v.stringValue:"arrayValue"in v?(v.arrayValue.values||[]).map(fromV):"mapValue"in v?Object.fromEntries(Object.entries(v.mapValue.fields||{}).map(([k,x])=>[k,fromV(x)])):undefined;
const put=(p,d)=>j(`${FS}/${p}`,{method:"PATCH",headers:{Authorization:"Bearer owner"},body:JSON.stringify({fields:toV(d).mapValue.fields})});
const get=async p=>{const r=await j(`${FS}/${p}`,{headers:{Authorization:"Bearer owner"}});return r.fields?fromV({mapValue:{fields:r.fields}}):null};
const signUp=async email=>{const r=await j(`${AU}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`,{method:"POST",body:JSON.stringify({email,password:"password123",returnSecureToken:true})});if(!r.localId)throw new Error(JSON.stringify(r));return r.localId};
const signIn=async email=>(await j(`${AU}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`,{method:"POST",body:JSON.stringify({email,password:"password123",returnSecureToken:true})})).idToken;
// write as a signed-in person, changing only the listed fields (like the app's update)
const patchAs=async(tok,path,data,mask)=>(await fetch(`${FS}/${path}?${mask.map(f=>"updateMask.fieldPaths="+encodeURIComponent(f)).join("&")}`,{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:"Bearer "+tok},body:JSON.stringify({fields:toV(data).mapValue.fields})})).status;
const createAs=async(tok,col,id,data)=>(await fetch(`${FS}/${col}?documentId=${id}`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+tok},body:JSON.stringify({fields:toV(data).mapValue.fields})})).status;
async function login(page,email){
 await page.goto(APP);await page.waitForSelector("#af",{timeout:20000});
 await page.click('#aseg button[data-m="login"]');await page.fill("#ae",email);await page.fill("#ap","password123");await page.click("#ago");
 await page.waitForSelector(".tabbar",{timeout:20000});await page.waitForFunction(()=>S.eventsReady&&S.profilesReady,null,{timeout:20000});
}
(async()=>{
 await j(`http://127.0.0.1:8081/emulator/v1/projects/${P}/databases/(default)/documents`,{method:"DELETE"});
 await j(`${AU}/emulator/v1/projects/${P}/accounts`,{method:"DELETE"});
 const u1=await signUp("r1@example.com"),u2=await signUp("r2@example.com"),u3=await signUp("r3@example.com");
 for(const [u,n] of [[u1,"メンバー1"],[u2,"メンバー2"],[u3,"メンバー3"]])await put(`profiles/${u}`,{id:u,name:n,bio:"-",university:"U",faculty:"F",grade:"1年",current:{exam:"TOEIC",value:"600"},target:{exam:"TOEIC",value:"800"},totalMinutes:0,createdAt:Date.now()-864e5});
 const now=Date.now();
 await put("chats/room_all",{type:"group",name:"全体チャット",members:[u1,u2,u3],createdAt:now-864e5,lastAt:now-6e4,lastText:"Nice to meet you",lastBy:u2,createdBy:u1});
 await put("chats/room_all/messages/msg_a",{by:u1,text:"Hello everyone",at:now-12e4});
 await put("chats/room_all/messages/msg_b",{by:u2,text:"Nice to meet you",at:now-6e4});
 await put("chats/dm_x",{type:"dm",members:[u1,u2],createdAt:now-864e5,lastAt:now-6e4,lastText:"secret",lastBy:u1,createdBy:u1});
 await put("chats/dm_x/messages/msg_d",{by:u1,text:"secret",at:now-6e4});
 const t1=await signIn("r1@example.com"),t2=await signIn("r2@example.com"),t3=await signIn("r3@example.com");
 const R=u=>"reactions.`"+u+"`";

 // ---- rules ----
 ok(await patchAs(t2,"chats/room_all/messages/msg_a",{reactions:{[u2]:"like"}},[R(u2)])===200,"rules: a member can add their own reaction (👍)");
 ok(await patchAs(t2,"chats/room_all/messages/msg_a",{reactions:{[u2]:"love"}},[R(u2)])===200,"rules: … and change it (❤️)");
 ok(await patchAs(t2,"chats/room_all/messages/msg_a",{reactions:{[u1]:"like"}},[R(u1)])===403,"rules: nobody can set someone else's reaction");
 ok(await patchAs(t2,"chats/room_all/messages/msg_a",{reactions:{[u2]:"poop"}},[R(u2)])===403,"rules: only the 6 kinds are allowed");
 ok(await patchAs(t2,"chats/room_all/messages/msg_a",{text:"changed",reactions:{[u2]:"like"}},["text",R(u2)])===403,"rules: reacting can't change the message text");
 ok(await patchAs(t3,"chats/dm_x/messages/msg_d",{reactions:{[u3]:"like"}},[R(u3)])===403,"rules: someone outside a private chat can't react there");
 ok(await createAs(t1,"chats/room_all/messages","msg_fake",{by:u1,text:"x",at:Date.now(),reactions:{[u2]:"like",[u3]:"like"}})===403,"rules: a new message can't come with ready-made reactions");
 ok(await patchAs(t2,"chats/room_all/messages/msg_a",{reactions:{[u2]:null}},[R(u2)])===200,"rules: a member can remove their own reaction");
 const a0=await get("chats/room_all/messages/msg_a");
 ok(a0.text==="Hello everyone"&&a0.reactions&&a0.reactions[u2]===null,"after the rule checks the message is unchanged and has no reaction",JSON.stringify(a0));

 // ---- two phones ----
 const b=await chromium.launch();const errs=[];
 const weekMon=()=>{const d=new Date(Date.now()+9*36e5);d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10)};
 const page=async(email,uid)=>{const ctx=await b.newContext({viewport:{width:390,height:844}});await ctx.addInitScript(`try{localStorage.setItem("ec-tut:${uid}","1");localStorage.setItem("pp-weekprompt:${weekMon()}","1");localStorage.setItem("ec-fb-known","1")}catch(e){}`);const pg=await ctx.newPage();pg.on("pageerror",e=>errs.push(e.message));await login(pg,email);
  await pg.evaluate(()=>openRoom("room_all"));await pg.waitForSelector('#msgs .msg[data-mid="msg_a"]',{timeout:15000});await pg.waitForTimeout(400);return pg};
 const p1=await page("r1@example.com",u1),p2=await page("r2@example.com",u2);
 const chips=(pg,mid)=>pg.evaluate(mid=>[...document.querySelectorAll(`#msgs .msg[data-mid="${mid}"] .rx`)].map(b=>b.textContent.replace(/\s/g,"").replace(/️/g,"")+(b.classList.contains("on")?"*":"")).join(" "),mid);
 const waitChips=async(pg,mid,want,ms=6000)=>{const t0=Date.now();let c="";while(Date.now()-t0<ms){c=await chips(pg,mid);if(c===want)return c;await sleep(100)}return c};
 const menu=async(pg,mid)=>{await pg.dispatchEvent(`#msgs .msg[data-mid="${mid}"] .bubble`,"contextmenu");await pg.waitForSelector(".rxpick button",{timeout:5000})};
 // m2 long-presses m1's message and picks 👍
 await menu(p2,"msg_a");
 const pick=await p2.evaluate(()=>[...document.querySelectorAll(".rxpick button")].map(b=>b.textContent).join(""));
 ok(pick==="👍❤️😂👏😢🙏","long-press menu offers 6 reactions",pick);
 let t0=Date.now();await p2.click('.rxpick button[data-k="like"]');
 let c2=await waitChips(p2,"msg_a","👍1*",3000);const fast=Date.now()-t0;
 ok(c2==="👍1*","my reaction shows under the message right away (highlighted as mine)",`${c2} in ${fast} ms`);
 let c1=await waitChips(p1,"msg_a","👍1");
 ok(c1==="👍1","the other person sees it live",c1);
 await p1.screenshot({path:OUT+"/react-1.png"});
 // m1 taps the 👍 chip to join in
 await p1.click('#msgs .msg[data-mid="msg_a"] .rx');
 c1=await waitChips(p1,"msg_a","👍2*");c2=await waitChips(p2,"msg_a","👍2*");
 ok(c1==="👍2*"&&c2==="👍2*","tapping a reaction under a message adds mine (count 2 on both phones)",`${c1} / ${c2}`);
 // m2 switches to ❤️ through the menu; the menu lists who reacted
 await menu(p2,"msg_a");
 const who=await p2.evaluate(()=>[...document.querySelectorAll(".rxwho .li")].map(x=>x.textContent.replace(/\s/g,"").replace(/​/g,"")).join(","));
 ok(/あなた👍/.test(who)&&/メンバー1👍/.test(who),"the menu shows who reacted with what",who);
 await p2.click('.rxpick button[data-k="love"]');
 c2=await waitChips(p2,"msg_a","👍1 ❤1*");c1=await waitChips(p1,"msg_a","👍1* ❤1");
 ok(c2==="👍1 ❤1*"&&c1==="👍1* ❤1","picking another one switches (one reaction per person)",`${c2} / ${c1}`);
 // m2 taps their ❤️ again to remove it
 await p2.click('#msgs .msg[data-mid="msg_a"] .rx.on');
 c2=await waitChips(p2,"msg_a","👍1");c1=await waitChips(p1,"msg_a","👍1*");
 ok(c2==="👍1"&&c1==="👍1*","tapping my own reaction again removes it",`${c2} / ${c1}`);
 // both react to the same message at the same moment: neither is lost
 await Promise.all([p1.evaluate(()=>reactMsg("room_all",{id:"msg_b",reactions:{}},"haha")),p2.evaluate(()=>reactMsg("room_all",{id:"msg_b",reactions:{}},"clap"))]);
 c1=await waitChips(p1,"msg_b","😂1* 👏1");c2=await waitChips(p2,"msg_b","😂1 👏1*");
 const db=await get("chats/room_all/messages/msg_b"),da=await get("chats/room_all/messages/msg_a");
 ok(c1==="😂1* 👏1"&&c2==="😂1 👏1*"&&db.reactions[u1]==="haha"&&db.reactions[u2]==="clap","two people reacting at the same moment: both kept",`${c1} / ${c2} ${JSON.stringify(db.reactions)}`);
 ok(da.text==="Hello everyone"&&da.reactions[u1]==="like"&&da.reactions[u2]===null&&db.text==="Nice to meet you","saved in the database as expected, text untouched",JSON.stringify(da.reactions));
 await p2.screenshot({path:OUT+"/react-2.png"});
 // ---- 既読 (read receipts) ----
 const seenTxt=(pg,mid)=>pg.evaluate(mid=>{const e=document.querySelector(`#msgs .msg[data-mid="${mid}"] .seen`);return e?e.textContent.replace(/\u200B/g,""):""},mid);
 const waitSeen=async(pg,mid,want,ms=8000)=>{const t0=Date.now();let c="";while(Date.now()-t0<ms){c=await seenTxt(pg,mid);if(c===want)return c;await sleep(150)}return c};
 ok(await waitSeen(p1,"msg_a","既読 1")==="既読 1","my message shows 既読 1 after one person opened the chat",await seenTxt(p1,"msg_a"));
 ok(await seenTxt(p2,"msg_a")==="","既読 is shown only on my own messages");
 const rs=await get("chats/room_all");
 ok(rs.seen&&rs.seen[u1]>0&&rs.seen[u2]>0&&!(u3 in rs.seen)&&rs.members.length===3&&rs.lastText==="Nice to meet you","read times are saved per person in the chat (other fields untouched)",JSON.stringify(Object.keys(rs.seen||{}).length));
 await menu(p1,"msg_a");const sw=await p1.evaluate(()=>{const d=document.querySelector(".seenwho");if(!d)return "";d.open=true;return d.textContent.replace(/\s|\u200B/g,"")});
 ok(/既読1人・未読1人/.test(sw)&&/メンバー2既読/.test(sw)&&/メンバー3未読/.test(sw),"the message menu lists who has read it and who has not",sw);
 await p1.keyboard.press("Escape");await p1.evaluate(()=>{const o=S.overlays.filter(x=>x.sheet&&!x.closed).pop();if(o)o.close()});await sleep(500);
 await p2.evaluate(()=>{const ta=document.querySelector(".overlay.show #mt");ta.value="Are you coming?";ta.dispatchEvent(new Event("input",{bubbles:true}))});await p2.click(".overlay.show #sendb");
 await sleep(800);const newId=await p2.evaluate(()=>{const m=[...document.querySelectorAll("#msgs .msg.mine")].pop();return m&&m.dataset.mid});
 ok(await waitSeen(p2,newId,"既読 1")==="既読 1","a new message is marked 既読 1 live while the other person has the chat open",await seenTxt(p2,newId));
 const bubbleTxt=await p2.evaluate(id=>document.querySelector(`#msgs .msg[data-mid="${id}"] .bubble`).textContent,newId);
 ok(!/既読/.test(bubbleTxt),"既読 is outside the message text (copy is unaffected)",bubbleTxt);
 // a 1-on-1 chat shows just 既読
 await put("chats/dm_x/messages/msg_e",{by:u2,text:"ok",at:Date.now()-1000});await put("chats/dm_x",{type:"dm",members:[u1,u2],createdAt:now-864e5,lastAt:Date.now()-1000,lastText:"ok",lastBy:u2,createdBy:u1});
 await p1.evaluate(()=>openRoom("dm_x"));await p1.waitForSelector('#msgs .msg[data-mid="msg_e"]',{timeout:10000});
 await p2.evaluate(()=>openRoom("dm_x"));await p2.waitForSelector('#msgs .msg[data-mid="msg_d"]',{timeout:10000});
 ok(await waitSeen(p1,"msg_d","既読")==="既読"&&await waitSeen(p2,"msg_e","既読")==="既読","1-on-1 chat: 既読 (no number) on both sides");
 await sleep(900); await p2.evaluate(()=>openRoom("room_all"));await p2.waitForSelector('.overlay.show #msgs .msg[data-mid="msg_a"] .rx',{timeout:10000});await sleep(900);
 // dark mode: chips stay readable
 await p2.emulateMedia({colorScheme:"dark"});await p2.waitForTimeout(300);
 const cr=await p2.evaluate(()=>{const b=document.querySelector(".overlay.show #msgs .rx");if(!b)return null;const cs=getComputedStyle(b),n=getComputedStyle(b.querySelector("b"));return {bg:cs.backgroundColor,fg:n.color}});
 const lum=c=>{const v=c.match(/\d+(\.\d+)?/g).slice(0,3).map(Number).map(x=>{x/=255;return x<=.03928?x/12.92:Math.pow((x+.055)/1.055,2.4)});return .2126*v[0]+.7152*v[1]+.0722*v[2]};
 const ratio=cr?((a,b2)=>(Math.max(a,b2)+.05)/(Math.min(a,b2)+.05))(lum(cr.bg),lum(cr.fg)):0;
 ok(ratio>=4.5,"count on the chip is readable in dark mode",`${ratio.toFixed(2)}:1`);
 await p2.screenshot({path:OUT+"/react-dark.png"});
 ok(!errs.length,"no page errors",errs.join(" | "));
 await b.close();
 console.log(results.every(r=>r[0]==="PASS")?"ALL OK":"SOME FAILED");process.exit(results.every(r=>r[0]==="PASS")?0:1);
})().catch(e=>{console.error(e);process.exit(2)});

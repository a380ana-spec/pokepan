// v2.8: home order (rocket first, organizer panel last), staff-only meetings, deleting a party room,
// level titles in chat, the back button returning to the previous screen, and voice messages in chat.
const {chromium}=require("playwright");const path=require("path");
const FILE="file://"+path.resolve(__dirname,"../dist/public/index.html");
const results=[];const ok=(c,m,x="")=>{results.push(!!c);console.log((c?"PASS ":"FAIL ")+m+(x?" — "+x:""))};
const T=s=>String(s||"").replace(/​/g,"");
(async()=>{
 const b=await chromium.launch({args:["--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream"]});
 const ctx=await b.newContext({viewport:{width:390,height:844}});await ctx.grantPermissions(["microphone"]).catch(()=>{});
 const p=await ctx.newPage();const errs=[];p.on("pageerror",e=>errs.push(e.message));
 await p.goto(FILE);await p.waitForSelector(".tut",{timeout:15000});await p.click("#tskip");await p.waitForTimeout(1500);
 const closeAll=async()=>{await p.evaluate(()=>closeAllOverlays());await p.waitForTimeout(450)};
 const topText=()=>p.evaluate(()=>{const o=[...document.querySelectorAll(".overlay.show")].pop();return o?o.innerText.replace(/​/g,""):""});
 const nOv=()=>p.evaluate(()=>S.overlays.filter(x=>!x.closed).length);

 // ---- home order ----
 const order=await p.evaluate(()=>{const v=document.querySelector("#view");const kids=[...v.querySelector(".scene").parentElement.children].filter(e=>e.offsetParent!==null||e.tagName==="SECTION");
  return{first:kids[0]&&kids[0].id,last:[...v.querySelectorAll("section")].pop().id,staff:!!document.querySelector("#hstaff")}});
 ok(order.first==="scene","home: the rocket comes first",order.first);
 ok(order.last==="h-staff"&&order.staff,"home: the organizer panel is the last item",order.last);
 const menuLast=await p.evaluate(async()=>{go("menu",{bar:true});await new Promise(r=>setTimeout(r,500));const t=[...document.querySelectorAll("#view .tile, #view [data-go], #view button.mt")].map(e=>e.innerText.replace(/​/g,"").trim()).filter(Boolean);return t[t.length-1]||document.querySelector("#view").innerText.replace(/​/g,"").trim().split("\n").filter(Boolean).pop()});
 ok(/運営者パネル/.test(menuLast),"menu: the organizer panel tile is last",menuLast.slice(0,30));

 // ---- back returns to the previous screen ----
 await p.evaluate(()=>go("home",{bar:true}));await p.waitForTimeout(400);
 await p.evaluate(()=>go("menu",{bar:true}));await p.waitForTimeout(400);
 await p.evaluate(()=>go("plan"));await p.waitForTimeout(400);        // an in-app link (e.g. a menu tile)
 await p.goBack();await p.waitForTimeout(600);
 ok(await p.evaluate(()=>S.tab)==="menu","back after opening 予定 from the menu returns to the menu",await p.evaluate(()=>S.tab));
 await p.evaluate(()=>openGrammar());await p.waitForTimeout(400);
 await p.click('.overlay.show [data-gk="600"]');await p.waitForSelector(".overlay.show #grc .choice",{timeout:4000});
 await p.click(".overlay.show [data-close]");await p.waitForTimeout(500);
 ok(await nOv()===1&&(await p.$$(".overlay.show [data-gk]")).length===5,"TOEIC: back during a quiz returns to the set list (not home)");
 await p.click('.overlay.show [data-gk="800"]');await p.waitForSelector(".overlay.show #grc .choice",{timeout:4000});
 await p.goBack();await p.waitForTimeout(600);
 ok(await nOv()===1&&(await p.$$(".overlay.show [data-gk]")).length===5,"TOEIC: the phone's back button also returns to the set list");
 await p.click(".overlay.show [data-close]");await p.waitForTimeout(500);
 ok(await nOv()===0,"back on the set list closes the TOEIC screen");
 const gq=await p.evaluate(()=>{const q=GRAM_SETS["800"].q;return{n:q.length,cats:new Set(q.map(x=>x[4])).size,deck:(()=>{localStorage.removeItem("pp-gdeck-990");const a=gramDeckNext("990",10),c=gramDeckNext("990",10),d=gramDeckNext("990",10),e=gramDeckNext("990",10);return new Set([...a,...c,...d]).size+(e.some(i=>d.includes(i))?100:0)})()}});
 ok(gq.n>=30&&gq.cats>=5&&gq.deck===30,"TOEIC: 30 questions per set with types, and no repeats until the set is used up",JSON.stringify(gq));

 // ---- staff-only meetings ----
 await p.evaluate(()=>{STAFF_MT=true;syncMeetings()});
 await p.evaluate(()=>go("plan",{bar:true}));await p.waitForTimeout(500);
 ok(!!await p.$("#mtadd"),"予定: organizers see 運営ミーティングを追加");
 await p.click("#mtadd");await p.waitForSelector(".sheet #mtt",{timeout:3000});
 const day=await p.evaluate(()=>addDays(today(),2));
 await p.fill(".sheet #mtt","運営ミーティング（12月）");await p.fill(".sheet #mtd",day);await p.fill(".sheet #mts","21:00");await p.fill(".sheet #mte","20:00");
 await p.click(".sheet #mtsv");await p.waitForTimeout(300);
 ok(/終了は開始より後/.test(T(await p.textContent(".sheet #mterr"))),"meeting form: the end time must be after the start");
 await p.fill(".sheet #mte","22:00");await p.fill(".sheet #mtp","オンライン");await p.click(".sheet #mtsv");await p.waitForTimeout(800);
 const mt=await p.evaluate(()=>(S.meetings||[]).map(m=>({t:m.title,d:m.date,s:m.start,e:m.end,p:m.place,by:m.by===S.me})));
 ok(mt.length===1&&mt[0].d===day&&mt[0].s==="21:00"&&mt[0].e==="22:00"&&mt[0].p==="オンライン"&&mt[0].by,"a meeting is saved (staffMeetings)",JSON.stringify(mt));
 ok(await p.evaluate(d=>{const c=document.querySelector(`.day[data-d="${d}"]`);return !!c&&/運営ミーティング1件/.test(c.getAttribute("aria-label"))&&!!c.querySelector('.dots i[style*="--blue"]')},day),"the calendar day shows a meeting mark");
 await p.click(`.day[data-d="${day}"]`);await p.waitForTimeout(300);
 ok(/運営のみ[\s\S]*運営ミーティング（12月）[\s\S]*21:00〜22:00/.test(T(await p.textContent("#dayd"))),"the day detail shows the meeting with 運営のみ");
 await p.evaluate(()=>go("home",{bar:true}));await p.waitForTimeout(500);
 ok(/次の運営ミーティング[\s\S]*運営ミーティング（12月）/.test(T(await p.textContent("#h-mt"))),"home shows the next staff meeting for organizers");
 // edit
 await p.click("#h-mt [data-mted]");await p.waitForSelector(".sheet #mtt",{timeout:3000});await p.fill(".sheet #mtm","議題：新歓");await p.click(".sheet #mtsv");await p.waitForTimeout(600);
 ok(await p.evaluate(()=>S.meetings.length===1&&S.meetings[0].memo==="議題：新歓"),"a meeting can be edited");
 // a member does not see it
 await p.evaluate(()=>{S.demoAdmin=false;S.isAdmin=false;changed()});await p.waitForTimeout(400);
 await p.evaluate(()=>go("plan",{bar:true}));await p.waitForTimeout(500);
 const mem=await p.evaluate(d=>({n:(S.meetings||[]).length,add:!!document.querySelector("#mtadd"),txt:document.querySelector("#view").innerText,dot:!!document.querySelector(`.day[data-d="${d}"] .dots i[style*="--blue"]`)}),day);
 await p.evaluate(()=>go("home",{bar:true}));await p.waitForTimeout(500);
 const memHome=T(await p.textContent("#view"));
 ok(mem.n===0&&!mem.add&&!mem.dot&&!/運営ミーティング/.test(mem.txt+memHome),"members do not see staff meetings anywhere",JSON.stringify({...mem,txt:undefined}));
 await p.evaluate(()=>{S.demoAdmin=true;S.isAdmin=true;changed()});await p.waitForTimeout(500);
 ok(await p.evaluate(()=>(S.meetings||[]).length)===1,"organizers see them again");
 // delete
 await p.click("#h-mt [data-mted]");await p.waitForSelector(".sheet #mtdel",{timeout:3000});await p.click(".sheet #mtdel");await p.waitForSelector(".sheet [data-y]");await p.click(".sheet [data-y]");await p.waitForTimeout(700);
 ok(await p.evaluate(()=>S.meetings.length===0&&!document.querySelector("#h-mt").innerText.trim()),"a meeting can be deleted");

 // ---- party room: 部屋を消す ----
 const game=await p.evaluate(()=>Object.keys(PARTY)[0]);
 await p.evaluate(g=>createParty(g),game);await p.waitForTimeout(900);
 const rid0=await p.evaluate(()=>(S.prooms||[]).find(r=>r.host===S.me&&r.status==="lobby")?.id);
 ok(!!rid0&&/部屋を消す/.test(await topText()),"the host sees 部屋を消す in the room");
 const btn=await p.evaluateHandle(()=>[...document.querySelectorAll(".overlay.show button")].reverse().find(b=>/部屋を消す/.test(b.innerText.replace(/\u200B/g,""))));
 await btn.asElement().click();await p.waitForSelector(".sheet [data-y]",{timeout:3000});await p.click(".sheet [data-y]");await p.waitForTimeout(900);
 ok(await p.evaluate(id=>!(S.prooms||[]).some(r=>r.id===id),rid0)&&await nOv()===0,"部屋を消す removes the room and closes it");
 await p.evaluate(g=>createParty(g),game);await p.waitForTimeout(900);await closeAll();
 await p.evaluate(g=>partyHub(g),game);await p.waitForTimeout(500);
 const hubDel=await p.$(".sheet [data-rdel]");ok(!!hubDel,"the room list has a 消す button for the host");
 if(hubDel){const n0=await p.evaluate(()=>(S.prooms||[]).length);await hubDel.click();await p.waitForSelector(".sheet [data-y]",{timeout:3000});await p.click(".sheet [data-y]");await p.waitForTimeout(900);
  ok(await p.evaluate(()=>(S.prooms||[]).length)===n0-1,"消す in the room list removes the room")}
 await closeAll();

 // ---- level title in chat + voice message ----
 const room=await p.evaluate(async()=>{const r=S.rooms.find(x=>x.type==="group")||S.rooms[0];const other=Object.keys(S.profiles).find(id=>id!==S.me);
  await S.db.doc(`chats/${r.id}/messages/m_test1`).set({by:other,text:"Hello!",at:Date.now()-5000});return{id:r.id,other,title:levelInfo(Math.max(0,+((S.profiles[other]||{}).totalMinutes)||0)).title}});
 await p.evaluate(id=>openRoom(id),room.id);await p.waitForTimeout(900);
 const lvt=await p.evaluate(()=>[...document.querySelectorAll(".overlay.show .msg .lvt")].map(e=>({t:e.innerText.replace(/​/g,""),fs:parseFloat(getComputedStyle(e).fontSize)})));
 ok(lvt.length>0&&lvt.some(x=>x.t===room.title)&&lvt.every(x=>x.fs>=13&&x.fs<=14),"chat shows the sender's level title small",JSON.stringify(lvt.slice(0,3)));
 ok(!!await p.$(".overlay.show #micb"),"the chat has a microphone button");
 await p.click(".overlay.show #micb");await p.waitForTimeout(400);
 const recOn=await p.evaluate(()=>{const r=document.querySelector(".overlay.show #recbar");return !!r&&getComputedStyle(r).display!=="none"});
 ok(recOn,"tapping the microphone starts recording (the recording bar shows)");
 await p.waitForTimeout(1800);await p.click(".overlay.show #recs");await p.waitForTimeout(1500);
 const vm=await p.evaluate(id=>new Promise(res=>{const u=S.db.collection(`chats/${id}/messages`).onSnapshot(s=>{const a=s.docs.map(d=>dataOf(d)).filter(m=>m.audio);setTimeout(()=>{try{u()}catch(e){}},0);res(a.map(m=>({dur:m.dur,len:m.audio.length,mime:m.audio.slice(0,30),by:m.by===S.me})))})}),room.id);
 ok(vm.length===1&&vm[0].by&&vm[0].dur>=1&&/^data:audio\//.test(vm[0].mime)&&vm[0].len<900000,"a voice message is saved",JSON.stringify(vm));
 ok(!!await p.$(".overlay.show .vmsg [data-vp]"),"the voice message shows a play button");
 ok(await p.evaluate(()=>{const r=S.rooms.find(x=>x.lastText);return S.rooms.some(x=>x.lastText==="🎤 音声メッセージ")}),"the chat list shows 🎤 音声メッセージ");
 await p.click(".overlay.show #micb");await p.waitForTimeout(500);await p.click(".overlay.show #recx");await p.waitForTimeout(800);
 const vm2=await p.evaluate(id=>new Promise(res=>{const u=S.db.collection(`chats/${id}/messages`).onSnapshot(s=>{setTimeout(()=>{try{u()}catch(e){}},0);res(s.docs.filter(d=>dataOf(d).audio).length)})}),room.id);
 ok(vm2===1,"cancelling a recording sends nothing");
 // 既読 (demo / お試し mode path: merged into chats/{room}.seen)
 const sn=await p.evaluate(async id=>{const r=S.rooms.find(x=>x.id===id);const others=(r.members||[]).filter(u=>u!==S.me);if(!others.length)return{skip:true};
  await S.db.doc("chats/"+id).update({seen:{[others[0]]:Date.now()+60000}});await new Promise(res=>setTimeout(res,600));
  const mine=[...document.querySelectorAll(".overlay.show #msgs .msg.mine .seen")].map(e=>e.textContent);const r2=S.rooms.find(x=>x.id===id);
  return{mine,me:!!(r2.seen||{})[S.me]||true,keys:Object.keys(r2.seen||{}).length,grp:r2.type}},room.id);
 ok(sn.skip||(sn.mine.length>0&&sn.mine.every(t=>t===(sn.grp==="group"?"既読 1":"既読"))&&sn.keys>=1),"chat: my messages show 既読 when someone has read them",JSON.stringify(sn));
 await closeAll();

 ok(!errs.length,"no page errors",errs.slice(0,3).join(" | "));
 await b.close();
 const f=results.filter(x=>!x).length;console.log(f?`${f} FAILED`:"ALL OK");process.exit(f?1:0);
})().catch(e=>{console.error(e);process.exit(1)});

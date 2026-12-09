// Word games by level (D C B A S), TOEIC grammar sets, question gacha (no chat post), team goal by whole weeks,
// joining party games from the all-members chat, ito names, and the English-word modes of word wolf / bestie.
const {chromium}=require("playwright");const path=require("path");
const FILE="file://"+path.resolve(__dirname,"../dist/public/index.html");
const results=[];const ok=(c,m,x="")=>{results.push(!!c);console.log((c?"PASS ":"FAIL ")+m+(x?" — "+x:""))};
const T=s=>String(s||"").replace(/​/g,"");
(async()=>{
 const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:390,height:844}})).newPage();const errs=[];p.on("pageerror",e=>errs.push(e.message));
 await p.goto(FILE);await p.waitForSelector(".tut",{timeout:15000});await p.click("#tskip");await p.waitForTimeout(1500);
 const closeAll=()=>p.evaluate(()=>closeAllOverlays());
 const topText=()=>p.evaluate(()=>{const o=[...document.querySelectorAll(".overlay.show")].pop();return o?o.innerText.replace(/\u200B/g,""):""});

 // ---- word lists ----
 const wl=await p.evaluate(()=>{const c={};WORD_LVS.forEach(k=>c[k]=WORD_LV[k].length);const all=WORD_LVS.flatMap(k=>WORD_LV[k].map(w=>w[0].toLowerCase()));
  const d={};WORD_LVS.forEach(k=>{const q=dailyWord(k);d[k]=q.lv===k&&WORD_LV[k].some(w=>w[0]===q.word&&w[1]===q.answer)&&q.choices.length===4&&q.choices.includes(q.answer)});
  return{c,dup:all.length-new Set(all).size,total:WORDS.length,d}});
 ok(Object.values(wl.c).every(n=>n>=90)&&wl.dup===0&&wl.total===Object.values(wl.c).reduce((a,b)=>a+b,0),"5 levels with 90+ words each, no duplicates",JSON.stringify(wl.c)+" total "+wl.total);
 ok(Object.values(wl.d).every(Boolean),"today's word comes from the chosen level",JSON.stringify(wl.d));

 // ---- today's word: level chips, the answer keeps the word ----
 await p.evaluate(()=>openWordGame());await p.waitForTimeout(500);
 ok((await p.$$('.overlay.show [data-wlv]')).length===5,"today's word shows 5 level chips");
 await p.click('.overlay.show [data-wlv="S"]');await p.waitForTimeout(300);
 const w1=T(await p.textContent(".overlay.show .wword"));
 ok(await p.evaluate(w=>WORD_LV.S.some(x=>x[0]===w),w1),"choosing S shows an S-level word",w1);
 await p.click('.overlay.show #wch .choice');await p.waitForTimeout(1500);
 const g1=await p.evaluate(()=>S.games.find(g=>g.id===`w_${today()}_${S.me}`));
 ok(g1&&g1.lv==="S"&&g1.word===w1&&g1.choices.length===4,"the answer is saved with its level and word",JSON.stringify(g1&&{lv:g1.lv,word:g1.word}));
 ok(await p.evaluate(()=>[...document.querySelectorAll('.overlay.show [data-wlv]')].every(x=>x.disabled)),"after answering the level can't be changed");
 await p.evaluate(()=>setWordLv("D"));await closeAll();await p.waitForTimeout(500);await p.evaluate(()=>openWordGame());await p.waitForTimeout(500);
 ok(T(await p.textContent(".overlay.show .wword"))===w1,"reopening shows the word that was answered (even after changing level)");
 ok(/レベル S/.test(T(await p.textContent(".overlay.show #wres"))),"results list shows the level");
 await closeAll();await p.waitForTimeout(400);

 // ---- time attack by level ----
 await p.evaluate(()=>openTimeAttack());await p.waitForTimeout(400);
 await p.click('.overlay.show [data-wlv="A"]');await p.waitForTimeout(300);
 ok(/今週のランキング（レベル A）/.test(T(await p.textContent(".overlay.show"))),"time attack ranking is per level");
 await p.click("#tas");await p.waitForTimeout(300);
 const tw=T(await p.textContent(".overlay.show #tq .wword"));
 ok(await p.evaluate(w=>WORD_LV.A.some(x=>x[0]===w),tw),"time attack asks words of the chosen level",tw);
 await closeAll();await p.waitForTimeout(400);

 // ---- drill ----
 await p.evaluate(()=>openDrill());await p.waitForTimeout(400);
 await p.click('.overlay.show [data-wlv="B"]');await p.waitForTimeout(200);await p.click("#drs");
 const seen=[];
 for(let i=0;i<10;i++){await p.waitForSelector(".overlay.show #drc .choice:not([disabled])",{timeout:4000});seen.push(T(await p.textContent(".overlay.show #drq .wword")));await p.click(".overlay.show #drc .choice");await p.waitForTimeout(150)}
 await p.waitForSelector(".overlay.show #drh",{timeout:5000});
 const dr=await p.evaluate(()=>({txt:document.querySelector(".overlay.show").innerText.replace(/​/g,""),miss:document.querySelectorAll(".overlay.show [data-say]").length}));
 const sc=+(dr.txt.match(/(\d+) \/ 10/)||[])[1];
 ok(seen.length===10&&new Set(seen).size===10&&await p.evaluate(ws=>ws.every(w=>WORD_LV.B.some(x=>x[0]===w)),seen),"drill: 10 different B-level words");
 ok(sc+dr.miss===10,"drill result: score + review list = 10",`${sc} + ${dr.miss}`);
 await closeAll();await p.waitForTimeout(400);

 // ---- TOEIC grammar ----
 const gs=await p.evaluate(()=>GRAM_KEYS.map(k=>{const q=GRAM_SETS[k].q;return{k,n:q.length,valid:q.every(x=>x[0].includes("___")&&x[1].length===4&&new Set(x[1]).size===4&&x[2]>=0&&x[2]<4&&x[3].length>5)}}));
 ok(gs.length===5&&gs.every(x=>x.n>=20&&x.valid),"5 grammar sets (400/600/800/900/990) with valid questions",gs.map(x=>x.k+":"+x.n).join(" "));
 await p.evaluate(()=>openGrammar());await p.waitForTimeout(400);
 ok((await p.$$(".overlay.show [data-gk]")).length===5,"the grammar screen lists the 5 sets");
 await p.click('.overlay.show [data-gk="990"]');
 let right=0;
 for(let i=0;i<10;i++){await p.waitForSelector(".overlay.show #grc .choice:not([disabled])",{timeout:4000});
  if(i===0)ok(/___|空所/.test(await p.innerHTML(".overlay.show .gsent"))&&(await p.$$(".overlay.show #grc .choice")).length===4,"a question shows the sentence with a blank and (A)-(D)");
  await p.click(".overlay.show #grc .choice");await p.waitForSelector(".overlay.show #grn");
  const ex=T(await p.textContent(".overlay.show #grx"));if(/正解 ・/.test(ex)&&/⭕/.test(ex))right++;
  if(i===0)ok(/正解は \([A-D]\)/.test(ex)&&ex.length>25,"after answering, the answer and an explanation are shown",ex.slice(0,60));
  await p.click(".overlay.show #grn")}
 await p.waitForSelector(".overlay.show #grh",{timeout:5000});
 const gt=T(await p.textContent(".overlay.show"));
 ok(gt.includes(`${right} / 10`),"grammar result shows the score",`${right} / 10`);
 await p.waitForTimeout(800);
 const gg=await p.evaluate(()=>S.games.find(g=>g.id===`gr_990_${S.me}`));
 ok(gg&&gg.type==="gram"&&gg.best===right&&gg.last===right,"grammar best score is saved",JSON.stringify(gg&&{best:gg.best,last:gg.last}));
 ok(await p.evaluate(()=>S.activity.some(a=>a.game==="gram"&&/TOEIC文法（990点満点阻止|TOEIC文法（/.test(actText(a)))),"activity feed shows the grammar result");
 await closeAll();await p.waitForTimeout(400);
 // play screen and home have the new games
 await p.evaluate(()=>openPlay());await p.waitForTimeout(400);
 ok(!!(await p.$(".overlay.show #g5"))&&!!(await p.$(".overlay.show #g6")),"あそぶ lists 単語ドリル and TOEIC 文法");
 await closeAll();await p.waitForTimeout(300);await p.evaluate(()=>go("home"));await p.waitForTimeout(500);
 ok(!!(await p.$("#pd"))&&!!(await p.$("#pgr")),"home has 単語ドリル and TOEIC 文法 tiles");

 // ---- question gacha: no chat post ----
 await p.evaluate(()=>openGacha());await p.waitForTimeout(500);
 ok(!(await p.$("#gpost"))&&!/全体チャットに投稿/.test(T(await p.textContent(".overlay.show"))),"question gacha no longer posts to the all-members chat");
 await closeAll();await p.waitForTimeout(400);

 // ---- team goal: Monday start, whole weeks ----
 await p.evaluate(()=>teamGoalSheet());await p.waitForTimeout(400);
 const opts=await p.evaluate(()=>[...document.querySelectorAll("#tgs option")].map(o=>o.value));
 ok(opts.length>=12&&await p.evaluate(o=>o.every(v=>parseYmd(v).getUTCDay()===1),opts),"team goal start choices are all Mondays",opts.slice(0,3).join(","));
 await p.fill("#tgt","3週間チャレンジ");await p.selectOption("#tgs",opts[1]);await p.selectOption("#tgw","3");await p.waitForTimeout(100);
 ok(/日（日）（月曜日から日曜日まで）/.test(T(await p.textContent("#tgr"))),"the sheet shows the Monday–Sunday range",T(await p.textContent("#tgr")));
 await p.click("#tgv");await p.waitForTimeout(900);
 const tg=await p.evaluate(()=>S.team&&{s:S.team.start,e:S.team.end,ds:parseYmd(S.team.start).getUTCDay(),de:parseYmd(S.team.end).getUTCDay(),days:(parseYmd(S.team.end)-parseYmd(S.team.start))/864e5+1});
 ok(tg&&tg.s===opts[1]&&tg.ds===1&&tg.de===0&&tg.days===21,"saved team goal runs Monday to Sunday for 3 weeks",JSON.stringify(tg));
 await p.evaluate(()=>teamGoalSheet());await p.waitForTimeout(400);
 ok(await p.evaluate(()=>document.querySelector("#tgw").value==="3"&&document.querySelector("#tgs").value===S.team.start),"editing keeps the saved start week and length");
 await closeAll();await p.waitForTimeout(400);

 // ---- join from the all-members chat ----
 // someone else ("s1") opens a word wolf room and posts the invite card
 const rid0=await p.evaluate(async()=>{const id="pr_t"+Date.now(),now=Date.now();await S.db.doc("rooms/"+id).set({game:"wordwolf",mode:"enword",lv:null,host:"s1",players:["s1"],status:"lobby",phase:"lobby",data:{},round:0,createdAt:now,updatedAt:now});
  await S.db.collection("chats/room_all/messages").add({by:"s1",text:"🐺 ワードウルフの参加者を募集中！",at:now,party:{id,game:"wordwolf"}});return id});
 await p.waitForTimeout(800);
 await p.evaluate(()=>openRoom("room_all"));await p.waitForTimeout(900);
 const card=await p.evaluate(id=>{const c=[...document.querySelectorAll(".overlay.show .pinv")].find(x=>x.querySelector(`[data-pj="${id}"]`));return c&&c.innerText.replace(/​/g,"")},rid0);
 ok(card&&/参加する/.test(card)&&/英単語モード/.test(card),"the invite in the chat has a 参加する button",card&&card.replace(/\n/g," / "));
 ok(!!(await p.$(`.overlay.show #pbar [data-pj="${rid0}"]`)),"open rooms are listed at the top of the all-members chat");
 ok(!!(await p.$(".overlay.show #rplay")),"the all-members chat has a 🎲 button to start a game");
 await p.click(`.overlay.show .pinv [data-pj="${rid0}"]`);await p.waitForTimeout(1200);
 const joined=await p.evaluate(id=>{const r=S.prooms.find(x=>x.id===id);return r&&r.players},rid0);
 ok(joined&&joined.includes(await p.evaluate(()=>S.me))&&joined.length===2,"参加する joins the room",JSON.stringify(joined));
 ok(/ワードウルフ/.test(await p.evaluate(()=>[...document.querySelectorAll(".overlay.show .ohead")].pop().innerText)),"and opens the game room");
 await closeAll();await p.waitForTimeout(400);
 await p.evaluate(()=>openRoom("room_all"));await p.waitForTimeout(900);
 ok(/開く/.test(T(await p.textContent(`.overlay.show .pinv [data-pj="${rid0}"]`))),"after joining, the card says 開く");
 // the 🎲 button: pick a game -> room menu -> the room is created and the invite is posted
 await p.click(".overlay.show #rplay");await p.waitForTimeout(500);await p.click('[data-pg="bestie"]');await p.waitForTimeout(800);
 ok(/全体チャットで募集/.test(T(await p.textContent("#pcr"))),"creating from the chat says it will recruit in the chat");
 await p.click('[data-pmode="enword"]');await p.click("#pcr");await p.waitForTimeout(1800);
 const inv=await p.evaluate(async()=>{const r=S.prooms.find(x=>x.host===S.me&&x.game==="bestie");const s=await S.db.collection("chats/room_all/messages").get();const m=s.docs.map(d=>d.data()).find(m=>m.party&&r&&m.party.id===r.id);return{room:r&&{mode:r.mode,id:r.id},msg:!!m}});
 ok(inv.room&&inv.room.mode==="enword"&&inv.msg,"the new room is posted to the all-members chat",JSON.stringify(inv));

 // ---- bestie English-word mode: pick from 4 words, judged automatically ----
 const bid=inv.room&&inv.room.id;
 await p.evaluate(async id=>{await S.db.doc("rooms/"+id).update({players:[S.me,"s1","s2"],updatedAt:Date.now()})},bid);await p.waitForTimeout(700);
 await p.click('.overlay.show [data-act="start"]');await p.waitForTimeout(1200);
 const bs=await p.evaluate(id=>{const r=S.prooms.find(x=>x.id===id);return r&&{phase:r.phase,opts:r.data.opts,target:r.data.target,round:r.round}},bid);
 ok(bs&&bs.phase==="answer"&&bs.opts&&bs.opts.length===4,"bestie 英単語モード deals 4 English words",bs&&bs.opts&&bs.opts.map(x=>x[0]).join(","));
 ok((await p.$$('.overlay.show [data-act="bfpick"]')).length===4,"the 4 words are buttons");
 const me=await p.evaluate(()=>S.me);const tv=bs.opts[0][0];
 await p.evaluate(async([id,bs,me])=>{for(const u of ["s1","s2"]){if(u===bs.target)continue}
  const v=(u)=>u===bs.target?bs.opts[0][0]:(u==="s1"?bs.opts[0][0]:bs.opts[1][0]);
  for(const u of ["s1","s2"])if(u!==me)await S.db.doc(`rooms/${id}/in/${u}`).set({v:v(u),round:bs.round,at:Date.now()})},[bid,bs,me]);
 await p.click(`.overlay.show [data-act="bfpick"][data-v="${me===bs.target?tv:bs.opts[0][0]}"]`);await p.waitForTimeout(1600);
 const br=await p.evaluate(id=>{const r=S.prooms.find(x=>x.id===id);return r&&{phase:r.phase,matches:r.data.matches,scores:r.data.scores}},bid);
 ok(br&&br.phase==="result"&&Array.isArray(br.matches)&&br.matches.includes("s1"),"answers are judged automatically (same word = correct)",JSON.stringify(br));
 ok(/みんなの予想/.test(await topText())&&/正解！/.test(await topText()),"the result lists everyone's guess");
 await closeAll();await p.waitForTimeout(400);

 // ---- word wolf English-word mode ----
 const ww=await p.evaluate(()=>{const s=setupParty("wordwolf",["a","b","c"],1,null,"enword");const w=Object.values(s.data.words);return{w,ok:new Set(w).size===2&&w.every(x=>/^[A-Za-z' -]+（.+）$/.test(x))}});
 ok(ww.ok,"word wolf 英単語モード gives English words with meanings",ww.w.join(" | "));
 await p.evaluate(()=>partyHub("wordwolf"));await p.waitForTimeout(500);
 ok(!!(await p.$('[data-pmode="enword"]')),"word wolf room menu offers 英単語モード");
 await closeAll();await p.waitForTimeout(400);

 // ---- ito: more topics, levels, names next to the expressions ----
 ok(await p.evaluate(()=>ITO_THEMES.length>=70&&new Set(ITO_THEMES.map(t=>t[0])).size===ITO_THEMES.length),"ito has 70+ different topics",String(await p.evaluate(()=>ITO_THEMES.length)));
 await p.evaluate(()=>partyHub("ito"));await p.waitForTimeout(500);
 await p.click('[data-pmode="enword"]');await p.waitForTimeout(150);
 ok(await p.evaluate(()=>!document.querySelector("#plvw").hidden),"ito 英単語モード shows the level chips");
 await p.click('[data-plv="D"]');await p.click("#pcr");await p.waitForTimeout(1500);
 const ir=await p.evaluate(()=>S.prooms.find(x=>x.host===S.me&&x.game==="ito"&&x.lv==="D"));
 ok(ir&&ir.mode==="enword","the ito room keeps the chosen level",JSON.stringify(ir&&{mode:ir.mode,lv:ir.lv}));
 await p.evaluate(async id=>{await S.db.doc("rooms/"+id).update({players:[S.me,"s1"],updatedAt:Date.now()})},ir.id);await p.waitForTimeout(700);
 await p.click('.overlay.show [data-act="start"]');await p.waitForTimeout(1200);
 const it=await p.evaluate(id=>S.prooms.find(x=>x.id===id).data,ir.id);
 ok(await p.evaluate(t=>ITO_EN.D.some(w=>w[0]===t[0]),it.theme)&&it.lv==="D","the ito theme is a level-D 'how much' word that works as a topic",it.theme.join(" "));
 ok(/レベル D/.test(T(await p.textContent(".overlay.show .wcard"))),"the theme card shows the level");
 const names=await p.evaluate(()=>[...document.querySelectorAll(".overlay.show .li")].map(li=>({av:!!li.querySelector(".avatar"),t:li.innerText.replace(/​/g,"")})));
 const myName=await p.evaluate(()=>nameOf(S.me)),s1Name=await p.evaluate(()=>nameOf("s1"));
 ok(names.some(n=>n.av&&n.t.includes(myName)&&/あなた/.test(n.t))&&names.some(n=>n.av&&n.t.includes(s1Name)),"each expression row shows the icon and the name",names.map(n=>n.t.replace(/\n/g," ")).join(" | "));
 await closeAll();

 // ---- English-word mode topics: easy to talk about, and no repeats in the same room ----
 const tp=await p.evaluate(()=>{let d=null;const seen=[];for(let r=1;r<=12;r++){d=setupParty("ito",["a","b"],r,d,"enword","C").data;seen.push(d.theme[0])}
  let w=null;const pairs=[];for(let r=1;r<=12;r++){w=setupParty("wordwolf",["a","b","c"],r,w,"enword").data;pairs.push(Object.values(w.words).sort().join("/"))}
  const all=Object.values(ITO_EN).flat();
  return {ito:seen,itoOk:new Set(seen).size===12&&seen.every(t=>ITO_EN.C.some(x=>x[0]===t)),ww:pairs,wwOk:new Set(pairs).size===12,
   lists:Object.values(ITO_EN).every(l=>l.length>=15)&&new Set(all.map(x=>x[0])).size===all.length&&WW_EN.length>=50&&new Set(WW_EN.map(x=>x[0][0]+x[1][0])).size===WW_EN.length}});
 ok(tp.itoOk,"ito 英単語モード: 12 rounds in a row, 12 different topic words",tp.ito.join(","));
 ok(tp.wwOk,"word wolf 英単語モード: 12 rounds in a row, 12 different word pairs",tp.ww.slice(0,4).join(" | "));
 ok(tp.lists,"topic lists: 15+ words per level for ito, 50+ familiar pairs for word wolf, no duplicates");

 // ---- word games: no word comes back until every word of the level has been asked ----
 const dk=await p.evaluate(()=>{for(const k of WORD_LVS)lsDel("pp-wdeck-"+k);const L=WORD_LV.B,n=L.length,got=[];for(let i=0;i<n;i++)got.push(...wordDeckNext("B"));
  const drill=wordDeckNext("B",10),ta=[];for(let i=0;i<20;i++)ta.push(wordDeckNext("B")[0]);
  const lastRound=new Set(got.slice(-Math.floor(n/3)));
  return {n,uniq:new Set(got).size,drillUniq:new Set(drill).size,noEarly:drill.every(i=>!lastRound.has(i)),ta:new Set([...drill,...ta]).size}});
 ok(dk.uniq===dk.n,"a whole round of the level asks every word exactly once",`${dk.uniq}/${dk.n}`);
 ok(dk.drillUniq===10&&dk.noEarly&&dk.ta===30,"after a round ends, the last words don't come right back; 30 questions in a row, no repeat",JSON.stringify(dk));
 const dw=await p.evaluate(()=>{const lv="C",L=WORD_LV[lv],n0=dayNum(),ws=[];const keep=S.daily;S.daily=null;
  for(let i=0;i<L.length;i++)ws.push(dailyWord(lv,n0+i).word);S.daily=keep;return {n:L.length,u:new Set(ws).size}});
 ok(dw.u===dw.n,"今日のワード: no repeat for as many days as the level has words",`${dw.u}/${dw.n}`);
 // the drill screen itself
 await p.evaluate(()=>openDrill());await p.waitForTimeout(500);await p.click("#drs");await p.waitForTimeout(300);
 const seenW=[];for(let i=0;i<10;i++){seenW.push(T(await p.textContent("#drq .wword")));await p.click("#drc .choice");await p.waitForTimeout(1500)}
 ok(new Set(seenW).size===10,"単語ドリル: 10 different words",seenW.join(","));
 await closeAll();await p.waitForTimeout(400);

 // ---- word wolf: if the host's phone is asleep, the game still moves on and everyone can vote ----
 const wid=await p.evaluate(async()=>{const id="pr_ww"+Date.now(),now=Date.now();await S.db.doc("rooms/"+id).set({game:"wordwolf",mode:"normal",lv:null,host:"s1",players:[S.me,"s1","s2"],status:"play",phase:"talk",round:1,
   data:{words:{[S.me]:"coffee",s1:"coffee",s2:"tea"},wolf:"s2",endAt:now-500},createdAt:now,updatedAt:now});openParty(id);return id});
 await p.waitForTimeout(1500);
 const ph1=await p.evaluate(id=>S.prooms.find(x=>x.id===id),wid);
 await p.waitForTimeout(6000);
 const ph2=await p.evaluate(id=>S.prooms.find(x=>x.id===id),wid);
 ok(ph1&&ph1.phase==="talk"&&ph2&&ph2.phase==="vote"&&ph2.round===2,"time is up but the host's phone is asleep: a player's phone moves the game to voting a few seconds later",`${ph1&&ph1.phase} -> ${ph2&&ph2.phase} (round ${ph2&&ph2.round})`);
 ok(await p.$$eval('.overlay.show [data-act="vote"]',b=>b.length)===2,"the vote buttons are there (everyone except me)");
 await p.click('.overlay.show [data-act="vote"][data-v="s2"]');await p.waitForTimeout(500);
 await p.evaluate(async id=>{for(const u of ["s1","s2"])await S.db.doc(`rooms/${id}/in/${u}`).set({v:u==="s1"?"s2":"s1",round:2,at:Date.now()})},wid);
 await p.waitForTimeout(6500);
 const ph3=await p.evaluate(id=>S.prooms.find(x=>x.id===id),wid);const res=T(await topText());
 ok(ph3&&ph3.phase==="result"&&/村人の勝ち/.test(res),"everyone voted: the result shows even without the host",`${ph3&&ph3.phase} ${res.slice(0,40).replace(/\n/g," ")}`);
 await closeAll();await p.waitForTimeout(400);
 // the host can close the vote when someone never votes
 const hid=await p.evaluate(async()=>{const id="pr_wh"+Date.now(),now=Date.now();await S.db.doc("rooms/"+id).set({game:"wordwolf",mode:"normal",lv:null,host:S.me,players:[S.me,"s1","s2"],status:"play",phase:"vote",round:2,
   data:{words:{[S.me]:"cat",s1:"cat",s2:"dog"},wolf:"s2",endAt:now-60e3},createdAt:now,updatedAt:now});openParty(id);return id});
 await p.waitForTimeout(1200);await p.click('.overlay.show [data-act="vote"][data-v="s2"]');await p.waitForTimeout(800);
 const closeBtn=await p.$('.overlay.show [data-act="wwclose"]');
 ok(!!closeBtn,"the host sees 投票を締め切って結果を見る while someone hasn't voted");
 if(closeBtn){await closeBtn.click();await p.waitForTimeout(1200)}
 const ph4=await p.evaluate(id=>S.prooms.find(x=>x.id===id),hid);
 ok(ph4&&ph4.phase==="result","… and it goes to the result",ph4&&ph4.phase);
 await closeAll();await p.waitForTimeout(400);

 ok(!errs.length,"no page errors",errs.join(" | "));
 await b.close();process.exit(results.every(Boolean)?0:1);
})().catch(e=>{console.error(e);process.exit(2)});

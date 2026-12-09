// ito の英単語モード: the room remembers the mode, the theme becomes an English "degree" word (ITO_EN) with its meaning.
const {chromium}=require("playwright");const path=require("path");
const FILE="file://"+path.resolve(__dirname,"../dist/public/index.html");
const results=[];const ok=(c,m,x="")=>{results.push(c);console.log((c?"PASS ":"FAIL ")+m+(x?" — "+x:""))};
(async()=>{
 const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:390,height:844}})).newPage();const errs=[];p.on("pageerror",e=>errs.push(e.message));
 await p.goto(FILE);await p.waitForSelector(".tut",{timeout:15000});await p.click("#tskip");await p.waitForTimeout(1500);
 const unit=await p.evaluate(()=>{const n=setupParty("ito",["a","b","c"],1,null,"normal"),e=setupParty("ito",["a","b","c"],1,null,"enword");
  return {n:n.data.themeMode,e:e.data.themeMode,word:e.data.theme[0],meaning:e.data.theme[1],inList:Object.values(ITO_EN).some(L=>L.some(w=>w[0]===e.data.theme[0]&&w[1]===e.data.theme[1])),nums:Object.keys(e.data.nums).length}});
 ok(unit.n==="normal"&&unit.e==="enword"&&unit.inList&&unit.nums===3,"setupParty: English-word theme with its meaning",JSON.stringify(unit));
 await p.evaluate(()=>partyHub("ito"));await p.waitForTimeout(500);
 ok(!!(await p.$('[data-pmode="enword"]')),"room creation offers 通常モード / 英単語モード");
 await p.click('[data-pmode="enword"]');await p.click("#pcr");await p.waitForTimeout(1500);
 const room=await p.evaluate(async()=>{const r=(S.prooms||[]).find(x=>x.host===S.me&&x.game==="ito");return r&&{mode:r.mode,chip:/英単語モード/.test(document.querySelector(".overlay.show").innerText)}});
 ok(room&&room.mode==="enword"&&room.chip,"the room is created in 英単語モード and shows it",JSON.stringify(room));
 // play it with a second (fake) player: start -> theme is an English word
 await p.evaluate(async()=>{const r=S.prooms.find(x=>x.host===S.me&&x.game==="ito");await S.db.doc("rooms/"+r.id).update({players:[S.me,"s1"],updatedAt:Date.now()})});await p.waitForTimeout(800);
 await p.click('[data-act="start"]');await p.waitForTimeout(1200);
 const th=await p.evaluate(()=>document.querySelector(".overlay.show .wcard").innerText);
 const th0=th.replace(/\u200B/g,"");ok(/英単語モード/.test(th0)&&/\n[a-z][a-z' -]+\n/.test(th0)&&/数字が大きいほど「.+」度合いが強いもの/.test(th0),"in play the theme card shows the English word, its meaning and how to rank it",th.replace(/\n/g," / ").slice(0,90));
 ok(!errs.length,"no page errors",errs.join(" | "));
 await b.close();process.exit(results.every(Boolean)?0:1);
})().catch(e=>{console.error(e);process.exit(2)});

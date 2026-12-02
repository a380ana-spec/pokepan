// チーム分け: home tile opens it (not the calendar), pick people, make balanced teams, adjust, publish, member view.
const {chromium}=require("playwright");const path=require("path");const fs=require("fs");
const OUT=process.env.OUT||"/tmp";const FILE="file://"+path.resolve(__dirname,"../dist/public/index.html");
const results=[];const ok=(c,m,x="")=>{results.push([c?"PASS":"FAIL",m,x]);console.log((c?"PASS ":"FAIL ")+m+(x?" — "+x:""))};
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:844}});const p=await ctx.newPage();
 const errs=[];p.on("pageerror",e=>errs.push(e.message));
 await p.goto(FILE);await p.waitForSelector(".tut",{timeout:15000});await p.click("#tskip");await p.waitForTimeout(2200);
 await p.evaluate(()=>{window.__B=[];const ob=banner;window.banner=o=>{__B.push(o.title);ob(o)}});
 const tile=await p.evaluate(()=>{const t=document.querySelector('[data-q="team"]');return {label:t.querySelector("b").textContent,state:t.querySelector(".qs").textContent}});
 ok(tile.label==="チーム分け","home tile is called 'チーム分け'",JSON.stringify(tile));
 await p.click('[data-q="team"]');await p.waitForTimeout(700);
 const opened=await p.evaluate(()=>({tab:S.tab,title:(document.querySelector(".overlay.show .ohead h2")||{}).textContent}));
 ok(opened.tab==="home"&&opened.title==="チーム分け","tapping it opens チーム分け (not the calendar)",JSON.stringify(opened));
 await p.screenshot({path:OUT+"/split1.png"});
 // pick everybody -> 12 people -> 3 teams of 4
 await p.click('[data-pick="all"]');await p.waitForTimeout(300);
 const info=(await p.textContent("#tsinfo")).replace(/\u200B/g,"");ok(/12人を選択中 → 3チーム（1チーム4人）/.test(info),"pick everybody -> preview of the split",info);
 await p.click("#tsmake");await p.waitForTimeout(900);
 let r=await p.evaluate(()=>{const st=DRAFT.split;return {sizes:st.result.map(t=>t.members.length),avg:st.result.map(t=>avgLv(t.members)),pairs:[...pairsOf(st.result)].sort().join()}});
 ok(r.sizes.join()==="4,4,4","3 teams of 4",r.sizes.join());
 ok(Math.max(...r.avg)-Math.min(...r.avg)<0.35,"levels are balanced",r.avg.map(x=>x.toFixed(2)).join(" / "));
 await p.evaluate(()=>{const o=document.querySelector(".overlay.show .obody");o.scrollTo(0,o.scrollHeight)});await p.waitForTimeout(300);await p.screenshot({path:OUT+"/split2.png"});
 await p.click("#tsre");await p.waitForTimeout(800);
 const r2=await p.evaluate(()=>({pairs:[...pairsOf(DRAFT.split.result)].sort().join(),sizes:DRAFT.split.result.map(t=>t.members.length)}));
 ok(r2.pairs!==r.pairs&&r2.sizes.join()==="4,4,4","組み直す gives a different combination (still 4/4/4)");
 // pick by name: unselect two people with the search box
 await p.fill("#tsq","田中");await p.waitForTimeout(300);
 ok((await p.$$eval("#tslist [data-u]",x=>x.length))===1,"name search narrows the list");
 await p.click("#tslist [data-u]");await p.fill("#tsq","");await p.waitForTimeout(300);
 ok(/11人を選択中/.test((await p.textContent("#tsinfo")).replace(/\u200B/g,"")),"unticking a person updates the count");
 // move someone to another team
 await p.click("#tsmake");await p.waitForTimeout(800);
 const before=await p.evaluate(()=>DRAFT.split.result.map(t=>t.members.length).join());
 await p.click("#tsres [data-mv2]");await p.waitForTimeout(400);await p.click(".sheet.show [data-to]:not(.on)");await p.waitForTimeout(500);
 const after=await p.evaluate(()=>DRAFT.split.result.map(t=>t.members.length).join());
 ok(before!==after,"tapping a member moves them to another team",`${before} -> ${after}`);
 // publish (organizer)
 await p.fill("#tstitle","12/5 の練習");await p.click("#tspub");await p.waitForTimeout(1200);
 const pub=await p.evaluate(()=>({doc:!!S.teamsplit&&S.teamsplit.title,mine:mySplitTeam()&&mySplitTeam().id}));
 ok(pub.doc==="12/5 の練習","organizer publishes the split",JSON.stringify(pub));
 await p.goBack();await p.waitForTimeout(600);
 const home=await p.evaluate(()=>({tile:document.querySelector('[data-q="team"] .qs').textContent.replace(/\u200B/g,""),card:!!document.querySelector("#h-myteam [data-split]"),cardText:((document.querySelector("#h-myteam")||{}).innerText||"").replace(/\u200B/g,"")}));
 ok(pub.mine?home.tile===pub.mine+"チーム"&&home.card&&home.cardText.includes("12/5 の練習"):true,"home shows my team from the published split",JSON.stringify(home).slice(0,140));
 await p.screenshot({path:OUT+"/split3.png"});
 // someone else publishes a split that includes me -> notification
 await p.evaluate(async()=>{__B.length=0;const ids=activeIds();await S.db.doc("settings/teamsplit").set({title:"運営からのチーム分け",teams:[{id:"A",members:ids.slice(0,6)},{id:"B",members:ids.slice(6).concat(ids.includes(S.me)&&!ids.slice(0,6).includes(S.me)?[]:[])}],at:Date.now(),by:"s1",method:"level"})});
 await p.waitForTimeout(2200);
 const bn=await p.evaluate(()=>__B.slice());ok(bn.some(t=>/^チーム分け：あなたは.チーム$/.test(t)),"members are notified when an organizer publishes",bn.join(" | "));
 // 'attendees of the next activity' preset
 await p.evaluate(()=>openTeamSplit());await p.waitForTimeout(600);
 const evBtn=await p.$('[data-pick="ev"]');
 if(evBtn){await evBtn.click();await p.waitForTimeout(300);const n=await p.evaluate(()=>DRAFT.split.sel.length);ok(n===8,"'〇〇の出席者' picks the people who said 出席/遅刻",String(n))}else ok(false,"'〇〇の出席者' button is shown");
 // member view: no publish button
 await p.goBack();await p.waitForTimeout(400);
 await p.evaluate(()=>{lsSet("ec-demo-admin","0");location.reload()});await p.waitForSelector(".tabbar",{timeout:15000});await p.waitForTimeout(1500);
 const mt=await p.evaluate(()=>document.querySelector('[data-q="team"] .qs').textContent.replace(/\u200B/g,""));
 await p.click('[data-q="team"]');await p.waitForTimeout(600);await p.click('[data-pick="all"]');await p.click("#tsmake");await p.waitForTimeout(700);
 const mv=await p.evaluate(()=>({pub:!!document.querySelector("#tspub"),clr:!!document.querySelector("#tsclr"),note:/公開できるのは運営だけ/.test(document.querySelector(".overlay.show").innerText.replace(/\u200B/g,""))}));
 ok(!mv.pub&&!mv.clr&&mv.note,"members can try a split but cannot publish or remove one",JSON.stringify({...mv,tile:mt}));
 await p.evaluate(()=>{lsSet("ec-demo-admin","1")});
 ok(!errs.length,"no page errors",errs.join(" | "));
 fs.writeFileSync(OUT+"/split-results.json",JSON.stringify(results,null,1));
 await b.close();process.exit(results.some(r=>r[0]==="FAIL")?1:0);
})().catch(e=>{console.error(e);process.exit(2)});

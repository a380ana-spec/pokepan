// 運営者パネル: banner on the organizer's home, pick members -> organizers, red ring around organizers' icons.
const {chromium}=require("playwright");const path=require("path");const fs=require("fs");
const OUT=process.env.OUT||"/tmp";const FILE="file://"+path.resolve(__dirname,"../dist/public/index.html");
const results=[];const ok=(c,m,x="")=>{results.push([c?"PASS":"FAIL",m,x]);console.log((c?"PASS ":"FAIL ")+m+(x?" — "+x:""))};
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:844}});const p=await ctx.newPage();
 const errs=[];p.on("pageerror",e=>errs.push(e.message));
 await p.goto(FILE);await p.waitForSelector(".tut",{timeout:15000});await p.click("#tskip");await p.waitForTimeout(2200);
 const top=await p.evaluate(()=>{const v=document.querySelector("#view");const all=v.querySelectorAll("section"),first=all[all.length-1];return {id:first.id,text:(document.querySelector("#hstaff")||{}).innerText||"",meRing:document.querySelector("#meBtn").classList.contains("adm")}});
 ok(top.id==="h-staff"&&/運営者パネル/.test(top.text),"organizer's home ends with the 運営者パネル banner (v2.8)",top.text.replace(/\n/g," ").slice(0,60));
 ok(top.meRing,"the organizer's own icon (top right) has the red ring");
 await p.screenshot({path:OUT+"/staff1.png"});
 await p.click("#hstaff");await p.waitForTimeout(700);
 const panel=await p.evaluate(()=>({title:document.querySelector(".overlay.show .ohead h2").textContent,tab:document.querySelector("#as button.on").textContent,boxes:document.querySelectorAll("[data-pick-staff]").length}));
 ok(panel.title==="運営者パネル"&&panel.tab==="運営メンバー"&&panel.boxes===11,"the banner opens the panel on '運営メンバー' with every member to pick",JSON.stringify(panel));
 // pick two members
 const ids=await p.evaluate(()=>[...document.querySelectorAll("[data-pick-staff]")].slice(0,2).map(x=>x.dataset.pickStaff));
 for(const id of ids)await p.click(`[data-pick-staff="${id}"]`);
 ok(/選んだ2人を運営にする/.test(await p.textContent("#stmake")),"the button shows how many are picked");
 await p.click("#stmake");await p.waitForTimeout(300);await p.click(".sheet.show [data-y]");await p.waitForTimeout(1200);
 const after=await p.evaluate(ids=>({staff:ids.map(isStaff),uids:(S.adminUids||[]).length,chips:document.querySelectorAll("#stlist .chip.r").length,ring:ids.map(id=>{const r=[...document.querySelectorAll("#stlist label")].find(l=>l.querySelector(`[data-unstaff="${id}"]`));return !!(r&&r.querySelector(".avatar.adm"))}),notice:S.notices.some(n=>/運営メンバーになりました/.test(n.title)&&ids.every(i=>n.to.includes(i)))}),ids);
 ok(after.staff.every(Boolean)&&after.ring.every(Boolean)&&after.chips===3,"picked members become organizers and get the red ring",JSON.stringify(after));
 ok(after.notice,"the new organizers are told (お知らせ)");
 await p.screenshot({path:OUT+"/staff2.png"});
 // red ring elsewhere: member strip on home
 await p.goBack();await p.waitForTimeout(600);
 const strip=await p.evaluate(ids=>ids.map(id=>{const c=document.querySelector(`#h-mem [data-m="${id}"] .avatar`);return c?c.classList.contains("adm"):null}),ids);
 ok(strip.every(x=>x===true||x===null)&&strip.some(x=>x===true),"organizers have the red ring on the home screen too",JSON.stringify(strip));
 // remove one
 await p.click("#hstaff");await p.waitForTimeout(600);await p.click(`[data-unstaff="${ids[0]}"]`);await p.waitForTimeout(300);await p.click(".sheet.show [data-y]");await p.waitForTimeout(900);
 ok(await p.evaluate(ids=>!isStaff(ids[0])&&isStaff(ids[1]),ids),"'外す' removes one organizer");
 await p.goBack();await p.waitForTimeout(400);
 // member view: no banner, but organizers still have the ring
 await p.evaluate(()=>{lsSet("ec-demo-admin","0");location.reload()});await p.waitForSelector(".tabbar",{timeout:15000});await p.waitForTimeout(1800);
 const mem=await p.evaluate(id=>({banner:!!document.querySelector("#hstaff"),ring:isStaff(id),me:isStaff(S.me)}),ids[1]);
 ok(!mem.banner&&mem.ring&&!mem.me,"members see no banner, still see who the organizers are",JSON.stringify(mem));
 await p.evaluate(()=>lsSet("ec-demo-admin","1"));
 // contrast of the banner text (light)
 await p.evaluate(()=>{lsSet("ec-demo-admin","1");location.reload()});await p.waitForSelector("#hstaff",{timeout:15000});
 const cr=await p.evaluate(()=>{const L=c=>{const v=c.match(/\d+(\.\d+)?/g).slice(0,3).map(Number).map(x=>x/255).map(x=>x<=.03928?x/12.92:Math.pow((x+.055)/1.055,2.4));return .2126*v[0]+.7152*v[1]+.0722*v[2]};
  const bEl=document.querySelector("#hstaff b"),sEl=document.querySelector("#hstaff .small"),bg=getComputedStyle(document.querySelector("#hstaff")).backgroundColor;
  const r=el=>{const a=L(getComputedStyle(el).color),c=L(bg);return Math.round((Math.max(a,c)+.05)/(Math.min(a,c)+.05)*100)/100};return [r(bEl),r(sEl)]});
 ok(cr.every(x=>x>=4.5),"banner text contrast ≥ 4.5:1",cr.join(" / "));
 ok(!errs.length,"no page errors",errs.join(" | "));
 fs.writeFileSync(OUT+"/staff-results.json",JSON.stringify(results,null,1));
 await b.close();process.exit(results.some(r=>r[0]==="FAIL")?1:0);
})().catch(e=>{console.error(e);process.exit(2)});

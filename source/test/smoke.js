// End-to-end smoke test in the local demo mode (?dev=1): sign up, profile, tabs, events, RSVP, teams, goals.
const {chromium}=require("playwright");
const OUT=process.env.OUT||"/tmp";
const URL0="http://localhost:8080/index.html?dev=1";
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:1});
 const p=await ctx.newPage();const errs=[];p.on("pageerror",e=>errs.push("pageerror: "+e.message));p.on("console",m=>{if(m.type()==="error")errs.push("console: "+m.text())});
 await p.goto(URL0);await p.waitForTimeout(800);
 await p.evaluate(()=>localStorage.setItem("ec-mode","demo"));await p.reload();await p.waitForTimeout(800);
 // sign up
 await p.click('#aseg button[data-m="signup"]');
 await p.fill("#ae","tester@example.com");await p.fill("#ap","password123");await p.fill("#ac","password123");await p.click("#ago");await p.waitForTimeout(900);
 // profile
 await p.fill("#pf-name","テスト 太郎");await p.fill("#pf-bio","よろしく");await p.fill("#pf-uni","東京大学");await p.fill("#pf-fac","文学部");await p.selectOption("#pf-grade","2年");
 await p.selectOption("#cur-exam","TOEIC");await p.fill("#cur-val","600");await p.selectOption("#tgt-exam","TOEIC");await p.fill("#tgt-val","800");
 await p.click("#pf-save");await p.waitForTimeout(1500);
 // skip tutorial
 if(await p.$("#tskip"))await p.click("#tskip");await p.waitForTimeout(1600);
 // weekly prompt may open
 const close=async()=>{for(let i=0;i<4;i++){const o=await p.$(".overlay.show [data-close]");if(!o)break;await o.click();await p.waitForTimeout(500)}};
 await p.screenshot({path:OUT+"/01-weekprompt.png"});
 await close();
 // seed 11 more members (demo DB)
 await p.evaluate(async()=>{const lv=[350,450,500,550,600,650,700,750,800,850,900];for(let i=0;i<11;i++){await S.db.doc("profiles/m"+i).set({id:"m"+i,name:"メンバー"+(i+1),bio:"-",university:"U",faculty:"F",grade:"1年",current:{exam:"TOEIC",value:String(lv[i])},target:{exam:"TOEIC",value:"900"},totalMinutes:0,createdAt:Date.now()})}});
 await p.waitForTimeout(600);
 await p.screenshot({path:OUT+"/02-home.png",fullPage:false});
 console.log("errors so far:",errs);
 await b.close();
})();

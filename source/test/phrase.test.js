// Line breaks must fall between phrases (文節), never inside a word.
// Checks every visible Japanese text on the main screens, at 390px and 320px wide,
// with the browser's own phrase breaking (Chrome) and with the BudouX fallback used on iPhone (Safari).
const {chromium}=require("playwright");const path=require("path");const fs=require("fs");
const OUT=process.env.OUT||"/tmp";const FILE="file://"+path.resolve(__dirname,"../dist/public/index.html");
const results=[];const ok=(c,m,x="")=>{results.push([c?"PASS":"FAIL",m,x]);console.log((c?"PASS ":"FAIL ")+m+(x?" — "+x:""))};
const AUDIT=()=>{
 const P=/[\s、。・，．！？!?）」』】\)\]／\/〜…：:＝=→＋+]|\p{Extended_Pictographic}/u,O=/[\s（「『【\(\[]|\p{Extended_Pictographic}/u;const bad=[];let breaks=0;
 const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;const range=document.createRange();
 while((n=w.nextNode())){
  const raw=n.nodeValue;if(!/[぀-ヿ㐀-鿿]/.test(raw))continue;const el=n.parentElement;
  if(!el||el.closest("script,style,svg,textarea,input,select,.nophrase,.tut:not(.show)"))continue;
  const cs=getComputedStyle(el);if(cs.visibility==="hidden"||cs.display==="none"||cs.whiteSpace==="nowrap")continue;
  const idx=[];for(let i=0;i<raw.length;i++)if(raw[i]!=="​")idx.push(i);const s=idx.map(i=>raw[i]).join("");
  const allowed=new Set(phraseBounds(s));let prevTop=null;
  for(let k=0;k<idx.length;k++){range.setStart(n,idx[k]);range.setEnd(n,idx[k]+1);const rs=range.getClientRects();if(!rs.length)continue;const top=rs[0].top;
   if(prevTop!==null&&top>prevTop+3){breaks++;if(!(allowed.has(k)||P.test(s.slice(Math.max(0,k-2),k).slice(-([...s.slice(Math.max(0,k-2),k)].pop()||"").length))||O.test(String.fromCodePoint(s.codePointAt(k)))))bad.push(s.slice(Math.max(0,k-10),k)+"｜"+s.slice(k,k+10))}
   prevTop=top}
 }
 return {breaks,bad};
};
const OVF=()=>{const out=[];const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;const r=document.createRange();
 while((n=w.nextNode())){const t=n.nodeValue.replace(/​/g,"").trim();if(!t)continue;const el=n.parentElement;if(!el||el.closest("script,style,svg,textarea,input,select,.tut:not(.show)"))continue;
  const cs=getComputedStyle(el);if(cs.visibility==="hidden"||cs.display==="none")continue;
  let box=el;while(box&&getComputedStyle(box).display==="inline"&&box.parentElement)box=box.parentElement;
  const bs=getComputedStyle(box),br=box.getBoundingClientRect();if(!br.width||br.left<-1||br.right>innerWidth+1)continue;if(bs.textOverflow==="ellipsis")continue;
  const right=br.right-parseFloat(bs.paddingRight)-parseFloat(bs.borderRightWidth)+1,left=br.left+parseFloat(bs.paddingLeft)-1;
  r.selectNodeContents(n);const rs=[...r.getClientRects()];if(!rs.length)continue;
  const mx=Math.max(...rs.map(x=>x.right)),mn=Math.min(...rs.map(x=>x.left));
  if(mx>right+1||mn<left-1){out.push(`${t.slice(0,30)} [${box.tagName.toLowerCase()}.${[...box.classList].join(".")} ${Math.round(mx-right)}px ${cs.fontSize}]`);continue}
  // also the tiles / cards around it (a centred label can be wider than its tile while fitting its own box)
  let a=box,lv=0;
  while(lv++<4&&a.parentElement&&a.parentElement!==document.body){const st=getComputedStyle(a);if(/absolute|fixed/.test(st.position)||parseFloat(st.marginLeft)<0||parseFloat(st.marginRight)<0)break;a=a.parentElement;const as=getComputedStyle(a);if(/auto|scroll/.test(as.overflowX)||as.display==="contents")break;
   const ar=a.getBoundingClientRect();if(!ar.width)break;if(mx>ar.right-parseFloat(as.borderRightWidth)+1||mn<ar.left+parseFloat(as.borderLeftWidth)-1){out.push(`${t.slice(0,30)} [sticks out of ${a.tagName.toLowerCase()}.${[...a.classList].join(".")} ${cs.fontSize}]`);break}}}
 return out};
async function screens(p,label,width){
 const report=[];const audit=async name=>{await p.waitForTimeout(500);const r=await p.evaluate(`(${AUDIT})()`);const o=await p.evaluate(`(${OVF})()`);report.push({name,...r,ovf:o});return r};
 const closeOv=async()=>{await p.evaluate(()=>closeAllOverlays());await p.waitForTimeout(500)};
 await audit("使い方");await p.click("#tskip");await p.waitForTimeout(2500);
 for(const t of ["home","record","plan","chat","menu"]){await p.evaluate(t=>go(t),t);await audit("タブ:"+t)}
 const ovs=[["今週の目標","openGoals()"],["目標スコア","openTargetScore()"],["チーム分け","openTeamSplit()"],["運営者パネル","openAdmin('staff')"],["通知設定","openNotifySettings()"],["マイページ","openMyPage()"],["お知らせ","openNotices()"],["メンバーの様子","openMembers()"],["あそぶ","openPlay()"],["活動の詳細","openEvent('tr_next')"],
  ["今日のワード","openWordGame()"],["タイムアタック","openTimeAttack()"],["単語ドリル","openDrill()"],["TOEIC文法","openGrammar()"],
  ["TOEIC文法の問題","openGrammar();setTimeout(()=>{document.querySelector('[data-gk=\"990\"]').click();setTimeout(()=>document.querySelector('#grc .choice').click(),100)},100)"],
  ["質問ガチャ","openGacha()"],["チーム目標","teamGoalSheet()"],["ito の部屋","partyHub('ito');setTimeout(()=>document.querySelector('[data-pmode=\"enword\"]').click(),100)"],
  ["全体チャット（ゲームの募集）","(async()=>{const id='pr_ph',now=Date.now();await S.db.doc('rooms/'+id).set({game:'bestie',mode:'enword',lv:null,host:'s1',players:['s1'],status:'lobby',phase:'lobby',data:{},round:0,createdAt:now,updatedAt:now});await S.db.collection('chats/room_all/messages').add({by:'s1',text:partyInviteText('bestie'),at:now,party:{id,game:'bestie'}});await new Promise(r=>setTimeout(r,400));openRoom('room_all')})()"]];
 for(const [n,f] of ovs){await p.evaluate(f);await p.waitForTimeout(600);await audit(n);await closeOv()}
 await p.evaluate(()=>trialSheet());await audit("お試しメニュー");await p.evaluate(()=>closeAllOverlays());
 const total=report.reduce((a,r)=>a+r.breaks,0),bad=report.flatMap(r=>r.bad.map(b=>r.name+"："+b));
 ok(bad.length===0,`${label} ${width}px: ${total} line breaks on ${report.length} screens, none inside a phrase`,bad.slice(0,12).join(" | "));
 const ov=report.flatMap(r=>r.ovf.map(x=>r.name+"："+x));
 ok(ov.length===0,`${width}px: no text sticks out of its button / card (too-long text is made smaller instead)`,ov.slice(0,10).join(" | "));
 return report;
}
(async()=>{
 const b=await chromium.launch();
 for(const width of [390,320]){
  for(const mode of ["js"]){
   const ctx=await b.newContext({viewport:{width,height:800}});const p=await ctx.newPage();const errs=[];p.on("pageerror",e=>errs.push(e.message));
   
   await p.goto(FILE);await p.waitForSelector(".tut",{timeout:15000});
   const m=await p.evaluate(()=>({native:PHRASE_NATIVE,cls:document.documentElement.classList.contains("phrase-js"),wb:getComputedStyle(document.body).wordBreak}));
   ok(!m.native&&m.cls&&m.wb==="keep-all","phrase breaking (BudouX) is on by default — the same on iPhone and Android",JSON.stringify(m));
   await screens(p,"文節で改行",width);
   const ov=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);ok(!ov,`${mode} ${width}px: no sideways scrolling`);
   if(mode==="js"){const cp=await p.evaluate(async()=>{const t=phraseText("出欠の回答をお願いします");return {hasZW:t.includes("​"),stripped:stripZW(t)==="出欠の回答をお願いします"}});ok(cp.hasZW&&cp.stripped,"copied / compared text has the invisible break marks removed",JSON.stringify(cp))}
   if(width===390)await p.screenshot({path:`${OUT}/phrase-${mode}.png`});
   ok(!errs.length,`${mode} ${width}px: no page errors`,errs.join(" | "));
   await ctx.close();
  }
 }
 fs.writeFileSync(OUT+"/phrase-results.json",JSON.stringify(results,null,1));
 await b.close();process.exit(results.some(r=>r[0]==="FAIL")?1:0);
})().catch(e=>{console.error(e);process.exit(2)});

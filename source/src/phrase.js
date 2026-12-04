/* ========== 日本語の改行を文節の切れ目だけにする（単語の途中で改行しない） ==========
   - Chrome / Android: CSS の word-break:auto-phrase（ブラウザ自身が文節で改行する）
   - Safari（iPhone）など未対応のブラウザ: BudouX（Google, Apache-2.0, 日本語モデル）で文節の切れ目を求め、
     そこにだけゼロ幅スペースを入れ、word-break:keep-all で「そこでしか改行しない」ようにする。見た目の文字は変わらない
   モデルは source/tools/budoux-ja.json（npm budoux@0.6.4）を build.py が埋め込む */
const BUDOUX_JA=/*@@BUDOUX@@*/{};
/* the same BudouX breaking on every device (iPhone and Android alike); the browser's own auto-phrase only if asked for */
const PHRASE_NATIVE=(()=>{try{return lsGet("pp-phrase-native")==="1"&&CSS.supports("word-break","auto-phrase")}catch(e){return false}})();
const ZW="​",JP_RE=/[぀-ヿ㐀-鿿ｦ-ﾟ]/;
const budoux=(()=>{
 const M=new Map(Object.entries(BUDOUX_JA).map(([k,v])=>[k,new Map(Object.entries(v))]));let base=0;M.forEach(g=>g.forEach(v=>base+=v));base*=-.5;
 const g=(k,s)=>{const m=M.get(k);return (m&&m.get(s))||0};
 return s=>{const out=[];for(let i=1;i<s.length;i++){
  const sc=base+g("UW1",s.substring(i-3,i-2))+g("UW2",s.substring(i-2,i-1))+g("UW3",s.substring(i-1,i))+g("UW4",s.substring(i,i+1))+g("UW5",s.substring(i+1,i+2))+g("UW6",s.substring(i+2,i+3))
   +g("BW1",s.substring(i-2,i))+g("BW2",s.substring(i-1,i+1))+g("BW3",s.substring(i,i+2))+g("TW1",s.substring(i-3,i))+g("TW2",s.substring(i-2,i+1))+g("TW3",s.substring(i-1,i+2))+g("TW4",s.substring(i,i+3));
  if(sc>0)out.push(i)}return out};
})();
const stripZW=t=>String(t??"").replace(/​/g,"");
/* phrase boundaries, keeping numbers with their units / prefixes and latin words whole */
const DIGIT=/[0-9０-９]/;
function phraseBounds(s){return budoux(s).filter(i=>{const a=s[i-1],b=s[i];
 if(DIGIT.test(a)&&/[0-9０-９A-Za-z%％.,:：\/／時分秒人個回日週月年歳点位件枚冊問章級名組万千百円倍]/.test(b))return false;   // 100個 / 1時間 / 35/100
 if(DIGIT.test(b)&&/[約第全各毎計¥￥#＃+＋−\-~〜\/／.:：]/.test(a))return false;                                // 約200 / 第3
 if(/[A-Za-z0-9&]/.test(a)&&/[A-Za-z0-9&]/.test(b))return false;                                                // TOEIC / L&R
 return true})}
function phraseText(t){const s=stripZW(t);if(!JP_RE.test(s))return s;const b=phraseBounds(s);if(!b.length)return s;let o="",p=0;for(const i of b){o+=s.slice(p,i)+ZW;p=i}return o+s.slice(p)}
const PHRASE_SKIP="script,style,textarea,input,select,option,svg,code,pre,.nophrase,[contenteditable]";
function phrasifyNode(n){
 if(n.nodeType===3){const el=n.parentElement;if(!el||el.closest(PHRASE_SKIP))return;const v=n.nodeValue;if(!v||!JP_RE.test(v))return;const nv=phraseText(v);if(nv!==v)n.nodeValue=nv;return}
 if(n.nodeType!==1||n.closest(PHRASE_SKIP))return;
 const w=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);let t;const list=[];while((t=w.nextNode()))list.push(t);list.forEach(phrasifyNode);
}
if(!PHRASE_NATIVE){
 document.documentElement.classList.add("phrase-js");
 const queue=new Set();let sched=false;
 const run=()=>{sched=false;const q=[...queue];queue.clear();q.forEach(n=>{if(n.isConnected)phrasifyNode(n)})};
 const mo=new MutationObserver(ms=>{for(const m of ms){if(m.type==="characterData")queue.add(m.target);else m.addedNodes.forEach(x=>queue.add(x))}if(!sched&&queue.size){sched=true;requestAnimationFrame(run)}});
 const start=()=>{phrasifyNode(document.body);mo.observe(document.body,{childList:true,subtree:true,characterData:true})};
 if(document.body)start();else document.addEventListener("DOMContentLoaded",start);
}
/* ===== 文字が枠からはみ出すときは、その部分だけ文字を小さくする（改行で単語を切らない代わり） =====
   直接文字を持つ要素ごとに、文字がその要素の内側、または親の枠（バッジのタイルなど）からはみ出していれば
   0.5px ずつ小さくする（最小 FIT_MIN px。要素ごとに CSS の --fit-min で変えられる）。
   ResizeObserver で、画面の幅が変わったときや、隠れていた画面が表示されたときにも測り直す */
const FIT_MIN=10,FIT_SKIP="script,style,textarea,input,select,option,svg,.nofit,.avatar,.badge,[contenteditable]";
const fitOrig=new WeakMap(),fitW=new WeakMap();
function fitOverflow(el){
 const cs=getComputedStyle(el);if(cs.display==="none"||cs.display==="inline")return 0;
 if(cs.textOverflow==="ellipsis"||/auto|scroll/.test(cs.overflowX))return 0;
 const r=el.getBoundingClientRect();if(!r.width)return 0;
 let L=r.left+parseFloat(cs.paddingLeft)+parseFloat(cs.borderLeftWidth),R=r.right-parseFloat(cs.paddingRight)-parseFloat(cs.borderRightWidth);
 /* the parent's box too: a label centred in a tile can be wider than the tile while fitting its own box */
 const pa=el.parentElement;
 if(pa&&pa!==document.body&&!/absolute|fixed/.test(cs.position)&&parseFloat(cs.marginLeft)>=0&&parseFloat(cs.marginRight)>=0){const ps=getComputedStyle(pa);
  if(!/auto|scroll/.test(ps.overflowX)&&ps.display!=="inline"&&ps.display!=="contents"){const pr=pa.getBoundingClientRect();
   if(pr.width){L=Math.max(L,pr.left+parseFloat(ps.borderLeftWidth));R=Math.min(R,pr.right-parseFloat(ps.borderRightWidth))}}}
 const rg=document.createRange();let over=0;
 for(const n of el.childNodes){if(n.nodeType!==3||!n.nodeValue.trim())continue;rg.selectNodeContents(n);for(const q of rg.getClientRects()){over=Math.max(over,q.right-R,L-q.left)}}
 return over>1?over:0;
}
function fitEl(el){
 if(!el.isConnected||el.closest(FIT_SKIP))return;
 const w=el.clientWidth;if(!w||fitW.get(el)===w)return;
 if(fitOrig.has(el)){el.style.fontSize=fitOrig.get(el);el.removeAttribute("data-fit")}
 if(fitOverflow(el)){
  if(!fitOrig.has(el))fitOrig.set(el,el.style.fontSize||"");
  const ecs=getComputedStyle(el),mn=parseFloat(ecs.getPropertyValue("--fit-min"))||FIT_MIN;let fs=parseFloat(ecs.fontSize);
  while(fs>mn&&fitOverflow(el)){fs=Math.max(mn,fs-.5);el.style.fontSize=fs+"px"}
  el.setAttribute("data-fit",fs);
 }
 fitW.set(el,el.clientWidth);
}
const fitRO=typeof ResizeObserver==="function"?new ResizeObserver(es=>es.forEach(e=>fitEl(e.target))):null,fitSeen=new WeakSet();
function fitScan(root){
 if(!fitRO||!root)return;
 if(root.nodeType===3){const p=root.parentElement;if(p){fitW.delete(p);fitEl(p)}return}
 if(root.nodeType!==1)return;
 for(const el of [root,...root.querySelectorAll("*")]){let has=false;for(const n of el.childNodes)if(n.nodeType===3&&n.nodeValue.trim()){has=true;break}
  if(!has)continue;if(!fitSeen.has(el)){fitSeen.add(el);fitRO.observe(el)}else{fitW.delete(el);fitEl(el)}}
}
{const q=new Set();let s=false;
 const run=()=>{s=false;const a=[...q];q.clear();a.forEach(n=>{if(n.isConnected)fitScan(n)})};
 const mo=new MutationObserver(ms=>{for(const m of ms){if(m.type==="characterData")q.add(m.target);else m.addedNodes.forEach(x=>q.add(x))}if(!s&&q.size){s=true;requestAnimationFrame(()=>requestAnimationFrame(run))}});
 const st=()=>{fitScan(document.body);mo.observe(document.body,{childList:true,subtree:true,characterData:true});
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>document.querySelectorAll("[data-fit]").forEach(e=>{fitW.delete(e);fitEl(e)}))};
 if(document.body)st();else document.addEventListener("DOMContentLoaded",st);
}

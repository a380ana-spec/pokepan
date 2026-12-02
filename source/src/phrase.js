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

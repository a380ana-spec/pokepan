/* ========== 運営者 (organizers): who they are, the red ring, and the "運営メンバー" picker ==========
   Organizer rights are granted by e-mail (settings/admins.emails, checked by the Firestore rules).
   Other members cannot read e-mail addresses, so the same doc also keeps the organizers' account ids
   (settings/admins.uids) — that is what draws the red ring around an organizer's icon for everybody. */
function isStaff(id){
 if(!id)return false;
 if((S.adminUids||[]).includes(id))return true;
 if(id===S.me)return !!S.isAdmin;
 const em=String((S.emailMap||{})[id]||"").toLowerCase();
 return !!em&&(FOUNDERS.includes(em)||(S.adminEmails||[]).includes(em));
}
const isFounderId=id=>{const em=String(memberEmail(id)||(id===S.me&&S.account&&S.account.email)||"").toLowerCase();return !!em&&FOUNDERS.includes(em)};
async function saveAdmins({addEmails=[],removeEmails=[],addUids=[],removeUids=[]}={}){
 const ref=S.db.doc("settings/admins");const sn=await ref.get();const d=sn.exists?dataOf(sn)||{}:{};
 const low=x=>String(x||"").trim().toLowerCase();const rmE=removeEmails.map(low);
 const emails=[...new Set([...(d.emails||[]),...(S.mode==="demo"?[]:FOUNDERS),...addEmails].map(low).filter(Boolean))].filter(e=>!rmE.includes(e)||FOUNDERS.includes(e));
 const uids=[...new Set([...(d.uids||[]),...addUids])].filter(u=>!removeUids.includes(u));
 await ref.set({emails,uids,updatedAt:Date.now(),by:S.me});
}
/* an organizer's own device makes sure their id is listed (founders included); in trial mode the switch works both ways */
let staffSync=false;
function ensureStaffUid(){
 if(staffSync||!S.me||!S.db||!S.adminReady)return;const listed=(S.adminUids||[]).includes(S.me);
 const want=S.isAdmin&&!listed?{addUids:[S.me]}:!S.isAdmin&&listed&&S.mode==="demo"?{removeUids:[S.me]}:null;
 if(!want)return;staffSync=true;saveAdmins(want).catch(()=>{}).finally(()=>setTimeout(()=>{staffSync=false},3000));
}
async function loadEmailMap(){
 const ids=Object.keys(S.profiles);
 if(S.mode==="firebase"){S.emailMap=S.emailMap||{};await Promise.all(ids.filter(id=>!S.emailMap[id]).map(async id=>{try{const sn=await S.db.doc("emails/"+id).get();if(sn.exists)S.emailMap[id]=dataOf(sn).email}catch(e){}}))}
 else if(S.mode==="cloud"){S.emailMap=S.emailMap||{};try{const pr=await S.cuser.profiles(ids);Object.keys(pr).forEach(id=>{if(pr[id]&&pr[id].email)S.emailMap[id]=pr[id].email})}catch(e){}}
}
function staffBanner(){
 if(!S.isAdmin)return "";const n=activeIds().filter(isStaff).length;
 return `<button class="card li staffbar" id="hstaff"><span class="staffic">${I.shield.replace('width="16" height="16"','width="24" height="24"')}</span><div class="grow" style="min-width:0"><b>運営者パネル</b><div class="small muted">運営メンバーの追加 ・ 活動日 ・ お知らせ ・ メンバー管理（運営 ${n}人）</div></div>${I.right.replace('<svg','<svg width="22" height="22"')}</button>`;
}
/* the "運営メンバー" tab of the organizer panel */
function staffTab(ab,redraw){
 const st=DRAFT.staff||(DRAFT.staff={sel:[],q:""});
 if((S.mode==="firebase"||S.mode==="cloud")&&!S.emailMapLoaded){S.emailMapLoaded=true;loadEmailMap().then(()=>redraw(false))}
 const ids=activeIds().sort((a,b)=>(isStaff(b)?1:0)-(isStaff(a)?1:0)||nameOf(a).localeCompare(nameOf(b),"ja"));
 const q=st.q.trim(),shown=ids.filter(u=>!q||nameOf(u).includes(q)||String(memberEmail(u)).toLowerCase().includes(q.toLowerCase()));
 const staffN=ids.filter(isStaff).length;st.sel=st.sel.filter(u=>ids.includes(u)&&!isStaff(u));
 const row=u=>{const s=isStaff(u),em=memberEmail(u),fd=isFounderId(u);
  return `<label class="li" style="min-height:60px;${s?"":"cursor:pointer"}">${avatar(u)}<div class="grow" style="min-width:0"><div class="row" style="gap:6px;flex-wrap:wrap"><b>${esc(nameOf(u))}</b>${u===S.me?'<span class="chip n">あなた</span>':""}${s?`<span class="chip r">${fd?"初期運営":"運営"}</span>`:""}</div><div class="small muted" style="word-break:break-all">${em?esc(em):S.mode==="demo"?"お試しモード":"メールアドレス確認中…"}</div></div>
   ${s?(fd||u===S.me?"":`<button type="button" class="btn sm ghost" data-unstaff="${u}">外す</button>`):`<input type="checkbox" data-pick-staff="${u}" ${st.sel.includes(u)?"checked":""} style="width:26px;height:26px;accent-color:var(--ng);flex:none" aria-label="${esc(nameOf(u))}を選ぶ">`}</label>`};
 setH(ab,`<div class="card"><h2>${I.shield}運営メンバー<span class="sp"></span><span class="chip r">${staffN}人</span></h2>
   <p class="small muted" style="margin:0">運営にしたいメンバーにチェックを入れて、下のボタンを押してください。運営のアイコンは<b style="color:var(--ng-d)">赤い枠</b>で表示されます。</p>
   ${S.mode==="firebase"?`<p class="small muted" style="margin:6px 0 0">運営になった人は、登録したメールアドレスの確認（確認メールのリンクを開く）が済むと、運営の操作ができるようになります。</p>`:""}
   <input class="in-t" id="stq" placeholder="名前・メールアドレスで探す" value="${esc(st.q)}" style="margin-top:12px" autocomplete="off">
   <div class="list" id="stlist" style="margin-top:6px">${shown.map(row).join("")||`<div class="empty">見つかりません</div>`}</div></div>
  <div class="staffgo"><button class="btn block big" id="stmake" style="background:var(--ng)" ${st.sel.length?"":"disabled"}>${st.sel.length?`選んだ${st.sel.length}人を運営にする`:"運営にする人を選んでください"}</button></div>
  ${S.mode==="demo"?"":`<details class="card"><summary style="font-weight:800;min-height:32px;cursor:pointer">メールアドレスで直接追加する</summary><p class="small muted">まだ登録していない人も、先にメールアドレスを入れておけます。</p><div class="row"><input class="in-t grow" id="sae" type="email" inputmode="email" autocapitalize="none" placeholder="追加するメールアドレス"><button class="btn sm" id="sadd" style="height:52px">追加</button></div></details>`}`);
 const refresh=()=>redraw(false);
 $("#stq",ab).oninput=e=>{st.q=e.target.value;const y=ab.parentElement.scrollTop;ab.__h=null;redraw(false);const i=$("#stq",ab);i.focus();try{i.setSelectionRange(i.value.length,i.value.length)}catch(x){}ab.parentElement.scrollTop=y};
 $$("[data-pick-staff]",ab).forEach(c=>c.onchange=()=>{const u=c.dataset.pickStaff;st.sel=c.checked?[...new Set([...st.sel,u])]:st.sel.filter(x=>x!==u);vib(6);const b=$("#stmake",ab);b.disabled=!st.sel.length;b.textContent=st.sel.length?`選んだ${st.sel.length}人を運営にする`:"運営にする人を選んでください"});
 $("#stmake",ab).onclick=()=>{
  const pick=st.sel.slice();if(!pick.length)return;
  const noMail=S.mode==="demo"?[]:pick.filter(u=>!memberEmail(u));
  if(noMail.length){toast(`${noMail.map(nameOf).join("、")}さんのメールアドレスを読み込めていません。少し待ってからもう一度押してください`);loadEmailMap().then(refresh);return}
  confirmDel(`${pick.map(u=>nameOf(u)+"さん").join("、")}を運営にしますか？`,async()=>{
   await saveAdmins({addEmails:pick.map(memberEmail).filter(Boolean),addUids:pick});st.sel=[];SND.success();vib([20,40,20]);
   toast(`${pick.length}人を運営にしました`);
   const tt=`あなたが運営メンバーになりました`,bd=S.mode==="firebase"?"確認メールのリンクを開いてメールアドレスの確認を済ませると、運営の操作ができます":"メニューの「運営者パネル」から操作できます";
   S.db.collection("notices").add({title:tt,body:bd,to:pick,by:S.me,at:Date.now(),kind:"notice"}).catch(()=>{});setTimeout(()=>broadcastPush("notice",tt,bd,pick,"./#notice",true),600);
  },"運営にする")};
 $$("[data-unstaff]",ab).forEach(b=>b.onclick=()=>{const u=b.dataset.unstaff;confirmDel(`${nameOf(u)}さんを運営から外しますか？`,async()=>{await saveAdmins({removeEmails:[memberEmail(u)].filter(Boolean),removeUids:[u]});toast("運営から外しました")},"外す")});
 const sa=$("#sadd",ab);if(sa)sa.onclick=async()=>{const e=$("#sae",ab).value.trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)){toast("メールアドレスの形式が正しくありません");vib([10,30,10]);return}
  const owner=Object.keys(S.profiles).find(id=>String(memberEmail(id)).toLowerCase()===e);
  try{await saveAdmins({addEmails:[e],addUids:owner?[owner]:[]});SND.ok();toast(`${e} を運営に追加しました`)}catch(x){dbErr(x);toast("追加できませんでした")}};
}

/* ========== お試しモード (trial) ==========
   Opening the file (or the link) with no Firebase settings starts the app straight away, filled with
   sample members, activities, RSVPs, goals, chat and notices. Everything works and is kept only on
   this device. Once EMBED_CFG is filled in (the circle's real setup), trial mode never appears. */
const TRIAL_KEY="pp-trial-db-v2",TRIAL_ME="trial_me";
const TRIAL_PEOPLE=[["田中 あや","3年","TOEIC","720"],["鈴木 けん","2年","TOEIC","610"],["高橋 しょう","1年","EIKEN","2級"],["伊藤 まい","4年","TOEIC","860"],["渡辺 りく","1年","TOEIC","480"],["山本 なな","2年","IELTS","6.0"],["中村 ゆう","3年","TOEIC","780"],["小林 さき","1年","EIKEN","準2級"],["加藤 たく","2年","TOEIC","540"],["吉田 みお","3年","TOEFL","72"],["山田 そら","1年","TOEIC","420"]];
const TRIAL_UNIS=["東京外国語大学","早稲田大学","明治大学","上智大学","法政大学"];
async function seedTrial(db){
 const now=Date.now(),td=today(),ws=weekStartYmd(),put=(p,d)=>db.doc(p).set(d);
 const ids=TRIAL_PEOPLE.map((_,i)=>"s"+(i+1)),CATS2=["リスニング","リーディング","スピーキング","単語","文法"];
 const r=rng(hashStr(td));const pickR=a=>a[Math.floor(r()*a.length)];
 // people
 await put("profiles/"+TRIAL_ME,{id:TRIAL_ME,name:"お試し ユーザー",bio:"Poke Pan をお試し中です。英語で話せる友だちを増やしたい！",university:"サンプル大学",faculty:"外国語学部",grade:"2年",current:{exam:"TOEIC",value:"600"},target:{exam:"TOEIC",value:"800"},examDate:addDays(td,45),
  scoreHistory:[{id:"h1",date:addDays(td,-150),exam:"TOEIC",value:"520"},{id:"h2",date:addDays(td,-60),exam:"TOEIC",value:"600"}],weekGoalMin:300,monthGoalMin:1200,totalMinutes:0,createdAt:now-40*864e5});
 for(let i=0;i<ids.length;i++){const [name,grade,exam,value]=TRIAL_PEOPLE[i];
  await put("profiles/"+ids[i],{id:ids[i],name,bio:pickR(["映画を字幕なしで見たい","留学を目指しています","TOEIC 800点が目標！","海外旅行で困らないように","英語の発音をよくしたい"]),university:TRIAL_UNIS[i%TRIAL_UNIS.length],faculty:pickR(["文学部","経済学部","法学部","理工学部","国際学部"]),grade,
   current:{exam,value},target:{exam:"TOEIC",value:"900"},totalMinutes:0,createdAt:now-(60-i)*864e5});
  await put("presence/"+ids[i],{lastSeen:i===1||i===4?now:now-(i+1)*7*36e5,loginAt:now-(i+1)*36e5,studying:i===1?{mode:"stopwatch",since:now-25*6e4,category:"リスニング"}:null})}
 // my study log (a 3-day streak, nothing yet today) + this week's goal and last week's
 const mine=[[1,45,"リスニング","Podcastを1本"],[2,30,"単語","単語アプリで100語"],[3,60,"スピーキング","オンライン英会話"],[5,25,"文法",""],[6,40,"リスニング","シャドーイング3本"],[8,50,"リーディング","英字ニュース"],[9,20,"単語",""],[11,35,"リスニング",""]];
 for(const [d,m,c,cm] of mine){const date=addDays(td,-d),id=rid(),at=jstMs(date,"21:10");
  await put(`data/users/${TRIAL_ME}/log_${id}`,{kind:"log",minutes:m,mode:"manual",date,category:c,comment:cm,at});
  await put("activity/act_"+id,{type:"study",by:TRIAL_ME,minutes:m,mode:"manual",date,category:c,comment:cm,at})}
 await put(`data/users/${TRIAL_ME}/goal_${ws}`,{kind:"goal",week:ws,totalMin:300,cats:{"リスニング":90,"単語":60},tasks:[{id:"t1",label:"単語",target:100,unit:"個",count:35},{id:"t2",label:"シャドーイング",target:3,unit:"回",count:1}],updatedAt:now});
 const lw=addDays(ws,-7);await put(`data/users/${TRIAL_ME}/goal_${lw}`,{kind:"goal",week:lw,totalMin:240,cats:{"リスニング":60},tasks:[{id:"t3",label:"単語",target:100,unit:"個",count:100}],updatedAt:now-7*864e5});
 // everybody else's study
 for(let i=0;i<ids.length;i++)for(let k=0;k<2+Math.floor(r()*4);k++){const date=addDays(td,-Math.floor(r()*10)),m=[15,20,30,45,60,90][Math.floor(r()*6)],c=pickR(CATS2);
  await put(`activity/act_${ids[i]}_${k}`,{type:"study",by:ids[i],minutes:m,mode:"manual",date,category:c,comment:"",at:jstMs(date,"20:00")+i*6e4})}
 await put("settings/team",{id:"tg1",title:"今週はみんなで20時間",minutes:1200,start:ws,end:addDays(ws,6),by:"s1",updatedAt:now});
 // activities: tomorrow (answer it!), next week, and one that already happened (with teams)
 const ev=(date,status,extra={})=>({title:"英会話サークル 定例",date,start:"18:30",end:"20:30",place:"3号館 201",status,note:"",deadlineH:3,overnight:false,createdAt:now-3*864e5,createdBy:"s1",...extra});
 const e1=ev(addDays(td,1),"confirmed",{note:"テーマ：休日の過ごし方。最初の10分は自己紹介ゲームです"}),e2=ev(addDays(td,8),"tentative"),e0=ev(addDays(td,-6),"confirmed");
 await put("events/tr_next",e1);await put("events/tr_week",e2);await put("events/tr_past",e0);
 const blank=e=>({version:0,generated:false,locked:false,cfg:{...TEAM_DEFAULT},teams:[],att:{},history:[],deadlineAt:evDeadline(e),createdAt:now,updatedBy:"s1",updatedAt:now});
 await put("events/tr_next/meta/teams",blank(e1));await put("events/tr_week/meta/teams",blank(e2));
 const rs=(eid,u,status,extra={})=>put(`events/${eid}/rsvp/${u}`,{status,eta:null,reason:"",at:now-(hashStr(u)%40)*36e5,changedLate:false,...extra});
 for(let i=0;i<7;i++)await rs("tr_next",ids[i],"going");
 await rs("tr_next",ids[7],"late",{eta:"19:00",reason:"授業が長引くため"});await rs("tr_next",ids[8],"absent",{reason:"アルバイト"});
 await rs("tr_week",ids[0],"going");await rs("tr_week",ids[3],"going");await rs("tr_week",ids[5],"absent");
 const went=[TRIAL_ME,...ids.slice(0,8)];for(const u of went)await rs("tr_past",u,"going");
 const lv={};[[TRIAL_ME,"TOEIC","600"],...ids.map((u,i)=>[u,TRIAL_PEOPLE[i][2],TRIAL_PEOPLE[i][3]])].forEach(([u,exam,value])=>lv[u]=levelOf({exam,value}));
 const teams=genTeams({ids:went,level:lv,late:{},cfg:{...TEAM_DEFAULT,leaders:{}},seed:"tr_past"});
 if(teams[0])teams[0].leader=teams[0].members.find(u=>u!==TRIAL_ME)||null;
 await put("events/tr_past/meta/teams",{...blank(e0),version:1,generated:true,teams,att:Object.fromEntries(went.map(u=>[u,"going"])),history:[{at:now-7*864e5,by:"s1",type:"auto",moves:[],joined:[],left:[]}]});
 // notices & chat
 await put("notices/tr_n1",{title:"Poke Pan へようこそ（お試しモード）",body:"これはサンプルのデータです。出欠の回答、チーム作成、学習の記録、今週の目標など、自由に押して試してください。\nデータはこの端末だけに保存され、「お試し」→「サンプルを最初に戻す」でいつでも元に戻せます。",to:"all",by:"s1",at:now-36e5,kind:"notice"});
 await put("notices/tr_n2",{title:"活動予定：英会話サークル 定例",body:`${fmtMD(e1.date)} 18:30–20:30\n3号館 201\n出欠の回答をお願いします（締め切り：開始の3時間前。回答がない場合は欠席扱いになります）`,to:"all",by:"s1",at:now-2*864e5,kind:"event",eid:"tr_next"});
 const msgs=[["s1","明日の定例、テーマは「休日の過ごし方」です！",-5*36e5],["s4","了解です！英語で話せるように準備しておきます",-4.5*36e5],["s8","少し遅れます🙏 19時ごろ着きます",-3*36e5],["s2","今リスニングしてます🎧",-25*6e4]];
 for(const [by,text,dt] of msgs)await db.collection("chats/room_all/messages").add({by,text,at:now+dt,...(dt===msgs[0][2]?{reactions:{s4:"like",s2:"like",s8:"clap"}}:{})});
 await put("chats/room_all",{type:"group",name:"全体チャット",members:[TRIAL_ME,...ids],createdAt:now-30*864e5,lastAt:now+msgs[3][2],lastText:msgs[3][1],lastBy:msgs[3][0],createdBy:"s1"});
 await put("settings/trial",{seededAt:now});
}
async function bootTrial(origin){
 S.mode="demo";S.trial=origin;S.db=createLocalDB(TRIAL_KEY);S.isAdmin=S.demoAdmin;
 const meta=await S.db.doc("settings/trial").get();
 if(!meta.exists||Date.now()-((dataOf(meta)||{}).seededAt||0)>5*864e5){if(meta.exists){S.db._reset();S.trialRefreshed=true}await seedTrial(S.db)}
 else{const now=Date.now();await S.db.doc("presence/s2").set({lastSeen:now,loginAt:now-36e5,studying:{mode:"stopwatch",since:now-25*6e4,category:"リスニング"}});await S.db.doc("presence/s5").set({lastSeen:now,loginAt:now-2*36e5,studying:null})}
 S.me=TRIAL_ME;S.account={email:"お試しモード",id:TRIAL_ME};startData();
 if(S.trialRefreshed)setTimeout(()=>toast("お試しデータを新しい日付で作り直しました"),2500);
}
function trialCard(){
 if(!S.trial)return "";
 return `<div class="card trialcard"><div class="row" style="gap:12px;align-items:flex-start"><span style="font-size:26px">🧪</span><div class="grow"><b>お試しモードです</b><div class="small muted">サンプルのメンバー11人・予定・目標が入っています。何を押しても大丈夫。データはこの端末だけに保存されます。</div></div></div>
  <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn sm" data-trial="rsvp">明日の出欠に答える</button><button class="btn sm ghost" data-trial="menu">お試しメニュー</button></div></div>`;
}
function bindTrialCard(root){$$("[data-trial]",root).forEach(b=>b.onclick=()=>{if(b.dataset.trial==="menu")trialSheet();else{const e=S.events.find(x=>x.id==="tr_next");if(e)openEvent(e.id);else go("plan")}})}
function trialSheet(){
 const o=S.trial;
 openSheet(`<h3>🧪 お試しモード</h3><p class="muted" style="margin:4px 0 0">サンプルのデータで、すべての機能を試せます。データはこの端末だけに保存され、ほかの人には見えません。</p>
  <div class="list" style="margin-top:12px">
   <div class="li" style="align-items:flex-start"><span style="font-size:22px">👥</span><div class="grow small"><b>試してみること</b><br>・ホームの「出欠を回答」→ 明日の定例に答える<br>・予定 → 明日の活動 →（運営メニュー）「今すぐ作る」でチーム分け<br>・記録 → 学習を記録して「今週の目標」が進むのを確認<br>・メニュー → 目標スコア・通知設定</div></div>
   <label class="li" style="cursor:pointer"><div class="grow"><b>運営として使う</b><div class="small muted">オフにすると、メンバーから見た画面になります</div></div><input type="checkbox" class="sw" id="tadm" ${S.demoAdmin?"checked":""}></label>
  </div>
  <button class="btn block ghost" id="treset" style="margin-top:12px">サンプルを最初に戻す</button>
  ${o==="cloud"?`<button class="btn block" id="tshared" style="margin-top:10px">共有モードで使う（claude.ai に保存）</button><p class="small muted" style="margin:6px 2px 0">あなたの本当のデータで使い始めます。共有した相手もアプリに参加できます。</p>`:""}
  ${o==="file"?`<button class="btn block" id="tsetup" style="margin-top:10px">サークルで使う設定へ（Firebase）</button><p class="small muted" style="margin:6px 2px 0">メンバー全員で使うには、無料の Firebase を設定します（手順は画面に出ます）。</p>`:""}`,(sh,close)=>{
  $("#tadm",sh).onchange=e=>{lsSet("ec-demo-admin",e.target.checked?"1":"0");location.reload()};
  $("#treset",sh).onclick=()=>{close();setTimeout(()=>confirmDel("サンプルデータを最初の状態に戻しますか？お試しで入力した内容は消えます",async()=>{S.db._reset();Object.keys(localStorage).filter(k=>/^pp-(n|relay|sched|hist|late|evrem|evpush|weekprompt)[:-]/.test(k)||k.startsWith("ec-badges:"+TRIAL_ME)).forEach(k=>lsDel(k));setTimeout(()=>location.reload(),200)},"元に戻す"),300)};
  const ts=$("#tshared",sh);if(ts)ts.onclick=()=>{lsSet("pp-mode","shared");try{location.hash="shared"}catch(e){}location.reload()};
  const su=$("#tsetup",sh);if(su)su.onclick=()=>{lsSet("pp-setup","1");try{history.replaceState(null,"",location.pathname)}catch(e){}location.reload()};
 });
}

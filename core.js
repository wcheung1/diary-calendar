/* =========================================================================
   core.js — 行事曆核心、Firebase 同步、模板樹、兒童排程時鐘、訪客模式與用量
   2026-12-19a 第三期分檔架構：學習角影片改用 object-fit:contain 完整顯示並新增容器式滿版全螢幕，修正 iPad Safari 橫向全螢幕左右裁切
   ========================================================================= */
window.APP = window.APP || {};

/* ★ 版本印記。撞到「明明改咗但係一模一樣」嗰陣，第一件事就係睇呢個號碼。 */
const BUILD = "2026-12-19a";
/* dataURL 字元上限。超咗會自動降質，再唔得就唔准送。
   ⚠ 一定要擺頂層：睇相傾偈嗰個 IIFE 同 AI 嗰個 IIFE（bookAI.desc、bookSeeAsk）都用。
     09-11a 到 09-21b 佢住喺前者，後者一用就 ReferenceError（Safari：Can't find variable）——
     🖼 補圖同 👀 睇埋幅圖由第一日就冇行過，而測試個 sandbox 自己塞咗個 PIC_MAX_CH 入去，冇捉到。 */
const PIC_MAX_CH = 700000;
console.log("%c屋企行事曆 build " + BUILD, "background:#2e7d64;color:#fff;padding:2px 8px;border-radius:4px");
/* =========================================================
   💡 避雷策略 3：借殼上市 (設定 Firebase)
   請將下面嘅 config 替換為你嘅 Firebase 設定
   ---------------------------------------------------------
   ⚠ 下面個 apiKey 係公開嘅，冇問題 —— Firebase 個 apiKey 淨係識別
   邊個 project，唔係密碼。真正擋人嘅係 Realtime Database 嘅安全規則。
   截至 2026-08-18 已部署嘅規則（同 repo 入面 database.rules.json 一樣，
   六個節點，直接成段 copy 得落 Firebase Console）：

     {
       "rules": {
         "diary_calendar_data":   { "$uid": { ".read": "$uid === auth.uid",
                                              ".write": "$uid === auth.uid" } },
         "diary_calendar_think":  { "$uid": { ".read": "$uid === auth.uid",
                                              ".write": "$uid === auth.uid" } },
         "diary_calendar_sos":    { "$uid": { ".read": "$uid === auth.uid",
                                              ".write": "$uid === auth.uid" } },
         "diary_calendar_log":    { "$uid": { ".read": "$uid === auth.uid",
                                              ".write": "$uid === auth.uid" } },
         "diary_calendar_cost":   { "$uid": { ".read": "$uid === auth.uid",
                                              ".write": "$uid === auth.uid" } },
         "diary_calendar_notice": { "$uid": { ".read": "$uid === auth.uid",
                                              ".write": "$uid === auth.uid" } },
         "diary_calendar_story":  { "$uid": { ".read": "$uid === auth.uid",
                                              ".write": "$uid === auth.uid" } },
         "diary_calendar_list":   { "$uid": { ".read": "$uid === auth.uid",
                                              ".write": "$uid === auth.uid" } },
         "diary_calendar_book":   { "$uid": { ".read": "$uid === auth.uid",
                                              ".write": "$uid === auth.uid" } }
       }
     }
   邊個節點做乜：data＝主 state；think＝AI 推理記錄；sos＝「🆘 搵爹哋」；
   log＝Data Log；cost＝用量計數；notice＝📋 待辦嘅通告原文；
   story＝📖 聽故事（idx＝索引，doc＝逐篇正文）；
   list＝📋 清單（idx＝索引，doc＝逐張嘅項目）；
   book＝📕 睇書（cov＝封面縮圖，doc＝text.md 切好嘅逐版文字／字幕，
     done＝已經睇完，teach＝🙋 請爹哋教，rot＝爹哋定低嘅打側角度）。
     後面三個都係 $uid 底下嘅子鍵，規則一個字都唔使改。
   ⚠ 睇書嘅**索引**（書名／科目／資料夾／排版／狀態／次序）擺喺主 state 嘅
     state.books，同 state.hub.items 一樣——三十本書大約 6KB，順序同 undo 即刻有得用。
     但封面（一張二十幾 KB）同 text.md（成本書幾十 KB）一定唔可以入主 state，
     因為主 state 掛住全樹監聽，Charlotte 部機每次開機都要拖。
   ⚠ 清單係全 app 第一個 **Charlotte 自己寫得入去** 嘅平行節點。
     「佢改唔到爹哋張清單」呢條規矩係喺 JS 度做嘅——同一個 uid，
     Firebase 規則層面攔唔到。攔唔攔到嘅分別：佢用個 app 係攔到嘅；
     佢學識開 console 就攔唔到。呢個係一個七歲人嘅門檻，唔係一道保安門。
   ⚠ 少咗邊個節點，邊嚿嘢就上唔到雲——sos 會出紅字，notice 會喺通告行
     顯示「☁ 原文上唔到雲」，story 會喺學習角同管理版出「⚠ 攞唔到」。
   ⚠ 訪客模式係同一個 uid，所以規則層面攔唔到 Charlotte。「未放出嘅故事
     佢見唔到」係喺 JS 做嘅（storyRenderKid 只攞 status==="out"，
     連 doc 都唔會 fetch），同其餘六個節點一樣。

   即係：淨係本人先讀寫得到自己 uid 下面嗰份資料；root 同其他路徑冇寫
   .read/.write，預設一律拒絕。未登入嗰陣 auth 係 null，條式永遠唔成立。
   ⚠ 呢段淨係「文件」，唔會生效。改咗 Firebase Console 嘅規則之後，
   記得順手改返呢度同 database.rules.json，唔好等佢過時。
========================================================= */
const firebaseConfig = {
  // 👇 填返你嗰堆資料落去 👇
  apiKey: "AIzaSyDXlroNl0pzWiR5aJfwzmt0NpHckxLDbC8",
  authDomain: "diarycalendar1.firebaseapp.com", 
  databaseURL: "https://diarycalendar1-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "diarycalendar1",
  storageBucket: "diarycalendar1.firebasestorage.app",
  messagingSenderId: "546759472375",
  appId: "1:546759472375:web:c320078a6788d0cd9dcff2"
};

// 初始化 Firebase
if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}
const auth = firebase.auth();
const db = firebase.database();

let currentUser = null;
let dbRef = null;

// 登入掣邏輯
const btnLogin = document.getElementById('btnLogin');
btnLogin.onclick = () => {
  if (currentUser) {
    /* 錯手撳一下就要成個重新登入（仲要彈 Google 視窗），所以問一句先。 */
    if (!confirm('確定要登出？\n\n登出之後要重新用 Google 登入先用得返。')) return;
    auth.signOut();
  } else {
    const provider = new firebase.auth.GoogleAuthProvider();
    auth.signInWithPopup(provider).catch(err => {
      alert('登入失敗，可能被防火牆攔截: ' + err.message);
    });
  }
};

// 監聽登入狀態
auth.onAuthStateChanged(user => {
  if (user) {
    currentUser = user;
    btnLogin.textContent = '🔓 登出 (' + user.email + ')';
    
    // 🔥 將資料放喺 DB 裡面一個全新嘅 node 叫 diary_calendar_data
    // 咁樣就唔會影響你原本嘅資料
    dbRef = db.ref('diary_calendar_data/' + user.uid);
    loadFromFirebase();
    /* 📖 聽故事：索引係另一個節點，唔跟主 state 落嚟，要自己攞一次。
       fire-and-forget——攞唔到就係三態嘅第三態，唔會阻住行事曆載入。 */
    try{ if(typeof window.storyBoot === 'function') window.storyBoot(true); }catch(e){}
    try{ if(typeof window.listBoot === 'function') window.listBoot(true); }catch(e){}
  } else {
    currentUser = null;
    btnLogin.textContent = '👤 Google 登入';
    dbRef = null;
    LogCloud.stop();        /* 登出：熄咗 Data Log 監聽，免得下一個帳號撈亂資料 */
    aiLogLegacy = false;
    CostCloud.stop();       /* 同上：用量單據監聽都要熄埋 */
    aiCostLegacy = false;
    /* 故事索引同清單都要清返，唔係登出咗仲掛住上一個帳號嘅嘢 */
    try{ if(typeof window.storyBoot === 'function') window.storyBoot(true); }catch(e){}
    try{ if(typeof window.listBoot === 'function') window.listBoot(true); }catch(e){}
    
    // 登出後讀取 LocalStorage (離線版)
    state = sanitizeState(LocalStore.load());
    renderTree();
    renderCal();
  }
});

/* =========================================================
   儲存層 Adapter (自動判定：登入就上雲，未登入就落 Local)
========================================================= */
const LocalStore = {
  KEY: 'diarycal_v1',
  load(){
    try{ const raw = localStorage.getItem(this.KEY); return raw ? JSON.parse(raw) : null; }
    catch(e){ return null; }
  },
  save(data){
    try{ localStorage.setItem(this.KEY, JSON.stringify(data)); } catch(e){ }
  }
};

/* =========================================================
   思考記錄 ThinkStore（推理模型嘅 reasoning_content）
   ---------------------------------------------------------
   點解唔擺落 state.ai.log？因為 save() 係將成個 state object
   upload 上 Firebase（dbRef.update(payload)），而推理過程通常
   係答案嘅三至十倍長。擺落 state 等於：每改一次行事曆都要多傳
   幾十 KB、開機要多 parse 一大嚿、仲會逼爆 LOG_MAX 個 ring buffer。
   所以另開一個 IndexedDB：非同步、同 localStorage 同 Firebase 完全
   分離、平時一個字都唔會讀，淨係匯出嗰陣先攞出嚟。寫入係 fire-and-
   forget，唔 await，所以連傾偈都唔會拖慢。
========================================================= */
const ThinkStore = {
  DB:'diarycal_think', STORE:'think', MAX:400, CAP:20000, _p:null,
  open(){
    if(this._p) return this._p;
    const self = this;
    this._p = new Promise(function(res, rej){
      let req;
      try{ req = indexedDB.open(self.DB, 1); }catch(e){ return rej(e); }
      req.onupgradeneeded = function(){
        const db = req.result;
        if(!db.objectStoreNames.contains(self.STORE)){
          const os = db.createObjectStore(self.STORE, {keyPath:'id'});
          os.createIndex('at','at',{unique:false});
        }
      };
      req.onsuccess = function(){ res(req.result); };
      req.onerror   = function(){ rej(req.error); };
    });
    return this._p;
  },
  async put(rec){
    try{
      if(rec && rec.reason && rec.reason.length > this.CAP){
        rec.cut = rec.reason.length;
        rec.reason = rec.reason.slice(0, this.CAP);
      }
      const db = await this.open();
      const STORE = this.STORE;
      await new Promise(function(res, rej){
        const tx = db.transaction(STORE,'readwrite');
        tx.objectStore(STORE).put(rec);
        tx.oncomplete = res; tx.onerror = function(){ rej(tx.error); };
      });
      this.trim();
    }catch(e){ /* 記唔到就算數，絕對唔可以影響傾偈 */ }
  },
  async all(){
    try{
      const db = await this.open();
      const STORE = this.STORE;
      return await new Promise(function(res, rej){
        const tx = db.transaction(STORE,'readonly');
        const rq = tx.objectStore(STORE).getAll();
        rq.onsuccess = function(){ res(rq.result||[]); };
        rq.onerror   = function(){ rej(rq.error); };
      });
    }catch(e){ return []; }
  },
  async map(){
    const m = {}; (await this.all()).forEach(function(r){ m[r.id] = r; }); return m;
  },
  async count(){ return (await this.all()).length; },
  async trim(){
    try{
      const all = await this.all();
      if(all.length <= this.MAX) return;
      all.sort(function(a,b){ return String(a.at).localeCompare(String(b.at)); });
      const kill = all.slice(0, all.length - this.MAX).map(function(x){ return x.id; });
      const db = await this.open();
      const tx = db.transaction(this.STORE,'readwrite');
      const os = tx.objectStore(this.STORE);
      kill.forEach(function(id){ os.delete(id); });
    }catch(e){}
  },
  async clear(){
    try{
      const db = await this.open();
      const STORE = this.STORE;
      await new Promise(function(res, rej){
        const tx = db.transaction(STORE,'readwrite');
        tx.objectStore(STORE).clear();
        tx.oncomplete = res; tx.onerror = function(){ rej(tx.error); };
      });
    }catch(e){}
  }
};

/* =========================================================
   ThinkCloud：將思考記錄同步去雲，等 iPad 錄低嘅嘢喺電腦匯得到
   ---------------------------------------------------------
   路徑係 diary_calendar_think/<uid>，**唔係** diary_calendar_data/<uid>
   下面。呢個分別好緊要：dbRef.on('value') 係監聽住成個
   diary_calendar_data/<uid> subtree，只要有嘢喺嗰下面，行事曆每改一次
   就會將全部推理過程重新下載一次。擺去平行節點就完全避開個監聽器。

   讀寫都係一次性（once / set），冇任何長期監聽。寫入唔 await。
   Firebase 寫唔到（例如安全規則未開）都唔會出事，本機 IndexedDB 照有。
========================================================= */
const ThinkCloud = {
  ROOT:'diary_calendar_think', lastError:'',
  ref(){
    try{
      if(!currentUser || !currentUser.uid || typeof db === 'undefined') return null;
      return db.ref(this.ROOT + '/' + currentUser.uid);
    }catch(e){ return null; }
  },
  /* 用時間做 key，等 orderByKey() 就等於順時序，慳返一個 index */
  key(rec){
    return String(rec.at||'').replace(/[.:#$\[\]\/]/g,'-') + '__' + String(rec.id||'').replace(/[.:#$\[\]\/]/g,'-');
  },
  put(rec){
    const r = this.ref(); if(!r) return;
    const self = this;
    try{
      r.child(this.key(rec)).set(rec)
        .then(function(){ self.lastError = ''; })
        .catch(function(err){ self.lastError = String((err && err.message) || err); });
    }catch(e){ this.lastError = String(e.message||e); }
  },
  async all(){
    const r = this.ref(); if(!r) return [];
    try{
      const snap = await r.once('value');
      const v = snap.val() || {};
      const out = [];
      Object.keys(v).forEach(function(k){ if(v[k]) out.push(Object.assign({_k:k}, v[k])); });
      this.lastError = '';
      return out;
    }catch(err){ this.lastError = String((err && err.message) || err); return []; }
  },
  /* 匯出嗰陣本身已經全部讀晒落嚟，順手剷走超額嗰啲，零額外成本 */
  async trimWith(list, max){
    const r = this.ref(); if(!r || list.length <= max) return;
    try{
      list.sort(function(a,b){ return String(a._k).localeCompare(String(b._k)); });
      const kill = list.slice(0, list.length - max);
      const upd = {}; kill.forEach(function(x){ upd[x._k] = null; });
      await r.update(upd);
    }catch(e){}
  },
  async clear(){
    const r = this.ref(); if(!r) return;
    try{ await r.remove(); }catch(e){}
  }
};

/* 一次過寫本機同雲：本機一定成功，雲盡力而為 */
function saveThink(rec){
  try{ ThinkStore.put(rec); }catch(e){}
  try{ ThinkCloud.put(rec); }catch(e){}
}
/* 匯出用：兩邊夾埋，同一條 id 以有內容嗰份為準 */
async function thinkMapMerged(){
  const m = {};
  const cloud = await ThinkCloud.all();
  cloud.forEach(function(r){ if(r && r.id) m[r.id] = r; });
  ThinkCloud.trimWith(cloud, ThinkStore.MAX);
  const local = await ThinkStore.all();
  local.forEach(function(r){ if(r && r.id && !m[r.id]) m[r.id] = r; });
  return m;
}
async function thinkCounts(){
  let loc = 0, cld = 0;
  try{ loc = await ThinkStore.count(); }catch(e){}
  try{ cld = (await ThinkCloud.all()).length; }catch(e){}
  return {local:loc, cloud:cld, err:ThinkCloud.lastError, signed: !!ThinkCloud.ref()};
}

/* =========================================================
   LogCloud：Data Log 嘅獨立雲端儲存（diary_calendar_log/<uid>）
   =========================================================
   點解要有佢：以前成份 Data Log 塞喺 state.ai.log，save() 每次將成個
   state 上傳（實測 469KB，其中 81% 係 log）——撳一個功課剔、拖一格
   時間，都要陪跑成份 log。而家：
     · log 有自己嘅平行節點 diary_calendar_log/<uid>，主 state 唔再包佢
     · 新記錄逐條寫（每條幾百 byte），唔會成份重傳
     · 開機只載最近 PAGE 條，之後靠監聽逐條收新嘢；想睇更舊撳「載入更舊」
   套路照抄 ThinkCloud（同一款 key、同一款「寫唔到就算數」作風）。
   同 ThinkCloud 唯一唔同：呢度有裝監聽器——因為 Data Log 要即時顯示
   （訪客傾偈，主人另一部機要見到），思考記錄就唔使即時。

   記憶體嗰邊：state.ai.log 呢個名照樣存在，內容係「已載入嗰批＋今個
   session 新增嘅」。呢個係刻意嘅——成份 code 有十幾處讀緊
   state.ai.log（AI 排程攞最近 14 條、提煉規則最多攞 90 條、版面顯示
   ……全部都係攞「最近嗰批」），保留呢個名，嗰十幾處一行都唔使改。

   ⚠ 呢個 module 係頂層 code：唔准喺度叫 toast()／ensureAI()／short()
   ——佢哋住喺 AI 嗰個 IIFE 入面，喺度叫會 ReferenceError（之前「報數」
   個 bug 就係咁嚟）。要同 UI 溝通一律行 window.__aiLog* 呢啲接線位。 */
const LogCloud = {
  ROOT:'diary_calendar_log',
  PAGE:300,           /* 開機載入／每撳一次「載入更舊」嘅條數：夠冚版面顯示同提煉規則（最多用 90 條）有突 */
  lastError:'',
  total:null,         /* 雲端總條數（開機「點人頭」攞返嚟；點唔到就 null，UI 會轉做「已載入 X 條」） */
  oldestKey:null,     /* 已載入嗰批入面最舊嘅 key：「載入更舊」由呢度再向前揭 */
  newestKey:null,     /* 已載入最新嘅 key：live 監聽由呢度之後開始收 */
  allLoaded:false,    /* true＝雲端成份 log 已經喺記憶體（匯出／訪客匯出靠佢判斷齊唔齊） */
  started:false,
  onChange:null,      /* 收到新記錄之後要做嘅嘢（AI 嗰邊會塞 renderLog 入嚟） */
  _q:null,            /* live 監聽緊嗰條 query，登出／重啟要 off() 佢 */
  _keys:null,         /* 點人頭攞返嚟嘅 key 清單，順便俾 trimTo() 精準剪舊嘢 */
  ref(){
    try{
      if(!currentUser || !currentUser.uid || typeof db === 'undefined') return null;
      return db.ref(this.ROOT + '/' + currentUser.uid);
    }catch(e){ return null; }
  },
  /* key 同 ThinkCloud 一樣用「時間__id」：
     ① orderByKey() 就等於順時序，唔使開 index
     ② key 係由條資料自己算出嚟——同一條寫幾多次都係蓋返同一個位，
        所以遷移／匯入就算意外行多次，天生都唔會出現重複 */
  key(rec){
    return String(rec.at||'').replace(/[.:#$\[\]\/]/g,'-') + '__' + String(rec.id||'').replace(/[.:#$\[\]\/]/g,'-');
  },
  /* 逐條寫上雲。fire-and-forget：同 saveThink 一樣，雲端寫唔到都絕對唔可以影響傾偈 */
  put(rec){
    const r = this.ref(); if(!r || !rec || !rec.id) return;
    const self = this;
    try{
      r.child(this.key(rec)).set(rec)
        .then(function(){ self.lastError = ''; })
        .catch(function(err){ self.lastError = String((err && err.message) || err); });
    }catch(e){ this.lastError = String(e.message||e); }
  },
  /* 批量寫（遷移／匯入用）。一次 200 條起一個 update，唔好一嚿幾百 KB 掟上去阻塞部 iPad */
  async putMany(list){
    const r = this.ref(); if(!r || !list || !list.length) return;
    for(let i = 0; i < list.length; i += 200){
      const upd = {};
      list.slice(i, i+200).forEach((x)=>{ if(x && x.id) upd[this.key(x)] = x; });
      await r.update(upd);
    }
  },
  remove(rec){
    const r = this.ref(); if(!r || !rec) return;
    try{
      r.child(this.key(rec)).remove().catch(function(){});
      if(this.total != null && this.total > 0) this.total--;
    }catch(e){}
  },
  /* 將一條記錄放入 state.ai.log（記憶體）：同一個 id 已經有就成條蓋過去
     （代表另一邊改咗旗，例如「已還原」），未有就按時間序插入返啱位。
     回傳 true＝真係新記錄。唔可以叫 ensureAI()（佢喺 IIFE 入面），所以自己補結構 */
  _ingest(rec){
    if(!rec || !rec.id) return false;
    if(!state || typeof state !== 'object') return false;
    if(!state.ai || typeof state.ai !== 'object') state.ai = {};
    if(!Array.isArray(state.ai.log)) state.ai.log = [];
    const L = state.ai.log;
    for(let i = 0; i < L.length; i++){
      if(L[i] && L[i].id === rec.id){ L[i] = rec; return false; }
    }
    const k = this.key(rec);
    let j = L.length;
    while(j > 0 && this.key(L[j-1]) > k) j--;
    L.splice(j, 0, rec);
    return true;
  },
  /* 開機：載最近一頁，然後掛 live 監聽。
     opt.fromMemory＝true：記憶體嗰份已經係全份（遷移／匯入啱啱做完），唔使再落雲攞 */
  async start(opt){
    opt = opt || {};
    this.stop();
    const r = this.ref(); if(!r) return;
    this.started = true;
    try{
      if(opt.fromMemory){
        const L = (state && state.ai && Array.isArray(state.ai.log)) ? state.ai.log : [];
        this.allLoaded = true;
        this.total = L.length;
        this.oldestKey = L.length ? this.key(L[0]) : null;
        this.newestKey = L.length ? this.key(L[L.length-1]) : null;
      }else{
        const snap = await r.orderByKey().limitToLast(this.PAGE).once('value');
        const v = snap.val() || {};
        const keys = Object.keys(v).sort();
        for(const k of keys){ if(v[k]) this._ingest(v[k]); }
        this.oldestKey = keys.length ? keys[0] : null;
        this.newestKey = keys.length ? keys[keys.length-1] : null;
        this.allLoaded = keys.length < this.PAGE;   /* 一頁都裝唔滿＝已經係全部 */
        if(this.allLoaded) this.total = keys.length;
      }
      this.lastError = '';
    }catch(err){ this.lastError = String((err && err.message) || err); }
    /* live 監聽：由「已載入最新嗰條」開始向後收（startAt 係包含式，
       重疊嗰一條 _ingest 會用 id 擋走）。刻意唔掛喺成個節點度——
       RTDB 任何監聽都會將 query 範圍內嘅資料全份同步落嚟，掛全節點
       就等於開機拉晒幾千條，本末倒置。代價：另一部機「改舊記錄嘅旗」
       唔會即時推過嚟（refresh 先見）；新記錄就一定即時到——驗收要求嘅係後者 */
    try{
      const q = this.newestKey ? r.orderByKey().startAt(this.newestKey) : r.orderByKey();
      const self = this;
      q.on('child_added', function(s){
        const rec = s.val(); if(!rec) return;
        const isNew = self._ingest(rec);
        if(isNew){
          if(!self.newestKey || s.key > self.newestKey) self.newestKey = s.key;
          if(self.total != null) self.total++;
        }
        if(typeof self.onChange === 'function'){ try{ self.onChange(); }catch(e){} }
      });
      this._q = q;
    }catch(e){}
    if(typeof this.onChange === 'function'){ try{ this.onChange(); }catch(e){} }
  },
  stop(){
    try{ if(this._q) this._q.off(); }catch(e){}
    this._q = null; this.started = false;
    this.total = null; this.oldestKey = null; this.newestKey = null;
    this.allLoaded = false; this._keys = null;
  },
  /* 「載入更舊」：由 oldestKey 再向前揭一頁。攞唔到會 throw，交返俾個掣話俾用戶知 */
  async loadOlder(){
    const r = this.ref(); if(!r || this.allLoaded) return 0;
    const want = this.oldestKey ? this.PAGE + 1 : this.PAGE;   /* +1 因為 endAt 連自己嗰條都計埋 */
    const q = this.oldestKey
      ? r.orderByKey().endAt(this.oldestKey).limitToLast(want)
      : r.orderByKey().limitToLast(want);
    const snap = await q.once('value');
    const v = snap.val() || {};
    const keys = Object.keys(v).sort();
    let added = 0;
    for(const k of keys){ if(v[k] && this._ingest(v[k])) added++; }
    if(keys.length) this.oldestKey = keys[0];
    if(keys.length < want) this.allLoaded = true;
    if(this.allLoaded && state && state.ai && Array.isArray(state.ai.log)) this.total = state.ai.log.length;
    return added;
  },
  /* 匯出／備份／訪客對話匯出之前叫呢個：將雲端成份 log 攞晒落記憶體。
     回傳 true＝記憶體而家係齊嘅；false＝攞唔到（caller 要問用戶點算） */
  async fetchAll(){
    if(!currentUser) return true;            /* 未登入：本機嗰份本身就係全份 */
    if(this.allLoaded) return true;
    const r = this.ref(); if(!r) return true;
    try{
      const snap = await r.once('value');
      const v = snap.val() || {};
      const keys = Object.keys(v).sort();
      for(const k of keys){ if(v[k]) this._ingest(v[k]); }
      if(keys.length) this.oldestKey = keys[0];
      if(keys.length && (!this.newestKey || keys[keys.length-1] > this.newestKey)) this.newestKey = keys[keys.length-1];
      this.allLoaded = true;
      this.total = (state && state.ai && Array.isArray(state.ai.log)) ? state.ai.log.length : keys.length;
      this.lastError = '';
      return true;
    }catch(err){ this.lastError = String((err && err.message) || err); return false; }
  },
  async clear(){
    const r = this.ref(); if(!r) return true;   /* 未登入：冇雲端嘢要清 */
    try{
      await r.remove();
      this.total = 0; this.oldestKey = null; this.newestKey = null; this.allLoaded = true; this._keys = [];
      return true;
    }catch(err){ this.lastError = String((err && err.message) || err); return false; }
  },
  /* 成份換走（匯入備份用）：先清雲端，再分批寫入，最後由記憶體重啟監聽。
     caller 要先將 state.ai.log 設做想要嗰份先好叫 */
  async replaceAll(list){
    const r = this.ref(); if(!r) return false;
    try{
      await r.remove();
      await this.putMany(list);
      await this.start({fromMemory:true});
      this.lastError = '';
      return true;
    }catch(err){ this.lastError = String((err && err.message) || err); return false; }
  },
  /* 「點人頭」：用 RTDB REST 嘅 shallow 模式淨係攞 key 清單（唔攞內容），
     1000 條先廿零 KB。SDK 冇呢招，所以呢度係成個 app 唯一直接打 REST 嘅位。
     打唔通（防火牆／離線）唔會出事——照樣運作，只係總數轉做「已載入 X 條」 */
  async fetchCount(){
    try{
      const r = this.ref(); if(!r || !currentUser) return null;
      const tok = await currentUser.getIdToken();
      const res = await fetch(r.toString() + '.json?shallow=true&auth=' + encodeURIComponent(tok));
      if(!res.ok) throw new Error('HTTP ' + res.status);
      const j = await res.json();
      const keys = j ? Object.keys(j).sort() : [];
      this._keys = keys;
      this.total = keys.length;
      return this.total;
    }catch(e){ return null; }
  },
  /* 雲端多過 max 條就剷走最舊嗰啲。用點人頭嗰份 key 清單嚟剪，唔使下載
     內容都剪得準；冇清單（REST 打唔通）就唔郁，下次開機再算 */
  async trimTo(max){
    const r = this.ref(); if(!r) return;
    try{
      if(!Array.isArray(this._keys) || this._keys.length <= max) return;
      const kill = this._keys.slice(0, this._keys.length - max);
      for(let i = 0; i < kill.length; i += 200){
        const upd = {};
        kill.slice(i, i+200).forEach(function(k){ upd[k] = null; });
        await r.update(upd);
      }
      this._keys = this._keys.slice(kill.length);
      this.total = this._keys.length;
    }catch(e){}
  }
};

/* aiLogLegacy＝true 表示雲端主 state 仲揸住舊式 ai.log（遷移未完成／失敗）。
   呢段期間 save() 要維持 100% 舊行為（連 log 上傳）——因為 update() 係
   成個 ai 節點換走，如果遷移未做完 save() 就剝走 log，第一下 save 就會
   將雲端嗰份舊 log 剷咗，等於未搬屋先燒屋。 */
let aiLogLegacy = false;

/* ============ 一次性遷移：舊 state.ai.log 搬去 diary_calendar_log ============
   次序好緊要：①分批寫過去新屋 → ②點人頭核對，一條都唔可以少 → ③先至
   「剷走舊嘢＋落 logMigrated 旗標」（同一個 update，一齊成功或一齊失敗）。
   任何一步失敗：舊嘢一定唔剷，成個 app 維持舊行為，下次開機自動再試。
   意外行兩次都唔怕：每條嘅雲端 key 由「時間+id」算出嚟，重寫只係蓋返
   同一個位，唔會變兩條。 */
async function migrateAiLog(rawLog){
  const r = LogCloud.ref();
  if(!r || !dbRef) return false;
  /* Firebase 有時會將 array 交返嚟做 object（中間有窿嗰陣），兩種都要食得落 */
  const arr = Array.isArray(rawLog) ? rawLog.slice() : Object.values(rawLog || {});
  const list = arr.filter(function(x){ return x && x.id && x.at; });
  try{
    await LogCloud.putMany(list);
    /* 核對：新屋嗰邊逐條 key 點齊人，先准剷舊屋 */
    const need = list.map(function(x){ return LogCloud.key(x); });
    let have = null;
    if((await LogCloud.fetchCount()) != null){
      have = {};
      LogCloud._keys.forEach(function(k){ have[k] = 1; });
    }else{
      const snap = await r.once('value');   /* 點人頭打唔通就焗住成份讀返嚟核對（一次過，唔係日常成本） */
      have = snap.val() || {};
    }
    const missing = need.filter(function(k){ return !have[k]; });
    if(missing.length) throw new Error('點人頭少咗 ' + missing.length + ' 條');
    /* 過晒關：一個 update 同時「剷走舊 log＋落旗標」，兩件事一齊成功或一齊失敗 */
    await dbRef.child('ai').update({ log:null, logMigrated:new Date().toISOString() });
    if(state && state.ai && !state.ai.logMigrated) state.ai.logMigrated = new Date().toISOString();
    aiLogLegacy = false;
    await LogCloud.start({fromMemory:true});
    if(typeof window.__aiLogNotify === 'function') window.__aiLogNotify('✅ Data Log 已經搬咗去獨立儲存（' + list.length + ' 條）。以後儲嘢會輕好多。');
    if(arr.length !== list.length) console.warn('有 ' + (arr.length - list.length) + ' 條舊 log 冇 id／at，搬唔到（你張 BEFORE 備份檔有底）');
    return true;
  }catch(err){
    console.warn('Data Log 遷移未完成，維持舊模式，下次開機再試', err);
    if(typeof window.__aiLogNotify === 'function') window.__aiLogNotify('⚠ Data Log 搬遷未完成，一切照舊運作，下次開機會自動再試。');
    return false;
  }
}

/* 開機（登入後）Data Log 點樣起步：睇下使唔使搬屋，唔使就直接開監聽 */
async function aiLogBoot(cloudData){
  try{
    if(!currentUser) return;
    const legacy = cloudData && cloudData.ai && cloudData.ai.log &&
      (Array.isArray(cloudData.ai.log) ? cloudData.ai.log.length : Object.keys(cloudData.ai.log).length);
    if(legacy){
      aiLogLegacy = true;                 /* 未搬完之前，save() 照舊連 log 上傳 */
      await migrateAiLog(cloudData.ai.log);
    }else{
      const memLog = (state && state.ai && Array.isArray(state.ai.log)) ? state.ai.log : [];
      if(memLog.length){
        /* 行到呢度＝雲端 state 冇 log 但記憶體有：多數係「上傳本地資料」
           嗰條路（一路未登入用開，啱啱先登入）。當一次細遷移咁上返雲。
           保險起見先 probe 下新屋係咪真係空，唔好冒失蓋過人哋 */
        const r = LogCloud.ref();
        const probe = r ? await r.orderByKey().limitToLast(1).once('value') : null;
        if(probe && !probe.exists()){
          await LogCloud.putMany(memLog);
          await LogCloud.start({fromMemory:true});
        }else{
          await LogCloud.start();         /* 新屋有嘢：正常開機，_ingest 會用 id 夾埋兩邊 */
        }
      }else{
        await LogCloud.start();
      }
    }
  }catch(e){
    console.warn('Data Log 啟動出錯', e);
    try{ await LogCloud.start(); }catch(e2){}
  }
  if(typeof window.__aiLogReady === 'function'){ try{ window.__aiLogReady(); }catch(e){} }
}

/* =========================================================
   CostCloud：AI 用量單據嘅獨立雲端儲存（diary_calendar_cost/<uid>）
   =========================================================
   點解要有佢：「用量同餘額」每個 AI call 記一張單（~90 byte）落
   state.ai.cost.calls，跟手即刻 save()——即係每傾一句偈都上傳成份
   state（~89KB；單據滿 COST_MAX_CALLS＝800 條嗰陣會去到 ~153KB）。
   主 state 又掛住 on('value')，每次 save 每部在線機仲要回音下載一次。
   （順帶一提：舊 costRecord 想搵 saveSoon 慳返啲，但成份檔根本冇定義過
   saveSoon 呢個 function，所以以前實際上係每個 AI call 即刻 save 一次。）
   而家：
     · 單據有自己嘅平行節點 diary_calendar_cost/<uid>，主 state 唔再包佢
     · 每張新單逐條寫（~90 byte），AI call 唔再拖住成份 state 陪跑
     · 開機唔係拉成個節點——淨係拉「計數真係要用嗰橛」：
       「7 日前」同「最近一次報數」兩者較早嗰個時間點之後嘅單。
       點解係較早者：24 小時／7 日窗口要 7 日 raw；餘額估算要
       「上次報數之後」全部單——兩樣都冚得住，先冇一條數會計錯。
       更舊嘅單留喺雲端做歷史（一年先兩三 MB，唔使剪），唔阻手。
   套路照抄 LogCloud（同一款「時間__id」key、同一款「寫唔到就算數」作風）。

   記憶體嗰邊：state.ai.cost.calls 呢個名照樣存在，內容係「已載入窗口
   ＋今個 session 新增嘅」。呢個係刻意嘅——estBalance／recalibrate／
   burnPerDay／renderCost 全部讀緊佢；保留呢個名，嗰啲計數 function
   一行都唔使改。marks（報數）、rates（標價）、factor（校正倍數）
   又細又少改，照舊住喺主 state，一隻字冇郁過。

   ⚠ 呢個 module 係頂層 code：唔准喺度叫 toast()／ensureAI()／
   ensureCost()——嗰啲住喺各自嘅 IIFE 入面，喺度叫會 ReferenceError
   （之前「報數」個 bug 就係咁嚟）。要出提示一律行 window.__aiLogNotify。 */
const CostCloud = {
  ROOT:'diary_calendar_cost',
  WINDOW_DAYS:7,      /* 開機窗口起碼 7 日：冚住「過去 24 鐘」「過去 7 日」兩個顯示窗同燒錢速度 */
  lastError:'',
  started:false,
  newestKey:null,     /* 已載入最新嗰條嘅 key：live 監聽由呢度之後開始收 */
  onChange:null,      /* 收到新單之後要做嘅嘢（下面塞咗 renderCost 嘅接線位入去） */
  _q:null,            /* live 監聽緊嗰條 query，登出要 off() 佢 */
  ref(){
    try{
      if(!currentUser || !currentUser.uid || typeof db === 'undefined') return null;
      return db.ref(this.ROOT + '/' + currentUser.uid);
    }catch(e){ return null; }
  },
  /* at 係 13 位毫秒數：orderByKey() 嘅字典序＝時間序（去到 2286 年都仲係
     13 位，唔會蝕位）。後面拖住 id：① 同一毫秒兩張單都唔會撞 key
     ② key 係由條資料自己算出嚟——同一張單寫幾多次都係蓋返同一個位，
     所以遷移／匯入意外行多次，天生都唔會變兩條 */
  key(rec){
    return String(rec.at||0) + '__' + String(rec.id||'').replace(/[.:#$\[\]\/]/g,'-');
  },
  /* 逐張寫上雲。fire-and-forget：同 LogCloud.put 一樣，雲端寫唔到（例如
     安全規則未加）都絕對唔可以影響傾偈——單據係統計，唔係正經資料 */
  put(rec){
    const r = this.ref(); if(!r || !rec || !rec.id) return;
    const self = this;
    try{
      r.child(this.key(rec)).set(rec)
        .then(function(){ self.lastError = ''; })
        .catch(function(err){ self.lastError = String((err && err.message) || err); });
    }catch(e){ this.lastError = String(e.message||e); }
  },
  /* 批量寫（遷移／匯入用）。一次 200 條起一個 update，唔好一嚿嘢掟上去阻塞部 iPad */
  async putMany(list){
    const r = this.ref(); if(!r || !list || !list.length) return;
    for(let i = 0; i < list.length; i += 200){
      const upd = {};
      list.slice(i, i+200).forEach((x)=>{ if(x && x.id) upd[this.key(x)] = x; });
      await r.update(upd);
    }
  },
  /* 唔可以叫 ensureCost()（佢喺 cost 嗰個 IIFE 入面）——結構自己補 */
  _ensure(){
    if(!state || typeof state !== 'object') return null;
    if(!state.ai || typeof state.ai !== 'object') state.ai = {};
    if(!state.ai.cost || typeof state.ai.cost !== 'object') state.ai.cost = {};
    const c = state.ai.cost;
    if(!Array.isArray(c.calls)) c.calls = [];
    return c;
  },
  /* 將一張單放入 state.ai.cost.calls（記憶體）：同一個 id 已經有就唔郁
     （多數係自己啱啱寫嗰張嘅回音），未有就按時間序插入返啱位。
     回傳 true＝真係新單（另一部機傾偈產生嘅） */
  _ingest(rec){
    if(!rec || !rec.id) return false;
    const c = this._ensure(); if(!c) return false;
    const L = c.calls;
    for(let i = 0; i < L.length; i++){
      if(L[i] && L[i].id === rec.id){ return false; }
    }
    const k = this.key(rec);
    let j = L.length;
    while(j > 0 && this.key(L[j-1]) > k) j--;
    L.splice(j, 0, rec);
    return true;
  },
  /* 開機要載到幾遠：「7 日前」同「最近一次報數」兩者較早嗰個，再讓一分鐘水位。
     marks 可能俾 Firebase 交返嚟做 object（array 有窿嗰陣），兩種都要食得落 */
  _windowStartKey(){
    let t = Date.now() - this.WINDOW_DAYS*86400000;
    try{
      const c = state && state.ai && state.ai.cost;
      let marks = (c && c.marks) || [];
      if(!Array.isArray(marks)) marks = Object.values(marks);
      let last = 0;
      for(let i = 0; i < marks.length; i++){
        if(marks[i] && Number(marks[i].at) > last) last = Number(marks[i].at);
      }
      if(last) t = Math.min(t, last - 60000);
    }catch(e){}
    return String(Math.max(0, Math.floor(t)));
  },
  /* 開機：載窗口，然後掛 live 監聽。
     opt.fromMemory＝true：記憶體嗰份已經係想要嗰份（遷移／匯入啱啱做完），唔使再落雲攞 */
  async start(opt){
    opt = opt || {};
    this.stop();
    const r = this.ref(); if(!r) return;
    this.started = true;
    try{
      if(opt.fromMemory){
        const c = this._ensure();
        const L = (c && c.calls) || [];
        this.newestKey = L.length ? this.key(L[L.length-1]) : null;
      }else{
        const snap = await r.orderByKey().startAt(this._windowStartKey()).once('value');
        const v = snap.val() || {};
        const keys = Object.keys(v).sort();
        for(const k of keys){ if(v[k]) this._ingest(v[k]); }
        if(keys.length) this.newestKey = keys[keys.length-1];
      }
      this.lastError = '';
    }catch(err){ this.lastError = String((err && err.message) || err); }
    /* live 監聽：由「已載入最新嗰條」開始向後收（startAt 係包含式，重疊嗰條
       _ingest 會用 id 擋走）。刻意唔掛喺成個節點度——RTDB 任何監聽都會將
       query 範圍內嘅資料全份同步落嚟，掛全節點就等於開機拉晒成個歷史，
       本末倒置。效果：A 機傾偈，B 機開住「用量同餘額」會見到條數即時郁 */
    try{
      const q = r.orderByKey().startAt(this.newestKey || this._windowStartKey());
      const self = this;
      q.on('child_added', function(s){
        const rec = s.val(); if(!rec) return;
        const isNew = self._ingest(rec);
        if(isNew){
          if(!self.newestKey || s.key > self.newestKey) self.newestKey = s.key;
          if(typeof self.onChange === 'function'){ try{ self.onChange(); }catch(e){} }
        }
      });
      this._q = q;
    }catch(e){}
  },
  stop(){
    try{ if(this._q) this._q.off(); }catch(e){}
    this._q = null; this.started = false; this.newestKey = null;
  }
};
/* 有新單到（多數係另一部機傾偈）就重畫「用量同餘額」。renderCost 喺 cost
   IIFE 度掛咗上 window，呢度只可以行 window 呢條橋；面板未開佢會自己彈走 */
CostCloud.onChange = function(){ try{ if(typeof window.renderCost === 'function') window.renderCost(); }catch(e){} };

/* aiCostLegacy＝true 表示雲端主 state 仲揸住舊式 ai.cost.calls（遷移未完成
   ／失敗）。呢段期間 save() 同 costRecord 都要維持 100% 舊行為——道理同
   aiLogLegacy 一模一樣：update() 係成個 ai 節點換走，未搬完就剝 calls，
   一 save 就會剷咗雲端嗰批舊單，等於未搬屋先燒屋。 */
let aiCostLegacy = false;

/* ============ 一次性遷移：舊 state.ai.cost.calls 搬去 diary_calendar_cost ============
   次序照抄 migrateAiLog，一隻字唔改：①分批寫過去新屋 → ②點人頭核對，
   一張都唔可以少 → ③先至「剷走舊 calls＋落 callsMigrated 旗標」（同一個
   update，一齊成功或一齊失敗）。任何一步失敗：舊嘢一定唔剷，成個 app
   維持舊行為，下次開機自動再試。 */
async function migrateCostCalls(rawCalls){
  const r = CostCloud.ref();
  if(!r || !dbRef) return false;
  /* Firebase 有時會將 array 交返嚟做 object（中間有窿嗰陣），兩種都要食得落 */
  const arr = Array.isArray(rawCalls) ? rawCalls.slice() : Object.values(rawCalls || {});
  /* 舊單冇 id：用「m＋位置」補返。calls 係淨係喺尾度加嘅，位置唔會郁，
     所以就算遷移行到一半斷咗、下次再嚟，同一張單都係同一個位置→同一個
     id→同一個 key，蓋返同一個窿，天生唔會變兩條 */
  const list = [];
  for(let i = 0; i < arr.length; i++){
    const x = arr[i];
    if(!x || !x.at) continue;
    list.push(x.id ? x : Object.assign({}, x, {id:'m'+i}));
  }
  try{
    await CostCloud.putMany(list);
    /* 點人頭：新屋嗰邊成份讀返嚟逐條 key 核對（幾百條先幾十 KB，
       一次性成本），一張都唔可以少，先准剷舊屋 */
    const snap = await r.once('value');
    const have = snap.val() || {};
    const missing = list.filter(function(x){ return !have[CostCloud.key(x)]; });
    if(missing.length) throw new Error('點人頭少咗 ' + missing.length + ' 條');
    /* 過晒關：一個 update 同時「剷走舊 calls＋落旗標」，兩件事一齊成功或
       一齊失敗。用 child('ai/cost') 淨係郁呢兩個 key——marks／rates／factor
       原封不動 */
    await dbRef.child('ai/cost').update({ calls:null, callsMigrated:new Date().toISOString() });
    /* 記憶體嗰邊：將頭嗰批（本來冇 id 嘅）換做有 id 嘅版本，key 先計得啱；
       遷移期間今個 session 新記嘅單（本身有 id）一張都唔郁 */
    if(state && state.ai && state.ai.cost){
      const cur = Array.isArray(state.ai.cost.calls) ? state.ai.cost.calls : [];
      for(let i = 0; i < list.length && i < cur.length; i++){
        if(cur[i] && !cur[i].id && Number(cur[i].at) === Number(list[i].at)) cur[i] = list[i];
      }
      /* 保險掃尾：遷移嗰幾秒入面如果有新單行咗舊路（跟 state 上咗雲），
         佢哋唔喺 list 入面，頭先個 update 會將佢哋連舊 calls 一齊剷走——
         見到記憶體有 id 而新屋未有嘅，逐張補寫返落新屋 */
      for(let i = 0; i < cur.length; i++){
        const x = cur[i];
        if(x && x.id && !have[CostCloud.key(x)]) CostCloud.put(x);
      }
      state.ai.cost.callsMigrated = new Date().toISOString();
    }
    aiCostLegacy = false;
    await CostCloud.start({fromMemory:true});
    if(typeof window.__aiLogNotify === 'function') window.__aiLogNotify('✅ 用量單據已經搬咗去獨立儲存（' + list.length + ' 條）。以後傾偈儲嘢會輕好多。');
    return true;
  }catch(err){
    console.warn('用量單據遷移未完成，維持舊模式，下次開機再試', err);
    if(typeof window.__aiLogNotify === 'function') window.__aiLogNotify('⚠ 用量單據搬遷未完成，一切照舊運作，下次開機會自動再試。');
    return false;
  }
}

/* 開機（登入後）用量單據點樣起步：睇下使唔使搬屋，唔使就直接開監聽。
   同 aiLogBoot 一齊喺 firstLoad 嗰度入閘，行事曆畫完先做，唔阻開機 */
async function costBoot(cloudData){
  try{
    if(!currentUser) return;
    const cc = cloudData && cloudData.ai && cloudData.ai.cost && cloudData.ai.cost.calls;
    const legacy = cc && (Array.isArray(cc) ? cc.length : Object.keys(cc).length);
    if(legacy){
      aiCostLegacy = true;                /* 未搬完之前，save()／costRecord 照舊行為 */
      await migrateCostCalls(cc);
    }else{
      const c = state && state.ai && state.ai.cost;
      const mem = (c && Array.isArray(c.calls)) ? c.calls : [];
      if(mem.length){
        /* 行到呢度＝雲端 state 冇 calls 但記憶體有：多數係「上傳本地資料」
           嗰條路（一路未登入用開，啱啱先登入）。當一次細遷移咁上返雲。
           保險起見先 probe 下新屋係咪真係空，唔好冒失蓋過人哋 */
        const r = CostCloud.ref();
        const probe = r ? await r.orderByKey().limitToLast(1).once('value') : null;
        if(probe && !probe.exists()){
          for(let i = 0; i < mem.length; i++){
            if(mem[i] && !mem[i].id) mem[i] = Object.assign({}, mem[i], {id:'m'+i});
          }
          await CostCloud.putMany(mem);
          await CostCloud.start({fromMemory:true});
        }else{
          await CostCloud.start();        /* 新屋有嘢：正常開機，_ingest 會用 id 夾埋兩邊 */
        }
      }else{
        await CostCloud.start();
      }
    }
  }catch(e){
    console.warn('用量單據啟動出錯', e);
    try{ await CostCloud.start(); }catch(e2){}
  }
}

let loading = false;
let fbListener = null;

function save(){
  if(loading) return;
  if(!window.APP._aiSaveWrapped && typeof window.APP.guestBlockSave === 'function' && window.APP.guestBlockSave()) return;
  if (currentUser && dbRef) {
    /* 用 update 唔用 set：set 會將成個 node 換晒，連隔籬嘅 guestUnlockHash 都會消失，
       令訪客模式永遠解鎖唔到。update 只會逐個 top-level key 換，唔關事嘅 key 保持原狀。 */
    const payload = Object.assign({}, state);
    delete payload.guestUnlockHash;
    /* Data Log 搬咗去獨立節點（LogCloud／diary_calendar_log）：淺複製 ai
       再剝走 log 先上傳——正本 state.ai.log 一定唔可以掂，佢仲要留喺
       記憶體俾版面同 AI 讀。就係呢一下，令每次 save 由 ~469KB 跌到 ~88KB。
       aiLogLegacy＝true 即係遷移仲未完成：嗰陣要維持 100% 舊行為連 log
       上傳，因為 update() 係成個 ai 節點換走，未搬完就剝 log 等於一 save
       就剷咗雲端嗰份舊 log。 */
    if(!aiLogLegacy && payload.ai && typeof payload.ai === 'object'){
      const aiLite = Object.assign({}, payload.ai);
      delete aiLite.log;
      payload.ai = aiLite;
    }
    /* 用量單據（ai.cost.calls）都搬咗去獨立節點（CostCloud／diary_calendar_cost）：
       同一道理，上傳前剝走佢。特登另起一段、另用一支旗（aiCostLegacy），
       唔同上面 log 嗰段撈埋——邊個遷移出事都唔會拖冧另一個。淺複製 ai 同
       cost，正本一定唔可以掂：記憶體嗰份 calls 仲要留返俾「用量同餘額」
       面板計 24 小時／7 日／餘額估算。marks／rates／factor 就照舊跟 state 上傳 */
    if(!aiCostLegacy && payload.ai && payload.ai.cost && typeof payload.ai.cost === 'object'){
      const aiLite2 = Object.assign({}, payload.ai);
      aiLite2.cost = Object.assign({}, payload.ai.cost);
      delete aiLite2.cost.calls;
      payload.ai = aiLite2;
    }
    dbRef.update(payload).catch(err => console.error("Firebase 儲存失敗", err));
  } else {
    LocalStore.save(state);   /* 未登入照舊：連 log 全份落 localStorage（本機模式冇雲端幫手） */
  }
}

/* 防禦性檢查：確保由 Firebase／LocalStorage 讀返嚟嘅 state 結構完整，
   避免 state.events 或 state.tree 係 undefined 導致後續 .filter()／.forEach() 直接 crash。
   任何缺失嘅欄位都會用 blankState() 補返。 */
function normalizeTree(n){
  if(!n || typeof n!=='object') return;
  if(n.type==='folder' && !Array.isArray(n.children)) n.children = [];
  if(Array.isArray(n.children)) n.children.forEach(normalizeTree);
}
function sanitizeState(s){
  if(!s || typeof s!=='object') return blankState();
  const b = blankState();
  if(!s.tree || typeof s.tree!=='object') s.tree = b.tree;
  if(!s.archive || typeof s.archive!=='object') s.archive = b.archive;
  /* Firebase 唔會儲空 array／空 object：一個冇仔嘅資料夾存上雲，讀返嚟 children 就會係 undefined，
     跟住撳「＋新增子分類」就會 n.children.push is not a function。所以要逐層補返。 */
  normalizeTree(s.tree); normalizeTree(s.archive);
  if(!Array.isArray(s.events)) s.events = [];
  /* event 冇 start／唔係 object，會令 eventsOn()、renderYear() 直接 throw，成個行事曆白畫面 */
  s.events = s.events.filter(e=>e && typeof e==='object').map(e=>{
    if(typeof e.start!=='string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(e.start)) e.start = fmtDate(new Date())+'T00:00';
    if(typeof e.title!=='string') e.title = String(e.title==null ? '（未命名）' : e.title);
    if(!e.id) e.id = uid();
    return e;
  });
  /* guestUnlockHash 存喺同一個 Firebase node 入面，但佢唔屬於 state：
     一旦跟住 state 走，undo／匯入就會將舊 hash 寫返上去（甚至清空），令人永遠解鎖唔到。 */
  if('guestUnlockHash' in s) delete s.guestUnlockHash;
  if(!Array.isArray(s.eventsArchive)) s.eventsArchive = [];
  if(typeof s.leftW !== 'number') s.leftW = 300;
  if(!s.ai || typeof s.ai !== 'object') s.ai = {};
  return s;
}

function loadFromFirebase() {
  if(fbListener && dbRef){ try{ dbRef.off('value', fbListener); }catch(e){} fbListener=null; }
  let firstLoad = true;
  fbListener = function(snap){
    const data = snap.val();
    if(firstLoad){
      firstLoad = false;
      if (data) {
        loading = true;
        state = sanitizeState(data);
        loading = false;
      } else {
        const localData = LocalStore.load();
        if (localData && Array.isArray(localData.events) && localData.tree && Array.isArray(localData.tree.children) && (localData.events.length > 0 || localData.tree.children.length > 0)) {
          if (confirm("偵測到你瀏覽器有未同步嘅本地資料。\n要唔要將呢啲資料上傳去你嘅 Google 帳號？")) {
            state = sanitizeState(localData);
            save();
          } else {
            state = blankState();
          }
        } else {
          state = blankState();
        }
      }
      renderTree();
      renderCal();
      if(typeof window.__onStateLoaded==='function') window.__onStateLoaded();
      /* Data Log 起步（詳見 LogCloud 註解）：擺喺行事曆畫完之後先做——
         log 遲少少到都唔會影響開機速度；有需要搬屋（遷移）都係喺呢度入閘 */
      aiLogBoot(data);
      costBoot(data);   /* 用量單據起步（詳見 CostCloud 註解）：同一個入閘位、同一個時機，遷移都係喺度入閘 */
    } else {
      if(!data) return;
      loading = true;
      let same = false;
      try {
        const next = sanitizeState(data);
        /* 遷移之後，雲端份 state 係冇 ai.log 嘅（搬咗去 LogCloud）。
           要將記憶體嗰份 log 接枝返落 next 度先好比較／換入去，唔係：
           ① 呢一下就會將成份 Data Log 由記憶體抹走
           ② 下面個「一樣就唔重畫」比較會永遠判「唔一樣」，逢 save 必重畫，
              殺死你雙擊改緊嘅嘢——正正係佢本來要守護嘅嘢 */
        if(next.ai && state && state.ai && Array.isArray(state.ai.log) && !Array.isArray(next.ai.log)){
          next.ai.log = state.ai.log;
        }
        /* 同一道理（cost.calls 搬咗去 CostCloud）：遷移後雲端份 state 係冇
           calls 嘅，要將記憶體嗰份接返落 next 度先好比較／換入去，唔係：
           ① save 個回音一到，成份用量單據就會由記憶體抹走
           ② 下面個「一樣就唔重畫」比較會永遠判「唔一樣」，逢 save 必重畫，
              一樣會殺死你雙擊改緊嘅嘢 */
        if(next.ai && next.ai.cost && typeof next.ai.cost === 'object' &&
           state && state.ai && state.ai.cost && Array.isArray(state.ai.cost.calls) &&
           !Array.isArray(next.ai.cost.calls)){
          next.ai.cost.calls = state.ai.cost.calls;
        }
        /* 自己啱啱 save 上去嘅資料會即刻回音返嚟。如果內容一模一樣就唔好重畫，
           唔係每次 save 都會殺死用戶做緊嘅 inline 編輯（雙擊改時間／改名）。 */
        same = JSON.stringify(next) === JSON.stringify(state);
        /* 2026-12-16e：內容一模一樣就唔換 state，避免自己 save() 嘅回音把所有開緊嘅編輯格變成孤兒物件。 */
        if(!same) state = next;
      } catch(e) { console.error('同步失敗', e); }
      finally { loading = false; }
      if(same) return;
      renderTree();
      renderCal();
      /* 重要：state 俾雲端換咗，undo 嘅基準一定要跟住更新，
         否則按 Ctrl+Z 會用「載入之前」嗰份舊 state 覆蓋返上雲端。 */
      if(typeof window.__onStateLoaded==='function') window.__onStateLoaded();
    }
  };
  dbRef.on('value', fbListener);
}

function blankState(){
  return {
    version: 1,
    tree:    { id:'root', type:'folder', name:'全部分類', collapsed:false, children:[] },
    archive: { id:'archive', type:'folder', name:'封存區（隱藏區）', collapsed:true, children:[] },
    events:  [],
    eventsArchive: [],
    leftW: 300
  };
}

/* ============ 自動歸檔（避免 events 越積越多影響效能）============
   將超過 ARCHIVE_DAYS 日嘅事件，由 state.events 移去 state.eventsArchive。
   - 採用保守嘅 365 日，對絕大多數用戶日常瀏覽冇影響
   - 歸檔唔等於刪除：eventsArchive 會喺匯出 JSON 時一齊儲存
   - 為咗避免重複歸檔，會跳過已經喺 eventsArchive 入面嘅 id */
const ARCHIVE_DAYS = 365;
function archiveOldEvents(){
  if(!Array.isArray(state.events) || !Array.isArray(state.eventsArchive)) return 0;
  /* ARCHIVE_MAX／warnCap 住喺 AI IIFE 入面，呢度直接寫個名會掟 ReferenceError，
     而且係喺搬完 events 之後先掟 —— 即係搬咗但唔會 save，警告亦永遠唔出。
     改用 window 版本 + fallback，就算 export 冇行到都唔會炸。 */
  const ARCHIVE_MAX = (typeof window.ARCHIVE_MAX==='number') ? window.ARCHIVE_MAX : 6000;
  const warnCap = (typeof window.warnCap==='function') ? window.warnCap : function(){};
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - ARCHIVE_DAYS);
  const cutoffStr = fmtDate(cutoff);
  const existingIds = new Set(state.eventsArchive.map(e=>e.id));
  let moved = 0;
  state.events = state.events.filter(e=>{
    /* 淨係歸檔有有效 start 嘅事件，同埋日期早過 cutoff 嘅 */
    if(!e || !e.start || e.start.slice(0,10) >= cutoffStr) return true;
    if(existingIds.has(e.id)) return false; /* 已經歸檔過就唔重複加 */
    state.eventsArchive.push(e);
    moved++;
    return false;
  });
  /* eventsArchive 都設上限，避免無限增長。
     由 2000 拉高到 ARCHIVE_MAX，同埋夠九成滿就出聲，唔好靜靜雞剷走人哋幾年前嘅記錄。 */
  if(state.eventsArchive.length > ARCHIVE_MAX * 0.9) warnCap('archive',
    '⚠ 歸檔已經去到 ' + state.eventsArchive.length + '／' + ARCHIVE_MAX + ' 條。爆咗之後最舊嗰啲會被移走，建議撳「⬇ 匯出 JSON」備份一次。');
  if(state.eventsArchive.length > ARCHIVE_MAX){
    state.eventsArchive = state.eventsArchive.slice(-ARCHIVE_MAX);
  }
  if(moved > 0) save();
  return moved;
}
/* ============ 🧹 清走功課記錄嘅「孤兒」============
   個 app 記「呢份功課做咗未」，用嘅標籤係「<嗰堂嘅編號>::<功課名>」。
   一旦嗰堂喺行事曆度俾人刪咗，張記錄就冇嘢對得返，會永遠留喺資料入面。
   同樣道理：一格「做功課：X」嘅 hwFor 指住一件已經冇咗嘅練習，都係孤兒。

   安全措施（好緊要，唔好刪走呢幾行）：
   ① state.events 空嘅時候一律唔做 —— 開機頭嗰一兩秒 Firebase 未載完，
      嗰陣做等於將全部記錄當成孤兒剷晒。
   ② 一堂就算已經歸檔（搬咗去 eventsArchive）都仍然算「存在」。
   ③ 只清 state.ai.hwDone／hwSkip 同 event.hwFor 呢三樣，唔會刪任何一格行事曆。 */
function hwGcOrphans(){
  if(!state || !state.ai) return 0;
  const evs = Array.isArray(state.events) ? state.events : [];
  if(!evs.length) return 0;                       /* ① 未載完就唔好郁 */
  const alive = new Set();
  evs.forEach(function(e){ if(e && e.id) alive.add(e.id); });
  (state.eventsArchive||[]).forEach(function(e){ if(e && e.id) alive.add(e.id); }); /* ② */
  const taskIds = new Set((state.ai.hwTasks||[]).map(function(t){ return t && t.id; }));
  let n = 0;
  const sweep = function(bag){
    if(!bag || typeof bag !== 'object') return;
    Object.keys(bag).forEach(function(k){
      const i = k.indexOf('::');
      if(i < 0){ delete bag[k]; n++; return; }    /* 格式都唔啱，實係垃圾 */
      const head = k.slice(0, i);
      const ok = (head === 'task') ? taskIds.has(k.slice(i+2)) : alive.has(head);
      if(!ok){ delete bag[k]; n++; }
    });
  };
  sweep(state.ai.hwDone);
  sweep(state.ai.hwSkip);
  /* 行事曆嗰格唔刪，淨係抹走條斷咗嘅 hwFor，等佢跌返落「靠個名夾」嗰條路 */
  evs.forEach(function(e){
    if(!e || !e.hwFor) return;
    const i = String(e.hwFor).indexOf('::');
    if(i < 0){ delete e.hwFor; n++; return; }
    const head = String(e.hwFor).slice(0, i);
    const ok = (head === 'task') ? taskIds.has(String(e.hwFor).slice(i+2)) : alive.has(head);
    if(!ok){ delete e.hwFor; n++; }
  });
  if(n > 0){ console.info('🧹 清走咗 ' + n + ' 條冇嘢對得返嘅功課記錄'); save(); }
  return n;
}

/* ============ 🩺 執返「完結早過開始」嘅時段 ============
   上面 hwSchedule 嗰個 bug 喺修好之前已經寫咗落資料，所以要幫手執返。
   安全措施：① state.events 空（Firebase 未載完）就一定唔郁；
             ② 只碰明顯壞咗嗰啲（完結 <= 開始）；③ 做功課格補 30 分鐘，
                其他項目補 60 分鐘（同行事曆本身估時長嘅預設一致）。 */
function fixBadEndTimes(){
  const evs = Array.isArray(state.events) ? state.events : [];
  if(!evs.length) return 0;
  let n = 0;
  evs.forEach(function(e){
    if(!e || !e.endOverride || !e.start || e.start.length < 16) return;
    const s0 = minutes(e.start.slice(11)), t0 = minutes(e.endOverride);
    if(!isFinite(s0) || !isFinite(t0) || t0 > s0) return;
    /* ⚠️ endHHMM()／isHwSlot() 住喺 AI 個 IIFE 入面，呢度係頂層 code，
       直接寫個名會掟 ReferenceError；而 call site 包住 try/catch，於是靜靜雞
       乜都冇做過——即係呢個修復功能一撞到真係要修嘅嘢就死，冇嘢要修嗰陣反而行到。
       行返 window（兩個已經加咗落 IIFE 尾嗰個 export block）。 */
    const _isHw = (typeof window.isHwSlot === 'function') ? window.isHwSlot(e) : false;
    const _endM = s0 + (_isHw ? 30 : 60);
    e.endOverride = (typeof window.endHHMM === 'function')
      ? window.endHHMM(_endM)
      : (_endM >= 1439 ? '23:59' : pad(Math.floor(_endM/60)) + ':' + pad(_endM%60));
    n++;
  });
  if(n > 0){ console.info('🩺 執返 ' + n + ' 格「完結早過開始」嘅時段'); save(); }
  return n;
}

let state = sanitizeState(LocalStore.load());
if(!state.archive) state.archive = blankState().archive;
if(!Array.isArray(state.eventsArchive)) state.eventsArchive = [];
window.addEventListener('beforeunload', () => { if(!currentUser) save(); }); // 離線時確保離開前 save

function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,7); }
function pad(n){ return String(n).padStart(2,'0'); }
function fmtDate(d){ return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); }
function fmtTime(d){ return pad(d.getHours())+':'+pad(d.getMinutes()); }
function nowStr(){ const d=new Date(); return fmtDate(d)+'T'+fmtTime(d); }
/* ============ 關鍵字顏色 ============
   時間表標題入面撞到嘅字，用指定顏色顯示。純粹係顯示層，唔會改到 ev.title。 */
const KW_PALETTE = ['#d92d20','#e8590c','#f59f00','#2f9e44','#0ca678','#1971c2',
                    '#3b5bdb','#7048e8','#ae3ec9','#c2255c','#495057','#868e96'];
const KW_DEFAULT = [
  {kw:'Charlotte', color:'#d92d20'},
  {kw:'Jasmine',   color:'#2f9e44'},
  {kw:'婆婆',      color:'#7048e8'},
  {kw:'嫲嫲',      color:'#ae3ec9'},
  {kw:'爸爸',      color:'#e8590c'},
  {kw:'爹哋',      color:'#e8590c'},
  {kw:'媽媽',      color:'#1971c2'},
  {kw:'媽咪',      color:'#1971c2'}
];
function kwList(){
  if(!Array.isArray(state.kwColors)) state.kwColors = KW_DEFAULT.map(function(x){ return {kw:x.kw, color:x.color}; });
  return state.kwColors;
}
/* 由長到短貪心配對：唔咁樣嘅話「媽媽」會俾「媽」食咗一半。全程 esc，唔會俾標題注入 HTML。 */
function kwHtml(txt){
  const str = String(txt==null?'':txt);
  const list = kwList().filter(function(x){ return x && String(x.kw||'').trim(); });
  if(!list.length) return esc(str);
  const sorted = list.slice().sort(function(a,b){ return String(b.kw).length - String(a.kw).length; });
  let out = '', i = 0;
  while(i < str.length){
    let hit = null;
    for(let k=0; k<sorted.length; k++){
      const w = String(sorted[k].kw);
      if(str.substr(i, w.length).toLowerCase() === w.toLowerCase()){ hit = {w:w, c:sorted[k].color}; break; }
    }
    if(hit){
      out += '<span style="color:' + esc(hit.c||'') + ';font-weight:700">' + esc(str.substr(i, hit.w.length)) + '</span>';
      i += hit.w.length;
    }else{ out += esc(str.charAt(i)); i++; }
  }
  return out;
}
function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function minutes(hhmm){ const [h,m]=hhmm.split(':').map(Number); return h*60+m; }
function durText(mins){
  if(mins<=0) return '';
  const h=Math.floor(mins/60), m=mins%60;
  return (h? h+' 小時 ':'') + (m? m+' 分鐘':'') || '';
}

/* ============ Markdown：純文字儲存 + 顯示排版 ============ */
function mdToHtml(md){
  if(!md) return '<span style="color:var(--muted)">（無內文）</span>';
  const lines = md.split('\n');
  let html='', i=0, listType=null;
  const closeList=()=>{ if(listType){ html+='</'+listType+'>'; listType=null; } };
  const inline = s => esc(s)
    .replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g,'$1<em>$2</em>')
    .replace(/`([^`]+)`/g,'<code>$1</code>');
  while(i<lines.length){
    const ln = lines[i];
    if(/^\s*\|.*\|\s*$/.test(ln) && i+1<lines.length && /^\s*\|[\s\-:|]+\|\s*$/.test(lines[i+1])){
      closeList();
      const rows=[]; let j=i;
      while(j<lines.length && /^\s*\|.*\|\s*$/.test(lines[j])){ rows.push(lines[j]); j++; }
      const parseRow = r => r.trim().replace(/^\||\|$/g,'').split('|').map(c=>inline(c.trim()));
      html+='<table><tr>'+parseRow(rows[0]).map(c=>'<th>'+c+'</th>').join('')+'</tr>';
      for(let k=2;k<rows.length;k++){
        html+='<tr>'+parseRow(rows[k]).map(c=>'<td>'+c+'</td>').join('')+'</tr>';
      }
      html+='</table>'; i=j; continue;
    }
    let m;
    if((m=ln.match(/^(#{1,6})\s+(.*)$/))){
      closeList();
      const lv=Math.min(m[1].length,4);
      html+='<h'+lv+'>'+inline(m[2])+'</h'+lv+'>';
    } else if((m=ln.match(/^\s*[-*]\s+(.*)$/))){
      if(listType!=='ul'){ closeList(); html+='<ul>'; listType='ul'; }
      html+='<li>'+inline(m[1])+'</li>';
    } else if((m=ln.match(/^\s*\d+[.)]\s+(.*)$/))){
      if(listType!=='ol'){ closeList(); html+='<ol>'; listType='ol'; }
      html+='<li>'+inline(m[1])+'</li>';
    } else if(ln.trim()===''){
      closeList();
    } else {
      closeList();
      html+='<p>'+inline(ln)+'</p>';
    }
    i++;
  }
  closeList();
  return html;
}

function htmlToMd(html){
  const doc = new DOMParser().parseFromString(html,'text/html');
  doc.querySelectorAll('img,svg,style,script,object,embed,video,audio,canvas,picture,iframe,link,meta').forEach(n=>n.remove());
  doc.querySelectorAll('*').forEach(n=>{ if(n.tagName.includes(':')) n.remove(); });
  function kids(node){ return [...node.childNodes].map(conv).join(''); }
  function conv(node){
    if(node.nodeType===3) return node.nodeValue.replace(/[\u00a0\s]+/g,' ');
    if(node.nodeType!==1) return '';
    const t=node.tagName.toLowerCase();
    const inner=()=>kids(node);
    switch(t){
      case 'br': return '\n';
      case 'p': case 'div': case 'section': case 'article': return '\n'+inner()+'\n';
      case 'strong': case 'b': { const s=inner().trim(); return s? '**'+s+'** ' : ''; }
      case 'em': case 'i': { const s=inner().trim(); return s? '*'+s+'* ' : ''; }
      case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6':
        return '\n'+'#'.repeat(+t[1])+' '+inner().trim()+'\n';
      case 'ul':
        return '\n'+[...node.children].filter(c=>c.tagName==='LI')
          .map(li=>'- '+kids(li).trim()).join('\n')+'\n';
      case 'ol':
        return '\n'+[...node.children].filter(c=>c.tagName==='LI')
          .map((li,ix)=>(ix+1)+'. '+kids(li).trim()).join('\n')+'\n';
      case 'table': {
        const trs=[...node.querySelectorAll('tr')];
        if(!trs.length) return '';
        const rows=trs.map(tr=>[...tr.children].map(td=>kids(td).trim().replace(/\n+/g,' ').replace(/\|/g,'／')));
        const w=Math.max(...rows.map(r=>r.length));
        rows.forEach(r=>{ while(r.length<w) r.push(''); });
        let md='\n|'+rows[0].join('|')+'|\n|'+Array(w).fill('---').join('|')+'|\n';
        for(let k=1;k<rows.length;k++) md+='|'+rows[k].join('|')+'|\n';
        return md;
      }
      case 'a': return inner();
      default: return inner();
    }
  }
  return conv(doc.body)
    .split('\n').map(s=>s.replace(/\s+$/,''))
    .join('\n').replace(/\n{3,}/g,'\n\n').trim();
}

document.addEventListener('paste', e=>{
  const ta = e.target;
  if(!(ta instanceof HTMLTextAreaElement) || !ta.classList.contains('sop')) return;
  const html = e.clipboardData && e.clipboardData.getData('text/html');
  if(!html) return;
  e.preventDefault();
  const md = htmlToMd(html);
  const s=ta.selectionStart, epos=ta.selectionEnd;
  ta.value = ta.value.slice(0,s) + md + ta.value.slice(epos);
  ta.selectionStart = ta.selectionEnd = s + md.length;
});

/* ============ 樹操作 ============ */
function roots(){ return [state.tree, state.archive]; }
function findNode(id, node, parent){
  for(const r of (node? [node] : roots())){
    if(r.id===id) return {node:r, parent:parent||null};
    if(r.children){
      for(const c of r.children){
        const hit = findNode(id, c, r);
        if(hit) return hit;
      }
    }
  }
  return null;
}
function isDescendant(maybeChildId, ancestorNode){
  if(!ancestorNode.children) return false;
  for(const c of ancestorNode.children){
    if(c.id===maybeChildId || isDescendant(maybeChildId,c)) return true;
  }
  return false;
}
function nodePath(id){
  const path=[];
  function walk(node, trail){
    if(node.id===id){ path.push(...trail); return true; }
    if(node.children) for(const c of node.children){
      if(walk(c, trail.concat(node.name))) return true;
    }
    return false;
  }
  for(const r of roots()) if(walk(r, [])) break;
  return path.join(' › ') || '（頂層）';
}
function allTasks(node, out, trail){
  out = out||[]; trail = trail||[];
  const list = node? [node] : roots();
  for(const r of list){
    if(r.type==='task') out.push({node:r, path:trail.join(' › ')});
    if(r.children) for(const c of r.children) allTasks(c, out, trail.concat(r.name));
  }
  return out;
}

/* ============ 樹 render ============ */
const treeWrap = document.getElementById('treeWrap');
let highlightId = null;

function renderTree(){
  treeWrap.innerHTML='';
  const inner=document.createElement('div');
  inner.className='treeInner';
  if(!state.tree.children.length && !state.archive.children.length){
    const h=document.createElement('div');
    h.className='hint';
    h.textContent='仲未有模板。撳上面「＋分類」開你嘅第一個分類，再喺入面「＋任務」。';
    inner.appendChild(h);
  }
  state.tree.children.forEach(c=>inner.appendChild(renderNode(c)));
  const ah=document.createElement('div'); ah.className='archiveHead';
  inner.appendChild(ah);
  ah.appendChild(renderNode(state.archive, true));
  treeWrap.appendChild(inner);
  if(highlightId){
    const el = inner.querySelector('[data-id="'+highlightId+'"]');
    if(el){ el.classList.add('highlight'); el.scrollIntoView({block:'center'}); }
    setTimeout(()=>{ highlightId=null; const e2=inner.querySelector('.highlight'); if(e2) e2.classList.remove('highlight'); }, 2500);
  }
}

function renderNode(n, isArchiveRoot){
  const box=document.createElement('div');
  const row=document.createElement('div');
  row.className='trow '+n.type;
  row.dataset.id=n.id;
  row.draggable = !isArchiveRoot;

  if(n.type==='folder'){
    const caret=document.createElement('span');
    caret.className='caret';
    caret.textContent = n.collapsed? '▸' : '▾';
    caret.onclick=e=>{ e.stopPropagation(); n.collapsed=!n.collapsed; save(); renderTree(); };
    row.appendChild(caret);
    const ic=document.createElement('span'); ic.className='icon';
    ic.textContent = isArchiveRoot? '🗄' : '📁';
    row.appendChild(ic);
  } else {
    const sp=document.createElement('span'); sp.className='caret'; sp.textContent='·';
    row.appendChild(sp);
    const dot=document.createElement('span'); dot.className='dot';
    dot.style.background = colorVar(n.color) || 'var(--line)';
    row.appendChild(dot);
  }

  const nm=document.createElement('span');
  nm.className='nm'; nm.textContent=n.name;
  row.appendChild(nm);

  if(n.type==='folder'){
    nm.ondblclick=e=>{ e.stopPropagation(); inlineRename(nm,n); };
  } else {
    nm.title='雙擊 → 即刻記錄到而家';
    row.ondblclick=e=>{ e.stopPropagation(); logNow(n); };
  }

  const ops=document.createElement('span'); ops.className='ops';
  if(n.type==='folder'){
    if(!isArchiveRoot) addOp(ops,'✎','改名',()=>inlineRename(nm,n));
    addOp(ops,'＋📁','新增子分類',()=>{ n.children.push({id:uid(),type:'folder',name:'新分類',collapsed:false,children:[]}); n.collapsed=false; save(); renderTree(); });
    addOp(ops,'＋✓','新增任務',()=>{ const t={id:uid(),type:'task',name:'新任務',sop:'',color:''}; n.children.push(t); n.collapsed=false; save(); renderTree(); openTpl(t); });
    if(!isArchiveRoot){
      addOp(ops,'🗄','移去封存區',()=>moveToArchive(n));
      addOp(ops,'🗑','刪除',()=>deleteNode(n));
    }
  } else {
    addOp(ops,'▶','記錄到而家',()=>logNow(n));
    addOp(ops,'✎','編輯模板',()=>openTpl(n));
    addOp(ops,'🗄','移去封存區',()=>moveToArchive(n));
    addOp(ops,'🗑','刪除',()=>deleteNode(n));
  }
  row.appendChild(ops);
  box.appendChild(row);

  if(n.type==='folder' && !n.collapsed && n.children){
    const kids=document.createElement('div'); kids.className='kids';
    n.children.forEach(c=>kids.appendChild(renderNode(c)));
    box.appendChild(kids);
  }

  if(!isArchiveRoot){
    row.addEventListener('dragstart', e=>{
      e.stopPropagation();
      e.dataTransfer.setData('text/tree-node', n.id);
      e.dataTransfer.effectAllowed='move';
    });
  }
  row.addEventListener('dragover', e=>{
    if(![...e.dataTransfer.types].includes('text/tree-node')) return;
    e.preventDefault(); e.stopPropagation();
    row.classList.remove('dragover-top','dragover-bot','dragover-in');
    const rect=row.getBoundingClientRect();
    const y=(e.clientY-rect.top)/rect.height;
    if(n.type==='folder' && y>0.3 && y<0.7) row.classList.add('dragover-in');
    else if(y<=0.5) row.classList.add('dragover-top');
    else row.classList.add('dragover-bot');
  });
  row.addEventListener('dragleave', ()=>row.classList.remove('dragover-top','dragover-bot','dragover-in'));
  row.addEventListener('drop', e=>{
    e.preventDefault(); e.stopPropagation();
    let mode = row.classList.contains('dragover-in')? 'in' : row.classList.contains('dragover-top')? 'top':'bot';
    if(n.id==='archive' || n.id==='root') mode='in';
    row.classList.remove('dragover-top','dragover-bot','dragover-in');
    const dragId = e.dataTransfer.getData('text/tree-node');
    if(!dragId || dragId===n.id) return;
    const src = findNode(dragId);
    if(!src) return;
    if(src.node.type==='folder' && (n.id===src.node.id || isDescendant(n.id, src.node))) return; 
    const sp = src.parent;
    sp.children.splice(sp.children.indexOf(src.node),1);
    if(mode==='in' && n.type==='folder'){
      n.children.push(src.node); n.collapsed=false;
    } else {
      const tgt = findNode(n.id);
      const arr = tgt.parent? tgt.parent.children : state.tree.children;
      let idx = arr.indexOf(n);
      if(mode==='bot') idx++;
      arr.splice(idx,0,src.node);
    }
    save(); renderTree();
  });
  return box;
}
function addOp(ops,label,title,fn){
  const b=document.createElement('button');
  b.textContent=label; b.title=title;
  b.onclick=e=>{ e.stopPropagation(); fn(); };
  ops.appendChild(b);
}
function inlineRename(nmEl,n){
  const inp=document.createElement('input');
  inp.value=n.name;
  nmEl.textContent=''; nmEl.appendChild(inp); inp.focus(); inp.select();
  const done=()=>{ n.name=inp.value.trim()||n.name; save(); renderTree(); };
  inp.onblur=done;
  inp.onkeydown=e=>{ if(e.key==='Enter') inp.blur(); if(e.key==='Escape'){ inp.onblur=null; renderTree(); } };
  inp.onclick=e=>e.stopPropagation();
}
async function deleteNode(n){
  const cnt = n.type==='folder'? allTasks(n).length : 0;
  const msg = n.type==='folder'
    ? '確定要刪除分類「'+n.name+'」？\n入面連埋 '+cnt+' 個任務模板會消失。'
    : '確定要刪除任務模板「'+n.name+'」？';
  if(!(await confirmBox(msg))) return;
  const f=findNode(n.id);
  f.parent.children.splice(f.parent.children.indexOf(f.node),1);
  save(); renderTree();
}
function moveToArchive(n){
  const f=findNode(n.id);
  if(!f || !f.parent) return;
  f.parent.children.splice(f.parent.children.indexOf(f.node),1);
  state.archive.children.push(f.node);
  save(); renderTree();
}
function colorVar(c){
  return c==='red'?'var(--q-red)':c==='amber'?'var(--q-amber)':c==='blue'?'var(--q-blue)':c==='grey'?'var(--q-grey)':'';
}

document.getElementById('btnNewFolder').onclick=()=>{
  state.tree.children.push({id:uid(),type:'folder',name:'新分類',collapsed:false,children:[]});
  save(); renderTree();
};
document.getElementById('btnNewTask').onclick=()=>{
  const t={id:uid(),type:'task',name:'新任務',sop:'',color:''};
  state.tree.children.push(t);
  save(); renderTree(); openTpl(t);
};

/* ============ 行事曆狀態 ============ */
let view='day';
let cursor=new Date();
const expanded=new Set();
const calArea=document.getElementById('calArea');
const WD=['一','二','三','四','五','六','日'];

/* ---------- 🔎 關鍵字篩選 ----------
   純顯示層：淨係揀邊啲項目喺時間表度睇得到，一個 event 都唔會改到、刪到。
   點解要用返「關鍵字顏色」嗰張表：爸爸已經設定咗 Charlotte 係紅色、Jasmine 係綠色，
   即係嗰張表本身就係佢心目中嘅分類。另開一張篩選清單就要維護兩次。
   狀態擺喺 localStorage 唔擺 state：篩選係「而家想睇乜」，唔應該同步落雲、
   更加唔應該喺另一部機度突然生效，令人以為啲嘢唔見咗。 */
const KF_KEY = 'diarycal_kwfilter_v1';
let kwFilter = {on:false, kws:[], keepNone:false};
try{ const _v = JSON.parse(localStorage.getItem(KF_KEY)); if(_v && typeof _v === 'object') kwFilter = Object.assign(kwFilter, _v); }catch(e){}
function kfSave(){ try{ localStorage.setItem(KF_KEY, JSON.stringify(kwFilter)); }catch(e){} }
/* 一條 event 撞唔撞到篩選。大細楷唔分，同 kwHtml 一致。 */
function kfPass(e){
  if(!kwFilter.on) return true;
  const t = String((e && e.title) || '').toLowerCase();
  const picked = (kwFilter.kws||[]).filter(function(k){ return String(k||'').trim(); });
  if(!picked.length) return true;                       /* 一個都冇剔＝等於冇篩選，唔好突然全屏空白 */
  if(picked.some(function(k){ return t.indexOf(String(k).toLowerCase()) >= 0; })) return true;
  if(kwFilter.keepNone){
    /* 「冇任何關鍵字」嘅項目照顯示：要對住成張關鍵字表數，唔係淨係對剔咗嗰啲 */
    const all = kwList().map(function(x){ return String(x.kw||'').toLowerCase(); }).filter(Boolean);
    if(!all.some(function(k){ return t.indexOf(k) >= 0; })) return true;
  }
  return false;
}
/* 篩選唔可以令一個版面完全空白。
   Charlotte 有權決定自己睇邊個人嘅嘢——揀睇乜唔等於改到嘢，所以佢有得篩。
   但佢揀嗰啲喺呢一版一個都撞唔到嗰陣，一片空白同「呢日真係冇嘢」喺畫面上
   一模一樣，即係個 app 用沉默講咗個唔啱嘅答案。所以篩剩零個就 show 返呢一版
   真係有嘅嘢，再喺上面講返點解。 */
let kfFellBack = false;          /* 呢一次重畫有冇用過上面呢招 */
function kfApply(list){
  const src = list || [];
  const out = src.filter(kfPass);
  if(!out.length && src.length){ kfFellBack = true; return src.slice(); }
  return out;
}
function kfNotice(){
  if(!kfFellBack || !calArea) return;
  const n = document.createElement('div');
  n.className = 'kfFallback';
  n.textContent = '🔎 你揀咗嘅關鍵字喺呢一版一個項目都撞唔到，所以而家 show 返晒呢一版有嘅嘢。想改就撳上面粒「🔎 篩選」。';
  calArea.insertBefore(n, calArea.firstChild);
}
/* 未篩嘅原本清單。計完結時間、判斷「而家做緊邊件事」一律要用呢個。
   ⚠️ 舊 bug：computeEnd()／isNowEvent() 收到嘅係篩剩嗰個 list，於是下一件事
   一俾篩走，冇填「指定完結時間」嗰格就會由「→ 17:00（1 小時）」變成
   「→ 23:59（未定完結時間）」，「▶ 而家」仲會著喺一件已經完咗嘅事度。
   篩選係顯示層嘅嘢，唔准改到一格幾點完。 */
function eventsOnAll(dateStr){
  /* 加防禦：任何一條 event 冇 start，原本會令成個 render throw，畫面變白 */
  return (state.events||[]).filter(e=>e && typeof e.start==='string' && e.start.slice(0,10)===dateStr)
    .sort((a,b)=>a.start.localeCompare(b.start));
}
function eventsOn(dateStr){ return kfApply(eventsOnAll(dateStr)); }
function computeEnd(ev, dayEvs){
  if(ev.endOverride) return ev.endOverride;
  const t=ev.start.slice(11);
  let next=null;
  for(const o of dayEvs){
    if(o.id===ev.id) continue;
    /* ⚠ 打卡（Charlotte 喺某一刻話「我而家做緊乜」）係一個點，唔係一格。
       唔跳過佢，爹哋排嘅「做功課 9:00–10:00」就會俾佢 9:23 嗰個打卡
       截短成 9:00–9:23——即係個細路打一次卡，就改到你張表。 */
    if(o.kidPoint) continue;
    const ot=o.start.slice(11);
    if(ot>t && (!next || ot<next)) next=ot;
  }
  return next || '23:59';
}
/* isNow 為真（即係而家正正做緊呢件事）就唔算逾期。
   舊寫法一夠鐘就當逾期，於是同一行會同時見到「▶ 而家」同「逾期未確認」。 */
function isOverdue(ev, isNow){ return !isNow && ev.planned && !ev.done && ev.start <= nowStr(); }

/* ===== ⏱ 而家進行緊邊件事 =====
   定義：今日、而且當刻時間喺 [開始, 結束) 之內。結束時間用返 computeEnd()，
   即係有 endOverride 就用佢，冇就用下一件事嘅開始時間（最後一件當到 23:59）。 */
function isNowEvent(ev, dayEvs){
  if(!ev || typeof ev.start!=='string') return false;
  const d = new Date();
  if(ev.start.slice(0,10) !== fmtDate(d)) return false;
  const t = fmtTime(d), st = ev.start.slice(11), en = computeEnd(ev, dayEvs);
  return st <= t && t < en;
}
/* 揀一個「錨」嚟捲畫面：優先用進行緊嗰件；冇嘅話（例如兩件事之間嘅空檔）
   就用今日下一件未到嘅事，等你一眼睇到跟住要做乜。 */
function anchorIndex(dayEvs, allEvs){
  const base = allEvs || dayEvs;        /* 「而家」要對住未篩嘅清單計 */
  let i = dayEvs.findIndex(ev=>isNowEvent(ev, base));
  if(i>=0) return i;
  const t = nowStr();
  if(dayEvs.length && dayEvs[0].start.slice(0,10)===fmtDate(new Date())){
    i = dayEvs.findIndex(ev=>ev.start > t);
    if(i>=0) return i;
  }
  return -1;
}

/* 捲到「上面留返 3 件、佢排第 4」嗰個位。用 rect 差值唔用 offsetTop，
   因為啲 row 唔一定同 #calArea 同一個 offsetParent。 */
const NOW_LEAD = 3;
let lastScrollKey = '';
function scrollAnchor(rows, idx, key){
  if(idx < 0 || !rows.length) return;
  /* 同一個畫面（例如你淨係撳開／收埋一個項目）就唔好再捲，唔好搶你隻手 */
  if(key === lastScrollKey) return;
  lastScrollKey = key;
  const target = rows[Math.max(0, idx - NOW_LEAD)];
  if(!target) return;
  requestAnimationFrame(()=>{
    try{
      const cr = calArea.getBoundingClientRect(), tr = target.getBoundingClientRect();
      calArea.scrollTop += (tr.top - cr.top) - 8;
    }catch(e){}
  });
}
function evStatusBadge(ev, isNow){
  if(ev.guestPending) return '<span class="badge guest">' + (ev.guestDel ? '👤 訪客想刪走·待確認' : '👤 訪客·待確認') + '</span>';
  if(ev.endOverride) {
    if(ev.planned && !ev.done && isOverdue(ev, isNow)) return '<span class="badge late">逾期未確認</span> <span class="badge bg">背景任務 → '+esc(ev.endOverride)+'</span>';
    return '<span class="badge bg">背景任務 → '+esc(ev.endOverride)+'</span>' + (ev.planned? (ev.done?' <span class="badge done">已完成</span>':' <span class="badge plan">已計劃</span>') : '');
  }
  if(ev.planned && !ev.done) return isOverdue(ev, isNow)? '<span class="badge late">逾期未確認</span>' : '<span class="badge plan">已計劃</span>';
  if(ev.planned && ev.done) return '<span class="badge done">已完成 ✓</span>';
  return '';
}

function setView(v){
  view=v;
  document.querySelectorAll('#viewSwitch button').forEach(b=>b.classList.toggle('on',b.dataset.v===v));
  renderCal();
}
document.querySelectorAll('#viewSwitch button').forEach(b=>b.onclick=()=>setView(b.dataset.v));
document.getElementById('navToday').onclick=()=>{ cursor=new Date(); renderCal(); };
document.getElementById('navPrev').onclick=()=>nav(-1);
document.getElementById('navNext').onclick=()=>nav(1);

/* 鍵盤左右掣導航（日/週/月/年）+ 手機 swipe */
document.addEventListener('keydown', e=>{
  const tag = (e.target.tagName||'').toLowerCase();
  if(tag==='input' || tag==='textarea') return;
  if(e.target.isContentEditable) return;
  if(document.querySelector('.overlay.show')) return; /* 有 modal 開緊就唔導航 */
  if(e.key==='ArrowLeft'){ e.preventDefault(); nav(-1); }
  if(e.key==='ArrowRight'){ e.preventDefault(); nav(1); }
});

/* 手機 swipe：左右掃去上/下一個
   修正：只有當內容已經 scroll 到邊緣先觸發切換月份，
   咁樣用戶想橫向 scroll 睇星期五、六、日嗰陣就唔會誤觸跳去下一個月。 */
let touchStartX=0, touchStartY=0, touchStartEl=null;
const rightPane = document.getElementById('rightPane');
rightPane.addEventListener('touchstart', e=>{
  touchStartX = e.changedTouches[0].screenX;
  touchStartY = e.changedTouches[0].screenY;
  touchStartEl = e.target;
}, {passive:true});
rightPane.addEventListener('touchend', e=>{
  const dx = e.changedTouches[0].screenX - touchStartX;
  const dy = e.changedTouches[0].screenY - touchStartY;
  if(Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return; /* 太短或者係垂直 scroll */
  /* 向上搵最接近嘅可橫向 scroll 容器（例如 monthGrid / weekGrid） */
  let el = touchStartEl, scrollContainer = null;
  while(el && el !== document.body){
    /* 舊版：淨係 scrollWidth > clientWidth 就當佢係可以橫向 scroll 嘅容器。
       但版面上面成日有一兩 px 嘅溢出（padding、border、sub-pixel），
       於是 atRightEdge 永遠係 false → 向左掃（去下一日）永遠俾人擋住，
       向右掃（去上一日）就冇事。呢個就係「前進 swipe 唔 work」嘅成因。
       而家兩個條件都要中：真係設定咗可以 scroll，而且溢出多過 12px。 */
    try{
      const ovx = getComputedStyle(el).overflowX;
      const canScroll = (ovx === 'auto' || ovx === 'scroll');
      if(canScroll && el.clientWidth > 0 && (el.scrollWidth - el.clientWidth) > 12){
        scrollContainer = el; break;
      }
    }catch(_e){}
    el = el.parentElement;
  }
  if(scrollContainer){
    const atLeftEdge = scrollContainer.scrollLeft <= 2;
    const atRightEdge = scrollContainer.scrollLeft + scrollContainer.clientWidth >= scrollContainer.scrollWidth - 2;
    /* 如果仲可以喺 swipe 方向繼續 scroll，就唔好跳月，等用戶睇到星期五、六、日 */
    if(dx > 0 && !atLeftEdge) return;
    if(dx < 0 && !atRightEdge) return;
  }
  if(dx > 0) nav(-1); else nav(1);
}, {passive:true});

/* 手機版：撳左面板標題收合/展開 */
document.getElementById('leftHead').addEventListener('click', ()=>{
  if(document.body.classList.contains('readonly')) return;   /* 訪客唔准撳返開 */
  if(window.innerWidth <= 700){
    document.getElementById('leftPane').classList.toggle('collapsed');
  }
});
function nav(dir){
  if(view==='day') cursor.setDate(cursor.getDate()+dir);
  else if(view==='week') cursor.setDate(cursor.getDate()+7*dir);
  else if(view==='month'){
    /* 修正：直接 setMonth 會爆月（例如 7月31 → setMonth(8) = 9月31 → 溢出做 10月1，跳過咗 9 月）。
       做法：先歸零做 1 號，換完月再夾返啱嗰個月最大日數。 */
    const day=cursor.getDate();
    cursor.setDate(1);
    cursor.setMonth(cursor.getMonth()+dir);
    cursor.setDate(Math.min(day, new Date(cursor.getFullYear(), cursor.getMonth()+1, 0).getDate()));
  }
  else {
    /* 同樣道理：2024-02-29 setFullYear(2025) 會變 2025-03-01 */
    const day=cursor.getDate(), mon=cursor.getMonth();
    cursor.setDate(1);
    cursor.setFullYear(cursor.getFullYear()+dir);
    cursor.setMonth(mon);
    cursor.setDate(Math.min(day, new Date(cursor.getFullYear(), mon+1, 0).getDate()));
  }
  renderCal();
}
function weekStart(d){
  const x=new Date(d);
  const wd=(x.getDay()+6)%7; 
  x.setDate(x.getDate()-wd);
  return x;
}
function renderCal(){
  const lbl=document.getElementById('rangeLabel');
  kfFellBack = false;
  if(view==='day'){
    lbl.textContent=cursor.getFullYear()+'年'+(cursor.getMonth()+1)+'月'+cursor.getDate()+'日（'+WD[(cursor.getDay()+6)%7]+'）';
    renderDay();
  } else if(view==='week'){
    const s=weekStart(cursor), e=new Date(s); e.setDate(e.getDate()+6);
    lbl.textContent=fmtDate(s)+' 至 '+fmtDate(e);
    renderWeek();
  } else if(view==='month'){
    lbl.textContent=cursor.getFullYear()+'年'+(cursor.getMonth()+1)+'月';
    renderMonth();
  } else {
    lbl.textContent=cursor.getFullYear()+'年';
    renderYear();
  }
  kfNotice();
}

function renderDay(){
  const ds=fmtDate(cursor);
  const all=eventsOnAll(ds);        /* 未篩：計完結時間同「而家」用呢個 */
  const evs=kfApply(all);           /* 篩完：畫出嚟嗰批 */
  const wrap=document.createElement('div'); wrap.className='dayList';
  const tt=document.createElement('div'); tt.className='dayTitle';
  /* 篩緊嗰陣一定要講返「N／M」。淨係寫「3 個項目」，同「今日真係得三件事」
     喺畫面上分唔開。 */
  tt.textContent = !all.length ? '今日仲未有記錄'
    : (all.length > evs.length ? '篩選緊：'+evs.length+'／'+all.length+' 個項目'
                               : evs.length+' 個項目');
  wrap.appendChild(tt);

  const rowEls=[]; let nowIdx=-1;
  evs.forEach((ev,i)=>{
    const isNow = isNowEvent(ev, all);
    if(isNow) nowIdx = i;
    const row=document.createElement('div');
    row.className='evRow'+(ev.color?' c-'+ev.color:'')+(isOverdue(ev, isNow)?' overdue':'')+(ev.guestPending?' guestPending':'')+(ev.guestDel?' guestDel':'')+(isNow?' now':'')+(ev.kid?' kidOwn':'')+(ev.kidPoint?' kidPoint':'');
    const main=document.createElement('div'); main.className='evMain';

    const tEl=document.createElement('span');
    tEl.className='evTime'; tEl.textContent=ev.start.slice(11);
    tEl.ondblclick=e=>{ e.stopPropagation(); inlineTimeEdit(tEl,ev); };
    main.appendChild(tEl);

    const end=computeEnd(ev,all);
    const dur=document.createElement('span'); dur.className='evDur';
    const mins=minutes(end)-minutes(ev.start.slice(11));

    /* 冇填「指定完結時間」嘅事，個結束時間係由下一件事嘅開始時間推算出嚟嘅，
       唔係佢真係做咁耐。今日淨係得朝早一件事嘅話，就會變成「→ 23:59（15 小時 59 分鐘）」，
       睇落好似做足成日。所以：推算出嚟、而又長過 3 個鐘嘅，唔顯示時長，改為明講未定。
       （AI context 嗰邊本來就當 60 分鐘，兩邊而家一致啲。） */
    const implied = !ev.endOverride;
    if(implied && mins > 180){
      dur.textContent = '→ ' + end + '（未定完結時間）';
      dur.title = '呢個結束時間係由下一件事嘅開始時間推算出嚟，唔係你填嘅。想準確顯示時長，開返個項目填「指定完結時間」。';
    }else{
      dur.textContent='→ '+end+(mins>0? '（'+durText(mins)+'）':'');
      if(implied) dur.title='結束時間由下一件事嘅開始時間推算，唔係你填嘅。';
    }
    /* 打卡係一個點，冇時長好講。硬顯示「→ 09:23（0 分鐘）」會令人以為佢係一格。 */
    if(ev.kidPoint){
      dur.textContent='📍 打卡';
      dur.title='Charlotte 喺呢一刻話佢做緊呢樣嘢。呢個係紀錄，唔係一段排咗嘅時間。';
      dur.removeAttribute('style');
    }
    main.appendChild(dur);

    const ttl=document.createElement('span'); ttl.className='evTtl'; ttl.innerHTML=kwHtml(ev.title);
    main.appendChild(ttl);

    /* 小喇叭：讀出標題。要 stopPropagation，唔係就會順手摺埋成格。 */
    const spk=document.createElement('button');
    spk.type='button';
    spk.className='evSpk'; spk.textContent='🔊';
    /* 本來淨係讀個標題。對一個未睇得穩鐘嘅細路嚟講，「游水」同
       「下午3點半，游水」係兩件事——後者先答到佢真正想問嗰條。 */
    const _sayEv = function(){
      let s = '';
      try{ s = sayHHMM(ev.start.slice(11)) + '，'; }catch(_e){}
      return s + ev.title;
    };
    spk.setAttribute('aria-label','讀出：'+ev.title);
    spk.title='讀出「'+ev.title+'」（再撳一次＝停）';
    /* 觸控機上面淨靠 click 唔穩陣：手指郁少少就會判咗做 scroll 或者撳咗成行。
       喺 touchend 度直接處理，並且 preventDefault 擋走跟住嗰個合成 click。 */
    let spkFired = 0;
    const doSpeak = (e)=>{
      const t = Date.now();
      if(t - spkFired < 400) return;          /* touchend 之後個 click 唔好再行多次 */
      spkFired = t;
      e.stopPropagation(); e.preventDefault();
      if(typeof window.ttsSpeak==='function') window.ttsSpeak(_sayEv(), spk);
      else console.warn('ttsSpeak 未載入');
    };
    spk.addEventListener('touchend', doSpeak, {passive:false});
    spk.addEventListener('click', doSpeak);
    main.appendChild(spk);

    const tags=document.createElement('span'); tags.className='evTags';
    tags.innerHTML=(isNow? '<span class="badge now">▶ 而家</span> ' : '')+evStatusBadge(ev, isNow);
    main.appendChild(tags);

    /* 🧒 訪客模式之下，佢自己排嗰啲格有粒 ✎。爹哋嗰啲一律冇——
       唔係靠 CSS 收埋，係根本冇整過粒掣出嚟（CSS 收埋＝改個 style 就撳得返）。 */
    if(ev.kid === true && document.body.classList.contains('readonly')){
      const kb=document.createElement('button');
      kb.type='button'; kb.className='evKidEdit';
      /* 打卡冇嘢好改（時間就係嗰一刻、內容就係嗰句話），淨係刪得。
         照開排時間表個視窗會出一堆同佢無關嘅嘢（做幾耐、邊日）。 */
      kb.textContent = ev.kidPoint ? '✕ 刪' : '✎ 改';
      kb.title = ev.kidPoint ? '撳一下刪走呢個打卡紀錄' : '呢格係你自己排嘅，你改得刪得';
      kb.onclick = async e => {
        e.stopPropagation();
        if(!ev.kidPoint){ kidOpen(ev); return; }
        if(!await confirmBox('刪走「' + ev.title + '」呢個打卡紀錄？')) return;
        kidWrite(function(){
          evTrash(ev, 'kid');
          state.events = state.events.filter(function(x){ return x.id !== ev.id; });
          save();
        });
        kidLog('kidplan', '刪咗自己嘅打卡：' + ev.title, {kind:'del', eid:ev.id, guest:true});
        renderCal();
      };
      main.appendChild(kb);
    }

    main.onclick=()=>{ expanded.has(ev.id)? expanded.delete(ev.id):expanded.add(ev.id); renderCal(); };
    row.appendChild(main);

    if(expanded.has(ev.id)){
      const body=document.createElement('div'); body.className='evBody';
      const sv=document.createElement('div'); sv.className='sopView';
      sv.innerHTML=mdToHtml(ev.sop);
      /* 有內文先出粒喇叭。呢段係佢最需要讀出嚟嗰段——
         幾百字，佢自己讀唔曬，而「✎ 編輯」係爹哋專用（見下面 isOwner），
         所以呢粒係佢唯一聽得返 SOP 嘅入口。
         （佢想自己寫，就喺佢自己排嗰格撳「✎ 改」，嗰個窗有 kidEvSop。）
         ⚠ 唔使自己 strip Markdown：ttsSpeak() 入面第一句就係 mdToPlain()。
         連標題一齊讀，唔係佢淨係聽到一段步驟，唔知講緊邊件事。
         第四個參數傳 sv，所以讀緊嗰陣撳段字入面邊隻字就由嗰隻字讀起。 */
      if(String(ev.sop||'').trim()){
        const sb=document.createElement('div'); sb.className='sopBar';
        const sBtn = mkSpkBtn(function(){
          return (ev.title ? ev.title + '。' : '') + ev.sop;
        }, '內文', 'sopSpk', sv);
        sBtn.textContent = '🔊 讀出內文';
        sb.appendChild(sBtn);
        body.appendChild(sb);
      }
      body.appendChild(sv);
      /* ⚠ 呢排掣**全部**係爹哋嘅：✓ 確認做咗（佢本帳嘅事實紀錄，北極星 4）、
         ⏭ 延後一日、批／還原訪客改動、✎ 編輯、🗑 刪除。
         舊版一粒都冇攔，亦都冇 CSS 收埋——訪客撳開一格就見到晒，
         而且撳落去 state 已經改咗，save() 先至俾封鎖層擋住，
         畫面就會同時出「🔒 已經封鎖修改」同「已經刪咗／已經做咗」，
         refresh 又打回原形（北極星第二條）。
         做法跟粒「✎ 改」：唔係靠 CSS 收埋（改個 style 就撳得返），
         係根本唔整粒掣出嚟。 */
      const isOwner = !document.body.classList.contains('readonly');
      const acts=document.createElement('div'); acts.className='evActs';
      if(isOwner){
      if(ev.planned && !ev.done){
        actBtn(acts,'✓ 確認做咗',()=>{ ev.done=true; save(); renderCal(); });
        actBtn(acts,'⏭ 延後一日',()=>{ const d=new Date(ev.start); d.setDate(d.getDate()+1); ev.start=fmtDate(d)+'T'+ev.start.slice(11); save(); renderCal(); });
      }
      if(ev.guestPending && ev.guestDel){
        /* 訪客要求刪走呢件嘢 */
        const gYes=actBtn(acts,'✓ 同意刪走',async()=>{
          if(await confirmBox('訪客要求刪走「'+ev.title+'」。確定要刪？')){
            evTrash(ev, 'kid');
            state.events=state.events.filter(x=>x.id!==ev.id); save(); renderCal();
          }
        });
        gYes.classList.add('danger');
        actBtn(acts,'✋ 唔刪，保留返',()=>{ ev.guestPending=false; ev.guestDel=false; delete ev.guestPrev; save(); renderCal(); });
      } else if(ev.guestPending){
        actBtn(acts,'✓ 確認接受',()=>{ ev.guestPending=false; delete ev.guestPrev; save(); renderCal(); });
        if(ev.guestPrev){
          /* 訪客係「改咗時間」，唔係「新加咗一件」。呢個情況一定要改返原本時間；
             舊版一律用「還原（刪除）」，即係主人撳「唔要」就會連自己本身
             嗰個行程一齊剷埋，而且冇得返轉頭。 */
          const gBack=actBtn(acts,'↩ 改返原本時間',async()=>{
            const p=ev.guestPrev||{};
            if(await confirmBox('將「'+ev.title+'」改返做 '+String(p.start||'').replace('T',' ')+'？')){
              if(p.title) ev.title=p.title;
              if(p.start) ev.start=p.start;
              ev.endOverride=p.endOverride||'';
              ev.color=p.color||'';
              ev.guestPending=false; delete ev.guestPrev; save(); renderCal();
            }
          });
          gBack.classList.add('danger');
        } else {
          const gDel=actBtn(acts,'↩ 還原（刪除）',async()=>{
            if(await confirmBox('確定要還原（刪除）呢個訪客排嘅「'+ev.title+'」？')){
              state.events=state.events.filter(x=>x.id!==ev.id); save(); renderCal();
            }
          });
          gDel.classList.add('danger');
        }
      }
      actBtn(acts,'✎ 編輯',()=>openEvent(ev));
      const del=actBtn(acts,'🗑 刪除',async()=>{
        if(await confirmBox('確定要刪除「'+ev.title+'」？')){
          state.events=state.events.filter(x=>x.id!==ev.id); save(); renderCal();
        }
      });
      del.classList.add('danger');
      }
      if(isOwner) body.appendChild(acts);
      row.appendChild(body);
    }
    wrap.appendChild(row);
    rowEls.push(row);
  });

  const add=document.createElement('button'); add.className='addRow';
  add.textContent='＋ 喺 '+ds+' 新增項目';
  add.onclick=()=>openEvent(null,{date:ds,time:fmtTime(new Date())});
  wrap.appendChild(add);

  calArea.innerHTML=''; calArea.appendChild(wrap);
  scrollAnchor(rowEls, nowIdx>=0 ? nowIdx : anchorIndex(evs, all), 'day|'+ds+'|'+evs.length);
}
function actBtn(parent,label,fn){
  const b=document.createElement('button'); b.textContent=label;
  /* 包住個 handler：以前掟咗錯就乜都唔會發生，用戶淨係見到「撳極都冇反應」。 */
  b.onclick=async (e)=>{
    try{ await fn(e); }
    catch(err){
      console.error('按鈕出錯：'+label, err);
      try{ window.toast('⚠ 「'+label+'」出錯：'+String(err && err.message || err).slice(0,70)); }catch(e2){}
    }
  };
  parent.appendChild(b); return b;
}

/* 任何未捕捉嘅錯誤都彈個 toast。冇呢個，一個 typo 就會令某粒掣永遠死寂。 */
window.addEventListener('error', function(e){
  try{ window.toast('⚠ 程式出錯：' + String(e.message||'').slice(0,70)); }catch(x){}
});
window.addEventListener('unhandledrejection', function(e){
  try{ window.toast('⚠ 未處理嘅錯誤：' + String((e.reason && e.reason.message) || e.reason || '').slice(0,70)); }catch(x){}
});

/* 每分鐘 check 一次「而家進行緊」有冇轉咗件事；轉咗先重畫，
   所以個高亮會自己跟住時間行，唔使你 refresh。
   有 modal 開住、或者你打緊字嗰陣就唔重畫，唔好搞散你做緊嘅嘢。 */
let lastNowId = '';
setInterval(()=>{
  try{
    if(view!=='day' && view!=='week') return;
    if(document.querySelector('.overlay.show')) return;
    const ae=document.activeElement, tag=ae&&ae.tagName;
    if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT') return;
    const evs=eventsOnAll(fmtDate(new Date()));   /* 「而家做緊邊件事」唔可以跟你篩咗乜 */
    const cur=evs.find(ev=>isNowEvent(ev,evs));
    const id=cur? cur.id : '';
    if(id!==lastNowId){ lastNowId=id; renderCal(); }
  }catch(e){}
}, 60000);
function inlineTimeEdit(tEl,ev){
  const inp=document.createElement('input');
  inp.type='time'; inp.value=ev.start.slice(11);
  tEl.textContent=''; tEl.appendChild(inp); inp.focus();
  const done=()=>{ if(inp.value){ ev.start=ev.start.slice(0,11)+inp.value; save(); } renderCal(); };
  inp.onblur=done;
  inp.onkeydown=e=>{ if(e.key==='Enter') inp.blur(); if(e.key==='Escape'){ inp.onblur=null; renderCal(); } };
  inp.onclick=e=>e.stopPropagation();
}

function renderWeek(){
  const s=weekStart(cursor);
  const grid=document.createElement('div'); grid.className='weekGrid';
  const today=fmtDate(new Date());
  let nowChips=null;
  /* 一版一個決定：成個禮拜篩剩零個先至 show 返晒，唔好逐日彈出彈入 */
  const rawWk = [];
  for(let i=0;i<7;i++){ const d0=new Date(s); d0.setDate(d0.getDate()+i); rawWk.push(eventsOnAll(fmtDate(d0))); }
  const wkRaw = rawWk.reduce(function(a,x){ return a + x.length; }, 0);
  const wkFil = rawWk.reduce(function(a,x){ return a + x.filter(kfPass).length; }, 0);
  const wkAll = (!wkFil && wkRaw > 0);
  if(wkAll) kfFellBack = true;
  for(let i=0;i<7;i++){
    const d=new Date(s); d.setDate(d.getDate()+i);
    const ds=fmtDate(d);
    const col=document.createElement('div'); col.className='wcol';
    const h=document.createElement('div');
    h.className='whead'+(ds===today?' today':'');
    h.textContent='週'+WD[i]+' '+(d.getMonth()+1)+'/'+d.getDate();
    h.onclick=()=>{ cursor=d; setView('day'); };
    col.appendChild(h);
    const body=document.createElement('div'); body.className='wbody';
    const dayAll=rawWk[i];
    const dayEvs=wkAll ? dayAll.slice() : dayAll.filter(kfPass);
    dayEvs.forEach(ev=>{
      const chip=makeChip(ev, dayAll);        /* 「而家」對住未篩嘅計 */
      body.appendChild(chip);
      if(chip.classList.contains('now')) nowChips=[chip, dayEvs.indexOf(ev), dayEvs];
    });
    bindDayDrop(body,ds);
    col.appendChild(body);
    grid.appendChild(col);
  }
  calArea.innerHTML=''; calArea.appendChild(grid);
  if(nowChips){
    const col=nowChips[0].parentNode;
    scrollAnchor([...col.children], nowChips[1], 'week|'+fmtDate(s)+'|'+today);
  }
}
function makeChip(ev, dayEvs){
  const c=document.createElement('div');
  const isNow = dayEvs ? isNowEvent(ev, dayEvs) : false;
  c.className='chip'+(ev.color?' c-'+ev.color:'')+(isOverdue(ev, isNow)?' overdue':'')+(isNow?' now':'');
  c.innerHTML='<b>'+esc(ev.start.slice(11))+'</b>'+kwHtml(ev.title);
  c.onclick=()=>{ cursor=new Date(ev.start.slice(0,10)+'T00:00'); expanded.add(ev.id); setView('day'); };
  c.draggable=true;
  c.addEventListener('dragstart',e=>{ e.dataTransfer.setData('text/ev',ev.id); c.classList.add('dragging'); });
  c.addEventListener('dragend',()=>c.classList.remove('dragging'));
  return c;
}
function bindDayDrop(el,ds){
  el.addEventListener('dragover',e=>{ if([...e.dataTransfer.types].includes('text/ev')){ e.preventDefault(); el.classList.add('dragover'); } });
  el.addEventListener('dragleave',()=>el.classList.remove('dragover'));
  el.addEventListener('drop',e=>{
    e.preventDefault(); el.classList.remove('dragover');
    const id=e.dataTransfer.getData('text/ev');
    const ev=state.events.find(x=>x.id===id);
    if(ev){ ev.start=ds+'T'+ev.start.slice(11); save(); renderCal(); }
  });
}

function renderMonth(){
  const y=cursor.getFullYear(), m=cursor.getMonth();
  const first=new Date(y,m,1);
  const offset=(first.getDay()+6)%7;
  const gridStart=new Date(y,m,1-offset);
  const today=fmtDate(new Date());
  const grid=document.createElement('div'); grid.className='monthGrid';
  WD.forEach(w=>{ const h=document.createElement('div'); h.className='mwd'; h.textContent='週'+w; grid.appendChild(h); });
  const rawMo = [];
  for(let i=0;i<42;i++){ const d0=new Date(gridStart); d0.setDate(d0.getDate()+i); rawMo.push(eventsOnAll(fmtDate(d0))); }
  const moRaw = rawMo.reduce(function(a,x){ return a + x.length; }, 0);
  const moFil = rawMo.reduce(function(a,x){ return a + x.filter(kfPass).length; }, 0);
  const moAll = (!moFil && moRaw > 0);
  if(moAll) kfFellBack = true;
  for(let i=0;i<42;i++){
    const d=new Date(gridStart); d.setDate(d.getDate()+i);
    const ds=fmtDate(d);
    const cell=document.createElement('div');
    cell.className='mcell'+(d.getMonth()!==m?' dim':'')+(ds===today?' today':'');
    const dn=document.createElement('span'); dn.className='dnum'; dn.textContent=d.getDate();
    dn.onclick=()=>{ cursor=d; setView('day'); };
    cell.appendChild(dn);
    const evs=moAll ? rawMo[i] : rawMo[i].filter(kfPass);
    evs.slice(0,4).forEach(ev=>cell.appendChild(makeChip(ev)));
    if(evs.length>4){
      const mo=document.createElement('span'); mo.className='more';
      mo.textContent='仲有 '+(evs.length-4)+' 個…';
      mo.onclick=()=>{ cursor=d; setView('day'); };
      cell.appendChild(mo);
    }
    bindDayDrop(cell,ds);
    grid.appendChild(cell);
  }
  calArea.innerHTML=''; calArea.appendChild(grid);
}

function renderYear(){
  const y=cursor.getFullYear();
  const grid=document.createElement('div'); grid.className='yearGrid';
  /* 上面個數同下面啲點要用同一把尺。以前個數唔篩、啲點篩，
     篩緊嗰陣會出現「30 個項目」但得三粒點。 */
  const yRaw=(state.events||[]).filter(e=>e && typeof e.start==='string' && e.start.startsWith(y+'-'));
  const yFil=yRaw.filter(kfPass);
  const yAll=(!yFil.length && yRaw.length>0);
  if(yAll) kfFellBack = true;
  const yPass=function(e){ return yAll || kfPass(e); };
  for(let m=0;m<12;m++){
    const card=document.createElement('div'); card.className='ycard';
    const cnt=yRaw.filter(e=>e.start.startsWith(y+'-'+pad(m+1)) && yPass(e)).length;
    card.innerHTML='<h4>'+(m+1)+'月</h4><div class="cnt">'+(cnt? cnt+' 個項目':'—')+'</div>';
    const dots=document.createElement('div'); dots.className='ydots';
    const days=new Date(y,m+1,0).getDate();
    for(let d=1;d<=days;d++){
      const dot=document.createElement('span');
      dot.className='ydot'+(eventsOnAll(y+'-'+pad(m+1)+'-'+pad(d)).filter(yPass).length?' has':'');
      dots.appendChild(dot);
    }
    card.appendChild(dots);
    card.onclick=()=>{ cursor=new Date(y,m,1); setView('month'); };
    grid.appendChild(card);
  }
  calArea.innerHTML=''; calArea.appendChild(grid);
}

/* ---------- Enter 送唔送出 ----------
   出過嘅事：Charlotte 喺 iPad 用 Typeless（語音／聽寫鍵盤）打字，
   㩒個「換行」掣想褪落下一行繼續講，句嘢即刻飛咗出去，
   而且跟住成分鐘停唔到，剩返嗰半句要等 AI 覆完先講得。

   三個成因夾埋：
   ① iPad 個軟鍵盤㩒 return ＝ 一個正正常常嘅 Enter keydown；
   ② 觸控機根本冇 Shift 掣㩒得就手，即係「Shift+Enter 換行」呢條出路等於冇；
   ③ 聽寫／中文輸入法中途嗰個 Enter 係「確認候選字」，唔係「我講完喇」。

   所以：③ 一律唔送（isComposing／keyCode 229），
   ② 觸控機一律當換行，佢用粒睇得見嘅「送出」掣，
   ① 有實體鍵盤（pointer: fine）先保留 Enter 送出，唔想改咗大人嘅習慣。
   Ctrl／⌘+Enter 兩邊都送得，接咗實體鍵盤嘅 iPad 都有得用。 */
/* 「15:30」→「下午3點半」。本來收埋喺 kidNowSayTxt() 入面，
   而家行事曆每一行嗰粒 🔊 都要用，所以抽咗出嚟。兩邊讀法一定要一樣：
   個鐘讀「下午3點半」，行事曆讀「15:30」，對佢嚟講就係兩件事。 */
function sayHHMM(hhmm){
  const h = parseInt(String(hhmm).slice(0,2),10) || 0;
  const m = parseInt(String(hhmm).slice(3,5),10) || 0;
  return (h >= 12 ? '下午' : '早上') + ((h % 12) || 12) + '點' +
         (m === 0 ? '正' : (m === 30 ? '半' : m + '分'));
}
/* ---------- 通用小喇叭 ----------
   全 app 之前有四五處各自寫一次同樣嘅嘢（touchend ＋ 擋合成 click ＋ 去重）。
   而家抽咗出嚟做一個，新加嘅位一律用佢。
   ⚠ 一定要 stopPropagation：好多喇叭係坐喺一行／一張卡入面，
     唔擋住個 click 就會「讀完順手撳咗成行」。 */
function mkSpkBtn(getText, label, cls, srcEl){
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls || 'uSpk';
  b.textContent = '🔊';
  b.setAttribute('aria-label', '讀出' + (label ? '：' + label : ''));
  if(label) b.title = '讀出「' + label + '」';
  let at = 0;
  const go = function(e){
    const now = Date.now();
    if(now - at < 400) return;
    at = now;
    e.stopPropagation(); e.preventDefault();
    let t = '';
    try{ t = String(getText() || ''); }catch(_e){}
    /* 第三個參數＝撳字跳位嗰個元素。傳咗落去，讀緊嗰陣撳段字入面
       任何一隻字，就會由嗰隻字重新讀起（同聽故事嗰邊一樣）。
       ⚠ 只可以傳一個「淨係載住嗰段字」嘅元素——傳咗成行落去，
         佢撳個標題都會跳位，會好亂。 */
    if(t && typeof window.ttsSpeak === 'function'){
      window.ttsSpeak(t, b, (typeof srcEl === 'function' ? srcEl() : srcEl) || undefined);
    }
  };
  b.addEventListener('touchend', go, {passive:false});
  b.addEventListener('click', go);
  return b;
}

/* ---------- 彈出窗右上角嘅 ✕ ----------
   本來好多窗淨係得最底一粒「完成／儲存」。對一個唔明發生緊乜嘅細路嚟講，
   「完成」係一個佢答唔到嘅問題——佢想要嘅係「我唔玩住，出返去」。
   所以一律補一粒 ✕。用 JS 插，唔改嗰啲 HTML（其中一個 modal 成行過千字，
   喺度做字串替換好易改錯隔籬嘢）。 */
function modalX(id, onClose){
  try{
    const ov = document.getElementById(id);
    if(!ov) return;
    const md = ov.querySelector('.modal');
    if(!md || md.querySelector('.mX')) return;
    const h = md.querySelector('h3');
    if(!h) return;
    const row = document.createElement('div');
    row.className = 'mXRow';
    h.parentNode.insertBefore(row, h);
    row.appendChild(h);
    const sp = document.createElement('span');
    sp.style.flex = '1';
    row.appendChild(sp);
    const x = document.createElement('button');
    x.type = 'button'; x.className = 'mX'; x.textContent = '✕';
    x.setAttribute('aria-label', '出返去');
    x.title = '唔使做住，出返去';
    x.onclick = function(){
      try{ if(typeof window.ttsStop === 'function') window.ttsStop(); }catch(e){}
      if(typeof onClose === 'function'){ try{ onClose(); return; }catch(e){} }
      ov.classList.remove('show');
    };
    row.appendChild(x);
  }catch(e){ console.warn('modalX', id, e); }
}
function hasFinePointer(){
  try{ return !!(window.matchMedia && window.matchMedia('(pointer: fine)').matches); }
  catch(e){ return true; }
}
function enterSends(e){
  if(!e || e.key !== 'Enter') return false;
  if(e.isComposing || e.keyCode === 229) return false;   /* 打緊中文／聽寫緊 */
  if(e.ctrlKey || e.metaKey) return true;                /* ⌘／Ctrl+Enter 永遠送 */
  if(e.shiftKey || e.altKey) return false;
  return hasFinePointer();
}
/* 提示語要講返部機真係做緊乜，唔好一律寫「Shift+Enter 換行」——
   佢部 iPad 上面嗰句係假嘅。 */
function enterHint(what){
  return hasFinePointer()
    ? '（Enter ' + what + '，Shift+Enter 換行）'
    : '（㩒「換行」係換行；講完撳粒「' + what + '」掣）';
}
function show(id){ document.getElementById(id).classList.add('show'); }
function hide(id){ document.getElementById(id).classList.remove('show'); }

/* ================= 管理表共用：一行摘要、搵字、摺埋（2026-09-26a） =================
   學習連結、睇書、故事三張管理表用同一套，爹哋學一次就得。
   William 09-26：「超過廿幾個就眼花繚亂」——成因係每一條都攤開晒成個編輯格
   （25 條連結＝104 個輸入格），全部望落一模一樣，眼冇地方停。
   ⚠ 一定要擺頂層：三張表住喺三個唔同嘅 IIFE（6.19）。 */
/* 每張表一份（k：'hub'／'bk'／'story'）：搵緊乜字、揀咗邊科、打開緊邊條、故事每段睇到第幾篇。
   淨係記喺記憶體：閂咗個 app 再開，由頭睇晒成張表，唔會留住上次搵嘅字嚇你一跳。 */
function admState(k){
  const all = admState.s || (admState.s = {});
  return all[k] || (all[k] = {q:'', subj:'', open:'', more:{}});
}
function admFiltering(k){
  const s = admState(k);
  return !!(String(s.q || '').trim() || s.subj);
}
/* texts：拎嚟搵嘅字（標題、分類、網址、科目名……）。幾個字用空格分開＝全部都要有；唔理大細楷。 */
function admMatch(k, subj, texts){
  const s = admState(k);
  if(s.subj && s.subj !== subj) return false;
  const q = String(s.q || '').trim().toLowerCase();
  if(!q) return true;
  const hay = (texts || []).map(function(x){ return String(x == null ? '' : x); }).join('\n').toLowerCase();
  return q.split(/\s+/).every(function(w){ return hay.indexOf(w) >= 0; });
}
/* 摺埋邊幾組：逐部機記（localStorage）。key 例：hub|live|math、hub|live|math|加減數、story|sec|out。
   冇記錄就用 dflt（例如「封存」預設摺埋）。localStorage 用唔到（私人瀏覽）就照預設，唔會壞。 */
function admFolded(key, dflt){
  try{
    const m = JSON.parse(localStorage.getItem('adm_fold') || '{}');
    if(Object.prototype.hasOwnProperty.call(m, key)) return !!m[key];
  }catch(e){}
  return !!dflt;
}
function admSetFold(key, on){
  try{
    const m = JSON.parse(localStorage.getItem('adm_fold') || '{}');
    m[key] = !!on;
    localStorage.setItem('adm_fold', JSON.stringify(m));
  }catch(e){}
}
/* 搵字格 ＋ 科目 chip，擺喺張表正上面。
   ⚠ 個搵字格**只砌一次**：張表每改一個字都成張重畫，搵字格跟住重砌就會甩 focus，
     打一個字就要再撳一下先打得第二個。chip 同提示就每次重畫都跟返。
   subjs：[{k, name, color, n}]，淨係有嘢嘅科目；found：搵到幾多條；what：「連結」／「書」／「故事」。 */
function admBar(k, box, subjs, redraw, what, found){
  if(!box || !box.parentNode) return null;
  const s = admState(k);
  let bar = box.previousElementSibling;
  if(!bar || !bar.classList || !bar.classList.contains('admBar')){
    bar = document.createElement('div');
    bar.className = 'admBar';
    const row = document.createElement('div');
    row.className = 'admBarRow';
    const q = document.createElement('input');
    q.type = 'search'; q.className = 'admQ';
    q.placeholder = '🔎 搵' + what + '（' + (k === 'story' ? '標題、切入點、科目' : '標題、分類、網址') + '都得）';
    q.setAttribute('aria-label', '搵' + what);
    q.addEventListener('input', function(){ admState(k).q = q.value; redraw(); });
    row.appendChild(q);
    const clr = document.createElement('button');
    clr.type = 'button'; clr.className = 'btn admClr'; clr.textContent = '✕ 清除';
    clr.onclick = function(){ const t = admState(k); t.q = ''; t.subj = ''; q.value = ''; redraw(); };
    row.appendChild(clr);
    bar.appendChild(row);
    const chips = document.createElement('div');
    chips.className = 'admChips';
    bar.appendChild(chips);
    const note = document.createElement('p');
    note.className = 'admNote';
    bar.appendChild(note);
    /* ⚠ 搵字列同張表要包埋喺一個盒入面：sticky 只會喺佢個 parent 入面黐住。
       直接擺喺 modal 度，碌到下面「🖼 補圖」「🎓 學霸稿」嗰陣，本書架嘅搵字列仲會浮喺上面遮住（27a 截圖先見到）。 */
    const wrap = document.createElement('div');
    wrap.className = 'admWrap';
    box.parentNode.insertBefore(wrap, box);
    wrap.appendChild(bar);
    wrap.appendChild(box);
  }
  const q = bar.querySelector('.admQ');
  if(q && q.value !== s.q) q.value = s.q;
  const on = admFiltering(k);
  bar.querySelector('.admClr').style.display = on ? '' : 'none';
  const chips = bar.querySelector('.admChips');
  chips.innerHTML = '';
  const total = (subjs || []).reduce(function(a, x){ return a + (x.n | 0); }, 0);
  [{k:'', name:'全部', n:total}].concat(subjs || []).forEach(function(sj){
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'admChip' + ((s.subj || '') === sj.k ? ' on' : '');
    if(sj.color) b.style.setProperty('--chip', sj.color);
    b.textContent = sj.name + ' ' + (sj.n | 0);
    /* 再撳一次已經揀咗嗰科＝返去全部（唔使搵「全部」喺邊） */
    b.onclick = function(){ const t = admState(k); t.subj = (t.subj === sj.k) ? '' : sj.k; redraw(); };
    chips.appendChild(b);
  });
  bar.querySelector('.admNote').textContent = on
    ? ('篩選緊：搵到 ' + (found | 0) + ' 條。' + (k === 'story' ? '' :
       '拖 ⠿ 同 ↑↓ 暫停——次序要望住成張表先調得啱，撳「✕ 清除」先排位。'))
    : '';
  return bar;
}
/* 科目／分類個標題變成撳得：摺埋、打開，逐部機記。
   搵緊字嗰陣唔理摺埋——搵到嘅一定要見到，唔係佢以為搵唔到。回傳而家係咪摺埋。 */
function admFoldHead(h, k, key, n, redraw){
  const f = !admFiltering(k) && admFolded(key, false);
  h.classList.add('admFold');
  if(f) h.classList.add('folded');
  h.setAttribute('role', 'button');
  h.setAttribute('aria-expanded', f ? 'false' : 'true');
  h.tabIndex = 0;
  const a = document.createElement('span');
  a.className = 'admArr'; a.textContent = f ? '▸' : '▾';
  h.insertBefore(a, h.firstChild);
  const c = document.createElement('span');
  c.className = 'admCnt'; c.textContent = '（' + (n | 0) + '）';
  h.appendChild(c);
  const go = function(){ if(admFiltering(k)) return; admSetFold(key, !f); redraw(); };
  h.onclick = go;
  h.onkeydown = function(e){ if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); go(); } };
  return f;
}
/* 平時嗰一行：⠿（篩選緊就冇）＋ 標題 ＋ 灰色細字 ＋ ✎。撳成行（⠿ 除外）＝打開。
   cls：沿用每張表自己嘅 row class（hubRow／bkRow），拖拉嗰套先認得。 */
function admCompact(k, o, redraw){
  const row = document.createElement('div');
  row.className = o.cls + ' admC';
  row.dataset.id = o.id;
  if(o.grip && !admFiltering(k)){
    const g = document.createElement('span');
    g.className = o.grip; g.textContent = '⠿'; g.title = '拖我上下移動';
    row.appendChild(g);
  }
  const t = document.createElement('span');
  t.className = 'admT' + (o.title ? '' : ' none');
  t.textContent = o.title || '（冇標題）';
  row.appendChild(t);
  const s = document.createElement('span');
  s.className = 'admS' + (o.warn ? ' bad' : '');
  s.textContent = (o.warn ? '⚠ ' + o.warn + (o.sub ? ' · ' : '') : '') + (o.sub || '');
  row.appendChild(s);
  const e = document.createElement('button');
  e.type = 'button'; e.className = 'btn admEd'; e.textContent = '✎';
  e.setAttribute('aria-label', '改「' + (o.title || '冇標題') + '」');
  row.appendChild(e);
  const open = function(){ admState(k).open = o.id; redraw(); };
  row.onclick = function(ev){
    if(ev && ev.target && ev.target.classList && ev.target.classList.contains('hrGrip')) return;
    open();
  };
  return row;
}
/* 打開咗嗰條最頂加粒「▲ 收埋」。同一時間淨係開一條：開第二條，第一條自己收返。 */
function admShut(k, row, redraw){
  row.classList.add('admOpen');
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'btn admShut'; b.textContent = '▲ 收埋';
  b.onclick = function(ev){ if(ev) ev.stopPropagation(); admState(k).open = ''; redraw(); };
  row.insertBefore(b, row.firstChild);
  return row;
}
function bindColorPick(elId){
  const el=document.getElementById(elId);
  el.querySelectorAll('.cpBtn').forEach(b=>b.onclick=()=>{
    el.querySelectorAll('.cpBtn').forEach(x=>x.classList.remove('sel'));
    b.classList.add('sel');
  });
  return {
    get:()=>{ const s=el.querySelector('.sel'); return s? s.dataset.c : ''; },
    set:c=>{ el.querySelectorAll('.cpBtn').forEach(x=>x.classList.toggle('sel',x.dataset.c===(c||''))); }
  };
}
const evColorPick=bindColorPick('evColors');
const tplColorPick=bindColorPick('tplColors');

/* 追蹤目前 pending 嘅 confirmBox resolver。
   如果喺第一個 confirmBox 開緊嗰陣觸發第二個，
   會先將第一個 resolve 做 false，避免 Promise 永遠掛住（memory leak）。 */
let _pendingConfirmResolver = null;
function confirmBox(msg){
  return new Promise(res=>{
    /* 如果已經有 confirmBox 開緊，先解決佢（當成取消） */
    if(_pendingConfirmResolver){
      try{ _pendingConfirmResolver(false); }catch(e){}
      _pendingConfirmResolver = null;
    }
    _pendingConfirmResolver = res;
    document.getElementById('confirmMsg').textContent=msg;
    show('confirmModal');
    document.getElementById('cfYes').onclick=()=>{
      hide('confirmModal');
      _pendingConfirmResolver = null;
      res(true);
    };
    document.getElementById('cfNo').onclick=()=>{
      hide('confirmModal');
      _pendingConfirmResolver = null;
      res(false);
    };
  });
}
function bindPreview(btnId,taId,prevId){
  const btn=document.getElementById(btnId), ta=document.getElementById(taId), pv=document.getElementById(prevId);
  btn.onclick=()=>{
    const on = pv.style.display!=='block';
    pv.style.display = on? 'block':'none';
    ta.style.display = on? 'none':'block';
    btn.textContent = on? '返回編輯':'預覽排版';
    if(on) pv.innerHTML=mdToHtml(ta.value);
  };
  return ()=>{ pv.style.display='none'; ta.style.display='block'; btn.textContent='預覽排版'; };
}
const resetEvPrev=bindPreview('evPrevToggle','evSop','evSopPrev');
const resetTplPrev=bindPreview('tplPrevToggle','tplSop','tplSopPrev');

let editingEv=null;
/* ============================================================
   🧒 Charlotte 自己排時間表
   ------------------------------------------------------------
   點解要special處理：呢個係成個 app 第一次俾訪客直接寫入共用 state。
   之前所有訪客改動都要行 guestPending（提出 → 爹哋批准）。而家佢自己
   排嘅嘢唔使批准——目的係訓練佢自己編排，事事要批就冇咗個訓練意義。
   所以個安全網唔係「攔住佢」，係「圈死佢郁得邊啲」：
     · 佢淨係加得／改得／刪得 kid===true 嗰啲，爹哋嗰啲一律郁唔到；
     · 寫入只可以經 kidWrite() 呢一個窄口，其餘時間 save() 照舊全封鎖；
     · 過咗 48 鐘頭（唔屬於今日／尋日）嘅，改同刪都要行返 guestPending；
     · 爹哋有生殺大權：佢嗰啲，爹哋照改照刪。
   ============================================================ */
const KID_MAX_PER_DAY = 10;      /* 一日最多自己排幾多格 */
const KID_MAX_AHEAD   = 14;      /* 最多排到幾多日之後 */
const KID_DUR_CHOICES = [15, 30, 45, 60];
const KID_DUR_DEFAULT = 30;      /* 佢唔揀時長就當半個鐘 */
const KID_MIN_MIN     = 5;       /* 最短排幾多分鐘。同個鐘嘅五分一格對齊 */
const KID_POINT_MAX   = 20;      /* 一日最多打幾多次卡（同排時間表嗰 10 格分開計）*/
const KID_OPEN_END_MIN = 30;     /* 冇寫幾點完嘅格，當佢佔住半個鐘（見 kidWin） */

/* 個 keyword 由爹哋張關鍵字表攞，唔寫死——噉先跟到佢自己嘅拼法同大細楷。
   搵唔到就退返 'Charlotte'。 */
function kidKw(){
  try{
    const hit = (kwList()||[]).map(function(x){ return String((x&&x.kw)||'').trim(); })
      .filter(Boolean)
      .filter(function(k){ return k.toLowerCase().indexOf('charlotte') >= 0; })[0];
    if(hit) return hit;
  }catch(e){}
  return 'Charlotte';
}
function kidHasKw(title){
  return String(title||'').toLowerCase().indexOf(kidKw().toLowerCase()) >= 0;
}
function kidTitle(what){
  const w = String(what||'').trim();
  return kidHasKw(w) ? w : (kidKw() + ' ' + w);
}
/* ---------- 🗑 刪咗嘅嘢先落垃圾桶 ----------
   佢錯手刪咗一格，本來係攞唔返嘅。而家刪之前影低一份，
   留最近 40 件同最近 30 日。
   ⚠ 擺喺主 state：一件事約 200 bytes，40 件＝ 8KB，
     細過一張相好多，唔值得為咗佢另開一個節點同一套匯出。 */
const TRASH_MAX = 40, TRASH_DAYS = 30;
function evTrash(ev, by){
  try{
    if(!ev || !ev.id) return;
    if(!Array.isArray(state.trash)) state.trash = [];
    state.trash.unshift({ev:JSON.parse(JSON.stringify(ev)), at:nowISO(), by:(by || 'dad')});
    const cut = new Date(); cut.setDate(cut.getDate() - TRASH_DAYS);
    const cutS = fmtDate(cut);
    state.trash = state.trash
      .filter(function(x){ return x && x.ev && String(x.at || '').slice(0, 10) >= cutS; })
      .slice(0, TRASH_MAX);
  }catch(e){
    /* ⚠ 呢個 catch 匿咗一個大 bug 好耐：nowISO 攞唔到 → 成句 unshift 冇行過
       → 垃圾桶一件嘢都收唔到，而畫面上完全睇唔出。數低佢。 */
    SCOPE_FAIL.evTrash = (SCOPE_FAIL.evTrash || 0) + 1;
    console.warn('evTrash', e);
  }
}
/* 寫記錄失敗，唔可以拖冧佢做緊嗰件事——但亦都唔可以當冇事：
   北極星 6 話佢做過乜爹哋一定睇得到，一條記錄唔見咗就係破咗呢一條。
   所以：唔准 throw 出去，但要數低，喺「🩺 自我檢查」度出返。 */
const SCOPE_FAIL = {};
function kidLog(){
  try{
    const f = (typeof logPush === 'function') ? logPush
            : ((typeof window !== 'undefined' && typeof window.logPush === 'function')
                ? window.logPush : null);
    if(!f){ SCOPE_FAIL.logPush = (SCOPE_FAIL.logPush || 0) + 1; return; }
    return f.apply(null, arguments);
  }catch(e){
    SCOPE_FAIL.logPush = (SCOPE_FAIL.logPush || 0) + 1;
    console.warn('kidLog', e);
  }
}
function kidIsMine(ev){ return !!(ev && ev.kid === true); }

/* ---------- 由 id 攞返「而家真係喺 state 入面」嗰件事 ----------
   ⚠ 呢個 helper 係為咗一個真出過事嘅 bug：

   Firebase 個 dbRef.on('value') 回音一到，就會行 `state = sanitizeState(data)`
   ——**成個 state 連每一件 event 都會換成新 object**。
   但 kidEditing 揸住嘅係開個 modal 嗰刻嗰件事嘅 reference。
   回音一到，佢就變成一件已經唔喺 state.events 入面嘅孤兒。

   之後 Object.assign(kidEditing, …) 改嘅係嗰件孤兒，save() 上傳嘅
   係 state（入面嗰件仲係舊值）。結果：
     · 冇報錯、toast 仲要話「✓ 改好喇」
     · refresh 之後變返舊嗰個位
     · Data Log 一個字都冇（本來就冇記）

   點解偏偏係「加咗一格，跟住即刻改」最中招：佢自己嗰下「加」已經
   save 咗一次，個回音大約一秒後返到——啱啱好落喺佢開住個改嘢視窗嗰段時間。

   所以：所有寫入之前，一律行 kidLive() 攞返實物。 */
function kidLive(ev){
  if(!ev || !ev.id) return null;
  const all = (state && state.events) || [];
  for(let i = 0; i < all.length; i++){
    if(all[i] && all[i].id === ev.id) return all[i];
  }
  return null;
}

/* 唯一嘅寫入窄口。用 try/finally，掟錯都一定閂返——一個冇閂返嘅旗
   就等於訪客模式由嗰刻起完全冇咗封鎖。 */
let kidWriteOn = false;
function kidWrite(fn){
  kidWriteOn = true;
  try{ return fn(); }
  finally{ kidWriteOn = false; }
}

/* 一格佔住嘅時段。冇填「指定完結時間」嗰啲，computeEnd() 會攞下一件事
   嘅開始時間；當日最後一件就會變成 23:59，即係佢一格就霸晒成晚，
   Charlotte 之後乜都加唔到。所以：計到 23:59 而又冇明確完結時間，
   當佢佔住 KID_OPEN_END_MIN 分鐘。佢自己排嘅格一律有明確時長。 */
function kidWin(ev, dayAll){
  const st = ev.start.slice(11);
  let en = ev.endOverride || computeEnd(ev, dayAll);
  if(!ev.endOverride && en === '23:59'){
    const m = Math.min(23*60+59, minutes(st) + KID_OPEN_END_MIN);
    en = pad(Math.floor(m/60)) + ':' + pad(m%60);
  }
  return [st, en];
}
function kidOverlap(aSt, aEn, bSt, bEn){ return aSt < bEn && bSt < aEn; }

/* 撞唔撞。只同「標題含 Charlotte」嗰啲比——爹哋排嘅「Charlotte 返學」
   一樣算，因為嗰格都係佢嘅時間。 */
function kidClash(dateStr, st, en, selfId){
  const all = eventsOnAll(dateStr).filter(function(e){ return !e.kidPoint; });
  for(let i = 0; i < all.length; i++){
    const ev = all[i];
    if(!ev || ev.id === selfId) continue;
    if(!kidHasKw(ev.title)) continue;
    const w = kidWin(ev, all);
    if(kidOverlap(st, en, w[0], w[1])) return {ev:ev, from:w[0], to:w[1]};
  }
  return null;
}
/* 佢揀嗰個「開始時間」本身係咪已經喺另一件事入面。
   呢個同「尾巴過咗界」係兩件完全唔同嘅事，一定要分開：
     · 開始時間撞咗 ＝ 嗰一刻佢真係有第二樣嘢做緊，冇得救；
     · 淨係尾巴過咗界 ＝ 佢嗰一刻係得閒嘅，只不過做唔夠佢揀嗰個鐘數。
   以前兩種一律當「撞咗」擋返，於是 8:20 想食早餐、8:30 要出門口游水，
   佢就完全加唔到——但佢嗰十分鐘係真係喺度食緊早餐。 */
function kidStartBusy(dateStr, st, selfId){
  const all = eventsOnAll(dateStr).filter(function(e){ return !e.kidPoint; });
  for(let i = 0; i < all.length; i++){
    const ev = all[i];
    if(!ev || ev.id === selfId) continue;
    if(!kidHasKw(ev.title)) continue;
    const w = kidWin(ev, all);
    if(st >= w[0] && st < w[1]) return {ev:ev, from:w[0], to:w[1]};
  }
  return null;
}
/* 由 st 起計，去到下一件 Charlotte 嘅嘢開始為止，仲有幾多位。 */
function kidRoom(dateStr, st, selfId){
  const all = eventsOnAll(dateStr).filter(function(e){ return !e.kidPoint; });
  let nx = null;
  for(let i = 0; i < all.length; i++){
    const ev = all[i];
    if(!ev || ev.id === selfId) continue;
    if(!kidHasKw(ev.title)) continue;
    const w = kidWin(ev, all);
    if(w[0] > st && (!nx || w[0] < nx.at)) nx = {at:w[0], title:ev.title};
  }
  return {room: (nx ? minutes(nx.at) : (23*60+59)) - minutes(st), next: nx};
}
/* 佢揀咗做 want 分鐘，實際排得幾多。爹哋原話：「如果唔夠時間，其實應該盡量
   唔好卡佢」——所以呢度唔擋，係自動收短，然後照實話返佢知收短咗同點解。 */
function kidFitDur(dateStr, st, want, selfId){
  const busy = kidStartBusy(dateStr, st, selfId);
  if(busy) return {mins:0, why:'busy', busy:busy};
  const r = kidRoom(dateStr, st, selfId);
  if(r.room < KID_MIN_MIN) return {mins:0, why:'tight', room:r.room, next:r.next};
  return {mins: Math.min(want, r.room), why:'', fitted: want > r.room, room:r.room, next:r.next};
}
function kidCountOn(dateStr){
  /* 排時間表嗰 10 格唔計打卡——兩樣嘢唔應該爭同一個額度。 */
  return (state.events||[]).filter(function(e){
    return e && e.kid === true && !e.kidPoint &&
           typeof e.start === 'string' && e.start.slice(0,10) === dateStr;
  }).length;
}
function kidPointCountOn(dateStr){
  return (state.events||[]).filter(function(e){
    return e && e.kidPoint === true &&
           typeof e.start === 'string' && e.start.slice(0,10) === dateStr;
  }).length;
}

/* ============================================================
   📍 打卡：「我而家做緊乜」
   ------------------------------------------------------------
   點解要有：爹哋排咗「Charlotte 做功課 9:00–10:00」，佢喺中間根本
   declare 唔到任何嘢——連如實講返自己而家做緊乜都唔得。
   點解係「一個時間點」而唔係「一段時間」：
     一段時間 ＝ 佢要宣佈「我做完咗」，然後個 app 照住呢個宣佈改張表。
       嗰個係一個六歲人核實唔到、而且有誘因講大話（早啲講完就攞返時間玩）
       嘅判斷，唔應該由部機接。
     一個時間點 ＝ 純粹一條紀錄：9:23 佢話佢做緊乜。
       唔改張表、唔攞走任何時間、唔放寬任何嘢，所以冇誘因，亦冇風險。
   換返嚟嘅係：佢嘅主動性有地方擺，而爹哋多咗一條而家完全冇嘅時間線——
   佢喺你排嗰格入面實際做過乜。
   ============================================================ */
function kidPointAdd(what){
  const w = String(what || '').trim();
  if(!w) return {ok:false, msg:'仲未寫低你做緊乜。'};
  const d = new Date();
  const date = fmtDate(d), time = pad(d.getHours()) + ':' + pad(d.getMinutes());
  if(kidPointCountOn(date) >= KID_POINT_MAX)
    return {ok:false, msg:'今日已經打咗 ' + KID_POINT_MAX + ' 次卡喇，夠晒喇。'};
  const start = date + 'T' + time;
  kidWrite(function(){
    state.events.push({
      id:uid(), title:kidTitle(w), start:start,
      endOverride:time,            /* 同開始時間一樣＝零長度，永遠唔會當佢係一格 */
      sop:'', color:'', templateId:null,
      planned:false, done:false, hwSlot:false,
      kid:true, kidPoint:true, kidAt:Date.now()
    });
    save();
  });
  return {ok:true, time:time, title:kidTitle(w)};
}
/* 尋日或者之後 = 自由改自由刪；前日或者更早 = 要爹哋批。
   ⚠️ 舊寫法係 (dateStr === today || dateStr === yest)，即係聽日、下星期嗰啲
      將來嘅格都會當成「太舊」而要爹哋批——佢啱啱先自己排咗落去，跟住想改
      就要等批准，完全講唔通。爹哋原話講嘅係「再早啲」，管嘅係過去，唔係將來。 */
function kidFreshEnough(dateStr){
  const d = new Date(); d.setDate(d.getDate() - 1);
  return String(dateStr||'') >= fmtDate(d);
}
function kidAddMin(hhmm, mins){
  const m = Math.min(23*60+59, minutes(hhmm) + mins);
  return pad(Math.floor(m/60)) + ':' + pad(m%60);
}

/* ---------- 視窗 ---------- */
/* kidDur === null ＝ 佢特登唔揀，當 KID_DUR_DEFAULT。
   唔用 0 或者 undefined 做「冇揀」，因為嗰兩個同「未初始化」分唔開。 */
let kidEditing = null, kidDur = null;
/* 佢喺 AI 排程度見到張功課清單，但排時間表嗰陣就要自己打返個名——
   打錯少少就同功課對唔返，個格亦都唔會當係做功課時段。
   所以直接俾佢喺呢度揀。認做功課時段係靠 hwSlot 呢個明確旗（isHwSlot 首先睇佢），
   唔係靠標題格式，所以夾埋個 Charlotte keyword 都唔會撞。 */
let kidHwPick = null;
/* 由「課後功課」張卡撳「🗓 排時間」入嚟：開排程視窗，順手揀定咗嗰份功課。 */
function kidOpenForHw(o){
  if(!o) return;
  kidOpen(null);
  kidHwPick = {key:o.key, label:o.label};
  const w = document.getElementById('kidEvWhat');
  if(w) w.value = '做功課：' + o.label;
  /* 有死線就跳去死線嗰日，慳返佢揀——但唔准跳去過咗嘅日子。 */
  const dEl = document.getElementById('kidEvDate');
  if(dEl && o.due && o.due >= fmtDate(new Date()) && o.due <= dEl.max) dEl.value = o.due;
  kidHwChips(); kidChips();
  const bad = kidCheck(); if(bad && !bad.quiet) kidWarn(bad.msg); else kidWarnOff();
}
function kidWd(ds){
  const d = new Date(String(ds) + 'T00:00');
  return isNaN(d) ? '' : ['日','一','二','三','四','五','六'][d.getDay()];
}
function kidHwChips(){
  const wrap = document.getElementById('kidHwWrap'), box = document.getElementById('kidHwChips');
  if(!wrap || !box) return;
  /* ⚠️ 呢度以前係「攞唔到就靜靜雞收埋成塊嘢」。結果佢見到嘅同「今日冇功課」
     一模一樣，冇人知道其實係壞咗定係真係冇嘢——查咗成輪先知係邊個原因。
     而家分三種狀態，逐種寫出嚟：真係冇、攞唔到（連錯誤一齊寫）、有。 */
  let list = null, err = '';
  try{
    const fn = (typeof pendingHomework === 'function') ? pendingHomework
             : (typeof window !== 'undefined' ? window.pendingHomework : null);
    if(typeof fn !== 'function') throw new Error('搵唔到 pendingHomework()');
    list = fn() || [];
  }catch(e){ err = String((e && e.message) || e); console.warn('攞唔到功課清單', e); }
  wrap.style.display = '';
  box.innerHTML = '';
  const note = document.getElementById('kidHwNote');
  if(err){
    if(note){ note.textContent = '⚠ 攞唔到功課清單（' + err + '）。撳「🩺 機器自我檢查」睇下。'; note.className = 'subnote hwBad'; }
    return;
  }
  if(!list.length){
    if(note){ note.textContent = '而家冇未做完嘅功課——所以呢度冇嘢好揀。'; note.className = 'subnote'; }
    return;
  }
  /* ⚠ 本來係一排掣（最多 8 粒）。功課多過幾樣嗰陣，成塊嘢好嘈，
     而且 8 粒之後嘅根本揀唔到——即係「揀一份功課」呢件事有時做唔到。
     改咗做一個 dropdown：一行、揀得晒、揀咗仲睇得返揀咗邊份。
     上面嗰句 note 要寫到明點用——一個未見過 dropdown 嘅細路，
     淨係見到一格灰色嘢，係唔會知要撳落去嘅。 */
  if(note){
    note.textContent = '又或者由下面度揀一份功課（撳一下彈開，揀完會自動填好）：';
    note.className = 'subnote';
  }
  /* ⚠ 本來係一個 <select>。原生 select 打開之後嗰個清單係作業系統畫嘅，
     我哋掂唔到，所以**冇可能喺每個 option 隔籬擺粒喇叭**。
     而佢讀唔曬啲功課名——冇喇叭就等於揀唔到。
     所以改返做自己畫嘅一個摺埋清單：摺埋嗰陣同 dropdown 一樣咁細，
     撳開就係一行一份，每行右邊一粒喇叭，撳粒喇叭唔會順手揀咗佢。 */
  const det = document.createElement('details');
  det.className = 'hwPick';
  if(kidHwPick) det.open = false;
  const sm = document.createElement('summary');
  sm.textContent = kidHwPick
    ? ('▾ 揀咗：' + kidHwPick.label + '（撳我換第二份）')
    : ('▾ 撳我揀一份功課（' + list.length + ' 份未做完）');
  det.appendChild(sm);
  const ul = document.createElement('div');
  ul.className = 'hwPickList';
  list.forEach(function(o){
    const row = document.createElement('div');
    row.className = 'hwPickRow' + (o.overdue ? ' over' : '') +
                    (kidHwPick && kidHwPick.key === o.key ? ' on' : '');
    const t = document.createElement('span');
    t.className = 'hwPickT';
    t.appendChild(document.createTextNode((o.overdue ? '⚠ ' : '') + o.label));
    if(o.due){
      const s = document.createElement('span');
      s.className = 'hwPickD';
      s.textContent = (o.overdue ? '過咗期　' : '') + o.due + ' 之前要做完';
      t.appendChild(s);
    }
    row.appendChild(t);
    row.appendChild(mkSpkBtn(function(){
      return o.label + (o.overdue ? '。呢份過咗期喇。' : (o.due ? '。' + o.due + ' 之前要做完。' : ''));
    }, o.label, 'uSpk'));
    row.onclick = function(){
      kidHwPick = {key:o.key, label:o.label};
      document.getElementById('kidEvWhat').value = '做功課：' + o.label;
      kidHwChips(); kidChips();
      const bad = kidCheck(); if(bad && !bad.quiet) kidWarn(bad.msg); else kidWarnOff();
    };
    ul.appendChild(row);
  });
  det.appendChild(ul);
  box.appendChild(det);
  if(kidHwPick){
    const clr = document.createElement('button');
    clr.type = 'button'; clr.className = 'hwClr'; clr.textContent = '✕ 唔揀住';
    clr.onclick = function(){
      kidHwPick = null;
      const w = document.getElementById('kidEvWhat');
      if(w && w.value.indexOf('做功課：') === 0) w.value = '';
      kidHwChips(); kidChips();
    };
    box.appendChild(clr);
  }
}
function kidDurMin(){ return kidDur == null ? KID_DUR_DEFAULT : kidDur; }

/* ============================================================
   🕐 圓鐘（教具）
   ------------------------------------------------------------
   佢學校而家教緊時針分針，所以呢度唔係「揀個時間」咁簡單，
   係要佢見到數字同兩支針係同一件事。兩邊互通：
     · 撳上下箭嘴改數字 → 兩支針即刻郁
     · 拖支針 → 上面個數字即刻跳
   刻意做嘅幾件事：
     · 短針唔係只指住整點——9:30 嗰陣佢要停喺 9 同 10 中間，
       因為真鐘就係咁，而呢個正正係細路最易讀錯嗰個位；
     · 分針拖嘅時候鎖死喺 5 分一格（即係啱啱好指住 1 至 12 嗰啲數字），
       等佢建立到「指住 3 ＝ 15 分」呢個對應；
     · 早上／下午係另一個掣，唔會因為拖過咗 12 就自己跳——
       自己跳嘅話佢永遠唔會知道發生咗咩事。
   ============================================================ */
const KID_CK = 132;                       /* SVG viewBox 半邊長 */
let kidH12 = 9, kidMin = 0, kidPM = false, kidDragHand = '';
function kidTime24(){
  let h = kidH12 % 12; if(kidPM) h += 12;
  return pad(h) + ':' + pad(kidMin);
}
function kidSetFrom24(hhmm){
  const h = parseInt(String(hhmm).slice(0,2), 10) || 0;
  const m = parseInt(String(hhmm).slice(3,5), 10) || 0;
  kidPM = h >= 12; kidH12 = (h % 12) || 12; kidMin = m;
}
function kidTxt12(hhmm){
  const h = parseInt(String(hhmm).slice(0,2), 10) || 0;
  const m = parseInt(String(hhmm).slice(3,5), 10) || 0;
  return ((h % 12) || 12) + ':' + pad(m) + '　' + (h >= 12 ? '下午' : '早上');
}
/* 鐘面（刻度＋數字）兩處要用：揀時間嗰個、同睇實時嗰個。
   特登抽出嚟做一個 function——兩份鐘面 code 就係兩個會行開嘅版本，
   改一次面就要記住改兩處，而遲早會漏。支針嘅 id 由呼叫者俾，
   冇俾 idS 就唔畫秒針（揀時間嗰個唔需要秒）。 */
function kidClockSVG(idH, idM, idS){
  const R = KID_CK, C = R, face = R - 10;
  let g = '';
  for(let i = 0; i < 60; i++){                       /* 刻度：五分一格粗啲 */
    const a = i * 6 * Math.PI / 180, big = (i % 5 === 0);
    const r1 = face - (big ? 13 : 6), r2 = face - 1;
    g += '<line x1="' + (C + r1*Math.sin(a)).toFixed(1) + '" y1="' + (C - r1*Math.cos(a)).toFixed(1) +
         '" x2="' + (C + r2*Math.sin(a)).toFixed(1) + '" y2="' + (C - r2*Math.cos(a)).toFixed(1) +
         '" stroke="var(--line)" stroke-width="' + (big ? 3 : 1.4) + '" stroke-linecap="round"/>';
  }
  for(let n = 1; n <= 12; n++){                      /* 1–12 同埋外圈嘅分鐘數 */
    const a = n * 30 * Math.PI / 180, rr = face - 30;
    g += '<text x="' + (C + rr*Math.sin(a)).toFixed(1) + '" y="' + (C - rr*Math.cos(a) + 7).toFixed(1) +
         '" text-anchor="middle" font-size="20" font-weight="700" fill="var(--ink)">' + n + '</text>';
    const r2 = face - 52;
    g += '<text x="' + (C + r2*Math.sin(a)).toFixed(1) + '" y="' + (C - r2*Math.cos(a) + 4).toFixed(1) +
         '" text-anchor="middle" font-size="10" fill="var(--q-amber)">' + (n*5 === 60 ? 0 : n*5) + '</text>';
  }
  return '<svg viewBox="0 0 ' + (R*2) + ' ' + (R*2) + '" width="' + (R*2) + '" role="img" aria-label="圓形時鐘">' +
      '<circle cx="' + C + '" cy="' + C + '" r="' + face + '" fill="var(--bg)" stroke="var(--line)" stroke-width="2"/>' +
      g +
      '<line id="' + idH + '" stroke="var(--accent)" stroke-width="9" stroke-linecap="round"/>' +
      '<line id="' + idM + '" stroke="var(--q-amber)" stroke-width="6" stroke-linecap="round"/>' +
      (idS ? '<line id="' + idS + '" stroke="var(--overdue)" stroke-width="2.5" stroke-linecap="round"/>' : '') +
      '<circle cx="' + C + '" cy="' + C + '" r="7" fill="var(--ink)"/>' +
      (idS ? '<circle cx="' + C + '" cy="' + C + '" r="3.5" fill="var(--overdue)"/>' : '') +
    '</svg>';
}
/* 一支針指去邊。tail＝尾巴長度（秒針有尾先似真鐘）。 */
function kidHandSet(id, ang, len, tail){
  const el2 = document.getElementById(id); if(!el2) return;
  const C = KID_CK, a = ang * Math.PI / 180, t = (tail == null ? 14 : tail);
  el2.setAttribute('x1', C - t*Math.sin(a));  el2.setAttribute('y1', C + t*Math.cos(a));
  el2.setAttribute('x2', C + len*Math.sin(a)); el2.setAttribute('y2', C - len*Math.cos(a));
}
function kidClockBuild(){
  const box = document.getElementById('kidClockBox'); if(!box) return;
  const R = KID_CK, C = R;
  box.innerHTML = kidClockSVG('kidHandH', 'kidHandM', '');
  const svg = box.querySelector('svg');
  const pt = function(e){
    const r = svg.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width  * (R*2) - C;
    const y = (e.clientY - r.top ) / r.height * (R*2) - C;
    return {ang:(Math.atan2(x, -y) * 180 / Math.PI + 360) % 360, d:Math.sqrt(x*x + y*y)};
  };
  const angDiff = function(a, b){ const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
  const grab = function(e){
    const p = pt(e);
    if(p.d < 12) return;                             /* 撳正中心唔算 */
    /* 邊支針近就拖邊支。純靠距離分唔到（兩支針都由中心出發），所以比角度。 */
    const ah = ((kidH12 % 12) * 30 + kidMin * 0.5) % 360, am = kidMin * 6;
    kidDragHand = (angDiff(p.ang, ah) <= angDiff(p.ang, am)) ? 'h' : 'm';
    move(e);
  };
  const move = function(e){
    if(!kidDragHand) return;
    e.preventDefault();
    const p = pt(e);
    if(kidDragHand === 'm'){ kidMin = (Math.round(p.ang / 30) * 5) % 60; }
    else { kidH12 = (Math.round(p.ang / 30) % 12) || 12; }
    kidClockDraw(); kidAfterTime();
  };
  const drop = function(){ kidDragHand = ''; };
  svg.addEventListener('pointerdown', function(e){ grab(e); svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerup', drop);
  svg.addEventListener('pointercancel', drop);
}
function kidClockDraw(){
  /* 短針要跟埋分鐘行（9:30 停喺 9 同 10 中間）——呢個係佢學校教緊嗰個重點 */
  kidHandSet('kidHandH', ((kidH12 % 12) * 30 + kidMin * 0.5) % 360, KID_CK - 72);
  kidHandSet('kidHandM', kidMin * 6, KID_CK - 34);
  const hn = document.getElementById('kidHNum'), mn = document.getElementById('kidMNum'),
        ap = document.getElementById('kidApTxt');
  if(hn) hn.textContent = kidH12;
  if(mn) mn.textContent = pad(kidMin);
  if(ap) ap.textContent = kidPM ? '下午 PM' : '早上 AM';
}
/* 時間一郁就重畫上下晝掣、更新「由幾點做到幾點」、再驗一次撞唔撞 */
function kidAfterTime(){
  kidChips();
  const bad = kidCheck();
  if(bad && !bad.quiet) kidWarn(bad.msg); else kidWarnOff();
}
function kidStep(what, delta){
  if(what === 'h'){ kidH12 = ((kidH12 - 1 + delta + 12) % 12) + 1; }
  else{
    const m = kidMin + delta * 5;
    kidMin = ((m % 60) + 60) % 60;
  }
  kidClockDraw(); kidAfterTime();
}

/* ============================================================
   🕐 睇時鐘（實時）
   ------------------------------------------------------------
   純粹俾佢睇而家幾點，唔改到任何嘢。同揀時間嗰個鐘共用同一個鐘面
   （kidClockSVG），所以佢喺兩處見到嘅刻度、數字、顏色完全一樣——
   唔係嘅話佢就要重新認一次個面。
   秒針係一秒一格咁跳，唔係順滑咁掃：佢學緊「一秒一秒」呢件事，
   跳格先數得到。
   ⚠ 個 timer 一定要閂返。一個冇閂嘅 setInterval 喺 iPad 度會一路
     食電、一路寫 DOM，而且畫面上完全睇唔出。所以除咗閂窗嗰刻清，
     每一 tick 自己再驗多次個窗仲喺唔喺度，唔喺就自己了斷。
   ============================================================ */
let kidNowTimer = null, kidNowLastSec = -1;
/* 唔郁咗好耐就閂——純粹衛生，處理「開咗個鐘就走咗去食飯，部 iPad 開足成個下晝」。
   ⚠ 特登唔用「開咗 N 秒就閂」：佢學緊讀鐘，讀一次要停低諗、數返轉頭、出聲讀，
     慢嗰個先係做得認真嗰個。硬閂會喺佢諗到一半嗰陣咬到佢，即係專門懲罰細心。
     佢一撳、一掂、一望（郁下部機）就重新計。
   ⚠ 亦都唔准無聲無息消失：最後 10 秒要出聲，而且要有粒「睇多陣」。
     一個自己唔見咗而佢唔知點解嘅畫面，同呃佢係同一族。 */
const KID_NOW_IDLE_MS = 5 * 60 * 1000;
const KID_NOW_WARN_MS = 10 * 1000;
let kidNowOpenAt = 0, kidNowTouchAt = 0;

/* 接返佢自己嘅時間表：個鐘由「望住會發呆嘅嘢」變成「話你知跟住點嘅嘢」。
   順便教埋時距——讀完鐘之後就係算「仲有幾耐」。 */
function kidNowNextTxt(d){
  const cur = pad(d.getHours()) + ':' + pad(d.getMinutes());
  let all = [];
  try{ all = eventsOnAll(fmtDate(d)) || []; }catch(e){ return ''; }
  let now = null, nxt = null;
  for(let i = 0; i < all.length; i++){
    const ev = all[i], st = ev.start.slice(11);
    const en = ev.endOverride || computeEnd(ev, all);
    if(st <= cur && cur < en){ now = ev; }
    if(st > cur && (!nxt || st < nxt.start.slice(11))){ nxt = ev; }
  }
  let h = '';
  if(now) h += '你嘅時間表寫住：<b>' + esc(now.title) + '</b>';
  else    h += '<span class="none">你嘅時間表而家冇特別安排。</span>';
  if(nxt){
    const gap = minutes(nxt.start.slice(11)) - minutes(cur);
    const gt  = gap >= 60
      ? (Math.floor(gap/60) + ' 個鐘' + (gap%60 ? ' ' + (gap%60) + ' 分鐘' : ''))
      : (gap + ' 分鐘');
    h += '<br>仲有 <b>' + gt + '</b> 就到 <b>' + esc(nxt.title) + '</b>（' +
         kidTxt12(nxt.start.slice(11)).replace('　', ' ') + '）';
  }else{
    h += '<br><span class="none">今日之後冇嘢排喇。</span>';
  }
  return h;
}
function kidNowTick(force){
  const box = document.getElementById('kidNowModal');
  if(!box || !box.classList.contains('show')){ kidNowStop(); return; }   /* 自我了斷 */
  const d = new Date(), sec = d.getSeconds();
  if(!force && sec === kidNowLastSec) return;      /* 同一秒唔使重畫 */
  kidNowLastSec = sec;
  const h = d.getHours(), m = d.getMinutes();
  kidHandSet('kidNowH', ((h % 12) * 30 + m * 0.5 + sec / 120) % 360, KID_CK - 72);
  kidHandSet('kidNowM', (m * 6 + sec * 0.1) % 360, KID_CK - 34);
  kidHandSet('kidNowS', sec * 6, KID_CK - 22, 26);
  const hhmm = pad(h) + ':' + pad(m);
  const dg = document.getElementById('kidNowDigi'), ap = document.getElementById('kidNowAp');
  if(dg) dg.textContent = ((h % 12) || 12) + ':' + pad(m);   /* 電子鐘唔顯示秒 */
  if(ap) ap.textContent = (h >= 12 ? '下午 PM' : '早上 AM');
  if(dg) dg.setAttribute('aria-label', kidTxt12(hhmm));
  /* 接續行：一分鐘更新一次就夠（秒數唔影響「仲有幾多分鐘」）。 */
  const nb = document.getElementById('kidNowNext');
  if(nb && (force || sec === 0)) nb.innerHTML = kidNowNextTxt(d);
  /* 唔郁計時 */
  const idle = Date.now() - kidNowTouchAt, left = KID_NOW_IDLE_MS - idle;
  const ib = document.getElementById('kidNowIdle');
  if(ib){
    if(left <= 0){ kidNowCloseNow('idle'); return; }
    if(left <= KID_NOW_WARN_MS){
      ib.style.display = '';
      ib.innerHTML = '<span>仲有 ' + Math.ceil(left/1000) + ' 秒就會自己閂返</span>';
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = '睇多陣';
      b.onclick = function(e){ e.stopPropagation(); kidNowTouch(); };
      ib.appendChild(b);
    }else if(ib.style.display !== 'none'){
      ib.style.display = 'none'; ib.innerHTML = '';
    }
  }
}
/* 俾 TTS 讀嗰段字要另外砌，唔可以攞 innerHTML 去讀：
   入面有 <b>、<br>、<span>，讀出嚟會變晒亂碼。
   而且讀出嚟同睇落去嘅寫法唔同——「9:30 早上」睇得明，讀出嚟要係「早上九點三十分」。 */
function kidNowSayTxt(d){
  const cur = pad(d.getHours()) + ':' + pad(d.getMinutes());
  let all = [];
  try{ all = eventsOnAll(fmtDate(d)) || []; }catch(e){ all = []; }
  let now = null, nxt = null;
  for(let i = 0; i < all.length; i++){
    const ev = all[i], st = ev.start.slice(11);
    const en = ev.endOverride || computeEnd(ev, all);
    if(st <= cur && cur < en) now = ev;
    if(st > cur && (!nxt || st < nxt.start.slice(11))) nxt = ev;
  }
  const say12 = sayHHMM;          /* 抽咗去頂層，行事曆嗰粒喇叭都用同一套讀法 */
  const bits = ['而家係' + say12(cur) + '。'];
  bits.push(now ? ('你嘅時間表寫住：' + now.title + '。') : '你嘅時間表而家冇特別安排。');
  if(nxt){
    const gap = minutes(nxt.start.slice(11)) - minutes(cur);
    const gt = gap >= 60
      ? (Math.floor(gap/60) + '個鐘' + (gap%60 ? (gap%60) + '分鐘' : ''))
      : (gap + '分鐘');
    bits.push('仲有' + gt + '就到' + nxt.title + '，' + say12(nxt.start.slice(11)) + '開始。');
  }else{
    bits.push('今日之後冇嘢排喇。');
  }
  return bits.join('');
}
function kidNowTouch(){
  kidNowTouchAt = Date.now();
  const ib = document.getElementById('kidNowIdle');
  if(ib){ ib.style.display = 'none'; ib.innerHTML = ''; }
}
function kidNowStop(){
  if(kidNowTimer){ clearInterval(kidNowTimer); kidNowTimer = null; }
  kidNowLastSec = -1;
}
function kidNowOpen(){
  const box = document.getElementById('kidNowClockBox');
  if(box) box.innerHTML = kidClockSVG('kidNowH', 'kidNowM', 'kidNowS');
  show('kidNowModal');
  kidNowStop();
  kidNowOpenAt = Date.now(); kidNowTouch();
  kidNowTick(true);
  /* 250 毫秒行一次、只喺秒數變咗先重畫：咁樣支秒針最遲慢四分一秒就跳，
     肉眼對唔到出嚟，但又唔使好似每秒一次咁同系統嘅秒邊界漂開。 */
  kidNowTimer = setInterval(function(){ kidNowTick(false); }, 250);
}
/* 每次開／閂都記低望咗幾耐。點解要記：你問「佢會唔會望住個鐘發呆」——
   我估唔到，你都係估。行一個星期就有真數：平均三十秒＝冇事；平均八分鐘＝
   要落限制；一日開十二次每次十五秒＝嗰個係重複確認，唔係發呆，要處理嘅
   係另一件事。冇呢啲數，個「幾多分鐘」就係憑空作出嚟。 */
function kidNowCloseNow(why){
  const secs = kidNowOpenAt ? Math.round((Date.now() - kidNowOpenAt) / 1000) : 0;
  kidNowStop(); hide('kidNowModal');
  /* 閂咗個窗把聲仲喺度讀，佢會唔知邊度出聲。 */
  try{ if(typeof ttsStop === 'function') ttsStop(); }catch(e){}
  const ib = document.getElementById('kidNowIdle');
  if(ib){ ib.style.display = 'none'; ib.innerHTML = ''; }
  if(kidNowOpenAt && secs >= 0){
    try{
      kidLog('feedback',
        'Charlotte 睇咗個時鐘 ' + secs + ' 秒（' +
        (why === 'idle' ? '冇郁自動閂' : why === 'esc' ? '撳 Esc' :
         why === 'back' ? '撳出面' : '撳 ✕') + '）',
        {kind:'kid-clock', secs:secs, why:why || 'x', by:'kid'});
    }catch(e){}
  }
  kidNowOpenAt = 0;
}

(function(){
  const b = document.getElementById('btnKidClock');
  if(b) b.onclick = kidNowOpen;
  const x = document.getElementById('kidNowClose');
  if(x) x.onclick = function(){ kidNowCloseNow('x'); };
  const spk = document.getElementById('kidNowSpk');
  if(spk){
    /* 觸控機淨靠 click 唔穩陣（手指郁少少就判咗 scroll），跟返行事曆嗰粒
       🔊 嘅做法：touchend 直接處理，再擋走跟住嗰個合成 click。 */
    let spkAt = 0;
    const doSay = function(e){
      const t = Date.now();
      if(t - spkAt < 400) return;
      spkAt = t;
      e.stopPropagation(); e.preventDefault();
      kidNowTouch();                     /* 撳咗＝佢仲喺度，唔郁計時重新計 */
      if(typeof window.ttsSpeak === 'function') window.ttsSpeak(kidNowSayTxt(new Date()), spk);
      else console.warn('ttsSpeak 未載入');
    };
    spk.addEventListener('touchend', doSay, {passive:false});
    spk.addEventListener('click', doSay);
  }
  const ov = document.getElementById('kidNowModal');
  /* 撳背景先閂，撳個鐘本身唔閂。呢度特登唔改全部 overlay 嘅行為——
     其他窗有輸入格，撳錯背景就冇咗成單嘢。 */
  if(ov) ov.onclick = function(e){ if(e.target === ov) kidNowCloseNow('back'); };
  /* 喺個窗入面撳／掂／郁 ＝ 佢仲喺度，唔郁計時重新計。
     用 capture，咁樣就算下面啲掣自己 stopPropagation 都攔得到。 */
  ['pointerdown','pointermove','wheel','keydown'].forEach(function(t){
    if(ov) ov.addEventListener(t, function(){ if(ov.classList.contains('show')) kidNowTouch(); }, true);
  });
  document.addEventListener('keydown', function(e){
    if(e.key === 'Escape' && ov && ov.classList.contains('show')) kidNowCloseNow('esc');
  });
})();

/* 打卡視窗。要快——佢係喺做緊嘢中間撳嘅，唔係坐低慢慢填表。
   所以：時間唔使佢揀（就係而家），只需要打幾隻字或者撳個快揀。 */
const KID_PT_QUICK = ['食早餐', '食飯', '飲水', '去廁所', '執書包', '收拾玩具', '睇書', '休息一陣'];
function kidPtOpen(){
  const d = new Date();
  const t = pad(d.getHours()) + ':' + pad(d.getMinutes());
  document.getElementById('kidPtHint').textContent =
    '而家係 ' + kidTxt12(t).replace('　', ' ') +
    '。呢個係一條紀錄，唔會改到你張時間表，亦都唔會攞走任何時間。';
  document.getElementById('kidPtWhat').value = '';
  const w = document.getElementById('kidPtWarn'); w.style.display = 'none'; w.textContent = '';
  const box = document.getElementById('kidPtChips'); box.innerHTML = '';
  KID_PT_QUICK.forEach(function(x){
    const b = document.createElement('button'); b.type = 'button'; b.textContent = x;
    b.onclick = function(){ document.getElementById('kidPtWhat').value = x; };
    box.appendChild(b);
  });
  show('kidPtModal');
  setTimeout(function(){ try{ document.getElementById('kidPtWhat').focus(); }catch(e){} }, 60);
}
function kidPtSave(){
  const r = kidPointAdd(document.getElementById('kidPtWhat').value);
  if(!r.ok){
    const w = document.getElementById('kidPtWarn');
    w.textContent = r.msg; w.style.display = '';
    return;
  }
  hide('kidPtModal');
  try{ renderCal(); }catch(e){}
  toast('📍 ' + kidTxt12(r.time).replace('　', ' ') + ' 打咗卡：' + r.title);
}
(function(){
  const b = document.getElementById('btnKidPoint'); if(b) b.onclick = kidPtOpen;
  const c = document.getElementById('kidPtCancel'); if(c) c.onclick = function(){ hide('kidPtModal'); };
  const sv = document.getElementById('kidPtSave'); if(sv) sv.onclick = kidPtSave;
  const inp = document.getElementById('kidPtWhat');
  if(inp) inp.onkeydown = function(e){ if(e.key === 'Enter'){ e.preventDefault(); kidPtSave(); } };
})();

function kidOpen(ev){
  kidEditing = ev || null;
  const $k = function(id){ return document.getElementById(id); };
  const today = new Date();
  $k('kidEvTitleTxt').textContent = ev ? '改我自己排嗰格' : '＋ 加一格落我嘅時間表';
  $k('kidEvHint').textContent = ev
    ? '呢格係你自己排嘅，所以你改得刪得。'
    : ('你排嘅嘢會自動記住係你嘅。同你自己其他嘢撞時間就加唔到，一日最多 '
       + KID_MAX_PER_DAY + ' 格。');
  $k('kidEvWhat').value = ev ? String(ev.title||'').replace(kidKw(), '').trim() : '';
  /* SOP 一定要由 ev 攞返（唔係留低上一次嗰篇）。留低＝佢改 A 格嗰陣
     見到 B 格嘅內文，一撳儲存就抄咗過去。 */
  if($k('kidEvSop')) $k('kidEvSop').value = ev ? String(ev.sop || '') : '';
  $k('kidEvDate').value = ev ? ev.start.slice(0,10) : fmtDate(today);
  $k('kidEvDate').min = ev ? ev.start.slice(0,10) : fmtDate(today);
  const max = new Date(); max.setDate(max.getDate() + KID_MAX_AHEAD);
  $k('kidEvDate').max = fmtDate(max);
  /* 新開嗰陣由而家嘅鐘數起，但要湊夠五分一格——唔係支分針會停喺刻度中間，
     佢望住個鐘讀出嚟嘅數會同上面個數字對唔上。 */
  if(ev){ kidSetFrom24(ev.start.slice(11)); }
  else{
    const n = new Date(); n.setMinutes(Math.ceil(n.getMinutes()/5)*5, 0, 0);
    kidSetFrom24(pad(n.getHours()) + ':' + pad(n.getMinutes()));
  }
  kidDur = ev && ev.endOverride
    ? Math.max(5, minutes(ev.endOverride) - minutes(ev.start.slice(11)))
    : null;
  $k('kidEvDel').style.display = ev ? '' : 'none';
  kidHwPick = (ev && ev.hwFor) ? {key:ev.hwFor, label:''} : null;
  kidClockBuild(); kidClockDraw();
  kidHwChips();
  kidChips();
  kidWarnOff();
  show('kidEvModal');
  setTimeout(function(){ try{ $k('kidEvWhat').focus(); }catch(e){} }, 60);
}
function kidChips(){
  const dayBox = document.getElementById('kidEvDayChips');
  const durBox = document.getElementById('kidEvDurChips');
  const dateIn = document.getElementById('kidEvDate');
  dayBox.innerHTML = ''; durBox.innerHTML = '';
  /* 邊日 → 星期幾。佢學緊睇日曆，凈係得一串數字對佢嚟講冇意思。
     ⚠ 特登唔叫 wdOf()：嗰個住喺另一個 IIFE 入面，喺呢度係攞唔到嘅。
       而呢段 code 冇 try 包住，一 ReferenceError 就成個視窗開唔到。
       就一行嘢，寧願自己計，唔好為咗慳一行而拉一條跨 IIFE 嘅線。 */
  const wd = document.getElementById('kidEvWd');
  if(wd){
    const v = dateIn.value;
    let lab = '';
    if(v){
      const today = fmtDate(new Date());
      const tm = new Date(); tm.setDate(tm.getDate() + 1);
      const nice = (v === today) ? '今日' : (v === fmtDate(tm) ? '聽日' : '');
      lab = '（星期' + kidWd(v) + (nice ? '·' + nice : '') + '）';
    }
    wd.textContent = lab;
  }
  /* 日子快撳：唔改得嘅時候（編輯緊）就唔出，免得佢以為撳得而其實撳唔郁 */
  if(!kidEditing){
    [['今日',0],['聽日',1],['後日',2]].forEach(function(p){
      const d = new Date(); d.setDate(d.getDate() + p[1]);
      const ds = fmtDate(d);
      const b = document.createElement('button'); b.type = 'button'; b.textContent = p[0];
      if(dateIn.value === ds) b.className = 'on';
      b.onclick = function(){ dateIn.value = ds; kidChips(); kidAfterTime2(); };
      dayBox.appendChild(b);
    });
  }
  KID_DUR_CHOICES.forEach(function(mn){
    const b = document.createElement('button'); b.type = 'button';
    b.textContent = mn + ' 分鐘';
    if(kidDur === mn) b.className = 'on';
    b.onclick = function(){ kidDur = mn; kidChips(); kidAfterTime2(); };
    durBox.appendChild(b);
  });
  if(kidDur != null && KID_DUR_CHOICES.indexOf(kidDur) < 0){
    const b = document.createElement('button'); b.type = 'button';
    b.className = 'on'; b.textContent = kidDur + ' 分鐘';
    durBox.appendChild(b);
  }
  /* 「唔揀」係一粒睇得見嘅掣，唔係「撳多次取消」——匿咗嘅操作等於冇。 */
  const nb = document.createElement('button'); nb.type = 'button';
  nb.textContent = '唔揀（當半個鐘）';
  if(kidDur == null) nb.className = 'on';
  nb.onclick = function(){ kidDur = null; kidChips(); kidAfterTime2(); };
  durBox.appendChild(nb);

  /* 上下晝 */
  const apBox = document.getElementById('kidEvApChips');
  if(apBox){
    apBox.innerHTML = '';
    [['早上 AM', false], ['下午 PM', true]].forEach(function(p){
      const b = document.createElement('button'); b.type = 'button'; b.textContent = p[0];
      if(kidPM === p[1]) b.className = 'on';
      b.onclick = function(){ kidPM = p[1]; kidClockDraw(); kidAfterTime(); };
      apBox.appendChild(b);
    });
  }
  /* 由幾點做到幾點：佢揀嘅嘢即刻見到結果，唔使自己心算 */
  const sp = document.getElementById('kidEvSpan');
  if(sp){
    const st = kidTime24(), f = kidRealDur();
    if(f.mins <= 0){ sp.textContent = ''; sp.style.color = ''; }
    else{
      const en = kidAddMin(st, f.mins);
      let tail = '（' + f.mins + ' 分鐘' + (kidDur == null && !f.fitted ? '，因為你冇揀' : '') + '）';
      /* 幫佢收短咗就一定要講，而且要講埋點解——靜靜雞改咗佢揀嘅嘢，
         佢下次就唔信呢個畫面。 */
      if(f.fitted) tail = '（' + f.mins + ' 分鐘——你揀咗 ' + kidDurMin() + ' 分鐘，但 ' +
                          (f.next ? (kidTxt12(f.next.at).replace('　',' ') + ' 就到「' + f.next.title + '」') : '就到半夜') +
                          '，所以幫你收短咗）';
      sp.textContent = '由 ' + kidTxt12(st) + '　做到 ' + kidTxt12(en) + tail;
      sp.style.color = f.fitted ? 'var(--accent)' : '';
    }
  }
}
/* 淨係改咗時長（唔使重畫個鐘）嗰陣行呢個 */
function kidAfterTime2(){
  const bad = kidCheck();
  if(bad && !bad.quiet) kidWarn(bad.msg); else kidWarnOff();
}
function kidWarnOff(){
  const w = document.getElementById('kidEvWarn'); if(!w) return;
  w.style.display = 'none';
  const t = document.getElementById('kidEvWarnTxt'); if(t) t.textContent = '';
}
/* ⚠ 唔可以再寫 w.textContent = msg——噉會連粒喇叭一齊抹走。
   紅字要讀得出嚟：佢見到一大段紅色字，第一個反應係唔想睇。 */
function kidWarn(msg){
  const w = document.getElementById('kidEvWarn'); if(!w) return;
  const t = document.getElementById('kidEvWarnTxt');
  if(t) t.textContent = msg;
  w.style.display = '';
}

/* 驗一次，順手即場出紅字。回傳 null＝冇問題。
   ⚠ 畫面上出咗警告，唔等於儲存嗰陣冇再驗——kidSave() 會再行一次同一個 function。
     淨係靠畫面攔＝隨時俾人改個 input 就繞得過。 */
function kidCheck(silent){
  const what = document.getElementById('kidEvWhat').value.trim();
  const date = document.getElementById('kidEvDate').value;
  const time = kidTime24();
  if(!silent) kidWarnOff();
  if(!what) return {msg:'仲未寫低你想做乜。', quiet:true};
  if(!date) return {msg:'仲要揀邊日。', quiet:true};

  const today = fmtDate(new Date());
  const max = new Date(); max.setDate(max.getDate() + KID_MAX_AHEAD);
  if(!kidEditing && date < today) return {msg:'過咗嘅日子加唔到新嘢喇。揀今日或者之後。'};
  if(date > fmtDate(max)) return {msg:'最遠排到 ' + fmtDate(max) + '，唔好排咁遠住。'};

  if(!kidEditing && kidCountOn(date) >= KID_MAX_PER_DAY)
    return {msg:'呢日你已經自己排咗 ' + KID_MAX_PER_DAY + ' 格喇，夠晒喇。想加就要刪返一格先。'};

  const f = kidFitDur(date, time, kidDurMin(), kidEditing ? kidEditing.id : null);
  if(f.why === 'busy')
    return {msg:'呢個時間你已經有嘢做緊：「' + f.busy.ev.title + '」（' +
                f.busy.from + '–' + f.busy.to + '）。揀第二個時間啦。'};
  if(f.why === 'tight')
    return {msg:'由 ' + kidTxt12(time).replace('　',' ') + ' 到 ' +
                (f.next ? f.next.title : '半夜') + ' 得返 ' + Math.max(0, f.room) +
                ' 分鐘，太短喇。揀早少少開始。'};
  if(kidAddMin(time, f.mins) <= time) return {msg:'過咗半夜就排唔到喇，揀早啲嘅時間。'};
  if(!silent) kidWarnOff();
  return null;
}
/* 實際會排幾多分鐘（畫面同儲存都行呢一個，唔可以各自計）。 */
function kidRealDur(){
  const date = document.getElementById('kidEvDate').value;
  const f = kidFitDur(date, kidTime24(), kidDurMin(), kidEditing ? kidEditing.id : null);
  return f;
}

function kidSave(){
  const bad = kidCheck();
  if(bad){ kidWarn(bad.msg); return; }
  const what = document.getElementById('kidEvWhat').value.trim();
  const date = document.getElementById('kidEvDate').value;
  const time = kidTime24();
  const _sopEl = document.getElementById('kidEvSop');
  const sop  = _sopEl ? String(_sopEl.value || '') : '';
  const fit  = kidRealDur();
  const en   = kidAddMin(time, fit.mins);
  const start = date + 'T' + time;

  if(kidEditing){
    if(!kidIsMine(kidEditing)){ kidWarn('呢格唔係你排嘅，你改唔到。'); return; }
    /* ⚠ 唔可以直接改 kidEditing——見 kidLive() 上面段註解。 */
    const live = kidLive(kidEditing);
    if(!live){
      /* 開住個視窗期間，件事俾人刪咗（或者雲端換走咗又搵唔返）。
         寧願老實講一句，都好過扮改到——舊版就係喺呢度講咗大話。 */
      kidWarn('呢格啱啱唔見咗（可能係另一部機刪咗）。閂咗再睇一次。');
      return;
    }
    const oldDate = live.start.slice(0,10);
    const needAsk = !kidFreshEnough(oldDate) || !kidFreshEnough(date);
    /* 爹哋撳「↩ 改返原本時間」要有得返轉頭。冇 guestPrev 嘅話佢見到嘅係
       「↩ 還原（刪除）」——一撳就連成格嘢一齊剷埋。AI 排程嗰邊一早修咗，
       呢度一直漏咗。 */
    if(needAsk && !live.guestPrev){
      live.guestPrev = {title:live.title, start:live.start,
                        endOverride:live.endOverride || '', color:live.color || ''};
    }
    /* 北極星 6：改咗內文都要爹哋見到。log 淨係記「改咗」，唔抄成篇入去——
       內文本身就喺嗰格度，撳開就讀得到，Data Log 唔使揹多一份。 */
    const _sopChanged = String(live.sop || '') !== sop;
    kidWrite(function(){
      Object.assign(live, {title:kidTitle(what), start:start, endOverride:en, sop:sop});
      if(kidHwPick){ live.hwSlot = true; live.hwFor = kidHwPick.key; }
      if(needAsk) live.guestPending = true;         /* 太舊：要爹哋批 */
      save();
    });
    /* 北極星 6：佢做過乜，爹哋一定睇得到。舊版呢度一個字都冇記，
       所以爹哋開 Data Log 睇，真係會「見唔到佢有改過」。 */
    kidLog('kidplan', '改咗自己排嗰格：' + live.title +
            '　' + oldDate + ' → ' + date + ' ' + time +
            (_sopChanged ? '　·　改咗入面寫低嗰段' : ''),
            {kind:'edit', eid:live.id, guest:true,
             sopEdit:_sopChanged || undefined,
             pending:needAsk || undefined});
    kidEditing = live;
    hide('kidEvModal');
    renderCal();                                   /* 舊版漏咗，畫面唔會即刻更新 */
    toast(needAsk ? '✋ 呢格過咗尋日，改動要等爹哋批准。' : '✓ 改好喇。');
  }else{
    kidWrite(function(){
      const _e = {
        id:uid(), title:kidTitle(what), start:start, endOverride:en, sop:sop, color:'',
        templateId:null, planned:(start > nowStr()), done:false, hwSlot:!!kidHwPick,
        kid:true, kidAt:Date.now()
      };
      if(kidHwPick) _e.hwFor = kidHwPick.key;
      state.events.push(_e);
      save();
    });
    /* 北極星 6：佢自己排咗一格，爹哋一定睇得到。舊版兩條路（加同改）
       都一個字都冇記——所以爹哋開 Data Log 睇，真係會乜都見唔到。 */
    kidLog('kidplan', '自己排咗一格：' + kidTitle(what) + '　' + date + ' ' + time +
            (sop ? '　·　仲自己寫低咗一段' : ''),
            {kind:'add', guest:true, sopEdit:(sop ? true : undefined)});
    hide('kidEvModal');
    toast(fit.fitted
      ? ('✓ 加咗喇——不過幫你收短咗做 ' + fit.mins + ' 分鐘，因為跟住就到「' +
         (fit.next ? fit.next.title : '半夜') + '」。')
      : '✓ 加咗落你嘅時間表。');
  }
  cursor = new Date(date + 'T00:00'); renderCal();
}

async function kidDelete(){
  const ev = kidEditing;
  if(!ev) return;
  if(!kidIsMine(ev)){ kidWarn('呢格唔係你排嘅，你刪唔到。'); return; }
  if(!await confirmBox('確定要刪走「' + ev.title + '」？')) return;
  /* 同 kidSave 一樣：確認個框彈咗出嚟嗰陣，雲端回音一到 state 就換晒，
     ev 會變孤兒。「提出刪」嗰條路改嘅係 ev 本身，一定要攞返實物。
     （「即刻刪」嗰條本來就係用 id 篩，所以一直冇事。） */
  const live = kidLive(ev);
  if(!live){ kidWarn('呢格啱啱唔見咗。閂咗再睇一次。'); return; }
  const fresh = kidFreshEnough(live.start.slice(0,10));
  kidWrite(function(){
    if(fresh){
      evTrash(live, 'kid');
      state.events = state.events.filter(function(x){ return x.id !== live.id; });
    }
    else     { live.guestPending = true; live.guestDel = true; }   /* 太舊：提出刪，等爹哋批 */
    save();
  });
  kidLog('kidplan', (fresh ? '刪咗自己排嗰格：' : '想刪走自己排嗰格（等爹哋批）：') + live.title,
          {kind:'del', eid:live.id, guest:true, pending:!fresh || undefined});
  hide('kidEvModal'); renderCal();
  toast(fresh ? '✓ 刪咗喇。' : '✋ 呢格過咗尋日，我幫你話咗俾爹哋知，等佢批。');
}

document.getElementById('kidEvCancel').onclick = function(){ hide('kidEvModal'); };
document.getElementById('kidEvSave').onclick   = kidSave;
document.getElementById('kidEvDel').onclick    = kidDelete;
document.getElementById('btnKidNew').onclick   = function(){ kidOpen(null); };
[['kidHUp','h',1],['kidHDn','h',-1],['kidMUp','m',1],['kidMDn','m',-1]].forEach(function(p){
  const b = document.getElementById(p[0]);
  if(b) b.onclick = function(){ kidStep(p[1], p[2]); };
});
['kidEvWhat','kidEvDate'].forEach(function(id){
  const el2 = document.getElementById(id);
  if(el2) el2.oninput = function(){
    /* 佢自己改咗個標題，就唔可以仲當佢係嗰份功課——唔係本功課記錄會對錯數。 */
    if(id === 'kidEvWhat' && kidHwPick &&
       el2.value.trim() !== ('做功課：' + kidHwPick.label)){ kidHwPick = null; kidHwChips(); }
    if(id === 'kidEvDate') kidChips();          /* 換咗日期，星期幾要跟住改 */
    const bad = kidCheck(); if(bad && !bad.quiet) kidWarn(bad.msg); else kidWarnOff();
  };
});
/* 紅字嘅小喇叭 */
(function(){
  const b = document.getElementById('kidEvWarnSpk'); if(!b) return;
  let at = 0;
  const say = function(e){
    const t = Date.now(); if(t - at < 400) return; at = t;
    e.stopPropagation(); e.preventDefault();
    const txt = (document.getElementById('kidEvWarnTxt') || {}).textContent || '';
    if(txt && typeof window.ttsSpeak === 'function') window.ttsSpeak(txt, b);
  };
  b.addEventListener('touchend', say, {passive:false});
  b.addEventListener('click', say);
})();

/* 訪客模式之下唔准行嘅路，一律喺呢度攔。
   ⚠ 一定要喺**改任何嘢之前**攔。舊版三處都係「改咗先，save() 先至俾人擋」，
   即係 state 已經改咗、renderCal() 已經照住新 state 重畫，但雲端一個字都冇寫，
   於是畫面同時成立「🔒 已經封鎖修改」同「已經改好」，refresh 打回原形。
   ⚠ 用 body.readonly 而唔用 guestMode：呢度係頂層，guestMode 喺另一段度，
   跨去攞一有差池就係 ReferenceError，而全檔有 265 個空 catch{} 會食咗佢。 */
function ownerOnly(){
  if(!document.body.classList.contains('readonly')) return true;
  const _m = '🔒 訪客模式：呢度改唔到。你自己排嗰啲格撳「✎ 改」先改得。';
  /* ⚠ toast() 住喺下面個 IIFE，頂層 scope 上面睇唔到佢；行得通純粹係因為
     17398 行有 window.toast = toast，而全域 property 喺 runtime 攞得返。
     即係話：開機途中（window.toast 未 assign）叫就會 ReferenceError，
     而全檔 265 個空 catch{} 會食咗佢。呢條路唔可以靜靜雞——
     默默唔准佢做，就係我而家喺度修緊嗰種毛病。所以要三層，一定有一層講到嘢。 */
  let said = false;
  try{ if(typeof toast === 'function'){ toast(_m); said = true; } }catch(e){}
  if(!said) try{ if(typeof window.toast === 'function'){ window.toast(_m); said = true; } }catch(e){}
  if(!said) try{ alert(_m); }catch(e){}
  return false;
}
function openEvent(ev,defaults){
  if(!ownerOnly()) return;
  editingEv=ev;
  resetEvPrev();
  document.getElementById('evModalTitle').textContent = ev? '編輯項目' : '新增項目';
  document.getElementById('evTitle').value = ev? ev.title : '';
  document.getElementById('evDate').value = ev? ev.start.slice(0,10) : (defaults&&defaults.date)||fmtDate(new Date());
  document.getElementById('evTimeInp').value = ev? ev.start.slice(11) : (defaults&&defaults.time)||fmtTime(new Date());
  document.getElementById('evEnd').value = ev&&ev.endOverride? ev.endOverride : '';
  document.getElementById('evSop').value = ev? (ev.sop||'') : '';
  evColorPick.set(ev? ev.color : '');
  /* 「做功課時段」剔號：冇明確設定過就用個名去估（isHwSlot 嘅字眼判斷）， 
     等爸爸開個舊項目都見到個合理預設值。 */
  /* 特登用本地 regex，唔好引用喺檔案後面成千行先宣告嘅 HW_SLOT_WORDS。
     一有差池就會令成個 openEvent() 掟錯，結果就係撳「✎ 編輯」完全冇反應。 */
  try{
    const hwWords = /(功課|練習|溫習|温習|複習|預習|做卷|工作紙|特訓|補充)/;
    document.getElementById('evHwSlot').checked = ev
      ? (ev.hwSlot === true || (ev.hwSlot !== false && !!ev.hwFor) ||
         (ev.hwSlot === undefined && hwWords.test(ev.title||'')))
      : false;
  }catch(e){ console.warn('evHwSlot', e); }
  document.getElementById('evDelete').style.display = ev? '' : 'none';
  show('eventModal');
  document.getElementById('evTitle').focus();
}
document.getElementById('evEndClear').onclick=()=>{ document.getElementById('evEnd').value=''; };
document.getElementById('evCancel').onclick=()=>hide('eventModal');
document.getElementById('evSave').onclick=()=>{
  if(!ownerOnly()) return;
  const title=document.getElementById('evTitle').value.trim();
  const date=document.getElementById('evDate').value;
  const time=document.getElementById('evTimeInp').value;
  if(!title||!date||!time){ alert('標題、日期、時間都要填。'); return; }
  const start=date+'T'+time;
  const endOverride=document.getElementById('evEnd').value||null;
  const sop=document.getElementById('evSop').value;
  const color=evColorPick.get();
  if(editingEv){
    /* ⚠ 同 6.13 一模一樣嘅孤兒 bug，而且呢個窗口係全檔最長嗰個：
       個編輯窗開住打 SOP 打幾分鐘，期間任何一次寫入嘅雲端回音一到，
       state = sanitizeState(data) 就會將每一件 event 換成新 object，
       editingEv 揸住嗰件即刻變孤兒。改孤兒＝改咗一件唔喺 state 入面嘅嘢，
       save() 上傳嘅係 state，即係撳完儲存乜都冇發生，而且一句錯都冇。
       kidSave() 一早行咗 kidLive()，呢度一直漏咗。 */
    const live = kidLive(editingEv);
    if(!live){
      /* 攞唔返就老實講。唔准扮改到——北極星第二條。 */
      alert('呢個項目啱啱唔見咗（可能係另一部機刪咗，或者啱啱同步過）。\n閂咗再開一次，改動未存到。');
      return;
    }
    /* 修正：本身係「過去＝已完成」嘅項目，改咗日期去將來之後仍然 done:true，
       行事曆會顯示「已完成 ✓」但件事根本未做。要跟住新時間更新狀態。 */
    const wasFuture = live.start > nowStr();
    const nowFuture = start > nowStr();
    Object.assign(live,{title,start,endOverride,sop,color,
      hwSlot: document.getElementById('evHwSlot').checked});
    if(nowFuture && !wasFuture && live.done){ live.planned = true; live.done = false; }
  } else {
    const future = start > nowStr();
    state.events.push({id:uid(),title,start,endOverride,sop,color,templateId:null,planned:future,done:!future,
      hwSlot: document.getElementById('evHwSlot').checked});
  }
  save(); hide('eventModal');
  cursor=new Date(date+'T00:00'); renderCal();
  try{ const _ph=document.getElementById('paneHw');
       if(_ph && _ph.classList.contains('on') && window.renderHw) window.renderHw(); }catch(e){}
};
document.getElementById('evDelete').onclick=async()=>{
  if(!ownerOnly()) return;
  if(!editingEv) return;
  if(await confirmBox('確定要刪除「'+editingEv.title+'」？')){
    /* 刪走本身係用 id 篩，一直冇事；但 evTrash() 影嗰個深複本用緊
       editingEv，孤兒嘅話影低嘅就係一份舊嘢。垃圾桶入面撈返出嚟
       會係改之前嗰個版本，而且睇唔出。所以呢度一樣要攞實物。 */
    const live = kidLive(editingEv) || editingEv;
    evTrash(live, 'dad');
    state.events=state.events.filter(x=>x.id!==live.id);
    save(); hide('eventModal'); renderCal();
  }
};

let editingTpl=null, tplOld=null;
function openTpl(t){
  editingTpl=t;
  tplOld={name:t.name,sop:t.sop||'',color:t.color||''};
  resetTplPrev();
  document.getElementById('tplTitle').value=t.name;
  document.getElementById('tplSop').value=t.sop||'';
  tplColorPick.set(t.color||'');
  show('tplModal');
  document.getElementById('tplTitle').focus();
}
document.getElementById('tplCancel').onclick=()=>{ hide('tplModal'); renderTree(); };
document.getElementById('tplSave').onclick=async()=>{
  const _hit = editingTpl && findNode(editingTpl.id);
  const t = (_hit && _hit.node) || editingTpl;
  if(!t) return;
  const name=document.getElementById('tplTitle').value.trim()||t.name;
  const sop=document.getElementById('tplSop').value;
  const color=tplColorPick.get();
  const changed = name!==tplOld.name || sop!==tplOld.sop || color!==tplOld.color;
  t.name=name; t.sop=sop; t.color=color;
  save(); hide('tplModal'); renderTree();
  if(changed){
    const now=nowStr();
    const targets=state.events.filter(e=>
      e.templateId===t.id && e.start>now && e.title===tplOld.name && (e.sop||'')===tplOld.sop
    );
    if(targets.length){
      const ok=await confirmBox('要唔要一次過套用新內容去 '+targets.length+' 個將來項目？');
      if(ok){ targets.forEach(e=>{ e.title=t.name; e.sop=t.sop; e.color=t.color; }); save(); renderCal(); }
    }
  }
};

function logNow(t){
  const ev={
    id:uid(), title:t.name, start:nowStr(),
    endOverride:null, sop:t.sop||'', color:t.color||'',
    templateId:t.id, planned:false, done:true
  };
  state.events.push(ev); save(); cursor=new Date();
  expanded.clear(); expanded.add(ev.id); setView('day');
}

document.getElementById('btnBulk').onclick=()=>{
  const sel=document.getElementById('bulkTask');
  sel.innerHTML='';
  allTasks().forEach(({node,path})=>{
    const o=document.createElement('option'); o.value=node.id; o.textContent=(path? path+' › ':'')+node.name; sel.appendChild(o);
  });
  if(!sel.options.length){ alert('請先建立至少一個任務模板。'); return; }
  const today=fmtDate(new Date());
  document.getElementById('bulkFrom').value=today; document.getElementById('bulkTo').value=today;
  show('bulkModal');
};
document.getElementById('bulkMode').onchange=function(){ document.getElementById('bulkNewTimeRow').style.display = this.value==='retime'? '':'none'; };
document.getElementById('bulkCancel').onclick=()=>hide('bulkModal');
document.getElementById('bulkGo').onclick=async()=>{
  const id=document.getElementById('bulkTask').value;
  const f=findNode(id); if(!f) return;
  const t=f.node;
  const from=document.getElementById('bulkFrom').value, to=document.getElementById('bulkTo').value, time=document.getElementById('bulkTime').value, mode=document.getElementById('bulkMode').value;
  if(!from||!to){ alert('由邊日至邊日都要揀。'); return; }
  if(from>to){ alert('「由」嘅日期唔可以遲過「至」。'); return; }
  if(mode==='create'){
    if(!time) return;
    const days=[]; for(let d=new Date(from+'T00:00'); fmtDate(d)<=to; d.setDate(d.getDate()+1)) days.push(fmtDate(d));
    if(!(await confirmBox('確定建立？'))) return;
    const now=nowStr();
    days.forEach(ds=>{
      const start=ds+'T'+time;
      state.events.push({id:uid(),title:t.name,start,endOverride:null,sop:t.sop||'',color:t.color||'',templateId:t.id,planned:start>now,done:start<=now});
    });
  } else {
    const match=state.events.filter(e=>{
      const ds=e.start.slice(0,10); return ds>=from && ds<=to && e.start.slice(11)===time && (e.templateId===t.id || e.title===t.name);
    });
    if(!match.length){ alert('搵唔到。'); return; }
    if(mode==='delete'){
      if(!(await confirmBox('確定刪除 '+match.length+' 個項目？'))) return;
      const ids=new Set(match.map(e=>e.id)); state.events=state.events.filter(e=>!ids.has(e.id));
    } else {
      const nt=document.getElementById('bulkNewTime').value; if(!nt) return;
      if(!(await confirmBox('確定修改？'))) return;
      match.forEach(e=>{ e.start=e.start.slice(0,11)+nt; });
    }
  }
  save(); hide('bulkModal'); renderCal();
};

document.getElementById('btnExport').onclick=()=>{ document.getElementById('expFrom').value=''; document.getElementById('expTo').value=''; show('exportModal'); };
document.getElementById('expCancel').onclick=()=>hide('exportModal');
document.getElementById('expGo').onclick=async ()=>{
  const from=document.getElementById('expFrom').value, to=document.getElementById('expTo').value;
  let evs=state.events, tag='all';
  if(from||to){
    evs=evs.filter(e=>{ const ds=e.start.slice(0,10); return (!from||ds>=from)&&(!to||ds<=to); });
    tag=(from||'start').replace(/-/g,'')+'-'+(to||'now').replace(/-/g,'');
  }
  /* Data Log 搬咗去獨立節點（LogCloud），開機只載咗最近一頁：
     匯出係成份資料嘅後悔藥，出檔之前一定要問雲端攞齊全份 log，
     唔係份備份會走漏舊記錄。攞唔到會問你照唔照出（會講明份檔唔齊）。
     注意：呢段係頂層 code，唔可以叫 IIFE 入面嘅 short()／toast()。 */
  if(currentUser && !LogCloud.allLoaded){
    const okAll = await LogCloud.fetchAll();
    if(!okAll && !(await confirmBox('⚠ 攞唔齊雲端 Data Log（' + String(LogCloud.lastError||'').slice(0,60) + '）。\n照匯出嘅話，份檔只包已載入嗰 ' + ((state.ai && state.ai.log || []).length) + ' 條 log。要照出？'))) return;
  }
  const aiBackup = state.ai ? JSON.parse(JSON.stringify(state.ai)) : {};
  const data={version:1,exportedAt:new Date().toISOString(),range:{from:from||null,to:to||null},tree:state.tree,archive:state.archive,events:evs,eventsArchive:(Array.isArray(state.eventsArchive)?state.eventsArchive:[]),leftW:state.leftW,ai:aiBackup};
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  /* 修正：即刻 revokeObjectURL 會喺 Firefox／Safari 度整死個下載；
     另外 <a> 唔入 DOM 喺部分瀏覽器都唔會觸發。 */
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a'); a.href=url; a.download='diary_'+tag+'.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 4000);
  hide('exportModal');
};
document.getElementById('btnImport').onclick=()=>document.getElementById('importFile').click();
document.getElementById('importFile').onchange=async function(){
  const file=this.files[0]; this.value=''; if(!file) return;
  try{
    const data=JSON.parse(await file.text());
    if(!data.tree||!Array.isArray(data.events)) throw new Error();
    if(await confirmBox('確定要匯入？會覆蓋所有資料。')){
      state=sanitizeState({version:1,tree:data.tree,archive:data.archive||blankState().archive,
        events:data.events,
        eventsArchive:(Array.isArray(data.eventsArchive)?data.eventsArchive:[]),
        leftW:state.leftW,ai:data.ai||{}});
      save(); renderTree(); renderCal();
    }
  }catch(e){ alert('匯入失敗'); }
};

const searchInput=document.getElementById('searchInput');
const searchResults=document.getElementById('searchResults');
function openSearch(){ show('searchModal'); searchInput.value=''; searchResults.innerHTML=''; searchInput.focus(); }
function closeSearch(){ hide('searchModal'); }
document.getElementById('btnSearch').onclick=openSearch;
/* iPad 冇 Esc：唔加呢粒掣，搜尋開咗就出唔返嚟。 */
document.getElementById('searchClose').onclick=closeSearch;
/* Ctrl+F 以前係無條件搶。實際出過事：喺「📋 待辦」貼通告嗰個框入面想搵眼前嗰版字，
   彈出嚟嘅係行事曆搜尋——而行事曆搜尋根本搵唔到嗰版嘢。三種情況要讓返俾瀏覽器：
     (1) 游標喺 input／textarea／可編輯區入面 —— 嗰陣佢想搵嘅係眼前嗰版字；
     (2) AI／待辦個 modal 開住 —— 行事曆搜尋搵唔到嗰度嘅嘢，搶嚟冇用；
     (3) 撳過搜尋窗嗰粒「用返瀏覽器搜尋」—— 放行下一次，一次過，唔留 mode。
   ⚠ 要講清楚做唔到嘅嘢：網頁冇任何 API 叫得起瀏覽器嗰條原生搵字列，
   所以 (3) 只可以係「唔攔你」，唔可以係「幫你開」——粒掣同 toast 啲字要照實咁寫，
   唔好扮到撳完就會彈條搵字列出嚟。 */
let findPassOnce = false;
function findLetBrowser(e){
  if(findPassOnce){ findPassOnce = false; return true; }   /* 一次過，用完即散 */
  const el = e.target, tag = (el && el.tagName || '').toLowerCase();
  if(tag==='input' || tag==='textarea' || (el && el.isContentEditable)) return true;
  const ai = document.getElementById('aiModal');
  if(ai && ai.classList.contains('show')) return true;
  return false;
}
/* ⚠ 呢度係頂層 scope，toast 住喺下面個 IIFE 入面，一定要行 window.toast 加 try
   （交接檔 7.1：頂層直接叫 IIFE 入面嘅嘢＝ReferenceError，而且會俾 try 食咗，靜靜雞死）。 */
document.getElementById('searchNative').onclick=function(){
  findPassOnce = true; closeSearch();
  try{ window.toast('好，你再撳一次 Ctrl+F，我唔會攔你。（我開唔到瀏覽器嗰條搵字列，要你自己撳）'); }catch(_e){}
};
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&String(e.key||'').toLowerCase()==='f'){
    if(findLetBrowser(e)) return;              /* 唔 preventDefault，交返俾瀏覽器 */
    e.preventDefault(); openSearch();
  }
  if(e.key==='Escape'){
    /* 修正：Esc 直接隱藏 confirmModal 會令 await confirmBox() 嘅 Promise 永遠掛住，
       之後啲 code 唔會再行。要當佢撳咗「取消」咁 resolve(false)。 */
    const cm=document.getElementById('confirmModal');
    if(cm && cm.classList.contains('show') && _pendingConfirmResolver){
      const r=_pendingConfirmResolver; _pendingConfirmResolver=null; try{ r(false); }catch(_e){}
    }
    /* 相機要特別處理：淨係 remove('show') 只係收埋咗個畫面，
       個 MediaStream 仲開住，鏡頭燈會一路著。 */
    const cam=document.getElementById('camModal');
    if(cam && cam.classList.contains('show') && typeof window.closeCam==='function'){ try{ window.closeCam(); }catch(_e){} }
    /* 📖 聽故事同相機一樣要特別處理：淨係 remove('show') 只係收埋咗個畫面，
       把聲會繼續讀落去，而粒「⏹ 停」已經冇咗，佢想停都停唔到。 */
    const _hpM=document.getElementById('helpModal');
    if(_hpM && _hpM.classList.contains('show')){ try{ window.ttsStop && window.ttsStop(); }catch(_e){} }
    const _stM=document.getElementById('storyModal');
    if(_stM && _stM.classList.contains('show') && typeof window.storyCloseRead==='function'){ try{ window.storyCloseRead(); }catch(_e){} }
    document.querySelectorAll('.overlay.show').forEach(o=>o.classList.remove('show'));
  }
});
searchInput.addEventListener('input',runSearch);
document.querySelectorAll('input[name=sscope]').forEach(r=>r.onchange=runSearch);
function hl(text,q){
  const i=text.toLowerCase().indexOf(q.toLowerCase());
  if(i<0) return esc(text); return esc(text.slice(0,i))+'<mark>'+esc(text.slice(i,i+q.length))+'</mark>'+esc(text.slice(i+q.length));
}
function snippet(sop,q){
  const i=sop.toLowerCase().indexOf(q.toLowerCase());
  if(i<0) return '';
  const s=Math.max(0,i-25); return '…'+sop.slice(s,i+q.length+40).replace(/\n/g,' ')+'…';
}
function runSearch(){
  const q=searchInput.value.trim(), scope=document.querySelector('input[name=sscope]:checked').value;
  searchResults.innerHTML=''; if(!q) return;
  const lq=q.toLowerCase();
  const tHits=allTasks().filter(({node})=>{
    if(node.name.toLowerCase().includes(lq)) return true;
    return scope==='all' && (node.sop||'').toLowerCase().includes(lq);
  });
  if(tHits.length){
    const g=document.createElement('div'); g.className='sgroup'; g.textContent='任務模板'; searchResults.appendChild(g);
    tHits.slice(0,50).forEach(({node,path})=>{
      const d=document.createElement('div'); d.className='sres';
      const snip = scope==='all'? snippet(node.sop||'',q) : '';
      d.innerHTML='<div class="ttl">'+hl(node.name,q)+'</div><div class="path">📁 '+esc(path||'頂層')+'</div>'+(snip? '<div class="snip">'+hl(snip,q)+'</div>':'');
      const acts=document.createElement('div'); acts.className='acts';
      const b1=document.createElement('button'); b1.textContent='📍 顯示位置'; b1.onclick=()=>{ revealInTree(node.id); hide('searchModal'); };
      const b2=document.createElement('button'); b2.textContent='▶ 記錄到而家'; b2.onclick=()=>{ hide('searchModal'); logNow(node); };
      acts.appendChild(b1); acts.appendChild(b2); d.appendChild(acts); searchResults.appendChild(d);
    });
  }
  const eHits=(state.events||[]).filter(e=>{
    if(!e || typeof e.title!=='string' || typeof e.start!=='string') return false;
    if(e.title.toLowerCase().includes(lq)) return true;
    return scope==='all' && (e.sop||'').toLowerCase().includes(lq);
  }).sort((a,b)=>b.start.localeCompare(a.start));
  if(eHits.length){
    const g=document.createElement('div'); g.className='sgroup'; g.textContent='行事曆日程'; searchResults.appendChild(g);
    eHits.slice(0,50).forEach(ev=>{
      const d=document.createElement('div'); d.className='sres';
      const snip = scope==='all'? snippet(ev.sop||'',q) : '';
      d.innerHTML='<div class="ttl">'+hl(ev.title,q)+'</div><div class="path">🗓 '+esc(ev.start.replace('T',' '))+'</div>'+(snip? '<div class="snip">'+hl(snip,q)+'</div>':'');
      d.style.cursor='pointer';
      d.onclick=()=>{ cursor=new Date(ev.start.slice(0,10)+'T00:00'); expanded.clear(); expanded.add(ev.id); hide('searchModal'); setView('day'); };
      searchResults.appendChild(d);
    });
  }
}
function revealInTree(id){
  function expand(node){
    if(node.id===id) return true;
    if(node.children){ for(const c of node.children){ if(expand(c)){ node.collapsed=false; return true; } } }
    return false;
  }
  roots().forEach(expand); highlightId=id; save(); renderTree();
}

(function(){
  const div=document.getElementById('divider'), left=document.getElementById('leftPane');
  left.style.flexBasis=(state.leftW||300)+'px';
  let dragging=false, prevW=state.leftW||300;
  div.addEventListener('mousedown',e=>{ dragging=true; div.classList.add('dragging'); e.preventDefault(); });
  document.addEventListener('mousemove',e=>{
    if(!dragging) return;
    const w=Math.max(0,Math.min(e.clientX, window.innerWidth*0.8)); left.style.flexBasis=w+'px'; state.leftW=w;
  });
  document.addEventListener('mouseup',()=>{ if(dragging){ dragging=false; div.classList.remove('dragging'); save(); } });
  div.addEventListener('dblclick',()=>{
    const cur=parseInt(left.style.flexBasis)||300;
    if(cur>10){ prevW=cur; left.style.flexBasis='0px'; state.leftW=0; }
    else { left.style.flexBasis=(prevW||300)+'px'; state.leftW=prevW||300; }
    save();
  });
})();

setInterval(()=>{
  if(document.hidden) return;
  /* 修正：無條件每分鐘重畫，會喺用戶雙擊改緊時間／改緊名嗰陣直接殺死個 input。 */
  if(document.querySelector('.overlay.show')) return;
  if(calArea.querySelector('input')) return;
  renderCal();
}, 60000);


/* =========================================================
   🔒 訪客模式（Read Only）+ 📁 左面板收合
========================================================= */
(function(){
'use strict';
const $ = id => document.getElementById(id);
const GUEST_KEY = 'diarycal_guest_mode';
const LEFT_KEY  = 'diarycal_left_collapsed';
const PEPPER    = 'diarycal_guest_unlock_v1::';

let guestMode = false;   // 目前係咪訪客模式（本機狀態）
let unlockHash = '';     // 由 Firebase 讀返嚟嘅解鎖密碼 hash

/* ---------- SHA-256（加固定 pepper）---------- */
async function hashPw(pw){
  if(!window.crypto || !crypto.subtle){
    throw new Error('瀏覽器唔支援 Web Crypto，請用 https:// 網址（例如 GitHub Pages）開啟。');
  }
  const buf = new TextEncoder().encode(PEPPER + pw);
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,'0')).join('');
}

/* ---------- 輕量提示 ---------- */
function setRoStatus(elId, msg, bad){
  const e = $(elId); if(!e) return;
  e.className = 'aiStatus' + (msg ? ' show' : '') + (bad ? ' bad' : '');
  e.textContent = msg || '';
}
function toast(msg){
  const n = document.createElement('div');
  n.textContent = msg;
  n.style.cssText = 'position:fixed;top:62px;left:50%;transform:translateX(-50%);background:var(--q-amber);color:#fff;padding:7px 16px;border-radius:22px;font-size:13px;z-index:60;box-shadow:var(--shadow);white-space:nowrap;letter-spacing:1px';
  document.body.appendChild(n);
  setTimeout(()=>{ n.style.transition='opacity .4s'; n.style.opacity='0'; }, 1500);
  setTimeout(()=>n.remove(), 2000);
}
/* 外層同 AI IIFE 都有 44 處 call toast()，但佢哋 scope 上面睇唔到呢個 function。
   掛上 window 之後，window.onerror / actBtn 個 catch 先至真係彈到嘢出嚟。 */
window.toast = toast;

/* ---------- 訪客模式 UI 同步 ---------- */
function applyGuestUI(){
  document.body.classList.toggle('readonly', guestMode);
  /* 一入訪客模式就即刻閂咗 API 設定視窗：如果爸爸開住個視窗嗰陣切去訪客模式，
     單靠 CSS 收埋兩粒掣係唔會閂到個已經開咗嘅視窗，API Key 就會晾喺度。 */
  if(guestMode){
    try{ hide('aiSetModal'); }catch(e){}
    /* 篩選唔再係爸爸專用：Charlotte 有權決定自己睇邊個人嘅嘢，粒「🔎 篩選」訪客照出，
       收埋咗嘅只係篩選視窗入面粒「🎨 去改關鍵字同顏色」。
       ⚠️ 舊版喺呢度夾硬關篩選，而嗰句本身係壞嘅：kfSyncBtn() 住喺 AI 個 IIFE 入面，
       喺呢個 IIFE 叫係 ReferenceError，俾個 catch(e){} 食晒；而且成句冇 renderCal()，
       所以切模式嗰刻個時間表根本冇重畫，佢照樣見到篩剩嗰半份。
       而家唔靠「切模式關咗佢」，改為喺 kfApply() 度保證任何一版都唔會篩到一片空白。 */
  }
  /* 訪客模式：工作模板一律收埋。
     本身係有個「預設收埋」嘅，但佢記喺 localStorage（LEFT_KEY）度，即係跟部機唔跟身分——
     爸爸喺一部機撳開過一次之後，同一部機切去訪客模式，棵樹就照攤開晒。
     所以喺呢度硬收，同時記住爸爸原本係開住嘅，切返出去還原返，唔會偷偷改咗佢嘅偏好。
     連埋 CSS 收埋咗 #btnToggleLeft，Charlotte 撳唔返開。 */
  try{
    const _lp = document.getElementById('leftPane');
    if(_lp){
      if(guestMode){
        if(!_lp.classList.contains('collapsed')){ _lp.dataset.ownerOpen = '1'; _lp.classList.add('collapsed'); }
        _lp.style.flexBasis = '';
      }else if(_lp.dataset.ownerOpen === '1'){
        _lp.classList.remove('collapsed'); delete _lp.dataset.ownerOpen;
      }
      const _dv = document.getElementById('divider');
      if(_dv) _dv.classList.toggle('collapsed', _lp.classList.contains('collapsed'));
      const _tb = document.getElementById('btnToggleLeft');
      if(_tb) _tb.textContent = _lp.classList.contains('collapsed') ? '▶' : '◀';
    }
  }catch(e){}
  try{ if(window.renderChatTemplates) window.renderChatTemplates(); }catch(e){}
  try{ if(window.__sosRoleChanged) window.__sosRoleChanged(); }catch(e){}
  if(typeof syncRoNoticeH === 'function') setTimeout(syncRoNoticeH, 0);
  // 只要「已登入 + 唔係訪客模式」就顯示「訪客模式」掣
  // （未設密碼嗰陣，撳落去會自動彈出「設定解鎖密碼」視窗）
  const showGuestBtn = !guestMode && !!currentUser;
  $('btnGuest').style.display = showGuestBtn ? 'inline-block' : 'none';
}
function setGuestMode(on){
  guestMode = !!on;
  applyGuestUI();
  try{ localStorage.setItem(GUEST_KEY, guestMode ? '1' : '0'); }catch(e){}
}

/* ---------- 監聽 Firebase 嘅解鎖密碼 hash（跨裝置同步）---------- */
let unlockHashRef = null;
function watchUnlockHash(){
  /* 修正：原本每次 onAuthStateChanged 都 .on() 一次但從來冇 .off()，
     登入登出幾次就會叠幾個 listener，每次改動 callback 行幾次。 */
  if(unlockHashRef){ try{ unlockHashRef.off(); }catch(e){} unlockHashRef=null; }
  if(!currentUser || !dbRef){ unlockHash=''; applyGuestUI(); return; }
  try{
    unlockHashRef = dbRef.child('guestUnlockHash');
    unlockHashRef.on('value', snap=>{
      unlockHash = snap.val() || '';
      applyGuestUI();
    });
  }catch(e){}
}

/* 登入／登出變化：再加一個 listener（唔影響原本嗰個） */
auth.onAuthStateChanged(user=>{
  if(user){
    watchUnlockHash();
  } else {
    unlockHash = '';
    if(guestMode) setGuestMode(false); /* 登出就自動解除訪客模式 */
    applyGuestUI();
  }
});

/* 啟動時讀取本機嘅訪客模式狀態 */
try{ if(localStorage.getItem(GUEST_KEY)==='1') guestMode = true; }catch(e){}

/* ---------- 橙色提示條：唔好遮住時間表最尾嗰行 ---------- */
const RO_MIN_KEY = 'diarycal_ro_notice_mini';
function syncRoNoticeH(){
  const n = document.getElementById('roNotice');
  if(!n) return;
  const on = document.body.classList.contains('readonly');
  /* 度唔到（例如字體未載入好）就用返 36px 做保底，總之唔好變 0 */
  const h = on ? Math.max(36, Math.ceil(n.getBoundingClientRect().height)) : 0;
  document.documentElement.style.setProperty('--roH', h + 'px');
}
(function initRoNotice(){
  const n = document.getElementById('roNotice');
  if(!n) return;
  try{ if(localStorage.getItem(RO_MIN_KEY)==='1') n.classList.add('mini'); }catch(e){}
  const setMini = function(on){
    n.classList.toggle('mini', !!on);
    try{ localStorage.setItem(RO_MIN_KEY, on ? '1' : '0'); }catch(e){}
    syncRoNoticeH();
  };
  const btn = document.getElementById('roMin');
  if(btn) btn.onclick = function(e){ e.stopPropagation(); setMini(true); };
  n.onclick = function(){ if(n.classList.contains('mini')) setMini(false); };
  window.addEventListener('resize', syncRoNoticeH);
  window.addEventListener('orientationchange', function(){ setTimeout(syncRoNoticeH, 250); });
  if(window.ResizeObserver){
    try{ new ResizeObserver(syncRoNoticeH).observe(n); }catch(e){}
  }
  setTimeout(syncRoNoticeH, 0);
})();

applyGuestUI();

/* ---------- save() 封鎖：統一由 APP.guestBlockSave() 提供，供 core.js 同 ai-core.js 檢查 ---------- */
window.APP.guestBlockSave = function(){
  if(!guestMode) return false;
  const aiModalOpen = document.getElementById('aiModal') && document.getElementById('aiModal').classList.contains('show');
  const kidOK = (typeof kidWriteOn !== 'undefined') && kidWriteOn;
  if(!aiModalOpen && !kidOK){ toast('🔒 訪客模式：已經封鎖修改'); return true; }
  return false;
};
window.APP.toast = toast;

/* ---------- 全域攔截 dblclick 同 drag（防止快速點擊繞過）---------- */
document.addEventListener('dblclick', e=>{
  if(!guestMode) return;
  if(e.target.closest('.overlay, #hubView')) return; /* modal／學習角個框內放行 */
  e.preventDefault(); e.stopPropagation();
  toast('🔒 訪客模式：撳「解鎖編輯」先可以改');
}, true);
document.addEventListener('dragstart', e=>{
  if(!guestMode) return;
  e.preventDefault(); e.stopPropagation();
}, true);

/* ---------- 「訪客模式」掣 ---------- */
$('btnGuest').onclick = ()=>{
  if(!currentUser){ toast('請先登入 Google'); return; }
  if(!unlockHash){ openPwSet(); return; } /* 未設密碼 → 去設密碼 */
  if(!guestMode){
    setGuestMode(true);
    toast('👁 已經切換去訪客模式（唯讀）');
  }
};

/* ---------- 「解鎖編輯」掣 ---------- */
$('btnUnlock').onclick = ()=> openUnlock();

/* ---------- 設定／更改解鎖密碼 ---------- */
function openPwSet(){
  $('guestPwNew').value = ''; $('guestPwNew2').value = '';
  setRoStatus('guestPwSetStatus','');
  show('guestPwSetModal');
  setTimeout(()=>$('guestPwNew').focus(), 60);
}
$('guestPwSetCancel').onclick = ()=> hide('guestPwSetModal');
$('guestPwSetGo').onclick = async ()=>{
  const p1 = $('guestPwNew').value, p2 = $('guestPwNew2').value;
  /* 由 4 個字拉高到 8。原因：PEPPER 寫死喺公開 source 入面，
     4 個字嘅密碼就算 hash 咗，暴力破解都係幾秒鐘嘅事。 */
  if(p1.length < 8){ setRoStatus('guestPwSetStatus','密碼最少要 8 個字（建議 12 個以上）。',true); return; }
  if(p1 !== p2){ setRoStatus('guestPwSetStatus','兩次打嘅密碼唔一樣。',true); return; }
  if(!currentUser || !dbRef){ setRoStatus('guestPwSetStatus','要先登入 Google 先可以設定。',true); return; }
  setRoStatus('guestPwSetStatus','加密緊，請等陣…');
  try{
    const h = await hashPw(p1);
    await dbRef.child('guestUnlockHash').set(h);
    unlockHash = h; applyGuestUI();
    hide('guestPwSetModal');
    toast('✅ 解鎖密碼已經設定好，撳「訪客模式」就可以切換');
  }catch(e){ setRoStatus('guestPwSetStatus','儲存失敗：'+e.message,true); }
};

/* ---------- 解鎖 ---------- */
function openUnlock(){
  $('guestPwIn').value = '';
  setRoStatus('guestUnlockStatus','');
  show('guestUnlockModal');
  setTimeout(()=>$('guestPwIn').focus(), 60);
}
$('guestUnlockCancel').onclick = ()=> hide('guestUnlockModal');
$('guestUnlockGo').onclick = async ()=>{
  const pw = $('guestPwIn').value;
  if(!pw){ setRoStatus('guestUnlockStatus','請打解鎖密碼。',true); return; }
  setRoStatus('guestUnlockStatus','核對緊…');
  try{
    const h = await hashPw(pw);
    if(h === unlockHash){
      setGuestMode(false);
      hide('guestUnlockModal');
      toast('🔓 已經解鎖，可以編輯喇');
    } else {
      setRoStatus('guestUnlockStatus','密碼唔啱，再試多次。',true);
    }
  }catch(e){ setRoStatus('guestUnlockStatus','出錯：'+e.message,true); }
};
/* Enter 掣直接送出 */
$('guestPwIn').addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); $('guestUnlockGo').click(); } });
$('guestPwNew2').addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); $('guestPwSetGo').click(); } });

/* ---------- 左面板收合（桌面）---------- */
(function(){
  const btn = $('btnToggleLeft'), pane = $('leftPane'), div = $('divider');
  function syncBtn(){ btn.textContent = pane.classList.contains('collapsed') ? '▶' : '◀'; }
  function syncDivider(){ div.classList.toggle('collapsed', pane.classList.contains('collapsed')); }
  /* 預設收埋。呢個 panel 淨係喺「返工嗰個 Google 帳號」先用得着，
     日常（同埋 Charlotte 部 iPad）打開就係一嚿 300px 嘅白位。
     '0' = 用戶親手撳開過，先至保持打開；未撳過（null）或者 '1' 就收埋。
     手機／iPad 一樣照做，唔再淨係桌面先記。 */
  try{
    if(localStorage.getItem(LEFT_KEY) !== '0') pane.classList.add('collapsed');
  }catch(e){ pane.classList.add('collapsed'); }
  syncBtn(); syncDivider();

  btn.onclick = (e)=>{
    e.stopPropagation(); /* 唔好冒泡去 leftHead（避免手機 double-toggle） */
    const c = pane.classList.toggle('collapsed');
    pane.style.flexBasis = ''; /* 清除 divider 拖曳留下嘅 inline style，等 class 接管 */
    syncBtn(); syncDivider();
    try{ localStorage.setItem(LEFT_KEY, c ? '1' : '0'); }catch(e){}
  };
  /* 視窗縮放時重新同步 divider 顯示 */
  window.addEventListener('resize', syncDivider);
})();
})();

/* 啟動時執行一次 events 自動歸檔（非同步，唔阻礙首屏渲染） */
renderTree(); setView('day');
/* 訪客模式之下一律唔好歸檔。
   點解：archiveOldEvents() 真係有嘢搬就會 call save()，但訪客模式之下 save() 被包住咗，
   AI Modal 又未開 → 開機兩秒後會彈「🔒 訪客模式：已經封鎖修改」。
   Charlotte 見到會一頭霧水，而且歸檔本來就唔係佢要做嘅嘢，留返爸爸開機嗰陣做就得。 */
function autoArchiveIfOwner(){
  if(document.body.classList.contains('readonly')) return 0;
  const n = archiveOldEvents();
  /* 歸檔之後先清孤兒：歸檔會將舊 event 由 events 搬去 eventsArchive，
     而 hwGcOrphans 兩邊都當「存在」，所以次序點都唔會誤刪。 */
  try{ hwGcOrphans(); }catch(e){ console.warn('清孤兒失敗', e); }
  try{ fixBadEndTimes(); }catch(e){ console.warn('執完結時間失敗', e); }
  return n;
}
setTimeout(()=>{ try{ autoArchiveIfOwner(); }catch(e){ console.warn('歸檔失敗', e); } }, 2000);
/* 每日檢查一次（閒置時先做） */
setInterval(()=>{ if(document.hidden) return; try{ autoArchiveIfOwner(); }catch(e){} }, 24*60*60*1000);

/* ===== 螢幕唔識自己熄嘅保險 =====
   iPad 唔會因為 JS 計時器而唔瞓，但係只要有一條 getUserMedia stream 開住、
   或者有段 audio／video 播緊，iOS 就會當你睇緊嘢，一直唔熄屏。
   所以：一畫面唔見咗（切 app、熄屏、轉 tab），即刻收晒所有媒體。 */
function stopAllMedia(why){
  try{ if(window.APP && typeof window.APP.closeCam === 'function' && window.APP.hasCamStream && window.APP.hasCamStream()) window.APP.closeCam(); }catch(e){}
  try{ const v = document.getElementById('camVid');
       if(v && (v.srcObject || v.getAttribute('src') || !v.paused)){
         try{ v.pause(); }catch(e){} v.srcObject = null; v.removeAttribute('src'); v.load && v.load();
       } }catch(e){}
  try{ if(window.speechSynthesis && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) window.speechSynthesis.cancel(); }catch(e){}
  try{ if(typeof window.__hvStopMedia === 'function') window.__hvStopMedia(false); }catch(e){}
  try{ const tv = window.APP && window.APP.TTSV;
       if(tv){
         if(tv.keep){ clearInterval(tv.keep); tv.keep = null; }
         if(tv.audio){ try{ tv.audio.pause(); }catch(e){} tv.audio.src = ''; tv.audio = null; } } }catch(e){}
  if(why) console.info('🔇 停晒媒體：' + why);
}
window.stopAllMedia = stopAllMedia;
window.APP.stopAllMedia = stopAllMedia;
document.addEventListener('visibilitychange', function(){
  if(document.hidden) stopAllMedia('畫面收埋咗');
});
window.addEventListener('pagehide', function(){ stopAllMedia('離開頁面'); });

/* 診斷：想知係咪呢個 app 阻住個 iPad 瞓，喺 console 打 mediaCheck() */
window.mediaCheck = function(){
  const out = [];
  const _hasCam = !!(window.APP && window.APP.hasCamStream && window.APP.hasCamStream());
  const _tv = window.APP && window.APP.TTSV;
  try{ out.push('相機 stream：' + (_hasCam ? '⚠ 開住' : '冇')); }catch(e){}
  try{ const v = document.getElementById('camVid');
       out.push('camVid：' + (v && v.srcObject ? '⚠ 仲駁住 stream' : '冇') + (v && !v.paused ? '（播緊）' : '')); }catch(e){}
  try{ out.push('speechSynthesis：' + (window.speechSynthesis && window.speechSynthesis.speaking ? '⚠ 讀緊' : '冇')); }catch(e){}
  try{ out.push('TTS keep-alive timer：' + ((_tv && _tv.keep) ? '⚠ 仲行緊' : '冇')); }catch(e){}
  try{ out.push('TTS audio：' + ((_tv && _tv.audio) ? '⚠ 仲喺度' : '冇')); }catch(e){}
  const ms = Array.prototype.slice.call(document.querySelectorAll('video,audio'))
    .filter(function(m){ return !m.paused || m.srcObject; });
  out.push('播緊嘅 video/audio 元素：' + (ms.length ? ('⚠ ' + ms.length + ' 個') : '冇'));
  out.push('Wake Lock API：呢個 app 完全冇用');
  out.push('版本 build：' + BUILD);
  const t = out.join('\n');
  console.log(t);
  try{ toast(ms.length || _hasCam ? '⚠ 有媒體開住，睇 console' : '✓ 冇嘢阻住熄屏'); }catch(e){}
  return t;
};

/* ==================================================================
   💰 用量同餘額 —— 睇住啲錢去邊
   ------------------------------------------------------------------
   Coding Plan 係包月，唔使理。但睇相嗰條線（glm-5v-turbo）係按量收費，
   燒得幾快你完全睇唔到，直到有一日突然覆唔到。

   做法：
     · 每次 call 完，由 API 個 usage 攞返 input／cached input／output token
     · 用你自己填嘅官方標價（US$ / 1M token）算返個估價
     · 你隨時「報數」——話俾佢知而家餘額仲有幾多美金
     · 兩次報數之間，佢用實際跌幅同自己個估價對數，得出一個校正倍數
       （估價唔可能百分百準，但有咗校正倍數，之後嘅預測就會愈嚟愈貼）
     · 由最近嘅燒錢速度推算仲用得幾多日，唔夠就出聲叫你入錢
================================================================== */
(function(){
'use strict';

function ensureCost(){
  /* 唔准喺呢度叫 ensureAI()／fmtStamp()——嗰兩個住喺另一個 IIFE 入面，
     呢度靜態上睇落好似 call 得，實際行起上嚟係 ReferenceError。
     （撳「報數」出 "ensureAI is not defined" 就係咁嚟。）
     所以呢個模組只可以用頂層真係有嘅嘢，其餘自己搞掂。 */
  if(!state.ai || typeof state.ai !== 'object') state.ai = {};
  const a = state.ai;
  if(!a.cost || typeof a.cost !== 'object') a.cost = {};
  const c = a.cost;
  if(!c.rates || typeof c.rates !== 'object') c.rates = {};
  /* 預設用 Z.ai 官方標價（US$/1M）。glm-5v-turbo：入 1.2、cache 0.24、出 4 */
  const R = c.rates;
  ['chat','vis'].forEach(function(k){
    if(!R[k] || typeof R[k] !== 'object') R[k] = {};
  });
  if(R.vis.in   == null) R.vis.in   = 1.2;
  if(R.vis.cin  == null) R.vis.cin  = 0.24;
  if(R.vis.out  == null) R.vis.out  = 4;
  if(R.chat.in  == null) R.chat.in  = 0;      /* 包月：預設 0，唔想計就留返 0 */
  if(R.chat.cin == null) R.chat.cin = 0;
  if(R.chat.out == null) R.chat.out = 0;
  if(!Array.isArray(c.calls)) c.calls = [];   /* 每次 call 一條，只留最近 N 條 */
  if(!Array.isArray(c.marks)) c.marks = [];   /* 報數／入錢 */
  if(typeof c.factor !== 'number' || !isFinite(c.factor) || c.factor <= 0) c.factor = 1;
  return c;
}

const COST_MAX_CALLS = 800;    /* 夠計一兩個月，太多會谷大 state */

/* 邊一條線？睇相嗰個 model 唔同就當 vis。 */
function costKind(model){
  const m = String(model||'').toLowerCase();
  return /(-v|v-|vision|ocr|4\.6v|5v)/.test(m) ? 'vis' : 'chat';
}

function costRecord(model, usage){
  try{
    if(!usage) return;
    const c = ensureCost();
    const pt = Number(usage.prompt_tokens) || 0;
    const ct = Number(usage.completion_tokens) || 0;
    const cached = Number((usage.prompt_tokens_details && usage.prompt_tokens_details.cached_tokens) || 0);
    if(!pt && !ct) return;
    /* 張單要有 id：CostCloud 個 key 係「時間__id」——同一毫秒兩張單先唔會
       撞位；監聽收到自己嗰張嘅回音，都靠 id 認得返「呢張我有咗」唔會落兩次數 */
    const rec = {at:Date.now(), id:Math.random().toString(36).slice(2,8),
                 m:String(model||''), k:costKind(model),
                 i:Math.max(0, pt - cached), c:cached, o:ct};
    c.calls.push(rec);
    if(currentUser && !aiCostLegacy){
      /* 已登入＋搬完屋：張單自己寫落獨立節點（~90 byte），主 state 一啲
         都唔使郁。以前呢度係即刻 save()——每個 AI call 上傳成份 state
         （~89KB，滿 800 條會去到 ~153KB），每部在線機仲要回音下載一次；
         搬走 calls 就係為咗斬斷呢下。CostCloud／currentUser／aiCostLegacy
         都係頂層嘢，喺呢個 IIFE 望出去見到，作用域安全。
         唔剪 800 上限：個 cap 本來係為咗慳 state 大細，搬咗屋已經冇呢個
         需要；照剪反而會重演「好耐冇報數→舊單被剪→餘額靜靜雞計錯」嘅暗病 */
      CostCloud.put(rec);
    }else{
      /* 未登入（本機模式）／遷移未完成：100% 舊行為——連 calls 全份
         save()（本機落 localStorage；遷移期間跟 state 上雲，等遷移收尾
         執返）。800 上限淨係喺呢邊先剪，保護 localStorage 唔好脹爆 */
      if(c.calls.length > COST_MAX_CALLS) c.calls = c.calls.slice(-COST_MAX_CALLS);
      save();
    }
  }catch(e){ console.warn('costRecord', e); }
}

/* 一次 call 值幾多錢（美金，未校正） */
function costOf(rec){
  const R = ensureCost().rates[rec.k] || {};
  return ((rec.i||0) * (R.in||0) + (rec.c||0) * (R.cin||0) + (rec.o||0) * (R.out||0)) / 1e6;
}
function costSum(list){
  let usd = 0, i = 0, cc = 0, o = 0;
  list.forEach(function(r){ usd += costOf(r); i += r.i||0; cc += r.c||0; o += r.o||0; });
  return {usd:usd, in:i, cached:cc, out:o, calls:list.length};
}
const fmtUSD = function(v){
  const a = Math.abs(v);
  return 'US$' + (a < 0.01 ? v.toFixed(5) : a < 1 ? v.toFixed(4) : v.toFixed(2));
};
const fmtN = function(n){ return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
/* 同上：fmtStamp 攞唔到，自己寫一個細嘅。 */
const stamp = function(ms){
  try{
    const d = new Date(ms), p = function(x){ return String(x).padStart(2,'0'); };
    return (d.getMonth()+1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }catch(e){ return ''; }
};

/* ---------- 報數 ---------- */
function lastMark(){
  const c = ensureCost();
  const ms = c.marks.slice().sort(function(a,b){ return a.at - b.at; });
  return ms.length ? ms[ms.length-1] : null;
}
function callsSince(ts){
  return ensureCost().calls.filter(function(r){ return r.at > ts; });
}
/* 由最近一次報數計起，估算而家仲剩幾多 */
function estBalance(){
  const c = ensureCost(), m = lastMark();
  if(!m) return null;
  const spent = costSum(callsSince(m.at)).usd * (c.factor || 1);
  return {base:m, spent:spent, now:Math.max(0, m.balance - spent)};
}
/* 校正：上一次報數之後，實際跌咗幾多 vs 我估咗幾多 */
function recalibrate(newBalance, at){
  const c = ensureCost(), m = lastMark();
  if(!m) return null;
  const est = costSum(c.calls.filter(function(r){ return r.at > m.at && r.at <= at; })).usd;
  const real = m.balance - newBalance;
  if(est > 0.0005 && real > 0){
    const f = real / est;
    /* 唔好一次過跳晒，取平均，避免一次異常就搞亂晒 */
    c.factor = Math.min(5, Math.max(0.2, (c.factor + f) / 2));
    return {est:est, real:real, f:f, factor:c.factor};
  }
  return null;
}
/* 每日燒幾多（用最近 N 日實際紀錄） */
function burnPerDay(days){
  const c = ensureCost();
  days = days || 7;
  const from = Date.now() - days*86400000;
  const list = c.calls.filter(function(r){ return r.at >= from; });
  if(!list.length) return 0;
  const span = Math.max(1, (Date.now() - Math.min.apply(null, list.map(function(r){ return r.at; }))) / 86400000);
  return costSum(list).usd * (c.factor||1) / span;
}
function daysLeft(){
  const e = estBalance(); if(!e) return null;
  const b = burnPerDay(7);
  if(b <= 0) return null;
  return e.now / b;
}

/* ---------- 畫面 ---------- */
function costLine(usage, model){
  if(!usage) return '';
  const pt = Number(usage.prompt_tokens)||0, ct = Number(usage.completion_tokens)||0;
  const cached = Number((usage.prompt_tokens_details && usage.prompt_tokens_details.cached_tokens)||0);
  if(!pt && !ct) return '';
  const rec = {k:costKind(model), i:Math.max(0,pt-cached), c:cached, o:ct};
  const usd = costOf(rec) * (ensureCost().factor||1);
  return '入 ' + fmtN(pt) + (cached ? '（' + fmtN(cached) + ' 中 cache）' : '')
       + '　·　出 ' + fmtN(ct)
       + (usd > 0 ? ('　·　約 ' + fmtUSD(usd)) : '')
       + (rec.k === 'vis' ? '　·　睇相線（按量計費）' : '');
}

function renderCost(){
  const box = document.getElementById('costBody');
  if(!box) return;
  const c = ensureCost();
  const L = [];
  const today = costSum(callsSince(Date.now() - 86400000));
  const week  = costSum(callsSince(Date.now() - 7*86400000));
  const visT  = costSum(callsSince(Date.now() - 86400000).filter(function(r){ return r.k==='vis'; }));
  L.push('<div class="costRow"><b>過去 24 鐘</b>　' + today.calls + ' 次　·　入 ' + fmtN(today.in+today.cached)
         + '　·　出 ' + fmtN(today.out) + '　·　約 ' + fmtUSD(today.usd*(c.factor||1))
         + (visT.calls ? ('　（其中睇相 ' + visT.calls + ' 次，約 ' + fmtUSD(visT.usd*(c.factor||1)) + '）') : '') + '</div>');
  L.push('<div class="costRow"><b>過去 7 日</b>　' + week.calls + ' 次　·　約 ' + fmtUSD(week.usd*(c.factor||1)) + '</div>');

  const e = estBalance();
  if(!e){
    L.push('<div class="costRow costWarn">仲未報過數。喺下面填返你 Z.ai 戶口而家剩幾多美金，撳「報數」，之後就計到。</div>');
  }else{
    const d = daysLeft();
    const b = burnPerDay(7);
    L.push('<div class="costRow"><b>估計而家餘額</b>　' + fmtUSD(e.now)
           + '　<span class="subnote">（' + stamp(e.base.at) + ' 報咗 '
           + fmtUSD(e.base.balance) + '，之後估計用咗 ' + fmtUSD(e.spent) + '）</span></div>');
    if(b > 0){
      L.push('<div class="costRow"><b>燒錢速度</b>　約 ' + fmtUSD(b) + ' / 日'
             + (d != null ? ('　·　照呢個速度仲用得 <b>' + Math.floor(d) + ' 日</b>') : '') + '</div>');
      if(d != null && d < 7){
        L.push('<div class="costRow costWarn">⚠ 少過 7 日，準備入錢。</div>');
      }else if(e.now < 1){
        L.push('<div class="costRow costWarn">⚠ 餘額少過 US$1。</div>');
      }
    }
    if(Math.abs((c.factor||1) - 1) > 0.05){
      L.push('<div class="costRow subnote">校正倍數 ×' + (c.factor||1).toFixed(2)
             + '（用你報過嘅數同我嘅估價對出嚟。唔係 1 就代表標價填得唔啱，或者有啲收費我數唔到。）</div>');
    }
  }
  const ms = c.marks.slice().sort(function(a,b){ return b.at - a.at; }).slice(0,6);
  if(ms.length){
    L.push('<div class="costRow"><b>報數記錄</b></div>');
    ms.forEach(function(m){
      L.push('<div class="costRow subnote">· ' + stamp(m.at) + '　'
             + (m.type === 'topup' ? ('入咗 ' + fmtUSD(m.amount) + ' → ') : '餘額 ')
             + fmtUSD(m.balance) + (m.note ? ('　' + esc(m.note)) : '') + '</div>');
    });
  }
  box.innerHTML = L.join('');
}

/* ---------- 掛去畫面 ---------- */
function bindCost(){
  const $$ = function(id){ return document.getElementById(id); };
  if($$('costReport')) $$('costReport').onclick = function(){
    const v = parseFloat(($$('costBalance').value||'').trim());
    if(!isFinite(v) || v < 0){ toast('填返個數字（美金）'); return; }
    const c = ensureCost(), at = Date.now();
    const cal = recalibrate(v, at);
    c.marks.push({at:at, balance:v, type:'report', amount:0, note:''});
    if(c.marks.length > 60) c.marks = c.marks.slice(-60);
    save(); renderCost();
    $$('costBalance').value = '';
    toast(cal ? ('記低咗。我估用咗 ' + fmtUSD(cal.est) + '，實際用咗 ' + fmtUSD(cal.real)
                 + '，校正倍數調做 ×' + cal.factor.toFixed(2))
              : '記低咗餘額 ' + fmtUSD(v));
  };
  if($$('costTopup')) $$('costTopup').onclick = function(){
    const amt = parseFloat(($$('costAmount').value||'').trim());
    if(!isFinite(amt) || amt <= 0){ toast('填返你加咗幾多錢（美金）'); return; }
    const c = ensureCost(), e = estBalance();
    const before = e ? e.now : 0;
    c.marks.push({at:Date.now(), balance:before + amt, type:'topup', amount:amt, note:'加錢'});
    if(c.marks.length > 60) c.marks = c.marks.slice(-60);
    save(); renderCost();
    $$('costAmount').value = '';
    toast('記低咗。而家估計餘額 ' + fmtUSD(before + amt));
  };
  ['visIn','visCin','visOut','chatIn','chatCin','chatOut'].forEach(function(id){
    const n = $$('rate_' + id);
    if(!n) return;
    n.onchange = function(){
      const c = ensureCost();
      const kind = id.slice(0,3) === 'vis' ? 'vis' : 'chat';
      const key  = /In$/.test(id) ? 'in' : /Cin$/.test(id) ? 'cin' : 'out';
      c.rates[kind][key] = Math.max(0, parseFloat(n.value) || 0);
      save(); renderCost();
    };
  });
}
function fillCost(){
  const c = ensureCost(), $$ = function(id){ return document.getElementById(id); };
  const put = function(id, v){ if($$(id)) $$(id).value = (v == null ? '' : String(v)); };
  put('rate_visIn',  c.rates.vis.in);  put('rate_visCin', c.rates.vis.cin);  put('rate_visOut', c.rates.vis.out);
  put('rate_chatIn', c.rates.chat.in); put('rate_chatCin',c.rates.chat.cin); put('rate_chatOut',c.rates.chat.out);
  renderCost();
}

window.costRecord = costRecord;
window.costLine   = costLine;
window.renderCost = renderCost;
window.fillCost   = fillCost;
bindCost();
})();


/* 登記核心共用工具到 window.APP */
Object.assign(window.APP, {
  BUILD: BUILD, PIC_MAX_CH: PIC_MAX_CH,
  uid: uid, pad: pad, fmtDate: fmtDate, fmtTime: fmtTime, nowStr: nowStr, esc: esc,
  minutes: minutes, show: show, hide: hide, confirmBox: confirmBox,
  renderCal: renderCal, renderTree: renderTree, save: function(){ return save.apply(this, arguments); },
  kidLog: kidLog, kidWrite: kidWrite, evTrash: evTrash,
  admState: admState, admBar: admBar, admCompact: admCompact, admShut: admShut,
  admFoldHead: admFoldHead, admFolded: admFolded, admSetFold: admSetFold, admMatch: admMatch, admFiltering: admFiltering,
  _coreReady: true
});

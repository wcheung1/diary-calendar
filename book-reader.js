/* =========================================================================
   book-reader.js — 📕 睇書閱讀器、語音伴讀、聲音診斷與學霸稿懶載入（2026-12-17a 修正 bkLive 撞名改用 bkBookLive，解決管理睇書打唔到字／改唔到書）
   ========================================================================= */
/* =========================================================
   📕 睇書模式（第一期）
   爹哋貼一條「資料夾網址」，Charlotte 喺學習角撳封面就揭得到書。

   四條底線：
   ① 條 URL 喺訪客模式根本唔會寫入 DOM——同管理連結一樣。佢見到嘅係封面同書名。
   ② 唔准留白畫面。開唔到、CDN 去唔到、PDF 壞咗，一律出一句佢睇得明嘅嘢
      加粒「再試一次」。對一個七歲人嚟講，白畫面同「我撳錯咗」係同一件事。
   ③ 唔准講大話。爹哋貼完 URL 撳「🔍 檢查」嗰一刻就要知結果——
      唔可以話咗「加咗」，等 Charlotte 撳開先發現本書開唔到。
   ④ 佢篤錯咗出去，返嚟要接返上次嗰版（localStorage，逐部機獨立）。

   點解本書一定要擺喺同一個 origin（wcheung1.github.io）：
   pdf.js 要 fetch 個 PDF 嘅原始 bytes，跨 origin 就一定要對方送
   Access-Control-Allow-Origin，而 Google Drive／OneDrive 嗰種分享連結唔會送。
   同 origin 仲有第二個好處，第三期先食得着：canvas 唔會被 taint，
   所以 toDataURL() 攞得到孖頁嘅圖交俾睇相 model。
   時間表住喺 …/diary-calendar/，書擺喺 …/homework-hub/books/ —— origin 一樣。

   pdf.js 係**撳開一本書嗰陣先至載入**，唔喺開機載：
   佢唔睇書嗰日完全唔會為呢個功能畀過任何代價，而且 CDN 去唔到嗰陣
   淨係影響呢一個功能，唔會拖冧成個 app。
========================================================= */
(function(){
'use strict';
const el = id => document.getElementById(id);
const isGuest = () => document.body.classList.contains('readonly');
const say = m => { try{ window.toast(m); }catch(e){ console.warn(m); } };
const cut = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '…' : s; };

const BK_ROOT     = 'diary_calendar_book';
const BK_TARGET_W = 2000;   /* 一個孖頁畫成幾多 px 闊。2000×1400 RGBA ≈ 11MB，×6 ≈ 67MB。 */
const BK_CACHE    = 6;      /* spec 原本寫 12 個（≈100MB）——iPad Safari 會直接殺咗個 tab。 */
const BK_HI_MULT  = 2;      /* 放大到一定程度先重畫一次高清（150 DPI 放大會蒙） */
const BK_HI_AT    = 1.8;
const BK_COV_W    = 240;    /* 封面縮圖闊度。q 0.7 之下大約 15–30KB 一張。 */
const BK_SEEN_S   = 5;      /* 少過咁多秒＝「揭過」。⚠ 呢個只係**顯示**用嘅界線——
                               逐版嘅真實秒數一律照存（連 2 秒都存）。門檻係一個判斷，
                               判斷會變；資料掉咗就永遠攞唔返。 */
const BK_DWELL_CAP = 600;   /* 一次連續停留最多計 10 分鐘。佢擺低部 iPad 去食飯，
                               唔可以記「呢一版睇咗 3 個鐘」。 */
const BK_RATES    = [1, 1.5, 2];
const BK_SILENT   = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==';
const BK_EMPTY_CH = 20;     /* text.md 一版少過咁多字＝當佢抽唔到嘢（多數係成版一幅圖） */
const PDFJS_LIB   = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const PDFJS_WORK  = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

/* 三個狀態同管理連結一模一樣。特登唔另外發明一套字——爹哋唔應該學兩套。 */
const BK_ST = [{k:'live', name:'▶ 出咗街', note:'Charlotte 而家見到'},
               {k:'pool', name:'⏸ 池',     note:'儲住，未放出去'},
               {k:'arch', name:'📦 封存',   note:'睇完收起，第日放得返'}];
const BK_SUBJ = [
  {k:'chi',   name:'中文', color:'#d92d20'},
  {k:'eng',   name:'英文', color:'#1971c2'},
  {k:'math',  name:'數學', color:'#2f9e44'},
  {k:'sci',   name:'科學', color:'#e8590c'},
  {k:'hum',   name:'人文', color:'#0b7285'},
  {k:'other', name:'其他', color:'#6741d9'}
];
const bkSubjOf = k => BK_SUBJ.filter(x => x.k === k)[0] || BK_SUBJ[BK_SUBJ.length - 1];

/* ================= 資料 ================= */
/* 索引擺喺主 state（同 state.hub.items 一樣）：三十本書大約 6KB，
   而且順序、拖拉、undo、匯出全部即刻有得用。
   ⚠ 封面同 text.md 唔可以擺主 state——主 state 掛住全樹監聽，
     一張縮圖已經二十幾 KB，Charlotte 部機每次開機都要拖。
     嗰兩樣擺去平行節點 diary_calendar_book。 */
function ensureBooks(){
  if(!Array.isArray(state.books)) state.books = [];
  /* ⚠ 本來無論有冇垃圾都照 filter 一次——即係**每次都換咗個新 array**。
     任何「先攞個 array，中間又叫多次 ensureBooks()，然後改返嗰個 array」
     嘅寫法，改嘅就會係一個已經被人掉咗嘅舊 array，改完乜都唔會發生。
     bkNudge() 就中過呢個窿：▲▼ 撳落去 return true，但畫面完全冇郁。
     所以：真係有垃圾先至換，冇就原封不動。 */
  const clean = state.books.filter(x => x && typeof x === 'object');
  if(clean.length !== state.books.length) state.books = clean;
  state.books.forEach(function(x){
    if(!x.id) x.id = uid();
    if(typeof x.subj !== 'string' || !BK_SUBJ.some(y => y.k === x.subj)) x.subj = 'other';
    if(typeof x.cat   !== 'string') x.cat = '';
    if(typeof x.title !== 'string') x.title = '';
    if(typeof x.url   !== 'string') x.url = '';
    if(x.cover === undefined) x.cover = true;      /* 第 1 頁自己一版 */
    if(x.rtl   === undefined) x.rtl   = false;     /* 由左揭到右 */
    if(x.st !== 'live' && x.st !== 'pool' && x.st !== 'arch') x.st = 'pool';
    if(typeof x.pages !== 'number' || !(x.pages > 0)) x.pages = 0;
    /* 邊幾版有錄音。用**物理頁碼**，同 text.md 嘅 [PAGE::N]、同檔名 audio/pNN.mp3
       三樣共用同一套編號——所以你改 cover／rtl，錄音永遠唔會錯位。 */
    if(x.audW !== 2 && x.audW !== 3) x.audW = 2;
    /* 每本書一個偏移（秒）。MP3 開頭嗰段編碼器加嘅靜音係**固定**偏差，
       duration 攤唔到——填一次就搞掂。特登唔做「速度掣」：
       速度由 duration 自己啱返，做咗你反而要去調一樣本來會啱嘅嘢。 */
    if(typeof x.off !== 'number' || !isFinite(x.off)) x.off = 0;
    if(!Array.isArray(x.aud)) x.aud = [];
    x.aud = x.aud.filter(function(n){ return typeof n === 'number' && n > 0; });
    /* 🎓 學霸版：同一套規矩，另一個資料夾，補零自己偵測（兩個資料夾可以唔同套）。 */
    if(x.audW2 !== 2 && x.audW2 !== 3) x.audW2 = 2;
    if(!Array.isArray(x.aud2)) x.aud2 = [];
    x.aud2 = x.aud2.filter(function(n){ return typeof n === 'number' && n > 0; });
  });
  return state.books;
}
function bkItems(onlyLive){
  const list = ensureBooks();
  return onlyLive ? list.filter(x => x.st === 'live' && x.url && x.title) : list;
}
function bkSetSt(x, st){ if(x) x.st = (st === 'live' || st === 'arch') ? st : 'pool'; }
/* Charlotte 眼中嘅次序：科目跟 BK_SUBJ 排，分類跟第一次出現排，同一分類跟 array 次序。
   爹哋張管理表用**一模一樣**嘅次序，唔係佢拖完都唔知拖咗去邊。 */
function bkOrdered(st){
  const all = bkItems(false).filter(x => x.st === st);
  const out = [];
  BK_SUBJ.forEach(function(sj){
    const mine = all.filter(x => x.subj === sj.k);
    if(!mine.length) return;
    const cats = [];
    mine.forEach(function(x){ if(cats.indexOf(x.cat || '') < 0) cats.push(x.cat || ''); });
    cats.forEach(function(c){
      mine.filter(x => (x.cat || '') === c).forEach(function(x){ out.push({it:x, subj:sj, cat:c}); });
    });
  });
  return out;
}
/* 喺**佢見到嗰個次序**入面同隔籬嗰本調位。
   ⚠ 唔可以淨係喺 state.books 度前後行一格：中間隔住第二個科目／分類嘅書，
     行一格可能畫面上完全冇郁（因為顯示係分組嘅）。
     所以只同「同一個狀態 ＋ 同一科 ＋ 同一分類」嗰批換位——
     嗰批喺畫面上就係連續嘅。 */
function bkPeers(x){
  return ensureBooks().filter(function(y){
    return y.st === x.st && y.subj === x.subj && (y.cat || '') === (x.cat || '');
  });
}
function bkNudge(x, dir){
  const peers = bkPeers(x);           /* 呢句入面會叫 ensureBooks() */
  const a = ensureBooks();            /* 所以個 array 一定要喺佢之後先攞 */
  const k = peers.indexOf(x);
  const to = peers[k + dir];
  if(k < 0 || !to) return false;
  const i = a.indexOf(x), j = a.indexOf(to);
  if(i < 0 || j < 0) return false;
  a[i] = to; a[j] = x;
  return true;
}
function bkMove(fromId, toId, after){
  const a = ensureBooks();
  const fi = a.findIndex(x => x.id === fromId);
  if(fi < 0) return false;
  const item = a.splice(fi, 1)[0];
  const ti = a.findIndex(x => x.id === toId);
  if(ti < 0){ a.splice(fi, 0, item); return false; }
  a.splice(after ? ti + 1 : ti, 0, item);
  return true;
}

/* ---------- 網址 ---------- */
/* 收一條資料夾網址，一律補返尾巴嗰條斜線。
   貼咗成條 …/book.pdf 落嚟都收得返——佢一定會咁貼過一次。 */
function bkFolder(u){
  let t = String(u || '').trim();
  if(!t) return '';
  t = t.replace(/[?#].*$/, '');
  t = t.replace(/\/(book\.pdf|text\.md)$/i, '/');
  if(!/\/$/.test(t)) t += '/';
  return t;
}
function bkPdfUrl(b){ return bkFolder(b.url) + 'book.pdf'; }
function bkTxtUrl(b){ return bkFolder(b.url) + 'text.md'; }
/* 補零。⚠ 唔用頂層個 pad()——嗰個係為時鐘寫嘅（一定兩位），
   而書係可以超過 99 版。呢度自己補，而且唔封頂：
   　第 2 版 → p02　第 99 版 → p99　第 100 版 → p100　第 101 版 → p101
   即係「至少兩位，多過兩位就照寫」。 */
function bkPad(n, w){
  let s = String(n | 0);
  while(s.length < (w || 2)) s = '0' + s;
  return s;
}
/* audio/p02.mp3 —— 逐版一個檔，唔係逐個孖頁一個。
   ⚠ 呢個係第二期改咗嘅約定：本來諗住 p02-03.mp3（一個檔冚一個孖頁），
     但逐版一個至係啱：第 2 版有錄音、第 3 版冇，逐版嗰個表達得到，孖頁嗰個表達唔到。 */
/* audW 記住本書實際用緊幾多位（2 或者 3）。
   ⚠ 點解要記：你有啲書可能已經改咗名做 p007.mp3（三位補零，排序靚啲）。
     兩種我都收，但一本書入面要一致——檢查嗰陣試到邊種就記低邊種，
     之後播嗰陣照住嚟砌，唔會出現「檢查話有、播嗰陣 404」。 */
function bkAuUrl(b, p){ return bkFolder(b.url) + 'audio/p' + bkPad(p, (b && b.audW) || 2) + '.mp3'; }
function bkHasAu(b, p){ return !!(b && Array.isArray(b.aud) && b.aud.indexOf(p) >= 0); }
/* ---------- 🎓 學霸版錄音 ----------
   同一版兩段 MP3：普通（audio/）同學霸（audio-plus/，講多啲）。
   ⚠ 檔名一模一樣，淨係資料夾唔同——p01／p001 偵測照用同一套，兩個資料夾各自偵測。
   ⚠ 揀邊個係 Charlotte 自己揀（揀聽乜唔算設定），記喺部機，每本書一個。
   ⚠ 揀咗學霸但嗰版冇學霸版 → 播普通，照直講；反過嚟一樣。唔准扮。 */
const BK_PLUS_DIR = 'audio-plus/';
function bkHasAu2(b, p){ return !!(b && Array.isArray(b.aud2) && b.aud2.indexOf(p) >= 0); }
function bkHasAny(b, p){ return bkHasAu(b, p) || bkHasAu2(b, p); }
function bkHasPlus(b){ return !!(b && Array.isArray(b.aud2) && b.aud2.length); }
/* 10-31a William：「新書冇 read.txt、冇 audio/，淨係得 read-plus.txt 同 audio-plus/，可唔可以直接睇學霸版？」
   淨係得學霸版：開書直接用學霸模式、唔出「普通｜學霸」切換、標籤唔講「淨係有學霸版」。 */
function bkPlusOnly(b){ return bkHasPlus(b) && !(b && Array.isArray(b.aud) && b.aud.length); }
function bkAuUrl2(b, p){ return bkFolder(b.url) + BK_PLUS_DIR + 'p' + bkPad(p, (b && b.audW2) || 2) + '.mp3'; }
/* 呢一版實際會播邊個：'p'＝學霸、'n'＝普通、''＝冇錄音。 */
function bkVerFor(p){
  const b = RD.book;
  if(RD.mode === 'p' && bkHasAu2(b, p)) return 'p';
  if(bkHasAu(b, p)) return 'n';
  if(bkHasAu2(b, p)) return 'p';
  return '';
}
function bkUrlProblem(u){
  const t = bkFolder(u);
  if(!t) return '未填資料夾網址';
  if(!/^https:\/\//i.test(t)) return '一定要 https:// 開頭';
  let a;
  try{ a = new URL(t); }catch(e){ return '呢條唔似一條網址'; }
  if(/(^|\.)github\.com$/i.test(a.hostname))
    return 'github.com 嗰種 repo 網址攞唔到個檔。要用 Pages 網址，即係 xxx.github.io 嗰條。';
  if(a.origin !== location.origin)
    return '跨網域：' + a.origin + ' 要送 Access-Control-Allow-Origin 先攞到個 PDF，' +
           'Google Drive／OneDrive 嗰種分享連結一定唔得。擺入 ' + location.origin + ' 最穩陣。';
  return '';
}

/* ---------- 雲端（封面 ＋ text.md 切好嘅逐版） ---------- */
const BookCloud = {
  lastError:'', cov:{}, doc:{},
  ref(){
    try{
      if(!currentUser || !currentUser.uid || typeof db === 'undefined') return null;
      return db.ref(BK_ROOT + '/' + currentUser.uid);
    }catch(e){ return null; }
  },
  async covGet(id){
    if(this.cov[id] !== undefined) return this.cov[id];
    const r = this.ref(); if(!r){ this.lastError = '未登入 Google'; return null; }
    try{
      const sn = await r.child('cov/' + id).once('value');
      const v = sn.val();
      const d = (v && typeof v.d === 'string') ? v.d : null;
      this.cov[id] = d; this.lastError = ''; return d;
    }catch(e){ this.lastError = String((e && e.message) || e); return null; }
  },
  async covPut(id, d){
    const r = this.ref(); if(!r){ this.lastError = '未登入 Google'; return false; }
    try{ await r.child('cov/' + id).set({id:id, d:d}); this.cov[id] = d; this.lastError = ''; return true; }
    catch(e){ this.lastError = String((e && e.message) || e); return false; }
  },
  /* ⚠ 10-22a 改：以前係 set() 成個 doc/<id>——即係每撳一次 🔍 檢查，🖼 補圖筆記、你改過嘅筆記、
     雲端字幕全部一齊洗走。而家淨係改交入嚟嗰幾格（update）；值係 null 就刪走嗰格。 */
  async docPut(id, doc){
    const r = this.ref(); if(!r){ this.lastError = '未登入 Google'; return false; }
    try{
      await r.child('doc/' + id).update(doc);
      const o = this.doc[id] || (this.doc[id] = {});
      Object.keys(doc).forEach(function(k){ if(doc[k] === null) delete o[k]; else o[k] = doc[k]; });
      this.lastError = ''; return true;
    }
    catch(e){ this.lastError = String((e && e.message) || e); return false; }
  },
  async del(id){
    const r = this.ref(); if(!r) return false;
    try{
      await r.child('cov/' + id).remove();
      await r.child('doc/' + id).remove();
      delete this.cov[id]; delete this.doc[id];
      return true;
    }catch(e){ this.lastError = String((e && e.message) || e); return false; }
  }
};

/* ---------- text.md ----------
   分頁線 [PAGE::N] 係爹哋自己個 OCR script 寫落去嘅（唔係模型出嘅），
   所以佢係全份檔入面唯一保證統一嘅嘢。呢度**只認呢一樣**，
   一版入面點排、有冇表格、標題深淺，一律唔理——
   將來換咗 OCR 工具，只要分頁線唔變，呢度一個字都唔使改。
   ⚠ N 係 PDF 嘅物理頁碼（第 1 版＝封面），唔係書上面印嗰個頁碼。
     全個功能由頭到尾只用物理頁碼：MP3 檔名、Firebase key、畫面上「第 N 版」。
     兩套編號撈埋一齊，就會出現「差開六版」而又冇人睇得出嘅錯。 */
function bkParseText(md, pageCount){
  const src = String(md || '');
  const out = {pages:{}, found:[], gaps:[], empty:[], suspect:[], max:0};
  const re = /\[PAGE::(\d+)\]/g;
  const hits = [];
  let m;
  while((m = re.exec(src))) hits.push({n:parseInt(m[1], 10), s:m.index, e:re.lastIndex});
  for(let i = 0; i < hits.length; i++){
    const n = hits[i].n;
    if(!(n > 0)) continue;
    const body = src.slice(hits[i].e, i + 1 < hits.length ? hits[i + 1].s : src.length).trim();
    out.pages[n] = body;
    out.found.push(n);
    if(n > out.max) out.max = n;
    if(body.replace(/\s/g, '').length < BK_EMPTY_CH) out.empty.push(n);
    if(/F16_SUSPECT_REPETITION/.test(body)) out.suspect.push(n);
  }
  const top = Math.max(out.max, pageCount > 0 ? pageCount : 0);
  for(let n = 1; n <= top; n++) if(out.pages[n] === undefined) out.gaps.push(n);
  return out;
}

/* 掃全書，睇下邊幾版有錄音，同時決定本書用緊邊套補零。

   ⚠⚠ 舊版嘅錯（2026-09-12a 出過）：佢係「先用兩位掃全書，掃到有嘢就收工，
      掃唔到先改三位」。條線錯喺 **bkPad 對 100 或以上嘅頁碼，兩套補零出嚟
      一模一樣**——p100 就係 p100。
      所以一本用三位補零（p001…p099、p100…）嘅書：
      　· 兩位嗰轉：p001 起嘅版全部 404（因為砌出嚟係 p01），
      　　但去到第 100 版砌出 p100 —— **中咗**。
      　· 中咗即係 b.aud 唔空 → break → audW 留喺 2。
      　· 結果：第 1–99 版永遠搵唔到，第 100 版之後全部正常。
      症狀同 William 報嗰個一模一樣。

   而家嘅做法：**逐版試，兩套都試**，但只有「兩套名唔同」嗰啲版（即係細過 100）
   先有投票權——因為得嗰啲版分得出本書用緊邊套。 */
async function bkAuHead(url){
  try{
    const r = await fetch(url, {method:'HEAD', cache:'no-store'});
    return !!(r && r.ok);
  }catch(e){ return false; }
}
/* 逐版試一個資料夾。普通同學霸行同一個——唔好抄多份，第日修一邊漏一邊。 */
async function bkScanDir(base, pages, h){
  const list = [];
  let v2 = 0, v3 = 0;
  for(let p = 1; p <= (pages || 0); p++){
    const n2 = bkPad(p, 2), n3 = bkPad(p, 3);
    if(await h(base + n2 + '.mp3')){
      list.push(p);
      if(n2 !== n3) v2++;                 /* 一百版以上兩套同名，唔算票 */
    }else if(n2 !== n3 && await h(base + n3 + '.mp3')){
      list.push(p);
      v3++;
    }
  }
  return {list:list, w:(v3 > v2) ? 3 : 2};
}
async function bkScanAudio(b, head){
  const r = await bkScanDir(bkFolder(b.url) + 'audio/p', b.pages, head || bkAuHead);
  b.aud = r.list; b.audW = r.w;
  return b.aud;
}
async function bkScanPlus(b, head){
  const r = await bkScanDir(bkFolder(b.url) + BK_PLUS_DIR + 'p', b.pages, head || bkAuHead);
  b.aud2 = r.list; b.audW2 = r.w;
  return b.aud2;
}

/* ---------- 「呢版睇完喇」 ----------
   擺喺 diary_calendar_book/done/<書id>，**唔擺入 doc 入面**：
   doc 裝住成本書嘅 text.md（七十幾版就幾十 KB），而剔嘅記錄係
   開書嗰一刻就要有嘅。撈埋一齊，即係佢每次開書都要拖成份 OCR 落嚟。
   ⚠ Firebase 規則一個字都唔使改：diary_calendar_book 呢個節點早就有，
     規則管嘅係 $uid 嗰層，底下加幾多個子鍵都唔關規則事。 */
const BkDone = {
  cache:{},
  ref(id){
    try{
      if(!currentUser || !currentUser.uid || typeof db === 'undefined') return null;
      return db.ref(BK_ROOT + '/' + currentUser.uid + '/done/' + id);
    }catch(e){ return null; }
  },
  async load(id){
    if(this.cache[id]) return this.cache[id];
    const r = this.ref(id);
    if(!r){ this.cache[id] = {}; return this.cache[id]; }
    try{
      const sn = await r.once('value');
      this.cache[id] = sn.val() || {};
    }catch(e){ this.cache[id] = {}; }
    return this.cache[id];
  },
  async set(id, pages, on){
    const m = this.cache[id] || (this.cache[id] = {});
    const up = {};
    (pages || []).forEach(function(p){
      if(on) m[p] = 1; else delete m[p];
      up[p] = on ? 1 : null;
    });
    const r = this.ref(id);
    if(r){ try{ await r.update(up); }catch(e){} }
    return m;
  },
  async clear(id){
    this.cache[id] = {};
    const r = this.ref(id);
    if(r){ try{ await r.remove(); }catch(e){} }
  }
};
/* ⚠ 剔嘅單位係**一個孖頁**（即係佢見到嗰一版嘢），唔係逐頁。
   佢望住兩版，出兩個剔係考佢，唔係幫佢。
   但存返落去係**逐頁**存——同錄音檔名、text.md、字幕全部用同一套物理頁碼，
   噉之後你改 cover／rtl，重新分組都唔會錯位。
   ⚠ 冇錄音嗰啲版（封面、大圖頁）一樣剔得。唔准剔嘅話，
     「第一版未剔」永遠會停喺封面，成個機制就冇用。 */
function bkDoneOf(p){ return !!(RD.done && RD.done[p]); }
function bkSpreadDone(i){
  const sp = RD.spreads[(i === undefined) ? RD.idx : i] || [];
  return sp.length > 0 && sp.every(function(p){ return bkDoneOf(p); });
}
function bkFirstUndone(){
  for(let i = 0; i < RD.spreads.length; i++) if(!bkSpreadDone(i)) return i;
  return -1;                            /* -1 ＝ 成本書都剔晒 */
}
function bkDoneCount(){
  let n = 0;
  for(const k in (RD.done || {})) if(RD.done[k]) n++;
  return n;
}
function bkSyncDone(){
  const b = el('bkDoneBtn');
  if(!b) return;
  const on = bkSpreadDone();
  /* 字固定係「已經睇完」，剔定唔剔由 ☐／☑ 同底色講。
     舊版「☐ 睇完未／☑ 睇完喇」係一條問題，佢要讀兩次先知撳落去會點。 */
  b.textContent = on ? '☑ 已經睇完' : '☐ 已經睇完';
  b.classList.toggle('on', on);
  b.title = on ? '撳一下取消' : '睇完呢版就撳一下';
  const g = el('bkThGrid');
  if(g) g.querySelectorAll('.bkTh').forEach(function(d){
    d.classList.toggle('done', bkDoneOf(parseInt(d.dataset.p, 10)));
  });
}
async function bkDoneToggle(){
  if(!RD.book) return;
  const sp = RD.spreads[RD.idx] || [];
  if(!sp.length) return;
  const on = !bkSpreadDone();
  RD.done = await BkDone.set(RD.book.id, sp, on);
  bkSyncDone();
  bkHint(on ? ('第 ' + sp.join('、') + ' 版 —— 已經睇完 ☑') : '取消咗「已經睇完」', 1600);
  try{
    const byKid = isGuest();
    kidLog('book', (byKid ? '' : '🧑 爹哋試機 · ') +
      (on ? '☑ 已經睇完《' : '取消「已經睇完」《') + (RD.book.title || '') + '》第 ' + sp.join('、') + ' 版',
      {kind:'tick', bid:RD.book.id, page:sp[0], on:on, by:(byKid ? 'kid' : 'dad')});
  }catch(e){}
}

/* ---------- 🙋「請爹哋教」同打側角度：兩個逐頁嘅雲端小表 ----------
   ⚠ 唔好信 cache：佢喺 iPad 舉手，爹哋喺電腦要見到；爹哋教完清走，佢下次開書都要知。
     所以每次開書都去雲攞一次，攞唔到（或者等過 BK_CLOUD_MS）先用返 cache。
   ⚠ 唔可以因為網絡慢，本書就一直「開緊…」——所以一定有時限。
   ⚠ 寫唔到上雲就要**還原**同照講（北極星第二條：唔准話「話咗爹哋知」但其實冇存到）。
     等過時限仲未有回覆 → 'slow'：Firebase 會自己補傳，但要講明「未傳到」。
   ⚠ Firebase 規則一個字都唔使改：規則管 $uid 嗰層，底下加子鍵唔關佢事。 */
const BK_CLOUD_MS = 2500;
function bkWithin(p, ms, fb){
  return new Promise(function(res){
    let fin = false;
    const tm = setTimeout(function(){ if(!fin){ fin = true; res(fb); } }, ms);
    Promise.resolve(p).then(function(v){ if(!fin){ fin = true; clearTimeout(tm); res(v); } },
                           function(){  if(!fin){ fin = true; clearTimeout(tm); res(fb); } });
  });
}
function bkPageStore(sub){
  return {
    cache:{}, last:'',
    root(){
      try{
        if(!currentUser || !currentUser.uid || typeof db === 'undefined') return null;
        return db.ref(BK_ROOT + '/' + currentUser.uid + '/' + sub);
      }catch(e){ return null; }
    },
    async load(id){
      const r = this.root();
      if(r){
        const v = await bkWithin(r.child(String(id)).once('value')
                                  .then(function(sn){ return sn.val() || {}; }), BK_CLOUD_MS, null);
        if(v) this.cache[id] = v;
      }
      return this.cache[id] || (this.cache[id] = {});
    },
    /* 成個子樹一次過攞（書架同管理表用）。雲上面冇咗嗰本＝全部清咗。 */
    async all(){
      const r = this.root(), self = this;
      if(r){
        const v = await bkWithin(r.once('value').then(function(sn){ return sn.val() || {}; }), BK_CLOUD_MS, null);
        if(v){
          Object.keys(self.cache).forEach(function(k){ if(!(k in v)) self.cache[k] = {}; });
          Object.keys(v).forEach(function(k){ self.cache[k] = v[k] || {}; });
          return v;
        }
      }
      return Object.assign({}, self.cache);
    },
    /* val 係假（0／null）＝刪走嗰頁。一律逐頁存，同 done/ 一樣用 PDF 物理頁碼。 */
    async set(id, pages, val){
      const m = this.cache[id] || (this.cache[id] = {});
      const prev = {}, up = {};
      (pages || []).forEach(function(p){
        prev[p] = m[p];
        if(val) m[p] = val; else delete m[p];
        up[p] = val || null;
      });
      const undo = function(){
        Object.keys(prev).forEach(function(p){ if(prev[p] === undefined) delete m[p]; else m[p] = prev[p]; });
      };
      const r = this.root();
      if(!r){ undo(); this.last = 'fail'; return m; }
      let res;
      try{
        res = await bkWithin(r.child(String(id)).update(up)
                               .then(function(){ return 'ok'; }, function(){ return 'fail'; }), BK_CLOUD_MS, 'slow');
      }catch(e){ res = 'fail'; }
      if(res === 'fail') undo();
      this.last = res;
      return m;
    }
  };
}
const BkTeach = bkPageStore('teach');
const BkRot   = bkPageStore('rot');
let bkTeachAll = {};                   /* 管理表用：{書id:{頁:幾時舉手}} */

/* ---------- 🙋「請爹哋教」 ----------
   佢睇完聽完都唔明嘅版，自己舉手；爹哋返到嚟見到，再教佢。
   ⚠ 單位同「已經睇完」一樣係一個孖頁（佢見到嘅一版嘢），存返落去逐頁。
     但判斷用 some 唔用 every：孖頁入面有一版舉咗手，就係要爹哋理。
   ⚠ 兩個人都撳得：Charlotte 撳錯可以取消；爹哋教完撳一下清走。
     字唔同，因為對佢哋嚟講係兩件事（「等緊爹哋」／「佢想你教」）。
   ⚠ 入 Data Log（kind:'teach'）。type:'book' 喺 ctxText()／genRules() 成個剔走，
     匯出訪客對話只收 kind:'ask'——所以兩道閂自動行咗，唔使另外加。 */
function bkTeachOf(p){ return !!(RD.teach && RD.teach[p]); }
function bkSpreadTeach(i){
  const sp = RD.spreads[(i === undefined) ? RD.idx : i] || [];
  return sp.some(function(p){ return bkTeachOf(p); });
}
function bkFirstTeach(){
  for(let i = 0; i < RD.spreads.length; i++) if(bkSpreadTeach(i)) return i;
  return -1;
}
function bkTeachPages(m){
  return Object.keys(m || {}).filter(function(k){ return m[k]; })
    .map(Number).filter(function(n){ return n > 0; }).sort(function(a, b){ return a - b; });
}
function bkSyncTeach(){
  const b = el('bkTeachBtn');
  if(b){
    const on = bkSpreadTeach(), kid = isGuest();
    b.textContent = on ? (kid ? '🙋 等緊爹哋教' : '🙋 佢想你教') : '🙋 請爹哋教';
    b.classList.toggle('on', on);
    b.title = on ? (kid ? '爹哋返嚟會教你。撳錯咗就再撳一下取消' : '教完就撳一下清走')
                 : '呢版睇完聽完都唔明？撳一下，爹哋返嚟教你';
    b.setAttribute('aria-label', b.textContent);
  }
  const g = el('bkThGrid');
  if(g) g.querySelectorAll('.bkTh').forEach(function(d){
    d.classList.toggle('teach', bkTeachOf(parseInt(d.dataset.p, 10)));
  });
}
async function bkTeachToggle(){
  if(!RD.book) return;
  const sp = (RD.spreads[RD.idx] || []).slice();
  if(!sp.length) return;
  const b = RD.book, on = !bkSpreadTeach(), kid = isGuest();
  RD.teach = await BkTeach.set(b.id, sp, on ? Date.now() : 0);
  bkSyncTeach();
  const st = BkTeach.last, pg = '第 ' + sp.join('、') + ' 版';
  if(st === 'fail'){
    bkHint(kid ? '⚠ 而家傳唔到俾爹哋，同爹哋講聲' : '⚠ 寫唔到上雲（未登入／冇網），冇改到', 3200);
    return;
  }
  let msg = on ? (kid ? ('🙋 話咗爹哋知：' + pg) : ('🙋 標咗' + pg))
               : (kid ? '取消咗「請爹哋教」' : ('✓ 教咗，清走咗' + pg));
  if(st === 'slow') msg += '　（網絡慢緊，一陣自動傳上去）';
  bkHint(msg, 2400);
  if(!kid) bkTeachPoll().catch(function(){});   /* 頂部嗰粒掣即刻跟住變 */
  try{
    kidLog('book', (kid ? '' : (on ? '🧑 爹哋試機 · ' : '🧑 爹哋 · ')) +
      (on ? '🙋 請爹哋教《' : (kid ? '取消「請爹哋教」《' : '✓ 教咗《')) +
      (b.title || '') + '》' + pg,
      {kind:'teach', bid:b.id, page:sp[0], pages:sp, on:on, by:(kid ? 'kid' : 'dad')});
  }catch(e){}
}

/* ---------- 🙋 爹哋嗰邊：頂部一粒大橙掣 ----------
   舊版淨係喺書架封面角落有粒細牌，要揭開學習角先見到——William 話會走漏眼。
   而家：爹哋模式頂部出一粒橙色掣（有舉手先出），寫明幾多版，撳就直接揭開本書、帶去嗰版。
   ⚠ 資料由雲攞（佢喺 iPad 舉手，你喺電腦見到）：開機、返到呢個分頁、之後每 90 秒睇一次。
     唔用 .on() 長駐監聽：登入登出要記得 off()，呢個 app 俾叠 listener 咬過。
   ⚠ Charlotte 嗰邊唔出：CSS 同呢度兩度擋。 */
const BK_TEACH_POLL_MS = 90000;
function bkTeachSummary(m){
  const out = [];
  Object.keys(m || {}).forEach(function(id){
    const pg = bkTeachPages(m[id]); if(!pg.length) return;
    const b = (state.books || []).filter(function(x){ return x && x.id === id; })[0];
    if(!b) return;                      /* 本書已經刪咗：唔好出一粒撳落去冇嘢嘅掣 */
    let at = 0;
    pg.forEach(function(p){ at = Math.max(at, Number(m[id][p]) || 0); });
    out.push({b:b, pages:pg, at:at});
  });
  out.sort(function(a, b){ return b.at - a.at; });   /* 最新舉手嗰本行先 */
  return out;
}
function bkTeachAlertSync(m){
  const btn = el('btnTeachAlert'); if(!btn) return;
  const list = isGuest() ? [] : bkTeachSummary(m);
  btn.hidden = !list.length;
  if(!list.length){ btn.onclick = null; return; }
  const n = list.reduce(function(a, x){ return a + x.pages.length; }, 0);
  btn.textContent = '🙋 Charlotte 想你教（' + n + ' 版）';
  btn.title = list.map(function(x){ return '《' + (x.b.title || '') + '》第 ' + x.pages.join('、') + ' 版'; }).join('\n') +
              '\n\n撳一下就揭開' + (list.length > 1 ? '最新舉手嗰本' : '本書') + '，帶你去嗰版';
  btn.onclick = function(){ bkOpen(list[0].b); };
}
async function bkTeachPoll(){
  if(isGuest() || !currentUser){ bkTeachAlertSync({}); return; }
  bkTeachAll = (await BkTeach.all()) || {};
  bkTeachAlertSync(bkTeachAll);
}

/* ---------- 🖼 存圖：一版存做 JPG ----------
   · Charlotte：**作業唔俾存**（分類有「作業」兩個字就當係）；其餘照存。爹哋：乜都存得。
   · iPad：行分享表，佢撳「儲存影像」就入「相片」；電腦：直接下載。
   ⚠ 先畫好張圖、先至俾佢揀：iPad 個分享表一定要喺「撳落去嗰一下」即刻叫，
     中間等畫圖（半秒一秒）Safari 就會當唔係佢撳嘅，彈唔出。
   ⚠ 張圖淨係喺記憶體；唔會寫落 repo、唔會寫落 Firebase。 */
const BK_SAVE_W = 2000, BK_SAVE_Q = 0.9;
let bkSaveJob = null;
function bkIsHomework(b){ return /作業/.test(String((b && b.cat) || '')); }
function bkSaveAllowed(b){ return !!b && (!isGuest() || !bkIsHomework(b)); }
function bkSaveSync(){ const btn = el('bkSaveBtn'); if(btn) btn.hidden = !bkSaveAllowed(RD.book); }
/* 同 AI 嗰個 IIFE 入面嗰個判斷一樣（跨 IIFE 叫唔到；兩行嘢唔值得開一道門）。iPadOS 會扮 Mac。 */
function bkIsIOS(){
  const ua = String(navigator.userAgent || '');
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1);
}
function bkDataUrlBlob(d){
  const s = String(d), i = s.indexOf(',');
  const bin = atob(s.slice(i + 1));
  const u = new Uint8Array(bin.length);
  for(let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
  return new Blob([u], {type:'image/jpeg'});
}
function bkSaveName(b, p){
  /* iPad／Windows 檔名唔收嘅字換做 _，頭尾嘅 _ 剪走（唔係「書名?」會變「書名__第3版」）。 */
  const nm = String((b && b.title) || '').replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || '書';
  return nm + '_第' + p + '版.jpg';
}
/* 一個孖頁入面，邊版喺畫面邊一邊——跟打側之後嘅真位置講（轉咗 90 度就係上／下）。
   次序：左／上嗰版行先。 */
function bkSaveOrder(sp){
  const q = RD.rects.filter(function(r){ return sp.indexOf(r.p) >= 0; });
  const at = q.map(function(r){
    const x = bkPageRect(r);
    return {p:r.p, cx:x.left + x.width / 2, cy:x.top + x.height / 2};
  });
  if(at.length < 2) return sp.map(function(p){ return {p:p, side:''}; });
  const flat = Math.abs(at[1].cx - at[0].cx) >= Math.abs(at[1].cy - at[0].cy);
  at.sort(function(a, b){ return flat ? (a.cx - b.cx) : (a.cy - b.cy); });
  return at.map(function(a, i){ return {p:a.p, side:flat ? (i ? '右邊' : '左邊') : (i ? '下面' : '上面')}; });
}
function bkSaveLabel(o, ready){
  return (o.side ? o.side + ' · ' : '') + '第 ' + o.p + ' 版' + (ready ? '' : '（準備緊…）');
}
function bkSaveClose(){
  bkSaveJob = null;
  const box = el('bkSave');
  if(box){ box.classList.remove('show'); box.innerHTML = ''; }
}
async function bkSaveOpen(){
  const b = RD.book;
  if(!b || !RD.doc) return;
  if(!bkSaveAllowed(b)){ bkHint('作業唔可以存做圖片', 2000); return; }
  const sp = (RD.spreads[RD.idx] || []).slice();
  const box = el('bkSave');
  if(!sp.length || !box) return;
  const order = bkSaveOrder(sp), job = {id:b.id, items:{}};
  bkSaveJob = job;
  box.innerHTML = '';
  const h = document.createElement('div');
  h.className = 'bkSaveT'; h.textContent = '存邊一版做圖片？';
  box.appendChild(h);
  order.forEach(function(o){
    const bt = document.createElement('button');
    bt.type = 'button'; bt.className = 'bkSaveGo'; bt.dataset.p = o.p;
    bt.disabled = true; bt.textContent = bkSaveLabel(o, false);
    bt.onclick = function(){ bkSaveGo(o.p); };
    box.appendChild(bt);
  });
  const x = document.createElement('button');
  x.type = 'button'; x.className = 'bkSaveX'; x.textContent = '✕ 唔存';
  x.onclick = bkSaveClose;
  box.appendChild(x);
  box.classList.add('show');
  const deg = bkRotOf();
  for(const o of order){
    const bt = box.querySelector('.bkSaveGo[data-p="' + o.p + '"]');
    try{
      const d = await bkPageJpeg(RD.doc, o.p, deg, {w:BK_SAVE_W, q:BK_SAVE_Q});
      if(bkSaveJob !== job) return;     /* 閂咗、揭咗版 */
      job.items[o.p] = {blob:bkDataUrlBlob(d), name:bkSaveName(b, o.p)};
      if(bt){ bt.disabled = false; bt.textContent = bkSaveLabel(o, true); }
    }catch(e){
      if(bkSaveJob !== job) return;
      if(bt) bt.textContent = '第 ' + o.p + ' 版（畫唔到）';
    }
  }
}
function bkSaveDownload(it){
  const u = URL.createObjectURL(it.blob);
  const a = document.createElement('a');
  a.href = u; a.download = it.name; a.style.display = 'none';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function(){ try{ URL.revokeObjectURL(u); }catch(e){} }, 60000);
}
function bkSaveGo(p){
  const job = bkSaveJob, b = RD.book;
  if(!job || !b || job.id !== b.id) return;
  if(!bkSaveAllowed(b)) return;        /* 再擋一次：唔信粒掣收埋咗就算 */
  const it = job.items[p]; if(!it) return;
  const kid = isGuest();
  const log = function(how){
    try{
      kidLog('book', (kid ? '' : '🧑 爹哋 · ') + '🖼 存咗《' + (b.title || '') + '》第 ' + p + ' 版做圖片',
             {kind:'save', bid:b.id, page:p, how:how, by:(kid ? 'kid' : 'dad')});
    }catch(e){}
  };
  let f = null;
  try{ f = new File([it.blob], it.name, {type:'image/jpeg'}); }catch(e){}
  if(bkIsIOS() && f && navigator.share && navigator.canShare && navigator.canShare({files:[f]})){
    navigator.share({files:[f]}).then(function(){
      log('share'); bkSaveClose();
      bkHint('🖼 存好喇（揀咗「儲存影像」就喺「相片」度）', 2800);
    }, function(e){
      if(e && e.name === 'AbortError'){ bkHint('冇存', 1400); return; }   /* 佢撳咗取消：個框留低俾佢再揀 */
      bkSaveDownload(it); log('download'); bkSaveClose();
      bkHint('🖼 下載咗：' + it.name, 2400);
    });
    return;
  }
  bkSaveDownload(it); log('download'); bkSaveClose();
  bkHint('🖼 下載咗：' + it.name, 2400);
}

/* ---------- 逐字稿（字幕） ----------
   ⚠ 同 text.md 係兩份唔同嘅嘢，唔可以溝埋：
     text.md ＝ 書上面**印住**嘅字（OCR 出嚟），AI 答問題用嗰份。
     read.txt ＝ 爹哋寫俾人**讀出嚟**嘅稿，字幕用嗰份。
     「這一頁不用聽，翻到下一頁」呢句書上面根本冇。 */
function bkParseRead(txt){
  const src = String(txt || '');
  const out = {pages:{}, found:[]};
  const re = /===\s*PAGE\s*(\d+)\s*===/gi;
  const hits = [];
  let m;
  while((m = re.exec(src))) hits.push({n:parseInt(m[1], 10), e:re.lastIndex});
  for(let i = 0; i < hits.length; i++){
    const n = hits[i].n;
    if(!(n > 0)) continue;
    let body = src.slice(hits[i].e, i + 1 < hits.length ? src.indexOf('===', hits[i].e) : src.length);
    body = body.replace(/===\s*END\s*===[\s\S]*$/i, '').trim();
    if(!body) continue;
    out.pages[n] = body;
    out.found.push(n);
  }
  return out;
}
/* 切句。逐句就係字幕嘅一行，亦都係「撳落去由嗰句聽起」嘅單位。 */
function bkSubSplit(txt){
  return String(txt || '')
    .split(/(?<=[。！？；!?;])|\n+/)
    .map(function(s){ return s.trim(); })
    .filter(Boolean);
}
/* 按**條 MP3 真實嘅總長度**攤開，唔估語速。
   ⚠ 所以你用 0.75 倍速整檔、曉曉讀快讀慢、又或者 Charlotte 撳 ×1.5，
     全部唔使理：playbackRate 只係改把聲行得幾快，
     audio.currentTime 報返嘅一直都係「媒體時間」，同 duration 同一把尺。
   ⚠ 每揭一版就係一條新 MP3、一個新 duration —— 誤差唔會累積落去。 */
function bkSubCues(lines, dur, off){
  const L = Array.isArray(lines) ? lines : [];
  const d = (dur > 0) ? dur : 0;
  const w = L.map(function(s){ return Math.max(1, String(s).replace(/\s/g, '').length); });
  const tot = w.reduce(function(a, b){ return a + b; }, 0) || 1;
  const out = [];
  let acc = 0;
  for(let i = 0; i < L.length; i++){
    const st = (acc / tot) * d + (off || 0);
    acc += w[i];
    out.push({t:st, e:(acc / tot) * d + (off || 0), s:L[i]});
  }
  return out;
}
function bkSubAt(cues, t){
  if(!cues || !cues.length) return -1;
  for(let i = cues.length - 1; i >= 0; i--) if(t >= cues[i].t) return i;
  return 0;
}

/* ---------- 頁 → 孖頁 ----------
   呢兩條係成個功能嘅心臟，只可以寫一次：閱讀、縮圖、跳頁、將來嘅錄音對位
   全部行返呢兩條，唔會出現「睇嘅時候啱、跳頁嗰陣調轉」。 */
function bkBuildSpreads(pageCount, cover){
  const out = [];
  let p = 1;
  if(!(pageCount > 0)) return out;
  if(cover){ out.push([1]); p = 2; }
  for(; p <= pageCount; p += 2) out.push(p + 1 <= pageCount ? [p, p + 1] : [p]);
  return out;
}
/* rtl 只掉轉**孖頁**，唔掂單頁。直排中文書、日文漫畫由右揭到左，細頁數擺右邊。 */
function bkVisualOrder(spread, rtl){
  return (rtl && spread.length === 2) ? [spread[1], spread[0]] : spread.slice();
}
function bkSpreadOfPage(spreads, pageNo){
  for(let i = 0; i < spreads.length; i++) if(spreads[i].indexOf(pageNo) >= 0) return i;
  return -1;
}

/* ================= pdf.js（撳開先載） ================= */
let pdfReady = null;
function loadPdfJs(){
  if(pdfReady) return pdfReady;
  pdfReady = new Promise(function(res, rej){
    if(window.pdfjsLib){ res(window.pdfjsLib); return; }
    const s = document.createElement('script');
    s.src = PDFJS_LIB;
    s.onload = function(){
      if(!window.pdfjsLib){ rej(new Error('pdf.js 載入咗但攞唔到')); return; }
      try{ window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORK; }catch(e){}
      res(window.pdfjsLib);
    };
    /* ⚠ 唔可以靜靜雞死。CDN 俾人擋咗（公司網絡、廣告攔截）喺呢度先發現，
       而且要講得出係「攞唔到個睇書工具」而唔係「本書壞咗」。 */
    s.onerror = function(){ pdfReady = null; rej(new Error('攞唔到 pdf.js（' + PDFJS_LIB + '）')); };
    document.head.appendChild(s);
  });
  return pdfReady;
}
async function bkOpenDoc(url){
  const lib = await loadPdfJs();
  return await lib.getDocument({url:url}).promise;
}
/* 畫一版落一個新 canvas。填白底係硬要求：PDF 透明位唔填白就會變黑。 */
async function bkPageCanvas(doc, n, scale){
  const pg = await doc.getPage(n);
  const vp = pg.getViewport({scale:scale});
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(vp.width));
  c.height = Math.max(1, Math.round(vp.height));
  const cx = c.getContext('2d');
  cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, c.width, c.height);
  await pg.render({canvasContext:cx, viewport:vp}).promise;
  return c;
}

/* ================= 閱讀器 ================= */
const RD = {
  book:null, doc:null, pageCount:0, spreads:[], idx:0,
  scale:1, cache:new Map(), busy:0, natW:0, natH:0, hintT:0, hi:false,
  rects:[], dwell:{}, heard:{}, dwellAt:0, dwellSp:null, inset:null, done:{},
  teach:{}, rot:0, rotMap:{}, rotTmp:{},
  heard2:{}, mode:'n'                 /* 學霸版聽咗幾多；而家揀緊 'n'／'p' */
};
const VW = {z:1, fit:1, x:0, y:0};

function bkStage(){ return el('bkStage'); }
function bkWrapEl(){ return el('bkWrap'); }
function bkBusy(on, msg){
  const b = el('bkBusy'); if(!b) return;
  b.textContent = msg || '畫緊…';
  b.style.display = on ? 'flex' : 'none';
}
/* 「未剔嗰版喺第 N 版，去唔去？」——一粒掣，唔撳就唔會郁佢。 */
function bkJump(i, lab){
  const h = el('bkHint');
  if(!h) return;
  const sp = RD.spreads[i] || [];
  if(!sp.length) return;
  clearTimeout(RD.hintT);
  h.innerHTML = '';
  h.style.display = ''; h.style.opacity = '1'; h.style.pointerEvents = 'auto';
  const s = document.createElement('span');
  s.textContent = lab || ('仲未剔「已經睇完」嘅喺第 ' + sp[0] + ' 版　');
  h.appendChild(s);
  const b = document.createElement('button');
  b.type = 'button';
  b.style.cssText = 'border:1px solid #fff;background:transparent;color:#fff;' +
    'border-radius:999px;padding:4px 12px;font-size:13px;cursor:pointer';
  b.textContent = '⏭ 去嗰度';
  b.onclick = function(){ h.style.display = 'none'; h.style.pointerEvents = 'none'; bkShow(i); };
  h.appendChild(b);
  RD.hintT = setTimeout(function(){
    h.style.opacity = '0';
    setTimeout(function(){ h.style.display = 'none'; h.style.pointerEvents = 'none'; }, 520);
  }, 6000);
}
function bkHint(msg, ms){
  const h = el('bkHint'); if(!h) return;
  clearTimeout(RD.hintT);
  if(!msg){ h.style.display = 'none'; return; }
  h.style.pointerEvents = 'none';
  h.textContent = msg; h.style.display = ''; h.style.opacity = '1';
  RD.hintT = setTimeout(function(){ h.style.opacity = '0';
    setTimeout(function(){ h.style.display = 'none'; }, 520); }, ms || 2600);
}
/* 出唔到書就要出一句佢睇得明嘅嘢加粒掣，唔准淨係一片黑。 */
function bkFail(msg, detail, retry){
  const w = bkWrapEl(); if(!w) return;
  bkBusy(false);
  w.style.transform = ''; w.style.width = ''; w.style.height = '';
  RD.natW = RD.natH = 0;
  w.innerHTML = '';
  const box = document.createElement('div');
  box.style.cssText = 'max-width:min(520px,86vw);margin:14vh auto 0;background:var(--panel);' +
    'border-radius:12px;padding:18px 20px;color:var(--ink);font-size:15px;line-height:1.7';
  const p = document.createElement('p');
  p.style.margin = '0 0 10px';
  p.textContent = msg;
  box.appendChild(p);
  if(detail && !isGuest()){
    const d = document.createElement('p');
    d.style.cssText = 'margin:0 0 10px;font-size:12px;color:var(--muted);word-break:break-all';
    d.textContent = detail;
    box.appendChild(d);
  }
  if(typeof retry === 'function'){
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn primary'; b.textContent = '↻ 再試一次';
    b.onclick = retry;
    box.appendChild(b);
  }
  w.appendChild(box);
}

function bkCacheKey(i, hi){ return i + (hi ? '|hi' : '|lo'); }
async function bkCanvasFor(i, hi){
  const key = bkCacheKey(i, hi);
  if(RD.cache.has(key)) return RD.cache.get(key);
  const sp = RD.spreads[i];
  if(!sp) return null;
  const order = bkVisualOrder(sp, !!RD.book.rtl);
  const sc = RD.scale * (hi ? BK_HI_MULT : 1);
  const cvs = [];
  for(let k = 0; k < order.length; k++) cvs.push(await bkPageCanvas(RD.doc, order[k], sc));
  const gap = cvs.length > 1 ? Math.max(2, Math.round(sc * 6)) : 0;
  const H = cvs.reduce(function(a, c){ return Math.max(a, c.height); }, 1);
  const W = cvs.reduce(function(a, c){ return a + c.width; }, 0) + gap * (cvs.length - 1);
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const ox = out.getContext('2d');
  ox.fillStyle = '#ffffff'; ox.fillRect(0, 0, W, H);
  /* 記低每一版喺呢個 canvas 上面佔咗邊一橫段。篤落去嗰陣就係靠呢個
     分到佢想聽左邊嗰版定右邊嗰版。用實際頁碼做 key，所以 rtl 都唔會撈亂。 */
  const rects = [];
  let x = 0;
  cvs.forEach(function(c){
    /* 打直置中：掃描書兩頁高度成日差幾個 pixel，唔置中就一高一低好核突。 */
    ox.drawImage(c, x, Math.round((H - c.height) / 2));
    rects.push({p:order[cvs.indexOf(c)], x0:x, x1:x + c.width});
    x += c.width + gap;
    c.width = c.height = 0;      /* 即刻放走子 canvas 嘅記憶體。手機好緊要。 */
  });
  out.__rects = rects;
  RD.cache.set(key, out);
  /* 爆咗就刪最舊插入嗰個，但**唔准刪緊睇緊嗰個**——刪咗就會即刻重畫，
     跟住又爆，變成一路畫一路刪。 */
  const keep = [bkCacheKey(RD.idx, false), bkCacheKey(RD.idx, true), key];
  while(RD.cache.size > BK_CACHE){
    let victim = null;
    for(const k of RD.cache.keys()){ if(keep.indexOf(k) < 0){ victim = k; break; } }
    if(victim === null) break;
    const old = RD.cache.get(victim);
    RD.cache.delete(victim);
    try{ old.width = old.height = 0; }catch(e){}
  }
  return out;
}

/* ===== 打側 =====
   #bkWrap 個 transform：translate(x,y) scale(z) translate(ox,oy) rotate(deg)，transform-origin 0 0。
   rotate 之後成幅嘢走咗去負數區，要用 (ox,oy) 推返入去：
   　90° → (H, 0)　　180° → (W, H)　　270° → (0, W)
   ⚠ 轉 90／270 之後，畫面上嘅闊同高係**調轉**嘅。fit、clamp、撥頁判斷、紅框、篤邊一版，
     全部要用「打側之後」嘅尺寸，唔可以再直接用 natW／natH。
   ⚠ 只轉「望落去點擺」：頁數、撥左撥右嘅前進方向、錄音、字幕、剔，一樣都唔郁。 */
function bkRotOf(){ const d = RD.rot | 0; return ((d % 360) + 360) % 360; }
function bkSwap(){ const d = bkRotOf(); return d === 90 || d === 270; }
function bkViewW(){ return bkSwap() ? RD.natH : RD.natW; }
function bkViewH(){ return bkSwap() ? RD.natW : RD.natH; }
function bkRotOff(){
  const d = bkRotOf();
  if(d === 90)  return {x:RD.natH, y:0};
  if(d === 180) return {x:RD.natW, y:RD.natH};
  if(d === 270) return {x:0, y:RD.natW};
  return {x:0, y:0};
}
/* 唯一一個砌 transform 嘅地方。冇打側嗰陣出嚟同舊版一字不差。 */
function bkXform(){
  const o = bkRotOff(), d = bkRotOf();
  return 'translate(' + Math.round(VW.x) + 'px,' + Math.round(VW.y) + 'px) scale(' + VW.z + ')' +
         (d ? (' translate(' + o.x + 'px,' + o.y + 'px) rotate(' + d + 'deg)') : '');
}
/* canvas 座標 → 畫面座標：一版嘢喺畫面上佔咗邊一嚿（紅框用）。 */
function bkPageRect(q){
  const d = bkRotOf(), z = VW.z, W = RD.natW, H = RD.natH, w = q.x1 - q.x0;
  if(d === 90)  return {left:VW.x, top:VW.y + q.x0 * z, width:H * z, height:w * z};
  if(d === 180) return {left:VW.x + (W - q.x1) * z, top:VW.y, width:w * z, height:H * z};
  if(d === 270) return {left:VW.x, top:VW.y + (W - q.x1) * z, width:H * z, height:w * z};
  return {left:VW.x + q.x0 * z, top:VW.y, width:w * z, height:H * z};
}
/* 畫面座標（除咗 z）→ canvas 嘅橫軸：篤咗邊一版。 */
function bkUnrotX(u, v){
  const d = bkRotOf();
  if(d === 90)  return v;
  if(d === 180) return RD.natW - u;
  if(d === 270) return RD.natW - v;
  return u;
}
function bkClamp(){
  const st = bkStage(); if(!st) return;
  /* 問答開住嗰陣，可視範圍細咗一忽（個 box 佔咗）。唔扣走就會 clamp 到
     佢望緊嗰版被推咗入個 box 下面。 */
  const _i = RD.inset || {r:0, b:0};
  const sw = st.clientWidth - _i.r, sh = st.clientHeight - _i.b;
  const cw = bkViewW() * VW.z, ch = bkViewH() * VW.z;
  VW.x = (cw <= sw) ? (sw - cw) / 2 : Math.min(0, Math.max(sw - cw, VW.x));
  VW.y = (ch <= sh) ? (sh - ch) / 2 : Math.min(0, Math.max(sh - ch, VW.y));
}
/* 由 canvas 座標換算做螢幕座標。RD.rects 入面存嘅係 canvas 原始 pixel，
   而 wrap 係 translate(VW.x,VW.y) scale(VW.z)，所以乘返個 z 加返個位移就得。 */
function bkNowBox(){
  const box = el('bkNow');
  if(!box) return null;
  const sp = RD.spreads[RD.idx] || [];
  /* 得一版嘅時候（封面、尾頁）唔使框——冇第二版可以撈亂。 */
  const need = !!(AU.page && sp.length > 1 && RD.rects && RD.rects.length > 1 && RD.natW);
  const q = need ? RD.rects.filter(function(x){ return x.p === AU.page; })[0] : null;
  if(!q){ box.classList.remove('show'); return null; }
  const r = bkPageRect(q);            /* 打側咗個框都要跟住嗰版 */
  box.style.left = Math.round(r.left) + 'px';
  box.style.top = Math.round(r.top) + 'px';
  box.style.width = Math.round(r.width) + 'px';
  box.style.height = Math.round(r.height) + 'px';
  box.classList.add('show');
  box.classList.toggle('paused', !auIsPlaying());
  return r;
}
function bkApply(){
  const w = bkWrapEl(); if(!w) return;
  bkClamp();
  w.style.transform = bkXform();
  bkNowBox();                         /* 揸大揸細、拉嚟拉去，個框都要跟住 */
  const z = el('bkZoomFit');
  if(z) z.title = Math.round(VW.z / (VW.fit || 1) * 100) + '%';
}
function bkFit(){
  const st = bkStage(); if(!st || !RD.natW) return;
  const _i = RD.inset || {r:0, b:0};
  const sw = Math.max(40, st.clientWidth - _i.r - 16), sh = Math.max(40, st.clientHeight - _i.b - 16);
  VW.fit = Math.min(sw / bkViewW(), sh / bkViewH());
  if(!(VW.fit > 0)) VW.fit = 1;
  VW.z = VW.fit;
  bkApply();
}
function bkZoom(mult, cx, cy){
  const st = bkStage(); if(!st) return;
  const lo = VW.fit * 0.9, hi = VW.fit * 8;
  const z0 = VW.z;
  let z = z0 * mult;
  z = Math.min(hi, Math.max(lo, z));
  if(z === z0) return;
  const px = (cx === undefined) ? st.clientWidth / 2 : cx;
  const py = (cy === undefined) ? st.clientHeight / 2 : cy;
  VW.x = px - (px - VW.x) * (z / z0);
  VW.y = py - (py - VW.y) * (z / z0);
  VW.z = z;
  bkApply();
  bkMaybeHi();
}
/* 放大過頭就重畫一次高清。150 DPI 放大就係會蒙——呢個係 canvas 嘅本質，
   唔係 bug，但對住一本課本嘅細字就唔夠用。 */
let hiTimer = 0;
function bkMaybeHi(){
  clearTimeout(hiTimer);
  if(RD.hi) return;                      /* 已經係高清就唔好再換——換一次 bkPut 就調一次
                                            VW.z，換兩次就會縮到得返四分一。 */
  if(VW.z < VW.fit * BK_HI_AT) return;
  hiTimer = setTimeout(async function(){
    if(RD.hi) return;
    const i = RD.idx;
    try{
      const c = await bkCanvasFor(i, true);
      if(c && RD.idx === i && !RD.hi && VW.z >= VW.fit * BK_HI_AT){ bkPut(c, true); RD.hi = true; }
    }catch(e){ console.warn('hi-res', e); }
  }, 420);
}
/* 換 canvas 但唔郁 zoom／位置：所以要按新舊 natW 嘅比例調返 VW.z。 */
function bkPut(c, keepView){
  const w = bkWrapEl(); if(!w || !c) return;
  const oldW = RD.natW;
  w.innerHTML = '';
  w.appendChild(c);
  RD.natW = c.width; RD.natH = c.height;
  RD.rects = c.__rects || [];
  w.style.width = c.width + 'px'; w.style.height = c.height + 'px';
  c.style.width = c.width + 'px'; c.style.height = c.height + 'px';
  if(keepView && oldW > 0){
    const r = oldW / c.width;
    VW.z = VW.z * r; VW.fit = VW.fit * r;
    bkApply();
  }
}

/* 轉 90 度。
   · Charlotte（訪客）：**臨時**。記喺 RD.rotTmp，閂咗本書再開就冇——擺返爹哋定嗰個（或者正）。
     同一次開住本書，揭走再揭返嚟仲係佢轉咗嗰個樣。
   · 爹哋：**永久**。寫上雲（diary_calendar_book/rot/<書id>/<頁>），以後邊個開都係噉擺。
     轉返正＝刪走嗰條記錄。
   ⚠ 單位係一個孖頁（佢見到嘅一版嘢），存返落去逐頁——同「已經睇完」一樣。 */
async function bkRotate(d){
  if(!RD.book || !RD.spreads.length) return;
  const sp = (RD.spreads[RD.idx] || []).slice();
  if(!sp.length) return;
  const deg = ((((RD.rot | 0) + d) % 360) + 360) % 360;
  const kid = isGuest(), b = RD.book;
  RD.rot = deg;
  let job = null;
  if(kid){
    if(!RD.rotTmp) RD.rotTmp = {};
    sp.forEach(function(p){ RD.rotTmp[p] = deg; });
  }else{
    if(RD.rotTmp) sp.forEach(function(p){ delete RD.rotTmp[p]; });
    job = BkRot.set(b.id, sp, deg);    /* 本地即刻改咗；等雲嗰陣唔好卡住個畫面 */
  }
  if(el('bkChat').classList.contains('show')) bkFitPage(bkChatPage); else bkFit();
  bkSyncRot();
  let msg = deg ? ('打側咗 ' + deg + '°　頁數同揭書方向冇變') : '擺返正';
  if(job){
    RD.rotMap = await job;
    const st = BkRot.last;
    if(st === 'fail') msg += '　⚠ 寫唔到上雲，淨係呢一次有效';
    else msg += deg ? '　· 已記低：以後開呢版都係噉擺（Charlotte 都一樣）' : '　· 已記低';
    if(st === 'slow') msg += '（網絡慢，一陣自動傳）';
  }
  bkHint(msg, 2600);
}
function bkSyncRot(){
  const on = !!bkRotOf();
  ['bkRotL', 'bkRotR'].forEach(function(id){ const b = el(id); if(b) b.classList.toggle('on', on); });
}
/* 一個孖頁應該擺幾多度：Charlotte 呢次開書自己轉過就跟佢，冇就跟爹哋定低嗰個，再冇就正。
   ⚠ 佢「轉返正」都係一個決定（0 度），所以用 hasOwnProperty，唔可以用真假值。 */
function bkRotFor(sp){
  const tmp = RD.rotTmp || {}, map = RD.rotMap || {};
  for(let i = 0; i < sp.length; i++){
    if(Object.prototype.hasOwnProperty.call(tmp, sp[i])) return tmp[sp[i]] | 0;
  }
  for(let i = 0; i < sp.length; i++){ if(map[sp[i]]) return map[sp[i]] | 0; }
  return 0;
}
function bkRotLoad(){
  RD.rot = bkRotFor(RD.spreads[RD.idx] || []);
  bkSyncRot();
}
function bkPosTxt(){
  const sp = RD.spreads[RD.idx] || [];
  if(!sp.length) return '';
  const s = sp.length > 1 ? (sp[0] + '–' + sp[1]) : String(sp[0]);
  return '第 ' + s + ' 版　/　共 ' + RD.pageCount;
}
function bkSyncBar(){
  const p = el('bkPrev'), n = el('bkNext'), t = el('bkPos');
  if(p) p.disabled = (RD.idx <= 0);
  if(n) n.disabled = (RD.idx >= RD.spreads.length - 1);
  if(t) t.textContent = bkPosTxt();
  const g = el('bkThGrid');
  if(g) g.querySelectorAll('.bkTh').forEach(function(d){
    d.classList.toggle('now', bkSpreadOfPage(RD.spreads, parseInt(d.dataset.p, 10)) === RD.idx);
  });
}
function bkSavePos(){
  try{
    if(RD.book && RD.book.id) localStorage.setItem('bk_pos_' + RD.book.id, String(RD.idx));
  }catch(e){}
}
function bkLoadPos(id, max){
  try{
    const v = parseInt(localStorage.getItem('bk_pos_' + id) || '0', 10);
    return (v > 0 && v < max) ? v : 0;
  }catch(e){ return 0; }
}

let renderSeq = 0;
async function bkShow(i){
  if(!RD.spreads.length) return;
  RD.idx = Math.max(0, Math.min(RD.spreads.length - 1, i | 0));
  bkSavePos();
  bkSyncBar();
  const my = ++renderSeq;
  bkBusy(true);
  try{
    const c = await bkCanvasFor(RD.idx, false);
    if(my !== renderSeq) return;            /* 佢一連撳三下「下一版」，中間嗰啲唔好覆蓋最後嗰下 */
    if(!c){ bkFail('呢一版畫唔到。'); return; }
    RD.hi = false;
    bkRotLoad();                        /* 一定要喺 bkFit() 之前：fit 要知打唔打側 */
    bkPut(c, false);
    bkFit();
    bkBusy(false);
    bkDwellStart();
    auAuto();
    /* auAuto() 先知呢一版有冇錄音，即係條 bar 出唔出——所以一定要喺佢之後
       再 fit 一次，唔係第一版永遠會俾條 bar 遮住底下嗰截。 */
    bkInsetApply();
    bkFit();
    bkSyncDone();
    bkSyncTeach();
    bkSaveSync(); bkSaveClose();        /* 🖼 揭咗版：揀版框唔可以仲指住上一版 */
    /* 揭咗版，問答個 box 要跟住指向新嗰版，唔係佢問緊嘅嘢同畫面對唔上。 */
    if(el('bkChat').classList.contains('show')){
      const pg0 = bkChatPages().join(',');
      bkChatPage = (RD.spreads[RD.idx] || [])[0] || bkChatPage;
      el('bkChatPg').textContent = bkChatPgTxt();
      if(bkChatPages().join(',') !== pg0) bkChatSee = false;   /* 👀 逐版自己撳：揭咗版就熄 */
      bkSeeSync();
      bkChatPickSync();
      bkInsetApply(); bkChatFit();
    }
    /* 揭完順手偷偷畫下一版，揭下一次就即刻出到。 */
    setTimeout(function(){
      if(my !== renderSeq) return;
      bkCanvasFor(RD.idx + 1, false).catch(function(){});
    }, 260);
  }catch(e){
    if(my !== renderSeq) return;
    bkFail('呢一版畫唔到，撳一下再試。', String((e && e.message) || e), function(){ bkShow(RD.idx); });
  }
}
function bkGo(d){
  const t = RD.idx + d;
  if(t < 0 || t >= RD.spreads.length){
    bkHint(t < 0 ? '已經係第一版喇' : '已經係最後一版喇', 1400);
    return;
  }
  auUnlock();
  bkShow(t);
}


/* ================= 語音伴讀 =================
   ① **自動播。** 佢揭到有錄音嘅版就自己出聲，唔使佢撳。撳係用嚟停，唔係用嚟開。
   ② **逐版一個檔。** 第 2 版播完自動接第 3 版，唔會跳去下一個孖頁——
      佢望緊幅圖嘅時候畫面自己郁，係嚇親佢，唔係服務佢。
   ③ **篤版面任何位＝播／停嗰一版。** 篤住第 3 版就由第 3 版聽起，
      唔使聽晒第 2 版。揭書要 swipe，所以兩樣唔會撞。
   ④ iOS 唔准網頁自己出聲，除非之前有過一次「用手指撳過」。佢撳封面開書嗰下就係。
      所以全本書由頭到尾只用**同一個** audio 元件，喺嗰一下解鎖，之後淨係換 src。
      每次 new Audio() 就會每次都要重新解鎖，而嗰陣已經冇手勢喺手。 */
const AU = {el:null, page:0, rate:1, unlocked:false, want:0, ver:'', url:'', seq:0, wd:null, wdT0:0, pausedByUser:false, triedFbSeq:0, preferWA:false, blobUrl:''};   /* ver：而家載住嗰段係 'n'／'p' */
const WA = {ctx:null, buf:null, src:null, active:false, playing:false, offset:0, startedAt:0, rate:1, tick:null, seq:0};
function auCanWA(){ return typeof AudioContext !== 'undefined' || typeof webkitAudioContext !== 'undefined'; }
function auForceWA(){ try{ return localStorage.getItem('bk_force_wa') === '1'; }catch(e){ return false; } }
function waCtx(){
  if(WA.ctx) return WA.ctx;
  const C = (typeof AudioContext !== 'undefined') ? AudioContext : ((typeof webkitAudioContext !== 'undefined') ? webkitAudioContext : null);
  if(!C) return null;
  try{ WA.ctx = new C(); }catch(e){ WA.ctx = null; }
  return WA.ctx;
}
/* 喺手勢入面喚醒 Web Audio 同 iOS AudioSession（'playback' 令靜音鍵開住都照播有聲書）。 */
function waUnlock(){
  try{ if(navigator.audioSession) navigator.audioSession.type = 'playback'; }catch(e){}
  if(!auCanWA()) return;
  try{
    const c = waCtx();
    if(!c) return;
    if(c.state === 'suspended' && c.resume) c.resume().catch(function(){});
    const b = c.createBuffer(1, 1, 22050);
    const s = c.createBufferSource();
    s.buffer = b; s.connect(c.destination);
    s.start(0);
  }catch(e){}
}
function waDecode(c, ab){
  return new Promise(function(res, rej){
    try{
      const p = c.decodeAudioData(ab, res, rej);
      if(p && p.then) p.then(res, rej);
    }catch(e){ rej(e); }
  });
}
function waTickClear(){
  if(WA.tick){ clearInterval(WA.tick); WA.tick = null; }
}
function waSrcStop(){
  if(WA.src){
    try{ WA.src.onended = null; WA.src.stop(0); }catch(e){}
    try{ WA.src.disconnect(); }catch(e){}
    WA.src = null;
  }
}
function waCur(){
  const d = WA.buf ? (WA.buf.duration || 0) : 0;
  if(!WA.active || !d) return 0;
  if(!WA.playing || !WA.ctx) return Math.min(d, Math.max(0, WA.offset));
  return Math.min(d, Math.max(0, WA.offset + (WA.ctx.currentTime - WA.startedAt) * WA.rate));
}
function waStartNode(off, seq){
  const c = waCtx();
  if(!c || !WA.buf || seq !== AU.seq) return false;
  waSrcStop();
  const d = WA.buf.duration || 0;
  const startOff = Math.max(0, Math.min(d > 0.05 ? d - 0.01 : 0, off || 0));
  const s = c.createBufferSource();
  s.buffer = WA.buf;
  s.playbackRate.value = AU.rate || 1;
  s.connect(c.destination);
  WA.src = s;
  WA.active = true;
  WA.playing = true;
  WA.offset = startOff;
  WA.startedAt = c.currentTime;
  WA.rate = AU.rate || 1;
  WA.seq = seq;
  s.onended = function(){
    if(WA.src !== s) return;
    WA.src = null;
    if(!WA.playing || WA.seq !== AU.seq) return;
    WA.playing = false;
    WA.offset = d;
    waTickClear();
    auEnded();
  };
  try{ s.start(0, startOff); }catch(e){ WA.playing = false; WA.src = null; return false; }
  waTickClear();
  WA.tick = setInterval(function(){
    if(!WA.active || !WA.playing){ waTickClear(); return; }
    auSync();
  }, 200);
  auSync();
  return true;
}
function waPause(){
  if(!WA.active || !WA.playing) return;
  WA.offset = waCur();
  WA.playing = false;
  waSrcStop();
  waTickClear();
  auSync();
}
function waResume(){
  if(!WA.active || !WA.buf) return;
  const c = waCtx();
  if(!c) return;
  const seq = AU.seq;
  const go = function(){
    if(seq !== AU.seq || AU.pausedByUser || !WA.active || !WA.buf) return;
    const d = WA.buf.duration || 0;
    const off = (d && WA.offset >= d - 0.1) ? 0 : WA.offset;
    waStartNode(off, seq);
  };
  if(c.state === 'suspended' && c.resume) c.resume().then(go).catch(function(){ auSync(); });
  else go();
}
function waSeek(sec){
  if(!WA.active || !WA.buf) return;
  const d = WA.buf.duration || 0;
  WA.offset = Math.max(0, Math.min(d, sec || 0));
  if(WA.playing) waStartNode(WA.offset, AU.seq);
  else auSync();
}
function waSetRate(rate){
  if(!WA.active) return;
  if(WA.playing && WA.ctx && WA.src){
    WA.offset = waCur();
    WA.startedAt = WA.ctx.currentTime;
    WA.rate = rate;
    try{ WA.src.playbackRate.value = rate; }catch(e){}
  }else{
    WA.rate = rate;
  }
}
function waStop(clear){
  if(WA.active && WA.playing) WA.offset = waCur();
  WA.playing = false;
  waSrcStop();
  waTickClear();
  if(clear){ WA.active = false; WA.buf = null; WA.offset = 0; WA.startedAt = 0; }
}
function auBlobClear(){
  if(AU.blobUrl){ try{ URL.revokeObjectURL(AU.blobUrl); }catch(e){} AU.blobUrl = ''; }
}
function auWdClear(){
  if(AU.wd){ clearTimeout(AU.wd); AU.wd = null; }
}
function auDur(){
  if(WA.active) return WA.buf ? (WA.buf.duration || 0) : 0;
  const a = AU.el;
  return (a && a.duration > 0) ? a.duration : 0;
}
function auCur(){
  if(WA.active) return waCur();
  const a = AU.el;
  return (a && a.currentTime > 0) ? a.currentTime : 0;
}
function auIsPlaying(){
  if(!AU.page) return false;
  if(WA.active) return !!WA.playing;
  const a = AU.el;
  return !!(a && !a.paused && !a.ended);
}
function auSeekTo(sec){
  const t = Math.max(0, sec || 0);
  if(WA.active){ waSeek(t); return; }
  if(AU.el) AU.el.currentTime = t;
}
function auSetRate(rate){
  AU.rate = rate;
  if(WA.active) waSetRate(rate);
  if(AU.el){ try{ AU.el.playbackRate = rate; }catch(e){} }
}
function auArmWatchdog(p, v, url, seq, t0){
  auWdClear();
  if(!auCanWA()) return;                  /* jsdom 冇 AudioContext，測試唔掛計時器 */
  AU.wdT0 = t0 || 0;
  AU.wd = setTimeout(function(){
    AU.wd = null;
    const a = AU.el;
    if(seq !== AU.seq || AU.pausedByUser || WA.active || !a) return;
    if(!a.paused && (a.currentTime || 0) <= (t0 || 0) + 0.05){
      auFallback(p, v, url, seq, false);
    }
  }, 2400);
}
function auEl(){
  if(AU.el) return AU.el;
  const a = new Audio();
  a.preload = 'auto';
  a.playsInline = true;
  try{ a.setAttribute('playsinline', ''); a.setAttribute('webkit-playsinline', ''); a.style.display = 'none'; }catch(e){}
  try{ const host = el('bkReader') || document.body; if(host && !a.parentNode) host.appendChild(a); }catch(e){}
  a.addEventListener('timeupdate', function(){
    if(AU.wd && (a.currentTime || 0) > (AU.wdT0 || 0) + 0.05) auWdClear();
    auSync();
  });
  a.addEventListener('play',  auSync);
  a.addEventListener('playing', function(){
    try{ if(AU.rate && a.playbackRate !== AU.rate) a.playbackRate = AU.rate; }catch(e){}
    auSync();
  });
  a.addEventListener('pause', auSync);
  a.addEventListener('loadedmetadata', function(){
    try{ if(AU.rate && a.playbackRate !== AU.rate) a.playbackRate = AU.rate; }catch(e){}
    auSync();
  });
  a.addEventListener('ended', function(){
    auWdClear();
    if(!WA.active) auEnded();
  });
  a.addEventListener('error', function(){
    if(!AU.page || WA.active) return;
    if(a.src === BK_SILENT) return;
    auWdClear();
    if(AU.triedFbSeq !== AU.seq && auCanWA() && AU.url){
      auFallback(AU.page, AU.ver, AU.url, AU.seq, false);
      return;
    }
    /* 檢查嗰陣話有，而家攞唔到——唔可以扮冇事，佢會一路等一把唔會出現嘅聲。 */
    if(AU.page) bkHint('第 ' + AU.page + ' 版嗰段錄音而家攞唔到', 2600);
    auStop(false);
  });
  AU.el = a;
  return a;
}
/* 一定要喺「佢撳落去」嗰一刻、任何 await 之前叫。 */
function auUnlock(){
  waUnlock();
  if(AU.unlocked) return;
  try{
    const a = auEl();
    if(AU.page) return;                   /* 已經載緊真錄音，唔好覆蓋 src */
    a.muted = true; a.src = BK_SILENT;
    const p = a.play();
    if(p && p.then) p.then(function(){
                       if(!AU.page) try{ a.pause(); }catch(e){}
                       a.muted = false; a.volume = 1; AU.unlocked = true;
                     })
                     .catch(function(){ a.muted = false; a.volume = 1; });
    else { if(!AU.page) try{ a.pause(); }catch(e){} a.muted = false; a.volume = 1; AU.unlocked = true; }
  }catch(e){}
}
async function auFallback(p, v, url, seq, fromGesture){
  if(seq !== AU.seq || AU.pausedByUser || !url) return;
  if(AU.triedFbSeq === seq) return;
  AU.triedFbSeq = seq;
  auWdClear();
  const a = AU.el;
  if(a){ try{ a.pause(); }catch(e){} }
  try{
    const r = await fetch(url, {cache:'default'});
    if(!r || !r.ok) throw new Error('HTTP ' + (r ? r.status : 0));
    const ab = await r.arrayBuffer();
    if(seq !== AU.seq || AU.pausedByUser) return;
    if(auCanWA()){
      const c = waCtx();
      if(c){
        const abCopy = ab.slice(0);
        try{
          if(c.state === 'suspended' && c.resume) await c.resume().catch(function(){});
          const buf = await waDecode(c, ab);
          if(seq !== AU.seq || AU.pausedByUser) return;
          WA.buf = buf; WA.active = true; WA.offset = 0; WA.playing = false;
          if(c.state === 'running'){
            if(waStartNode(0, seq)){ AU.preferWA = true; return; }
          }else{
            /* 系統仲未放行聲音，但已經解好碼——用戶點一下即刻出聲唔使重載 */
            AU.preferWA = true;
            bkHint('點一下版面或者 ▶ 就會出聲', 2600);
            auSync();
            return;
          }
        }catch(eWA){
          /* 解碼失敗就試 Blob URL 交返俾 <audio> */
          if(seq !== AU.seq || AU.pausedByUser) return;
          if(a && typeof Blob !== 'undefined' && URL && URL.createObjectURL){
            auBlobClear();
            AU.blobUrl = URL.createObjectURL(new Blob([abCopy], {type:'audio/mpeg'}));
            a.muted = false; a.volume = 1; a.src = AU.blobUrl; a.playbackRate = AU.rate;
            await a.play();
            auSync();
            return;
          }
          throw eWA;
        }
      }
    }
    if(a && typeof Blob !== 'undefined' && URL && URL.createObjectURL){
      auBlobClear();
      AU.blobUrl = URL.createObjectURL(new Blob([ab], {type:'audio/mpeg'}));
      a.muted = false; a.volume = 1; a.src = AU.blobUrl; a.playbackRate = AU.rate;
      await a.play();
      auSync();
      return;
    }
    throw new Error('冇可用播聲引擎');
  }catch(err){
    if(seq !== AU.seq || AU.pausedByUser) return;
    const nm = String((err && err.name) || '');
    if(nm === 'NotAllowedError'){
      bkHint('點一下版面或者 ▶ 就會出聲', 2600);
      auSync();
      return;
    }
    bkHint('第 ' + p + ' 版嗰段錄音而家播唔到（請檢查靜音／網絡）', 3000);
    auStop(false);
  }
}
function auOnPlayFail(err, p, v, url, seq, fromGesture){
  if(seq !== AU.seq || AU.pausedByUser || WA.active) return;
  const nm = String((err && err.name) || '');
  if(nm === 'AbortError') return;
  auWdClear();
  if(nm === 'NotAllowedError'){
    if(auCanWA()){
      const c = waCtx();
      if(fromGesture || (c && c.state === 'running')){
        auFallback(p, v, url, seq, fromGesture);
        return;
      }
    }
    bkHint('點一下版面或者 ▶ 就會出聲', 2600);
    auSync();
    return;
  }
  if(auCanWA() && AU.triedFbSeq !== seq){
    auFallback(p, v, url, seq, fromGesture);
    return;
  }
  auSync();
}
function auFmt(s){
  if(!isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60), ss = Math.floor(s % 60);
  return m + ':' + pad(ss);
}
/* 聽咗幾多——用「聽到最遠嗰一點」，唔係「播咗幾多秒」。
   佢拉住條 bar 前後掃，播放秒數會谷大，但佢其實冇聽過。 */
/* 聽咗幾多要記落啱嗰個版本：聽完學霸版唔等於聽完普通版，爹哋要分得開。 */
function auHeard(){
  if(AU.ver === 'p') return RD.heard2 || (RD.heard2 = {});
  return RD.heard;
}
function auMark(){
  const d = auDur();
  if(!AU.page || !(d > 0)) return;
  const f = Math.max(0, Math.min(1, auCur() / d));
  const H = auHeard();
  H[AU.page] = Math.max(H[AU.page] || 0, f);
}
function auSync(){
  auMark();
  try{
    /* 換咗版本（普通 ↔ 學霸）都要重砌：兩份讀稿唔同，字幕唔可以沿用。 */
    if(SUB.page !== AU.page || (SUB.ver || '') !== (AU.ver || '') ||
       (SUB.cues === null && AU.page)) bkSubBuild(AU.page);
    bkSubRender(false);
  }catch(e){}
  const bar = el('bkAu');
  if(!bar) return;
  const on = !!(RD.book && bkSpreadAu().length);
  /* 條 bar 出／收就要重新計本書嘅可用高度，唔係佢會繼續俾遮住
     （或者反過來，收咗之後底下多咗一條白位）。
     ⚠ 只喺「貼晒邊」嗰陣自動重新 fit——佢自己放大咗就唔好夾硬扯返。 */
  const was = bar.classList.contains('show');
  bar.classList.toggle('show', on);
  if(was !== on && RD.natW){
    bkInsetApply();
    if(VW.z <= VW.fit * 1.02){
      if(el('bkChat').classList.contains('show')) bkFitPage(bkChatPage);
      else bkFit();
    }else bkApply();
  }
  if(!on) return;
  const pl = el('bkAuPlay'), pg = el('bkAuPg'), sk = el('bkAuSeek'), tt = el('bkAuT'), rt = el('bkAuRate');
  const playing = auIsPlaying();
  if(pl) pl.textContent = playing ? '⏸' : '▶';
  if(pg) pg.textContent = AU.page ? ('第 ' + AU.page + ' 版' + bkVerTag()) : '撳一下就聽';
  bkModeSync();
  if(rt) rt.textContent = AU.rate + '×';
  const d = auDur();
  const c = auCur();
  if(sk && !sk.__drag) sk.value = String(d ? Math.round(c / d * 1000) : 0);
  if(tt) tt.textContent = auFmt(c) + ' / ' + auFmt(d);
  bkNowBox();
}
/* 字幕跟住把聲行。⚠ 一定要由 audio.currentTime 推，唔可以自己行個計時器：
   佢一撳 ×1.5，計時器就會同把聲分道揚鑣，而 currentTime 永遠係啱。 */
let SUB = {cues:null, page:0, idx:-1, h:0};
function bkSubText(p){
  /* 學霸版用 read-plus.txt。學霸版冇逐字稿就冇字幕——**唔可以攞普通版嘅字頂上**，
     嗰啲字同佢聽緊嘅對唔上，即係講大話。 */
  const m = bkDocOK() ? ((bkSubVer(p) === 'p') ? bkDoc.sub2 : bkDoc.sub) : null;
  return (m && m[p]) ? String(m[p]) : '';
}
function bkSubBuild(p){
  SUB = {cues:null, page:p, idx:-1, h:0, ver:(AU.ver || '')};
  try{ el('bkSub').style.minHeight = ''; }catch(e){}
  const txt = bkSubText(p);
  const d = auDur();
  if(!txt || !(d > 0)) return;
  SUB.cues = bkSubCues(bkSubSplit(txt), d, (RD.book && RD.book.off) || 0);
}
/* ⚠ 遮住本書嘅真正原因（2026-09-12b 出過）：
   舊版係「一 toggle 到 .show 就即刻 bkInsetApply() 量高度」——
   但嗰一刻啲字幕**仲未畫落去**，條 bar 係空嘅，量到嘅高度接近零。
   本書按住呢個「零」去 fit，跟住啲字一畫出嚟條 bar 就變高，
   多出嗰截就蓋咗本書最底嗰部分。
   而家改為：畫完啲字先量，而且只喺**高度真係變咗**嗰陣先重新 fit。
   ⚠ 同時只准「變高」先重新預位：一句長一句短，逐句都郁會令本書
     不停上下跳，睇得人好辛苦。留返本版最高嗰個，佢跳兩次就定。 */
function bkSubMeasure(){
  const box = el('bkSub');
  if(!box || !box.classList.contains('show')) return;
  const h = box.offsetHeight || 0;
  if(h <= (SUB.h || 0)) return;
  SUB.h = h;
  box.style.minHeight = h + 'px';
  bkInsetApply();
  if(RD.natW && VW.z <= VW.fit * 1.02){
    if(el('bkChat').classList.contains('show')) bkFitPage(bkChatPage); else bkFit();
  }
}
function bkSubRender(force){
  const box = el('bkSub'), lines = el('bkSubLines');
  if(!box || !lines) return;
  const btn = el('bkSubBtn');
  const has = !!(SUB.cues && SUB.cues.length && AU.page);
  const on = has && !bkSubOff;
  if(btn){ btn.style.display = has ? '' : 'none'; btn.classList.toggle('on', on); }
  if(box.classList.contains('show') !== on){
    box.classList.toggle('show', on);
    if(!on){ box.style.minHeight = ''; SUB.h = 0; }
    bkInsetApply();
    if(RD.natW && VW.z <= VW.fit * 1.02){
      if(el('bkChat').classList.contains('show')) bkFitPage(bkChatPage); else bkFit();
    }
  }
  if(!on){ lines.innerHTML = ''; return; }
  const i = bkSubAt(SUB.cues, auCur());
  if(i === SUB.idx && !force) return;
  SUB.idx = i;
  lines.innerHTML = '';
  [i - 1, i, i + 1].forEach(function(k){
    const c = SUB.cues[k];
    if(!c) return;
    const d = document.createElement('div');
    d.className = 'bkSubLine' + (k === i ? ' now' : '');
    d.textContent = c.s;
    d.onclick = function(e){
      e.stopPropagation();
      if(SUB.cues[k]) auSeekTo(SUB.cues[k].t);
      bkSubRender(true);
    };
    lines.appendChild(d);
  });
  bkSubMeasure();                     /* 一定要喺啲字畫完之後 */
}
let bkSubOff = false;
/* 字幕同 AI 讀稿跟「佢而家聽緊（或者揭到就會聽到）」嗰個版本。 */
function bkSubVer(p){ return (AU.page === p && AU.ver) ? AU.ver : bkVerFor(p); }
function bkVerTag(){
  if(!bkHasPlus(RD.book) || !AU.page) return '';
  if(bkPlusOnly(RD.book)) return ' · 🎓 學霸';
  if(AU.ver === 'p') return ' · 🎓 學霸' + (RD.mode !== 'p' ? '（淨係有學霸版）' : '');
  return ' · 普通' + (RD.mode === 'p' ? '（冇學霸版）' : '');
}
function bkModeSync(){
  const box = el('bkAuMode'); if(!box) return;
  box.classList.toggle('show', bkHasPlus(RD.book) && !bkPlusOnly(RD.book));
  const n = el('bkAuModeN'), p = el('bkAuModeP'), on = (RD.mode === 'p');
  if(n){ n.classList.toggle('on', !on); n.setAttribute('aria-pressed', on ? 'false' : 'true'); }
  if(p){ p.classList.toggle('on', on);  p.setAttribute('aria-pressed', on ? 'true' : 'false'); }
}
/* 撳「普通」／「🎓 學霸」。換咗版本就由頭播過——兩段內容唔同，唔可以跳去同一秒。 */
function bkModeSet(m){
  if(!RD.book) return;
  waUnlock();
  RD.mode = (m === 'p') ? 'p' : 'n';
  try{ localStorage.setItem('bk_mode_' + RD.book.id, RD.mode); }catch(e){}
  bkModeSync();
  /* 撳返而家嗰個都照出提示（撳落去一定要有回應）；唔會當撳停——下面只係「版本變咗」先重播。 */
  const p = AU.page || bkSpreadAu()[0] || 0;
  if(!p){ bkHint(RD.mode === 'p' ? '🎓 學霸版：揭到有錄音嗰版就會講多啲' : '普通版', 1800); return; }
  const v = bkVerFor(p);
  if(RD.mode === 'p' && v !== 'p') bkHint('第 ' + p + ' 版冇學霸版，照播普通版', 2200);
  else if(RD.mode === 'n' && v !== 'n') bkHint('第 ' + p + ' 版淨係有學霸版', 2200);
  else bkHint(RD.mode === 'p' ? '🎓 學霸版：講多啲' : '普通版', 1600);
  if(v !== AU.ver || AU.page !== p) auPlay(p, true); else auSync();
}
function bkSpreadAu(){
  const sp = RD.spreads[RD.idx] || [];
  return sp.filter(function(p){ return bkHasAny(RD.book, p); });
}
function auPlay(p, fromGesture){
  if(!RD.book || !bkHasAny(RD.book, p)) return;
  const a = auEl();
  const v = bkVerFor(p);
  const url = (v === 'p') ? bkAuUrl2(RD.book, p) : bkAuUrl(RD.book, p);
  if(fromGesture) waUnlock();
  if(AU.page === p && AU.ver === v){
    if(WA.active){
      if(WA.playing){ AU.pausedByUser = true; waPause(); }
      else { AU.pausedByUser = false; waUnlock(); waResume(); }
      auSync(); return;
    }
    if(a.paused){
      AU.pausedByUser = false;
      if((AU.preferWA || auForceWA()) && auCanWA()){
        const seqW = ++AU.seq;
        auFallback(p, v, url, seqW, !!fromGesture);
        auSync(); return;
      }
      a.muted = false; a.volume = 1;
      if(a.error || a.networkState === 3 || !a.src || a.src === BK_SILENT){
        a.src = url;
        try{ a.load(); }catch(e){}
      }
      a.playbackRate = AU.rate;
      const seqR = ++AU.seq;
      const q = a.play();
      auArmWatchdog(p, v, url, seqR, a.currentTime || 0);
      if(q && q.then) q.then(function(){ if(AU.seq === seqR){ AU.unlocked = true; try{ a.playbackRate = AU.rate; }catch(e){} } })
                       .catch(function(err){ auOnPlayFail(err, p, v, url, seqR, !!fromGesture); });
    }else{
      AU.pausedByUser = true;
      auWdClear();
      a.pause();
    }
    auSync(); return;
  }
  auMark();
  auWdClear();
  waStop(true);
  AU.page = p; AU.ver = v; AU.url = url; AU.pausedByUser = false;
  const seq = ++AU.seq;
  try{ if(typeof window.stopAllMedia === 'function') window.stopAllMedia('睇書播錄音'); }catch(e){}
  if((AU.preferWA || auForceWA()) && auCanWA()){
    auFallback(p, v, url, seq, !!fromGesture);
    auSync(); return;
  }
  a.muted = false; a.volume = 1;
  a.src = url;
  a.playbackRate = AU.rate;
  const q = a.play();
  auArmWatchdog(p, v, url, seq, 0);
  if(q && q.then) q.then(function(){ if(AU.seq === seq){ AU.unlocked = true; try{ a.playbackRate = AU.rate; }catch(e){} } })
                   .catch(function(err){ auOnPlayFail(err, p, v, url, seq, !!fromGesture); });
  auSync();
}
function auStop(clear){
  const a = AU.el;
  auWdClear();
  auMark();
  waStop(clear);
  if(a){ try{ a.pause(); }catch(e){} }
  if(clear){
    AU.seq++;
    AU.page = 0; AU.ver = ''; AU.url = ''; AU.pausedByUser = false;
    auBlobClear();
  }
  auSync();
}
/* 播完第 2 版就自己接第 3 版。**只喺同一個孖頁入面接**，唔會自動揭去下一版。 */
function auEnded(){
  auWdClear();
  if(AU.page) auHeard()[AU.page] = 1;
  const sp = RD.spreads[RD.idx] || [];
  const i = sp.indexOf(AU.page);
  for(let k = i + 1; k < sp.length; k++){
    if(bkHasAny(RD.book, sp[k])){ auPlay(sp[k], false); return; }
  }
  auStop(false);
}
/* 揭到新一版：有錄音就由呢一版第一個有錄音嘅版開始播。
   ⚠ 唔准喺「開書」以外嘅地方 new Audio()，見上面 ④。 */
function auAuto(){
  const list = bkSpreadAu();
  auStop(true);
  try{ el('bkNow').classList.remove('show'); }catch(e){}
  SUB = {cues:null, page:0, idx:-1, h:0};
  try{ el('bkSub').style.minHeight = ''; }catch(e){}
  if(!list.length){ auSync(); return; }
  auPlay(list[0], false);
}
/* 篤落個版面：換算返 canvas 座標，睇下篤中邊一版。 */
function auTapAt(clientX, clientY){
  const st = bkStage(); if(!st || !RD.rects.length) return;
  const r = st.getBoundingClientRect();
  const u = (clientX - r.left - VW.x) / (VW.z || 1);
  const v = (clientY - r.top - VW.y) / (VW.z || 1);
  const cx = bkUnrotX(u, v);            /* 打側咗，篤上面嗰半可能係第 2 版 */
  let hit = null;
  RD.rects.forEach(function(q){ if(cx >= q.x0 && cx <= q.x1) hit = q.p; });
  if(hit === null){                       /* 篤咗中間條罅：當佢想郁緊播緊嗰版 */
    const list = bkSpreadAu();
    if(!list.length) return;
    hit = AU.page || list[0];
  }
  if(!bkHasAny(RD.book, hit)){
    bkHint('第 ' + hit + ' 版冇錄音', 1600);
    return;
  }
  waUnlock();
  auPlay(hit, true);
}

/* ================= 逐版停留咗幾耐 =================
   ⚠ 存嘅時候乜都存（連 2 秒都存）。BK_SEEN_S 只係**顯示**嗰陣先用。
   ⚠ 熄畫面、切走去第二個 app 就要停錶，唔係一版會計到成個晚飯時間。 */
function bkDwellFlush(){
  if(!RD.dwellAt) return;
  const sec = Math.min(BK_DWELL_CAP, Math.round((Date.now() - RD.dwellAt) / 1000));
  const sp = RD.dwellSp || [];
  RD.dwellAt = 0; RD.dwellSp = null;
  if(sec <= 0) return;
  sp.forEach(function(p){ RD.dwell[p] = (RD.dwell[p] || 0) + sec; });
}
function bkDwellStart(){
  bkDwellFlush();
  RD.dwellAt = Date.now();
  RD.dwellSp = (RD.spreads[RD.idx] || []).slice();
}
function bkDwellPack(){
  const out = {};
  Object.keys(RD.dwell).forEach(function(p){
    out[p] = [RD.dwell[p] | 0, Math.round((RD.heard[p] || 0) * 100)];
    /* 學霸版聽咗幾多。冇聽過就唔加——舊記錄形狀照舊，舊嘅匯出唔使改。 */
    const h2 = Math.round(((RD.heard2 || {})[p] || 0) * 100);
    if(h2) out[p].push(h2);
  });
  return out;
}
function bkDwellTxt(pack){
  const ks = Object.keys(pack || {}).map(Number).sort(function(a, b){ return a - b; });
  return ks.map(function(p){
    const s = pack[p][0], h = pack[p][1], h2 = pack[p][2] || 0;
    /* 少過 BK_SEEN_S 就寫「揭過」——但個秒數照樣存咗喺記錄入面。 */
    return '第 ' + p + ' 版 ' + (s < BK_SEEN_S ? '揭過' : bkSecTxt(s)) +
           (h > 0 ? ('・聽咗 ' + h + '%') : '') + (h2 > 0 ? ('・學霸版 ' + h2 + '%') : '');
  }).join('、');
}
/* ---------- Data Log：入咗邊本、睇咗幾耐 ----------
   ⚠ 同學習角一樣用 by:'kid'|'dad'，唔用 guest——guestChatsInRange() 認 x.guest，
     標咗就會漏入「👧 匯出訪客對話」，變成一堆冇 q／a 嘅假對話（交接檔 6.14）。
   ⚠ logPush 住喺 AI 嗰個 IIFE，呢度係另一個 IIFE，所以行頂層嗰個 kidLog()。 */
let bkOpenAt = 0, bkOpenIt = null;
function bkSecTxt(sec){
  const n = Math.max(0, sec | 0);
  if(n < 60) return n + ' 秒';
  const m = Math.floor(n / 60), s = n % 60;
  return m + ' 分' + (s ? (' ' + s + ' 秒') : '');
}
function bkLogClose(){
  if(!bkOpenAt || !bkOpenIt) return;
  bkDwellFlush();
  const sec = Math.round((Date.now() - bkOpenAt) / 1000);
  const it = bkOpenIt, byKid = isGuest();
  const pack = bkDwellPack();
  bkOpenAt = 0; bkOpenIt = null;      /* 一定要喺 log 之前清走，唔係閂兩次會記兩次 */
  RD.dwell = {}; RD.heard = {}; RD.heard2 = {};
  if(sec < BK_SEEN_S) return;         /* 撳錯即刻閂，唔算睇過 */
  /* 一本書出**一條**記錄，逐版明細擺喺 pg 入面。
     唔可以逐版出一條——一本 78 版嘅書一晚就會塞 39 條落 Data Log。 */
  try{
    const det = bkDwellTxt(pack);
    kidLog('book',
      (byKid ? '睇咗《' : '🧑 爹哋試機 · 睇咗《') + (it.title || '冇書名') + '》　' + bkSecTxt(sec) +
      (det ? ('　' + det) : ''),
      {kind:'read', bid:it.id, subj:it.subj, cat:it.cat || '', sec:sec,
       pg:pack, by:(byKid ? 'kid' : 'dad')});
  }catch(e){}
}

async function bkOpen(b){
  const bad = bkUrlProblem(b.url);
  const v = el('bkReader');
  if(!v) return;
  if(bad){
    say(isGuest() ? '呢本書而家開唔到，同爹哋講聲。' : '呢條網址有問題：' + bad);
    return;
  }
  try{ if(typeof window.stopAllMedia === 'function') window.stopAllMedia('開睇書'); }catch(e){}
  /* ⚠ 一定要喺任何 await 之前——過咗 await，「用戶手勢」呢個身分就冇咗，
     iOS 之後點播都唔會出聲。 */
  auUnlock();
  bkLogClose();                       /* 上一次冇閂乾淨（直接開第二本）就先結返上一單數 */
  RD.book = b; RD.doc = null; RD.spreads = []; RD.pageCount = 0;
  RD.cache.forEach(function(c){ try{ c.width = c.height = 0; }catch(e){} });
  RD.cache.clear();
  RD.natW = RD.natH = 0;
  RD.rects = []; RD.dwell = {}; RD.heard = {}; RD.dwellAt = 0; RD.dwellSp = null; RD.heard2 = {};
  RD.rot = 0; RD.rotTmp = {}; RD.rotMap = {}; RD.teach = {};   /* 佢臨時轉過嘅，換書／再開一律冇 */
  renderSeq++;
  el('bkThumbs').classList.remove('show');
  el('bkThGrid').innerHTML = '';
  bkWrapEl().innerHTML = '';
  bkWrapEl().style.transform = ''; bkWrapEl().style.width = ''; bkWrapEl().style.height = '';
  RD.hi = false;
  v.classList.add('show');
  v.setAttribute('aria-hidden', 'false');
  document.body.classList.add('hubOpen');
  el('bkPos').textContent = '';
  bkBusy(true, '開緊本書…');
  bkOpenAt = Date.now(); bkOpenIt = b;
  try{
    const byKid = isGuest();
    kidLog('book',
      (byKid ? '入咗《' : '🧑 爹哋試機 · 入咗《') + (b.title || '冇書名') + '》',
      {kind:'open', bid:b.id, subj:b.subj, cat:b.cat || '', by:(byKid ? 'kid' : 'dad')});
  }catch(e){}
  try{
    /* 開書：快取一律掉空，唔理有冇字幕，**連同一本書都掉**。
       ⚠ 舊版寫 `if(b.sub) …`——即係冇字幕嗰啲書連清都唔清，
         上一本書嘅嘢就噉留咗喺度。
       ⚠ 09-24e：再之前寫 `if(bkDocId !== b.id)`——同一本書閂咗再開就照用舊快取。
         爹哋喺電腦補咗圖，佢部 iPad 冇 refresh 就一直當冇筆記，撳 👀 會再睇一次、蓋過爹哋嗰份。
         同 🙋、打側一樣：開書一定去雲攞。 */
    bkDoc = null; bkDocId = '';
    bkDocLoad(b.id).catch(function(){});
    /* 同個 PDF 一齊攞，唔好排隊。兩個都唔會 reject，而且有時限。 */
    const pRot = BkRot.load(b.id), pTeach = BkTeach.load(b.id);
    RD.doc = await bkOpenDoc(bkPdfUrl(b));
    RD.pageCount = RD.doc.numPages;
    RD.spreads = bkBuildSpreads(RD.pageCount, !!b.cover);
    const pg1 = await RD.doc.getPage(1);
    const vp1 = pg1.getViewport({scale:1});
    const wide = vp1.width * (RD.spreads.some(function(s){ return s.length > 1; }) ? 2 : 1);
    RD.scale = Math.min(2.6, Math.max(1, BK_TARGET_W / Math.max(1, wide)));
    RD.done = await BkDone.load(b.id);
    RD.rotMap = await pRot;
    RD.teach = await pTeach;
    bkBusy(false);
    /* 由邊版開始：
       ① 部機上次睇到邊（localStorage，逐部機獨立）——爹哋講明呢個最理想
       ② 冇嘅話（新機、清咗快取、第一次開）→ 第一版未剔嗰版
       ③ 全部剔晒 → 由頭開始，但要講返一聲
       ⚠ ① 同 ② 唔同嗰陣唔會靜靜雞改佢——佢可能特登揭去後面望幅圖。
         改為出一粒掣俾佢自己跳，一撳就去。 */
    /* 🎓 佢上次喺呢部機揀咗邊個版本。冇揀過＝普通。 */
    RD.mode = 'n';
    try{ if(localStorage.getItem('bk_mode_' + b.id) === 'p') RD.mode = 'p'; }catch(e){}
    if(bkPlusOnly(b)) RD.mode = 'p';
    bkModeSync();
    const last = bkLoadPos(b.id, RD.spreads.length);
    const undone = bkFirstUndone();
    let start = last;
    if(!last) start = (undone >= 0) ? undone : 0;
    await bkShow(start);
    bkSyncDone();
    bkSyncTeach();
    /* ⚠ 舊版喺呢度無條件再叫一次 bkHint(用法)——即係「⏭ 去嗰度」同「全部剔晒」
       兩句一出就即刻俾用法提示蓋走（bkHint 會 textContent 冚晒），09-13a 之後一次都冇出過。
       而家：有嘢要講就講嗰樣，冇先至出用法。 */
    const tI = bkFirstTeach();
    if(!isGuest() && tI >= 0){
      /* 爹哋開書：佢舉過手嘅版行先。 */
      const tp = bkTeachPages(RD.teach);
      const lab = '🙋 Charlotte 想你教：第 ' + tp.slice(0, 6).join('、') + (tp.length > 6 ? '…' : '') + ' 版　';
      if(tI === RD.idx) bkHint(lab, 5000); else bkJump(tI, lab);
    }else if(undone < 0){
      bkHint('呢本書你已經全部剔晒「已經睇完」喇 ☑', 3000);
    }else if(last && undone !== last){
      bkJump(undone);
    }else{
      bkHint(isGuest()
        ? '撥左撥右揭書 · 兩隻手指放大 · 篤一下版面就播／停爹哋把聲'
        : '撥左撥右揭版 · 兩指放大 · 篤一下版面＝播／停 · ← → 揭版 · Esc 出返去', 3600);
    }
  }catch(e){
    const msg = String((e && e.message) || e);
    bkBusy(false);
    if(/pdf\.js/.test(msg)){
      bkFail(isGuest() ? '而家攞唔到睇書嗰個工具。撳一下再試，唔得就同爹哋講聲。'
                       : '攞唔到 pdf.js（CDN 去唔到——公司網絡／廣告攔截都會咁）。',
             msg, function(){ bkOpen(b); });
    }else{
      bkFail(isGuest() ? '呢本書而家開唔到。撳一下再試，唔得就同爹哋講聲。'
                       : '開唔到 ' + bkPdfUrl(b),
             msg, function(){ bkOpen(b); });
    }
  }
}
function bkClose(){
  const v = el('bkReader'); if(!v) return;
  auStop(true);
  bkLogClose();                       /* 入面會自己 bkDwellFlush() */
  renderSeq++;
  clearTimeout(hiTimer);
  v.classList.remove('show');
  v.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('hubOpen');
  el('bkThumbs').classList.remove('show');
  el('bkThGrid').innerHTML = '';
  el('bkAu').classList.remove('show');
  el('bkNow').classList.remove('show');
  el('bkSub').classList.remove('show');
  SUB = {cues:null, page:0, idx:-1, h:0}; bkSubOff = false;
  try{ el('bkSub').style.minHeight = ''; }catch(e){}
  el('bkChat').classList.remove('show');
  RD.inset = null; bkChatMsgs = []; bkChatPage = 0; bkChatBoth = false;
  bkAuInset(0, 0);
  v.style.height = ''; v.style.top = '';
  try{ if(thObs) thObs.disconnect(); }catch(e){}
  thObs = null;
  RD.cache.forEach(function(c){ try{ c.width = c.height = 0; }catch(e){} });
  RD.cache.clear();
  bkWrapEl().innerHTML = '';
  try{ if(RD.doc && RD.doc.destroy) RD.doc.destroy(); }catch(e){}
  RD.doc = null; RD.book = null; RD.spreads = []; RD.natW = RD.natH = 0; RD.done = {};
  RD.teach = {}; RD.rot = 0; RD.rotTmp = {}; RD.rotMap = {};
  bkSaveClose();
  if(!isGuest()) bkTeachPoll().catch(function(){});   /* 你喺書入面清咗，頂部掣要跟 */
}

/* ---------- 縮圖跳頁 ---------- */
let thObs = null;
function bkThumbsOpen(){
  const box = el('bkThumbs'), grid = el('bkThGrid');
  if(!box || !grid || !RD.doc) return;
  if(box.classList.contains('show')){ box.classList.remove('show'); return; }
  box.classList.add('show');
  if(grid.childElementCount){ bkSyncBar(); return; }
  for(let p = 1; p <= RD.pageCount; p++){
    const d = document.createElement('div');
    d.className = 'bkTh'; d.dataset.p = String(p);
    const ph = document.createElement('div'); ph.className = 'bkThBox';
    d.appendChild(ph);
    const lb = document.createElement('div'); lb.textContent = '第 ' + p + ' 版';
    d.appendChild(lb);
    d.onclick = function(){
      auUnlock();
      const i = bkSpreadOfPage(RD.spreads, p);
      box.classList.remove('show');
      if(i >= 0) bkShow(i);
    };
    grid.appendChild(d);
  }
  /* 500 版嘅書一次過畫會即刻卡死。見到先畫，畫完插個記號防止重畫。 */
  thObs = new IntersectionObserver(function(ents){
    ents.forEach(function(en){
      if(!en.isIntersecting) return;
      const d = en.target;
      if(d.dataset.done === '1') return;
      d.dataset.done = '1';
      const p = parseInt(d.dataset.p, 10);
      bkPageCanvas(RD.doc, p, 0.22).then(function(c){
        const ph = d.querySelector('.bkThBox');
        if(ph){ ph.replaceWith(c); }
      }).catch(function(){ d.dataset.done = ''; });
    });
  }, {root:box, rootMargin:'400px'});
  grid.querySelectorAll('.bkTh').forEach(function(d){ thObs.observe(d); });
  bkSyncBar();
  bkSyncDone();                         /* 縮圖度要見到邊幾版剔咗 */
  bkSyncTeach();                        /* 同埋邊幾版舉咗手 */
}

/* ---------- 手指 ----------
   ⚠ 一律自己做 pan／zoom，唔靠原生捲動：原生捲動之下「而家仲揀唔揀得郁」
     好難問得準，而「撥一下」同「捲一下」就會爭。
   ⚠ 由掣起手嘅 touch 唔算撥頁——唔係佢想撳 🔊（第二期）就會變咗揭頁。 */
let TT = null;
let TAPT = 0;                          /* 最後一次手指離開個畫面嘅時間 */
const TAP_SLOP = 16;                   /* 手指郁幾多 px 之內仍然當佢「篤一下」 */
const TAP_MS   = 900;                  /* 撳幾耐之內仍然當佢「篤一下」 */
function tDist(t){
  const dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY;
  return Math.sqrt(dx * dx + dy * dy) || 1;
}
function tMid(t, r){
  return {x:(t[0].clientX + t[1].clientX) / 2 - r.left, y:(t[0].clientY + t[1].clientY) / 2 - r.top};
}
function bkBindTouch(){
  const st = bkStage(); if(!st) return;
  st.addEventListener('touchstart', function(e){
    /* ⚠ 本來淨係排除 button。個 textarea 唔係 button，所以喺 iPad 上面
       撳落個輸入格會當咗「篤一下版面」＝ 播／停錄音；用手指想捲問答嗰段字，
       亦都會變咗拖緊本書。#bkChat 成橛要排除埋。 */
    if(e.target.closest('button, input, textarea, #bkAu, #bkThumbs, #bkChat, #bkSave')) return;
    const r = st.getBoundingClientRect();
    if(e.touches.length === 2){
      const m = tMid(e.touches, r);
      TT = {mode:'pinch', d0:tDist(e.touches), z0:VW.z, x0:VW.x, y0:VW.y, cx:m.x, cy:m.y};
      e.preventDefault();
    }else if(e.touches.length === 1){
      const sw = st.clientWidth;
      TT = {mode:'pan', sx:e.touches[0].clientX, sy:e.touches[0].clientY,
            x0:VW.x, y0:VW.y, t0:Date.now(), moved:false,
            wide:(bkViewW() * VW.z > sw + 2)};
    }
  }, {passive:false});
  st.addEventListener('touchmove', function(e){
    if(!TT) return;
    if(TT.mode === 'pinch' && e.touches.length === 2){
      const r = st.getBoundingClientRect();
      const z = Math.min(VW.fit * 8, Math.max(VW.fit * 0.9, TT.z0 * (tDist(e.touches) / TT.d0)));
      VW.x = TT.cx - (TT.cx - TT.x0) * (z / TT.z0);
      VW.y = TT.cy - (TT.cy - TT.y0) * (z / TT.z0);
      VW.z = z;
      bkApply();
      e.preventDefault();
      return;
    }
    if(TT.mode === 'pan' && e.touches.length === 1){
      const dx = e.touches[0].clientX - TT.sx, dy = e.touches[0].clientY - TT.sy;
      /* ⚠ 本來係 6px。一隻七歲嘅手指撳落塊芒，輕微滾動十幾 px 係常態——
         6px 之下，佢每一下「撳」都會被當成「拖」。
         而且本來一過 6px 就即刻開始拖，本書會喺佢手指下面郁，
         睇落就係「撳極唔得，仲要成本書喺度震」。
         而家：郁夠 TAP_SLOP 先至開始拖，喺呢個範圍內本書紋風不動。 */
      if(Math.abs(dx) > TAP_SLOP || Math.abs(dy) > TAP_SLOP) TT.moved = true;
      if(!TT.moved) return;              /* 未過門檻 ＝ 仲係「撳緊」，本書唔准郁 */
      VW.x = TT.x0 + dx; VW.y = TT.y0 + dy;
      bkApply();
      e.preventDefault();
    }
  }, {passive:false});
  const done = function(e){
    if(!TT) return;
    const t = TT; TT = null;
    if(t.mode === 'pinch'){ bkMaybeHi(); return; }
    const ch = e.changedTouches && e.changedTouches[0];
    if(!ch) return;
    const dx = ch.clientX - t.sx, dy = ch.clientY - t.sy;
    /* 撥頁：淨係喺「橫向已經冇嘢好捲」嗰陣先算，唔係佢想睇右邊嗰版都會跳版。 */
    if(!t.wide && Math.abs(dx) > 60 && Math.abs(dy) < 60 && (Date.now() - t.t0) < 700){
      /* 右至左嘅書（直排中文、日文漫畫）撥返轉頭先係「下一版」。 */
      bkGo((RD.book && RD.book.rtl) ? (dx > 0 ? 1 : -1) : (dx < 0 ? 1 : -1));
      return;
    }
    /* 篤一下 ＝ 播／停嗰一版。
       ⚠ 第一期嘅「篤兩下放大」已經拆走：篤第一下要即刻出聲，就冇得等第二下。
         放大仲有兩指同粒 ⤢——對一個七歲人嚟講「篤一下就有聲」直接得多。 */
    /* ⚠ 本來係 400 毫秒。細路撳嘢好多時係「按落去、諗一諗、先放手」，
       一路撳到 600–800 毫秒好平常。過咗時限就乜都唔會發生，
       而佢完全唔知自己做錯咗乜。 */
    if(!t.moved && (Date.now() - t.t0) < TAP_MS) auTapAt(ch.clientX, ch.clientY);
  };
  st.addEventListener('touchend', function(e){
    /* ⚠⚠ 主因喺呢度。iOS（同 Android）喺 touchend 之後，會補返一串
       mousedown／mouseup／click 出嚟畀啲舊網頁用。
       而下面粒滑鼠 click 又會叫多次 auTapAt ——
       即係佢篤一下，auTapAt 行咗**兩次**：播，跟住即刻停。
       畫面上乜都冇發生，感覺就係「撳極都唔得」。
       時而又得，係因為有時手指郁大咗，touch 嗰路當咗拖，
       反而淨係剩返假 click 嗰一次。
       修法：記低最後一次 touch 幾時，之後 800 毫秒內嘅滑鼠事件一律唔理。
       （呢招個 app 本來就用緊——啲喇叭掣嗰句「touchend 處理 ＋ 擋走跟住嗰個合成 click」。） */
    TAPT = Date.now();
    done(e);
  }, {passive:false});
  st.addEventListener('touchcancel', function(){ TT = null; TAPT = Date.now(); });
  /* 滑鼠（爹哋喺電腦度試機）：拖住 pan，滾輪縮放。 */
  let md = null;
  st.addEventListener('mousedown', function(e){
    if(Date.now() - TAPT < 800) return;
    if(e.target.closest('button, input, textarea, #bkAu, #bkThumbs, #bkChat, #bkSave')) return;
    md = {sx:e.clientX, sy:e.clientY, x0:VW.x, y0:VW.y, moved:false};
    e.preventDefault();
  });
  /* 爹哋喺電腦度試機：撳一下（冇拖過）一樣係播／停。 */
  st.addEventListener('click', function(e){
    if(Date.now() - TAPT < 800) return;          /* 手指嗰下已經處理咗 */
    if(e.target.closest('button, input, textarea, #bkAu, #bkThumbs, #bkChat, #bkSave')) return;
    if(md && md.moved) return;
    auTapAt(e.clientX, e.clientY);
  });
  window.addEventListener('mousemove', function(e){
    if(!md) return;
    if(Math.abs(e.clientX - md.sx) > 4 || Math.abs(e.clientY - md.sy) > 4) md.moved = true;
    VW.x = md.x0 + (e.clientX - md.sx); VW.y = md.y0 + (e.clientY - md.sy);
    bkApply();
  });
  window.addEventListener('mouseup', function(){ setTimeout(function(){ md = null; }, 0); });
  st.addEventListener('wheel', function(e){
    if(!el('bkReader').classList.contains('show')) return;
    /* 冇呢句，喺電腦度想碌問答嗰段字，會變咗放大本書（因為下面有 preventDefault）。 */
    if(e.target.closest('#bkChat, #bkThumbs, #bkAu, #bkSave')) return;
    const r = st.getBoundingClientRect();
    bkZoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - r.left, e.clientY - r.top);
    e.preventDefault();
  }, {passive:false});
}

/* ================= Charlotte 嗰個書架 ================= */
async function bkRenderShelf(){
  const box = el('bkHubBox'); if(!box) return;
  ensureBooks();
  /* ⚠ 呢度本來係 bkItems(true) —— 即係 state.books 嘅**原始 array 次序**。
     但管理表係用 bkOrdered() 顯示（科目 → 分類 → array 次序），
     兩邊根本唔同。所以爹哋喺管理表拖完，書架上面睇落好似冇郁過。
     而管理表底下嗰句仲寫住「上下次序就係 Charlotte 書架上見到嘅次序」——
     嗰句由第一期開始就係假嘅。
     而家兩邊行同一個 bkOrdered()，嗰句先至係真。 */
  const items = bkOrdered('live').map(function(o){ return o.it; })
    .filter(function(x){ return x.url && x.title; });
  box.innerHTML = '';
  if(!items.length) return;
  const sec = document.createElement('div');
  sec.className = 'bkShelf';
  const h = document.createElement('div');
  h.className = 'bkShelfT';
  h.textContent = '📕 睇書';
  sec.appendChild(h);
  const grid = document.createElement('div');
  grid.className = 'bkCards';
  sec.appendChild(grid);
  box.appendChild(sec);
  items.forEach(function(x){
    const card = document.createElement('div');
    card.className = 'bkCard';
    card.dataset.bid = x.id;            /* 書 id 唔係網址，入得 DOM */
    /* ⚠ 條 URL 由頭到尾唔會入 DOM：唔做 data-url、唔做 <a href>。
       撳落去嗰刻先由 state 攞返。 */
    const cov = document.createElement('div');
    cov.className = 'bkCov';
    cov.textContent = '📕';
    card.appendChild(cov);
    const bot = document.createElement('div');
    bot.className = 'bkCardB';
    const t = document.createElement('span');
    t.className = 'bkT'; t.textContent = x.title;
    bot.appendChild(t);
    /* 🔊：佢讀唔曬啲字。一排冇喇叭嘅書名，對佢嚟講就係一堆花紋。 */
    const spk = document.createElement('button');
    spk.type = 'button'; spk.className = 'hcSpk'; spk.textContent = '🔊';
    spk.setAttribute('aria-label', '讀出：' + x.title);
    let fired = 0;
    const doSpeak = function(e){
      const now = Date.now();
      if(now - fired < 400) return;
      fired = now;
      e.stopPropagation(); e.preventDefault();
      if(typeof window.ttsSpeak === 'function') window.ttsSpeak(x.title, spk);
    };
    spk.addEventListener('touchend', doSpeak, {passive:false});
    spk.addEventListener('click', doSpeak);
    bot.appendChild(spk);
    card.appendChild(bot);
    card.onclick = function(){ bkOpen(x); };
    grid.appendChild(card);
    /* 封面陸續填返落去——唔可以等齊晒先畫，本本書都要等就變咗一版空白。 */
    BookCloud.covGet(x.id).then(function(d){
      if(!d) return;
      const img = document.createElement('img');
      img.alt = ''; img.src = d;
      cov.textContent = ''; cov.appendChild(img);
    }).catch(function(){});
  });
  /* 🙋 有舉過手嘅書，封面角落出個牌。兩個人見到一樣（同條橫額一樣嘅道理）。 */
  BkTeach.all().then(function(m){
    grid.querySelectorAll('.bkCard').forEach(function(card){
      const old = card.querySelector('.bkCardTeach');
      if(old) old.remove();
      const pg = bkTeachPages((m || {})[card.dataset.bid]);
      card.classList.toggle('teach', !!pg.length);
      if(!pg.length) return;
      const s = document.createElement('span');
      s.className = 'bkCardTeach'; s.textContent = '🙋 等爹哋教 · ' + pg.length + ' 版';
      card.appendChild(s);
    });
    bkTeachAll = m || {};
    bkTeachAlertSync(bkTeachAll);       /* 順手更新頂部嗰粒 */
  }).catch(function(){});
}

/* ================= 爹哋張管理表 ================= */
let bkDrag = null;
/* ⚠ 舊版將 pointermove／pointerup 掛喺粒 ⠿ 度，仲 setPointerCapture()。
   但拖成功一格之後我哋會 bkRenderRows() 重畫成張表——粒 ⠿ 連同個 capture
   一齊俾人拆咗，之後嘅 pointermove 邊度都唔會去。
   即係「拖得郁一格，然後就死咗」，睇落就係「拖唔郁」。
   修法：郁同放手一律掛喺 window，重畫幾多次都唔關佢事。 */
function bkBindDrag(box){
  box.querySelectorAll('.bkGrip').forEach(function(g){
    g.addEventListener('pointerdown', function(e){
      const row = g.closest('.bkRow'); if(!row) return;
      bkDrag = {id:row.dataset.id, row:row, y:e.clientY, moved:false};
      row.classList.add('dragging');
      e.preventDefault();
    });
  });
  if(bkBindDrag._on) return;            /* window 嗰兩個只掛一次 */
  bkBindDrag._on = 1;
  window.addEventListener('pointermove', function(e){
      if(!bkDrag) return;
      if(Math.abs(e.clientY - bkDrag.y) < 6) return;
      bkDrag.moved = true;
      const sec = bkDrag.row.closest('.hubStSec'); if(!sec) return;
      const rows = [].slice.call(sec.querySelectorAll('.bkRow'));
      let tgt = null, after = false;
      rows.forEach(function(r){
        if(r === bkDrag.row) return;
        const b = r.getBoundingClientRect();
        if(e.clientY >= b.top && e.clientY <= b.bottom){ tgt = r; after = (e.clientY > b.top + b.height / 2); }
      });
      if(!tgt) return;
      if(bkMove(bkDrag.id, tgt.dataset.id, after)){
        bkDrag.y = e.clientY;
        save(); bkRenderRows();
        const nr = document.querySelector('.bkRow[data-id="' + bkDrag.id + '"]');
        if(nr){ bkDrag.row = nr; nr.classList.add('dragging'); }
      }
  });
  const stop = function(){
    if(!bkDrag) return;
    try{ bkDrag.row.classList.remove('dragging'); }catch(err){}
    const moved = bkDrag.moved;
    bkDrag = null;
    if(moved){ bkRenderRows(); bkRenderShelf(); }
  };
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
}
/* 讀逐字稿：names 逐個試，第一個有 [PAGE::N] 嘅就用，存落 doc/<id>/<key>。
   普通（sub）同學霸（sub2）行同一個。 */
async function bkReadSub(b, names, key){
  let gone = 0;
  for(const nm of names){
    try{
      const rr = await fetch(bkFolder(b.url) + nm, {cache:'no-store'});
      if(!rr.ok){ if(rr.status === 404) gone++; continue; }
      const p = bkParseRead(await rr.text());
      if(!p.found.length) continue;
      const ref = BookCloud.ref();
      if(ref) await ref.child('doc/' + b.id + '/' + key).set(p.pages);
      if(bkDocId === b.id && bkDoc) bkDoc[key] = p.pages;
      return p.found.length;
    }catch(e){}
  }
  /* ⚠ 10-22a：個個名都確定冇（404）先清雲端舊字幕；斷線唔清。同 text.md 嗰個 bug 一樣。 */
  if(gone === names.length) await bkClearSub(b, key);
  return 0;
}
async function bkClearSub(b, key){
  const ref = BookCloud.ref();
  try{ if(ref) await ref.child('doc/' + b.id + '/' + key).remove(); }catch(e){}
  bkDocSet(b.id, {[key]:null});
}
/* 記憶體嗰份 bkDoc 同雲端一齊改（淨係當佢係同一本書先改）。 */
function bkDocSet(id, f){
  if(!(bkDoc && bkDocId === id)) return;
  Object.keys(f).forEach(function(k){ if(f[k] === null) delete bkDoc[k]; else bkDoc[k] = f[k]; });
}
function bkNoteTxt(b){
  if(!b.pages) return '仲未檢查過。貼咗網址就撳「🔍 檢查」。';
  const L = ['✓ ' + b.pages + ' 版' + (b.cov ? ' · 有封面' : ' · 冇封面')];
  L.push((b.aud && b.aud.length)
    ? ('🔊 錄音 ' + b.aud.length + ' 段（檔名 p' + bkPad(2, b.audW || 2) + '.mp3 呢套）：第 ' +
       b.aud.join('、') + ' 版')
    : (bkHasPlus(b) ? '🔊 冇普通版錄音：本書淨係有學霸版（開書直接播學霸版，唔使先有普通版）'
                    : '🔊 一段錄音都冇（放 audio/p02.mp3 呢種檔名落本書個資料夾，再撳一次檢查）'));
  if(bkHasPlus(b)){
    L.push('🎓 學霸版 ' + b.aud2.length + ' 段（audio-plus/，檔名 p' + bkPad(2, b.audW2 || 2) + '.mp3 呢套）：第 ' +
           b.aud2.join('、') + ' 版');
    L.push(b.sub2 ? ('💬 學霸版字幕 ' + b.sub2 + ' 版（read-plus.txt）')
                  : '💬 學霸版冇字幕（放 read-plus.txt 落本書個資料夾；冇就播學霸版嗰陣冇字幕）');
  }else if(b.aud && b.aud.length){
    L.push('🎓 冇學霸版（想加：同一套檔名放入 audio-plus/ 資料夾，再撳一次檢查）');
  }
  if(b.txt === 'ok'){
    let s = '✓ text.md：' + (b.txtN || 0) + ' 版';
    if(b.empty && b.empty.length) s += ' · 抽唔到字嘅版：' + b.empty.join('、');
    if(b.gaps && b.gaps.length)   s += ' · 缺咗：' + b.gaps.join('、');
    if(b.suspect && b.suspect.length) s += ' · ⚠ OCR 自己標咗有機會出錯：' + b.suspect.join('、');
    L.push(s);
  }else if(b.txt === 'none'){
    L.push('· 冇 text.md（唔影響睇書。第三期要 AI 答書入面嘅嘢就要有）');
  }
  /* ⚠ read.txt 本來淨係喺撳完之後彈嗰句提示度出現一下，張表上面一個字都冇——
     撳咗第二本書就永遠搵唔返。逐字稿（字幕）同 text.md 一樣要企喺度。 */
  L.push(b.sub
    ? ('💬 字幕 ' + b.sub + ' 版（read.txt）')
    : '💬 冇字幕（放 read.txt 落本書個資料夾，再撳一次檢查。read.md 一樣收）');
  const dn = (b.doneN || 0);
  if(dn) L.push('☑ 已經睇完 ' + dn + ' / ' + b.pages + ' 版（上次撳「🔍 檢查」嗰陣數）');
  const tp = bkTeachPages(bkTeachAll[b.id]);
  if(tp.length) L.push('🙋 Charlotte 想你教：第 ' + tp.join('、') + ' 版（撳「👁 睇下」開書會帶你去）');
  return L.join('\n');
}
function bkBookLive(id){
  ensureBooks();
  for(let i = 0; i < state.books.length; i++){ if(state.books[i] && state.books[i].id === id) return state.books[i]; }
  return null;
}
function bkUnfold(x){
  if(!x) return;
  const st = (x.st === 'live' || x.st === 'arch') ? x.st : 'pool';
  admSetFold('bk|sec|' + st, false);
  admSetFold('bk|' + st + '|' + (x.subj || 'other'), false);
  if(x.cat) admSetFold('bk|' + st + '|' + (x.subj || 'other') + '|' + x.cat, false);
}
function bkRenderRows(){
  const box = el('bkRows'); if(!box) return;
  ensureBooks();
  box.innerHTML = '';
  const dl = el('bkCatList');
  if(dl){
    dl.innerHTML = '';
    const seen = [];
    bkItems(false).forEach(function(x){ if(x.cat && seen.indexOf(x.cat) < 0) seen.push(x.cat); });
    seen.forEach(function(c){ const o = document.createElement('option'); o.value = c; dl.appendChild(o); });
  }
  /* 26a：同學習連結一套——平時一本一行，撳先打開（一次一本）；頂頭搵字 ＋ 科目 chip；科目／分類摺得埋。 */
  const K = 'bk', AS = admState(K), filt = admFiltering(K);
  const hit = function(x){ return admMatch(K, x.subj, [x.title, x.cat, x.url, bkSubjOf(x.subj).name]); };
  const all = bkItems(false);
  let found = 0;
  BK_ST.forEach(function(st){
    const ord = bkOrdered(st.k);
    const shown = ord.filter(function(o){ return hit(o.it); });
    found += shown.length;
    const sec = document.createElement('details');
    sec.className = 'hubStSec'; sec.dataset.st = st.k;
    const skey = 'bk|sec|' + st.k;
    sec.open = filt ? shown.length > 0
                    : !admFolded(skey, st.k === 'arch' || (st.k === 'pool' && !ord.length));
    const sm = document.createElement('summary');
    sm.textContent = st.name + '　' + (filt ? '搵到 ' + shown.length + ' / ' : '') + ord.length + ' 本　（' + st.note + '）';
    sm.addEventListener('click', function(){ if(!admFiltering(K)) admSetFold(skey, sec.open); });
    sec.appendChild(sm);
    if(!ord.length){
      const p = document.createElement('p');
      p.className = 'subnote'; p.textContent = '（冇）';
      sec.appendChild(p);
    }
    let ls = '', lc = null, subjF = false, catF = false;
    shown.forEach(function(o){
      const x = o.it;
      if(o.subj.k !== ls){
        const h = document.createElement('div');
        h.className = 'hubMgSubj';
        h.innerHTML = '<span class="hubDot" style="background:' + o.subj.color + '"></span>' +
                      '<span style="color:' + o.subj.color + '">' + o.subj.name + '</span>';
        subjF = admFoldHead(h, K, 'bk|' + st.k + '|' + o.subj.k,
                            shown.filter(function(y){ return y.subj.k === o.subj.k; }).length, bkRenderRows);
        sec.appendChild(h); ls = o.subj.k; lc = null; catF = false;
      }
      if(subjF) return;
      if((o.cat || '') !== lc){
        lc = o.cat || '';
        catF = false;
        if(lc){
          const c = document.createElement('div'); c.className = 'hubMgCat'; c.textContent = lc;
          catF = admFoldHead(c, K, 'bk|' + st.k + '|' + o.subj.k + '|' + lc,
                             shown.filter(function(y){ return y.subj.k === o.subj.k && (y.cat || '') === lc; }).length, bkRenderRows);
          sec.appendChild(c);
        }
      }
      if(catF) return;
      if(AS.open !== x.id){
        const bad0 = bkUrlProblem(x.url);
        const tp = bkTeachPages(bkTeachAll[x.id]);
        sec.appendChild(admCompact(K, {cls:'bkRow', id:x.id, grip:'hrGrip bkGrip', title:x.title,
          /* 🙋 係要你做嘢嘅，擺最前、講埋邊幾版（摺成一行都唔可以收埋佢） */
          sub:(tp.length ? '🙋 Charlotte 想你教：第 ' + tp.join('、') + ' 版 · ' : '') +
              (x.pages ? x.pages + ' 版' : '未檢查') +
              ((x.aud && x.aud.length) ? ' · 🔊 ' + x.aud.length : '') +
              (String(x.url || '').replace(/\/+$/, '').split('/').pop() ? ' · ' + String(x.url).replace(/\/+$/, '').split('/').pop() : ''),
          warn:(bad0 ? '網址有問題' : '')}, bkRenderRows));
        return;
      }
      const row = document.createElement('div');
      row.className = 'bkRow'; row.dataset.id = x.id;

      const l1 = document.createElement('div'); l1.className = 'bkLine';
      if(!filt){
        const grip = document.createElement('span');
        grip.className = 'hrGrip bkGrip'; grip.textContent = '⠿'; grip.title = '拖住換位';
        l1.appendChild(grip);
      }
      const sel = document.createElement('select');
      BK_SUBJ.forEach(function(s){
        const op = document.createElement('option'); op.value = s.k; op.textContent = s.name;
        if(s.k === x.subj) op.selected = true;
        sel.appendChild(op);
      });
      sel.onchange = function(){ const cur = bkBookLive(x.id); if(!cur) return; cur.subj = sel.value; bkUnfold(cur); save(); bkRenderRows(); };
      l1.appendChild(sel);
      const cat = document.createElement('input');
      cat.type = 'text'; cat.placeholder = '分類（例：單元一）'; cat.value = x.cat || '';
      cat.setAttribute('list', 'bkCatList');
      cat.style.cssText = 'flex:0 1 150px;min-width:0';
      cat.onchange = function(){ const cur = bkBookLive(x.id); if(!cur) return; cur.cat = cat.value.trim(); bkUnfold(cur); save(); bkRenderRows(); };
      l1.appendChild(cat);
      const ti = document.createElement('input');
      ti.type = 'text'; ti.className = 'bkTi'; ti.placeholder = '書名（Charlotte 見到嘅字）';
      ti.value = x.title || '';
      ti.onchange = function(){ const cur = bkBookLive(x.id); if(!cur) return; cur.title = ti.value.trim(); save(); };
      l1.appendChild(ti);
      row.appendChild(l1);

      const l2 = document.createElement('div'); l2.className = 'bkLine';
      const url = document.createElement('input');
      url.type = 'text'; url.className = 'bkUrl';
      url.placeholder = 'https://wcheung1.github.io/homework-hub/books/sci-1a/';
      url.value = x.url || '';
      url.onchange = function(){
        const cur = bkBookLive(x.id); if(!cur) return;
        const v = bkFolder(url.value);
        if(v !== cur.url){ cur.url = v; cur.pages = 0; cur.txt = ''; save(); }
        url.value = v;
        bkRenderRows();
      };
      l2.appendChild(url);
      const chk = document.createElement('button');
      chk.type = 'button'; chk.className = 'btn'; chk.textContent = '🔍 檢查';
      chk.onclick = function(){ const cur = bkBookLive(x.id) || x; bkCheck(cur, chk); };
      l2.appendChild(chk);
      row.appendChild(l2);

      const l3 = document.createElement('div'); l3.className = 'bkLine';
      const cl = document.createElement('label'); cl.className = 'bkLbl';
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!x.cover;
      cb.onchange = function(){ const cur = bkBookLive(x.id); if(!cur) return; cur.cover = cb.checked; save(); };
      cl.appendChild(cb);
      cl.appendChild(document.createTextNode(' 第 1 版自己一版（封面）'));
      l3.appendChild(cl);
      const rl = document.createElement('label'); rl.className = 'bkLbl';
      const rb = document.createElement('input'); rb.type = 'checkbox'; rb.checked = !!x.rtl;
      rb.onchange = function(){ const cur = bkBookLive(x.id); if(!cur) return; cur.rtl = rb.checked; save(); };
      rl.appendChild(rb);
      rl.appendChild(document.createTextNode(' 由右揭到左'));
      l3.appendChild(rl);
      const ol = document.createElement('label'); ol.className = 'bkLbl';
      ol.appendChild(document.createTextNode(' 字幕偏移 '));
      const ob = document.createElement('input');
      ob.type = 'number'; ob.step = '0.1'; ob.value = String(x.off || 0);
      ob.style.cssText = 'width:64px;padding:3px 5px';
      ob.title = 'MP3 開頭成日有一小段編碼器加嘅靜音。字幕成本書都早咗就填負數，遲咗就填正數。';
      ob.onchange = function(){ const cur = bkBookLive(x.id); if(!cur) return; const v = parseFloat(ob.value); cur.off = isFinite(v) ? v : 0; save(); };
      ol.appendChild(ob);
      ol.appendChild(document.createTextNode(' 秒'));
      l3.appendChild(ol);
      const ops = document.createElement('div'); ops.className = 'bkOps';
      /* 拖粒 ⠿ 喺電腦度好用，但喺 iPad 上面同埋一拖就重畫嘅情況下唔穩陣。
         呢兩粒掣係同一件事嘅可靠版本，兩樣並存。 */
      const peers = bkPeers(x), pk = peers.indexOf(x);
      [['▲', -1, '同上面嗰本調位'], ['▼', 1, '同下面嗰本調位']].forEach(function(o){
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'btn'; b.textContent = o[0]; b.title = o[2];
        b.disabled = filt || !peers[pk + o[1]];
        b.onclick = function(){
          const cur = bkBookLive(x.id); if(!cur) return;
          if(bkNudge(cur, o[1])){ save(); bkRenderRows(); bkRenderShelf(); }
        };
        ops.appendChild(b);
      });
      BK_ST.forEach(function(s){
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'btn hrSt' + (x.st === s.k ? ' on' : '');
        b.textContent = s.name; b.title = s.note;
        b.onclick = function(){ const cur = bkBookLive(x.id); if(!cur) return; bkSetSt(cur, s.k); bkUnfold(cur); save(); bkRenderRows(); };
        ops.appendChild(b);
      });
      const rs = document.createElement('button');
      rs.type = 'button'; rs.className = 'btn'; rs.textContent = '↺ 清剔';
      rs.title = '清走 Charlotte 喺呢本書剔咗嘅記錄（想佢重新睇一次嗰陣用）';
      rs.onclick = async function(){
        if(!confirm('清走《' + (x.title || '') + '》所有「已經睇完」嘅剔？\n\n佢要重新逐版剔過。')) return;
        await BkDone.clear(x.id);
        const cur = bkBookLive(x.id); if(cur) cur.doneN = 0;
        save(); bkRenderRows();
        say('清咗');
      };
      ops.appendChild(rs);
      const pv = document.createElement('button');
      pv.type = 'button'; pv.className = 'btn'; pv.textContent = '👁 睇下';
      pv.onclick = function(){ hide('bkAdminModal'); bkOpen(bkBookLive(x.id) || x); };
      ops.appendChild(pv);
      const del = document.createElement('button');
      del.type = 'button'; del.className = 'btn danger'; del.textContent = '🗑';
      del.title = '刪走';
      del.onclick = function(){
        if(!confirm('刪走《' + (x.title || '冇書名') + '》？\n\n唔想 Charlotte 見到但想留返，撳「📦 封存」好過刪。')) return;
        ensureBooks();
        const i = state.books.findIndex(function(y){ return y && y.id === x.id; });
        if(i >= 0) state.books.splice(i, 1);
        save();
        BookCloud.del(x.id).catch(function(){});
        bkRenderRows(); bkRenderShelf();
      };
      ops.appendChild(del);
      l3.appendChild(ops);
      row.appendChild(l3);

      const bad = bkUrlProblem(x.url);
      const note = document.createElement('p');
      note.className = 'bkNote' + (bad ? ' bad' : (x.pages ? ' ok' : ''));
      note.textContent = bad ? ('⚠ ' + bad) : bkNoteTxt(x);
      row.appendChild(note);
      sec.appendChild(admShut(K, row, bkRenderRows));
    });
    box.appendChild(sec);
  });
  if(filt && all.length && !found){
    const p = document.createElement('p'); p.className = 'subnote';
    p.textContent = '搵唔到。撳上面「✕ 清除」睇返晒。';
    box.appendChild(p);
  }
  admBar(K, box, BK_SUBJ.map(function(sj){
    return {k:sj.k, name:sj.name, color:sj.color, n:all.filter(function(x){ return x.subj === sj.k; }).length};
  }).filter(function(sj){ return sj.n; }), bkRenderRows, '書', found);
  bkBindDrag(box);
  const n = el('bkEditNote');
  if(n) n.textContent = '共 ' + bkItems(false).length + ' 本。Charlotte 個書架同呢度一模一樣：' +
    '先按科目（中文→英文→數學→科學→人文→其他），再按分類，然後先至係你排嘅次序。' +
    '　調位撳 ▲ ▼（同上下嗰本換），或者拖粒 ⠿。' +
    '　⚠ 只可以喺同一科同一分類入面調 —— 唔同科嘅書喺書架上本身就分開咗。';
}

/* 🔍 檢查：貼完即刻試一次，唔會等 Charlotte 撳開先發現（北極星第二條）。
   做三件事：開個 PDF 數版數、抽第 1 頁做封面、順手攞 text.md 切版報窿。 */
async function bkCheck(b, btn){
  const bad = bkUrlProblem(b.url);
  if(bad){ say(bad); return; }
  const old = btn ? btn.textContent : '';
  if(btn){ btn.disabled = true; btn.textContent = '⏳ 試緊…'; }
  try{
    const doc = await bkOpenDoc(bkPdfUrl(b));
    b.pages = doc.numPages;
    /* 封面：第 1 版縮到 240px 闊，JPEG q0.7，大約 15–30KB。
       擺去平行節點，唔可以入主 state（全樹監聽）。 */
    b.cov = false;
    try{
      const pg = await doc.getPage(1);
      const v1 = pg.getViewport({scale:1});
      const c = await bkPageCanvas(doc, 1, Math.max(0.1, BK_COV_W / Math.max(1, v1.width)));
      const d = c.toDataURL('image/jpeg', 0.7);
      c.width = c.height = 0;
      b.cov = await BookCloud.covPut(b.id, d);
    }catch(e){ console.warn('封面', e); }
    /* text.md 可有可無。攞唔到唔係錯——但一定要講返，唔可以靜靜雞當佢有。 */
    b.txt = 'none'; b.txtN = 0; b.empty = []; b.gaps = []; b.suspect = [];
    try{
      const r = await fetch(bkTxtUrl(b), {cache:'no-store'});
      if(r.ok){
        const p = bkParseText(await r.text(), b.pages);
        b.txt = 'ok'; b.txtN = p.found.length;
        b.empty = p.empty; b.gaps = p.gaps; b.suspect = p.suspect;
        await BookCloud.docPut(b.id, {id:b.id, txt:p.pages, empty:p.empty, gaps:p.gaps, at:fmtDate(new Date())});
        bkDocSet(b.id, {txt:p.pages, empty:p.empty, gaps:p.gaps});
      }else if(r.status === 404){
        /* ⚠ 10-22a：資料夾冇 text.md，就要清走雲端舊嗰份。以前唔清——呢本書個 id 以前用過另一個資料夾，
           就會一直用住嗰本書嘅字（William 10-22：Unit 2 食咗 Unit 1 嘅字）。
           淨係 404 先清；冇網、500 嗰啲唔清，費事一斷線就洗走啱嘅嘢。 */
        await BookCloud.docPut(b.id, {txt:null, empty:null, gaps:null});
        bkDocSet(b.id, {txt:null, empty:null, gaps:null});
      }
    }catch(e){ console.warn('text.md', e); }
    /* 逐版試一次 audio/pNN.mp3。GitHub Pages 冇 directory listing，
       所以只可以按約定去試，唔可以列表。攞唔到就當冇——冇錄音唔係錯。 */
    /* 🎓 兩個資料夾同時掃：多咗一倍試探，但同時行就唔使等多一倍時間。 */
    await Promise.all([bkScanAudio(b), bkScanPlus(b)]);
    /* read.txt 先，冇就試 read.md —— 你點放都唔會錯。 */
    try{
      const dn = await BkDone.load(b.id);
      b.doneN = Object.keys(dn || {}).filter(function(k){ return dn[k]; }).length;
    }catch(e){ b.doneN = 0; }
    b.sub = await bkReadSub(b, ['read.txt', 'read.md'], 'sub');
    /* 學霸版冇錄音，佢份逐字稿就冇用——唔讀。 */
    b.sub2 = bkHasPlus(b) ? await bkReadSub(b, ['read-plus.txt', 'read-plus.md'], 'sub2') : 0;
    try{ if(doc.destroy) doc.destroy(); }catch(e){}
    save();
    bkRenderRows();
    say('✓ ' + b.pages + ' 版' + (b.cov ? '、封面攞到' : '、封面攞唔到') +
        (b.txt === 'ok' ? '、text.md ' + b.txtN + ' 版' : '、冇 text.md') +
        '、錄音 ' + b.aud.length + ' 段' + (b.sub ? ('、字幕 ' + b.sub + ' 版') : '、冇字幕') +
        (bkHasPlus(b) ? ('、🎓 學霸版 ' + b.aud2.length + ' 段' + (b.sub2 ? '（字幕 ' + b.sub2 + ' 版）' : '（冇字幕）')) : ''));
  }catch(e){
    b.pages = 0; save(); bkRenderRows();
    const msg = String((e && e.message) || e);
    say(/pdf\.js/.test(msg) ? ('攞唔到 pdf.js：' + cut(msg, 90))
                            : ('開唔到 ' + bkPdfUrl(b) + '　' + cut(msg, 90)));
  }finally{
    if(btn){ btn.disabled = false; btn.textContent = old; }
  }
}

/* ⬇ 匯出書單：次序就係 Charlotte 見到嘅次序——冇咗次序，份檔就講唔到「邊本擺上面」。
   順手出埋 text.md 嘅情況，等你貼上嚟嗰陣我一眼睇到邊本要補。 */
function bkExportMd(){
  ensureBooks();
  const all = bkItems(false);
  const L = ['# 睇書設定　' + fmtDate(new Date()), '',
             '共 ' + all.length + ' 本。下面嘅上下次序，就係 Charlotte 書架上見到嘅次序。',
             '頁碼一律係 PDF 物理頁碼（第 1 版＝封面），唔係書上面印嗰個。',
             '錄音檔名：`audio/p02.mp3` —— 逐版一個，用同一套物理頁碼。',
             '至少兩位補零，多過兩位照寫：p02、p99、**p100**、p101。',
             '（想要 p002 呢種三位補零都收，但一本書入面要一致。）',
             '🎓 學霸版：同一套檔名放入 `audio-plus/`（例如 `audio-plus/p02.mp3`），字幕叫 `read-plus.txt`。', ''];
  BK_ST.forEach(function(st){
    const ord = bkOrdered(st.k);
    L.push('---', '', '## ' + st.name + '（' + st.note + '）　' + ord.length + ' 本', '');
    if(!ord.length){ L.push('（冇）', ''); return; }
    let ls = '', lc = null;
    ord.forEach(function(o){
      const x = o.it;
      if(o.subj.k !== ls){ L.push('### ' + o.subj.name); ls = o.subj.k; lc = null; }
      if((o.cat || '') !== lc){ lc = o.cat || ''; if(lc) L.push('', '**' + lc + '**'); }
      L.push('', '- **' + (x.title || '（冇書名）') + '**');
      L.push('  - 資料夾：' + (x.url || '（未填）'));
      L.push('  - 排版：' + (x.cover ? '第 1 版自己一版' : '由第 1 版就孖埋') +
             ' · ' + (x.rtl ? '由右揭到左' : '由左揭到右'));
      L.push('  - 版數：' + (x.pages || '（未檢查）') + ' · 封面：' + (x.cov ? '有' : '冇'));
      L.push('  - 錄音：' + ((x.aud && x.aud.length) ? (x.aud.length + ' 段（第 ' + x.aud.join('、') + ' 版）') : '冇'));
      if(x.aud2 && x.aud2.length) L.push('  - 🎓 學霸版：' + x.aud2.length + ' 段（第 ' + x.aud2.join('、') + ' 版）');
      if(x.txt === 'ok'){
        L.push('  - text.md：' + (x.txtN || 0) + ' 版' +
               (x.empty && x.empty.length ? ' · 抽唔到字：' + x.empty.join('、') : '') +
               (x.gaps && x.gaps.length ? ' · 缺咗：' + x.gaps.join('、') : '') +
               (x.suspect && x.suspect.length ? ' · ⚠ OCR 標咗有機會出錯：' + x.suspect.join('、') : ''));
      }else if(x.pages){
        L.push('  - text.md：冇');
      }
    });
    L.push('');
  });
  /* ⚠ 本來呢度寫住「## 未做嘅：AI 睇孖頁答問題：第三期」——第三期 09-11a 已經做咗，
     呢句一直喺匯出度講大話。刪走。 */
  return L.join('\n');
}

/* ⬇ 匯出睇書記錄：逐日、逐本、逐版。
   出嘅係**真實秒數**，唔係「揭過／睇咗」呢種已經判過嘅字——
   你想改門檻、想攞去俾第二個 AI 分析，資料都仲喺度。 */
/* 🙋 舉手同教咗嘅記錄（由 Data Log 攞，唔係由雲攞）——即係「幾時舉、幾時教」都有。 */
function bkTeachLogMd(){
  const tl = ((state.ai && state.ai.log) || []).filter(function(x){
    return x && x.type === 'book' && (x.kind || '') === 'teach';
  }).slice().sort(function(a, b){ return String(b.at).localeCompare(String(a.at)); });
  const L = ['---', '', '## 🙋 請爹哋教（舉手／教咗）', ''];
  if(!tl.length){ L.push('（仲未有）', ''); return L; }
  tl.forEach(function(x){
    const who = (x.by === 'kid') ? 'Charlotte' : '爹哋';
    const act = x.on ? '🙋 舉手' : ((x.by === 'kid') ? '取消' : '✓ 教咗');
    const pg = (Array.isArray(x.pages) && x.pages.length) ? x.pages.join('、') : String(x.page || '');
    const nm = String(x.text || '').replace(/^.*《/, '').replace(/》.*$/, '') || '（冇書名）';
    L.push('- ' + fmtStampBk(x.at) + '　' + who + '　' + act + '　《' + nm + '》第 ' + pg + ' 版');
  });
  L.push('');
  return L;
}
function fmtStampBk(at){
  const d = new Date(at);
  if(isNaN(d.getTime())) return String(at || '');
  return fmtDate(d) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function bkLogExportMd(){
  const list = ((state.ai && state.ai.log) || []).filter(function(x){
    return x && x.type === 'book' && (x.kind || '') === 'read';
  });
  const L = ['# 睇書記錄　' + fmtDate(new Date()), '',
             '共 ' + list.length + ' 次。頁碼係 PDF 物理頁碼（第 1 版＝封面）。',
             '「秒」係真實停留秒數（連幾秒都照記）；「聽」係嗰版錄音聽到最遠嗰一點。',
             '顯示上少過 ' + BK_SEEN_S + ' 秒當「揭過」，但下面出嘅係原始數字。', ''];
  if(!list.length){ L.push('（仲未有記錄）', ''); return L.concat(bkTeachLogMd()).join('\n'); }
  const days = [];
  const byDay = {};
  list.forEach(function(x){
    const d = fmtDate(new Date(x.at));
    if(!byDay[d]){ byDay[d] = []; days.push(d); }
    byDay[d].push(x);
  });
  days.sort().reverse().forEach(function(d){
    L.push('---', '', '## ' + d, '');
    byDay[d].forEach(function(x){
      const who = (x.by === 'kid') ? 'Charlotte' : '爹哋試機';
      const nm = String(x.text || '').replace(/^.*《/, '').replace(/》.*$/, '') || '（冇書名）';
      L.push('### 《' + nm + '》　' + who + '　共 ' + bkSecTxt(x.sec || 0));
      L.push('');
      const pg = x.pg || {};
      const ks = Object.keys(pg).map(Number).sort(function(a, b){ return a - b; });
      if(!ks.length){ L.push('（呢次冇逐版明細——舊版本嘅記錄）', ''); return; }
      /* 有聽過學霸版先加一欄——冇學霸版嘅書張表同以前一模一樣。 */
      const hasP = ks.some(function(p){ return pg[p][2]; });
      L.push('| 版 | 停留（秒） | 錄音聽咗 |' + (hasP ? ' 學霸版聽咗 |' : ''));
      L.push('|---|---|---|' + (hasP ? '---|' : ''));
      ks.forEach(function(p){
        L.push('| ' + p + ' | ' + (pg[p][0] | 0) + ' | ' + (pg[p][1] ? (pg[p][1] + '%') : '—') + ' |' +
               (hasP ? (' ' + (pg[p][2] ? (pg[p][2] + '%') : '—') + ' |') : ''));
      });
      L.push('');
    });
  });
  return L.concat(bkTeachLogMd()).join('\n');
}
function bkDownload(name, txt){
  const blob = new Blob([txt], {type:'text/markdown;charset=utf-8'});
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = u; a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(function(){ try{ a.remove(); URL.revokeObjectURL(u); }catch(e){} }, 4000);
}

/* ================= 第三期：問答 ＋ 補圖 =================
   ⚠ 呢度只識叫 window.bookAI 一道門。prompt、callAI、睇相線全部喺 AI 嗰個 IIFE，
     呢邊一個字都唔知——見嗰邊嘅註解。 */
let bkDoc = null, bkDocId = '';
/* fresh：唔理快取，一定去雲攞（🖼 補圖面板用：你喺呢部機補緊嗰陣，佢部 iPad 可能啱啱 👀 寫咗幾版）。 */
async function bkDocLoad(id, fresh){
  if(!fresh && bkDocId === id && bkDoc) return bkDoc;
  const r = BookCloud.ref(); if(!r) return null;
  try{
    const sn = await r.child('doc/' + id).once('value');
    bkDoc = sn.val() || {}; bkDocId = id;
    return bkDoc;
  }catch(e){ BookCloud.lastError = String((e && e.message) || e); return null; }
}
/* ⚠⚠ 開住嘅書，同 bkDoc 入面嗰份，一定要係**同一本**。
   出過嘅 bug（2026-09-13a）：bkDoc 係一個 module 層嘅快取，開完 A 書就留住 A 嘅嘢。
   跟住開 B 書（冇 read.txt），bkOpen 嗰句係 `if(b.sub) bkDocLoad(...)`——
   B 冇字幕，所以**根本唔會去載**，bkDoc 仍然係 A。
   於是 B 播緊錄音嗰陣，出返 A 書嘅字幕。
   更衰嘅係同一個窿嘅孿生版本：bkAskCtx() 一樣行 bkTxtOf()／bkDescOf()，
   即係 AI 有機會攞住上一本書嘅內容去答佢——畫面上完全睇唔出。
   修法兩層：① 開書即刻掉空個快取　② 每次攞之前都對返本書個 id。 */
function bkDocOK(){
  return !!(RD.book && bkDoc && bkDocId === RD.book.id);
}
/* 指明係邊本書嘅版本。🖼 補圖面板喺管理表開，閱讀器冇開書（RD.book 係 null）——
   用 bkTxtOf／bkDescOf 就永遠攞到 ''：卡顯示「仲未補」、補圖冇交已知嘅字、「補晒」會重做晒。
   09-11a 起就係咁，只係個面板一直俾 PIC_MAX_CH 整死咗，冇人見過。
   ⚠ 閱讀器照用 bkTxtOf／bkDescOf（要對 RD.book，防 6.30 嗰種攞錯另一本書）。 */
function bkTxtIn(id, p){ return (bkDoc && bkDocId === id && bkDoc.txt && bkDoc.txt[p]) ? String(bkDoc.txt[p]) : ''; }
function bkDescIn(id, p){
  if(!bkDoc || bkDocId !== id) return '';
  const fix = bkDoc.descFix && bkDoc.descFix[p];
  if(fix) return String(fix);
  return (bkDoc.desc && bkDoc.desc[p]) ? String(bkDoc.desc[p]) : '';
}
function bkTxtOf(p){ return bkDocOK() ? bkTxtIn(RD.book.id, p) : ''; }
/* 爹哋改過嗰段蓋過 AI 嗰段。AI 寫錯咗要改得到，唔可以「錯咗但冇得郁」。 */
function bkDescOf(p){ return bkDocOK() ? bkDescIn(RD.book.id, p) : ''; }
/* 寫筆記之前再問一次雲：淨係攞嗰一版兩個細 key（desc、descFix），唔係成本書。
   另一部機寫咗（或者爹哋改咗）就放返入本機、交 true——唔好再燒一次睇相、唔好蓋過佢。
   雲慢（過咗 BK_CLOUD_MS）／冇登入就當冇，照舊寫：寧願寫多一次，都唔好吊住佢。 */
async function bkDescFresh(id, p){
  if(bkDescIn(id, p)) return true;
  const r = BookCloud.ref(); if(!r) return false;
  const got = await bkWithin(Promise.all([
    r.child('doc/' + id + '/desc/' + p).once('value'),
    r.child('doc/' + id + '/descFix/' + p).once('value')
  ]).then(function(a){ return [a[0].val(), a[1].val()]; }), BK_CLOUD_MS, null);
  if(!got || !(got[0] || got[1])) return false;
  if(bkDoc && bkDocId === id){
    if(got[0]){ if(!bkDoc.desc) bkDoc.desc = {}; bkDoc.desc[p] = got[0]; }
    if(got[1]){ if(!bkDoc.descFix) bkDoc.descFix = {}; bkDoc.descFix[p] = got[1]; }
  }
  return true;
}
/* 09-24d 之前嘅舊筆記：冇字嘅版（冇 text.md 或者抽唔到）淨係寫咗兩三句圖，冇抄字（6.48）。
   新格式冇俾字就一定有【呢版嘅字】／【幅圖】兩個標題；白紙係【我睇唔清】開頭。
   ⚠ 有字嘅版新舊一樣（都係淨係講圖），唔使重做。爹哋改過嘅唔郁——AI 份重做咗都唔會用。 */
/* ⚠ 10-22a 改：以前有【幅圖】就當新格式、唔使重做。但嗰啲筆記係「當時有 text.md、AI 淨係講圖」寫嘅——
   text.md 原來係另一本書（快取 bug），清走之後，嗰幾版就變成「冇字、筆記又冇抄字」。
   而家：冇 text.md、筆記冇【呢版嘅字】、唔係白紙 → 要重做。 */
function bkNoteOld(id, p){
  if(!bkDoc || bkDocId !== id) return false;
  if(bkTxtIn(id, p) && !bkNoteBad(id, p)) return false;
  if(bkDoc.descFix && bkDoc.descFix[p]) return false;
  const a = String((bkDoc.desc && bkDoc.desc[p]) || '').trim();
  if(!a) return false;
  if(bkNoteText(a) || a.indexOf('【我睇唔清】') === 0) return false;
  if(a.indexOf('【幅圖】') < 0) return true;                 /* 09-24d 之前嘅舊格式 */
  if(bkNoteBad(id, p)) return true;                          /* AI 話字唔對版，但冇抄到字 */
  /* 新格式淨係【幅圖】：可能係成版冇字（啱），亦可能係當時有俾 text.md（而家冇咗）——
     descMd 記住寫嗰陣有冇俾字（10-22a 起先有記；舊筆記冇記，用「♻ 全部重做」）。 */
  return !!(bkDoc.descMd && bkDoc.descMd[p]);
}
/* AI 話 text.md 嗰版同張圖對唔上（【字唔對版】）。呢版嘅字就要信筆記，唔信 text.md。 */
function bkNoteBad(id, p){ return bkDescIn(id, p).indexOf('【字唔對版】') >= 0; }
/* 筆記入面【呢版嘅字】嗰截（去到【幅圖】為止）。 */
/* ⚠ 10-22b：William 匯出 text.md，第 4、14 版明明筆記有字都話冇字。AI 唔係次次都寫足「【呢版嘅字】」：
   有時寫「【呢一版嘅字】」「【這頁的文字】」，有時冇標題直接抄字再寫【幅圖】。而家：
   一，標題認埋呢幾個寫法；二，冇標題但【幅圖】前面有字（剝走【字唔對版】）就當係抄嘅字；
   三，【我睇唔清】開頭（白紙）先當冇字。舊格式（冇【幅圖】、冇標題，淨係描述圖）照舊唔當字。 */
const BK_TXT_HEAD = /【(?:呢|這|这|此)(?:一)?(?:版|頁|页)(?:嘅|的)?(?:文)?字】/;
function bkNoteText(note){
  const s = String(note || '');
  if(s.trim().indexOf('【我睇唔清】') === 0) return '';
  const m = BK_TXT_HEAD.exec(s);
  if(!m){
    const k = s.indexOf('【幅圖】');
    if(k <= 0) return '';
    return s.slice(0, k).replace('【字唔對版】', '').trim();
  }
  let t = s.slice(m.index + m[0].length);
  const j = t.indexOf('【幅圖】');
  if(j >= 0) t = t.slice(0, j);
  return t.trim();
}
/* ⬇ text.md：淨係得 PDF 嘅書，由補圖筆記抄嘅字砌返一份（[PAGE::N] 分頁，同爹哋個 OCR script 一樣）。
   筆記冇抄字嘅版：text.md 有又冇【字唔對版】就用返 text.md；都冇就留空，列入 miss。 */
function bkTextMd(b, N){
  const L = [], miss = [];
  let n = 0;
  for(let p = 1; p <= (N | 0); p++){
    let t = bkNoteText(bkDescIn(b.id, p));
    if(!t && !bkNoteBad(b.id, p)) t = bkTxtIn(b.id, p);
    if(t) n++; else miss.push(p);
    L.push('[PAGE::' + p + ']', t, '');
  }
  return {text:L.join('\n'), n:n, miss:miss};
}
/* 骨幹：逐版壓成一句。有標題就攞標題，冇就攞第一行頭廿幾個字。
   佢**唔會知**第 8 版寫乜，但佢知第 8 版屬於邊一忽——答唔到嗰陣指得返路。 */
function bkSpineLine(txt){
  const s = String(txt || '').replace(/\r/g, '');
  if(!s.trim()) return '（冇字）';
  const lines = s.split('\n').map(function(x){ return x.trim(); }).filter(Boolean);
  for(let i = 0; i < lines.length; i++){
    if(/^#{1,6}\s/.test(lines[i])) return lines[i].replace(/^#+\s*/, '').slice(0, 24);
    if(i + 1 < lines.length && /^[=-]{3,}$/.test(lines[i + 1])) return lines[i].slice(0, 24);
  }
  return lines[0].replace(/^[#*\->\s]+/, '').slice(0, 24);
}
/* 四層上下文。④「答唔到就指路」嗰條規矩住喺 SYS_BOOK_TALK，唔喺呢度。 */
/* seeing：今次條問題有冇夾住嗰版張圖（👀）。 */
function bkAskCtx(page, seeing, pages){
  const b = RD.book || {}, L = [];
  /* pages：孖頁「兩版一齊問」嗰陣兩版都係佢望住嘅（視覺次序，左→右）。冇就同以前一樣淨係 page。
     ⚠ 舊版得一版係「望住嘅」，另一版當前後文——得頭 400 字、冇筆記。
       佢問「左右兩版分別講乜」，成幅圖嗰版 AI 係完全唔知有乜（William 09-24）。 */
  const ps = (Array.isArray(pages) && pages.length) ? pages.slice() : [page];
  const two = ps.length > 1, side = {};
  if(two) bkSaveOrder(ps).forEach(function(o){ side[o.p] = o.side; });
  L.push('【今次揭開嘅書】《' + (b.title || '') + '》　共 ' + RD.pageCount + ' 版');
  if(two){
    L.push('\n【佢而家望住嘅：孖頁，' + ps.map(function(p){ return (side[p] ? side[p] + ' ' : '') + '第 ' + p + ' 版'; }).join('、') + '】');
    L.push('兩版都係佢而家望住嘅。佢可能問其中一版，亦可能兩版一齊問；佢冇講明邊版，就兩版都答，而且講清楚邊樣係邊版。');
  }
  ps.forEach(function(p, i){
    const tx = bkTxtOf(p), ds = bkDescOf(p), rd = bkSubText(p);
    L.push(two ? ('\n── 第 ' + p + ' 版' + (side[p] ? '（' + side[p] + '）' : '') + ' ──')
               : ('\n【佢而家望住嘅：第 ' + p + ' 版】'));
    L.push(tx ? ('印住嘅字（正本）：\n' + tx) : '印住嘅字：（呢版抽唔到字）');
    /* ⚠ 2026-09-21 真係出過事：撳咗 👀、張圖明明送咗去，但下面嗰句「完全睇唔到、唔准估」照出，
         個 model 跟 context 答「字抽唔到，幅圖爹哋又未補俾我，我唔會扮睇到住」。
         09-19a 加 👀 嗰陣漏咗改呢度。有張圖就講明有張圖。 */
    if(ds) L.push('幅圖：' + ds);
    if(seeing) L.push(two
      ? ('幅圖：佢撳咗「👀 睇埋幅圖」，呢一版張相夾咗喺佢條問題度（第 ' + (i + 1) + ' 張相），你睇得到——望住張相答佢。真係睇唔清嘅位先照直講。')
      : '幅圖：佢撳咗「👀 睇埋幅圖」，呢一版張相就夾喺佢條問題度，你睇得到——望住張相答佢。真係睇唔清嘅位先照直講。');
    else if(!ds && !tx && !rd) L.push('幅圖：（爹哋未補過。即係話呢一版你係完全睇唔到嘅，唔准估。）');
    /* ⚠ read.txt 係爹哋寫嘅讀稿，唔係書上面印嘅字。加佢入嚟有三個好處：
       ① 佢啱啱**真係聽過**呢段。佢問「點解隻兔仔要走」，好多時問緊把聲講過嘅嘢，
          唔係問印住嘅字。個 AI 冇聽過，就會答到牛頭唔搭馬嘴。
       ② 一版成幅大圖、text.md 抽唔到字嗰啲（你本科學新領域係第 21、39、57 版），
          讀稿好多時反而講到幅圖係乜——即係補返個窿，而且零成本，
          唔使燒睇相額度。
       ③ 已經載咗落嚟（字幕用緊），唔使多一次讀取。
       ⚠ 但**只放佢而家望住嗰版**：前後文同骨幹照舊用 text.md。
         兩份都全書鋪落去，同一段內容會出現兩次，個模型會當係強調。 */
    /* 🎓 學霸版講多咗嘢：要話俾個 AI 知多出嚟嗰啲係讀稿講嘅，唔係書上面印住。 */
    if(rd) L.push((bkSubVer(p) === 'p'
      ? '爹哋讀出嚟嗰段（學霸版：比書上面講多咗，多出嚟嗰啲係讀稿講嘅、唔係印住嘅；佢啱啱聽過）：\n'
      : '爹哋讀出嚟嗰段（佢啱啱聽過，同印住嘅字未必一樣）：\n') + rd);
  });
  const near = [];
  (RD.spreads[RD.idx] || []).forEach(function(p){ if(ps.indexOf(p) < 0) near.push(p); });
  [RD.idx - 1, RD.idx + 1].forEach(function(i){
    (RD.spreads[i] || []).forEach(function(p){ if(ps.indexOf(p) < 0 && near.indexOf(p) < 0) near.push(p); });
  });
  near.sort(function(a, b){ return a - b; });
  if(near.length) L.push('\n【前後嗰幾版（淨係俾你接返上文下理）】\n' + near.map(function(p){
    const t2 = bkTxtOf(p);
    return '第 ' + p + ' 版：' + (t2 ? t2.slice(0, 400) : '（冇字）');
  }).join('\n'));
  const sp = [];
  /* 骨幹一樣：印住嘅字冇就用讀稿。唔係嘅話，成幅圖嗰啲版喺骨幹入面
     全部係「（冇字）」，佢問起就永遠指唔到路。 */
  for(let p = 1; p <= RD.pageCount; p++)
    sp.push('第 ' + p + ' 版：' + bkSpineLine(bkTxtOf(p) || bkSubText(p)));
  L.push('\n【成本書嘅骨幹（逐版一句。內容你冇睇過，淨係知邊版講緊邊一忽）】\n' + sp.join('\n'));
  return L.join('\n');
}

/* ---------- 🖼 補圖（爹哋嗰邊，一版一世一次） ----------
   張圖係 app 自己由 PDF 畫出嚟、喺記憶體行完就掉。
   **冇任何圖片會寫落 repo 或者 Firebase**——存低嘅淨係嗰段文字。 */
/* 將一版畫成俾睇相線用嘅細圖。🖼 補圖同 👀 睇埋幅圖共用一份。
   ⚠ 唔可以用閱讀嗰個 canvas：150 DPI 孖頁出 JPEG 再 base64 會頂穿 PIC_MAX_CH。
     呢度另外畫一張闊 1200、q 0.75 嘅細版。
   ⚠ deg：嗰版打咗側就照轉埋先送——打側睇嘅通常係地圖、圖表，擺錯方向個模型好易睇錯。
   ⚠ 張圖淨係喺記憶體行一轉，唔會寫落 repo、唔會寫落 Firebase。 */
/* opt.w／opt.q：🖼 存圖要清啲（闊 2000、q 0.9）；唔傳就同以前一樣（睇相線用 1200、0.75）。 */
async function bkPageJpeg(doc, p, deg, opt){
  const pg = await doc.getPage(p);
  const v1 = pg.getViewport({scale:1});
  const W = (opt && opt.w) || 1200, Q = (opt && opt.q) || 0.75;
  let c = await bkPageCanvas(doc, p, Math.max(0.2, W / Math.max(1, v1.width)));
  const d0 = ((deg | 0) % 360 + 360) % 360;
  if(d0){
    const r = document.createElement('canvas');
    const sw = (d0 === 90 || d0 === 270);
    r.width = sw ? c.height : c.width; r.height = sw ? c.width : c.height;
    const x = r.getContext('2d');
    x.translate(r.width / 2, r.height / 2);
    x.rotate(d0 * Math.PI / 180);
    x.drawImage(c, -c.width / 2, -c.height / 2);
    c.width = c.height = 0;
    c = r;
  }
  const d = c.toDataURL('image/jpeg', Q);
  c.width = c.height = 0;
  return d;
}
/* deg：嗰版打咗側就照轉埋先睇（👀 自動睇圖嗰陣用；管理表手動補圖照舊係 0）。 */
/* ---------- 10-22b 走馬燈 ----------
   William：撳咗 ①／②／補圖之後成分鐘冇聲，唔知佢係諗緊定斷咗線。
   而家 AI 一路串流，呢度每秒寫一次：等緊回應／思考緊幾多字／寫緊答案寫到第幾版／幾多秒冇新字，加最後幾十個字。
   元素每次用 id 搵（面板會重畫）。maxP：答案入面見過最大嘅 "p":N（分段計劃斷咗用嚟決定縮到幾細）。 */
function bkLive(id){
  const S = {think:0, text:0, out:'', tail:'', at:0, t0:0, label:'', note:'', maxP:0, timer:null};
  const line = function(){
    const now = Date.now(), tot = Math.round((now - S.t0) / 1000), quiet = Math.round((now - (S.at || S.t0)) / 1000);
    const L = [];
    if(!S.at) L.push('⏳ ' + S.label + '：送咗出去，等緊 AI 回應（' + tot + ' 秒）');
    else if(S.text) L.push('✍ ' + S.label + '：寫緊答案 ' + S.text + ' 字' + (S.maxP ? '，寫到第 ' + S.maxP + ' 版' : '') + '（' + tot + ' 秒）');
    else L.push('🧠 ' + S.label + '：思考緊，諗咗 ' + S.think + ' 字（' + tot + ' 秒）');
    if(S.at && quiet >= 8) L.push('⚠ ' + quiet + ' 秒冇新字（45 秒都冇就當斷線）');
    if(S.note) L.push(S.note);
    if(S.tail) L.push('…' + S.tail);
    return L.join('\n');
  };
  const paint = function(){ const e = el(id); if(e) e.textContent = line(); };
  let last = 0;
  return {
    start:function(label){
      S.think = 0; S.text = 0; S.out = ''; S.tail = ''; S.at = 0; S.t0 = Date.now(); S.label = label; S.note = ''; S.maxP = 0; last = 0;
      if(S.timer) clearInterval(S.timer);
      S.timer = setInterval(paint, 1000); paint();
    },
    fn:function(d){
      d = d || {};
      S.at = Date.now();
      if(d.think){ S.think += String(d.think).length; S.tail = (S.tail + d.think).replace(/\s+/g, ' ').slice(-70); }
      if(d.text){
        S.text += String(d.text).length; S.out = d.all || (S.out + d.text);
        S.tail = S.out.replace(/\s+/g, ' ').slice(-70);
        const re = /"p"\s*:\s*(\d+)/g; let m, up = false;
        while((m = re.exec(S.out))) if((m[1] | 0) > S.maxP){ S.maxP = m[1] | 0; up = true; }
        if(up){ last = S.at; paint(); }
      }
      if(d.note) S.note = String(d.note);
      if(S.at - last > 300){ last = S.at; paint(); }
    },
    stop:function(){ if(S.timer) clearInterval(S.timer); S.timer = null; const e = el(id); if(e) e.textContent = ''; },
    label:function(s){ S.label = s; paint(); },
    maxP:function(){ return S.maxP; },
    got:function(){ return S.think + S.text; }
  };
}
const PLUS_LIVE = bkLive('bkPlusLive');
const DESC_LIVE = bkLive('bkDescLive');
/* 今日睇咗幾多次相、上限幾多（⚙ 嗰格係逐部機）。有上限就俾粒掣一撳改唔限。 */
function bkQuotaLine(host, after){
  const q = (window.bookAI && typeof window.bookAI.quota === 'function') ? window.bookAI.quota() : null;
  if(!q) return null;
  const p = document.createElement('p'); p.className = 'subnote bkQuota';
  p.textContent = '👁 呢部機今日睇咗 ' + (q.used | 0) + ' 次相 · 每日上限：' + (q.cap ? q.cap + ' 次　' : '唔限');
  if(q.cap && typeof window.bookAI.setCap === 'function'){
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = '改做唔限';
    b.onclick = function(){ window.bookAI.setCap(0); if(after) after(); };
    p.appendChild(b);
  }
  host.appendChild(p);
  return p;
}
/* 2026-12-16b（方案 C 雙源校對）：免費抽出 PDF 文字層，連同版面圖片交俾睇相模型互相校對。 */
async function bkPdfText(doc, p){
  try{
    if(!doc) return '';
    const pg = await doc.getPage(p);
    if(!pg || typeof pg.getTextContent !== 'function') return '';
    const tc = await pg.getTextContent();
    return (tc.items || []).map(function(it){ return String(it.str || '') + (it.hasEOL ? '\n' : ''); }).join('').trim();
  }catch(e){ return ''; }
}
async function bkDescOne(b, p, doc, deg, onDelta){
  const own = !doc;
  if(own) doc = await bkOpenDoc(bkPdfUrl(b));
  try{
    const d = await bkPageJpeg(doc, p, deg || 0);
    /* 面板冇開書都要交得到已知嘅字。之前 AI 話過字唔對版，就唔好再俾嗰份錯字。 */
    const known = bkNoteBad(b.id, p) ? '' : bkTxtIn(b.id, p);
    /* 冇 text.md 嗰陣，先免費抽 PDF 文字層一併交俾睇相模型做雙源校對（純掃描圖就會係空字串）。 */
    const pdfTxt = known ? '' : await bkPdfText(doc, p);
    const out = await window.bookAI.desc(d, p, known, onDelta, pdfTxt);
    const r = BookCloud.ref();
    if(r) await r.child('doc/' + b.id + '/desc/' + p).set(out);
    /* 記低寫嗰陣有冇俾 text.md（bkNoteOld 用：text.md 之後冇咗，就知呢份筆記冇抄字、要重做）。 */
    if(r) await r.child('doc/' + b.id + '/descMd/' + p).set(known ? true : null);
    if(!bkDoc || bkDocId !== b.id){ bkDoc = bkDoc || {}; bkDocId = b.id; }
    if(!bkDoc.desc) bkDoc.desc = {};
    bkDoc.desc[p] = out;
    if(!bkDoc.descMd) bkDoc.descMd = {};
    if(known) bkDoc.descMd[p] = true; else delete bkDoc.descMd[p];
    return out;
  }finally{
    if(own){ try{ if(doc.destroy) doc.destroy(); }catch(e){} }
  }
}
/* 抽唔到字嘅版逐版列出嚟，連縮圖——「md 度冇字」≠「嗰版係白紙」。
   第 21 版係跨頁大圖（第 20 版就係問緊嗰幅圖），第 39 版先係真白紙。
   邊版值得補，分得出嘅係爹哋，唔係個 app。 */
/* 有筆記嘅版（AI 寫嘅或者爹哋改過嘅）。Firebase 連續數字 key 會變 array，所以用真假值濾。 */
function bkNotePages(id){
  if(!bkDoc || bkDocId !== id) return [];         /* 唔係呢本書嘅唔好攞（6.30） */
  const d = bkDoc, a = d.desc || {}, f = d.descFix || {};
  const ks = Object.keys(a).filter(function(k){ return a[k]; })
                .concat(Object.keys(f).filter(function(k){ return f[k]; }));
  return ks.map(Number).filter(function(n, i, s){ return n > 0 && s.indexOf(n) === i; })
           .sort(function(x, y){ return x - y; });
}
/* ⬇ AI 睇圖筆記：👀 同 🖼 補圖寫低嘅嘢。爹哋改過就兩份都出（AI 用緊改過嗰份）。 */
function bkNotesMd(b){
  const ps = bkNotePages(b && b.id);
  const d = (ps.length && bkDoc) || {}, a = d.desc || {}, f = d.descFix || {};
  const L = ['# 《' + ((b && b.title) || '') + '》AI 睇圖筆記', '',
             '| | |', '|---|---|',
             '| 匯出時間 | ' + fmtDate(new Date()) + ' |',
             '| 有筆記嘅版 | ' + (ps.length ? ps.join('、') : '冇') + ' |',
             '| BUILD | ' + BUILD + ' |', ''];
  if(!ps.length) L.push('（仲未有。喺睇書問答撳「👀 睇埋幅圖」，或者喺呢度撳「🖼 補」。）', '');
  ps.forEach(function(p){
    L.push('## 第 ' + p + ' 版', '');
    if(f[p]){
      L.push('**爹哋改過（AI 用緊呢份）：**', '', String(f[p]), '');
      if(a[p]) L.push('**AI 原本寫嘅：**', '', String(a[p]), '');
    }else{
      L.push(String(a[p]), '');
    }
  });
  return L.join('\n');
}
async function bkDescPanel(b){
  const box = el('bkDescBox'); if(!box) return;
  box.innerHTML = '';
  const head = document.createElement('p');
  head.className = 'subnote';
  head.textContent = '載入緊…';
  box.appendChild(head);
  /* ⚠ 一定去雲攞最新（09-24e）：佢部 iPad 可能啱啱 👀 寫咗幾版。
       用舊快取，「補晒」就會重做佢嗰幾版、蓋過佢。 */
  await bkDocLoad(b.id, true);
  let doc = null;
  try{ doc = await bkOpenDoc(bkPdfUrl(b)); }catch(e){
    const w = document.createElement('p');
    w.className = 'bkNote bad'; w.textContent = '⚠ 開唔到本書：' + cut(String((e && e.message) || e), 80);
    box.appendChild(w); return;
  }
  const N = (doc && doc.numPages) || b.pages || 0;
  /* 爹哋定低嘅打側（Charlotte 臨時轉嗰啲唔算）。打側嘅多數係地圖、圖表，擺錯方向個模型好易睇錯。 */
  const rot = await BkRot.load(b.id);
  const degOf = function(p){ return (rot && rot[p]) | 0; };
  const d0 = (bkDoc && bkDocId === b.id) ? bkDoc : {};
  const hasTxt = !!(d0.txt && Object.keys(d0.txt).some(function(k){ return d0.txt[k]; }));
  const empty = Array.isArray(d0.empty) ? d0.empty.slice() : [];
  const every = [];
  for(let p = 1; p <= N; p++) every.push(p);
  const todo = function(){ return every.filter(function(p){ return !bkDescIn(b.id, p); }); };
  const olds = function(){ return every.filter(function(p){ return bkNoteOld(b.id, p); }); };
  /* ⚠ 舊版淨係睇 empty——嗰個係由 text.md 計出嚟嘅。冇 text.md 嘅書 empty 永遠係空，
       於是頂頭話「每一版都抽到字」（大話），「補晒」係 0 版、撳唔到，
       淨係得 PDF 嘅書要逐版打版數補（William 09-24）。而家「補晒」由第 1 版掃到尾。 */
  head.textContent = (hasTxt
      ? (empty.length ? ('抽唔到字嘅版：' + empty.join('、') + '（AI 睇嗰陣會逐字抄埋）。')
                      : '呢本書每一版都抽到字（AI 睇嗰陣淨係補幅圖）。')
      : '呢本書冇 text.md：AI 要睇過一版，先答得到嗰版嘅問題（會逐字抄埋）。')
    + '　共 ' + N + ' 版，有筆記 ' + bkNotePages(b.id).length + ' 版。';
  /* 抽唔到字嘅版 ＋ 已經有筆記嘅版（👀 寫低嘅、之前補過嘅）。其餘嘅版補完先加卡。
     舊版淨係列前者，👀 喺有字嗰版寫嘅筆記喺度睇唔到、改唔到。 */
  const noted = bkNotePages(b.id);
  const list = empty.concat(noted.filter(function(p){ return empty.indexOf(p) < 0; }))
                    .sort(function(a, c){ return a - c; });
  const grid = document.createElement('div');
  grid.className = 'bkDescGrid';
  box.appendChild(grid);
  const bar = document.createElement('div');
  bar.className = 'aiBar';
  /* ⚠「補晒」淨係補未有筆記嗰啲——唔好白燒額度、唔好蓋過 AI 原本（或者另一部機）嗰份。 */
  const all = document.createElement('button');
  all.className = 'btn';
  bar.appendChild(all);
  const redo = document.createElement('button');
  redo.className = 'btn';
  redo.title = '冇 text.md 嘅版，筆記冇抄字（舊版筆記，或者當時用緊錯嘅 text.md），問字嘅問題答唔到、出唔到 text.md。重做會逐字抄埋；你改過嘅版唔郁。';
  bar.appendChild(redo);
  /* 全部重做：成本書由頭睇過（每版一次睇相）。你改過嘅版，AI 份會更新，但照用你嗰份。 */
  const again = document.createElement('button');
  again.className = 'btn';
  bar.appendChild(again);
  const stop = document.createElement('button');
  stop.className = 'btn'; stop.textContent = '⏹ 停'; stop.style.display = 'none';
  bar.appendChild(stop);
  const pick = document.createElement('input');
  pick.type = 'number'; pick.min = '1'; pick.max = String(N || 1);
  pick.placeholder = '第幾版'; pick.style.cssText = 'width:90px;padding:4px 6px';
  bar.appendChild(pick);
  const one = document.createElement('button');
  one.className = 'btn'; one.textContent = '🖼 補呢一版';
  bar.appendChild(one);
  const ex = document.createElement('button');
  ex.className = 'btn';
  ex.title = '👀 同 🖼 補圖寫低嘅筆記，連你改過嘅一齊出';
  ex.onclick = function(){ bkDownload('AI睇圖筆記_' + b.id + '_' + fmtDate(new Date()) + '.md', bkNotesMd(b)); };
  bar.appendChild(ex);
  /* 10-22b：⬇ text.md 會話「第 N 版冇字」——呢粒掣即刻淨係重補嗰幾版（有筆記但冇抄到字、又冇 text.md 頂住嘅）。 */
  const noTxt = function(){ return every.filter(function(p){
    const n = bkDescIn(b.id, p);
    return n && n.trim().indexOf('【我睇唔清】') !== 0 && !bkNoteText(n) && !(bkTxtIn(b.id, p) && !bkNoteBad(b.id, p));
  }); };
  const fill = document.createElement('button');
  fill.className = 'btn';
  fill.onclick = function(){ return run(noTxt(), '補返冇字嘅版', false); };
  const exT = document.createElement('button');
  exT.className = 'btn';
  exT.title = '淨係得 PDF 嘅書：由筆記抄嘅字砌一份 text.md，上載去本書個資料夾';
  exT.onclick = function(){
    const r = bkTextMd(b, N);
    bkDownload('text.md', r.text);
    say('⬇ text.md：' + r.n + ' 版有字' + (r.miss.length ? '；冇字：第 ' + r.miss.join('、') + ' 版（白紙就唔使理；唔係就撳「🖼 補返冇字嘅版」再匯出）' : ''));
  };
  bar.appendChild(exT);
  bar.appendChild(fill);
  box.appendChild(bar);
  const warn = document.createElement('p');
  warn.className = 'bkNote bad';
  box.appendChild(warn);
  const quota = document.createElement('div'); box.appendChild(quota);
  const paintQuota = function(){ quota.innerHTML = ''; bkQuotaLine(quota, paintQuota); };
  paintQuota();
  const live = document.createElement('p');
  live.id = 'bkDescLive'; live.className = 'subnote plusLive'; live.style.whiteSpace = 'pre-line';
  box.appendChild(live);
  const stat = document.createElement('p');
  stat.className = 'bkNote'; stat.style.whiteSpace = 'pre-line';
  box.appendChild(stat);
  const cost = document.createElement('p');
  cost.className = 'subnote'; cost.textContent = '';
  box.appendChild(cost);
  let running = false, stopReq = false;
  function syncBtns(){
    const n = todo().length, m = olds().length;
    all.textContent = n ? ('🖼 補晒成本書未有筆記嗰 ' + n + ' 版') : '✓ 成本書每版都有筆記';
    all.disabled = running || !n;
    redo.textContent = '♻ 重做冇抄字嘅筆記（' + m + ' 版）';
    redo.style.display = m ? '' : 'none';
    redo.disabled = running;
    again.textContent = '♻ 全部重做（' + N + ' 版）';
    again.disabled = running || !N;
    const bad = every.filter(function(p){ return bkNoteBad(b.id, p); });
    warn.textContent = bad.length ? ('⚠ 字唔對版：第 ' + bad.join('、') + ' 版——AI 話 text.md 同張圖對唔上，呢幾版用筆記抄嘅字。') : '';
    const nt = noTxt();
    fill.textContent = '🖼 補返冇字嘅 ' + nt.length + ' 版' + (nt.length ? '（第 ' + nt.join('、') + ' 版）' : '');
    fill.style.display = nt.length ? '' : 'none';
    fill.disabled = running;
    exT.textContent = '⬇ text.md（' + every.filter(function(p){ return bkNoteText(bkDescIn(b.id, p)) || (!bkNoteBad(b.id, p) && bkTxtIn(b.id, p)); }).length + '／' + N + ' 版有字）';
    stop.style.display = running ? '' : 'none';
    ex.textContent = '⬇ 匯出筆記（' + bkNotePages(b.id).length + ' 版）';
  }
  function showCost(){
    const u = window.bookAI && window.bookAI.lastUsage && window.bookAI.lastUsage();
    if(u) cost.textContent = '最近一次用咗：' + JSON.stringify(u);
  }

  function card(p){
    const d = document.createElement('div');
    d.className = 'bkDescCard';
    const ph = document.createElement('div'); ph.className = 'bkThBox';
    d.appendChild(ph);
    const lb = document.createElement('div');
    lb.style.cssText = 'font-size:12px;margin:4px 0';
    lb.textContent = '第 ' + p + ' 版';
    d.appendChild(lb);
    const tx = document.createElement('textarea');
    tx.rows = 3; tx.style.cssText = 'width:100%;font-size:12px';
    tx.value = bkDescIn(b.id, p);
    tx.placeholder = '（仲未補）';
    tx.onchange = async function(){
      const r = BookCloud.ref(); if(!r) return;
      try{
        await r.child('doc/' + b.id + '/descFix/' + p).set(tx.value.trim());
        if(!bkDoc.descFix) bkDoc.descFix = {};
        bkDoc.descFix[p] = tx.value.trim();
        say('改咗第 ' + p + ' 版');
        syncBtns();
      }catch(e){ say('存唔到：' + cut(String((e && e.message) || e), 60)); }
    };
    d.appendChild(tx);
    const go = document.createElement('button');
    go.className = 'btn'; go.textContent = '🖼 補';
    go.onclick = async function(){
      go.disabled = true; go.textContent = '⏳';
      try{
        DESC_LIVE.start('第 ' + p + ' 版');
        tx.value = await bkDescOne(b, p, doc, degOf(p), DESC_LIVE.fn);
        showCost();
      }catch(e){ say('補唔到第 ' + p + ' 版：' + cut(String((e && e.message) || e), 80)); }
      finally{ DESC_LIVE.stop(); paintQuota(); }
      go.disabled = false; go.textContent = '🖼 補';
      syncBtns();
    };
    d.appendChild(go);
    bkPageCanvas(doc, p, 0.22).then(function(c){ ph.replaceWith(c); }).catch(function(){});
    grid.appendChild(d);
    return {p:p, tx:tx};
  }
  const cards = list.map(card);
  function cardOf(p){
    for(let i = 0; i < cards.length; i++) if(cards[i].p === p) return cards[i];
    const c = card(p); cards.push(c); return c;
  }
  /* 成本書／重做：逐版行，一版失敗唔停（最後列出），連續 3 版失敗先停（多數係條線斷咗）。
     撞到每日睇相上限即刻停——唔係嗰版有問題，唔入「補唔到」。
     中途斷咗／停咗／撞上限：再撳一次會由未補嗰版接落去（todo 每次重新計）。
     fresh：每版開始之前再問一次雲，另一部機啱啱寫咗就跳過、唔蓋。 */
  async function run(pages, what, fresh){
    if(running || !pages.length) return;
    const q = (window.bookAI && typeof window.bookAI.quota === 'function') ? window.bookAI.quota() : null;
    const left = (q && q.cap > 0) ? Math.max(0, q.cap - (q.used | 0)) : -1;
    let msg = what + '：' + pages.length + ' 版。\n\n每版用一次睇相額度，每版大約同撳 👀 等嗰陣一樣耐。' +
              '做緊嗰陣唔好閂呢個面板，部機唔好瞓。';
    if(left >= 0 && left < pages.length)
      msg += '\n\n⚠ 你設嘅每日睇相上限係 ' + q.cap + ' 次，今日仲可以睇 ' + left + ' 次——做到第 ' + left + ' 版就會停。' +
             '想一次過做晒：「⚙ API 設定」將上限調高（填 0＝唔限）；或者聽日再撳，會由未補嗰版接落去。';
    if(!confirm(msg)) return;
    running = true; stopReq = false; stop.disabled = false; syncBtns();
    /* 部機瞓咗，JS 就停——做到一半冇聲冇氣。有得叫佢唔好瞓就叫（Safari 16.4+／Chrome）。 */
    let lock = null;
    try{ if(navigator.wakeLock && navigator.wakeLock.request) lock = await navigator.wakeLock.request('screen'); }catch(e){ lock = null; }
    const okP = [], bad = [], had = [];
    let streak = 0, why = '', halt = '';
    try{
      for(let i = 0; i < pages.length; i++){
        if(stopReq){ halt = '你撳咗停'; break; }
        const p = pages[i];
        stat.textContent = '⏳ ' + what + '：第 ' + p + ' 版（' + (i + 1) + '/' + pages.length + '）…　撳「⏹ 停」可以停';
        if(fresh && await bkDescFresh(b.id, p)){ had.push(p); cardOf(p).tx.value = bkDescIn(b.id, p); continue; }
        try{
          DESC_LIVE.start('第 ' + p + ' 版');
          const out = await bkDescOne(b, p, doc, degOf(p), DESC_LIVE.fn);
          cardOf(p).tx.value = bkDescIn(b.id, p) || out;
          okP.push(p); streak = 0;
        }catch(e){
          why = String((e && e.message) || e);
          if(/今日已經睇咗/.test(why)){ halt = '今日睇相次數用晒（撳上面「改做唔限」，再撳一次會由未補嗰版接落去）'; break; }
          bad.push(p);
          if(++streak >= 3){ halt = '連續 3 版都失敗，多數係條線有問題（「⚙ API 設定」撳「🔎 試下睇圖」查下）'; break; }
        }
        finally{ DESC_LIVE.stop(); }
        showCost();
      }
    }finally{
      try{ if(lock && lock.release) await lock.release(); }catch(e){}
      running = false;
      paintQuota();
    }
    const L = ['✓ ' + what + '：補咗 ' + okP.length + ' 版' + (okP.length ? '（第 ' + okP.join('、') + ' 版）' : '')];
    if(had.length) L.push(had.length + ' 版已經有（第 ' + had.join('、') + ' 版，另一部機啱啱寫咗），冇再做。');
    if(bad.length) L.push('補唔到：第 ' + bad.join('、') + ' 版（最後一個原因：' + cut(why, 80) + '）');
    if(halt) L.push('停咗：' + halt);
    if((fresh ? todo() : olds()).length) L.push('再撳一次，會由未補嗰版接落去。');
    stat.textContent = L.join('\n');
    say(L[0]);
    try{ kidLog('book', '🧑 爹哋 · 🖼 ' + what + '《' + (b.title || '') + '》\n' + L.join('\n'),
                {kind:'note', bid:b.id, by:'dad', done:okP, fail:bad, had:had, why:why}); }catch(e){}
    syncBtns();
  }
  all.onclick = function(){ return run(todo(), '補晒成本書', true); };
  redo.onclick = function(){ return run(olds(), '重做冇抄字嘅筆記', false); };
  again.onclick = function(){ return run(every.slice(), '全部重做', false); };
  stop.onclick = function(){ stopReq = true; stop.disabled = true; stat.textContent += '\n（做完呢一版就停）'; };
  one.onclick = function(){
    const p = parseInt(pick.value, 10);
    if(!(p > 0 && p <= N)){ say('第幾版？'); return; }
    cardOf(p);
  };
  syncBtns();
}

/* ---------- 💬 問呢一版（Charlotte 嗰邊） ----------
   ⚠ 個 box 唔准遮住嗰一版——遮住咗，成個功能就冇晒意義。
     做法：唔改 canvas、唔重畫，淨係將可視範圍縮細（RD.inset），
     再將佢問嗰一版 fit 落剩返嗰忽。孖頁變單版，嗰版反而大咗。 */
let bkChatMsgs = [], bkChatPage = 0, bkChatBusy = false;
/* 👀 睇埋幅圖：**逐版自己撳**。開住嘅時候，呢一版每條問題都夾住張圖；
   揭去第二版、開／閂問答框，一律熄——唔會撳咗一次就版版都燒睇相額度（William 2026-09-20）。 */
let bkChatSee = false;
/* 孖頁「兩版一齊問」（09-24e 起預設）。一版嗰陣係 false。 */
let bkChatBoth = false;
/* 今次問緊邊幾版（視覺次序：左→右／打側就上→下）。 */
function bkChatPages(){
  const sp = RD.spreads[RD.idx] || [];
  if(bkChatBoth && sp.length > 1) return bkSaveOrder(sp).map(function(o){ return o.p; });
  return bkChatPage ? [bkChatPage] : [];
}
function bkChatPgTxt(){ return '第 ' + (bkChatPages().join('、') || bkChatPage) + ' 版'; }
/* 兩版一齊就 fit 成個孖頁；一版就 fit 嗰版。 */
function bkChatFit(){ if(bkChatPages().length > 1) bkFit(); else bkFitPage(bkChatPage); }
/* 同一版寫緊筆記：{key, p}。佢撳咗 👀 即刻問問題，問題要等埋呢個，唔好寫兩次。 */
let bkNotePend = null;
/* 確保某一版有睇圖筆記。有就即刻 false；冇就寫（寫咗 → true）。失敗會 throw。 */
function bkNoteFor(page){
  if(!RD.book || !RD.doc) return Promise.reject(new Error('本書未開好'));
  /* 有冇筆記由 bkDescFresh 第一句查（本機有就唔問雲）。09-24e 之前呢度另外查多次，同佢重複——mutant 410 走甩先發現。 */
  const book = RD.book, doc = RD.doc, deg = bkRotOf();
  const key = book.id + ':' + page;
  if(bkNotePend && bkNotePend.key === key) return bkNotePend.p;
  /* ⚠ 寫之前再問一次雲（09-24e）：本機份可能係舊嘅——爹哋喺電腦補咗、佢部 iPad 冇 refresh。
       唔問就會白燒一次睇相，仲會蓋過爹哋補好（或者改過）嗰份。 */
  const p = bkDescFresh(book.id, page).then(function(has){
    if(has) return false;
    return bkDescOne(book, page, doc, deg).then(function(){ return true; });
  });
  bkNotePend = {key:key, p:p};
  const done = function(){ if(bkNotePend && bkNotePend.key === key) bkNotePend = null; };
  p.then(done, done);
  return p;
}
/* 撳著 👀：唔使等佢問，即刻開始睇。William 2026-09-24：「撳咗但我 feel 到佢完全冇睇過」。
   兩版一齊嗰陣，逐版睇未有筆記嗰啲。 */
async function bkSeePrime(){
  if(!RD.book || !RD.doc) return;
  const ps = bkChatPages();
  try{ await bkDocLoad(RD.book.id); }catch(e){}
  const todo = ps.filter(function(p){ return !bkDescOf(p); });
  if(!todo.length){ bkSeeSync(); return; }        /* 睇過喇，唔使再講 */
  const b = bkChatBubble('ai');
  const box = b && b.box;
  const kid = isGuest();
  for(let i = 0; i < todo.length; i++){
    const page = todo[i];
    if(box) box.textContent = '（我睇緊第 ' + page + ' 版…）';
    /* 秒數會跳：佢見到個數喺度郁，就知仲做緊，唔會以為死咗。 */
    const t0 = Date.now();
    const tk = setInterval(function(){
      if(box) box.textContent = '（我睇緊第 ' + page + ' 版… ' + Math.round((Date.now() - t0) / 1000) + ' 秒）';
    }, 1000);
    try{
      const wrote = await bkNoteFor(page);
      clearInterval(tk);
      const nt = String(bkDescOf(page) || '');
      /* 雲上本來就有（另一部機寫咗）＝今次冇睇過，唔好入「AI 睇咗」 */
      if(wrote){
        try{ kidLog('book', (kid ? '' : '🧑 爹哋 · ') + '👀 AI 睇咗《' + (RD.book.title || '') + '》第 ' + page + ' 版，寫低咗筆記' +
                    (nt ? '：\n' + cut(nt, 400) + (nt.length > 400 ? '\n（全文：管理睇書 → 🖼 補圖 → ⬇ 匯出筆記）' : '') : ''),
                    {kind:'note', bid:RD.book.id, page:page, by:(kid ? 'kid' : 'dad')}); }catch(e){}
      }
    }catch(e){
      clearInterval(tk);
      const why = String((e && e.message) || e || '');
      if(box) box.textContent = kid
        ? '我而家睇唔到幅圖喎（要爹哋喺設定度整返）。你照問我，我盡量答你。'
        : '👀 睇圖失敗：' + why + '\n（⚙ API 設定度撳「🔎 試下睇圖」可以查吓條線）';
      try{ kidLog('book', (kid ? '' : '🧑 爹哋 · ') + '👀 睇唔到《' + (RD.book.title || '') + '》第 ' + page + ' 版\n原因：' + why,
                  {kind:'note', bid:RD.book.id, page:page, err:true, why:why, by:(kid ? 'kid' : 'dad')}); }catch(e2){}
      bkSeeSync();
      return;
    }
  }
  if(box) box.textContent = '睇完第 ' + todo.join('、') + ' 版喇。你想問' + (ps.length > 1 ? '呢兩版' : '呢一版') + '乜嘢？';
  bkSeeSync();
}
/* 三個樣：開住（睇緊）／睇過（有筆記，唔撳都答到）／未睇過。
   ⚠ 舊版睇過同未睇過一模一樣：佢唔知唔使撳，照撳就每條問題都夾圖、燒睇相額度（William 09-24）。 */
function bkSeeSync(){
  const b = el('bkChatSee'); if(!b) return;
  const ps = bkChatPages(), lb = ps.join('、');
  const seen = ps.length > 0 && ps.every(function(p){ return !!bkDescOf(p); });
  b.classList.toggle('on', bkChatSee);
  b.classList.toggle('done', !bkChatSee && seen);
  b.setAttribute('aria-pressed', bkChatSee ? 'true' : 'false');
  b.textContent = bkChatSee ? ('👀 睇緊第 ' + lb + ' 版幅圖')
                : seen ? (ps.length > 1 ? '👀✓ 兩版都睇過' : '👀✓ 睇過呢版')
                : '👀 睇埋幅圖';
  b.title = bkChatSee ? '再撳一下就唔睇圖（淨係靠書入面啲字同筆記答）'
          : seen ? 'AI 睇過、寫低咗筆記，唔撳都答到。想佢望住張圖答細節先撳（每問一次用一次睇相額度）'
          : '撳一下，AI 會直接望埋呢一版幅圖先答（淨係呢一版；每問一次用一次睇相額度）';
}
/* 孖頁嗰陣揀問邊一版，或者兩版一齊。舊版淨係「播緊錄音嗰版，冇就左手邊」——
   右手邊嗰版冇錄音就永遠揀唔到，👀 都淨係睇到左邊（William 09-24）。
   紅框係「播緊錄音」嘅記號，唔係「揀咗」，所以唔借用佢。左右跟畫面真位置講（打側就上／下）。 */
function bkChatPickSync(){
  const box = el('bkChatPick'); if(!box) return;
  box.innerHTML = '';
  const sp = RD.spreads[RD.idx] || [];
  if(sp.length < 2) return;
  const two = bkChatPages().length > 1;
  const both = document.createElement('button');
  both.type = 'button';
  both.className = 'bkChatPickBtn' + (two ? ' on' : '');
  both.textContent = '兩版一齊';
  both.onclick = bkChatGoBoth;
  box.appendChild(both);
  bkSaveOrder(sp).forEach(function(o){
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bkChatPickBtn' + (!two && o.p === bkChatPage ? ' on' : '');
    b.textContent = (o.side ? o.side + ' ' : '') + '第 ' + o.p + ' 版';
    b.onclick = function(){ bkChatGoPage(o.p); };
    box.appendChild(b);
  });
}
function bkChatGoPage(p){
  if(!p || (p === bkChatPage && !bkChatBoth)) return;
  bkChatBoth = false;
  bkChatPage = p;
  el('bkChatPg').textContent = bkChatPgTxt();
  bkChatSee = false; bkSeeSync();            /* 👀 逐版自己撳 */
  bkChatPickSync();
  bkChatFit();
  bkChatSay('ai', '而家問緊第 ' + p + ' 版。');
}
function bkChatGoBoth(){
  const sp = RD.spreads[RD.idx] || [];
  if(bkChatBoth || sp.length < 2) return;
  bkChatBoth = true;
  el('bkChatPg').textContent = bkChatPgTxt();
  bkChatSee = false; bkSeeSync();
  bkChatPickSync();
  bkChatFit();
  bkChatSay('ai', '而家兩版一齊問（' + bkChatPgTxt() + '）。');
}
/* both：孖頁兩版一齊問。撳「問」嗰粒掣孖頁就係 true（William 09-24：
   「左右呢兩版分別講乜」唔應該要逐版問）。框頂可以揀返一版。 */
function bkChatOpen(page, both){
  if(!RD.book) return;
  const panel = el('bkChat'); if(!panel) return;
  const sp = RD.spreads[RD.idx] || [];
  bkChatPage = page || sp[0] || 1;
  bkChatBoth = !!both && sp.length > 1;
  bkChatMsgs = [];
  el('bkChatLog').innerHTML = '';
  el('bkChatPg').textContent = bkChatPgTxt();
  bkChatSee = false; bkSeeSync();
  bkChatPickSync();
  panel.classList.add('show');
  auStop(false);
  bkInsetApply();
  bkChatFit();
  bkDocLoad(RD.book.id).then(function(){
    const ps = bkChatPages();
    const miss = ps.filter(function(p){ return !bkTxtOf(p) && !bkDescOf(p); });
    /* 有 👀 之後，冇字唔等於睇唔到——教佢撳，唔好一開口就放棄。 */
    if(miss.length) bkChatSay('ai', (ps.length > 1 ? '第 ' + miss.join('、') + ' 版' : '呢一版') +
      '我讀唔到啲字。你撳上面「👀 睇埋幅圖」再問我，我就會望住幅圖答你；或者講俾我聽你見到乜，我哋再傾。');
    bkSeeSync();                                 /* 筆記載入咗先知睇過未 */
  });
}
function bkChatClose(){
  const panel = el('bkChat'); if(!panel) return;
  panel.classList.remove('show');
  bkChatSee = false; bkChatBoth = false; bkSeeSync();
  RD.inset = null;
  bkAuInset(0, 0);
  try{ el('bkChatIn').blur(); }catch(e){}   /* 唔收鍵盤，個閱讀器會一直縮住 */
  bkFit();
}
function bkAuInset(r, b){
  const st = bkStage(); if(!st) return;
  st.style.setProperty('--bkAuR', (r | 0) + 'px');
  st.style.setProperty('--bkAuB', (b | 0) + 'px');
}
/* ⚠ 本來呢度寫死 42%／46%，同 CSS 各抄一份。CSS 一改（例如桌面封頂 520px），
   JS 就會算錯，結果係「本書 fit 咗落個 box 底下」——而畫面上冇任何錯誤訊息。
   而家一律度返個 box 實際佔咗幾多，CSS 係唯一來源。 */
/* ⚠ 條 audio bar 係 position:absolute 浮喺 stage 底邊嘅，唔佔 layout 位。
   所以 bkFit() 之前一直當個 stage 係成個高——本書就 fit 到條 bar 下面，
   下面嗰截俾佢遮住。修法：本書嘅可用範圍要**扣走條 bar 嘅實際高度**。
   ⚠ 次序唔可以掉轉：先算問答個 box 食咗幾多（條 bar 要避開佢），
     再量條 bar 幾高（本書要避開條 bar）。 */
function bkInsetApply(){
  const st = bkStage(), p = el('bkChat'), au = el('bkAu');
  if(!st) return;
  let r = 0, b = 0;
  if(p && p.classList.contains('show')){
    const sr = st.getBoundingClientRect(), pr = p.getBoundingClientRect();
    const wide = pr.width < sr.width - 4;    /* 貼右 ＝ 打橫；霸晒成條闊 ＝ 貼底 */
    if(wide) r = Math.max(0, Math.round(sr.right - pr.left));
    else     b = Math.max(0, Math.round(sr.bottom - pr.top));
  }
  bkAuInset(r, b);                           /* 條 bar 擺喺「書嗰半邊」嘅底 */
  const auH = (au && au.classList.contains('show')) ? (au.offsetHeight || 0) : 0;
  /* 字幕貼喺條 bar 上面，所以佢自己嘅底邊 = 問答食咗嗰截 + 條 bar 嘅高。 */
  const sb = el('bkSub');
  st.style.setProperty('--bkSubR', (r | 0) + 'px');
  st.style.setProperty('--bkSubB', ((b + auH) | 0) + 'px');
  const sbH = (sb && sb.classList.contains('show')) ? (sb.offsetHeight || 0) : 0;
  RD.inset = (r || b || auH || sbH) ? {r:r, b:b + auH + sbH} : null;
}
/* 鍵盤。iOS Safari 同而家嘅 Android Chrome 都係「唔縮 layout viewport，
   直接將鍵盤蓋上去」——position:fixed 嘅閱讀器唔會自己縮，個輸入格就會
   匿咗喺鍵盤下面，佢打字睇唔到自己打緊乜。
   所以跟 visualViewport 嘅實際高度同位置去縮返個閱讀器。 */
function bkVV(){
  const v = el('bkReader');
  if(!v) return;
  const vv = window.visualViewport;
  if(!v.classList.contains('show') || !vv){ v.style.height = ''; v.style.top = ''; return; }
  v.style.top = Math.round(vv.offsetTop) + 'px';
  v.style.height = Math.round(vv.height) + 'px';
  if(el('bkChat').classList.contains('show')){ bkInsetApply(); bkChatFit(); }
  else if(RD.natW) bkFit();
}
/* 將指定嗰一版 fit 落「扣走個 box 之後」剩返嗰忽。 */
function bkFitPage(p){
  const st = bkStage(); if(!st || !RD.natW) return;
  const q = RD.rects.filter(function(x){ return x.p === p; })[0];
  const ins = RD.inset || {r:0, b:0};
  const sw = Math.max(40, st.clientWidth - ins.r - 16);
  const sh = Math.max(40, st.clientHeight - ins.b - 16);
  /* 打側咗就照 fit 成幅：轉咗之後「一版」喺畫面上係打橫瞓嘅，夾硬淨係 fit 一版會細到睇唔到。 */
  if(bkRotOf()){ bkFit(); return; }
  const w = q ? (q.x1 - q.x0) : RD.natW;
  VW.fit = Math.min(sw / w, sh / RD.natH);
  VW.z = VW.fit;
  VW.x = 8 - (q ? q.x0 * VW.z : 0) + Math.max(0, (sw - w * VW.z) / 2);
  VW.y = 8 + Math.max(0, (sh - RD.natH * VW.z) / 2);
  const wrap = bkWrapEl();
  /* ⚠ 呢度特登唔叫 bkApply()：bkApply 會 clamp，會將單版嗰個置中位移夾返去 0，
     左邊嗰版就會貼晒邊、右邊嗰版露出一截。（未完成嘅 patch20 就係噉改，所以冇交。） */
  if(wrap) wrap.style.transform = bkXform();
}
/* 每一句（佢問嗰句、AI 答嗰句）旁邊都有粒喇叭，各讀各嘅。
   ⚠ 粒喇叭一定要綁死自己嗰個氣泡，唔可以「讀最後一句」——
     佢想聽返自己頭先問咗乜，撳落去讀咗個答案出嚟就係錯。 */
function bkChatBubble(who, text){
  const log = el('bkChatLog'); if(!log) return null;
  const row = document.createElement('div');
  row.className = 'bkMsgRow ' + (who === 'me' ? 'me' : 'ai');
  const d = document.createElement('div');
  d.className = 'bkMsg ' + (who === 'me' ? 'me' : 'ai');
  if(text !== undefined) d.textContent = text;
  const spk = document.createElement('button');
  spk.type = 'button'; spk.className = 'hcSpk bkMsgSpk'; spk.textContent = '🔊';
  spk.setAttribute('aria-label', who === 'me' ? '讀返我問咗乜' : '讀返個答案');
  let fired = 0;
  const go = function(e){
    const now = Date.now();
    if(now - fired < 400) return;
    fired = now;
    e.stopPropagation(); e.preventDefault();
    if(typeof window.ttsSpeak === 'function') window.ttsSpeak(d.textContent, spk);
  };
  spk.addEventListener('touchend', go, {passive:false});
  spk.addEventListener('click', go);
  row.appendChild(d); row.appendChild(spk);
  /* 📋 同粒喇叭一樣：綁死自己嗰個氣泡。借返傾偈嗰邊嘅真身，唔自己寫。 */
  try{
    if(window.bookAI && typeof window.bookAI.copyBtn === 'function'){
      row.appendChild(window.bookAI.copyBtn('📋', '複製呢段字', function(){ return d.textContent; }));
    }
  }catch(e){}
  log.appendChild(row);
  log.scrollTop = log.scrollHeight;
  return {row:row, box:d, spk:spk};
}
function bkChatSay(who, text){
  const b = bkChatBubble(who, text);
  return b ? b.box : null;
}
/* 爹哋見到 token／錢，Charlotte 見到「我諗咗幾多個字」——同傾偈嗰邊同一條界線。 */
function bkChatNote(r){
  const log = el('bkChatLog'); if(!log || !r) return;
  const guest = isGuest();
  let txt = '';
  if(!guest && r.note) txt = r.note;
  const n = String(r.think || '').replace(/\s+/g, '').length;
  if(guest) txt = n ? ('🧠 我諗咗 ' + n + ' 個字') : '';
  else if(n) txt = (txt ? (txt + '　') : '') + '🧠 推理 ' + n + ' 個字';
  if(!txt) return;
  const d = document.createElement('div');
  d.className = 'bkMsgNote';
  d.textContent = txt;
  log.appendChild(d);
  log.scrollTop = log.scrollHeight;
}
async function bkChatSend(){
  if(bkChatBusy) return;
  const inp = el('bkChatIn');
  const q = String(inp.value || '').trim();
  if(!q) return;
  if(!window.bookAI){ bkChatSay('ai', '而家問唔到，同爹哋講聲。'); return; }
  inp.value = '';
  const see = bkChatSee;
  const ps = bkChatPages(), pl = ps.join('、');   /* 孖頁兩版一齊：兩版都係「望住嘅」 */
  bkChatBubble('me', (see ? '👀 ' : '') + q);
  bkChatBusy = true;
  const b = bkChatBubble('ai');
  const box = b && b.box;
  let img = '', noted = false;
  try{
    await bkDocLoad(RD.book.id);
    /* 👀：畫佢望住嗰版（打咗側就照轉埋）。畫唔到就照直講，唔好靜靜雞當冇圖咁答。 */
    if(see){
      if(!RD.doc) throw Object.assign(new Error('本書未開好'), {see:true});
      /* 呢一版未有睇圖筆記：先用睇圖 model 睇一次、寫低、存落雲（同 🖼 補圖同一個位）。
         下次冇撳 👀 都有筆記用——行文字線，唔再燒睇相額度；第二部機一樣用得到。
         ⚠ 睇唔到都唔好唔答：筆記失敗就照用張相直接答，原因入 Data Log。 */
      for(let i = 0; i < ps.length; i++){
        if(bkDescOf(ps[i])) continue;
        if(box) box.textContent = '（我睇緊' + (ps.length > 1 ? '第 ' + ps[i] + ' 版' : '呢一版') + '先…）';
        /* 撳 👀 嗰陣已經開始寫緊嘅話，等埋佢——唔好寫兩次 */
        try{ if(await bkNoteFor(ps[i])) noted = true; }
        catch(e4){ console.warn('bookSee note', e4); }
      }
      /* 孖頁兩版一齊：兩張圖一齊送，次序同 context 講嘅「第 1 張、第 2 張」一樣。 */
      const imgs = [];
      try{ for(let i = 0; i < ps.length; i++) imgs.push(await bkPageJpeg(RD.doc, ps[i], bkRotOf())); }
      catch(e2){ throw Object.assign(new Error('畫唔到嗰版：' + ((e2 && e2.message) || e2)), {see:true}); }
      img = imgs.length > 1 ? imgs : imgs[0];
    }
    const ctx = bkAskCtx(bkChatPage, !!img, ps);   /* 要喺筆記寫好之後先砌 */
    /* 個 host 交俾 bookAI，串流由 makeStreamView 負責畫。
       第五個參數就係「邊個喺度問」——爹哋同 Charlotte 兩套唔同嘅呈現。
       第六個係張圖：有就行睇相線。 */
    let r;
    try{ r = await window.bookAI.ask(q, ctx, bkChatMsgs, box, isGuest(), img || undefined); }
    catch(e3){ if(img && e3) e3.see = true; throw e3; }
    const ans = (r && typeof r === 'object') ? r.text : String(r || '');
    if(box) box.textContent = ans;
    bkChatNote(r);
    /* 歷史淨係留字：下一條冇撳 👀 嘅問題唔會再上載張圖，
       但個模型要知道自己之前望過（同傾偈嗰邊「已經傾過，唔再重複上載」一樣）。 */
    bkChatMsgs.push({role:'user', content:q + (img ? ('\n（呢條問題夾咗第 ' + pl + ' 版幅圖，當時你望到）') : '')});
    bkChatMsgs.push({role:'assistant', content:ans});
    bkChatMsgs = bkChatMsgs.slice(-12);
    /* 佢七歲，一段字答案讀得好辛苦。讀返出嚟，個 box 就唔使做得大。 */
    try{ if(typeof window.ttsSpeak === 'function') window.ttsSpeak(ans, b && b.spk); }catch(e){}
    /* ⚠ 舊版淨係記咗「問咗：（頭 40 個字）」，**一個答案字都冇記**。
       即係話佢揭住本書同 AI 傾咗幾十轉，爹哋開 Data Log 淨係見到幾條斷句，
       AI 講過乜完全冇痕跡——同成個 app「佢同 AI 傾過乜，爹哋一定睇得到」
       呢條線相反。
       而家照跟「❓ 我唔識撳」嗰條已經定咗嘅規矩：q／a 存全文，
       text 行入面放埋答案（剪到 500 字），訪客標 guest、主人標 owner。 */
    try{
      const byKid = isGuest();
      kidLog('book',
        (byKid ? '📕 睇書問 AI（第 ' + pl + ' 版' + (img ? '，👀 睇埋幅圖' : '') + '）：'
               : '🧑 主人對話記錄 · 睇書問 AI（第 ' + pl + ' 版' + (img ? '，👀 睇埋幅圖' : '') + '）：') +
        '\n我：' + q + '\n\nAI：' + (ans.length > 500 ? (ans.slice(0, 500) + '…') : ans),
        Object.assign({kind:'ask', bid:RD.book.id, page:bkChatPage, pages:ps, img:!!img, noted:noted,
                       q:q, a:ans, brief:'(睇書問 AI) ' + cut(q, 160),
                       by:(byKid ? 'kid' : 'dad')},
                      byKid ? {guest:true} : {owner:true}));
    }catch(e){}
  }catch(e){
    /* 👀 嗰條線出事（未填睇相 Model、今日次數用晒、畫唔到圖……）要講得出係「睇圖」出事，
       唔係成個 AI 壞咗——佢熄咗 👀 仍然問得。爹哋就睇原因。 */
    const why = String((e && e.message) || e || '');
    if(box) box.textContent = (e && e.see)
      ? (isGuest() ? '我而家睇唔到幅圖喎（要爹哋喺設定度整返）。你撳走「👀」再問我，我照答你。'
                   : '👀 睇圖失敗：' + why + '\n（睇相線：⚙ API 設定嗰「睇相 Base URL／Key／Model」三格）')
      : '我而家答唔到喎，撳多次試下。';
    console.warn('bookAsk', e);
    /* ⚠ 舊版淨係 console.warn——佢喺 iPad 撞到，爹哋永遠唔知點解。
       而家照「傾偈出錯都要入記錄」嗰條規矩：q 同原因全文入 Data Log。 */
    try{
      const byKid = isGuest();
      kidLog('book',
        (byKid ? '📕 睇書問 AI' : '🧑 主人對話記錄 · 睇書問 AI') + '（第 ' + pl + ' 版' +
        (see ? '，👀 睇埋幅圖' : '') + '）：出錯\n我：' + q + '\n\n原因：' + why,
        Object.assign({kind:'ask', bid:RD.book.id, page:bkChatPage, pages:ps, img:!!see, err:true,
                       q:q, a:'⚠ 出錯：' + why, brief:'(睇書問 AI·出錯) ' + cut(q, 160),
                       by:(byKid ? 'kid' : 'dad')},
                      byKid ? {guest:true} : {owner:true}));
    }catch(e5){}
  }
  bkChatBusy = false;
}

/* ================= 🎓 學霸稿懶載入（2026-12-12a 分檔架構） =================
   Charlotte 訪客模式永遠唔會下載 plus-blocks.js 同 plus-studio.js。
   爹哋撳「開」先即場載入；plus-studio.js 每次開啟瀏覽器會自動帶時間戳避開舊快取，
   所以以後改學霸稿只需拖 plus-studio.js 一個檔上 GitHub 即刻生效。 */
window.__bkPlusHost = {
  BK_EMPTY_CH:BK_EMPTY_CH, BkRot:BkRot, BookCloud:BookCloud, PLUS_LIVE:PLUS_LIVE,
  bkBuildSpreads:bkBuildSpreads, bkDescIn:bkDescIn, bkDescOne:bkDescOne,
  getBkDoc:function(){ return bkDoc; }, getBkDocId:function(){ return bkDocId; },
  bkDocLoad:bkDocLoad, bkDownload:bkDownload, bkFolder:bkFolder,
  bkNoteBad:bkNoteBad, bkNoteText:bkNoteText, bkNotesMd:bkNotesMd,
  bkOpenDoc:bkOpenDoc, bkPageJpeg:bkPageJpeg, bkParseRead:bkParseRead,
  bkPdfText:bkPdfText, bkPdfUrl:bkPdfUrl, bkQuotaLine:bkQuotaLine, bkSubjOf:bkSubjOf,
  bkTextMd:bkTextMd, bkTxtIn:bkTxtIn, cut:cut, el:el
};
let __plusLoadP = null;
function bkLoadScript(src){
  return new Promise(function(res, rej){
    const s = document.createElement('script');
    s.src = src;
    s.onload = function(){ res(); };
    s.onerror = function(){ rej(new Error('載入唔到 ' + src.split('?')[0] + '（請確認已同 index.html 一齊上傳去根目錄）')); };
    document.head.appendChild(s);
  });
}
function bkLoadPlusStudio(){
  if(window.__plusStudioOpen && window.bookAI && window.bookAI.plus) return Promise.resolve();
  if(__plusLoadP) return __plusLoadP;
  const isFile = (typeof location !== 'undefined' && location.protocol === 'file:');
  const qBlocks = isFile ? '' : ('?v=' + encodeURIComponent(BUILD));
  const qStudio = isFile ? '' : ('?v=' + Date.now());
  __plusLoadP = (window.__PLUS_BLOCKS ? Promise.resolve() : bkLoadScript('plus-blocks.js' + qBlocks))
    .then(function(){ return window.__plusStudioOpen ? undefined : bkLoadScript('plus-studio.js' + qStudio); })
    .then(function(){
      if(!window.__plusStudioOpen || !window.bookAI || !window.bookAI.plus)
        throw new Error('plus-studio.js 載入完但未完成初始化');
    })
    .catch(function(e){ __plusLoadP = null; throw e; });
  return __plusLoadP;
}

/* ================= 掛掣 ================= */
function bkAdminOpen(){
  if(isGuest()) return;               /* CSS 已經收埋咗粒掣，呢度再擋一次 */
  ensureBooks(); bkRenderRows();
  /* 🙋 要即刻攞雲上面嗰份：佢喺 iPad 舉手，你喺電腦開管理表就要見到。
     有嘢先重畫——冇嘢就唔好郁張表（你可能已經開始打字）。 */
  BkTeach.all().then(function(m){
    bkTeachAll = m || {};
    if(Object.keys(bkTeachAll).some(function(k){ return bkTeachPages(bkTeachAll[k]).length; })) bkRenderRows();
  }).catch(function(){});
  try{
    const sel = el('bkDescPick');
    sel.innerHTML = '';
    bkItems(false).forEach(function(x){
      const o = document.createElement('option');
      o.value = x.id; o.textContent = (x.title || '（冇書名）') + (x.pages ? ('　' + x.pages + ' 版') : '　未檢查');
      sel.appendChild(o);
    });
    /* 🎓 學霸稿用同一張清單 */
    const s2 = el('bkPlusPick');
    if(s2){ s2.innerHTML = sel.innerHTML; const pid = window.__plusCurrentId ? window.__plusCurrentId() : ''; if(pid) s2.value = pid; }
  }catch(e){}
  show('bkAdminModal');
}
if(el('bkAdmin')) el('bkAdmin').onclick = bkAdminOpen;
el('bkAdd').onclick = function(){
  ensureBooks();
  const nx = {id:uid(), subj:'other', cat:'', title:'', url:'',
              cover:true, rtl:false, st:'pool', pages:0};
  state.books.push(nx);
  /* 同學習連結一樣：清走搵字、展開晒「池」同「其他」科目摺疊、即刻打開俾你填 */
  const s = admState('bk'); s.q = ''; s.subj = ''; s.open = nx.id;
  bkUnfold(nx);
  save(); bkRenderRows();
  try{
    const r = document.querySelector('#bkRows .admOpen');
    if(r && r.scrollIntoView) r.scrollIntoView({block:'center'});
    const ti = r && r.querySelector('.bkTi');
    if(ti) ti.focus();
  }catch(e){}
};
el('bkEditDone').onclick = function(){ hide('bkAdminModal'); bkRenderShelf(); };
el('bkExport').onclick = function(){
  try{
    bkDownload('睇書設定_' + fmtDate(new Date()) + '.md', bkExportMd());
    say('匯出咗（連次序）');
  }catch(e){ say('匯出唔到：' + cut(String((e && e.message) || e), 70)); }
};
el('bkLogExport').onclick = function(){
  try{
    bkDownload('睇書記錄_' + fmtDate(new Date()) + '.md', bkLogExportMd());
    say('匯出咗');
  }catch(e){ say('匯出唔到：' + cut(String((e && e.message) || e), 70)); }
};
el('bkAuPlay').onclick = function(){
  waUnlock();
  const list = bkSpreadAu();
  if(!list.length) return;
  auPlay(AU.page || list[0], true);
};
/* ⌃ ＝ 快手收埋。開返就撳條 bar 上面粒 💬——
   ⚠ 舊版收埋咗之後**冇任何掣開得返**，唯一方法係閂咗本書再開。 */
el('bkSubHide').onclick = function(){ bkSubOff = true; bkSubRender(true); };
el('bkSubBtn').onclick = function(){ bkSubOff = !bkSubOff; bkSubRender(true); };
el('bkAuModeN').onclick = function(){ bkModeSet('n'); };
el('bkAuModeP').onclick = function(){ bkModeSet('p'); };
el('bkAuRate').onclick = function(){
  auSetRate(BK_RATES[(BK_RATES.indexOf(AU.rate) + 1) % BK_RATES.length]);
  auSync();
};
/* 拉條 bar 揀由邊度聽起。__drag 係為咗唔好喺佢拉緊嗰陣俾 timeupdate 搶返個位。 */
(function(){
  const sk = el('bkAuSeek');
  if(!sk) return;
  const down = function(){ sk.__drag = 1; };
  const up = function(){
    sk.__drag = 0;
    const d = auDur();
    if(d > 0) auSeekTo(d * (Number(sk.value) / 1000));
    auSync();
  };
  sk.addEventListener('pointerdown', down);
  sk.addEventListener('touchstart', down, {passive:true});
  sk.addEventListener('change', up);
  sk.addEventListener('pointerup', up);
})();
el('bkAskBtn').onclick = function(){
  const sp = RD.spreads[RD.idx] || [];
  /* 孖頁：預設兩版一齊問（09-24e）。揀返一版嗰陣，由播緊錄音嗰版開始（冇就左手邊）。 */
  bkChatOpen(AU.page && sp.indexOf(AU.page) >= 0 ? AU.page : sp[0], sp.length > 1);
};
el('bkChatClose').onclick = bkChatClose;
el('bkChatSend').onclick = bkChatSend;
el('bkChatSpk').onclick = function(){
  const last = el('bkChatLog').querySelector('.bkMsg.ai:last-child');
  if(last && typeof window.ttsSpeak === 'function') window.ttsSpeak(last.textContent, el('bkChatSpk'));
};
/* ⚠ 唔可以 Enter 就送：觸控機淨㩒 Enter 一律當換行（enterSends 嗰條規矩）。 */
if(el('bkPlusGo')) el('bkPlusGo').onclick = async function(){
  const id = el('bkPlusPick').value;
  const b = bkItems(false).filter(function(x){ return x.id === id; })[0];
  if(!b){ say('揀本書先'); return; }
  if(!b.url){ say('呢本未有網址'); return; }
  const box = el('bkPlusBox');
  if(box && !window.__plusStudioOpen) box.innerHTML = '<p class="subnote">載入緊學霸引擎（plus-blocks.js ＋ plus-studio.js）…</p>';
  try{
    await bkLoadPlusStudio();
    window.__plusStudioOpen(b);
  }catch(e){
    if(box){ box.innerHTML = ''; const w = document.createElement('p'); w.className = 'bkNote bad'; w.textContent = '⚠ ' + cut(String((e && e.message) || e), 120); box.appendChild(w); }
  }
};
el('bkDescGo').onclick = function(){
  const id = el('bkDescPick').value;
  const b = bkItems(false).filter(function(x){ return x.id === id; })[0];
  if(!b){ say('揀本書先'); return; }
  if(!b.pages){ say('呢本仲未檢查過，撳「🔍 檢查」先'); return; }
  bkDescPanel(b);
};
el('bkPrev').onclick = function(){ bkGo(-1); };
el('bkNext').onclick = function(){ bkGo(1); };
el('bkClose').onclick = bkClose;
el('bkThumbBtn').onclick = bkThumbsOpen;
el('bkDoneBtn').onclick = bkDoneToggle;
el('bkSaveBtn').onclick = bkSaveOpen;
/* 🙋 頂部掣：開機睇一次（等登入）、返到呢個分頁睇一次、之後每 90 秒。 */
setTimeout(function(){ bkTeachPoll().catch(function(){}); }, 4000);
setInterval(function(){
  if(document.visibilityState !== 'hidden') bkTeachPoll().catch(function(){});
}, BK_TEACH_POLL_MS);
document.addEventListener('visibilitychange', function(){
  if(document.visibilityState === 'visible') bkTeachPoll().catch(function(){});
});
el('bkChatSee').onclick = function(){
  bkChatSee = !bkChatSee; bkSeeSync();
  if(bkChatSee) bkSeePrime();                    /* 一撳就睇，唔使等佢問 */
};
el('bkTeachBtn').onclick = bkTeachToggle;
el('bkRotL').onclick = function(){ bkRotate(-90); };
el('bkRotR').onclick = function(){ bkRotate(90); };
el('bkZoomIn').onclick  = function(){ bkZoom(1.25); };
el('bkZoomOut').onclick = function(){ bkZoom(1 / 1.25); };
el('bkZoomFit').onclick = function(){ bkFit(); };
bkBindTouch();
window.addEventListener('resize', function(){
  if(el('bkReader').classList.contains('show') && RD.natW){ bkInsetApply(); bkFit(); }
});
if(window.visualViewport){
  window.visualViewport.addEventListener('resize', bkVV);
  window.visualViewport.addEventListener('scroll', bkVV);
}
/* ⚠ 佢唔一定會撳 ✕：熄畫面、切走去第二個 app、閂 browser 都會離開。
   冇呢兩句，嗰啲情況就只會留低一條「入咗」，永遠冇「睇咗幾耐」。 */
window.addEventListener('pagehide', bkLogClose);
document.addEventListener('visibilitychange', function(){
  if(document.visibilityState === 'hidden'){ auStop(false); bkLogClose(); }
  else if(el('bkReader').classList.contains('show') && RD.spreads.length) bkDwellStart();
});
/* 鍵盤。兩個守衛缺一不可：閱讀器未開就唔好搶掣；打緊字更加唔好搶。
   冇第二個守衛，佢喺跳頁格打「10」，個「0」會即刻 reset zoom。 */
document.addEventListener('keydown', function(e){
  const v = el('bkReader');
  if(!v || !v.classList.contains('show')) return;
  if(/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) return;
  const k = e.key;
  if(k === 'Escape'){ e.stopPropagation(); e.preventDefault(); bkClose(); return; }
  if(k === 'ArrowLeft'  || k === 'PageUp'){   bkGo(-1); e.preventDefault(); return; }
  if(k === 'ArrowRight' || k === 'PageDown'){ bkGo(1);  e.preventDefault(); return; }
  if(k === '+' || k === '='){ bkZoom(1.25); e.preventDefault(); return; }
  if(k === '-' || k === '_'){ bkZoom(1 / 1.25); e.preventDefault(); return; }
  if(k === '0'){ bkFit(); e.preventDefault(); return; }
}, true);
/* ================= 🔊 睇書聲音診斷工具 ================= */
const BK_DIAG = {logs:[], a:null, waSrc:null, blob:'', nativeBlob:'', tm:[]};
function bkDiagClrTimers(){
  while(BK_DIAG.tm.length) clearTimeout(BK_DIAG.tm.pop());
}
function bkDiagStopAll(){
  bkDiagClrTimers();
  if(BK_DIAG.a){ try{ BK_DIAG.a.pause(); }catch(e){} BK_DIAG.a = null; }
  if(BK_DIAG.waSrc){ try{ BK_DIAG.waSrc.stop(0); }catch(e){} try{ BK_DIAG.waSrc.disconnect(); }catch(e){} BK_DIAG.waSrc = null; }
  if(BK_DIAG.blob){ try{ URL.revokeObjectURL(BK_DIAG.blob); }catch(e){} BK_DIAG.blob = ''; }
  const nv = el('bkAuDiagNative');
  if(nv){ try{ nv.pause(); }catch(e){} }
  try{ if(window.speechSynthesis && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) window.speechSynthesis.cancel(); }catch(e){}
}
function bkDiagLog(msg){
  const d = new Date();
  const ts = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  BK_DIAG.logs.push('[' + ts + '] ' + msg);
  const out = el('bkAuDiagOut');
  if(out){ out.textContent = BK_DIAG.logs.join('\n'); out.scrollTop = out.scrollHeight; }
}
function bkDiagEnv(){
  const a = AU.el;
  let az = '未知';
  try{
    const c = JSON.parse(localStorage.getItem('diarycal_ai_cfg_v1') || '{}');
    az = (c && c.ttsAzKey && String(c.ttsAzKey).trim()) ? '有填（小喇叭行 Azure MP3）' : '留空（小喇叭行系統 speechSynthesis）';
  }catch(e){}
  const pwa = (window.navigator && window.navigator.standalone === true) ||
              (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  const as = (navigator && navigator.audioSession)
    ? ('支援 · type=' + navigator.audioSession.type + ' · state=' + (navigator.audioSession.state || '?'))
    : '不支援';
  bkDiagLog('=== 環境檢查（build ' + BUILD + '）===');
  bkDiagLog('UA: ' + (navigator.userAgent || ''));
  bkDiagLog('模式: ' + (pwa ? '主畫面捷徑 (PWA)' : '一般瀏覽器分頁') + ' | 網址: ' + location.origin);
  bkDiagLog('Azure TTS Key: ' + az);
  bkDiagLog('AudioSession: ' + as);
  bkDiagLog('AudioContext: ' + (auCanWA() ? ('支援' + (WA.ctx ? (' · state=' + WA.ctx.state + ' · sr=' + WA.ctx.sampleRate) : '（未啟動）')) : '不支援'));
  bkDiagLog('強制 Web Audio: ' + (auForceWA() ? '開' : '關') + ' | preferWA=' + AU.preferWA + ' | unlocked=' + AU.unlocked);
  if(a){
    bkDiagLog('現有 AU.el: paused=' + a.paused + ' muted=' + a.muted + ' vol=' + a.volume +
              ' t=' + Number(a.currentTime || 0).toFixed(2) + '/' + Number(a.duration || 0).toFixed(2) +
              ' ready=' + a.readyState + ' net=' + a.networkState +
              ' err=' + (a.error ? ('code ' + a.error.code) : '無'));
  }else{
    bkDiagLog('現有 AU.el: 尚未建立');
  }
}
function bkDiagForceSync(){
  const b = el('bkAuDiagForce'); if(!b) return;
  const on = auForceWA();
  b.textContent = '⚡ 睇書強制改用 Web Audio 播聲：' + (on ? '開（已啟用）' : '關');
  b.classList.toggle('bkDiagForceOn', on);
}
function bkDiagFillPages(){
  const bSel = el('bkAuDiagBook'), pSel = el('bkAuDiagPage'), uIn = el('bkAuDiagUrl');
  if(!bSel || !pSel || !uIn) return;
  const bid = bSel.value;
  const b = bkItems(false).filter(function(x){ return x.id === bid; })[0];
  pSel.innerHTML = '';
  if(!b){ uIn.value = ''; return; }
  const opts = [];
  (b.aud || []).forEach(function(p){ opts.push({p:p, v:'n', lab:'第 ' + p + ' 版（普通 audio/）', url:bkAuUrl(b, p)}); });
  (b.aud2 || []).forEach(function(p){ opts.push({p:p, v:'p', lab:'第 ' + p + ' 版（學霸 audio-plus/）', url:bkAuUrl2(b, p)}); });
  if(!opts.length){
    const o = document.createElement('option');
    o.value = bkAuUrl(b, 2); o.textContent = '（未掃描到錄音，預設試第 2 版）';
    pSel.appendChild(o);
  }else{
    opts.forEach(function(it){
      const o = document.createElement('option');
      o.value = it.url; o.textContent = it.lab;
      pSel.appendChild(o);
    });
  }
  uIn.value = pSel.value || '';
}
function bkAuDiagOpen(){
  ensureBooks();
  const bSel = el('bkAuDiagBook');
  if(bSel){
    bSel.innerHTML = '';
    const list = bkItems(false).slice().sort(function(a, b){
      const ha = ((a.aud && a.aud.length) || (a.aud2 && a.aud2.length)) ? 1 : 0;
      const hb = ((b.aud && b.aud.length) || (b.aud2 && b.aud2.length)) ? 1 : 0;
      return hb - ha;
    });
    list.forEach(function(x){
      const n1 = (x.aud && x.aud.length) || 0, n2 = (x.aud2 && x.aud2.length) || 0;
      const o = document.createElement('option');
      o.value = x.id;
      o.textContent = (x.title || '（冇書名）') + '（普通 ' + n1 + ' / 學霸 ' + n2 + '）';
      bSel.appendChild(o);
    });
    if(RD.book && list.some(function(x){ return x.id === RD.book.id; })) bSel.value = RD.book.id;
  }
  bkDiagFillPages();
  bkDiagForceSync();
  BK_DIAG.logs = [];
  bkDiagEnv();
  show('bkAuDiagModal');
}
/* 砌一段真係聽得見嘅 0.65 秒 587Hz 單聲道 PCM WAV（唔靠上網、唔靠 MP3 解碼）。 */
function bkDiagToneWav(){
  const sr = 22050, dur = 0.65, n = Math.floor(sr * dur);
  const ab = new ArrayBuffer(44 + n * 2);
  const dv = new DataView(ab);
  const wr = function(off, s){ for(let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); };
  wr(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); wr(8, 'WAVE');
  wr(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  wr(36, 'data'); dv.setUint32(40, n * 2, true);
  for(let i = 0; i < n; i++){
    const env = Math.min(1, i / 400, (n - i) / 800);
    const val = Math.sin(2 * Math.PI * 587.33 * i / sr) * 0.45 * env;
    dv.setInt16(44 + i * 2, Math.round(val * 32767), true);
  }
  return new Blob([ab], {type:'audio/wav'});
}
function bkDiagHex(u8, n){
  const a = [];
  for(let i = 0; i < Math.min(n, u8.length); i++) a.push(u8[i].toString(16).padStart(2, '0').toUpperCase());
  return a.join(' ');
}
function bkDiagAnalyzeBuf(buf){
  let peak = 0, sumSq = 0, cnt = 0;
  const ch = buf.numberOfChannels || 1;
  for(let c = 0; c < ch; c++){
    const d = buf.getChannelData(c);
    const step = Math.max(1, Math.floor(d.length / 40000));
    for(let i = 0; i < d.length; i += step){
      const v = Math.abs(d[i]);
      if(v > peak) peak = v;
      sumSq += v * v; cnt++;
    }
  }
  const rms = cnt ? Math.sqrt(sumSq / cnt) : 0;
  return {peak:peak, rms:rms};
}
async function bkDiagFetchInfo(url){
  const r = await fetch(url, {cache:'no-store'});
  bkDiagLog('HTTP ' + r.status + ' | type=' + (r.headers.get('content-type') || '無') +
            ' | len=' + (r.headers.get('content-length') || '無') +
            ' | ranges=' + (r.headers.get('accept-ranges') || '無') +
            ' | enc=' + (r.headers.get('content-encoding') || '無'));
  if(r.url && r.url !== url) bkDiagLog('跳轉去: ' + r.url);
  if(!r.ok) throw new Error('HTTP ' + r.status);
  const ab = await r.arrayBuffer();
  const u8 = new Uint8Array(ab);
  const head = bkDiagHex(u8, 12);
  let kind = '未知格式';
  if(u8.length >= 3 && u8[0] === 0x49 && u8[1] === 0x44 && u8[2] === 0x33) kind = 'MP3 (ID3 檔頭)';
  else if(u8.length >= 2 && u8[0] === 0xFF && (u8[1] & 0xE0) === 0xE0) kind = 'MP3 (MPEG 幀頭)';
  else if(u8.length >= 4 && u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46) kind = 'WAV';
  else if(u8.length >= 8 && u8[4] === 0x66 && u8[5] === 0x74 && u8[6] === 0x79 && u8[7] === 0x70) kind = 'MP4/M4A';
  else if(u8.length >= 4 && u8[0] === 0x4F && u8[1] === 0x67 && u8[2] === 0x67 && u8[3] === 0x53) kind = 'OGG';
  bkDiagLog('檔案大小: ' + ab.byteLength + ' bytes | 頭12字節: ' + head + ' (' + kind + ')');
  return ab;
}
function bkDiagBind(){
  if(!el('bkAuDiagModal')) return;
  if(el('bkAuDiagBtn')) el('bkAuDiagBtn').onclick = bkAuDiagOpen;
  el('bkAuDiagBook').onchange = bkDiagFillPages;
  el('bkAuDiagPage').onchange = function(){ el('bkAuDiagUrl').value = el('bkAuDiagPage').value || ''; };
  el('bkAuDiagStop').onclick = function(){ bkDiagStopAll(); bkDiagLog('⏹ 已停晒所有測試聲音'); };
  el('bkAuDiagClear').onclick = function(){ BK_DIAG.logs = []; bkDiagEnv(); };
  el('bkAuDiagClose').onclick = function(){ bkDiagStopAll(); hide('bkAuDiagModal'); };
  el('bkAuDiagForce').onclick = function(){
    const next = !auForceWA();
    try{ localStorage.setItem('bk_force_wa', next ? '1' : '0'); }catch(e){}
    AU.preferWA = next;
    bkDiagForceSync();
    bkDiagLog('⚡ 睇書強制改用 Web Audio 已切換為：' + (next ? '開' : '關'));
  };
  el('bkAuDiagCopy').onclick = async function(){
    const t = (el('bkAuDiagOut') && el('bkAuDiagOut').textContent) || '';
    try{ await navigator.clipboard.writeText(t); say('複製咗診斷報告'); }
    catch(e){
      try{
        const r = document.createRange(); r.selectNodeContents(el('bkAuDiagOut'));
        const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
        say('揀晒喇，長撳→拷貝');
      }catch(_e){ say('複製唔到，請手動選取'); }
    }
  };
  /* ① 系統語音（對照） */
  el('bkAuDiagT1').onclick = function(){
    bkDiagStopAll();
    bkDiagLog('--- ① 測試系統語音 speechSynthesis ---');
    try{
      if(!window.speechSynthesis){ bkDiagLog('❌ 瀏覽器唔支援 speechSynthesis'); return; }
      const u = new SpeechSynthesisUtterance('測試一，系統語音正常');
      u.lang = 'zh-HK'; u.volume = 1; u.rate = 1;
      u.onstart = function(){ bkDiagLog('① onstart（應該聽到講嘢）'); };
      u.onend = function(){ bkDiagLog('① onend（播完）'); };
      u.onerror = function(e){ bkDiagLog('① onerror: ' + (e && e.error)); };
      window.speechSynthesis.speak(u);
    }catch(e){ bkDiagLog('① 異常: ' + String((e && e.message) || e)); }
  };
  /* ② Web Audio 合成嗶聲 */
  el('bkAuDiagT2').onclick = async function(){
    bkDiagStopAll();
    bkDiagLog('--- ② 測試 Web Audio 合成嗶聲 ---');
    try{
      if(navigator.audioSession){ navigator.audioSession.type = 'playback'; bkDiagLog('已設 audioSession.type=playback (state=' + (navigator.audioSession.state || '?') + ')'); }
      const c = waCtx();
      if(!c){ bkDiagLog('❌ 冇 AudioContext'); return; }
      bkDiagLog('resume 前 state=' + c.state + ' sr=' + c.sampleRate);
      if(c.state !== 'running' && c.resume) await c.resume();
      bkDiagLog('resume 後 state=' + c.state + ' baseLatency=' + (c.baseLatency || '?'));
      const osc = c.createOscillator(), g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, c.currentTime);
      osc.frequency.setValueAtTime(659.25, c.currentTime + 0.3);
      g.gain.setValueAtTime(0.35, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.65);
      osc.connect(g); g.connect(c.destination);
      osc.start(c.currentTime); osc.stop(c.currentTime + 0.66);
      bkDiagLog('② 已送出 0.65 秒兩段「嗶嗶」聲（應該聽到兩聲）');
    }catch(e){ bkDiagLog('② 異常: ' + String((e && e.message) || e)); }
  };
  /* ③ 原生 <audio> 播內建 WAV 嗶聲 */
  el('bkAuDiagT3').onclick = async function(){
    bkDiagStopAll();
    bkDiagLog('--- ③ 測試原生 <audio> 播內建 WAV 嗶聲 ---');
    try{
      if(navigator.audioSession) navigator.audioSession.type = 'playback';
      const blob = bkDiagToneWav();
      BK_DIAG.blob = URL.createObjectURL(blob);
      const a = new Audio(BK_DIAG.blob);
      a.muted = false; a.volume = 1; a.playsInline = true;
      BK_DIAG.a = a;
      a.addEventListener('error', function(){ bkDiagLog('③ error: code=' + (a.error ? a.error.code : '?')); });
      a.addEventListener('ended', function(){ bkDiagLog('③ ended（播完 t=' + Number(a.currentTime || 0).toFixed(2) + 's）'); });
      await a.play();
      bkDiagLog('③ play() 成功 | paused=' + a.paused + ' muted=' + a.muted + ' vol=' + a.volume + ' dur=' + Number(a.duration || 0).toFixed(2));
      BK_DIAG.tm.push(setTimeout(function(){
        bkDiagLog('③ 0.35s 檢查: t=' + Number(a.currentTime || 0).toFixed(2) + 's paused=' + a.paused + ' muted=' + a.muted + ' vol=' + a.volume);
      }, 350));
    }catch(e){ bkDiagLog('③ 異常: ' + (e && e.name) + ' ' + String((e && e.message) || e)); }
  };
  /* ④ 檢查＋原生 <audio> 直接播本書 MP3 */
  el('bkAuDiagT4').onclick = async function(){
    bkDiagStopAll();
    const url = String((el('bkAuDiagUrl') && el('bkAuDiagUrl').value) || '').trim();
    bkDiagLog('--- ④ 檢查＋原生 <audio> 播本書 MP3 ---');
    if(!url){ bkDiagLog('❌ 未有網址'); return; }
    bkDiagLog('網址: ' + url);
    try{
      if(navigator.audioSession) navigator.audioSession.type = 'playback';
      const a = new Audio();
      a.preload = 'auto'; a.muted = false; a.volume = 1; a.playsInline = true;
      a.src = url;
      BK_DIAG.a = a;
      a.addEventListener('loadedmetadata', function(){ bkDiagLog('④ loadedmetadata: dur=' + Number(a.duration || 0).toFixed(2) + 's'); });
      a.addEventListener('error', function(){ bkDiagLog('④ error: code=' + (a.error ? a.error.code : '?') + ' msg=' + (a.error ? a.error.message : '')); });
      const p = a.play();
      /* 同步開始播先保留手勢，同時背景 fetch 檢驗檔頭同解碼振幅 */
      bkDiagFetchInfo(url).then(function(ab){
        const c = waCtx();
        if(!c) return;
        return waDecode(c, ab.slice(0)).then(function(buf){
          const st = bkDiagAnalyzeBuf(buf);
          bkDiagLog('MP3 解碼驗證: ' + buf.duration.toFixed(2) + 's · ' + buf.numberOfChannels + 'ch · ' + buf.sampleRate + 'Hz · 峰值=' + st.peak.toFixed(3) + ' · RMS=' + st.rms.toFixed(4) + (st.peak < 0.005 ? ' ⚠ 幾乎全靜音！' : '（有真聲波）'));
        });
      }).catch(function(e){ bkDiagLog('檔頭／解碼檢查失敗: ' + String((e && e.message) || e)); });
      await p;
      bkDiagLog('④ play() 成功 | paused=' + a.paused + ' muted=' + a.muted + ' vol=' + a.volume + ' rate=' + a.playbackRate + ' ready=' + a.readyState + ' net=' + a.networkState);
      [800, 1800].forEach(function(ms){
        BK_DIAG.tm.push(setTimeout(function(){
          if(BK_DIAG.a !== a) return;
          bkDiagLog('④ ' + (ms / 1000).toFixed(1) + 's 檢查: t=' + Number(a.currentTime || 0).toFixed(2) + '/' + Number(a.duration || 0).toFixed(2) + 's paused=' + a.paused + ' muted=' + a.muted + ' vol=' + a.volume + ' ready=' + a.readyState);
        }, ms));
      });
    }catch(e){ bkDiagLog('④ play() 失敗: ' + (e && e.name) + ' ' + String((e && e.message) || e)); }
  };
  /* ⑤ 改用 Web Audio 播同一段本書 MP3 */
  el('bkAuDiagT5').onclick = async function(){
    bkDiagStopAll();
    const url = String((el('bkAuDiagUrl') && el('bkAuDiagUrl').value) || '').trim();
    bkDiagLog('--- ⑤ 改用 Web Audio 播本書 MP3 ---');
    if(!url){ bkDiagLog('❌ 未有網址'); return; }
    try{
      waUnlock();
      const c = waCtx();
      if(!c){ bkDiagLog('❌ 冇 AudioContext'); return; }
      if(c.state !== 'running' && c.resume) await c.resume();
      bkDiagLog('AudioContext state=' + c.state + ' sr=' + c.sampleRate);
      const ab = await bkDiagFetchInfo(url);
      const buf = await waDecode(c, ab);
      const st = bkDiagAnalyzeBuf(buf);
      bkDiagLog('⑤ 解碼成功: ' + buf.duration.toFixed(2) + 's · ' + buf.numberOfChannels + 'ch · ' + buf.sampleRate + 'Hz · 峰值=' + st.peak.toFixed(3));
      if(c.state !== 'running' && c.resume) await c.resume();
      const s = c.createBufferSource();
      const g = c.createGain();
      g.gain.value = 1;
      s.buffer = buf; s.connect(g); g.connect(c.destination);
      BK_DIAG.waSrc = s;
      s.onended = function(){ if(BK_DIAG.waSrc === s) BK_DIAG.waSrc = null; bkDiagLog('⑤ Web Audio 播完'); };
      s.start(0);
      bkDiagLog('⑤ 已開始播（Context state=' + c.state + '）——留意聽唔聽到聲！');
    }catch(e){ bkDiagLog('⑤ 失敗: ' + (e && e.name) + ' ' + String((e && e.message) || e)); }
  };
  /* ⑥ 可見原生 <audio controls> */
  el('bkAuDiagLoadDirect').onclick = function(){
    const nv = el('bkAuDiagNative'), url = String((el('bkAuDiagUrl') && el('bkAuDiagUrl').value) || '').trim();
    if(!nv || !url) return;
    nv.muted = false; nv.volume = 1; nv.src = url; nv.load();
    bkDiagLog('⑥ 原生播放器已載入直接網址，請直接撳播放器上面粒 ▶');
  };
  el('bkAuDiagLoadBlob').onclick = async function(){
    const nv = el('bkAuDiagNative'), url = String((el('bkAuDiagUrl') && el('bkAuDiagUrl').value) || '').trim();
    if(!nv || !url) return;
    try{
      const ab = await bkDiagFetchInfo(url);
      if(BK_DIAG.nativeBlob){ try{ URL.revokeObjectURL(BK_DIAG.nativeBlob); }catch(e){} }
      BK_DIAG.nativeBlob = URL.createObjectURL(new Blob([ab], {type:'audio/mpeg'}));
      nv.muted = false; nv.volume = 1; nv.src = BK_DIAG.nativeBlob; nv.load();
      bkDiagLog('⑥ 原生播放器已載入本地 Blob，請直接撳播放器上面粒 ▶');
    }catch(e){ bkDiagLog('⑥ Blob 載入失敗: ' + String((e && e.message) || e)); }
  };
}
bkDiagBind();
modalX('bkAuDiagModal', function(){ bkDiagStopAll(); hide('bkAuDiagModal'); });
modalX('bkAdminModal');

/* 學習角個 IIFE 同頂層都要叫得到。呢度係另一個 IIFE——唔掛上 window 就 ReferenceError，
   而且會俾空 catch 食咗（交接檔 6.2、6.19）。 */
Object.assign(window, {
  bookAdminOpen: bkAdminOpen,
  bookRenderShelf: bkRenderShelf,
  bookCloseReader: bkClose,
  bookReaderOpen: function(){ const v = el('bkReader'); return !!(v && v.classList.contains('show')); },
  openBookAudioDiag: bkAuDiagOpen
});
})();


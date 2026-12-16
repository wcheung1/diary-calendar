/* =========================================================================
   hw-planner.js — 📚 課後功課引擎、班別總覽、AI 排程、Data Log 與 General Rules
   2026-12-16e 第三期分檔架構：修正功課規矩按鈕遇雲端同步回音變孤兒
   ========================================================================= */
(function(){
'use strict';
const APP = window.APP;
if(!APP || !APP._aiCoreReady) throw new Error('ai-core.js 未載入');
const $ = APP.$, LOG_MAX = APP.LOG_MAX, TYPE_NAME = APP.TYPE_NAME, aiCancel = APP.aiCancel,
      callAI = APP.callAI, callAIJSON = APP.callAIJSON, cfg = APP.cfg, cfgReady = APP.cfgReady,
      cfgSave = APP.cfgSave, copyPlainText = APP.copyPlainText, currentSlotEvents = APP.currentSlotEvents,
      ensureAI = APP.ensureAI, fmtStamp = APP.fmtStamp, habits = APP.habits, isGuestNow = APP.isGuestNow,
      logPush = APP.logPush, makeCopyBtn = APP.makeCopyBtn, makePlanStream = APP.makePlanStream,
      makeTTSBtn = APP.makeTTSBtn, nowISO = APP.nowISO, pendingItems = APP.pendingItems,
      personaPlanNote = APP.personaPlanNote, setStatus = APP.setStatus, short = APP.short,
      takeSnap = APP.takeSnap, ttsStop = APP.ttsStop, undoToast = APP.undoToast,
      warnCap = APP.warnCap, wdOf = APP.wdOf;
function toast(m){ if(typeof window.toast === 'function') return window.toast(m); }

/* ==================================================================
   📚 課後功課引擎
   問題：每上一堂就有固定嘅跟進功課，但如果要爸爸每個星期逐件打落行事曆，
         打漏一件就冇人提，等於冇。而且咁樣 AI 根本冇幫到手減負擔。
   做法：規矩只講一次。「上完 X 堂 → 跟住要做 Y（要做 N 次）→ 幾時之前做完」。
         之後行事曆每出現一次嗰堂，系統自己生成跟進項目，唔使人手輸入。
   ================================================================== */
const HW_DEFAULT_NOT = '功課,練習,溫習,温習,複習,預習,做卷,工作紙,特訓,補充';

function ensureHw(){
  ensureAI();
  if(!Array.isArray(state.ai.hwRules)) state.ai.hwRules = [];
  if(!state.ai.hwDone || typeof state.ai.hwDone !== 'object') state.ai.hwDone = {};
  if(!state.ai.hwSkip || typeof state.ai.hwSkip !== 'object') state.ai.hwSkip = {};
  if(!Array.isArray(state.ai.hwTasks)) state.ai.hwTasks = [];
  if(typeof state.ai.hwSince !== 'string') state.ai.hwSince = '';
  hwMigrate();
  return state.ai;
}

/* 修返舊版整落嘅規矩。兩個問題：
   ① 舊版冇「唔可以含有」呢欄，所以「Charlotte 練習大提琴」都會當咗一堂大提琴；
   ② 舊版嘅「一鍵載入」係 concat，撳兩次就變咗兩套，一個科目派雙份功課。
   呢個 migrate 靜靜哋補返欄位、同埋將 match+due 一樣嘅規矩合返一條（保留最新嗰條嘅項目）。 */
function hwMigrate(){
  let touched = false;
  const R = state.ai.hwRules;
  R.forEach(function(r){
    if(r.not === undefined || r.not === null){ r.not = HW_DEFAULT_NOT; touched = true; }
    if(r.on  === undefined || r.on  === null){ r.on  = true;           touched = true; }
    if(!r.name){ r.name = r.match || '（未命名）';                      touched = true; }
    if(r.from === undefined) r.from = '';
    if(r.to   === undefined) r.to   = '';
  });
  const seen = {}, keep = [];
  for(let i = R.length - 1; i >= 0; i--){            /* 由後行返前：留返最新嗰條 */
    const k = (R[i].match||'') + '|' + (R[i].due||'') + '|' + (R[i].not||'');
    if(seen[k]){ touched = true; continue; }
    seen[k] = 1; keep.unshift(R[i]);
  }
  if(keep.length !== R.length) state.ai.hwRules = keep;
  if(touched){ try{ save(); }catch(e){} }
}

/* hwDone 由「一個數字」升級做 {n, at}，因為要知幾時做完先做到「7 日後淡出」。
   舊格式（純數字）照樣讀得到，唔會整爛已經撳過嘅記錄。 */
function hwDoneN(k){ const v=(state.ai.hwDone||{})[k]; if(v==null) return 0;
  return (typeof v==='number') ? v : Math.max(0, parseInt(v.n,10)||0); }
function hwDoneAt(k){ const v=(state.ai.hwDone||{})[k];
  return (v && typeof v==='object' && v.at) ? v.at : ''; }
function hwSetDone(k,n){ ensureHw();
  if(n<=0) delete state.ai.hwDone[k]; else state.ai.hwDone[k]={n:n, at:nowISO()}; }

/* 一個「班別規矩」而家有齊呢啲欄位：
     name  顯示個名
     match 上堂嘅項目「全部」都要含有呢幾個字（逗號分隔＝而且，唔係或者）
     not   但凡含有呢幾個字入面任何一個，就唔算上堂
     from/to 生效日期（例如九月停咗個班，就填個 to；開學新班就填個 from）
     off   暫時熄咗
   點解要有 not：純粹靠 match，「Charlotte 做學而思功課」都會當咗係一堂學而思，
   跟住又派多三份功課出嚟。實測爸爸個行事曆，五個班全部中招。 */
function defaultHwRules(){
  const NOT = HW_DEFAULT_NOT;
  return [
    {id:uid(), name:'大提琴課',   match:'大提琴', not:NOT, due:'after',  dueN:7, on:true, from:'', to:'',
      items:[{name:'練習大提琴', times:1}]},
    {id:uid(), name:'鋼琴課',     match:'鋼琴',   not:NOT, due:'after',  dueN:7, on:true, from:'', to:'',
      items:[{name:'練習鋼琴', times:1}]},
    {id:uid(), name:'大眾中文堂', match:'中文',   not:NOT, due:'before', dueN:1, on:true, from:'', to:'',
      items:[{name:'大眾中文課文功課', times:1},
             {name:'大眾中文補充練習', times:1}]},
    {id:uid(), name:'英文私人堂（Teacher Aileen）', match:'英文', not:NOT, due:'before', dueN:1, on:true, from:'', to:'',
      items:[{name:'Teacher Aileen 英文功課 — Grammar', times:1},
             {name:'Teacher Aileen 英文功課 — Reading', times:1},
             {name:'Teacher Aileen 英文功課 — Writing', times:1}]},
    {id:uid(), name:'學而思數學', match:'學而思', not:NOT, due:'before', dueN:1, on:true, from:'', to:'',
      items:[{name:'學而思數學 Textbook 練習', times:1},
             {name:'學而思數學練習簿', times:1},
             {name:'學而思數學速算練習簿', times:1}]},
    {id:uid(), name:'普通話堂（銅鑼灣）', match:'普通話', not:'Zoom,'+NOT, due:'before', dueN:1, on:true, from:'', to:'',
      items:[{name:'普通話拼音功課', times:1}]},
    {id:uid(), name:'普通話 Zoom 堂', match:'普通話,Zoom', not:NOT, due:'before', dueN:1, on:true, from:'', to:'',
      items:[{name:'普通話 Zoom 堂預習（冇功課，只需預習下一堂）', times:1}]},
    {id:uid(), name:'游水（唔使跟進）', match:'游水', not:NOT, due:'none', on:true, from:'', to:'', items:[]}
  ];
}

function splitCsv(s){
  return String(s||'').split(/[,，]/).map(function(x){ return x.trim(); }).filter(Boolean);
}

/* 呢個項目算唔算「上呢一個班嘅堂」 */
function ruleMatches(ev, rule){
  if(!ev || !rule) return false;
  if(rule.on === false) return false;
  /* 收咗檔（課程完咗）就唔好再認堂。用一個獨立欄位，唔郁「開住」嗰個剔——
     咁樣拎返出嚟嗰陣，佢原本係開定係熄會照樣恢復。 */
  if(rule.retired) return false;
  if(isHwSlot(ev)) return false;                       /* 做功課嘅時段唔算上堂 */
  const t = String(ev.title||'');
  const d = ev.start.slice(0,10);
  if(rule.from && d < rule.from) return false;
  if(rule.to   && d > rule.to)   return false;
  const must = splitCsv(rule.match);
  if(!must.length) return false;
  for(let i=0;i<must.length;i++) if(t.indexOf(must[i]) < 0) return false;
  const nots = splitCsv(rule.not);
  for(let i=0;i<nots.length;i++) if(t.indexOf(nots[i]) >= 0) return false;
  return true;
}

/* 一格幾長。冇填完結時間就當 60 分鐘——真正嘅堂好多時唔會填，
   而接送格幾乎一定會填（十分鐘），所以呢個預設值幫到手分辨。 */
function evDurMin(e){
  const s0 = minutes(e.start.slice(11));
  return e.endOverride ? Math.max(1, minutes(e.endOverride) - s0) : 60;
}

/* 認得出嘅堂，一日當一堂。
   關鍵：同一日有幾個項目 match 到嗰陣，邊個先係「正堂」？
   之前係揀最早嗰個——結果 14:20「婆婆帶Charlotte去大眾中文堂」贏咗
   14:30「Charlotte 大眾中文堂」，成個推算就歪晒。
   而家改成揀最長嗰格：正堂一個鐘，接送十分鐘，分得好清楚。
   如果連呢個都估錯，可以喺班別卡度用 rule.mainTitle 指定，人手講咗算數。 */
function lessonDays(rule){
  const evs = state.events || [];
  const byDay = {};
  evs.filter(function(e){ return ruleMatches(e, rule); })
     .sort(function(a,b){ return a.start.localeCompare(b.start); })
     .forEach(function(e){
       const d = e.start.slice(0,10);
       (byDay[d] = byDay[d] || []).push(e);
     });
  const out = [];
  Object.keys(byDay).sort().forEach(function(d){
    const cands = byDay[d];
    let pick = null;
    /* ① 用戶指定咗正堂標題含有咩，就以佢為準 */
    if(rule.mainTitle){
      pick = cands.filter(function(e){ return String(e.title||'').indexOf(rule.mainTitle) >= 0; })[0] || null;
    }
    /* ② 否則揀最長嗰格；一樣長就揀最早 */
    if(!pick){
      pick = cands.slice().sort(function(a,b){
        const da = evDurMin(a), db = evDurMin(b);
        if(da !== db) return db - da;
        return a.start.localeCompare(b.start);
      })[0];
    }
    if(pick) out.push(pick);
  });
  return out;
}

/* 同一日入面，除咗正堂之外仲有邊幾個項目 match 到（俾用戶揀邊個先係正堂） */
function lessonCandidates(rule, dayStr){
  return (state.events||[]).filter(function(e){
    return ruleMatches(e, rule) && e.start.slice(0,10) === dayStr;
  }).sort(function(a,b){ return a.start.localeCompare(b.start); });
}

const HW_LOOKBACK_DAYS = 21;   /* 只睇最近三個禮拜嘅堂 */
const HW_FADE_DAYS     = 7;    /* 做完之後仲喺「啱啱做完」度留幾多日 */
const HW_SHEET_MAX     = 12;   /* 風琴 folder 有幾多格 */

function hwKey(evId, itemName){ return evId + '::' + itemName; }
/* 改項目名嗰陣，將所有 `*::舊名` 嘅完成／交叉記錄搬去 `*::新名`。
   ⚠ 只搬**尾段完全等於舊名**嗰啲。用 indexOf 或者 startsWith 會誤搬：
   例如「練琴」同「練琴（慢手）」，前者係後者嘅前綴。
   ⚠ 新名已經有記錄嘅話唔覆蓋——嗰邊嘅記錄係另一件事嚟嘅，覆蓋咗就冇得返轉頭。 */
/* 一件功課歷史上「做完咗幾多堂」同「交叉咗幾多堂」。
   ⚠ 用嚟答一個好實際嘅問題：條規矩派緊嘅嘢，係咪真係每堂都派？
   交叉多過做完，即係條規矩估錯咗——嗰件嘢唔應該硬派，應該用一次性任務。
   同 hwRenameItem 一樣，只數尾段完全等於個名嗰啲，唔准用 indexOf。 */
function hwItemStat(name){
  ensureHw();
  const tail = '::' + String(name || '');
  if(tail.length <= 2) return {done:0, skip:0};
  const cnt = function(bag, needTruthy){
    let n = 0;
    Object.keys(bag || {}).forEach(function(k){
      if(k.length <= tail.length) return;
      if(k.slice(-tail.length) !== tail) return;
      if(needTruthy && !bag[k]) return;
      n++;
    });
    return n;
  };
  return {done:cnt(state.ai.hwDone, true), skip:cnt(state.ai.hwSkip, false)};
}
function hwRenameItem(oldName, newName){
  if(!oldName || !newName || oldName === newName) return 0;
  ensureHw();
  let n = 0;
  [state.ai.hwDone, state.ai.hwSkip].forEach(function(bag){
    if(!bag || typeof bag !== 'object') return;
    const tailOld = '::' + oldName;
    Object.keys(bag).forEach(function(k){
      if(k.length <= tailOld.length) return;
      if(k.slice(-tailOld.length) !== tailOld) return;
      const nk = k.slice(0, k.length - tailOld.length) + '::' + newName;
      if(Object.prototype.hasOwnProperty.call(bag, nk)) return;   /* 唔覆蓋 */
      bag[nk] = bag[k]; delete bag[k]; n++;
    });
  });
  return n;
}

/* 分清「上堂嘅時段」同「做功課嘅時段」。
   點解一定要分：爸爸自己喺行事曆加一格「做中文功課」，如果當咗佢係一堂中文，
   就會再派多一份中文功課出嚟，越排越多，張清單就廢咗。
   兩重判斷：① 個項目有冇明確剔咗「做功課時段」；② 名入面有冇做功課嘅字眼。 */
const HW_SLOT_WORDS = /(功課|練習|溫習|温習|複習|預習|做卷|工作紙|特訓|補充)/;
function isHwSlot(ev){
  if(!ev) return false;
  if(ev.hwSlot === true) return true;
  if(ev.hwSlot === false) return false;      /* 爸爸明確話咗「呢個真係一堂」 */
  if(ev.hwFor) return true;
  return HW_SLOT_WORDS.test(String(ev.title||''));
}
/* 搵返一件功課排咗喺邊個時段做 */
/* 一份功課可以排唔止一格。做唔完想第二日繼續做埋嗰陣就用得着。
   全部都掛住同一個 hwFor，所以邊格都認得返係邊份功課。

   ⚠️ 舊 bug（已修）：hwFor 對唔到嗰陣會跌落「靠個名夾」嗰條後備路，
   而嗰條路以前係冇時間範圍、亦都唔理人哋認咗主未。結果：8 月 1 號嗰堂派嘅
   「學而思數學速算工作紙」排咗五格（8 月 5 至 7 號）做完撳咗「做完啦」之後，
   8 月 8 號上堂派返一份全新嘅同名工作紙，佢個 key 係新嘅、冇任何一格夾到，
   於是靠個名一次過撈返晒舊嗰五格，畫面就變成「新功課已經排咗五節、仲褪過期」。
   再撳「更新時間表」會搶咗舊格改寫佢個 hwFor，撳「唔排」會刪走已經做完嘅記錄。
   而家後備路加咗兩重閘：① 已經寫住 hwFor 嘅格係人哋嘅，唔准靠個名搶；
   ② 唔准撈早過「派呢份功課嗰堂」嘅格——8 號派嘅嘢冇可能 5 號做咗。
   刻意唔加上限（唔查死線），因為過咗死線仲喺度做嘅格要繼續睇得到，見第 79 條嘅褪期設計。 */
function hwSlotsOf(key, label, o){
  const evs = state.events || [];
  const byKey = evs.filter(function(e){ return e.hwFor === key; });
  if(byKey.length) return byKey.sort(function(a,b){ return a.start.localeCompare(b.start); });
  /* 後備路：靠個名夾。俾未有 hwFor 嘅舊資料、同埋爸爸自己喺行事曆打嘅「做功課：X」用。 */
  const from = (o && o.src === 'class') ? (o.classDate || '') : '';
  return evs.filter(function(e){
      if(!isHwSlot(e)) return false;
      if(e.hwFor) return false;                                   /* 認咗主，唔准搶 */
      if(String(e.title||'').indexOf(label) < 0) return false;
      if(from && String(e.start||'').slice(0,10) < from) return false;  /* 早過派功課嗰堂 */
      return true;
    }).sort(function(a,b){ return a.start.localeCompare(b.start); });
}
function hwSlotOf(key, label, o){
  return hwSlotsOf(key, label, o)[0] || null;
}
function daysAgo(iso){ if(!iso) return 999;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000); }

/* ---------- 死線點計 ----------
   兩個家族，每個配一個日數：
     · before ＝ 下一堂之前 N 日（N=0 就係下一堂當日、上堂之前）
     · after  ＝ 呢一堂之後 N 日
     · none   ＝ 唔跟進

   ⚠ 舊資料淨係得一個字，冇日數：next／sameday／week。要喺讀嘅時候譯返：
     next → before 1　·　sameday → before 0　·　week → after 7（同舊行為一模一樣）。
   特登唔喺 ensureHw() 度改寫 state：一改咗就冇得返轉頭，而且兩部機新舊版本
   夾埋嗰陣會互相覆蓋。譯喺讀嗰刻做，state 入面新舊兩種格式都收得。
   （寫入嗰邊——renderHwRules 個 onchange——一郁到就會升級做新格式，見嗰度嘅註解。） */
function dueMode(rule){
  const d = (rule && rule.due) || 'next';
  if(d === 'none')    return {fam:'none',   n:0};
  if(d === 'next')    return {fam:'before', n:1};
  if(d === 'sameday') return {fam:'before', n:0};
  if(d === 'week')    return {fam:'after',  n:7};
  const fam = (d === 'after') ? 'after' : 'before';
  let n = parseInt(rule && rule.dueN, 10);
  if(!isFinite(n)) n = (fam === 'after') ? 7 : 1;   /* 有家族冇日數＝舊檔升咗一半，補返個合理值 */
  return {fam:fam, n:Math.max(0, Math.min(60, n))};
}
/* 講返俾人聽呢條規矩係咩意思。畫面同 AI context 都行呢一句，唔好各自砌。 */
function dueDesc(rule){
  const m = dueMode(rule);
  if(m.fam === 'none') return '唔使跟進';
  if(m.fam === 'before') return (m.n === 0) ? '下一堂當日，上堂之前' : ('下一堂之前 ' + m.n + ' 日');
  return '呢一堂之後 ' + m.n + ' 日';
}
/* 一份功課嘅死線。**只此一家**——homeworkBoard() 同「⚙ 規矩」嗰個即時預覽
   都行呢一個 function。兩份實作一定會走樣，走樣咗畫面就會自打嘴巴。

   ⚠ 舊版 week 有一條隱藏規矩：「下一堂早過死線就扯早到下一堂前一日」。
   我拆咗佢，理由係而家兩個家族係爸爸明揀嘅——揀咗「呢一堂之後 14 日」
   就係真係想要 14 日（例如跨幾堂嘅大功課），系統唔應該自己second-guess，
   而嗰條隱藏規矩正正就係「下堂 09-05 但死線 09-01」嗰個怪畫面嘅來源。
   想要「死線跟住下一堂行」嘅，而家有 before 家族可以直接揀。
   （呢個係我改嘅設計決定，唔係原本行為。想要返舊 clamp 就喺呢度加返一句
     if(m.fam==='after' && nextCls && nextCls < due) due = nextCls 減一日。） */
function hwDueOf(rule, d0, nextCls){
  const m = dueMode(rule);
  if(m.fam === 'none') return '';
  let due;
  if(m.fam === 'before'){
    due = nextCls
      ? fmtDate(new Date(new Date(nextCls).getTime() - m.n*86400000))
      /* 未排下一堂：當佢係一星期一堂頂住先。舊版 next 係 d0+6、sameday 係 d0+7，
         同 d0 + (7 − N) 完全一樣，所以呢條式冇改到舊行為。 */
      : fmtDate(new Date(new Date(d0).getTime() + (7 - m.n)*86400000));
  }else{
    due = fmtDate(new Date(new Date(d0).getTime() + m.n*86400000));
  }
  if(due < d0) due = d0;                          /* 死線點都唔可以早過上堂嗰日 */
  return due;
}

/* 一次過計晒成塊板：未做完、啱啱做完、交叉咗。
   三個來源共用同一個 item 結構，所以畫面同 AI context 都唔使分開處理。 */
function homeworkBoard(){
  ensureHw();
  const nw = nowStr(), today = fmtDate(new Date());
  const evs = state.events || [];
  const limS = fmtDate(new Date(Date.now() - HW_LOOKBACK_DAYS*86400000)) + 'T00:00';
  const pending = [], done = [], skipped = [];

  /* ── 來源一：補習班功課（由行事曆嘅堂自動生成，預設就係有功課）── */
  (state.ai.hwRules||[]).forEach(function(rule){
    if(rule.on === false || rule.retired || !rule.items || !rule.items.length) return;
    if(rule.due === 'none') return;
    const days = lessonDays(rule);                 /* 一日當一堂，已經去咗重複 */
    days.forEach(function(ev, idx){
      const d0 = ev.start.slice(0,10);
      /* 修正：顯示嗰邊（past）係用「日期 <= 今日」，但呢度舊寫法用緊「開始時間 <= 而家」。
         結果今朝 08:49 睇 09:30 嗰堂：上面列咗佢做「已經上咗嘅堂」，下面又話「未產生功課」，
         於是家長只揀到上一堂嗰份，時段就掛咗落錯嘅堂度。兩邊一律改用日期比較——
         今日有堂，今朝就見到嗰份功課，排得到時間。真係甩咗堂就撳「今次冇呢份」。 */
      if(d0 > today || d0 < limS.slice(0,10)) return;
      if(state.ai.hwSince && d0 < state.ai.hwSince) return; /* 「由呢日開始計」之前嘅唔理 */
      /* 下一堂：所有模式都要計。
         舊版淨係喺 due==='next' 嗰度計，所以大提琴、鋼琴（week 模式）
         永遠顯示「未排下一堂」，明明八月排晒堂都係咁。 */
      const nxtEv = days.filter(function(x){ return x.start.slice(0,10) > d0; })[0];
      let nextCls = nxtEv ? nxtEv.start.slice(0,10) : '';
      if(!nextCls && rule.nextManual && rule.nextManual > d0) nextCls = rule.nextManual;
      /* 死線一律由 hwDueOf() 出，呢度唔准再有第二份計法。 */
      const _dm = dueMode(rule);
      const due = hwDueOf(rule, d0, nextCls);
      rule.items.forEach(function(it){
        const need = Math.max(1, parseInt(it.times,10) || 1);
        const k = hwKey(ev.id, it.name);
        const o = {key:k, src:'class', label:it.name, need:need, done:hwDoneN(k), due:due,
                   /* 因果鏈要講得出「點解係嗰日」，所以連計法一齊帶落去。
                      唔帶嘅話畫面就要自己再判斷一次＝第二份實作。 */
                   dueFam:_dm.fam, dueN:_dm.n,
                   /* ruleId：收檔嗰陣要數返呢個班仲有幾多份未做完，靠個名比對唔可靠 */
                   ruleId:rule.id,
                   fromClass:ev.title, ruleName:rule.name||rule.match, classDate:d0, nextClass:nextCls,
                   sub:d0 + '　' + ev.title, doneAt:hwDoneAt(k)};
        /* 有指定「上堂前幾多分鐘」就計返個建議時間出嚟，等排時間表嗰陣自動填好 */
        const pm = parseInt(rule.preMin,10) || 0;
        if(pm > 0 && nxtEv){
          const t0 = minutes(nxtEv.start.slice(11)) - pm;
          if(t0 >= 0) o.preAt = nxtEv.start.slice(0,10) + 'T' + hhmm(t0);
        }
        o.overdue = !!(due && today > due);
        if(state.ai.hwSkip[k]) skipped.push(o);
        else if(o.done >= need){ if(daysAgo(o.doneAt) <= HW_FADE_DAYS) done.push(o); }
        else pending.push(o);
      });
    });
  });

  /* ── 來源二／三：爸爸加嘅練習、實體工作紙 ── */
  (state.ai.hwTasks||[]).forEach(function(t){
    const need = Math.max(1, parseInt(t.times,10)||1);
    const nm = String(t.title||'').trim() || (t.kind==='sheet' ? '工作紙 #'+t.sheetNo : '練習');
    const o = {key:'task::'+t.id, src:(t.kind==='sheet'?'sheet':'parent'), taskId:t.id,
               label:(t.who ? t.who + '　' : '') + nm,
               need:need, done:Math.max(0,parseInt(t.done,10)||0), due:t.due||'',
               sub:(t.kind==='sheet' ? '風琴 folder 第 '+t.sheetNo+' 格' : '爸爸加嘅練習')
                   + '　·　' + (t.at? t.at.slice(0,10) : ''),
               doneAt:t.doneAt||''};
    o.overdue = !!(o.due && today > o.due);
    if(o.done >= need){ if(daysAgo(o.doneAt) <= HW_FADE_DAYS) done.push(o); }
    else pending.push(o);
  });

  const rank = {class:0, parent:1, sheet:2};
  pending.sort(function(a,b){
    if(a.overdue !== b.overdue) return a.overdue ? -1 : 1;         /* 過咗期擺最前 */
    if((a.due||'9') !== (b.due||'9')) return (a.due||'9') < (b.due||'9') ? -1 : 1;
    return rank[a.src] - rank[b.src];
  });
  done.sort(function(a,b){ return String(b.doneAt).localeCompare(String(a.doneAt)); });
  return {pending:pending, done:done, skipped:skipped};
}

/* ctxText 用嘅：淨係要未做完嗰批 */
function pendingHomework(){ return homeworkBoard().pending; }
/* ⚠️ 舊 bug（已修）：呢個 function 住喺呢個 IIFE 入面，而 Charlotte 排時間表
   嗰段 code 喺頂層——即係佢由頭到尾攞唔到，而我仲用 try{}catch 包住，
   於是變成「靜靜雞出一張空清單」，畫面上完全睇唔出有嘢壞咗。
   （交接檔第一號地雷，今次係我自己踩中。）
   跟返 window.toast／window.ttsSpeak 嗰個現成做法，明明白白出返去。 */
window.pendingHomework = pendingHomework;
window.hwOpenKidSlot = function(o){        /* 功課卡撳「排時間」→ 開返佢個排程視窗 */
  try{ if(typeof kidOpenForHw === 'function') kidOpenForHw(o); }catch(e){ console.warn('kidOpenForHw', e); }
};

/* 一份功課撳到「做完」嗰刻，點下佢啲做功課時段仲有咩手尾。

   ⚠️ 兩個「做完」係兩件事，唔准撈埋一齊，呢個界線一定要守住：
   · 功課板嘅「✓ 做完喇」＝ 呢份功課整體完成咗。一份功課得一個掣。
   · 行事曆嘅「✓ 確認做咗」＝ 嗰段時間佢真係有坐低做過嘢，做一兩題都算數。
     呢個係爸爸每日行一次行事曆、對得返先撳落去嘅事實紀錄，對唔返佢會改。
   所以撳咗前者，唔可以自動幫後者填。試過寫成「做完就自動將過咗嘅格打做咗」，
   噉會喺爸爸故意留低冇撳嗰啲格上面蓋一個假紀錄落去，本日誌就信唔過。
   呢度改為淨係數，一個字都唔寫入行事曆，數完喺 toast 話返俾佢知，由佢自己決定。 */
function hwSlotTally(o){
  const nw = nowStr();
  let pastOpen = 0, future = 0;
  hwSlotsOf(o.key, o.label, o).forEach(function(e){
    if(String(e.start||'') > nw) future++;
    else if(!e.done) pastOpen++;
  });
  return {pastOpen:pastOpen, future:future};
}

/* 打卡。class 來源寫入 hwDone，task 來源寫返落張 task 度。 */
function hwTick(o, delta){
  ensureHw();
  const need = Math.max(1, parseInt(o.need,10) || 1);
  let now = 0;
  if(o.src === 'class'){
    now = Math.max(0, o.done + delta);
    hwSetDone(o.key, now);
  }else{
    const t = (state.ai.hwTasks||[]).filter(function(x){ return x.id === o.taskId; })[0];
    if(!t) return;
    t.done = Math.max(0, (parseInt(t.done,10)||0) + delta);
    t.doneAt = t.done >= Math.max(1,parseInt(t.times,10)||1) ? nowISO() : '';
    now = t.done;
  }
  const fin = now >= need;
  save(); renderHw(); try{ renderCal(); }catch(e){}
  if(fin){
    const r = hwSlotTally(o);
    const bits = [];
    if(r.pastOpen) bits.push('行事曆仲有 ' + r.pastOpen + ' 格未撳「確認做咗」');
    if(r.future)   bits.push('仲有 ' + r.future + ' 格排咗喺將來，唔使就去撳「✕ 唔排」');
    if(bits.length) toast(bits.join('　·　'));
  }
}
function hwSkipToggle(o){
  ensureHw();
  if(o.src === 'class'){
    if(state.ai.hwSkip[o.key]) delete state.ai.hwSkip[o.key];
    else state.ai.hwSkip[o.key] = 1;
  }else{
    state.ai.hwTasks = (state.ai.hwTasks||[]).filter(function(x){ return x.id !== o.taskId; });
  }
  save(); renderHw();
}

let hwFilter = 'all';

/* 建立／改動一件功課嘅「做功課時段」。
   呢個係同 timetable 即時同步嘅位：喺功課卡度改時間，行事曆嗰邊即刻郁。 */
/* 一格「做功課」時段有幾長（分鐘）。冇設過、或者個數唔合理（負數、跨夜、
   成日咁長）就當返預設 30 分鐘。 */
function hwDurOf(ev){
  if(!ev || !ev.endOverride || !ev.start || ev.start.length < 16) return 30;
  const d = minutes(ev.endOverride) - minutes(ev.start.slice(11));
  return (d > 0 && d <= 600) ? d : 30;
}
function hwSchedule(o, dateStr, timeStr, mode, durMin){
  /* mode: 'new' = 另外加多一格（做唔完，第二日繼續）
           一個 event id  = 指定郁邊一格
           唔填          = 郁最早嗰格（舊行為，改期／向後褪就係用呢個）
     durMin: 唔填就沿用原本嗰格嘅時長，新格預設 30 分鐘 */
  const all = hwSlotsOf(o.key, o.label, o);
  let ex = (mode === 'new') ? null
         : (mode ? all.filter(function(x){ return x.id === mode; })[0] : all[0]);
  const start = dateStr + 'T' + (timeStr || '20:00');
  /* 做功課格一律填返完結時間。
     唔填嘅話，行事曆會用「下一件事嘅開始時間」推算，就會變成
     「15:00 → 19:30（未定完結時間）」，睇落好似要做四個半鐘。

     ⚠️ 舊 bug（已修）：以前係 ex.endOverride = ex.endOverride || endS，
     即係更新開始時間嗰陣，個舊完結時間原封不動咁留低 ——
     20:00→20:30 嘅一格改去 21:00，就變成「21:00 → 20:30」，完結早過開始。
     而家改成：保留返嗰格原本嘅「時長」，跟住新嘅開始時間重新計完結時間。 */
  const dur = (durMin > 0 && durMin <= 600) ? Math.round(durMin) : hwDurOf(ex);
  const endS = endHHMM(minutes(start.slice(11)) + dur);
  /* 安全網：撞啱郁到一格已經認咗第二份功課嘅時段，唔准搶佢過嚟改寫，
     改為另開一格。冇咗呢句，兩份同名功課會互相偷對方嘅歷史。 */
  if(ex && ex.hwFor && ex.hwFor !== o.key) ex = null;
  if(ex){
    /* 褪期計數：同一格由一日搬去另一日先算一次，同日改鐘數唔算。
       點解要記：一件功課俾人一路向後褪，每次望落都好合理，但褪到第四第五次
       其實已經係「做唔到」而唔係「未夠時間」。冇個數字擺喺眼前，就永遠唔會停低做決定。 */
    if(ex.start && ex.start.slice(0,10) !== dateStr){
      ex.hwPush = (parseInt(ex.hwPush,10) || 0) + 1;
    }
    ex.start = start;
    ex.endOverride = endS;          /* 一定要跟返新嘅開始時間重新計，見上面 */
    ex.hwFor = o.key;
    ex.hwSlot = true;
    if(start > nowStr()){ ex.planned = true; ex.done = false; }
  }else{
    state.events.push({id:uid(), title:'做功課：'+o.label, start:start, endOverride:endS,
      sop:'', color:'amber', templateId:null, planned:start>nowStr(), done:false,
      hwSlot:true, hwFor:o.key});
  }
  save(); try{ renderCal(); }catch(e){}
  renderHw();
}
function hwUnschedule(o, evId){
  const all = hwSlotsOf(o.key, o.label, o);
  const ex = evId ? all.filter(function(x){ return x.id === evId; })[0] : all[0];
  if(!ex) return;
  /* 安全網：唔准刪一格已經認咗第二份功課嘅時段。 */
  if(ex.hwFor && ex.hwFor !== o.key){ toast('呢格係第二份功課嘅時段，唔會喺呢度刪。'); return; }
  state.events = state.events.filter(function(x){ return x.id !== ex.id; });
  save(); try{ renderCal(); }catch(e){}
  renderHw();
}

function hwCard(o, finished){
  const guest = document.body.classList.contains('readonly');
  const d = document.createElement('div');
  d.className = 'hwCard' + (finished ? ' fin' : (o.overdue ? ' over' : ''));
  /* 「📋 我要做嘅嘢」呢一版係佢每日睇嘅——份份功課名都要讀得出。
     ⚠ 要 append 落 .hwBar（下面），唔可以直接掟落張卡度，
       唔係會覆蓋咗下面幾行 d.innerHTML。 */
  const spk = mkSpkBtn(function(){
    return String(o.label || '') +
           (o.overdue ? '。呢份過咗期喇。' : (o.due ? '。' + o.due + ' 之前要做完。' : ''));
  }, o.label, 'uSpkS');
  const tag = o.src==='class' ? '<span class="hwSrc">📖 補習班</span>'
            : o.src==='sheet' ? '<span class="hwSrc w">🗂 工作紙</span>'
            :                   '<span class="hwSrc p">✍️ 爸爸</span>';

  /* 因果鏈：點解會有呢份功課、點解死線係嗰日 */
  let chain = '';
  if(o.src === 'class'){
    /* ⚠ 舊版呢度寫死咗「（前一日）」，唔理實際係邊種計法。
       結果「上堂之後 7 日內」嗰啲班（鋼琴、大提琴）會出
       「下堂 2026-09-05，所以要 2026-09-01（前一日）之前做完」——
       09-01 根本唔係 09-05 嘅前一日。個 app 對住佢講咗一句唔啱嘅嘢，
       正正撞正北極星第二條。而家一律跟 dueFam／dueN 出返句對得返嘅。 */
    let tail;
    if(o.dueFam === 'after'){
      tail = ' <span class="hwArr">➜</span> 呢張規矩係「呢一堂之後 <b>' + o.dueN + '</b> 日內」，' +
             '所以要 <b>' + o.due + '</b> 之前做完' +
             (o.nextClass ? '（下堂 ' + o.nextClass + '，唔影響呢條死線）' : '（下堂未排）');
    }else if(o.nextClass){
      tail = ' <span class="hwArr">➜</span> 下堂 <b>' + o.nextClass + '</b>，' +
             (o.dueN === 0
               ? '要當日上堂之前做完（<b>' + o.due + '</b>）'
               : '所以要 <b>' + o.due + '</b>（前 ' + o.dueN + ' 日）之前做完');
    }else{
      tail = ' <span class="hwArr">➜</span> 未排下一堂，暫時當 <b>' + o.due + '</b> 之前做完';
    }
    chain = '<div class="hwChain">' +
      '<b>' + esc(o.classDate) + '</b> 上咗「' + esc(o.fromClass) + '」' +
      ' <span class="hwArr">➜</span> 派咗呢份功課' + tail +
      '</div>';
  }
  const dueTxt = finished
    ? '做完咗　·　' + (o.doneAt ? fmtStamp(o.doneAt) : '')
    : (o.due ? (o.overdue ? '⚠ 死線 ' + o.due + ' 已經過咗' : '死線 ' + o.due) : '冇死線');

  /* 褪期資訊列。
     設計立場：向後褪係用戶嘅彈性，個 app 唔會攔、唔會催、唔會叫佢停。
     呢一行淨係做一件事——將「褪咗幾多次」同「你仲有幾多日空間」擺埋一齊，
     等佢褪嘅時候有數睇。唯一會出紅色嘅，係嗰個真係會失去資料嘅時限
     （上堂之後 21 日，過咗就算未做都會由清單度消失），因為嗰個唔提就冇得補救。 */
  let pushTxt = '';
  if(!finished){
    const _sl = hwSlotOf(o.key, o.label, o);
    const _p  = _sl ? (parseInt(_sl.hwPush,10) || 0) : 0;
    if(_p >= 2){
      const _today = fmtDate(new Date());
      const _gap = function(a, b){
        return Math.round((new Date(b+'T00:00') - new Date(a+'T00:00')) / 86400000);
      };
      const bits = ['⏭ 褪咗 ' + _p + ' 次'];
      if(o.due){
        const g = _gap(_today, o.due);
        bits.push(g > 0  ? ('褪得到 ' + o.due + '（死線，仲有 ' + g + ' 日）')
                : g === 0 ? ('死線就係今日')
                :           ('死線 ' + o.due + ' 過咗 ' + (-g) + ' 日，照褪冇問題'));
      }
      let hard = false;
      if(o.src === 'class' && o.classDate){
        const gone = fmtDate(new Date(new Date(o.classDate+'T00:00').getTime() + 21*86400000));
        const g2 = _gap(_today, gone);
        if(g2 <= 7){
          hard = true;
          bits.push('⚠ ' + gone + ' 之後會由清單度消失（仲有 ' + g2 + ' 日）');
        }
      }
      pushTxt = '<div class="hwPush' + (hard ? ' hard' : '') + '">' + esc(bits.join('　·　')) + '</div>';
    }
  }

  d.innerHTML = '<div class="t">' + tag + esc(o.label) +
      (o.need>1 ? ' <span style="color:var(--muted);font-weight:400">（'+o.done+'／'+o.need+' 轉）</span>' : '') +
    '</div><div class="s">' + (o.src==='class' ? '' : esc(o.sub) + '　·　') + dueTxt + '</div>' + pushTxt + chain +
    (o.need>1 ? '<div class="hwProg"><i style="width:'+Math.round(o.done/o.need*100)+'%"></i></div>' : '');

  /* 排咗喺邊個時段做。一份功課可以有幾格（做唔完第二日繼續）。 */
  if(!finished){
    const slots = hwSlotsOf(o.key, o.label, o);
    if(guest){
      const sl = document.createElement('div');
      sl.className = 'hwSlot' + (slots.length ? ' on' : '');
      const txt = document.createElement('span');
      txt.style.flex = '1';
      txt.innerHTML = slots.length
        ? '🗓 排咗 ' + slots.map(function(s){
            return '<b>' + s.start.slice(0,10) + ' ' + s.start.slice(11) + '</b>';
          }).join('　同　') + ' 做'
        : '🗓 未排時間';
      sl.appendChild(txt);
      /* 佢喺呢度見到張功課清單，但排時間要走去第二度自己打返個名——
         所以直接喺張卡度俾佢排。 */
      const go = document.createElement('button');
      go.type = 'button'; go.className = 'hwGo';
      go.textContent = slots.length ? '＋ 再排一節' : '🗓 排時間';
      go.onclick = function(e){
        e.stopPropagation();
        try{ hide('aiModal'); }catch(_e){}
        if(typeof window.hwOpenKidSlot === 'function') window.hwOpenKidSlot(o);
      };
      sl.appendChild(go);
      d.appendChild(sl);
    }else{
      const mkRow = function(slot, idx){
        const sl = document.createElement('div');
        sl.className = 'hwSlot' + (slot ? ' on' : '');
        const dv = slot ? slot.start.slice(0,10)
                        : (o.preAt ? o.preAt.slice(0,10) : (o.due || fmtDate(new Date())));
        const tv = slot ? slot.start.slice(11)
                        : (o.preAt ? o.preAt.slice(11) : '20:00');
        const lead = !slot ? '未排時間 —— 排落'
                   : (slots.length > 1 ? ('第 ' + (idx+1) + ' 節排咗喺') : '排咗喺');
        /* 做幾耐：以前淨係得開始時間，完結時間喺後台死做 30 分鐘，
           想改就要走去行事曆度開嗰格。而家喺呢度直接填得。 */
        const mv = slot ? hwDurOf(slot) : 30;
        sl.innerHTML = '<span>🗓 ' + lead + '</span>' +
          '<input type="date" class="hwD" value="' + dv + '"><input type="time" class="hwT" value="' + tv + '">' +
          '<span class="hwDur">做 <input type="number" class="hwM" min="5" max="600" step="5" value="' + mv + '"> 分鐘</span>';
        const go = document.createElement('button');
        go.className = 'btn'; go.style.cssText = 'padding:3px 10px;font-size:12px';
        go.textContent = slot ? '↻ 更新時間表' : '📅 排落時間表';
        go.onclick = ()=>{
          const dI = sl.querySelector('.hwD'), tI = sl.querySelector('.hwT'), mI = sl.querySelector('.hwM');
          const md = Math.min(600, Math.max(5, parseInt(mI && mI.value, 10) || 30));
          hwSchedule(o, dI.value, tI.value, slot ? slot.id : null, md);
          toast((slot ? '時間表已經更新：' : '排咗落時間表：') +
                tI.value + ' → ' + endHHMM(minutes(tI.value) + md));
        };
        sl.appendChild(go);
        if(slot){
          const rm = document.createElement('button');
          rm.className = 'btn'; rm.style.cssText = 'padding:3px 10px;font-size:12px';
          rm.textContent = '✕ 唔排';
          rm.onclick = ()=>{ hwUnschedule(o, slot.id); toast('已經由時間表拎走'); };
          sl.appendChild(rm);
        }
        return sl;
      };
      if(!slots.length){
        d.appendChild(mkRow(null, 0));
      }else{
        slots.forEach(function(s, i){ d.appendChild(mkRow(s, i)); });
        /* 做唔完想第二日繼續：加多一格，唔會郁到已經排好嗰格 */
        const add = document.createElement('div');
        add.className = 'hwSlot';
        const ab = document.createElement('button');
        ab.className = 'btn'; ab.style.cssText = 'padding:3px 10px;font-size:12px';
        ab.textContent = '➕ 加多一節做埋佢';
        ab.onclick = ()=>{
          const last = slots[slots.length-1];
          const nd = fmtDate(new Date(new Date(last.start.slice(0,10)+'T00:00').getTime() + 86400000));
          hwSchedule(o, nd, last.start.slice(11), 'new', hwDurOf(last));
          toast('加咗第 ' + (slots.length+1) + ' 節，日子時間可以喺上面改');
        };
        add.appendChild(ab);
        d.appendChild(add);
      }
    }
  }

  const bar = document.createElement('div'); bar.className = 'hwBar';
  bar.appendChild(spk);
  if(!finished){
    const b1 = document.createElement('button');
    b1.className = 'btn primary';
    b1.textContent = o.need>1 ? '✓ 做咗一轉' : '✓ 做完喇';
    b1.onclick = ()=> hwTick(o, 1);
    bar.appendChild(b1);
    if(o.done > 0){
      const b2 = document.createElement('button'); b2.className='btn';
      b2.textContent='↩ 撳錯'; b2.onclick = ()=> hwTick(o, -1); bar.appendChild(b2);
    }
    const b3 = document.createElement('button'); b3.className='btn';
    b3.textContent = o.src==='class' ? '✕ 今次冇呢份功課' : '✕ 刪走';
    b3.onclick = ()=> hwSkipToggle(o);
    bar.appendChild(b3);
  }else{
    const b4 = document.createElement('button'); b4.className='btn';
    b4.textContent='↩ 未做完'; b4.onclick = ()=> hwTick(o, -1); bar.appendChild(b4);
  }
  d.appendChild(bar);
  return d;
}

function renderHw(){
  ensureHw();
  /* 訪客模式：Charlotte 睇得到自己張清單（改唔到，撳掣嘅 CSS 已經收埋）。
     呢個就係佢唔使成日問「我做咩好」嘅答案——佢自己望得到。 */
  const guest = document.body.classList.contains('readonly');
  const tab = document.getElementById('tabHw');
  if(tab) tab.textContent = guest ? '📋 我要做嘅嘢' : '📚 課後功課';
  const intro = $('hwIntro');
  if(intro) intro.innerHTML = guest
    ? 'Charlotte，呢度係你而家仲未做完嘅嘢。做完一件就同爸爸講，佢會幫你剔走。唔知由邊件開始？揀最上面嗰件，嗰件係最快到期㗎。'
    : '上完堂 <b>預設就係有功課</b>。行事曆一出現嗰堂，跟進項目自動彈落「未做完」，唔使你打。真係冇功課嗰次，撳嗰件嘢右邊嘅 ✕ 交叉走佢就得。做完嘅嘢會喺「啱啱做完」度留 7 日然後自動淡出，唔會塞住個畫面。';
  const b = homeworkBoard();
  const keep = function(x){ return hwFilter==='all' || x.src===hwFilter; };
  const pend = b.pending.filter(keep), fin = b.done.filter(keep);

  const over = b.pending.filter(function(x){ return x.overdue; }).length;
  $('hwStat').innerHTML =
    '<span><b>' + b.pending.length + '</b> 件未做完</span>' +
    '<span>過咗期 <b style="color:var(--overdue)">' + over + '</b></span>' +
    '<span>7 日內做完 <b style="color:var(--accent)">' + b.done.length + '</b></span>' +
    '<span>交叉咗 <b>' + b.skipped.length + '</b></span>';

  const pe = $('hwPending'); pe.innerHTML = '';
  if(!(state.ai.hwRules||[]).length && !(state.ai.hwTasks||[]).length){
    pe.innerHTML = '<p class="subnote">仲未有規矩。打開下面「⚙ 規矩」撳「⚡ 一鍵載入常見班別規矩」開始。</p>';
  }else if(!pend.length){
    pe.innerHTML = '<p class="subnote">✅ 呢個分類冇嘢未做完。</p>';
  }else pend.forEach(function(o){ pe.appendChild(hwCard(o,false)); });

  const de = $('hwDone'); de.innerHTML = '';
  $('hwDoneN').textContent = '　' + fin.length + ' 件';
  if(!fin.length) de.innerHTML = '<p class="subnote">（7 日內冇做完嘅嘢。再舊嘅會自動淡出，唔會塞住個畫面。）</p>';
  else fin.forEach(function(o){ de.appendChild(hwCard(o,true)); });

  const se = $('hwSkip'); se.innerHTML = '';
  $('hwSkipN').textContent = '　' + b.skipped.length + ' 件';
  if(!b.skipped.length) se.innerHTML = '<p class="subnote">（冇交叉咗嘅嘢）</p>';
  else b.skipped.forEach(function(o){
    const d = document.createElement('div'); d.className='hwCard fin';
    d.innerHTML = '<div class="t">' + esc(o.label) + '</div><div class="s">' + esc(o.sub) + '</div>';
    const bar=document.createElement('div'); bar.className='hwBar';
    const bk=document.createElement('button'); bk.className='btn'; bk.textContent='↩ 放返出嚟';
    bk.onclick = ()=> hwSkipToggle(o); bar.appendChild(bk); d.appendChild(bar);
    se.appendChild(d);
  });

  /* 風琴 folder：一格一個掣。灰＝未派，橙＝派咗未做完，綠＝做完 */
  const sh = $('hwSheets');
  if(sh){
    sh.innerHTML = '';
    for(let n=1; n<=HW_SHEET_MAX; n++){
      const t = (state.ai.hwTasks||[]).filter(function(x){ return x.kind==='sheet' && +x.sheetNo===n; })[0];
      const fin2 = t && (parseInt(t.done,10)||0) >= Math.max(1,parseInt(t.times,10)||1);
      const bt = document.createElement('button');
      bt.textContent = n;
      bt.className = t ? (fin2 ? 'fin' : 'act') : '';
      bt.title = t ? ((t.who? t.who+'　':'') + (t.title||('工作紙 #'+n)) +
                      (fin2 ? '（做完咗）' : '（派咗未做完）') + '　·　撳一下收返；上面打咗名就係改名')
                   : '撳一下派呢格俾佢做';
      bt.onclick = ()=>{
        ensureHw();
        const nm  = ($('hwSheetName') && $('hwSheetName').value.trim()) || '';
        const who = ($('hwSheetWho')  && $('hwSheetWho').value)  || 'Charlotte';
        if(t){
          if(nm){ t.title = nm; t.who = who; toast('改咗做「'+nm+'」'); }   /* 有打名＝改名 */
          else  { state.ai.hwTasks = state.ai.hwTasks.filter(function(x){ return !(x.kind==='sheet' && +x.sheetNo===n); }); }
        }else{
          state.ai.hwTasks.push({id:uid(), kind:'sheet', sheetNo:n, title:(nm || '工作紙 #'+n), who:who,
                                 times:1, done:0, due:'', at:nowISO(), doneAt:''});
          if($('hwSheetName')) $('hwSheetName').value = '';
        }
        save(); renderHw(); try{ renderCal(); }catch(e){}
      };
      sh.appendChild(bt);
    }
  }

  try{ renderHwCourses(); }catch(e){ console.warn('班別總覽出錯', e); }
  try{ renderHwRules();   }catch(e){ console.warn('規矩列表出錯', e); }
}

/* ============ 組合拳（一堂唔止一格）============
   上一次中文堂實際上係三格：婆婆帶去 14:20、上堂 14:30、婆婆帶返 15:30。
   續排新堂嘅時候，三格都要一齊出，唔係淨係出中間嗰格。
   bundle 記住每格相對「正堂開始時間」嘅偏移（分鐘）同時長，所以改時間都跟得住。

   要唔要將功課／預習都放埋入組合拳？我建議唔好。
   接送係綁死喺堂前堂後嘅，偏移固定；功課係要睇邊日夠鐘、精神好唔好先排，
   夾硬綁一個固定偏移，等於每次都要你手動搬。功課交返俾下面「一鍵排」處理好啲。 */

/* 由最近一堂反推組合拳。
   判斷準則係「時間貼住」，唔係「附近」：
   前一格嘅完結時間 = 正堂開始時間，或者後一格嘅開始時間 = 正堂完結時間，咁先算配套。
   用「前後一個鐘」做窗口會連「自由休息」「自由活動」呢啲填充格都掃埋入嚟，
   續排嘅時候就會多咗幾格唔等使嘅嘢。貼住先係接送嘅特徵。 */
function detectBundle(rule){
  const days = lessonDays(rule);
  if(!days.length) return [];
  const main = days[days.length-1];
  const d0 = main.start.slice(0,10);
  const mainMin = minutes(main.start.slice(11));
  const mainEnd = main.endOverride ? minutes(main.endOverride) : mainMin + 60;
  const sameDay = (state.events||[]).filter(function(e){
    return e.id !== main.id && e.start.slice(0,10) === d0 && !isHwSlot(e) && e.endOverride;
  });
  const endOf = function(e){ return minutes(e.endOverride); };
  /* 除咗要貼住，仲要夠短。
     一日嘅時間表通常係一格接一格，淨係靠「貼住」會由朝早駁到夜晚，
     連食飯、自由活動都掃埋入嚟。接送類嘅格通常十幾廿分鐘，
     所以加多一個上限：長過 30 分鐘就當佢係另一件事，唔算配套。 */
  const MAXDUR = 30;
  const out = [];
  let cursor = mainMin, guard = 0;
  while(guard++ < 2){
    const prev = sameDay.filter(function(e){
      return endOf(e) === cursor && (endOf(e) - minutes(e.start.slice(11))) <= MAXDUR && out.indexOf(e) < 0;
    })[0];
    if(!prev) break;
    out.push(prev); cursor = minutes(prev.start.slice(11));
  }
  cursor = mainEnd; guard = 0;
  while(guard++ < 2){
    const nxt = sameDay.filter(function(e){
      return minutes(e.start.slice(11)) === cursor && (endOf(e) - cursor) <= MAXDUR && out.indexOf(e) < 0;
    })[0];
    if(!nxt) break;
    out.push(nxt); cursor = endOf(nxt);
  }
  return out.sort(function(a2,b2){ return a2.start.localeCompare(b2.start); })
            .map(function(e){
    const m = minutes(e.start.slice(11));
    return {title:e.title, off:m - mainMin, dur:endOf(e) - m};
  });
}
function hhmm(mins){
  let m = mins; while(m < 0) m += 1440; m = m % 1440;
  return String(Math.floor(m/60)).padStart(2,'0') + ':' + String(m%60).padStart(2,'0');
}
/* 計「完結時間」專用。
   點解唔可以直接用 hhmm：hhmm 過咗午夜會 wrap 返轉頭（23:45 + 30 分鐘 → 00:15），
   而完結時間一 wrap 就即刻變成「完結早過開始」。夜過 23:59 一律封頂做 23:59。 */
function endHHMM(mins){
  if(!isFinite(mins)) return '23:59';
  if(mins >= 1439) return '23:59';
  if(mins < 0) return '00:00';
  return hhmm(mins);
}

/* ============ 一鍵幫功課搵個時段 ============
   由今日搵到死線，逐日試幾個慣常時段，撞到已經有嘢就跳過。
   唔使叫 AI —— 呢種係死規則，即撳即有，慳返等 API 嘅時間。 */
const HW_TRY_TIMES = ['16:00','17:00','19:00','20:00','20:30','10:30','14:30','15:30'];
function hwFreeSlot(dueDate, durMin){
  const dur = durMin || 30;
  const nw = nowStr();
  const evs = state.events || [];
  const end = dueDate || fmtDate(new Date(Date.now() + 7*86400000));
  let d = new Date();
  for(let day = 0; day <= 21; day++){
    const ds = fmtDate(d);
    if(ds > end) break;
    for(let i = 0; i < HW_TRY_TIMES.length; i++){
      const st = ds + 'T' + HW_TRY_TIMES[i];
      if(st <= nw) continue;                          /* 唔好排喺過去 */
      const s0 = minutes(HW_TRY_TIMES[i]), s1 = s0 + dur;
      const clash = evs.some(function(e){
        if(e.start.slice(0,10) !== ds) return false;
        const a0 = minutes(e.start.slice(11));
        const a1 = e.endOverride ? minutes(e.endOverride) : a0 + 45;
        return s0 < a1 && a0 < s1;
      });
      if(!clash) return st;
    }
    d.setDate(d.getDate() + 1);
  }
  return (end || fmtDate(new Date())) + 'T20:00';     /* 真係搵唔到就照擺夜晚 */
}

/* ============ 🎓 班別總覽 ============
   由行事曆現有嘅堂反推規律（通常係「逢星期幾、同一個鐘數、每 7 日」），
   再一撳一堂咁續落去，確認咗先寫入行事曆。
   draft 係未落實嘅堂：撳「推算多一堂」只係入草稿，撳「同步落時間表」先至真係加。 */
let hwDraft = {};          /* { ruleId: [ {start, title} ] } */
let hwArchOpen = false;    /* 「已經完結嘅班別」預設縮埋 */
let hwOpenRule = '';       /* 而家攤開緊邊條 */

/* 由過往嘅堂反推規律：隔幾多日一堂、幾點、用咩標題 */
function hwPattern(rule){
  const days = lessonDays(rule);
  if(!days.length) return null;
  const last = days[days.length-1];
  const time = last.start.slice(11);
  let interval = 7;
  if(days.length >= 2){
    /* 攞相鄰兩堂之間嘅日數，用出現得最多嗰個（避免俾一次補堂拉歪） */
    const gaps = {};
    for(let i=1;i<days.length;i++){
      const g = Math.round((new Date(days[i].start.slice(0,10)) - new Date(days[i-1].start.slice(0,10)))/86400000);
      if(g>0 && g<=35) gaps[g] = (gaps[g]||0)+1;
    }
    let best=0;
    Object.keys(gaps).forEach(function(g){ if(gaps[g]>best){ best=gaps[g]; interval=+g; } });
  }
  /* 正堂幾耐：由過往有填完結時間嗰啲堂度攞，用出現得最多嗰個。
     以前完全冇偵測呢樣，於是每續一堂出嚟都係得開始時間、冇結束時間——
     半個鐘嘅堂同三個鐘嘅堂喺行事曆上面睇落一模一樣。 */
  let mainDur = 0;
  const durs = {};
  days.forEach(function(e){
    if(!e.endOverride) return;
    const m = minutes(e.endOverride) - minutes(e.start.slice(11));
    if(m > 0 && m <= 600) durs[m] = (durs[m]||0) + 1;
  });
  let bestD = 0;
  Object.keys(durs).forEach(function(m){ if(durs[m] > bestD){ bestD = durs[m]; mainDur = +m; } });
  return {interval:interval, time:time, title:last.title, mainDur:mainDur,
          weekday: WD[(new Date(last.start.slice(0,10)).getDay()+6)%7],
          lastStart:last.start};
}

/* 續多一堂（入草稿，未寫入行事曆）。一堂 = 正堂 + 組合拳嘅其他格。 */
/* ---------- 逢星期幾上堂（rule.sched） ----------
   ⚠ hwPattern() 係由過往嘅堂**推算**返一個間隔出嚟，所以佢天生只表達到
   「每 N 日一堂」。逢三 16:00 ＋ 逢五 17:00 呢種，佢推出嚟會變成
   「每 2 日／每 5 日」交替，時間亦都只得一個——即係表達唔到。
   rule.sched 係**明講**嘅時間表：一個班可以有幾個時段，各有自己嘅鐘數同長度。
   設咗就以佢為準，冇設就照舊推算（唔想逼所有現有班別都要重新填一次）。
   wd：0＝星期一 … 6＝星期日，同全檔 WD[] 一致。 */
function hwSched(rule){
  const a = (rule && Array.isArray(rule.sched)) ? rule.sched : [];
  return a.filter(function(x){
    return x && x.wd >= 0 && x.wd <= 6 && /^\d{2}:\d{2}$/.test(String(x.time || ''));
  });
}
/* 445 分鐘冇人心算得到。全日制小學一堂七個幾鐘，寫「445」等於冇寫。 */
function durTxt(m){
  const n = Math.max(0, parseInt(m, 10) || 0);
  if(!n) return '';
  const h = Math.floor(n / 60), mm = n % 60;
  if(!h) return mm + ' 分鐘';
  return h + ' 個鐘' + (mm ? (' ' + mm + ' 分') : '');
}
function hwSchedTxt(rule){
  const a = hwSched(rule);
  if(!a.length) return '';
  return a.slice().sort(function(x,y){
    return (x.wd - y.wd) || String(x.time).localeCompare(String(y.time));
  }).map(function(x){
    return '逢' + WD[x.wd] + ' ' + x.time + (x.dur ? ('（' + durTxt(x.dur) + '）') : '');
  }).join('　·　');
}
/* 由 baseDate（唔包括嗰日）起，搵下一個對得上嘅時段。 */
function hwSchedNext(rule, baseDate){
  const a = hwSched(rule); if(!a.length) return null;
  const d = new Date(String(baseDate) + 'T00:00');
  if(isNaN(d)) return null;
  for(let i = 1; i <= 70; i++){
    d.setDate(d.getDate() + 1);
    const wd = (d.getDay() + 6) % 7;
    const hit = a.filter(function(x){ return x.wd === wd; })
                 .sort(function(x,y){ return String(x.time).localeCompare(String(y.time)); })[0];
    if(hit) return {date:fmtDate(d), time:hit.time, dur:Math.max(0, hit.dur|0)};
  }
  return null;
}
function hwSchedSlotOn(rule, dateStr){
  const a = hwSched(rule); if(!a.length) return null;
  const d = new Date(String(dateStr) + 'T00:00');
  if(isNaN(d)) return null;
  const wd = (d.getDay() + 6) % 7;
  return a.filter(function(x){ return x.wd === wd; })
          .sort(function(x,y){ return String(x.time).localeCompare(String(y.time)); })[0] || null;
}
function hwNextDate(rule){
  const p = hwPattern(rule);
  const sc = hwSched(rule);
  /* 設咗時間表就唔使靠過往嘅堂——新開嘅班一堂都未有過，一樣排到。 */
  if(sc.length){
    const list0 = (hwDraft[rule.id] || []).slice()
      .sort(function(a,b){ return String(a.date).localeCompare(String(b.date)); });
    const days0 = lessonDays(rule);
    const base0 = list0.length ? list0[list0.length-1].date
                : (days0.length ? days0[days0.length-1].start.slice(0,10) : fmtDate(new Date()));
    const nx = hwSchedNext(rule, base0);
    return nx ? nx.date : null;
  }
  if(!p) return null;
  /* 草稿嘅日期改得，改完可能唔再順序，所以攞最遲嗰個做基準，唔可以靠位置。 */
  const list = (hwDraft[rule.id] || []).slice().sort(function(a,b){ return String(a.date).localeCompare(String(b.date)); });
  const days = lessonDays(rule);
  const base = list.length ? list[list.length-1].date
             : (days.length ? days[days.length-1].start.slice(0,10) : p.lastStart.slice(0,10));
  const d = new Date(base); d.setDate(d.getDate() + p.interval);
  return fmtDate(d);
}
function hwMakeDraft(rule, dateStr){
  const p = hwPattern(rule);
  const tplInp = document.getElementById('hwTpl_' + rule.id);
  const tmInp  = document.getElementById('hwTime_' + rule.id);
  const drInp  = document.getElementById('hwDur_' + rule.id);
  const title = (tplInp && tplInp.value.trim()) || (p ? p.title : (rule.name||'新堂'));
  /* ⚠ 設咗時間表就以嗰個時段為準，唔可以用畫面上一個共用嘅「幾點上」——
     逢三 16:00、逢五 17:00 呢種，一個共用時間就一定有一日係錯。 */
  const slot  = hwSchedSlotOn(rule, dateStr);
  const time  = slot ? slot.time : ((tmInp && tmInp.value) || (p ? p.time : '16:00'));
  /* 三個來源，由近到遠：畫面上填緊嗰個 → 呢個班記低咗嘅 → 由過往堂偵測返嚟。
     全部都冇就當 0（＝唔設定完結時間，同以前一樣）。 */
  const dur = (slot && slot.dur) ? Math.max(0, slot.dur|0)
            : (drInp ? Math.max(0, parseInt(drInp.value, 10) || 0)
            : (rule.dur != null ? Math.max(0, rule.dur|0) : (p && p.mainDur ? p.mainDur : 0)));
  const base  = minutes(time);
  const parts = [{title:title, start:dateStr + 'T' + time, main:true, dur:dur || 0}];
  (rule.bundle||[]).forEach(function(b){
    parts.push({title:b.title, start:dateStr + 'T' + hhmm(base + b.off), dur:b.dur});
  });
  parts.sort(function(a,b){ return a.start.localeCompare(b.start); });
  return {date:dateStr, parts:parts};
}
function hwGenNext(rule){
  if(!hwPattern(rule) && !hwSched(rule).length){
    toast('呢個班一堂都認唔到，又未設「逢星期幾上堂」，冇嘢可以推算'); return; }
  const d = hwNextDate(rule); if(!d) return;
  (hwDraft[rule.id] = hwDraft[rule.id] || []).push(hwMakeDraft(rule, d));
  renderHw();
}
function hwGenUntil(rule, endDate){
  if(!hwPattern(rule) && !hwSched(rule).length){
    toast('冇規律可以推算，去下面設「逢星期幾上堂」'); return; }
  let guard = 0;
  while(guard++ < 60){
    const d = hwNextDate(rule);
    if(!d || d > endDate) break;
    (hwDraft[rule.id] = hwDraft[rule.id] || []).push(hwMakeDraft(rule, d));
  }
  renderHw();
}
function hwSyncDrafts(rule){
  const list = hwDraft[rule.id] || [];
  if(!list.length){ toast('冇草稿可以同步'); return; }
  let n = 0;
  list.forEach(function(L){
    L.parts.forEach(function(x){
      state.events.push({id:uid(), title:x.title, start:x.start,
        /* 一定要用 endHHMM 唔可以用 hhmm：hhmm 過咗午夜會 wrap 返轉頭
           （23:45 + 30 分鐘 → 00:15），即刻變成「完結早過開始」。 */
        endOverride: x.dur ? endHHMM(minutes(x.start.slice(11)) + x.dur) : null,
        sop:'', color:'', templateId:null, planned:true, done:false, hwSlot:false});
      n++;
    });
  });
  hwDraft[rule.id] = [];
  save(); try{ renderCal(); }catch(e){}
  renderHw();
  toast('加咗 ' + list.length + ' 堂（共 ' + n + ' 格）落時間表');
}

function renderHwCourses(){
  const el = $('hwCourses'); if(!el) return;
  const today = fmtDate(new Date());
  el.innerHTML = '';
  const rules = (state.ai.hwRules||[]);
  if(!rules.length){ el.innerHTML = '<p class="subnote">未有班別。撳「⚡ 重設做預設規矩」開始。</p>'; return; }
  const board = homeworkBoard();
  const byKey = {};
  ['pending','done','skipped'].forEach(function(g){
    board[g].forEach(function(o){ byKey[o.key] = {o:o, g:g}; });
  });

  /* 收咗檔嘅擺喺最底，預設縮埋。點解唔直接刪：past 嗰堆堂同功課紀錄
     全部掛喺條規矩度，刪咗就連埋一齊冇。收檔＝唔再派新功課，但歷史留返。 */
  const live = rules.filter(function(r){ return !r.retired; });
  const gone = rules.filter(function(r){ return  r.retired; });
  let archBody = null;
  if(gone.length){
    const wrap = document.createElement('div');
    wrap.className = 'hwArch' + (hwArchOpen ? ' open' : '');
    const ah = document.createElement('div');
    ah.className = 'hwArchHead';
    ah.innerHTML = '<span class="hwCaret">' + (hwArchOpen ? '▾' : '▸') + '</span>' +
      '<span>📦 已經完結嘅班別</span><span class="hwPill">' + gone.length + ' 個</span>';
    ah.onclick = ()=>{ hwArchOpen = !hwArchOpen; renderHw(); };
    wrap.appendChild(ah);
    archBody = document.createElement('div');
    archBody.className = 'hwArchBody';
    if(!hwArchOpen) archBody.style.display = 'none';
    wrap.appendChild(archBody);
    /* 掛住個 wrap，等下面 forEach 行完先 append，順序先啱 */
    el._archWrap = wrap;
  }

  rules.forEach(function(rule){
    const days = lessonDays(rule);
    const past = days.filter(function(e){ return e.start.slice(0,10) <= today; });
    const futr = days.filter(function(e){ return e.start.slice(0,10) >  today; });
    const next = futr.length ? futr[0] : null;
    const p = hwPattern(rule);
    const open = hwOpenRule === rule.id;
    const drafts = hwDraft[rule.id] || [];
    /* 第一次先自動學一次；之後就以用戶手改嘅為準，唔會再自動覆蓋。 */
    if(rule.bundle === undefined){ rule.bundle = detectBundle(rule); try{ save(); }catch(e){} }

    const card = document.createElement('div');
    card.className = 'hwCourse' + (rule.on===false ? ' off' : '') + (days.length ? '' : ' bad');

    const head = document.createElement('div');
    head.className = 'hwCourseHead';
    head.innerHTML =
      '<span class="hwCaret">' + (open ? '▾' : '▸') + '</span>' +
      '<span class="hwCourseName">' + esc(rule.name || rule.match || '（未命名）') + '</span>' +
      '<span class="hwPill">' + (days.length ? '共 ' + days.length + ' 堂' : '⚠ 認唔到堂') + '</span>' +
      '<span class="hwPill">' + (next ? '下一堂 ' + next.start.slice(5,10) + ' ' + next.start.slice(11)
                                      : '<b style="color:var(--overdue)">未排下一堂</b>') + '</span>' +
      ((rule.bundle||[]).length ? '<span class="hwPill">組合拳 ' + ((rule.bundle||[]).length+1) + ' 格</span>' : '') +
      (drafts.length ? '<span class="hwPill draft">草稿 ' + drafts.length + ' 堂</span>' : '') +
      (hwSchedTxt(rule)
        ? '<span class="hwPill">' + esc(hwSchedTxt(rule)) + '</span>'
        : (p ? '<span class="hwPill">推算：逢星期' + p.weekday + ' ' + p.time +
               '　每 ' + p.interval + ' 日</span>' : ''));
    head.onclick = ()=>{ hwOpenRule = open ? '' : rule.id; renderHw(); };
    card.appendChild(head);

    if(open){
      const body = document.createElement('div'); body.className = 'hwCourseBody';

      /* ── 已經上咗嘅堂：逐堂攤開埋佢嘅功課 ── */
      const sec1 = document.createElement('div');
      sec1.innerHTML = '<div class="hwSecT">已經上咗嘅堂（最近 4 堂）· 撳堂下面嘅功課可以排時間、剔完成</div>';
      if(!past.length) sec1.innerHTML += '<p class="subnote">仲未上過。</p>';
      past.slice(-4).forEach(function(ev){
        const box = document.createElement('div'); box.className = 'hwLesson';
        box.innerHTML = '<div class="hwLessonHd"><b>' + ev.start.slice(0,10) + '</b>　' +
                        ev.start.slice(11) + '　' + esc(short(ev.title,26)) + '</div>';
        const items = (rule.items||[]).map(function(it){ return byKey[hwKey(ev.id, it.name)]; })
                                      .filter(Boolean);
        if(!items.length){
          const n = document.createElement('div'); n.className='hwSub'; n.style.padding='2px 10px 8px';
          n.textContent = (dueMode(rule).fam==='none') ? '呢個班唔使跟進。'
            : (state.ai.hwSince && ev.start.slice(0,10) < state.ai.hwSince)
              ? '（呢堂喺「由邊日開始計功課」' + state.ai.hwSince + ' 之前，所以唔派功課）'
              : '（呢堂冇跟進項目——去上面「⚙ 規矩」度加返「上完堂要做」嗰欄）';
          box.appendChild(n);
        }
        items.forEach(function(rec){
          const o = rec.o, st = rec.g;
          const row = document.createElement('div');
          row.className = 'hwItemRow' + (st==='done' ? ' fin' : (st==='skipped' ? ' skip' : (o.overdue ? ' over' : '')));
          const slot = hwSlotOf(o.key, o.label, o);
          row.innerHTML =
            '<div class="hwItemT">' +
              (st==='done' ? '✅ ' : st==='skipped' ? '🚫 ' : o.overdue ? '⚠️ ' : '⬜ ') +
              esc(o.label) + (o.need>1 ? ' <span class="hwSub2">('+o.done+'／'+o.need+' 轉)</span>' : '') +
            '</div>' +
            '<div class="hwSub">' + (o.due ? '死線 ' + o.due : '冇死線') + '　·　' +
              (slot ? '🗓 排咗 ' + slot.start.slice(5,10) + ' ' + slot.start.slice(11) : '🗓 未排時間') + '</div>';
          const bar = document.createElement('div'); bar.className = 'hwBar';
          if(st !== 'done'){
            const bS = document.createElement('button'); bS.className = slot ? 'btn' : 'btn primary';
            bS.textContent = slot ? '↻ 換個時間' : '🤖 一鍵排落時間表';
            bS.onclick = (e)=>{ e.stopPropagation();
              const st2 = hwFreeSlot(o.due, 30);
              hwSchedule(o, st2.slice(0,10), st2.slice(11));
              toast('排咗喺 ' + st2.replace('T',' '));
            };
            bar.appendChild(bS);
            if(slot){
              const bX = document.createElement('button'); bX.className='btn';
              bX.textContent='✕ 拎走個時段';
              bX.onclick = (e)=>{ e.stopPropagation(); hwUnschedule(o); };
              bar.appendChild(bX);
            }
            const bD = document.createElement('button'); bD.className='btn primary';
            bD.textContent = o.need>1 ? '✓ 做咗一轉' : '✓ 完成';
            bD.onclick = (e)=>{ e.stopPropagation(); hwTick(o, 1); };
            bar.appendChild(bD);
          }else{
            const bU = document.createElement('button'); bU.className='btn';
            bU.textContent='↩ 改返做未完成';
            bU.title='check 完發現有問題，撳呢個放返出嚟';
            bU.onclick = (e)=>{ e.stopPropagation(); hwTick(o, -1); };
            bar.appendChild(bU);
          }
          if(st !== 'skipped'){
            const bK = document.createElement('button'); bK.className='btn';
            bK.textContent='✕ 今次冇呢份';
            bK.onclick = (e)=>{ e.stopPropagation(); hwSkipToggle(o); };
            bar.appendChild(bK);
          }else{
            const bB = document.createElement('button'); bB.className='btn';
            bB.textContent='↩ 放返出嚟';
            bB.onclick = (e)=>{ e.stopPropagation(); hwSkipToggle(o); };
            bar.appendChild(bB);
          }
          row.appendChild(bar);
          box.appendChild(row);
        });
        sec1.appendChild(box);
      });
      body.appendChild(sec1);

      /* 一鍵排晒呢個班所有未排嘅功課 */
      const unsched = board.pending.filter(function(o){
        return o.src==='class' && (rule.items||[]).some(function(it){ return o.label === it.name; })
               && past.some(function(e){ return o.key.indexOf(e.id) === 0; })
               && !hwSlotOf(o.key, o.label, o);
      });
      if(unsched.length){
        const b = document.createElement('button'); b.className='btn primary';
        b.style.cssText = 'margin-top:8px;padding:5px 14px;font-size:12.5px';
        b.textContent = '🤖 一鍵排晒呢個班未排嘅功課（' + unsched.length + ' 份）';
        b.onclick = (e)=>{ e.stopPropagation();
          unsched.forEach(function(o){
            const st2 = hwFreeSlot(o.due, 30);
            hwSchedule(o, st2.slice(0,10), st2.slice(11));
          });
          toast('排咗 ' + unsched.length + ' 份功課落時間表');
        };
        body.appendChild(b);
      }

      /* ── 將來嘅堂 ── */
      const sec2 = document.createElement('div');
      sec2.innerHTML = '<div class="hwSecT">已經排咗、將來嘅堂（' + futr.length + '）</div>' +
        (futr.length
          ? '<ul class="hwLs">' + futr.map(function(e){
              return '<li><b>' + e.start.slice(0,10) + '</b>　' + e.start.slice(11) + '　' + esc(short(e.title,26)) + '</li>';
            }).join('') + '</ul>'
          : '<p class="subnote">今日之後未排堂。用下面推算。</p>');
      body.appendChild(sec2);

      /* ── 組合拳設定（可以手動改）── */
      const bd = document.createElement('div'); bd.className = 'hwGen';
      bd.innerHTML = '<div class="hwSecT">呢一堂嘅組合拳（續排新堂嗰陣會一次過出晒呢幾格）</div>' +
        '<div class="hwSub" style="margin-bottom:6px">偏移＝相對正堂開始時間。負數＝正堂之前（例如接送 -10 即係早 10 分鐘），正數＝正堂之後。改完即刻儲低，下次推算就跟返你設嘅。</div>';

      /* 邊個先係正堂？同一日 match 到幾個嘅時候，系統預設揀最長嗰格。
         估錯咗就喺呢度人手指定，指定咗之後永遠以你揀嗰個為準。 */
      const refDay = (past.length ? past[past.length-1] : (days.length ? days[days.length-1] : null));
      if(refDay){
        const cands = lessonCandidates(rule, refDay.start.slice(0,10));
        if(cands.length > 1){
          const pk = document.createElement('div');
          pk.className = 'hwPick';
          pk.innerHTML = '<div class="hwSub" style="margin-bottom:4px"><b>邊個先係正堂？</b>　' +
            refDay.start.slice(0,10) + ' 嗰日有 ' + cands.length + ' 個項目夾到呢條規矩。' +
            '系統而家揀咗最長嗰格；揀錯咗就喺下面自己指定。</div>';
          const sel = document.createElement('select');
          sel.innerHTML = '<option value="">（自動：揀最長嗰格）</option>' +
            cands.map(function(e){
              const sel2 = (rule.mainTitle && e.title.indexOf(rule.mainTitle) >= 0) ? ' selected' : '';
              return '<option value="' + esc(e.title) + '"' + sel2 + '>' +
                     e.start.slice(11) + '　' + esc(short(e.title,30)) +
                     '　(' + evDurMin(e) + ' 分鐘)</option>';
            }).join('');
          sel.onchange = ()=>{
            rule.mainTitle = sel.value || '';
            rule.bundle = detectBundle(rule);      /* 換咗正堂，組合拳要重新計 */
            save(); renderHw();
            toast(rule.mainTitle ? ('正堂改咗做「' + short(rule.mainTitle,18) + '」') : '改返自動判斷');
          };
          pk.appendChild(sel);
          bd.appendChild(pk);
        }
      }

      const bl = document.createElement('div');
      /* 正堂自己都列出嚟做參考，但唔俾刪 */
      const mainRow = document.createElement('div'); mainRow.className = 'hwBRow main';
      mainRow.innerHTML = '<div style="flex:3"><b>（正堂）' + esc(p ? p.title : (rule.name||'')) + '</b></div>' +
                          '<div style="flex:0 0 90px" class="hwSub">偏移 0</div>' +
                          '<div style="flex:0 0 90px" class="hwSub">用上面時間</div>' +
                          '<div style="flex:0 0 34px"></div>';
      bl.appendChild(mainRow);

      (rule.bundle||[]).forEach(function(b2, bi){
        const r = document.createElement('div'); r.className = 'hwBRow';
        r.innerHTML =
          '<div style="flex:3"><input type="text" value="' + esc(b2.title||'') + '" data-bd="title" data-b="' + bi + '" placeholder="例如：婆婆帶Charlotte去大眾中文堂"></div>' +
          '<div style="flex:0 0 92px"><input type="number" step="5" value="' + (b2.off||0) + '" data-bd="off" data-b="' + bi + '" title="相對正堂開始時間嘅分鐘數，負數＝之前"></div>' +
          '<div style="flex:0 0 92px"><input type="number" min="5" step="5" value="' + (b2.dur||10) + '" data-bd="dur" data-b="' + bi + '" title="呢格幾多分鐘"></div>';
        const x = document.createElement('button'); x.className='btn danger';
        x.style.cssText='padding:4px 9px;font-size:12px;flex:0 0 auto'; x.textContent='✕';
        x.title='刪走呢格';
        x.onclick = (e)=>{ e.stopPropagation(); rule.bundle.splice(bi,1); save(); renderHw(); };
        r.appendChild(x);
        bl.appendChild(r);
      });
      if(!(rule.bundle||[]).length){
        const n = document.createElement('p'); n.className='subnote';
        n.textContent = '而家只有正堂一格。下面可以自己加，或者由最近一堂自動偵測。';
        bl.appendChild(n);
      }
      bd.appendChild(bl);

      const hdr = document.createElement('div'); hdr.className='hwBHead';
      hdr.innerHTML = '<div style="flex:3">項目標題</div><div style="flex:0 0 92px">偏移(分鐘)</div>' +
                      '<div style="flex:0 0 92px">時長(分鐘)</div><div style="flex:0 0 34px"></div>';
      bd.insertBefore(hdr, bl);

      const bb = document.createElement('div'); bb.className='hwBar';
      const bPre = document.createElement('button'); bPre.className='btn';
      bPre.textContent='＋ 加正堂之前一格';
      bPre.onclick = (e)=>{ e.stopPropagation();
        rule.bundle = rule.bundle || [];
        rule.bundle.push({title:'去' + (rule.name||'上堂'), off:-10, dur:10});
        save(); renderHw(); };
      const bPost = document.createElement('button'); bPost.className='btn';
      bPost.textContent='＋ 加正堂之後一格';
      bPost.onclick = (e)=>{ e.stopPropagation();
        rule.bundle = rule.bundle || [];
        const p2 = hwPattern(rule);
        /* 以前呢度寫死 60。三個鐘嘅堂就會喺開波後一個鐘就話「返屋企」。 */
        const mainDur = (rule.dur != null && rule.dur > 0) ? (rule.dur|0)
                      : ((p2 && p2.mainDur) ? p2.mainDur : 60);
        rule.bundle.push({title:'返屋企', off:mainDur, dur:10});
        save(); renderHw(); };
      const bDet = document.createElement('button'); bDet.className='btn';
      bDet.textContent='🔍 由最近一堂重新偵測';
      bDet.title='掃描最近嗰堂前後貼住、而又短過半個鐘嘅項目';
      bDet.onclick = (e)=>{ e.stopPropagation();
        rule.bundle = detectBundle(rule); save(); renderHw();
        toast(rule.bundle.length ? ('偵測到 ' + rule.bundle.length + ' 格配套') : '搵唔到配套格，可以自己加'); };
      const bClr = document.createElement('button'); bClr.className='btn danger';
      bClr.textContent='✕ 全部清走';
      bClr.onclick = (e)=>{ e.stopPropagation(); rule.bundle = []; save(); renderHw(); };
      bb.appendChild(bPre); bb.appendChild(bPost); bb.appendChild(bDet); bb.appendChild(bClr);
      bd.appendChild(bb);

      bd.querySelectorAll('[data-bd]').forEach(function(inp){
        inp.onchange = ()=>{
          const bi = +inp.dataset.b, k = inp.dataset.bd;
          const t = rule.bundle[bi]; if(!t) return;
          if(k==='title') t.title = inp.value.trim() || '（未命名）';
          else if(k==='off') t.off = parseInt(inp.value,10) || 0;
          else if(k==='dur') t.dur = Math.max(5, parseInt(inp.value,10) || 10);
          save(); renderHw();
        };
      });
      body.appendChild(bd);

      /* ── 逢星期幾上堂 ──
         ⚠ 一定要擺喺「續排新堂」上面：續排會用呢度啲時段，
         擺喺下面嘅話，人會先填咗個共用「幾點上」，然後先發現原來有呢個位。 */
      const sw = document.createElement('div'); sw.className = 'hwGen';
      const scNow = hwSched(rule);
      let scHtml = '<div class="hwSecT">逢星期幾上堂</div>';
      if(!scNow.length){
        scHtml += '<p class="hwSub" style="margin:0 0 6px">' +
          '而家係<b>由最近幾堂推算</b>' +
          (p ? ('：逢星期' + p.weekday + ' ' + p.time + '，每 ' + p.interval + ' 日') : '（但一堂都認唔到，推算唔到）') +
          '。<br>一星期唔止一堂、又或者唔同日唔同鐘數（例如逢三 16:00、逢五 17:00），' +
          '推算係表達唔到嘅——喺下面加時段就會以你填嘅為準。</p>';
      }else{
        scHtml += '<p class="hwSub" style="margin:0 0 6px">以下面呢啲時段為準，' +
          '唔會再靠推算。全部刪走就會跌返去推算。</p>';
      }
      scHtml += '<div class="hwBHead"><span style="flex:0 0 108px">星期幾</span>' +
        '<span style="flex:0 0 100px">幾點上</span>' +
        '<span style="flex:0 0 74px">幾多個鐘</span>' +
        '<span style="flex:0 0 74px">幾多分</span>' +
        '<span style="flex:1">下堂幾點完</span></div>';
      scNow.forEach(function(x, si){
        scHtml += '<div class="hwBRow">' +
          '<select data-sc="wd" data-s="' + si + '" style="flex:0 0 108px">' +
            WD.map(function(w, wi){ return '<option value="' + wi + '"' +
              (x.wd === wi ? ' selected' : '') + '>星期' + w + '</option>'; }).join('') +
          '</select>' +
          '<input type="time" data-sc="time" data-s="' + si + '" value="' + x.time + '" style="flex:0 0 100px">' +
          '<input type="number" min="0" max="23" step="1" data-sc="h" data-s="' + si + '" value="' +
            Math.floor((x.dur|0)/60) + '" style="flex:0 0 74px">' +
          '<input type="number" min="0" max="59" step="5" data-sc="m" data-s="' + si + '" value="' +
            ((x.dur|0)%60) + '" style="flex:0 0 74px" title="兩格都填 0 ＝ 唔設定完結時間">' +
          '<span class="hwSub" style="flex:1">' +
            ((x.dur|0) ? (durTxt(x.dur) + '　→　' + endHHMM(minutes(x.time) + (x.dur|0)) + ' 完')
                       : '（唔設定完結時間）') + '</span>' +
          '<button class="btn danger" data-scdel="' + si + '" style="flex:0 0 auto">✕</button>' +
        '</div>';
      });
      sw.innerHTML = scHtml;
      const scAdd = document.createElement('button');
      scAdd.className = 'btn'; scAdd.textContent = '＋ 加一個時段';
      scAdd.onclick = function(ev2){
        ev2.stopPropagation();
        if(!Array.isArray(rule.sched)) rule.sched = [];
        /* 起手值跟返推算出嚟嗰個，唔係就要佢由零填起 */
        rule.sched.push({wd:(p ? WD.indexOf(p.weekday) : 2),
                         time:(p ? p.time : '16:00'),
                         dur:(rule.dur != null ? (rule.dur|0) : (p && p.mainDur ? p.mainDur : 60))});
        save(); renderHw();
      };
      sw.appendChild(scAdd);
      sw.querySelectorAll('[data-sc]').forEach(function(inp){
        inp.onchange = function(){
          const si = +inp.dataset.s, k = inp.dataset.sc;
          const t2 = (rule.sched || [])[si]; if(!t2) return;
          if(k === 'wd') t2.wd = Math.max(0, Math.min(6, parseInt(inp.value, 10) || 0));
          else if(k === 'time') t2.time = inp.value || '16:00';
          /* 個鐘同分兩格分開填，但存落去照舊係一個分鐘數——
             唔想因為改個介面就要搬 state，亦都唔想兩種格式並存。 */
          else if(k === 'h' || k === 'm'){
            const cur = Math.max(0, t2.dur|0);
            const hh = (k === 'h') ? Math.max(0, Math.min(23, parseInt(inp.value, 10) || 0))
                                   : Math.floor(cur / 60);
            const mm = (k === 'm') ? Math.max(0, Math.min(59, parseInt(inp.value, 10) || 0))
                                   : (cur % 60);
            t2.dur = hh * 60 + mm;
          }
          save(); renderHw();
        };
      });
      sw.querySelectorAll('[data-scdel]').forEach(function(b2){
        b2.onclick = function(ev2){
          ev2.stopPropagation();
          (rule.sched || []).splice(+b2.dataset.scdel, 1);
          save(); renderHw();
        };
      });
      body.appendChild(sw);

      /* ── 續期工具 ── */
      const tools = document.createElement('div'); tools.className = 'hwGen';
      tools.innerHTML =
        '<div class="hwSecT">續排新堂</div>' +
        '<div class="aiRow" style="gap:8px;align-items:flex-end">' +
          '<div style="flex:3"><label>新堂用嘅標題</label><input type="text" id="hwTpl_' + rule.id + '" value="' + esc(p ? p.title : (rule.name||'')) + '"></div>' +
          '<div style="flex:0 0 100px"><label>幾點上</label><input type="time" id="hwTime_' + rule.id + '" value="' + (p ? p.time : '16:00') + '"></div>' +
          '<div style="flex:0 0 116px"><label>一堂幾耐（分鐘）</label>' +
            '<input type="number" min="0" step="5" id="hwDur_' + rule.id + '" value="' +
            (rule.dur != null ? (rule.dur|0) : (p && p.mainDur ? p.mainDur : 0)) +
            '" title="0 ＝ 唔設定完結時間（同以前一樣，由下一格自己頂住）"></div>' +
          '<div style="flex:0 0 150px"><label>一路排到邊日</label><input type="date" id="hwUntil_' + rule.id + '"></div>' +
        '</div>' +
        '<p class="hwSub" id="hwDurNote_' + rule.id + '" style="margin:4px 0 0"></p>';
      /* 佢改完就即刻記落個班度，唔使等佢再撳第二粒掣——中間隔一步就會漏。
         同時喺下面寫返「X:XX 上到 Y:YY」，唔使佢自己心算。 */
      setTimeout(function(){
        const di = document.getElementById('hwDur_' + rule.id);
        const ti = document.getElementById('hwTime_' + rule.id);
        const nt = document.getElementById('hwDurNote_' + rule.id);
        const refresh = function(){
          if(!nt) return;
          const mv = di ? Math.max(0, parseInt(di.value, 10) || 0) : 0;
          const st = (ti && ti.value) || (p ? p.time : '16:00');
          nt.textContent = mv > 0
            ? ('每堂 ' + st + ' 上到 ' + endHHMM(minutes(st) + mv) + '（' + mv + ' 分鐘）')
            : '冇設定完結時間 —— 行事曆上會由下一格自己頂住個結尾。';
        };
        if(di) di.onchange = function(){
          rule.dur = Math.max(0, parseInt(di.value, 10) || 0);
          save(); refresh();
        };
        if(ti) ti.addEventListener('change', refresh);
        refresh();
      }, 0);
      const bar2 = document.createElement('div'); bar2.className = 'hwBar';
      const g1 = document.createElement('button'); g1.className='btn';
      g1.textContent = '＋ 推算多一堂';
      g1.onclick = (e)=>{ e.stopPropagation(); hwGenNext(rule); };
      const g2 = document.createElement('button'); g2.className='btn';
      g2.textContent = '⏩ 一路排到指定日期';
      g2.onclick = (e)=>{ e.stopPropagation();
        const v = document.getElementById('hwUntil_'+rule.id).value;
        if(!v){ toast('先揀一個「排到邊日」'); return; }
        hwGenUntil(rule, v); };
      bar2.appendChild(g1); bar2.appendChild(g2);
      tools.appendChild(bar2);

      if(drafts.length){
        const dv = document.createElement('div');
        dv.innerHTML = '<div class="hwSecT">草稿（仲未落時間表）</div>' +
          '<div class="hwSub" style="margin-bottom:6px">日期同時間喺呢度改咗先，先至撳「同步落時間表」。' +
          '改正堂嘅時間，成組組合拳會跟住郁，偏移照計。</div>';
        /* 點解要喺呢度改得：以前草稿係唯讀，推算出嚟嘅時間唔啱都要先同步落時間表、
           再喺時間表度逐格搵返出嚟改，等於明知錯都要先寫錯咗佢。 */
        drafts.forEach(function(L, li){
          const box = document.createElement('div'); box.className = 'hwLesson';
          const hd = document.createElement('div'); hd.className = 'hwLessonHd';
          hd.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap';
          hd.innerHTML = '<b style="flex:0 0 auto">第 ' + (li+1) + ' 堂</b>';
          const dIn = document.createElement('input'); dIn.type='date'; dIn.value = L.date;
          dIn.style.cssText = 'flex:0 0 150px;padding:3px 6px';
          const tIn = document.createElement('input'); tIn.type='time';
          const mainP = L.parts.filter(function(x){ return x.main; })[0] || L.parts[0];
          tIn.value = mainP.start.slice(11);
          tIn.style.cssText = 'flex:0 0 100px;padding:3px 6px';
          const reflow = function(){
            const nd = dIn.value || L.date;
            const nt = tIn.value || mainP.start.slice(11);
            const base = minutes(nt), oldBase = minutes(mainP.start.slice(11));
            L.parts.forEach(function(x){
              const off = x.main ? 0 : (minutes(x.start.slice(11)) - oldBase);
              x.start = nd + 'T' + hhmm(base + off);
            });
            L.parts.sort(function(a,b){ return a.start.localeCompare(b.start); });
            L.date = nd;
            renderHw();
          };
          dIn.onchange = (e)=>{ e.stopPropagation(); reflow(); };
          tIn.onchange = (e)=>{ e.stopPropagation(); reflow(); };
          dIn.onclick = (e)=>e.stopPropagation();
          tIn.onclick = (e)=>e.stopPropagation();
          hd.appendChild(dIn); hd.appendChild(tIn);
          const wd = document.createElement('span'); wd.className='hwSub';
          wd.textContent = '星期' + WD[(new Date(L.date).getDay()+6)%7];
          hd.appendChild(wd);
          const xB = document.createElement('button'); xB.className='btn danger';
          xB.style.cssText='padding:3px 9px;font-size:12px;margin-left:auto';
          xB.textContent='✕ 唔要呢堂';
          xB.onclick = (e)=>{ e.stopPropagation(); hwDraft[rule.id].splice(li,1); renderHw(); };
          hd.appendChild(xB);
          box.appendChild(hd);
          const pl = document.createElement('div'); pl.className='hwSub'; pl.style.padding='2px 10px 8px';
          pl.textContent = L.parts.map(function(x){
            const st = x.start.slice(11);
            return st + (x.dur ? ('–' + endHHMM(minutes(st) + x.dur)) : '') + ' ' + short(x.title,18);
          }).join('　→　');
          box.appendChild(pl);
          dv.appendChild(box);
        });
        const s1 = document.createElement('button'); s1.className='btn primary';
        s1.textContent = '⬆ 同步落時間表（' + drafts.length + ' 堂）';
        const s2 = document.createElement('button'); s2.className='btn';
        s2.textContent = '✕ 唔要呢批草稿';
        s1.onclick = (e)=>{ e.stopPropagation(); hwSyncDrafts(rule); };
        s2.onclick = (e)=>{ e.stopPropagation(); hwDraft[rule.id]=[]; renderHw(); };
        const sb = document.createElement('div'); sb.className='hwBar';
        sb.appendChild(s1); sb.appendChild(s2);
        dv.appendChild(sb);
        tools.appendChild(dv);
      }
      /* 收檔／拎返出嚟。擺喺展開之後先見到：呢個係一個諗清楚先做嘅動作，
         唔應該喺個列表度一撳就中。 */
      const rt = document.createElement('div');
      rt.style.cssText = 'margin-top:10px;padding-top:9px;border-top:1px dashed var(--line);display:flex;align-items:center;gap:9px;flex-wrap:wrap';
      const rtB = document.createElement('button');
      rtB.className = 'btn';
      rtB.style.cssText = 'padding:5px 11px;font-size:12.5px';
      rtB.textContent = rule.retired ? '↩ 拎返出嚟' : '📦 收檔（呢個課程完咗）';
      rtB.onclick = async (e)=>{
        e.stopPropagation();
        if(rule.retired){
          rule.retired = false; delete rule.retiredAt;
          save(); renderHw(); toast('拎返出嚟喇');
          return;
        }
        const nOpen = (board.pending||[]).filter(function(o){ return o.ruleId === rule.id; }).length;
        if(await confirmBox('收檔「' + (rule.name||rule.match||'呢個班') + '」？\n\n'
            + '· 唔會再由行事曆認呢個班嘅堂，亦都唔會再派新功課\n'
            + '· 已經有嘅堂同功課紀錄一律留返，隨時拎返出嚟\n'
            + (nOpen ? '\n⚠ 佢仲有 ' + nOpen + ' 份功課未做完，收檔之後嗰啲會由「未做完」度消失。' : ''))){
          rule.retired = true; rule.retiredAt = fmtDate(new Date());
          hwOpenRule = ''; hwArchOpen = true;   /* 攤開個archive，等佢見到部嘢去咗邊 */
          save(); renderHw(); toast('收咗檔，擺咗喺最底');
        }
      };
      rt.appendChild(rtB);
      const rtN = document.createElement('span');
      rtN.className = 'subnote';
      rtN.style.cssText = 'margin:0';
      rtN.textContent = rule.retired
        ? ('喺 ' + (rule.retiredAt || '之前') + ' 收咗檔。歷史紀錄仲喺度。')
        : '收檔＝唔再派新功課，但過往紀錄全部留返。';
      rt.appendChild(rtN);
      body.appendChild(rt);

      body.appendChild(tools);
      card.appendChild(body);
    }
    (rule.retired && archBody ? archBody : el).appendChild(card);
  });
  if(el._archWrap){ el.appendChild(el._archWrap); el._archWrap = null; }

  const si = $('hwSince'); if(si) si.value = state.ai.hwSince || '';
}


function renderHwRules(){
  const re = $('hwRules'); if(!re) return;
  re.innerHTML = '';
  const R = state.ai.hwRules || [];
  const cnt = $('hwCount'); if(cnt) cnt.textContent = R.length + ' 條';
  if(!R.length){
    re.innerHTML = '<p class="subnote">未有規矩。撳上面「⚡ 重設做預設規矩」載入 8 條常見班別。</p>';
    return;
  }
  const dueFamTxt = {before:'下一堂之前 … 日', after:'呢一堂之後 … 日', none:'唔使跟進'};
  const today = fmtDate(new Date());

  R.forEach(function(rule, ri){
    const _dm = dueMode(rule);        /* 舊格式（next／week…）喺呢度譯做家族＋日數 */
    const box = document.createElement('div');
    box.className = 'hwCard';
    box.style.borderLeftColor = (rule.on===false ? 'var(--q-grey)' : 'var(--accent)');
    if(rule.on===false) box.style.opacity = '.6';

    box.innerHTML =
      '<div class="aiRow" style="gap:8px;align-items:flex-end">' +
        '<div style="flex:2"><label>班別個名</label><input type="text" value="' + esc(rule.name||'') + '" data-hw="name" data-i="' + ri + '"></div>' +
        '<div style="flex:2"><label>上堂項目要含有（逗號＝而且）</label><input type="text" value="' + esc(rule.match||'') + '" data-hw="match" data-i="' + ri + '" placeholder="普通話,Zoom"></div>' +
        '<div style="flex:2"><label>但唔可以含有（逗號＝任何一個）</label><input type="text" value="' + esc(rule.not||'') + '" data-hw="not" data-i="' + ri + '" placeholder="功課,練習,特訓"></div>' +
      '</div>' +
      '<div class="aiRow" style="gap:8px;align-items:flex-end;margin-top:7px">' +
        '<div style="flex:2"><label>死線點計</label><select data-hw="due" data-i="' + ri + '">' +
          ['before','after','none'].map(function(k){ return '<option value="'+k+'"'+(_dm.fam===k?' selected':'')+'>'+dueFamTxt[k]+'</option>'; }).join('') +
        '</select></div>' +
        '<div style="flex:0 0 96px;min-width:auto"><label>幾多日</label>' +
          '<input type="number" min="0" max="60" step="1" value="' + _dm.n + '" data-hw="dueN" data-i="' + ri + '"' +
          (_dm.fam==='none' ? ' disabled' : '') + '></div>' +
        '<div style="flex:0 0 130px;min-width:auto"><label>上堂前幾多分鐘做</label><input type="number" min="0" step="5" placeholder="0＝唔指定" value="' + esc(rule.preMin==null?'':rule.preMin) + '" data-hw="preMin" data-i="' + ri + '"></div>' +
        '<div style="flex:1"><label>由邊日開始生效</label><input type="date" value="' + esc(rule.from||'') + '" data-hw="from" data-i="' + ri + '"></div>' +
        '<div style="flex:1"><label>到邊日為止（停咗就填）</label><input type="date" value="' + esc(rule.to||'') + '" data-hw="to" data-i="' + ri + '"></div>' +
        /* .aiRow>div 有 min-width:150px，所以呢格會俾人扯闊，個剔就同「開住」拉開晒。
           要明確 min-width:auto，再用 inline-flex 將剔同字綁實。 */
        '<div style="flex:0 0 auto;min-width:auto;padding-bottom:6px"><label style="display:inline-flex;align-items:center;gap:5px;white-space:nowrap;margin-bottom:0"><input type="checkbox" data-hw="on" data-i="' + ri + '"' + (rule.on===false?'':' checked') + ' style="margin:0">開住</label></div>' +
      '</div>';

    /* 即時預覽：呢條規矩而家認到邊幾堂。冇呢個，爸爸永遠唔知系統誤會咗邊個項目係一堂。 */
    const days = lessonDays(rule);
    const past = days.filter(function(e){ return e.start.slice(0,10) <= today; }).slice(-3);
    const futr = days.filter(function(e){ return e.start.slice(0,10) >  today; }).slice(0,2);
    const pv = document.createElement('div');
    pv.className = 'hwChain'; pv.style.marginTop = '8px';
    if(!days.length){
      pv.innerHTML = '<b style="color:var(--overdue)">⚠ 呢條規矩而家一堂都認唔到。</b>　' +
                     '行事曆入面冇項目夾到呢個條件，所以唔會派到功課。改一改「要含有」嗰幾個字試下。';
    }else{
      pv.innerHTML = '<b>認到 ' + days.length + ' 堂。</b>　' +
        (past.length ? '最近：' + past.map(function(e){ return e.start.slice(5,10)+' '+esc(short(e.title,14)); }).join('　·　') : '仲未上過') +
        (futr.length ? '　｜　將來：' + futr.map(function(e){ return e.start.slice(5,10); }).join('　·　') : '　｜　將來未排堂');
      /* 死線用真數據行一次俾佢睇。冇呢句，爸爸要改完、閂咗、返去功課板
         先知揀啱咗未——而嗰個係最容易揀錯嘅一格。 */
      const _lastD = (past.length ? past[past.length-1] : days[0]).start.slice(0,10);
      const _nxE = days.filter(function(e){ return e.start.slice(0,10) > _lastD; })[0];
      const _nxD = _nxE ? _nxE.start.slice(0,10) : '';
      const _pd = hwDueOf(rule, _lastD, _nxD);
      pv.innerHTML += '<br><b>死線點計：' + esc(dueDesc(rule)) + '</b>' +
        (_pd ? ('　→　' + _lastD + ' 嗰堂派嘅功課，死線 <b>' + _pd + '</b>' +
                (_nxD ? '（下堂 ' + _nxD + '）' : '（下堂未排，當一星期一堂計）'))
             : '　→　呢個班唔會派功課出嚟。');
    }
    box.appendChild(pv);

    const items = document.createElement('div'); items.style.marginTop='8px';
    (rule.items||[]).forEach(function(it, ii){
      const r2 = document.createElement('div'); r2.className='aiRow';
      r2.style.cssText='gap:6px;align-items:flex-end;margin-bottom:5px';
      r2.innerHTML =
        '<div style="flex:3"><label>上完堂要做</label><input type="text" value="' + esc(it.name||'') + '" data-hw="iname" data-i="' + ri + '" data-j="' + ii + '"></div>' +
        '<div style="flex:0 0 90px"><label>幾轉</label><input type="number" min="1" value="' + (it.times||1) + '" data-hw="itimes" data-i="' + ri + '" data-j="' + ii + '"></div>';
      const del = document.createElement('button'); del.className='btn danger';
      del.style.cssText='padding:5px 9px;font-size:12px;flex:0 0 auto'; del.textContent='✕';
      del.onclick = ()=>{ rule.items.splice(ii,1); save(); renderHw(); };
      r2.appendChild(del); items.appendChild(r2);
    });
    box.appendChild(items);

    const liveRule = ()=>{
      const arr = (state.ai && state.ai.hwRules) || [];
      return (rule.id && arr.filter(x=>x && x.id===rule.id)[0]) || arr[ri] || null;
    };
    const bar = document.createElement('div'); bar.className='hwBar';
    const addIt = document.createElement('button'); addIt.className='btn';
    addIt.textContent='＋ 加一件要做嘅嘢';
    addIt.onclick = ()=>{ const cur = liveRule(); if(!cur) return; cur.items = cur.items||[]; cur.items.push({name:'新功課', times:1}); save(); renderHw(); };
    const dup = document.createElement('button'); dup.className='btn';
    dup.textContent='⧉ 複製一條';
    dup.title='同一科有兩種堂（例如面授同 Zoom），或者開新學年嗰陣好用';
    dup.onclick = ()=>{
      const cur = liveRule(); if(!cur) return;
      const idx = state.ai.hwRules.indexOf(cur);
      const c = JSON.parse(JSON.stringify(cur)); c.id = uid(); c.name = (cur.name||'') + '（複製）';
      state.ai.hwRules.splice((idx>=0 ? idx : ri)+1, 0, c); save(); renderHw();
    };
    const delR = document.createElement('button'); delR.className='btn danger';
    delR.textContent='🗑 刪走';
    delR.onclick = async ()=>{
      const cur0 = liveRule() || rule;
      if(await confirmBox('刪走「' + (cur0.name||cur0.match||'') + '」呢條規矩？\n（個班只係暫停嘅話，建議改為熄咗「開住」，或者填「到邊日為止」，咁舊記錄唔會亂。）')){
        const cur = liveRule(); const idx = cur ? state.ai.hwRules.indexOf(cur) : -1;
        if(idx >= 0) state.ai.hwRules.splice(idx, 1); else state.ai.hwRules.splice(ri, 1);
        save(); renderHw(); }
    };
    bar.appendChild(addIt); bar.appendChild(dup); bar.appendChild(delR);
    box.appendChild(bar);
    re.appendChild(box);
  });

  re.querySelectorAll('[data-hw]').forEach(function(inp){
    inp.onchange = ()=>{
      const i=+inp.dataset.i, j=+inp.dataset.j, k=inp.dataset.hw;
      const rule = state.ai.hwRules[i]; if(!rule) return;
      if(k==='name') rule.name = inp.value.trim();
      else if(k==='match') rule.match = inp.value.trim();
      else if(k==='not') rule.not = inp.value.trim();
      /* ⚠ 舊值（next／sameday／week）本身冇日數。如果淨係寫低 rule.dueN 而唔
         升級 rule.due，dueMode() 就會照舊硬回 1／0／7——爸爸改咗個數字，
         畫面又跳返做原本嗰個，而且完全冇提示。所以兩個欄任何一個一郁，
         就一次過將呢條規矩寫返做新格式（家族 ＋ 日數）。 */
      else if(k==='due' || k==='dueN'){
        const cur = dueMode(rule);
        const fam = (k==='due') ? inp.value : cur.fam;
        let n = (k==='dueN') ? parseInt(inp.value,10) : cur.n;
        if(!isFinite(n)) n = (fam==='after') ? 7 : 1;
        rule.due  = fam;
        rule.dueN = (fam==='none') ? 0 : Math.max(0, Math.min(60, n));
      }
      else if(k==='from') rule.from = inp.value;
      else if(k==='to') rule.to = inp.value;
      else if(k==='on') rule.on = inp.checked;
      else if(k==='preMin') rule.preMin = Math.max(0, parseInt(inp.value,10)||0);
      else if(k==='iname'){
        /* ⚠ 完成／交叉記錄係用 `事件id::項目名` 做 key（見 hwKey）。
           淨係改個名唔搬 key，所有已經剔咗嘅堂就會一次過變返「未做」，
           而且冇任何提示。呢個係最容易中、又最難察覺嘅一種資料流失。
           所以：改名嗰刻順手將 hwDone／hwSkip 入面舊名嘅 key 全部搬去新名。 */
        const oldN = String(rule.items[j].name || '');
        const newN = inp.value.trim() || '功課';
        rule.items[j].name = newN;
        if(oldN && oldN !== newN){
          const moved = hwRenameItem(oldN, newN);
          if(moved) toast('順手搬咗 ' + moved + ' 條完成／交叉記錄過新名度');
        }
      }
      else if(k==='itimes') rule.items[j].times = Math.max(1, parseInt(inp.value,10)||1);
      save(); renderHw();
    };
  });
}

$('hwSinceGo').onclick = ()=>{
  ensureHw();
  state.ai.hwSince = $('hwSince').value || '';
  save(); renderHw();
  toast(state.ai.hwSince ? ('由 ' + state.ai.hwSince + ' 開始計，之前嘅堂唔會再派功課') : '已經清走限制');
};
$('hwSinceClr').onclick = ()=>{
  ensureHw(); state.ai.hwSince = ''; if($('hwSince')) $('hwSince').value=''; save(); renderHw();
};
try{ $('ncWd').innerHTML = WD.map(function(w,i){ return '<option value="'+i+'">星期'+w+'</option>'; }).join(''); }catch(e){}
document.querySelectorAll('#hwFilter button').forEach(function(b){
  b.onclick = ()=>{
    hwFilter = b.dataset.f;
    document.querySelectorAll('#hwFilter button').forEach(function(x){ x.classList.toggle('on', x===b); });
    renderHw();
  };
});
$('hwNewGo').onclick = ()=>{
  ensureHw();
  const t = $('hwNewTitle').value.trim();
  if(!t){ toast('未打練習個名'); return; }
  state.ai.hwTasks.push({id:uid(), kind:'parent', title:t,
    who:(($('hwNewWho')&&$('hwNewWho').value) || 'Charlotte'),
    times:Math.max(1, parseInt($('hwNewTimes').value,10)||1), done:0,
    due:$('hwNewDue').value || '', at:nowISO(), doneAt:''});
  $('hwNewTitle').value=''; $('hwNewTimes').value='1'; $('hwNewDue').value='';
  save(); renderHw(); toast('加咗一件練習俾佢');
};
/* ⬇ 匯出功課設定
   ⚠ 特登唔用現成嗰個「⬇ 匯出 JSON」：嗰個係成份 state.ai，入面有
   成個 Data Log（Charlotte 同 AI 嘅對話）、General Rules（出世日期）、
   用量同相機設定。想俾人睇下你啲功課規矩，唔應該連呢啲一齊交出去。
   呢度淨係出規矩同任務，而且喺份檔頂明寫咗有乜同冇乜。 */
function hwCfgMd(){
  ensureHw();
  const R = state.ai.hwRules || [], T = state.ai.hwTasks || [];
  const today = fmtDate(new Date());
  const L = [];
  L.push('# 功課設定匯出　' + today);
  L.push('');
  L.push('包含：班別總覽同規矩（' + R.length + ' 條）、一次性任務（' + T.length + ' 件）、'
         + '行事曆入面嘅堂、功課板實況。');
  L.push('**唔包含**：Data Log、同 AI 嘅對話、General Rules（出世日期）、用量、相機設定、行事曆。');
  L.push('');
  L.push('---');
  L.push('');
  /* 班別總覽：同畫面上「🎓 班別總覽」同一批數。
     ⚠ 唔可以淨係出規矩本身——「共幾多堂、最近一堂、下一堂」呢三樣係由
     行事曆算出嚟嘅，規矩入面一個字都冇。冇咗佢，睇份檔嘅人就唔知邊個班仲上緊、
     邊個班其實已經停咗但條規矩仲開住。 */
  L.push('## 一、班別總覽（邊啲堂上緊、最近一堂、下一堂）');
  L.push('');
  const nowS = (function(){ try{ return nowStr(); }catch(e){ return today + 'T00:00'; } })();
  const info = {};
  R.forEach(function(r){
    let days = [];
    try{ days = lessonDays(r) || []; }catch(e){ days = []; }
    const past = days.filter(function(e){ return String(e.start||'') <= nowS; });
    const futr = days.filter(function(e){ return String(e.start||'') >  nowS; });
    let p = null; try{ p = hwPattern(r); }catch(e){ p = null; }
    info[r.id] = {days:days, past:past, futr:futr, p:p};
  });
  L.push('| 班別 | 狀態 | 共幾多堂 | 最近一堂 | 下一堂 | 節奏 |');
  L.push('|---|---|---|---|---|---|');
  R.forEach(function(r){
    const v = info[r.id];
    const st = r.retired ? '📦 已完結' : (r.on === false ? '⏸ 熄咗' : '▶ 上緊');
    const last = v.past.length ? v.past[v.past.length-1] : null;
    const nx = v.futr[0] || null;
    L.push('| ' + (r.name || r.match || '（未命名）') +
      ' | ' + st +
      /* ⚠ 收咗檔嘅規矩，ruleMatches() 一律唔認堂，所以 days 一定係 0。
         照出「⚠ 認唔到堂 / 仲未上過」係講咗大話——嗰啲班明明上過好多堂，
         而且啲完成記錄仲喺度。收咗檔就唔好扮驗到嘢。 */
      ' | ' + (r.retired ? '（收咗檔，唔再認堂）'
                         : (v.days.length ? v.days.length : '⚠ 認唔到堂')) +
      ' | ' + (r.retired ? '—'
                         : (last ? (last.start.slice(0,10) + ' ' + last.start.slice(11)) : '仲未上過')) +
      ' | ' + (nx ? (nx.start.slice(0,10) + ' ' + nx.start.slice(11))
                  : (r.retired ? '—' : '**⚠ 未排下一堂**')) +
      ' | ' + (hwSchedTxt(r) || (v.p ? ('推算：逢星期' + v.p.weekday + ' ' + v.p.time +
                                        '　每 ' + v.p.interval + ' 日') : '—')) +
      ' |');
  });
  L.push('');
  L.push('## 二、班別規矩（上完邊堂 ➜ 派乜功課）');
  L.push('');
  if(!R.length) L.push('（一條都冇）');
  R.forEach(function(r, i){
    const days = (info[r.id] ? info[r.id].days.length : 0);
    L.push('### ' + (i+1) + '. ' + (r.name || '（冇名）') +
           (r.on === false ? '　【熄咗】' : '') + (r.retired ? '　【收咗檔】' : ''));
    L.push('- 認邊個字（**全部都要出現**）：`' + (r.match || '（空）') + '`');
    L.push('- 排除（任何一個出現就唔算）：`' + (r.not || '（空）') + '`');
    if(r.mainTitle) L.push('- 正堂標題要含：`' + r.mainTitle + '`');
    L.push('- 生效期：' + (r.from || '（不限）') + ' → ' + (r.to || '（不限）'));
    L.push('- 死線點計：' + dueDesc(r));
    L.push('- 而家認到 ' + days + ' 堂');
    /* ⚠ 淨係出一個數字，答唔到「係邊 33 堂」。而個數字大得離譜嗰陣，
       原因幾乎一定係 match 太闊，撈咗啲根本唔係上堂嘅格入嚟
       （放假、家長工作坊、爹哋嘅待辦、提醒）。要逐個標題攤出嚟先睇得到。 */
    try{
      const g2 = {};
      (state.events || []).forEach(function(e){
        if(isHwSlot(e)) return;
        let hit = false;
        try{ hit = ruleMatches(e, r); }catch(err){ hit = false; }
        if(!hit) return;
        const t2 = String(e.title || '（冇標題）').trim();
        g2[t2] = (g2[t2] || 0) + 1;
      });
      const ks = Object.keys(g2).sort(function(a,b){ return g2[b] - g2[a]; });
      if(ks.length){
        L.push('- 認到嘅標題（' + ks.length + ' 種）：');
        ks.forEach(function(t2){ L.push('  - ' + t2 + '　× ' + g2[t2]); });
        if(ks.length > 3){
          L.push('  - **⚠ ' + ks.length + ' 種標題。上面每一個都會被當成「上咗一堂」——' +
                 '包括放假、家長活動、提醒、爹哋嘅待辦。認得太闊就要收窄「認邊個字」，' +
                 '或者用「正堂標題要含」指定邊個先算正堂。**');
        }
      }
    }catch(e){ L.push('- （攤唔開啲標題：' + String(e && e.message || e).slice(0,60) + '）'); }
    const its = (r.items || []);
    if(!its.length) L.push('- 每堂派：（冇項目——即係認到堂都唔會派功課）');
    else{
      L.push('- 每堂派：');
      its.forEach(function(x){
        const st = hwItemStat(x.name || '功課');
        /* 交叉多過做完＝條規矩估錯咗。呢一句就係答「有冇嘢需要 adjust」。 */
        const bad = (st.skip > st.done && st.skip >= 3);
        L.push('  - ' + (x.name || '功課') + ' ×' + (x.times || 1) +
               '　（做完 ' + st.done + ' 堂 · 交叉 ' + st.skip + ' 堂）' +
               (bad ? '　**⚠ 交叉多過做完——呢件嘢唔似係每堂都派，唔應該硬掛喺條規矩度**' : ''));
      });
    }
    L.push('');
  });
  L.push('## 三、一次性任務（➕ 加一件練習／工作紙）');
  L.push('');
  if(!T.length) L.push('（一件都冇）');
  else{
    L.push('| 標題 | 邊個 | 進度 | 死線 | 加入 |');
    L.push('|---|---|---|---|---|');
    T.forEach(function(t){
      const need = Math.max(1, parseInt(t.times,10) || 1);
      const done = Math.max(0, parseInt(t.done,10) || 0);
      const late = (t.due && today > t.due && done < need) ? ' ⚠過期' : '';
      L.push('| ' + (t.title || (t.kind === 'sheet' ? ('工作紙 #' + t.sheetNo) : '（冇名）')) +
             ' | ' + (t.who || '') + ' | ' + done + '/' + need +
             ' | ' + (t.due || '—') + late +
             ' | ' + String(t.at || '').slice(0,10) + ' |');
    });
  }
  L.push('');
  /* ⚠ 呢一段係頭一版匯出嘅盲點：頭三段全部由**規矩**出發，
     所以行事曆入面有堂但冇規矩認嘅（例如新學校啲科），一個字都唔會出現。
     而真正嘅風險係反方向嗰邊：一個太闊嘅 match（例如淨係一個「中文」）
     會喺新時間表一入行事曆嗰刻，靜靜雞認晒學校啲堂，跟住派幾十件功課出嚟。 */
  L.push('## 四、行事曆入面嘅堂（邊啲有規矩認、邊啲冇）');
  L.push('');
  try{
    const d0 = new Date(); d0.setDate(d0.getDate() - 60);
    const d1 = new Date(); d1.setDate(d1.getDate() + 30);
    const from = fmtDate(d0), to = fmtDate(d1);
    const evs = (state.events || []).filter(function(e){
      const d = String(e && e.start || '').slice(0,10);
      return d >= from && d <= to && !isHwSlot(e);
    });
    const grp = {};
    evs.forEach(function(e){
      const t = String(e.title || '（冇標題）').trim();
      (grp[t] = grp[t] || []).push(e);
    });
    const keys = Object.keys(grp).sort(function(a,b){ return grp[b].length - grp[a].length; });
    L.push('（' + from + ' 至 ' + to + '，唔計做功課嗰啲時段。共 ' + keys.length + ' 種標題）');
    L.push('');
    L.push('| 堂嘅標題 | 幾多堂 | 邊條規矩認咗佢 | 每堂派幾多件 |');
    L.push('|---|---|---|---|');
    keys.forEach(function(t){
      const hit = R.filter(function(r){
        return grp[t].some(function(e){ try{ return ruleMatches(e, r); }catch(err){ return false; } });
      });
      let who, cnt;
      if(!hit.length){ who = '○ 冇（唔會派功課）'; cnt = '0'; }
      else if(hit.length > 1){
        who = '⚠⚠ **撞咗**：' + hit.map(function(r){ return r.name || r.match; }).join(' ＋ ');
        cnt = hit.reduce(function(a,r){ return a + (r.items||[]).length; }, 0) + '（加埋）';
      }else{ who = hit[0].name || hit[0].match; cnt = String((hit[0].items||[]).length); }
      L.push('| ' + t + ' | ' + grp[t].length + ' | ' + who + ' | ' + cnt + ' |');
    });
    /* 未爆但一定會爆嘅：match 淨係一個字，而嗰個字係學校科目名。 */
    /* ⚠ 唔可以叫 SUBJ：學習角嗰邊已經有一個 const SUBJ（科目物件 array）。
       同名唔同意思，就算 block scope 遮得住，下一個人一樣會睇錯。 */
    const SUBJ_WORDS = ['中文','英文','數學','常識','人文','科學','音樂','視藝','體育',
                        '普通話','電腦','戲劇','舞蹈','閱讀','圖書'];
    const risky = R.filter(function(r){
      if(r.retired || r.on === false) return false;
      const m = splitCsv(r.match);
      return m.length === 1 && SUBJ_WORDS.indexOf(m[0]) >= 0;
    });
    if(risky.length){
      L.push('');
      L.push('**⚠ 高風險（而家未爆，但學校時間表一入行事曆就會爆）**：');
      risky.forEach(function(r){
        L.push('- 「' + (r.name || '') + '」認嘅字係 `' + r.match +
               '`，得一個字，而且係學校科目名。學校任何一堂叫呢個名，都會被佢認咗，' +
               '每堂派 ' + ((r.items||[]).length) + ' 件。');
      });
    }
  }catch(e){ L.push('（掃唔到行事曆：' + String(e && e.message || e).slice(0,80) + '）'); }
  L.push('');
  L.push('## 五、而家個功課板實際出緊乜');
  L.push('');
  try{
    const b = homeworkBoard();
    L.push('未做完 ' + b.pending.length + ' 件（其中 ' +
           b.pending.filter(function(x){ return x.overdue; }).length + ' 件過咗期）、' +
           '啱啱做完 ' + b.done.length + ' 件、交叉咗 ' + b.skipped.length + ' 件。');
    L.push('');
    b.pending.forEach(function(o){
      L.push('- ' + (o.overdue ? '⚠ ' : '') + o.label +
             '　' + o.done + '/' + o.need +
             '　死線 ' + (o.due || '—') +
             '　來源：' + ({class:'班別規矩', parent:'爹哋加', sheet:'工作紙'}[o.src] || o.src) +
             (o.fromClass ? ('（' + o.classDate + ' ' + o.fromClass + '）') : ''));
    });
  }catch(e){ L.push('（算唔到：' + String(e && e.message || e).slice(0,80) + '）'); }
  return L.join('\n');
}
$('hwCfgExport').onclick = function(){
  try{
    const md = hwCfgMd();
    const blob = new Blob([md], {type:'text/markdown;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = '功課設定_' + fmtDate(new Date()) + '.md';
    document.body.appendChild(a); a.click();
    setTimeout(function(){ try{ a.remove(); URL.revokeObjectURL(url); }catch(e){} }, 4000);
    toast('匯出咗（淨係規矩同任務，冇 Data Log）');
  }catch(e){ toast('匯出唔到：' + String(e && e.message || e).slice(0,70)); }
};
$('hwSeed').onclick = async ()=>{
  ensureHw();
  /* 改咗做「取代」而唔係「加落去」。之前 concat 會愈撳愈多重複規矩，
     一個班派幾份一樣嘅功課，張清單就廢咗。 */
  if(state.ai.hwRules.length && !(await confirmBox(
     '呢個會用預設嗰 8 條規矩，換走你而家嗰 ' + state.ai.hwRules.length + ' 條。\n' +
     '（已經剔咗做完／交叉咗嘅記錄唔會郁，想連記錄一齊清就撳「🧹 清空所有功課記錄」。）\n確定？'))) return;
  state.ai.hwRules = defaultHwRules();
  save(); renderHw();
  toast('已經重設。留意每條規矩下面嘅預覽，睇下認到嘅堂啱唔啱。');
};
$('hwWipe').onclick = async ()=>{
  ensureHw();
  const b = homeworkBoard();
  /* 超級清除：四種狀態一次過清光。分兩重確認，因為冇得還原。 */
  const ok1 = await confirmBox(
    '💥 超級清除 —— 四種狀態一次過清光\n\n' +
    '而家有：\n' +
    '· 未做完　　' + b.pending.filter(function(x){ return !x.overdue; }).length + ' 件\n' +
    '· 過咗期　　' + b.pending.filter(function(x){ return x.overdue; }).length + ' 件\n' +
    '· 已經做完　' + b.done.length + ' 件\n' +
    '· 交叉咗　　' + b.skipped.length + ' 件\n\n' +
    '全部會消失，包括爸爸加嘅練習同派咗嘅工作紙。\n' +
    '同時會將「由邊日開始計功課」設做今日，所以今日之前上過嘅堂唔會再彈功課返出嚟。\n\n' +
    '唔會郁：班別規矩、行事曆、Data Log。\n\n繼續？');
  if(!ok1) return;
  const ok2 = await confirmBox('最後確認：呢個動作冇得還原。\n\n真係要由零開始？');
  if(!ok2) return;
  state.ai.hwDone = {};
  state.ai.hwSkip = {};
  state.ai.hwTasks = [];
  state.ai.hwSince = fmtDate(new Date());
  hwDraft = {};
  save(); renderHw();
  toast('💥 全部清光咗。由今日 (' + state.ai.hwSince + ') 重新開始。');
};

/* ＋ 開一個新班別：一次過建規矩、按星期幾排晒堂、寫入時間表 */
/* ⚠ 剔咗「時間表已經排好」之後，ncTitle 就唔再係用嚟整格嘅標題，
   而係直接變咗條規矩嘅 match（認邊個字）。個 label 唔跟住變嘅話，
   人就會照住「標題」兩個字填成句「Charlotte 港同小學（全日制）」，
   結果只認到一半嘅堂。（我自己讀 code 嗰陣都撞到呢個。） */
(function(){
  const ck = $('ncNoEvents'), lb = $('ncTitleLbl'), tt = $('ncTitle');
  if(!ck || !lb) return;
  const sync = function(){
    if(ck.checked){
      lb.textContent = '認邊個字（時間表嗰個標題含有嘅字）';
      if(tt) tt.placeholder = '例如：港同　←　填一兩個字就得，唔好填成句';
    }else{
      lb.textContent = '時間表用嘅標題';
      if(tt) tt.placeholder = '例如：Charlotte 常識科';
    }
  };
  ck.addEventListener('change', sync);
  sync();
})();
$('ncGo').onclick = ()=>{
  ensureHw();
  const name = $('ncName').value.trim();
  const title = $('ncTitle').value.trim() || name;
  const from = $('ncFrom').value, to = $('ncTo').value;
  const wd = parseInt($('ncWd').value,10);
  const time = $('ncTime').value || '16:00';
  const gap = Math.max(1, parseInt($('ncGap').value,10)||7);
  const due = $('ncDue').value;
  let dueN = parseInt($('ncDueN') && $('ncDueN').value, 10);
  if(!isFinite(dueN)) dueN = (due === 'after') ? 7 : 1;
  dueN = Math.max(0, Math.min(60, dueN));
  const noEv = !!($('ncNoEvents') && $('ncNoEvents').checked);
  if(!name){ toast('班別名要填'); return; }
  if(!noEv){
    if(!from || !to){ toast('班別名、由邊日、排到邊日都要填'); return; }
    if(to < from){ toast('「排到邊日」要遲過「由邊日開始」'); return; }
  }
  /* 剔咗「時間表已經排好」＝淨係開規矩。規矩係靠標題認返時間表上面已經有嘅格，
     所以唔使、亦都唔應該再排新格出嚟，否則就會同原本嗰啲撞晒。 */
  if(noEv){
    const items0 = $('ncItems').value.split(/[,，]/).map(function(x){ return x.trim(); })
                     .filter(Boolean).map(function(n){ return {name:n, times:1}; });
    state.ai.hwRules.push({id:uid(), name:name, match:title, not:HW_DEFAULT_NOT,
      due:(items0.length ? due : 'none'), dueN:dueN, on:true, from:from||'', to:'', items:items0});
    save();
    $('ncName').value=''; $('ncTitle').value=''; $('ncItems').value='';
    renderHw();
    const hit = lessonDays(state.ai.hwRules[state.ai.hwRules.length-1]).length;
    toast(hit ? '開好規矩「' + name + '」，喺時間表認返到 ' + hit + ' 堂'
              : '開好規矩「' + name + '」，但一堂都認唔到——去「班別總覽」改「上堂項目要含有」試下');
    return;
  }
  /* 由 from 起,搵第一個係指定星期幾嘅日子 */
  let d = new Date(from);
  let guard = 0;
  while(((d.getDay()+6)%7) !== wd && guard++ < 14) d.setDate(d.getDate()+1);
  const made = [];
  guard = 0;
  while(fmtDate(d) <= to && guard++ < 200){
    made.push(fmtDate(d) + 'T' + time);
    d.setDate(d.getDate() + gap);
  }
  if(!made.length){ toast('喺呢個範圍入面排唔到堂'); return; }
  const who   = ($('ncWho') && $('ncWho').value) || 'Charlotte';
  const dur   = Math.max(0, parseInt($('ncDur')  && $('ncDur').value, 10)  || 0);
  const esc   = (($('ncEsc')   && $('ncEsc').value)   || '').trim();
  const place = (($('ncPlace') && $('ncPlace').value) || '').trim();
  const pre   = Math.max(0, parseInt($('ncPre')  && $('ncPre').value, 10)  || 0);
  const post  = Math.max(0, parseInt($('ncPost') && $('ncPost').value, 10) || 0);
  const mk = function(st, en, tt, col){
    state.events.push({id:uid(), title:tt, start:st, endOverride:en||null, sop:'',
      color:col||'', templateId:null, planned:true, done:false, hwSlot:false});
  };
  made.forEach(function(st){
    const day = st.slice(0,10), t0 = minutes(st.slice(11));
    /* 去程：喺上堂之前 */
    if(pre > 0){
      mk(day + 'T' + hhmm(t0 - pre), hhmm(t0),
         (esc ? esc + '帶' + who : who) + '去' + (place || '上堂'), 'sky');
    }
    mk(st, dur > 0 ? hhmm(t0 + dur) : null, title);
    /* 返程：喺散堂之後 */
    if(post > 0){
      const t1 = t0 + (dur > 0 ? dur : 0);
      mk(day + 'T' + hhmm(t1), hhmm(t1 + post),
         (esc ? esc + '帶' + who : who) + '返屋企', 'sky');
    }
  });
  const items = $('ncItems').value.split(/[,，]/).map(function(x){ return x.trim(); })
                  .filter(Boolean).map(function(n){ return {name:n, times:1}; });
  state.ai.hwRules.push({id:uid(), name:name, match:title, not:HW_DEFAULT_NOT,
    due:(items.length ? due : 'none'), dueN:dueN, on:true, from:from, to:'', items:items});
  save(); try{ renderCal(); }catch(e){}
  $('ncName').value=''; $('ncTitle').value=''; $('ncItems').value='';
  if($('ncPlace')) $('ncPlace').value='';
  renderHw();
  const extra = (pre>0?1:0) + (post>0?1:0);
  toast('開好「' + name + '」，排咗 ' + made.length + ' 堂'
        + (extra ? '，連埋前後交通共 ' + (made.length*(1+extra)) + ' 格' : '') + '落時間表');
};

$('hwAdd').onclick = ()=>{
  ensureHw();
  state.ai.hwRules.push({id:uid(), match:'', due:'before', dueN:1, items:[{name:'功課', times:1}]});
  save(); renderHw();
};

/* 📚 學習角：由「逐條餵」改為「濃縮一句」。
   點解唔逐條餵：佢一個下晝入三五次，最近 14 條就俾呢啲霸晒，
   真正重要嗰啲（你糾正過乜、佢有咩習慣）會俾擠走。
   點解唔一刀剔走：佢啱啱學過乜，對排程同傾偈都有用。
   ⚠ 只數 Charlotte 自己嗰啲。爹哋試機嗰幾條唔應該算落佢頭上。
   ⚠ 一個字內容都唔畀——個 AI 由頭到尾冇睇過嗰條 link 入面有乜。 */
function hubBriefLine(log, now){
  const all = (Array.isArray(log) ? log : []).filter(function(x){
    return x && x.type === 'hub' && (x.kind || '') === 'open' && x.by !== 'dad';
  });
  if(!all.length) return '';
  const today = fmtDate(now);
  let n = 0;
  all.forEach(function(x){ try{ if(fmtDate(new Date(x.at)) === today) n++; }catch(e){} });
  const last = all[all.length - 1];
  const nm = String(last.text || '').replace(/^[^《]*《/, '').replace(/》.*$/, '');
  return '\n【📚 學習角——你淨係知道佢入過邊度，入面嘅內容你一個字都睇唔到】\n'
    + '今日入咗 ' + n + ' 次，總共 ' + all.length + ' 次。'
    + (nm ? ('最近一次係《' + nm + '》。') : '')
    + '\n佢問起入面嘅內容：照直講你睇唔到，叫佢去「📚 學習角」自己開返。唔准靠估，唔准作。';
}

function ctxText(){
  ensureAI();
  const now = new Date();
  const L = [];
  L.push('【而家係】'+fmtDate(now)+' '+fmtTime(now)+'（星期'+WD[(now.getDay()+6)%7]+'）');
  /* 佢幫你改咗嘅名。有呢欄就代表個名係真嘅、記得住嘅，唔准再講「我冇名」。 */
  const _nick = (typeof APP.nickGet === 'function') ? APP.nickGet() : null;
  if(_nick) L.push('【你嘅名】' + _nick.name + '（' + (_nick.by||'佢') + ' 喺 ' + _nick.at + ' 幫你改嘅，一直記住）');

  /* 任務提醒要用到：而家呢個時段本來應該做緊乜、做完未 */
  const nowEvs = currentSlotEvents();
  L.push('\n【而家呢個時段應該做緊】\n' + (nowEvs.length
    ? nowEvs.map(function(e){
        const rng = e.start.slice(11) + (e.endOverride ? '–'+e.endOverride : '');
        const st = e.planned ? (e.done ? '已經確認做咗' : '仲未確認做咗') : (e.done ? '已完成' : '狀態不明');
        return '- '+e.title+'（'+rng+'）：'+st;
      }).join('\n')
    : '（呢一刻行事曆冇排嘢——即係唔准提任務，亦都唔准自己作一件出嚟）'));

  /* 相機狀態：等模型嘅行為同 app 嘅硬規則對得上，唔會一個話得一個話唔得 */
  if(isGuestNow()){
    const hwNow = APP.hwSlotNow ? APP.hwSlotNow() : null, cs = APP.camState ? APP.camState() : {lock:false};
    L.push('\n【而家係咪功課時段】' + (hwNow
      ? '係——做緊「' + hwNow.title + '」。相機呢一刻淨係用嚟讀字同講返條題目問乜，唔准解題、唔准示範類似題。'
      : '唔係。相機可以照第 96 至 99 條當好奇心工具用。'));
    const q = APP.camQuota ? APP.camQuota() : {used:0,daily:20,left:10,batch:10,frozen:false,freezeLeft:0};
    /* ⚠️ camAfterShot() 訪客模式係每張都計，唔理係咪功課時段（見佢自己嗰行註解）。
       呢句以前寫「今日功課時段影咗 N 張」，同真正計法對唔上；而第 71 條會叫 AI
       主動報返呢個數俾 Charlotte 聽，即係借住 AI 把口講咗句唔準確嘅嘢。 */
    L.push('【相機額度】今日總共影咗 ' + q.used + '／' + q.daily + ' 張（計晒所有相，唔淨止功課時段）。'
      + (q.frozen ? ('而家凍結緊，仲有 ' + (APP.fmtLeftMin ? APP.fmtLeftMin(q.freezeLeft) : '') + ' 先可以再影。')
                  : ('呢一輪仲剩 ' + q.left + ' 張。'))
      + '規矩係：一輪 ' + q.batch + ' 張，影夠就抖 ' + Math.round((APP.camFreezeMin ? APP.camFreezeMin() : 180)/60)
      + ' 個鐘，之後再俾多一輪，全日封頂 ' + q.daily + ' 張。'
      + '　⚠ 剩返 2 張或者以下，你一定要喺回應入面主動講返俾佢聽仲有幾多張、同埋用完之後會點'
      + '（要抖幾耐、幾時再有）。唔准等到冇咗先講。語氣要似朋友報數，唔係警告。');
    if(cs.lock) L.push('【相機狀態】已經鎖咗，要爹哋媽咪解鎖。佢再想影相就溫柔咁講返呢件事，唔好扮唔知，亦都唔好嬲。');
  }

  const r = (state.ai.rules||'').trim();
  L.push('\n【General Rules ── 用戶偏好（最高優先，一定要跟）】\n' + (r || '（暫時未有，靠下面嘅歷史自己推斷）'));

  /* 課後功課：由規矩自動推算出嚟，唔使人手輸入。呢個係佢最想 AI 幫手嗰樣。 */
  const hw = pendingHomework();
  L.push('\n【課後功課：仲未做完（自動由「上完邊堂要跟進乜」推算）】\n' + (hw.length
    ? hw.map(function(h){
        const slot = hwSlotOf(h.key, h.label, h);
        return '- ' + h.label + (h.need>1 ? '（做咗 '+h.done+'／'+h.need+' 轉）' : '')
             + (h.src==='class'
                 ? '　←　' + h.classDate + ' 上咗「' + h.fromClass + '」'
                   + (h.nextClass ? '，下堂 ' + h.nextClass : '')
                 : '　←　' + h.sub)
             + (h.due ? '，死線 ' + h.due : '')
             + (h.overdue ? '　⚠ 已經過咗期' : '')
             + (slot ? '　🗓 已經排咗 ' + slot.start.replace('T',' ') + ' 做' : '　🗓 未排時間')
             + (slot && (parseInt(slot.hwPush,10)||0) >= 2
                 ? '　⏭ 已經褪咗 ' + slot.hwPush + ' 次（用戶有佢自己嘅理由，唔准催、唔准評論佢褪；'
                   + '不過如果佢叫你幫手排時間，就揀個鬆動啲、成功率高啲嘅時段，唔好又再排喺已經好逼嗰日）'
                 : '');
      }).join('\n')
    : '（全部跟進都做完咗，唔好作一件出嚟提佢）')
    + '\n註：用戶叫你幫手安排做功課嘅時間嗰陣，就用返上面呢張清單，'
    + '死線越近／已經過咗期嘅越優先。開嘅項目 title 一定要係「做功課：<功課個名>」呢個格式，'
    + '系統見到呢個格式就知道嗰格係做功課，唔會當佢係一堂而再派多一份新功課出嚟。');

  /* 欠住未做嘅嘢。擺喺 General Rules 之後、其他歷史之前，因為呢個係要即刻跟進嘅。 */
  const pend = pendingItems(14, 20);
  L.push('\n【仲欠住未做／未確認做咗（過去 14 日）】\n' + (pend.length
    ? pend.map(function(e){
        const due = e._nextSame
          ? '　⚠ 下次同一件事：' + e._nextSame.replace('T',' ') + '（即係最遲要喺嗰陣之前做完）'
          : '';
        return '- ' + e.start.replace('T',' ') + '（星期' + wdOf(e.start.slice(0,10)) + '）'
             + e.title + '：仲未撳過「確認做咗」' + due;
      }).join('\n')
    : '（冇欠嘢，全部都確認咗做咗）')
    + '\n註：呢度列嘅係「冇人撳過確認」，唔一定真係未做——可能做咗但冇撳。所以提嘅時候要問「做咗未」，唔好一口咬定佢冇做。');

  const tpl = allTasks().map(x => (x.path ? x.path+' › ' : '') + x.node.name).slice(0,80);
  L.push('\n【現有任務模板（如果用戶講嘅嘢對得上，標題就用返模板個名）】\n' + (tpl.length ? tpl.map(s=>'- '+s).join('\n') : '（冇）'));

  const hb = habits(25);
  L.push('\n【歷史習慣統計】\n' + (hb.length
    ? hb.map(h=>'- '+h.name+'：做過 '+h.n+' 次，慣常時間 '+h.med+'（範圍 '+h.lo+'–'+h.hi+'），多數喺 '+(h.wd||'無固定')+'，最近一次 '+h.last).join('\n')
    : '（未有歷史記錄）'));

  const nw = nowStr();
  const past = (state.events||[]).filter(e=>e.start<=nw).sort((a,b)=>b.start.localeCompare(a.start)).slice(0,30).reverse();
  L.push('\n【最近 30 條已發生記錄】\n' + (past.length
    ? past.map(e=>'- '+e.start.replace('T',' ')+'（星期'+wdOf(e.start.slice(0,10))+'）'+e.title).join('\n')
    : '（冇）'));

  const up = (state.events||[]).filter(e=>e.start>nw).sort((a,b)=>a.start.localeCompare(b.start)).slice(0,60);
  L.push('\n【將來已經排好嘅嘢（要避開撞時間；move／delete 就抄返個 id）】\n' + (up.length
    ? up.map(e=>'- [id:'+e.id+'] '+e.start.replace('T',' ')+' '+e.title+(e.endOverride? ' → '+e.endOverride : '')).join('\n')
    : '（冇）'));

  /* 「已消化」機制正式接通：genRules() 提煉完會將 90 日前嘅 log 標記 digested，
     代表佢哋嘅內容已經寫咗入 General Rules，唔使再逐條餵一次。
     保險位：如果全部都 digested（例如好耐冇傾過偈），就照舊攞返最新嗰批，
     唔好搞到成段「最近嘅對話同糾正」變空白。 */
  /* 主人對話（owner-chat）剔走：入面可能有 API key、屋企私事、大人之間嘅事，
     唔應該餵返做 context——訪客模式之下呢段 context 係俾 Charlotte 嗰個 AI 讀嘅。 */
  /* 📖 聽故事：報返有邊幾篇，但**一個字內容都唔畀**。
     點解要報：唔報嘅話佢喺傾偈度問「今日有咩故事」，個 AI 唔知有呢樣嘢存在，
     就會靠估，甚至作一篇出嚟氹佢——直接撞北極星第二條。
     報咗篇名，佢就有嘢可以指返轉頭：叫佢去學習角撳返嗰篇。
     兩邊唔互通內容係預咗嘅，但要做得到互相 referral，唔好夾硬作。 */
  let _stL = '（暫時攞唔到）';
  try{
    const _sp = (typeof window.storyPublic === 'function' ? window.storyPublic() : []).slice(0, 3);
    _stL = _sp.length
      ? _sp.map(function(s){
          const _d = new Date(s.outAt || s.at || '');
          return '- 《' + (s.title || '') + '》' +
                 (isNaN(_d.getTime()) ? '' : '（' + fmtDate(_d) + ' 擺出）');
        }).join('\n')
      : '（爹哋暫時一篇都未擺出嚟）';
  }catch(e){}
  L.push('\n【❓ 點樣用】\n個 app 有粒「❓ 點樣用」掣，佢喺嗰度問「我想做 X，撳邊度」會有另一份說明答佢。' +
         '你呢邊冇嗰份說明，所以佢問你介面點撳嘅時候，唔准靠估一個掣出嚟——叫佢撳「❓ 點樣用」問返嗰度。');
  L.push('\n【📖 聽故事——你淨係知道有邊幾篇，篇入面寫乜、佢喺嗰邊同 AI 傾過乜，你一個字都睇唔到】\n'
    + _stL
    + '\n佢問起故事嘅內容或者佢喺嗰邊傾過嘅嘢：照直講你睇唔到，叫佢去「📚 學習角」撳「📖 聽故事」喺嗰度問返。唔准靠估，唔准作。');
  /* 📕 睇書：同聽故事一樣，報返有邊幾本，一個字內容都唔畀。
     唔報嘅話佢喺傾偈度問「本書講乜」，個 AI 唔知有呢樣嘢存在就會靠估——
     直接撞北極星第二條。（睇得到內容係第三期嘅嘢，而家一版都睇唔到。） */
  try{
    const _bk = (Array.isArray(state.books) ? state.books : [])
      .filter(function(b){ return b && b.st === 'live' && b.title; }).slice(0, 6);
    if(_bk.length) L.push('\n【📕 睇書——你淨係知道爹哋擺咗邊幾本出嚟，入面寫乜你一個字都睇唔到】\n'
      + _bk.map(function(b){ return '- 《' + b.title + '》'; }).join('\n')
      + '\n佢問起本書入面嘅內容：照直講你睇唔到，叫佢去「📚 學習角」撳「📕 睇書」自己揭。唔准靠估，唔准作。');
  }catch(e){}
  /* 學習角唔再逐條餵，改為濃縮一句。擺喺呢度＝同聽故事、睇書兩段 referral 一齊，
     三樣嘅形狀一致：報返佢去過邊度，一個字內容都唔畀。 */
  try{ const _hb = hubBriefLine(state.ai && state.ai.log, now); if(_hb) L.push(_hb); }catch(e){}

  /* 📖 聽故事嘅記錄一樣要剔走，但理由同 owner-chat 唔同：
     佢唔係私隱問題，係「呢啲唔係佢哋屋企嘅習慣」。餵返入去嘅話，
     最近 14 條好易俾「聽咗一篇故事」佔晒，真正嘅糾正記錄反而擠咗出去。
     記錄照樣留喺 Data Log 俾爹哋睇（北極星 6），淨係唔餵返個 AI。 */
  const _all = (state.ai.log||[]).filter(function(x){
    if(!x) return true;
    if(x.type === 'story' || x.type === 'help' || x.type === 'book' || x.type === 'hub') return false;
    /* ⚠ kidplan **唔剔**：佢自己排咗啲乜，正正係 AI 排程要知嘅嘢。
       story 剔係因為嗰啲唔係屋企習慣；呢啲係。 */
    return (x.kind || (x.meta||{}).kind) !== 'owner-chat';
  });
  const _fresh = _all.filter(x=>x && !x.digested);
  const lg = (_fresh.length ? _fresh : _all).slice(-14);
  L.push('\n【最近嘅對話同糾正（要學返嚟）——注意：呢度只係 Data Log 最近 ' + lg.length
    + ' 條嘅節錄（每條剪剩 220 字），全份 Data Log 共 ' + _all.length
    + ' 條，入面有家長寫低嘅背景資料】\n' + (lg.length
    ? lg.map(x=>'- ('+(TYPE_NAME[x.type]||x.type)+') '+short(x.text,220)).join('\n')
    : '（冇）'));

  return L.join('\n');
}

/* ---------- 4. Prompt ---------- */
const SYS_PLAN = [
'你係一個「日程排程助手」，服務一位講廣東話嘅香港用戶。',
'工作：讀用戶一段自然語言，變成具體嘅行事曆項目，用 JSON 交返出嚟。',
'',
'鐵則：',
'1) 只可以輸出一個 JSON object。唔准有任何開場白、解釋、markdown 圍欄。',
'2) 用戶有講明日期／時間 → 一定要照跟，唔准擅自改。',
'3) 用戶冇講時間 → 根據 General Rules 同歷史習慣統計推斷佢通常幾點做，並喺 reason 講明證據（例如：你過去 8 次跑步都係 07:00 左右）。',
'4) 用戶冇講日期 → 揀最合理嗰日（通常係今日剩返嘅時間、或者聽日），同樣要喺 reason 解釋。',
'5) 唔好排喺已經過去嘅時間。除非用戶明顯係「記錄返啱啱做完嘅嘢」，嗰陣 done 先設 true。',
'6) 盡量避開「將來已經排好嘅嘢」。真係避唔到就照排，但要喺 reason 講明會撞邊件。',
'7) 「每日／每朝／連續幾日／一至五」呢類重覆，逐日開一件 item。用戶冇講幾耐就預設 7 日，並喺 reply 講返你預設咗幾多日。',
'8) title 要短、名詞化（例如「跑步」「同陳生開會」），唔好成句照抄用戶啲字。',
'9) 用戶想改時間 → action="move"；想取消 → action="delete"，兩者都要填返上面清單嗰個 id。',
'10) reply 一定要用廣東話口語，逐件講清楚你安排咗幾時做乜，例如：「幫你安排咗 7月25號（星期六）09:00 跑步」。',
'10c) 所有輸出一律使用繁體中文（Traditional Chinese），嚴禁使用簡體字。',
'11) 用戶叫你幫細路排做功課嘅時間（例如「星期日幫佢排晒啲未做嘅功課」）：照【課後功課：仲未做完】嗰欄嚟排，一件功課開一格。',
'11a) title 一定要用「做功課：<功課個名>」呢個格式，例如「做功課：速算練習簿」。呢個格式好重要——系統靠佢分辨「做功課嘅時段」同「上堂嘅時段」，寫錯咗就會當咗係新一堂，再派多一份功課出嚟，越滾越多。',
'11b) 次序：已經過咗期嘅排最前，跟住死線最近嗰啲。已經寫住「已經排咗」嘅唔使再排一次。',
'11c) 一格通常 30 至 45 分鐘，兩格之間要留最少 15 分鐘唞。一日唔好排多過三至四格功課——細路連續坐兩三個鐘，後面嗰啲係做嚟交數，冇效果。',
'11d) 要順住佢嘅作息：食飯、沖涼、練琴、出街嗰啲已經排咗嘅嘢一律避開。朝早頭腦最清，最難嗰份（例如數學）排朝早；下晝攰啲，排抄寫、預習、工作紙呢類。夜晚 8 點之後唔好排新嘅硬嘢。',
'11e) 喺 reply 度講返你點解咁排（邊份最急、點解排喺嗰個時段），唔好淨係列一堆時間出嚟。',
'10b) 如果用戶要求嘅唔係排程，而係管理操作（例如：copy 任務去工作模板、整理分類、按 structure 排好），喺 reply 入面講明你暫時做唔到呢類操作，建議佢用左邊嘅工作模板手動操作，或者分開多次講。',
'11) 一次最多 30 件 item。真係要更多就喺 reply 講明剩返嗰啲要佢再講一次。',
'',
'必須跟足呢個 JSON 格式：',
'{',
'  "reply": "用廣東話講返你安排咗啲乜，一至三句",',
'  "items": [{',
'    "action": "add 或 move 或 delete",',
'    "id": "淨係 move／delete 先填，抄返清單嘅 id；add 就填空字串",',
'    "title": "項目名",',
'    "date": "YYYY-MM-DD",',
'    "time": "HH:MM（24 小時制）",',
'    "end": "HH:MM，有明確時長先填，否則空字串",',
'    "color": "red=緊急又重要／amber=重要唔緊急／blue=緊急唔重要／grey=兩樣都唔係／空字串=唔標色",',
'    "sop": "用戶有講步驟或要點就放呢度（Markdown），冇就空字串",',
'    "reason": "點解揀呢日呢個時間，一句廣東話",',
'    "confidence": 0.85',
'  }],',
'  "learned": ["今次新學到、值得長期記低嘅用戶偏好；冇就空陣列"]',
'}'
].join('\n');

const SYS_RULE = [
'你係一個負責總結「用戶排程偏好」嘅助手。',
'輸入：用戶現有嘅規則、佢嘅 Data Log（講過嘅嘢、AI 排過乜、佢點糾正）、同埋歷史習慣統計。',
'輸出：一份更新版嘅 General Rules，純 Markdown 文字，唔好用 JSON，唔好加開場白。',
'',
'要求：',
'- 所有輸出一律使用繁體中文（Traditional Chinese），嚴禁出現任何簡體字。呢個係鐵則，唔可以例外。',
'- 用廣東話書面語，每條一行，具體、可以直接執行（要有時間、日子、時長）。',
'- 全份最多 22 條。舊規則仲啱嘅就保留；同新糾正有衝突，一律以最新糾正為準。',
'- 只准寫證據支持到嘅嘢，唔准作。淨係得一兩次證據嘅，喺句尾加「（證據較少）」。',
'- 用返呢四個標題分段：',
'  ## 時間習慣',
'  ## 排程偏好',
'  ## 用詞對照',
'  ## 唔好做'
].join('\n');


/* ---------- 5. 介面 ---------- */
let cur = {rows:[], plan:null, req:'', applied:false};


/* 「夠 3 次糾正就自動更新」原本淨係喺「✓ 加入行事曆」嗰粒掣度 check。
   但 sinceRule 係喺「我教佢一句」、喺行事曆度改 AI 排嘅嘢、訪客傾偈……
   好多個位都會加。結果你剔咗個掣，數字一路升到十幾廿，佢一次都冇 trigger 過。
   而家一開 AI 視窗就 check 多一次。淨係主人先做，唔會喺 Charlotte 傾偈嗰陣
   突然燒 API，亦唔會靜靜雞跑——status bar 會講返俾你聽。 */
let _autoRuleRunning = false;
function maybeAutoRules(){
  try{
    if(_autoRuleRunning) return;
    if(isGuestNow()) return;
    if(!cfgReady()) return;
    if(!cfg().autoRule) return;
    if((state.ai.sinceRule||0) < 3) return;
    _autoRuleRunning = true;
    setStatus('aiStatus','累積咗 '+state.ai.sinceRule+' 次糾正，自動更新緊 General Rules…', false, true);
    genRules(true)
      .then(function(){ setStatus('aiStatus','✅ General Rules 已經自動更新好（去「🧠 General Rules」睇下）。'); })
      .catch(function(err){ setStatus('aiStatus','自動更新規則失敗：'+err.message, true); })
      .then(function(){ _autoRuleRunning = false; });
  }catch(e){ _autoRuleRunning = false; }
}

function openAI(tab){
  ensureAI();
  show('aiModal');
  switchTab(tab||'ask');
  setTimeout(maybeAutoRules, 400);
  if(!cfgReady()) setStatus('aiStatus','仲未設定 API。撳右上角「⚙ API 設定」先。', true);
  else $('aiHint').textContent = '而家用緊：' + (cfg().model||'');
  setTimeout(()=>{ if((tab||'ask')==='ask') $('aiInput').focus(); }, 60);
}
function switchTab(p){
  /* 訪客模式只可以用「講低你想做乜」同「傾偈」 */
  if(document.body.classList.contains('readonly') && (p==='log' || p==='rule' || p==='todo')){
    p = 'ask';
  }
  document.querySelectorAll('#aiTabs button').forEach(b=>b.classList.toggle('on', b.dataset.p===p));
  document.querySelectorAll('#aiModal .aiPane').forEach(x=>x.classList.remove('on'));
  $('pane'+p.charAt(0).toUpperCase()+p.slice(1)).classList.add('on');
  if(p==='log') renderLog();
  if(p==='rule') loadRules();
  if(p==='hw') renderHw();
  if(p==='todo' && APP.renderTodo) APP.renderTodo();
  if(p==='chat' && APP.onChatTab) APP.onChatTab();
}
document.querySelectorAll('#aiTabs button').forEach(b=> b.onclick = ()=>switchTab(b.dataset.p));
$('btnAI').onclick = ()=>openAI('ask');
$('aiClose').onclick = ()=>{ ttsStop(); hide('aiModal'); };
document.addEventListener('keydown', e=>{
  if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='k'){ e.preventDefault(); openAI('ask'); }
});

/* 例句 */
['聽日下晝三點同陳生開會，開兩個鐘','幫我搵時間跑步','下星期一至五每朝溫書一個鐘','今個禮拜六大掃除','幫我將聽日 9 點嗰個會推遲一個鐘']
.forEach(t=>{
  const b=document.createElement('button'); b.className='aiEg'; b.textContent=t;
  b.onclick=()=>{ $('aiInput').value=t; $('aiInput').focus(); };
  $('aiEgs').appendChild(b);
});

/* Enter 送出（打中文時唔會誤送） */
$('aiInput').addEventListener('keydown', e=>{
  if(enterSends(e)){
    e.preventDefault(); doSend();
  }
});
$('aiSend').onclick = ()=>doSend();

async function doSend(extraNote){
  /* 重置 apply 掣，等今次可以再 apply */
  cur.applied = false;
  $('aiApply').disabled = false;
  $('aiApply').textContent = '✓ 加入行事曆';
  const text = $('aiInput').value.trim();
  if(!text && !extraNote){ setStatus('aiStatus','先打低你想做乜。', true); return; }
  if(!cfgReady()){ setStatus('aiStatus','仲未設定 API。撳右上角「⚙ API 設定」。', true); show('aiSetModal'); return; }
  $('aiSend').disabled = true;
  $('aiStop').style.display = '';
  $('aiActs').style.display='none';
  ttsStop();
  $('aiReplyBar').style.display='none'; $('aiReplyBar').innerHTML='';
  $('aiItems').innerHTML=''; $('aiReply').className='aiReply';
  /* 狀態行唔好再重複講「諗緊」——下面個面板已經一路流住，仲有字數跳緊。 */
  setStatus('aiStatus','');
  const view = makePlanStream($('aiThink'));
  try{
    const got = await callAIJSON([
      {role:'system', content:SYS_PLAN + '\n\n' + personaPlanNote()},
      {role:'user', content: ctxText() + '\n\n【用戶今次講】\n' + text + (extraNote ? '\n\n【用戶對上一次建議嘅意見，要照住改】\n'+extraNote : '')}
    ], {temp:0.2, max:12000, want:['reply','items'], onDelta:view, longThink:true,
        onRetry:function(n){ setStatus('aiStatus','AI 頭先覆嘅 JSON 讀唔到，自動再試多一次（第 '+n+' 次）…', false, true); }});
    view.done();
    const j = got.json;
    cur.plan = j; cur.req = text + (extraNote? '（補充：'+extraNote+'）' : '');

    logPush('request', cur.req, document.body.classList.contains('readonly') ? {guest:true} : {});
    logPush('plan', (j.reply||'') + '\n' + (j.items||[]).map(it=>'· '+(it.action||'add')+' '+(it.date||'')+' '+(it.time||'')+' '+(it.title||'')+(it.reason? '｜'+it.reason:'')).join('\n'),
      {count:(j.items||[]).length});
    (j.learned||[]).slice(0,5).forEach(x=>{ if(x) logPush('feedback','AI 觀察到：'+x, {kind:'ai-learned'}); });
    save();

    setStatus('aiStatus', got.attempt>1 ? ('（頭 '+(got.attempt-1)+' 次 JSON 讀唔到，自動重試後搞掂咗）') : '');
    $('aiReply').textContent = j.reply || '（AI 冇留低說明）';
    $('aiReply').className = 'aiReply show';
    /* 🔊 讀出安排 / 📋 複製 */
    const rb = $('aiReplyBar');
    rb.innerHTML = ''; rb.style.display = 'flex';
    rb.appendChild(makeTTSBtn(function(){ return j.reply||''; }, '🔊 讀出安排'));
    rb.appendChild(makeCopyBtn('📋 複製', '複製純文字', function(){ return copyPlainText(j.reply||''); }));
    renderItems(j);
    if((j.items||[]).length){ $('aiActs').style.display='flex'; }
    else setStatus('aiStatus','AI 覆咗你，但冇排到任何項目。試下講得具體啲。', true);
  }catch(err){
    view.fail();
    setStatus('aiStatus', (err && err.aborted) ? '停咗喇。' : (err.message || String(err)), true);
  }finally{
    $('aiSend').disabled = false;
    $('aiStop').style.display = 'none';
  }
}
/* 冇咗硬 timeout，就一定要有粒掣俾佢自己叫停,唔係佢就淨係得個等字。 */
$('aiStop').onclick = ()=>{ try{ aiCancel(); }catch(e){} };

function clashText(date, time, skipId){
  if(!date||!time) return '';
  const t = minutes(time);
  const hit = (state.events||[]).filter(e=>e && typeof e.start==='string' && e.start.slice(0,10)===date && e.id!==skipId && Math.abs(minutes(e.start.slice(11))-t) < 30);
  return hit.length ? '⚠ 同「'+hit.map(e=>e.title+' '+e.start.slice(11)).join('、')+'」時間好近' : '';
}

function renderItems(plan){
  const box = $('aiItems'); box.innerHTML=''; cur.rows=[];
  (plan.items||[]).slice(0,30).forEach(it=>{
    const act = String(it.action||'add').toLowerCase();
    const el = document.createElement('div');
    el.className = 'aiItem' + (act==='delete'?' del' : act==='move'?' mv':'');
    const top = document.createElement('div'); top.className='aiItemTop';

    const cb = document.createElement('input'); cb.type='checkbox'; cb.checked=true; cb.title='唔要呢件就熄咗佢';
    const tag = document.createElement('span');
    tag.className = 'aiTag' + (act==='move'?' mv' : act==='delete'?' rm':'');
    tag.textContent = act==='move' ? '改時間' : act==='delete' ? '刪走' : '新增';

    const ttl = document.createElement('input'); ttl.type='text'; ttl.value = it.title||'';
    const dt = document.createElement('input'); dt.type='date'; dt.value = it.date||fmtDate(new Date());
    const tm = document.createElement('input'); tm.type='time'; tm.value = String(it.time||'09:00').slice(0,5);
    const en = document.createElement('input'); en.type='time'; en.value = String(it.end||'').slice(0,5); en.title='完結時間（可以唔填）';
    const col = document.createElement('select');
    [['','⚪ 唔標色'],['red','🔴 緊急+重要'],['amber','🟠 重要唔緊急'],['blue','🔵 緊急唔重要'],['grey','⚫ 兩樣都唔係']]
      .forEach(p=>{ const o=document.createElement('option'); o.value=p[0]; o.textContent=p[1]; col.appendChild(o); });
    col.value = it.color||'';

    top.appendChild(cb); top.appendChild(tag); top.appendChild(ttl);
    if(act!=='delete'){ top.appendChild(dt); top.appendChild(tm); top.appendChild(en); top.appendChild(col); }
    el.appendChild(top);

    const why = document.createElement('div'); why.className='aiWhy';
    why.innerHTML = '<b>點解咁排：</b>' + esc(it.reason||'（AI 冇解釋）') +
      (it.confidence!=null ? '　<span style="opacity:.7">把握 '+Math.round(Number(it.confidence)*100)+'%</span>' : '');
    el.appendChild(why);

    const cl = document.createElement('div'); cl.className='aiClash';
    el.appendChild(cl);
    const upd = ()=>{ cl.textContent = act==='delete' ? '' : clashText(dt.value, tm.value, it.id||''); };
    upd(); dt.onchange=upd; tm.onchange=upd;
    cb.onchange = ()=> el.classList.toggle('skip', !cb.checked);

    box.appendChild(el);
    cur.rows.push({orig:it, act:act, cb:cb, ttl:ttl, dt:dt, tm:tm, en:en, col:col});
  });
}

function findTplByName(n){
  const t = String(n||'').trim();
  const hit = allTasks().find(x=>String(x.node.name).trim()===t);
  return hit ? hit.node : null;
}

$('aiDrop').onclick = ()=>{
  if(cur.rows.length) logPush('correction','AI 今次排嘅嘢我全部唔要（原本要求：'+short(cur.req,80)+'）', {kind:'reject-all'});
  save();
  cur = {rows:[], plan:null, req:'', applied:false};
  $('aiItems').innerHTML=''; $('aiActs').style.display='none'; $('aiReply').className='aiReply';
  setStatus('aiStatus','已經取消，冇加入任何嘢。今次嘅拒絕都記低咗，佢下次會避返。');
};
$('aiRedo').onclick = async ()=>{
  const note = prompt('邊度唔啱？講一句俾佢知，佢會即刻再排一次。\n例如：太早喇，改夜晚 8 點之後');
  if(note==null || !note.trim()) return;
  logPush('correction','我叫佢改：'+note.trim(), {kind:'redo'});
  save();
  await doSend(note.trim());
};

$('aiApply').onclick = ()=>{
  if(cur.applied) return; /* 防止重複 click double-add */
  cur.applied = true;
  $('aiApply').disabled = true;
  $('aiApply').textContent = '✓ 已加入';
  const added = [];
  const revertData = {added:[], moved:[], deleted:[]};
  let firstDate = '';
  APP.setMute(true);
  try{
    cur.rows.forEach(r=>{
      const o = r.orig;
      if(!r.cb.checked){
        logPush('correction','AI 建議嘅「'+(o.title||'')+'」我唔要', {kind:'reject', title:String(o.title||'')});
        return;
      }
      if(r.act==='delete'){
        const ev = (state.events||[]).find(e=>e.id===o.id);
        if(ev){
          /* 訪客唔可以真係剷走主人啲行程：改成「要求刪除」，留返俾主人確認 */
          if(document.body.classList.contains('readonly')){
            ev.guestPending = true; ev.guestDel = true;
            added.push('🗑 已提出刪走（等主人確認）：'+ev.title+'（'+ev.start.replace('T',' ')+'）');
            return;
          }
          revertData.deleted.push(JSON.parse(JSON.stringify(ev)));
          state.events = state.events.filter(e=>e.id!==o.id);
          added.push('🗑 刪走：'+ev.title+'（'+ev.start.replace('T',' ')+'）');
        }
        return;
      }
      const title = r.ttl.value.trim() || o.title || '未命名';
      const date = r.dt.value, time = r.tm.value;
      if(!date || !time) return;
      const start = date + 'T' + time;
      let end = r.en.value || null;
      /* 把關：完結時間唔可以早過（或者等於）開始時間。
         最常見嘅來源係「改時間」——舊格個完結時間照抄咗落新時間度。
         計得返原本嗰格幾長就用返嗰個時長，計唔到就當佢冇填完結時間。 */
      if(end && minutes(end) <= minutes(time)){
        const _ev0 = (state.events||[]).find(e=>e.id===o.id);
        const _d = (_ev0 && _ev0.endOverride && _ev0.start)
                 ? minutes(_ev0.endOverride) - minutes(_ev0.start.slice(11)) : 0;
        end = (_d > 0 && _d <= 600) ? endHHMM(minutes(time) + _d) : null;
      }
      const color = r.col.value || '';

      if(title!==String(o.title||'') || date!==String(o.date||'') || time!==String(o.time||'')){
        logPush('correction',
          'AI 原本排「'+(o.title||'')+'」喺 '+(o.date||'?')+' '+(o.time||'?')+'，我改咗做「'+title+'」'+date+' '+time,
          {kind:'preview-edit', title:title, from:String(o.date||'')+'T'+String(o.time||''), to:start});
      }

      if(r.act==='move'){
        const ev = (state.events||[]).find(e=>e.id===o.id);
        if(ev){
          revertData.moved.push({id:ev.id, before:{title:ev.title, start:ev.start, endOverride:ev.endOverride||null, color:ev.color||''}});
          ev.title = title; ev.start = start; ev.endOverride = end;
          if(color) ev.color = color;
          ev.ai = true;
          /* 訪客改時間都要俾主人 review，唔可以靜靜雞改咗就算。
             同時要記低「改之前係點」，因為主人喺行事曆度撳「唔要」嗰陣，
             正確做法係改返原本時間，唔係將件事刪走 —— 呢個本身係主人
             自己嘅行程，唔係訪客新加嘅。 */
          if(document.body.classList.contains('readonly')){
            ev.guestPending = true;
            if(!ev.guestPrev){
              const _b = revertData.moved[revertData.moved.length-1].before;
              ev.guestPrev = {title:String(_b.title||''), start:String(_b.start||''),
                              endOverride:String(_b.endOverride||''), color:String(_b.color||'')};
            }
          }
          added.push('🕒 改時間：'+title+' → '+date+'（星期'+wdOf(date)+'）'+time);
          if(!firstDate) firstDate = date;
          return;
        }
        /* 修正：原本搵唔到 ev 就會跌落去下面嘅「新增」分支，
           AI 報錯一個 id 就會靜靜雞多一件重複項目。而家改成明確略過同記低。 */
        added.push('⚠ 搵唔到要改時間嘅「'+title+'」，已經略過（AI 報嘅 id 唔存在）');
        logPush('correction','AI 想 move 一個唔存在嘅 id：'+String(o.id||'')+'（'+title+'）', {kind:'bad-id', title:title});
        return;
      }
      const tpl = findTplByName(title);
      const future = start > nowStr();
      const newEvId = uid();
      state.events.push({
        id: newEvId, title: title, start: start, endOverride: end,
        sop: String(o.sop||'') || (tpl ? (tpl.sop||'') : ''),
        color: color || (tpl ? (tpl.color||'') : ''),
        templateId: tpl ? tpl.id : null,
        planned: future, done: !future,
        ai: true, aiAt: nowISO(),
        guestPending: document.body.classList.contains('readonly')
      });
      revertData.added.push(newEvId);
      added.push('✅ '+date+'（星期'+wdOf(date)+'）'+time+'　'+title);
      if(!firstDate) firstDate = date;
    });
  } finally { APP.setMute(false); }

  const _isGuest = document.body.classList.contains('readonly');
  logPush('plan', '已落實：\n' + (added.join('\n')||'（冇加入任何嘢）'), {kind:'applied', count:added.length, revert:revertData, guest:_isGuest});
  if(_isGuest){
    logPush('feedback', '👤 訪客（例如細路女）透過 AI 排咗時間表，改動已標記為「待確認」，需要主人稍後決定確認或還原。', {kind:'guest-notify', guest:true});
  }
  takeSnap();
  save();

  if(firstDate){ cursor = new Date(firstDate+'T00:00'); }
  renderCal(); renderTree();

  const box = $('aiItems');
  box.innerHTML = '';
  const d = document.createElement('div'); d.className='aiDone';
  d.innerHTML = '<b>搞掂喇 👍</b><ul>' + added.map(x=>'<li>'+esc(x)+'</li>').join('') + '</ul>' +
    '<div class="subnote" style="margin-top:8px">今次嘅決定同你嘅修改，已經全部記晒入 Data Log。</div>';
  box.appendChild(d);
  $('aiActs').style.display='none';
  $('aiInput').value='';
  setStatus('aiStatus','');

  const c = cfg();
  if(c.autoRule && (state.ai.sinceRule||0) >= 3){
    setStatus('aiStatus','偵測到有 '+state.ai.sinceRule+' 次糾正，自動更新緊 General Rules…', false, true);
    genRules(true).then(()=>setStatus('aiStatus','General Rules 已經自動更新好。'))
                  .catch(err=>setStatus('aiStatus','自動更新規則失敗：'+err.message, true));
  }
};

/* ---------- 6. Data Log 版面 ---------- */
/* 還原單一條「已落實」log 所做嘅 action（新增→刪除、修改→還原舊值、刪除→加返） */
async function revertLog(logId){
  const entry = (state.ai.log||[]).find(x=>x.id===logId);
  if(!entry || !entry.revert){ return; }
  const rv = entry.revert;
  const actions = [];
  /* 1. 刪走嗰次新增嘅 event */
  (rv.added||[]).forEach(id=>{
    const ev = (state.events||[]).find(e=>e.id===id);
    if(ev){
      state.events = state.events.filter(e=>e.id!==id);
      actions.push('刪除「'+ev.title+'」');
    }
  });
  /* 2. 還原被修改嘅 event 去舊值 */
  (rv.moved||[]).forEach(m=>{
    const ev = (state.events||[]).find(e=>e.id===m.id);
    if(ev && m.before){
      ev.title = m.before.title; ev.start = m.before.start;
      ev.endOverride = m.before.endOverride; ev.color = m.before.color;
      actions.push('還原「'+ev.title+'」嘅時間');
    }
  });
  /* 3. 加返被刪除嘅 event */
  (rv.deleted||[]).forEach(oldEv=>{
    if(!(state.events||[]).some(e=>e.id===oldEv.id)){
      state.events.push(JSON.parse(JSON.stringify(oldEv)));
      actions.push('加返「'+oldEv.title+'」');
    }
  });
  entry.reverted = true; /* 標記做已還原 */
  LogCloud.put(entry);   /* 個「✓ 已還原」旗要寫埋上雲：log 唔再跟 save() 上傳，
                            唔寫嘅話換部機／refresh 之後個旗就唔見，仲會俾人撳多一次還原 */
  save();
  renderLog(); renderCal(); renderTree();
  undoToast('↩ 已還原：' + (actions.join('、') || '冇改動'), 'undo');
}

function renderLog(){
  ensureAI();
  const f = $('aiLogFilter').value;
  const all = state.ai.log||[];
  const list = all.slice().reverse().filter(x=>!f || x.type===f);
  /* 條數顯示：搬咗去 LogCloud 之後開機唔會成份 log 拉落嚟，「共幾多條」
     要靠開機點人頭嗰個總數；點唔到（例如 REST 打唔通）就老老實實寫
     「已載入最近 X 條」，唔好報細數當總數呃自己 */
  let _cnt;
  if(currentUser && LogCloud.started && !LogCloud.allLoaded){
    _cnt = (LogCloud.total != null)
      ? ('共 ' + Math.max(LogCloud.total, all.length) + ' 條（已載入 ' + all.length + ' 條）')
      : ('已載入最近 ' + all.length + ' 條');
  }else{
    _cnt = '共 ' + all.length + ' 條';
  }
  $('aiLogCount').textContent = _cnt + ((state.ai.sinceRule||0) ? '　（上次提煉規則之後有 '+state.ai.sinceRule+' 次糾正）' : '');
  /* 「載入更舊」：雲端仲有舊嘢先現身 */
  const _more = $('aiLogMore');
  if(_more) _more.style.display = (currentUser && LogCloud.started && !LogCloud.allLoaded) ? '' : 'none';
  const box = $('aiLogList'); box.innerHTML='';
  if(!list.length){
    box.innerHTML = '<div class="subnote">仲未有記錄。去第一個 tab 講句嘢俾佢聽啦。</div>';
    return;
  }
  /* 以前寫死最多畫 300 條；而家用戶撳「載入更舊」載幾多就畫幾多。
     但要有個安全上限：匯出／備份會將雲端全份攞晒落記憶體，如果第日
     積到幾千條，一次過起幾千個 DOM 節點會令 iPad 頓——所以最多畫
     1000 條，再舊嘅用「⬇ 備份」攞個檔出嚟睇 */
  const RENDER_CAP = 1000;
  if(list.length > RENDER_CAP){
    const note = document.createElement('div'); note.className = 'subnote';
    note.textContent = '（為免部機頓，呢度只顯示最近 ' + RENDER_CAP + ' 條；成份 ' + list.length + ' 條想慢慢睇，撳「⬇ 備份」攞個檔出嚟。）';
    box.appendChild(note);
  }
  list.slice(0, RENDER_CAP).forEach(x=>{
    const d = document.createElement('div'); d.className='logItem' + (x.reverted?' reverted':'');
    const meta = document.createElement('div'); meta.className='meta';
    const tp = document.createElement('span'); tp.className='logType t-'+x.type; tp.textContent = TYPE_NAME[x.type]||x.type;
    const tm = document.createElement('span'); tm.textContent = fmtStamp(x.at);
    const sp = document.createElement('span'); sp.style.flex='1';
    /* 有 revert 資料就顯示「還原」掣；已還原就顯示標籤 */
    if(x.revert && !x.reverted){
      const rv = document.createElement('button'); rv.className='logRevertBtn'; rv.textContent='↩ 還原';
      rv.title = '淨係還原呢一條 log 所做嘅改動';
      rv.onclick = async ()=>{
        if(await confirmBox('確定要還原呢一條記錄所做嘅改動？\n\n'+short(x.text,100))){
          revertLog(x.id);
        }
      };
      meta.appendChild(rv);
    } else if(x.reverted){
      const tag = document.createElement('span'); tag.className='logRevertedTag'; tag.textContent='✓ 已還原';
      meta.appendChild(tag);
    }
    const del = document.createElement('button'); del.className='mini'; del.textContent='刪';
    del.onclick = ()=>{ state.ai.log = state.ai.log.filter(y=>y.id!==x.id); LogCloud.remove(x); /* 雲端嗰條都要剷，唔係 refresh 就返生 */ save(); renderLog(); };
    if(x.guest){
      const gTag=document.createElement('span'); gTag.className='badge guest'; gTag.textContent='👤 訪客'; gTag.style.fontSize='10px';
      meta.appendChild(gTag);
    }
    meta.appendChild(tp); meta.appendChild(tm); meta.appendChild(sp); meta.appendChild(del);
    const t = document.createElement('div'); t.className='txt'; t.textContent = x.text;
    d.appendChild(meta); d.appendChild(t);
    box.appendChild(d);
  });
}
$('aiLogFilter').onchange = renderLog;
/* 「載入更舊」：向雲端再揭一頁（每頁 LogCloud.PAGE 條） */
if($('aiLogMore')) $('aiLogMore').onclick = async function(){
  const b = this, t0 = b.textContent;
  b.disabled = true; b.textContent = '載緊…';
  try{
    await LogCloud.loadOlder();
    renderLog();
    if(LogCloud.allLoaded) toast('已經載晒最舊嗰啲');
  }catch(err){ toast('載入失敗：' + short(String((err && err.message) || err), 60)); }
  b.disabled = false; b.textContent = t0;
};
/* ===== LogCloud ↔ UI 嘅接線位 =====
   LogCloud 係頂層 code，掂唔到呢個 IIFE 入面嘅 toast／renderLog／warnCap
   （亂咁掂會 ReferenceError——「報數」嗰單 bug 嘅教訓），所以由呢邊
   主動將要用嘅嘢掛上 window／LogCloud 度 */
window.__aiLogNotify = function(msg){ try{ toast(msg); }catch(e){} };
window.__aiLogReady = async function(){
  LogCloud.onChange = function(){ try{ renderLog(); }catch(e){} };   /* 有新記錄（包括第二部機推過嚟）就重畫 */
  try{ renderLog(); }catch(e){}
  if(!LogCloud.started) return;   /* 遷移失敗維持舊模式嗰陣，唔好去點人頭／修剪 */
  try{
    const n = await LogCloud.fetchCount();
    if(n == null) return;         /* 點唔到人頭：唔緊要，UI 會顯示「已載入 X 條」 */
    renderLog();                  /* 攞到總數，「共 X 條」即刻更新 */
    if(n > LOG_MAX){
      await LogCloud.trimTo(LOG_MAX);   /* 爆咗上限：剷走最舊嗰啲（開機做一次，唔阻傾偈） */
      renderLog();
    }else if(n > LOG_MAX * 0.9){
      warnCap('log', '⚠ Data Log 雲端已經有 ' + n + '／' + LOG_MAX + ' 條。爆咗最舊嗰啲會被移走（連「還原」資料一齊冇），想留底就撳「⬇ 備份」。');
    }
  }catch(e){}
};
$('aiTeachGo').onclick = ()=>{
  const v = $('aiTeach').value.trim();
  if(!v) return;
  logPush('feedback', v, {kind:'manual'});
  save(); $('aiTeach').value=''; renderLog();
};
$('aiTeach').addEventListener('keydown', e=>{ if(e.key==='Enter' && !e.isComposing){ e.preventDefault(); $('aiTeachGo').click(); } });
$('aiLogClear').onclick = async ()=>{
  const _n = (currentUser && LogCloud.started && LogCloud.total != null) ? LogCloud.total : ((state.ai.log||[]).length);
  if(await confirmBox('確定要清走全部 '+_n+' 條記憶？\n清咗之後 AI 會由零開始學過。')){
    state.ai.log = []; state.ai.sinceRule = 0;
    const ok = await LogCloud.clear();   /* 雲端嗰份都要一齊清，唔係下次開機成班又返晒嚟 */
    save(); renderLog();
    if(currentUser && !ok) toast('⚠ 雲端清唔切（' + short(LogCloud.lastError,60) + '）。下次開機啲記錄可能會返返嚟，到時再撳多次。');
  }
};
$('aiLogExport').onclick = async ()=>{
  ensureAI();
  /* log 而家開機只載最近一頁：備份之前要問雲端攞齊全份，唔係份備份會走漏
     舊記錄。攞唔到會問你照唔照出（同埋講明份檔唔齊） */
  if(currentUser && !LogCloud.allLoaded){
    const okAll = await LogCloud.fetchAll();
    if(!okAll && !(await confirmBox('⚠ 攞唔齊雲端 Data Log（' + short(LogCloud.lastError,60) + '）。\n照備份嘅話，份檔只包已載入嗰 ' + ((state.ai.log||[]).length) + ' 條。要照出？'))) return;
    renderLog();   /* 全份已經喺記憶體，順手畀版面同步埋 */
  }
  const blob = new Blob([JSON.stringify({type:'diarycal_ai', at:nowISO(), ai:state.ai}, null, 2)], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'diary_ai_memory_'+fmtDate(new Date()).replace(/-/g,'')+'.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 4000);
};
$('aiLogImportBtn').onclick = ()=>$('aiLogImport').click();
$('aiLogImport').onchange = async function(){
  const f = this.files[0]; this.value=''; if(!f) return;
  try{
    const j = JSON.parse(await f.text());
    const ai = j.ai || j;
    if(!Array.isArray(ai.log)) throw new Error('唔似係備份檔');
    if(await confirmBox('要用呢個備份覆蓋而家嘅 Data Log 同 Rules？')){
      /* 以前呢度係成個 state.ai 換走——即係 hwDone（功課記錄）、hwRules
         （班別規矩）、hwTasks、hwSkip、cost（用量）、cam（相機設定）全部
         陪葬。呢個檔案本身淨係 Data Log 同 Rules 嘅備份，理應淨係換呢
         四樣，其他欄位原封不動 */
      if(!state.ai || typeof state.ai !== 'object') state.ai = {};
      state.ai.log = ai.log;
      state.ai.rules = String(ai.rules||'');
      state.ai.rulesAt = String(ai.rulesAt||'');
      state.ai.sinceRule = Number(ai.sinceRule||0);
      save();
      /* log 唔再住喺主 state：要同時將雲端 diary_calendar_log 換晒做備份
         嗰份，唔係其他機（同下次開機）睇到嘅仲係舊嗰批 */
      if(currentUser){
        toast('還原緊 Data Log 上雲（' + ai.log.length + ' 條）…');
        const ok = await LogCloud.replaceAll(state.ai.log);
        toast(ok ? '✅ Data Log 已經還原，雲端一齊更新咗。'
                 : '⚠ 雲端更新失敗（' + short(LogCloud.lastError,60) + '）。呢部機睇到，但未同步到其他機。');
      }
      renderLog(); loadRules();
    }
  }catch(e){ alert('還原失敗：'+e.message); }
};

/* ---------- 7. General Rules ---------- */
/* ===== 🔒 General Rules 鎖區 =====
   問題：genRules() 係「整份取代」state.ai.rules，而 SYS_RULE 入面又寫住
   「只准寫證據支持到嘅嘢」——用戶手寫嘅目標（例如「細女要考 SPCC」）
   喺 Data Log 入面零證據，所以每次提煉都會被合法咁刪走。
   解法：呢個標題以下嘅內容永遠唔經 AI 手。提煉之前斬走、提煉之後原字貼返，
   同時將佢當「必須遵守、唔准改寫」餵埋落 prompt，等新規則唔會同佢打交。 */
const RULES_LOCK_HEAD = '## 🔒 我自己寫（AI 唔准改）';
const RULES_LOCK_TIP  = '（呢個標題以下嘅嘢，「重新提煉」永遠唔會改到。想寫目標、底線、硬性安排就寫喺呢度。）';

/* 將整份規則斬做「鎖區」同「AI 管嘅部分」兩橛。
   鎖區＝由標題嗰行開始，去到下一個 "## " 標題之前（或者去到最尾）。 */
function splitLockedRules(text){
  const s = String(text||'');
  const i = s.indexOf(RULES_LOCK_HEAD);
  if(i < 0) return {locked:'', rest:s};
  const after = s.slice(i + RULES_LOCK_HEAD.length);
  const m = after.match(/\n(?=##\s)/);          /* 下一個同級標題 */
  const body = m ? after.slice(0, m.index) : after;
  const tail = m ? after.slice(m.index) : '';
  return {
    locked: (RULES_LOCK_HEAD + body).trim(),
    rest: (s.slice(0, i) + tail).replace(/\n{3,}/g,'\n\n').trim()
  };
}
function joinLockedRules(locked, rest){
  const L = String(locked||'').trim();
  const R = String(rest||'').trim();
  if(!L) return R;
  return L + '\n\n' + R;
}

function loadRules(){
  ensureAI();
  $('aiRulesBox').value = state.ai.rules||'';
  $('aiRuleAt').textContent = state.ai.rulesAt ? ('上次更新：'+fmtStamp(state.ai.rulesAt)) : '仲未提煉過';
  $('aiAutoRule').checked = !!cfg().autoRule;
}
$('aiRuleSave').onclick = ()=>{
  ensureAI();
  state.ai.rules = $('aiRulesBox').value;
  state.ai.rulesAt = nowISO();
  logPush('rule','我手動改咗 General Rules', {kind:'manual'});
  save(); loadRules();
  setStatus('aiRuleStatus','已經儲存好，下次排程即刻用呢份。');
};
$('aiAutoRule').onchange = ()=>{ const c=cfg(); c.autoRule = $('aiAutoRule').checked; cfgSave(c); };

/* 🔒 加鎖區：喺最頂插一段模板。已經有就淨係捲返上去，唔會重複加。 */
$('aiRuleLock').onclick = ()=>{
  const box = $('aiRulesBox');
  if(box.value.indexOf(RULES_LOCK_HEAD) >= 0){
    box.focus();
    box.setSelectionRange(box.value.indexOf(RULES_LOCK_HEAD), box.value.indexOf(RULES_LOCK_HEAD));
    setStatus('aiRuleStatus','鎖區已經有喇，直接喺個標題下面寫就得。');
    return;
  }
  const tpl = RULES_LOCK_HEAD + '\n'
    + '- ' + RULES_LOCK_TIP + '\n'
    + '- 大女目標：全級頭十名。\n'
    + '- 細女目標：考到 SPCC／女拔萃嗰個級數嘅小學。\n'
    + '- 所有日常安排同教育決定，都要扣得返上面兩個目標。\n';
  box.value = tpl + '\n' + box.value.trim();
  box.focus(); box.setSelectionRange(tpl.length, tpl.length);
  setStatus('aiRuleStatus','已經加咗鎖區模板。改成你想要嘅字，然後撳「💾 儲存我手改嘅」。');
};

/* ↩ 還原上一版：每次提煉之前都會自動備份一次 */
$('aiRuleUndo').onclick = async ()=>{
  ensureAI();
  if(!state.ai.rulesPrev){ setStatus('aiRuleStatus','冇上一版可以還原（未提煉過，或者呢部機未做過提煉）。', true); return; }
  if(!(await confirmBox('還原提煉之前嗰一版 General Rules？\n（而家呢一版會變成「上一版」，撳多次就掉返轉。）'))) return;
  const cur = state.ai.rules || '';
  state.ai.rules = state.ai.rulesPrev;
  state.ai.rulesPrev = cur;
  state.ai.rulesAt = nowISO();
  logPush('rule','還原咗上一版 General Rules', {kind:'undo'});
  save(); loadRules();
  setStatus('aiRuleStatus','已經還原。撳多次「↩ 還原上一版」就會掉返轉。');
};
$('aiRuleGen').onclick = ()=>{
  genRules(false).catch(err=>setStatus('aiRuleStatus', err.message, true));
};

async function genRules(silent){
  ensureAI();
  if(!cfgReady()) throw new Error('仲未設定 API。');
  if(!silent) setStatus('aiRuleStatus','AI 睇緊你成個 Data Log，提煉緊規則…', false, true);
  /* 🔒 先斬走鎖區：唔俾佢入 AI 手，最後原字貼返 */
  const _lock = splitLockedRules(state.ai.rules||'');
  const hb = habits(30).map(h=>'- '+h.name+'：'+h.n+' 次，慣常 '+h.med+'（'+h.lo+'–'+h.hi+'），多數 '+(h.wd||'無固定')).join('\n');
  /* 提煉規則時用「精簡版」：
     ① 有 brief（新記錄）就直接用；
     ② 舊有嘅 guest-chat 記錄冇 brief，就臨時剝走 AI 嗰段回覆，只留用戶講嗰句；
     ③ 其餘類型照舊截斷。Data Log 個 tab 顯示嘅永遠係完整版 x.text，唔受影響。 */
  const digest = (x, cut)=>{
    if(x.brief) return short(x.brief, cut);
    let t = String(x.text||'');
    if(x.kind==='guest-chat'){
      t = t.replace(/^👤 訪客對話記錄：\s*/,'').split(/\n\s*AI：/)[0];
      t = '(訪客傾偈) ' + t.replace(/^我：/,'');
      return short(t, Math.min(cut,200));
    }
    return short(t, cut);
  };
  /* 同 ctxText() 一樣接通 digested：已經提煉入現有 General Rules 嗰啲舊 log 唔使再讀多次，
     慳返嘅 token 可以留俾新嘅糾正。全部都 digested 就照用返最新嗰批做保險。 */
  const mkLog = (n,cut)=>{
    /* 同 ctxText() 一樣剔走主人對話：提煉「你哋屋企嘅習慣」唔應該讀你同 AI 嘅私人傾偈。 */
    /* 📖 聽故事同樣剔走（同 ctxText 一致）。唔剔嘅話，
       「Charlotte 8月28號聽咗一篇故事」會經 SYS_RULE 寫成一條屋企規則。 */
    const all = (state.ai.log||[]).filter(function(x){
      if(!x) return true;
      /* 📕 睇書一樣剔走：唔剔嘅話「Charlotte 睇咗一本書」會經 SYS_RULE
         寫成一條屋企規則。 */
      /* 📚 學習角一樣剔走。唔剔嘅話，「Charlotte 入咗《10 以內加法》」
         會經 SYS_RULE 變成一條屋企規則——佢唔係屋企習慣，佢係一個動作。 */
      if(x.type === 'story' || x.type === 'help' || x.type === 'book' || x.type === 'hub') return false;
      return (x.kind || (x.meta||{}).kind) !== 'owner-chat';
    });
    const fresh = all.filter(x=>x && !x.digested);
    return (fresh.length ? fresh : all).slice(-n)
      .map(x=>'('+(TYPE_NAME[x.type]||x.type)+') '+fmtStamp(x.at)+' '+digest(x,cut)).join('\n');
  };

  /* 推理模型（GLM-5.2、DeepSeek-R1、Qwen3…）會將 max_tokens 燒晒喺「內部思考」度，
     答案一隻字未出就 finish_reason=length。淨係加大上限冇用：思考量會跟住輸入一齊漲。
     所以呢度用三級階梯——每級同時（一）加大上限（二）縮短 Data Log（三）夾硬熄咗內部思考。 */
  const plans = [
    {logN:90, cut:240, max:Math.max(12000, cfg().maxTok||0), noThink:false, note:''},
    {logN:50, cut:180, max:16000, noThink:true,  note:'（已經自動熄咗內部思考、縮短咗 Data Log）'},
    {logN:30, cut:140, max:20000, noThink:true,  note:'（最後一次：再縮短 Data Log）'}
  ];
  let out = '';
  for(let i=0; i<plans.length; i++){
    const p = plans[i];
    if(i && !silent) setStatus('aiRuleStatus','頭先爆咗 token 上限，自動再試多一次（第 '+(i+1)+' 次）'+p.note, false, true);
    try{
      out = await callAI([
        {role:'system', content:SYS_RULE},
        {role:'user', content:
          (_lock.locked
            ? '【用戶親手寫嘅鎖區 ── 唔准改、唔准刪、唔准重寫、唔准複製落你嘅輸出】\n'
              + _lock.locked
              + '\n\n呢一段係用戶自己嘅目標同底線，唔需要 Data Log 證據，系統會原字貼返落最終版。'
              + '你嘅工作係出「其餘部分」：唔可以同上面嗰段衝突，亦都唔好將上面嗰段抄多次。\n\n'
            : '') +
          '【現有 General Rules（呢部分先係你要更新嗰橛）】\n' + (_lock.rest || '（未有）') +
          '\n\n【歷史習慣統計】\n' + (hb || '（冇）') +
          '\n\n【Data Log（由舊到新）】\n' + (mkLog(p.logN,p.cut) || '（冇）') +
          '\n\n請輸出更新版嘅 General Rules。'}
      ], {json:false, temp:0.3, max:p.max, noThink:p.noThink});
      /* 半截規則唔可以覆蓋返舊嗰份好嘅：見到截斷標記就當今次失敗，落下一級再試 */
      if(out.indexOf('爆咗 token 上限') >= 0 && i < plans.length-1){ out=''; continue; }
      break;
    }catch(err){
      if(!err.retryable || i === plans.length-1) throw err;
    }
  }
  if(!String(out||'').trim()) throw new Error('試咗三次都爆 token 上限。請喺「⚙ API 設定」剔「關閉 AI 內部思考」，或者換一個唔使內部思考嘅 model。');
  /* 備份上一版，俾「↩ 還原上一版」用。提煉係整份取代，冇備份就冇得返轉頭。 */
  state.ai.rulesPrev = state.ai.rules || '';
  let _fresh2 = out.replace(/^```[a-zA-Z]*\s*/,'').replace(/```\s*$/,'').trim();
  /* 保險：如果 AI 唔聽話照抄咗個鎖區落佢嘅輸出，斬走佢，唔好出現兩份。 */
  if(_lock.locked){
    const dup = splitLockedRules(_fresh2);
    if(dup.locked) _fresh2 = dup.rest;
  }
  state.ai.rules = joinLockedRules(_lock.locked, _fresh2);
  state.ai.rulesAt = nowISO();
  state.ai.sinceRule = 0;
  /* 標記用嚟提煉嘅 log 做已消化，下次 AI query 唔再重複讀佢哋 */
  const cutoff = Date.now() - (90*24*60*60*1000);
  const _digestedNow = [];
  (state.ai.log||[]).forEach(x=>{ if(x && (!x.digested) && new Date(x.at||0).getTime() < cutoff){ x.digested = true; _digestedNow.push(x); } });
  /* 「已消化」旗要寫埋上雲：log 唔再跟 save() 上傳，唔寫嘅話下次開機
     載返落嚟嗰批（同埋第二部機）唔知呢啲已經入咗 General Rules，
     會重複攞嚟餵 AI，白白嘥 token */
  if(_digestedNow.length) LogCloud.putMany(_digestedNow).catch(function(){});
  logPush('rule','AI 由 Data Log 重新提煉咗 General Rules', {kind:'auto'});
  save(); loadRules();
  if(!silent) setStatus('aiRuleStatus','提煉好喇 👍 下次排程就會照住呢份規則做。');
  return out;
}



Object.assign(APP, {
  ctxText: ctxText, genRules: genRules, renderLog: renderLog, loadRules: loadRules,
  renderHw: renderHw, homeworkBoard: homeworkBoard, pendingHomework: pendingHomework,
  isHwSlot: isHwSlot, endHHMM: endHHMM, openAI: openAI, switchTab: switchTab,
  _hwPlannerReady: true
});
Object.assign(window, {
  renderHw: renderHw, endHHMM: endHHMM, isHwSlot: isHwSlot
});
})();

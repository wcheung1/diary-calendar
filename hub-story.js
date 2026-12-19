/* =========================================================================
   hub-story.js — 📖 聽故事、📋 清單、🆘 搵爹哋、📚 學習角（2026-12-17a 修正搵爹哋複製掣改讀 APP.copyPlainText；學習角播放器新增 .vocal.mp3 同名音軌同步切換）
   2026-12-19c 第三期分檔架構：學習角管理介面新增「⬆ 匯入連結設定 (.md)」，支援雙格式解析、逐行語法錯誤／提醒偵測、預覽變更、自動備份與完整套用／合併新增
   ========================================================================= */
(function(){
'use strict';
const _SH = window.__aiStoryHost;
if(!_SH) throw new Error('index.html AI 主介面未就緒（缺少 __aiStoryHost）');
const $ = _SH.$, CHAT_MAX_DEFAULT = _SH.CHAT_MAX_DEFAULT, PERSONA_KID = _SH.PERSONA_KID,
      TTSV = _SH.TTSV, aiCancel = _SH.aiCancel, callAI = _SH.callAI, callAIJSON = _SH.callAIJSON,
      cfg = _SH.cfg, clean = _SH.clean, currentSlotEvents = _SH.currentSlotEvents,
      fmtStamp = _SH.fmtStamp, isGuestNow = _SH.isGuestNow, logPush = _SH.logPush,
      makePlanStream = _SH.makePlanStream, makeStreamView = _SH.makeStreamView,
      makeTTSBtn = _SH.makeTTSBtn, nowISO = _SH.nowISO, saveTextFile = _SH.saveTextFile,
      short = _SH.short, ttsStop = _SH.ttsStop;
function toast(m){ if(typeof window.toast === 'function') return window.toast(m); }

/* =========================================================
   📖 聽故事
   爹哋叫 AI 一次過寫幾篇入待審池，逐篇審核（可以直接改段字），
   收貨入池，之後幾時放出去俾 Charlotte 睇，由爹哋自己撳。

   三條底線：
   ① 未放出嘅嘢（draft／ready）喺訪客模式**連正文都唔會 fetch**。
      唔係 render 咗先用 CSS 收埋——佢部機根本冇落過嗰段字。
   ② 唔准扮「今日」。outAt 唔係今日就寫返真日期。爹哋唔放新嘢嗰日，
      個 app 唔可以扮咗有。（北極星 2）
   ③ 唔准白畫面。有／真係冇／攞唔到，三句要分得開。

   點解住喺呢個 IIFE：佢要用 callAIJSON／logPush／cfg／short／makeTTSBtn／
   ttsStop／fmtStamp／nowISO，呢啲全部係呢個 IIFE 入面嘅嘢，外面叫會
   ReferenceError，然後俾其中一個空 catch 食咗，畫面上乜都睇唔出（地雷 6.2）。
   所以模組擺入嚟，反而將要俾學習角個 IIFE 同頂層 Esc 用嗰幾個掛上 window。

   ⚠ 主 state 一個字都冇加。設定全部係呢度嘅 const，篇數揀完就喺個 select 度，
   唔使經 save()。咁樣 sanitizeState／遷移／undo 快照全部唔使郁。

   ⚠ Data Log：story 記錄係**故意唔餵返 AI** 嘅。ctxText() 同 genRules()
   兩處都剔走咗（同 owner-chat 一樣嘅做法）。唔剔走嘅話，「Charlotte 8月28號
   聽咗一篇故事」會經 SYS_RULE 提煉成你哋屋企嘅「習慣」寫入 General Rules，
   仲會喺 ctxText 嗰最近 14 條入面擠走真正嘅糾正記錄。
========================================================= */

const ST_TOPICS = [
  {k:'chi',    name:'中文',       hint:'一隻字或者一個詞點解會咁寫、咁講'},
  {k:'eng',    name:'英文',       hint:'一個英文字點嚟、同中文有咩唔同、點樣記得住'},
  {k:'math',   name:'數學',       hint:'一個數字或者形狀嘅小發現，用手指或者屋企啲嘢就試得到'},
  {k:'sci',    name:'科學',       hint:'屋企或者街上見到嘅一件事，同埋點樣試出答案'},
  {k:'human',  name:'人文探索',   hint:'香港見到嘅一件事係點嚟嘅：一條街、一種食物、一個節日、一座建築、一份工。要講得出邊度睇得返，或者可以問邊個'},
  {k:'people', name:'待人處事',   hint:'一件同人相處嘅細事，講埋對方嗰邊嘅感受'},
  {k:'why',    name:'追問點解',   hint:'一種問問題同試驗嘅方法：控制變數、隔一日再試、問多一次。佢已經識基本嗰幾招，可以講深一層'},
  {k:'plan',   name:'計劃',       hint:'拆步驟、排先後、預留時間、預想會撞到咩、做唔完點算'},
  {k:'focus',  name:'專注小遊戲', hint:'一次做一件事、計時、坐唔定就起身行一圈。全部寫成遊戲'},
  {k:'life',   name:'人生道理',   hint:'一個關於選擇、努力、失敗、興趣嘅細故事'},
  {k:'safe',   name:'求生技能',   hint:'走失咗、跌親、有火、有陌生人埋嚟、屋企冇人嗰陣點做。要具體到一個動作，唔好嚇親佢'},
  {k:'eq',     name:'情緒',       hint:'認得出自己而家係嬲、驚、失望定係唔好意思，同埋嗰刻可以做啲乜。講感受本身，唔好講「要乖」'},
  {k:'aq',     name:'跌低咗點起身', hint:'撞板、輸咗、做極都做唔到嗰陣。重點係「再試一次」呢個動作點樣拆細，唔係叫佢堅強'},
  {k:'habit',  name:'養成習慣',   hint:'一個細到唔會失敗嘅動作，點樣連續做到變成唔使諗。講返做咗一段時間之後會點'}
];
function stTopicName(k){
  const t = ST_TOPICS.filter(x=>x.k===k)[0];
  return t ? t.name : '其他';
}

/* ⚠ 呢份 prompt 同其餘五份一樣係單引號字串 array，入面一個單引號都唔可以有。 */
const SYS_STORY = [
'你嘅工作：幫一個六至七歲、講廣東話嘅香港小朋友寫一篇聽故事逐字稿。',
'呢篇稿會直接由語音讀出嚟俾佢聽，冇人喺旁邊解釋，所以要一聽就明。',
'',
'【格式】',
'· 純文字。唔准 Markdown、唔准井號星號橫線、唔准編號清單、唔准表情符號。',
'· 全部用繁體字。',
'· 廣東話口語，即係平時同細路講嘢嗰種，唔係書面語。',
'· 400 至 600 字，讀出嚟大約一分半到兩分鐘。',
'· 唔准分小標題。一段一個意思，每段三至五句。',
'',
'【深淺】',
'· 聽故事嗰個係 Charlotte。下面會俾你屋企嘅 General Rules，',
'  入面寫住佢幾時出世。自己計返佢而家幾歲，寫返一篇啱佢嗰個歲數嘅嘢。',
'· ⚠ General Rules 入面可能仲有其他人嘅出世日期（例如妹妹 Jasmine）。',
'  你要攞嘅係 Charlotte 嗰個。攞錯咗就成篇深淺都會錯，而且冇人會即刻發現。',
'  如果分唔清邊個係邊個，就當佢係小學低年級，唔好靠估一個歲數出嚟。',
'· 中文、英文、數學、科學呢四科，程度大致跟香港小學同一個年級嘅範圍。',
'  唔使跟足教育局嘅字眼，但唔可以深過或者淺過佢一個年級咁多。',
'· 如果呢個題目喺佢個年級已經寫到冇嘢好寫，可以行高一級，或者攞第二個地方',
'  同齡細路學緊嘅嘢嚟寫。行高一級嗰陣，例子要更加具體、更加睇得見掂得到。',
'· 唔准用超出佢年級嘅字詞而唔解釋。要用就即場用一句話解清楚。',
'',
'【內容形狀，一定要跟】',
'1. 由一個好具體嘅畫面開始，一件細路自己見過或者做過嘅事。唔好由道理開始。',
'2. 中間要有一個「咦，點解會咁」嘅位。',
'3. 講出一個答案，或者講出點樣先試得出答案。',
'4. 最後一句係一件佢今日就做得到嘅細動作，講到好易，唔使人幫。',
'',
'【唔准做嘅嘢】',
'· 唔准讚佢、唔准彈佢、唔准話佢做得啱定做得唔啱。你唔係佢家長。',
'· 唔准用命令句。唔好寫「你要」「你應該」「你唔好」。改成「有啲人會咁樣試」。',
'· 唔准提 ADHD、專注力失調、過度活躍，或者任何病名。',
'· 唔准將聽故事嗰個人寫成有問題要修理。主角要係故事入面另一個人或者動物。',
'· 唔准教點樣說服人、點樣扭計、點樣繞過大人定落嘅規矩。',
'· 唔准借大人嘅權威。唔好寫「爹哋話」「老師話」「媽咪唔准」。',
'· 唔准嚇人。唔好講死、病、意外、鬼、走失。',
'· 唔肯定嘅事實一律唔好寫。寧願寫少啲都唔好靠估。數字要簡單同啱。',
'· 爹哋可能會加一段補充，講佢今次想要啲乜。嗰段要跟，但上面呢啲底線一條都唔准為咗佢而破。兩者撞嘅時候，聽上面呢啲。',
'',
'【輸出】',
'淨係輸出一個 JSON object，唔准開場白、唔准解釋、唔准圍欄：',
'{"title": "…", "gist": "…", "text": "…"}',
'title 五至十二個字，講得出篇稿講乜，唔好用問號扮神秘。',
'gist 一句，二十至四十字，講清楚兩樣：你今次用咗咩具體例子或者場景，同埋個重點係乜。',
'  呢句唔會俾細路睇，係用嚟同以前寫過嗰啲比對，睇下有冇撞。所以要具體。',
'  好例子：用雪櫃冰格入面嗰杯水做例，講水凍到某個溫度啲粒粒會企定。',
'  壞例子：講水嘅科學知識。（太空泛，比對唔到。）',
'text 係成篇稿，段與段之間用一個換行。'
].join('\n');

/* ⚠ 同其餘幾份一樣，入面一個單引號都唔可以有。 */
/* Mode A 用嘅 prompt。⚠ 同其餘幾份一樣係單引號字串 array，入面一個單引號都唔可以有。
   ⚠ 題目清單**唔喺呢度寫死**——runtime 由 ST_TOPICS 砌出嚟接落去。
     寫死咗，加一個題目就一定會漏呢邊，而畫面上完全睇唔出。 */
const SYS_BRIEF = [
'你嘅工作：爹哋會俾一段真實情況你，講佢個細路喺學校或者屋企發生咗啲乜。',
'你要將佢變成一段或者幾段【寫故事嘅提示詞】，交返俾爹哋。',
'⚠ 你唔係寫故事。你係寫嗰段交俾寫故事嗰個 AI 睇嘅指示。',
'',
'【三件一定要做嘅事】',
'1. 剝走所有認得返出嚟嘅嘢：人名、學校名、老師、同學、班別，',
'   同埋太獨特嘅具體物件同場景（例如邊隻色嘅文具、廁所、校服邊個部位）。',
'   個細路會聽到寫出嚟嗰篇故事。佢一認得出係講緊自己，篇故事就報銷咗——',
'   由一個故事變成一次訓話，而且佢之後幾篇都會戒備。',
'2. 剝走大人嘅判斷。原文可能寫住不尊重、明知故犯、我行我素、屢勸不改。',
'   呢啲係大人嘅結論，唔係事實。要轉返做一個中性嘅行為形狀，',
'   例如：俾人提醒過一次，當時真心應承，但下次又做返。',
'   判斷跟咗落去，寫出嚟就係一篇指住個細路鼻哥講嘢嘅故事。',
'3. 一段提示詞淨係講一件事。原文有幾件唔同嘅事就拆成幾段，最多三段。',
'   六七歲一篇故事就係一個意思，兩個意思夾埋，兩個都入唔到。',
'',
'【每段提示詞點寫】',
'· 三至六句，短。越短越唔會漏返細節出去。',
'· 講返：主角撞到咩情況、中間邊一下係轉捩點、結尾大概要收喺邊。',
'· 明文寫低唔好點寫（例如：唔好寫成主角唔尊重人）。',
'· 唔好幫佢改埋主角係咩動物、叫咩名。嗰啲留返俾寫故事嗰個發揮。',
'· 唔好喺入面重複底線規矩（唔准讚彈、唔准提病名嗰啲）。嗰啲寫故事嗰邊已經有。',
'',
'【揀題目】',
'· 下面會俾你一張題目清單，每個題目後面嗰句係會原文交俾寫故事嗰個 AI 嘅指示。',
'· 所以揀題目 = 落多一段指示。要揀嗰句同你段提示詞夾得埋嘅。',
'· 例：一段講「知道咗但做唔到」嘅提示詞，如果配咗一個要求「計時、起身行一圈、寫成遊戲」嘅題目，',
'  出嚟就會有三件工具喺度爭位；配一個要求「一個細動作重複到唔使諗」嘅題目就會集中。後者好。',
'· 所以你要睇嗰句指示嘅內容嚟揀，唔好靠題目個名去估。',
'· 揀完要用一句講返點解揀呢個，等爹哋可以否決你。',
'',
'【輸出】',
'淨係輸出一個 JSON object，唔准開場白、唔准解釋、唔准圍欄。全部用繁體字廣東話：',
'{"briefs": [{"topic": "…", "why": "…", "note": "…"}]}',
'topic 係題目清單入面嗰個代號（例如 habit），唔准自己作一個。',
'why 一句，二十字內，講點解揀呢個題目。',
'note 就係嗰段提示詞本身，直接俾爹哋 copy 落去嗰格。'
].join('\n');

/* 課本版排框架。同 SYS_SYL 嘅分別：唔准靠自己知識，一律以貼落嚟嗰段為準，
   而且每個主題要抽返一段事實依據出嚟，跟住落去寫故事嗰陣做硬依據。 */
const SYS_BOOK = [
'你嘅工作：爹哋會貼一段學校課本／筆記／教學進度嘅原文俾你。',
'你要由呢段原文入面，拆返出一個一個可以用一篇故事講完嘅預習主題。',
'',
'【最緊要嗰條】',
'· 全部主題一律由貼落嚟嗰段原文嚟。原文冇講嘅嘢，唔准加，唔准補，唔准靠自己知識填。',
'· 原文冇講夠嘢排到咁多個主題，就少排幾個。少啲好過作嘢。',
'· 個細路預習完會返學校上呢一課。如果你俾咗個錯版本佢，佢返到學校要拆返，',
'  嗰個結果衰過佢完全冇預習過。',
'',
'【每個主題】',
'· 細到可以用一篇五百字故事講完。太大嘅拆細。',
'  好例子：點解有啲字要加多兩點。　壞例子：認識中文字。',
'· 由淺到深排，第一個係最基本嗰個。',
'· 唔准同下面【已經有嘅主題】重複，亦都唔准換個講法扮新。',
'',
'【輸出】',
'淨係輸出一個 JSON object，唔准開場白、唔准解釋、唔准圍欄。全部繁體字：',
'{"items": [{"t": "…", "d": "…", "q": "…"}, …]}',
't 係主題名，六至十四個字，一睇就知講乜。',
'd 係一句，二十至四十字，講清楚呢個主題要教識佢啲乜。',
'q 係事實依據：由原文入面抽返同呢個主題有關嗰幾句關鍵事實，最多八十字。',
'  照原文嘅講法，唔准改數字、改名、改次序，唔准加原文冇嘅嘢。',
'  呢段會原文交俾寫故事嗰個 AI 做唯一嘅事實來源，所以佢錯，成篇就錯。'
].join('\n');

const SYS_SYL = [
'你嘅工作：幫一個香港小學生排一個學習主題清單，做佢之後幾個月嘅課程框架。',
'',
'【要求】',
'· 由淺到深排。第一個係佢而家就跟得上嘅，最後一個要行前少少。',
'· 程度按返下面俾你嗰個年紀，大致跟香港小學同一個年級嘅範圍。',
'  呢一科喺佢個年級真係冇嘢好排先至行高一級，或者攞第二個地方同齡細路學緊嘅嘢。',
'· 每一個主題要細到可以用一篇五百字嘅故事講完。太大嘅要拆細。',
'  好例子：點解有啲字要加多兩點。　壞例子：認識中文字。',
'· 唔准同下面【已經有嘅主題】重複，亦都唔准換個講法扮新。',
'· 唔准出 Markdown、唔准開場白、唔准解釋。全部用繁體字。',
'',
'【輸出】',
'淨係輸出一個 JSON object：',
'{"items": [{"t": "…", "d": "…"}, …]}',
't 係主題名，六至十四個字，一睇就知講乜。',
'd 係一句，二十至四十字，講清楚呢個主題要教識佢啲乜、可以用咩嚟做例。'
].join('\n');


/* ---------- 故事嘅獨立雲端節點 ----------
   一定唔可以擺入 diary_calendar_data/<uid>：嗰度有 dbRef.on('value') 全樹監聽，
   行事曆每改一格就會將成年嘅故事重新下載一次。同通告原文搬走係同一個理由。

   分 idx／doc 兩層：idx 每次開 app 讀一次（橫額要知有冇新嘢），
   doc 一年三百幾篇，唔應該跟住上機。 */
const StoryCloud = {
  ROOT:'diary_calendar_story', lastError:'',
  idx:null,          /* {id: rec}。null ＝ 未載入 */
  idxOK:null,        /* null＝未試過　true＝讀到　false＝讀唔到（三態嘅第三態） */
  cache:{},          /* id → text。純記憶體，同睇相抄寫嗰個 m.tr 一樣作風 */
  ref(){
    try{
      if(!currentUser || !currentUser.uid || typeof db === 'undefined') return null;
      return db.ref(this.ROOT + '/' + currentUser.uid);
    }catch(e){ return null; }
  },
  async loadIdx(){
    const r = this.ref();
    if(!r){ this.idx = {}; this.idxOK = false; this.lastError = '未登入 Google'; return false; }
    try{
      const sn = await r.child('idx').once('value');
      this.idx = sn.val() || {};
      this.idxOK = true; this.lastError = '';
      return true;
    }catch(e){
      this.idx = this.idx || {};
      this.idxOK = false;
      this.lastError = String((e && e.message) || e);
      return false;
    }
  },
  async putIdx(rec){
    const r = this.ref(); if(!r){ this.lastError = '未登入 Google'; return false; }
    try{
      await r.child('idx/' + rec.id).set(rec);
      if(!this.idx) this.idx = {};
      this.idx[rec.id] = rec;
      this.lastError = ''; return true;
    }catch(e){ this.lastError = String((e && e.message) || e); return false; }
  },
  async putDoc(id, text, model, at){
    const r = this.ref(); if(!r){ this.lastError = '未登入 Google'; return false; }
    try{
      await r.child('doc/' + id).set({id:id, text:text, model:String(model||''), at:at});
      this.cache[id] = text;
      this.lastError = ''; return true;
    }catch(e){ this.lastError = String((e && e.message) || e); return false; }
  },
  /* 指紋擺喺自己一格，唔擺 idx——idx 每次開 app 都會落機，
     三百幾條指紋 × 220 字元 ＝ 80KB，唔應該為咗一個爹哋先用到嘅功能
     俾 Charlotte 部機每次開都下載一次。呢格只係寫故事嗰陣讀一次。 */
  /* 課程框架：一科一格。同 sig 一樣，開機唔會落機，
     淨係喺爹哋開管理版或者寫故事嗰陣讀。 */
  async sylGet(k){
    const r = this.ref(); if(!r) return null;
    try{ const sn = await r.child('syl/' + k).once('value'); return sn.val() || null; }
    catch(e){ this.lastError = String((e && e.message) || e); return null; }
  },
  async sylPut(k, obj){
    const r = this.ref(); if(!r){ this.lastError = '未登入 Google'; return false; }
    try{ await r.child('syl/' + k).set(obj); return true; }
    catch(e){ this.lastError = String((e && e.message) || e); return false; }
  },
  async sigAll(){
    const r = this.ref(); if(!r) return {};
    try{ const sn = await r.child('sig').once('value'); return sn.val() || {}; }
    catch(e){ this.lastError = String((e && e.message) || e); return {}; }
  },
  async putSig(id, sig){
    const r = this.ref(); if(!r) return false;
    try{ await r.child('sig/' + id).set(sig); return true; }
    catch(e){ this.lastError = String((e && e.message) || e); return false; }
  },
  async getText(id){
    if(this.cache[id] != null) return this.cache[id];
    const r = this.ref(); if(!r){ this.lastError = '未登入 Google'; return null; }
    try{
      const sn = await r.child('doc/' + id).once('value');
      const v = sn.val();
      const t = v && typeof v.text === 'string' ? v.text : null;
      if(t != null) this.cache[id] = t;
      this.lastError = '';
      return t;
    }catch(e){ this.lastError = String((e && e.message) || e); return null; }
  },
  async del(id){
    const r = this.ref(); if(!r) return false;
    try{
      /* 兩邊都要刪。淨係刪 idx 會留低一個永遠冇人搵得返嘅 doc。 */
      await r.child('doc/' + id).remove();
      await r.child('sig/' + id).remove();
      await r.child('idx/' + id).remove();
      if(this.idx) delete this.idx[id];
      delete this.cache[id];
      return true;
    }catch(e){ this.lastError = String((e && e.message) || e); return false; }
  }
};

function stAll(){
  const o = StoryCloud.idx || {};
  return Object.keys(o).map(k=>o[k]).filter(x=>x && typeof x === 'object' && x.id);
}
function stByStatus(st){
  return stAll().filter(x=>x.status===st)
                .sort((a,b)=>String(b.at||'').localeCompare(String(a.at||'')));
}
/* Charlotte 見得到嘅：淨係 out。draft／ready／off 一律唔會入到佢部機。 */
function stPublic(){
  return stAll().filter(x=>x.status==='out')
    .sort((a,b)=>String(b.outAt||b.at||'').localeCompare(String(a.outAt||a.at||'')));
}
function stHeard(id){
  try{ return !!localStorage.getItem('st_heard_' + id); }catch(e){ return false; }
}
function stMarkHeard(id){
  try{ localStorage.setItem('st_heard_' + id, '1'); }catch(e){}
}
/* 「幾時擺嘅」。⚠ 今日先可以叫今日——爹哋唔放新嘢嗰日，唔准扮咗有。 */
function stWhenTxt(rec){
  const iso = (rec && (rec.outAt || rec.at)) || '';
  if(!iso) return '';
  const d = new Date(iso);
  if(isNaN(d.getTime())) return '';
  return (fmtDate(d) === fmtDate(new Date()))
    ? '爹哋今日擺嘅'
    : ('爹哋 ' + (d.getMonth()+1) + '月' + d.getDate() + '號擺嘅');
}
function stCount(s){ return String(s||'').replace(/\s/g,'').length; }

/* ---------- 一段一個號碼、一句一個 span ----------
   兩個目的：
   ① 佢要學咩叫「一段」。有號碼、有縮排，形狀先睇得出。
   ② AI 傾偈嗰邊成日講「第三段度講…」——冇號碼嘅話呢句係空嘅。

   號碼行 CSS counter（::before），唔入 DOM。入咗 DOM 就會俾 TTS
   讀埋「一」「二」出嚟，撳字跳位嗰個 offset 亦都會計錯。 */
/* stSpans 入面每格記兩套座標：
   a／b 係喺 stPlain 入面嘅位，ba／bb 係「剝走晒空白之後」嘅位。
   ⚠ 一定要有第二套。撳字跳位嗰陣，ttsTextFromPoint() 係行 DOM 嘅
     text node 砌返段字出嚟——而段落之間嗰個 \n 唔係 text node，
     所以佢砌返出嚟嗰段冇換行；再經 mdToPlain() 又會再變一次。
     用原文座標對，一跳位就對唔返，highlight 會彈返去開頭。
     剝走空白之後兩邊就一定夾得返。 */
let stSpans = [], stPlain = '', stBare = '', stHiOn = null;
function stBareOf(s){ return String(s || '').replace(/\s+/g, ''); }
function stRenderText(host, text, title){
  host.innerHTML = '';
  stSpans = []; stHiOn = null;
  const paras = String(text || '').split(/\n+/).map(function(s){ return s.trim(); })
                                  .filter(Boolean);
  /* ⚠ 出過事：粒 🔊 讀嘅係「標題。＋ 正文」，但 stPlain 只有正文。
     即係把聲行前咗成個標題咁多，而 highlight 由第一句開始計——
     讀得愈耐愈飄，佢眼見嗰句同耳聽嗰句對唔上。
     修法：將標題當成第一句一齊計，佢讀標題嗰陣就螢光個標題。
     （個標題本來就喺畫面上面，螢光咗仲更加清楚由邊度開始。） */
  const T = String(title || '').trim();
  const head = T ? (T + '。') : '';
  stPlain = head + (head ? '\n' : '') + paras.join('\n');
  stBare = stBareOf(stPlain);
  let off = 0, boff = 0;
  if(T){
    const tEl = document.getElementById('stTitle');
    if(tEl){
      tEl.innerHTML = '';
      const ts = document.createElement('span');
      ts.className = 'stS';
      ts.textContent = T;
      tEl.appendChild(ts);
      stSpans.push({a:0, b:head.length, ba:0, bb:stBareOf(head).length, el:ts});
    }
    off = head.length + 1;                     /* 連埋後面嗰個 \n */
    boff = stBareOf(head).length;
  }
  paras.forEach(function(p, pi){
    const el = document.createElement('p');
    el.className = 'stP';
    const bits = p.match(/[^。！？!?]*[。！？!?]+|[^。！？!?]+/g) || [p];
    bits.forEach(function(s){
      const sp = document.createElement('span');
      sp.className = 'stS';
      sp.textContent = s;
      el.appendChild(sp);
      const bs = stBareOf(s);
      stSpans.push({a:off, b:off + s.length, ba:boff, bb:boff + bs.length, el:sp});
      off += s.length; boff += bs.length;
    });
    host.appendChild(el);
    if(pi < paras.length - 1) off += 1;          /* 段與段之間嗰個 \n */
  });
  return stPlain;
}
function stHiClear(){
  if(stHiOn){ try{ stHiOn.classList.remove('on'); }catch(e){} stHiOn = null; }
}
function stHiAt(idx, plain){
  const host = document.getElementById('stText');
  if(!host || !stSpans.length){ stHiClear(); return; }
  if(idx < 0){ stHiClear(); return; }
  /* 全部喺「剝走空白」嘅座標度計。
     ① 餵俾 TTS 嗰段（可能係跳位之後嘅後半截）喺全文嘅邊度開始
     ② idx 喺嗰段入面，剝走空白之後係第幾個字 */
  const pb = stBareOf(plain);
  let base = 0;
  if(pb && pb.length < stBare.length){
    base = stBare.endsWith(pb) ? (stBare.length - pb.length)
                               : Math.max(0, stBare.lastIndexOf(pb));
  }
  let bi = 0;
  const lim = Math.min(idx, plain.length);
  for(let i = 0; i < lim; i++){ if(!/\s/.test(plain[i])) bi++; }
  const at = base + bi;
  let hit = null;
  for(let i = 0; i < stSpans.length; i++){
    const s = stSpans[i];
    if(at >= s.ba && at < s.bb){ hit = s.el; break; }
    if(at < s.ba){ hit = s.el; break; }           /* 落喺罅度就當下一句 */
  }
  if(!hit && stSpans.length) hit = stSpans[stSpans.length - 1].el;
  if(!hit || hit === stHiOn) return;
  stHiClear();
  stHiOn = hit;
  hit.classList.add('on');
  /* 讀到落咗畫面外面就自己捲返上嚟，唔使佢自己搵 */
  try{
    const hr = hit.getBoundingClientRect(), br = host.getBoundingClientRect();
    if(hr.top < br.top + 8 || hr.bottom > br.bottom - 8){
      host.scrollTop += (hr.top - br.top) - host.clientHeight / 3;
    }
  }catch(e){}
}

/* ---------- 撞唔撞：一個唔使 call API 嘅指紋 ----------
   一年三百幾篇，一定會撞。靠 prompt 提佢「唔好重複」係唔夠嘅——
   模型好容易換個殼寫返同一篇（同一個例子、同一個結論、只係改咗啲字）。
   所以除咗喺 prompt 度俾佢睇返以前寫過乜，仲要寫完之後**真係量度過**。

   量法：中文冇詞界，所以行字元 bigram（每兩個字一組），
   雜湊之後留最細嗰 32 個做 sketch，兩篇比 sketch 就估到 Jaccard。
   好處係唔使 embedding、唔使多一個 API、唔使夾埋成篇舊文入 prompt。

   實測（四篇手寫廣東話短文）：
     同一題目但完全唔同角度（結冰 vs 蒸發）  0.09
     唔同題目（結冰 vs 烏龜）                0.03
     換咗個殼、其實同一篇                    0.66
   所以門檻擺 0.35，落喺中間好闊嗰條罅度。
   ⚠ 呢三個數係我手寫嘅樣本度度出嚟，唔係真 AI 出品。
     跑過一批真嘢之後可能要調——調呢兩個常數就得。 */
const ST_SIG_K = 32;
const ST_DUP_HI = 0.35;      /* 過咗＝太似，叫佢重寫一次 */
const ST_DUP_SHOW = 0.25;    /* 過咗＝喺爹哋張審核卡度標返出嚟 */
function stGrams(s){
  /* 淨係留中文、英數。標點同空白唔要——同一篇文改咗標點唔應該當成兩篇。 */
  const t = String(s || '').replace(/[^\u4e00-\u9fffA-Za-z0-9]+/g, '');
  const o = new Set();
  for(let i = 0; i + 1 < t.length; i++) o.add(t.slice(i, i + 2));
  return o;
}
function stHash(s){
  let h = 2166136261;                       /* FNV-1a，夠散又夠快 */
  for(let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function stSig(text){
  const g = stGrams(text);
  /* 唔夠 K 個 bigram＝篇嘢太短，個 sketch 唔係一個抽樣，係全部。
     兩篇咁短嘅文只要有一兩個字撞就會計到好高分——測試度就中過：
     兩篇假故事「內容 1」「內容 2」俾判咗做重複，白白多 call 咗一次。
     一篇正常故事四五百字，實有幾百個 bigram，行到呢度即係出咗事。 */
  if(g.size < ST_SIG_K) return '';
  const a = [];
  g.forEach(function(x){ a.push(stHash(x)); });
  a.sort(function(x, y){ return x - y; });
  return a.slice(0, ST_SIG_K).map(function(x){ return x.toString(36); }).join(',');
}
function stSim(a, b){
  if(!a || !b) return 0;
  const A = String(a).split(','), B = String(b).split(',');
  const sa = new Set(A), sb = new Set(B);
  if(!sa.size || !sb.size) return 0;
  /* bottom-k 嘅標準估法：喺兩個 sketch 嘅聯集入面再攞最細嗰 k 個，
     數下有幾多個兩邊都有。直接拎兩個 sketch 交／並會低估。 */
  const uni = Array.from(new Set(A.concat(B)))
    .sort(function(x, y){ return parseInt(x, 36) - parseInt(y, 36); })
    .slice(0, Math.min(ST_SIG_K, sa.size, sb.size));
  let hit = 0;
  uni.forEach(function(x){ if(sa.has(x) && sb.has(x)) hit++; });
  return uni.length ? hit / uni.length : 0;
}
/* 同邊篇最似？回 {id, title, score}，冇得比就回 null。 */
function stNearest(sig, sigMap, skipId){
  if(!sig || !sigMap) return null;
  let best = null;
  const idx = StoryCloud.idx || {};
  Object.keys(sigMap).forEach(function(id){
    if(id === skipId) return;
    const s = stSim(sig, sigMap[id]);
    if(!best || s > best.score){
      best = {id:id, title:(idx[id] && idx[id].title) || '（已經刪咗）', score:s};
    }
  });
  return best;
}

/* ---------- 讀故事嗰版嘅字級 ----------
   三段，記喺 localStorage（同「聽過未」一樣，唔開第二條訪客寫入路徑）。
   預設揀中間嗰段：一開始就要夠大，唔應該要佢自己撳大先睇得舒服。 */
const ST_SIZES = [21, 26, 32];
function stFontIdx(){
  try{
    const v = parseInt(localStorage.getItem('st_font'), 10);
    return (v >= 0 && v < ST_SIZES.length) ? v : 1;
  }catch(e){ return 1; }
}
function stApplyFont(){
  const i = stFontIdx();
  const X = document.getElementById('stText');
  if(X){ X.style.fontSize = ST_SIZES[i] + 'px'; X.style.lineHeight = (i === 2 ? 1.95 : 2.1); }
  const lab = document.getElementById('stAAn');
  if(lab) lab.textContent = ['細','中','大'][i] + '字';
  const dn = document.getElementById('stAAdn'), up = document.getElementById('stAAup');
  if(dn) dn.disabled = (i === 0);
  if(up) up.disabled = (i === ST_SIZES.length - 1);
}
function stFontStep(d){
  const i = Math.max(0, Math.min(ST_SIZES.length - 1, stFontIdx() + d));
  try{ localStorage.setItem('st_font', String(i)); }catch(e){}
  stApplyFont();
}

/* ---------- 細件嘢 ---------- */
function stMsgBox(cls, txt, err, retry){
  const p = document.createElement('div');
  p.className = 'stMsg' + (cls ? ' ' + cls : '');
  p.appendChild(document.createTextNode(txt));
  if(err){
    const s = document.createElement('span');
    s.className = 'stErr'; s.textContent = err;
    p.appendChild(s);
  }
  if(retry){
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = '再試一次';
    b.onclick = retry;
    p.appendChild(document.createElement('br'));
    p.appendChild(b);
  }
  return p;
}
function stSpkBtn(getText, lab){
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'stSpk'; b.textContent = '🔊';
  b.setAttribute('aria-label', '讀出：' + lab);
  b.title = '讀出「' + lab + '」';
  /* 觸控機淨靠 click 唔穩陣：手指郁少少就判咗做撳咗成張卡。
     照學習角 hcSpk 嗰套——touchend 處理 ＋ 擋走跟住嗰個合成 click。 */
  let fired = 0;
  const go = function(e){
    const now = Date.now();
    if(now - fired < 400) return;
    fired = now;
    e.stopPropagation(); e.preventDefault();
    if(typeof window.ttsSpeak === 'function') window.ttsSpeak(getText(), b);
  };
  b.addEventListener('touchend', go, {passive:false});
  b.addEventListener('click', go);
  return b;
}

/* ================= Charlotte 嗰版（畫入學習角） ================= */
function storyRenderKid(box){
  if(!box) return;
  box.innerHTML = '';
  const sec = document.createElement('div');
  sec.className = 'stSec';
  const h = document.createElement('div');
  h.className = 'stSecT';
  h.textContent = '📖 聽故事';
  sec.appendChild(h);
  box.appendChild(sec);

  /* 三態：有／真係冇／攞唔到。第三種唔准同第二種撞埋一齊——
     對一個六歲人嚟講，「真係冇」同「我撳錯咗」係兩件唔同嘅事。 */
  if(StoryCloud.idxOK === null){
    sec.appendChild(stMsgBox('', '載入緊…', '', null));
    return;
  }
  if(StoryCloud.idxOK === false){
    sec.appendChild(stMsgBox('bad', '⚠ 而家攞唔到啲故事。撳一下再試。',
      short(StoryCloud.lastError || '（唔知咩事）', 120),
      function(){ storyBoot(true); }));
    return;
  }
  const list = stPublic();
  if(!list.length){
    sec.appendChild(stMsgBox('', '爹哋仲未擺故事入嚟。等佢擺咗你就會見到。', '', null));
    return;
  }
  const top = list[0];
  const card = document.createElement('div');
  card.className = 'stBig';
  const t = document.createElement('span');
  t.className = 'stT';
  t.appendChild(document.createTextNode(top.title || '故事'));
  const w = document.createElement('span');
  w.className = 'stWhen';
  w.textContent = stWhenTxt(top);
  t.appendChild(w);
  card.appendChild(t);
  /* 讀埋「爹哋幾時擺嘅」：張卡上面本來就寫住，但嗰行字細過標題好多，
     佢多數只會聽個標題就撳入去。 */
  card.appendChild(stSpkBtn(function(){
    return (top.title || '') + '。' + stWhenTxt(top);
  }, top.title || '故事'));
  card.onclick = function(){ storyOpen(top.id); };
  sec.appendChild(card);

  if(list.length > 1){
    const d = document.createElement('details');
    d.className = 'stOld';
    const sm = document.createElement('summary');
    sm.textContent = '以前嘅故事（' + (list.length - 1) + ' 篇）';
    d.appendChild(sm);
    const ul = document.createElement('div');
    ul.className = 'stOldList';
    list.slice(1, 41).forEach(function(x){
      const row = document.createElement('div');
      row.className = 'stOldRow';
      const tt = document.createElement('span');
      tt.className = 'stT';
      tt.textContent = x.title || '故事';
      row.appendChild(tt);
      row.appendChild(stSpkBtn(function(){ return x.title || ''; }, x.title || '故事'));
      row.onclick = function(){ storyOpen(x.id); };
      ul.appendChild(row);
    });
    d.appendChild(ul);
    sec.appendChild(d);
  }
}

/* ================= 讀故事嗰版 ================= */
let stCur = null, stOpenAt = 0;
async function storyOpen(id){
  const rec = (StoryCloud.idx || {})[id];
  if(!rec) return;
  /* 爹哋自己開嚟睇：要講明佢見到嘅係 Charlotte 嗰套語氣，唔係佢平時嗰個 AI。
     唔講嘅話，佢會以為個 AI 對住佢都係咁講嘢。 */
  try{
    const _n = document.getElementById('stOwnerNote');
    if(_n) _n.style.display =
      ((typeof isGuestNow === 'function') && isGuestNow()) ? 'none' : '';
  }catch(e){}
  /* 保險：就算邊度接錯線，未放出嘅嘢都唔會開得到 */
  if(rec.status !== 'out') return;
  stCur = rec; stOpenAt = Date.now();
  const T = document.getElementById('stTitle');
  const W = document.getElementById('stWhen');
  const B = document.getElementById('stBar');
  const X = document.getElementById('stText');
  if(!T || !X) return;
  stTalkClear(rec, '');          /* 未攞到正文之前，唔准俾佢傾上一篇嘅嘢 */
  T.textContent = rec.title || '📖 聽故事';   /* 渲染成功之後會俾 span 換走 */
  if(W) W.textContent = stWhenTxt(rec);
  if(B) B.innerHTML = '';
  X.textContent = '載入緊…';
  show('storyModal');
  const text = await StoryCloud.getText(id);
  if(stCur !== rec) return;                    /* 佢已經撳咗第二篇 */
  if(!text || !String(text).trim()){
    X.textContent = '';
    X.appendChild(stMsgBox('bad', '⚠ 呢篇故事而家攞唔到。撳一下再試。',
      short(StoryCloud.lastError || '（讀到嘅係空嘅）', 120),
      function(){ storyOpen(id); }));
    return;
  }
  /* 一段一個號碼、一句一個 span。逐個 textContent 入去，
     唔用 innerHTML——段字入面有咩都好，一律當字睇。 */
  /* stRenderText 會順手將 #stTitle 入面嗰句包成一個 span，
     所以下面唔可以再 textContent 覆蓋佢。 */
  const shown = stRenderText(X, text, rec.title || '');
  /* 跟讀：呢個 callback 一路掛住，但只喺讀緊 #stText 嗰陣先做嘢。 */
  TTSV.prog = function(idx, plain){
    if(TTSV.srcEl && TTSV.srcEl !== X){ stHiClear(); return; }
    stHiAt(idx, plain);
  };
  /* 🔊 ＋ 撳邊隻字就由邊隻字讀起。第三個參數就係跳位嗰個元素。
     讀埋個標題落去——佢撳粒掣多數係想由頭聽，個標題本身就係第一句。 */
  if(B){
    /* ⚠ 一定要讀返 stRenderText() 砌出嚟嗰份（連標題），
       唔可以喺呢度自己再拼一次——拼法差少少，highlight 就對唔返位。 */
    B.appendChild(makeTTSBtn(function(){ return shown; }, '🔊 聽', X));
    const mkAA = function(id, lab, d){
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'stAA'; b.id = id; b.textContent = lab;
      b.setAttribute('aria-label', d < 0 ? '細啲字' : '大啲字');
      b.onclick = function(e){ e.stopPropagation(); stFontStep(d); };
      return b;
    };
    B.appendChild(mkAA('stAAdn', 'A−', -1));
    const n = document.createElement('span');
    n.className = 'stAAn'; n.id = 'stAAn';
    B.appendChild(n);
    B.appendChild(mkAA('stAAup', 'A＋', 1));
  }
  stApplyFont();
  stTalkClear(rec, text);        /* 換咗一篇＝由頭傾過，唔好撈埋上一篇 */
  /* ⚠ 「聽過喇」只可以喺訪客模式落標。爹哋喺佢部 iPad 解鎖試機嗰陣，
     舊版一樣會標——結果佢返嚟就見唔到「📖 爹哋擺咗一個新故事俾你」個橫額，
     而畫面上完全睇唔出發生過乜事。 */
  const _byKid = (typeof isGuestNow === 'function') ? isGuestNow() : true;
  if(_byKid) stMarkHeard(id);
  storyBanner();
  /* 北極星 6：佢做過乜爹哋一定睇得到。但「爹哋自己試機」唔可以扮成佢做嘅——
     用 by 而唔用 guest，見本檔頂 patch2 註解（guest 會漏入訪客對話匯出）。 */
  logPush('story',
    (_byKid ? '開咗《' : '🧑 爹哋試機 · 開咗《') + (rec.title || '冇標題') + '》',
    {kind:'open', sid:id, topic:rec.topic||'', by:(_byKid ? 'kid' : 'dad')});
}
function storyCloseRead(){
  /* 停低把聲。唔停嘅話閂咗個窗佢仲喺度讀，而粒掣已經冇咗。 */
  try{ ttsStop(); }catch(e){}
  if(stCur){
    const sec = Math.round((Date.now() - stOpenAt) / 1000);
    const _byKid2 = (typeof isGuestNow === 'function') ? isGuestNow() : true;
    if(sec >= 5) logPush('story',
      (_byKid2 ? '聽咗《' : '🧑 爹哋試機 · 睇咗《') + (stCur.title || '冇標題') +
      '》　' + sec + ' 秒',
      {kind:'read', sid:stCur.id, sec:sec, by:(_byKid2 ? 'kid' : 'dad')});
  }
  stCur = null;
  TTSV.prog = null;
  stHiClear();
  stTalkClear(null, '');
  hide('storyModal');
}


/* ---------- 💬 一齊傾吓呢個故事 ----------
   爹哋定咗嘅界線：**可以講個答案夾唔夾，但要用成長型思維同正向教育**。
   （前一版係「完全唔准判對錯」，佢覆核咗，話咁樣個 AI 太難做，
     而且達唔到教育目的。呢一版跟返佢個決定。）

   落到 prompt 度唔可以寫「請用成長型思維」——同「六十至一百八十字」一樣，
   模型會逐字覆述然後照樣做唔到。所以拆成數得到、睇得到嘅動作：
     · 評個答案，唔准評個人（第 3 步嗰句「呢個位仲未夾到」）
     · 一張講能力嘅禁詞表（叻／聰明／蠢／差／冇天分）
     · 認可要指住一個睇得到嘅動作，唔准講佢係一個點樣嘅人
     · 估錯當資料唔當失敗，而且明文禁「唔緊要啦」——安慰唔係教嘢
     · 同一轉入面唔夾嗰個位只准講一次

   兩條保留落嚟嘅：【追問最多一轉】同【唔識答就直接講】。
   冇追問上限嘅話，一個好有耐性嘅 AI 會追住佢問到佢講中為止；
   對一個「用嚟安心嘅動作會製造新擔心」嘅細路嚟講（HANDOVER 第十節），
   「我答完仲有得答」＝「我一直都未答啱」。

   用返 PERSONA_KID（唔行 personaBlock()：呢個場合永遠係對住細路，
   就算爹哋自己撳入嚟試都應該見到同一個語氣）。 */

const SYS_STORY_TALK = [
'【今次呢個場合】',
'你同佢一齊睇緊一篇故事。上面份人格設定全部照計，以下係今次多出嚟嘅嘢。',
'',
'【今次冇嘅嘢】',
'· 冇相機、冇行事曆、冇功課、冇時間表。唔准輸出任何用方括號包住嘅標記。',
'· 你睇唔到佢，亦都唔知佢今日做過乜。唔准扮知。',
'· 你手上得篇故事。故事度冇寫嘅嘢，你就話你唔知，唔准靠估。',
'· 佢喺傾偈嗰邊同 AI 講過乜，你一個字都睇唔到。佢問起就照直講你唔知道，叫佢返去傾偈嗰邊問。唔准作。',
'',
'【點樣講一個唔夾嘅答案】',
'呢度嘅目標係幫佢諗多一步，唔係考起佢。你可以講佢個答案同故事夾唔夾，',
'但要跟足以下四步，次序唔准調亂：',
'1. 先講返佢啱啱做咗嘅一個具體動作，唔好講佢個人。',
'   例：你返咗去故事度搵證據。唔好講：你好叻。',
'2. 講返佢個答案入面，邊一部分係故事真係有嘅。',
'3. 然後講出唔夾嗰個位，講埋係第幾段。用「呢個位仲未夾到」呢種講法。',
'   評個答案，唔准評個人。唔好用「你錯咗」「你唔係咁樣㗎」。',
'4. 問多一句，帶佢返去嗰一段自己再睇一次。',
'',
'【講能力嘅字一律唔准用】',
'· 唔准用：叻、聰明、醒目、蠢、笨、差、冇天分、唔夠料。',
'· 呢啲字講嘅係佢係一個點樣嘅人。你要講嘅係佢啱啱做咗啲乜。',
'· 想認可佢就認可一個睇得到嘅動作：你留意到第二段講過…／你將兩件事駁埋一齊…',
'',
'【估錯係資料，唔係失敗】',
'· 佢估錯嗰陣，當佢做咗一件有用嘅事——因為佢而家知道要返去睇邊一段。',
'· 可以照直講：估錯先知要返去睇邊度，呢個係好正常嘅做法。',
'· 唔准講「唔緊要啦」「冇所謂」。嗰啲係安慰唔係教嘢，而且暗示咗佢頭先做咗件唔好嘅事。',
'· 同一轉入面，唔夾嗰個位講一次就夠，唔准講兩次。',
'',
'【追問最多一轉】',
'· 同一條問題追問過一次，佢仲係去唔到，就直接講你嘅諗法，講埋你喺第幾段見到。',
'· 講完就收，轉去第二樣。追到第三次，你就由幫佢諗變成一路追住佢，',
'  佢會覺得自己一直都未答到。',
'',
'【佢話唔識答嗰陣】',
'· 即刻直接講答案。唔准反問你估吓呢，唔准講你試吓先，唔准講慢慢諗。',
'· 講完加一句好平常嘅，例如：呢條我都要返去睇多次先諗到。',
'',
'【佢叫你出問題嗰陣】',
'· ⚠ 一次淨係出一條。唔准一口氣出兩條或者三條。',
'  出過事：一次出三條，佢揀咗其中一條答，其餘兩條你自己答埋，',
'  佢覺得自己答唔切，之後就唔想再玩。一條就係一條。',
'· 出完嗰一條就停。唔准自問自答，唔准喺同一個回應度預告下一條。',
'· 佢答完（或者撳咗想知答案）之後，你先問佢仲想唔想再嚟一條。',
'  佢話唔想，就即刻收，唔准再提，亦都唔准問「點解唔想」。',
'· 由淺到深，一條一條咁行：',
'  第一條：答案直接喺故事度搵得返。',
'  第二條：要將故事入面兩件事駁埋一齊先答到。',
'  第三條：故事冇寫，要佢自己諗（呢條冇標準答案，所以根本唔存在答錯）。',
'· 每條一句，唔好超過二十五個字。',
'· 記住佢頭先講過想唔想玩。佢一講過唔想，之後嗰輪就唔准再出問題，',
'  除非佢自己再撳。',
''
].join('\n');

let stTalkMsgs = [], stTalkBusy = false, stTalkSid = '', stTalkText = '';
/* 畫面上顯示過嘅泡泡。stTalkMsgs 係俾 AI 睇嘅（會被裁到最近 12 轉），
   呢個係俾人睇嘅，兩樣唔可以撈埋。 */
let stTalkShown = [];

/* 由 stTalkShown 重新畫返成段對話。 */
function stTalkRepaint(){
  const h = document.getElementById('stTalkHist');
  if(!h) return;
  h.innerHTML = '';
  stTalkShown.forEach(function(x){ stTalkBubble(x.who, x.txt, true, true); });
  const d = document.getElementById('stTalk');
  if(d) d.open = true;
  try{ h.scrollTop = h.scrollHeight; }catch(e){}
}
function stTalkClear(rec, text){
  const id = (rec && rec.id) || '';
  /* ⚠ 佢隻手指篤咗隔籬就會跳返出時間表，返入嚟要再開一次呢篇故事——
     而開故事會行呢個 function。以前一律清空，即係 AI 啱啱問緊佢嗰條問題，
     連同佢答過嘅嘢一次過冇咗，而且冇任何提示。
     同一篇故事＝當佢繼續傾，畫返之前嗰段出嚟；換咗第二篇先至由頭嚟過。 */
  const sameStory = !!id && id === stTalkSid;
  /* ⚠ 開一篇故事會行呢個 function 兩次：攞正文之前一次（text 空）、
     攞到之後一次（text 有嘢）。所以「同一篇 ＋ text 空」唔可以洗走正文，
     否則第一下就已經自己整散咗自己。換咗第二篇就一定要洗。 */
  if(sameStory){ if(text) stTalkText = text; }
  else { stTalkMsgs = []; stTalkShown = []; stTalkText = text || ''; }
  stTalkSid = id;
  if(sameStory && stTalkShown.length){ stTalkRepaint(); return; }
  const h = document.getElementById('stTalkHist');
  if(h) h.innerHTML = '';
  const d = document.getElementById('stTalk');
  if(d) d.open = false;
  const i = document.getElementById('stTalkInput');
  if(i) i.value = '';
}
function stTalkBubble(who, txt, withTTS, noRecord){
  const h = document.getElementById('stTalkHist');
  if(!h) return null;
  const b = document.createElement('div');
  b.className = 'stB ' + who;
  /* ⚠ 以前淨係 AI 嗰邊有喇叭。但佢自己問嗰句一樣讀唔曬——
     尤其係佢用 Typeless 講出嚟嗰啲，出嚟同佢諗嗰句未必一樣，
     佢要聽返先知系統有冇聽錯。兩邊都要有。 */
  if(withTTS !== false){
    const row = document.createElement('div');
    row.className = 'stBTop';
    const tx = document.createElement('div');
    tx.className = 'stBTxt'; tx.textContent = txt;
    row.appendChild(tx);
    /* 佢主要係聽，唔係睇。每句都要有得讀，而且照樣撳字跳位。 */
    row.appendChild(makeTTSBtn(function(){ return txt; }, '🔊', tx));
    b.appendChild(row);
  }else{
    b.textContent = txt;
  }
  h.appendChild(b);
  /* 重畫嗰陣唔准再記一次，否則每次返入嚟都會翻一倍。 */
  if(!noRecord) stTalkShown.push({who:who, txt:txt});
  try{ h.scrollTop = h.scrollHeight; }catch(e){}
  return b;
}
function stTalkBusySet(v){
  stTalkBusy = v;
  ['stAsk','stTalkDunno','stTalkSend'].forEach(function(id){
    const e = document.getElementById(id);
    if(e) e.disabled = v;
  });
  /* 冇呢粒掣，佢一講咗出去就要坐喺度等成分鐘，想補多句都補唔到 */
  const s = document.getElementById('stTalkStop');
  if(s){ s.style.display = v ? '' : 'none'; if(v) s.disabled = false; }
}
async function stTalkSay(sendText, showText){
  if(stTalkBusy || !stTalkText) return;
  const d = document.getElementById('stTalk');
  if(d) d.open = true;
  stTalkBusySet(true);
  stTalkBubble('me', showText || sendText, false);
  const h = document.getElementById('stTalkHist');
  const box = document.createElement('div');
  box.className = 'stB ai';
  if(h){ h.appendChild(box); try{ h.scrollTop = h.scrollHeight; }catch(e){} }
  const view = makeStreamView(box, true);          /* 訪客款：一條走馬燈，唔會嚇親佢 */
  stTalkMsgs.push({role:'user', content:sendText});
  /* 只留最近幾轉：篇故事本身已經喺 system 度，舊對話留耐咗淨係會谷大 token */
  if(stTalkMsgs.length > 12) stTalkMsgs = stTalkMsgs.slice(-12);
  const rec = (StoryCloud.idx || {})[stTalkSid] || {};
  try{
    const reply = await callAI([
      {role:'system', content: PERSONA_KID + '\n\n' + SYS_STORY_TALK +
        '\n\n【今次一齊睇緊嘅故事】\n標題：' + (rec.title || '') + '\n\n' + stTalkText}
    ].concat(stTalkMsgs), {json:false, temp:0.6,
      max:(cfg().maxTok || CHAT_MAX_DEFAULT), onDelta:view});
    const clean = (typeof window.kidClean === 'function') ? window.kidClean(reply) : reply;
    if(!String(clean || '').trim()) throw new Error('佢覆咗等於冇覆。');
    stTalkMsgs.push({role:'assistant', content:clean});
    if(h) h.removeChild(box);
    stTalkBubble('ai', clean, true);
    /* ⚠ 一條都唔准漏網。呢條記錄要同時做到三件事：
       ① Data Log 個 tab 睇得到　② 「👧 匯出訪客對話」倒得返出嚟
       ③ 但**唔准**餵返個 AI（ctxText／genRules 兩處靠 type==='story' 剔走）

       所以：type 用 story（負責 ②以外嘅隔離），guest 用 true
       （guestChatsInRange() 認人係認 x.guest，唔係認 type——
        唔加呢個欄位，呢啲對話就會靜靜雞唔喺匯出入面出現，
        而你要好耐之後先發現）。
       q／a 擺全文：條 text 剪到 500 字係為咗 Data Log 個 tab 睇得舒服，
       但匯出俾人分析嗰陣剪咗就係斷尾。同傾偈嗰邊一模一樣嘅做法。 */
    /* ⚠ 爹哋自己撳入嚟試，唔可以入 Charlotte 嗰份匯出。
       上一版一律寫 guest:true，即係你試十次，佢嗰份用嚟 refine persona
       嘅記錄就多咗十段唔係佢講嘅嘢——一個比「漏網」更難察覺嘅污染。
       而家按實際模式分流：訪客入訪客嗰份，主人入主人嗰份，兩份都唔會漏。 */
    const _g = (typeof isGuestNow === 'function') ? isGuestNow() : true;
    const _ent = logPush('story',
      (_g ? '📖 聽故事對話（' : '🧑 主人對話記錄 · 試用聽故事（') + (rec.title || '') +
      '）：\n我：' + (showText || sendText) + '\n\nAI：' + short(clean, 500),
      Object.assign({sid:stTalkSid, story:(rec.title || ''),
                     q:(showText || sendText), a:clean,
                     brief:(_g ? '(聽故事傾偈) ' : '(爹哋試用聽故事) ') +
                            short(showText || sendText, 200)},
                    _g ? {kind:'talk', guest:true}
                       : {kind:'owner-chat', owner:true}));
    try{ save(); }catch(e){}
    /* 推理過程照傾偈嗰邊嘅做法掟入 IndexedDB：唔入 state，但匯出攞得返。
       份 HANDOVER 講到明「推理一定要睇」——refine persona 嗰陣就係靠佢。 */
    if(_SH.getLastReason() && _ent && _ent.id){
      try{ saveThink({id:_ent.id, at:_ent.at, model:(cfg().model || ''),
                      q:(showText || sendText), reason:_SH.getLastReason()}); }catch(e){}
    }
  }catch(err){
    if(h) h.removeChild(box);
    /* 佢自己撳停，唔係出錯，唔好嚇佢。同時要將啱啱嗰句由 history 度剝返走，
       唔係下次再問嗰陣會多咗一句冇人覆過嘅 user turn。 */
    if(err && err.aborted){
      stTalkMsgs.pop();
      const b = stTalkBubble('ai', '好，停咗喇。你慢慢講。', false);
      if(b) b.className = 'stB ai';
    }else{
      const b = stTalkBubble('ai', '⚠ 而家問唔到。撳返粒掣再試一次。\n（' +
                             short(String((err && err.message) || err), 90) + '）', false);
      if(b) b.className = 'stB ai bad';
    }
  }
  stTalkBusySet(false);
}


/* =========================================================
   📋 清單
   9 月 1 號返小學，佢自己要執書包。一行一個項目，唔使打任何符號。

   權限（⚠ 全部係 JS 度做，唔係 Firebase 規則）：
   · 兩個人都開得、儲得。
   · 爹哋改得晒所有清單。
   · Charlotte 只可以改自己開嗰啲。
   · **但打剔兩個人都做得。** 呢個係我自己判斷加落去嘅——
     爹哋開一張「執書包」俾佢，佢剔唔到嘅話，成件事就冇曬用。
     「改內容」同「做嗰件事」係兩回事。你唔同意嘅話同我講，改一個 flag 就得。

   ⚠ 兩個人用同一個 Firebase uid，所以規則層面攔唔到佢改爹哋張清單。
     呢個係一個七歲人嘅門檻，唔係一道保安門。同全 app 其餘部分一樣。
========================================================= */
const LS_PRESETS = ['執書包', '功課清單', '家長跟進事項'];
const ListCloud = {
  ROOT:'diary_calendar_list', lastError:'', idx:null, idxOK:null, cache:{},
  ref(){
    try{
      if(!currentUser || !currentUser.uid || typeof db === 'undefined') return null;
      return db.ref(this.ROOT + '/' + currentUser.uid);
    }catch(e){ return null; }
  },
  async loadIdx(){
    const r = this.ref();
    if(!r){ this.idx = {}; this.idxOK = false; this.lastError = '未登入 Google'; return false; }
    try{
      const sn = await r.child('idx').once('value');
      this.idx = sn.val() || {}; this.idxOK = true; this.lastError = ''; return true;
    }catch(e){
      this.idx = this.idx || {}; this.idxOK = false;
      this.lastError = String((e && e.message) || e); return false;
    }
  },
  async put(rec, items){
    const r = this.ref(); if(!r){ this.lastError = '未登入 Google'; return false; }
    try{
      /* doc 先、idx 後：反轉嘅話一爆就有一張撳開係空嘅清單。 */
      if(items) await r.child('doc/' + rec.id).set({id:rec.id, items:items});
      await r.child('idx/' + rec.id).set(rec);
      if(!this.idx) this.idx = {};
      this.idx[rec.id] = rec;
      if(items) this.cache[rec.id] = items;
      this.lastError = ''; return true;
    }catch(e){ this.lastError = String((e && e.message) || e); return false; }
  },
  async items(id){
    if(this.cache[id]) return this.cache[id];
    const r = this.ref(); if(!r) return null;
    try{
      const sn = await r.child('doc/' + id).once('value');
      const v = sn.val();
      const it = (v && Array.isArray(v.items)) ? v.items : null;
      if(it) this.cache[id] = it;
      this.lastError = ''; return it;
    }catch(e){ this.lastError = String((e && e.message) || e); return null; }
  },
  async del(id){
    const r = this.ref(); if(!r) return false;
    try{
      await r.child('doc/' + id).remove();
      await r.child('idx/' + id).remove();
      if(this.idx) delete this.idx[id];
      delete this.cache[id];
      return true;
    }catch(e){ this.lastError = String((e && e.message) || e); return false; }
  }
};

function lsAll(){
  const o = ListCloud.idx || {};
  return Object.keys(o).map(function(k){ return o[k]; })
    .filter(function(x){ return x && x.id; })
    .sort(function(a, b){ return String(b.at||'').localeCompare(String(a.at||'')); });
}
function lsWhoNow(){ return isGuestNow() ? 'kid' : 'dad'; }
function lsWhoTxt(w){ return w === 'kid' ? 'Charlotte 開嘅' : '爹哋開嘅'; }
/* 改得郁唔改得郁：爹哋乜都改得，Charlotte 只改自己嗰啲。 */
function lsCanEdit(rec){
  if(!rec) return false;
  if(lsWhoNow() === 'dad') return true;
  return rec.by === 'kid';
}
/* 打剔就兩個人都做得——見上面段註解。 */
function lsCanTick(rec){ return true; }
/* 預設名：日期 ＋ 當日第幾張。20260901-01 */
function lsDefName(){
  const d = fmtDate(new Date()).replace(/-/g, '');
  const n = lsAll().filter(function(x){
    return String(x.name || '').indexOf(d + '-') === 0;
  }).length + 1;
  return d + '-' + pad(n);
}
/* 一行一個項目。空行唔算，唔使打任何符號；
   打咗 -／*／• 開頭嘅一樣收得返（佢見過清單係咁樣，好自然會照打）。 */
function lsParse(txt){
  return String(txt || '').split(/\r?\n/)
    .map(function(s){ return s.replace(/^\s*[-*•·+]\s*/, '').trim(); })
    .filter(Boolean)
    .map(function(t){ return {t:t, done:false}; });
}
function lsToText(items){
  return (items || []).map(function(x){ return x.t; }).join('\n');
}

let lsCur = null, lsCurItems = null, lsEditId = '';

function lsShow(which){
  ['lsHome','lsEdit','lsView'].forEach(function(id){
    const e = document.getElementById(id);
    if(e) e.style.display = (id === which) ? '' : 'none';
  });
  const b = document.getElementById('lsBack');
  if(b) b.style.display = (which === 'lsHome') ? 'none' : '';
}
function lsRenderHome(){
  const host = document.getElementById('lsList');
  if(!host) return;
  host.innerHTML = '';
  const cnt = document.getElementById('lsCnt');
  if(ListCloud.idxOK === null){
    host.appendChild(stMsgBox('', '載入緊…', '', null));
    if(cnt) cnt.textContent = ''; return;
  }
  if(ListCloud.idxOK === false){
    host.appendChild(stMsgBox('bad', '⚠ 而家攞唔到啲清單。撳一下再試。',
      short(ListCloud.lastError || '（唔知咩事）', 120), function(){ lsBoot(true); }));
    if(cnt) cnt.textContent = ''; return;
  }
  const all = lsAll();
  if(cnt) cnt.textContent = all.length ? ('一共 ' + all.length + ' 張') : '';
  if(!all.length){
    host.appendChild(stMsgBox('', '一張清單都未有。撳上面「＋ 開一張新清單」。', '', null));
    return;
  }
  all.slice(0, 60).forEach(function(rec){
    const c = document.createElement('div');
    c.className = 'lsCard' + (rec.by === 'kid' ? ' kid' : '');
    const t = document.createElement('span');
    t.className = 'lsT';
    t.appendChild(document.createTextNode(rec.name || '（冇名）'));
    const s = document.createElement('span');
    s.className = 'lsSub';
    s.textContent = lsWhoTxt(rec.by) + ' · ' + fmtStamp(rec.at) + ' · ' + (rec.n || 0) + ' 樣嘢';
    t.appendChild(s);
    c.appendChild(t);
    const p = document.createElement('span');
    p.className = 'lsPct';
    p.textContent = (rec.done || 0) + '／' + (rec.n || 0);
    c.appendChild(p);
    c.onclick = function(){ lsOpen(rec.id); };
    host.appendChild(c);
  });
}
function lsCountUp(){
  const n = document.getElementById('lsN');
  const b = document.getElementById('lsBox');
  if(n && b) n.textContent = lsParse(b.value).length + ' 樣嘢';
}
function lsNew(){
  lsEditId = '';
  const nm = document.getElementById('lsName');
  const bx = document.getElementById('lsBox');
  if(nm) nm.value = lsDefName();
  if(bx) bx.value = '';
  const w = document.getElementById('lsWho');
  if(w) w.textContent = '呢張清單會記住係「' + lsWhoTxt(lsWhoNow()) + '」。';
  lsCountUp(); lsShow('lsEdit');
  if(bx) try{ bx.focus(); }catch(e){}
}
async function lsEditOpen(rec){
  if(!lsCanEdit(rec)){ toast('呢張係爹哋開嘅清單，要爹哋先改得。'); return; }
  lsEditId = rec.id;
  const items = await ListCloud.items(rec.id);
  const nm = document.getElementById('lsName');
  const bx = document.getElementById('lsBox');
  if(nm) nm.value = rec.name || '';
  if(bx) bx.value = lsToText(items || []);
  const w = document.getElementById('lsWho');
  if(w) w.textContent = lsWhoTxt(rec.by) + ' · ' + fmtStamp(rec.at);
  lsCountUp(); lsShow('lsEdit');
}
async function lsSave(){
  const nm = document.getElementById('lsName');
  const bx = document.getElementById('lsBox');
  const items = lsParse(bx && bx.value);
  if(!items.length){ toast('一樣嘢都未寫。'); return; }
  const name = String((nm && nm.value) || '').trim() || lsDefName();
  const old = lsEditId ? (ListCloud.idx || {})[lsEditId] : null;
  /* 改嘢嗰陣，本來剔咗嘅要保住——唔好改個錯字就將佢執到一半嘅嘢全部彈返出嚟。 */
  if(old){
    const prev = ListCloud.cache[lsEditId] || [];
    items.forEach(function(x){
      const hit = prev.filter(function(y){ return y.t === x.t; })[0];
      if(hit && hit.done) x.done = true;
    });
  }
  const rec = old
    ? Object.assign({}, old, {name:name, n:items.length,
                              done:items.filter(function(x){ return x.done; }).length,
                              editAt:nowISO()})
    : {id:uid(), name:name, by:lsWhoNow(), at:nowISO(), n:items.length, done:0};
  if(!await ListCloud.put(rec, items)){
    toast('⚠ 存唔到：' + short(ListCloud.lastError, 80)); return;
  }
  logPush('list', (old ? '改咗清單《' : '開咗清單《') + name + '》（' + items.length + ' 樣嘢）',
          {kind:'list', lid:rec.id, by:rec.by, n:items.length,
           guest:(rec.by === 'kid') || undefined});
  lsEditId = '';
  await lsOpen(rec.id);
}
async function lsOpen(id){
  const rec = (ListCloud.idx || {})[id];
  if(!rec) return;
  lsCur = rec;
  const nmE = document.getElementById('lsVName');
  const whE = document.getElementById('lsVWho');
  const host = document.getElementById('lsItems');
  const msg = document.getElementById('lsVMsg');
  if(nmE) nmE.textContent = rec.name || '（冇名）';
  if(whE) whE.textContent = lsWhoTxt(rec.by) + ' · ' + fmtStamp(rec.at);
  if(host) host.innerHTML = '';
  if(msg) msg.textContent = '';
  lsShow('lsView');
  const ed = document.getElementById('lsVEdit'), dl = document.getElementById('lsVDel');
  const can = lsCanEdit(rec);
  if(ed) ed.style.display = can ? '' : 'none';
  if(dl) dl.style.display = can ? '' : 'none';
  const items = await ListCloud.items(id);
  if(lsCur !== rec) return;
  if(!items){
    if(host) host.appendChild(stMsgBox('bad', '⚠ 呢張清單而家攞唔到。撳一下再試。',
      short(ListCloud.lastError || '（讀到嘅係空嘅）', 120), function(){ lsOpen(id); }));
    return;
  }
  lsCurItems = items;
  if(!can && host){
    const n = document.createElement('div');
    n.className = 'lsRO';
    n.textContent = '呢張係爹哋開嘅清單，你改唔到入面啲字——但打剔冇問題，執完一樣就剔一樣。';
    host.appendChild(n);
  }
  items.forEach(function(it, i){
    const row = document.createElement('div');
    row.className = 'lsRow' + (it.done ? ' done' : '');
    const ck = document.createElement('input');
    ck.type = 'checkbox'; ck.className = 'lsCk'; ck.checked = !!it.done;
    ck.setAttribute('aria-label', '執咗：' + it.t);
    /* ⚠ lsCanTick() 本來寫咗出嚟但冇人叫過——即係「打剔兩個人都做得」
       呢個決定只係寫喺註解度，code 度冇表達過，改壞咗都冇人知。
       接返落嚟：想改成「爹哋先剔得」就改嗰個 function，改一個地方就得。 */
    ck.disabled = !lsCanTick(rec);
    ck.onchange = function(){ lsTick(rec, i, ck.checked, row); };
    row.appendChild(ck);
    const tx = document.createElement('span');
    tx.className = 'lsTx'; tx.textContent = it.t;
    row.appendChild(tx);
    /* 逐行一粒喇叭。撳粒喇叭唔應該順手剔咗佢，所以要食咗個 click。 */
    const sp = document.createElement('button');
    sp.type = 'button'; sp.className = 'lsSp'; sp.textContent = '🔊';
    sp.setAttribute('aria-label', '讀出：' + it.t);
    let at = 0;
    const say = function(e){
      const now = Date.now(); if(now - at < 400) return; at = now;
      e.stopPropagation(); e.preventDefault();
      if(typeof window.ttsSpeak === 'function') window.ttsSpeak(it.t, sp);
    };
    sp.addEventListener('touchend', say, {passive:false});
    sp.addEventListener('click', say);
    row.appendChild(sp);
    if(host) host.appendChild(row);
  });
  logPush('list', '睇清單《' + (rec.name || '') + '》',
          {kind:'open', lid:id, guest:isGuestNow() || undefined});
}
async function lsTick(rec, i, on, row){
  if(!lsCurItems || !lsCurItems[i]) return;
  lsCurItems[i].done = !!on;
  if(row) row.classList.toggle('done', !!on);
  const doneN = lsCurItems.filter(function(x){ return x.done; }).length;
  const r2 = Object.assign({}, rec, {done:doneN, tickAt:nowISO()});
  if(!await ListCloud.put(r2, lsCurItems)){
    toast('⚠ 剔咗但上唔到雲：' + short(ListCloud.lastError, 70));
    return;
  }
  lsCur = ListCloud.idx[rec.id];
  const msg = document.getElementById('lsVMsg');
  if(msg) msg.textContent = doneN + '／' + lsCurItems.length +
                            (doneN === lsCurItems.length ? '　✅ 執齊喇！' : '');
  logPush('list', (on ? '剔咗' : '解返') + '《' + (rec.name||'') + '》：' + lsCurItems[i].t,
          {kind:'tick', lid:rec.id, guest:isGuestNow() || undefined});
}
async function lsExport(){
  const from = (document.getElementById('lsExFrom') || {}).value || '';
  const to   = (document.getElementById('lsExTo') || {}).value || '';
  const who  = (document.getElementById('lsExWho') || {}).value || '';
  const msg  = document.getElementById('lsExMsg');
  const set = function(s){ if(msg) msg.textContent = s; };
  if(from && to && from > to){ set('⚠「由」遲過「至」。'); return; }
  const list = lsAll().filter(function(x){
    if(who && x.by !== who) return false;
    return stInRange(x.at, from, to);
  }).sort(function(a, b){ return String(a.at||'').localeCompare(String(b.at||'')); });
  if(!list.length){ set('⚠ 呢段時間冇清單。'); return; }
  set('⏳ 攞緊 ' + list.length + ' 張…');
  const out = [];
  out.push('# 📋 清單　匯出');
  out.push('');
  out.push('呢份係一個屋企用嘅清單記錄：執書包、功課、家長跟進事項。');
  out.push('爹哋同小學低年級嘅女兒都開得清單，兩個人都可以打剔。');
  out.push('每一行係一樣要做／要帶嘅嘢，`[x]` 代表已經剔咗。');
  out.push('');
  out.push('- 匯出時間：' + fmtStamp(nowISO()));
  out.push('- 範圍：' + (from || '最早') + ' 至 ' + (to || '最新') +
           '　·　' + (who ? lsWhoTxt(who) : '兩個人嘅'));
  out.push('- 張數：' + list.length);
  out.push('');
  out.push('---');
  for(let i = 0; i < list.length; i++){
    const r = list[i];
    set('⏳ ' + (i + 1) + '／' + list.length + '…');
    const items = await ListCloud.items(r.id);
    out.push('');
    out.push('## ' + (i + 1) + '. ' + (r.name || '（冇名）'));
    out.push('');
    out.push('- ' + [lsWhoTxt(r.by), '開於：' + fmtStamp(r.at),
                     (r.editAt ? '改過：' + fmtStamp(r.editAt) : ''),
                     (r.done || 0) + '／' + (r.n || 0) + ' 剔咗']
                    .filter(Boolean).join('　·　'));
    out.push('');
    if(!items){ out.push('_（攞唔到入面啲項目）_'); }
    else items.forEach(function(x){
      out.push('- [' + (x.done ? 'x' : ' ') + '] ' + x.t);
    });
    out.push('');
    out.push('---');
  }
  const fn = 'list_' + (from || 'all').replace(/-/g, '') + '_' +
             (to || fmtDate(new Date())).replace(/-/g, '') + '.md';
  try{
    const how = await saveTextFile(fn, out.join('\n'), 'text/markdown');
    set('✅ ' + list.length + ' 張　' + (how === 'downloaded' ? '（去咗「下載」）' : ''));
  }catch(err){
    set('❌ 存唔到：' + short(String((err && err.message) || err), 80));
  }
}

async function lsBoot(force){
  if(!force && ListCloud.idxOK === true) return;
  await ListCloud.loadIdx();
  const m = document.getElementById('listModal');
  if(m && m.classList.contains('show')) lsRenderHome();
}
function lsOpenModal(){
  show('listModal');
  lsShow('lsHome');
  lsRenderHome();
  if(ListCloud.idxOK !== true) lsBoot(true);
}

(function lsWire(){
  const g = function(id){ return document.getElementById(id); };
  const bt = g('btnList');
  if(bt) bt.onclick = lsOpenModal;
  const cl = g('lsClose');
  if(cl) cl.onclick = function(){ hide('listModal'); };
  const bk = g('lsBack');
  if(bk) bk.onclick = function(){ lsShow('lsHome'); lsRenderHome(); };
  const nw = g('lsNew');
  if(nw) nw.onclick = lsNew;
  const lx = g('lsExGo');
  if(lx) lx.onclick = lsExport;
  const cn = g('lsCancel');
  if(cn) cn.onclick = function(){ lsShow('lsHome'); lsRenderHome(); };
  const sv = g('lsSave');
  if(sv) sv.onclick = lsSave;
  const bx = g('lsBox');
  if(bx) bx.addEventListener('input', lsCountUp);
  /* iPad 有啲鍵盤冇「換行」掣（或者佢搵唔到）。呢粒掣就係嗰個出路：
     喺 cursor 嗰度插一個換行，focus 唔會走。 */
  const nl = g('lsNL');
  if(nl) nl.onclick = function(){
    if(!bx) return;
    const a = bx.selectionStart, b = bx.selectionEnd, v = bx.value;
    bx.value = v.slice(0, a) + '\n' + v.slice(b);
    try{ bx.focus(); bx.selectionStart = bx.selectionEnd = a + 1; }catch(e){}
    lsCountUp();
  };
  const ps = g('lsPreset');
  if(ps) ps.onchange = function(){
    const nm = g('lsName');
    if(ps.value && nm){ nm.value = ps.value; ps.value = ''; }
  };
  const ve = g('lsVEdit');
  if(ve) ve.onclick = function(){ if(lsCur) lsEditOpen(lsCur); };
  const vd = g('lsVDel');
  if(vd) vd.onclick = async function(){
    if(!lsCur) return;
    if(!lsCanEdit(lsCur)){ toast('呢張係爹哋開嘅清單，要爹哋先刪得。'); return; }
    if(!await confirmBox('刪咗呢張清單？\n\n' + (lsCur.name || ''))) return;
    await ListCloud.del(lsCur.id);
    logPush('list', '刪咗清單《' + (lsCur.name||'') + '》',
            {kind:'del', lid:lsCur.id, guest:isGuestNow() || undefined});
    lsCur = null; lsShow('lsHome'); lsRenderHome();
  };
  const vs = g('lsVSpeak');
  if(vs) vs.onclick = function(){
    if(!lsCurItems || typeof window.ttsSpeak !== 'function') return;
    window.ttsSpeak((lsCur && lsCur.name ? lsCur.name + '。' : '') +
                    lsCurItems.map(function(x, i){ return (i+1) + '，' + x.t + '。'; }).join(''),
                    vs, document.getElementById('lsItems'));
  };
})();

Object.assign(window, {listBoot: lsBoot, listOpen: lsOpenModal, listExport: lsExport});


/* ================= 橫額 =================
   一條橫額，三種內容（新故事／新書／新一課），同一個位、同一個形狀、同一粒喇叭。
   佢學一次就識——而唔係要記三個唔同嘅入口。

   四條底線：
   ① **「新」要係真嘅。** 三樣都係查返佢自己有冇入過（故事查 stHeard，
      書同課查 Data Log 嘅 open 記錄）。唔係砌出嚟嘅「限時」「快啲入嚟」——
      假稀缺性喺一個七歲人身上真係有效，但嗰個就係呃佢。
   ② **冇新嘢就唔出。** 成日掛住就會變佈景板，同冇一樣（北極星 7）。
   ③ **輪流。** 幾樣都有新嘅時候，按日輪——唔係日日都係故事，
      亦唔會今日綠聽日綠。
   ④ **應景勝過顯眼。** 而家張時間表係功課／溫習時段的話，
      學習角同睇書行先——喺啱嘅時候出現一次，好過成日喺度嗌。
   ⚠ 特登冇做：連續入咗幾多日、星星、積分、倒數。
      嗰啲會令佢為咗粒星做嘢，獎勵一停，興趣會跌返落去低過原本。 */
/* 三種都由**同一份共用嘅 Data Log** 查。
   ⚠ 呢個係爹哋見到同 Charlotte 見到一模一樣嘅唯一做法：
     Data Log 喺 Firebase，兩部機同一份；而 stHeard() 係 localStorage，
     逐部機獨立——爹哋部機永遠唔知佢喺 iPad 度聽過乜。
     所以呢度**特登唔用 stHeard()**（故事清單嗰邊照用，嗰個係「我呢部機睇過未」）。
   ⚠ by === 'dad' 要剔走：爹哋試機開過，唔等於佢睇過。
     副作用係爹哋自己撳完，條橫額仍然會喺度——**係啱嘅**，因為佢嗰邊仲係新。 */
function bnSeenIds(type){
  const out = {};
  try{
    ((state.ai && state.ai.log) || []).forEach(function(x){
      if(!x || x.type !== type || (x.kind || '') !== 'open') return;
      if(x.by === 'dad') return;
      const id = (type === 'hub') ? x.hid : (type === 'story') ? x.sid : x.bid;
      if(id) out[id] = 1;
    });
  }catch(e){}
  return out;
}
/* 而家嗰格係咪做緊功課／溫習？係就將學習角同睇書排前面。 */
function bnStudyNow(){
  try{
    return currentSlotEvents().some(function(e){
      return /功課|溫習|做嘢|讀書|練習|默書|測驗|考試/.test(String((e && e.title) || ''));
    });
  }catch(e){ return false; }
}
function bnCandidates(){
  const out = [];
  try{
    const seenS = bnSeenIds('story');
    const s = stPublic().filter(function(x){ return !seenS[x.id]; })[0];
    if(s) out.push({k:'story', cls:'', icon:'📖',
                    txt:'爹哋擺咗一個新故事俾你：' + short(s.title || '', 20), sid:s.id});
  }catch(e){}
  try{
    const seen = bnSeenIds('book');
    const b = (Array.isArray(state.books) ? state.books : [])
      .filter(function(x){ return x && x.st === 'live' && x.title && x.url && !seen[x.id]; })[0];
    if(b) out.push({k:'book', cls:'k-book', icon:'📕',
                    txt:'爹哋擺咗一本新書俾你：' + short(b.title || '', 20)});
  }catch(e){}
  try{
    const seen = bnSeenIds('hub');
    const h = ((state.hub && state.hub.items) || [])
      .filter(function(x){ return x && x.st === 'live' && x.title && x.url && !seen[x.id]; })[0];
    if(h) out.push({k:'hub', cls:'k-hub', icon:'📚',
                    txt:'學習角有新嘢睇：' + short(h.title || '', 20)});
  }catch(e){}
  return out;
}
function storyBanner(){
  const el = document.getElementById('stBanner');
  if(!el) return;
  let list = bnCandidates();
  if(!list.length){
    el.classList.remove('show', 'k-book', 'k-hub');
    el.dataset.sid = ''; el.dataset.kind = '';
    return;
  }
  /* 應景：功課／溫習時段，學習角同睇書行先。
     ⚠ 呢度本來寫 sort（將 story 推去最後）——**錯嘅**。
       下面嗰個輪換係按日揀 index，story 排最後一樣會三日輪到一次，
       即係做功課嗰陣仲會彈「新故事」出嚟。排序解決唔到，要**篩走**。
       但如果嗰陣淨係得故事一樣新嘢，就照出——冇嘢好過有嘢係假嘅。 */
  if(bnStudyNow()){
    const study = list.filter(function(x){ return x.k !== 'story'; });
    if(study.length) list = study;
  }
  /* 輪流：按日輪。同一日入面唔會跳嚟跳去（佢會覺得部機壞咗），
     但日日都唔同一樣。 */
  let day = 0;
  try{ day = Math.floor(Date.parse(nowStr().slice(0, 10)) / 86400000) || 0; }catch(e){}
  const pick = list[Math.abs(day) % list.length];
  el.classList.remove('k-book', 'k-hub');
  if(pick.cls) el.classList.add(pick.cls);
  el.dataset.sid = pick.sid || '';
  el.dataset.kind = pick.k;
  const t = el.querySelector('.stbT');
  if(t) t.textContent = pick.icon + ' ' + pick.txt;
  el.classList.add('show');
}

/* ================= 開機 ================= */
async function storyBoot(force){
  if(!force && StoryCloud.idxOK === true) return;
  await StoryCloud.loadIdx();
  storyBanner();
  /* 學習角開住嘅話即刻重畫，唔好留低一句「載入緊…」喺度 */
  const box = document.getElementById('stHubBox');
  const hub = document.getElementById('hubModal');
  if(box && hub && hub.classList.contains('show')) storyRenderKid(box);
  const ad = document.getElementById('storyAdmin');
  if(ad && ad.classList.contains('show')) storyAdminRender();
}

/* ================= 生成 ================= */
let stGenBusy = false;
function stProgSet(txt){
  const p = document.getElementById('stProg');
  if(p) p.textContent = txt || '';
}
/* 輪換：邊個 topic 最耐冇出過就寫邊個。唔好求其 random——
   random 會連續兩日都係數學。 */
function stNextTopics(n){
  const last = {};
  stAll().forEach(function(x){
    const k = x.topic || '';
    if(!last[k] || String(x.at||'') > last[k]) last[k] = String(x.at||'');
  });
  const sorted = ST_TOPICS.slice().sort(function(a,b){
    return String(last[a.k] || '').localeCompare(String(last[b.k] || ''));
  });
  const out = [];
  for(let i=0;i<n;i++) out.push(sorted[i % sorted.length]);
  return out;
}
/* ---------- Mode A：生活情況 → 提示詞 ---------- */
let stBriefBusy = false;
/* 題目清單 runtime 砌，唔喺 SYS_BRIEF 度抄多份——抄咗兩份，
   加一個題目（例如啱啱加嘅人文探索）就一定會漏其中一邊。 */
function stTopicMenu(){
  return ST_TOPICS.map(function(t){ return t.k + '｜' + t.name + '：' + t.hint; }).join('\n');
}
function stBriefMsg(m){ const e = $('stBriefMsg'); if(e) e.textContent = m || ''; }
/* 抹走原文。閂窗、撳「抹走」、同埋用完之後都行呢個。 */
function stBriefWipe(){
  const a = $('stRawNote'); if(a) a.value = '';
  const o = $('stBriefOut'); if(o) o.innerHTML = '';
  const t = $('stBriefThink'); if(t){ t.innerHTML = ''; t.style.display = 'none'; }
  stBriefMsg('');
}
function stBriefRender(list){
  const host = $('stBriefOut'); if(!host) return;
  host.innerHTML = '';
  list.forEach(function(b, i){
    const t = ST_TOPICS.filter(function(x){ return x.k === b.topic; })[0];
    const card = document.createElement('div');
    card.className = 'briefCard';
    const h = document.createElement('h4');
    /* 揀唔到／作咗個唔存在嘅代號，就老實講返，唔好靜靜雞當自動輪換。 */
    h.textContent = '提示詞 ' + (i+1) + '　·　題目：' + (t ? t.name : '（佢揀嘅題目唔喺清單入面，你自己揀返）');
    card.appendChild(h);
    if(b.why){
      const w = document.createElement('p');
      w.className = 'subnote'; w.style.margin = '0';
      w.textContent = '點解揀呢個：' + b.why;
      card.appendChild(w);
    }
    const ta = document.createElement('textarea');
    ta.value = String(b.note || '');
    card.appendChild(ta);
    const bar = document.createElement('div');
    bar.className = 'stGenBar'; bar.style.marginTop = '6px';
    const use = document.createElement('button');
    use.className = 'btn primary'; use.type = 'button'; use.textContent = '⬇ 用呢個';
    use.onclick = function(){
      const sel = $('stGenTopic'), nt = $('stGenNote');
      if(sel && t){
        sel.value = t.k;
        /* ⚠ 一定要放個 change 出去。淨係改 value 唔會觸發 listener，
           下面嗰行題目提示就會留住舊嗰個題目嘅描述——畫面自打嘴巴。 */
        try{ sel.dispatchEvent(new Event('change')); }catch(e){}
      }
      if(nt){ nt.value = ta.value; try{ nt.focus(); }catch(e){} }
      toast(t ? ('入咗落去：' + t.name + '。撳「✍ 叫 AI 寫」就開始。')
             : '提示詞入咗落去。題目要你自己揀返。');
    };
    bar.appendChild(use);
    card.appendChild(bar);
    host.appendChild(card);
  });
}
async function storyBrief(){
  if(stBriefBusy) return;
  const raw = String(($('stRawNote') || {}).value || '').trim();
  if(raw.length < 20){ stBriefMsg('貼多啲先——太短就整唔出嘢。'); return; }
  stBriefBusy = true;
  const btn = $('stBriefGo'); if(btn) btn.disabled = true;
  stBriefMsg('');
  const host = $('stBriefThink');
  let view = null;
  if(host){
    host.innerHTML = '';
    host.style.display = 'block';        /* ⚠ 唔可以寫 ''，CSS 度佢係 display:none */
    const cell = document.createElement('div');
    host.appendChild(cell);
    view = makePlanStream(cell, {think:'諗緊點拆…', write:'寫緊提示詞…'});
  }
  try{
    const got = await callAIJSON([
      {role:'system', content:SYS_BRIEF + '\n\n【題目清單】\n' + stTopicMenu()},
      {role:'user',   content:'【爹哋貼低嘅真實情況】\n' + raw}
    ], {want:['briefs'], temp:0.4, max:3000, onDelta:view || undefined, longThink:true});
    /* ⚠ 地雷 6.7：callAIJSON 回嘅係殼 {json, attempt, raw}，唔係內容本身 */
    const arr = ((got.json || {}).briefs || []).filter(function(b){
      return b && String(b.note || '').trim();
    }).slice(0, 3);
    if(view) try{ view.done(); }catch(e){}
    if(!arr.length){ stBriefMsg('佢冇整到嘢出嚟。試下貼多啲背景，或者再撳一次。'); return; }
    stBriefRender(arr);
    stBriefMsg('整咗 ' + arr.length + ' 段。改完撳「⬇ 用呢個」就會入落下面。');
    /* 北極星 6 嘅另一面：記低發生過呢件事，但**一個字原文都唔記**。
       段原文係全個 app 最敏感嘅字，Data Log 唔應該有佢。 */
    try{ logPush('story', '🧑 爹哋由生活情況整咗 ' + arr.length + ' 段提示詞',
                 {kind:'brief', by:'dad', n:arr.length}); }catch(e){}
  }catch(err){
    if(view) try{ view.fail(); }catch(e){}
    stBriefMsg('整唔到：' + String((err && err.message) || err).slice(0, 90));
  }finally{
    stBriefBusy = false;
    if(btn) btn.disabled = false;
  }
}
async function storyGen(n, topicKey, note, useSyl){
  if(stGenBusy) return;
  if(!currentUser){ toast('要先登入 Google，篇故事先有地方擺。'); return; }
  stGenBusy = true;
  const btn = document.getElementById('stGenBtn');
  if(btn) btn.disabled = true;
  const thHost = document.getElementById('stThink');
  if(thHost){ thHost.innerHTML = ''; thHost.style.display = 'none'; }
  /* 揀咗題目就成批都寫嗰個；冇揀就照舊輪換（最耐冇寫嗰幾個） */
  const pick = ST_TOPICS.filter(x=>x.k === topicKey)[0];
  const topics = pick ? Array.from({length:n}, () => pick) : stNextTopics(n);
  note = String(note || '').trim();
  /* 指紋表一次過攞（唔係每篇攞一次）。攞唔到就照寫，淨係冇得量度——
     唔可以因為查唔到重複而寫唔到故事。 */
  let sigMap = {};
  try{ sigMap = await StoryCloud.sigAll(); }catch(e){ sigMap = {}; }
  /* 舊做法：最近 20 個標題。兩個窿——
     ① 標題太短，佢睇唔出上次用過咩例子，所以照樣可以用返同一個例子改個名；
     ② 一年三百幾篇，20 個之後就跌出視窗，隔幾個月一定會寫返同一篇。
     新做法：撞得最犀利係同一個題目入面，而九個題目分完，同題目嘅數量好細。
     所以同題目嘅**全部**都俾佢睇（連 gist），跨題目就淨係俾標題防撞名。 */
  const _all = stAll().sort((a,b)=>String(b.at||'').localeCompare(String(a.at||'')));
  const sameTopic = function(k){
    return _all.filter(x=>x.topic === k)
               .map(function(x, i){
                 return (i+1) + '.《' + (x.title||'') + '》—— ' + (x.gist || '（早期嗰批冇記低用過咩例子）');
               });
  };
  const otherTitles = function(k){
    return _all.filter(x=>x.topic !== k).slice(0, 40).map(x=>x.title).filter(Boolean);
  };
  const lines = [];
  let ok = 0;
  for(let i=0;i<topics.length;i++){
    const tp = topics[i];
    stProgSet(lines.concat(['⏳ 第 ' + (i+1) + '／' + topics.length +
                            ' 篇（' + tp.name + '）寫緊…']).join('\n'));
    /* 一篇一格思考，寫完摺埋。⚠ 開咗串流仲有第二個好處：
       唔串流嘅時候個 90 秒 timeout 係計「成段生成完先出 headers」，
       即係實質上限住咗個 model 可以諗幾耐——第一次試寫就係咁死咗。
       串流之後 90 秒只守「接唔接到線」，之後交俾 readAIStream 個 45 秒
       stall watchdog（真係一粒字都唔嚟先算死咗）。 */
    let view = null;
    if(thHost){
      const cell = document.createElement('div');
      thHost.appendChild(cell);
      /* ⚠ 唔可以寫 ''。'' 係**刪走 inline style**，唔係「顯示」——
         而 #stThink 喺 CSS 度本身就係 display:none，刪走 inline 之後就變返 none。
         傾偈嗰個 #aiThink 冇 CSS 規則，所以同一句喺嗰邊啱，喺呢邊死。
         結果：粒掣灰咗，但成個推理框由頭到尾冇出現過，人完全分唔清
         「諗緊」同「壞咗機」。 */
      thHost.style.display = 'block';
      view = makePlanStream(cell, {think:'AI 諗緊點寫（' + tp.name + '）…',
                                   write:'AI 落緊筆（' + tp.name + '）…'});
    }
    try{
      /* 逐篇一個 call。⚠ 唔好一次過叫佢寫三篇：一爆 token 就三篇齊冇。
         同 SYS_TODO 嗰條「一張通告一次 call，一張死咗唔准拖冧成隊」一樣。 */
      const _same = sameTopic(tp.k), _other = otherTitles(tp.k);
      /* 跟課程框架：攞嗰科第一個仲未寫過嘅主題。
         框架未排就照舊自由發揮——唔可以因為冇框架就寫唔到故事。 */
      let _syl = null;
      if(useSyl){
        try{ await stSylLoad(tp.k, false); _syl = stSylNext(tp.k); }catch(e){ _syl = null; }
      }
      /* 佢幾時出世寫咗喺 General Rules 度（自由文字，冇固定格式），
         所以成段餵落去由模型自己讀，好過我喺度估佢用邊種寫法。
         順手自己試 parse 一次年月：parse 到就明寫佢而家幾歲，
         parse 唔到就唔講——唔准靠估一個年齡出嚟。 */
      const _rules = String((state.ai && state.ai.rules) || '').trim();
      /* ⚠ General Rules 入面唔止一個出世日期——仲有妹妹 Jasmine 嘅。
         第一版求其抽第一個撞到嘅年月，即係好可能攞咗妹妹嗰個，
         然後成篇故事照住細三年嘅程度嚟寫，而畫面上完全睇唔出。
         而家：淨係認「Charlotte」呢個名附近嗰個日期。
         搵唔到就一個字都唔講——寧願冇，都好過講錯。 */
      let _ageLine = '';
      try{
        /* 點樣分邊個日期係邊個人：**睇個日期前面最近嗰個名**。
           人寫嘢係「Charlotte 2019年3月出世」，個名行先。
           第一版行「呢個日期前後 60 個字之內有冇 Charlotte」——
           兩姊妹寫喺同一句嗰陣，兩個日期嘅窗口一模一樣，
           結果攞咗排前面嗰個（妹妹）。呢個係我第一次寫錯咗嘅地方。 */
        const NAMES = /charlotte|jasmine|妹妹|細妹|家姐|姐姐/gi;
        const hits = [];
        let nm;
        while((nm = NAMES.exec(_rules))) hits.push({i:nm.index, who:nm[0].toLowerCase()});
        const DATE = /((?:19|20)\d{2})\s*[-\/年]?\s*(1[0-2]|0?[1-9])\s*月/g;
        let best = null, mm;
        while((mm = DATE.exec(_rules))){
          let own = null;
          for(let k = 0; k < hits.length; k++){          /* 前面最近嗰個 */
            if(hits[k].i < mm.index && mm.index - hits[k].i <= 40) own = hits[k];
          }
          if(!own){                                      /* 前面冇，睇後面近嗰個 */
            for(let k = 0; k < hits.length; k++){
              if(hits[k].i >= mm.index && hits[k].i - mm.index <= 20){ own = hits[k]; break; }
            }
          }
          if(!own || own.who !== 'charlotte') continue;
          const d = Math.abs(own.i - mm.index);
          if(!best || d < best.d) best = {y:+mm[1], m:+mm[2], d:d};
        }
        if(best){
          const now = new Date();
          const mo = (now.getFullYear() - best.y) * 12 + (now.getMonth() + 1 - best.m);
          if(mo > 0 && mo < 300){
            _ageLine = '\n（我幫你計咗：Charlotte ' + best.y + ' 年 ' + best.m + ' 月出世，' +
                       '而家 ' + Math.floor(mo / 12) + ' 歲 ' + (mo % 12) + ' 個月。' +
                       '如果 General Rules 入面寫得同我唔同，以 General Rules 為準。）';
          }
        }
      }catch(e){}
      const mkMsg = function(extra){
        return '【今次寫呢個題目】\n' + tp.name + '：' + tp.hint +
          (_syl ? '\n\n【今次要跟嘅課程框架主題——呢篇故事要教到呢一樣嘢】\n《' +
                  _syl.t + '》' + (_syl.d ? '\n' + _syl.d : '') +
                  '\n（上面啲底線照樣要守。教唔到呢一樣，呢篇就係寫錯咗。）' : '') +
          /* 預習模式：有事實依據先開。冇依據就照舊行道理故事嗰條路——
             唔可以因為跟緊課程框架就當佢係預習，框架本身可以係 AI 憑空排嘅。 */
          ((_syl && _syl.q)
            ? '\n\n【事實依據——呢篇係預習，下面呢段係唯一嘅事實來源】\n' + _syl.q +
              '\n· 呢段冇講嘅嘢，一個字都唔准加。唔肯定就唔好寫。' +
              '\n· 唔准為咗個故事好聽而改數字、改名、改次序。' +
              '\n· 佢聽完會返學校上呢一課。你俾錯咗個版本佢，佢返到學校要拆返，' +
              '衰過佢完全冇預習過。' +
              '\n\n【呢篇嘅收尾——蓋過上面「最後一句要係一件今日做得到嘅細動作」嗰條】' +
              '\n預習故事唔使叫佢今日做一件事。最後一拍改成一個掛鈎：' +
              '講返聽日上堂聽到嗰個名／嗰件事嘅時候，佢就會知講緊乜。' +
              '\n嗰個名要喺故事入面自然咁出現過，唔好淨係最後一句先擺出嚟。'
            : '') +
          (_rules ? '\n\n【屋企嘅 General Rules——聽故事嗰個係 Charlotte，' +
                    '佢幾時出世寫咗喺入面。入面可能仲有妹妹或者其他人嘅日期，唔好攞錯】\n' +
                    _rules + _ageLine : '') +
          (note ? '\n\n【爹哋今次想要嘅嘢——呢段要跟，但唔准為咗佢而破上面啲底線】\n' + note : '') +
          (pick && topics.length > 1
            ? '\n\n（同一個題目今次要寫 ' + topics.length + ' 篇，呢篇係第 ' + (i+1) +
              ' 篇，切入點要同上面寫過嗰啲完全唔同。）' : '') +
          '\n\n【同一個題目以前寫過嘅——呢啲最容易撞，每一篇嘅例子同結論都唔准再用】\n' +
          (_same.length ? _same.join('\n') : '（呢個題目仲未寫過）') +
          '\n\n【其他題目用過嘅標題，唔好撞名】\n' +
          (_other.length ? _other.join('、') : '（未有）') +
          (extra || '');
      };
      let got = await callAIJSON([
        {role:'system', content:SYS_STORY},
        {role:'user', content:mkMsg('')}
      ], {want:['title','gist','text'], temp:0.7, max:4000,
          onDelta:view || undefined, longThink:true});
      /* ⚠ 地雷 6.7：callAIJSON 回嘅係殼 {json, attempt, raw}，唔係內容本身 */
      let o = got.json || {};
      let text = String(o.text || '').trim();
      let title = String(o.title || '').trim();
      let gist = String(o.gist || '').trim();
      if(!text || !title) throw new Error('AI 冇出到 title 或者 text');
      if(typeof window.kidClean === 'function') text = window.kidClean(text);

      /* 量度撞唔撞。提佢「唔好重複」係防唔到嘅——真正捉到嘅係呢一步。
         太似就俾返個名佢，叫佢換過一個角度重寫。只重寫一次：
         第二次仲係似就照收，但喺爹哋張卡度標返出嚟，由佢決定。 */
      let sig = stSig(text);
      let near = stNearest(sig, sigMap, '');
      if(near && near.score >= ST_DUP_HI){
        lines.push('↻ ' + (i+1) + '. 撞到《' + near.title + '》（' +
                   Math.round(near.score * 100) + '%），叫佢換個角度重寫…');
        stProgSet(lines.join('\n'));
        if(view) try{ view.reset('AI 重寫緊（' + tp.name + '）…'); }catch(e){}
        got = await callAIJSON([
          {role:'system', content:SYS_STORY},
          {role:'user', content:mkMsg(
            '\n\n【⚠ 你頭先寫嗰篇同《' + near.title + '》太似】\n' +
            '嗰篇嘅切入點係：' + (((StoryCloud.idx||{})[near.id]||{}).gist || '（冇記低）') +
            '\n換一個完全唔同嘅具體例子同場景，唔准淨係改字。' +
            '同一個道理可以有好多入口，揀第二個入口。')}
        ], {want:['title','gist','text'], temp:0.9, max:4000,
            onDelta:view || undefined, longThink:true});
        o = got.json || {};
        const t2 = String(o.text || '').trim(), n2 = String(o.title || '').trim();
        if(t2 && n2){
          text = (typeof window.kidClean === 'function') ? window.kidClean(t2) : t2;
          title = n2; gist = String(o.gist || '').trim();
          sig = stSig(text);
          near = stNearest(sig, sigMap, '');
        }
      }
      const id = uid(), at = nowISO();
      /* 逐篇做完即刻入庫，唔好等成批完先寫——中途斷網至少留低前面嗰幾篇。
         doc 先，idx 後：反轉嘅話一爆就有一條指住空氣嘅 idx。 */
      if(!await StoryCloud.putDoc(id, text, cfg().model, at))
        throw new Error('正文上唔到雲：' + short(StoryCloud.lastError, 70));
      const rec = {id:id, title:title, topic:tp.k, status:'draft',
                   len:stCount(text), at:at, edited:false, gist:gist};
      /* 重寫完仲係似就照收，但要留低證據俾爹哋睇——唔可以靜靜雞當冇事。 */
      if(near && near.score >= ST_DUP_SHOW){
        rec.dupT = near.title;
        rec.dupP = Math.round(near.score * 100);
      }
      if(!await StoryCloud.putIdx(rec))
        throw new Error('索引上唔到雲：' + short(StoryCloud.lastError, 70));
      await StoryCloud.putSig(id, sig);
      sigMap[id] = sig;                 /* 同一批入面，後面幾篇要同前面幾篇比 */
      /* 剔走框架嗰個主題。⚠ 一定要喺入庫成功之後先剔——
         反轉嘅話上唔到雲嗰陣個主題已經冇咗，你再寫都寫唔返。 */
      if(_syl){
        _syl.used = id; _syl.usedAt = at;
        try{ await stSylSave(tp.k); }catch(e){}
        rec.syl = _syl.t;
      }
      ok++;
      lines.push('✅ ' + (i+1) + '. ' + tp.name + '：' + title + '（' + rec.len + ' 字' +
                 (rec.dupP ? '，⚠ 同《' + rec.dupT + '》似 ' + rec.dupP + '%' : '') + '）');
      /* 寫故事得爹哋做得到，所以硬標 dad，唔使問模式。 */
      logPush('story', '🧑 爹哋叫 AI 寫咗《' + title + '》',
              {kind:'gen', sid:id, topic:tp.k, len:rec.len, by:'dad'});
      if(view) try{ view.done(); }catch(e){}
    }catch(err){
      /* 一篇死咗唔准拖冧成隊：出返紅字講明，繼續做落一篇 */
      lines.push('❌ ' + (i+1) + '. ' + tp.name + '：' +
                 short(String((err && err.message) || err), 90));
      if(view) try{ view.fail(); }catch(e){}
    }
    stProgSet(lines.join('\n'));
  }
  stProgSet(lines.concat(['—— 寫完，' + ok + '／' + topics.length + ' 篇入咗待審。']).join('\n'));
  stGenBusy = false;
  if(btn) btn.disabled = false;
  storyAdminRender();
}

/* ================= 📚 課程框架 =================
   點解要有：之前每次寫故事都係抽盲盒——AI 揀個角度，你事後審。
   有咗框架，方向係你事先定嘅，重複亦都由「事後捉」變成「事前唔會撞」，
   而且你可以手打返學校下星期要教嘅嘢，用故事做預習。

   我揀咗嘅預設（全部改得）：
   · AI 排咗先，你逐個改／刪／插／上下移。由零手打九科係一件唔會發生嘅事。
   · 一批 10 個。10 個 ≈ 10 篇 ≈ 兩個星期，係一個睇得完、改得起嘅份量。
     一次過出 20 個，你會 skim 過就算——咁就等於冇審過。
   · 用完標住，唔刪。進度睇得見（7／20），而且隔半年想再講一次同一個
     主題其實係好事，撳返「用得返」就得。預設唔會自動重用。 */
let stSylCache = {};                 /* topicKey → {at, items:[…]} */
function stSylNew(){ return {at:nowISO(), items:[]}; }
async function stSylLoad(k, force){
  if(!force && stSylCache[k]) return stSylCache[k];
  const v = await StoryCloud.sylGet(k);
  stSylCache[k] = (v && Array.isArray(v.items)) ? v : stSylNew();
  return stSylCache[k];
}
async function stSylSave(k){
  const v = stSylCache[k] || stSylNew();
  v.at = nowISO();
  const ok = await StoryCloud.sylPut(k, v);
  if(!ok) toast('⚠ 存唔到課程框架：' + short(StoryCloud.lastError, 80));
  return ok;
}
function stSylNext(k){
  const v = stSylCache[k];
  if(!v || !v.items) return null;
  return v.items.filter(function(x){ return x && !x.used; })[0] || null;
}
function stSylDone(k){
  const v = stSylCache[k];
  if(!v || !v.items) return 0;
  return v.items.filter(function(x){ return x && x.used; }).length;
}
/* 由課本排。同 stSylGen 幾乎一樣，分別淨係：用 SYS_BOOK、餵原文入去、
   同埋收返每個主題嘅事實依據 q。特登唔同 stSylGen 合併——
   合併咗就會出現一堆 if(book) 分支，而兩邊嘅底線其實唔同。 */
async function stBookGen(k){
  const tp = ST_TOPICS.filter(function(x){ return x.k === k; })[0];
  if(!tp) return;
  const ta = document.getElementById('stBookRaw');
  const raw = String((ta && ta.value) || '').trim();
  const box = document.getElementById('stSylMsg');
  if(raw.length < 30){
    if(ta){ ta.style.display = 'block'; try{ ta.focus(); }catch(e){} }
    if(box) box.textContent = '貼低課本嗰段原文先（貼多啲，太短拆唔到主題）。';
    return;
  }
  const v = await stSylLoad(k, true);
  const have = v.items.map(function(x){ return x.t; }).filter(Boolean);
  if(box) box.textContent = '⏳ 睇緊段課本…';
  try{
    const got = await callAIJSON([
      {role:'system', content:SYS_BOOK},
      {role:'user', content:
        '【科目】' + tp.name +
        '\n\n【佢幾多歲】\n' + (String((state.ai && state.ai.rules) || '').trim() ||
                                   '（General Rules 未填，當佢係小學低年級）') +
        '\n（聽故事嗰個係 Charlotte。入面可能仲有妹妹或者其他人嘅出世日期，唔好攞錯。）' +
        '\n\n【已經有嘅主題，唔准重複】\n' +
        (have.length ? have.join('\n') : '（未有）') +
        '\n\n【課本原文——全部主題同事實一律以呢段為準】\n' + raw}
    ], {want:['items'], temp:0.3, max:4000, longThink:true});
    const items = ((got.json || {}).items) || [];
    if(!items.length) throw new Error('由段原文入面拆唔到主題出嚟');
    let add = 0, noQ = 0;
    items.forEach(function(x){
      const t = String((x && x.t) || '').trim();
      if(!t || have.indexOf(t) >= 0) return;
      const q = String((x && x.q) || '').trim();
      if(!q) noQ++;
      v.items.push({id:uid(), t:t, d:String((x && x.d) || '').trim(),
                    q:q, src:'book', used:''});
      have.push(t); add++;
    });
    await stSylSave(k);
    /* ⚠ 冇事實依據嗰啲要講出嚟。冇 q 就等於冇咗預習模式，
       會退返做普通故事——但畫面上完全睇唔出，所以要明講。 */
    if(box) box.textContent = '✅ 由課本加咗 ' + add + ' 個。' +
      (noQ ? ('　⚠ 其中 ' + noQ + ' 個冇抽到事實依據，嗰幾個會當普通故事寫。自己補返落去。') : '');
  }catch(err){
    if(box) box.textContent = '❌ 排唔到：' + short(String((err && err.message) || err), 100);
  }
  stSylRender();
}
async function stSylGen(k, n){
  const tp = ST_TOPICS.filter(function(x){ return x.k === k; })[0];
  if(!tp) return;
  const v = await stSylLoad(k, true);
  const have = v.items.map(function(x){ return x.t; }).filter(Boolean);
  const box = document.getElementById('stSylMsg');
  if(box) box.textContent = '⏳ AI 排緊…';
  try{
    const got = await callAIJSON([
      {role:'system', content:SYS_SYL},
      {role:'user', content:
        '【科目】' + tp.name + '：' + tp.hint +
        '\n\n【排幾多個】' + n +
        '\n\n【佢幾多歲】\n' + (String((state.ai && state.ai.rules) || '').trim() ||
                                   '（General Rules 未填，當佢係小學低年級）') +
        '\n（聽故事嗰個係 Charlotte。入面可能仲有妹妹或者其他人嘅出世日期，唔好攞錯。）' +
        '\n\n【已經有嘅主題，唔准重複】\n' +
        (have.length ? have.join('\n') : '（未有）')}
    ], {want:['items'], temp:0.6, max:4000, longThink:true});
    const items = ((got.json || {}).items) || [];
    if(!items.length) throw new Error('AI 冇排到嘢出嚟');
    let add = 0;
    items.forEach(function(x){
      const t = String((x && x.t) || '').trim();
      if(!t || have.indexOf(t) >= 0) return;
      v.items.push({id:uid(), t:t, d:String((x && x.d) || '').trim(), src:'ai', used:''});
      have.push(t); add++;
    });
    await stSylSave(k);
    if(box) box.textContent = '✅ 加咗 ' + add + ' 個。';
  }catch(err){
    if(box) box.textContent = '❌ 排唔到：' + short(String((err && err.message) || err), 100);
  }
  stSylRender();
}
function stSylRender(){
  const host = document.getElementById('stSylList');
  const sel = document.getElementById('stSylSubj');
  if(!host || !sel) return;
  const k = sel.value;
  const v = stSylCache[k];
  host.innerHTML = '';
  const cnt = document.getElementById('stSylCnt');
  if(cnt) cnt.textContent = v ? (stSylDone(k) + '／' + v.items.length + ' 寫咗') : '';
  if(!v){ host.appendChild(stMsgBox('', '載入緊…', '', null)); return; }
  if(!v.items.length){
    host.appendChild(stMsgBox('', '呢科仲未有框架。撳「✨ 叫 AI 排 10 個」，或者自己撳「＋ 加一個」手打。', '', null));
    return;
  }
  v.items.forEach(function(it, i){
    const row = document.createElement('div');
    row.className = 'sylRow' + (it.used ? ' done' : '');
    const no = document.createElement('span');
    no.className = 'sylNo'; no.textContent = (i + 1) + '.';
    row.appendChild(no);
    const mid = document.createElement('div');
    mid.className = 'sylMid';
    const t = document.createElement('input');
    t.type = 'text'; t.value = it.t || ''; t.className = 'sylT'; t.maxLength = 40;
    t.onchange = function(){ it.t = t.value.trim(); stSylSave(k); };
    const d = document.createElement('input');
    d.type = 'text'; d.value = it.d || ''; d.className = 'sylD'; d.maxLength = 120;
    d.placeholder = '一句講清楚要教乜';
    d.onchange = function(){ it.d = d.value.trim(); stSylSave(k); };
    mid.appendChild(t); mid.appendChild(d);
    /* 事實依據要見得到又改得到：篇故事講唔講錯嘢，最後一道防線係爹哋。
       收埋咗就等於冇——佢唔會為咗查一段字而去撳一個唔知有冇嘢喺入面嘅掣。 */
    if(it.src === 'book' || it.q){
      const q = document.createElement('textarea');
      q.className = 'sylQ'; q.rows = 2; q.value = it.q || '';
      q.placeholder = '事實依據（課本原文嗰幾句）。空咗嘅話呢個主題會當普通故事寫。';
      q.onchange = function(){ it.q = q.value.trim(); stSylSave(k); };
      mid.appendChild(q);
    }
    row.appendChild(mid);
    const ops = document.createElement('div');
    ops.className = 'sylOps';
    const mk = function(lab, tip, fn){
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = lab; b.title = tip; b.onclick = fn;
      ops.appendChild(b);
    };
    mk('↑', '調上', function(){
      if(i === 0) return;
      v.items.splice(i - 1, 0, v.items.splice(i, 1)[0]);
      stSylSave(k); stSylRender();
    });
    mk('↓', '調落', function(){
      if(i >= v.items.length - 1) return;
      v.items.splice(i + 1, 0, v.items.splice(i, 1)[0]);
      stSylSave(k); stSylRender();
    });
    if(it.used){
      mk('↺', '標返做未寫（想再講一次呢個主題）', function(){
        it.used = ''; stSylSave(k); stSylRender();
      });
    }
    mk('✕', '刪走', async function(){
      if(!await confirmBox('刪咗呢個主題？\n\n' + (it.t || ''))) return;
      v.items.splice(i, 1); stSylSave(k); stSylRender();
    });
    row.appendChild(ops);
    host.appendChild(row);
  });
}
async function stSylPick(k){
  const sel = document.getElementById('stSylSubj');
  if(sel && k) sel.value = k;
  const kk = (sel && sel.value) || k;
  const host = document.getElementById('stSylList');
  if(host) host.innerHTML = '';
  await stSylLoad(kk, false);
  stSylRender();
}

/* ================= 爹哋嗰版 ================= */
function stCard(rec){
  const box = document.createElement('div');
  box.className = 'stCard ' + rec.status;
  const editable = (rec.status === 'draft' || rec.status === 'ready');

  const head = document.createElement('div');
  head.className = 'stCardT';
  const ti = document.createElement('input');
  ti.type = 'text'; ti.value = rec.title || ''; ti.maxLength = 40;
  ti.disabled = !editable;
  head.appendChild(ti);
  if(rec.dupT){
    const w = document.createElement('span');
    w.className = 'stDup';
    w.textContent = '⚠ 同《' + rec.dupT + '》似 ' + (rec.dupP || 0) + '%';
    w.title = '重寫過一次之後仲係似。收貨之前睇真啲，或者撳「✕ 唔要」叫佢再寫過。';
    head.appendChild(w);
  }
  const meta = document.createElement('span');
  meta.className = 'stMeta';
  meta.textContent = stTopicName(rec.topic) + ' · ' + (rec.len||0) + ' 字 · ' + fmtStamp(rec.at) +
                     (rec.edited ? ' · 改過' : '') +
                     (rec.outAt ? ' · 放咗出去 ' + fmtStamp(rec.outAt) : '');
  head.appendChild(meta);
  box.appendChild(head);

  if(rec.syl){
    const sy = document.createElement('div');
    sy.className = 'stSylTag';
    sy.textContent = '📚 跟框架：《' + rec.syl + '》';
    box.appendChild(sy);
  }
  if(rec.gist){
    /* gist 唔係俾細路睇嘅，但爹哋審核嗰陣一眼掃到「今次用咗咩例子」，
       快過成篇睇。撞唔撞，好多時你一睇呢句就知。 */
    const g = document.createElement('div');
    g.className = 'stGist';
    g.textContent = '切入點：' + rec.gist;
    box.appendChild(g);
  }
  const ops = document.createElement('div');
  ops.className = 'stOps';
  const mk = function(lab, cls, fn){
    const b = document.createElement('button');
    b.className = 'btn' + (cls ? ' ' + cls : '');
    b.type = 'button'; b.textContent = lab; b.onclick = fn;
    ops.appendChild(b);
    return b;
  };

  let ta = null, loaded = false;
  if(editable){
    /* 只有 draft／ready 先自動攞正文——已經放出去嗰啲一年三百幾篇，
       每次開個管理版都逐篇 fetch 一次係嘥嘢。 */
    ta = document.createElement('textarea');
    ta.value = '載入緊…'; ta.disabled = true;
    ta.oninput = function(){ ta.dataset.dirty = '1'; };
    box.appendChild(ta);
    StoryCloud.getText(rec.id).then(function(t){
      if(t != null){ ta.value = t; ta.disabled = false; loaded = true; }
      else ta.value = '⚠ 攞唔到正文：' + short(StoryCloud.lastError || '（讀到嘅係空嘅）', 100);
    });
    mk('🔊 試聽', '', function(){
      if(!loaded){ toast('等佢載入咗先。'); return; }
      if(typeof window.ttsSpeak === 'function') window.ttsSpeak(ta.value, null);
    });
  }

  /* 存返改動 ＋（可選）轉狀態。⚠ 未載入完唔准存，唔係就會將
     「載入緊…」四隻字當咗篇故事寫返上去。 */
  const commit = async function(nextStatus){
    if(editable){
      if(!loaded){ toast('段字仲未載入完，等一等先。'); return false; }
      const t = ti.value.trim(), x = ta.value.trim();
      if(!t || !x){ toast('標題同內容都唔可以空。'); return false; }
      if(ta.dataset.dirty === '1' || t !== rec.title){
        if(!await StoryCloud.putDoc(rec.id, x, '(爹哋改過)', rec.at)){
          toast('⚠ 存唔到：' + short(StoryCloud.lastError, 80)); return false;
        }
        rec.title = t; rec.len = stCount(x); rec.edited = true;
        ta.dataset.dirty = '';
      }
    }
    if(nextStatus){
      rec.status = nextStatus;
      if(nextStatus === 'out') rec.outAt = nowISO();
    }
    if(!await StoryCloud.putIdx(rec)){
      toast('⚠ 存唔到：' + short(StoryCloud.lastError, 80)); return false;
    }
    return true;
  };
  const drop = async function(){
    if(!await confirmBox('刪咗呢篇？\n\n' + (rec.title||'（冇標題）') + '\n\n刪咗就攞唔返。')) return;
    await StoryCloud.del(rec.id);
    storyAdminRender(); storyBanner();
  };

  if(rec.status === 'draft'){
    mk('✓ 收貨（入池）', 'primary', async function(){
      if(await commit('ready')){ toast('入咗池。幾時放出去，你自己撳。'); storyAdminRender(); }
    });
    mk('💾 淨係存返', '', async function(){
      if(await commit('')){ toast('存咗。'); storyAdminRender(); }
    });
    mk('✕ 唔要', 'danger', drop);
  }else if(rec.status === 'ready'){
    mk('▶ 放出去俾 Charlotte 睇', 'primary', async function(){
      if(await commit('out')){ toast('放咗出去。'); storyBanner(); storyAdminRender(); }
    });
    mk('💾 存返改動', '', async function(){
      if(await commit('')){ toast('存咗。'); storyAdminRender(); }
    });
    mk('✕ 唔要', 'danger', drop);
  }else if(rec.status === 'out'){
    mk('↩ 收返（Charlotte 就見唔到）', '', async function(){
      if(await commit('off')){ storyBanner(); storyAdminRender(); }
    });
  }else{
    mk('▶ 再放出去', '', async function(){
      if(await commit('out')){ storyBanner(); storyAdminRender(); }
    });
    mk('✕ 刪走', 'danger', drop);
  }
  box.appendChild(ops);
  return box;
}
function storyAdminRender(){
  const host = document.getElementById('stAdminList');
  if(!host) return;
  host.innerHTML = '';
  const pn = document.getElementById('stPoolN');
  if(pn) pn.textContent = '待審 ' + stByStatus('draft').length +
                          ' · 池入面 ' + stByStatus('ready').length +
                          ' · 放咗出去 ' + stByStatus('out').length;
  if(StoryCloud.idxOK === false){
    host.appendChild(stMsgBox('bad', '⚠ 攞唔到雲端嘅故事清單。',
      short(StoryCloud.lastError, 140), function(){ storyBoot(true); }));
    return;
  }
  /* 26a：同學習連結、睇書一套。
     ① 待審照舊成張卡攤開——嗰啲係你要做嘅嘢。
     ②③④ 一篇一行，撳先打開（一次一篇）；**打開先至去雲攞正文**，唔再一開管理表就逐篇攞。
     ③④ 預設摺埋，打開都淨係最近 10 篇（一年三百幾篇）。第三個欄位（true）＝預設摺埋。 */
  const K = 'story', AS = admState(K), filt = admFiltering(K);
  const hit = function(r){ return admMatch(K, r.topic, [r.title, r.gist, r.syl, stTopicName(r.topic)]); };
  const groups = [
    ['draft', '① 待審（AI 寫咗，等你睇）', false],
    ['ready', '② 池入面（審咗，Charlotte 仲未見到）', false],
    ['out',   '③ 放咗出去', true],
    ['off',   '④ 收返咗', true]
  ];
  let any = false, found = 0;
  const everyone = stAll();
  groups.forEach(function(g){
    const all = stByStatus(g[0]);
    if(!all.length) return;
    any = true;
    const list = all.filter(hit);
    found += list.length;
    const key = 'story|sec|' + g[0];
    const sec = document.createElement('details');
    sec.className = 'hubStSec stAdmSec'; sec.dataset.st = g[0];   /* ⚠ 唔好叫 stSec：嗰個 class 已經有人用緊 */
    sec.open = filt ? list.length > 0 : !admFolded(key, g[2]);
    const h = document.createElement('summary');
    h.className = 'stSecT';
    h.textContent = g[1] + '（' + (filt ? '搵到 ' + list.length + ' / ' : '') + all.length + '）';
    h.addEventListener('click', function(){ if(!admFiltering(K)) admSetFold(key, sec.open); });
    sec.appendChild(h);
    const pag = (g[0] === 'out' || g[0] === 'off');
    /* 搵緊字就出晒搵到嘅：你搵緊一篇，唔好收埋喺「再睇多」後面 */
    const lim = (pag && !filt) ? (AS.more[g[0]] || 10) : list.length;
    list.slice(0, lim).forEach(function(r){
      if(g[0] === 'draft'){ sec.appendChild(stCard(r)); return; }
      if(AS.open === r.id){
        const w = document.createElement('div');
        w.className = 'stRow'; w.dataset.id = r.id;
        w.appendChild(stCard(r));
        sec.appendChild(admShut(K, w, storyAdminRender));
        return;
      }
      sec.appendChild(admCompact(K, {cls:'stRow', id:r.id, title:r.title,
        sub:stTopicName(r.topic) + ' · ' + String(fmtStamp(r.outAt || r.at)).slice(0, 10) +
            (r.len ? ' · ' + r.len + ' 字' : '') + (r.edited ? ' · 改過' : ''),
        warn:(r.dupT ? '同《' + r.dupT + '》似 ' + (r.dupP || 0) + '%' : '')}, storyAdminRender));
    });
    if(list.length > lim){
      const m = document.createElement('button');
      m.type = 'button'; m.className = 'btn admMore';
      m.textContent = '再睇多 10 篇（仲有 ' + (list.length - lim) + ' 篇）';
      m.onclick = function(){ AS.more[g[0]] = lim + 10; storyAdminRender(); };
      sec.appendChild(m);
    }
    host.appendChild(sec);
  });
  if(!any) host.appendChild(stMsgBox('', '一篇都未有。撳上面「✍ 叫 AI 寫」開始。', '', null));
  else if(filt && !found) host.appendChild(stMsgBox('', '搵唔到。撳上面「✕ 清除」睇返晒。', '', null));
  if(any) admBar(K, host, ST_TOPICS.map(function(tp){
    return {k:tp.k, name:tp.name, n:everyone.filter(function(r){ return r.topic === tp.k; }).length};
  }).filter(function(tp){ return tp.n; }), storyAdminRender, '故事', found);
}
/* ---------- 匯出故事 ----------
   出 Markdown 唔出 JSON：你講明係想掟俾第二個 AI 睇「寫得好唔好」。
   JSON 佢讀得，但 Markdown 佢讀得順啲，而你自己 open 嚟睇都睇得明。
   檔頭專登寫低呢份嘢係乜、要佢睇乜——冇呢段，人哋淨係見到一堆故事。 */
function stInRange(iso, from, to){
  if(!iso) return false;
  const d = new Date(iso);
  if(isNaN(d.getTime())) return false;
  const ds = fmtDate(d);
  if(from && ds < from) return false;
  if(to && ds > to) return false;
  return true;
}
async function storyExport(){
  const from = (document.getElementById('stExFrom') || {}).value || '';
  const to   = (document.getElementById('stExTo') || {}).value || '';
  const what = (document.getElementById('stExWhat') || {}).value || 'all';
  const msg  = document.getElementById('stExMsg');
  const set = function(s){ if(msg) msg.textContent = s; };
  if(from && to && from > to){ set('⚠「由」遲過「至」。'); return; }
  let list = stAll().filter(function(x){
    if(what === 'out' && x.status !== 'out') return false;
    return stInRange(x.outAt || x.at, from, to);
  }).sort(function(a, b){
    return String(a.outAt || a.at || '').localeCompare(String(b.outAt || b.at || ''));
  });
  if(!list.length){ set('⚠ 呢段時間冇故事。'); return; }
  set('⏳ 攞緊 ' + list.length + ' 篇嘅正文…');
  const out = [];
  out.push('# 📖 聽故事　匯出');
  out.push('');
  out.push('呢份係一個爹哋用 AI 幫女兒（小學低年級、講廣東話）寫嘅「聽故事」逐字稿。');
  out.push('每一篇由 AI 寫、爹哋審核（可能改過字）之後先放出嚟俾佢聽，');
  out.push('佢用 text-to-speech 聽，仲可以跟住同 AI 傾呢篇故事。');
  out.push('');
  out.push('如果你係嚟幫手分析嘅：想知嘅係**啲故事寫得好唔好**——');
  out.push('深淺啱唔啱佢個年紀、有冇講錯嘢、有冇重複、切入點夠唔夾具體、');
  out.push('有冇不知不覺講咗大道理（呢個係最常見嘅失手）。');
  out.push('');
  out.push('- 匯出時間：' + fmtStamp(nowISO()));
  out.push('- 範圍：' + (from || '最早') + ' 至 ' + (to || '最新') +
           '　·　' + (what === 'out' ? '淨係放咗出去嗰啲' : '全部狀態'));
  out.push('- 篇數：' + list.length);
  out.push('');
  out.push('狀態：draft＝AI 寫咗未審　ready＝審咗未放　out＝放咗出去　off＝收返咗');
  out.push('');
  out.push('---');
  for(let i = 0; i < list.length; i++){
    const r = list[i];
    set('⏳ ' + (i + 1) + '／' + list.length + '…');
    const t = await StoryCloud.getText(r.id);
    out.push('');
    out.push('## ' + (i + 1) + '. ' + (r.title || '（冇標題）'));
    out.push('');
    const meta = ['科目：' + stTopicName(r.topic),
                  '狀態：' + r.status,
                  '寫於：' + fmtStamp(r.at),
                  (r.outAt ? '放出：' + fmtStamp(r.outAt) : ''),
                  (r.len ? r.len + ' 字' : ''),
                  (r.edited ? '爹哋改過' : 'AI 原文'),
                  (r.syl ? '跟框架：' + r.syl : ''),
                  (r.dupT ? '⚠ 同《' + r.dupT + '》似 ' + r.dupP + '%' : '')]
                 .filter(Boolean);
    out.push('- ' + meta.join('　·　'));
    if(r.gist) out.push('- 切入點：' + r.gist);
    out.push('');
    out.push(t == null ? '_（攞唔到正文）_' : t);
    out.push('');
    out.push('---');
  }
  const fn = 'story_' + (from || 'all').replace(/-/g, '') + '_' +
             (to || fmtDate(new Date())).replace(/-/g, '') + '.md';
  try{
    const how = await saveTextFile(fn, out.join('\n'), 'text/markdown');
    set('✅ ' + list.length + ' 篇　' + (how === 'downloaded' ? '（去咗「下載」）' : ''));
  }catch(err){
    set('❌ 存唔到：' + short(String((err && err.message) || err), 80));
  }
}

function storyAdminOpen(){
  if(document.body.classList.contains('readonly')) return;   /* CSS 收埋咗，呢度再擋一次 */
  show('storyAdmin');
  storyAdminRender();
  if(StoryCloud.idxOK !== true) storyBoot(true);
}

/* ---------- 對外（學習角個 IIFE、頂層 Esc、auth 開機都要用） ---------- */
Object.assign(window, {
  storyTalkSay: stTalkSay,
  storyRenderKid: storyRenderKid,
  storyAdminOpen: storyAdminOpen,
  storyCloseRead: storyCloseRead,
  storyBanner: storyBanner,
  storyBoot: storyBoot,
  storyPublic: stPublic,
  storyMsgBox: stMsgBox,
  stBriefWipe: stBriefWipe
});

/* ---------- 掛掣 ---------- */
(function stWire(){
  const g = function(id){ return document.getElementById(id); };
  const cl = g('stClose'); if(cl) cl.onclick = storyCloseRead;
  const ov = g('storyModal');
  if(ov) ov.addEventListener('click', function(e){ if(e.target === ov) storyCloseRead(); });
  /* 題目清單由 ST_TOPICS 生出嚟，唔好喺 HTML 度抄多份——
     抄咗兩份，將來加一個題目就一定會漏其中一邊。 */
  const bgo = g('stBriefGo');   if(bgo) bgo.onclick = storyBrief;
  const bcl = g('stBriefClr');  if(bcl) bcl.onclick = function(){ stBriefWipe(); toast('抹走咗。'); };
  const tsel = g('stGenTopic');
  if(tsel) ST_TOPICS.forEach(function(t){
    const o = document.createElement('option');
    o.value = t.k; o.textContent = t.name;
    tsel.appendChild(o);
  });
  /* ⚠ 每個題目個 hint 係**原文交俾 AI** 嘅（見 storyGen 入面「今次寫呢個題目」嗰段），
     即係話揀個題目＝落咗一段指令。但舊版畫面上面淨係見到個名，
     例如「專注小遊戲」——背後其實寫住「一次做一件事、計時、坐唔定就起身行一圈」，
     三件工具全部要交足。爹哋見唔到呢句，就只能靠估，出咗嚟先知揀錯。
     所以：揀邊個就即刻顯示嗰句，兼且明講佢會交俾 AI。 */
  function stTopicHintShow(){
    const el = g('stTopicHint'); if(!el || !tsel) return;
    const t = ST_TOPICS.filter(function(x){ return x.k === tsel.value; })[0];
    if(!t){
      el.textContent = '🔀 自動輪換：會揀最耐冇寫嗰個題目。想指定寫乜，就喺上面揀一個。';
      return;
    }
    el.textContent = '📌 揀咗「' + t.name + '」＝會照原文叫 AI 寫：' + t.hint +
      '　←　呢句會同你下面嘅補充一齊交俾佢。夾唔埋就換個題目，好過喺補充度拗返轉頭。';
  }
  if(tsel) tsel.addEventListener('change', stTopicHintShow);
  stTopicHintShow();
  const ssel = g('stSylSubj');
  if(ssel){
    ST_TOPICS.forEach(function(t){
      const o = document.createElement('option');
      o.value = t.k; o.textContent = t.name;
      ssel.appendChild(o);
    });
    ssel.onchange = function(){ stSylPick(ssel.value); };
  }
  const sdet = g('stSyl');
  if(sdet) sdet.addEventListener('toggle', function(){
    if(sdet.open && ssel) stSylPick(ssel.value);
  });
  const sgen = g('stSylGen');
  if(sgen) sgen.onclick = function(){ if(ssel) stSylGen(ssel.value, 10); };
  const bgo2 = g('stBookGo');
  if(bgo2) bgo2.onclick = function(){
    const ta = g('stBookRaw');
    /* 第一下撳＝打開個貼字格；貼咗嘢先至真係去排。
       一開就擺個大 textarea 出嚟，會迫走本來想撳「排 10 個」嗰條路。 */
    if(ta && ta.style.display === 'none'){
      ta.style.display = 'block';
      try{ ta.focus(); }catch(e){}
      const box = g('stSylMsg');
      if(box) box.textContent = '貼低課本嗰段，再撳多次「📖 由課本排」。';
      return;
    }
    if(ssel) stBookGen(ssel.value);
  };
  const sadd = g('stSylAdd');
  if(sadd) sadd.onclick = async function(){
    if(!ssel) return;
    const k = ssel.value;
    const v = await stSylLoad(k, false);
    v.items.push({id:uid(), t:'', d:'', src:'dad', used:''});
    await stSylSave(k); stSylRender();
  };
  const gb = g('stGenBtn');
  if(gb) gb.onclick = function(){
    const sel = g('stGenN'), tp = g('stGenTopic'), nt = g('stGenNote'), us = g('stUseSyl');
    storyGen(parseInt(sel && sel.value, 10) || 1,
             (tp && tp.value) || '',
             (nt && nt.value) || '',
             !!(us && us.checked));
  };
  const ex = g('stExGo');
  if(ex) ex.onclick = storyExport;
  const ad = g('stAdminDone');
  if(ad) ad.onclick = function(){
    try{ stBriefWipe(); }catch(e){}
    hide('storyAdmin');
  };
  const ask = g('stAsk');
  if(ask) ask.onclick = function(){
    stTalkSay('出一條問題俾我試吓。淨係一條。', '🙋 出一條問題我試吓');
  };
  const dun = g('stTalkDunno');
  if(dun) dun.onclick = function(){
    stTalkSay('我唔識答，話我知答案啦。', '唔識喎，話我知答案');
  };
  const stp = g('stTalkStop');
  if(stp) stp.onclick = function(){
    stp.disabled = true;
    try{ aiCancel(); }catch(e){}
    try{ ttsStop(); }catch(e){}
  };
  const snd = g('stTalkSend'), inp = g('stTalkInput');
  const go = function(){
    const v = String(inp && inp.value || '').trim();
    if(!v) return;
    inp.value = '';
    stTalkSay(v);
  };
  if(snd) snd.onclick = go;
  if(inp) inp.addEventListener('keydown', function(e){
    /* 送唔送出交返俾 enterSends()：佢部 iPad 上面「換行」就真係換行。 */
    if(enterSends(e)){ e.preventDefault(); go(); }
  });
  const bn = g('stBanner');
  if(bn) bn.onclick = function(){
    /* ⚠ 舊版淨係識開故事（靠 dataset.sid）。條橫額而家講三件事，
       唔按 kind 分流嘅話，新書／新一課嗰兩種撳落去係**乜都唔會發生**——
       而佢唔會再撳第二次。
       書同課一律開返「📚 學習角」：書架同連結都喺嗰度，
       而且係行返粒掣本來嗰條路，唔另開一條。 */
    const k = bn.dataset.kind || 'story';
    if(k === 'story'){
      const id = bn.dataset.sid;
      if(id) storyOpen(id);
      return;
    }
    const hb = document.getElementById('btnHub');
    if(hb) hb.click();
  };
  /* 粒喇叭要食咗個 click，唔係讀完順手開埋個故事，佢就唔知發生咗咩事。
     觸控機照學習角嗰套：touchend 處理 ＋ 擋走跟住嗰個合成 click。 */
  const bsp = g('stBannerSpk');
  if(bsp){
    let at = 0;
    const say = function(e){
      const t = Date.now(); if(t - at < 400) return; at = t;
      e.stopPropagation(); e.preventDefault();
      const el = document.getElementById('stBanner');
      const tx = el && el.querySelector('.stbT');
      if(tx && typeof window.ttsSpeak === 'function') window.ttsSpeak(tx.textContent, bsp);
    };
    bsp.addEventListener('touchend', say, {passive:false});
    bsp.addEventListener('click', say);
  }
})();


window.__hubStoryReady = true;
})();

/* ==================================================================
   🆘 搵爹哋 —— 訪客同主人之間嘅即時留言
   ------------------------------------------------------------------
   點解另外開一條 Firebase 路徑，而唔係塞落 diary_calendar_data 度：
   主 state 嗰個 ref 掛住 .on('value')，任何一個仔節點一變，兩邊都會
   重新收成份 state（三十幾萬 bytes）。留言一句就成 360KB 上落，唔值。
   所以另開 diary_calendar_sos/<uid>，安全規則要加返呢一段。

   ── 第二版嘅重點：唔准靜靜雞死 ──
   上一版一旦 Firebase 寫唔到，個 promise 會永遠吊住：粒「送出」變咗淡色，
   句嘢唔見咗，用家咩都唔知發生過。而家改成：
     ① 打完即刻喺畫面出咗嚟（標住「送緊…」），唔使等雲端
     ② 12 秒仲未成功就當失敗，出紅字 + 一粒「↻ 再試」
     ③ header 有個燈：🟢 連到 / 🔴 連唔到
     ④ 有粒 🔧 自我檢查，會逐步試「登入 → 連線 → 試寫 → 試讀」
        邊一步死就講邊一步，連 error code 都印出嚟
================================================================== */
(function(){
'use strict';
const KID_CHIPS   = ['我唔識做功課', '我做完功課喇', '屋企有事，快啲返嚟', '我想同你講嘢'];
const SEEN_KEY    = 'diarycal_sos_seen_v1';
const MAX_KEEP    = 60;
const SEND_MS     = 12000;
/* SEND_MS 當年係為住九十幾 byte 嘅純文字訂嘅。一張相係二十萬 byte——
   屋企 WiFi 死角或者出街用流動數據，12 秒好容易唔夠。 */
const PIC_SEND_MS = 45000;
const OUT_KEY     = 'diarycal_sos_outbox_v1';

/* ── 送相 ──
   ⚠ 張相唔可以擺入 thread/ 度。thread 掛住 limitToLast(60).on('value')，
     即係傾一句嘢就會將最近六十條成批重新收一次；相塞咗入去，等於每句
     text message 都要重新下載晒所有相。呢個就係成個模組開頭嗰段註解
     講緊嘅同一個病，唔可以喺自己屋企再犯一次。
   所以：thread 嗰條 message 淨係擺一個 pic id（同長寬），張相本身住喺
     兄弟節點 pics/<id>，撳到／畫到嗰陣先 once('value') 攞一次，攞完入
     記憶體快取。安全規則唔使改——pics 已經喺 diary_calendar_sos/<uid> 下面。 */
const PIC_PX      = 1000;      /* 長邊。呢啲相係俾人眼睇，唔使 OCR，唔使 1400 */
const PIC_Q       = 0.72;
/* PIC_MAX_CH 搬咗去頂層（const BUILD 隔籬）：AI 嗰個 IIFE 都要用。見嗰度嘅註解。 */
const picCache    = {};        /* picId -> dataURL */
const picBusy     = {};        /* picId -> true（攞緊，唔好重複攞） */
const picBad      = {};        /* picId -> 錯誤原因 */
let   pending     = null;      /* 揀咗但仲未送出嗰張：{d, w, h} */

function shrinkPic(file, px, q){
  return new Promise(function(res, rej){
    const fr = new FileReader();
    fr.onerror = function(){ rej(new Error('讀唔到個檔')); };
    fr.onload = function(){
      const im = new Image();
      im.onerror = function(){ rej(new Error('唔係一張相嚟')); };
      im.onload = function(){
        let w = im.naturalWidth, h = im.naturalHeight;
        const sc = Math.min(1, px / Math.max(w, h));
        w = Math.max(1, Math.round(w * sc)); h = Math.max(1, Math.round(h * sc));
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(im, 0, 0, w, h);
        res({ d:cv.toDataURL('image/jpeg', q), w:w, h:h });
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
/* 太大就降質、再細張，三次都唔得就老實講唔得——唔准靜靜雞送一張爆咗嘅嘢上去。 */
async function makePic(file){
  const tries = [[PIC_PX, PIC_Q], [PIC_PX, 0.6], [760, 0.6]];
  let last = null;
  for(let i = 0; i < tries.length; i++){
    last = await shrinkPic(file, tries[i][0], tries[i][1]);
    if(last.d.length <= PIC_MAX_CH) return last;
  }
  throw new Error('張相太大（' + Math.round(last.d.length/1024) + 'KB），送唔到。影細張啲或者影少啲嘢入鏡。');
}

let sosRef = null, sosQuery = null, sosCb = null;   /* 收埋個 handle，off() 先至真係甩得到 */
let connRef = null, connCb = null;
let thread = [], outbox = [], panelOpen = false, myRole = null, curUid = null;
let seenOther = 0;                                  /* 對面最後一次睇嘅時間 */
let online = null, bound = false, tmpN = 0;

const el       = function(id){ return document.getElementById(id); };
const isGuest  = function(){ return document.body.classList.contains('readonly'); };
const seenAt   = function(){ try{ return parseInt(localStorage.getItem(SEEN_KEY),10) || 0; }catch(e){ return 0; } };
/* 除咗記喺本機，仲要寫上雲端，等對面知你睇咗未。
   節流 15 秒，唔好每次開合面板都寫一次。 */
let lastSeenPush = 0;
const markSeen = function(){
  const t = Date.now();
  try{ localStorage.setItem(SEEN_KEY, String(t)); }catch(e){}
  if(sosRef && myRole && t - lastSeenPush > 15000){
    lastSeenPush = t;
    try{ sosRef.child('seen/' + myRole).set(t); }catch(e){}
  }
};
const errTxt   = function(e){ return (e && (e.code || e.message)) || String(e); };
/* 送唔出嘅留言存返落本機。Charlotte 打咗「屋企有事」但送唔到，
   refresh 一次就唔見咗嘅話，佢會以為講咗你聽——呢個唔可以發生。 */
/* ⚠ 剝走 dataURL 先好寫入 localStorage：一張相 base64 成一兩百 KB，
   localStorage 得幾 MB，塞兩三張就會掟 QuotaExceeded——而 setItem 係包住
   try 嘅，掟咗就係靜靜雞失敗，連埋成個 outbox 嘅文字留言一齊冇咗。
   寧願話返俾人知「張相冇咗，要再揀過」，都好過連句嘢都唔見埋。 */
const saveOut  = function(){
  try{
    localStorage.setItem(OUT_KEY, JSON.stringify(outbox.map(function(m){
      const c = Object.assign({}, m);
      if(c.d){ delete c.d; c.picLost = true; }
      return c;
    })));
  }catch(e){}
};
const loadOut  = function(){ try{ return JSON.parse(localStorage.getItem(OUT_KEY)||'[]')||[]; }catch(e){ return []; } };

/* 攞一張相返嚟。攞完 renderThread() 一次令佢即刻出到畫面。
   攞唔到唔准靜靜雞留一嚿灰色——要寫返點解攞唔到。 */
function fetchPic(id){
  if(!id || picCache[id] || picBusy[id] || picBad[id]) return;
  /* 未接駁到就要即刻講，唔可以留住個「攞緊張相…」轉到天光。
     picBad 唔標死——接返線之後 attach() 會清返，可以再試。 */
  if(!sosRef){ picBad[id] = '仲未接駁到 Firebase，攞唔到張相'; return; }
  picBusy[id] = true;
  withTimeout(sosRef.child('pics/' + id).once('value'), SEND_MS, '攞張相')
    .then(function(sn){
      const v = sn.val();
      const d = v && (typeof v === 'string' ? v : v.d);
      if(d) picCache[id] = d; else picBad[id] = '張相冇咗（可能俾人收回或者太舊清咗）';
    })
    .catch(function(e){ picBad[id] = '攞唔到張相：' + errTxt(e); })
    .then(function(){ delete picBusy[id]; renderThread(); });
}
function viewPic(src){
  let v = el('sosPicView');
  if(!v){
    v = document.createElement('div');
    v.id = 'sosPicView';
    v.setAttribute('role', 'dialog');
    v.setAttribute('aria-label', '睇大張相，撳一下閂返');
    v.onclick = function(){ v.remove(); };
    document.body.appendChild(v);
  }
  v.innerHTML = '';
  const im = document.createElement('img'); im.src = src; im.alt = '張相';
  v.appendChild(im);
}
function note(msg, bad){
  const n = el('sosNote'); if(!n) return;
  n.textContent = msg || '';
  n.style.color = bad ? 'var(--overdue)' : '';
}
/* ⚠ timeout ≠ 失敗。Firebase 個 promise 網絡差嗰陣唔會 reject，佢會掛住——
   啲寫入排咗喺本機隊列，接返線就會自己補送。所以「等咗好耐」同「真係寫唔到」
   要分得開，唔係就會做錯善後（見 pushOut 嗰個刪相決定）。 */
function withTimeout(p, ms, what){
  return Promise.race([ p, new Promise(function(_, rej){
    setTimeout(function(){
      const e = new Error((what||'呢一步') + '　等咗 ' + Math.round(ms/1000) + ' 秒都冇回音');
      e.timeout = true; rej(e);
    }, ms);
  })]);
}

function unreadCount(){
  const s = seenAt();
  return thread.filter(function(m){ return m.who !== myRole && (m.at||0) > s; }).length;
}
function fmtWhen(ts){
  if(!ts) return '';
  const d = new Date(ts), n = new Date();
  const hm = String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
  return d.toDateString() === n.toDateString() ? hm : ((d.getMonth()+1) + '/' + d.getDate() + ' ' + hm);
}

/* ── 畫留言。thread = 雲端已確認；outbox = 本機啱啱打、仲未確認 ── */
function renderThread(){
  const body = el('sosBody'); if(!body) return;
  const stick = body.scrollTop + body.clientHeight >= body.scrollHeight - 40;
  body.innerHTML = '';
  if(!thread.length && !outbox.length){
    body.innerHTML = '<p class="subnote">' + (myRole === 'kid'
      ? '打幾隻字，爹哋部機會即刻彈出嚟。'
      : '仲未有留言。Charlotte 撳「🆘 搵爹哋」你就會即刻見到。') + '</p>';
  }
  const bubble = function(m, state){
    const mine = (m.who === myRole);
    const d = document.createElement('div');
    d.className = 'sosMsg ' + (mine ? 'me' : 'them') + (state === 'fail' ? ' fail' : '');
    d.innerHTML = '<span class="who">' + (m.who === 'kid' ? 'Charlotte' : '爹哋') + '　' +
      (state === 'sending' ? '送緊…' : state === 'fail' ? '⚠ 送唔到' : fmtWhen(m.at)) +
      '</span>' + esc(m.text);
    /* 張相。已經有 dataURL（自己啱啱送嗰張）就直接畫，冇就去攞。
       未攞到都要頂住個位，唔係成條 thread 會跳來跳去。 */
    const _src = m.d || (m.pic ? picCache[m.pic] : '');
    if(_src){
      const im = document.createElement('img');
      im.className = 'shot'; im.src = _src; im.alt = '一張相';
      if(m.pw && m.ph) im.style.aspectRatio = m.pw + ' / ' + m.ph;
      im.onclick = function(){ viewPic(_src); };
      d.appendChild(im);
    }else if(m.pic || m.picLost){
      const w = document.createElement('div');
      w.className = 'shotWait' + ((picBad[m.pic] || m.picLost) ? ' bad' : '');
      w.textContent = m.picLost ? '張相冇咗（送唔出，又 refresh 咗）——要再揀過'
                    : (picBad[m.pic] || '攞緊張相…');
      if(m.pw && m.ph) w.style.aspectRatio = m.pw + ' / ' + m.ph;
      d.appendChild(w);
      if(m.pic) fetchPic(m.pic);
    }
    if(state === 'fail'){
      const rt = document.createElement('button');
      rt.className = 'say'; rt.type = 'button'; rt.textContent = '↻ 再試';
      rt.onclick = function(){ retry(m.tmp); };
      d.appendChild(rt);
    }
    /* 每一句都可以讀出嚟——包括自己啱啱打嗰句。
       Charlotte 除咗想聽爹哋覆咗乜，好多時都想聽返自己講咗啲乜。
       自己嗰邊嘅氣泡係貼右嘅，所以粒掣都要跟住貼右（CSS .sosMsg.me .say）。 */
    const say = document.createElement('button');
    say.className = 'say'; say.type = 'button';
    say.hidden = !m.text;          /* 淨係一張相，冇字讀，粒掣唔好出 */
    say.textContent = mine ? '🔊 聽返' : '🔊 讀出嚟';
    say.setAttribute('aria-label', (mine ? '讀返自己講嘅：' : '讀出：') + m.text);
    say.onclick = function(){ if(typeof window.ttsSpeak === 'function') window.ttsSpeak(m.text, say); };
    d.appendChild(say);
    /* 每句都有得成句 copy 走：撳一粒掣，成段 message 入晒 clipboard */
    const cp = document.createElement('button');
    cp.className = 'say'; cp.type = 'button'; cp.textContent = '📋 複製';
    cp.hidden = !m.text;           /* 同上：冇字冇嘢好複製 */
    cp.setAttribute('aria-label', '複製呢句留言');
    cp.title = '複製成句留言';
    cp.onclick = async function(){
      if(cp.disabled) return;
      const orig = cp.textContent; cp.disabled = true;
      let ok = false;
      try{
        const _cpFn = (window.APP && typeof window.APP.copyPlainText === 'function')
          ? window.APP.copyPlainText
          : (typeof copyPlainText === 'function' ? copyPlainText : null);
        if(_cpFn){ ok = await _cpFn(m.text); }
        else if(navigator.clipboard && navigator.clipboard.writeText){
          await navigator.clipboard.writeText(m.text); ok = true;
        }
      }catch(e){ ok = false; }
      cp.textContent = ok ? '✓ 已複製' : '❌ 複製唔到';
      setTimeout(function(){ cp.textContent = orig; cp.disabled = false; }, 1400);
    };
    d.appendChild(cp);
    /* 主人可以收回自己嘅留言，對面會靜靜雞消失，唔留痕。
       訪客冇呢粒掣——Charlotte 講咗「屋企有事」再自己刪走，
       你就永遠唔會知佢曾經搵過你。呢個訊號唔可以由佢自己抹走。 */
    if(mine && state === 'ok' && myRole === 'dad' && m.id){
      const un = document.createElement('button');
      un.className = 'say'; un.type = 'button'; un.textContent = '↩ 收回';
      un.onclick = async function(){
        const seen = seenOther >= (m.at || 0);
        const ask = seen
          ? 'Charlotte 應該已經睇咗呢句。收回咗佢嗰邊會即刻消失，佢唔會收到任何通知。照收回？'
          : '收回呢句？Charlotte 未睇過，收咗就當冇講過。';
        if(!(await confirmBox(ask))) return;
        try{
          await sosRef.child('thread/' + m.id).remove();
          /* 留言收咗，張相唔可以留低——留低即係收咗等於冇收。 */
          if(m.pic){ try{ await sosRef.child('pics/' + m.pic).remove(); }catch(_e){}
                     delete picCache[m.pic]; }
        }
        catch(err){ note('收唔返：' + errTxt(err), true); }
      };
      d.appendChild(un);
      const st = document.createElement('span');
      st.className = 'seenTag';
      st.textContent = (seenOther >= (m.at||0)) ? '✓ Charlotte 睇咗' : '· 未睇';
      d.appendChild(st);
    }
    if(state === 'fail' && m.err){
      const w = document.createElement('span');
      w.className = 'errline'; w.textContent = m.err;
      d.appendChild(w);
    }
    body.appendChild(d);
  };
  thread.forEach(function(m){ bubble(m, 'ok'); });
  outbox.forEach(function(m){ bubble(m, m.state); });
  if(stick || panelOpen) body.scrollTop = body.scrollHeight;
}

function refreshFab(){
  const fab = el('sosFab'); if(!fab) return;
  const ready = !!sosRef;
  fab.classList.toggle('show', ready && !panelOpen);
  const lbl = fab.querySelector('.lbl'), ic = fab.querySelector('.ic'), dot = fab.querySelector('.dot');
  if(lbl) lbl.textContent = (myRole === 'kid') ? '搵爹哋' : 'Charlotte';
  if(ic)  ic.textContent  = (myRole === 'kid') ? '🆘' : '💬';
  const n = unreadCount();
  fab.classList.toggle('unread', n > 0);
  if(dot) dot.textContent = n > 9 ? '9+' : String(n);
}
function refreshLamp(){
  const L = el('sosLamp'); if(!L) return;
  L.textContent = online === null ? '⚪' : (online ? '🟢' : '🔴');
  L.title = online === null ? '查緊連線…' : (online ? 'Firebase 連線正常' : 'Firebase 連唔到（送嘅嘢會等到接返先出去）');
}

function openPanel(){
  if(!el('sosPanel')) return;
  panelOpen = true;
  el('sosPanel').classList.add('show');
  markSeen(); refreshFab(); renderThread();
  setTimeout(function(){ try{ el('sosInput').focus(); }catch(e){} }, 80);
}
function closePanel(){
  panelOpen = false;
  const p = el('sosPanel'); if(p) p.classList.remove('show');
  markSeen(); refreshFab();
}

/* ── 送嘢。先出畫面，再上雲端；成功就由 outbox 移走，失敗就標紅留返俾你再試 ── */
function pushOut(item){
  if(!sosRef){
    item.state = 'fail';
    item.err = auth.currentUser ? '仲未接駁到 Firebase' : '未登入 Google';
    renderThread(); return;
  }
  if(item.picLost && !item.d){
    item.state = 'fail';
    item.err = '張相冇咗（送唔出嗰陣 refresh 咗），要再揀過先送得。';
    renderThread(); return;
  }
  item.state = 'sending'; renderThread();
  /* 次序：先寫相，成功先寫留言。倒轉嘅話，留言會指住一張未上到雲嘅相，
     對面就見到一個永遠攞唔到嘅灰格。
     ⚠ picId 記喺 item 上面，重試要用返同一個：唔係每撳一次「↻ 再試」
       就喺雲端度多一張孤兒相。 */
  if(item.d && !item.picId){
    item.picId = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2,7);
  }
  const picId = item.d ? item.picId : '';
  const step1 = picId
    ? withTimeout(sosRef.child('pics/' + picId).set({ d:item.d, at:item.at, who:item.who }),
                  PIC_SEND_MS, '上載張相')
    : Promise.resolve();
  step1.then(function(){
    if(picId) picCache[picId] = item.d;
    const rec = { who:item.who, text:item.text, at:item.at, cid:item.tmp };
    if(picId){ rec.pic = picId; rec.pw = item.w || 0; rec.ph = item.h || 0; }
    return withTimeout(sosRef.child('thread').push(rec), SEND_MS, '寫入 Firebase');
  }).then(function(){
    outbox = outbox.filter(function(x){ return x.tmp !== item.tmp; });
    markSeen(); saveOut(); renderThread(); note('');
  }).catch(function(err){
    /* ⚠️ 舊 bug（已修）：以前一撞錯就刪張相。但 timeout 唔係失敗——
       條 message 好可能之後仲會補送到，嗰陣佢就會指住一張俾我哋自己刪咗嘅相，
       對面永遠見到「張相冇咗」。而張相二十萬 byte，timeout 係大機會撞到嘅路，
       唔係罕見情況。所以：真係錯（權限、參數）先刪，等唔切就留返。 */
    const to = !!(err && err.timeout);
    if(picId && !to){ try{ sosRef.child('pics/' + picId).remove(); }catch(_e){} }
    item.state = 'fail'; item.err = errTxt(err);
    saveOut(); renderThread();
    note(to
      ? ('等緊 Firebase 回音，等咗好耐都未覆。接返線佢會自己補送——' +
         '撳「↻ 再試」都得，唔會send兩次（用返同一個編號）。')
      : ('送唔到：' + errTxt(err) + '。撳「🔧 自我檢查」睇下邊一步出事。'), true);
  });
}
function retry(tmp){
  const it = outbox.filter(function(x){ return x.tmp === tmp; })[0];
  if(it){ it.err = ''; it.at = Date.now(); pushOut(it); }
}
function send(){
  const ta = el('sosInput'); if(!ta) return;
  const txt = String(ta.value || '').trim();
  if(!txt && !pending) return;                    /* 淨係一張相都送得，唔使夾硬打字 */
  const item = { tmp:'t' + (++tmpN), who:myRole || 'dad', text:txt.slice(0,600),
                 at:Date.now(), state:'sending', err:'' };
  if(pending){ item.d = pending.d; item.w = pending.w; item.h = pending.h; }
  outbox.push(item); saveOut();
  ta.value = ''; ta.style.height = 'auto';
  setPending(null);
  pushOut(item);
  if(item.d) pruneOld();       /* 送咗相就順手剪一次，唔好等啲相喺雲端度積 */
}

/* ⚠️ 舊 bug（已修）：以前剪舊留言係寫喺 send() 度，條件 thread.length > MAX_KEEP + 20。
   但 thread 係由 sosQuery = child('thread').limitToLast(MAX_KEEP) 嚟嘅，
   即係 thread.length 永遠 ≤ 60，而條件要 > 80 —— 呢段 code 由寫出嚟嗰日起
   一次都冇行過，雲端啲留言一直無限咁積落去。
   （純文字嗰陣睇唔出，一條先九十幾 byte；而家加咗相就唔同講法，
     所以呢個窿要即刻補。）
   而家：唔靠個「望到嘅」thread 嚟數，直接問返雲端本身有幾多條。
   thread/ 入面冇 base64（張相住喺 pics/），成個節點拉落嚟都係幾十 KB，
   所以唔怕。但唔可以每句都做——開機一次 + 送相之後先做。 */
let pruning = false;
async function pruneOld(){
  if(!sosRef || pruning) return;
  pruning = true;
  try{
    const sn = await withTimeout(sosRef.child('thread').once('value'), SEND_MS, '數留言');
    const all = [];
    sn.forEach(function(c){
      const v = c.val() || {};
      all.push({ id:c.key, at:Number(v.at) || 0, pic:String(v.pic || '') });
    });
    if(all.length <= MAX_KEEP) return;
    all.sort(function(a, b){ return (a.at||0) - (b.at||0); });
    const cut = all.slice(0, all.length - MAX_KEEP);
    const upd = {}, updP = {};
    cut.forEach(function(m){ upd[m.id] = null; if(m.pic) updP[m.pic] = null; });
    await sosRef.child('thread').update(upd);
    if(Object.keys(updP).length) await sosRef.child('pics').update(updP);
    cut.forEach(function(m){ if(m.pic) delete picCache[m.pic]; });
    console.log('SOS 剪咗 ' + cut.length + ' 條舊留言、' + Object.keys(updP).length + ' 張相');
  }catch(e){ console.warn('SOS 剪舊留言', e); }
  finally{ pruning = false; }
}

/* ── 揀相／影相 ── */
function setPending(p){
  pending = p;
  const box = el('sosPend'); if(!box) return;
  box.innerHTML = '';
  if(!p){ box.style.display = 'none'; return; }
  box.style.display = '';
  const im = document.createElement('img'); im.src = p.d; im.alt = '揀咗嘅相';
  im.onclick = function(){ viewPic(p.d); }; im.style.cursor = 'zoom-in';
  const nm = document.createElement('span'); nm.className = 'nm';
  nm.textContent = '準備送呢張相（' + p.w + '×' + p.h + '，' + Math.round(p.d.length/1024) + 'KB）';
  const x = document.createElement('button'); x.type = 'button'; x.textContent = '✕ 唔要';
  x.onclick = function(){ setPending(null); };
  box.appendChild(im); box.appendChild(nm); box.appendChild(x);
}
async function takeFile(f){
  if(!f) return;
  if(!/^image\//.test(f.type || '')){ note('「' + (f.name || '呢個檔') + '」唔係一張相。', true); return; }
  note('執緊張相…');
  try{
    setPending(await makePic(f));
    note(myRole === 'kid' ? '揀好喇，撳「送出」爹哋就見到。' : '揀好喇，撳「送出」。');
  }catch(e){ setPending(null); note(errTxt(e), true); }
}

/* ── 🔧 自我檢查：逐步試，邊步死就講邊步 ── */
async function diagnose(){
  const out = [];
  /* 寫入摺埋咗嗰格，唔好再霸住 sosNote。有 ✗ 就自動撳開——出咗事嗰陣
     摺埋等於冇；一切正常就維持摺埋，唔阻住佢。 */
  const dbox = el('sosDiagBox'), dout = el('sosDiagOut');
  const say = function(){
    const t = out.join('\n'), bad = t.indexOf('✗') >= 0;
    if(dout) dout.textContent = t;
    if(dbox){ dbox.style.display = ''; if(bad) dbox.open = true; }
    if(!dout || !dbox) note(t, bad);          /* 個格唔喺度就跌返去舊路 */
  };
  const u = auth.currentUser;
  out.push(u ? ('✓ 已登入：' + (u.email || u.uid)) : '✗ 未登入 Google —— 一定送唔到。撳返「登入」先。');
  say(); if(!u) return;
  out.push('· 路徑 diary_calendar_sos/' + u.uid);
  out.push(online === null ? '· 連線：查緊…' : (online ? '✓ Firebase 連線正常' : '✗ Firebase 連唔到（網絡／databaseURL）'));
  out.push('⏳ 試寫緊…'); say();
  const ping = db.ref('diary_calendar_sos/' + u.uid + '/_ping');
  try{
    await withTimeout(ping.set(Date.now()), 10000, '試寫');
    out[out.length-1] = '✓ 試寫成功（安全規則畀寫）';
  }catch(e){
    out[out.length-1] = '✗ 試寫失敗：' + errTxt(e);
    out.push(/PERMISSION/i.test(errTxt(e))
      ? '　→ 安全規則未有 diary_calendar_sos，或者改咗未撳「發佈」'
      : '　→ 唔似規則問題，似係連唔到 Firebase');
    say(); return;
  }
  out.push('⏳ 試讀緊…'); say();
  try{
    const snap = await withTimeout(ping.once('value'), 10000, '試讀');
    out[out.length-1] = snap.exists() ? '✓ 試讀成功' : '✗ 試讀返嚟係空（寫入冇留低）';
  }catch(e){
    out[out.length-1] = '✗ 試讀失敗：' + errTxt(e);
  }
  out.push('· 而家收到 ' + thread.length + ' 條留言（' +
           thread.filter(function(m){ return !!m.pic; }).length + ' 條有相），未送出 ' + outbox.length + ' 條');
  out.push('· 相係擺喺 pics/ 呢個兄弟節點，唔喺 thread/ 入面——所以傾一句嘢唔會拖住啲相一齊落。');
  out.push('· 角色：' + (myRole === 'kid' ? '訪客（Charlotte）' : '主人（爹哋）'));
  say();
}

function renderChips(){
  const c = el('sosChips'); if(!c) return;
  c.innerHTML = '';
  if(myRole !== 'kid') return;              /* 快捷句淨係俾 Charlotte */
  KID_CHIPS.forEach(function(t){
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = t;
    b.onclick = function(){
      const ta = el('sosInput');
      ta.value = ta.value ? (ta.value + ' ' + t) : t;
      ta.focus();
    };
    c.appendChild(b);
  });
}

/* 粒掣可以喺左下角同右下角之間拖。有陣時佢會阻住嘢，臨時搬走就得。
   只認兩個角（唔係自由擺位）——咁樣點拖都唔會擺到一個好核突或者出咗界嘅位。 */
const SIDE_KEY = 'diarycal_sos_side_v1';
function applySide(){
  const side = (function(){ try{ return localStorage.getItem(SIDE_KEY) || 'right'; }catch(e){ return 'right'; } })();
  ['sosFab','sosPanel'].forEach(function(id){
    const n = el(id); if(!n) return;
    n.classList.toggle('leftSide', side === 'left');
  });
  return side;
}
function bindDrag(f){
  if(!f) return;
  let sx = 0, sy = 0, moved = false, id = null;
  f.addEventListener('pointerdown', function(e){
    id = e.pointerId; sx = e.clientX; sy = e.clientY; moved = false;
    try{ f.setPointerCapture(id); }catch(_e){}
  });
  f.addEventListener('pointermove', function(e){
    if(id === null || e.pointerId !== id) return;
    if(Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8){
      moved = true;
      f.style.opacity = '.6';
    }
  });
  const done = function(e){
    if(id === null) return;
    try{ f.releasePointerCapture(id); }catch(_e){}
    id = null; f.style.opacity = '';
    if(!moved) return;                       /* 當普通撳，交返俾 onclick */
    const side = (e.clientX < window.innerWidth / 2) ? 'left' : 'right';
    try{ localStorage.setItem(SIDE_KEY, side); }catch(_e){}
    applySide();
  };
  f.addEventListener('pointerup', done);
  f.addEventListener('pointercancel', function(){ id = null; f.style.opacity = ''; });
  /* 拖完嗰下唔好當撳 */
  f.addEventListener('click', function(e){ if(moved){ e.stopImmediatePropagation(); e.preventDefault(); moved = false; } }, true);
}

function bindOnce(){
  if(bound) return; bound = true;
  const f = el('sosFab'), x = el('sosClose'), s = el('sosSend'), d = el('sosDiag'), ta = el('sosInput');
  applySide(); bindDrag(f);
  if(f) f.onclick = function(){
    /* 每次開返個 SOS 都收埋上次嘅檢查結果——佢唔應該一開就見到一堆機器字。 */
    try{
      const bx = el('sosDiagBox');
      if(bx){ bx.open = false; bx.style.display = 'none'; }
      const oo = el('sosDiagOut'); if(oo) oo.textContent = '';
    }catch(e){}
    openPanel();
  };
  if(x) x.onclick = closePanel;
  if(s) s.onclick = send;
  if(d) d.onclick = diagnose;
  /* 影相／揀相。用兩個 file input：capture 嗰個喺 iPad Safari 會直接開後置鏡頭。
     特登唔行 app 內置嗰個相機模組——嗰個住喺另一個 IIFE，而且係綁死畀 AI 睇相用嘅。
     ⚠ value = '' 一定要有，唔係揀返同一個檔第二次唔會觸發 change。 */
  [['sosCam','sosFileCam'], ['sosPic','sosFilePick']].forEach(function(p){
    const b = el(p[0]), inp = el(p[1]);
    if(!b || !inp) return;
    b.onclick = function(){ inp.value = ''; inp.click(); };
    inp.onchange = function(){ takeFile(inp.files && inp.files[0]); };
  });
  if(ta){
    ta.addEventListener('input', function(){
      ta.style.height = 'auto';
      ta.style.height = Math.min(ta.scrollHeight, 110) + 'px';
    });
    ta.addEventListener('keydown', function(e){
      if(enterSends(e)){ e.preventDefault(); send(); }
    });
  }
}

function detach(){
  if(sosQuery && sosCb){ try{ sosQuery.off('value', sosCb); }catch(e){} }
  if(sosRef){ try{ sosRef.child('seen').off(); }catch(e){} }
  sosQuery = null; sosCb = null; sosRef = null; seenOther = 0;
}

function attach(user){
  const role = isGuest() ? 'kid' : 'dad';
  const uid  = user ? user.uid : '';
  /* applyGuestUI() 喺六個地方會叫，唔加呢個閘就每次都 off/on 一次，
     中間有一剎那 thread 係空嘅，畫面會閃或者當咗「乜都冇」。 */
  if(uid === curUid && role === myRole && (uid ? !!sosRef : true)) return;
  myRole = role; curUid = uid;
  /* 切角色（訪客 ⇄ 主人）一定要清走揀咗但未送嘅相：Charlotte 揀咗一張，
     爹哋跟住切返主人模式再撳送出，張相就會用「爹哋」個名送出去。 */
  try{ setPending(null); }catch(e){}
  detach(); thread = [];
  if(!outbox.length) outbox = loadOut().map(function(m){ m.state='fail'; return m; });

  const t = el('sosTitle');
  if(t) t.textContent = (myRole === 'kid') ? '🆘 搵爹哋' : '💬 Charlotte';
  renderChips();

  if(!user){
    note('未登入 Google，送唔到留言。', true);
    renderThread(); refreshFab(); refreshLamp(); return;
  }
  note((myRole === 'kid')
    ? '爹哋部機會即刻彈出你嘅留言。佢覆你嘅時候，撳「🔊 讀出嚟」就聽到。'
    : '你覆嘅嘢，Charlotte 部 iPad 會即刻彈出，佢仲可以撳掣讀出嚟聽。');

  /* 連線燈 */
  if(!connRef){
    connRef = db.ref('.info/connected');
    connCb = connRef.on('value', function(s){ online = !!s.val(); refreshLamp(); });
  }

  sosRef   = db.ref('diary_calendar_sos/' + user.uid);
  const otherRole = (myRole === 'dad') ? 'kid' : 'dad';
  try{
    sosRef.child('seen/' + otherRole).on('value', function(sn){
      seenOther = Number(sn.val()) || 0;
      if(panelOpen) renderThread();
    });
  }catch(e){}
  /* 接返線：之前因為未接駁而標低嘅「攞唔到」要清返，唔係嗰幾張相永遠都出唔到。 */
  Object.keys(picBad).forEach(function(k){ delete picBad[k]; });
  pruneOld();                                  /* 開機剪一次舊嘢，唔會阻住下面 */
  sosQuery = sosRef.child('thread').limitToLast(MAX_KEEP);
  sosCb = sosQuery.on('value', function(snap){
    const prevLast = thread.length ? thread[thread.length-1].id : '';
    const arr = [];
    snap.forEach(function(c){
      const v = c.val() || {};
      arr.push({ id:c.key, who:(v.who === 'kid' ? 'kid' : 'dad'), text:String(v.text || ''),
                 at:Number(v.at) || 0, cid:String(v.cid || ''),
                 pic:String(v.pic || ''), pw:Number(v.pw) || 0, ph:Number(v.ph) || 0 });
    });
    arr.sort(function(a,b){ return (a.at||0) - (b.at||0); });
    thread = arr;
    /* 已經上到雲端嘅，由 outbox 清走（例如上一次 timeout 但其實寫到咗） */
    /* 用 cid 對，唔好淨係對文字：兩張相（都係冇字）或者連續打兩句一樣嘅嘢，
       靠文字對會清錯人。舊留言冇 cid，所以留返舊做法做後備。 */
    outbox = outbox.filter(function(o){
      return !thread.some(function(m){
        return (o.tmp && m.cid) ? (m.cid === o.tmp)
             : (m.who === o.who && m.text === o.text && !m.pic === !(o.d || o.picLost));
      });
    });
    saveOut();
    const last = thread.length ? thread[thread.length-1] : null;
    const isNew = last && last.id !== prevLast && last.who !== myRole && (last.at||0) > seenAt();
    renderThread(); refreshFab();
    if(isNew && !panelOpen){
      openPanel();                            /* 「浮出嚟」就夠，唔使搶全螢幕 */
      try{ if(navigator.vibrate) navigator.vibrate([60,50,60]); }catch(e){}
    }
  }, function(err){
    note('讀唔到留言：' + errTxt(err) + '。撳「🔧 自我檢查」睇下邊一步出事。', true);
  });
  refreshFab(); refreshLamp();
}

bindOnce();
auth.onAuthStateChanged(function(u){ try{ attach(u); }catch(e){ console.warn('SOS attach', e); } });
/* 切換訪客模式會改變角色（kid ⇄ dad），要重新掛過 */
window.__sosRoleChanged = function(){ try{ attach(auth.currentUser); }catch(e){ console.warn('SOS role', e); } };
/* 俾其他地方（例如傾偈出錯嗰陣）一撳就開面板、順手幫佢填好句嘢。
   Charlotte 唔使自己諗點形容個 error，撳一下就送咗俾爹哋。 */
window.__sosPrefill = function(text){
  try{
    const ta = el('sosInput');
    if(ta){ ta.value = String(text||''); ta.style.height='auto'; }
    openPanel();
  }catch(e){ console.warn('SOS prefill', e); }
};
})();


/* =========================================================
   📚 學習角
   爹哋放連結（科目／分類／標題／網址），Charlotte 揀嚟睇。

   三條底線：
   ① 條 URL 喺訪客模式根本唔會寫入 DOM。唔係靠 CSS 收埋——CSS 收埋只係唔畫出嚟，
      啲字仲然喺頁面度。佢見到嘅係科目、分類、標題，就係咁多。
   ② 撳入去唔會彈出去另一個網站，係 embed 喺個框入面。框入面再撳去第二頁，
      一樣留喺框入面；一離開咗嗰個 Pages 專案嘅範圍就即刻彈返嚟。
   ③ 唔准留白畫面。載入唔到就出一句佢睇得明嘅嘢加粒「再試一次」——
      對一個六歲人嚟講，白畫面同「我撳錯咗」係同一件事。

   點解 iframe 得：GitHub Pages（*.github.io）唔會送 X-Frame-Options，
   而且 GitHub 根本唔俾你自訂 header，所以佢一定 embed 得。
   ⚠ 但 github.com/<user>/<repo> 嗰種 repo 網址就一定唔得（GitHub 本站硬性擋），
   所以下面收 URL 嗰陣會驗，貼錯即刻話返爹哋知，唔會等 Charlotte 撳完先發現。

   時間表本身住喺 https://wcheung1.github.io/diary-calendar/，
   Homework Hub 住喺 https://wcheung1.github.io/homework-hub/ —— 同一個 origin。
   所以「上一頁」、「唔准遊走出去」、「target=_blank 改喺框內開」三樣都做得到。
   萬一將來搬咗去第二度變成跨 origin，下面會自動偵測到，退化成
   「返去開頭」加一句講清楚，唔會靜靜雞當冇事發生。
========================================================= */
(function(){
'use strict';
const el = id => document.getElementById(id);
const isGuest = () => document.body.classList.contains('readonly');
const say = m => { try{ window.toast(m); }catch(e){ console.warn(m); } };

const SUBJ = [
  {k:'chi',   name:'中文', color:'#d92d20'},
  {k:'eng',   name:'英文', color:'#1971c2'},
  {k:'math',  name:'數學', color:'#2f9e44'},
  {k:'sci',   name:'科學', color:'#e8590c'},
  {k:'other', name:'其他', color:'#6741d9'}
];
const subjOf = k => SUBJ.filter(x=>x.k===k)[0] || SUBJ[SUBJ.length-1];

/* Firebase 唔會儲空 array／空 object：第一次乜都未加，讀返嚟就係 undefined，
   一撳就炒。所以照 ensureAI() 嗰套，每次入口先補結構。 */
function ensureHub(){
  if(!state.hub || typeof state.hub !== 'object') state.hub = {};
  if(!Array.isArray(state.hub.items)) state.hub.items = [];
  state.hub.items = state.hub.items.filter(x => x && typeof x === 'object');
  state.hub.items.forEach(function(x){
    if(!x.id) x.id = uid();
    if(typeof x.subj !== 'string' || !SUBJ.some(y=>y.k===x.subj)) x.subj = 'other';
    if(typeof x.cat   !== 'string') x.cat = '';
    if(typeof x.title !== 'string') x.title = '';
    if(typeof x.url   !== 'string') x.url = '';
    if(x.on === undefined) x.on = true;
    /* 三個狀態：live＝出咗街（Charlotte 見到）、pool＝儲住未放、arch＝睇完收起。
       ⚠ 舊資料只有 on（true／false）。false 一律當「池」——嗰啲係「加咗但未放出去」，
       同「睇完收起」語意唔同，唔可以撈埋。要封存嘅自己撳一下就得。
       ⚠ on 保留返做鏡像，唔好各自為政：全部經 hubSetSt() 改。 */
    if(x.st !== 'live' && x.st !== 'pool' && x.st !== 'arch')
      x.st = (x.on === false) ? 'pool' : 'live';
    x.on = (x.st === 'live');
  });
  return state.hub;
}
function hubItems(onlyOn){
  const list = ensureHub().items;
  return onlyOn ? list.filter(x => x.st === 'live' && x.url && x.title) : list;
}
/* 改狀態嘅唯一入口。on 同 st 分兩處改就一定有一日會唔同步。 */
function hubLive(id){
  const list = ensureHub().items;
  for(let i = 0; i < list.length; i++){ if(list[i] && list[i].id === id) return list[i]; }
  return null;
}
function hubUnfold(x){
  if(!x) return;
  const st = (x.st === 'pool' || x.st === 'arch') ? x.st : 'live';
  admSetFold('hub|sec|' + st, false);
  admSetFold('hub|' + st + '|' + (x.subj || 'other'), false);
  admSetFold('hub|' + st + '|' + (x.subj || 'other') + '|' + (x.cat || ''), false);
}
function hubSetSt(x, st){
  if(!x) return;
  x.st = (st === 'pool' || st === 'arch') ? st : 'live';
  x.on = (x.st === 'live');
}
const HUB_ST = [{k:'live', name:'▶ 出咗街', note:'Charlotte 而家見到'},
                {k:'pool', name:'⏸ 池',     note:'儲住，未放出去'},
                {k:'arch', name:'📦 封存',   note:'睇完收起，第日放得返'}];
/* Charlotte 眼中嘅次序：科目跟 SUBJ 排，分類跟第一次出現排，同一分類入面跟 array 次序。
   爹哋張管理表要用**一模一樣**嘅次序，唔係佢拖完都唔知拖咗去邊。 */
function hubOrdered(st){
  const all = hubItems(false).filter(x => x.st === st);
  const out = [];
  SUBJ.forEach(function(sj){
    const mine = all.filter(x => x.subj === sj.k);
    if(!mine.length) return;
    const cats = [];
    mine.forEach(function(x){ if(cats.indexOf(x.cat||'') < 0) cats.push(x.cat||''); });
    cats.forEach(function(c){
      mine.filter(x => (x.cat||'') === c).forEach(function(x){
        out.push({it:x, subj:sj, cat:c});
      });
    });
  });
  return out;
}
/* 將 a 搬到 b 前面（或者後面）。改嘅係全域 array 嘅次序，
   因為 Charlotte 嗰邊就係讀呢個 array 嘅次序。 */
function hubMove(fromId, toId, after){
  const a = ensureHub().items;
  const fi = a.findIndex(x => x.id === fromId);
  if(fi < 0) return false;
  const item = a.splice(fi, 1)[0];
  let ti = a.findIndex(x => x.id === toId);
  if(ti < 0){ a.splice(fi, 0, item); return false; }
  a.splice(after ? ti + 1 : ti, 0, item);
  return true;
}
/* 一條 link 嘅「範圍」＝ 佢個 origin 加第一段路徑，即係嗰個 GitHub Pages 專案嘅根。
   https://wcheung1.github.io/homework-hub/maths/… → https://wcheung1.github.io/homework-hub/
   框入面行到出咗呢個範圍，就當佢想走去第二個網站。 */
function hubBase(u){
  try{
    const a = new URL(u);
    const seg = a.pathname.split('/').filter(Boolean);
    return a.origin + (seg.length ? '/' + seg[0] + '/' : '/');
  }catch(e){ return ''; }
}
/* 同 origin 先至望得入個框（上一頁、擋住遊走出去、target=_blank 改喺框內開）。
   時間表住喺 wcheung1.github.io/diary-calendar/，Homework Hub 住喺
   wcheung1.github.io/homework-hub/ —— origin 一樣，所以三樣都行到。 */
function sameOriginAsApp(u){
  try{ return new URL(u).origin === location.origin; }catch(e){ return false; }
}
function urlProblem(u){
  const t = String(u||'').trim();
  if(!t) return '未填網址';
  if(!/^https:\/\//i.test(t)) return '一定要 https:// 開頭（http 會俾瀏覽器擋住，個框會白畫面）';
  try{
    const a = new URL(t);
    if(/(^|\.)github\.com$/i.test(a.hostname))
      return 'github.com 嗰種 repo 網址 embed 唔到（GitHub 本站擋 iframe）。要用 Pages 網址，即係 xxx.github.io 嗰條。';
  }catch(e){ return '呢條唔似一條網址'; }
  return '';
}

/* ================= Charlotte 見到嗰版（2026-12-19b 合集摺疊＋雙層篩選＋類型徽章＋已睇標記） ================= */
const HUB_SEEN_KEY = 'hub_seen_v1';
let hubViewSubj = '';     /* '' | '__recent' | '__video' | subj.k */
let hubViewCat = '';
const hubOpenGrps = new Set();
const hubExpandCats = new Set();

function hubSeenMap(){
  try{ const v = JSON.parse(localStorage.getItem(HUB_SEEN_KEY) || '{}'); return (v && typeof v === 'object') ? v : {}; }
  catch(e){ return {}; }
}
function hubMarkSeen(id){
  if(!id) return;
  try{
    const m = hubSeenMap();
    m[id] = Date.now();
    const ks = Object.keys(m);
    if(ks.length > 500){
      ks.sort(function(a, b){ return (m[b] || 0) - (m[a] || 0); }).slice(500).forEach(function(k){ delete m[k]; });
    }
    localStorage.setItem(HUB_SEEN_KEY, JSON.stringify(m));
  }catch(e){}
}
function hubTypeMeta(x){
  const mk = hvMediaKind(x && x.url);
  if(mk === 'video') return {k:'video', icon:'🎬', label:'影片', cls:'t-video'};
  if(mk === 'audio') return {k:'audio', icon:'🎵', label:'音訊', cls:'t-audio'};
  if(/^\d{1,2}\s*[-－]\s*\d{1,2}\b/.test(String((x && x.title) || ''))) return {k:'drill', icon:'🧮', label:'練習', cls:'t-drill'};
  return {k:'web', icon:'🎮', label:'互動', cls:'t-web'};
}
/* 偵測連續編號系列（例如 19-01 ~ 24-08）：同一分類多過 3 條「講數-題號」自動按講數分組，避免 56 張編號卡鋪滿成版。 */
function hubSplitSeries(list){
  const numbered = [], other = [];
  list.forEach(function(x){
    const m = /^(\d{1,2})\s*[-－]\s*(\d{1,2})(?:\s*(.*))?$/.exec(String(x.title || '').trim());
    if(m) numbered.push({it:x, lec:parseInt(m[1], 10), q:parseInt(m[2], 10), rest:String(m[3] || '').trim()});
    else other.push(x);
  });
  if(numbered.length < 4) return null;
  const map = {};
  numbered.forEach(function(o){
    if(!map[o.lec]) map[o.lec] = [];
    map[o.lec].push(o);
  });
  const lecs = Object.keys(map).map(Number).sort(function(a, b){ return a - b; }).map(function(lec){
    const arr = map[lec].slice().sort(function(a, b){
      if(a.q !== b.q) return a.q - b.q;
      return (b.rest ? 1 : 0) - (a.rest ? 1 : 0);
    });
    const allPure = arr.every(function(o){ return !o.rest; });
    return {lec:lec, items:arr.map(function(o){ return o.it; }), compact:allPure};
  });
  return {lecs:lecs, other:other};
}
function hubMakeCard(x, color, playlist, seenMap, compact){
  const card = document.createElement('div');
  card.className = 'hubCard' + (compact ? ' compact' : '');
  card.style.borderLeftColor = color;
  /* ⚠ 條 URL 由頭到尾唔會入 DOM：唔做 data-url、唔做 <a href>。
     撳落去嗰刻先由 state 攞返，所以佢喺畫面上係搵唔到條 link 嘅。 */
  const body = document.createElement('div'); body.className = 'hcBody';
  const t = document.createElement('span'); t.className = 'hcT'; t.textContent = x.title;
  body.appendChild(t);
  const meta = document.createElement('div'); meta.className = 'hcMeta';
  const tm = hubTypeMeta(x);
  if(!compact){
    const bd = document.createElement('span'); bd.className = 'hcBadge ' + tm.cls;
    bd.textContent = tm.icon + ' ' + tm.label;
    meta.appendChild(bd);
  }
  if(seenMap && seenMap[x.id]){
    const sn = document.createElement('span'); sn.className = 'hcSeen'; sn.textContent = '✓ 睇過';
    meta.appendChild(sn);
  }
  if(meta.children.length) body.appendChild(meta);
  card.appendChild(body);
  /* 🔊：佢六至七歲，撳錯咗入去先發現唔啱，比聽一次再揀差好多 */
  const spk = document.createElement('button');
  spk.type = 'button'; spk.className = 'hcSpk'; spk.textContent = '🔊';
  spk.setAttribute('aria-label', '讀出：' + x.title);
  spk.title = '讀出「' + x.title + '」';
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
  card.appendChild(spk);
  card.onclick = function(){ hubOpen(x, playlist); };
  return card;
}
function renderHubList(){
  const box = el('hubList'); if(!box) return;
  const guest = isGuest();
  /* 📖 聽故事擺喺所有科目之上。佢住喺另一個 div（stHubBox），
     所以唔會俾下面嗰句 box.innerHTML='' 抹走。
     ⚠ 個 module 住喺 AI 嗰個 IIFE 入面，呢度係另一個 IIFE，
        一定要行 window.——直接叫會 ReferenceError（地雷 6.2）。 */
  try{ if(typeof window.storyRenderKid === 'function') window.storyRenderKid(el('stHubBox')); }
  catch(e){ console.warn('storyRenderKid', e); }
  /* 📕 睇書擺喺聽故事同連結之間。同樣住喺另一個 div（bkHubBox），
     所以唔會俾下面嗰句 box.innerHTML='' 抹走；同樣住喺另一個 IIFE，一定要行 window.。 */
  try{ if(typeof window.bookRenderShelf === 'function') window.bookRenderShelf(); }
  catch(e){ console.warn('bookRenderShelf', e); }
  box.innerHTML = '';
  const items = hubItems(true);
  const intro = el('hubIntro');
  if(intro) intro.textContent = guest
    ? '爹哋放咗呢啲嘢俾你睇。撳一下就入去，撳 🔊 就讀個名俾你聽。'
    : '呢個係 Charlotte 訪客模式見到嘅版面。撳「⚙ 管理連結」加嘢。';
  if(!items.length){
    box.innerHTML = '<p class="hubEmpty">' + (guest
      ? '爹哋仲未放嘢入嚟。等佢放咗你就會見到。'
      : '仲未有連結。撳下面「⚙ 管理連結」加第一條。') + '</p>';
    return;
  }
  const seenMap = hubSeenMap();
  const recentList = items.filter(function(x){ return !!seenMap[x.id]; })
    .sort(function(a, b){ return (seenMap[b.id] || 0) - (seenMap[a.id] || 0); }).slice(0, 12);
  const videoList = items.filter(function(x){ return hvMediaKind(x.url) === 'video'; });

  /* 科目＋分類雙層彩色篩選掣（大粒好撳） */
  const fbar = document.createElement('div'); fbar.className = 'hubFilter';
  const r1 = document.createElement('div'); r1.className = 'hubChips';
  const addChip = function(host, lab, key, color, isCat){
    const b = document.createElement('button'); b.type = 'button';
    const active = isCat ? (hubViewCat === key) : (hubViewSubj === key);
    b.className = 'hubChip' + (isCat ? ' sub' : '') + (active ? ' on' : '');
    if(color) b.style.setProperty('--chip', color);
    b.textContent = lab;
    b.onclick = function(){
      if(isCat){ hubViewCat = (hubViewCat === key) ? '' : key; }
      else { hubViewSubj = (hubViewSubj === key && key !== '') ? '' : key; hubViewCat = ''; }
      renderHubList();
    };
    host.appendChild(b);
  };
  addChip(r1, '全部 ' + items.length, '', '', false);
  if(recentList.length) addChip(r1, '⭐ 最近睇過 ' + recentList.length, '__recent', '#d68a2e', false);
  if(videoList.length) addChip(r1, '🎬 影片 ' + videoList.length, '__video', '#c2255c', false);
  SUBJ.forEach(function(sj){
    const n = items.filter(function(x){ return x.subj === sj.k; }).length;
    if(n) addChip(r1, sj.name + ' ' + n, sj.k, sj.color, false);
  });
  fbar.appendChild(r1);

  /* 第二層分類篩選：揀咗單一科目且該科有 2 個或以上分類時彈出 */
  if(hubViewSubj && hubViewSubj !== '__recent' && hubViewSubj !== '__video'){
    const sjObj = subjOf(hubViewSubj);
    const mineS = items.filter(function(x){ return x.subj === hubViewSubj; });
    const catsS = [];
    mineS.forEach(function(x){ const c = x.cat || ''; if(catsS.indexOf(c) < 0) catsS.push(c); });
    if(catsS.length >= 2){
      const r2 = document.createElement('div'); r2.className = 'hubChips';
      addChip(r2, '全部分類', '', sjObj.color, true);
      catsS.forEach(function(c){
        const n = mineS.filter(function(x){ return (x.cat || '') === c; }).length;
        addChip(r2, (c || '其他') + ' ' + n, c || '__none', sjObj.color, true);
      });
      fbar.appendChild(r2);
    }
  }
  box.appendChild(fbar);

  /* 最近睇過視圖 */
  if(hubViewSubj === '__recent'){
    const sec = document.createElement('div'); sec.className = 'hubSec';
    const h = document.createElement('div'); h.className = 'hubSecT';
    h.innerHTML = '<span class="hubDot" style="background:#d68a2e"></span><span style="color:#d68a2e">⭐ 最近睇過</span>';
    sec.appendChild(h);
    const grid = document.createElement('div'); grid.className = 'hubCards';
    recentList.forEach(function(x){ grid.appendChild(hubMakeCard(x, subjOf(x.subj).color, recentList, seenMap, false)); });
    sec.appendChild(grid);
    box.appendChild(sec);
    return;
  }
  /* 影片專區視圖 */
  if(hubViewSubj === '__video'){
    const sec = document.createElement('div'); sec.className = 'hubSec';
    const h = document.createElement('div'); h.className = 'hubSecT';
    h.innerHTML = '<span class="hubDot" style="background:#c2255c"></span><span style="color:#c2255c">🎬 全部影片（可連播）</span>';
    sec.appendChild(h);
    const grid = document.createElement('div'); grid.className = 'hubCards';
    videoList.forEach(function(x){ grid.appendChild(hubMakeCard(x, '#c2255c', videoList, seenMap, false)); });
    sec.appendChild(grid);
    box.appendChild(sec);
    return;
  }

  SUBJ.forEach(function(sj){
    if(hubViewSubj && hubViewSubj !== sj.k) return;
    const mine = items.filter(function(x){ return x.subj === sj.k; });
    if(!mine.length) return;
    const sec = document.createElement('div'); sec.className = 'hubSec';
    const h = document.createElement('div'); h.className = 'hubSecT';
    h.innerHTML = '<span class="hubDot" style="background:' + sj.color + '"></span>' +
                  '<span style="color:' + sj.color + '">' + sj.name + '</span>';
    sec.appendChild(h);
    const cats = [];
    mine.forEach(function(x){ if(cats.indexOf(x.cat || '') < 0) cats.push(x.cat || ''); });
    cats.forEach(function(c){
      if(hubViewCat && ((hubViewCat === '__none' ? '' : hubViewCat) !== c)) return;
      const list = mine.filter(function(x){ return (x.cat || '') === c; });
      if(c){
        const ct = document.createElement('div'); ct.className = 'hubCat';
        ct.textContent = c + '（' + list.length + '）';
        sec.appendChild(ct);
      }
      /* 檢查係咪連續講數編號系列（如 學而思 19-01 ~ 24-08） */
      const series = hubSplitSeries(list);
      if(series){
        if(series.other.length){
          const g0 = document.createElement('div'); g0.className = 'hubCards';
          series.other.forEach(function(x){ g0.appendChild(hubMakeCard(x, sj.color, series.other, seenMap, false)); });
          sec.appendChild(g0);
        }
        series.lecs.forEach(function(lg){
          const gKey = sj.k + '|' + c + '|L' + lg.lec;
          const det = document.createElement('details'); det.className = 'hubGrp';
          det.open = hubOpenGrps.has(gKey);
          det.addEventListener('toggle', function(){
            if(det.open) hubOpenGrps.add(gKey); else hubOpenGrps.delete(gKey);
          });
          const doneN = lg.items.filter(function(x){ return !!seenMap[x.id]; }).length;
          const sm = document.createElement('summary');
          sm.innerHTML = '<span>📘 第 ' + lg.lec + ' 講</span>' +
            (doneN ? '<span class="hubGrpDone">✓ 睇過 ' + doneN + '/' + lg.items.length + '</span>' : '') +
            '<span class="hubGrpCnt">' + lg.items.length + ' 題</span>';
          det.appendChild(sm);
          const gb = document.createElement('div'); gb.className = 'hubGrpBody';
          const grid = document.createElement('div');
          grid.className = 'hubCards' + (lg.compact ? ' compact' : '');
          lg.items.forEach(function(x){ grid.appendChild(hubMakeCard(x, sj.color, lg.items, seenMap, lg.compact)); });
          gb.appendChild(grid);
          det.appendChild(gb);
          sec.appendChild(det);
        });
        return;
      }
      /* 非編號長分類（多過 12 項）：首屏先出 12 張，一撳展開全部 */
      const cKey = sj.k + '|' + c;
      const lim = (!hubViewCat && !hubExpandCats.has(cKey) && list.length > 12) ? 12 : list.length;
      const grid = document.createElement('div'); grid.className = 'hubCards';
      list.slice(0, lim).forEach(function(x){ grid.appendChild(hubMakeCard(x, sj.color, list, seenMap, false)); });
      sec.appendChild(grid);
      if(list.length > lim){
        const mb = document.createElement('button'); mb.type = 'button'; mb.className = 'hubMoreBtn';
        mb.textContent = '▾ 顯示全部 ' + list.length + ' 項（仲有 ' + (list.length - lim) + ' 項）';
        mb.onclick = function(){ hubExpandCats.add(cKey); renderHubList(); };
        sec.appendChild(mb);
      }
    });
    box.appendChild(sec);
  });
}

/* ================= 爹哋嗰張管理表 ================= */
/* 拖拉排序。用 Pointer Events：iPad 同滑鼠一套 code。
   ⚠ 一定要限住由粒 ⠿ 起手——成行都可以拖嘅話，佢想 select 個 input 入面啲字
   都會變咗拖行，改嘢就改唔到。 */
let hubDrag = null;
function hubBindDrag(box){
  box.querySelectorAll('.hrGrip').forEach(function(g){
    g.addEventListener('pointerdown', function(e){
      const row = g.closest('.hubRow'); if(!row) return;
      hubDrag = {id:row.dataset.id, row:row, y:e.clientY, moved:false};
      row.classList.add('dragging');
      try{ g.setPointerCapture(e.pointerId); }catch(err){}
      e.preventDefault();
    });
    g.addEventListener('pointermove', function(e){
      if(!hubDrag) return;
      if(Math.abs(e.clientY - hubDrag.y) < 6) return;
      hubDrag.moved = true;
      /* 淨係喺同一段（出街／池／封存）入面搬——跨段拖嘅話人會以為
         順手改咗狀態，但佢冇撳過嗰粒狀態掣。 */
      const sec = hubDrag.row.closest('.hubStSec'); if(!sec) return;
      const rows = [].slice.call(sec.querySelectorAll('.hubRow'));
      let tgt = null, after = false;
      rows.forEach(function(r){
        if(r === hubDrag.row) return;
        const b = r.getBoundingClientRect();
        if(e.clientY >= b.top && e.clientY <= b.bottom){
          tgt = r; after = (e.clientY > b.top + b.height/2);
        }
      });
      if(!tgt) return;
      if(hubMove(hubDrag.id, tgt.dataset.id, after)){
        hubDrag.y = e.clientY;
        save(); renderHubRows();
        /* 重畫之後原本嗰個 DOM 節點冇咗，要接返新嗰個，唔係跟住嗰下就斷。 */
        const nr = document.querySelector('.hubRow[data-id="' + hubDrag.id + '"]');
        if(nr){ hubDrag.row = nr; nr.classList.add('dragging'); }
      }
    });
    const stop = function(){
      if(!hubDrag) return;
      try{ hubDrag.row.classList.remove('dragging'); }catch(err){}
      const moved = hubDrag.moved;
      hubDrag = null;
      if(moved) renderHubRows();
    };
    g.addEventListener('pointerup', stop);
    g.addEventListener('pointercancel', stop);
  });
}
/* ⬇ 匯出連結設定：出返一份**同 Charlotte 見到嘅次序一模一樣**嘅清單。
   次序本身就係設定嘅一部分——冇咗次序，份檔就講唔到「邊個擺上面」。 */
function hubExportMd(){
  ensureHub();
  const all = hubItems(false);
  const L = ['# 學習連結設定　' + fmtDate(new Date()), '',
             '共 ' + all.length + ' 條。下面嘅上下次序，就係 Charlotte 版面上見到嘅次序。', ''];
  HUB_ST.forEach(function(st){
    const ord = hubOrdered(st.k);
    L.push('---', '', '## ' + st.name + '（' + st.note + '）　' + ord.length + ' 條', '');
    if(!ord.length){ L.push('（冇）', ''); return; }
    let ls = '', lc = null;
    ord.forEach(function(o){
      if(o.subj.k !== ls){ L.push('### ' + o.subj.name); ls = o.subj.k; lc = null; }
      if(o.cat !== lc){ L.push('', '**' + (o.cat || '（冇分類）') + '**'); lc = o.cat; }
      const bad = urlProblem(o.it.url);
      L.push('- ' + (o.it.title || '（冇標題）') +
             '　<' + (o.it.url || '（冇網址）') + '>' +
             (bad ? ('　⚠ ' + bad) : ''));
    });
    L.push('');
  });
  return L.join('\n');
}

/* ⬆ 解析連結設定 (.md)：同時兼容主 App 格式（### 科目 / **分類** / - 標題 <url>）
   與分享站格式（- [科目 / 分類] 標題 <url>），並逐行檢查語法錯誤與提醒。 */
function hubSubjKeyOf(name){
  const t = String(name || '').trim();
  const tl = t.toLowerCase();
  for(let i = 0; i < SUBJ.length; i++){
    if(SUBJ[i].name === t || SUBJ[i].k === tl) return SUBJ[i].k;
  }
  return '';
}
function hubParseMd(rawText){
  const text = String(rawText == null ? '' : rawText).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  const items = [], errors = [], warnings = [];
  const seenUrls = new Map();
  let st = '', subj = '', cat = '';
  let secExpected = null, secActual = 0, secLine = 0, secTitle = '';
  let fmtA = 0, fmtB = 0;

  const finishSec = function(){
    if(secExpected != null && secActual !== secExpected){
      warnings.push({
        line: secLine,
        msg: '區塊「' + secTitle + '」標題寫住 ' + secExpected + ' 條，實際解析到 ' + secActual + ' 條有效連結',
        raw: secTitle
      });
    }
    secExpected = null; secActual = 0; secLine = 0; secTitle = '';
  };

  for(let idx = 0; idx < lines.length; idx++){
    const ln = idx + 1;
    const rawLine = lines[idx];
    const s = rawLine.trim();
    if(!s) continue;
    if(/^#\s+/.test(s)) continue;
    if(/^---+$/.test(s)) continue;
    if(/^共\s*\d+\s*條/.test(s)) continue;
    if(s === '（冇）' || s === '(冇)') continue;

    if(/^##\s+/.test(s)){
      finishSec();
      const h = s.replace(/^##\s+/, '').trim();
      if(/出咗街|出街|\blive\b/i.test(h)) st = 'live';
      else if(/池|\bpool\b/i.test(h)) st = 'pool';
      else if(/封存|\barch\b/i.test(h)) st = 'arch';
      else {
        errors.push({line: ln, msg: '無法識別狀態區塊標題（應包含「出咗街／出街」、「池」或「封存」）', raw: s});
        st = '';
      }
      subj = ''; cat = '';
      const cm = h.match(/(\d+)\s*條/);
      secExpected = cm ? parseInt(cm[1], 10) : null;
      secActual = 0; secLine = ln; secTitle = h;
      continue;
    }

    if(/^###\s+/.test(s)){
      const sn = s.replace(/^###\s+/, '').trim();
      const sk = hubSubjKeyOf(sn);
      if(!sk){
        warnings.push({line: ln, msg: '科目「' + sn + '」唔喺預設五科（中文／英文／數學／科學／其他）內，已暫歸入「其他」', raw: s});
        subj = 'other';
      }else{
        subj = sk;
      }
      cat = '';
      continue;
    }

    if(/^\*\*/.test(s)){
      const cm = /^\*\*(.+?)\*\*$/.exec(s);
      if(!cm){
        errors.push({line: ln, msg: '分類標題語法錯誤（開頭有 ** 但缺少結尾 **，或入面係空嘅）', raw: s});
        continue;
      }
      const cv = cm[1].trim();
      cat = (cv === '（冇分類）' || cv === '(冇分類)') ? '' : cv;
      continue;
    }

    if(/^-\s+/.test(s)){
      const body = s.slice(2).trim();
      const lt = body.indexOf('<');
      const gt = body.lastIndexOf('>');
      if(lt < 0 || gt < 0 || gt <= lt){
        errors.push({line: ln, msg: '清單項目缺少用 < > 包住嘅網址，或角括號 < > 唔配對', raw: s});
        continue;
      }
      const tail = body.slice(gt + 1).trim();
      if(tail && tail.indexOf('⚠') !== 0){
        errors.push({line: ln, msg: '網址結尾 > 後面有多餘文字「' + tail.slice(0, 30) + '」（請檢查角括號位置）', raw: s});
        continue;
      }
      const url = body.slice(lt + 1, gt).trim();
      if(url.indexOf('<') >= 0 || url.indexOf('>') >= 0){
        errors.push({line: ln, msg: '網址入面出現多餘嘅 < 或 > 符號', raw: s});
        continue;
      }
      const badUrl = urlProblem(url);
      if(badUrl){
        errors.push({line: ln, msg: '網址無效：' + badUrl, raw: s});
        continue;
      }

      const left = body.slice(0, lt).trim().replace(/[\u3000\s]+$/g, '');
      let itemSubj = '', itemCat = '', title = '';
      if(left.charAt(0) === '['){
        const rb = left.indexOf(']');
        if(rb < 0){
          errors.push({line: ln, msg: '開頭方括號 [ 缺少配對嘅 ]', raw: s});
          continue;
        }
        fmtB++;
        const sc = left.slice(1, rb).trim();
        title = left.slice(rb + 1).trim();
        const slash = sc.indexOf('/');
        const subjRaw = (slash >= 0 ? sc.slice(0, slash) : sc).trim();
        const catRaw = (slash >= 0 ? sc.slice(slash + 1) : '').trim();
        const sk = hubSubjKeyOf(subjRaw);
        if(!sk){
          warnings.push({line: ln, msg: '科目「' + subjRaw + '」唔喺預設五科內，已暫歸入「其他」', raw: s});
          itemSubj = 'other';
        }else{
          itemSubj = sk;
        }
        itemCat = (catRaw === '（冇分類）' || catRaw === '(冇分類)') ? '' : catRaw;
      }else{
        fmtA++;
        title = left;
        if(!subj){
          warnings.push({line: ln, msg: '未指定「### 科目」便出現連結，已暫歸入「其他」', raw: s});
          itemSubj = 'other';
        }else{
          itemSubj = subj;
        }
        itemCat = cat;
      }

      if(!title || title === '（冇標題）' || title === '(冇標題)'){
        errors.push({line: ln, msg: '缺少標題（標題唔可以空白）', raw: s});
        continue;
      }
      let itemSt = st;
      if(!itemSt){
        warnings.push({line: ln, msg: '未喺「## ▶ 出咗街／⏸ 池／📦 封存」區塊內，已預設歸入「▶ 出咗街」', raw: s});
        itemSt = 'live';
      }
      if(seenUrls.has(url)){
        warnings.push({line: ln, msg: '檔案內出現重複網址（同第 ' + seenUrls.get(url) + ' 行相同），已自動略過重複項', raw: s});
        continue;
      }
      seenUrls.set(url, ln);
      items.push({subj: itemSubj, cat: itemCat, title: title, url: url, st: itemSt, line: ln});
      secActual++;
      continue;
    }

    errors.push({line: ln, msg: '無法識別呢一行嘅語法（清單項目請用「- 標題 <網址>」，分類請用「**分類**」）', raw: s});
  }
  finishSec();

  if(!items.length && !errors.length){
    errors.push({line: 0, msg: '檔案入面搵唔到任何連結（請確認係學習角或分享站匯出嘅 .md 檔）', raw: ''});
  }
  const fmt = (fmtA && fmtB) ? '混合格式（學習角＋分享站）' : (fmtB ? '分享站格式' : '學習角格式');
  return {items: items, errors: errors, warnings: warnings, fmt: fmt};
}

let hubImpPending = null;
function hubImpSelectedMode(){
  const r = document.querySelector('input[name="hubImpMode"]:checked');
  return (r && r.value === 'merge') ? 'merge' : 'replace';
}
function hubImpReportText(p){
  const out = ['# 學習角匯入檢查報告', '檔案：' + (p.fileName || ''), '偵測格式：' + p.res.fmt,
               '有效連結：' + p.res.items.length + ' 條　｜　格式錯誤：' + p.res.errors.length + ' 個　｜　提醒：' + p.res.warnings.length + ' 個', ''];
  if(p.res.errors.length){
    out.push('## ❌ 格式錯誤（以下行數未能匯入）');
    p.res.errors.forEach(function(e){ out.push('- 第 ' + e.line + ' 行：' + e.msg + (e.raw ? ('\n  原文：' + e.raw) : '')); });
    out.push('');
  }
  if(p.res.warnings.length){
    out.push('## ⚠ 提醒');
    p.res.warnings.forEach(function(w){ out.push('- 第 ' + w.line + ' 行：' + w.msg + (w.raw ? ('\n  原文：' + w.raw) : '')); });
  }
  return out.join('\n');
}
function hubImpRenderPreview(){
  const p = hubImpPending; if(!p) return;
  const res = p.res;
  const stBox = el('hubImpStatus'), iWrap = el('hubImpIssuesWrap'), iList = el('hubImpIssues');
  const iTitle = el('hubImpIssuesTitle'), sumBox = el('hubImpSummary'), goBtn = el('hubImpGo');
  el('hubImpFileInfo').textContent = '已揀檔案：' + p.fileName + '　·　偵測格式：' + res.fmt;

  if(res.errors.length){
    stBox.style.cssText = 'padding:10px 12px;border-radius:9px;margin:8px 0;font-size:13.5px;line-height:1.6;background:#fdf3f3;border:1px solid #f0c4c4;color:var(--overdue)';
    stBox.innerHTML = '<b>❌ 偵測到 ' + res.errors.length + ' 個語法／格式錯誤</b>（相關行數未能解析），另成功解析 <b>' + res.items.length + '</b> 條有效連結' +
                      (res.warnings.length ? ('，並有 <b>' + res.warnings.length + '</b> 個提醒') : '') + '。';
  }else if(res.warnings.length){
    stBox.style.cssText = 'padding:10px 12px;border-radius:9px;margin:8px 0;font-size:13.5px;line-height:1.6;background:#fffbf2;border:1px solid #f0dcb8;color:#9b5b10';
    stBox.innerHTML = '<b>⚠ 語法檢查通過（0 個錯誤），但有 ' + res.warnings.length + ' 個提醒</b>：共解析到 <b>' + res.items.length + '</b> 條有效連結，請先核對下面提醒。';
  }else{
    stBox.style.cssText = 'padding:10px 12px;border-radius:9px;margin:8px 0;font-size:13.5px;line-height:1.6;background:var(--accent-soft);border:1px solid #b8dccb;color:var(--accent)';
    stBox.innerHTML = '<b>✅ 語法檢查完全通過（0 個錯誤、0 個提醒）</b>：共解析到 <b>' + res.items.length + '</b> 條有效連結。';
  }

  if(res.errors.length || res.warnings.length){
    iWrap.style.display = '';
    iTitle.textContent = '檢查詳情（❌ 錯誤 ' + res.errors.length + ' · ⚠ 提醒 ' + res.warnings.length + '）';
    const htmlRows = [];
    res.errors.forEach(function(e){
      htmlRows.push('<div style="margin:0 0 6px;color:var(--overdue)"><b>❌ ' + (e.line ? ('第 ' + e.line + ' 行：') : '') + '</b>' + esc(e.msg) +
                    (e.raw ? ('<div style="color:var(--muted);font-family:ui-monospace,monospace;font-size:11.5px;word-break:break-all">' + esc(e.raw.slice(0, 140)) + '</div>') : '') + '</div>');
    });
    res.warnings.forEach(function(w){
      htmlRows.push('<div style="margin:0 0 6px;color:#9b5b10"><b>⚠ ' + (w.line ? ('第 ' + w.line + ' 行：') : '') + '</b>' + esc(w.msg) +
                    (w.raw ? ('<div style="color:var(--muted);font-family:ui-monospace,monospace;font-size:11.5px;word-break:break-all">' + esc(w.raw.slice(0, 140)) + '</div>') : '') + '</div>');
    });
    iList.innerHTML = htmlRows.join('');
  }else{
    iWrap.style.display = 'none';
    iList.innerHTML = '';
  }

  const cur = hubItems(false);
  const curByUrl = new Map();
  cur.forEach(function(x){ if(x && x.url) curByUrl.set(x.url.trim(), x); });
  const mode = hubImpSelectedMode();
  let cLive = 0, cPool = 0, cArch = 0, nAdd = 0, nMeta = 0, nSt = 0, nSame = 0;
  const impUrls = new Set();
  res.items.forEach(function(x){
    impUrls.add(x.url);
    if(x.st === 'live') cLive++; else if(x.st === 'pool') cPool++; else cArch++;
    const old = curByUrl.get(x.url);
    if(!old){ nAdd++; }
    else{
      const metaDiff = (old.subj !== x.subj || old.cat !== x.cat || old.title !== x.title);
      const stDiff = (old.st !== x.st);
      if(metaDiff) nMeta++;
      if(stDiff) nSt++;
      if(!metaDiff && !stDiff) nSame++;
    }
  });
  const nRemove = cur.filter(function(x){ return x && x.url && !impUrls.has(x.url.trim()); }).length;

  if(mode === 'replace'){
    sumBox.innerHTML =
      '<b>套用後狀態分佈：</b>▶ 出咗街 <b>' + cLive + '</b> 條 · ⏸ 池 <b>' + cPool + '</b> 條 · 📦 封存 <b>' + cArch + '</b> 條（共 <b>' + res.items.length + '</b> 條）<br>' +
      '<b>對比現有 ' + cur.length + ' 條：</b>新增 <b>' + nAdd + '</b> 條 · 更新科目／分類／標題 <b>' + nMeta + '</b> 條 · 變動狀態 <b>' + nSt + '</b> 條 · 移除 <b>' + nRemove + '</b> 條（未變 ' + nSame + ' 條）';
  }else{
    sumBox.innerHTML =
      '<b>合併模式預覽：</b>現有 <b>' + cur.length + '</b> 條全部原封不動，只補入 <b>' + nAdd + '</b> 條新網址（跳過 ' + (res.items.length - nAdd) + ' 條已有網址），完成後共 <b>' + (cur.length + nAdd) + '</b> 條。';
  }

  goBtn.disabled = !res.items.length;
  goBtn.textContent = res.errors.length
    ? ('⚠ 略過錯誤行，匯入 ' + res.items.length + ' 條有效連結')
    : ('✓ 確認匯入（' + (mode === 'replace' ? res.items.length : nAdd) + ' 條）');
}
function hubDownloadMd(md, fname){
  const blob = new Blob([md], {type:'text/markdown;charset=utf-8'});
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = u; a.download = fname;
  document.body.appendChild(a); a.click();
  setTimeout(function(){ try{ a.remove(); URL.revokeObjectURL(u); }catch(e){} }, 4000);
}
async function hubImpApply(){
  if(isGuest() || !hubImpPending) return;
  const res = hubImpPending.res;
  if(!res.items.length) return;
  const mode = hubImpSelectedMode();
  if(res.errors.length){
    const ok = await confirmBox('檔案入面有 ' + res.errors.length + ' 個語法錯誤行會被略過，只匯入其餘 ' + res.items.length + ' 條有效連結。\n確定繼續？');
    if(!ok) return;
  }
  ensureHub();
  if(el('hubImpBackup') && el('hubImpBackup').checked && state.hub.items.length){
    try{ hubDownloadMd(hubExportMd(), '學習連結_匯入前備份_' + fmtDate(new Date()) + '.md'); }catch(e){}
  }
  const cur = state.hub.items;
  const curByUrl = new Map();
  cur.forEach(function(x){ if(x && x.url) curByUrl.set(x.url.trim(), x); });
  if(mode === 'replace'){
    state.hub.items = res.items.map(function(x){
      const old = curByUrl.get(x.url);
      return {
        id: (old && old.id) ? old.id : uid(),
        subj: x.subj, cat: x.cat, title: x.title, url: x.url,
        st: x.st, on: (x.st === 'live')
      };
    });
  }else{
    let added = 0;
    res.items.forEach(function(x){
      if(curByUrl.has(x.url)) return;
      state.hub.items.push({id: uid(), subj: x.subj, cat: x.cat, title: x.title, url: x.url, st: x.st, on: (x.st === 'live')});
      curByUrl.set(x.url, true);
      added++;
    });
    if(!added){ toast('檔案入面所有網址都已經喺度，冇新項目要加'); hide('hubImportModal'); hubImpPending = null; return; }
  }
  const as = admState('hub'); as.q = ''; as.subj = ''; as.open = '';
  save();
  hide('hubImportModal');
  hubImpPending = null;
  renderHubRows();
  renderHubList();
  toast('✅ 已匯入連結設定（共 ' + state.hub.items.length + ' 條，唔啱可以 Ctrl+Z 復原）');
}
function renderHubRows(){
  const box = el('hubRows'); if(!box) return;
  box.innerHTML = '';
  const list = hubItems(false);
  const dl = el('hubCatList');
  if(dl){
    const cats = [];
    list.forEach(function(x){ if(x.cat && cats.indexOf(x.cat) < 0) cats.push(x.cat); });
    dl.innerHTML = cats.map(c => '<option value="' + esc(c) + '">').join('');
  }
  if(!list.length){
    box.innerHTML = '<p class="subnote">一條都未有。撳下面「＋ 加一條」。</p>';
  }
  /* 26a：平時一條一行，撳先打開（一次一條）；頂頭搵字 ＋ 科目 chip；科目／分類摺得埋。 */
  const K = 'hub', AS = admState(K), filt = admFiltering(K);
  const hit = function(x){ return admMatch(K, x.subj, [x.title, x.cat, x.url, subjOf(x.subj).name]); };
  /* ⚠ 呢張表以前係一條平鋪嘅清單，同 Charlotte 見到嗰個「科目 → 分類 → 卡」
     完全對唔上。粒 ↑↓ 郁嘅係全域 array，但爹哋喺呢張表上面睇唔出嗰下郁會令
     Charlotte 嗰邊變成點——所以佢話「↑↓ 對 visual 版面冇咩幫助」。
     而家張表**用返一模一樣嘅次序同分組**，拖邊度就係邊度。 */
  const mkRow = function(x, ord, oi){
    const bad = urlProblem(x.url);
    const row = document.createElement('div');
    row.className = 'hubRow' + (x.st !== 'live' ? ' off' : '');
    row.dataset.id = x.id;

    /* 篩選緊冇得拖：淨係見到一部分，拖落去嗰個位喺成張表度未必係你以為嗰度。 */
    if(!filt){
      const grip = document.createElement('span');
      grip.className = 'hrGrip'; grip.textContent = '⠿';
      grip.title = '拖我上下移動';
      row.appendChild(grip);
    }

    const sel = document.createElement('select');
    sel.innerHTML = SUBJ.map(sj => '<option value="' + sj.k + '"' +
                     (sj.k === x.subj ? ' selected' : '') + '>' + sj.name + '</option>').join('');
    sel.onchange = () => { const cur = hubLive(x.id); if(!cur) return; cur.subj = sel.value; hubUnfold(cur); save(); renderHubRows(); };
    row.appendChild(sel);

    const cat = document.createElement('input');
    cat.type = 'text'; cat.value = x.cat; cat.placeholder = '分類（例如 加減數）';
    cat.setAttribute('list', 'hubCatList');
    cat.style.cssText = 'flex:0 1 150px;min-width:0';
    cat.onchange = () => { const cur = hubLive(x.id); if(!cur) return; cur.cat = cat.value.trim(); hubUnfold(cur); save(); renderHubRows(); };
    row.appendChild(cat);

    const ttl = document.createElement('input');
    ttl.type = 'text'; ttl.value = x.title; ttl.placeholder = 'Charlotte 見到嘅標題';
    ttl.style.cssText = 'flex:1 1 190px;min-width:0';
    ttl.onchange = () => { const cur = hubLive(x.id); if(!cur) return; cur.title = ttl.value.trim(); save(); renderHubRows(); };
    row.appendChild(ttl);

    const url = document.createElement('input');
    url.type = 'text'; url.value = x.url; url.placeholder = 'https://wcheung1.github.io/homework-hub/…';
    url.className = 'hrUrl';
    if(bad) url.style.borderColor = 'var(--overdue)';
    url.onchange = () => { const cur = hubLive(x.id); if(!cur) return; cur.url = url.value.trim(); save(); renderHubRows(); };
    row.appendChild(url);

    const ops = document.createElement('div'); ops.className = 'hrOps';
    /* 三個狀態明擺出嚟，唔用一粒 toggle——toggle 表達唔到三個狀態，
       而且人要撳兩次先知自己去咗邊。 */
    HUB_ST.forEach(function(st){
      const b = document.createElement('button');
      b.className = 'btn hrSt' + (x.st === st.k ? ' on' : '');
      b.textContent = st.name; b.title = st.note;
      b.onclick = () => { const cur = hubLive(x.id); if(!cur) return; hubSetSt(cur, st.k); hubUnfold(cur); save(); renderHubRows(); };
      ops.appendChild(b);
    });
    const up = document.createElement('button'); up.className = 'btn'; up.textContent = '↑';
    up.title = '同上面嗰條調位';
    up.disabled = filt || oi === 0;
    up.onclick = () => { hubMove(x.id, ord[oi-1].it.id, false); save(); renderHubRows(); };
    ops.appendChild(up);
    const dn = document.createElement('button'); dn.className = 'btn'; dn.textContent = '↓';
    dn.title = '同下面嗰條調位';
    dn.disabled = filt || oi === ord.length - 1;
    dn.onclick = () => { hubMove(x.id, ord[oi+1].it.id, true); save(); renderHubRows(); };
    ops.appendChild(dn);
    const del = document.createElement('button'); del.className = 'btn danger'; del.textContent = '✕';
    del.title = '刪走（撳錯咗 Ctrl+Z 返到嚟）';
    del.onclick = async () => {
      if(await confirmBox('刪走「' + (x.title || x.url) + '」？\n'
                          + '（唔想見到但想留返，撳「📦 封存」好過刪。撳錯咗可以 Ctrl+Z）')){
        const a = state.hub.items;
        const fi = a.findIndex(y => y.id === x.id);
        if(fi >= 0) a.splice(fi, 1);
        save(); renderHubRows();
      }
    };
    ops.appendChild(del);
    row.appendChild(ops);

    if(bad){ const p = document.createElement('p'); p.className = 'hrBad';
             p.textContent = '⚠ ' + bad; row.appendChild(p); }
    else if(x.url && !hvMediaKind(x.url) && !sameOriginAsApp(x.url)){
      const p = document.createElement('p'); p.className = 'hrBad';
      p.textContent = '⚠ 呢條唔係同一個網站，框入面「上一頁」會用唔到。';
      row.appendChild(p);
    }
    return row;
  };

  let found = 0;
  HUB_ST.forEach(function(st){
    const ord = hubOrdered(st.k);                 /* ↑↓ 要同成張表嘅隔籬換，所以用晒成段 */
    const shown = ord.filter(function(o){ return hit(o.it); });
    found += shown.length;
    const sec = document.createElement('details');
    sec.className = 'hubStSec'; sec.dataset.st = st.k;
    /* 打開收埋逐部機記住：舊版每次重畫（改一個字都係）都變返預設，打開咗「封存」改完嘢又閂返。
       搵緊字：有嘢嗰段自己打開、冇嘢嗰段收埋，唔記落去。 */
    const skey = 'hub|sec|' + st.k;
    sec.open = filt ? shown.length > 0
                    : !admFolded(skey, st.k === 'arch' || (st.k === 'pool' && !ord.length));
    const sm = document.createElement('summary');
    sm.innerHTML = '<b>' + st.name + '</b>　<span class="subnote">' + st.note +
                   '　·　' + (filt ? '搵到 ' + shown.length + ' / ' : '') + ord.length + ' 條</span>';
    sm.addEventListener('click', function(){ if(!admFiltering(K)) admSetFold(skey, sec.open); });
    sec.appendChild(sm);
    if(!ord.length){
      const p = document.createElement('p'); p.className = 'subnote';
      p.textContent = '（呢度冇嘢）';
      sec.appendChild(p);
    }
    let lastSubj = '', lastCat = null, subjF = false, catF = false;
    ord.forEach(function(o, oi){
      if(!hit(o.it)) return;
      /* 分組標題：同 Charlotte 見到嗰個一模一樣，佢先知拖完會變成點 */
      if(o.subj.k !== lastSubj){
        const h = document.createElement('div'); h.className = 'hubMgSubj';
        h.innerHTML = '<span class="hubDot" style="background:' + o.subj.color + '"></span>' +
                      '<span style="color:' + o.subj.color + '">' + o.subj.name + '</span>';
        subjF = admFoldHead(h, K, 'hub|' + st.k + '|' + o.subj.k,
                            shown.filter(function(y){ return y.subj.k === o.subj.k; }).length, renderHubRows);
        sec.appendChild(h); lastSubj = o.subj.k; lastCat = null; catF = false;
      }
      if(subjF) return;
      if(o.cat !== lastCat){
        const c = document.createElement('div'); c.className = 'hubMgCat';
        c.textContent = o.cat || '（冇分類）';
        catF = admFoldHead(c, K, 'hub|' + st.k + '|' + o.subj.k + '|' + o.cat,
                           shown.filter(function(y){ return y.subj.k === o.subj.k && y.cat === o.cat; }).length, renderHubRows);
        sec.appendChild(c); lastCat = o.cat;
      }
      if(catF) return;
      const x = o.it;
      if(AS.open === x.id){ sec.appendChild(admShut(K, mkRow(x, ord, oi), renderHubRows)); return; }
      /* 摘要行：網址淨係出 homework-hub/ 之後嗰截，分得開邊條就夠 */
      sec.appendChild(admCompact(K, {cls:'hubRow' + (x.st !== 'live' ? ' off' : ''), id:x.id, grip:'hrGrip',
        title:x.title, sub:(String(x.url || '').replace(/^https?:\/\/[^\/]+\/[^\/]*\/?/, '') || x.url || '冇網址'),
        warn:(urlProblem(x.url) ? '網址有問題' : '')}, renderHubRows));   /* 全句好長，打開先睇 */
    });
    box.appendChild(sec);
  });
  if(filt && list.length && !found){
    const p = document.createElement('p'); p.className = 'subnote';
    p.textContent = '搵唔到。撳上面「✕ 清除」睇返晒。';
    box.appendChild(p);
  }
  admBar(K, box, SUBJ.map(function(sj){
    return {k:sj.k, name:sj.name, color:sj.color, n:list.filter(function(x){ return x.subj === sj.k; }).length};
  }).filter(function(sj){ return sj.n; }), renderHubRows, '連結', found);
  hubBindDrag(box);
}

/* ================= 睇緊嘢嗰個框 ================= */
let hvStack = [];        /* 我哋自己記住行過邊幾條 URL，唔靠 iframe 個 history */
let hvBase = '';         /* 準許嘅範圍 */
let hvSameOrigin = true; /* 望唔望到入面，第一次載入之後就知 */
let hvTimer = null;      /* 「等到而家都乜都冇」嗰個計時 */
let hvPoll  = null;      /* 開住個框期間一路查：框入面而家去咗邊 */
let hvLast  = '';        /* 對上一次確認到嘅位置，用嚟認出「佢撳咗入去第二頁」 */
let hvWant  = '';        /* 而家想去嗰條，防止慢咗嘅navigate 蓋過新嘅 */
const HV_WAIT_MS = 20000;

function hvMsg(html){
  const m = el('hvMsg'); if(!m) return;
  if(!html){ m.classList.remove('show'); m.innerHTML = ''; return; }
  m.innerHTML = html; m.classList.add('show');
}
function hvSyncBtns(){
  const b = el('hvBack'); if(!b) return;
  b.disabled = !(hvSameOrigin && hvStack.length > 1);
  b.title = b.disabled
    ? (hvSameOrigin ? '而家已經係第一頁' : '呢個網站唔准我望入去，所以行唔到上一頁。可以撳「⌂ 返去開頭」。')
    : '返去框入面上一頁';
}
/* 框入面而家去到邊？去到就回傳條 URL，未去到就回傳空字串。
   同 origin 先望得入去；望唔到就記低（hvSameOrigin=false），之後淨係靠 load event。 */
function hvWhere(){
  const fr = el('hvFrame'); if(!fr) return '';
  let href = '', ready = '';
  try{
    href  = (fr.contentWindow && fr.contentWindow.location.href) || '';
    ready = (fr.contentDocument && fr.contentDocument.readyState) || '';
  }catch(e){ hvSameOrigin = false; return ''; }
  if(!href || href.indexOf('about:') === 0) return '';
  if(ready !== 'interactive' && ready !== 'complete') return '';
  return href;
}
function hvGo(u){
  const fr = el('hvFrame'); if(!fr) return;
  clearTimeout(hvTimer);
  hvMsg('');
  hvLast = '';
  hvWant = u;
  /* ⚠️ 舊 bug（就係你影相俾我睇嗰個）：呢度以前寫
        fr.contentWindow.location.replace(u)
     覺得咁樣唔會谷大 iframe 自己個 history，幾靚。實際喺 iPad 上面，
     個框由頭到尾冇 navigate 過，一直停喺 about:blank（所以係一片白），
     跟住下面個計時器夠鐘就報「載入唔到」——但條 link 根本冇問題。
     教訓：iframe 導航就用返最悶嗰招 fr.src，佢喺乜嘢瀏覽器都行。
     谷大 iframe 個 history 完全冇所謂，因為「上一頁」係用我哋自己嗰個
     hvStack，由頭到尾都冇掂過 iframe 嘅 history。
     先落 about:blank 再落真嘢：唔係嘅話撳「再試一次」set 返同一條 src，
     瀏覽器會當佢冇變過，唔會重新載入。 */
  try{ fr.src = 'about:blank'; }catch(e){}
  setTimeout(function(){
    if(hvWant !== u) return;                 /* 期間佢已經撳咗去第二度 */
    try{ fr.src = u; }catch(e){}
  }, 30);
  /* 等到而家都仲係乜都冇，先至出聲。
     ⚠️ 出聲之前一定要再 check 一次：個框可能其實已經去到，
     只係某個圖片／CDN 未載完所以 load event 未到。嗰陣出「載入唔到」，
     就係一塊唔透明嘅嘢冚住一版正常嘅內容兼夾講咗大話。 */
  hvTimer = setTimeout(function(){
    if(hvWhere()) return;
    hvMsg('😕 呢一課載入唔到。可能係網絡慢咗，或者條 link 搬咗位。' +
          '<button type="button" id="hvRetry">↻ 再試一次</button>');
    const r = el('hvRetry'); if(r) r.onclick = function(){ hvGo(u); };
  }, HV_WAIT_MS);
  hvSyncBtns();
}
/* 真係去到一版新嘢先行呢度。由 hvTick()（同 origin）或者 load event（跨 origin）叫。 */
function hvArrive(href){
  const fr = el('hvFrame'); if(!fr) return;
  clearTimeout(hvTimer);
  /* 一離開咗嗰個 Pages 專案嘅範圍就彈返嚟。冇呢道閘，佢由一條 link 撳撳下
     就可以遊走去任何網站，而爹哋以為佢淨係喺 Homework Hub 度。 */
  if(hvBase && href.indexOf(hvBase) !== 0){
    const back = hvStack[hvStack.length-1] || hvBase;
    hvMsg('🚧 呢條 link 走咗去第二個網站，我幫你彈返嚟。想睇嘅話同爹哋講聲。');
    setTimeout(function(){ hvGo(back); }, 1200);
    return;
  }
  hvMsg('');
  if(hvStack[hvStack.length-1] !== href) hvStack.push(href);
  /* 框入面啲 link 一律留喺框入面（你嘅要求 c）。
     咁樣你唔使返去逐個 HTML 檔剷走 target="_blank"。 */
  try{
    const d = fr.contentDocument;
    if(d) d.querySelectorAll('a[target]').forEach(function(a){
      if(a.target === '_blank' || a.target === '_top' || a.target === '_parent') a.target = '_self';
    });
    fr.contentWindow.open = function(u2){
      try{ fr.contentWindow.location.href = u2; }catch(e){}
      return null;
    };
  }catch(e){}
  hvSyncBtns();
}
/* 開住個框期間每 400 毫秒查一次。點解唔淨係靠 load event：
   ① load 要等晒所有圖片／script 先至嚟，有時遲好多；
   ② 佢喺框入面撳 link 轉頁，我要即刻知（要行返上面嗰道閘同記低個 stack）。
   同 origin 之下呢個 check 好平,讀個 location 同 readyState 就係咁多。 */
function hvTick(){
  if(!hvSameOrigin) return;
  const href = hvWhere();
  if(href && href !== hvLast){ hvLast = href; hvArrive(href); }
}
function hvOnLoad(){
  const fr = el('hvFrame'); if(!fr) return;
  let href = '';
  try{ href = (fr.contentWindow && fr.contentWindow.location.href) || ''; }
  catch(e){ hvSameOrigin = false; }
  if(!hvSameOrigin){
    /* 跨 origin：望唔到入面，load 就係我哋唯一嘅信號。
       同時亦都做唔到「唔准遊走出去」同「上一頁」——hvSyncBtns() 會照直講。 */
    clearTimeout(hvTimer); hvMsg(''); hvSyncBtns(); return;
  }
  if(!href || href.indexOf('about:') === 0) return;   /* about:blank 唔算 */
  hvTick();
}
/* 佢入咗學習角邊一課、睇咗幾耐。
   ⚠ 呢度係另一個 IIFE，logPush 住喺 AI 嗰個 IIFE 入面——所以行頂層嗰個 kidLog()，
     佢會自己搵 window.logPush，攞唔到就數低而唔會拖冧開 link 呢件事。
   ⚠ 同聽故事一樣用 by:'kid'|'dad'，唔用 guest——guestChatsInRange() 認 x.guest，
     標咗就會漏入「👧 匯出訪客對話」，變成一堆冇 q／a 嘅假對話。 */
let hvOpenAt = 0, hvOpenItem = null;
function hvSecTxt(sec){
  const n = Math.max(0, sec|0);
  if(n < 60) return n + ' 秒';
  const m = Math.floor(n / 60), ss = n % 60;
  return m + ' 分' + (ss ? (' ' + ss + ' 秒') : '');
}
function hvLogClose(){
  if(!hvOpenAt || !hvOpenItem) return;
  const sec = Math.round((Date.now() - hvOpenAt) / 1000);
  const it = hvOpenItem, byKid = isGuest();
  /* ⚠ 一定要喺 log 之前清走，唔係第二次閂（例如粒 ✕ 之後又行 Esc）會記多次。 */
  hvOpenAt = 0; hvOpenItem = null;
  if(sec < 5) return;                 /* 撳錯即刻閂，唔算入過 */
  try{
    kidLog('hub',
      (byKid ? '睇咗《' : '🧑 爹哋試機 · 睇咗《') + (it.title || '冇標題') + '》　' + hvSecTxt(sec),
      {kind:'read', hid:it.id, subj:it.subj, cat:it.cat || '', sec:sec,
       by:(byKid ? 'kid' : 'dad')});
  }catch(e){}
}

/* ================= 🎵 學習角 MP3／MP4 專用播放器（iPad Safari 強化） =================
   點解唔再用 <iframe> 直接開 MP3／MP4：
   1) iPad Safari 喺 <iframe> 入面開純媒體檔極易靜音或播唔到；
   2) 原本 hvGo() 有 30ms setTimeout，會甩走 iPad Safari 嘅用戶手勢授權；
   3) 專用 <video>／<audio> 播放器支援：
      · iOS AudioSession 'playback'（就算靜音掣開住都照播聲）；
      · MP3 自動 Web Audio 兜底（共用睇書聲音測試嘅 bk_force_wa 設定）；
      · MP4 原生多聲軌切換（video.audioTracks，同 VLC 按 B 掣一樣，iPad／Mac Safari 原生支援）；
      · 左右聲道獨立切換（立體聲／淨左聲道／淨右聲道雙耳輸出，處理 KTV 左右聲道伴奏）。
      ⚠ 聲道分離 Web Audio 只喺用戶真係撳「淨左／淨右聲道」先掛上去，
        預設「立體聲」唔掂原生音頻管線，確保 iPad Safari 播聲同原生多聲軌 100% 唔受干擾。 */
const HVM_RATES = [0.75, 1, 1.25, 1.5];
const HVM_LANG_MAP = {
  zh:'中文', zho:'中文', chi:'中文', yue:'粵語', cmn:'普通話',
  en:'英文', eng:'英文', ja:'日文', jpn:'日文', ko:'韓文', kor:'韓文'
};
function hvMediaKind(u){
  try{
    const p = new URL(String(u || ''), location.href).pathname.toLowerCase();
    if(/\.(mp3|m4a|aac|wav|ogg|flac|opus)$/.test(p)) return 'audio';
    if(/\.(mp4|m4v|mov|webm)$/.test(p)) return 'video';
  }catch(e){}
  return '';
}
function hvmFmt(s){
  if(!isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60), ss = Math.floor(s % 60);
  return m + ':' + String(ss).padStart(2, '0');
}
function hvmTrackLabel(tr, i){
  const raw = String((tr && tr.label) || '').trim();
  const lg0 = String((tr && tr.language) || '').trim().toLowerCase().split(/[-_]/)[0];
  const lg = (lg0 && lg0 !== 'und') ? (HVM_LANG_MAP[lg0] || lg0.toUpperCase()) : '';
  const extra = raw || lg;
  return '🎵 聲軌 ' + (i + 1) + (extra ? ('（' + extra + '）') : '');
}
function hvmAltUrlOf(u){
  try{
    const o = new URL(String(u || ''), location.href);
    if(!/\.(mp4|m4v|mov|webm)$/i.test(o.pathname)) return '';
    o.pathname = o.pathname.replace(/\.(mp4|m4v|mov|webm)$/i, '.vocal.mp3');
    return o.href;
  }catch(e){ return ''; }
}
const HVM = {
  active:false, kind:'', url:'', title:'', rate:1, ch:'stereo', seq:0,
  aud:null, wd:null, wdT0:0, triedFbSeq:0, pausedByUser:false, blobUrl:'',
  /* 同名 .vocal.mp3 伴隨音軌同步切換（俾 Chrome／Edge 同單軌 MP4 切換純音樂／原唱） */
  altAud:null, altUrl:'', altReady:false, altActive:false,
  /* Web Audio：1) MP3 兜底播 Buffer；2) 左右聲道分離矩陣 */
  ctx:null, buf:null, src:null, waMode:false, waPlay:false, waOff:0, waAt:0, waTick:null,
  chGraph:null, chEl:null, full:false
};
function hvmAltEl(){
  if(HVM.altAud) return HVM.altAud;
  const a = new Audio();
  a.preload = 'auto'; a.playsInline = true;
  try{ a.setAttribute('playsinline', ''); a.setAttribute('webkit-playsinline', ''); a.style.display = 'none'; }catch(e){}
  try{ const host = el('hvMedia') || document.body; if(host && !a.parentNode) host.appendChild(a); }catch(e){}
  a.addEventListener('canplay', function(){
    const vid = el('hvVideo');
    if(!HVM.active || HVM.kind !== 'video' || !HVM.altReady || !vid) return;
    if(!vid.paused && !vid.ended && a.paused){
      try{ a.currentTime = vid.currentTime || 0; a.playbackRate = vid.playbackRate || HVM.rate; }catch(e){}
      a.muted = !HVM.altActive;
      a.volume = vid.volume;
      a.play().catch(function(){});
    }
  });
  HVM.altAud = a;
  return a;
}
function hvmSyncAlt(forceSeek){
  if(!HVM.active || HVM.kind !== 'video' || !HVM.altReady || !HVM.altAud) return;
  const vid = el('hvVideo'), alt = HVM.altAud;
  if(!vid) return;
  try{
    alt.playbackRate = vid.playbackRate || HVM.rate;
    alt.volume = vid.volume;
    alt.muted = !HVM.altActive;
    vid.muted = !!HVM.altActive;
    const vt = vid.currentTime || 0;
    const diff = Math.abs((alt.currentTime || 0) - vt);
    if(forceSeek || diff > 0.25){
      if(isFinite(alt.duration) && alt.duration > 0) alt.currentTime = Math.min(alt.duration, Math.max(0, vt));
      else if(forceSeek) alt.currentTime = Math.max(0, vt);
    }
    if(!vid.paused && !vid.ended && vid.readyState >= 2){
      if(alt.paused) alt.play().catch(function(){});
    }else{
      if(!alt.paused) alt.pause();
    }
  }catch(e){}
}
async function hvmProbeAlt(url, seq){
  const altUrl = hvmAltUrlOf(url);
  if(!altUrl) return;
  try{
    const r = await fetch(altUrl, {method:'HEAD', cache:'default'});
    if(!r || !r.ok) return;
    if(seq !== HVM.seq || !HVM.active || HVM.kind !== 'video') return;
    HVM.altUrl = altUrl;
    HVM.altReady = true;
    HVM.altActive = false;
    const vid = el('hvVideo');
    const nativeMulti = !!(vid && vid.audioTracks && vid.audioTracks.length > 1);
    if(!nativeMulti){
      const alt = hvmAltEl();
      alt.muted = true;
      alt.volume = vid ? vid.volume : 1;
      alt.src = altUrl;
      try{ alt.load(); }catch(e){}
      hvmSyncAlt(true);
    }
    hvmRenderTracks();
  }catch(e){}
}
function hvmSelectAlt(useVocal){
  if(!HVM.active || HVM.kind !== 'video' || !HVM.altReady) return;
  const vid = el('hvVideo'); if(!vid) return;
  hvmUnlockAudio();
  const alt = hvmAltEl();
  if(!alt.getAttribute('src') && HVM.altUrl){
    alt.src = HVM.altUrl;
    try{ alt.load(); }catch(e){}
  }
  HVM.altActive = !!useVocal;
  vid.muted = HVM.altActive;
  alt.muted = !HVM.altActive;
  alt.volume = vid.volume;
  try{ alt.playbackRate = vid.playbackRate || HVM.rate; }catch(e){}
  try{ alt.currentTime = vid.currentTime || 0; }catch(e){}
  if(!vid.paused && !vid.ended){
    alt.play().catch(function(){});
  }
  hvmRenderTracks();
  say(HVM.altActive ? '已切換去 🎤 原唱聲軌（.vocal.mp3）' : '已切換去 🎵 預設聲軌（純音樂）');
}
function hvmCanWA(){ return typeof AudioContext !== 'undefined' || typeof webkitAudioContext !== 'undefined'; }
function hvmForceWA(){ try{ return localStorage.getItem('bk_force_wa') === '1'; }catch(e){ return false; } }
function hvmCtx(){
  if(HVM.ctx) return HVM.ctx;
  const C = (typeof AudioContext !== 'undefined') ? AudioContext : ((typeof webkitAudioContext !== 'undefined') ? webkitAudioContext : null);
  if(!C) return null;
  try{ HVM.ctx = new C(); }catch(e){ HVM.ctx = null; }
  return HVM.ctx;
}
function hvmUnlockAudio(){
  try{ if(navigator.audioSession) navigator.audioSession.type = 'playback'; }catch(e){}
  if(!hvmCanWA()) return;
  try{
    const c = hvmCtx();
    if(!c) return;
    if(c.state === 'suspended' && c.resume) c.resume().catch(function(){});
    const b = c.createBuffer(1, 1, 22050);
    const s = c.createBufferSource();
    s.buffer = b; s.connect(c.destination);
    s.start(0);
  }catch(e){}
}
function hvmDecode(c, ab){
  return new Promise(function(res, rej){
    try{ const p = c.decodeAudioData(ab, res, rej); if(p && p.then) p.then(res, rej); }
    catch(e){ rej(e); }
  });
}
function hvmNote(s){ const n = el('hvmNote'); if(n) n.textContent = s || ''; }
function hvmStateTxt(s){ const n = el('hvMediaState'); if(n) n.textContent = s || ''; }
function hvmWdClear(){ if(HVM.wd){ clearTimeout(HVM.wd); HVM.wd = null; } }
function hvmBlobClear(){ if(HVM.blobUrl){ try{ URL.revokeObjectURL(HVM.blobUrl); }catch(e){} HVM.blobUrl = ''; } }
function hvmMakeMatrix(c){
  const sp = c.createChannelSplitter(2);
  const mg = c.createChannelMerger(2);
  const gLL = c.createGain(), gLR = c.createGain(), gRL = c.createGain(), gRR = c.createGain();
  sp.connect(gLL, 0); gLL.connect(mg, 0, 0);
  sp.connect(gLR, 0); gLR.connect(mg, 0, 1);
  sp.connect(gRL, 1); gRL.connect(mg, 0, 0);
  sp.connect(gRR, 1); gRR.connect(mg, 0, 1);
  mg.connect(c.destination);
  return {sp:sp, mg:mg, gLL:gLL, gLR:gLR, gRL:gRL, gRR:gRR};
}
function hvmApplyMatrix(mat, ch){
  if(!mat) return;
  if(ch === 'left'){
    mat.gLL.gain.value = 1; mat.gLR.gain.value = 1;
    mat.gRL.gain.value = 0; mat.gRR.gain.value = 0;
  }else if(ch === 'right'){
    mat.gLL.gain.value = 0; mat.gLR.gain.value = 0;
    mat.gRL.gain.value = 1; mat.gRR.gain.value = 1;
  }else{
    mat.gLL.gain.value = 1; mat.gLR.gain.value = 0;
    mat.gRL.gain.value = 0; mat.gRR.gain.value = 1;
  }
}
/* 懶接駁：只有用戶真係揀「淨左／淨右聲道」先掛 Web Audio 分聲道，預設立體聲唔郁原生播放管線。 */
function hvmAttachChGraph(mediaEl){
  if(!mediaEl || !hvmCanWA()) return false;
  const c = hvmCtx(); if(!c) return false;
  if(c.state === 'suspended' && c.resume) c.resume().catch(function(){});
  if(HVM.chGraph && HVM.chEl === mediaEl) return true;
  try{
    if(HVM.chGraph && HVM.chGraph.src){
      try{ HVM.chGraph.src.disconnect(); }catch(e){}
    }
    const src = mediaEl.__hvmSrc || c.createMediaElementSource(mediaEl);
    mediaEl.__hvmSrc = src;
    const mat = hvmMakeMatrix(c);
    src.connect(mat.sp);
    HVM.chGraph = Object.assign({src:src}, mat);
    HVM.chEl = mediaEl;
    return true;
  }catch(e){
    hvmNote('⚠ 呢條連結屬於其他網站（跨網域），瀏覽器唔准拆左右聲道；用返立體聲照播。');
    return false;
  }
}
function hvmSetChannel(ch){
  HVM.ch = (ch === 'left' || ch === 'right') ? ch : 'stereo';
  const bar = el('hvmChBar');
  if(bar) bar.querySelectorAll('.hvmChip').forEach(function(b){ b.classList.toggle('on', b.dataset.ch === HVM.ch); });
  if(HVM.waMode){
    if(HVM.waMat) hvmApplyMatrix(HVM.waMat, HVM.ch);
    return;
  }
  const m = hvmMediaEl();
  if(HVM.ch === 'stereo'){
    if(HVM.chGraph && HVM.chEl === m) hvmApplyMatrix(HVM.chGraph, 'stereo');
    return;
  }
  if(m && !sameOriginAsApp(HVM.url)){
    hvmNote('⚠ 呢條連結唔係同一個網站，瀏覽器可能會限制左右聲道分離。');
  }
  if(m && hvmAttachChGraph(m)){
    hvmApplyMatrix(HVM.chGraph, HVM.ch);
    hvmNote(HVM.ch === 'left' ? '🎧 而家雙耳都播緊左聲道（撳「立體聲」返原聲）' : '🎧 而家雙耳都播緊右聲道（撳「立體聲」返原聲）');
  }
}
function hvmMediaEl(){ return HVM.kind === 'video' ? el('hvVideo') : HVM.aud; }
function hvmAudEl(){
  if(HVM.aud) return HVM.aud;
  const a = new Audio();
  a.preload = 'auto'; a.playsInline = true;
  try{ a.setAttribute('playsinline', ''); a.setAttribute('webkit-playsinline', ''); a.style.display = 'none'; }catch(e){}
  try{ const host = el('hvMedia') || document.body; if(host && !a.parentNode) host.appendChild(a); }catch(e){}
  a.addEventListener('timeupdate', function(){
    if(HVM.wd && (a.currentTime || 0) > (HVM.wdT0 || 0) + 0.05) hvmWdClear();
    hvmSync();
  });
  a.addEventListener('play', hvmSync);
  a.addEventListener('playing', function(){ try{ a.playbackRate = HVM.rate; }catch(e){} hvmStateTxt('播緊…'); hvmSync(); });
  a.addEventListener('pause', function(){ hvmStateTxt('暫停咗'); hvmSync(); });
  a.addEventListener('loadedmetadata', hvmSync);
  a.addEventListener('ended', function(){ hvmWdClear(); hvmStateTxt('播完喇，撳 ▶ 可以再聽一次'); hvmSync(); });
  a.addEventListener('error', function(){
    if(!HVM.active || HVM.kind !== 'audio' || HVM.waMode) return;
    hvmWdClear();
    if(HVM.triedFbSeq !== HVM.seq && hvmCanWA() && HVM.url){
      hvmAudioFallback(HVM.url, HVM.seq);
      return;
    }
    hvmStateTxt('⚠ 呢段錄音而家播唔到');
    hvmNote('⚠ 播唔到呢段聲音，請檢查連結係咪有效或者網絡連線。');
    hvmSync();
  });
  HVM.aud = a;
  return a;
}
function hvmWaTickClear(){ if(HVM.waTick){ clearInterval(HVM.waTick); HVM.waTick = null; } }
function hvmWaSrcStop(){
  if(HVM.src){
    try{ HVM.src.onended = null; HVM.src.stop(0); }catch(e){}
    try{ HVM.src.disconnect(); }catch(e){}
    HVM.src = null;
  }
}
function hvmWaCur(){
  const d = HVM.buf ? (HVM.buf.duration || 0) : 0;
  if(!HVM.waMode || !d) return 0;
  if(!HVM.waPlay || !HVM.ctx) return Math.min(d, Math.max(0, HVM.waOff));
  return Math.min(d, Math.max(0, HVM.waOff + (HVM.ctx.currentTime - HVM.waAt) * HVM.rate));
}
function hvmWaStart(off, seq){
  const c = hvmCtx();
  if(!c || !HVM.buf || seq !== HVM.seq) return false;
  hvmWaSrcStop();
  const d = HVM.buf.duration || 0;
  const st = Math.max(0, Math.min(d > 0.05 ? d - 0.01 : 0, off || 0));
  const s = c.createBufferSource();
  s.buffer = HVM.buf;
  s.playbackRate.value = HVM.rate || 1;
  if(!HVM.waMat) HVM.waMat = hvmMakeMatrix(c);
  hvmApplyMatrix(HVM.waMat, HVM.ch);
  s.connect(HVM.waMat.sp);
  HVM.src = s; HVM.waMode = true; HVM.waPlay = true; HVM.waOff = st; HVM.waAt = c.currentTime;
  s.onended = function(){
    if(HVM.src !== s) return;
    HVM.src = null;
    if(!HVM.waPlay || seq !== HVM.seq) return;
    HVM.waPlay = false; HVM.waOff = d; hvmWaTickClear();
    hvmStateTxt('播完喇，撳 ▶ 可以再聽一次');
    hvmSync();
  };
  try{ s.start(0, st); }catch(e){ HVM.waPlay = false; HVM.src = null; return false; }
  hvmStateTxt('播緊…');
  hvmWaTickClear();
  HVM.waTick = setInterval(function(){ if(!HVM.waMode || !HVM.waPlay){ hvmWaTickClear(); return; } hvmSync(); }, 200);
  hvmSync();
  return true;
}
function hvmWaStop(clear){
  if(HVM.waMode && HVM.waPlay) HVM.waOff = hvmWaCur();
  HVM.waPlay = false; hvmWaSrcStop(); hvmWaTickClear();
  if(clear){ HVM.waMode = false; HVM.buf = null; HVM.waOff = 0; HVM.waAt = 0; }
}
async function hvmAudioFallback(url, seq){
  if(seq !== HVM.seq || HVM.pausedByUser || !url) return;
  if(HVM.triedFbSeq === seq) return;
  HVM.triedFbSeq = seq;
  hvmWdClear();
  if(HVM.aud){ try{ HVM.aud.pause(); }catch(e){} }
  hvmStateTxt('載入緊聲音…');
  try{
    const r = await fetch(url, {cache:'default'});
    if(!r || !r.ok) throw new Error('HTTP ' + (r ? r.status : 0));
    const ab = await r.arrayBuffer();
    if(seq !== HVM.seq || HVM.pausedByUser) return;
    const c = hvmCtx();
    if(c){
      if(c.state === 'suspended' && c.resume) await c.resume().catch(function(){});
      const buf = await hvmDecode(c, ab.slice(0));
      if(seq !== HVM.seq || HVM.pausedByUser) return;
      HVM.buf = buf; HVM.waMode = true; HVM.waOff = 0; HVM.waPlay = false;
      if(c.state === 'running'){
        if(hvmWaStart(0, seq)) return;
      }else{
        hvmStateTxt('準備好，撳 ▶ 播放');
        hvmSync(); return;
      }
    }
    /* 後備 Blob 交返 <audio> */
    const a = hvmAudEl();
    hvmBlobClear();
    HVM.blobUrl = URL.createObjectURL(new Blob([ab], {type:'audio/mpeg'}));
    a.muted = false; a.volume = 1; a.src = HVM.blobUrl; a.playbackRate = HVM.rate;
    await a.play();
    hvmSync();
  }catch(e){
    if(seq !== HVM.seq) return;
    hvmStateTxt('撳 ▶ 再試一次');
    hvmNote('⚠ 載入聲音失敗：' + String((e && e.message) || e).slice(0, 90));
    hvmSync();
  }
}
function hvmDur(){
  if(HVM.waMode) return HVM.buf ? (HVM.buf.duration || 0) : 0;
  const m = hvmMediaEl();
  return (m && isFinite(m.duration) && m.duration > 0) ? m.duration : 0;
}
function hvmCur(){
  if(HVM.waMode) return hvmWaCur();
  const m = hvmMediaEl();
  return (m && isFinite(m.currentTime) && m.currentTime > 0) ? m.currentTime : 0;
}
function hvmIsPlaying(){
  if(HVM.waMode) return !!HVM.waPlay;
  const m = hvmMediaEl();
  return !!(m && !m.paused && !m.ended);
}
function hvmSeekTo(sec){
  const d = hvmDur();
  const t = Math.max(0, d ? Math.min(d, sec) : Math.max(0, sec));
  if(HVM.waMode){
    HVM.waOff = t;
    if(HVM.waPlay) hvmWaStart(t, HVM.seq); else hvmSync();
    return;
  }
  const m = hvmMediaEl();
  if(m){ try{ m.currentTime = t; }catch(e){} hvmSyncAlt(true); hvmSync(); }
}
function hvmSync(){
  if(!HVM.active) return;
  const playing = hvmIsPlaying();
  const pb = el('hvmPlay'); if(pb) pb.textContent = playing ? '⏸ 暫停' : '▶ 播放';
  const rb = el('hvmRate'); if(rb) rb.textContent = HVM.rate + '×';
  const d = hvmDur(), c = hvmCur();
  const sk = el('hvmSeek'), ct = el('hvmCur'), dt = el('hvmDur');
  if(sk && !sk.__drag) sk.value = String(d > 0 ? Math.round(c / d * 1000) : 0);
  if(ct) ct.textContent = hvmFmt(c);
  if(dt) dt.textContent = hvmFmt(d);
}
/* 渲染聲軌切換列：
   ① iPad／Mac Safari 原生支援 MP4 多聲軌（video.audioTracks）時優先用原生切換；
   ② 電腦 Chrome／Edge 或單軌 MP4，只要同一個資料夾有同名 .vocal.mp3，就自動用雙檔同步切換。 */
function hvmSyncFullBtn(){
  const fb = el('hvmFull');
  if(fb) fb.textContent = HVM.full ? '✕ 退出滿版' : '⛶ 滿版全螢幕';
  const ft = el('hvmFullTrack');
  if(ft){
    const vid = el('hvVideo');
    const hasMulti = HVM.active && HVM.kind === 'video' && (!!(vid && vid.audioTracks && vid.audioTracks.length > 1) || !!HVM.altReady);
    ft.style.display = hasMulti ? '' : 'none';
  }
  try{ hvSyncNav(); }catch(e){}
}
function hvmFsEl(){ return document.fullscreenElement || document.webkitFullscreenElement || null; }
function hvmSetFull(on){
  const box = el('hvMedia'), v = el('hubView');
  if(!box || !v) return;
  const want = !!(on && HVM.active && HVM.kind === 'video');
  HVM.full = want;
  v.classList.toggle('hvmFull', want);
  box.classList.toggle('isFull', want);
  if(want){
    try{
      if(hvmFsEl() !== box){
        const req = box.requestFullscreen || box.webkitRequestFullscreen;
        if(req){
          const p = req.call(box);
          if(p && p.catch) p.catch(function(){});
        }
      }
    }catch(e){}
  }else{
    try{
      const fe = hvmFsEl();
      if(fe === box || (fe && box.contains && box.contains(fe))){
        const ex = document.exitFullscreen || document.webkitExitFullscreen;
        if(ex){
          const p = ex.call(document);
          if(p && p.catch) p.catch(function(){});
        }
      }
    }catch(e){}
  }
  hvmSyncFullBtn();
}
function hvmToggleFull(){ hvmSetFull(!HVM.full); }
function hvmCycleTrack(){
  if(!HVM.active || HVM.kind !== 'video') return false;
  const vid = el('hvVideo'), trks = vid && vid.audioTracks;
  if(trks && trks.length > 1){
    let cur = 0; for(let i = 0; i < trks.length; i++) if(trks[i].enabled) cur = i;
    hvmSelectTrack((cur + 1) % trks.length);
    return true;
  }
  if(HVM.altReady){
    hvmSelectAlt(!HVM.altActive);
    return true;
  }
  return false;
}
function hvmRenderTracks(){
  const bar = el('hvmTracks'); if(!bar) return;
  if(!HVM.active || HVM.kind !== 'video'){ bar.style.display = 'none'; bar.innerHTML = ''; hvmSyncFullBtn(); return; }
  const vid = el('hvVideo');
  const trks = vid && vid.audioTracks;
  if(trks && trks.length > 1){
    bar.style.display = '';
    bar.innerHTML = '';
    const lbl = document.createElement('span');
    lbl.className = 'hvmLbl'; lbl.textContent = '🎤 聲軌';
    bar.appendChild(lbl);
    let activeIdx = 0;
    for(let i = 0; i < trks.length; i++){ if(trks[i].enabled) activeIdx = i; }
    for(let i = 0; i < trks.length; i++){
      (function(idx){
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'hvmChip' + (trks[idx].enabled ? ' on' : '');
        b.textContent = hvmTrackLabel(trks[idx], idx);
        b.onclick = function(){ hvmSelectTrack(idx); };
        bar.appendChild(b);
      })(i);
    }
    const cyc = document.createElement('button');
    cyc.type = 'button'; cyc.className = 'hvmChip cycle';
    cyc.textContent = '🔀 切換聲軌 (B)';
    cyc.title = '同 VLC 按 B 掣一樣，輪流切換純音樂／原唱聲軌';
    cyc.onclick = function(){ hvmSelectTrack((activeIdx + 1) % trks.length); };
    bar.appendChild(cyc);
    if(HVM.ch === 'stereo') hvmNote('偵測到 ' + trks.length + ' 條內置聲軌：撳上面「聲軌」掣（或者鍵盤按 B 掣）即可切換純音樂／原唱。');
    hvmSyncFullBtn();
    return;
  }
  if(HVM.altReady){
    bar.style.display = '';
    bar.innerHTML = '';
    const lbl = document.createElement('span');
    lbl.className = 'hvmLbl'; lbl.textContent = '🎤 聲軌';
    bar.appendChild(lbl);
    const b1 = document.createElement('button');
    b1.type = 'button'; b1.className = 'hvmChip' + (!HVM.altActive ? ' on' : '');
    b1.textContent = '🎵 預設聲軌（純音樂）';
    b1.onclick = function(){ hvmSelectAlt(false); };
    bar.appendChild(b1);
    const b2 = document.createElement('button');
    b2.type = 'button'; b2.className = 'hvmChip' + (HVM.altActive ? ' on' : '');
    b2.textContent = '🎤 原唱聲軌（.vocal.mp3）';
    b2.onclick = function(){ hvmSelectAlt(true); };
    bar.appendChild(b2);
    const cyc = document.createElement('button');
    cyc.type = 'button'; cyc.className = 'hvmChip cycle';
    cyc.textContent = '🔀 切換聲軌 (B)';
    cyc.title = '同 VLC 按 B 掣一樣，同步切換純音樂／原唱';
    cyc.onclick = function(){ hvmSelectAlt(!HVM.altActive); };
    bar.appendChild(cyc);
    if(HVM.ch === 'stereo') hvmNote('已載入同名 .vocal.mp3 伴隨音軌：撳上面「聲軌」掣（或者鍵盤按 B 掣）即可喺純音樂／原唱之間同步切換。');
    hvmSyncFullBtn();
    return;
  }
  bar.style.display = 'none'; bar.innerHTML = '';
  if(!trks && HVM.ch === 'stereo'){
    hvmNote('💡 呢個瀏覽器唔支援切換 MP4 內置多聲軌（iPad／Mac Safari 原生支援；想喺電腦 Chrome／Edge 切換，喺同一個資料夾放同名 .vocal.mp3 就會自動出現切換掣）。');
  }
  hvmSyncFullBtn();
}
function hvmSelectTrack(idx){
  const vid = el('hvVideo');
  const trks = vid && vid.audioTracks;
  if(!trks || trks.length < 2) return;
  const target = ((idx % trks.length) + trks.length) % trks.length;
  const wasPlaying = !vid.paused && !vid.ended;
  for(let i = 0; i < trks.length; i++) trks[i].enabled = (i === target);
  if(wasPlaying && vid.paused) try{ vid.play().catch(function(){}); }catch(e){}
  hvmRenderTracks();
  say('已切換去 ' + hvmTrackLabel(trks[target], target));
}
function hvmTogglePlay(){
  hvmUnlockAudio();
  if(HVM.waMode){
    if(HVM.waPlay){ HVM.pausedByUser = true; HVM.waOff = hvmWaCur(); HVM.waPlay = false; hvmWaSrcStop(); hvmWaTickClear(); hvmStateTxt('暫停咗'); hvmSync(); }
    else {
      HVM.pausedByUser = false;
      const c = hvmCtx(), d = hvmDur();
      const off = (d && HVM.waOff >= d - 0.1) ? 0 : HVM.waOff;
      const go = function(){ hvmWaStart(off, HVM.seq); };
      if(c && c.state === 'suspended' && c.resume) c.resume().then(go).catch(function(){ hvmSync(); });
      else go();
    }
    return;
  }
  const m = hvmMediaEl(); if(!m) return;
  if(m.paused || m.ended){
    HVM.pausedByUser = false;
    const useAlt = (HVM.kind === 'video' && HVM.altReady && HVM.altActive);
    m.muted = useAlt; m.volume = 1;
    try{ m.playbackRate = HVM.rate; }catch(e){}
    const p = m.play();
    if(HVM.kind === 'video' && HVM.altReady && HVM.altAud){
      try{
        HVM.altAud.muted = !HVM.altActive;
        HVM.altAud.volume = m.volume;
        HVM.altAud.playbackRate = HVM.rate;
        HVM.altAud.currentTime = m.currentTime || 0;
        HVM.altAud.play().catch(function(){});
      }catch(e){}
    }
    if(p && p.catch) p.catch(function(err){
      if(HVM.kind === 'audio' && hvmCanWA() && HVM.triedFbSeq !== HVM.seq) hvmAudioFallback(HVM.url, HVM.seq);
      else hvmNote('撳唔到播放：' + String((err && err.message) || err).slice(0, 80));
    });
  }else{
    HVM.pausedByUser = true;
    hvmWdClear();
    m.pause();
    if(HVM.altAud){ try{ HVM.altAud.pause(); }catch(e){} }
  }
  hvmSync();
}
function hvMediaOpen(url, title, kind){
  hvmStop(true);
  hvmUnlockAudio();
  const box = el('hvMedia'), fr = el('hvFrame'), v = el('hubView');
  if(!box || !v) return;
  HVM.active = true; HVM.kind = kind; HVM.url = url; HVM.title = title || '';
  HVM.rate = 1; HVM.ch = 'stereo'; HVM.pausedByUser = false; HVM.triedFbSeq = 0;
  const seq = ++HVM.seq;
  v.classList.add('mediaMode');
  if(fr) fr.style.display = 'none';
  box.classList.add('show');
  box.classList.toggle('isVideo', kind === 'video');
  box.classList.toggle('isAudio', kind === 'audio');
  box.setAttribute('aria-hidden', 'false');
  hvmNote('');
  hvmSetChannel('stereo');
  const tk = el('hvmTracks'); if(tk){ tk.style.display = 'none'; tk.innerHTML = ''; }
  if(kind === 'video'){
    const vid = el('hvVideo');
    if(!vid) return;
    vid.muted = false; vid.volume = 1; vid.playbackRate = 1;
    vid.src = url;
    try{ vid.load(); }catch(e){}
    const p = vid.play();
    if(p && p.catch) p.catch(function(){ hvmNote('點一下影片或者上面「▶ 播放」就會出聲。'); hvmSync(); });
    hvmProbeAlt(url, seq);
    setTimeout(function(){ if(seq === HVM.seq) hvmRenderTracks(); }, 350);
  }else{
    const mt = el('hvMediaTitle'); if(mt) mt.textContent = title || '錄音';
    hvmStateTxt('載入緊聲音…');
    if(hvmForceWA() && hvmCanWA()){
      hvmAudioFallback(url, seq);
    }else{
      const a = hvmAudEl();
      a.muted = false; a.volume = 1; a.src = url; a.playbackRate = 1;
      const p = a.play();
      if(hvmCanWA()){
        HVM.wdT0 = 0;
        HVM.wd = setTimeout(function(){
          HVM.wd = null;
          if(seq !== HVM.seq || HVM.pausedByUser || HVM.waMode || !HVM.aud) return;
          if(!HVM.aud.paused && (HVM.aud.currentTime || 0) <= 0.05) hvmAudioFallback(url, seq);
        }, 2400);
      }
      if(p && p.catch) p.catch(function(err){
        if(seq !== HVM.seq || HVM.pausedByUser) return;
        if(hvmCanWA() && HVM.triedFbSeq !== seq) hvmAudioFallback(url, seq);
        else { hvmStateTxt('撳 ▶ 開始播放'); hvmSync(); }
      });
    }
  }
  hvmSync();
}
function hvmStop(clear){
  hvmWdClear();
  hvmWaStop(!!clear);
  const vid = el('hvVideo');
  if(vid){
    try{ vid.pause(); }catch(e){}
    if(clear){ try{ vid.removeAttribute('src'); vid.load(); }catch(e){} }
  }
  if(HVM.aud){
    try{ HVM.aud.pause(); }catch(e){}
    if(clear){ try{ HVM.aud.removeAttribute('src'); HVM.aud.load(); }catch(e){} }
  }
  if(HVM.altAud){
    try{ HVM.altAud.pause(); }catch(e){}
    if(clear){ try{ HVM.altAud.removeAttribute('src'); HVM.altAud.load(); }catch(e){} }
  }
  if(clear){
    hvmSetFull(false);
    HVM.seq++;
    HVM.active = false; HVM.kind = ''; HVM.url = ''; HVM.pausedByUser = false;
    HVM.altUrl = ''; HVM.altReady = false; HVM.altActive = false;
    hvmBlobClear();
    const box = el('hvMedia'), fr = el('hvFrame'), v = el('hubView');
    if(box){ box.classList.remove('show', 'isVideo', 'isAudio', 'isFull'); box.setAttribute('aria-hidden', 'true'); }
    if(fr) fr.style.display = '';
    if(v) v.classList.remove('mediaMode', 'hvmFull');
    hvmSyncFullBtn();
  }
  hvmSync();
}
(function hvmBind(){
  const vid = el('hvVideo');
  if(vid){
    ['loadedmetadata', 'loadeddata', 'canplay', 'playing'].forEach(function(ev){
      vid.addEventListener(ev, function(){ hvmRenderTracks(); hvmSyncAlt(ev === 'playing'); hvmSync(); });
    });
    vid.addEventListener('timeupdate', function(){ hvmSyncAlt(false); hvmSync(); });
    vid.addEventListener('play', function(){ hvmSyncAlt(true); hvmSync(); });
    vid.addEventListener('pause', function(){ if(HVM.altAud) try{ HVM.altAud.pause(); }catch(e){} hvmSync(); });
    vid.addEventListener('waiting', function(){ if(HVM.altAud) try{ HVM.altAud.pause(); }catch(e){} });
    vid.addEventListener('seeked', function(){ hvmSyncAlt(true); hvmSync(); });
    vid.addEventListener('ratechange', function(){ hvmSyncAlt(false); hvmSync(); });
    vid.addEventListener('volumechange', function(){ if(HVM.altAud && HVM.altReady) try{ HVM.altAud.volume = vid.volume; }catch(e){} });
    vid.addEventListener('ended', function(){ if(HVM.altAud) try{ HVM.altAud.pause(); }catch(e){} hvmSync(); });
    vid.addEventListener('error', function(){
      if(!HVM.active || HVM.kind !== 'video') return;
      hvmNote('⚠ 呢條影片而家播唔到（請確認網址有效、係 H.264/AAC MP4 格式）。');
    });
    try{
      if(vid.audioTracks && vid.audioTracks.addEventListener){
        vid.audioTracks.addEventListener('addtrack', hvmRenderTracks);
        vid.audioTracks.addEventListener('change', hvmRenderTracks);
      }
    }catch(e){}
  }
  if(el('hvmPlay')) el('hvmPlay').onclick = hvmTogglePlay;
  if(el('hvmBack10')) el('hvmBack10').onclick = function(){ hvmSeekTo(hvmCur() - 10); };
  if(el('hvmFwd10')) el('hvmFwd10').onclick = function(){ hvmSeekTo(hvmCur() + 10); };
  if(el('hvmRate')) el('hvmRate').onclick = function(){
    HVM.rate = HVM_RATES[(HVM_RATES.indexOf(HVM.rate) + 1) % HVM_RATES.length];
    if(HVM.waMode){
      if(HVM.waPlay && HVM.ctx && HVM.src){ HVM.waOff = hvmWaCur(); HVM.waAt = HVM.ctx.currentTime; try{ HVM.src.playbackRate.value = HVM.rate; }catch(e){} }
    }else{
      const m = hvmMediaEl(); if(m) try{ m.playbackRate = HVM.rate; }catch(e){}
    }
    hvmSync();
  };
  const sk = el('hvmSeek');
  if(sk){
    const down = function(){ sk.__drag = 1; };
    const up = function(){ sk.__drag = 0; const d = hvmDur(); if(d > 0) hvmSeekTo(d * (Number(sk.value) / 1000)); };
    sk.addEventListener('pointerdown', down);
    sk.addEventListener('touchstart', down, {passive:true});
    sk.addEventListener('change', up);
    sk.addEventListener('pointerup', up);
  }
  if(el('hvmFull')) el('hvmFull').onclick = hvmToggleFull;
  if(el('hvmExitFull')) el('hvmExitFull').onclick = function(){ hvmSetFull(false); };
  if(el('hvmFullTrack')) el('hvmFullTrack').onclick = function(){ hvmCycleTrack(); };
  ['fullscreenchange', 'webkitfullscreenchange'].forEach(function(ev){
    document.addEventListener(ev, function(){
      const box = el('hvMedia'), v = el('hubView');
      if(!box || !v) return;
      const fe = hvmFsEl();
      if(!fe && HVM.full){
        HVM.full = false;
        v.classList.remove('hvmFull');
        box.classList.remove('isFull');
        hvmSyncFullBtn();
      }
    });
  });
  const chBar = el('hvmChBar');
  if(chBar) chBar.querySelectorAll('.hvmChip').forEach(function(b){
    b.onclick = function(){ hvmUnlockAudio(); hvmSetChannel(b.dataset.ch); };
  });
})();
window.__hvStopMedia = function(clear){ hvmStop(!!clear); };

let hvPlaylist = [], hvPlayIdx = -1;
function hvSyncNav(){
  const multi = hvPlaylist.length > 1 && hvPlayIdx >= 0;
  const pv = el('hvPrevItem'), nx = el('hvNextItem'), ps = el('hvPos');
  const fp = el('hvmFullPrev'), fn = el('hvmFullNext');
  const hasPrev = multi && hvPlayIdx > 0;
  const hasNext = multi && hvPlayIdx < hvPlaylist.length - 1;
  if(pv){
    pv.style.display = multi ? '' : 'none';
    pv.disabled = !hasPrev;
    pv.title = hasPrev ? ('上一個：' + (hvPlaylist[hvPlayIdx - 1].title || '')) : '已經係第一個';
  }
  if(nx){
    nx.style.display = multi ? '' : 'none';
    nx.disabled = !hasNext;
    nx.title = hasNext ? ('下一個：' + (hvPlaylist[hvPlayIdx + 1].title || '')) : '已經係最後一個';
  }
  if(ps){
    ps.style.display = multi ? '' : 'none';
    ps.textContent = multi ? ((hvPlayIdx + 1) + '/' + hvPlaylist.length) : '';
  }
  if(fp){ fp.style.display = (multi && HVM.active && HVM.kind === 'video') ? '' : 'none'; fp.disabled = !hasPrev; }
  if(fn){ fn.style.display = (multi && HVM.active && HVM.kind === 'video') ? '' : 'none'; fn.disabled = !hasNext; }
}
function hvStepItem(delta){
  if(!hvPlaylist.length || hvPlayIdx < 0) return;
  const ni = hvPlayIdx + delta;
  if(ni < 0 || ni >= hvPlaylist.length) return;
  const keepFull = !!(HVM.active && HVM.full && hvMediaKind(hvPlaylist[ni].url) === 'video');
  hubOpen(hvPlaylist[ni], hvPlaylist);
  if(keepFull) setTimeout(function(){ hvmSetFull(true); }, 30);
}
function hubOpen(item, playlist){
  const bad = urlProblem(item.url);
  const fr = el('hvFrame'), v = el('hubView');
  if(!fr || !v) return;
  if(bad){
    say(isGuest() ? '呢一課而家開唔到，同爹哋講聲。' : '呢條 link 有問題：' + bad);
    return;
  }
  if(Array.isArray(playlist) && playlist.length){
    hvPlaylist = playlist.slice();
    hvPlayIdx = hvPlaylist.findIndex(function(x){ return x && x.id === item.id; });
  }else{
    hvPlaylist = [item]; hvPlayIdx = 0;
  }
  hubMarkSeen(item.id);
  try{ if(el('hubModal') && el('hubModal').classList.contains('show')) renderHubList(); }catch(e){}
  try{ if(typeof window.stopAllMedia === 'function') window.stopAllMedia('開學習角'); }catch(e){}
  const mk = hvMediaKind(item.url);
  hvBase = hubBase(item.url);
  hvStack = [];
  hvSameOrigin = true;
  el('hvTitle').textContent = item.title || '學習角';
  v.classList.add('show');
  v.setAttribute('aria-hidden', 'false');
  document.body.classList.add('hubOpen');
  hvLast = '';
  clearTimeout(hvTimer);
  clearInterval(hvPoll); hvPoll = null;
  hvMsg('');
  /* 上一次冇閂乾淨（例如直接開第二條）就先結返上一單數 */
  hvLogClose();
  hvOpenAt = Date.now(); hvOpenItem = item;
  try{
    const byKid = isGuest();
    kidLog('hub',
      (byKid ? '入咗《' : '🧑 爹哋試機 · 入咗《') + (item.title || '冇標題') + '》',
      {kind:'open', hid:item.id, subj:item.subj, cat:item.cat || '',
       by:(byKid ? 'kid' : 'dad')});
  }catch(e){}
  if(mk){
    try{ fr.src = 'about:blank'; }catch(e){}
    hvMediaOpen(item.url, item.title || '學習角', mk);
  }else{
    hvmStop(true);
    hvPoll = setInterval(hvTick, 400);
    hvGo(item.url);
  }
  hvSyncNav();
}
function hubViewClose(){
  const v = el('hubView'), fr = el('hvFrame');
  if(!v) return;
  hvLogClose();
  hvmStop(true);
  clearTimeout(hvTimer);
  clearInterval(hvPoll); hvPoll = null;
  hvWant = ''; hvLast = '';
  v.classList.remove('show');
  v.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('hubOpen');
  /* 一定要落返 about:blank：唔係嗰個 Three.js 場景會繼續喺背景跑，
     食住部 iPad 嘅電同 CPU。 */
  try{ fr.src = 'about:blank'; }catch(e){}
  hvStack = []; hvMsg(''); hvPlaylist = []; hvPlayIdx = -1; hvSyncNav();
}

/* ================= 掛掣 ================= */
el('btnHub').onclick = function(){
  ensureHub();
  renderHubList();
  show('hubModal');
};
el('hubClose').onclick = function(){ hide('hubModal'); };
el('hubStoryAdmin').onclick = function(){
  if(isGuest()) return;                 /* CSS 已經收埋咗，呢度再擋一次 */
  if(typeof window.storyAdminOpen === 'function') window.storyAdminOpen();
};
el('hubManage').onclick = function(){
  if(isGuest()) return;                 /* CSS 已經收埋咗，呢度再擋一次 */
  ensureHub(); renderHubRows(); show('hubEditModal');
};
if(el('hubExport')) el('hubExport').onclick = function(){
  try{
    hubDownloadMd(hubExportMd(), '學習連結_' + fmtDate(new Date()) + '.md');
    toast('匯出咗（連次序）');
  }catch(e){ toast('匯出唔到：' + String(e && e.message || e).slice(0,70)); }
};
if(el('hubImport') && el('hubImpFile')){
  const pickImp = function(){
    if(isGuest()) return;
    el('hubImpFile').value = '';
    el('hubImpFile').click();
  };
  el('hubImport').onclick = pickImp;
  if(el('hubImpRepick')) el('hubImpRepick').onclick = pickImp;
  el('hubImpFile').onchange = async function(){
    const f = this.files && this.files[0];
    this.value = '';
    if(!f) return;
    try{
      const txt = await f.text();
      ensureHub();
      hubImpPending = {fileName: f.name, res: hubParseMd(txt)};
      const repRadio = document.querySelector('input[name="hubImpMode"][value="replace"]');
      if(repRadio) repRadio.checked = true;
      hubImpRenderPreview();
      show('hubImportModal');
    }catch(err){
      toast('⚠ 讀唔到個檔案：' + String((err && err.message) || err).slice(0, 70));
    }
  };
  document.querySelectorAll('input[name="hubImpMode"]').forEach(function(r){
    r.addEventListener('change', hubImpRenderPreview);
  });
  if(el('hubImpCancel')) el('hubImpCancel').onclick = function(){ hide('hubImportModal'); hubImpPending = null; };
  if(el('hubImpGo')) el('hubImpGo').onclick = hubImpApply;
  if(el('hubImpCopyErr')) el('hubImpCopyErr').onclick = async function(){
    if(!hubImpPending) return;
    const rep = hubImpReportText(hubImpPending);
    try{
      if(window.APP && typeof window.APP.copyPlainText === 'function') await window.APP.copyPlainText(rep);
      else await navigator.clipboard.writeText(rep);
      toast('✓ 已複製檢查報告');
    }catch(e){ toast('複製唔到'); }
  };
}
el('hubAdd').onclick = function(){
  ensureHub();
  const nx = {id:uid(), subj:'math', cat:'', title:'', url:'', st:'live', on:true};
  state.hub.items.push(nx);
  /* 新嗰條冇標題：清走搵字、展開晒所屬狀態／科目／分類三層摺疊，再即刻打開俾你填 */
  const s = admState('hub'); s.q = ''; s.subj = ''; s.open = nx.id;
  hubUnfold(nx);
  save(); renderHubRows();
  try{
    const r = document.querySelector('#hubRows .admOpen');
    if(r && r.scrollIntoView) r.scrollIntoView({block:'center'});
    const inp = r && r.querySelector('input[placeholder*="標題"]');
    if(inp) inp.focus();
  }catch(e){}
};
el('hubEditDone').onclick = function(){
  hide('hubEditModal'); renderHubList();
};
el('hvBack').onclick = function(){
  if(hvStack.length > 1){ hvStack.pop(); hvGo(hvStack[hvStack.length-1]); }
};
el('hvHome').onclick = function(){
  const first = hvStack[0] || hvWant;
  if(first){ hvStack = [first]; hvGo(first); }
};
el('hvClose').onclick = hubViewClose;
if(el('hvPrevItem')) el('hvPrevItem').onclick = function(){ hvStepItem(-1); };
if(el('hvNextItem')) el('hvNextItem').onclick = function(){ hvStepItem(1); };
if(el('hvmFullPrev')) el('hvmFullPrev').onclick = function(){ hvStepItem(-1); };
if(el('hvmFullNext')) el('hvmFullNext').onclick = function(){ hvStepItem(1); };
/* ⚠ 佢唔一定會撳 ✕：熄畫面、切走去第二個 app、閂 browser 都會離開。
   冇呢兩句，嗰啲情況就只會留低一條「入咗」，永遠冇「睇咗幾耐」。 */
window.addEventListener('pagehide', hvLogClose);
document.addEventListener('visibilitychange', function(){
  if(document.visibilityState === 'hidden') hvLogClose();
});
el('hvFrame').addEventListener('load', hvOnLoad);
/* Esc 閂個框。用 capture 兼 stopPropagation：唔係嘅話下面嗰啲 Esc handler
   會順手連學習角個 modal 都閂埋，佢撳一下 Esc 就一路彈返出時間表。 */
document.addEventListener('keydown', function(e){
  const v = el('hubView');
  if(!v || !v.classList.contains('show')) return;
  if(e.key === 'Escape'){
    e.stopPropagation(); e.preventDefault();
    if(HVM.active && HVM.full){ hvmSetFull(false); return; }
    hubViewClose();
    return;
  }
  if((e.key === 'b' || e.key === 'B') && HVM.active && HVM.kind === 'video' && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')){
    const vid = el('hvVideo'), trks = vid && vid.audioTracks;
    if(trks && trks.length > 1){
      let cur = 0; for(let i = 0; i < trks.length; i++) if(trks[i].enabled) cur = i;
      e.preventDefault();
      hvmSelectTrack((cur + 1) % trks.length);
    }else if(HVM.altReady){
      e.preventDefault();
      hvmSelectAlt(!HVM.altActive);
    }
  }
}, true);
})();


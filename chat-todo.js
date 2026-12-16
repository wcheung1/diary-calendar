/* =========================================================================
   chat-todo.js — 💬 傾偈、上網查資料、📷 相機／睇相、📋 待辦、❓ 我唔識撳與匯出
   2026-12-16e 第三期分檔架構：透過 window.APP 共用底層與排程能力（同步修正待辦編輯與通告改名遇同步回音變孤兒）
   ========================================================================= */
(function(){
'use strict';
const APP = window.APP;
if(!APP || !APP._aiCoreReady || !APP._hwPlannerReady) throw new Error('ai-core.js 或 hw-planner.js 未載入');
const $ = APP.$, CHAT_MAX_DEFAULT = APP.CHAT_MAX_DEFAULT, PERSONA_KID = APP.PERSONA_KID,
      SR = APP.SR, TYPE_NAME = APP.TYPE_NAME, aiCancel = APP.aiCancel, cacheNote = APP.cacheNote,
      callAI = APP.callAI, callAIJSON = APP.callAIJSON, cfg = APP.cfg, cfgReady = APP.cfgReady,
      cfgSave = APP.cfgSave, clean = APP.clean, copyPlainText = APP.copyPlainText,
      copyRichForWord = APP.copyRichForWord, ctxText = APP.ctxText, currentSlotEvents = APP.currentSlotEvents,
      ensureAI = APP.ensureAI, fmtStamp = APP.fmtStamp, genRules = APP.genRules, grabJSON = APP.grabJSON,
      isGuestNow = APP.isGuestNow, logPush = APP.logPush, makeCopyBtn = APP.makeCopyBtn,
      makePlanStream = APP.makePlanStream, makeStreamView = APP.makeStreamView, makeTTSBtn = APP.makeTTSBtn,
      mdToWhatsApp = APP.mdToWhatsApp, mdToWordHtml = APP.mdToWordHtml, nowISO = APP.nowISO,
      personaBlock = APP.personaBlock, saveTextFile = APP.saveTextFile, setStatus = APP.setStatus,
      short = APP.short, switchTab = APP.switchTab, ttsPrime = APP.ttsPrime,
      ttsSpeak = APP.ttsSpeak, ttsStop = APP.ttsStop;
function toast(m){ if(typeof window.toast === 'function') return window.toast(m); }

/* =========================================================
   💬 Chat 模式（Section 12）
   特色：
   - 自由對話，多輪來回，唔強制 JSON
   - 對話記錄只存喺記憶體（chatHistory），唔入 Data Log，關 browser 即消失
   - 「請幫我計劃未來 24 小時嘅行事曆」快速掣
   - 可以一鍵將偏好提煉去 General Rules
   - 可以一鍵將 AI 草擬送去排程 tab 正式加入行事曆
========================================================= */
const SYS_CHAT = [
'你係用戶嘅廣東話傾偈伙伴，同佢自由討論日程、時間規劃，甚至闲話家常。',
'',
'規則：',
'1) 所有輸出一律用繁體中文（嚴禁簡體字），廣東話口語，親切自然。',
'2) 用 Markdown 排版：可以用標題、列表、表格、粗體等等令內容清晰。',
'3) 呢個係「討論模式」，唔需要輸出 JSON。直接用文字回覆就得。',
'4) 如果用戶想你幫佢規劃／草擬時間表，你可以喺度用文字或者 Markdown 表格列出席草擬。討論到大家都滿意，佢會撳「正式排落行事曆」將你嘅草擬轉做正式項目。',
'5) 如果傾到用戶嘅偏好／習慣／規則（例如「我夜晚 11 點後就瞓」），可以主動建議：「呢個偏好好重要，要唔要我幫你加落 General Rules？」',
'6) 可以參考下面嘅用戶資料（行事曆、習慣統計、General Rules、最近對話）嚟俾意見，令建議更貼身。',
'7) 冇需要勉強將每句嘢扯去排程；用戶想閒聊就陪佢傾。',
'8) 唔好排已經過去嘅時間。建議嗰陣要考慮用戶現有嘅將來項目，避免撞時間。'
].join('\n');

let chatHistory = [];   // 只存記憶體：{role, content, at}
const chatInput = $('chatInput');
const chatHist = $('chatHist');
let chatBusy = false;


function renderChat(){
  chatHist.innerHTML = '';
  if(!chatHistory.length){
    const e = document.createElement('div');
    e.className = 'chatMsg sys';
    e.textContent = '👋 喺度同我傾偈啦！可以用下面嘅快速掣，或者直接打字。\n（對話記錄唔會儲存，關 browser 即消失。）';
    chatHist.appendChild(e);
    return;
  }
  chatHistory.forEach(m=>{
    /* 用 chatRow 包裝：bubble + copy bar */
    const row = document.createElement('div');
    row.className = 'chatRow ' + (m.role==='user'?'user':(m.role==='assistant'?'ai':'sys'));
    const bubble = document.createElement('div');
    bubble.className = 'chatMsg ' + (m.role==='user'?'user':(m.role==='assistant'?'ai':'sys'));
    const isAI = (m.role==='assistant');
    if(m.role==='user'){
      if(m.imgs && m.imgs.length){
        const iw = document.createElement('div'); iw.className = 'msgImgs';
        m.imgs.forEach(function(u){ const im = document.createElement('img'); im.src = u; iw.appendChild(im); });
        bubble.appendChild(iw);
      }
      const tx = document.createElement('div'); tx.textContent = m.content; bubble.appendChild(tx);
    } else if(isAI && m.error){
      /* 出錯嗰個回合。留返喺畫面度，等匯出嗰陣有得倒。 */
      row.className = 'chatRow sys';
      bubble.className = 'chatMsg sys errSlot';
      /* ⚠ 訪客模式：唔准將「死喺 CORS 預檢」呢啲原文掟俾佢睇。佢七歲，而且好多時係聽。
         2026-09-20 嗰份 log 入面有 8 轉係呢種，之後佢自己學識咗打「这下你work5work」試機。
         全文照舊入 Data Log（下面 logPush 嗰度），爹哋一個字都唔會少。 */
      bubble.textContent = document.body.classList.contains('readonly')
        ? '⚠ 我而家連唔到我個腦，唔關你事。你可以等陣再試多次，或者搵爹哋幫手撳一下。'
        : '⚠ 呢一轉出咗錯：' + m.error;
    } else if(isAI){
      bubble.innerHTML = mdToHtml(m.content);
      /* 主人模式：答完之後推理過程唔會消失——摺埋喺答案上面，撳開就睇返到成個思考流程。
         訪客模式唔顯示（CSS body.readonly 嗰邊仲有多一重保險）。 */
      if(m.think && !document.body.classList.contains('readonly')){
        const det = document.createElement('details');
        det.className = 'chatThinkKeep';
        const sum = document.createElement('summary');
        sum.textContent = '🧠 推理過程（撳開睇返佢當時點諗）';
        const tk = document.createElement('div');
        tk.className = 'tk';
        tk.textContent = m.think;
        det.appendChild(sum); det.appendChild(tk);
        bubble.insertBefore(det, bubble.firstChild);
      }
    } else {
      bubble.textContent = m.content;
    }
    row.appendChild(bubble);
    /* 複製功能列 */
    const bar = document.createElement('div');
    bar.className = 'chatCopyBar';
    if(m.role==='user'){
      /* 用戶訊息：一個複製掣（純文字） */
      bar.appendChild(makeTTSBtn(m.content, '🔊 讀', bubble));
      bar.appendChild(makeCopyBtn('📋 複製', '複製純文字', ()=>copyPlainText(m.content)));
    } else if(isAI){
      /* AI 訊息：三個掣 —— 純文字、Word 格式、WhatsApp 格式 */
      bar.appendChild(makeTTSBtn(m.content, '🔊 讀', bubble));
      bar.appendChild(makeCopyBtn('📋 文字', '複製純文字（Markdown 原文）', ()=>copyPlainText(m.content)));
      bar.appendChild(makeCopyBtn('📝 Word', '複製成富格式，貼上 Microsoft Word 保留表格、粗體等格式', ()=>copyRichForWord(mdToWordHtml(m.content), m.content)));
      bar.appendChild(makeCopyBtn('💬 WhatsApp', '轉做 WhatsApp 格式（*粗體*、_斜體_ 等）再複製', ()=>copyPlainText(mdToWhatsApp(m.content))));
    }
    row.appendChild(bar);
    chatHist.appendChild(row);
  });
  chatHist.scrollTop = chatHist.scrollHeight;
}


/* ===== 🔍 上網查資料：維基百科 + Fandom =====
   兩個都係 MediaWiki，加 origin=* 就支援跨域（CORS），唔使 API key、唔使錢，
   GitHub Pages 直接叫得。GLM Coding Plan 嘅 web search 係行 MCP 嗰條路，
   靜態網頁叫唔到，所以呢度自己實作。 */
const WIKI_SITES = [
  {name:'中文維基百科',       api:'https://zh.wikipedia.org/w/api.php'},
  {name:'English Wikipedia', api:'https://en.wikipedia.org/w/api.php'}
];
const SEARCH_MAX_ROUNDS = 4;   /* 由 2 加到 4：搜尋→讀官網→讀分頁，兩轮根本挖唔到底 */
const SEARCH_MAX_JOBS   = 3;   /* 一轮最多查三樣嘢 */

function fandomApi(sub){
  const s = String(sub||'').trim().toLowerCase().replace(/[^a-z0-9-]/g,'');
  return s ? 'https://'+s+'.fandom.com/api.php' : '';
}

async function mwCall(api, params, ms){
  const u = new URL(api);
  const p = Object.assign({format:'json', formatversion:'2', origin:'*'}, params);
  Object.keys(p).forEach(function(k){ u.searchParams.set(k, String(p[k])); });
  const ctl = new AbortController();
  const t = setTimeout(function(){ ctl.abort(); }, ms||14000);
  try{
    const res = await fetch(u.toString(), {method:'GET', signal:ctl.signal});
    if(!res.ok) throw new Error('HTTP '+res.status);
    return await res.json();
  } finally { clearTimeout(t); }
}

/* 攞一篇條目嘅純文字。先試 TextExtracts；有啲 Fandom wiki 冇裝呢個 extension，
   就 fallback 去攞 HTML 再自己剝走表格、註腳。 */
async function mwPlainText(api, title){
  try{
    const e = await mwCall(api, {action:'query', prop:'extracts', explaintext:1, redirects:1, titles:title});
    const pg = (((e.query||{}).pages)||[])[0];
    if(pg && pg.extract && pg.extract.length > 80) return pg.extract;
  }catch(err){}
  try{
    const r = await mwCall(api, {action:'parse', page:title, prop:'text', redirects:1});
    const html = ((r.parse||{}).text) || '';
    if(!html) return '';
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('table, sup, style, script, figure, aside, .reference, .navbox, .infobox, .portable-infobox, .toc, .mw-editsection').forEach(function(n){ n.remove(); });
    const parts = [];
    doc.querySelectorAll('h2, h3, p, li').forEach(function(n){
      const t = (n.textContent||'').replace(/\s+/g,' ').trim();
      if(!t) return;
      if(/^H[23]$/i.test(n.tagName)) parts.push('\n== '+t+' ==\n');
      else if(t.length > 25) parts.push(t);
    });
    return parts.join('\n');
  }catch(err){}
  return '';
}

/* 條目成篇好長，塞晒俾 model 會爆 token。呢度按「同查詢詞夾唔夾」揀返幾段。 */
function condenseWiki(text, query, cap){
  cap = cap || 2600;
  const lines = String(text||'').split('\n');
  const secs = []; let cur = {h:'', body:[]};
  lines.forEach(function(ln){
    const m = ln.match(/^\s*(={2,6})\s*(.+?)\s*\1\s*$/);
    if(m){ if(cur.body.length) secs.push(cur); cur = {h:m[2], body:[]}; }
    else if(ln.trim()) cur.body.push(ln.trim());
  });
  if(cur.body.length) secs.push(cur);
  if(!secs.length) return String(text||'').slice(0, cap);
  const keys = (String(query||'').toLowerCase().match(/[a-z0-9]{2,}|[\u4e00-\u9fff]/g) || []);
  /* 想搵一句對白嗰陣，之前一定執唔到。點解：加分名單淨係有劇情類，
     而對白全部住喺【Quotes】嗰段度，分低，一到字數上限就俾人剪走。
     實測就係咁搞到紅心皇后嗰句對白查極都話搵唔到。
     查詞夠長（四個英文字以上，多數即係整句掟落嚟）就當佢想要原文，引言段大幅加分。 */
  const QUOTE_H = /quotes?|quotations?|dialogue|語錄|名言|對白|引言|金句|台詞/i;
  const wantQuote = (String(query||'').match(/[a-z][a-z''-]+/gi) || []).length >= 4;
  const scored = secs.map(function(s, i){
    const low = (s.h+' '+s.body.join(' ')).toLowerCase();
    let sc = 0;
    keys.forEach(function(k){ if(low.indexOf(k) >= 0) sc++; });
    if(/劇情|情節|故事|角色|生平|簡介|plot|synopsis|summary|biography|history/i.test(s.h)) sc += 3;
    if(QUOTE_H.test(s.h)) sc += wantQuote ? 8 : 3;
    if(i === 0) sc += 5;                    /* 開頭嗰段一定要留 */
    return {s:s, sc:sc, i:i};
  }).sort(function(a,b){ return b.sc - a.sc || a.i - b.i; });
  const picked = []; let used = 0;
  for(let k = 0; k < scored.length; k++){
    const s = scored[k].s;
    const blk = (s.h ? '【'+s.h+'】\n' : '') + s.body.join('\n');
    if(used + blk.length > cap){ if(!picked.length) return blk.slice(0, cap); break; }
    picked.push({i:scored[k].i, blk:blk}); used += blk.length;
  }
  picked.sort(function(a,b){ return a.i - b.i; });          /* 揀完之後，照返原文次序排 */
  return picked.map(function(x){ return x.blk; }).join('\n\n');
}

/* 一句完整嘅句子掟落 MediaWiki 搜尋，多數係零結果——佢係搵條目，唔係搵句子。
   零結果唔代表冇，所以退一步再搜：先淨係留最長嗰幾個詞，再唔得就留頭兩個詞。
   冇咗呢層，個 AI 一搜唔中就會報「搵唔到」收工，然後叫細路懷疑自己記錯。 */
function searchFallbacks(query){
  const q = String(query||'').trim();
  const raw = q.match(/[A-Za-z][A-Za-z''-]+|[\u4e00-\u9fff]{2,}/g) || [];
  /* 剷走英文虛詞先揀。唔剷嘅話，最長嗰幾個字好易全部都係 those、think 呢類，
     搵極都唔中；剷完就會浮返 Mummy、blink 呢類真係認得出條目嘅字。 */
  const STOP = /^(you|your|yours|the|a|an|and|or|but|if|of|to|in|on|at|is|are|was|were|be|been|being|will|would|shall|should|can|could|may|might|must|just|like|did|do|does|done|i|me|my|mine|he|him|his|she|her|hers|it|its|they|them|their|we|us|our|that|this|those|these|with|for|from|as|so|not|no|nor|then|than|there|here|what|when|where|who|whom|how|why|all|any|some|about|into|over|out|up|down|too|very|now|got|get|going)$/i;
  const words = raw.filter(function(w){ return !STOP.test(w); });
  const out = [];
  if(words.length > 3){
    const top = words.slice().sort(function(a,b){ return b.length - a.length; }).slice(0,4);
    out.push(words.filter(function(w){ return top.indexOf(w) >= 0; }).join(' '));
  }
  if(words.length > 1) out.push(words.slice(0,2).join(' '));
  return out.filter(function(x,i,a){ return x && x !== q && a.indexOf(x) === i; });
}
async function mwSearchTitles(api, query, limit){
  const tries = [String(query||'')].concat(searchFallbacks(query));
  for(let i = 0; i < tries.length; i++){
    const s = await mwCall(api, {action:'query', list:'search',
                                 srsearch:tries[i], srlimit:(limit||2), srprop:''});
    const t = (((s.query||{}).search)||[]).map(function(x){ return x.title; });
    if(t.length) return {titles:t, used:tries[i]};
  }
  return {titles:[], used:String(query||'')};
}

async function lookupWiki(query){
  const chunks = [];
  for(let i = 0; i < WIKI_SITES.length; i++){
    const site = WIKI_SITES[i];
    try{
      const hit = await mwSearchTitles(site.api, query, 2);
      const titles = hit.titles;
      for(let j = 0; j < titles.length; j++){
        const txt = await mwPlainText(site.api, titles[j]);
        if(txt) chunks.push('◆ 來源：'+site.name+'〈'+titles[j]+'〉\n'+condenseWiki(txt, query, 2400));
      }
    }catch(err){ chunks.push('◆ '+site.name+'：查唔到（'+(err.message||err)+'）'); }
    if(chunks.length >= 2) break;   /* 中文維基有貨就唔使再查英文 */
  }
  return chunks;
}

async function lookupFandom(sub, query){
  const api = fandomApi(sub);
  if(!api) return ['◆ Fandom 網站代號唔啱，請用英文細楷，例如 disney、aliceinwonderland。'];
  try{
    const hit = await mwSearchTitles(api, query, 3);
    const titles = hit.titles;
    if(!titles.length) return ['◆ '+sub+'.fandom.com 用「'+query+'」同埋退返簡短嘅查詞都搵唔到條目。'
      + '呢個係「我搵唔到」，唔係「呢樣嘢冇」——換過一個網站代號、或者用角色名加「語錄」／「quotes」再試一次。'];
    const out = [];
    for(let j = 0; j < titles.length; j++){
      const txt = await mwPlainText(api, titles[j]);
      if(txt) out.push('◆ 來源：'+sub+'.fandom.com〈'+titles[j]+'〉\n'+condenseWiki(txt, query, 2600));
    }
    return out.length ? out : ['◆ '+sub+'.fandom.com 搵到條目但攞唔到內容。'];
  }catch(err){
    return ['◆ '+sub+'.fandom.com 查唔到（'+(err.message||err)+'）。呢個代號可能唔存在，試下第二個，或者改用 [[SEARCH: …]]。'];
  }
}

/* ===== 🌐 真・上網搜尋（Jina Reader s.jina.ai）=====
   維基同 Fandom 查唔到嘅嘢——香港邊間商場有咩餐廳、營業時間、時事——靠呢個。
   點解揀 Jina：實測佢 CORS 通得過瀏覽器直接 call（純靜態 HTML 冇 server 都用到），
   而且佢會將頭幾個結果嘅正文一次過攞埋返嚟，唔使再 fetch 多轮先讀到內容。
   要條 key：匿名 call 會俾 401。免費 key 喺 jina.ai 攞，唔使信用卡。 */
/* s.jina.ai 歷年有過三種叫法，而家官方文檔寫嘅係 GET /search。
   我第一版用咗 `/?q=` 嗰種，返 500。所以呢度逐種試，邊種通就用邊種。
   500 唔係 key 嘅問題（key 唔啱會覆 401），係打錯咗門口。 */
function azWebUrls(query){
  const q = encodeURIComponent(query);
  return [
    'https://s.jina.ai/search?q=' + q,   /* 官方文檔嘅 SearcherHost endpoint */
    'https://s.jina.ai/' + q,            /* 舊式：查詢詞直接擺喺 path */
    'https://s.jina.ai/?q=' + q          /* 最舊嗰種 */
  ];
}

async function lookupWeb(query){
  const key = String(cfg().webKey||'').trim();
  if(!key){
    return ['◆ 未設定上網搜尋。撳「⚙ AI 設定」填 Jina API Key（免費，jina.ai 攞，唔使信用卡）先用得到。'];
  }
  const urls = azWebUrls(query);
  let lastErr = '';
  for(let i = 0; i < urls.length; i++){
    const ctl = (typeof AbortController!=='undefined') ? new AbortController() : null;
    const timer = ctl ? setTimeout(()=>{ try{ ctl.abort(); }catch(e){} }, 45000) : 0;
    try{
      const r = await fetch(urls[i], {
        headers:{
          'Accept':'application/json',
          'Authorization':'Bearer ' + key,
          /* 提速：預設會開個真瀏覽器行晒每個結果嘅 JS，實測要成廿秒。
             direct 係唔行 JS 直接攞 HTML，快好多；對商場官網、新聞、餐廳資料呢類
             靜態內容係夠用嘅。 */
          'X-Engine':'direct',
          /* 順手叫佢自己剪短，唔好成篇掟返嚟先由我哋剪 */
          'X-Max-Tokens':'4000'
        },
        signal: ctl ? ctl.signal : undefined
      });
      if(timer) clearTimeout(timer);

      /* 401／402／429 係帳戶問題，唔使再試其他 URL，即刻講返俾用戶知 */
      if(r.status === 401) return ['◆ 上網搜尋：條 Jina key 唔啱或者已經失效（401）。去「⚙ AI 設定」換過條。'];
      if(r.status === 402) return ['◆ 上網搜尋：Jina 免費 token 用完咗（402）。上 jina.ai 睇下個額度。'];
      if(r.status === 429) return ['◆ 上網搜尋：一時間查得太密（429），隔陣先再試。'];

      if(!r.ok){
        lastErr = 'HTTP ' + r.status + '（' + urls[i].split('?')[0].replace('https://','') + '）';
        try{ const t = await r.text(); if(t) lastErr += '：' + short(t, 200); }catch(e){}
        continue;                                   /* 換下一種 endpoint 再試 */
      }

      const txt = await r.text();
      let items = [];
      try{
        const j = JSON.parse(txt);
        items = j.data || j.results || (Array.isArray(j) ? j : []);
      }catch(e){
        /* 有時佢會直接回 markdown 純文字，唔係 JSON。照用得。 */
        if(txt.trim()) return ['◆ 上網搵到（' + esc(query) + '）：\n' + short(txt.trim(), 3000)];
      }
      if(!items.length){ lastErr = '呢個 endpoint 覆咗 200 但冇結果'; continue; }

      /* 淨係要頭三條，每條剪到 1200 字：全文照塞會即刻爆 token 上限。 */
      return items.slice(0,3).map(function(x){
        const title = x.title || x.url || '（冇標題）';
        const body  = String(x.content || x.description || x.snippet || '').replace(/\n{3,}/g,'\n\n').trim();
        return '◆ 來源：' + title + (x.url ? '\n' + x.url : '') + '\n' + short(body, 1200);
      });
    }catch(err){
      if(timer) clearTimeout(timer);
      lastErr = String(err && err.message || err);
    }
  }
  return ['◆ 上網搜尋失敗。試晒 ' + urls.length + ' 種叫法都唔得，最後一個錯誤：' + lastErr];
}

/* 讀一版指定嘅網頁（r.jina.ai）。
   點解一定要有呢樣：淨係得搜尋嘅話，AI 搵到 airside.com.hk 個主頁就冇符——
   佢見到有條 /shopping 嘅 link，但跟唔入去，於是就報告「網上冇目錄」收工。
   有咗呢個工具，佢就可以由搜尋結果跟住條 link 一層一層挖落去。
   同 [[WEB]] 共用同一條 Jina key。 */
async function lookupRead(url){
  const key = String(cfg().webKey||'').trim();
  if(!key) return ['◆ 未設定上網搜尋，讀唔到網頁。'];
  let u = String(url||'').trim();
  if(!/^https?:\/\//i.test(u)) u = 'https://' + u.replace(/^\/+/,'');
  const ctl = (typeof AbortController!=='undefined') ? new AbortController() : null;
  const timer = ctl ? setTimeout(()=>{ try{ ctl.abort(); }catch(e){} }, 45000) : 0;
  try{
    const r = await fetch('https://r.jina.ai/' + u, {
      headers:{
        'Authorization':'Bearer ' + key,
        'X-Engine':'direct',
        'X-Max-Tokens':'6000',
        /* 要埋成版嘅連結：AI 靠呢啲 link 決定下一版讀邊度 */
        'X-With-Links-Summary':'true'
      },
      signal: ctl ? ctl.signal : undefined
    });
    if(timer) clearTimeout(timer);
    if(r.status === 401) return ['◆ 讀網頁：Jina key 唔啱（401）。'];
    if(r.status === 402) return ['◆ 讀網頁：Jina 額度用完（402）。'];
    if(!r.ok) return ['◆ 讀唔到呢版嘢（HTTP ' + r.status + '）：' + u];
    const t = (await r.text()).trim();
    if(!t) return ['◆ 呢版嘢冇內容：' + u];
    return ['◆ 網頁內容（' + u + '）\n' + short(t, 6000)];
  }catch(err){
    if(timer) clearTimeout(timer);
    return ['◆ 讀網頁失敗（' + (err.message||err) + '）：' + u];
  }
}

/* ===== [[LOG]]：查自己個 Data Log =====
   家長會將背景資料（例如「星期六個 camp 要帶乜」）直接寫入 Data Log，
   但傾偈嘅 context 平時只夾最近 14 條、每條剪剩 220 字——問到細節嘢根本唔夠用。
   所以開多個 [[LOG: 關鍵字]] 工具俾 AI，要用先攞，唔使每一轉都搬成個 log 入去燒 token。
   訪客模式唔開放：Data Log 個 tab 本身就係特登收埋唔俾訪客睇嘅，工具都要跟呢條線。 */
async function lookupLog(q){
  if(typeof isGuestNow === 'function' && isGuestNow()){
    return ['◆ Data Log 訪客模式睇唔到，你冇呢個工具。照用你手上其他資料答。'];
  }
  try{ ensureAI(); }catch(e){}
  /* 記憶體平時只揸住最近嗰批，查之前將雲端成份 log 攞埋落嚟（未登入就本機嗰份已經係全份） */
  try{ if(typeof LogCloud !== 'undefined' && LogCloud && LogCloud.fetchAll) await LogCloud.fetchAll(); }catch(e){}
  const all = (typeof state !== 'undefined' && state && state.ai && Array.isArray(state.ai.log)) ? state.ai.log : [];
  if(!all.length) return ['◆ Data Log 而家係空嘅，一條記錄都未有。'];
  const raw = String(q||'').trim();
  const wantAll = !raw || /^(all|全部|最近|recent)$/i.test(raw);
  const terms = wantAll ? [] : raw.split(/[\s,，、;；|｜/／]+/).filter(Boolean);
  const hitOf = function(x){
    if(!x) return false;
    const s = ((x.text||'') + ' ' + (x.brief||'') + ' ' + (x.q||'') + ' ' + (x.a||'')).toLowerCase();
    return terms.some(function(t){ return s.indexOf(t.toLowerCase()) >= 0; });
  };
  let rows = wantAll ? all.slice() : all.filter(hitOf);
  let note = '';
  if(!rows.length){
    rows = all.slice(-20);
    note = '（成個 Data Log 都搵唔到夾「' + raw + '」嘅記錄。下面係最近 20 條，睇下幫唔幫到手；'
         + '你仲可以換過啲關鍵字——例如件事嘅中文名、英文名、簡稱——再 [[LOG]] 多一次。）\n\n';
  }
  rows = rows.slice(-30);        /* 淨係要最新嗰 30 條相關記錄，唔好一次過搬成本簿 */
  const lines = rows.map(function(x){
    const when = String(x.at||'').replace('T',' ').slice(0,16);
    const typ = (typeof TYPE_NAME !== 'undefined' && TYPE_NAME[x.type]) || x.type || '';
    /* 訪客傾偈嗰啲記錄，text 入面 AI 嗰段剪咗 500 字，但全文其實另外收埋喺 q／a 度 */
    const body = (x.q || x.a) ? ('我：' + (x.q||'') + '\n  AI：' + (x.a||'')) : (x.text||'');
    return '- ' + when + '（' + typ + '）' + short(body, 800);
  });
  return [short(note + '◆ Data Log 記錄（全份共 ' + all.length + ' 條，以下係同「'
    + (wantAll ? '最近' : raw) + '」相關嘅 ' + rows.length + ' 條）：\n' + lines.join('\n'), 14000)];
}

/* ===== 佢幫你改嘅名 =====
   2026-08-17，Charlotte 幫佢改咗個名叫「蹦蹦豬」，仲同佢講「下次會問返你」。
   當時佢答「由而家開始，你嗌蹦蹦豬，我就應你」——呢句橫跨咗 session，
   而佢根本冇跨 session 記憶，即係一句應承唔到嘅嘢（正正係第 136 條講嗰種）。

   有兩條路：教佢唔好應承，或者令句嘢變成真。
   呢件事同「我記住你有 ADHD」唔同——嗰樣真係做唔到，呢樣做得到，
   而且做起上嚟得一個欄位。所以唔好叫佢縮沙，直接令佢記得。
   個名擺喺 state.ai.nick，跟住 Firebase 過機，之後每次都由 ctxText() 餵返俾佢。 */
function nickGet(){
  try{
    const n = (state.ai||{}).nick;
    if(n && typeof n === 'object' && n.name) return n;
  }catch(e){}
  return null;
}
function nickClean(raw){
  return String(raw||'')
    .replace(/[\r\n\t]/g,' ')
    .replace(/[<>{}\[\]|`"'\\\/]/g,'')   /* 擋走標記同 HTML 字元 */
    .replace(/\s{2,}/g,' ')
    .trim()
    .slice(0,12);                          /* 一個名唔使長過十二個字 */
}
function nickSet(raw, by){
  const nm = nickClean(raw);
  if(!nm) return null;
  ensureAI();
  state.ai.nick = {name:nm, at:fmtDate(new Date()), by:by||''};
  return state.ai.nick;
}
/* AI 想記低個名嗰陣出呢個標記，同 [[SEARCH]] 一樣會喺畫面上剝走 */
function reName(){ return /\[\[\s*NAME\s*:\s*([^\]|]{1,24}?)\s*\]\]/gi; }

function reSearch(){ return /\[\[\s*SEARCH\s*:\s*([^\]|]+?)\s*\]\]/gi; }
function reFandom(){ return /\[\[\s*FANDOM\s*:\s*([^|\]]+?)\s*\|\s*([^\]]+?)\s*\]\]/gi; }
function reWeb(){ return /\[\[\s*WEB\s*:\s*([^\]|]+?)\s*\]\]/gi; }
function reRead(){ return /\[\[\s*READ\s*:\s*([^\]|]+?)\s*\]\]/gi; }
function reLog(){ return /\[\[\s*LOG(?:\s*:\s*([^\]|]*?))?\s*\]\]/gi; }
function hasLookup(s){ s=String(s||''); return reSearch().test(s) || reFandom().test(s) || reWeb().test(s) || reRead().test(s) || reLog().test(s); }
function stripLookup(s){ return String(s||'').replace(reSearch(),'').replace(reFandom(),'').replace(reWeb(),'').replace(reRead(),'').replace(reLog(),'').replace(reName(),'').replace(/\n{3,}/g,'\n\n').trim(); }

async function runLookups(text){
  const jobs = []; let m;
  const r1 = reSearch(); while((m = r1.exec(text))) jobs.push({t:'wiki', q:m[1].trim()});
  const r2 = reFandom(); while((m = r2.exec(text))) jobs.push({t:'fandom', sub:m[1].trim(), q:m[2].trim()});
  const r3 = reWeb();    while((m = r3.exec(text))) jobs.push({t:'web', q:m[1].trim()});
  const r4 = reRead();   while((m = r4.exec(text))) jobs.push({t:'read', q:m[1].trim()});
  const r5 = reLog();    while((m = r5.exec(text))) jobs.push({t:'log',  q:String(m[1]||'').trim() || '最近'});
  const out = [];
  for(let i = 0; i < Math.min(jobs.length, SEARCH_MAX_JOBS); i++){
    const j = jobs[i];
    let res;
    try{
      res = (j.t === 'wiki')   ? await lookupWiki(j.q)
          : (j.t === 'fandom') ? await lookupFandom(j.sub, j.q)
          : (j.t === 'read')   ? await lookupRead(j.q)
          : (j.t === 'log')    ? await lookupLog(j.q)
          :                      await lookupWeb(j.q);
    }
    catch(err){ res = ['◆ 查嘅時候出錯：'+(err.message||err)]; }
    out.push('▼ 你查嘅係「'+j.q+'」\n' + (res.length ? res.join('\n\n') : '（搵唔到相關資料）'));
  }
  return out.join('\n\n────────────────\n\n') || '（今次冇查到任何嘢）';
}

function searchNote(){
  const c = cfg();
  const guest = (typeof isGuestNow === 'function') ? isGuestNow() : false;
  /* 訪客模式（Charlotte）可以獨立熄咗上網搜尋：
     維基同 Fandom 係編輯過嘅百科，[[WEB]] 攞返嚟嘅係整個互聯網。 */
  const hasWeb = !!String(c.webKey||'').trim() && (!guest || c.webGuest !== false);
  return [
'【你識得上網查資料】',
'· 你有查資料工具，可以查維基百科、Fandom（電影、動畫、遊戲、卡通嘅專門百科）'
  + (hasWeb ? '，同埋真正嘅互聯網搜尋。' : '。'),
'· 想查嘅時候，成個回應淨係輸出標記，唔好寫任何其他字：',
'    [[SEARCH: 查詢詞]]                  ← 查維基百科（會自動查中文同英文）',
'    [[FANDOM: 網站代號 | 查詢詞]]        ← 查 Fandom，代號例如 disney、aliceinwonderland、wicked、pokemon、marvel',
(guest ? '' : '    [[LOG: 關鍵字]]                    ← 查你哋屋企個 Data Log（家長寫低嘅背景資料、糾正、過往對話記錄）'),
(hasWeb
  ? '    [[WEB: 查詢詞]]                     ← 上網搜尋，會攞返頭三個結果嘅正文'
  : '    （上網搜尋而家冇開：所以你冇 [[WEB]] 呢個工具。）'),
(hasWeb
  ? '    [[READ: 網址]]                      ← 開一版指定嘅網頁嚟睇，連埋成版嘅連結一齊攞返'
  : ''),
'· 一次最多三個標記。出標記嗰個回應用戶係睇唔到嘅，所以唔好喺入面同佢傾偈、唔好講「等我查下先」。',
'· 系統查完會將資料交返俾你，你先至用返平時嘅語氣答佢。',
'',
'【揀邊個工具 —— 由上而下行，啱咗就唔好再落去】',
(guest ? '' : '⓪ 「你哋屋企自己嘅嘢」——某個活動要帶乜／準備乜、報咗咩班、邊個負責、屋企人之前交代過嘅背景——上網一定查唔到，要用 [[LOG: 關鍵字]] 查 Data Log。'
  + '家長會將背景資料直接寫入 Data Log，所以答呢類細節之前必須先查一次，唔准淨係望住行事曆個時間表靠估作答。'
  + '關鍵字用返件事個名（例如 camp、露營、泳班），中英文都試埋。查完真係冇，先可以話 Data Log 冇記錄，然後問返用戶攞資料，唔好自己作。'),
'① 電影、動畫、卡通、遊戲、童話嘅劇情、角色、設定細節 → [[FANDOM]]。呢啲嘢 Fandom 寫得最深最齊。',
'② 人物、地方、歷史、科學、書、已經定型嘅事實 → [[SEARCH]]（維基百科）。',
(hasWeb
  ? '③ 淨係「而家嘅實況」先至用 [[WEB]]：香港邊間商場有咩舖頭同餐廳、營業時間、價錢、今日天氣、交通、學校收生消息、近期新聞。'
  : '③ 「而家嘅實況」——商場有咩餐廳、營業時間、價錢、天氣、交通——你冇工具查得到。呢類問題唔准估，要老實講你查唔到，叫佢自己上官網或者問大人。'),
(hasWeb
  ? '· [[WEB]] 慢好多，又會用緊用戶啲配額，所以①②做得到嘅嘢唔好用佢。例如問《愛麗絲夢遊仙境》有咩角色，應該用 [[FANDOM: aliceinwonderland | 角色]]；問「AIRSIDE 有咩餐廳」就一定要 [[WEB]]，因為維基同 Fandom 一定冇。'
  : ''),
(hasWeb
  ? '· 查香港嘅嘢，查詢詞要夾埋地區同年份，例如「AIRSIDE 啟德 餐廳 2026」好過淨係打「AIRSIDE」。查完之後，講返你係邊個網站見到，等用戶知件事有幾可靠。'
  : ''),
(hasWeb ? '' : ''),
(hasWeb ? '【搜尋紀律 —— 呢幾條係你最容易失手嘅地方】' : ''),
(hasWeb
  ? 'S1) 用戶打「search 下」「幫我搵下」「查下」，呢個就係明文叫你查，唔使你判斷應唔應該查。即刻出標記，唔好用記憶答、唔好反問佢想查咩。'
  : ''),
(hasWeb
  ? 'S2) 查詢詞唔好淨係打個名。「AIRSIDE」只會攞返個主頁。要將你真正想知嗰樣夾埋落去：「AIRSIDE 樓層 商戶名單」「AIRSIDE 3樓 有咩舖」「AIRSIDE 書店 幾樓」「AIRSIDE 中庭 展覽」。一次過出兩三個唔同角度嘅查詢詞，好過出一個然後等失望。'
  : ''),
(hasWeb
  ? 'S3) 查詢詞可以估，因為估錯嘅成本係零。你懷疑個商場有書店，就直接查「AIRSIDE 書店」——有就搵到，冇就知道冇。呢個叫查證，唔係作嘢。但係「估完唔查、直接寫落答案度」就一定唔准。'
  : ''),
(hasWeb
  ? 'S4) 攞到主頁、目錄頁、或者一堆連結，唔等於查完。呢個係中途站。揀返最有機會嗰條 link 出 [[READ: 網址]] 跟入去，例如見到 airside.com.hk 有 /shopping、/dining、/whats-on，就逐個讀。一次搜尋唔中就換字眼再嚟，唔好搜一次就投降。'
  : ''),
(hasWeb
  ? 'S5) 「網上冇呢啲資料」呢句，九成九係假嘅——商場一定會將自己啲舖頭同活動放上網，唔係就冇人幫襯。你真正想講嘅係「我搵極都搵唔到」，咁就要照講「我試咗邊幾種查法、都搵唔到」，唔好將自己搵唔到講成世界上冇。'
  : ''),
(hasWeb
  ? 'S6) 唔准俾一啲用戶企喺現場已經見到嘅答案。叫一個企喺商場入面嘅人「望一望樓層指南牌」，等於冇答。佢問你，就係因為佢想要塊指南牌以外嘅嘢。'
  : ''),
(hasWeb
  ? 'S7) 真係查唔到，就承認查唔到，然後即刻轉去你做得到嗰樣：用你手上有嘅嘢（佢一家人嘅狀態、時間、兩個女嘅需要）幫佢判斷點行。承認一句就夠，唔好寫成一段道歉。'
  : ''),
(hasWeb
  ? '· 查返嚟嘅資料如果自相矛盾，或者明顯係舊嘅，要講出嚟，唔好扮晒肯定。網上啲舖頭資料好易過時，涉及開唔開門、幾點閂呢類，提用戶去到之前最好打個電話。'
  : ''),
'',
'【查唔到嗰陣點做 —— [[FANDOM]] 同 [[SEARCH]] 一樣要守】',
'F1) 查詞唔好將成句嘢掟落去。兩個工具都係搵「條目」，唔係搵「句子」。想搵一句對白，要查「角色名 語錄」或者「角色名 quotes」；想搵一個場口，要查「角色名」或者「套戲個名」，然後喺攞返嚟嘅內文度搵。',
'F2) 一次唔中就換角度再試，唔准搜一次就收工。你一個回應有三個標記額度，一次過出兩三個唔同角度嘅查詞，好過出一個然後失望。',
'F3) 「我搵唔到」唔等於「呢樣嘢唔存在」。你最多只可以講「我查極都搵唔到」。唔准掉轉頭叫佢懷疑自己記錯、撈亂咗第二套戲——佢愈肯定自己見過，你就愈要當佢見過（人格設定第 35、36 條）。實際出過事：佢引咗一句紅心皇后嘅對白，你查唔到就叫佢諗下係咪撈亂咗《綠野仙蹤》，其實嗰句係真嘅，係你查漏。',
'',
'· 應該查嘅：電影／劇集／書／遊戲嘅劇情同角色細節、時事、日期、數字、邊個係邊個、任何你唔夠肯定嘅事實。寧願查多過估錯。',
'· 唔使查嘅：日常常識、科學原理、佢自己嘅生活同感受、你本身好肯定嘅嘢。',
'· 查完之後直接講內容就得，唔好喺答案入面講「我查咗維基百科」呢啲技術細節，除非佢問你點解知。',
'· 如果查完仲係搵唔到，唔好就咁話「我查唔到」收工，要跟返人格設定入面「唔准就咁話唔知」嗰一節，照樣用邏輯推理答佢。'
  ].filter(Boolean).join('\n');
}

/* ============ 傾偈附圖 ============
   ① 一次最多 3 張。相唔同文字：每張入到 model 度都係幾百到過千個 token，
      三張已經夠佢睇清楚一版工作紙／一個場景，再多就係燒錢多過幫到手。
   ② 送出之前一律縮到最長邊 1024px、JPEG 0.8。手機影出嚟隨時 4000px、5MB，
      直接掟上去係貴幾倍而答案唔會好過。
   ③ 舊相只保留最近 3 個有相嘅回合，再舊嘅喺送去 API 嗰陣拆走，
      唔係傾得耐條數會愈滾愈大。 */
const CHAT_IMG_MAX = 3;          /* 一次最多幾多張 */
const CHAT_IMG_PX  = 1024;       /* 縮到最長邊幾多 px */
const CHAT_IMG_KEEP = 3;         /* 送去 API 時，保留最近幾多個有相嘅回合 */

let chatImgs = [];               /* 而家等緊送出嗰批（dataURL，可能已經剪過） */
/* 同一個 index 對住上面：剪之前嗰張原相。
   點解要留：剪錯咗想由頭嚟過嘅話，冇原相就要再影一次，而再影一次係要計額度嘅。
   ⚠ 兩條 array 一定要一齊郁。所以下面四個 helper 係唯一入口，
     唔准喺其他地方直接 push／splice——一漏就會「剪咗 A 出咗 B」，而且冇聲出。 */
let chatImgsRaw = [];
function imgAdd(url, raw){ chatImgs.push(url); chatImgsRaw.push(raw || url); }
function imgSet(i, url){ if(i >= 0 && i < chatImgs.length) chatImgs[i] = url; }
function imgDel(i){ chatImgs.splice(i, 1); chatImgsRaw.splice(i, 1); }
function imgClear(){ chatImgs = []; chatImgsRaw = []; }

function shrinkImage(file){
  return new Promise(function(res, rej){
    const fr = new FileReader();
    fr.onerror = function(){ rej(new Error('讀唔到個檔')); };
    fr.onload = function(){
      const im = new Image();
      im.onerror = function(){ rej(new Error('唔係一張相嚟')); };
      im.onload = function(){
        let w = im.naturalWidth, h = im.naturalHeight;
        const sc = Math.min(1, CHAT_IMG_PX / Math.max(w, h));
        w = Math.round(w * sc); h = Math.round(h * sc);
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(im, 0, 0, w, h);
        res(cv.toDataURL('image/jpeg', 0.8));
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
function renderChatImgs(){
  const box = $('chatImgs'); if(!box) return;
  box.innerHTML = '';
  chatImgs.forEach(function(u, i){
    const d = document.createElement('div'); d.className = 'chatThumb';
    const im = document.createElement('img'); im.src = u; d.appendChild(im);
    const x = document.createElement('button'); x.textContent = '✕'; x.title = '唔要呢張';
    x.className = 'thX';
    x.onclick = ()=>{ imgDel(i); renderChatImgs(); };
    d.appendChild(x);
    /* ✂ 由原相嚟剪，唔係由已經剪過嗰張再剪落去——
       否則剪兩次就變咗剪好細嘅一忽，而且冇得返轉頭。 */
    const cb = document.createElement('button');
    cb.className = 'thCrop'; cb.textContent = '✂'; cb.title = '剪張相';
    cb.onclick = ()=>{ cropOpen(chatImgsRaw[i] || u, null, function(o, ow, oh){
      imgSet(i, o); renderChatImgs(); toast('剪好喇（' + ow + '×' + oh + '）'); }); };
    d.appendChild(cb); box.appendChild(d);
  });
  const lk = isGuestNow() && camLocked();
  [$('chatPic'), $('chatCam')].forEach(function(b){
    if(!b) return;
    b.style.opacity = lk ? '.35' : '';
    b.title = lk ? '相機鎖咗，要爹哋媽咪解鎖' : b.title;
  });
  if(chatImgs.length){
    const n = document.createElement('span');
    n.className = 'subnote'; n.style.cssText = 'align-self:center;margin-left:4px';
    n.textContent = chatImgs.length + '／' + CHAT_IMG_MAX + ' 張，送出之後會清走';
    box.appendChild(n);
  }
}
async function addChatImgs(files){
  const list = Array.from(files || []);
  if(!list.length) return;
  const room = CHAT_IMG_MAX - chatImgs.length;
  if(room <= 0){ toast('最多 ' + CHAT_IMG_MAX + ' 張，想加就先刪走一張'); return; }
  const take = list.slice(0, room);
  if(list.length > room) toast('一次最多 ' + CHAT_IMG_MAX + ' 張，只收咗頭 ' + room + ' 張');
  for(const f of take){
    /* 明文擋走影片：一段短片入到 model 度可以係一張相嘅幾十倍 token。
       相機嗰邊本身淨係影靜態相（canvas 截一格），冇錄影功能。 */
    if(/^video\//.test(f.type||'') || /\.(mp4|mov|m4v|avi|mkv|webm|3gp)$/i.test(f.name||'')){
      toast('唔收影片——太食 token。想問片入面嘅嘢，就㩒停佢再影張相。'); continue;
    }
    if(!/^image\//.test(f.type||'')){ toast('「' + (f.name||'呢個檔') + '」唔係相'); continue; }
    try{
      imgAdd(await shrinkImage(f));
      /* 額度喺呢度計：真係加咗一張相入去，先至算影多咗一張。
         訪客先計數（camAfterShot 自己有 isGuestNow 閘）。 */
      try{
        const qm = camAfterShot();
        if(qm){ toast(qm); if(typeof pushCamNote === 'function') pushCamNote(qm); }
      }catch(e2){ console.warn('cam quota', e2); }
    }
    catch(e){ toast('處理唔到一張相：' + e.message); }
  }
  renderChatImgs();
}

/* ── 相機：夾硬鎖死後置鏡頭 ──
   用 <input capture> 嘅話，iOS 個相機介面仲有得反轉去自拍。所以自己開 getUserMedia，
   facingMode 指定 exact:'environment'，個介面就冇得反。 */
let camStream = null;
let camLastErr = '';                 /* 俾 🩺 自我檢查睇，唔係俾細路睇 */
/* 只要部機自己話支援嘅約束。
   ⚠ 唔好靠「掟落去唔啱佢會自己忽略」——規格係咁講，WebKit 唔係咁做。 */
function camAdv(){
  let sup = {};
  try{ sup = (navigator.mediaDevices.getSupportedConstraints &&
              navigator.mediaDevices.getSupportedConstraints()) || {}; }catch(e){}
  const a = [];
  if(sup.focusMode)     a.push({focusMode:'continuous'});
  if(sup.focusDistance) a.push({focusDistance:0});
  return a;
}
/* 由最好要到最低要求。每一級都要企得穩——即係唔可以有任何一級
   帶住一個「部機唔認就成級死」嘅約束落去，否則同冇 fallback 一樣。 */
function camLadder(){
  const adv = camAdv();
  const HD  = {width:{ideal:2560}, height:{ideal:1440}};
  const L = [];
  const back = {exact:'environment'}, backish = {ideal:'environment'};
  if(adv.length) L.push({exact:true,  vc:Object.assign({facingMode:back},    HD, {advanced:adv})});
  L.push({exact:true,  vc:Object.assign({facingMode:back},    HD)});
  L.push({exact:true,  vc:{facingMode:back}});
  L.push({exact:false, vc:Object.assign({facingMode:backish}, HD)});
  L.push({exact:false, vc:{facingMode:backish}});
  L.push({exact:false, vc:true});
  return L;
}
/* 部機話幾多個鏡頭。未攞權限之前 label 會係空，但**有幾多個係數得到**嘅，
   所以 0 個係一個好硬淨嘅訊號：唔係唔俾用，係根本冇。 */
async function camVideoInputs(){
  try{
    if(!navigator.mediaDevices.enumerateDevices) return -1;
    const ds = await navigator.mediaDevices.enumerateDevices();
    return ds.filter(function(d){ return d.kind === 'videoinput'; }).length;
  }catch(e){ return -1; }
}
/* 出人話。唔好淨係掟個 error message 出嚟——
   「invalid constraints」對細路同對爸爸都一樣冇意義。 */
async function camWhyMsg(err){
  const n = (err && err.name) || '';
  const nDev = await camVideoInputs();
  /* ⚠ 次序要緊：Safari 未攞到權限之前，enumerateDevices() 可能回一個空 list。
     如果 nDev===0 行先，「唔俾用」就會被誤報成「部機冇相機」，
     跟住爸爸就去搞 Screen Time，但根本唔關事。所以錯誤名行先。 */
  if(n === 'NotAllowedError' || n === 'SecurityError'){
    return '📷 部機唔俾呢一版用相機。去「設定 → Safari → 相機」揀「允許」，' +
           '或者撳網址列左邊個「ᴀA」開返。（叫爹哋媽咪睇下。）';
  }
  if(nDev === 0){
    return '📷 部機話一個鏡頭都搵唔到。\n' +
           'iPad 最常見嘅原因：「設定 → 螢幕使用時間 → 內容與隱私權限制 → 允許的 App」' +
           '入面熄咗「相機」。熄咗嗰個掣，連呢個網頁嘅相機都會一齊封死。\n' +
           '（叫爹哋媽咪睇下。）';
  }
  if(n === 'NotReadableError' || n === 'AbortError'){
    return '📷 相機俾第二個 app 佔咗。閂晒其他開住相機嘅 app，再撳多次 📷。';
  }
  return '📷 開唔到相機（' + (n || '唔知乜錯') + '）。' +
         (nDev > 0 ? '部機話有 ' + nDev + ' 個鏡頭，但一個都用唔到。' : '') +
         '　想加相就用 🖼 揀相。詳情去「🩺 自我檢查」度睇。';
}
async function openCam(){
  const g = camGate();
  if(!g.ok){ toast(g.msg); pushCamNote(g.msg); return; }
  if(g.leftMsg) toast(g.leftMsg);
  if(chatImgs.length >= CHAT_IMG_MAX){ toast('已經夠 ' + CHAT_IMG_MAX + ' 張喇'); return; }
  if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){
    toast('呢個瀏覽器唔支援影相，用返 🖼 揀相啦'); return;
  }
  /* ⚠ 逐級降落去，唔係一次過掟晒所有約束落去。
     舊寫法兩次嘗試都帶住同一批 advanced:[{focusMode},{focusDistance}]，
     而 iOS Safari 唔認呢兩個名，會直接掟返 invalid constraints——
     於是第二次「fallback」由頭到尾都救唔到，因為佢改嘅係 facingMode，
     但踩中嘅根本唔係 facingMode。任何一級成功就停，行到邊級記低。 */
  let st = null, camRung = -1, lastErr = null;
  const L = camLadder();
  for(let i = 0; i < L.length; i++){
    try{
      st = await navigator.mediaDevices.getUserMedia({video:L[i].vc, audio:false});
      camRung = i; break;
    }catch(err){ lastErr = err; }
  }
  if(!st){
    const why = await camWhyMsg(lastErr);
    camLastErr = ((lastErr && lastErr.name) || '?') + '：' + ((lastErr && lastErr.message) || '');
    toast('開唔到相機'); pushCamNote(why);
    return;
  }
  camLastErr = '';
  /* 喺手機／平板唔好用前鏡（唔想佢玩自拍）；電腦得一個鏡頭，封鎖咗就乜都影唔到。
     ⚠ 就算頭先係用 exact:'environment' 攞返嚟都照查一次。本來寫成
     「exact 攞返嚟就唔使查」，但方向係錯嘅：夾硬應承咗 exact 但其實派咗
     前鏡俾你嗰啲機，就會啱啱好由嗰條罅走甩。查一次係平嘢，唔好慳。
     ⚠ fm 要「有值先至判斷」——部機唔報 facingMode 唔等於佢係前鏡，
     當咗係前鏡就會喺正常機上面乜都影唔到。 */
  {
    const fm = ((st.getVideoTracks()[0].getSettings ? st.getVideoTracks()[0].getSettings() : {}) || {}).facingMode;
    const touch = (navigator.maxTouchPoints||0) > 1;
    if(touch && fm && fm !== 'environment'){
      st.getTracks().forEach(function(t){ t.stop(); });
      pushCamNote('呢部機搵唔到後置鏡頭。前置鏡冇開，想加相就用 🖼 揀相。');
      toast('搵唔到後置鏡頭'); return;
    }
  }
  camStream = st;
  const trk = st.getVideoTracks()[0];
  /* 再試一次逐項套對焦：有啲裝置要開咗 stream 之後先接受。
     iOS Safari 唔支援，會靜靜雞失敗，唔會出事。 */
  try{
    const cap = trk.getCapabilities ? trk.getCapabilities() : {};
    if(cap.focusMode && cap.focusMode.indexOf('continuous') >= 0){
      await trk.applyConstraints({advanced:[{focusMode:'continuous'}]});
      camHasFocus = true;
    }
  }catch(e){}
  const v = $('camVid'); v.srcObject = st;
  /* ⚠ camDigital 一定要一齊 reset。淨係 reset camZoom 嘅話，
     放大過再閂再開，個預覽會保住上一次嘅放大，但滑桿寫住 1.0×。 */
  camZoom = 1; camDigital = 1; applyCamZoom();
  const sset = trk.getSettings ? (trk.getSettings()||{}) : {};
  $('camNote').textContent = (sset.facingMode==='environment' ? '後置鏡頭' : '呢部機得一個鏡頭')
    + '　·　' + (sset.width||'?') + '×' + (sset.height||'?')
    + (camHasFocus ? '　·　自動對焦開咗' : '　·　呢部機唔俾控制對焦，放大再影會清楚啲')
    + '　·　仲可以影 ' + (CHAT_IMG_MAX - chatImgs.length) + ' 張。';
  show('camModal');
  try{ await v.play(); }catch(e){}
}

/* ── 數碼放大 ──
   iOS 唔支援硬件 zoom 約束，所以自己做：預覽用 CSS scale，
   影嘅時候喺 canvas 度裁中間嗰嚿。感光元件有 2560 闊，放大兩倍裁出嚟
   仍然有 1280 真實像素，對讀工作紙細字係實質改善，唔係扮嘢。 */
/* camZoom  ＝ 佢見到／要求嘅總放大
   camDigital ＝ 當中要靠 CSS 拉大＋影嗰陣裁出嚟嗰部分
   ⚠ 舊版兩樣一齊做：硬件 zoom 應用咗之後，CSS 又照 scale 多一次，
     裁嗰陣又再除多次——即係「1.5×」實際上放大咗成 2.25×，而且裁窄咗。
     iPad 冇硬件 zoom 所以一直冇爆，Android 就會。兩者而家互斥。 */
let camZoom = 1, camDigital = 1, camHasFocus = false, camHasPOI = false;
function applyCamZoom(){
  const v = $('camVid'); if(!v) return;
  v.style.transform = 'scale(' + camDigital + ')';
  const b = $('camZoomBadge'); if(b) b.textContent = camZoom.toFixed(1) + '×';
  const r = $('camZoom'); if(r) r.value = Math.round(camZoom*10);
}
async function setCamZoom(z){
  camZoom = Math.max(1, Math.min(4, z));
  let hw = 1;
  /* 硬件 zoom 有得用就用，畫質好過純裁。用完之後一定要讀返 getSettings()
     睇部機真係俾咗你幾多——applyConstraints 唔會因為做唔到而 throw。 */
  try{
    const trk = camStream && camStream.getVideoTracks()[0];
    const cap = trk && trk.getCapabilities ? trk.getCapabilities() : null;
    if(cap && cap.zoom && cap.zoom.max > cap.zoom.min){
      const base = cap.zoom.min || 1;
      const want = Math.min(cap.zoom.max, Math.max(cap.zoom.min, base * camZoom));
      await trk.applyConstraints({advanced:[{zoom:want}]});
      const got = (trk.getSettings ? (trk.getSettings()||{}) : {}).zoom;
      if(got && base) hw = Math.max(1, got / base);
    }
  }catch(e){}
  camDigital = Math.max(1, camZoom / hw);
  applyCamZoom();
}
function closeCam(){
  if(camStream){ camStream.getTracks().forEach(function(t){ t.stop(); }); camStream = null; }
  const v = $('camVid'); if(v) v.srcObject = null;
  hide('camModal');
}
function camPx(){ const v = parseInt(cfg().camPx,10); return (v>=640 && v<=2400) ? v : 1400; }
/* 影落嚟嗰張（未剪）要闊過送出去嗰張，唔係剪完就得返幾百點，AI 讀唔到字。
   ⚠ camPx() 係「送出去」嘅上限（同錢有關），呢個係「留喺部機度剪」嘅上限。 */
function camRawPx(){ return Math.max(camPx(), 2000); }
function snapCam(){
  const v = $('camVid'); if(!v || !v.videoWidth) return;
  const VW = v.videoWidth, VH = v.videoHeight;
  /* ⚠ 影落嚟嗰張**唔裁**，成個畫面照收。放大只係影響下一步剪相個起手框。
     舊版喺呢度就裁死咗：影歪少少、剪窄咗，就要再影一次＝再燒一次額度。
     成張留住，剪錯都拉得返出去。 */
  const lim = camRawPx();
  const sc = Math.min(1, lim / Math.max(VW, VH));
  const w = Math.round(VW*sc), h = Math.round(VH*sc);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const cx = cv.getContext('2d');
  cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high';
  cx.drawImage(v, 0, 0, VW, VH, 0, 0, w, h);
  const raw = cv.toDataURL('image/jpeg', 0.92);
  /* 額度照舊喺**影嘅一刻**計，唔係剪完先計。
     ⚠ 呢個係家長管制，唔可以因為加咗一步剪相就變鬆——如果改成剪完先計，
     佢就可以無限咁影、次次唔按確定，額度永遠唔會扣。 */
  try{
    const qm = camAfterShot();
    if(qm){ toast(qm); if(typeof pushCamNote === 'function') pushCamNote(qm); }
  }catch(e){ console.warn('cam quota', e); }
  const z = camDigital || 1;
  /* 起手框 ＝ 佢頭先放大緊望住嗰忽。噉個預覽就冇講大話：
     佢對正嗰忽就係初始選區，但佢仲可以拉返出去攞返裁走咗嘅邊。 */
  const seed = (z > 1.02)
    ? {x:(1 - 1/z)/2, y:(1 - 1/z)/2, w:1/z, h:1/z}
    : {x:0, y:0, w:1, h:1};
  closeCam();
  cropOpen(raw, seed, function(out, ow, oh){
    imgAdd(out, raw);
    renderChatImgs();
    toast('加咗一張（' + ow + '×' + oh + '）' +
          (chatImgs.length < CHAT_IMG_MAX ? '，想再影就撳多次 📷' : ''));
    try{ chatInput.focus(); }catch(e){}
  });
}

/* ══════ ✂ 剪相 ══════
   點解要有：佢影成版工作紙，AI 就會對住成版講嘢，但佢真係唔識嗰條可能得一題。
   剪咗先送，AI 答得準，而且睇相係按像素計錢，剪細咗慳好多。
   點解剪係擺喺影完之後：影之前放大係一鋪過嘅賭博；影完先剪，係喺一張定咗嘅相
   上面慢慢拉，睇清楚先算數。呢一版順便做埋「睇下影得清唔清」嘅覆核。

   選區一律用 0–1 嘅比例存（cropN），唔存 CSS 像素：
   iPad 一轉橫豎，張相顯示尺寸就變，存像素嘅話個框會飛咗去第二度。 */
let cropN = {x:0, y:0, w:1, h:1};
let cropNat = {w:0, h:0}, cropDone_ = null, cropDrag = null;
const CROP_MIN = 0.06;              /* 最細剪到幾多（比例）*/
function cropDisp(){
  const im = $('cropImg');
  return im ? {W:im.clientWidth, H:im.clientHeight} : {W:0, H:0};
}
function cropDraw(){
  const b = $('cropBox'); if(!b) return;
  const d = cropDisp();
  b.style.left   = (cropN.x*d.W) + 'px';
  b.style.top    = (cropN.y*d.H) + 'px';
  b.style.width  = (cropN.w*d.W) + 'px';
  b.style.height = (cropN.h*d.H) + 'px';
  const ow = Math.round(cropN.w * cropNat.w), oh = Math.round(cropN.h * cropNat.h);
  const el = $('cropSize'); if(!el) return;
  /* 剪到太細就要即刻講。等佢送咗出去、AI 話睇唔到，先至知，就白燒咗一次。 */
  const thin = Math.min(ow, oh) < 300;
  el.className = thin ? 'warn' : '';
  el.textContent = ow + '×' + oh + ' 點' +
    (thin ? '　⚠ 剪到咁細，啲字可能矇到 AI 睇唔到。拉返大啲。' : '　✓ 夠清楚');
}
function cropClamp(){
  cropN.w = Math.max(CROP_MIN, Math.min(1, cropN.w));
  cropN.h = Math.max(CROP_MIN, Math.min(1, cropN.h));
  cropN.x = Math.max(0, Math.min(1 - cropN.w, cropN.x));
  cropN.y = Math.max(0, Math.min(1 - cropN.h, cropN.y));
}
function cropOpen(url, seed, onDone){
  const im = $('cropImg'); if(!im) return;
  cropDone_ = onDone || null;
  cropN = seed ? {x:seed.x, y:seed.y, w:seed.w, h:seed.h} : {x:0, y:0, w:1, h:1};
  cropClamp();
  /* ⚠ 一定要**先** show 個窗先設 src：個窗未顯示嘅時候 clientWidth 係 0，
     量錯咗個框就會塌成一條線。 */
  show('cropModal');
  im.onload = function(){
    cropNat = {w:im.naturalWidth, h:im.naturalHeight};
    requestAnimationFrame(cropDraw);      /* 等 layout 定咗先量 */
  };
  im.src = url;
  if(im.complete && im.naturalWidth){ im.onload(); }
}
function cropClose(){ cropDone_ = null; hide('cropModal'); const im = $('cropImg'); if(im) im.src = ''; }
function cropConfirm(){
  const im = $('cropImg');
  if(!im || !cropNat.w){ cropClose(); return; }
  const sx = Math.round(cropN.x * cropNat.w), sy = Math.round(cropN.y * cropNat.h);
  const sw = Math.max(1, Math.round(cropN.w * cropNat.w));
  const sh = Math.max(1, Math.round(cropN.h * cropNat.h));
  const lim = camPx();                   /* 送出去嘅上限喺呢一步先套 */
  const sc  = Math.min(1, lim / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw*sc)), h = Math.max(1, Math.round(sh*sc));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const cx = cv.getContext('2d');
  cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high';
  cx.drawImage(im, sx, sy, sw, sh, 0, 0, w, h);
  const out = cv.toDataURL('image/jpeg', 0.9);
  const f = cropDone_;
  cropClose();
  if(f) f(out, w, h);
}

/* 睇相模型（尤其免費嗰啲）成日繁忙。呢度做兩層：
   ① 同一個型號等陣再試（3 秒 → 8 秒 → 15 秒）；
   ② 試完仲唔得，就跳去用戶填嘅下一個型號（設定嗰格用逗號分開）。
   分得清「繁忙」同「冇權限」——後者重試幾多次都係徒勞，即刻掟返出去。 */
const VIS_WAITS = [3000, 8000, 15000];
/* 每日睇相次數上限：純粹喺本機數，唔靠供應商。就算你唔記得咗個 app 開住，
   或者細路狂咁影相，都燒唔穿個預付餘額。 */
const VIS_CAP_KEY = 'diarycal_vision_count';
/* ── 相機守門 ──
   關鍵設計：判斷「而家算唔算功課時段」由行事曆做，唔係由模型自己拿捏。
   模型嘅判斷會漂移，行事曆唔會。鎖同解鎖亦都係 app 嘅硬邏輯——
   如果交俾模型「自己決定停唔停」，細路換個講法就氹得郁。 */
const HW_SLOT_RE = /做功課|功課|練習|溫習|温習|複習|預習|做卷|工作紙|補充|默書/;
function hwSlotNow(){
  const evs = currentSlotEvents();
  return evs.filter(function(e){ return e.hwSlot === true || HW_SLOT_RE.test(e.title||''); })[0] || null;
}
function camState(){
  ensureAI();
  const today = fmtDate(new Date());
  if(!state.ai.cam || state.ai.cam.day !== today){
    /* 鎖咗就唔會因為過咗一日而自動解——一定要爹哋親手解 */
    const wasLock = state.ai.cam && state.ai.cam.lock;
    state.ai.cam = {day:today, hw:0, warn:0, lock:!!wasLock, freezeUntil:0,
                    lockAt:(state.ai.cam&&state.ai.cam.lockAt)||'', lockWhy:(state.ai.cam&&state.ai.cam.lockWhy)||''};
  }
  if(typeof state.ai.cam.freezeUntil !== 'number'){
    /* 舊資料冇呢個欄位 */
    state.ai.cam.freezeUntil = 0;
  }
  return state.ai.cam;
}
function camWarnAt(){ const v = cfg().camHwWarn; return v==null||v==='' ? 3 : (parseInt(v,10)||0); }
/* 額度設計：功課時段一輪俾 N 張（預設 10）→ 影夠就凍結 M 分鐘（預設 180）
   → 解凍再俾多一輪 → 全日封頂 D 張（預設 20）先至真正鎖死要大人解。
   舊版係「夠 4 張就永久鎖」，對一個做緊功課嘅細路太狠，而且佢完全冇得預算。 */
function camBatchN(){  const v = cfg().camBatch;     return v==null||v==='' ? 10  : Math.max(1, parseInt(v,10)||10); }
function camFreezeMin(){const v = cfg().camFreezeMin; return v==null||v==='' ? 180 : Math.max(1, parseInt(v,10)||180); }
function camDailyN(){  const v = cfg().camDaily;     return v==null||v==='' ? 20  : Math.max(1, parseInt(v,10)||20); }
function camLockAt(){ return camDailyN(); }          /* 兼容舊 call site */
function fmtLeftMin(ms){
  const m = Math.max(1, Math.ceil(ms/60000));
  if(m < 60) return m + ' 分鐘';
  const h = Math.floor(m/60), r = m%60;
  return h + ' 個鐘' + (r ? ' ' + r + ' 分鐘' : '');
}
/* 而家仲剩幾多張、下一步會點。UI 同 AI 都用返呢一個，唔會兩邊講唔同數字。 */
function camQuota(){
  const c = camState(), B = camBatchN(), D = camDailyN(), now = Date.now();
  const frozen = !!(c.freezeUntil && c.freezeUntil > now);
  const leftDay = Math.max(0, D - c.hw);
  const leftBatch = Math.max(0, B - (c.hw % B));
  const left = Math.min(leftBatch, leftDay);
  return {
    used:c.hw, batch:B, daily:D, leftDay:leftDay, leftBatch:leftBatch, left:left,
    frozen:frozen, freezeLeft: frozen ? (c.freezeUntil - now) : 0,
    locked: !!c.lock
  };
}
/* 影完一張之後同佢講返仲有幾多——唔可以無聲無息用完就 cut。 */
function camLeftMsg(){
  const q = camQuota();
  if(q.locked) return '相機今日收咗，要爹哋媽咪解鎖先用得返。';
  if(q.frozen) return '影夠咗呢一輪 ' + q.batch + ' 張喇。相機抖 ' + fmtLeftMin(q.freezeLeft) +
                      '，之後會再俾多 ' + Math.min(q.batch, q.leftDay) + ' 張你。今日總共可以影 ' + q.daily + ' 張。';
  if(q.left <= 0) return '呢一輪影夠喇。';
  if(q.left === 1) return '⚠ 呢張係呢一輪最後一張喇！影完相機要抖 ' + Math.round(camFreezeMin()/60) + ' 個鐘。';
  if(q.left === 2) return '仲淨返 2 張，跟住相機就要抖一抖喇。';
  if(q.left <= 3) return '仲有 ' + q.left + ' 張。';
  return '仲有 ' + q.left + ' 張（今日用咗 ' + q.used + '／' + q.daily + '）。';
}
function camLocked(){ return !!camState().lock; }
function camLock(why){
  const c = camState();
  c.lock = true; c.lockAt = nowISO(); c.lockWhy = why || '';
  logPush('safety', '📷 相機自動鎖咗\n原因：' + (why||'影相次數超出上限') +
          '\n今日喺功課時段影咗 ' + c.hw + ' 張。要爹哋媽咪喺「⚙ API 設定」度解鎖。');
  save(); renderChatImgs();
}
function camUnlock(){
  const c = camState();
  c.lock = false; c.warn = 0; c.hw = 0; c.lockWhy = '';
  logPush('safety', '🔓 爹哋媽咪解鎖咗相機。');
  save(); renderChatImgs(); toast('相機解鎖咗');
}
/* 影相／揀相之前問一次：得唔得？ */
function camGate(){
  if(!isGuestNow()) return {ok:true};
  const c = camState(), q = camQuota();
  if(q.locked) return {ok:false, msg:'📷 相機今日收咗喇——今日已經影夠 ' + q.daily +
    ' 張。等爹哋或者媽咪解鎖先用得返。你照樣可以打字問我，或者讀返條題目俾我聽㗎。'};
  const hw = hwSlotNow();
  /* 額度計晒所有相，唔係淨係功課時段——爹哋要嘅係「一日最多 20 張」。
     功課時段仍然有用：AI 嗰邊會知而家係咪做緊功課，語氣同做法唔同。 */
  {
    if(q.leftDay <= 0){
      camLock('今日影夠 ' + q.daily + ' 張');
      return {ok:false, msg:'📷 今日影夠 ' + q.daily + ' 張喇，相機要收返先。聽日會重新計過。' +
        '而家你可以讀返條題目俾我聽，我一樣幫到你。'};
    }
    if(q.frozen) return {ok:false, msg:'📷 頭先影夠咗 ' + q.batch + ' 張，相機要抖一抖。' +
      '仲有 ' + fmtLeftMin(q.freezeLeft) + '就可以再影，到時會再俾多 ' +
      Math.min(q.batch, q.leftDay) + ' 張你。呢段時間讀返條題目俾我聽都得㗎。'};
  }
  return {ok:true, hw:hw, left:q.left, leftMsg:camLeftMsg()};
}
/* 影完一張之後行呢個：加數、夠一輪就凍、夠全日就鎖，順手俾返句提示。 */
function camAfterShot(){
  if(!isGuestNow()) return '';          /* 訪客影嘅每一張都計，唔理係咪功課時段 */
  const c = camState();
  c.hw++;
  const B = camBatchN(), D = camDailyN();
  let msg = '';
  if(c.hw >= D){
    camLock('今日影夠 ' + D + ' 張');
    msg = '📷 今日 ' + D + ' 張影晒喇，相機收工。聽日重新計過——而家我哋用講嘅，你讀返條題目俾我聽。';
  }else if(c.hw % B === 0){
    c.freezeUntil = Date.now() + camFreezeMin()*60000;
    msg = '📷 呢一輪 ' + B + ' 張影晒喇。相機抖 ' + Math.round(camFreezeMin()/60) + ' 個鐘，' +
          Math.round(camFreezeMin()/60) + ' 個鐘之後會再俾多 ' + Math.min(B, D - c.hw) +
          ' 張你。今日總共 ' + D + ' 張。';
  }else{
    msg = camLeftMsg();
  }
  save();
  return msg;
}
function visCount(){
  const today = fmtDate(new Date());
  let o = {d:today, n:0};
  try{ const raw = localStorage.getItem(VIS_CAP_KEY); if(raw) o = JSON.parse(raw); }catch(e){}
  if(o.d !== today) o = {d:today, n:0};
  return o;
}
function visCap(){ const v = cfg().visionCap; return (v===0||v==='0') ? 0 : (parseInt(v,10) || 20); }
let visTotal = 0;
function visBump(){
  visTotal++;
  const o = visCount(); o.n++;
  try{ localStorage.setItem(VIS_CAP_KEY, JSON.stringify(o)); }catch(e){}
}
function visCheck(){
  const cap = visCap(); if(!cap) return;
  const o = visCount();
  if(o.n >= cap){
    const e = new Error('今日已經睇咗 ' + o.n + ' 次相，夠咗每日上限（' + cap + ' 次）。\n' +
      '呢個上限係你自己喺「⚙ API 設定」度設嘅，唔係 Z.ai 攔你。想加就去嗰度改，' +
      '或者聽日自動歸零。');
    e.busy = false; throw e;
  }
}
async function callVision(messages, opt, models, onNote){
  visCheck();
  let last = null;
  for(let mi = 0; mi < models.length; mi++){
    const m = models[mi];
    for(let a = 0; a <= VIS_WAITS.length; a++){
      try{
        const r = await callAI(messages, Object.assign({}, opt, {model:m}));
        visBump();          /* 呢個係「今日叫咗幾多次睇相 API」嘅成本上限，擺喺呢度啱 */
        /* ⚠️ 舊 bug（已修）：camAfterShot() 以前擺咗喺呢度，即係每叫一次睇相 API
           就當 Charlotte 影多咗一張相。配埋舊嗰個「舊相會跟住成段對話」嘅問題，
           變成佢影一張相之後傾幾句唔關事嘅嘢，額度就由 10 跌到 7、6、5。
           但個額度嘅本意係「一日最多影 20 張相」，係數相，唔係數 API call。
           而家搬咗去 addChatImgs()，即係真係加一張相入去嗰刻先計。 */
        return r;
      }catch(err){
        last = err;
        if(!err.busy) break;                      /* 冇權限／參數錯 → 換下一個型號 */
        if(a === VIS_WAITS.length) break;         /* 呢個型號試夠數 */
        const w = VIS_WAITS[a];
        if(onNote) onNote(m + ' 而家好多人用，等 ' + Math.round(w/1000) + ' 秒再試…（第 ' + (a+1) + ' 次）');
        await new Promise(function(r){ setTimeout(r, w); });
      }
    }
    if(mi < models.length - 1 && onNote) onNote('轉用 ' + models[mi+1] + ' 再試…');
  }
  throw last || new Error('睇相失敗');
}

/* 串流畫面。
   主人（B 模式）：思考過程用灰色細字流出嚟，答案一出就摺埋，等你由第一秒就見到有嘢郁。
   訪客（A 模式）：Charlotte 只見到「諗緊…」同答案本身，唔會見到一堆睇唔明嘅思考。
   兩邊共通：AI 出緊 [[SEARCH]] 呢類工具標記嗰陣唔准顯示——嗰啲唔係俾人睇嘅。 */
/* 將技術性嘅 error 翻譯做一個六歲人睇得明嘅講法。
   Charlotte 撞到嘅唔係「個 app 壞咗」，係「佢見到一堆字但唔知咩事、又冇得讀出嚟」。
   對細路嚟講，睇唔明嘅錯誤 = 冇錯誤訊息。 */
function kidError(err){
  const m = String((err && (err.message || err)) || '');
  if(/兜圈|重複同一句/.test(m))
    return {say:'我頭先諗諗下卡咗喺度，同一句嘢諗極都出唔到聲。已經重新試緊，你等我一陣。', tip:''};
  if(/length|token 上限|思考過程/.test(m))
    return {say:'我頭先諗得太耐，講唔切出嚟。你再問我一次好嗎？問短啲少少會快好多。', tip:'（可以試下一次問一樣嘢）'};
  if(/429|好多人|busy|rate|访问量|訪問量/.test(m))
    return {say:'而家好多人同時搵緊我，我覆唔切。等一兩分鐘再問我啦。', tip:''};
  if(/連唔到|網絡|network|fetch|Failed to fetch|連線/.test(m))
    return {say:'我而家連唔到上網，所以聽唔到你講嘢。等陣再試多次啦。', tip:'（可以叫大人幫你睇下 WiFi）'};
  if(/睇相|vision|image|多模態|视觉/.test(m))
    return {say:'我睇唔到你張相。你可以打字同我講，張相入面有咩？', tip:''};
  if(/401|403|API Key|權限|权限|未開通|未开通/.test(m))
    return {say:'我張入場券好似過咗期，要爹哋幫手先得。', tip:''};
  return {say:'我頭先卡住咗，冇覆到你。你再問我一次好嗎？', tip:''};
}

function chatError(host, err, guest){
  host.className = 'chatMsg sys';
  host.innerHTML = '';
  if(!guest){
    host.textContent = '❌ 出錯：' + (err && err.message || err);
    return;
  }
  const line = document.createElement('div');
  const k = kidError(err);
  line.textContent = '😖 ' + k.say + (k.tip ? '　' + k.tip : '');
  host.appendChild(line);

  const bar = document.createElement('div');
  bar.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:7px';

  /* ① 讀出嚟——之前呢度冇，所以佢連「發生咗咩事」都聽唔到 */
  const say = document.createElement('button');
  say.className = 'btn'; say.type = 'button';
  say.style.cssText = 'padding:4px 11px;font-size:12px';
  say.textContent = '🔊 讀出嚟';
  say.onclick = function(){ if(typeof window.ttsSpeak === 'function') window.ttsSpeak(k.say, say); };
  bar.appendChild(say);

  /* ② 再試一次 */
  const again = document.createElement('button');
  again.className = 'btn'; again.type = 'button';
  again.style.cssText = 'padding:4px 11px;font-size:12px';
  again.textContent = '↻ 再問一次';
  again.onclick = function(){
    const last = chatHistory.filter(function(m){ return m.role === 'user'; }).slice(-1)[0];
    if(last) chatSend(last.content);
  };
  bar.appendChild(again);

  /* ③ 一撳就送埋技術細節俾爹哋，唔使佢自己形容 */
  const tell = document.createElement('button');
  tell.className = 'btn'; tell.type = 'button';
  tell.style.cssText = 'padding:4px 11px;font-size:12px';
  tell.textContent = '🆘 話俾爹哋知';
  tell.onclick = function(){
    const detail = '（AI 傾偈出咗錯）' + short(String(err && err.message || err), 300);
    if(typeof window.__sosPrefill === 'function') window.__sosPrefill(detail);
  };
  bar.appendChild(tell);

  host.appendChild(bar);
}

/* 訪客見到嗰行狀態。只准講「肯定係真」嘅嘢。

   ⚠️ 實際出過事：試過用一堆 regex 去估佢做緊乜（睇相／搵資料／諗返套戲），
   結果 Charlotte 講咗句「早晨，我依家換晒衫啦」，畫面照樣寫住
   「我諗返套戲入面嘅嘢」同「我去搵緊資料」——因為推理入面淨係出現過
   character、question 呢啲字就中咗招。同一個細路講大話，比乜都差。
   所以而家只認兩個確實訊號：真係出咗搵嘢嘅標記、真係夾咗張相入去。
   認唔到就淨係講「我個腦喺度轉緊」加一個字數，唔准估佢諗緊乜。 */
function guestThinkLine(think, txt){
  const n = String(think||'').replace(/\s+/g,'').length;
  let bit = '';
  if(/\[\[\s*(SEARCH|FANDOM|WEB|WIKI)/i.test(String(txt||''))) bit = '🔍 我去搵緊資料　';
  /* ⚠️ 舊 bug（已修）：淨係睇 imgLastUsed，於是「用返之前抄低嘅嘢」嗰啲轉
     都會寫「👀 我望緊你張相」——而同一版下面條 📎 bar 就寫住「我用返頭先抄低
     嘅嘢」。兩個標籤喺同一個畫面度打對台，而且上面嗰個係假嘅。
     實際出過事：8/25 第 10 輪，佢淨係追問，根本冇再叫過睇相 model。 */
  else if(typeof imgLastUsed !== 'undefined' && imgLastUsed){
    bit = (typeof imgLastTr !== 'undefined' && imgLastTr)
      ? '📄 我睇緊頭先抄低你張相嗰份嘢　'
      : '👀 我望緊你張相　';
  }
  if(n < 20) return bit + '我個腦喺度轉緊…';
  return bit + '我個腦喺度轉緊，已經諗咗 <span class="gThinkN">' + n + '</span> 個字';
}


/* =========================================================
   📋 待辦：通告 → 行動清單
   ---------------------------------------------------------
   佢做乜：爸爸將學校通告（一個框一張）貼入嚟，AI 逐張拆成
   actionable items，主軸係「開工日」（死線 − 預留時間），
   過咗開工日未郁手就當逾期——個 app 嘅職責係逼你提早開工，
   唔係陪你做 deadline fighter。

   三條底線（同成個 app 一致）：
   ① AI 唔准作：冇死線出 null、認唔到類型出 unknown、判唔到邊個女出 null。
   ② 唔准靜靜雞：重複、失敗、上唔到雲，一律要喺畫面見到。
   ③ 一張通告一次 call，逐張做；一張死咗唔准拖冧成隊。

   呢個 module 住喺 AI 嘅 IIFE 入面，所以 callAIJSON／makePlanStream／
   toast／$ 全部直接用得。NoticeCloud 都放埋喺度（佢只喺呢個 tab 用），
   佢讀嘅 db／currentUser 係外層 global，內層讀外層冇問題——
   之前兩次 scope 事故全部係倒轉嗰個方向（頂層叫 IIFE 入面嘅嘢）。
========================================================= */

/* ---------- 通告原文：獨立雲端節點 ----------
   一定唔可以擺入 diary_calendar_data/<uid>：嗰度有 dbRef.on('value')
   全樹監聽，行事曆每改一次就會將成堆原文重新下載一次。
   Data Log 當年就係為咗呢個原因搬走（見 LogCloud 段註解）。
   套路照抄 ThinkCloud：一次性讀寫、冇監聽、寫唔到唔炒，但要記低（cloudOK）。 */
const NoticeCloud = {
  ROOT:'diary_calendar_notice', lastError:'',
  ref(){
    try{
      if(!currentUser || !currentUser.uid || typeof db === 'undefined') return null;
      return db.ref(this.ROOT + '/' + currentUser.uid);
    }catch(e){ return null; }
  },
  key(rec){
    return String(rec.at||'').replace(/[.:#$\[\]\/]/g,'-') + '__' + String(rec.id||'').replace(/[.:#$\[\]\/]/g,'-');
  },
  async put(rec){
    const r = this.ref(); if(!r) return false;
    try{ await r.child(this.key(rec)).set(rec); this.lastError=''; return true; }
    catch(e){ this.lastError = String((e&&e.message)||e); return false; }
  },
  async get(rec){
    const r = this.ref(); if(!r) return null;
    try{ const sn = await r.child(this.key(rec)).once('value'); return sn.val(); }
    catch(e){ this.lastError = String((e&&e.message)||e); return null; }
  },
  async del(rec){
    const r = this.ref(); if(!r) return false;
    try{ await r.child(this.key(rec)).remove(); return true; }
    catch(e){ this.lastError = String((e&&e.message)||e); return false; }
  }
};

/* 📖 聽故事、📋 清單已獨立拆出至 hub-story.js（經 window.__aiStoryHost 接駁）。 */
/* =========================================================
   ❓ 點樣用（俾 Charlotte 問「我想做 X，撳邊度？」）

   ⚠ 特登**唔會**餵 index.html 落去。個檔而家 1.07MB，中文為主，
     大約三四十萬個 token——一次問答就爆晒 context，仲要好貴。
     而且就算塞得落，source code 都係「點樣用」呢類問題最差嘅資料：
     模型要由 code 倒推返個介面點撳，估錯嘅機會遠高過睇一份寫俾人睇嘅說明。

   所以行呢度呢份 KID_HELP：一份**人手寫、跟住個 app 一齊維護**嘅說明。
   幾千字，準、平、講返佢識嘅字眼。
   ⚠ 加咗新功能記得改埋呢度。呢份嘢過咗時，比冇仲衰——
     佢會照住一個唔存在嘅掣去撳。
========================================================= */
const KID_HELP = [
'呢個 app 叫「屋企行事曆」。以下係佢見到嘅嘢同點撳。',
'',
'【啲掣喺邊度】（教佢嘅時候一定要講清楚）',
'· 幾乎所有掣都喺**最上面嗰行**，由左去右排。行唔夠位就會摺落第二行。',
'· 所以唔好淨係講「左上角」或者「右上角」——部機闊窄唔同，位置會郁。',
'  要講：粒掣係咩色咩圖案、寫住乜字、隔籬嗰粒係邊粒。',
'· 佢喺訪客模式見到嘅，最上面嗰行由左去右大致係：',
'  日期同左右箭咀 → ＋ 我自己加一格 → 📍 我而家做緊 → 🕐 睇時鐘 →',
'  🤖 AI 排程 → 🗑 執返刪咗嘅嘢 → ❓ 我唔識撳 → 📋 清單 → 📚 學習角 →',
'  🔍 搜尋 → 🔒 解鎖編輯',
'· 「🆘 搵爹哋」唔喺上面嗰行，佢係一粒紅色嘅圓掣，喺畫面右下角，成日都喺度。',
'· 彈出嚟嗰啲窗，右上角有個 ✕ 可以閂返，最底有粒藍色掣（例如「完成」）。',
'',
'【一開就見到嗰版：時間表】',
'· 中間一行行嘅，就係今日要做嘅嘢。每一行右邊有粒 🔊，撳一下就會讀出幾點同做乜。',
'· 撳一行本身，會打開睇多啲（做嗰件事嘅步驟）。再撳一次就收埋。',
'· 自己排嗰啲格，右邊會多一粒 ✎ 改。爹哋排嗰啲冇——嗰啲改唔到。',
'· 上面有日期，撳左右箭咀可以揭去第二日。',
'',
'【想自己加一格落時間表】',
'· 撳最上面嗰行嘅「＋ 我自己加一格」（喺日期箭咀右邊嗰幾粒入面）。',
'· 打低想做乜；或者喺「揀一份功課」嗰個掣度揀返一份未做嘅功課。',
'· 揀日子（最遠排到之後嗰幾日，過咗嘅日子加唔到）。',
'· 揀幾點：可以撳個圓鐘，或者撳時針分針嘅上下箭咀。',
'· 揀做幾耐。撳「儲存」就得。',
'· 一日最多自己排幾格；排滿咗就要先刪返一格。',
'· 撞咗時間（嗰陣已經有嘢做）會出一句紅字話返你知，揀第二個時間就得。',
'',
'【想改返或者刪走自己排嗰格】',
'· 撳嗰行右邊粒 ✎ 改，入面有「刪走」。',
'· 今日同尋日嘅，自己改得刪得，唔使問人。',
'· 再舊嘅，改完會等爹哋撳一下批准先算數，畫面會話返你知。',
'',
'【錯手刪咗，想搵返】',
'· 撳最上面嗰行嘅「🗑 執返刪咗嘅嘢」（喺「❓ 我唔識撳」左邊）。',
'· 入面每一行右邊有粒 ↩，撳一下就放返落時間表。',
'· 淨係留最近嗰批同最近一個月，太耐就冇咗。',
'',
'【🕐 睇時鐘】',
'· 撳一下會出個圓鐘，讀出而家幾點，仲會話你知下一件事幾時開始。',
'',
'【🆘 搵爹哋】',
'· 佢係一粒紅色嘅圓掣，喺畫面右下角，唔喺上面嗰行。',
'· 有急事、唔知點算、或者想同爹哋講嘢，撳呢粒。打低你想講嘅嘢就送得出。',
'· 爹哋覆咗你，呢粒掣會有記號，撳入去就睇到，每句都有 🔊 讀得出。',
'',
'【📚 學習角】',
'· 入面係爹哋擺低嘅學習連結，撳一下就打開。每個都有 🔊 讀個名。',
'· 最頂係「📖 聽故事」。',
'',
'【📖 聽故事】',
'· 撳最新嗰張大卡，或者喺「以前嘅故事」度揀返舊嘅。',
'· 撳「🔊 聽」就讀出嚟，讀到邊句就黃色。',
'· 讀緊嗰陣撳段字入面任何一隻字，就會由嗰隻字重新讀起。',
'· 「A−」「A＋」可以較大細字。',
'· 下面「💬 一齊傾吓呢個故事」可以問問題，或者叫佢出一條問題考你。',
'  唔識答就撳「🤔 唔識喎，話我知答案」，冇問題嘅。',
'',
'【📋 清單】（執書包、功課）',
'· 撳「＋ 開一張新清單」，一行寫一樣嘢，打完一行撳換行再寫下一行。',
'  唔使打點點或者橫線。冇換行掣就撳「＋ 開新行」。',
'· 儲存之後，每一行前面有個格仔——執完一樣就剔一樣。每行都有 🔊。',
'· 「🔊 讀晒成張」會由頭讀到尾。',
'· 自己開嗰啲改得刪得；爹哋開嗰啲改唔到，但一樣剔得。',
'',
'【同 AI 傾偈】',
'· 打開 AI 面板就可以傾偈、影相問嘢、叫佢幫手排時間表。'
].join('\n');

/* ⚠ 同其餘幾份一樣，入面一個單引號都唔可以有。 */
const SYS_HELP = [
'【今次呢個場合】',
'佢喺個 app 度撳唔到想要嘅嘢，撳咗「❓ 點樣用」嚟問你。',
'上面份人格設定全部照計，以下係今次多出嚟嘅嘢。',
'',
'【你手上得一樣嘢】',
'· 下面嗰份【個 app 點用】就係你全部資料。',
'· 入面冇寫嘅，你就照直講你唔知，叫佢撳「🆘 搵爹哋」問爹哋。',
'· ⚠ 唔准靠估一個掣出嚟。佢照住你講嘅去撳，撳唔到，就會覺得係自己蠢——',
'  呢個比你直接講「我唔知」差好多。',
'',
'【點樣答】',
'· 當佢係一個第一次掂 iPad 嘅人。佢唔知咩叫返返上一頁、咩叫收埋。',
'· 一次答一件事。佢問點樣做 X，你就講 X，唔好順便教埋 Y 同 Z。',
'',
'【格式：一定要用編號步驟】',
'· 每一步自己一行，行頭用 1. 2. 3.（阿拉伯數字加一點加一個空格）。',
'· 一步做一個動作。撳一粒掣就係一步，唔好將兩三粒掣塞埋一步入面。',
'· 最多六步。多過六步就講到「做完呢六步之後返嚟再問我」。',
'· 步驟之前可以有一句好短嘅開場（最多一句），之後唔好再加總結。',
'',
'【每一步要有嘅三樣嘢，一樣都唔准少】',
'1. 喺邊一版：時間表主畫面、定係啱啱彈咗出嚟嗰個窗。',
'2. 粒掣喺邊：最上面嗰行、畫面右下角、彈出嗰個窗嘅最底，等等。',
'   ⚠ 唔好淨係講左上角右上角——部機闊窄唔同，啲掣會摺落第二行，位置會郁。',
'   要講：粒掣咩圖案、寫住乜字、隔籬嗰粒係邊粒。',
'3. 撳咗之後會見到乜。冇呢句，佢唔知自己撳啱定撳錯。',
'',
'【講嘢嘅字眼】',
'· 唔准用電腦詞語：介面、選項、功能、設定、頁面、視窗、清單項目，全部唔准。',
'· 用佢見到嘅字：撳、打開、收埋、揀、寫低、彈咗出嚟。',
'· 粒掣有 emoji 就連 emoji 一齊講，例如撳「🕐 睇時鐘」，唔好淨係講睇時鐘。',
'',
'【唔准做嘅嘢】',
'· 唔准講程式碼、檔案名、任何英文技術字。',
'· 唔准話佢做錯咗或者唔小心。撳唔到多數係個 app 唔夠清楚，唔係佢蠢。',
'· 佢想做嘅嘢係要爹哋批准嘅（例如改好耐之前嗰啲格），照直講要等爹哋，',
'  唔好扮佢自己做得到。'
].join('\n');

/* ================= 📕 睇書：AI 嗰半邊 =================
   ⚠ 呢一橛特登住喺**呢個 IIFE**（AI 嗰個），唔係住喺睇書模組度。
     原因：callAI、imgTranscribe、PERSONA_KID 喺呢度。
     ⚠ 舊版呢度寫埋「PIC_MAX_CH、kidClean 都喺呢度」——**兩個都唔係**：
       PIC_MAX_CH 本來喺睇相 IIFE（而家搬咗去頂層）；kidClean 係 window.kidClean（全域 property，攞得返）。
       PIC_MAX_CH 嗰個寫錯咗，所以冇人覺得要驗——🖼 補圖同 👀 一用就死。
     要喺睇書模組度用，就要將佢哋七樣逐個掛上 window——即係開七道永久嘅門，
     而呢個 app 已經俾跨 IIFE 嘅問題咬過兩次（交接檔 6.2、6.19）。
     所以改為：個腦寫喺呢度，**只開一道門 window.bookAI**。
     代價係第三期嘅 code 拆咗兩橛，rollback 要收兩處——呢個係明知而揀嘅。 */

/* 第 17 個 prompt 常數。**特登唔改 VIS_TR_SYS**：嗰個係為功課紙寫嘅
   （有【題目】【空格】呢啲節），攞去抄故事書會出「總共 0 題」呢類廢話，
   而且嗰 16 個常數逐字比對係成套檢查嘅地基，唔可以為咗一個新場合去郁佢。 */
/* ⚠ 09-24d 改：舊版淨係叫佢用兩三句講幅圖，假設本書一定有 text.md 俾啲字。
   但好多書淨係得 PDF——筆記冇抄字，之後唔睇圖就答唔到版面上嘅問題（William 09-24）。
   而家：冇俾字就逐字抄晒，再講圖。有俾字就同以前一樣淨係講圖。 */
/* 2026-12-16b（方案 C 雙源校對）：無 text.md 時如 PDF 本身有文字層，會一併附上作核對細字用，
   睇相模型必須結合真圖修正亂碼、符號同排版，完整輸出【呢版嘅字】＋【幅圖】作為全流程單一正本。 */
const VIS_BOOK_SYS = [
'你係一個描述員。你面前係一本俾細路睇嘅書嘅其中一版。你寫低嘅嘢會存起，之後有人問呢版嘅問題就攞嚟答——到時冇人會再望張圖。',
'',
'【你要做嘅】',
'一，分三種情況處理文字：',
'　　（甲）如果下面俾咗「呢版嘅字（由 text.md 嚟）」，先同張圖對一對：對得上，就唔使再抄，直接做第二步。',
'　　　　對唔上（標題、單元、題目同張圖唔同）：第一行寫【字唔對版】，之後當冇俾字咁做——逐字照抄晒，再講圖。',
'　　（乙）如果下面俾咗「PDF 文字層參考」：佢係由 PDF 直接抽出嚟，印刷細字同形近字（例如她／他／祂、選／還）多數準，但表格、符號、橫線、次序容易散亂或有壞字。',
'　　　　你**必須**望住張圖，以 PDF 文字層做核對參考，整理並完整輸出呢版所有文字：用 PDF 參考避免睇錯形近字，同時望住張圖修正亂碼、補齊漏字同符號（例如勾、叉、括號、批改符號、橫線「＿＿」）、執順由上至下由左至右嘅分行同表格。兩邊真係有出入時以張圖為準；但印刷細字同海報表格內文（例如「尖叫」「大小聲」）只要同張圖一致，必須嚴格保留 PDF 文字層原詞，唔准順口改寫成其他常見詞（例如改做「大叫」「大聲」）。',
'　　（丙）如果兩樣都冇俾，就逐字照抄晒呢版印住嘅所有字：由上至下、由左至右，保留原本分行；要填嘅橫線寫「＿＿」，圈選題照抄晒啲選項。',
'　　頁底倒轉印住嘅細字答案唔使夾硬倒住估字抄，淨係喺最尾寫一行【頁底倒轉答案（略）】。',
'　　範文旁邊或者行間嘅紅字點評／批註：先完整抄晒範文正文段落，再另起一段寫【老師點評】抄低點評，唔好插喺正文句子中間。',
'二，用兩三句講呢一版嘅圖畫咗乜：有啲乜嘢、邊個喺度、佢哋喺度做緊乜、乜嘢顏色同位置。',
'　　特別留意兩類版面細節（下游寫稿會靠呢度避免講錯）：',
'　　（1）有表格／比較表／自評表時，必須註明表格實際有幾多行（列）同幾多欄、有幾多行空白填寫格（例如「下面得一行填寫格，分我同家庭成員兩欄」）。',
'　　（2）有田字格／米字格「寫寫看」練字時，必須數清楚每個詞語後面各有幾組空白格（例如「個性、美滿各有兩組空白格，性格強項得一組空白格」）。',
'',
'【唔准做嘅】',
'· 唔准解釋本書想教乜、唔准講道理、唔准俾答案，亦唔准代佢填橫線。你係講你見到乜，唔係講佢意思。',
'· 唔准估。見唔到就寫【我睇唔清】加一句講明邊部分睇唔到。',
'· 唔准輸出方括號標記（除咗下面兩個標題同【我睇唔清】）、唔准 markdown、唔准開場白。',
'· 全部繁體中文（本書本身係英文就照抄英文），一個簡體字都唔准有。',
'',
'【格式】',
'有抄字或者有「PDF 文字層參考」嗰陣：先寫【呢版嘅字】，下一行開始完整輸出校對後嘅文字；再寫【幅圖】，下一行寫嗰兩三句（唔准偷懶淨係寫幅圖）。',
'字唔對版嗰陣：第一行淨係寫【字唔對版】，跟住同「有抄字嗰陣」一樣。',
'俾咗 text.md 嘅字而且對得上嗰陣：直接出嗰兩三句。',
'成版白紙就淨係寫：【我睇唔清】呢版冇嘢睇得到。'
].join('\n');

/* 第 18 個。同 SYS_STORY_TALK 一樣唔行 personaBlock()——
   爹哋自己撳入去試嗰陣，都應該見到 Charlotte 會見到嗰個語氣。 */
const SYS_BOOK_TALK = [
'【今次呢個場合】',
'你同佢一齊揭緊一本書。上面份人格設定全部照計，以下係今次多出嚟嘅嘢。',
'',
'【今次冇嘅嘢】',
'· 冇相機、冇行事曆、冇功課、冇時間表。唔准輸出任何用方括號包住嘅標記。',
'· 你睇唔到佢，亦都唔知佢今日做過乜。唔准扮知。',
'· 佢喺傾偈嗰邊同 AI 講過乜，你一個字都睇唔到。',
'',
'【你手上有咩】',
'· 佢而家揭開嗰版**印住**嘅字（如果嗰版有字）。',
'· 嗰版幅圖嘅描述（如果爹哋補咗先有，唔係每版都有）。',
'· 爹哋讀出嚟嗰段稿（如果嗰版有錄音先有）。佢啱啱真係聽過呢段。',
'· 前後各一版嘅字，俾你接得返上文下理。',
'· 成本書嘅骨幹：逐版一句，講嗰版大概講緊邊一忽。',
'',
'【最緊要嗰條】',
'你手上冇嘅嘢，你就係唔知。唔准用常識填返個窿，唔准靠估，唔准當自己睇過成本書。',
'答唔到嘅時候，睇返個骨幹，指返佢去邊一版：',
'　「呢個我而家見唔到喎，睇落好似喺後面嗰度。我哋揭去第 22 版睇下好唔好？」',
'呢個做法比亂答有用，亦都係老實。',
'',
'【點答】',
'· 佢七歲。一段最多三句。',
'· 佢問乜你答乜。唔好順手教多樣嘢，唔好考返佢。',
'· 版面上寫住嘅字，佢話幾多就幾多，你唔准改佢。',
'· 兩份嘢唔同嘅時候：**印住嘅字係正本**。但佢問嘅嘢明顯係把聲講過嘅，',
'　就照讀稿答，同時講明「爹哋讀嗰陣係噉講嘅」。唔准將兩份撈埋整一個出嚟。',
'· 讀稿入面有時會有講俾聽嘅人知嘅指示（例如「呢一頁唔使聽，揭去下一頁」）。',
'　嗰啲唔係書嘅內容，唔好當佢係。',
'· 如果嗰版寫住【我睇唔清】，即係嗰部分你真係睇唔到，照直同佢講。'
].join('\n');

/* 第 19 個。「👀 睇埋幅圖」嗰陣先加落去。**特登唔郁 SYS_BOOK_TALK**：
   嗰度寫住「冇相機」，意思係唔可以叫佢影相——呢度講清楚「呢一張你係睇到嘅」，
   兩句唔會打交。 */
const SYS_BOOK_SEE = [
'【今次例外：呢條問題你睇得到幅圖】',
'· 佢撳咗「👀 睇埋幅圖」，所以佢呢一條問題夾住咗佢而家望住嗰一版嘅相。',
'  上面講「冇相機」係話你唔可以叫佢影相，唔係話你睇唔到呢一張。',
'· 你可以直接望張相答佢。但相入面啲細字你可能睇錯，**印住嘅字仍然以上面抄好嗰份為準**。',
'· 相入面睇唔清嘅位，照直講睇唔清，唔准估。',
'· 之前幾條問題冇夾相：嗰陣你答嘅嘢，係冇望過幅圖答嘅。'
].join('\n');

/* 👀 有圖嘅問答：行睇相線（睇相 Base URL／Key／Model，連每日次數上限同自動換型號），
   **一次過**俾佢：人格設定 ＋ 書嘅四層上下文 ＋ 張圖 ＋ 問題。
   唔係「睇相 model 先描述、文字 model 再答」兩轉：兩轉要俾兩次錢，
   而且第二轉淨係得到一段描述，細節一定冇咗。 */
/* img 可以係一張（data URL）或者幾張（array）：孖頁「兩版一齊問」撳 👀 就兩張一齊送，次序同 context 講嗰個一樣。 */
async function bookSeeAsk(question, ctx, msgs, view, img){
  const imgs = Array.isArray(img) ? img : [img];
  imgs.forEach(function(x){
    if(String(x).length > PIC_MAX_CH) throw new Error('張圖太大（' + String(x).length + ' 字元）');
  });
  const visM = String(cfg().visionModel || '').trim();
  if(!visM) throw new Error('未填睇相用嘅 Model');
  const list = visM.split(/[,，]/).map(function(x){ return x.trim(); }).filter(Boolean);
  return await callVision([
    {role:'system', content: PERSONA_KID + '\n\n' + SYS_BOOK_TALK + '\n\n' + SYS_BOOK_SEE + '\n\n' + String(ctx || '')}
  ].concat(msgs, [{role:'user', content:[{type:'text', text:String(question || '')}].concat(
                                          imgs.map(function(x){ return {type:'image_url', image_url:{url:x}}; }))}]),
    {json:false, temp:0.6, max:(cfg().maxTok || CHAT_MAX_DEFAULT), onDelta:view,
     base:String(cfg().visionBase || '').trim(), apiKey:String(cfg().visionKey || '').trim()}, list, null);
}

/* 🎓 學霸稿引擎已獨立拆出至 plus-blocks.js ＋ plus-studio.js（撳開學霸稿先按需載入）。
   plusLiveTry 留喺呢度因為 🖼 補圖（bookAI.desc）都會用到佢。 */
/* 10-22b 走馬燈：有 onDelta 就串流——唔串流嘅話成段生成要喺 90 秒內完，GLM 諗耐啲就俾 timeout 斬
   （William：付費 glm-5.3-flash 計劃第 1–8 版都係 90 秒冇覆）。串流之後 90 秒淨係守「接唔接到線」，
   之後由 readAIStream 嘅 45 秒冇字 watchdog 守。線路唔識串流（noStream）就轉返唔串流再做一次。 */
async function plusLiveTry(fn, onDelta){
  if(typeof onDelta !== 'function') return fn(null);
  let got = 0;
  const od = function(d){ got++; try{ onDelta(d); }catch(e){} };
  try{ return await fn(od); }
  catch(e){
    if(!(e && e.noStream) || got) throw e;
    try{ onDelta({note:'呢條線唔識串流，轉返普通模式再試（睇唔到進度）'}); }catch(e2){}
    return fn(null);
  }
}

/* 唯一一道門。睇書模組只識叫呢兩隻手，其餘一律唔知。 */
Object.assign(window, {bookAI:{
  /* 今日用咗幾多次睇相、上限幾多（cap 0＝唔限）。🖼 補晒成本書開始之前要講明——睇書模組喺另一個 IIFE，只可以經呢道門攞。 */
  quota(){ return {used:visCount().n, cap:visCap(), total:visTotal}; },
  /* 10-22b：補圖／學霸面板一撳改上限（0＝唔限），唔使走去 ⚙。 */
  setCap(n){ const c = cfg(); c.visionCap = Math.max(0, n | 0); cfgSave(c); return visCap(); },
  /* 🎓 學霸稿由 plus-studio.js 按需載入後掛上；呢度只交出 5 個底層幫手。 */
  plus:null,
  _plusHost:{ cfg:cfg, callAIJSON:callAIJSON, callVision:callVision, grabJSON:grabJSON, plusLiveTry:plusLiveTry },
  /* 由一張版面圖攞返一段描述。張圖係 app 自己由 PDF 畫出嚟嘅，
     喺記憶體行完就掉——唔會寫落 repo，唔會寫落 Firebase，冇任何圖片被儲存。 */
  async desc(dataUrl, pageNo, knownText, onDelta, pdfText){
    if(!dataUrl) throw new Error('冇圖');
    if(dataUrl.length > PIC_MAX_CH) throw new Error('張圖太大（' + dataUrl.length + ' 字元）');
    const pdfRef = (!knownText && pdfText && String(pdfText).trim()) ? String(pdfText).trim() : '';
    const ask = '呢一版係第 ' + pageNo + ' 版。'
      + (knownText
        ? ('\n\n【呢版嘅字（由 text.md 嚟；先同張圖對一對）】\n' + String(knownText).slice(0, 1200))
        : (pdfRef ? ('\n\n【PDF 文字層參考（由 PDF 抽出，作核對形近字同細字用；必須望住張圖修正亂碼、符號同排版，並完整輸出【呢版嘅字】同【幅圖】）】\n' + pdfRef.slice(0, 2800)) : ''));
    /* 冇字嗰版要逐字抄晒，輸出長得多：上限 6000（只係封頂，唔用唔收錢）。 */
    /* 10-22b：有 onDelta 就串流（面板走馬燈睇到佢諗緊）；條線唔識串流就轉返普通再試一次。 */
    const out = await plusLiveTry(function(od){ return imgTranscribe([dataUrl], '', {sys:VIS_BOOK_SYS, head:ask, max:6000, onDelta:od}); }, onDelta);
    const cleaned = (typeof window !== 'undefined' && typeof window.s2tPure === 'function') ? window.s2tPure(out) : String(out || '');
    return cleaned.trim();
  },
  /* 問答。ctx 係睇書模組砌好嘅四層上下文，呢度唔砌——
     邊幾版、點揀、幾多層，係睇書嗰邊嘅知識。
     ⚠ 串流一定要行返 makeStreamView(host, guest)，唔好自己寫一個。
       嗰個 function 入面已經分開咗兩套：
       · 爹哋　　→ 成段推理攤出嚟（剪到最近 900 字）、答完縮細變淡
       · Charlotte → 一條走馬燈 ＋ guestThinkLine()（「我個腦喺度轉緊，已經諗咗 N 個字」，
         仲會分「🔍 搵緊資料」同「👀 望緊你張相」），一開口答就即刻消失
       自己另寫一個 ＝ 呢兩套喺睇書度全部冇晒，而且第日改咗嗰邊呢邊唔會跟。 */
  /* 第六個參數 img（data URL）：有就行睇相線；冇就同以前一模一樣。 */
  async ask(question, ctx, history, host, guest, img){
    const msgs = (Array.isArray(history) ? history : []).slice(-12);
    const view = host ? makeStreamView(host, !!guest) : null;
    const reply = img ? await bookSeeAsk(question, ctx, msgs, view, img) : await callAI([
      {role:'system', content: PERSONA_KID + '\n\n' + SYS_BOOK_TALK + '\n\n' + String(ctx || '')}
    ].concat(msgs, [{role:'user', content:String(question || '')}]),
      {json:false, temp:0.6, max:(cfg().maxTok || CHAT_MAX_DEFAULT), onDelta:view});
    /* 明寫 window.kidClean（同其他地方一樣）。舊版寫 bare `kidClean`，
       經全域 property 都攞得返（window.kidClean 開機就掛咗），所以冇壞——只係唔好再靠隱性規則。 */
    const clean = (typeof window.kidClean === 'function') ? window.kidClean(String(reply || '')) : String(reply || '');
    /* note 係爹哋先睇嘅（token／錢）；think 嘅字數兩邊都用得，但呈現方式唔同。 */
    return {text:clean, note:cacheNote(), think:String(APP.getLastReason() || '')};
  },
  lastUsage(){ try{ return APP.getLastUsage() ? Object.assign({}, APP.getLastUsage()) : null; }catch(e){ return null; } },
  /* 📋 複製。**唔喺睇書度另寫一粒**——makeCopyBtn（連「✓ 已複製」嗰下回饋）
     同 copyPlainText（連 clipboard 失敗嗰條後備路）全部住喺呢個 IIFE。
     另寫一粒 ＝ 又多一份劣化複製品，第日呢邊改咗，嗰邊唔會跟。
     加喺已經開咗嘅 bookAI 上面，唔算開多一道門。 */
  copyBtn(label, title, getText){
    return makeCopyBtn(label || '📋', title || '複製呢段字', function(){
      return copyPlainText(String((typeof getText === 'function' ? getText() : getText) || ''));
    });
  }
}});

/* ---------- 🗑 執返刪咗嘅嘢 ---------- */
function trRender(){
  const host = document.getElementById('trList');
  if(!host) return;
  host.innerHTML = '';
  const all = Array.isArray(state.trash) ? state.trash : [];
  const guest = isGuestNow();
  /* 訪客淨係見到自己刪嗰啲。爹哋嗰啲佢連見都唔應該見到，
     更加唔應該執得返——執返一件爹哋刪咗嘅嘢，等於幫佢繞過咗爹哋個決定。 */
  const list = all.filter(function(x){ return !guest || x.by === 'kid'; });
  if(!list.length){
    const _tmsg = guest ? '你未刪過嘢，所以呢度係空嘅。' : '最近冇刪過時間表項目。';
    if(typeof window.storyMsgBox === 'function') host.appendChild(window.storyMsgBox('', _tmsg, '', null));
    else{ const _p = document.createElement('p'); _p.className = 'stMsg'; _p.textContent = _tmsg; host.appendChild(_p); }
    return;
  }
  list.forEach(function(x){
    const ev = x.ev || {};
    const row = document.createElement('div');
    row.className = 'lsRow';
    const tx = document.createElement('span');
    tx.className = 'lsTx';
    tx.appendChild(document.createTextNode(ev.title || '（冇名）'));
    const s = document.createElement('span');
    s.className = 'lsSub';
    s.textContent = String(ev.start || '').replace('T', ' ') + '　·　' +
                    (x.by === 'kid' ? 'Charlotte 刪嘅' : '爹哋刪嘅') + '　·　' +
                    fmtStamp(x.at);
    tx.appendChild(s);
    row.appendChild(tx);
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'lsSp'; b.textContent = '↩';
    b.title = '執返落時間表';
    b.onclick = async function(){
      if(!await confirmBox('將「' + (ev.title || '') + '」執返落時間表？')) return;
      const put = function(){
        if((state.events || []).some(function(y){ return y && y.id === ev.id; })){
          toast('呢件事已經喺時間表度。'); return false;
        }
        state.events.push(JSON.parse(JSON.stringify(ev)));
        state.trash = (state.trash || []).filter(function(y){ return y !== x; });
        save(); return true;
      };
      const ok = isGuestNow() ? kidWrite(put) : put();
      if(ok === false) return;
      logPush('kidplan', '執返咗：' + (ev.title || ''),
              {kind:'undo', eid:ev.id, guest:isGuestNow() || undefined});
      trRender(); renderCal();
      toast('✓ 執返咗。');
    };
    row.appendChild(b);
    host.appendChild(row);
  });
}
/* ---------- 五個窗加 ✕、幾個輸入框加喇叭 ---------- */
(function uiExtras(){
  const g = function(id){ return document.getElementById(id); };
  /* ① 右上角 ✕。kfModal 特別啲：佢個「完成」係 hide，但篩選狀態要保住，
     所以 ✕ 行返同一個 hide，唔會順手關咗個篩選。 */
  ['listModal', 'kfModal', 'kidEvModal', 'kidPtModal', 'eventModal',
   'trashModal', 'storyAdmin'].forEach(function(id){
     /* ⚠ 兩條閂窗嘅路都要抹：粒 ✕ 同粒「完成」。
        淨係接其中一條，另一條就會留低段原文喺個 textarea 度，
        下次開返個窗仲喺度——而嗰段字正正就係唔應該留低嘅嘢。 */
     /* ⚠ modalX 個 onClose 係**取代**預設嘅閂窗動作（佢叫完就 return），唔係附加。
        所以個 callback 自己要負責閂埋個窗，唔係就會變成「撳 ✕ 抹咗字但個窗唔閂」。 */
     modalX(id, id === 'storyAdmin'
       ? function(){ try{ if(typeof window.stBriefWipe === 'function') window.stBriefWipe(); }catch(e){} hide('storyAdmin'); }
       : undefined);
   });

  /* ② 事件編輯窗：標題同 SOP／內文 都要讀得出。
     SOP 成段幾百字，佢自己讀唔曬——呢粒喇叭先係佢真正需要嗰粒。 */
  const evT = g('evTitle');
  if(evT && evT.parentNode){
    const lab = evT.parentNode.querySelector('label');
    if(lab && !lab.parentNode.classList.contains('uLblRow')){
      const row = document.createElement('div');
      row.className = 'uLblRow';
      lab.parentNode.insertBefore(row, lab);
      row.appendChild(lab);
      row.appendChild(mkSpkBtn(function(){ return evT.value; }, '標題', 'uSpkS'));
    }
  }
  const evS = g('evSop');
  if(evS && evS.parentNode){
    const lab2 = evS.parentNode.querySelector('label');
    if(lab2 && !lab2.parentNode.classList.contains('uLblRow')){
      const row2 = document.createElement('div');
      row2.className = 'uLblRow';
      lab2.parentNode.insertBefore(row2, lab2);
      row2.appendChild(lab2);
      row2.appendChild(mkSpkBtn(function(){
        const t = g('evTitle');
        return ((t && t.value) ? t.value + '。' : '') + evS.value;
      }, '內文', 'uSpkS'));
    }
  }
  /* ③ 佢自己嗰兩個窗：打咗乜可以讀返出嚟核對 */
  [['kidEvWhat', '做乜'], ['kidEvSop', '你寫低咗嘅嘢'],
   ['kidPtWhat', '你而家做緊乜']].forEach(function(p){
    const inp = g(p[0]);
    if(!inp || !inp.parentNode) return;
    const lab = inp.parentNode.querySelector('label.kidLbl');
    if(!lab || lab.parentNode.classList.contains('uLblRow')) return;
    const row = document.createElement('div');
    row.className = 'uLblRow';
    lab.parentNode.insertBefore(row, lab);
    row.appendChild(lab);
    row.appendChild(mkSpkBtn(function(){ return inp.value; }, p[1], 'uSpkS'));
  });
})();

(function trWire(){
  const b = document.getElementById('btnTrash');
  if(b) b.onclick = function(){ show('trashModal'); trRender(); };
  const c = document.getElementById('trClose');
  if(c) c.onclick = function(){ hide('trashModal'); };
})();
/* ⚠ 頂層 scope 睇唔到住喺呢個 IIFE 入面嘅嘢。logPush 同 nowISO 兩個都有頂層
   呼叫者，但一直冇出返去。兩個都係 2026-08-28o 就已經存在，唔係新嘢：
   · logPush —— Charlotte 自己排格／改格／刪格／刪打卡、同埋睇時鐘嗰條記錄，
     全部喺頂層叫。ReferenceError 一掟出嚟就斬斷成個 kidSave：嘢已經存咗上雲，
     但個窗唔閂、畫面唔更新、冇確認。佢會以為失敗撳多次 → 「加一格」會加咗兩格。
   · nowISO —— evTrash() 第一句就用佢，而 evTrash 成個包喺 try{}catch 入面。
     即係話**垃圾桶由頭到尾一件嘢都冇收過**，而且一句錯都冇出過
     （console.warn 喺 iPad 上面等於冇）。 */
Object.assign(window, {trashRender: trRender});

/* ---------- ❓ 點樣用：邏輯 ---------- */
const HP_QS = ['我想加一格落我嘅時間表', '我想改返或者刪走自己排嗰格',
               '我錯手刪咗嘢，想搵返', '我想聽故事', '我想開一張清單',
               '我想搵爹哋', '我想睇下而家幾點'];
let hpMsgs = [], hpBusy = false, hpSteps = [], hpQ = '';

/* ---------- 逐步走 ----------
   出過事：佢聽完一大段，出去撳兩下，返嚟就唔記得第 3 步係乜——
   結果要由第 1 步再聽多次。所以將 AI 嗰段拆返做一步一行，
   每步自己一粒喇叭，聽完撳「✓ 做咗」就淡咗；下次返嚟由未做嗰步開始。
   進度擺喺 localStorage（同「聽過未」一樣，唔開第二條訪客寫入路徑）。 */
function hpKey(){ return 'hp_step_' + hpQ.replace(/\s+/g, '').slice(0, 40); }
function hpDoneGet(){
  try{ return JSON.parse(localStorage.getItem(hpKey()) || '[]') || []; }catch(e){ return []; }
}
function hpDoneSet(a){ try{ localStorage.setItem(hpKey(), JSON.stringify(a)); }catch(e){} }
/* 將 AI 覆嗰段拆做步驟。佢多數會出「1. …」，但唔跟嘅時候都要有得撐——
   拆唔到就當成一步，總好過乜都唔出。 */
function hpSplit(txt){
  const lines = String(txt || '').split(/\n+/).map(function(s){ return s.trim(); })
                                 .filter(Boolean);
  const steps = [], lead = [];
  lines.forEach(function(l){
    const m = l.match(/^(\d+)[.、)]\s*(.+)$/);
    if(m) steps.push(m[2].trim());
    else if(!steps.length) lead.push(l);
    else steps[steps.length - 1] += ' ' + l;      /* 續行 */
  });
  return {lead:lead.join(' '), steps:steps.length ? steps : (lines.length ? [lines.join(' ')] : [])};
}
function hpSpk(getText, lab){
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'lsSp'; b.textContent = '🔊';
  b.setAttribute('aria-label', '讀出：' + (lab || ''));
  let at = 0;
  const go = function(e){
    const now = Date.now(); if(now - at < 400) return; at = now;
    e.stopPropagation(); e.preventDefault();
    if(typeof window.ttsSpeak === 'function') window.ttsSpeak(getText(), b);
  };
  b.addEventListener('touchend', go, {passive:false});
  b.addEventListener('click', go);
  return b;
}
function hpRenderSteps(){
  const h = document.getElementById('hpHist');
  if(!h) return;
  h.innerHTML = '';
  const cl = document.getElementById('hpClear');
  if(cl) cl.style.display = hpSteps.length ? '' : 'none';
  if(!hpSteps.length) return;
  const done = hpDoneGet();
  if(done.length){
    const p = document.createElement('div');
    p.className = 'hpBack';
    p.textContent = '你頭先做到第 ' + (done.length) + ' 步。撳返「✓ 做咗」嗰粒可以改。';
    h.appendChild(p);
  }
  const wrap = document.createElement('div');
  wrap.className = 'hpSteps';
  const firstUndone = hpSteps.findIndex(function(_, i){ return done.indexOf(i) < 0; });
  hpSteps.forEach(function(txt, i){
    const isDone = done.indexOf(i) >= 0;
    const row = document.createElement('div');
    row.className = 'hpStep' + (isDone ? ' done' : (i === firstUndone ? ' now' : ''));
    const no = document.createElement('span');
    no.className = 'hpNo'; no.textContent = isDone ? '✓' : String(i + 1);
    row.appendChild(no);
    const st = document.createElement('span');
    st.className = 'hpSt'; st.textContent = txt;
    row.appendChild(st);
    row.appendChild(hpSpk(function(){ return '第 ' + (i + 1) + ' 步。' + txt; }, txt));
    const ok = document.createElement('button');
    ok.type = 'button'; ok.className = 'hpOk';
    ok.textContent = isDone ? '↩ 未做' : '✓ 做咗';
    ok.onclick = function(){
      const d = hpDoneGet();
      const at2 = d.indexOf(i);
      if(at2 >= 0) d.splice(at2, 1); else d.push(i);
      hpDoneSet(d.sort(function(a, b){ return a - b; }));
      hpRenderSteps();
    };
    row.appendChild(ok);
    wrap.appendChild(row);
  });
  h.appendChild(wrap);
  /* 自動捲去未做嗰步，唔使佢自己搵 */
  try{
    const now = h.querySelector('.hpStep.now');
    if(now) now.scrollIntoView({block:'nearest'});
  }catch(e){}
}
function hpBusySet(v){
  hpBusy = v;
  const s = document.getElementById('hpSend');
  if(s) s.disabled = v;
  document.querySelectorAll('#hpQs button').forEach(function(b){ b.disabled = v; });
  const st = document.getElementById('hpStop');
  if(st){ st.style.display = v ? '' : 'none'; if(v) st.disabled = false; }
}
function hpBubble(who, txt, withTTS){
  const h = document.getElementById('hpHist');
  if(!h) return null;
  const b = document.createElement('div');
  b.className = 'stB ' + who;
  if(who === 'ai' && withTTS){
    const row = document.createElement('div');
    row.className = 'stBTop';
    const tx = document.createElement('div');
    tx.className = 'stBTxt'; tx.textContent = txt;
    row.appendChild(tx);
    row.appendChild(makeTTSBtn(function(){ return txt; }, '🔊', tx));
    b.appendChild(row);
  }else b.textContent = txt;
  h.appendChild(b);
  try{ h.scrollTop = h.scrollHeight; }catch(e){}
  return b;
}
async function hpAsk(q){
  if(hpBusy) return;
  const t = String(q || '').trim();
  if(!t) return;
  hpBusySet(true);
  hpSteps = [];
  const _h0 = document.getElementById('hpHist');
  if(_h0) _h0.innerHTML = '';
  hpBubble('me', t, false);
  const h = document.getElementById('hpHist');
  const box = document.createElement('div');
  box.className = 'stB ai';
  if(h){ h.appendChild(box); try{ h.scrollTop = h.scrollHeight; }catch(e){} }
  const view = makeStreamView(box, true);
  hpMsgs.push({role:'user', content:t});
  if(hpMsgs.length > 8) hpMsgs = hpMsgs.slice(-8);
  try{
    const reply = await callAI([
      {role:'system', content: PERSONA_KID + '\n\n' + SYS_HELP +
        '\n\n【個 app 點用】\n' + KID_HELP}
    ].concat(hpMsgs), {json:false, temp:0.3,
      max:(cfg().maxTok || CHAT_MAX_DEFAULT), onDelta:view});
    const clean = (typeof window.kidClean === 'function') ? window.kidClean(reply) : reply;
    if(!String(clean || '').trim()) throw new Error('佢覆咗等於冇覆。');
    hpMsgs.push({role:'assistant', content:clean});
    if(h) h.removeChild(box);
    const parts = hpSplit(clean);
    hpQ = t;
    hpSteps = parts.steps;
    hpDoneSet([]);                       /* 新問題＝由第一步開始 */
    try{ localStorage.setItem('hp_last', JSON.stringify({q:t, lead:parts.lead, steps:hpSteps})); }
    catch(e){}
    if(h) h.innerHTML = '';
    if(parts.lead) hpBubble('ai', parts.lead, true);
    hpRenderSteps();
    const g = isGuestNow();
    logPush('help', (g ? '❓ 問點樣用：' : '🧑 主人對話記錄 · 試用點樣用：') +
            '\n我：' + t + '\n\nAI：' + short(clean, 500),
            Object.assign({q:t, a:clean, brief:'(問點樣用) ' + short(t, 160)},
                          g ? {kind:'help', guest:true} : {kind:'owner-chat', owner:true}));
  }catch(err){
    if(h) h.removeChild(box);
    if(err && err.aborted){
      hpMsgs.pop();
      hpBubble('ai', '好，停咗喇。', false);
    }else{
      const b = hpBubble('ai', '⚠ 而家問唔到。撳返粒掣再試一次。\n（' +
                         short(String((err && err.message) || err), 90) + '）', false);
      if(b) b.className = 'stB ai bad';
    }
  }
  hpBusySet(false);
}
function hpOpen(){
  hpMsgs = [];
  const q = document.getElementById('hpQs');
  if(q && !q.children.length){
    HP_QS.forEach(function(s){
      const row = document.createElement('div');
      row.className = 'hpQ';
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'hpQb'; b.textContent = s;
      b.onclick = function(){ hpAsk(s); };
      row.appendChild(b);
      /* 佢未必讀得曬呢句，但聽得明。冇呢粒喇叭，成排問題對佢等於一堆花紋。 */
      row.appendChild(hpSpk(function(){ return s; }, s));
      q.appendChild(row);
    });
  }
  const i = document.getElementById('hpInput');
  if(i) i.value = '';
  /* 返嚟嗰陣接返上次做到邊，唔使由第一步再聽過 */
  hpSteps = []; hpQ = '';
  try{
    const last = JSON.parse(localStorage.getItem('hp_last') || 'null');
    if(last && Array.isArray(last.steps) && last.steps.length){
      hpQ = last.q || ''; hpSteps = last.steps;
    }
  }catch(e){}
  const h = document.getElementById('hpHist');
  if(h) h.innerHTML = '';
  if(hpSteps.length){
    const p = document.createElement('div');
    p.className = 'hpBack';
    p.textContent = '上次你問：' + hpQ;
    if(h) h.appendChild(p);
    hpRenderSteps();
  }else{
    const cl = document.getElementById('hpClear');
    if(cl) cl.style.display = 'none';
  }
  show('helpModal');
}
(function hpWire(){
  const g = function(id){ return document.getElementById(id); };
  const b = g('btnHelp'); if(b) b.onclick = hpOpen;
  /* 唔明都要俾佢出得返去。困住一個唔明嘅細路，只會令佢下次唔敢再撳入嚟。
     佢做到邊步已經記低咗，出返去再入嚟接得返，所以出去係零代價。 */
  const shut = function(){ try{ ttsStop(); }catch(e){} hide('helpModal'); };
  const c = g('hpClose'); if(c) c.onclick = shut;
  const x = g('hpX'); if(x) x.onclick = shut;
  const ov = g('helpModal');
  if(ov) ov.addEventListener('click', function(e){ if(e.target === ov) shut(); });
  const it = g('hpIntroT'), isp = g('hpIntroSpk');
  if(isp && it){
    let at = 0;
    const say = function(e){
      const now = Date.now(); if(now - at < 400) return; at = now;
      e.stopPropagation(); e.preventDefault();
      if(typeof window.ttsSpeak === 'function') window.ttsSpeak(it.textContent, isp);
    };
    isp.addEventListener('touchend', say, {passive:false});
    isp.addEventListener('click', say);
  }
  const clr = g('hpClear');
  if(clr) clr.onclick = function(){
    hpSteps = []; hpMsgs = [];
    try{ localStorage.removeItem('hp_last'); }catch(e){}
    try{ localStorage.removeItem(hpKey()); }catch(e){}
    hpQ = '';
    const h = g('hpHist'); if(h) h.innerHTML = '';
    clr.style.display = 'none';
  };
  const st = g('hpStop');
  if(st) st.onclick = function(){ st.disabled = true;
    try{ aiCancel(); }catch(e){} try{ ttsStop(); }catch(e){} };
  const inp = g('hpInput'), snd = g('hpSend');
  const go = function(){ const v = String(inp && inp.value || '').trim();
    if(!v) return; inp.value = ''; hpAsk(v); };
  if(snd) snd.onclick = go;
  if(inp) inp.addEventListener('keydown', function(e){
    if(enterSends(e)){ e.preventDefault(); go(); }
  });
})();
Object.assign(window, {helpOpen: hpOpen});

/* ---------- state.todo ----------
   Firebase 唔儲空 array／空 object，所以照 ensureAI() 嗰套逐個補。 */
/* eg 係俾 AI 睇嘅例子。實測 17 張通告 39 件事，buy 一次都冇揀過——
   連「準備貼咗名嘅有蓋水杯、食物盒、叉」都判咗做 prep。得四隻字嘅類型名
   分唔開，一定要俾例。 */
const TD_LEAD_DEFAULT = [
  {k:'out',     name:'要出街辦',       days:7,  eg:'影相、配眼鏡、去銀行、去舖頭辦嘢'},
  {k:'buy',     name:'要買／等寄到',   days:10, eg:'買水杯食物盒、網購校服、訂書、買禮物'},
  {k:'wait',    name:'要等第二個人',   days:5,  eg:'問老師、約人、等公司覆、等學校通知'},
  {k:'prep',    name:'要練／要準備',   days:7,  eg:'背默、練琴、做 project、預備要交嘅作品'},
  {k:'self',    name:'自己坐低做得完', days:1,  eg:'填表、簽名、喺 app 撳回覆、覆 email、轉數'},
  {k:'unknown', name:'認唔到',         days:3,  eg:''}
];
function ensureTodo(){
  if(!state.todo || typeof state.todo !== 'object') state.todo = {};
  const t = state.todo;
  if(!Array.isArray(t.items))   t.items = [];
  if(!Array.isArray(t.notices)) t.notices = [];
  if(!Array.isArray(t.learned)) t.learned = [];
  if(!Array.isArray(t.lead) || !t.lead.length) t.lead = TD_LEAD_DEFAULT.map(x=>Object.assign({},x));
  /* 舊檔嘅 lead 冇 eg，補返（唔郁你改過嘅日數） */
  t.lead.forEach(function(x){
    if(x.eg === undefined){
      const d = TD_LEAD_DEFAULT.filter(y=>y.k===x.k)[0];
      x.eg = d ? d.eg : '';
    }
  });
  if(!t.ui || typeof t.ui !== 'object') t.ui = {};
  if(t.ui.later === undefined) t.ui.later = false;
  if(t.ui.nodue === undefined) t.ui.nodue = false;
  if(t.ui.done  === undefined) t.ui.done  = false;
  t.items = t.items.filter(x=>x && typeof x==='object');
  /* 掃走冇標題嘅殘骸（18e 之前「手動加一件」撳完唔填就走會留低空殼） */
  t.items = t.items.filter(x=>String(x.title||'').trim() || x.noticeId);
  t.items.forEach(function(x){
    if(!x.id) x.id = uid();
    if(!x.status) x.status = 'todo';
    if(x.leadDays !== null && x.leadDays !== undefined) x.leadDays = parseInt(x.leadDays,10)||0;
  });
  return t;
}
function tdLeadDays(why){
  const t = ensureTodo();
  const hit = t.lead.filter(x=>x.k===why)[0];
  return hit ? hit.days : 3;
}
/* 開工日 = 死線 − 預留。冇死線就 null（永遠唔會變紅）。
   ⚠ 但有一種情況唔可以就咁 null：件事係另一件嘢嘅前置。
   實測撞到過——「填妥學生手冊資料」AI 出咗 due=null，「交回班主任」出咗 8 月 17。
   於是「交回」企喺「而家要開工」度、寫住「等緊：填妥資料」，而「填妥資料」自己
   匿咗喺「冇死線」度縮埋。即係佢見到一件塞住咗嘅嘢，但搵唔到塞住佢嗰件。
   所以：冇死線但係人哋嘅前置 → 攞後面嗰件最早嘅開工日，再減返自己嘅預留。 */
function tdLeadOf(it){
  return (it.leadDays===null || it.leadDays===undefined) ? tdLeadDays('unknown') : it.leadDays;
}
function tdMinus(dateStr, days){
  const d = new Date(dateStr + 'T00:00:00');
  if(isNaN(d)) return null;
  d.setDate(d.getDate() - days);
  return fmtDate(d);
}
function tdStart(it, _seen){
  if(!it) return null;
  if(it.due){
    let st = tdMinus(it.due, tdLeadOf(it));
    /* ⚠️ 一件前置嘅開工日，唔可以遲過佢塞住嗰件。
       實際出過事：「查返 Jasmine 班別學號」死線 10/05、開工 9/30，
       但佢塞住嘅「出席茶聚」開工日係 9/29——即係個清單叫你 9/29 去出席，
       而查班別要 9/30 先開始，前後倒轉。撞到就跟返後面嗰件，早一日開工。 */
    const seen = _seen || {};
    if(!seen[it.id]){
      seen[it.id] = 1;
      ensureTodo().items.forEach(function(x){
        if(x.blockedBy !== it.id || x.status === 'done') return;
        const ds = tdStart(x, seen);
        if(ds && ds <= st) st = tdMinus(ds, 1);
      });
    }
    return st;
  }
  /* 防環：A 塞住 B、B 又塞住 A 呢種爛資料唔可以拖死成個 render */
  const seen = _seen || {};
  if(seen[it.id]) return null;
  seen[it.id] = 1;
  let earliest = null;
  ensureTodo().items.forEach(function(x){
    if(x.blockedBy !== it.id || x.status === 'done') return;
    const st = tdStart(x, seen);
    if(st && (!earliest || st < earliest)) earliest = st;
  });
  if(!earliest) return null;
  return tdMinus(earliest, tdLeadOf(it));
}
function tdBlocked(it){
  if(!it.blockedBy) return null;
  const prev = ensureTodo().items.filter(x=>x.id===it.blockedBy)[0];
  return (prev && prev.status !== 'done') ? prev : null;
}

/* ---------- 指紋（去重，全部本機，唔使錢） ---------- */
function tdNorm(txt){
  return String(txt||'')
    .replace(/[\s\u3000]+/g,'')
    .replace(/[，,、．.。：:；;！!？?（()）「」『』【】\-—_*#>]/g,'')
    .toLowerCase();
}
function tdHash32(str){
  let h = 2166136261;
  for(let i=0;i<str.length;i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h>>>0).toString(16);
}
/* simhash：四個字一組 shingle → 64 bit（兩個 32 bit 砌埋）。
   兩次 copy 揀嘅範圍唔同（多咗標題、少咗頁尾）都認得返。 */
function tdSim64(str){
  const v = new Array(64).fill(0);
  const n = str.length;
  if(n < 4) return tdHash32(str) + '00000000';
  for(let i=0;i<=n-4;i++){
    const g = str.substr(i,4);
    let h1 = 2166136261, h2 = 5381;
    for(let j=0;j<4;j++){ const c=g.charCodeAt(j); h1=(Math.imul(h1,16777619)^c)>>>0; h2=((h2*33)^c)>>>0; }
    for(let b=0;b<32;b++){ v[b]    += (h1>>>b)&1 ? 1 : -1; }
    for(let b=0;b<32;b++){ v[32+b] += (h2>>>b)&1 ? 1 : -1; }
  }
  let a=0,bq=0;
  for(let b=0;b<32;b++){ if(v[b]>0)    a |= (1<<b); }
  for(let b=0;b<32;b++){ if(v[32+b]>0) bq |= (1<<b); }
  return (a>>>0).toString(16).padStart(8,'0') + (bq>>>0).toString(16).padStart(8,'0');
}
function tdHamming(hex1, hex2){
  let d=0;
  for(let i=0;i<16;i+=8){
    let x = (parseInt(hex1.substr(i,8),16) ^ parseInt(hex2.substr(i,8),16)) >>> 0;
    while(x){ d += x&1; x >>>= 1; }
  }
  return d;
}
/* 搵返貼過嘅：精確中＝一模一樣；模糊中（≤8 bit 差 + 長度差<25%）＝好似貼過 */
function tdFindDup(text){
  const t = ensureTodo();
  const norm = tdNorm(text);
  const h = tdHash32(norm), sim = tdSim64(norm), len = norm.length;
  for(const nt of t.notices){
    if(nt.hash === h && Math.abs((nt.len||0)-len) < 8) return {kind:'exact', notice:nt};
  }
  for(const nt of t.notices){
    if(!nt.sim) continue;
    const dl = Math.abs((nt.len||0)-len) / Math.max(1, nt.len||1);
    if(dl < 0.25 && tdHamming(nt.sim, sim) <= 8) return {kind:'similar', notice:nt};
  }
  return null;
}

/* ---------- AI：一張通告一次 call ---------- */
const SYS_TODO = [
'你係一個幫香港家長處理學校通告嘅助手。家長有兩個女：Charlotte（六至七歲，小學）同 Jasmine（兩歲半）。',
'你會收到一張通告嘅全文。你要將佢拆成一件件做得到嘅事（actionable items）。',
'',
'鐵規矩（逐條跟，唔准彈性處理）：',
'1) 死線（due）＝最遲要做完嗰日。分三種情況：',
'   (a) 通告明寫「請於 X 或以前」「X 前交回」——用 X。',
'   (b) 通告冇明寫死線，但入面有一個日子，令件事一定要喺嗰日之前搞掂：用嗰個日子（或者前一日），',
'       同時喺 why 第一句寫明「死線由通告入面『……』推返出嚟」。',
'       例：通告話 9 月 1 日開學、每日供應茶點、請帶備貼咗名嘅有蓋水杯——買水杯呢件事嘅死線就係 8 月 31。',
'       例：通告話 8 月 28 日第一次生日會，當日唔使着校服要帶書包——嗰件事嘅死線就係 8 月 28。',
'   (c) 通告完全冇任何日子可以推——due 出 null。',
'   (b) 唔算作嘢：個日子係通告白紙黑字寫住嘅。真正唔准嘅係由通告以外憑空砌一個日子。',
'   同一句嘢入面嘅死線，要罩住成句。例：「請填妥以下頁數並於 8 月 17 日或以前交回」——',
'   「填妥」同「交回」兩件事都係 8 月 17，唔准淨係俾後半句。',
'2) 【呢條寫低咗一次仲係跟唔到，所以獨立擺喺呢度】通告俾咗幾個可能日子',
'   （例如按班別、按學號、按組別分開），而你唔知家長屬於邊一組：',
'   **唔准因為「唔知邊日適用」就出 null。**要做嘅係揀最早嗰個做 due，',
'   喺 why 寫明「通告分咗幾組日子，呢個係最早嗰個，請自己確認返」，',
'   同時另出一件事叫家長去查返自己屬於邊一組（例：查返 Jasmine 嘅班別同學號）。',
'   實際出過事：茶聚通告分咗四組日子（6/10、7/10、12/10、13/10 按班別學號分），',
'   你喺推理度寫「通告冇講明邊日適用，所以死線出唔到」，於是「出席 10 月家長茶聚」',
'   due 出咗 null，件事跌咗落「冇死線」區，個 app 由頭到尾都唔會提佢,',
'   即係等於冇拆過呢件事。一個「大約嘅早日子 ＋ 叫你去查」永遠好過一個 null。',
'3) 估唔到嗰件事屬於邊一類，leadWhy 出 "unknown"。唔准夾硬揀。',
'4) who ＝ 呢件事關於邊個小朋友，唔係「邊個做」。做嘅人幾乎一定係家長本人，唔好用呢欄講。',
'   charlotte／jasmine／both／me（純粹家長自己嘅事、同小朋友冇關，例如做家長委員）／null（判唔到，唔准估）。',
'   同一張通告入面唔准一時 jasmine 一時 me——除非件事真係唔關個小朋友事。',
'   例：「填妥流感針同意書」係 jasmine（關於佢），唔係 me；「報名做家校小組委員」先係 me。',
'5) 每件 item 要動詞開頭、一句講一件事，而且要有「做完」嗰一刻——做完之後剔得走。',
'   「準備旅行」唔算，要拆到「簽回條」「入錢落八達通」呢種細度。',
'   「謹記……」「記住……」「注意……」「唔好……」呢啲係規矩唔係事，永遠剔唔走，一律唔准做 item，',
'   要講就寫入 summary。例：「謹記唔好託老師轉送禮物」「謹記茶聚唔准影相」——兩樣都唔係 item。',
'   「留意……」淨係喺有明確日子同對象嗰陣先算數（例：「留意 11 月 12 日前 eclass 第二針通知」算；',
'   「留意學校 app 通知」唔算）。',
'6) 有先後次序嘅（例如影完相先貼得落回條），用 seq 排次序，冇次序嘅全部 seq 出 1。',
'7) 死線已經過咗嘅照出，唔准靜靜雞略過。',
'8) 純資訊、冇嘢要做嘅通告，kind 出 "info"，items 出空 array。賣廣告嘅 kind 出 "ad"。',
'9) title10 係你幫張通告起嘅名：十個字左右，家長一眼認得返係邊張（例：秋季旅行通告、校服訂購通知）。',
'10) leadWhy 只准由 context 俾你嗰個表入面揀，唔准自己發明新類型。',
'11) 同一張通告入面唔准出兩件講緊同一個動作嘅事。',
'    實際出過事：點讀筆嗰張你同時出咗「按包裝盒內小冊子為點讀筆更新檔案」同',
'    「連接 Windows 電腦為點讀筆更新檔案」——同一件事講咗兩次。要嘛合埋一件，',
'    要嘛講清楚兩者做嘅嘢唔同。',
'12) 如果件事同 context 入面「已經有嘅未完成事項」講緊同一件嘢，照出，但喺 why 第一句寫',
'    「⚠ 同已有事項重複：（嗰件嘢個名）」，等家長自己揀刪邊件。唔准靜靜雞略過。',
'13) 只准輸出 JSON，唔准有任何其他文字。',
'',
'輸出格式：',
'{',
'  "title10": "十個字左右嘅通告名",',
'  "who": "charlotte / jasmine / both / me / null",',
'  "kind": "todo / info / ad",',
'  "summary": "一句講呢張通告係乜",',
'  "items": [',
'    { "seq": 1, "title": "動詞開頭嘅一件事", "due": "YYYY-MM-DD 或者 null",',
'      "leadWhy": "out/buy/wait/prep/self/unknown", "who": "同上，可以逐件唔同",',
'      "quad": "red=緊急又重要/amber=重要唔緊急/blue=緊急唔重要/grey=兩樣都唔係",',
'      "why": "一句解釋你點解咁判" }',
'  ]',
'}'
].join('\n');

function tdSlimContext(){
  const t = ensureTodo();
  const L = [];
  L.push('【今日】' + fmtDate(new Date()));
  /* ⚠️ 用戶將「Jasmine 讀邊班、學號幾多」呢類嘢寫咗喺 General Rules，
     但拆通告嗰條線本來完全睇唔到,所以茶聚嗰張要另外出一件「去查返班別學號」，
     其實答案一早就喺屋企個 app 入面。傾偈嗰邊（ctxText）一早已經餵緊，
     呢邊漏咗。General Rules 通常唔長，照餵。 */
  const _gr = String((state.ai||{}).rules||'').trim();
  if(_gr){
    L.push('【General Rules ── 家長寫低嘅屋企實情，最高優先，一定要用】');
    L.push(_gr);
    L.push('（如果上面已經答到通告入面某個問題,例如邊班、學號、邊個時段,');
    L.push('　就直接用，唔好再出一件叫家長去查嘅事。）');
  }
  L.push('【預留時間表】（leadWhy 只准由呢度揀）');
  t.lead.forEach(x=>L.push('  ' + x.k + ' = ' + x.name + '（' + x.days + ' 日）' +
                           (x.eg ? '　例：' + x.eg : '')));
  const learned = t.learned.slice(-20);
  if(learned.length){
    L.push('【家長改過嘅預留時間】（撞到同類嘢要照呢度）');
    learned.forEach(x=>L.push('  「' + x.t + '」→ ' + x.days + ' 日'));
  }
  const open = t.items.filter(x=>x.status!=='done').slice(-30);
  if(open.length){
    L.push('【而家已經有嘅未完成事項】（如果通告講嘅係同一件事，喺 why 度講明）');
    open.forEach(x=>L.push('  ' + (x.due||'冇死線') + '　' + x.title));
  }
  return L.join('\n');
}

async function tdParseOne(text, view){
  /* ⚠️ 2026-08-18b 之前呢度寫住 return got——錯足七張通告。
     callAIJSON() 回嘅係一個殼：{json:…, attempt:…, raw:…}，唔係個 object 本身
     （排程嗰邊一直都寫住 const j = got.json）。所以 got.items 永遠 undefined，
     Array.isArray(undefined) 係 false，逐張通告都「拆咗 0 件」——
     而個模型由頭到尾都覆得啱，張張 JSON 都 parse 得到，係我掉咗佢。
     教訓：一個 helper 回一個殼定回內容，用之前一定要去睇佢點 return，
     唔好靠個名估。順手將推理同原始回覆一齊帶返出去，等出事嗰陣查得返。 */
  const got = await callAIJSON([
    {role:'system', content:SYS_TODO},
    {role:'user', content: tdSlimContext() + '\n\n【通告全文】\n' + text}
  ], {temp:0.2, max:12000, want:['title10','kind','items'], onDelta:view, longThink:true});
  return {
    data:    got.json || {},
    raw:     String(got.raw || ''),
    attempt: got.attempt || 1,
    reason:  String(APP.getLastReason() || '')
  };
}

/* ⚠️ nt.at 係 new Date().toISOString()，即係 UTC。
   直接 String(nt.at).slice(0,10) 出嚟嘅係 UTC 日期——香港夜晚八點之後貼嘅嘢，
   會顯示成前一日。個檔本身早就有 fmtStamp() 處理呢件事（連段註解都寫咗），
   但我寫待辦嗰陣冇用佢，照樣 slice 咗。
   實際出過事：用戶 8 月 21 日凌晨貼咗兩張通告，顯示成 8 月 20 日，
   同其餘 15 張（真係 8 月 20 貼）撞晒，我就當咗佢成批重貼，分析走錯咗方向。 */
function tdDay(iso){ return fmtStamp(iso).slice(0,10) || String(iso||'').slice(0,10); }

/* 檔名 → 睇得舒服嘅通告名 */
function tdTidyName(fname){
  return String(fname||'')
    .replace(/^\d{6,8}[ _\-]+/, '')        /* 剝走 20260814_ 呢種前綴 */
    .replace(/[_]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim() || String(fname||'');
}

/* AI 覆返嚟 → 寫入 state。回傳 {notice, items}
   fname：由檔案嚟嘅通告用返個檔名做名（你自己改嘅名一定好過 AI 起嘅），
   貼上嚟嗰啲先由 AI 嘅 title10 起名。 */
async function tdCommitParse(text, parsed, fname){
  const got = (parsed && parsed.data) ? parsed.data : (parsed || {});
  const t = ensureTodo();
  const now = new Date();
  const at = now.toISOString();
  const norm = tdNorm(text);
  const nid = uid();
  const items = [];
  let prevId = null, prevSeq = null;
  (Array.isArray(got.items) ? got.items : []).forEach(function(r, i){
    if(!r || !r.title) return;
    const it = {
      id: uid(), title: String(r.title).slice(0,120),
      who: (['charlotte','jasmine','both','me'].indexOf(r.who)>=0) ? r.who : (got.who && ['charlotte','jasmine','both','me'].indexOf(got.who)>=0 ? got.who : null),
      due: /^\d{4}-\d{2}-\d{2}$/.test(String(r.due||'')) ? r.due : null,
      leadWhy: (t.lead.some(x=>x.k===r.leadWhy)) ? r.leadWhy : 'unknown',
      quad: (['red','amber','blue','grey'].indexOf(r.quad)>=0) ? r.quad : '',
      status:'todo', doneAt:null, noticeId:nid,
      seq: parseInt(r.seq,10)||1, blockedBy:null, evId:null,
      note:'', why:String(r.why||'').slice(0,200), at:at
    };
    it.leadDays = tdLeadDays(it.leadWhy);
    /* 同一張通告入面，seq 大過上一件 → 等緊上一件 */
    if(prevId !== null && it.seq > prevSeq) it.blockedBy = prevId;
    prevId = it.id; prevSeq = it.seq;
    items.push(it);
  });
  const notice = {
    id:nid, at:at,
    who: (['charlotte','jasmine','both','me'].indexOf(got.who)>=0) ? got.who : null,
    /* 檔名做通告名，但要執靚：剝走前面嗰串日期、底線換返空格、上限拉到 40
       （你啲檔名似 20260814_Circular_of_Student_Handbook，30 字會斬到一半）。 */
    title: (fname ? tdTidyName(fname) : String(got.title10 || ('通告 ' + fmtDate(now)))).slice(0,40),
    kind: (['todo','info','ad'].indexOf(got.kind)>=0) ? got.kind : 'todo',
    hash: tdHash32(norm), sim: tdSim64(norm), len: norm.length,
    itemIds: items.map(x=>x.id),
    dueMax: items.reduce((m,x)=> (x.due && (!m || x.due>m)) ? x.due : m, null),
    summary: String(got.summary||'').slice(0,120),
    /* 呢兩個唔入主 state（大嚿），淨係入索引做個記號；正文喺 NoticeCloud */
    hasDebug: true,
    attempt: (parsed && parsed.attempt) || 1,
    cloudOK: false
  };
  /* 原文上雲（獨立節點）。上唔到唔炒，但要記低——UI 會顯示「☁ 未上雲」。 */
  /* 原文 ＋ AI 推理 ＋ AI 原始回覆一齊擺喺獨立節點。
     推理一定要留：出事嗰陣（例如今次「拆咗 0 件」）冇咗佢就完全查唔到邊度衰。 */
  notice.cloudOK = await NoticeCloud.put({
    id:nid, at:at, who:notice.who, title:notice.title, text:String(text),
    reason: (parsed && parsed.reason) || '',
    raw:    (parsed && parsed.raw) || '',
    attempt:(parsed && parsed.attempt) || 1,
    itemCount: items.length
  });
  t.items = t.items.concat(items);
  t.notices.push(notice);
  save();
  return {notice:notice, items:items};
}


/* 將額度提示送落傾偈度，唔止彈個 toast——toast 兩秒就冇，細路好易睇唔到。 */
function pushCamNote(msg){
  try{
    const d = document.createElement('div');
    d.className = 'chatMsg sys';
    d.textContent = msg;
    $('chatHist').appendChild(d);
    $('chatHist').scrollTop = $('chatHist').scrollHeight;
  }catch(e){}
}
$('chatPic').onclick = ()=>{
  const g = camGate();
  if(!g.ok){ toast(g.msg); pushCamNote(g.msg); return; }
  if(g.leftMsg) toast(g.leftMsg);
  $('chatPicFile').click();
};
$('chatPicFile').onchange = async (e)=>{ await addChatImgs(e.target.files); e.target.value = ''; };
$('chatCam').onclick = ()=>{
  const g = camGate();
  if(!g.ok){ toast(g.msg); pushCamNote(g.msg); return; }
  if(g.leftMsg) toast(g.leftMsg);
  if(cfg().camMode === 'native'){ $('chatCamFile').click(); return; }
  openCam();
};
$('chatCamFile').onchange = async (e)=>{ await addChatImgs(e.target.files); e.target.value = ''; };
/* 放大控制：滑桿、加減掣、同兩指推開 */
$('camZoom').oninput = (e)=> setCamZoom(parseInt(e.target.value,10)/10);
$('camZoomIn').onclick = ()=> setCamZoom(camZoom + 0.5);
$('camZoomOut').onclick = ()=> setCamZoom(camZoom - 0.5);
(function(){
  const wrap = $('camWrap'); if(!wrap) return;
  let base = 0, startZ = 1;
  const dist = (t)=> Math.hypot(t[0].clientX-t[1].clientX, t[0].clientY-t[1].clientY);
  wrap.addEventListener('touchstart', function(e){
    if(e.touches.length === 2){ base = dist(e.touches); startZ = camZoom; e.preventDefault(); }
  }, {passive:false});
  wrap.addEventListener('touchmove', function(e){
    if(e.touches.length === 2 && base){ setCamZoom(startZ * dist(e.touches) / base); e.preventDefault(); }
  }, {passive:false});
  wrap.addEventListener('touchend', function(){ base = 0; });
  /* ── 篤一下 → 對**嗰一點**焦 ──
     ⚠ 舊版淨係叫 single-shot，即係篤邊度都好，部機都係對返中間。
     佢篤住條題目，個鏡頭對咗枱面，佢會以為自己篤錯咗，跟住狂篤。
     而家連 pointsOfInterest 一齊send。iOS Safari 唔支援呢兩個約束，
     所以個圈一定要照畫——冇反應係最差嘅結果。 */
  let pinchTill = 0;
  wrap.addEventListener('touchend', function(){ pinchTill = Date.now() + 350; });
  function focusRingAt(cx, cy){
    const r = $('camFocusRing'); if(!r) return;
    r.style.left = cx + 'px'; r.style.top = cy + 'px';
    r.classList.remove('on');
    void r.offsetWidth;                      /* 逼佢重新播一次動畫 */
    r.classList.add('on');
    setTimeout(function(){ r.classList.remove('on'); }, 850);
  }
  wrap.addEventListener('click', async function(e){
    if(Date.now() < pinchTill) return;       /* 兩指放大完唔好當佢篤咗一下 */
    const v = $('camVid'); if(!v) return;
    const wr = wrap.getBoundingClientRect();
    focusRingAt(e.clientX - wr.left, e.clientY - wr.top);
    const trk = camStream && camStream.getVideoTracks()[0]; if(!trk) return;
    /* 由畫面座標換返做「成幅畫面入面嘅 0–1 位置」。
       兩重嘢要拆：① CSS scale 係由中心放大　② object-fit:contain 會有黑邊。 */
    const vr = v.getBoundingClientRect();
    const zc = camDigital || 1;
    const ow = v.offsetWidth, oh = v.offsetHeight;
    const ux = (e.clientX - (vr.left + vr.width/2)) / zc + ow/2;
    const uy = (e.clientY - (vr.top  + vr.height/2)) / zc + oh/2;
    const ar = v.videoWidth / v.videoHeight, er = ow / oh;
    const cw = (ar > er) ? ow : oh*ar, chh = (ar > er) ? ow/ar : oh;
    const nx = Math.max(0, Math.min(1, (ux - (ow-cw)/2) / cw));
    const ny = Math.max(0, Math.min(1, (uy - (oh-chh)/2) / chh));
    try{
      const cap = trk.getCapabilities ? trk.getCapabilities() : {};
      const adv = [];
      if(cap.pointsOfInterest){ adv.push({pointsOfInterest:[{x:nx, y:ny}]}); camHasPOI = true; }
      if(cap.focusMode && cap.focusMode.indexOf('single-shot') >= 0) adv.push({focusMode:'single-shot'});
      if(adv.length){
        await trk.applyConstraints({advanced:adv});
        $('camNote').textContent = camHasPOI ? '對緊你篤嗰度…' : '對緊焦…';
        setTimeout(function(){ try{ trk.applyConstraints({advanced:[{focusMode:'continuous'}]}); }catch(e){} }, 900);
      }else{
        /* 講返真話：唔係「篤咗冇用」，係呢部機唔俾網頁控制個鏡頭。 */
        $('camNote').textContent = '呢部機唔俾網頁叫個鏡頭對焦。攞遠少少、企定啲，等一兩秒先撳 ⚪。';
      }
    }catch(err){}
  });
})();

/* ── ✂ 剪相：拉框 ──
   用 pointer events：iPad 同滑鼠一份 code，唔使寫兩套。 */
(function(){
  const wrap = $('cropWrap'); if(!wrap) return;
  const HIT = 26;            /* 邊／角嘅觸控容差。細路隻手指粗，15px 個掣撳唔中 */
  function pt(e){
    const r = wrap.getBoundingClientRect();
    return {x:e.clientX - r.left, y:e.clientY - r.top};
  }
  wrap.addEventListener('pointerdown', function(e){
    const d = cropDisp(); if(!d.W) return;
    const p = pt(e);
    const bx = cropN.x*d.W, by = cropN.y*d.H, bw = cropN.w*d.W, bh = cropN.h*d.H;
    if(p.x < bx-HIT || p.x > bx+bw+HIT || p.y < by-HIT || p.y > by+bh+HIT) return;
    const L = Math.abs(p.x-bx) < HIT, R = Math.abs(p.x-(bx+bw)) < HIT;
    const T = Math.abs(p.y-by) < HIT, B = Math.abs(p.y-(by+bh)) < HIT;
    let mode = 'move';
    if(L&&T) mode='nw'; else if(R&&T) mode='ne';
    else if(L&&B) mode='sw'; else if(R&&B) mode='se';
    else if(L) mode='w'; else if(R) mode='e';
    else if(T) mode='n'; else if(B) mode='s';
    cropDrag = {mode:mode, x:p.x, y:p.y, b:{x:cropN.x, y:cropN.y, w:cropN.w, h:cropN.h}};
    try{ wrap.setPointerCapture(e.pointerId); }catch(err){}
    e.preventDefault();
  });
  wrap.addEventListener('pointermove', function(e){
    if(!cropDrag) return;
    const d = cropDisp(); if(!d.W) return;
    const p = pt(e);
    const dx = (p.x - cropDrag.x)/d.W, dy = (p.y - cropDrag.y)/d.H;
    const b = cropDrag.b, m = cropDrag.mode;
    if(m === 'move'){
      cropN.x = b.x + dx; cropN.y = b.y + dy;
      cropN.w = b.w; cropN.h = b.h;
    }else{
      let x=b.x, y=b.y, w=b.w, h=b.h;
      /* 拉左邊／上邊嗰陣，起點同闊度要一齊郁，否則個框會反轉 */
      if(m.indexOf('w') >= 0){ const nx = Math.min(b.x+b.w-CROP_MIN, b.x+dx); w = b.w + (b.x-nx); x = nx; }
      if(m.indexOf('e') >= 0){ w = Math.max(CROP_MIN, b.w + dx); }
      if(m.indexOf('n') >= 0){ const ny = Math.min(b.y+b.h-CROP_MIN, b.y+dy); h = b.h + (b.y-ny); y = ny; }
      if(m.indexOf('s') >= 0){ h = Math.max(CROP_MIN, b.h + dy); }
      cropN = {x:x, y:y, w:w, h:h};
    }
    cropClamp(); cropDraw();
    e.preventDefault();
  });
  function stop(e){
    if(!cropDrag) return;
    cropDrag = null;
    try{ wrap.releasePointerCapture(e.pointerId); }catch(err){}
  }
  wrap.addEventListener('pointerup', stop);
  wrap.addEventListener('pointercancel', stop);
  /* iPad 打橫打直，張相顯示尺寸會變。個框存嘅係比例，所以重畫就啱返。 */
  window.addEventListener('resize', function(){ if($('cropModal').classList.contains('show')) cropDraw(); });
  const ok = $('cropOK');   if(ok) ok.onclick = cropConfirm;
  const all = $('cropAll'); if(all) all.onclick = function(){ cropN = {x:0,y:0,w:1,h:1}; cropDraw(); };
  const dp = $('cropDrop'); if(dp) dp.onclick = function(){
    cropClose();
    toast('冇加呢張。（影咗就係影咗，額度照計——下次影之前望真啲。）');
  };
})();

$('camSnap').onclick = ()=> snapCam();
$('camClose').onclick = ()=> closeCam();
/* 貼上／拖放都收相 */
$('chatInput').addEventListener('paste', function(e){
  const items = (e.clipboardData && e.clipboardData.files) || [];
  if(items.length){ e.preventDefault(); addChatImgs(items); }
});

/* ---------- 📋 待辦 UI ---------- */
let tdQueue = [];        /* [{text, state:'wait|dup|sim|run|ok|err|skip', msg, dup}] */
let tdSel = {};          /* 剔咗邊幾張：{noticeId:true}。匯出同「淨係睇剔咗嗰啲」共用同一批剔 */
let tdOnlySel = false;   /* 通告清單淨係顯示剔咗嗰幾張（同時自動攤開佢哋拆咗邊幾件事） */
let tdOpenNotice = '';   /* 通告清單度攤開咗邊張 */
let tdRunning = false, tdStopFlag = false;

function tdPaneShow(which){
  ['tdPasteArea','tdManualArea','tdNoticesArea'].forEach(id=>{
    $(id).style.display = (id===which) ? '' : 'none';
  });
}

/* ===== 貼通告：一個框一張 ===== */
function tdAddBox(txt, fname){
  const host = $('tdBoxes');
  const n = host.children.length + 1;
  const box = document.createElement('div');
  box.className = 'tdBox';
  box._fname = fname || '';
  const head = document.createElement('div');
  head.className = 'tdBoxHead';
  head.innerHTML = '<span class="n">第 ' + n + ' 張</span>' +
    (fname ? '<span class="fname" title="' + esc(fname) + '">📄 ' + esc(fname) + '</span>' : '') +
    '<span style="flex:1"></span>';
  const del = document.createElement('button');
  del.className = 'mini'; del.textContent = '✕';
  del.onclick = ()=>{ box.remove(); tdRenumber(); };
  head.appendChild(del);
  box.appendChild(head);
  const ta = document.createElement('textarea');
  ta.placeholder = '貼一張通告嘅全文喺度（一個框＝一張）';
  ta.value = txt || '';
  box.appendChild(ta);
  const msg = document.createElement('div');
  msg.className = 'tdBoxMsg'; msg.style.display = 'none';
  box.appendChild(msg);
  /* 每個框自己一個推理位。
     ⚠️ 舊寫法係成隊共用一個 #tdRunThink，做第二張就洗走咗第一張嘅推理——
     你想檢討頭嗰幾張都冇得睇。而家逐張留返，摺埋，撳開就見到。 */
  const think = document.createElement('div');
  think.className = 'tdBoxThink';
  box.appendChild(think);
  box._think = think;
  host.appendChild(box);
  ta.focus();
  return box;
}
function tdRenumber(){
  Array.prototype.forEach.call($('tdBoxes').children, function(b,i){
    const n = b.querySelector('.tdBoxHead .n'); if(n) n.textContent = '第 ' + (i+1) + ' 張';
  });
}
function tdBoxMsg(box, cls, html){
  box.className = 'tdBox' + (cls ? ' ' + cls : '');
  const m = box.querySelector('.tdBoxMsg');
  m.style.display = html ? '' : 'none';
  m.innerHTML = html || '';
}

/* 將 AI 嗰嚿 JSON 譯返做人話。用戶原話：「一大堆 JSON 格式嘅嘢，我好難睇㗎嘛」。
   Raw JSON 唔會刪,佢仲係校 prompt 最準嘅材料,但收埋落多一層。 */
function tdHumanReply(data){
  const d = data || {};
  const L = [];
  L.push('<div><span class="k">通告名</span>：' + esc(d.title10 || '（冇）') + '</div>');
  L.push('<div><span class="k">關於邊個</span>：' + esc(tdWhoName(d.who) || '判唔到') +
         '　<span class="k">分類</span>：' + esc(d.kind==='ad'?'賣廣告':d.kind==='info'?'純資訊':'有嘢要做') + '</div>');
  if(d.summary) L.push('<div><span class="k">一句總結</span>：' + esc(d.summary) + '</div>');
  const its = Array.isArray(d.items) ? d.items : [];
  L.push('<div style="margin-top:6px"><span class="k">拆咗 ' + its.length + ' 件</span>：</div>');
  if(!its.length) L.push('<div style="margin-left:14px;color:var(--muted)">（冇）</div>');
  its.forEach(function(r, i){
    L.push('<div style="margin:5px 0 0 14px">' + (i+1) + '. ' + esc(r.title||'（冇標題）') + '</div>');
    L.push('<div style="margin-left:28px;color:var(--muted);font-size:11.5px">死線 ' +
           esc(r.due || '冇') + '　類型 ' + esc(r.leadWhy || '?') +
           '　象限 ' + esc(r.quad || '—') + '　關於 ' + esc(tdWhoName(r.who) || '—') + '</div>');
    if(r.why) L.push('<div style="margin-left:28px;color:var(--muted);font-size:11.5px">↳ ' + esc(r.why) + '</div>');
  });
  return L.join('');
}

/* 每張通告拆完，喺個框下面掛返 AI 究竟覆咗乜。
   點解要有：今次七張通告全部「0 件」，你想查都冇得查——推理同原始回覆
   當時根本冇留低。而家一律留返，摺埋，唔阻眼但撳得開。 */
function tdAttachDebug(box, notice, parsed){
  if(!box || !parsed) return;
  const old = box.querySelector('.tdDbg'); if(old) old.remove();
  const det = document.createElement('details');
  det.className = 'tdDbg';
  const items = ((parsed.data||{}).items)||[];
  const sm = document.createElement('summary');
  sm.textContent = '🧠 AI 覆咗乜（推理 ' + String(parsed.reason||'').length + ' 字・回覆 ' +
                   String(parsed.raw||'').length + ' 字・第 ' + (parsed.attempt||1) + ' 次成功・items ' + items.length + ' 件）';
  det.appendChild(sm);
  /* 人話擺最前 */
  const lh = document.createElement('div'); lh.className='lbl'; lh.textContent='AI 覆咗（人話版）';
  const ph = document.createElement('div'); ph.className='tdAiSum';
  ph.innerHTML = tdHumanReply(parsed.data);
  det.appendChild(lh); det.appendChild(ph);
  if(parsed.reason){
    const l1 = document.createElement('div'); l1.className='lbl'; l1.textContent='內部推理';
    const p1 = document.createElement('pre'); p1.textContent = parsed.reason;
    det.appendChild(l1); det.appendChild(p1);
  }
  /* Raw JSON 收埋多一層:校 prompt 先至要，日常唔使睇 */
  const d2 = document.createElement('details');
  d2.innerHTML = '<summary style="cursor:pointer;font-size:11px;color:var(--muted);padding:6px 9px">原始回覆（JSON）</summary>';
  const p2 = document.createElement('pre'); p2.textContent = parsed.raw || '（空）';
  d2.appendChild(p2);
  det.appendChild(d2);
  box.appendChild(det);
}

/* ===== 逐張做 =====
   一張死咗唔准拖冧成隊：標「錯咗」，繼續做下一張，最後個別重試。 */
async function tdRun(){
  if(tdRunning) return;
  const boxes = Array.prototype.slice.call($('tdBoxes').children);
  const jobs = boxes.map(b=>({box:b, text:b.querySelector('textarea').value.trim()}))
                    .filter(j=>j.text);
  if(!jobs.length){ toast('未貼嘢喎'); return; }
  tdRunning = true; tdStopFlag = false;
  $('tdGo').style.display = 'none';
  $('tdStop').style.display = '';
  let done = 0, made = 0;
  for(let i=0;i<jobs.length;i++){
    const j = jobs[i];
    if(tdStopFlag){ tdBoxMsg(j.box, '', '⏸ 停咗，未做。'); continue; }
    /* 去重：喺叫 API 之前攔——重複貼一次係唔使錢嘅 */
    const dup = tdFindDup(j.text);
    if(dup){
      const nt = dup.notice;
      const open = ensureTodo().items.filter(x=>x.noticeId===nt.id && x.status!=='done');
      tdBoxMsg(j.box, 'dup',
        '📄 ' + (dup.kind==='exact' ? '呢張你貼過' : '呢張同你之前貼嗰張好似') +
        '（' + tdDay(nt.at) + '・' + esc(nt.title) + '）' +
        (open.length ? '，仲有 ' + open.length + ' 件未做完' : '，嗰批全部做晒') + '。' +
        '<div style="margin-top:5px"><button class="btn" data-a="skip">唔使拆喇</button> ' +
        '<button class="btn" data-a="force">照樣當新嘅拆</button></div>');
      j.box.querySelectorAll('button[data-a]').forEach(function(bt){
        bt.onclick = async function(){
          if(bt.dataset.a==='skip'){ tdBoxMsg(j.box,'','✅ 跳過咗。'); return; }
          tdBoxMsg(j.box,'run','🤖 拆緊…');
          const view = makePlanStream(j.box._think);
          try{
            const got = await tdParseOne(j.text, view);
            view.done();
            const r = await tdCommitParse(j.text, got, j.box._fname);
            tdAttachDebug(j.box, r.notice, got);
            tdBoxMsg(j.box,'ok','✅ ' + esc(r.notice.title) + '：拆咗 ' + r.items.length + ' 件。');
            renderTodo();
          }catch(e){ view.fail(); tdBoxMsg(j.box,'err','❌ ' + esc(e.message||String(e)) +
            ' <button class="btn" onclick="this.closest(\'.tdBox\').querySelector(\'button[data-a=force]\').click()">↻ 再試</button>'); }
        };
      });
      continue;
    }
    tdBoxMsg(j.box, 'run', '🤖 第 ' + (i+1) + '／' + jobs.length + ' 張，拆緊…');
    const view = makePlanStream(j.box._think);
    try{
      const got = await tdParseOne(j.text, view);
      view.done();
      const r = await tdCommitParse(j.text, got, j.box._fname);
      tdAttachDebug(j.box, r.notice, got);
      made += r.items.length;
      let note = '✅ ' + esc(r.notice.title) + '：';
      if(r.notice.kind==='ad')       note += '睇落係賣廣告，冇嘢要做。';
      else if(r.notice.kind==='info')note += '純資訊，冇嘢要做。';
      else if(!r.items.length)
        /* 標成 todo 但一件都拆唔到＝有古怪，唔好靜靜雞報個 0 就算，
           叫佢即刻撳開下面個 🧠 睇 AI 究竟覆咗乜。 */
        note += '<span class="cloudBad">⚠ 標咗「有嘢要做」但一件都拆唔到——撳下面「🧠 AI 覆咗乜」睇下佢原本回咗啲乜。</span>';
      else                            note += '拆咗 ' + r.items.length + ' 件。';
      if(!r.notice.cloudOK) note += '<span class="cloudBad">　☁ 原文上唔到雲（Firebase rules 未加？），淨係本機。</span>';
      tdBoxMsg(j.box, 'ok', note);
    }catch(e){
      view.fail();
      tdBoxMsg(j.box, 'err', '❌ 拆唔到：' + esc(e.message||String(e)) +
        '　<button class="btn td-retry">↻ 單獨再試呢張</button>');
      (function(job){
        job.box.querySelector('.td-retry').onclick = async function(){
          tdBoxMsg(job.box,'run','🤖 再試緊…');
          const v2 = makePlanStream(job.box._think);
          try{
            const got2 = await tdParseOne(job.text, v2);
            v2.done();
            const r2 = await tdCommitParse(job.text, got2, job.box._fname);
            tdAttachDebug(job.box, r2.notice, got2);
            tdBoxMsg(job.box,'ok','✅ ' + esc(r2.notice.title) + '：拆咗 ' + r2.items.length + ' 件。');
            renderTodo();
          }catch(e2){ v2.fail(); tdBoxMsg(job.box,'err','❌ 又係唔得：' + esc(e2.message||String(e2))); }
        };
      })(j);
    }
    done++;
    renderTodo();
    if(i < jobs.length-1) await new Promise(r=>setTimeout(r,300));
  }
  tdRunning = false;
  $('tdGo').style.display = '';
  $('tdStop').style.display = 'none';
  toast(tdStopFlag ? ('停咗。做咗 '+done+' 張。') : ('搞掂：'+done+' 張，共 '+made+' 件事。'));
}

/* ===== 清單 ===== */
function tdWhoName(w){
  return w==='charlotte' ? 'Charlotte' : w==='jasmine' ? 'Jasmine'
       : w==='both' ? '兩個女' : w==='me' ? '我自己' : '';
}
function tdStatusBtns(it){
  const wrap = document.createElement('span');
  wrap.className = 'tdStBtns';
  [['todo','未做'],['doing','做緊'],['done','完成']].forEach(function(p){
    const b = document.createElement('button');
    b.textContent = p[1];
    if(it.status===p[0]) b.classList.add('on');
    b.onclick = function(){
      const cur = ensureTodo().items.filter(x=>x.id===it.id)[0] || it;
      cur.status = p[0];
      cur.doneAt = (p[0]==='done') ? fmtDate(new Date()) : null;
      save(); renderTodo();
    };
    wrap.appendChild(b);
  });
  return wrap;
}
function tdRowEl(it, today){
  const t = ensureTodo();
  const start = tdStart(it);
  const blocked = tdBlocked(it);
  const late = (it.status!=='done') && start && start <= today && !blocked;
  const row = document.createElement('div');
  row.className = 'tdRow' + (it.status==='done' ? ' doneRow' : late ? ' late' : blocked ? ' blocked' : '');
  row.style.borderLeftColor = it.quad==='red' ? 'var(--q-red)' : it.quad==='amber' ? 'var(--q-amber)'
    : it.quad==='blue' ? 'var(--q-blue)' : it.quad==='grey' ? 'var(--q-grey)' : 'var(--line)';
  const tt = document.createElement('div');
  tt.className = 'tdT';
  tt.innerHTML = esc(it.title) + (it.who ? ' <span class="who">' + tdWhoName(it.who) + '</span>' : '');
  row.appendChild(tt);
  const sub = document.createElement('div');
  sub.className = 'tdSub';
  const bits = [];
  if(start){
    const lateDays = Math.round((new Date(today) - new Date(start)) / 86400000);
    bits.push('開工日 ' + start.slice(5).replace('-','月') + '日' +
      (it.status!=='done' && lateDays>0 ? ' <span class="lateTxt">（過咗 ' + lateDays + ' 日）</span>' : ''));
  }
  if(it.due) bits.push('死線 ' + it.due.slice(5).replace('-','月') + '日');
  else bits.push('冇死線');
  if(it.leadWhy==='unknown') bits.push('<span class="warn">⚠ 估唔到要幾耐，當咗 ' + (it.leadDays!=null?it.leadDays:tdLeadDays('unknown')) + ' 日，你改返啱佢</span>');
  if(blocked) bits.push('等緊：' + esc(blocked.title));
  if(it.status==='done' && it.doneAt) bits.push('完成於 ' + it.doneAt);
  sub.innerHTML = bits.join(' · ');
  row.appendChild(sub);
  /* 出自邊張通告。冇呢行，個清單就係一堆孤兒事項——
     用戶原話：「佢個 source 係乜嘢，我睇唔到，亦都查唔到」。 */
  const _nt = it.noticeId ? t.notices.filter(y=>y.id===it.noticeId)[0] : null;
  const src = document.createElement('div');
  src.className = 'tdSrc';
  if(_nt){
    src.innerHTML = '📄 <span class="lnk">' + esc(_nt.title) + '</span>';
    src.title = '撳一下去睇呢張通告（原文、AI 點諗、拆咗邊幾件）';
    src.querySelector('.lnk').onclick = function(e){
      e.stopPropagation();
      tdOpenNotice = it.noticeId;
      tdNotices();
    };
  } else {
    src.innerHTML = '✍️ <span class="muted">手動加</span>';
  }
  row.appendChild(src);
  const acts = document.createElement('div');
  acts.className = 'tdActs';
  acts.appendChild(tdStatusBtns(it));
  /* 📅 加落時間表：加喺開工日（唔係死線）。死線嗰日想加多格，喺編輯度剔。 */
  if(it.status!=='done'){
    const cal = document.createElement('button');
    cal.className = 'btn';
    if(it.evId){
      cal.textContent = '📅 已加落時間表';
      cal.onclick = async function(){
        if(await confirmBox('由時間表度刪返嗰格？（件事本身唔會刪）')){
          const cur = ensureTodo().items.filter(x=>x.id===it.id)[0] || it;
          state.events = (state.events||[]).filter(e=>e.id!==cur.evId);
          cur.evId = null; save(); renderCal(); renderTodo();
        }
      };
    } else {
      cal.textContent = '📅 加落時間表';
      cal.disabled = !start && !it.due;
      cal.title = cal.disabled ? '冇日期，加唔落' : '會加喺開工日嗰日';
      cal.onclick = function(){
        const cur = ensureTodo().items.filter(x=>x.id===it.id)[0] || it;
        const d = tdStart(cur) || cur.due || start || it.due;
        const ev = {id:uid(), title:cur.title, start:d + 'T09:00',
                    color:cur.quad||'', sop:'（📋 待辦）' + (cur.due ? '死線：' + cur.due : '')};
        state.events = (state.events||[]).concat([ev]);
        cur.evId = ev.id; save(); renderCal(); renderTodo();
        toast('加咗喺 ' + d + '（朝早 9 點，自己拖返啱佢）');
      };
    }
    acts.appendChild(cal);
  }
  const ed = document.createElement('button');
  ed.className = 'btn'; ed.textContent = '✎';
  ed.onclick = function(){ tdEdit(it); };
  acts.appendChild(ed);
  const del = document.createElement('button');
  del.className = 'btn danger'; del.textContent = '✕';
  del.onclick = async function(){
    if(await confirmBox('刪走「' + it.title + '」？（撳錯咗 Ctrl+Z 返到嚟）')){
      const t2 = ensureTodo();
      const cur = t2.items.filter(x=>x.id===it.id)[0] || it;
      t2.items = t2.items.filter(x=>x.id!==it.id);
      t2.items.forEach(x=>{ if(x.blockedBy===it.id) x.blockedBy = cur.blockedBy || null; });
      if(cur.evId) state.events = (state.events||[]).filter(e=>e.id!==cur.evId);
      save(); renderTodo();
    }
  };
  acts.appendChild(del);
  row.appendChild(acts);
  return row;
}
/* 編輯：日期、預留、邊個、四象限。改 leadDays 會學埋（下次同類嘢直接建議你嗰個數）。 */
function tdEdit(it, isNew){
  const t = ensureTodo();
  const host = $('tdManualArea');
  tdPaneShow('tdManualArea');
  host.innerHTML = '<p class="subnote">改緊：' + esc(it.title) + '</p>';
  const f = document.createElement('div');
  f.className = 'tdManual';
  f.innerHTML =
    '<div style="flex:2 1 200px"><label>標題</label><input type="text" id="teT" style="width:100%"></div>' +
    '<div><label>邊個</label><select id="teW"><option value="">—</option><option value="charlotte">Charlotte</option><option value="jasmine">Jasmine</option><option value="both">兩個女</option><option value="me">我自己</option></select></div>' +
    '<div><label>死線</label><input type="date" id="teD"></div>' +
    '<div><label>預留（日）</label><input type="text" id="teL" style="width:56px"></div>' +
    '<div><label>四象限</label><select id="teQ"><option value="">無</option><option value="red">紅</option><option value="amber">橙</option><option value="blue">藍</option><option value="grey">灰</option></select></div>' +
    '<div><button class="btn" id="teC">取消</button> <button class="btn primary" id="teS">儲存</button></div>';
  host.appendChild(f);
  $('teT').value = it.title; $('teW').value = it.who||''; $('teD').value = it.due||'';
  $('teL').value = (it.leadDays!=null ? it.leadDays : ''); $('teQ').value = it.quad||'';
  $('teC').onclick = ()=>{ tdPaneShow(''); renderTodo(); };
  $('teS').onclick = ()=>{
    const t2 = ensureTodo();
    const cur = isNew ? it : (t2.items.filter(x=>x.id===it.id)[0] || it);
    const oldLead = cur.leadDays;
    const _t = $('teT').value.trim();
    if(isNew && !_t){ toast('未填標題，冇加到'); tdPaneShow(''); renderTodo(); return; }
    cur.title = _t || cur.title;
    cur.who = $('teW').value || null;
    cur.due = $('teD').value || null;
    const nl = parseInt($('teL').value,10);
    cur.leadDays = isNaN(nl) ? cur.leadDays : nl;
    cur.quad = $('teQ').value;
    /* 你改咗預留 → 記低，下次同類嘢 AI 直接照你嗰個數建議 */
    if(!isNaN(nl) && nl !== oldLead){
      t2.learned.push({t:cur.title.slice(0,30), days:nl, at:fmtDate(new Date())});
      if(t2.learned.length > 40) t2.learned = t2.learned.slice(-40);
      cur.leadWhy = 'learned';
    }
    if(isNew && !t2.items.some(x=>x.id===cur.id)) t2.items.push(cur);
    save(); tdPaneShow(''); renderTodo();
  };
}
/* 手動加一件（你話想快嗰陣用）
   ⚠️ 舊寫法係即刻 push 一個空殼落 state，再靠「取消」掣執返。
   但你唔撳取消、直接切去第二個 tab／閂咗個面板，個空殼就留低咗——
   你今次個清單尾就有兩件冇名、冇死線嘅嘢，就係咁嚟嘅。
   而家唔預先 push：撳「儲存」而且真係有標題先至入 state。 */
function tdManual(){
  const it = {id:uid(), title:'', who:null, due:null, leadDays:1, leadWhy:'manual',
              quad:'', status:'todo', doneAt:null, noticeId:'', seq:1, blockedBy:null,
              evId:null, note:'', why:'', at:new Date().toISOString()};
  tdEdit(it, true);
}

function renderTodo(){
  const t = ensureTodo();
  const host = $('tdList'); if(!host) return;
  host.innerHTML = '';
  const today = fmtDate(new Date());
  const items = t.items.slice();
  /* 主排序：開工日 → 四象限（紅橙藍灰）→ 死線 */
  const qRank = {red:0, amber:1, blue:2, grey:3, '':4};
  items.sort(function(a,b){
    const sa = tdStart(a)||'9999', sb = tdStart(b)||'9999';
    if(sa!==sb) return sa<sb ? -1 : 1;
    if(qRank[a.quad||'']!==qRank[b.quad||'']) return qRank[a.quad||'']-qRank[b.quad||''];
    return String(a.due||'9999').localeCompare(String(b.due||'9999'));
  });
  const now   = items.filter(x=>x.status!=='done' && tdStart(x) && tdStart(x)<=today);
  const later = items.filter(x=>x.status!=='done' && tdStart(x) && tdStart(x)> today);
  const nodue = items.filter(x=>x.status!=='done' && !tdStart(x));
  const done  = items.filter(x=>x.status==='done');
  function sec(title, list, open, key){
    if(!list.length) return;
    const d = document.createElement('div'); d.className='tdSec';
    const h = document.createElement('div'); h.className='tdSecHead';
    h.innerHTML = '<span class="hwCaret">' + (open?'▾':'▸') + '</span>' + title +
                  '<span class="hwPill">' + list.length + '</span>';
    if(key) h.onclick = ()=>{ t.ui[key]=!t.ui[key]; renderTodo(); };
    d.appendChild(h);
    if(open){
      /* 「做完咗」超過 30 日嘅唔逐件畫——唔阻眼，但一件都冇刪 */
      let shown = list;
      if(key==='done'){
        const cut = fmtDate(new Date(Date.now()-30*86400000));
        const old = list.filter(x=>(x.doneAt||'') < cut);
        shown = list.filter(x=>(x.doneAt||'') >= cut);
        if(old.length){
          const p=document.createElement('p'); p.className='subnote';
          p.textContent = '（另有 ' + old.length + ' 件完成超過 30 日，冇刪，喺「📄 通告」逐張睇得返）';
          d.appendChild(p);
        }
      }
      shown.forEach(x=>d.appendChild(tdRowEl(x, today)));
    }
    host.appendChild(d);
  }
  if(!items.length){
    host.innerHTML = '<p class="hubEmpty">一件事都未有。撳「✍️ 貼通告」貼張學校通告落嚟，或者「＋ 手動加一件」。</p>';
  } else {
    sec('🔴 而家要開工', now, true, null);
    sec('仲未使開工', later, t.ui.later, 'later');
    sec('冇死線', nodue, t.ui.nodue, 'nodue');
    sec('做完咗', done, t.ui.done, 'done');
  }
  $('tdHint').textContent = now.length ? ('有 ' + now.length + ' 件嘢要開工喇') : '';
  $('tdNoticesBtn').textContent = '📄 通告' + (t.notices.length ? '（' + t.notices.length + '）' : '');
  $('tdExportTop').disabled = !(t.notices.length || t.items.length);
}

/* ===== 📄 通告清單 ===== */
async function tdNotices(){
  const t = ensureTodo();
  const host = $('tdNoticesArea');
  tdPaneShow('tdNoticesArea');
  host.innerHTML = '<p class="subnote">原文儲喺獨立雲端節點（diary_calendar_notice），唔會同 Data Log 溝埋，行事曆改嘢亦唔會拖住佢重新下載。</p>';
  if(!t.notices.length){ host.innerHTML += '<p class="hubEmpty">未有通告。</p>'; return; }
  /* 剔咗幾多張——只計仲存在嗰啲，刪走咗嘅 id 唔應該撐住個篩選。 */
  const selN = Object.keys(tdSel).filter(id=>t.notices.some(n=>n.id===id)).length;
  /* 開住篩選但一張都冇剔＝篩剩零張，個畫面同「真係冇通告」一模一樣。自動閂返。 */
  if(tdOnlySel && !selN) tdOnlySel = false;
  const shown = tdOnlySel ? t.notices.filter(n=>!!tdSel[n.id]) : t.notices;
  /* 粒掣擺頂唔擺底：十幾張通告碌到底先見到＝等於冇（交接檔北極星 7）。 */
  const bar = document.createElement('div');
  bar.className = 'aiBar'; bar.style.margin = '0 0 8px';
  const only = document.createElement('button');
  only.className = 'btn'; only.id = 'tdOnlyBtn';
  only.onclick = ()=>{ tdOnlySel = !tdOnlySel; tdNotices(); };
  bar.appendChild(only);
  host.appendChild(bar);
  tdOnlyLabel(selN, t.notices.length);
  /* 篩緊就一定要喺畫面上講出嚟。靜靜雞少咗嘢，同「真係冇嘢」睇落一樣（北極星 2）。 */
  if(tdOnlySel){
    const note = document.createElement('p');
    note.className = 'subnote';
    note.style.cssText = 'border-left:3px solid var(--accent);padding:6px 9px;' +
      'margin:0 0 8px;background:var(--panel);border-radius:0 8px 8px 0';
    note.textContent = '而家淨係顯示剔咗嗰 ' + shown.length + ' 張，另外 ' +
                       (t.notices.length - shown.length) + ' 張收埋咗。';
    host.appendChild(note);
  }
  shown.slice().reverse().forEach(function(nt){
    const row = document.createElement('div');
    row.className = 'tdNotice';
    const its = t.items.filter(x=>x.noticeId===nt.id);
    const open = its.filter(x=>x.status!=='done').length;
    /* 剔嚟揀邊幾張匯出。用戶講過：重拆咗兩張想淨係匯出嗰兩張俾人睇，
       但匯出一撳就成十七張一齊出。 */
    const pick = document.createElement('input');
    pick.type = 'checkbox';
    pick.checked = !!tdSel[nt.id];
    pick.title = '剔咗嘅先匯出；亦都可以用頂部粒掣淨係睇剔咗嗰幾張';
    pick.onchange = ()=>{
      if(pick.checked) tdSel[nt.id] = true; else delete tdSel[nt.id];
      tdExportLabel();
      /* 篩緊嗰陣剔或者甩剔會即刻改變顯示邊幾張，一定要重畫；
         冇篩緊就唔好重畫——重畫會閂返你啱啱撳開嗰個 👁 原文／🧠 推理。 */
      if(tdOnlySel) tdNotices();
      else tdOnlyLabel(Object.keys(tdSel).filter(id=>t.notices.some(n=>n.id===id)).length,
                       t.notices.length);
    };
    row.appendChild(pick);
    const nm = document.createElement('span'); nm.className='nm';
    const _open = tdOnlySel || tdOpenNotice===nt.id;   /* 篩緊就唔使逐張撳開 */
    nm.innerHTML = '<span class="caret">' + (_open ? '▾' : '▸') + '</span> ' + esc(nt.title);
    nm.title = tdOnlySel ? '而家篩緊，佢已經自動攤開咗（雙撳改名）'
                         : '撳一下睇佢拆咗邊幾件事（雙撳改名）';
    nm.style.cursor = 'pointer';
    nm.onclick = function(){
      tdOpenNotice = (tdOpenNotice===nt.id) ? '' : nt.id;
      tdNotices();
    };
    nm.ondblclick = function(e){
      e.stopPropagation();
      const inp = document.createElement('input');
      inp.type='text'; inp.value = nt.title; inp.style.cssText='flex:1;min-width:140px;padding:4px 6px';
      row.replaceChild(inp, nm);
      inp.focus(); inp.select();
      let _saved = false;
      inp.onblur = inp.onchange = function(){
        if(_saved) return; _saved = true;
        const liveNt = ensureTodo().notices.filter(x=>x.id===nt.id)[0] || nt;
        liveNt.title = inp.value.trim() || liveNt.title;
        save(); tdNotices();
      };
    };
    const meta = document.createElement('span'); meta.className='meta';
    meta.textContent = tdDay(nt.at) + '　' + tdWhoName(nt.who) +
      (nt.kind==='ad' ? '　廣告' : nt.kind==='info' ? '　純資訊' : '') +
      '　' + its.length + ' 件' + (open ? '（' + open + ' 未完）' : its.length ? '（全完成）' : '');
    const cloud = document.createElement('span');
    cloud.textContent = '☁';
    if(!nt.cloudOK){ cloud.className='cloudBad'; cloud.title='原文上唔到雲（睇下 Firebase rules 加咗 diary_calendar_notice 未），而家淨係得個索引'; }
    else cloud.title = '原文喺雲端';
    const view = document.createElement('button');
    view.className='mini'; view.textContent='👁';
    view.onclick = async function(){
      view.textContent='…';
      const rec = await NoticeCloud.get(nt);
      view.textContent='👁';
      if(rec && rec.text){
        const pre = row.nextSibling && row.nextSibling.className==='tdBoxMsg' ? row.nextSibling : null;
        if(pre){ pre.remove(); return; }
        const d = document.createElement('div');
        d.className='tdBoxMsg';
        d.style.cssText='white-space:pre-wrap;border:1px solid var(--line);border-radius:8px;padding:9px;margin:4px 0 8px;font-size:12.5px;max-height:260px;overflow:auto';
        d.textContent = rec.text;
        row.parentNode.insertBefore(d, row.nextSibling);
      } else toast('攞唔到原文' + (NoticeCloud.lastError ? '：'+NoticeCloud.lastError : '（雲端冇呢張）'));
    };
    /* 🧠：由雲端攞返嗰次嘅推理同原始回覆。冇雲端就冇得睇——會照直講。 */
    const brain = document.createElement('button');
    brain.className='mini'; brain.textContent='🧠';
    brain.title='睇 AI 當時點諗、覆咗乜';
    brain.onclick = async function(){
      const nx = row.nextSibling;
      if(nx && nx.className==='tdDbgWrap'){ nx.remove(); return; }
      brain.textContent='…';
      const rec = await NoticeCloud.get(nt);
      brain.textContent='🧠';
      const d = document.createElement('div');
      d.className='tdDbgWrap';
      if(!rec){ d.innerHTML = '<p class="subnote">攞唔到' +
        (NoticeCloud.lastError ? '：'+esc(NoticeCloud.lastError) : '（雲端冇呢張——可能係加 Firebase rules 之前貼嘅）') + '</p>'; }
      else {
        const det = document.createElement('details');
        det.className='tdDbg'; det.open = true;
        det.innerHTML = '<summary>🧠 ' + esc(nt.title) + '（推理 ' + String(rec.reason||'').length +
          ' 字・回覆 ' + String(rec.raw||'').length + ' 字・第 ' + (rec.attempt||1) + ' 次成功・拆咗 ' +
          (rec.itemCount==null?'?':rec.itemCount) + ' 件）</summary>';
        /* 人話版擺最前。raw JSON 收埋落第二層。 */
        let _d = null;
        try{ _d = JSON.parse(String(rec.raw||'')); }catch(e){}
        if(_d){
          const lh=document.createElement('div'); lh.className='lbl'; lh.textContent='AI 覆咗（人話版）';
          const ph=document.createElement('div'); ph.className='tdAiSum'; ph.innerHTML=tdHumanReply(_d);
          det.appendChild(lh); det.appendChild(ph);
        }
        if(rec.reason){
          const l=document.createElement('div'); l.className='lbl'; l.textContent='內部推理';
          const p=document.createElement('pre'); p.textContent=rec.reason; det.appendChild(l); det.appendChild(p);
        }
        const dd=document.createElement('details');
        dd.innerHTML='<summary style="cursor:pointer;font-size:11px;color:var(--muted);padding:6px 9px">原始回覆（JSON）</summary>';
        const p2=document.createElement('pre'); p2.textContent=rec.raw||'（當時冇留低）';
        dd.appendChild(p2); det.appendChild(dd);
        d.appendChild(det);
      }
      row.parentNode.insertBefore(d, row.nextSibling);
    };
    const del = document.createElement('button');
    del.className='mini'; del.textContent='✕';
    del.onclick = async function(){
      const keep = its.length
        ? await confirmBox('刪「' + nt.title + '」。\n連埋佢拆出嚟嘅 ' + its.length + ' 件事一齊刪？\n\n確定＝連事項一齊刪　取消＝我再諗下')
        : await confirmBox('刪「' + nt.title + '」？');
      if(!keep) return;
      t.items = t.items.filter(x=>x.noticeId!==nt.id);
      t.notices = t.notices.filter(x=>x.id!==nt.id);
      NoticeCloud.del(nt);
      save(); tdNotices(); renderTodo();
    };
    row.appendChild(nm); row.appendChild(meta); row.appendChild(cloud);
    row.appendChild(view); row.appendChild(brain); row.appendChild(del);
    host.appendChild(row);
    /* 攤開:呢張通告究竟拆咗邊幾件事。用戶原話：「每一張通告，佢拆咗邊幾個行動事項，我又 check 唔到」。 */
    if(_open){
      const box = document.createElement('div');
      box.className = 'tdNoticeItems';
      if(nt.summary){
        const sm = document.createElement('div');
        sm.style.cssText = 'margin-bottom:6px;color:var(--muted)';
        sm.textContent = '「' + nt.summary + '」';
        box.appendChild(sm);
      }
      if(!its.length){
        const p = document.createElement('div'); p.className='none';
        p.textContent = nt.kind==='ad' ? '（AI 判斷係賣廣告，冇嘢要做）'
                      : nt.kind==='info' ? '（AI 判斷係純資訊，冇嘢要做）'
                      : '（一件都拆唔到,撳 🧠 睇下 AI 究竟覆咗乜）';
        box.appendChild(p);
      }
      its.forEach(function(x){
        const li = document.createElement('div'); li.className='ni';
        const st = document.createElement('span'); st.className='st';
        st.textContent = x.status==='done' ? '✅' : x.status==='doing' ? '🔸' : '☐';
        const tx = document.createElement('span'); tx.className='tx';
        tx.textContent = x.title;
        const dt = document.createElement('span'); dt.className='dt';
        const _s = tdStart(x);
        dt.textContent = x.due ? ('死線 ' + x.due + '　開工 ' + (_s||'—')) : '冇死線';
        li.appendChild(st); li.appendChild(tx); li.appendChild(dt);
        box.appendChild(li);
        if(x.why){
          const w = document.createElement('div');
          w.style.cssText = 'margin:0 0 5px 26px;color:var(--muted);font-size:11.5px';
          w.textContent = '↳ ' + x.why;
          box.appendChild(w);
        }
      });
      host.appendChild(box);
    }
  });
  const back = document.createElement('div');
  back.className='aiBar'; back.style.marginTop='10px';
  back.innerHTML = '<button class="btn" id="tdNoticesBack">返去清單</button>' +
                   '<button class="btn" id="tdSelNone">全部唔剔</button>' +
                   '<span style="flex:1"></span>' +
                   '<button class="btn" id="tdExport">⬇ 匯出分析記錄</button>';
  host.appendChild(back);
  $('tdNoticesBack').onclick = ()=>{ tdPaneShow(''); renderTodo(); };
  /* 全部唔剔＝零張被剔。唔順手閂埋個篩選，就會篩剩零張，個畫面變咗一片白。 */
  $('tdSelNone').onclick = ()=>{ tdSel = {}; tdOnlySel = false; tdNotices(); };
  $('tdExport').onclick = tdExport;
  tdExportLabel();
}

/* ===== ⬇ 匯出分析記錄 =====
   一張通告一節：原文、AI 推理、AI 原始回覆、拆咗乜。
   用途好明確——校 SYS_TODO 嗰陣要對住實例改，同校 PERSONA_KID 一模一樣。 */
/* 兩粒匯出掣嘅字要跟住揀咗幾多張變,唔係用戶唔知自己撳落去會出乜。 */
/* 粒篩選掣啲字要話得返俾人知撳落去會點，同埋而家剔咗幾多張。 */
function tdOnlyLabel(selN, total){
  const b = $('tdOnlyBtn'); if(!b) return;
  b.textContent = tdOnlySel ? ('👁 睇返全部 ' + total + ' 張')
                            : ('👁 淨係睇剔咗嗰 ' + selN + ' 張');
  b.disabled = !tdOnlySel && !selN;
  b.title = b.disabled ? '一張都未剔：先喺左邊個格仔剔返你想睇嗰幾張'
                       : '剔咗嘅先顯示，同時會自動攤開佢哋拆咗邊幾件事';
}
function tdExportLabel(){
  const n = Object.keys(tdSel).length;
  const txt = n ? ('⬇ 匯出揀咗嘅 ' + n + ' 張') : '⬇ 匯出分析記錄';
  [$('tdExport'), $('tdExportTop')].forEach(b=>{ if(b && !b.disabled) b.textContent = txt; });
}
async function tdExport(){
  const t = ensureTodo();
  if(!t.notices.length && !t.items.length){ toast('一張通告、一件事都未有，冇嘢好匯'); return; }
  const btns = [$('tdExport'), $('tdExportTop')].filter(Boolean);
  btns.forEach(b=>{ b.disabled = true; b.dataset.old = b.textContent; b.textContent = '⬇ 攞緊…'; });
  const today = fmtDate(new Date());
  /* 揀咗就淨係匯出嗰幾張（連帶佢哋拆出嚟嘅事項）；一張都冇揀就全部出。 */
  const picked = Object.keys(tdSel).filter(id=>t.notices.some(n=>n.id===id));
  const notices = picked.length ? t.notices.filter(n=>tdSel[n.id]) : t.notices;
  const items   = picked.length ? t.items.filter(x=>tdSel[x.noticeId]) : t.items;
  const L = [];
  L.push('# 📋 待辦・通告分析記錄');
  L.push('');
  L.push('匯出時間：' + today + ' ' + fmtTime(new Date()) + '　｜　BUILD `' + BUILD + '`');
  if(picked.length){
    L.push('**呢份係節錄**：淨係揀咗嘅 ' + notices.length + ' 張（全個清單有 ' + t.notices.length + ' 張、' + t.items.length + ' 件）。');
  } else {
    L.push('通告 ' + t.notices.length + ' 張，事項 ' + t.items.length + ' 件。');
  }
  L.push('');
  L.push('> 每張分四節：通告原文、AI 內部推理、AI 原始回覆（JSON）、實際拆出嚟嘅事項。');
  L.push('> 想校個 prompt，就搵拆得唔啱嗰張，對住「原始回覆」睇佢究竟出咗乜。');
  L.push('');
  /* 總覽擺喺最前：睇個 prompt 拆得好唔好，最快就係睇最後個清單長成點，
     再返轉頭查邊張通告拆錯。 */
  L.push('---');
  L.push('');
  L.push('## 總覽：而家個清單（按開工日排）');
  L.push('');
  if(!items.length){
    L.push('（一件都冇）');
  } else {
    const qRank = {red:0, amber:1, blue:2, grey:3, '':4};
    const sorted = items.slice().sort(function(a,b){
      const sa = tdStart(a)||'9999', sb = tdStart(b)||'9999';
      if(sa!==sb) return sa<sb ? -1 : 1;
      return (qRank[a.quad||'']||4) - (qRank[b.quad||'']||4);
    });
    L.push('| 狀態 | 開工日 | 死線 | 預留 | 象限 | 邊個 | 事項 | 等緊 | 出自邊張通告 |');
    L.push('|---|---|---|---|---|---|---|---|---|');
    sorted.forEach(function(x){
      const st = tdStart(x);
      const late = (x.status!=='done' && st && st <= today) ? ' ⚠逾期' : '';
      const nt = t.notices.filter(y=>y.id===x.noticeId)[0];
      L.push('| ' + (x.status==='done'?'完成':x.status==='doing'?'做緊':'未做') + late +
             ' | ' + (st||'—') +
             ' | ' + (x.due||'冇') +
             ' | ' + (x.leadDays==null?'?':x.leadDays) + ' 日（' + x.leadWhy + '）' +
             ' | ' + (x.quad||'—') +
             ' | ' + (tdWhoName(x.who)||'—') +
             ' | ' + String(x.title).replace(/\|/g,'／') +
             ' | ' + (x.blockedBy ? String((t.items.filter(y=>y.id===x.blockedBy)[0]||{}).title||'?').replace(/\|/g,'／') : '—') +
             ' | ' + (nt ? String(nt.title).replace(/\|/g,'／') : '手動加') + ' |');
    });
  }
  L.push('');
  L.push('---');
  L.push('');
  L.push('## SYS_TODO（今次用緊嘅 prompt）');
  L.push('');
  L.push('```');
  L.push(SYS_TODO);
  L.push('```');
  L.push('');
  if(notices.length){ L.push('## 逐張通告'); L.push(''); }
  for(let i = notices.length - 1; i >= 0; i--){
    const nt = notices[i];
    const its = t.items.filter(x=>x.noticeId===nt.id);
    L.push('---');
    L.push('');
    L.push('### ' + nt.title);
    L.push('');
    L.push('- 貼落嚟：' + fmtStamp(nt.at) +
           '　｜　邊個：' + (tdWhoName(nt.who)||'—') +
           '　｜　分類：' + nt.kind +
           '　｜　第 ' + (nt.attempt||1) + ' 次成功' +
           '　｜　拆咗 ' + its.length + ' 件');
    if(nt.summary) L.push('- AI 一句總結：' + nt.summary);
    L.push('');
    const rec = await NoticeCloud.get(nt);
    L.push('#### 通告原文');
    L.push('');
    L.push('```');
    L.push((rec && rec.text) ? rec.text : '（攞唔到——雲端冇呢張，可能係加 Firebase rules 之前貼嘅）');
    L.push('```');
    L.push('');
    L.push('#### AI 內部推理');
    L.push('');
    L.push('```');
    L.push((rec && rec.reason) ? rec.reason : '（當時冇留低，或者個模型今次冇出推理）');
    L.push('```');
    L.push('');
    L.push('#### AI 原始回覆（JSON）');
    L.push('');
    L.push('```json');
    L.push((rec && rec.raw) ? rec.raw : '（當時冇留低）');
    L.push('```');
    L.push('');
    L.push('#### 實際拆出嚟');
    L.push('');
    if(!its.length){ L.push('（一件都冇）'); }
    else its.forEach(function(x){
      L.push('- **' + x.title + '**');
      const _b = x.blockedBy ? t.items.filter(y=>y.id===x.blockedBy)[0] : null;
      L.push('  - 死線 ' + (x.due||'冇') + '　開工日 ' + (tdStart(x)||'—') +
             '　預留 ' + (x.leadDays==null?'?':x.leadDays) + ' 日（' + x.leadWhy + '）' +
             '　四象限 ' + (x.quad||'—') + '　邊個 ' + (tdWhoName(x.who)||'—') +
             (_b ? '　等緊：' + _b.title : ''));
      if(x.why) L.push('  - AI 點解咁判：' + x.why);
    });
    L.push('');
  }
  btns.forEach(b=>{ b.disabled = false; b.textContent = b.dataset.old || '⬇ 匯出分析記錄'; });
  const name = '待辦通告分析' + (picked.length ? '_節錄' + notices.length + '張' : '')
             + '_' + fmtDate(new Date()).replace(/-/g,'') + '.md';
  try{
    const how = await saveTextFile(name, L.join('\n'));
    toast(how==='picked' ? '匯出咗' : '下載咗 ' + name);
  }catch(e){ toast('匯出失敗：' + (e.message||e)); }
}

/* ===== 🧹 執一執（純本機規矩，唔使錢；三類逐項剔） ===== */
async function tdTidy(){
  const t = ensureTodo();
  const today = Date.now();
  const cands = [];
  t.notices.forEach(function(nt){
    const its = t.items.filter(x=>x.noticeId===nt.id);
    const allDone = its.length && its.every(x=>x.status==='done');
    const ageD = (today - new Date(nt.at||0).getTime()) / 86400000;
    if(nt.kind==='ad') cands.push({nt:nt, why:'賣廣告'});
    else if(allDone && nt.dueMax && (today - new Date(nt.dueMax).getTime())/86400000 > 60)
      cands.push({nt:nt, why:'全部做晒，死線過咗 60 日'});
    else if(nt.kind==='info' && ageD > 90) cands.push({nt:nt, why:'純資訊，貼咗超過 90 日'});
  });
  if(!cands.length){ toast('冇嘢好執——三條規矩（廣告／做晒兼過期 60 日／純資訊過 90 日）一張都唔中。'); return; }
  const lines = cands.map((c,i)=>(i+1)+'. '+c.nt.title+'（'+c.why+'）').join('\n');
  if(await confirmBox('呢 ' + cands.length + ' 張建議清走（連埋佢哋嘅事項）：\n\n' + lines + '\n\n全部清？')){
    cands.forEach(function(c){
      t.items = t.items.filter(x=>x.noticeId!==c.nt.id);
      t.notices = t.notices.filter(x=>x.id!==c.nt.id);
      NoticeCloud.del(c.nt);
    });
    save(); renderTodo();
    toast('清咗 ' + cands.length + ' 張。（Ctrl+Z 救得返索引同事項，雲端原文就救唔返）');
  }
}

/* ===== 掛掣 ===== */
$('tdPaste').onclick = ()=>{ tdPaneShow('tdPasteArea'); if(!$('tdBoxes').children.length) tdAddBox(); };
$('tdAddBox').onclick = ()=>tdAddBox();
$('tdPasteCancel').onclick = ()=>{ tdPaneShow(''); };
$('tdGo').onclick = tdRun;
$('tdStop').onclick = ()=>{ tdStopFlag = true; };
$('tdManualBtn').onclick = tdManual;
$('tdNoticesBtn').onclick = tdNotices;
/* ⚠️ 18c 嗰陣粒匯出掣淨係擺喺「📄 通告」最底——要入去、再碌過十幾張先見到，
   結果等於冇。擺返出主工具列。兩粒掣叫同一個 function，但 id 唔可以撞。 */
$('tdExportTop').onclick = tdExport;
$('tdTidyBtn').onclick = tdTidy;
/* ---------- 檔案入通告：一個檔案＝一張 ----------
   .md／.txt 先收。圖片同 PDF 唔收——嗰啲要行睇相線（按量收費），
   而且你講明係 copy 文字。收唔到嘅唔會靜靜雞跳過，一定講返點解。 */
function tdAcceptFile(f){
  const nm = String(f.name||'');
  if(/\.(md|txt|text|markdown)$/i.test(nm)) return true;
  return /^text\//.test(String(f.type||''));
}
async function tdTakeFiles(files){
  const list = Array.prototype.slice.call(files||[]);
  if(!list.length) return;
  tdPaneShow('tdPasteArea');
  /* 得一個空框喺度嗰陣，第一個檔案填落去，唔好留返個空殼 */
  const boxes = $('tdBoxes');
  if(boxes.children.length===1 && !boxes.children[0].querySelector('textarea').value.trim()){
    boxes.innerHTML = '';
  }
  let ok=0, bad=[];
  for(const f of list){
    if(!tdAcceptFile(f)){ bad.push(f.name + '（唔係文字檔）'); continue; }
    if(f.size > 300*1024){ bad.push(f.name + '（' + Math.round(f.size/1024) + 'KB，唔似一張通告）'); continue; }
    try{
      const txt = await new Promise(function(res, rej){
        const r = new FileReader();
        r.onload = ()=>res(String(r.result||''));
        r.onerror = ()=>rej(new Error('讀唔到'));
        r.readAsText(f);
      });
      if(!txt.trim()){ bad.push(f.name + '（空檔）'); continue; }
      tdAddBox(txt.trim(), f.name.replace(/\.(md|txt|text|markdown)$/i,''));
      ok++;
    }catch(e){ bad.push(f.name + '（讀唔到）'); }
  }
  if(ok) toast('入咗 ' + ok + ' 張通告' + (bad.length ? '，' + bad.length + ' 個檔收唔到' : ''));
  if(bad.length) $('tdHint').textContent = '收唔到：' + bad.join('、');
}
$('tdPick').onclick = ()=>$('tdFile').click();
$('tdFile').onchange = function(){ tdTakeFiles(this.files); this.value=''; };
/* drag & drop：拖十幾個檔案落個貼通告區。
   dragover 一定要 preventDefault，唔係瀏覽器會自己打開個檔、成版嘢冇晒。 */
(function(){
  const zone = $('tdPasteArea');
  let depth = 0;
  ['dragenter','dragover'].forEach(function(evn){
    zone.addEventListener(evn, function(e){
      e.preventDefault(); e.stopPropagation();
      if(evn==='dragenter') depth++;
      zone.classList.add('dragOver');
    });
  });
  zone.addEventListener('dragleave', function(e){
    e.preventDefault();
    depth = Math.max(0, depth-1);
    if(!depth) zone.classList.remove('dragOver');
  });
  zone.addEventListener('drop', function(e){
    e.preventDefault(); e.stopPropagation();
    depth = 0; zone.classList.remove('dragOver');
    if(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length){
      tdTakeFiles(e.dataTransfer.files);
    }
  });
  /* 成個 tab 都接得：喺待辦 tab 度是但邊度跌落嚟，都當你想入通告。 */
  const pane = $('paneTodo');
  pane.addEventListener('dragover', function(e){
    if(e.dataTransfer && Array.prototype.some.call(e.dataTransfer.types||[], t=>t==='Files')){
      e.preventDefault();
    }
  });
  pane.addEventListener('drop', function(e){
    if(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length){
      e.preventDefault();
      tdTakeFiles(e.dataTransfer.files);
    }
  });
})();

/* Ctrl+Enter＝加多張（連環貼十幾張嗰陣手唔使離開鍵盤） */
$('tdBoxes').addEventListener('keydown', function(e){
  if((e.ctrlKey||e.metaKey) && e.key==='Enter'){ e.preventDefault(); tdAddBox(); }
});


/* ================= 張相關唔關呢句嘢事 =================
   目標：完全自動。用戶（尤其係六歲嘅 Charlotte）唔應該要理解、
   更加唔會主動去撳任何「計唔計入」嘅掣。所以呢度唔用「跟得幾轉」
   呢類計數，改為每一句都判斷返「呢句嘢使唔使睇返上面張相」。

   判斷分三層，由平到貴：
     L1 明顯要　——「呢題點做」「相入面第二個字」「啱唔啱」呢類，直接要，唔使問人。
     L2 明顯唔關事 ——「今日天氣點」「聽日去邊度」「幫我排時間」呢類，直接唔要。
     L3 拿不準　—— 交俾文字 model 判一句。文字線係月費／平價，睇相線係按量收費，
                   用幾百個文字 token 去慳一次睇相 call，係穩賺嘅。

   L3 失敗（冇 key、網絡問題、覆咗啲怪嘢）就用返 L1／L2 嗰個傾向分做決定，
   唔會卡死，亦都唔會靜靜雞照燒錢。

   ⚠️ 呢度嘅決定同時管住三樣嘢，一定要一齊郁，唔可以各行各路：
     ① 張相入唔入 payload　② 用唔用睇相 model　③ 扣唔扣 Charlotte 嘅相機額度。 */

/* L1：明顯指住張相／功課。中英夾雜都要接得住。 */
const IMG_YES_RE = new RegExp([
  '相片|照片|張相|幅相|相入面|相裏|相裡|相度|呢張|嗰張|果張|呢幅|嗰幅|果幅',
  '呢題|嗰題|下一題|上一題|第\\s*[0-9一二三四五六七八九十]+\\s*(題|條|行|格|個字)',
  '呢條(數|題)|呢個字|呢個詞|呢句|呢行|呢格|呢個空格|空格|呢份|嗰份|果份|呢版|嗰版|呢頁|嗰頁',
  '點做|點計|點解呢題|點樣填|填咩|揀邊個|選擇題',
  '啱唔啱|對唔對|做啱咗|有冇錯|錯咗邊|對下|check',
  '上面(嗰|果|個)|下面(嗰|果|個)|左邊|右邊|中間嗰',
  'this (one|question|word)|the (photo|picture|image)'
].join('|'), 'i');

/* L2：明顯係新話題。呢啲字一出，多數同張相冇關係。 */
const IMG_NO_RE = new RegExp([
  '^(hi|hello|hey|哈囉|你好|早晨|午安|晚安|拜拜|bye|多謝|thank)',
  '今日|聽日|尋日|後日|星期|幾點|行事曆|時間表|排時間|去邊|天氣|落雨',
  '講(個|下)(故事|笑話)|唱歌|玩遊戲|傾下計',
  '你叫咩名|你係邊個|你識唔識'
].join('|'), 'i');

/* L2 有一道閘：講到功課嘅句，一律唔准行「明顯唔關事」呢條捷徑。
   ⚠️ IMG_NO_RE 冇 anchor，佢係喺成句字入面搵嘅。所以「我今日呢份功課點做」
   會中咗個「今日」直接判無關，張功課相被抌走，跟住佢就答「我睇唔到你張相」。
   撞到功課字眼就跌落 L3 交俾文字 model 判，貴唔到邊度去，但唔會判錯。 */
const IMG_HW_RE = /功課|工作紙|練習|默書|測驗|測考|題目|答案|做卷|補充|抄寫/;

let imgOff = false;              /* 家長／用戶明文話「唔好再用張相」 */
let imgLastUsed = false;         /* 上一句有冇用到張相，做 L3 失敗時嘅後備 */
let imgLastWhy = '';             /* 俾條 bar 顯示點解 */
let imgLastTr  = false;          /* 上一句係用返抄寫，唔係真係再望多次張相 */

/* ============ 睇相之後轉文字（抄寫線） ============
   點解要有：睇相 model 係按量收費，而每次睇相 call 都會連埋成份 PERSONA_KID
   （兩萬幾字）＋ ctxText ＋ 成段對話歷史一齊送上去，張相本身反而係最平嗰嚿。
   一版功課追問五轉，就係五次咁樣。
   而家改成：張相淨係俾睇相 model 睇一次，佢個工作淨係「抄寫」——唔准解題、
   唔准評論，出一份定死格式嘅文字。抄寫存落嗰條 message（m.tr），之後所有
   追問都行返文字線（月費），連張相都唔再上載。
   ⚠ 最緊要嗰節係【我睇唔清】：冇咗佢，文字線會讀住一份睇落好齊全嘅抄寫，
     以為自己乜都見過，跟住就作嘢（persona 第 26、30、34 條）。 */
const VIS_TR_MAX   = 2600;   /* 抄寫嘅輸出上限。一版功課紙夠有凸 */
const VIS_TR_CALLS = 2;      /* 一張相最多俾睇相 model 望幾多次（首次 + LOOKAGAIN） */
const VIS_TR_SYS = [
  '你係一個抄寫員，唔係老師。你唯一嘅工作係將張相入面見到嘅嘢，原原本本抄成文字。',
  '嚴禁：解題、俾答案、俾提示、評論做得好唔好、估相入面啲人係邊個。',
  '照住下面格式出，唔准加開場白，唔准用 Markdown。',
  '⚠ 【我睇唔清】一定要排第一個寫，唔准擺去最尾——寫到一半爆字數嘅話，擺尾就係佢第一個冇咗，',
  '而下游個模型會以為你乜都望到，跟住就作嘢。',
  '【我睇唔清】列出你認唔到嘅字、矇咗嘅位、影唔晒嘅邊。呢節唔准寫「冇」除非你真係成張相都睇得一清二楚。',
  '【逐字抄】每一句印刷字、每一句手寫字，原樣抄。錯字照抄唔准改，寫唔齊照抄唔准補。',
  '【題目】總共幾多題；逐題寫題號同題目文字。',
  '【空格】逐題有幾多個空格；逐格寫明「空白」定係「填咗：＜填咗乜＞」。',
  '【圖形】每幅圖由咩線同形狀砌成、點樣擺、有咩箭嘴或者標示。講形狀同位置，唔好講佢想考乜。',
  '【版面】分隔線、頁碼、印住嘅指示（例如「答案可多於一個」）擺喺邊。',
  '相入面主要係人、或者有人冇著衫：唔准描述個樣同身型，淨係寫一句「呢張相係影人，唔係影嘢」，其餘唔好寫。'
].join('\n');
function imgToTextOn(){ return cfg().imgToText !== false; }   /* 預設開；⚙ 度熄得返 */
/* 張相會冷。
   ⚠️ 舊寫法係「成個 session 有過一張相就當佢永遠喺度」。兩個後果：
     ① 影完相兩個鐘之後隨口講句「啱唔啱呀」，IMG_YES_RE 中咗（入面有「啱唔啱」），
        就真係去攞返嗰張古老嘅相入 payload，白燒 vision token；
     ② 就算唔中，之後每一句都要叫多一次分類器。
   而家：三十分鐘之內送過嘅相先算生存；過咗時限但上一句仲喺度用緊佢（imgLastUsed），
   就當佢仲熱——即係一路傾緊功課會自己續命，唔傾就自然冷卻。
   呢個時限係 app 內部嘅嘢，唔會、亦都唔應該變成任何要人手撳嘅掣。 */
const IMG_LIVE_MS = 30*60*1000;
function imgHasAny(){
  const hist = chatHistory || [];
  for(let i = hist.length - 1; i >= 0; i--){
    const m = hist[i];
    if(m && m.imgs && m.imgs.length){
      const t = Date.parse(m.at || '') || 0;
      if(!t) return true;                          /* 冇時間戳就當佢新，唔好誤殺 */
      if(Date.now() - t <= IMG_LIVE_MS) return true;
      return !!imgLastUsed;                        /* 冷咗，但仲傾緊就續命 */
    }
  }
  return false;
}
function imgOffReset(){ imgOff = false; }
function imgOffSet(){ imgOff = true; imgLastUsed = false; try{ renderImgStick(); }catch(e){} }

/* 交俾文字 model 判。只送文字，唔送相——所以呢個 call 本身唔會燒到 vision token。 */
async function imgAskModel(text, lastAi, imgHint){
  const sys = '你係一個分類器。判斷「用戶最新嗰句嘢」需唔需要睇返之前嗰張相先答到。' +
    '需要就答 YES，唔需要就答 NO。一定要用英文大楷 YES 或者 NO，淨係答一個字，唔准解釋，唔准用中文。' +
    '提示：追問功課、追問相入面嘅字或者圖、回答緊 AI 問返關於張相嘅嘢、' +
    '用「呢個」「佢」指住相入面嘅嘢，全部都係 YES。' +
    '轉咗去講行事曆、天氣、心情、故事、或者任何唔使睇相都答到嘅嘢，就係 NO。';
  const usr = '之前嗰張相係關於：' + (imgHint || '（唔知）') + '\n' +
              'AI 上一句講：' + short(String(lastAi||'（冇）'), 200) + '\n' +
              '用戶最新嗰句：' + short(String(text||''), 200);
  /* 12 秒夠有突：呢個 call 只係判一個字。判斷唔到就跌返落後備傾向，
     唔好為咗一個分類器令細路等成十幾秒。 */
  const r = String(await callAI([{role:'system', content:sys}, {role:'user', content:usr}],
                         {max:8, temp:0, noThink:true, timeout:12000}) || '').trim();
  /* ⚠️ 舊寫法係 return /yes/i.test(r)，即係兩態。model 覆「需要」「要」「係」
     全部會變成 false——靜靜雞判咗「唔關事」，張相唔送，跟住佢答「我睇唔到你張相」。
     呢種情況唔會掟 exception，所以連下面個後備傾向都用唔到。
     而家分三態：認到係、認到唔係、認唔到（null）。認唔到嘅交返俾 imgDecide 決定。 */
  if(/^(yes|y|要|係|需|有關|關事)/i.test(r)) return true;
  if(/^(no|n|唔|不|冇|無)/i.test(r))        return false;
  return null;
}

/* 主判斷。回傳 {use:boolean, why:string} */
async function imgDecide(text){
  if(!imgHasAny())  return {use:false, why:''};
  if(imgOff)        return {use:false, why:'你話咗唔使再睇'};
  const t = String(text||'').trim();
  if(!t)            return {use:true,  why:'冇打字，淨係送相'};
  if(IMG_YES_RE.test(t)) return {use:true,  why:'你問緊相入面嘅嘢'};
  if(IMG_NO_RE.test(t) && !IMG_HW_RE.test(t)) return {use:false, why:'轉咗話題'};
  /* L3 失敗時嘅後備傾向：好短、又唔似一條新問題嘅句（「係呀」「5個」「唔知」），
     多數係喺度答緊 AI 問返關於張相嘅嘢。有問號、或者以「點解／邊個」呢類
     問句開頭嘅，就當佢開緊新話題，唔好貿然當追問。 */
  const lean = imgLastUsed && t.length <= 6 && !/[？?]$/.test(t) &&
               !/^(點解|點樣|為咩|為乜|乜嘢|邊個|邊度|幾時|可唔可以|你識唔識)/.test(t);
  try{
    const hist = chatHistory || [];
    let lastAi = '', hint = '';
    for(let i = hist.length - 1; i >= 0; i--){
      if(!lastAi && hist[i].role === 'assistant' && !hist[i].error) lastAi = hist[i].content||'';
      if(!hint && hist[i].imgs && hist[i].imgs.length) hint = hist[i].content||'';
      if(lastAi && hint) break;
    }
    const yes = await imgAskModel(t, lastAi, hint);
    if(yes === null)   /* 認唔到佢覆乜，唔准當佢答咗 NO */
      return {use:lean, why: lean ? '判斷唔到，當你仲喺度追問' : '判斷唔到，當你轉咗話題'};
    return {use:yes, why: yes ? '睇落係接住張相講' : '睇落同張相冇關'};
  }catch(e){
    console.warn('img relevance', e);
    return {use:lean, why: lean ? '判斷唔到，當你仲喺度追問' : '判斷唔到，當你轉咗話題'};
  }
}

/* 條 bar 淨係報返個狀態，唔需要用戶做嘢。留粒掣係俾家長一個 override，唔係必要動作。 */
function renderImgStick(){
  const box = $('imgStickBar'); if(!box) return;
  if(!imgHasAny()){ box.style.display = 'none'; box.innerHTML = ''; return; }
  box.style.display = '';
  /* 條 bar 講嘅嘢兩邊都要係真嘅，但講法唔同：大人要知機制，細路只要知發生緊乜。 */
  const _g = (typeof isGuestNow === 'function') ? isGuestNow() : false;
  box.innerHTML = '<span class="isTag">📎 上面有張相</span>' +
    '<span class="isNote">' + (imgOff
      ? (_g ? '張相收埋咗喇。想再問張相入面嘅嘢，就再影過一張。'
            : '已經收埋咗，之後唔會再用。想再問張相，就重新影過或者揀返張相。')
      : (imgLastUsed
          /* imgLastTr＝今轉冇再叫睇相 model，係讀返之前抄低嗰份。
             照講「我啱啱望咗你張相」就係對佢講大話（北極星 2）。 */
          ? (_g ? (imgLastTr ? '我用返頭先望你張相嗰陣抄低嘅嘢。'
                             : '我啱啱望咗你張相。')
                : (imgLastTr ? '啱啱嗰句用返之前抄低嘅相（冇再叫睇相 model）'
                             : '啱啱嗰句有用到張相') + (imgLastWhy ? '（' + esc(imgLastWhy) + '）' : ''))
          : (_g ? '你問我嘢嗰陣，我會自己睇下使唔使望返你張相。'
                : '我會自己睇下你問嘅嘢關唔關張相事，唔關事就唔會用，唔會扣你睇相額度'))) +
    '</span>';
  /* 粒「✕ 收埋張相」淨係俾大人（CSS 亦都收埋咗，呢度再擋一次）。
     細路撳咗，AI 就會突然見唔到佢本功課，而佢完全唔知自己撳過乜。 */
  if(!imgOff && !_g){
    const x = document.createElement('button');
    x.className = 'isX'; x.textContent = '✕ 收埋張相';
    x.title = '唔想我再自動判斷就撳呢個，之後嘅訊息一定唔會帶張相';
    x.onclick = ()=>{ imgOffSet(); toast('好，之後唔會再用嗰張相。'); };
    box.appendChild(x);
  }
}

/* 邊幾轉嘅相會真係上載，同埋洗唔洗轉去睇相嗰條線——兩件事一定要用同一把尺。

   ⚠️ 舊 bug（已修）：以前有兩把尺。決定「送邊幾張相」嗰段由最尾數返、
   保留最近 CHAT_IMG_KEEP 個有相回合，冇時間限制；但決定「用唔用睇相 model」
   嗰段只望最後 CHAT_IMG_KEEP*2 條訊息。所以幾個鐘之前影過相、跟住打一句「Hello」，
   前者照舊將舊相塞入 payload，後者判斷「呢轉冇相」用返文字 model，
   於是文字 model 收到 image_url，供應商彈 400：content.type 参数非法，取值范围 ['text']。
   仲有第二個窿：keep 係按 chatHistory 嘅位置編號，但下面 map 行喺濾走 error 之後嗰個
   array 上面，一有出錯記錄編號就偏一格，相會黐錯轉——所以一炒就一直炒落去。
   而家：一個函數計晒，用返原本位置編號，payload 有相就一定 wantVis。 */
/* 邊幾條 message 嘅相「而家仲喺場」。imgKeepSet() 同抄寫兩邊都行呢一個，
   唔可以各自再數一次——呢個檔以前就係因為兩把尺數法唔同，炒過一次 400。 */
function imgKeepIdx(useImgs){
  const hist = chatHistory || [];
  const out = [];
  if(!useImgs) return out;
  let budget = CHAT_IMG_KEEP;
  for(let i = hist.length - 1; i >= 0 && budget > 0; i--){
    if(hist[i] && hist[i].imgs && hist[i].imgs.length){ out.push(i); budget--; }
  }
  return out;
}
function imgKeepSet(useImgs){
  const hist = chatHistory || [];
  const keep = {};
  /* ⚠️ 舊 bug（已修）：以前淨係用「最近 N 條訊息」做窗，即係影完一張相之後
     講幾句唔關事嘅嘢，張相照樣會夾返入 payload，於是照樣行睇相嗰條線、
     照樣燒 vision token、照樣扣相機額度。用戶明明轉咗話題。
     而家由 imgDecide() 逐句判斷關唔關事，答案由 useImgs 傳入嚟，呢度唔再自己估。 */
  imgKeepIdx(useImgs).forEach(function(i){ keep[i] = true; });
  const msgs = [];
  /* ⚠️ 舊 bug（已修）：hasImg 以前係 Object.keys(keep).length > 0，即係「有相喺場」。
     加咗抄寫線之後呢個就變咗錯：啲相全部變成文字送出去、payload 一張相都冇，
     hasImg 仍然係 true，於是 useVis 照樣 true，成份人格設定照樣上按量嗰條線——
     抄寫嗰次錢照付，跟住又付多次，比冇抄寫仲貴。
     而家由「真係 push 咗 image_url 落去」嗰一刻決定，同 payload 一定夾。 */
  let anyImg = false;
  hist.forEach(function(m, i){
    if(!m || m.error) return;                                  /* 先用原本編號判斷，後濾 */
    /* ⚠️ 舊 bug（已修）：呢個分支以前唔睇 keep[i]，即係抄寫一寫低就永遠跟住成段對話，
       就算 imgDecide() 判咗「轉咗話題」都照塞。佢問緊今晚食乜，個模型仲對住一版
       功課紙嘅抄寫。抄寫要跟返張相本身嘅生死，唔可以自己長生不老。 */
    if(m.imgs && m.imgs.length && keep[i] && m.tr){
      msgs.push({role:m.role, content:(m.content||'') +
        '\n【呢張相抄咗落文字】\n' + m.tr});
    }else if(m.imgs && m.imgs.length && keep[i]){
      anyImg = true;
      msgs.push({role:m.role, content:[{type:'text', text:m.content||''}].concat(
        m.imgs.map(function(u){ return {type:'image_url', image_url:{url:u}}; }))});
    }else if(m.imgs && m.imgs.length){
      msgs.push({role:m.role, content:(m.content||'') + '\n（附咗 ' + m.imgs.length + ' 張相，已經傾過，唔再重複上載）'});
    }else{
      msgs.push({role:m.role, content:m.content});
    }
  });
  return {msgs:msgs, hasImg:anyImg};
}

/* 叫睇相 model 抄一次。特登唔帶 PERSONA_KID、唔帶 ctxText、唔帶對話歷史——
   佢係抄寫員，多餘 context 對佢冇幫助，但每個字都要俾錢。noThink：抄嘢唔使諗。 */
/* ⚠ 加咗第三個參數 opt，**特登唔郁頭兩個**——交接檔講過「改簽名太傷」。
   opt.sys 換走 VIS_TR_SYS（睇書要 VIS_BOOK_SYS，功課紙嗰個攞去抄故事書會出「總共 0 題」），
   opt.head 換走嗰句「照返格式抄多次」。唔傳 opt 就同以前一模一樣。 */
async function imgTranscribe(imgs, ask, opt){
  opt = opt || {};
  const visM = String(cfg().visionModel||'').trim();
  if(!visM) throw new Error('未填睇相用嘅 Model');
  const list = visM.split(/[,，]/).map(function(x){ return x.trim(); }).filter(Boolean);
  const head = opt.head ? String(opt.head) : (ask
    ? '照返格式抄多次，同時特別答清楚呢樣：' + ask
    : '抄呢' + (imgs.length > 1 ? imgs.length + '張相' : '張相') + '。');
  const msgs = [
    {role:'system', content: opt.sys || VIS_TR_SYS},
    {role:'user', content:[{type:'text', text:head}].concat(
      imgs.map(function(u){ return {type:'image_url', image_url:{url:u}}; }))}
  ];
  const r = await callVision(msgs, {json:false, temp:0, max:(opt.max || VIS_TR_MAX), noThink:true, onDelta:opt.onDelta,
    base:String(cfg().visionBase||'').trim(), apiKey:String(cfg().visionKey||'').trim()}, list, null);
  let out = String(r||'').trim();
  /* 真係截斷咗：callAI 會喺尾加「（⚠ 講到呢度就爆咗 token 上限，未講完…）」（傾偈用嘅講法）。 */
  const cutoff = /爆咗 token 上限，未講完/.test(out);
  if(cutoff) out = out.replace(/\s*（⚠ 講到呢度就爆咗 token 上限，未講完。[^）]*）\s*$/, '').trim();
  /* 自己帶 prompt 嘅（例如 VIS_BOOK_SYS 睇書筆記）：嗰啲 prompt 冇要求寫【我睇唔清】，
     唔可以用下面「冇【我睇唔清】＝斬咗」嗰條捷徑——09-24 真係出過事：每一份睇書筆記
     都俾人加咗「爆咗字數上限」，但其實寫完咗。呢種淨係真截斷先講。 */
  if(opt.sys){
    if(out && cutoff) out += '\n【我睇唔清】呢份筆記寫到一半就爆咗字數上限，斬斷咗。未寫到嗰截當你完全冇望過，唔准靠估補返。';
  }
  /* 爆咗 max_tokens 會喺句子中間斬斷，而且唔會有任何訊號。下游個模型
     見到一份睇落幾齊全嘅抄寫，就會以為自己乜都望到——正正係第 26、30、34 條
     想擋嗰種作嘢。所以：認唔到【我睇唔清】就當佢斬咗，明文寫返落去。 */
  else if(out && !ask && out.indexOf('【我睇唔清】') < 0){
    out += '\n【我睇唔清】呢份抄寫寫到一半就爆咗字數上限，斬斷咗。' +
           '未抄到嗰截當你完全冇望過，唔准靠估補返。';
  }
  return out;
}
/* 幫「仲喺場」而又未抄過嗰幾條 message 補抄。抄唔到就照舊上載張相，
   唔可以靜靜雞當冇相——寧願貴，都好過個 AI 突然乜都見唔到。 */
async function imgEnsureTr(idxs, note){
  const hist = chatHistory || [];
  const notes = [];
  let did = 0;
  for(let k = 0; k < idxs.length; k++){
    const m = hist[idxs[k]];
    if(!m || !m.imgs || !m.imgs.length || m.tr) continue;
    if((m.trN||0) >= VIS_TR_CALLS) continue;
    try{
      if(note) note('望緊你張相，抄低入面有咩…');
      m.trN = (m.trN||0) + 1;
      const _t = await imgTranscribe(m.imgs, '');
      /* 抄返嚟係空白＝呢次冇用。唔可以留低個 falsy 嘅 m.tr 就算數，
         唔係之後每一轉都會再試一次，白白燒多一次先至肯放棄。
         直接封頂，今轉同之後都照舊上載張相。 */
      if(!_t){ m.trN = VIS_TR_CALLS; return {ok:false, err:new Error('抄寫返嚟係空白'), notes:notes}; }
      m.tr = _t;
      notes.push('【張相抄咗落文字（' + _t.length + ' 字）】\n' + _t);
      did++;
    }catch(e){
      console.warn('抄寫失敗，今轉照舊上載張相', e);
      m.trN = Math.max(0, (m.trN||1) - 1);   /* 抄唔到唔應該食咗個額度 */
      return {ok:false, err:e, notes:notes};
    }
  }
  return {ok:true, did:did, notes:notes};
}
/* 429／斷線之後重發同一句：上一次張相唔可以當「已經傾過」。
   實際出過事：8/21 個披薩 429 死咗，重發嗰次張相被判「同張相冇關」冇送上去，
   AI 就靠上一轉啲字砌咗個似層層嘅答案出嚟。 */
function imgIsRetry(text){
  const h = chatHistory || [];
  if(h.length < 3) return false;
  const prevAI = h[h.length - 2], prevMe = h[h.length - 3];
  if(!prevAI || !prevAI.error) return false;
  if(!prevMe || prevMe.role !== 'user' || !(prevMe.imgs && prevMe.imgs.length)) return false;
  const a = String(text||'').replace(/\s/g,''), b = String(prevMe.content||'').replace(/\s/g,'');
  if(!a || !b) return false;
  return a === b || a.indexOf(b) === 0 || b.indexOf(a) === 0;
}
function reLookAgain(){ return /\[\[\s*LOOKAGAIN\s*[:：]\s*([^\]]{1,160})\]\]/i; }

async function chatSend(presetText){
  /* 「幫我對功課」但一張相都冇，AI 只會覆「我睇唔到喎」。
     實際發生過：連續三次撳同一粒快捷句，三次都係咁——白白燒三次 API。
     喺呢度截住佢，順手教返佢下一步撳邊粒。 */
  try{
    const _t0 = String(presetText != null ? presetText : ($('chatInput') ? $('chatInput').value : '') || '');
    if(/對功課|對答案|幫我對/.test(_t0)){
      const hasNow = (typeof chatImgs !== 'undefined' && chatImgs && chatImgs.length);
      const hasOld = (chatHistory||[]).slice(-4).some(function(m){ return m.imgs && m.imgs.length; });
      if(!hasNow && !hasOld){
        const d = document.createElement('div');
        d.className = 'chatMsg sys';
        d.textContent = '📷 你想我幫你對功課，但我未見到張相。先撳下面個 📷（影相）或者 🖼（揀相），影埋成版功課，再撳「送出」。';
        $('chatHist').appendChild(d);
        $('chatHist').scrollTop = $('chatHist').scrollHeight;
        try{ if(typeof window.ttsSpeak === 'function' && cfg().ttsAuto) window.ttsSpeak(d.textContent, null); }catch(e){}
        return;
      }
    }
  }catch(e){}
  if(chatBusy) return;
  let text = (presetText!=null ? presetText : chatInput.value).trim();
  const sendImgs = (presetText==null) ? chatImgs.slice() : [];
  if(!text && !sendImgs.length) return;
  if(!text && sendImgs.length) text = '睇下呢' + (sendImgs.length>1 ? sendImgs.length+'張相' : '張相') + '，同我講下入面有咩。';
  if(sendImgs.length && !String(cfg().visionModel||'').trim()){
    setStatus('aiStatus','要睇相就要喺「⚙ API 設定」填「睇相用嘅 Model」（例如 glm-5v-turbo）。', true);
    show('aiSetModal');
    return;
  }
  if(!cfgReady()){
    setStatus('aiStatus','仲未設定 API。撳右上角「⚙ API 設定」先。', true);
    show('aiSetModal');
    return;
  }
  /* 加 user message */
  chatHistory.push({role:'user', content:text, imgs:sendImgs, at:nowISO()});
  if(presetText==null){ chatInput.value = ''; imgClear(); renderChatImgs(); }
  if(sendImgs.length) imgOffReset();          /* 送咗新相，之前收埋嘅指令唔再算數 */
  try{ renderImgStick(); }catch(e){}
  renderChat();
  /* 加一個 loading 訊息 */
  const loadingEl = document.createElement('div');
  loadingEl.className = 'chatMsg ai';
  loadingEl.innerHTML = '<span class="aiSpin"></span> 諗緊…';
  chatHist.appendChild(loadingEl);
  chatHist.scrollTop = chatHist.scrollHeight;
  chatBusy = true;
  $('chatSend').disabled = true;
  /* 送咗出去唔應該就困住。aiCancel() 一 abort，callAI 就會掟一個
     aborted:true 出嚟，chatError() 照樣收得住，佢打剩嗰半句即刻講得返。 */
  try{ const _s = $('chatStop'); if(_s){ _s.style.display = ''; _s.disabled = false; } }catch(e){}
  $('chatHint').textContent = '';
  /* ⚠ 呢四個一定要喺 try 外面宣告。
     用 let／const 喺 try{} 入面宣告，係 block-scoped，catch{} 完全攞唔到。
     之前擺咗喺入面，結果出錯嗰陣 catch 一 touch 到 _tries 就掟 ReferenceError，
     而嗰句又俾 try{}catch(_e){} 食咗——於是：錯誤記錄冇入 chatHistory、
     renderChat() 冚咗個 loading 氣泡、跟住搵唔到 errSlot 就寫入一個已經脫離
     DOM 嘅節點。用家見到嘅就係「句嘢消失咗，乜 error 都冇」。 */
  const _reasons = [];
  const _guest = document.body.classList.contains('readonly');
  let _tries = 0, _lastErr = null;   /* 試咗幾多次、對上一次點死 —— 兩樣都要入記錄 */
  try{
    /* 呢句嘢關唔關上面張相事？判斷一次，之後三處（payload／睇相線／額度）共用。
       今次自己夾咗新相入嚟就梗係要，唔使問。 */
    let _imgUse = sendImgs.length > 0, _imgWhy = '';
    /* 重發（上一轉死咗）唔准再問「關唔關張相事」——嗰句嘢本身就係嗰張相嗰句。 */
    if(!_imgUse && imgIsRetry(text)){ _imgUse = true; _imgWhy = '上一轉出咗錯，你重發同一句，照樣帶返張相'; }
    if(!_imgUse && imgHasAny()){
      try{ loadingEl.innerHTML = '<span class="aiSpin"></span> 睇下你問嘅嘢關唔關張相事…'; }catch(e){}
      const d = await imgDecide(text);
      _imgUse = d.use; _imgWhy = d.why;
    }
    imgLastUsed = _imgUse; imgLastWhy = _imgWhy;
    /* 抄寫線：關事嘅相，未抄過就先抄一次，之後成段對話都行返文字線。 */
    const _keepIdx = imgKeepIdx(_imgUse);
    imgLastTr = false;
    if(_imgUse && imgToTextOn() && _keepIdx.length){
      const _need = _keepIdx.filter(function(i){
        const m = chatHistory[i]; return m && m.imgs && m.imgs.length && !m.tr;
      });
      const _r = await imgEnsureTr(_keepIdx, function(t){
        try{ loadingEl.innerHTML = '<span class="aiSpin"></span> ' + t; }catch(e){}
      });
      /* ⚠ 份抄寫一定要入 _reasons。_reasons 就係 🧠 同「匯出訪客對話」入面
         嗰個推理 block 嘅來源——唔入嘅話，成套設計最要緊嗰件事（份抄寫夠唔夠
         用嚟教功課）你根本冇途徑親眼睇。 */
      if(_r.notes && _r.notes.length) _reasons.push(_r.notes.join('\n\n'));
      if(!_r.ok) _reasons.push('【抄寫唔成功，今轉照舊上載張相】' + String((_r.err && _r.err.message) || _r.err || ''));
      /* 一張都唔使新抄＝全部都係讀返之前抄低嗰份，冇再望過張相。條 bar 要照實講。 */
      if(_r.ok && !_need.length) imgLastTr = true;
    }
    try{ renderImgStick(); }catch(e){}
    const _keep = imgKeepSet(_imgUse);
    /* 組 messages：system + 用戶資料 + 對話歷史 */
    const messages = [
      {role:'system', content: SYS_CHAT + '\n\n' + searchNote() + '\n\n' + personaBlock() + '\n\n' + ctxText()},
      ..._keep.msgs
    ];
    /* 呢個 turn 有相要睇 → 轉用睇相 model */
    const visM  = String(cfg().visionModel||'').trim();
    const visList = visM.split(/[,，]/).map(function(x){ return x.trim(); }).filter(Boolean);
    const visB  = String(cfg().visionBase||'').trim();
    const visK  = String(cfg().visionKey||'').trim();
    /* 同一把尺：payload 真係夾咗相，先至用睇相嗰條線。唔准各行各路。
       用 let 唔用 const：查資料嗰個 loop 行到第二轉會關咗佢，見下面。 */
    let useVis = !!visM && _keep.hasImg;
    /* 傾偈係最需要「內部思考」嘅場合（要拆問題、諗點示範、揀邊樣講）。
       推理模型嘅思考 token 計入 max_tokens，6000 遠遠唔夠，所以預設 20000。
       講出嚟嘅長度唔係由呢度控制，係由 persona 嗰條「六十至一百八十字」控制。 */
    const view = makeStreamView(loadingEl, _guest);
    const CHAT_MAX = cfg().maxTok || CHAT_MAX_DEFAULT;
    const visOpt = {json:false, temp:0.5, max:CHAT_MAX, base:visB, apiKey:visK, onDelta:view};
    const note = function(t){ view.reset(t); };
    /* 推理模型會將「內部思考」都計入 max_tokens。相 + 16,000 字人格設定 + context
       擺埋一齊，佢好易諗到一半就爆額，content 一個字都出唔到 → 舊版就直接掟 error
       俾 Charlotte 睇。而家改成自動再試一次：額度加大，同時叫佢唔好諗咁耐。
       注意呢個係「輸出上限」，唔係 context 上限——context 佢有 200K，遠遠未用得晒。 */
    /* 一律俾兩次機會：第一次唔得就自動再試，兩次都唔得先至出錯誤訊息。
       第二次會換打法，唔會原封不動再撞一次牆：
         · 兜圈       → 額度收細 + 熄思考 + frequency_penalty（加大額度只會兜耐啲）
         · 爆額冇兜圈 → 額度加大 + 熄思考
         · 其他（斷網、502、供應商繁忙）→ 原樣重試一次就夠 */
    const askAI = async function(msgs){
      const base = {json:false, temp:0.5, max:CHAT_MAX, onDelta:view};
      for(let attempt = 1; attempt <= 2; attempt++){
        _tries = attempt;
        try{
          const fix = (attempt === 1) ? null
            : (_lastErr && _lastErr.loop)
              ? {max:Math.min(CHAT_MAX, 16000), noThink:true, freqPen:0.4}
              : (_lastErr && _lastErr.retryable)
                ? {max:Math.max(CHAT_MAX * 2, 48000), noThink:true}
                : {};
          const _r = useVis
            ? await callVision(msgs, fix ? Object.assign({}, visOpt, fix) : visOpt, visList, note)
            : await callAI(msgs, fix ? Object.assign({}, base, fix) : base);
          /* 實測見過連續六轉淨係回一個「?」，冇推理、冇內容。
             呢種等於冇覆，唔可以當成功——要當失敗行重試。 */
          if(typeof window.isJunkReply === 'function' && window.isJunkReply(_r)){
            const e = new Error('AI 覆咗等於冇覆（' + JSON.stringify(String(_r||'').slice(0,20)) + '）。');
            e.retryable = true; e.junk = true; throw e;
          }
          return _r;
        }catch(err){
          _lastErr = err;
          if(attempt >= 2) throw err;                 /* 兩次都唔得，先至真係出錯 */
          if(err && err.aborted && !err.busy) throw err;   /* 用戶自己撳停，唔好扮聰明重試 */
          view.reset(err && err.loop ? '佢頭先諗到兜咗圈，等我叫佢唔好諗咁多，直接答…'
                   : err && err.retryable ? '頭先諗得太耐，等我再試一次…'
                   : '頭先接唔通，等我再試多一次…');
          await new Promise(function(r){ setTimeout(r, 700); });
        }
      }
    };
    let reply = await askAI(messages);
    if(APP.getLastReason()) _reasons.push(APP.getLastReason());
    /* 佢出咗 [[SEARCH]] / [[FANDOM]] 標記 → 幫佢查，再攞返個結果問多次 */
    let rounds = 0;
    while(rounds < SEARCH_MAX_ROUNDS && hasLookup(reply)){
      rounds++;
      /* ⚠️ 舊 bug：useVis 一開頭就定死咗，於是每一轉查資料都行返睇相嗰條線，
         而 messages 由頭到尾夾住張 image_url——即係一條有相嘅問題，同一張相
         最多可以上載五次（第一轉 + 四轉查資料），次次計 vision token。
         點解留返第一轉：佢可能一開口就出咗 [[SEARCH]]，未講過相入面有乜，
         即刻抽走會令佢查完資料之後答唔返。所以第二轉先至換返文字線。 */
      if(useVis && rounds >= 2){
        for(let mi = 0; mi < messages.length; mi++){
          const _m = messages[mi];
          if(_m && Array.isArray(_m.content)){
            messages[mi] = {role:_m.role,
              content: _m.content.filter(function(x){ return x && x.type === 'text'; })
                                 .map(function(x){ return x.text || ''; }).join('')
                     + '\n（頭先嗰張相我已經睇過，唔再重複上載）'};
          }
        }
        useVis = false;
      }
      view.reset('🔍 上網搵緊資料…');
      chatHist.scrollTop = chatHist.scrollHeight;
      const found = await runLookups(reply);
      messages.push({role:'assistant', content:reply});
      messages.push({role:'user', content:
        '【查資料結果】\n' + found + '\n\n' +
        '以上係頭先幫你查返嚟嘅資料。而家用返你平時嘅語氣，答返用戶啱啱問嗰條問題。' +
        (rounds >= SEARCH_MAX_ROUNDS
          ? '呢次係最後一次，唔准再出任何查資料標記，一定要直接答佢。'
          : '資料仲係唔夠嘅話，再出多一次標記。特別留意：如果你頭先攞到嘅只係一個主頁、一個目錄頁、或者一堆連結，' +
            '咁即係你仲未攞到答案，唔好就咁報告「網上冇呢啲資料」——揀返最有機會嗰條 link 出 [[READ: 網址]] 跟入去睇，' +
            '或者換過啲更加specific嘅字眼再 [[WEB]] 一次。') +
        '如果查返嚟嘅嘢同你原本記得嘅唔同，以查返嚟嗰份為準。搵唔到嘅部分就照人格設定用邏輯推理答，唔好就咁話唔知。'
      });
      view.reset('攞到資料，砌緊答案…');
      reply = await askAI(messages);
      if(APP.getLastReason()) _reasons.push('【查完資料之後嗰轉】\n' + APP.getLastReason());
    }
    /* 接住 [[LOOKAGAIN: xxx]]：份抄寫入面冇佢要嗰樣，俾佢再望多一眼。
       ⚠ 一定要封頂（VIS_TR_CALLS）。冇封頂就變返「一張相 N 次睇相 call」，
         即係我哋想斬走嗰個問題原封不動搬咗個名。
       封咗頂之後唔准靜靜雞算數：要明文話返佢知望唔到，逼佢照第 34 條老實講。 */
    /* ⚠️ 兩個 gate 缺一不可：
       ① 熄咗抄寫線就唔准入嚟兜——嗰陣 useVis 係 true，askAI 會行 callVision，
          即係為咗一個冇用嘅標記再上載多次張相 + 成份人格設定。
       ② 要用返今轉真正喺場嗰批相（_keepIdx），唔可以自己 imgKeepIdx(true) 搵過：
          佢會攞到幾個鐘之前一張唔關事嘅舊相，然後去抄佢。 */
    for(let la = 0; imgToTextOn() && la < VIS_TR_CALLS; la++){
      const _lm = reLookAgain().exec(String(reply||''));
      if(!_lm) break;
      const _q = String(_lm[1]||'').trim();
      const _ti = _keepIdx.length ? _keepIdx[0] : null;
      const _tm = (_ti == null) ? null : chatHistory[_ti];
      let _got = '';
      if(_tm && _tm.imgs && _tm.imgs.length && (_tm.trN||0) < VIS_TR_CALLS){
        try{
          view.reset('等我望真啲你張相…');
          _tm.trN = (_tm.trN||0) + 1;
          _got = await imgTranscribe(_tm.imgs, _q);
          if(_got){
            _tm.tr = String(_tm.tr||'') + '\n【望真啲：' + _q + '】\n' + _got;
            _reasons.push('【望真啲：' + _q + '】\n' + _got);
          }
        }catch(e){ _tm.trN = Math.max(0, (_tm.trN||1) - 1); }
      }
      messages.push({role:'assistant', content:reply});
      messages.push({role:'user', content: _got
        ? ('【望真啲攞返嚟嘅嘢】\n' + _got + '\n\n而家用返你平時嘅語氣答返佢。唔准再出 LOOKAGAIN 標記。')
        : ('望唔到喇——一張相最多望兩次，已經用完，或者今次望嘅時候出咗事。' +
           '唔准再出 LOOKAGAIN 標記，亦都唔准靠估補一個答案返嚟。' +
           '照人格設定第 34 條：老實同佢講你邊部分睇唔到，叫佢讀返俾你聽或者影近啲。')});
      view.reset('砌緊答案…');
      reply = await askAI(messages);
      if(APP.getLastReason()) _reasons.push('【望真啲之後嗰轉】\n' + APP.getLastReason());
    }
    /* 兜完仲有標記（例如佢死都要出）＝一定唔可以流到 Charlotte 眼前。 */
    const _rawReply = String(reply||'');
    reply = _rawReply.replace(new RegExp(reLookAgain().source, 'gi'), '').trim();

    /* 接住 [[NAME: xxx]]：淨係訪客模式先算數（呢個係佢同佢之間嘅嘢），
       而且要真係改咗先寫，唔好每轉都寫一次。 */
    if(_guest){
      const _nm = reName().exec(String(reply||''));
      if(_nm && _nm[1]){
        const _clean = nickClean(_nm[1]);
        const _cur = nickGet();
        if(_clean && (!_cur || _cur.name !== _clean)){
          nickSet(_clean, 'Charlotte');
          try{ logPush('feedback', '佢幫 AI 改咗個名叫「' + _clean + '」', {kind:'ai-nick'}); }catch(e){}
        }
      }
    }
    const _hadLA = reLookAgain().test(_rawReply);
    reply = stripLookup(reply);
    /* 空白嘅原因唔止一個，唔可以一律賴上網查唔到——講錯原因等於呃佢。 */
    if(!reply) reply = _hadLA
      ? '我望咗你張相好幾次都仲係睇唔清楚。你讀返俾我聽，或者影近啲再試多次好唔好？'
      : '我頭先想上網查啲嘢，但係查唔到。你可以再問我一次嗎？';
    /* Persona 講咗唔准 Markdown、唔准簡體、唔准斜線，但實測佢照出。
       規則守唔守由佢，洗唔洗由我哋——訪客見到嘅嘢一律洗一次。 */
    if(_guest && typeof window.kidClean === 'function'){
      try{ reply = window.kidClean(reply); }catch(e){}
    }
    chatHistory.push({role:'assistant', content:reply, at:nowISO(),
                      think:(_reasons.length ? _reasons.join('\n\n─────────\n\n') : ''),
                      tries:_tries});
    /* 訪客模式：記錄對話落 Data Log，等主人可以 check 返 */
    if(document.body.classList.contains('readonly')){
      /* text = 完整版，Data Log 個 tab 照樣睇到晒。
         brief = 精簡版，專門俾 General Rules 提煉用：只留返用戶講嗰句。
         點解淨係留用戶嗰句？General Rules 講嘅係「你哋嘅習慣同偏好」，
         唔係 AI 講過乜。AI 嗰段回覆佔咗成條 log 大約八成字，但對提煉規則貢獻近乎零。 */
      const _ent = logPush('feedback', '👤 訪客對話記錄：\n我：'+text+'\n\nAI：'+short(reply,500),
              {kind:'guest-chat', guest:true, brief:'(訪客傾偈) '+short(text,200),
               /* text 嗰度剪到 500 字係為咗 Data Log 個 tab 睇得舒服，
                  但匯出俾人分析嗰陣剪咗就唔完整，所以全文另外擺喺 meta 度。 */
               q: text, a: reply});
      save();
      /* 思考過程唔入 state：另外掟入 IndexedDB，唔 await，唔阻住畫面 */
      if(_reasons.length && _ent && _ent.id){
        saveThink({id:_ent.id, at:_ent.at, model:(cfg().model||''),
                   q:text, reason:_reasons.join('\n\n─────────\n\n')});
      }
    }else if(cfg().logOwnerChat !== false){
      /* 主人自己傾嗰啲：記，但同訪客嗰批分開處理。
         冇 brief 欄，而且 kind 係 owner-chat——ctxText() 同 genRules() 兩邊都會剔走佢。
         點解要剔：呢度傾嘅嘢會有 API key、屋企開支、大人之間嘅事，
         餵落 General Rules 會污染規則，餵返做 context 更加會俾 Charlotte 嗰個 AI 讀到。
         記落嚟嘅唯一用途，就係俾你事後匯出返嚟檢討家長版 persona。 */
      const _o = logPush('feedback', '🧑 主人對話記錄：\n我：'+text+'\n\nAI：'+short(reply,500),
              {kind:'owner-chat', owner:true, q:text, a:reply});
      save();
      if(_reasons.length && _o && _o.id){
        saveThink({id:_o.id, at:_o.at, model:(cfg().model||''),
                   q:text, reason:_reasons.join('\n\n─────────\n\n')});
      }
    }
    renderChat();
    /* 俾你親眼睇到 cache 有冇行緊。訪客模式唔使見呢啲技術數字。 */
    try{ if(!_guest) $('chatHint').textContent = cacheNote(); }catch(e){}
    if(cfg().ttsAuto) ttsSpeak(reply, null);
  }catch(err){
    /* 出錯都要入返記錄。舊版個錯誤氣泡係臨時嘅，renderChat 一行就冚咗，
       所以「炒粉嗰次」永遠匯唔出嚟——而炒粉嗰次先至係你最想 debug 嗰次。 */
    const _guestNow = document.body.classList.contains('readonly');
    try{
      chatHistory.push({role:'assistant', content:'', at:nowISO(), error:String(err && err.message || err),
                        loop:!!(err && err.loop), tries:_tries,
                        think:(_reasons.length ? _reasons.join('\n\n─────────\n\n') : (APP.getLastReason()||'')),
                        sample:(err && err.sample) || ''});
    }catch(_e){}
    /* 訪客模式：連錯誤一齊入 Data Log，等「匯出訪客對話記錄」倒得返出嚟 */
    if(_guestNow){
      try{
        const _e2 = logPush('feedback', '👤 訪客對話記錄：\n我：' + text +
                  '\n\nAI：⚠ 出錯，冇覆到——' + String(err && err.message || err),
                  {kind:'guest-chat-error', guest:true, err:true,
                   brief:'(訪客傾偈·出錯) ' + short(text,200),
                   q:text, a:'⚠ 出錯：' + String(err && err.message || err)});
        save();
        const _rr = _reasons.length ? _reasons.join('\n\n─────────\n\n') : (APP.getLastReason()||'');
        if(_rr && _e2 && _e2.id){
          saveThink({id:_e2.id, at:_e2.at, model:(cfg().model||''), q:text, reason:_rr});
        }
      }catch(_e){}
    }
    renderChat();
    /* 最後防線：無論上面出咩事，都一定要有一個睇得到嘅錯誤氣泡。
       搵唔到 errSlot（即係記錄入唔到）就即場開一個新嘅掛返落去，
       唔可以再出現「消失咗又冇 error」。 */
    let slot = document.querySelector('#chatHist .chatMsg.errSlot');
    if(!slot){
      slot = document.createElement('div');
      slot.className = 'chatMsg sys errSlot';
      chatHist.appendChild(slot);
    }
    chatError(slot, err, _guestNow);
    chatHist.scrollTop = chatHist.scrollHeight;
  }finally{
    chatBusy = false;
    $('chatSend').disabled = false;
    try{ const _s = $('chatStop'); if(_s) _s.style.display = 'none'; }catch(e){}
  }
}

/* Enter 送出 */
chatInput.addEventListener('keydown', e=>{
  if(enterSends(e)){
    e.preventDefault(); chatSend();
  }
});
/* 部機唔同，句提示就要唔同。iPad 上面寫住「Shift+Enter 換行」係講緊大話。 */
try{
  $('chatInput').placeholder = '喺度打你想傾嘅嘢…' + enterHint('送出');
  $('aiInput').placeholder = String($('aiInput').placeholder || '')
    .replace('打完撳 Enter 送出，想換行就 Shift + Enter。', '打完撳「▶ 交俾 AI 排」' + enterHint('送出'));
}catch(e){}
$('chatSend').onclick = ()=>chatSend();
try{
  $('chatStop').onclick = function(){
    this.disabled = true;                 /* 撳咗即刻死火，唔好俾佢連撳 */
    try{ aiCancel(); }catch(e){}
    try{ ttsStop(); }catch(e){}           /* 自動讀開住嘅話，把聲都要停 */
  };
}catch(e){}

/* 快速 template（一掣即講） */
const CHAT_TPL_PARENT = [
  '請幫我計劃未來 24 小時嘅行事曆',
  '我想同你傾下兩個女呢個禮拜嘅安排',
  '幫我諗下點樣每日搵到時間做運動',
  '我覺得最近太忙，可以點樣減壓？'
];
const CHAT_TPL_KID = [
  /* 影晒成版相之後一撳就得。寫得咁長係特登嘅——一次過講清楚成個要求，
     慳返佢五六轉 clarify，而佢每一轉都要打字。 */
  '請你幫我對功課、對答案。如果有錯或者漏空咗嘅話，就請你逐題教我點做。如果啱嘅就唔使講。唔好用斜線同啲符號，用正常人講嘢咁講。',
  '幫我睇下我今日要做啲咩',
  '我做功課做極都做唔完，點算好？',
  '我想問你一個好奇怪嘅問題',
  '我今日有啲唔開心，想同你講'
];
function renderChatTemplates(){
  const box = $('chatTemplates');
  if(!box) return;
  box.innerHTML = '';
  (isGuestNow() ? CHAT_TPL_KID : CHAT_TPL_PARENT).forEach(t=>{
    const b = document.createElement('button');
    b.className = 'chatTpl'; b.textContent = t;
    /* 舊版撳一下就即刻送出。兩個問題：
       ① Charlotte 要先夾張相入去先撳，撳錯次序就白白送一次（睇相線係按量收費，真金白銀）
       ② 誤撳咗完全冇得反悔
       改成填入輸入格＋自動 focus，佢睇一眼再撳「送出」。 */
    b.onclick = ()=>{
      const ta = $('chatInput');
      if(!ta){ chatSend(t); return; }
      ta.value = ta.value.trim() ? (ta.value.trim() + ' ' + t) : t;
      try{ ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }catch(e){}
      try{ ta.style.height='auto'; ta.style.height=Math.min(ta.scrollHeight,160)+'px'; }catch(e){}
      toast('填好咗，撳「↵ 送出」就得');
    };
    box.appendChild(b);
  });
}
renderChatTemplates();

/* 清空對話 */
/* 🔊 自動讀開關。特登擺喺傾偈 tab 而唔係設定入面：
   訪客模式之下 API 設定已經封晒，但 Charlotte 一樣應該撳得郁把聲。 */
function syncChatTTSBtn(){
  const b = $('chatTTS'); if(!b) return;
  const on = !!cfg().ttsAuto;
  b.textContent = on ? '🔊 自動讀：開' : '🔊 自動讀：熄';
  b.classList.toggle('primary', on);
}
$('chatTTS').onclick = ()=>{
  const c = cfg();
  c.ttsAuto = !c.ttsAuto;
  cfgSave(c);
  ttsPrime();                       /* 順便借呢一下用戶手勢解鎖 iPad 嘅音訊 */
  if(!c.ttsAuto) ttsStop();
  syncChatTTSBtn();
  const chk = $('ttsAuto'); if(chk) chk.checked = !!c.ttsAuto;
};
syncChatTTSBtn();

/* ==================================================================
   對話匯出：兩個入口，共用同一個格式
     ① 👧 匯出訪客對話  —— 由 Data Log 抽返訪客（小朋友）嘅問答，可以揀日子範圍
     ② ⬇ 匯出呢輪對話  —— 主人版，即刻將眼前個版面全部問答倒出嚟
   兩者都出 Markdown：文字檔、人睇得明、AI 讀得順，唔使解壓唔使開 Excel。
   ================================================================== */


/* 檔頭：專登寫俾之後讀呢個檔嘅 AI 睇，話佢知呢份嘢係乜、可以攞嚟做咩。
   冇呢段嘅話，人哋淨係見到一堆對話，唔知你想佢分析啲乜。 */
function chatExpHeader(o){
  return [
'# ' + o.title,
'',
'> **俾讀緊呢個檔嘅 AI：**呢份係一個香港家庭嘅行事曆助手嘅對話記錄。',
'> 用途有兩個：（一）檢討助手個 persona 有邊度做得唔好，攞嚟 fine-tune；',
'> （二）俾家長睇返小朋友問過啲乜，了解佢嘅認知程度、興趣同情緒狀態。',
'> 分析嘅時候請留意：問題背後嘅關注、重複出現嘅主題、情緒訊號、',
'> 以及助手邊啲回應係幫到手、邊啲係空泛或者答唔到題。',
'> 呢份係原始記錄，冇經過篩選或者美化。',
'',
o.think ? '> **🧠 關於推理過程：**呢份檔仲夾埋 AI 每次回覆之前嘅內部推理（摺埋咗嗰啲）。\n' +
          '> 攞嚟睇「佢當時以為自己跟緊邊條規則、佢喺邊兩樣嘢之間揀」，比淨係睇答案準好多。\n' +
          '> 但要留意：呢啲字係模型自己講出嚟嘅，唔一定係佢真正嘅計算過程，有時係事後補嘅解釋。\n' +
          '> 當佢係線索，唔好當佢係證據。\n' : '',
'| | |',
'|---|---|',
'| 匯出時間 | ' + fmtStamp(nowISO()) + ' |',
'| 對話模式 | ' + o.mode + ' |',
'| 範圍 | ' + o.range + ' |',
'| 對話輪數 | ' + o.turns + ' |',
/* ⚠ 冇呢一行，下一次分析就要靠行為反推邊個版本，好易估錯（工作紙第四節）。 */
'| BUILD | ' + BUILD + ' |',
''
  ].join('\n');
}

/* 將一問一答排成統一格式 */
function chatExpTurn(n, stamp, q, a, think){
  const out = ['', '---', '', '### 第 ' + n + ' 輪' + (stamp ? '　·　' + stamp : ''), '',
               '**👤 用戶：**', '', String(q||'（冇內容）').trim(), '',
               '**🤖 AI：**', '', String(a||'（冇回覆）').trim(), ''];
  if(think && String(think.reason||'').trim()){
    let r = String(think.reason).trim();
    const LIM = 6000;
    let note = think.cut ? '（原文 ' + think.cut + ' 字，儲存時剪到 20000）' : '';
    if(r.length > LIM){ r = r.slice(0, LIM) + '\n…（下略）'; note = '（呢度只顯示頭 ' + LIM + ' 字）'; }
    out.push('<details>');
    out.push('<summary>🧠 AI 內部推理過程' + (think.model ? '　·　' + think.model : '') + note + '</summary>');
    out.push('', '```text', r, '```', '', '</details>', '');
  }
  return out.join('\n');
}

/* 由 Data Log 抽返訪客對話。
   log 入面條 text 係「👤 訪客對話記錄：\n我：…\n\nAI：…」，所以要拆返出嚟。 */
function guestChatsInRange(fromD, toD, who){
  const list = (state.ai && state.ai.log) || [];
  const owner = (who === 'owner');
  const out = [];
  for(const x of list){
    if(!x || !x.at) continue;
    /* ⚠️ logPush(type, text, extra) 係 Object.assign 將 extra 攤平喺記錄嘅頂層，
       所以係 x.kind／x.q／x.a，唔係 x.meta.kind。以前寫成 x.meta.* 嗰啲條件
       永遠都係 false，兩個後果：一，匯出被迫跌落「拆返條 text」嗰條路，而 text
       喺入 log 之前已經剪到 500 字，長嘅回覆匯出嚟就係斷尾；二，主人對話嘅
       排除條件失效，即係佢仲係會餵返做 AI context 同提煉規則。兩樣都由呢度起。
       x.meta 保留做後備，遷就將來真係改成有 meta 嘅寫法。 */
    const _kind = x.kind || (x.meta||{}).kind || '';
    /* 📖 聽故事嘅「開咗／聽咗／寫咗」唔係對話，一條都唔應該入呢兩份匯出。
       而家佢哋標嘅係 by:'kid'|'dad'（唔係 guest），所以本來就漏唔入嚟；
       呢句係第二道閂——將來有人手快標返個 guest:true 落去，
       呢份用嚟 refine persona 嘅嘢就會多咗一堆冇 q／a 嘅空行，
       而你要好耐之後先發現。交接檔 6.14 已經喺兩個方向各中過一次。 */
    if(x.type === 'story' && (_kind === 'open' || _kind === 'read' ||
                              _kind === 'gen'  || _kind === 'brief')) continue;
    /* 學習角嘅出入記錄同上面一樣：唔係對話，唔准入匯出。 */
    if(x.type === 'hub') continue;
    /* 📕 睇書嘅「入咗／睇咗幾耐」一樣：唔係對話。
       佢哋標嘅係 by:'kid'|'dad'（唔係 guest），所以本來就漏唔入嚟——
       呢句係第二道閂，將來有人手快標返個 guest:true 落去都攔得住（交接檔 6.14）。 */
    /* ⚠ 唔可以一刀剔走成個 book：入咗／睇咗唔係對話，但**問答係**。
       一刀剔走＝佢揭住本書同 AI 傾嘅嘢永遠唔會出現喺「👧 匯出訪客對話」，
       而嗰份嘢就係你攞去 refine persona 嗰份。 */
    if(x.type === 'book' && (x.kind || '') !== 'ask') continue;
    /* 📋 清單嘅開／睇／剔／解／刪一樣唔係對話。
       ⚠ 但佢哋標咗 guest:true（`logPush('list', …, {guest:isGuestNow()…})`），
         即係上面兩道閂攔唔到——2026-09-20 嗰份訪客匯出，178 行入面 82 行係呢啲，
         佔 46%，而嗰份嘢就係攞去 fine-tune persona 嗰份。交接檔 6.14 第三次中。
       ⚠ 唔可以一刀剔走成個 list：將來清單嗰邊如果有真對話（kind:'ask'），要留返。 */
    if(x.type === 'list' && (x.kind || '') !== 'ask') continue;
    const isOwnerChat = _kind === 'owner-chat' || /^🧑 主人對話記錄/.test(String(x.text||''));
    const isGuestChat = !isOwnerChat
                     && (_kind === 'guest-chat' || x.guest || (x.meta||{}).guest
                         || /^👤 訪客對話記錄/.test(String(x.text||'')));
    if(owner ? !isOwnerChat : !isGuestChat) continue;
    const d = fmtDate(new Date(x.at));          /* 本地日期，唔係 UTC */
    if(fromD && d < fromD) continue;
    if(toD   && d > toD)   continue;
    let q = '', a = '';
    const _q = x.q || (x.meta||{}).q, _a = x.a || (x.meta||{}).a;
    if(_q){ q = _q; a = _a || ''; }                    /* 全文喺呢度，唔係剪過嗰條 text */
    else{
      const t = String(x.text||'').replace(/^(?:👤 訪客|🧑 主人)對話記錄：\s*/,'');
      const i = t.indexOf('\nAI：');
      if(i >= 0){ q = t.slice(0, i).replace(/^我：/,''); a = t.slice(i + 4); }
      else { q = t; }
    }
    /* 聽故事嗰邊嘅對話一樣要匯出（唔可以有漏網），但要認得出係邊度嚟。
       淨係喺標題度加，唔郁佢原本問嗰句——嗰句係俾人分析佢點問嘢嘅。 */
    const _st = x.story || (x.meta||{}).story;
    out.push({id:x.id, at:x.at, date:d, story:_st || '',
              q:(_st ? '【📖 聽故事：' + _st + '】\n' : '') + q.trim(), a:a.trim()});
  }
  out.sort((p,q2)=> String(p.at).localeCompare(String(q2.at)));
  return out;
}

function buildGuestChatMd(rows, fromD, toD, tmap, who){
  const owner = (who === 'owner');
  const byDay = {};
  rows.forEach(r=>{ (byDay[r.date] = byDay[r.date] || []).push(r); });
  const days = Object.keys(byDay).sort();
  let md = chatExpHeader({
    title: owner ? '主人對話記錄（家長 × AI）' : '訪客對話記錄（小朋友 × AI）',
    mode:  owner ? '主人模式（家長）' : '訪客模式（小朋友）',
    range: (fromD||'最早') + ' 至 ' + (toD||'最新') + '　共 ' + days.length + ' 日',
    turns: rows.length,
    think: !!tmap
  });
  if(!rows.length){
    return md + '\n_呢個範圍入面冇任何' + (owner ? '主人' : '訪客') + '對話記錄。_\n';
  }
  days.forEach(function(d){
    md += '\n\n## 📅 ' + d + '（' + byDay[d].length + ' 輪）\n';
    byDay[d].forEach(function(r, i){
      md += chatExpTurn(i+1, fmtStamp(r.at).replace(d,'').trim(), r.q, r.a,
                        tmap ? tmap[r.id] : null);
    });
  });
  md += '\n\n---\n\n_檔案由「屋企行事曆」自動生成。_\n';
  return md;
}

function buildCurrentChatMd(){
  const h = chatHistory || [];
  const pairs = [];
  for(let i = 0; i < h.length; i++){
    if(h[i].role !== 'user') continue;
    const nxt = (h[i+1] && h[i+1].role === 'assistant') ? h[i+1] : null;
    pairs.push({at:h[i].at, q:h[i].content,
                a: nxt ? (nxt.error ? ('⚠ 出錯，冇覆到——' + nxt.error) : nxt.content) : '',
                think: nxt ? (nxt.think||'') : '',
                tries: nxt ? (nxt.tries||0) : 0,
                err: nxt ? !!nxt.error : false});
  }
  const guest = document.body.classList.contains('readonly');
  let md = chatExpHeader({
    title:'即時對話記錄（連推理過程）',
    mode: guest ? '訪客模式（小朋友）' : '主人模式（家長）',
    range:'呢一輪對話（由開咗個版面計起）',
    turns: pairs.length
  });
  if(!pairs.length) return md + '\n_呢個版面而家冇對話。_\n';
  pairs.forEach(function(p, i){
    md += chatExpTurn(i+1, p.at ? fmtStamp(p.at) : '', p.q, p.a);
    if(p.tries > 1) md += '\n> ⚠ 呢一轉試咗 ' + p.tries + ' 次先至' + (p.err ? '放棄' : '成功') + '。\n';
    if(p.think){
      md += '\n<details>\n<summary>🧠 AI 內部推理過程' + (p.err ? '（出錯嗰次）' : '') +
            '　·　' + (cfg().model||'') + '</summary>\n\n```text\n' +
            p.think.replace(/```/g, '`​``') + '\n```\n\n</details>\n';
    }
  });
  md += '\n\n---\n\n_檔案由「屋企行事曆」自動生成。_\n';
  return md;
}

/* ---------- 入口 ①：訪客對話（揀日子）---------- */
$('guestChatExport').onclick = async ()=>{
  /* 訪客對話係由 Data Log 抽返嚟，而 log 開機只載最近一頁：開呢個匯出
     視窗之前先攞齊全份，唔係舊過嗰頁嘅對話會走漏、日子點極都唔啱數 */
  if(currentUser && !LogCloud.allLoaded){
    setStatus('guestExpStatus','讀緊雲端 Data Log…');
    await LogCloud.fetchAll();
  }
  const today = fmtDate(new Date());
  if(!$('guestExpFrom').value) $('guestExpFrom').value = today;
  if(!$('guestExpTo').value)   $('guestExpTo').value   = today;
  setStatus('guestExpStatus','');
  show('guestExpModal');
  updateGuestExpCount();
};
async function updateGuestExpCount(){
  const _who = ($('guestExpWho') && $('guestExpWho').value) || 'guest';
  const rows = guestChatsInRange($('guestExpFrom').value, $('guestExpTo').value, _who);
  let tail = '';
  try{
    const c = await thinkCounts();
    if(!c.signed){
      tail = '　⚠ 未登入 Google，思考記錄淨係存喺呢部機（本機 ' + c.local + ' 段），iPad 嗰邊嘅攞唔到。';
    }else if(c.err){
      tail = '　⚠ 雲端存唔到思考記錄（' + short(c.err,60) + '）。多數係 Firebase 安全規則未開 ' +
             'diary_calendar_think 呢個節點。而家本機得 ' + c.local + ' 段。';
    }else{
      const tot = Math.max(c.cloud, c.local);
      tail = tot ? '　已記低 ' + tot + ' 段推理過程（雲端 ' + c.cloud + '／本機 ' + c.local + '，兩邊會夾埋）。'
                 : '　（暫時未有推理記錄——要用推理模型，而且唔好剔「關閉 AI 內部思考」。）';
    }
  }catch(e){}
  const _w = (_who === 'owner') ? '主人' : '訪客';
  setStatus('guestExpStatus', rows.length
    ? '呢個範圍搵到 ' + rows.length + ' 輪' + _w + '對話。' + tail
    : '呢個範圍冇' + _w + '對話記錄。（' + (_who === 'owner'
        ? '要喺「⚙ API 設定」開咗「主人傾偈都記入 Data Log」先會有。'
        : 'Charlotte 要喺訪客模式之下傾過偈先會有。') + '）', !rows.length);
}
$('guestExpWho').onchange = updateGuestExpCount;
$('guestExpFrom').onchange = updateGuestExpCount;
$('guestExpTo').onchange   = updateGuestExpCount;
document.querySelectorAll('[data-exp-quick]').forEach(function(b){
  b.onclick = ()=>{
    const k = b.getAttribute('data-exp-quick');
    const today = new Date();
    if(k === 'all'){ $('guestExpFrom').value = ''; $('guestExpTo').value = ''; }
    else if(k === 'today'){ $('guestExpFrom').value = fmtDate(today); $('guestExpTo').value = fmtDate(today); }
    else{
      const from = new Date(today.getTime() - (parseInt(k,10)-1)*86400000);
      $('guestExpFrom').value = fmtDate(from); $('guestExpTo').value = fmtDate(today);
    }
    updateGuestExpCount();
  };
});
$('guestExpCancel').onclick = ()=> hide('guestExpModal');
$('guestExpThinkClear').onclick = async ()=>{
  const c = await thinkCounts();
  const n = Math.max(c.local, c.cloud);
  if(!n){ setStatus('guestExpStatus','本身就冇思考記錄。'); return; }
  if(await confirmBox('確定清走思考記錄？（雲端 ' + c.cloud + ' 段、本機 ' + c.local + ' 段）\n' +
                      '雲端清咗，全部裝置一齊冇。對話記錄本身唔會受影響。')){
    await ThinkStore.clear();
    await ThinkCloud.clear();
    updateGuestExpCount();
  }
};
$('guestExpGo').onclick = async ()=>{
  const fromD = $('guestExpFrom').value, toD = $('guestExpTo').value;
  if(currentUser && !LogCloud.allLoaded) await LogCloud.fetchAll();   /* 保險：萬一頭先開視窗嗰下攞唔齊 */
  const who = ($('guestExpWho') && $('guestExpWho').value) || 'guest';
  const rows = guestChatsInRange(fromD, toD, who);
  if(!rows.length){ setStatus('guestExpStatus','冇嘢可以匯出。', true); return; }
  const tag = (fromD||'all') + (toD && toD !== fromD ? '_' + toD : '');
  const wantThink = !!($('guestExpThink') && $('guestExpThink').checked);
  let tmap = null;
  if(wantThink){
    setStatus('guestExpStatus','讀緊思考記錄…');
    tmap = await thinkMapMerged();
  }
  const r = await saveTextFile((who === 'owner' ? '主人對話_' : '訪客對話_') + tag.replace(/-/g,'') +
                               (wantThink?'_連推理':'') + '.md',
                               buildGuestChatMd(rows, fromD, toD, tmap, who));
  if(r === 'cancelled'){ setStatus('guestExpStatus','取消咗。'); return; }
  setStatus('guestExpStatus','✅ 匯出咗 ' + rows.length + ' 輪對話。');
  setTimeout(()=>hide('guestExpModal'), 900);
};

/* ---------- 入口 ②：主人版即時匯出 ---------- */
$('chatExport').onclick = async ()=>{
  if(!chatHistory.length){ $('chatHint').textContent = '而家冇對話可以匯出。'; return; }
  const stamp = fmtDate(new Date()).replace(/-/g,'') + '_' +
                String(new Date().getHours()).padStart(2,'0') +
                String(new Date().getMinutes()).padStart(2,'0');
  const r = await saveTextFile('對話記錄_' + stamp + '.md', buildCurrentChatMd());
  $('chatHint').textContent = (r === 'cancelled') ? '取消咗。'
    : (r === 'picked') ? '✅ 已經存好。' : '✅ 已經下載（睇下你部機嘅「下載」）。';
};

$('chatClear').addEventListener('click', ()=>{ imgClear(); imgOffReset(); imgLastUsed = false; renderChatImgs(); try{ renderImgStick(); }catch(e){} });
$('chatClear').onclick = async ()=>{
  if(!chatHistory.length) return;
  if(await confirmBox('確定要清走目前嘅對話？\n（對話本來就唔會儲存，清咗即冇咗。）')){
    ttsStop();
    chatHistory = [];
    renderChat();
    $('chatHint').textContent = '';
  }
};

/* 將傾到嘅偏好送去 General Rules 提煉 */
$('chatToRules').onclick = async ()=>{
  if(!chatHistory.length){ $('chatHint').textContent = '未有對話內容。'; return; }
  if(!cfgReady()){ setStatus('aiStatus','仲未設定 API。', true); show('aiSetModal'); return; }
  /* 將成輪對話以 feedback 形式記入 Data Log，再觸發 genRules */
  const convo = chatHistory.map(m=>'['+(m.role==='user'?'我':'AI')+'] '+m.content).join('\n');
  logPush('feedback', '由傾偈提煉偏好。對話內容：\n'+convo, {kind:'chat-to-rule'});
  save();
  setStatus('aiRuleStatus','AI 睇緊啱啱傾偈嘅內容，提煉緊規則…', false, true);
  switchTab('rule');
  try{
    await genRules(false);
    $('chatHint').textContent = '✅ 已經將偏好加落 General Rules。';
  }catch(err){
    setStatus('aiRuleStatus','提煉失敗：'+err.message, true);
  }
};

/* 將 AI 對上一次草擬送去排程 tab 做正式排程 */
$('chatToPlan').onclick = ()=>{
  if(!chatHistory.length){ $('chatHint').textContent = '未有對話內容。'; return; }
  /* 搵 AI 對上一次嘅訊息 */
  let lastAI = '';
  for(let i=chatHistory.length-1;i>=0;i--){
    if(chatHistory[i].role==='assistant'){ lastAI = chatHistory[i].content; break; }
  }
  if(!lastAI){ $('chatHint').textContent = 'AI 仲未覆過嘢。'; return; }
  /* 將整段對話 context 同最後草擬，送過去排程 tab */
  const convo = chatHistory.map(m=>'['+(m.role==='user'?'我':'AI')+'] '+m.content).join('\n');
  $('aiInput').value = '根據我哋啱啱傾嘅內容，幫我正式排落行事曆：\n\n' + lastAI;
  switchTab('ask');
  setStatus('aiStatus','已經將對話內容帶過嚟排程 tab。檢查下撳「送出」，AI 會將草擬轉做正式項目。');
  setTimeout(()=>{$('aiInput').focus();}, 60);
};

/* 語音輸入（共用） */
$('chatMic').onclick = ()=>{
  if(!SR){ alert('你個瀏覽器唔支援語音輸入。用 Chrome 開就得。'); return; }
  if(APP.getRec()){ APP.getRec().stop(); return; }
  try{
    const r = new SR(); APP.setRec(r);
    r.lang='zh-HK'; r.interimResults=true; r.continuous=false;
    const base = chatInput.value;
    r.onresult = e=>{
      let s='';
      for(let i=0;i<e.results.length;i++) s += e.results[i][0].transcript;
      chatInput.value = (base ? base+' ' : '') + s;
    };
    r.onerror = e=>{ $('chatHint').textContent = '語音出錯：'+e.error; };
    r.onend = ()=>{ APP.setRec(null); $('chatMic').classList.remove('micOn'); $('chatMic').textContent='🎤'; };
    r.start();
    $('chatMic').classList.add('micOn'); $('chatMic').textContent='⏹';
  }catch(e){ APP.setRec(null); alert('開唔到咪高峰：'+e.message); }
};

/* 切換到 chat tab 嗰陣 render 一次（直接掛入 hw-planner.js 嘅 switchTab） */
APP.onChatTab = function(){ renderChat(); setTimeout(()=>chatInput.focus(), 60); };

renderChat();



/* 登記相機／睇相／傾偈／待辦介面至 window.APP */
Object.assign(APP, {
  callVision: callVision, visCount: visCount, visCap: visCap, visTotal: visTotal,
  VIS_CAP_KEY: VIS_CAP_KEY, VIS_TR_CALLS: VIS_TR_CALLS, imgToTextOn: imgToTextOn,
  camQuota: camQuota, camState: camState, camFreezeMin: camFreezeMin, camDailyN: camDailyN,
  camUnlock: camUnlock, fmtLeftMin: fmtLeftMin, hwSlotNow: hwSlotNow, closeCam: closeCam,
  hasCamStream: function(){ return !!camStream; },
  getCamDigital: function(){ return camDigital; },
  getCamLastErr: function(){ return camLastErr; },
  nickGet: nickGet, nickSet: nickSet, nickClean: nickClean, lookupWeb: lookupWeb,
  guestThinkLine: guestThinkLine, syncChatTTSBtn: syncChatTTSBtn,
  renderChat: renderChat, renderChatTemplates: renderChatTemplates,
  renderTodo: renderTodo, trRender: trRender, hpOpen: hpOpen,
  _chatTodoReady: true
});
Object.assign(window, {
  closeCam: closeCam,
  renderChatTemplates: renderChatTemplates
});
})();

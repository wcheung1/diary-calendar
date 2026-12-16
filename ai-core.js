/* =========================================================================
   ai-core.js — AI 連線／JSON 容錯／串流／Data Log／Undo／設定／TTS 共用底層
   2026-12-16e 第三期分檔架構：修正關鍵字顏色編輯／刪除遇雲端同步回音變孤兒
   ========================================================================= */
(function(){
'use strict';
const APP = window.APP = window.APP || {};
function toast(m){ if(typeof window.toast === 'function') return window.toast(m); }
const isGuestNow = APP.isGuestNow || function(){ return document.body.classList.contains('readonly'); };


/* ---------- 0. 小工具 ---------- */
const $ = id => document.getElementById(id);
function nowISO(){ return new Date().toISOString(); }
/* Data Log 嘅時間戳係用 toISOString() 存嘅，即係 UTC。
   舊寫法直接 slice 條 ISO 字串出嚟顯示，等於用 UTC 顯示，喺香港會慢咗 8 個鐘。
   儲存照舊用 UTC（跨時區先至夾得返），淨係喺「顯示」嗰刻轉返做本機時區。 */
function fmtStamp(iso){
  const s = String(iso||'');
  if(!s) return '';
  const d = new Date(s);
  if(isNaN(d.getTime())) return s.slice(0,16).replace('T',' ');
  return fmtDate(d)+' '+fmtTime(d);
}
function m2t(m){ return pad(Math.floor(m/60))+':'+pad(m%60); }
function wdOf(ds){ const d=new Date(ds+'T00:00'); return WD[(d.getDay()+6)%7]; }
function short(s,n){ s=String(s==null?'':s); return s.length>n ? s.slice(0,n)+'…' : s; }
function clean(o){ Object.keys(o).forEach(k=>{ if(o[k]===undefined) delete o[k]; }); return o; }

/* ---------- 1. API 設定（只寫入本機 localStorage） ---------- */
const CFG_KEY = 'diarycal_ai_cfg_v1';
const PRESETS = {
  openai    :{name:'OpenAI（GPT）',                kind:'openai',    base:'https://api.openai.com/v1',                               model:'gpt-4o-mini'},
  glm       :{name:'GLM（智譜 z.ai，支援廣東話）',  kind:'openai',    base:'https://api.z.ai/api/coding/paas/v4',                     model:'glm-5.2'},
  deepseek  :{name:'DeepSeek（最平，中文好）',      kind:'openai',    base:'https://api.deepseek.com/v1',                             model:'deepseek-chat'},
  anthropic :{name:'Anthropic（Claude）',          kind:'anthropic', base:'https://api.anthropic.com',                               model:'claude-sonnet-5'},
  gemini    :{name:'Google Gemini',                kind:'openai',    base:'https://generativelanguage.googleapis.com/v1beta/openai', model:'gemini-2.5-flash'},
  openrouter:{name:'OpenRouter（一個 key 用晒多家）',kind:'openai',   base:'https://openrouter.ai/api/v1',                            model:'openai/gpt-4o-mini'},
  groq      :{name:'Groq（極快，有免費額）',         kind:'openai',    base:'https://api.groq.com/openai/v1',                          model:'llama-3.3-70b-versatile'},
  ollama    :{name:'本機 Ollama（免費、離線、唔使 key）',kind:'openai',base:'http://localhost:11434/v1',                              model:'qwen2.5:7b'},
  custom    :{name:'自訂（自己填晒）',               kind:'openai',    base:'',                                                        model:''}
};
function cfg(){ try{ return JSON.parse(localStorage.getItem(CFG_KEY)) || {}; }catch(e){ return {}; } }
function cfgSave(o){ try{ localStorage.setItem(CFG_KEY, JSON.stringify(o)); }catch(e){ alert('存唔到設定：'+e.message); } }
function isLocal(b){ return /localhost|127\.0\.0\.1/.test(b||''); }
function cfgReady(){ const c=cfg(); return !!(c.base && c.model && (c.apiKey || isLocal(c.base))); }

function endpoint(c){
  let b = String(c.base||'').trim().replace(/\/+$/,'');
  if(c.kind==='anthropic'){
    if(/\/v1\/messages$/.test(b)) return b;
    return b.replace(/\/v1$/,'') + '/v1/messages';
  }
  if(/\/chat\/completions$/.test(b)) return b;
  return b + '/chat/completions';
}

/* 上一次 callAI 攞到嘅內部推理（reasoning_content）。
   callAI 本身唔改 return 值——成三十個地方 call 佢，改簽名太傷。 */
let AI_LAST_REASON = '';
/* 舊寫法個 fetch 冇 AbortController：供應商繁忙吊住唔覆，個「諗緊…」
   會轉到天光，用戶亦冇得撳停。而家預設 90 秒 timeout，另外開返一個
   window.aiCancel() 俾 UI 隨時叫停。 */
let AI_CTRL = null;
/* 最近一次 call 嘅 usage。GLM 會喺 prompt_tokens_details.cached_tokens 話返
   你聽有幾多 token 命中咗 cache——冇呢個數字，你根本唔知 cache 有冇行緊。 */
let AI_LAST_USAGE = null;
let AI_LAST_MODEL = '';
function cacheNote(){
  const u = AI_LAST_USAGE; if(!u) return '';
  const cached = (u.prompt_tokens_details && u.prompt_tokens_details.cached_tokens) || 0;
  const pt = u.prompt_tokens || 0;
  if(!pt) return '';
  const n = function(x){ return String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
  /* 有錢計就用 costLine（連 output 同美金），冇就退返去講 cache。 */
  try{
    if(typeof window.costLine === 'function'){
      const line = window.costLine(u, AI_LAST_MODEL);
      if(line) return (cached ? '⚡ ' : '· ') + line;
    }
  }catch(e){}
  return cached
    ? '⚡ 送咗 ' + n(pt) + ' token，其中 ' + n(cached) + ' 個中咗 cache（唔使重新計）'
    : '· 送咗 ' + n(pt) + ' token，今次冇中 cache（第一次、或者隔咗太耐）';
}

/* 偵測「兜圈」：推理模型有時會卡死喺度，一路重複同一小段字
   （實際見過：「等下，等下，等下，等下…」出咗成千次），
   直到燒晒 max_tokens，content 一個字都出唔到。

   調高 max_tokens 係救唔到呢個情況嘅 —— 只會令佢兜耐啲、貴啲、等耐啲。
   唯一嘅解法係「一發現就即刻剪線」，然後叫佢唔好諗，直接答。

   兩把尺，中任何一把就算：
   ① 尾段係一小節字（2–24 個字）連續重複 ≥8 次、而且霸咗 ≥150 個字
   ② 尾 400 字入面得 12 種以下唔同嘅字（正常中文句子遠遠唔止） */
function isDegenerate(str){
  const tail = String(str||'').slice(-400);
  if(tail.length < 240) return false;
  for(let n = 2; n <= 24; n++){
    const unit = tail.slice(-n);
    if(!unit.trim()) continue;
    let k = 0, p = tail.length;
    while(p >= n && tail.slice(p-n, p) === unit){ k++; p -= n; }
    if(k >= 8 && k*n >= 150) return true;
  }
  const uniq = {};
  for(let i = 0; i < tail.length; i++) uniq[tail.charAt(i)] = 1;
  return Object.keys(uniq).length <= 12;
}

/* 讀 SSE 串流。OpenAI 相容格式：一行一句 "data: {…}"，最後一句係 "data: [DONE]"。
   onDelta({think:…}) = 內部思考嗰段；onDelta({text:…, all:…}) = 真正答案。
   仲有個 stall watchdog：45 秒收唔到新嘢就當佢死咗，唔會永遠吊住。 */
async function readAIStream(res, onDelta, ctrl){
  const reader = res.body.getReader();
  const dec = new TextDecoder('utf-8');
  let buf = '', out = '', reason = '', finish = '', usage = null, stall = null;
  let lastScan = 0;
  /* 每多 200 個字就掃一次。掃得太密浪費，太疏就已經燒咗好多 token。 */
  const scan = function(){
    const n = reason.length + out.length;
    if(n < 700 || n - lastScan < 200) return;
    lastScan = n;
    if(isDegenerate(reason) || isDegenerate(out)){
      try{ if(ctrl) ctrl.abort(); }catch(e){}
      const e = new Error('AI 卡咗喺度兜圈：佢喺內部思考度一路重複同一句嘢，'
        + '再等落去只會燒晒額度都答唔到。已經即刻剪線。');
      e.loop = true; e.retryable = true;
      e.sample = (isDegenerate(reason) ? reason : out).slice(-80);
      throw e;
    }
  };
  const arm = function(){
    if(stall) clearTimeout(stall);
    stall = setTimeout(function(){ try{ if(ctrl) ctrl.abort(); }catch(e){} }, 45000);
  };
  arm();
  try{
    for(;;){
      const r = await reader.read();
      if(r.done) break;
      arm();
      buf += dec.decode(r.value, {stream:true});
      let i;
      while((i = buf.indexOf('\n')) >= 0){
        const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i+1);
        if(!line || line.charAt(0) === ':') continue;
        if(line.slice(0,5) !== 'data:') continue;
        const pay = line.slice(5).trim();
        if(pay === '[DONE]') continue;
        let j; try{ j = JSON.parse(pay); }catch(e){ continue; }
        if(j.usage) usage = j.usage;
        const ch = (j.choices || [])[0];
        if(!ch) continue;
        if(ch.finish_reason) finish = ch.finish_reason;
        const d = ch.delta || ch.message || {};
        const rc = d.reasoning_content || d.reasoning || '';
        if(rc){ reason += rc; if(onDelta) try{ onDelta({think:rc}); }catch(e){} }
        let ct = d.content;
        if(Array.isArray(ct)) ct = ct.map(function(x){ return x.text || ''; }).join('');
        if(ct){ out += ct; if(onDelta) try{ onDelta({text:ct, all:out}); }catch(e){} }
        if(rc || ct) scan();
      }
    }
  } finally { if(stall) clearTimeout(stall); }
  return {out:out, reason:reason, finish:finish, usage:usage};
}
const AI_TIMEOUT_MS = 90000;
function aiCancel(){ try{ if(AI_CTRL) AI_CTRL.abort(); }catch(e){} }
/* 探測：分清「冇網」／「去唔到嗰個 host」／「去到但俾人擋」。
   ⚠ 用 mode:'no-cors'。噉樣個 request 唔會因為 CORS 而死——
     連得到就當數（回一個 opaque response），連唔到先算真係去唔到。
     即係話：no-cors 成功 ＋ 正常 fetch 失敗 ＝ 唔係網絡問題，係個 request 俾人擋。 */
async function probeOnce(u, ms){
  const c = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  const t = c ? setTimeout(function(){ try{ c.abort(); }catch(e){} }, ms || 4000) : null;
  try{
    const init = {method:'GET', mode:'no-cors', cache:'no-store'};
    if(c) init.signal = c.signal;
    await fetch(u, init);
    return true;
  }catch(e){ return false; }
  finally{ if(t) clearTimeout(t); }
}
/* 唔會觸發預檢嘅 POST：no-cors ＋ text/plain ＋ 冇自訂 header。
   ⚠ 一加 Authorization 或者 application/json 就會有預檢——嗰個正正就係
   我哋要繞開嚟做對照嘅嘢。 */
async function probePost(u, ms){
  const c = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  const t = c ? setTimeout(function(){ try{ c.abort(); }catch(e){} }, ms || 6000) : null;
  try{
    const init = {method:'POST', mode:'no-cors', cache:'no-store',
                  headers:{'Content-Type':'text/plain'}, body:'{}'};
    if(c) init.signal = c.signal;
    await fetch(u, init);
    return true;
  }catch(e){ return false; }
  finally{ if(t) clearTimeout(t); }
}
async function netProbe(apiUrl){
  let host = '';
  try{ host = new URL(apiUrl).origin; }catch(e){ return '① Base URL 唔係一條正常網址，睇下係咪打錯字。'; }
  /* 第一層：部機有冇網。用自己嗰個 origin，唔靠第三方網站。 */
  const mine = await probeOnce(location.origin + '/?netprobe=' + Date.now(), 4000);
  if(!mine){
    return '🔴 **部機而家上唔到網**（連自己個網站都攞唔到）。\n'
         + '　· 睇下 WiFi／行動數據仲通唔通\n'
         + '　· 飛行模式係咪開咗';
  }
  /* 第二層：去唔去到嗰個 host。 */
  const reach = await probeOnce(host + '/', 5000);
  if(!reach){
    return '🔴 **有網，但去唔到 ' + host + '**。\n'
         + '同一部機兩個 browser 都係噉，就一定唔係 browser 問題，係部機／個網絡層面擋住：\n'
         + '　· 換另一個網絡試（WiFi ⇄ 行動數據）——最快分到係咪個網絡問題\n'
         + '　· Android：設定 → 網絡與互聯網 → 私人 DNS，暫時揀「關閉」\n'
         + '　· 有冇裝 VPN／廣告攔截 app（AdGuard、Blokada 之類）\n'
         + '　· 直接喺個 browser 打 ' + host + ' 睇下開唔開到——開唔到就實錘咗係網絡';
  }
  /* 第三層：個 host 通，但呢條**路徑**通唔通？
     閘門式攔截（例如某個 plan 唔准某條 path）可以只擋一條路徑，個根照樣開。 */
  const okPath = await probeOnce(apiUrl, 5000);
  if(!okPath){
    return '🔴 **' + host + ' 通，但呢條路徑去唔到。**\n'
         + '　· Base URL 尾巴打錯？逐個字對一次\n'
         + '　· 個閘門擋咗呢條 path（唔係擋成個網站）';
  }
  /* 第四層：分開「個 POST 去唔到」同「CORS 預檢俾人擋」。
     ⚠ 呢兩樣喺 JS 度**一模一樣**都係 Failed to fetch，但成因同解法完全唔同。
     用 no-cors ＋ text/plain 嘅 POST：呢種係「簡單請求」，唔會觸發預檢。
     佢過到而正常個 POST 過唔到 ＝ 死喺預檢，即係伺服器嗰邊嘅 CORS 設定，唔係你部機。 */
  const okPost = await probePost(apiUrl, 6000);
  if(okPost){
    return '🟠 **個 POST 本身去到，死喺 CORS 預檢。**\n'
         + '即係話：唔係你部機、唔係個 browser、唔係條網絡。係**伺服器嗰邊冇俾呢個網頁嘅來源用**。\n'
         + '　· 而家呢一版嘅來源係 ' + location.origin + '\n'
         + '　· 同一條 key 喺電腦得、手機唔得，就試下同一時間喺電腦再試一次——\n'
         + '　　兩邊一齊死 ＝ 伺服器改咗設定；電腦仲得 ＝ 兩邊嘅網絡去咗唔同節點\n'
         + '　· 試下將 Base URL 入面 /coding/ 嗰段拎走（唔同 plan 用唔同 endpoint，\n'
         + '　　有啲 endpoint 唔容許瀏覽器直接呼叫）\n'
         + '　· 呢一層同 API Key 冇關——key 錯會回 401，係有回應嘅\n'
         + '\n長遠解法：起一個自己嘅中轉（Cloudflare Worker），Base URL 指去佢。\n'
         + '順帶會將張 API key 由呢部機搬走。';
  }
  return '🟠 **去到 ' + host + '，但個 POST 過唔到**（唔係 DNS 問題）。\n'
       + '　· Brave：撳網址列旁邊個獅子頭，將 Shields 熄咗再試\n'
       + '　· Chrome：有冇裝廣告攔截／私隱擴充功能\n'
       + '　· 有啲網絡淨係擋非 GET 嘅請求，換個網絡再試\n'
       + '　· 呢一層同 API Key 冇關——key 錯會回 401，係有回應嘅';
}
/* ---------- 「熄思考」唔係個個 model 都准 ----------
   GLM-5.3 起（連 5.3-flash）思考冇得熄：送 thinking:{type:'disabled'} 會 400
   （code 1210：「This model always engages in thinking and cannot be disabled; please use low, high, or max」）。
   Z.ai 講明「熄思考」嘅替代寫法係 thinking:{type:'enabled'} ＋ reasoning_effort:'low'。
   ⚠ 唔可以乾脆唔送：完全冇思考參數＝照最貴嘅 max 計錢，仲慢。
   ⚠ 叫嗰個 max_tokens 係當佢「唔思考」計嘅；而家佢會思考少少，要加位，唔係答案未出就爆額。
   AI_NOOFF：撞過 1210 嘅 model 記低（將來新 model 名唔喺規則入面，都識自己轉）。
   2026-09-24：William 撳「🔎 試下睇圖」撞正。 */
const AI_NOOFF = new Set();
function aiNoOff(model){
  const m = String(model || '');
  return /glm-5\.(?:[3-9]|\d{2,})|glm-[6-9]/i.test(m) || AI_NOOFF.has(m);
}
function aiThinkOff(body){
  if(aiNoOff(body.model)){
    body.thinking = {type:'enabled'};
    body.reasoning_effort = 'low';
    delete body.enable_thinking;
    body.max_tokens = (body.max_tokens || 4000) + 2048;
    return 'low';
  }
  body.thinking = {type:'disabled'};
  body.enable_thinking = false;
  return 'off';
}
async function callAI(messages, opt){
  AI_LAST_REASON = '';
  opt = opt || {};
  let c = cfg();
  if(!c.base || !c.model) throw new Error('仲未設定 API。撳一下右上角「⚙ API 設定」，填返 Base URL、Model 同 API Key。');
  /* 睇相可以行另一條線：copy 一份 config 出嚟改，唔好郁到用戶存住嗰份 */
  if(opt.base || opt.apiKey){
    c = Object.assign({}, c);
    if(opt.base)   c.base   = opt.base;
    if(opt.apiKey) c.apiKey = opt.apiKey;
  }
  const url = endpoint(c);
  let headers, body, prefilled = false;
  if(c.kind==='anthropic'){
    headers = {
      'content-type':'application/json',
      'x-api-key': c.apiKey||'',
      'anthropic-version':'2023-06-01',
      'anthropic-dangerous-direct-browser-access':'true'
    };
    const sys = messages.filter(m=>m.role==='system').map(m=>m.content).join('\n\n');
    const conv = messages.filter(m=>m.role!=='system').map(m=>({role:m.role, content:m.content}));
    /* Claude 冇 response_format。改用「prefill」：預先幫佢寫低一個 '{'，
       佢就冇得再寫開場白／思考，一定要由 JSON 內容開始續落去。 */
    if(opt.json){ conv.push({role:'assistant', content:'{'}); prefilled = true; }
    body = {
      model:(opt.model||c.model), max_tokens:opt.max||4000,
      temperature: opt.temp==null ? 0.2 : opt.temp,
      system: sys,
      messages: conv
    };
    /* Anthropic 格式要明文要求先會回 thinking block。開咗之後 temperature 一定要係 1，
       呢個係 API 嘅硬規矩。唔想要就喺設定度剔「關閉 AI 內部思考」。 */
    const wantThink = !(c.noThink || opt.noThink) && !opt.json &&
                      /glm|deepseek-r|sonnet|opus|haiku|thinking/i.test(c.model||'');
    if(wantThink){
      const budget = Math.max(1024, Math.min(8000, (opt.max||4000) - 1024));
      if(budget >= 1024){
        body.thinking = {type:'enabled', budget_tokens:budget};
        body.temperature = 1;
      }
    }
  } else {
    headers = {'content-type':'application/json'};
    if(c.apiKey) headers['Authorization'] = 'Bearer ' + c.apiKey;
    /* GLM 5.2 / DeepSeek-R1 / o1 等推理模型會先消耗大量 token 做內部推理，需要更大 max_tokens */
    const isReasoning = /glm-5|glm-4\.6|deepseek-r|o1|o3-|qwen3|reasoning|qwq/i.test(c.model||'');
    const defMax = isReasoning ? 8000 : 4000;
    body = {model:(opt.model||c.model), temperature: opt.temp==null?0.2:opt.temp, max_tokens:opt.max||defMax, messages:messages};
    if(opt.json && c.jsonMode) body.response_format = {type:'json_object'};
    /* 關閉推理模型嘅「內部思考」。唔識呢兩個欄位嘅供應商會直接無視，唔會出事。
       開咗嘅話，GLM 5.2 / Qwen3 就唔會將 max_tokens 燒晒喺 reasoning 度、答案未出就爆額。 */
    if(c.noThink || opt.noThink){ aiThinkOff(body); }   /* GLM-5.3 起冇得熄，改做 low（見 aiThinkOff） */
    /* 舊寫法淨係識「關」，從來冇「開」。但好多線路（例如 GLM coding plan）預設
       係唔思考嘅，唔明文叫佢開，就永遠攞唔到 reasoning_content。唔識呢兩個欄位
       嘅供應商會直接無視，唔會出事。 */
    else if(isReasoning){ body.thinking = {type:'enabled'}; body.enable_thinking = true; }
    /* 思考深淺：爹哋喺 ⚙ 揀。淨係「有思考」嗰陣送；熄思考嗰條路（aiThinkOff）自己揀 low。
       ⚠ 留空＝唔送（同以前一樣）：有啲供應商唔識呢個欄位、或者唔收 max，會 400，唔好硬塞。 */
    if(!(c.noThink || opt.noThink) && /^(low|high|max)$/.test(String(c.effort || ''))) body.reasoning_effort = c.effort;
    /* 串流：有 onDelta 就開，JSON 模式一樣開。
       ⚠️ 舊寫法係「JSON 就唔准串流」，理由係「逐粒字收返嚟冇好處」。
       但呢個理由淨係啱內容嗰半——推理嗰半（reasoning_content）先係人想睇嘅嘢，
       而且唔串流嘅話成個生成過程都要塞晒喺 fetch 嗰一下，
       90 秒 timeout 就會斬到一個諗緊嘢嘅 model。
       串流唔會改到內容：readAIStream() 照樣砌返成段 out 出嚟先 return。 */
    /* 重複懲罰：兜圈嗰陣重試會用。0 就唔好放呢個欄位，等預設行為完全唔變。 */
    if(opt.freqPen){ body.frequency_penalty = opt.freqPen; body.presence_penalty = Math.min(0.4, opt.freqPen); }
    if(opt.onDelta){
      body.stream = true;
      body.stream_options = {include_usage:true};   /* 唔識呢個欄位嘅供應商會無視 */
    }
  }
  let res;
  const _ctrl = (typeof AbortController!=='undefined') ? new AbortController() : null;
  /* 串流嗰陣個 timeout 只係守「接唔接到線」：headers 一到就 clearTimeout，
     之後幾耐都由佢諗，睇門口嘅係 readAIStream() 入面嗰個 45 秒 stall watchdog
     （真係一粒字都唔嚟先算死咗）。唔串流嗰陣就唔同：好多供應商要成段生成完
     先出 headers，所以個 90 秒實質上係喺度限住佢可以諗幾耐——呢個先係要放寬嗰個。 */
  const _ms = opt.timeout || (body.stream ? AI_TIMEOUT_MS : (opt.longThink ? 0 : AI_TIMEOUT_MS));
  let _timedOut = false;
  const _timer = (_ctrl && _ms > 0) ? setTimeout(function(){ _timedOut = true; try{ _ctrl.abort(); }catch(e){} }, _ms) : null;
  AI_CTRL = _ctrl;
  try{
    const _init = {method:'POST', headers:headers, body:JSON.stringify(body)};
    if(_ctrl) _init.signal = _ctrl.signal;
    res = await fetch(url, _init);
    if(_timer) clearTimeout(_timer);
  }catch(err){
    if(_timer) clearTimeout(_timer);
    if(err && err.name === 'AbortError'){
      const e2 = new Error(_timedOut
        ? ('等咗 ' + Math.round(_ms/1000) + ' 秒都仲未有回應，暫時當佢唔覆。'
           + '\n多數係供應商繁忙（GLM 免費線最常見）。再試多次，或者喺「⚙ API 設定」轉個型號。')
        : '你撳咗停。');
      e2.busy = _timedOut; e2.aborted = true;
      throw e2;
    }
    const viaFile = /^file:/i.test(location.protocol);
    /* ⚠ 'Failed to fetch' 係瀏覽器喺**收到任何 HTTP 回應之前**就死咗嘅通用訊息。
       佢可以係三件完全唔同嘅事：冇網／去唔到嗰個 host／去到但個 request 俾人擋。
       三者嘅處理方法完全唔同，所以列三條「常見原因」等於冇講。探測一次先。 */
    const why = await netProbe(url);
    throw new Error('連唔到個 API：' + url + '\n\n' + why +
      (viaFile ? '\n\n⓪ 你用 file:// 開網頁，部分瀏覽器會拒絕。改用 GitHub Pages 或 http://localhost 開就冇問題。' : '') +
      '\n\n技術訊息：' + err.message);
  }
  const isStream = !!body.stream;
  /* 串流成功嗰陣唔可以行 res.text()（會等到成個 stream 完），
     所以要分開：出錯先讀 text 攞返個錯誤訊息。 */
  const txt = (res.ok && isStream) ? '' : await res.text();
  if(!res.ok){
    let msg = txt;
    try{ const j=JSON.parse(txt); msg=(j.error&&(j.error.message||j.error.type))||txt; }catch(e){}
    const hint = (res.status===401||res.status===403) ? '（多數係 API Key 打錯、或者未儲值／未開通）'
               : res.status===404 ? '（多數係 Base URL 或者 Model 個名錯咗）'
               : res.status===429 ? '（叫得太密、額度用完、或者你個訂閱套餐冇開放呢個型號——睇下面原文）'
               : res.status>=500 ? '（供應商伺服器出事，等陣再試）' : '';
    const apiErr = new Error('API 回報錯誤 ' + res.status + ' ' + hint + '\n' + short(msg,400));
    apiErr.status = res.status;
    apiErr.raw = String(msg||'');
    /* 「访问量过大 / rate limit / busy」＝ 等陣再試就得；
       「权限 / not open / permission」＝ 幾多次都唔會得，唔好嘥時間重試。 */
    apiErr.busy = (res.status===429 || res.status>=500) &&
                  !/权限|權限|not open|permission|unauthor/i.test(String(msg||''));
    /* 1210：呢個 model 唔准熄思考。記低佢，改用 low 即刻再試**一次**（_noOffRetry 擋住唔好兜圈）。 */
    if(res.status === 400 && /cannot be disabled|always engages in thinking/i.test(String(msg||'')) &&
       body && body.thinking && body.thinking.type === 'disabled' && !opt._noOffRetry){
      AI_NOOFF.add(String(body.model || ''));
      return callAI(messages, Object.assign({}, opt, {_noOffRetry:true}));
    }
    throw apiErr;
  }
  let data = null, sm = null;
  if(isStream){
    try{ sm = await readAIStream(res, opt.onDelta, _ctrl); }
    catch(err){
      if(err && err.loop) throw err;          /* 兜圈：原封不動掟返出去，外面要靠 .loop 分辨 */
      if(err && err.name === 'AbortError'){
        const e2 = new Error(_timedOut ? '等咗太耐都冇回應。' : '串流中途斷咗（或者你撳咗停）。');
        e2.busy = true; e2.aborted = true; throw e2;
      }
      throw new Error('讀串流出錯：' + (err.message || err));
    }
  }else{
    try{ data = JSON.parse(txt); }catch(e){ throw new Error('讀唔明 AI 嘅回覆：' + short(txt,200)); }
  }
  try{
    AI_LAST_USAGE = (sm && sm.usage) || (data && data.usage) || null;
    AI_LAST_MODEL = String(body.model || '');
    if(AI_LAST_USAGE && typeof window.costRecord === 'function') window.costRecord(AI_LAST_MODEL, AI_LAST_USAGE);
  }catch(e){}
  let out = '', reason = '', finish = '';
  if(sm){
    out = sm.out; reason = sm.reason; finish = sm.finish;
    /* 10-22b：串流收唔到任何一粒字又冇 finish＝呢條線（或者中轉）唔識串流，成段 JSON 冇 data: 行。 */
    if(!out && !reason && !finish && !sm.usage){
      const e = new Error('呢條線收唔到串流（一粒字都冇）。'); e.noStream = true; throw e;
    }
  }else if(c.kind==='anthropic'){
    out = (data.content||[]).filter(b=>b && b.type==='text').map(b=>b.text).join('\n');
    reason = (data.content||[]).filter(b=>b && (b.type==='thinking'||b.type==='redacted_thinking')).map(b=>b.thinking||'').join('\n');
    finish = data.stop_reason || '';
    if(prefilled) out = '{' + out;          /* 補返我哋 prefill 嗰個 '{' */
    if(finish==='max_tokens') finish = 'length';
  } else {
    const ch = (data.choices||[])[0];
    const msg = ch && ch.message;
    const mc = msg && msg.content;
    finish = (ch && ch.finish_reason) || '';
    out = Array.isArray(mc) ? mc.map(x=>x.text||'').join('') : (mc||'');
    reason = String((msg && (msg.reasoning_content || msg.reasoning)) || '');
  }
  const _sp = splitThink(out);
  out = _sp.text;
  if(!reason && _sp.think) reason = _sp.think;   /* 冇 reasoning_content 就用 inline 嗰段 */
  try{ AI_LAST_REASON = String(reason||''); }catch(e){}
  /* 冇串流（例如 Claude 線、或者供應商唔支援）就剪唔到線，但起碼要講返真正死因，
     唔好報成「JSON 格式錯」。有串流嗰陣 readAIStream() 已經即場剪咗。 */
  if(!String(out||'').trim() && reason && isDegenerate(reason)){
    const e = new Error('AI 卡咗喺度兜圈：內部思考一路重複同一句嘢，燒晒額度都冇答案出。');
    e.loop = true; e.retryable = true; e.sample = reason.slice(-80);
    throw e;
  }

  /* ── 修正 ①：爆 token 一定要報，唔可以因為有 reasoning_content 就靜雞雞當佢係答案 ──
     舊寫法係「out 空咗先 check finish_reason」，但推理模型多數會俾到一段 reasoning，
     結果條 check 永遠唔會行到，然後就將「思考過程」當成 JSON 交去 grabJSON，
     於是出紅字：「AI 覆嘅 JSON 有錯，讀唔到」。 */
  if(finish==='length'){
    /* 要 JSON 嗰啲，斷咗尾即係死症 → 掟返出去等外面自動重試（加大 token）。
       傾偈嗰啲純文字回覆，有幾多睇幾多，補返一句提示就得，唔使成段掟走。 */
    if(opt.json || !String(out||'').trim()){
      const e = new Error('AI 未講完就爆咗 token 上限（finish_reason=length）。'
        + (reason ? '佢用咗大約 ' + reason.length + ' 個字喺「內部思考」度。' : '')
        + '\n解決：喺「⚙ API 設定」剔「關閉 AI 內部思考」，或者叫佢分幾次、每次排少啲項目。');
      e.retryable = true; e.raw = out || reason;
      throw e;
    }
    out = String(out) + '\n\n（⚠ 講到呢度就爆咗 token 上限，未講完。可以打「接住講落去」叫佢繼續。）';
  }

  /* ── 修正 ②：reasoning_content 唔可以當答案交去解 JSON ──
     要 JSON 嗰陣，最多只可以喺思考段落入面「撈返」一個完整嘅 JSON object 出嚟；
     撈唔到就要照直講係「淨係出咗思考過程」，唔好扮成 JSON 格式錯。 */
  out = String(out||'').trim();
  if(!out && reason){
    if(opt.json){
      const sp = (jsonSpans(stripFences(reason))||[]).filter(x=>x.complete);
      if(sp.length){ out = sp[sp.length-1].text; }
      else {
        const e = new Error('AI 淨係輸出咗「思考過程」，冇正式答案（content 係空嘅，得 reasoning_content）。'
          + '\n多數係推理模型 + 嚴格 JSON 模式撞咗。解決：喺「⚙ API 設定」剔「關閉 AI 內部思考」。');
        e.retryable = true; e.raw = reason;
        throw e;
      }
    } else {
      out = stripThink(reason).trim();
    }
  }
  if(!out) throw new Error('AI 冇覆到內容。原始回覆：' + short(txt,200));
  return out;
}

/* =========================================================
   JSON 容錯讀取
   對付：① 推理模型嘅 <think> 段落 ② ``` 圍欄 ③ 開場白
        ④ 爆 token 截斷咗嘅半截 JSON ⑤ 全形引號／冒號 ⑥ 尾逗號
========================================================= */
function jsonErr(msg){ const e = new Error(msg); e.jsonFail = true; return e; }

/* 攞走 <think>…</think>；如果得開頭冇結尾，即係成段都係思考，全部唔要 */
/* 有啲供應商（包括部分 GLM 線路）唔用 reasoning_content，而係直接將思考
   包喺 <think> 塞返落 content 度。舊寫法 stripThink 剷完就算，段思考就人間蒸發。
   splitThink 剷之餘同時撈返出嚟，等 callAI 可以當佢係 reasoning 收好。 */
function splitThink(s){
  s = String(s||'');
  const got = [];
  const re = /<think>([\s\S]*?)<\/think>|<thinking>([\s\S]*?)<\/thinking>|◁think▷([\s\S]*?)◁\/think▷/gi;
  let m; while((m = re.exec(s))) got.push(m[1] || m[2] || m[3] || '');
  /* 開咗 tag 但冇收尾（爆 token 嗰陣好常見）：由開 tag 嗰度之後全部當思考 */
  const i = s.replace(re,'').search(/<think>|<thinking>|◁think▷/i);
  const cleaned = stripThink(s);
  if(i >= 0){
    const tail = s.slice(s.search(/<think>|<thinking>|◁think▷/i));
    if(tail && got.indexOf(tail) < 0) got.push(tail.replace(/^<[^>]*>/,''));
  }
  return {text: cleaned, think: got.join('\n\n').trim()};
}
function stripThink(s){
  s = String(s||'');
  s = s.replace(/<think>[\s\S]*?<\/think>/gi,'')
       .replace(/<thinking>[\s\S]*?<\/thinking>/gi,'')
       .replace(/◁think▷[\s\S]*?◁\/think▷/gi,'');
  const i = s.search(/<think>|<thinking>|◁think▷/i);
  if(i>=0) s = s.slice(0,i);
  return s.trim();
}

/* 攞走 markdown 圍欄 */
function stripFences(s){
  s = String(s||'');
  s = s.replace(/```[a-zA-Z]*\s*([\s\S]*?)```/g,'$1');
  s = s.replace(/```[a-zA-Z]*\s*/g,'').replace(/```/g,'');
  return s.trim();
}

/* 掃描平衡括號，攞返所有頂層 { … }。識得跳過字串同 backslash escape，
   所以就算 reply 入面有「{」呢個字都唔會拆錯。 */
function jsonSpans(s){
  s = String(s||'');
  const out=[]; let start=-1, depth=0, inStr=false, esc=false, stack=[];
  for(let i=0;i<s.length;i++){
    const ch = s[i];
    if(depth===0){
      if(ch==='{'){ start=i; depth=1; stack=['{']; }
      continue;
    }
    if(inStr){
      if(esc){ esc=false; continue; }
      if(ch==='\\'){ esc=true; continue; }
      if(ch==='"'){ inStr=false; }
      continue;
    }
    if(ch==='"'){ inStr=true; continue; }
    if(ch==='{'||ch==='['){ depth++; stack.push(ch); continue; }
    if(ch==='}'||ch===']'){
      depth--; stack.pop();
      if(depth===0){ out.push({text:s.slice(start,i+1), complete:true}); start=-1; }
      continue;
    }
  }
  if(start>=0) out.push({text:s.slice(start), complete:false, inStr:inStr, stack:stack.slice()});
  return out;
}

/* 補救俾人截斷咗嘅 JSON：閂返未閂嘅引號同括號，剷走尾巴嗰個寫到一半嘅欄位 */
function repairJSON(sp){
  let s = sp.text;
  if(sp.inStr) s += '"';
  s = s.replace(/,\s*"[^"]*"\s*:?\s*$/,'');   /* 尾巴：, "key": （未寫完） */
  s = s.replace(/[,:]\s*$/,'');
  const close = {'{':'}','[':']'};
  for(let i=(sp.stack||[]).length-1;i>=0;i--) s += (close[sp.stack[i]]||'');
  return s;
}

/* 逐層放寬去 parse */
function tolerantParse(s){
  const fixes = [
    function(x){ return x; },
    function(x){ return x.replace(/,(\s*[}\]])/g,'$1'); },                    /* 尾逗號 */
    function(x){ return x.replace(/[\u201c\u201d\u201e]/g,'"'); },            /* 全形雙引號 */
    function(x){ return x.replace(/"\s*\uff1a/g,'":').replace(/\uff0c(\s*")/g,',$1'); }, /* 全形冒號／逗號 */
    function(x){ return x.replace(/\/\/[^\n]*/g,'').replace(/\/\*[\s\S]*?\*\//g,''); } /* 註解 */
  ];
  let cur = String(s);
  for(let i=0;i<fixes.length;i++){
    cur = fixes[i](cur);
    try{ return JSON.parse(cur); }catch(e){}
  }
  return null;
}

function grabJSON(txt, want){
  const s = stripFences(stripThink(txt));
  const spans = jsonSpans(s);
  if(!spans.length) throw jsonErr('AI 冇跟格式覆 JSON（成段字都搵唔到一對 { }）。佢覆咗：\n' + short(s,300));
  const keys = want || ['reply','items'];
  const got = [];
  spans.forEach(function(sp){
    const o = sp.complete ? tolerantParse(sp.text) : tolerantParse(repairJSON(sp));
    if(o && typeof o==='object' && !Array.isArray(o)) got.push({o:o, complete:!!sp.complete});
  });
  if(!got.length) throw jsonErr('AI 覆嘅 JSON 有錯，讀唔到（修唔返，多數係中途爆咗 token）。佢覆咗：\n' + short(s,300));
  /* 揀最似樣嗰個：有齊我哋要嘅 key 為先，然後先至係完整嗰個 */
  const hit = got.filter(function(g){ return keys.some(function(k){ return k in g.o; }); });
  const pool = hit.length ? hit : got;
  return (pool.filter(function(g){ return g.complete; })[0] || pool[0]).o;
}

/* =========================================================
   要 JSON 嘅呼叫：自動修補 + 最多試三次
   第 1 次：照設定 → 第 2 次：加句「淨係出 JSON」+ 加大 token + temp 0
   第 3 次：熄咗 response_format（部分供應商開咗反而衰）再試
========================================================= */
async function callAIJSON(messages, opt){
  opt = opt || {};
  /* Token 上限同傾偈用返同一把尺：傾偈係 cfg().maxTok || CHAT_MAX_DEFAULT。
     舊寫法 cfg().maxTok 冇填就得 12000，即係排程比傾偈細成一大截，
     而排程要出嘅係一大嚿 JSON，最易就係喺度爆額。
     個 12000 底線留返：JSON 收唔到尾就成次白做，寧願俾多啲。 */
  const base = Math.max(opt.max || 12000, cfg().maxTok || CHAT_MAX_DEFAULT);
  /* 第一次照你嘅設定行（想留住內部思考就留得住）；一旦讀唔到 JSON，
     後面兩次先夾硬熄咗思考——「推理模型＋嚴格 JSON」係最常爆額嘅組合。 */
  const plans = [
    {json:true,  max:base,      temp:opt.temp, noThink:false, note:''},
    {json:true,  max:base+4000, temp:0, noThink:true, note:'⚠ 你頭先個回覆讀唔到。今次請「淨係」輸出一個完整嘅 JSON object：唔准開場白、唔准解釋、唔准 ``` 圍欄、唔准輸出思考過程。內容寫精簡啲，確保 JSON 收得到尾。'},
    {json:false, max:base+8000, temp:0, noThink:true, note:'⚠ 最後一次：由「{」開始、以「}」完結，中間淨係得 JSON，其他字一律唔好出。'}
  ];
  let lastErr = null, lastRaw = '';
  for(let i=0;i<plans.length;i++){
    const p = plans[i];
    let msgs = messages;
    if(p.note){
      msgs = messages.slice();
      const k = msgs.length-1;
      msgs[k] = {role:msgs[k].role, content: msgs[k].content + '\n\n' + p.note
                 + (lastRaw ? '\n\n【你頭先覆咗（節錄，唔好照抄）】\n' + short(lastRaw,800) : '')};
    }
    try{
      if(typeof opt.onDelta === 'function' && opt.onDelta.reset) opt.onDelta.reset(p.note ? '再試多次…' : '');
      const raw = await callAI(msgs, {json:p.json, temp:(p.temp==null?opt.temp:p.temp), max:p.max,
                                      noThink:p.noThink, onDelta:opt.onDelta, longThink:opt.longThink});
      lastRaw = raw;
      return {json:grabJSON(raw, opt.want), attempt:i+1, raw:raw};
    }catch(err){
      lastErr = err;
      if(err.raw) lastRaw = err.raw;
      /* API key 錯、網絡斷、429 呢啲重試都冇用，即刻掟返出去 */
      if(!(err.jsonFail || err.retryable)) throw err;
      if(cfg().autoFix === false) throw err;
      if(i < plans.length-1 && typeof opt.onRetry === 'function') opt.onRetry(i+2, err);
    }
  }
  throw lastErr;
}

/* ---------- 2. Data Log ---------- */
const TYPE_NAME = {request:'我講嘅嘢', plan:'AI 嘅安排', correction:'我嘅糾正', feedback:'我教佢', rule:'規則更新', story:'📖 聽故事', list:'📋 清單', kidplan:'🧒 佢自己排嘅格', help:'❓ 問點樣用', hub:'📚 學習角'};

/* ===== 兩個上限 =====
   原本 300／2000 係硬上限，超咗就 slice() 靜靜雞剷走最舊嗰啲，用戶完全冇提示。
   而家：拉高上限，同埋夠九成滿就出一次 toast（每個 session 每種只嘈一次，唔會煩）。 */
const LOG_MAX     = 4000;   /* Data Log 條數上限（而家只係「雲端修剪門檻」）。
   由 1000 拉高到 4000：log 搬咗去獨立儲存（LogCloud）之後，佢嘅大細唔會
   再拖慢每次 save()；4000 條大約 2.7MB 雲端空間（免費額 1GB，好鬆動），
   照而家日均約 49 條計夠用兩個幾月，唔使咁快剷走人哋嘅「還原」資料。 */
const ARCHIVE_MAX = 6000;   /* 歸檔事件條數 */
const _capWarned = {};
function warnCap(kind, msg){
  if(_capWarned[kind]) return;
  _capWarned[kind] = 1;
  try{ toast(msg); }catch(e){ try{ console.warn(msg); }catch(e2){} }
}

function ensureAI(){
  if(!state.ai || typeof state.ai !== 'object') state.ai = {};
  if(!Array.isArray(state.ai.log)) state.ai.log = [];
  if(typeof state.ai.rules !== 'string') state.ai.rules = '';
  if(typeof state.ai.rulesAt !== 'string') state.ai.rulesAt = '';
  if(typeof state.ai.sinceRule !== 'number') state.ai.sinceRule = 0;
  return state.ai;
}

function logPush(type, text, extra){
  ensureAI();
  const e = clean(Object.assign({id:uid(), at:nowISO(), type:type, text:String(text||'')}, extra||{}));
  state.ai.log.push(e);
  /* 逐條即時上雲（fire-and-forget，同 saveThink 一套作風：寫唔到就算數，
     絕對唔阻礙傾偈）。以前呢條記錄要坐低等下一次 save() 陪成份 state
     上去；而家佢自己幾百 byte 自己搞掂。 */
  LogCloud.put(e);
  if(LogCloud.total != null) LogCloud.total++;   /* 開機點嗰個人頭數跟住行 */
  if(type==='correction' || type==='feedback') state.ai.sinceRule = (state.ai.sinceRule||0) + 1;
  /* 上限而家係「雲端總數」嘅事：真正修剪喺開機點完人頭先做（LogCloud.trimTo），
     呢度只負責出聲提醒。點解要提示：俾人剷走嘅唔淨止係一行字，連嗰條記錄
     入面嘅 revert 還原資料都會一齊冇，即係嗰次 AI 排程永遠撤銷唔返。
     記憶體嗰份唔使 slice——佢本身只揸住最近嗰批。 */
  const _tot = (LogCloud.total != null) ? LogCloud.total : state.ai.log.length;
  if(_tot > LOG_MAX * 0.9) warnCap('log',
    '⚠ Data Log 已經去到 ' + _tot + '／' + LOG_MAX + ' 條。爆咗之後最舊嗰啲會被移走（連「還原」資料一齊冇），建議撳 Data Log 嘅「⬇ 備份」留底。');
  /* 未登入＝冇雲端幫手剪，照舊自己剪，唔好俾 localStorage 谷爆 */
  if(!currentUser && state.ai.log.length > LOG_MAX) state.ai.log = state.ai.log.slice(-LOG_MAX);
  return e;
}

/* 自動偵測行事曆嘅改動 → 記落 Data Log。
   分兩籃：AI 排嘅嘢俾你改咗＝correction（佢排錯咗），你自己嘅嘢＝manual-edit。

   點解連你自己嗰啲都要記：Data Log 係 AI 讀返嚟學你哋習慣嘅唯一來源。
   以前只盯住 e.ai 嘅事件，即係「AI 做過乜」有帳，「你親手做過乜」一片空白——
   但你連續三個禮拜將同一個時段推遲，呢個信號比你打一百字落 General Rules 都準。

   噪音控制三條（唔守就會浸死成個 Data Log）：
   ① done／planned 嘅切換一概唔記。你每日行一次行事曆撳「確認做咗」，
      嗰啲係日常動作，唔係偏好信號。只睇標題、開始時間、結束時間。
   ② 同一件事十秒之內連續改（拖曳、微調），只記最後嗰個結果。
   ③ 一次過改超過五件（例如一鍵排晒功課），縮成一條總結，唔好逐條寫。 */
let snap = null, mute = false;
const MANUAL_MERGE_MS = 10000;      /* 十秒之內同一件事再改，當係同一個動作 */
const _lastManual = {};             /* id → {at, logId} */
function snapOne(e){ return {title:e.title, start:e.start, end:e.endOverride||'', ai:!!e.ai}; }
function takeSnap(){
  snap = {};
  (state.events||[]).forEach(e=>{ if(e && e.id) snap[e.id] = snapOne(e); });
}
function diffSnap(){
  if(snap===null){ takeSnap(); return; }
  const cur = {};
  (state.events||[]).forEach(e=>{ if(e && e.id) cur[e.id] = e; });
  const edits = [], gone = [], born = [];
  Object.keys(snap).forEach(id=>{
    const b = snap[id], c = cur[id];
    if(!c){ gone.push(b); return; }
    /* 只睇呢三樣。done／planned 變咗唔算改動。 */
    if(c.start !== b.start || c.title !== b.title || (c.endOverride||'') !== b.end) edits.push({b:b, c:c, id:id});
  });
  Object.keys(cur).forEach(id=>{ if(!snap[id]) born.push(cur[id]); });

  const total = edits.length + gone.length + born.length;
  if(total > 5){
    /* 大批改動：一條總結就夠 */
    logPush('correction', '我一次過改咗行事曆 ' + total + ' 件嘢（新增 ' + born.length +
            '、改動 ' + edits.length + '、刪走 ' + gone.length + '）。',
            {kind:'manual-bulk', n:total});
    takeSnap(); return;
  }

  const now = Date.now();
  edits.forEach(function(x){
    const isAI = x.b.ai || x.c.ai;
    const isKid = x.c.kid || x.b.kid;
    const last = _lastManual[x.id];
    const txt = (isKid ? 'Charlotte 改咗自己排嘅「' : isAI ? '我將 AI 排嘅「' : '我將「')
                + x.b.title + '」由 ' + x.b.start.replace('T',' ') +
                ' 改做「' + x.c.title + '」' + x.c.start.replace('T',' ');
    const meta = {kind: isKid ? 'kid-edit' : isAI ? 'edit' : 'manual-edit',
                  title:x.c.title, from:x.b.start, to:x.c.start};
    if(isKid) meta.by = 'kid';
    if(last && (now - last.at) < MANUAL_MERGE_MS && last.logId){
      /* 十秒之內再改同一件事：蓋返上一條，唔好逐下拖曳都出一條 */
      const prev = (state.ai.log||[]).filter(function(l){ return l && l.id === last.logId; })[0];
      if(prev){ prev.text = txt; prev.meta = Object.assign({}, prev.meta||{}, meta); _lastManual[x.id].at = now; return; }
    }
    const ent = logPush('correction', txt, meta);
    _lastManual[x.id] = {at:now, logId: ent && ent.id};
  });
  gone.forEach(function(b){
    if(b.kidPoint){
      logPush('correction',
        'Charlotte 刪咗 ' + String(b.start||'').slice(11) + ' 嗰個打卡「' + b.title + '」',
        {kind:'kid-point-del', title:b.title, from:b.start, by:'kid'});
      return;
    }
    if(b.kid){
      logPush('correction', 'Charlotte 刪咗自己排嘅「' + b.title + '」（原本 ' + b.start.replace('T',' ') + '）',
        {kind:'kid-delete', title:b.title, from:b.start, by:'kid'});
      return;
    }
    logPush('correction', (b.ai ? '我刪咗 AI 排嘅「' : '我刪咗「') + b.title + '」（原本 ' + b.start.replace('T',' ') + '）',
      {kind: b.ai ? 'delete' : 'manual-delete', title:b.title, from:b.start});
  });
  born.forEach(function(c){
    if(c.ai) return;                                   /* AI 加嘅已經有 plan 記錄，唔使重複 */
    /* ⚠ 呢句以前一律寫「我自己加咗」。Charlotte 自己排時間表之後，爹哋翻本
       Data Log 就會見到一堆「我自己加咗」而其實唔係佢加嘅——本簿變咗呃佢。 */
    if(c.kidPoint){
      logPush('feedback',
        'Charlotte 喺 ' + String(c.start||'').slice(11) + ' 打卡：「' + c.title + '」',
        {kind:'kid-point', title:c.title, to:c.start, by:'kid'});
      return;
    }
    if(c.kid){
      logPush('feedback', 'Charlotte 自己排咗「' + c.title + '」' + String(c.start||'').replace('T',' '),
        {kind:'kid-add', title:c.title, to:c.start, by:'kid'});
      return;
    }
    logPush('feedback', '我自己加咗「' + c.title + '」' + String(c.start||'').replace('T',' '),
      {kind:'manual-add', title:c.title, to:c.start});
  });
  takeSnap();
}

/* ===== Undo/Redo 系統（已修正） ===== */
const _save = save;
let undoStack = [];       /* 存「改動前」嘅狀態快照 */
let redoStack = [];       /* 存「被復原走」嘅狀態快照，等可以重做 */
let skipUndo = false;     /* 復原／重做緊嗰陣唔好再記錄 */
let lastSnapshot = null;  /* 對上一個已記錄嘅狀態，用嚟比對係咪真係有改動 */
const MAX_UNDO = 50;
let undoBtn = null, redoBtn = null;

/* ===== undo 只影「行事曆本身」，唔影 state.ai =====
   兩個原因：
   ① state.ai.log 係 append-only，佔咗成份 state 八成體積（~288KB／470 條）。
      成份 stringify 落 undoStack，50 層就係十幾 MB 字串長駐，iPad 會頓。
   ② 更嚴重：每次 logPush() 都會令 state 變咗樣，於是「傾一句偈」都會產生
      一格 undo；跟住撳 Ctrl+Z，就會連 Data Log 嘅新記錄一齊還原走。
   而家只快照行事曆嗰幾個 key，還原嗰陣用 Object.assign 蓋返上去，state.ai 原封不動。 */
/* 加咗 'hub'：爹哋誤刪一條學習連結，撳 Ctrl+Z 要返到嚟。 */
const UNDO_KEYS = ['version','tree','archive','events','eventsArchive','leftW','hub','todo'];
function snapStr(){
  try{
    const o = {};
    UNDO_KEYS.forEach(function(k){ if(state[k]!==undefined) o[k] = state[k]; });
    return JSON.stringify(o);
  }catch(e){ return null; }
}
function applySnap(str){
  const o = JSON.parse(str);
  UNDO_KEYS.forEach(function(k){ if(k in o) state[k] = o[k]; });
}

/* 輕量 toast 反饋，話返俾用戶聽復原／重做咗啲乜 */
function undoToast(msg, kind){
  const n = document.createElement('div');
  n.textContent = msg;
  const bg = kind==='redo' ? 'var(--q-blue)' : kind==='undo' ? 'var(--accent)' : 'var(--q-amber)';
  n.style.cssText = 'position:fixed;top:62px;left:50%;transform:translateX(-50%);max-width:90vw;background:'+bg+';color:#fff;padding:7px 16px;border-radius:22px;font-size:13px;z-index:60;box-shadow:var(--shadow);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:.5px';
  document.body.appendChild(n);
  setTimeout(()=>{ n.style.transition='opacity .4s'; n.style.opacity='0'; }, 1700);
  setTimeout(()=>n.remove(), 2200);
}

function updateUndoBtns(){
  if(undoBtn) undoBtn.disabled = undoStack.length===0;
  if(redoBtn) redoBtn.disabled = redoStack.length===0;
}

/* 比較兩份 state 快照，用廣東話講出分別 */
function describeDiff(fromStr, toStr){
  try{
    const from = JSON.parse(fromStr), to = JSON.parse(toStr);
    const cntTasks = node => !node ? 0 : (node.type==='task'?1:0) + (node.children||[]).reduce((s,c)=>s+cntTasks(c),0);
    const fe = new Map((from.events||[]).map(e=>[e.id,e]));
    const te = new Map((to.events||[]).map(e=>[e.id,e]));
    const added=[], removed=[], edited=[];
    te.forEach((e,id)=>{ if(!fe.has(id)) added.push(e.title||'(未命名)'); });
    fe.forEach((e,id)=>{ if(!te.has(id)) removed.push(e.title||'(未命名)'); else {
      /* 原本寫 fe.get(id)，即係攞返同一個 object 同自己比，永遠相等 → 「修改」永遠報唔到出嚟 */
      const o=te.get(id);
      if(o.title!==e.title || o.start!==e.start || (o.endOverride||'')!==(e.endOverride||'') || !!o.done!==!!e.done) edited.push(o.title||'(未命名)');
    }});
    const fmt = (arr,label)=>{ if(!arr.length) return ''; const t=arr.slice(0,3).map(s=>'「'+s+'」').join('、'); return label+' '+arr.length+(arr.length<=3?' '+t:' 項'); };
    const parts=[fmt(added,'新增'),fmt(removed,'刪除'),fmt(edited,'修改')].filter(Boolean);
    const pn = cntTasks(from.tree)+cntTasks(from.archive), tn = cntTasks(to.tree)+cntTasks(to.archive);
    if(pn!==tn) parts.push('工作模板 '+pn+'→'+tn);
    const hf = ((from.hub||{}).items||[]).length, ht = ((to.hub||{}).items||[]).length;
    if(hf!==ht) parts.push('學習角連結 '+hf+'→'+ht);
    const tf = ((from.todo||{}).items||[]).length, tt = ((to.todo||{}).items||[]).length;
    if(tf!==tt) parts.push('待辦 '+tf+'→'+tt);
    return parts.length ? parts.join('，') : '狀態已還原';
  }catch(e){ return '狀態已還原'; }
}

/* 重置 undo 歷史；useCurrent=true 會用目前 state 做基準（啟動用），false 會清空等下次 save 先建立基準（登入切換用） */
function resetUndoHistory(useCurrent){
  undoStack = []; redoStack = [];
  lastSnapshot = useCurrent ? snapStr() : null;
  updateUndoBtns();
}

/* 包住原本嘅 save()：先檢查訪客封鎖，再做 Data Log diff 同 Undo 快照 */
APP._aiSaveWrapped = true;
save = function(){
  if(typeof APP.guestBlockSave === 'function' && APP.guestBlockSave()) return;
  try{
    ensureAI();
    if(mute || snap===null) takeSnap(); else diffSnap();
  }catch(e){ console.warn('AI log diff 出錯', e); }
  if(!skipUndo && !loading){
    try{
      const cur = snapStr();
      /* 淨係當現狀同對上一次記錄唔同，先算係一次改動 */
      if(lastSnapshot!==null && cur!==lastSnapshot){
        undoStack.push(lastSnapshot);          /* 記低嘅係「改動前」狀態 */
        if(undoStack.length > MAX_UNDO) undoStack.shift();
        redoStack = [];                         /* 新改動會令之前嘅重做歷史失效 */
      }
      lastSnapshot = cur;                       /* 更新基準 */
      updateUndoBtns();
    }catch(e){}
  }
  return _save.apply(this, arguments);
};

function doUndo(){
  if(!undoStack.length){ undoToast('冇嘢可以復原喇', 'undo'); return; }
  try{
    skipUndo = true;
    const curStr = snapStr();                   /* 目前狀態（要被還原走） */
    const prevStr = undoStack.pop();            /* 改動前嘅狀態 */
    redoStack.push(curStr);                     /* 依家嘅狀態入 redo stack，等可以重做翻轉頭 */
    applySnap(prevStr);                         /* 只蓋行事曆嗰幾個 key，state.ai 唔郁 */
    lastSnapshot = prevStr;
    takeSnap();
    save();   /* 用 save() 唔用 _save()：_save() 係最原始嗰個，會繞過訪客模式嘅寫入封鎖 */
    renderTree(); renderCal();
    skipUndo = false;
    updateUndoBtns();
    undoToast('↩ 復原：' + describeDiff(curStr, prevStr), 'undo');
  }catch(e){ skipUndo=false; console.error('Undo 失敗', e); undoToast('復原失敗', 'undo'); }
}

function doRedo(){
  if(!redoStack.length){ undoToast('冇嘢可以重做喇', 'redo'); return; }
  try{
    skipUndo = true;
    const curStr = snapStr();
    const nextStr = redoStack.pop();            /* 之前被復原走嘅狀態 */
    undoStack.push(curStr);                     /* 目前狀態返入 undo stack */
    applySnap(nextStr);                         /* 同上：唔郁 state.ai */
    lastSnapshot = nextStr;
    takeSnap();
    save();   /* 同上：唔好繞過訪客模式封鎖 */
    renderTree(); renderCal();
    skipUndo = false;
    updateUndoBtns();
    undoToast('↪ 重做：' + describeDiff(curStr, nextStr), 'redo');
  }catch(e){ skipUndo=false; console.error('Redo 失敗', e); undoToast('重做失敗', 'redo'); }
}

/* 啟動時用目前 state 做基準，令第一次改動都可以復原 */
resetUndoHistory(true);

/* 載入雲端／登入登出之後，重新影一次底 */
const _renderTree = renderTree;
renderTree = function(){ try{ ensureAI(); if(snap===null || (typeof loading!=='undefined' && loading)) takeSnap(); }catch(e){} return _renderTree.apply(this, arguments); };
try{ if(typeof auth!=='undefined' && auth.onAuthStateChanged) auth.onAuthStateChanged(()=>{ snap=null; resetUndoHistory(false); }); }catch(e){}
/* 修正：原本用 setTimeout(...,0) 去等 Firebase 載完，但網絡回覆一定慢過 0ms，
   結果 lastSnapshot 定咗做「登入前嘅本機 state」。之後隨便改一嘢，undoStack 入面
   第一格就係嗰份舊資料 —— 撳一次 Ctrl+Z 就會用佢覆蓋返雲端，成盤資料冇晒。
   而家改成由 loadFromFirebase 真正載完之後主動 call 呢個 hook。 */
window.__onStateLoaded = function(){
  snap = null;
  try{ ensureAI(); takeSnap(); }catch(e){}
  resetUndoHistory(true);
};

/* 匯入 JSON：兩件事——
   ① 檔冇 log 嘅話唔好整走現有 Data Log（原有保護，照舊）
   ② 檔有 log 嘅話，「覆蓋所有資料」嘅原意包埋 log，所以雲端
      diary_calendar_log 嗰份要一齊換晒，唔係其他機睇到嘅仲係舊嗰批 */
try{
  const impEl = $('importFile');
  const _imp = impEl.onchange;
  impEl.onchange = async function(){
    const keep = JSON.parse(JSON.stringify(ensureAI()));
    const before = state.ai;   /* 用物件身份判斷有冇真係匯入咗：撳「取消」或者檔壞咗，state.ai 唔會換過新物件 */
    await _imp.apply(this, arguments);
    ensureAI();
    if(state.ai === before) return;   /* 冇匯入到，乜都唔使做 */
    if(state.ai.log.length){
      if(currentUser){
        toast('還原緊 Data Log 上雲（' + state.ai.log.length + ' 條）…');
        const ok = await LogCloud.replaceAll(state.ai.log);
        toast(ok ? '✅ 匯入完成，Data Log（' + state.ai.log.length + ' 條）已經同步上雲。'
                 : '⚠ Data Log 上雲失敗（' + short(LogCloud.lastError,60) + '）。呢部機睇到，但未同步到其他機。');
      }
    }else if(keep.log.length){
      state.ai = keep; snap=null; save();   /* 原有保護：檔冇 log 就唔好整走現有嗰份 */
    }
    /* cost.calls 又係搬咗去獨立節點：份檔有單就一齊上返雲，唔係其他機
       （同下次開機）載唔到呢批。用 putMany「淨加唔剷」——key 係「時間__id」
       天生防重複：撳多次匯入唔會變兩條，亦唔會剷走雲端本身仲有嘅更舊單據。
       舊備份檔嘅單冇 id：照遷移嗰條規矩用「m＋位置」補——同一份檔嘅同一張
       單永遠算出同一個 key，就算佢哋之前已經俾遷移搬咗上去，都係蓋返同
       一個位，唔會出現孖單 */
    try{
      const cc = state.ai && state.ai.cost && state.ai.cost.calls;
      if(currentUser && Array.isArray(cc) && cc.length){
        for(let i = 0; i < cc.length; i++){
          if(cc[i] && !cc[i].id) cc[i] = Object.assign({}, cc[i], {id:'m'+i});
        }
        await CostCloud.putMany(cc);
        await CostCloud.start({fromMemory:true});
      }
    }catch(e){}
    if(typeof APP.renderLog === 'function') APP.renderLog();
  };
}catch(e){}

/* ---------- 3. 由歷史計「習慣統計」 ---------- */
function habits(limit){
  const map = new Map();
  (state.events||[]).forEach(e=>{
    const k = String(e.title||'').trim();
    if(!k || !e.start) return;
    let o = map.get(k);
    if(!o){ o = {n:0, t:[], wd:[0,0,0,0,0,0,0], last:''}; map.set(k,o); }
    o.n++;
    o.t.push(minutes(e.start.slice(11)));
    const d = new Date(e.start.slice(0,10)+'T00:00');
    o.wd[(d.getDay()+6)%7]++;
    if(e.start > o.last) o.last = e.start;
  });
  return [...map.entries()].map(function(pair){
    const k = pair[0], o = pair[1];
    o.t.sort((a,b)=>a-b);
    const top = o.wd.map((c,i)=>({c:c,i:i})).filter(x=>x.c>0).sort((a,b)=>b.c-a.c).slice(0,3).map(x=>'星期'+WD[x.i]).join('、');
    return {name:k, n:o.n, med:m2t(o.t[Math.floor(o.t.length/2)]), lo:m2t(o.t[0]), hi:m2t(o.t[o.t.length-1]), wd:top, last:o.last.slice(0,10)};
  }).sort((a,b)=>b.n-a.n).slice(0, limit||25);
}

/* 而家呢一刻，行事曆上面應該做緊邊件事？（俾訪客模式嘅「任務提醒」用）
   冇填結束時間就當佢做 60 分鐘。 */
function currentSlotEvents(){
  const nw = nowStr();
  const today = nw.slice(0,10);
  const nowM = minutes(nw.slice(11));
  return (state.events||[]).filter(function(e){
    if(!e || !e.start || e.start.slice(0,10)!==today) return false;
    const st = minutes(e.start.slice(11));
    const en = e.endOverride ? minutes(e.endOverride) : st + 60;
    return nowM >= st && nowM < en;
  });
}

/* 搵返「已經過咗時間、但係一直冇撳過『✓ 確認做咗』」嘅嘢。
   點解要有：功課同練習排咗落行事曆，但過咗鐘冇做就會靜靜咁沉底，
   ctxText 原本淨係睇「而家呢個時段」，所以 AI 由頭到尾唔知有嘢欠住。
   同時搵埋下次同名嘅堂幾時上，等 AI 知條死線喺邊。 */
function pendingItems(days, cap){
  const nw = nowStr();
  const lim = new Date(Date.now() - (days||14)*86400000);
  const limS = fmtDate(lim) + 'T00:00';
  const evs = state.events || [];
  const out = evs.filter(function(e){
    return e && e.start <= nw && e.start >= limS && e.planned && !e.done;
  }).sort(function(a,b){ return a.start.localeCompare(b.start); });
  /* 每件嘢配返「下次同名嘅安排」做死線。
     舊寫法直接 e._nextSame = ... 寫落 state.events 個 object 上面，
     等於每次叫 AI（ctxText 會行呢度）都改到 state：之後隨便一次 save
     都會當成一次真改動入 undo stack，仲要成份 state 重新上傳。
     而家改成派返 shallow copy，原本嘅 event object 一個字都唔郁。 */
  const nextOf = function(e){
    const nxt = evs.filter(function(x){ return x.start > nw && x.title === e.title; })
                   .sort(function(a,b){ return a.start.localeCompare(b.start); })[0];
    return nxt ? nxt.start : '';
  };
  return out.slice(-(cap||20))
            .map(function(e){ return Object.assign({}, e, {_nextSame: nextOf(e)}); });
}


function setStatus(el, msg, bad, spin){
  const e = $(el);
  e.className = 'aiStatus' + (msg? ' show':'') + (bad? ' bad':'');
  e.innerHTML = (spin? '<span class="aiSpin"></span>':'') + esc(msg||'');
}

/* ---------- 8. 語音輸入 ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
$('aiMic').onclick = ()=>{
  if(!SR){ alert('你個瀏覽器唔支援語音輸入。用 Chrome 開就得，或者直接打字。'); return; }
  if(rec){ rec.stop(); return; }
  try{
    rec = new SR();
    rec.lang='zh-HK'; rec.interimResults=true; rec.continuous=true;
    const base = $('aiInput').value;
    rec.onresult = e=>{
      let s='';
      for(let i=0;i<e.results.length;i++) s += e.results[i][0].transcript;
      $('aiInput').value = (base ? base+' ' : '') + s;
    };
    rec.onerror = e=>{ $('aiHint').textContent = '語音出錯：'+e.error+'（要用 https 或者 localhost 開先用得）'; };
    rec.onend = ()=>{ rec=null; $('aiMic').classList.remove('micOn'); $('aiMic').textContent='🎤 講嘢'; };
    rec.start();
    $('aiMic').classList.add('micOn'); $('aiMic').textContent='⏹ 停止';
  }catch(e){ alert('開唔到咪高峰：'+e.message); }
};

/* ---------- 9. 設定畫面 ---------- */
(function initProv(){
  const sel = $('aiProv');
  Object.keys(PRESETS).forEach(k=>{
    const o=document.createElement('option'); o.value=k; o.textContent=PRESETS[k].name; sel.appendChild(o);
  });
  sel.onchange = ()=>{
    const p = PRESETS[sel.value];
    if(!p) return;
    if(sel.value!=='custom'){ $('aiBase').value = p.base; $('aiModel').value = p.model; }
    const c = cfg(); c.kind = p.kind; cfgSave(c);
  };
})();
/* 將設定 form 上面嘅 TTS／JSON 選項讀返落 config object */
function readTTSForm(c){
  c.autoFix   = $('aiAutoFix').checked;
  c.noThink   = $('aiNoThink').checked;
  if($('aiEffort')) c.effort = $('aiEffort').value;
  if($('aiVisionModel')) c.visionModel = $('aiVisionModel').value.trim();
  if($('aiVisionBase'))  c.visionBase  = $('aiVisionBase').value.trim();
  if($('aiVisionKey'))   c.visionKey   = $('aiVisionKey').value.trim();
  if($('aiVisionCap'))   c.visionCap   = $('aiVisionCap').value.trim()==='' ? 20 : (parseInt($('aiVisionCap').value,10)||0);
  if($('aiImgToText'))   c.imgToText   = $('aiImgToText').checked;
  if($('aiCamWarn'))     c.camHwWarn   = $('aiCamWarn').value.trim()==='' ? 3 : (parseInt($('aiCamWarn').value,10)||0);
  if($('aiCamBatch'))    c.camBatch    = $('aiCamBatch').value.trim()==='' ? 10 : Math.max(1, parseInt($('aiCamBatch').value,10)||10);
  if($('aiCamFreeze'))   c.camFreezeMin= $('aiCamFreeze').value.trim()==='' ? 180 : Math.max(1, parseInt($('aiCamFreeze').value,10)||180);
  if($('aiCamDaily'))    c.camDaily    = $('aiCamDaily').value.trim()==='' ? 20 : Math.max(1, parseInt($('aiCamDaily').value,10)||20);
  if($('aiNick')){
    const _v = APP.nickClean ? APP.nickClean($('aiNick').value) : '';
    ensureAI();
    if(_v){ if((!APP.nickGet || !APP.nickGet() || APP.nickGet().name !== _v) && APP.nickSet) APP.nickSet(_v, '爹哋'); }
    else { delete state.ai.nick; }
  }
  if($('aiCamMode'))     c.camMode     = $('aiCamMode').value;
  if($('aiCamPx'))       c.camPx       = $('aiCamPx').value.trim()==='' ? 1400 : (parseInt($('aiCamPx').value,10)||1400);
  c.maxTok    = Math.max(0, parseInt($('aiMaxTok').value,10) || 0);
  c.ttsVoice  = $('ttsVoice').value || '';
  c.ttsRate   = $('ttsRate').value || '1';
  c.ttsAuto   = $('ttsAuto').checked;
  /* 一律用 cleanAzKey()：.trim() 淨係剝到頭尾空白，
     剝唔到中間嘅換行同 zero-width 字元，而 iPad 貼上正正就係最易中呢兩樣。 */
  c.ttsAzKey  = cleanAzKey($('ttsAzKey').value);
  if($('ttsAzKey').value !== c.ttsAzKey) $('ttsAzKey').value = c.ttsAzKey;
  c.ttsAzReg  = $('ttsAzReg').value.trim();
  c.ttsAzVoice= $('ttsAzVoice').value || 'zh-HK-HiuMaanNeural';
  c.webKey    = cleanAzKey($('webKey').value);   /* 同 Azure key 一樣要剝隱形字元 */
  c.webGuest  = $('webGuest').checked;
  c.logOwnerChat = $('logOwnerChat').checked;
  if($('webKey').value !== c.webKey) $('webKey').value = c.webKey;
  return c;
}

$('webKeyShow').onclick = ()=>{
  const i = $('webKey');
  i.type = (i.type === 'password') ? 'text' : 'password';
  $('webKeyShow').textContent = (i.type === 'text') ? '🙈' : '👁';
};

/* 試搜尋一次：確認條 key 真係行得通，順便俾佢睇下攞返嚟嘅係咩料 */
$('webTest').onclick = async ()=>{
  const c = cfg(); readTTSForm(c); cfgSave(c);
  const el = $('webDiag');
  const set = (h)=>{ if(el) el.innerHTML = h; };
  if(!c.webKey){ set('⚠ 未填 key。留空嘅話 AI 冇 [[WEB]] 工具，唔會上到網。'); return; }
  set('⏳ 搜尋緊「AIRSIDE 啟德 餐廳」…（會逐種 endpoint 試）');
  const t0 = Date.now();
  const res = await (APP.lookupWeb ? APP.lookupWeb('AIRSIDE 啟德 餐廳 2026') : Promise.resolve(['◆ 上網搜尋模組未載入']));
  const ms = Date.now() - t0;
  const first = res[0] || '';
  const klen = c.webKey.length;
  const lenNote = '<br><span style="color:var(--muted)">條 key 長度：' + klen + ' 個字元'
    + (klen === 65 ? '（Jina 標準長度 ✅）' : '（Jina 通常係 65，你呢條對唔上，check 下貼齊未）') + '</span>';
  if(first.indexOf('◆ 上網搜尋') === 0 || first.indexOf('◆ 未設定') === 0){
    set('❌ ' + esc(first) + lenNote);
    return;
  }
  set('✅ <b>搜尋成功</b>（' + ms + 'ms，攞到 ' + res.length + ' 個來源）。AI 而家上到網喇。'
    + '<br><span style="color:var(--muted)">頭一個來源：' + esc(short(first, 180)) + '</span>' + lenNote);
};

function openSet(){
  /* 🔒 訪客模式：CSS 已經收埋咗兩粒掣，但呢度再擋多一重。
     只靠 CSS 嘅話，用鍵盤 tab、或者殘留嘅 event listener 一樣入得去見到 API Key 原文。 */
  if(document.body.classList.contains('readonly')){
    try{ toast('🔒 訪客模式：撳「解鎖編輯」先可以改設定'); }catch(e){}
    return;
  }
  const c = cfg();
  $('aiProv').value = c.prov || 'glm';
  $('aiBase').value = c.base || '';
  $('aiModel').value = c.model || '';
  $('aiKey').value = c.apiKey || '';
  $('aiJson').checked = !!c.jsonMode;
  $('aiAutoFix').checked = (c.autoFix !== false);
  $('aiNoThink').checked = !!c.noThink;
  if($('aiEffort')) $('aiEffort').value = c.effort || '';
  if($('aiVisionModel')) $('aiVisionModel').value = c.visionModel || '';
  if($('aiVisionBase'))  $('aiVisionBase').value  = c.visionBase  || '';
  if($('aiVisionKey'))   $('aiVisionKey').value   = c.visionKey   || '';
  if($('aiVisionCap'))   $('aiVisionCap').value   = (c.visionCap==null ? 20 : c.visionCap);
  if($('aiImgToText'))   $('aiImgToText').checked  = (c.imgToText !== false);
  if($('aiCamWarn'))   $('aiCamWarn').value   = (c.camHwWarn==null ? 3 : c.camHwWarn);
  if($('aiCamBatch'))  $('aiCamBatch').value  = (c.camBatch==null ? 10 : c.camBatch);
  if($('aiCamFreeze')) $('aiCamFreeze').value = (c.camFreezeMin==null ? 180 : c.camFreezeMin);
  if($('aiCamDaily'))  $('aiCamDaily').value  = (c.camDaily==null ? 20 : c.camDaily);
  if($('aiNick')){
    const _n = APP.nickGet ? APP.nickGet() : null;
    $('aiNick').value = _n ? _n.name : '';
    $('aiNickNote').textContent = _n
      ? ('由 ' + (_n.by||'佢') + ' 喺 ' + _n.at + ' 改。每次傾偈都會話返俾 AI 聽，佢答得返。清空就當冇改過。')
      : '仲未改過。佢喺傾偈度改咗，呢度就會自動出現——你亦都改得、清得走。';
  }
  if($('aiCamMode')) $('aiCamMode').value = (c.camMode==='native' ? 'native' : 'builtin');
  if($('aiCamPx'))   $('aiCamPx').value   = (c.camPx==null ? 1400 : c.camPx);
  try{ if($('buildTag')) $('buildTag').textContent = '版本 build ' + BUILD + '　（唔啱數就代表部機仲攞緊舊檔）'; }catch(e){}
  try{ if(typeof window.fillCost === 'function') window.fillCost(); }catch(e){}
  if($('camQuotaNow')){
    const q = APP.camQuota ? APP.camQuota() : {used:0,daily:20,left:10,locked:false,frozen:false,freezeLeft:0};
    $('camQuotaNow').textContent = '而家：今日功課時段影咗 ' + q.used + '／' + q.daily + ' 張'
      + (q.locked ? '　·　🔒 已經鎖咗'
        : q.frozen ? ('　·　凍結緊，仲有 ' + (APP.fmtLeftMin ? APP.fmtLeftMin(q.freezeLeft) : '') + '解凍')
        : ('　·　呢一輪仲剩 ' + q.left + ' 張'));
  }
  if($('camLockBar')) $('camLockBar').style.display = (APP.camState && APP.camState().lock) ? '' : 'none';
  if($('aiCamState')){
    const cs = APP.camState ? APP.camState() : {lock:false,hw:0,lockWhy:''};
    $('aiCamState').textContent = cs.lock
      ? '原因：' + (cs.lockWhy||'') + '。解鎖之後今日重新由 0 計。'
      : '相機正常。今日功課時段影咗 ' + cs.hw + ' 張。';
    if($('aiCamUnlock')) $('aiCamUnlock').style.display = cs.lock ? 'inline-block' : 'none';
  }
  if($('aiVisionUsed')){
    const o = APP.visCount ? APP.visCount() : {n:0}, cap = APP.visCap ? APP.visCap() : 0;
    $('aiVisionUsed').textContent = '今日用咗 ' + o.n + ' 次' + (cap ? '／上限 ' + cap : '（冇上限）');
  }
  $('aiMaxTok').value = c.maxTok ? String(c.maxTok) : '';
  $('ttsRate').value = c.ttsRate || '1';
  $('ttsAuto').checked = !!c.ttsAuto;
  $('ttsAzKey').value = c.ttsAzKey || '';
  $('ttsAzReg').value = c.ttsAzReg || '';
  $('ttsAzVoice').value = c.ttsAzVoice || 'zh-HK-HiuMaanNeural';
  $('webKey').value = c.webKey || '';
  $('webGuest').checked = (c.webGuest !== false);
  try{ $('logOwnerChat').checked = (c.logOwnerChat !== false); }catch(e){}
  try{ $('webDiag').innerHTML = c.webKey ? '已經填咗 key。撳「🔎 試搜尋一次」確認行唔行得通。' : ''; }catch(e){}
  try{ azKeyLenNote(); }catch(e){}
  /* 已經填咗 Azure key 就自動攤開嗰個 <details>，
     唔使每次都撳多下先搵到驗證同試聽兩粒掣。 */
  try{
    const d = $('ttsAzKey').closest('details');
    if(d && c.ttsAzKey) d.open = true;
  }catch(e){}
  fillVoiceSel();
  /* 偵測 file:// 開啟 → 顯示 CORS 警告 */
  const viaFile = /^file:/i.test(location.protocol);
  const warn = $('aiCorsWarn');
  if(warn) warn.style.display = viaFile ? '' : 'none';
  setStatus('aiSetStatus', viaFile ? '⚠ 偵測到 file:// 開啟。AI 功能需要用 http://localhost 開先用得到，睇下面黃色框。' : '');
  show('aiSetModal');
}
$('btnAISet').onclick = openSet;
$('aiOpenSet').onclick = openSet;
$('aiSetCancel').onclick = ()=>hide('aiSetModal');
/* 頂同底兩對掣做同一件事。id 唔可以撞，所以頂嗰對另外改名。 */
$('aiSetCancelTop').onclick = ()=>hide('aiSetModal');
$('aiKeyShow').onclick = ()=>{ const i=$('aiKey'); i.type = i.type==='password' ? 'text' : 'password'; };
$('ttsTest').onclick = ()=>{
  const c = cfg(); readTTSForm(c); cfgSave(c);
  ttsSpeak('你好，我而家用廣東話讀返俾你聽。今日星期六，下晝三點同陳生開會，記得帶把遮。', $('ttsTest'));
  setTimeout(fillVoiceSel, 600);   /* Chrome 第一次 speak 之後先攞到齊語音清單 */
};
$('ttsVoice').onchange = ()=>{ const c=cfg(); readTTSForm(c); cfgSave(c); };

/* ===== Azure Key 檢查工具 =====
   iPad 上面 copy／paste 好易出事：貼漏一截、貼多咗換行、或者貼咗個
   零闊度字元（zero-width space）落去。條 key 用緊 password 框，全部變黑點，
   肉眼一個都睇唔到，出咗 401 都唔知係邊度衰。所以呢度做三樣嘢：
   ① 眼睛掣 —— 睇返條 key 原文
   ② 即時字數 —— 84 個字元先算齊
   ③ 驗證掣 —— 真係 call 一次 Azure，401 就自動幫你試晒其他 region */

/* 剝走所有空白同睇唔見嘅字元。Azure key 得英文字母同數字，所以可以剝得咁狠。 */
function cleanAzKey(s){
  return String(s||'')
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g,'')   /* zero-width、no-break space */
    .replace(/\s+/g,'')                            /* 空格、tab、換行 */
    .trim();
}

/* Azure Speech 常見 region。驗證失敗嗰陣會由頭到尾試一次，
   香港開嘅資源多數係頭兩個，所以擺喺最前。 */
const AZ_REGIONS = ['eastasia','southeastasia','japaneast','japanwest','koreacentral',
  'australiaeast','centralindia','eastus','eastus2','westus','westus2','westus3',
  'centralus','southcentralus','northeurope','westeurope','uksouth','francecentral',
  'germanywestcentral','switzerlandnorth','canadacentral','brazilsouth','southafricanorth'];

/* 用 voices/list 做探測：GET、免費、唔會扣字數額度，而且一樣要驗 key。
   200 ＝ key 同 region 兩樣都啱；401 ＝ 呢個 region 唔認呢條 key。 */
async function azProbe(region, key, ms){
  const ctl = (typeof AbortController!=='undefined') ? new AbortController() : null;
  const t = ctl ? setTimeout(()=>{ try{ ctl.abort(); }catch(e){} }, ms||8000) : 0;
  try{
    const r = await fetch('https://'+region+'.tts.speech.microsoft.com/cognitiveservices/voices/list',
      {method:'GET', headers:{'Ocp-Apim-Subscription-Key': key}, signal: ctl?ctl.signal:undefined});
    if(t) clearTimeout(t);
    if(!r.ok){
      /* Azure 覆嘅原文好有用：「invalid subscription key」同「reached the quota」係兩回事。 */
      let body = '';
      try{ body = String(await r.text() || '').replace(/\s+/g, ' ').slice(0, 220); }catch(e){}
      return {ok:false, status:r.status, body:body};
    }
    let list = [];
    try{ list = await r.json(); }catch(e){}
    return {ok:true, status:200, voices:Array.isArray(list)?list:[]};
  }catch(err){
    if(t) clearTimeout(t);
    return {ok:false, status:0, err:String(err && err.message || err)};
  }
}

function azKeyLenNote(){
  const el = $('ttsAzKeyLen'); if(!el) return;
  const raw = $('ttsAzKey').value;
  const k = cleanAzKey(raw);
  if(!k){ el.textContent = ''; return; }
  const bad = raw.length !== k.length;
  const odd = /[^A-Za-z0-9]/.test(k);
  let msg = '長度：' + k.length + ' 個字元';
  if(k.length === 84) msg += ' ✅ 啱數';
  else if(k.length === 32) msg += '（舊款 32 字元 key，都用得）';
  else msg += ' ⚠ 你話應該係 84 個，而家對唔上，好可能貼漏咗';
  if(bad) msg += '｜已經自動剝走 ' + (raw.length - k.length) + ' 個空白／隱形字元';
  if(odd) msg += '｜⚠ 入面有非英文數字嘅符號，通常代表貼錯咗嘢';
  el.textContent = msg;
}

$('ttsAzKeyShow').onclick = ()=>{
  const i = $('ttsAzKey');
  i.type = (i.type === 'password') ? 'text' : 'password';
  $('ttsAzKeyShow').textContent = (i.type === 'text') ? '🙈' : '👁';
};
$('ttsAzKey').addEventListener('input', azKeyLenNote);
/* 貼上之後即刻幫佢清乾淨，唔使佢自己捉隱形字元 */
$('ttsAzKey').addEventListener('paste', ()=>{ setTimeout(()=>{
  const i = $('ttsAzKey'); const c = cleanAzKey(i.value);
  if(c !== i.value) i.value = c;
  azKeyLenNote();
}, 0); });

$('ttsAzCheck').onclick = async ()=>{
  const el = $('ttsAzDiag');
  const set = (h)=>{ if(el) el.innerHTML = h; };
  const key = cleanAzKey($('ttsAzKey').value);
  $('ttsAzKey').value = key;
  azKeyLenNote();
  if(!key){ set('⚠ 未填 Azure Speech Key。'); return; }
  const c = cfg(); readTTSForm(c); cfgSave(c);
  const reg0 = azRegion();

  set('⏳ 用 region <b>' + esc(reg0) + '</b> 驗緊條 key…');
  let r = await azProbe(reg0, key);

  if(r.ok){
    const yue = (r.voices||[]).filter(v=>/^zh-HK/i.test(v.Locale||v.locale||''));
    const names = yue.map(v=>v.ShortName||v.shortName).join('、');
    set('✅ <b>條 key 同 region 都啱。</b>（region：' + esc(reg0) + '）'
      + '<br>呢個 region 有 ' + yue.length + ' 把廣東話語音：' + esc(names || '（搵唔到 zh-HK，好可能揀錯咗 region）')
      + '<br>而家可以撳「▶ 淨係試聽 Azure」聽下曉曼。');
    return;
  }

  if(r.status === 0){
    set('❌ 連都連唔到 Azure（' + esc(r.err||'網絡錯誤') + '）。'
      + '<br>唔係 key 嘅問題，係部機上唔到網、或者俾網絡／VPN 擋住咗。');
    return;
  }

  /* 429 ＝ Azure 認到條 key，只係叫得太密或者 F0 免費額度用晒。舊版當咗「region 串錯」。 */
  if(r.status === 429){
    set('⚠ <b>Azure 覆 429：條 key 係啱嘅（佢認到），但而家唔俾用。</b>'
      + '<br>一係叫得太密（等一分鐘再撳），一係 F0 免費額度用晒（要等下個月，或者轉 S0）。'
      + (r.body ? '<br>Azure 原文：<code>' + esc(r.body) + '</code>' : ''));
    return;
  }
  if(r.status !== 401 && r.status !== 403){
    set('❌ Azure 覆咗 ' + r.status + '。呢個唔係認證問題，可能係 region「' + esc(reg0) + '」串錯咗。');
    return;
  }

  /* 401／403：可能係 region 唔啱。逐個試返晒。 */
  set('⚠ region <b>' + esc(reg0) + '</b> 覆 ' + r.status + '（唔認呢條 key）。'
    + '<br>⏳ 而家自動試緊其他 region，等十幾秒…');
  /* ⚠ 舊版冇記低每個 region 覆咗乜，最尾一律寫「試晒 N 個 region 都係 401」——
     逾時（0）、403、429 全部當咗 401。呢句一報錯，就會將「額度」同「key 錯」撈埋。
     而家逐個記低，照實數。 */
  const tally = {};
  const note = function(reg, st){ const k = String(st); (tally[k] = tally[k] || []).push(reg); };
  note(reg0, r.status);
  const body0 = r.body || '';
  for(const reg of AZ_REGIONS){
    if(reg === reg0) continue;
    const rr = await azProbe(reg, key, 6000);
    if(!rr.ok) note(reg, rr.status);
    if(rr.ok){
      $('ttsAzReg').value = reg;
      const c2 = cfg(); readTTSForm(c2); cfgSave(c2);
      const yue = (rr.voices||[]).filter(v=>/^zh-HK/i.test(v.Locale||v.locale||''));
      set('🎯 <b>搵到喇！你條 key 屬於 region「' + esc(reg) + '」，唔係「' + esc(reg0) + '」。</b>'
        + '<br>我已經幫你填返落 Region 格同儲存好。呢個 region 有 ' + yue.length + ' 把廣東話語音。'
        + '<br>而家撳「▶ 淨係試聽 Azure」應該就聽到曉曼。'
        + '<br><span style="color:var(--muted)">（下次開 Speech service 記住睇實個 Location／Region，唔係次次都 East Asia。）</span>');
      return;
    }
  }
  const ks = Object.keys(tally).sort();
  const nAll = ks.reduce(function(a, k){ return a + tally[k].length; }, 0);
  const nNet = (tally['0'] || []).length;
  const only401 = ks.length === 1 && ks[0] === '401';
  const quota = !!tally['429'] || /quota/i.test(body0);
  const tl = ks.map(function(k){ return (k === '0' ? '連唔到／逾時' : k) + ' × ' + tally[k].length; }).join('、');
  set((only401
      ? ('❌ <b>試咗 ' + nAll + ' 個 region，全部都係 401：條 key 喺邊個 region 都唔被認。</b>'
         + '<br>⚠ <b>呢個唔係額度用晒。</b>F0 免費額度爆咗，Azure 會覆 429（原文有「reached the quota」），唔會覆 401。')
      : ('❌ <b>試咗 ' + nAll + ' 個 region，冇一個認到呢條 key。</b>結果：' + esc(tl)
         + (nNet ? '<br>其中 ' + nNet + ' 個連都連唔到（網絡／逾時），嗰啲<b>唔算試過</b>——換個網絡再撳一次。' : '')
         + (quota ? '<br>⚠ 見到 429 或者 quota 字眼：嗰個係<b>額度／叫得太密</b>，唔係 key 錯。' : '')))
    + (body0 ? '<br>Azure 喺 ' + esc(reg0) + ' 覆嘅原文：<code>' + esc(body0) + '</code>' : '')
    + '<br>撳粒 👁 睇返條 key 原文，然後逐樣 check：'
    + '<br>① 條 key 係咪貼齊咗 84 個字元（上面有即時字數）'
    + '<br>② 你 copy 嗰個資源係咪 <b>Speech service</b>，唔係 Azure OpenAI／Language／Document Intelligence'
    + '<br>③ 有冇喺 portal 撳過 Regenerate Key（撳完舊嗰條即刻作廢）'
    + '<br>④ 試下用 <b>KEY 2</b>，有時 KEY 1 copy 嗰陣會漏'
    + '<br>⑤ 個 Speech service 有冇俾人停用或者刪咗；個 Azure 訂閱（Subscription）有冇過期／停用'
    + '<br>⑥ Portal 個 Location 唔喺上面試過嗰 ' + AZ_REGIONS.length + ' 個入面（例如 swedencentral），就自己填落 Region 格');
};
/* 🔎 試下睇圖：畫一張寫住三位數字嘅圖，行**真嘅**睇相線（callVision，
   同 👀／影相問問題一模一樣嗰條：睇相 Base URL／Key／Model、每日上限），叫佢讀返個數字。
   讀得返 ＝ 條線同個 model 都真係睇到圖；讀唔返 ＝ 個 model 收咗但冇望（或者唔係睇圖 model）；
   出錯 ＝ 條線斷咗（CORS、Key、Model 名）。三樣分得開，唔使估。
   call／mkImg 抽出嚟方便測試；正式用嗰陣係 callVision 同 canvas。 */
async function visSelfTest(call, mkImg, n){
  const img = mkImg(n);
  const t0 = Date.now();
  const ans = String(await call([{role:'user', content:[
      {type:'text', text:'呢張圖入面寫咗一個三位數字。淨係答個數字，唔好講其他嘢。'},
      {type:'image_url', image_url:{url:img}}]}]) || '');
  const ms = Date.now() - t0;
  const got = (ans.match(/\d{3}/) || [''])[0];
  return {ok:got === String(n), ans:ans.trim().slice(0, 120), ms:ms};
}
function visTestImg(n){
  const c = document.createElement('canvas');
  c.width = 360; c.height = 180;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 360, 180);
  x.fillStyle = '#111'; x.font = 'bold 110px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(String(n), 180, 95);
  return c.toDataURL('image/png');
}
if($('aiVisTest')) $('aiVisTest').onclick = async ()=>{
  const out = $('aiVisTestOut');
  const set = h => { if(out) out.innerHTML = h; };
  const c = cfg();
  const visM = String(c.visionModel || '').trim();
  if(!visM){ set('❌ 未填「睇相用嘅 Model」。'); return; }
  const list = visM.split(/[,，]/).map(function(s){ return s.trim(); }).filter(Boolean);
  const n = 100 + Math.floor(Math.random() * 900);
  const base = String(c.visionBase || '').trim(), key = String(c.visionKey || '').trim();
  set('⏳ 試緊 ' + esc(list[0]) + '（行 ' + esc(base || '同傾偈一樣嗰條線') + '）…');
  try{
    const r = await visSelfTest(function(msgs){
      return APP.callVision(msgs, {json:false, temp:0, max:200, noThink:true, base:base, apiKey:key}, list, null);
    }, visTestImg, n);
    set(r.ok
      ? ('✅ <b>睇到圖。</b>張圖寫住 ' + n + '，佢答「' + esc(r.ans) + '」（' + (r.ms / 1000).toFixed(1) + ' 秒）。條線同個 model 都冇問題。')
      : ('❌ <b>收到但冇望到。</b>張圖寫住 ' + n + '，佢答「' + esc(r.ans) + '」。'
         + '<br>即係條線通咗，但個 model 冇讀到張圖——多數係填咗個唔係睇圖嘅 model，或者經嘅中轉將張圖剷走咗。'));
  }catch(e){
    set('❌ <b>條線斷咗</b>：' + esc(String((e && e.message) || e)).slice(0, 400)
      + '<br>睇下「睇相專用 Base URL／Key」：留空＝同傾偈一樣嗰條線；直連 api.z.ai 喺瀏覽器度會死喺 CORS。');
  }
};
/* 「淨係試聽 Azure」：特登唔做 fallback。
   平時 ttsSpeak() 見到 Azure 出事會靜靜哋轉用瀏覽器內置語音，
   結果係「聽落有聲＝以為成功」，但其實把聲根本唔係曉曼。
   呢粒掣行嘅係赤裸版：成功就讀，失敗就寫低錯咗乜。 */
$('ttsAzTest').onclick = async ()=>{
  const c = cfg(); readTTSForm(c); cfgSave(c);
  const el = $('ttsAzDiag');
  const set = (html)=>{ if(el) el.innerHTML = html; };
  if(!c.ttsAzKey){ set('⚠ 未填 Azure Speech Key。留空嘅話一律用瀏覽器內置語音。'); return; }
  const voice = c.ttsAzVoice || 'zh-HK-HiuMaanNeural';
  const nm = ({'zh-HK-HiuMaanNeural':'曉曼','zh-HK-HiuGaaiNeural':'曉佳','zh-HK-WanLungNeural':'雲龍'})[voice] || voice;
  set('⏳ 用緊 region <b>' + esc(azRegion()) + '</b> 叫 <b>' + esc(nm) + '</b>…');
  ttsStop();
  const mySeq = TTSV.seq;
  const btn = $('ttsAzTest');
  /* ttsBtnReset() 讀 dataset.lab 嚟還原個字，冇就 fallback 做「🔊 讀」。
     呢粒掣唔係 makeTTSBtn() 整嘅，所以要自己記低個原本嘅 label，
     唔係讀完一次之後粒掣就會變咗「🔊 讀」，之後永遠搵唔返。 */
  if(!btn.dataset.lab) btn.dataset.lab = btn.textContent;
  try{
    await azureSpeak('你好，我叫' + nm + '。而家係 Azure 神經語音喺度讀緊，唔係你部機內置嗰把聲。',
                     btn, mySeq);
    set('✅ 成功。你而家聽到嗰把就係 <b>' + esc(nm) + '</b>（' + esc(voice) + ' · region ' + esc(azRegion()) + '）。'
      + '<br>如果聽唔到聲：iPad 側邊靜音掣／控制中心靜音一樣會冇聲。');
  }catch(err){
    ttsBtnReset(btn);
    set('❌ 用唔到 Azure：' + esc(String(err && err.message || err))
      + '<br>Key 應該係 84 個字元、得英文字母同數字。Region 要同你開 Speech service 嗰陣揀嗰個一模一樣。');
  }
};
$('aiSetSave').onclick = ()=>{
  const prov = $('aiProv').value;
  const c = cfg();
  c.prov = prov;
  c.kind = (PRESETS[prov]||{}).kind || 'openai';
  c.base = $('aiBase').value.trim();
  c.model = $('aiModel').value.trim();
  c.apiKey = $('aiKey').value.trim();
  c.jsonMode = $('aiJson').checked;
  readTTSForm(c);
  if(!c.base || !c.model){ setStatus('aiSetStatus','Base URL 同 Model 兩格都要填。', true); return; }
  cfgSave(c);
  hide('aiSetModal');
  try{ if(APP.syncChatTTSBtn) APP.syncChatTTSBtn(); }catch(e){}
  $('aiHint').textContent = '而家用緊：' + c.model;
  setStatus('aiStatus','設定儲好喇。可以開始講嘢。');
};
/* 頂嗰粒儲存掣直接叫返底嗰粒，唔好複製一份邏輯出嚟，兩份好快就會唔同步。 */
$('aiSetSaveTop').onclick = ()=>$('aiSetSave').click();
$('aiSetClear').onclick = async ()=>{
  if(await confirmBox('清除 API Key 同設定？（唔會影響你嘅日程同 Data Log）')){
    localStorage.removeItem(CFG_KEY);
    $('aiBase').value=''; $('aiModel').value=''; $('aiKey').value='';
    setStatus('aiSetStatus','清咗喇。');
  }
};
/* ---------- 關鍵字顏色設定畫面 ---------- */
let kwOpenPal = -1;                     /* 而家攤開緊邊一行嘅色盤 */
function renderKw(){
  const box = $('kwRows'); if(!box) return;
  const L = kwList();
  box.innerHTML = '';
  if(!L.length){ box.innerHTML = '<p class="subnote">一個關鍵字都冇。撳「＋ 加一個」或者「⚡ 用返預設」。</p>'; }
  L.forEach(function(item, i){
    const row = document.createElement('div');
    const line = document.createElement('div'); line.className = 'kwRow';

    const inp = document.createElement('input');
    inp.type = 'text'; inp.value = item.kw || ''; inp.placeholder = '例如：Charlotte';
    inp.oninput = ()=>{ const cur = kwList()[i]; if(!cur) return; cur.kw = inp.value; save(); paintPrev(); try{ renderCal(); }catch(e){} };
    line.appendChild(inp);

    const sw = document.createElement('button');
    sw.className = 'kwSw'; sw.style.background = item.color || '#888';
    sw.title = '撳一下揀顏色';
    sw.onclick = ()=>{ kwOpenPal = (kwOpenPal === i ? -1 : i); renderKw(); };
    line.appendChild(sw);

    const custom = document.createElement('input');
    custom.type = 'color'; custom.value = item.color || '#888888';
    custom.title = '自己揀一隻色';
    custom.style.cssText = 'width:34px;height:30px;padding:0;border:1px solid var(--line);border-radius:6px;cursor:pointer;flex:0 0 auto';
    custom.oninput = ()=>{ const cur = kwList()[i]; if(!cur) return; cur.color = custom.value; sw.style.background = custom.value;
                           save(); paintPrev(); try{ renderCal(); }catch(e){} };
    line.appendChild(custom);

    const del = document.createElement('button');
    del.className = 'btn danger'; del.textContent = '🗑'; del.style.padding = '4px 9px';
    del.onclick = ()=>{ kwList().splice(i,1); kwOpenPal = -1; save(); renderKw(); try{ renderCal(); }catch(e){} };
    line.appendChild(del);
    row.appendChild(line);

    if(kwOpenPal === i){
      const pal = document.createElement('div'); pal.className = 'kwPal';
      KW_PALETTE.forEach(function(col){
        const b = document.createElement('button');
        b.style.background = col;
        if((item.color||'').toLowerCase() === col.toLowerCase()) b.className = 'sel';
        b.title = col;
        b.onclick = ()=>{ const cur = kwList()[i]; if(!cur) return; cur.color = col; kwOpenPal = -1; save(); renderKw();
                          paintPrev(); try{ renderCal(); }catch(e){} };
        pal.appendChild(b);
      });
      row.appendChild(pal);
    }
    box.appendChild(row);
  });
  paintPrev();
}
function paintPrev(){
  const pv = $('kwPrev'); if(!pv) return;
  const L = kwList().filter(function(x){ return String(x.kw||'').trim(); });
  /* 用時間表上面真實嘅標題做預覽，撞唔到就用一句示範句 */
  const real = (state.events||[]).map(function(e){ return e.title||''; })
                 .filter(function(t){ return L.some(function(k){ return t.toLowerCase().indexOf(String(k.kw).toLowerCase())>=0; }); })
                 .slice(0,4);
  const lines = real.length ? real : ['婆婆帶Charlotte去佐敦', '做功課：Charlotte　大眾中文補充', '爸爸同Jasmine玩'];
  pv.innerHTML = lines.map(function(t){ return kwHtml(t); }).join('<br>');
}

/* ===== 🩺 機器自我檢查 =====
   iPad 冇 Mac 就開唔到 Safari console。所有診斷結果直接印落畫面，
   仲可以一撳複製，方便貼返出嚟俾人睇。 */
function selfCheck(){
  const L = [];
  const yn = function(b, bad){ return b ? (bad ? '⚠ 有' : '✓ 有') : (bad ? '✓ 冇' : '冇'); };
  L.push('【版本】build ' + (typeof BUILD !== 'undefined' ? BUILD : '（搵唔到——即係仲攞緊舊檔）') + (window.PLUS_BUILD ? ('　·　學霸引擎 ' + window.PLUS_BUILD) : '　·　學霸引擎（未開未載入）'));
  L.push('【模組】core:' + (APP._coreReady ? '✓' : '✗') + ' · personas:' + (APP._personasReady ? '✓' : '✗') + ' · ai-core:' + (APP._aiCoreReady ? '✓' : '✗') + ' · hw-planner:' + (APP._hwPlannerReady ? '✓' : '✗') + ' · chat-todo:' + (APP._chatTodoReady ? '✓' : '✗'));
  L.push('【擴充】s2t:' + (typeof window.s2tPure === 'function' ? '✓' : '✗') + ' · hub-story:' + (window.__hubStoryReady ? '✓' : '✗') + ' · book-reader:' + (typeof window.bookRenderShelf === 'function' ? '✓' : '✗'));
  L.push('【時間】' + new Date().toString().slice(0,24));
  L.push('【模式】' + (document.body.classList.contains('readonly') ? '訪客（Charlotte）' : '主人'));
  try{
    const u = auth.currentUser;
    L.push('【Google 登入】' + (u ? ('✓ ' + (u.email || u.uid.slice(0,8) + '…')) : '✗ 未登入'));
  }catch(e){ L.push('【Google 登入】查唔到：' + e.message); }
  try{
    const c = cfg();
    let host = '';
    try{ host = c.base ? new URL(c.base).host : '（未填）'; }catch(_e){ host = String(c.base||'').slice(0,40); }
    L.push('【傾偈】' + host + '　·　' + (c.model || '（未填 model）') + '　·　key ' + (c.apiKey ? '有' : '✗ 冇'));
    /* ⚠ 呢度嘅欄位名一定要同 cfgSave() 對得返。第一版寫錯咗做 visModel／visBase／visKey，
       結果永遠報「（未填）」，嚇死人。真正嘅名係 visionModel／visionBase／visionKey。 */
    const vm = String(c.visionModel||'').trim();
    L.push('【睇相】' + (c.visionBase ? (function(){ try{ return new URL(c.visionBase).host; }catch(_e){ return '(自訂)'; } })() : '同上')
           + '　·　' + (vm || '⚠ 未填——影相會用返傾偈嗰個型號，多數會失敗')
           + '　·　key ' + (c.visionKey ? '另有' : '同上')
           + '　·　每日上限 ' + (c.visionCap==null ? 20 : c.visionCap) + ' 次');
    try{
      const vs = APP.visCount ? APP.visCount() : {n:0};
      L.push('【睇相今日用咗】' + vs.n + '／' + ((APP.visCap && APP.visCap()) || '無限') + ' 次');
      L.push('【睇相之後轉文字】' + (APP.imgToTextOn && APP.imgToTextOn()
        ? '開　·　一張相最多望 ' + (APP.VIS_TR_CALLS || 2) + ' 次，之後行文字線'
        : '熄　·　每追問一轉都會再叫一次睇相 model，連人格設定一齊送'));
    }catch(e){}
    L.push('【回覆上限】' + (c.maxTok || '自動') + '（實際傾偈用 ' + (c.maxTok || CHAT_MAX_DEFAULT) + '）');
  }catch(e){ L.push('【設定】查唔到：' + e.message); }
  /* 阻唔阻住熄屏 */
  L.push('── 熄屏相關 ──');
  try{ L.push('相機 stream：' + yn(!!(APP.hasCamStream && APP.hasCamStream()), true)); }catch(e){}
  /* 開唔到相機喺 iPad 上面基本上冇得 debug（冇 console）。
     所以：部機支唔支援嗰幾個約束、有幾多個鏡頭、上次錯乜，全部印出嚟。 */
  try{
    const sc = (navigator.mediaDevices && navigator.mediaDevices.getSupportedConstraints)
             ? navigator.mediaDevices.getSupportedConstraints() : {};
    L.push('相機約束支援：facingMode=' + yn(!!sc.facingMode) +
           '　zoom=' + yn(!!sc.zoom) +
           '　focusMode=' + yn(!!sc.focusMode) +
           '　pointsOfInterest=' + yn(!!sc.pointsOfInterest));
    L.push('（focusMode 冇＝篤畫面對焦冇效，唔係壞咗，係部機唔俾網頁控制）');
  }catch(e){}
  try{ const _ce = APP.getCamLastErr && APP.getCamLastErr(); if(_ce) L.push('⚠ 上次開相機錯誤：' + _ce); }catch(e){}
  /* 跨 scope 攞唔到嘢嘅失敗次數。呢類嘢一向係靜靜雞死，唔數出嚟就永遠唔知。 */
  try{
    if(typeof SCOPE_FAIL !== 'undefined'){
      const ks = Object.keys(SCOPE_FAIL).filter(function(k){ return SCOPE_FAIL[k]; });
      L.push('內部呼叫失敗：' + (ks.length
        ? ('⚠ ' + ks.map(function(k){ return k + ' ' + SCOPE_FAIL[k] + ' 次'; }).join('　'))
        : '冇'));
    }
  }catch(e){}
  try{ const v = document.getElementById('camVid');
       L.push('camVid 駁住 stream：' + yn(!!(v && v.srcObject), true)); }catch(e){}
  try{ L.push('語音讀緊嘢：' + yn(!!(window.speechSynthesis && window.speechSynthesis.speaking), true)); }catch(e){}
  try{ L.push('TTS 計時器：' + yn(!!(typeof TTSV !== 'undefined' && TTSV && TTSV.keep), true)); }catch(e){}
  try{ L.push('TTS audio：' + yn(!!(typeof TTSV !== 'undefined' && TTSV && TTSV.audio), true)); }catch(e){}
  try{
    const ms = Array.prototype.slice.call(document.querySelectorAll('video,audio'))
      .filter(function(m){ return !m.paused || m.srcObject; });
    L.push('播緊嘅 video/audio：' + (ms.length ? ('⚠ ' + ms.length + ' 個') : '✓ 冇'));
  }catch(e){}
  L.push('Wake Lock API：呢個 app 完全冇用');
  /* 畫面 */
  L.push('── 畫面 ──');
  L.push('視窗 ' + window.innerWidth + '×' + window.innerHeight + '　·　dvh ' +
    (function(){ try{ return CSS.supports('height','1dvh') ? '支援' : '唔支援'; }catch(e){ return '?'; } })());
  L.push('斷點：' + (window.innerWidth <= 834 ? '手機／iPad 直度版' : '桌面版'));
  L.push('主畫面 App 模式：' + (window.navigator.standalone ? '⚠ 係（會另外 cache 一份）' : '唔係'));
  /* 儲存 */
  L.push('── 儲存 ──');
  try{ localStorage.setItem('_t','1'); localStorage.removeItem('_t'); L.push('localStorage：✓ 用得'); }
  catch(e){ L.push('localStorage：✗ 用唔到（' + e.message + '）'); }
  try{
    const _lgN = ((state.ai && state.ai.log) || []).length;
    const _lgTail = (currentUser && LogCloud.started && !LogCloud.allLoaded)
      ? '（已載入；雲端總數 ' + (LogCloud.total != null ? LogCloud.total : '未知') + '）' : '';
    L.push('行事曆項目：' + ((state.events||[]).length) + ' 條　·　Data Log：' + _lgN + ' 條' + _lgTail);
  }catch(e){}
  try{
    if(AI_LAST_USAGE){
      L.push('最近一次 API：入 ' + (AI_LAST_USAGE.prompt_tokens||0) +
        '（cache ' + ((AI_LAST_USAGE.prompt_tokens_details && AI_LAST_USAGE.prompt_tokens_details.cached_tokens)||0) +
        '）· 出 ' + (AI_LAST_USAGE.completion_tokens||0) + '　·　' + (AI_LAST_MODEL||''));
    }else L.push('最近一次 API：仲未 call 過');
  }catch(e){}
  L.push('【網址】' + location.href);
  return L.join('\n');
}
$('btnSelfCheck').onclick = ()=>{
  const box = $('selfCheckOut');
  box.textContent = selfCheck();
  box.style.display = '';
  $('btnSelfCopy').style.display = '';
};
if($('btnAuDiag')) $('btnAuDiag').onclick = ()=>{
  if(typeof window.openBookAudioDiag === 'function') window.openBookAudioDiag();
  else toast('聲音測試工具未載入');
};
$('btnSelfCopy').onclick = async ()=>{
  const t = $('selfCheckOut').textContent || '';
  try{ await navigator.clipboard.writeText(t); toast('複製咗，貼去邊度都得'); }
  catch(e){
    /* iPad Safari 有時唔准 clipboard，退返去「幫你揀晒佢」 */
    try{
      const r = document.createRange(); r.selectNodeContents($('selfCheckOut'));
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      toast('揀晒喇，長撳→拷貝');
    }catch(_e){ toast('複製唔到，請自己揀返'); }
  }
};
/* 測試嗰陣好易食晒額度。呢兩粒掣淨係主人見到，撳一撳就歸零重來。 */
$('camReset').onclick = async ()=>{
  if(!(await confirmBox('將今日功課時段嘅相機額度歸零？\n（同時會解鎖相機、清走凍結）'))) return;
  const c = APP.camState ? APP.camState() : {};
  c.hw = 0; c.warn = 0; c.lock = false; c.freezeUntil = 0; c.lockAt = ''; c.lockWhy = '';
  save();
  try{ openSet(); }catch(e){}
  toast('相機額度歸零咗，今日可以重新影 ' + (APP.camDailyN ? APP.camDailyN() : 20) + ' 張');
};
/* ⚠ 10-22b：以前上限淨係撳最底「儲存」先存。William 填咗 0／200 之後撳「歸零」，openSet() 由舊設定重新填返個格，
   佢填嗰個數就冇咗——跟住次次撞 20。而家一改即存，歸零之前都會先存。 */
function visCapSaveField(){
  const f = $('aiVisionCap'); if(!f) return;
  const c = cfg();
  c.visionCap = f.value.trim() === '' ? 20 : Math.max(0, parseInt(f.value, 10) || 0);
  cfgSave(c);
  if($('aiVisionUsed')){ const o = APP.visCount ? APP.visCount() : {n:0}, cap = APP.visCap ? APP.visCap() : 0;
    $('aiVisionUsed').textContent = '今日用咗 ' + o.n + ' 次' + (cap ? '／上限 ' + cap : '（冇上限）') + '　✓ 已存'; }
}
if($('aiVisionCap')) $('aiVisionCap').onchange = visCapSaveField;
$('visReset').onclick = async ()=>{
  visCapSaveField();
  if(!(await confirmBox('將「每日最多睇幾多次相」嘅計數歸零？\n（呢個係每部機自己計嘅，只影響你而家部機）'))) return;
  try{ localStorage.removeItem(APP.VIS_CAP_KEY || 'diarycal_vision_count'); }catch(e){}
  try{ openSet(); }catch(e){}
  toast('睇相次數歸零咗（呢部機）');
};
$('aiCamUnlock').onclick = async ()=>{
  if(await confirmBox('解鎖相機？\n建議解鎖之前同 Charlotte 傾一傾，講返點解會鎖咗。')){
    if(APP.camUnlock) APP.camUnlock(); $('aiCamState').textContent = '相機正常。今日功課時段影咗 0 張。';
    $('aiCamUnlock').style.display = 'none';
  }
};

$('btnKw').onclick = ()=>{ kwOpenPal = -1; renderKw(); show('kwModal'); };
/* 改完關鍵字：剔咗嘅字可能已經改名或者刪走，要清走殘留，
   唔好留住一個篩緊但已經唔存在嘅字，否則會變成「乜都唔顯示」而又搵唔到原因。 */
function kfPrune(){
  const live = kwList().map(function(x){ return String((x&&x.kw)||'').trim(); }).filter(Boolean);
  kwFilter.kws = (kwFilter.kws||[]).filter(function(k){ return live.indexOf(k) >= 0; });
  kfSave(); kfSyncBtn();
}
$('kwClose').onclick = ()=>{ kfPrune(); hide('kwModal'); try{ renderCal(); }catch(e){} };
$('kwAdd').onclick = ()=>{ kwList().push({kw:'', color:KW_PALETTE[kwList().length % KW_PALETTE.length]});
                           kwOpenPal = kwList().length-1; save(); renderKw(); };
/* ---------- 🔎 篩選 UI ---------- */
function kfUniq(){
  /* 同一隻色可能有幾個關鍵字（爸爸／爹哋都係橙色）。撳一個就當揀晒同色嗰組，
     因為佢心入面「橙色＝爸爸」係一件事，唔係兩件。 */
  const out = [], seen = {};
  kwList().forEach(function(x){
    const kw = String((x&&x.kw)||'').trim(); if(!kw) return;
    const c = String((x&&x.color)||'').toLowerCase();
    if(seen[c] != null){ out[seen[c]].kws.push(kw); out[seen[c]].name += '／' + kw; return; }
    seen[c] = out.length;
    out.push({color:x.color, name:kw, kws:[kw]});
  });
  return out;
}
function kfCount(kws){
  const low = kws.map(function(k){ return k.toLowerCase(); });
  return (state.events||[]).filter(function(e){
    const t = String((e&&e.title)||'').toLowerCase();
    return low.some(function(k){ return t.indexOf(k) >= 0; });
  }).length;
}
function renderKf(){
  const box = $('kfRows'); if(!box) return;
  box.innerHTML = '';
  const groups = kfUniq();
  if(!groups.length){
    box.innerHTML = '<p class="subnote">仲未設定關鍵字。撳下面「🎨 去改關鍵字同顏色」先加幾個（例如 Charlotte、Jasmine）。</p>';
  }
  groups.forEach(function(g){
    const on = g.kws.some(function(k){ return (kwFilter.kws||[]).indexOf(k) >= 0; });
    const row = document.createElement('label');
    row.className = 'kfRow' + (on ? ' on' : '');
    row.innerHTML = '<input type="checkbox"' + (on ? ' checked' : '') + '>' +
                    '<span class="kfDot" style="background:' + esc(g.color||'#888') + '"></span>' +
                    '<span class="kfName" style="color:' + esc(g.color||'') + '">' + esc(g.name) + '</span>' +
                    '<span class="kfCnt">' + kfCount(g.kws) + ' 個項目</span>';
    row.querySelector('input').onchange = (ev)=>{
      const keep = (kwFilter.kws||[]).filter(function(k){ return g.kws.indexOf(k) < 0; });
      kwFilter.kws = ev.target.checked ? keep.concat(g.kws) : keep;
      kwFilter.on = true;
      kfSave(); renderKf(); kfSyncBtn(); try{ renderCal(); }catch(e){}
    };
    box.appendChild(row);
  });
  const hint = $('kfHint');
  if(hint){
    const n = (kwFilter.kws||[]).length;
    hint.textContent = !kwFilter.on ? '而家冇篩選，全部項目都顯示緊。'
      : (!n ? '一個都未剔——等於冇篩選，全部照顯示。' : '而家淨係顯示撞到嗰 ' + n + ' 個關鍵字嘅項目。');
  }
  const kn = $('kfKeepNone'); if(kn) kn.checked = !!kwFilter.keepNone;
}
function kfSyncBtn(){
  const b = $('kwFilterBtn'); if(!b) return;
  const n = (kwFilter.kws||[]).length;
  const on = kwFilter.on && n > 0;
  b.classList.toggle('on', on);
  b.innerHTML = on ? '🔎 篩選緊<span class="kfN">' + n + '</span>' : '🔎 篩選';
  b.title = on ? '而家淨係顯示部分項目。撳一下開設定，或者用 Shift 撳一下即刻 show 返晒全部。' 
              : '淨係顯示含有指定關鍵字嘅項目';
}
$('kwFilterBtn').onclick = (e)=>{
  /* Shift＋撳＝即開即關，唔使入 modal。日常最常做嘅就係呢個動作。 */
  if(e.shiftKey && (kwFilter.kws||[]).length){
    kwFilter.on = !kwFilter.on; kfSave(); kfSyncBtn();
    try{ renderCal(); }catch(e2){}
    toast(kwFilter.on ? '篩選開咗' : 'show 返晒全部');
    return;
  }
  if(!kwFilter.on) kwFilter.on = true;
  renderKf(); kfSyncBtn(); show('kfModal');
};
$('kfAll').onclick = ()=>{
  kwFilter.kws = kfUniq().reduce(function(a,g){ return a.concat(g.kws); }, []);
  kwFilter.on = true; kfSave(); renderKf(); kfSyncBtn(); try{ renderCal(); }catch(e){}
};
$('kfNone').onclick = ()=>{ kwFilter.kws = []; kfSave(); renderKf(); kfSyncBtn(); try{ renderCal(); }catch(e){} };
$('kfKeepNone').onchange = (e)=>{ kwFilter.keepNone = e.target.checked; kfSave(); renderKf(); try{ renderCal(); }catch(e2){} };
$('kfOff').onclick = ()=>{ kwFilter.on = false; kfSave(); kfSyncBtn(); try{ renderCal(); }catch(e){} hide('kfModal'); toast('show 返晒全部'); };
$('kfDone').onclick = ()=>hide('kfModal');
$('kfMore').onclick = ()=>{ hide('kfModal'); $('btnKw').click(); };
kfSyncBtn();

$('kwSeed').onclick = ()=>{ state.kwColors = KW_DEFAULT.map(function(x){ return {kw:x.kw, color:x.color}; });
                            kwOpenPal = -1; save(); renderKw(); try{ renderCal(); }catch(e){} };
$('kwClear').onclick = async ()=>{
  if(await confirmBox('確定清走全部關鍵字顏色？時間表標題會變返普通黑色。')){
    state.kwColors = []; kwOpenPal = -1; save(); renderKw(); try{ renderCal(); }catch(e){}
  }
};

$('aiTest').onclick = async ()=>{
  const c = cfg();
  c.prov = $('aiProv').value;
  c.kind = (PRESETS[c.prov]||{}).kind || 'openai';
  c.base = $('aiBase').value.trim();
  c.model = $('aiModel').value.trim();
  c.apiKey = $('aiKey').value.trim();
  c.jsonMode = $('aiJson').checked;
  readTTSForm(c);
  cfgSave(c);
  if(!c.base || !c.model){ setStatus('aiSetStatus','Base URL 同 Model 都要填先測到。', true); return; }
  setStatus('aiSetStatus','試緊連線…', false, true);
  try{
    const r = await callAI([{role:'user', content:'一隻蝸牛爬三米高嘅井，日爬兩米夜跌一米，要幾多日先出到嚟？先諗清楚，最後淨係答個數字。'}],
                           {temp:0, max:8000});
    const got = String(AI_LAST_REASON||'');
    let line2;
    if(got){
      line2 = '🧠 推理：收到，' + got.length + ' 個字。思考記錄會錄得到。';
    }else if(c.noThink){
      line2 = '🧠 推理：收唔到 —— 因為你剔咗「關閉 AI 內部思考」。想錄思考記錄就要撳走佢。';
    }else{
      line2 = '🧠 推理：收唔到。個供應商冇回 reasoning_content，content 入面亦都冇 <think>。'
            + '　線路＝' + (c.kind||'openai') + '　Model＝' + (c.model||'?')
            + '。可能係呢條線路唔支援，或者要換返標準嗰個 endpoint。';
    }
    setStatus('aiSetStatus','✅ 連線成功！AI 覆咗：'+short(r,60)+'\n'+line2);
  }catch(err){
    setStatus('aiSetStatus','❌ 連唔到。\n'+err.message, true);
  }
};

/* ---------- 10. Undo/Redo 快捷鍵 + 按鈕 ---------- */
/* 用返 HTML 已經有嘅 #btnUndo / #btnRedo，唔好再動態整多粒 */
undoBtn = $('btnUndo');
undoBtn.innerHTML = '↩ 復原 <span style="font-size:10px;opacity:.6">Ctrl+Z</span>';
undoBtn.style.fontSize = '12px';
undoBtn.disabled = true;
undoBtn.title = '復原上一步（Ctrl+Z）';
undoBtn.onclick = doUndo;
undoBtn.style.display = '';

redoBtn = $('btnRedo');
redoBtn.innerHTML = '↪ 重做 <span style="font-size:10px;opacity:.6">Ctrl+Y</span>';
redoBtn.style.fontSize = '12px';
redoBtn.disabled = true;
redoBtn.title = '重做（Ctrl+Y 或 Ctrl+Shift+Z）';
redoBtn.onclick = doRedo;
redoBtn.style.display = '';

document.addEventListener('keydown', e=>{
  if(!(e.ctrlKey||e.metaKey)) return;
  const tag = (e.target.tagName||'').toLowerCase();
  if(tag==='input' || tag==='textarea') return; /* 喺輸入框打字唔觸發 */
  const k = e.key.toLowerCase();
  if(k==='z' && !e.shiftKey){ e.preventDefault(); doUndo(); }
  if(k==='y' || (k==='z' && e.shiftKey)){ e.preventDefault(); doRedo(); }
});


/* ===== 📋 複製輔助函式 ===== */
/* 複製純文字到 clipboard（多重 fallback） */
async function copyPlainText(text){
  text = String(text||'');
  if(navigator.clipboard && navigator.clipboard.writeText){
    try{ await navigator.clipboard.writeText(text); return true; }catch(e){}
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position='fixed'; ta.style.left='-9999px'; ta.style.top='0';
  document.body.appendChild(ta); ta.focus(); ta.select();
  let ok=false; try{ ok=document.execCommand('copy'); }catch(e){}
  ta.remove(); return ok;
}

/* 複製富格式 HTML 到 clipboard（俾 Word 貼上保留格式）
   優先使用 async Clipboard API (ClipboardItem)，唔得就 fallback 去 Selection + execCommand */
async function copyRichForWord(html, plainText){
  if(navigator.clipboard && navigator.clipboard.write && typeof ClipboardItem!=='undefined'){
    try{
      const item = new ClipboardItem({
        'text/html': new Blob([html], {type:'text/html'}),
        'text/plain': new Blob([plainText||html], {type:'text/plain'})
      });
      await navigator.clipboard.write([item]);
      return true;
    }catch(e){ /* fallback below */ }
  }
  /* fallback：用隱藏 div + Selection + execCommand('copy') 可以保留 HTML 格式 */
  const div = document.createElement('div');
  div.style.position='fixed'; div.style.left='-9999px'; div.style.top='0';
  div.innerHTML = html;
  document.body.appendChild(div);
  const sel = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(div);
  sel.removeAllRanges(); sel.addRange(range);
  let ok=false; try{ ok=document.execCommand('copy'); }catch(e){}
  sel.removeAllRanges(); div.remove();
  return ok;
}

/* 將 Markdown 轉做 Word 友善嘅 HTML（加 inline style 令表格、標題喺 Word 顯示靚啲） */
function mdToWordHtml(md){
  let html = mdToHtml(md);
  /* 表格加 border inline style（Word 需要） */
  html = html.replace(/<table>/g, '<table style="border-collapse:collapse;border:1px solid #333;">');
  html = html.replace(/<th>/g, '<th style="border:1px solid #333;padding:4px 8px;background:#e3f0ea;">');
  html = html.replace(/<td>/g, '<td style="border:1px solid #333;padding:4px 8px;">');
  /* 標題加 size */
  html = html.replace(/<h1>/g, '<h1 style="font-size:18pt;">');
  html = html.replace(/<h2>/g, '<h2 style="font-size:15pt;">');
  html = html.replace(/<h3>/g, '<h3 style="font-size:13pt;">');
  /* 包一層 body style */
  return '<div style="font-family:\'Noto Sans TC\',\'Microsoft JhengHei\',sans-serif;font-size:12pt;line-height:1.75;color:#20291f;">' + html + '</div>';
}

/* 將 Markdown 轉做 WhatsApp 訊息格式
   WhatsApp 支援：*粗體*、_斜體_、~刪除線~、`等寬`、```區塊```
   唔支援：標題（用 *粗體* 代替）、表格（轉做 ｜ 分隔純文字） */
function mdToWhatsApp(md){
  if(!md) return '';
  const lines = md.split('\n');
  const out = [];
  for(let i=0; i<lines.length; i++){
    let ln = lines[i];
    /* 跳過表格分隔行（|---|---|） */
    if(/^\s*\|[\s\-:|]+\|\s*$/.test(ln)) continue;
    let m;
    /* 標題 → *粗體* */
    if((m = ln.match(/^(#{1,6})\s+(.*)$/))){
      ln = '*' + m[2].trim() + '*';
    }
    /* 表格行 → 用 ｜ 分隔 */
    else if(/^\s*\|.*\|\s*$/.test(ln)){
      const cells = ln.trim().replace(/^\||\|$/g,'').split('|').map(c=>c.trim()).filter(c=>c!=='');
      ln = cells.join(' ｜ ');
    }
    /* 無序列表 - 或 * → • */
    else if(/^\s*[-*]\s+/.test(ln)){
      ln = ln.replace(/^\s*[-*]\s+/, '• ');
    }
    /* 行內格式轉換 */
    /* 粗體 **text** → *text*（WhatsApp 粗體）
       修正：原本轉完之後個 *text* 會即刻被下面條斜體 regex 再食一次，變咗 _text_，
       即係所有粗體都會無端端變晒斜體。而家先換做一個唔會撞嘅 placeholder。 */
    ln = ln.replace(/\*\*(.+?)\*\*/g, '\u0000$1\u0000');
    /* 斜體 *text*（單星號）→ _text_（WhatsApp 斜體） */
    ln = ln.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1_$2_');
    ln = ln.replace(/\u0000/g, '*');
    /* 刪除線 ~~text~~ → ~text~ */
    ln = ln.replace(/~~(.+?)~~/g, '~$1~');
    /* 連結 [text](url) → text (url) */
    ln = ln.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)');
    out.push(ln);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/* =========================================================
   🔊 TTS（文字轉語音）— 廣東話
   渠道 1（預設，免費）：瀏覽器內置 Web Speech API
     · Edge / Windows：Microsoft HiuMaan、HiuGaai Online (Natural) — 正宗廣東話
     · iPhone / iPad Safari：Sinji（粵語）
     · Android Chrome：Google 粵語（香港）
     · 桌面 Chrome：多數淨係得普通話音，讀廣東話字會怪怪哋
   渠道 2（選擇性）：Azure Speech REST，zh-HK-HiuMaanNeural 等神經語音，
     每月 50 萬字免費，任何瀏覽器一樣靚聲。
   註：Edge 嗰啲 Natural 語音喺 Edge 瀏覽器度本身就攞得到，唔使駁 server；
       想喺 Chrome 都用到微軟語音，就要行渠道 2（官方 Azure）。
========================================================= */
const TTSV = {list:[], btn:null, audio:null, keep:0, seq:0,
              paused:false, pause:null, resume:null, pauseBtn:null, srcEl:null,
              prog:null};
/* 讀到邊？俾人掛個 callback 上嚟跟住 highlight。
   idx ＝ 讀緊嗰個字喺 plain 入面嘅位置；idx < 0 ＝ 停咗／讀完。
   ⚠ 呢個 callback 唔准掟嘢出嚟——佢喺 audio 個 timeupdate 度行，
     一秒好幾次，炸咗就會連把聲都停埋。 */
function ttsProg(idx, plain){
  try{ if(typeof TTSV.prog === 'function') TTSV.prog(idx, plain || ''); }catch(e){}
}

function ttsSupported(){ return (typeof window!=='undefined') && ('speechSynthesis' in window); }
function ttsLoadVoices(){
  if(!ttsSupported()) return [];
  TTSV.list = window.speechSynthesis.getVoices() || [];
  return TTSV.list;
}
function isYueVoice(v){
  return /^(zh[-_]?(hk|yue)|yue)/i.test(v.lang||'')
      || /粵|粤|廣東|广东|香港|cantonese|hiumaan|hiugaai|wanlung|sin[\s_-]?ji|tracy|danny/i.test(v.name||'');
}
/* 邊一嚿字係普通話（第 13 條嗰個例外先會出現）。靠字眼，唔靠估：
   見到廣東話嘅字就一定當廣東話；兩個以上普通話記號、而且一個廣東話記號都冇，先當普通話。
   寧願當錯做廣東話（同以前一模一樣），都好過將廣東話讀成普通話。 */
function ttsIsPth(s){
  const x = String(s || '');
  if(/[嘅嘢佢哋咗喺咩喎㗎喇囉啲冇乜嚟諗郁攞掂]/.test(x)) return false;
  if(/唔[係好使得識該]/.test(x)) return false;
  return ((x.match(/[的了是不她們麼嗎沒]|什麼|怎麼|這個|那個|為什麼/g) || []).length >= 2);
}
/* 普通話嗰把聲。iPad 內置通常有 Ting-Ting（zh-CN）；搵唔到就用返原本嗰把，唔會冇聲。 */
function pickPthVoice(){
  const vs = ttsLoadVoices();
  return vs.filter(function(v){ return /^zh[-_]?(cn|hans)/i.test(v.lang || ''); })[0]
      || vs.filter(function(v){ return /^zh[-_]?tw/i.test(v.lang || ''); })[0]
      || null;
}
function pickVoice(){
  const c = cfg(), vs = ttsLoadVoices();
  if(c.ttsVoice){
    const hit = vs.filter(function(v){ return v.voiceURI===c.ttsVoice || v.name===c.ttsVoice; })[0];
    if(hit) return hit;
  }
  const yue = vs.filter(isYueVoice);
  if(yue.length){
    yue.sort(function(a,b){
      return (/(natural|online)/i.test(b.name)?1:0) - (/(natural|online)/i.test(a.name)?1:0);
    });
    return yue[0];
  }
  return vs.filter(function(v){ return /^zh[-_]?tw/i.test(v.lang); })[0]
      || vs.filter(function(v){ return /^zh/i.test(v.lang); })[0]
      || null;
}

/* Markdown → 讀得出口嘅純文字 */
function mdToPlain(md){
  let s = String(md||'');
  s = s.replace(/```[\s\S]*?```/g,'（呢度有段程式碼，略過）');
  s = s.replace(/`([^`]+)`/g,'$1');
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g,'');
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/g,'$1');
  s = s.replace(/^\s{0,3}#{1,6}\s*/gm,'');
  s = s.replace(/^\s*>\s?/gm,'');
  s = s.replace(/^\s*[-*+]\s+/gm,'');
  s = s.replace(/^\s*\d+[.)]\s+/gm,'');
  s = s.replace(/^\s*\|?[\s:|-]{5,}\|?\s*$/gm,'');
  s = s.replace(/\|/g,'、');
  s = s.replace(/\*\*([^*]+)\*\*/g,'$1').replace(/\*([^*]+)\*/g,'$1').replace(/~~([^~]+)~~/g,'$1');
  s = s.replace(/[*_#>]/g,' ');
  /* 「my/her/their」讀出嚟會變成「my 斜線 her 斜線 their」，細路完全唔知你講乜。
     字同字之間嘅斜線一律轉做頓號。行三次係為咗 a/b/c 呢類連環斜線。
     https:// 唔會中，因為斜線前面係冒號，唔喺個字元類入面。 */
  for(let _k = 0; _k < 3; _k++){
    s = s.replace(/([A-Za-z\u4e00-\u9fff])\s*\/\s*([A-Za-z\u4e00-\u9fff])/g, '$1、$2');
  }
  try{ s = s.replace(/[\u{1F300}-\u{1FAFF}\u{2190}-\u{27BF}\u{FE0F}\u{2B00}-\u{2BFF}]/gu,''); }catch(e){}
  s = s.replace(/\n{2,}/g,'\n').replace(/[ \t]{2,}/g,' ');
  return s.trim();
}

/* 斬短啲，Chrome 一句太長會唔記得讀埋落去 */
function ttsChunks(s, n){
  n = n || 140;
  const out = []; let buf = '';
  const push = function(){ if(buf.trim()) out.push(buf.trim()); buf=''; };
  for(let i=0;i<s.length;i++){
    const ch = s[i];
    buf += ch;
    if(/[。！？；\n!?;]/.test(ch) && buf.length>=16) push();
    else if(buf.length>=n && /[，、,.\s）)」』]/.test(ch)) push();
    else if(buf.length>=Math.round(n*1.8)) push();
  }
  push();
  return out;
}

function ttsBtnReset(btn){
  if(!btn) return;
  btn.classList.remove('speaking');
  btn.textContent = btn.dataset.lab || '🔊 讀';
}
/* ── ⏸ 暫停／▶ 繼續 ──
   兩個引擎各自將自己嘅暫停方法掛上 TTSV.pause／TTSV.resume：
   · Azure：<audio> 原生 pause()/play()，位置一格都唔會走。
   · 瀏覽器內置：speechSynthesis.pause() 喺 Chrome 出晒名唔可靠（成日當咗 stop、resume 冇反應），
     所以改用「記住讀到邊一句 → cancel → 繼續嗰陣由嗰句重新讀起」，粒粒平台都食得開。 */
function ttsKillPauseBtn(){
  if(TTSV.pauseBtn){ try{ TTSV.pauseBtn.remove(); }catch(e){} TTSV.pauseBtn = null; }
  TTSV.paused = false; TTSV.pause = null; TTSV.resume = null;
}
function ttsAddPauseBtn(btn){
  if(!btn || !btn.parentNode) return;
  const p = document.createElement('button');
  /* 跟返隔籬粒掣嘅樣（chatCopyBtn／say／btn），擺喺邊度都唔會突兀 */
  p.className = btn.className.replace(/\bspeaking\b/,'').trim() || 'chatCopyBtn';
  p.type = 'button';
  p.textContent = '⏸ 暫停';
  p.title = '暫停朗讀；再撳一次由暫停嗰度繼續，唔使由頭聽過';
  p.onclick = function(e){
    e.stopPropagation(); e.preventDefault();
    if(TTSV.paused){
      TTSV.paused = false;
      if(TTSV.resume) TTSV.resume();
      p.textContent = '⏸ 暫停';
    } else {
      TTSV.paused = true;
      if(TTSV.pause) TTSV.pause();
      p.textContent = '▶ 繼續';
    }
  };
  btn.insertAdjacentElement('afterend', p);
  TTSV.pauseBtn = p;
}

/* ── 撳邊隻字就由嗰隻字讀起 ──
   讀緊嗰陣成段字變成可以撳：用 caretRangeFromPoint 搵返你撳嗰一點對應住邊個字，
   再將「由嗰個字到結尾」嘅文字重新掟去讀。 */
function ttsTextFromPoint(el, x, y){
  let node = null, off = 0;
  try{
    if(document.caretRangeFromPoint){
      const r = document.caretRangeFromPoint(x, y);
      if(r){ node = r.startContainer; off = r.startOffset; }
    } else if(document.caretPositionFromPoint){
      const p = document.caretPositionFromPoint(x, y);
      if(p){ node = p.offsetNode; off = p.offset; }
    }
  }catch(e){}
  if(!node || !el.contains(node)) return '';
  if(node.nodeType === 1){ node = node.childNodes[off] || node; off = 0; }
  if(!node) return '';
  let started = false, out = '';
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
  while(w.nextNode()){
    const n = w.currentNode;
    /* 摺埋嘅推理過程唔係答案嘅一部分，跳位嗰陣唔好讀埋佢 */
    if(n.parentNode && n.parentNode.closest && n.parentNode.closest('.chatThinkKeep')) continue;
    if(started){ out += n.nodeValue; continue; }
    if(n === node){ started = true; out += String(n.nodeValue||'').slice(off); }
    else if(node.nodeType !== 3){
      const cmp = node.compareDocumentPosition(n);
      if(cmp & (Node.DOCUMENT_POSITION_CONTAINED_BY | Node.DOCUMENT_POSITION_FOLLOWING)){
        started = true; out += n.nodeValue;
      }
    }
  }
  return out;
}
let _ttsSeekHinted = false;
function ttsSeekClick(ev){
  const el = TTSV.srcEl;
  if(!el) return;
  /* 連結、掣、推理摺頁——呢啲照原本嘅功能行，唔好搶咗嚟做跳位 */
  if(ev.target && ev.target.closest && ev.target.closest('a,button,summary,.chatThinkKeep,img')) return;
  const rest = ttsTextFromPoint(el, ev.clientX, ev.clientY);
  if(!rest || !rest.trim()) return;
  ev.preventDefault(); ev.stopPropagation();
  const btn = TTSV.btn;
  ttsStop();
  ttsStart(mdToPlain(rest), btn, el);
}
function ttsAttachSeek(el){
  ttsDetachSeek();
  if(!el) return;
  TTSV.srcEl = el;
  el.classList.add('ttsSeek');
  el.addEventListener('click', ttsSeekClick, true);
  if(!_ttsSeekHinted){
    _ttsSeekHinted = true;
    try{ toast('💡 讀緊嘅時候，撳段字入面任何一隻字，就會由嗰隻字讀起'); }catch(e){}
  }
}
function ttsDetachSeek(){
  if(TTSV.srcEl){
    try{
      TTSV.srcEl.classList.remove('ttsSeek');
      TTSV.srcEl.removeEventListener('click', ttsSeekClick, true);
    }catch(e){}
  }
  TTSV.srcEl = null;
}

function ttsStop(){
  TTSV.seq++;
  ttsProg(-1, '');
  if(ttsSupported()){ try{ window.speechSynthesis.cancel(); }catch(e){} }
  if(TTSV.audio){ try{ TTSV.audio.pause(); }catch(e){} TTSV.audio = null; }
  if(TTSV.keep){ clearInterval(TTSV.keep); TTSV.keep = 0; }
  ttsKillPauseBtn();
  ttsDetachSeek();
  ttsBtnReset(TTSV.btn);
  TTSV.btn = null;
}

function webSpeak(plain, btn, mySeq){
  if(!ttsSupported()){
    alert('你部機／個瀏覽器唔支援語音朗讀。試下用 Chrome、Edge 或者 Safari，或者喺設定入面填 Azure key。');
    ttsBtnReset(btn); if(TTSV.btn===btn) TTSV.btn=null;
    ttsKillPauseBtn(); ttsDetachSeek();
    return;
  }
  const c = cfg();
  const v = pickVoice();
  let pv = null;                                    /* 普通話嗰把，第一次用到先搵 */
  const rate = parseFloat(c.ttsRate||'1') || 1;
  const chunks = ttsChunks(plain);
  let i = 0, chunkAt = 0;

  const clearWatch = function(){ if(TTSV.keep){ clearInterval(TTSV.keep); TTSV.keep = 0; } };
  const finish = function(){
    clearWatch();
    ttsProg(-1, '');
    ttsBtnReset(btn);
    if(TTSV.btn===btn) TTSV.btn = null;
    ttsKillPauseBtn();
    ttsDetachSeek();
  };

  const next = function(){
    clearWatch();
    if(mySeq !== TTSV.seq) return;                  /* 已經撳咗停 */
    if(TTSV.paused) return;                         /* 暫停緊：企喺度等 resume */
    if(i >= chunks.length){ finish(); return; }

    const text = chunks[i++];
    /* 每一嚿嘅起點：由上一嚿收尾嗰度搵起，唔會俾重複嘅句子搞亂。 */
    const base = Math.max(0, plain.indexOf(text, chunkAt));
    chunkAt = base + text.length;
    ttsProg(base, plain);
    const u = new SpeechSynthesisUtterance(text);
    u.onboundary = function(ev){
      if(mySeq !== TTSV.seq) return;
      ttsProg(base + (ev && ev.charIndex || 0), plain);
    };
    /* 逐嚿睇：佢叫個 AI 講普通話嗰段，就用普通話嗰把聲讀。 */
    const pth = ttsIsPth(text);
    if(pth && !pv) pv = pickPthVoice();
    const vv = (pth && pv) ? pv : v;
    if(vv){ u.voice = vv; u.lang = vv.lang; } else { u.lang = pth ? 'zh-CN' : 'zh-HK'; }
    u.rate = rate; u.pitch = 1; u.volume = 1;

    let done = false;
    const go = function(hard){
      if(done) return;
      done = true;
      clearWatch();
      if(hard){ try{ window.speechSynthesis.cancel(); }catch(e){} }
      setTimeout(next, hard ? 140 : 0);
    };
    u.onend   = function(){ go(false); };
    u.onerror = function(){ go(true); };

    const t0  = Date.now();
    /* 中文 TTS 大概 3～4 個字／秒，加 3 秒緩衝做上限 */
    const est = Math.max(5000, Math.round(text.length * 330 / rate) + 3000);
    try{ window.speechSynthesis.speak(u); }catch(e){ go(true); return; }

    /* ── 睇門口 ──
       ① Chrome（尤其 Windows）自 2025 年起有 bug：Google 語音唔會 fire onend，
          所以淨係識讀第一句就死機。→ 見到 speaking 變返 false 就自己行下一句。
       ② Chrome 另一個老 bug：讀夠 15 秒左右會自己收聲 → 定時 resume 頂住。
       ③ 真係卡死（speaking 一直 true）→ 夠鐘就 cancel 咗佢再讀下一句。 */
    let saw = false;
    TTSV.keep = setInterval(function(){
      if(mySeq !== TTSV.seq || TTSV.paused){ clearWatch(); return; }
      const el = Date.now() - t0;
      let speaking = false, pending = false;
      try{ speaking = !!window.speechSynthesis.speaking; pending = !!window.speechSynthesis.pending; }catch(e){}
      if(speaking){ saw = true; try{ window.speechSynthesis.resume(); }catch(e){} }
      /* 見過佢開始講、而家又停咗 → 即係讀完但 onend 冇 fire，照行下一句 */
      if(saw && !speaking && !pending){ go(false); return; }
      /* 由頭到尾都冇開始講（俾人擋咗 / 語音載入唔到）→ 等夠 2 秒就過下一句 */
      if(!saw && el > 1400 && !speaking && !pending){ go(false); return; }
      if(el > est){ go(true); return; }                              /* 卡死，硬過下一句 */
    }, 200);
  };

  /* 暫停＝記住而家讀緊第幾句，cancel 咗佢；繼續＝由嗰句重新讀起 */
  TTSV.pause = function(){
    clearWatch();
    try{ window.speechSynthesis.cancel(); }catch(e){}
    i = Math.max(0, i - 1);
  };
  TTSV.resume = function(){ next(); };

  setTimeout(next, 60);
}

/* Region 正規化。
   點解要有呢樣嘢：Region 留空原本會令成個 Azure 分支跳過（條件係 key && reg），
   即係填晒 key 都仲係用返瀏覽器內置語音，用戶完全唔知發生咩事。
   而家：留空 → 當 eastasia；貼咗成條 portal 網址（https://eastasia.api.cognitive.microsoft.com/）
   → 自動抽返 eastasia 出嚟。 */
function azRegion(){
  let r = String(cfg().ttsAzReg||'').trim().toLowerCase();
  if(!r) return 'eastasia';
  const m = r.match(/^https?:\/\/([a-z0-9-]+)\./);      /* 成條 URL → 攞第一段 */
  if(m) r = m[1];
  r = r.replace(/^https?:\/\//,'').replace(/[\/\s].*$/,'').replace(/[^a-z0-9-]/g,'');
  return r || 'eastasia';
}

async function azureSpeak(plain, btn, mySeq){
  const c = cfg();
  const reg = azRegion();
  const key = String(c.ttsAzKey||'').trim();
  /* Azure 嗰邊係一次過讀成段，所以成段都係普通話先轉聲；溝住嘅照用廣東話嗰把。 */
  const voice = ttsIsPth(plain)
    ? String(c.ttsAzPth || 'zh-CN-XiaoxiaoNeural').trim()
    : String(c.ttsAzVoice||'zh-HK-HiuMaanNeural').trim();
  const rate = parseFloat(c.ttsRate||'1') || 1;
  const pct = Math.round((rate-1)*100);
  const ssml = '<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="zh-HK">'
             + '<voice name="'+voice+'"><prosody rate="'+(pct>=0?'+':'')+pct+'%">'
             + esc(plain) + '</prosody></voice></speak>';
  const r = await fetch('https://'+reg+'.tts.speech.microsoft.com/cognitiveservices/v1', {
    method:'POST',
    headers:{
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type':'application/ssml+xml',
      'X-Microsoft-OutputFormat':'audio-24khz-48kbitrate-mono-mp3'
    },
    body: ssml
  });
  if(!r.ok){
    const raw = short(await r.text(), 160);
    /* 常見錯誤譯做人話，唔好淨係掟個 401 出嚟 */
    /* ⚠ 2026-09-18 真係中咗第三個：key 同 region 都啱，但成個 Azure 訂閱停咗用
       （免費試用 30 日過咗期）。portal 會寫 ReadOnlyDisabledSubscription。
       舊版淨係講頭兩個，佢會一路對 key 對到天光都搵唔到。 */
    const hint = r.status===401 ? '（Key 唔啱；或者 Key 同 Region 對唔上——F0 免費層開喺邊個 region，就一定要填返嗰個；或者成個 Azure 訂閱停咗用：免費試用過咗 30 日最常見，portal 會寫 ReadOnlyDisabledSubscription）'
               : r.status===403 ? '（權限被拒：多數係 Key 已經 regenerate 咗，返 portal copy 過 KEY 1）'
               : r.status===404 ? '（Region「'+reg+'」唔存在，或者語音名打錯）'
               : r.status===429 ? '（叫得太密，或者免費額度用完咗，等陣再試）'
               : '';
    throw new Error('Azure TTS ' + r.status + ' ' + hint + '：' + raw);
  }
  const url = URL.createObjectURL(await r.blob());
  if(mySeq !== TTSV.seq){ URL.revokeObjectURL(url); return; }
  const a = new Audio(url);
  TTSV.audio = a;
  /* Azure 行 <audio>：暫停／繼續用原生嘅，位置一格都唔會走 */
  TTSV.pause  = function(){ try{ a.pause(); }catch(e){} };
  TTSV.resume = function(){ const p = a.play(); if(p && p.catch) p.catch(function(){}); };
  const fin = function(){
    URL.revokeObjectURL(url); ttsBtnReset(btn);
    if(TTSV.btn===btn) TTSV.btn=null;
    ttsKillPauseBtn(); ttsDetachSeek();
  };
  /* Azure 係一次過攞成段聲，冇 word boundary event。
     用播放進度按比例推個字位——粗，但夠一個六歲人知道讀到邊一行。 */
  a.ontimeupdate = function(){
    if(mySeq !== TTSV.seq) return;
    const d = a.duration;
    if(!d || !isFinite(d)) return;
    ttsProg(Math.floor(a.currentTime / d * plain.length), plain);
  };
  const fin2 = function(){ ttsProg(-1, ''); fin(); };
  a.onended = fin2; a.onerror = fin2;
  if(!TTSV.paused) await a.play();   /* 上緊網嗰陣已經撳咗暫停？就唔好自己開聲住 */
}

/* iOS / iPadOS Safari 唔准網頁喺冇 user gesture 之下出聲。
   喺用戶第一次撳嘢嗰陣，靜靜哋 speak 一句「空白」去解鎖個語音引擎，
   之後「AI 覆完自動讀」先至有機會出到聲。 */
let ttsPrimed = false;
function ttsPrime(){
  if(ttsPrimed) return;
  ttsPrimed = true;
  if(ttsSupported()){
    try{
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0; u.rate = 1;
      window.speechSynthesis.speak(u);
    }catch(e){}
  }
  /* Azure 走嘅唔係 speechSynthesis，係 <audio>。iOS 對佢有另一套獨立嘅解鎖，
     所以 speechSynthesis 熱咗身唔代表 Azure 出到聲——要另外播一段極短嘅靜音。 */
  try{
    if(navigator.audioSession) navigator.audioSession.type = 'playback';
  }catch(e){}
  try{
    const a = new Audio('data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==');
    a.muted = true; a.playsInline = true;
    const p = a.play();
    if(p && p.then) p.then(function(){ try{ a.pause(); }catch(e){} }).catch(function(){});
  }catch(e){}
}
document.addEventListener('touchend', ttsPrime, {once:true, passive:true});
document.addEventListener('click', ttsPrime, {once:true});

async function ttsSpeak(text, btn, srcEl){
  ttsPrimed = true;                       /* 用戶親手撳掣，唔使再熱身 */
  const same = !!btn && (TTSV.btn === btn);
  ttsStop();
  if(same) return;                       /* 再撳一次＝停 */
  const plain = mdToPlain(typeof text==='function' ? text() : text);
  if(!plain) return;
  await ttsStart(plain, btn, srcEl);
}

/* ttsSpeak 拆咗出嚟嘅「真正開波」部分。
   「撳字跳去嗰度讀」要重新開始播，但唔想觸發「再撳＝停」嘅邏輯，就直接叫呢個。 */
async function ttsStart(plain, btn, srcEl){
  const mySeq = TTSV.seq;
  if(btn){
    TTSV.btn = btn;
    if(!btn.dataset.lab) btn.dataset.lab = btn.textContent;
    btn.classList.add('speaking');
    btn.textContent = '⏹ 停';
    ttsAddPauseBtn(btn);
  }
  if(srcEl) ttsAttachSeek(srcEl);
  ttsProg(0, plain);
  const c = cfg();
  /* 只要有 key 就行 Azure。Region 交俾 azRegion() 補（留空＝eastasia）。 */
  if(c.ttsAzKey){
    try{ await azureSpeak(plain, btn, mySeq); return; }
    catch(err){
      if(mySeq !== TTSV.seq) return;
      if(btn) btn.title = 'Azure 讀唔到（' + err.message + '），改用瀏覽器內置語音';
      /* 靜靜雞 fallback 係之前搵唔到問題嘅原因，所以而家出返個 toast */
      try{ toast('⚠ Azure 語音讀唔到，暫時用返內置語音：' + short(err.message, 90)); }catch(e){}
    }
  }
  webSpeak(plain, btn, mySeq);
}

/* 朗讀掣。srcEl（可以唔俾）＝呢段字喺畫面上嗰個元素——
   有俾嘅話，讀緊嗰陣段字會變成撳得，撳邊隻字就由嗰隻字讀起。 */
function makeTTSBtn(getText, label, srcEl){
  const b = document.createElement('button');
  b.className = 'chatCopyBtn';
  b.textContent = label || '🔊 讀';
  b.dataset.lab = b.textContent;
  b.title = '用語音讀出呢段字（再撳一次＝停；讀緊嗰陣可以撳段字跳位）';
  b.onclick = function(e){ e.stopPropagation(); ttsSpeak(getText, b, srcEl || null); };
  return b;
}

/* 設定入面嗰個語音下拉 */
function fillVoiceSel(){
  const sel = document.getElementById('ttsVoice');
  if(!sel) return;
  const c = cfg(), want = c.ttsVoice || '';
  const vs = ttsLoadVoices();
  sel.innerHTML = '';
  const auto = document.createElement('option');
  const p = pickVoice();
  auto.value = '';
  auto.textContent = '自動揀（' + (p ? p.name + ' · ' + p.lang : '搵唔到中文語音') + '）';
  sel.appendChild(auto);
  vs.slice().sort(function(a,b){ return (isYueVoice(b)?1:0)-(isYueVoice(a)?1:0); }).forEach(function(v){
    const o = document.createElement('option');
    o.value = v.voiceURI || v.name;
    o.textContent = (isYueVoice(v)?'⭐ ':'') + v.name + '（' + v.lang + '）';
    sel.appendChild(o);
  });
  sel.value = want;
  if(sel.value !== want) sel.value = '';
  /* Azure 開住嗰陣，朗讀一律行 Azure，呢個瀏覽器語音清單根本唔會用到。
     但佢照舊寫住「自動揀（善怡 · yue-HK）」，好易令人以為把聲仲係善怡。
     所以有 Azure key 就熄咗佢，順便喺 label 講清楚。 */
  const azOn = !!String(cfg().ttsAzKey||'').trim();
  sel.disabled = azOn;
  sel.style.opacity = azOn ? '.55' : '';
  sel.title = azOn ? 'Azure 開住，朗讀唔會用呢個清單' : '';
  const lab = document.getElementById('ttsVoiceLab');
  if(lab) lab.textContent = azOn
    ? '語音（Azure 開住，呢個唔生效）'
    : '語音（識廣東話嗰啲會標 ⭐）';
  ttsDiag();
}

/* iPhone／iPad 專屬提醒：冇聲最大機會係靜音掣，唔係個網頁壞咗。
   iPad 上面所有 browser（Chrome、Firefox、Edge）底層都係 WebKit，行為同 Safari 一樣。 */
function isIOS(){
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua)
      || (/Macintosh/.test(ua) && (navigator.maxTouchPoints||0) > 1);   /* iPadOS 會扮 Mac */
}
function iosTip(){
  if(!isIOS()) return '';
  return '<br>📱 iPad／iPhone 提醒：<b>側邊靜音掣或者控制中心校咗靜音，一樣會冇聲</b>（就算音量校到盡）。'
       + '想成日都讀廣東話，可以入「設定 → 輔助使用 → 朗讀內容 → 語音 → 中文 → 朗讀語言」揀「廣東話」。'
       + '另外 iPad 上面所有瀏覽器（Chrome／Edge／Firefox）內裡都係 WebKit，朗讀行為同 Safari 一模一樣；'
       + '但「🎤 講嘢」嗰個語音輸入就淨係 Safari 有機會用到。';
}

/* 話返俾用戶知：你部機到底搵唔搵到廣東話語音 */
function ttsDiag(){
  const el = document.getElementById('ttsDiag');
  if(!el) return;
  const c = cfg();
  if(c.ttsAzKey){
    el.innerHTML = '✅ 已經填咗 Azure key，會用 <b>' + esc(c.ttsAzVoice||'zh-HK-HiuMaanNeural')
                 + '</b>（region：<b>' + esc(azRegion()) + '</b>）讀。Chrome、Safari、任何機都一樣靚聲。'
                 + '想確認真係用緊佢，撳下面嗰粒「▶ 淨係試聽 Azure」。';
    return;
  }
  const vs = ttsLoadVoices();
  if(!vs.length){
    el.innerHTML = '⏳ 仲攞緊語音清單…撳一下「▶ 試聽」，或者閂咗呢個視窗再開一次。';
    return;
  }
  const yue = vs.filter(isYueVoice);
  const p = pickVoice();
  if(yue.length){
    el.innerHTML = '✅ 搵到 <b>' + yue.length + '</b> 把廣東話語音，而家會用：<b>' + esc(p ? p.name : '') + '</b>' + iosTip();
    return;
  }
  el.innerHTML = '⚠ <b>呢個瀏覽器搵唔到廣東話（zh-HK）語音。</b>'
    + (p ? '而家會用「' + esc(p.name) + '（' + esc(p.lang) + '）」照讀，廣東話字會變咗普通話音。' : '連中文語音都搵唔到。')
    + '<br>· <b>Windows + Chrome</b>：設定 → 時間與語言 → 語音 → 管理語音 → 新增「中文（繁體，香港特別行政區）」，裝完要<b>完全閂晒 Chrome 再開</b>。'
    + '<br>· <b>iPhone／iPad</b>：設定 → 輔助使用 → 朗讀內容 → 語音 → 中文 → 揀「廣東話（香港）」。'
    + '<br>· 唔想搞：填上面嘅 Azure key（每月 50 萬字免費），或者暫時用 Edge 開呢一頁。'
    + iosTip();
}
if(ttsSupported()){
  ttsLoadVoices();
  window.speechSynthesis.onvoiceschanged = function(){ ttsLoadVoices(); fillVoiceSel(); };
}

/* 複製按鈕：撳完短暫顯示「✓ 已複製」 */
function makeCopyBtn(label, title, doCopy){
  const b = document.createElement('button');
  b.className = 'chatCopyBtn'; b.textContent = label; b.title = title;
  b.onclick = async (e)=>{
    e.stopPropagation();
    const orig = b.textContent;
    b.classList.add('copied'); b.textContent = '✓ 已複製'; b.disabled = true;
    try{ await doCopy(); }catch(err){ b.textContent = '❌ 失敗'; }
    setTimeout(()=>{ b.classList.remove('copied'); b.textContent = orig; b.disabled = false; }, 1400);
  };
  return b;
}


/* 傾偈嘅輸出上限。呢個唔係 context（入面可以塞幾多），係「佢可以寫幾多字出嚟」，
   而推理模型嘅內部思考都要喺呢個額度入面扣。
   由 20000 調高到 32000：相 + 人格設定 + context 之後，20000 唔夠佢諗完再答。
   佢係上限唔係目標，用唔晒唔會扣錢。 */
const CHAT_MAX_DEFAULT = 32000;

/* 排程助手嘅串流面板。
   點解唔直接借傾偈嗰個 makeStreamView()：排程嘅「內容」係一大嚿 JSON，
   照住傾偈咁流出嚟，用戶會見到一堆括號同引號，冇意思。
   呢度淨係流推理，內容部分只講返「開始寫緊安排」加個字數。 */
function makePlanStream(host, labels){
  /* labels 唔傳＝原本嘅排程字眼，一個字都唔變（排程、通告兩處照舊）。
     聽故事傳返自己嗰對，唔係就會喺故事面板度寫住「AI 諗緊點幫你排」。 */
  const L1 = (labels && labels.think) || 'AI 諗緊點幫你排…';
  const L2 = (labels && labels.write) || '開始寫緊安排…';
  let think = '', txt = '', queued = false, head = null, box = null;
  /* 秒數係唯一一個「就算 model 一粒字都未出都照樣郁」嘅訊號。
     冇佢，個畫面靜止嗰陣，人分唔清「佢諗緊」定「成個 app 死咗」。 */
  let t0 = Date.now(), tick = null;
  const stopTick = function(){ if(tick){ clearInterval(tick); tick = null; } };
  const build = function(){
    host.innerHTML = '';
    /* 同上：明文寫 'block'，唔好靠「刪走 inline」——
       將來邊個 host 喺 CSS 度有 display:none，就會靜靜雞唔見咗。 */
    host.style.display = 'block';
    head = document.createElement('div');
    head.innerHTML = '<span class="aiSpin"></span> ' + L1;
    host.appendChild(head);
    box = document.createElement('div');
    box.className = 'chatThink';
    box.style.display = 'none';
    host.appendChild(box);
  };
  build();
  const paint = function(){
    queued = false;
    if(think){
      box.style.display = '';
      box.textContent = think.length > 1200 ? ('…' + think.slice(-1200)) : think;
      box.scrollTop = box.scrollHeight;
    }
    const bits = [];
    if(think) bits.push('諗咗 <span class="gThinkN">' + think.length + '</span> 個字');
    if(txt)   bits.push('寫咗 <span class="gThinkN">' + txt.length + '</span> 個字');
    /* ⚠ 有啲 model／線路根本唔會回 reasoning_content。舊版遇到呢種情況
       個框就淨係一片空白，人完全分唔清「佢諗緊」同「壞咗機」。
       講返出嚟好過扮冇事發生。 */
    if(!think && txt) bits.push('今次冇出思考過程');
    head.innerHTML = '<span class="aiSpin"></span> ' + (txt ? L2 : L1) +
      '　已經 ' + Math.round((Date.now() - t0)/1000) + ' 秒' +
      (bits.length ? '　' + bits.join('　') : '');
  };
  /* 一秒一跳。唔靠 delta 嚟推——冇 delta 嗰陣正正就係最需要見到佢仲喺度嗰陣。
     10 分鐘之後自己停，唔好留低一個永遠行落去嘅 interval。 */
  tick = setInterval(function(){
    if(Date.now() - t0 > 600000){ stopTick(); return; }
    paint();
  }, 1000);
  const view = function(d){
    if(d.think) think += d.think;
    if(d.text)  txt   += d.text;
    if(!queued){
      queued = true;
      (window.requestAnimationFrame || setTimeout)(paint, 16);
    }
  };
  view.reset = function(msg){
    think = ''; txt = ''; t0 = Date.now(); build();
    if(msg) head.innerHTML = '<span class="aiSpin"></span> ' + esc(msg);
  };
  /* 收工：唔好將成段推理掉咗，摺埋佢。想睇返「佢當時點諗」嗰陣就撳開。 */
  view.done = function(){
    stopTick();
    const full = String(AI_LAST_REASON || think || '');
    host.innerHTML = '';
    if(!full.trim()){ host.style.display = 'none'; return; }
    const det = document.createElement('details');
    det.className = 'chatThinkKeep';
    const sm = document.createElement('summary');
    sm.textContent = '🧠 睇下佢頭先點諗（' + full.length + ' 個字）';
    det.appendChild(sm);
    const tk = document.createElement('div');
    tk.className = 'tk'; tk.textContent = full;
    det.appendChild(tk);
    host.appendChild(det);
  };
  view.fail = function(){ stopTick(); host.innerHTML = ''; host.style.display = 'none'; };
  return view;
}



function makeStreamView(host, guest){
  let txt = '', think = '', queued = false;
  host.innerHTML = '';
  const head = document.createElement('div');
  head.innerHTML = '<span class="aiSpin"></span> 諗緊…';
  host.appendChild(head);
  const box = document.createElement('div');
  /* 訪客都有得睇：不過係一條單行「走馬燈」，淨係俾佢知道 AI 諗緊嘢 */
  box.className = 'chatThink' + (guest ? ' guestTicker' : '');
  box.style.display = 'none';
  host.appendChild(box);
  const body = document.createElement('div');
  body.className = 'chatStream';
  host.appendChild(body);

  const paint = function(){
    queued = false;
    if(think){
      if(guest){
        /* 訪客：思考文字剪剩條尾，一路串流一路向左「走」，似走馬燈 */
        box.style.display = '';
        const tail = think.replace(/\s+/g,' ').slice(-46);
        box.textContent = (think.length > 46 ? '…' : '') + tail;
        /* 走馬燈啲字讀唔到係預咗嘅。上面呢行負責講返「而家發生緊乜」，
           個數字一路跳，佢就見到規模——呢個先係佢真正睇得明嗰部分。 */
        head.style.display = '';
        head.innerHTML = '<span class="aiSpin"></span> ' + (APP.guestThinkLine ? APP.guestThinkLine(think, txt) : '我個腦喺度轉緊…');
      } else {
        box.style.display = '';
        box.textContent = think.length > 900 ? ('…' + think.slice(-900)) : think;
        box.scrollTop = box.scrollHeight;
      }
    }
    const t = txt.trim();
    const tool = t.slice(0,2) === '[[';     /* 工具標記，唔好流俾人睇 */
    if(t && !tool){
      head.style.display = 'none';
      if(guest) box.style.display = 'none';  /* 訪客：一開口答，思考走馬燈即刻消失 */
      else box.classList.add('done');        /* 主人：思考縮細、變淡 */
      body.textContent = t;                  /* 串流中用純文字，收尾 renderChat 先排版 */
    }
    try{ const _ch = $('chatHist'); if(_ch) _ch.scrollTop = _ch.scrollHeight; }catch(e){}
  };
  const view = function(d){
    if(d.think) think += d.think;
    if(d.text)  txt   += d.text;
    if(!queued){
      queued = true;
      (window.requestAnimationFrame || setTimeout)(paint, 16);
    }
  };
  view.reset = function(msg){
    txt = ''; think = '';
    head.style.display = ''; head.innerHTML = '<span class="aiSpin"></span> ' + esc(msg || '諗緊…');
    box.style.display = 'none'; box.classList.remove('done'); box.textContent = '';
    body.textContent = '';
  };
  return view;
}


/* 儲存檔案。有 File System Access API（多數係桌面 Chrome／Edge）就彈個「另存新檔」，
   俾用戶自己揀資料夾；冇就用返傳統 download（iPad Safari 會問你要唔要存落「檔案」App）。 */
async function saveTextFile(filename, text, mime){
  const type = mime || 'text/markdown';
  try{
    if(window.showSaveFilePicker){
      const h = await window.showSaveFilePicker({
        suggestedName: filename,
        types:[{description:'Markdown / 文字檔', accept:{'text/markdown':['.md'], 'text/plain':['.txt']}}]
      });
      const w = await h.createWritable();
      await w.write(new Blob([text], {type})); await w.close();
      return 'picked';
    }
  }catch(err){
    if(err && err.name === 'AbortError') return 'cancelled';   /* 用戶自己撳取消，唔算錯 */
    /* 其餘錯誤（多數係 Chrome 唔准寫入嗰個資料夾，例如系統目錄、
       或者受管控嘅同步資料夾）以前係靜靜雞跌落下面條下載路，
       用戶會以為「揀第二個位就存唔到」，其實份檔已經入咗「下載」。
       出一句聲，唔好等佢估。 */
    try{ toast('揀唔到嗰個位置（' + (err && err.name ? err.name : '未知') +
               '），已經改為直接下載去「下載」資料夾。'); }catch(e){}
  }
  const blob = new Blob([text], {type: type + ';charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}



/* 統一註冊 AI 底層共用工具至 window.APP */
Object.assign(APP, {
  $: $, nowISO: nowISO, fmtStamp: fmtStamp, m2t: m2t, wdOf: wdOf, short: short, clean: clean,
  setStatus: setStatus, saveTextFile: saveTextFile, CHAT_MAX_DEFAULT: CHAT_MAX_DEFAULT,
  CFG_KEY: CFG_KEY, PRESETS: PRESETS, cfg: cfg, cfgSave: cfgSave, isLocal: isLocal, cfgReady: cfgReady,
  endpoint: endpoint, callAI: callAI, callAIJSON: callAIJSON, grabJSON: grabJSON,
  stripThink: stripThink, splitThink: splitThink, cacheNote: cacheNote, aiCancel: aiCancel,
  getLastReason: function(){ return AI_LAST_REASON; },
  getLastUsage: function(){ return AI_LAST_USAGE; },
  getLastModel: function(){ return AI_LAST_MODEL; },
  TYPE_NAME: TYPE_NAME, LOG_MAX: LOG_MAX, ARCHIVE_MAX: ARCHIVE_MAX, warnCap: warnCap,
  ensureAI: ensureAI, logPush: logPush, takeSnap: takeSnap,
  setMute: function(v){ mute = !!v; }, getMute: function(){ return mute; },
  doUndo: doUndo, doRedo: doRedo, resetUndoHistory: resetUndoHistory, undoToast: undoToast,
  habits: habits, currentSlotEvents: currentSlotEvents, pendingItems: pendingItems,
  SR: SR, getRec: function(){ return rec; }, setRec: function(v){ rec = v; },
  copyPlainText: copyPlainText, copyRichForWord: copyRichForWord,
  mdToWordHtml: mdToWordHtml, mdToWhatsApp: mdToWhatsApp, makeCopyBtn: makeCopyBtn,
  TTSV: TTSV, ttsSpeak: ttsSpeak, ttsStop: ttsStop, ttsPrime: ttsPrime, makeTTSBtn: makeTTSBtn,
  fillVoiceSel: fillVoiceSel, ttsDiag: ttsDiag, azRegion: azRegion, isIOS: isIOS, iosTip: iosTip,
  makeStreamView: makeStreamView, makePlanStream: makePlanStream,
  openSet: openSet, selfCheck: selfCheck,
  _aiCoreReady: true
});
/* 保留既有 window.* 介面（確保核心／故事／睇書模組完全向後相容） */
Object.assign(window, {
  ttsSpeak: ttsSpeak, ttsStop: ttsStop, warnCap: warnCap, ARCHIVE_MAX: ARCHIVE_MAX,
  aiCancel: aiCancel, logPush: logPush, nowISO: nowISO,
  __aiStoryHost: {
    $: $, CHAT_MAX_DEFAULT: CHAT_MAX_DEFAULT, PERSONA_KID: APP.PERSONA_KID, TTSV: TTSV,
    aiCancel: aiCancel, callAI: callAI, callAIJSON: callAIJSON, cfg: cfg, clean: clean,
    currentSlotEvents: currentSlotEvents, fmtStamp: fmtStamp, isGuestNow: isGuestNow,
    logPush: logPush, makePlanStream: makePlanStream, makeStreamView: makeStreamView,
    makeTTSBtn: makeTTSBtn, nowISO: nowISO, saveTextFile: saveTextFile, short: short,
    ttsStop: ttsStop, getLastReason: function(){ return AI_LAST_REASON; }
  }
});
ensureAI();
takeSnap();
})();

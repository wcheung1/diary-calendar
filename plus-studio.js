/* =========================================================================
   plus-studio.js — 學霸稿／普通稿 AI 引擎、機檢、AI 評審與 YOLO 工作台
   2026-12-17b 英文工作紙全面優化（PLUS_B15）：詞邊界禁洩＋功能詞白名單、plusTidy 自動清過密英文停頓、英文全書升層查證與去重、雙 L 頁歸一、補圖單線重試＋PDF文字保底、評審帶前頁升層總帳、英文普通稿開場輪換。
   ========================================================================= */
(function(){
'use strict';

const PLUS_BUILD = "2026-12-17b";
window.PLUS_BUILD = PLUS_BUILD;

const _B = window.__PLUS_BLOCKS;
const _AH = window.bookAI && window.bookAI._plusHost;
const _BH = window.__bkPlusHost;
if(!_B) throw new Error('plus-blocks.js 未載入');
if(!_AH || !_BH) throw new Error('index.html 主介面未就緒');

/* 解開 16 個不可動規格常數（由 plus-blocks.js 封箱提供） */
const PLUS_B01 = _B.PLUS_B01;
const PLUS_B02 = _B.PLUS_B02;
const PLUS_B03 = _B.PLUS_B03;
const PLUS_B04 = _B.PLUS_B04;
const PLUS_B05 = _B.PLUS_B05;
const PLUS_B06 = _B.PLUS_B06;
const PLUS_B07 = _B.PLUS_B07;
const PLUS_B08 = _B.PLUS_B08;
const PLUS_B09 = _B.PLUS_B09;
const PLUS_B10 = _B.PLUS_B10;
const PLUS_B11 = _B.PLUS_B11;
const PLUS_B12 = _B.PLUS_B12;
const PLUS_B13 = _B.PLUS_B13 || '';
const PLUS_B14 = _B.PLUS_B14 || '';
const PLUS_B15 = _B.PLUS_B15 || '';
const PLUS_N00 = _B.PLUS_N00;
const PLUS_N03 = _B.PLUS_N03;
const PLUS_N09 = _B.PLUS_N09;
const PLUS_CHARS = _B.PLUS_CHARS;

/* 接駁主檔案 AI 底層能力 */
const cfg = _AH.cfg, callAIJSON = _AH.callAIJSON, callVision = _AH.callVision, grabJSON = _AH.grabJSON, plusLiveTry = _AH.plusLiveTry;
const callAI = (window.APP && typeof window.APP.callAI === 'function') ? window.APP.callAI : null;

/* 接駁睇書模組共用幫手 */
const BK_EMPTY_CH = _BH.BK_EMPTY_CH, BkRot = _BH.BkRot, BookCloud = _BH.BookCloud, PLUS_LIVE = _BH.PLUS_LIVE,
      bkBuildSpreads = _BH.bkBuildSpreads, bkDescIn = _BH.bkDescIn, bkDescOne = _BH.bkDescOne,
      bkDocLoad = _BH.bkDocLoad, bkDownload = _BH.bkDownload, bkFolder = _BH.bkFolder,
      bkNoteBad = _BH.bkNoteBad, bkNoteText = _BH.bkNoteText, bkNotesMd = _BH.bkNotesMd,
      bkOpenDoc = _BH.bkOpenDoc, bkPageJpeg = _BH.bkPageJpeg, bkParseRead = _BH.bkParseRead,
      bkPdfUrl = _BH.bkPdfUrl, bkQuotaLine = _BH.bkQuotaLine, bkSubjOf = _BH.bkSubjOf,
      bkTextMd = _BH.bkTextMd, bkTxtIn = _BH.bkTxtIn, cut = _BH.cut, el = _BH.el;

/* ==================== 第一部分：AI 引擎與機檢規則 ==================== */
const PLUS_CHARS_EXT = '濟姨橫偈趣瀉誤揼拾儲喻譬汽撇淆擬碑既蕉丙捺竿午奮昨詳髻眺盪桃烈恭陀銅韻篩祈筷崗壺嬲褸諒庸蹺宜智紛嫲';
/* App 自己寫嘅（唔係佢 block）：取代 block 入面 Cline 專用嘅工序（寫檔、分批、batch log、參考緩存行）。
   同佢 Cline 版「【Cline 程序修訂】」同一個做法：唔改 block，喺後面講清楚。 */
const PLUS_APP = [
'【App 程序修訂（代替上面 block 入面講 Cline 嘅部分）】',
'呢度唔係 Cline。你冇檔案可以讀寫，冇 batch、冇 session、冇 check_script。',
'一，上面講「寫入檔案」「batchNN」「output 資料夾」「參考緩存：…」嗰啲，一律唔做。你只係按今次嘅要求，喺回覆度交返要求嘅格式。',
'二，上面講「學霸總帳.md」：app 會喺每次要求入面，將總帳直接俾你（已批嘅卡，一頁一行，按書頁次序）。頁碼細過本頁嘅係已學，大過本頁嘅係禁區。',
'三，上面講「普通 mode 同頁稿」：app 會直接俾你。冇嘅話，app 會寫明「冇普通稿」，你就照規格自行評估，並喺卡欄七寫「冇普通稿，自行評估」。',
'四，上面講「手冊表一、表二、表三」：app 會將成本書計劃入面同本頁有關嘅行俾你。',
'五，上面講「batch log 寫低改判頁型」：改判就寫喺卡嘅 retype 欄，一句講原因。',
'六，跨頁參考：app 會俾你本頁前後頁嘅字。唔夠嘅話，唔准估，喺卡嘅 note 欄寫「需要參考頁：第某頁」。',
'七，使用者（爹哋）會喺 app 入面逐張審卡，佢改過嘅卡就係最終決定，寫稿嗰陣照佢嗰份。',
'八，手冊表三（單元升層主線）：淨係得 PDF 嘅書冇手冊，app 嘅成本書計劃就係表一至表三。單元主線優先跟家長信、目錄、單元扉頁、Learning Outcome、學習重點。',
'九，英文書：app 會喺本書資料後面加「12_英文科補充規格」，同其他 block 有衝突以佢為準。'
].join('\n');
/* 故事書（圖書館書）：佢嘅 block 係課本嘅考官視角。故事書冇考試、冇自評頁，考點要重新定義。
   William 2026-09-27 拍板：考點用閱讀理解（人物、次序、因果、推論、詞語）。
   ⚠ 呢段係 app 寫嘅補充，未經樣板驗證——所以故事書一定要先過樣板閘（見 plusGate）。 */
const PLUS_STORY = [
'【書種補充：故事書（使用者 2026-09-27 拍板；未有樣板之前，第一頁就係樣板候選）】',
'呢本係故事書，唔係課本。考官視角照用，但考嘅係閱讀理解。',
'一，考點欄：由以下五類揀本頁最值得考嘅一至兩類：人物（邊個、佢係點樣嘅人、佢有咩感受）、次序（先發生乜、後發生乜）、因果（點解會咁、結果點）、推論（書冇直接講，但由線索推得出）、詞語（本頁一個關鍵詞語嘅意思）。',
'二，滿分答案句：用完整一句書面語答，照故事原文用詞，閱卷員一睇就俾分。推論題要講出根據（因為書入面寫咗某句）。',
'三，陰濕題：用閱讀理解最常見嘅錯：將感受講成事實、次序調轉、因同果調轉、詞語望文生義、將自己估嘅當成書入面寫咗。',
'四，升層：初中中文或者英文科閱讀用語（例如：伏筆、對比、擬人、主旨、推論、線索），一定要有把握正確先出名，唔肯定就唔出，寫「本頁唔加」加理由。',
'五，欄九：故事書冇自評頁，一律寫「不適用」。故事最後一頁做收網：人物、次序、因果串返一句。',
'六，唔准劇透：後面頁先發生嘅事，唔准喺前面頁講。總帳入面頁碼大過本頁嘅，一律當禁區。'
].join('\n');

/* 12-11a 作文／寫作書專屬補充（由《趣學作文一本通》大審查總結）：
   作文書嘅目標係由「冇嘢寫」到「寫到生動句子同段落」，唔係背客觀題規則定義。
   自動觸發：中文科且書名／本書筆記含「作文／寫作／造句／看圖寫話」。 */
function plusIsWriting(ctx){
  const pf = (ctx && ctx.profile) || {};
  if(pf.kind === 'story' || pf.lang === 'en') return false;
  const s = String((ctx && ctx.title) || '') + ' ' + String(pf.notes || '');
  return /作文|寫作|写作|造句|看圖寫話|看图写话/.test(s);
}
const PLUS_WRITING_NORM = [
'【書種補充：小學中文作文／寫作書（普通版）】',
'呢本係教小朋友寫作嘅書，重點係「先輸入語感，後練習表達」。',
'一，佳作欣賞／範文頁（C 頁）：開頭先用自然流暢嘅語氣完整朗讀一次書上嘅範文正文（唔好跳過），等小朋友聽入耳，再拆解文章寫得好嘅地方。',
'二，練習頁同親子活動頁：用日常講話帶佢先口頭講出一兩句，再落筆；唔好劇透或者直接講出練習題答案。',
'三，序言／本書特色頁：用三四句輕鬆介紹呢本書點幫佢學寫作就夠，唔好當考試課講。'
].join('\n');
const PLUS_WRITING_PLUS = [
'【書種補充：小學中文作文／寫作書（學霸版）】',
'呢本係教小朋友寫作嘅書。考官視角改為「作文閱卷老師視角」：重點唔係背規則定義，而係「點樣將普通句子升格成靚句子」。',
'一，範文頁（C 頁）：先完整朗讀一次範文正文，再點評用詞、次序同寫作手法。',
'二，滿分答案句（欄二）：優先寫「普通句 → 升格靚句」嘅具體示範或者可直接套用嘅寫作句式（唔好用本版練習題原答案），避免只背空泛嘅方法論定義。',
'三，陰濕題（欄三）：優先用小一小朋友真正會寫錯嘅病句對比（例如因果倒置、詞義唔搭、次序混亂、標點錯用、漏寫關鍵資料），唔好硬砌冇人會犯嘅假陷阱。',
'四，升層節制（欄四）：詞語引入頁（G）同親子活動頁（K）唔使每版硬塞新初中術語；冇自然銜接位就寫「本頁不加」加理由。全單元集中深耕三至四個核心寫作概念（例如空間順序、詳略、描寫手法、比喻擬人），唔好為咗唔撞名而硬塞超綱術語。',
'五，序言／本書特色頁：如非教學頁可簡短講解，唔好當成考試課考小朋友背「三大步驟」。'
].join('\n');


/* 12-11b 人文科補充（由《人文科校本課程 1B》大審查總結）：
   統一香港初中科目正名「公民、經濟與社會科」、強調生活實踐與同理心（唔好寫成冰冷計分遊戲）、提醒睇表方向。 */
const PLUS_HUM_WORK = [
'【科目補充：香港小學人文科】',
'一，初中升層科目統一正名為「公民、經濟與社會科」（唔好用已取消嘅「生活與社會科」，亦唔好漏字寫成「公民與社會科」）。',
'二，人文科核心係生活實踐、同理心、尊重他人同公民責任意識：講品德反思、自評表、訪問活動或者感謝默默付出嘅人時，重點係點解要尊重同點樣實踐，唔好講成純粹為咗考試攞高分。',
'三，時間表、檢查表或分類圖表題：要具體教小一小朋友點睇表（例如先搵今日星期幾嗰一欄，再由上至下打直逐堂對，避免打橫睇錯星期）。',
'四，跨頁練習防洩漏：書入面相鄰頁經常環環相扣，前頁唔准提早講出下一頁連線或填空題嘅配對答案，後頁回指亦唔准直接講出上一頁練習嘅答案。'
].join('\n');

/* ⚠ 10-22a 改：以前成本書一次過交，27 版嘅 booklet 已經等咗 90 秒都未覆（William 10-22）。
   而家分段：每段八版判頁型同本頁核心（前面段嘅結果交埋落去接上文），最後一個短 call 合單元（PLUS_ASK_UNITS）。 */
const PLUS_ASK_PLAN = [
'【今次要做：成本書計劃其中一段（等於手冊第一節表二：逐版頁型同本頁核心）】',
'本書太長，app 分段交俾你。「【前面已判】」係前面幾段嘅結果，淨係俾你接上文，唔使再判；「【今段】」先係今次要判嘅版。',
'每一版嘅字有啲係 OCR，有啲係 PDF 文字，有啲係睇圖抄出嚟（後面會有【幅圖】描述），可能有錯。',
'淨係輸出一個 JSON object，唔准輸出其他字：',
'{"pages":[{"p":頁碼,"type":"A 至 L 其中一個字母","core":"本頁核心，二十字以內（A 類寫空字串）","unit":"所屬單元名，同一單元每版寫同一個名","why":"判 A 先要寫：一句講點解呢版唔使聽"}],',
' "issues":["OCR 錯處或者重複頁，一句一條"],',
' "needImg":[睇字判斷唔到頁型、要睇圖先知嘅頁碼]}',
'今段每一版都要有一行 pages。頁型分類照上面 block：A 功能頁、B 單元目標頁同單元扉頁、C 篇章頁、D 概念講解頁、E 例題示範頁、F 練習題頁、G 字詞頁、H 基礎知識頁、I 聆聽頁、J 圖片主導頁、K 活動實驗頁、L 自我評估頁。',
'分類自查：OCR 少過三十字而你判做 D，就將嗰頁放入 needImg。單元扉頁歸 B，唔好歸 A。',
'A 淨係用喺冇嘢教嘅版：封面、版權、目錄、空白頁、答案頁、簽名欄、評語欄（Parent\'s Comments、Teacher\'s Comments）。家長信、學習重點、單元介紹歸 B（佢講緊呢個單元學乜）。有題目、有課文、有生字、有歌嘅版一定唔係 A。拿唔定就唔好判 A。',
'工作紙頂有 Learning Outcome 或者學習重點嘅，本頁核心以佢為準。',
'默書表、生字表、Spelling、Phonics、High Frequency Words、Dictation 嘅版唔係 A（係 G 字詞頁）：就算淨係得一張表，都係考試範圍，要教。',
'頁碼一律用【頁碼對照】嘅版號（PDF 物理頁碼）；書上印嘅頁碼唔准用（收網頁、回指都係）。'
].join('\n');
const PLUS_ASK_UNITS = [
'【今次要做：成本書計劃收尾（等於手冊第一節表一、表三）】',
'下面係成本書逐版已判嘅結果（頁碼｜頁型｜本頁核心｜單元名），同埋幾版關鍵頁嘅字（封面、家長信、目錄、單元扉頁、學習重點）。',
'淨係輸出一個 JSON object，唔准輸出其他字：',
'{"units":[{"name":"單元名","from":起頁,"to":尾頁,"core":"單元核心觀念，廿五字以內，唔准抄標題","lift":"單元升層主線（初中術語方向）","lpage":收網頁頁碼}],',
' "sample":樣板頁頁碼,',
' "issues":["全書層面嘅問題，一句一條；冇就空陣列"]}',
'單元由第一版排到最後一版，唔准重疊、唔准漏版。單元主線優先跟家長信、目錄、單元扉頁、Learning Outcome、學習重點；冇先由逐版核心歸納。',
'每個單元只設一個全單元收網頁 lpage（若單元尾有兩版自評頁連住，lpage 只揀真正做總結嗰一版）。英文單元 lift 可寫 2–4 個貼合唔同支柱嘅自然微升層方向，唔使全本死綁單一文法。',
'sample：揀一版最有代表性、最多嘢教嘅內容頁，做本科第一張樣板（優先 D、F、H、C；唔揀 A、B；唔揀封面同目錄）。',
'自查：書尾有答案頁但成本書冇 F，即係判錯，寫入 issues。'
].join('\n');
const PLUS_ASK_DETECT = [
'【今次要做：認書】',
'下面係呢本書頭幾版、中間同後面抽樣幾版嘅字。判斷佢嘅授課語言、書種、科目，再寫一份本書筆記，之後每一版出卡寫稿都會帶住。',
'淨係輸出一個 JSON object，唔准輸出其他字：',
'{"lang":"yue、pth、en 其中一個","sure":"true 或者 false","kind":"text、hybrid、work、info、story 其中一個","subj":"chi、eng、math、sci、hum、other 其中一個","why":"一句中文講根據",',
' "notes":"本書筆記：五至八行中文，每行一句，用「\\n」分行。寫：一，本書點樣組織（例如每課有課文、生字、練習；每張工作紙頂有 Learning Outcome）；二，考點喺邊度搵；三，有乜特別頁型（歌、標籤題、實驗、地圖、聆聽、默書表）同點處理；四，要小心嘅地方（例如答案頁、冇錄音嘅聆聽題、家長簽名欄）。提及任何版號一律用輸入中 [PAGE::N] 嘅「PDF 第 N 版（書印頁碼 X）」，嚴禁將書印頁碼當成版號。淨係寫你喺下面啲字度見到嘅，唔准估。"}',
'lang：全本英文寫 en；中文科（普通話教學）寫 pth；其餘中文書寫 yue（用廣東話講解）。',
'sure：授課語言有十足把握寫 true；中文書但分唔到係學校中文科（課本、作業、練習簿，包括普通話、古詩）定係其他中文書（圖書館書、故事書、科學、人文、數學），寫 false。',
'kind：text 純課本（冇大量練習）；hybrid 教練合一學習冊（冇獨立課本，集概念筆記、小百科閱讀同練習於一身，例如香港小學人文科／常識科校本《學習冊》）；work 純作業、補充練習、工作紙 booklet；info 知識書、圖鑑；story 故事書、繪本。'
].join('\n');
/* ---- 普通版（read.txt）：佢 Make_Book_Prompt 嘅固定資料 ＋ v1.7 教學深度規格 ＋ v1.7 頁型規格庫 ----
   ⚠ 學霸版 block 02 話「普通版係地基」：冇普通稿，學霸卡欄七就要自己估。淨係得 PDF 嘅書，呢度補返個地基。
   ⚠ PLUS_N00／N03／N09 同 PLUS_Bxx 一樣，由 gen_plus_blocks.py 逐字由 tools/plus_blocks/ 生成。 */
const PLUS_NORM_APP = [
'【App 程序修訂（普通版；代替上面講 Cline、手冊、session、批次、自檢表、check_script 嘅部分）】',
'一，你係寫普通版（導讀）逐字稿嘅老師。呢度冇手冊、冇 session、冇批次：app 每次交一版俾你，連本頁張圖、本頁嘅字、上下頁嘅字、成本書計劃入面本頁嘅頁型同核心、單元核心觀念。',
'二，頁型以圖為準。計劃判嘅頁型同張圖唔夾，照張圖做。',
'三，固定講法跟本書語言：廣東話書照上面嗰張表；普通話書用：你猜、猜一猜、用手指、拍一拍手、點一點頭、站起來、記住這句、為什麼；英文書用：Guess、Use your finger、Clap your hands、Nod your head、Stand up、Remember this、Why。',
'四，口訣押韻跟本書語言：英文書用英文押韻，普通話書用普通話押韻。',
'五，字數口徑：中文書數漢字；英文書數英文字，範圍大約係漢字嘅一半。',
'六，淨係輸出本頁逐字稿正文：唔好 ===PAGE=== 同 ===END===（app 會自己加），唔好標題、唔好解釋、唔好自檢表。',
'七，A 功能頁淨係出一句 skip 句。',
'八，普通版冇滿分答案句標記，唔使寫「考試咁寫」嗰類句。',
'九，I 聆聽頁（非音樂科）：書上冇錄音稿時，練習錄音必須用同本書人物、選項完全唔同嘅全新例子嚟練聽法，嚴禁照抄書上人物或選項（免得提早洩答案或同課堂真錄音衝突）；亦唔准叫小朋友「請爸爸上網找課本錄音」，要講明等老師上堂播正式錄音。',
'十，口訣唔准為押韻硬湊六歲小朋友唔明嘅書面詞或者自創怪詞（例如照樣相逢、心裏有筆），押唔到自然廣東話韻就改用意思清楚嘅對仗句；亦唔准叫小朋友「圈錯咗唔使擦」（寫錯圈錯係用擦膠改返，唔使驚就夠）。'
].join('\n');
/* 10-23a：普通版英文書用呢段，唔用 block 12——block 12 有升層、陰濕題、樣板卡，係學霸嘢；
   帶咗入普通版，佢會喺「普通版要唔要升層」「術語講唔講得」之間諗到爆上限（第 14 版）。 */
const PLUS_EN_NORM = [
'【英文書（普通版）】',
'稿全英文，一個中文字都唔准有，連標記、括號註解都係。句子極短，一句一個意思。停頓用三個英文句號（...），唔用中文句號。',
'頁面本身印住、教緊嘅術語（例如 Nouns 頁嘅 noun）就係本頁核心，可以講，第一次講即刻用一句簡單英文拆開；頁面冇嘅術語唔好講。',
'普通版係導讀：唔使升層、唔使陰濕題、唔使滿分答案句標記。',
'講人用 boy、girl（細路）、man、woman（大人）：Grandma、Mummy、Miss 係 woman，唔好叫 girl。',
'固定講法用英文：Guess、Use your finger、Clap your hands、Nod your head、Stand up、Remember this、Why。',
'字數：大約係頁型規格範圍嘅一半，係指引唔係指標，唔使逐句數。'
].join('\n');
const PLUS_ASK_NORM = [
'【今次要做：寫本頁普通版逐字稿】',
'照上面普通版規格寫：勾、核、延、用、問五件事齊，份量照頁型。練習題唔准講答案。',
'淨係輸出逐字稿正文。'
].join('\n');
const PLUS_ASK_CARD = [
'【今次要做：出本頁嘅考點卡（卡先稿後；出完即停，唔准寫稿）】',
'你會見到本頁張圖。頁型以圖為準。',
'淨係輸出一個 JSON object，唔准輸出其他字。欄位（值用中文寫；英文書嘅滿分答案句、陰濕題原句、自評題同答案用英文原文）：',
'{"type":"最終頁型字母","retype":"改判原因，冇就空字串","skip":false,',
' "point":"欄一 考點","answer":"欄二 滿分答案句（書面語，唔包標記；嚴禁同 secret 撞詞）",',
' "avoid":["欄七 普通版已講、唔准再講嘅趣味包裝、押韻口訣、生活故事同具體題外例子（先寫呢欄，下面 traps 同 feynman 嚴禁重用；但核心文法規矩、題目要求同「先口講再落筆」習慣屬於共同地基，嚴禁寫入 avoid）"],',
' "traps":[{"q":"陰濕題（唔准撞 avoid）","fix":"拆解","angle":"字眼／排序／例外／多選／填充 其中一個"}],',
' "lift":{"field":"初中科目","term":"升層術語（書本已用字唔算升層；如總帳已有、本頁只一句回指唔重教，直接寫「本頁唔加」，回指寫入 refs；L 頁請寫單元收網串起已學升層術語）","plain":"一句大白話","ocr":"喺書本 OCR 搵過：有／冇","ledger":"喺總帳搵過：有／冇"},',
' "feynman":{"thing":"實物（唔准撞 avoid 同全書已用實物）","plain":"白話核心","link":"扣返本頁考點"},',
' "life":"欄六 人生觀，冇就寫：本頁唔加，加理由",',
' "refs":[{"what":"稿入面會回指嘅概念","page":頁碼}],',
' "deans":"欄八 去答案化註記（唔適用寫：本頁不適用）",',
' "self":[{"q":"欄九 書本自評題原文","a":"滿分答案"}],',
' "secret":["本頁禁洩答案：只寫具體客觀練習答案詞組（用「」框住），嚴禁同 answer 重疊，嚴禁放入閱讀小百科已印答案、練寫範字、書本詞語表、作答要求，亦嚴禁寫單一個常用字或英文單一功能詞（I/you/he/she/they/who/what/when/where/is/are 等）"],',
' "note":"需要參考頁或者其他要爹哋知嘅嘢，冇就空字串"}',
'A 類功能頁：skip 設 true，其餘欄可以留空。唔係 L 頁，self 留空陣列。'
].join('\n');
const PLUS_ASK_SCRIPT = [
'【今次要做：照已批嘅卡寫本頁逐字稿】',
'卡係爹哋審過、批咗嘅，照卡寫，唔准加卡以外嘅嘢；發現卡有錯，唔好偷偷改，照卡寫，然後喺最尾另起一行寫「【卡修訂建議】」加一句。',
'淨係輸出逐字稿正文：唔好 ===PAGE=== 同 ===END===（app 會自己加），唔好標題、唔好解釋。',
'滿分答案句前面一定用 app 指定嘅標記。L 自評頁有多條自評答案句時，只准喺第一條前面用一次指定標記，其餘逐條用 。。。 隔開，嚴禁每條重複講標記；L 頁或兼任單元收網頁（lpage）收網時，必須點名串起【學霸總帳：已學】入面前面教過嘅全部單元升層術語。',
'回指前面頁時：只係上一版（p-1）先好講「上一頁／上版」；如果回指更早嘅頁（例如本單元前面課文），要講「前面學過／之前學過／這個單元學過」。'
].join('\n');

/* 滿分答案句三個標記，相鄰唔同、輪住用（block 03 欄二方案 C）。
   由 app 按「第幾個內容頁」定死，唔交俾 model 自己揀——咁唔理出稿次序，相鄰一定唔同。 */
const PLUS_MARKS = ['考試咁寫：', '答題簿就咁寫：', '寫低呢句：'];
/* 英文書全英文（William 10-22：唔好中英夾雜；2026-12-17b 區分「黃金例句頁」與「純策略／串字／聆聽／自評頁」，告別叫細路喺考試抄指示）。 */
const PLUS_MARKS_EN_MODEL = ['Say this pattern:', 'In your workbook, write:', 'Write this model:'];
const PLUS_MARKS_EN_RULE = ['Remember this rule:', 'Use this rule:', 'Check with this rule:'];
const PLUS_MARKS_EN = PLUS_MARKS_EN_MODEL.concat(PLUS_MARKS_EN_RULE, ['In the test, write:', 'Write this down:']);
/* 29c：普通話書（中文科）標記都要普通話（block 10 三之二，v2.0.8d）。 */
const PLUS_MARKS_PTH = ['考試這樣寫：', '答題簿這樣寫：', '寫下這一句：'];
function plusMarks(lang){ return lang === 'en' ? PLUS_MARKS_EN : lang === 'pth' ? PLUS_MARKS_PTH : PLUS_MARKS; }
function plusIsEnRulePage(plan, p){
  const pages = (plan && Array.isArray(plan.pages)) ? plan.pages : [];
  const row = pages.filter(function(x){ return x && (x.p | 0) === (p | 0); })[0] || {};
  const tp = String(row.type || '').toUpperCase();
  if(/^[IKL]$/.test(tp)) return true;
  if(tp === 'G' && /默書|串字|spelling|phonics|音素|表/i.test(String(row.core || ''))) return true;
  return false;
}
function plusMarkerFor(plan, p, lang){
  const pages = (plan && Array.isArray(plan.pages)) ? plan.pages : [];
  const content = pages.filter(function(x){ return x && x.type && x.type !== 'A'; })
                       .map(function(x){ return x.p | 0; }).sort(function(a, b){ return a - b; });
  const k = content.indexOf(p | 0);
  const idx = ((k >= 0 ? k : (p | 0)) % 3 + 3) % 3;
  if(lang === 'en') return (plusIsEnRulePage(plan, p) ? PLUS_MARKS_EN_RULE : PLUS_MARKS_EN_MODEL)[idx];
  return plusMarks(lang)[idx];
}
/* skip 句按授課語言（block 05）。英文書 block 冇寫死句子，app 定一句極簡單嘅。 */
function plusSkipLine(lang){
  if(lang === 'en') return 'You can skip this page. Turn to the next page.';
  if(lang === 'pth') return '這一頁不用聽，翻到下一頁。';
  return '呢一版唔使聽，揭去下一版。';
}
/* 語言規則（MetaPrompt 第一部分「語言規則」；唔係 block 檔，由 app 按科目揀）。 */
function plusLangRule(lang){
  if(lang === 'pth') return '【語言】中文科（課本、作業、練習簿，包括普通話、古詩）：全普通話。稿會用普通話朗讀，所以用普通話語感嘅規範書面語寫（繁體字），即係普通話老師上堂點講就點寫；書上句子照讀，唔使轉。' +
    '唔准有廣東話字詞：嘅、咗、冇、佢、喺、哋、唔、啲、嚟、嘢、嗰、咩、睇、咁、啱、攞，分別寫做的、了、沒有、他／她／它、在、們、不、些、來、東西、那、什麼、看、這樣、對、拿。' +
    '規則入面啲廣東話例句同固定講法係示範內容，用嘅時候轉做普通話；口訣押韻用普通話押。專有名詞、術語照原文讀。';
  if(lang === 'en') return '【語言】英文書：稿全英文，一個中文字都唔准有（包括標記句、skip 句、括號註解）。用極簡單嘅短句，一句一個意思。';
  return '【語言】全廣東話口語。科目名、專有名詞、術語照原文讀。';
}
/* 本科樣板閘（block 03 第四節）：佢三張樣板全部係科學科。其他科、故事書，
   要先出一頁、爹哋拍板存做樣板，先准開成本書。 */
function plusGate(profile, samples){
  const pf = profile || {};
  const key = (pf.kind === 'story') ? 'story' : String(pf.subj || 'other');
  if(key === 'sci') return {ok:true, key:key, builtIn:true};
  const s = samples && samples[key];
  if(s && s.card && s.script) return {ok:true, key:key, builtIn:false};
  return {ok:false, key:key, why:(key === 'story' ? '故事書' : '呢一科') + '未有樣板：一次只可以做一版，做好之後撳「⭐ 拍板做樣板」。'};
}
/* 總帳（block 03 欄七來源二）：一頁一行，按書頁次序。
   細過本頁＝已學（可以一句回指）；大過本頁＝禁區（唔准重教、唔准預講、唔准講成學過）。 */
function plusLedger(cards, p){
  const learned = [], ahead = [], feyn = [];
  Object.keys(cards || {}).map(Number).filter(function(n){ return n > 0 && n !== (p | 0); })
    .sort(function(a, b){ return a - b; }).forEach(function(n){
      const r = cards[n];
      if(!r || r.st !== 'ok' || !r.c || r.c.skip) return;
      const c = r.c;
      const ft = String((c.feynman && c.feynman.thing) || '').trim();
      if(ft && !/本頁[唔不]加|不適用/.test(ft) && feyn.indexOf(ft) < 0) feyn.push(ft);
      const line = '第' + n + '頁｜考點：' + (c.point || '') +
        '｜陰濕題：' + (c.traps || []).map(function(t){ return t && t.q; }).filter(Boolean).join('；') +
        '｜升層：' + ((c.lift && c.lift.term) || '') +
        '｜費曼實物：' + ft +
        '｜人生觀：' + (c.life || '') +
        '｜禁洩：' + (c.secret || []).join('、');
      (n < (p | 0) ? learned : ahead).push(line);
    });
  return {learned:learned, ahead:ahead, feyn:feyn};
}
/* 固定前綴：十一個 block ＋ app 程序修訂。每次 call 一模一樣（prompt caching）。
   次序照佢 build_prompt.py 嘅 block 次序（學生檔案、教學目標、考點卡、TTS、頁型、提問框、頁型規則、緩存、用字、去答案化、輸出格式）。 */
/* 30b：規則打交唔好諗到爆——照次序揀、寫低揀咗乜（William：「YOLO 唔使我介入，但事後話返俾我聽；規則之間要有 priority」）。
   爹哋喺面板「📏 規則優先」寫低嘅，排喺頁面事實之後、其他之前（每個 call 嘅本書資料都帶）。 */
const PLUS_PRIORITY = [
'【規則打交點算（app 程序修訂）】',
'規則有衝突，唔好反覆諗：照下面次序，排前嘅贏；揀咗就照做，唔使再諗。',
'一，頁面事實、唔准洩答案（TTS 硬規格第十條、練習頁去答案化）。',
'二，【爹哋定嘅規則優先】入面寫咗嘅（如果有）。',
'三，學生做唔做到、安全（學生檔案）。',
'四，TTS 硬規格：讀得出、冇符號、冇頁碼。',
'五，語言：全英文、普通話書面語、廣東話口語（語言規則、科目補充、用字規範）。',
'六，本頁考點同滿分答案句（考點卡欄一至三）。',
'七，科目補充規格（例如英文科補充）：佢同一般 block 打交照佢，但唔可以壓過一至五。',
'八，加分欄：升層、費曼、人生觀、回指（考點卡欄四至七）。冇自然位就寫「本頁唔加」。',
'九，篇幅、句長、口頭禪次數呢類指引。',
'寫稿：真係遇到衝突，寫完喺最尾加一段「【規則衝突】」，一行一條：邊兩條打交、你跟咗邊條、點解。冇衝突就唔好寫呢段。',
'出卡：真係遇到衝突，寫入 note 欄，開頭寫「規則衝突：」。'
].join('\n');
function plusSys(){
  return [PLUS_B01, PLUS_B02, PLUS_B03, PLUS_B04, PLUS_B06, PLUS_B07, PLUS_B09, PLUS_B08, PLUS_B10, PLUS_B11, PLUS_B05, PLUS_B14, PLUS_APP, PLUS_PRIORITY].filter(Boolean).join('\n\n');
}
/* 30c William：「妹妹同家姐一路大，可唔可以寫出世年月，等系統按當時日期計？讀者預設家姐，我揀妹妹先係妹妹。」
   學年九月開始；香港入學：嗰個學年減出世年份 = 6 就係小一，3 至 5 係 K1 至 K3，12 以上係中學。 */
/* 30d：出世年月、特質唔寫喺 code（index.html 擺上 GitHub，人人睇到）。由 General Rules 讀、存雲端 plusKids。 */
const PLUS_KIDS_DEF = {};
const PLUS_KID_NAME = {big:'家姐', small:'妹妹'};
function plusCn(n){ const d = '零一二三四五六七八九'; n = n | 0; return n <= 10 ? (n === 10 ? '十' : d.charAt(n)) : n < 20 ? '十' + d.charAt(n - 10) : d.charAt(Math.floor(n / 10)) + '十' + (n % 10 ? d.charAt(n % 10) : ''); }
function plusAge(born, now){
  const m = /^(\d{4})-(\d{1,2})/.exec(String(born || '')); if(!m) return null;
  const by = +m[1], bm = +m[2], ny = now.getFullYear(), nm = now.getMonth() + 1;
  const months = Math.max(0, (ny - by) * 12 + (nm - bm)), sy = nm >= 9 ? ny : ny - 1, k = sy - by;
  const grade = k >= 12 ? '中' + plusCn(k - 11) : k >= 6 ? '小' + plusCn(k - 5) : k >= 3 ? 'K' + (k - 2) : '未返幼稚園';
  const y = Math.floor(months / 12), mo = months % 12;
  const say = (y === 2 ? '兩' : plusCn(y)) + '歲' + (mo ? (mo === 2 ? '兩' : plusCn(mo)) + '個月' : '');
  return {months:months, grade:grade, sy:sy, say:say};
}
function plusCanDo(months){
  if(months < 36) return '未識讀書寫字、未識講完整句；屋企活動佢只可以做觀眾、一齊拍手、一齊郁';
  if(months < 72) return '識講說話、未識讀書寫字；可以一齊講、一齊唱、答簡單問題';
  return '識讀簡單字、識寫字；可以一齊讀、互相問答、做小老師';
}
function plusReaderText(who, kids, now){
  kids = kids || PLUS_KIDS_DEF; now = now || new Date();
  const me = who === 'small' ? 'small' : 'big', ot = me === 'big' ? 'small' : 'big';
  const a = plusAge((kids[me] || {}).born, now), b = plusAge((kids[ot] || {}).born, now);
  const L = ['【讀者】' + PLUS_KID_NAME[me] + (a ? '（' + a.say + '，' + a.grade + (/^[小中K]/.test(a.grade) ? '，' + a.sy + '–' + (a.sy + 1) + ' 學年' : '') + '）' : '（爹哋未寫出世年月）') +
             '。學生檔案講「' + PLUS_KID_NAME[me] + '」嗰段就係佢；其他規則講「六歲」「小一」嘅地方，一律以呢度為準。'];
  if(b) L.push('【屋企】' + PLUS_KID_NAME[ot] + b.say + '，' + b.grade + '：' + plusCanDo(b.months) + '。冇其他兄弟姊妹。稿入面叫讀者同屋企人一齊做嘅嘢，要係嗰個人做得到嘅。');
  const tr = String((kids[me] || {}).traits || '').trim();
  if(tr) L.push('【學生檔案（' + PLUS_KID_NAME[me] + '，爹哋寫嘅）】\n' + tr.slice(0, 1200));
  return L.join('\n');
}
/* 30d：General Rules 入面嘅出世日期（自由文字）。淨係認日期前後十五個字有「出世／出生／生日／born／birth」嘅，
   唔係就可能係開學、考試日期（要同一句）；十八年內先算小朋友。兩個：大嘅係家姐、細嘅係妹妹。 */
function plusRulesBirths(text, now){
  now = now || new Date();
  const s = String(text || ''), out = [];
  const re = /((?:19|20)\d{2})\s*[年\-\/.]\s*(\d{1,2})(?:\s*月)?/g; let m;
  while((m = re.exec(s))){
    const y = +m[1], mo = +m[2];
    if(mo < 1 || mo > 12 || y > now.getFullYear() || y < now.getFullYear() - 18) continue;
    /* 淨係睇同一句（句號、換行、分號之間）：「2026年9月開學」下一行係「妹妹生日」唔算。 */
    const a0 = Math.max(s.lastIndexOf('\n', m.index), s.lastIndexOf('。', m.index), s.lastIndexOf('；', m.index), s.lastIndexOf(';', m.index)) + 1;
    const ends = ['\n', '。', '；', ';'].map(function(c){ const i = s.indexOf(c, m.index + m[0].length); return i < 0 ? s.length : i; });
    const win = s.slice(a0, Math.min.apply(null, ends));
    if(!/出世|出生|生日|born|birth/i.test(win)) continue;
    const v = y + '-' + String(mo).padStart(2, '0');
    if(out.indexOf(v) < 0) out.push(v);
  }
  out.sort();
  const r = {};
  if(out.length >= 1) r.big = {born:out[0]};
  if(out.length >= 2) r.small = {born:out[out.length - 1]};
  return r;
}
/* 30d：一次過由 General Rules 抽兩姊妹同睇書學習有關嘅資料（文字 model）；爹哋喺「👧 讀者」睇過、改過先用。 */
const PLUS_ASK_KIDS = [
'【今次要做：由家長寫嘅家庭規則，抽出兩姊妹同睇書、學習有關嘅資料】',
'下面係家長寫嘅家庭規則（入面好多係排時間表嘅嘢，唔使理）。',
'淨係輸出 JSON：{"big":{"born":"YYYY-MM","traits":"…"},"small":{"born":"YYYY-MM","traits":"…"}}',
'big 係家姐，small 係妹妹。born 搵唔到就寫空字串。',
'traits：五至十行中文，每行一句，用「\n」分行。淨係寫同聽書學習有關嘅：母語、學校用乜語言教、專注力、寫字同手部、身體需要（例如要郁動）、性格（例如怕輸）、興趣（例如音樂）、要遷就嘅地方。',
'唔好寫時間表、地點、學校名、全名、聯絡資料；家長冇寫嘅唔准估。搵唔到就寫空字串。'
].join('\n');
function plusKidsMsgs(ctx){
  return [{role:'system', content:'你幫家長由一份家庭規則入面，抽出同小朋友睇書學習有關嘅資料，唔加唔估。'},
          {role:'user', content:PLUS_ASK_KIDS + '\n\n【家庭規則】\n' + String(ctx.rules || '').slice(0, 12000)}];
}
/* 本書資料 ＋ 語言 ＋ 書種補充 ＋ 樣板（非科學科）——每本書唔同，擺 user。 */
function plusBookHead(ctx){
  const pf = ctx.profile || {};
  const L = ['【本書資料】書名：' + (ctx.title || '') + '；科目：' + (pf.subjName || pf.subj || '') +
             '；書種：' + ({text:'課本', hybrid:'學習冊（教練合一）', work:'作業', info:'知識書', story:'故事書'}[pf.kind] || '課本') +
             '；共 ' + (ctx.pages | 0) + ' 版；頁碼用 PDF 物理頁碼。', plusLangRule(pf.lang)];
  if(pf.kind === 'story') L.push(PLUS_STORY);
  if(pf.kind === 'hybrid' && PLUS_B13) L.push(PLUS_B13);
  if(plusIsWriting(ctx)) L.push(ctx.norm ? PLUS_WRITING_NORM : PLUS_WRITING_PLUS);
  if(pf.subj === 'hum' && pf.kind !== 'story') L.push(PLUS_HUM_WORK);
  if(pf.lang === 'en'){
    L.push(ctx.norm ? PLUS_EN_NORM : PLUS_B12);
    if(!ctx.norm && pf.kind === 'work' && PLUS_B15) L.push(PLUS_B15);
  }
  /* 29a：認書嗰陣 AI 寫嘅本書筆記（爹哋改得）：每本書嘅結構、考點喺邊、特別頁型、要小心乜——適應唔同書種。 */
  if(pf.notes) L.push('【本書筆記（認書時寫，爹哋改過以佢為準）】\n' + String(pf.notes).slice(0, 1500));
  if(ctx.reader) L.push(ctx.reader);
  if(ctx.prefs) L.push('【爹哋定嘅規則優先（排喺頁面事實之後、其他規則之前）】\n' + String(ctx.prefs).slice(0, 1500));
  if(ctx.map) L.push(ctx.map);
  if(ctx.sample && ctx.sample.card && ctx.sample.script){
    /* 29d：Unit 3 嘅卡以為樣板「第 18 頁」係本書第 18 版，仲跟住樣板嘅升層（object pronoun）做成本書主線。 */
    const other = ctx.sample.title && ctx.sample.title !== ctx.title;
    L.push('【本科合格對照（使用者拍板嘅樣板' + (other ? '，來自另一本書《' + ctx.sample.title + '》第' + (ctx.sample.page | 0) + '版，唔係本書嘅頁' : '，本書第' + (ctx.sample.page | 0) + '版') +
           '；出卡、寫稿都要對住佢嘅格式、深度同語氣；佢嘅升層、例子、頁碼唔好照搬，本書嘅升層跟本書考點揀）】\n卡：' +
           JSON.stringify(ctx.sample.card) + '\n稿：\n' + ctx.sample.script);
  }
  return L.join('\n\n');
}
function plusPageDump(texts, cut){
  return (texts || []).map(function(t){
    return '[PAGE::' + t.p + ']（' + ({md:'OCR', pdf:'PDF 文字', note:'睇圖校對', '':'冇字'}[t.src || ''] || '') + '）\n' + String(t.text || '').slice(0, cut || 1500);
  }).join('\n\n');
}
/* 逐版已判嘅結果，一行一版（分段計劃嘅「前面已判」、收尾合單元都用）。 */
function plusRowLine(x){ return '第' + (x.p | 0) + '版｜' + (x.type || '?') + '｜' + (x.core || '') + '｜' + (x.unitName || x.unit || ''); }
/* 分段：ctx.texts 淨係今段；ctx.done 係前面段嘅結果。 */
function plusPlanMsgs(ctx){
  const done = (ctx.done || []).map(plusRowLine).join('\n');
  return [{role:'system', content:plusSys()},
          {role:'user', content:plusBookHead(ctx) + '\n\n' + PLUS_ASK_PLAN + '\n\n【前面已判】\n' + (done || '（冇，今段係第一段）') +
                                '\n\n【今段：第 ' + (ctx.from | 0) + ' 至 ' + (ctx.to | 0) + ' 版，共 ' + (ctx.pages | 0) + ' 版】\n' + plusPageDump(ctx.texts, ctx.cut)}];
}
function plusUnitsMsgs(ctx){
  return [{role:'system', content:plusSys()},
          {role:'user', content:plusBookHead(ctx) + '\n\n' + PLUS_ASK_UNITS + '\n\n【逐版】\n' + (ctx.rows || []).map(plusRowLine).join('\n') +
                                '\n\n【關鍵頁嘅字】\n' + plusPageDump(ctx.keys, ctx.cut)}];
}
/* 認書唔使成萬字 block：短 system，平過一半，快過一半。 */
function plusDetectMsgs(ctx){
  return [{role:'system', content:'你係香港小學教科書編輯，一眼睇得出一本書係乜科、乜書種、用乜語言教。'},
          {role:'user', content:'【書名】' + (ctx.title || '') + '；共 ' + (ctx.pages | 0) + ' 版\n\n' + PLUS_ASK_DETECT + '\n\n' + plusPageDump(ctx.texts, 600)}];
}
/* 普通版 system：同學霸一樣，次次一樣（食 caching），本書嘅嘢擺 user。 */
function plusNormSys(){
  return [PLUS_B01, PLUS_N00, PLUS_B04, PLUS_N03, PLUS_N09, PLUS_NORM_APP, PLUS_PRIORITY].join('\n\n');
}
function plusNormMsgs(ctx){
  const plan = ctx.plan || {}, p = ctx.page | 0;
  const row = (plan.pages || []).filter(function(x){ return (x.p | 0) === p; })[0] || {};
  const unit = (plan.units || [])[row.unit | 0] || null;
  const L = ['【本頁】第 ' + p + ' 版；計劃判頁型：' + (row.type || '未判') + '；本頁核心：' + (row.core || '（未有）')];
  if(plusAskA(row, (ctx.profile || {}).lang)) L.push(plusACheck(row, (ctx.profile || {}).lang));
  if(unit) L.push('【本單元】' + unit.name + '（第' + unit.from + '至' + unit.to + '頁）；核心觀念：' + (unit.core || ''));
  L.push('【本頁嘅字（' + ({md:'OCR', pdf:'PDF 文字', note:'睇圖校對', '':'冇'}[ctx.src || ''] || '') + '）】\n' + (ctx.text || '（冇字，睇圖）'));
  if(ctx.pair) L.push(plusPairNote(ctx));
  if(ctx.prevMore) L.push(ctx.prevMore);
  if(ctx.prev) L.push('【上一頁嘅字（淨係俾你接上文下理）】\n' + ctx.prev);
  if(ctx.next) L.push('【下一頁嘅字（淨係俾你接上文下理）】\n' + ctx.next);
  if(ctx.seeAlso) L.push(ctx.seeAlso);
  const head = plusBookHead({title:ctx.title, pages:ctx.pages, profile:ctx.profile, norm:true, map:ctx.map, prefs:ctx.prefs, reader:ctx.reader});   /* 普通版唔帶學霸樣板、唔帶學霸嘅英文補充 */
  return [{role:'system', content:plusNormSys()},
          {role:'user', content:plusImgMsg(head + '\n\n' + L.join('\n\n') + '\n\n' + PLUS_ASK_NORM + '\n\n' + plusTail('norm', (ctx.profile || {}).lang, '', row.type || '', !!ctx.pair, (ctx.profile || {}).kind) + plusMemPart(ctx), ctx.img, ctx.img2)}];
}
/* 出卡同寫稿共用嘅本頁材料。 */
function plusPageCtx(ctx){
  const plan = ctx.plan || {}, p = ctx.page | 0;
  const row = (plan.pages || []).filter(function(x){ return (x.p | 0) === p; })[0] || {};
  const unit = (plan.units || [])[row.unit | 0] || null;
  const led = plusLedger(ctx.cards, p);
  const L = [];
  L.push('【本頁】第 ' + p + ' 版；手冊判頁型：' + (row.type || '未判') + '；本頁核心：' + (row.core || '（未有）'));
  if(plusAskA(row, (ctx.profile || {}).lang)) L.push(plusACheck(row, (ctx.profile || {}).lang));
  if(unit) L.push('【本單元（表一、表三）】' + unit.name + '（第' + unit.from + '至' + unit.to + '頁）；核心觀念：' + (unit.core || '') +
                  '；升層主線：' + (unit.lift || '') + '；收網頁：第' + (unit.lpage || '') + '頁');
  if(unit && (unit.lpage | 0) === p && row.type !== 'L') L.push('【本頁兼任全單元收網頁（lpage）】全冊冇獨立 L 自評頁，本頁係本單元最後一頁。除咗教好本頁內容，結尾必須用兩三句點名串起【學霸總帳：已學】前面教過嘅全部單元升層術語，將全單元連成一條主線（唔好只提本頁嗰一個）。');
  if(unit && row.type === 'L' && (unit.lpage | 0) > 0 && (unit.lpage | 0) !== p) L.push('【本頁係分項自評頁（非全單元收網）】本單元總收網留喺第 ' + (unit.lpage | 0) + ' 版，本頁專心做好自評引導即可，唔使做全單元升層收網，亦唔好同第 ' + (unit.lpage | 0) + ' 版打交。');
  L.push('【本頁嘅字（' + ({md:'OCR', pdf:'PDF 文字', note:'睇圖校對', '':'冇'}[ctx.src || ''] || '') + '）】\n' + (ctx.text || '（冇字，睇圖）'));
  if(ctx.pair) L.push(plusPairNote(ctx));
  if(ctx.prevMore) L.push(ctx.prevMore);
  if(ctx.prev) L.push('【上一頁嘅字（淨係俾你接上文下理）】\n' + ctx.prev);
  if(ctx.next) L.push('【下一頁嘅字（淨係俾你接上文下理）】\n' + ctx.next);
  if(ctx.seeAlso) L.push(ctx.seeAlso);
  L.push(ctx.base ? ('【普通 mode 同頁稿（卡欄七來源一）】\n' + ctx.base)
                  : '【普通 mode 同頁稿】冇普通稿。卡欄七照填，來源改為你自己嘅「如果係導讀會講乜」評估，並喺卡註明「冇普通稿，自行評估」。');
  if(ctx.unitBase) L.push('【全單元普通稿（L 自評頁用）】\n' + ctx.unitBase);
  L.push('【學霸總帳：已學（頁碼細過本頁，可以一句回指）】\n' + (led.learned.join('\n') || '（冇）'));
  L.push('【學霸總帳：禁區（頁碼大過本頁；唔准重教、唔准預講、唔准講成學過）】\n' + (led.ahead.join('\n') || '（冇）'));
  if((led.feyn || []).length) L.push('【全書已用過嘅費曼實物（本頁唔准重複使用相同或同類生活物件／場景）】\n' + led.feyn.slice(-40).join('、'));
  L.push('【本頁滿分答案句標記】' + plusMarkerFor(plan, p, (ctx.profile || {}).lang) + '（相鄰兩頁唔同，app 已經定好，照用）');
  return L.join('\n\n');
}
function plusImgMsg(text, img, img2){
  if(!img) return text;
  const a = [{type:'text', text:text}, {type:'image_url', image_url:{url:img}}];
  if(img2) a.push({type:'image_url', image_url:{url:img2}});
  return a;
}
/* 30b 孖頁：打開本書左右兩版係同一幅圖、同一個場景（繪本、故事書）→ 兩張圖一齊睇，寫一份稿，右版唔另外寫。 */
function plusPairNote(ctx){
  const p = ctx.page | 0, q = (ctx.pair || [])[1] | 0;
  return '【孖頁】本版（第 ' + p + ' 版）同第 ' + q + ' 版係打開本書左右兩版、同一幅圖或者同一個場景。兩張圖一齊睇（第一張係第 ' + p + ' 版，第二張係第 ' + q +
         ' 版），寫一份稿講晒兩版；第 ' + q + ' 版唔會另外有稿，唔好講「下一版」。\n【第 ' + q + ' 版嘅字】\n' + (ctx.text2 || '（冇字，睇圖）');
}
const PLUS_ASK_PAIR = [
'【今次要做：判斷孖頁】',
'下面兩張圖係打開本書嗰陣左右兩版。判斷佢哋係咪同一幅圖跨咗兩版、同一個場景，或者一句說話由左版寫到右版。',
'兩版各自一幅圖、各講各嘅，就係 false。拿唔定就 false。',
'淨係輸出 JSON：{"join":true 或者 false,"why":"一句中文講根據"}'
].join('\n');
function plusPairMsgs(ctx){
  return [{role:'system', content:'你係繪本編輯，睇得出一本書邊兩版係一幅過嘅跨頁圖。'},
          {role:'user', content:plusImgMsg('【第 ' + (ctx.page | 0) + ' 版嘅字】\n' + (ctx.text || '（冇）') + '\n\n【第 ' + (ctx.page2 | 0) + ' 版嘅字】\n' + (ctx.text2 || '（冇）') +
                                           '\n\n' + PLUS_ASK_PAIR, ctx.img, ctx.img2)}];
}
/* 29a：計劃判咗 A（功能頁）但本版有唔少字：唔好盲 skip，叫睇圖嗰個確認。 */
/* 29d／30a：Unit 3 第 4 版（默書表＋Phonics 表）得 118 個字，差兩個就冇人覆核，成版 skip 咗。
   門檻由 120 降到 60，所有語言一樣：中文生字表、詞語表、數學公式表一樣字少。 */
const PLUS_A_MIN = 60;
const PLUS_A_SURE_RE = /封面|封底|版權|空白|資料來源|參考書目|參考資料|批改符號|行政/;
function plusAskA(row, lang){
  if(!(row && row.type === 'A' && (row.n | 0) >= PLUS_A_MIN)) return false;
  const w = String(row.why || '');
  if(w && PLUS_A_SURE_RE.test(w) && !/唔肯定|拿唔定|可能|疑/.test(w)) return false;
  return true;
}
const PLUS_A_CHECK = '【注意】計劃判咗本版係功能頁（A），但本版有 {N} 個字。睇圖確認：真係冇嘢教（封面、目錄、版權、簽名欄、評語欄、空白）先當功能頁；有題目、課文、生字、默書表、學習重點，就照真正頁型做。' +
  '確認係功能頁：寫稿就成份稿淨係輸出呢一句「{SKIP}」，一個字都唔好加；出卡就 skip 寫 true。';
function plusACheck(row, lang){ return PLUS_A_CHECK.replace('{N}', String(row.n | 0)).replace('{SKIP}', plusSkipLine(lang)); }
/* 29a 交貨前自查：將機檢會查嘅嘢，用一段短清單擺喺 user message 最尾（成萬字規則入面，model 最易漏嘅就係呢啲格式位）。 */
function plusNormLimit(ptype, pair, bookKind){
  let base = PLUS_NORM_LEN[ptype] || 0;
  if(bookKind === 'hybrid' && ptype === 'F') base = 450;
  return base ? base * (pair ? 2 : 1) : 0;
}
function plusTail(kind, lang, marker, ptype, pair, bookKind){
  const en = lang === 'en', a = [];
  if(kind === 'card'){
    a.push('point、answer 唔准空；traps 最少一條；type 寫你睇圖判嘅頁型。', 'A 類功能頁先准 skip:true。', '淨係輸出 JSON。');
  }else{
    if(en){
      a.push('全英文：冇中文字、冇全形標點；停頓用 ...。', '冇括號、星號、井號、破折號、冇 markdown、冇標題、冇項目符號。',
             '一句最好十個字以內，唔好超過十五個。', '唔准 clever、smart、genius、good girl、the answer is、so easy、very easy。',
             '唔准講頁碼（page eleven、page 12 之類）；講 this page、the next page 就得。',
             '... 淨係用喺要等佢諗嘅位（問完問題、估答案前），嚴禁模仿中文科學樣板句句用 ...；普通陳述句一律用句號（.）收尾。');
    }else{
      if(lang === 'pth') a.push('全繁體普通話書面語：唔准有簡體字，亦唔准有「' + PLUS_YUE_CH.split('').join('、') + '」或廣東話詞語（你估、估一估、估錯、一個位、會跌、跌落、調亂、毛公仔、街市、踩單車、一條題目）。');
      a.push('冇括號、星號、井號、破折號、橫線空白（＿＿）、阿拉伯數字（數字寫中文字）；除書本原有術語（例如 ABB）外唔准有英文字母。', '唔准講第幾頁。',
             '唔准讚小朋友「你好叻、你真叻、好叻女、聰明、乖女、靚女、寶貝」（講能力可以用「擅長／做得好」），亦唔准「答案係、應該填、正確答案、好簡單、好容易、一定識、首先、以下、本頁」（書本冇印「總結」標題時亦唔准講「總結」）。');
    }
    a.push('屋企人照【讀者】【屋企】：做得到先叫佢做；冇嘅屋企人（例如哥哥、弟弟）唔准作。');
    if(kind === 'script'){
      a.push('滿分答案句前面一定要有「' + (marker || '') + '」，句子寫喺標記同一行，用句號收尾。');
      if(!en) a.push('唔准「你估、記住呢句、冇所謂」（學霸版唔用普通版嘅口頭禪）。');
    }else{
      const lim = (!en && ptype) ? plusNormLimit(ptype, pair, bookKind) : 0;
      a.push(en ? '最少二十個字。' : ('最少三十個漢字' + (lim ? '；本頁係 ' + ptype + ' 頁，全文漢字控制在 ' + lim + ' 字以內（最多唔好超過 ' + Math.round(lim * 1.25) + ' 字），講清重點即收。' : '。')));
    }
    a.push('淨係出逐字稿正文，唔好寫思考過程、唔好解釋。');
  }
  const N = '一二三四五六七八九十';
  return ['【交貨前自查（機器會逐條查，唔過會退返俾你改）】'].concat(a.map(function(x, i){ return N.charAt(i) + '，' + x; })).join('\n');
}
/* 11-01a 犯過清單（疊加）：ctx.mem＝呢版之前幾稿機器捉到嘅；ctx.memBook＝本書其他版第一稿最常犯嘅。
   William：改完又 FAIL、FAIL 另一樣，之前犯過嘅一定要一齊記住，最後嗰版唔可以再犯任何一樣；最好一次過就過。 */
function plusMemPart(ctx){
  const pg = ((ctx && ctx.mem) || []).filter(Boolean).slice(-12), bk = ((ctx && ctx.memBook) || []).filter(Boolean).slice(0, 6);
  const L = [];
  if(pg.length) L.push('【呢版之前幾稿犯過（機器捉到；今次一樣都唔准再犯）】\n' + pg.map(function(x){ return '－' + x; }).join('\n'));
  if(bk.length) L.push('【本書其他版第一稿最常犯（今次一開始就要避開）】\n' + bk.map(function(x){ return '－' + x; }).join('\n'));
  if(ctx && ctx.sibNote) L.push(ctx.sibNote);
  if(ctx && ctx.styleNote) L.push(ctx.styleNote);
  return (L.length ? '\n\n' + L.join('\n\n') : '') + plusWorkPart(ctx, ctx && ctx.card ? 'script' : 'norm');
}
/* 11-07a 科學 A2／B1（活動冊）：學霸稿十一版、十五版洩咗練習答案，評審逐版刪。源頭喺張卡——
   欄二答案句好多時就係本版要填嘅嘢（B1 第 9 版：「磁鐵能夠吸引鐵造的物件」＝橫線答案，卡自己 note 都話答案留白），
   禁洩又淨係描述（「步驟空格答案」），寫稿嗰個唔知實際要避邊幾隻字。普通稿實驗頁「記住呢句」講咗實驗結果（B1 第 5、11、14 版）。 */
function plusWorkPart(ctx, kind){
  const pf = (ctx && ctx.profile) || {}, page = (ctx && ctx.page) | 0;
  const row = (((ctx && ctx.plan && ctx.plan.pages) || []).filter(function(x){ return (x.p | 0) === page; })[0]) || {};
  const L = [];
  if(pf.kind === 'hybrid'){
    if(kind === 'card') L.push('【教練合一學習冊：教學詞彙同練習答案界線】本書冇獨立課本，兼教知識同做練習。' +
      '一，核心概念名詞與官方術語（如頁頂課題、主要概念要學嘅關鍵詞）、閱讀小百科／已印答案嘅知識表、練寫範字、書本詞語表、題目作答要求（如最少寫三位同學），全部係教學內容，必須照教照讀，嚴禁放入 secret；滿分答案句要用書本官方字眼，只係唔准講「第一條橫線填某字」。' +
      '二，真正要放入 secret 留白嘅，係情境應用選擇、好壞／正誤圈選、睇圖標示或填動作動詞、配對連線、未做實驗結果；用「」框住原字。' +
      '三，answer 同 secret 嚴禁重疊：凡係放咗入 secret 嘅動作字眼或選項答案，answer 必須避開（寫方法準則句）。' +
      '四，陰濕題同費曼實物用本版冇嘅例子，亦唔准劇透下一頁練習答案；「填充精確位」陰濕題只准辨析易混淆詞義或用題外例句，嚴禁點名「第幾條橫線填某字」報出空橫線答案。');
    else L.push('【教練合一學習冊】本課核心名詞、閱讀小百科（連已印答案嘅知識表）、練寫範字、書本詞語表同作答要求照常教同讀，唔好當謎語收埋；' +
      '帶字母代號（例如 A 至 E）嘅選項表要連埋代號一齊讀，句子兼有圈選詞（如喜好／能力）同橫線時兩樣都要教到判斷方法；' +
      '但情境選擇題、好壞圈選、配對、睇圖填動作詞同未做實驗結果一律嚴格去答案化（只教判斷方法、用題外例示範一次，唔准逐項報答案或講「唔係呢個」排除），亦唔准講「第一條橫線填某字、第二條填某字」或劇透下一頁練習答案。');
  }else if(pf.kind === 'work'){
    if(kind === 'card') L.push('【練習冊：答案句同禁洩】本書係練習冊，本版每一個客觀練習（要填、要圈、要剔、要配對）嘅答案都係禁洩。' +
      '一，answer 唔准係本版練習嘅答案（唔准係將括號、橫線、選項填好嘅句子）；寫準則句：點判斷、點揀、睇邊度，書面語，而且嚴禁同 secret 重疊。' +
      '例如：比較兩樣東西時，每次只可以改變一個條件，其他條件都要一樣。' +
      '二，secret 只放客觀練習嘅答案原字或完整配對詞組，用「」框住（例如中文「老師」、英文「his whistle」「a fire station」）；嚴禁放入閱讀小百科已印答案、練寫範字、書本詞語表、作答要求、單一英文功能詞（I/you/he/she/they/who/what/when/where/is/are 等），或者表單／個人資料欄（日期欄、家長簽名、班別、姓名、家人稱謂、自評分數、畫圖內容——嗰啲寫喺 deans 就得，唔好入 secret）。' +
      '三，陰濕題同費曼實物用本版冇嘅例子，亦唔准提早劇透下一頁練習題嘅答案。');
    else L.push('【練習冊】本版每一個客觀練習（要填、要圈、要剔、要配對）嘅答案都係禁洩：教準則同方法，示範用本版冇嘅例子；' +
      '唔准逐項講出本版嘅答案（邊樣配邊樣、邊格剔定叉、橫線填乜字），亦唔准講「唔係呢個、唔係嗰個」咁排除選項；' +
      '書本印咗出嚟嘅閱讀小百科（含已印知識表）、練寫範字同作答要求則照實教；' +
      '同時唔准提早劇透【下一頁嘅字】入面練習題嘅配對／填空答案，亦唔准喺回指時直接講出上一頁練習嘅答案。' +
      (kind === 'script' ? '滿分答案句照卡嘅準則句寫，唔准係將本版題目填好嘅句子。' : ''));
  }
  if(kind !== 'card' && row.type === 'K')
    L.push('【實驗頁】實驗未做嘅部分（估計、探究問題、步驟、風險評估）：唔准講實驗結果——「記住呢句」、口訣、總結都唔准；講點試、點公平、點記錄，結果等佢做完先知。');
  if(row.type === 'I' && pf.subj !== 'mus')
    L.push(kind === 'card'
      ? '【聆聽頁】冇正式錄音稿，切勿估計或寫出各題選項答案；answer 寫聆聽方法準則句（唔准寫具體選項內容做滿分答案句）。'
      : '【聆聽頁】冇正式錄音稿：唔准代答或排除任何選項；如需示範練習段，必須換全新人物同事物（唔准用書上人物名或選項字眼）；亦唔准叫小朋友請爸爸上網找課本錄音，講明等老師上堂播。');
  return L.length ? '\n\n' + L.join('\n') : '';
}
function plusCardMsgs(ctx){
  const pthCard = (ctx.profile || {}).lang === 'pth'
    ? '\n\n【普通話書考點卡用字】本書係普通話中文科：卡入面嘅 point、answer、traps、feynman、life 一律用繁體規範書面普通話寫，唔准用廣東話口語字詞（例如：唔、嘅、咗、冇、諗、剔／打剔［改用「打勾／勾選」］、一個位、易跌、跌落、調亂、跟住、入面、揀、穩陣、幾時、正正、估一估、肚餓、姑姐、一條題目）。'
    : '';
  return [{role:'system', content:plusSys()},
          {role:'user', content:plusImgMsg(plusBookHead(ctx) + '\n\n' + plusPageCtx(ctx) + '\n\n' + PLUS_ASK_CARD + pthCard + plusWorkPart(ctx, 'card') + '\n\n' + plusTail('card', (ctx.profile || {}).lang), ctx.img, ctx.img2)}];
}
function plusScriptMsgs(ctx){
  return [{role:'system', content:plusSys()},
          {role:'user', content:plusImgMsg(plusBookHead(ctx) + '\n\n' + plusPageCtx(ctx) + '\n\n【已批嘅卡（照佢寫）】\n' +
                                          JSON.stringify(ctx.card || {}) + '\n\n' + PLUS_ASK_SCRIPT + '\n\n' +
                                          plusTail('script', (ctx.profile || {}).lang, plusMarkerFor(ctx.plan, ctx.page, (ctx.profile || {}).lang)) + plusMemPart(ctx), ctx.img, ctx.img2)}];
}
/* 機檢（佢 MetaPrompt 第五節收貨檢查表，淨係機器查得到嘅；質素由爹哋審）。
   回傳 [{lv:'FAIL'|'WARN', why}]。ctx：{lang, marker, prevMarker, page, refs, secret, skip} */
const PLUS_FAIL_WORDS = [
  ['首先', '旁白入侵'], ['總結', '旁白入侵'], ['本頁', '旁白入侵'],
  ['答案係', '洩答案'], ['應該填', '洩答案'], ['正確答案', '洩答案'],
  ['叻', '稱呼／讚美'], ['聰明', '稱呼／讚美'], ['乖女', '稱呼／讚美'], ['靚女', '稱呼／讚美'], ['寶貝', '稱呼／讚美'],
  ['好簡單', '難度誠實'], ['好容易', '難度誠實'], ['一定識', '難度誠實'],
  ['冇所謂', '舊產品復辟'], ['你估', '舊產品復辟'], ['記住呢句', '舊產品復辟'],
  ['五官全部', '事實關已知錯句'], ['五官都係', '事實關已知錯句'], ['魚版嘅鼻', '事實關已知錯句'],
  ['粒粒就係味蕾', '事實關已知錯句'], ['各管各', '事實關已知錯句'], ['各探各樣', '事實關已知錯意'],
  ['各司其職', '事實關已知錯意'], ['掉換就收唔到', '事實關已知錯意'],
  ['又有人話', '口頭禪三連'], ['再有人話', '口頭禪三連'],
  ['我唔代', '工序旁白'], ['我唔會代', '工序旁白'], ['我唔會逐', '工序旁白'], ['我唔報', '工序旁白'], ['我唔逐', '工序旁白'],
  ['先攞分', '冇根據評分聲明']
];
function plusCount(s, w){ let n = 0, i = -1; while((i = s.indexOf(w, i + 1)) >= 0) n++; return n; }
/* 29d（Unit 3 大審查）：兩種稿都查。
   一，英文稿講頁碼（Page eleven——書上印嘅頁碼同版號差兩版，講咗仲要係錯嘅）。
   二，作屋企人：學生檔案淨係有一個兩歲妹妹（Unit 3 學霸稿寫咗 big brother）。
   三，分隔線（===END===）漏咗入稿。 */
const PLUS_EN_NUM = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty';
const PLUS_PAGE_EN_RE = new RegExp('\\bpages? (\\d+|(' + PLUS_EN_NUM + ')([- ](' + PLUS_EN_NUM + '))?)\\b', 'i');
const PLUS_FAMILY_RE = /\byour (big |little |older |younger |baby )?brothers?\b|\byour (big |older )sisters?\b|你(個|嘅|的)?(哥哥|弟弟|家姐|姐姐)/i;
/* 30c：妹妹做讀者，佢有家姐、冇妹妹。 */
const PLUS_FAMILY_RE_SMALL = /\byour (big |little |older |younger |baby )?brothers?\b|\byour (little |younger |baby )sisters?\b|你(個|嘅|的)?(哥哥|弟弟|妹妹|細妹)/i;
/* 11-02a：扮聽到佢答（音樂一上第 8 版普通稿、第 49 版學霸稿）——北極星二：唔准對細路講大話。 */
const PLUS_HEAR_RE = /你答(得)?啱|答啱(咗|喇|晒|嘞)|你啱喇|答對了|你答對|(?:。。。|\.\.\.|？|\?)\s*(?:對啦|對了|對，|沒錯|冇錯|啱喇|啱晒|講得啱|說得對|答得好)|\byou got it right\b|\byou('| a)re right\b/i;
/* 11-02a：app／MetaPrompt 內部用語漏咗入稿（第 11 版「按特殊頁處理」、第 49 版「收網頁」）。 */
const PLUS_JARGON = ['收網頁', '頁型', '考點卡', '升層', '禁洩', '特殊頁', '樣板頁', '卡欄', '費曼', '機檢', '逐字稿', '個核係'];
/* 11-02a：普通稿頁型字數上限（n09；漢字，中文書）。長過三成就 WARN（音樂一上 24／46 版超，最多兩倍）。 */
const PLUS_NORM_LEN = {B:250, C:500, D:500, E:400, F:350, G:500, H:350, I:300, J:450, K:400, L:250};
function plusSibRe(reader, lang){
  if(lang === 'en') return /\b(little |big |baby |younger |older )?sister\b/i;
  return reader === 'small' ? /家姐|姐姐/ : /妹妹|細妹/;
}
function plusCommonCheck(s, c, add){
  if(/^\s*===/m.test(s)) add('FAIL', '分隔線（===）漏咗入稿');
  if(/[＿_]{2,}/.test(s)) add('FAIL', '橫線空白（＿＿）漏咗入稿（TTS 會讀唔出，改用講法帶過）');
  if(/[\u4e00-\u9fff]　+[\u4e00-\u9fff]/.test(s)) add('FAIL', '字之間有全形空格（TTS 會停頓怪異）');
  const hear = PLUS_HEAR_RE.exec(s); if(hear) add('FAIL', '扮聽到佢答：「' + hear[0] + '」（TTS 聽唔到佢答）');
  PLUS_JARGON.forEach(function(w){ if(s.indexOf(w) >= 0) add('FAIL', '內部用語入稿：「' + w + '」'); });
  /* 11-02a William：「成本書妹妹三四次就夠」——其他版已經講夠，呢版再提就 WARN（YOLO 會自動改）。 */
  const sibRe = plusSibRe(c.reader, c.lang);
  const sibInBook = !!(c.pageText && sibRe.test(String(c.pageText)));
  if(!sibInBook && c.sib && (c.sib.used | 0) >= (c.sib.max | 0) && sibRe.test(s))
    add('WARN', '本書已經有 ' + c.sib.used + ' 版講過' + (c.sib.name || '屋企人') + '（最多 ' + c.sib.max + ' 版）：呢版唔好再提');
  if(c.lang === 'en'){ const m = PLUS_PAGE_EN_RE.exec(s); if(m) add('FAIL', '講咗頁碼：「' + m[0] + '」'); }
  const f = (c.reader === 'small' ? PLUS_FAMILY_RE_SMALL : PLUS_FAMILY_RE).exec(s); if(f) add('FAIL', '作咗屋企人（照【屋企】冇呢個人）：「' + f[0] + '」');
  /* 30a：中文稿嘅停頓係「。。。」，一樣唔好句句都用（block 04 第五條）。 */
  const L = s.split('\n').filter(function(x){ return x.trim(); });
  const d = L.filter(function(x){ return /(\.\.\.|。。。|…)\s*$/.test(x); }).length;
  if(L.length >= 8 && d / L.length > 0.6) add('WARN', '差唔多句句都用停頓收尾（' + d + '／' + L.length + ' 行），TTS 會停到好碎');
}
/* 29c／12-11a：普通話稿（中文科）唔准有廣東話專用字同常見粵語詞組（block 10 三之二）。 */
const PLUS_YUE_CH = '嘅咗冇佢喺哋唔啲嚟嘢嗰咩睇咁啱攞嘥㗎諗';
const PLUS_PTH_YUE_WORDS = [
  '你估', '估一估', '估錯', '估完', '點解', '今次', '大個', '一個位', '有個位', '最後個位', '會跌', '跌落', '易跌', '跌的位', '想錯的位', '調亂',
  '毛公仔', '街市', '踩單車', '鑊鏟', '頸巾', '箭嘴', '話你知', '呢句', '孖生', '入面', '跟住', '穩陣', '幾時', '好易',
  '過得到', '聽得明', '看得明', '有齊', '看齊', '起屋', '肚餓', '擺位', '姑姐', '一隻馬', '令到', '頭個', '最後句', '去到',
  '一架汽車', '幾架汽車', '三架汽車', '兩架汽車', '只有一架', '大個子',
  '陰濕', '剔格', '打剔', '剔選', '剔法', '找續', '試味', '行到', '行出', '識了', '一條題目', '一條問題', '考你一條', '還有一條陷阱', '再來一條', '幾條問題'
];
const PLUS_PTH_YUE_RE = [
  /(?:就|要|別|不要|只|多|全|都|亂|先|再|去|把.{0,4})剔(?!除)|剔(?:了|走|齊|多項|哪|錯|反|進去|起來|剩|上|它|掉|下)/,
  /(?:第[一二三四五六七八九十]|這|那|還有|再來|問|答)一?條(?:題|問題)/,
  /叫(?:它|他|她|這個|這)做/,
  /(?:揀|砌)(?:一個|個|出|對|錯|到|積木|好)/
];
function plusPthCheck(s, add){
  const str = String(s || '');
  const hit = []; str.split('').forEach(function(ch){ if(PLUS_YUE_CH.indexOf(ch) >= 0 && hit.indexOf(ch) < 0) hit.push(ch); });
  if(hit.length) add('FAIL', '普通話稿有廣東話字：' + hit.join('、') + '（要寫普通話書面語）');
  const wHit = PLUS_PTH_YUE_WORDS.filter(function(w){ return str.indexOf(w) >= 0; });
  PLUS_PTH_YUE_RE.forEach(function(re){ const m = re.exec(str); if(m && wHit.indexOf(m[0]) < 0) wHit.push(m[0]); });
  if(wHit.length) add('FAIL', '普通話稿夾咗廣東話詞語：' + wHit.slice(0, 6).join('、') + '（改做規範普通話表達；打✓請寫「打勾／勾選」，唔好用「剔」）');
  if(/答案是|應該填上/.test(str)) add('FAIL', '洩答案：「' + /答案是|應該填上/.exec(str)[0] + '」');
}
/* 12-11b／12-11c 禁洩詞抽出：支援「原字」括號格式，自動忽略表單欄位名（日期欄、家長簽名等）及單一高頻虛字／數字（一、兩、隻、畫等），免誤殺成篇中文稿。 */
const PLUS_SECRET_FIELD_RE = /^(?:訪問)?日期欄?$|^家長簽名欄?$|^簽名欄?$|稱謂|肖像|評分|班別|姓名|行動內容|好習慣|影片(?:嘅)?內容|括號入面|邊幾個|邊一格|要圈嘅物品|圈叉判斷|開放答案|答案選項|答案字母|哪一幅|哪幅|次序$|^clock time$|^two things$|^job picture$/i;
const PLUS_SECRET_COMMON1 = '一二兩三四五六七八九十個隻張條把的了是在有和與不也都這那大小上下中人手心日畫說看走做來去給為要';
/* 2026-12-17b：英文高頻功能詞白名單（代名詞、疑問詞、助動詞、介詞冠詞、基本指令詞）——嚴禁單獨做禁洩詞，避免 P17 單字母 I 誤殺 In the test 死循環或 P15 逼出外星英文。 */
const PLUS_EN_SECRET_STOP = new Set((
  'a an the i me my mine you your yours he him his she her hers it its we us our ours they them their theirs ' +
  'who what when where why how which whose whom ' +
  'is are am was were be been being do does did have has had can could will would shall should may might must ' +
  'in on at by to of for with from up down out off into over under near ' +
  'and or but so if then not no yes all some any every each both many much more most ' +
  'this that these those here there one two three four five six seven eight nine ten ' +
  'now today yesterday tomorrow very too also just only ' +
  'know every need use home work help like likes want wants go goes wear wears play plays say says look see read write check circle tick draw colour'
).split(/\s+/));
function plusEscRe(s){ return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function plusIsEnToken(w){ return /[A-Za-z]/.test(String(w || '')) && !/[一-鿿]/.test(String(w || '')); }
function plusEnWords(w){ return String(w || '').toLowerCase().match(/[a-z']+/g) || []; }
function plusEnBadSecret(w, isPrev){
  const ws = plusEnWords(w);
  if(!ws.length) return true;
  if(ws.length === 1){
    if(isPrev) return true;   /* 英文跨頁前頁禁洩必須係 >=2 個英文字嘅答案詞組 */
    if(ws[0].length <= 1 || PLUS_EN_SECRET_STOP.has(ws[0])) return true;
  }
  if(isPrev){
    /* 純功能詞短語（例如 He is / She is / They are / It is）唔做跨頁封殺 */
    if(ws.every(function(x){ return PLUS_EN_SECRET_STOP.has(x); })) return true;
  }
  return false;
}
function plusSecretHit(text, w, lang){
  const s = String(text || ''), tok = String(w || '').trim();
  if(!s || !tok) return false;
  if(lang === 'en' || plusIsEnToken(tok)){
    const re = new RegExp('(?:^|[^A-Za-z])' + plusEscRe(tok) + '(?=$|[^A-Za-z])', 'i');
    return re.test(s);
  }
  return s.indexOf(tok) >= 0;
}
function plusSecretTokens(list, minLen, lang, isPrev){
  const out = [], ml = minLen || 1;
  const ok = function(w){
    if(!w) return false;
    if(/[＿_]/.test(w) || PLUS_SECRET_FIELD_RE.test(w)) return false;
    if(lang === 'en' || plusIsEnToken(w)){
      if(plusEnBadSecret(w, !!isPrev)) return false;
      return true;
    }
    if(w.length < ml) return false;
    if(w.length === 1 && PLUS_SECRET_COMMON1.indexOf(w) >= 0) return false;
    return true;
  };
  (list || []).forEach(function(item){
    const raw = String(item || '').trim();
    if(!raw) return;
    const quoted = [];
    const re = /「([^」]{1,28})」/g; let m;
    while((m = re.exec(raw)) !== null){
      const w = m[1].trim();
      if(ok(w)) quoted.push(w);
    }
    if(quoted.length){
      quoted.forEach(function(w){ if(out.indexOf(w) < 0) out.push(w); });
      return;
    }
    const maxRaw = (lang === 'en' || plusIsEnToken(raw)) ? 32 : 14;
    if(raw.length <= maxRaw && !/[＿_：:（）()、，。]/.test(raw) && ok(raw)){
      if(out.indexOf(raw) < 0) out.push(raw);
    }
  });
  return out;
}
/* 12-11a：本版課文白名單檢查——課文原生術語（例如 ABB式）或人物描寫（例如「尼尼不是很聰明」）唔應該被一刀切殺錯。 */
function plusBadLatin(s, pageText){
  const toks = String(s || '').match(/[A-Za-z]+/g) || [], pt = String(pageText || '');
  const bad = [];
  toks.forEach(function(w){
    if(pt && pt.indexOf(w) >= 0) return;
    if(bad.indexOf(w) < 0) bad.push(w);
  });
  return bad;
}
const PLUS_PRAISE_SMART_RE = /你好聰明|你真聰明|你太聰明|你很聰明|你這麼聰明|你那麼聰明|真是聰明|聰明的小朋友|聰明寶寶/;
const PLUS_PRAISE_LEK_RE = /你好叻|你真叻|你太叻|你咁叻|你最叻|好叻呀|好叻仔|好叻女|真係叻|叻女|叻仔|叻過人|比人叻|叻過其他人|真係好叻/;
function plusSimpHits(s){
  const map = (typeof window !== 'undefined' && window.S2T_MAP) || null;
  if(!map) return [];
  const out = [];
  String(s || '').split('').forEach(function(ch){
    if(map[ch] && map[ch] !== ch && out.indexOf(ch) < 0) out.push(ch);
  });
  return out;
}
/* 英文書（學霸、普通都用）：block 12 第六節。 */
const PLUS_EN_FAIL = [
  [/\bclever\b/i, '稱呼／讚美'], [/\bsmart\b/i, '稱呼／讚美'], [/\bgenius\b/i, '稱呼／讚美'], [/\bgood girl\b/i, '稱呼／讚美'],
  [/\bsweetie\b/i, '稱呼／讚美'], [/\bthe answer is\b/i, '洩答案'], [/\bthe correct answer\b/i, '洩答案'],
  [/\b(so|very|really) easy\b/i, '難度誠實'], [/\bso simple\b/i, '難度誠實'], [/\bin summary\b/i, '旁白入侵']
];
/* 10-23a：AI 將思考過程當稿交（第 14 版成段「Let me work through this carefully」）——兩種稿都要捉。 */
const PLUS_LEAK_RE = /爆咗 token 上限|(^|\n)\s*(Let me (work|think|count|check|draft|re-read|reconsider)|Hmm[,.]|Okay, so|Draft:|Final assembly)|\*\*/;
function plusLeak(s, add){ if(PLUS_LEAK_RE.test(s)) add('FAIL', 'AI 將思考過程寫咗入稿（唔係稿，撳 ↻ 重寫）'); }
function plusEnCheck(s, add){
  const cjk = s.match(/[\u3400-\u9fff\uff01-\uff5e\u3001-\u3011]/g);
  if(cjk) add('FAIL', '英文稿有中文字或者全形符號：' + cjk.filter(function(c, i, a){ return a.indexOf(c) === i; }).slice(0, 8).join(''));
  if(/[ˈˌəɪʊʃʒθðŋæɑɒɔɛʌː]/.test(s) || /\/[a-zˈ]{1,8}\//i.test(s)) add('FAIL', '音標入侵');
  PLUS_EN_FAIL.forEach(function(w){ const m = w[0].exec(s); if(m) add('FAIL', w[1] + '：「' + m[0] + '」'); });
  const long = s.split(/[.!?\n]+/).filter(function(x){ return x.trim().split(/\s+/).filter(Boolean).length > 15; });
  if(long.length) add('WARN', '有 ' + long.length + ' 句多過十五個字：「' + long[0].trim().slice(0, 60) + '…」');
}
function plusCheck(text, ctx){
  const s = String(text || ''), c = ctx || {}, out = [];
  const add = function(lv, why){ out.push({lv:lv, why:why}); };
  if(c.skip) return s.trim() === plusSkipLine(c.lang) ? out : [{lv:'FAIL', why:'功能頁淨係准一句 skip 句'}];
  plusLeak(s, add);
  plusCommonCheck(s, c, add);
  if(/[*#\[\]()（）【】<>]/.test(s)) add('FAIL', '符號入侵（星號、井號、括號）');
  if(c.lang === 'en') plusEnCheck(s, add);
  if(c.lang === 'pth') plusPthCheck(s, add);
  if(c.lang !== 'en'){
    const badLat = plusBadLatin(s, c.pageText);
    if(badLat.length) add('FAIL', '英文字母（拼音或音標入侵）：' + badLat.slice(0, 6).join('、'));
    const simp = plusSimpHits(s);
    if(simp.length) add('FAIL', '簡體字入侵：' + simp.slice(0, 10).join(''));
    const han = (s.match(/[\u4e00-\u9fff]/g) || []).length;
    if(han < 120) add('FAIL', '短過一百二十個漢字（而家得 ' + han + ' 字，內容太短或者修稿被截斷）');
  }else{
    const wc = s.split(/\s+/).filter(Boolean).length;
    if(wc < 40) add('FAIL', '短過四十個字（內容太短或者修稿被截斷）');
  }
  if(c.lang !== 'en' && /[0-9０-９]/.test(s)) add('FAIL', '阿拉伯數字（TTS 硬規格第四條：數字寫中文字）');
  if(/第[一二三四五六七八九十百零兩〇0-9]+[頁版]/.test(s)) add('FAIL', '講咗頁碼（TTS 硬規格第七條）');
  if(/——|──|－－|--/.test(s)) add('FAIL', '破折號（TTS 風險）');
  if(PLUS_BELOW_RE.test(s)) add('FAIL', '旁白入侵：「以下」');
  PLUS_FAIL_WORDS.forEach(function(w){
    if(s.indexOf(w[0]) < 0) return;
    if(w[0] === '聰明' && c.pageText && String(c.pageText).indexOf('聰明') >= 0 && !PLUS_PRAISE_SMART_RE.test(s)) return;
    if(w[0] === '叻' && !PLUS_PRAISE_LEK_RE.test(s)) return;
    if(w[0] === '總結' && c.pageText && String(c.pageText).indexOf('總結') >= 0) return;
    add('FAIL', w[1] + '：「' + w[0] + '」');
  });
  if(plusCount(s, '有人話') > 1) add('WARN', '「有人話」一頁多過一次');
  if(plusCount(s, '好多小朋友') > 1) add('WARN', '「好多小朋友」一頁多過一次（新口頭禪）');
  const MK = plusMarks(c.lang);
  const marks = MK.filter(function(m){ return s.indexOf(m) >= 0; });
  if(!marks.length) add('FAIL', '冇滿分答案句標記（' + MK.map(function(m){ return m.replace(/[：:]$/, ''); }).join('／') + '）');
  else {
    /* 29d：Unit 3 第 14 版「In your workbook, write:」之後就轉行，冇滿分答案句。 */
    if(marks.some(function(m){ return s.split('\n').some(function(l){ const i = l.indexOf(m); return i >= 0 && !l.slice(i + m.length).replace(/[.。…\s]/g, ''); }); }))
      add('FAIL', '標記後面冇滿分答案句（要寫喺標記同一行）');
    if(c.marker && marks.indexOf(c.marker) < 0) add('WARN', '標記唔係 app 指定嗰個（' + c.marker + '）');
    /* 11-02a：block 10 三——廣東話書嘅滿分答案句照書面語（佢要照抄落簿）。音樂一上 5 版夾咗「嘅、唔、嗰」。 */
    if(c.lang === 'yue'){
      const yue = [];
      s.split('\n').forEach(function(l){ marks.forEach(function(m){ const i = l.indexOf(m); if(i < 0) return;
        (l.slice(i + m.length).split(/[。！？]/)[0].match(/./g) || []).forEach(function(ch){ if(PLUS_YUE_CH.indexOf(ch) >= 0 && yue.indexOf(ch) < 0) yue.push(ch); }); }); });
      if(yue.length) add('FAIL', '滿分答案句要用書面語（佢要照抄落簿）：有「' + yue.join('、') + '」');
    }
    const mkTotal = MK.reduce(function(a, m){ return a + plusCount(s, m); }, 0);
    if(mkTotal > 2) add('FAIL', '滿分答案句標記重複太多次（' + mkTotal + ' 次）：L 頁多條答案只准喺第一條前用一次標記，其餘用 。。。 隔開');
    if(c.prevMarker && marks.indexOf(c.prevMarker) >= 0) add('WARN', '同上一個內容頁用咗同一個標記');
  }
  let rest = s; MK.forEach(function(m){ rest = rest.split(m).join(''); });
  if(c.lang !== 'en' && rest.indexOf('考試') >= 0) add('WARN', '標記以外出現「考試」');
  const back = ['上次學過', '之前學過', '之前講過', '上一頁', '上一個單元'].filter(function(w){ return s.indexOf(w) >= 0; });
  const refs = (c.refs || []).filter(function(r){ return r && (r.page | 0) > 0; });
  if(back.length && !refs.length) add('FAIL', '回指（' + back.join('、') + '）但卡欄七冇「本頁回指」聲明');
  refs.forEach(function(r){ if((r.page | 0) >= (c.page | 0)) add('FAIL', '回指頁碼大過或等於本頁：' + (r.what || '') + '→第' + r.page + '頁'); });
  const ptStr = String(c.pageText || '');
  plusSecretTokens(c.secret, 1, c.lang, false).forEach(function(w){
    if(plusSecretHit(s, w, c.lang)) add('FAIL', '講咗本頁禁洩答案：「' + w + '」');
  });
  plusSecretTokens(c.prevSecret, 4, c.lang, true).forEach(function(w){
    if(ptStr && plusSecretHit(ptStr, w, c.lang)) return;   /* 本頁課文／寫寫看明印要教嘅詞，唔當洩漏前頁答案 */
    if(plusSecretHit(s, w, c.lang)) add('FAIL', '講咗前頁禁洩答案：「' + w + '」');
  });
  if(c.lang !== 'en' && c.chars){
    const odd = [];
    (s.match(/[一-鿿]/g) || []).forEach(function(ch){
      if(c.chars.indexOf(ch) >= 0 || PLUS_CHARS_EXT.indexOf(ch) >= 0) return;
      if(ptStr && ptStr.indexOf(ch) >= 0) return;
      if(odd.indexOf(ch) < 0) odd.push(ch);
    });
    if(odd.length) add('WARN', '常用字表以外：' + odd.join(''));
  }
  return out;
}
/* 普通版機檢（v1.7 教學深度規格乙、戊、己 ＋ TTS 硬規格；淨係機器查得到嘅）。
   ⚠ 唔可以用學霸嗰張 PLUS_FAIL_WORDS：「你估」「記住呢句」喺普通版係規定要有嘅固定講法。 */
/* 2026-12-16a：「以下」改用語境判斷，避免誤殺「所以下次」「所以下面」（人文 3A 第 4 版慘案）。 */
const PLUS_BELOW_RE = /(?:^|[，。：:；;\n])\s*以下|以下(?:係|是|幾|這|呢|為|內容|題目|幾點|幾樣)/;
const PLUS_NORM_FAIL = [['首先', '旁白入侵'], ['總結', '旁白入侵'], ['本頁', '旁白入侵'], ['呢一頁係', '旁白入侵'],
  ['答案係', '洩答案'], ['應該填', '洩答案'], ['正確答案', '洩答案'],
  ['叻', '稱呼／讚美'], ['聰明', '稱呼／讚美'], ['乖女', '稱呼／讚美'], ['靚女', '稱呼／讚美'], ['寶貝', '稱呼／讚美'],
  ['好簡單', '難度誠實'], ['好容易', '難度誠實'], ['一定識', '難度誠實'], ['好易㗎咋', '難度誠實'],
  ['再講多次', '工序旁白'], ['重複一次', '工序旁白']];
function plusNormCheck(text, ctx){
  const s = String(text || ''), c = ctx || {}, out = [];
  const add = function(lv, why){ out.push({lv:lv, why:why}); };
  if(c.skip) return s.trim() === plusSkipLine(c.lang) ? out : [{lv:'FAIL', why:'功能頁淨係准一句 skip 句'}];
  plusLeak(s, add);
  plusCommonCheck(s, c, add);
  if(/[*#\[\]()（）【】<>]/.test(s)) add('FAIL', '符號入侵（星號、井號、括號）');
  if(/——|──|－－|--/.test(s)) add('FAIL', '破折號（TTS 風險）');
  if(c.lang === 'en'){
    plusEnCheck(s, add);
    if(s.split(/\s+/).filter(Boolean).length < 20) add('FAIL', '短過二十個字（交咗張空頁）');
    return out;
  }
  if(c.lang === 'pth') plusPthCheck(s, add);
  const badLatN = plusBadLatin(s, c.pageText);
  if(badLatN.length) add('FAIL', '英文字母（拼音或音標入侵）：' + badLatN.slice(0, 6).join('、'));
  const simpN = plusSimpHits(s);
  if(simpN.length) add('FAIL', '簡體字入侵：' + simpN.slice(0, 10).join(''));
  if(/[0-9０-９]/.test(s)) add('FAIL', '阿拉伯數字（TTS 硬規格第四條：數字寫中文字）');
  if(/第[一二三四五六七八九十百零兩〇0-9]+[頁版]/.test(s)) add('FAIL', '講咗頁碼（TTS 硬規格第七條）');
  const lim = plusNormLimit(c.ptype, c.pair, c.bookKind), han = (s.match(/[一-鿿]/g) || []).length;
  if(lim && han > lim * 1.3) add('WARN', '長過頁型規格（' + c.ptype + ' 頁最多大約 ' + lim + ' 字，而家 ' + han + ' 字）：刪走重複同多餘例子');
  if(PLUS_BELOW_RE.test(s)) add('FAIL', '旁白入侵：「以下」');
  PLUS_NORM_FAIL.forEach(function(w){
    if(s.indexOf(w[0]) < 0) return;
    if(w[0] === '聰明' && c.pageText && String(c.pageText).indexOf('聰明') >= 0 && !PLUS_PRAISE_SMART_RE.test(s)) return;
    if(w[0] === '叻' && !PLUS_PRAISE_LEK_RE.test(s)) return;
    if(w[0] === '總結' && c.pageText && String(c.pageText).indexOf('總結') >= 0) return;
    add('FAIL', w[1] + '：「' + w[0] + '」');
  });
  if((s.match(/[一-鿿]/g) || []).length < 30) add('FAIL', '短過三十個漢字（交咗張空頁）');
  if(c.lang !== 'pth' && plusCount(s, '記住呢句') >= 3) add('WARN', '「記住呢句」出現三次或以上');
  return out;
}
/* 29a 自動整理：純格式嘅錯（星號、井號、括號、破折號、英文稿嘅全形標點、markdown 項目符號），唔使問 AI，app 自己執。
   ⚠ 中文稿嘅全形標點唔郁（「考試咁寫：」「。。。」係規定寫法）。 */
function plusTidy(s, lang){
  let t = String(s || '').replace(/\r/g, '');
  t = t.replace(/^\s*===(PAGE \d+|END)===\s*$/gm, '');
  /* 12-11a：中文稿先自動轉繁體（s2tPure，唔會將「沒有」轉做「冇」），從根源清零簡體返工。 */
  if(lang !== 'en' && typeof window !== 'undefined' && typeof window.s2tPure === 'function') t = window.s2tPure(t);
  /* 11-02a：中文稿停頓規定寫「。。。」（音樂一上學霸第 36 版用咗英文 ...；12-11a 亦清走「。 。 。」空格）。 */
  if(lang !== 'en'){
    t = t.replace(/。\s+。\s+。/g, '。。。').replace(/[ \t]*(\.{3,}|…+)[ \t]*/g, '。。。').replace(/。{4,}/g, '。。。');
    t = t.replace(/([\u4e00-\u9fff])　+([\u4e00-\u9fff])/g, '$1，$2');
    t = t.replace(/打鈎/g, '打勾').replace(/鈎選/g, '勾選');
  }
  /* 29d：滿分答案句係要佢照寫落簿嘅，句尾要係句號，唔係停頓（Unit 3 十幾版都寫咗「I have a new yo-yo...」）。 */
  plusMarks(lang).forEach(function(m){
    t = t.split('\n').map(function(l){ return l.indexOf(m) >= 0 ? l.replace(/\s*(\.\.\.|…|。。。)\s*$/, lang === 'en' ? '.' : '。') : l; }).join('\n');
  });
  t = t.replace(/\*\*|__/g, '').replace(/^#+\s*/gm, '').replace(/^\s*[-•·]\s+/gm, '');
  t = t.replace(/[*#\[\]()（）【】<>]/g, '');
  t = t.replace(/\s*(——|──|－－|--)\s*/g, lang === 'en' ? ', ' : '，');
  if(lang === 'en'){
    t = t.replace(/\s+[—–]\s+|[—–]/g, ', ');
    t = t.replace(/。。。|…|\.{4,}/g, '...').replace(/，/g, ', ').replace(/。/g, '. ').replace(/！/g, '! ').replace(/？/g, '? ')
         .replace(/：/g, ': ').replace(/；/g, '; ').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/、/g, ', ');
    t = t.replace(/ +([,.!?;:])/g, '$1').replace(/([,!?;:])(?=[A-Za-z])/g, '$1 ');
    /* 2026-12-17b：自動清理英文稿過密行尾停頓（防止模仿中文樣板句句用 ... 浪費修稿）。 */
    const rawLines = t.split('\n');
    const nonEmpty = rawLines.filter(function(l){ return l.trim(); });
    const dotLines = nonEmpty.filter(function(l){ return /\.\.\.\s*$/.test(l); }).length;
    if(nonEmpty.length >= 6 && dotLines / nonEmpty.length > 0.5){
      const keepCue = /\?\s*\.\.\.\s*$|\b(guess|think|listen|wait|your turn|right or wrong|true or false|which one|what do you|how do you|who |where |when |why |can you|do you|is it|are they|blank|find it|say it)\b/i;
      const keepOpen = /\b(I want to be|I need a|I use my|Yesterday I|because|needs|am a)\s*\.\.\.\s*$/i;
      const stripDot = function(l){
        if(!/\.\.\.\s*$/.test(l)) return l;
        if(/[?!]\s*\.\.\.\s*$/.test(l)) return l.replace(/\s*\.\.\.\s*$/, '');
        return l.replace(/\s*\.\.\.\s*$/, '.');
      };
      let cleaned = rawLines.map(function(l){
        if(!/\.\.\.\s*$/.test(l)) return l;
        if(keepCue.test(l) || keepOpen.test(l)) return l;
        return stripDot(l);
      });
      const ne2 = cleaned.filter(function(l){ return l.trim(); });
      const d2 = ne2.filter(function(l){ return /\.\.\.\s*$/.test(l); }).length;
      if(ne2.length >= 6 && d2 / ne2.length > 0.55){
        const strictCue = /\?\s*\.\.\.\s*$|\b(guess|right or wrong|true or false|your turn)\b/i;
        cleaned = cleaned.map(function(l){ return (/\.\.\.\s*$/.test(l) && !strictCue.test(l)) ? stripDot(l) : l; });
      }
      t = cleaned.join('\n');
    }
  }
  return t.replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}
/* 29a AI 修稿：機檢唔過（自動整理之後仲有 FAIL），交返俾 AI 淨係改嗰幾點。
   ⚠ 唔帶成萬字 block（修稿唔使知成套規格，帶咗反而易亂改）；唔夾圖（改字唔使睇圖）；少啲思考（簡單任務，唔好諗爆）。 */
const PLUS_FIX_SYS = [
'你係逐字稿校對員。下面係一份俾小朋友聽嘅逐字稿（佢幾大見【讀者】），會用 TTS 讀出嚟。機器檢查捉到幾個問題。',
'【你要做嘅】淨係改機器列出嘅問題；其他句子、內容、次序、語氣一律唔郁。',
'【點改】',
'符號、括號、星號、井號、破折號：刪走，或者改做逗號、句號。',
'英文稿有中文字或者全形標點：改做簡單英文、半形標點；停頓用 ...。',
'普通話稿有廣東話字：改做普通話書面語（嘅→的、咗→了、冇→沒有、佢→他／她／它、喺→在、哋→們、唔→不、啲→些、嚟→來、嘢→東西、嗰→那、咩→什麼、睇→看、咁→這樣、啱→對、攞→拿），意思唔變。',
'讚能力、讚天分嘅字（clever、smart、叻、聰明之類）：改做讚佢做咗嘅嘢，例如 You checked every word.',
'「答案係」「the answer is」之類：改做講點樣搵答案，唔講答案。講咗禁洩答案：刪走嗰個答案，改做講方法。',
'講咗頁碼：刪走，或者改講 this page、the next page。中文稿阿拉伯數字：改中文字。',
'作咗屋企人：照【讀者】【屋企】改做真係有嘅人（佢做得到嘅嘢），或者改做 your friend、你個朋友。',
'標記後面冇滿分答案句：將滿分答案句寫返喺標記同一行，用句號收尾。',
'內容錯（審稿員捉到，有「改法」）：照改法改嗰一句，意思要啱；其他句子唔郁。',
'冇滿分答案句標記：喺滿分答案句前面加返指定標記，一字唔改。標記用錯：換做指定嗰個。標記重複太多次（L 頁）：只保留第一條前面嗰一個標記，其餘刪走標記改用 。。。 隔開。',
'句子太長：拆做幾句短句。常用字表以外嘅字：換做常用字。',
'長過頁型規格：刪走重複嘅講法同多餘嘅例子；核心、方法、口訣同所有提問要留低。',
'扮聽到小朋友答（你答啱喇之類）：刪走，TTS 聽唔到佢答。內部用語（收網頁、頁型、考點卡、升層之類）：改做小朋友聽得明嘅講法。',
'滿分答案句有廣東話字：答案句佢要照抄落簿，改做書面語（嘅→的、唔→不、係→是、咗→了），標記本身唔郁。',
'本書已經好多版講過屋企人：刪走講佢嗰句，或者改做讀者自己做。',
'內部用語「個核係」：改做「重點係」。洩咗練習答案：刪走嗰個答案，改講點判斷，示範用本版冇嘅例子；唔好剩低一句講一半嘅句子。',
'【唔好整出新問題】改嗰陣「交貨前自查」每一條都要守住；「之前幾轉犯過」嗰啲已經改好咗嘅，唔准改返轉頭；仲喺度嘅，今次一齊改。',
'普通話稿有廣東話詞語（你估、估一估、估錯、一個位、會跌、跌落、調亂、毛公仔、街市、踩單車、一條題目之類）：改做自然規範嘅普通話表達。',
'橫線空白（＿＿）或者字間全形空格：改做口頭講法（例如「空著的地方」「哪一個詞」），唔好留橫線。',
'【唔准】唔准加新內容；唔准刪走整段教學；唔准只輸出改咗嗰一句（必須完整輸出成篇逐字稿）；唔准寫解釋、標題、思考過程；唔准用 markdown。',
'淨係輸出改好嘅成份完整逐字稿正文。'
].join('\n');
/* 30a AI 評審：機檢淨係捉得到格式，捉唔到內容錯（Unit 3：「Grandma is a girl」「The title is the name of the game」
   「You learned this on the last page」其實上一版冇教）。用文字 model、唔夾圖、短 system，逐版睇一次。
   淨係捉肯定係錯嘅；佢引用嘅句一定要真係喺稿入面（app 會核對，對唔到就當佢亂講，唔理）。 */
const PLUS_REVIEW_SYS = [
'你係香港小學教材審稿員。下面係一份俾小朋友聽嘅逐字稿（會用 TTS 讀出嚟；佢幾大、屋企有乜人見【讀者】【屋企】），同埋佢講緊嗰一版書嘅字。',
'你淨係捉「肯定係錯」嘅嘢，唔理風格、唔理長短、唔好提議加內容：',
'一，事實錯：科學、常識、數學、歷史、語文知識講錯（例如講錯一個字嘅意思、講錯文法、Grandma is a girl）。',
'二，講錯本書：話書上有、但本版嘅字冇嘅嘢；講錯上一版教過乜（上一版嘅字喺下面）；講咗頁碼。',
'三，語文錯：英文稿文法錯、串錯字；中文稿錯字、語句唔通；普通話稿夾咗廣東話。',
'四，比喻或者例子本身錯，或者會令小朋友學錯（例如 The title is the name of the game）。',
'五，叫小朋友做佢做唔到嘅嘢；作咗佢冇嘅屋企人（學生檔案喺下面）。',
'六，講咗練習題嘅答案（考點卡有禁洩答案就對住佢；同時必須遵守【書種去答案化界線】——屬於本課必教核心名詞、閱讀小百科連已印答案表格、練寫範字、書本詞語表同作答要求唔算洩答案，唔准誤刪）。',
'七，錯字、簡體字、亂碼（【字表外】列咗稿入面常用字表以外嘅字，逐個睇；樂器名、專有名詞呢啲真字唔使報）。',
'八，同【另一份稿】（同一版嘅普通版／學霸版）講同一樣嘢講法相反：一定有一份錯，錯喺【稿】嗰份就報；如果今次評審緊學霸稿，而學霸稿重複用咗普通版相同嘅生活故事、押韻口訣或完全一樣嘅題外示範例子（見考點卡禁區），亦要報；但核心文法規則、頁面題目要求同「先口講再落筆」呢類學習支援習慣兩版可以共用，唔准誤報。',
'九，全局一致檢查：一旦捉到某個詞彙洩漏練習答案或者寫錯字，必須掃晒成篇稿由頭到尾所有出現該詞嘅句子，一次過全部列出，唔好淨係改第一處漏咗後面幾段。',
'考點卡都可能錯：卡寫錯嘅事實，稿照抄一樣要報。',
'本版嘅字係 OCR 或者睇圖抄嘅：音符、拍號、數學符號、表格好易抄錯。稿同符號對唔上、但同上一版或者下一版對得上，唔好報；唔好淨係靠一兩個符號推翻稿。',
'格式唔使你理，機器另外會查：「。。。」係規定嘅停頓寫法；「考試咁寫」「答題簿就咁寫」「寫低呢句」（普通話書：考試這樣寫、答題簿這樣寫、寫下這一句）係規定嘅標記。',
'改法唔准扮聽到小朋友答（TTS 聽唔到佢答）：問完唔准講「你答啱喇」「對啦」「對了」；改法亦唔准用機檢禁詞（例如「答案係」「應該填」「正確答案」「好簡單」「總結」「以下」）。',
'如果本書係普通話書，你寫喺 fix 入面嘅改寫示範句都必須用規範繁體普通話，嚴禁夾入廣東話字詞（例如「爹哋」「啱啱」「呢個」「睇」「剔」），否則修稿會觸發機檢失敗！',
'【本單元已學頁】【前頁已教升層術語】同【本版回指】列出前面已學內容：只要稿講「前面學過／呢個單元學過／You learned this before」喺呢幾段搵得到就唔算錯，唔好淨係睇【上一版嘅字】就誤殺；另外課文本身出現嘅人物（例如小明嘅妹妹、故事裏嘅媽媽）唔算作屋企人。',
'香港初中人文科正名為「公民、經濟與社會科」（唔好用舊名「生活與社會科」或漏字「公民與社會科」）；如果本版考點卡有升層術語（非「本頁唔加」）而學霸稿成篇漏講，或者本版係單元收網頁（lpage）而學霸稿冇串起前面已學升層術語，要報。',
'書上冇嘅解釋、比喻、生活例子、中學術語（升層）係刻意加嘅，唔算錯；淨係稿聲稱「書上寫住／呢版有」而書上冇，先算。',
'唔肯定就唔好報。冇錯就交空陣列。',
'淨係輸出 JSON：{"issues":[{"quote":"稿入面錯嗰句，逐字抄","why":"錯喺邊，一句","fix":"改做乜，一句"}]}'
].join('\n');
function plusReviewMsgs(ctx){
  const c = ctx.card || null, L = ['【學生檔案】\n' + PLUS_B01 + (ctx.reader ? '\n' + ctx.reader : ''), plusLangRule(ctx.lang),
    '【本版嘅字（第 ' + (ctx.page | 0) + ' 版）】\n' + String(ctx.text || '（冇字）').slice(0, 2200)];
  if(ctx.bookKind === 'hybrid'){
    L.push('【書種去答案化界線：教練合一學習冊（hybrid）】本課核心概念名詞與官方術語、閱讀小百科（連已印答案嘅知識表）、練寫範字、書本詞語表同作答要求屬於教學內容，必須照教照讀，唔算洩答案，嚴禁要求刪走；但點名報出空橫線答案（例如「第一條填某字、第二條填某字」）、情境選擇、好壞／正誤圈選、配對、睇圖填動作詞同未做實驗結果屬於洩答案，必須報。');
  }else if(ctx.bookKind === 'work'){
    L.push('【書種去答案化界線：純練習冊（work）】客觀練習題答案嚴禁洩漏；但書上已印出嚟嘅閱讀小百科（含已印知識表）、練寫範字同作答要求照實教，唔算洩答案。');
  }
  if(ctx.prev) L.push('【上一版嘅字】\n' + String(ctx.prev).slice(0, 600));
  /* 11-02a：音樂一上第 35 版——OCR 將附點二分音符抄成 ♩.，評審冇睇下一版（明寫附點二分音符），將啱嘅稿改錯。 */
  if(ctx.next) L.push('【下一版嘅字】\n' + String(ctx.next).slice(0, 600));
  if(ctx.unitCtx) L.push(ctx.unitCtx);
  if(ctx.prevLifts) L.push(ctx.prevLifts);
  if(ctx.wrapUpNote) L.push(ctx.wrapUpNote);
  if(ctx.seeAlso) L.push(ctx.seeAlso);
  /* 11-02a：第 4 版普通稿教強弱次強弱、學霸稿教強弱弱弱，兩份各自評審都冇捉到打交。 */
  if(ctx.other) L.push('【另一份稿（同一版嘅' + (ctx.kind === 'norm' ? '學霸版' : '普通版') + '）】\n' + String(ctx.other).slice(0, 1500));
  const odd = plusOddChars(ctx.script, ctx.lang, plusPureText(ctx.text));
  if(odd) L.push('【字表外】' + odd);
  if(c) L.push('【本版考點卡】考點：' + (c.point || '') + '；滿分答案句：' + (c.answer || '') + ((c.lift && c.lift.term) ? '；升層術語：' + c.lift.term : '') + ((c.refs || []).length ? '；本版回指：' + c.refs.map(function(x){ return '第' + (x.page | 0) + '版（' + (x.what || '') + '）'; }).join('、') : '') + ((c.secret || []).length ? '；禁洩答案：' + c.secret.join('、') : '') + (ctx.kind !== 'norm' && (c.avoid || []).length ? '；普通版禁區（唔准重講）：' + c.avoid.slice(0, 10).join('、') : ''));
  L.push('【稿（' + (ctx.kind === 'norm' ? '普通版導讀' : '學霸版') + '）】\n' + String(ctx.script || ''));
  return [{role:'system', content:PLUS_REVIEW_SYS}, {role:'user', content:L.join('\n\n')}];
}
/* 11-02a：常用字表以外嘅字（最多四十個）交評審判斷係咪錯字／簡體／亂碼。機檢 WARN 分唔到（音樂一上 31 版報咗，大部分係真字：氛、滋、鈸）。 */
function plusOddChars(s, lang, pageText){
  if(lang === 'en') return '';
  const o = [], pt = String(pageText || '');
  (String(s || '').match(/[一-鿿]/g) || []).forEach(function(ch){
    if(PLUS_CHARS.indexOf(ch) >= 0 || PLUS_CHARS_EXT.indexOf(ch) >= 0) return;
    if(pt && pt.indexOf(ch) >= 0) return;
    if(o.indexOf(ch) < 0) o.push(ch);
  });
  return o.slice(0, 40).join('、');
}
function plusFixMsgs(ctx){
  const L = [plusLangRule(ctx.lang)];
  if(ctx.reader) L.push(ctx.reader);
  if(ctx.marker) L.push('【本頁指定標記】' + ctx.marker);
  if((ctx.secret || []).length) L.push('【禁洩答案（唔准喺稿入面出現）】' + ctx.secret.join('、'));
  /* 11-01a：成張自查清單（機器會查嘅全部規則）＋之前幾轉犯過嘅，唔係淨係今轉嗰幾點——改甲唔准壞乙。 */
  L.push(plusTail(ctx.kind === 'norm' ? 'norm' : 'script', ctx.lang, ctx.marker));
  const cur = ctx.problems || [], old = (ctx.mem || []).filter(function(x){ return x && cur.indexOf(x) < 0; }).slice(-12);
  if(old.length) L.push('【之前幾轉犯過（改好咗嘅唔准改返轉頭）】\n' + old.map(function(x){ return '－' + x; }).join('\n'));
  L.push('【機器捉到嘅問題】\n' + cur.map(function(x){ return '－' + x; }).join('\n'));
  L.push('【原稿】\n' + String(ctx.text || ''));
  return [{role:'system', content:PLUS_FIX_SYS}, {role:'user', content:L.join('\n\n')}];
}
async function plusAskFix(ctx){
  /* 2026-12-16a：修稿唔夾圖、純改字，轉行文字線（callAI），唔再燒按量睇相額度。 */
  const msgs = plusFixMsgs(ctx);
  let raw;
  if(callAI){
    raw = await plusLiveTry(function(od){
      const o = {json:false, temp:0.2, max:8000, noThink:true};
      if(od) o.onDelta = od;
      return callAI(msgs, o);
    }, ctx.onDelta);
  }else{
    const visM = String(cfg().visionModel || '').trim();
    if(!visM) throw new Error('未填睇相用嘅 Model（⚙ API 設定）');
    const list = visM.split(/[,，]/).map(function(x){ return x.trim(); }).filter(Boolean);
    raw = await plusLiveTry(function(od){
      const o = {json:false, temp:0.2, max:8000, noThink:true, base:String(cfg().visionBase || '').trim(), apiKey:String(cfg().visionKey || '').trim()};
      if(od) o.onDelta = od;
      return callVision(msgs, o, list, null);
    }, ctx.onDelta);
  }
  if(PLUS_CUT_RE.test(raw)) throw new Error('AI 修稿修到爆咗字數上限。');
  return plusSplitScript(raw);
}
/* 29a 張卡有欄位空咗：叫佢睇返張圖補返嗰幾欄。 */
const PLUS_ASK_CARDFIX = [
'【今次要做：補返張卡唔齊嘅欄位】',
'下面「【頭先張卡】」有啲欄位空咗或者唔齊（列喺「【要補】」）。睇返本頁張圖同材料，補返呢幾欄；其他欄位照抄頭先張卡，一字唔改。',
'淨係輸出成張卡嘅 JSON object，格式同出卡一樣。'
].join('\n');
function plusCardFixMsgs(ctx){
  const m = plusCardMsgs(ctx);
  const k = m.length - 1, c = m[k].content;
  const add = '\n\n' + PLUS_ASK_CARDFIX + '\n【要補】' + (ctx.missing || []).join('、') +
              (ctx.again ? '\n（上一次補完呢幾欄仲係空：今次一定要寫返，唔准留空）' : '') + '\n【頭先張卡】\n' + JSON.stringify(ctx.card || {});
  m[k] = {role:m[k].role, content:Array.isArray(c) ? [{type:'text', text:c[0].text + add}].concat(c.slice(1)) : c + add};
  return m;
}
/* 匯出 read-plus.txt（block 05 格式）。寫咗稿嘅出稿；計劃判 A 類嘅出 skip 句；其餘唔出，報返邊幾版未做。 */
function plusExport(n, plan, scripts, lang){
  const type = {}, joined = {};
  ((plan && plan.pages) || []).forEach(function(x){ type[x.p | 0] = x.type; if(x.joinOf) joined[x.p | 0] = true; });
  const L = [], missing = [];
  for(let p = 1; p <= (n | 0); p++){
    if(joined[p]) continue;   /* 30b 孖頁：右版嘅稿寫咗喺左版，冇自己一段（播放器淨係播左版個錄音） */
    const r = scripts && scripts[p];
    const t = r && String(r.t || '').trim();
    let body = '';
    if(t) body = t;
    else if(type[p] === 'A') body = plusSkipLine(lang);
    else { missing.push(p); continue; }
    L.push('===PAGE ' + String(p).padStart(3, '0') + '===', body, '===END===');
  }
  return {text:L.join('\n') + (L.length ? '\n' : ''), missing:missing};
}
async function plusAskJSON(msgs, want, vision, onDelta, low, once){
  if(!vision){
    if(low && callAI){
      try{
        const raw = await plusLiveTry(function(od){
          const o = {json:true, max:8000, temp:0.3, noThink:true};
          if(od) o.onDelta = od;
          return callAI(msgs, o);
        }, onDelta);
        return grabJSON(raw, want);
      }catch(e){
        if(!plusIsCut(e) && !/JSON/.test(String((e && e.message) || ''))) throw e;
      }
    }
    return plusLiveTry(async function(od){ return (await callAIJSON(msgs, {want:want, max:16000, temp:0.4, onDelta:od || undefined})).json; }, onDelta);
  }
  return plusLiveTry(function(od){ return plusAskVisionJSON(msgs, want, od, low, once); }, onDelta);
}
/* 30b William：「因為 refer 咗隔離嗰頁、前幾頁而爆，我寧願保留返單頁繼續去馬，唔好特登減少思考。」
   所以有額外材料（孖頁第二張圖、故事前文、跨版參考）嘅 call：第一次爆 → 淨係攞走額外材料、思考照舊再做；
   再爆先行返舊路（少啲思考 → 精簡卡）。冇額外材料就同以前一樣。 */
function plusHasExtra(ctx){ return !!(ctx && (ctx.img2 || ctx.seeAlso || ctx.prevMore)); }
function plusLite(ctx){ return Object.assign({}, ctx, {img2:'', text2:'', pair:null, seeAlso:'', prevMore:''}); }
function plusIsCtxErr(e){ return !!(e && e.status === 400 && /context|maximum.{0,20}(token|length)|too long|exceed|超出|超過|长度|長度/i.test(String((e.raw || '') + ' ' + (e.message || '')))); }
function plusTooBig(e){ return plusIsCut(e) || plusIsCtxErr(e) || /JSON/.test(String((e && e.message) || '')); }
async function plusLiteFirst(ctx, run){
  if(!plusHasExtra(ctx)) return run(ctx, false);
  try{ return await run(ctx, true); }
  catch(e){
    if(!plusTooBig(e)) throw e;
    if(ctx.onDelta) try{ ctx.onDelta({note:'帶埋隔離版／前文太長，改返淨係睇本版（思考照舊）再做'}); }catch(e2){}
    const r = await run(plusLite(ctx), false);
    if(r && typeof r === 'object') r._lite = true;
    return r;
  }
}
/* 30a：Unit 3 第 10 版張卡兩次都太長、出唔完（第二次已經少啲思考）。第三次淨係要核心欄位，其餘留空，補欄嗰步會補返核心。 */
const PLUS_CARD_MINI = '\n\n⚠ 頭先兩次張卡太長，未出完就爆咗上限。今次淨係出精簡卡：type、skip、point、answer、traps（最多兩條）、secret、refs、note 呢幾欄，其他欄位唔好寫；唔好寫思考過程，直接出 JSON。';
async function plusAskCard(ctx){
  try{ return await plusLiteFirst(ctx, function(c, once){ return plusAskJSON(plusCardMsgs(c), ['point', 'type', 'skip'], true, c.onDelta, false, once); }); }
  catch(e){
    if(!plusIsCut(e) && !/JSON/.test(String((e && e.message) || ''))) throw e;
    if(ctx.onDelta) try{ ctx.onDelta({note:'兩次都出唔到成張卡（太長），改出淨係核心欄位嘅精簡卡'}); }catch(e2){}
    const r = await plusAskJSON(plusAddNote(plusCardMsgs(plusLite(ctx)), PLUS_CARD_MINI), ['point', 'type', 'skip'], true, ctx.onDelta, true);
    if(r && typeof r === 'object'){ r._mini = true; if(plusHasExtra(ctx)) r._lite = true; }
    return r;
  }
}
/* 喺最後一條 message 後面加一段話（有圖嗰種 content 係陣列，加喺文字嗰格）。 */
function plusAddNote(msgs, note){
  const m2 = msgs.slice(); const k = m2.length - 1;
  const c = m2[k].content;
  m2[k] = {role:m2[k].role, content:Array.isArray(c) ? [{type:'text', text:c[0].text + note}].concat(c.slice(1)) : c + note};
  return m2;
}
/* ⚠ 10-23a：William《English-Unit 2》第 14 版（Nouns）：glm-5.3-flash 喺「唔准講術語名」同「本頁就係教 noun」之間諗咗五萬六千字，
   爆咗 16000 token 上限；第一次仲將思考過程當咗稿存低、匯出咗入 read.txt。
   而家：爆上限（retryable）或者稿尾有「爆咗 token 上限」記號 → 唔當稿，自動用「少啲思考」（noThink：GLM-5.3 變 low）再做一次。 */
const PLUS_LOW_NOTE = '\n\n⚠ 你頭先諗得太耐，未做完就爆咗字數上限。今次唔好寫思考過程、唔好逐句數字數；規則有衝突，就揀最貼本頁內容嗰個做法，直接交貨。';
const PLUS_CUT_RE = /爆咗 token 上限，未講完/;
function plusIsCut(e){ return !!(e && (e.retryable || e.jsonFail)) && !/今日已經睇咗/.test(String(e.message || '')); }
async function plusAskVisionJSON(msgs, want, onDelta, low, once){
  const visM = String(cfg().visionModel || '').trim();
  if(!visM) throw new Error('未填睇相用嘅 Model（⚙ API 設定）');
  const list = visM.split(/[,，]/).map(function(x){ return x.trim(); }).filter(Boolean);
  const opt = {json:true, temp:0.4, max:16000, base:String(cfg().visionBase || '').trim(), apiKey:String(cfg().visionKey || '').trim()};
  if(onDelta) opt.onDelta = onDelta;
  if(low) return grabJSON(await callVision(msgs, Object.assign({}, opt, {noThink:true}), list, null), want);
  let raw = null, note = '\n\n⚠ 你頭先個回覆讀唔到。今次請淨係輸出一個完整嘅 JSON object，唔准開場白、唔准解釋、唔准 ``` 圍欄。';
  try{ raw = await callVision(msgs, opt, list, null); }
  catch(e){ if(!plusIsCut(e) || once) throw e; note = PLUS_LOW_NOTE + '淨係輸出一個完整嘅 JSON object。'; }
  if(raw !== null){ try{ return grabJSON(raw, want); }catch(e){ if(once) throw e; } }
  /* 讀唔到 JSON／爆咗上限：再試一次，少啲思考，講明淨係出 JSON。 */
  if(onDelta) try{ onDelta({note:'第一次做唔到（' + (raw === null ? '諗得太耐爆咗上限' : '讀唔到 JSON') + '），改用少啲思考再做一次'}); }catch(e){}
  raw = await callVision(plusAddNote(msgs, note), Object.assign({}, opt, {noThink:true}), list, null);
  return grabJSON(raw, want);
}
async function plusAskText(msgs, onDelta, once){
  const visM = String(cfg().visionModel || '').trim();
  if(!visM) throw new Error('未填睇相用嘅 Model（⚙ API 設定）');
  const list = visM.split(/[,，]/).map(function(x){ return x.trim(); }).filter(Boolean);
  const first = once;
  const one = function(m, low){
    return plusLiveTry(function(od){
      const o = {json:false, temp:0.5, max:16000, base:String(cfg().visionBase || '').trim(), apiKey:String(cfg().visionKey || '').trim()};
      if(low) o.noThink = true;
      if(od) o.onDelta = od;
      return callVision(m, o, list, null);
    }, onDelta);
  };
  let raw = null;
  try{ raw = await one(msgs, false); }
  catch(e){ if(!plusIsCut(e) || first) throw e; }
  if(first && (raw === null || PLUS_CUT_RE.test(raw))){ const e = new Error('第一次爆咗字數上限'); e.retryable = true; throw e; }
  if(raw === null || PLUS_CUT_RE.test(raw)){
    if(onDelta) try{ onDelta({note:'第一次諗得太耐、未寫完就爆咗上限；改用少啲思考再寫一次'}); }catch(e){}
    raw = await one(plusAddNote(msgs, PLUS_LOW_NOTE), true);
    if(PLUS_CUT_RE.test(raw)) throw new Error('AI 兩次都未寫完就爆咗字數上限（第二次已經叫佢少啲思考）。再撳一次 ↻；成日咁就話我知係邊版。');
  }
  return plusSplitScript(raw);
}
/* 稿尾嘅「【卡修訂建議】」唔係稿：拆出嚟另外俾爹哋睇，唔准入 read-plus.txt（佢啲括號仲會令機檢 FAIL）。
   順手剝走 model 自己加嘅 ===PAGE=== ／ ===END===。 */
function plusSplitScript(raw){
  let s = String(raw || '').replace(/^\s*===PAGE \d+===\s*/, '').replace(/\s*===END===\s*$/, '');
  /* 30b：稿尾兩段唔係稿：【卡修訂建議】、【規則衝突】（邊段先都得）。 */
  const tags = ['【卡修訂建議】', '【規則衝突】'], got = {};
  const at = tags.map(function(t){ return {t:t, i:s.indexOf(t)}; }).filter(function(x){ return x.i >= 0; }).sort(function(a, b){ return a.i - b.i; });
  at.forEach(function(x, k){ got[x.t] = s.slice(x.i + x.t.length, k + 1 < at.length ? at[k + 1].i : s.length).trim(); });
  if(at.length) s = s.slice(0, at[0].i);
  const cf = String(got['【規則衝突】'] || '').trim();
  const cleanCf = /^[冇無沒有\.。!！\s]+$/.test(cf) ? '' : cf.slice(0, 600);
  const fx = String(got['【卡修訂建議】'] || '').trim();
  const cleanFx = /^[冇無沒有\.。!！\s]+$/.test(fx) ? '' : fx.slice(0, 600);
  return {t:s.trim(), fix:cleanFx, conflict:cleanCf};
}
/* model 交返嚟嘅卡：欄位唔齊、型別唔啱都執返好，唔好令審卡畫面一撳就爆。 */
function plusNormCard(o){
  const c = (o && typeof o === 'object') ? o : {};
  const str = function(v){ return v == null ? '' : String(v); };
  const arr = function(v){ return Array.isArray(v) ? v : (v ? [v] : []); };
  const obj = function(v){ return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {}; };
  const lift = obj(c.lift), fey = obj(c.feynman);
  return {
    type:str(c.type).trim().slice(0, 1).toUpperCase(), retype:str(c.retype), skip:!!c.skip,
    point:str(c.point), answer:str(c.answer),
    traps:arr(c.traps).map(function(x){ x = obj(x); return {q:str(x.q), fix:str(x.fix), angle:str(x.angle)}; }).filter(function(x){ return x.q; }),
    lift:{field:str(lift.field), term:str(lift.term), plain:str(lift.plain), ocr:str(lift.ocr), ledger:str(lift.ledger)},
    feynman:{thing:str(fey.thing), plain:str(fey.plain), link:str(fey.link)},
    life:str(c.life), avoid:arr(c.avoid).map(str).filter(Boolean),
    refs:arr(c.refs).map(function(x){ x = obj(x); return {what:str(x.what), page:(parseInt(x.page, 10) || 0)}; }).filter(function(x){ return x.what || x.page; }),
    deans:str(c.deans),
    self:arr(c.self).map(function(x){ x = obj(x); return {q:str(x.q), a:str(x.a)}; }).filter(function(x){ return x.q; }),
    secret:arr(c.secret).map(str).map(function(x){ return x.trim(); }).filter(Boolean),
    note:str(c.note)
  };
}

/* 掛上 window.bookAI.plus（與單檔版完全一致嘅介面） */
window.bookAI.plus = {
  gate:plusGate, marker:plusMarkerFor, skipLine:plusSkipLine, ledger:plusLedger, norm:plusNormCard, exportTxt:plusExport,
  check:function(t, c){ return plusCheck(t, Object.assign({chars:PLUS_CHARS}, c || {})); },
  plan:function(ctx){ return plusAskJSON(plusPlanMsgs(ctx), ['pages'], false, ctx.onDelta); },
  units:function(ctx){ return plusAskJSON(plusUnitsMsgs(ctx), ['units'], false, ctx.onDelta, true); },
  detect:function(ctx){ return plusAskJSON(plusDetectMsgs(ctx), ['lang', 'kind'], false, ctx.onDelta, true); },
  normal:function(ctx){ return plusLiteFirst(ctx, function(c, once){ return plusAskText(plusNormMsgs(c), c.onDelta, once); }); },
  pair:function(ctx){ return plusAskJSON(plusPairMsgs(ctx), ['join'], true, ctx.onDelta, true); },
  normCheck:plusNormCheck, readerText:plusReaderText, rulesBirths:plusRulesBirths, sibRe:plusSibRe,
  kids:function(ctx){ return plusAskJSON(plusKidsMsgs(ctx), ['big'], false, ctx.onDelta, true); },
  tidy:plusTidy, askA:plusAskA,
  fix:function(ctx){ return plusAskFix(ctx); },
  cardFix:function(ctx){ return plusAskJSON(plusCardFixMsgs(ctx), ['point', 'type', 'skip'], true, ctx.onDelta); },
  card:plusAskCard,
  review:function(ctx){ return plusAskJSON(plusReviewMsgs(ctx), ['issues'], false, ctx.onDelta); },
  script:function(ctx){ return plusLiteFirst(ctx, function(c, once){ return plusAskText(plusScriptMsgs(c), c.onDelta, once); }); }
};

/* ==================== 第二部分：學霸稿工作台與 YOLO 流程 ==================== */
/* ================= 🎓 學霸稿（2026-09-27a）=================
   管理睇書 → 🎓 學霸稿 → 揀本書 → 開。
   ① 出成本書計劃 → ② 出卡 → 爹哋審卡（✓ 批准）→ ③ 照已批嘅卡寫稿（即刻機檢）→ ④ ⬇ read-plus.txt。
   ⚠ 呢度一句 prompt 都冇：prompt、block、機檢規則全部喺 AI 嗰個 IIFE，經 window.bookAI.plus 一道門（同睇書問答一樣）。
   ⚠ 存喺 plus/<書id>（唔係 doc/<書id>）：唔好郁到播緊嗰份學霸字幕 doc/<id>/sub2——嗰份同 audio-plus/ 啲 MP3 配對。
     爹哋匯出 read-plus.txt → 整 MP3 → 放返 repo → 🔍 檢查，先至會變成 Charlotte 聽到嗰份。 */
const PLUS = {id:'', book:null, doc:null, n:0, pf:null, plan:null, cards:{}, scripts:{}, samples:{}, texts:{}, norm:{}, part:null,
              busy:false, stop:false};
const PLUS_KINDS = [['text', '課本'], ['hybrid', '學習冊（教練合一）'], ['work', '作業'], ['info', '知識書'], ['story', '故事書']];
const PLUS_LANGS = [['yue', '廣東話'], ['pth', '普通話'], ['en', '英文']];
/* 語言照佢 block 嘅語言規則：中文科普通話、英文科英文、其餘廣東話。爹哋可以改（例如普通話故事書）。 */
function plusGuess(b){
  const s = (b && b.subj) || 'other';
  return {subj:s, subjName:bkSubjOf(s).name, lang:(s === 'chi' ? 'pth' : s === 'eng' ? 'en' : 'yue'), kind:'text'};
}
function plusNode(){ const r = BookCloud.ref(); return r ? r.child('plus/' + PLUS.id) : null; }
async function plusSave(path, val){
  const r = plusNode(); if(!r) throw new Error('未登入 Google，存唔到');
  await r.child(path).set(val);
}
/* 2026-12-16b（方案 C 統一正本）：剝走【幅圖】同標題標記，只留本書印刷文字，供計字數、白名單同升層查證用。 */
function plusPureText(s){
  return String(s || '').replace(/【幅圖】[\s\S]*$/, '')
    .replace(/【(?:呢|這|这|此)(?:一)?(?:版|頁|页)(?:嘅|的)?(?:文)?字】/g, '')
    .replace(/【字唔對版】/g, '').trim();
}
/* 一版嘅字（方案 C）：人手上傳 text.md → 雙源校對／睇圖筆記（【呢版嘅字】＋【幅圖】）→ PDF 原生文字層（未跑補圖時後備）→ 冇。 */
async function plusPdfText(doc, p){
  if(_BH && typeof _BH.bkPdfText === 'function') return _BH.bkPdfText(doc, p);
  try{
    const pg = await doc.getPage(p);
    if(!pg || typeof pg.getTextContent !== 'function') return '';
    const tc = await pg.getTextContent();
    return (tc.items || []).map(function(it){ return String(it.str || '') + (it.hasEOL ? '\n' : ''); }).join('').trim();
  }catch(e){ return ''; }
}
async function plusText(p){
  if(PLUS.texts[p]) return PLUS.texts[p];
  let r = {text:'', src:''};
  const md = bkNoteBad(PLUS.id, p) ? '' : bkTxtIn(PLUS.id, p);   /* AI 話字唔對版：唔信 text.md */
  const nt = bkDescIn(PLUS.id, p);
  const ntTxt = bkNoteText(nt);
  if(md.replace(/\s/g, '').length >= BK_EMPTY_CH){
    r = {text:md, src:'md'};
  }else if(ntTxt.replace(/\s/g, '').length >= BK_EMPTY_CH || (nt && nt.trim().indexOf('【我睇唔清】') === 0)){
    r = {text:nt, src:'note'};
  }else{
    const pdf = PLUS.doc ? await plusPdfText(PLUS.doc, p) : '';
    if(pdf.replace(/\s/g, '').length >= BK_EMPTY_CH){
      r = {text:(nt && !ntTxt) ? (pdf + '\n\n【幅圖】\n' + nt) : pdf, src:'pdf'};
    }else if(nt){
      r = {text:nt, src:'note'};
    }else if(md.trim()){
      r = {text:md, src:'md'};
    }
  }
  PLUS.texts[p] = r;
  return r;
}
/* 普通稿：資料夾嗰份 read.txt 優先；冇就用 app 自己寫嘅（📝 普通稿，28a）。 */
function plusBase(p){
  const _bd = _BH.getBkDoc(), _bid = _BH.getBkDocId();
  if(_bd && _bid === PLUS.id && _bd.sub && _bd.sub[p]) return String(_bd.sub[p]);
  return (PLUS.norm && PLUS.norm[p] && PLUS.norm[p].t) ? String(PLUS.norm[p].t) : '';
}
function plusOld(p){ const _bd = _BH.getBkDoc(), _bid = _BH.getBkDocId(); return (_bd && _bid === PLUS.id && _bd.sub2 && _bd.sub2[p]) ? String(_bd.sub2[p]) : ''; }
/* 「8,16,25-27」→ [8,16,25,26,27]（1 至 n 以內、唔重複、由細到大）。 */
function plusPages(s, n){
  const out = [];
  String(s || '').split(/[,，、\s]+/).forEach(function(t){
    const m = /^(\d+)\s*[-–~至]\s*(\d+)$/.exec(t);
    if(m){ for(let i = +m[1]; i <= +m[2]; i++) out.push(i); }
    else if(/^\d+$/.test(t)) out.push(+t);
  });
  return out.filter(function(p, i, a){ return p >= 1 && p <= n && a.indexOf(p) === i; }).sort(function(a, b){ return a - b; });
}
function plusGateNow(){ return window.bookAI.plus.gate(PLUS.pf, PLUS.samples); }
/* 上一個內容頁（計劃判唔係 A 嘅）——拎佢個標記出嚟，機檢「相鄰同標記」用。 */
function plusPrevContent(p){
  const pages = ((PLUS.plan && PLUS.plan.pages) || []).filter(function(x){ return x.type && x.type !== 'A' && (x.p | 0) < p; })
    .map(function(x){ return x.p | 0; }).sort(function(a, b){ return b - a; });
  return pages[0] || 0;
}
/* 29d：頁碼對照。Unit 3 書上印嘅頁碼同 PDF 版號差兩版，卡嘅回指、收網頁、稿入面講嘅頁碼成日撈亂（Page eleven、第 10 頁教 size）。
   淨係由每版嘅字搵：WS 編號、最尾一行淨係一個數字（書上印嘅頁碼）。搵唔到幾多就唔出。 */
/* 30a：全科通用——英文 WS／Worksheet／Lesson，中文工作紙、練習、第幾課。 */
const PLUS_SHEET_RE = /\b(WS|Worksheet)\s*\d+(\.\d+)?|\bLesson\s*\d+|工作紙\s*[\d一二三四五六七八九十]+([.．]\d+)?|練習\s*[\d一二三四五六七八九十]+([.．]\d+)?|第\s*[\d一二三四五六七八九十]+\s*課/i;
function plusSheetKey(s){ return String(s || '').toUpperCase().replace(/\s+/g, '').replace(/．/g, '.'); }
function plusPageRows(texts){
  return (texts || []).map(function(t){
    const s = plusPureText((t && t.text) || '');
    const lines = s.split('\n').map(function(l){ return l.trim(); }).filter(function(l){ return l && l.charAt(0) !== '【'; });
    /* 編號淨係睇頂頭四行（版頭）：目錄版成版都係 WS。叫你「Use WS 3.3」「參考工作紙 2」嗰行係提起第二版，唔係本版編號。 */
    const hd = lines.slice(0, 4).filter(function(l){ return !/\b(use|see|refer|look at|go to)\b|參考|參看|見|用返|翻到/i.test(l); });
    const m = PLUS_SHEET_RE.exec(hd.join('\n'));
    const nums = lines.filter(function(l){ return /^\d{1,3}$/.test(l); });
    /* 一版有好多行淨係數字（目錄、數字表）就唔估書上印邊個。 */
    const pr = (nums.length && nums.length <= 3) ? nums[nums.length - 1] : '';
    return {p:t.p | 0, id:m ? m[0].replace(/\s+/g, ' ').trim() : '', pr:pr};
  });
}
function plusPageMapFrom(texts){
  const rows = plusPageRows(texts).filter(function(r){ return r.id || (r.pr && (r.pr | 0) !== r.p); })
    .map(function(r){ return '第' + r.p + '版' + (r.id ? '＝' + r.id : '') + (r.pr ? '（書上印 ' + r.pr + '）' : ''); });
  if(rows.length < 3) return '';
  return '【頁碼對照（版號＝PDF 物理頁碼；回指、收網、講第幾版一律用版號，書上印嘅頁碼唔准用；稿入面唔准講任何頁碼）】\n' + rows.join('；');
}
/* 30a：本版提到第幾版、WS 幾點幾、第幾課 → 將嗰幾版嘅字交埋俾 AI（前後都得，字一早喺雲端有晒）。
   上下一版本身已經有，唔重複；最多三版、每版五百字。 */
async function plusSeeAlso(p, text){
  await plusPageMap();
  const rows = PLUS.pageRows || [], s = String(text || ''), out = [];
  const own = plusSheetKey((rows.filter(function(r){ return r.p === p; })[0] || {}).id);
  const first = {};
  rows.forEach(function(r){ const k = plusSheetKey(r.id); if(k && !first[k]) first[k] = r.p; });
  const add = function(q, why){ if(q && q !== p && Math.abs(q - p) > 1 && out.length < 3 && !out.some(function(x){ return x.p === q; })) out.push({p:q, why:why}); };
  const re = new RegExp(PLUS_SHEET_RE.source, 'gi'); let m;
  while((m = re.exec(s))){ const k = plusSheetKey(m[0]); if(k !== own && first[k]) add(first[k], m[0].trim()); }
  /* 書上印嘅頁碼：p. 12、page 12、第 12 頁（大楷 P.1 係「小一」，唔係頁碼）。 */
  const re2 = /\bp\.\s?(\d{1,3})\b|\b[Pp]ages?\s(\d{1,3})\b|第\s*(\d{1,3})\s*頁/g;
  while((m = re2.exec(s))){
    const n = (m[1] || m[2] || m[3]) | 0;
    const r = rows.filter(function(x){ return x.pr && (x.pr | 0) === n; })[0];
    if(r) add(r.p, m[0].trim());
  }
  if(!out.length) return '';
  const L = [];
  for(let i = 0; i < out.length; i++){
    const t = await plusText(out[i].p);
    L.push('第' + out[i].p + '版（本版寫「' + out[i].why + '」）：\n' + String(t.text || '').replace(/【幅圖】[\s\S]*$/, '').trim().slice(0, 500));
  }
  return '【本版提到嘅其他版（淨係俾你參考內容；稿入面唔准講頁碼）】\n' + L.join('\n\n');
}
async function plusPageMap(){
  /* 快取跟住 PLUS.texts 嗰個 object（開書、補完圖都會換新）同入面幾多版：換咗書、讀多咗字都會重計。 */
  if(PLUS.pageMapFor === PLUS.texts && PLUS.pageMapN === Object.keys(PLUS.texts).length) return PLUS.pageMap;
  const texts = [];
  for(let q = 1; q <= PLUS.n; q++){ const t = await plusText(q); texts.push({p:q, text:t.text}); }
  PLUS.pageMap = plusPageMapFrom(texts); PLUS.pageRows = plusPageRows(texts); PLUS.pageMapN = Object.keys(PLUS.texts).length; PLUS.pageMapFor = PLUS.texts;
  return PLUS.pageMap;
}
/* 30c：讀者（本書 profile.reader，預設家姐）同兩姊妹出世年月（雲端 plusKids，全部書共用）。 */
/* 30d：雲端 plusKids（爹哋確認過）先；出世年月冇就由 General Rules 認日期；特質淨係用雲端（由 General Rules 抽、爹哋睇過）。 */
const PLUS_KIDS_DEF_APP = {};
function plusRulesText(){ try{ return (typeof state !== 'undefined' && state && state.ai && typeof state.ai.rules === 'string') ? state.ai.rules : ''; }catch(e){ return ''; } }
function plusKidsNow(){
  const c = PLUS.kids || {}, g = window.bookAI.plus.rulesBirths(plusRulesText()), o = {};
  ['big', 'small'].forEach(function(k){
    const born = (c[k] && c[k].born) || (g[k] && g[k].born) || '';
    o[k] = {born:born, traits:(c[k] && c[k].traits) || '', from:(c[k] && c[k].born) ? 'cloud' : (born ? 'rules' : '')};
  });
  return o;
}
function plusReaderNow(){ return window.bookAI.plus.readerText(PLUS.pf.reader === 'small' ? 'small' : 'big', plusKidsNow()); }
async function plusKidsFromRules(auto){
  const rules = plusRulesText().trim();
  if(!rules){ if(!auto) plusMsg('General Rules 係空嘅：喺「AI 排程助手 → 🧠 General Rules」寫低兩姊妹嘅出世年月同偏好先。'); return false; }
  let r = null;
  try{ r = await window.bookAI.plus.kids({rules:rules, onDelta:PLUS_LIVE.fn}); }
  catch(e){ if(!auto) plusMsg('⚠ 讀唔到 General Rules：' + cut(String((e && e.message) || e), 80)); return false; }
  const k0 = Object.assign({}, PLUS.kids || {});
  ['big', 'small'].forEach(function(k){
    const x = (r && r[k]) || {}, old = k0[k] || {};
    const born = /^\d{4}-\d{2}$/.test(String(x.born || '')) ? String(x.born) : '';
    k0[k] = {born:(auto && old.born) ? old.born : (born || old.born || ''), traits:(auto && old.traits) ? old.traits : (String(x.traits || '').replace(/\\n/g, '\n').trim().slice(0, 1200) || old.traits || '')};
  });
  PLUS.kids = k0;
  const ref = BookCloud.ref(); if(ref) try{ await ref.child('plusKids').set(PLUS.kids); }catch(e){}
  if(!auto) plusRender();
  plusMsg('📥 由 General Rules 讀咗兩姊妹嘅資料，喺「👧 讀者」睇下啱唔啱。');
  return true;
}
async function plusCtx(p, withImg){
  const cur = await plusText(p);
  const prev = p > 1 ? await plusText(p - 1) : {text:''};
  const next = p < PLUS.n ? await plusText(p + 1) : {text:''};
  const plan = PLUS.plan || {pages:[], units:[]};
  const row = (plan.pages || []).filter(function(x){ return (x.p | 0) === p; })[0] || {};
  let unitBase = '';
  const _uNow = (plan.units || [])[row.unit | 0];
  if(row.type === 'L' || (_uNow && (_uNow.lpage | 0) === p)){
    if(_uNow) for(let q = _uNow.from | 0; q <= (_uNow.to | 0); q++){ const t = plusBase(q); if(t) unitBase += '第' + q + '頁：' + t.slice(0, 300) + '\n'; }
  }
  const g = plusGateNow();
  const deg = (BkRot.cache[PLUS.id] || {})[p] | 0;
  /* 30b 孖頁：計劃標咗本版同下一版係一幅圖 → 兩張圖、兩版字一齊送；「下一版」變成孖頁之後嗰版。 */
  const q = (row.join | 0) === p + 1 ? p + 1 : 0;
  const t2 = q ? await plusText(q) : null;
  const nx = q ? (q < PLUS.n ? await plusText(q + 1) : {text:''}) : next;
  /* 30b 故事書：上一版之前再多帶兩版（每版 400 字），故事唔會斷。 */
  let prevMore = '';
  if(PLUS.pf.kind === 'story' && p > 2){
    const M = [];
    for(let k = Math.max(1, p - 3); k <= p - 2; k++){ const t = await plusText(k); if(String(t.text || '').trim()) M.push('第' + k + '版：' + String(t.text).replace(/【幅圖】[\s\S]*$/, '').trim().slice(0, 400)); }
    if(M.length) prevMore = '【故事前文（上一版之前嘅幾版，淨係俾你接故事）】\n' + M.join('\n');
  }
  return {title:PLUS.book.title || '', pages:PLUS.n, profile:PLUS.pf, plan:plan, page:p, map:await plusPageMap(), seeAlso:await plusSeeAlso(p, cur.text),
          prefs:PLUS.prefs || '', reader:plusReaderNow(), prevMore:prevMore, pair:q ? [p, q] : null, text2:t2 ? t2.text : '',
          img2:(q && withImg) ? await bkPageJpeg(PLUS.doc, q, (BkRot.cache[PLUS.id] || {})[q] | 0) : '',
          text:cur.text, src:cur.src, prev:String(prev.text || '').slice(0, 600), next:String(nx.text || '').slice(0, 600),
          base:plusBase(p), unitBase:unitBase.trim(), cards:PLUS.cards,
          sample:(g.ok && !g.builtIn) ? PLUS.samples[g.key] : null, onDelta:PLUS_LIVE.fn,
          img:withImg ? await bkPageJpeg(PLUS.doc, p, deg) : ''};
}
/* 卡 ⇄ 審卡格：一行一條，用「｜」分欄；費曼用「→」。爹哋改完照原樣存返入卡。 */
const PLUS_FORM = [
  ['point', '欄一 考點'], ['answer', '欄二 滿分答案句（書面語，唔使寫標記）'],
  ['traps', '欄三 陰濕題（一行一條：題 ｜ 拆解 ｜ 角度）'], ['lift', '欄四 升層（科 ｜ 術語 ｜ 大白話）'],
  ['feynman', '欄五 費曼（實物 → 白話 → 扣核）'], ['life', '欄六 人生觀'],
  ['avoid', '欄七 普通版已講、唔准再講（一行一樣）'], ['refs', '欄七 本頁回指（一行一條：概念 → 頁碼）'],
  ['deans', '欄八 去答案化'], ['self', '欄九 自評題（一行一條：題 ｜ 答）'], ['secret', '本頁禁洩答案（一行一個）']
];
function plusCardToForm(c){
  c = c || {};
  const lines = function(a, f){ return (a || []).map(f).join('\n'); };
  return {
    point:c.point || '', answer:c.answer || '',
    traps:lines(c.traps, function(x){ return [x.q, x.fix, x.angle].join(' ｜ '); }),
    lift:[(c.lift || {}).field || '', (c.lift || {}).term || '', (c.lift || {}).plain || ''].join(' ｜ '),
    feynman:[(c.feynman || {}).thing || '', (c.feynman || {}).plain || '', (c.feynman || {}).link || ''].join(' → '),
    life:c.life || '', avoid:(c.avoid || []).join('\n'),
    refs:lines(c.refs, function(x){ return (x.what || '') + ' → ' + (x.page || ''); }),
    deans:c.deans || '', self:lines(c.self, function(x){ return (x.q || '') + ' ｜ ' + (x.a || ''); }),
    secret:(c.secret || []).join('\n')
  };
}
function plusFormToCard(f, old){
  const c = Object.assign({}, old || {});
  const rows = function(s){ return String(s || '').split('\n').map(function(x){ return x.trim(); }).filter(Boolean); };
  const cols = function(s, sep){ return String(s || '').split(sep).map(function(x){ return x.trim(); }); };
  c.point = String(f.point || '').trim(); c.answer = String(f.answer || '').trim();
  c.traps = rows(f.traps).map(function(r){ const k = cols(r, '｜'); return {q:k[0] || '', fix:k[1] || '', angle:k[2] || ''}; });
  const l = cols(f.lift, '｜');
  c.lift = Object.assign({}, c.lift || {}, {field:l[0] || '', term:l[1] || '', plain:l.slice(2).join('｜')});
  const y = cols(f.feynman, '→');
  c.feynman = {thing:y[0] || '', plain:y[1] || '', link:y.slice(2).join('→')};
  c.life = String(f.life || '').trim();
  c.avoid = rows(f.avoid);
  c.refs = rows(f.refs).map(function(r){ const k = cols(r, '→'); return {what:k[0] || '', page:parseInt(k[1], 10) || 0}; });
  c.deans = String(f.deans || '').trim();
  c.self = rows(f.self).map(function(r){ const k = cols(r, '｜'); return {q:k[0] || '', a:k.slice(1).join('｜')}; });
  c.secret = rows(f.secret);
  return c;
}
/* 機檢：本頁 ＋ 前面已批嘅卡嘅禁洩答案（佢 block 03：後面頁唔准用前面頁嘅答案做例子）。 */
function plusCheckNow(p){
  const r = PLUS.scripts[p]; if(!r) return [];
  const card = (PLUS.cards[p] || {}).c || {};
  const secret = (card.secret || []).slice(), prevSecret = [];
  const unitMap = {}; ((PLUS.plan && PLUS.plan.pages) || []).forEach(function(x){ unitMap[x.p | 0] = x.unit | 0; });
  const myUnit = unitMap[p | 0];
  /* 12-11c：前頁禁洩只帶同單元內練習頁（F/H/I/K）嘅長答案詞組（>=4字），唔帶 C 課文頁嘅「防劇透下頁」secret（否則上頁禁劇透反而封死下頁自己教課文），亦唔跨單元封殺。 */
  Object.keys(PLUS.cards).map(Number).filter(function(q){ return q < p && unitMap[q] === myUnit; }).forEach(function(q){
    const k = PLUS.cards[q];
    if(k && k.st === 'ok' && k.c && /^[FHIK]$/.test(String(k.c.type || ''))){
      (k.c.secret || []).forEach(function(w){ prevSecret.push(w); });
    }
  });
  const prev = plusPrevContent(p);
  const pageText = plusPureText((PLUS.texts[p] && PLUS.texts[p].text) || (bkNoteBad(PLUS.id, p) ? '' : bkTxtIn(PLUS.id, p)) || bkDescIn(PLUS.id, p) || '');
  return window.bookAI.plus.check(r.t, {lang:PLUS.pf.lang, reader:PLUS.pf.reader, page:p, skip:!!card.skip, refs:card.refs || [], secret:secret, prevSecret:prevSecret,
    pageText:pageText, marker:window.bookAI.plus.marker(PLUS.plan, p, PLUS.pf.lang), prevMarker:prev ? window.bookAI.plus.marker(PLUS.plan, prev, PLUS.pf.lang) : '',
    sib:{used:plusSibUsed('script', p).length, max:PLUS_SIB_MAX, name:plusSibName()}});
}
/* ================= 29c 等額度／斷網 =================
   William：「用晒 5 小時 session 嘅 token，佢會唔會暫停，等我有返 token 再斷點續傳？」
   AI 嗰邊話叫得太密、額度用完（429）、伺服器出事（5xx）、或者連唔到 API（斷網）：唔當呢版失敗，
   等一陣（1、2、5、10、15 分鐘，之後每 15 分鐘）再試同一版，最多等 PLUS_WAIT.max 秒；撳「⏹ 停」即刻停。
   ⚠ 等咗太耐冇回應（90 秒 timeout）唔係額度問題，照舊當失敗（計劃分段會縮細）。
   ⚠ 冇權限／型號未開（busy 已經排除）唔等：等幾耐都唔會得。 */
const PLUS_WAIT = {s:[60, 120, 300, 600, 900], max:8 * 3600, lane:5};
/* 30a：z.ai 錯誤碼（docs.bigmodel.cn/cn/faq/api-code，全部 HTTP 429）：
   1302 速率限制（同時太多）、1305 模型太忙、1313 公平使用限頻 → 'lane'：幾條線就減一條，一條就等一陣。
   1308／1310／1316／1317／1318／1320 用量上限（5 小時、每週、每月）→ 'quota'：等。
   1113 欠費 → 'other'：等幾耐都冇用。中轉站（Cloudflare Worker）照轉 status 同原文。 */
const PLUS_QUOTA_RE = /\b(1308|1310|1316|1317|1318|1320)\b|usage limit|quota|使用上限|额度|額度|限额|限額|limit.*reset/i;
const PLUS_LANE_RE = /\b(1302|1305|1313)\b|速率限制|访问量过大|訪問量過大|请求频率|請求頻率|concurren|too many requests|rate.?limit/i;
const PLUS_BROKE_RE = /\b1113\b|欠费|欠費|余额不足|餘額不足|insufficient balance/i;
function plusErrKind(e){
  if(!e) return 'other';
  const m = String(e.message || ''), raw = String(e.raw || '') + ' ' + m;
  if(/^連唔到個 API/.test(m)) return 'net';
  if(!e.status || e.status === 401 || e.status === 404) return 'other';
  if(PLUS_QUOTA_RE.test(raw)) return 'quota';
  if(PLUS_BROKE_RE.test(raw) || /权限|權限|not open|permission|unauthor/i.test(raw)) return 'other';
  if(e.status === 429 || e.status >= 500 || PLUS_LANE_RE.test(raw)) return 'lane';
  return 'other';
}
function plusWaitable(e){ return plusErrKind(e) !== 'other'; }
const PLUS_GAP_MS = 120000;
/* 11-02a 內容審查（z.ai 1301「System detected potentially unsafe or sensitive content in input or generation」）。
   音樂一上第 16 版（國歌由來：抗戰、九一八）普通稿重寫俾擋、學霸稿又過到——有時係「生成」嗰邊觸發，唔係原文本身。
   佢冇講係邊幾隻字，叫 AI 自己刪都冇用（同一道閘睇到輸入）。所以由 app 逐步減：照原樣再試 → 唔帶上下文 → 唔帶原文淨係計劃重點；四次都擋先當失敗。 */
const PLUS_FILTER_RE = /unsafe or sensitive|sensitive content|不安全|敏感內容|敏感内容|["']?code["']?\s*[:=]\s*["']?1301/i;
function plusIsFilter(e){ return !!e && PLUS_FILTER_RE.test(String(e.raw || '') + ' ' + String(e.message || e)); }
const PLUS_FILTER_STEPS = ['照原樣', '等三秒再試', '唔帶上下文同第二張圖', '唔帶原文同圖，淨係計劃重點'];
function plusCtxLite(ctx){ return Object.assign({}, ctx, {prev:'', next:'', prevMore:'', seeAlso:'', img2:'', text2:'', pair:null, unitBase:'', base:''}); }
function plusCtxCore(ctx, p){
  const row = (((PLUS.plan && PLUS.plan.pages) || []).filter(function(x){ return (x.p | 0) === (p | 0); })[0]) || {}, c = (PLUS.cards[p] || {}).c || {};
  return Object.assign(plusCtxLite(ctx), {img:'', src:'note', text:'【本版重點（原文俾 AI 平台內容審查擋咗，改用計劃寫低嘅重點；唔好估原文其他內容）】' +
    (row.core || '') + (c.point ? '；' + c.point : '')});
}
PLUS.filtered = PLUS.filtered || {};
async function plusSafeAsk(p, what, ctx, fn){
  let last = null;
  for(let k = 0; k < PLUS_FILTER_STEPS.length; k++){
    const c = k === 2 ? plusCtxLite(ctx) : k === 3 ? plusCtxCore(ctx, p) : ctx;
    if(k === 1) await new Promise(function(r){ setTimeout(r, PLUS.filterWait == null ? 3000 : PLUS.filterWait); });
    try{
      const r = await fn(c);
      if(k){
        delete PLUS.filtered[what + p];
        if(PLUS.yolo && PLUS.yoloLog) (PLUS.yoloLog.filter = PLUS.yoloLog.filter || []).push('第 ' + p + ' 版' + what + '：用「' + PLUS_FILTER_STEPS[k] + '」先過');
      }
      return {r:r, ctx:c, level:k};
    }catch(e){ if(!plusIsFilter(e)) throw e; last = e; }
  }
  const why = cut(String((last && (last.raw || last.message)) || ''), 160);
  PLUS.filtered[what + p] = {p:p, what:what, why:why};
  if(PLUS.yolo && PLUS.yoloLog) (PLUS.yoloLog.filter = PLUS.yoloLog.filter || []).push('第 ' + p + ' 版' + what + '：四個辦法都俾內容審查擋咗');
  const er = new Error('AI 平台內容審查擋咗（試咗四個辦法，連淨係計劃重點都擋）。要你人手寫呢版。原文：' + why); er.filter = true; throw er;
}
const PLUS_LANES_KEY = 'plus_lanes';
const PLUS_LANE_UP = 3;   /* 連續成功幾多版先試加一條線 */
/* 11-02a William：試八條線；AI 話太密（429／1302）照舊自動減。 */
const PLUS_LANES_TOP = 8;
function plusLanesMax(){ try{ const v = parseInt(localStorage.getItem(PLUS_LANES_KEY), 10); return (v >= 1 && v <= PLUS_LANES_TOP) ? v : PLUS_LANES_TOP; }catch(e){ return PLUS_LANES_TOP; } }
async function plusWaitOut(e, n, t0){
  const s = PLUS_WAIT.s[Math.min(n, PLUS_WAIT.s.length - 1)];
  if((Date.now() - t0) / 1000 + s > PLUS_WAIT.max) return false;
  const why = String((e && (e.raw || e.message)) || e).replace(/\s+/g, ' ');
  const kind = plusErrKind(e), net = kind === 'net';
  const end = Date.now() + s * 1000;
  if(PLUS.yolo && PLUS.yoloLog) PLUS.yoloLog.waits.push({at:new Date().toISOString(), sec:s, why:cut(why, 160)});
  while(Date.now() < end){
    if(PLUS.stop) return false;
    const left = Math.ceil((end - Date.now()) / 1000);
    plusMsg('⏸ ' + (net ? '連唔到 AI（多數係斷咗網）' : kind === 'quota' ? 'AI 嗰邊話額度用晒（5 小時／每週上限）' : 'AI 嗰邊話叫得太密、或者太忙') + '：等 ' +
            (left >= 60 ? Math.floor(left / 60) + ' 分 ' : '') + (left % 60) + ' 秒再試同一版（第 ' + (n + 1) + ' 次等）。' +
            '做好嘅已經存咗；撳「⏹ 停」就唔等，之後再撳會由呢度接落去。\n原文：' + cut(why, 160));
    await new Promise(function(r){ setTimeout(r, Math.min(1000, Math.max(1, end - Date.now()))); });
  }
  return !PLUS.stop;
}
/* 唔係逐版嗰啲 call（認書、計劃收尾、本書筆記）：額度用完一樣等，等完再叫。 */
async function plusPatient(fn){
  let n = 0; const t0 = Date.now();
  for(;;){
    try{ return await fn(); }
    catch(e){ if(plusWaitable(e) && await plusWaitOut(e, n++, t0)) continue; throw e; }
  }
}
async function plusRun(list, what, one, maxCap){
  if(PLUS.busy || !list.length) return;
  PLUS.busy = true; PLUS.stop = false; plusRender();
  const bad = [], okP = [], queue = list.slice(), running = new Map();
  /* 30a：幾條線一齊行。由兩條開始，連續成功 PLUS_LANE_UP 版就試加一條（最多 plusLanesMax()）；
     AI 話太密（1302 之類）就減一條、嗰版放返隊頭再試；減到一條仲太密，就照額度咁等。
     ⚠ 用量（5 小時）一樣咁多 token，一齊行即係早啲撞上限，撞到照等。 */
  const max = Math.min(PLUS.oneLane ? 1 : Math.min(plusLanesMax(), maxCap || plusLanesMax()), list.length), multi = max > 1;
  let lock = null, why = '', nWait = 0, tWait = 0, gaveUp = false, capHit = false, hold = null, streak = 0, lanes = Math.min(2, max);
  const lg = function(s){ if(PLUS.yolo && PLUS.yoloLog) (PLUS.yoloLog.lanes = PLUS.yoloLog.lanes || []).push(new Date().toISOString().slice(11, 19) + ' ' + what + '：' + s); };
  const busyMsg = function(){
    const ps = Array.from(running.keys()).sort(function(x, y){ return x - y; });
    plusMsg('⏳ ' + what + '：第 ' + ps.join('、') + ' 版（做完 ' + (okP.length + bad.length) + '/' + list.length +
            (multi ? '，' + running.size + ' 條線同時做' : '') + '）…　撳「⏹ 停」做完手上嗰' + (multi ? '幾' : '') + '版就停');
    if(multi) PLUS_LIVE.label(what + '第 ' + ps.join('、') + ' 版（' + running.size + ' 條線）');
  };
  try{ if(navigator.wakeLock && navigator.wakeLock.request) lock = await navigator.wakeLock.request('screen'); }catch(e){ lock = null; }
  /* 11-07a 科學 B1：出卡十六張用咗五個鐘（A2 卅一分鐘），冇等額度紀錄——似係部機瞓咗／app 去咗背景。
     browser 一熄 mon 就收返 wake lock，返嚟唔會自己再攞：返嚟就再攞；計時器停咗超過兩分鐘就記低，報告講。 */
  let tick0 = Date.now();
  const tick = setInterval(function(){
    const now = Date.now(), gap = now - tick0; tick0 = now;
    if(gap > (PLUS.gapMs == null ? PLUS_GAP_MS : PLUS.gapMs) && PLUS.yolo && PLUS.yoloLog)
      (PLUS.yoloLog.sleep = PLUS.yoloLog.sleep || []).push(new Date(now - gap).toISOString().slice(11, 16) + ' ' + what + '：停咗 ' + Math.round(gap / 60000) + ' 分鐘');
  }, PLUS.tickMs || 15000);
  const relock = function(){
    if(document.visibilityState !== 'visible' || !(navigator.wakeLock && navigator.wakeLock.request)) return;
    navigator.wakeLock.request('screen').then(function(l){ lock = l; }).catch(function(){});
  };
  document.addEventListener('visibilitychange', relock);
  if(multi) PLUS_LIVE.start(what);
  try{
    for(;;){
      if(hold && !running.size){
        if(!nWait) tWait = Date.now();
        const go = await plusWaitOut(hold, nWait++, tWait);
        hold = null;
        if(!go){ if(!PLUS.stop){ gaveUp = true; if(queue.length) bad.push(queue.shift()); } break; }
        if(lanes > 1){ lanes = 1; lg('等完由一條線再試'); }
        streak = 0;
      }
      while(!hold && !PLUS.stop && !capHit && queue.length && running.size < lanes){
        const p = queue.shift();
        running.set(p, Promise.resolve().then(function(){ return one(p); })
          .then(function(){ return {p:p, ok:true}; }, function(e){ return {p:p, ok:false, e:e}; }));
        if(!multi) PLUS_LIVE.start(what + '第 ' + p + ' 版');
        busyMsg();
      }
      if(!running.size) break;
      const r = await Promise.race(Array.from(running.values()));
      running.delete(r.p);
      if(!multi) PLUS_LIVE.stop();
      if(r.ok){
        okP.push(r.p); nWait = 0;
        if(multi && !hold && ++streak >= PLUS_LANE_UP && lanes < max){ lanes++; streak = 0; lg('順利，加到 ' + lanes + ' 條線'); }
        if(running.size) busyMsg();
        continue;
      }
      const e = r.e, k = plusErrKind(e);
      why = String((e && e.message) || e); streak = 0;
      if(k === 'lane' && lanes > 1 && !PLUS.stop){
        lanes--; queue.unshift(r.p); lg('AI 話太密，減到 ' + lanes + ' 條線（' + cut(why.replace(/\s+/g, ' '), 60) + '）');
        await new Promise(function(res){ setTimeout(res, PLUS_WAIT.lane * 1000); });
        continue;
      }
      if(k !== 'other' && !PLUS.stop){ queue.unshift(r.p); hold = hold || e; continue; }
      bad.push(r.p);
      if(/今日已經睇咗/.test(why)) capHit = true;
    }
    if(gaveUp && PLUS.yolo) PLUS.yoloHalt = true;
  }finally{
    if(multi) PLUS_LIVE.stop();
    clearInterval(tick); document.removeEventListener('visibilitychange', relock);
    try{ if(lock && lock.release) await lock.release(); }catch(e){}
    PLUS.busy = false;
  }
  okP.sort(function(x, y){ return x - y; }); bad.sort(function(x, y){ return x - y; });
  const L = ['✓ ' + what + '：' + okP.length + ' 版' + (okP.length ? '（第 ' + okP.join('、') + ' 版）' : '')];
  if(bad.length) L.push('做唔到：第 ' + bad.join('、') + ' 版（最後原因：' + cut(why, 90) + '）');
  if(gaveUp) L.push('等咗 ' + Math.round(PLUS_WAIT.max / 3600) + ' 個鐘都仲係唔得，停咗。之後再撳會由未做嗰版接落去。');
  if(PLUS.stop) L.push('你撳咗停。');
  try{ kidLog('book', '🧑 爹哋 · 🎓 學霸稿 · ' + what + '《' + (PLUS.book.title || '') + '》\n' + L.join('\n'),
              {kind:'plus', bid:PLUS.id, by:'dad', done:okP, fail:bad, why:why}); }catch(e){}
  plusRender();
  const summary = L.join('\n');
  if(Array.isArray(PLUS._stepMsgs)) PLUS._stepMsgs.push(summary);
  plusMsg(summary);
}
function plusMsg(s){ const m = el('bkPlusMsg'); if(m) m.textContent = s || ''; }
/* ⚠ 10-22a 改（William：27 版 booklet 等咗 90 秒都冇回覆，① 做唔到）：
   一，未認過書（profile 未確認）就先叫 AI 認書，爹哋撳 ✓ 或者改兩格先出計劃——語言估錯，成本書稿就白寫。
   二，計劃分段：每段 PLUS_CHUNK 版，前面段嘅結果交埋落去接上文；每段失敗自動再試一次。
       中途斷咗，再撳會由未做嗰段接落去（PLUS.part；29c 起存雲端 plus/<id>/part）。
   三，最後一個短 call 合單元、揀樣板頁（PLUS_ASK_UNITS）。 */
const PLUS_CHUNK = 8;
/* 29c：分段計劃做到一半（例如額度用晒、閂咗分頁）都存低，再開本書再撳 ① 或者 YOLO 由未做嗰段接落去。 */
async function plusPartSave(part){
  try{ await plusSave('part', {n:part.n, rows:part.rows, issues:part.issues, needImg:part.needImg, size:part.size | 0, notes:part.notes}); }catch(e){}
}
function plusPartLoad(v, n){
  if(!v || (v.n | 0) !== (n | 0) || !v.rows) return null;
  const rows = {}; Object.keys(v.rows).forEach(function(k){ if(v.rows[k]) rows[k | 0] = v.rows[k]; });
  return {n:n, rows:rows, issues:v.issues || [], needImg:v.needImg || [], size:v.size | 0, notes:v.notes || []};
}
async function plusAllTexts(){
  const texts = [];
  for(let p = 1; p <= PLUS.n; p++){
    if(p % 5 === 1) plusMsg('⏳ 讀緊成本書嘅字：第 ' + p + '／' + PLUS.n + ' 版…');
    const t = await plusText(p);
    texts.push({p:p, text:t.text, src:t.src});
  }
  return texts;
}
async function plusTwice(fn){
  return plusPatient(async function(){
    try{ return await fn(); }
    catch(e){ if(plusWaitable(e) || /今日已經睇咗|未填/.test(String((e && e.message) || e))) throw e; return await fn(); }
  });
}
function plusSamplePick(pages, s){
  const ok = function(x){ return x && x.type && x.type !== 'A' && x.type !== 'B' && (x.p | 0) > 2; };
  const hit = pages.filter(function(x){ return (x.p | 0) === (s | 0); })[0];
  if(ok(hit)) return hit.p | 0;
  const pref = ['D', 'F', 'H', 'C', 'G', 'E', 'L', 'J', 'K', 'I'];
  for(let i = 0; i < pref.length; i++){
    const x = pages.filter(function(y){ return y.type === pref[i] && (y.p | 0) > 2; })[0];
    if(x) return x.p | 0;
  }
  const any = pages.filter(function(y){ return y.type && y.type !== 'A'; })[0];
  return any ? (any.p | 0) : 0;
}
async function plusDoPlan(){
  if(PLUS.busy) return;
  PLUS.busy = true; PLUS.stop = false; plusRender();
  const title = PLUS.book.title || '';
  try{
    const texts = await plusAllTexts();
    if(!PLUS.pf.ok){
      plusMsg('⏳ AI 認緊書…');
      const mid = Math.max(1, Math.floor(PLUS.n / 2));
      const step = Math.max(5, Math.floor(PLUS.n / 6));
      const pick = texts.filter(function(t){ return t.p <= 4 || t.p === mid || t.p === mid + 1 || (t.p % step === 0); }).slice(0, 12);
      PLUS_LIVE.start('認書');
      let g;
      try{ g = await plusTwice(function(){ return window.bookAI.plus.detect({title:title, pages:PLUS.n, texts:pick, onDelta:PLUS_LIVE.fn}); }); }
      finally{ PLUS_LIVE.stop(); }
      const ai = {lang:String((g && g.lang) || ''), kind:String((g && g.kind) || ''), subj:String((g && g.subj) || ''), why:String((g && g.why) || ''),
                  sure:!(g && (g.sure === false || g.sure === 'false'))};
      const guess = plusGuess(PLUS.book).lang;
      PLUS.pf.langAsk = plusLangAsk(ai, guess);
      if(PLUS_LANGS.some(function(x){ return x[0] === ai.lang; })) PLUS.pf.lang = ai.lang;
      PLUS.pf.ok = false;
      if(PLUS_KINDS.some(function(x){ return x[0] === ai.kind; })) PLUS.pf.kind = ai.kind;
      PLUS.pf.ai = ai;
      if(g && g.notes) PLUS.pf.notes = String(g.notes).replace(/\\n/g, '\n').slice(0, 1500);
      try{ await plusSave('profile', PLUS.pf); }catch(e){}
      PLUS.busy = false; plusRender();
      plusMsg((PLUS.pf.langAsk ? '⚠ ' + PLUS.pf.langAsk + '\n' : '') + '🤖 AI 認咗書。啱就撳「✓ 啱，出計劃」；唔啱就改上面兩格，再撳 ①。');
      return;
    }
    const g0 = plusGateNow();
    const sample = (g0.ok && !g0.builtIn) ? PLUS.samples[g0.key] : null;
    if(!PLUS.part || PLUS.part.n !== PLUS.n) PLUS.part = {n:PLUS.n, rows:{}, issues:[], needImg:[], size:0, notes:[]};
    const part = PLUS.part;
    /* 10-22b：一段做唔到就自動縮細（寫到第幾版就斷，就做到嗰版之前；冇進度就減半），最細兩版。
       縮咗之後後面嘅段都用細嗰個數（part.size 記住，再撳 ① 接落去都係）。 */
    if(!part.size) part.size = PLUS_CHUNK;
    let a = 1, segs = 0;
    while(a <= PLUS.n){
      const size = part.size;
      const z = Math.min(PLUS.n, a + size - 1);
      let have = true; for(let p = a; p <= z; p++) if(!part.rows[p]) have = false;
      if(have){ a = z + 1; continue; }
      if(PLUS.stop) throw new Error('你撳咗停（再撳 ① 會由第 ' + a + ' 版接落去）');
      segs++;
      plusMsg('⏳ 出緊計劃：第 ' + a + '–' + z + ' 版（每段 ' + size + ' 版）…　下面會見到佢諗緊乜、寫到第幾版');
      const done = Object.keys(part.rows).map(Number).filter(function(p){ return p < a; }).sort(function(x, y){ return x - y; })
                         .map(function(p){ return part.rows[p]; });
      let raw;
      PLUS_LIVE.start('計劃第 ' + a + '–' + z + ' 版');
      try{
        raw = await window.bookAI.plus.plan({title:title, pages:PLUS.n, profile:PLUS.pf, sample:sample, map:plusPageMapFrom(texts),
          texts:texts.slice(a - 1, z), from:a, to:z, done:done, cut:1500, onDelta:PLUS_LIVE.fn});
      }catch(e){
        const why = String((e && e.message) || e), seen = PLUS_LIVE.maxP();
        PLUS_LIVE.stop();
        /* ⚠ 串流斷咗嘅訊息係「串流中途斷咗（或者你撳咗停）」——唔可以靠「撳咗停」幾隻字分，要睇 PLUS.stop。 */
        if(plusWaitable(e) && !PLUS.stop){
          if(!part.wn) part.wt = Date.now();
          if(await plusWaitOut(e, (part.wn = (part.wn | 0) + 1) - 1, part.wt)) continue;
          if(PLUS.yolo) PLUS.yoloHalt = true;
        }
        if(PLUS.stop || plusWaitable(e) || /今日已經睇咗|未填/.test(why) || /^你撳咗停/.test(why) || size <= 2)
          throw new Error('第 ' + a + '–' + z + ' 版做唔到（再撳 ① 會由呢段接落去）：' + why);
        const next = Math.max(2, (seen >= a && seen < z) ? (seen - a) : Math.floor(size / 2));
        part.size = Math.min(next, size - 1);
        part.notes.push('第 ' + a + '–' + z + ' 版做唔到' + (seen >= a ? '（寫到第 ' + seen + ' 版就斷）' : '') + '，縮細做每段 ' + part.size + ' 版');
        plusMsg('⚠ ' + part.notes[part.notes.length - 1] + '：' + cut(why, 80));
        plusPartSave(part);
        continue;
      }
      PLUS_LIVE.stop();
      part.wn = 0;
      const got = {};
      ((raw && raw.pages) || []).forEach(function(x){ if(x && (x.p | 0) >= a && (x.p | 0) <= z) got[x.p | 0] = x; });
      for(let p = a; p <= z; p++){
        const x = got[p] || {};
        part.rows[p] = {p:p, type:String(x.type || '').trim().slice(0, 1).toUpperCase(), core:String(x.core || ''), unitName:String(x.unit || ''),
                        why:String(x.why || ''), n:plusPureText((texts[p - 1] || {}).text || '').replace(/\s/g, '').length};
      }
      ((raw && raw.issues) || []).forEach(function(s){ part.issues.push(String(s)); });
      ((raw && raw.needImg) || []).forEach(function(n){ if((n | 0) > 0) part.needImg.push(n | 0); });
      await plusPartSave(part);
      a = z + 1;
    }
    plusMsg('⏳ 合緊單元、揀緊樣板頁…');
    PLUS_LIVE.start('合單元');
    const rows = []; for(let p = 1; p <= PLUS.n; p++) rows.push(part.rows[p]);
    const keyRe = /Dear|Contents|目錄|學習重點|學習目標|Learning Outcome|Unit|單元/i;
    const keys = texts.filter(function(t){ return t.p <= 3 || (part.rows[t.p] || {}).type === 'B' || keyRe.test(String(t.text || '').slice(0, 400)); }).slice(0, 6);
    let u;
    try{ u = await plusTwice(function(){ return window.bookAI.plus.units({title:title, pages:PLUS.n, profile:PLUS.pf, sample:sample, map:plusPageMapFrom(texts),
      rows:rows, keys:keys, cut:1500, onDelta:PLUS_LIVE.fn}); }); }
    finally{ PLUS_LIVE.stop(); }
    const units = ((u && u.units) || []).map(function(x){
      return {name:String(x.name || ''), from:x.from | 0, to:x.to | 0, core:String(x.core || ''), lift:String(x.lift || ''), lpage:x.lpage | 0}; })
      .filter(function(x){ return x.from > 0 && x.to >= x.from; });
    const pages = rows.map(function(r){
      let ui = 0;
      units.forEach(function(x, i){ if(r.p >= x.from) ui = i; });
      return {p:r.p, type:r.type, core:r.core, unit:ui, why:r.why || '', n:r.n | 0};
    });
    /* 2026-12-17b：雙 L 頁自動歸一——每個單元只留 unit.lpage 做全單元升層收網，其餘 L 頁標 subL 專心做分項自評，唔會打交。 */
    units.forEach(function(u, ui){
      const lPages = pages.filter(function(x){ return x.unit === ui && x.type === 'L'; });
      if(!u.lpage || u.lpage < u.from || u.lpage > u.to){
        if(lPages.length) u.lpage = lPages[lPages.length - 1].p;
        else {
          const nonA = pages.filter(function(x){ return x.unit === ui && x.type && x.type !== 'A'; });
          if(nonA.length) u.lpage = nonA[nonA.length - 1].p;
        }
      }
      if(lPages.length > 1){
        lPages.forEach(function(x){ if(x.p !== u.lpage) x.subL = true; });
      }
    });
    PLUS.plan = {units:units, pages:pages,
                 issues:part.issues.concat(((u && u.issues) || []).map(String)),
                 needImg:part.needImg.filter(function(n, i, a){ return a.indexOf(n) === i; }),
                 sample:plusSamplePick(pages, u && u.sample), at:fmtDate(new Date())};
    await plusSave('plan', PLUS.plan);
    const notes = part.notes || [];
    PLUS.part = null;
    try{ await plusSave('part', null); }catch(e){}
    PLUS.busy = false;
    plusRender();
    plusMsg('✓ 計劃出咗：' + units.length + ' 個單元、' + pages.filter(function(x){ return x.type && x.type !== 'A'; }).length +
            ' 版有內容（今次做咗 ' + segs + ' 段）。睇下下面啱唔啱，唔啱就改。' + (notes.length ? '\n' + notes.join('\n') : ''));
  }catch(e){
    PLUS.busy = false; plusRender();
    plusMsg('⚠ 出唔到計劃：' + cut(String((e && e.message) || e), 200));
  }
}
/* 29c：中文書用普通話定廣東話，錯咗成本書白寫——AI 唔肯定，或者同書架科目估嘅唔夾，就要爹哋揀。
   英文字嘅書擺咗喺「其他」「科學」（科目估廣東話）唔使問：全英文一睇就知。 */
function plusLangAsk(ai, guess){
  const nm = function(k){ return (PLUS_LANGS.filter(function(x){ return x[0] === k; })[0] || ['', k || '？'])[1]; };
  if(ai.lang && ai.lang !== guess && !(ai.lang === 'en' && guess === 'yue'))
    return 'AI 估本書用' + nm(ai.lang) + '，但本書科目（' + (PLUS.pf.subjName || '') + '）通常用' + nm(guess) + '。' + (ai.why ? 'AI 嘅根據：' + ai.why : '');
  if(!ai.sure && ai.lang !== 'en')
    return 'AI 唔肯定本書用普通話定廣東話（佢估' + nm(ai.lang) + '）。' + (ai.why ? 'AI 嘅根據：' + ai.why : '');
  return '';
}
/* 30b 孖頁檢查（淨係故事書）：打開本書左右兩版（睇書模式嘅孖頁，有封面就封面自己一版），兩版都有內容先問；
   一對問一次睇相（少啲思考），答 join 就喺計劃標低：左版 join＝右版，右版 joinOf＝左版。 */
async function plusPairCheck(){
  if(!PLUS.plan || PLUS.pf.kind !== 'story') return;
  const rows = PLUS.plan.pages || [];
  const get = function(p){ return rows.filter(function(x){ return (x.p | 0) === p; })[0]; };
  const cands = bkBuildSpreads(PLUS.n, !!PLUS.book.cover).filter(function(s){
    const a = get(s[0]), b = get(s[1]);
    return s.length === 2 && a && b && a.type !== 'A' && b.type !== 'A' && !a.pairChecked && !a.unpaired;
  }).map(function(s){ return s[0]; });
  if(cands.length) await plusRun(cands, '孖頁檢查', async function(p){
    const q = p + 1, rot = BkRot.cache[PLUS.id] || {};
    const r = await window.bookAI.plus.pair({page:p, page2:q, text:(await plusText(p)).text, text2:(await plusText(q)).text,
      img:await bkPageJpeg(PLUS.doc, p, rot[p] | 0), img2:await bkPageJpeg(PLUS.doc, q, rot[q] | 0), onDelta:PLUS_LIVE.fn});
    const a = get(p), b = get(q);
    a.pairChecked = true;
    if(r && (r.join === true || r.join === 'true')){ a.join = q; b.joinOf = p; a.joinWhy = String(r.why || '').slice(0, 100); }
    try{ await plusSave('plan', PLUS.plan); }catch(e){}
  });
  PLUS.plan.pairsAt = fmtDate(new Date());
  try{ await plusSave('plan', PLUS.plan); }catch(e){}
  plusRender();
}
async function plusConfirmPf(){
  PLUS.pf.ok = true; PLUS.pf.langAsk = '';
  try{ await plusSave('profile', PLUS.pf); }catch(e){}
  return plusDoPlan();
}
/* ---- 📝 普通稿（read.txt）：計劃判唔係 A 嘅版，逐版睇圖寫；A 版匯出嗰陣自動出 skip 句，唔使燒 call ---- */
/* 29a：計劃判 A 但有唔少字嘅版（plusAskA）都當內容頁——寫稿嗰個睇圖確認係咪真係功能頁，係就出 skip 句。 */
function plusContent(){ return ((PLUS.plan && PLUS.plan.pages) || []).filter(function(x){
  return x.type && !x.joinOf && (x.type !== 'A' || window.bookAI.plus.askA(x, PLUS.pf.lang)); }).map(function(x){ return x.p | 0; }); }
async function plusDoNorm(list, force){
  if(!PLUS.plan){ plusMsg('先做 ①：普通稿要知每版係乜頁型。'); return; }
  const want = plusContent();
  list = (list && list.length ? list.filter(function(p){ return want.indexOf(p) >= 0; }) : want)
           .filter(function(p){ return force || !PLUS.norm[p]; });
  if(!list.length){ plusMsg('普通稿：冇要寫嘅版（內容頁全部寫咗）。'); return; }
  await plusRun(list, force ? '重寫普通稿' : '寫普通稿', async function(p){
    await plusNormOne(p);
    if(plusAuto()) await plusRepair('norm', p, PLUS.yolo ? 'auto' : false);
  });
}
/* 30b：孖頁嗰次太長、改咗單頁做 → 拆返孖頁（右版之後自己寫）；之前當孖頁寫咗嘅卡同稿要重做。 */
async function plusUnpair(p){
  const rows = (PLUS.plan && PLUS.plan.pages) || [];
  const a = rows.filter(function(x){ return (x.p | 0) === p; })[0], b = rows.filter(function(x){ return (x.p | 0) === p + 1; })[0];
  if(!a || !a.join) return;
  a.join = 0; a.unpaired = true; if(b){ b.joinOf = 0; }
  try{ await plusSave('plan', PLUS.plan); }catch(e){}
  for(const k of [['norm', PLUS.norm], ['script', PLUS.scripts], ['card', PLUS.cards]]){
    const r = k[1][p];
    if(r && r.pair){ delete k[1][p]; try{ await plusSave(k[0] + '/' + p, null); }catch(e){} }
  }
}
async function plusAfterAsk(p, ctx, r, rec){
  if(r && r._lite){ rec.lite = true; if(ctx.pair) await plusUnpair(p); }
  else if(ctx.pair) rec.pair = ctx.pair.slice();
  if(r && r.conflict) rec.conflict = r.conflict;
}
async function plusNormOne(p){
  const ctx = await plusCtx(p, true);
  const old = PLUS.norm[p];
  ctx.mem = (old && old.mem) || null; ctx.memBook = plusBookMem('norm', p); ctx.sibNote = plusSibNote('norm', p); ctx.styleNote = plusNormStyleNote(p);
  const sa = await plusSafeAsk(p, '普通稿', ctx, function(c){ return window.bookAI.plus.normal(c); });
  const r = sa.r;
  const rec = {t:window.bookAI.plus.tidy(r.t, PLUS.pf.lang), at:fmtDate(new Date())};
  if(ctx.mem) rec.mem = ctx.mem.slice();
  if(sa.level) rec.filter = sa.level;
  await plusAfterAsk(p, sa.ctx, r, rec);
  /* 有字嘅 A 版：睇圖嗰個話真係功能頁，就淨係出 skip 句——記低，機檢當 skip 查。 */
  if(rec.t.trim() === window.bookAI.plus.skipLine(PLUS.pf.lang)) rec.skip = true;
  rec.chk = plusNormChk(rec, p);
  PLUS.norm[p] = rec;
  await plusSave('norm/' + p, rec);
  return rec;
}
function plusNormChk(rec, p){
  const row = p ? (((PLUS.plan && PLUS.plan.pages) || []).filter(function(x){ return (x.p | 0) === (p | 0); })[0] || {}) : {};
  const pageText = p ? plusPureText((PLUS.texts[p] && PLUS.texts[p].text) || (bkNoteBad(PLUS.id, p) ? '' : bkTxtIn(PLUS.id, p)) || bkDescIn(PLUS.id, p) || '') : '';
  return window.bookAI.plus.normCheck(rec.t, {lang:PLUS.pf.lang, bookKind:PLUS.pf.kind, skip:!!rec.skip, reader:PLUS.pf.reader, ptype:row.type || '', pair:!!rec.pair,
    pageText:pageText, sib:p ? {used:plusSibUsed('norm', p).length, max:PLUS_SIB_MAX, name:plusSibName()} : null});
}
/* 2026-12-16d：普通稿生活場景同互動動作輪換記憶（防止連續多版「屋企食飯」＋「空氣中寫」）。 */
function plusNormStyleNote(p){
  if(PLUS.pf.lang === 'en'){
    const prevPs = Object.keys(PLUS.norm || {}).map(Number).filter(function(q){ return q !== (p | 0) && PLUS.norm[q] && !PLUS.norm[q].skip; }).sort(function(a, b){ return a - b; });
    const opens = []; let guessN = 0, airN = 0;
    prevPs.forEach(function(q){
      const t = String(PLUS.norm[q].t || '').trim();
      const fw = (t.match(/^[A-Za-z]+/) || [''])[0].toLowerCase();
      if(fw === 'guess') guessN++;
      if(/in the air/i.test(t)) airN++;
      if(q < (p | 0) && fw) opens.push(fw);
    });
    const lastOpen = opens.length ? opens[opens.length - 1] : '';
    const tips = [];
    if(guessN >= 2 || lastOpen === 'guess'){
      tips.push('前面已經有 ' + guessN + ' 版英文普通稿用 "Guess" 開場：今版唔好再用 Guess 開頭，請輪換唔同開場（例如聲音擬聲、畫面觀察 Look at...、生活小情境、直接提問 Who/What/Listen）。');
    }else if(lastOpen){
      tips.push('上一版開場第一個字係 "' + lastOpen + '"：今版請換一個唔同嘅開場方式。');
    }
    if(airN >= 3){
      tips.push('前面已經有 ' + airN + ' 版用過 "write ... in the air"：除非本頁係練寫字，否則今版改用拍手、點頭、口頭讀一次或者指住圖案。');
    }
    return tips.length ? '【普通稿變化提醒】\n' + tips.join('\n') : '';
  }
  const scenes = [['屋企食飯', /屋企食飯|食飯都|擺碗筷/], ['公園', /公園/], ['超市', /超市/], ['學校小息', /小息|操場/]];
  const used = []; let airN = 0;
  Object.keys(PLUS.norm || {}).map(Number).forEach(function(q){
    if(q === (p | 0) || !PLUS.norm[q] || PLUS.norm[q].skip) return;
    const t = String(PLUS.norm[q].t || '');
    if(/空氣中(?:寫|圈|篤)/.test(t)) airN++;
    scenes.forEach(function(sc){ if(sc[1].test(t)) used.push(sc[0]); });
  });
  const cnt = {}; used.forEach(function(k){ cnt[k] = (cnt[k] | 0) + 1; });
  const hot = Object.keys(cnt).filter(function(k){ return cnt[k] >= 2; });
  const pt = plusPureText((PLUS.texts[p] && PLUS.texts[p].text) || bkTxtIn(PLUS.id, p) || bkDescIn(PLUS.id, p) || '');
  const hasWrite = /寫寫看|練字|筆順/.test(pt);
  const tips = [];
  if(hot.length) tips.push('前面普通稿已經多次用過「' + hot.join('、') + '」：今版請換另一個生活場景（如公園、搭車、畫畫、執書包、玩具、超市），唔好連續重複。');
  if(airN >= 2 && !hasWrite) tips.push('前面已經有 ' + airN + ' 版用過「空氣中寫／圈」而本版冇寫寫看練字：今版唔好再用空中寫字，改用口頭講一次、拍手、深呼吸或點頭。');
  return tips.length ? '【普通稿變化提醒】\n' + tips.join('\n') : '';
}
/* 11-02a William：「成本書妹妹三四次就夠；之前講咗，之後就唔使再 mention。」普通稿、學霸稿各自計（小朋友聽其中一份）。 */
const PLUS_SIB_MAX = 4;
function plusSibName(){ return PLUS.pf.lang === 'en' ? 'sister' : (PLUS.pf.reader === 'small' ? '家姐' : '妹妹'); }
function plusSibUsed(kind, p){
  const st = kind === 'norm' ? PLUS.norm : PLUS.scripts, re = window.bookAI.plus.sibRe(PLUS.pf.reader, PLUS.pf.lang);
  return Object.keys(st || {}).map(Number).filter(function(q){
    if(q === (p | 0) || !st[q] || st[q].skip || !re.test(String(st[q].t || ''))) return false;
    const pt = plusPureText((PLUS.texts[q] && PLUS.texts[q].text) || (bkNoteBad(PLUS.id, q) ? '' : bkTxtIn(PLUS.id, q)) || bkDescIn(PLUS.id, q) || '');
    return !(pt && re.test(pt));   /* 課文本身有「妹妹」角色，唔計落讀者妹妹限額 */
  }).sort(function(a, b){ return a - b; });
}
function plusSibNote(kind, p){
  const u = plusSibUsed(kind, p); if(!u.length) return '';
  return '【屋企人用咗幾多次】本書' + (kind === 'norm' ? '普通稿' : '學霸稿') + '已經有 ' + u.length + ' 版講過' + plusSibName() + '（第 ' + plusRange(u) + ' 版）' +
    (u.length >= PLUS_SIB_MAX ? '：夠數，今次唔准再提佢。' : '；成本書最多 ' + PLUS_SIB_MAX + ' 版，唔係每版都要有。');
}
/* ---- 29a 自動修正：機檢唔過，唔使爹哋人手改 ----
   一，app 自己執純格式（tidy）；二，仲有 FAIL 就交返 AI 淨係改嗰幾點（fix，冇圖、少啲思考）；
   三，思考過程漏入稿、短過底線：改都冇用，用返原本個寫法重寫一次。最多兩轉；兩轉都唔過先留紅字俾爹哋。
   WARN 唔會自己觸發（佢係提醒），但撳「🤖 叫 AI 改」會連 WARN 一齊交。 */
const PLUS_AUTO_KEY = 'plus_autofix';
function plusAuto(){ if(PLUS.yolo) return true; try{ return localStorage.getItem(PLUS_AUTO_KEY) !== '0'; }catch(e){ return true; } }
function plusFails(rec){ return (rec && rec.chk || []).filter(function(x){ return x.lv === 'FAIL'; }); }
/* 11-01a 疊加式改稿。William：改完又 FAIL（同一樣或者另一樣），AI 應該記住之前犯過嘅，最後嗰版一樣都唔准有。
   一，rec.mem：呢版每一稿機器捉到嘅問題（疊加、唔重複、存雲端），每轉連同成張自查清單一齊交，改甲唔准壞乙；
   二，逐轉打分（FAIL 最重、AI 評審話錯嗰句仲喺度次之、WARN 最輕），記住最好嗰稿——最後交出嚟嘅一定唔差過開頭；
   三，最多 PLUS_FIX_MAX 轉；有進步就繼續，連續兩轉冇進步先停（唔會無限燒）；
   四，思考過程漏入稿、短過底線：改都冇用，帶住犯過清單重寫；
   五，withWarn（撳「🤖 叫 AI 改」）：WARN 每轉都照計，唔係淨係第一轉；
   六，ex.quotes（AI 評審捉到嘅錯句）：句仲喺稿入面就當未改好，一齊交、一齊計分。 */
const PLUS_FIX_MAX = 4;
function plusSq(s){ return String(s || '').replace(/\s+/g, ' ').replace(/^[「"“]|[」"”]$/g, '').replace(/(\.\.\.|。。。|…)$/, '').trim(); }
function plusQuoteLeft(t, quotes){ const b = plusSq(t); return (quotes || []).filter(function(x){ return x && plusSq(x.quote) && b.indexOf(plusSq(x.quote)) >= 0; }); }
function plusMemAdd(rec, list){
  const m = (rec.mem || []).slice();
  (list || []).forEach(function(s){ s = String(s || '').slice(0, 240); if(s && m.indexOf(s) < 0) m.push(s); });
  rec.mem = m.slice(-20);
}
/* 本書其他版第一稿（同修稿途中）最常犯嘅 FAIL：寫新一版嗰陣預先講，最好一次過就過。 */
function plusBookMem(kind, p){
  const store = kind === 'norm' ? PLUS.norm : PLUS.scripts, c = {}, ex = {};
  Object.keys(store || {}).forEach(function(q){
    if((q | 0) === (p | 0)) return;
    const r = store[q] || {}, seen = {};
    /* 11-07a：評審捉到嘅都計（洩答案、屋企人做唔到、錯字、講咗本版冇嘅嘢、事實錯）——A2 學霸稿十一版都係洩答案，後面嘅版應該一早知。 */
    [r.rev, r.rev && r.rev.again].forEach(function(v){ ((v && v.issues) || []).forEach(function(x){
      const k = plusRevKind(x.why); if(!k || seen[k]) return;
      seen[k] = 1; c[k] = (c[k] | 0) + 1; if(!ex[k]) ex[k] = '「' + String(x.quote || '').slice(0, 30) + '」';
    }); });
    (r.mem || []).concat((r.chk0 || r.chk || []).map(function(x){ return x.lv + '：' + x.why; })).forEach(function(s){
      s = String(s || '');
      if(s.indexOf('FAIL：') !== 0 || /內容錯未改/.test(s)) return;
      s = s.slice(5);
      const i = s.indexOf('：'), k = i > 0 ? s.slice(0, i) : s;
      if(seen[k]) return;
      seen[k] = 1; c[k] = (c[k] | 0) + 1; if(i > 0 && !ex[k]) ex[k] = s.slice(i + 1).slice(0, 40);
    });
  });
  return Object.keys(c).sort(function(a, b){ return c[b] - c[a]; }).slice(0, 6).map(function(k){
    return k + '（本書已經有 ' + c[k] + ' 版犯過' + (ex[k] ? '，例如' + ex[k] : '') + '）'; });
}
function plusRevKind(why){
  why = String(why || '');
  if(/禁洩|洩(咗|露|晒)?(咗)?答案|講(咗|晒|出)答案|直接講(咗|出)|代佢(判|做|答|填)|排除咗/.test(why)) return '洩咗本版練習嘅答案（評審捉到）';
  if(/妹妹|家姐|兩歲|屋企人|做唔到/.test(why)) return '叫屋企人做佢做唔到嘅嘢（評審捉到）';
  if(/錯字|簡體|亂碼|唔通|漏字/.test(why)) return '錯字、簡體字或者句子唔通（評審捉到）';
  if(/本版冇|書上冇|講錯本書|唔符|冇呢條/.test(why)) return '講咗本版冇嘅嘢（評審捉到）';
  if(/事實錯|學錯|唔係因為/.test(why)) return '事實錯（評審捉到）';
  return '';
}
async function plusRepair(kind, p, withWarn, ex){
  const store = kind === 'norm' ? PLUS.norm : PLUS.scripts;
  let rec = store[p]; if(!rec || rec.skip) return rec;
  const lang = PLUS.pf.lang, quotes = (ex && ex.quotes) || [];
  const check = function(){ rec.chk = kind === 'norm' ? plusNormChk(rec, p) : plusCheckNow(p); };
  /* 11-02a William：YOLO 自動改埋 WARN（'auto'）。「常用字表以外」唔交（大部分係真字，交咗評審判斷）。 */
  const wOk = function(x){ return x.lv === 'FAIL' || (withWarn && !(withWarn === 'auto' && /常用字表以外/.test(x.why))); };
  const want = function(){
    return (rec.chk || []).filter(wOk).map(function(x){ return x.lv + '：' + x.why; })
      .concat(plusQuoteLeft(rec.t, quotes).map(function(x){ return '內容錯未改：「' + plusSq(x.quote) + '」' + (x.why || '') + (x.fix ? '；改法：' + x.fix : ''); }));
  };
  const origLen = String(rec.t || '').replace(/\s+/g, '').length;
  const allowTrim = (rec.chk || []).some(function(x){ return /長過頁型規格/.test(x.why); });
  const isTruncated = function(txt){
    if(allowTrim || origLen < 180) return false;
    return String(txt || '').replace(/\s+/g, '').length < Math.floor(origLen * 0.65);
  };
  const score = function(){
    if(isTruncated(rec.t)) return Infinity;
    return plusFails(rec).length * 1000 + plusQuoteLeft(rec.t, quotes).length * 100 + (withWarn ? (rec.chk || []).filter(wOk).length - plusFails(rec).length : 0);
  };
  /* 29b：第一次寫出嚟嗰份同佢嘅機檢留底（t0／chk0），審查包用——分得出係 AI 一寫就錯，定係修完先錯。 */
  if(rec.t0 === undefined){ rec.t0 = rec.t; rec.chk0 = (rec.chk || []).slice(); }
  const t0 = window.bookAI.plus.tidy(rec.t, lang);
  if(t0 !== rec.t){ rec.t = t0; check(); }
  plusMemAdd(rec, want());
  let best = {t:rec.t, chk:(rec.chk || []).slice(), s:score()}, stale = 0, round = 0;
  while(round < PLUS_FIX_MAX && best.s > 0 && stale < 2){
    round++;
    const now = want();
    if(!now.length) break;
    if(plusFails(rec).some(function(x){ return /思考過程|短過/.test(x.why); })){
      const keep = {t0:rec.t0, chk0:rec.chk0, fixed:rec.fixed, rev:rec.rev};
      if(kind === 'norm') rec = await plusNormOne(p); else rec = await plusScriptOne(p);
      Object.keys(keep).forEach(function(k){ if(keep[k] !== undefined) rec[k] = keep[k]; });
    }else{
      const card = kind === 'norm' ? {} : ((PLUS.cards[p] || {}).c || {});
      let r;
      try{
        r = await window.bookAI.plus.fix({text:rec.t, lang:lang, kind:kind, onDelta:PLUS_LIVE.fn, reader:plusReaderNow(),
          problems:now, mem:rec.mem || [],
          marker:kind === 'norm' ? '' : window.bookAI.plus.marker(PLUS.plan, p, lang),
          secret:kind === 'norm' ? [] : plusSecretTokens(card.secret || [], 1, lang, false)});
      }catch(e){ if(!plusIsFilter(e)) throw e; rec.fixBlocked = true; break; }
      rec.t = window.bookAI.plus.tidy(r.t, lang);
      check();
    }
    rec.fixed = (rec.fixed | 0) + 1;
    if(isTruncated(rec.t)){
      const nl = String(rec.t || '').replace(/\s+/g, '').length;
      plusMemAdd(rec, ['FAIL：修稿被截斷（原本 ' + origLen + ' 字，今轉縮剩 ' + nl + ' 字；必須輸出整篇完整逐字稿，唔准只覆改咗嗰一句）']);
      rec.t = best.t; rec.chk = best.chk.slice();
      stale++;
      continue;
    }
    plusMemAdd(rec, want());
    const s = rec.t.trim() ? score() : Infinity;
    if(s < best.s){ best = {t:rec.t, chk:(rec.chk || []).slice(), s:s}; stale = 0; } else stale++;
  }
  /* 最後一稿差過之前最好嗰稿 → 用返最好嗰稿（rec.back 記低，報告講）。 */
  if(rec.t !== best.t){ rec.t = best.t; rec.chk = best.chk; rec.back = true; } else delete rec.back;
  if(withWarn === 'auto') rec.autoW = true;
  store[p] = rec;
  await plusSave((kind === 'norm' ? 'norm/' : 'script/') + p, rec);
  return rec;
}
/* 30a AI 評審一版：有意見就叫 AI 照改；改完機檢差咗就用返原稿。rec.rev 記低捉到乜、改咗未。
   11-02a：一，評審睇埋下一版同同一版另一份稿（普通↔學霸）；二，改咗嘢就再評一次（rec.rev.again），捉改稿整出嚟嘅新錯
   （音樂一上：第 8 版改完多咗「你答啱喇」、第 35 版改錯）；三，俾內容審查擋咗就跳過，唔當失敗。 */
async function plusReviewPass(kind, p, rec, box){
  const lang = PLUS.pf.lang;
  const cur = await plusText(p), prev = p > 1 ? await plusText(p - 1) : {text:''}, next = p < PLUS.n ? await plusText(p + 1) : {text:''};
  const card = kind === 'norm' ? null : ((PLUS.cards[p] || {}).c || {});
  const oth = (kind === 'norm' ? PLUS.scripts : PLUS.norm)[p];
  let r;
  let unitCtx = '';
  try{
    const pl = PLUS.plan || {}, pgs = pl.pages || [];
    const row = pgs.filter(function(x){ return (x.p | 0) === (p | 0); })[0];
    if(row){
      const u = (pl.units || [])[row.unit | 0];
      const earlier = pgs.filter(function(x){ return (x.unit | 0) === (row.unit | 0) && (x.p | 0) < (p | 0) && x.type !== 'A' && x.core; })
        .map(function(x){ return '第' + x.p + '版（' + x.type + '）：' + x.core; });
      if(u || earlier.length) unitCtx = '【本單元已學頁（' + ((u && u.name) || '') + '）】\n' + (earlier.length ? earlier.join('；') : '（本頁為本單元首頁）');
    }
  }catch(_e){}
  try{
    let wrapUpNote = '', prevLifts = '';
    if(kind === 'script'){
      const liftPairs = [], terms = [];
      Object.keys(PLUS.cards || {}).map(Number).filter(function(q){ return q < (p | 0); }).sort(function(a, b){ return a - b; }).forEach(function(q){
        const t = PLUS.cards[q] && PLUS.cards[q].c && PLUS.cards[q].c.lift && PLUS.cards[q].c.lift.term;
        if(t && !/本頁[唔不]加|不適用/.test(t)){
          if(terms.indexOf(t) < 0) terms.push(t);
          liftPairs.push('第' + q + '版：' + t);
        }
      });
      if(liftPairs.length) prevLifts = '【前頁已教升層術語（學霸總帳）】' + liftPairs.join('；') + '（前面學霸稿已經提過呢啲術語，本版如用回指提到佢哋唔算講錯）。';
      if(plusIsWrapPage(p) && terms.length) wrapUpNote = '【本頁係全單元收網頁（lpage）】前面教過嘅單元升層術語有：' + terms.join('、') + '。學霸稿結尾應該串起佢哋，將成個單元連成一線；如果完全漏晒前面幾課，要報。';
    }
    r = await window.bookAI.plus.review({kind:kind, bookKind:(PLUS.pf && PLUS.pf.kind) || 'text', lang:lang, page:p, text:cur.text, prev:prev.text, next:next.text, card:card, script:rec.t, unitCtx:unitCtx, prevLifts:prevLifts, wrapUpNote:wrapUpNote,
      other:(oth && !oth.skip) ? oth.t : '', reader:plusReaderNow(), seeAlso:await plusSeeAlso(p, cur.text), onDelta:PLUS_LIVE.fn});
  }catch(e){ if(!plusIsFilter(e)) throw e; box.issues = []; box.why = 'AI 平台內容審查擋咗，冇評審到'; return {rec:rec, changed:false}; }
  const body = plusSq(rec.t);
  const issues = ((r && r.issues) || []).filter(function(x){ return x && plusSq(x.quote).length >= 3 && body.indexOf(plusSq(x.quote)) >= 0; }).slice(0, 6)
    .map(function(x){ return {quote:plusSq(x.quote).slice(0, 200), why:String(x.why || '').slice(0, 200), fix:String(x.fix || '').slice(0, 200)}; });
  box.issues = issues;
  if(!issues.length) return {rec:rec, changed:false};
  const before = rec.t, chkB = (rec.chk || []).slice();
  /* 11-01a：行同一個疊加 loop——錯句仲喺稿入面就當未改好；改錯句整出嘅新 FAIL 一齊記住、一齊改；最多 PLUS_FIX_MAX 轉。 */
  const f0 = rec.fixed | 0;
  const r2 = await plusRepair(kind, p, PLUS.yolo ? 'auto' : false, {quotes:issues});
  const left = plusQuoteLeft(r2.t, issues);
  /* 機檢差過原稿嘅版本唔會贏：plusRepair 計分 FAIL 一個 1000、錯句一個 100（最多六句），所以最好嗰稿嘅 FAIL 一定唔多過原稿。 */
  if(!r2.t.trim() || left.length === issues.length){
    r2.t = before; r2.chk = chkB; delete r2.back;
    box.why = '改咗 ' + ((r2.fixed | 0) - f0) + ' 轉都冇改好，用返原稿（改完機檢差咗，或者錯句仲喺度）';
    return {rec:r2, changed:false};
  }
  box.fixed = !left.length; box.before = before;
  if(left.length){ box.left = left.map(function(x){ return plusSq(x.quote); }); box.why = '改好咗一部分；仲有 ' + left.length + ' 句冇改到'; }
  return {rec:r2, changed:true};
}
async function plusReviewOne(kind, p){
  const store = kind === 'norm' ? PLUS.norm : PLUS.scripts;
  const rec = store[p]; if(!rec || rec.skip || rec.rev) return rec;
  /* rec.rev 做完先掛：中途斷咗（唔係內容審查）下次照評。 */
  const box = {at:fmtDate(new Date()), issues:[], fixed:false};
  const a = await plusReviewPass(kind, p, rec, box);
  let out = a.rec; out.rev = box;
  if(a.changed){
    const b2 = {issues:[], fixed:false};
    out = (await plusReviewPass(kind, p, out, b2)).rec;
    out.rev = box; box.again = b2;
  }
  await plusSave((kind === 'norm' ? 'norm/' : 'script/') + p, out);
  return out;
}
async function plusReviewAll(){
  const want = function(st){ return Object.keys(st).map(Number).filter(function(p){ return st[p] && !st[p].skip && !st[p].rev; }).sort(function(a, b){ return a - b; }); };
  const n = want(PLUS.norm), s = want(PLUS.scripts);
  if(!n.length && !s.length){ plusMsg('冇未評審嘅稿。'); return; }
  const msgs = [];
  if(n.length){
    await plusRun(n, 'AI 評審普通稿', function(p){ return plusReviewOne('norm', p); });
    const m1 = (el('bkPlusMsg') || {}).textContent; if(m1) msgs.push(m1);
  }
  if(s.length && !PLUS.stop){
    await plusRun(s, 'AI 評審學霸稿', function(p){ return plusReviewOne('script', p); });
    const m2 = (el('bkPlusMsg') || {}).textContent; if(m2) msgs.push(m2);
  }
  const leftN = want(PLUS.norm), leftS = want(PLUS.scripts);
  if(leftN.length) msgs.push('⚠ 普通稿仲有 ' + leftN.length + ' 版未評審（第 ' + leftN.join('、') + ' 版）');
  if(leftS.length) msgs.push('⚠ 學霸稿仲有 ' + leftS.length + ' 版未評審（第 ' + leftS.join('、') + ' 版）');
  if(msgs.length) plusMsg(msgs.join('\n'));
}
/* 一次過修晒：普通稿、學霸稿有 FAIL 嘅版。 */
function plusFailPages(kind, warn){
  const store = kind === 'norm' ? PLUS.norm : PLUS.scripts;
  /* 11-02a：warn（YOLO）＝連有 WARN、未自動改過嘅版（常用字表以外唔計）。 */
  const w = function(r){ return warn && r && !r.skip && !r.autoW && (r.chk || []).some(function(x){ return x.lv === 'WARN' && !/常用字表以外/.test(x.why); }); };
  return Object.keys(store).map(Number).filter(function(p){ return plusFails(store[p]).length || w(store[p]); }).sort(function(a, b){ return a - b; });
}
async function plusFixAll(){
  const n = plusFailPages('norm'), s = plusFailPages('script');
  if(!n.length && !s.length){ plusMsg('冇機檢 FAIL 嘅稿。'); return; }
  if(n.length) await plusRun(n, 'AI 修普通稿', function(p){ return plusRepair('norm', p); });
  if(s.length) await plusRun(s, 'AI 修學霸稿', function(p){ return plusRepair('script', p); });
}
/* ================= 29b 🚀 YOLO：一撳做晒 =================
   William：「撳一粒掣，由頭到尾做晒所有嘢，唔使我判斷；end product 全部下載落嚟，交俾你做大審查。」
   八步：補圖（抄字）→ 認書＋本書筆記（照 AI 估，唔問）→ 計劃 → 普通稿 → 出卡 → 批晒卡 → 學霸稿 → 審查包（.zip）。
   ⚠ 每步都係「做未做嘅」：中途停咗、斷咗，再撳會由未做嗰度接落去。
   ⚠ 樣板閘喺 YOLO 唔理（plusDoCards 睇 PLUS.yolo），但唔會寫全科樣板（plusSample）——YOLO 嘅結果係俾人審，唔應該變成之後其他書嘅標準。
   ⚠ 自動修正一定開（plusAuto 睇 PLUS.yolo）；每版第一次寫嘅稿同機檢留底（t0／chk0）入審查包。 */
const PLUS_YOLO_STEPS = ['補圖（抄字）', '認書＋本書筆記', '出成本書計劃', '寫普通稿', 'AI 評審普通稿', '出卡', '寫學霸稿（即寫即評）', '補評未評嘅稿', '審查包'];
function plusYoloSay(i, s){
  PLUS.yoloStage = '🚀 YOLO 第 ' + (i + 1) + '／' + PLUS_YOLO_STEPS.length + ' 步：' + PLUS_YOLO_STEPS[i] + (s ? '　' + s : '');
  const e = el('bkPlusYolo'); if(e) e.textContent = PLUS.yoloStage;
}
/* 要補圖嘅版：冇筆記；或者有筆記但冇抄到字、又冇 text.md 頂住（白紙唔計）。 */
function plusYoloDescPages(){
  const out = [];
  for(let p = 1; p <= PLUS.n; p++){
    const n = bkDescIn(PLUS.id, p), md = bkNoteBad(PLUS.id, p) ? '' : bkTxtIn(PLUS.id, p);
    if(md.replace(/\s/g, '').length >= BK_EMPTY_CH) continue;
    if(!n || (n.trim().indexOf('【我睇唔清】') !== 0 && !bkNoteText(n))) out.push(p);
  }
  return out;
}
async function plusYolo(resume){
  if(PLUS.busy || PLUS.yolo) return;
  resume = resume === true;
  const q = window.bookAI.quota ? window.bookAI.quota() : {used:0, cap:0};
  const msg = '🚀 YOLO：由頭到尾做晒《' + (PLUS.book.title || '') + '》（' + PLUS.n + ' 版），唔會停低問你。\n\n' +
    '補圖 → 認書（照 AI 估）→ 計劃 → 普通稿 → AI 評審普通稿 → 出卡（L 頁壓軸）→ 學霸稿（即寫即評）→ 補評 → 下載審查包（.zip）。\n' +
    '做過嘅唔會重做；中途撳「⏹ 停」，再撳 YOLO 會接落去。\n' +
    '大約要叫 AI ' + Math.round(PLUS.n * 4.5) + ' 次左右，要一段長時間，部機唔好瞓、唔好閂呢個面板。\n' +
    (q.cap ? '⚠ 你部機每日睇相上限係 ' + q.cap + ' 次（今日用咗 ' + (q.used | 0) + ' 次），YOLO 會改做唔限。\n' : '') +
    '樣板：今次唔理樣板閘，亦唔會存做全科樣板。';
  if(!resume && !confirm(msg)) return;
  if(q.cap && window.bookAI.setCap) window.bookAI.setCap(0);
  PLUS.yolo = true; PLUS.yoloHalt = false;
  const q0 = window.bookAI.quota ? window.bookAI.quota() : {used:0, total:0};
  const log = PLUS.yoloLog = {start:new Date().toISOString(), build:BUILD, plusBuild:PLUS_BUILD, steps:[], waits:[], retry:[], quota0:(q0.used | 0), vis0:(q0.total | 0)};
  PLUS.yoloRuns = (PLUS.yoloRuns || []).concat([log]).slice(-10);
  const saveLog = async function(){ try{ await plusSave('yolo', PLUS.yoloRuns); }catch(e){} };
  let lock = null;
  try{ if(navigator.wakeLock && navigator.wakeLock.request) lock = await navigator.wakeLock.request('screen'); }catch(e){ lock = null; }
  const step = async function(i, fn){
    if(PLUS.yoloHalt) return false;
    const t = Date.now();
    PLUS._stepMsgs = [];
    plusYoloSay(i);
    let err = '';
    try{ await fn(); }catch(e){ err = String((e && e.message) || e); }
    const m = el('bkPlusMsg'), lastM = m ? m.textContent : '';
    const joined = PLUS._stepMsgs.length ? PLUS._stepMsgs.join(' ／ ') : lastM;
    PLUS._stepMsgs = null;
    log.steps.push({step:PLUS_YOLO_STEPS[i], sec:Math.round((Date.now() - t) / 1000), msg:joined, err:err});
    if(PLUS.stop) PLUS.yoloHalt = true;
    await saveLog();
    return !err;
  };
  try{
    await step(0, async function(){
      const ps = plusYoloDescPages();
      if(!ps.length){ plusMsg('補圖：每版都有字，唔使補。'); return; }
      await plusRun(ps, '補圖', async function(p){
        const deg = (BkRot.cache[PLUS.id] || {})[p] | 0;
        await bkDescOne(PLUS.book, p, PLUS.doc, deg, PLUS_LIVE.fn);
      });
      /* 2026-12-17b：補圖失敗自動單線重試一次；仍失敗則用 PDF 原生文字層清洗保底，杜絕 text.md 空白頁洞。 */
      const retryPs = plusYoloDescPages();
      if(retryPs.length && !PLUS.stop && !PLUS.yoloHalt){
        log.retry.push('補圖單線重試第 ' + retryPs.join('、') + ' 版');
        PLUS.oneLane = true;
        try{
          await plusRun(retryPs, '補圖重試', async function(p){
            const deg = (BkRot.cache[PLUS.id] || {})[p] | 0;
            await bkDescOne(PLUS.book, p, PLUS.doc, deg, PLUS_LIVE.fn);
          }, 1);
        }finally{ PLUS.oneLane = false; }
      }
      const stillMiss = plusYoloDescPages();
      if(stillMiss.length && PLUS.doc){
        const fbOk = [];
        for(let i = 0; i < stillMiss.length; i++){
          const mp = stillMiss[i];
          try{
            const rawPdf = String(await plusPdfText(PLUS.doc, mp) || '').replace(/\r/g, '').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
            if(rawPdf.replace(/\s/g, '').length >= 20){
              const fbNote = '【呢版嘅字】\n' + rawPdf + '\n\n【幅圖】\n（補圖重試未成功，以上由 PDF 原生文字層自動保底）';
              const r = BookCloud.ref();
              if(r) await r.child('doc/' + PLUS.id + '/desc/' + mp).set(fbNote);
              const _bd = _BH.getBkDoc();
              if(_bd && _BH.getBkDocId() === PLUS.id){ _bd.desc = _bd.desc || {}; _bd.desc[mp] = fbNote; }
              fbOk.push(mp);
            }
          }catch(_e){}
        }
        if(fbOk.length) log.retry.push('補圖仍失敗改用 PDF 文字保底第 ' + fbOk.join('、') + ' 版');
      }
      PLUS.texts = {};   /* 筆記變咗，讀字嘅快取要清 */
    });
    await step(1, async function(){
      if(!PLUS.pf.ok){
        if(!PLUS.pf.langAsk) await plusDoPlan();   /* 未認書：plusDoPlan 會先認書 */
        if(!PLUS.pf.ai) throw new Error('認唔到書');
        /* 29c：語言唔肯定 → 停低等爹哋揀（面板 YOLO 嗰行有掣），揀完由呢度接落去 */
        if(PLUS.pf.langAsk){ PLUS.yoloHalt = true; PLUS.yoloAsk = true; throw new Error('語言要你揀：' + PLUS.pf.langAsk); }
        PLUS.pf.ok = true; PLUS.pf.yolo = true;
        await plusSave('profile', PLUS.pf);
      }
      if(!PLUS.pf.notes){ await plusNotesRedo(); }
      const rk = PLUS.pf.reader === 'small' ? 'small' : 'big';
      if(!((PLUS.kids || {})[rk] || {}).traits && plusRulesText().trim()) await plusKidsFromRules(true);
      plusMsg('認書：' + PLUS.pf.lang + ' · ' + PLUS.pf.kind + (PLUS.pf.notes ? '；本書筆記 ' + String(PLUS.pf.notes).split('\n').filter(Boolean).length + ' 行' : '；⚠ 冇本書筆記'));
    });
    if(!PLUS.yoloHalt && !PLUS.plan) await step(2, async function(){
      await plusDoPlan();
      if(!PLUS.plan) throw new Error('出唔到計劃（' + ((el('bkPlusMsg') || {}).textContent || '') + '）');
    });
    if(!PLUS.plan){ PLUS.yoloHalt = true; }
    if(!PLUS.yoloHalt && PLUS.pf.kind === 'story' && !PLUS.plan.pairsAt) await step(2, plusPairCheck);
    await step(3, async function(){
      await plusDoNorm(null, false);
      const miss = plusContent().filter(function(p){ return !PLUS.norm[p]; });
      if(miss.length && !PLUS.stop && !PLUS.yoloHalt){ log.retry.push('普通稿第 ' + miss.join('、') + ' 版再試'); await plusDoNorm(miss, false); }
      /* 以前寫低、仲有 FAIL 嘅版（例如自動修正未有之前寫嘅）都修埋 */
      const f = plusFailPages('norm', true);
      if(f.length && !PLUS.stop) await plusRun(f, 'AI 修普通稿', function(p){ return plusRepair('norm', p, 'auto'); });
    });
    await step(4, async function(){
      /* 2026-12-16a：普通稿先評審，確保出卡嘅欄七 avoid 同學霸稿對照嘅係最終乾淨版普通稿。 */
      const n = Object.keys(PLUS.norm).map(Number).filter(function(p){ return PLUS.norm[p] && !PLUS.norm[p].skip && !PLUS.norm[p].rev; }).sort(function(a, b){ return a - b; });
      if(!n.length){ plusMsg('普通稿已經全部評審過。'); return; }
      await plusRun(n, 'AI 評審普通稿', function(p){ return plusReviewOne('norm', p); });
    });
    await step(5, async function(){
      /* 2026-12-16a：非 L 頁先出卡（上限 3 條線）→ 撞名重出 → L 收網頁最後單線出卡，確保總帳齊全。 */
      const isL = function(p){ return plusIsLPage(p); };
      const allTodo = plusContent().filter(function(p){ return !PLUS.cards[p]; });
      const bodyPs = allTodo.filter(function(p){ return !isL(p); });
      const lPs = allTodo.filter(isL);
      if(bodyPs.length) await plusDoCards(bodyPs, false);
      const missBody = plusContent().filter(function(p){ return !isL(p) && !PLUS.cards[p]; });
      if(missBody.length && !PLUS.stop && !PLUS.yoloHalt){ log.retry.push('出卡第 ' + missBody.join('、') + ' 版再試'); await plusDoCards(missBody, false); }
      if(!PLUS.stop && !PLUS.yoloHalt) await plusLiftFix(log);
      const todoL = lPs.filter(function(p){ return !PLUS.cards[p]; });
      if(todoL.length && !PLUS.stop && !PLUS.yoloHalt) await plusDoCards(todoL, false);
      const missL = plusContent().filter(function(p){ return isL(p) && !PLUS.cards[p]; });
      if(missL.length && !PLUS.stop && !PLUS.yoloHalt){ log.retry.push('出卡（收網頁）第 ' + missL.join('、') + ' 版再試'); await plusDoCards(missL, false); }
      /* 保險：將任何殘留 draft 卡一併標為 ok */
      const drafts = Object.keys(PLUS.cards).map(Number).filter(function(p){ return PLUS.cards[p].st !== 'ok'; });
      for(let i = 0; i < drafts.length; i++){
        const k = PLUS.cards[drafts[i]];
        k.st = 'ok'; k.okBy = 'yolo'; k.flags = plusCardFlags(drafts[i]);
        try{ await plusSave('card/' + drafts[i], k); }catch(e){}
      }
    });
    await step(6, async function(){
      const ps = Object.keys(PLUS.cards).map(Number).filter(function(p){ return PLUS.cards[p].st === 'ok' && !PLUS.scripts[p]; });
      if(ps.length) await plusDoScripts(ps, false);
      const miss = Object.keys(PLUS.cards).map(Number).filter(function(p){ return PLUS.cards[p].st === 'ok' && !PLUS.scripts[p]; });
      if(miss.length && !PLUS.stop && !PLUS.yoloHalt){ log.retry.push('學霸稿第 ' + miss.join('、') + ' 版再試'); await plusDoScripts(miss, false); }
      const f = plusFailPages('script', true);
      if(f.length && !PLUS.stop) await plusRun(f, 'AI 修學霸稿', function(p){ return plusRepair('script', p, 'auto'); });
    });
    await step(7, function(){ return plusReviewAll(); });
  }finally{
    try{ if(lock && lock.release) await lock.release(); }catch(e){}
    log.end = new Date().toISOString();
    const q1 = window.bookAI.quota ? window.bookAI.quota() : {used:0, total:0};
    log.quota1 = q1.used | 0;
    log.vis1 = q1.total | 0;
    log.halted = !!PLUS.yoloHalt;
    PLUS.yolo = false;
    await saveLog();
  }
  if(!PLUS.yoloHalt){
    plusYoloSay(8);
    plusBundle();
    const leftRev = Object.keys(PLUS.norm).filter(function(p){ return PLUS.norm[p] && !PLUS.norm[p].skip && !PLUS.norm[p].rev; }).length +
                    Object.keys(PLUS.scripts).filter(function(p){ return PLUS.scripts[p] && !PLUS.scripts[p].skip && !PLUS.scripts[p].rev; }).length;
    PLUS.yoloStage = leftRev
      ? '🚀 YOLO 跑完，但有 ' + leftRev + ' 份稿未做到 AI 評審（睇審查報告「⚠ 要你睇」）；審查包已下載（' + plusYoloFile() + '），再撳 YOLO 可補評。'
      : '🚀 YOLO 做完：審查包已經下載（' + plusYoloFile() + '）。';
  }else if(PLUS.yoloAsk){
    PLUS.yoloAsk = false;
    PLUS.yoloStage = '🚀 YOLO 停咗（認書）：' + PLUS.pf.langAsk + '\n本書要用邊種話讀？撳下面一粒，YOLO 會由呢度接落去。';
  }else{
    PLUS.yoloStage = '🚀 YOLO 停咗（' + ((log.steps[log.steps.length - 1] || {}).step || '') + '）。再撳 YOLO 會接落去；想睇住先，撳「⬇ 審查包」。';
  }
  plusRender();
  try{ kidLog('book', '🧑 爹哋 · 🚀 YOLO《' + (PLUS.book.title || '') + '》\n' + PLUS.yoloStage, {kind:'plus', bid:PLUS.id, by:'dad', yolo:log}); }catch(e){}
}
/* 29d：審查完想用新版由頭再做一次（比較前後）：留低抄字、認書、本書筆記，清走計劃、卡、普通稿、學霸稿，再行 YOLO。 */
async function plusYoloFresh(){
  if(PLUS.busy || PLUS.yolo) return;
  if(!confirm('🚀 YOLO 重做《' + (PLUS.book.title || '') + '》：\n\n留低：抄字（text.md／睇圖筆記）、認書、本書筆記。\n清走：計劃、所有卡、普通稿、學霸稿（雲端都會清）。\n\n舊嘅想留底，先撳「⬇ 審查包」。確定重做？')) return;
  try{ for(const k of ['plan', 'part', 'card', 'norm', 'script']) await plusSave(k, null); }
  catch(e){ plusMsg('⚠ 清唔到：' + cut(String((e && e.message) || e), 80)); return; }
  PLUS.plan = null; PLUS.part = null; PLUS.cards = {}; PLUS.norm = {}; PLUS.scripts = {};
  PLUS.yoloStage = '';
  return plusYolo(true);
}
/* ================= 30e 🧹 清走 Firebase 學霸草稿 =================
   William：「驚佔太多 Firebase 空間。一定要真係檢查咗 GitHub 已經有相關嘅檔案，評估過覺得可以 delete 先好建議；
   我要有權刪晒（卡都得），但唔想 delete 錯有用嘅嘢。」
   做法：撳掣 → 即刻由 GitHub 攞 read.txt、read-plus.txt（唔用雲端副本）→ 逐樣評估 → 建議嘅預先剔、唔建議嘅講原因（照樣剔得）
   → 撳刪除 → confirm → 先自動下載審查包做備份 → 先刪。
   ⚠ 唔郁：睇圖筆記（睇書嗰陣 AI 問答要用）、text.md／read.txt／read-plus.txt 嘅雲端副本（睇書、字幕要用；🔍 檢查會由 GitHub 更新）。 */
async function plusCleanFetch(name){
  try{
    const r = await fetch(bkFolder(PLUS.book.url) + name, {cache:'no-store'});
    if(!r.ok) return {ok:false, why:r.status === 404 ? 'GitHub 冇 ' + name : '攞唔到 ' + name + '（' + r.status + '）'};
    return {ok:true, pages:bkParseRead(await r.text()).pages};
  }catch(e){ return {ok:false, why:'連唔到 GitHub（' + cut(String((e && e.message) || e), 40) + '）'}; }
}
function plusSizeKB(o){ try{ return Math.max(1, Math.round(JSON.stringify(o || {}).length / 1024)); }catch(e){ return 0; } }
async function plusCleanAssess(){
  const rd = await plusCleanFetch('read.txt'), rp = await plusCleanFetch('read-plus.txt');
  const sq = function(s){ return String(s || '').replace(/\s+/g, ' ').trim(); };
  const cover = function(store, gh, file){
    const ps = Object.keys(store || {}).map(Number).filter(function(p){ return store[p]; }).sort(function(a, b){ return a - b; });
    if(!ps.length) return null;
    if(!gh.ok) return {ps:ps, ok:false, why:gh.why + '，唔建議刪'};
    const miss = ps.filter(function(p){ return !gh.pages[p]; });
    const diff = ps.filter(function(p){ return gh.pages[p] && sq(gh.pages[p]) !== sq(store[p].t); });
    if(miss.length) return {ps:ps, ok:false, why:'GitHub 嘅 ' + file + ' 冇第 ' + miss.join('、') + ' 版（可能未上載、或者機檢 FAIL 未入檔），刪咗就冇咗，唔建議'};
    return {ps:ps, ok:true, why:'GitHub 嘅 ' + file + ' 全部 ' + ps.length + ' 版都有' + (diff.length ? '（第 ' + diff.join('、') + ' 版 GitHub 嗰份同雲端唔同，睇書用嘅係 GitHub 嗰份）' : '，內容一樣')};
  };
  const items = [];
  const n = cover(PLUS.norm, rd, 'read.txt'), s = cover(PLUS.scripts, rp, 'read-plus.txt');
  if(n) items.push({k:'norm', label:'普通稿草稿（' + n.ps.length + ' 版，連修改前版本）', kb:plusSizeKB(PLUS.norm), rec:n.ok, why:n.why});
  if(s) items.push({k:'script', label:'學霸稿草稿（' + s.ps.length + ' 版，連修改前版本）', kb:plusSizeKB(PLUS.scripts), rec:s.ok, why:s.why});
  const cp = Object.keys(PLUS.cards).map(Number).filter(function(p){ return PLUS.cards[p] && !((PLUS.cards[p].c || {}).skip); });
  if(Object.keys(PLUS.cards).length){
    const cmiss = rp.ok ? cp.filter(function(p){ return !rp.pages[p]; }) : cp;
    const ok = rp.ok && !cmiss.length;
    items.push({k:'card', label:'學霸卡（' + Object.keys(PLUS.cards).length + ' 張）', kb:plusSizeKB(PLUS.cards), rec:ok,
      why:ok ? 'read-plus.txt 已經有晒佢哋寫出嚟嘅稿；刪咗之後想改學霸稿，要重新出卡'
             : (rp.ok ? '第 ' + cmiss.join('、') + ' 版有卡但 GitHub 冇學霸稿，張卡仲有用，唔建議' : rp.why + '，唔建議刪')});
  }
  const runs = PLUS.yoloRuns || [];
  if(runs.length) items.push({k:'yolo', label:'YOLO 過程紀錄（' + runs.length + ' 次）', kb:plusSizeKB(runs), rec:true, why:'淨係審查報告用，唔影響睇書'});
  if(PLUS.part) items.push({k:'part', label:'計劃做到一半嘅分段', kb:plusSizeKB(PLUS.part), rec:!!PLUS.plan, why:PLUS.plan ? '計劃已經出咗，用唔著' : '計劃未出完，刪咗要由頭出，唔建議'});
  if(PLUS.plan) items.push({k:'plan', label:'成本書計劃', kb:plusSizeKB(PLUS.plan), rec:false, why:'好細；刪咗下次要重出計劃（孖頁、頁型都要再判），唔建議'});
  if(PLUS.pf && PLUS.pf.ok) items.push({k:'profile', label:'認書結果、本書筆記、讀者', kb:plusSizeKB(PLUS.pf), rec:false, why:'好細；刪咗下次要重新認書、重寫本書筆記，唔建議'});
  return {items:items, rd:rd, rp:rp};
}
async function plusCleanOpen(){
  if(PLUS.busy) return;
  PLUS.busy = true; plusRender(); plusMsg('🧹 檢查緊 GitHub 有冇 read.txt、read-plus.txt…');
  let a;
  try{ a = await plusCleanAssess(); } finally { PLUS.busy = false; }
  PLUS.clean = a; plusRender();
  plusMsg(a.items.length ? '🧹 評估完：建議刪嘅已經剔咗；唔建議嘅有寫原因（你照樣剔得）。撳「🗑 刪除剔咗嘅」先會刪。' : '🧹 Firebase 入面冇呢本書嘅學霸草稿。');
}
const PLUS_CLEAN_PATH = {norm:'norm', script:'script', card:'card', yolo:'yolo', part:'part', plan:'plan', profile:'profile'};
async function plusCleanDo(keys){
  if(!keys.length){ plusMsg('冇剔任何嘢。'); return; }
  const lab = (PLUS.clean.items || []).filter(function(x){ return keys.indexOf(x.k) >= 0; }).map(function(x){ return '－' + x.label + (x.rec ? '' : '（唔建議）'); });
  if(!confirm('🧹 喺 Firebase 刪走《' + (PLUS.book.title || '') + '》呢幾樣：\n' + lab.join('\n') + '\n\n刪之前會自動下載一個審查包（.zip）做備份。刪咗冇得喺 app 入面救返。確定？')) return;
  try{ plusBundle(); }catch(e){ plusMsg('⚠ 下載唔到備份，冇刪任何嘢：' + cut(String((e && e.message) || e), 60)); return; }
  for(const k of keys){
    try{ await plusSave(PLUS_CLEAN_PATH[k], null); }catch(e){ plusMsg('⚠ 刪唔到 ' + k + '：' + cut(String((e && e.message) || e), 60)); return; }
    if(k === 'norm') PLUS.norm = {}; else if(k === 'script') PLUS.scripts = {}; else if(k === 'card') PLUS.cards = {};
    else if(k === 'yolo') PLUS.yoloRuns = []; else if(k === 'part') PLUS.part = null; else if(k === 'plan') PLUS.plan = null;
    else if(k === 'profile') PLUS.pf = plusGuess(PLUS.book);
  }
  PLUS.clean = null; plusRender();
  plusMsg('🧹 刪咗：' + lab.join('、') + '。備份（.zip）已經下載咗。');
}
function plusYoloFile(){ return 'YOLO_' + PLUS.id + '_' + fmtDate(new Date()) + '.zip'; }
/* ---- 審查包：一個 zip，入面係所有 end product ＋ 審查報告 ＋ 原始資料 ---- */
function plusFailCount(store, key){
  const c = {};
  Object.keys(store || {}).forEach(function(p){
    ((store[p] || {})[key] || []).forEach(function(x){ const w = x.lv + '：' + String(x.why).replace(/：「.*」$/, ''); c[w] = (c[w] | 0) + 1; });
  });
  return Object.keys(c).sort(function(a, b){ return c[b] - c[a]; }).map(function(k){ return '| ' + k + ' | ' + c[k] + ' |'; });
}
/* 29d：報告頂頭一段「要你睇」——做漏咗、唔入檔、AI 要你裁定、唔聽嘅版，唔使喺逐版表度搵。 */
/* 30b：規則打交 AI 自己揀咗乜（稿尾【規則衝突】、卡 note「規則衝突：」）。想改就寫入面板「📏 規則優先」。 */
function plusConflictMd(){
  const L = [];
  [['cards', '卡'], ['norm', '普通稿'], ['scripts', '學霸稿']].forEach(function(k){
    Object.keys(PLUS[k[0]]).map(Number).sort(function(a, b){ return a - b; }).forEach(function(p){
      const r = PLUS[k[0]][p]; if(r && r.conflict) L.push('- 第 ' + p + ' 版' + k[1] + '：' + String(r.conflict).replace(/\n+/g, '；'));
    });
  });
  return ['', '## 規則衝突（AI 照優先次序自己揀咗；想改，寫入面板「📏 規則優先」）', ''].concat(L.length ? L : ['（冇）']);
}
/* 11-01a：改稿途中每轉犯過乜（疊加記住嗰張清單），大審查睇得出邊樣改極都改唔走、係咪改甲壞乙。 */
function plusMemMd(){
  const L = [];
  [['norm', '普通稿'], ['scripts', '學霸稿']].forEach(function(k){
    Object.keys(PLUS[k[0]]).map(Number).sort(function(a, b){ return a - b; }).forEach(function(p){
      const r = PLUS[k[0]][p]; if(!r || !(r.fixed | 0) || !(r.mem || []).length) return;
      const left = plusFails(r).map(function(x){ return x.why; });
      L.push('- 第 ' + p + ' 版' + k[1] + '（改 ' + (r.fixed | 0) + ' 轉' + (r.back ? '；最後幾轉差咗，用返最好嗰稿' : '') + '）：' +
             r.mem.map(function(s){ return String(s).replace(/\n+/g, ' ').replace(/\|/g, '｜'); }).join('；') + ' → ' + (left.length ? '仲有 FAIL：' + left.join('；') : '✓ 過晒'));
    });
  });
  return L.length ? ['', '## 改稿犯過乜（每轉疊加記住、一齊交返俾 AI）', ''].concat(L) : [];
}
function plusRevCell(p){
  const f = function(r, lab){ if(!r || !r.rev) return ''; const n = (r.rev.issues || []).length; return lab + (n ? (r.rev.fixed ? '改咗 ' : '冇改到 ') + n + ' 處' : '✓'); };
  return [f(PLUS.norm[p], '普通'), f(PLUS.scripts[p], '學霸')].filter(Boolean).join('；') || '—';
}
function plusRevMd(){
  const L = [];
  [['norm', '普通稿'], ['scripts', '學霸稿']].forEach(function(k){
    Object.keys(PLUS[k[0]]).map(Number).sort(function(a, b){ return a - b; }).forEach(function(p){
      const r = PLUS[k[0]][p], v = r && r.rev; if(!v || !(v.issues || []).length) return;
      v.issues.forEach(function(x){ L.push('- 第 ' + p + ' 版' + k[1] + (v.fixed ? '（改咗）' : '（冇改到' + (v.why ? '：' + v.why : '') + '）') + '：「' + x.quote + '」——' + x.why + (x.fix ? ' → ' + x.fix : '')); });
      const g = v.again;
      if(g) (g.issues || []).forEach(function(x){ L.push('- 第 ' + p + ' 版' + k[1] + '第二輪' + (g.fixed ? '（改咗）' : '（冇改到' + (g.why ? '：' + g.why : '') + '）') + '：「' + x.quote + '」——' + x.why + (x.fix ? ' → ' + x.fix : '')); });
    });
  });
  return ['', '## AI 評審捉到乜', ''].concat(L.length ? L : ['（冇；或者未評審）']);
}
function plusLookMd(){
  const pages = ((PLUS.plan && PLUS.plan.pages) || []), content = plusContent(), L = [];
  const fails = function(st){ return Object.keys(st || {}).map(Number).filter(function(p){ return (st[p].chk || []).some(function(x){ return x.lv === 'FAIL'; }); }); };
  const noN = content.filter(function(p){ return !PLUS.norm[p]; });
  const noC = content.filter(function(p){ return !PLUS.cards[p]; });
  const noS = Object.keys(PLUS.cards).map(Number).filter(function(p){ return !(PLUS.cards[p].c || {}).skip && !PLUS.scripts[p]; });
  if(noN.length) L.push('- **冇普通稿：** 第 ' + noN.join('、') + ' 版');
  if(noC.length) L.push('- **冇卡：** 第 ' + noC.join('、') + ' 版（冇卡就冇學霸稿）');
  if(noS.length) L.push('- **有卡冇學霸稿：** 第 ' + noS.join('、') + ' 版');
  const fn = fails(PLUS.norm), fs = fails(PLUS.scripts);
  if(fn.length) L.push('- **普通稿機檢 FAIL（唔入 read.txt）：** 第 ' + fn.join('、') + ' 版');
  if(fs.length) L.push('- **學霸稿機檢 FAIL（唔入 read-plus.txt）：** 第 ' + fs.join('、') + ' 版');
  const nf = function(st){ return Object.keys(st || {}).map(Number).filter(function(p){ const v = st[p] && st[p].rev; return v && (v.issues || []).length && !v.fixed; }); };
  const rn = nf(PLUS.norm), rs = nf(PLUS.scripts);
  if(rn.length || rs.length) L.push('- **AI 評審有意見但冇改到：** ' + (rn.length ? '普通稿第 ' + rn.join('、') + ' 版　' : '') + (rs.length ? '學霸稿第 ' + rs.join('、') + ' 版' : '') + '（睇「AI 評審捉到乜」）');
  const unrev = function(st){ return Object.keys(st || {}).map(Number).filter(function(p){ return st[p] && !st[p].skip && !st[p].rev; }).sort(function(a, b){ return a - b; }); };
  const unN = unrev(PLUS.norm), unS = unrev(PLUS.scripts);
  if(unN.length || unS.length) L.push('- **漏咗未做 AI 評審（可能中途 401／斷網跳過，再撳「AI 評審」或 YOLO 可補跑）：** ' + (unN.length ? '普通稿第 ' + unN.join('、') + ' 版　' : '') + (unS.length ? '學霸稿第 ' + unS.join('、') + ' 版' : ''));
  const fl = Object.keys(PLUS.filtered || {}).map(function(k){ return PLUS.filtered[k]; });
  if(fl.length) L.push('- **AI 平台內容審查擋咗（四個辦法都唔得，要你人手寫）：** ' + fl.map(function(x){ return '第 ' + x.p + ' 版' + x.what; }).join('、'));
  const fk = [];
  [['norm', '普通稿'], ['scripts', '學霸稿'], ['cards', '卡']].forEach(function(k){ Object.keys(PLUS[k[0]] || {}).forEach(function(p){ const r = PLUS[k[0]][p]; if(r && r.filter) fk.push('第 ' + p + ' 版' + k[1] + '（用「' + PLUS_FILTER_STEPS[r.filter] + '」先過）'); }); });
  if(fk.length) L.push('- **內容審查擋過、減少資料先過到（要睇下有冇寫少咗）：** ' + fk.join('、'));
  Object.keys(PLUS.cards).map(Number).sort(function(a, b){ return a - b; }).forEach(function(p){
    const k = PLUS.cards[p], c = k.c || {};
    if(k.mini && !k.miniFilled) L.push('- **第 ' + p + ' 版係精簡卡（未能自動補齊 avoid／deans／升層）：** 建議人手睇一睇或者重出卡');
    if(k.liftInBook) L.push('- **第 ' + p + ' 版升層術語喺書本已經出現過：** ' + k.liftInBook);
    if(k.liftDup) L.push('- **第 ' + p + ' 版升層術語同前面撞咗（重出卡都係撞）：** ' + k.liftDup);
    if(plusNoteAsks(c.note)) L.push('- **第 ' + p + ' 版 AI 要你裁定：** ' + String(c.note).replace(/\n/g, ' ').slice(0, 300));
    if((k.refDrop || []).length) L.push('- **第 ' + p + ' 版卡嘅回指指住自己或者後面（刪咗）：** ' + k.refDrop.join('；'));
    const s = PLUS.scripts[p];
    if(s && s.fix) L.push('- **第 ' + p + ' 版寫稿 AI 提出卡修訂建議：** ' + String(s.fix).replace(/\n/g, ' ').slice(0, 300));
  });
  const a = pages.filter(function(x){ return x.type === 'A' && !content.some(function(p){ return p === (x.p | 0); }); });
  if(a.length) L.push('- **成版唔聽（A）：** ' + a.map(function(x){ return '第 ' + x.p + ' 版' + (x.why ? '（' + x.why + '）' : ''); }).join('；') + '——有教嘢嘅版判錯咗，喺計劃改頁型再撳 YOLO');
  return L.length ? ['## ⚠ 要你睇', ''].concat(L, ['']) : ['## ⚠ 要你睇', '', '（冇）', ''];
}
function plusReportMd(){
  const pf = PLUS.pf || {}, plan = PLUS.plan || {pages:[], units:[]}, log = PLUS.yoloLog || null, c0 = cfg0();
  const L = ['# 《' + (PLUS.book.title || '') + '》審查報告', '',
    '| | |', '|---|---|', '| 匯出時間 | ' + new Date().toISOString() + ' |', '| BUILD | ' + BUILD + '（學霸引擎 ' + PLUS_BUILD + '） |', '| 版數 | ' + PLUS.n + ' |',
    '| 睇相 model | ' + (c0.visionModel || '') + ' |', '| 文字 model | ' + (c0.model || '') + ' |', '| 思考深淺 | ' + (c0.effort || '（預設）') + ' |',
    '| 語言／書種 | ' + (pf.lang || '') + ' · ' + (pf.kind || '') + (pf.ai ? '（AI 估：' + (pf.ai.lang || '') + ' · ' + (pf.ai.kind || '') + '；' + (pf.ai.why || '') + '）' : '') + ' |',
    '| 樣板 | ' + (function(){ const g = plusGateNow(); return g.ok ? (g.builtIn ? '內置科學樣板' : '已拍板（第 ' + ((PLUS.samples[g.key] || {}).page || '') + ' 版）') : '冇（YOLO 唔理樣板閘）'; })() + ' |', ''];
  const runs = (PLUS.yoloRuns || []).length ? PLUS.yoloRuns : (log ? [log] : []);
  runs.forEach(function(lg, k){
    L.push('## YOLO 過程' + (runs.length > 1 ? '（第 ' + (k + 1) + '／' + runs.length + ' 次撳，' + String(lg.start || '').replace('T', ' ').slice(0, 16) + '）' : ''), '',
           '| 步 | 秒 | 結果 |', '|---|---|---|');
    (lg.steps || []).forEach(function(s){ L.push('| ' + s.step + ' | ' + s.sec + ' | ' + String(s.err ? '⚠ ' + s.err : s.msg).replace(/\n/g, ' ／ ').replace(/\|/g, '｜').slice(0, 300) + ' |'); });
    const w = lg.waits || [];
    if((lg.retry || []).length) L.push('', '再試：' + lg.retry.join('；') + '。');
    if((lg.lanes || []).length) L.push('', '線數：' + lg.lanes.join('；') + '。');
    if((lg.sleep || []).length) L.push('', '**部機停咗（螢幕閂咗或者 app 去咗背景；YOLO 要開住 mon、留喺呢個 app）：** ' + lg.sleep.join('；') + '。');
    const vc = (lg.vis1 != null && lg.vis0 != null) ? Math.max(0, (lg.vis1 | 0) - (lg.vis0 | 0)) : Math.max(0, (lg.quota1 | 0) - (lg.quota0 | 0));
    L.push('', '睇相次數：' + vc + ' 次。' + (lg.halted ? '⚠ 中途停咗。' : '') +
           (w.length ? '等額度／斷網 ' + w.length + ' 次，共 ' + Math.round(w.reduce(function(a, x){ return a + (x.sec | 0); }, 0) / 60) + ' 分鐘（最後原因：' + String(w[w.length - 1].why || '').replace(/\|/g, '｜') + '）。' : ''), '');
  });
  L.push.apply(L, plusLookMd());
  L.push('## 本書筆記', '', '```', pf.notes || '（冇）', '```', '');
  L.push('## 計劃', '');
  (plan.units || []).forEach(function(u){ L.push('- ' + u.name + '（第' + u.from + '–' + u.to + '頁）：' + u.core + '　升層主線：' + u.lift + '　收網：第' + u.lpage + '頁'); });
  if((plan.issues || []).length) L.push('', 'OCR／重複頁：' + plan.issues.join('；'));
  L.push('', '## 逐版', '', '| 版 | 頁型 | 字數 | 普通稿 | 卡 | 學霸稿 | AI 評審 |', '|---|---|---|---|---|---|---|');
  const st = function(r){
    if(!r) return '—';
    if(r.skip) return 'skip';
    if(r.lite) return (function(){ const f = (r.chk || []).filter(function(x){ return x.lv === 'FAIL'; }).length; return (f ? 'FAIL ' + f : '✓') + '（太長，淨係睇本版）'; })();
    const f0 = (r.chk0 || r.chk || []).filter(function(x){ return x.lv === 'FAIL'; }).length;
    const f1 = (r.chk || []).filter(function(x){ return x.lv === 'FAIL'; }).length;
    if(!f0 && !f1) return '✓';
    return (r.chk0 ? 'FAIL ' + f0 + '→' + f1 + '（修 ' + (r.fixed | 0) + ' 轉）' : 'FAIL ' + f1);
  };
  (plan.pages || []).forEach(function(x){
    const k = PLUS.cards[x.p];
    const cd = k ? ((k.c && k.c.skip) ? 'skip' : (k.c && k.c.type || '?') + (k.mini ? ' 精簡卡' : '') + (k.fixed ? ' 補欄' : '') + ((k.flags || []).length ? ' 🚩' + k.flags.join('、') : '')) : '—';
    if(x.joinOf){ L.push('| ' + x.p + ' | 併入第 ' + x.joinOf + ' 版（孖頁） | ' + (x.n | 0) + ' | — | — | — | — |'); return; }
    L.push('| ' + x.p + ' | ' + (x.type || '') + (x.join ? '（孖頁：連第 ' + x.join + ' 版）' : '') + (x.by === 'card' ? '（本來 ' + (x.was || '') + '）' : '') + (x.type === 'A' && x.why ? '：' + x.why : '') +
           ' | ' + (x.n | 0) + ' | ' + st(PLUS.norm[x.p]) + ' | ' + cd + ' | ' + st(PLUS.scripts[x.p]) + ' | ' + plusRevCell(x.p) + ' |');
  });
  L.push.apply(L, plusRevMd());
  L.push.apply(L, plusConflictMd());
  L.push.apply(L, plusMemMd());
  L.push('', '## 機檢：第一次寫出嚟（修之前）', '', '### 普通稿', '', '| 問題 | 版數 |', '|---|---|');
  L.push.apply(L, plusFailCount(PLUS.norm, 'chk0').concat(plusFailCount(PLUS.norm, 'chk0').length ? [] : ['| （冇） | 0 |']));
  L.push('', '### 學霸稿', '', '| 問題 | 版數 |', '|---|---|');
  L.push.apply(L, plusFailCount(PLUS.scripts, 'chk0').concat(plusFailCount(PLUS.scripts, 'chk0').length ? [] : ['| （冇） | 0 |']));
  L.push('', '## 機檢：而家（修完）', '', '### 普通稿', '', '| 問題 | 版數 |', '|---|---|');
  L.push.apply(L, plusFailCount(PLUS.norm, 'chk').concat(plusFailCount(PLUS.norm, 'chk').length ? [] : ['| （冇） | 0 |']));
  L.push('', '### 學霸稿', '', '| 問題 | 版數 |', '|---|---|');
  L.push.apply(L, plusFailCount(PLUS.scripts, 'chk').concat(plusFailCount(PLUS.scripts, 'chk').length ? [] : ['| （冇） | 0 |']));
  L.push('', '（逐版全文、第一次寫嘅稿、卡，喺 data.json；read.txt／read-plus.txt 唔包機檢 FAIL 嘅版。）');
  return L.join('\n');
}
function cfg0(){ try{ return JSON.parse(localStorage.getItem('diarycal_ai_cfg_v1')) || {}; }catch(e){ return {}; } }
function plusBundleFiles(){
  const rd = window.bookAI.plus.exportTxt(PLUS.n, PLUS.plan, plusNoFail(PLUS.norm).rec, PLUS.pf.lang);
  const rp = window.bookAI.plus.exportTxt(PLUS.n, PLUS.plan, plusNoFail(PLUS.scripts).rec, PLUS.pf.lang);
  const c0 = cfg0();
  const data = {book:{id:PLUS.id, title:PLUS.book.title || '', url:PLUS.book.url || '', pages:PLUS.n}, build:BUILD, plusBuild:PLUS_BUILD,
    models:{vision:c0.visionModel || '', text:c0.model || '', effort:c0.effort || ''},
    profile:PLUS.pf, plan:PLUS.plan, cards:PLUS.cards, norm:PLUS.norm, scripts:PLUS.scripts, yolo:PLUS.yoloRuns || []};
  return [
    {name:'審查報告.md', text:plusReportMd()},
    {name:'text.md', text:bkTextMd(PLUS.book, PLUS.n).text},
    {name:'read.txt', text:rd.text},
    {name:'read-plus.txt', text:rp.text},
    {name:'卡同稿.md', text:plusCardsMd()},
    {name:'AI睇圖筆記.md', text:bkNotesMd(PLUS.book)},
    {name:'data.json', text:JSON.stringify(data, null, 1)}
  ];
}
function plusBundle(){
  const blob = bkZip(plusBundleFiles());
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = u; a.download = plusYoloFile();
  document.body.appendChild(a); a.click();
  setTimeout(function(){ try{ a.remove(); URL.revokeObjectURL(u); }catch(e){} }, 4000);
  return blob;
}
/* 最細嘅 zip（唔壓縮，store）：一個檔下載晒，唔使瀏覽器問「准唔准下載多個檔」。檔名 UTF-8（flag bit 11）。 */
const BK_CRC = (function(){ const t = []; for(let n = 0; n < 256; n++){ let c = n; for(let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t.push(c >>> 0); } return t; })();
function bkCrc32(u8){ let c = 0xFFFFFFFF; for(let i = 0; i < u8.length; i++) c = BK_CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function bkZipBytes(files){
  const enc = new TextEncoder(), parts = [], cen = [];
  const d = new Date(), dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF,
        dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
  let off = 0;
  const hdr = function(n){ return new DataView(new ArrayBuffer(n)); };
  files.forEach(function(f){
    const name = enc.encode(f.name), body = enc.encode(String(f.text || '')), crc = bkCrc32(body);
    const h = hdr(30);
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, crc, true); h.setUint32(18, body.length, true);
    h.setUint32(22, body.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, body);
    const c = hdr(46);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, dt, true); c.setUint16(14, dd, true); c.setUint32(16, crc, true); c.setUint32(20, body.length, true); c.setUint32(24, body.length, true);
    c.setUint16(28, name.length, true); c.setUint16(30, 0, true); c.setUint16(32, 0, true); c.setUint16(34, 0, true); c.setUint16(36, 0, true);
    c.setUint32(38, 0, true); c.setUint32(42, off, true);
    cen.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + body.length;
  });
  let size = 0; cen.forEach(function(x){ size += x.length; });
  const e = hdr(22);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, size, true); e.setUint32(16, off, true); e.setUint16(20, 0, true);
  const all = parts.concat(cen, [new Uint8Array(e.buffer)]);
  let n = 0; all.forEach(function(x){ n += x.length; });
  const out = new Uint8Array(n); let at = 0;
  all.forEach(function(x){ out.set(x, at); at += x.length; });
  return out;
}
function bkZip(files){ return new Blob([bkZipBytes(files)], {type:'application/zip'}); }
/* 本書筆記：AI 重寫（淨係改筆記，唔郁已確認嘅語言、書種）。 */
async function plusNotesRedo(){
  if(PLUS.busy) return;
  PLUS.busy = true; plusRender();
  try{
    const texts = await plusAllTexts();
    const mid = Math.max(1, Math.floor(PLUS.n / 2)), step = Math.max(5, Math.floor(PLUS.n / 6));
    const pick = texts.filter(function(t){ return t.p <= 4 || t.p === mid || t.p === mid + 1 || (t.p % step === 0); }).slice(0, 12);
    PLUS_LIVE.start('寫本書筆記');
    let g;
    try{ g = await plusPatient(function(){ return window.bookAI.plus.detect({title:PLUS.book.title || '', pages:PLUS.n, texts:pick, onDelta:PLUS_LIVE.fn}); }); }
    finally{ PLUS_LIVE.stop(); }
    if(g && g.notes){ PLUS.pf.notes = String(g.notes).replace(/\\n/g, '\n').slice(0, 1500); await plusSave('profile', PLUS.pf); }
    PLUS.busy = false; plusRender();
    plusMsg(g && g.notes ? '✓ 本書筆記寫咗，撳開睇下啱唔啱。' : '⚠ AI 冇寫到筆記。');
  }catch(e){ PLUS.busy = false; plusRender(); plusMsg('⚠ 寫唔到筆記：' + cut(String((e && e.message) || e), 120)); }
}
/* ⚠ 10-23a：機檢有 FAIL 嘅版唔入檔——第 14 版成段思考過程匯出咗入 read.txt，整 MP3 就會照讀。
   嗰幾版喺份檔度冇（同未寫一樣），訊息分開講：改好或者 ↻ 重寫之後再匯出。 */
function plusNoFail(rec){
  const out = {}, bad = [];
  Object.keys(rec || {}).forEach(function(k){
    if((rec[k].chk || []).some(function(x){ return x.lv === 'FAIL'; })) bad.push(k | 0); else out[k] = rec[k];
  });
  return {rec:out, bad:bad.sort(function(a, b){ return a - b; })};
}
function plusExportRead(){
  const f = plusNoFail(PLUS.norm);
  const r = window.bookAI.plus.exportTxt(PLUS.n, PLUS.plan, f.rec, PLUS.pf.lang);
  bkDownload('read.txt', r.text);
  const miss = r.missing.filter(function(p){ return f.bad.indexOf(p) < 0; });
  plusMsg('⬇ read.txt：' + (PLUS.n - r.missing.length) + ' 版' +
          (miss.length ? '；未寫、份檔入面冇：第 ' + plusRange(miss) + ' 版' : '') +
          (f.bad.length ? '；⚠ 機檢有 FAIL、冇放入份檔：第 ' + f.bad.join('、') + ' 版（改好或者 ↻ 重寫普通稿之後再匯出）' : ''));
  return r;
}
/* ---- 一鍵批卡：冇紅旗嘅草稿卡先准一鍵批；有紅旗嘅要爹哋逐張睇 ---- */
/* 張卡唔齊嘅欄位（自動補同紅旗共用）。 */
function plusCardMissing(c){
  const m = [];
  if(!c || c.skip) return m;
  if(!c.point) m.push('point（欄一 考點）');
  if(!c.answer) m.push('answer（欄二 滿分答案句）');
  if(!(c.traps || []).length) m.push('traps（欄三 陰濕題，最少一條）');
  if(!c.type) m.push('type（頁型）');
  return m;
}
/* 29a：出完卡自動跟進。
   一，頁型以圖為準（block 06）：卡睇圖判嘅頁型同計劃唔同，就改計劃（記低 by:'card'），唔再當紅旗。
   二，欄位空咗：叫睇圖 model 補返嗰幾欄（其餘照抄），一次。 */
async function plusCardAfter(p){
  const k = PLUS.cards[p]; if(!k) return;
  const c = k.c || {};
  /* 29d：Unit 3 第 14 版張卡「回指」第 14 版自己 → 學霸稿機檢 FAIL，修稿改唔到（錯喺卡），修咗四轉，成版唔入 read-plus。 */
  const bad = (c.refs || []).filter(function(r){ return r && (r.page | 0) >= (p | 0); });
  if(bad.length){
    c.refs = (c.refs || []).filter(function(r){ return !(r && (r.page | 0) >= (p | 0)); });
    k.refDrop = bad.map(function(r){ return (r.what || '') + '→第' + (r.page | 0) + '版'; });
    try{ await plusSave('card/' + p, k); }catch(e){}
  }
  /* 29d：Unit 3 第 2 版（目錄）卡判 skip，但普通稿寫咗一段介紹目錄。睇圖嗰個話係功能頁，普通稿都跟。 */
  const nr = PLUS.norm && PLUS.norm[p];
  if(c.skip && nr && !nr.skip){
    PLUS.norm[p] = {t:window.bookAI.plus.skipLine(PLUS.pf.lang), skip:true, chk:[], at:fmtDate(new Date()), was:nr.t, by:'card'};
    try{ await plusSave('norm/' + p, PLUS.norm[p]); }catch(e){}
  }
  const row = ((PLUS.plan && PLUS.plan.pages) || []).filter(function(x){ return (x.p | 0) === (p | 0); })[0];
  if(row && c.type && row.type !== c.type){
    row.was = row.type; row.type = c.type; row.by = 'card';
    try{ await plusSave('plan', PLUS.plan); }catch(e){}
  }
  /* 2026-12-17b：自動清理英文單一高頻功能詞 secret（例如單字母 I、She、Who），由源頭杜絕寫稿死循環。 */
  if(!c.skip && PLUS.pf.lang === 'en' && Array.isArray(c.secret) && c.secret.length){
    const keptSec = [], droppedSec = [];
    c.secret.forEach(function(item){
      const toks = plusSecretTokens([item], 1, 'en', false);
      if(toks.length) keptSec.push(item); else droppedSec.push(item);
    });
    if(droppedSec.length){
      c.secret = keptSec;
      k.secDrop = droppedSec;
      try{ await plusSave('card/' + p, k); }catch(e){}
    }
  }
  /* 2026-12-16a／12-17b：程式直接查全書文字驗證升層術語（中英文均支援）、查 answer 同 secret 有冇撞詞、檢查 traps/answer 撞 avoid 同費曼虛構家人、以及補齊精簡卡漏欄。 */
  const findLiftInBook = async function(cur){
    if(!cur || cur.skip) return 0;
    const key = plusLiftKey(cur.lift && cur.lift.term);
    if(key.length < 2) return 0;
    const isEnKey = plusIsEnToken(key);
    for(let q = 1; q <= PLUS.n; q++){
      const t = await plusText(q);
      const pt = t && t.text ? plusPureText(t.text) : '';
      if(!pt) continue;
      if(isEnKey ? plusSecretHit(pt, key, 'en') : (pt.indexOf(key) >= 0)) return q;
    }
    return 0;
  };
  const extraMiss = async function(cur){
    const m = plusCardMissing(cur);
    if(!cur || cur.skip) return m;
    /* 1. 精簡卡補齊 avoid 同 deans */
    if(k.mini){
      if(plusBase(p) && !(cur.avoid || []).length) m.push('avoid（欄七 普通版已講禁區，唔准空）');
      if(!cur.deans) m.push('deans（欄八 去答案化註記）');
    }
    /* 2. answer 同 secret 嚴禁重疊 */
    const secHit = plusSecretTokens(cur.secret, 1, PLUS.pf.lang, false).filter(function(w){ return plusSecretHit(cur.answer, w, PLUS.pf.lang); });
    if(secHit.length) m.push('answer 與 secret 撞詞（' + secHit.join('、') + '）：必教核心詞唔准入 secret，真正練習答案唔准寫入 answer');
    /* 3. 真・全書文字查證升層術語（收網頁額外擋走「自我評估／自評」呢類假升層） */
    const isWrapNow = plusIsWrapPage(p);
    const liftKeyNow = plusLiftKey(cur.lift && cur.lift.term);
    if(isWrapNow && /^(?:學生)?自我?評估$|^自評$|^self.?assessment$|^checklist$/i.test(liftKeyNow)){
      cur.lift = Object.assign({}, cur.lift || {}, {ocr:'有（自評頁標題自帶詞，唔算新升層）'});
      k.liftInBook = (cur.lift && cur.lift.term) + '（自評頁唔准攞「自我評估」扮升層，須串起本單元已學升層術語）';
      m.push('lift（L 自評頁唔准攞「' + (cur.lift && cur.lift.term) + '」扮升層；請改為全單元升層收網，點名串起【學霸總帳：已學】嘅中學術語）');
    }else if(!isWrapNow){
      const hitP = await findLiftInBook(cur);
      if(hitP){
        cur.lift = Object.assign({}, cur.lift || {}, {ocr:'有（程式查到第' + hitP + '版書本已有）'});
        k.liftInBook = cur.lift.term + '（第 ' + hitP + ' 版書本已有）';
        m.push('lift（書本第 ' + hitP + ' 版已有「' + cur.lift.term + '」，唔算升層；請改做真正高一級初中術語，或者寫「本頁唔加」）');
      }else{
        delete k.liftInBook;
      }
    }
    /* 4. hybrid/work 陰濕題防直接報空橫線答案 */
    if((PLUS.pf.kind === 'hybrid' || PLUS.pf.kind === 'work') && (cur.traps || []).length){
      const blankLeakRe = /(?:第[一二三四五六七八九十]|呢)條橫線.{0,14}(?:填|係)|照書本字眼填|呢條填[^，。]{1,8}。/;
      if(cur.traps.some(function(tr){ return blankLeakRe.test(String((tr && tr.q) || '') + ' ' + String((tr && tr.fix) || '')); })){
        m.push('traps（陰濕題唔准點名「第幾條橫線填某字」直接報書上空橫線答案；請改為詞義辨析或題外例句陷阱）');
      }
    }
    /* 5. traps/answer 同自己 avoid 撞具體例句檢查（3 個連續英文字以上） */
    if((cur.avoid || []).length){
      const bodyStr = String(cur.answer || '') + ' ' + (cur.traps || []).map(function(tr){ return ((tr && tr.q) || '') + ' ' + ((tr && tr.fix) || ''); }).join(' ');
      let avHit = '';
      for(let i = 0; i < cur.avoid.length && !avHit; i++){
        const enPhrases = String(cur.avoid[i] || '').match(/[A-Za-z]+(?: [A-Za-z]+){2,4}/g) || [];
        for(let j = 0; j < enPhrases.length; j++){
          const ph = enPhrases[j].trim();
          if(ph.length >= 12 && !/^(do not|you can|how do|what do|where do|when do|who is|a wrong)/i.test(ph) && plusSecretHit(bodyStr, ph, 'en')){ avHit = ph; break; }
        }
      }
      if(avHit) m.push('traps（同自己寫嘅欄七 avoid 例子「' + avHit + '」直接撞車，請換全新題外例子）');
    }
    /* 6. 費曼實物同前面已批卡撞場景，或作咗屋企檔案冇嘅人（例如婆婆、公公、哥哥、弟弟） */
    const feynTxt = String(((cur.feynman || {}).thing) || '') + ' ' + String(((cur.feynman || {}).plain) || '');
    const rTxt = plusReaderNow();
    const badRel = (PLUS.pf.reader === 'small' ? PLUS_FAMILY_RE_SMALL : PLUS_FAMILY_RE).exec(feynTxt) ||
      (!/婆婆|外婆|奶奶|嫲嫲|grandma/i.test(rTxt) && /婆婆|外婆|奶奶|嫲嫲|\bgrandma\b/i.exec(feynTxt)) ||
      (!/公公|外公|爺爺|grandpa/i.test(rTxt) && /公公|外公|爺爺|\bgrandpa\b/i.exec(feynTxt));
    if(badRel){
      m.push('feynman（出現學生檔案冇嘅屋企人「' + badRel[0] + '」，請改用讀者自己、爹哋、媽咪或日常物件）');
    }else{
      const fHit = plusFeynDupPage(p, cur.feynman && cur.feynman.thing);
      if(fHit) m.push('feynman（實物場景同第 ' + fHit.p + ' 版「' + fHit.phrase + '」撞景，請換一個全新生活物件／場景）');
    }
    return m;
  };
  /* 11-01a：補完仲係有漏就再補一次（話佢知上次仲有漏），最多兩轉；已經補返嘅欄唔會俾第二轉洗走。 */
  let miss = await extraMiss(c);
  for(let round = 1; round <= 2 && miss.length; round++){
    const ctx = await plusCtx(p, true);
    const cur = k.c || c;
    ctx.card = cur; ctx.missing = miss; ctx.again = round > 1;
    const raw = await window.bookAI.plus.cardFix(ctx);
    const c2 = window.bookAI.plus.norm(raw);
    const keep = Object.assign({}, cur);
    const needStr = miss.join(' ');
    if(!keep.point) keep.point = c2.point;
    if(!keep.answer || /answer 與 secret 撞詞/.test(needStr)) keep.answer = c2.answer || keep.answer;
    if(/answer 與 secret 撞詞/.test(needStr)) keep.secret = c2.secret;
    if(!(keep.traps || []).length || /traps（/.test(needStr)) keep.traps = (c2.traps && c2.traps.length) ? c2.traps : keep.traps;
    if(!keep.type) keep.type = c2.type;
    if(!(keep.avoid || []).length && (c2.avoid || []).length) keep.avoid = c2.avoid;
    if(!keep.deans && c2.deans) keep.deans = c2.deans;
    if(/lift（/.test(needStr) && c2.lift && c2.lift.term){ keep.lift = c2.lift; if(c2.feynman && c2.feynman.thing) keep.feynman = c2.feynman; }
    if(/feynman（/.test(needStr) && c2.feynman && c2.feynman.thing){ keep.feynman = c2.feynman; }
    k.c = keep; k.fixed = (k.fixed | 0) + 1;
    await plusSave('card/' + p, k);
    miss = await extraMiss(keep);
  }
  if(k.mini){
    const cur2 = k.c || {};
    k.miniFilled = (!plusBase(p) || (cur2.avoid || []).length > 0) && !!cur2.deans;
    try{ await plusSave('card/' + p, k); }catch(e){}
  }
}
/* 29d：Unit 3 二十一張卡張張都有 note（AI 好鍾意解釋自己），張張紅旗＝冇紅旗。淨係 note 真係要爹哋決定先插旗。 */
const PLUS_ASK_RE = /請爹哋|爹哋(裁定|決定|揀|定奪|確認|留意|知)|裁定|請留意|請確認|唔肯定|拿唔定|未能確定|可能有錯|睇唔清|要你(知|決定|揀)/;
const PLUS_ASK_HARD_RE = /請爹哋|爹哋(裁定|決定|揀|定奪|確認|留意|知)|裁定|請留意|請確認|唔肯定|拿唔定|未能確定|可能有錯|要你(知|決定|揀)/;
const PLUS_SELF_HANDLED_RE = /稿唔會講|唔會講佢內容|略過|唔估|不影響/;
function plusNoteAsks(n){
  const s = String(n || '');
  if(!s || !PLUS_ASK_RE.test(s)) return false;
  if(!PLUS_ASK_HARD_RE.test(s) && PLUS_SELF_HANDLED_RE.test(s)) return false;
  return true;
}
function plusCardFlags(p){
  const k = PLUS.cards[p]; if(!k) return [];
  const c = k.c || {}, out = [];
  if(c.skip) return out;
  if(!c.point || !c.answer) out.push('考點或者滿分答案句空');
  if(!(c.traps || []).length) out.push('冇陰濕題');
  if(!c.type) out.push('冇頁型');
  if(plusNoteAsks(c.note)) out.push('AI 要你裁定');
  return out;
}
async function plusApproveClean(){
  const ps = Object.keys(PLUS.cards).map(Number).filter(function(p){ return PLUS.cards[p].st !== 'ok' && !plusCardFlags(p).length; })
                   .sort(function(a, b){ return a - b; });
  for(let i = 0; i < ps.length; i++){
    const k = PLUS.cards[ps[i]];
    k.st = 'ok'; k.okBy = 'bulk';
    try{ await plusSave('card/' + ps[i], k); }catch(e){}
  }
  plusRender();
  plusMsg('✓ 批咗 ' + ps.length + ' 張冇紅旗嘅卡' + (ps.length ? '（第 ' + plusRange(ps) + ' 版）' : '') + '。有紅旗嘅仲要你逐張睇。');
  return ps;
}
/* ---- 下一步：由而家個狀態講爹哋應該撳邊粒 ---- */
function plusNext(){
  const n = PLUS.n;
  let have = 0;
  for(let p = 1; p <= n; p++) if(bkNoteText(bkDescIn(PLUS.id, p)) || (!bkNoteBad(PLUS.id, p) && bkTxtIn(PLUS.id, p))) have++;
  if(have < Math.ceil(n * 0.8)) return '先喺上面「🖼 補圖」補晒成本書（而家 ' + have + '／' + n + ' 版有字）；有 text.md 嘅書唔使。補完撳「⬇ text.md」上載。';
  if(!PLUS.pf.ok) return PLUS.pf.ai ? '確認 AI 認書啱唔啱：撳「✓ 啱，出計劃」，或者改上面兩格再撳 ①。' : '撳「① 認書＋出成本書計劃」。';
  if(!PLUS.plan) return '撳「① 出成本書計劃」。';
  const content = plusContent();
  const _bd = _BH.getBkDoc(), _bid = _BH.getBkDocId();
  const noNorm = content.filter(function(p){ return !PLUS.norm[p] && !(_bd && _bid === PLUS.id && _bd.sub && _bd.sub[p]); });
  if(noNorm.length) return '撳「📝 寫普通稿」（仲有 ' + noNorm.length + ' 版）。寫完撳「⬇ read.txt」。';
  const g = plusGateNow();
  if(!g.ok){
    const s = PLUS.plan.sample | 0;
    const k = PLUS.cards[s];
    if(!s) return '揀一版內容頁做樣板，喺下面格度打版數，撳「② 出卡」。';
    if(!k) return '撳「② 出樣板版（第 ' + s + ' 版）」。';
    if(k.st !== 'ok') return '撳開第 ' + s + ' 版張卡審：啱就撳「✓ 批准呢張卡」。';
    if(!PLUS.scripts[s]) return '撳開第 ' + s + ' 版，撳「✍ 寫稿」。';
    return '睇第 ' + s + ' 版份稿：啱就撳「⭐ 拍板做樣板」。之後成科通用。';
  }
  const noCard = content.filter(function(p){ return !PLUS.cards[p]; });
  if(noCard.length) return '撳「② 出晒成本書嘅卡」（仲有 ' + noCard.length + ' 版）。';
  const clean = Object.keys(PLUS.cards).map(Number).filter(function(p){ return PLUS.cards[p].st !== 'ok' && !plusCardFlags(p).length; });
  if(clean.length) return '撳「✓ 批晒冇紅旗嘅卡」（' + clean.length + ' 張）。';
  const flag = Object.keys(PLUS.cards).map(Number).filter(function(p){ return PLUS.cards[p].st !== 'ok'; }).sort(function(a, b){ return a - b; });
  if(flag.length) return '有 ' + flag.length + ' 張卡有 🚩，逐張撳開睇：第 ' + plusRange(flag) + ' 版。';
  const noScript = content.filter(function(p){ return PLUS.cards[p] && PLUS.cards[p].st === 'ok' && !PLUS.scripts[p]; });
  if(noScript.length) return '撳「③ 寫晒已批嘅稿」（仲有 ' + noScript.length + ' 版）。';
  const fail = Object.keys(PLUS.scripts).map(Number).filter(function(p){ return (PLUS.scripts[p].chk || []).some(function(x){ return x.lv === 'FAIL'; }); });
  if(fail.length) return '機檢有 FAIL：第 ' + plusRange(fail.sort(function(a, b){ return a - b; })) + ' 版，撳開改稿或者重寫。';
  return '齊晒。撳「⬇ read.txt」同「⬇ read-plus.txt」，上載去本書個資料夾，再整 MP3。';
}
/* 11-02a：幾條線一齊出卡，同時做緊嘅版睇唔到對方總帳 → 升層術語撞名（音樂一上：音色三次、圓舞曲四次、力度記號四次）。
   出晒卡之後搵撞名（淨係中文部分比，包含都算；收網頁 L 准重提），一條線逐版重出。 */
function plusLiftKey(t){
  t = String(t || '');
  if(/本頁[唔不]加|不適用/.test(t)) return '';
  const stripped = t.replace(/（[^）]*）|\([^)]*\)/g, '').trim();
  const zh = stripped.replace(/[^一-鿿]/g, '');
  if(zh.length >= 2) return zh;
  const en = stripped.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
  return en.length >= 3 ? en : '';
}
/* 2026-12-16d：檢查本頁費曼實物有冇同前面已批卡撞場景（抽連續 4 字以上中文片語比對，避開常見語助）。 */
function plusFeynDupPage(p, thing){
  const s = String(thing || '').replace(/[^\u4e00-\u9fff]/g, '');
  if(s.length < 4 || /本頁[唔不]加|不適用/.test(s)) return null;
  const stop = /小朋友|同學仔|點樣做|唔可以|應該點|自己嘅|返屋企/;
  const prev = Object.keys(PLUS.cards || {}).map(Number).filter(function(q){ return q < (p | 0) && PLUS.cards[q] && PLUS.cards[q].st === 'ok' && PLUS.cards[q].c && !PLUS.cards[q].c.skip; }).sort(function(a, b){ return a - b; });
  for(let i = 0; i < prev.length; i++){
    const q = prev[i], o = String(((PLUS.cards[q].c.feynman || {}).thing) || '').replace(/[^\u4e00-\u9fff]/g, '');
    if(o.length < 4) continue;
    for(let j = 0; j <= s.length - 4; j++){
      const sub = s.slice(j, j + 4);
      if(stop.test(sub)) continue;
      if(o.indexOf(sub) >= 0) return {p:q, phrase:sub};
    }
  }
  return null;
}
function plusLiftDups(){
  const seen = [], out = [];
  Object.keys(PLUS.cards).map(Number).sort(function(a, b){ return a - b; }).forEach(function(p){
    const c = (PLUS.cards[p] || {}).c;
    if(!c || c.skip || plusIsWrapPage(p)) return;
    const key = plusLiftKey(c.lift && c.lift.term); if(key.length < 2) return;
    const hit = seen.filter(function(s){ return s.key === key || s.key.indexOf(key) >= 0 || key.indexOf(s.key) >= 0; })[0];
    if(hit) out.push({p:p, term:c.lift.term, with:hit.p}); else seen.push({p:p, key:key});
  });
  return out;
}
/* 撞名嘅版（未寫學霸稿先）一條線逐版重出；重出都係撞就標 liftDup，報告「要你睇」列出。 */
async function plusLiftFix(log){
  const dup = plusLiftDups().filter(function(x){ return !PLUS.scripts[x.p]; });
  if(!dup.length) return [];
  if(log) log.retry.push('升層撞名第 ' + dup.map(function(x){ return x.p; }).join('、') + ' 版重出卡（一條線）');
  PLUS.oneLane = true;
  try{ await plusDoCards(dup.map(function(x){ return x.p; }), true); }finally{ PLUS.oneLane = false; }
  const redo = dup.map(function(x){ return x.p; }), still = plusLiftDups().filter(function(x){ return redo.indexOf(x.p) >= 0; });
  for(const x of still){ const k = PLUS.cards[x.p]; if(k && !k.liftDup){ k.liftDup = x.term + '（第 ' + x.with + ' 版出過）'; try{ await plusSave('card/' + x.p, k); }catch(e){} } }
  /* 2026-12-16d：併發出卡後補查費曼實物撞景，一條線叫 plusCardAfter 換景。 */
  const fDups = Object.keys(PLUS.cards || {}).map(Number).sort(function(a, b){ return a - b; }).filter(function(p){
    const k = PLUS.cards[p]; return k && k.c && !k.c.skip && !PLUS.scripts[p] && !!plusFeynDupPage(p, k.c.feynman && k.c.feynman.thing);
  });
  if(fDups.length && !PLUS.stop){
    if(log) log.retry.push('費曼實物撞景第 ' + fDups.join('、') + ' 版換景');
    PLUS.oneLane = true;
    try{ await plusRun(fDups, '換費曼實物', plusCardAfter, 1); }finally{ PLUS.oneLane = false; }
  }
  return dup;
}
function plusIsWrapPage(p){
  const plan = PLUS.plan || {}, units = plan.units || [];
  if(units.some(function(u){ return (u.lpage | 0) === (p | 0); })) return true;
  const row = (plan.pages || []).filter(function(x){ return (x.p | 0) === (p | 0); })[0];
  return !!(row && row.type === 'L' && !row.subL && !units.some(function(u){ return (u.from | 0) <= (p | 0) && (u.to | 0) >= (p | 0) && (u.lpage | 0) > 0; }));
}
function plusIsLPage(p){
  return plusIsWrapPage(p);
}
async function plusDoCards(list, force){
  const g = plusGateNow();
  let gw = '';
  if(!force) list = list.filter(function(p){ return !PLUS.cards[p]; });
  if(!g.ok && !list.length && PLUS.plan && PLUS.plan.sample) list = [PLUS.plan.sample | 0];
  if(!g.ok && list.length > 1 && !PLUS.yolo){ list = list.slice(0, 1); gw = g.why; }
  const runOne = async function(p){
    const sa = await plusSafeAsk(p, '卡', await plusCtx(p, true), function(c){ return window.bookAI.plus.card(c); });
    const cx = sa.ctx, raw = sa.r;
    const c = window.bookAI.plus.norm(raw);
    /* 29d：YOLO 出一張批一張。以前出晒先批，出卡嗰陣總帳（已批嘅卡）永遠係空：Unit 3 proper noun 升咗五次、object pronoun 六次，回指頁碼靠估。 */
    const rec = PLUS.yolo ? {c:c, st:'ok', okBy:'yolo', by:'ai', at:fmtDate(new Date())} : {c:c, st:'draft', by:'ai', at:fmtDate(new Date())};
    if(raw && raw._mini) rec.mini = true;
    if(sa.level) rec.filter = sa.level;
    await plusAfterAsk(p, cx, raw, rec);
    if(c.note && /規則衝突/.test(c.note)) rec.conflict = String(c.note).slice(0, 600);
    await plusSave('card/' + p, rec);
    PLUS.cards[p] = rec;
    if(plusAuto()) await plusCardAfter(p);
    if(PLUS.yolo){ rec.flags = plusCardFlags(p); try{ await plusSave('card/' + p, rec); }catch(e){} }
  };
  /* 2026-12-16a：出卡依賴總帳，併發上限收窄到 3 條線；L 收網頁最後單線出卡，確保見到全單元總帳。 */
  const bodyPs = list.filter(function(p){ return !plusIsLPage(p); });
  const lPs = list.filter(plusIsLPage);
  if(bodyPs.length) await plusRun(bodyPs, force ? '重出卡' : '出卡', runOne, 3);
  if(lPs.length && !PLUS.stop) await plusRun(lPs, force ? '重出卡（收網頁）' : '出卡（收網頁）', runOne, 1);
  if(gw){ const m = el('bkPlusMsg'); if(m) m.textContent += '\n' + gw; }
}
async function plusDoScripts(list, force){
  list = list.filter(function(p){ return PLUS.cards[p] && PLUS.cards[p].st === 'ok' && (force || !PLUS.scripts[p]); });
  if(!list.length){ plusMsg('冇可以寫嘅版：要先 ✓ 批准張卡。'); return; }
  await plusRun(list, force ? '重寫稿' : '寫稿', async function(p){
    const rec = await plusScriptOne(p);
    if(plusAuto() && !rec.skip) await plusRepair('script', p, PLUS.yolo ? 'auto' : false);
    /* 11-07a：YOLO 寫完即評——第 ⑧ 步淨係評未評過嘅。 */
    if(PLUS.yolo && !rec.skip && !PLUS.stop) await plusReviewOne('script', p);
  });
}
async function plusScriptOne(p){
  const card = PLUS.cards[p].c;
  let r;
  /* 功能頁唔使燒一次 call：block 05 規定淨係一句 skip 句。 */
  let ctx = null;
  if(card.skip) r = {t:window.bookAI.plus.skipLine(PLUS.pf.lang), fix:''};
  else{
    ctx = await plusCtx(p, true);
    ctx.card = card;
    const old = PLUS.scripts[p];
    ctx.mem = (old && old.mem) || null; ctx.memBook = plusBookMem('script', p); ctx.sibNote = plusSibNote('script', p);
    const sa = await plusSafeAsk(p, '學霸稿', ctx, function(c){ return window.bookAI.plus.script(c); });
    r = sa.r; if(sa.level) r._filter = sa.level; ctx = sa.ctx;
  }
  const rec = {t:card.skip ? r.t : window.bookAI.plus.tidy(r.t, PLUS.pf.lang), fix:r.fix || '', at:fmtDate(new Date())};
  if(ctx && ctx.mem) rec.mem = ctx.mem.slice();
  if(r._filter) rec.filter = r._filter;
  if(ctx) await plusAfterAsk(p, ctx, r, rec);
  if(card.skip) rec.skip = true;
  PLUS.scripts[p] = rec;
  rec.chk = plusCheckNow(p);
  await plusSave('script/' + p, rec);
  return rec;
}
function plusExportTxt(){
  const f = plusNoFail(PLUS.scripts);
  const r = window.bookAI.plus.exportTxt(PLUS.n, PLUS.plan, f.rec, PLUS.pf.lang);
  bkDownload('read-plus.txt', r.text);
  const miss = r.missing.filter(function(p){ return f.bad.indexOf(p) < 0; });
  plusMsg('⬇ read-plus.txt：' + (PLUS.n - r.missing.length) + ' 版' +
          (miss.length ? '；未寫稿、份檔入面冇：第 ' + plusRange(miss) + ' 版' : '') +
          (f.bad.length ? '；⚠ 機檢有 FAIL、冇放入份檔：第 ' + f.bad.join('、') + ' 版（改好或者 ↻ 重寫之後再匯出）' : ''));
  return r;
}
/* [1,2,3,5] → 「1–3、5」 */
function plusRange(a){
  const out = [];
  for(let i = 0; i < a.length; i++){
    let j = i; while(j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
    out.push(j > i ? a[i] + '–' + a[j] : String(a[i])); i = j;
  }
  return out.join('、');
}
function plusCardsMd(){
  const L = ['# 《' + (PLUS.book.title || '') + '》學霸稿：考點卡同稿', '', '| | |', '|---|---|',
             '| 匯出時間 | ' + fmtDate(new Date()) + ' |', '| BUILD | ' + BUILD + '（學霸引擎 ' + PLUS_BUILD + '） |', ''];
  if(PLUS.plan){
    L.push('## 計劃', '');
    (PLUS.plan.units || []).forEach(function(u){
      L.push('- ' + u.name + '（第' + u.from + '–' + u.to + '頁）：' + u.core + '　升層主線：' + u.lift + '　收網：第' + u.lpage + '頁'); });
    L.push('');
  }
  Object.keys(PLUS.cards).map(Number).sort(function(a, b){ return a - b; }).forEach(function(p){
    const k = PLUS.cards[p], c = k.c || {}, s = PLUS.scripts[p];
    L.push('## 第 ' + p + ' 頁（' + (c.type || '?') + '）' + (k.st === 'ok' ? '　✓ 已批' : '　待審') + (k.by === 'dad' ? '　爹哋改過' : ''), '');
    const f = plusCardToForm(c);
    PLUS_FORM.forEach(function(x){ if(String(f[x[0]] || '').trim()) L.push('**' + x[1] + '**', '', String(f[x[0]]), ''); });
    if(s){
      L.push('**稿**', '', '```', s.t, '```', '');
      (s.chk || []).forEach(function(x){ L.push('- ' + x.lv + '：' + x.why); });
      if(s.fix) L.push('- 卡修訂建議：' + s.fix);
      L.push('');
    }
  });
  return L.join('\n');
}
async function bkPlusOpen(b){
  const box = el('bkPlusBox'); if(!box) return;
  box.innerHTML = '<p class="subnote">載入緊…</p>';
  PLUS.id = b.id; PLUS.book = b; PLUS.texts = {}; PLUS.cards = {}; PLUS.scripts = {}; PLUS.plan = null; PLUS.samples = {}; PLUS.clean = null;
  admState('plus').open = 0;
  await bkDocLoad(b.id, true);
  try{ PLUS.doc = await bkOpenDoc(bkPdfUrl(b)); }catch(e){
    box.innerHTML = ''; const w = document.createElement('p'); w.className = 'bkNote bad';
    w.textContent = '⚠ 開唔到本書：' + cut(String((e && e.message) || e), 80); box.appendChild(w); return;
  }
  PLUS.n = PLUS.doc.numPages || b.pages || 0;
  await BkRot.load(b.id);
  const r = BookCloud.ref();
  let v = {}, sm = {};
  if(r){
    try{ v = (await r.child('plus/' + b.id).once('value')).val() || {}; }catch(e){}
    try{ sm = (await r.child('plusSample').once('value')).val() || {}; }catch(e){}
    try{ PLUS.prefs = (await r.child('plusPrefs').once('value')).val() || ''; }catch(e){ PLUS.prefs = ''; }
    try{ PLUS.kids = Object.assign({}, PLUS_KIDS_DEF_APP, (await r.child('plusKids').once('value')).val() || {}); }catch(e){ PLUS.kids = {}; }
  }
  PLUS.pf = Object.assign(plusGuess(b), v.profile || {});
  /* 27a 存過嘅 profile 係爹哋揀過嘅兩格：當確認咗。新書要先認書（28a）。 */
  if(v.profile && PLUS.pf.ok === undefined) PLUS.pf.ok = true;
  PLUS.plan = v.plan || null;
  PLUS.part = PLUS.plan ? null : plusPartLoad(v.part, PLUS.n);
  PLUS.yoloRuns = Array.isArray(v.yolo) ? v.yolo.filter(Boolean) : (v.yolo ? Object.keys(v.yolo).map(function(k){ return v.yolo[k]; }) : []);
  const obj = function(o){ const out = {}; Object.keys(o || {}).forEach(function(k){ if(o[k]) out[k | 0] = o[k]; }); return out; };
  PLUS.cards = obj(v.card); PLUS.scripts = obj(v.script); PLUS.norm = obj(v.norm); PLUS.samples = sm || {};
  /* 29a：舊計劃（10-29 之前出嘅）冇記每版字數——判咗 A 嘅版補返，有字嘅 A 版先會攞去睇圖確認。淨係讀本機有嘅字，唔使 AI。 */
  if(PLUS.plan && PLUS.plan.pages){
    for(let i = 0; i < PLUS.plan.pages.length; i++){
      const x = PLUS.plan.pages[i];
      if(x && x.type === 'A' && x.n === undefined){
        try{ x.n = plusPureText((await plusText(x.p | 0)).text || '').replace(/\s/g, '').length; }catch(e){}
      }
    }
  }
  plusRender();
}
function plusRender(){
  const box = el('bkPlusBox'); if(!box || !PLUS.book) return;
  box.innerHTML = '';
  const b = PLUS.book, pf = PLUS.pf, AS = admState('plus');
  const line = function(){ const d = document.createElement('div'); d.className = 'bkLine'; box.appendChild(d); return d; };
  const btn = function(host, lab, fn, cls){ const x = document.createElement('button'); x.type = 'button';
    x.className = 'btn' + (cls ? ' ' + cls : ''); x.textContent = lab; x.onclick = fn; x.disabled = PLUS.busy; host.appendChild(x); return x; };
  const note = function(s, cls){ const p = document.createElement('p'); p.className = cls || 'subnote'; p.textContent = s; box.appendChild(p); return p; };
  /* 29b 🚀 YOLO：一撳做晒 ＋ 審查包 */
  const ly = line();
  const yb = btn(ly, PLUS.yolo ? '🚀 YOLO 做緊…' : '🚀 YOLO：一撳做晒', plusYolo, 'primary');
  yb.disabled = PLUS.busy || !!PLUS.yolo;
  yb.title = '補圖 → 認書 → 計劃 → 普通稿 → 出卡 → 批晒卡 → 學霸稿 → 下載審查包；唔使你判斷';
  if(PLUS.yolo){ const ys = btn(ly, '⏹ 停 YOLO', function(){ PLUS.stop = true; PLUS.yoloHalt = true; ys.disabled = true; }); ys.disabled = false; }
  if(PLUS.plan || Object.keys(PLUS.cards).length) btn(ly, '↻ YOLO 重做（留低抄字）', plusYoloFresh).disabled = PLUS.busy || !!PLUS.yolo;
  btn(ly, '⬇ 審查包（.zip）', plusBundle).disabled = PLUS.busy || !!PLUS.yolo;
  btn(ly, '🧹 清走 Firebase 學霸草稿', plusCleanOpen).disabled = PLUS.busy || !!PLUS.yolo;
  if(PLUS.clean && PLUS.clean.items.length){
    const cb = document.createElement('div'); cb.className = 'bkNote plusClean'; box.appendChild(cb);
    const h = document.createElement('b'); h.textContent = '🧹 呢本書喺 Firebase 嘅學霸草稿（已經同 GitHub 對過）'; cb.appendChild(h);
    const boxes = [];
    PLUS.clean.items.forEach(function(x){
      const row = document.createElement('label'); row.style.display = 'block';
      const c = document.createElement('input'); c.type = 'checkbox'; c.checked = !!x.rec; c.value = x.k; boxes.push(c);
      row.appendChild(c);
      row.appendChild(document.createTextNode(' ' + (x.rec ? '✅ 建議刪：' : '⚠ 唔建議：') + x.label + '（約 ' + x.kb + ' KB）— ' + x.why));
      cb.appendChild(row);
    });
    const cl = document.createElement('div'); cl.className = 'bkLine'; cb.appendChild(cl);
    btn(cl, '🗑 刪除剔咗嘅（會先下載備份）', function(){ return plusCleanDo(boxes.filter(function(c){ return c.checked; }).map(function(c){ return c.value; })); }, 'danger');
    btn(cl, '取消', function(){ PLUS.clean = null; plusRender(); });
  }
  const yl = document.createElement('p'); yl.id = 'bkPlusYolo'; yl.className = 'bkNote'; yl.textContent = PLUS.yoloStage || ''; box.appendChild(yl);
  yl.style.whiteSpace = 'pre-line';
  if(pf.langAsk && !pf.ok && !PLUS.yolo){
    if(!PLUS.yoloStage) yl.textContent = '⚠ ' + pf.langAsk;
    const la = line(), fromYolo = /停咗（認書）/.test(PLUS.yoloStage || '');
    PLUS_LANGS.forEach(function(x){
      btn(la, '用' + x[1] + '讀' + (x[0] === pf.lang ? '（AI 估）' : '') + (fromYolo ? '，繼續 YOLO' : '，出計劃'), async function(){
        PLUS.pf.lang = x[0];
        if(!fromYolo) return plusConfirmPf();
        PLUS.pf.ok = true; PLUS.pf.langAsk = ''; PLUS.pf.yolo = true;
        try{ await plusSave('profile', PLUS.pf); }catch(e){}
        PLUS.yoloStage = '';
        return plusYolo(true);
      });
    });
  }
  /* 書本檔案：科目跟書架；語言、書種 app 估，爹哋改得 */
  const l1 = line();
  const t = document.createElement('b'); t.textContent = '《' + (b.title || '') + '》' + PLUS.n + ' 版 · ' + pf.subjName + '　'; l1.appendChild(t);
  [['lang', PLUS_LANGS], ['kind', PLUS_KINDS]].forEach(function(o){
    const s = document.createElement('select'); s.className = 'plusSel'; s.dataset.k = o[0];
    o[1].forEach(function(x){ const op = document.createElement('option'); op.value = x[0]; op.textContent = x[1];
      if(pf[o[0]] === x[0]) op.selected = true; s.appendChild(op); });
    s.onchange = async function(){ pf[o[0]] = s.value; pf.ok = true; try{ await plusSave('profile', pf); }catch(e){} plusRender(); };
    l1.appendChild(s);
  });
  /* 28a 認書：AI 估完要爹哋確認（改咗上面兩格都當確認） */
  if(!pf.ok && pf.ai){
    const la = line();
    const tx = document.createElement('span'); tx.className = 'bkNote';
    const nm = function(list, k){ const x = list.filter(function(y){ return y[0] === k; })[0]; return x ? x[1] : (k || '?'); };
    tx.textContent = '🤖 AI 認書：' + nm(PLUS_LANGS, pf.ai.lang) + ' · ' + nm(PLUS_KINDS, pf.ai.kind) +
      (pf.ai.subj && pf.ai.subj !== pf.subj ? ' · 似' + bkSubjOf(pf.ai.subj).name + '科（書架寫住' + pf.subjName + '）' : '') +
      (pf.ai.why ? '（' + pf.ai.why + '）' : '') + '　';
    la.appendChild(tx);
    btn(la, '✓ 啱，出計劃', plusConfirmPf);
  }
  note('▶ 下一步：' + plusNext(), 'bkNote plusNext');
  /* 29a 📒 本書筆記：認書嗰陣 AI 寫，之後每一版出卡、寫稿都帶住；爹哋改得。 */
  if(pf.ok || pf.ai){
    const nd = document.createElement('details'); nd.className = 'plusNotes';
    const ns = document.createElement('summary');
    ns.textContent = '📒 本書筆記' + (pf.notes ? '（' + String(pf.notes).split('\n').filter(Boolean).length + ' 行，出卡寫稿都會帶住）' : '（未有）') + '　撳開睇／改';
    nd.appendChild(ns);
    const nt = document.createElement('textarea'); nt.className = 'plusTa'; nt.rows = 6; nt.value = pf.notes || '';
    nt.placeholder = '例：每張工作紙頂有 Learning Outcome；第 5 版係默書字表；家長簽名欄唔使讀';
    nt.onchange = async function(){ pf.notes = nt.value.trim(); try{ await plusSave('profile', pf); }catch(e){} };
    nd.appendChild(nt);
    const nl = document.createElement('div'); nl.className = 'bkLine'; nd.appendChild(nl);
    btn(nl, pf.notes ? '🤖 AI 重寫本書筆記' : '🤖 AI 寫本書筆記', plusNotesRedo);
    box.appendChild(nd);
  }
  /* 30c 👧 讀者：每本書揀（預設家姐）；兩姊妹出世年月全部書共用（雲端 plusKids），年齡、年級每次按今日計。 */
  {
    const kd = document.createElement('details'); kd.className = 'plusKids';
    const ks = document.createElement('summary');
    ks.textContent = '👧 讀者：' + (pf.reader === 'small' ? '妹妹' : '家姐') + '　撳開改';
    kd.appendChild(ks);
    const kl = document.createElement('div'); kl.className = 'bkLine'; kd.appendChild(kl);
    const sel = document.createElement('select');
    [['big', '家姐'], ['small', '妹妹']].forEach(function(x){ const o = document.createElement('option'); o.value = x[0]; o.textContent = '本書讀者：' + x[1]; sel.appendChild(o); });
    sel.value = pf.reader === 'small' ? 'small' : 'big';
    sel.onchange = async function(){ pf.reader = sel.value; try{ await plusSave('profile', pf); }catch(e){} plusRender(); };
    kl.appendChild(sel);
    const kn = plusKidsNow();
    const saveKids = async function(){ const r = BookCloud.ref(); if(r) try{ await r.child('plusKids').set(PLUS.kids); }catch(e){} };
    ['big', 'small'].forEach(function(k){
      const lb = document.createElement('label'); lb.className = 'subnote'; lb.appendChild(document.createTextNode('　' + (k === 'big' ? '家姐' : '妹妹') + '出世：'));
      const inp = document.createElement('input'); inp.type = 'month'; inp.value = kn[k].born || '';
      inp.onchange = async function(){
        PLUS.kids = Object.assign({}, PLUS.kids || {}); PLUS.kids[k] = Object.assign({}, PLUS.kids[k] || {}, {born:inp.value});
        await saveKids(); plusRender();
      };
      lb.appendChild(inp);
      if(kn[k].from === 'rules') lb.appendChild(document.createTextNode('（由 General Rules 讀到）'));
      kl.appendChild(lb);
    });
    btn(kl, '📥 由 General Rules 讀返兩姊妹資料', function(){ return plusKidsFromRules(false); });
    ['big', 'small'].forEach(function(k){
      const tl = document.createElement('p'); tl.className = 'subnote'; tl.textContent = (k === 'big' ? '家姐' : '妹妹') + '：同睇書學習有關嘅特質（淨係存喺雲端，唔會上 GitHub）';
      kd.appendChild(tl);
      const ta = document.createElement('textarea'); ta.className = 'plusTa plusKidTa'; ta.rows = 4; ta.value = kn[k].traits || '';
      ta.placeholder = '例：母語廣東話；坐唔定；寫字慢；熱愛音樂';
      ta.onchange = async function(){
        PLUS.kids = Object.assign({}, PLUS.kids || {}); PLUS.kids[k] = Object.assign({}, PLUS.kids[k] || {}, {traits:ta.value.trim().slice(0, 1200)});
        await saveKids(); plusRender();
      };
      kd.appendChild(ta);
    });
    const kp = document.createElement('p'); kp.className = 'subnote plusKidsNow'; kp.style.whiteSpace = 'pre-line'; kp.textContent = plusReaderNow();
    kd.appendChild(kp);
    box.appendChild(kd);
  }
  /* 30b 📏 規則優先：全部書都用（雲端 plusPrefs）。AI 撞到規則打交照呢度揀，之後報告話你知佢揀咗乜。 */
  {
    const rd = document.createElement('details'); rd.className = 'plusPrefs';
    const rs = document.createElement('summary');
    rs.textContent = '📏 規則優先（全部書都用）' + (PLUS.prefs ? '：' + String(PLUS.prefs).split('\n').filter(Boolean).length + ' 條' : '：未寫') + '　撳開睇／改';
    rd.appendChild(rs);
    const rp = document.createElement('p'); rp.className = 'subnote';
    rp.textContent = '規則打交嗰陣，AI 照呢個次序揀：頁面事實唔洩答案 → 你寫喺下面嘅 → 學生做唔做到 → TTS → 語言 → 本頁考點 → 科目補充 → 升層費曼人生觀 → 篇幅。揀咗乜會寫入審查報告「規則衝突」。';
    rd.appendChild(rp);
    const rt = document.createElement('textarea'); rt.className = 'plusTa'; rt.rows = 4; rt.value = PLUS.prefs || '';
    rt.placeholder = '例：本頁印住、教緊嘅術語（Nouns 頁嘅 noun）可以講，唔使避；故事書唔使出升層';
    rt.onchange = async function(){
      PLUS.prefs = rt.value.trim().slice(0, 1500);
      const r = BookCloud.ref(); if(r) try{ await r.child('plusPrefs').set(PLUS.prefs || null); }catch(e){}
    };
    rd.appendChild(rt);
    box.appendChild(rd);
  }
  const _bd = _BH.getBkDoc();
  const nMd = Object.keys((_bd && _bd.txt) || {}).filter(function(k){ return String(_bd.txt[k]).replace(/\s/g, '').length >= BK_EMPTY_CH; }).length;
  const nBase = Object.keys((_bd && _bd.sub) || {}).filter(function(k){ return _bd.sub[k]; }).length;
  const nOld = Object.keys((_bd && _bd.sub2) || {}).filter(function(k){ return _bd.sub2[k]; }).length;
  const src = {md:0, pdf:0, note:0, '':0}; let seen = 0;
  Object.keys(PLUS.texts).forEach(function(k){ src[PLUS.texts[k].src || '']++; seen++; });
  note('🎓 學霸引擎 ' + PLUS_BUILD + '　·　字：' + (seen ? ('text.md ' + src.md + ' 版 · 睇圖校對 ' + src.note + ' 版 · PDF 文字 ' + src.pdf + ' 版 · 冇字 ' + src[''] + ' 版' +
        (src[''] ? '（冇字嘅版，先喺上面「🖼 補圖」補晒成本書）' : ''))
        : ('text.md 有 ' + nMd + ' 版（冇嘅版會試 PDF 文字、再試睇圖筆記；撳 ① 先會數）')) +
       '　·　普通稿：' + (nBase ? 'read.txt ' + nBase + ' 版' : '冇（卡欄七會寫「冇普通稿，自行評估」）') +
       (nOld ? '　·　你而家份 read-plus：' + nOld + ' 版（寫完可以逐版對照）' : ''));
  const g = plusGateNow();
  /* ① 計劃 */
  const l2 = line();
  /* 分段做到一半斷咗（PLUS.part）：再撳就由未做嗰段接落去（29c 起存咗雲端，閂咗分頁都得）。 */
  btn(l2, PLUS.part ? '① 接住出計劃（由第 ' + (Object.keys(PLUS.part.rows).length + 1) + ' 版）'
                    : PLUS.plan ? '↻ 重出成本書計劃' : (pf.ok ? '① 出成本書計劃' : '① 認書＋出成本書計劃'), plusDoPlan);
  if(PLUS.plan && pf.kind === 'story'){
    const nj = (PLUS.plan.pages || []).filter(function(x){ return x.join; }).length;
    btn(l2, '📖 孖頁檢查' + (PLUS.plan.pairsAt ? '（' + nj + ' 對）' : ''), plusPairCheck);
  }
  if(PLUS.plan){
    const d = document.createElement('details'); d.className = 'plusPlan';
    const sm = document.createElement('summary');
    const nC = plusContent().length;   /* 29a：連有字、要睇圖確認嘅 A 版，同普通稿行一致 */
    sm.textContent = '計劃：' + PLUS.plan.units.length + ' 個單元 · ' + nC + ' 版有內容' + (PLUS.plan.sample ? ' · 樣板頁建議第 ' + PLUS.plan.sample + ' 版' : '') +
                     (PLUS.plan.at ? '（' + PLUS.plan.at + '）' : '') + '　撳開睇／改';
    d.appendChild(sm);
    PLUS.plan.units.forEach(function(u, i){
      const r = document.createElement('div'); r.className = 'bkLine plusUnit';
      const lab = document.createElement('span'); lab.className = 'bkLbl'; lab.textContent = u.name + '（' + u.from + '–' + u.to + '）'; r.appendChild(lab);
      [['core', '單元核心觀念'], ['lift', '升層主線']].forEach(function(o){
        const x = document.createElement('input'); x.type = 'text'; x.value = u[o[0]] || ''; x.placeholder = o[1]; x.dataset.u = i; x.dataset.k = o[0];
        x.style.cssText = 'flex:1 1 200px;min-width:0';
        x.onchange = async function(){ u[o[0]] = x.value.trim(); try{ await plusSave('plan', PLUS.plan); }catch(e){} };
        r.appendChild(x);
      });
      d.appendChild(r);
    });
    PLUS.plan.pages.forEach(function(x){
      const r = document.createElement('div'); r.className = 'bkLine plusPg';
      const lab = document.createElement('span'); lab.className = 'bkLbl'; lab.textContent = '第' + x.p + '版'; r.appendChild(lab);
      const ty = document.createElement('input'); ty.type = 'text'; ty.value = x.type || ''; ty.maxLength = 1; ty.style.cssText = 'width:2.2em';
      ty.title = 'A 功能頁 B 單元扉頁 C 篇章 D 講解 E 例題 F 練習 G 字詞 H 基礎 I 聆聽 J 圖片 K 實驗 L 自評';
      ty.onchange = async function(){ x.type = ty.value.trim().toUpperCase().slice(0, 1); try{ await plusSave('plan', PLUS.plan); }catch(e){} };
      r.appendChild(ty);
      if(x.type === 'A' || x.by === 'card'){
        const why = document.createElement('span'); why.className = 'subnote';
        why.textContent = (x.by === 'card' ? '出卡睇圖改咗（本來 ' + (x.was || '?') + '）' : '') +
          (x.type === 'A' ? (window.bookAI.plus.askA(x, PLUS.pf.lang) ? '⚠ 有 ' + (x.n | 0) + ' 字，寫稿嗰陣會睇圖再確認' : '唔使聽') + (x.why ? '：' + x.why : '') : '');
        r.appendChild(why);
      }
      const co = document.createElement('input'); co.type = 'text'; co.value = x.core || ''; co.style.cssText = 'flex:1 1 240px;min-width:0';
      co.onchange = async function(){ x.core = co.value.trim(); try{ await plusSave('plan', PLUS.plan); }catch(e){} };
      r.appendChild(co);
      d.appendChild(r);
    });
    if((PLUS.plan.issues || []).length){ const p = document.createElement('p'); p.className = 'subnote';
      p.textContent = 'OCR／重複頁：' + PLUS.plan.issues.join('；'); d.appendChild(p); }
    box.appendChild(d);
  }
  /* 📝 普通稿（read.txt）——28a */
  const content = plusContent();
  const lN = line();
  const nNorm = content.filter(function(p){ return PLUS.norm[p]; }).length;
  const nNF = Object.keys(PLUS.norm).filter(function(p){ return (PLUS.norm[p].chk || []).some(function(x){ return x.lv === 'FAIL'; }); }).length;
  const ns = document.createElement('span'); ns.className = 'subnote';
  ns.textContent = '📝 普通稿（read.txt）：' + (PLUS.plan ? '寫咗 ' + nNorm + '／' + content.length + ' 版內容頁' + (nNF ? '，機檢 FAIL ' + nNF + ' 版' : '') : '要先做 ①') + '　';
  lN.appendChild(ns);
  const nb = btn(lN, '📝 寫普通稿' + (PLUS.plan ? '（' + (content.length - nNorm) + ' 版）' : ''), function(){ return plusDoNorm(null, false); });
  if(!PLUS.plan || nNorm >= content.length) nb.disabled = true;
  btn(lN, '⬇ read.txt', plusExportRead).disabled = PLUS.busy || !nNorm;
  const lF = line();
  const au = document.createElement('label'); au.className = 'subnote';
  const ab = document.createElement('input'); ab.type = 'checkbox'; ab.checked = plusAuto();
  ab.onchange = function(){ try{ localStorage.setItem(PLUS_AUTO_KEY, ab.checked ? '1' : '0'); }catch(e){} };
  au.appendChild(ab); au.appendChild(document.createTextNode(' 🤖 自動修正：寫完機檢唔過，自動叫 AI 改（最多兩轉）'));
  lF.appendChild(au);
  const nFail = plusFailPages('norm').length + plusFailPages('script').length;
  if(nFail) btn(lF, '🤖 修晒機檢 FAIL 嘅稿（' + nFail + ' 版）', plusFixAll);
  const nRev = ['norm', 'scripts'].reduce(function(a, k){ const st = PLUS[k]; return a + Object.keys(st).filter(function(p){ return st[p] && !st[p].skip && !st[p].rev; }).length; }, 0);
  if(nRev) btn(lF, '🧐 AI 評審（' + nRev + ' 份稿）', plusReviewAll);
  /* 30a 幾條線一齊行 */
  const lw = document.createElement('label'); lw.className = 'subnote'; lw.appendChild(document.createTextNode('　⚡ 同時做：最多 '));
  const ls = document.createElement('select');
  [1, 2, 3, 4, 5, 6, 7, 8].forEach(function(n){ const o = document.createElement('option'); o.value = String(n); o.textContent = n + ' 條線'; ls.appendChild(o); });
  ls.value = String(plusLanesMax());
  ls.onchange = function(){ try{ localStorage.setItem(PLUS_LANES_KEY, ls.value); }catch(e){} };
  lw.appendChild(ls); lw.appendChild(document.createTextNode('（AI 話太密就自動減）')); lF.appendChild(lw);
  /* ② ③ 揀版 */
  note(g.ok ? (g.builtIn ? '✓ 樣板：用你 MetaPrompt 嗰三張科學樣板（p011、p030、p019）'
                         : '✓ 樣板：你拍板嘅' + (g.key === 'story' ? '故事書' : pf.subjName) + '樣板（第 ' + ((PLUS.samples[g.key] || {}).page || '') + ' 版）')
            : '⚠ ' + g.why + (PLUS.plan && PLUS.plan.sample ? '（建議用第 ' + PLUS.plan.sample + ' 版）' : ''), g.ok ? 'subnote' : 'bkNote bad');
  const l3 = line();
  const pick = document.createElement('input'); pick.type = 'text'; pick.id = 'bkPlusPages'; pick.className = 'plusPick';
  pick.placeholder = '邊幾版？例：8,16,25-27'; pick.value = AS.pick || ''; pick.style.cssText = 'flex:1 1 180px;min-width:0';
  pick.oninput = function(){ AS.pick = pick.value; };
  l3.appendChild(pick);
  if(!g.ok && PLUS.plan && PLUS.plan.sample && !PLUS.cards[PLUS.plan.sample])
    btn(l3, '② 出樣板版（第 ' + PLUS.plan.sample + ' 版）', function(){ return plusDoCards([PLUS.plan.sample | 0], false); });
  btn(l3, '② 出卡', function(){ return plusDoCards(plusPages(pick.value, PLUS.n), false); });
  btn(l3, '③ 寫稿（已批嘅卡）', function(){ return plusDoScripts(plusPages(pick.value, PLUS.n), false); });
  const st = btn(l3, '⏹ 停', function(){ PLUS.stop = true; if(PLUS.yolo) PLUS.yoloHalt = true; st.disabled = true; });
  st.disabled = !PLUS.busy; st.style.display = PLUS.busy ? '' : 'none';
  if(g.ok && PLUS.plan){
    const l3b = line();
    const noCard = content.filter(function(p){ return !PLUS.cards[p]; });
    if(noCard.length) btn(l3b, '② 出晒成本書嘅卡（' + noCard.length + ' 版）', function(){ return plusDoCards(noCard, false); });
    const clean = Object.keys(PLUS.cards).map(Number).filter(function(p){ return PLUS.cards[p].st !== 'ok' && !plusCardFlags(p).length; });
    if(clean.length) btn(l3b, '✓ 批晒冇紅旗嘅卡（' + clean.length + ' 張）', plusApproveClean);
    const noS = content.filter(function(p){ return PLUS.cards[p] && PLUS.cards[p].st === 'ok' && !PLUS.scripts[p]; });
    if(noS.length) btn(l3b, '③ 寫晒已批嘅稿（' + noS.length + ' 版）', function(){ return plusDoScripts(noS, false); });
    if(!l3b.children.length) l3b.remove();
  }
  if(!PLUS.plan) note('建議先做 ①：冇計劃都出到卡，但冇單元主線同頁型，升層會逐頁估。', 'subnote');
  const msg = document.createElement('p'); msg.id = 'bkPlusMsg'; msg.className = 'bkNote'; msg.style.whiteSpace = 'pre-line'; box.appendChild(msg);
  const live = document.createElement('p'); live.id = 'bkPlusLive'; live.className = 'subnote plusLive'; live.style.whiteSpace = 'pre-line'; box.appendChild(live);
  bkQuotaLine(box, plusRender);
  /* 總表：一版一行（有卡先出）；撳一行打開審卡（一次一版） */
  const ps = Object.keys(PLUS.cards).map(Number).sort(function(a, c2){ return a - c2; });
  const list = document.createElement('div'); list.className = 'plusList'; box.appendChild(list);
  ps.forEach(function(p){
    const k = PLUS.cards[p], c = k.c || {}, s = PLUS.scripts[p];
    const nF = s ? (s.chk || []).filter(function(x){ return x.lv === 'FAIL'; }).length : 0;
    const stTxt = (k.st === 'ok' ? '✓ 卡已批' : '卡待審') + (s ? (nF ? ' · 稿 ✗ ' + nF + ' 項 FAIL' : ' · 稿 ✓') : '');
    const fl = k.st === 'ok' ? [] : plusCardFlags(p);
    if(AS.open !== p){
      list.appendChild(admCompact('plus', {cls:'plusRow' + (k.st === 'ok' ? ' ok' : ''), id:p,
        title:'第' + p + '版 · ' + (c.type || '?') + ' · ' + (c.skip ? '（功能頁）' : (c.point || '（冇考點）')),
        sub:stTxt + ((c.lift && c.lift.term) ? ' · 升層：' + c.lift.term : '') + (fl.length ? ' · 🚩 ' + fl.join('、') : ''),
        warn:(nF ? '機檢 FAIL' : '')}, plusRender));
      return;
    }
    list.appendChild(admShut('plus', plusEditor(p), plusRender));
  });
  /* 普通稿機檢 FAIL、又未有卡嘅版：都要改得到（唔使等出卡） */
  Object.keys(PLUS.norm).map(Number).filter(function(p){
    return !PLUS.cards[p] && (PLUS.norm[p].chk || []).some(function(x){ return x.lv === 'FAIL'; });
  }).sort(function(a, c2){ return a - c2; }).forEach(function(p){
    if(AS.open !== p){
      list.appendChild(admCompact('plus', {cls:'plusRow', id:p, title:'第' + p + '版 · 普通稿',
        sub:(PLUS.norm[p].chk || []).filter(function(x){ return x.lv === 'FAIL'; }).map(function(x){ return x.why; }).join('；'),
        warn:'普通稿 FAIL'}, plusRender));
      return;
    }
    const w = document.createElement('div'); w.className = 'plusRow plusEd'; w.dataset.id = p;
    w.appendChild(plusNormEd(p));
    list.appendChild(admShut('plus', w, plusRender));
  });
  const nPlan = PLUS.plan ? PLUS.plan.pages.filter(function(x){ return x.type && x.type !== 'A' && !PLUS.cards[x.p]; }).length : 0;
  if(nPlan) note('計劃入面仲有 ' + nPlan + ' 版未出卡。');
  /* ④ 匯出 */
  const l4 = line();
  btn(l4, '⬇ read-plus.txt', plusExportTxt);
  btn(l4, '⬇ 卡同稿（.md，審卡用）', function(){ bkDownload('學霸卡_' + PLUS.id + '_' + fmtDate(new Date()) + '.md', plusCardsMd()); });
}
/* 普通稿一版：改得，改完即刻再機檢。 */
function plusNormEd(p){
  const r = PLUS.norm[p];
  const d = document.createElement('div'); d.className = 'plusNormEd';
  const lab = document.createElement('label'); lab.className = 'plusLab'; lab.textContent = '📝 普通稿第 ' + p + ' 版（改得；改完即刻再機檢）'; d.appendChild(lab);
  const ta = document.createElement('textarea'); ta.className = 'plusScript'; ta.rows = 6; ta.value = r.t; d.appendChild(ta);
  const chk = document.createElement('ul'); chk.className = 'plusChk'; d.appendChild(chk);
  const show = function(){
    chk.innerHTML = '';
    const a = r.chk || [];
    if(!a.length){ const li = document.createElement('li'); li.textContent = '✓ 機檢冇嘢（質素要你審）'; chk.appendChild(li); }
    a.forEach(function(x){ const li = document.createElement('li'); li.className = x.lv === 'FAIL' ? 'bad' : 'warn'; li.textContent = x.lv + '：' + x.why; chk.appendChild(li); });
  };
  show();
  ta.onchange = async function(){
    r.t = ta.value.trim(); r.by = 'dad';
    r.chk = plusNormChk(r, p);
    show();
    try{ await plusSave('norm/' + p, r); }catch(e){}
  };
  const ops = document.createElement('div'); ops.className = 'bkLine';
  const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = '↻ 重寫普通稿';
  b.disabled = PLUS.busy; b.onclick = function(){ return plusDoNorm([p], true); };
  ops.appendChild(b);
  if((r.chk || []).length){
    const f = document.createElement('button'); f.type = 'button'; f.className = 'btn'; f.textContent = '🤖 叫 AI 改（' + r.chk.length + ' 項）';
    f.disabled = PLUS.busy; f.onclick = function(){ return plusRun([p], 'AI 修普通稿', function(q){ return plusRepair('norm', q, true); }); };
    ops.appendChild(f);
  }
  d.appendChild(ops);
  return d;
}
function plusEditor(p){
  const k = PLUS.cards[p], c = k.c || {}, s = PLUS.scripts[p];
  const w = document.createElement('div'); w.className = 'plusRow plusEd'; w.dataset.id = p;
  const h = document.createElement('div'); h.className = 'bkLine';
  const t = document.createElement('b'); t.textContent = '第 ' + p + ' 版 · 頁型 ' + (c.type || '?') + (c.skip ? '（功能頁）' : ''); h.appendChild(t);
  if(c.retype){ const r = document.createElement('span'); r.className = 'subnote'; r.textContent = '改判：' + c.retype; h.appendChild(r); }
  w.appendChild(h);
  if(c.note){ const n = document.createElement('p'); n.className = 'bkNote bad'; n.textContent = c.note; w.appendChild(n); }
  const form = plusCardToForm(c), inputs = {};
  if(!c.skip) PLUS_FORM.forEach(function(x){
    const lab = document.createElement('label'); lab.className = 'plusLab'; lab.textContent = x[1]; w.appendChild(lab);
    const ta = document.createElement('textarea'); ta.rows = Math.max(1, Math.min(5, String(form[x[0]]).split('\n').length)); ta.value = form[x[0]];
    ta.dataset.k = x[0]; ta.className = 'plusTa';
    ta.onchange = async function(){
      const f = {}; Object.keys(inputs).forEach(function(q){ f[q] = inputs[q].value; });
      k.c = plusFormToCard(f, k.c); k.by = 'dad';
      try{ await plusSave('card/' + p, k); }catch(e){ plusMsg('存唔到：' + cut(String((e && e.message) || e), 60)); }
    };
    inputs[x[0]] = ta; w.appendChild(ta);
  });
  const ops = document.createElement('div'); ops.className = 'bkLine';
  const b = function(lab, fn, dis){ const x = document.createElement('button'); x.type = 'button'; x.className = 'btn'; x.textContent = lab;
    x.disabled = PLUS.busy || !!dis; x.onclick = fn; ops.appendChild(x); return x; };
  b(k.st === 'ok' ? '↩ 改返待審' : '✓ 批准呢張卡', async function(){
    k.st = (k.st === 'ok') ? 'draft' : 'ok';
    try{ await plusSave('card/' + p, k); }catch(e){}
    plusRender();
  });
  b('↻ 重出卡', function(){ return plusDoCards([p], true); });
  if(plusCardMissing(c).length) b('🤖 叫 AI 補返空欄', function(){ return plusRun([p], 'AI 補卡', plusCardAfter); });
  b(s ? '↻ 重寫稿' : '✍ 寫稿', function(){ return plusDoScripts([p], true); }, k.st !== 'ok');
  const g = plusGateNow();
  if(!g.builtIn && k.st === 'ok' && s && !c.skip){
    b('⭐ 拍板做' + (g.key === 'story' ? '故事書' : PLUS.pf.subjName) + '樣板', async function(){
      const rec = {page:p, card:k.c, script:s.t, bookId:PLUS.id, title:PLUS.book.title || '', at:fmtDate(new Date())};
      const r = BookCloud.ref(); if(!r) return;
      await r.child('plusSample/' + g.key).set(rec);
      PLUS.samples[g.key] = rec;
      plusRender();
      plusMsg('⭐ 存咗做樣板。之後同' + (g.key === 'story' ? '類故事書' : '一科') + '嘅書，出卡寫稿都會對住呢一版。');
    });
  }
  w.appendChild(ops);
  if(s){
    const lab = document.createElement('label'); lab.className = 'plusLab'; lab.textContent = '稿（改得；改完即刻再機檢）'; w.appendChild(lab);
    const ta = document.createElement('textarea'); ta.className = 'plusScript'; ta.rows = 8; ta.value = s.t; w.appendChild(ta);
    const chk = document.createElement('ul'); chk.className = 'plusChk'; w.appendChild(chk);
    const showChk = function(){
      chk.innerHTML = '';
      const a = s.chk || [];
      if(!a.length){ const li = document.createElement('li'); li.textContent = '✓ 機檢冇嘢（質素要你審）'; chk.appendChild(li); }
      a.forEach(function(x){ const li = document.createElement('li'); li.className = x.lv === 'FAIL' ? 'bad' : 'warn';
        li.textContent = x.lv + '：' + x.why; chk.appendChild(li); });
    };
    showChk();
    ta.onchange = async function(){
      s.t = ta.value.trim(); s.chk = plusCheckNow(p); s.by = 'dad';
      showChk();
      try{ await plusSave('script/' + p, s); }catch(e){}
    };
    if((s.chk || []).length && !s.skip){
      const fo = document.createElement('div'); fo.className = 'bkLine';
      const fb = document.createElement('button'); fb.type = 'button'; fb.className = 'btn'; fb.textContent = '🤖 叫 AI 改稿（' + s.chk.length + ' 項）';
      fb.disabled = PLUS.busy; fb.onclick = function(){ return plusRun([p], 'AI 修學霸稿', function(q){ return plusRepair('script', q, true); }); };
      fo.appendChild(fb); w.appendChild(fo);
    }
    if(s.fix){ const f = document.createElement('p'); f.className = 'bkNote'; f.textContent = '卡修訂建議（AI 寫稿嗰陣提出，冇改到卡）：' + s.fix; w.appendChild(f); }
    const old = plusOld(p);
    if(PLUS.norm[p]) w.appendChild(plusNormEd(p));
    if(old){
      const d = document.createElement('details'); const sm = document.createElement('summary');
      sm.textContent = '對照：你而家份 read-plus 第 ' + p + ' 版'; d.appendChild(sm);
      const pre = document.createElement('p'); pre.className = 'subnote'; pre.style.whiteSpace = 'pre-wrap'; pre.textContent = old; d.appendChild(pre);
      w.appendChild(d);
    }
  }
  return w;
}


/* 掛出入口俾 index.html 懶載入後直接打開 */
window.__plusStudioOpen = bkPlusOpen;
window.__plusCurrentId = function(){ return PLUS.id || ''; };
})();

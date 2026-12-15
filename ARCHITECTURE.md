# 屋企行事曆（Diary Calendar）全站架構與改 Code 導航地圖

> **給新對話的 AI 助手：**
> 呢個係一個純靜態前端網頁（部署喺 GitHub Pages，全部檔案平鋪喺根目錄，冇 build tool、冇打包器）。
> 睇完呢份地圖之後，**只係需要叫用戶上傳同今次改動有關嘅 1–4 個檔案**，同時必須按「**四、跨檔案連動鏈**」同「**六、改 Code 後必對清單**」逐項核對，避免改漏關聯檔案或忘記刷新快取版本號。

---

## 一、架構鐵律（改任何 Code 之前必讀）

1. **平鋪根目錄**：全部 12 個檔案放喺同一個資料夾（唔開 `js/` 或 `css/` 子資料夾），方便 GitHub 網頁版一次過手動上傳。
2. **單一跨模組命名空間**：所有跨檔案共用嘅函數同狀態統一掛喺 `window.APP`（加上少量專責橋接物件：`window.bookAI`、`window.__bkPlusHost`、`window.__PLUS_BLOCKS`、`window.__aiStoryHost`）。嚴禁跨 IIFE 直接呼叫未掛出嘅區域函數。
3. **訪客模式雙重保護（`body.readonly`）**：Charlotte 使用嘅訪客模式同家長共用同一個 Firebase UID，所以「只讀／限制寫入」靠 CSS 隱藏 + JS 寫入閘口（`APP.guestBlockSave`、`ownerOnly`、`kidWrite`）把關。
4. **純文字規格獨立封箱**：`personas.js` 同 `plus-blocks.js` 係純文字 Prompt 規格，修改語氣或規則時只改對應檔案，但**新增常數或書種規則時必須同步檢查程式端消費點**（見第四節）。
5. **版本號與快取刷新規則（極易漏改，必看）**：
   * 全站版本號：`BUILD = "2026-12-16b"`（定義於 `core.js` 第 8 行）。
   * 學霸引擎版本號：`PLUS_BUILD = "2026-12-16c"`（定義於 `plus-studio.js` 第 8 行）。
   * **邊啲檔點樣清快取（iPad Safari 特別食快取）：**
     * **靜態載入 9 檔**（`styles.css`、`core.js`、`personas.js`、`ai-core.js`、`hw-planner.js`、`chat-todo.js`、`s2t.js`、`hub-story.js`、`book-reader.js`）：改任何一個檔，都必須同步升 **`index.html` 對應 `<link>`／`<script src="...?v=...">`** 同 **`core.js` 嘅 `BUILD`**。
     * **`plus-blocks.js`（特別陷阱！）**：由 `book-reader.js` 嘅 `bkLoadPlusStudio()` 用 `plus-blocks.js?v=<BUILD>` 懶載入。**改咗 `plus-blocks.js` 一定要一齊升 `core.js` 嘅 `BUILD` 同 `index.html` 嘅 `core.js?v=`**，否則 Safari 會載入舊版 `plus-blocks.js`，新常數會靜靜雞變空字串！
     * **`plus-studio.js`**：由 `book-reader.js` 用 `plus-studio.js?v=Date.now()` 懶載入，單獨上傳重整即生效，但仍要升檔案內嘅 `PLUS_BUILD` 方便審查報告核對版本。

---

## 二、檔案地圖與載入次序（共 12 檔）

### 1. 主頁骨架與外觀
| 檔案 | 大細 | 職責、核心結構與版本定位 |
|---|---:|---|
| `index.html` | ~84 KB | 純 HTML 介面骨架、所有彈窗（Modal）結構、第 12 行 `styles.css?v=` 及第 1073–1080 行依序載入以下 JS（含 `?v=` 版本參數）。不含業務邏輯。 |
| `styles.css` | ~105 KB | 全站樣式、日／週／月／年行事曆排版、訪客模式（`body.readonly`）隱藏規則、iPad／手機響應式設計。 |

### 2. 核心基座（按 `index.html` 載入次序）
| 載入序 | 檔案 | 大細 | 職責、核心模組與主要函數 |
|---:|---|---:|---|
| 1 | `core.js` | ~220 KB | **行事曆核心與底層儲存**<br>• 全站版本常數：`BUILD`（第 8 行，同時控制 `plus-blocks.js` 快取）<br>• Firebase Auth & RTDB 同步（`save`, `loadFromFirebase`, `sanitizeState`）<br>• 平行雲端節點：`LocalStore`, `ThinkStore`, `ThinkCloud`, `LogCloud`, `CostCloud`<br>• 行事曆與模板樹：`renderCal`, `renderDay/Week/Month/Year`, `renderTree`, `openEvent`, `openTpl`<br>• 兒童自主排程、打卡與圓鐘：`kidOpen`, `kidSave`, `kidPointAdd`, `kidNowOpen`, `kidClockSVG`<br>• 訪客模式與寫入閘：`APP.guestBlockSave`, `toast`, `applyGuestUI`<br>• 媒體防熄屏保險：`stopAllMedia`, `mediaCheck`<br>• 用量與餘額估算：`costRecord`, `renderCost`, `fillCost`<br>• 匯出命名空間：`window.APP`（檔尾 `Object.assign(window.APP, ...)`） |
| 2 | `personas.js` | ~98 KB | **AI 人格純文字規格**<br>• `PERSONA_KID`（Charlotte 訪客模式規則）<br>• `PERSONA_PARENT`（家長顧問模式規則）<br>• `isGuestNow`, `personaBlock`, `personaPlanNote`（掛於 `APP`） |
| 3 | `ai-core.js` | ~143 KB | **全站共用 AI 引擎、設定與語音**<br>• AI 連線與容錯：`callAI`, `callAIJSON`, `grabJSON`, `readAIStream`, `netProbe`, `aiCancel`<br>• Data Log 與 Undo/Redo：`logPush`, `ensureAI`, `diffSnap`, `doUndo`, `doRedo`, 包裝 `save()`<br>• 設定、關鍵字篩選與自檢：`openSet`, `selfCheck`, `visSelfTest`, `renderKw`, `renderKf`<br>• 廣東話語音朗讀（Web Speech + Azure）：`ttsSpeak`, `ttsStop`, `azureSpeak`, `webSpeak`, `makeTTSBtn`<br>• 串流畫面與複製：`makeStreamView`, `makePlanStream`, `copyPlainText`, `mdToWhatsApp`, `mdToWordHtml`<br>• 註冊 `window.APP` 核心接口與 `window.__aiStoryHost` |
| 4 | `hw-planner.js` | ~170 KB | **課後功課引擎與 AI 排程**<br>• 課後功課自動推算：`homeworkBoard`, `pendingHomework`, `renderHw`, `hwSchedule`, `hwTick`<br>• 班別總覽與組合拳：`renderHwCourses`, `detectBundle`, `hwGenNext`, `hwSyncDrafts`, `renderHwRules`<br>• AI 排程介面：`openAI`, `switchTab`, `doSend`, `ctxText`, `renderItems`<br>• Data Log 版面與單條還原：`renderLog`, `revertLog`<br>• General Rules（含鎖區保護）：`genRules`, `loadRules`, `splitLockedRules` |
| 5 | `chat-todo.js` | ~245 KB | **傾偈、查資料、相機睇相、待辦、兒童輔助與睇書 AI 橋接**<br>• 自由傾偈與匯出：`chatSend`, `renderChat`, `buildGuestChatMd`, `buildCurrentChatMd`<br>• 上網與記憶工具：`lookupWiki`, `lookupFandom`, `lookupWeb`, `lookupRead`, `lookupLog`<br>• 相機、剪相與睇相抄寫線：`openCam`, `snapCam`, `cropOpen`, `callVision`, `imgTranscribe`, `camGate`, `camQuota`<br>• 待辦（通告拆解）：`renderTodo`, `tdRun`, `tdParseOne`, `NoticeCloud`<br>• 兒童輔助：`hpOpen`（❓ 我唔識撳 / `KID_HELP`）、`trRender`（🗑 垃圾桶）<br>• 睇書補圖與問答 Prompt：`VIS_BOOK_SYS`（方案 C 雙源校對＋表格行列與練字組數）、`SYS_BOOK_TALK`、`SYS_BOOK_SEE`<br>• 睇書 AI 橋接：`window.bookAI`（`desc`, `ask`, `quota`, `setCap`, `_plusHost`, `plus`） |

### 3. 獨立擴充功能模組（接續載入）
| 載入序 | 檔案 | 大細 | 職責、主要入口與橋接位 |
|---:|---|---:|---|
| 6 | `s2t.js` | ~23 KB | **簡轉繁與兒童輸出淨化**<br>• `window.S2T_MAP`（簡轉繁字表，同時供 `plus-studio.js` `plusSimpHits` 機檢用）<br>• `window.s2tPure`（純繁簡字轉換，唔改詞彙，供 `chat-todo.js` 補圖清洗與 `plus-studio.js` `plusTidy` 用）<br>• `window.kidClean`, `window.isJunkReply` |
| 7 | `hub-story.js` | ~186 KB | **學習角、聽故事、清單、搵爹哋**<br>• 學習角（`hubModal`）、聽故事（`storyBoot`, `storyModal`, `storyAdmin`）、清單（`listBoot`, `listModal`）、🆘 搵爹哋（`sosFab`, `sosPanel`） |
| 8 | `book-reader.js` | ~211 KB | **📕 睇書閱讀器、雙源補圖與學霸懶載入**<br>• 閱讀器與書架：`bkReader`, `bookRenderShelf`、PDF 翻頁／縮放／旋轉、錄音與字幕同步、聲音診斷（`openBookAudioDiag`）<br>• 方案 C 補圖調度：`bkPdfText`（免費抽 PDF 原生文字層）、`bkDescOne`（無 `text.md` 時傳 `pdfText` 給 `bookAI.desc` 做雙源校對）、`bkTextMd`（匯出 `text.md`）、`bkNoteOld` / `bkNoteBad`<br>• 學霸稿橋接與懶載入：`window.__bkPlusHost`、`bkLoadPlusStudio()`（按 `BUILD` 載入 `plus-blocks.js`，按 `Date.now()` 載入 `plus-studio.js`） |
| 按需 | `plus-blocks.js` | ~105 KB | **🎓 學霸稿純文字規則與樣板（掛載 `window.__PLUS_BLOCKS`）**<br>• 基礎規格：`PLUS_B01`～`PLUS_B12`（含 `PLUS_B11` 去答案化、`PLUS_B12` 英文科）<br>• 新增擴充規格：`PLUS_B13`（教練合一學習冊 `hybrid` 去答案化界線）、`PLUS_B14`（全書升層節制與 L 自評頁收網）<br>• 普通稿規格：`PLUS_N00`, `PLUS_N03`, `PLUS_N09`、`PLUS_CHARS`（常用漢字表） |
| 按需 | `plus-studio.js` | ~248 KB | **🎓 學霸稿／普通稿生成、機檢、AI 評審與 YOLO 工作台（`PLUS_BUILD`）**<br>• 解包 `window.__PLUS_BLOCKS`，透過 `_AH`（`bookAI._plusHost`）、`_BH`（`__bkPlusHost`）與 `APP.callAI` 運作，掛載 `window.bookAI.plus` 與 `window.__plusStudioOpen` |

---

## 三、跨模組橋接合約（嚴禁繞過直接讀區域變數）

| 提供方 | 全域掛載點 | 主要成員 | 消費方 |
|---|---|---|---|
| `core.js` | `window.APP` | `BUILD`, `PIC_MAX_CH`, `save`, `guestBlockSave`, `uid`, `fmtDate`, `renderCal`, `adm*` | 所有模組 |
| `ai-core.js` | `window.APP` / `window.__aiStoryHost` | `callAI`, `callAIJSON`, `grabJSON`, `ttsSpeak`, `logPush`, `cfg` | `hw-planner.js`, `chat-todo.js`, `hub-story.js`, `plus-studio.js` |
| `chat-todo.js` | `window.bookAI` | `desc`, `ask`, `quota`, `setCap`, `_plusHost`, `copyBtn`, `plus`（由 `plus-studio.js` 填入） | `book-reader.js`, `plus-studio.js` |
| `s2t.js` | `window` | `S2T_MAP`, `s2tPure`, `kidClean`, `isJunkReply` | `chat-todo.js`, `plus-studio.js`, `hub-story.js` |
| `book-reader.js` | `window.__bkPlusHost` | `bkPdfText`, `bkDescOne`, `bkDescIn`, `bkTxtIn`, `bkNoteBad`, `bkNoteText`, `bkTextMd`, `bkPageJpeg`, `BookCloud`, `PLUS_LIVE` | `plus-studio.js` |
| `plus-blocks.js` | `window.__PLUS_BLOCKS` | `PLUS_B01`～`PLUS_B14`, `PLUS_N00/N03/N09`, `PLUS_CHARS` | `plus-studio.js` |
| `plus-studio.js` | `window.bookAI.plus` / `window.__plusStudioOpen` | `plan`, `units`, `detect`, `normal`, `card`, `cardFix`, `script`, `review`, `fix`, `check`, `normCheck`, `tidy`, `exportTxt` | `book-reader.js` |

---

## 四、跨檔案連動鏈與精準定位表（防止改漏關聯位置）

### 鏈 A：方案 C「PDF 雙源補圖 → 全書正文正本 → 寫稿與機檢」
改動任何關於「睇圖抄字、表格行列、練字格數、簡體清洗、字數統計、白名單」時，必須沿呢條鏈核對全部 4 個檔：
1. **`book-reader.js`**：
   * `bkPdfText(doc, p)`：用 PDF.js 免費抽原書文字層。
   * `bkDescOne(b, p, doc, deg, onDelta)`：無 `text.md` 時先抽 `pdfText`，連圖交給 `window.bookAI.desc(..., pdfText)`。
   * `bkTextMd(b, N)`：匯出 `text.md` 時優先取睇圖校對筆記（`bkNoteText`），再退回原本 `text.md`。
2. **`chat-todo.js`**：
   * `VIS_BOOK_SYS`：定義（甲）有 `text.md` 對版、（乙）有 `PDF 文字層參考` 做雙源校對、（丙）純睇圖抄字，以及強制輸出**表格行列／空白填寫行數**同**練字每詞空白組數**。
   * `bookAI.desc()`：將 `pdfText` 拼入 prompt，調用 `imgTranscribe()` 後經 `window.s2tPure()` 清洗。
3. **`s2t.js`**：
   * `S2T_MAP` / `s2tPure`：補齊漏轉簡體字（注意唔好誤轉多義繁體字）；同時直接影響 `plus-studio.js` 嘅 `plusSimpHits` 機檢同 `plusTidy` 自動轉繁。
4. **`plus-studio.js`**：
   * `plusText(p)`：優先序 `text.md` → 雙源校對筆記（`note`）→ PDF 原生文字層（`pdf`，未補圖後備）。
   * `plusPureText(s)`：剝走 `【幅圖】` 同標題標記，只留本書印刷文字——所有計字數、白名單（`plusBadLatin`、`plusOddChars`）、升層查證（`findLiftInBook`）、屋企人限額（`plusSibUsed`）都必須用 `plusPureText`，唔准直接用含 `【幅圖】` 嘅原文。

### 鏈 B：學霸稿／普通稿「規則 → 出卡 → 補欄 → 寫稿 → 機檢 → 評審 → 修稿」全鏈
新增或調整**書種**（如 `hybrid` 教練合一學習冊）、**去答案化界線**、**禁洩詞**、**升層規則**或**語氣／格式禁區**時，必須沿以下全部環節同步檢查（缺一就會出現「寫稿跟新規則，評審／機檢跟舊規則打自己」）：
1. **規格定義（`plus-blocks.js`）**：`PLUS_B01`～`PLUS_B14`、`PLUS_N00/N03/N09` → 修改後必升 `core.js` `BUILD` 及 `index.html` `core.js?v=`！
2. **解包與認書（`plus-studio.js`）**：
   * 檔頭解包 `_B.PLUS_B13` / `_B.PLUS_B14`；`plusSys()` 拼入 `PLUS_B14`。
   * `PLUS_ASK_DETECT` 與 `PLUS_KINDS` 定義書種（`text` / `hybrid` / `work` / `info` / `story`）。
   * `plusBookHead(ctx)` 按 `pf.kind` / `pf.subj` / `plusIsWriting(ctx)` 掛載對應補充塊（`PLUS_B13`, `PLUS_HUM_WORK`, `PLUS_WRITING_*`, `PLUS_STORY`）。
3. **出卡與自動補欄（`plus-studio.js`）**：
   * `PLUS_ASK_CARD` + `plusWorkPart(ctx, 'card')`（決定 `answer`、`secret`、`avoid`、`lift`、`deans` 界線）。
   * `plusCardAfter(p)`（自動核對：`answer` 與 `secret` 撞詞、精簡卡補齊 `avoid`/`deans`、全書文字 `findLiftInBook` 真查證、L 頁擋走「自我評估／自評」假升層）。
   * `plusLiftDups()` / `plusLiftFix()`（同書升層撞名重出卡，L 頁排除）。
4. **寫稿（`plus-studio.js`）**：
   * 普通稿：`PLUS_NORM_APP` + `plusNormMsgs` + `plusWorkPart(ctx, 'norm')` + `plusTail('norm', ...)`。
   * 學霸稿：`PLUS_ASK_SCRIPT` + `plusScriptMsgs` + `plusWorkPart(ctx, 'script')` + `plusTail('script', ...)`。
5. **機檢與自動整理（`plus-studio.js`）**：
   * `plusTidy(s, lang)`（自動繁化、停頓統一 `。。。`、清 Markdown／括號／破折號）。
   * `plusNormCheck()` / `plusCheck()` / `plusCommonCheck()` / `plusPthCheck()` / `plusSecretTokens()` / `PLUS_BELOW_RE`（精準語境判「以下」）。
   * ⚠ 記得同步檢查 `plusTail()` 嘅自查提示，等 AI 第一稿就避開新機檢條目。
6. **AI 評審（`plus-studio.js`）**：
   * `PLUS_REVIEW_SYS` + `plusReviewMsgs(ctx)` + `plusReviewPass(kind, p, rec, box)`。
   * **必傳欄位**：`kind`、`bookKind`（令評審遵守 `hybrid`/`work` 去答案化界線）、`text`（截取 2200 字防截斷【幅圖】）、`prev`/`next`、`unitCtx`、`other`（普通↔學霸互相對照）、`odd`（用 `plusPureText` 計）。
7. **AI 修稿（`plus-studio.js`）**：
   * `PLUS_FIX_SYS` + `plusFixMsgs(ctx)` + `plusAskFix(ctx)`（行文字線 `APP.callAI` 唔燒睇相額度）+ `plusRepair()`（含防截斷保護 `isTruncated`）。
8. **YOLO 總流程順序（`plus-studio.js` `plusYolo()`）**：
   * 補圖（雙源校對）→ 認書＋本書筆記 → 出計劃 → 寫普通稿（含自動修稿）→ **先 AI 評審普通稿** → 出卡（非 L 頁上限 3 條線 → 撞名重出 → L 收網頁單線壓軸）→ 寫學霸稿（即寫即修即評）→ 補評未評嘅稿 → 打包審查包（`.zip`）。

---

## 五、快速搵檔指南（「想改 X，應該傳邊幾個檔？」）

* **改日／週／月曆顯示、Firebase 同步、兒童時鐘排程、訪客鎖定** → `core.js` ＋ `index.html`（改版本號；涉樣式加 `styles.css`）
* **調教 Charlotte 或家長版 AI 語氣／教學規矩** → `personas.js` ＋ `core.js` ＋ `index.html`（改版本號）
* **修 AI 連線逾時、JSON 解析、Azure/系統語音朗讀、Undo、設定頁** → `ai-core.js` ＋ `core.js` ＋ `index.html`
* **改功課自動派發、班別組合拳、AI 排程 Prompt、General Rules** → `hw-planner.js` ＋ `core.js` ＋ `index.html`
* **改傾偈、上網搜尋、影相／剪相／睇相額度、通告待辦、我唔識撳** → `chat-todo.js` ＋ `core.js` ＋ `index.html`
* **改聽故事、學習角連結、清單、🆘 搵爹哋** → `hub-story.js` ＋ `core.js` ＋ `index.html`
* **改睇書翻頁、錄音播放、字幕、聲音診斷** → `book-reader.js` ＋ `core.js` ＋ `index.html`
* **改補圖雙源校對／睇書問答規則** → `book-reader.js` ＋ `chat-todo.js` ＋ `s2t.js`（如涉正本解析加 `plus-studio.js`）＋ `core.js` ＋ `index.html`
* **只改學霸稿程式邏輯／機檢／評審／YOLO 流程** → 只傳 `plus-studio.js`（自帶 `Date.now()` 清快取，升 `PLUS_BUILD` 即可）
* **改學霸稿純文字規格（`plus-blocks.js`）或新增書種規則** → `plus-blocks.js` ＋ `plus-studio.js` ＋ `core.js` ＋ `index.html`（⚠ 必須升 `BUILD` 先清到 `plus-blocks.js` 快取）
* **新增按鈕或彈窗 HTML** → `index.html` ＋ `styles.css` ＋ 對應功能 JS ＋ `chat-todo.js`（更新 `KID_HELP`）＋ `core.js`（升 `BUILD`）

---

## 六、改 Code 後必對清單（AI 助手交貨前自我核對）

1. **快取版本號核對**：改咗邊幾個靜態檔，就升 `index.html` 對應 `?v=` 同 `core.js` `BUILD`；改咗 `plus-blocks.js` 必升 `core.js` `BUILD` 及 `index.html` `core.js?v=`；改咗 `plus-studio.js` 必升 `PLUS_BUILD`。
2. **學霸全鏈同步核對**：凡改過書種、去答案化、禁洩、升層或字詞規矩，必檢查 `plus-blocks.js`、`plusWorkPart`、`plusCardAfter`、`plusCheck`/`plusNormCheck`、`PLUS_REVIEW_SYS`/`plusReviewMsgs`/`plusReviewPass`、`PLUS_FIX_SYS` 六個位有冇互相打交。
3. **跨 IIFE 作用域核對**：確認冇直接呼叫另一個檔嘅私有函數；全部經 `window.APP`、`window.bookAI`、`window.__bkPlusHost` 或 `window.__PLUS_BLOCKS` 取用。
4. **兒童說明同步核對**：如果新增或改動咗訪客可見按鈕／操作步驟，必須同步更新 `chat-todo.js` 入面嘅 `KID_HELP`。
5. **語法與地圖更新**：完成修改後用腳本驗證 JS 括號／字串／正則零錯誤，並同步更新本檔（`ARCHITECTURE.md`）嘅版本號、檔大細或新連動鏈。

---

## 七、Firebase 平行節點一覽

| 節點路徑 | 用途 | 負責檔案 |
|---|---|---|
| `diary_calendar_data/<uid>` | 主 state（行事曆、模板樹、功課規矩、書架索引、設定） | `core.js` |
| `diary_calendar_think/<uid>` | AI 內部推理過程（避免拖慢主 state） | `core.js` / `chat-todo.js` |
| `diary_calendar_log/<uid>` | Data Log 獨立儲存（分頁載入） | `core.js` / `hw-planner.js` |
| `diary_calendar_cost/<uid>` | AI 用量單據 | `core.js` |
| `diary_calendar_notice/<uid>` | 待辦通告原文與 AI 分析紀錄 | `chat-todo.js` |
| `diary_calendar_sos/<uid>` | 🆘 搵爹哋即時訊息 | `hub-story.js` |
| `diary_calendar_story/<uid>` | 📖 聽故事索引與正文 | `hub-story.js` |
| `diary_calendar_list/<uid>` | 📋 清單 | `hub-story.js` |
| `diary_calendar_book/<uid>` | 📕 睇書封面（`cov`）、正文／筆記／字幕（`doc`）、完成紀錄（`done`）、請爹哋教（`teach`）、旋轉（`rot`）、學霸稿工作台（`plus/<id>`、`plusSample`、`plusPrefs`、`plusKids`） | `book-reader.js` / `plus-studio.js` |

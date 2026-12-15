# 屋企行事曆（Diary Calendar）全站架構與改 Code 導航地圖

> **給新對話的 AI 助手（必讀）：**
> 呢個係一個純靜態前端網頁（部署喺 GitHub Pages，全部檔案平鋪喺根目錄，冇 build tool、冇打包器）。
> 1. 睇完呢份地圖之後，**只係需要叫用戶上傳同今次改動有關嘅 1–4 個檔案**，唔使每次都讀晒全部檔。
> 2. **【強制同步閘門】每次改完任何 Code 準備交貨之前，必須主動 Review 本檔（`ARCHITECTURE.md`）**：凡係涉及版本號變動、新增／搬移模組、改動跨檔案橋接、新增連動規則、或增減檔案，**一律同步更新本檔並一齊交貨**；就算今次改動唔影響架構，都要喺回覆最後明講一句「已核對 `ARCHITECTURE.md`，今次改動無需更新地圖」，確保唔會淨係顧住改 Code 而遺忘維護地圖。

---

## 一、架構鐵律（改任何 Code 之前必讀）

1. **平鋪根目錄**：全部 14 個專案檔案（12 個 App 執行檔 ＋ `HW_SOP.html` ＋ `database_rules.json`）放喺同一個資料夾（唔開 `js/` 或 `css/` 子資料夾），方便 GitHub 網頁版一次過手動上傳。
2. **跨模組通訊規範**：新功能共用函數統一掛喺 `window.APP`；現有架構同時保留專責橋接物件（`window.bookAI`、`window.__bkPlusHost`、`window.__PLUS_BLOCKS`、`window.__aiStoryHost`）以及一批 `core.js` 頂層全域函數（見第三節）。嚴禁跨 IIFE 直接呼叫未掛出嘅區域函數，亦嚴禁隨便將 `core.js` 頂層函數收埋入 IIFE。
3. **訪客模式雙重保護（`body.readonly`）**：Charlotte 使用嘅訪客模式同家長共用同一個 Firebase UID，所以「只讀／限制寫入」靠 CSS 隱藏 ＋ JS 寫入閘口（`APP.guestBlockSave`、`ownerOnly`、`kidWrite`）雙重把關（詳見第四節鏈 C）。
4. **純文字規格獨立封箱**：`personas.js` 同 `plus-blocks.js` 係純文字 Prompt 規格，修改語氣或規則時只改對應檔案，但**新增常數或書種規則時必須同步檢查程式端消費點**（詳見第四節鏈 B）。
5. **版本號與快取刷新規則（極易漏改，必看）**：
   * 全站版本號：`BUILD = "2026-12-16b"`（定義於 `core.js` 第 8 行）。
   * 學霸引擎版本號：`PLUS_BUILD = "2026-12-16c"`（定義於 `plus-studio.js` 第 8 行）。
   * **邊啲檔點樣清快取（iPad Safari 特別食快取）：**
     * **靜態載入 9 檔**（`styles.css`、`core.js`、`personas.js`、`ai-core.js`、`hw-planner.js`、`chat-todo.js`、`s2t.js`、`hub-story.js`、`book-reader.js`）：改任何一個檔，都必須同步升 **`index.html` 對應 `<link>`／`<script src="...?v=...">`** 同 **`core.js` 嘅 `BUILD`**。
     * **`plus-blocks.js`（特別陷阱！）**：由 `book-reader.js` 嘅 `bkLoadPlusStudio()` 用 `plus-blocks.js?v=<BUILD>` 懶載入。**改咗 `plus-blocks.js` 一定要一齊升 `core.js` 嘅 `BUILD` 同 `index.html` 嘅 `core.js?v=`**，否則 Safari 會載入舊版 `plus-blocks.js`，新常數會靜靜雞變空字串！
     * **`plus-studio.js`**：由 `book-reader.js` 用 `plus-studio.js?v=Date.now()` 懶載入，單獨上傳重整即生效，但仍要升檔案內嘅 `PLUS_BUILD` 方便審查報告核對版本。
6. **地圖與程式碼雙向同步**：每次修改程式碼都必須檢查本檔有冇需要跟進（見第六節第 1 條）。

---

## 二、全站檔案地圖與載入次序（共 14 檔）

### 1. 主頁骨架、外觀與配套文件
| 檔案 | 大細 | 職責、核心結構與版本定位 |
|---|---:|---|
| `index.html` | ~84 KB | 純 HTML 介面骨架、所有彈窗（Modal）結構、第 12 行 `styles.css?v=` 及第 1073–1080 行依序載入 JS（含 `?v=` 版本參數）。不含業務邏輯。 |
| `styles.css` | ~105 KB | 全站樣式、日／週／月／年行事曆排版、訪客模式（`body.readonly`）隱藏規則、iPad／手機響應式設計。 |
| `HW_SOP.html` | ~49 KB | 課後功課操作手冊（由 `index.html` 課後功課分頁「📘 SOP」掣開啟）。改動功課引擎或增減功課介面掣時須同步更新。 |
| `database_rules.json` | ~1 KB | Firebase Realtime Database 安全規則（9 個平行節點）。註：`core.js` 頂部註解曾寫成 `database.rules.json`，以實際檔名 `database_rules.json` 為準。 |

### 2. 核心基座（按 `index.html` 載入次序）
| 載入序 | 檔案 | 大細 | 職責、核心模組與主要函數 |
|---:|---|---:|---|
| 1 | `core.js` | ~220 KB | **行事曆核心、底層儲存與共用工具**<br>• 全站版本常數：`BUILD`（第 8 行，同時控制 `plus-blocks.js` 快取）<br>• Firebase Auth & RTDB 同步（`save`, `loadFromFirebase`, `sanitizeState`）<br>• 平行雲端與本機儲存：`LocalStore`, `ThinkStore`（IndexedDB）, `ThinkCloud`, `LogCloud`, `CostCloud`<br>• 自動維護與垃圾桶：`archiveOldEvents`, `hwGcOrphans`, `fixBadEndTimes`, `evTrash`<br>• 行事曆、模板樹與全站操作：`renderCal`, `renderDay/Week/Month/Year`, `renderTree`, `openEvent`, `openTpl`, `btnBulk`（批量計劃）, `runSearch`（全站搜尋）, JSON 匯出／匯入<br>• 關鍵字上色與顯示層篩選：`kwHtml`, `kwList`, `kwFilter`, `kfApply`, `kfSave`<br>• 兒童自主排程、打卡與教具圓鐘：`kidOpen`, `kidSave`, `kidOpenForHw`, `kidPointAdd`, `kidNowOpen`, `kidClockSVG`<br>• 訪客模式與寫入閘：`APP.guestBlockSave`, `ownerOnly`, `kidWrite`, `toast`, `applyGuestUI`<br>• 全站共用 UI 工具：`admBar`/`admCompact`/`admFoldHead`（管理表搜尋摺疊）、`mdToHtml`/`htmlToMd`（Markdown 轉換）、`modalX`（彈窗 `✕`）、`mkSpkBtn`（小喇叭）、`enterSends`/`enterHint`<br>• 媒體防熄屏保險與用量估算：`stopAllMedia`, `mediaCheck`, `costRecord`, `renderCost`, `fillCost` |
| 2 | `personas.js` | ~98 KB | **AI 人格純文字規格**<br>• `PERSONA_KID`（Charlotte 訪客模式規則）<br>• `PERSONA_PARENT`（家長顧問模式規則）<br>• `isGuestNow`, `personaBlock`, `personaPlanNote`（掛於 `APP`） |
| 3 | `ai-core.js` | ~143 KB | **全站共用 AI 引擎、設定與語音**<br>• AI 連線與容錯：`callAI`, `callAIJSON`, `grabJSON`, `readAIStream`, `netProbe`, `aiCancel`<br>• Data Log 與 Undo/Redo：`logPush`, `ensureAI`, `diffSnap`, `doUndo`, `doRedo`, 包裝 `save()`<br>• 設定、關鍵字篩選介面與自檢：`openSet`, `selfCheck`, `visSelfTest`, `renderKw`, `renderKf`<br>• 廣東話語音朗讀（Web Speech + Azure）：`ttsSpeak`, `ttsStop`, `azureSpeak`, `webSpeak`, `makeTTSBtn`<br>• 串流畫面與複製：`makeStreamView`, `makePlanStream`, `copyPlainText`, `mdToWhatsApp`, `mdToWordHtml`<br>• 註冊 `window.APP` 核心接口與 `window.__aiStoryHost` |
| 4 | `hw-planner.js` | ~170 KB | **課後功課引擎與 AI 排程**<br>• 課後功課自動推算：`homeworkBoard`, `pendingHomework`, `renderHw`, `hwSchedule`, `hwTick`<br>• 班別總覽與組合拳：`renderHwCourses`, `detectBundle`, `hwGenNext`, `hwSyncDrafts`, `renderHwRules`<br>• AI 排程介面：`openAI`, `switchTab`, `doSend`, `ctxText`, `renderItems`<br>• Data Log 版面與單條還原：`renderLog`, `revertLog`<br>• General Rules（含鎖區保護）：`genRules`, `loadRules`, `splitLockedRules` |
| 5 | `chat-todo.js` | ~245 KB | **傾偈、查資料、相機睇相、待辦、兒童輔助與睇書 AI 橋接**<br>• 自由傾偈與匯出：`chatSend`, `renderChat`, `guestChatsInRange`, `buildGuestChatMd`, `buildCurrentChatMd`<br>• 上網與記憶工具：`lookupWiki`, `lookupFandom`, `lookupWeb`, `lookupRead`, `lookupLog`<br>• 睇相轉文字省錢抄寫線與關聯判斷：`imgDecide`（三層判斷）, `imgEnsureTr`, `imgTranscribe`, `[[LOOKAGAIN]]`, `[[NAME]]`（`nickGet`/`nickSet` 暱稱記憶）<br>• 相機、剪相與額度守門：`openCam`, `snapCam`, `cropOpen`, `callVision`, `camGate`, `camQuota`<br>• 待辦（通告拆解與去重）：`renderTodo`, `tdRun`, `tdParseOne`, `tdSim64`（SimHash 去重）, `tdExport`, `NoticeCloud`<br>• 兒童輔助與介面補強：`hpOpen`（❓ 我唔識撳 / `KID_HELP`）、`trRender`（🗑 垃圾桶）、`uiExtras`（多窗自動補 `✕` 同喇叭）<br>• 睇書補圖與問答 Prompt：`VIS_BOOK_SYS`（方案 C 雙源校對＋表格行列與練字組數）、`SYS_BOOK_TALK`、`SYS_BOOK_SEE`<br>• 睇書 AI 橋接：`window.bookAI`（`desc`, `ask`, `quota`, `setCap`, `_plusHost`, `plus`） |

### 3. 獨立擴充功能模組（接續載入）
| 載入序 | 檔案 | 大細 | 職責、主要入口與橋接位 |
|---:|---|---:|---|
| 6 | `s2t.js` | ~23 KB | **簡轉繁與兒童輸出淨化**<br>• `window.S2T_MAP`（簡轉繁字表，同時供 `plus-studio.js` `plusSimpHits` 機檢用）<br>• `window.s2tPure`（純繁簡字轉換，唔改詞彙，供 `chat-todo.js` 補圖清洗與 `plus-studio.js` `plusTidy` 用）<br>• `window.kidClean`, `window.isJunkReply` |
| 7 | `hub-story.js` | ~186 KB | **學習角、聽故事、清單、🆘 搵爹哋**<br>• 學習角與內嵌視窗：`hubModal`, `hubEditModal`, `hubView`/`hvFrame`（iframe 瀏覽器）<br>• 聽故事完整系統：`storyBoot`, `storyModal`, `storyAdmin`, `stBanner`（新故事頂部橫額）, `stBrief`（生活情況轉提示詞，不落地抹除）, `stSyl`（課程框架與課本事實依據）, `stTalk`（故事互動問答）, 故事 `.md` 匯出<br>• 清單系統：`listBoot`, `listModal`（Charlotte 可自建／剔選，不可改爹哋清單）, 清單 `.md` 匯出<br>• 即時通訊：🆘 搵爹哋（`sosFab`, `sosPanel`, `__sosRoleChanged`, `__sosPrefill`） |
| 8 | `book-reader.js` | ~211 KB | **📕 睇書閱讀器、雙源補圖與學霸懶載入**<br>• 閱讀器與外部依賴：動態載入 `pdf.js 3.11.174` CDN、`bkReader`, `bookRenderShelf`、PDF 翻頁／縮放／旋轉、單頁存圖（`bkSave`）、`BkDone`（已睇完）、`BkTeach`（🙋 請爹哋教）、逐版停留計時與記錄匯出（`bkLogExport`）<br>• 錄音播放與診斷：普通／學霸雙軌字幕同步、`openBookAudioDiag`、Web Audio 強制播放兜底（解 iPad Safari 冇聲）<br>• 方案 C 補圖調度：`bkPdfText`（抽 PDF 原生文字層）、`bkDescOne`（無 `text.md` 時傳 `pdfText` 給 `bookAI.desc` 做雙源校對）、`bkTextMd`（匯出 `text.md`）、`bkNoteOld` / `bkNoteBad`<br>• 學霸稿橋接與懶載入：`window.__bkPlusHost`、`bkLoadPlusStudio()`（按 `BUILD` 載入 `plus-blocks.js`，按 `Date.now()` 載入 `plus-studio.js`） |
| 按需 | `plus-blocks.js` | ~105 KB | **🎓 學霸稿純文字規則與樣板（掛載 `window.__PLUS_BLOCKS`）**<br>• 基礎規格：`PLUS_B01`～`PLUS_B12`（含 `PLUS_B11` 去答案化、`PLUS_B12` 英文科）<br>• 擴充規格：`PLUS_B13`（教練合一學習冊 `hybrid` 去答案化界線）、`PLUS_B14`（全書升層節制與 L 自評頁收網）<br>• 普通稿規格：`PLUS_N00`, `PLUS_N03`, `PLUS_N09`、`PLUS_CHARS`（常用漢字表） |
| 按需 | `plus-studio.js` | ~248 KB | **🎓 學霸稿／普通稿生成、機檢、AI 評審與 YOLO 工作台（`PLUS_BUILD`）**<br>• 解包 `window.__PLUS_BLOCKS`，透過 `_AH`（`bookAI._plusHost`）、`_BH`（`__bkPlusHost`）與 `APP.callAI` 運作，掛載 `window.bookAI.plus` 與 `window.__plusStudioOpen`<br>• 各科補充塊：`PLUS_STORY`、`PLUS_WRITING_NORM`/`PLUS_WRITING_PLUS`、`PLUS_HUM_WORK`<br>• 穩定性與工具：多線併發與限流／斷網自動等待續傳（`plusRun`, `plusWaitOut`, `plusPatient`）、內容審查四級降級（`plusSafeAsk`）、繪本孖頁檢查（`plusPairCheck`）、兩姊妹歲數年級自動計算（`plusKidsFromRules`, `plusReaderText`）、對照 GitHub 安全清走 Firebase 草稿（`plusCleanOpen`）、無壓縮 `.zip` 審查包打包器（`plusBundle`, `bkZip`） |

---

## 三、跨模組橋接合約與隱性全域依賴（重構禁區）

### 1. 顯式掛載橋接
| 提供方 | 全域掛載點 | 主要成員 | 消費方 |
|---|---|---|---|
| `core.js` | `window.APP` | `BUILD`, `PIC_MAX_CH`, `save`, `guestBlockSave`, `uid`, `fmtDate`, `renderCal`, `adm*`, `stopAllMedia` | 所有模組 |
| `ai-core.js` | `window.APP` / `window.__aiStoryHost` / `window` | `callAI`, `callAIJSON`, `grabJSON`, `ttsSpeak`, `logPush`, `cfg`, `__onStateLoaded`, `__aiLogNotify`, `__aiLogReady` | `core.js`, `hw-planner.js`, `chat-todo.js`, `hub-story.js`, `plus-studio.js` |
| `hw-planner.js` | `window` / `window.APP` | `pendingHomework`, `isHwSlot`, `endHHMM`, `renderHw` | `core.js`, `chat-todo.js` |
| `chat-todo.js` | `window.bookAI` | `desc`, `ask`, `quota`, `setCap`, `_plusHost`, `copyBtn`, `plus`（由 `plus-studio.js` 填入） | `book-reader.js`, `plus-studio.js` |
| `s2t.js` | `window` | `S2T_MAP`, `s2tPure`, `kidClean`, `isJunkReply` | `chat-todo.js`, `plus-studio.js`, `hub-story.js` |
| `hub-story.js` | `window` | `storyBoot`, `storyRenderKid`, `storyAdminOpen`, `storyCloseRead`, `storyPublic`, `storyMsgBox`, `stBriefWipe`, `listBoot`, `__sosRoleChanged`, `__sosPrefill` | `core.js`, `hw-planner.js`, `chat-todo.js` |
| `book-reader.js` | `window.__bkPlusHost` / `window` | `bkPdfText`, `bkDescOne`, `bkDescIn`, `bkTxtIn`, `bkNoteBad`, `bkNoteText`, `bkTextMd`, `bkPageJpeg`, `BookCloud`, `PLUS_LIVE`, `bookAdminOpen`, `bookRenderShelf`, `bookCloseReader`, `bookReaderOpen`, `openBookAudioDiag` | `plus-studio.js`, `hub-story.js`, `ai-core.js` |
| `plus-blocks.js` | `window.__PLUS_BLOCKS` | `PLUS_B01`～`PLUS_B14`, `PLUS_N00/N03/N09`, `PLUS_CHARS` | `plus-studio.js` |
| `plus-studio.js` | `window.bookAI.plus` / `window.__plusStudioOpen` | `plan`, `units`, `detect`, `normal`, `card`, `cardFix`, `script`, `review`, `fix`, `check`, `normCheck`, `tidy`, `exportTxt` | `book-reader.js` |

### 2. `core.js` 頂層裸全域依賴（切勿隨便收進 IIFE 或改名）
以下變數／函數位於 `core.js` 頂層全域作用域，被其他模組直接呼叫（冇經 `APP.`）：
* **全域狀態與 Firebase 實例**：`state`, `auth`, `db`, `currentUser`, `dbRef`, `LogCloud`, `CostCloud`, `ThinkStore`, `ThinkCloud`
* **`ai-core.js` 直接用**：`kwHtml`, `kwList`, `kfSave`, `mdToHtml`, `toast`
* **`hw-planner.js` 直接用**：`allTasks`, `enterSends`, `kidOpenForHw`, `mkSpkBtn`
* **`chat-todo.js` 直接用**：`enterHint`, `enterSends`, `mdToHtml`, `mkSpkBtn`, `modalX`, `saveThink`, `thinkCounts`, `thinkMapMerged`
* **`hub-story.js` 直接用**：`applyGuestUI`, `enterSends`, `saveThink`
* **`book-reader.js` 直接用**：`modalX`

---

## 四、跨檔案連動鏈與精準定位表（防止改漏關聯位置）

### 鏈 A：方案 C「PDF 雙源補圖 → 全書正文正本 → 寫稿與機檢」
改動任何關於「睇圖抄字、表格行列、練字格數、簡體清洗、字數統計、白名單」時，必須沿呢條鏈核對全部 4 個檔：
1. **`book-reader.js`**：`bkPdfText(doc, p)`（抽 PDF 原生文字層）→ `bkDescOne()`（無 `text.md` 時傳 `pdfText` 給 `bookAI.desc` 做雙源校對）→ `bkTextMd()`（匯出 `text.md` 優先取睇圖校對筆記）。
2. **`chat-todo.js`**：`VIS_BOOK_SYS`（定義甲／乙／丙三種校對模式＋強制註明表格行列與練字組數）→ `bookAI.desc()`（拼入 `pdfText`，調用 `imgTranscribe()` 後經 `window.s2tPure()` 清洗）。
3. **`s2t.js`**：`S2T_MAP` / `s2tPure`（同時影響補圖清洗、`plus-studio.js` `plusSimpHits` 機檢同 `plusTidy` 自動轉繁）。
4. **`plus-studio.js`**：`plusText(p)`（優先序 `text.md` → `note` → `pdf`）＋ `plusPureText(s)`（剝走 `【幅圖】` 同標題標記；所有字數統計、白名單 `plusBadLatin`/`plusOddChars`、升層查證 `findLiftInBook`、屋企人限額 `plusSibUsed` 都必須用 `plusPureText`）。

### 鏈 B：學霸稿／普通稿「規則 → 出卡 → 補欄 → 寫稿 → 機檢 → 評審 → 修稿」全鏈
新增或調整**書種**（如 `hybrid`）、**去答案化界線**、**禁洩詞**、**升層規則**或**語氣／格式禁區**時，必須沿以下全部環節同步檢查（缺一就會出現「寫稿跟新規則，評審／機檢跟舊規則打自己」）：
1. **規格定義（`plus-blocks.js`）**：`PLUS_B01`～`PLUS_B14`、`PLUS_N00/N03/N09` → **改完必升 `core.js` `BUILD` 及 `index.html` `core.js?v=`！**
2. **解包與認書（`plus-studio.js`）**：檔頭解包 `_B.PLUS_B13`/`B14`、`plusSys()`、`PLUS_ASK_DETECT`、`PLUS_KINDS`、`plusBookHead(ctx)`。
3. **出卡與自動補欄（`plus-studio.js`）**：`PLUS_ASK_CARD` + `plusWorkPart(ctx, 'card')` → `plusCardAfter(p)`（撞詞檢查、精簡卡補欄、`findLiftInBook`、L 頁擋假升層）→ `plusLiftDups()` / `plusLiftFix()`。
4. **寫稿（`plus-studio.js`）**：普通稿（`PLUS_NORM_APP` + `plusNormMsgs` + `plusWorkPart(..., 'norm')` + `plusTail`）；學霸稿（`PLUS_ASK_SCRIPT` + `plusScriptMsgs` + `plusWorkPart(..., 'script')` + `plusTail`）。
5. **機檢與自動整理（`plus-studio.js`）**：`plusTidy()`、`plusNormCheck()`、`plusCheck()`、`plusCommonCheck()`、`plusPthCheck()`、`plusSecretTokens()`、`PLUS_BELOW_RE`。
6. **AI 評審（`plus-studio.js`）**：`PLUS_REVIEW_SYS` + `plusReviewMsgs(ctx)` + `plusReviewPass()`（必傳 `bookKind`、截取 2200 字、`plusPureText` 計字表外、`other` 互相對照）。
7. **AI 修稿（`plus-studio.js`）**：`PLUS_FIX_SYS` + `plusFixMsgs()` + `plusAskFix()`（行文字線 `APP.callAI`）+ `plusRepair()`（含 `isTruncated` 防截斷保護）。
8. **YOLO 總流程順序（`plus-studio.js` `plusYolo()`）**：補圖 → 認書＋筆記 → 計劃 → 普通稿 → **先 AI 評審普通稿** → 出卡（非 L 頁上限 3 條線 → 撞名重出 → L 頁單線壓軸）→ 學霸稿（即寫即修即評）→ 補評 → 審查包（`.zip`）。

### 鏈 C：訪客模式安全閘（`body.readonly`）
新增任何家長專用按鈕、編輯入口或寫入路徑，必須同時檢查：
1. **`styles.css`**：`body.readonly` 隱藏對應按鈕／面板。
2. **`core.js`**：`applyGuestUI()`、`APP.guestBlockSave()`、`ownerOnly()`、`kidWrite()`（唯一允許 Charlotte 寫入自己行程嘅窄口）。
3. **`ai-core.js`**：包裝 `save()` 時必須遵守 `APP.guestBlockSave()`。
4. **`hw-planner.js` / `hub-story.js` / `book-reader.js`**：在 `switchTab`（擋待辦）、`storyAdminOpen`（擋故事管理）、清單編輯權限、睇書管理表入口做二次 JS 攔截。

### 鏈 D：平行雲端節點與主 `state` 剝離／回音接枝
新增獨立雲端節點或改動 `save()` / `logPush()` 時，必須同時檢查：
1. **`database_rules.json`**：新增對應節點 `$uid === auth.uid` 規則（並同步部署至 Firebase Console）。
2. **`core.js`**：`save()` 剝離大物件（如 `ai.log`、`ai.cost.calls`），而 `loadFromFirebase()` 收到雲端回音時必須將記憶體內嘅對應陣列接枝返 `next`，避免抹走資料及打斷 inline 編輯。
3. **`chat-todo.js`**：`guestChatsInRange()` 必須過濾新嘅非對話類 log（如 `list`、`book`、`story`、`hub`），免得污染訪客對話匯出。

### 鏈 E：訪客可見介面與功課功能同步說明
1. 凡新增或改動訪客可見按鈕／操作步驟：`index.html` ＋ `styles.css` ＋ 對應 JS ＋ **`chat-todo.js` 嘅 `KID_HELP`**（視乎需要加落 `uiExtras` 自動補 `✕`）。
2. 凡改動課後功課規則或介面操作：同步更新 **`HW_SOP.html`**。

---

## 五、快速搵檔指南（「想改 X，應該傳邊幾個檔？」）

* **改日／週／月曆顯示、Firebase 同步、兒童時鐘排程、訪客鎖定** → `core.js` ＋ `index.html`（升版本號；涉樣式加 `styles.css`）
* **調教 Charlotte 或家長版 AI 語氣／教學規矩** → `personas.js` ＋ `core.js` ＋ `index.html`
* **修 AI 連線逾時、JSON 解析、Azure/系統語音朗讀、Undo、設定頁** → `ai-core.js` ＋ `core.js` ＋ `index.html`
* **改功課自動派發、班別組合拳、AI 排程 Prompt、General Rules** → `hw-planner.js` ＋ `core.js` ＋ `index.html`（涉操作步驟加 `HW_SOP.html`）
* **改傾偈、上網搜尋、影相／剪相／睇相抄寫線、通告待辦、我唔識撳** → `chat-todo.js` ＋ `core.js` ＋ `index.html`
* **改聽故事、學習角連結、清單、🆘 搵爹哋** → `hub-story.js` ＋ `core.js` ＋ `index.html`
* **改睇書翻頁、錄音播放、字幕、聲音診斷** → `book-reader.js` ＋ `core.js` ＋ `index.html`
* **改補圖雙源校對／睇書問答規則** → `book-reader.js` ＋ `chat-todo.js` ＋ `s2t.js`（如涉正本解析加 `plus-studio.js`）＋ `core.js` ＋ `index.html`
* **只改學霸稿程式邏輯／機檢／評審／YOLO 流程** → 只傳 `plus-studio.js`（自帶 `Date.now()` 清快取，升 `PLUS_BUILD` 即可）
* **改學霸稿純文字規格（`plus-blocks.js`）或新增書種規則** → `plus-blocks.js` ＋ `plus-studio.js` ＋ `core.js` ＋ `index.html`（⚠ 必須升 `BUILD` 先清到 `plus-blocks.js` 快取）
* **新增按鈕或彈窗 HTML** → `index.html` ＋ `styles.css` ＋ 對應功能 JS ＋ `chat-todo.js`（更新 `KID_HELP`）＋ `core.js`（升 `BUILD`）

---

## 六、改 Code 後必對清單（AI 助手交貨前自我核對）

1. **`ARCHITECTURE.md` 同步審查（強制）**：逐項核對今次改動有冇影響版本號、檔案大細、模組職責、跨檔橋接或連動鏈；**有變動就一併輸出更新後嘅 `ARCHITECTURE.md`**，無變動亦要在回覆結尾明講「已核對 `ARCHITECTURE.md`，無需更新」。
2. **快取版本號核對**：改咗邊幾個靜態檔，就升 `index.html` 對應 `?v=` 同 `core.js` `BUILD`；改咗 `plus-blocks.js` 必升 `core.js` `BUILD` 及 `index.html` `core.js?v=`；改咗 `plus-studio.js` 必升 `PLUS_BUILD`。
3. **學霸全鏈同步核對**：凡改過書種、去答案化、禁洩、升層或字詞規矩，必檢查 `plus-blocks.js`、`plusWorkPart`、`plusCardAfter`、`plusCheck`/`plusNormCheck`、`PLUS_REVIEW_SYS`/`plusReviewMsgs`/`plusReviewPass`、`PLUS_FIX_SYS` 六個位有冇互相打交。
4. **跨 IIFE 與訪客安全核對**：確認冇直接呼叫另一個檔嘅私有函數；新增家長功能必須同時過 CSS `body.readonly` 同 JS 寫入閘口。
5. **說明文件與語法核對**：改咗訪客介面要同步 `KID_HELP`，改咗功課要同步 `HW_SOP.html`；交貨前驗證 JS 零語法錯誤。

---

## 七、Firebase 平行節點、本機儲存與外部依賴

### 1. Firebase 平行節點（對應 `database_rules.json`）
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

### 2. 本機儲存（每部機獨立，唔上雲）
* **IndexedDB**：`diarycal_think`（`ThinkStore`，本機備份 AI 推理過程）。
* **`localStorage`**：API 設定與金鑰（`diarycal_ai_cfg_v1`）、離線行事曆（`diarycal_v1`）、訪客模式狀態（`diarycal_guest_mode`）、左面板與管理表折疊記憶（`diarycal_left_collapsed`、`adm_fold`）、關鍵字篩選（`diarycal_kwfilter_v1`）、每日睇相次數（`diarycal_vision_count`）、學霸併發與自動修稿開關（`plus_lanes`、`plus_autofix`）、睇書 Web Audio 強制播放開關。

### 3. 外部 CDN 與 API 依賴
* **Firebase SDK 8.10.1**（`index.html` 載入）
* **pdf.js 3.11.174**（`book-reader.js` 按需由 CDN 載入）
* **Wikipedia / Fandom MediaWiki API**（`chat-todo.js`，免 Key 跨域查詢）
* **Jina Reader（`s.jina.ai` / `r.jina.ai`）**（`chat-todo.js`，需填 Jina Key）
* **Microsoft Azure Speech TTS**（`ai-core.js`，可選填 Key，預設用瀏覽器內置語音）
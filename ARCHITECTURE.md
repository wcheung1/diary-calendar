# 屋企行事曆（Diary Calendar）全站架構與改 Code 導航地圖

> **給新對話的 AI 助手（必讀鐵律）：**
> 呢個係一個純靜態前端網頁（部署喺 GitHub Pages，全部檔案平鋪喺根目錄，冇 build tool、冇打包器）。
> 睇完呢份地圖之後，**只係需要叫用戶上傳同今次改動有關嘅 1–4 個檔案**，同時必須按「**四、跨檔案連動鏈**」同「**七、改 Code 後必對清單**」逐項核對。
> **⚠ 強制要求：每次修改任何程式碼、規則或介面，交貨前都必須審查並同步更新本檔（`ARCHITECTURE.md`），唔可以淨係改 Code 唔更新地圖！**

---

## 一、架構鐵律（改任何 Code 之前必讀）

1. **平鋪根目錄**：全部 14 個核心與輔助檔案（12 個執行檔 ＋ `HW_SOP.html` ＋ `database_rules.json`）放喺同一個資料夾，方便 GitHub 網頁版一次過手動上傳。
2. **命名空間與隱性頂層全域（極重要）**：跨模組主要透過 `window.APP`、`window.bookAI`、`window.__bkPlusHost`、`window.__PLUS_BLOCKS`、`window.__aiStoryHost` 接駁；但 `core.js` **冇包 IIFE**，佢頂層嘅 `state`、`auth`、`db`、`currentUser` 以及部分裸全域函數會被其他檔案直接呼叫（見第三節），嚴禁隨意將 `core.js` 包入 IIFE 或改名。
3. **訪客模式雙重保護（`body.readonly`）**：Charlotte 使用嘅訪客模式同家長共用同一個 Firebase UID，所以「只讀／限制寫入」靠 CSS 隱藏 + JS 寫入閘口（`APP.guestBlockSave`、`ownerOnly`、`kidWrite`）把關。
4. **純文字規格獨立封箱**：`personas.js` 同 `plus-blocks.js` 係純文字 Prompt 規格，修改語氣或規則時只改對應檔案，但**新增常數或書種規則時必須同步檢查程式端消費點**（見第四節）。
5. **版本號與快取刷新規則（極易漏改，必看）**：
   * 全站版本號：`BUILD = "2026-12-19c"`（定義於 `core.js` 第 8 行）。
   * 公開分享站版本號：`SHARE_BUILD = "2026-12-19c"`（定義於 `share/index.html` 內嵌腳本頂部）。
   * 學霸引擎版本號：`PLUS_BUILD = "2026-12-17b"`（定義於 `plus-studio.js` 第 8 行）。
   * **邊啲檔點樣清快取（iPad Safari 特別食快取）：**
     * **靜態載入 9 檔**（`styles.css`、`core.js`、`personas.js`、`ai-core.js`、`hw-planner.js`、`chat-todo.js`、`s2t.js`、`hub-story.js`、`book-reader.js`）：改任何一個檔，都必須同步升 **`index.html` 對應 `<link>`／`<script src="...?v=...">`** 同 **`core.js` 嘅 `BUILD`**。
     * **`plus-blocks.js`（特別陷阱！）**：由 `book-reader.js` 嘅 `bkLoadPlusStudio()` 用 `plus-blocks.js?v=<BUILD>` 懶載入。**改咗 `plus-blocks.js` 一定要一齊升 `core.js` 嘅 `BUILD` 同 `index.html` 嘅 `core.js?v=`**，否則 Safari 會載入舊版 `plus-blocks.js`，新規則靜靜雞唔生效！
     * **`plus-studio.js`**：由 `book-reader.js` 用 `plus-studio.js?v=Date.now()` 懶載入，單獨上傳重整即生效，但仍要升檔案內嘅 `PLUS_BUILD` 方便審查報告核對版本。

---

## 二、檔案地圖與載入次序（共 14 檔：12 執行檔 ＋ 2 配套檔）

### 1. 主頁骨架、外觀與配套文件
| 檔案 | 大細 | 職責、核心結構與版本定位 |
|---|---:|---|
| `index.html` | ~89 KB | 純 HTML 介面骨架、所有彈窗（Modal）結構（含學習角 `.md` 匯入預覽與語法檢查彈窗 `#hubImportModal`）、載入 Firebase SDK 8.10.1、第 12 行 `styles.css?v=` 及第 1140–1147 行依序載入以下 JS（含 `?v=` 版本參數）。不含業務邏輯。 |
| `styles.css` | ~112 KB | 全站樣式、日／週／月／年行事曆排版、訪客模式（`body.readonly`）隱藏規則、學習角／睇書／聽故事／清單／待辦／搵爹哋介面與 iPad／手機響應式設計。 |
| `HW_SOP.html` | ~49 KB | 課後功課功能獨立操作手冊（由 `index.html` 課後功課分頁「📘 SOP」掣連結開啟）。改功課流程或按鈕時須同步檢查。 |
| `database_rules.json` | ~2 KB | Firebase Realtime Database 10 個平行節點安全規則正本（含獨立公開「分享站」`diary_calendar_share` 首次認主鎖 `adminUid`＋`public`/`private` 分層）。 |
| `share/index.html` | ~116 KB | **📦 獨立單檔「分享站」（`SHARE_BUILD = 2026-12-19c`，本機檔案亦稱 `share-index.html`）**：免登入公開瀏覽（✨ 精選互動推薦、三層篩選［類型／科目／分類］、編號講數合集摺疊與精簡格、類型徽章、🔊 免費廣東話朗讀、本機已睇標記 `share_seen_v1`、唔裁邊雙聲軌播放器連上下項連播）；管理員首次登入鎖定唯一寫入權限，支援由主 App 學習角一鍵複製連結、匯出 `.md` 及「⬆ 匯入設定 (.md)」（`#mdImportModal`、`shareParseMd`：雙格式互通、逐行語法錯誤／提醒偵測、匯入前自動備份、同網址保留 ID、寫入失敗自動回滾，並嚴格維持公開／私人節點權限分離）。 |

### 2. 核心基座（按 `index.html` 載入次序）
| 載入序 | 檔案 | 大細 | 職責、核心模組與主要函數 |
|---:|---|---:|---|
| 1 | `core.js` | ~221 KB | **行事曆核心、底層儲存與共用元件（頂層全域，無 IIFE）**<br>• 全站版本常數：`BUILD`（第 8 行，同時控制 `plus-blocks.js` 快取）<br>• Firebase Auth & RTDB 同步（`save`, `loadFromFirebase`［內容相同回音唔換 `state` 防孤兒］, `sanitizeState`）<br>• 平行雲端節點與遷移：`LocalStore`, `ThinkStore`（IndexedDB）, `ThinkCloud`, `LogCloud`, `CostCloud`<br>• 自動維護與垃圾桶：`archiveOldEvents`, `hwGcOrphans`, `fixBadEndTimes`, `evTrash`<br>• 行事曆、關鍵字上色／篩選、批量、搜尋與匯出：`renderCal`, `renderDay/Week/Month/Year`, `kwHtml`, `kwFilter`, `kfApply`, `renderTree`, `openEvent`, `openTpl`, `btnBulk`, `runSearch`, JSON 匯出／匯入<br>• 兒童自主排程、打卡與圓鐘：`kidOpen`, `kidSave`, `kidPointAdd`, `kidNowOpen`, `kidClockSVG`<br>• 共用 UI 工具與管理表元件：`mdToHtml`, `htmlToMd`, `modalX`, `mkSpkBtn`, `enterSends`, `admBar`, `admCompact`, `admFoldHead`<br>• 訪客模式與寫入閘：`APP.guestBlockSave`, `ownerOnly`, `kidWrite`, `toast`, `applyGuestUI`<br>• 媒體防熄屏保險：`stopAllMedia`, `mediaCheck`<br>• 用量與餘額估算：`costRecord`, `renderCost`, `fillCost`<br>• 匯出命名空間：`window.APP` |
| 2 | `personas.js` | ~98 KB | **AI 人格純文字規格**<br>• `PERSONA_KID`（Charlotte 訪客模式規則）<br>• `PERSONA_PARENT`（家長顧問模式規則）<br>• `isGuestNow`, `personaBlock`, `personaPlanNote`（掛於 `APP`） |
| 3 | `ai-core.js` | ~143 KB | **全站共用 AI 引擎、設定與語音**<br>• AI 連線、思考深度與容錯：`callAI`, `callAIJSON`, `grabJSON`, `readAIStream`, `netProbe`, `aiCancel`<br>• Data Log 與 Undo/Redo：`logPush`, `ensureAI`, `diffSnap`, `doUndo`, `doRedo`, 包裝 `save()`<br>• 設定、關鍵字 UI 與全機自檢：`openSet`, `selfCheck`, `visSelfTest`, `renderKw`, `renderKf`<br>• 廣東話語音朗讀（Web Speech + Azure）：`ttsSpeak`, `ttsStop`, `azureSpeak`, `webSpeak`, `makeTTSBtn`<br>• 串流畫面與複製：`makeStreamView`, `makePlanStream`, `copyPlainText`, `mdToWhatsApp`, `mdToWordHtml`<br>• 註冊 `window.APP` 核心接口與 `window.__aiStoryHost` |
| 4 | `hw-planner.js` | ~170 KB | **課後功課引擎與 AI 排程**<br>• 課後功課自動推算：`homeworkBoard`, `pendingHomework`, `renderHw`, `hwSchedule`, `hwTick`<br>• 班別總覽與組合拳：`renderHwCourses`, `detectBundle`, `hwGenNext`, `hwSyncDrafts`, `renderHwRules`<br>• AI 排程介面：`openAI`, `switchTab`, `doSend`, `ctxText`, `renderItems`<br>• Data Log 版面、接線與單條還原：`renderLog`, `revertLog`, `__aiLogNotify`, `__aiLogReady`<br>• General Rules（含鎖區保護）：`genRules`, `loadRules`, `splitLockedRules` |
| 5 | `chat-todo.js` | ~245 KB | **傾偈、查資料、相機睇相、待辦、兒童輔助與睇書 AI 橋接**<br>• 自由傾偈、暱稱與匯出：`chatSend`, `renderChat`, `nickGet`/`nickSet`（`[[NAME]]`）, `buildGuestChatMd`, `buildCurrentChatMd`<br>• 上網與記憶工具：`lookupWiki`, `lookupFandom`, `lookupWeb`, `lookupRead`（Jina）, `lookupLog`<br>• 相機、剪相、省錢抄寫線與關聯判斷：`openCam`, `snapCam`, `cropOpen`, `callVision`, `imgDecide`, `imgEnsureTr`（`[[LOOKAGAIN]]`）, `camGate`, `camQuota`<br>• 待辦（通告拆解、SimHash 去重與分析匯出）：`renderTodo`, `tdRun`, `tdParseOne`, `tdSim64`, `tdExport`, `NoticeCloud`<br>• 兒童輔助與彈窗補齊：`hpOpen`（❓ 我唔識撳 / `KID_HELP`）、`trRender`（🗑 垃圾桶）、`uiExtras`<br>• 睇書補圖與問答 Prompt：`VIS_BOOK_SYS`（方案 C 雙源校對＋表格練字細節＋保真 PDF 細字原詞）、`SYS_BOOK_TALK`、`SYS_BOOK_SEE`<br>• 睇書 AI 橋接：`window.bookAI`（`desc`, `ask`, `quota`, `setCap`, `_plusHost`, `plus`） |

### 3. 獨立擴充功能模組（接續載入）
| 載入序 | 檔案 | 大細 | 職責、主要入口與橋接位 |
|---:|---|---:|---|
| 6 | `s2t.js` | ~23 KB | **簡轉繁與兒童輸出淨化**<br>• `window.S2T_MAP`（簡轉繁字表，供 `plus-studio.js` `plusSimpHits` 機檢用）<br>• `window.s2tPure`（純繁簡字轉換，唔改詞彙，供 `chat-todo.js` 補圖清洗與 `plus-studio.js` `plusTidy` 用）<br>• `window.kidClean`, `window.isJunkReply` |
| 7 | `hub-story.js` | ~243 KB | **學習角、聽故事、清單與搵爹哋**<br>• 學習角、內嵌瀏覽框、媒體播放器與設定檔匯出／匯入：`hubModal`, `hubEditModal`, `hubImportModal`, `hubView`/`hvFrame`/`hvMedia`（2026-12-19c 新增管理介面「⬆ 匯入連結設定 (.md)」`hubParseMd`/`hubImpRenderPreview`/`hubImpApply`/`hubDownloadMd`，支援主 App 與分享站雙格式解析、逐行語法錯誤／提醒偵測與複製報告、匯入前自動備份、完整套用保留同網址原 ID 防洗走 `hub_seen_v1` 已睇紀錄及只新增未有網址雙模式；2026-12-19b 編號講數合集摺疊與精簡數字格 `hubSplitSeries`、科目／分類／影片／最近睇過雙層篩選、類型徽章 `hubTypeMeta`、本機已睇小標記 `hub_seen_v1`、檢視器與滿版全螢幕「‹ 上一個／下一個 ›」連播 `hvStepItem`；`hvMediaKind` 自動分流 MP3／MP4 專用播放器：iPad AudioSession、MP3 Web Audio 兜底、MP4 `object-fit:contain` 完整等比縮放＋容器式「⛶ 滿版全螢幕（唔裁邊）」`hvmSetFull`、MP4 `video.audioTracks` 原生多聲軌切換＋同名 `.vocal.mp3` 伴隨音軌同步切換、左右聲道分離輸出；`hubAdd` 預設 `st:"live"` 展開三層摺疊，`hubLive`/`hubUnfold` 防孤兒）<br>• 聽故事全系統：`storyBoot`, `storyModal`, `storyAdmin`、生活轉提示詞（不落地抹除 `stBrief`）、課程框架（`stSyl`）、故事互動傾偈（`stTalk`）、頂部新故事橫額（`stBanner`）、故事 `.md` 匯出<br>• 清單系統：`listBoot`, `listModal`, `listExport`<br>• 🆘 搵爹哋即時留言：`sosFab`, `sosPanel`, `__sosRoleChanged`, `__sosPrefill`（複製掣經 `window.APP.copyPlainText` 兜底） |
| 8 | `book-reader.js` | ~211 KB | **📕 睇書閱讀器、雙源補圖、聲音診斷與學霸懶載入**<br>• 按需載入外部 `pdf.js 3.11.174` CDN；閱讀器與書架：`bkReader`, `bookRenderShelf`（`bkAdd` 自動展開「池＋其他」摺疊，`bkBookLive`/`bkUnfold` 防回音孤兒，避免與走馬燈 `bkLive` 撞名）、翻頁／縮放／旋轉（`BkRot`）、單頁存圖（`bkSave`）、已睇完（`BkDone`）、請爹哋教（`BkTeach`）、停留計時與匯出（`bkLogExport`）<br>• 錄音播放、字幕同步與 Web Audio 強制兜底；聲音診斷：`openBookAudioDiag`<br>• 方案 C 補圖調度：`bkPdfText`, `bkDescOne`, `bkTextMd`, `bkNoteOld`, `bkNoteBad`<br>• 學霸稿橋接與懶載入：`window.__bkPlusHost`、`bkLoadPlusStudio()`（按 `BUILD` 載入 `plus-blocks.js`，按 `Date.now()` 載入 `plus-studio.js`） |
| 按需 | `plus-blocks.js` | ~112 KB | **🎓 學霸稿純文字規則與樣板（v2.0.11，掛載 `window.__PLUS_BLOCKS`）**<br>• 基礎規格：`PLUS_B01`～`PLUS_B12`（含 `PLUS_B11` 去答案化、`PLUS_B12` 英文科）<br>• 擴充規格：`PLUS_B13`（`hybrid` 教練合一界線＋填充陰濕題禁報空橫線＋選項代號／身體安全）、`PLUS_B14`（出卡自洽、L／`lpage` 全單元收網、普通版場景／動作輪換與地道粵語）、`PLUS_B15`（英文工作紙欄二「例句／原則」分流、`avoid` 合理界線、英文停頓節奏範例、多點自然升層與英文禁洩白名單）<br>• 普通稿規格：`PLUS_N00`, `PLUS_N03`, `PLUS_N09`（`hybrid` F 頁放寬至 450 字＋練字頁先空中寫字）、`PLUS_CHARS` |
| 按需 | `plus-studio.js` | ~268 KB | **🎓 學霸稿／普通稿引擎、機檢、AI 評審與 YOLO 工作台（`PLUS_BUILD = 2026-12-17b`）**<br>• 解包 `window.__PLUS_BLOCKS`，經 `_AH`／`_BH`／`APP.callAI` 運作，掛載 `window.bookAI.plus` 與 `window.__plusStudioOpen`<br>• 內含：多線併發與限流自動等待（`plusRun`, `plusWaitOut`, `plusPatient`）、內容審查四級降級（`plusSafeAsk`）、繪本孖頁檢查（`plusPairCheck`）、兩姊妹歲數推算（`plusKidsFromRules`, `plusReaderText`）、各科補充塊（`PLUS_STORY`, `PLUS_WRITING_*`, `PLUS_HUM_WORK`）、英文工作紙詞邊界禁洩＋過密停頓自動清理＋雙 L 頁歸一＋補圖單線重試保底、對照 GitHub 清理草稿（`plusCleanOpen`）與無壓縮 `.zip` 審查包（`plusBundle`, `bkZip`） |

---

## 三、跨模組橋接合約與隱性全域依賴（改名／重構必查）

### 1. 明確掛載橋接表
| 提供方 | 全域掛載點 | 主要成員 | 消費方 |
|---|---|---|---|
| `core.js` | `window.APP` | `BUILD`, `PIC_MAX_CH`, `save`, `guestBlockSave`, `uid`, `fmtDate`, `renderCal`, `adm*` | 所有模組 |
| `core.js` | `window` | `toast`, `stopAllMedia`, `mediaCheck`, `costRecord`, `costLine`, `renderCost`, `fillCost` | `ai-core.js`, `hw-planner.js`, `chat-todo.js`, `hub-story.js`, `book-reader.js` |
| `ai-core.js` | `window.APP` / `window` | `callAI`, `callAIJSON`, `grabJSON`, `ttsSpeak`, `ttsStop`, `logPush`, `nowISO`, `aiCancel`, `__onStateLoaded`, `__aiStoryHost` | `core.js`, `hw-planner.js`, `chat-todo.js`, `hub-story.js`, `book-reader.js`, `plus-studio.js` |
| `hw-planner.js` | `window.APP` / `window` | `ctxText`, `genRules`, `renderHw`, `pendingHomework`, `hwOpenKidSlot`, `isHwSlot`, `endHHMM`, `__aiLogNotify`, `__aiLogReady` | `core.js`, `ai-core.js`, `chat-todo.js` |
| `chat-todo.js` | `window.bookAI` / `window` | `desc`, `ask`, `quota`, `setCap`, `_plusHost`, `copyBtn`, `plus`, `closeCam`, `renderChatTemplates`, `trashRender`, `helpOpen` | `core.js`, `ai-core.js`, `book-reader.js`, `plus-studio.js` |
| `s2t.js` | `window` | `S2T_MAP`, `s2tPure`, `kidClean`, `isJunkReply` | `chat-todo.js`, `hub-story.js`, `plus-studio.js` |
| `hub-story.js` | `window` | `storyBoot`, `storyRenderKid`, `storyAdminOpen`, `storyCloseRead`, `storyPublic`, `storyMsgBox`, `stBriefWipe`, `listBoot`, `__hvStopMedia`, `__sosRoleChanged`, `__sosPrefill`, `__hubStoryReady` | `core.js`, `ai-core.js`, `hw-planner.js`, `chat-todo.js` |
| `book-reader.js` | `window.__bkPlusHost` / `window` | `bkPdfText`, `bkDescOne`, `bkDescIn`, `bkTxtIn`, `bkNoteBad`, `bkNoteText`, `bkTextMd`, `bkPageJpeg`, `BookCloud`, `PLUS_LIVE`, `bookAdminOpen`, `bookRenderShelf`, `openBookAudioDiag` | `ai-core.js`, `hub-story.js`, `plus-studio.js` |
| `plus-blocks.js` | `window.__PLUS_BLOCKS` | `PLUS_B01`～`PLUS_B15`, `PLUS_N00/N03/N09`, `PLUS_CHARS` | `plus-studio.js` |
| `plus-studio.js` | `window.bookAI.plus` / `window` | `plan`, `units`, `detect`, `normal`, `card`, `cardFix`, `script`, `review`, `fix`, `check`, `normCheck`, `tidy`, `exportTxt`, `__plusStudioOpen`, `PLUS_BUILD` | `book-reader.js`, `ai-core.js` |

### 2. `core.js` 頂層裸全域依賴（無經 `APP.` 直接被其他檔呼叫）
* 頂層變數：`state`、`auth`、`db`、`currentUser`、`LogCloud`、`CostCloud`、`ThinkStore`、`ThinkCloud`。
* 被跨檔直接呼叫嘅裸函數：
  * `ai-core.js` → `kwHtml`, `kwList`, `kfSave`, `mdToHtml`
  * `hw-planner.js` → `allTasks`, `enterSends`, `kidOpenForHw`, `mkSpkBtn`
  * `chat-todo.js` → `enterHint`, `enterSends`, `mdToHtml`, `mkSpkBtn`, `modalX`, `saveThink`, `thinkCounts`, `thinkMapMerged`
  * `hub-story.js` → `applyGuestUI`, `enterSends`, `saveThink`
  * `book-reader.js` → `modalX`

---

## 四、跨檔案連動鏈與精準定位表（防止改漏關聯位置）

### 鏈 A：方案 C「PDF 雙源補圖 → 全書正文正本 → 寫稿與機檢」
1. **`book-reader.js`**：`bkPdfText`（抽 PDF 原生文字層）→ `bkDescOne`（無 `text.md` 時送圖＋`pdfText` 給 `bookAI.desc`）→ `bkTextMd`（優先匯出雙源校對正文）。
2. **`chat-todo.js`**：`VIS_BOOK_SYS`（雙源校對＋表格行列／練字組數＋嚴格保真 PDF 細字原詞）→ `bookAI.desc()` 經 `s2tPure` 清洗。
3. **`s2t.js`**：`S2T_MAP` / `s2tPure`（同時影響補圖清洗、`plusSimpHits` 機檢同 `plusTidy` 自動繁化）。
4. **`plus-studio.js`**：`plusText(p)`（`text.md` → 雙源校對筆記 → PDF 原生文字層後備）＋ `plusPureText(s)`（剝走 `【幅圖】` 與標題標記，供字數、白名單、升層查證、屋企人限額使用）。

### 鏈 B：學霸稿／普通稿「規則 → 出卡 → 補欄 → 寫稿 → 機檢 → 評審 → 修稿」全鏈
新增或調整**書種（`hybrid`/`work`）**、**去答案化界線**、**升層收網**、**機檢黑名單**或**語氣／格式禁區**時，必查全鏈：
1. **規格定義（`plus-blocks.js`）**：`PLUS_B01`～`PLUS_B15`、`PLUS_N00/N03/N09` → 改完必升 `core.js` `BUILD` 同 `index.html` `core.js?v=`！
2. **解包、認書與收網（`plus-studio.js`）**：`plusSys()`、`PLUS_ASK_DETECT`（統一標註 `PDF 第 N 版`）、`plusBookHead()`（掛載 `PLUS_B13`、`PLUS_B15`［英文工作紙］、`PLUS_HUM_WORK`、`PLUS_WRITING_*`、`PLUS_STORY`）、`plusDoPlan()`（雙 L 頁自動歸一標記 `subL`）、`plusIsWrapPage(p)`、`plusCtx()`（L 頁及 `unit.lpage === p` 載入 `unitBase`）、`plusPageCtx()`（區分全單元收網頁 `lpage` 與分項自評 `subL`）。
3. **出卡、本機自洽與自動補欄（`plus-studio.js`）**：
   * `PLUS_ASK_CARD` + `plusWorkPart(ctx, 'card')` + `plusMarkerFor`（英文書分流例句標記 `PLUS_MARKS_EN_MODEL` 與策略原則標記 `PLUS_MARKS_EN_RULE`）。
   * `plusCardAfter(p)`：先自動過濾英文單一功能詞 `secret`，再核對（1）精簡卡補齊 `avoid`/`deans`、（2）`answer` 與 `secret` 詞邊界禁撞詞、（3）`findLiftInBook` 中英文全書文字查證＋收網頁擋走假升層、（4）`hybrid`/`work` 陰濕題禁點名報空橫線答案、（5）`traps`/`answer` 撞自身 `avoid` 例句、（6）費曼實物防撞景與防虛構屋企人。
   * `plusLiftFix()`：中英文升層撞名重出卡（`plusLiftKey` 支援英文術語，非收網頁嚴格去重）＋ 併發後補查費曼撞景換景。
4. **寫稿與輪換（`plus-studio.js`）**：`plusNormMsgs`（`plusNormStyleNote` 同時支援中文生活場景輪換與英文開場多樣化／空中寫字限次）＋ `plusScriptMsgs`（帶 `plusTail`、`plusWorkPart`、`plusMemPart`）。
5. **機檢與整理（`plus-studio.js`）**：`plusTidy()`（轉繁、`。。。`、清 Markdown、規範「打鈎→打勾」、英文過密行尾 `...` 自動轉句號）；`plusCheck()` / `plusNormCheck()`（`plusSecretHit` 英文詞邊界比對、`PLUS_EN_SECRET_STOP` 過濾單一功能詞與跨頁純功能詞短語、`PLUS_PRAISE_LEK_RE`、`PLUS_PRAISE_SMART_RE`、原書「總結」豁免、`PLUS_BELOW_RE`、`plusNormLimit`、`PLUS_CHARS_EXT`）。
6. **AI 評審與假警報過濾（`plus-studio.js`）**：`PLUS_REVIEW_SYS`（劃清 `avoid` 只禁趣味包裝／口訣／具體例子，唔誤殺核心文法與先講後寫習慣）+ `plusReviewMsgs()` + `plusReviewPass()`（傳入 `bookKind`、`prevLifts` 前頁已教升層總帳、`wrapUpNote`、2200 字原文、`other` 對照、`plusPureText` 白名單）；`plusSplitScript()` 過濾空 `fix`（「冇。」）；`plusNoteAsks()` 過濾已自決假紅旗。
7. **AI 修稿與 YOLO 順序（`plus-studio.js`）**：`plusAskFix()`（文字線 `APP.callAI` 唔燒睇相額度）＋ `plusRepair()`（含防截斷保護）；YOLO 順序：補圖（失敗頁自動單線重試一次＋PDF 原生文字層保底）→ 認書＋筆記 → 計劃（`units` 用輕量思考＋雙 L 頁歸一）→ 普通稿 → **先評審普通稿** → 出卡（非收網頁上限 3 條線 → 中英文升層＋費曼撞景修補 → `lpage` 收網頁最後單線出卡）→ 寫學霸稿（即寫即修即評）→ 補評 → 打包審查包（`.zip`）。

### 鏈 C：訪客模式安全閘（`body.readonly`）
橫跨 `styles.css`（隱藏按鈕與設定）→ `core.js`（`APP.guestBlockSave`, `ownerOnly`, `kidWrite`）→ `ai-core.js`（包裝 `save()`）→ `hw-planner.js`（`switchTab` 擋待辦）→ `hub-story.js`（故事管理／清單寫入限制）→ `book-reader.js`（管理表二次攔截）。

### 鏈 D：平行雲端節點與主 `state` 剝離／回音接枝
`core.js` 嘅 `save()` 會淺複製並剝走 `state.ai.log` 同 `state.ai.cost.calls`；`loadFromFirebase()` 收到雲端回音時必須接枝返記憶體，且 `same === true` 時唔覆寫 `state`（避免自己 save 回音將編輯格閉包變孤兒）。另所有表單／管理表編輯點（`kidLive`、`tplSave`、`hubLive`、`bkBookLive`、`renderKw`、`renderHwRules`、`tdEdit`/`tdNotices`）均改用即時實物查找。同時 `chat-todo.js` 嘅 `guestChatsInRange()` 負責將非對話類 log（`list`, `book` 非 `ask`, `story` 非對話, `hub`）擋喺訪客對話匯出之外。

### 鏈 E：新增／改動訪客介面或功課功能嘅說明同步
凡改動訪客可見按鈕或操作流程 → 同步更新 `chat-todo.js` 嘅 `KID_HELP`（有新彈窗視乎需要加落 `uiExtras` 補 `✕`）；改動課後功課介面或邏輯 → 同步檢查 `HW_SOP.html`；新增 Firebase 根節點 → 同步更新 `database_rules.json` 同 `core.js` 頂頭規則文件。

### 鏈 F：學習角與公開分享站 `.md` 連結設定互通與語法偵測（2026-12-19c）
主 App 學習角（`index.html` `#hubImportModal` ＋ `hub-story.js` `hubParseMd`／`hubImpRenderPreview`／`hubImpApply`）與公開分享站（`share/index.html` `#mdImportModal` ＋ `shareParseMd`／`mdImpRenderPreview`／`mdImpApply`）共用同一套 `.md` 雙格式解析與校驗規格：
1. **雙格式兼容**：同時解析主 App 階層格式（`## ▶ 出咗街／⏸ 池／📦 封存` → `### 科目` → `**分類**` → `- 標題　<網址>`）與分享站扁平格式（`- [科目 / 分類] 標題 <網址>`），並支援 UTF-8 BOM 及含空格／中文／Emoji 嘅網址。
2. **逐行語法偵測**：預覽前先報出行號、原因與原文——區分「❌ 語法錯誤」（無法識別狀態標題、未閉合 `**分類**`、缺 `< >` 或 `[ ]` 不配對、網址後多餘文字、`urlProblem()` 非法協定或 `github.com` 倉庫網址、空白標題、孤立無效行）與「⚠ 提醒」（未知科目暫歸「其他」、重複網址略過、區塊標題條數與實測不符、未設狀態預設出街），並支援複製檢查報告。
3. **安全套用與連動注意事項**：
   * 完整套用模式會按網址對齊並**保留原有項目 `id`**，避免洗走本機 `hub_seen_v1`／`share_seen_v1` 已睇標記；匯入前預設自動下載舊版 `.md` 備份。
   * 凡日後修改 `SUBJ` 五科清單、`HUB_ST` 三狀態或 `urlProblem()` 規則，必須**同時檢查 `hub-story.js` 與 `share/index.html` 兩邊**；分享站寫入時 `saveAdminItems()` 必須繼續只將 `st === 'live'` 且合法項目寫入 `public/links`，確保 `pool`/`arch` 留喺 `private/items`。

---

## 五、外部依賴與本機儲存一覽

* **外部 CDN／API**：
  * Firebase JS SDK `8.10.1`（`gstatic.com`，載於 `index.html`）
  * PDF.js `3.11.174`（`cdnjs.cloudflare.com`，由 `book-reader.js` 撳開睇書先動態載入）
  * Wikipedia / Fandom MediaWiki API、Jina Reader（`s.jina.ai` / `r.jina.ai`）、Azure Speech TTS（`chat-todo.js` / `ai-core.js`）
* **本機儲存（唔上雲、逐部機獨立）**：
  * IndexedDB：`diarycal_think`（`ThinkStore`，AI 內部推理本機備份）
  * `localStorage`：API Key 與設定（`diarycal_ai_cfg_v1`）、訪客狀態（`diarycal_guest_mode`）、左欄摺合（`diarycal_left_collapsed`）、關鍵字篩選（`diarycal_kwfilter_v1`）、管理表摺合（`adm_fold`）、學習角與分享站已睇標記（`hub_seen_v1`, `share_seen_v1`）、每日睇相次數（`diarycal_vision_count`）、學霸線數／自動修正（`plus_lanes`, `plus_autofix`）、離線主 state（`diarycal_v1`）。

---

## 六、快速搵檔指南（「想改 X，應該傳邊幾個檔？」）

* **改日／週／月曆顯示、Firebase 同步、兒童時鐘排程、訪客鎖定** → `core.js` ＋ `index.html`（涉樣式加 `styles.css`）
* **調教 Charlotte 或家長版 AI 語氣／教學規矩** → `personas.js` ＋ `core.js` ＋ `index.html`
* **修 AI 連線逾時、JSON 解析、Azure/系統語音朗讀、Undo、設定頁** → `ai-core.js` ＋ `core.js` ＋ `index.html`
* **改功課自動派發、班別組合拳、AI 排程 Prompt、General Rules** → `hw-planner.js` ＋ `core.js` ＋ `index.html`（涉操作說明加 `HW_SOP.html`）
* **改傾偈、上網搜尋、影相／剪相／睇相額度、通告待辦、我唔識撳** → `chat-todo.js` ＋ `core.js` ＋ `index.html`
* **改聽故事、學習角連結（含 `.md` 匯出／匯入）、清單、🆘 搵爹哋** → `hub-story.js` ＋ `core.js` ＋ `index.html`
* **改獨立公開分享站（版面、播放器、管理面板或 `.md` 匯出／匯入）** → `share/index.html`（單檔部署，升 `SHARE_BUILD` 即可；如改科目／解析規則須同步檢查 `hub-story.js`，如涉權限規則同步改 `database_rules.json`）
* **改睇書翻頁、錄音播放、字幕、聲音診斷** → `book-reader.js` ＋ `core.js` ＋ `index.html`
* **改補圖雙源校對／睇書問答規則** → `book-reader.js` ＋ `chat-todo.js` ＋ `s2t.js`（如涉正本解析加 `plus-studio.js`）＋ `core.js` ＋ `index.html`
* **只改學霸稿程式邏輯／機檢／評審／YOLO 流程** → 只傳 `plus-studio.js`（自帶 `Date.now()` 清快取，升 `PLUS_BUILD` 即可）
* **改學霸稿純文字規格（`plus-blocks.js`）或新增書種規則** → `plus-blocks.js` ＋ `plus-studio.js` ＋ `core.js` ＋ `index.html`（⚠ 必升 `BUILD` 先清到 `plus-blocks.js` 快取）
* **新增按鈕或彈窗 HTML** → `index.html` ＋ `styles.css` ＋ 對應功能 JS ＋ `chat-todo.js`（更新 `KID_HELP`）＋ `core.js`（升 `BUILD`）

---

## 七、改 Code 後必對清單（AI 助手交貨前自我核對）

1. **快取版本號核對**：改咗邊幾個靜態檔，就升 `index.html` 對應 `?v=` 同 `core.js` `BUILD`；改咗 `share/index.html` 必升 `SHARE_BUILD`；改咗 `plus-blocks.js` 必升 `core.js` `BUILD` 及 `index.html` `core.js?v=`；改咗 `plus-studio.js` 必升 `PLUS_BUILD`。
2. **學霸全鏈同步核對**：凡改過書種、去答案化、禁洩、升層收網或字詞規矩，必檢查 `plus-blocks.js`、`plusWorkPart`、`plusCardAfter`、`plusCheck`/`plusNormCheck`、`PLUS_REVIEW_SYS`/`plusReviewMsgs`/`plusReviewPass`、`PLUS_FIX_SYS` 六個位有冇互相打交。
3. **跨 IIFE 與裸全域核對**：確認冇直接呼叫另一個 IIFE 嘅私有函數，亦冇破壞 `core.js` 頂層裸全域依賴（見第三節）。
4. **說明與規則同步核對**：訪客可見改動同步更新 `chat-todo.js` `KID_HELP`；功課改動同步檢查 `HW_SOP.html`；新增雲端節點同步更新 `database_rules.json`。
5. **語法驗證與地圖強制更新（最後一關）**：完成修改後用腳本驗證 JS 括號／字串／正則零錯誤，並**必須審查及更新本檔（`ARCHITECTURE.md`）**嘅版本號、檔大細、模組與連動鏈，先算交貨完成。

---

## 八、Firebase 平行節點一覽（對應 `database_rules.json`）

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
| `diary_calendar_share` | 📦 獨立「分享站」：`adminUid`（首次認主鎖）、`public/links`（免登入唯讀）、`private/items`（管理員草稿池與封存區） | `share/index.html` |

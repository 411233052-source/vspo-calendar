# VSPO Workspace 程式碼交叉檢查

檢查日期：2026-10-24（Asia/Taipei）。下列審查保留初次掃描結果；目前已依後續指示完成四個整合步驟，狀態如下。

## 最後一次局部收斂

- 五個視窗使用同一個 `components/Modal.tsx` 外殼，Portal、退出動畫、Escape 關閉統一處理；原生 dialog 的 showModal／close 負責背景 inert、焦點限制與關閉後焦點還原。使用 layout Effect 在 DOM 移除前 close，避免把焦點還原延到卸載後。
- App 單獨保存 `EventPreview | null`，左右 Sidebar 只發出預覽事件。預覽不依附側欄掛載，輪播是否暫停直接由該事件推導，移除兩份開啟旗標。
- `hooks/useQuizGame.ts` 保存一份 session 快照並集中處理計分、截止、存檔與清理。QuizModal 負責呈現；每次開啟以新的 session key 掛載，不再用 RAF 與 ready ref 重設多組狀態。
- 最高連擊存歷史最大值，上次連擊存該局結果；新紀錄以儲存前的最高分作嚴格大於比較。移除與 lastScore 重複的 score 存檔欄位，舊存檔多出的欄位直接忽略。已加入最高連擊 8→1 不倒退、平手不顯示新紀錄的回歸檢查。
- 刪除未使用的 quizUtils 模組、舊生日／歷史工具與 formatMonthHeading；事件類型改成封閉 union，直播 JSON 入口驗證類型；debut 與 3d_debut 分別呈現。列表類型篩選改為真正的單選值。
- 檢查入口仍是 `node review-check.cjs`，涵蓋預覽所有權／輪播恢復、session key、共用原生 dialog 的 showModal／close 與 Escape 委派。這是受控 hook/timer 測試，沒有可連接瀏覽器，尚未執行實際 Tab、螢幕閱讀器與視覺驗證。
- 下方四階段紀錄與原始審查片段作為歷史保留；請以上方最新實作與原始碼為準。
- 本次最終 `npm run lint` 為 0 errors、0 warnings，TypeScript 檢查與正式建置通過；保留不影響建置的 Browserslist 資料過舊提示。

## 第三、四步實作狀態

- App 改用 nowTime 時間戳，以每分鐘排程及 visibilitychange 返回前景刷新，events、左右 Sidebar 與 EventModal 都接收相同時間來源。所有計時器、監聽器與慶祝動畫 RAF 均有 cleanup。
- 移除無入口的 selectedMemberId 分支與 Effect 派生 state；事件以完整識別值選取，排序改變後仍能維持選取，過期事件會回到下一個事件。午夜先處理跨零慶祝再刷新事件，避免分鐘排程搶先切換；慶祝讀取最新聲音／VFX 設定。
- QuizModal／TimelineModal 使用獨立 hasOpened 狀態，點擊開啟後才掛載，關閉後保留元件以維持退出動畫。
- CountdownDisplay 改用真正的時間戳依賴；抽出 utils/countdown.ts，修正混用裝置時區的月週日時倒數及月底溢出，只計算目前顯示的格式。
- 五個 Modal（About、Quiz、Timeline、Event、EventAction）的整個 AnimatePresence 都透過 createPortal 渲染到 document.body。EventCard 改為單純選取並關閉列表，移除會隨列表卸載的重複子預覽；左右 Sidebar 預覽也會暫停輪播。
- 歷史影片 action dialog 新增 YouTube 連結；網址採固定 YouTube 網域與 encodeURIComponent(video_id)，新分頁使用 noopener noreferrer。年表影片入口也完成編碼。
- LeftSidebar 以 null 區分初始展開與使用者明確選擇，[] 代表全部收合；同步修正歷史影片的 JST 日期與月份分組。
- 全域 npm run lint：0 errors、0 warnings；npm run build：TypeScript 與正式打包通過。建置仍有不影響成功的 Browserslist caniuse-lite 資料過舊提示。
- node step3-4-check.cjs（或 node review-check.cjs）會連同第一、二步測試執行；驗證三時區倒數／月底／跨年／過期、今日標記跨日、App 午夜及前景刷新／cleanup、lazy 掛載保護、五個 body portals、安全影片連結與全部收合。使用受控 hook/timer harness，未宣稱已完成瀏覽器 DOM／視覺／焦點圈限驗證。

## 第一、二步實作狀態

- 已新增 `src/utils/streams.ts`，將 meto／yuhi 統一為 members 使用的 met／yuuhi；LeftSidebar、TimelineModal 和舊 quizUtils 都改用共用資料。
- 已修正 formatEventListDate 的 JST 顯示，月曆改直接生成指定年月的生日與周年，包含每月 1 日。
- 已重構 QuizModal：以 performance.now() 截止時間取代回呼次數倒數；分數、連擊與重複作答防護由 handler 維護 refs；結束／關閉有同步防重入與 timer cleanup，移除 300ms 延後關閉。
- 已新增 `src/utils/quizGame.ts`，集中安全讀取／儲存紀錄與抽題，所有讀取分數都檢查 number、Number.isFinite 與非負值，團體題排除同 generation 的其他成員。空題庫不啟動遊戲。
- 第一、二步完成時修改的 TypeScript 檔案通過 ESLint，當時全域剩餘 5 errors、8 warnings；現已於第三、四步清除，見上方最新結果。
- `node step1-2-check.cjs` 驗證三個時區的公開日期 API、1 日月曆資料、舊 ID 直播關聯、壞存檔、2,000 次抽題與五道團體題；另以受控 hook/timer harness 驗證 Effect 重播、updater 重複呼叫、10→22 計分、答錯歸零連擊、超時拒答、關閉／重開／卸載清理。此 harness 不等於瀏覽器 DOM／動畫驗證。
- 第三、四步現已完成；下方原始問題清單與片段仍作為審查歷史，不能據此判定目前仍有相同缺陷。
- `review-check.cjs` 現在轉呼叫完整四步回歸檢查，原始缺陷重現結果保留於下文，不能視為現況。

## 範圍與驗證

- 掃描 Workspace 檔案結構，閱讀 `src/App.tsx`、全部 11 個元件、全部 8 個 utils、4 份 JSON、入口、CSS 與建置／lint／TypeScript 設定。沒有發現 AGENTS.md。
- `npm run build`：通過（TypeScript + Vite production build）。首次受 node_modules/.tmp 寫入權限限制，取得授權後重跑成功。建置可能更新 dist 和 TypeScript 快取。
- `npm run lint`：失敗，9 errors、8 warnings。5 個 App 的 set-state-in-effect 錯誤、4 個 QuizModal 的 render 期間 ref 寫入錯誤；警告涉及 Effect dependencies、複雜依賴表達式及 tick memo。
- JSON：32 members、336 streams、20 history、50 quiz。檢查目前元件需要的欄位，沒有缺欄、空必要字串、重複 member ID 或重複 quiz ID；50 題的 correct_member_id 都存在。debut_date／history date／stream date 皆通過 YYYY-MM-DD 與日期 round-trip 檢查。
- 所有 32 位成員都有基礎 tachie 圖檔；未提供 birthday-new 圖片的成員已有回退邏輯。
- 22 筆 streams 的 member_id 不直接存在於 members：17 筆 meto、5 筆 yuhi。這是來源 ID 不一致，並非資料全部遺失。
- 8 組 video_id 重複，可能是同影片對應多位成員／多種分類，不能據此直接刪除。
- 以 TypeScript transpile + Node VM 執行現有純函式，重現下列日期與倒數錯誤。未執行瀏覽器互動、React Profiler、heap snapshot 或 YouTube／人物設定事實查核；效能風險不等於已量測的卡頓，短期未取消回呼也不等於永久記憶體洩漏。
- `node review-check.cjs`：通過，這是確認原始缺陷可重現的唯讀稽核，並非表示缺陷已修正。另外從文件抽出 B/K 替換函式執行：B 的台灣／日本／紐約、月底、跨年、已過期共 12 案例通過；K 的合成每月 1 日生日與周年皆正確產生。未對所有 UI 整合片段執行完整建置。

## 需要優先修正的問題

1. **P1：日期標籤使用裝置時區，與 JST 計算衝突。** `utils/i18n.ts:451`、`components/LeftSidebar.tsx:49`、`:57`、`:195`、`App.tsx:820`、`utils/eventVisuals.ts:75`。生日瞬間 `2026-10-25T15:00:00Z` 是日本 10/26，但台灣與紐約的 getDate() 是 25。左側月份分組在月初還會跨到上個月；getFullYear() 在日本元旦的海外顯示會錯一年。RightSidebar 的同日比較目前兩邊同為 JST 午夜，通常仍相等，不應把它誤報成當前必然高亮錯誤，但統一成 JST／timestamp 比較較清楚。替換 A。
2. **P1：月週日時倒數混合兩種時間座標。** `CountdownDisplay.tsx:42` 將 JST parts 建成「裝置本地 Date」，再跟真實 UTC 瞬間相減；也存在 setMonth 在月底溢出和裝置 DST 影響。固定 now=`2026-10-24T03:00:00Z`、target=`2026-10-25T15:00:00Z`，正確 1 日 12 時；台灣原函式回傳 1 日 11 時，紐約回傳 0 日 23 時。替換 B。
3. **P1：測驗 updater 包含副作用。** `QuizModal.tsx:217` 的 setTimeLeft updater 執行 handleGameEnd／清 interval／儲存紀錄；`:241` 的 setCombo updater 再呼叫 setScore／setMaxCombo。`main.tsx:7` 啟用 StrictMode，開發環境 updater 可執行兩次，計分與結束流程有重複執行風險。updater 必須只回傳新 state；替換 C。
4. **P1：5 道團體題可以同時出現多個正解。** `quizData.json` q17、q18、q33、q34、q40；`QuizModal.tsx:182` 把除了指定答案之外的所有成員當作錯誤池。q17 的 noa、hinano 同屬 IBG；q18／q34 有其他 CRG 成員；q33 有其他 LVG 成員；q40 可以抽到其他 EN 成員卻判錯。此問題由現有 members.generation 就能證實，不需推測人物設定。替換 D。
5. **P2：直播 ID 轉換只存在 LeftSidebar。** `LeftSidebar.tsx:77` 處理 met→meto、yuuhi→yuhi，`TimelineModal.tsx:101` 卻直接比對。因此 met、yuuhi 的 debut 影片在年表顯示 unavailable，儘管 streams 有資料。替換 E。
6. **P2：日期跨日後 memo 資料過期。** `EventModal.tsx:52` 的 memo 使用現在時間卻沒有 now／events 依賴；關閉後元件仍掛載，再開也不會重算。`RightSidebar.tsx:151` 的 isToday 只在切月份時更新。`LeftSidebar.tsx:102` 的過去直播判斷也不會因時間前進自動更新。主畫面每分鐘重算 events 並不會使這些獨立 memo 更新。替換 F。
7. **P2：慶祝音效使用舊設定。** `App.tsx:380–418` 讀取 soundEnabled 卻漏列 dependency；使用者切換音效後 interval 仍保留舊值。目前音效還被包在 vfxEnabled 條件內，關 VFX 也會關閉慶祝聲；若設定預期獨立需拆開。補 soundEnabled dependency，播放聲音放在 vfx 判斷外。
8. **P2：慶祝與事件輪換在午夜有競爭。** `App.tsx:348–418` 每分鐘重算即可能把當前生日滾到明年、重排 events；250ms 慶祝回呼不保證先執行，可能漏播。保留 currentIndex 也不等於保留同一個事件，非首項可能跳成另一位。應先處理到期慶祝，再用事件 key 決定下一個；用 memberId+type 儲存選取項，避免純索引綁定重排陣列。這需要一起修改選取、輪播與截止排程，不宜只換一行比較運算子。
9. **P2：測驗 60 秒依賴 interval 回呼次數。** `QuizModal.tsx:217` 每次減一，背景分頁節流／主執行緒阻塞後實際遊戲會超時，答案 handler 也未檢查截止時間。應比較 performance.now() deadline 並在截止後拒答。替換 C。
10. **P2：測驗關閉的 300ms timeout 沒有追蹤或取消。** `QuizModal.tsx:270`；背景遮罩沒有 isSaving 保護，可反覆點擊排多次 onClose。期間仍可點題目，舊回呼可影響下一次 session。localStorage 儲存是同步操作，移除人為延遲最直接。替換 C。
11. **P2：關閉狀態與開啟狀態的 ref 在 render 寫入。** `QuizModal.tsx:149–152` 對應 4 個 lint errors。不要為了消警告關掉規則；將同步限縮至事件 handler／Effect，或集中成 session reducer/hook。替換 C。
12. **P2：測驗紀錄沒有 runtime shape 驗證，且每次 render 都讀 localStorage。** `QuizModal.tsx:53–67` 的 JSON.parse 後 as 不會驗證物件；合法 JSON `null` 會使 record.highScore 崩潰，缺欄讓 Math.max 變 NaN。`:132` 的 useState(loadQuizRecord()) 在每秒倒數 render 都先求值。替換 G；改成 useState(loadQuizRecord)。
13. **P2：Modal 沒有 Portal，固定定位會受祖先 transform 影響。** `EventActionModal.tsx:27`、`EventModal.tsx:152`。側欄外層 App 有 transform-gpu，EventCard 又在帶 transform 動畫、overflow-hidden 的列表 Dialog 裡。提高 z-index 無法跳出祖先 stacking context，子視窗有被框在／裁在祖先範圍的風險。用 createPortal(..., document.body)，並把對話框狀態提升到持續掛載的 host。替換 H。
14. **P2：EventCard 選取與預覽生命週期衝突。** `EventCard.tsx:92–95` 同時呼叫 onSelect（App 關閉列表）與開啟自己的 action modal；列表完成 exit 後 card 卸載，預覽也消失。Portal 本身不會阻止 React 卸載。選「立即選取並關閉」，就刪除卡片本地預覽；若要預覽，先只開父層預覽，另加確定選取按鈕。替換 H。
15. **P2：子 Modal 沒有暫停輪播。** `App.tsx:220` 只計算四個主 Modal，左側 actionEvent／右側 previewEvent 未回報。輪播繼續切換成員，背景和預覽對象可能分離。應統一使用父層 activeDialog 或傳 onPreviewOpenChange，納入暫停條件。不要讓子元件的 onClose 反覆開關整個 slideshow 設定。
16. **P2：Modal 鍵盤與焦點管理缺漏。** 所有 Modal 缺 Escape、焦點圈限及關閉後焦點還原；Quiz／About／Timeline 缺 role=dialog、aria-modal 及標題關聯。Timeline 成員卡只用 mouse enter，手機和鍵盤無法可靠開啟影片工具提示。RightSidebar 日格 role=button 裡還包含 button，Enter／Space 會冒泡到日格 handler，使內部成員的選擇被第一個事件覆蓋。將日格主按鈕和成員按鈕設成兄弟元素；臨時防護可在日格 key handler 開頭加 `if (e.target !== e.currentTarget) return`。Modal 統一處理 focus／Escape，工具提示提供 click／focus。H 只處理 Portal，不宣稱已完成完整可及性修正。
17. **P2：歷史影片列表的播放圖示沒有播放入口。** `LeftSidebar.tsx:238`、`:323` 最終只開啟 `EventActionModal`，而該元件沒有 videoUrl prop／連結／播放器；只有年表 tooltip 可開 YouTube。若列表本來就要播放，替換 I；若只提供資訊，移除播放圖示以符合行為。
18. **P2：年份手風琴不能全部收合。** `LeftSidebar.tsx:171` 當 kept 為空就強制回傳第一年，所以關閉最後一個展開年份立即又展開。這是 fallback 覆蓋了使用者選擇；替換 J。
19. **P2：倒序排序沒有反轉分組順序。** `EventModal.tsx:69–82` 先將事件 reverse，但 groupEventsByTimelineWindow 永遠依 today→nine_plus_months 輸出；只會反轉組內順序。若按鈕代表全域新到舊，需要把非空 groups 也 reverse，見 F。
20. **P2，潛在資料邊界：月曆會漏掉每月 1 日事件。** `dateUtils.ts:461` 用當月 1 日零時呼叫 getAllUpcomingEvents，nextOccurrenceFrom 使用嚴格 `<`，相等時已被算到下一年。本次資料沒有生日／debut 落在 1 日，所以目前尚未造成真實欄位缺項；加入此類成員就能重現。月曆應直接以所查看年月生成事件，不應借用 upcoming 語意。替換 K。今日在零時後不列入 upcoming 則是現有設計，是否保留到當天結束應另定需求。

## 架構、效能與死碼

21. **P3：lazy 元件仍在首屏載入。** `App.tsx:972` 無條件 render TimelineModal／QuizModal，即使 isOpen=false 也會觸發 lazy import 並執行元件。可以在第一次開啟後保持掛載，兼顧延遲載入與 AnimatePresence exit；替換 L。
22. **P3：年表每次 hover／scroll／父層 render 都重新分組排序。** `TimelineModal.tsx:71` 每次 getDebutTimeline 產生新陣列，導致 timelineYears、memberIndex memo 失效，`:166` 的 Effect 也反覆執行。改 `const timeline = useMemo(getDebutTimeline, [])`。目前只有 32 成員，不應無量測就宣稱嚴重瓶頸。
23. **P3：每次搜尋都重新生成所有 upcoming 事件。** `EventModal.tsx:52`，影響 EventCard 的 memo 參照比較；應使用 App 已算好的 events，先建立共用資料再過濾。`getAllUpcomingEvents` 已排序，App 又 sortEventsChronologically，多餘一次排序。getJSTWallClockParts 每次都 new Intl.DateTimeFormat，可將 formatter 提到 module scope。CountdownDisplay 同時計算兩種格式，即使只顯示一種；以同一個 now 算目前顯示格式即可。tick 依賴警告不能直接刪掉 dependency，否則時間會停更。替換 B／F。
24. **P3：App Effect 派生 state 與不可達選人分支。** App.tsx:180 重設圖片、:301 初始化 welcome、:357 clamp index、:362 selectedMember、:368 重設慶祝，造成額外 commit 並觸發 lint。selectedMemberId 只初始化 null、之後也只 set(null)，沒有非 null 入口，相關 earliest-member 選取／ref／輪播過濾分支目前不可達。若保留選人功能就補真實入口，否則移除整條狀態與 Effect，讓索引在 handler／events 更新處維持合法。圖片錯誤可存失敗 URL 而非由 Effect 清 bool；首次歡迎用 lazy initializer，見 M。慶祝狀態可在對應事件的子元件按 key 重掛載，timer 留在 Effect 並回傳 cleanup。
25. **P3：資料型別分散且使用斷言。** streams 在 LeftSidebar／Timeline／quizUtils 各有一版，QuizModal 又直接讀 raw members，略過 normalizeMember。VspoEvent.type 的 `(string & {})` 接受任意字串，無法抓 new_outfit 拼字錯誤。as unknown as HistoryEvent[]／as QuizDataRow[] 不會驗證資料；現在欄位雖齊全，後續更新容易無聲失配。採用共用資料 module、`satisfies` 與資料關聯檢查；E／D 示範最小改法。外部 JSON 若改成 API，需再加 runtime schema。
26. **P3：i18n 不完整、部分為既定產品選擇。** App 的 zh／zh-TW／zh-Hant 一律轉 jp，語言按鈕只有 JP／EN；getMemberName 明確刻意讓 zh 回傳日文，不應當作 name_zh 漏傳 bug。若要支援繁中，回傳 zh 並新增按鈕及 name_zh fallback；若只支援雙語，刪除不可到達的 zh 字典。Quiz 內容直接顯示日文、選項只用 name_jp，EN 只翻控制介面；About 固定日／英文。eventVisuals 的 shortLabel 固定中文，且將 debut 和 3d_debut 都標成「3D 披露」，後者是確定的分類錯誤。分開兩種類型並傳 uiLang 選文案；新增題目翻譯欄位前不能假裝資料已存在。
27. **P3：其他低影響問題。** quiz 沒有近期題目排除，可能立刻重複；空題庫／選項不足時 generateQuestion 只 return，仍啟動空畫面遊戲；最高分比較在儲存新 highScore 後使用 `>=`，平手也顯示新紀錄（若允許平手則不算 bug）。App 的 requestAnimationFrame 慶祝沒有取消控制，最多持續 3 秒，屬有限期殘留工作。LeftSidebar 的 debug Effect 可刪除；production drop_console 已移除 log，主要影響開發環境。HTML lang 固定 en 與預設 jp 不符，應隨 uiLang 更新；og-image.jpg 在 public 不存在，分享圖會 404。About 還有 YOUR_TWITTER_ID placeholder，未填前刪除此聯絡段落。
28. **P3：可刪除但須確認未來用途的死碼。** utils/quizUtils.ts 整個模組沒有 importer，實際測驗使用 quizData.json；該舊模組的縮圖題又要求 live_thumbnail，而目前 336 筆 streams 全無此欄位，即便重新接上也無縮圖候選。dateUtils 的 getNextUpcomingEvent、getNextUpcomingBirthday、getNextBirthdayByMemberId、getMemberById、getBirthdaysForMonth、getPastBirthdays、getAllPastEvents 目前沒有呼叫點；getAllPastEvents 永遠 []。i18n 的 formatMonthHeading 無呼叫點。src/assets/react.svg、vite.svg、public/icons.svg 未被引用；tailwind 的 digit-exit-down／digit-enter-from-top 動畫沒有使用點。上層空 package-lock.json 和 README 的 Vite 模板文字可以整理。未引用 export 不代表目前會全部打進 bundle，production tree shaking 會排除多數不可達程式。

## 可替換片段

以下是按功能分組的 patch 指引；標示「新增」的函式需放進對應檔案並補 import。請一起套用相互依賴的變更，不要同時保留舊 handler／Effect。C 是現有測驗邏輯的局部修正，不是整份 QuizModal 的獨立替換檔。

### A. 統一顯示 JST

替換 i18n.ts 的 formatEventListDate；在 LeftSidebar 改下面兩個函式；月分組也使用 parts。所有 birthdayYear 改取 getJSTWallClockParts(date).year。

```ts
// i18n.ts 新增 runtime import，原 type import 可以保留
import { getJSTWallClockParts } from './dateUtils'

export function formatEventListDate(date: Date, lang: UiLang): string {
  if (lang === 'en') {
    return date.toLocaleDateString('en-US', {
      timeZone: 'Asia/Tokyo', month: 'short', day: 'numeric',
    })
  }
  const p = getJSTWallClockParts(date)
  return `${p.monthIndex + 1}月${p.day}日`
}

// LeftSidebar.tsx
function formatDate(date: Date): string {
  const p = getJSTWallClockParts(date)
  return `${p.year}/${String(p.monthIndex + 1).padStart(2, '0')}/${String(p.day).padStart(2, '0')}`
}
function formatMonthLabel(date: Date): string {
  return `${getJSTWallClockParts(date).monthIndex + 1}月`
}
// groupedByMonth 內替換原 key
const p = getJSTWallClockParts(event.date)
const key = `${p.year}-${String(p.monthIndex + 1).padStart(2, '0')}`
```

### B. 倒數使用同一個現在時間與 JST 月份錨點

替換 calcRemainingMWDH；這裡定義「整月」為相同 JST 時分秒、月底超出天數時夾到目標月底，其餘以 24 小時日拆週日時。使用 Date.UTC 避免裝置 DST。

```ts
function calcRemainingMWDH(targetDate: Date, now: Date): RemainingMWDH {
  if (targetDate.getTime() <= now.getTime()) {
    return { months: 0, weeks: 0, days: 0, hours: 0 }
  }
  const n = getJSTWallClockParts(now)
  const t = getJSTWallClockParts(targetDate)
  const anchor = (months: number) => {
    const lastDay = new Date(Date.UTC(n.year, n.monthIndex + months + 1, 0)).getUTCDate()
    return Date.UTC(n.year, n.monthIndex + months, Math.min(n.day, lastDay),
      n.hour - 9, n.minute, n.second, now.getUTCMilliseconds())
  }
  let months = (t.year - n.year) * 12 + t.monthIndex - n.monthIndex
  if (anchor(months) > targetDate.getTime()) months--
  months = Math.max(0, months)
  const hours = Math.floor((targetDate.getTime() - anchor(months)) / 3_600_000)
  const days = Math.floor(hours / 24)
  return { months, weeks: Math.floor(days / 7), days: days % 7, hours: hours % 24 }
}
```

將 calcRemainingDHMS 改為接收 `now: Date`，第一行改用 `targetDate.getTime() - now.getTime()`。CountdownDisplayInner 原 nowTick 與兩個 useMemo 區塊換成：

```ts
const [now, setNow] = useState(getJSTNow)
useEffect(() => {
  const id = window.setInterval(() => setNow(getJSTNow()), 1000)
  return () => window.clearInterval(id)
}, [])
// 如保留原 JSX，可先維持兩者；要減少計算再依 format 分拆顯示元件。
const remainingDHMS = calcRemainingDHMS(targetDate, now)
const remainingMWDH = calcRemainingMWDH(targetDate, now)
```

### C. 測驗計分、截止與關閉流程

刪除 render 期間的四個 `.current = ...`；isOpenRef 用 Effect 同步。scoreRef、maxComboRef 改為由 handler 維護，不再由 render 覆蓋。新增 comboRef、answeredRef、deadlineRef。startGame 中同步將四個分數／答案 refs 歸零，gameStateRef='playing'，deadlineRef=performance.now()+60_000；resetGame／關閉時將 gameStateRef='idle'。

```ts
const comboRef = useRef(0)
const answeredRef = useRef(false)
const deadlineRef = useRef(0)
useEffect(() => { isOpenRef.current = isOpen }, [isOpen])

// 替換原 handleGameEnd；置於 startGame 和 handlePickMember 之前。
const handleGameEnd = useCallback(() => {
  if (gameStateRef.current !== 'playing') return
  gameStateRef.current = 'finished'
  clearAutoNextTimeout()
  if (timerRef.current !== null) window.clearInterval(timerRef.current)
  timerRef.current = null
  setTimeLeft(0)
  setGameState('finished')
  saveQuizRecord(scoreRef.current, maxComboRef.current)
  setRecord(loadQuizRecord())
}, [clearAutoNextTimeout])

// startGame 原 interval 區塊替換為下列程式；上述 refs 初始化必須先完成。
timerRef.current = window.setInterval(() => {
  const seconds = Math.max(0, Math.ceil((deadlineRef.current - performance.now()) / 1000))
  setTimeLeft(seconds)
  if (seconds === 0) handleGameEnd()
}, 250)

// 替換 handlePickMember，保留原 UI 使用方式。
const handlePickMember = useCallback((memberId: string) => {
  if (!isOpenRef.current || gameStateRef.current !== 'playing' ||
      !currentQuestion || answeredRef.current) return
  if (performance.now() >= deadlineRef.current) {
    handleGameEnd()
    return
  }
  answeredRef.current = true
  clearAutoNextTimeout()
  setSelectedOption(memberId)
  setIsAnswered(true)
  if (memberId === currentQuestion.correct_member_id) {
    scoreRef.current += 10 + comboRef.current * 2
    comboRef.current += 1
    maxComboRef.current = Math.max(maxComboRef.current, comboRef.current)
  } else {
    comboRef.current = 0
  }
  setScore(scoreRef.current)
  setCombo(comboRef.current)
  setMaxCombo(maxComboRef.current)
  autoNextTimeoutRef.current = window.setTimeout(() => {
    autoNextTimeoutRef.current = null
    if (!isOpenRef.current || gameStateRef.current !== 'playing') return
    if (performance.now() >= deadlineRef.current) {
      handleGameEnd()
      return
    }
    goToNextQuestion()
  }, AUTO_ADVANCE_MS)
}, [currentQuestion, clearAutoNextTimeout, goToNextQuestion, handleGameEnd])

// 替換 handleClose；刪除 isSaving state、所有 setIsSaving 呼叫及 UI 的 disabled/isSaving 分支。
function handleClose() {
  clearAutoNextTimeout()
  if (timerRef.current !== null) window.clearInterval(timerRef.current)
  timerRef.current = null
  if (gameStateRef.current === 'playing') {
    saveQuizRecord(scoreRef.current, maxComboRef.current)
  }
  gameStateRef.current = 'idle'
  setGameState('idle')
  setRecord(loadQuizRecord())
  onClose()
}
```

必須一併修改：generateQuestion 成功設置題目時 `answeredRef.current = false`；開啟重置與 resetGame 也重設 comboRef、scoreRef、maxComboRef、answeredRef 及 gameStateRef。isOpen=false 的 cleanup 將 gameStateRef 設 idle，避免延後回呼誤處理舊遊戲。現有 interval／auto-next 的卸載 cleanup 保留。抽題失敗應回傳 boolean，startGame 僅在成功產生題目後進入 playing；題目不足時顯示明確訊息並禁用開始按鈕。這些彼此關聯的 state 長期適合集中成 useQuizGame hook；不建議同時保留兩套計時狀態。

### D. 型別化題庫並排除其他正確成員

QuizModal 改用 dateUtils 正規化後的 members，移除 membersRaw import／QuizMember 手寫 shape；用下面代替原型別與 const 宣告、錯誤池。

```ts
import { members as quizMembers, type VspoMember } from '../utils/dateUtils'
type QuizMember = VspoMember
type QuizDataRow = {
  id: string
  question_type: 'quote' | 'trivia' | 'silhouette' | 'fan_mark' | 'unit'
  question: string
  correct_member_id: string
  explanation: string
}
// JSON import 的字串通常會被推導為 string；逐筆驗證 enum 後才縮窄。
function isQuizType(value: string): value is QuizDataRow['question_type'] {
  return ['quote', 'trivia', 'silhouette', 'fan_mark', 'unit'].includes(value)
}
const memberIds = new Set(quizMembers.map(m => m.id))
const quizData: QuizDataRow[] = quizDataRaw.map(row => {
  if (!isQuizType(row.question_type) || !memberIds.has(row.correct_member_id)) {
    throw new Error(`Invalid quiz: ${row.id}`)
  }
  return { ...row, question_type: row.question_type }
})

// generateQuestion 中，在找到 row、correct 之後替換 wrongPool。
const wrongPool = quizMembers.filter(m =>
  m.id !== correct.id &&
  (row.question_type !== 'unit' || m.generation !== correct.generation)
)
```

此修正適用目前五道 unit 題，因為都依 generation 判定。若未來新增跨 generation 的合作 unit，應在 JSON 明列 `accepted_member_ids`，排除整個正解集合，不能只猜 generation。目前其他主觀 trivia／quote 是否符合人物事實，仍需另行人工或官方來源查證。

### E. 共用直播 ID 正規化

新增 utils/streams.ts，讓 LeftSidebar／Timeline 都 import streams；刪除 LeftSidebar 的區域別名函式，既有 streamsData 斷言改成 streams。

```ts
import raw from '../data/vspo_streams.json'
export type StreamRecord = {
  member_id: string
  type: string
  date: string
  video_id: string
  title: string
  live_thumbnail?: string
}
export function normalizeMemberId(id: string): string {
  const key = id.trim().toLowerCase()
  return ({ meto: 'met', yuhi: 'yuuhi' } as Record<string, string>)[key] ?? key
}
export const streams: StreamRecord[] = raw.map(row => ({
  ...row, member_id: normalizeMemberId(row.member_id),
}))
```

年表可在 module scope 建 `new Map(streams.filter(s => s.type === 'debut').map(s => [s.member_id, s]))`，查找改為 Map.get(memberId)。只改正規化也已能修正目前兩個缺片問題。

### F. 傳入共同 events／時間，修正排序

App 新增單一共享 now state（建議每分鐘更新，並監聽 visibilitychange 回前景立即更新），以 now 作為 events memo 的真正依賴，移除 tick。此刷新允許數十秒內的日曆標記延遲；精準跨零時的慶祝須另外解決第 8 點競爭，不能依賴這個分鐘排程。

```tsx
// App
const [now, setNow] = useState(getJSTNow)
useEffect(() => {
  const refresh = () => setNow(getJSTNow())
  const id = window.setInterval(refresh, 60_000)
  document.addEventListener('visibilitychange', refresh)
  return () => {
    window.clearInterval(id)
    document.removeEventListener('visibilitychange', refresh)
  }
}, [])
const events = useMemo(() => getAllUpcomingEvents(now), [now])
// EventModalProps 新增 events: VspoEvent[]、now: Date，App JSX 傳入。
// filteredEvents 不再 getAllUpcomingEvents(new Date())：
// let list = events；memo dependency 加 events。
const eventGroups = useMemo(() => {
  const groups = groupEventsByTimelineWindow(filteredEvents, now, uiLang)
  return sortAscending ? groups : [...groups].reverse()
}, [filteredEvents, now, uiLang, sortAscending])
```

RightSidebar 接收 now，calendar memo 加 now dependency（generateCalendar 原函式讀取真實 now，可進一步改參數傳入）。LeftSidebar 接收 now，archiveEvents 改用該 now 並列入依賴。可再將日曆依賴縮成 JST 日期 key、archive 依日期 key 重算，避免每分鐘做無效全量工作。

### G. 儲存紀錄驗證

替換 loadQuizRecord，初始 state 改成 `useState<QuizRecord>(loadQuizRecord)`。此讀取函式不在壞資料時寫 localStorage，避免把副作用放到 initializer。

```ts
function loadQuizRecord(): QuizRecord {
  const empty: QuizRecord = {
    score: 0, maxCombo: 0, highScore: 0, lastScore: 0, lastMaxCombo: 0,
  }
  try {
    const value: unknown = JSON.parse(localStorage.getItem(QUIZ_STORAGE_KEY) ?? 'null')
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return empty
    const row = value as Record<string, unknown>
    const read = (key: keyof QuizRecord) => {
      const n = row[key]
      return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0
    }
    return {
      score: read('score'), maxCombo: read('maxCombo'), highScore: read('highScore'),
      lastScore: read('lastScore'), lastMaxCombo: read('lastMaxCombo'),
    }
  } catch { return empty }
}
```

### H. Portal 與卡片生命週期

所有 Modal 的整個 AnimatePresence 移到 body，保留 AnimatePresence 持續掛載以執行 exit。

```tsx
import { createPortal } from 'react-dom'
// 元件 return 改為（內容使用原 JSX）
return createPortal(
  <AnimatePresence>{isOpen ? /* 原 dialog JSX */ null : null}</AnimatePresence>,
  document.body,
)
```

上面是包裝位置示意；`/* 原 dialog JSX */ null` 必須以該元件原先內容替換。EventCard 若沿用「按一下直接選取」：

```ts
const handleClick = useCallback(() => onSelect(event), [onSelect, event])
// 刪除 EventCard 的 isActionModalOpen state 與 EventActionModal JSX/import。
```

若需要預覽，將 previewEvent state 與 EventActionModal 放到 App，共用 onPreview(event)；把預覽也納入 pauseSlideshowForModal。還需共用 dialog 的 focus trap／Escape／標題／焦點還原處理。不要同時保留每張卡片自己的 Dialog。

### I. 影片播放入口

```tsx
// EventActionModalProps 新增 videoUrl?: string、videoLabel?: string，解構後放在標題下。
{videoUrl && (
  <a href={videoUrl} target="_blank" rel="noopener noreferrer">
    {videoLabel ?? 'YouTube'}
  </a>
)}
// LeftSidebar 的 EventActionModal 呼叫新增
// videoUrl={actionEvent ? `https://www.youtube.com/watch?v=${encodeURIComponent(actionEvent.stream.video_id)}` : undefined}
```

### J. 讓年份可以全部收合

最小修正：把使用者選擇與預設展開區分，初始值用 null 表示尚未選擇；移除 visibleExpandedYears 原 fallback。

```ts
const [expandedYears, setExpandedYears] = useState<number[] | null>(null)
const visibleExpandedYears = expandedYears ??
  (groupedPastEvents[0] ? [groupedPastEvents[0].year] : [])
function toggleYear(year: number) {
  const current = visibleExpandedYears
  setExpandedYears(current.includes(year) ? current.filter(y => y !== year) : [...current, year])
}
```

若希望每位成員各自記住展開狀態，用 memberId 為 key 儲存或拆成 keyed 子元件；上述最小修正會保留既有跨成員的年份選擇。

### K. 月曆直接生成該年月事件

替換 dateUtils.ts 的 getEventsForMonth，與 upcoming 的嚴格未來語意分離。

```ts
export function getEventsForMonth(year: number, month: number): VspoEvent[] {
  const events: VspoEvent[] = []
  for (const member of members) {
    const birthday = parseMonthDay(member.birthday)
    if (birthday.monthIndex === month) {
      events.push({ type: 'birthday', date: jstMidnight(year, month, birthday.day),
        member, memberId: member.id })
    }
    if (member.debut_date) {
      const [debutYear, debutMonth, debutDay] = member.debut_date.split('-').map(Number)
      if (debutMonth - 1 === month && year > debutYear) {
        events.push({ type: 'anniversary', date: jstMidnight(year, month, debutDay),
          member, memberId: member.id, years: year - debutYear })
      }
    }
  }
  return sortEventsChronologically(events)
}
```

目前生日無 02-29；若將來加入，應先明定非閏年採 2/28 或 3/1，再讓 calendar/upcoming 共用該規則。

### L. 真正延遲載入且保留退出動畫

```tsx
const [hasOpenedQuiz, setHasOpenedQuiz] = useState(false)
// 原開啟測驗 handler 增加 setHasOpenedQuiz(true)
// 原 Suspense 裡 QuizModal 替換為：
{hasOpenedQuiz && <QuizModal isOpen={isQuizOpen} onClose={handleQuizClose} uiLang={uiLang} />}
```

Timeline 同樣處理。若接受無退出動畫，也可以 `{isQuizOpen && <QuizModal ... />}`；兩種方案選一個。

### M. 初始 welcome 與圖片錯誤狀態

```ts
function readNeedsWelcome(): boolean {
  try { return !localStorage.getItem(WELCOME_SEEN_KEY) } catch { return true }
}
// 替換三個原先 false initializer 和 pendingWelcomeAckRef 的 initializer，刪初始 welcome Effect。
const [needsWelcome] = useState(readNeedsWelcome)
const [isAboutOpen, setIsAboutOpen] = useState(needsWelcome)
const [aboutIsFirstVisit, setAboutIsFirstVisit] = useState(needsWelcome)
const pendingWelcomeAckRef = useRef(needsWelcome)
```

立繪可改 `failedImageUrl: string | null`；只有候選新 URL 不等於 failedImageUrl 才使用，onError 記錄該 URL。這樣切換事件不需 `setImageError(false)` Effect；若要每次回到同一圖片都重新嘗試，用 keyed image 子元件。

## 建議驗證順序

1. 套用 A/B，驗證台灣、日本、紐約時區，以及 1/31→2 月底、跨年與 expired target。
2. 套用 C/D/G，在 StrictMode 下確認單次答對分數為 10、下一次答對加 12、只儲存一次，背景超時拒答，連續開關不殘留回呼。C 有整合步驟，不能只貼 handler 就略過 refs 重置。
3. 套用 E/F/K，確認 met／yuuhi 年表初配信、關閉再開列表跨日刷新、合成每月 1 日資料、正反排序。
4. 套用 H/I/J/L，測鍵盤、手機、側欄 transform、預覽期間輪播、關閉退出動畫與影片連結。
5. 最後 `npm run lint`、`npm run build`。本次只有原始專案的 build/lint 執行結果，不宣稱此文件內所有整合片段已通過完整建置或瀏覽器驗證。

## 官方參考

- React：updater 必須純函式，StrictMode 可重複執行 updater：[Queueing a Series of State Updates](https://react.dev/learn/queueing-a-series-of-state-updates)。
- React：Effect 必須列出讀取的 reactive dependencies，並提供訂閱／timer cleanup：[useEffect](https://react.dev/reference/react/useEffect)。
- React：函式形式的 state initializer 僅在初始化時求值：[useState](https://react.dev/reference/react/useState)。

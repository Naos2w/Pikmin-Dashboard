# Pikmin Dashboard

輕量私人網站（React + TypeScript + Vite），無資料庫或獨立登入系統。透過 Tailscale Serve 私網存取，不使用 Funnel。盤點 JSON 唯讀；手動操作由 PC1 的 loopback Node HTTP 服務寫入獨立 JSON。

## 本機
`npm install --include=dev --include=optional`
`npm test`
`npm run build`
`npm run preview`（本機 127.0.0.1:8787，只讀預覽）
`npm run records`（記錄服務只監聽 127.0.0.1:8788；需持續運行才能寫入）

## Tailscale 私網
網站使用你的私人 Tailscale DNS 名稱及指定 HTTPS 埠。實際網址不放在公開原始碼。
原有 8444 根路徑靜態目錄設定保留；/api 路徑轉送至本機記錄服務。允許的私網來源請設定於未納入版本控制的 records/local-origins.json（JSON 字串陣列）。配置（如需重建，由 PC1 授權管理員執行）：

```powershell
tailscale serve --bg --https=8444 "<project-directory>\dist"
tailscale serve --bg --https=8444 --set-path=/api http://127.0.0.1:8788
tailscale serve status
```

僅限同一 Tailnet 且具存取權限的裝置。沒有額外帳號驗證；具備網站存取權限者可讀寫手動紀錄。禁止 Funnel。PC1 或記錄服務關閉時，網站不能同步操作；PC1 重開機後需再次執行 npm run records（未設定開機自動啟動）。

## 操作紀錄
先在遊戲完成放生、取得花苗、種植或拔起，再在網站勾選或登記。跨裝置每五秒拉取狀態；歷史快照唯讀。放生可取消勾選，其他操作可復原該帳號最近一筆。所有事件保存在 records/operations.json，不在 dist 內，也不送往遊戲。
操作前檢查最新快照識別碼與修訂版本，阻止過期表單覆蓋；重複勾選不重複扣除。使用原子 JSON 寫入；同一服務進程序列化處理。新盤點建立後，舊手動操作保留作歷史，但不套入新快照。若舊操作與實際遊戲不同，以重新盤點為準。

## 更新盤點
在 public/data/snapshots.json 的 snapshots 陣列末尾新增一份時間順序的快照（不要覆蓋舊資料），更新 lastAttempt。未完成的盤點只能更新 lastAttempt，不得編造或覆蓋舊數據。
各帳號 counts、stored、planted 的顏色順序：紅、黃、藍、紫、白、羽翅、岩石、冰凍。
counts 合計必須等於 total；stored 不含 planted；金色及大花苗單獨記錄，未確認顏色不能扣缺額。執行 npm run build 更新 dist。
活動分類及放生候選為截圖外觀估算，不能視為即時或已執行紀錄。網站不會實際放生、孵化或保存遊戲登入資訊。

## 雲端遷移（開發中）
獨立 Neon 資料層與需驗證擁有者身分的 Vercel API。執行 `npm run build:cloud` 會輸出 `dist-cloud/`，不會複製本機 public 目錄。登入流程及正式切換須完成驗證後才可部署。詳見 `server/CLOUD-MIGRATION.md`。

## 每日雲端策略（台灣時間 23:00）
雲端網頁不再固定輪詢資料庫。開啟頁面或手動按「更新資料」才讀取狀態；成功的操作請求已回傳最新狀態，不再額外讀取。批次操作仍以伺服器重新核對每一個體的保留規則，成功後在同一筆交易寫入操作與策略快照。已開啟的舊頁面在跨日後停止登記，直到使用者更新。

每日排程使用 `scripts/prepare-daily-snapshot.mjs` 離線計算。先只讀取 singleton 一次（包含 `xmin::text AS row_version`），再將完整 row JSON 送進腳本 stdin，取得三帳號摘要及待審查 SQL。僅當 `status` 為 `ready` 且三帳號策略可用時，執行回傳的一筆條件式 UPDATE。若 `unchanged`、資料不完整、錯誤或發生競爭更新，一律不補寫、不重試。SQL 僅更新 `operations_text` 中的策略快照與時間，不變更盤點、操作事件或修訂號；`xmin` 與 revision 防止覆蓋其他裝置寫入。完整策略僅留當期一份，歷史留最近 14 日摘要，無需新增資料表。若快照過期或盤點有更新，讀取時安全回退至即時計算，不會寫入舊策略。規則重大變更時應更新快照 schema 以使舊快照失效。

## 功能群組批次同步（部署前）
- 每個瀏覽器、每個遊戲帳號獨立 IndexedDB 清單；取得／辨識／種植／孵化屬花苗群組，推薦／客製／歷史候選放生屬庫存群組，手動圖鑑補登／培養完成屬飾品群組。先加入清單，再按同步全部；每批最多 30 筆操作，庫存群組最多 30 隻，每筆圖鑑補登最多 200 款，請求上限 16 KB。
- 提交前不寫 Neon；提交後由伺服器在鎖定的最新版本依序驗證所有操作，成功才一次 UPDATE（含每日策略快照）。中途任一錯誤整批回滾。用固定 requestId 與內容簽章處理重送；復原亦保留原請求，整批復原一次提交。
- 已確認普通飾品或明確活動系列的孵化，於花苗交易同時更新歷史圖鑑；尚未確認的款式不猜測。手動歷史補登不增加庫存，放生不清除歷史收藏。
- 跨功能／帳號的提交會更新全域 revision；其餘草稿保留，必須核對最新版本才能提交。新版盤點造成 baseKey 改變時，需清除並重新登記，不自動套用。離線時可使用已載入的基準暫存；重新載入離線頁面後仍保留清單，但須取得基準才可編輯。
- 其他寫入入口：完整盤點匯入已以三帳號快照一次 UPDATE；每日策略以三帳號同一份快照一次條件 UPDATE（無變更不寫）；掃描報告以完整證據包一次 UPDATE 並驗證依賴，租約 claim/heartbeat/release 需即時獨立寫入，不能延遲至批次提交。這些管理入口不混入玩家操作群組。
- 離線驗證：`npm test`、`npm run build`、`npm run build:cloud`；本地模擬互動可執行 `node tests/seed-queue-preview-server.mjs`，僅使用合成資料及 loopback 8796，不接 Neon。正式登入、最新實際資料相容性、排程首次運作與最終視覺審查須另驗收，未完成前不推 main、不部署。

### 部署切換檢查
- 正式 23:00 排程使用 `scripts/read-compact-daily-snapshot.sql` 與 `scripts/prepare-compact-daily-snapshot.mjs`，固定同一 main SHA，原有依賴清單須另外納入 `src/mutation-queue.mjs`、`src/resolve-recommendation.mjs`（在舊 SHA 尚不存在時不得強行下載）。切換前以 Node 驗證所有本地相對 import 可解析。原有時間、權限、單次 SELECT／條件 UPDATE、700000 bytes 上限及失敗停止策略均不變。
- 日策略快照仍沿用原 schema，新增 `decorProjectionVersion: 2`；舊快照不供新版即時 API 直接使用。精簡排程以舊飾品投影重算並比對舊快照 hash，成功才依新版投影生成策略；無變更不寫，未知版本、證明不符或競爭寫入則停止。操作事件與盤點一律保留。
- 上線前記錄舊正式 commit、建置及排程設定；必須有可用的正式登入與最小唯讀檢查。上線失敗時回退應用到原正式 commit，並將排程的新增依賴改回相容的舊清單；不要回滾整份資料庫或刪除已提交事件。舊版不會顯示新版自動活動飾品解鎖，已記錄事件仍保留。

### Neon 傳輸量優化（不需 schema migration）
- GET、玩家操作、盤點匯入及掃描租約在同一 store 或 pool 的存活期間，使用 `server/neon-read-cache.mjs` 對原始 UTF-8 快照與 ledger 個別做 SHA-256 內容比對；每次仍有一次 SELECT，交易則保留 FOR UPDATE。資料庫只回傳變動的文字欄位與 revision，未變動的欄位回傳 NULL，依該次請求的不可變快取復原。
- 記憶體快取原始文字最多 32 MiB UTF-8 內容，不存瀏覽器或 CDNs、不跨 pool／程序分享。更新快取必須等 COMMIT 成功；即使同一 revision 有盤點或策略改變亦能辨識。冷啟動、快取超限或外部變動即重新讀取相應欄位。OAuth 仍先驗證、API 回應仍 private/no-store。
- 掃描 claim/heartbeat/release 仍需各自即時交易。若同一頁的兩次 heartbeat 共用 pool，第二次能省略完整欄位；不同掃描程序首次讀取仍為冷啟動。正式每日策略排程本來即採精簡 SQL，維持不變。
- 本地 A/B：`node scripts/benchmark-neon-read-cache.mjs`（約 7.75 MB 合成資料，10 次 GET、1 次批次 POST、1 次 GET，比較原始文字回傳 bytes；不包含網路協定開銷，也不代表 Neon 實際用量）。另有本機 PostgreSQL 整合驗證：將 `@electric-sql/pglite@0.6.1` 安裝於暫存目錄，設定 `PIKMIN_PGLITE_DIR` 指向該目錄，再執行 `node scripts/verify-neon-read-cache-postgres.mjs`。已以 PGlite PostgreSQL 19 驗證實際 SQL、鎖定、重送、盤點及掃描租約；正式 Neon 為 PostgreSQL 18，部署後仍應核對實際 cold/warm 命中率、傳輸量及資料庫 CPU。

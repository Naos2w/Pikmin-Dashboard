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


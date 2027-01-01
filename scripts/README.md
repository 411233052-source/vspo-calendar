# VSPO 影片同步

使用 Node.js 24.2 以上的 24.x 版本，在專案根目錄執行 `npm ci`。網站只讀靜態 JSON，瀏覽器不執行同步腳本。

## 日常更新

- `node scripts/sync-streams.mjs --dry-run` 讀 YouTube RSS（被限流時改用下述備援），不寫正式檔，在 `logs/sync-report.json` 查看 preview、重試次數與失敗原因。
- `node scripts/sync-streams.mjs --auto-apply` 直接合併正式檔，完全略過 pending。無新增時不重排或寫檔。
- 無參數保留舊佇列模式。不要同時啟動多個寫入程序。
- `node --test scripts/sync-streams.test.mjs` 使用隔離樣本，不連線。完成更新後以 `npm run build` 驗證。

頻道來源為 [VSPO 官方成員頁](https://vspo.jp/member/)。每筆保留 member_id，youtube_channel_id 填 UC 加 22 個英數、底線或連字號。source_url 是官方提供的頻道連結，若為 @帳號則使用該頁的 channel ID。未確認時填空字串。

每日 RSS 與補檔共用標題分類，排除團體企劃、倒數、衍生雜談、純商品宣傳、翻唱剪輯與非本人初配信。保留正場附帶商品公告及多標籤。RSS 依連結和標題辨識 Shorts，補檔對命中影片額外發送不含金鑰的 HEAD 請求檢查 Shorts 轉址，不讀取影音。日期以實際開播時間換算日本日期。新增項目會各讀一次公開影片頁取得開播時間，讀不到時改用發布日，並在執行頁警告及報告的 `unverified_dates` 列出，請人工核對，可能晚一天，若同步時正在直播則可能是待機室建立日。未滿十分鐘的影片（翻唱、精華片段）不收錄。尚未開播的待機室先略過，播出後的下一次同步才收錄。既有資料以標準化成員、活動類型和影片 ID 去重，不覆蓋舊標題或日期。來源資料錯誤時捨棄該頻道本次結果，正式檔本身不合法時整批停止。

RSS 最多同時讀 2 個頻道，對 youtube.com 的請求至少間隔 0.5 秒，暫時性錯誤約隔 1、2、4 秒重試，共 4 次。頻道 RSS 最後仍回 429 或 503，且環境變數有 `YOUTUBE_API_KEY` 時，該頻道改走 YouTube Data API：以 playlistItems.list 讀最近 50 支上傳影片，再以一次 videos.list 取得直播狀態、預定與實際開播時間，沿用同一套分類與去重。備援只收近 30 天內開播的影片，更早的請用補檔。預定開播的影片同樣等播出後才收錄，狀態與預定時間列在報告的 `api_matches`。

報告的 `channel_sources` 逐一標明頻道走 `rss`、`api_fallback`、`failed` 或 `skipped`。所有頻道都讀取失敗時以 exit code 1 結束，不寫正式檔。只有部分失敗時照常收錄其餘頻道，並在執行頁以警告列出總數。

Actions 的備援金鑰放在 GitHub repo 的 Settings → Secrets and variables → Actions，名稱為 `YOUTUBE_API_KEY`。未設定時仍可執行，只是沒有備援。

GitHub Actions 每日 08:17 JST 排程或手動執行，GitHub 排隊時常晚數小時才啟動。流程先跑分類測試，再讀寫 main，僅提交通過建置的正式 JSON 變更。單一頻道失敗會在執行頁顯示警告，不影響其他頻道。需允許 Actions 寫入 main。每次報告與建置輸出可從 stream-sync-logs 下載。工作流程不負責網站部署。

## 一次性補檔

只在本機執行。需啟用 YouTube Data API v3，使用僅限該 API 的金鑰。以 PowerShell 當次程序輸入，無須修改 .env。每日同步沒有金鑰也能執行，只是沒有備援。

```powershell
$env:YOUTUBE_API_KEY = [System.Net.NetworkCredential]::new('', (Read-Host 'YouTube API key' -AsSecureString)).Password
try {
  node scripts/backfill-streams.mjs --dry-run
  Get-Content -Raw -Encoding UTF8 logs/backfill-report.json
  # 要實際寫入時，取消下一行註解再執行
  # node scripts/backfill-streams.mjs --auto-apply
} finally {
  Remove-Item Env:YOUTUBE_API_KEY
}
```

預設乾跑。透過 [channels.list](https://developers.google.com/youtube/v3/docs/channels/list) 取得 uploads，再用 [playlistItems.list](https://developers.google.com/youtube/v3/docs/playlistItems/list) 分頁讀取公開 metadata。完整翻頁會消耗 API 配額，乾跑也會。只補日本日期自 2026-05-01 起的新衣裝、生日、週年、3D 初披露及初配信。私人、已刪除或無公開發布時間的項目無法補齊。可安全重跑補抓失敗頻道。

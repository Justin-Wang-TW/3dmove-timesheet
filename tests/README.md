# 自動測試（開發用，不需部署）

需要 Node.js 18 以上。在專案根目錄執行：

```
node tests/crypto.test.js   # 後端 AES-GCM / DH 與瀏覽器 Web Crypto 互通測試
node tests/help.test.js   # 使用說明 Q&A：角色篩選、搜尋、頁面接線
node tests/travel.test.js   # 出差旅費：填報規則、25 日關帳、油資計算、續表分塊、月份工作表匯出
node tests/e2e.test.js      # 以模擬的 Google 服務跑完整流程：登入拒絕、加密、防重放、權限、鎖定、月結、報表、雜湊鏈竄改偵測、跨年度
```

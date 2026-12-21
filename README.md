# 三維工程顧問股份有限公司（3D MOVE）｜專案工時管理與審核鎖定系統

Vercel 前端（https://3dmove-timesheet.vercel.app）＋ Google Apps Script 後端 API ＋ Google Sheet 資料庫 ＋ Google Drive 歸檔。
僅限 `@3dmove.com.tw` 公司帳號、且登錄於人員名冊者使用。

👉 **部署步驟請看 [docs/部署指南.md](docs/部署指南.md)**

## 功能

- **使用說明**：帳號列「使用說明」按鈕開啟常見問題 Q&A，依權限分級顯示（一般同仁看不到主管與管理員題，部門主管看不到管理員題）並可搜尋；錯誤訊息旁的「怎麼辦？」直接開啟對應題目（公司規定請改 `js/help.js` 開頭的 `COMPANY`）
- **登入**：Google Workspace 單一登入，後端驗證網域與名冊；閒置 30 分鐘自動登出
- **工時填報**：月曆、單日填報、**整週檢視與整週快速填報**、**複製前一日 / 複製上週**；選「請假/補休」時自動歸類，不需選專案
- **防呆**：0.5～12 小時、步進 0.5、單日累計 ≤ 12 小時（所有角色，前後端都擋）；鎖定日禁止同仁與管理員異動
- **角色**：系統管理員（全權）、部門主管（本人填報＋唯讀檢閱管轄部門統計）、一般同仁（本人填報＋本人報表）；**可兼任多個角色，權限取聯集**
- **部門**：部門管理（新增 / 改名 / 停用），同仁指定所屬部門，部門主管可管轄多個部門
- **審核**：系統管理員單筆 / 單人 / 批次鎖定與解鎖，可直接修改已鎖定工時（記錄修改前後值）
- **月結**：系統管理員結算某月 → 整月鎖定並產出 Excel 結算報表；需「取消月結」才能再異動
- **報表**：**個別人員**、**個別專案** Excel 報表（摘要、月份樞紐 / 人員投入、月度趨勢、明細），也可批次匯出全體人員或全部專案 ZIP，並同步歸檔到 Drive
- **統計**：專案投入前 10 大、類別佔比、人員匯總、流水帳，多條件篩選
- **管理**：專案庫（自動編號、有工時自動改封存；執行案可「停用」暫停所有人填報）、人員名冊（至少保留一位管理員）、國定假日與補班日（**可從政府辦公日曆表匯入**，並可新增停班停課、公司特休日）
- **稽核**：所有操作寫入 AuditLogs，**雜湊鏈**可偵測有人直接修改試算表；每日自動驗證並寄出警示
- **自動化**：每日備份（90 天）、每月快照（12 個月）、**跨年後立即年終備份（永久保留）**、每週五上午未填報提醒（配合當週週五下班前填完）、**12 月 1 日自動建立隔年度資料庫**（帶入名冊、進行中與停用專案、政府公告的國定假日，共用權限比照前一年）
- **資安**：Diffie-Hellman 金鑰交換、AES-256-GCM 加密、HMAC 簽章、防重放、高權限操作重新 Google 驗證、登入防刷、報表匯出次數限制、CSP、XSS 轉義、公式注入過濾

## 目錄結構

```
├── index.html            主頁面（CSP，無 inline script）
├── vercel.json           Vercel 設定與安全標頭
├── .vercelignore         不發布 tests/ docs/ gas/
├── img/                  公司 LOGO 與網站圖示
├── css/custom.css        元件樣式
├── js/
│   ├── config.js         GAS 網址與 OAuth Client ID（無機密）
│   ├── tailwind-config.js
│   ├── util.js           XSS 轉義、日期、Toast、對話框、下載
│   ├── crypto.js         DH / AES-256-GCM / HMAC（Web Crypto）
│   ├── api.js            加密 API 呼叫、重新驗證流程
│   ├── auth.js           Google 登入、閒置登出
│   ├── app.js            狀態、角色介面、事件委派
│   ├── log.js            行事曆、單日 / 整週填報、複製、修改
│   ├── stats.js          統計、審核、月結、Excel 匯出
│   ├── manage.js         專案庫、名冊、假日、稽核、年度
│   ├── travel.js         出差旅費填報、管理員匯出月份工作表
│   └── help.js           使用說明 Q&A（依角色篩選、搜尋）
├── gas/                  Google Apps Script 後端（不含任何金鑰）
│   ├── appsscript.json
│   ├── Config.gs  Crypto.gs  Database.gs  Audit.gs  Auth.gs  Code.gs
│   └── Worklogs.gs  Admin.gs  Reports.gs  Travel.gs  Years.gs  Triggers.gs  Setup.gs  TestYear.gs
└── docs/部署指南.md
```

## 角色權限

| 功能 | 系統管理員 admin | 部門主管 auditor | 一般同仁 staff |
|---|---|---|---|
| 填報 / 修改 / 刪除本人未鎖定工時 | ✅ | ✅ | ✅ |
| 代填 / 修改他人工時、修改已鎖定工時 | ✅ | ❌ | ❌ |
| 下載本人 Excel 工時報表 | ✅ | ✅ | ✅ |
| 檢閱工時統計 | ✅ 全公司 | ✅ **唯讀，限管轄部門**（可多個） | ❌ |
| 鎖定 / 解鎖、月結 | ✅ | ❌ | ❌ |
| 他人個人報表、專案報表、批次 ZIP、月結報表 | ✅ | ❌ | ❌ |
| 專案庫、人員名冊、部門管理、國定假日 | ✅ | ❌ | ❌ |
| 稽核紀錄、雜湊鏈驗證、建立下一年度 | ✅ | ❌ | ❌ |

## API 端點

全部以 `POST`（`Content-Type: text/plain`）呼叫 GAS 網址，除 `auth.login` 外皆為加密封包：

`auth.login` `auth.logout` `auth.ping` `init.bootstrap`
`worklog.create` `worklog.update` `worklog.delete` `worklog.copy` `worklog.setLock`
`month.close` `month.reopen`
`project.upsert` `project.archive` `project.restore` `project.suspend` `project.samples`
`member.upsert` `member.disable` `dept.upsert` `dept.status` `holiday.upsert` `holiday.delete` `holiday.importPreview` `holiday.import`
`audit.list` `audit.verify`
`report.person` `report.project` `report.batch` `report.monthClose`
`year.createNext`

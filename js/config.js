/**
 * config.js — 前端公開設定（此檔不含任何金鑰或機密，可安全放在 GitHub）
 * 部署時請把下面兩個值換成實際值，詳見 docs/部署指南.md
 */
window.APP_CONFIG = Object.freeze({
  // GAS 網頁應用程式網址（部署後取得，結尾為 /exec）
  GAS_URL: 'https://script.google.com/macros/s/AKfycbwdDMaML4I5SoxRrPG4Bb6bENzKcUq1iXeThNuBxfbs3-mPBjCat1WQAtneZjljH5HE9Q/exec',
  // Google Cloud OAuth 2.0 用戶端 ID（與 GAS 指令碼屬性 OAUTH_CLIENT_ID 相同）
  GOOGLE_CLIENT_ID: '211279344361-efnq3qgcn4mkrekk1f7v5o1l46ierdd4.apps.googleusercontent.com',

  DOMAIN: '3dmove.com.tw',
  COMPANY: '三維工程顧問股份有限公司（3D MOVE）',
  IDLE_LOGOUT_MINUTES: 30,
  IDLE_WARNING_MINUTES: 28,
  KEEPALIVE_MINUTES: 10,

  // 出差旅費：討論與修改完成前只開放系統管理員（分頁與使用說明）。要開放給所有人時改成 false，
  // 並同時把 GAS Config.gs 的 TRAVEL_ADMIN_ONLY 改成 false 後部署新版本
  TRAVEL_ADMIN_ONLY: true
});

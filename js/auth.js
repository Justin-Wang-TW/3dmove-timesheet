/**
 * auth.js — Google Identity Services 登入、重新驗證、閒置自動登出
 */
(function () {
  'use strict';
  const CFG = window.APP_CONFIG;
  let mode = 'login';          // 'login' | 'reauth'
  let reauthResolver = null;
  let lastActivity = Date.now();
  let lastPing = Date.now();
  let idleTimer = null;
  let warned = false;

  function waitForGis() {
    return new Promise((resolve, reject) => {
      let n = 0;
      (function check() {
        if (window.google && google.accounts && google.accounts.id) return resolve();
        if (++n > 100) return reject(new Error('Google 登入元件載入失敗，請重新整理頁面。'));
        setTimeout(check, 100);
      })();
    });
  }

  async function init() {
    if (CFG.GOOGLE_CLIENT_ID.indexOf('請填入') === 0 || CFG.GAS_URL.indexOf('請填入') >= 0) {
      showLoginError('系統尚未完成設定：請在 js/config.js 填入 GAS_URL 與 GOOGLE_CLIENT_ID。');
      return;
    }
    try { await waitForGis(); } catch (e) { showLoginError(e.message); return; }
    google.accounts.id.initialize({
      client_id: CFG.GOOGLE_CLIENT_ID,
      callback: onCredential,
      hd: CFG.DOMAIN,
      auto_select: false,
      cancel_on_tap_outside: true,
      ux_mode: 'popup',
      itp_support: true
    });
    google.accounts.id.renderButton(U.$('gsi-login-btn'), { theme: 'filled_blue', size: 'large', text: 'signin_with', shape: 'pill', locale: 'zh-TW', width: 280 });
  }

  async function onCredential(resp) {
    if (mode === 'reauth') {
      mode = 'login';
      U.$('reauth-modal').classList.add('hidden');
      if (reauthResolver) { reauthResolver.resolve(resp.credential); reauthResolver = null; }
      return;
    }
    hideLoginError();
    U.loading(true, '正在驗證公司帳號…');
    try {
      await Api.login(resp.credential);
      U.$('login-screen').classList.add('hidden');
      U.$('app-root').classList.remove('hidden');
      startIdleWatch();
      await window.App.start();
    } catch (err) {
      Api.clearSession();
      showLoginError(err.message || '登入失敗');
    } finally {
      U.loading(false);
    }
  }

  let loginErrorAction = null;
  function showLoginError(msg) {
    msg = U.withErrorTime(msg);
    U.$('login-error-msg').textContent = msg;
    loginErrorAction = window.Help ? Help.actionFor(msg) : null;
    U.$('login-error-help').classList.toggle('hidden', !loginErrorAction);
    U.$('login-error').classList.remove('hidden');
  }
  function runLoginErrorAction() { if (loginErrorAction) loginErrorAction.run(); }
  function hideLoginError() { U.$('login-error').classList.add('hidden'); }

  /** 高權限操作前：要求使用者再次以 Google 驗證身分，回傳新的 ID Token */
  function reauthenticate(reason) {
    return new Promise((resolve, reject) => {
      mode = 'reauth';
      reauthResolver = { resolve, reject };
      U.$('reauth-reason').textContent = reason || '此操作屬於高權限操作，請再次以 Google 驗證您的身分。';
      U.$('reauth-modal').classList.remove('hidden');
      const box = U.$('gsi-reauth-btn');
      box.innerHTML = '';
      google.accounts.id.renderButton(box, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', locale: 'zh-TW', width: 260 });
    });
  }

  function cancelReauth() {
    mode = 'login';
    U.$('reauth-modal').classList.add('hidden');
    if (reauthResolver) { reauthResolver.reject(new Api.ApiError(499, '已取消重新驗證，操作未執行。')); reauthResolver = null; }
  }

  // ---------- 閒置自動登出 ----------
  function markActivity() {
    lastActivity = Date.now();
    if (warned) { warned = false; U.$('idle-warning').classList.add('hidden'); }
  }

  function startIdleWatch() {
    lastActivity = Date.now(); lastPing = Date.now(); warned = false;
    ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'wheel'].forEach(ev =>
      window.addEventListener(ev, markActivity, { passive: true }));
    clearInterval(idleTimer);
    idleTimer = setInterval(checkIdle, 15000);
  }

  function checkIdle() {
    if (!Api.hasSession()) return;
    const idleMin = (Date.now() - lastActivity) / 60000;
    if (idleMin >= CFG.IDLE_LOGOUT_MINUTES) {
      logout(true, '您已閒置超過 ' + CFG.IDLE_LOGOUT_MINUTES + ' 分鐘，系統已自動登出。');
      return;
    }
    if (idleMin >= CFG.IDLE_WARNING_MINUTES && !warned) {
      warned = true;
      U.$('idle-warning').classList.remove('hidden');
    }
    // 使用者仍在操作但一段時間沒有呼叫 API → 送 keepalive，避免伺服器端 Session 閒置逾時
    if (idleMin < 1 && (Date.now() - lastPing) / 60000 >= CFG.KEEPALIVE_MINUTES) {
      lastPing = Date.now();
      Api.call('auth.ping', {}, { silent: true }).catch(() => {});
    }
  }

  function notePing() { lastPing = Date.now(); }

  async function logout(silent, message) {
    clearInterval(idleTimer);
    if (Api.hasSession()) { try { await Api.call('auth.logout', {}, { silent: true }); } catch (e) { /* ignore */ } }
    toLoginScreen(message || (silent ? '' : '已安全登出。'));
  }

  function forceLogout(message) {
    clearInterval(idleTimer);
    toLoginScreen(message || '登入已逾時，請重新登入。');
  }

  function toLoginScreen(message) {
    Api.clearSession();
    if (window.App) window.App.reset();
    try { google.accounts.id.disableAutoSelect(); } catch (e) { /* ignore */ }
    U.$('app-root').classList.add('hidden');
    U.$('idle-warning').classList.add('hidden');
    U.$('reauth-modal').classList.add('hidden');
    U.$('login-screen').classList.remove('hidden');
    if (message) showLoginError(message); else hideLoginError();
  }

  window.Auth = { init, reauthenticate, cancelReauth, logout, forceLogout, notePing, runLoginErrorAction };
})();

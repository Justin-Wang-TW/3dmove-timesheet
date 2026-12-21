/**
 * api.js — 統一封裝 GAS API 呼叫
 *   - POST + text/plain（避開 CORS 預檢）
 *   - 每次請求：timestamp + nonce + AES-256-GCM 加密 + HMAC-SHA256 簽章
 *   - 回應以 AES-GCM 解密，並驗證綁定本次 nonce（防止回應被替換）
 *   - 需要 Google 重新驗證（code 428）時自動彈出驗證視窗並重送
 */
(function () {
  'use strict';
  const CFG = window.APP_CONFIG;
  let session = null; // { id, encKey, macKey, expiresAt }

  class ApiError extends Error {
    constructor(code, message, extra) { super(message); this.code = code; this.extra = extra || null; }
  }

  async function post(body) {
    let resp;
    try {
      resp = await fetch(CFG.GAS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body),
        redirect: 'follow',
        credentials: 'omit',
        cache: 'no-store'
      });
    } catch (e) {
      throw new ApiError(0, '無法連線到伺服器，請檢查網路連線。');
    }
    if (!resp.ok) throw new ApiError(resp.status, '伺服器回應錯誤（HTTP ' + resp.status + '）。');
    try { return await resp.json(); } catch (e) { throw new ApiError(502, '伺服器回應格式錯誤。'); }
  }

  /** 登入：送出 Google ID Token 與 DH 公鑰，雙方各自導出 Session 金鑰 */
  async function login(idToken) {
    const dh = window.SecureCrypto.dhGenerate();
    const res = await post({ action: 'auth.login', idToken, dhPublic: dh.pubB64 });
    if (!res.success) throw new ApiError(res.code, res.message);
    const d = res.data;
    const keys = await window.SecureCrypto.deriveSessionKeys(dh.priv, d.dhPublic, d.sessionId);
    session = { id: d.sessionId, encKey: keys.encKey, macKey: keys.macKey, expiresAt: d.expiresAt };
    return d;
  }

  function clearSession() { session = null; }
  function hasSession() { return !!session; }

  async function rawCall(action, data) {
    if (!session) throw new ApiError(401, '尚未登入。');
    const timestamp = Math.floor(Date.now() / 1000);
    const nonce = crypto.randomUUID();
    const aad = [action, session.id, timestamp, nonce].join('|');
    const sealed = await window.SecureCrypto.encryptJson(session.encKey, data || {}, aad);
    const signature = await window.SecureCrypto.sign(session.macKey,
      [action, session.id, timestamp, nonce, sealed.iv, sealed.payload].join('|'));
    const res = await post({ action, sessionId: session.id, timestamp, nonce, iv: sealed.iv, payload: sealed.payload, signature });

    let inner = null;
    if (res.iv && res.data) {
      try { inner = await window.SecureCrypto.decryptJson(session.encKey, res.iv, res.data, 'resp|' + nonce); }
      catch (e) { throw new ApiError(400, '回應解密失敗，請重新整理後再登入。'); }
    }
    if (!res.success) {
      const msg = (inner && inner.message) || res.message || '操作失敗';
      throw new ApiError(res.code, msg, inner && inner.extra);
    }
    return inner ? inner.result : {};
  }

  /**
   * 呼叫 API
   * @param {string} action
   * @param {object} data
   * @param {{silent?:boolean, loadingText?:string}} opts
   */
  async function call(action, data = {}, opts = {}) {
    const payload = Object.assign({ year: window.App ? window.App.state.year : undefined }, data);
    if (!opts.silent) U.loading(true, opts.loadingText);
    try {
      try {
        return await rawCall(action, payload);
      } catch (err) {
        if (err.code === 428) {
          // 高權限操作：要求 Google 重新驗證後重送
          if (!opts.silent) U.loading(false);
          const token = await window.Auth.reauthenticate(err.message);
          if (!opts.silent) U.loading(true, opts.loadingText);
          payload.reauthToken = token;
          return await rawCall(action, payload);
        }
        throw err;
      }
    } catch (err) {
      if (err.code === 401 && action !== 'auth.logout') {
        window.Auth && window.Auth.forceLogout(err.message);
      }
      throw err;
    } finally {
      if (!opts.silent) U.loading(false);
    }
  }

  window.Api = { login, call, clearSession, hasSession, ApiError };
})();

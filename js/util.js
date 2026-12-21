/**
 * util.js — 共用工具：HTML 轉義（防 XSS）、日期、Toast、確認對話框、檔案下載、Loading
 */
(function () {
  'use strict';

  /** 所有動態資料輸出到 innerHTML 前都必須經過 esc()，防止 XSS */
  function esc(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;');
  }

  const $ = (id) => document.getElementById(id);

  // ---------- 日期 ----------
  const pad2 = (n) => String(n).padStart(2, '0');
  function ymd(y, m, d) { return `${y}-${pad2(m)}-${pad2(d)}`; }
  function parse(dateStr) { const [y, m, d] = dateStr.split('-').map(Number); return { y, m, d }; }
  function dow(dateStr) { const { y, m, d } = parse(dateStr); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); }
  function addDays(dateStr, n) {
    const { y, m, d } = parse(dateStr);
    const t = new Date(Date.UTC(y, m - 1, d + n));
    return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  function mondayOf(dateStr) { const w = dow(dateStr); return addDays(dateStr, w === 0 ? -6 : 1 - w); }
  function rocShort(dateStr) { const { y, m, d } = parse(dateStr); return `${y - 1911}/${pad2(m)}/${pad2(d)}`; }
  function rocLong(dateStr) { const { y, m, d } = parse(dateStr); return `民國${y - 1911}年${m}月${d}日`; }
  const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  function todayStr() {
    const t = new Date();
    return ymd(t.getFullYear(), t.getMonth() + 1, t.getDate());
  }

  // ---------- Toast ----------
  let toastTimer = null;
  let toastAction = null;
  /**
   * @param {string} msg
   * @param {boolean} ok
   * @param {{label:string, run:Function}|null} action 錯誤訊息旁的按鈕（例如「怎麼辦？」）
   */
  function toast(msg, ok = true, action = null) {
    const el = $('toast');
    $('toast-msg').textContent = msg;
    $('toast-icon').className = ok ? 'fa-solid fa-circle-check text-emerald-400' : 'fa-solid fa-circle-exclamation text-rose-400';
    const btn = $('toast-action');
    toastAction = action;
    btn.textContent = action ? action.label : '';
    btn.classList.toggle('hidden', !action);
    el.classList.remove('translate-y-24', 'opacity-0');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('translate-y-24', 'opacity-0'), ok ? 3000 : action ? 9000 : 5500);
  }
  function runToastAction() {
    const a = toastAction;
    $('toast').classList.add('translate-y-24', 'opacity-0');
    if (a) a.run();
  }

  /** 「系統發生錯誤」類訊息加上發生時間，方便同仁回報 */
  function withErrorTime(msg) {
    if (!/系統發生錯誤/.test(msg || '') || /發生時間：/.test(msg)) return msg;
    const d = new Date();
    const t = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
    return msg + `（發生時間：${t}）`;
  }

  // ---------- 確認對話框（取代 window.confirm，風格一致） ----------
  function confirmDialog({ title = '請確認', message = '', okText = '確認', danger = false, input = null } = {}) {
    return new Promise((resolve) => {
      const modal = $('confirm-modal');
      $('confirm-title').textContent = title;
      $('confirm-message').textContent = message;
      const ok = $('confirm-ok');
      ok.textContent = okText;
      ok.className = 'px-5 py-2 text-white rounded-lg text-xs font-semibold shadow-sm ' + (danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-sky-600 hover:bg-sky-700');
      const inputWrap = $('confirm-input-wrap'), inputEl = $('confirm-input');
      if (input) { inputWrap.classList.remove('hidden'); inputEl.value = ''; inputEl.placeholder = input.placeholder || ''; $('confirm-input-label').textContent = input.label || ''; }
      else inputWrap.classList.add('hidden');
      modal.classList.remove('hidden');
      const done = (val) => {
        modal.classList.add('hidden');
        ok.removeEventListener('click', onOk); $('confirm-cancel').removeEventListener('click', onCancel);
        resolve(val);
      };
      const onOk = () => {
        if (input && input.required && !inputEl.value.trim()) { inputEl.focus(); return; }
        done(input ? inputEl.value.trim() : true);
      };
      const onCancel = () => done(input ? null : false);
      ok.addEventListener('click', onOk);
      $('confirm-cancel').addEventListener('click', onCancel);
    });
  }

  // ---------- Loading 遮罩 ----------
  let loadingCount = 0;
  function loading(on, text) {
    loadingCount = Math.max(0, loadingCount + (on ? 1 : -1));
    const el = $('loading-overlay');
    if (text) $('loading-text').textContent = text;
    el.classList.toggle('hidden', loadingCount === 0);
    if (loadingCount === 0) $('loading-text').textContent = '處理中…';
  }

  // ---------- 下載 Base64 檔案 ----------
  function downloadB64(file) {
    const bytes = window.SecureCrypto.unb64(file.b64);
    const blob = new Blob([bytes], { type: file.mime || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  /** 關鍵字比對：以空白（含全形空白）分隔多個關鍵字，全部都要出現（不分大小寫） */
  function matchKeywords(text, query) {
    const kws = String(query || '').toLowerCase().split(/[\s\u3000]+/).filter(Boolean);
    if (!kws.length) return true;
    const t = String(text || '').toLowerCase();
    return kws.every(k => t.includes(k));
  }

  /**
   * 讓一般 <select> 可以用旁邊的輸入框篩選選項（保留「全部」這類固定選項）
   * 每次 select 內容重建後呼叫 refresh 重新記住完整清單
   */
  function selectFilter(inputId, selectId, onChange, keepValues = ['all']) {
    const input = $(inputId), sel = $(selectId);
    const api = {
      refresh() { sel._all = [...sel.options].map(o => ({ v: o.value, t: o.text })); api.apply(false); },
      apply(fire = true) {
        const all = sel._all || [], prev = sel.value, q = input.value.trim();
        const list = all.filter(o => keepValues.includes(o.v) || matchKeywords(o.t, q));
        sel.innerHTML = list.map(o => `<option value="${esc(o.v)}">${esc(o.t)}</option>`).join('');
        const first = list.find(o => !keepValues.includes(o.v));
        if (q && first && (keepValues.includes(prev) || !list.some(o => o.v === prev))) sel.value = first.v; // 有關鍵字時自動選第一筆符合
        else if (list.some(o => o.v === prev)) sel.value = prev;
        if (fire && sel.value !== prev && onChange) onChange();
      }
    };
    input.addEventListener('input', () => api.apply(true));
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sel.focus(); } });
    return api;
  }

  function fmtH(v) { return (Math.round((Number(v) || 0) * 10) / 10).toFixed(1); }

  window.U = { esc, $, pad2, ymd, parse, dow, addDays, mondayOf, rocShort, rocLong, WEEK, todayStr,
               toast, runToastAction, withErrorTime, confirmDialog, loading, downloadB64, fmtH, matchKeywords, selectFilter };
})();

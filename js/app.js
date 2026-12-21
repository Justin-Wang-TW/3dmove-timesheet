/**
 * app.js — 應用程式狀態、資料載入、角色介面控制與事件委派
 * （CSP 禁止 inline onclick，所有互動都以 data-action / data-change 委派處理）
 */
(function () {
  'use strict';
  const { $, esc } = U;

  const state = {
    year: null, years: [], defaultYear: null, user: null,
    members: [], departments: [], projects: [], holidays: {}, monthClose: {}, logs: [],
    selectedDate: null, calMonth: 0, viewMode: 'day', weekStart: null, tab: 'log'
  };

  const actions = {};   // data-action="xxx"
  const changes = {};   // data-change="xxx"
  const forms = {};     // <form id="xxx">

  // ---------- 角色與查詢工具 ----------
  // 兼任：user.roles 為全部角色（例如 ['admin','auditor']），權限取聯集；user.role 為最高角色
  const role = () => (state.user ? state.user.role : 'staff');
  const roles = () => (state.user ? (state.user.roles || [state.user.role]) : ['staff']);
  const hasRole = (r) => roles().includes(r);
  const isAdmin = () => role() === 'admin';
  const isAuditor = () => role() === 'auditor';
  const isStaff = () => role() === 'staff';
  const isManager = isAuditor; // 代碼 auditor = 部門主管
  const isReviewer = () => hasRole('reviewer'); // 費用審核員：附加身分（審核出差旅費）
  // 出差旅費暫時只開放系統管理員（config.js TRAVEL_ADMIN_ONLY）
  const canUseTravel = () => !(window.APP_CONFIG && APP_CONFIG.TRAVEL_ADMIN_ONLY) || isAdmin();
  const canProxy = () => isAdmin(); // 只有系統管理員可以代填 / 異動他人工時
  const canViewStats = () => isAdmin() || isManager();
  const memberById = (id) => state.members.find(m => m.id === id);
  const projectById = (id) => state.projects.find(p => p.id === id);
  const CAT_LABEL = { execution: '執行案', bidding: '備標案', other: '其它工作', leave: '請假/補休' };
  const TYPE_LABEL = { normal: '正常', overtime: '加班', leave: '請假' };
  const ROLE_LABEL = { admin: '系統管理員', auditor: '部門主管', reviewer: '費用審核員', staff: '一般同仁' };
  const PROJECT_STATUS_LABEL = { Active: '進行中', Suspended: '停用', Archived: '封存' };
  const HOLIDAY_TYPE_LABEL = { holiday: '國定假日', makeup: '補班日', disaster: '停班停課', disaster_half: '停班停課（下午）', company: '公司特休日' };

  function isOffDay(date) {
    if (state.holidays[date]) return state.holidays[date].off;
    const w = U.dow(date); return w === 0 || w === 6;
  }
  function isMakeupDay(date) { const h = state.holidays[date]; return !!(h && !h.off && h.type !== 'disaster_half'); }
  function isMonthClosed(date) { const m = state.monthClose[date.slice(0, 7)]; return !!(m && m.status === 'Closed'); }
  function dayLocked(memberId, date) { return state.logs.some(l => l.m === memberId && l.d === date && l.l); }

  // 每日工時上限（後端 CONFIG.DAILY_MAX_HOURS 同步為 12，後端仍會再強制檢查）
  const DAILY_MAX_HOURS = 12;
  /** 某人某日加上 addHours 後是否超過每日上限；excludeId 為修改中的那一筆（不重複計算） */
  function checkDailyMax(memberId, date, addHours, excludeId) {
    const cur = state.logs.filter(l => l.m === memberId && l.d === date && l.id !== excludeId).reduce((s, l) => s + l.h, 0);
    const total = cur + addHours;
    return total > DAILY_MAX_HOURS
      ? { ok: false, reason: `${date} 累計工時將達 ${U.fmtH(total)} 小時，超過單日 ${DAILY_MAX_HOURS} 小時上限（已登記 ${U.fmtH(cur)} 小時）。` }
      : { ok: true };
  }

  /** 前端預先判斷（後端仍會再強制檢查一次） */
  function canWriteDay(memberId, date) {
    if (isMonthClosed(date)) return { ok: false, reason: date.slice(0, 7) + ' 已月結，需由系統管理員取消月結後才能異動。' };
    if (!isAdmin() && memberId !== state.user.memberId) return { ok: false, reason: '僅能操作本人工時。' };
    if (!isAdmin() && dayLocked(memberId, date)) return { ok: false, reason: '此日已有審核鎖定之工時，需由系統管理員解鎖後才能異動。' };
    return { ok: true };
  }

  // ---------- 載入與重設 ----------
  async function start() {
    await load(null);
  }

  async function load(year) {
    const prevSelected = state.selectedDate;
    const data = await Api.call('init.bootstrap', year ? { year } : {}, { loadingText: '正在載入資料…' });
    Auth.notePing();
    state.year = data.year;
    state.years = data.years;
    state.defaultYear = data.defaultYear;
    state.user = data.user;
    state.members = data.members;
    state.departments = data.departments || [];
    state.projects = data.projects;
    state.holidays = {};
    data.holidays.forEach(h => { state.holidays[h.date] = { name: h.name, off: h.off, type: h.type, source: h.source }; });
    state.monthClose = {};
    data.monthClose.forEach(c => { state.monthClose[c.month] = c; });
    state.logs = data.worklogs;

    if (!prevSelected || prevSelected.slice(0, 4) !== String(state.year)) {
      const today = U.todayStr();
      state.selectedDate = today.slice(0, 4) === String(state.year) ? today : firstWorkday(state.year);
    }
    state.calMonth = Number(state.selectedDate.slice(5, 7)) - 1;
    state.weekStart = U.mondayOf(state.selectedDate);
    renderAll();
  }

  function firstWorkday(year) {
    let d = `${year}-01-01`;
    for (let i = 0; i < 14 && isOffDay(d); i++) d = U.addDays(d, 1);
    return d;
  }

  function reset() {
    Object.assign(state, { year: null, years: [], user: null, members: [], departments: [], projects: [], holidays: {}, monthClose: {}, logs: [], selectedDate: null, tab: 'log' });
    if (window.Stats) Stats.destroyCharts();
    if (window.Travel) Travel.reset();
  }

  // ---------- 狀態變更（API 成功後更新本地資料） ----------
  function applyCreated(list) { state.logs = list.concat(state.logs); }
  function applyUpdated(log) { state.logs = state.logs.map(l => (l.id === log.id ? log : l)); }
  function applyDeleted(id) { state.logs = state.logs.filter(l => l.id !== id); }
  function applyLock(ids, locked, by, at) {
    const set = new Set(ids);
    state.logs.forEach(l => { if (set.has(l.id)) { l.l = locked ? 1 : 0; l.lb = locked ? by : ''; l.la = locked ? at : ''; } });
  }

  function refreshViews() {
    Log.render();
    if (state.tab === 'stats') Stats.render();
    Manage.renderMembers();
    updateIndicators();
  }

  // ---------- 畫面 ----------
  function renderAll() {
    delete $('audit-tbody').dataset.loaded;
    syncRoleUI();
    $('title-year').textContent = state.year;
    $('title-roc').textContent = `民國 ${state.year - 1911} 年度`;
    document.querySelectorAll('.js-year').forEach(el => { el.textContent = state.year; });
    $('year-select').innerHTML = state.years.map(y => `<option value="${y}" ${y === state.year ? 'selected' : ''}>${y}（民國${y - 1911}）</option>`).join('');
    Log.init();
    Stats.populateFilters();
    Manage.render();
    updateIndicators();
    checkSetupGuidance();
    switchTab(state.tab);
    if (window.Travel && canUseTravel()) Travel.refreshBadge();
  }

  function syncRoleUI() {
    const u = state.user;
    $('current-auth-badge').textContent = `${u.name}（${u.email}）`;
    const pill = $('user-role-pill');
    pill.textContent = roles().map(r => ROLE_LABEL[r]).join('＋');
    pill.className = 'px-2 py-0.5 rounded text-[10px] font-bold border ' +
      (u.role === 'admin' ? 'bg-sky-900 text-sky-200 border-sky-700' : u.role === 'auditor' ? 'bg-amber-900 text-amber-200 border-amber-700' : 'bg-slate-800 text-slate-300 border-slate-700');
    document.querySelectorAll('.admin-only').forEach(el => el.classList.toggle('hidden', !isAdmin()));
    // 分頁：一般同仁只有「工時填報」；部門主管多「工時統計」（唯讀）；系統管理員全部
    $('tabBtn-stats').classList.toggle('hidden', !canViewStats());
    $('tabBtn-travel').classList.toggle('hidden', !canUseTravel());
    ['projects', 'members', 'system'].forEach(t => $(`tabBtn-${t}`).classList.toggle('hidden', !isAdmin()));
    $('tabLabel-stats').textContent = isAdmin() ? '統計與審核' : '工時統計';
    $('projects-permission-banner').classList.toggle('hidden', isAdmin());
    $('members-permission-banner').classList.toggle('hidden', isAdmin());
    $('auditor-action-panel').classList.toggle('hidden', !isAdmin());
    $('report-panel').classList.toggle('hidden', !isAdmin());
    $('my-rpt-hint').classList.toggle('hidden', isAdmin()); // 一般同仁、部門主管：只能下載本人報表且有次數限制
    $('summary-ops-head').classList.toggle('hidden', !isAdmin());
    const note = $('manager-readonly-note');
    note.classList.toggle('hidden', !isManager());
    if (isManager()) $('manager-readonly-text').textContent =
      `部門主管檢視模式（唯讀）：可檢閱 ${(u.managedDepts || []).join('、') || '（未設定管轄部門）'} 同仁的工時統計，無法鎖定、修改或匯出。`;
    $('log-member').disabled = !isAdmin();
  }

  function updateIndicators() {
    const sel = state.selectedDate;
    const scope = isAdmin() ? state.logs : state.logs.filter(l => l.m === state.user.memberId);
    const dayH = scope.filter(l => l.d === sel).reduce((s, l) => s + l.h, 0);
    const ym = sel.slice(0, 7);
    const monH = scope.filter(l => l.d.slice(0, 7) === ym).reduce((s, l) => s + l.h, 0);
    const locked = scope.filter(l => l.l).length;
    $('indicator-today-hours').innerHTML = `${U.fmtH(dayH)} <span class="text-xs font-normal text-slate-400">hr</span>`;
    $('indicator-month-hours').innerHTML = `${U.fmtH(monH)} <span class="text-xs font-normal text-slate-400">hr</span>`;
    $('indicator-locked-count').innerHTML = `${locked} <span class="text-xs font-normal text-slate-400">筆</span>`;
    $('indicator-unlocked-count').innerHTML = `${scope.length - locked} <span class="text-xs font-normal text-slate-400">筆</span>`;
  }

  function checkSetupGuidance() {
    const banner = $('setup-guidance-banner');
    const active = state.projects.filter(p => p.status === 'Active').length;
    const show = isAdmin() && (active === 0 || state.members.length <= 1);
    banner.classList.toggle('hidden', !show);
    if (show) $('setup-guidance-text').textContent =
      `目前 ${state.year} 年度專案庫有 ${active} 件進行中專案、人員名冊有 ${state.members.length} 位。請先建立專案庫與同仁名冊。`;
  }

  function switchTab(tab) {
    if ((['projects', 'members', 'system'].includes(tab) && !isAdmin()) || (tab === 'stats' && !canViewStats()) || (tab === 'travel' && !canUseTravel())) tab = 'log';
    state.tab = tab;
    ['log', 'travel', 'stats', 'projects', 'members', 'system'].forEach(t => {
      $(`view-${t}`).classList.toggle('hidden', t !== tab);
      $(`tabBtn-${t}`).classList.toggle('active', t === tab);
    });
    if (tab === 'stats') setTimeout(() => Stats.render(), 30);
    if (tab === 'system') Manage.renderSystem();
    if (tab === 'travel' && window.Travel) Travel.show().catch(handleError);
  }

  // ---------- 錯誤處理 ----------
  function handleError(err) {
    if (!err) return;
    if (err.code === 401) return; // 已導回登入畫面
    const msg = U.withErrorTime(err.message || '操作失敗');
    U.toast(msg, false, window.Help ? Help.actionFor(msg) : null);
  }

  /** 包裝 action：自動捕捉錯誤 */
  function guarded(fn) {
    return async (...args) => { try { await fn(...args); } catch (e) { handleError(e); } };
  }

  // ---------- 事件委派 ----------
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const fn = actions[el.dataset.action];
    if (fn) { e.preventDefault(); guarded(fn)(el, e); }
  });
  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-change]');
    if (!el) return;
    const fn = changes[el.dataset.change];
    if (fn) guarded(fn)(el, e);
  });
  document.addEventListener('submit', (e) => {
    const fn = forms[e.target.id];
    if (fn) { e.preventDefault(); guarded(fn)(e.target, e); }
  });

  Object.assign(actions, {
    tab: (el) => switchTab(el.dataset.tab),
    logout: async () => {
      if (await U.confirmDialog({ title: '登出', message: '確定要登出工時系統嗎？', okText: '登出' })) Auth.logout(false);
    },
    refresh: async () => { await load(state.year); U.toast('已載入最新資料'); },
    'modal-close': (el) => $(el.dataset.target).classList.add('hidden'),
    'reauth-cancel': () => Auth.cancelReauth(),
    'toast-action': () => U.runToastAction()
  });
  changes['switch-year'] = async (el) => { await load(Number(el.value)); U.toast(`已切換至 ${state.year} 年度`); };

  // 切回分頁時若資料已久未更新，自動重新整理
  let lastLoad = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Api.hasSession() && state.year && Date.now() - lastLoad > 5 * 60000) {
      lastLoad = Date.now();
      load(state.year).catch(handleError);
    }
  });

  window.App = {
    state, actions, changes, forms, start, load, reset, switchTab, refreshViews, updateIndicators, checkSetupGuidance,
    applyCreated, applyUpdated, applyDeleted, applyLock, handleError,
    isAdmin, isAuditor, isManager, isStaff, isReviewer, canUseTravel, roles, hasRole, canProxy, canViewStats, memberById, projectById, isOffDay, isMakeupDay, isMonthClosed, dayLocked, canWriteDay, checkDailyMax, DAILY_MAX_HOURS,
    CAT_LABEL, TYPE_LABEL, ROLE_LABEL, PROJECT_STATUS_LABEL, HOLIDAY_TYPE_LABEL, esc
  };

  window.addEventListener('DOMContentLoaded', () => Auth.init());
})();

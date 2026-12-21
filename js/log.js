/**
 * log.js — 行事曆、單日填報、整週檢視與快速填報、複製前一日/上週、修改與刪除
 */
(function () {
  'use strict';
  const { $, esc } = U;
  const S = () => App.state;

  /** 目前檢視的人員：一般同仁固定本人；管理員/主管依表單選擇 */
  function viewMemberId() {
    if (!App.isAdmin()) return S().user.memberId;
    return $('log-member').value || S().user.memberId;
  }
  function memberLogs(date) { const id = viewMemberId(); return S().logs.filter(l => l.m === id && (!date || l.d === date)); }

  const CAT_SHORT = { execution: '執行案', bidding: '備標案', other: '其它工作' };

  /** 專案選單：有搜尋關鍵字時跨所有專案性質搜尋，否則只列出所選性質的專案 */
  function projectList(cat, keepId, q) {
    return S().projects.filter(p => {
      if (p.status !== 'Active' && p.id !== keepId) return false;
      if (q) return U.matchKeywords(p.code + ' ' + p.name, q);
      return p.cat === cat;
    });
  }

  function projectOptions(cat, keepId, q) {
    const list = projectList(cat, keepId, q);
    if (!list.length) return q ? '<option value="">（查無符合關鍵字的專案）</option>' : '<option value="">（此類別尚無進行中專案，請管理員建立）</option>';
    return list.map(p => `<option value="${esc(p.id)}">[${esc(p.code)}] ${esc(p.name)}${q ? '（' + CAT_SHORT[p.cat] + '）' : ''}${p.status !== 'Active' ? '（' + (p.status === 'Suspended' ? '已停用' : '已封存') + '）' : ''}</option>`).join('');
  }

  // 每組「性質 / 專案 / 搜尋框」的對應
  const PROJECT_GROUPS = [
    { cat: 'log-category', proj: 'log-project', search: 'log-project-search' },
    { cat: 'wk-category', proj: 'wk-project', search: 'wk-project-search' },
    { cat: 'edit-log-category', proj: 'edit-log-project', search: 'edit-log-project-search' }
  ];
  const groupOf = (projId) => PROJECT_GROUPS.find(g => g.proj === projId);

  /** 選到某專案時，自動把「專案性質」切成該專案的類別 */
  function syncCategory(g) {
    const p = App.projectById($(g.proj).value);
    if (p && ['execution', 'bidding', 'other'].includes(p.cat)) $(g.cat).value = p.cat;
  }

  function bindProjectSearch() {
    PROJECT_GROUPS.forEach(g => {
      const input = $(g.search);
      if (input.dataset.bound) return;
      input.dataset.bound = '1';
      input.addEventListener('input', () => updateProjectSelect(g.cat, g.proj));
      input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $(g.proj).focus(); } });
      $(g.proj).addEventListener('change', () => syncCategory(g));
    });
  }

  function memberOptions(selectedId) {
    // 只有系統管理員可代填；其他角色只會看到本人
    const list = App.isAdmin() ? S().members.filter(m => m.status === 'Active' || m.id === selectedId)
                               : S().members.filter(m => m.id === S().user.memberId);
    return list.map(m => `<option value="${esc(m.id)}" ${m.id === selectedId ? 'selected' : ''}>${esc(m.name)}（${esc(m.dept)}）</option>`).join('');
  }

  function init() {
    const prev = $('log-member').value;
    const keep = S().members.some(m => m.id === prev) ? prev : S().user.memberId;
    $('log-member').innerHTML = memberOptions(keep);
    $('log-member').value = keep;
    $('log-member').onchange = () => render();
    bindProjectSearch();
    updateProjectSelect('log-category', 'log-project');
    updateProjectSelect('wk-category', 'wk-project');
    toggleLeave('log-type', 'log-project-fields', 'log-leave-hint');
    toggleLeave('wk-type', null, null);
    // 「下載我的工時報表」月份選單
    const months = Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1} 月</option>`).join('');
    if (!$('my-rpt-from').options.length) {
      $('my-rpt-from').innerHTML = months; $('my-rpt-to').innerHTML = months;
      const t = U.todayStr();
      $('my-rpt-from').value = '1';
      $('my-rpt-to').value = t.slice(0, 4) === String(S().year) ? String(Number(t.slice(5, 7))) : '12';
    }
    setMode(S().viewMode);
    render();
  }

  function updateProjectSelect(catId, projId, keepId) {
    const g = groupOf(projId);
    const q = g ? $(g.search).value.trim() : '';
    const prev = keepId || $(projId).value;
    $(projId).innerHTML = projectOptions($(catId).value, keepId, q);
    const list = projectList($(catId).value, keepId, q);
    if (prev && list.some(p => p.id === prev)) $(projId).value = prev;
    if (g) {
      syncCategory(g);
      const hint = $(g.proj + '-hint');
      if (hint) {
        hint.classList.toggle('hidden', !q);
        hint.className = 'text-[11px] mt-1 ' + (q ? '' : 'hidden ') + (list.length ? 'text-emerald-700' : 'text-rose-600');
        hint.textContent = list.length ? `找到 ${list.length} 個專案，已選取「${$(projId).options[$(projId).selectedIndex].text}」，可在下方選單切換` : '查無符合的專案，請換個關鍵字';
      }
    }
  }

  /** 送出時以「所選專案的實際類別」為準，避免搜尋後性質欄位不一致 */
  function catOf(projId, catId) {
    const p = App.projectById($(projId).value);
    return p ? p.cat : $(catId).value;
  }

  function toggleLeave(typeId, fieldsId, hintId) {
    const leave = $(typeId).value === 'leave';
    if (fieldsId) $(fieldsId).classList.toggle('hidden', leave);
    if (hintId) $(hintId).classList.toggle('hidden', !leave);
    if (typeId === 'wk-type') { $('wk-category').disabled = leave; $('wk-project').disabled = leave; $('wk-project-search').disabled = leave; }
  }

  // ---------- 行事曆 ----------
  function renderCalendar() {
    const year = S().year, mi = S().calMonth;
    $('calendar-header-title').textContent = `${year}年 ${mi + 1}月（民國${year - 1911}年）`;
    const first = new Date(year, mi, 1).getDay();
    const days = new Date(year, mi + 1, 0).getDate();
    const prevDays = new Date(year, mi, 0).getDate();
    const mid = viewMemberId();
    const html = [];
    for (let i = first - 1; i >= 0; i--) html.push(`<div class="p-2 text-center text-slate-300">${prevDays - i}</div>`);
    for (let d = 1; d <= days; d++) {
      const ds = U.ymd(year, mi + 1, d);
      const hol = S().holidays[ds];
      const off = App.isOffDay(ds), makeup = App.isMakeupDay(ds);
      const logs = S().logs.filter(l => l.m === mid && l.d === ds);
      const total = logs.reduce((s, l) => s + l.h, 0);
      const locked = logs.some(l => l.l);
      const sel = ds === S().selectedDate;
      let cls = 'calendar-cell p-1.5 text-center rounded-xl cursor-pointer border flex flex-col justify-between h-14 ';
      if (sel) cls += 'bg-sky-600 text-white font-bold border-sky-600 shadow-sm ';
      else if (makeup) cls += 'bg-violet-50 border-violet-200 text-violet-700 font-semibold ';
      else if (off) cls += 'bg-rose-50/70 border-rose-100 text-rose-600 font-semibold hover:bg-rose-100/70 ';
      else cls += 'bg-slate-50/80 border-slate-100 text-slate-700 hover:bg-slate-100 ';
      let ind = '';
      if (logs.length) {
        const dot = locked ? 'bg-amber-400' : (sel ? 'bg-white' : 'bg-emerald-500');
        ind = `<div class="flex items-center justify-center gap-1"><span class="w-1.5 h-1.5 rounded-full ${dot}"></span><span class="text-[9px] ${sel ? 'text-white' : 'text-slate-500'} font-mono">${U.fmtH(total)}h</span></div>`;
      } else if (hol) {
        ind = `<span class="text-[9px] truncate block ${sel ? 'text-white' : makeup ? 'text-violet-600' : 'text-rose-500'} font-normal">${esc(hol.name)}</span>`;
      }
      html.push(`<div data-action="select-date" data-date="${ds}" class="${cls}">
        <div class="flex justify-between items-start leading-none"><span class="text-xs">${d}</span>${locked ? `<i class="fa-solid fa-lock text-[9px] ${sel ? 'text-amber-200' : 'text-amber-500'}"></i>` : ''}</div>${ind}</div>`);
    }
    const tail = (first + days) % 7 === 0 ? 0 : 7 - ((first + days) % 7);
    for (let n = 1; n <= tail; n++) html.push(`<div class="p-2 text-center text-slate-300">${n}</div>`);
    $('calendar-grid').innerHTML = html.join('');

    const ym = `${year}-${U.pad2(mi + 1)}`;
    const mc = S().monthClose[ym];
    const box = $('calendar-month-closed');
    if (mc && mc.status === 'Closed') {
      box.classList.remove('hidden');
      box.innerHTML = `<i class="fa-solid fa-flag-checkered mr-1"></i><b>${mi + 1} 月已月結</b>：由 ${esc(mc.closedBy)} 於 ${esc((mc.closedAt || '').replace('T', ' ').slice(0, 16))} 結算，本月工時不可異動。`;
    } else box.classList.add('hidden');
  }

  // ---------- 單日 ----------
  function renderDay() {
    const ds = S().selectedDate, mid = viewMemberId();
    const m = App.memberById(mid);
    $('form-selected-date-badge').textContent = ds;
    $('form-roc-date').textContent = `（${U.rocLong(ds)}・星期${U.WEEK[U.dow(ds)]}）`;
    const hol = S().holidays[ds];
    const hi = $('calendar-holiday-info');
    if (hol) { hi.classList.remove('hidden'); hi.innerHTML = `<i class="fa-solid fa-star text-rose-500 mr-1.5"></i><b>${App.HOLIDAY_TYPE_LABEL[hol.type] || (hol.off ? '國定假日' : '補班日')}：</b>${esc(hol.name)}`; }
    else hi.classList.add('hidden');

    const logs = memberLogs(ds);
    const total = logs.reduce((s, l) => s + l.h, 0);
    $('selected-date-total-badge').textContent = `當日累計：${U.fmtH(total)} 小時`;
    $('selected-date-summary-title').textContent = `${ds} 工時紀錄${m ? '（' + m.name + '）' : ''}`;

    const w = App.canWriteDay(mid, ds);
    const banner = $('day-locked-banner');
    banner.classList.toggle('hidden', w.ok && !logs.some(l => l.l));
    $('day-locked-text').textContent = !w.ok ? w.reason : '此日部分工時已審核鎖定；您以系統管理員身分仍可直接修改，所有修改都會寫入稽核紀錄。';

    if (!logs.length) {
      $('selected-date-logs-container').innerHTML = `<div class="py-8 text-center text-slate-400 text-xs"><i class="fa-regular fa-clipboard text-2xl mb-2 opacity-50"></i><p>此日尚無工時登記，可填寫上方表單送出。</p></div>`;
      return;
    }
    $('selected-date-logs-container').innerHTML = logs.map(logCard).join('');
  }

  function catBadge(c) {
    const color = { execution: 'bg-sky-100 text-sky-800', bidding: 'bg-amber-100 text-amber-800', other: 'bg-slate-100 text-slate-700', leave: 'bg-teal-100 text-teal-800' }[c] || 'bg-slate-100';
    return `<span class="text-[10px] px-2 py-0.5 rounded font-medium ${color}">${esc(App.CAT_LABEL[c] || c)}</span>`;
  }

  function actionButtons(l) {
    const w = App.canWriteDay(l.m, l.d);
    const parts = [];
    if (App.isAdmin() && !App.isMonthClosed(l.d)) {
      parts.push(`<button data-action="log-lock" data-id="${esc(l.id)}" data-lock="${l.l ? 0 : 1}" class="px-2 py-1 text-[11px] rounded ${l.l ? 'bg-white border border-amber-300 text-amber-700 hover:bg-amber-50' : 'bg-amber-600 text-white hover:bg-amber-700'}">${l.l ? '<i class="fa-solid fa-unlock mr-1"></i>解鎖' : '<i class="fa-solid fa-lock mr-1"></i>鎖定'}</button>`);
    }
    if (w.ok && (!l.l || App.isAdmin())) {
      parts.push(`<button data-action="log-edit" data-id="${esc(l.id)}" title="修改" class="w-7 h-7 rounded-lg text-slate-400 hover:text-sky-600 hover:bg-sky-50"><i class="fa-regular fa-pen-to-square text-xs"></i></button>`);
      parts.push(`<button data-action="log-delete" data-id="${esc(l.id)}" title="刪除" class="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"><i class="fa-regular fa-trash-can text-xs"></i></button>`);
    } else if (l.l) {
      parts.push(`<span class="text-[11px] text-slate-400 px-2 py-1 bg-slate-100 rounded" title="已審核鎖定"><i class="fa-solid fa-lock"></i> 鎖定禁改</span>`);
    }
    return parts.join('');
  }

  function logCard(l) {
    const lockBadge = l.l
      ? `<span class="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full"><i class="fa-solid fa-lock text-[9px]"></i> 已鎖定</span>`
      : `<span class="inline-flex items-center gap-1 text-[10px] text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded"><i class="fa-solid fa-lock-open text-[9px]"></i> 待審核</span>`;
    const ot = l.t === 'overtime' ? '<span class="text-[10px] bg-rose-50 text-rose-600 px-1.5 py-0.5 rounded font-medium">加班</span>' : '';
    return `<div class="p-3 border ${l.l ? 'border-amber-200 bg-amber-50/30' : 'border-slate-200/80 bg-slate-50'} rounded-xl flex items-center justify-between gap-3">
      <div class="space-y-1 min-w-0">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="font-bold text-xs text-slate-800">${esc(l.mn)}</span>${catBadge(l.c)}${ot}${lockBadge}
          <span class="text-xs font-semibold text-slate-700 truncate">${esc(l.pn)}</span>
        </div>
        ${l.n ? `<p class="text-[11px] text-slate-500 pl-1 break-all"><i class="fa-solid fa-angle-right text-[10px] mr-1 text-slate-400"></i>${esc(l.n)}</p>` : ''}
        ${l.l && l.lb ? `<p class="text-[10px] text-amber-600 font-medium pl-1">由主管 ${esc(l.lb)} 審核鎖定</p>` : ''}
        ${l.ub ? `<p class="text-[10px] text-slate-400 pl-1">最後修改：${esc(l.ub)}</p>` : ''}
      </div>
      <div class="flex items-center gap-2 shrink-0"><span class="font-bold text-sm text-sky-700">${U.fmtH(l.h)} <span class="text-xs font-normal">hr</span></span>${actionButtons(l)}</div>
    </div>`;
  }

  // ---------- 整週 ----------
  function weekDates() { const out = []; for (let i = 0; i < 7; i++) out.push(U.addDays(S().weekStart, i)); return out; }

  function renderWeek() {
    const dates = weekDates(), mid = viewMemberId(), m = App.memberById(mid);
    $('week-title').textContent = `${dates[0]} ～ ${dates[6]}${m ? '（' + m.name + '）' : ''}`;
    const logs = S().logs.filter(l => l.m === mid && l.d >= dates[0] && l.d <= dates[6]);
    const rows = {};
    logs.forEach(l => {
      const k = l.p + '|' + l.t;
      if (!rows[k]) rows[k] = { name: l.pn, cat: l.c, type: l.t, h: {} };
      rows[k].h[l.d] = (rows[k].h[l.d] || 0) + l.h;
    });
    const head = dates.map(d => {
      const off = App.isOffDay(d), hol = S().holidays[d];
      const sel = d === S().selectedDate;
      return `<th data-action="select-date" data-date="${d}" class="py-2 px-1 text-center cursor-pointer ${sel ? 'bg-sky-600 text-white' : off ? 'bg-rose-50 text-rose-600' : 'bg-slate-100 text-slate-600'}">
        <div>週${U.WEEK[U.dow(d)]}</div><div class="font-mono text-[10px] font-normal">${d.slice(5)}</div>${hol ? `<div class="text-[9px] font-normal truncate max-w-[70px] mx-auto">${esc(hol.name)}</div>` : ''}</th>`;
    }).join('');
    const body = Object.keys(rows).map(k => {
      const r = rows[k], sum = dates.reduce((s, d) => s + (r.h[d] || 0), 0);
      return `<tr class="border-b border-slate-100"><td class="py-2 px-2 text-left">${catBadge(r.cat)} <span class="font-medium text-slate-700">${esc(r.name)}</span>${r.type === 'overtime' ? ' <span class="text-[10px] text-rose-600">加班</span>' : ''}</td>
        ${dates.map(d => `<td class="py-2 px-1 text-center font-mono ${r.h[d] ? 'text-slate-800' : 'text-slate-300'}">${r.h[d] ? U.fmtH(r.h[d]) : '-'}</td>`).join('')}
        <td class="py-2 px-2 text-right font-bold text-sky-700 font-mono">${U.fmtH(sum)}</td></tr>`;
    }).join('');
    const totals = dates.map(d => logs.filter(l => l.d === d).reduce((s, l) => s + l.h, 0));
    const weekSum = totals.reduce((a, b) => a + b, 0);
    $('week-table').innerHTML = `<thead><tr><th class="py-2 px-2 text-left bg-slate-100 text-slate-600 min-w-[180px]">專案 / 項目</th>${head}<th class="py-2 px-2 text-right bg-slate-100 text-slate-600">合計</th></tr></thead>
      <tbody>${body || `<tr><td colspan="9" class="py-6 text-center text-slate-400">本週尚無工時紀錄</td></tr>`}</tbody>
      <tfoot><tr class="bg-slate-50 font-bold"><td class="py-2 px-2">每日合計</td>${totals.map(t => `<td class="py-2 px-1 text-center font-mono ${t > 0 ? 'text-slate-800' : 'text-slate-300'}">${U.fmtH(t)}</td>`).join('')}<td class="py-2 px-2 text-right font-mono text-sky-700">${U.fmtH(weekSum)}</td></tr></tfoot>`;
    $('selected-date-total-badge').textContent = `本週累計：${U.fmtH(weekSum)} 小時`;

    $('wk-hours').innerHTML = dates.map(d => {
      const w = App.canWriteDay(mid, d), inYear = d.slice(0, 4) === String(S().year);
      const dis = !w.ok || !inYear;
      return `<div class="text-center"><div class="text-[10px] mb-0.5 ${App.isOffDay(d) ? 'text-rose-500' : 'text-slate-500'}">週${U.WEEK[U.dow(d)]} ${d.slice(5)}</div>
        <input type="number" step="0.5" min="0" max="12" data-date="${d}" class="week-input" ${dis ? `disabled title="${esc(inYear ? w.reason : '不屬於本年度')}"` : ''} placeholder="${App.isOffDay(d) ? '休' : '0'}"></div>`;
    }).join('');
  }

  function setMode(mode) {
    S().viewMode = mode;
    $('mode-day').classList.toggle('active', mode === 'day');
    $('mode-week').classList.toggle('active', mode === 'week');
    $('day-panel').classList.toggle('hidden', mode !== 'day');
    $('week-panel').classList.toggle('hidden', mode !== 'week');
  }

  function render() {
    renderCalendar();
    renderDay();
    if (S().viewMode === 'week') renderWeek();
    App.updateIndicators();
  }

  function selectDate(ds) {
    S().selectedDate = ds;
    S().calMonth = Number(ds.slice(5, 7)) - 1;
    S().weekStart = U.mondayOf(ds);
    render();
  }

  // ---------- 動作 ----------
  Object.assign(App.actions, {
    'select-date': (el) => selectDate(el.dataset.date),
    'cal-prev': () => { if (S().calMonth > 0) { S().calMonth--; renderCalendar(); } },
    'cal-next': () => { if (S().calMonth < 11) { S().calMonth++; renderCalendar(); } },
    'cal-today': () => {
      const t = U.todayStr();
      selectDate(t.slice(0, 4) === String(S().year) ? t : `${S().year}-01-04`);
    },
    'view-mode': (el) => { setMode(el.dataset.mode); render(); },
    'week-prev': () => { const n = U.addDays(S().weekStart, -7); if (n.slice(0, 4) <= String(S().year) && U.addDays(n, 6).slice(0, 4) >= String(S().year)) { S().weekStart = n; renderWeek(); } },
    'week-next': () => { const n = U.addDays(S().weekStart, 7); if (n.slice(0, 4) <= String(S().year)) { S().weekStart = n; renderWeek(); } },

    'week-save': async () => {
      const type = $('wk-type').value;
      const entries = [];
      document.querySelectorAll('#wk-hours input').forEach(inp => {
        const h = Number(inp.value);
        if (!inp.disabled && h > 0) entries.push({ date: inp.dataset.date, memberId: viewMemberId(), workType: type,
          category: catOf('wk-project', 'wk-category'), projectId: $('wk-project').value, hours: h, note: $('wk-note').value.trim() });
      });
      if (!entries.length) { U.toast('請至少輸入一天的時數', false); return; }
      if (type !== 'leave' && !$('wk-project').value) { U.toast('請選擇專案', false); return; }
      for (const e of entries) {
        const m = App.checkDailyMax(e.memberId, e.date, e.hours);
        if (!m.ok) { App.handleError({ message: m.reason }); return; }
      }
      const res = await Api.call('worklog.create', { entries });
      App.applyCreated(res.created);
      document.querySelectorAll('#wk-hours input').forEach(inp => { inp.value = ''; });
      App.refreshViews();
      U.toast(res.message || '已儲存');
    },

    'copy-day': async () => {
      const ok = await U.confirmDialog({ title: '複製前一日', message: `將「${S().selectedDate} 之前最近一個有工時的日子」的所有紀錄複製到 ${S().selectedDate}。` });
      if (!ok) return;
      const res = await Api.call('worklog.copy', { mode: 'day', targetDate: S().selectedDate, memberId: viewMemberId() });
      App.applyCreated(res.created); App.refreshViews();
      U.toast(res.message, true);
      if (res.skipped && res.skipped.length) setTimeout(() => U.toast('略過：' + res.skipped.slice(0, 3).join('；'), false), 3200);
    },

    'copy-week': async () => {
      const mon = U.mondayOf(S().selectedDate);
      const ok = await U.confirmDialog({ title: '複製上週到本週', message: `將上週（${U.addDays(mon, -7)} ～ ${U.addDays(mon, -1)}）的工時逐日複製到本週（${mon} ～ ${U.addDays(mon, 6)}）。\n國定假日、週末、已鎖定或已月結的日子會自動略過。` });
      if (!ok) return;
      const res = await Api.call('worklog.copy', { mode: 'week', targetDate: S().selectedDate, memberId: viewMemberId() });
      App.applyCreated(res.created); App.refreshViews();
      U.toast(res.message, true);
      if (res.skipped && res.skipped.length) setTimeout(() => U.toast('略過：' + res.skipped.slice(0, 3).join('；') + (res.skipped.length > 3 ? '…' : ''), false), 3200);
    },

    'log-delete': async (el) => {
      const l = S().logs.find(x => x.id === el.dataset.id); if (!l) return;
      const ok = await U.confirmDialog({ title: '刪除工時紀錄', message: `確定刪除 ${l.d}「${l.pn}」${U.fmtH(l.h)} 小時？\n（系統會保留刪除紀錄於稽核表）`, okText: '刪除', danger: true });
      if (!ok) return;
      const res = await Api.call('worklog.delete', { logId: l.id });
      App.applyDeleted(res.deletedId); App.refreshViews(); U.toast(res.message);
    },

    'log-lock': async (el) => {
      const lock = el.dataset.lock === '1';
      const res = await Api.call('worklog.setLock', { logIds: [el.dataset.id], lock, scope: 'single' });
      App.applyLock(res.changedIds, res.locked, res.lockedBy, res.lockedAt); App.refreshViews(); U.toast(res.message);
    },

    'log-edit': (el) => openEdit(el.dataset.id),

    'report-mine': async () => {
      const from = Number($('my-rpt-from').value), to = Number($('my-rpt-to').value);
      if (from > to) { U.toast('起始月份不可晚於結束月份', false); return; }
      const res = await Api.call('report.person', { memberId: S().user.memberId, fromMonth: from, toMonth: to }, { loadingText: '正在產出您的 Excel 工時報表…' });
      U.downloadB64(res.file); U.toast(res.message);
    }
  });

  Object.assign(App.changes, {
    'log-category': () => { $('log-project-search').value = ''; updateProjectSelect('log-category', 'log-project'); },
    'log-type': () => toggleLeave('log-type', 'log-project-fields', 'log-leave-hint'),
    'wk-category': () => { $('wk-project-search').value = ''; updateProjectSelect('wk-category', 'wk-project'); },
    'wk-type': () => toggleLeave('wk-type', null, null),
    'edit-category': () => { $('edit-log-project-search').value = ''; updateProjectSelect('edit-log-category', 'edit-log-project'); },
    'edit-type': () => toggleLeave('edit-log-type', 'edit-log-project-fields', null)
  });

  App.forms['worklog-form'] = async () => {
    const type = $('log-type').value;
    const entry = { date: S().selectedDate, memberId: viewMemberId(), workType: type, category: catOf('log-project', 'log-category'),
      projectId: $('log-project').value, hours: Number($('log-hours').value), note: $('log-note').value.trim() };
    if (type !== 'leave' && !entry.projectId) { U.toast('請先選擇專案（若尚無專案請管理員建立）', false); return; }
    const w = App.canWriteDay(entry.memberId, entry.date);
    if (!w.ok) { U.toast(w.reason, false); return; }
    const m = App.checkDailyMax(entry.memberId, entry.date, entry.hours);
    if (!m.ok) { App.handleError({ message: m.reason }); return; }
    const res = await Api.call('worklog.create', { entries: [entry] });
    App.applyCreated(res.created);
    $('log-note').value = '';
    App.refreshViews();
    U.toast(`已登記 ${entry.date}：${U.fmtH(entry.hours)} 小時`);
  };

  // ---------- 修改 ----------
  function openEdit(id) {
    const l = S().logs.find(x => x.id === id); if (!l) return;
    $('edit-log-id').value = l.id;
    $('edit-log-date').value = l.d;
    $('edit-log-date').min = `${S().year}-01-01`; $('edit-log-date').max = `${S().year}-12-31`;
    $('edit-log-member').innerHTML = memberOptions(l.m);
    $('edit-log-member').disabled = !App.isAdmin();
    $('edit-log-type').value = l.t;
    $('edit-log-hours').value = l.h;
    $('edit-log-project-search').value = '';
    $('edit-log-category').value = l.c === 'leave' ? 'execution' : l.c;
    updateProjectSelect('edit-log-category', 'edit-log-project', l.c === 'leave' ? null : l.p);
    toggleLeave('edit-log-type', 'edit-log-project-fields', null);
    $('edit-log-note').value = l.n || '';
    $('edit-log-locked-note').classList.toggle('hidden', !l.l);
    $('edit-log-modal').classList.remove('hidden');
  }

  App.forms['edit-log-form'] = async () => {
    const type = $('edit-log-type').value;
    const data = { logId: $('edit-log-id').value, date: $('edit-log-date').value, memberId: $('edit-log-member').value,
      workType: type, hours: Number($('edit-log-hours').value), note: $('edit-log-note').value.trim() };
    if (type !== 'leave') { data.category = catOf('edit-log-project', 'edit-log-category'); data.projectId = $('edit-log-project').value; }
    const m = App.checkDailyMax(data.memberId, data.date, data.hours, data.logId);
    if (!m.ok) { App.handleError({ message: m.reason }); return; }
    const res = await Api.call('worklog.update', data);
    App.applyUpdated(res.updated);
    $('edit-log-modal').classList.add('hidden');
    App.refreshViews();
    U.toast(res.message);
  };

  window.Log = { init, render, selectDate, projectOptions, memberOptions };
})();

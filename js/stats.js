/**
 * stats.js — 統計圖表、人員匯總、流水帳、主管批次審核、月結管理、Excel 報表匯出
 */
(function () {
  'use strict';
  const { $, esc } = U;
  const S = () => App.state;
  let chartP = null, chartC = null;
  let projFilter = null, rptFilter = null;
  const MAX_ROWS = 500;

  function populateFilters() {
    const keep = (id) => $(id).value;
    const fd = keep('filter-dept'), fp = keep('filter-project'), fmo = keep('filter-month');
    // 部門篩選：系統管理員＝全部部門；部門主管＝管轄部門
    const deptNames = App.isAdmin() ? deptList() : (S().user.managedDepts || []);
    $('filter-dept').innerHTML = `<option value="all">${App.isAdmin() ? '全部部門' : '全部管轄部門'}</option>` +
      deptNames.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
    if (fd && [...$('filter-dept').options].some(o => o.value === fd)) $('filter-dept').value = fd;
    populateMemberFilter();
    const projOpts = S().projects.map(p => `<option value="${esc(p.id)}">[${esc(p.code)}] ${esc(p.name)}${p.status !== 'Active' ? '（' + App.PROJECT_STATUS_LABEL[p.status] + '）' : ''}</option>`).join('');
    $('filter-project').innerHTML = '<option value="all">全部專案</option>' + projOpts + '<option value="LEAVE">請假 / 補休</option>';
    $('filter-month').innerHTML = `<option value="all">${S().year} 全年（民國${S().year - 1911}年）</option>` +
      Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1} 月</option>`).join('');
    if (fp && [...$('filter-project').options].some(o => o.value === fp)) $('filter-project').value = fp;
    if (fmo) $('filter-month').value = fmo;

    const months = Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1} 月</option>`).join('');
    $('rpt-from').innerHTML = months; $('rpt-to').innerHTML = months;
    $('rpt-from').value = '1'; $('rpt-to').value = String(Math.max(1, currentMonthInYear()));
    $('rpt-member').innerHTML = S().members.map(m => `<option value="${esc(m.id)}">${esc(m.name)}（${esc(m.dept)}）</option>`).join('');
    $('rpt-member').value = S().user.memberId;
    $('rpt-member').disabled = !App.isAdmin(); // 後端只允許系統管理員匯出他人報表
    $('rpt-project').innerHTML = projOpts + '<option value="LEAVE">請假 / 補休</option>';
    // 專案關鍵字搜尋（統計篩選與報表匯出）
    if (!projFilter) projFilter = U.selectFilter('filter-project-search', 'filter-project', () => render(), ['all']);
    if (!rptFilter) rptFilter = U.selectFilter('rpt-project-search', 'rpt-project', null, []);
    projFilter.refresh(); rptFilter.refresh();
    renderCloseMonthSelect();
  }

  /** 所有出現過的部門（部門清單＋名冊實際值） */
  function deptList() {
    const names = S().departments.map(d => d.name);
    S().members.forEach(m => { if (m.dept && !names.includes(m.dept)) names.push(m.dept); });
    return names;
  }

  function membersInDeptFilter() {
    const d = $('filter-dept').value;
    if (!d || d === 'all') return S().members;
    return S().members.filter(m => m.dept === d);
  }

  function populateMemberFilter() {
    const prev = $('filter-member').value;
    const list = membersInDeptFilter();
    $('filter-member').innerHTML = '<option value="all">全部人員</option>' +
      list.map(m => `<option value="${esc(m.id)}">${esc(m.name)}（${esc(m.dept)}）${m.status !== 'Active' ? '［停用］' : ''}</option>`).join('');
    if (prev && [...$('filter-member').options].some(o => o.value === prev)) $('filter-member').value = prev;
  }

  function currentMonthInYear() {
    const t = U.todayStr();
    if (t.slice(0, 4) === String(S().year)) return Number(t.slice(5, 7));
    return t.slice(0, 4) > String(S().year) ? 12 : 1;
  }

  function renderCloseMonthSelect() {
    const sel = $('close-month'), prev = sel.value;
    sel.innerHTML = Array.from({ length: 12 }, (_, i) => {
      const ym = `${S().year}-${U.pad2(i + 1)}`, mc = S().monthClose[ym];
      return `<option value="${ym}">${i + 1} 月${mc && mc.status === 'Closed' ? '（已月結）' : ''}</option>`;
    }).join('');
    sel.value = prev && prev.slice(0, 4) === String(S().year) ? prev : `${S().year}-${U.pad2(Math.max(1, currentMonthInYear() - 1 || 1))}`;
    renderCloseStatus();
  }

  function renderCloseStatus() {
    const mc = S().monthClose[$('close-month').value];
    $('close-month-status').innerHTML = mc && mc.status === 'Closed'
      ? `<span class="px-2 py-0.5 rounded bg-violet-100 text-violet-800 font-semibold"><i class="fa-solid fa-flag-checkered mr-1"></i>已月結（${esc(mc.closedBy)}）</span>`
      : `<span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600">尚未月結</span>`;
  }

  function filtered() {
    const cat = $('filter-category').value, mem = $('filter-member').value, proj = $('filter-project').value;
    const month = $('filter-month').value, lock = $('filter-lock-status').value;
    const deptIds = new Set(membersInDeptFilter().map(m => m.id));
    return S().logs.filter(l => {
      if (!deptIds.has(l.m)) return false;
      if (cat !== 'all' && l.c !== cat) return false;
      if (mem !== 'all' && l.m !== mem) return false;
      if (proj !== 'all' && l.p !== proj) return false;
      if (month !== 'all' && Number(l.d.slice(5, 7)) !== Number(month)) return false;
      if (lock === 'locked' && !l.l) return false;
      if (lock === 'unlocked' && l.l) return false;
      return true;
    }).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : a.mn.localeCompare(b.mn)));
  }

  function destroyCharts() { if (chartP) chartP.destroy(); if (chartC) chartC.destroy(); chartP = chartC = null; }

  function render() {
    if (!S().year) return;
    const list = filtered();
    const total = list.reduce((s, l) => s + l.h, 0);
    $('stats-total-hours-label').textContent = `總計：${U.fmtH(total)} hr`;
    $('filtered-record-count').textContent = list.length;

    const pm = {};
    list.filter(l => l.c !== 'leave').forEach(l => { pm[l.pn] = (pm[l.pn] || 0) + l.h; });
    const top = Object.entries(pm).sort((a, b) => b[1] - a[1]).slice(0, 10);
    destroyCharts();
    if (window.Chart) {
      chartP = new Chart($('chartProjects').getContext('2d'), {
        type: 'bar',
        data: { labels: top.length ? top.map(t => t[0].length > 18 ? t[0].slice(0, 18) + '…' : t[0]) : ['尚無工時資料'],
                datasets: [{ label: '投入時數（小時）', data: top.length ? top.map(t => Math.round(t[1] * 10) / 10) : [0], backgroundColor: '#0284c7', borderRadius: 6 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }
      });
      const ch = { execution: 0, bidding: 0, other: 0, leave: 0 };
      list.forEach(l => { if (ch[l.c] !== undefined) ch[l.c] += l.h; });
      chartC = new Chart($('chartCategory').getContext('2d'), {
        type: 'doughnut',
        data: { labels: ['執行案', '備標案', '其它工作', '請假/補休'],
                datasets: [{ data: [ch.execution, ch.bidding, ch.other, ch.leave], backgroundColor: ['#0284c7', '#f59e0b', '#64748b', '#14b8a6'], borderWidth: 2 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
      });
    }
    renderSummary(list);
    renderTable(list);
  }

  function renderSummary(list) {
    const mem = $('filter-member').value;
    const members = membersInDeptFilter().filter(m => mem === 'all' || m.id === mem);
    $('stats-member-count-label').textContent = `共 ${members.length} 位同仁`;
    if (!members.length) { $('member-summary-tbody').innerHTML = '<tr><td colspan="9" class="py-6 text-center text-slate-400">尚無同仁</td></tr>'; return; }
    $('member-summary-tbody').innerHTML = members.map(m => {
      const ml = list.filter(l => l.m === m.id);
      const by = (c) => ml.filter(l => l.c === c).reduce((s, l) => s + l.h, 0);
      const tot = ml.reduce((s, l) => s + l.h, 0);
      const lockedH = ml.filter(l => l.l).reduce((s, l) => s + l.h, 0);
      const rate = tot > 0 ? Math.round(lockedH / tot * 100) : 0;
      return `<tr class="hover:bg-slate-50">
        <td class="py-3 px-4 font-semibold text-slate-800">${esc(m.name)}${m.status !== 'Active' ? ' <span class="text-[10px] text-slate-400">停用</span>' : ''}</td>
        <td class="py-3 px-4"><span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600">${esc(m.dept)}</span></td>
        <td class="py-3 px-4 text-right font-mono">${U.fmtH(by('execution'))}</td><td class="py-3 px-4 text-right font-mono">${U.fmtH(by('bidding'))}</td>
        <td class="py-3 px-4 text-right font-mono">${U.fmtH(by('other'))}</td><td class="py-3 px-4 text-right font-mono">${U.fmtH(by('leave'))}</td>
        <td class="py-3 px-4 text-right font-bold font-mono text-sky-700">${U.fmtH(tot)}</td>
        <td class="py-3 px-4 text-center"><span class="font-semibold ${rate === 100 ? 'text-emerald-600' : rate > 0 ? 'text-amber-600' : 'text-slate-400'}">${rate}% ${rate === 100 ? '<i class="fa-solid fa-circle-check text-[10px]"></i>' : ''}</span></td>
        ${App.isAdmin() ? `<td class="py-3 px-4 text-center"><div class="flex justify-center gap-1">
          <button data-action="member-lock" data-id="${esc(m.id)}" data-lock="1" class="px-2 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded text-[11px]"><i class="fa-solid fa-lock mr-0.5"></i>鎖定</button>
          <button data-action="member-lock" data-id="${esc(m.id)}" data-lock="0" class="px-2 py-1 border border-slate-300 hover:bg-slate-100 text-slate-700 rounded text-[11px]">解鎖</button></div></td>` : ''}</tr>`;
    }).join('');
  }

  function renderTable(list) {
    const tb = $('filtered-logs-tbody');
    if (!list.length) { tb.innerHTML = '<tr><td colspan="9" class="py-8 text-center text-slate-400">無符合條件之工時紀錄</td></tr>'; return; }
    tb.innerHTML = list.slice(0, MAX_ROWS).map(l => {
      const closed = App.isMonthClosed(l.d), w = App.canWriteDay(l.m, l.d);
      let ops = '';
      if (App.isAdmin() && !closed) ops += `<button data-action="log-lock" data-id="${esc(l.id)}" data-lock="${l.l ? 0 : 1}" class="px-2 py-1 text-[11px] rounded ${l.l ? 'bg-slate-100 text-slate-700 hover:bg-slate-200' : 'bg-amber-600 text-white hover:bg-amber-700'}">${l.l ? '解鎖' : '鎖定'}</button> `;
      if (App.isAdmin() && w.ok) ops += `<button data-action="log-edit" data-id="${esc(l.id)}" class="text-slate-500 hover:text-sky-600 text-xs px-1">修改</button><button data-action="log-delete" data-id="${esc(l.id)}" class="text-slate-400 hover:text-rose-600 text-xs px-1">刪除</button>`;
      else if (!App.isAdmin()) ops += '<span class="text-slate-300 text-[11px]">唯讀</span>';
      else if (closed) ops += '<span class="text-violet-500 text-[11px]"><i class="fa-solid fa-flag-checkered"></i> 已月結</span>';
      else if (l.l) ops += '<span class="text-slate-400 text-[11px]"><i class="fa-solid fa-lock"></i> 禁修</span>';
      return `<tr class="hover:bg-slate-50">
        <td class="py-2.5 px-4">${l.l ? '<span class="text-amber-700 font-bold bg-amber-50 px-2 py-0.5 rounded text-[10px] border border-amber-200"><i class="fa-solid fa-lock text-[9px] mr-1"></i>已鎖定</span>' : '<span class="text-slate-400 bg-slate-100 px-2 py-0.5 rounded text-[10px]">待審核</span>'}</td>
        <td class="py-2.5 px-4 font-mono text-[11px] text-slate-600">${U.rocShort(l.d)} <span class="text-slate-400">(${l.d})</span></td>
        <td class="py-2.5 px-4 font-semibold text-slate-800">${esc(l.mn)}</td>
        <td class="py-2.5 px-4">${esc(App.CAT_LABEL[l.c] || l.c)}</td>
        <td class="py-2.5 px-4 text-slate-700 truncate max-w-xs" title="${esc(l.pn)}">${esc(l.pn)}</td>
        <td class="py-2.5 px-4 text-right font-bold text-sky-700 font-mono">${U.fmtH(l.h)}</td>
        <td class="py-2.5 px-4">${esc(App.TYPE_LABEL[l.t] || l.t)}</td>
        <td class="py-2.5 px-4 text-slate-500 truncate max-w-xs" title="${esc(l.n)}">${esc(l.n || '-')}</td>
        <td class="py-2.5 px-4 text-center whitespace-nowrap">${ops}</td></tr>`;
    }).join('');
  }

  async function lockIds(ids, lock, scope) {
    if (!ids.length) { U.toast('目前條件下沒有需要變更的工時紀錄', false); return; }
    const res = await Api.call('worklog.setLock', { logIds: ids, lock, scope });
    App.applyLock(res.changedIds, res.locked, res.lockedBy, res.lockedAt);
    App.refreshViews(); render();
    U.toast(res.message);
  }

  function rptRange() {
    const from = Number($('rpt-from').value), to = Number($('rpt-to').value);
    if (from > to) { U.toast('起始月份不可晚於結束月份', false); return null; }
    return { fromMonth: from, toMonth: to };
  }

  Object.assign(App.actions, {
    'stats-reset': () => {
      $('filter-project-search').value = ''; if (projFilter) projFilter.apply(false);
      ['filter-dept', 'filter-category', 'filter-project', 'filter-month', 'filter-lock-status'].forEach(id => { $(id).value = 'all'; });
      populateMemberFilter();
      $('filter-member').value = 'all';
      render();
    },
    'batch-lock': async (el) => {
      const lock = el.dataset.lock === '1';
      const ids = filtered().filter(l => !!l.l !== lock && !App.isMonthClosed(l.d)).map(l => l.id);
      if (!ids.length) { U.toast('目前篩選結果中沒有需要' + (lock ? '鎖定' : '解鎖') + '的紀錄', false); return; }
      const ok = await U.confirmDialog({ title: lock ? '批次審核鎖定' : '批次解鎖',
        message: lock ? `確定將目前篩選出的 ${ids.length} 筆工時【審核確認並鎖定】？\n鎖定後一般同仁與管理員將無法異動。`
                      : `確定將目前篩選出的 ${ids.length} 筆工時【解除鎖定】？\n接下來需要重新進行 Google 驗證。`,
        okText: lock ? '確認鎖定' : '確認解鎖', danger: !lock });
      if (ok) await lockIds(ids, lock, 'batch');
    },
    'member-lock': async (el) => {
      const lock = el.dataset.lock === '1';
      const ids = filtered().filter(l => l.m === el.dataset.id && !!l.l !== lock && !App.isMonthClosed(l.d)).map(l => l.id);
      if (!lock && ids.length > 1) {
        const m = App.memberById(el.dataset.id);
        if (!(await U.confirmDialog({ title: '單人解鎖', message: `解除【${m ? m.name : ''}】目前篩選的 ${ids.length} 筆鎖定？需要重新進行 Google 驗證。`, danger: true }))) return;
      }
      await lockIds(ids, lock, 'member');
    },
    'month-close': async () => {
      const ym = $('close-month').value;
      const n = S().logs.filter(l => l.d.slice(0, 7) === ym).length;
      const ok = await U.confirmDialog({ title: '結算 ' + ym,
        message: `月結會將 ${ym} 全部 ${n} 筆工時鎖定，並產出 Excel 結算報表歸檔到 Google Drive。\n月結後任何人都不能異動此月工時，需「取消月結」才能修改。\n接下來需要重新進行 Google 驗證。`, okText: '確認月結' });
      if (!ok) return;
      const res = await Api.call('month.close', { month: ym }, { loadingText: '正在月結並產出報表…' });
      if (res.file) U.downloadB64(res.file);
      await App.load(S().year);
      U.toast(res.message);
    },
    'month-reopen': async () => {
      const ym = $('close-month').value;
      const reason = await U.confirmDialog({ title: '取消 ' + ym + ' 月結', message: '取消月結後，此月工時仍維持鎖定，需要異動請個別解鎖。此動作會寫入稽核紀錄。',
        okText: '取消月結', danger: true, input: { label: '取消原因（必填）', placeholder: '例如：補登漏報工時', required: true } });
      if (!reason) return;
      const res = await Api.call('month.reopen', { month: ym, reason });
      await App.load(S().year);
      U.toast(res.message);
    },
    'month-report': async () => {
      const res = await Api.call('report.monthClose', { month: $('close-month').value }, { loadingText: '正在下載月結報表…' });
      U.downloadB64(res.file); U.toast(res.message);
    },
    'report-person': async () => {
      const r = rptRange(); if (!r) return;
      const res = await Api.call('report.person', Object.assign({ memberId: $('rpt-member').value }, r), { loadingText: '正在產出個人 Excel 報表…' });
      U.downloadB64(res.file); U.toast(res.message);
    },
    'report-project': async () => {
      const r = rptRange(); if (!r) return;
      if (!$('rpt-project').value) { U.toast('請選擇專案', false); return; }
      const res = await Api.call('report.project', Object.assign({ projectId: $('rpt-project').value }, r), { loadingText: '正在產出專案 Excel 報表…' });
      U.downloadB64(res.file); U.toast(res.message);
    },
    'report-batch': async (el) => {
      const r = rptRange(); if (!r) return;
      const kind = el.dataset.kind;
      const ok = await U.confirmDialog({ title: '批次匯出', message: `將為${kind === 'person' ? '每位同仁' : '每個專案'}各產出一份 Excel 並打包成 ZIP，人數或專案較多時約需 1～4 分鐘，請勿關閉頁面。` });
      if (!ok) return;
      const res = await Api.call('report.batch', Object.assign({ kind }, r), { loadingText: '正在批次產出 Excel 報表（請稍候）…' });
      U.downloadB64(res.file); U.toast(res.message, !res.pending);
    }
  });

  App.changes.stats = () => render();
  App.changes['stats-dept'] = () => { populateMemberFilter(); render(); };
  App.changes['close-month'] = () => renderCloseStatus();

  window.Stats = { render, populateFilters, destroyCharts };
})();

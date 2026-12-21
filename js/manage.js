/**
 * manage.js — 專案庫、人員名冊、稽核與系統（假日、稽核紀錄、雜湊鏈驗證、年度管理）
 */
(function () {
  'use strict';
  const { $, esc } = U;
  const S = () => App.state;

  // ---------- 專案庫 ----------
  function renderProjects() {
    const showArchived = $('show-archived').checked;
    ['execution', 'bidding', 'other'].forEach(cat => {
      const all = S().projects.filter(p => p.cat === cat);
      // 停用中的專案一律顯示（方便管理員重新啟用）；封存的專案需勾選「顯示已封存」
      const items = all.filter(p => showArchived || p.status !== 'Archived');
      const nSuspended = all.filter(p => p.status === 'Suspended').length;
      $(`badge-count-${cat}`).textContent = `${all.filter(p => p.status !== 'Archived').length} ${cat === 'other' ? '項' : '案'}${nSuspended ? `（停用 ${nSuspended}）` : ''}`;
      const box = $(`list-${cat}-projects`);
      if (!items.length) { box.innerHTML = '<div class="py-6 text-center text-slate-400 text-xs"><i class="fa-regular fa-folder-open text-xl mb-1 opacity-40"></i><p>目前尚無項目</p></div>'; return; }
      box.innerHTML = items.map(p => {
        const archived = p.status === 'Archived', suspended = p.status === 'Suspended';
        const hours = S().logs.filter(l => l.p === p.id).reduce((s, l) => s + l.h, 0);
        // 停用 / 啟用切換鍵：只開放給執行案（已完成驗收、等待請領尾款的過渡期間）
        const toggle = cat === 'execution' && !archived
          ? `<button data-action="project-suspend" data-id="${esc(p.id)}" data-op="${suspended ? 'resume' : 'suspend'}" title="${suspended ? '啟用（恢復開放填報）' : '停用（暫停所有同仁填報）'}" class="w-6 h-6 rounded ${suspended ? 'text-slate-400 hover:text-emerald-600' : 'text-emerald-600 hover:text-amber-600'}"><i class="fa-solid ${suspended ? 'fa-toggle-off' : 'fa-toggle-on'} text-[13px]"></i></button>` : '';
        const ops = App.isAdmin() ? `<div class="flex items-center gap-1 shrink-0">
            ${archived ? `<button data-action="project-restore" data-id="${esc(p.id)}" title="恢復" class="w-6 h-6 rounded text-slate-400 hover:text-emerald-600"><i class="fa-solid fa-rotate-left text-[11px]"></i></button>`
                       : `${toggle}<button data-action="project-edit" data-id="${esc(p.id)}" title="編輯" class="w-6 h-6 rounded text-slate-400 hover:text-sky-600"><i class="fa-regular fa-pen-to-square text-[11px]"></i></button>
                          <button data-action="project-archive" data-id="${esc(p.id)}" title="刪除 / 封存" class="w-6 h-6 rounded text-slate-400 hover:text-rose-600"><i class="fa-regular fa-trash-can text-[11px]"></i></button>`}
          </div>` : '<span class="text-slate-300 text-[11px]"><i class="fa-solid fa-lock"></i></span>';
        const box = archived ? 'bg-slate-100/60 border-dashed border-slate-300 opacity-70'
          : suspended ? 'bg-amber-50/60 border-amber-200' : 'bg-slate-50 border-slate-200/80 hover:bg-slate-100';
        return `<div class="p-2.5 border rounded-xl flex items-center justify-between text-xs ${box}">
          <div class="space-y-0.5 min-w-0 max-w-[75%]">
            <div class="flex items-center gap-1.5"><span class="font-mono text-[10px] text-slate-500 font-semibold bg-slate-200/70 px-1.5 py-0.5 rounded">${esc(p.code)}</span>
              ${archived ? '<span class="text-[10px] text-slate-500">已封存</span>' : ''}${suspended ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">停用中</span>' : ''}${hours ? `<span class="text-[10px] text-sky-600">${U.fmtH(hours)}h</span>` : ''}</div>
            <p class="font-semibold text-slate-800 truncate" title="${esc(p.name)}">${esc(p.name)}</p>
          </div>${ops}</div>`;
      }).join('');
    });
  }

  function openProjectModal(cat, p) {
    $('modal-project-category').value = cat;
    $('modal-project-id').value = p ? p.id : '';
    $('modal-project-code').value = p ? p.code : '';
    $('modal-project-code').placeholder = `例：${String(S().year).slice(2)}-${{ execution: 'EXE', bidding: 'BID', other: 'OTH' }[cat]}-01（留白自動編號）`;
    $('modal-project-name').value = p ? p.name : '';
    $('modal-project-title').textContent = (p ? '編輯 ' : '新增 ') + { execution: '執行案', bidding: '備標案', other: '其它工作項目' }[cat];
    $('project-modal').classList.remove('hidden');
    $('modal-project-name').focus();
  }

  function upsertLocalProject(p) {
    const i = S().projects.findIndex(x => x.id === p.id);
    if (i >= 0) S().projects[i] = p; else S().projects.push(p);
  }

  // ---------- 人員名冊 ----------
  function renderMembers() {
    const box = $('members-grid-container');
    if (!S().members.length) { box.innerHTML = '<div class="col-span-full py-8 text-center text-slate-400 text-xs">尚未建立人員名冊</div>'; return; }
    const badge = { admin: 'bg-sky-100 text-sky-800', auditor: 'bg-amber-100 text-amber-800', reviewer: 'bg-emerald-100 text-emerald-800', staff: 'bg-slate-100 text-slate-600' };
    const rolesOf = (m) => m.roles || [m.role];
    box.innerHTML = S().members.map(m => {
      const ml = S().logs.filter(l => l.m === m.id);
      const hours = ml.reduce((s, l) => s + l.h, 0), locked = ml.filter(l => l.l).length;
      const disabled = m.status !== 'Active';
      const self = m.id === S().user.memberId;
      const ops = App.isAdmin() ? `<div class="flex items-center gap-1">
          <button data-action="member-edit" data-id="${esc(m.id)}" title="編輯" class="text-slate-400 hover:text-sky-600 p-1.5"><i class="fa-regular fa-pen-to-square text-xs"></i></button>
          ${self ? '' : disabled
            ? `<button data-action="member-status" data-id="${esc(m.id)}" data-op="enable" title="啟用" class="text-slate-400 hover:text-emerald-600 p-1.5"><i class="fa-solid fa-user-check text-xs"></i></button>`
            : `<button data-action="member-status" data-id="${esc(m.id)}" data-op="disable" title="停用" class="text-slate-400 hover:text-amber-600 p-1.5"><i class="fa-solid fa-user-slash text-xs"></i></button>`}
          ${self || ml.length ? '' : `<button data-action="member-status" data-id="${esc(m.id)}" data-op="delete" title="移除（無工時紀錄）" class="text-slate-400 hover:text-rose-600 p-1.5"><i class="fa-regular fa-trash-can text-xs"></i></button>`}
        </div>` : '<span class="text-xs text-slate-300"><i class="fa-solid fa-lock"></i></span>';
      return `<div class="bg-white p-4 rounded-2xl border ${disabled ? 'border-dashed border-slate-300 opacity-60' : 'border-slate-200'} shadow-sm flex flex-col justify-between gap-3">
        <div class="flex items-start justify-between">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 font-bold flex items-center justify-center text-sm border border-indigo-100 shrink-0">${esc((m.dept || '員').slice(0, 2))}</div>
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap"><h4 class="font-bold text-sm text-slate-800">${esc(m.name)}</h4>
                ${rolesOf(m).map(r => `<span class="text-[10px] px-2 py-0.5 rounded font-bold ${badge[r]}">${esc(App.ROLE_LABEL[r])}</span>`).join('')}
                ${disabled ? '<span class="text-[10px] px-2 py-0.5 rounded bg-slate-200 text-slate-600">已停用</span>' : ''}${self ? '<span class="text-[10px] text-sky-600">（您）</span>' : ''}</div>
              <p class="text-[11px] font-mono text-slate-500 mt-0.5 truncate"><i class="fa-solid fa-envelope text-slate-400 text-[10px] mr-1"></i>${esc(m.email)}</p>
              <p class="text-[11px] text-slate-500 mt-0.5"><i class="fa-solid fa-building text-slate-400 text-[10px] mr-1"></i>${esc(m.dept || '（未設定部門）')}</p>
              ${rolesOf(m).includes('auditor') ? `<p class="text-[11px] text-sky-700 mt-0.5"><i class="fa-solid fa-eye text-[10px] mr-1"></i>管轄：${esc((m.managed || []).join('、') || m.dept)}</p>` : ''}
            </div>
          </div>${ops}
        </div>
        <div class="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>${S().year} 累計工時：<b class="text-slate-800">${U.fmtH(hours)}h</b></span>
          ${locked ? `<span class="text-amber-700 font-medium text-[11px]"><i class="fa-solid fa-lock mr-1"></i>${locked} 筆已鎖定</span>` : '<span class="text-slate-400 text-[11px]">尚無鎖定</span>'}
        </div></div>`;
    }).join('');
  }

  function openMemberModal(m) {
    $('modal-member-id').value = m ? m.id : '';
    $('modal-member-name').value = m ? m.name : '';
    $('modal-member-email-prefix').value = m ? m.email.replace('@3dmove.com.tw', '') : '';
    const active = S().departments.filter(d => d.status === 'Active').map(d => d.name);
    const opts = active.slice();
    if (m && m.dept && !opts.includes(m.dept)) opts.push(m.dept);
    $('modal-member-group').innerHTML = opts.length
      ? '<option value="">請選擇部門</option>' + opts.map(n => `<option value="${esc(n)}">${esc(n)}${active.includes(n) ? '' : '（已停用）'}</option>`).join('')
      : '<option value="">（尚無部門，請先在「部門管理」新增）</option>';
    $('modal-member-group').value = m ? (m.dept || '') : '';
    const mr = m ? (m.roles || [m.role]) : [];
    $('modal-member-role-admin').checked = mr.includes('admin');
    $('modal-member-role-auditor').checked = mr.includes('auditor');
    $('modal-member-role-reviewer').checked = mr.includes('reviewer');
    const managed = m && m.managed && m.managed.length ? m.managed : (m && m.dept ? [m.dept] : []);
    $('modal-member-managed').innerHTML = active.length ? active.map(n =>
      `<label class="inline-flex items-center gap-1.5"><input type="checkbox" class="rounded managed-cb" value="${esc(n)}" ${managed.includes(n) ? 'checked' : ''}> ${esc(n)}</label>`).join('')
      : '<span class="text-slate-500">尚無部門</span>';
    toggleManaged();
    $('member-modal-title').textContent = m ? `編輯「${m.name}」帳號與權限` : `建立 ${S().year} 同仁與綁定企業帳號`;
    $('member-modal').classList.remove('hidden');
    $('modal-member-name').focus();
  }

  function toggleManaged() {
    $('modal-member-managed-wrap').classList.toggle('hidden', !$('modal-member-role-auditor').checked);
  }

  // ---------- 部門管理 ----------
  function renderDepts() {
    const box = $('dept-list');
    if (!S().departments.length) { box.innerHTML = '<p class="col-span-full text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">尚未建立任何部門，請先新增部門，再到名冊為同仁指定所屬部門。</p>'; return; }
    box.innerHTML = S().departments.map(d => {
      const members = S().members.filter(m => m.dept === d.name);
      const mgrs = S().members.filter(m => (m.roles || [m.role]).includes('auditor') && (m.managed || []).includes(d.name));
      const off = d.status !== 'Active';
      return `<div class="p-2.5 rounded-xl border text-xs ${off ? 'border-dashed border-slate-300 bg-slate-50 opacity-70' : 'border-slate-200 bg-slate-50'}">
        <div class="flex items-center justify-between gap-1">
          <span class="font-bold text-slate-800 truncate">${esc(d.name)}${off ? ' <span class="text-[10px] font-normal text-slate-500">已停用</span>' : ''}</span>
          ${App.isAdmin() ? `<span class="flex shrink-0">
            <button data-action="dept-rename" data-id="${esc(d.id)}" title="重新命名" class="px-1 text-slate-400 hover:text-sky-600"><i class="fa-regular fa-pen-to-square"></i></button>
            <button data-action="dept-status" data-id="${esc(d.id)}" data-op="${off ? 'enable' : 'disable'}" title="${off ? '啟用' : '停用'}" class="px-1 text-slate-400 hover:text-amber-600"><i class="fa-solid ${off ? 'fa-toggle-off' : 'fa-toggle-on'}"></i></button>
            ${members.length || mgrs.length ? '' : `<button data-action="dept-status" data-id="${esc(d.id)}" data-op="delete" title="刪除" class="px-1 text-slate-400 hover:text-rose-600"><i class="fa-regular fa-trash-can"></i></button>`}
          </span>` : ''}
        </div>
        <p class="text-slate-500 mt-1">同仁 ${members.length} 位</p>
        <p class="text-sky-700 mt-0.5 truncate">主管：${mgrs.length ? esc(mgrs.map(m => m.name).join('、')) : '<span class="text-slate-400">未指定</span>'}</p>
      </div>`;
    }).join('');
  }

  // ---------- 稽核與系統 ----------
  function renderSystem() {
    renderHolidays();
    $('year-list').innerHTML = '已建立年度：' + S().years.map(y => `<span class="inline-block px-2 py-0.5 rounded mr-1 ${y === S().year ? 'bg-sky-100 text-sky-800 font-bold' : 'bg-slate-100'}">${y}（民國${y - 1911}）</span>`).join('');
    const hasNext = S().years.includes(S().year + 1);
    const btn = document.querySelector('[data-action="year-create"]');
    if (btn) { btn.disabled = hasNext; btn.classList.toggle('opacity-50', hasNext); btn.innerHTML = hasNext ? `${S().year + 1} 年度已建立` : `<i class="fa-solid fa-plus mr-1"></i>立即建立 ${S().year + 1} 年度`; }
    $('hol-date').min = `${S().year}-01-01`; $('hol-date').max = `${S().year}-12-31`;
    if (!$('audit-tbody').dataset.loaded) loadAudit().catch(App.handleError);
  }

  function renderHolidays() {
    const list = Object.keys(S().holidays).sort();
    if (!list.length) { $('holiday-list').innerHTML = `<p class="col-span-full text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3"><i class="fa-solid fa-triangle-exclamation mr-1"></i>${S().year} 年尚未建立國定假日，請管理員依人事行政總處辦公日曆表新增（週末預設為休假日）。</p>`; return; }
    const style = {
      holiday: ['bg-rose-50/60 border-rose-100', 'text-rose-700', ''],
      makeup: ['bg-violet-50 border-violet-200', 'text-violet-700', '補班'],
      disaster: ['bg-orange-50 border-orange-200', 'text-orange-700', '停班停課'],
      disaster_half: ['bg-orange-50 border-orange-200', 'text-orange-700', '停班停課（下午）'],
      company: ['bg-emerald-50 border-emerald-200', 'text-emerald-700', '公司特休']
    };
    $('holiday-list').innerHTML = list.map(d => {
      const h = S().holidays[d];
      const st = style[h.type] || (h.off ? style.holiday : style.makeup);
      return `<div class="flex items-center justify-between p-2 rounded-lg border text-xs ${st[0]}">
        <div><span class="font-mono text-slate-600">${d.slice(5)}（${U.WEEK[U.dow(d)]}）</span> <span class="font-medium ${st[1]}">${esc(h.name)}</span>${st[2] ? ` <span class="text-[10px] ${st[1]}">${st[2]}</span>` : ''}${h.source === 'official' ? ' <i class="fa-solid fa-landmark text-[9px] text-slate-400" title="政府資料匯入"></i>' : ''}</div>
        ${App.isAdmin() ? `<button data-action="holiday-delete" data-date="${d}" class="text-slate-400 hover:text-rose-600 px-1"><i class="fa-solid fa-xmark"></i></button>` : ''}</div>`;
    }).join('');
  }

  // 稽核紀錄篩選：分類（一次篩多種操作）＋單一操作，顯示中文名稱
  const AUDIT_LABEL = {
    LOGIN_SUCCESS: '登入成功', LOGIN_DENIED: '登入被拒', LOGIN_DENIED_SUMMARY: '登入失敗彙總', PERMISSION_DENIED: '權限不足',
    CREATE_LOG: '新增工時', UPDATE_LOG: '修改工時', DELETE_LOG: '刪除工時', COPY_LOGS: '複製工時', LOCK_LOGS: '鎖定工時', UNLOCK_LOGS: '解鎖工時',
    MONTH_CLOSE: '月結', MONTH_REOPEN: '取消月結', EXPORT_REPORT: '匯出報表',
    UPSERT_MEMBER: '人員異動', UPSERT_DEPT: '部門異動',
    UPSERT_PROJECT: '專案新增／修改', ARCHIVE_PROJECT: '專案封存', SUSPEND_PROJECT: '專案停用', RESUME_PROJECT: '專案啟用',
    RESTORE_PROJECT: '專案還原', DELETE_PROJECT: '專案刪除',
    UPSERT_HOLIDAY: '假日新增／修改', DELETE_HOLIDAY: '假日刪除', IMPORT_HOLIDAYS: '匯入政府假日',
    YEAR_CREATED: '建立年度', YEAR_END_BACKUP: '年終備份', SCHEMA_MIGRATE: '資料表升級', SYSTEM_SETUP: '系統初始化'
  };
  const AUDIT_GROUPS = [
    ['security', '資安事件（登入被拒、登入失敗彙總、權限不足）', ['LOGIN_DENIED', 'LOGIN_DENIED_SUMMARY', 'PERMISSION_DENIED']],
    ['login', '登入紀錄', ['LOGIN_SUCCESS', 'LOGIN_DENIED', 'LOGIN_DENIED_SUMMARY']],
    ['export', '報表匯出', ['EXPORT_REPORT']],
    ['people', '人員與部門異動', ['UPSERT_MEMBER', 'UPSERT_DEPT']],
    ['worklog', '工時異動', ['CREATE_LOG', 'UPDATE_LOG', 'DELETE_LOG', 'COPY_LOGS', 'LOCK_LOGS', 'UNLOCK_LOGS']],
    ['month', '月結', ['MONTH_CLOSE', 'MONTH_REOPEN']],
    ['project', '專案異動', ['UPSERT_PROJECT', 'ARCHIVE_PROJECT', 'SUSPEND_PROJECT', 'RESUME_PROJECT', 'RESTORE_PROJECT', 'DELETE_PROJECT']],
    ['system', '假日與系統', ['UPSERT_HOLIDAY', 'DELETE_HOLIDAY', 'IMPORT_HOLIDAYS', 'YEAR_CREATED', 'YEAR_END_BACKUP', 'SCHEMA_MIGRATE', 'SYSTEM_SETUP']]
  ];
  function fillAuditActions() {
    const sel = $('audit-action');
    if (sel.options.length) return;
    sel.innerHTML = '<option value="">全部操作</option>' +
      '<optgroup label="依分類">' + AUDIT_GROUPS.map(g => `<option value="grp:${g[0]}">${esc(g[1])}</option>`).join('') + '</optgroup>' +
      '<optgroup label="單一操作">' + Object.keys(AUDIT_LABEL).map(k => `<option value="${k}">${esc(AUDIT_LABEL[k])}</option>`).join('') + '</optgroup>';
  }

  async function loadAudit() {
    fillAuditActions();
    const v = $('audit-action').value;
    const grp = v.startsWith('grp:') ? AUDIT_GROUPS.find(g => g[0] === v.slice(4)) : null;
    const q = { limit: 300, actor: $('audit-actor').value.trim(), from: $('audit-from').value, to: $('audit-to').value };
    if (grp) q.actions = grp[2]; else q.action = v;
    if (q.from && q.to && q.from > q.to) { U.toast('起始日期不可晚於結束日期', false); return; }
    const res = await Api.call('audit.list', q, { silent: true });
    $('audit-tbody').dataset.loaded = '1';
    const color = { SUCCESS: 'text-emerald-600', DENIED: 'text-rose-600', FAILED: 'text-amber-600' };
    $('audit-tbody').innerHTML = res.rows.length ? res.rows.map(r => {
      let summary = r.detail || '';
      if (summary.length > 140) summary = summary.slice(0, 140) + '…';
      return `<tr class="hover:bg-slate-50 align-top">
        <td class="py-2 px-3 font-mono text-[11px] whitespace-nowrap">${esc(r.ts)}</td><td class="py-2 px-3">${esc(r.actor)}</td><td class="py-2 px-3">${esc(r.role)}</td>
        <td class="py-2 px-3 font-semibold" title="${esc(r.action)}">${esc(AUDIT_LABEL[r.action] || r.action)}</td><td class="py-2 px-3 text-slate-500">${esc(r.table)} ${esc(r.target).slice(0, 60)}</td>
        <td class="py-2 px-3 font-semibold ${color[r.result] || ''}">${esc(r.result)}</td>
        <td class="py-2 px-3 text-slate-500 break-all max-w-md" title="${esc(r.detail)}">${esc(summary)}</td><td class="py-2 px-3 font-mono text-[10px] text-slate-400">${esc(r.hash)}</td></tr>`;
    }).join('') + (res.total > res.rows.length ? `<tr><td colspan="8" class="py-2 text-center text-slate-400">共 ${res.total} 筆，僅顯示最新 ${res.rows.length} 筆</td></tr>` : '')
      : '<tr><td colspan="8" class="py-6 text-center text-slate-400">查無紀錄</td></tr>';
  }

  function render() { renderProjects(); renderMembers(); renderDepts(); if (S().tab === 'system') renderSystem(); }

  // ---------- 動作 ----------
  Object.assign(App.actions, {
    'project-add': (el) => openProjectModal(el.dataset.cat, null),
    'project-edit': (el) => { const p = App.projectById(el.dataset.id); if (p) openProjectModal(p.cat, p); },
    'project-archive': async (el) => {
      const p = App.projectById(el.dataset.id); if (!p) return;
      const used = S().logs.some(l => l.p === p.id);
      const ok = await U.confirmDialog({ title: used ? '封存專案' : '刪除專案', danger: true, okText: used ? '封存' : '刪除',
        message: used ? `「${p.name}」已有工時紀錄，將改為「封存」：不再出現在填報選單，但保留歷史統計。` : `確定刪除「${p.name}」？` });
      if (!ok) return;
      const res = await Api.call('project.archive', { projectId: p.id });
      if (res.archived) p.status = 'Archived'; else S().projects = S().projects.filter(x => x.id !== p.id);
      Log.init(); Stats.populateFilters(); renderProjects(); App.checkSetupGuidance(); U.toast(res.message);
    },
    'project-suspend': async (el) => {
      const p = App.projectById(el.dataset.id); if (!p) return;
      const suspend = el.dataset.op === 'suspend';
      const ok = await U.confirmDialog({ title: suspend ? '停用專案' : '啟用專案', danger: suspend, okText: suspend ? '停用' : '啟用',
        message: suspend ? `停用「${p.name}」後：\n・所有同仁（含系統管理員）都不能再填報、修改或刪除此專案的工時\n・已登記的工時與統計照常保留\n・之後可隨時再啟用，或改為封存`
                         : `啟用「${p.name}」後，同仁可以再選擇此專案填報工時。` });
      if (!ok) return;
      const res = await Api.call('project.suspend', { projectId: p.id, suspend });
      upsertLocalProject(res.project); Log.init(); Stats.populateFilters(); renderProjects(); U.toast(res.message);
    },
    'holiday-import': async () => {
      const pv = await Api.call('holiday.importPreview', {}, { loadingText: '正在讀取政府辦公日曆表…' });
      const label = { new: '新增', update: '更新', remove: '移除', conflict: '保留手動設定' };
      const lines = pv.items.filter(i => i.status !== 'same').map(i =>
        `${label[i.status]}｜${i.date}（${U.WEEK[U.dow(i.date)]}）${i.off ? '放假' : '補班'}：${i.name}${i.current && i.status !== 'remove' ? `（目前：${i.current}）` : ''}`);
      const changes = pv.count.new + pv.count.update + pv.count.remove;
      if (!changes) {
        await U.confirmDialog({ title: `${pv.year} 年政府辦公日曆表`, okText: '知道了',
          message: `來源：${pv.source}\n目前資料已與政府公告一致，不需要更新。` + (pv.count.conflict ? `\n\n以下日期與手動設定不同，已保留手動設定：\n${lines.join('\n')}` : '') });
        return;
      }
      const ok = await U.confirmDialog({ title: `匯入 ${pv.year} 年國定假日與補班日`, okText: `確認匯入 ${changes} 筆`,
        message: `來源：${pv.source}\n新增 ${pv.count.new}、更新 ${pv.count.update}、移除 ${pv.count.remove}` +
          (pv.count.conflict ? `、保留手動設定 ${pv.count.conflict}` : '') + `、相同 ${pv.count.same}\n\n${lines.join('\n')}` });
      if (!ok) return;
      const res = await Api.call('holiday.import', {}, { loadingText: '正在匯入…' });
      S().holidays = {};
      res.holidays.forEach(h => { S().holidays[h.date] = { name: h.name, off: h.off, type: h.type, source: h.source }; });
      renderHolidays(); Log.render(); U.toast(res.message);
    },
    'project-restore': async (el) => {
      const res = await Api.call('project.restore', { projectId: el.dataset.id });
      upsertLocalProject(res.project); Log.init(); Stats.populateFilters(); renderProjects(); U.toast(res.message);
    },
    'project-samples': async () => {
      if (!(await U.confirmDialog({ title: '載入參考範例', message: '在專案庫中加入 6 筆常用範例案件（已存在的代碼會略過）？' }))) return;
      const res = await Api.call('project.samples', {});
      res.projects.forEach(upsertLocalProject); Log.init(); Stats.populateFilters(); renderProjects(); App.checkSetupGuidance(); U.toast(res.message);
    },
    'member-add': () => openMemberModal(null),
    'member-edit': (el) => { const m = App.memberById(el.dataset.id); if (m) openMemberModal(m); },
    'member-status': async (el) => {
      const m = App.memberById(el.dataset.id); if (!m) return;
      const op = el.dataset.op;
      const label = { disable: '停用', enable: '啟用', delete: '移除' }[op];
      const ok = await U.confirmDialog({ title: label + '同仁', danger: op !== 'enable', okText: label,
        message: `確定${label}【${m.name}】（${m.email}）？` + (op === 'disable' ? '\n停用後將無法登入，歷史工時保留。' : '') + '\n接下來需要重新進行 Google 驗證。' });
      if (!ok) return;
      const res = await Api.call('member.disable', { memberId: m.id, action: op });
      if (res.status === 'Deleted') S().members = S().members.filter(x => x.id !== m.id); else m.status = res.status;
      Log.init(); Stats.populateFilters(); renderMembers(); App.checkSetupGuidance(); U.toast(res.message);
    },
    'holiday-delete': async (el) => {
      const d = el.dataset.date;
      if (!(await U.confirmDialog({ title: '刪除假日', message: `刪除 ${d}「${S().holidays[d].name}」？`, danger: true, okText: '刪除' }))) return;
      const res = await Api.call('holiday.delete', { date: d });
      delete S().holidays[d]; renderHolidays(); Log.render(); U.toast(res.message);
    },
    'audit-load': () => loadAudit(),
    'audit-verify': async () => {
      const res = await Api.call('audit.verify', {}, { loadingText: '正在驗證稽核雜湊鏈…' });
      const v = res.result;
      $('audit-verify-result').innerHTML = v.ok
        ? `<div class="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800"><i class="fa-solid fa-circle-check mr-1"></i>${esc(v.reason)}（共 ${v.total} 筆）</div>`
        : `<div class="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800"><i class="fa-solid fa-triangle-exclamation mr-1"></i><b>偵測到異常：</b>${esc(v.reason)}</div>`;
    },
    'year-create': async () => {
      const next = S().year + 1;
      if (!(await U.confirmDialog({ title: `建立 ${next} 年度`, message: `將建立 ${next} 年度資料庫，帶入目前啟用中的同仁、進行中與停用的專案，共用權限比照 ${S().year} 年度。\n接下來需要重新進行 Google 驗證。` }))) return;
      const res = await Api.call('year.createNext', {}, { loadingText: `正在建立 ${next} 年度資料庫…` });
      if (!S().years.includes(next)) S().years.push(next);
      await App.load(S().year);
      U.toast(res.message);
    }
  });

  App.changes['show-archived'] = () => renderProjects();
  App.changes['member-role'] = () => toggleManaged();

  App.forms['dept-form'] = async () => {
    const res = await Api.call('dept.upsert', { name: $('dept-name').value.trim() });
    S().departments.push(res.dept);
    $('dept-name').value = '';
    renderDepts(); Stats.populateFilters(); U.toast(res.message);
  };

  Object.assign(App.actions, {
    'dept-rename': async (el) => {
      const d = S().departments.find(x => x.id === el.dataset.id); if (!d) return;
      const name = await U.confirmDialog({ title: '重新命名部門', message: `目前名稱：${d.name}\n改名後，屬於此部門的同仁與管轄此部門的主管會一併更新。`,
        okText: '儲存', input: { label: '新的部門名稱', placeholder: d.name, required: true } });
      if (!name || name === d.name) return;
      const res = await Api.call('dept.upsert', { deptId: d.id, name });
      const old = res.renamedFrom;
      d.name = res.dept.name;
      S().members.forEach(m => {
        if (m.dept === old) m.dept = d.name;
        if (m.managed) m.managed = m.managed.map(x => (x === old ? d.name : x));
      });
      if (S().user.managedDepts) S().user.managedDepts = S().user.managedDepts.map(x => (x === old ? d.name : x));
      renderDepts(); renderMembers(); Stats.populateFilters(); U.toast(res.message);
    },
    'dept-status': async (el) => {
      const d = S().departments.find(x => x.id === el.dataset.id); if (!d) return;
      const op = el.dataset.op, label = { disable: '停用', enable: '啟用', delete: '刪除' }[op];
      if (op !== 'enable' && !(await U.confirmDialog({ title: label + '部門', danger: true, okText: label,
        message: `確定${label}部門「${d.name}」？` + (op === 'disable' ? '\n停用後，新增或編輯同仁時不能再選這個部門；既有同仁不受影響。' : '') }))) return;
      const res = await Api.call('dept.status', { deptId: d.id, action: op });
      if (res.status === 'Deleted') S().departments = S().departments.filter(x => x.id !== d.id); else d.status = res.status;
      renderDepts(); U.toast(res.message);
    }
  });

  App.forms['project-form'] = async () => {
    const data = { projectId: $('modal-project-id').value || undefined, category: $('modal-project-category').value,
      code: $('modal-project-code').value.trim(), name: $('modal-project-name').value.trim() };
    const res = await Api.call('project.upsert', data);
    upsertLocalProject(res.project);
    if (data.projectId) S().logs.forEach(l => { if (l.p === res.project.id) l.pn = res.project.name; });
    $('project-modal').classList.add('hidden');
    Log.init(); Stats.populateFilters(); renderProjects(); App.checkSetupGuidance(); U.toast(res.message);
  };

  App.forms['member-form'] = async () => {
    const data = { memberId: $('modal-member-id').value || undefined, name: $('modal-member-name').value.trim(),
      emailPrefix: $('modal-member-email-prefix').value.trim().toLowerCase(), department: $('modal-member-group').value,
      roles: ['admin', 'auditor', 'reviewer'].filter(r => $('modal-member-role-' + r).checked),
      role: $('modal-member-role-admin').checked ? 'admin' : $('modal-member-role-auditor').checked ? 'auditor' : 'staff', // 相容舊版後端
      managedDepts: [...document.querySelectorAll('.managed-cb:checked')].map(cb => cb.value) };
    if (!data.department) { U.toast('請選擇所屬部門（若沒有部門，請先在「部門管理」新增）', false); return; }
    const res = await Api.call('member.upsert', data);
    const i = S().members.findIndex(x => x.id === res.member.id);
    if (i >= 0) S().members[i] = res.member; else S().members.push(res.member);
    if (data.memberId) S().logs.forEach(l => { if (l.m === res.member.id) l.mn = res.member.name; });
    $('member-modal').classList.add('hidden');
    if (res.member.id === S().user.memberId && (res.member.roles || []).join() !== App.roles().join()) { await App.load(S().year); }
    else { Log.init(); Stats.populateFilters(); renderMembers(); renderDepts(); App.checkSetupGuidance(); }
    U.toast(res.message);
  };

  App.forms['holiday-form'] = async () => {
    const type = $('hol-type').value;
    const data = { date: $('hol-date').value, name: $('hol-name').value.trim(), type, isOffDay: !['makeup', 'disaster_half'].includes(type) };
    const res = await Api.call('holiday.upsert', data);
    const h = res.holiday;
    S().holidays[h.date] = { name: h.name, off: h.off, type: h.type, source: h.source };
    $('hol-name').value = '';
    renderHolidays(); Log.render(); U.toast(res.message);
  };

  window.Manage = { render, renderMembers, renderProjects, renderSystem, renderDepts };
})();

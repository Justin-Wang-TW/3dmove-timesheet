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
      const items = all.filter(p => showArchived || p.status === 'Active');
      $(`badge-count-${cat}`).textContent = `${all.filter(p => p.status === 'Active').length} ${cat === 'other' ? '項' : '案'}`;
      const box = $(`list-${cat}-projects`);
      if (!items.length) { box.innerHTML = '<div class="py-6 text-center text-slate-400 text-xs"><i class="fa-regular fa-folder-open text-xl mb-1 opacity-40"></i><p>目前尚無項目</p></div>'; return; }
      box.innerHTML = items.map(p => {
        const archived = p.status !== 'Active';
        const hours = S().logs.filter(l => l.p === p.id).reduce((s, l) => s + l.h, 0);
        const ops = App.isAdmin() ? `<div class="flex items-center gap-1 shrink-0">
            ${archived ? `<button data-action="project-restore" data-id="${esc(p.id)}" title="恢復" class="w-6 h-6 rounded text-slate-400 hover:text-emerald-600"><i class="fa-solid fa-rotate-left text-[11px]"></i></button>`
                       : `<button data-action="project-edit" data-id="${esc(p.id)}" title="編輯" class="w-6 h-6 rounded text-slate-400 hover:text-sky-600"><i class="fa-regular fa-pen-to-square text-[11px]"></i></button>
                          <button data-action="project-archive" data-id="${esc(p.id)}" title="刪除 / 封存" class="w-6 h-6 rounded text-slate-400 hover:text-rose-600"><i class="fa-regular fa-trash-can text-[11px]"></i></button>`}
          </div>` : '<span class="text-slate-300 text-[11px]"><i class="fa-solid fa-lock"></i></span>';
        return `<div class="p-2.5 border rounded-xl flex items-center justify-between text-xs ${archived ? 'bg-slate-100/60 border-dashed border-slate-300 opacity-70' : 'bg-slate-50 border-slate-200/80 hover:bg-slate-100'}">
          <div class="space-y-0.5 min-w-0 max-w-[80%]">
            <div class="flex items-center gap-1.5"><span class="font-mono text-[10px] text-slate-500 font-semibold bg-slate-200/70 px-1.5 py-0.5 rounded">${esc(p.code)}</span>
              ${archived ? '<span class="text-[10px] text-slate-500">已封存</span>' : ''}${hours ? `<span class="text-[10px] text-sky-600">${U.fmtH(hours)}h</span>` : ''}</div>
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
    const badge = { admin: 'bg-sky-100 text-sky-800', auditor: 'bg-amber-100 text-amber-800', staff: 'bg-slate-100 text-slate-600' };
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
                <span class="text-[10px] px-2 py-0.5 rounded font-bold ${badge[m.role]}">${esc(App.ROLE_LABEL[m.role])}</span>
                ${disabled ? '<span class="text-[10px] px-2 py-0.5 rounded bg-slate-200 text-slate-600">已停用</span>' : ''}${self ? '<span class="text-[10px] text-sky-600">（您）</span>' : ''}</div>
              <p class="text-[11px] font-mono text-slate-500 mt-0.5 truncate"><i class="fa-solid fa-envelope text-slate-400 text-[10px] mr-1"></i>${esc(m.email)}</p>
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
    $('modal-member-group').value = m ? m.dept : '';
    $('modal-member-role').value = m ? m.role : 'staff';
    $('member-modal-title').textContent = m ? `編輯「${m.name}」帳號與權限` : `建立 ${S().year} 同仁與綁定企業帳號`;
    $('member-modal').classList.remove('hidden');
    $('modal-member-name').focus();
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
    $('holiday-list').innerHTML = list.map(d => {
      const h = S().holidays[d];
      return `<div class="flex items-center justify-between p-2 rounded-lg border text-xs ${h.off ? 'bg-rose-50/60 border-rose-100' : 'bg-violet-50 border-violet-200'}">
        <div><span class="font-mono text-slate-600">${d.slice(5)}（${U.WEEK[U.dow(d)]}）</span> <span class="font-medium ${h.off ? 'text-rose-700' : 'text-violet-700'}">${esc(h.name)}</span>${h.off ? '' : ' <span class="text-[10px] text-violet-600">補班</span>'}</div>
        ${App.isAdmin() ? `<button data-action="holiday-delete" data-date="${d}" class="text-slate-400 hover:text-rose-600 px-1"><i class="fa-solid fa-xmark"></i></button>` : ''}</div>`;
    }).join('');
  }

  async function loadAudit() {
    const res = await Api.call('audit.list', { limit: 300, action: $('audit-action').value, actor: $('audit-actor').value.trim() }, { silent: true });
    $('audit-tbody').dataset.loaded = '1';
    const color = { SUCCESS: 'text-emerald-600', DENIED: 'text-rose-600', FAILED: 'text-amber-600' };
    $('audit-tbody').innerHTML = res.rows.length ? res.rows.map(r => {
      let summary = r.detail || '';
      if (summary.length > 140) summary = summary.slice(0, 140) + '…';
      return `<tr class="hover:bg-slate-50 align-top">
        <td class="py-2 px-3 font-mono text-[11px] whitespace-nowrap">${esc(r.ts)}</td><td class="py-2 px-3">${esc(r.actor)}</td><td class="py-2 px-3">${esc(r.role)}</td>
        <td class="py-2 px-3 font-semibold">${esc(r.action)}</td><td class="py-2 px-3 text-slate-500">${esc(r.table)} ${esc(r.target).slice(0, 60)}</td>
        <td class="py-2 px-3 font-semibold ${color[r.result] || ''}">${esc(r.result)}</td>
        <td class="py-2 px-3 text-slate-500 break-all max-w-md" title="${esc(r.detail)}">${esc(summary)}</td><td class="py-2 px-3 font-mono text-[10px] text-slate-400">${esc(r.hash)}</td></tr>`;
    }).join('') + (res.total > res.rows.length ? `<tr><td colspan="8" class="py-2 text-center text-slate-400">共 ${res.total} 筆，僅顯示最新 ${res.rows.length} 筆</td></tr>` : '')
      : '<tr><td colspan="8" class="py-6 text-center text-slate-400">查無紀錄</td></tr>';
  }

  function render() { renderProjects(); renderMembers(); if (S().tab === 'system') renderSystem(); }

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
      if (!(await U.confirmDialog({ title: `建立 ${next} 年度`, message: `將建立 ${next} 年度資料庫，帶入目前啟用中的同仁與進行中的專案，共用權限比照 ${S().year} 年度。\n接下來需要重新進行 Google 驗證。` }))) return;
      const res = await Api.call('year.createNext', {}, { loadingText: `正在建立 ${next} 年度資料庫…` });
      if (!S().years.includes(next)) S().years.push(next);
      await App.load(S().year);
      U.toast(res.message);
    }
  });

  App.changes['show-archived'] = () => renderProjects();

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
      emailPrefix: $('modal-member-email-prefix').value.trim().toLowerCase(), department: $('modal-member-group').value.trim(),
      role: $('modal-member-role').value };
    const res = await Api.call('member.upsert', data);
    const i = S().members.findIndex(x => x.id === res.member.id);
    if (i >= 0) S().members[i] = res.member; else S().members.push(res.member);
    if (data.memberId) S().logs.forEach(l => { if (l.m === res.member.id) l.mn = res.member.name; });
    $('member-modal').classList.add('hidden');
    if (res.member.id === S().user.memberId && res.member.role !== S().user.role) { await App.load(S().year); }
    else { Log.init(); Stats.populateFilters(); renderMembers(); App.checkSetupGuidance(); }
    U.toast(res.message);
  };

  App.forms['holiday-form'] = async () => {
    const data = { date: $('hol-date').value, name: $('hol-name').value.trim(), isOffDay: $('hol-off').value === '1' };
    const res = await Api.call('holiday.upsert', data);
    S().holidays[res.holiday.date] = { name: res.holiday.name, off: res.holiday.off };
    $('hol-name').value = '';
    renderHolidays(); Log.render(); U.toast(res.message);
  };

  window.Manage = { render, renderMembers, renderProjects, renderSystem };
})();

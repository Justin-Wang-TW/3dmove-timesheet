/**
 * travel.js — 出差旅費填報：新增 / 修改 / 刪除明細、油資（公務車、私人汽機車）、每月 25 日關帳提示、
 *             系統管理員匯出會計師格式的月份工作表與設定私人汽車每公里補貼
 */
(function () {
  'use strict';
  const { $, esc } = U;

  const T = {
    loaded: false, month: null, meta: null, trips: [], members: [], blocks: null,
    items: [], editing: null   // editing = 正在修改的 trip
  };
  const money = (n) => (Number(n) || 0).toLocaleString('en-US');
  const isAdmin = () => App.isAdmin();
  const catOf = (code) => (T.meta ? T.meta.categories.find(c => c.code === code) : null);
  const vehOf = (code) => (T.meta ? T.meta.vehicles.find(v => v.code === code) : null);
  const monthLabel = (ym) => `${Number(ym.slice(0, 4)) - 1911} 年 ${Number(ym.slice(5, 7))} 月`;
  const kmRate = (veh) => (veh === 'MOTO' ? T.meta.motoRate : veh === 'CAR' ? T.meta.carRate : 0);

  function blankItem(cat = '') { return { cat, name: '', amount: '', vehicle: '', invoice: '', km: '', invoiceAmount: '' }; }

  /** 這一筆支出的申請金額（私人汽機車依里程計算） */
  function itemAmount(it) {
    if (it.cat === 'fuel' && vehOf(it.vehicle) && vehOf(it.vehicle).km) {
      const km = Number(it.km);
      if (!(km > 0)) return 0;
      // 編輯既有明細時沿用當時的級距；新填的用目前級距
      const rate = it.rate && it.keepRate ? it.rate : kmRate(it.vehicle);
      return Math.ceil(Math.round(km * 10) / 10 - 1e-9) * rate;
    }
    return Number(it.amount) || 0;
  }

  // ---------- 載入 ----------
  async function load(month) {
    const res = await Api.call('travel.list', month ? { month } : {}, { loadingText: '正在載入出差旅費…' });
    T.loaded = true;
    T.month = res.month; T.meta = res.meta; T.trips = res.trips;
    T.members = res.members || []; T.blocks = res.blocks || null;
    if (!T.items.length) T.items = [blankItem()];
    render();
  }

  async function show() {
    if (!T.loaded) await load(null);
    else render();
  }

  function reset() { Object.assign(T, { loaded: false, month: null, meta: null, trips: [], members: [], blocks: null, items: [], editing: null }); }

  // ---------- 畫面 ----------
  function render() {
    if (!T.meta) return;
    const m = T.meta;
    $('tv-open-hint').innerHTML =
      `目前開放請款月份：<b class="text-sky-700">${esc(monthLabel(m.openMonth))}</b>。每月 ${m.closeDay} 日關帳，${m.closeDay + 1} 日起送出的明細會歸到下個月（出差日期仍可選上個月）；關帳後如需修改請找系統管理員。`;
    $('tv-month').value = T.month;
    renderAdmin();
    renderForm();
    renderList();
  }

  function renderAdmin() {
    if (!isAdmin()) return;
    const m = T.meta;
    const sel = $('tv-filter-member');
    const cur = sel.value;
    sel.innerHTML = '<option value="">全部人員</option>' + T.members.map(x => `<option value="${esc(x.id)}">${esc(x.name)}${x.status !== 'Active' ? '（停用）' : ''}</option>`).join('');
    sel.value = T.members.some(x => x.id === cur) ? cur : '';
    $('tv-car-rate').innerHTML = m.carRates.map(r => `<option value="${r}" ${r === m.carRate ? 'selected' : ''}>每公里 ${r} 元</option>`).join('');
    const blocks = T.blocks || [];
    const people = new Set(blocks.map(b => b.memberId)).size;
    $('tv-block-hint').textContent = blocks.length
      ? `${monthLabel(T.month)}：${people} 人、${blocks.length} 個區塊${blocks.length > people ? `（含續表 ${blocks.length - people} 個）` : ''}`
      : `${monthLabel(T.month)} 尚無資料`;
  }

  function memberOptions(selected) {
    const list = (App.state.members || []).filter(x => x.status === 'Active' || x.id === selected);
    return list.map(x => `<option value="${esc(x.id)}" ${x.id === selected ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  }

  function renderForm() {
    const editing = T.editing;
    $('tv-form-title').textContent = editing ? `修改出差明細（${editing.date}）` : '新增出差明細';
    $('tv-cancel-edit').classList.toggle('hidden', !editing);
    const today = T.meta.today;
    const d = $('tv-date');
    d.max = today;
    d.min = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
    if (isAdmin()) {
      const ms = $('tv-member');
      const want = editing ? editing.memberId : (ms.value || App.state.user.memberId);
      ms.innerHTML = memberOptions(want);
      ms.value = want;
      $('tv-claim-month').value = editing ? editing.month : ($('tv-claim-month').value || T.meta.openMonth);
    }
    $('tv-claim-text').textContent = editing ? monthLabel(editing.month) : monthLabel(T.meta.openMonth);
    renderItems();
  }

  function catOptions(sel) {
    return '<option value="">請選擇支出項目</option>' + T.meta.categories.map(c =>
      `<option value="${esc(c.code)}" ${c.code === sel ? 'selected' : ''}>${esc(c.label)}${c.aliases ? '（' + esc(c.aliases) + '）' : ''}</option>`).join('');
  }
  function vehOptions(sel) {
    return '<option value="">請選擇車輛</option>' + T.meta.vehicles.map(v =>
      `<option value="${esc(v.code)}" ${v.code === sel ? 'selected' : ''}>${esc(v.label)}</option>`).join('');
  }

  function renderItems() {
    const box = $('tv-items');
    box.innerHTML = T.items.map((it, i) => {
      const fuel = it.cat === 'fuel';
      const v = vehOf(it.vehicle);
      const km = fuel && v && v.km;
      const attr = (f) => `data-tv-idx="${i}" data-tv-f="${f}"`;
      let html = `<div class="border border-slate-200 rounded-xl p-3 bg-slate-50 space-y-2">
        <div class="flex gap-2 items-start">
          <div class="flex-1 min-w-0"><select ${attr('cat')} data-change="tv-item" class="form-input">${catOptions(it.cat)}</select></div>
          ${km ? '' : `<div class="w-32 shrink-0"><input type="number" inputmode="numeric" min="1" step="1" ${attr('amount')} data-change="tv-item" class="form-input" placeholder="${fuel ? '發票金額' : '金額（元）'}" value="${esc(it.amount)}"></div>`}
          <button type="button" data-action="tv-del-item" data-idx="${i}" class="shrink-0 w-9 h-9 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:bg-white" title="移除這個項目"><i class="fa-solid fa-xmark"></i></button>
        </div>`;
      if (it.cat === 'other') {
        html += `<input type="text" maxlength="20" ${attr('name')} data-change="tv-item" class="form-input" placeholder="項目名稱，例如 sim卡" value="${esc(it.name)}">
          <p class="text-[11px] text-amber-700"><i class="fa-solid fa-circle-info mr-1"></i>「其他」一次只能填寫一項，有多項請分別新增。</p>`;
      }
      if (fuel) {
        html += `<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label class="block"><span class="text-[11px] text-slate-500">車輛</span><select ${attr('vehicle')} data-change="tv-item" class="form-input">${vehOptions(it.vehicle)}</select></label>
          <label class="block"><span class="text-[11px] text-slate-500">發票號碼</span><input type="text" maxlength="12" ${attr('invoice')} data-change="tv-item" class="form-input" placeholder="例如 GY-27608180" value="${esc(it.invoice)}"></label>
        </div>`;
        if (km) {
          const rate = it.rate && it.keepRate ? it.rate : kmRate(it.vehicle);
          const kmv = Number(it.km) > 0 ? Math.ceil(Math.round(Number(it.km) * 10) / 10 - 1e-9) : 0;
          html += `<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label class="block"><span class="text-[11px] text-slate-500">實際公務里程（公里）</span><input type="number" min="0.1" step="0.1" ${attr('km')} data-change="tv-item" class="form-input" placeholder="例如 12.5" value="${esc(it.km)}"></label>
            <label class="block"><span class="text-[11px] text-slate-500">發票金額（佐證，選填）</span><input type="number" min="1" step="1" ${attr('invoiceAmount')} data-change="tv-item" class="form-input" placeholder="元" value="${esc(it.invoiceAmount)}"></label>
          </div>
          <p class="text-[11px] text-slate-600">申請金額 = ${kmv} 公里（不足 1 公里進位）× 每公里 ${rate} 元 = <b>${money(kmv * rate)}</b> 元；發票金額只是佐證，不算進合計。</p>`;
        } else if (v) {
          html += '<p class="text-[11px] text-slate-500">公務車：申請金額等於發票金額。同一天有兩張發票，請各新增一個「油資」項目。</p>';
        }
      }
      return html + '</div>';
    }).join('');
    updateTotal();
  }

  function updateTotal() {
    $('tv-total').textContent = money(T.items.reduce((s, it) => s + itemAmount(it), 0));
  }

  /** 與後端相同的分塊規則，估算本人本月會有幾個區塊 */
  function countBlocks(trips) {
    const keys = new Set();
    trips.forEach(t => t.items.forEach(i => keys.add(i.cat === 'other' ? 'other:' + i.name : i.cat)));
    const groups = Math.ceil(keys.size / 5);
    if (groups <= 1) return Math.ceil(trips.length / 10) || 0;
    // 精確計算需排序，這裡取上限估計：每組最多 ceil(筆數/10) 個區塊
    return groups * Math.ceil(trips.length / 10);
  }

  function canEdit(t) { return isAdmin() || (t.memberId === App.state.user.memberId && t.month === T.meta.openMonth); }

  function renderList() {
    const filter = isAdmin() ? $('tv-filter-member').value : '';
    const list = T.trips.filter(t => !filter || t.memberId === filter);
    const closed = T.month !== T.meta.openMonth && T.month < T.meta.openMonth;
    $('tv-list-title').textContent = `${monthLabel(T.month)}請款明細`;
    const total = list.reduce((s, t) => s + t.total, 0);
    $('tv-list-sum').textContent = `${list.length} 筆，合計 ${money(total)} 元`;
    const note = $('tv-closed-note');
    note.classList.toggle('hidden', !closed);
    if (closed) note.textContent = `${monthLabel(T.month)}已關帳${isAdmin() ? '（系統管理員仍可修改）' : '，如需修改請找系統管理員'}。`;
    const hint = $('tv-split-hint');
    if (!isAdmin() && list.length) {
      const n = countBlocks(list);
      hint.classList.toggle('hidden', n <= 1);
      hint.textContent = `本月支出項目超過 5 種或明細超過 10 筆，匯出時會拆成「（續）」表，共約 ${n} 張。`;
    } else hint.classList.add('hidden');

    const showMember = isAdmin();
    $('tv-th-member').classList.toggle('hidden', !showMember);
    $('tv-tbody').innerHTML = list.length ? list.map(t => {
      const chips = t.items.map(i => {
        const c = catOf(i.cat);
        const name = i.cat === 'other' ? i.name : (c ? c.label : i.cat);
        return `<span class="inline-block px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 mr-1 mb-1">${esc(name)} ${money(i.amount)}</span>`;
      }).join('');
      const ops = canEdit(t)
        ? `<button data-action="tv-edit" data-id="${esc(t.id)}" class="px-2 py-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-50">修改</button>
           <button data-action="tv-delete" data-id="${esc(t.id)}" class="px-2 py-1 rounded border border-rose-200 text-rose-600 hover:bg-rose-50">刪除</button>`
        : '<span class="text-slate-400"><i class="fa-solid fa-lock mr-1"></i>已關帳</span>';
      return `<tr class="border-b border-slate-100 align-top">
        <td class="py-2 pr-2 whitespace-nowrap">${Number(t.date.slice(5, 7))}/${Number(t.date.slice(8, 10))}${t.date.slice(0, 7) !== t.month ? `<div class="text-[10px] text-slate-400">${esc(t.date.slice(0, 4))}</div>` : ''}</td>
        ${showMember ? `<td class="py-2 pr-2 whitespace-nowrap">${esc(t.memberName)}</td>` : ''}
        <td class="py-2 pr-2">${esc(t.text)}</td>
        <td class="py-2 pr-2">${chips}</td>
        <td class="py-2 pr-2 text-right font-semibold whitespace-nowrap">${money(t.total)}</td>
        <td class="py-2 whitespace-nowrap space-x-1 text-right">
          <button data-action="tv-copy" data-id="${esc(t.id)}" class="px-2 py-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-50" title="以這筆為範本新增">複製</button>${ops}
        </td></tr>`;
    }).join('') : `<tr><td colspan="${showMember ? 6 : 5}" class="py-6 text-center text-slate-400">這個月份還沒有出差明細</td></tr>`;
  }

  // ---------- 表單 ----------
  function resetForm() {
    T.editing = null;
    T.items = [blankItem()];
    $('tv-date').value = '';
    $('tv-route').value = '';
    renderForm();
  }

  function fillForm(t, asCopy) {
    T.editing = asCopy ? null : t;
    T.items = t.items.map(i => ({
      cat: i.cat, name: i.name || '', vehicle: i.vehicle || '', invoice: asCopy ? '' : (i.invoice || ''),
      amount: i.cat === 'fuel' && vehOf(i.vehicle) && vehOf(i.vehicle).km ? '' : i.amount,
      km: i.km === '' || i.km === undefined ? '' : i.km, invoiceAmount: i.invoiceAmount === '' || i.invoiceAmount === undefined ? '' : i.invoiceAmount,
      rate: i.rate, keepRate: !asCopy && !!i.rate
    }));
    $('tv-date').value = asCopy ? '' : t.date;
    $('tv-route').value = t.route;
    if (isAdmin()) $('tv-member').value = t.memberId;
    renderForm();
    $('travel-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function collect() {
    const trip = {
      date: $('tv-date').value, route: $('tv-route').value.trim(),
      items: T.items.filter(it => it.cat).map(it => {
        const o = { cat: it.cat };
        if (it.cat === 'other') o.name = it.name.trim();
        if (it.cat === 'fuel') {
          o.vehicle = it.vehicle; o.invoice = it.invoice.trim();
          if (vehOf(it.vehicle) && vehOf(it.vehicle).km) { o.km = Number(it.km); if (it.invoiceAmount !== '') o.invoiceAmount = Number(it.invoiceAmount); }
          else o.amount = Number(it.amount);
        } else o.amount = Number(it.amount);
        return o;
      })
    };
    if (isAdmin()) { trip.memberId = $('tv-member').value; trip.month = $('tv-claim-month').value; }
    if (T.editing) { trip.id = T.editing.id; trip.origMonth = T.editing.month; }
    return trip;
  }

  function validate(trip) {
    if (!trip.date) return '請選擇出差日期。';
    if (!trip.route) return '請填寫往返地點及事由。';
    if (!trip.items.length) return '請至少填寫一個支出項目。';
    for (let i = 0; i < trip.items.length; i++) {
      const it = trip.items[i], p = `第 ${i + 1} 個支出項目：`;
      if (it.cat === 'other' && !it.name) return p + '請填寫「其他」的項目名稱。';
      if (it.cat === 'other' && /[、,，/／+＋;；&＆]/.test(it.name)) return p + '「其他」一次只能填寫一項。';
      if (it.cat === 'fuel') {
        if (!it.vehicle) return p + '請選擇車輛。';
        if (!/^[A-Za-z]{2}-?\d{8}$/.test(it.invoice.replace(/\s/g, ''))) return p + '發票號碼格式為 2 個英文字母＋8 位數字，例如 GY-27608180。';
        if ('km' in it && !(it.km > 0)) return p + '請填寫實際公務里程。';
      }
      if ('amount' in it && !(it.amount > 0 && Number.isInteger(it.amount))) return p + '請填寫金額（整數元）。';
    }
    return '';
  }

  App.forms['travel-form'] = async () => {
    const trip = collect();
    const err = validate(trip);
    if (err) { U.toast(err, false); return; }
    if (!T.editing) {
      const dup = T.trips.find(t => t.date === trip.date && t.route === trip.route && (!isAdmin() || t.memberId === trip.memberId));
      if (dup && !(await U.confirmDialog({ title: '可能重複填報', message: `${trip.date}「${trip.route}」已經填過一筆，確定還要再新增嗎？`, okText: '仍要新增' }))) return;
    }
    const res = await Api.call('travel.save', { trip }, { loadingText: '正在儲存出差明細…' });
    U.toast(res.message);
    resetForm();
    await load(res.trip.month === T.month || !T.month ? res.trip.month : T.month);
  };

  Object.assign(App.actions, {
    'tv-add-item': () => { T.items.push(blankItem()); renderItems(); },
    'tv-del-item': (el) => {
      T.items.splice(Number(el.dataset.idx), 1);
      if (!T.items.length) T.items.push(blankItem());
      renderItems();
    },
    'tv-cancel-edit': () => resetForm(),
    'tv-edit': (el) => { const t = T.trips.find(x => x.id === el.dataset.id); if (t) fillForm(t, false); },
    'tv-copy': (el) => { const t = T.trips.find(x => x.id === el.dataset.id); if (t) { fillForm(t, true); U.toast('已帶入內容，請選擇出差日期、確認發票號碼後儲存'); } },
    'tv-delete': async (el) => {
      const t = T.trips.find(x => x.id === el.dataset.id); if (!t) return;
      const ok = await U.confirmDialog({ title: '刪除出差明細', message: `確定刪除 ${t.date}「${t.route}」（${money(t.total)} 元）？\n（系統會保留刪除紀錄於稽核表）`, okText: '刪除', danger: true });
      if (!ok) return;
      const res = await Api.call('travel.delete', { id: t.id, month: t.month });
      U.toast(res.message);
      if (T.editing && T.editing.id === t.id) resetForm();
      await load(T.month);
    },
    'tv-export': async () => {
      const res = await Api.call('travel.export', { month: T.month }, { loadingText: '正在產出出差旅費 Excel（人數多時約需 1 分鐘）…' });
      U.downloadB64(res.file); U.toast(res.message);
    },
    'tv-car-rate': async () => {
      const rate = Number($('tv-car-rate').value);
      if (rate === T.meta.carRate) { U.toast('級距沒有變更'); return; }
      const ok = await U.confirmDialog({ title: '變更私人汽車油資補貼', message: `確定把私人汽車每公里補貼改為 ${rate} 元？\n之後新填或修改的明細適用，已填的明細不變。`, okText: '變更' });
      if (!ok) { $('tv-car-rate').value = T.meta.carRate; return; }
      const res = await Api.call('travel.setCarRate', { rate });
      T.meta.carRate = res.carRate; U.toast(res.message); renderItems();
    }
  });

  Object.assign(App.changes, {
    'tv-month': async (el) => { if (/^\d{4}-\d{2}$/.test(el.value)) await load(el.value); },
    'tv-filter-member': () => renderList(),
    'tv-item': (el) => {
      const i = Number(el.dataset.tvIdx), f = el.dataset.tvF, it = T.items[i];
      if (!it) return;
      it[f] = el.value;
      if (f === 'cat') { Object.assign(it, blankItem(el.value), { amount: it.cat === 'fuel' ? '' : it.amount }); renderItems(); return; }
      if (f === 'vehicle') { it.keepRate = false; renderItems(); return; }
      if (f === 'invoice') { const s = el.value.trim().toUpperCase().replace(/\s/g, ''); const m = /^([A-Z]{2})-?(\d{8})$/.exec(s); if (m) { it.invoice = m[1] + '-' + m[2]; el.value = it.invoice; } }
      if (f === 'km') { renderItems(); return; }
      updateTotal();
    }
  });

  // 金額輸入時即時更新合計（不重繪，以免游標跳走）
  document.addEventListener('input', (e) => {
    const el = e.target.closest('[data-tv-f]');
    if (!el || !T.meta) return;
    const it = T.items[Number(el.dataset.tvIdx)];
    if (it && (el.dataset.tvF === 'amount' || el.dataset.tvF === 'km')) { it[el.dataset.tvF] = el.value; updateTotal(); }
  });

  window.Travel = { show, load, reset, render };
})();

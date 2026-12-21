// 出差旅費：填報規則、25 日關帳、油資計算、續表分塊與月份工作表匯出
require('./gasmock');
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const dir = require('path').join(__dirname, '..') + '/';
const order = ['Config', 'Crypto', 'Database', 'Audit', 'Auth', 'Code', 'Worklogs', 'Admin', 'Reports', 'Travel', 'Years', 'Triggers', 'Setup'];
vm.runInThisContext(order.map(f => fs.readFileSync(dir + 'gas/' + f + '.gs', 'utf8')).join('\n;\n') +
  ';Object.assign(globalThis,{doPost,setup,Travel_,Db_});');

global.window = globalThis;
global.U = { loading() {}, toast() {} };
window.APP_CONFIG = { GAS_URL: 'x' };
global.fetch = async (url, opts) => ({ ok: true, status: 200, json: async () => JSON.parse(doPost({ postData: { contents: opts.body } }).content) });
global.btoa = s => Buffer.from(s, 'binary').toString('base64');
global.atob = s => Buffer.from(s, 'base64').toString('binary');
vm.runInThisContext(fs.readFileSync(dir + 'js/crypto.js', 'utf8'));
vm.runInThisContext(fs.readFileSync(dir + 'js/api.js', 'utf8'));
let reauthUser = null;
window.Auth = { forceLogout() {}, reauthenticate: async () => token(reauthUser, 0) };
window.App = { state: { year: 2027 } };

const CLIENT = 'cid.apps.googleusercontent.com';
__props.OAUTH_CLIENT_ID = CLIENT;
function token(email, ageSec = 0) {
  const now = Math.floor(Date.now() / 1000);
  const b64u = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  return b64u({ alg: 'RS256' }) + '.' + b64u({ aud: CLIENT, iss: 'https://accounts.google.com', exp: now + 3600, iat: now - ageSec, email_verified: 'true', hd: '3dmove.com.tw', email, jti: require('crypto').randomUUID() }) + '.c2ln';
}
async function expectErr(p, code, label, re) {
  try { await p; } catch (e) {
    assert.strictEqual(e.code, code, label + ': expected ' + code + ' got ' + e.code + ' ' + e.message);
    if (re) assert.ok(re.test(e.message), label + ': message ' + e.message);
    return e;
  }
  throw new Error(label + ': expected error ' + code);
}
async function as(email) { Api.clearSession(); await Api.login(token(email)); reauthUser = email; return Api.call('init.bootstrap', {}); }
const setToday = d => { globalThis.todayStr_ = () => d; };
const setNow = dt => { globalThis.todayStr_ = () => dt.slice(0, 10); globalThis.nowText_ = () => dt; };
const trip = (date, route, items, extra = {}) => ({ trip: Object.assign({ date, route, items }, extra) });

(async () => {
  setup();
  setToday('2027-11-20');

  // ---------- 純計算：開放月份 ----------
  assert.strictEqual(Travel_.openMonth('2027-11-25'), '2027-11');
  assert.strictEqual(Travel_.openMonth('2027-11-26'), '2027-12');
  assert.strictEqual(Travel_.openMonth('2027-12-26'), '2028-01');
  assert.strictEqual(Travel_.openMonth('2027-01-01'), '2027-01');

  await as('owner@3dmove.com.tw');
  const a = (await Api.call('member.upsert', { name: '李佳容', emailPrefix: 'lee', department: '管理部', role: 'staff' })).member;
  const b = (await Api.call('member.upsert', { name: '趙國匡', emailPrefix: 'chao', department: '管理部', role: 'staff' })).member;

  // ---------- 開放範圍：TRAVEL_ADMIN_ONLY 時只有系統管理員能用 ----------
  assert.strictEqual(CONFIG.TRAVEL_ADMIN_ONLY, true, 'default admin-only until discussion is done');
  await as('lee@3dmove.com.tw');
  await expectErr(Api.call('travel.list', {}), 403, 'staff blocked while admin-only');
  await as('owner@3dmove.com.tw');
  assert.ok((await Api.call('travel.list', {})).meta, 'admin allowed while admin-only');
  CONFIG.TRAVEL_ADMIN_ONLY = false;

  // ---------- 一般同仁填報 ----------
  await as('lee@3dmove.com.tw');
  let res = await Api.call('travel.list', {});
  assert.strictEqual(res.month, '2027-11');
  assert.strictEqual(res.meta.openMonth, '2027-11');
  assert.strictEqual(res.meta.categories.length, 16);
  assert.strictEqual(res.trips.length, 0);

  res = await Api.call('travel.save', trip('2027-10-30', '臺南-臺北，臺北友善案-龍淵里說明會與文祥里現勘',
    [{ cat: 'hsr', amount: 1350 }, { cat: 'mrt', amount: 40 }, { cat: 'tra', amount: 37 }]));
  assert.strictEqual(res.trip.month, '2027-11', 'claim month = open month even for October trip');
  assert.strictEqual(res.trip.total, 1427);
  const t1 = res.trip;

  // 公務車油資：發票號碼正規化、金額＝發票金額、事由後面加註
  res = await Api.call('travel.save', trip('2027-11-13', '台南-田寮，田寮南磅 施工查驗',
    [{ cat: 'fuel', vehicle: 'BYU', invoice: 'gy27608180', amount: 1392 }]));
  assert.strictEqual(res.trip.items[0].invoice, 'GY-27608180');
  assert.strictEqual(res.trip.total, 1392);
  assert.strictEqual(res.trip.text, '台南-田寮，田寮南磅 施工查驗（BYU油資、GY-27608180）');

  // 同一天兩張發票：號碼都列、金額加總（匯出時合併一行）
  res = await Api.call('travel.save', trip('2027-11-14', '台南-屏東，現勘',
    [{ cat: 'fuel', vehicle: 'CFF', invoice: 'GY-11111111', amount: 500 }, { cat: 'fuel', vehicle: 'CFF', invoice: 'GY-22222222', amount: 300 }, { cat: 'parking', amount: 60 }]));
  assert.strictEqual(res.trip.text, '台南-屏東，現勘（CFF油資、GY-11111111、GY-22222222）');
  assert.strictEqual(res.trip.total, 860);

  // 機車：里程無條件進位 × 3 元，發票金額只是佐證
  res = await Api.call('travel.save', trip('2027-11-15', '新市善化案局長會議',
    [{ cat: 'fuel', vehicle: 'MOTO', invoice: 'EW29132899', km: 8.2, invoiceAmount: 47 }]));
  assert.strictEqual(res.trip.total, 27, 'ceil(8.2)=9 km x 3');
  assert.strictEqual(res.trip.items[0].invoiceAmount, 47);
  assert.strictEqual(res.trip.text, '新市善化案局長會議（機車油資 9公里、EW-29132899）');
  const motoTrip = res.trip;

  // 私人汽車：預設 6 元；同仁不能改級距
  res = await Api.call('travel.save', trip('2027-11-16', '台南-嘉義', [{ cat: 'fuel', vehicle: 'CAR', invoice: 'AB12345678', km: 10 }]));
  assert.strictEqual(res.trip.total, 60);
  const carTrip = res.trip;
  await expectErr(Api.call('travel.setCarRate', { rate: 8 }), 403, 'staff set rate');

  // 驗證
  await expectErr(Api.call('travel.save', trip('2027-11-16', 'x', [{ cat: 'other', name: 'sim卡、網路', amount: 100 }])), 400, 'other single', /一次只能填寫一項/);
  await expectErr(Api.call('travel.save', trip('2027-11-16', 'x', [{ cat: 'other', amount: 100 }])), 400, 'other name', /項目名稱/);
  await expectErr(Api.call('travel.save', trip('2027-11-16', 'x', [{ cat: 'fuel', vehicle: 'BYU', invoice: '123', amount: 100 }])), 400, 'invoice', /發票號碼/);
  await expectErr(Api.call('travel.save', trip('2027-11-16', 'x', [{ cat: 'fuel', invoice: 'GY27608180', amount: 100 }])), 400, 'vehicle', /車輛/);
  await expectErr(Api.call('travel.save', trip('2027-11-16', 'x', [{ cat: 'fuel', vehicle: 'MOTO', invoice: 'GY27608180' }])), 400, 'km', /里程/);
  await expectErr(Api.call('travel.save', trip('2027-11-21', 'x', [{ cat: 'hsr', amount: 100 }])), 400, 'future date', /晚於今天/);
  await expectErr(Api.call('travel.save', trip('2027-11-16', 'x', [{ cat: 'hsr', amount: 10.5 }])), 400, 'integer amount');
  await expectErr(Api.call('travel.save', trip('2027-11-16', '', [{ cat: 'hsr', amount: 10 }])), 400, 'route');
  await expectErr(Api.call('travel.save', trip('2027-11-16', 'x', [])), 400, 'no items');
  res = await Api.call('travel.save', trip('2027-11-17', '台北出差', [{ cat: 'other', name: 'sim卡', amount: 743 }]));
  assert.strictEqual(res.trip.items[0].name, 'sim卡');

  // 修改本人資料（關帳前）
  res = await Api.call('travel.save', { trip: Object.assign({}, t1, { id: t1.id, origMonth: t1.month, items: [{ cat: 'hsr', amount: 2700 }, { cat: 'mrt', amount: 40 }] }) });
  assert.strictEqual(res.trip.total, 2740);
  assert.strictEqual(res.trip.id, t1.id);
  res = await Api.call('travel.list', {});
  assert.strictEqual(res.trips.length, 6);

  // ---------- 管理員：級距、看全部、代填 ----------
  await as('owner@3dmove.com.tw');
  res = await Api.call('travel.setCarRate', { rate: 8 });
  assert.strictEqual(res.carRate, 8);
  await expectErr(Api.call('travel.setCarRate', { rate: 7 }), 400, 'bad rate');
  res = await Api.call('travel.save', trip('2027-11-18', '代填：台南-嘉義', [{ cat: 'fuel', vehicle: 'CAR', invoice: 'AB12345679', km: 10 }], { memberId: a.id }));
  assert.strictEqual(res.trip.total, 80, 'new car rate 8');
  assert.strictEqual(res.trip.memberName, '李佳容');
  res = await Api.call('travel.list', { month: '2027-11' });
  assert.strictEqual(res.trips.length, 7);
  assert.strictEqual(res.trips.find(t => t.id === carTrip.id).total, 60, 'old car trip keeps rate 6');

  // ---------- 另一位同仁：13 筆、8 種項目 → 3 個區塊 ----------
  await as('chao@3dmove.com.tw');
  await expectErr(Api.call('travel.delete', { id: motoTrip.id }), 403, 'delete others');
  const cats = ['hsr', 'mrt', 'tra', 'fuel', 'taxi', 'parking', 'hotel', 'bus'];
  for (let i = 1; i <= 13; i++) {
    const items = [{ cat: 'hsr', amount: 1000 + i }, { cat: 'mrt', amount: 40 }, { cat: 'tra', amount: 30 }, { cat: 'fuel', vehicle: 'BKV', invoice: 'GY' + String(10000000 + i), amount: 500 }, { cat: 'taxi', amount: 200 }];
    if (i <= 6) items.push({ cat: cats[5 + (i % 3)], amount: 100 });
    await Api.call('travel.save', trip('2027-11-' + String(i).padStart(2, '0'), '出差 ' + i, items));
  }
  res = await Api.call('travel.list', {});
  assert.strictEqual(res.trips.length, 13, 'staff sees only own');

  await as('owner@3dmove.com.tw');
  res = await Api.call('travel.list', { month: '2027-11' });
  assert.deepStrictEqual(res.blocks.map(x => x.name), ['李佳容', '趙國匡', '趙國匡（續1）', '趙國匡（續2）'], 'roster order + continuation');

  // 純排版檢查
  const y = 2027;
  const trips = Db_.table(y, 'TravelTrips').readAll().filter(t => t.IsDeleted !== 'TRUE');
  const items = Db_.table(y, 'TravelItems').readAll().filter(t => t.IsDeleted !== 'TRUE');
  trips.forEach(t => { t._items = items.filter(i => i.TripID === t.TripID); });
  const blocks = Travel_.buildLayout(trips, Db_.table(y, 'Members').readAll());
  const lee = blocks[0];
  assert.strictEqual(lee.count, 1, '李佳容: 高鐵、捷運、油資、停車費、sim卡 = 5 欄');
  assert.deepStrictEqual(lee.cols, ['油資', '高鐵', '捷運', '停車費', 'sim卡']);
  const chao = blocks.filter(x => x.memberId === b.id);
  assert.deepStrictEqual(chao[0].cols, ['高鐵', '臺鐵', '捷運', '計程車', '油資']);
  assert.strictEqual(chao[0].rows.length, 10);
  assert.strictEqual(chao[1].rows.length, 3);
  assert.deepStrictEqual(chao[1].cols, chao[0].cols);
  assert.deepStrictEqual(chao[2].cols, ['公車', '住宿', '停車費', '', '']);
  assert.strictEqual(chao[2].rows.length, 6, 'only trips with those items');
  assert.strictEqual(chao[0].rows[0].date, '11月1日');
  assert.ok(chao[0].rows[0].route.endsWith('（BKV油資、GY-10000001）【未核准：待審核】'), chao[0].rows[0].route);

  const sv = Travel_.sheetValues(blocks);
  assert.strictEqual(sv.values.length, blocks.length * 17);
  const r0 = sv.startRows[3];               // 趙國匡（續2）
  assert.strictEqual(sv.values[r0 - 1 + 1][1], '趙國匡（續2）');
  assert.strictEqual(sv.values[r0 - 1 + 4][10], '=SUM(F' + (r0 + 4) + ':J' + (r0 + 4) + ')');
  assert.strictEqual(sv.values[r0 - 1 + 14][7], '=SUM(K' + (r0 + 4) + ':K' + (r0 + 13) + ')');
  assert.strictEqual(sv.values[r0 - 1 + 15][5], '="本人合計 "&TEXT(H' + (r0 - 34 + 14) + '+H' + (r0 - 17 + 14) + '+H' + (r0 + 14) + ',"#,##0")&" 元（共 3 張）"');
  assert.strictEqual(sv.values[sv.startRows[1] - 1 + 15][5], '', 'no person total on non-last block');
  assert.strictEqual(sv.values[13][10], '=SUM(F14:J14)', 'empty rows keep subtotal formula (shows 0)');

  res = await Api.call('travel.export', { month: '2027-11' });
  assert.ok(res.file.name === '116年11月_出差旅費表.xlsx', res.file.name);
  const sheet = Object.values(__store).map(s => s.getSheetByName('11')).filter(Boolean).pop();
  assert.ok(sheet, 'month sheet rendered');
  assert.strictEqual(sheet.data[1][1], '李佳容');
  assert.strictEqual(sheet.copies, blocks.length - 1, 'template copied per block');
  await expectErr(Api.call('travel.export', { month: '2027-10' }), 404, 'empty month');

  // ---------- 25 日關帳 ----------
  setToday('2027-11-26');
  await as('lee@3dmove.com.tw');
  await expectErr(Api.call('travel.save', { trip: Object.assign({}, motoTrip, { origMonth: motoTrip.month }) }), 423, 'closed edit', /關帳/);
  await expectErr(Api.call('travel.delete', { id: motoTrip.id }), 423, 'closed delete');
  res = await Api.call('travel.save', trip('2027-11-20', '遲填：台南-高雄', [{ cat: 'tra', amount: 100 }]));
  assert.strictEqual(res.trip.month, '2027-12', 'late entry goes to next month');
  res = await Api.call('travel.list', {});
  assert.strictEqual(res.month, '2027-12');
  assert.strictEqual(res.trips.length, 1);
  await expectErr(Api.call('travel.export', { month: '2027-11' }), 403, 'staff export');

  await as('owner@3dmove.com.tw');
  res = await Api.call('travel.delete', { id: motoTrip.id });
  assert.ok(res.message.includes('已刪除'), 'admin can delete closed');

  // ---------- 審核流程：費用審核員 ----------
  assert.deepStrictEqual(Travel_.resubmitMonth('2027-11', '2027-11-30 11:59:59'), '2027-11');
  assert.deepStrictEqual(Travel_.resubmitMonth('2027-11', '2027-11-30 12:00:00'), '2027-12');
  assert.deepStrictEqual(Travel_.resubmitMonth('2027-11', '2027-11-10 09:00:00'), '2027-11');
  assert.deepStrictEqual(Travel_.resubmitMonth('2027-11', '2028-01-05 09:00:00'), '2028-01');
  assert.deepStrictEqual(Travel_.resubmitMonth('2027-02', '2027-02-28 12:00:01'), '2027-03');

  const wang = (await Api.call('member.upsert', { name: '王經管', emailPrefix: 'wang', department: '管理部', roles: ['reviewer'] })).member;
  assert.deepStrictEqual(wang.roles, ['staff', 'reviewer']);
  assert.strictEqual(wang.role, 'staff');
  const wangRow = Db_.table(2027, 'Members').readAll().find(m => m.MemberID === wang.id);
  assert.strictEqual(wangRow.Role, 'reviewer');
  const both = (await Api.call('member.upsert', { name: '陳主管', emailPrefix: 'chen', department: '管理部', roles: ['auditor', 'reviewer'] })).member;
  assert.deepStrictEqual(both.roles, ['auditor', 'reviewer']);

  setNow('2027-11-26 10:00:00');
  let boot = await as('wang@3dmove.com.tw');
  assert.strictEqual(boot.user.role, 'staff');
  assert.deepStrictEqual(boot.user.roles, ['staff', 'reviewer']);
  await expectErr(Api.call('travel.export', { month: '2027-11' }), 403, 'reviewer export');
  await expectErr(Api.call('member.upsert', { name: 'x', emailPrefix: 'x', department: '管理部' }), 403, 'reviewer manage members');
  res = await Api.call('travel.list', { month: '2027-11' });
  assert.strictEqual(res.viewAll, false);
  assert.strictEqual(res.trips.length, 0);
  res = await Api.call('travel.list', { month: '2027-11', scope: 'all' });
  assert.strictEqual(res.viewAll, true);
  assert.strictEqual(res.trips.length, 19, 'reviewer sees everyone');
  assert.ok(res.trips.every(t => t.status === 'pending' && t.history.length === 1 && t.history[0].a === 'submit'));
  assert.strictEqual(res.blocks, undefined, 'no export preview for reviewer');
  assert.strictEqual(res.counts.pending, 20, '19 in Nov + 1 in Dec');
  assert.strictEqual(res.counts.months['2027-12'].pending, 1);
  res = await Api.call('travel.list', { month: '2027-11', scope: 'all', status: 'pending', memberId: a.id });
  assert.strictEqual(res.trips.length, 6);

  await expectErr(Api.call('travel.review', { ids: [carTrip.id], action: 'return' }), 400, 'return needs note', /備註/);
  await expectErr(Api.call('travel.review', { ids: [t1.id], action: 'approve' }), 403, 'reviewer cannot approve');
  res = await Api.call('travel.review', { ids: [carTrip.id], action: 'return', note: '里程請附 Google 地圖截圖' });
  assert.ok(res.message.includes('已退回 1 筆'));
  res = await Api.call('travel.review', { ids: [t1.id, carTrip.id], action: 'pass', note: '高鐵票根已核對' });
  assert.strictEqual(res.ids.length, 1, 'returned one skipped');
  assert.strictEqual(res.skipped.length, 1);
  // 審核員審自己的申請
  res = await Api.call('travel.save', trip('2027-11-25', '經管部：台南-台中', [{ cat: 'hsr', amount: 700 }]));
  assert.strictEqual(res.trip.status, 'pending');
  assert.strictEqual(res.trip.month, '2027-12');
  const own = res.trip;
  await Api.call('travel.review', { ids: [own.id], action: 'pass' });
  res = await Api.call('travel.list', { month: '2027-12' });
  assert.strictEqual(res.trips[0].review.mode, 'self');

  // 申請人：看到狀態與意見、審核後鎖定、退回後修正重送
  await as('lee@3dmove.com.tw');
  res = await Api.call('travel.list', { month: '2027-11' });
  assert.strictEqual(res.counts.returned, 1);
  assert.strictEqual(res.counts.pending, 0, 'staff has no review counts');
  const t1r = res.trips.find(t => t.id === t1.id);
  assert.strictEqual(t1r.status, 'reviewed');
  assert.strictEqual(t1r.review.by, '王經管');
  assert.strictEqual(t1r.review.note, '高鐵票根已核對');
  const carR = res.trips.find(t => t.id === carTrip.id);
  assert.strictEqual(carR.status, 'returned');
  assert.strictEqual(carR.returned.note, '里程請附 Google 地圖截圖');
  await expectErr(Api.call('travel.save', { trip: Object.assign({}, t1r, { origMonth: t1r.month }) }), 423, 'reviewed locked', /審核通過/);
  await expectErr(Api.call('travel.delete', { id: t1r.id }), 423, 'reviewed delete locked');
  setNow('2027-11-30 11:59:00');
  res = await Api.call('travel.save', { trip: Object.assign({}, carR, { origMonth: carR.month, route: '台南-嘉義（附地圖）' }) });
  assert.strictEqual(res.trip.month, '2027-11', 'resubmitted before deadline stays');
  assert.strictEqual(res.trip.status, 'pending');
  assert.deepStrictEqual(res.trip.history.map(h => h.a), ['submit', 'return', 'resubmit']);
  assert.ok(res.message.includes('已重新送出'));

  await as('wang@3dmove.com.tw');
  await Api.call('travel.review', { ids: [carTrip.id], action: 'return', note: '金額不符' });
  setNow('2027-11-30 12:00:00');
  await as('lee@3dmove.com.tw');
  res = await Api.call('travel.save', { trip: Object.assign({}, carR, { origMonth: '2027-11' }) });
  assert.strictEqual(res.trip.month, '2027-12', 'resubmitted after noon on last day moves to next month');
  assert.ok(res.message.includes('列入 12 月表'), res.message);

  // 系統管理員：看到審核員時間與意見、核准、跳過審核員直接核准、退回已核准
  await as('owner@3dmove.com.tw');
  res = await Api.call('travel.list', { month: '2027-11' });
  assert.strictEqual(res.counts.reviewed, 2, 't1 + reviewer own trip');
  const chaoTrip = res.trips.find(t => t.memberId === b.id);
  res = await Api.call('travel.review', { ids: [t1.id], action: 'approve', note: 'OK' });
  res = await Api.call('travel.review', { ids: [chaoTrip.id], action: 'approve' });
  res = await Api.call('travel.list', { month: '2027-11' });
  const t1a = res.trips.find(t => t.id === t1.id), ca = res.trips.find(t => t.id === chaoTrip.id);
  assert.strictEqual(t1a.status, 'approved');
  assert.strictEqual(t1a.review.by, '王經管');
  assert.ok(t1a.review.at);
  assert.strictEqual(t1a.approve.note, 'OK');
  assert.strictEqual(ca.status, 'approved');
  assert.strictEqual(ca.review.mode, 'admin', 'admin took over review');

  res = await Api.call('travel.export', { month: '2027-11' });
  assert.ok(res.message.includes('筆未核准'), res.message);
  const sheet2 = Object.values(__store).map(s => s.getSheetByName('11')).filter(Boolean).pop();
  const routes = sheet2.data.map(r => r[1]).filter(v => typeof v === 'string');
  assert.ok(routes.some(r => r.startsWith('臺南-臺北') && !r.includes('未核准')), 'approved row has no mark');
  assert.ok(routes.some(r => r.endsWith('【未核准：待審核】')), 'pending row marked');

  res = await Api.call('travel.review', { ids: [t1.id], action: 'return', note: '會計師要求補件' });
  res = await Api.call('travel.list', { month: '2027-11' });
  assert.strictEqual(res.trips.find(t => t.id === t1.id).status, 'returned');
  assert.strictEqual(res.trips.find(t => t.id === t1.id).approve, null);

  // ---------- 年底：12/26 起歸隔年 01，隔年度檔案未建立時提示 ----------
  setToday('2027-12-27');
  await as('lee@3dmove.com.tw');
  await expectErr(Api.call('travel.save', trip('2027-12-27', '年底出差', [{ cat: 'tra', amount: 100 }])), 404, 'next year missing', /2028 年度資料庫尚未建立/);

  console.log('ALL TRAVEL TESTS PASSED');
})().catch(e => { console.error(e); process.exit(1); });

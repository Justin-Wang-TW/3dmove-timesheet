require('./gasmock');
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const dir = require('path').join(__dirname, '..') + '/';
const order = ['Config', 'Crypto', 'Database', 'Audit', 'Auth', 'Code', 'Worklogs', 'Admin', 'Reports', 'Travel', 'Years', 'Triggers', 'Setup', 'TestYear'];
vm.runInThisContext(order.map(f => fs.readFileSync(dir + 'gas/' + f + '.gs', 'utf8')).join('\n;\n') +
  ';Object.assign(globalThis,{doPost,setup,Audit_,Auth_,Reports_,Db_,getYearIndex_,Years_,jobWeeklyReminder,jobMonthly,Migrate_});');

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
function token(email, ageSec = 0, over = {}) {
  const now = Math.floor(Date.now() / 1000);
  const b64u = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  // 形如真正的 Google ID Token（header.payload.signature）；模擬的 tokeninfo 只解讀 payload
  return b64u({ alg: 'RS256' }) + '.' + b64u(Object.assign({ aud: CLIENT, iss: 'https://accounts.google.com', exp: now + 3600, iat: now - ageSec, email_verified: 'true', hd: '3dmove.com.tw', email, jti: require('crypto').randomUUID() }, over)) + '.c2ln';
}
async function expectErr(p, code, label) {
  try { await p; } catch (e) { assert.strictEqual(e.code, code, label + ': expected ' + code + ' got ' + e.code + ' ' + e.message); return e; }
  throw new Error(label + ': expected error ' + code);
}
async function as(email) { Api.clearSession(); await Api.login(token(email)); reauthUser = email; return Api.call('init.bootstrap', {}); }
const day = (d, p, h = 8, extra = {}) => Object.assign({ date: d, category: 'execution', projectId: p, hours: h, workType: 'normal' }, extra);

(async () => {
  setup();
  const ss = SpreadsheetApp.openById('1B1pwpKA9fciZczjlhyaMWkdEX3YAV4cs_J9HigEvPPQ');
  assert.ok(ss.getSheetByName('Departments'), 'Departments sheet');
  assert.strictEqual(ss.getSheetByName('Holidays').getLastRow() - 1, 24);

  await expectErr(Api.login(token('x@gmail.com', 0, { hd: undefined })), 403, 'gmail');
  await expectErr(Api.login(token('nobody@3dmove.com.tw')), 403, 'not in members');

  // ---------- 系統管理員：建立部門、人員、專案 ----------
  let boot = await as('owner@3dmove.com.tw');
  assert.strictEqual(boot.user.role, 'admin');
  assert.deepStrictEqual(boot.departments.map(d => d.name), ['管理部']);
  await Api.call('dept.upsert', { name: '移動部' });
  await Api.call('dept.upsert', { name: '智慧部' });
  await expectErr(Api.call('dept.upsert', { name: '移動部' }), 409, 'dup dept');
  await expectErr(Api.call('member.upsert', { name: 'x', emailPrefix: 'x', department: '不存在部', role: 'staff' }), 400, 'unknown dept');
  const a1 = (await Api.call('member.upsert', { name: '移員A', emailPrefix: 'mova', department: '移動部', role: 'staff' })).member;
  const a2 = (await Api.call('member.upsert', { name: '智員B', emailPrefix: 'smartb', department: '智慧部', role: 'staff' })).member;
  const mgr = (await Api.call('member.upsert', { name: '移主管', emailPrefix: 'movboss', department: '移動部', role: 'auditor' })).member;
  assert.deepStrictEqual(mgr.managed, ['移動部'], 'default managed = own dept');
  const p1 = (await Api.call('project.upsert', { category: 'execution', name: '專案一' })).project;

  // ---------- 一般同仁：只能本人 ----------
  boot = await as('mova@3dmove.com.tw');
  assert.strictEqual(boot.members.length, 1);
  const c1 = await Api.call('worklog.create', { entries: [day('2027-01-04', p1.id)] });
  const forced = await Api.call('worklog.create', { entries: [day('2027-01-05', p1.id, 4, { memberId: a2.id })] });
  assert.strictEqual(forced.created[0].m, a1.id, 'staff memberId forced to self');
  // 每日上限 12 小時（含加班、請假）
  await expectErr(Api.call('worklog.create', { entries: [day('2027-01-04', p1.id, 5)] }), 400, 'daily max 8+5');
  await expectErr(Api.call('worklog.create', { entries: [day('2027-01-08', p1.id, 12.5)] }), 400, 'single > 12');
  await expectErr(Api.call('worklog.create', { entries: [day('2027-01-08', p1.id, 7), day('2027-01-08', p1.id, 6, { workType: 'overtime' })] }), 400, 'batch 7+6');
  await expectErr(Api.call('worklog.update', { logId: c1.created[0].id, hours: 12.5 }), 400, 'update > 12');
  await expectErr(Api.call('worklog.setLock', { logIds: [c1.created[0].id], lock: true }), 403, 'staff lock');
  await expectErr(Api.call('audit.list', {}), 403, 'staff audit');
  await expectErr(Api.call('report.project', { projectId: p1.id }), 403, 'staff project report');
  const own = await Api.call('report.person', { memberId: a2.id, fromMonth: 1, toMonth: 1 });
  assert.ok(own.file.name.includes('移員A'), 'staff report forced to self');

  boot = await as('smartb@3dmove.com.tw');
  await Api.call('worklog.create', { entries: [day('2027-01-04', p1.id, 6)] });

  // ---------- 部門主管：本人填報 + 只看管轄部門（唯讀） ----------
  boot = await as('movboss@3dmove.com.tw');
  assert.strictEqual(boot.user.role, 'auditor');
  assert.deepStrictEqual(boot.user.managedDepts, ['移動部']);
  const names = boot.members.map(m => m.name).sort();
  assert.deepStrictEqual(names, ['移主管', '移員A'].sort(), 'manager sees only own dept: ' + names);
  assert.ok(boot.worklogs.every(l => l.m !== a2.id), 'no other-dept logs');
  assert.strictEqual(boot.worklogs.length, 2);
  await Api.call('worklog.create', { entries: [day('2027-01-04', p1.id, 7)] }); // own
  const proxy = await Api.call('worklog.create', { entries: [day('2027-01-06', p1.id, 1, { memberId: a1.id })] });
  assert.strictEqual(proxy.created[0].m, mgr.id, 'manager cannot proxy');
  await expectErr(Api.call('worklog.update', { logId: c1.created[0].id, hours: 1 }), 403, 'manager edit others');
  await expectErr(Api.call('worklog.delete', { logId: c1.created[0].id }), 403, 'manager delete others');
  await expectErr(Api.call('worklog.setLock', { logIds: [c1.created[0].id], lock: true }), 403, 'manager lock');
  await expectErr(Api.call('month.close', { month: '2027-01' }), 403, 'manager close');
  await expectErr(Api.call('report.person', { memberId: a1.id }).then(r => { if (!r.file.name.includes('移主管')) throw Object.assign(new Error('leak'), { code: 999 }); throw Object.assign(new Error('ok-self'), { code: 200 }); }), 200, 'manager report forced self');
  await expectErr(Api.call('report.batch', { kind: 'person' }), 403, 'manager batch');
  await expectErr(Api.call('audit.verify', {}), 403, 'manager audit');
  await expectErr(Api.call('member.upsert', { name: 'x', emailPrefix: 'x', department: '移動部' }), 403, 'manager member');

  // ---------- 系統管理員：多部門主管、鎖定、直接修改、月結 ----------
  boot = await as('owner@3dmove.com.tw');
  assert.strictEqual(boot.members.length, 4);
  await Api.call('member.upsert', { memberId: mgr.id, name: '移主管', emailPrefix: 'movboss', department: '移動部', role: 'auditor', managedDepts: ['移動部', '智慧部'] });
  const lk = await Api.call('worklog.setLock', { logIds: [c1.created[0].id], lock: true });
  assert.strictEqual(lk.changedIds.length, 1);
  const ae = await Api.call('worklog.update', { logId: c1.created[0].id, hours: 7.5 });
  assert.strictEqual(ae.updated.h, 7.5, 'admin edits locked');
  await Api.call('worklog.create', { entries: [day('2027-01-07', p1.id, 2, { memberId: a2.id })] }); // admin proxy

  boot = await as('mova@3dmove.com.tw');
  await expectErr(Api.call('worklog.create', { entries: [day('2027-01-04', p1.id, 1)] }), 423, 'staff locked day');

  boot = await as('movboss@3dmove.com.tw');
  assert.strictEqual(boot.members.length, 3, 'multi-dept manager sees both depts');

  // 部門改名同步
  boot = await as('owner@3dmove.com.tw');
  const dSmart = boot.departments.find(d => d.name === '智慧部');
  const rn = await Api.call('dept.upsert', { deptId: dSmart.id, name: '智慧運輸部' });
  assert.strictEqual(rn.renamedFrom, '智慧部');
  boot = await Api.call('init.bootstrap', {});
  assert.strictEqual(boot.members.find(m => m.id === a2.id).dept, '智慧運輸部');
  assert.ok(boot.members.find(m => m.id === mgr.id).managed.includes('智慧運輸部'));
  await expectErr(Api.call('dept.status', { deptId: dSmart.id, action: 'delete' }), 409, 'delete used dept');

  const mc = await Api.call('month.close', { month: '2027-01' });
  assert.ok(mc.file.b64);
  await expectErr(Api.call('worklog.update', { logId: c1.created[0].id, hours: 6 }), 423, 'closed month admin');
  await Api.call('month.reopen', { month: '2027-01', reason: 't' });
  await Api.call('report.batch', { kind: 'person', fromMonth: 1, toMonth: 12 });
  let v = await Api.call('audit.verify', {});
  assert.ok(v.result.ok, v.result.reason);

  // ---------- 兼任多角色（權限聯集） ----------
  boot = await as('owner@3dmove.com.tw');
  const dual = (await Api.call('member.upsert', { name: '雙角色', emailPrefix: 'dual', department: '移動部', roles: ['auditor', 'admin', 'staff'], managedDepts: ['移動部'] })).member;
  assert.deepStrictEqual(dual.roles, ['admin', 'auditor'], 'roles normalized');
  assert.strictEqual(dual.role, 'admin');
  assert.deepStrictEqual(dual.managed, ['移動部'], 'dual managed');
  assert.ok(__store['1B1pwpKA9fciZczjlhyaMWkdEX3YAV4cs_J9HigEvPPQ'].getSheetByName('Members').data.some(r => r[4] === 'admin,auditor'), 'stored as list');
  boot = await as('dual@3dmove.com.tw');
  assert.strictEqual(boot.user.role, 'admin');
  assert.deepStrictEqual(boot.user.roles, ['admin', 'auditor']);
  assert.deepStrictEqual(boot.user.managedDepts, ['移動部']);
  assert.ok(boot.members.length >= 5, 'dual sees everyone');
  await Api.call('audit.list', {});
  // 降為只有部門主管 → 只看管轄部門、不能做管理操作
  boot = await as('owner@3dmove.com.tw');
  await Api.call('member.upsert', { memberId: dual.id, name: '雙角色', emailPrefix: 'dual', department: '移動部', roles: ['auditor'], managedDepts: ['移動部'] });
  boot = await as('dual@3dmove.com.tw');
  assert.strictEqual(boot.user.role, 'auditor');
  assert.ok(boot.members.every(m => m.dept === '移動部'), 'auditor-only sees own dept');
  await expectErr(Api.call('audit.list', {}), 403, 'auditor-only audit');
  // 舊版單一 role 參數仍可用；最後一位管理員保護對兼任也有效
  boot = await as('owner@3dmove.com.tw');
  await expectErr(Api.call('member.upsert', { memberId: boot.user.memberId, name: '系統管理員', emailPrefix: 'owner', department: '管理部', roles: ['auditor'] }), 409, 'last admin via roles');
  await Api.call('member.upsert', { memberId: boot.user.memberId, name: '系統管理員', emailPrefix: 'owner', department: '管理部', roles: ['admin', 'auditor'], managedDepts: ['管理部'] });
  boot = await Api.call('init.bootstrap', {});
  assert.deepStrictEqual(boot.user.roles, ['admin', 'auditor']);

  // ---------- 專案停用 ----------
  const p2 = (await Api.call('project.upsert', { category: 'execution', name: '待結案專案' })).project;
  boot = await as('mova@3dmove.com.tw');
  const s1 = await Api.call('worklog.create', { entries: [day('2027-02-02', p2.id, 3)] });
  boot = await as('owner@3dmove.com.tw');
  const sp = await Api.call('project.suspend', { projectId: p2.id, suspend: true });
  assert.strictEqual(sp.project.status, 'Suspended');
  await expectErr(Api.call('worklog.create', { entries: [day('2027-02-03', p2.id, 1, { memberId: a1.id })] }), 423, 'admin create on suspended');
  await expectErr(Api.call('worklog.delete', { logId: s1.created[0].id }), 423, 'admin delete on suspended');
  boot = await as('mova@3dmove.com.tw');
  await expectErr(Api.call('worklog.create', { entries: [day('2027-02-03', p2.id, 1)] }), 423, 'staff create on suspended');
  await expectErr(Api.call('worklog.update', { logId: s1.created[0].id, hours: 4 }), 423, 'staff update on suspended');
  const cp = await Api.call('worklog.copy', { mode: 'day', targetDate: '2027-02-03' });
  assert.strictEqual(cp.created.length, 0, 'copy skips suspended project');
  await expectErr(Api.call('project.suspend', { projectId: p2.id, suspend: false }), 403, 'staff cannot resume');
  boot = await as('owner@3dmove.com.tw');
  assert.strictEqual(boot.projects.find(p => p.id === p2.id).status, 'Suspended');
  await Api.call('project.suspend', { projectId: p2.id, suspend: false });
  boot = await as('mova@3dmove.com.tw');
  await Api.call('worklog.update', { logId: s1.created[0].id, hours: 4 });
  boot = await as('owner@3dmove.com.tw');
  await Api.call('project.suspend', { projectId: p2.id, suspend: true }); // 帶到隔年仍為停用

  // ---------- 假日：類型與政府資料匯入 ----------
  const tp = await Api.call('holiday.upsert', { date: '2027-08-02', name: '颱風假', type: 'disaster' });
  assert.deepStrictEqual([tp.holiday.off, tp.holiday.type, tp.holiday.source], [true, 'disaster', 'manual']);
  await Api.call('holiday.upsert', { date: '2027-07-06', name: '公司上班日', type: 'makeup' });
  global.__holidayFeed = { 2027: [['20270101', '2', '開國紀念日'], ['20270102', '2', ''], ['20270104', '0', ''], ['20270208', '2', '春節'],
    ['20270220', '0', '補行上班'], ['20270705', '2', '測試新假日'], ['20270706', '2', '測試衝突']] };
  let pv = await Api.call('holiday.importPreview', {});
  assert.deepStrictEqual(pv.count, { new: 2, same: 2, update: 0, conflict: 1, remove: 0 }, JSON.stringify(pv.count));
  const im = await Api.call('holiday.import', {});
  assert.strictEqual(im.count.new, 2);
  assert.ok(im.holidays.find(h => h.date === '2027-02-20' && !h.off && h.type === 'makeup' && h.source === 'official'));
  assert.strictEqual(im.holidays.find(h => h.date === '2027-07-06').type, 'makeup', 'manual kept on conflict');
  global.__holidayFeed[2027] = global.__holidayFeed[2027].filter(r => r[0] !== '20270705');
  pv = await Api.call('holiday.importPreview', {});
  assert.strictEqual(pv.count.remove, 1, 'official removed upstream');
  await Api.call('holiday.import', {});
  boot = await Api.call('init.bootstrap', {});
  assert.ok(!boot.holidays.some(h => h.date === '2027-07-05'));
  global.__holidayFeed[2028] = [['20280103', '2', '測試假日'], ['20280108', '0', '補行上班']];

  // ---------- 既有資料庫自動升級（模擬舊版結構） ----------
  const y = await Api.call('year.createNext', {});
  const ss28 = SpreadsheetApp.openById(getYearIndex_()['2028']);
  assert.strictEqual(ss28.getSheetByName('Departments').getLastRow() - 1, 3, 'depts carried');
  const memSheet = ss28.getSheetByName('Members');
  const mgrRow = memSheet.data.find(r => r[0] === mgr.id);
  assert.ok(String(mgrRow[8]).includes('智慧運輸部'), 'managed carried');
  assert.strictEqual(ss28.getSheetByName('Holidays').data.length - 1, 2, '2028 holidays imported from gov');
  assert.ok(ss28.getSheetByName('Projects').data.some(r => r[3] === '待結案專案' && r[4] === 'Suspended'), 'suspended carried');
  assert.ok(ss28.getSheetByName('Members').data.some(r => r[4] === 'admin,auditor'), 'dual roles carried');

  // 模擬 v1 資料庫：移除 Departments、Members 少一欄、未標記版本
  const ssOld = SpreadsheetApp.create('old'); __props.YEAR_INDEX = JSON.stringify(Object.assign(getYearIndex_(), { 2029: ssOld.getId() }));
  ['Members', 'Projects', 'Worklogs', 'AuditLogs', 'Holidays', 'MonthClose'].forEach(n => {
    const sh = ssOld.insertSheet(n); sh.data = [CONFIG.SHEETS[n].slice(0, n === 'Members' ? 8 : undefined)];
  });
  ssOld.getSheetByName('Members').data.push(['M1', '甲', '規劃部', 'owner@3dmove.com.tw', 'admin', 'Active', '', '']);
  Migrate_.ensure();
  assert.ok(ssOld.getSheetByName('Departments'), 'migration created Departments');
  assert.deepStrictEqual(ssOld.getSheetByName('Departments').data.slice(1).map(r => r[1]), ['規劃部'], 'seeded from members');
  assert.strictEqual(ssOld.getSheetByName('Members').data[0][8], 'ManagedDepts');

  // 每月排程：2029 年度（模擬舊庫）沒有官方假日 → 自動匯入並寄信
  global.__holidayFeed[2029] = [['20290102', '2', '測試']];
  const before = MailApp.sent.length;
  jobMonthly();
  assert.strictEqual(ssOld.getSheetByName('Holidays').data.length - 1, 1, 'monthly auto import');
  assert.ok(MailApp.sent.slice(before).some(m => m.subject.includes('2029')), 'admin notified');

  // 年終備份：整份資料庫另存新檔、標示年度、只做一次
  const yeBefore = MailApp.sent.length;
  const ye = runYearEndBackup_(2027, 'test');
  assert.ok(ye && ye.name.startsWith('2027年度（民國116年）專案工時資料庫_年終備份_'), 'year-end name');
  assert.strictEqual(__props.YEAREND_BACKUP_2027, ye.fileId);
  assert.strictEqual(runYearEndBackup_(2027, 'again'), null, 'only once per year');
  assert.ok(MailApp.sent.slice(yeBefore).some(m => m.subject.includes('2027 年度年終備份')), 'year-end mail');
  const when = scheduleYearEndBackup_();
  assert.ok(when instanceof Date && !isNaN(when), 'trigger scheduled');

  // ---------- 登入防刷：只減少寫入，不拒絕正常使用者 ----------
  const auditSheet = ss.getSheetByName('AuditLogs');
  const actions = () => auditSheet.data.slice(1).map(r => r[4]);
  Auth_.flushLoginFailures(true); // 清掉前面測試累積的失敗（例如 gmail 帳號）
  let n0 = auditSheet.data.length;
  await expectErr(Api.login('not-a-jwt'), 400, 'malformed token');
  for (let i = 0; i < 20; i++) await expectErr(Api.login(token('evil@3dmove.com.tw', 0, { aud: 'other' })), 403, 'bad aud');
  assert.strictEqual(auditSheet.data.length, n0, 'failed logins do not write audit rows one by one');
  for (let i = 0; i < 7; i++) await expectErr(Api.login(token('stranger@3dmove.com.tw')), 403, 'not in members');
  assert.strictEqual(auditSheet.data.length, n0, 'denied logins go to the login queue, not the locked audit sheet');
  Audit_.flushQueue(2027);
  assert.strictEqual(actions().slice(n0 - 1).filter(a => a === 'LOGIN_DENIED').length, 5, 'per-email: first 5 denied logins audited individually');
  n0 = auditSheet.data.length;
  // 被刷的同時，管理員照常登入、重新驗證並完成月結 / 取消月結
  await as('owner@3dmove.com.tw');
  await Api.call('month.close', { month: '2027-11' });
  await Api.call('month.reopen', { month: '2027-11', reason: 'test' });
  assert.ok(Auth_.flushLoginFailures(true), 'summary flushed');
  Audit_.flushQueue(2027);
  const summary = auditSheet.data.filter(r => r[4] === 'LOGIN_DENIED_SUMMARY').pop();
  const sd = JSON.parse(summary[7]);
  assert.strictEqual(sd.count, 1 + 20 + 2, 'summary counts all folded failures');
  assert.strictEqual(sd.reasons.BAD_FORMAT, 1);
  assert.strictEqual(sd.reasons.AUD_MISMATCH, 20);
  assert.strictEqual(sd.reasons.NOT_IN_MEMBERS, 2);
  assert.strictEqual(Auth_.flushLoginFailures(true), false, 'nothing left to flush');
  // 統計期滿（60 秒）後的下一次失敗，會自動把上一段寫成一筆彙總
  await expectErr(Api.login(token('evil@3dmove.com.tw', 0, { aud: 'other' })), 403, 'bad aud');
  const cacheObj = CacheService.getScriptCache(), win = JSON.parse(cacheObj.get('LF:window'));
  win.start -= 61; cacheObj.put('LF:window', JSON.stringify(win));
  const queueSheet = ss.getSheetByName('LoginQueue');
  const q1 = queueSheet.data.length;
  await expectErr(Api.login(token('evil@3dmove.com.tw', 0, { aud: 'other' })), 403, 'bad aud');
  assert.strictEqual(queueSheet.data.length - q1, 1, 'rollover queues one summary row');
  assert.strictEqual(JSON.parse(cacheObj.get('LF:window')).count, 1, 'new window started');
  Auth_.flushLoginFailures(true);
  Audit_.flushQueue(2027);
  assert.ok(Audit_.verify(2027).ok, 'hash chain intact');

  // ---------- 報表匯出次數：同仁 / 主管每 3 小時 3 次，管理員不限 ----------
  await as('smartb@3dmove.com.tw');
  for (let i = 3; i >= 1; i--) {
    const rr = await Api.call('report.person', { fromMonth: 1, toMonth: 1 });
    assert.strictEqual(rr.remaining, i - 1, 'remaining count');
  }
  const lim = await expectErr(Api.call('report.person', { fromMonth: 1, toMonth: 1 }), 429, 'staff export limit');
  assert.ok(/每 3 小時 3 次/.test(lim.message), lim.message);
  await as('movboss@3dmove.com.tw'); // 主管已用 1 次
  await Api.call('report.person', { fromMonth: 1, toMonth: 1 });
  await Api.call('report.person', { fromMonth: 1, toMonth: 1 });
  await expectErr(Api.call('report.person', { fromMonth: 1, toMonth: 1 }), 429, 'manager export limit');
  await as('owner@3dmove.com.tw');
  for (let i = 0; i < 5; i++) assert.strictEqual((await Api.call('report.person', { memberId: a1.id, fromMonth: 1, toMonth: 1 })).remaining, null, 'admin unlimited');
  assert.strictEqual(Reports_.cleanupTemp(), 0, 'temp cleanup runs');

  // ---------- 登入紀錄不佔寫入鎖：先進暫存區，下一次寫入時依序併入雜湊鏈 ----------
  Audit_.flushQueue(2027);
  const a0 = auditSheet.data.length;
  await as('smartb@3dmove.com.tw');
  assert.strictEqual(auditSheet.data.length, a0, 'login does not append to AuditLogs directly');
  assert.strictEqual(queueSheet.data.length - 1, 1, 'login queued');
  await Api.call('worklog.create', { entries: [day('2027-02-01', p1.id, 2)] });
  assert.deepStrictEqual(actions().slice(a0 - 1), ['LOGIN_SUCCESS', 'CREATE_LOG'], 'queued login merged before the next write, in order');
  assert.strictEqual(queueSheet.data.length, 1, 'queue emptied (header only)');
  assert.ok(Audit_.verify(2027).ok, 'hash chain intact after merge');
  await as('owner@3dmove.com.tw');
  const listed = await Api.call('audit.list', { actions: ['LOGIN_SUCCESS'], limit: 5 });
  assert.strictEqual(listed.rows[0].actor, 'owner@3dmove.com.tw', 'audit.list flushes queue first');
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  assert.strictEqual((await Api.call('audit.list', { actions: ['LOGIN_DENIED_SUMMARY', 'LOGIN_DENIED', 'PERMISSION_DENIED'], from: today, to: today })).rows.every(r => ['LOGIN_DENIED_SUMMARY', 'LOGIN_DENIED', 'PERMISSION_DENIED'].includes(r.action)), true, 'group filter');
  assert.strictEqual((await Api.call('audit.list', { from: '2099-01-01' })).total, 0, 'date filter');

  // ---------- 帳號被停用：已登入的人下一次操作就被登出 ----------
  await as('smartb@3dmove.com.tw');
  const memRows = ss.getSheetByName('Members').data;
  const sbRow = memRows.find(r => r[3] === 'smartb@3dmove.com.tw');
  sbRow[5] = 'Disabled';
  const kicked = await expectErr(Api.call('init.bootstrap', {}), 401, 'disabled user kicked out');
  assert.ok(/已被停用/.test(kicked.message), kicked.message);
  sbRow[5] = 'Active';
  await expectErr(Api.call('init.bootstrap', {}), 401, 'session ended server-side');
  await expectErr(Api.login(token('smartb@3dmove.com.tw')).then(() => { throw Object.assign(new Error('ok'), { code: 200 }); }), 200, 're-enabled can log in again');

  console.log('ALL E2E TESTS PASSED');
})().catch(e => { console.error('FAIL', e); process.exit(1); });

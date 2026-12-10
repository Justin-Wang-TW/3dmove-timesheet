require('./gasmock');
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const dir = require('path').join(__dirname, '..') + '/';
const order = ['Config', 'Crypto', 'Database', 'Audit', 'Auth', 'Code', 'Worklogs', 'Admin', 'Reports', 'Years', 'Triggers', 'Setup'];
vm.runInThisContext(order.map(f => fs.readFileSync(dir + 'gas/' + f + '.gs', 'utf8')).join('\n;\n') +
  ';Object.assign(globalThis,{doPost,setup,Audit_,Db_,getYearIndex_,Years_,jobWeeklyReminder,jobMonthly,Migrate_});');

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
  return 'tok:' + Buffer.from(JSON.stringify(Object.assign({ aud: CLIENT, iss: 'https://accounts.google.com', exp: now + 3600, iat: now - ageSec, email_verified: 'true', hd: '3dmove.com.tw', email, jti: require('crypto').randomUUID() }, over))).toString('base64');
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

  // ---------- 既有資料庫自動升級（模擬舊版結構） ----------
  const y = await Api.call('year.createNext', {});
  const ss28 = SpreadsheetApp.openById(getYearIndex_()['2028']);
  assert.strictEqual(ss28.getSheetByName('Departments').getLastRow() - 1, 3, 'depts carried');
  const memSheet = ss28.getSheetByName('Members');
  const mgrRow = memSheet.data.find(r => r[0] === mgr.id);
  assert.ok(String(mgrRow[8]).includes('智慧運輸部'), 'managed carried');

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

  console.log('ALL E2E TESTS PASSED');
})().catch(e => { console.error('FAIL', e); process.exit(1); });

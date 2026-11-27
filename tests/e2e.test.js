require('./gasmock');
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const dir = require('path').join(__dirname, '..') + '/';
const order = ['Config', 'Crypto', 'Database', 'Audit', 'Auth', 'Code', 'Worklogs', 'Admin', 'Reports', 'Years', 'Triggers', 'Setup'];
vm.runInThisContext(order.map(f => fs.readFileSync(dir + 'gas/' + f + '.gs', 'utf8')).join('\n;\n') +
  ';Object.assign(globalThis,{doPost,setup,Audit_,Db_,getYearIndex_,Years_,jobWeeklyReminder,jobMonthly});');

// ---- frontend env ----
global.window = globalThis;
global.U = { loading() {}, toast() {} };
global.APP_CONFIG = { GAS_URL: 'x' };
window.APP_CONFIG = global.APP_CONFIG;
global.fetch = async (url, opts) => {
  const out = doPost({ postData: { contents: opts.body } });
  return { ok: true, status: 200, json: async () => JSON.parse(out.content) };
};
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

(async () => {
  setup();
  const ss = SpreadsheetApp.openById('1B1pwpKA9fciZczjlhyaMWkdEX3YAV4cs_J9HigEvPPQ');
  assert.deepStrictEqual(ss.getSheets().map(s => s.name).sort(), ['AuditLogs', 'Holidays', 'Members', 'MonthClose', 'Projects', 'Worklogs'].sort());
  assert.strictEqual(ss.getSheetByName('Holidays').getLastRow() - 1, 24);

  // --- login denials ---
  await expectErr(Api.login(token('x@gmail.com', 0, { hd: undefined })), 403, 'gmail');
  await expectErr(Api.login(token('a@3dmove.com.tw', 0, { aud: 'other' })), 403, 'aud');
  await expectErr(Api.login(token('nobody@3dmove.com.tw')), 403, 'not in members');
  await expectErr(Api.login('garbage'), 403, 'bad token');

  // --- admin login ---
  await Api.login(token('owner@3dmove.com.tw'));
  let boot = await Api.call('init.bootstrap', {});
  assert.strictEqual(boot.user.role, 'admin');
  assert.strictEqual(boot.holidays.length, 24);

  // reauth required for member.upsert
  reauthUser = 'owner@3dmove.com.tw';
  const r1 = await Api.call('member.upsert', { name: '冠霖', emailPrefix: 'guanlin', department: '智', role: 'staff' });
  const r2 = await Api.call('member.upsert', { name: '主管', emailPrefix: 'boss', department: '管理', role: 'auditor' });
  await expectErr(Api.call('member.upsert', { name: 'dup', emailPrefix: 'guanlin', role: 'staff' }), 409, 'dup email');
  // cannot demote last admin
  await expectErr(Api.call('member.upsert', { memberId: boot.user.memberId, name: '系統管理員', emailPrefix: 'owner', role: 'staff' }), 409, 'last admin');

  const p1 = (await Api.call('project.upsert', { category: 'execution', name: '=HYPERLINK("evil")' })).project;
  assert.strictEqual(p1.code, '27-EXE-01');
  const p2 = (await Api.call('project.upsert', { category: 'bidding', name: '備標A' })).project;
  // formula injection stored as text with apostrophe guard
  const pr = ss.getSheetByName('Projects').data[1];
  assert.ok(pr[3] === '=HYPERLINK("evil")', 'project name roundtrip ' + pr[3]);

  // --- staff ---
  Api.clearSession();
  await Api.login(token('guanlin@3dmove.com.tw'));
  boot = await Api.call('init.bootstrap', {});
  const me = boot.user.memberId;
  assert.strictEqual(boot.members.length, 1);
  const c1 = await Api.call('worklog.create', { entries: [{ date: '2027-01-04', category: 'execution', projectId: p1.id, hours: 8, workType: 'normal', note: '<script>x</script>' }] });
  assert.strictEqual(c1.created.length, 1);
  await expectErr(Api.call('worklog.create', { entries: [{ date: '2027-01-04', category: 'execution', projectId: p1.id, hours: 17 }] }), 400, '24h');
  await expectErr(Api.call('worklog.create', { entries: [{ date: '2027-01-04', category: 'execution', projectId: p1.id, hours: 0.3 }] }), 400, 'step');
  await expectErr(Api.call('worklog.create', { entries: [{ date: '2028-01-04', category: 'execution', projectId: p1.id, hours: 1 }] }), 400, 'year');
  // staff proxy for another member → forced to self (memberId ignored)
  const leave = await Api.call('worklog.create', { entries: [{ date: '2027-01-05', workType: 'leave', hours: 4, memberId: 'MEM-2027-001' }] });
  assert.strictEqual(leave.created[0].m, me); assert.strictEqual(leave.created[0].c, 'leave'); assert.strictEqual(leave.created[0].p, 'LEAVE');
  // staff cannot lock
  await expectErr(Api.call('worklog.setLock', { logIds: [c1.created[0].id], lock: true }), 403, 'staff lock');
  await expectErr(Api.call('member.upsert', { name: 'x', emailPrefix: 'x' }), 403, 'staff member.upsert');
  // week copy
  const wk = await Api.call('worklog.copy', { mode: 'week', targetDate: '2027-01-13' });
  assert.strictEqual(wk.created.length, 2, 'copied 2');
  // update
  const up = await Api.call('worklog.update', { logId: c1.created[0].id, hours: 7.5, note: 'edited' });
  assert.strictEqual(up.updated.h, 7.5);

  // --- replay protection: resend identical body ---
  let lastBody;
  const origFetch = global.fetch;
  global.fetch = async (u, o) => { lastBody = o.body; return origFetch(u, o); };
  await Api.call('auth.ping', {});
  global.fetch = origFetch;
  const replay = JSON.parse(doPost({ postData: { contents: lastBody } }).content);
  assert.strictEqual(replay.code, 409, 'replay rejected');
  // tampered signature
  const tam = JSON.parse(lastBody); tam.nonce = require('crypto').randomUUID();
  assert.strictEqual(JSON.parse(doPost({ postData: { contents: JSON.stringify(tam) } }).content).code, 401, 'sig tamper');
  // payload not plaintext
  assert.ok(!lastBody.includes('year'), 'payload encrypted');

  // --- auditor ---
  Api.clearSession();
  await Api.login(token('boss@3dmove.com.tw'));
  reauthUser = 'boss@3dmove.com.tw';
  boot = await Api.call('init.bootstrap', {});
  const ids = boot.worklogs.map(l => l.id);
  const lk = await Api.call('worklog.setLock', { logIds: [c1.created[0].id], lock: true });
  assert.strictEqual(lk.changedIds.length, 1);

  // staff blocked on locked day
  const audSession = null;
  Api.clearSession(); await Api.login(token('guanlin@3dmove.com.tw'));
  await expectErr(Api.call('worklog.create', { entries: [{ date: '2027-01-04', category: 'bidding', projectId: p2.id, hours: 1 }] }), 423, 'locked day');
  await expectErr(Api.call('worklog.delete', { logId: c1.created[0].id }), 423, 'delete locked');
  // admin also blocked
  Api.clearSession(); await Api.login(token('owner@3dmove.com.tw'));
  await expectErr(Api.call('worklog.create', { entries: [{ date: '2027-01-04', memberId: me, category: 'bidding', projectId: p2.id, hours: 1 }] }), 423, 'admin locked day');
  // auditor can directly edit locked
  Api.clearSession(); await Api.login(token('boss@3dmove.com.tw'));
  const ae = await Api.call('worklog.update', { logId: c1.created[0].id, hours: 8 });
  assert.strictEqual(ae.updated.h, 8);
  // batch unlock (needs reauth → auto) 
  const ul = await Api.call('worklog.setLock', { logIds: ids, lock: false });
  // month close
  const mc = await Api.call('month.close', { month: '2027-01' });
  assert.ok(mc.file && mc.file.b64);
  // now even auditor blocked
  await expectErr(Api.call('worklog.update', { logId: c1.created[0].id, hours: 6 }), 423, 'closed month auditor');
  await Api.call('month.reopen', { month: '2027-01', reason: 'test' });
  await Api.call('worklog.update', { logId: c1.created[0].id, hours: 6 });

  // reports
  const rp = await Api.call('report.person', { memberId: me, fromMonth: 1, toMonth: 3 });
  assert.ok(rp.file.name.includes('冠霖'));
  const rj = await Api.call('report.project', { projectId: p1.id, fromMonth: 1, toMonth: 12 });
  const rb = await Api.call('report.batch', { kind: 'person', fromMonth: 1, toMonth: 12 });
  assert.ok(rb.done >= 1);

  // stale reauth token rejected
  window.Auth.reauthenticate = async () => token('boss@3dmove.com.tw', 600);
  await expectErr(Api.call('month.close', { month: '2027-02' }), 428, 'stale reauth');
  window.Auth.reauthenticate = async () => token('owner@3dmove.com.tw', 0);
  await expectErr(Api.call('month.close', { month: '2027-02' }), 403, 'reauth other user');
  window.Auth.reauthenticate = async () => token(reauthUser, 0);

  // audit chain verify ok then tamper
  let v = await Api.call('audit.verify', {});
  assert.ok(v.result.ok, 'chain ok: ' + v.result.reason);
  const al = ss.getSheetByName('AuditLogs');
  const saved = al.data[3][7]; al.data[3][7] = '{"hacked":1}';
  v = await Api.call('audit.verify', {}); assert.ok(!v.result.ok, 'tamper detected');
  al.data[3][7] = saved;
  const removed = al.data.splice(5, 1);
  v = await Api.call('audit.verify', {}); assert.ok(!v.result.ok, 'deletion detected');
  al.data.splice(5, 0, removed[0]);
  // truncate tail — must verify before new audits get appended
  const tail = al.data.pop();
  const headOk = Audit_.verify(2027); assert.ok(!headOk.ok, 'tail deletion detected');
  al.data.push(tail);

  // year rollover
  Api.clearSession(); await Api.login(token('owner@3dmove.com.tw')); reauthUser = 'owner@3dmove.com.tw';
  await Api.call('project.archive', { projectId: p2.id }); // no logs → deleted
  const y = await Api.call('year.createNext', {});
  assert.strictEqual(y.year, 2028);
  const idx = getYearIndex_();
  const ss28 = SpreadsheetApp.openById(idx['2028']);
  assert.strictEqual(ss28.getSheetByName('Members').getLastRow() - 1, 3);
  assert.strictEqual(ss28.getSheetByName('Projects').getLastRow() - 1, 1);
  boot = await Api.call('init.bootstrap', { year: 2028 });
  assert.strictEqual(boot.year, 2028); assert.deepStrictEqual(boot.years, [2027, 2028]);

  // weekly reminder (just ensure it runs)
  jobWeeklyReminder();

  // denied events recorded
  const actions = ss.getSheetByName('AuditLogs').data.slice(1).map(r => r[4]);
  assert.ok(actions.includes('LOGIN_DENIED') && actions.includes('PERMISSION_DENIED') && actions.includes('MONTH_CLOSE'));
  console.log('Audit actions:', [...new Set(actions)].join(', '));
  console.log('ALL E2E TESTS PASSED');
})().catch(e => { console.error('FAIL', e); process.exit(1); });

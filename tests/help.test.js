// 使用說明 Q&A：角色篩選、搜尋與頁面接線（不需 gas/）
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const dir = require('path').join(__dirname, '..') + '/';
global.window = globalThis;
vm.runInThisContext(fs.readFileSync(dir + 'js/help.js', 'utf8'));
const H = window.Help;
const groups = (roles, q) => H.visible(roles, q).map(x => x.group.id);

// 每一題都屬於存在的分類，題目不重複
const ids = H.GROUPS.map(g => g.id);
H.QA.forEach(it => assert.ok(ids.includes(it.g), 'unknown group ' + it.g));
assert.strictEqual(new Set(H.QA.map(it => it.q)).size, H.QA.length, 'duplicate question');

assert.deepStrictEqual(groups(null), ['login'], '未登入只看登入題');
assert.deepStrictEqual(groups(['staff']), ['login', 'rules', 'log', 'lock', 'report', 'travel'], '一般同仁');
assert.deepStrictEqual(groups(['auditor']), ['login', 'rules', 'log', 'lock', 'report', 'travel', 'mgr'], '部門主管');
assert.deepStrictEqual(groups(['admin']), ['login', 'rules', 'log', 'lock', 'report', 'travel', 'mgr', 'review', 'admin'], '系統管理員看全部層級');
assert.deepStrictEqual(groups(['staff', 'reviewer']), ['login', 'rules', 'log', 'lock', 'report', 'travel', 'review'], '費用審核員');
assert.ok(!H.visible(['staff'], '').some(x => x.group.id === 'review'), '一般同仁看不到審核員題');
assert.deepStrictEqual(groups(['admin', 'auditor']), ['login', 'rules', 'log', 'lock', 'report', 'travel', 'mgr', 'review', 'admin', 'multi'], '兼任取聯集');

// 搜尋：多個關鍵字須全部符合；找不到時回傳空陣列
const hits = H.visible(['admin'], '月結 取消').flatMap(x => x.items.map(i => i.q));
assert.ok(hits.includes('月結和取消月結？'));
assert.deepStrictEqual(H.visible(['staff'], '不存在的關鍵字xyz'), []);
assert.strictEqual(H.visible(['staff'], '重新驗證').length, 0, '一般同仁搜不到管理員題');

// 開放範圍：審閱期間只有系統管理員（含兼任）能開啟
if (H.ADMIN_ONLY) {
  assert.strictEqual(H.canOpen(null), false, '未登入不可開啟');
  assert.strictEqual(H.canOpen(['staff']), false);
  assert.strictEqual(H.canOpen(['auditor']), false);
  assert.strictEqual(H.canOpen(['admin']), true);
  assert.strictEqual(H.canOpen(['admin', 'auditor']), true);
} else {
  assert.strictEqual(H.canOpen(null), true);
}

// 權限分級：同仁看不到主管與管理員題；主管看不到管理員題
const qs = (roles) => H.visible(roles, '').flatMap(x => x.items);
assert.ok(!qs(['staff']).some(it => it.g === 'mgr' || it.g === 'admin'), '同仁不可見主管／管理員題');
assert.ok(!qs(['auditor']).some(it => it.g === 'admin'), '主管不可見管理員題');
assert.ok(qs(['auditor']).some(it => it.g === 'mgr'));

// 錯誤訊息 →「怎麼辦？」對應題目
const m = (msg, roles) => { const it = H.match(msg, roles); return it ? it.q : null; };
assert.match(m('請求簽章驗證失敗，請重新整理後再登入。', ['staff']), /簽章/);
assert.match(m('請求簽章驗證失敗。', ['staff']), /簽章/, '舊版 GAS 訊息也要對應');
assert.match(m('2027-03 已完成月結，須由系統管理員「取消月結」後才能異動。', ['staff']), /月結/);
assert.match(m('此筆工時已審核鎖定，無法刪除。', ['staff']), /鎖定/);
assert.match(m('專案【A】已由系統管理員停用，暫停填報工時。', ['staff']), /停用/);
assert.match(m('報表下載次數已達上限（每 3 小時 3 次），請於 10:00 後再試。', ['auditor']), /下載次數/);
assert.match(m('系統發生錯誤，請稍後再試。（發生時間：2027-01-01 10:00:00）', ['staff']), /處理中/);
assert.strictEqual(m('此操作需要重新驗證 Google 身分。', ['staff']), null, '同仁不會被導到管理員題');
assert.match(m('此操作需要重新驗證 Google 身分。', ['admin']), /重新驗證|再次驗證/);
assert.match(m('僅限 @3dmove.com.tw 公司帳號登入。', null), /帳號/, '未登入也能對應登入題');
assert.strictEqual(m('此筆工時已審核鎖定，無法刪除。', null), null, '未登入只對應登入題');
assert.strictEqual(m('已儲存', ['staff']), null);
assert.match(m('王小明 於 2027-01-04 累計工時將達 13 小時，超過單日 12 小時上限。', ['staff']), /時數有什麼限制/);
H.MATCH.forEach(([start, re]) => assert.ok(re instanceof RegExp, start));

// 公司規定已填入，不可殘留待補文字
assert.ok(!H.QA.some(it => it.a.join('').includes('待補')), '仍有待補文字');

// 頁面接線
const html = fs.readFileSync(dir + 'index.html', 'utf8');
assert.strictEqual((html.match(/data-action="help-open"/g) || []).length, 1, '只有帳號列按鈕（登入頁不放連結）');
['help-btn', 'help-modal', 'help-search', 'help-body', 'help-scope', 'help-contact'].forEach(id => assert.ok(html.includes(`id="${id}"`), id));
assert.ok(html.indexOf('js/app.js') < html.indexOf('js/help.js'), 'help.js 須在 app.js 之後載入');

console.log('help tests passed:', H.QA.length, 'questions');

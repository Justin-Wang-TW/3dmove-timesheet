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
assert.deepStrictEqual(groups(['staff']), ['login', 'rules', 'log', 'lock', 'report'], '一般同仁');
assert.deepStrictEqual(groups(['auditor']), ['login', 'rules', 'log', 'lock', 'report', 'mgr'], '部門主管');
assert.deepStrictEqual(groups(['admin']), ['login', 'rules', 'log', 'lock', 'report', 'admin'], '系統管理員');
assert.deepStrictEqual(groups(['admin', 'auditor']), ['login', 'rules', 'log', 'lock', 'report', 'mgr', 'admin', 'multi'], '兼任取聯集');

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

// 公司規定已填入，不可殘留待補文字
assert.ok(!H.QA.some(it => it.a.join('').includes('待補')), '仍有待補文字');

// 頁面接線
const html = fs.readFileSync(dir + 'index.html', 'utf8');
assert.strictEqual((html.match(/data-action="help-open"/g) || []).length, 1, '只有帳號列按鈕（登入頁不放連結）');
['help-btn', 'help-modal', 'help-search', 'help-body', 'help-scope', 'help-contact'].forEach(id => assert.ok(html.includes(`id="${id}"`), id));
assert.ok(html.indexOf('js/app.js') < html.indexOf('js/help.js'), 'help.js 須在 app.js 之後載入');

console.log('help tests passed:', H.QA.length, 'questions');

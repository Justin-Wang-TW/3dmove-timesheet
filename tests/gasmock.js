// Minimal mocks of Google Apps Script services for integration testing
require('./shim');
const crypto = require('crypto');
const s2b = a => Buffer.from(a.map(x => x & 255));
const fmt = (date, tz, pattern) => {
  const d = new Date(date.getTime() + (tz === 'UTC' ? 0 : 8 * 3600000));
  const p = n => String(n).padStart(2, '0');
  const map = { yyyy: d.getUTCFullYear(), MM: p(d.getUTCMonth() + 1), dd: p(d.getUTCDate()), HH: p(d.getUTCHours()), mm: p(d.getUTCMinutes()), ss: p(d.getUTCSeconds()), XXX: tz === 'UTC' ? 'Z' : '+08:00', M: d.getUTCMonth() + 1 };
  return pattern.replace(/'T'/, 'T').replace(/yyyy|MM|dd|HH|mm|ss|XXX|M/g, k => map[k]);
};
Object.assign(Utilities, {
  formatDate: fmt,
  base64Encode: b => Buffer.from(b.map ? b.map(x => x & 255) : b).toString('base64'),
  zip: (blobs, name) => mkBlob(Buffer.from('ZIP:' + blobs.length), name),
  parseCsv: (text) => text.split(/\r?\n/).filter(l => l.length).map(l => l.split(',')),
});
function mkBlob(buf, name, type) { let n = name, t = type; return { getBytes: () => Array.from(buf), getName: () => n, setName(x) { n = x; return this; }, getContentType: () => t, setContentType(x) { t = x; return this; } }; }

class Sheet {
  constructor(name) { this.name = name; this.data = []; this.maxRows = 1000; }
  getName() { return this.name; } setName(n) { this.name = n; }
  getLastRow() { return this.data.length; }
  getLastColumn() { return this.data.reduce((m, r) => Math.max(m, r.length), 0); }
  getMaxRows() { return Math.max(this.maxRows, this.data.length); } getMaxColumns() { return 26; }
  insertColumnsAfter() {}
  getRange(r, c, nr = 1, nc = 1) {
    const sh = this;
    if (typeof r === 'string') { // A1 表示法，例如 'B5:E14'
      const p = r.match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/);
      const col = s => s.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
      const c1 = col(p[1]), r1 = Number(p[2]), c2 = p[3] ? col(p[3]) : c1, r2 = p[4] ? Number(p[4]) : r1;
      return sh.getRange(r1, c1, r2 - r1 + 1, c2 - c1 + 1);
    }
    const range = {
      getDisplayValues() { const out = []; for (let i = 0; i < nr; i++) { const row = sh.data[r - 1 + i] || []; const o = []; for (let j = 0; j < nc; j++) { const v = row[c - 1 + j]; o.push(v === undefined || v === null ? '' : String(v)); } out.push(o); } return out; },
      setValues(vals) { vals.forEach((row, i) => { while (sh.data.length < r + i) sh.data.push([]); row.forEach((v, j) => { let s = typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v; sh.data[r - 1 + i][c - 1 + j] = s; }); }); return range; },
      setNumberFormat() { return range; }, setFontWeight() { return range; }, setBackground() { return range; }, setFontColor() { return range; },
      setHorizontalAlignment() { return range; }, setFontFamily() { return range; }, setFontSize() { return range; }, setVerticalAlignment() { return range; },
      setBorder() { return range; }, setWrap() { return range; }, setWrapStrategy() { return range; },
      merge() { sh.merges = sh.merges || []; sh.merges.push([r, c, nr, nc]); return range; },
      copyTo(target) { sh.copies = (sh.copies || 0) + 1; return range; }
    };
    return range;
  }
  deleteRow(r) { this.data.splice(r - 1, 1); }
  deleteRows(r, n) { this.data.splice(r - 1, n); }
  appendRow(row) { this.data.push(row.slice()); return this; }
  clear() { this.data = []; }
  setFrozenRows() {} setColumnWidth() {} setRowHeights() {}
  insertRowsAfter(after, n) { this.maxRows += n; }
  getProtections() { return this._prot ? [1] : []; }
  protect() { this._prot = true; const p = { setDescription: () => p, setWarningOnly: () => p }; return p; }
}
class SS {
  constructor(id, name) { this.id = id; this.name = name; this.sheets = [new Sheet('工作表1')]; }
  getId() { return this.id; }
  getSheetByName(n) { return this.sheets.find(s => s.name === n) || null; }
  getSheets() { return this.sheets.slice(); }
  insertSheet(n, idx) { const s = new Sheet(n); if (idx === undefined) this.sheets.push(s); else this.sheets.splice(idx, 0, s); return s; }
  deleteSheet(s) { this.sheets = this.sheets.filter(x => x !== s); }
}
const store = {};
global.__store = store;
global.SpreadsheetApp = {
  openById: id => { if (!store[id]) store[id] = new SS(id, 'db'); return store[id]; },
  create: name => { const id = 'ss_' + crypto.randomUUID().slice(0, 8); store[id] = new SS(id, name); return store[id]; },
  flush() {}, ProtectionType: { SHEET: 'SHEET' }, WrapStrategy: { CLIP: 'CLIP' }, BorderStyle: { SOLID_MEDIUM: 'SOLID_MEDIUM' }
};
const files = {};
function mkFile(id) { return files[id] = files[id] || { id, editors: [], viewers: [], getId: () => id, moveTo() {}, setTrashed() {}, getEditors() { return this.editors.map(e => ({ getEmail: () => e })); }, getViewers() { return this.viewers.map(e => ({ getEmail: () => e })); }, addEditor(e) { this.editors.push(e); }, addViewer(e) { this.viewers.push(e); }, getSharingAccess: () => 'PRIVATE', getSharingPermission: () => 'NONE', setSharing() {}, makeCopy() { return mkFile('copy_' + crypto.randomUUID().slice(0, 6)); }, getBlob: () => mkBlob(Buffer.from('xlsx'), 'm.xlsx', 'x'), getName: () => 'f', getDateCreated: () => new Date() }; }
global.__files = files;
function mkFolder(name) { const subs = {}; return { name, getFoldersByName: n => { const has = !!subs[n]; return { hasNext: () => has, next: () => subs[n] }; }, createFolder: n => (subs[n] = mkFolder(n)), createFile: b => mkFile('file_' + crypto.randomUUID().slice(0, 6)), getFiles: () => ({ hasNext: () => false }) }; }
const root = mkFolder('root');
global.DriveApp = { getFolderById: () => root, getFileById: id => mkFile(id) };
const props = {};
global.PropertiesService = { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); } }) };
global.__props = props;
const cache = new Map();
global.CacheService = { getScriptCache: () => ({ get: k => (cache.has(k) ? cache.get(k) : null), put: (k, v) => cache.set(k, v), remove: k => cache.delete(k) }) };
global.LockService = { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) };
global.Session = { getEffectiveUser: () => ({ getEmail: () => 'owner@3dmove.com.tw' }) };
global.ScriptApp = { getOAuthToken: () => 'tok', getProjectTriggers: () => [], newTrigger: () => { const t = { timeBased: () => t, at: () => t, everyDays: () => t, atHour: () => t, inTimezone: () => t, create: () => t, onMonthDay: () => t, onWeekDay: () => t }; return t; }, WeekDay: { MONDAY: 1 }, deleteTrigger() {} };
global.MailApp = { sent: [], sendEmail(o) { this.sent.push(o); } };
global.ContentService = { MimeType: { JSON: 'json' }, createTextOutput: s => ({ content: s, setMimeType() { return this; } }) };
// Fake Google tokeninfo: token = 'tok:' + base64(json)
global.UrlFetchApp = { fetch: (url, opts) => {
  if (url.includes('tokeninfo')) {
    const t = opts.payload.id_token;
    const parts = t.split('.');
    if (parts.length !== 3) return { getResponseCode: () => 400, getContentText: () => '{}' };
    const info = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
    return { getResponseCode: () => 200, getContentText: () => JSON.stringify(info) };
  }
  // 假日資料來源：由測試設定 global.__holidayFeed = { 2028: [['20280103','0',''], ...] }
  const feed = global.__holidayFeed || {};
  if (url.includes('data.gov.tw/api')) {
    const dist = Object.keys(feed).map(y => ({ resourceDescription: (y - 1911) + '年中華民國政府行政機關辦公日曆表', resourceFormat: 'CSV', resourceDownloadUrl: 'https://www.dgpa.gov.tw/csv/' + y }));
    return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ success: true, result: { distribution: dist } }) };
  }
  if (url.includes('dgpa.gov.tw/csv/')) {
    const y = url.split('/').pop();
    const csv = '\uFEFF西元日期,星期,是否放假,備註\n' + feed[y].map(r => [r[0], '一', r[1], r[2]].join(',')).join('\n');
    return { getResponseCode: () => 200, getBlob: () => ({ getDataAsString: () => csv }) };
  }
  if (url.includes('jsdelivr')) return { getResponseCode: () => 404, getContentText: () => '' };
  return { getResponseCode: () => 200, getBlob: () => mkBlob(Buffer.from('PK-xlsx'), 'x', 'x') };
} };

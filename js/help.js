/**
 * help.js — 系統內「使用說明」Q&A
 *
 * - 帳號列「使用說明」按鈕開啟 #help-modal（登入頁不提供連結）
 * - 依權限分級顯示：一般同仁只看共通題；部門主管多看主管題；系統管理員看全部；兼任取聯集
 * - 錯誤訊息旁的「怎麼辦？」會開啟對應題目（MATCH 對照表），尚未登入只會對應「登入與連線」
 * - 內容全部是這支檔案裡的固定文字：先 esc() 轉義，再把 **粗體** 轉成 <b>
 *
 * 公司規定（填寫期限、加班、請假、聯絡窗口）集中在下方 COMPANY，要修改只改那裡。
 */
(function () {
  'use strict';

  // ====== 開放範圍 ======
  // true：內容內部審閱中，只有系統管理員看得到「使用說明」按鈕（2026-12-21 已開放給所有人）
  // 審閱完成要開放給所有同仁時，改成 false 即可
  const ADMIN_ONLY = false;

  // ====== 公司規定 ======
  // contact：系統管理員聯絡窗口（姓名／分機／Email）；留空則只寫「請聯絡系統管理員」
  const COMPANY = {
    contact: '',
    deadline: '工時應於**當週每週五下班前**填完。',
    overtime: '加班需**事先經主管核准**。系統只記錄時數，**不取代加班申請單**。',
    leave: '請假仍需**另走公司請假流程**，系統只記錄時數。'
  };
  const contactSuffix = COMPANY.contact ? '：' + COMPANY.contact : '。';

  // 分類：roles 為可看到此分類的角色；['*'] = 所有已登入者；'login' 分類未登入也看得到
  const GROUPS = [
    { id: 'login',  title: '登入與連線',   icon: 'fa-right-to-bracket', roles: ['*'], public: true },
    { id: 'rules',  title: '公司填寫規定', icon: 'fa-building',         roles: ['*'] },
    { id: 'log',    title: '填寫工時',     icon: 'fa-pen-to-square',    roles: ['*'] },
    { id: 'lock',   title: '鎖定與月結',   icon: 'fa-lock',             roles: ['*'] },
    { id: 'report', title: '報表下載',     icon: 'fa-file-excel',       roles: ['*'] },
    { id: 'mgr',    title: '部門主管',     icon: 'fa-eye',              roles: ['auditor', 'admin'] },
    { id: 'admin',  title: '系統管理員',   icon: 'fa-user-shield',      roles: ['admin'] },
    { id: 'multi',  title: '兼任多角色',   icon: 'fa-user-group',       roles: ['multi'] }
  ];

  // 答案格式：每個陣列元素一段；以「・」開頭的連續段落顯示為清單
  const QA = [
    // ---------- 登入與連線 ----------
    { g: 'login', q: '要用哪個帳號登入？出現「僅限公司帳號」或「帳號未登錄或已停用於名冊」怎麼辦？',
      a: ['只能用 **@3dmove.com.tw 公司 Google 帳號**登入，且必須已登錄在該年度人員名冊、狀態為「啟用」。私人 Gmail 會被擋下。',
          '確定是公司帳號仍無法登入，請聯絡系統管理員把您加入名冊' + contactSuffix] },
    { g: 'login', q: '為什麼我被自動登出了？',
      a: ['・閒置 **30 分鐘**會自動登出；第 28 分鐘頂端會出現黃色提醒，動一下滑鼠或按任意鍵即可繼續。',
          '・即使一直在操作，每次登入最長約 **6 小時**，之後需重新登入。',
          '・管理員停用您的帳號，或您切換到一個您不在名冊中的年度，系統也會立即登出。',
          '・登出前**尚未按「儲存」的內容不會保留**，重新登入後請再填一次。'] },
    { g: 'login', q: '出現「請求時間戳記無效，請確認電腦時間是否正確」？',
      a: ['電腦時鐘與標準時間差太多。請把電腦設為「自動設定時間」後，重新整理頁面再登入。'] },
    { g: 'login', q: '出現「偵測到重複送出的請求，已拒絕」？',
      a: ['通常是按鈕按了兩次，第一次其實已經成功。請按右上角「重新整理」確認資料是否已存進去，不要再重複送出。'] },
    { g: 'login', q: '畫面一直顯示「處理中…」，或出現「系統發生錯誤，請稍後再試」「無法連線到伺服器」？',
      a: ['後端是 Google 雲端服務，偶爾較慢或忙碌。請依序：',
          '・確認網路連線正常。',
          '・等 10～20 秒再試一次。',
          '・仍不行就重新整理頁面並重新登入。',
          '持續發生請截圖（含畫面上的時間）傳給系統管理員' + contactSuffix] },
    { g: 'login', q: '出現「請求簽章驗證失敗」「封包解密失敗」「回應解密失敗」？',
      a: ['連線的加密金鑰失效了，常見於電腦睡眠喚醒後，或同時開了兩個系統分頁。重新整理頁面並重新登入即可，已儲存的資料不會遺失。'] },
    { g: 'login', q: '出現「Google 登入元件載入失敗」，看不到登入按鈕？',
      a: ['可能是網路擋到 Google 服務，或瀏覽器外掛（廣告阻擋等）擋住了。請重新整理頁面，或改用 Chrome／Edge 的無痕視窗試試。'] },

    // ---------- 公司填寫規定 ----------
    { g: 'rules', q: '工時要在什麼時候之前填完？', a: [COMPANY.deadline] },
    { g: 'rules', q: '加班要怎麼申請？系統裡的加班時數就是申請嗎？', a: [COMPANY.overtime] },
    { g: 'rules', q: '請假在系統登記就好了嗎？', a: [COMPANY.leave] },
    { g: 'rules', q: '有問題要找誰？', a: ['系統操作問題、帳號、專案建立、解鎖或更正，請聯絡系統管理員' + contactSuffix] },

    // ---------- 填寫工時 ----------
    { g: 'log', q: '怎麼填一天的工時？',
      a: ['點左側月曆的日期 → 選「工時性質」→ 在「快速搜尋專案」輸入案名或代碼關鍵字 → 輸入時數與備註 → 按「**儲存工時紀錄**」。',
          '系統**沒有暫存功能**，按下儲存、看到「已登記」提示才算完成。'] },
    { g: 'log', q: '找不到我要的專案？',
      a: ['・「快速搜尋專案」不分執行案、備標案、其它工作，輸入關鍵字即可找到。',
          '・專案可能被系統管理員「停用」（暫停填報）或「封存」（已結案），這兩種都不會出現在選單。',
          '・新案子還沒建立：請系統管理員到「專案庫」新增。'] },
    { g: 'log', q: '時數有什麼限制？',
      a: ['每筆 **0.5～12 小時**，以 0.5 小時為單位；同一人同一天（正常上班、加班、請假合計）累計**不可超過 12 小時**，超過時系統會直接擋下、無法儲存。系統管理員代填也一樣。'] },
    { g: 'log', q: '請假、補休、加班怎麼填？',
      a: ['・請假／補休：工時性質選「請假 / 補休」，**不需選專案**，會自動歸類且不計入專案統計。**請假也要登記**，否則會收到未填提醒。',
          '・加班：工時性質選「加班時數」，再選專案。'] },
    { g: 'log', q: '一整週都做同一個案子，有快一點的方法嗎？',
      a: ['・「整週檢視」→「整週快速填報」：選一個專案，逐日輸入時數（空白或 0 的日子不登記），按「儲存整週」。',
          '・「複製前一日」：把選取日之前 14 天內最近一個有工時的日子，整天複製過來。',
          '・「複製上週到本週」：逐日複製上週的紀錄。'] },
    { g: 'log', q: '複製時出現「略過」是什麼意思？',
      a: ['有些紀錄沒有被複製，常見原因：目標日已鎖定或已月結、專案已停用或封存、複製後當天會超過 12 小時上限。被略過的請手動補填。'] },
    { g: 'log', q: '怎麼修改或刪除填錯的工時？',
      a: ['在「當日明細」找到該筆，按編輯或刪除。已審核鎖定、已月結、或專案已停用的紀錄不能自行修改，請找系統管理員。'] },
    { g: 'log', q: '月曆上的顏色代表什麼？',
      a: ['藍色＝目前選的日期；綠點＝有工時；橘點＝當天有鎖定的工時；紅色＝例假日或國定假日；紫色＝補班日。',
          '假日依人事行政總處辦公日曆，颱風假、公司特休日由系統管理員另外設定。「停班停課・僅下午」仍算工作日。'] },
    { g: 'log', q: '別人改過的資料我看不到？',
      a: ['畫面不會即時更新，請按右上角「**重新整理**」載入最新資料。離開分頁超過 5 分鐘再切回來時，系統也會自動重新載入。'] },
    { g: 'log', q: '跨年後要補填去年 12 月的工時？',
      a: ['每一年度是獨立的資料庫。請先用頂端「年度」選單切回去年，再填寫。'] },
    { g: 'log', q: '收到「提醒您於今天下班前完成本週工時填寫」的信？',
      a: ['依規定工時應於當週週五下班前填完，所以**每週五上午 9 點**，系統會檢查過去 7 天（上週五～本週四）的**工作日**（不含假日，含補班日）是否整天都沒有登記，有的話寄信列出日期。補填後即可忽略此信，也別忘了填當天週五的工時。',
          '請假的日子也請登記為「請假 / 補休」，以免被提醒。'] },
    { g: 'log', q: '可以幫同事填工時嗎？',
      a: ['不行。只有系統管理員可以代填或修改他人工時。'] },

    // ---------- 鎖定與月結 ----------
    { g: 'lock', q: '「已審核鎖定」「待審核」是什麼？為什麼整天都不能再改？',
      a: ['系統管理員確認過的工時會被「**鎖定**」。只要某天有任何一筆被鎖定，該天就不能再新增、修改或刪除。',
          '需要更正請聯絡系統管理員解鎖，或由管理員直接修改（系統會留下修改前後的紀錄）。'] },
    { g: 'lock', q: '出現「已完成月結，須由系統管理員取消月結後才能異動」？',
      a: ['該月份已結算，整月都無法異動。若確實需要更正，請聯絡系統管理員' + contactSuffix] },
    { g: 'lock', q: '出現「專案已由系統管理員停用，暫停填報工時」？',
      a: ['該執行案暫停填報，已填的工時也不能修改。若需要繼續填報或更正，請系統管理員先將專案「啟用」。'] },

    // ---------- 報表下載 ----------
    { g: 'report', q: '怎麼下載我自己的工時報表？',
      a: ['「工時填報」頁上方「下載我的工時報表（Excel）」，選起訖月份後按「下載」。'] },
    { g: 'report', q: '出現「報表下載次數已達上限」？',
      a: ['一般同仁與部門主管每 **3 小時最多下載 3 次**（從第一次下載開始計算，失敗的不算），訊息會告訴您幾點後可再下載。系統管理員不受此限制。'] },
    { g: 'report', q: '出現「此期間沒有任何工時紀錄可匯出」？',
      a: ['所選月份區間內沒有登記工時，請確認月份或頂端的年度是否選錯。'] },

    // ---------- 部門主管 ----------
    { g: 'mgr', q: '我多了一個「工時統計」分頁，可以做什麼？',
      a: ['可**唯讀**檢閱您**管轄部門**同仁的工時統計、圖表與流水帳，並依部門、人員、專案、月份、審核狀態篩選。不能修改、鎖定或代填。'] },
    { g: 'mgr', q: '為什麼看不到某位同仁？',
      a: ['他不在您的管轄部門，或他的「所屬部門」設定不正確。請系統管理員到「人員與部門」調整。'] },
    { g: 'mgr', q: '可以匯出部屬的報表嗎？',
      a: ['不行，部門主管只能下載本人報表。需要部門報表請向系統管理員申請。'] },
    { g: 'mgr', q: '審核鎖定是誰做的？',
      a: ['由系統管理員執行。部門主管負責檢閱，發現問題請通知同仁更正，或告知系統管理員。'] },

    // ---------- 系統管理員 ----------
    { g: 'admin', q: '什麼時候會跳出「請再次驗證 Google 身分」？',
      a: ['高權限操作前需要再確認一次身分：批次解鎖（2 筆以上）、結算此月、取消月結、新增／編輯／停用同仁、建立下一年度。',
          '驗證 **5 分鐘內有效且只能用一次**；按「取消操作」則該操作不會執行。'] },
    { g: 'admin', q: '鎖定、解鎖怎麼做？',
      a: ['在「統計與審核」先用篩選條件圈出範圍，再按「批次確認鎖定」或「批次解鎖」；也可在人員匯總表依人操作、在流水帳逐筆操作。已月結的月份不受批次操作影響。'] },
    { g: 'admin', q: '月結和取消月結？',
      a: ['「結算此月」會鎖定整月所有工時，並產出 Excel 結算報表歸檔到 Google Drive。',
          '「取消月結」後工時**仍維持鎖定**，要更正需再個別解鎖。月結報表可隨時用「下載月結報表」取得。'] },
    { g: 'admin', q: '專案的「停用」「封存」「刪除」差在哪？',
      a: ['・停用：只適用執行案，暫停所有人填報，既有工時也不能異動；可再啟用。',
          '・封存：不再出現在填報選單，保留歷史統計；可恢復。',
          '・刪除：只有沒有工時的專案能真正刪除；有工時的會自動改為封存。'] },
    { g: 'admin', q: '同仁離職怎麼處理？',
      a: ['有工時紀錄的同仁只能「停用」（保留歷史報表），沒有紀錄的才能移除。不能停用自己，系統也必須保留至少一位啟用中的系統管理員。停用後對方會立即被登出。'] },
    { g: 'admin', q: '部門可以刪除嗎？',
      a: ['仍有同仁屬於或被管轄的部門不能刪除，請改「停用」：既有同仁不受影響，但之後新增或編輯同仁時不能再選這個部門。'] },
    { g: 'admin', q: '國定假日與颱風假怎麼設定？',
      a: ['「稽核與系統」→「從政府資料匯入」會先預覽再寫入，手動設定（颱風假、公司特休日）不會被覆蓋。若顯示查不到該年資料，代表政府尚未發布。'] },
    { g: 'admin', q: '有哪些報表可以匯出？',
      a: ['個人報表、專案報表、全體人員或全部專案批次 ZIP、月結報表。全部會同步歸檔到 Google Drive，管理員下載不限次數。'] },
    { g: 'admin', q: '稽核「雜湊鏈驗證失敗」或收到資安警示信是什麼意思？',
      a: ['表示有人直接在 Google Sheet 修改、刪除或插入了稽核紀錄。請檢查試算表的版本記錄找出異動者並保留證據。系統每天凌晨自動驗證一次，也可按「立即驗證」。'] },
    { g: 'admin', q: '下一年度要怎麼準備？',
      a: ['每年 12 月 1 日系統自動建立隔年度資料庫，帶入啟用中的同仁、進行中與停用的專案、政府公告假日；也可在「年度管理」手動建立。跨年後系統會立即做一份年終備份並永久保留。'] },

    // ---------- 兼任 ----------
    { g: 'multi', q: '我兼任多個角色，看到的功能是哪些？',
      a: ['權限取**聯集**，頂端角色標籤會顯示例如「系統管理員＋部門主管」。只要有系統管理員身分就擁有全部功能，報表下載也不受次數限制。'] }
  ];

  // 錯誤訊息 → 對應題目（題目開頭文字：符合的錯誤訊息）
  const MATCH = [
    ['要用哪個帳號登入', /僅限.*公司帳號|未登錄或已停用|帳號已被停用|已從人員名冊移除/],
    ['為什麼我被自動登出', /閒置超過|登入逾時|登入已逾時|尚未登入/],
    ['出現「請求時間戳記無效', /時間戳記/],
    ['出現「偵測到重複送出', /重複送出/],
    ['出現「請求簽章驗證失敗', /簽章驗證失敗|解密失敗/],
    ['畫面一直顯示「處理中', /系統發生錯誤|無法連線到伺服器|伺服器回應|轉檔失敗/],
    ['出現「Google 登入元件', /登入元件載入失敗/],
    ['出現「已完成月結', /月結/],
    ['出現「專案已由系統管理員停用', /已由系統管理員停用|已停用，工時不可異動/],
    ['「已審核鎖定」「待審核」', /鎖定/],
    ['找不到我要的專案', /找不到所選專案|已封存，無法再登記|請先選擇專案|請選擇專案/],
    ['時數有什麼限制', /工時須介於|小時上限|超過單日/],
    ['一整週都做同一個案子', /前 14 天內沒有可複製/],
    ['可以幫同事填工時嗎', /僅能填報或異動本人|僅能操作本人/],
    ['出現「報表下載次數已達上限', /下載次數已達上限/],
    ['出現「此期間沒有任何工時紀錄', /沒有任何工時紀錄可匯出/],
    ['什麼時候會跳出「請再次驗證', /重新驗證|再驗證一次|驗證已使用過/],
    ['同仁離職怎麼處理', /至少一位啟用中的系統管理員|只能「停用」以保留|不能停用或移除自己/],
    ['部門可以刪除嗎', /位同仁屬於或管轄此部門/],
    ['國定假日與颱風假怎麼設定', /辦公日曆表/]
  ];
  MATCH.forEach(([start, re]) => {
    const it = QA.find(x => x.q.startsWith(start));
    if (!it) throw new Error('help MATCH: 找不到題目「' + start + '」');
    it.m = re;
  });

  /**
   * 找出錯誤訊息對應、且此角色看得到的題目；找不到回傳 null
   * @param {string} message
   * @param {string[]|null} roles
   */
  function match(message, roles) {
    if (!message || !canOpen(roles)) return null;
    const ids = visible(roles, '').map(x => x.group.id);
    return MATCH.map(([start]) => QA.find(x => x.q.startsWith(start)))
      .find(it => ids.includes(it.g) && it.m.test(message)) || null;
  }

  /**
   * 依角色與關鍵字篩選（純函式，可在 Node 測試）
   * @param {string[]|null} roles 已登入者的角色；null = 尚未登入
   * @param {string} query 關鍵字（空白分隔，全部符合才顯示）
   * @returns {{group:object, items:object[]}[]}
   */
  function visible(roles, query) {
    const r = roles || [];
    const groups = GROUPS.filter(g => {
      if (!roles) return !!g.public;
      if (g.roles.includes('*')) return true;
      if (g.roles.includes('multi')) return r.length > 1;
      return g.roles.some(x => r.includes(x));
    });
    const kws = String(query || '').toLowerCase().split(/[\s\u3000]+/).filter(Boolean);
    const hit = (it) => { const t = (it.q + ' ' + it.a.join(' ')).toLowerCase(); return kws.every(k => t.includes(k)); };
    return groups.map(group => ({ group, items: QA.filter(it => it.g === group.id && hit(it)) }))
      .filter(x => x.items.length);
  }

  /** 目前開放範圍下，此角色能否開啟使用說明（null = 尚未登入） */
  function canOpen(roles) {
    if (!ADMIN_ONLY) return true;
    return !!roles && roles.includes('admin');
  }

  // ---------- 畫面 ----------
  const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const fmt = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/【待補：[^】]*】/g, m => `<span class="help-todo">${m}</span>`);

  function answerHtml(paras) {
    let html = '', list = [];
    const flush = () => { if (list.length) { html += '<ul class="help-list">' + list.map(x => `<li>${fmt(x)}</li>`).join('') + '</ul>'; list = []; } };
    paras.forEach(p => { if (p.startsWith('・')) list.push(p.slice(1)); else { flush(); html += `<p>${fmt(p)}</p>`; } });
    flush();
    return html;
  }

  function currentRoles() {
    const app = window.App;
    return app && app.state && app.state.user ? app.roles() : null;
  }

  function render() {
    const $ = (id) => document.getElementById(id);
    const roles = currentRoles();
    const q = $('help-search').value;
    const data = visible(roles, q);
    $('help-scope').textContent = roles
      ? '依您的角色（' + roles.map(r => (window.App.ROLE_LABEL || {})[r] || r).join('＋') + '）顯示相關問題'
      : '尚未登入：僅顯示登入相關問題，登入後可看到完整說明';
    $('help-body').innerHTML = data.length ? data.map(({ group, items }) =>
      `<section class="space-y-2"><h4 class="help-group"><i class="fa-solid ${group.icon} mr-1.5"></i>${esc(group.title)}</h4>` +
      items.map(it => `<details class="help-item" data-qi="${QA.indexOf(it)}"${q ? ' open' : ''}><summary>${fmt(it.q)}</summary><div class="help-answer">${answerHtml(it.a)}</div></details>`).join('') +
      '</section>').join('')
      : '<p class="text-xs text-slate-500 text-center py-8">找不到符合的問題，請換個關鍵字，或直接聯絡系統管理員。</p>';
  }

  /** 開啟使用說明；傳入題目時直接展開並捲動到該題 */
  function open(focus) {
    const $ = (id) => document.getElementById(id);
    if (!canOpen(currentRoles())) return;
    if (focus && !focus.q) focus = null; // data-action 呼叫時傳入的是按鈕元素
    $('help-search').value = '';
    $('help-contact').textContent = contactSuffix;
    render();
    $('help-modal').classList.remove('hidden');
    $('help-body').scrollTop = 0;
    if (focus) {
      const el = $('help-body').querySelector(`details[data-qi="${QA.indexOf(focus)}"]`);
      if (el) { el.open = true; el.classList.add('help-focus'); el.scrollIntoView({ block: 'start' }); }
    }
  }

  /** 錯誤訊息旁的「怎麼辦？」：回傳要放在訊息旁的動作，沒有對應題目回傳 null */
  function actionFor(message) {
    const it = match(message, currentRoles());
    return it ? { label: '怎麼辦？', run: () => open(it) } : null;
  }

  if (typeof document !== 'undefined') {
    if (window.App) { window.App.actions['help-open'] = open; window.App.actions['login-error-help'] = () => window.Auth.runLoginErrorAction(); }
    if (ADMIN_ONLY) {
      // 帳號列按鈕交給 app.js 的 .admin-only 機制（登入後依角色顯示）
      const btn = document.getElementById('help-btn');
      if (btn) btn.classList.add('admin-only', 'hidden');
    }
    document.addEventListener('input', (e) => { if (e.target && e.target.id === 'help-search') render(); });
    document.addEventListener('keydown', (e) => {
      const m = document.getElementById('help-modal');
      if (e.key === 'Escape' && m && !m.classList.contains('hidden')) m.classList.add('hidden');
    });
  }

  window.Help = { open, visible, canOpen, match, actionFor, ADMIN_ONLY, GROUPS, QA, COMPANY, MATCH };
})();

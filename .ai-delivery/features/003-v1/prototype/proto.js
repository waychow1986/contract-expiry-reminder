/* 合同列表页原型脚本：数据写死，不连后端，“今天”固定为 2026-12-08。
   搜索、状态筛选、分页（每页 20 条）、排序、标记/撤销已处理、删除都按现有 public/contracts.js 的做法模拟。
   与现状的区别只有一处：合同总数“共 n 份”显示在标题“合同列表”旁（#hcount），筛选栏右侧不再显示（意图范围第 1–3 项）。
   加 ?legacy=1 可切换到改前（现状）的显示，用于对照。 */
'use strict';
(function () {
  var TODAY = '2026-12-08';
  var PAGE_SIZE = 20;
  var STATUS_TEXT = { not_due: '未到提醒期', due_soon: '快到期', overdue: '已过期', handled: '已处理' };

  var SCENARIOS = [
    { s: 'default', t: '默认（47 份，3 页）' },
    { s: 'filter', t: '已有筛选（关键字+状态）' },
    { s: 'action', t: '标记/删除后刷新' },
    { s: 'nomatch', t: '没有符合条件的' },
    { s: 'empty', t: '还没有任何合同' },
    { s: 'many', t: '数据很多（236 份）' },
    { s: 'loading', t: '加载中' },
    { s: 'error', t: '加载失败' },
  ];
  var NOTES = {
    default: '共 47 份合同分 3 页。翻页时标题旁一直是“共 47 份”（AC1、AC2）。试试输入关键字、选状态、点“重置”（AC3）。',
    filter: '已带关键字“华茂”和状态“已过期”打开，标题旁是两者同时符合的合同数；点“重置”恢复为“共 47 份”（AC3）。',
    action: '状态筛选为“快到期”。点某行“标记已处理”并确认，该合同不再符合筛选，列表刷新后标题旁的数减 1；点“删除”同理（AC5）。',
    nomatch: '关键字没有匹配：标题旁显示“共 0 份”，列表处显示“没有符合条件的合同”；点“清除筛选”恢复（AC4、AC3）。',
    empty: '系统里还没有任何合同：标题旁显示“共 0 份”（AC1、AC4），列表处是原有的“还没有登记任何合同”。',
    many: '共 236 份合同、12 页，标题旁是所有页的合计，不是当前页的 20 条（AC2）。',
    loading: '首次加载、还没拿到数据时：标题旁先不显示数字（意图假设 3：按惯例交实现，原型画出的是推荐的样子）。',
    error: '加载失败时：标题旁不显示数字，列表处显示原有的“加载失败，请稍后重试”；点“重新加载”后数字出现（意图假设 3）。',
  };

  var qs = new URLSearchParams(location.search);
  var sc = qs.get('s') || 'default';
  if (!NOTES[sc]) sc = 'default';
  var legacy = qs.get('legacy') === '1';

  function $(id) { return document.getElementById(id); }

  /* —— 小工具（同 public/common.js） —— */
  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === undefined || v === null || v === false) return;
        if (k === 'text') e.textContent = v;
        else if (k === 'class') e.className = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? '' : v);
      });
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      e.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return e;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function addDays(date, n) { return new Date(Date.parse(date + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10); }
  function diffDays(a, b) { return Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000); }
  function computeStatus(c) {
    var start = addDays(c.dueDate, -c.remindDays);
    if (c.handled) return { status: 'handled', text: '已处理' };
    if (TODAY < start) return { status: 'not_due', text: '未到提醒期' };
    if (TODAY > c.dueDate) return { status: 'overdue', text: '已过期（已过 ' + diffDays(TODAY, c.dueDate) + ' 天）' };
    return { status: 'due_soon', text: '快到期（还剩 ' + diffDays(c.dueDate, TODAY) + ' 天）' };
  }
  var toastTimer = null;
  function toast(t) {
    $('toast').textContent = t;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { $('toast').textContent = ''; }, 2600);
  }

  /* —— 写死的合同数据 —— */
  var NAMES = ['办公楼租赁合同', '物业服务合同', '服务器托管合同', '保洁外包合同', '软件许可续费合同', '员工体检服务协议', '车辆租赁合同',
    '打印设备维保合同', '网络专线服务合同', '食堂承包协议', '安保服务合同', '财务审计业务约定书', '法律顾问服务合同', '绿化养护合同',
    '电梯维保合同', '仓储租赁合同', '云服务采购合同', '快递月结协议', '办公家具采购合同', '培训服务协议'];
  var PARTIES = ['上海华茂置业有限公司', '北京云杉数据科技有限公司', '杭州清越物业管理有限公司', '深圳鼎信网络服务有限公司', '苏州恒安保安服务有限公司',
    '广州华茂物业服务有限公司', '南京明德会计师事务所', '成都锦程汽车租赁有限公司', '武汉百川信息技术有限公司', '上海立达律师事务所'];
  var OWNERS = ['王敏', '李强', '张丽', '陈晨', '刘洋', '赵磊', '周婷', '吴昊'];
  var REMIND = [7, 15, 30, 30, 60];

  function make(n) {
    var list = [];
    for (var i = 0; i < n; i++) {
      // 到期日期分布在今天前 40 天到之后约 400 天，前面多放一些快到期/已过期的
      var off = i < 18 ? -40 + i * 5 : 10 + Math.floor((i - 18) * (n > 100 ? 1.7 : 9.3));
      var c = {
        id: 1001 + i,
        name: NAMES[(i * 7) % NAMES.length] + (i >= NAMES.length ? '（' + (2025 + (i % 3)) + ' 年度）' : ''),
        counterparty: PARTIES[(i * 3) % PARTIES.length],
        owner: OWNERS[(i * 5) % OWNERS.length],
        dueDate: addDays(TODAY, off),
        remindDays: REMIND[i % REMIND.length],
        handled: i % 6 === 1,
      };
      list.push(c);
    }
    return list;
  }

  var all = sc === 'empty' ? [] : make(sc === 'many' ? 236 : 47);
  var state = { q: '', status: '', page: 1 };
  if (sc === 'filter') state = { q: '华茂', status: 'overdue', page: 1 };
  if (sc === 'action') state.status = 'due_soon';
  if (sc === 'nomatch') state.q = '不存在的合同';
  var failOnce = sc === 'error';
  var seq = 0;
  var debounce = null;
  var kw = $('kw');
  var st = $('st');
  kw.value = state.q;
  st.value = state.status;

  /* —— 模拟接口 GET /api/contracts：返回 {items, total, page, pageSize}，total 为当前关键字与状态下的总数 —— */
  function query() {
    var q = state.q.trim().toLowerCase();
    var rows = all.map(function (c) { var s = computeStatus(c); return Object.assign({}, c, { status: s.status, statusText: s.text }); })
      .filter(function (c) {
        if (state.status && c.status !== state.status) return false;
        if (!q) return true;
        return (c.name + '\n' + c.counterparty + '\n' + c.owner).toLowerCase().indexOf(q) >= 0;
      })
      .sort(function (a, b) { return a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.id - b.id; });
    var start = (state.page - 1) * PAGE_SIZE;
    return { items: rows.slice(start, start + PAGE_SIZE), total: rows.length, page: state.page, pageSize: PAGE_SIZE };
  }

  /* —— 本次改动：总数写在标题旁；改前（legacy）写在筛选栏右侧 —— */
  function showCount(total) {
    var text = total === null ? '' : '共 ' + total + ' 份';
    if (legacy) { $('count').textContent = text; $('hcount').textContent = ''; }
    else { $('hcount').textContent = text; $('count').textContent = ''; }
  }

  function load() {
    var my = ++seq;
    if (sc === 'loading') return new Promise(function () {});
    return new Promise(function (resolve) {
      setTimeout(function () {
        if (my !== seq) return resolve();
        if (failOnce) {
          failOnce = false;
          showCount(null);
          clear($('table')).appendChild(el('div', { class: 'empty', role: 'alert' }, [
            el('div', { class: 'big', text: '⚠️' }),
            el('div', { text: '加载失败，请稍后重试' }),
            el('div', { class: 'act' }, [el('button', { class: 'btn', type: 'button', text: '重新加载', onclick: load })]),
          ]));
          return resolve();
        }
        render(query());
        resolve();
      }, 250);
    });
  }

  function resetFilters() {
    kw.value = '';
    st.value = '';
    state = { q: '', status: '', page: 1 };
    load();
    kw.focus();
  }

  function render(r) {
    var box = clear($('table'));
    var filtered = state.q.trim() !== '' || state.status !== '';
    showCount(r.total);
    if (r.total === 0 && !filtered) {
      box.appendChild(el('div', { class: 'empty' }, [
        el('div', { class: 'big', 'aria-hidden': 'true', text: '📄' }),
        el('div', { text: '还没有登记任何合同' }),
        el('div', { class: 'act' }, [el('a', { class: 'btn primary', href: '#', 'data-proto-out': '登记合同页', text: '登记第一份合同' })]),
      ]));
      return;
    }
    if (r.total === 0) {
      box.appendChild(el('div', { class: 'empty' }, [
        el('div', { class: 'big', 'aria-hidden': 'true', text: '🔍' }),
        el('div', { text: '没有符合条件的合同' }),
        el('div', { class: 'sub' }, ['换个关键字或状态试试，或 ', el('button', { class: 'link', type: 'button', text: '清除筛选', onclick: resetFilters })]),
      ]));
      return;
    }
    var pages = Math.max(1, Math.ceil(r.total / r.pageSize));
    if (r.items.length === 0 && state.page > 1) { state.page = pages; load(); return; }
    var rows = r.items.map(function (c) {
      var canMark = c.status === 'due_soon' || c.status === 'overdue';
      return el('tr', null, [
        el('td', { class: 'name-cell', 'data-label': '合同名称' }, [el('a', { href: '#', 'data-proto-out': '合同详情页', text: c.name })]),
        el('td', { 'data-label': '对方单位', text: c.counterparty }),
        el('td', { class: 'nowrap', 'data-label': '负责人', text: c.owner }),
        el('td', { class: 'nowrap', 'data-label': '到期日期', text: c.dueDate }),
        el('td', { class: 'nowrap', 'data-label': '提前提醒', text: c.remindDays + ' 天' }),
        el('td', { 'data-label': '状态' }, [el('span', { class: 'tag ' + c.status, text: c.statusText })]),
        el('td', { class: 'nowrap actions', 'data-label': '操作' }, [
          el('a', { class: 'link', href: '#', 'data-proto-out': '合同详情页', text: '查看' }),
          el('a', { class: 'link', href: '#', 'data-proto-out': '修改合同页', text: '修改' }),
          canMark ? el('button', { class: 'link', type: 'button', text: '标记已处理', onclick: function () { mark(c); } }) : null,
          c.status === 'handled' ? el('button', { class: 'link', type: 'button', text: '撤销已处理', onclick: function () { undo(c); } }) : null,
          el('button', { class: 'link danger', type: 'button', text: '删除', onclick: function () { del(c); } }),
        ]),
      ]);
    });
    var head = el('tr', null, [
      el('th', { scope: 'col', text: '合同名称' }), el('th', { scope: 'col', text: '对方单位' }), el('th', { scope: 'col', text: '负责人' }),
      el('th', { scope: 'col', 'aria-sort': 'ascending', title: '按到期日期从近到远排列', text: '到期日期 ↑' }),
      el('th', { scope: 'col', text: '提前提醒' }), el('th', { scope: 'col', text: '状态' }), el('th', { scope: 'col', text: '操作' }),
    ]);
    var btns = [el('button', { class: 'p', type: 'button', 'aria-label': '上一页', text: '‹', disabled: state.page <= 1, onclick: function () { go(state.page - 1); } })];
    for (var i = 1; i <= pages; i++) {
      (function (n) {
        btns.push(el('button', { class: 'p' + (n === state.page ? ' on' : ''), type: 'button', 'aria-label': '第 ' + n + ' 页',
          'aria-current': n === state.page ? 'page' : null, text: String(n), onclick: function () { go(n); } }));
      })(i);
    }
    btns.push(el('button', { class: 'p', type: 'button', 'aria-label': '下一页', text: '›', disabled: state.page >= pages, onclick: function () { go(state.page + 1); } }));
    box.append(
      el('div', { class: 'table-wrap' }, [el('table', { class: 'resp', 'aria-label': '合同列表' }, [el('thead', null, [head]), el('tbody', null, rows)])]),
      el('div', { class: 'pager' }, [
        el('span', { text: '每页 20 条 · 第 ' + state.page + '/' + pages + ' 页' }),
        el('nav', { class: 'pages', 'aria-label': '分页' }, btns),
      ]),
    );
  }

  function go(n) { state.page = n; load().then(function () { window.scrollTo(0, 0); }); }

  /* —— 确认框（文字同现有 public/common.js） —— */
  function confirmBox(o) {
    return new Promise(function (resolve) {
      var mask = $('mask');
      var cancel = el('button', { class: 'btn', type: 'button', text: '取消' });
      var ok = el('button', { class: 'btn ' + (o.danger ? 'danger solid' : 'primary'), type: 'button', text: o.okText });
      clear(mask).appendChild(el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dlgTitle' }, [
        el('h3', { id: 'dlgTitle', text: o.title }), el('div', null, o.body), el('div', { class: 'ft' }, [cancel, ok]),
      ]));
      mask.hidden = false;
      function close(v) { mask.hidden = true; clear(mask); document.removeEventListener('keydown', onKey, true); resolve(v); }
      function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); close(false); } }
      cancel.onclick = function () { close(false); };
      ok.onclick = function () { close(true); };
      mask.onclick = function (e) { if (e.target === mask) close(false); };
      document.addEventListener('keydown', onKey, true);
      ok.focus();
    });
  }
  function find(id) { for (var i = 0; i < all.length; i++) if (all[i].id === id) return i; return -1; }
  function mark(c) {
    confirmBox({ title: '标记为已处理', okText: '标记已处理', body: [
      el('div', { text: '确认「' + c.name + '」已处理？' }),
      el('div', { class: 'note', text: '到期日期 ' + c.dueDate + ' 不变时，之后各天不再提醒。合同续签后请修改到期日期，会按新日期重新提醒。' }),
    ] }).then(function (ok) { if (ok) { all[find(c.id)].handled = true; toast('已标记为已处理'); load(); } });
  }
  function undo(c) {
    confirmBox({ title: '撤销已处理', okText: '撤销', body: [el('div', { text: '撤销后「' + c.name + '」按当前到期日期 ' + c.dueDate + ' 恢复提醒。' })] })
      .then(function (ok) { if (ok) { all[find(c.id)].handled = false; toast('已撤销“已处理”，按当前到期日期恢复提醒'); load(); } });
  }
  function del(c) {
    confirmBox({ title: '删除合同', okText: '删除', danger: true, body: [
      el('div', { text: '确定删除「' + c.name + '」（' + c.counterparty + '）？' }),
      el('div', { class: 'note', text: '删除后不再出现在合同列表和之后的提醒清单中，且不可恢复。' }),
    ] }).then(function (ok) { if (ok) { all.splice(find(c.id), 1); toast('已删除'); load(); } });
  }

  /* —— 筛选事件（同现状：关键字输入 300ms 后查询，状态切换立即查询，均回到第 1 页） —— */
  kw.addEventListener('input', function () {
    clearTimeout(debounce);
    debounce = setTimeout(function () { state.q = kw.value; state.page = 1; load(); }, 300);
  });
  st.addEventListener('change', function () { state.status = st.value; state.page = 1; load(); });
  $('reset').addEventListener('click', resetFilters);
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-proto-out]');
    if (!a) return;
    e.preventDefault();
    toast('原型：' + a.getAttribute('data-proto-out') + '本次不改动，未做进原型');
  });

  /* —— 原型场景条 —— */
  SCENARIOS.forEach(function (x) {
    $('scenarios').appendChild(el('a', { class: 'sc' + (x.s === sc ? ' on' : ''), href: 'contracts.html?s=' + x.s + (legacy ? '&legacy=1' : ''), text: x.t }));
  });
  $('compare').append(
    el('a', { class: 'sc' + (legacy ? '' : ' on'), href: 'contracts.html?s=' + sc, text: '改后（本次）' }),
    el('a', { class: 'sc' + (legacy ? ' on' : ''), href: 'contracts.html?s=' + sc + '&legacy=1', text: '改前（现状）' }),
  );
  $('protoNote').textContent = (legacy
    ? '正在看改前（现状）：总数“共 n 份”在筛选栏最右侧，标题旁没有。'
    : '改后：总数“共 n 份”在标题“合同列表”旁（橙色虚线框只为原型中标出改动位置，不属于产品界面），筛选栏右侧不再显示。') +
    ' ' + NOTES[sc] + ' 数据写死、不连后端，“今天”固定为 2026-12-08。';
  if (legacy) $('count').classList.add('proto-legacy-count'); else $('hcount').classList.add('proto-mark');

  load();
})();

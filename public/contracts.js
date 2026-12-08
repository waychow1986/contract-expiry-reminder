/* 合同列表（FR-014～FR-017、LF-006、LF-007、LF-010；003-v1 FR-001～FR-007：标题旁的合同总数） */
'use strict';
(function () {
  var el = App.el;
  var kw = document.getElementById('kw');
  var st = document.getElementById('st');
  var state = { q: App.param('q') || '', status: App.param('status') || '', page: Number(App.param('page')) || 1 };
  var seq = 0;
  var debounce = null;

  App.chrome('contracts');
  kw.value = state.q;
  st.value = state.status;
  if (App.param('saved')) App.toast('合同已保存');
  if (App.param('deleted')) App.toast('已删除');
  if (App.param('gone')) App.toast('该合同已不存在');

  function syncUrl() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.status) p.set('status', state.status);
    if (state.page > 1) p.set('page', String(state.page));
    var qs = p.toString();
    history.replaceState(null, '', '/contracts.html' + (qs ? '?' + qs : ''));
  }

  function load() {
    var my = ++seq;
    var p = new URLSearchParams();
    if (state.q.trim()) p.set('q', state.q.trim());
    if (state.status) p.set('status', state.status);
    p.set('page', String(state.page));
    syncUrl();
    return App.api('GET', '/api/contracts?' + p.toString()).then(
      function (r) { if (my === seq) render(r); },
      function () {
        if (my !== seq) return;
        // 加载失败时不保留旧的总数，免得被当作当前筛选条件下的结果（003-v1 spec“错误与恢复行为”）
        document.getElementById('count').textContent = '';
        App.errorState(document.getElementById('table'), load);
      },
    );
  }

  function resetFilters() {
    kw.value = '';
    st.value = '';
    state = { q: '', status: '', page: 1 };
    load();
    kw.focus();
  }

  function render(r) {
    var box = App.clear(document.getElementById('table'));
    var filtered = state.q.trim() !== '' || state.status !== '';
    document.getElementById('count').textContent = '共 ' + r.total + ' 份';
    if (r.total === 0 && !filtered) {
      box.appendChild(el('div', { class: 'empty' }, [
        el('div', { class: 'big', 'aria-hidden': 'true', text: '📄' }),
        el('div', { text: '还没有登记任何合同' }),
        el('div', { class: 'act' }, [el('a', { class: 'btn primary', href: '/contract-form.html', text: '登记第一份合同' })]),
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
    if (r.items.length === 0 && state.page > 1) {
      state.page = pages;
      load();
      return;
    }
    var rows = r.items.map(function (c) {
      var canMark = c.status === 'due_soon' || c.status === 'overdue';
      return el('tr', { dataset: { contractId: String(c.id) } }, [
        el('td', { class: 'name-cell', 'data-label': '合同名称' }, [el('a', { href: '/contract-detail.html?id=' + c.id, text: c.name })]),
        el('td', { 'data-label': '对方单位', text: c.counterparty }),
        el('td', { class: 'nowrap', 'data-label': '负责人', text: c.owner }),
        el('td', { class: 'nowrap', 'data-label': '到期日期', text: c.dueDate }),
        el('td', { class: 'nowrap', 'data-label': '提前提醒', text: c.remindDays + ' 天' }),
        el('td', { 'data-label': '状态' }, [App.tag(c.status, c.statusText)]),
        el('td', { class: 'nowrap actions', 'data-label': '操作' }, [
          el('a', { class: 'link', href: '/contract-detail.html?id=' + c.id, text: '查看' }),
          el('a', { class: 'link', href: '/contract-form.html?id=' + c.id, text: '修改' }),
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
    var pageBtns = [];
    pageBtns.push(el('button', { class: 'p', type: 'button', 'aria-label': '上一页', text: '‹', disabled: state.page <= 1, onclick: function () { go(state.page - 1); } }));
    for (var i = 1; i <= pages; i++) {
      (function (n) {
        pageBtns.push(el('button', {
          class: 'p' + (n === state.page ? ' on' : ''), type: 'button', 'aria-label': '第 ' + n + ' 页',
          'aria-current': n === state.page ? 'page' : null, text: String(n), onclick: function () { go(n); },
        }));
      })(i);
    }
    pageBtns.push(el('button', { class: 'p', type: 'button', 'aria-label': '下一页', text: '›', disabled: state.page >= pages, onclick: function () { go(state.page + 1); } }));
    box.append(
      el('div', { class: 'table-wrap' }, [el('table', { class: 'resp', 'aria-label': '合同列表' }, [el('thead', null, [head]), el('tbody', null, rows)])]),
      el('div', { class: 'pager' }, [
        el('span', { text: '每页 20 条 · 第 ' + state.page + '/' + pages + ' 页' }),
        el('nav', { class: 'pages', 'aria-label': '分页' }, pageBtns),
      ]),
    );
  }

  function go(n) {
    state.page = n;
    load().then(function () { window.scrollTo(0, 0); });
  }

  function after(promise, okText) {
    return promise.then(
      function () { App.toast(okText); load(); },
      function (e) { App.toast(App.explainError(e)); load(); },
    );
  }
  function mark(c) {
    App.markHandledDialog(c).then(function (ok) { if (ok) after(App.api('POST', '/api/contracts/' + c.id + '/handled'), '已标记为已处理'); });
  }
  function undo(c) {
    App.unmarkDialog(c).then(function (ok) { if (ok) after(App.api('DELETE', '/api/contracts/' + c.id + '/handled'), '已撤销“已处理”，按当前到期日期恢复提醒'); });
  }
  function del(c) {
    App.deleteDialog(c).then(function (ok) { if (ok) after(App.api('DELETE', '/api/contracts/' + c.id), '已删除'); });
  }

  kw.addEventListener('input', function () {
    clearTimeout(debounce);
    debounce = setTimeout(function () { state.q = kw.value; state.page = 1; load(); }, 300);
  });
  st.addEventListener('change', function () { state.status = st.value; state.page = 1; load(); });
  document.getElementById('reset').addEventListener('click', resetFilters);
  load();
})();

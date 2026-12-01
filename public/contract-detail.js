/* 合同详情（FR-013、LF-009、LF-010） */
'use strict';
(function () {
  var el = App.el;
  var id = App.param('id');
  App.chrome('contracts');

  function gone() {
    App.clear(document.getElementById('content')).appendChild(
      el('div', { class: 'card' }, [el('div', { class: 'empty' }, [
        el('div', { class: 'big', 'aria-hidden': 'true', text: '🗂️' }),
        el('div', { text: '该合同已不存在' }),
        el('div', { class: 'sub', text: '可能已被删除。' }),
        el('div', { class: 'act' }, [el('a', { class: 'btn', href: '/contracts.html', text: '返回合同列表' })]),
      ])]),
    );
  }

  function render(c, today) {
    document.title = c.name + ' - 合同详情 - 合同到期提醒';
    var canMark = c.status === 'due_soon' || c.status === 'overdue';
    var actions = el('div', { class: 'row' }, [
      canMark ? el('button', { class: 'btn primary', type: 'button', text: '标记已处理', onclick: function () { act('mark', c); } }) : null,
      c.status === 'handled' ? el('button', { class: 'btn', type: 'button', text: '撤销已处理', onclick: function () { act('undo', c); } }) : null,
      el('a', { class: 'btn', href: '/contract-form.html?id=' + c.id, text: '修改' }),
      el('button', { class: 'btn danger', type: 'button', text: '删除', onclick: function () { act('del', c); } }),
    ]);
    var kv = [
      ['合同名称', c.name], ['对方单位', c.counterparty], ['负责人', c.owner], ['到期日期', c.dueDate], ['提前提醒天数', c.remindDays + ' 天'],
      ['当前状态', c.statusText],
    ];
    if (c.handled) kv.push(['标记已处理时间', App.dateTime(c.handledAt)]);
    kv.push(['登记时间', App.dateTime(c.createdAt)], ['最后修改', App.dateTime(c.updatedAt)]);
    var dl = el('dl', { class: 'kv' });
    kv.forEach(function (p) { dl.append(el('dt', { text: p[0] }), el('dd', { text: p[1] })); });

    var msg;
    if (c.status === 'handled') {
      msg = ['已对到期日期 ' + c.dueDate + ' 标记为“已处理”，之后不再提醒。合同续签后修改到期日期，会按新日期重新提醒。'];
    } else if (c.status === 'not_due') {
      msg = ['将从 ', el('b', { text: c.remindStartDate }), ' 起每天进入提醒清单（还有 ' + App.diffDays(c.remindStartDate, today) + ' 天）。'];
    } else {
      msg = ['自 ', el('b', { text: c.remindStartDate }), ' 起每天进入提醒清单，今天在提醒范围内；标记已处理前每天都会提醒。'];
    }
    App.clear(document.getElementById('content')).append(
      el('div', { class: 'card' }, [
        el('div', { class: 'row page-head' }, [el('h1', { text: c.name }), App.tag(c.status, c.statusText), el('span', { class: 'spacer' }), actions]),
        dl,
      ]),
      el('div', { class: 'card calc' }, [
        el('h2', { text: '提醒计算' }),
        el('p', null, ['提醒开始日期 = 到期日期 ' + c.dueDate + ' − 提前 ' + c.remindDays + ' 天 = ', el('b', { text: c.remindStartDate })]),
        el('p', null, msg),
      ]),
    );
  }

  function act(kind, c) {
    var dialog = kind === 'mark' ? App.markHandledDialog(c) : kind === 'undo' ? App.unmarkDialog(c) : App.deleteDialog(c);
    dialog.then(function (ok) {
      if (!ok) return;
      var req = kind === 'mark' ? App.api('POST', '/api/contracts/' + c.id + '/handled')
        : kind === 'undo' ? App.api('DELETE', '/api/contracts/' + c.id + '/handled')
          : App.api('DELETE', '/api/contracts/' + c.id);
      req.then(function () {
        if (kind === 'del') { location.href = '/contracts.html?deleted=1'; return; }
        App.toast(kind === 'mark' ? '已标记为已处理' : '已撤销“已处理”，按当前到期日期恢复提醒');
        load();
      }, function (e) {
        if (e.code === 'CONTRACT_NOT_FOUND') { gone(); App.toast('该合同已不存在'); return; }
        App.toast(App.explainError(e));
        load();
      });
    });
  }

  function load() {
    if (!id) { gone(); return; }
    Promise.all([App.clock(), App.api('GET', '/api/contracts/' + encodeURIComponent(id))]).then(
      function (r) { render(r[1], r[0].today); },
      function (e) {
        if (e && e.code === 'CONTRACT_NOT_FOUND') gone();
        else App.errorState(document.getElementById('content'), load);
      },
    );
  }
  load();
})();

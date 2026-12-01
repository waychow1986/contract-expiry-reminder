/* 今日提醒页（FR-021、FR-022、FR-026、FR-032；LF-002～LF-005、LF-007） */
'use strict';
(function () {
  var el = App.el;
  var current = null;
  App.chrome('index');

  var BANNER = {
    pending_check: { cls: 'wait', ic: '⏳' },
    sending: { cls: 'wait', ic: '📤' },
    sent: { cls: 'ok', ic: '✅' },
    no_reminders: { cls: 'none', ic: 'ℹ️' },
    nothing_to_send: { cls: 'none', ic: 'ℹ️' },
    retrying: { cls: 'fail', ic: '❌' },
    abandoned: { cls: 'fail', ic: '❌' },
  };

  function bannerText(t) {
    var d = t.delivery;
    var n = t.run ? t.run.counts.total : 0;
    var ct = t.checkTime;
    switch (d.status) {
      case 'pending_check':
        return ['待检查', '今日检查将在 ' + ct + ' 自动执行，执行后生成清单并发到企业微信群。若 ' + ct + ' 时系统未运行，恢复后当天会补做一次检查。'];
      case 'sending':
        return ['已生成清单，正在发送到企业微信群', '今日清单（' + n + ' 份合同）已于 ' + App.hms(t.run.generatedAt) + ' 生成，正在发送，稍后刷新可看到结果。'];
      case 'sent':
        return ['已发送到企业微信群', App.hms(d.sentAt) + ' 已发送今日清单（' + d.sentCount + ' 份合同）。今天不会再重复发送，即使系统重启。'];
      case 'no_reminders':
        return ['今日无提醒，未发送群消息', App.hms(t.run.generatedAt) + ' 已完成今日检查，没有快到期或已过期的合同，按约定当天不发群消息。'];
      case 'nothing_to_send':
        return ['无需发送', '今日清单首次发送未成功；自动重试前，清单中的合同都已标记已处理或已删除，因此不再发送群消息。'];
      case 'retrying': {
        var lines = [
          '今日清单（' + n + ' 份合同）' + (d.sentCount > 0 ? '尚有部分未发到企业微信群（已发出 ' + d.sentCount + ' 份）' : '尚未发到企业微信群') +
            '。最近一次尝试 ' + App.hms(d.lastAttemptAt) + '，失败原因：' + (d.failureReasonText || '未知') + '。',
          (d.nextRetryAt ? '下次自动重试：' + App.hm(d.nextRetryAt) + '（每 10 分钟一次，持续到今天 23:59）。' : '') + '已尝试 ' + d.attemptCount + ' 次。无需人工操作；同一份合同当天只会成功发送一次。',
        ];
        return ['发送失败，等待自动重试', lines];
      }
      case 'abandoned':
        return ['发送失败，今天不再重试', '今日清单未能发到企业微信群。最近一次尝试 ' + App.hms(d.lastAttemptAt) + '，失败原因：' + (d.failureReasonText || '未知') +
          '。已尝试 ' + d.attemptCount + ' 次。按约定过了今天不再补发，明天按明天的清单发送。'];
      default:
        return [d.status, ''];
    }
  }

  function renderSend(t) {
    var box = document.getElementById('send');
    var b = BANNER[t.delivery.status] || BANNER.pending_check;
    var txt = bannerText(t);
    var detail = Array.isArray(txt[1]) ? txt[1] : [txt[1]];
    var d = el('div', { class: 'd' });
    detail.forEach(function (s, i) { if (i) d.appendChild(el('br')); d.appendChild(document.createTextNode(s)); });
    box.className = 'send ' + b.cls;
    box.dataset.sendStatus = t.delivery.status;
    App.clear(box).appendChild(el('div', { class: 'ic', 'aria-hidden': 'true', text: b.ic }));
    box.appendChild(el('div', null, [el('div', { class: 't', text: txt[0] }), d]));
  }

  function stat(key, cls, n, label) {
    return el('div', { class: 'stat ' + cls, dataset: { stat: key } }, [el('div', { class: 'n', text: String(n) }), el('div', { class: 'l', text: label })]);
  }

  function renderStats(t) {
    var r = t.run;
    App.clear(document.getElementById('stats')).append(
      stat('today', '', r ? r.counts.total : '—', '今日提醒'),
      stat('overdue', 'red', r ? r.counts.overdue : '—', '已过期'),
      stat('dueSoon', 'orange', r ? r.counts.dueSoon : '—', '快到期'),
      stat('total', '', t.totalContracts, '已登记合同'),
    );
  }

  function empty(big, text, extra) {
    return el('div', { class: 'empty' }, [el('div', { class: 'big', 'aria-hidden': 'true', text: big }), el('div', { text: text })].concat(extra || []));
  }

  function renderList(t) {
    var card = App.clear(document.getElementById('listCard'));
    if (t.totalContracts === 0 && (!t.run || t.run.items.length === 0)) {
      card.appendChild(empty('📄', '还没有登记任何合同', [el('div', { class: 'act' }, [el('a', { class: 'btn primary', href: '/contract-form.html', text: '登记第一份合同' })])]));
      return;
    }
    if (!t.run) {
      card.appendChild(empty('⏳', '今日清单将在 ' + t.checkTime + ' 自动生成'));
      return;
    }
    if (t.run.items.length === 0) {
      card.appendChild(empty('🎉', '今天没有快到期或已过期的合同', [
        el('div', { class: 'sub' }, ['共 ' + t.totalContracts + ' 份合同，均未到提醒期或已处理。', el('a', { href: '/contracts.html', text: '查看合同列表' })]),
      ]));
      return;
    }
    var rows = t.run.items.map(function (it) {
      var done = it.handledNow;
      var action;
      if (done) action = el('button', { class: 'link', type: 'button', text: '撤销', onclick: function () { undo(it); } });
      else if (it.canMarkHandled) action = el('button', { class: 'btn sm', type: 'button', text: '标记已处理', onclick: function () { mark(it); } });
      else action = el('span', { class: 'sub', text: '—' });
      return el('tr', { class: done ? 'done' : '', dataset: { contractId: String(it.contractId) } }, [
        el('td', { class: 'name-cell', 'data-label': '合同名称' }, [el('a', { class: 'name', href: '/contract-detail.html?id=' + it.contractId, text: it.name })]),
        el('td', { 'data-label': '对方单位', text: it.counterparty }),
        el('td', { class: 'nowrap', 'data-label': '负责人', text: it.owner }),
        el('td', { class: 'nowrap', 'data-label': '到期日期', text: it.dueDate }),
        el('td', { 'data-label': '状态' }, [done ? App.tag('handled', '已处理') : App.tag(it.category, it.statusText)]),
        el('td', { class: 'nowrap actions', 'data-label': '操作' }, [action]),
      ]);
    });
    var head = el('tr', null, ['合同名称', '对方单位', '负责人', '到期日期', '状态', '操作'].map(function (h) { return el('th', { scope: 'col', text: h }); }));
    card.append(
      el('div', { class: 'row page-head' }, [
        el('h2', { text: '清单（' + t.run.items.length + ' 份）' }),
        el('span', { class: 'spacer' }),
        el('span', { class: 'sub', text: '清单生成于 ' + App.hms(t.run.generatedAt) + ' · 已过期在前，快到期按剩余天数排列' }),
      ]),
      el('div', { class: 'table-wrap' }, [el('table', { class: 'resp', 'aria-label': '今日提醒清单' }, [el('thead', null, [head]), el('tbody', null, rows)])]),
      el('div', { class: 'sub pager', text: '标记已处理后，该条今天仍保留在清单中并划线显示，可撤销；到期日期不变时之后各天不再提醒。' }),
    );
  }

  function toContractish(it) {
    return { name: it.name, counterparty: it.counterparty, dueDate: it.dueDate };
  }

  function mark(it) {
    App.markHandledDialog(toContractish(it)).then(function (ok) {
      if (!ok) return;
      App.api('POST', '/api/contracts/' + it.contractId + '/handled').then(
        function () { App.toast('已标记为已处理（该条今天仍保留在清单中显示）'); load(); },
        function (e) { App.toast(App.explainError(e)); load(); },
      );
    });
  }

  function undo(it) {
    App.unmarkDialog(toContractish(it)).then(function (ok) {
      if (!ok) return;
      App.api('DELETE', '/api/contracts/' + it.contractId + '/handled').then(
        function () { App.toast('已撤销“已处理”，按当前到期日期恢复提醒'); load(); },
        function (e) { App.toast(App.explainError(e)); load(); },
      );
    });
  }

  function load() {
    return App.api('GET', '/api/today').then(
      function (t) {
        current = t;
        document.getElementById('headSub').textContent =
          t.date + '（' + t.weekday + '）· 每天 ' + t.checkTime + '（北京时间）自动检查，列出快到期和已过期、且未标记已处理的合同';
        renderSend(t);
        renderStats(t);
        renderList(t);
      },
      function () {
        if (!current) App.errorState(document.getElementById('listCard'), load);
      },
    );
  }

  load();
  // 页面开着时每 30 秒刷新一次，以便看到自动检查与发送结果（确认框打开时跳过）
  setInterval(function () {
    if (document.hidden || !document.getElementById('mask').hidden) return;
    load();
  }, 30000);
})();

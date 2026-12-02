/* 页面公共脚本：页头导航、接口调用、确认框、轻提示、状态标签。
   所有用户文字都用 textContent / createElement 写入页面，不拼接 HTML（D-7）。 */
'use strict';

/* exported App */
// eslint-disable-next-line no-redeclare
var App = (function () {
  var STATUS_TEXT = { not_due: '未到提醒期', due_soon: '快到期', overdue: '已过期', handled: '已处理' };
  var clockPromise = null;

  /** el('div', {class:'x', text:'..', onclick: fn, 'aria-label': '..'}, [children]) */
  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === undefined || v === null || v === false) return;
        if (k === 'text') e.textContent = v;
        else if (k === 'class') e.className = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
        else if (k === 'dataset') Object.keys(v).forEach(function (d) { e.dataset[d] = v[d]; });
        else e.setAttribute(k, v === true ? '' : v);
      });
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      e.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return e;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
    return node;
  }

  function param(k) {
    return new URLSearchParams(location.search).get(k);
  }

  /** 调用 JSON 接口；失败时抛出 {status, code, message, body} */
  function api(method, url, body) {
    var opts = { method: method, headers: { accept: 'application/json' } };
    if (body !== undefined) {
      opts.headers['content-type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    return fetch(url, opts).then(
      function (r) {
        if (r.status === 204) return null;
        return r.json().then(
          function (j) {
            if (r.ok) return j;
            var err = (j && j.error) || {};
            throw { status: r.status, code: err.code || 'INTERNAL', message: err.message || '操作失败，请稍后重试', body: err };
          },
          function () {
            throw { status: r.status, code: 'INTERNAL', message: '操作失败，请稍后重试', body: {} };
          },
        );
      },
      function () {
        throw { status: 0, code: 'NETWORK', message: '网络连接失败，请检查网络后重试', body: {} };
      },
    );
  }

  /** 服务端的“今天”（A6：不用浏览器本地时间） */
  function clock() {
    if (!clockPromise) clockPromise = api('GET', '/api/clock');
    return clockPromise;
  }

  function chrome(active) {
    var right = el('div', { class: 'right' }, [el('span', { class: 'long', text: '公司内网 · 无需登录 · ' }), el('span', { id: 'todayLabel', text: '' })]);
    var nav = el('nav', { 'aria-label': '主导航' }, [
      el('a', { href: '/', class: active === 'index' ? 'active' : '', 'aria-current': active === 'index' ? 'page' : null, text: '今日提醒' }),
      el('a', { href: '/contracts.html', class: active === 'contracts' ? 'active' : '', 'aria-current': active === 'contracts' ? 'page' : null, text: '合同列表' }),
    ]);
    var header = el('header', { class: 'top' }, [el('a', { class: 'logo', href: '/', text: '📅 合同到期提醒' }), nav, right]);
    var holder = document.getElementById('chrome');
    holder.parentNode.replaceChild(header, holder);
    document.body.insertBefore(el('a', { class: 'skip', href: '#main', text: '跳到主要内容' }), document.body.firstChild);
    clock().then(function (c) {
      document.getElementById('todayLabel').textContent = '今天 ' + c.today + '（' + c.weekday + '）';
    }, function () {});
  }

  var toastTimer = null;
  function toast(text) {
    var t = document.getElementById('toast');
    t.textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.textContent = ''; }, 2600);
  }

  /** 确认框（LF-010）；body 为节点数组。返回 Promise<boolean> */
  function confirmBox(opts) {
    return new Promise(function (resolve) {
      var mask = document.getElementById('mask');
      var prev = document.activeElement;
      var titleId = 'dlgTitle';
      var cancel = el('button', { class: 'btn', type: 'button', text: '取消' });
      var ok = el('button', { class: 'btn ' + (opts.danger ? 'danger solid' : 'primary'), type: 'button', text: opts.okText });
      var modal = el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId }, [
        el('h3', { id: titleId, text: opts.title }),
        el('div', null, opts.body),
        el('div', { class: 'ft' }, [cancel, ok]),
      ]);
      clear(mask).appendChild(modal);
      mask.hidden = false;
      function close(v) {
        mask.hidden = true;
        clear(mask);
        document.removeEventListener('keydown', onKey, true);
        if (prev && prev.focus) prev.focus();
        resolve(v);
      }
      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); close(false); }
        if (e.key === 'Tab') {
          // 焦点留在对话框内
          var f = [cancel, ok];
          var i = f.indexOf(document.activeElement);
          e.preventDefault();
          f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
        }
      }
      cancel.addEventListener('click', function () { close(false); });
      ok.addEventListener('click', function () { close(true); });
      mask.onclick = function (e) { if (e.target === mask) close(false); };
      document.addEventListener('keydown', onKey, true);
      ok.focus();
    });
  }

  function tag(status, text) {
    return el('span', { class: 'tag ' + status, dataset: { status: status }, text: text || STATUS_TEXT[status] });
  }

  /** 合同状态（与服务端 computeStatus 相同的规则），用于表单预览 */
  function addDays(date, n) {
    var d = new Date(Date.parse(date + 'T00:00:00Z') + n * 86400000);
    return d.toISOString().slice(0, 10);
  }
  function diffDays(a, b) {
    return Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000);
  }
  function computeStatus(dueDate, remindDays, handled, today) {
    var start = addDays(dueDate, -remindDays);
    if (handled) return { status: 'handled', text: '已处理', start: start };
    if (today < start) return { status: 'not_due', text: '未到提醒期', start: start };
    if (today > dueDate) return { status: 'overdue', text: '已过期（已过 ' + diffDays(today, dueDate) + ' 天）', start: start };
    return { status: 'due_soon', text: '快到期（还剩 ' + diffDays(dueDate, today) + ' 天）', start: start };
  }

  /** "2026-12-01T09:00:12+08:00" → "09:00:12" */
  function hms(iso) {
    return iso ? iso.slice(11, 19) : '';
  }
  function hm(iso) {
    return iso ? iso.slice(11, 16) : '';
  }
  function dateTime(iso) {
    return iso ? iso.slice(0, 10) + ' ' + iso.slice(11, 16) : '';
  }

  /** 统一的操作失败处理（第 7 节、SA6） */
  function explainError(e) {
    if (e.code === 'CONTRACT_NOT_FOUND') return '该合同已不存在';
    if (e.code === 'STATUS_CHANGED') {
      var c = e.body && e.body.contract;
      return '合同状态已变化' + (c ? '，当前为“' + c.statusText + '”' : '');
    }
    return e.message || '操作失败，请稍后重试';
  }

  function markHandledDialog(c) {
    return confirmBox({
      title: '标记为已处理',
      okText: '标记已处理',
      body: [
        el('div', { text: '确认「' + c.name + '」已处理？' }),
        el('div', { class: 'note', text: '到期日期 ' + c.dueDate + ' 不变时，之后各天不再提醒。合同续签后请修改到期日期，会按新日期重新提醒。' }),
      ],
    });
  }
  function unmarkDialog(c) {
    return confirmBox({
      title: '撤销已处理',
      okText: '撤销',
      body: [el('div', { text: '撤销后「' + c.name + '」按当前到期日期 ' + c.dueDate + ' 恢复提醒。' })],
    });
  }
  function deleteDialog(c) {
    return confirmBox({
      title: '删除合同',
      okText: '删除',
      danger: true,
      body: [
        el('div', { text: '确定删除「' + c.name + '」（' + c.counterparty + '）？' }),
        el('div', { class: 'note', text: '删除后不再出现在合同列表和之后的提醒清单中，且不可恢复。' }),
      ],
    });
  }

  function errorState(container, onRetry) {
    clear(container).appendChild(
      el('div', { class: 'empty', role: 'alert' }, [
        el('div', { class: 'big', text: '⚠️' }),
        el('div', { text: '加载失败，请稍后重试' }),
        el('div', { class: 'act' }, [el('button', { class: 'btn', type: 'button', text: '重新加载', onclick: onRetry })]),
      ]),
    );
  }

  return {
    el: el, clear: clear, param: param, api: api, clock: clock, chrome: chrome, toast: toast, confirmBox: confirmBox,
    tag: tag, computeStatus: computeStatus, hms: hms, hm: hm, dateTime: dateTime, explainError: explainError,
    markHandledDialog: markHandledDialog, unmarkDialog: unmarkDialog, deleteDialog: deleteDialog, errorState: errorState,
    addDays: addDays, diffDays: diffDays,
  };
})();

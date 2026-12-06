/* 登记/修改合同（FR-001～FR-010、LF-008；002-v1 FR-001～FR-007：超长时只留红字上限提醒） */
'use strict';
(function () {
  var el = App.el;
  var FIELDS = ['name', 'counterparty', 'owner', 'dueDate', 'remindDays'];
  var LABELS = { name: '合同名称', counterparty: '对方单位', owner: '负责人', dueDate: '到期日期', remindDays: '提前提醒天数' };
  // 与服务端一致（FR-003）：超出不截断，在该项处提示上限，保存由服务端拒绝
  var MAX = { name: 100, counterparty: 100, owner: 20 };
  var id = App.param('id');
  var original = null;
  var dupWarned = false;
  var saving = false;
  var today = null;
  var form = document.getElementById('form');

  App.chrome('contracts');

  function input(k) { return document.getElementById(k); }
  function val(k) { return input(k).value.trim(); }

  // tooLong：该项处于超长状态。有上限的三项超长时隐藏灰字说明，读屏描述也只引用红字（002-v1 FR-001～FR-003）
  function setFieldError(k, msg, tooLong) {
    var i = input(k);
    i.classList.toggle('err', !!msg);
    if (msg) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid');
    document.getElementById(k + '-msg').textContent = msg || '';
    if (MAX[k]) {
      var over = !!tooLong;
      document.getElementById(k + '-hint').hidden = over;
      i.setAttribute('aria-describedby', over ? k + '-msg' : k + '-msg ' + k + '-hint');
    }
  }
  function clearErrors() {
    FIELDS.forEach(function (k) { setFieldError(k, ''); });
    App.clear(document.getElementById('topErr'));
  }
  function topAlert(cls, text) {
    var box = App.clear(document.getElementById('topErr'));
    box.appendChild(el('div', { class: 'alert ' + cls, role: 'alert', text: text }));
    box.scrollIntoView({ block: 'nearest' });
  }

  function preview() {
    var p = document.getElementById('preview');
    var hint = document.getElementById('dueDate-hint');
    var due = val('dueDate');
    var days = val('remindDays');
    hint.className = 'hint';
    hint.textContent = '到期日期当天算“快到期（还剩 0 天）”，次日起算“已过期”';
    if (!today) return;
    if (due && due < today) {
      hint.className = 'hint warn';
      hint.textContent = '⚠ 到期日期早于今天，保存后该合同立即为“已过期”。';
    }
    if (!due || !/^\d{1,3}$/.test(days) || Number(days) > 365 || !/^\d{4}-\d{2}-\d{2}$/.test(due)) {
      p.hidden = true;
      return;
    }
    var handled = !!(original && original.handled && original.dueDate === due);
    var s = App.computeStatus(due, Number(days), handled, today);
    App.clear(p).append(
      '提醒预览：从 ', el('b', { text: s.start }), ' 起每天进入提醒清单，直到标记已处理。按今天（' + today + '）计算，状态为 ',
      App.tag(s.status, s.text), '。',
    );
    p.hidden = false;
  }

  function fill(c) {
    input('name').value = c.name;
    input('counterparty').value = c.counterparty;
    input('owner').value = c.owner;
    input('dueDate').value = c.dueDate;
    input('remindDays').value = String(c.remindDays);
  }

  function showEditTip(c, checkTime) {
    var text = '修改到期日期或提前提醒天数后，提醒按新值重新计算' +
      (c.handled ? '；本合同当前为“已处理”，修改到期日期后视为新的提醒周期，“已处理”会清除' : '') +
      '。今天 ' + checkTime + ' 之后的修改从明天的清单起生效。';
    App.clear(document.getElementById('editTip')).appendChild(el('div', { class: 'alert warn', text: text }));
  }

  function fieldMessage(f) {
    if (f.code === 'REQUIRED') return '请填写' + LABELS[f.field];
    if (f.code === 'TOO_LONG') return LABELS[f.field] + '最多 ' + f.max + ' 字';
    if (f.code === 'INVALID_DAYS') return '请填写 0–365 的整数';
    if (f.code === 'INVALID_DATE') return '请选择正确的到期日期';
    return '请检查' + LABELS[f.field];
  }

  function submit(e) {
    e.preventDefault();
    if (saving) return;
    clearErrors();
    var body = {};
    FIELDS.forEach(function (k) { body[k] = input(k).value; });
    // 数字输入框中填了非数字时，浏览器给出空值；按“不是整数”处理，避免误报为“缺少”
    if (input('remindDays').validity && input('remindDays').validity.badInput) body.remindDays = 'invalid';
    if (dupWarned) body.confirmDuplicate = true;
    saving = true;
    document.getElementById('save').disabled = true;
    App.api(id ? 'PUT' : 'POST', id ? '/api/contracts/' + id : '/api/contracts', body).then(
      function () {
        location.href = '/contracts.html?saved=1';
      },
      function (err) {
        saving = false;
        document.getElementById('save').disabled = false;
        if (err.code === 'VALIDATION_FAILED') {
          (err.body.fields || []).forEach(function (f) { setFieldError(f.field, fieldMessage(f), f.code === 'TOO_LONG'); });
          topAlert('error', err.message);
          var first = (err.body.fields || [])[0];
          if (first) input(first.field).focus();
        } else if (err.code === 'DUPLICATE_SUSPECTED') {
          var d = err.body.duplicate;
          dupWarned = true;
          topAlert('warn', '已有同名合同「' + d.name + '」（' + d.counterparty + '，到期 ' + d.dueDate + '），可能重复登记。确认无误请再次点击“保存”。');
        } else if (err.code === 'CONTRACT_NOT_FOUND') {
          location.href = '/contracts.html?gone=1';
        } else {
          topAlert('error', App.explainError(err));
        }
      },
    );
  }

  FIELDS.forEach(function (k) {
    input(k).addEventListener('input', function () {
      var over = !!MAX[k] && Array.from(val(k)).length > MAX[k];
      setFieldError(k, over ? LABELS[k] + '最多 ' + MAX[k] + ' 字' : '', over);
      if (dupWarned) { dupWarned = false; App.clear(document.getElementById('topErr')); }
      preview();
    });
  });
  form.addEventListener('submit', submit);

  App.clock().then(function (c) {
    today = c.today;
    if (!id) { preview(); input('name').focus(); return; }
    document.getElementById('title').textContent = '修改合同';
    document.getElementById('crumb').textContent = '修改合同';
    document.title = '修改合同 - 合同到期提醒';
    document.getElementById('cancel').href = '/contract-detail.html?id=' + encodeURIComponent(id);
    App.api('GET', '/api/contracts/' + encodeURIComponent(id)).then(
      function (ct) {
        original = ct;
        fill(ct);
        showEditTip(ct, c.checkTime);
        preview();
      },
      function (err) {
        if (err.code === 'CONTRACT_NOT_FOUND') location.href = '/contracts.html?gone=1';
        else topAlert('error', '加载失败，请刷新重试');
      },
    );
  }, function () { topAlert('error', '加载失败，请刷新重试'); });
})();

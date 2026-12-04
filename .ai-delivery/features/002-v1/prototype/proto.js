/* 登记/修改合同页原型脚本：数据写死，不连后端。
   与现有 public/contract-form.js 的区别只有一处：setFieldError —— 合同名称、对方单位、负责人
   出现“X最多 N 字”时隐藏该项的灰字说明，其余提示出现时灰字照常显示（意图范围第 1、2 项）。 */
'use strict';
(function () {
  var TODAY = '2026-12-04';
  var FIELDS = ['name', 'counterparty', 'owner', 'dueDate', 'remindDays'];
  var LABELS = { name: '合同名称', counterparty: '对方单位', owner: '负责人', dueDate: '到期日期', remindDays: '提前提醒天数' };
  var MAX = { name: 100, counterparty: 100, owner: 20 };
  var ORIGINAL = { name: '办公楼租赁合同', counterparty: '上海华茂置业有限公司', owner: '王敏', dueDate: '2027-01-15', remindDays: '30' };

  function len(s) { return Array.from(s).length; }
  function fit(base, n) { var s = base; while (len(s) < n) s += base; return Array.from(s).slice(0, n).join(''); }
  var LONG = {
    name: fit('办公楼租赁合同（浦东新区张江高科技园区科苑路 88 号 A 座 3–12 层整层租赁及配套车位、仓储空间补充协议）', 101),
    counterparty: fit('上海华茂置业有限公司浦东分公司暨华茂物业管理（集团）股份有限公司张江园区项目部', 101),
    owner: fit('王敏（行政部·合同管理组）', 21),
  };

  var SCENARIOS = [
    { s: 'new', t: '登记·刚打开' },
    { s: 'name-long', t: '登记·合同名称 101 字' },
    { s: 'cp-long', t: '登记·对方单位 101 字' },
    { s: 'owner-long', t: '登记·负责人 21 字' },
    { s: 'long-save', t: '登记·三项超长后点保存' },
    { s: 'missing-save', t: '登记·缺项点保存' },
    { s: 'edit', t: '修改·刚打开' },
    { s: 'edit-long', t: '修改·改到超长' },
    { s: 'edit-long-save', t: '修改·超长后点保存' },
  ];

  var q = new URLSearchParams(location.search);
  var sc = q.get('s') || 'new';
  var legacy = q.get('legacy') === '1';
  var edit = sc.indexOf('edit') === 0;

  function $(id) { return document.getElementById(id); }
  function val(k) { return $(k).value.trim(); }

  /* —— 场景条 —— */
  var bar = $('scenarios');
  SCENARIOS.forEach(function (x) {
    var a = document.createElement('a');
    a.className = 'sc' + (x.s === sc ? ' on' : '');
    a.href = 'contract-form.html?s=' + x.s + (legacy ? '&legacy=1' : '');
    a.textContent = x.t;
    bar.appendChild(a);
    bar.appendChild(document.createTextNode(' '));
  });
  var tog = document.createElement('a');
  tog.className = 'sc' + (legacy ? ' on' : '');
  tog.href = 'contract-form.html?s=' + sc + (legacy ? '' : '&legacy=1');
  tog.textContent = legacy ? '对照：改前（现状）— 点此回到改后' : '对照：看改前（现状）';
  bar.appendChild(tog);
  if (legacy) {
    $('form').classList.add('proto-legacy');
    $('protoNote').textContent = '现在看的是【改前（现状）】：超长时红字与灰字同时显示，同一句话说两遍。点右侧按钮回到改后。';
  }

  /* —— 本次改动：超长时只留红字一句，灰字说明隐藏；不超长时灰字照常 —— */
  function setFieldError(k, msg) {
    var i = $(k);
    i.classList.toggle('err', !!msg);
    if (msg) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid');
    $(k + '-msg').textContent = msg || '';
    if (MAX[k]) {
      var tooLong = !!msg && msg === LABELS[k] + '最多 ' + MAX[k] + ' 字';
      $(k + '-hint').hidden = tooLong && !legacy;
    }
  }
  function clearErrors() {
    FIELDS.forEach(function (k) { setFieldError(k, ''); });
    $('topErr').innerHTML = '';
  }
  function topAlert(cls, text) {
    var box = $('topErr');
    box.innerHTML = '';
    var d = document.createElement('div');
    d.className = 'alert ' + cls;
    d.setAttribute('role', 'alert');
    d.textContent = text;
    box.appendChild(d);
  }
  function count(k) {
    if (!MAX[k]) return;
    var n = len(val(k));
    var c = $(k + '-count');
    c.textContent = '原型：' + n + ' / ' + MAX[k] + ' 字';
    c.className = 'proto-count' + (n > MAX[k] ? ' over' : '');
  }

  /* —— 提醒预览（现有功能，原样示意） —— */
  function addDays(d, n) {
    var t = new Date(d + 'T00:00:00Z');
    t.setUTCDate(t.getUTCDate() + n);
    return t.toISOString().slice(0, 10);
  }
  function diff(a, b) { return Math.round((new Date(a + 'T00:00:00Z') - new Date(b + 'T00:00:00Z')) / 86400000); }
  function preview() {
    var p = $('preview');
    var hint = $('dueDate-hint');
    var due = val('dueDate');
    var days = val('remindDays');
    hint.className = 'hint';
    hint.textContent = '到期日期当天算“快到期（还剩 0 天）”，次日起算“已过期”';
    if (due && due < TODAY) {
      hint.className = 'hint warn';
      hint.textContent = '⚠ 到期日期早于今天，保存后该合同立即为“已过期”。';
    }
    if (!due || !/^\d{1,3}$/.test(days) || Number(days) > 365) { p.hidden = true; return; }
    var start = addDays(due, -Number(days));
    var tag;
    if (TODAY < start) tag = ['not_due', '未到提醒期'];
    else if (TODAY > due) tag = ['overdue', '已过期（已过 ' + diff(TODAY, due) + ' 天）'];
    else tag = ['due_soon', '快到期（还剩 ' + diff(due, TODAY) + ' 天）'];
    p.innerHTML = '';
    p.appendChild(document.createTextNode('提醒预览：从 '));
    var b = document.createElement('b'); b.textContent = start; p.appendChild(b);
    p.appendChild(document.createTextNode(' 起每天进入提醒清单，直到标记已处理。按今天（' + TODAY + '）计算，状态为 '));
    var s = document.createElement('span'); s.className = 'tag ' + tag[0]; s.textContent = tag[1]; p.appendChild(s);
    p.appendChild(document.createTextNode('。'));
    p.hidden = false;
  }

  /* —— 保存：模拟服务端校验（现有规则不变：超长不截断、不能保存） —— */
  function validate() {
    var f = [];
    ['name', 'counterparty', 'owner'].forEach(function (k) {
      if (!val(k)) f.push({ field: k, code: 'REQUIRED' });
      else if (len(val(k)) > MAX[k]) f.push({ field: k, code: 'TOO_LONG', max: MAX[k] });
    });
    if (!val('dueDate')) f.push({ field: 'dueDate', code: 'REQUIRED' });
    var d = val('remindDays');
    if (d === '') f.push({ field: 'remindDays', code: 'REQUIRED' });
    else if (!/^\d{1,3}$/.test(d) || Number(d) > 365) f.push({ field: 'remindDays', code: 'INVALID_DAYS' });
    return f;
  }
  function fieldMessage(f) {
    if (f.code === 'REQUIRED') return '请填写' + LABELS[f.field];
    if (f.code === 'TOO_LONG') return LABELS[f.field] + '最多 ' + f.max + ' 字';
    if (f.code === 'INVALID_DAYS') return '请填写 0–365 的整数';
    return '请检查' + LABELS[f.field];
  }
  function message(fields) {
    var parts = [];
    var miss = fields.filter(function (f) { return f.code === 'REQUIRED'; }).map(function (f) { return LABELS[f.field]; });
    if (miss.length) parts.push('缺少 ' + miss.join('、'));
    fields.forEach(function (f) {
      if (f.code === 'TOO_LONG') parts.push(LABELS[f.field] + '最多 ' + f.max + ' 字');
      if (f.code === 'INVALID_DAYS') parts.push('提前提醒天数需为 0–365 的整数');
    });
    return '不能保存：' + parts.join('；') + '。';
  }
  function toast(t) {
    var e = $('toast');
    e.textContent = t;
    clearTimeout(toast.t);
    toast.t = setTimeout(function () { e.textContent = ''; }, 3500);
  }
  function submit(e) {
    if (e) e.preventDefault();
    clearErrors();
    var fields = validate();
    if (fields.length) {
      fields.forEach(function (f) { setFieldError(f.field, fieldMessage(f)); });
      topAlert('error', message(fields));
      return fields;
    }
    toast(edit ? '原型：已保存，回到合同详情（与现在一致）' : '原型：已保存，回到合同列表（与现在一致）');
    return fields;
  }

  /* —— 输入时即时校验（与现有页面一致） —— */
  FIELDS.forEach(function (k) {
    $(k).addEventListener('input', function () {
      setFieldError(k, MAX[k] && len(val(k)) > MAX[k] ? LABELS[k] + '最多 ' + MAX[k] + ' 字' : '');
      count(k);
      preview();
    });
  });
  $('form').addEventListener('submit', submit);

  /* —— 按场景预置 —— */
  function set(k, v) { $(k).value = v; }
  function fire(k) { $(k).dispatchEvent(new Event('input')); }
  if (edit) {
    document.title = '修改合同 - 合同到期提醒（原型）';
    $('title').textContent = '修改合同';
    $('crumb').textContent = '修改合同';
    $('cancel').textContent = '取消';
    FIELDS.forEach(function (k) { set(k, ORIGINAL[k]); });
    var tip = document.createElement('div');
    tip.className = 'alert warn';
    tip.textContent = '修改到期日期或提前提醒天数后，提醒按新值重新计算。今天 09:00 之后的修改从明天的清单起生效。';
    $('editTip').appendChild(tip);
  }
  if (sc === 'name-long') { set('name', LONG.name); fire('name'); }
  if (sc === 'cp-long') { set('name', ORIGINAL.name); set('counterparty', LONG.counterparty); fire('counterparty'); }
  if (sc === 'owner-long') { set('name', ORIGINAL.name); set('counterparty', ORIGINAL.counterparty); set('owner', LONG.owner); fire('owner'); }
  if (sc === 'long-save' || sc === 'edit-long-save') {
    FIELDS.forEach(function (k) { set(k, ORIGINAL[k]); });
    set('name', LONG.name); set('counterparty', LONG.counterparty); set('owner', LONG.owner);
    submit();
    toast(edit ? '原型：保存被拒绝，原合同内容不变，输入框内容不截断' : '原型：保存被拒绝，合同未登记，输入框内容不截断');
  }
  if (sc === 'missing-save') { set('dueDate', '2027-03-31'); submit(); }
  if (sc === 'edit-long') { set('name', LONG.name); fire('name'); }
  FIELDS.forEach(count);
  preview();
})();

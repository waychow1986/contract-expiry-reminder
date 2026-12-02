import { describe, expect, it } from 'vitest';
import { validateContract } from '../../src/domain/validate-contract.js';

const ok = { name: '办公楼租赁合同', counterparty: '上海华茂置业有限公司', owner: '王敏', dueDate: '2026-12-20', remindDays: 30 };

describe('登记/修改校验（AC1、FR-002～FR-004、SA1）', () => {
  it('五项齐全通过，并去掉首尾空格', () => {
    const r = validateContract({ ...ok, name: '  办公楼租赁合同 ', remindDays: ' 30 ' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toEqual({ ...ok, remindDays: 30 });
  });

  it('全部为空：列出全部缺项', () => {
    const r = validateContract({ name: '', counterparty: '   ', owner: undefined, dueDate: '', remindDays: '' });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toBe('不能保存：缺少 合同名称、对方单位、负责人、到期日期、提前提醒天数。');
      expect(r.fields.map((f) => [f.field, f.code])).toEqual([
        ['name', 'REQUIRED'], ['counterparty', 'REQUIRED'], ['owner', 'REQUIRED'], ['dueDate', 'REQUIRED'], ['remindDays', 'REQUIRED'],
      ]);
    }
  });

  it('只缺两项时只列这两项', () => {
    const r = validateContract({ ...ok, name: ' ', owner: '' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toBe('不能保存：缺少 合同名称、负责人。');
  });

  it('超长按字符（码点）计：101 字 / 21 字不通过，100 字（含 emoji）通过', () => {
    const r = validateContract({ ...ok, name: '合'.repeat(101), counterparty: '😀'.repeat(101), owner: '王'.repeat(21) });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.fields).toEqual([
        { field: 'name', code: 'TOO_LONG', max: 100 },
        { field: 'counterparty', code: 'TOO_LONG', max: 100 },
        { field: 'owner', code: 'TOO_LONG', max: 20 },
      ]);
      expect(r.message).toContain('合同名称最多 100 字');
    }
    expect(validateContract({ ...ok, name: '😀'.repeat(100), owner: '王'.repeat(20) }).ok).toBe(true);
  });

  it.each([-1, 366, 1.5, 'abc', '1e2', '3.0', true, null])('天数 %s 不合规', (d) => {
    const r = validateContract({ ...ok, remindDays: d });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const code = d === null ? 'REQUIRED' : 'INVALID_DAYS';
      expect(r.fields).toEqual([{ field: 'remindDays', code }]);
      if (code === 'INVALID_DAYS') expect(r.message).toBe('不能保存：提前提醒天数需为 0–365 的整数。');
    }
  });

  it.each([0, 365, '0', '365'])('天数 %s 合规', (d) => {
    expect(validateContract({ ...ok, remindDays: d }).ok).toBe(true);
  });

  it('日期格式不对', () => {
    const r = validateContract({ ...ok, dueDate: '2026-02-30' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.fields).toEqual([{ field: 'dueDate', code: 'INVALID_DATE' }]);
  });

  it('非字符串文字项按缺项处理', () => {
    const r = validateContract({ ...ok, name: 123 });
    expect(r.ok).toBe(false);
  });
});

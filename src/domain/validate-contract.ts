import { isValidDate } from '../time/beijing.js';

export interface ContractInput {
  name: string;
  counterparty: string;
  owner: string;
  dueDate: string;
  remindDays: number;
}

export type FieldName = keyof ContractInput;
export type FieldError =
  | { field: FieldName; code: 'REQUIRED' }
  | { field: FieldName; code: 'TOO_LONG'; max: number }
  | { field: FieldName; code: 'INVALID_DAYS' }
  | { field: FieldName; code: 'INVALID_DATE' };

export type ValidationResult =
  | { ok: true; value: ContractInput }
  | { ok: false; fields: FieldError[]; message: string };

export const FIELD_LABELS: Record<FieldName, string> = {
  name: '合同名称',
  counterparty: '对方单位',
  owner: '负责人',
  dueDate: '到期日期',
  remindDays: '提前提醒天数',
};

export const MAX_LENGTH = { name: 100, counterparty: 100, owner: 20 } as const;
export const MAX_REMIND_DAYS = 365;

function text(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

/** 字符数按 Unicode 码点计，与 PostgreSQL varchar(n) 一致 */
export function charLength(s: string): number {
  return [...s].length;
}

function parseDays(v: unknown): number | 'missing' | 'invalid' {
  if (v === undefined || v === null) return 'missing';
  if (typeof v === 'number') {
    return Number.isInteger(v) && v >= 0 && v <= MAX_REMIND_DAYS ? v : 'invalid';
  }
  if (typeof v === 'string') {
    const s = v.trim();
    if (s === '') return 'missing';
    if (!/^\d{1,3}$/.test(s)) return 'invalid';
    const n = Number(s);
    return n <= MAX_REMIND_DAYS ? n : 'invalid';
  }
  return 'invalid';
}

/** 登记/修改的校验（FR-002～FR-004、SA1） */
export function validateContract(body: Record<string, unknown>): ValidationResult {
  const fields: FieldError[] = [];
  const value = {
    name: text(body.name),
    counterparty: text(body.counterparty),
    owner: text(body.owner),
    dueDate: text(body.dueDate),
    remindDays: 0,
  };
  for (const k of ['name', 'counterparty', 'owner'] as const) {
    if (value[k] === '') fields.push({ field: k, code: 'REQUIRED' });
    else if (charLength(value[k]) > MAX_LENGTH[k]) fields.push({ field: k, code: 'TOO_LONG', max: MAX_LENGTH[k] });
  }
  if (value.dueDate === '') fields.push({ field: 'dueDate', code: 'REQUIRED' });
  else if (!isValidDate(value.dueDate)) fields.push({ field: 'dueDate', code: 'INVALID_DATE' });
  const d = parseDays(body.remindDays);
  if (d === 'missing') fields.push({ field: 'remindDays', code: 'REQUIRED' });
  else if (d === 'invalid') fields.push({ field: 'remindDays', code: 'INVALID_DAYS' });
  else value.remindDays = d;

  if (fields.length === 0) return { ok: true, value };
  return { ok: false, fields, message: validationMessage(fields) };
}

export function validationMessage(fields: FieldError[]): string {
  const parts: string[] = [];
  const missing = fields.filter((f) => f.code === 'REQUIRED').map((f) => FIELD_LABELS[f.field]);
  if (missing.length) parts.push(`缺少 ${missing.join('、')}`);
  for (const f of fields) {
    if (f.code === 'TOO_LONG') parts.push(`${FIELD_LABELS[f.field]}最多 ${f.max} 字`);
    if (f.code === 'INVALID_DAYS') parts.push('提前提醒天数需为 0–365 的整数');
    if (f.code === 'INVALID_DATE') parts.push('到期日期格式不正确');
  }
  return `不能保存：${parts.join('；')}。`;
}

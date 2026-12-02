import { reminderText } from '../domain/contract-status.js';

export interface MessageItem {
  contractId: number;
  name: string;
  counterparty: string;
  owner: string;
  dueDate: string;
  category: 'overdue' | 'due_soon';
  days: number;
}

export interface Totals {
  total: number;
  overdue: number;
  dueSoon: number;
}

export interface BuiltMessage {
  content: string;
  contractIds: number[];
}

/** 企业微信 markdown content 上限 4096 字节，留余量按 4000 字节拆分（plan §3.3） */
export const SPLIT_LIMIT_BYTES = 4000;
const FOOTER = '> 处理完成后请在“合同到期提醒”系统中标记为已处理。';
const BACKSLASH = String.fromCharCode(92);
const MD_SPECIAL = new Set([BACKSLASH, '*', '_', '`', '[', ']', '#']);

/** 用户文字按原样显示（D-7、SA8）：Markdown 符号加反斜杠，尖括号与 & 换成实体，换行换成空格 */
export function escapeMarkdown(s: string): string {
  let out = '';
  for (const ch of s) {
    if (MD_SPECIAL.has(ch)) out += BACKSLASH + ch;
    else if (ch === '<') out += '&lt;';
    else if (ch === '>') out += '&gt;';
    else if (ch === '&') out += '&amp;';
    else if (ch === '\r') continue;
    else if (ch === '\n') out += ' ';
    else out += ch;
  }
  return out;
}

function line(it: MessageItem): string {
  const color = it.category === 'overdue' ? 'warning' : 'comment';
  return `• **${escapeMarkdown(it.name)}**｜${escapeMarkdown(it.counterparty)}｜负责人：${escapeMarkdown(it.owner)}｜到期：${it.dueDate}｜<font color="${color}">${reminderText(it.category, it.days)}</font>`;
}

function render(date: string, totals: Totals, part: MessageItem[], partLabel: string): string {
  const out = [`## 📅 合同到期提醒 · ${date}${partLabel}`, `今日共 ${totals.total} 份合同需要处理：已过期 ${totals.overdue} 份，快到期 ${totals.dueSoon} 份`];
  const over = part.filter((i) => i.category === 'overdue');
  const soon = part.filter((i) => i.category === 'due_soon');
  // 汇总行写当天整份清单；小标题写本条下面实际列出的条数（重试或拆分时只列出一部分）
  if (over.length) out.push(`**已过期（${over.length}）**`, ...over.map(line));
  if (soon.length) out.push(`**快到期（${soon.length}）**`, ...soon.map(line));
  out.push(FOOTER);
  return out.join('\n');
}

const bytes = (s: string) => Buffer.byteLength(s, 'utf8');

/**
 * 生成当天的群消息（FR-028、FR-029、LF-011）。items 须已按清单顺序排好（已过期在前）。
 * 超过上限时按顺序拆成多条，每份合同只出现在一条中，标题带“（第 x/y 条）”。
 */
export function buildMessages(date: string, items: MessageItem[], totals: Totals, limit = SPLIT_LIMIT_BYTES): BuiltMessage[] {
  if (items.length === 0) return [];
  const single = render(date, totals, items, '');
  if (bytes(single) <= limit) return [{ content: single, contractIds: items.map((i) => i.contractId) }];

  // 以最长的编号占位估算，保证填入真实编号后不超限
  const placeholder = '（第 999/999 条）';
  const parts: MessageItem[][] = [];
  let cur: MessageItem[] = [];
  for (const it of items) {
    const tryPart = [...cur, it];
    if (cur.length > 0 && bytes(render(date, totals, tryPart, placeholder)) > limit) {
      parts.push(cur);
      cur = [it];
    } else {
      cur = tryPart;
    }
  }
  if (cur.length) parts.push(cur);
  return parts.map((p, i) => ({
    content: render(date, totals, p, `（第 ${i + 1}/${parts.length} 条）`),
    contractIds: p.map((x) => x.contractId),
  }));
}

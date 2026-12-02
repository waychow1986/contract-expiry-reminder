import { describe, expect, it } from 'vitest';
import { buildMessages, escapeMarkdown, type MessageItem } from '../../src/wecom/format-message.js';

const items: MessageItem[] = [
  { contractId: 1, name: '办公楼租赁合同', counterparty: '上海华茂置业有限公司', owner: '王敏', dueDate: '2026-11-20', category: 'overdue', days: 11 },
  { contractId: 2, name: '打印机租赁及维保合同', counterparty: '上海印通办公设备有限公司', owner: '李娜', dueDate: '2026-11-28', category: 'overdue', days: 3 },
  { contractId: 3, name: '云服务器采购合同', counterparty: '杭州云启科技有限公司', owner: '张伟', dueDate: '2026-12-01', category: 'due_soon', days: 0 },
];
const bytes = (s: string) => Buffer.byteLength(s, 'utf8');

describe('群消息格式（AC5、FR-028、LF-011）', () => {
  it('单条消息：标题、汇总、分组、每行字段与末行提示', () => {
    const msgs = buildMessages('2026-12-01', items, { total: 3, overdue: 2, dueSoon: 1 });
    expect(msgs).toHaveLength(1);
    expect(msgs[0].contractIds).toEqual([1, 2, 3]);
    expect(msgs[0].content).toBe([
      '## 📅 合同到期提醒 · 2026-12-01',
      '今日共 3 份合同需要处理：已过期 2 份，快到期 1 份',
      '**已过期（2）**',
      '• **办公楼租赁合同**｜上海华茂置业有限公司｜负责人：王敏｜到期：2026-11-20｜<font color="warning">已过期（已过 11 天）</font>',
      '• **打印机租赁及维保合同**｜上海印通办公设备有限公司｜负责人：李娜｜到期：2026-11-28｜<font color="warning">已过期（已过 3 天）</font>',
      '**快到期（1）**',
      '• **云服务器采购合同**｜杭州云启科技有限公司｜负责人：张伟｜到期：2026-12-01｜<font color="comment">快到期（还剩 0 天）</font>',
      '> 处理完成后请在“合同到期提醒”系统中标记为已处理。',
    ].join('\n'));
    expect(msgs[0].content).not.toMatch(/@|https?:\/\//);
  });

  it('只有一组时不出现另一组标题', () => {
    const msgs = buildMessages('2026-12-01', [items[2]], { total: 1, overdue: 0, dueSoon: 1 });
    expect(msgs[0].content).not.toContain('已过期（');
  });

  it('转义用户文字中的 Markdown 符号、尖括号与换行（D-7）', () => {
    expect(escapeMarkdown('a*b_c`d[e]f#g\\h')).toBe('a\\*b\\_c\\`d\\[e\\]f\\#g\\\\h');
    expect(escapeMarkdown('<font color="x">&\n第二行')).toBe('&lt;font color="x"&gt;&amp; 第二行');
    const msgs = buildMessages('2026-12-01', [{ ...items[0], name: '**加粗**<b>' }], { total: 1, overdue: 1, dueSoon: 0 });
    expect(msgs[0].content).toContain('• **\\*\\*加粗\\*\\*&lt;b&gt;**｜');
  });

  it('超过 4000 字节时拆分，标“第 x/y 条”，每份合同只出现一次，每条不超过 4096 字节', () => {
    const many: MessageItem[] = Array.from({ length: 60 }, (_, i) => ({
      contractId: i + 1, name: `长名称合同`.repeat(8) + i, counterparty: '某某某某有限公司'.repeat(4), owner: '王敏',
      dueDate: '2026-11-20', category: i < 30 ? 'overdue' : 'due_soon', days: i < 30 ? 30 - i : i - 30,
    }));
    const msgs = buildMessages('2026-12-01', many, { total: 60, overdue: 30, dueSoon: 30 });
    expect(msgs.length).toBeGreaterThan(1);
    const y = msgs.length;
    msgs.forEach((m, i) => {
      expect(bytes(m.content)).toBeLessThanOrEqual(4000);
      expect(m.content.split('\n')[0]).toBe(`## 📅 合同到期提醒 · 2026-12-01（第 ${i + 1}/${y} 条）`);
      expect(m.content.split('\n')[1]).toBe('今日共 60 份合同需要处理：已过期 30 份，快到期 30 份');
      expect(m.content.endsWith('> 处理完成后请在“合同到期提醒”系统中标记为已处理。')).toBe(true);
      const lines = m.content.split('\n').filter((l) => l.startsWith('• '));
      expect(lines).toHaveLength(m.contractIds.length);
    });
    const all = msgs.flatMap((m) => m.contractIds);
    expect(all).toEqual(many.map((x) => x.contractId));
    expect(new Set(all).size).toBe(60);
    // 组标题只在本条含该组时出现，括号中的数字等于本条下面实际列出的条数（验收退回意见 2）
    for (const m of msgs) {
      const ls = m.content.split('\n');
      const nOver = ls.filter((l) => l.includes('已过期（已过')).length;
      const nSoon = ls.filter((l) => l.includes('快到期（还剩')).length;
      expect(ls.includes(`**已过期（${nOver}）**`)).toBe(nOver > 0);
      expect(ls.includes(`**快到期（${nSoon}）**`)).toBe(nSoon > 0);
      expect(ls.filter((l) => /^\*\*(已过期|快到期)（\d+）\*\*$/.test(l))).toHaveLength((nOver > 0 ? 1 : 0) + (nSoon > 0 ? 1 : 0));
    }
  });

  it('重试只发清单的一部分时：小标题数字等于下面列出的条数，汇总行仍写整份清单（验收退回意见 2）', () => {
    const soon: MessageItem[] = [
      { contractId: 11, name: '快到期甲', counterparty: '甲公司', owner: '王敏', dueDate: '2026-12-03', category: 'due_soon', days: 2 },
      { contractId: 12, name: '快到期乙', counterparty: '乙公司', owner: '李娜', dueDate: '2026-12-05', category: 'due_soon', days: 4 },
    ];
    const msgs = buildMessages('2026-12-01', [items[1], ...soon], { total: 5, overdue: 2, dueSoon: 3 });
    const ls = msgs[0].content.split('\n');
    expect(ls[1]).toBe('今日共 5 份合同需要处理：已过期 2 份，快到期 3 份');
    expect(ls).toContain('**已过期（1）**');
    expect(ls).toContain('**快到期（2）**');
    expect(msgs[0].content).not.toContain('**快到期（3）**');
    expect(msgs[0].content).not.toContain('**已过期（2）**');
  });
});

import { pinyin } from 'pinyin-pro';

/**
 * 合同名称的排序键（编码计划 §2；规格 FR-002、A1～A4）。
 *
 * 键为纯 ASCII，按字节比较（数据库列 COLLATE "C"）。每个字符生成一个“字元”，字元后接空格作结束符：
 * - 汉字：无声调小写拼音（逐字取常用读音，ü 写作 v）；字典里没有的生僻字：`~` + 6 位十六进制码点（排在字母之后）
 * - 拉丁字母：去掉附加符号后的小写字母
 * - 数字：数字本身
 * - 其他字符：`!` + 6 位十六进制码点（排在数字之前）
 *
 * 注意：键是存进 contracts.name_sort_key 的派生数据。修改本规则或升级 pinyin-pro 时，
 * 须在新迁移中把 name_sort_key 置空，让服务启动时的补算重新计算（plan RK3）。
 */
export function nameSortKey(name: string): string {
  let key = '';
  for (const ch of name.normalize('NFKC')) key += unit(ch) + ' ';
  return key;
}

const hex = (ch: string) => (ch.codePointAt(0) ?? 0).toString(16).padStart(6, '0');

function unit(ch: string): string {
  if (/^[0-9]$/.test(ch)) return ch;
  if (/^\p{Script=Han}$/u.test(ch)) {
    const py = pinyin(ch, { toneType: 'none', type: 'array', v: true })[0]?.toLowerCase() ?? '';
    return /^[a-z]+$/.test(py) ? py : `~${hex(ch)}`;
  }
  if (/^\p{Script=Latin}$/u.test(ch)) {
    const base = ch.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
    if (/^[a-z]+$/.test(base)) return base;
  }
  return `!${hex(ch)}`;
}

import { describe, expect, it } from 'vitest';
import { nameSortKey } from '../../src/domain/name-sort-key.js';

const before = (a: string, b: string) => expect(nameSortKey(a) < nameSortKey(b), `${a} < ${b}`).toBe(true);
const same = (a: string, b: string) => expect(nameSortKey(a)).toBe(nameSortKey(b));

describe('nameSortKey（plan §2，FR-002、A1～A4）', () => {
  it('汉字按无声调拼音比较', () => {
    before('安徽服务合同', '北京采购合同');
    expect(nameSortKey('安')).toBe('an ');
  });

  it('英文字母不区分大小写，与拼音一起按字母顺序', () => {
    before('Contract a', 'contract B');
    same('Contract a', 'contract a');
    before('a', '安');
    same('阿', 'a');
    before('Contract', '昌平');
  });

  it('数字在字母之前，其他符号在数字之前', () => {
    before('2号合同', 'A合同');
    before('-合同', '2号合同');
    before(' 合同', '0合同');
    before('（合同', '9合同');
  });

  it('全角与半角视为相同', () => {
    same('Ａ合同', 'A合同');
    same('２号', '2号');
  });

  it('前面都相同时较短的在前', () => {
    before('安', '安徽');
  });

  it('同音字视为相同（A4）', () => {
    same('安', '鞍');
    same('鞍山合同', '安山合同');
  });

  it('多音字取该字最常用的读音（A2）', () => {
    expect(nameSortKey('重')).toBe('zhong ');
    expect(nameSortKey('行')).toBe('xing ');
    expect(nameSortKey('长')).toBe('chang ');
    expect(nameSortKey('绿')).toBe('lv ');
    before('重庆合同', '最合同'); // zhong < zui
  });

  it('带附加符号的拉丁字母按去掉符号后的字母比较（D2）', () => {
    same('é', 'E');
  });

  it('无拼音的生僻汉字排在所有字母之后（D1）', () => {
    before('z', '𪚥');
    before('zhuang', '𪚥');
  });

  it('键只含 ASCII', () => {
    for (const n of ['安徽服务合同', 'Ａ（甲）—合同№1', '𪚥', 'café', '😀']) expect(nameSortKey(n)).toMatch(/^[\x20-\x7e]*$/);
  });
});

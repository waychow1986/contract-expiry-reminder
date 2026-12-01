import { describe, expect, it } from 'vitest';
import { classifyNetworkError, classifyResponse, failureReasonText } from '../../src/wecom/wecom-errors.js';

describe('企业微信发送结果归类（AC9、SEC-1）', () => {
  it.each(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'ECONNRESET', 'CERT_HAS_EXPIRED', undefined])(
    '请求发出前的网络错误 %s → 明确失败 UNREACHABLE', (code) => {
      expect(classifyNetworkError(code, false)).toEqual({ kind: 'failed', code: 'UNREACHABLE', wecomErrcode: null });
    });

  it('连接超时 → 明确失败 TIMEOUT', () => {
    expect(classifyNetworkError('CONNECT_TIMEOUT', false)).toEqual({ kind: 'failed', code: 'TIMEOUT', wecomErrcode: null });
  });

  it('请求已发出后等待响应超时或连接中断 → 结果不确定', () => {
    expect(classifyNetworkError('RESPONSE_TIMEOUT', true)).toEqual({ kind: 'uncertain', code: 'TIMEOUT', wecomErrcode: null });
    expect(classifyNetworkError('ECONNRESET', true)).toEqual({ kind: 'uncertain', code: 'UNREACHABLE', wecomErrcode: null });
  });

  it('HTTP 200 且 errcode 0 → 成功', () => {
    expect(classifyResponse(200, '{"errcode":0,"errmsg":"ok"}')).toEqual({ kind: 'ok', wecomErrcode: 0 });
  });

  it('errcode 45009 → RATE_LIMITED；其他非 0 → REJECTED', () => {
    expect(classifyResponse(200, '{"errcode":45009,"errmsg":"api freq out of limit"}')).toEqual({ kind: 'failed', code: 'RATE_LIMITED', wecomErrcode: 45009 });
    expect(classifyResponse(200, '{"errcode":93000,"errmsg":"invalid webhook url"}')).toEqual({ kind: 'failed', code: 'REJECTED', wecomErrcode: 93000 });
  });

  it('HTTP 非 200 → 明确失败 UNREACHABLE；无法解析 → REJECTED', () => {
    expect(classifyResponse(502, 'bad gateway')).toEqual({ kind: 'failed', code: 'UNREACHABLE', wecomErrcode: null });
    expect(classifyResponse(200, '<html>')).toEqual({ kind: 'failed', code: 'REJECTED', wecomErrcode: null });
  });

  it('失败原因文案不含地址或 key', () => {
    expect(failureReasonText('NOT_CONFIGURED', null)).toBe('群机器人地址未配置');
    expect(failureReasonText('UNREACHABLE', null)).toBe('群机器人地址暂时无法访问');
    expect(failureReasonText('TIMEOUT', null)).toBe('群机器人响应超时');
    expect(failureReasonText('RATE_LIMITED', 45009)).toBe('群机器人发送过于频繁');
    expect(failureReasonText('REJECTED', 93000)).toBe('群机器人拒绝了消息（错误码 93000）');
    expect(failureReasonText('REJECTED', null)).toBe('群机器人拒绝了消息');
  });
});

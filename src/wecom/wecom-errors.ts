export type FailureCode = 'NOT_CONFIGURED' | 'UNREACHABLE' | 'TIMEOUT' | 'RATE_LIMITED' | 'REJECTED';

export type SendResult =
  | { kind: 'ok'; wecomErrcode: number }
  | { kind: 'failed'; code: FailureCode; wecomErrcode: number | null }
  | { kind: 'uncertain'; code: FailureCode; wecomErrcode: null };

/**
 * 网络层错误的归类（plan §5.2）：请求发出之前的错误都是“明确未送达”；
 * 请求已发出、等待响应时超时或连接中断，无法知道企业微信是否已收到，是“结果不确定”。
 * 只看错误码，不看错误消息原文（其中可能带地址）。
 */
export function classifyNetworkError(code: string | undefined, requestSent: boolean): SendResult {
  const timeout = code === 'CONNECT_TIMEOUT' || code === 'RESPONSE_TIMEOUT' || code === 'ETIMEDOUT';
  if (requestSent) return { kind: 'uncertain', code: timeout ? 'TIMEOUT' : 'UNREACHABLE', wecomErrcode: null };
  return { kind: 'failed', code: timeout ? 'TIMEOUT' : 'UNREACHABLE', wecomErrcode: null };
}

export function classifyResponse(httpStatus: number, bodyText: string): SendResult {
  if (httpStatus !== 200) return { kind: 'failed', code: 'UNREACHABLE', wecomErrcode: null };
  let errcode: unknown;
  try {
    errcode = (JSON.parse(bodyText) as { errcode?: unknown }).errcode;
  } catch {
    errcode = undefined;
  }
  if (typeof errcode !== 'number') return { kind: 'failed', code: 'REJECTED', wecomErrcode: null };
  if (errcode === 0) return { kind: 'ok', wecomErrcode: 0 };
  if (errcode === 45009) return { kind: 'failed', code: 'RATE_LIMITED', wecomErrcode: errcode };
  return { kind: 'failed', code: 'REJECTED', wecomErrcode: errcode };
}

export function failureReasonText(code: string | null, wecomErrcode: number | null): string | null {
  switch (code) {
    case null: return null;
    case 'NOT_CONFIGURED': return '群机器人地址未配置';
    case 'UNREACHABLE': return '群机器人地址暂时无法访问';
    case 'TIMEOUT': return '群机器人响应超时';
    case 'RATE_LIMITED': return '群机器人发送过于频繁';
    case 'REJECTED': return wecomErrcode === null ? '群机器人拒绝了消息' : `群机器人拒绝了消息（错误码 ${wecomErrcode}）`;
    default: return '发送失败';
  }
}

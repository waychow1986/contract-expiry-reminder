import https from 'node:https';
import type { WecomConfig } from '../config.js';
import { classifyNetworkError, classifyResponse, type SendResult } from './wecom-errors.js';

export const CONNECT_TIMEOUT_MS = 5_000;
export const TOTAL_TIMEOUT_MS = 15_000;

export interface WecomSender {
  /** 未配置地址时返回 false（SA7） */
  isConfigured(): boolean;
  send(content: string): Promise<SendResult>;
}

/** 测试钩子“群机器人不可达”时的目标：真实的连接被拒（plan §6.3） */
export const UNREACHABLE_HOST = '127.0.0.1:1';

function splitHost(hostPort: string): { hostname: string; port: number } {
  const i = hostPort.lastIndexOf(':');
  if (i <= 0) return { hostname: hostPort, port: 443 };
  return { hostname: hostPort.slice(0, i), port: Number(hostPort.slice(i + 1)) || 443 };
}

/**
 * 调用企业微信群机器人 webhook（plan §3.3）。地址与 key 只在这里拼成请求，
 * 不进入日志、错误信息与返回值（SEC-1）。
 */
export class WecomClient implements WecomSender {
  constructor(
    private cfg: WecomConfig,
    private hostOverride: () => string | null = () => null,
  ) {}

  isConfigured(): boolean {
    return this.cfg.host !== '' && this.cfg.key !== '';
  }

  send(content: string): Promise<SendResult> {
    const { hostname, port } = splitHost(this.hostOverride() ?? this.cfg.host);
    const payload = Buffer.from(JSON.stringify({ msgtype: 'markdown', markdown: { content } }), 'utf8');
    return new Promise<SendResult>((resolve) => {
      let settled = false;
      let requestSent = false;
      const finish = (r: SendResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(connectTimer);
        clearTimeout(totalTimer);
        resolve(r);
      };
      const req = https.request({
        hostname,
        port,
        method: 'POST',
        path: `/cgi-bin/webhook/send?key=${encodeURIComponent(this.cfg.key)}`,
        headers: { 'content-type': 'application/json', 'content-length': payload.length },
        agent: false,
      });
      const connectTimer = setTimeout(() => {
        finish(classifyNetworkError('CONNECT_TIMEOUT', false));
        req.destroy();
      }, CONNECT_TIMEOUT_MS);
      const totalTimer = setTimeout(() => {
        finish(classifyNetworkError(requestSent ? 'RESPONSE_TIMEOUT' : 'CONNECT_TIMEOUT', requestSent));
        req.destroy();
      }, TOTAL_TIMEOUT_MS);
      req.on('socket', (socket) => {
        socket.once('secureConnect', () => clearTimeout(connectTimer));
      });
      req.on('error', (err: NodeJS.ErrnoException) => finish(classifyNetworkError(err.code, requestSent)));
      req.on('response', (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => finish(classifyResponse(res.statusCode ?? 0, Buffer.concat(chunks).toString('utf8'))));
        res.on('error', (err: NodeJS.ErrnoException) => finish(classifyNetworkError(err.code, true)));
      });
      req.end(payload, () => {
        requestSent = true;
      });
    });
  }
}

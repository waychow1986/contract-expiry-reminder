import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { ApiError, notFoundContract } from '../errors.js';
import { validateContract } from '../../domain/validate-contract.js';
import { CONTRACT_STATUSES, type ContractStatus } from '../../domain/contract-status.js';
import { toContract, PAGE_SIZE } from '../../repo/contracts-repo.js';

function parseId(raw: string): number {
  if (!/^\d{1,15}$/.test(raw)) throw notFoundContract();
  return Number(raw);
}

function parseBody(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const v = validateContract(b);
  if (!v.ok) throw new ApiError(400, 'VALIDATION_FAILED', v.message, { fields: v.fields });
  return { value: v.value, confirmDuplicate: b.confirmDuplicate === true };
}

export function contractRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { contracts, clock } = ctx;

  app.get('/api/contracts', async (req) => {
    const q = req.query as Record<string, string | undefined>;
    const kw = typeof q.q === 'string' ? q.q.trim() : '';
    let status: ContractStatus | undefined;
    if (q.status !== undefined && q.status !== '') {
      if (!CONTRACT_STATUSES.includes(q.status as ContractStatus)) throw new ApiError(400, 'INVALID_QUERY', '状态参数不正确');
      status = q.status as ContractStatus;
    }
    let page = 1;
    if (q.page !== undefined && q.page !== '') {
      if (!/^[1-9]\d{0,6}$/.test(q.page)) throw new ApiError(400, 'INVALID_QUERY', '页码参数不正确');
      page = Number(q.page);
    }
    const today = ctx.today();
    const { total, rows } = await contracts.list(today, { q: kw || undefined, status, page });
    return { total, page, pageSize: PAGE_SIZE, items: rows.map((r) => toContract(r, today)) };
  });

  app.get<{ Params: { id: string } }>('/api/contracts/:id', async (req) => {
    const row = await contracts.get(parseId(req.params.id));
    if (!row) throw notFoundContract();
    return toContract(row, ctx.today());
  });

  app.post('/api/contracts', async (req, reply) => {
    const { value, confirmDuplicate } = parseBody(req.body);
    if (!confirmDuplicate) {
      const dup = await contracts.findDuplicate(value.name, value.counterparty, null);
      if (dup) throw duplicateError(dup);
    }
    const row = await contracts.create(value, clock.now());
    ctx.logger.info({ event: 'contract_created', contractId: row.id }, 'contract created');
    reply.code(201);
    return toContract(row, ctx.today());
  });

  app.put<{ Params: { id: string } }>('/api/contracts/:id', async (req) => {
    const id = parseId(req.params.id);
    const { value, confirmDuplicate } = parseBody(req.body);
    if (!(await contracts.get(id))) throw notFoundContract();
    if (!confirmDuplicate) {
      const dup = await contracts.findDuplicate(value.name, value.counterparty, id);
      if (dup) throw duplicateError(dup);
    }
    const row = await contracts.update(id, value, clock.now());
    if (!row) throw notFoundContract();
    ctx.logger.info({ event: 'contract_updated', contractId: id }, 'contract updated');
    return toContract(row, ctx.today());
  });

  app.delete<{ Params: { id: string } }>('/api/contracts/:id', async (req, reply) => {
    const id = parseId(req.params.id);
    if (!(await contracts.delete(id))) throw notFoundContract();
    ctx.logger.info({ event: 'contract_deleted', contractId: id }, 'contract deleted');
    reply.code(204);
    return reply.send();
  });

  app.post<{ Params: { id: string } }>('/api/contracts/:id/handled', async (req) => {
    const id = parseId(req.params.id);
    const today = ctx.today();
    const row = await contracts.markHandled(id, today, clock.now());
    if (row) {
      ctx.logger.info({ event: 'contract_marked_handled', contractId: id }, 'contract marked handled');
      return toContract(row, today);
    }
    const cur = await contracts.get(id);
    if (!cur) throw notFoundContract();
    throw new ApiError(409, 'STATUS_CHANGED', '合同状态已变化', { contract: toContract(cur, today) });
  });

  app.delete<{ Params: { id: string } }>('/api/contracts/:id/handled', async (req) => {
    const id = parseId(req.params.id);
    const today = ctx.today();
    const row = await contracts.unmarkHandled(id, clock.now());
    if (row) {
      ctx.logger.info({ event: 'contract_unmarked_handled', contractId: id }, 'contract unmarked handled');
      return toContract(row, today);
    }
    const cur = await contracts.get(id);
    if (!cur) throw notFoundContract();
    throw new ApiError(409, 'STATUS_CHANGED', '合同状态已变化', { contract: toContract(cur, today) });
  });

  function duplicateError(dup: { id: number; name: string; counterparty: string; due_date: string }) {
    return new ApiError(409, 'DUPLICATE_SUSPECTED', '可能重复登记', {
      duplicate: { id: dup.id, name: dup.name, counterparty: dup.counterparty, dueDate: dup.due_date },
    });
  }
}

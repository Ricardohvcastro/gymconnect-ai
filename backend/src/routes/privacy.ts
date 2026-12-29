import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { withTenant, type Tx } from '../db.js';
import { allow, authenticate, wrap } from '../http.js';

export const privacy = Router();
export const TYPES = ['CONFIRMACAO', 'ACESSO', 'CORRECAO', 'ANONIMIZACAO', 'BLOQUEIO', 'ELIMINACAO', 'PORTABILIDADE', 'COMPARTILHAMENTO', 'REVOGACAO'] as const;
const route = (fn: (tx: Tx, tenantId: string, body: unknown, id: string) => Promise<unknown>, action?: string): RequestHandler[] => [
  authenticate, allow(['ADMIN']), wrap(async (req, res) => {
    const u = res.locals.user;
    const id = String(req.params.id ?? u.tenantId);
    res.json(await withTenant(u.tenantId, async (tx) => {
      const out = await fn(tx, u.tenantId, req.body, id);
      if (action) await tx.auditLog.create({ data: { tenantId: u.tenantId, actorId: u.id, action, targetId: id } });
      return out ?? { ok: true };
    }));
  })];
async function person(tx: Tx, id: string) {
  const c = await tx.customer.findUnique({ where: { id }, include: { memberships: true } });
  if (!c) throw Object.assign(new Error('titular'), { status: 404 });
  return c;
}

privacy.get('/privacidade', ...route(async (tx, tenantId) => ({
  requests: await tx.privacyRequest.findMany({ orderBy: { createdAt: 'desc' } }),
  months: (await tx.retention.findUnique({ where: { tenantId } }))?.months ?? null,
})));
privacy.post('/privacidade/titular/:id/solicitacao', ...route(async (tx, tenantId, body, id) => {
  const { type } = z.object({ type: z.enum(TYPES) }).parse(body);
  await person(tx, id);
  return tx.privacyRequest.create({ data: { tenantId, customerId: id, type } });
}, 'privacidade.solicitacao'));
privacy.patch('/privacidade/solicitacoes/:id', ...route(async (tx, _t, body, id) => {
  const { status } = z.object({ status: z.enum(['CONCLUIDA', 'RECUSADA']) }).parse(body);
  await tx.privacyRequest.update({ where: { id }, data: { status, closedAt: new Date() } });
}, 'privacidade.encerrar'));
privacy.post('/privacidade/titular/:id/consentimento', ...route(async (tx, tenantId, body, id) => {
  const d = z.object({ purpose: z.string().trim().min(3).max(100), granted: z.boolean() }).parse(body);
  await person(tx, id);
  return tx.consent.create({ data: { ...d, tenantId, customerId: id } }); // histórico: nunca sobrescreve
}, 'privacidade.consentimento'));
privacy.get('/privacidade/titular/:id', ...route(async (tx, _t, _b, id) => {
  const conversations = await tx.conversation.findMany({ where: { customerId: id } });
  return { cadastro: await person(tx, id), consentimentos: await tx.consent.findMany({ where: { customerId: id } }),
    mensagens: await tx.message.findMany({ where: { conversationId: { in: conversations.map((c) => c.id) }, author: { not: 'NOTA' } } }) };
}, 'privacidade.acesso'));
privacy.post('/privacidade/titular/:id/anonimizar', ...route(async (tx, _t, _b, id) => {
  const c = await person(tx, id);
  if (c.memberships.some((m) => m.status === 'ATIVA' && m.endDate > new Date())) throw Object.assign(new Error('matricula ativa'), { status: 409 });
  await tx.conversation.deleteMany({ where: { customerId: id } }); // mensagens saem em cascata
  await tx.membership.updateMany({ where: { customerId: id }, data: { cancelReason: null } });
  await tx.customer.update({ where: { id }, data: { name: 'Anonimizado', phone: `anon-${id}`, origin: null } });
}, 'privacidade.anonimizar'));
privacy.put('/privacidade/retencao', ...route(async (tx, tenantId, body) => {
  const { months } = z.object({ months: z.number().int().min(1).max(120) }).parse(body);
  await tx.retention.upsert({ where: { tenantId }, create: { tenantId, months }, update: { months } });
}, 'privacidade.retencao'));
privacy.post('/privacidade/retencao/aplicar', ...route(async (tx, tenantId) => {
  const r = await tx.retention.findUnique({ where: { tenantId } });
  if (!r) throw Object.assign(new Error('sem política'), { status: 409 });
  const limit = new Date();
  limit.setMonth(limit.getMonth() - r.months);
  return tx.message.deleteMany({ where: { createdAt: { lt: limit } } });
}, 'privacidade.expurgo'));

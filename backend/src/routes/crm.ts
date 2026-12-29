import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { withTenant, type Tx } from '../db.js';
import { allow, authenticate, wrap } from '../http.js';

export const crm = Router();
const staff = ['ADMIN'];
type User = { id: string; tenantId: string };

// toda rota roda sob RLS, com o tenant vindo da sessão
const route = (status: number, fn: (tx: Tx, user: User, body: unknown, id: string) => Promise<unknown>): RequestHandler =>
  wrap(async (req, res) => {
    const user = res.locals.user as User;
    res.status(status).json(await withTenant(user.tenantId, (tx) => fn(tx, user, req.body, String(req.params.id))));
  });
const log = (tx: Tx, u: User, action: string, targetId: string) =>
  tx.auditLog.create({ data: { tenantId: u.tenantId, actorId: u.id, action, targetId } });
const fail = (status: number) => Object.assign(new Error('regra'), { status });

const plan = z.object({ name: z.string().trim().min(2).max(60), priceCents: z.number().int().min(0).max(10_000_000), durationMonths: z.number().int().min(1).max(36) });
const contact = z.object({ name: z.string().trim().min(2).max(100), phone: z.string().transform((p) => p.replace(/\D/g, '')).pipe(z.string().min(10).max(13)), origin: z.string().trim().max(60).optional() });
// MATRICULADO fica de fora: só a matrícula confirmada define
const stage = z.enum(['NOVO', 'EM_ATENDIMENTO', 'INTERESSADO', 'AGUARDANDO', 'PERDIDO']);

const tenantOnly = allow(['ADMIN', 'COLABORADOR']);
crm.get('/planos', authenticate, tenantOnly, route(200, (tx) => tx.plan.findMany({ where: { active: true }, orderBy: { name: 'asc' } })));
crm.post('/planos', authenticate, allow(staff), route(201, async (tx, u, body) => {
  const p = await tx.plan.create({ data: { ...plan.parse(body), tenantId: u.tenantId } });
  await log(tx, u, 'plano.criar', p.id);
  return p;
}));
crm.patch('/planos/:id', authenticate, allow(staff), route(200, async (tx, u, body, id) => {
  const p = await tx.plan.update({ where: { id }, data: plan.partial().extend({ active: z.boolean().optional() }).parse(body) });
  await log(tx, u, 'plano.alterar', id);
  return p;
}));

crm.get('/contatos', authenticate, allow(staff, 'leads:read'), route(200, async (tx) => {
  const list = await tx.customer.findMany({ orderBy: { createdAt: 'desc' }, include: { memberships: { orderBy: { startDate: 'desc' }, include: { plan: { select: { name: true } } } } } });
  return list.map((c) => {
    const m = c.memberships[0];
    const situacao = !m ? 'LEAD' : m.status === 'CANCELADA' ? 'EX_ALUNO' : m.endDate < new Date() ? 'INATIVO' : 'ATIVO';
    return { ...c, situacao };
  });
}));
crm.post('/contatos', authenticate, allow(staff, 'leads:write'), route(201, async (tx, u, body) => {
  const c = await tx.customer.create({ data: { ...contact.parse(body), tenantId: u.tenantId } });
  await log(tx, u, 'contato.criar', c.id);
  return c;
}));
crm.patch('/contatos/:id', authenticate, allow(staff, 'leads:write'), route(200, async (tx, u, body, id) => {
  const data = contact.partial().extend({ stage: stage.optional() }).parse(body);
  if (data.stage && (await tx.membership.count({ where: { customerId: id } }))) throw fail(409);
  const c = await tx.customer.update({ where: { id }, data });
  await log(tx, u, 'contato.alterar', id);
  return c;
}));

// matrícula, renovação e reativação
crm.post('/contatos/:id/matricula', authenticate, allow(staff, 'matriculas:write'), route(201, async (tx, u, body, id) => {
  const { planId } = z.object({ planId: z.string().uuid() }).parse(body);
  const p = await tx.plan.findFirst({ where: { id: planId, active: true } });
  if (!p || !(await tx.customer.findUnique({ where: { id } }))) throw fail(404);
  const old = await tx.membership.findFirst({ where: { customerId: id, status: 'ATIVA' } });
  if (old) await tx.membership.update({ where: { id: old.id }, data: { status: 'ENCERRADA' } });
  const startDate = old && old.endDate > new Date() ? old.endDate : new Date();
  const endDate = new Date(startDate);
  endDate.setUTCMonth(endDate.getUTCMonth() + p.durationMonths);
  const m = await tx.membership.create({ data: { tenantId: u.tenantId, customerId: id, planId, priceCents: p.priceCents, startDate, endDate, createdById: u.id } });
  // gera cobrança pendente: matrícula não é dinheiro recebido
  const category = old ? 'Renovação' : 'Matrícula';
  await tx.transaction.create({ data: { tenantId: u.tenantId, type: 'RECEITA', category, description: `${category}: ${p.name}`, amountCents: p.priceCents, competence: startDate, membershipId: m.id } });
  await tx.customer.update({ where: { id }, data: { stage: 'MATRICULADO' } });
  await log(tx, u, old ? 'matricula.renovar' : 'matricula.criar', m.id);
  return m;
}));
crm.post('/contatos/:id/cancelar', authenticate, allow(staff, 'matriculas:write'), route(200, async (tx, u, body, id) => {
  const { reason } = z.object({ reason: z.string().trim().max(200).optional() }).parse(body ?? {});
  await tx.transaction.updateMany({ where: { status: 'PENDENTE', membershipId: { in: (await tx.membership.findMany({ where: { customerId: id, status: 'ATIVA' }, select: { id: true } })).map((m) => m.id) } }, data: { status: 'CANCELADO' } });
  const { count } = await tx.membership.updateMany({ where: { customerId: id, status: 'ATIVA' }, data: { status: 'CANCELADA', canceledAt: new Date(), cancelReason: reason } });
  if (!count) throw fail(404);
  await log(tx, u, 'matricula.cancelar', id);
  return { ok: true };
}));

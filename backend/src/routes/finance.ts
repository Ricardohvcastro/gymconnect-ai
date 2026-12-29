import { Router } from 'express';
import { z } from 'zod';
import { withTenant, type Tx } from '../db.js';
import { allow, authenticate, wrap } from '../http.js';

export const finance = Router();
const read = [authenticate, allow(['ADMIN'], 'financeiro:read')];
const write = [authenticate, allow(['ADMIN'])];
const at = (d: string, time = '12:00:00') => new Date(`${d}T${time}-03:00`);
const day = z.string().date();
export const CATEGORIES = ['Matrícula', 'Renovação', 'Operacional', 'IA', 'Atendimento', 'Aquisição de clientes', 'Outros'] as const;
const entry = z.object({ type: z.enum(['RECEITA', 'DESPESA', 'REEMBOLSO']), category: z.enum(CATEGORIES), description: z.string().trim().min(2).max(120),
  amountCents: z.number().int().positive().max(100_000_000), competence: day });

async function summary(tx: Tx, gte: Date, lte: Date) {
  const range = { gte, lte };
  const t = await tx.transaction.findMany({ where: { status: { not: 'CANCELADO' }, OR: [{ competence: range }, { paidAt: range }] } });
  const inside = (d: Date | null) => !!d && d >= gte && d <= lte;
  const sum = (f: (x: (typeof t)[number]) => boolean) => t.filter(f).reduce((s, x) => s + x.amountCents, 0);
  const revenue = sum((x) => x.type === 'RECEITA' && inside(x.competence)) - sum((x) => x.type === 'REEMBOLSO' && inside(x.competence));
  const operating = revenue - sum((x) => x.type === 'DESPESA' && x.category !== 'Outros' && inside(x.competence));
  const started = await tx.membership.findMany({ where: { startDate: range } });
  const contracted = started.reduce((s, m) => s + m.priceCents, 0);
  const all = await tx.membership.findMany({ include: { plan: true } });
  const monthly = (m: (typeof all)[number]) => m.priceCents / m.plan.durationMonths;
  const left = (m: (typeof all)[number], from: Date) => Math.max(0, (m.endDate.getTime() - Math.max(from.getTime(), m.startDate.getTime())) / (30.44 * 864e5));
  const now = new Date();
  const active = all.filter((m) => m.status === 'ATIVA' && m.startDate <= now && m.endDate > now);
  return {
    'Receita contratada': contracted,
    'Receita recebida': sum((x) => x.type === 'RECEITA' && x.status === 'PAGO' && inside(x.paidAt)) - sum((x) => x.type === 'REEMBOLSO' && x.status === 'PAGO' && inside(x.paidAt)),
    'A receber': sum((x) => x.type === 'RECEITA' && x.status === 'PENDENTE' && inside(x.competence)),
    'Receita de renovações': sum((x) => x.type === 'RECEITA' && x.category === 'Renovação' && inside(x.competence)),
    'Recorrente mensal (hoje)': Math.round(active.reduce((s, m) => s + monthly(m), 0)),
    'Projeção 3 meses': Math.round(active.reduce((s, m) => s + monthly(m) * Math.min(3, left(m, now)), 0)),
    'Perdida por cancelamentos (estimada)': Math.round(all.filter((m) => inside(m.canceledAt)).reduce((s, m) => s + monthly(m) * left(m, m.canceledAt!), 0)),
    'Despesas': sum((x) => x.type === 'DESPESA' && inside(x.competence)),
    'Resultado operacional estimado': operating,
    'Resultado líquido estimado': operating - sum((x) => x.type === 'DESPESA' && x.category === 'Outros' && inside(x.competence)),
    'Ticket médio': started.length ? Math.round(contracted / started.length) : 0,
  };
}

finance.get('/financeiro', ...read, wrap(async (req, res) => {
  const { de, ate } = z.object({ de: day, ate: day }).parse(req.query);
  const gte = at(de, '00:00:00'), lte = at(ate, '23:59:59.999');
  const length = lte.getTime() - gte.getTime();
  res.json(await withTenant(res.locals.user.tenantId, async (tx) => ({
    atual: await summary(tx, gte, lte),
    anterior: await summary(tx, new Date(gte.getTime() - length - 1), new Date(gte.getTime() - 1)),
    lancamentos: await tx.transaction.findMany({ where: { competence: { gte, lte } }, orderBy: { competence: 'desc' } }),
  })));
}));

finance.post('/financeiro', ...write, wrap(async (req, res) => {
  const d = entry.parse(req.body);
  const { id, tenantId } = res.locals.user;
  res.status(201).json(await withTenant(tenantId, async (tx) => {
    const t = await tx.transaction.create({ data: { ...d, tenantId, competence: at(d.competence) } });
    await tx.auditLog.create({ data: { tenantId, actorId: id, action: 'financeiro.criar', targetId: t.id } });
    return t;
  }));
}));

// lançamentos não são apagados, apenas mudam de status
finance.patch('/financeiro/:id', ...write, wrap(async (req, res) => {
  const { status } = z.object({ status: z.enum(['PAGO', 'CANCELADO']) }).parse(req.body);
  const { id: actorId, tenantId } = res.locals.user;
  const id = String(req.params.id);
  const ok = await withTenant(tenantId, async (tx) => {
    const { count } = await tx.transaction.updateMany({ where: { id, status: 'PENDENTE' }, data: { status, paidAt: status === 'PAGO' ? new Date() : null } });
    if (count) await tx.auditLog.create({ data: { tenantId, actorId, action: `financeiro.${status.toLowerCase()}`, targetId: id } });
    return count;
  });
  res.sendStatus(ok ? 204 : 404);
}));

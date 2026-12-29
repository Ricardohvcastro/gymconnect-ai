import { Router } from 'express';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { withTenant } from '../db.js';
import { allow, authenticate, wrap } from '../http.js';

export const reports = Router();
const guard = [authenticate, allow(['ADMIN'], 'relatorios:read')];
const day = z.string().date();

function period(q: unknown) {
  const { de, ate } = z.object({ de: day, ate: day }).parse(q);
  // limites no horário de Brasília/Recife (UTC-3)
  return { gte: new Date(`${de}T00:00:00-03:00`), lte: new Date(`${ate}T23:59:59.999-03:00`) };
}
const month = (d: Date) => d.toLocaleDateString('pt-BR', { month: '2-digit', year: 'numeric', timeZone: 'America/Recife' });
const date = (d: Date | null) => d?.toLocaleDateString('pt-BR', { timeZone: 'America/Recife' }) ?? '';
function count<T>(list: T[], key: (i: T) => string) {
  const out: Record<string, number> = {};
  for (const i of list) out[key(i)] = (out[key(i)] ?? 0) + 1;
  return out;
}

reports.get('/indicadores', ...guard, wrap(async (req, res) => {
  const range = period(req.query);
  res.json(await withTenant(res.locals.user.tenantId, async (tx) => {
    const leads = await tx.customer.findMany({ where: { createdAt: range }, include: { memberships: { select: { id: true } } } });
    const started = await tx.membership.findMany({ where: { startDate: range } });
    const canceled = await tx.membership.findMany({ where: { canceledAt: range } });
    const msgs = await tx.message.findMany({ where: { createdAt: range, author: { not: 'NOTA' } }, orderBy: { createdAt: 'asc' }, select: { conversationId: true, author: true, createdAt: true } });
    const ids = [...new Set(msgs.map((m) => m.conversationId))];
    const asked = new Map<string, Date>();
    const waits = new Map<string, number>();
    const last = new Map<string, string>();
    for (const m of msgs) {
      last.set(m.conversationId, m.author);
      if (m.author === 'CLIENTE') { if (!asked.has(m.conversationId)) asked.set(m.conversationId, m.createdAt); }
      else if (asked.has(m.conversationId) && !waits.has(m.conversationId)) waits.set(m.conversationId, (m.createdAt.getTime() - asked.get(m.conversationId)!.getTime()) / 1000);
    }
    const human = await tx.conversation.findMany({ where: { id: { in: ids }, mode: 'HUMANO' }, select: { id: true } });
    const active = await tx.membership.count({ where: { status: 'ATIVA', endDate: { gte: new Date() } } });
    const w = [...waits.values()];
    return {
      cards: {
        'Novos contatos': leads.length,
        'Interessados': leads.filter((l) => l.stage === 'INTERESSADO').length,
        'Matrículas e renovações': started.length,
        'Cancelamentos': canceled.length,
        'Alunos ativos hoje': active,
        'Conversão dos novos contatos (%)': leads.length ? Math.round((leads.filter((l) => l.memberships.length).length / leads.length) * 1000) / 10 : 0,
        'Conversas no período': ids.length,
        'Respondidas pela IA': new Set(msgs.filter((m) => m.author === 'IA').map((m) => m.conversationId)).size,
        'Com atendimento humano': human.length,
        'Aguardando resposta': [...last.values()].filter((a) => a === 'CLIENTE').length,
        'Tempo médio da 1ª resposta (s)': w.length ? Math.round(w.reduce((a, b) => a + b, 0) / w.length) : 0,
      },
      charts: {
        'Matrículas por mês': count([...started].sort((a, b) => a.startDate.getTime() - b.startDate.getTime()), (m) => month(m.startDate)),
        'Cancelamentos por mês': count([...canceled].sort((a, b) => a.canceledAt!.getTime() - b.canceledAt!.getTime()), (m) => month(m.canceledAt!)),
        'Origem dos contatos': count(leads, (l) => l.origin || 'Não informada'),
      },
    };
  }));
}));

// texto iniciado por =, +, - ou @ viraria fórmula na planilha
const safe = (v: unknown) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
const csv = (v: unknown) => `"${String(safe(v)).replace(/"/g, '""')}"`;

reports.get('/exportar/:tipo', ...guard, wrap(async (req, res) => {
  const tipo = z.enum(['leads', 'matriculas', 'cancelamentos', 'atendimento']).parse(req.params.tipo);
  const format = z.enum(['csv', 'xlsx']).parse(req.query.formato ?? 'csv');
  const range = period(req.query);
  const { id, tenantId } = res.locals.user;
  const rows: unknown[][] = await withTenant(tenantId, async (tx) => {
    await tx.auditLog.create({ data: { tenantId, actorId: id, action: `exportar.${tipo}.${format}`, targetId: tenantId } });
    if (tipo === 'leads') return [['Nome', 'Telefone', 'Origem', 'Etapa', 'Cadastro'],
      ...(await tx.customer.findMany({ where: { createdAt: range } })).map((c) => [c.name, c.phone, c.origin ?? '', c.stage, date(c.createdAt)])];
    if (tipo === 'atendimento') return [['Contato', 'Modo atual', 'Mensagens no período'],
      ...await Promise.all((await tx.conversation.findMany()).map(async (c) => [
        (await tx.customer.findUnique({ where: { id: c.customerId } }))!.name, c.mode,
        await tx.message.count({ where: { conversationId: c.id, createdAt: range } })]))];
    const list = await tx.membership.findMany({ where: tipo === 'matriculas' ? { startDate: range } : { canceledAt: range }, include: { customer: true, plan: true } });
    return [['Aluno', 'Plano', 'Valor contratado', 'Início', 'Término', 'Situação', 'Cancelado em'],
      ...list.map((m) => [m.customer.name, m.plan.name, m.priceCents / 100, date(m.startDate), date(m.endDate), m.status, date(m.canceledAt)])];
  });
  res.attachment(`${tipo}.${format}`);
  if (format === 'csv') return void res.send('\ufeff' + rows.map((r) => r.map((v) => csv(typeof v === 'number' ? String(v).replace('.', ',') : v)).join(';')).join('\r\n'));
  const book = new ExcelJS.Workbook();
  book.addWorksheet(tipo).addRows(rows.map((r) => r.map(safe)));
  res.send(Buffer.from(await book.xlsx.writeBuffer()));
}));

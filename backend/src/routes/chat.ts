import { Router } from 'express';
import { z } from 'zod';
import { withTenant, type Tx } from '../db.js';
import { allow, authenticate, wrap } from '../http.js';
import { sendText } from '../whatsapp.js';
import { generate, pricesAreKnown, type Turn } from '../ai/provider.js';

export const chat = Router();
const FALLBACK = 'Não tenho essa informação agora. Vou chamar alguém da equipe para ajudar você.';
const config = z.object({ agentName: z.string().trim().min(2).max(40), tone: z.string().trim().max(100), info: z.string().max(5000) });

chat.get('/agente', authenticate, allow(['ADMIN']), wrap(async (_q, res) => {
  const { tenantId } = res.locals.user;
  res.json(await withTenant(tenantId, (tx) => tx.aiConfig.upsert({ where: { tenantId }, create: { tenantId }, update: {} })));
}));
chat.put('/agente', authenticate, allow(['ADMIN']), wrap(async (req, res) => {
  const d = config.parse(req.body);
  const { id, tenantId } = res.locals.user;
  res.json(await withTenant(tenantId, async (tx) => {
    await tx.auditLog.create({ data: { tenantId, actorId: id, action: 'agente.alterar', targetId: tenantId } });
    return tx.aiConfig.upsert({ where: { tenantId }, create: { tenantId, ...d }, update: d });
  }));
}));

export async function open(tx: Tx, tenantId: string, customerId: string) {
  if (!(await tx.customer.findUnique({ where: { id: customerId } }))) throw Object.assign(new Error('contato'), { status: 404 });
  return tx.conversation.upsert({ where: { tenantId_customerId: { tenantId, customerId } }, create: { tenantId, customerId }, update: {} });
}
const view = (tx: Tx, id: string) => tx.conversation.findUnique({ where: { id } }).then(async (c) => ({
  mode: c!.mode, messages: await tx.message.findMany({ where: { conversationId: id }, orderBy: { createdAt: 'asc' } }) }));

chat.get('/conversas/:customerId', authenticate, allow(['ADMIN'], 'conversas:read'), wrap(async (req, res) => {
  const { tenantId } = res.locals.user;
  res.json(await withTenant(tenantId, async (tx) => view(tx, (await open(tx, tenantId, String(req.params.customerId))).id)));
}));
chat.patch('/conversas/:customerId', authenticate, allow(['ADMIN'], 'conversas:assumir'), wrap(async (req, res) => {
  const { mode } = z.object({ mode: z.enum(['IA', 'HUMANO']) }).parse(req.body);
  const { tenantId } = res.locals.user;
  res.json(await withTenant(tenantId, async (tx) => {
    const c = await open(tx, tenantId, String(req.params.customerId));
    await tx.conversation.update({ where: { id: c.id }, data: { mode } });
    return view(tx, c.id);
  }));
}));

// author CLIENTE é o simulador (o WhatsApp entra na Etapa 5)
chat.post('/conversas/:customerId/mensagens', authenticate, allow(['ADMIN'], 'conversas:assumir'), wrap(async (req, res) => {
  const { text, author } = z.object({ text: z.string().trim().min(1).max(1000), author: z.enum(['CLIENTE', 'EQUIPE', 'NOTA']) }).parse(req.body);
  const { tenantId } = res.locals.user;
  const customerId = String(req.params.customerId);
  const ctx = await withTenant(tenantId, async (tx) => {
    const c = await open(tx, tenantId, customerId);
    const m = await tx.message.create({ data: { tenantId, conversationId: c.id, author, text } });
    if (author === 'EQUIPE') await tx.conversation.update({ where: { id: c.id }, data: { mode: 'HUMANO' } });
    if (author === 'CLIENTE') await tx.customer.updateMany({ where: { id: customerId, stage: 'NOVO' }, data: { stage: 'EM_ATENDIMENTO' } });
    return { id: c.id, messageId: m.id };
  });
  if (author === 'CLIENTE') await answer(tenantId, ctx.id);
  if (author === 'EQUIPE') {
    const to = await withTenant(tenantId, async (tx) => {
      const last = await tx.message.findFirst({ where: { conversationId: ctx.id, author: 'CLIENTE', externalId: { not: null } }, orderBy: { createdAt: 'desc' } });
      const c = await tx.customer.findUnique({ where: { id: customerId } });
      return last && { phone: c!.phone, open: Date.now() - last.createdAt.getTime() < 864e5 };
    });
    // fora da janela de 24 h a Meta exige modelo aprovado
    const delivery = !to ? 'SIMULADA' : to.open ? await sendText(tenantId, to.phone, text) : 'FALHOU';
    await withTenant(tenantId, (tx) => tx.message.update({ where: { id: ctx.messageId }, data: { delivery } }));
  }
  res.status(201).json(await withTenant(tenantId, (tx) => view(tx, ctx.id)));
}));

/** Gera e entrega a resposta da IA, se a conversa estiver no modo IA. */
export async function answer(tenantId: string, conversationId: string, to?: string) {
  const ctx = await withTenant(tenantId, async (tx) => {
    const c = await tx.conversation.findUnique({ where: { id: conversationId } });
    if (c?.mode !== 'IA') return null;
    return {
      id: c.id,
      cfg: await tx.aiConfig.findUnique({ where: { tenantId } }),
      plans: await tx.plan.findMany({ where: { active: true } }),
      history: await tx.message.findMany({ where: { conversationId: c.id, author: { not: 'NOTA' } }, orderBy: { createdAt: 'desc' }, take: 20 }),
    };
  });
  if (!ctx) return;
    const plans = ctx.plans!.map((p) => `${p.name}: R$ ${(p.priceCents / 100).toFixed(2).replace('.', ',')} (${p.durationMonths} mês/meses)`).join('\n') || 'nenhum plano cadastrado';
    const source = `PLANOS:\n${plans}\nINFORMAÇÕES:\n${ctx.cfg?.info ?? ''}`;
    const system = `Você é ${ctx.cfg?.agentName ?? 'Assistente'}, atendente virtual de uma academia. Tom: ${ctx.cfg?.tone ?? 'cordial'}. Responda em português, de forma curta.
Use somente os dados abaixo sobre a academia. Não invente preços, horários, descontos ou condições. Não peça dados de saúde.
Se faltar a informação ou o cliente pedir uma pessoa, responda apenas [HUMANO].\n${source}`;
    const turns: Turn[] = ctx.history.reverse().map((m) => ({ role: m.author === 'CLIENTE' ? 'user' : 'assistant', content: m.text }));
    while (turns[0]?.role === 'assistant') turns.shift();
    let reply = '';
    try { reply = await generate(system, turns, `Planos:\n${plans}`); }
    catch (e) { console.error((e as Error).message); }
    const handoff = !reply || reply.includes('[HUMANO]') || !pricesAreKnown(reply, source);
    const sent = await withTenant(tenantId, async (tx) => {
      // se alguém assumiu enquanto a IA gerava, a resposta é descartada
      const { count } = await tx.conversation.updateMany({ where: { id: ctx.id, mode: 'IA' }, data: { mode: handoff ? 'HUMANO' : 'IA' } });
      if (count) return tx.message.create({ data: { tenantId, conversationId: ctx.id, author: 'IA', text: handoff ? FALLBACK : reply } });
    });
  if (sent && to) {
    const delivery = await sendText(tenantId, to, sent.text);
    await withTenant(tenantId, (tx) => tx.message.update({ where: { id: sent.id }, data: { delivery } }));
  }
}

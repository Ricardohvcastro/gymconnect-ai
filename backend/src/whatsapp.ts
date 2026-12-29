import { createHmac, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { db, withTenant } from './db.js';
import { wrap } from './http.js';
import { answer, open } from './routes/chat.js';

export function validSignature(raw: Buffer, header = '') {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) return false;
  const a = Buffer.from(header);
  const b = Buffer.from('sha256=' + createHmac('sha256', secret).update(raw).digest('hex'));
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Retorna o estado da entrega. Sem credenciais, apenas simula. */
export async function sendText(tenantId: string, to: string, body: string): Promise<'ENVIADA' | 'SIMULADA' | 'FALHOU'> {
  const { WHATSAPP_TOKEN: token, WHATSAPP_API_VERSION: version } = process.env;
  const i = await db.whatsappIntegration.findUnique({ where: { tenantId } });
  if (!token || !version || !i) return 'SIMULADA';
  for (let t = 1; t <= 3; t++) {
    try {
      const r = await fetch(`https://graph.facebook.com/${version}/${i.phoneNumberId}/messages`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body } }),
        signal: AbortSignal.timeout(15_000),
      });
      if (r.ok) return 'ENVIADA';
      console.error(`WhatsApp ${r.status}`);
      if (r.status !== 429 && r.status !== 503) break;
    } catch { console.error('WhatsApp sem resposta'); break; } // repetir aqui poderia duplicar
    await new Promise((ok) => setTimeout(ok, t * 1000));
  }
  return 'FALHOU';
}

// variações: com ou sem 55 e nono dígito
function phones(from: string) {
  const local = from.replace(/^55/, '');
  const rest = local.slice(2);
  const other = rest.length === 8 ? local.slice(0, 2) + '9' + rest : local.slice(0, 2) + rest.slice(1);
  return [from, local, other, '55' + other];
}

type Incoming = { id: string; from: string; type: string; text?: { body: string } };
async function handle(phoneNumberId: string, m: Incoming, name: string) {
  const i = await db.whatsappIntegration.findUnique({ where: { phoneNumberId } });
  if (!i || !(await db.tenant.findFirst({ where: { id: i.tenantId, active: true } }))) return;
  const { tenantId } = i;
  const text = m.text?.body.slice(0, 1000) ?? '[mensagem não textual]';
  const saved = await withTenant(tenantId, async (tx) => {
    const c = (await tx.customer.findFirst({ where: { phone: { in: phones(m.from) } } }))
      ?? (await tx.customer.create({ data: { tenantId, name: name.slice(0, 100), phone: m.from, origin: 'WhatsApp' } }));
    const conv = await open(tx, tenantId, c.id);
    await tx.message.create({ data: { tenantId, conversationId: conv.id, author: 'CLIENTE', text, externalId: m.id } });
    await tx.customer.updateMany({ where: { id: c.id, stage: 'NOVO' }, data: { stage: 'EM_ATENDIMENTO' } });
    if (m.type !== 'text') await tx.conversation.update({ where: { id: conv.id }, data: { mode: 'HUMANO' } });
    return conv.id;
  }).catch((e) => { if (e.code === 'P2002') return null; throw e; }); // reenvio da Meta
  if (saved && m.type === 'text') await answer(tenantId, saved, m.from);
}

const jobs = new Set<Promise<unknown>>();
export const idle = () => Promise.all(jobs);

export const webhook = Router();
webhook.get('/', (req, res) => {
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (token && req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === token)
    return void res.type('text/plain').send(String(req.query['hub.challenge']));
  res.sendStatus(403);
});
webhook.post('/', wrap(async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !validSignature(req.body, req.header('x-hub-signature-256'))) return void res.sendStatus(401);
  const data = JSON.parse(req.body.toString());
  res.sendStatus(200);
  for (const change of (data.entry ?? []).flatMap((e: any) => e.changes ?? [])) {
    const v = change.value;
    for (const m of v?.messages ?? []) {
      const job: Promise<unknown> = handle(v.metadata.phone_number_id, m, v.contacts?.[0]?.profile?.name ?? 'Contato WhatsApp')
        .catch((e) => console.error('webhook', e.name)).finally(() => jobs.delete(job));
      jobs.add(job);
    }
  }
}));

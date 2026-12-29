import { afterAll, beforeAll, expect, test } from 'vitest';
import { createHmac } from 'node:crypto';
import request from 'supertest';
import { app } from '../src/app.js';
import { db } from '../src/db.js';
import { idle } from '../src/whatsapp.js';

let tenant = '';
beforeAll(async () => {
  delete process.env.AI_API_KEY; delete process.env.WHATSAPP_TOKEN;
  process.env.WHATSAPP_APP_SECRET = 'segredo-de-teste';
  await db.$executeRaw`TRUNCATE "Tenant", "User", "AuditLog" CASCADE`;
  tenant = (await db.tenant.create({ data: { name: 'a' } })).id;
  await db.whatsappIntegration.create({ data: { tenantId: tenant, phoneNumberId: '111111' } });
});
afterAll(() => db.$disconnect());

const body = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: '111111' },
  messages: [{ id: 'wamid.teste', from: '558190000000', type: 'text', text: { body: 'planos?' } }] } }] }] });
const post = (sig: string) => request(app).post('/api/webhooks/whatsapp').set('content-type', 'application/json').set('x-hub-signature-256', sig).send(body);

test('assinatura inválida é recusada', async () => {
  expect((await post('sha256=errada')).status).toBe(401);
  expect(await db.message.count()).toBe(0);
});
test('reenvio não duplica mensagem nem resposta', async () => {
  const sig = 'sha256=' + createHmac('sha256', 'segredo-de-teste').update(body).digest('hex');
  for (let i = 0; i < 2; i++) { expect((await post(sig)).status).toBe(200); await idle(); }
  const msgs = await db.message.findMany({ orderBy: { createdAt: 'asc' } });
  expect(msgs.map((m) => [m.author, m.delivery, m.tenantId])).toEqual([['CLIENTE', null, tenant], ['IA', 'SIMULADA', tenant]]);
});

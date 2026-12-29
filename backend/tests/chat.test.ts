import { afterAll, beforeAll, expect, test } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { app } from '../src/app.js';
import { db } from '../src/db.js';
import { pricesAreKnown } from '../src/ai/provider.js';

const password = 'senha-de-teste-123';
let a = '', b = '', lead = '';
const api = (m: 'get' | 'post', url: string, t: string) => request(app)[m]('/api' + url).auth(t, { type: 'bearer' });
const msg = (author: string, text: string) => api('post', `/conversas/${lead}/mensagens`, a).send({ author, text });

beforeAll(async () => {
  delete process.env.AI_API_KEY;
  await db.$executeRaw`TRUNCATE "Tenant", "User", "AuditLog" CASCADE`;
  const passwordHash = await argon2.hash(password);
  for (const l of ['a', 'b']) await db.tenant.create({ data: { name: l, users: { create: { email: `${l}@teste.local`, passwordHash } } } });
  const token = async (l: string) => (await request(app).post('/api/auth/login').send({ email: `${l}@teste.local`, password })).body.accessToken;
  a = await token('a'); b = await token('b');
  lead = (await api('post', '/contatos', a).send({ name: 'Lead', phone: '81900000000' })).body.id;
});
afterAll(() => db.$disconnect());

test('responde em modo de teste e para quando a equipe assume', async () => {
  expect((await msg('CLIENTE', 'planos?')).body.messages.at(-1).text).toContain('MODO DE TESTE');
  expect((await msg('EQUIPE', 'Oi, sou da equipe')).body.mode).toBe('HUMANO');
  expect((await msg('CLIENTE', 'ok')).body.messages.at(-1).author).toBe('CLIENTE');
});
test('outra academia não lê a conversa', async () => {
  expect((await api('get', `/conversas/${lead}`, b)).status).toBe(404);
});
test('preço não cadastrado é recusado', () => {
  expect(pricesAreKnown('Sai por R$ 119,90.', 'Mensal: R$ 119,90')).toBe(true);
  expect(pricesAreKnown('Sai por R$ 99.', 'Mensal: R$ 119,90')).toBe(false);
});

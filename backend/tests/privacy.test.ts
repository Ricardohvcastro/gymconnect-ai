import { afterAll, beforeAll, expect, test } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { app } from '../src/app.js';
import { db } from '../src/db.js';

const password = 'senha-de-teste-123';
let a = '', b = '', id = '';
const api = (m: 'get' | 'post', url: string, t: string) => request(app)[m]('/api' + url).auth(t, { type: 'bearer' });

beforeAll(async () => {
  delete process.env.AI_API_KEY;
  await db.$executeRaw`TRUNCATE "Tenant", "User", "AuditLog" CASCADE`;
  const passwordHash = await argon2.hash(password);
  for (const l of ['a', 'b']) await db.tenant.create({ data: { name: l, users: { create: { email: `${l}@teste.local`, passwordHash } } } });
  const token = async (l: string) => (await request(app).post('/api/auth/login').send({ email: `${l}@teste.local`, password })).body.accessToken;
  a = await token('a'); b = await token('b');
  id = (await api('post', '/contatos', a).send({ name: 'Titular', phone: '81900000000' })).body.id;
  await api('post', `/conversas/${id}/mensagens`, a).send({ author: 'CLIENTE', text: 'oi' });
});
afterAll(() => db.$disconnect());

test('outra academia não acessa nem anonimiza o titular', async () => {
  expect((await api('get', `/privacidade/titular/${id}`, b)).status).toBe(404);
  expect((await api('post', `/privacidade/titular/${id}/anonimizar`, b)).status).toBe(404);
});
test('acesso entrega os dados e anonimização os remove', async () => {
  expect((await api('get', `/privacidade/titular/${id}`, a)).body.mensagens.length).toBeGreaterThan(0);
  expect((await api('post', `/privacidade/titular/${id}/anonimizar`, a)).status).toBe(200);
  expect((await db.customer.findUnique({ where: { id } }))!.name).toBe('Anonimizado');
  expect(await db.message.count()).toBe(0);
});

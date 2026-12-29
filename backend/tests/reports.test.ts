import { afterAll, beforeAll, expect, test } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { app } from '../src/app.js';
import { db } from '../src/db.js';

const password = 'senha-de-teste-123';
let a = '', b = '';
const api = (m: 'get' | 'post', url: string, t: string) => request(app)[m]('/api' + url).auth(t, { type: 'bearer' });
const q = 'de=2000-01-01&ate=2999-01-01';

beforeAll(async () => {
  await db.$executeRaw`TRUNCATE "Tenant", "User", "AuditLog" CASCADE`;
  const passwordHash = await argon2.hash(password);
  for (const l of ['a', 'b']) await db.tenant.create({ data: { name: l, users: { create: { email: `${l}@teste.local`, passwordHash } } } });
  const token = async (l: string) => (await request(app).post('/api/auth/login').send({ email: `${l}@teste.local`, password })).body.accessToken;
  a = await token('a'); b = await token('b');
  await api('post', '/contatos', a).send({ name: '=SOMA(1)', phone: '81900000000' });
});
afterAll(() => db.$disconnect());

test('indicadores e exportação respeitam a academia', async () => {
  expect((await api('get', `/indicadores?${q}`, a)).body.cards['Novos contatos']).toBe(1);
  expect((await api('get', `/indicadores?${q}`, b)).body.cards['Novos contatos']).toBe(0);
  expect((await api('get', `/exportar/leads?${q}`, b)).text).not.toContain('SOMA');
});
test('CSV neutraliza fórmula e Excel é gerado', async () => {
  expect((await api('get', `/exportar/leads?${q}`, a)).text).toContain(`"'=SOMA(1)"`);
  const x = await api('get', `/exportar/leads?${q}&formato=xlsx`, a);
  expect(x.headers['content-disposition']).toContain('leads.xlsx');
  expect(x.status).toBe(200);
});

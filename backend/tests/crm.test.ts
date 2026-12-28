import { afterAll, beforeAll, expect, test } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { app } from '../src/app.js';
import { db } from '../src/db.js';

const password = 'senha-de-teste-123';
let a = '', b = '', planA = '', planB = '', lead = '';
const api = (m: 'get' | 'post' | 'patch', url: string, t: string) => request(app)[m]('/api' + url).auth(t, { type: 'bearer' });
const situacao = async () => (await api('get', '/contatos', a)).body[0].situacao;

beforeAll(async () => {
  await db.$executeRaw`TRUNCATE "Tenant", "User", "AuditLog" CASCADE`;
  const passwordHash = await argon2.hash(password);
  for (const l of ['a', 'b']) await db.tenant.create({ data: { name: l, users: { create: { email: `${l}@teste.local`, passwordHash } } } });
  const token = async (l: string) => (await request(app).post('/api/auth/login').send({ email: `${l}@teste.local`, password })).body.accessToken;
  a = await token('a'); b = await token('b');
  const plano = { name: 'Mensal', priceCents: 11990, durationMonths: 1 };
  planA = (await api('post', '/planos', a).send(plano)).body.id;
  planB = (await api('post', '/planos', b).send(plano)).body.id;
  lead = (await api('post', '/contatos', a).send({ name: 'Lead Teste', phone: '(81) 90000-0000' })).body.id;
});
afterAll(() => db.$disconnect());

test('outra academia não vê nem altera o contato', async () => {
  expect((await api('get', '/contatos', b)).body).toEqual([]);
  expect((await api('patch', `/contatos/${lead}`, b).send({ name: 'Invasor' })).status).toBe(404);
  expect((await api('post', `/contatos/${lead}/matricula`, b).send({ planId: planB })).status).toBe(404);
});
test('não usa plano de outra academia', async () => {
  expect((await api('post', `/contatos/${lead}/matricula`, a).send({ planId: planB })).status).toBe(404);
});
test('lead só vira aluno pela matrícula, e pode cancelar', async () => {
  expect((await api('patch', `/contatos/${lead}`, a).send({ stage: 'MATRICULADO' })).status).toBe(400);
  expect(await situacao()).toBe('LEAD');
  expect((await api('post', `/contatos/${lead}/matricula`, a).send({ planId: planA })).body.priceCents).toBe(11990);
  expect(await situacao()).toBe('ATIVO');
  expect((await api('post', `/contatos/${lead}/cancelar`, a).send({})).status).toBe(200);
  expect(await situacao()).toBe('EX_ALUNO');
});

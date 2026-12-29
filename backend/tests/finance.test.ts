import { afterAll, beforeAll, expect, test } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { app } from '../src/app.js';
import { db } from '../src/db.js';

const password = 'senha-de-teste-123';
let a = '', b = '';
const api = (m: 'get' | 'post' | 'patch', url: string, t: string) => request(app)[m]('/api' + url).auth(t, { type: 'bearer' });
const resumo = async () => (await api('get', '/financeiro?de=2000-01-01&ate=2999-01-01', a)).body;

beforeAll(async () => {
  await db.$executeRaw`TRUNCATE "Tenant", "User", "AuditLog" CASCADE`;
  const passwordHash = await argon2.hash(password);
  for (const l of ['a', 'b']) await db.tenant.create({ data: { name: l, users: { create: { email: `${l}@teste.local`, passwordHash } } } });
  const token = async (l: string) => (await request(app).post('/api/auth/login').send({ email: `${l}@teste.local`, password })).body.accessToken;
  a = await token('a'); b = await token('b');
  const plan = (await api('post', '/planos', a).send({ name: 'Mensal', priceCents: 10000, durationMonths: 1 })).body.id;
  const c = (await api('post', '/contatos', a).send({ name: 'Aluno', phone: '81900000000' })).body.id;
  await api('post', `/contatos/${c}/matricula`, a).send({ planId: plan });
});
afterAll(() => db.$disconnect());

test('matrícula não conta como dinheiro recebido até o pagamento', async () => {
  let r = await resumo();
  expect([r.atual['Receita contratada'], r.atual['Receita recebida'], r.atual['A receber']]).toEqual([10000, 0, 10000]);
  const id = r.lancamentos[0].id;
  expect((await api('patch', `/financeiro/${id}`, b).send({ status: 'PAGO' })).status).toBe(404);
  expect((await api('patch', `/financeiro/${id}`, a).send({ status: 'PAGO' })).status).toBe(204);
  r = await resumo();
  expect(r.atual['Receita recebida']).toBe(10000);
});
test('resultado operacional e líquido', async () => {
  for (const [category, amountCents] of [['Operacional', 3000], ['Outros', 1000]] as const)
    await api('post', '/financeiro', a).send({ type: 'DESPESA', category, description: 'teste', amountCents, competence: '2026-12-01' });
  const r = await resumo();
  expect([r.atual['Resultado operacional estimado'], r.atual['Resultado líquido estimado']]).toEqual([7000, 6000]);
});

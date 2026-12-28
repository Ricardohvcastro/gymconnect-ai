import { afterAll, beforeAll, expect, test } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { db } from '../src/db.js';

const password = 'senha-de-teste-123';
const ids: Record<string, string> = {};
const entrar = (l: string) => request(app).post('/api/auth/login').send({ email: `${l}@teste.local`, password });

beforeAll(async () => {
  await db.auditLog.deleteMany(); await db.user.deleteMany(); await db.tenant.deleteMany();
  for (const l of ['a', 'b']) {
    const t = await db.tenant.create({ data: { name: l, users: { create: { email: `${l}@teste.local`, passwordHash: await argon2.hash(password) } } }, include: { users: true } });
    ids[l] = t.id; ids['u' + l] = t.users[0]!.id;
  }
});
afterAll(() => db.$disconnect());

test('login e /me retornam a própria academia', async () => {
  const r = await entrar('a');
  const me = await request(app).get('/api/me').auth(r.body.accessToken, { type: 'bearer' });
  expect(me.body.tenant.name).toBe('a');
});
test('senha errada é negada', async () => {
  const r = await request(app).post('/api/auth/login').send({ email: 'a@teste.local', password: 'x' });
  expect(r.status).toBe(401);
});
test('token com tenant trocado é negado', async () => {
  const t = jwt.sign({ tenantId: ids.b }, process.env.JWT_SECRET!, { subject: ids.ua });
  expect((await request(app).get('/api/me').auth(t, { type: 'bearer' })).status).toBe(401);
});
test('reuso de refresh token derruba a sessão', async () => {
  const velho = (await entrar('a')).headers['set-cookie']![0]!;
  const novo = await request(app).post('/api/auth/refresh').set('Cookie', velho);
  expect(novo.status).toBe(200);
  expect((await request(app).post('/api/auth/refresh').set('Cookie', velho)).status).toBe(401);
  expect((await request(app).post('/api/auth/refresh').set('Cookie', novo.headers['set-cookie']![0]!)).status).toBe(401);
});

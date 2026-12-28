import { afterAll, beforeAll, expect, test } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { app } from '../src/app.js';
import { db, withTenant } from '../src/db.js';

const password = 'senha-de-teste-123';
const token = async (email: string) => (await request(app).post('/api/auth/login').send({ email, password })).body.accessToken as string;
const api = (m: 'get' | 'post' | 'patch', url: string, t: string) => request(app)[m](url).auth(t, { type: 'bearer' });
let root = '', a = '', b = '', colabB = '', tenantA = '';

beforeAll(async () => {
  await db.auditLog.deleteMany(); await db.user.deleteMany(); await db.tenant.deleteMany();
  await db.user.create({ data: { email: 'root@teste.local', role: 'SUPER_ADMIN', passwordHash: await argon2.hash(password) } });
  root = await token('root@teste.local');
  const nova = (l: string) => api('post', '/api/platform/academias', root).send({ name: 'Academia ' + l, adminEmail: `${l}@teste.local`, adminPassword: password });
  tenantA = (await nova('a')).body.id; await nova('b');
  a = await token('a@teste.local'); b = await token('b@teste.local');
  colabB = (await api('post', '/api/equipe', b).send({ email: 'colab@teste.local', password })).body.id;
});
afterAll(() => db.$disconnect());

test('admin só enxerga a própria equipe', async () => {
  const r = await api('get', '/api/equipe', a);
  expect(r.body.map((u: { email: string }) => u.email)).toEqual(['a@teste.local']);
});
test('admin não altera usuário de outra academia (IDOR)', async () => {
  expect((await api('patch', `/api/equipe/${colabB}`, a).send({ active: false })).status).toBe(404);
});
test('RLS filtra mesmo sem WHERE', async () => {
  expect((await withTenant(tenantA, (tx) => tx.user.findMany())).length).toBe(1);
  expect((await withTenant(tenantA, (tx) => tx.auditLog.findMany())).every((l) => l.tenantId === tenantA)).toBe(true);
});
test('colaborador respeita permissões', async () => {
  const c = await token('colab@teste.local');
  expect((await api('get', '/api/equipe', c)).status).toBe(403);
  await api('patch', `/api/equipe/${colabB}`, b).send({ permissions: ['equipe:read'] });
  expect((await api('get', '/api/equipe', c)).status).toBe(200);
  expect((await api('post', '/api/equipe', c).send({})).status).toBe(403);
});
test('super admin e academia não trocam de área', async () => {
  expect((await api('get', '/api/platform/academias', a)).status).toBe(403);
  expect((await api('get', '/api/equipe', root)).status).toBe(403);
});
test('academia bloqueada perde o acesso na hora', async () => {
  await api('patch', `/api/platform/academias/${tenantA}`, root).send({ active: false });
  expect((await api('get', '/api/equipe', a)).status).toBe(401);
});

import { Router } from 'express';
import argon2 from 'argon2';
import { z } from 'zod';
import { db } from '../db.js';
import { allow, authenticate, wrap } from '../http.js';

export const platform = Router();
platform.use(authenticate, allow(['SUPER_ADMIN']));
const fields = { id: true, name: true, active: true, createdAt: true } as const;

platform.get('/', wrap(async (_q, res) => { res.json(await db.tenant.findMany({ select: fields })); }));

platform.post('/', wrap(async (req, res) => {
  const d = z.object({ name: z.string().trim().min(2).max(100), adminEmail: z.string().email().toLowerCase(), adminPassword: z.string().min(12).max(128) }).parse(req.body);
  const passwordHash = await argon2.hash(d.adminPassword);
  const t = await db.$transaction(async (tx) => {
    const t = await tx.tenant.create({ data: { name: d.name, users: { create: { email: d.adminEmail, passwordHash } } }, select: fields });
    await tx.auditLog.create({ data: { tenantId: t.id, actorId: res.locals.user.id, action: 'academia.criar', targetId: t.id } });
    return t;
  });
  res.status(201).json(t);
}));

platform.patch('/:id', wrap(async (req, res) => {
  const { active } = z.object({ active: z.boolean() }).parse(req.body);
  const id = String(req.params.id);
  await db.$transaction([
    db.tenant.update({ where: { id }, data: { active } }),
    db.auditLog.create({ data: { tenantId: id, actorId: res.locals.user.id, action: active ? 'academia.ativar' : 'academia.bloquear', targetId: id } }),
  ]);
  res.status(204).end();
}));

platform.put('/:id/whatsapp', wrap(async (req, res) => {
  const { phoneNumberId } = z.object({ phoneNumberId: z.string().regex(/^\d{5,30}$/) }).parse(req.body);
  const tenantId = String(req.params.id);
  await db.$transaction([
    db.whatsappIntegration.upsert({ where: { tenantId }, create: { tenantId, phoneNumberId }, update: { phoneNumberId } }),
    db.auditLog.create({ data: { tenantId, actorId: res.locals.user.id, action: 'whatsapp.configurar', targetId: tenantId } }),
  ]);
  res.status(204).end();
}));

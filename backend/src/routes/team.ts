import { Router } from 'express';
import argon2 from 'argon2';
import { z } from 'zod';
import { withTenant } from '../db.js';
import { allow, authenticate, wrap } from '../http.js';

export const PERMISSIONS = ['equipe:read', 'leads:read', 'leads:write', 'matriculas:write', 'conversas:read', 'conversas:assumir', 'relatorios:read', 'financeiro:read'] as const;
const permissions = z.array(z.enum(PERMISSIONS));
const fields = { id: true, email: true, role: true, permissions: true, active: true } as const;

export const team = Router();

team.get('/equipe', authenticate, allow(['ADMIN'], 'equipe:read'), wrap(async (_q, res) => {
  res.json(await withTenant(res.locals.user.tenantId, (tx) => tx.user.findMany({ select: fields })));
}));

team.post('/equipe', authenticate, allow(['ADMIN']), wrap(async (req, res) => {
  const d = z.object({ email: z.string().email().toLowerCase(), password: z.string().min(12).max(128), permissions: permissions.default([]) }).parse(req.body);
  const passwordHash = await argon2.hash(d.password);
  const { id: actorId, tenantId } = res.locals.user;
  const u = await withTenant(tenantId, async (tx) => {
    const u = await tx.user.create({ data: { tenantId, email: d.email, passwordHash, role: 'COLABORADOR', permissions: d.permissions }, select: fields });
    await tx.auditLog.create({ data: { tenantId, actorId, action: 'usuario.criar', targetId: u.id } });
    return u;
  });
  res.status(201).json(u);
}));

team.patch('/equipe/:id', authenticate, allow(['ADMIN']), wrap(async (req, res) => {
  const data = z.strictObject({ permissions: permissions.optional(), active: z.boolean().optional() }).parse(req.body);
  const { id: actorId, tenantId } = res.locals.user;
  const id = String(req.params.id);
  const found = await withTenant(tenantId, async (tx) => {
    const { count } = await tx.user.updateMany({ where: { id, tenantId, role: 'COLABORADOR' }, data });
    if (count) await tx.auditLog.create({ data: { tenantId, actorId, action: 'usuario.alterar', targetId: id } });
    return count > 0;
  });
  if (!found) return void res.status(404).json({ erro: 'Colaborador não encontrado' });
  res.status(204).end();
}));

team.get('/auditoria', authenticate, allow(['ADMIN']), wrap(async (_q, res) => {
  res.json(await withTenant(res.locals.user.tenantId, (tx) => tx.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 100 })));
}));

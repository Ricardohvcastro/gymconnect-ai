import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { db } from './db.js';
import { secret } from './auth/service.js';

export const wrap = (h: RequestHandler): RequestHandler => (q, s, n) => Promise.resolve(h(q, s, n)).catch(n);

// relê o usuário a cada requisição: bloqueios valem na hora
export const authenticate = wrap(async (req, res, next) => {
  let c: jwt.JwtPayload;
  try {
    c = jwt.verify(req.headers.authorization?.replace('Bearer ', '') ?? '', secret(), { algorithms: ['HS256'] }) as jwt.JwtPayload;
  } catch { return void res.status(401).json({ erro: 'Não autenticado' }); }
  const u = await db.user.findUnique({ where: { id: String(c.sub) }, include: { tenant: true } });
  if (!u?.active || (u.tenantId && !u.tenant?.active) || u.tenantId !== (c.tenantId ?? null))
    return void res.status(401).json({ erro: 'Não autenticado' });
  res.locals.user = u;
  next();
});

export const allow = (roles: string[], permission?: string): RequestHandler => (_q, res, next) => {
  const u = res.locals.user;
  if (roles.includes(u.role) || (permission && u.role === 'COLABORADOR' && u.permissions.includes(permission))) return next();
  res.status(403).json({ erro: 'Sem permissão' });
};

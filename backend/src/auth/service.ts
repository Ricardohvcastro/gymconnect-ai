import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { createHash, randomBytes } from 'node:crypto';
import { db } from '../db.js';

const sha = (t: string) => createHash('sha256').update(t).digest('hex');
export const secret = () => {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) throw new Error('JWT_SECRET deve ter ao menos 32 caracteres');
  return s;
};

async function issue(u: { id: string; tenantId: string | null; role: string }) {
  const refresh = randomBytes(32).toString('base64url');
  await db.refreshToken.create({ data: { userId: u.id, tokenHash: sha(refresh), expiresAt: new Date(Date.now() + 7 * 864e5) } });
  const access = jwt.sign({ tenantId: u.tenantId, role: u.role }, secret(), { subject: u.id, expiresIn: '15m', algorithm: 'HS256' });
  return { access, refresh };
}

const dummy = argon2.hash('senha-inexistente');

export async function login(email: string, password: string) {
  const u = await db.user.findUnique({ where: { email }, include: { tenant: true } });
  const ok = await argon2.verify(u?.passwordHash ?? (await dummy), password);
  return u && ok && u.active && u.tenant?.active !== false ? issue(u) : null;
}

export async function rotate(token: string) {
  const t = await db.refreshToken.findUnique({ where: { tokenHash: sha(token) }, include: { user: { include: { tenant: true } } } });
  if (!t || t.expiresAt < new Date() || !t.user.active || t.user.tenant?.active === false) return null;
  const { count } = await db.refreshToken.updateMany({ where: { id: t.id, revokedAt: null }, data: { revokedAt: new Date() } });
  if (!count) { // reuso de token: encerra todas as sessões
    await db.refreshToken.updateMany({ where: { userId: t.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    return null;
  }
  return issue(t.user);
}

export const logout = (token: string) =>
  db.refreshToken.updateMany({ where: { tokenHash: sha(token), revokedAt: null }, data: { revokedAt: new Date() } });

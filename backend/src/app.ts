import express, { type ErrorRequestHandler, type RequestHandler, type Response } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { db } from './db.js';
import * as auth from './auth/service.js';

const wrap = (h: RequestHandler): RequestHandler => (q, s, n) => Promise.resolve(h(q, s, n)).catch(n);
const cookie = { httpOnly: true, sameSite: 'strict' as const, secure: process.env.NODE_ENV === 'production', path: '/api/auth' };
const send = (res: Response, t: { access: string; refresh: string } | null) => {
  if (!t) return void res.status(401).json({ erro: 'Credenciais inválidas ou sessão expirada' });
  res.cookie('rt', t.refresh, { ...cookie, maxAge: 7 * 864e5 }).json({ accessToken: t.access });
};

export const app = express();
app.use(helmet(), express.json({ limit: '10kb' }), cookieParser());
app.use('/api/auth', rateLimit({ windowMs: 15 * 60_000, limit: 30 }));

app.post('/api/auth/login', wrap(async (req, res) => {
  const p = z.object({ email: z.string().email().toLowerCase(), password: z.string().min(1).max(128) }).safeParse(req.body);
  if (!p.success) return void res.status(400).json({ erro: 'Informe e-mail e senha válidos' });
  send(res, await auth.login(p.data.email, p.data.password));
}));
app.post('/api/auth/refresh', wrap(async (req, res) => send(res, await auth.rotate(req.cookies.rt ?? ''))));
app.post('/api/auth/logout', wrap(async (req, res) => {
  await auth.logout(req.cookies.rt ?? '');
  res.clearCookie('rt', cookie).status(204).end();
}));

// o tenant vem somente do token verificado, nunca do cliente
app.get('/api/me', wrap(async (req, res) => {
  let c: jwt.JwtPayload;
  try {
    c = jwt.verify(req.headers.authorization?.replace('Bearer ', '') ?? '', auth.secret(), { algorithms: ['HS256'] }) as jwt.JwtPayload;
  } catch { return void res.status(401).json({ erro: 'Não autenticado' }); }
  const u = await db.user.findFirst({ where: { id: c.sub, tenantId: c.tenantId },
    select: { email: true, role: true, tenant: { select: { name: true } } } });
  if (!u) return void res.status(401).json({ erro: 'Não autenticado' });
  res.json(u);
}));

const onError: ErrorRequestHandler = (e, _q, res, _n) => {
  console.error(e.name); // sem dados pessoais no log
  res.status(e.status ?? 500).json({ erro: 'Não foi possível processar a requisição' });
};
app.use(onError);

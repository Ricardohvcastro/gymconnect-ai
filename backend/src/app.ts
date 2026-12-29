import express, { type ErrorRequestHandler, type Response } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { authenticate, wrap } from './http.js';
import { platform } from './routes/platform.js';
import { webhook } from './whatsapp.js';
import { reports } from './routes/reports.js';
import { finance } from './routes/finance.js';
import { privacy } from './routes/privacy.js';
import { chat } from './routes/chat.js';
import { crm } from './routes/crm.js';
import { team } from './routes/team.js';
import * as auth from './auth/service.js';

const cookie = { httpOnly: true, sameSite: 'strict' as const, secure: process.env.NODE_ENV === 'production', path: '/api/auth' };
const send = (res: Response, t: { access: string; refresh: string } | null) => {
  if (!t) return void res.status(401).json({ erro: 'Credenciais inválidas ou sessão expirada' });
  res.cookie('rt', t.refresh, { ...cookie, maxAge: 7 * 864e5 }).json({ accessToken: t.access });
};

export const app = express();
app.use('/api/webhooks/whatsapp', express.raw({ type: 'application/json', limit: '1mb' }), webhook);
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

app.get('/api/me', authenticate, (_q, res) => {
  const { email, role, permissions, tenant } = res.locals.user;
  res.json({ email, role, permissions, tenant: { name: tenant?.name ?? 'Plataforma' } });
});
app.use('/api/platform/academias', platform);
app.use('/api', team);
app.use('/api', crm);
app.use('/api', chat);
app.use('/api', privacy);
app.use('/api', finance);
app.use('/api', reports);

const onError: ErrorRequestHandler = (e, _q, res, _n) => {
  const status = e.name === 'ZodError' ? 400 : e.code === 'P2002' ? 409 : e.code === 'P2025' ? 404 : e.status ?? 500;
  if (status >= 500) console.error(e.name); // sem dados pessoais no log
  res.status(status).json({ erro: 'Não foi possível processar a requisição' });
};
app.use(onError);

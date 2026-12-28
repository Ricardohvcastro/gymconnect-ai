# GymConnect AI (Etapas 1 e 2)
SaaS multi-tenant de atendimento para academias. React + Express + PostgreSQL + Prisma.

## Início rápido
`node validar.mjs` instala, migra, testa e cria o super admin.

## Passo a passo manual (Node 22 e Docker)
1. `cp .env.example .env`, troque as senhas e copie para `backend/.env`.
2. `docker compose up -d`
3. Em `backend`: `npm ci && npx prisma generate && npx prisma migrate deploy && npm run dev`
4. Criar o super admin (em `backend`): `ADMIN_EMAIL=... ADMIN_PASSWORD=... npx tsx --env-file=.env src/criar-super-admin.ts`
5. Em `frontend`: `npm ci && npm run dev`

## Testes
ATENÇÃO: os testes apagam usuários e academias. Use um banco separado e vazio, com a migration aplicada:
`DATABASE_URL=...gym_test JWT_SECRET=... npm test`

## Endpoints
- POST /api/auth/login, /refresh, /logout; GET /api/me
- SUPER_ADMIN: GET e POST /api/platform/academias; PATCH /api/platform/academias/:id
- ADMIN: GET, POST /api/equipe; PATCH /api/equipe/:id; GET /api/auditoria
- COLABORADOR com `equipe:read`: GET /api/equipe

## Isolamento
Rotas da academia usam `withTenant` (papel `gym_app` + Row-Level Security). Login e rotas da plataforma usam a conexão principal, sem RLS.

## Pendências
Telas de academias e equipe, MFA, recuperação de senha, Dockerfile, Redis/BullMQ.

# GymConnect AI (Etapa 1: fundação)
SaaS multi-tenant de atendimento para academias. React + Express + PostgreSQL + Prisma.

## Rodar (Node 22 e Docker)
1. `cp .env.example .env`, troque as senhas e copie para `backend/.env`.
2. `docker compose up -d`
3. Em `backend`: `npm ci && npx prisma generate && npx prisma migrate deploy && npm run dev`
4. Criar o primeiro administrador (em `backend`):
   `ACADEMIA="Minha Academia" ADMIN_EMAIL=voce@exemplo.com ADMIN_PASSWORD="senha-longa-aqui" npx tsx --env-file=.env src/criar-admin.ts`
5. Em `frontend`: `npm ci && npm run dev`

## Testes
ATENÇÃO: os testes apagam usuários e academias. Use um banco separado e vazio, com a migration aplicada:
`DATABASE_URL=...gym_test JWT_SECRET=... npm test`

## Endpoints
POST /api/auth/login, /refresh, /logout e GET /api/me

## Pendências
Cadastro de academias, RBAC, RLS, MFA, recuperação de senha, Dockerfile, Redis/BullMQ.

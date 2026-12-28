// Uso: node validar.mjs  (Docker aberto)
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const hex = (n) => randomBytes(n).toString('hex');
const run = (cmd, cwd = '.', env = {}) => { console.log(`\n> ${cmd}`); execSync(cmd, { cwd, stdio: 'inherit', env: { ...process.env, ...env } }); };
const read = (f) => Object.fromEntries(readFileSync(f, 'utf8').split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));

if (!existsSync('.env')) writeFileSync('.env', `POSTGRES_PASSWORD=${hex(16)}\n`);
const pass = read('.env').POSTGRES_PASSWORD;
const url = (name) => `postgresql://gym:${pass}@localhost:5432/${name}`;
if (!existsSync('backend/.env')) writeFileSync('backend/.env', `DATABASE_URL=${url('gymconnect')}\nJWT_SECRET=${hex(32)}\nPORT=3000\n`);

run('docker compose up -d --wait');
run('npm ci', 'backend');
run('npx prisma generate', 'backend');
run('npx prisma migrate deploy', 'backend');
try { run('docker compose exec -T db createdb -U gym gym_test'); } catch { console.log('gym_test já existe'); }
const test = { DATABASE_URL: url('gym_test'), JWT_SECRET: hex(32) };
run('npx prisma migrate deploy', 'backend', test);
run('npm test', 'backend', test);
run('npm run build', 'backend');
run('npm ci', 'frontend');
run('npm run build', 'frontend');

const senha = hex(10);
try {
  run('npx tsx --env-file=.env src/criar-super-admin.ts', 'backend', { ADMIN_EMAIL: 'admin@gymconnect.local', ADMIN_PASSWORD: senha });
  console.log(`\nAnote: admin@gymconnect.local / ${senha}`);
} catch { console.log('\nSuper admin não criado (se ele já existe, use a senha anotada).'); }
console.log('\nTUDO OK. Rode "npm run dev" em backend e em frontend.');

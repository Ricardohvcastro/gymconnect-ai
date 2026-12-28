import argon2 from 'argon2';
import { db } from './db.js';
const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!ADMIN_EMAIL || (ADMIN_PASSWORD?.length ?? 0) < 12) throw new Error('Defina ADMIN_EMAIL e ADMIN_PASSWORD (12+ caracteres)');
await db.user.create({ data: { email: ADMIN_EMAIL.toLowerCase(), role: 'SUPER_ADMIN', passwordHash: await argon2.hash(ADMIN_PASSWORD!) } });
console.log('Super admin criado');
await db.$disconnect();

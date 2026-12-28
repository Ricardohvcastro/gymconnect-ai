import argon2 from 'argon2';
import { db } from './db.js';
const { ADMIN_EMAIL, ADMIN_PASSWORD, ACADEMIA } = process.env;
if (!ADMIN_EMAIL || !ACADEMIA || (ADMIN_PASSWORD?.length ?? 0) < 12) throw new Error('Defina ACADEMIA, ADMIN_EMAIL e ADMIN_PASSWORD (12+ caracteres)');
await db.tenant.create({ data: { name: ACADEMIA, users: { create: { email: ADMIN_EMAIL.toLowerCase(), passwordHash: await argon2.hash(ADMIN_PASSWORD!) } } } });
console.log('Administrador criado');
await db.$disconnect();

import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const requireDatabase = createRequire(resolve(root, 'packages/database/package.json'));

export function validateStagingEnvironment(env) {
  if (env.APP_ENV !== 'staging' || env.NODE_ENV !== 'production') {
    throw new Error('Este arranque exige APP_ENV=staging y NODE_ENV=production.');
  }
  let database;
  try {
    database = new URL(env.DATABASE_URL);
  } catch {
    throw new Error('DATABASE_URL debe ser una URL PostgreSQL válida de staging.');
  }
  if (!['postgres:', 'postgresql:'].includes(database.protocol) ||
      database.pathname !== '/planta_staging' ||
      database.username !== 'planta_staging' ||
      !database.hostname ||
      !database.password ||
      (database.searchParams.get('schema') ?? 'public') !== 'public') {
    throw new Error('Staging exige base y usuario planta_staging, contraseña y esquema public. No use la conexión de producción.');
  }
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32 || /cambiar|replace|reemplaz|change_me/i.test(env.JWT_SECRET)) {
    throw new Error('JWT_SECRET debe ser un secreto nuevo de staging de al menos 32 caracteres, no el valor de ejemplo.');
  }
  let origin;
  try {
    origin = new URL(env.CORS_ORIGIN);
  } catch {
    throw new Error('CORS_ORIGIN debe ser el origen HTTPS del dominio staging.');
  }
  if (origin.protocol !== 'https:' || origin.origin !== env.CORS_ORIGIN || origin.username || origin.password) {
    throw new Error('CORS_ORIGIN debe ser un único origen HTTPS, sin rutas ni barra final.');
  }
}

export async function assertStagingDatabase(prisma) {
  const [identity] = await prisma.$queryRaw`SELECT current_database() AS database, session_user AS username`;
  if (identity?.database !== 'planta_staging' || identity?.username !== 'planta_staging') {
    throw new Error('La conexión real no corresponde a base y usuario planta_staging. Operación cancelada.');
  }
}

export async function assertEmptyDatabase(prisma) {
  const tables = await prisma.$queryRaw`
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
      AND n.nspname NOT LIKE 'pg_toast%'
      AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
    LIMIT 1`;
  if (tables.length) {
    throw new Error('La base staging ya tiene tablas, vistas o secuencias. init-db solo admite una base vacía; no se modifica nada.');
  }
}

export function adminConfiguration(env) {
  if (!/^\d{5,15}$/.test(env.STAGING_ADMIN_DOCUMENT ?? '') || !/^\d{4,12}$/.test(env.STAGING_ADMIN_PIN ?? '')) {
    throw new Error('Configure STAGING_ADMIN_DOCUMENT (5–15 dígitos) y STAGING_ADMIN_PIN (4–12 dígitos) antes de crear el administrador.');
  }
  return { documentId: env.STAGING_ADMIN_DOCUMENT, pin: env.STAGING_ADMIN_PIN };
}

export async function createStagingAdmin(prisma, admin, hashPin) {
  const pinHash = await hashPin(admin.pin, 10);
  await prisma.$transaction(async (tx) => {
    if (await tx.appUser.count() || await tx.plant.count()) {
      throw new Error('Ya hay usuarios o plantas. create-admin no reemplaza datos ni credenciales existentes.');
    }
    const plant = await tx.plant.create({ data: { code: 'STAGING', legalName: 'Planta de pruebas staging' } });
    await tx.appUser.create({
      data: {
        plantId: plant.id, email: 'admin@staging.invalid', passwordHash: 'NO_USADO',
        documentId: admin.documentId, pinHash, fullName: 'Administrador Staging',
        role: 'admin', accesoTotal: true, autorizador: true,
      },
    });
  }, { isolationLevel: 'Serializable' });
}

async function main(command) {
  if (!['check', 'init-db', 'create-admin'].includes(command)) {
    throw new Error('Uso: node deploy/staging.mjs check|init-db|create-admin');
  }
  validateStagingEnvironment(process.env);
  const admin = command === 'create-admin' ? adminConfiguration(process.env) : null;
  const { PrismaClient } = requireDatabase('@prisma/client');
  const prisma = new PrismaClient();
  try {
    await assertStagingDatabase(prisma);
    if (command === 'check') {
      console.log('Configuración y conexión real de staging validadas. No se ejecutan migraciones ni seeds.');
      return;
    }
    if (command === 'init-db') {
      await assertEmptyDatabase(prisma);
      await prisma.$disconnect();
      const result = spawnSync(process.execPath, [
        requireDatabase.resolve('prisma/build/index.js'),
        'db', 'push', '--skip-generate', '--schema', resolve(root, 'packages/database/prisma/schema.prisma'),
      ], { cwd: resolve(root, 'packages/database'), env: process.env, stdio: 'inherit' });
      if (result.error || result.status !== 0) {
        throw new Error('No se pudo crear el esquema staging. Revise el error de Prisma; no use --accept-data-loss ni --force-reset.');
      }
      console.log('Esquema actual creado en la base staging vacía. No se ejecutaron migraciones históricas.');
    } else {
      const bcrypt = requireDatabase('bcryptjs');
      await createStagingAdmin(prisma, admin, bcrypt.hash);
      console.log('Administrador staging creado. Retire las variables STAGING_ADMIN_DOCUMENT y STAGING_ADMIN_PIN de Dokploy.');
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv[2]).catch((error) => {
    // Prisma puede incluir argumentos sensibles en sus mensajes de error.
    const prismaError = error?.name?.startsWith('Prisma');
    console.error(prismaError
      ? `Falló la operación de staging (${error.code ?? error.name}). Revise conectividad, permisos y esquema de la base staging.`
      : error instanceof Error ? error.message : 'Falló la preparación de staging.');
    process.exitCode = 1;
  });
}

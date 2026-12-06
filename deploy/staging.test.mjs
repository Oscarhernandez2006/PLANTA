import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { validateStagingEnvironment, assertStagingDatabase, assertEmptyDatabase, adminConfiguration, createStagingAdmin, bootstrapStaging, withStagingLock } from './staging.mjs';

const bcrypt = createRequire(new URL('../packages/database/package.json', import.meta.url))('bcryptjs');

const env = {
  APP_ENV: 'staging', NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://planta_staging:password-for-test@db.invalid:5432/planta_staging?schema=public',
  JWT_SECRET: 'test-only-secret-not-used-by-the-application',
  CORS_ORIGIN: 'https://staging.example.com',
};

test('permite la configuración aislada y rechaza conexiones o usuarios de producción', () => {
  validateStagingEnvironment(env);
  for (const url of [
    env.DATABASE_URL.replace('/planta_staging?', '/planta?'),
    env.DATABASE_URL.replace('//planta_staging:', '//postgres:'),
    env.DATABASE_URL.replace('schema=public', 'schema=otro'),
    'invalid',
  ]) assert.throws(() => validateStagingEnvironment({ ...env, DATABASE_URL: url }));
});

test('permite postgres u otros nombres solo al confirmar el host exclusivo de staging', () => {
  const custom = {
    ...env,
    DATABASE_URL: 'postgresql://postgres:password-for-test@staging-db.invalid:5432/postgres?schema=public',
    STAGING_DATABASE_HOST: 'staging-db.invalid',
  };
  assert.deepEqual(validateStagingEnvironment(custom), { database: 'postgres', username: 'postgres' });
  assert.throws(() => validateStagingEnvironment({ ...custom, STAGING_DATABASE_HOST: 'other-db.invalid' }));
  assert.throws(() => validateStagingEnvironment({ ...custom, STAGING_DATABASE_HOST: undefined }));
});

test('no admite secretos por defecto ni CORS abierto', () => {
  for (const changes of [
    { APP_ENV: 'production' }, { NODE_ENV: 'development' }, { JWT_SECRET: 'short' },
    { JWT_SECRET: 'REEMPLAZAR_CON_UN_SECRETO_LARGO_Y_ALEATORIO' },
    { CORS_ORIGIN: '*' }, { CORS_ORIGIN: 'https://staging.example.com/' },
    { CORS_ORIGIN: 'https://staging.example.com,https://production.example.com' },
  ]) assert.throws(() => validateStagingEnvironment({ ...env, ...changes }));
});

test('comprueba identidad real de PostgreSQL antes de preparar datos', async () => {
  const target = validateStagingEnvironment(env);
  await assertStagingDatabase({ $queryRaw: async () => [{ database: 'planta_staging', username: 'planta_staging' }] }, target);
  await assert.rejects(assertStagingDatabase({ $queryRaw: async () => [{ database: 'planta', username: 'planta_staging' }] }, target), /cancelada/);
});

test('no ejecuta la preparación si la identidad real no coincide con la URL', async () => {
  let prepared = false;
  await assert.rejects(withStagingLock({
    $transaction: (operation) => operation({
      $executeRaw: async () => 1,
      $queryRaw: async () => [{ database: 'planta', username: 'planta_staging' }],
    }),
  }, validateStagingEnvironment(env), () => { prepared = true; }), /cancelada/);
  assert.equal(prepared, false);
});

test('la inicialización no admite bases que ya contienen objetos', async () => {
  await assertEmptyDatabase({ $queryRaw: async () => [] });
  await assert.rejects(assertEmptyDatabase({ $queryRaw: async () => [{ relname: 'app_user' }] }), /vacía/);
});

test('el administrador exige un PIN de entorno y admite el identificador por defecto', () => {
  assert.throws(() => adminConfiguration({}));
  assert.throws(() => adminConfiguration({ STAGING_ADMIN_DOCUMENT: '123', STAGING_ADMIN_PIN: 'abcd' }));
  assert.deepEqual(adminConfiguration({ STAGING_ADMIN_DOCUMENT: '9000001', STAGING_ADMIN_PIN: '123456' }), { documentId: '9000001', pin: '123456' });
  assert.deepEqual(adminConfiguration({ STAGING_ADMIN_PIN: '123456' }), { documentId: '0000000000', pin: '123456' });
});

test('crea solo planta y administrador de pruebas en la transacción recibida', async () => {
  const created = [];
  const tx = {
    plant: { count: async () => 0, create: async (args) => { created.push(args.data); return { id: 'plant' }; } },
    appUser: { count: async () => 0, create: async (args) => { created.push(args.data); } },
  };
  await createStagingAdmin(tx, { documentId: '9000001', pin: '123456' }, async () => 'hashed-pin');
  assert.equal(created.length, 2);
  assert.equal(created[0].code, 'STAGING');
  assert.equal(created[1].pinHash, 'hashed-pin');
  assert.equal(created[1].pin, undefined);
});

test('nunca reemplaza usuarios existentes', async () => {
  await assert.rejects(createStagingAdmin({
    appUser: { count: async () => 1 },
  }, { documentId: '9000001', pin: '123456' }, async () => 'hashed-pin'), /no reemplaza/);
});

function bootstrapFixture({ exists = false, plants = [], users = [] } = {}) {
  const state = { exists, plants: [...plants], users: [...users], schemaCalls: 0 };
  return {
    state,
    tx: {
      $queryRaw: async () => state.exists ? [{ relname: 'plant' }] : [],
      plant: {
        findMany: async () => state.plants.map((p) => ({ code: p.code })),
        count: async () => state.plants.length,
        create: async ({ data }) => { const plant = { ...data, id: 'plant' }; state.plants.push(plant); return plant; },
      },
      appUser: {
        count: async () => state.users.length,
        create: async ({ data }) => { state.users.push(data); },
      },
    },
    createSchema: async () => { state.schemaCalls++; state.exists = true; },
  };
}

test('primer arranque crea esquema y admin completo con PIN cifrado; reiniciar no cambia nada', async () => {
  const f = bootstrapFixture();
  const first = await bootstrapStaging(f.tx, { STAGING_ADMIN_PIN: '001234' }, f.createSchema, bcrypt.hash);
  assert.deepEqual(first, { schemaCreated: true, adminCreated: true });
  assert.equal(f.state.schemaCalls, 1);
  assert.equal(f.state.plants.length, 1);
  assert.equal(f.state.users.length, 1);
  const admin = { ...f.state.users[0] };
  assert.equal(admin.documentId, '0000000000');
  assert.equal(admin.role, 'admin');
  assert.equal(admin.accesoTotal, true);
  assert.equal(admin.autorizador, true);
  assert.equal(await bcrypt.compare('001234', admin.pinHash), true);
  assert.equal(admin.pin, undefined);
  const again = await bootstrapStaging(f.tx, {}, f.createSchema, bcrypt.hash);
  assert.deepEqual(again, { schemaCreated: false, adminCreated: false });
  assert.equal(f.state.schemaCalls, 1);
  assert.deepEqual(f.state.users, [admin]);
});

test('un esquema staging vacío ya creado solo recibe el administrador, no otro db push', async () => {
  const f = bootstrapFixture({ exists: true });
  const result = await bootstrapStaging(f.tx, { STAGING_ADMIN_PIN: '123456' }, f.createSchema, bcrypt.hash);
  assert.deepEqual(result, { schemaCreated: false, adminCreated: true });
  assert.equal(f.state.schemaCalls, 0);
});

test('no inicializa ni borra una instalación existente que no esté marcada STAGING', async () => {
  const f = bootstrapFixture({ exists: true, plants: [{ code: 'PL-001' }], users: [{ role: 'admin', pinHash: 'unchanged' }] });
  await assert.rejects(bootstrapStaging(f.tx, { STAGING_ADMIN_PIN: '123456' }, f.createSchema, bcrypt.hash), /no modifica|No se modifica/);
  assert.equal(f.state.schemaCalls, 0);
  assert.deepEqual(f.state.plants, [{ code: 'PL-001' }]);
  assert.deepEqual(f.state.users, [{ role: 'admin', pinHash: 'unchanged' }]);
});

test('un primer arranque sin PIN falla antes de crear el esquema o datos', async () => {
  const f = bootstrapFixture();
  await assert.rejects(bootstrapStaging(f.tx, {}, f.createSchema, bcrypt.hash), /STAGING_ADMIN_PIN/);
  assert.equal(f.state.schemaCalls, 0);
  assert.equal(f.state.plants.length, 0);
  assert.equal(f.state.users.length, 0);
});

test('un fallo al crear el esquema no se presenta como inicialización exitosa', async () => {
  const f = bootstrapFixture();
  await assert.rejects(bootstrapStaging(f.tx, { STAGING_ADMIN_PIN: '123456' }, async () => { throw new Error('Fallo DDL'); }, bcrypt.hash), /Fallo DDL/);
  assert.equal(f.state.plants.length, 0);
  assert.equal(f.state.users.length, 0);
});

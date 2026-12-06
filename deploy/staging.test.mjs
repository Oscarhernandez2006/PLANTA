import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateStagingEnvironment, assertStagingDatabase, assertEmptyDatabase, adminConfiguration, createStagingAdmin } from './staging.mjs';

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

test('no admite secretos por defecto ni CORS abierto', () => {
  for (const changes of [
    { APP_ENV: 'production' }, { NODE_ENV: 'development' }, { JWT_SECRET: 'short' },
    { JWT_SECRET: 'REEMPLAZAR_CON_UN_SECRETO_LARGO_Y_ALEATORIO' },
    { CORS_ORIGIN: '*' }, { CORS_ORIGIN: 'https://staging.example.com/' },
    { CORS_ORIGIN: 'https://staging.example.com,https://production.example.com' },
  ]) assert.throws(() => validateStagingEnvironment({ ...env, ...changes }));
});

test('comprueba identidad real de PostgreSQL antes de preparar datos', async () => {
  await assertStagingDatabase({ $queryRaw: async () => [{ database: 'planta_staging', username: 'planta_staging' }] });
  await assert.rejects(assertStagingDatabase({ $queryRaw: async () => [{ database: 'planta', username: 'planta_staging' }] }), /cancelada/);
});

test('la inicialización no admite bases que ya contienen objetos', async () => {
  await assertEmptyDatabase({ $queryRaw: async () => [] });
  await assert.rejects(assertEmptyDatabase({ $queryRaw: async () => [{ relname: 'app_user' }] }), /vacía/);
});

test('el administrador exige credenciales explícitas compatibles con el login', () => {
  assert.throws(() => adminConfiguration({}));
  assert.throws(() => adminConfiguration({ STAGING_ADMIN_DOCUMENT: '123', STAGING_ADMIN_PIN: 'abcd' }));
  assert.deepEqual(adminConfiguration({ STAGING_ADMIN_DOCUMENT: '9000001', STAGING_ADMIN_PIN: '123456' }), { documentId: '9000001', pin: '123456' });
});

test('crea solo planta y administrador de pruebas dentro de una transacción', async () => {
  const created = [];
  const tx = {
    plant: { count: async () => 0, create: async (args) => { created.push(args.data); return { id: 'plant' }; } },
    appUser: { count: async () => 0, create: async (args) => { created.push(args.data); } },
  };
  await createStagingAdmin({
    $transaction: async (callback, options) => {
      assert.equal(options.isolationLevel, 'Serializable');
      await callback(tx);
    },
  }, { documentId: '9000001', pin: '123456' }, async () => 'hashed-pin');
  assert.equal(created.length, 2);
  assert.equal(created[0].code, 'STAGING');
  assert.equal(created[1].pinHash, 'hashed-pin');
  assert.equal(created[1].pin, undefined);
});

test('nunca reemplaza usuarios existentes', async () => {
  await assert.rejects(createStagingAdmin({
    $transaction: async (callback) => callback({ appUser: { count: async () => 1 } }),
  }, { documentId: '9000001', pin: '123456' }, async () => 'hashed-pin'), /no reemplaza/);
});

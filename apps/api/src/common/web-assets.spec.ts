import { Controller, Get } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { servirWeb } from './web-assets';

@Controller('health')
class HealthStub {
  @Get()
  check() { return { status: 'ok' }; }
}

describe('Web y API bajo el mismo dominio', () => {
  let app: NestExpressApplication;
  let directory: string;

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'planta-staging-web-'));
    mkdirSync(join(directory, 'assets'));
    writeFileSync(join(directory, 'index.html'), '<html><body>Web staging</body></html>');
    writeFileSync(join(directory, 'assets', 'app.js'), 'console.log("staging");');
    const module = await Test.createTestingModule({ controllers: [HealthStub] }).compile();
    app = module.createNestApplication<NestExpressApplication>();
    app.setGlobalPrefix('api');
    servirWeb(app, directory);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    rmSync(directory, { recursive: true });
  });

  it('sirve la portada y rutas React al recargar directamente', async () => {
    await request(app.getHttpServer()).get('/').expect(200).expect(/Web staging/);
    await request(app.getHttpServer()).get('/informes/desposte').expect(200).expect(/Web staging/);
  });

  it('mantiene la API y sus errores fuera del fallback HTML', async () => {
    await request(app.getHttpServer()).get('/api/health').expect(200, { status: 'ok' });
    await request(app.getHttpServer()).get('/api/no-existe').expect(404).expect('Content-Type', /json/);
    await request(app.getHttpServer()).post('/informes/desposte').expect(404);
  });

  it('sirve assets sin convertir archivos inexistentes en HTML', async () => {
    await request(app.getHttpServer()).get('/assets/app.js').expect(200).expect(/console.log/);
    await request(app.getHttpServer()).get('/assets/no-existe.js').expect(404);
  });

  it('falla explícitamente si falta la compilación web', () => {
    expect(() => servirWeb(app, join(directory, 'ausente'))).toThrow('index.html');
  });
});

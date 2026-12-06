import { existsSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';

export function servirWeb(app: NestExpressApplication, directory: string) {
  const root = resolve(directory);
  const index = resolve(root, 'index.html');
  if (!existsSync(index)) throw new Error('WEB_DIST_PATH no contiene el build web (index.html).');
  app.useStaticAssets(root, { index: false });
  app.use((req: Request, res: Response, next: NextFunction) => {
    const path = req.path.toLowerCase();
    if (!['GET', 'HEAD'].includes(req.method) ||
        path === '/api' || path.startsWith('/api/') ||
        extname(path) || !req.accepts('html')) {
      next();
      return;
    }
    res.sendFile(index);
  });
}

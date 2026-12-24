import type { Request, Response } from 'express';
import app, { ensureServerReady } from '../server.ts';
import { flushDbSync } from '../server/store.ts';

export default async function handler(req: Request, res: Response) {
  await ensureServerReady();
  await new Promise<void>((resolve) => {
    const done = () => {
      void flushDbSync().finally(resolve);
    };
    res.once('finish', done);
    res.once('close', done);
    app(req, res);
  });
}

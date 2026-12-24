import type { Request, Response } from 'express';
import app, { ensureServerReady } from '../server.ts';

export default async function handler(req: Request, res: Response) {
  await ensureServerReady();
  return app(req, res);
}

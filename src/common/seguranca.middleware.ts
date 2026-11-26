import type { NextFunction, Request, Response } from 'express';

/** Mesmos cabeçalhos do back end antigo. (Na Vercel o vercel.json aplica o mesmo aos arquivos estáticos.) */
export function segurancaMiddleware(req: Request, res: Response, next: NextFunction) {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
  });
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
  next();
}

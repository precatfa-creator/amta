import type { NextFunction, Request, Response } from 'express';
import zlib from 'node:zlib';

const MIN_BYTES = 2048;

/** Compresses larger JSON replies. A schedule shrinks to a small part of its size. */
export function gzipJson(req: Request, res: Response, next: NextFunction): void {
  if (!req.acceptsEncodings('gzip')) {
    next();
    return;
  }
  const sendJson = res.json.bind(res);
  res.json = (body) => {
    const text = JSON.stringify(body);
    if (text === undefined || text.length < MIN_BYTES) return sendJson(body);
    zlib.gzip(text, (err, zipped) => {
      if (err) {
        sendJson(body);
        return;
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.vary('Accept-Encoding');
      res.send(zipped);
    });
    return res;
  };
  next();
}

// GET /api/archivo?p=archivos/<hash>.<ext> → el adjunto guardado en Vercel Blob (privado), pasando por acá.
import { get } from '@vercel/blob';
import { rutaValida } from './_lib/archivos.js';

export default async function handler(req, res) {
  const p = new URL(req.url, 'http://x').searchParams.get('p');
  if (req.method !== 'GET' || !rutaValida(p)) { res.statusCode = 404; return res.end(); }
  try {
    const r = await get(p, { access: 'private', ifNoneMatch: req.headers['if-none-match'] || undefined });
    if (!r) { res.statusCode = 404; return res.end(); }
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (r.statusCode === 304) { res.statusCode = 304; if (r.blob && r.blob.etag) res.setHeader('ETag', r.blob.etag); return res.end(); }
    res.setHeader('Content-Type', r.blob.contentType || 'application/octet-stream');
    if (r.blob.etag) res.setHeader('ETag', r.blob.etag);
    // Un SVG se muestra como imagen, nunca como página
    if (p.endsWith('.svg')) res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    res.statusCode = 200;
    for await (const parte of r.stream) res.write(parte);
    res.end();
  } catch (e) {
    console.error('archivo', e.message);
    res.statusCode = 500; res.end();
  }
}

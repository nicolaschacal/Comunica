// Utilidades del servidor (Vercel Functions + Neon). Los archivos de api/_lib no son endpoints.
import { neon } from '@neondatabase/serverless';

let _sql = null;
export const sql = () => (_sql ??= neon(process.env.DATABASE_URL));

export class ErrorHttp extends Error { constructor(status, msg) { super(msg); this.status = status; } }

function responder(res, status, datos) {
  res.statusCode = status;
  res.setHeader('Cache-Control', 'no-store');
  if (datos === undefined) return res.end();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(datos));
}

async function leerCuerpo(req) {
  if (req.method === 'GET') return {};
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  let crudo = typeof req.body === 'string' ? req.body : Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  if (!crudo && req.body === undefined && typeof req.on === 'function') {
    crudo = await new Promise((ok, mal) => { let s = ''; req.on('data', c => { s += c; }); req.on('end', () => ok(s)); req.on('error', mal); });
  }
  if (!crudo) return {};
  try { const o = JSON.parse(crudo); return o && typeof o === 'object' ? o : {}; } catch (e) { throw new ErrorHttp(400, 'json-invalido'); }
}

// Envuelve un handler: método, cuerpo y errores. fn(req, cuerpo) devuelve los datos de la respuesta.
export function endpoint(metodos, fn) {
  return async (req, res) => {
    if (!metodos.includes(req.method)) return responder(res, 405, { error: 'metodo-no-permitido' });
    try { return responder(res, 200, await fn(req, await leerCuerpo(req))); }
    catch (e) {
      if (e instanceof ErrorHttp) return responder(res, e.status, { error: e.message });
      console.error(e);
      return responder(res, 500, { error: 'error-interno' });
    }
  };
}

// Fecha que manda el teléfono (ISO) o ahora, si no viene o no es válida
export const fecha = v => { const d = v ? new Date(v) : null; return d && !isNaN(d) ? d.toISOString() : new Date().toISOString(); };
export const texto = (v, max = 5000) => (v == null ? null : String(v).slice(0, max));
export const J = v => JSON.stringify(v ?? null);

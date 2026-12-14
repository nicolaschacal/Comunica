// PDF e imágenes adjuntos: la app los manda como data URL y acá se guardan en Vercel Blob (privado).
// En la base queda solo la dirección /api/archivo?p=..., que los sirve. Sin token de Blob quedan como vienen.
import { put } from '@vercel/blob';
import { createHash } from 'node:crypto';

const TIPOS = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' };
const PREFIJO = '/api/archivo?p=';

function decodificar(url) {
  const coma = url.indexOf(',');
  if (coma < 0) return null;
  const cab = url.slice(5, coma), tipo = cab.split(';')[0].toLowerCase();
  if (!TIPOS[tipo]) return null;
  const datos = url.slice(coma + 1);
  const buf = cab.includes(';base64') ? Buffer.from(datos, 'base64') : Buffer.from(decodeURIComponent(datos), 'utf8');
  return { tipo, buf };
}
// El mismo archivo va siempre a la misma dirección (por su contenido): subirlo dos veces no ocupa el doble
async function subir(url) {
  const d = decodificar(url);
  if (!d || !d.buf.length) return url;
  const hash = createHash('sha256').update(d.buf).digest('hex').slice(0, 32);
  const p = `archivos/${hash}.${TIPOS[d.tipo]}`;
  await put(p, d.buf, { access: 'private', contentType: d.tipo, addRandomSuffix: false, allowOverwrite: true });
  return PREFIJO + encodeURIComponent(p);
}
// Recorre lo que manda la app y reemplaza cada { url: 'data:...' } por su dirección en Blob
export async function guardarArchivos(obj) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return obj;
  const tareas = [];
  const visitar = (o, prof = 0) => {
    if (!o || typeof o !== 'object' || prof > 12) return;
    if (Array.isArray(o)) { o.forEach(x => visitar(x, prof + 1)); return; }
    for (const [k, v] of Object.entries(o)) {
      if (k === 'url' && typeof v === 'string' && v.startsWith('data:')) tareas.push(subir(v).then(n => { o.url = n; }));
      else if (v && typeof v === 'object') visitar(v, prof + 1);
    }
  };
  visitar(obj);
  // De a 6 por vez; si uno falla queda como venía (la app igual lo muestra)
  for (let i = 0; i < tareas.length; i += 6) await Promise.allSettled(tareas.slice(i, i + 6));
  return obj;
}
export const rutaValida = p => /^archivos\/[0-9a-f]{32}\.(pdf|jpg|png|webp|gif|svg)$/.test(String(p || ''));

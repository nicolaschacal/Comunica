// Notificaciones push de avisos (Web Push con claves VAPID). Mismo criterio que la app de referencia:
// una suscripción por teléfono en push_suscripciones, la que el servicio da por muerta se borra,
// y de noche (22 a 9 en la zona del teléfono) llegan sin sonido. Lo urgente suena siempre.
// Variables de Vercel (sin ellas no se envía nada y el resto sigue igual): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
import webpush from 'web-push';
import { sql } from './db.js';

let listo = null;
function configurar() {
  if (listo !== null) return listo;
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) { console.error('push sin claves VAPID'); return (listo = false); }
  webpush.setVapidDetails(VAPID_SUBJECT || 'https://comunica-bice.vercel.app', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  return (listo = true);
}

export function horaLocal(zona, ahora = new Date()) {
  try { return Number(new Intl.DateTimeFormat('en-US', { timeZone: zona || 'America/Montevideo', hour: 'numeric', hourCycle: 'h23' }).format(ahora)); } catch (e) { return 12; }
}
export const deNoche = h => h >= 22 || h < 9;

// Manda un aviso a todos los teléfonos de esos perfiles. m = { titulo, cuerpo, tag, url, urgente }.
// Nunca tira: si algo falla, lo publicado ya quedó guardado igual.
export async function avisarPerfiles(perfiles, m, ahora = new Date()) {
  if (!perfiles.length || !configurar()) return 0;
  try {
    const filas = await sql()`SELECT endpoint, p256dh, auth, zona FROM push_suscripciones WHERE perfil_id = ANY(${perfiles})`;
    const resultados = await Promise.all(filas.map(async f => {
      const silencio = !m.urgente && deNoche(horaLocal(f.zona, ahora));
      const cuerpo = JSON.stringify({ titulo: m.titulo, cuerpo: m.cuerpo, tag: m.tag, url: m.url, silencio });
      try {
        await webpush.sendNotification({ endpoint: f.endpoint, keys: { p256dh: f.p256dh, auth: f.auth } }, cuerpo,
          { TTL: 2 * 24 * 3600, urgency: m.urgente ? 'high' : 'normal' });
        return 'ok';
      } catch (e) {
        const muerto = e.statusCode === 404 || e.statusCode === 410;
        if (muerto) await sql()`DELETE FROM push_suscripciones WHERE endpoint = ${f.endpoint}`;
        else console.error('push', e.statusCode || '', String(e.body || e.message).slice(0, 200));
        return muerto ? 'muerto' : 'error';
      }
    }));
    const enviados = resultados.filter(r => r === 'ok').length;
    console.log('push', m.tag, `${enviados}/${filas.length}`);
    return enviados;
  } catch (e) { console.error('push', e.message); return 0; }
}

// Quiénes reciben un aviso: las familias con algún hijo en los grupos alcanzados y la docente de esos grupos.
// Nunca quien lo publicó.
export async function perfilesDeAviso(a) {
  const alc = a.alcance || {};
  const gs = alc.tipo === 'nivel' ? await sql()`SELECT id FROM grupos WHERE nivel_id = ${String(alc.id)}`
    : alc.tipo === 'grupo' ? [{ id: String(alc.id) }]
    : await sql()`SELECT id FROM grupos`;
  const ids = gs.map(g => g.id);
  if (!ids.length) return [];
  const filas = await sql()`
    SELECT p.id FROM perfiles p
    WHERE p.id <> ${String(a.autor)}
      AND ((p.rol = 'familia' AND p.familia_id IN (SELECT familia_id FROM alumnos WHERE grupo_id = ANY(${ids})))
        OR (p.rol = 'docente' AND p.grupos && ${ids}::text[]))`;
  return filas.map(f => f.id);
}

export function mensajeDeAviso(a) {
  const cuerpo = String(a.texto || '').replace(/\s+/g, ' ').trim();
  return {
    titulo: (a.prioridad === 'urgente' ? 'Urgente: ' : '') + a.titulo,
    cuerpo: cuerpo.length > 140 ? cuerpo.slice(0, 137).trimEnd() + '…' : cuerpo,
    tag: 'aviso-' + a.id, url: '/?aviso=' + encodeURIComponent(a.id), urgente: a.prioridad === 'urgente'
  };
}

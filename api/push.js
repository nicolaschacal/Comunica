// Suscripciones push de este navegador.
// GET → { clave } (clave pública VAPID) · POST { suscripcion, perfil, zona, prefs } → la guarda o la pasa a ese perfil
// prefs = { avisos, tareas, mensajes, urgSonido }: qué quiere recibir ese teléfono (por defecto, todo)
// DELETE { endpoint } → la borra (se apagaron las notificaciones)
import { endpoint, sql, ErrorHttp, texto } from './_lib/db.js';

export default endpoint(['GET', 'POST', 'DELETE'], async (req, c) => {
  if (req.method === 'GET') return { clave: process.env.VAPID_PUBLIC_KEY || null };
  if (req.method === 'DELETE') {
    if (!c.endpoint) throw new ErrorHttp(400, 'falta-endpoint');
    await sql()`DELETE FROM push_suscripciones WHERE endpoint = ${String(c.endpoint)}`;
    return { ok: true };
  }
  const s = c.suscripcion || {};
  const k = s.keys || {};
  if (!/^https:\/\//.test(s.endpoint || '') || !k.p256dh || !k.auth) throw new ErrorHttp(400, 'suscripcion-invalida');
  // Cualquier perfil que exista (los de prueba de cada rol)
  const [perfil] = /^[\w-]{1,80}$/.test(String(c.perfil || '')) ? await sql()`SELECT id FROM perfiles WHERE id = ${String(c.perfil)}` : [];
  if (!perfil) throw new ErrorHttp(400, 'perfil-invalido');
  const p = c.prefs || {};
  const prefs = JSON.stringify(Object.fromEntries(['avisos', 'tareas', 'mensajes', 'urgSonido'].map(x => [x, p[x] !== false])));
  await sql()`INSERT INTO push_suscripciones (endpoint, perfil_id, p256dh, auth, zona, prefs)
    VALUES (${s.endpoint}, ${c.perfil}, ${texto(k.p256dh, 200)}, ${texto(k.auth, 100)}, ${texto(c.zona, 60)}, ${prefs}::jsonb)
    ON CONFLICT (endpoint) DO UPDATE SET perfil_id = EXCLUDED.perfil_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
      zona = EXCLUDED.zona, prefs = EXCLUDED.prefs, actualizado = now()`;
  return { ok: true };
});

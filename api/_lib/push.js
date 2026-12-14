// Notificaciones push (Web Push con claves VAPID): avisos, tareas, mensajes y retiros. Mismo criterio que la app de referencia:
// una suscripción por teléfono en push_suscripciones, la que el servicio da por muerta se borra,
// y, como promete el formulario de publicar, el informativo llega sin sonido y el urgente suena siempre.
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

// Manda un aviso a todos los teléfonos de esos perfiles. m = { titulo, cuerpo, tag, url, urgente }.
// Cada teléfono elige en la campanita qué recibir (avisos, tareas, mensajes; el retiro cuenta como tarea)
// y si los urgentes suenan. El tipo sale del tag ('aviso-…', 'tarea-…', 'mensaje-…', 'retiro-…').
// Nunca tira: si algo falla, lo publicado ya quedó guardado igual.
export async function avisarPerfiles(perfiles, m) {
  if (!perfiles.length || !configurar()) return 0;
  try {
    const tipo = { aviso: 'avisos', tarea: 'tareas', retiro: 'tareas', mensaje: 'mensajes' }[String(m.tag || '').split('-')[0]];
    const todas = await sql()`SELECT endpoint, p256dh, auth, prefs FROM push_suscripciones WHERE perfil_id = ANY(${perfiles})`;
    const filas = todas.filter(f => !tipo || (f.prefs || {})[tipo] !== false);
    const resultados = await Promise.all(filas.map(async f => {
      const suena = m.urgente && (f.prefs || {}).urgSonido !== false;
      const cuerpo = JSON.stringify({ titulo: m.titulo, cuerpo: m.cuerpo, tag: m.tag, url: m.url, silencio: !suena });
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

// Quiénes reciben un aviso: las familias con algún hijo en los grupos alcanzados (o solo las elegidas, si se eligieron)
// y los docentes de esos grupos. Nunca quien lo publicó.
export async function perfilesDeAviso(a) {
  const alc = a.alcance || {};
  const gs = alc.tipo === 'nivel' ? await sql()`SELECT id FROM grupos WHERE nivel_id = ${String(alc.id)}`
    : alc.tipo === 'grupo' ? [{ id: String(alc.id) }]
    : alc.tipo === 'grupos' ? (Array.isArray(alc.ids) ? alc.ids : []).map(id => ({ id: String(id) }))
    : await sql()`SELECT id FROM grupos`;
  const ids = gs.map(g => g.id);
  if (!ids.length) return [];
  const fams = Array.isArray(alc.familias) ? alc.familias.map(String) : null;
  const autor = String((a.extra && a.extra.autorId) || a.autorId || a.autor);
  const filas = await sql()`
    SELECT p.id FROM perfiles p
    WHERE p.id <> ${autor}
      AND ((p.rol = 'familia' AND p.familia_id IN (SELECT familia_id FROM alumnos WHERE grupo_id = ANY(${ids}) AND baja IS NULL)
            AND (${fams === null} OR p.familia_id = ANY(${fams || []})))
        OR (p.rol = 'docente' AND p.grupos && ${ids}::text[]))`;
  return filas.map(f => f.id);
}

const corto = t => { const c = String(t || '').replace(/\s+/g, ' ').trim(); return c.length > 140 ? c.slice(0, 137).trimEnd() + '…' : c; };
const urgente = x => (x.prioridad || (x.extra && x.extra.prioridad)) === 'urgente';

export function mensajeDeAviso(a) {
  return {
    titulo: (a.prioridad === 'urgente' ? 'Urgente: ' : '') + a.titulo,
    cuerpo: corto(a.texto),
    tag: 'aviso-' + a.id, url: '/?aviso=' + encodeURIComponent(a.id), urgente: a.prioridad === 'urgente'
  };
}

// Tarea: a cada familia ('f:<familia>') o persona del equipo ('u:<perfil>') que la tiene que hacer. Nunca a quien la pidió.
// 'n:<nombre>' y la lista 'nombres' (las partes de un boletín, que van por curso y área) se buscan por el nombre del perfil.
export async function perfilesDeTarea(t, nombres = []) {
  const para = Array.isArray(t.para) ? t.para : [];
  const fams = para.filter(k => k.startsWith('f:')).map(k => k.slice(2));
  const us = para.filter(k => k.startsWith('u:')).map(k => k.slice(2));
  const ns = [...para.filter(k => k.startsWith('n:')).map(k => k.slice(2)), ...(Array.isArray(nombres) ? nombres : []).map(String)];
  const filas = await sql()`SELECT id FROM perfiles WHERE id <> ${String(t.autor)} AND (id = ANY(${us}) OR nombre = ANY(${ns}) OR (rol = 'familia' AND familia_id = ANY(${fams})))`;
  return filas.map(f => f.id);
}
// Perfiles por nombre (quien hace o revisa una parte de una tarea). Nunca quien lo hizo.
export async function perfilesDeNombres(nombres, excluir = '') {
  const ns = (Array.isArray(nombres) ? nombres : []).map(String).filter(n => n && n !== excluir).slice(0, 200);
  if (!ns.length) return [];
  return (await sql()`SELECT id FROM perfiles WHERE nombre = ANY(${ns})`).map(f => f.id);
}
export function mensajeDeTarea(t) {
  const u = urgente(t);
  return { titulo: (u ? 'Urgente: ' : '') + 'Tarea: ' + t.titulo, cuerpo: corto(t.texto) || 'Tenés una tarea nueva.', tag: 'tarea-' + t.id, url: '/?tarea=' + encodeURIComponent(t.id), urgente: u };
}

// Perfiles del equipo de esas secciones: la que les puso Gestión (meta 'areas') o la de su perfil
export async function perfilesDeSeccion(secs) {
  const l = (Array.isArray(secs) ? secs : [secs]).map(String);
  if (!l.length) return [];
  const filas = await sql()`SELECT p.id FROM perfiles p LEFT JOIN meta m ON m.clave = 'areas'
    WHERE p.rol <> 'familia' AND COALESCE(m.valor ->> p.id, p.area) = ANY(${l})`;
  return filas.map(f => f.id);
}

// Mensaje: le llega al otro lado de la conversación. Si lo escribió el equipo, a la familia;
// si lo escribió la familia, a quien la atiende (su docente o la sección elegida), como lo muestra la Bandeja.
export async function perfilesDeConsulta(c, de) {
  const ex = c.extra || {};
  if (de === 'personal') {
    const autor = String(ex.autorId || '');
    const filas = await sql()`SELECT id FROM perfiles WHERE rol = 'familia' AND familia_id = ${String(c.familia)} AND id <> ${autor}`;
    return filas.map(f => f.id);
  }
  if (c.destino === 'docente') {
    const filas = await sql()`SELECT id FROM perfiles WHERE rol = 'docente' AND id = ${String(ex.docenteId || 'docente')} AND ${String(c.grupo || '')} = ANY(grupos)`;
    return filas.map(f => f.id);
  }
  return (await perfilesDeSeccion(String(c.destino || ''))).filter(id => id !== String(ex.autorId || ''));
}
export function mensajeDeConsulta(c, texto) {
  const u = urgente(c);
  return { titulo: (u ? 'Urgente: ' : '') + c.asunto, cuerpo: corto(texto), tag: 'mensaje-' + c.id, url: '/?mensaje=' + encodeURIComponent(c.id), urgente: u };
}

// Retiro y Ausencia: a quienes se eligió (la docente a cargo de un grupo, una sección o una persona).
// Los viejos, sin destinatarios, a la docente a cargo del grupo y a Secretaría. Nunca a quien lo mandó.
const docentesDe = async gs => (gs.length ? (await sql()`SELECT p.id FROM perfiles p JOIN grupos g ON g.id = ANY(${gs})
  WHERE p.rol = 'docente' AND p.nombre = g.docente AND g.id = ANY(p.grupos)`).map(f => f.id) : []);
export async function perfilesDeRetiro(r) {
  const ex = r.extra || {};
  const dests = Array.isArray(r.dests) ? r.dests : Array.isArray(ex.dests) ? ex.dests : null;
  const autor = String(r.autorId || ex.autorId || '');
  let ids;
  if (!dests) ids = [...await docentesDe(r.grupo ? [String(r.grupo)] : []), ...await perfilesDeSeccion('secretaria')];
  else {
    const secs = dests.map(d => (d.tipo === 'seccion' ? d.s : d.tipo === 'direccion' || d.tipo === 'administracion' ? d.tipo : null)).filter(Boolean);
    ids = [...await docentesDe(dests.filter(d => d.tipo === 'docente' && d.grupo).map(d => String(d.grupo))), ...await perfilesDeSeccion(secs),
      ...dests.filter(d => d.tipo === 'u' && d.id).map(d => String(d.id))];
  }
  return [...new Set(ids)].filter(id => id !== autor);
}
export function mensajeDeRetiro(r) {
  const tag = 'retiro-' + r.id, url = '/?retiro=' + encodeURIComponent(r.id);
  const t = String(r.texto || '').split('\n')[0];
  if (r.clase === 'compra') return { titulo: `Compra: ${t}`, cuerpo: `Pedido de ${r.autor || ''} para el ${String(r.dia || '').split('-').slice(1).reverse().map(Number).join('/')}.`, tag, url, urgente: false };
  if (r.clase === 'ausencia') return { titulo: `Ausencia: ${r.alumno || r.autor || ''}`.trim(), cuerpo: corto(r.texto) || 'Avisó una ausencia.', tag, url, urgente: false };
  return { titulo: `Retiro: ${r.alumno}`, cuerpo: `${r.quien}${r.hora ? ', a las ' + r.hora : ''}.`, tag, url, urgente: false };
}

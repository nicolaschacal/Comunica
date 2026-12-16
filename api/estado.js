// GET /api/estado → todo lo que la app necesita, con la misma forma que usa en el navegador.
// { vacio: true } si la base todavía no tiene datos (la app siembra los de ejemplo y los sube con /api/accion).
import { endpoint, sql } from './_lib/db.js';
import { SALAS_INICIALES, conEjemplos, todasLasReservas } from './_lib/semillas.js';

export async function leerEstado() {
  const q = sql();
  // Sin datos, o con los de antes de la versión 5 (estructura del organigrama, espacios y roles): la app vuelve a sembrar los de ejemplo
  const [meta] = await q`SELECT valor FROM meta WHERE clave = 'datos-v7'`;
  if (!meta) return null;
  const [familias, avisos, lecturas, pagos, recordatorios, consultas, mensajes, tareas, hechas, retiros, rachas, v2, contactos, boletines, metas] = await q.transaction([
    // Alumnos de este año; los que se dieron de baja aparte (una familia sin ninguno queda como ex familia)
    q`SELECT f.id, f.nombre, COALESCE(json_agg(json_build_object('nombre', a.nombre, 'grupo', a.grupo_id) ORDER BY a.orden, a.id)
        FILTER (WHERE a.id IS NOT NULL AND a.baja IS NULL), '[]') AS alumnos,
        COALESCE(json_agg(json_build_object('nombre', a.nombre, 'grupo', a.grupo_id) ORDER BY a.orden, a.id) FILTER (WHERE a.baja IS NOT NULL), '[]') AS idos,
        MAX(a.baja) AS baja
      FROM familias f LEFT JOIN alumnos a ON a.familia_id = f.id GROUP BY f.id ORDER BY f.orden`,
    q`SELECT id, fecha, autor, titulo, texto, alcance, prioridad, accion, evento, adjuntos, extra FROM avisos ORDER BY fecha`,
    q`SELECT aviso_id, familia_id, leido, resp, resp_el, extra FROM lecturas`,
    q`SELECT id, familia_id, mes, monto, estado, pagado_el::text AS pagado_el, medio, recibo FROM pagos ORDER BY familia_id, mes`,
    q`SELECT clave, el, n FROM recordatorios`,
    q`SELECT id, de, familia_id, grupo_id, destino, aviso_id, tema, doc, asunto, texto, adjunto, el, enterado, cerrada, visto, extra FROM consultas ORDER BY el`,
    q`SELECT consulta_id, de, texto, adjunto, el FROM consulta_mensajes ORDER BY el, id`,
    q`SELECT id, autor, titulo, texto, aviso_id, vence::text AS vence, para, creada, recordada, extra FROM tareas ORDER BY creada`,
    q`SELECT tarea_id, clave, el FROM tarea_hechas`,
    q`SELECT id, familia_id, alumno, grupo_id, dia::text AS dia, hora, quien, nota, creada, visto_el, visto_quien, extra FROM retiros ORDER BY creada`,
    q`SELECT perfil_id, n, ultimo::text AS ultimo FROM rachas`,
    q`SELECT 1`,
    q`SELECT id, familia_id, nombre, vinculo, mail, tel, estado, invitada_el FROM contactos WHERE quitado IS NULL ORDER BY n`,
    q`SELECT datos FROM boletines ORDER BY creada, id`,
    q`SELECT clave, valor FROM meta WHERE clave IN ('ruteo', 'areas', 'personas', 'legajos', 'asig', 'espacios', 'roles', 'reuniones', 'plantillas', 'prearmadas', 'prearmadasFuera', 'salas', 'reservas', 'reservasFuera')`
  ], { readOnly: true });
  const iso = d => (d ? new Date(d).toISOString() : null);
  // Los campos nuevos viven en 'extra': se suman al objeto sin pisar las columnas
  const con = (o, x) => (x && Object.keys(x).length ? { ...x, ...o } : o);

  const porFamilia = {};
  for (const c of contactos) {
    const o = { id: c.id, nombre: c.nombre, vinculo: c.vinculo || 'Contacto', mail: c.mail, tel: c.tel || '', estado: c.estado };
    if (c.invitada_el) o.invitadaEl = iso(c.invitada_el);
    (porFamilia[c.familia_id] ||= []).push(o);
  }
  const fam = f => { const o = { id: f.id, nombre: f.nombre, alumnos: f.alumnos }; if (porFamilia[f.id]) o.contactos = porFamilia[f.id]; return o; };
  const exFam = f => f.alumnos.length === 0 && f.idos.length > 0;
  const E = { version: 8, familias: familias.filter(f => !exFam(f)).map(fam) };
  const ex = familias.filter(exFam).map(f => ({ ...fam(f), alumnos: f.idos, baja: iso(f.baja) }));
  if (ex.length) E.exFamilias = ex;
  E.avisos = avisos.map(a => {
    const o = { id: a.id, titulo: a.titulo, texto: a.texto, autor: a.autor, fecha: iso(a.fecha), alcance: a.alcance, prioridad: a.prioridad, accion: a.accion, evento: a.evento };
    if (a.adjuntos && a.adjuntos.length) o.adjuntos = a.adjuntos;
    return con(o, a.extra);
  });
  E.lecturas = {};
  for (const a of avisos) E.lecturas[a.id] = {};
  for (const l of lecturas) {
    const r = { leido: iso(l.leido) };
    if (l.resp) { r.resp = l.resp; if (l.resp_el) r.respEl = iso(l.resp_el); }
    if (l.extra && l.extra.turno) r.turno = l.extra.turno;
    (E.lecturas[l.aviso_id] ||= {})[l.familia_id] = r;
  }
  E.pagos = pagos.map(p => {
    const o = { id: p.id, familia: p.familia_id, mes: p.mes, monto: p.monto, estado: p.estado };
    if (p.estado === 'pagado') { o.pagadoEl = p.pagado_el; o.medio = p.medio; o.recibo = p.recibo; }
    return o;
  });
  E.proximoRecibo = Math.max(1040, ...pagos.map(p => p.recibo || 0)) + 1;
  E.recordatorios = {};
  for (const r of recordatorios) E.recordatorios[r.clave] = { el: iso(r.el), n: r.n };
  const porConsulta = {};
  for (const m of mensajes) {
    const r = { de: m.de, texto: m.texto, el: iso(m.el) };
    if (m.adjunto) r.adjunto = m.adjunto;
    (porConsulta[m.consulta_id] ||= []).push(r);
  }
  E.consultas = consultas.map(c => {
    const o = { id: c.id, de: c.de, familia: c.familia_id, grupo: c.grupo_id, destino: c.destino, avisoId: c.aviso_id, tema: c.tema,
      asunto: c.asunto, texto: c.texto, el: iso(c.el), respuestas: porConsulta[c.id] || [], enterado: c.enterado ? iso(c.enterado) : false,
      cerrada: c.cerrada ? { el: iso(c.cerrada) } : null, visto: c.visto || {} };
    if (c.doc) o.doc = c.doc;
    if (c.adjunto) o.adjunto = c.adjunto;
    return con(o, c.extra);
  });
  const porTarea = {};
  for (const h of hechas) (porTarea[h.tarea_id] ||= {})[h.clave] = iso(h.el);
  E.tareas = tareas.map(t => {
    const o = { id: t.id, autor: t.autor, titulo: t.titulo, texto: t.texto, avisoId: t.aviso_id, vence: t.vence, para: t.para, hechas: porTarea[t.id] || {}, creada: iso(t.creada) };
    if (t.recordada) o.recordada = iso(t.recordada);
    return con(o, t.extra);
  });
  E.retiros = retiros.map(r => con({ id: r.id, familia: r.familia_id, alumno: r.alumno, grupo: r.grupo_id, dia: r.dia, hora: r.hora, quien: r.quien,
    nota: r.nota, creada: iso(r.creada), visto: r.visto_el ? { el: iso(r.visto_el), quien: r.visto_quien, ...(r.extra && r.extra.aprobada ? { aprobada: true } : {}) } : null }, r.extra));
  E.rachas = {};
  for (const r of rachas) E.rachas[r.perfil_id] = { n: r.n, ultimo: r.ultimo };
  // Boletines, secciones (a quién llega cada pedido) y el año lectivo (en noviembre y diciembre ya se prepara el que viene)
  E.boletines = boletines.map(b => b.datos);
  const mt = Object.fromEntries(metas.map(m => [m.clave, m.valor]));
  if (mt.ruteo) E.ruteo = mt.ruteo;
  E.areas = mt.areas || {};
  E.personas = (mt.personas || []).filter(p => !p.quitada);
  const hoy = new Date();
  E.anio = hoy.getMonth() >= 10 ? hoy.getFullYear() + 1 : hoy.getFullYear();
  E.legajos = mt.legajos || {};
  if (mt.asig && Object.keys(mt.asig).length) E.asig = mt.asig;
  // Espacios de cada persona, funciones por rol, reuniones de acompañamiento y plantillas de tareas (Gestión)
  E.espacios = mt.espacios || {};
  E.roles = mt.roles || {};
  E.reuniones = mt.reuniones || {};
  if (Array.isArray(mt.plantillas) && mt.plantillas.length) E.plantillas = mt.plantillas;
  // Tareas prearmadas que armó Gestión
  E.prearmadas = conEjemplos(Array.isArray(mt.prearmadas) ? mt.prearmadas : [], Array.isArray(mt.prearmadasFuera) ? mt.prearmadasFuera : []);
  // Salas y reservas (Gestión > Año escolar; lo de fábrica no se guarda hasta que se cambia)
  E.salas = Array.isArray(mt.salas) ? mt.salas : SALAS_INICIALES.map(x => ({ ...x }));
  E.reservas = todasLasReservas(mt);
  return E;
}

export default endpoint(['GET'], async () => {
  const E = await leerEstado();
  if (!E) return { vacio: true };
  return { estado: E };
});

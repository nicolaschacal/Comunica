// POST /api/accion { tipo, ... } → guarda en la base lo que se hizo en la app (la app ya lo muestra sin esperar).
// Publicar un aviso además manda la notificación push a quienes les llega.
import { endpoint, sql, ErrorHttp, fecha, texto, J } from './_lib/db.js';
import { avisarPerfiles, perfilesDeAviso, mensajeDeAviso } from './_lib/push.js';

const id = v => { const s = String(v || ''); if (!/^[\w-]{1,80}$/.test(s)) throw new ErrorHttp(400, 'id-invalido'); return s; };
const dia = v => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const lado = v => (v === 'familia' || v === 'personal' ? v : (() => { throw new ErrorHttp(400, 'lado-invalido'); })());

// Datos de ejemplo completos (los arma la app con fechas de hoy). Reemplaza todo menos las suscripciones push.
async function sembrar(c) {
  const q = sql();
  const E = c.estado || {};
  if (!Array.isArray(c.niveles) || !Array.isArray(c.grupos) || !Array.isArray(c.perfiles) || !Array.isArray(E.familias)) throw new ErrorHttp(400, 'datos-incompletos');
  const alumnos = E.familias.flatMap(f => f.alumnos.map((a, i) => ({ familia_id: f.id, nombre: a.nombre, grupo_id: a.grupo, orden: i })));
  const lecturas = Object.entries(E.lecturas || {}).flatMap(([a, fs]) => Object.entries(fs).map(([f, r]) => ({ aviso_id: a, familia_id: f, leido: r.leido, resp: r.resp || null, resp_el: r.respEl || null })));
  const mensajes = (E.consultas || []).flatMap(x => (x.respuestas || []).map(r => ({ consulta_id: x.id, de: r.de, texto: r.texto, adjunto: r.adjunto || null, el: r.el })));
  const hechas = (E.tareas || []).flatMap(t => Object.entries(t.hechas || {}).map(([k, el]) => ({ tarea_id: t.id, clave: k, el })));
  await q.transaction([
    q`TRUNCATE niveles, grupos, familias, alumnos, perfiles, avisos, lecturas, recordatorios, pagos, consultas, consulta_mensajes, tareas, tarea_hechas, retiros, rachas RESTART IDENTITY CASCADE`,
    q`INSERT INTO niveles (id, nombre) SELECT id, nombre FROM jsonb_to_recordset(${J(c.niveles)}::jsonb) AS x(id text, nombre text)`,
    q`INSERT INTO grupos (id, nombre, nivel_id, docente) SELECT id, nombre, nivel, docente FROM jsonb_to_recordset(${J(c.grupos)}::jsonb) AS x(id text, nombre text, nivel text, docente text)`,
    q`INSERT INTO familias (id, nombre, orden) SELECT id, nombre, (o - 1)::int FROM jsonb_to_recordset(${J(E.familias.map(f => ({ id: f.id, nombre: f.nombre })))}::jsonb) WITH ORDINALITY AS x(id text, nombre text, o bigint)`,
    q`INSERT INTO alumnos (familia_id, nombre, grupo_id, orden) SELECT familia_id, nombre, grupo_id, orden FROM jsonb_to_recordset(${J(alumnos)}::jsonb) AS x(familia_id text, nombre text, grupo_id text, orden int)`,
    q`INSERT INTO perfiles (id, rol, nombre, cargo, grupos, familia_id) SELECT id, rol, nombre, cargo, ARRAY(SELECT jsonb_array_elements_text(grupos)), familia FROM jsonb_to_recordset(${J(c.perfiles)}::jsonb) AS x(id text, rol text, nombre text, cargo text, grupos jsonb, familia text)`,
    q`INSERT INTO avisos (id, fecha, autor, titulo, texto, alcance, prioridad, accion, evento, adjuntos) SELECT id, fecha, autor, titulo, texto, alcance, COALESCE(prioridad, 'info'), accion, evento, COALESCE(adjuntos, '[]') FROM jsonb_to_recordset(${J(E.avisos)}::jsonb) AS x(id text, fecha timestamptz, autor text, titulo text, texto text, alcance jsonb, prioridad text, accion text, evento jsonb, adjuntos jsonb)`,
    q`INSERT INTO lecturas (aviso_id, familia_id, leido, resp, resp_el) SELECT * FROM jsonb_to_recordset(${J(lecturas)}::jsonb) AS x(aviso_id text, familia_id text, leido timestamptz, resp text, resp_el timestamptz)`,
    q`INSERT INTO pagos (id, familia_id, mes, monto, estado, pagado_el, medio, recibo) SELECT id, familia, mes, monto, estado, "pagadoEl", medio, recibo FROM jsonb_to_recordset(${J(E.pagos)}::jsonb) AS x(id text, familia text, mes text, monto int, estado text, "pagadoEl" date, medio text, recibo int)`,
    q`INSERT INTO consultas (id, de, familia_id, grupo_id, destino, aviso_id, tema, doc, asunto, texto, adjunto, el, enterado, cerrada, visto)
      SELECT id, de, familia, grupo, destino, "avisoId", tema, doc, asunto, texto, adjunto, el,
        CASE WHEN jsonb_typeof(enterado) = 'string' THEN (enterado #>> '{}')::timestamptz END, (cerrada ->> 'el')::timestamptz, COALESCE(visto, '{}')
      FROM jsonb_to_recordset(${J(E.consultas)}::jsonb) AS x(id text, de text, familia text, grupo text, destino text, "avisoId" text, tema text, doc text, asunto text, texto text, adjunto jsonb, el timestamptz, enterado jsonb, cerrada jsonb, visto jsonb)`,
    q`INSERT INTO consulta_mensajes (consulta_id, de, texto, adjunto, el) SELECT * FROM jsonb_to_recordset(${J(mensajes)}::jsonb) AS x(consulta_id text, de text, texto text, adjunto jsonb, el timestamptz)`,
    q`INSERT INTO tareas (id, autor, titulo, texto, aviso_id, vence, para, creada, recordada) SELECT id, autor, titulo, COALESCE(texto, ''), "avisoId", vence, ARRAY(SELECT jsonb_array_elements_text(para)), creada, recordada FROM jsonb_to_recordset(${J(E.tareas)}::jsonb) AS x(id text, autor text, titulo text, texto text, "avisoId" text, vence date, para jsonb, creada timestamptz, recordada timestamptz)`,
    q`INSERT INTO tarea_hechas (tarea_id, clave, el) SELECT * FROM jsonb_to_recordset(${J(hechas)}::jsonb) AS x(tarea_id text, clave text, el timestamptz)`,
    q`INSERT INTO retiros (id, familia_id, alumno, grupo_id, dia, hora, quien, nota, creada, visto_el, visto_quien) SELECT id, familia, alumno, grupo, dia, hora, quien, nota, creada, (visto ->> 'el')::timestamptz, visto ->> 'quien' FROM jsonb_to_recordset(${J(E.retiros)}::jsonb) AS x(id text, familia text, alumno text, grupo text, dia date, hora text, quien text, nota text, creada timestamptz, visto jsonb)`,
    q`INSERT INTO meta (clave, valor) VALUES ('sembrado', ${J({ el: new Date().toISOString(), dia: c.dia || null })}::jsonb) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`
  ]);
  return { ok: true };
}

const ACCIONES = {
  sembrar,
  // ---------- Avisos ----------
  async publicar(c) {
    const a = c.aviso || {};
    const av = { id: id(a.id), fecha: fecha(a.fecha), autor: id(a.autor), titulo: texto(a.titulo, 200), texto: texto(a.texto, 5000), alcance: a.alcance || { tipo: 'todos' },
      prioridad: a.prioridad === 'urgente' ? 'urgente' : 'info', accion: ['enterado', 'confirmar', 'autorizar'].includes(a.accion) ? a.accion : null,
      evento: a.evento || null, adjuntos: Array.isArray(a.adjuntos) ? a.adjuntos.slice(0, 3) : [] };
    if (!av.titulo || !av.texto) throw new ErrorHttp(400, 'aviso-incompleto');
    const [nuevo] = await sql()`INSERT INTO avisos (id, fecha, autor, titulo, texto, alcance, prioridad, accion, evento, adjuntos)
      VALUES (${av.id}, ${av.fecha}, ${av.autor}, ${av.titulo}, ${av.texto}, ${J(av.alcance)}::jsonb, ${av.prioridad}, ${av.accion}, ${J(av.evento)}::jsonb, ${J(av.adjuntos)}::jsonb)
      ON CONFLICT (id) DO NOTHING RETURNING id`;
    let push = 0;
    if (nuevo) push = await avisarPerfiles(await perfilesDeAviso(av), mensajeDeAviso(av));
    return { ok: true, push };
  },
  async leido(c) {
    await sql()`INSERT INTO lecturas (aviso_id, familia_id, leido) VALUES (${id(c.aviso)}, ${id(c.familia)}, ${fecha(c.el)}) ON CONFLICT DO NOTHING`;
    return { ok: true };
  },
  async responder(c) {
    const resp = c.resp === 'si' || c.resp === 'no' ? c.resp : null;
    const el = fecha(c.el);
    await sql()`INSERT INTO lecturas (aviso_id, familia_id, leido, resp, resp_el) VALUES (${id(c.aviso)}, ${id(c.familia)}, ${el}, ${resp}, ${resp ? el : null})
      ON CONFLICT (aviso_id, familia_id) DO UPDATE SET resp = EXCLUDED.resp, resp_el = EXCLUDED.resp_el`;
    return { ok: true };
  },
  async recordar(c) {
    const clave = String(c.clave || '').slice(0, 80);
    if (!clave) throw new ErrorHttp(400, 'falta-clave');
    await sql()`INSERT INTO recordatorios (clave, el, n) VALUES (${clave}, ${fecha(c.el)}, ${Number(c.n) || 0})
      ON CONFLICT (clave) DO UPDATE SET el = EXCLUDED.el, n = EXCLUDED.n`;
    return { ok: true };
  },
  // ---------- Pagos ----------
  async pago(c) {
    const [p] = await sql()`UPDATE pagos SET estado = 'pagado', pagado_el = ${dia(c.pagadoEl) || new Date().toISOString().slice(0, 10)}, medio = ${texto(c.medio, 40)},
        recibo = (SELECT COALESCE(MAX(recibo), 1040) + 1 FROM pagos)
      WHERE id = ${id(c.id)} AND estado <> 'pagado' RETURNING recibo`;
    return { ok: true, recibo: p ? p.recibo : null };
  },
  // ---------- Consultas ----------
  async consulta(c) {
    const x = c.consulta || {};
    await sql()`INSERT INTO consultas (id, de, familia_id, grupo_id, destino, aviso_id, tema, doc, asunto, texto, adjunto, el, visto)
      VALUES (${id(x.id)}, ${lado(x.de)}, ${id(x.familia)}, ${x.grupo ? id(x.grupo) : null}, ${texto(x.destino, 20)}, ${x.avisoId ? id(x.avisoId) : null},
        ${texto(x.tema, 20)}, ${texto(x.doc, 80)}, ${texto(x.asunto, 200)}, ${texto(x.texto, 5000)}, ${J(x.adjunto || null)}::jsonb, ${fecha(x.el)}, ${J(x.visto || {})}::jsonb)
      ON CONFLICT (id) DO NOTHING`;
    return { ok: true };
  },
  async consultaResponder(c) {
    const q = sql();
    const l = lado(c.de); const el = fecha(c.el); const cid = id(c.id);
    await q.transaction([
      q`INSERT INTO consulta_mensajes (consulta_id, de, texto, adjunto, el) SELECT ${cid}, ${l}, ${texto(c.texto, 5000)}, ${J(c.adjunto || null)}::jsonb, ${el} WHERE EXISTS (SELECT 1 FROM consultas WHERE id = ${cid} AND cerrada IS NULL)`,
      q`UPDATE consultas SET visto = visto || jsonb_build_object(${l}::text, ${el}::text), cerrada = CASE WHEN ${!!c.cerrar && l === 'personal'} THEN ${el}::timestamptz ELSE cerrada END WHERE id = ${cid} AND cerrada IS NULL`
    ]);
    return { ok: true };
  },
  async consultaEnterado(c) {
    const el = fecha(c.el);
    await sql()`UPDATE consultas SET enterado = ${el}, visto = visto || jsonb_build_object('familia', ${el}::text) WHERE id = ${id(c.id)} AND cerrada IS NULL AND enterado IS NULL`;
    return { ok: true };
  },
  async consultaCerrar(c) {
    const el = fecha(c.el);
    await sql()`UPDATE consultas SET cerrada = ${el}, visto = visto || jsonb_build_object('personal', ${el}::text) WHERE id = ${id(c.id)} AND cerrada IS NULL`;
    return { ok: true };
  },
  async consultaVisto(c) {
    await sql()`UPDATE consultas SET visto = visto || jsonb_build_object(${lado(c.lado)}::text, ${fecha(c.el)}::text) WHERE id = ${id(c.id)}`;
    return { ok: true };
  },
  // ---------- Tareas ----------
  async tarea(c) {
    const t = c.tarea || {};
    const para = (Array.isArray(t.para) ? t.para : []).map(String).filter(k => /^[fu]:[\w-]+$/.test(k)).slice(0, 200);
    await sql()`INSERT INTO tareas (id, autor, titulo, texto, aviso_id, vence, para, creada)
      VALUES (${id(t.id)}, ${id(t.autor)}, ${texto(t.titulo, 200)}, ${texto(t.texto, 2000) || ''}, ${t.avisoId ? id(t.avisoId) : null}, ${dia(t.vence)}, ${para}, ${fecha(t.creada)})
      ON CONFLICT (id) DO NOTHING`;
    return { ok: true };
  },
  async tareaMarcar(c) {
    const clave = String(c.clave || '');
    if (!/^[fu]:[\w-]+$/.test(clave)) throw new ErrorHttp(400, 'clave-invalida');
    if (c.hecha) await sql()`INSERT INTO tarea_hechas (tarea_id, clave, el) VALUES (${id(c.id)}, ${clave}, ${fecha(c.el)}) ON CONFLICT DO NOTHING`;
    else await sql()`DELETE FROM tarea_hechas WHERE tarea_id = ${id(c.id)} AND clave = ${clave}`;
    return { ok: true };
  },
  async tareaRecordar(c) {
    await sql()`UPDATE tareas SET recordada = ${fecha(c.el)} WHERE id = ${id(c.id)}`;
    return { ok: true };
  },
  // ---------- Retiros ----------
  async retiro(c) {
    const r = c.retiro || {};
    if (!dia(r.dia)) throw new ErrorHttp(400, 'dia-invalido');
    await sql()`INSERT INTO retiros (id, familia_id, alumno, grupo_id, dia, hora, quien, nota, creada)
      VALUES (${id(r.id)}, ${id(r.familia)}, ${texto(r.alumno, 80)}, ${id(r.grupo)}, ${r.dia}, ${texto(r.hora, 10)}, ${texto(r.quien, 120)}, ${texto(r.nota, 500)}, ${fecha(r.creada)})
      ON CONFLICT (id) DO NOTHING`;
    return { ok: true };
  },
  async retiroVisto(c) {
    await sql()`UPDATE retiros SET visto_el = ${fecha(c.el)}, visto_quien = ${texto(c.quien, 120)} WHERE id = ${id(c.id)} AND visto_el IS NULL`;
    return { ok: true };
  },
  // ---------- Racha ----------
  async racha(c) {
    if (!dia(c.ultimo)) throw new ErrorHttp(400, 'dia-invalido');
    await sql()`INSERT INTO rachas (perfil_id, n, ultimo) VALUES (${id(c.perfil)}, ${Math.max(0, Number(c.n) || 0)}, ${c.ultimo})
      ON CONFLICT (perfil_id) DO UPDATE SET n = EXCLUDED.n, ultimo = EXCLUDED.ultimo`;
    return { ok: true };
  }
};

export default endpoint(['POST'], async (req, c) => {
  const f = ACCIONES[c.tipo];
  if (!f) throw new ErrorHttp(400, 'accion-desconocida');
  return f(c);
});

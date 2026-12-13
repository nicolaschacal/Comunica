// POST /api/accion { tipo, ... } → guarda en la base lo que se hizo en la app (la app ya lo muestra sin esperar).
// Publicar un aviso además manda la notificación push a quienes les llega.
import { endpoint, sql, ErrorHttp, fecha, texto, J } from './_lib/db.js';
import { avisarPerfiles, perfilesDeAviso, mensajeDeAviso, perfilesDeTarea, mensajeDeTarea, perfilesDeConsulta, mensajeDeConsulta, perfilesDeRetiro, mensajeDeRetiro } from './_lib/push.js';

const id = v => { const s = String(v || ''); if (!/^[\w-]{1,80}$/.test(s)) throw new ErrorHttp(400, 'id-invalido'); return s; };
const dia = v => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
// Lo que la app manda y no tiene columna propia (Agenda, destacado, autor real, prioridad, lote, adjuntos...) va en 'extra'
const BASE = {
  aviso: ['id', 'fecha', 'autor', 'titulo', 'texto', 'alcance', 'prioridad', 'accion', 'evento', 'adjuntos'],
  consulta: ['id', 'de', 'familia', 'grupo', 'destino', 'avisoId', 'tema', 'doc', 'asunto', 'texto', 'adjunto', 'el', 'enterado', 'cerrada', 'visto', 'respuestas'],
  tarea: ['id', 'autor', 'titulo', 'texto', 'avisoId', 'vence', 'para', 'creada', 'recordada', 'hechas'],
  retiro: ['id', 'familia', 'alumno', 'grupo', 'dia', 'hora', 'quien', 'nota', 'creada', 'visto'],
  lectura: ['leido', 'resp', 'respEl']
};
const extra = (o, tipo) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => !BASE[tipo].includes(k) && v !== undefined));
const ACCION_AVISO = ['enterado', 'confirmar', 'autorizar', 'agendar'];
const TURNO = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
const lado = v => (v === 'familia' || v === 'personal' ? v : (() => { throw new ErrorHttp(400, 'lado-invalido'); })());

// Datos de ejemplo completos (los arma la app con fechas de hoy). Reemplaza todo menos las suscripciones push.
// Inserciones compartidas por sembrar (base vacía) y completar (suma solo lo que falta). Nunca pisan una fila que ya está.
function insertarAvisos(q, avisos) {
  const filas = (avisos || []).map(a => ({ ...a, extra: extra(a, 'aviso') }));
  return [q`INSERT INTO avisos (id, fecha, autor, titulo, texto, alcance, prioridad, accion, evento, adjuntos, extra) SELECT id, fecha, autor, titulo, texto, alcance, COALESCE(prioridad, 'info'), accion, evento, COALESCE(adjuntos, '[]'), COALESCE(extra, '{}') FROM jsonb_to_recordset(${J(filas)}::jsonb) AS x(id text, fecha timestamptz, autor text, titulo text, texto text, alcance jsonb, prioridad text, accion text, evento jsonb, adjuntos jsonb, extra jsonb) ON CONFLICT (id) DO NOTHING`];
}
function insertarResto(q, E, mensajes, hechas) {
  const consultas = (E.consultas || []).map(x => ({ ...x, extra: extra(x, 'consulta') }));
  const tareas = (E.tareas || []).map(t => ({ ...t, extra: extra(t, 'tarea') }));
  const retiros = (E.retiros || []).map(r => ({ ...r, extra: extra(r, 'retiro') }));
  return [
    q`INSERT INTO consultas (id, de, familia_id, grupo_id, destino, aviso_id, tema, doc, asunto, texto, adjunto, el, enterado, cerrada, visto, extra)
      SELECT id, de, familia, grupo, destino, "avisoId", tema, doc, asunto, texto, adjunto, el,
        CASE WHEN jsonb_typeof(enterado) = 'string' THEN (enterado #>> '{}')::timestamptz END, (cerrada ->> 'el')::timestamptz, COALESCE(visto, '{}'), COALESCE(extra, '{}')
      FROM jsonb_to_recordset(${J(consultas)}::jsonb) AS x(id text, de text, familia text, grupo text, destino text, "avisoId" text, tema text, doc text, asunto text, texto text, adjunto jsonb, el timestamptz, enterado jsonb, cerrada jsonb, visto jsonb, extra jsonb)
      ON CONFLICT (id) DO NOTHING`,
    q`INSERT INTO consulta_mensajes (consulta_id, de, texto, adjunto, el) SELECT * FROM jsonb_to_recordset(${J(mensajes)}::jsonb) AS x(consulta_id text, de text, texto text, adjunto jsonb, el timestamptz)`,
    q`INSERT INTO tareas (id, autor, titulo, texto, aviso_id, vence, para, creada, recordada, extra) SELECT id, autor, titulo, COALESCE(texto, ''), "avisoId", vence, ARRAY(SELECT jsonb_array_elements_text(para)), creada, recordada, COALESCE(extra, '{}') FROM jsonb_to_recordset(${J(tareas)}::jsonb) AS x(id text, autor text, titulo text, texto text, "avisoId" text, vence date, para jsonb, creada timestamptz, recordada timestamptz, extra jsonb) ON CONFLICT (id) DO NOTHING`,
    q`INSERT INTO tarea_hechas (tarea_id, clave, el) SELECT * FROM jsonb_to_recordset(${J(hechas)}::jsonb) AS x(tarea_id text, clave text, el timestamptz) ON CONFLICT DO NOTHING`,
    q`INSERT INTO retiros (id, familia_id, alumno, grupo_id, dia, hora, quien, nota, creada, visto_el, visto_quien, extra) SELECT id, familia, alumno, grupo, dia, hora, quien, nota, creada, (visto ->> 'el')::timestamptz, visto ->> 'quien', COALESCE(extra, '{}') FROM jsonb_to_recordset(${J(retiros)}::jsonb) AS x(id text, familia text, alumno text, grupo text, dia date, hora text, quien text, nota text, creada timestamptz, visto jsonb, extra jsonb) ON CONFLICT (id) DO NOTHING`
  ];
}

// Pasa una base que ya tiene datos a la versión 2 (la de la maqueta), sin borrar ni pisar nada:
// suma los perfiles, familias, avisos, mensajes, tareas y lecturas de ejemplo que falten y completa los campos nuevos
// de los avisos de ejemplo. Lo que la gente ya hizo (lecturas, respuestas, pagos, avisos propios) queda igual.
async function completar(c) {
  const q = sql();
  const E = c.estado || {};
  if (!Array.isArray(c.perfiles) || !Array.isArray(E.familias) || !Array.isArray(E.avisos)) throw new ErrorHttp(400, 'datos-incompletos');
  const [hecho] = await q`SELECT 1 FROM meta WHERE clave = 'datos-v2'`;
  if (hecho) return { ok: true, ya: true };
  const famsAntes = new Set((await q`SELECT id FROM familias`).map(f => f.id));
  const avisosAntes = new Set((await q`SELECT id FROM avisos`).map(a => a.id));
  const tareasAntes = new Set((await q`SELECT id FROM tareas`).map(t => t.id));
  const consultasAntes = new Set((await q`SELECT id FROM consultas`).map(x => x.id));
  const famsNuevas = E.familias.filter(f => !famsAntes.has(f.id));
  const alumnos = famsNuevas.flatMap(f => f.alumnos.map((a, i) => ({ familia_id: f.id, nombre: a.nombre, grupo_id: a.grupo, orden: i })));
  const [{ m }] = await q`SELECT COALESCE(MAX(orden), 0) AS m FROM familias`;
  // Lecturas de ejemplo solo de avisos nuevos o de familias nuevas: las demás son de la gente y no se tocan
  const lecturas = Object.entries(E.lecturas || {}).flatMap(([a, fs]) => Object.entries(fs)
    .filter(([f]) => !avisosAntes.has(a) || !famsAntes.has(f))
    .map(([f, r]) => ({ aviso_id: a, familia_id: f, leido: r.leido, resp: r.resp || null, resp_el: r.respEl || null, extra: extra(r, 'lectura') })));
  const nuevasC = (E.consultas || []).filter(x => !consultasAntes.has(x.id));
  const mensajes = nuevasC.flatMap(x => (x.respuestas || []).map(r => ({ consulta_id: x.id, de: r.de, texto: r.texto, adjunto: r.adjunto || null, el: r.el })));
  const nuevasT = (E.tareas || []).filter(t => !tareasAntes.has(t.id));
  const hechas = nuevasT.flatMap(t => Object.entries(t.hechas || {}).map(([k, el]) => ({ tarea_id: t.id, clave: k, el })));
  // Avisos de ejemplo que ya estaban: se suman los campos nuevos (destacado, Agenda) y el botón que les faltaba
  const viejos = E.avisos.filter(a => avisosAntes.has(a.id)).map(a => ({ id: a.id, accion: a.accion || null, extra: extra(a, 'aviso') }));
  const t1 = (E.tareas || []).find(t => t.id === 't1');
  await q.transaction([
    q`INSERT INTO perfiles (id, rol, nombre, cargo, grupos, familia_id) SELECT id, rol, nombre, cargo, ARRAY(SELECT jsonb_array_elements_text(grupos)), familia FROM jsonb_to_recordset(${J(c.perfiles)}::jsonb) AS x(id text, rol text, nombre text, cargo text, grupos jsonb, familia text) ON CONFLICT (id) DO NOTHING`,
    q`INSERT INTO familias (id, nombre, orden) SELECT id, nombre, orden FROM jsonb_to_recordset(${J(famsNuevas.map((f, i) => ({ id: f.id, nombre: f.nombre, orden: m + 1 + i })))}::jsonb) AS x(id text, nombre text, orden int) ON CONFLICT (id) DO NOTHING`,
    q`INSERT INTO alumnos (familia_id, nombre, grupo_id, orden) SELECT familia_id, nombre, grupo_id, orden FROM jsonb_to_recordset(${J(alumnos)}::jsonb) AS x(familia_id text, nombre text, grupo_id text, orden int)`,
    // Cuotas de las familias nuevas, con recibos que siguen la numeración que ya hay
    q`INSERT INTO pagos (id, familia_id, mes, monto, estado, pagado_el, medio, recibo)
      SELECT id, familia, mes, monto, estado, "pagadoEl", medio,
        CASE WHEN estado = 'pagado' THEN (SELECT COALESCE(MAX(recibo), 1040) FROM pagos) + row_number() OVER (PARTITION BY estado = 'pagado' ORDER BY "pagadoEl", id) END
      FROM jsonb_to_recordset(${J((E.pagos || []).filter(p => famsNuevas.some(f => f.id === p.familia)))}::jsonb) AS x(id text, familia text, mes text, monto int, estado text, "pagadoEl" date, medio text)
      ON CONFLICT (id) DO NOTHING`,
    ...insertarAvisos(q, E.avisos.filter(a => !avisosAntes.has(a.id))),
    q`UPDATE avisos a SET extra = x.extra || a.extra, accion = COALESCE(a.accion, x.accion) FROM jsonb_to_recordset(${J(viejos)}::jsonb) AS x(id text, accion text, extra jsonb) WHERE a.id = x.id`,
    q`INSERT INTO lecturas (aviso_id, familia_id, leido, resp, resp_el, extra) SELECT * FROM jsonb_to_recordset(${J(lecturas)}::jsonb) AS x(aviso_id text, familia_id text, leido timestamptz, resp text, resp_el timestamptz, extra jsonb) ON CONFLICT DO NOTHING`,
    ...insertarResto(q, { consultas: nuevasC, tareas: nuevasT, retiros: (E.retiros || []) }, mensajes, hechas),
    // La tarea de ejemplo de la salida al museo pasó a ser entregar la autorización impresa (solo si nadie la cambió)
    q`UPDATE tareas SET titulo = ${t1 ? t1.titulo : ''}, texto = ${t1 ? t1.texto : ''} WHERE id = 't1' AND titulo = 'Traer la merienda compartida' AND ${!!t1}`,
    q`INSERT INTO meta (clave, valor) VALUES ('datos-v2', ${J({ el: new Date().toISOString() })}::jsonb) ON CONFLICT (clave) DO NOTHING`
  ]);
  return { ok: true };
}

async function sembrar(c) {
  const q = sql();
  const E = c.estado || {};
  if (!Array.isArray(c.niveles) || !Array.isArray(c.grupos) || !Array.isArray(c.perfiles) || !Array.isArray(E.familias)) throw new ErrorHttp(400, 'datos-incompletos');
  const alumnos = E.familias.flatMap(f => f.alumnos.map((a, i) => ({ familia_id: f.id, nombre: a.nombre, grupo_id: a.grupo, orden: i })));
  const lecturas = Object.entries(E.lecturas || {}).flatMap(([a, fs]) => Object.entries(fs).map(([f, r]) => ({ aviso_id: a, familia_id: f, leido: r.leido, resp: r.resp || null, resp_el: r.respEl || null, extra: extra(r, 'lectura') })));
  const mensajes = (E.consultas || []).flatMap(x => (x.respuestas || []).map(r => ({ consulta_id: x.id, de: r.de, texto: r.texto, adjunto: r.adjunto || null, el: r.el })));
  const hechas = (E.tareas || []).flatMap(t => Object.entries(t.hechas || {}).map(([k, el]) => ({ tarea_id: t.id, clave: k, el })));
  await q.transaction([
    q`TRUNCATE niveles, grupos, familias, alumnos, perfiles, avisos, lecturas, recordatorios, pagos, consultas, consulta_mensajes, tareas, tarea_hechas, retiros, rachas RESTART IDENTITY CASCADE`,
    q`INSERT INTO niveles (id, nombre) SELECT id, nombre FROM jsonb_to_recordset(${J(c.niveles)}::jsonb) AS x(id text, nombre text)`,
    q`INSERT INTO grupos (id, nombre, nivel_id, docente) SELECT id, nombre, nivel, docente FROM jsonb_to_recordset(${J(c.grupos)}::jsonb) AS x(id text, nombre text, nivel text, docente text)`,
    q`INSERT INTO familias (id, nombre, orden) SELECT id, nombre, orden FROM jsonb_to_recordset(${J(E.familias.map((f, i) => ({ id: f.id, nombre: f.nombre, orden: i })))}::jsonb) AS x(id text, nombre text, orden int)`,
    q`INSERT INTO alumnos (familia_id, nombre, grupo_id, orden) SELECT familia_id, nombre, grupo_id, orden FROM jsonb_to_recordset(${J(alumnos)}::jsonb) AS x(familia_id text, nombre text, grupo_id text, orden int)`,
    q`INSERT INTO perfiles (id, rol, nombre, cargo, grupos, familia_id) SELECT id, rol, nombre, cargo, ARRAY(SELECT jsonb_array_elements_text(grupos)), familia FROM jsonb_to_recordset(${J(c.perfiles)}::jsonb) AS x(id text, rol text, nombre text, cargo text, grupos jsonb, familia text)`,
    ...insertarAvisos(q, E.avisos),
    q`INSERT INTO lecturas (aviso_id, familia_id, leido, resp, resp_el, extra) SELECT * FROM jsonb_to_recordset(${J(lecturas)}::jsonb) AS x(aviso_id text, familia_id text, leido timestamptz, resp text, resp_el timestamptz, extra jsonb)`,
    q`INSERT INTO pagos (id, familia_id, mes, monto, estado, pagado_el, medio, recibo) SELECT id, familia, mes, monto, estado, "pagadoEl", medio, recibo FROM jsonb_to_recordset(${J(E.pagos)}::jsonb) AS x(id text, familia text, mes text, monto int, estado text, "pagadoEl" date, medio text, recibo int)`,
    ...insertarResto(q, E, mensajes, hechas),
    q`INSERT INTO meta (clave, valor) VALUES ('sembrado', ${J({ el: new Date().toISOString(), dia: c.dia || null })}::jsonb) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`,
    q`INSERT INTO meta (clave, valor) VALUES ('datos-v2', ${J({ el: new Date().toISOString() })}::jsonb) ON CONFLICT (clave) DO NOTHING`
  ]);
  return { ok: true };
}

const ACCIONES = {
  sembrar,
  completar,
  // ---------- Avisos ----------
  async publicar(c) {
    const a = c.aviso || {};
    const av = { id: id(a.id), fecha: fecha(a.fecha), autor: id(a.autor), titulo: texto(a.titulo, 200), texto: texto(a.texto, 5000), alcance: a.alcance || { tipo: 'todos' },
      prioridad: a.prioridad === 'urgente' ? 'urgente' : 'info', accion: ACCION_AVISO.includes(a.accion) ? a.accion : null,
      evento: a.evento || null, adjuntos: Array.isArray(a.adjuntos) ? a.adjuntos.slice(0, 3) : [], extra: extra(a, 'aviso') };
    if (av.extra.autorId) av.extra.autorId = id(av.extra.autorId);
    if (!av.titulo || !av.texto) throw new ErrorHttp(400, 'aviso-incompleto');
    const [nuevo] = await sql()`INSERT INTO avisos (id, fecha, autor, titulo, texto, alcance, prioridad, accion, evento, adjuntos, extra)
      VALUES (${av.id}, ${av.fecha}, ${av.autor}, ${av.titulo}, ${av.texto}, ${J(av.alcance)}::jsonb, ${av.prioridad}, ${av.accion}, ${J(av.evento)}::jsonb, ${J(av.adjuntos)}::jsonb, ${J(av.extra)}::jsonb)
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
    // Agenda: el turno elegido. Si otra familia ya lo tomó, no se guarda y la app lo vuelve a mostrar libre/ocupado
    const turno = c.turno == null ? null : String(c.turno);
    if (turno !== null && !TURNO.test(turno)) throw new ErrorHttp(400, 'turno-invalido');
    try {
      await sql()`INSERT INTO lecturas (aviso_id, familia_id, leido, resp, resp_el, extra) VALUES (${id(c.aviso)}, ${id(c.familia)}, ${el}, ${resp}, ${resp ? el : null}, ${J(turno ? { turno } : {})}::jsonb)
        ON CONFLICT (aviso_id, familia_id) DO UPDATE SET resp = EXCLUDED.resp, resp_el = EXCLUDED.resp_el,
          extra = CASE WHEN ${turno !== null} THEN lecturas.extra || EXCLUDED.extra WHEN ${resp === null} THEN lecturas.extra - 'turno' ELSE lecturas.extra END`;
    } catch (e) {
      if (e.code === '23505') return { ok: false, ocupado: true };
      throw e;
    }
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
    const ex = extra(x, 'consulta');
    const [nuevo] = await sql()`INSERT INTO consultas (id, de, familia_id, grupo_id, destino, aviso_id, tema, doc, asunto, texto, adjunto, el, visto, extra)
      VALUES (${id(x.id)}, ${lado(x.de)}, ${id(x.familia)}, ${x.grupo ? id(x.grupo) : null}, ${texto(x.destino, 20)}, ${x.avisoId ? id(x.avisoId) : null},
        ${texto(x.tema, 20)}, ${texto(x.doc, 80)}, ${texto(x.asunto, 200)}, ${texto(x.texto, 5000)}, ${J(x.adjunto || null)}::jsonb, ${fecha(x.el)}, ${J(x.visto || {})}::jsonb, ${J(ex)}::jsonb)
      ON CONFLICT (id) DO NOTHING RETURNING id`;
    let push = 0;
    if (nuevo) { const k = { ...x, extra: ex }; push = await avisarPerfiles(await perfilesDeConsulta(k, x.de), mensajeDeConsulta(k, x.texto)); }
    return { ok: true, push };
  },
  async consultaResponder(c) {
    const q = sql();
    const l = lado(c.de); const el = fecha(c.el); const cid = id(c.id);
    const [nuevo] = await q.transaction([
      q`INSERT INTO consulta_mensajes (consulta_id, de, texto, adjunto, el) SELECT ${cid}, ${l}, ${texto(c.texto, 5000)}, ${J(c.adjunto || null)}::jsonb, ${el} WHERE EXISTS (SELECT 1 FROM consultas WHERE id = ${cid} AND cerrada IS NULL) RETURNING id`,
      q`UPDATE consultas SET visto = visto || jsonb_build_object(${l}::text, ${el}::text), cerrada = CASE WHEN ${!!c.cerrar && l === 'personal'} THEN ${el}::timestamptz ELSE cerrada END WHERE id = ${cid} AND cerrada IS NULL`
    ]);
    // La respuesta le llega al otro lado de la conversación
    let push = 0;
    if (nuevo && nuevo.length) {
      const [k] = await q`SELECT id, de, familia_id AS familia, grupo_id AS grupo, destino, asunto, extra FROM consultas WHERE id = ${cid}`;
      if (k) push = await avisarPerfiles(await perfilesDeConsulta(k, l), mensajeDeConsulta(k, c.texto));
    }
    return { ok: true, push };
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
  async consultaRecordar(c) {
    const ids = (Array.isArray(c.ids) ? c.ids : []).slice(0, 500).map(id);
    await sql()`UPDATE consultas SET extra = extra || jsonb_build_object('recordada', ${fecha(c.el)}::text) WHERE id = ANY(${ids})`;
    return { ok: true };
  },
  // ---------- Tareas ----------
  async tarea(c) {
    const t = c.tarea || {};
    const para = (Array.isArray(t.para) ? t.para : []).map(String).filter(k => /^[fu]:[\w-]+$/.test(k)).slice(0, 200);
    const ex = extra(t, 'tarea');
    const [nuevo] = await sql()`INSERT INTO tareas (id, autor, titulo, texto, aviso_id, vence, para, creada, extra)
      VALUES (${id(t.id)}, ${id(t.autor)}, ${texto(t.titulo, 200)}, ${texto(t.texto, 2000) || ''}, ${t.avisoId ? id(t.avisoId) : null}, ${dia(t.vence)}, ${para}, ${fecha(t.creada)}, ${J(ex)}::jsonb)
      ON CONFLICT (id) DO NOTHING RETURNING id`;
    let push = 0;
    if (nuevo) { const k = { ...t, para, extra: ex }; push = await avisarPerfiles(await perfilesDeTarea(k), mensajeDeTarea(k)); }
    return { ok: true, push };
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
    const [nuevo] = await sql()`INSERT INTO retiros (id, familia_id, alumno, grupo_id, dia, hora, quien, nota, creada, extra)
      VALUES (${id(r.id)}, ${id(r.familia)}, ${texto(r.alumno, 80)}, ${id(r.grupo)}, ${r.dia}, ${texto(r.hora, 10)}, ${texto(r.quien, 120)}, ${texto(r.nota, 500)}, ${fecha(r.creada)}, ${J(extra(r, 'retiro'))}::jsonb)
      ON CONFLICT (id) DO NOTHING RETURNING id`;
    let push = 0;
    if (nuevo) push = await avisarPerfiles(await perfilesDeRetiro(r), mensajeDeRetiro(r));
    return { ok: true, push };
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

// POST /api/accion { tipo, ... } → guarda en la base lo que se hizo en la app (la app ya lo muestra sin esperar).
// Publicar un aviso además manda la notificación push a quienes les llega.
import { endpoint, sql, ErrorHttp, fecha, texto, J } from './_lib/db.js';
import { avisarPerfiles, perfilesDeAviso, mensajeDeAviso, perfilesDeTarea, mensajeDeTarea, perfilesDeConsulta, mensajeDeConsulta, perfilesDeRetiro, mensajeDeRetiro, perfilesDeNombres, nombreDe, diaCorto } from './_lib/push.js';
import { guardarArchivos } from './_lib/archivos.js';
import { SALAS_INICIALES, AVISOS_EJEMPLO, todasLasReservas, salasDe, fijoQueChoca } from './_lib/semillas.js';

const id = v => { const s = String(v || ''); if (!/^[\w-]{1,80}$/.test(s)) throw new ErrorHttp(400, 'id-invalido'); return s; };
// Quien lee o responde: una familia, o una persona del equipo ('u:<perfil>')
const lector = v => { const s = String(v || ''); if (!/^(u:)?[\w-]{1,80}$/.test(s)) throw new ErrorHttp(400, 'id-invalido'); return s; };
const dia = v => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
// Lo que la app manda y no tiene columna propia (Agenda, destacado, autor real, prioridad, lote, adjuntos...) va en 'extra'
const BASE = {
  aviso: ['id', 'fecha', 'autor', 'titulo', 'texto', 'alcance', 'prioridad', 'accion', 'evento', 'adjuntos'],
  consulta: ['id', 'de', 'familia', 'grupo', 'destino', 'avisoId', 'tema', 'doc', 'asunto', 'texto', 'adjunto', 'el', 'enterado', 'cerrada', 'visto', 'respuestas'],
  tarea: ['id', 'autor', 'titulo', 'texto', 'avisoId', 'vence', 'para', 'creada', 'recordada', 'hechas'],
  // Retiro, Ausencia y Compra se guardan aparte; en la app viven con los avisos (forma, fecha y alcance los vuelve a poner la app)
  retiro: ['id', 'familia', 'alumno', 'grupo', 'dia', 'hora', 'quien', 'nota', 'creada', 'visto', 'forma', 'fecha', 'alcance'],
  lectura: ['leido', 'resp', 'respEl']
};
const extra = (o, tipo) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => !BASE[tipo].includes(k) && v !== undefined));
const ACCION_AVISO = ['enterado', 'confirmar', 'autorizar', 'agendar'];
const TURNO = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
// Lado de una conversación: familia o personal; en un mensaje entre dos del equipo, el perfil de cada uno
const lado = v => (v === 'familia' || v === 'personal' || /^[\w-]{1,80}$/.test(String(v || '')) ? String(v) : (() => { throw new ErrorHttp(400, 'lado-invalido'); })());

// Datos de ejemplo completos (los arma la app con fechas de hoy). Reemplaza todo menos las suscripciones push.
// Inserciones de sembrar. Nunca pisan una fila que ya está.
function insertarAvisos(q, avisos) {
  const filas = (avisos || []).map(a => ({ ...a, extra: extra(a, 'aviso') }));
  return [q`INSERT INTO avisos (id, fecha, autor, titulo, texto, alcance, prioridad, accion, evento, adjuntos, extra) SELECT id, fecha, autor, titulo, texto, alcance, COALESCE(prioridad, 'info'), accion, evento, COALESCE(adjuntos, '[]'), COALESCE(extra, '{}') FROM jsonb_to_recordset(${J(filas)}::jsonb) AS x(id text, fecha timestamptz, autor text, titulo text, texto text, alcance jsonb, prioridad text, accion text, evento jsonb, adjuntos jsonb, extra jsonb) ON CONFLICT (id) DO NOTHING`];
}
function insertarResto(q, E, mensajes, hechas) {
  const consultas = (E.consultas || []).map(x => ({ ...x, extra: extra(x, 'consulta') }));
  const tareas = (E.tareas || []).map(t => ({ ...t, extra: extra(t, 'tarea') }));
  const retiros = (E.retiros || []).map(r => ({ ...r, extra: { ...extra(r, 'retiro'), ...(r.visto && r.visto.aprobada ? { aprobada: true } : {}) } }));
  return [
    q`INSERT INTO consultas (id, de, familia_id, grupo_id, destino, aviso_id, tema, doc, asunto, texto, adjunto, el, enterado, cerrada, visto, extra)
      SELECT id, de, familia, grupo, destino, "avisoId", tema, doc, asunto, texto, adjunto, el,
        CASE WHEN jsonb_typeof(enterado) = 'string' THEN (enterado #>> '{}')::timestamptz END, (cerrada ->> 'el')::timestamptz, COALESCE(visto, '{}'), COALESCE(extra, '{}')
      FROM jsonb_to_recordset(${J(consultas)}::jsonb) AS x(id text, de text, familia text, grupo text, destino text, "avisoId" text, tema text, doc text, asunto text, texto text, adjunto jsonb, el timestamptz, enterado jsonb, cerrada jsonb, visto jsonb, extra jsonb)
      ON CONFLICT (id) DO NOTHING`,
    q`INSERT INTO consulta_mensajes (consulta_id, de, texto, adjunto, el) SELECT * FROM jsonb_to_recordset(${J(mensajes)}::jsonb) AS x(consulta_id text, de text, texto text, adjunto jsonb, el timestamptz)`,
    q`INSERT INTO tareas (id, autor, titulo, texto, aviso_id, vence, para, creada, recordada, extra) SELECT id, autor, titulo, COALESCE(texto, ''), "avisoId", vence, ARRAY(SELECT jsonb_array_elements_text(para)), creada, recordada, COALESCE(extra, '{}') FROM jsonb_to_recordset(${J(tareas)}::jsonb) AS x(id text, autor text, titulo text, texto text, "avisoId" text, vence date, para jsonb, creada timestamptz, recordada timestamptz, extra jsonb) ON CONFLICT (id) DO NOTHING`,
    q`INSERT INTO tarea_hechas (tarea_id, clave, el) SELECT * FROM jsonb_to_recordset(${J(hechas)}::jsonb) AS x(tarea_id text, clave text, el timestamptz) ON CONFLICT DO NOTHING`,
    insertarRetiros(q, retiros)
  ];
}
const insertarRetiros = (q, retiros) => q`INSERT INTO retiros (id, familia_id, alumno, grupo_id, dia, hora, quien, nota, creada, visto_el, visto_quien, extra) SELECT id, familia, COALESCE(alumno, ''), grupo, dia, hora, COALESCE(quien, ''), nota, creada, (visto ->> 'el')::timestamptz, visto ->> 'quien', COALESCE(extra, '{}') FROM jsonb_to_recordset(${J(retiros)}::jsonb) AS x(id text, familia text, alumno text, grupo text, dia date, hora text, quien text, nota text, creada timestamptz, visto jsonb, extra jsonb) ON CONFLICT (id) DO NOTHING`;
// Grupos, perfiles (con su sección), contactos y boletines. Nunca pisan una fila que ya está.
const insertarGrupos = (q, grupos) => q`INSERT INTO grupos (id, nombre, nivel_id, docente) SELECT id, nombre, nivel, docente FROM jsonb_to_recordset(${J(grupos || [])}::jsonb) AS x(id text, nombre text, nivel text, docente text) ON CONFLICT (id) DO NOTHING`;
const insertarPerfiles = (q, perfiles) => q`INSERT INTO perfiles (id, rol, nombre, cargo, grupos, familia_id, area) SELECT id, rol, nombre, cargo, ARRAY(SELECT jsonb_array_elements_text(grupos)), familia, area FROM jsonb_to_recordset(${J(perfiles || [])}::jsonb) AS x(id text, rol text, nombre text, cargo text, grupos jsonb, familia text, area text) ON CONFLICT (id) DO NOTHING`;
const filasContactos = fams => fams.flatMap(f => (f.contactos || []).map(c => ({ id: c.id, familia_id: f.id, nombre: c.nombre, vinculo: c.vinculo || null, mail: c.mail, tel: c.tel || '', estado: c.estado === 'activa' ? 'activa' : 'invitada', invitada_el: c.invitadaEl || null })));
const insertarContactos = (q, filas) => q`INSERT INTO contactos (id, familia_id, nombre, vinculo, mail, tel, estado, invitada_el) SELECT id, familia_id, nombre, vinculo, mail, tel, estado, invitada_el FROM jsonb_to_recordset(${J(filas)}::jsonb) AS x(id text, familia_id text, nombre text, vinculo text, mail text, tel text, estado text, invitada_el timestamptz) WHERE EXISTS (SELECT 1 FROM familias WHERE id = x.familia_id) ON CONFLICT (id) DO NOTHING`;
const insertarBoletines = (q, bs) => q`INSERT INTO boletines (id, datos, creada) SELECT x.datos ->> 'id', x.datos, COALESCE((x.datos ->> 'creada')::timestamptz, now()) FROM jsonb_array_elements(${J(bs || [])}::jsonb) AS x(datos) ON CONFLICT (id) DO NOTHING`;
const SECCIONES = ['direccion', 'secretaria', 'comunicacion', 'administracion', 'compras', 'gestion', 'recepcion', 'servicios'];
const RUTEO_TIPOS = ['retiro', 'ausFam', 'ausPer', 'consulta', 'pago', 'compra'];
// El ruteo de fábrica: la app lo manda al sembrar
const ruteoValido = r => Object.fromEntries(RUTEO_TIPOS.map(k => [k, (Array.isArray((r || {})[k]) ? r[k] : []).map(String).filter(x => SECCIONES.includes(x))]));

async function sembrar(c) {
  const q = sql();
  const E = c.estado || {};
  if (!Array.isArray(c.niveles) || !Array.isArray(c.grupos) || !Array.isArray(c.perfiles) || !Array.isArray(E.familias)) throw new ErrorHttp(400, 'datos-incompletos');
  const alumnos = E.familias.flatMap(f => f.alumnos.map((a, i) => ({ familia_id: f.id, nombre: a.nombre, grupo_id: a.grupo, orden: i })));
  const lecturas = Object.entries(E.lecturas || {}).flatMap(([a, fs]) => Object.entries(fs).map(([f, r]) => ({ aviso_id: a, familia_id: f, leido: r.leido || r.respEl, resp: r.resp || null, resp_el: r.respEl || null, extra: extra(r, 'lectura') })));
  const mensajes = (E.consultas || []).flatMap(x => (x.respuestas || []).map(r => ({ consulta_id: x.id, de: r.de, texto: r.texto, adjunto: r.adjunto || null, el: r.el })));
  const hechas = (E.tareas || []).flatMap(t => Object.entries(t.hechas || {}).map(([k, el]) => ({ tarea_id: t.id, clave: k, el })));
  // Retiro, Ausencia y Compra viven con los avisos en la app; en la base, en su tabla
  const avisos = (E.avisos || []).filter(a => !a.forma);
  const formas = [...(E.retiros || []), ...(E.avisos || []).filter(a => a.forma)];
  const ahora = J({ el: new Date().toISOString() });
  await q.transaction([
    q`TRUNCATE niveles, grupos, familias, alumnos, perfiles, avisos, lecturas, recordatorios, pagos, consultas, consulta_mensajes, tareas, tarea_hechas, retiros, rachas, contactos, boletines RESTART IDENTITY CASCADE`,
    q`DELETE FROM meta`,
    q`INSERT INTO niveles (id, nombre) SELECT id, nombre FROM jsonb_to_recordset(${J(c.niveles)}::jsonb) AS x(id text, nombre text)`,
    q`INSERT INTO grupos (id, nombre, nivel_id, docente) SELECT id, nombre, nivel, docente FROM jsonb_to_recordset(${J(c.grupos)}::jsonb) AS x(id text, nombre text, nivel text, docente text)`,
    q`INSERT INTO familias (id, nombre, orden) SELECT id, nombre, orden FROM jsonb_to_recordset(${J(E.familias.map((f, i) => ({ id: f.id, nombre: f.nombre, orden: i })))}::jsonb) AS x(id text, nombre text, orden int)`,
    q`INSERT INTO alumnos (familia_id, nombre, grupo_id, orden) SELECT familia_id, nombre, grupo_id, orden FROM jsonb_to_recordset(${J(alumnos)}::jsonb) AS x(familia_id text, nombre text, grupo_id text, orden int)`,
    insertarPerfiles(q, c.perfiles),
    insertarContactos(q, filasContactos(E.familias)),
    insertarBoletines(q, E.boletines),
    ...insertarAvisos(q, avisos),
    q`INSERT INTO lecturas (aviso_id, familia_id, leido, resp, resp_el, extra) SELECT * FROM jsonb_to_recordset(${J(lecturas)}::jsonb) AS x(aviso_id text, familia_id text, leido timestamptz, resp text, resp_el timestamptz, extra jsonb) WHERE leido IS NOT NULL ON CONFLICT DO NOTHING`,
    q`INSERT INTO pagos (id, familia_id, mes, monto, estado, pagado_el, medio, recibo) SELECT id, familia, mes, monto, estado, "pagadoEl", medio, recibo FROM jsonb_to_recordset(${J(E.pagos || [])}::jsonb) AS x(id text, familia text, mes text, monto int, estado text, "pagadoEl" date, medio text, recibo int)`,
    ...insertarResto(q, { ...E, retiros: formas }, mensajes, hechas),
    q`INSERT INTO meta (clave, valor) VALUES ('sembrado', ${J({ el: new Date().toISOString(), dia: c.dia || null })}::jsonb)`,
    q`INSERT INTO meta (clave, valor) VALUES ('ruteo', ${J(ruteoValido(E.ruteo))}::jsonb), ('areas', ${J(E.areas || {})}::jsonb), ('personas', ${J(Array.isArray(E.personas) ? E.personas : [])}::jsonb),
      ('legajos', ${J(E.legajos || {})}::jsonb), ('asig', ${J(E.asig || {})}::jsonb), ('espacios', ${J(E.espacios || {})}::jsonb), ('roles', ${J(E.roles || {})}::jsonb),
      ('reuniones', ${J(E.reuniones || {})}::jsonb), ('plantillas', ${J(Array.isArray(E.plantillas) ? E.plantillas : [])}::jsonb)`,
    // Versión 7: ausencias con motivo para Reportes. Versión 5: estructura del organigrama (departamentos, personal sin cuenta), espacios, roles y avisos con formulario
    q`INSERT INTO meta (clave, valor) VALUES ('datos-v7', ${ahora}::jsonb)`
  ]);
  return { ok: true };
}

// Boletín: cada acción cambia solo su parte del documento (dos docentes pueden cargar a la vez)
const parteBoletin = (b, parte, clave, valor) => sql()`UPDATE boletines SET datos = jsonb_set(datos, ${[parte]}::text[], COALESCE(datos -> ${parte}, '{}'::jsonb) || jsonb_build_object(${clave}::text, ${J(valor)}::jsonb)) WHERE id = ${id(b)}`;
const clave = (...p) => p.map(x => String(x || '')).join('|').slice(0, 200);
const area = v => { const s = String(v || ''); if (!/^[a-z]{1,30}$/.test(s)) throw new ErrorHttp(400, 'area-invalida'); return s; };
const contacto = c => ({ nombre: texto(String(c.nombre || '').trim(), 120), vinculo: texto(c.vinculo || 'Contacto', 40), mail: texto(String(c.mail || '').trim().toLowerCase(), 120), tel: texto(c.tel || '', 40) });

// Una tarea con sus datos para la notificación
async function tareaPush(tid) {
  const [t] = await sql()`SELECT id, autor, titulo, texto, vence::text AS vence, para, extra FROM tareas WHERE id = ${tid}`;
  return t || null;
}
// Suma un id a una lista de meta (sin repetir)
const metaLista = (clave, k) => sql()`INSERT INTO meta (clave, valor) VALUES (${clave}, jsonb_build_array(${k}::text))
  ON CONFLICT (clave) DO UPDATE SET valor = CASE WHEN meta.valor ? ${k} THEN meta.valor ELSE COALESCE(meta.valor, '[]'::jsonb) || EXCLUDED.valor END`;
// Un dato dentro de una clave de meta: meta[clave][k] = valor
const metaClave = (clave, k, valor) => sql()`INSERT INTO meta (clave, valor) VALUES (${clave}, jsonb_build_object(${k}::text, ${J(valor)}::jsonb))
  ON CONFLICT (clave) DO UPDATE SET valor = COALESCE(meta.valor, '{}'::jsonb) || jsonb_build_object(${k}::text, ${J(valor)}::jsonb)`;
const nombres = v => (Array.isArray(v) ? v : []).map(x => texto(String(x), 120)).filter(Boolean).slice(0, 200);
const TABLA_EDITAR = { aviso: 'avisos', tarea: 'tareas', consulta: 'consultas' };

const ACCIONES = {
  sembrar,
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
    if (nuevo) push = await avisarPerfiles(await perfilesDeAviso(av), mensajeDeAviso(av, await nombreDe(av.extra.autorId || av.autor)));
    return { ok: true, push };
  },
  async leido(c) {
    await sql()`INSERT INTO lecturas (aviso_id, familia_id, leido) VALUES (${id(c.aviso)}, ${lector(c.familia)}, ${fecha(c.el)}) ON CONFLICT DO NOTHING`;
    return { ok: true };
  },
  async responder(c) {
    const resp = c.resp === 'si' || c.resp === 'no' ? c.resp : null;
    const el = fecha(c.el);
    // Agenda: el turno elegido. Si otra familia ya lo tomó, no se guarda y la app lo vuelve a mostrar libre/ocupado
    const turno = c.turno == null ? null : String(c.turno);
    if (turno !== null && !TURNO.test(turno)) throw new ErrorHttp(400, 'turno-invalido');
    try {
      await sql()`INSERT INTO lecturas (aviso_id, familia_id, leido, resp, resp_el, extra) VALUES (${id(c.aviso)}, ${lector(c.familia)}, ${el}, ${resp}, ${resp ? el : null}, ${J(turno ? { turno } : {})}::jsonb)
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
      VALUES (${id(x.id)}, ${lado(x.de)}, ${x.familia ? id(x.familia) : null}, ${x.grupo ? id(x.grupo) : null}, ${texto(x.destino, 20)}, ${x.avisoId ? id(x.avisoId) : null},
        ${texto(x.tema, 20)}, ${texto(x.doc, 80)}, ${texto(x.asunto, 200)}, ${texto(x.texto, 5000)}, ${J(x.adjunto || null)}::jsonb, ${fecha(x.el)}, ${J(x.visto || {})}::jsonb, ${J(ex)}::jsonb)
      ON CONFLICT (id) DO NOTHING RETURNING id`;
    let push = 0;
    if (nuevo) { const k = { ...x, extra: ex }; push = await avisarPerfiles(await perfilesDeConsulta(k, x.de), mensajeDeConsulta(k, x.texto, await nombreDe(ex.autorId || (x.de === 'familia' ? 'f:' + x.familia : '')))); }
    return { ok: true, push };
  },
  async consultaResponder(c) {
    const q = sql();
    const l = lado(c.de); const el = fecha(c.el); const cid = id(c.id);
    const [nuevo] = await q.transaction([
      q`INSERT INTO consulta_mensajes (consulta_id, de, texto, adjunto, el) SELECT ${cid}, ${l}, ${texto(c.texto, 5000)}, ${J(c.adjunto || null)}::jsonb, ${el} WHERE EXISTS (SELECT 1 FROM consultas WHERE id = ${cid} AND cerrada IS NULL) RETURNING id`,
      q`UPDATE consultas SET visto = visto || jsonb_build_object(${l}::text, ${el}::text), cerrada = CASE WHEN ${!!c.cerrar && l !== 'familia'} THEN ${el}::timestamptz ELSE cerrada END WHERE id = ${cid} AND cerrada IS NULL`
    ]);
    // La respuesta le llega al otro lado de la conversación
    let push = 0;
    if (nuevo && nuevo.length) {
      const [k] = await q`SELECT id, de, familia_id AS familia, grupo_id AS grupo, destino, asunto, extra FROM consultas WHERE id = ${cid}`;
      if (k) push = await avisarPerfiles(await perfilesDeConsulta(k, l), { ...mensajeDeConsulta(k, c.texto, l === 'familia' || l === 'personal' ? '' : await nombreDe(l)), titulo: 'Respuesta: ' + k.asunto });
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
    const para = (Array.isArray(t.para) ? t.para : []).map(String).filter(k => /^[fu]:[\w-]+$/.test(k) || /^n:[^\n]{1,120}$/.test(k) || /^a:[\w-]+\|[a-z]{1,30}$/.test(k)).slice(0, 400);
    const ex = extra(t, 'tarea');
    const [nuevo] = await sql()`INSERT INTO tareas (id, autor, titulo, texto, aviso_id, vence, para, creada, extra)
      VALUES (${id(t.id)}, ${id(t.autor)}, ${texto(t.titulo, 200)}, ${texto(t.texto, 2000) || ''}, ${t.avisoId ? id(t.avisoId) : null}, ${dia(t.vence)}, ${para}, ${fecha(t.creada)}, ${J(ex)}::jsonb)
      ON CONFLICT (id) DO NOTHING RETURNING id`;
    let push = 0;
    if (nuevo) { const k = { ...t, para, extra: ex }; push = await avisarPerfiles(await perfilesDeTarea(k, nombres(c.avisar)), mensajeDeTarea(k, await nombreDe(t.autor))); }
    return { ok: true, push };
  },
  // Una parte de una tarea cambia de etapa (Por hacer → Para revisar → Listo, o vuelve con un comentario)
  async tareaParte(c) {
    const tid = id(c.id), pid = texto(String(c.pid || ''), 200), e = c.e || {};
    if (!pid) throw new ErrorHttp(400, 'parte-invalida');
    const q = sql();
    const listo = e.etapa === 'listo';
    await q.transaction([
      q`UPDATE tareas SET extra = jsonb_set(extra, '{est}', COALESCE(extra -> 'est', '{}'::jsonb) || jsonb_build_object(${pid}::text, ${J(e)}::jsonb)) WHERE id = ${tid}`,
      listo ? q`INSERT INTO tarea_hechas (tarea_id, clave, el) SELECT ${tid}, ${pid}, ${fecha(e.el)} WHERE EXISTS (SELECT 1 FROM tareas WHERE id = ${tid}) ON CONFLICT DO NOTHING`
        : q`DELETE FROM tarea_hechas WHERE tarea_id = ${tid} AND clave = ${pid}`
    ]);
    let push = 0;
    const t = await tareaPush(tid);
    if (t && Array.isArray(c.avisar) && c.avisar.length) {
      const m = mensajeDeTarea(t);
      const quien = texto(e.quien, 120);
      m.urgente = false;
      if (e.etapa === 'revisar') { m.titulo = 'Para revisar: ' + t.titulo; m.cuerpo = quien ? `La entregó ${quien}.` : 'Hay una entrega para revisar.'; }
      else if (listo) { m.titulo = 'Lista: ' + t.titulo; m.cuerpo = 'Quedó aprobada.'; }
      else if (e.devuelta) { m.titulo = 'Para corregir: ' + t.titulo; m.cuerpo = e.devuelta.texto ? String(e.devuelta.texto).replace(/\s+/g, ' ').slice(0, 140) : 'Te la devolvieron para corregir.'; }
      else m.titulo = 'Tarea: ' + t.titulo;
      push = await avisarPerfiles(await perfilesDeNombres(nombres(c.avisar)), m);
    }
    return { ok: true, push };
  },
  async tareaEntregado(c) {
    await sql()`UPDATE tareas SET extra = jsonb_set(extra, '{entregados}', COALESCE(extra -> 'entregados', '{}'::jsonb) || jsonb_build_object(${id(c.g)}::text, ${J({ el: fecha((c.x || {}).el), avisoId: (c.x || {}).avisoId ? id(c.x.avisoId) : null })}::jsonb)) WHERE id = ${id(c.id)}`;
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
    const el = fecha(c.el), tid = id(c.id);
    const pids = (Array.isArray(c.pids) ? c.pids : []).map(x => String(x).slice(0, 200)).slice(0, 300);
    await sql()`UPDATE tareas SET recordada = ${el}, extra = jsonb_set(extra, '{recordados}', COALESCE(extra -> 'recordados', '{}'::jsonb) || (SELECT COALESCE(jsonb_object_agg(k, ${el}::text), '{}'::jsonb) FROM unnest(${pids}::text[]) k)) WHERE id = ${tid}`;
    let push = 0;
    const t = await tareaPush(tid);
    if (t) {
      const v = t.vence || (await sql()`SELECT vence::text AS v FROM tareas WHERE id = ${tid}`)[0]?.v;
      const m = { ...mensajeDeTarea(t), titulo: 'Recordatorio: ' + t.titulo, cuerpo: v ? `Vence el ${diaCorto(v)}.` : 'Todavía está pendiente.' };
      push = await avisarPerfiles(nombres(c.avisar).length ? await perfilesDeNombres(nombres(c.avisar)) : await perfilesDeTarea(t), m);
    }
    return { ok: true, push };
  },
  // ---------- Editar y borrar lo que uno mandó ----------
  // Lo editado le vuelve a llegar a los mismos, con la misma etiqueta (reemplaza la notificación anterior)
  async editar(c) {
    const tabla = TABLA_EDITAR[c.tipo];
    if (!tabla) throw new ErrorHttp(400, 'tipo-invalido');
    const q = sql(), xid = id(c.id), tit = texto(c.titulo, 200), tx = texto(c.texto, 5000) || '', el = fecha(c.el);
    if (!tit) throw new ErrorHttp(400, 'falta-titulo');
    const ed = J({ editado: el });
    let push = 0;
    if (c.tipo === 'aviso') {
      const [a] = await q`UPDATE avisos SET titulo = ${tit}, texto = ${tx}, extra = extra || ${ed}::jsonb WHERE id = ${xid} RETURNING id, autor, titulo, texto, alcance, prioridad, extra`;
      if (a) { const m = mensajeDeAviso(a); m.titulo = 'Editado: ' + a.titulo; push = await avisarPerfiles(await perfilesDeAviso(a), m); }
      else await q`UPDATE retiros SET extra = extra || ${J({ titulo: tit, texto: tx, editado: el })}::jsonb WHERE id = ${xid}`;
    } else if (c.tipo === 'tarea') {
      const [t] = await q`UPDATE tareas SET titulo = ${tit}, texto = ${tx}, extra = extra || ${ed}::jsonb WHERE id = ${xid} RETURNING id, autor, titulo, texto, para, extra`;
      if (t) {
        const m = { ...mensajeDeTarea(t), titulo: 'Editado: ' + t.titulo };
        push = await avisarPerfiles(await perfilesDeTarea(t, nombres(c.avisar)), m);
      }
    } else {
      const cs = await q`UPDATE consultas SET asunto = ${tit}, texto = ${tx}, extra = extra || ${ed}::jsonb
        WHERE id = ${xid} OR (extra ->> 'lote' IS NOT NULL AND extra ->> 'lote' = (SELECT extra ->> 'lote' FROM consultas WHERE id = ${xid}))
        RETURNING id, de, familia_id AS familia, grupo_id AS grupo, destino, asunto, extra`;
      for (const k of cs) push += await avisarPerfiles(await perfilesDeConsulta(k, k.de), { ...mensajeDeConsulta(k, tx), titulo: 'Editado: ' + k.asunto });
    }
    return { ok: true, push };
  },
  async borrar(c) {
    const xid = id(c.id), q = sql();
    // Un aviso (también Retiro, Ausencia o Compra) se va con sus lecturas
    if (c.tipo === 'aviso') await q.transaction([q`DELETE FROM avisos WHERE id = ${xid}`, q`DELETE FROM retiros WHERE id = ${xid}`, q`DELETE FROM lecturas WHERE aviso_id = ${xid}`]);
    else if (c.tipo === 'tarea') await q`DELETE FROM tareas WHERE id = ${xid}`;
    else if (c.tipo === 'consulta') await q`DELETE FROM consultas WHERE id = ${xid} OR (extra ->> 'lote' IS NOT NULL AND extra ->> 'lote' = (SELECT extra ->> 'lote' FROM consultas WHERE id = ${xid}))`;
    else throw new ErrorHttp(400, 'tipo-invalido');
    return { ok: true };
  },
  // ---------- Retiros ----------
  async retiro(c) {
    const r = c.retiro || {};
    if (!dia(r.dia)) throw new ErrorHttp(400, 'dia-invalido');
    const [nuevo] = await sql()`INSERT INTO retiros (id, familia_id, alumno, grupo_id, dia, hora, quien, nota, creada, extra)
      VALUES (${id(r.id)}, ${r.familia ? id(r.familia) : null}, ${texto(r.alumno || '', 200)}, ${r.grupo ? id(r.grupo) : null}, ${r.dia}, ${texto(r.hora, 10)}, ${texto(r.quien || '', 120)}, ${texto(r.nota, 500)}, ${fecha(r.creada)}, ${J(extra(r, 'retiro'))}::jsonb)
      ON CONFLICT (id) DO NOTHING RETURNING id`;
    let push = 0;
    if (nuevo) push = await avisarPerfiles(await perfilesDeRetiro(r), mensajeDeRetiro(r));
    return { ok: true, push };
  },
  // Compra: quien la recibe la aprueba (si se pidió con 10 días hábiles o más) y le llega a quien la pidió
  async retiroVisto(c) {
    const ap = c.aprobada === true;
    // Cada persona que lo recibe marca su "Estoy enterado"
    if (c.uid) await sql()`INSERT INTO lecturas (aviso_id, familia_id, leido, resp, resp_el) VALUES (${id(c.id)}, ${'u:' + id(c.uid)}, ${fecha(c.el)}, 'si', ${fecha(c.el)})
      ON CONFLICT (aviso_id, familia_id) DO UPDATE SET resp = 'si', resp_el = EXCLUDED.resp_el`;
    const [r] = await sql()`UPDATE retiros SET visto_el = ${fecha(c.el)}, visto_quien = ${texto(c.quien, 120)}, extra = CASE WHEN ${ap} THEN extra || '{"aprobada": true}'::jsonb ELSE extra END
      WHERE id = ${id(c.id)} AND visto_el IS NULL RETURNING id, dia::text AS dia, extra`;
    let push = 0;
    if (r && ap && r.extra && r.extra.autorId) {
      const t = String(r.extra.texto || '').split('\n')[0];
      push = await avisarPerfiles([String(r.extra.autorId)], { titulo: 'Compra aprobada: ' + t, cuerpo: `La aprobó ${texto(c.quien, 120)}. Para el ${diaCorto(r.dia)}.`, tag: 'retiro-' + r.id, url: '/?retiro=' + encodeURIComponent(r.id), urgente: false });
    }
    return { ok: true, push };
  },
  // ---------- Secciones (Gestión) ----------
  async ruteo(c) {
    if (!RUTEO_TIPOS.includes(c.k)) throw new ErrorHttp(400, 'tipo-invalido');
    const secs = (Array.isArray(c.secs) ? c.secs : []).map(String).filter(x => SECCIONES.includes(x));
    await sql()`INSERT INTO meta (clave, valor) VALUES ('ruteo', jsonb_build_object(${c.k}::text, ${J(secs)}::jsonb))
      ON CONFLICT (clave) DO UPDATE SET valor = COALESCE(meta.valor, '{}'::jsonb) || EXCLUDED.valor`;
    return { ok: true };
  },
  async area(c) {
    await sql()`INSERT INTO meta (clave, valor) VALUES ('areas', jsonb_build_object(${id(c.id)}::text, ${area(c.area)}::text))
      ON CONFLICT (clave) DO UPDATE SET valor = COALESCE(meta.valor, '{}'::jsonb) || EXCLUDED.valor`;
    return { ok: true };
  },
  async persona(c) {
    const p = c.p || {};
    const n = { id: id(p.id), nombre: texto(String(p.nombre || '').trim(), 120), area: area(p.area), ...(p.cargo ? { cargo: texto(p.cargo, 80) } : {}) };
    if (!n.nombre) throw new ErrorHttp(400, 'falta-nombre');
    await sql()`INSERT INTO meta (clave, valor) VALUES ('personas', jsonb_build_array(${J(n)}::jsonb))
      ON CONFLICT (clave) DO UPDATE SET valor = COALESCE(meta.valor, '[]'::jsonb) || EXCLUDED.valor`;
    return { ok: true };
  },
  async personaArea(c) {
    await sql()`UPDATE meta SET valor = (SELECT COALESCE(jsonb_agg(CASE WHEN e ->> 'id' = ${id(c.id)} THEN e || jsonb_build_object('area', ${area(c.area)}::text) ELSE e END), '[]'::jsonb) FROM jsonb_array_elements(valor) e) WHERE clave = 'personas'`;
    return { ok: true };
  },
  // Quitar a alguien del equipo no lo borra: queda marcado y deja de verse
  async personaQuitar(c) {
    await sql()`UPDATE meta SET valor = (SELECT COALESCE(jsonb_agg(CASE WHEN e ->> 'id' = ${id(c.id)} THEN e || jsonb_build_object('quitada', now()::text) ELSE e END), '[]'::jsonb) FROM jsonb_array_elements(valor) e) WHERE clave = 'personas'`;
    return { ok: true };
  },
  // ---------- Boletines ----------
  async boletin(c) {
    const b = c.boletin || {};
    const datos = { ...b, id: id(b.id), titulo: texto(b.titulo, 120), notas: {}, hechos: {}, recordados: {}, entregados: {} };
    await sql()`INSERT INTO boletines (id, datos, creada) VALUES (${datos.id}, ${J(datos)}::jsonb, ${fecha(b.creada)}) ON CONFLICT (id) DO NOTHING`;
    return { ok: true };
  },
  // Lo cargado en un boletín vive en el legajo del alumno: legajos[alumno][tarea][área]
  async boletinNota(c) {
    const n = c.nota || {}, k = texto(String(c.k || ''), 160), tid = id(c.id), ar = area(c.area);
    if (!k) throw new ErrorHttp(400, 'falta-alumno');
    const nota = { ...(n.e ? { e: texto(n.e, 30) } : {}), ...(n.t ? { t: texto(n.t, 2000) } : {}) };
    await sql()`INSERT INTO meta (clave, valor) VALUES ('legajos', jsonb_build_object(${k}::text, jsonb_build_object(${tid}::text, jsonb_build_object(${ar}::text, ${J(nota)}::jsonb))))
      ON CONFLICT (clave) DO UPDATE SET valor = meta.valor || jsonb_build_object(${k}::text, COALESCE(meta.valor -> ${k}::text, '{}'::jsonb)
        || jsonb_build_object(${tid}::text, COALESCE(meta.valor -> ${k}::text -> ${tid}::text, '{}'::jsonb) || jsonb_build_object(${ar}::text, ${J(nota)}::jsonb)))`;
    return { ok: true };
  },
  // Gestión cambia quién tiene un área en un grupo (o quién está a cargo). Lo pendiente pasa a esa persona y le llega.
  async asignar(c) {
    const g = id(c.g), nom = texto(String(c.nombre || '').trim(), 120), ar = c.area ? area(c.area) : null;
    if (!nom) throw new ErrorHttp(400, 'falta-nombre');
    const q = sql();
    const dato = ar ? { areas: { [ar]: nom } } : { docente: nom };
    await q.transaction([
      q`INSERT INTO meta (clave, valor) VALUES ('asig', jsonb_build_object(${g}::text, ${J(dato)}::jsonb))
        ON CONFLICT (clave) DO UPDATE SET valor = meta.valor || jsonb_build_object(${g}::text, COALESCE(meta.valor -> ${g}::text, '{}'::jsonb) || ${J(ar ? {} : dato)}::jsonb
          || CASE WHEN ${!!ar} THEN jsonb_build_object('areas', COALESCE(meta.valor -> ${g}::text -> 'areas', '{}'::jsonb) || ${J(dato.areas || {})}::jsonb) ELSE '{}'::jsonb END)`,
      ar ? q`SELECT 1` : q`UPDATE grupos SET docente = ${nom} WHERE id = ${g}`,
      q`UPDATE perfiles SET grupos = array_append(grupos, ${g}) WHERE rol = 'docente' AND nombre = ${nom} AND NOT (${g} = ANY(grupos))`
    ]);
    const push = await avisarPerfiles(await perfilesDeNombres([nom]), { titulo: `Te asignaron ${ar ? texto(c.areaTxt || ar, 40) + ' en ' : ''}${texto(c.grupo || g, 40)}`, cuerpo: 'Lo que estaba pendiente ahí te queda a vos.', tag: 'tarea-asig-' + g, url: '/', urgente: false });
    return { ok: true, push };
  },
  async boletinHecho(c) { await parteBoletin(c.id, 'hechos', clave(id(c.g), area(c.area)), new Date().toISOString()); return { ok: true }; },
  async boletinReabrir(c) {
    const g = id(c.g);
    await sql()`UPDATE boletines SET datos = datos #- ${['hechos', clave(g, area(c.area))]}::text[] #- ${['okGrupo', g]}::text[] WHERE id = ${id(c.id)} AND NOT (COALESCE(datos -> 'entregados', '{}'::jsonb) ? ${g})`;
    return { ok: true };
  },
  async boletinRecordar(c) {
    const el = fecha(c.el);
    const ks = (Array.isArray(c.claves) ? c.claves : []).slice(0, 200).map(k => String(k).slice(0, 200));
    await sql()`UPDATE boletines SET datos = jsonb_set(datos, '{recordados}', COALESCE(datos -> 'recordados', '{}'::jsonb) || (SELECT COALESCE(jsonb_object_agg(k, ${el}::text), '{}'::jsonb) FROM unnest(${ks}::text[]) k)) WHERE id = ${id(c.id)}`;
    return { ok: true };
  },
  async boletinOkGrupo(c) { await parteBoletin(c.id, 'okGrupo', id(c.g), { el: new Date().toISOString(), quien: texto(c.quien, 120) }); return { ok: true }; },
  async boletinEntregado(c) { await parteBoletin(c.id, 'entregados', id(c.g), { el: fecha(c.el), avisoId: c.avisoId ? id(c.avisoId) : null }); return { ok: true }; },
  // ---------- Año escolar: alumnos y contactos ----------
  // Alta: alumno nuevo. Si la familia es nueva, se crea con su primer contacto (la invitación por mail todavía no sale).
  async alta(c) {
    const q = sql();
    const f = c.familia || {}, a = c.alumno || {};
    const fid = id(f.id), g = id(a.grupo), nombre = texto(String(a.nombre || '').trim(), 80);
    if (!nombre) throw new ErrorHttp(400, 'falta-nombre');
    const pasos = [];
    if (c.contacto) {
      const k = { ...contacto(c.contacto), id: id(c.contacto.id), invitada_el: fecha(c.contacto.invitadaEl) };
      if (!k.nombre || !k.mail) throw new ErrorHttp(400, 'contacto-incompleto');
      pasos.push(q`INSERT INTO familias (id, nombre, orden) VALUES (${fid}, ${texto(f.nombre, 120)}, (SELECT COALESCE(MAX(orden), 0) + 1 FROM familias)) ON CONFLICT (id) DO NOTHING`,
        q`INSERT INTO contactos (id, familia_id, nombre, vinculo, mail, tel, estado, invitada_el) VALUES (${k.id}, ${fid}, ${k.nombre}, ${k.vinculo}, ${k.mail}, ${k.tel}, 'invitada', ${k.invitada_el}) ON CONFLICT (id) DO NOTHING`);
    }
    pasos.push(q`INSERT INTO alumnos (familia_id, nombre, grupo_id, orden) SELECT ${fid}, ${nombre}, ${g}, (SELECT COUNT(*) FROM alumnos WHERE familia_id = ${fid}) WHERE EXISTS (SELECT 1 FROM familias WHERE id = ${fid})`);
    await q.transaction(pasos);
    return { ok: true };
  },
  // Baja: el alumno deja de figurar desde hoy. La fila queda (pagos y conversaciones viejas siguen).
  async baja(c) {
    await sql()`UPDATE alumnos SET baja = now() WHERE familia_id = ${id(c.familia)} AND nombre = ${texto(c.nombre, 80)} AND baja IS NULL`;
    return { ok: true };
  },
  async curso(c) {
    await sql()`UPDATE alumnos SET grupo_id = ${id(c.grupo)} WHERE familia_id = ${id(c.familia)} AND nombre = ${texto(c.nombre, 80)} AND baja IS NULL`;
    return { ok: true };
  },
  async contacto(c) {
    const n = c.n || {};
    const k = { ...contacto(n), id: id(n.id) };
    if (!k.nombre || !k.mail) throw new ErrorHttp(400, 'contacto-incompleto');
    await sql()`INSERT INTO contactos (id, familia_id, nombre, vinculo, mail, tel, estado, invitada_el) VALUES (${k.id}, ${id(c.familia)}, ${k.nombre}, ${k.vinculo}, ${k.mail}, ${k.tel}, 'invitada', ${fecha(n.invitadaEl)}) ON CONFLICT (id) DO NOTHING`;
    return { ok: true };
  },
  // Cambiar el mail le corta el acceso a quien ya entró: vuelve a quedar pendiente
  async contactoEditar(c) {
    const x = c.c || {};
    const k = contacto(x);
    if (!k.nombre || !k.mail) throw new ErrorHttp(400, 'contacto-incompleto');
    await sql()`UPDATE contactos SET nombre = ${k.nombre}, vinculo = ${k.vinculo}, tel = ${k.tel},
        estado = CASE WHEN mail <> ${k.mail} THEN 'invitada' ELSE estado END, invitada_el = CASE WHEN mail <> ${k.mail} THEN now() ELSE invitada_el END, mail = ${k.mail}
      WHERE id = ${id(x.id)} AND familia_id = ${id(c.familia)} AND quitado IS NULL`;
    return { ok: true };
  },
  // Quitar un contacto no lo borra: queda marcado y deja de poder entrar
  async contactoQuitar(c) {
    await sql()`UPDATE contactos SET quitado = now() WHERE id = ${id(c.id)} AND familia_id = ${id(c.familia)} AND quitado IS NULL`;
    return { ok: true };
  },
  async contactoReenviar(c) {
    await sql()`UPDATE contactos SET invitada_el = ${fecha(c.el)} WHERE id = ${id(c.id)} AND estado = 'invitada' AND quitado IS NULL`;
    return { ok: true };
  },
  // ---------- Espacios, roles, reuniones y plantillas (Gestión) ----------
  async espacios(c) {
    const lista = (Array.isArray(c.lista) ? c.lista : []).map(String).filter(x => /^[\w:|-]{1,60}$/.test(x)).slice(0, 50);
    await metaClave('espacios', id(c.id), lista);
    return { ok: true };
  },
  async rol(c) {
    const r = id(c.rol), f = String(c.func || '');
    if (!/^[\w:-]{1,80}$/.test(f)) throw new ErrorHttp(400, 'id-invalido');
    await sql()`INSERT INTO meta (clave, valor) VALUES ('roles', jsonb_build_object(${r}::text, jsonb_build_object(${f}::text, ${!!c.on}::boolean)))
      ON CONFLICT (clave) DO UPDATE SET valor = meta.valor || jsonb_build_object(${r}::text, COALESCE(meta.valor -> ${r}::text, '{}'::jsonb) || jsonb_build_object(${f}::text, ${!!c.on}::boolean))`;
    return { ok: true };
  },
  // La reunión de acompañamiento hecha: desde ahí la familia ve el boletín
  async reunion(c) {
    const k = texto(String(c.k || ''), 160), b = id(c.bid);
    if (!k) throw new ErrorHttp(400, 'falta-alumno');
    const v = { el: new Date().toISOString(), quien: texto(c.quien, 120) };
    await sql()`INSERT INTO meta (clave, valor) VALUES ('reuniones', jsonb_build_object(${k}::text, jsonb_build_object(${b}::text, ${J(v)}::jsonb)))
      ON CONFLICT (clave) DO UPDATE SET valor = meta.valor || jsonb_build_object(${k}::text, COALESCE(meta.valor -> ${k}::text, '{}'::jsonb) || jsonb_build_object(${b}::text, ${J(v)}::jsonb))`;
    return { ok: true };
  },
  async plantilla(c) {
    const x = c.x || {};
    const n = { id: id(x.id), nombre: texto(String(x.nombre || '').trim(), 80), texto: texto(x.texto, 2000) || '' };
    if (!n.nombre) throw new ErrorHttp(400, 'falta-nombre');
    await sql()`INSERT INTO meta (clave, valor) VALUES ('plantillas', jsonb_build_array(${J(n)}::jsonb))
      ON CONFLICT (clave) DO UPDATE SET valor = COALESCE(meta.valor, '[]'::jsonb) || EXCLUDED.valor`;
    return { ok: true };
  },
  async plantillaQuitar(c) {
    await sql()`UPDATE meta SET valor = (SELECT COALESCE(jsonb_agg(e), '[]'::jsonb) FROM jsonb_array_elements(valor) e WHERE e ->> 'id' <> ${id(c.id)} OR (e ->> 'boletin') = 'true') WHERE clave = 'plantillas'`;
    return { ok: true };
  },
  // Tareas y avisos prearmados que arma Gestión. Boletín (fijo) y los avisos de ejemplo se guardan recién cuando se editan
  async prearmada(c) {
    const x = c.p || {};
    const ids = a => (Array.isArray(a) ? a : []).map(String).filter(v => /^[\w-]{1,80}$/.test(v)).slice(0, 300);
    const plazo = Number.isInteger(x.plazo) && x.plazo > 0 && x.plazo <= 60 ? x.plazo : null;
    // Receta: las partes del formulario que Gestión prende o apaga (fecha, lugar, turnos, motivo, adjuntos, vincular)
    const rx = x.receta && typeof x.receta === 'object' ? x.receta : null;
    const receta = !rx ? null : {
      fecha: ['obligatoria', 'opcional', 'no', 'rango'].includes(rx.fecha) ? rx.fecha : 'obligatoria',
      ...(x.tipo === 'aviso' ? { lugar: ['libre', 'sala', 'no'].includes(rx.lugar) ? rx.lugar : 'libre', turnos: !!rx.turnos,
        motivo: Array.isArray(rx.motivo) && rx.motivo.length ? rx.motivo.map(t => texto(String(t).trim(), 30)).filter(Boolean).slice(0, 6) : null } : { vincular: rx.vincular !== false }),
      adjuntos: rx.adjuntos !== false
    };
    // Mi ausencia, Reunión y Reserva vienen de fábrica: se guarda solo lo que Gestión les cambió
    const base = x.tipo === 'aviso' && ['ausencia', 'reunion', 'reserva'].includes(x.base) && String(x.id) === 'f-' + x.base ? x.base : null;
    let n;
    if (x.tipo === 'aviso') {
      const pa = x.para && typeof x.para === 'object' ? x.para : null, al = pa && pa.alc && typeof pa.alc === 'object' ? pa.alc : null;
      const alc = al && /^(todos|nivel|grupo)$/.test(al.tipo) ? (al.tipo === 'todos' ? { tipo: 'todos' } : { tipo: al.tipo, id: id(al.id) }) : { tipo: 'todos' };
      n = { id: id(x.id), tipo: 'aviso', nombre: texto(String(x.nombre || '').trim(), 40), texto: texto(x.texto, 2000) || '', accion: ACCION_AVISO.includes(x.accion) ? x.accion : 'enterado',
        para: pa ? { alc, familias: ids(pa.familias), equipo: ids(pa.equipo), sinFam: !!pa.sinFam } : null };
      if (n.accion === 'agendar') n.turnoMin = /^\d{1,3}$/.test(String(x.turnoMin || '')) ? String(x.turnoMin) : '15';
      if (base) { n.base = base; n.para = null; }
    } else n = { id: id(x.id), nombre: texto(String(x.nombre || '').trim(), 40), texto: texto(x.texto, 2000) || '', equipo: ids(x.equipo), familias: ids(x.familias), plazo };
    if (receta) n.receta = receta;
    if (!n.nombre) throw new ErrorHttp(400, 'falta-nombre');
    await sql()`INSERT INTO meta (clave, valor) VALUES ('prearmadas', jsonb_build_array(${J(n)}::jsonb))
      ON CONFLICT (clave) DO UPDATE SET valor = CASE
        WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(meta.valor) e WHERE e ->> 'id' = ${n.id})
          THEN (SELECT jsonb_agg(CASE WHEN e ->> 'id' = ${n.id} THEN ${J(n)}::jsonb ELSE e END) FROM jsonb_array_elements(meta.valor) e)
        ELSE COALESCE(meta.valor, '[]'::jsonb) || EXCLUDED.valor END`;
    return { ok: true };
  },
  async prearmadaQuitar(c) {
    const k = id(c.id);
    // Los de fábrica no se borran
    if (/^f-(ausencia|reunion|reserva)$/.test(k)) throw new ErrorHttp(400, 'de-fabrica');
    await sql()`UPDATE meta SET valor = (SELECT COALESCE(jsonb_agg(e), '[]'::jsonb) FROM jsonb_array_elements(valor) e WHERE e ->> 'id' <> ${k}) WHERE clave = 'prearmadas'`;
    // Un aviso de ejemplo borrado no vuelve
    if (AVISOS_EJEMPLO.some(x => x.id === k)) await metaLista('prearmadasFuera', k);
    return { ok: true };
  },
  // ---------- Salas y reservas ----------
  async sala(c) {
    const x = c.x || {}, esHora = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ''));
    const n = { id: id(x.id), nombre: texto(String(x.nombre || '').trim(), 60) };
    if (!n.nombre) throw new ErrorHttp(400, 'falta-nombre');
    // De qué hora a qué hora se reserva, en bloques de cuántos minutos, y el horario fijo de cada semana
    if (x.abre !== undefined || x.cierra !== undefined) {
      if (!esHora(x.abre) || !esHora(x.cierra) || x.abre >= x.cierra) throw new ErrorHttp(400, 'horario-invalido');
      n.abre = x.abre; n.cierra = x.cierra;
    }
    if (x.bloque !== undefined) {
      if (![15, 30, 60].includes(Number(x.bloque))) throw new ErrorHttp(400, 'bloque-invalido');
      n.bloque = Number(x.bloque);
    }
    if (x.fijos !== undefined) {
      if (!Array.isArray(x.fijos) || x.fijos.length > 40) throw new ErrorHttp(400, 'fijos-invalidos');
      n.fijos = x.fijos.map(f => {
        const y = { id: id(f && f.id), dia: Number(f && f.dia), desde: String((f && f.desde) || ''), hasta: String((f && f.hasta) || ''), titulo: texto(String((f && f.titulo) || '').trim(), 80) };
        if (!(y.dia >= 1 && y.dia <= 5) || !esHora(y.desde) || !esHora(y.hasta) || y.desde >= y.hasta) throw new ErrorHttp(400, 'fijo-invalido');
        if (n.abre && (y.desde < n.abre || y.hasta > n.cierra)) throw new ErrorHttp(400, 'fijo-fuera-de-horario');
        return y;
      });
    }
    const ini = J(SALAS_INICIALES);
    await sql()`INSERT INTO meta (clave, valor) VALUES ('salas', ${ini}::jsonb || jsonb_build_array(${J(n)}::jsonb)) ON CONFLICT (clave) DO NOTHING`;
    await sql()`UPDATE meta SET valor = CASE
        WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(valor) e WHERE e ->> 'id' = ${n.id})
          THEN (SELECT jsonb_agg(CASE WHEN e ->> 'id' = ${n.id} THEN ${J(n)}::jsonb ELSE e END) FROM jsonb_array_elements(valor) e)
        ELSE valor || jsonb_build_array(${J(n)}::jsonb) END
      WHERE clave = 'salas'`;
    return { ok: true };
  },
  async salaQuitar(c) {
    const k = id(c.id);
    await sql()`INSERT INTO meta (clave, valor) VALUES ('salas', ${J(SALAS_INICIALES)}::jsonb) ON CONFLICT (clave) DO NOTHING`;
    await sql()`UPDATE meta SET valor = (SELECT COALESCE(jsonb_agg(e), '[]'::jsonb) FROM jsonb_array_elements(valor) e WHERE e ->> 'id' <> ${k}) WHERE clave = 'salas'`;
    await sql()`UPDATE meta SET valor = (SELECT COALESCE(jsonb_agg(e), '[]'::jsonb) FROM jsonb_array_elements(valor) e WHERE e ->> 'sala' <> ${k}) WHERE clave = 'reservas'`;
    return { ok: true };
  },
  async reserva(c) {
    const x = c.x || {}, hora = v => (/^\d{2}:\d{2}$/.test(String(v || '')) ? String(v) : (() => { throw new ErrorHttp(400, 'hora-invalida'); })());
    const n = { id: id(x.id), sala: id(x.sala), dia: dia(x.dia), desde: hora(x.desde), hasta: hora(x.hasta), titulo: texto(String(x.titulo || '').trim(), 120) || 'Reserva',
      texto: texto(x.texto, 2000) || '', autorId: x.autorId ? id(x.autorId) : null, para: (Array.isArray(x.para) ? x.para : []).map(String).filter(v => /^[\w-]{1,80}$/.test(v)).slice(0, 300),
      avisoId: x.avisoId ? id(x.avisoId) : null, fecha: new Date().toISOString() };
    if (!n.dia || n.desde >= n.hasta) throw new ErrorHttp(400, 'horario-invalido');
    const mt = Object.fromEntries((await sql()`SELECT clave, valor FROM meta WHERE clave IN ('salas', 'reservas')`).map(m => [m.clave, m.valor]));
    const todas = todasLasReservas(mt);
    if (todas.some(r => r.id === n.id)) return { ok: true };
    const sx = salasDe(mt).find(s => s.id === n.sala);
    if (!sx) throw new ErrorHttp(400, 'sala-invalida');
    if (n.desde < sx.abre || n.hasta > sx.cierra) throw new ErrorHttp(400, 'fuera-de-horario');
    if (fijoQueChoca(sx, n.dia, n.desde, n.hasta) || todas.some(r => r.sala === n.sala && r.dia === n.dia && n.desde < r.hasta && r.desde < n.hasta)) return { ok: false, ocupado: true };
    await sql()`INSERT INTO meta (clave, valor) VALUES ('reservas', jsonb_build_array(${J(n)}::jsonb))
      ON CONFLICT (clave) DO UPDATE SET valor = COALESCE(meta.valor, '[]'::jsonb) || EXCLUDED.valor`;
    return { ok: true };
  },
  async reservaQuitar(c) {
    const k = id(c.id);
    await sql()`UPDATE meta SET valor = (SELECT COALESCE(jsonb_agg(e), '[]'::jsonb) FROM jsonb_array_elements(valor) e WHERE e ->> 'id' <> ${k}) WHERE clave = 'reservas'`;
    return { ok: true };
  },
  // ---------- Tareas: quién abrió su parte y el aviso del día antes ----------
  async verParte(c) {
    const pid = texto(String(c.pid || ''), 200);
    if (!pid) throw new ErrorHttp(400, 'parte-invalida');
    await sql()`UPDATE tareas SET extra = jsonb_set(extra, '{vistas}', COALESCE(extra -> 'vistas', '{}'::jsonb) || jsonb_build_object(${pid}::text, now()::text))
      WHERE id = ${id(c.id)} AND NOT (COALESCE(extra -> 'vistas', '{}'::jsonb) ? ${pid})`;
    return { ok: true };
  },
  // Lo manda el primer teléfono que abre la app el día antes; cada parte se avisa una sola vez
  async tareaVence(c) {
    const tid = id(c.id), hoy = new Date().toISOString().slice(0, 10);
    const pids = (Array.isArray(c.pids) ? c.pids : []).map(x => String(x).slice(0, 200)).slice(0, 300);
    const [t] = await sql()`UPDATE tareas SET extra = jsonb_set(extra, '{avisoVence}', COALESCE(extra -> 'avisoVence', '{}'::jsonb) || (SELECT COALESCE(jsonb_object_agg(k, ${hoy}::text), '{}'::jsonb) FROM unnest(${pids}::text[]) k))
      WHERE id = ${tid} AND EXISTS (SELECT 1 FROM unnest(${pids}::text[]) k WHERE NOT (COALESCE(extra -> 'avisoVence', '{}'::jsonb) ? k))
      RETURNING id, autor, titulo, texto, vence::text AS vence, para, extra`;
    let push = 0;
    if (t && nombres(c.avisar).length) push = await avisarPerfiles(await perfilesDeNombres(nombres(c.avisar)), { ...mensajeDeTarea(t), titulo: 'Vence mañana: ' + t.titulo, cuerpo: 'Todavía la tenés pendiente.', urgente: false });
    return { ok: true, push };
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
  return f(await guardarArchivos(c));
});

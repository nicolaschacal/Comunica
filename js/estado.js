// Estado de la app: vive en la base (Neon) y se lee con /api/estado. Acá queda una copia para mostrar todo
// sin esperar: cada cambio se aplica en pantalla y se manda al servidor (/api/accion) en orden.
// Si no hay conexión, se muestra la última copia guardada en el navegador.
import { isoDia, RUTEO_INICIAL, SECCIONES, personalInicial, construirFamilias, familiasNuevas, avisosIniciales, lecturasIniciales, pagosIniciales, consultasIniciales, tareasIniciales, retirosIniciales, ausenciasIniciales, reunionesIniciales, alumnosDeGrupo, AREAS, AREAS_GRUPO, USUARIOS, NIVELES, GRUPOS, alcanzaFamilia, gruposDeAlcance, mesesCuota } from './datos.js';

import * as P from './push.js';
// El mismo código sirve para la maqueta (todo queda en el navegador) y para el sitio (todo va a la base)
const MAQ = !!P.maqueta;
const CLAVE = MAQ ? 'maqueta.cache.v28' : 'enterado.cache.v5';
const CLAVE_SESION = MAQ ? 'maqueta.sesion' : 'enterado.sesion';
const TOPE_ENVIO = 4e6; // el servidor acepta hasta ~4,5 MB por pedido
let E = null;
try { localStorage.removeItem('enterado.demo.v1'); } catch (e) { /* datos viejos de la demo local */ }

// ---------- Servidor ----------
let cola = Promise.resolve();
let enVuelo = 0;
let cambios = 0; // cuenta los cambios propios, para no pisarlos con datos traídos antes de hacerlos
const avisar = (nombre, detalle) => { try { window.dispatchEvent(new CustomEvent(nombre, { detail: detalle })); } catch (e) { /* nada */ } };
async function pedir(datos, intentos = 2) {
  if (MAQ) return { ok: true }; // maqueta: todo queda en este navegador
  for (let i = 0; ; i++) {
    try {
      const r = await fetch('/api/accion', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
      if (r.ok) return await r.json();
      if (r.status < 500 || i >= intentos - 1) throw new Error('http ' + r.status);
    } catch (e) { if (i >= intentos - 1) throw e; }
    await new Promise(ok => setTimeout(ok, 1500));
  }
}
// Manda un cambio al servidor (en el orden en que se hicieron). Devuelve la respuesta, o null si no se pudo.
function enviar(tipo, datos = {}) {
  enVuelo++; cambios++;
  const p = cola.then(() => pedir({ tipo, ...datos })).catch(e => { console.warn('No se guardó', tipo, e); avisar('enterado:sin-guardar', tipo); return null; })
    .finally(() => { enVuelo--; });
  cola = p;
  return p;
}
const cabe = obj => { try { return JSON.stringify(obj).length < TOPE_ENVIO; } catch (e) { return false; } };

// Forma comparable de los datos (sin campos vacíos y con las claves ordenadas)
function canon(v) {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v).sort()) {
      const x = canon(v[k]);
      if (x == null || x === false || (Array.isArray(x) && !x.length) || (typeof x === 'object' && !Array.isArray(x) && !Object.keys(x).length)) continue;
      o[k] = x;
    }
    return o;
  }
  return v;
}
const igual = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

function leerCache() { try { const c = JSON.parse(localStorage.getItem(CLAVE)); return c && c.familias ? c : null; } catch (e) { return null; } }
export function guardar() { try { localStorage.setItem(CLAVE, JSON.stringify(E)); } catch (e) { /* sin lugar: igual quedó en el servidor */ } return true; }

let sinConexion = false;
export const conectado = () => !sinConexion;
// Trae los datos del servidor. Devuelve true si cambiaron respecto de lo que se ve.
export async function sincronizar() {
  if (MAQ) { if (!E) { sembrarLocal(); return true; } return false; }
  if (enVuelo) return false; // hay cambios propios en camino: se espera a la próxima
  const antes = cambios;
  try {
    const r = await fetch('/api/estado', { cache: 'no-store' });
    if (!r.ok) throw new Error('http ' + r.status);
    const d = await r.json();
    sinConexion = false;
    if (enVuelo || cambios !== antes) return false;
    if (d.vacio) { sembrar(); return true; } // base nueva: se cargan los datos de ejemplo
    normalizar(d.estado);
    if (E && igual(E, d.estado)) return false;
    E = d.estado;
    aplicarEquipo();
    guardar();
    return true;
  } catch (e) {
    sinConexion = true;
    if (!E) { sembrarLocal(); return true; } // sin servidor ni copia: datos de ejemplo solo en este navegador
    return false;
  }
}
// Lo que llega de la base: lo que falta se completa igual que en el navegador
function normalizar(x) {
  if (!x.rachas) x.rachas = {};
  x.legajos = x.legajos || {}; x.areas = x.areas || {}; x.personas = x.personas || [];
  if (x.avisos && x.tareas) { const e0 = E; E = x; unificar(); E = e0; }
  for (const t of x.tareas || []) { if (!t.revisan || !t.revisan.length) t.revisan = ['autor']; if (t.entrega === 'archivo' || t.entrega === 'compra') t.entrega = 'hecho'; }
  x.rut1 = x.ausSembradas = x.cont1 = x.leg1 = true;
}
// Al abrir: si hay copia guardada se muestra ya y se actualiza por detrás (aviso 'enterado:datos' si cambió).
export async function cargar() {
  const c = leerCache();
  if (!MAQ) {
    if (c) { E = c; normalizar(E); aplicarEquipo(); sincronizar().then(cambio => { if (cambio) avisar('enterado:datos'); }); return E; }
    await sincronizar();
    return E;
  }
  if (c && c.dia === isoDia(new Date()) && c.version === 8) { E = c; if (!E.rachas) E.rachas = {}; if (!E.rut1) migrarRuteo(); if (!E.ausSembradas) { (E.retiros = E.retiros || []).push(...ausenciasIniciales(E.familias)); E.ausSembradas = true; } unificar(); guardar(); if (!E.anio) E.anio = anioInicial(); if (!E.cont1) { sembrarContactos(); E.cont1 = true; guardar(); } if (!E.leg1) aLegajo(); aplicarEquipo(); return E; }
  sembrarLocal();
  return E;
}
// Secciones: cada tipo de pedido va a la sección que Gestión eligió. Lo viejo que iba a Dirección pasa a Secretaría o Comunicación.
const copiaRuteo = () => JSON.parse(JSON.stringify(RUTEO_INICIAL));
function migrarRuteo() {
  E.ruteo = copiaRuteo(); E.areas = E.areas || {}; E.personas = E.personas || [];
  const sec = d => (d.tipo === 'direccion' || (d.tipo === 'u' && d.id === 'direccion') ? { tipo: 'seccion', s: 'secretaria' }
    : d.tipo === 'administracion' || (d.tipo === 'u' && d.id === 'admin') ? { tipo: 'seccion', s: 'administracion' } : d);
  for (const r of [...(E.retiros || []), ...E.avisos.filter(a => a.forma)]) if (r.dests) r.dests = r.dests.map(sec).filter((d, i, l) => l.findIndex(x => x.tipo === d.tipo && x.s === d.s && x.id === d.id && x.grupo === d.grupo) === i);
  for (const c of E.consultas) if (c.destino === 'direccion' && (c.de === 'familia' || c.autorId === 'comunicacion')) c.destino = 'comunicacion';
  E.rut1 = true; guardar();
}
export const ruteo = () => E.ruteo || (E.ruteo = copiaRuteo());
export function cambiarRuteo(k, secs) { ruteo()[k] = secs; guardar(); enviar('ruteo', { k, secs }); }
// La sección de cada persona: la que puso Gestión o la de su perfil
export const areaDe = u => (u ? (E.areas || {})[u.id] || u.area : null);
export function cambiarArea(id, area) { (E.areas = E.areas || {})[id] = area; guardar(); enviar('area', { id, area }); }
export const personas = () => E.personas || (E.personas = []);
// Espacios: dónde actúa cada persona del personal (Colegio, un nivel o un departamento). Se asigna en Gestión > Año escolar; lo que no se tocó queda como viene
export const espaciosGuardados = () => E.espacios || {};
export function cambiarEspacios(id, lista) { (E.espacios = E.espacios || {})[id] = lista; guardar(); enviar('espacios', { id, lista }); }
// Quién abrió su parte de una tarea: sirve para ver No lo abrió / Lo abrió sin responder
export function verParte(t, pid) { if (!t || (t.vistas || {})[pid]) return; (t.vistas = t.vistas || {})[pid] = new Date().toISOString(); guardar(); enviar('verParte', { id: t.id, pid }); }
export function agregarPersona(nombre, area) { const p = { id: 'p' + Date.now().toString(36) + (SEQ++).toString(36), nombre, area }; personas().push(p); guardar(); enviar('persona', { p }); return p.id; }
export function cambiarPersona(id, area) { const p = personas().find(x => x.id === id); if (p) { p.area = area; guardar(); enviar('personaArea', { id, area }); } }
export function quitarPersona(id) { E.personas = personas().filter(x => x.id !== id); guardar(); enviar('personaQuitar', { id }); }
export const seccionTxt = s => SECCIONES[s] || '';
function sembrarLocal() {
  const familias = construirFamilias();
  const avisos = avisosIniciales();
  const { pagos, proximoRecibo } = pagosIniciales(familias);
  E = { version: 8, reuniones: reunionesIniciales(familias), dia: isoDia(new Date()), familias, avisos, lecturas: lecturasIniciales(avisos, familias), pagos, proximoRecibo, recordatorios: {}, consultas: consultasIniciales(familias), tareas: tareasIniciales(familias), retiros: [...retirosIniciales(familias), ...ausenciasIniciales(familias)], anio: anioInicial(), ruteo: copiaRuteo(), areas: {}, personas: personalInicial(), rut1: true, ausSembradas: true, rachas: {}, cont1: true };
  unificar();
  sembrarContactos();
  aLegajo();
  aplicarEquipo();
  guardar();
}
// Lo cargado vive en el legajo de cada alumno, no en la tarea. Y toda tarea se revisa: la revisa quien la pidió.
function aLegajo() {
  E.legajos = E.legajos || {};
  for (const t of E.tareas) {
    if (!t.revisan || !t.revisan.length) t.revisan = ['autor'];
    if (t.entrega === 'archivo' || t.entrega === 'compra') t.entrega = 'hecho'; // una sola forma: Hecho, con archivo o link si hace falta
    for (const [key, n] of Object.entries(t.notas || {})) {
      const [, area, ...resto] = key.split('|'), k = resto.join('|');
      ((E.legajos[k] = E.legajos[k] || {})[t.id] = E.legajos[k][t.id] || {})[area] = n;
    }
    delete t.notas;
  }
  E.plantillas = E.plantillas || PLANTILLAS_INICIALES.map(x => ({ ...x }));
  E.leg1 = true; guardar();
}
// Plantillas: tareas prediseñadas que arma Gestión. El boletín trae un campo por área; las de texto llenan qué hay que hacer.
const PLANTILLAS_INICIALES = [{ id: 'boletin', nombre: 'Boletín', sub: 'Un campo por área, cada docente el suyo', boletin: true }];
export const plantillas = () => E.plantillas || (E.plantillas = PLANTILLAS_INICIALES.map(x => ({ ...x })));
export function nuevaPlantilla(nombre, texto) { const x = { id: 'pl' + Date.now().toString(36) + (SEQ++).toString(36), nombre, texto }; plantillas().push(x); guardar(); enviar('plantilla', { x }); return x.id; }
export function quitarPlantilla(id) { E.plantillas = plantillas().filter(x => x.id !== id || x.boletin); guardar(); enviar('plantillaQuitar', { id }); }
// Datos de ejemplo con fechas de hoy, para todos: se arman acá (fechas locales) y se suben a la base.
export function sembrar() {
  sembrarLocal();
  const perfiles = USUARIOS.map(u => ({ id: u.id, rol: u.rol, nombre: u.nombre, cargo: u.cargo, grupos: u.grupos, familia: u.familia || null, area: u.area || null }));
  return enviar('sembrar', { dia: isoDia(new Date()), niveles: NIVELES, grupos: GRUPOS, perfiles, estado: E });
}
export function reiniciar() { try { localStorage.removeItem(CLAVE_BIENVENIDA); } catch (e) { /* nada */ } return sembrar(); }

// ---------- Racha: días seguidos con la Bandeja al día (la demo arranca con 3 días hasta ayer) ----------
function rachaInicial() { const d = new Date(); d.setDate(d.getDate() - 1); return { n: 3, ultimo: isoDia(d) }; }
// Se llama cuando la Bandeja queda en cero. Devuelve los días seguidos, contando hoy.
export function sumarRacha(id) {
  const hoy = isoDia(new Date());
  const r = E.rachas[id] || rachaInicial();
  if (r.ultimo !== hoy) {
    const ayer = new Date(); ayer.setDate(ayer.getDate() - 1);
    r.n = r.ultimo === isoDia(ayer) ? r.n + 1 : 1;
    r.ultimo = hoy;
  }
  E.rachas[id] = r; guardar();
  enviar('racha', { perfil: id, n: r.n, ultimo: r.ultimo });
  return r.n;
}
export const rachaHoy = id => (E.rachas[id] && E.rachas[id].ultimo === isoDia(new Date()) ? E.rachas[id].n : 0);

// ---------- Bienvenida (cuenta simulada + inducción), una vez por perfil ----------
const CLAVE_BIENVENIDA = MAQ ? 'maqueta.bienvenida' : 'enterado.bienvenida';
function bienvenidas() { try { return JSON.parse(localStorage.getItem(CLAVE_BIENVENIDA)) || {}; } catch (e) { return {}; } }
export const bienvenidaVista = id => !!bienvenidas()[id];
export function marcarBienvenida(id) { const b = bienvenidas(); b[id] = true; try { localStorage.setItem(CLAVE_BIENVENIDA, JSON.stringify(b)); } catch (e) { /* modo privado */ } }
export const estado = () => E;

// ---------- Sesión simulada ----------
export function sesion() {
  const id = localStorage.getItem(CLAVE_SESION);
  return USUARIOS.find(u => u.id === id) || null;
}
export function entrar(id) { localStorage.setItem(CLAVE_SESION, id); }
export function salir() { localStorage.removeItem(CLAVE_SESION); }

// ---------- Consultas ----------
export const familia = id => E.familias.find(f => f.id === id) || (E.exFamilias || []).find(f => f.id === id);
export const aviso = id => E.avisos.find(a => a.id === id);

// Los avisos a personas del equipo no entran en los listados de familias: solo los ven quien lo mandó y quien lo recibe
export function avisosOrdenados() { return [...E.avisos].filter(a => a.alcance.tipo !== 'equipo' && !a.forma).sort((a, b) => new Date(b.fecha) - new Date(a.fecha)); }
// Las personas del equipo que están en el Para de un aviso: solo equipo, o junto con familias
export const eqIds = a => (a.alcance.tipo === 'equipo' ? a.alcance.ids : a.alcance.equipo || []);
const avisosEquipoDe = u => E.avisos.filter(a => !a.forma && (eqIds(a).includes(u.id) || (a.alcance.tipo === 'equipo' && a.autorId === u.id)));

// Avisos visibles para un usuario
export function avisosPara(u) {
  if (u.rol === 'familia') { const f = familia(u.familia); return avisosOrdenados().filter(a => alcanzaFamilia(a, f)); }
  const l = u.rol === 'docente' ? avisosOrdenados().filter(a => gruposDeAlcance(a.alcance).some(g => u.grupos.includes(g))) : avisosOrdenados();
  const ya = new Set(l.map(a => a.id));
  return [...l, ...avisosEquipoDe(u).filter(a => !ya.has(a.id))].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
}

export function lectura(avisoId, famId) { return (E.lecturas[avisoId] || {})[famId] || null; }
export function marcarLeido(avisoId, famId) {
  E.lecturas[avisoId] = E.lecturas[avisoId] || {};
  const r = E.lecturas[avisoId][famId];
  if (!r) { const el = new Date().toISOString(); E.lecturas[avisoId][famId] = { leido: el }; guardar(); enviar('leido', { aviso: avisoId, familia: famId, el }); return true; }
  return false;
}
export function responder(avisoId, famId, resp) {
  E.lecturas[avisoId] = E.lecturas[avisoId] || {};
  const r = E.lecturas[avisoId][famId] || { leido: new Date().toISOString() };
  if (resp == null) delete r.resp; else { r.resp = resp; r.respEl = new Date().toISOString(); }
  E.lecturas[avisoId][famId] = r;
  guardar();
  enviar('responder', { aviso: avisoId, familia: famId, resp: resp || null, el: r.respEl || new Date().toISOString() });
}

// Agenda: la familia toma un turno libre (o cambia el suyo). Un turno tomado no se puede tomar dos veces
export function turnosTomados(avisoId) {
  const t = {};
  for (const [f, r] of Object.entries(E.lecturas[avisoId] || {})) if (r.turno) t[r.turno] = f;
  return t;
}
export function elegirTurno(avisoId, famId, hora) {
  const t = turnosTomados(avisoId);
  if (t[hora] && t[hora] !== famId) return false;
  E.lecturas[avisoId] = E.lecturas[avisoId] || {};
  const r = E.lecturas[avisoId][famId] || { leido: new Date().toISOString() };
  r.resp = 'si'; r.turno = hora; r.respEl = new Date().toISOString();
  E.lecturas[avisoId][famId] = r;
  guardar();
  enviar('responder', { aviso: avisoId, familia: famId, resp: 'si', turno: hora, el: r.respEl }).then(x => {
    // Otra familia lo tomó un instante antes: se trae lo último para que se vea ocupado
    if (x && x.ocupado) { delete r.turno; delete r.resp; guardar(); avisar('enterado:turno-ocupado'); sincronizar().then(c => { if (c) avisar('enterado:datos'); }); }
  });
  return true;
}

// Familias destinatarias de un aviso, opcionalmente limitado a ciertos grupos
export function destinatarios(a, grupos = null) {
  const gs = gruposDeAlcance(a.alcance).filter(g => !grupos || grupos.includes(g));
  return E.familias.filter(f => f.alumnos.some(al => gs.includes(al.grupo)) && (!a.alcance.familias || a.alcance.familias.includes(f.id)));
}

// Seguimiento de un aviso: cuántos leyeron y respondieron
export function seguimiento(a, grupos = null) {
  // Con Agenda, las personas del equipo que están en el Para la comparten: no responden
  const dest = a.alcance.tipo === 'equipo' ? a.alcance.ids.map(id => ({ id: 'u:' + id })) : [...destinatarios(a, grupos), ...(a.accion === 'agendar' ? [] : eqIds(a).map(id => ({ id: 'u:' + id })))];
  let leyeron = 0, respondieron = 0, si = 0, no = 0;
  const faltan = [];
  for (const f of dest) {
    const r = lectura(a.id, f.id);
    if (r) leyeron++;
    if (r && r.resp) { respondieron++; if (r.resp === 'si') si++; else no++; }
    if (!r || (a.accion && !(r && r.resp))) faltan.push(f);
  }
  const total = dest.length || 1;
  return { total: dest.length, leyeron, respondieron, si, no, faltan, pLeido: leyeron / total, pResp: respondieron / total };
}

let SEQ = 0; // ids únicos aunque se creen varios en el mismo milisegundo
export function publicar(datos) {
  const id = 'a' + Date.now().toString(36) + (SEQ++).toString(36);
  const a = { id, fecha: new Date().toISOString(), ...datos };
  if (!cabe(a)) return null;
  E.avisos.push(a);
  E.lecturas[id] = {};
  guardar();
  enviar('publicar', { aviso: a });
  return id;
}

export function recordar(avisoId, n) {
  E.recordatorios[avisoId] = { el: new Date().toISOString(), n };
  guardar();
  enviar('recordar', { clave: avisoId, el: E.recordatorios[avisoId].el, n });
}

// ---------- Pagos ----------
export function pagosDe(famId) { return E.pagos.filter(p => p.familia === famId).sort((a, b) => b.mes.localeCompare(a.mes)); }
export function pagosDelMes(mes) { return E.pagos.filter(p => p.mes === mes); }
export function registrarPago(pagoId, medio) {
  const p = E.pagos.find(x => x.id === pagoId);
  if (!p || p.estado === 'pagado') return p;
  const h = new Date();
  p.estado = 'pagado';
  p.pagadoEl = `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`;
  p.medio = medio;
  p.recibo = E.proximoRecibo++;
  guardar();
  enviar('pago', { id: p.id, medio, pagadoEl: p.pagadoEl }).then(r => { if (r && r.recibo && r.recibo !== p.recibo) { p.recibo = r.recibo; guardar(); } });
  return p;
}
export function recordarPago(mes, n) { const el = new Date().toISOString(); E.recordatorios['pago-' + mes] = { el, n }; guardar(); enviar('recordar', { clave: 'pago-' + mes, el, n }); }

// ---------- Consultas y mensajes: un ida y vuelta con asunto que solo cierra el personal ----------
export const consulta = id => E.consultas.find(c => c.id === id);
// El hilo en orden: el primer mensaje, las respuestas de cada lado y, si lo hubo, el "enterado" de la familia
export function hilo(c) {
  const l = [{ de: c.de, texto: c.texto, el: c.el, adjunto: c.adjunto || null, adjuntos: c.adjuntos || null }, ...(c.respuestas || [])];
  if (c.enterado) l.push({ de: 'familia', enterado: true, el: c.enterado });
  return l.sort((a, b) => new Date(a.el) - new Date(b.el));
}
export const ultimo = c => { const h = hilo(c); return h[h.length - 1]; };
// Resuelta: solo cuando alguien del equipo la marca así. La familia responde, pero no la cierra.
export const resuelta = c => !!c.cerrada;
export const movida = c => (c.cerrada ? c.cerrada.el : ultimo(c).el);
export function consultasPara(u) {
  let l;
  if (u.rol === 'familia') l = E.consultas.filter(c => !c.interno && c.familia === u.familia);
  else if (u.rol === 'docente') l = E.consultas.filter(c => c.interno ? c.autorId === u.id || c.paraId === u.id : c.destino === 'docente' && u.grupos.includes(c.grupo) && (c.docenteId || 'docente') === u.id);
  else l = E.consultas.filter(c => c.interno ? c.autorId === u.id || c.paraId === u.id : c.destino === areaDe(u));
  return l.sort((a, b) => new Date(movida(b)) - new Date(movida(a)));
}
export function nuevaConsulta(datos) {
  const id = 'c' + Date.now().toString(36) + (SEQ++).toString(36);
  const c = { id, el: new Date().toISOString(), respuestas: [], enterado: false, cerrada: null, visto: { [datos.de]: new Date().toISOString() }, avisoId: null, ...datos };
  if (!cabe(c)) return null;
  E.consultas.push(c);
  guardar();
  enviar('consulta', { consulta: c });
  return id;
}
// lado: 'familia' | 'personal'. El personal puede responder y cerrar en el mismo paso.
export function responderConsulta(id, texto, lado, cerrar = false, adjunto = null) {
  const c = consulta(id);
  if (!c || resuelta(c)) return c;
  const el = new Date().toISOString();
  const r = { de: lado, texto, el };
  if (adjunto) r.adjunto = adjunto;
  (c.respuestas = c.respuestas || []).push(r);
  (c.visto = c.visto || {})[lado] = el;
  if (!cabe(r)) { c.respuestas.pop(); return null; }
  if (cerrar && (lado === 'personal' || c.interno)) c.cerrada = { el };
  guardar();
  enviar('consultaResponder', { id, de: lado, texto, adjunto, el, cerrar: !!(cerrar && (lado === 'personal' || c.interno)) });
  return c;
}
export function enteradoConsulta(id) { const c = consulta(id); if (c && !resuelta(c) && !c.enterado) { c.enterado = new Date().toISOString(); (c.visto = c.visto || {}).familia = c.enterado; guardar(); enviar('consultaEnterado', { id, el: c.enterado }); } return c; }
export function cerrarConsulta(id) { const c = consulta(id); if (c && !resuelta(c)) { c.cerrada = { el: new Date().toISOString() }; (c.visto = c.visto || {}).personal = c.cerrada.el; guardar(); enviar('consultaCerrar', { id, el: c.cerrada.el }); } return c; }
// Lo último del otro lado que este lado todavía no abrió
export function sinVer(c, lado) {
  const u = ultimo(c);
  if (u.de === lado) return false;
  const v = c.visto && c.visto[lado];
  return !v || new Date(v) < new Date(u.el);
}
// Abrir la consulta la deja vista por este lado. Devuelve true si había algo nuevo.
export function marcarVisto(id, lado) {
  const c = consulta(id);
  if (!c || !sinVer(c, lado)) return false;
  (c.visto = c.visto || {})[lado] = new Date().toISOString();
  guardar();
  enviar('consultaVisto', { id, lado, el: c.visto[lado] });
  return true;
}

// ---------- Tareas: una sola forma para todo lo que alguien le pide a otro ----------
// Cada tarea se reparte en partes: una por persona (o familia); en un boletín, una por curso y área.
// Cada parte pasa por las mismas tres etapas: Por hacer → Para revisar → Listo.
// Quién revisa lo elige quien la pide (revisan): 'autor', 'grupo' (la maestra del curso) o 'u:<perfil>', en ese orden.
// Qué se entrega (entrega): 'hecho' (un toque), 'archivo' (imagen o PDF) o 'boletin' (la plantilla de boletín).
export const claveDe = u => (u.rol === 'familia' ? 'f:' + u.familia : 'u:' + u.id);
export const tarea = id => E.tareas.find(t => t.id === id);
const ahora = () => new Date().toISOString();
const nombreClave = k => (k.startsWith('f:') ? (E.familias.find(f => f.id === k.slice(2)) || {}).nombre || ''
  : k.startsWith('u:') ? (USUARIOS.find(u => u.id === k.slice(2)) || {}).nombre || '' : k.slice(2));
export function partesTarea(t) {
  // Una parte por cada clave de "para": familia (f:), persona (u:), nombre (n:) o el área de un grupo (a:grupo|área).
  // La del área le toca a quien la tiene en ese grupo ahora; lo ya hecho queda de quien lo hizo.
  return (t.para || []).map(k => {
    if (!k.startsWith('a:')) return { id: k, clave: k, quien: nombreClave(k) };
    const id = k.slice(2), [g, area] = id.split('|'), ahora = (AREAS_GRUPO[g] || {})[area], e = (t.est || {})[id];
    return { id, quien: e && e.etapa !== 'hacer' ? e.quien || ((ORIG.areas[g] || {})[area]) || ahora : ahora, g, area, ahora };
  }).filter(p => p.quien !== undefined);
}
// Las claves de área de unos grupos (todas, o solo las de ciertas personas)
export const paraAreas = (grupos, solo = null) => grupos.flatMap(g => Object.entries(AREAS_GRUPO[g] || {}).filter(([, n]) => !solo || solo.includes(n)).map(([area]) => `a:${g}|${area}`));
export const parteDe = (t, pid) => partesTarea(t).find(p => p.id === pid) || null;
export const esMiParte = (p, u) => (p.clave && p.clave[1] === ':' && (p.clave[0] === 'f' || p.clave[0] === 'u') ? p.clave === claveDe(u) : u.rol !== 'familia' && p.quien === u.nombre);
const docenteDeGrupo = g => (GRUPOS.find(x => x.id === g) || {}).docente;
// Los que revisan esta parte, en orden (nunca quien la hizo)
export function revisores(t, p) {
  const autor = USUARIOS.find(u => u.id === t.autor);
  return (t.revisan || []).map(r => (r === 'grupo' ? docenteDeGrupo(p.g) : r === 'autor' ? autor && autor.nombre : (USUARIOS.find(u => 'u:' + u.id === r) || {}).nombre))
    .filter((n, i, l) => n && n !== p.quien && l.indexOf(n) === i);
}
// En qué etapa está una parte. Lo viejo (solo "hechas") cuenta como Listo.
export function etapa(t, p) {
  const e = (t.est || {})[p.id];
  if (e) return e;
  if (t.hechas && t.hechas[p.id]) return { etapa: 'listo', el: t.hechas[p.id] };
  return { etapa: 'hacer' };
}
// A quién le toca revisarla ahora (o null)
export const revisaAhora = (t, p) => { const e = etapa(t, p); return e.etapa === 'revisar' ? revisores(t, p)[e.paso || 0] || null : null; };
export function cuentas(t, ps = partesTarea(t)) {
  const c = { hacer: 0, revisar: 0, listo: 0, total: ps.length };
  for (const p of ps) c[etapa(t, p).etapa]++;
  return c;
}
function fijar(t, pid, e) {
  (t.est = t.est || {})[pid] = e;
  t.hechas = t.hechas || {};
  if (e.etapa === 'listo') t.hechas[pid] = e.el; else delete t.hechas[pid];
  guardar();
  // A quién le llega la notificación: a quien revisa ahora; con todo aprobado o devuelto, a quien la hizo; sin revisión, a quien la pidió
  const p = parteDe(t, pid), autor = (USUARIOS.find(u => u.id === t.autor) || {}).nombre;
  const avisar = !p ? [] : e.etapa === 'revisar' ? [revisores(t, p)[e.paso || 0]] : e.etapa === 'listo' ? [(e.ok || []).length ? p.quien : autor] : e.devuelta ? [p.quien] : [];
  enviar('tareaParte', { id: t.id, pid, e, avisar: avisar.filter(Boolean) });
  return e;
}
// Quien la hace la entrega: va a revisión, o directo a Listo si nadie revisa
export function entregarParte(id, pid, archivo = null, extra = null) {
  const t = tarea(id), p = t && parteDe(t, pid);
  if (!p) return null;
  const antes = etapa(t, p), el = ahora(), rev = revisores(t, p);
  const arch = archivo || antes.archivo || null;
  return fijar(t, pid, { etapa: rev.length ? 'revisar' : 'listo', paso: 0, el, entregada: el, ok: [], quien: p.quien, ...(arch ? { archivo: arch } : {}), ...(extra || {}) });
}
export function aprobarParte(id, pid, quien) {
  const t = tarea(id), p = t && parteDe(t, pid);
  if (!p || revisaAhora(t, p) !== quien) return null;
  const e = etapa(t, p), el = ahora(), paso = (e.paso || 0) + 1, ok = [...(e.ok || []), { quien, el }];
  return fijar(t, pid, paso >= revisores(t, p).length ? { ...e, etapa: 'listo', paso, ok, el } : { ...e, paso, ok });
}
// Vuelve a Por hacer con un comentario de quien revisa
export function devolverParte(id, pid, quien, texto) {
  const t = tarea(id), p = t && parteDe(t, pid);
  if (!p || revisaAhora(t, p) !== quien) return null;
  const e = etapa(t, p);
  return fijar(t, pid, { etapa: 'hacer', ...(e.archivo ? { archivo: e.archivo } : {}), devuelta: { quien, texto, el: ahora() } });
}
// Quien la hizo la vuelve a abrir (antes de que nadie la apruebe)
export function deshacerParte(id, pid) {
  const t = tarea(id), p = t && parteDe(t, pid);
  if (!p || (t.entregados || {})[p.g]) return null;
  const e = etapa(t, p);
  return fijar(t, pid, { etapa: 'hacer', ...(e.archivo ? { archivo: e.archivo } : {}) });
}
// Quien la aprobó por último la vuelve a Para revisar (mientras el boletín de ese curso no se haya enviado)
export function reabrirParte(id, pid, quien) {
  const t = tarea(id), p = t && parteDe(t, pid);
  if (!p || (t.entregados || {})[p.g]) return null;
  const e = etapa(t, p), ok = e.ok || [];
  if (e.etapa !== 'listo' || !ok.length || ok[ok.length - 1].quien !== quien) return null;
  return fijar(t, pid, { ...e, etapa: 'revisar', paso: ok.length - 1, ok: ok.slice(0, -1), el: ahora() });
}
export function recordarPartes(id, pids) {
  const t = tarea(id); if (!t) return;
  const el = ahora(); t.recordados = t.recordados || {};
  pids.forEach(pid => { t.recordados[pid] = el; }); t.recordada = el;
  guardar(); enviar('tareaRecordar', { id, pids, el, avisar: [...new Set(pids.map(pid => (parteDe(t, pid) || {}).quien).filter(Boolean))] });
}
// Le llega a quien la pidió, a quien tiene una parte y a quien revisa
export function tareasPara(u) {
  return E.tareas.filter(t => t.autor === u.id || partesTarea(t).some(p => esMiParte(p, u) || (u.rol !== 'familia' && revisores(t, p).includes(u.nombre))));
}
export function nuevaTarea(datos) {
  const id = 't' + Date.now().toString(36) + (SEQ++).toString(36);
  const t = { id, creada: ahora(), hechas: {}, est: {}, avisoId: null, vence: null, texto: '', para: [], entrega: 'hecho', revisan: ['autor'], ...datos };
  E.tareas.push(t);
  guardar();
  // Le llega a cada uno que la tiene que hacer
  enviar('tarea', { tarea: t, avisar: [...new Set(partesTarea(t).map(p => p.quien))].filter(Boolean) });
  return id;
}
// La familia (o alguien sin revisión) marca Hecho con un toque
export function marcarTarea(id, clave, hecha) { return hecha ? entregarParte(id, clave) : deshacerParte(id, clave); }
// El día antes de que venza: a quien todavía la tiene pendiente, una sola vez por parte
export function avisarVencimientos(hoyIso, maniana) {
  for (const t of E.tareas) {
    if (t.vence !== maniana) continue;
    const ps = partesTarea(t).filter(p => etapa(t, p).etapa === 'hacer' && !((t.avisoVence || {})[p.id]));
    if (!ps.length) continue;
    t.avisoVence = t.avisoVence || {};
    ps.forEach(p => { t.avisoVence[p.id] = hoyIso; });
    guardar(); enviar('tareaVence', { id: t.id, pids: ps.map(p => p.id), avisar: [...new Set(ps.map(p => p.quien))] });
  }
}
export function recordarTarea(id) { const t = tarea(id); if (t) recordarPartes(id, partesTarea(t).filter(p => etapa(t, p).etapa === 'hacer').map(p => p.id)); return t; }

// ---------- Retiros: la familia avisa quién retira a su hijo y a qué hora ----------
// Retiros y ausencias van juntos: los dos son una tarea pre armada que avisa la familia (o el personal, la ausencia)
// ¿Le llega a esta persona? Por los destinatarios elegidos; los retiros viejos, al docente a cargo y a Dirección
const docenteDe = g => (GRUPOS.find(x => x.id === g) || {}).docente;
export function tocaRetiro(r, u) {
  if (!u || u.rol === 'familia' || r.autorId === u.id) return false;
  if (!r.dests) return u.rol === 'docente' ? u.grupos.includes(r.grupo) && docenteDe(r.grupo) === u.nombre : areaDe(u) === 'secretaria';
  return r.dests.some(d => d.tipo === 'docente' ? u.rol === 'docente' && docenteDe(d.grupo) === u.nombre
    : d.tipo === 'seccion' ? areaDe(u) === d.s : d.tipo === 'direccion' ? areaDe(u) === 'direccion' : d.tipo === 'administracion' ? areaDe(u) === 'administracion' : d.id === u.id);
}
export const esMio = (r, u) => (u.rol === 'familia' ? r.familia === u.familia : r.autorId === u.id);
// Retiro, Ausencia y Compra son avisos con formulario armado: viven con los demás avisos
const formas = () => E.avisos.filter(a => a.forma);
export function retirosPara(u) {
  const hoy = isoDia(new Date());
  // En la Bandeja: de hoy en adelante, o lo que todavía nadie marcó hecho
  return formas().filter(r => (r.dia >= hoy || !r.visto) && (esMio(r, u) || tocaRetiro(r, u)));
}
// Todas las ausencias (también las pasadas), de la más nueva a la más vieja
export const ausencias = () => formas().filter(r => r.clase === 'ausencia').sort((a, b) => b.dia.localeCompare(a.dia) || b.creada.localeCompare(a.creada));
export const retiro = id => formas().find(r => r.id === id);
const comoAviso = r => ({ ...r, clase: r.clase || 'retiro', forma: r.clase || 'retiro', fecha: r.creada, alcance: { tipo: 'forma' } });
export function nuevoRetiro(datos) {
  const id = 'r' + Date.now().toString(36) + (SEQ++).toString(36);
  const r = comoAviso({ id, creada: new Date().toISOString(), visto: null, ...datos });
  if (!cabe(r)) return null;
  E.avisos.push(r); E.lecturas[id] = {};
  guardar();
  enviar('retiro', { retiro: r });
  return id;
}
// "Estoy enterado" es la misma respuesta de cualquier aviso: cada persona que lo recibe tiene la suya
export function verRetiro(id, quien, aprobada, uid = null) {
  const r = retiro(id);
  if (!r) return r;
  const k = uid ? 'u:' + uid : null, L = (E.lecturas[id] = E.lecturas[id] || {});
  if (k ? L[k] && L[k].resp : r.visto) return r;
  const el = new Date().toISOString();
  if (k) L[k] = { leido: (L[k] || {}).leido || el, resp: 'si', respEl: el };
  if (!r.visto) r.visto = { el, quien, ...(aprobada ? { aprobada: true } : {}) };
  guardar(); enviar('retiroVisto', { id, el, quien, uid, ...(aprobada ? { aprobada: true } : {}) });
  return r;
}
// Lo de antes (retiros guardados aparte) pasa a avisos, y el boletín arma sus partes con claves de área
function unificar() {
  if (E.retiros) { for (const r of E.retiros) if (!E.avisos.some(a => a.id === r.id)) { E.avisos.push(comoAviso(r)); E.lecturas[r.id] = E.lecturas[r.id] || {}; } delete E.retiros; }
  for (const a of E.avisos) if (a.alcance && a.alcance.tipo === 'forma' && !a.forma) a.forma = a.clase = a.clase || 'retiro';
  // Todo aviso tiene botón: los que no tenían pasan a "Estoy enterado"
  for (const a of E.avisos) if (!a.forma && !a.accion) a.accion = 'enterado';
  // Ausencias y retiros ya marcados: quien lo marcó queda como que respondió (ahora cada persona tiene su estado)
  for (const r of E.avisos) if (r.forma && r.visto && r.visto.quien) { const u = USUARIOS.find(x => x.nombre === r.visto.quien), L = (E.lecturas[r.id] = E.lecturas[r.id] || {});
    if (u && !L['u:' + u.id]) L['u:' + u.id] = { leido: r.visto.el, resp: 'si', respEl: r.visto.el }; }
  // Un solo botón por aviso: las respuestas "No autorizo / No asisto" de antes quedan como que lo abrió
  for (const id in E.lecturas) for (const k in E.lecturas[id]) { const r = E.lecturas[id][k]; if (r && r.resp === 'no') { delete r.resp; delete r.respEl; } }
  // La cuota de noviembre vieja (mensaje con comprobante propio) se borra; queda una cuota de prueba hecha con el motor normal de Aviso, como la de diciembre
  E.consultas = (E.consultas || []).filter(c => !(c.id === 'c12' && c.tema === 'pago'));
  E.avisos = E.avisos.filter(a => a.id !== 'av-cuota'); delete E.lecturas['av-cuota'];
  const fp = (E.familias || []).find(f => f.id === 'f-pereira'), nov = mesesCuota().slice(-2)[0];
  if (fp && nov && !E.avisos.some(a => a.id === 'av-cuota-nov')) {
    const mesN = nov.fecha.toLocaleDateString('es-UY', { month: 'long' }).toLowerCase();
    E.avisos.push({ id: 'av-cuota-nov', fecha: new Date(Date.now() - 3600e3).toISOString(), titulo: `Cuota de ${mesN}`, texto: `La cuota de ${mesN} figura pendiente de pago.`,
      autor: 'admin', autorId: 'admin', alcance: { tipo: 'todos', familias: [fp.id] }, prioridad: 'info', accion: 'enterado', cobro: nov.id });
    E.lecturas['av-cuota-nov'] = {};
  }
  // La salida al museo es un Aviso con Autorizo; la tarea de la autorización firmada va aparte, en el Aula
  // Ninguna tarea va dentro de un aviso: las de prueba quedan como tareas normales en el Aula
  for (const t of E.tareas) if (t.avisoId) t.avisoId = null;
  for (const t of E.tareas) if (t.entrega === 'boletin' && !(t.para || []).some(k => k.startsWith('a:'))) {
    t.para = t.partes ? t.partes.map(id => 'a:' + id) : paraAreas(t.grupos || [], t.solo || null);
    delete t.partes; delete t.solo;
  }
}

// ---------- Boletines: una tarea más, con la plantilla de boletín ----------
// Cada docente carga su área de cada curso (escala y texto) y la entrega. La revisa la maestra del grupo y después Dirección.
// Cuando todas las partes de un curso están en Listo, sale el PDF y va a las familias como Aviso.
export const boletines = () => E.tareas.filter(t => t.entrega === 'boletin');
export const boletin = id => boletines().find(b => b.id === id);
export const alumnos = g => alumnosDeGrupo(E.familias, g);
// El legajo de cada alumno guarda lo cargado: legajos[alumno][tarea][área]. (Una vista previa trae sus propias notas.)
export const nota = (b, g, area, k) => (b.notas ? b.notas[`${g}|${area}|${k}`] : (((E.legajos || {})[k] || {})[b.id] || {})[area]) || {};
export const legajo = k => (E.legajos || {})[k] || {};
export const faltanNotas = (b, g, area) => alumnos(g).filter(a => { const n = nota(b, g, area, a.k); return !n.e || !(n.t || '').trim(); });
export const areaHecha = (b, g, area) => etapa(b, { id: `${g}|${area}` }).etapa !== 'hacer';
export const areaLista = (b, g, area) => etapa(b, { id: `${g}|${area}` }).etapa === 'listo';
// Las partes que carga una persona: curso y área donde figura su nombre
export const partesDe = (b, nombre) => (b.grupos || []).flatMap(g => Object.entries(AREAS_GRUPO[g] || {}).filter(([, n]) => n === nombre).map(([area]) => ({ g, area })));
// Roles: lo que Gestión prende o apaga para cada rol (lo que no se tocó queda como viene)
// Tareas prearmadas que arma Gestión (Boletín viene de fábrica y no se guarda acá)
// Dos avisos prearmados de ejemplo, para ver cómo funcionan; Gestión los edita o los borra
const ACOMP_VIEJO = 'En las próximas semanas son las reuniones de acompañamiento. Pronto les llega el aviso para elegir su turno.';
// Acompañamiento: ya con Agenda de 15 minutos y dirigido a las familias (un docente lo manda a su grupo)
const ACOMP = { id: 'av-acomp', tipo: 'aviso', nombre: 'Reuniones de acompañamiento', texto: 'Las reuniones de acompañamiento son de 15 minutos. Elijan una hora de las disponibles en este aviso.', accion: 'agendar', turnoMin: '15', para: { alc: { tipo: 'todos' }, familias: [], equipo: [], sinFam: false } };
const ASUETO = { id: 'av-asueto', tipo: 'aviso', nombre: 'Asueto', texto: 'El … no hay clases por asueto.', accion: 'enterado', para: null };
const AVISOS_EJEMPLO = [
  { id: 'av-falta', tipo: 'aviso', nombre: 'Falta docente', texto: 'Hoy la docente no viene. El grupo queda a cargo de …', accion: 'enterado', para: null },
  ASUETO,
  ACOMP
];
// Avisos prearmados sacados de lo que un colegio manda en el año (genéricos: quien lo manda completa los …)
const SIN_FECHA = { fecha: 'no', lugar: 'no', turnos: false, adjuntos: true, motivo: null };
const CON_DIA = { fecha: 'obligatoria', lugar: 'no', turnos: false, adjuntos: true, motivo: null };
const CON_LUGAR = { fecha: 'obligatoria', lugar: 'libre', turnos: false, adjuntos: true, motivo: null };
const A_TODOS = { alc: { tipo: 'todos' }, familias: [], equipo: [], sinFam: false };
const AVISOS_COLEGIO = [
  { id: 'av-menu', nombre: 'Menú de la semana', texto: 'Compartimos el menú de la semana del … al …. Lo tienen en el adjunto.', accion: 'enterado', para: A_TODOS, receta: SIN_FECHA },
  { id: 'av-suspension', nombre: 'Suspensión de actividad', texto: 'El … no se realiza … por …. Retomamos el ….', accion: 'enterado', para: null, receta: CON_DIA },
  { id: 'av-paro', nombre: 'Paro', texto: 'Por el paro del …, el colegio funciona así: …. Les pedimos que lo tengan en cuenta para organizarse.', accion: 'enterado', para: A_TODOS, receta: CON_DIA },
  { id: 'av-licencia', nombre: 'Licencia o suplencia docente', texto: 'Les informamos que … no estará desde el … hasta el …. En ese tiempo el grupo queda a cargo de ….', accion: 'enterado', para: null, receta: SIN_FECHA },
  { id: 'av-cambio', nombre: 'Cambio de fecha', texto: '… que estaba previsto para el … pasa al …. El resto se mantiene igual.', accion: 'enterado', para: null, receta: CON_DIA },
  { id: 'av-recordatorio', nombre: 'Recordatorio', texto: 'Les recordamos que el … ….', accion: 'enterado', para: null, receta: CON_DIA },
  { id: 'av-imprevisto', nombre: 'Imprevisto en el edificio', texto: 'Por …, el … el colegio …. Les avisamos apenas se normalice.', accion: 'enterado', para: A_TODOS, receta: CON_DIA },
  { id: 'av-calendario', nombre: 'Calendario y horarios del año', texto: 'Compartimos el calendario y los horarios de … para este año. Los tienen en el adjunto.', accion: 'enterado', para: null, receta: SIN_FECHA },
  { id: 'av-comienzo', nombre: 'Comienzo de actividad', texto: 'El … comienza …. Los alumnos necesitan traer ….', accion: 'enterado', para: null, receta: CON_DIA },
  { id: 'av-reunion-grupo', nombre: 'Reunión con familias del grupo', texto: 'Los invitamos a una reunión presencial con las familias de …. Vamos a hablar de …. Confirmen si pueden venir.', accion: 'confirmar', para: null, receta: CON_LUGAR },
  { id: 'av-pasaje', nombre: 'Reunión por pasaje de nivel', texto: 'Los invitamos a una reunión informativa sobre el pasaje de … a …: cómo es el año que viene, horarios y qué necesitan. Confirmen si pueden venir.', accion: 'confirmar', para: null, receta: CON_LUGAR },
  { id: 'av-salida', nombre: 'Salida didáctica', texto: 'El … el grupo sale a …. Salimos a las … y volvemos a las …. Necesitan traer …. Para que pueda ir, necesitamos su autorización.', accion: 'autorizar', para: null, receta: CON_LUGAR },
  { id: 'av-paseo', nombre: 'Paseo de fin de año', texto: 'El … es el paseo de fin de año de … a …. Salimos a las … y volvemos a las …. Costo: …. Necesitan traer …. Para que pueda ir, necesitamos su autorización.', accion: 'autorizar', para: null, receta: CON_LUGAR },
  { id: 'av-acto', nombre: 'Acto', texto: 'Los invitamos al acto por … el … a las …. Los alumnos vienen con ….', accion: 'enterado', para: null, receta: CON_LUGAR },
  { id: 'av-vestuario', nombre: 'Vestuario o materiales', texto: 'Para … los alumnos necesitan …. Les pedimos que lo manden a más tardar el ….', accion: 'enterado', para: null, receta: CON_DIA },
  { id: 'av-especial', nombre: 'Actividad especial', texto: 'Por …, el … hacemos …. Los alumnos pueden venir con ….', accion: 'enterado', para: null, receta: CON_DIA },
  { id: 'av-taller', nombre: 'Taller con familias', texto: 'Los invitamos a participar de un taller con las familias de … el … a las …. Confirmen si pueden venir.', accion: 'confirmar', para: null, receta: CON_LUGAR },
  { id: 'av-muestra', nombre: 'Muestra de fin de año', texto: 'Los invitamos a la muestra de … el … a las …, donde los alumnos comparten lo que trabajaron en el año.', accion: 'confirmar', para: null, receta: CON_LUGAR },
  { id: 'av-fotos', nombre: 'Fotos de fin de año', texto: 'El … se toman las fotos individuales y grupales de fin de año. Les pedimos que los alumnos vengan con ….', accion: 'enterado', para: null, receta: CON_DIA },
  { id: 'av-inscripcion', nombre: 'Inscripción a actividad', texto: 'Están abiertas las inscripciones para … hasta el …. Costo: …. Confirmen si quieren anotarse.', accion: 'confirmar', para: null, receta: CON_DIA },
  { id: 'av-fin-cursos', nombre: 'Último día de clase y fin de cursos', texto: 'El … es el último día de clase. El acto de fin de cursos es el … a las … en ….', accion: 'enterado', para: null, receta: CON_LUGAR }
].map(x => ({ tipo: 'aviso', ...x }));
// Tareas prearmadas que se repiten en el año (se entregan como Hecho; quién la hace lo elige quien la pide)
const TAREAS_COLEGIO = [
  { id: 'tp-autorizacion', nombre: 'Autorización firmada', texto: 'Mandar firmada la autorización para ….', equipo: [], familias: [], plazo: 5 },
  { id: 'tp-menu', nombre: 'Menú de la semana', texto: 'Armar el menú de la semana próxima y dejarlo listo para mandar a las familias.', equipo: [], familias: [], plazo: 3 },
  { id: 'tp-acto', nombre: 'Preparar acto', texto: 'Preparar la parte de … para el acto: presentación, ensayo y vestuario.', equipo: [], familias: [], plazo: 10 },
  { id: 'tp-paseo', nombre: 'Organizar paseo o salida', texto: 'Coordinar transporte, costo, horarios y autorizaciones de la salida a ….', equipo: [], familias: [], plazo: 15 },
  { id: 'tp-muestra', nombre: 'Preparar muestra', texto: 'Preparar lo que el grupo va a mostrar en la muestra de ….', equipo: [], familias: [], plazo: 10 },
  { id: 'tp-calendario', nombre: 'Calendario y horarios', texto: 'Armar el calendario y los horarios de … para mandar a las familias.', equipo: [], familias: [], plazo: 10 }
];
export const prearmadas = () => {
  // En el sitio real los ejemplos los pone el servidor
  if (!MAQ) return E.prearmadas || (E.prearmadas = []);
  if (!E.avp1) { E.avp1 = true; E.prearmadas = [...(E.prearmadas || []), ...AVISOS_EJEMPLO.map(x => JSON.parse(JSON.stringify(x)))]; }
  // Quien ya tenía el ejemplo viejo sin tocar recibe el nuevo
  if (!E.avp2) { E.avp2 = true; E.prearmadas = E.prearmadas.map(x => (x.id === 'av-acomp' && x.texto === ACOMP_VIEJO ? JSON.parse(JSON.stringify(ACOMP)) : x)); }
  if (!E.avp3) { E.avp3 = true; if (!E.prearmadas.some(x => x.id === 'av-asueto')) E.prearmadas = [...E.prearmadas, { ...ASUETO }]; }
  // Falta docente y Asueto van primero en las sugerencias
  if (!E.avp4) { E.avp4 = true; const as = E.prearmadas.find(x => x.id === 'av-asueto'); const i = E.prearmadas.findIndex(x => x.id === 'av-falta');
    if (as && i >= 0) { const l = E.prearmadas.filter(x => x !== as); l.splice(l.findIndex(x => x.id === 'av-falta') + 1, 0, as); E.prearmadas = l; } }
  // Los avisos y tareas típicos del año escolar: se suman una vez, sin pisar lo que Gestión ya armó
  if (!E.avp5) { E.avp5 = true; const ya = new Set(E.prearmadas.map(x => x.id)); E.prearmadas = [...E.prearmadas, ...[...AVISOS_COLEGIO, ...TAREAS_COLEGIO].filter(x => !ya.has(x.id)).map(x => JSON.parse(JSON.stringify(x)))]; }
  return E.prearmadas;
};
export function guardarPrearmada(p) { const l = prearmadas().slice(), i = l.findIndex(x => x.id === p.id); if (i >= 0) l[i] = p; else l.push(p); E.prearmadas = l; guardar(); enviar('prearmada', { p }); }
export function borrarPrearmada(id) { E.prearmadas = prearmadas().filter(x => x.id !== id); guardar(); enviar('prearmadaQuitar', { id }); }
export const roles = () => E.roles || {};
export function cambiarRol(rol, func, on) { E.roles = E.roles || {}; (E.roles[rol] = E.roles[rol] || {})[func] = on; guardar(); enviar('rol', { rol, func, on }); }
// La reunión de acompañamiento: el boletín aprobado queda en el legajo y la familia lo ve recién después de la reunión
export const reunionHecha = (bid, k) => ((E.reuniones || {})[k] || {})[bid] || null;
export function marcarReunion(bid, k, quien) { E.reuniones = E.reuniones || {}; (E.reuniones[k] = E.reuniones[k] || {})[bid] = { el: ahora(), quien }; guardar(); enviar('reunion', { bid, k, quien }); }
export const grupoCompleto = (b, g) => Object.keys(AREAS_GRUPO[g] || {}).every(area => areaLista(b, g, area));
export function ponerNota(id, g, area, k, campo, valor) {
  const b = boletin(id); if (!b || areaHecha(b, g, area)) return;
  const L = (E.legajos = E.legajos || {}), del = ((L[k] = L[k] || {})[id] = L[k][id] || {});
  const n = del[area] = { ...nota(b, g, area, k), [campo]: valor };
  guardar(); enviar('boletinNota', { id, g, area, k, nota: n });
}
// Mientras escribe: queda en el legajo sin guardar todavía
export function notaEnCurso(id, g, area, k, campo, valor) {
  const b = boletin(id); if (!b || areaHecha(b, g, area)) return;
  const L = (E.legajos = E.legajos || {}), del = ((L[k] = L[k] || {})[id] = L[k][id] || {});
  del[area] = { ...nota(b, g, area, k), [campo]: valor };
}
export function marcarEntregado(id, g, avisoId) { const b = boletin(id); if (b) { const x = (b.entregados = b.entregados || {})[g] = { el: ahora(), avisoId }; guardar(); enviar('tareaEntregado', { id, g, x }); } }

// ---------- Nuevo año escolar ----------
// El año lectivo: en noviembre y diciembre ya se prepara el que viene
const anioInicial = () => { const d = new Date(); return d.getMonth() >= 10 ? d.getFullYear() + 1 : d.getFullYear(); };
export const anio = () => E.anio || (E.anio = anioInicial());
// Quién tiene cada grupo y cada materia: lo de fábrica más lo que Gestión cambió (E.asig)
const ORIG = { docentes: Object.fromEntries(GRUPOS.map(g => [g.id, g.docente])), areas: JSON.parse(JSON.stringify(AREAS_GRUPO)),
  usuarios: Object.fromEntries(USUARIOS.map(u => [u.id, { grupos: u.grupos.slice(), cargo: u.cargo }])) };
export const equipoOriginal = () => ORIG;
// Gestión cambia quién tiene un área en un grupo (o quién está a cargo, si el grupo no tiene áreas). Lo que falta pasa a esa persona.
export function asignar(g, area, nombre) {
  const a = ((E.asig = E.asig || {})[g] = E.asig[g] || {});
  if (area) (a.areas = a.areas || {})[area] = nombre; else a.docente = nombre;
  aplicarEquipo(); guardar(); enviar('asignar', { g, area, nombre, grupo: (GRUPOS.find(x => x.id === g) || {}).nombre || '', areaTxt: area ? AREAS[area] || area : '' });
}
// Las personas que pueden tener un grupo o un área
export const docentesTodos = () => [...new Set([...Object.values(ORIG.areas).flatMap(x => Object.values(x)), ...Object.values(ORIG.docentes), ...USUARIOS.filter(u => u.rol === 'docente').map(u => u.nombre)])].filter(Boolean).sort((a, b) => a.localeCompare(b));
export function aplicarEquipo() {
  const asig = (E && E.asig) || {};
  for (const k of Object.keys(ORIG.areas)) AREAS_GRUPO[k] = { ...ORIG.areas[k], ...((asig[k] || {}).areas || {}) };
  for (const g of GRUPOS) g.docente = (asig[g.id] && asig[g.id].docente) || (AREAS_GRUPO[g.id] || {}).aula || ORIG.docentes[g.id];
  for (const u of USUARIOS) {
    const o = ORIG.usuarios[u.id];
    if (u.rol === 'docente') {
      const gs = GRUPOS.map(g => g.id).filter(id => GRUPOS.find(g => g.id === id).docente === u.nombre || Object.values(AREAS_GRUPO[id] || {}).includes(u.nombre));
      const igual = gs.length === o.grupos.length && gs.every(g => o.grupos.includes(g));
      u.grupos = gs.length ? gs : o.grupos.slice();
      const nom = u.grupos.map(id => GRUPOS.find(g => g.id === id).nombre);
      u.cargo = igual || !gs.length ? o.cargo : (u.id === 'docente' ? 'Maestra de ' : o.cargo.split(' en ')[0] + ' en ') + (nom.length > 1 ? nom.slice(0, -1).join(', ') + ' y ' + nom[nom.length - 1] : nom[0]);
    } else if (u.rol === 'familia' && E) {
      const f = E.familias.find(x => x.id === u.familia);
      u.grupos = f ? [...new Set(f.alumnos.map(a => a.grupo))] : o.grupos.slice();
    }
  }
}
// ---------- Año escolar: los alumnos de este año y los contactos de cada familia ----------
// La cuenta de cada contacto queda atada a su mail: la invitación llega solo ahí y solo con ese mail se entra.
const MADRES = ['Mariana', 'Carolina', 'Lucía', 'Florencia', 'Natalia', 'Paula', 'Andrea', 'Verónica', 'Soledad', 'Gabriela', 'Daniela', 'Silvana'];
const PADRES = ['Pablo', 'Martín', 'Diego', 'Federico', 'Gonzalo', 'Sebastián', 'Andrés', 'Rodrigo', 'Javier', 'Marcelo', 'Gustavo', 'Leandro'];
const ascii = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const telAzar = r => `09${1 + Math.floor(r() * 9)} ${String(100 + Math.floor(r() * 900))} ${String(100 + Math.floor(r() * 900))}`;
function sembrarContactos() {
  let x = 97;
  const r = () => { x = (x * 16807) % 2147483647; return x / 2147483647; };
  const cid = () => 'c' + Math.floor(r() * 1e9).toString(36);
  for (const f of [...E.familias, ...(E.exFamilias || [])]) {
    if (f.contactos) continue;
    const ap = f.nombre.replace(/^Familia /, '');
    if (f.id === 'f-pereira') {
      f.contactos = [{ id: 'c-mariana', nombre: 'Mariana Pereira', vinculo: 'Mamá', mail: 'mariana.pereira@ejemplo.com', tel: '099 214 587', estado: 'activa' },
        { id: 'c-pablo', nombre: 'Pablo Pereira', vinculo: 'Papá', mail: 'pablo.pereira@ejemplo.com', tel: '098 330 412', estado: 'activa' }];
      continue;
    }
    const m = MADRES[Math.floor(r() * MADRES.length)], pa = PADRES[Math.floor(r() * PADRES.length)];
    f.contactos = [{ id: cid(), nombre: `${m} ${ap}`, vinculo: 'Mamá', mail: `${ascii(m)}.${ascii(ap)}@ejemplo.com`, tel: telAzar(r), estado: r() < 0.12 ? 'invitada' : 'activa' }];
    if (r() < 0.55) f.contactos.push({ id: cid(), nombre: `${pa} ${ap}`, vinculo: 'Papá', mail: `${ascii(pa)}.${ascii(ap)}@ejemplo.com`, tel: telAzar(r), estado: r() < 0.25 ? 'invitada' : 'activa' });
  }
}
export const contactos = f => (f && f.contactos) || [];
// La familia está activa si al menos uno de sus contactos ya entró
export const familiaActiva = f => contactos(f).some(c => c.estado === 'activa');
export const mailOk = m => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test((m || '').trim());
export const familiaDeMail = m => { const k = (m || '').trim().toLowerCase(); return k ? E.familias.find(f => contactos(f).some(c => c.mail.toLowerCase() === k)) : null; };
const nuevoContacto = c => ({ id: 'c' + Date.now().toString(36) + (SEQ++).toString(36), nombre: c.nombre.trim(), vinculo: c.vinculo || 'Contacto', mail: c.mail.trim().toLowerCase(), tel: (c.tel || '').trim(), estado: 'invitada', invitadaEl: new Date().toISOString() });
// Un alumno nuevo durante el año. Si el mail ya es de una familia, es un hermano: se suma a esa familia.
export function altaAlumno({ nombre, apellido, grupo, contacto }) {
  let f = familiaDeMail(contacto.mail), hermano = !!f;
  if (!f) { f = { id: 'fa' + Date.now().toString(36) + (SEQ++).toString(36), nombre: 'Familia ' + apellido.trim(), alumnos: [], contactos: [nuevoContacto(contacto)] }; E.familias.push(f); }
  f.alumnos.push({ nombre: nombre.trim(), grupo });
  aplicarEquipo(); guardar(); enviar('alta', { familia: f.id });
  return { familia: f, hermano };
}
export function bajaAlumno(famId, nombre) {
  const f = E.familias.find(x => x.id === famId);
  if (!f) return;
  const ido = f.alumnos.find(a => a.nombre === nombre);
  f.alumnos = f.alumnos.filter(a => a.nombre !== nombre);
  // Sin hijos en el colegio la familia deja de recibir; queda guardada para pagos y conversaciones viejas
  if (!f.alumnos.length) { E.familias = E.familias.filter(x => x !== f); (E.exFamilias = E.exFamilias || []).push({ ...f, alumnos: ido ? [ido] : [], baja: new Date().toISOString() }); }
  aplicarEquipo(); guardar(); enviar('baja', { familia: famId, nombre });
}
export function cambiarCurso(famId, nombre, grupo) { const a = (familia(famId) || { alumnos: [] }).alumnos.find(x => x.nombre === nombre); if (a) { a.grupo = grupo; aplicarEquipo(); guardar(); enviar('curso', { familia: famId, nombre, grupo }); } }
export function agregarContacto(famId, c) { const f = familia(famId); if (!f) return null; const n = nuevoContacto(c); (f.contactos = f.contactos || []).push(n); guardar(); enviar('contacto', { familia: famId, n }); return n; }
// Cambiar el mail de alguien que ya entró le corta el acceso: le llega una invitación nueva al mail nuevo
export function editarContacto(famId, id, c) {
  const x = contactos(familia(famId)).find(y => y.id === id); if (!x) return null;
  const mail = c.mail.trim().toLowerCase(), cambia = mail !== x.mail;
  Object.assign(x, { nombre: c.nombre.trim(), vinculo: c.vinculo, tel: (c.tel || '').trim(), mail });
  if (cambia) { x.estado = 'invitada'; x.invitadaEl = new Date().toISOString(); }
  guardar(); enviar('contactoEditar', { familia: famId, c: x, cambia });
  return { contacto: x, cambia };
}
export function quitarContacto(famId, id) { const f = familia(famId); if (f) { f.contactos = contactos(f).filter(c => c.id !== id); guardar(); enviar('contactoQuitar', { familia: famId, id }); } }
export function reenviarInvitacion(famId, id) { const x = contactos(familia(famId)).find(y => y.id === id); if (x) { x.invitadaEl = new Date().toISOString(); guardar(); enviar('contactoReenviar', { id, el: x.invitadaEl }); } return x; }

// ---------- Editar y borrar lo que uno mandó ----------
// respuestas: cuántos ya respondieron (para avisar antes). Lo editado queda marcado.
export function respuestasDe(tipo, id) {
  if (tipo === 'aviso') return Object.values(E.lecturas[id] || {}).filter(r => r.resp || r.turno).length;
  if (tipo === 'tarea') { const t = tarea(id); return t ? partesTarea(t).filter(p => etapa(t, p).etapa !== 'hacer' || etapa(t, p).devuelta).length : 0; }
  const c = consulta(id); return c ? delLote(c).filter(x => (x.respuestas || []).length || x.enterado).length : 0;
}
const delLote = c => (c.lote ? E.consultas.filter(x => x.lote === c.lote) : [c]);
export function editarEnviado(tipo, id, titulo, texto) {
  const el = ahora();
  const l = tipo === 'aviso' ? [aviso(id)] : tipo === 'tarea' ? [tarea(id)] : consulta(id) ? delLote(consulta(id)) : [];
  for (const x of l.filter(Boolean)) { if (tipo === 'consulta') x.asunto = titulo; else x.titulo = titulo; x.texto = texto; x.editado = el; }
  const t = tipo === 'tarea' ? tarea(id) : null;
  guardar(); enviar('editar', { tipo, id, titulo, texto, el, avisar: t ? [...new Set(partesTarea(t).map(p => p.quien))] : [] });
}
export function borrarEnviado(tipo, id) {
  if (tipo === 'aviso') { E.avisos = E.avisos.filter(a => a.id !== id); delete E.lecturas[id]; }
  else if (tipo === 'tarea') E.tareas = E.tareas.filter(t => t.id !== id);
  else { const c = consulta(id), ids = c ? delLote(c).map(x => x.id) : [id]; E.consultas = E.consultas.filter(x => !ids.includes(x.id)); }
  guardar(); enviar('borrar', { tipo, id });
}

// ---------- Salas y reservas ----------
// Las salas se definen en Gestión > Año escolar. Cada reserva es de una sala, un día y un horario.
// Si la reserva tiene a quién avisar, además sale un aviso a esas personas (avisoId)
// Cada sala tiene de qué hora a qué hora se puede reservar, en bloques de cuántos minutos (30 por defecto)
// y su horario fijo: lo que se repite cada semana (por ejemplo, las clases de Informática)
const FIJOS_INFO = [{ id: 'fj1', dia: 3, desde: '08:00', hasta: '12:00', titulo: 'Clases de Informática' }, { id: 'fj2', dia: 5, desde: '12:00', hasta: '17:00', titulo: 'Clases de Informática' }];
const SALAS_INICIALES = [['sa-info', 'Sala de Informática'], ['sa-actos', 'Salón de actos'], ['sa-gim', 'Gimnasio'], ['sa-bib', 'Biblioteca'], ['sa-reu', 'Sala de reuniones']].map(([id, nombre]) => ({ id, nombre }));
// Lo que una sala no tiene guardado toma lo de siempre: de 8 a 18, bloques de 30 minutos
const conHorario = x => ({ abre: '08:00', cierra: '18:00', bloque: 30, ...x, fijos: x.fijos || (x.id === 'sa-info' ? FIJOS_INFO.map(f => ({ ...f })) : []) });
export const salas = () => { if (!E.salas) E.salas = SALAS_INICIALES.map(x => ({ ...x })); return E.salas.map(conHorario); };
export const sala = id => salas().find(x => x.id === id) || null;
export function nuevaSala(datos) { const x = { id: 'sa' + Date.now().toString(36) + (SEQ++).toString(36), ...datos }; salas(); E.salas.push(x); guardar(); enviar('sala', { x }); return x.id; }
export function guardarSala(id, datos) { salas(); const i = E.salas.findIndex(x => x.id === id); if (i < 0) return; const x = { ...E.salas[i], ...datos }; E.salas[i] = x; guardar(); enviar('sala', { x }); }
export function quitarSala(id) { salas(); E.salas = E.salas.filter(x => x.id !== id); E.reservas = guardadas().filter(r => r.sala !== id); guardar(); enviar('salaQuitar', { id }); }
// Las reservas que se hicieron (el horario fijo ya no se guarda como reservas: sale de cada sala)
const guardadas = () => {
  if (!E.res2) { E.res2 = E.res1 = true; E.reservas = (E.reservas || []).filter(r => !/^rs-info\d+$/.test(r.id)); }
  return E.reservas || (E.reservas = []);
};
// El horario fijo de cada sala, día por día, del mes pasado a tres meses adelante
let fijasMemo = { k: '', l: [] };
function fijas() {
  const h = new Date(), ls = salas().filter(x => x.fijos.length), k = isoDia(h) + JSON.stringify(ls.map(x => [x.id, x.fijos]));
  if (fijasMemo.k === k) return fijasMemo.l;
  const l = [];
  for (let d = new Date(h.getFullYear(), h.getMonth() - 1, 1); d < new Date(h.getFullYear(), h.getMonth() + 4, 1); d.setDate(d.getDate() + 1)) {
    const w = d.getDay(), dia = isoDia(d);
    for (const x of ls) for (const f of x.fijos) if (f.dia === w) l.push({ id: `fj-${x.id}-${f.id}-${dia}`, sala: x.id, dia, desde: f.desde, hasta: f.hasta, titulo: f.titulo || 'Horario fijo', texto: '', autorId: null, para: [], fijo: true });
  }
  fijasMemo = { k, l };
  return l;
}
export const reservas = () => [...guardadas(), ...fijas()];
export const reservasDe = salaId => reservas().filter(r => r.sala === salaId).sort((a, b) => (a.dia + a.desde).localeCompare(b.dia + b.desde));
// La reserva que ya ocupa ese horario (se pisa si una empieza antes de que termine la otra)
export const chocaReserva = (salaId, dia, desde, hasta, salvo = null) => reservasDe(salaId).find(r => r.id !== salvo && r.dia === dia && desde < r.hasta && r.desde < hasta) || null;
// Los huecos libres de un día, dentro del horario de la sala
export function libresDe(salaId, dia) {
  const x = sala(salaId) || conHorario({}), l = []; let t = x.abre;
  for (const r of reservasDe(salaId).filter(r => r.dia === dia)) { if (r.desde > t) l.push([t, r.desde < x.cierra ? r.desde : x.cierra]); if (r.hasta > t) t = r.hasta; }
  if (t < x.cierra) l.push([t, x.cierra]);
  return l.filter(([a, b]) => a < b);
}
export function reservar(r) { const x = { id: 'rs' + Date.now().toString(36) + (SEQ++).toString(36), fecha: new Date().toISOString(), ...r }; guardadas().push(x); guardar(); enviar('reserva', { x }); return x.id; }
export function cancelarReserva(id) { const r = guardadas().find(x => x.id === id); if (!r) return; E.reservas = guardadas().filter(x => x.id !== id); if (r && r.avisoId) borrarEnviado('aviso', r.avisoId); else guardar(); enviar('reservaQuitar', { id }); }

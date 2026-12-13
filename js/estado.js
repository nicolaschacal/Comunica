// Estado de la app: vive en la base (Neon) y se lee con /api/estado. Acá queda una copia para mostrar todo
// sin esperar: cada cambio se aplica en pantalla y se manda al servidor (/api/accion) en orden.
// Si no hay conexión, se muestra la última copia guardada en el navegador.
import { isoDia, RUTEO_INICIAL, SECCIONES, construirFamilias, familiasNuevas, avisosIniciales, lecturasIniciales, pagosIniciales, consultasIniciales, tareasIniciales, retirosIniciales, ausenciasIniciales, boletinesIniciales, alumnosDeGrupo, AREAS_GRUPO, USUARIOS, NIVELES, GRUPOS, alcanzaFamilia, gruposDeAlcance } from './datos.js';

const CLAVE = 'enterado.cache.v2';
const CLAVE_SESION = 'enterado.sesion';
const TOPE_ENVIO = 4e6; // el servidor acepta hasta ~4,5 MB por pedido
let E = null;
try { localStorage.removeItem('enterado.demo.v1'); } catch (e) { /* datos viejos de la demo local */ }

// ---------- Servidor ----------
let cola = Promise.resolve();
let enVuelo = 0;
let cambios = 0; // cuenta los cambios propios, para no pisarlos con datos traídos antes de hacerlos
const avisar = (nombre, detalle) => { try { window.dispatchEvent(new CustomEvent(nombre, { detail: detalle })); } catch (e) { /* nada */ } };
async function pedir(datos, intentos = 2) {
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
  if (enVuelo) return false; // hay cambios propios en camino: se espera a la próxima
  const antes = cambios;
  try {
    const r = await fetch('/api/estado', { cache: 'no-store' });
    if (!r.ok) throw new Error('http ' + r.status);
    const d = await r.json();
    sinConexion = false;
    if (enVuelo || cambios !== antes) return false;
    if (d.vacio) { sembrar(); return true; } // base nueva: se cargan los datos de ejemplo
    // Base vieja: se suma lo que falta, primero lo de la versión 2 y después lo de la 3 (secciones, boletines, año escolar)
    if ((d.completar || d.completar3) && !completando) { completando = true; (d.completar ? completar(d.estado) : Promise.resolve()).then(() => (d.completar3 ? completar3() : null)).then(() => sincronizar()).then(c => { if (c) avisar('enterado:datos'); }); }
    if (E && igual(E, d.estado)) return false;
    E = d.estado;
    if (!E.rachas) E.rachas = {};
    aplicarEquipo();
    guardar();
    return true;
  } catch (e) {
    sinConexion = true;
    if (!E) { sembrarLocal(); return true; } // sin servidor ni copia: datos de ejemplo solo en este navegador
    return false;
  }
}
// Base con datos de antes de la versión 2: se suman los perfiles, familias y ejemplos nuevos, sin borrar ni pisar nada.
// El mensaje de ejemplo de la cuota apunta a una cuota que esté pendiente en la base.
let completando = false;
function completar(base) {
  const familias = construirFamilias();
  const avisos = avisosIniciales();
  const { pagos } = pagosIniciales(familias);
  const consultas = consultasIniciales(familias);
  const c12 = consultas.find(c => c.id === 'c12');
  if (c12 && base && base.pagos) {
    const pend = base.pagos.filter(p => p.familia === c12.familia && p.estado !== 'pagado').sort((a, b) => a.mes.localeCompare(b.mes));
    const ya = base.pagos.find(p => p.familia === c12.familia && p.mes === c12.cobro);
    if (ya && ya.estado === 'pagado') {
      if (!pend.length) consultas.splice(consultas.indexOf(c12), 1);
      else {
        const p = pend[0], [y, m] = p.mes.split('-').map(Number);
        const mes = new Date(y, m - 1, 1).toLocaleDateString('es-UY', { month: 'long' }).toLowerCase();
        c12.cobro = p.mes; c12.asunto = `Cuota de ${mes}`;
        c12.texto = `Hola. La cuota de ${mes} ($ ${p.monto.toLocaleString('es-UY')}) figura pendiente. Cuando la pagues, mandanos el comprobante por acá, como cualquier mensaje. Si tenés una duda, escribinos acá mismo.`;
      }
    }
  }
  const perfiles = perfilesBase();
  return enviar('completar', { grupos: GRUPOS, perfiles, estado: { familias, avisos, lecturas: lecturasIniciales(avisos, familias), pagos, consultas, tareas: tareasIniciales(familias), retiros: retirosIniciales(familias) } });
}
// Versión 3: grupos y perfiles nuevos (Secretaría, Gestión), las familias de 2°, 4°, 5°, 2° Año y 3° Año, los contactos de cada familia,
// las ausencias y el boletín de ejemplo y a qué sección llega cada pedido. Nada de lo que ya está se borra ni se pisa.
function completar3() {
  const familias = construirFamilias();
  sembrarContactos(familias);
  const avisos = avisosIniciales();
  const { pagos } = pagosIniciales(familias);
  return enviar('completar3', { grupos: GRUPOS, perfiles: perfilesBase(), ruteo: RUTEO_INICIAL,
    estado: { familias, lecturas: lecturasIniciales(avisos, familias), pagos, retiros: ausenciasIniciales(familias), boletines: boletinesIniciales(familias) } });
}
const perfilesBase = () => USUARIOS.map(u => ({ id: u.id, rol: u.rol, nombre: u.nombre, cargo: u.cargo, grupos: u.grupos, familia: u.familia || null, area: u.area || null }));
// Al abrir: si hay copia guardada se muestra ya y se actualiza por detrás (aviso 'enterado:datos' si cambió).
export async function cargar() {
  const c = leerCache();
  if (c) { E = c; if (!E.rachas) E.rachas = {}; aplicarEquipo(); sincronizar().then(cambio => { if (cambio) avisar('enterado:datos'); }); return E; }
  await sincronizar();
  return E;
}
// Secciones: cada tipo de pedido va a la sección que Gestión eligió. Lo viejo que iba a Dirección pasa a Secretaría o Comunicación.
const copiaRuteo = () => JSON.parse(JSON.stringify(RUTEO_INICIAL));
function migrarRuteo() {
  E.ruteo = copiaRuteo(); E.areas = E.areas || {}; E.personas = E.personas || [];
  const sec = d => (d.tipo === 'direccion' || (d.tipo === 'u' && d.id === 'direccion') ? { tipo: 'seccion', s: 'secretaria' }
    : d.tipo === 'administracion' || (d.tipo === 'u' && d.id === 'admin') ? { tipo: 'seccion', s: 'administracion' } : d);
  for (const r of E.retiros) if (r.dests) r.dests = r.dests.map(sec).filter((d, i, l) => l.findIndex(x => x.tipo === d.tipo && x.s === d.s && x.id === d.id && x.grupo === d.grupo) === i);
  for (const c of E.consultas) if (c.destino === 'direccion' && (c.de === 'familia' || c.autorId === 'comunicacion')) c.destino = 'comunicacion';
  E.rut1 = true; guardar();
}
export const ruteo = () => E.ruteo || (E.ruteo = copiaRuteo());
export function cambiarRuteo(k, secs) { ruteo()[k] = secs; guardar(); enviar('ruteo', { k, secs }); }
// La sección de cada persona: la que puso Gestión o la de su perfil
export const areaDe = u => (u ? (E.areas || {})[u.id] || u.area : null);
export function cambiarArea(id, area) { (E.areas = E.areas || {})[id] = area; guardar(); enviar('area', { id, area }); }
export const personas = () => E.personas || (E.personas = []);
export function agregarPersona(nombre, area) { const p = { id: 'p' + Date.now().toString(36) + (SEQ++).toString(36), nombre, area }; personas().push(p); guardar(); enviar('persona', { p }); return p.id; }
export function cambiarPersona(id, area) { const p = personas().find(x => x.id === id); if (p) { p.area = area; guardar(); enviar('personaArea', { id, area }); } }
export function quitarPersona(id) { E.personas = personas().filter(x => x.id !== id); guardar(); enviar('personaQuitar', { id }); }
export const seccionTxt = s => SECCIONES[s] || '';
function sembrarLocal() {
  const familias = construirFamilias();
  const avisos = avisosIniciales();
  const { pagos, proximoRecibo } = pagosIniciales(familias);
  E = { version: 7, dia: isoDia(new Date()), familias, avisos, lecturas: lecturasIniciales(avisos, familias), pagos, proximoRecibo, recordatorios: {}, consultas: consultasIniciales(familias), tareas: tareasIniciales(familias), retiros: [...retirosIniciales(familias), ...ausenciasIniciales(familias)], boletines: boletinesIniciales(familias), bol6: true, anio: anioInicial(), ruteo: copiaRuteo(), areas: {}, personas: [], rut1: true, ausSembradas: true, rachas: {}, cont1: true };
  sembrarContactos();
  aplicarEquipo();
  guardar();
}
// Datos de ejemplo con fechas de hoy, para todos: se arman acá (fechas locales) y se suben a la base.
export function sembrar() {
  sembrarLocal();
  const perfiles = perfilesBase();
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
const CLAVE_BIENVENIDA = 'enterado.bienvenida';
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

export function avisosOrdenados() { return [...E.avisos].sort((a, b) => new Date(b.fecha) - new Date(a.fecha)); }

// Avisos visibles para un usuario
export function avisosPara(u) {
  if (u.rol === 'familia') { const f = familia(u.familia); return avisosOrdenados().filter(a => alcanzaFamilia(a, f)); }
  if (u.rol === 'docente') return avisosOrdenados().filter(a => gruposDeAlcance(a.alcance).some(g => u.grupos.includes(g)));
  return avisosOrdenados();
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
  const dest = destinatarios(a, grupos);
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
  if (u.rol === 'familia') l = E.consultas.filter(c => c.familia === u.familia);
  else if (u.rol === 'docente') l = E.consultas.filter(c => c.destino === 'docente' && u.grupos.includes(c.grupo) && (c.docenteId || 'docente') === u.id);
  else l = E.consultas.filter(c => c.destino === areaDe(u));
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
  if (cerrar && lado === 'personal') c.cerrada = { el };
  guardar();
  enviar('consultaResponder', { id, de: lado, texto, adjunto, el, cerrar: !!(cerrar && lado === 'personal') });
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

// ---------- Tareas: algo concreto que alguien tiene que hacer, a familias o entre el equipo ----------
// para: claves 'f:<familia>' o 'u:<perfil del equipo>'. hechas: clave -> cuándo la marcó hecha.
export const claveDe = u => (u.rol === 'familia' ? 'f:' + u.familia : 'u:' + u.id);
export const tarea = id => E.tareas.find(t => t.id === id);
export function tareasPara(u) {
  const k = claveDe(u);
  return E.tareas.filter(t => t.para.includes(k) || t.autor === u.id);
}
export function nuevaTarea(datos) {
  const id = 't' + Date.now().toString(36) + (SEQ++).toString(36);
  const t = { id, creada: new Date().toISOString(), hechas: {}, avisoId: null, vence: null, texto: '', ...datos };
  E.tareas.push(t);
  guardar();
  enviar('tarea', { tarea: t });
  return id;
}
export function marcarTarea(id, clave, hecha) {
  const t = tarea(id); if (!t) return t;
  if (hecha) t.hechas[clave] = new Date().toISOString(); else delete t.hechas[clave];
  guardar();
  enviar('tareaMarcar', { id, clave, hecha: !!hecha, el: t.hechas[clave] || null });
  return t;
}
export function recordarTarea(id) { const t = tarea(id); if (t) { t.recordada = new Date().toISOString(); guardar(); enviar('tareaRecordar', { id, el: t.recordada }); } return t; }

// Recordar un mensaje que mandaste a varias familias (mismo lote): queda la fecha en cada conversación
export function recordarMensaje(lote) {
  const el = new Date().toISOString();
  const cs = E.consultas.filter(c => (c.lote || c.id) === lote);
  cs.forEach(c => { c.recordada = el; });
  guardar();
  enviar('consultaRecordar', { ids: cs.map(c => c.id), el });
}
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
export function retirosPara(u) {
  const hoy = isoDia(new Date());
  // En la Bandeja: de hoy en adelante, o lo que todavía nadie marcó hecho
  return E.retiros.filter(r => (r.dia >= hoy || !r.visto) && (esMio(r, u) || tocaRetiro(r, u)));
}
// Todas las ausencias (también las pasadas), de la más nueva a la más vieja
export const ausencias = () => E.retiros.filter(r => r.clase === 'ausencia').sort((a, b) => b.dia.localeCompare(a.dia) || b.creada.localeCompare(a.creada));
export const retiro = id => E.retiros.find(r => r.id === id);
export function nuevoRetiro(datos) {
  const id = 'r' + Date.now().toString(36) + (SEQ++).toString(36);
  const r = { id, creada: new Date().toISOString(), visto: null, ...datos };
  if (!cabe(r)) return null;
  E.retiros.push(r);
  guardar();
  enviar('retiro', { retiro: r });
  return id;
}
export function verRetiro(id, quien) { const r = retiro(id); if (r && !r.visto) { r.visto = { el: new Date().toISOString(), quien }; guardar(); enviar('retiroVisto', { id, el: r.visto.el, quien }); } return r; }

// ---------- Boletines ----------
// Dirección los pide; cada docente carga solo su área (escala y texto) y la marca Hecha cuando no falta nadie.
export const boletines = () => E.boletines || (E.boletines = []);
export const boletin = id => boletines().find(b => b.id === id);
export const alumnos = g => alumnosDeGrupo(E.familias, g);
export const nota = (b, g, area, k) => b.notas[`${g}|${area}|${k}`] || {};
export const faltanNotas = (b, g, area) => alumnos(g).filter(a => { const n = nota(b, g, area, a.k); return !n.e || !(n.t || '').trim(); });
export const areaHecha = (b, g, area) => !!b.hechos[`${g}|${area}`];
// Las partes que carga una persona: curso y área donde figura su nombre
export const partesDe = (b, nombre) => b.grupos.flatMap(g => Object.entries(AREAS_GRUPO[g] || {}).filter(([, n]) => n === nombre).map(([area]) => ({ g, area })));
export const grupoCompleto = (b, g) => Object.keys(AREAS_GRUPO[g] || {}).every(area => areaHecha(b, g, area));
export function nuevoBoletin(datos) {
  const id = 'b' + Date.now().toString(36) + (SEQ++).toString(36);
  const b = { id, creada: new Date().toISOString(), notas: {}, hechos: {}, recordados: {}, entregados: {}, ...datos };
  boletines().push(b); guardar(); enviar('boletin', { boletin: b });
  return id;
}
export function ponerNota(id, g, area, k, campo, valor) {
  const b = boletin(id); if (!b || areaHecha(b, g, area)) return;
  const n = b.notas[`${g}|${area}|${k}`] = { ...nota(b, g, area, k), [campo]: valor };
  guardar(); enviar('boletinNota', { id, g, area, k, nota: n });
}
export function areaLista(id, g, area) {
  const b = boletin(id); if (!b || faltanNotas(b, g, area).length) return false;
  b.hechos[`${g}|${area}`] = new Date().toISOString(); guardar(); enviar('boletinHecho', { id, g, area });
  return true;
}
export function reabrirArea(id, g, area) { const b = boletin(id); if (b && !b.entregados[g]) { delete b.hechos[`${g}|${area}`]; if (b.okGrupo) delete b.okGrupo[g]; guardar(); enviar('boletinReabrir', { id, g, area }); } }
export function recordarBoletin(id, claves) { const b = boletin(id); if (!b) return; const el = new Date().toISOString(); claves.forEach(c => { b.recordados[c] = el; }); guardar(); enviar('boletinRecordar', { id, claves, el }); }
// Paso 2: la docente del grupo ve el boletín completo y lo aprueba. Recién ahí Dirección puede aprobar y enviar.
export const okGrupo = (b, g) => (b.okGrupo || {})[g] || null;
export function aprobarGrupo(id, g, quien) { const b = boletin(id); if (!b || !grupoCompleto(b, g) || b.entregados[g]) return false; (b.okGrupo = b.okGrupo || {})[g] = { el: new Date().toISOString(), quien }; guardar(); enviar('boletinOkGrupo', { id, g, quien }); return true; }
export function marcarEntregado(id, g, avisoId) { const b = boletin(id); if (b) { b.entregados[g] = { el: new Date().toISOString(), avisoId }; guardar(); enviar('boletinEntregado', { id, g, avisoId, el: b.entregados[g].el }); } }

// ---------- Nuevo año escolar ----------
// El año lectivo: en noviembre y diciembre ya se prepara el que viene
const anioInicial = () => { const d = new Date(); return d.getMonth() >= 10 ? d.getFullYear() + 1 : d.getFullYear(); };
export const anio = () => E.anio || (E.anio = anioInicial());
// Quién tiene cada grupo y cada materia: lo de fábrica más lo que Gestión cambió (E.asig)
const ORIG = { docentes: Object.fromEntries(GRUPOS.map(g => [g.id, g.docente])), areas: JSON.parse(JSON.stringify(AREAS_GRUPO)),
  usuarios: Object.fromEntries(USUARIOS.map(u => [u.id, { grupos: u.grupos.slice(), cargo: u.cargo }])) };
export const equipoOriginal = () => ORIG;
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
function sembrarContactos(lista = [...E.familias, ...(E.exFamilias || [])]) {
  let x = 97;
  const r = () => { x = (x * 16807) % 2147483647; return x / 2147483647; };
  const cid = () => 'c' + Math.floor(r() * 1e9).toString(36);
  for (const f of lista) {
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
  aplicarEquipo(); guardar(); enviar('alta', { familia: { id: f.id, nombre: f.nombre }, alumno: { nombre: nombre.trim(), grupo }, contacto: hermano ? null : f.contactos[0] });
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

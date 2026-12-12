// Estado de la demo: se siembra una vez y se guarda en el navegador (localStorage).
import { isoDia, construirFamilias, avisosIniciales, lecturasIniciales, pagosIniciales, consultasIniciales, USUARIOS, alcanzaFamilia, gruposDeAlcance } from './datos.js';

const CLAVE = 'enterado.demo.v1';
const CLAVE_SESION = 'enterado.sesion';
let E = null;

export function cargar() {
  try { E = JSON.parse(localStorage.getItem(CLAVE)); } catch (e) { E = null; }
  // La demo usa fechas relativas a hoy: se vuelve a sembrar cada día.
  if (!E || E.version !== 5 || E.dia !== isoDia(new Date())) sembrar();
  if (!E.rachas) { E.rachas = {}; guardar(); }
  return E;
}
export function sembrar() {
  const familias = construirFamilias();
  const avisos = avisosIniciales();
  const { pagos, proximoRecibo } = pagosIniciales(familias);
  E = { version: 5, dia: isoDia(new Date()), familias, avisos, lecturas: lecturasIniciales(avisos, familias), pagos, proximoRecibo, recordatorios: {}, consultas: consultasIniciales(familias), rachas: {} };
  guardar();
}
export function guardar() { try { localStorage.setItem(CLAVE, JSON.stringify(E)); } catch (e) { /* modo privado */ } }
export function reiniciar() { localStorage.removeItem(CLAVE); localStorage.removeItem(CLAVE_BIENVENIDA); sembrar(); }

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
export const familia = id => E.familias.find(f => f.id === id);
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
  if (!r) { E.lecturas[avisoId][famId] = { leido: new Date().toISOString() }; guardar(); return true; }
  return false;
}
export function responder(avisoId, famId, resp) {
  E.lecturas[avisoId] = E.lecturas[avisoId] || {};
  const r = E.lecturas[avisoId][famId] || { leido: new Date().toISOString() };
  if (resp == null) delete r.resp; else { r.resp = resp; r.respEl = new Date().toISOString(); }
  E.lecturas[avisoId][famId] = r;
  guardar();
}

// Familias destinatarias de un aviso, opcionalmente limitado a ciertos grupos
export function destinatarios(a, grupos = null) {
  const gs = gruposDeAlcance(a.alcance).filter(g => !grupos || grupos.includes(g));
  return E.familias.filter(f => f.alumnos.some(al => gs.includes(al.grupo)));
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

export function publicar(datos) {
  const id = 'a' + Date.now().toString(36);
  E.avisos.push({ id, fecha: new Date().toISOString(), ...datos });
  E.lecturas[id] = {};
  guardar();
  return id;
}

export function recordar(avisoId, n) {
  E.recordatorios[avisoId] = { el: new Date().toISOString(), n };
  guardar();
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
  return p;
}
export function recordarPago(mes, n) { E.recordatorios['pago-' + mes] = { el: new Date().toISOString(), n }; guardar(); }

// ---------- Consultas y mensajes: un ida y vuelta con asunto que solo cierra el personal ----------
export const consulta = id => E.consultas.find(c => c.id === id);
// El hilo en orden: el primer mensaje, las respuestas de cada lado y, si lo hubo, el "enterado" de la familia
export function hilo(c) {
  const l = [{ de: c.de, texto: c.texto, el: c.el }, ...(c.respuestas || [])];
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
  else if (u.rol === 'docente') l = E.consultas.filter(c => c.destino === 'docente' && u.grupos.includes(c.grupo));
  else if (u.rol === 'direccion') l = E.consultas.filter(c => c.destino === 'direccion');
  else if (u.rol === 'admin') l = E.consultas.filter(c => c.destino === 'administracion');
  else l = [];
  return l.sort((a, b) => new Date(movida(b)) - new Date(movida(a)));
}
export function nuevaConsulta(datos) {
  const id = 'c' + Date.now().toString(36);
  E.consultas.push({ id, el: new Date().toISOString(), respuestas: [], enterado: false, cerrada: null, visto: { [datos.de]: new Date().toISOString() }, avisoId: null, ...datos });
  guardar();
  return id;
}
// lado: 'familia' | 'personal'. El personal puede responder y cerrar en el mismo paso.
export function responderConsulta(id, texto, lado, cerrar = false) {
  const c = consulta(id);
  if (!c || resuelta(c)) return c;
  const el = new Date().toISOString();
  (c.respuestas = c.respuestas || []).push({ de: lado, texto, el });
  (c.visto = c.visto || {})[lado] = el;
  if (cerrar && lado === 'personal') c.cerrada = { el };
  guardar();
  return c;
}
export function enteradoConsulta(id) { const c = consulta(id); if (c && !resuelta(c) && !c.enterado) { c.enterado = new Date().toISOString(); (c.visto = c.visto || {}).familia = c.enterado; guardar(); } return c; }
export function cerrarConsulta(id) { const c = consulta(id); if (c && !resuelta(c)) { c.cerrada = { el: new Date().toISOString() }; (c.visto = c.visto || {}).personal = c.cerrada.el; guardar(); } return c; }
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
  return true;
}

// Estado de la demo: se siembra una vez y se guarda en el navegador (localStorage).
import { isoDia, construirFamilias, avisosIniciales, lecturasIniciales, pagosIniciales, USUARIOS, alcanzaFamilia, gruposDeAlcance } from './datos.js';

const CLAVE = 'enterado.demo.v1';
const CLAVE_SESION = 'enterado.sesion';
let E = null;

export function cargar() {
  try { E = JSON.parse(localStorage.getItem(CLAVE)); } catch (e) { E = null; }
  // La demo usa fechas relativas a hoy: se vuelve a sembrar cada día.
  if (!E || E.version !== 2 || E.dia !== isoDia(new Date())) sembrar();
  return E;
}
export function sembrar() {
  const familias = construirFamilias();
  const avisos = avisosIniciales();
  const { pagos, proximoRecibo } = pagosIniciales(familias);
  E = { version: 2, dia: isoDia(new Date()), familias, avisos, lecturas: lecturasIniciales(avisos, familias), pagos, proximoRecibo, recordatorios: {} };
  guardar();
}
export function guardar() { try { localStorage.setItem(CLAVE, JSON.stringify(E)); } catch (e) { /* modo privado */ } }
export function reiniciar() { localStorage.removeItem(CLAVE); localStorage.removeItem(CLAVE_BIENVENIDA); sembrar(); }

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

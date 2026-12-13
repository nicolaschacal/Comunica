// Notificaciones push de avisos (Web Push). Como en HUMAIA: una suscripción por aparato, el permiso se pide
// en un momento natural (al terminar de entrar) y se puede apagar en Ajustes; al apagarlo se borra en el servidor.
// En iPhone solo funciona con la app agregada a la pantalla de inicio (iOS 16.4 o más nuevo).
import { ajuste } from './ajustes.js';

const CLAVE = 'enterado.push';
export const soportado = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const esIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const instalada = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
export const permiso = () => (soportado() ? Notification.permission : 'unsupported');

let registro = null;
export function registrar() {
  if (!('serviceWorker' in navigator)) return Promise.resolve(null);
  if (!registro) registro = navigator.serviceWorker.register('/sw.js').catch(e => { console.warn('sw', e); return null; });
  return registro;
}

const b64aBytes = b64 => { const s = (b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'); const r = atob(s); return Uint8Array.from(r, c => c.charCodeAt(0)); };
let clave = null;
async function clavePublica() {
  if (!clave) { const r = await fetch('/api/push'); if (!r.ok) throw new Error('push ' + r.status); clave = (await r.json()).clave; }
  return clave;
}

// Deja este aparato suscripto a los avisos del perfil (si hay permiso y el ajuste está prendido).
export async function activarPush(perfil) {
  if (!soportado() || Notification.permission !== 'granted' || !ajuste('avisos')) return false;
  try {
    const reg = await registrar(); if (!reg) return false;
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64aBytes(await clavePublica()) });
    // Qué quiere recibir este teléfono (lo elige en la campanita); si cambia, se vuelve a mandar
    const prefs = { avisos: ajuste('rAvisos'), tareas: ajuste('rTareas'), mensajes: ajuste('rMensajes'), urgSonido: ajuste('urgSonido') };
    const firma = sub.endpoint + '|' + perfil + '|' + JSON.stringify(prefs);
    if (localStorage.getItem(CLAVE) === firma) return true;
    const zona = Intl.DateTimeFormat().resolvedOptions().timeZone || null;
    const r = await fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ suscripcion: sub.toJSON(), perfil, zona, prefs }) });
    if (r.ok) localStorage.setItem(CLAVE, firma);
    return r.ok;
  } catch (e) { console.warn('push', e); return false; }
}

// Pide el permiso del sistema (tiene que llamarse directo desde un toque) y suscribe.
export function pedirPermiso(perfil) {
  if (!soportado() || Notification.permission !== 'default') return Promise.resolve(permiso());
  return Notification.requestPermission().then(p => { if (p === 'granted') activarPush(perfil); return p; }).catch(() => 'default');
}

// Apaga los avisos en este aparato: se borra la suscripción acá y en el servidor.
export async function desactivarPush() {
  localStorage.removeItem(CLAVE);
  try {
    const reg = await registrar(); if (!reg) return;
    const sub = await reg.pushManager.getSubscription(); if (!sub) return;
    await fetch('/api/push', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
    await sub.unsubscribe();
  } catch (e) { /* nada */ }
}

// Al salir del perfil: este aparato deja de recibir sus avisos (la suscripción del navegador queda para el próximo).
export async function soltarPush() {
  if (!localStorage.getItem(CLAVE)) return;
  localStorage.removeItem(CLAVE);
  try {
    const reg = await registrar(); const sub = reg && await reg.pushManager.getSubscription();
    if (sub) await fetch('/api/push', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) });
  } catch (e) { /* nada */ }
}

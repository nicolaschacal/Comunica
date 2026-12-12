// Efectos de sonido: foley real, seco, corto y discreto (audio-datos.js).
// - El navegador exige crear/reanudar el AudioContext dentro de un gesto: iniciarSonido() escucha el primero.
// - Cadena: efectos → compresor suave → limitador → salida. Respeta el ajuste "Sonidos".
// Uso: sonar('boton') · sonar('sello') · sonar('paso', k)
import { ajuste } from './ajustes.js';
import { EFECTOS } from './audio-datos.js';

let ctx = null, bus = null, listo = false, cargando = null;
const buffers = {};

function crearContexto() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC({ latencyHint: 'interactive' });
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 3; comp.attack.value = 0.004; comp.release.value = 0.18;
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.06;
    const maestro = ctx.createGain(); maestro.gain.value = 0.95;
    comp.connect(lim); lim.connect(maestro); maestro.connect(ctx.destination);
    bus = ctx.createGain(); bus.gain.value = 0.9; bus.connect(comp);
  } catch (e) { ctx = null; }
  return ctx;
}
const aBytes = b64 => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };
const decodificar = ab => new Promise((ok, mal) => { const p = ctx.decodeAudioData(ab, ok, mal); if (p && p.then) p.then(ok, mal); });
// El MP3 trae relleno al principio: se salta hasta el primer sonido audible.
function silencioInicial(b) {
  const d = b.getChannelData(0);
  let pico = 0; for (let i = 0; i < d.length; i++) pico = Math.max(pico, Math.abs(d[i]));
  const u = pico * 0.02;
  let i = 0; while (i < d.length && Math.abs(d[i]) < u) i++;
  return Math.max(0, i - Math.round(b.sampleRate * 0.002)) / b.sampleRate;
}
function cargarEfectos() {
  if (cargando) return cargando;
  cargando = Promise.all(Object.entries(EFECTOS).map(([n, b64]) =>
    decodificar(aBytes(b64)).then(b => { buffers[n] = { b, o: silencioInicial(b) }; }).catch(() => {})));
  return cargando;
}
function desbloquear() {
  const c = crearContexto();
  if (!c) return;
  if (c.state !== 'running') c.resume().catch(() => {});
  try { const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0); } catch (e) { /* nada */ }
  if (!listo) { listo = true; cargarEfectos(); }
}
export function iniciarSonido() {
  const uno = () => { if (!ctx || ctx.state !== 'running') desbloquear(); };
  ['pointerdown', 'touchend', 'keydown'].forEach(t => document.addEventListener(t, uno, true));
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {}); else if (listo) ctx.resume().catch(() => {});
  });
}

const activos = {};
function reproducir(nombre, { vel = 1, vol = 1 } = {}) {
  const e = buffers[nombre];
  if (!e) return;
  if ((activos[nombre] || 0) >= 4) return;
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = e.b; s.playbackRate.value = vel; g.gain.value = vol;
  s.connect(g); g.connect(bus);
  activos[nombre] = (activos[nombre] || 0) + 1;
  s.onended = () => { activos[nombre]--; try { g.disconnect(); } catch (er) { /* nada */ } };
  s.start(0, e.o);
}
const humano = (r = 0.015) => 1 + (Math.random() - 0.5) * 2 * r;
const NOMBRES = {
  interruptor: on => 'interruptor' + (on ? 1 : 0),
  paso: k => 'paso' + (Math.abs(k | 0) % 5)
};
const HUMANOS = new Set(['tap', 'boton', 'fija', 'pestana', 'error', 'marca', 'sello']);

export function sonar(nombre, arg) {
  if (!ajuste('sonidos') || !ctx || !listo || ctx.state !== 'running') return;
  try {
    if (nombre === 'pagina') { reproducir('hojaAbre', { vel: 1.12 * humano(0.03), vol: 0.32 }); return; }
    const real = NOMBRES[nombre] ? NOMBRES[nombre](arg) : nombre;
    reproducir(real, { vel: HUMANOS.has(nombre) ? humano() : 1 });
  } catch (e) { /* un sonido nunca rompe la app */ }
}

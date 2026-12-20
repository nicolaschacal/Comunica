// Ajustes del usuario (hoja del engranaje): sonidos, vibración y notificaciones. Se guardan en el navegador.
const CLAVE = 'enterado.ajustes';
const PREDETERMINADOS = { sonidos: true, vibracion: true, avisos: true, pushDemo: false, urgSonido: true, rAvisos: true, rTareas: true, rMensajes: true, resumen: false, tema: 'claro' };
let estado = { ...PREDETERMINADOS };
try { const c = localStorage.getItem(CLAVE); if (c) estado = Object.assign({ ...PREDETERMINADOS }, JSON.parse(c)); } catch (e) { /* sin almacenamiento */ }

export const ajuste = clave => !!estado[clave];
// Pantalla: claro (de fábrica), oscuro o automático (sigue al teléfono).
const oscuroSistema = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
export const tema = () => (['claro', 'oscuro', 'auto'].includes(estado.tema) ? estado.tema : 'claro');
export function aplicarTema() {
  const t = tema();
  const osc = t === 'oscuro' || (t === 'auto' && !!oscuroSistema && oscuroSistema.matches);
  document.documentElement.dataset.tema = osc ? 'oscuro' : 'claro';
  const m = document.querySelector('meta[name="theme-color"]');
  // Con una hoja abierta, la franja de la hora se oscurece igual que el velo de la hoja
  const hoja = document.documentElement.classList.contains('hoja-abierta');
  // Mientras se ve el splash, la barra del sistema va en el azul de Urpi
  const sp = document.getElementById('splash');
  const splash = !!sp && !sp.classList.contains('fuera');
  if (m) m.content = splash ? '#0082FF' : hoja ? (osc ? '#060910' : '#9A9BA9') : (osc ? '#0D1424' : '#FFFFFF');
  // La barra de estado (hora, batería) toma el mismo fondo que la app, en claro y en oscuro
  document.documentElement.style.colorScheme = osc ? 'dark' : 'light';
}
export function cambiarTema(t) {
  estado.tema = t;
  try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch (e) { /* nada */ }
  aplicarTema();
}
if (oscuroSistema && oscuroSistema.addEventListener) oscuroSistema.addEventListener('change', () => { if (tema() === 'auto') aplicarTema(); });
window.urpiTema = aplicarTema; // el splash la llama al irse
aplicarTema();

export function cambiarAjuste(clave, valor) {
  estado[clave] = !!valor;
  try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch (e) { /* nada */ }
  return estado[clave];
}

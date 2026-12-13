// Ajustes del usuario (hoja del engranaje): sonidos, vibración y notificaciones. Se guardan en el navegador.
const CLAVE = 'enterado.ajustes';
const PREDETERMINADOS = { sonidos: true, vibracion: true, avisos: true, pushDemo: false, urgSonido: true, rAvisos: true, rTareas: true, rMensajes: true, resumen: false };
let estado = { ...PREDETERMINADOS };
try { const c = localStorage.getItem(CLAVE); if (c) estado = Object.assign({ ...PREDETERMINADOS }, JSON.parse(c)); } catch (e) { /* sin almacenamiento */ }

export const ajuste = clave => !!estado[clave];
export function cambiarAjuste(clave, valor) {
  estado[clave] = !!valor;
  try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch (e) { /* nada */ }
  return estado[clave];
}

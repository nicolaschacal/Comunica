// Vibración corta al tocar (navigator.vibrate; iOS Safari la ignora). Respeta el ajuste "Vibración".
import { ajuste } from './ajustes.js';
const PATRONES = { tap: 8, medio: 14, exito: [12, 40, 12], error: [30, 30, 30], sello: [6, 30, 18] };
export function vibrar(tipo = 'tap') {
  if (!ajuste('vibracion')) return;
  try {
    if (typeof navigator.vibrate !== 'function') return;
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    navigator.vibrate(PATRONES[tipo] || PATRONES.tap);
  } catch (e) { /* nada */ }
}

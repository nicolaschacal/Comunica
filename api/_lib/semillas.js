// Lo que el sitio trae de fábrica para salas, reservas y avisos prearmados (igual que la maqueta).
// No se guarda en la base hasta que Gestión lo cambia: así nunca hace falta resembrar.
export const SALAS_INICIALES = [['sa-info', 'Sala de Informática'], ['sa-actos', 'Salón de actos'], ['sa-gim', 'Gimnasio'], ['sa-bib', 'Biblioteca'], ['sa-reu', 'Sala de reuniones']].map(([id, nombre]) => ({ id, nombre }));

// Informática tiene sus clases fijas: miércoles de 8 a 12 y viernes de 12 a 17 (del mes pasado a tres meses adelante)
const iso = d => d.toISOString().slice(0, 10);
export function reservasFijas(fuera = []) {
  const h = new Date(), l = [];
  const ini = new Date(Date.UTC(h.getUTCFullYear(), h.getUTCMonth() - 1, 1)), fin = new Date(Date.UTC(h.getUTCFullYear(), h.getUTCMonth() + 4, 1));
  for (let d = ini; d < fin; d = new Date(d.getTime() + 864e5)) {
    const w = d.getUTCDay();
    if (w === 3) l.push({ dia: iso(d), desde: '08:00', hasta: '12:00' });
    if (w === 5) l.push({ dia: iso(d), desde: '12:00', hasta: '17:00' });
  }
  return l.map(x => ({ id: 'rs-info-' + x.dia, sala: 'sa-info', ...x, titulo: 'Clases de Informática', texto: '', autorId: null, para: [], fecha: null }))
    .filter(r => !fuera.includes(r.id));
}
export const esFija = idR => /^rs-info-\d{4}-\d{2}-\d{2}$/.test(idR);

const ASUETO = { id: 'av-asueto', tipo: 'aviso', nombre: 'Asueto', texto: 'El … no hay clases por asueto.', accion: 'enterado', para: null };
const ACOMP = { id: 'av-acomp', tipo: 'aviso', nombre: 'Reuniones de acompañamiento', texto: 'Las reuniones de acompañamiento son de 15 minutos. Elijan una hora de las disponibles en este aviso.', accion: 'agendar', turnoMin: '15', para: { alc: { tipo: 'todos' }, familias: [], equipo: [], sinFam: false } };
export const AVISOS_EJEMPLO = [
  { id: 'av-falta', tipo: 'aviso', nombre: 'Falta docente', texto: 'Hoy la docente no viene. El grupo queda a cargo de …', accion: 'enterado', para: null },
  ASUETO,
  ACOMP
];
// Las prearmadas guardadas más los ejemplos que Gestión no editó ni borró
export function conEjemplos(guardadas = [], fuera = []) {
  const ya = new Set(guardadas.map(x => x.id));
  return [...guardadas, ...AVISOS_EJEMPLO.filter(x => !ya.has(x.id) && !fuera.includes(x.id)).map(x => JSON.parse(JSON.stringify(x)))];
}
// Las reservas: las que se hicieron en la app más el horario fijo de Informática (si la sala sigue)
export function todasLasReservas(mt) {
  const salas = Array.isArray(mt.salas) ? mt.salas : SALAS_INICIALES;
  const hechas = Array.isArray(mt.reservas) ? mt.reservas : [];
  const fijas = salas.some(s => s.id === 'sa-info') ? reservasFijas(Array.isArray(mt.reservasFuera) ? mt.reservasFuera : []) : [];
  const ids = new Set(hechas.map(r => r.id));
  return [...fijas.filter(r => !ids.has(r.id)), ...hechas].filter(r => salas.some(s => s.id === r.sala));
}

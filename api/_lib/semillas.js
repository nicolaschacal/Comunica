// Lo que el sitio trae de fábrica para salas, reservas y avisos prearmados (igual que la maqueta).
// No se guarda en la base hasta que Gestión lo cambia: así nunca hace falta resembrar.
export const SALAS_INICIALES = [['sa-info', 'Sala de Informática'], ['sa-actos', 'Salón de actos'], ['sa-gim', 'Gimnasio'], ['sa-bib', 'Biblioteca'], ['sa-reu', 'Sala de reuniones']].map(([id, nombre]) => ({ id, nombre }));

// Cada sala: de qué hora a qué hora se reserva y en bloques de cuántos minutos (8 a 18, de 30 en 30 si no se cambió)
// y su horario fijo semanal. Informática trae sus clases: miércoles de 8 a 12 y viernes de 12 a 17.
export const FIJOS_INFO = [{ id: 'fj1', dia: 3, desde: '08:00', hasta: '12:00', titulo: 'Clases de Informática' }, { id: 'fj2', dia: 5, desde: '12:00', hasta: '17:00', titulo: 'Clases de Informática' }];
export const conHorario = x => ({ abre: '08:00', cierra: '18:00', bloque: 30, ...x, fijos: Array.isArray(x.fijos) ? x.fijos : (x.id === 'sa-info' ? FIJOS_INFO.map(f => ({ ...f })) : []) });
export const salasDe = mt => (Array.isArray(mt.salas) ? mt.salas : SALAS_INICIALES).map(conHorario);
// El horario fijo que pisa ese día de la sala (los fijos no se guardan como reservas: cada teléfono los arma de la sala)
export function fijoQueChoca(s, dia, desde, hasta) {
  const w = new Date(dia + 'T12:00:00Z').getUTCDay();
  return s.fijos.find(f => f.dia === w && desde < f.hasta && f.desde < hasta) || null;
}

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
// Las reservas que se hicieron en la app, de las salas que siguen
export function todasLasReservas(mt) {
  const salas = salasDe(mt);
  const hechas = Array.isArray(mt.reservas) ? mt.reservas : [];
  return hechas.filter(r => salas.some(s => s.id === r.sala));
}

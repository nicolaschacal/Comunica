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
// Avisos prearmados sacados de lo que un colegio manda en el año (genéricos: quien lo manda completa los …)
const SIN_FECHA = { fecha: 'no', lugar: 'no', turnos: false, adjuntos: true, motivo: null };
const CON_DIA = { fecha: 'obligatoria', lugar: 'no', turnos: false, adjuntos: true, motivo: null };
const CON_LUGAR = { fecha: 'obligatoria', lugar: 'libre', turnos: false, adjuntos: true, motivo: null };
const A_TODOS = { alc: { tipo: 'todos' }, familias: [], equipo: [], sinFam: false };
const AVISOS_COLEGIO = [
  { id: 'av-menu', nombre: 'Menú de la semana', texto: 'Compartimos el menú de la semana del … al …. Lo tienen en el adjunto.', accion: 'enterado', para: A_TODOS, receta: SIN_FECHA },
  { id: 'av-suspension', nombre: 'Suspensión de actividad', texto: 'El … no se realiza … por …. Retomamos el ….', accion: 'enterado', para: null, receta: CON_DIA },
  { id: 'av-paro', nombre: 'Paro', texto: 'Por el paro del …, el colegio funciona así: …. Les pedimos que lo tengan en cuenta para organizarse.', accion: 'enterado', para: A_TODOS, receta: CON_DIA },
  { id: 'av-licencia', nombre: 'Licencia o suplencia docente', texto: 'Les informamos que … no estará desde el … hasta el …. En ese tiempo el grupo queda a cargo de ….', accion: 'enterado', para: null, receta: SIN_FECHA },
  { id: 'av-cambio', nombre: 'Cambio de fecha', texto: '… que estaba previsto para el … pasa al …. El resto se mantiene igual.', accion: 'enterado', para: null, receta: CON_DIA },
  { id: 'av-recordatorio', nombre: 'Recordatorio', texto: 'Les recordamos que el … ….', accion: 'enterado', para: null, receta: CON_DIA },
  { id: 'av-imprevisto', nombre: 'Imprevisto en el edificio', texto: 'Por …, el … el colegio …. Les avisamos apenas se normalice.', accion: 'enterado', para: A_TODOS, receta: CON_DIA },
  { id: 'av-calendario', nombre: 'Calendario y horarios del año', texto: 'Compartimos el calendario y los horarios de … para este año. Los tienen en el adjunto.', accion: 'enterado', para: null, receta: SIN_FECHA },
  { id: 'av-comienzo', nombre: 'Comienzo de actividad', texto: 'El … comienza …. Los alumnos necesitan traer ….', accion: 'enterado', para: null, receta: CON_DIA },
  { id: 'av-reunion-grupo', nombre: 'Reunión con familias del grupo', texto: 'Los invitamos a una reunión presencial con las familias de …. Vamos a hablar de …. Confirmen si pueden venir.', accion: 'confirmar', para: null, receta: CON_LUGAR },
  { id: 'av-pasaje', nombre: 'Reunión por pasaje de nivel', texto: 'Los invitamos a una reunión informativa sobre el pasaje de … a …: cómo es el año que viene, horarios y qué necesitan. Confirmen si pueden venir.', accion: 'confirmar', para: null, receta: CON_LUGAR },
  { id: 'av-salida', nombre: 'Salida didáctica', texto: 'El … el grupo sale a …. Salimos a las … y volvemos a las …. Necesitan traer …. Para que pueda ir, necesitamos su autorización.', accion: 'autorizar', para: null, receta: CON_LUGAR },
  { id: 'av-paseo', nombre: 'Paseo de fin de año', texto: 'El … es el paseo de fin de año de … a …. Salimos a las … y volvemos a las …. Costo: …. Necesitan traer …. Para que pueda ir, necesitamos su autorización.', accion: 'autorizar', para: null, receta: CON_LUGAR },
  { id: 'av-acto', nombre: 'Acto', texto: 'Los invitamos al acto por … el … a las …. Los alumnos vienen con ….', accion: 'enterado', para: null, receta: CON_LUGAR },
  { id: 'av-vestuario', nombre: 'Vestuario o materiales', texto: 'Para … los alumnos necesitan …. Les pedimos que lo manden a más tardar el ….', accion: 'enterado', para: null, receta: CON_DIA },
  { id: 'av-especial', nombre: 'Actividad especial', texto: 'Por …, el … hacemos …. Los alumnos pueden venir con ….', accion: 'enterado', para: null, receta: CON_DIA },
  { id: 'av-taller', nombre: 'Taller con familias', texto: 'Los invitamos a participar de un taller con las familias de … el … a las …. Confirmen si pueden venir.', accion: 'confirmar', para: null, receta: CON_LUGAR },
  { id: 'av-muestra', nombre: 'Muestra de fin de año', texto: 'Los invitamos a la muestra de … el … a las …, donde los alumnos comparten lo que trabajaron en el año.', accion: 'confirmar', para: null, receta: CON_LUGAR },
  { id: 'av-fotos', nombre: 'Fotos de fin de año', texto: 'El … se toman las fotos individuales y grupales de fin de año. Les pedimos que los alumnos vengan con ….', accion: 'enterado', para: null, receta: CON_DIA },
  { id: 'av-inscripcion', nombre: 'Inscripción a actividad', texto: 'Están abiertas las inscripciones para … hasta el …. Costo: …. Confirmen si quieren anotarse.', accion: 'confirmar', para: null, receta: CON_DIA },
  { id: 'av-fin-cursos', nombre: 'Último día de clase y fin de cursos', texto: 'El … es el último día de clase. El acto de fin de cursos es el … a las … en ….', accion: 'enterado', para: null, receta: CON_LUGAR }
].map(x => ({ tipo: 'aviso', ...x }));
// Tareas prearmadas que se repiten en el año (se entregan como Hecho; quién la hace lo elige quien la pide)
const TAREAS_COLEGIO = [
  { id: 'tp-autorizacion', nombre: 'Autorización firmada', texto: 'Mandar firmada la autorización para ….', equipo: [], familias: [], plazo: 5 },
  { id: 'tp-menu', nombre: 'Menú de la semana', texto: 'Armar el menú de la semana próxima y dejarlo listo para mandar a las familias.', equipo: [], familias: [], plazo: 3 },
  { id: 'tp-acto', nombre: 'Preparar acto', texto: 'Preparar la parte de … para el acto: presentación, ensayo y vestuario.', equipo: [], familias: [], plazo: 10 },
  { id: 'tp-paseo', nombre: 'Organizar paseo o salida', texto: 'Coordinar transporte, costo, horarios y autorizaciones de la salida a ….', equipo: [], familias: [], plazo: 15 },
  { id: 'tp-muestra', nombre: 'Preparar muestra', texto: 'Preparar lo que el grupo va a mostrar en la muestra de ….', equipo: [], familias: [], plazo: 10 },
  { id: 'tp-calendario', nombre: 'Calendario y horarios', texto: 'Armar el calendario y los horarios de … para mandar a las familias.', equipo: [], familias: [], plazo: 10 }
];
export const AVISOS_EJEMPLO = [
  { id: 'av-falta', tipo: 'aviso', nombre: 'Falta docente', texto: 'Hoy la docente no viene. El grupo queda a cargo de …', accion: 'enterado', para: null },
  ASUETO,
  ACOMP,
  ...AVISOS_COLEGIO,
  ...TAREAS_COLEGIO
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

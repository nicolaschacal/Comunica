import { pdfSimple } from './pdf.js';

// Datos de prueba: una institución genérica con niveles, grupos, familias, avisos y cuotas.
// Todo es simulado y vive en el navegador (localStorage). Las fechas se arman alrededor de hoy
// para que la demo siempre se vea al día.

export const INSTITUCION = { nombre: 'Colegio Demo', corto: 'Demo' };

export const NIVELES = [
  { id: 'ini', nombre: 'Inicial' },
  { id: 'pri', nombre: 'Primaria' }
];

export const GRUPOS = [
  { id: 's1', nombre: 'Inicial 1', nivel: 'ini', docente: 'Camila Ferreira' },
  { id: 's2', nombre: 'Inicial 2', nivel: 'ini', docente: 'Daniela Pintos' },
  { id: 's3', nombre: 'Inicial 3', nivel: 'ini', docente: 'Verónica Luna' },
  { id: 's4', nombre: 'Inicial 4', nivel: 'ini', docente: 'Valeria Ortiz' },
  { id: 's5', nombre: 'Inicial 5', nivel: 'ini', docente: 'Paula Giménez' },
  { id: '1a', nombre: '1° A', nivel: 'pri', docente: 'Marcela Díaz' },
  { id: '2a', nombre: '2° A', nivel: 'pri', docente: 'Florencia Rey' },
  { id: '3a', nombre: '3° A', nivel: 'pri', docente: 'Laura Méndez' },
  { id: '4a', nombre: '4° A', nivel: 'pri', docente: 'Natalia Cuello' },
  { id: '5a', nombre: '5° A', nivel: 'pri', docente: 'Ricardo Mena' },
  { id: '6a', nombre: '6° A', nivel: 'pri', docente: 'Jorge Silva' }
];

// Las secciones del personal. Cada tipo de pedido llega solo a la sección que Gestión eligió; nadie elige a quién va.
export const SECCIONES = { direccion: 'Dirección', secretaria: 'Secretaría', comunicacion: 'Comunicación', administracion: 'Administración', compras: 'Compras', gestion: 'Gestión', recepcion: 'Recepción', servicios: 'Cocina y aseo' };
export const RUTEO_TIPOS = [
  { k: 'retiro', txt: 'Retiros y permisos' },
  { k: 'ausFam', txt: 'Ausencias de alumnos' },
  { k: 'ausPer', txt: 'Ausencias del personal' },
  { k: 'consulta', txt: 'Consultas generales' },
  { k: 'pago', txt: 'Pagos y cuotas' },
  { k: 'compra', txt: 'Solicitudes de compra' }
];
export const RUTEO_INICIAL = { retiro: ['secretaria'], ausFam: ['secretaria'], ausPer: ['secretaria', 'administracion'], consulta: ['comunicacion'], pago: ['administracion'], compra: ['compras'] };

// Los perfiles de prueba (login simulado)
export const USUARIOS = [
  { id: 'docente', rol: 'docente', area: 'docente', nombre: 'Laura Méndez', cargo: 'Maestra de 3° A', grupos: ['3a'], color: '#8B6CF6',
    desc: 'Publica en su aula y ve quién leyó y confirmó.' },
  { id: 'ciencias', rol: 'docente', area: 'docente', nombre: 'Martín Lagos', cargo: 'Ciencias en 3° A y 6° A', grupos: ['3a', '6a'], color: '#1FB59A',
    desc: 'Da Ciencias en dos grupos y elige de cuál ver lo que mandó.' },
  { id: 'direccion', rol: 'direccion', area: 'direccion', nombre: 'Andrés Rivas', cargo: 'Dirección', grupos: GRUPOS.map(g => g.id), color: '#1E2140',
    desc: 'Decide lo que hay que aprobar, como los boletines, y sigue todo.' },
  { id: 'comunicacion', rol: 'direccion', area: 'comunicacion', etiqueta: 'Comunicación', nombre: 'Valeria Costa', cargo: 'Comunicación', grupos: GRUPOS.map(g => g.id), color: '#5B8DEF',
    desc: 'Publica los avisos del colegio y responde las consultas generales.' },
  { id: 'secretaria', rol: 'direccion', area: 'secretaria', etiqueta: 'Secretaría', nombre: 'Lucía Ferrer', cargo: 'Secretaría escolar', grupos: GRUPOS.map(g => g.id), color: '#1FB59A',
    desc: 'Recibe retiros, permisos y ausencias de alumnos y del personal.' },
  { id: 'secadmin', rol: 'direccion', area: 'secretaria', etiqueta: 'Secretaría', nombre: 'Mónica Torres', cargo: 'Secretaría administrativa', grupos: GRUPOS.map(g => g.id), color: '#5B8DEF',
    desc: 'Lleva los trámites y las ausencias del personal.' },
  { id: 'admin', rol: 'admin', area: 'administracion', nombre: 'Carla Suárez', cargo: 'Responsable de administración', grupos: [], color: '#FF8A5B',
    desc: 'Registra pagos de cuotas, emite recibos y recuerda vencimientos.' },
  { id: 'contable', rol: 'admin', area: 'administracion', nombre: 'Gustavo Ríos', cargo: 'Administrativo contable', grupos: [], color: '#8B6CF6',
    desc: 'Sigue las cuotas y los recibos junto a Carla, y liquida los sueldos con las ausencias del personal.' },
  { id: 'compras', rol: 'admin', area: 'compras', etiqueta: 'Compras', nombre: 'Patricia Olivera', cargo: 'Compras', grupos: [], color: '#1FB59A',
    desc: 'Recibe las solicitudes de compra y las aprueba.' },
  { id: 'gestion', rol: 'direccion', area: 'gestion', etiqueta: 'Gestión', nombre: 'Sergio Vidal', cargo: 'Gestión', grupos: GRUPOS.map(g => g.id), color: '#8B6CF6',
    desc: 'Gestiona los perfiles y decide a qué sección llega cada tipo.' },
  { id: 'familia', rol: 'familia', nombre: 'Familia Pereira', cargo: 'Mariana y Pablo Pereira', grupos: ['3a', 's5'], color: '#1FB59A', familia: 'f-pereira',
    desc: 'Ve el calendario y los avisos de sus hijos, y confirma o autoriza.' }
];

// El resto del personal (sin perfil de prueba): aparece en Oficina, en su departamento
export function personalInicial() {
  return [
    ['pe1', 'Hugo Benítez', 'administracion', 'Auxiliar administrativo'],
    ['pe2', 'Lorena Sanz', 'recepcion', 'Recepcionista'],
    ['pe3', 'Matías Olmos', 'recepcion', 'Recepcionista'],
    ['pe4', 'Beatriz Correa', 'servicios', 'Jefa de cocina'],
    ['pe5', 'Ana Laura Vera', 'servicios', 'Cocinera'],
    ['pe6', 'Mirta Cabral', 'servicios', 'Encargada de aseo'],
    ['pe7', 'Noemí Ferraro', 'servicios', 'Auxiliar de aseo'],
    ['pe8', 'Sandra Ledesma', 'servicios', 'Auxiliar de aseo'],
    ['pe9', 'Jimena Ruiz', 'servicios', 'Auxiliar de aseo'],
    ['pe10', 'Silvia Lima', 'servicios', 'Auxiliar de aseo']
  ].map(([id, nombre, area, cargo]) => ({ id, nombre, area, cargo }));
}

const APELLIDOS = ['Acosta', 'Benítez', 'Cabrera', 'Domínguez', 'Espinosa', 'Fernández', 'García', 'Herrera', 'Ibarra', 'Juárez',
  'Lemos', 'Morales', 'Núñez', 'Olivera', 'Paz', 'Quiroga', 'Ramos', 'Sosa', 'Torres', 'Umpiérrez', 'Vega', 'Zubía', 'Aguirre', 'Bentancor',
  'Correa', 'Duarte', 'Estévez', 'Fagúndez', 'Godoy', 'Hernández', 'Iglesias', 'Larrosa', 'Machado', 'Navarro', 'Ortega', 'Pintos',
  'Rodríguez', 'Suárez', 'Techera', 'Viera', 'Alonso', 'Bruno', 'Cardozo', 'Delgado', 'Escobar', 'Falero', 'Gómez', 'Luna', 'Medina',
  'Nieves', 'Pereyra', 'Rocha', 'Salinas', 'Vidal', 'Arias', 'Barrios'];
const NOMBRES = ['Martina', 'Lucas', 'Emma', 'Mateo', 'Valentina', 'Benjamín', 'Catalina', 'Joaquín', 'Isabella', 'Thiago', 'Mía', 'Santino',
  'Julieta', 'Bautista', 'Olivia', 'Felipe', 'Renata', 'Lorenzo', 'Agustina', 'Facundo', 'Lola', 'Tomás', 'Victoria', 'Bruno', 'Clara',
  'Ignacio', 'Juana', 'Francisco', 'Zoe', 'Santiago', 'Alma', 'Nicolás', 'Paulina', 'Gael', 'Abril', 'Simón', 'Emilia', 'Luca', 'Malena',
  'Dante', 'Pilar', 'León', 'Sara', 'Ramiro', 'Ema', 'Valentín', 'Lucía', 'Máximo', 'Elena', 'Julián', 'Inés', 'Manuel', 'Josefina', 'Pedro'];

// Pseudoaleatorio con semilla: la demo es igual en todos los navegadores.
function azarSemilla(semilla) {
  let s = semilla >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const FAMILIAS_POR_GRUPO = 10;

export function construirFamilias() {
  const r = azarSemilla(7);
  const familias = [{ id: 'f-pereira', nombre: 'Familia Pereira', alumnos: [
    { nombre: 'Sofía', grupo: '3a' }, { nombre: 'Tomás', grupo: 's5' }
  ] }];
  let k = 0;
  for (const g of GRUPOS) {
    const ya = familias.filter(f => f.alumnos.some(a => a.grupo === g.id)).length;
    for (let i = ya; i < FAMILIAS_POR_GRUPO; i++) {
      const ap = APELLIDOS[k % APELLIDOS.length] + (k >= APELLIDOS.length ? ' ' + APELLIDOS[(k * 7 + 3) % APELLIDOS.length] : '');
      const nom = NOMBRES[Math.floor(r() * NOMBRES.length)];
      familias.push({ id: 'f' + (++k), nombre: 'Familia ' + ap, alumnos: [{ nombre: nom, grupo: g.id }] });
    }
  }
  return familias;
}
export const familiasNuevas = () => [];

// Fechas relativas a hoy (yyyy-mm-dd en hora local)
export function isoDia(d) {
  const z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
export function diaRel(n, base = new Date()) {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + n);
  return isoDia(d);
}
// n días hábiles desde hoy (salta sábados y domingos)
export function diaHabil(n, base = new Date()) {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  let k = 0;
  while (k < n) { d.setDate(d.getDate() + 1); if (d.getDay() !== 0 && d.getDay() !== 6) k++; }
  return isoDia(d);
}
// Ilustración de ejemplo para un aviso con imagen (envases reciclables), en los colores de la app
const IMG_RECICLABLES = 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 220"><rect width="400" height="220" fill="#F5F4F9"/>
<rect x="60" y="70" width="56" height="120" rx="16" fill="#1FB59A"/><rect x="74" y="46" width="28" height="30" rx="8" fill="#14917A"/>
<rect x="150" y="96" width="90" height="94" rx="14" fill="#FF8A5B"/><path d="M150 120h90" stroke="#E2683A" stroke-width="8"/>
<rect x="272" y="80" width="64" height="110" rx="32" fill="#8B6CF6"/><ellipse cx="304" cy="80" rx="32" ry="12" fill="#6A4BD8"/>
<rect x="40" y="190" width="320" height="10" rx="5" fill="#E7E6EE"/></svg>`);
function haceHoras(h) { return new Date(Date.now() - h * 3600e3).toISOString(); }

// Avisos de ejemplo. alcance: {tipo:'todos'} | {tipo:'nivel', id} | {tipo:'grupo', id}
// accion: null | 'confirmar' (asistencia: Asisto / No asisto) | 'autorizar' (Autorizo / No autorizo) | 'enterado'
export function avisosIniciales() {
  return [
    { id: 'a1', titulo: 'Paro de transporte: horario de salida', texto: 'Por el paro de transporte de mañana, la salida se adelanta a las 15:00 en todos los niveles. Si alguien no puede retirar a su hijo a esa hora, avisen a la secretaría.',
      autor: 'direccion', fecha: haceHoras(2), alcance: { tipo: 'todos' }, prioridad: 'urgente', accion: 'enterado', evento: null },
    { id: 'a2', titulo: 'Salida didáctica al Museo de Ciencias', texto: 'Vamos con 3° A al Museo de Ciencias. Salimos 9:00 y volvemos 12:30. Traer merienda y gorro. Necesitamos la autorización de cada familia.',
      autor: 'docente', fecha: haceHoras(20), alcance: { tipo: 'grupo', id: '3a' }, prioridad: 'info', accion: 'autorizar',
      evento: { dia: diaHabil(2), hora: '09:00', fin: '12:30', lugar: 'Museo de Ciencias' },
      adjuntos: [{ tipo: 'link', nombre: 'Qué es un museo de ciencias', url: 'https://es.wikipedia.org/wiki/Museo' }] },
    { id: 'a3', titulo: 'Reunión de padres de Primaria', texto: 'Los esperamos para conversar sobre el cierre del año y las propuestas del próximo. Confirmen asistencia para organizar el salón.',
      autor: 'direccion', fecha: haceHoras(30), alcance: { tipo: 'nivel', id: 'pri' }, prioridad: 'info', accion: 'confirmar',
      evento: { dia: diaHabil(4), hora: '18:30', fin: '19:30', lugar: 'Salón de actos' },
      adjuntos: [{ tipo: 'pdf', nombre: 'Orden del día.pdf', url: pdfSimple('Reunión de padres de Primaria', ['Orden del día', '', '1. Cierre del año: lo que trabajamos en cada grado.', '2. Calendario de diciembre y vacaciones.', '3. Propuestas para el año que viene.', '4. Preguntas de las familias.'], 'Colegio Demo · Dirección') }] },
    { id: 'a4', titulo: 'Muestra de fin de año de Inicial', texto: 'Cada sala presenta lo que trabajó durante el año. Pueden venir hasta dos familiares por niño.',
      autor: 'direccion', fecha: haceHoras(52), alcance: { tipo: 'nivel', id: 'ini' }, prioridad: 'info', accion: 'confirmar',
      evento: { dia: diaHabil(6), hora: '10:00', fin: '11:30', lugar: 'Patio central' } },
    { id: 'a5', titulo: 'Traer materiales reciclables', texto: 'Para el proyecto de arte, cada niño trae dos envases limpios (botellas, cajas o rollos de cartón).',
      autor: 'docente', fecha: haceHoras(70), alcance: { tipo: 'grupo', id: '3a' }, prioridad: 'info', accion: 'enterado',
      evento: { dia: diaHabil(1), hora: '08:00', fin: null, lugar: 'Aula de 3° A' },
      adjuntos: [{ tipo: 'imagen', nombre: 'Qué traer.svg', url: IMG_RECICLABLES }] },
    { id: 'a6', titulo: 'Vacunación antigripal en el colegio', texto: 'El servicio de salud vacuna en el colegio a quienes tengan la autorización firmada. Es voluntaria.',
      autor: 'direccion', fecha: haceHoras(96), alcance: { tipo: 'todos' }, prioridad: 'info', accion: 'autorizar',
      evento: { dia: diaHabil(7), hora: '09:00', fin: '13:00', lugar: 'Enfermería' } },
    { id: 'a7', titulo: 'Cambio de horario de Educación Física', texto: 'Desde la semana que viene, Educación Física de 3° A pasa a los martes de 10:00 a 11:00.',
      autor: 'docente', fecha: haceHoras(140), alcance: { tipo: 'grupo', id: '3a' }, prioridad: 'info', accion: 'enterado', evento: null },
    { id: 'a8', titulo: 'Acto de clausura', texto: 'Cerramos el año todos juntos. Los esperamos con las familias.',
      autor: 'direccion', fecha: haceHoras(170), alcance: { tipo: 'todos' }, prioridad: 'info', accion: 'confirmar', destacado: true,
      evento: { dia: diaHabil(9), hora: '19:00', fin: '20:30', lugar: 'Gimnasio' } },
    { id: 'a9', titulo: 'Día sin clases: jornada docente', texto: 'Ese día no hay clases en ningún nivel por la jornada de planificación docente.',
      autor: 'direccion', fecha: haceHoras(200), alcance: { tipo: 'todos' }, prioridad: 'info', accion: 'enterado',
      evento: { dia: diaHabil(5), hora: null, fin: null, lugar: 'Todo el colegio' } },
    { id: 'a10', titulo: 'Fiesta de cumpleaños del mes en Inicial 5', texto: 'Festejamos a los cumpleañeros del mes. Pueden mandar algo para compartir.',
      autor: 'direccion', fecha: haceHoras(36), alcance: { tipo: 'grupo', id: 's5' }, prioridad: 'info', accion: 'confirmar',
      evento: { dia: diaHabil(3), hora: '10:30', fin: '11:30', lugar: 'Salón de Inicial 5' } },
    { id: 'a11', titulo: 'Prueba de Matemática de 5° A', texto: 'Temas de las unidades 4 y 5.',
      autor: 'direccion', fecha: haceHoras(60), alcance: { tipo: 'grupo', id: '5a' }, prioridad: 'info', accion: 'enterado',
      evento: { dia: diaHabil(3), hora: '08:00', fin: '09:30', lugar: 'Aula de 5° A' } },
    { id: 'a13', titulo: 'Feria de ciencias: elegir el proyecto', texto: 'Cada equipo elige su proyecto para la feria. Lo vemos en clase el jueves.',
      autor: 'docente', autorId: 'ciencias', fecha: haceHoras(28), alcance: { tipo: 'grupo', id: '6a' }, prioridad: 'info', accion: 'enterado', evento: null },
    { id: 'a14', titulo: 'Traer una lupa para Ciencias', texto: 'El martes observamos hojas e insectos en el patio. Si tienen una lupa en casa, que la traigan con nombre.',
      autor: 'docente', autorId: 'ciencias', fecha: haceHoras(50), alcance: { tipo: 'grupo', id: '3a' }, prioridad: 'info', accion: 'enterado',
      evento: { dia: diaHabil(2), hora: '10:00', fin: null, lugar: 'Patio' } },
    { id: 'a15', titulo: 'Visita al laboratorio de la UTU', texto: 'Visitamos el laboratorio de química. Salimos 13:30 y volvemos 16:00. Necesitamos la autorización de cada familia.',
      autor: 'docente', autorId: 'ciencias', fecha: haceHoras(220), alcance: { tipo: 'grupo', id: '6a' }, prioridad: 'info', accion: 'autorizar',
      evento: { dia: diaHabil(8), hora: '13:30', fin: '16:00', lugar: 'UTU' } },
    { id: 'a12', titulo: 'Olvido de abrigos', texto: 'Quedaron varios abrigos sin nombre en Inicial. Están en la portería hasta el fin de semana.',
      autor: 'direccion', fecha: haceHoras(12), alcance: { tipo: 'nivel', id: 'ini' }, prioridad: 'info', accion: 'enterado', evento: null },
    { id: 'a-acomp', titulo: 'Reunión de acompañamiento', texto: 'Cada familia tiene 15 minutos con la maestra para conversar sobre cómo va el año. Elijan su horario. Si ninguno les sirve, escríbanme.',
      autor: 'docente', fecha: haceHoras(4), alcance: { tipo: 'grupo', id: '3a' }, prioridad: 'info', accion: 'agendar', destacado: true,
      agenda: { min: 15, dias: [{ dia: diaHabil(3), desde: '17:00', hasta: '19:00' }, { dia: diaHabil(4), desde: '17:00', hasta: '19:00' }, { dia: diaHabil(5), desde: '08:00', hasta: '10:00' }] },
      evento: { dia: diaHabil(3), hora: '17:00', fin: '19:00', lugar: 'Aula de 3° A' } },
    { id: 'a-acomp5', titulo: 'Reunión de acompañamiento', texto: 'Cada familia tiene 10 minutos con la maestra de Inicial 5. Elijan su horario.',
      autor: 'direccion', fecha: haceHoras(3), alcance: { tipo: 'grupo', id: 's5' }, prioridad: 'info', accion: 'agendar', destacado: true,
      agenda: { min: 10, dias: [{ dia: diaHabil(4), desde: '08:00', hasta: '09:30' }, { dia: diaHabil(6), desde: '13:00', hasta: '14:00' }] },
      evento: { dia: diaHabil(4), hora: '08:00', fin: '09:30', lugar: 'Salón de Inicial' } },
  ];
}

// Lecturas y respuestas simuladas de las otras familias: más viejo el aviso, más gente lo leyó.
// Agenda: los turnos salen solos de cada día (desde, hasta) y la duración, la misma para todos los días.
// Cada turno es "AAAA-MM-DD HH:MM" (ej. 17:00 a 19:00 cada 15 min = 8 turnos por día)
export function diasAgenda(a) {
  if (!a || !a.agenda) return [];
  if (a.agenda.dias && a.agenda.dias.length) return a.agenda.dias;
  return a.evento && a.evento.hora && a.evento.fin ? [{ dia: a.evento.dia, desde: a.evento.hora, hasta: a.evento.fin }] : [];
}
export function turnosDe(a) {
  const aMin = h => { const [x, y] = (h || '0:0').split(':').map(Number); return x * 60 + y; };
  const l = [], paso = +(a && a.agenda && a.agenda.min) || 15;
  for (const d of diasAgenda(a)) {
    if (!d.dia || !d.desde || !d.hasta) continue;
    for (let t = aMin(d.desde); t + paso <= aMin(d.hasta); t += paso) l.push(d.dia + ' ' + String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'));
  }
  return l;
}
export function lecturasIniciales(avisos, familias) {
  const r = azarSemilla(11);
  const lect = {};
  for (const a of avisos) {
    const edadH = (Date.now() - new Date(a.fecha)) / 3600e3;
    const pLeer = Math.min(.96, .45 + edadH / 220);
    const pResp = .82;
    lect[a.id] = {};
    const libres = turnosDe(a);
    for (const f of familias) {
      if (f.id === 'f-pereira') continue; // la familia de prueba arranca sin leer: la interacción es tuya
      if (!alcanzaFamilia(a, f)) continue;
      if (r() < pLeer) {
        const reg = { leido: new Date(Date.now() - r() * edadH * 3600e3).toISOString() };
        if (a.accion === 'agendar') { if (r() < pResp && libres.length > 3) { reg.resp = 'si'; reg.turno = libres.shift(); } }
        else if (a.accion && r() < pResp) reg.resp = (a.accion === 'enterado') ? 'si' : (r() < .86 ? 'si' : 'no');
        lect[a.id][f.id] = reg;
      }
    }
  }
  // La familia de prueba ya leyó los avisos más viejos (para que no todo esté pendiente)
  for (const id of ['a7', 'a8', 'a9']) lect[id]['f-pereira'] = { leido: haceHoras(100), ...(id === 'a7' ? { resp: 'si' } : {}) };
  return lect;
}

export function grupoPorId(id) { return GRUPOS.find(g => g.id === id); }
export function nivelPorId(id) { return NIVELES.find(n => n.id === id); }

export function gruposDeAlcance(alc) {
  if (alc.tipo === 'equipo') return [];
  if (alc.tipo === 'todos') return GRUPOS.map(g => g.id);
  if (alc.tipo === 'nivel') return GRUPOS.filter(g => g.nivel === alc.id).map(g => g.id);
  if (alc.tipo === 'grupos') return alc.ids.slice();
  return [alc.id];
}
export function alcanzaFamilia(aviso, fam) {
  const gs = gruposDeAlcance(aviso.alcance);
  if (aviso.alcance.familias && !aviso.alcance.familias.includes(fam.id)) return false;
  return fam.alumnos.some(a => gs.includes(a.grupo));
}
export function textoAlcance(alc) {
  // Familias y personas del equipo juntas: "3er año y Laura Gómez"
  if (alc.tipo !== 'equipo' && alc.equipo && alc.equipo.length) { const { equipo, ...fam } = alc; return `${textoAlcance(fam)} y ${textoAlcance({ tipo: 'equipo', ids: equipo })}`; }
  if (alc.tipo === 'equipo') return alc.ids.length === 1 ? ((USUARIOS.find(u => u.id === alc.ids[0]) || {}).nombre || '1 persona') : `${alc.ids.length} personas del equipo`;
  if (alc.familias && alc.tipo !== 'grupo') return `${alc.familias.length} ${alc.familias.length === 1 ? 'familia' : 'familias'}`;
  if (alc.tipo === 'todos') return 'Todo el colegio';
  if (alc.tipo === 'nivel') return nivelPorId(alc.id).nombre;
  if (alc.familias) return `${alc.familias.length} ${alc.familias.length === 1 ? 'familia' : 'familias'} de ${grupoPorId(alc.id).nombre}`;
  return grupoPorId(alc.id).nombre;
}

// ---------- Cuotas ----------
export const CUOTA = 14500;
export function mesesCuota() {
  const h = new Date();
  const out = [];
  for (let i = 3; i >= 0; i--) {
    const d = new Date(h.getFullYear(), h.getMonth() - i, 1);
    out.push({ id: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, fecha: d, vence: new Date(d.getFullYear(), d.getMonth(), 10) });
  }
  return out;
}
export function pagosIniciales(familias) {
  const r = azarSemilla(23);
  const meses = mesesCuota();
  const pagos = [];
  let nro = 1041;
  for (const f of familias) {
    const montoFam = CUOTA * f.alumnos.length;
    meses.forEach((m, i) => {
      const ultimo = i === meses.length - 1;
      let pagado;
      if (f.id === 'f-pereira') pagado = i < meses.length - 2; // noviembre y diciembre pendientes: el ejemplo del trámite de la cuota
      else pagado = ultimo ? r() < .55 : r() < .93;
      const p = { id: `${f.id}-${m.id}`, familia: f.id, mes: m.id, monto: montoFam, estado: pagado ? 'pagado' : 'pendiente' };
      if (pagado) {
        const dia = Math.min(28, 1 + Math.floor(r() * 12));
        p.pagadoEl = isoDia(new Date(m.fecha.getFullYear(), m.fecha.getMonth(), dia));
        p.medio = ['Transferencia', 'Efectivo', 'Débito'][Math.floor(r() * 3)];
        p.recibo = nro++;
      }
      pagos.push(p);
    });
  }
  return { pagos, proximoRecibo: nro };
}

// Consultas y mensajes de ejemplo. Una consulta es un ida y vuelta con asunto; queda abierta
// hasta que alguien del equipo la marca resuelta. de: 'familia' (pregunta a la docente o a Dirección) | 'personal' (mensaje a una familia).
// destino: 'docente' (la docente del grupo) o la sección que recibe (comunicacion, secretaria, administracion…). tema: comunicado | clase | pedido | reclamo | pago | otro.
export function consultasIniciales(familias) {
  const del = g => familias.filter(f => f.id !== 'f-pereira' && f.alumnos.some(a => a.grupo === g));
  const h = n => new Date(Date.now() - n * 3600e3).toISOString();
  const [f3a1, f3a2, f3a3] = del('3a');
  const [fs5] = del('s5');
  const fsec = del('5a')[0];
  const nov = mesesCuota().slice(-2)[0];
  const novTxt = nov.fecha.toLocaleDateString('es-UY', { month: 'long' }).toLowerCase();
  const novMonto = '$ ' + (CUOTA * familias.find(f => f.id === 'f-pereira').alumnos.length).toLocaleString('es-UY');
  return [
    { id: 'c1', de: 'personal', familia: 'f-pereira', grupo: '3a', destino: 'docente', avisoId: null, tema: 'clase',
      asunto: 'Sofía dejó la carpeta de Lengua', texto: 'Hola. Sofía se olvidó la carpeta de Lengua en el aula. La tengo guardada; si la necesitan para el fin de semana, pueden pasar a buscarla a la salida.',
      el: h(3), respuestas: [], enterado: false, cerrada: null, visto: {} },
    { id: 'c2', de: 'familia', familia: 'f-pereira', grupo: '3a', destino: 'docente', avisoId: 'a5', tema: 'comunicado',
      asunto: '¿Sirven envases de yogur?', texto: 'Hola Laura. Para los materiales reciclables, ¿sirven envases de yogur o tienen que ser botellas?',
      el: h(26), respuestas: [{ de: 'personal', texto: 'Sí, sirven. Que vengan limpios y sin tapa. ¡Gracias!', el: h(5) }], enterado: false, cerrada: null, visto: { familia: h(26), personal: h(5) } },
    { id: 'c3', de: 'familia', familia: f3a1.id, grupo: '3a', destino: 'docente', avisoId: 'a2', tema: 'comunicado',
      asunto: 'Salida al museo: ¿hay que pagar la entrada?', texto: 'Buenas. Para la salida al museo, ¿hay que mandar dinero para la entrada o ya está cubierta?',
      el: h(4), respuestas: [], enterado: false, cerrada: null, visto: {} },
    { id: 'c4', de: 'familia', familia: f3a2.id, grupo: '3a', destino: 'docente', avisoId: null, tema: 'reclamo',
      asunto: 'Tarea del martes sin corregir', texto: 'Hola. Mi hijo entregó la tarea del martes y todavía no la tiene corregida. ¿Puede ser que se haya traspapelado?',
      el: h(9), respuestas: [], enterado: false, cerrada: null, visto: {} },
    { id: 'c5', de: 'personal', familia: f3a3.id, grupo: '3a', destino: 'docente', avisoId: null, tema: 'pedido',
      asunto: 'Autorización firmada de la salida', texto: 'Hola. Necesito que me manden firmada la autorización de la salida antes del jueves. Gracias.',
      el: h(30), respuestas: [{ de: 'familia', texto: 'Perfecto, mañana la manda en la mochila.', el: h(22) }], enterado: false, cerrada: { el: h(21) }, visto: { familia: h(22), personal: h(21) } },
    { id: 'c6', de: 'familia', familia: fsec.id, grupo: '5a', destino: 'comunicacion', avisoId: 'a1', tema: 'comunicado',
      asunto: 'Paro: ¿hay transporte escolar?', texto: 'Por el paro de mañana, ¿el transporte escolar igual pasa a las 15:00?',
      el: h(1.5), respuestas: [], enterado: false, cerrada: null, visto: {} },
    { id: 'c7', de: 'familia', familia: fs5.id, grupo: 's5', destino: 'comunicacion', avisoId: 'a10', tema: 'comunicado',
      asunto: 'Cumpleaños: ¿se puede mandar torta?', texto: '¿Podemos mandar una torta casera para el festejo o tiene que ser comprada?',
      el: h(28), respuestas: [{ de: 'personal', texto: 'Puede ser casera. Pedimos que no tenga frutos secos por alergias del grupo.', el: h(20) }], enterado: false, cerrada: { el: h(20) }, visto: { familia: h(19), personal: h(20) } },
    { id: 'c8', de: 'familia', familia: 'f-pereira', grupo: '3a', destino: 'administracion', avisoId: null, tema: 'pago',
      asunto: 'Cuota de diciembre: ¿puedo pagar en dos veces?', texto: 'Hola. ¿Es posible pagar la cuota de diciembre en dos partes, la mitad ahora y el resto el 20?',
      el: h(6), respuestas: [], enterado: false, cerrada: null, visto: {} },
    { id: 'c9', de: 'familia', familia: f3a2.id, grupo: '3a', destino: 'administracion', avisoId: null, tema: 'pago',
      asunto: 'Recibo de noviembre', texto: 'No me llegó el recibo de noviembre. Pagué por transferencia el día 8.',
      el: h(50), respuestas: [{ de: 'personal', texto: 'Ya está registrado. El recibo lo tenés en tu Legajo, en Cuotas y recibos.', el: h(44) }], enterado: false, cerrada: { el: h(44) }, visto: { familia: h(43), personal: h(44) } },
    { id: 'c10', de: 'familia', familia: f3a1.id, grupo: '3a', destino: 'administracion', avisoId: null, tema: 'documento', doc: 'Constancia de asistencia',
      asunto: 'Constancia de asistencia · ' + f3a1.alumnos[0].nombre, texto: 'La necesito para presentar en el trabajo. Gracias.',
      el: h(7), respuestas: [], enterado: false, cerrada: null, visto: {} },
    { id: 'c11', de: 'familia', familia: 'f-pereira', grupo: 's5', destino: 'administracion', avisoId: null, tema: 'documento', doc: 'Constancia de inscripción',
      asunto: 'Constancia de inscripción · Tomás', texto: 'Para la mutualista. Gracias.',
      el: h(75), respuestas: [{ de: 'personal', texto: 'Acá la tienen. Queda también en su Legajo.', el: h(70),
        adjunto: { tipo: 'pdf', nombre: 'Constancia de inscripción · Tomás.pdf', url: constancia('Constancia de inscripción', 'Tomás Pereira', 'Inicial 5') } }],
      enterado: false, cerrada: { el: h(70) }, visto: { familia: h(60), personal: h(70) } }
  ];
}

// Constancia en PDF (Administración la genera desde la consulta en la que se la pidieron)
export function constancia(tipo, alumno, grupo, fecha = new Date()) {
  const f = fecha.toLocaleDateString('es-UY', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Montevideo' });
  const cuerpo = tipo === 'Constancia de asistencia'
    ? [`${alumno} concurre regularmente a ${grupo} en este año lectivo.`]
    : tipo === 'Certificado de escolaridad'
      ? [`${alumno} cursa ${grupo} en este año lectivo.`]
      : [`${alumno} está inscripto/a en ${grupo} en este año lectivo.`];
  return pdfSimple(tipo, [`${INSTITUCION.nombre} deja constancia de que:`, '', ...cuerpo, '', 'Se extiende a pedido de la familia para ser presentada', 'ante quien corresponda.', '', `Fecha: ${f}`, '', 'Administración'], `${INSTITUCION.nombre} · documento de prueba`);
}

// Tareas de ejemplo: a familias (atadas a un evento) y entre el equipo.
// para: 'f:<familia>' | 'u:<perfil>'. autor: id del perfil que la asignó.
export function tareasIniciales(familias) {
  const h = n => new Date(Date.now() - n * 3600e3).toISOString();
  const del3a = familias.filter(f => f.alumnos.some(a => a.grupo === '3a'));
  const fs6 = familias.filter(f => f.alumnos.some(a => a.grupo === '6a'));
  return [
    paseoInicial(del3a),
    videoInglesInicial(),
    { id: 't2', autor: 'direccion', titulo: 'Mandar la lista de autorizaciones de la salida', texto: 'Con las familias que ya autorizaron y las que faltan, así coordinamos el ómnibus.', avisoId: 'a2', vence: diaRel(0),
      para: ['u:docente'], hechas: {}, creada: h(8) },
    { id: 't3', autor: 'direccion', titulo: 'Tener los recibos al día para la reunión de padres', texto: '', avisoId: 'a3', vence: diaRel(-2),
      para: ['u:admin'], hechas: {}, creada: h(120) },
    { id: 't4', autor: 'docente', titulo: 'Reservar el ómnibus para la salida al museo', texto: 'Somos 26 con las dos acompañantes.', avisoId: 'a2', vence: diaHabil(1),
      para: ['u:direccion'], hechas: { 'u:direccion': h(15) }, creada: h(19) },
    { id: 't5', autor: 'ciencias', titulo: 'Traer el cuaderno de laboratorio firmado', texto: 'Con la firma de un adulto en la primera hoja.', avisoId: null, vence: diaHabil(3),
      para: fs6.map(f => 'f:' + f.id), hechas: Object.fromEntries(fs6.slice(0, 3).map(f => ['f:' + f.id, h(20)])), creada: h(30) },
    planificacionInicial(),
    maquetaInicial(del3a),
    ...boletinInicial(familias),
    // Pedido de compras: una tarea más. La maestra pide, Compras la hace y quien la pidió la aprueba
    { id: 'cp1', autor: 'docente', titulo: 'Papel afiche y témperas para 3° A', texto: '10 pliegos de afiche y 6 frascos de témpera.', avisoId: null, vence: diaHabil(12),
      para: ['u:compras'], hechas: {}, creada: h(3) },
    { id: 'cp2', autor: 'ciencias', titulo: 'Lupas para Ciencias', texto: '12 lupas de mano.', avisoId: null, vence: diaHabil(11),
      para: ['u:compras'], hechas: { 'u:compras': h(30) }, creada: h(50),
      est: { 'u:compras': { etapa: 'listo', paso: 1, el: h(30), entregada: h(40), ok: [{ quien: 'Martín Lagos', el: h(30) }], quien: 'Patricia Olivera' } } },
    { id: 'cp3', autor: 'docente', titulo: 'Pedido de materiales', texto: '25 cuadernos, 2 cajas de lápices y 4 plasticolas para 3° A.', avisoId: null, vence: diaHabil(10),
      para: ['u:compras'], hechas: {}, creada: h(26),
      est: { 'u:compras': { etapa: 'revisar', paso: 0, el: h(1), entregada: h(1), ok: [], quien: 'Patricia Olivera' } } },
    // Campaña de inscripciones: Dirección le pide a Comunicación, sin vínculo. Comunicación la entregó con el link
    { id: 'tc1', autor: 'direccion', titulo: 'Publicar la campaña de inscripciones 2027', texto: 'En redes y en la web, con el formulario de inscripción.', avisoId: null, vence: diaRel(2),
      para: ['u:comunicacion'], hechas: {}, creada: h(40),
      est: { 'u:comunicacion': { etapa: 'revisar', paso: 0, el: h(2), entregada: h(2), ok: [], quien: 'Valeria Costa', archivo: { tipo: 'link', nombre: 'Publicación de la campaña', url: 'https://example.com/inscripciones-2027' } } } },
    // Sueldos: una tarea más. Administración la pide a quien liquida, que mira las ausencias del personal en Reportes
    { id: 'ts1', autor: 'admin', titulo: 'Liquidar los sueldos de diciembre', texto: 'Con las ausencias del personal del mes, que están en Reportes.', avisoId: null, vence: diaHabil(8),
      para: ['u:contable'], hechas: {}, creada: h(6) },
    planAnualInicial()
  ].map(t => ({ entrega: 'hecho', revisan: ['autor'], est: {}, ...t }));
}
// Una tarea de equipo con archivo: Dirección pide la planificación y la revisa. Una parte en cada etapa.
function planificacionInicial() {
  const h = n => new Date(Date.now() - n * 3600e3).toISOString();
  const plan = (quien, g) => ({ tipo: 'pdf', nombre: `Planificación ${g} · ${quien}.pdf`,
    url: pdfSimple(`Planificación del 2° período · ${g}`, [`Docente: ${quien}`, '', '1. Temas de cada mes.', '2. Proyectos y evaluaciones.', '3. Salidas didácticas previstas.'], `${INSTITUCION.nombre} · documento de prueba`) });
  const ok = (el, quien = 'Andrés Rivas') => [{ quien, el }];
  return { id: 'tp1', autor: 'direccion', titulo: 'Entregar la planificación del 2° período', texto: 'En PDF, con los temas de cada mes y las salidas previstas.', avisoId: null, vence: diaHabil(4),
    entrega: 'hecho', revisan: ['autor'], creada: h(50),
    para: ['u:docente', 'u:ciencias', 'n:Florencia Rey', 'n:Ricardo Mena', 'n:Jorge Silva'],
    est: {
      'u:ciencias': { etapa: 'hacer', archivo: plan('Martín Lagos', 'Ciencias'), devuelta: { quien: 'Andrés Rivas', texto: 'Sumá las fechas de las salidas, así coordinamos el ómnibus.', el: h(6) } },
      'n:Florencia Rey': { etapa: 'listo', paso: 1, el: h(20), entregada: h(30), archivo: plan('Florencia Rey', '2° A'), ok: ok(h(20)) },
      'n:Ricardo Mena': { etapa: 'revisar', paso: 0, el: h(9), entregada: h(9), archivo: plan('Ricardo Mena', '5° A'), ok: [] },
      'n:Jorge Silva': { etapa: 'revisar', paso: 0, el: h(3), entregada: h(3), archivo: plan('Jorge Silva', '6° A'), ok: [] }
    },
    hechas: { 'n:Florencia Rey': h(20) }, recordados: {} };
}

// Tarea a las familias: la maestra pide una maqueta hecha en casa. Cada familia entrega con Hecho y una foto si quiere, y la maestra revisa
const IMG_MAQUETA = 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 220"><rect width="400" height="220" fill="#F5F4F9"/>
<circle cx="70" cy="110" r="38" fill="#FFC23D"/><circle cx="150" cy="110" r="12" fill="#8F7CF7"/><circle cx="210" cy="110" r="18" fill="#1FB59A"/><circle cx="285" cy="110" r="24" fill="#FF8A5B"/><circle cx="355" cy="110" r="15" fill="#5B8DEF"/></svg>`);
function maquetaInicial(del3a) {
  const h = n => new Date(Date.now() - n * 3600e3).toISOString();
  const otras = del3a.filter(f => f.id !== 'f-pereira');
  const foto = f => ({ tipo: 'imagen', nombre: `Maqueta ${f.nombre}.jpg`, url: IMG_MAQUETA });
  const est = {};
  otras.slice(0, 2).forEach((f, i) => { est['f:' + f.id] = { etapa: 'revisar', paso: 0, el: h(5 + i * 3), entregada: h(5 + i * 3), archivo: foto(f), ok: [], quien: f.nombre }; });
  otras.slice(2, 3).forEach(f => { est['f:' + f.id] = { etapa: 'listo', paso: 1, el: h(20), entregada: h(26), archivo: foto(f), ok: [{ quien: 'Laura Méndez', el: h(20) }], quien: f.nombre }; });
  return { id: 'tf1', autor: 'docente', titulo: 'Hacer una maqueta del sistema solar en casa', texto: 'Con materiales reciclados, junto a un adulto. Si pueden, sáquenle una foto.', avisoId: null, vence: diaRel(5),
    entrega: 'hecho', revisan: ['autor'], creada: h(40), para: del3a.map(f => 'f:' + f.id), est,
    hechas: Object.fromEntries(Object.keys(est).map(k => [k, est[k].el])), recordados: {} };
}
// Autorización del paseo: la maestra de 3° A la pide a todas las familias de su grupo. Cada familia la imprime, la firma y sube el PDF.
// Una ya aprobada (queda en Autorizaciones del legajo del alumno), tres para revisar, el resto falta (Pereira entre ellas).
function paseoInicial(del3a) {
  const h = n => new Date(Date.now() - n * 3600e3).toISOString();
  const otras = del3a.filter(f => f.id !== 'f-pereira');
  const firmada = f => { const al = f.alumnos.find(a => a.grupo === '3a'); const ap = f.nombre.replace(/^Familia /, '');
    return { tipo: 'pdf', nombre: `Autorización ${al.nombre} ${ap}.pdf`, url: pdfSimple('Autorización para la salida al Museo de Ciencias', [`Alumno: ${al.nombre} ${ap} · 3° A`, '', 'Autorizo a mi hijo o hija a participar de la salida', 'didáctica al Museo de Ciencias, de 9:00 a 12:30.', '', `Firma: ${f.nombre}`], `${INSTITUCION.nombre} · documento de prueba`) }; };
  const est = {};
  otras.slice(0, 1).forEach(f => { est['f:' + f.id] = { etapa: 'listo', paso: 1, el: h(6), entregada: h(12), archivo: firmada(f), ok: [{ quien: 'Laura Méndez', el: h(6) }], quien: f.nombre }; });
  otras.slice(1, 4).forEach((f, i) => { est['f:' + f.id] = { etapa: 'revisar', paso: 0, el: h(2 + i * 3), entregada: h(2 + i * 3), archivo: firmada(f), ok: [], quien: f.nombre }; });
  return { id: 't1', autor: 'docente', titulo: 'Autorización firmada para el paseo', texto: 'Imprimí la autorización, firmala y subila en PDF.', avisoId: 'a2', vence: diaHabil(2),
    entrega: 'hecho', revisan: ['autor'], creada: h(18), vinculo: { tipo: 'grupo', id: '3a' }, para: del3a.map(f => 'f:' + f.id), est,
    hechas: Object.fromEntries(Object.keys(est).map(k => [k, est[k].el])), recordados: {} };
}
// Comunicación pide a los docentes de inglés el video y las fotos de la actividad. Una persona en cada etapa.
const IMG_ACTIVIDAD = 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 220"><rect width="400" height="220" fill="#F5F4F9"/><rect x="40" y="40" width="140" height="140" rx="16" fill="#8F7CF7"/><rect x="220" y="40" width="140" height="140" rx="16" fill="#1FB59A"/><polygon points="95,85 95,135 135,110" fill="#fff"/></svg>`);
function videoInglesInicial() {
  const h = n => new Date(Date.now() - n * 3600e3).toISOString();
  const foto = q => ({ tipo: 'imagen', nombre: `Actividad de inglés · ${q}.jpg`, url: IMG_ACTIVIDAD });
  return { id: 'tv1', autor: 'comunicacion', titulo: 'Mandar video y fotos de la actividad', texto: 'De la actividad de inglés de esta semana, para las redes del colegio.', avisoId: null, vence: diaHabil(3),
    entrega: 'hecho', revisan: ['autor'], creada: h(30),
    para: ['n:Sofía Bentancor', 'n:Diego Acosta', 'n:Carolina Núñez', 'n:Andrea Sosa'],
    est: {
      'n:Sofía Bentancor': { etapa: 'listo', paso: 1, el: h(4), entregada: h(9), archivo: foto('Sofía Bentancor'), ok: [{ quien: 'Valeria Costa', el: h(4) }], quien: 'Sofía Bentancor' },
      'n:Diego Acosta': { etapa: 'revisar', paso: 0, el: h(2), entregada: h(2), archivo: foto('Diego Acosta'), ok: [], quien: 'Diego Acosta' },
      'n:Carolina Núñez': { etapa: 'hacer', archivo: foto('Carolina Núñez'), devuelta: { quien: 'Valeria Costa', texto: 'Falta el video, llegaron solo las fotos.', el: h(3) } }
    },
    hechas: { 'n:Sofía Bentancor': h(4) }, recordados: {} };
}
// Reuniones de acompañamiento ya hechas: en Sala 4 (boletín ya enviado) algunas familias ya lo pueden ver
export function reunionesIniciales(familias) {
  const r = {}, el = new Date(Date.now() - 20 * 3600e3).toISOString();
  alumnosDeGrupo(familias, 's4').slice(0, 4).forEach(a => { r[a.k] = { 'tb-s4': { el, quien: 'Andrés Rivas' } }; });
  return r;
}
// Planificación vinculada al grupo: Dirección se la pide a la maestra de 3° A. Ya está aprobada, así que queda en el legajo del grupo
function planAnualInicial() {
  const h = n => new Date(Date.now() - n * 3600e3).toISOString();
  return { id: 'tp2', autor: 'direccion', titulo: 'Entregar la planificación anual de 3° A', texto: 'Con los proyectos del año y las salidas previstas.', avisoId: null, vence: diaRel(-6),
    entrega: 'hecho', revisan: ['autor'], creada: h(300), vinculo: { tipo: 'grupo', id: '3a' }, para: ['u:docente'],
    est: { 'u:docente': { etapa: 'listo', paso: 1, el: h(160), entregada: h(170), ok: [{ quien: 'Andrés Rivas', el: h(160) }], quien: 'Laura Méndez',
      archivo: { tipo: 'pdf', nombre: 'Planificación anual 3° A.pdf', url: pdfSimple('Planificación anual · 3° A', ['Docente: Laura Méndez', '', '1. Proyectos del año.', '2. Evaluaciones de cada período.', '3. Salidas didácticas.'], `${INSTITUCION.nombre} · documento de prueba`) } } },
    hechas: { 'u:docente': h(160) }, recordados: {} };
}
// Retiros de ejemplo: avisos de las familias sobre quién retira a un alumno
// Ausencias de ejemplo: de alumnos (las avisa la familia) y del personal (las avisa cada uno)
export function ausenciasIniciales(familias) {
  const h = n => new Date(Date.now() - n * 3600e3).toISOString();
  const doc = g => GRUPOS.find(x => x.id === g).docente;
  const fp = familias.find(x => x.id === 'f-pereira');
  const f3 = familias.filter(x => x.id !== 'f-pereira' && x.alumnos.some(a => a.grupo === '3a'));
  const al = (f, g) => f.alumnos.filter(a => a.grupo === g).map(a => ({ nombre: a.nombre, grupo: a.grupo }));
  // n días hábiles para atrás (sin sábados ni domingos), para que las ausencias de ejemplo caigan en días de clase
  const atras = n => { const d = new Date(); let k = 0; if (!n) return diaRel(0); while (k < n) { d.setDate(d.getDate() - 1); if (d.getDay() % 6) k++; } return isoDia(d); };
  const fam = (id, f, g, n, texto, visto) => ({ id, clase: 'ausencia', familia: f.id, alumnos: al(f, g), alumno: al(f, g).map(a => a.nombre).join(' y '), grupo: g, dia: atras(n), hora: '', quien: '', texto,
    dests: [{ tipo: 'docente', grupo: g }, { tipo: 'seccion', s: 'secretaria' }], creada: h(n * 24 + 14), visto: visto ? { el: h(n * 24 + 12), quien: visto } : null });
  // Más ausencias de días pasados, ya vistas, para que los Reportes tengan números: alumnos de varios grupos y gente del personal
  const MOT = ['justificada', 'justificada', 'injustificada', 'justificada', 'otra'];
  const TXT_AL = { justificada: ['Con fiebre.', 'Turno médico.', 'Control con la pediatra.'], injustificada: [''], otra: ['Viaje familiar.'] };
  const alumnosPasados = [];
  GRUPOS.forEach((g, i) => {
    const fs = familias.filter(x => x.id !== 'f-pereira' && x.alumnos.some(a => a.grupo === g.id));
    for (let k = 0; k < 2 + (i % 3) && k < fs.length; k++) {
      const n = 2 + ((i * 3 + k * 5) % 28), m = MOT[(i + k) % MOT.length], l = TXT_AL[m];
      alumnosPasados.push({ ...fam(`aua${i}-${k}`, fs[(k * 3 + i) % fs.length], g.id, n, l[(i + k) % l.length], g.docente), motivo: m, ...(k === 1 && i % 4 === 0 ? { hasta: atras(n - 1) } : {}) });
    }
  });
  const per = (id, autorId, autor, n, texto, motivo, dias = 1) => ({ id, clase: 'ausencia', familia: null, autorId, autor, alumnos: [], alumno: '', grupo: null, dia: atras(n), ...(dias > 1 ? { hasta: atras(n - dias + 1) } : {}), hora: '', quien: '', texto, motivo,
    dests: [{ tipo: 'seccion', s: 'secretaria' }, { tipo: 'seccion', s: 'administracion' }], creada: h(n * 24 + 20), visto: { el: h(n * 24 + 18), quien: 'Mónica Torres' } });
  return [
    { ...fam('au1', fp, 's5', 4, 'Con fiebre, se queda en casa.', doc('s5')), hasta: atras(3), motivo: 'justificada' },
    { ...fam('au2', f3[1], '3a', 1, 'Turno con el dentista.', doc('3a')), motivo: 'justificada' },
    { ...fam('au3', f3[2], '3a', 0, 'Está resfriado.', null), creada: h(1), motivo: 'justificada' },
    { id: 'au4', clase: 'ausencia', familia: null, autorId: 'ciencias', autor: 'Martín Lagos', alumnos: [], alumno: '', grupo: null, dia: atras(6), hora: '', quien: '', texto: 'Trámite personal.', motivo: 'otra',
      dests: [{ tipo: 'seccion', s: 'secretaria' }, { tipo: 'seccion', s: 'administracion' }], creada: h(9 * 24), visto: { el: h(9 * 24 - 2), quien: 'Lucía Ferrer' } },
    ...alumnosPasados,
    per('aup1', 'pe4', 'Beatriz Correa', 3, 'Certificado médico.', 'justificada', 2),
    per('aup2', 'pe7', 'Noemí Ferraro', 5, '', 'injustificada'),
    per('aup3', 'pe2', 'Lorena Sanz', 8, 'Examen en facultad.', 'otra'),
    per('aup4', 'compras', 'Patricia Olivera', 11, 'Certificado médico.', 'justificada'),
    per('aup5', 'pe9', 'Jimena Ruiz', 14, '', 'injustificada'),
    per('aup6', 'contable', 'Gustavo Ríos', 17, 'Licencia por paternidad.', 'justificada', 3),
    per('aup7', 'pe1', 'Hugo Benítez', 22, 'Mudanza.', 'otra'),
    per('aup8', 'pe6', 'Mirta Cabral', 26, 'Certificado médico.', 'justificada')
  ];
}
export function retirosIniciales(familias) {
  const h = n => new Date(Date.now() - n * 3600e3).toISOString();
  const f = familias.find(x => x.id !== 'f-pereira' && x.alumnos.some(a => a.grupo === '3a'));
  return [
    { id: 'r1', familia: f.id, alumno: f.alumnos[0].nombre, grupo: '3a', dia: diaRel(0), hora: '15:30', quien: 'Rosa, la abuela', nota: 'Tiene la cédula para mostrar en la puerta.', creada: h(2), visto: null },
  ];
}

// ---------- Boletines ----------
// Cada curso tiene sus áreas y quién carga cada una. Se definen una sola vez, así no se olvida ninguna parte.
export const AREAS = { aula: 'Aula', vespertino: 'Turno vespertino', ingles: 'Inglés', musica: 'Música', portugues: 'Portugués', lenguaarte: 'Lengua y arte',
  matcie: 'Matemática y ciencias', matematica: 'Matemática', ciencias: 'Ciencias', tecnologia: 'Tecnologías digitales',
  steam: 'STEAM', ef: 'Educación física', lengua: 'Lengua', historia: 'Historia', biologia: 'Biología' };
// Para la grilla, donde entra poco
export const AREAS_CORTO = { aula: 'Aula', vespertino: 'Vesp.', ingles: 'Inglés', musica: 'Música', portugues: 'Port.', lenguaarte: 'L. y arte', matcie: 'Mate y c.',
  matematica: 'Mate', ciencias: 'Cienc.', tecnologia: 'Tecno.', steam: 'STEAM', ef: 'E. F.', lengua: 'Lengua', historia: 'Hist.', biologia: 'Biol.' };
// Inicial: maestra de la mañana, educadora de la tarde, Inglés y Música; el último nivel suma referentes de la tarde.
// Primaria: maestra, Inglés, Portugués, Matemática, Ciencias y Tecnologías digitales.
const INI = (aula, vespertino, ingles) => ({ aula, vespertino, ingles, musica: 'Inés Rosas' });
const PRI = (aula, ingles, matematica, ciencias) => ({ aula, ingles, portugues: 'Fernanda Leal', matematica, ciencias, tecnologia: 'Rodrigo Paz' });
export const AREAS_GRUPO = {
  s1: INI('Camila Ferreira', 'Noelia Cabrera', 'Diego Acosta'),
  s2: INI('Daniela Pintos', 'Silvana Rocha', 'Diego Acosta'),
  s3: INI('Verónica Luna', 'Mariela Duarte', 'Diego Acosta'),
  s4: INI('Valeria Ortiz', 'Gabriela Techera', 'Carolina Núñez'),
  s5: { ...INI('Paula Giménez', 'Romina Falero', 'Carolina Núñez'), portugues: 'Fernanda Leal', lenguaarte: 'Cecilia Barrios', matcie: 'Alejandro Montes' },
  '1a': PRI('Marcela Díaz', 'Sofía Bentancor', 'Pablo Herrera', 'Elena Paredes'),
  '2a': PRI('Florencia Rey', 'Sofía Bentancor', 'Pablo Herrera', 'Elena Paredes'),
  '3a': PRI('Laura Méndez', 'Sofía Bentancor', 'Pablo Herrera', 'Martín Lagos'),
  '4a': PRI('Natalia Cuello', 'Andrea Sosa', 'Lorena Vázquez', 'Elena Paredes'),
  '5a': PRI('Ricardo Mena', 'Andrea Sosa', 'Lorena Vázquez', 'Elena Paredes'),
  '6a': PRI('Jorge Silva', 'Andrea Sosa', 'Lorena Vázquez', 'Martín Lagos')
};
// El veredicto: una escala fija y un texto libre
export const ESCALA = ['Muy bueno', 'Bueno', 'Regular'];
// Los alumnos de un curso, ordenados por apellido. La clave junta familia y nombre.
export function alumnosDeGrupo(familias, g) {
  return familias.flatMap(f => f.alumnos.filter(a => a.grupo === g).map(a => ({ k: f.id + ':' + a.nombre, nombre: a.nombre + ' ' + f.nombre.replace(/^Familia /, ''), familia: f.id })))
    .sort((a, b) => a.nombre.split(' ').slice(1).join(' ').localeCompare(b.nombre.split(' ').slice(1).join(' ')) || a.nombre.localeCompare(b.nombre));
}
const FRASES = {
  aula: ['Avanza muy bien en lectura y escritura. Participa con ganas.', 'Trabaja con orden y ayuda a sus compañeros.', 'Necesita reforzar las tablas; muestra esfuerzo.'],
  ingles: ['Comprende consignas orales y se anima a hablar.', 'Buen vocabulario; puede participar más en clase.', 'Le cuesta la escritura, pero mejora semana a semana.'],
  vespertino: ['Disfruta los talleres de la tarde y comparte con todos.', 'Se integra bien a las propuestas del turno.', 'Le cuesta el cansancio de la tarde; va mejorando.'],
  portugues: ['Entiende consignas sencillas y se anima a responder.', 'Buen vocabulario; puede participar más.', 'Le cuesta la pronunciación, pero se esfuerza.'],
  lenguaarte: ['Expresa sus ideas con dibujos y palabras.', 'Disfruta los cuentos y los trabajos plásticos.', 'Puede terminar con más calma sus producciones.'],
  matcie: ['Cuenta, compara y hace buenas preguntas.', 'Explora con curiosidad y registra lo que ve.', 'Necesita apoyo para ordenar cantidades.'],
  tecnologia: ['Resuelve los desafíos en equipo con creatividad.', 'Usa las herramientas con cuidado y paciencia.', 'Puede concentrarse más en la etapa de diseño.'],
  steam: ['Resuelve los desafíos en equipo con creatividad.', 'Arma y prueba sus proyectos con paciencia.', 'Puede concentrarse más en la etapa de diseño.'],
  ciencias: ['Hace buenas preguntas y registra sus observaciones.', 'Cumple con los experimentos y los explica bien.', 'Puede cuidar más la prolijidad del cuaderno.'],
  ef: ['Participa con entusiasmo y respeta las reglas del juego.', 'Muy buena actitud y trabajo en equipo.', 'Puede mejorar la constancia en los circuitos.'],
  musica: ['Canta con ganas y sigue el ritmo.', 'Disfruta los instrumentos y escucha a los demás.', 'Le cuesta esperar su turno en la ronda.'],
  matematica: ['Resuelve problemas con buen razonamiento.', 'Domina las operaciones; puede justificar más.', 'Necesita practicar ecuaciones.'],
  lengua: ['Escribe con claridad y lee con gusto.', 'Buena comprensión; puede cuidar la ortografía.', 'Le cuesta organizar sus textos.'],
  historia: ['Relaciona bien los procesos y las fechas.', 'Participa en los debates con buenos argumentos.', 'Puede estudiar con más constancia.'],
  biologia: ['Muy buen trabajo en el laboratorio.', 'Entiende los conceptos y los explica.', 'Debe entregar los informes a tiempo.']
};
// El boletín es una tarea de equipo con la plantilla de boletín. Dirección lo pide a todo el colegio;
// cada docente manda su parte y la revisa Dirección. Hay cursos en cada etapa:
// Sala 4 ya enviado; Sala 5 listo; 1° A con partes en distintas etapas; varios esperando a Dirección;
// 3° A espera la parte de Laura y Martín tiene Ciencias de 6° A devuelta.
function boletinInicial(familias) {
  const r = azarSemilla(23);
  const notas = {}, est = {}, hechas = {};
  const hace = hs => new Date(Date.now() - hs * 3600e3).toISOString();
  const doc = g => GRUPOS.find(x => x.id === g).docente;
  const DIR = 'Andrés Rivas';
  const cadena = () => [DIR];
  const cargar = (g, area, hasta = 1) => {
    const al = alumnosDeGrupo(familias, g);
    al.slice(0, Math.round(al.length * hasta)).forEach(a => { const i = Math.floor(r() * 3); notas[`${g}|${area}|${a.k}`] = { e: ESCALA[i], t: FRASES[area][i] }; });
  };
  // etapa: 'revisar' en el paso dado, o 'listo'
  const poner = (g, area, como, paso = 0) => {
    cargar(g, area);
    const ch = cadena(g, area), ent = hace(20 + Math.floor(r() * 30));
    if (como === 'listo') { const el = hace(1 + Math.floor(r() * 10)); est[`${g}|${area}`] = { etapa: 'listo', paso: ch.length, el, entregada: ent, ok: ch.map(q => ({ quien: q, el })) }; hechas[`${g}|${area}`] = el; }
    else { const p = Math.min(paso, ch.length - 1); est[`${g}|${area}`] = { etapa: 'revisar', paso: p, el: hace(2 + Math.floor(r() * 18)), entregada: ent, ok: ch.slice(0, p).map(q => ({ quien: q, el: hace(4) })) }; }
  };
  const todo = (g, como, paso) => Object.keys(AREAS_GRUPO[g]).forEach(area => poner(g, area, como, paso));
  ['s4', 's5'].forEach(g => todo(g, 'listo'));
  // 1° A: Inglés aprobado, Aula esperando a Dirección, Matemática a medio cargar
  poner('1a', 'ingles', 'listo'); poner('1a', 'aula', 'revisar', 0); cargar('1a', 'matematica', 0.5);
  todo('s3', 'revisar', 1);
  ['2a', '5a', 's1', 's2'].forEach(g => todo(g, 'revisar', 0));
  ['ingles', 'portugues', 'matematica', 'tecnologia'].forEach(area => poner('3a', area, 'revisar', 0));
  cargar('3a', 'ciencias', 0.4); cargar('3a', 'aula', 0.6);
  ['aula', 'ingles', 'portugues', 'matematica', 'tecnologia'].forEach(area => poner('6a', area, 'revisar', 0));
  cargar('6a', 'ciencias');
  est['6a|ciencias'] = { etapa: 'hacer', devuelta: { quien: DIR, texto: 'Te quedaron dos textos muy parecidos. ¿Los revisás?', el: hace(5) } };
  poner('4a', 'aula', 'revisar', 0); cargar('4a', 'ingles', 0.6); cargar('4a', 'tecnologia', 0.3);
  // Un boletín por grupo, cada uno por separado
  const recordados = { '4a|ingles': hace(5) }, entregados = { s4: { el: hace(1), avisoId: null } };
  const de = (o, g) => Object.fromEntries(Object.entries(o).filter(([k]) => k.startsWith(g + '|')));
  return Object.keys(AREAS_GRUPO).map(g => ({ id: 'tb-' + g, autor: 'direccion', titulo: 'Boletín 1er período · ' + GRUPOS.find(x => x.id === g).nombre, texto: 'Cada uno carga su área: una escala y un texto por alumno.', avisoId: null, vence: diaHabil(3), creada: hace(72),
    entrega: 'boletin', revisan: ['autor'], grupos: [g], para: [],
    notas: de(notas, g), est: de(est, g), hechas: de(hechas, g), recordados: de(recordados, g), entregados: entregados[g] ? { [g]: entregados[g] } : {} }));
}

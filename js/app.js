// Enterado: MVP de comunicación institucional (datos de prueba en la base de Neon, compartidos por los 4 perfiles).
// Navegación: barra inferior de 4 pestañas, hojas que suben, toasts arriba.
import { ICONO } from './iconos.js';
import { INSTITUCION, NIVELES, GRUPOS, USUARIOS, grupoPorId, nivelPorId, textoAlcance, gruposDeAlcance, isoDia, mesesCuota, constancia, turnosDe, diasAgenda, AREAS, AREAS_CORTO, AREAS_GRUPO, ESCALA, SECCIONES, RUTEO_TIPOS } from './datos.js';
import * as S from './estado.js';
import { iniciarSonido, sonar } from './sonido.js';
import { vibrar } from './haptica.js';
import { ajuste, cambiarAjuste, tema, cambiarTema } from './ajustes.js';
import * as P from './push.js';
import { pdfSimple, pdfBoletines } from './pdf.js';
import { xlsx } from './xlsx.js';

const raiz = document.getElementById('app');
// Secciones: cada tipo de pedido llega solo a las secciones que eligió Gestión
const areaU = () => S.areaDe(U);
const rut = k => S.ruteo()[k] || [];
const secTxt = s => SECCIONES[s] || '';
let U = null;          // usuario en sesión
let tab = null;        // pestaña actual
let nav = null;
const vista = {};      // estado de cada pantalla (mes del calendario, filtros…)

// ---------- Utilidades ----------
const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const LOC = 'es-UY';
const ZONA = 'America/Montevideo'; // las horas se muestran siempre en la hora del colegio
const fHora = iso => new Date(iso).toLocaleString(LOC, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: ZONA }).replace('.', '');
const deIso = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const hoyIso = () => isoDia(new Date());
const fDiaLargo = iso => deIso(iso).toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long' });
const fDiaCorto = iso => deIso(iso).toLocaleDateString(LOC, { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '').toLowerCase();
const fMes = d => d.toLocaleDateString(LOC, { month: 'long', year: 'numeric' });
const fMesCorto = id => deIso(id + '-01').toLocaleDateString(LOC, { month: 'long' });
const pesos = n => '$ ' + n.toLocaleString(LOC);
const pct = x => Math.round(x * 100) + '%';
const iniciales = n => n.split(' · ')[0].replace(/^Familia /, '').split(/\s+/).filter(p => /^\p{L}/u.test(p)).map(p => p[0]).slice(0, 2).join('').toUpperCase();
const COLORES = ['#8B6CF6', '#1FB59A', '#FF8A5B', '#1E2140', '#E2A91F', '#4A9FE8', '#E25A8C'];
const colorDe = s => COLORES[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORES.length];
const apellido = f => f.nombre.replace(/^Familia /, '');
const avFamilia = (f, grupo, t = 38) => { const al = f.alumnos.find(x => !grupo || x.grupo === grupo) || f.alumnos[0]; return avIni(`${al.nombre} ${apellido(f)}`, t, 'redondo'); };
const avIni = (nombre, t = 40, clase = '') => `<span class="av-ini ${clase}" style="--t:${t}px;--c:${colorDe(nombre)}">${esc(iniciales(nombre))}</span>`;

function hace(iso) {
  const min = Math.round((Date.now() - new Date(iso)) / 60000);
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ayer' : `hace ${d} días`;
}
const autorNombre = a => ({ direccion: 'Dirección', docente: 'Laura Méndez · 3° A', admin: 'Administración' }[a.autor] || a.autorNombre || 'Colegio');
const ACCION_TXT = { confirmar: 'Confirmar asistencia', autorizar: 'Autorizar', enterado: 'Marcar enterado', agendar: 'Elegir horario' };
// El botón amarillo de cada aviso: el mismo adentro y en la fila
const CTA_TXT = { enterado: 'Estoy enterado', autorizar: 'Autorizo', confirmar: 'Asisto', agendar: 'Elegir horario' };
const RESP_TXT = {
  confirmar: { si: 'Asisto', no: 'No asisto' },
  autorizar: { si: 'Autorizo', no: 'No autorizo' },
  enterado: { si: 'Enterado', no: 'No' },
  agendar: { si: 'Turno elegido', no: 'No' }
};

// Código de comunicación: todo es de uno de tres tipos, con un color y un ícono fijos.
// Lo urgente, la fecha o lo que pide (enterado, asistencia, autorización) no son tipos: van en la etiqueta y en el texto.
// Tres tipos, solo cambian color y código: Aviso naranja (megáfono), Mensaje verde (globo), Tarea violeta (documento).
// Las claves internas siguen siendo aviso / consulta / tramite.
const TIPO = { aviso: ['P', 'megafono', 'Aviso'], consulta: ['T', 'mensaje', 'Mensaje'], tramite: ['R', 'documento', 'Tarea'] };
// Retiro y Ausencia son avisos pre armados: el mismo color y la misma ficha que Aviso
TIPO.retiro = TIPO.aviso; TIPO.ausencia = TIPO.aviso; TIPO.compra = TIPO.aviso;
const fichaTipo = (k, t = 40) => ficha(TIPO[k][0], t, ICONO[TIPO[k][1]]);
// Aviso: lo que informa el colegio o Administración. Mensaje: una charla de ida y vuelta, la empiece quien la empiece.
// Tarea: alguien le pide algo concreto a otro (en los dos sentidos y entre el personal).
// Un mensaje es siempre Mensaje (aunque su tema sea un pedido o un documento): las tareas no van a la Bandeja
// Lo que va y viene en una conversación siempre es Mensaje (verde); los avisos son Avisos
const tipoConsulta = c => 'consulta';
function icoAviso(a, t = 40) { return fichaTipo('aviso', t); }

// ---------- Toast (aviso arriba) ----------
let toastT = null;
function toast(txt, ms = 2600) {
  let t = document.querySelector('.aviso');
  if (!t) { t = document.createElement('div'); t.className = 'aviso'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.innerHTML = `<span class="aviso-ok">${ICONO.check}</span><p>${esc(txt)}</p>`;
  requestAnimationFrame(() => t.classList.add('visible'));
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('visible'), ms);
}

// ---------- Hojas (modales que suben) ----------
let capaActual = null;
function abrirHoja(html, { alCerrar } = {}) {
  cerrarHoja(true);
  const capa = document.createElement('div');
  capa.className = 'capa';
  capa.innerHTML = `<div class="modal" role="dialog" aria-modal="true" tabindex="-1"><div class="hoja-asa"></div>${html}</div>`;
  capa.addEventListener('click', ev => { if (ev.target === capa) cerrarHoja(); });
  raiz.appendChild(capa);
  capa._alCerrar = alCerrar;
  requestAnimationFrame(() => { capa.classList.add('visible'); capa.querySelector('.modal').focus({ preventScroll: true }); });
  sonar('hojaAbre');
  capaActual = capa;
  return capa.querySelector('.modal');
}
function cerrarHoja(inmediato = false) {
  const capa = capaActual;
  if (!capa) return;
  capaActual = null;
  if (capa._alCerrar) capa._alCerrar();
  if (datosPendientes) setTimeout(datosNuevos, 0); // llegó algo nuevo mientras estaba abierta
  if (inmediato) { capa.remove(); return; }
  sonar('hojaCierra');
  capa.classList.remove('visible');
  setTimeout(() => capa.remove(), 260);
}
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') cerrarHoja(); });

// ---------- Pantallas ----------
function montar(html, { conNav = true, clase = '', barra = false } = {}) {
  const vieja = raiz.querySelector('.pantalla:not(.saliendo)');
  const p = document.createElement('main');
  p.className = `pantalla ${conNav ? 'con-nav' : ''} ${clase} entra`;
  p.innerHTML = (barra ? barraSuperior() : '') + html;
  if (vieja) { vieja.classList.add('saliendo'); setTimeout(() => vieja.remove(), 260); }
  raiz.insertBefore(p, nav && nav.parentNode === raiz ? nav : null);
  return p;
}

// Barra de arriba, solo en el Inicio: el logo redondo y el nombre del colegio a la izquierda, la campanita a la derecha.
// En el Legajo, la campanita va arriba a la derecha junto al engranaje. El resto de las pestañas no lleva barra.
// Si este teléfono no tiene las notificaciones activadas, la campanita lleva el puntito para invitar a activarlas.
const pushActivo = () => (P.maqueta ? ajuste('pushDemo') : ajuste('avisos') && P.permiso() === 'granted');
const botonCampana = () => `<button class="boton-ajustes campana" data-acc="notificaciones" aria-label="Notificaciones${pushActivo() ? '' : ', sin activar'}">${ICONO.campana}${pushActivo() ? '' : '<i class="punto-rojo"></i>'}</button>`;
function barraSuperior() {
  return `<div class="barra-sup"><span class="barra-sup-col">${avIni(INSTITUCION.nombre, 32)}<b>${esc(INSTITUCION.nombre)}</b></span>
    ${botonCampana()}</div>`;
}

// Pestañas por rol
const PESTANAS = {
  familia: [
    { id: 'inicio', txt: 'Inicio', ico: 'casa', ir: pantallaInicio },
    { id: 'aula', txt: 'Aula', ico: 'aula', ir: pantallaAulaFamilia },
    { id: 'pendientes', txt: 'Bandeja', ico: 'mensaje', ir: pantallaPendientes },
    { id: 'legajo', txt: 'Legajo', ico: 'perfil', ir: pantallaLegajo }
  ],
  docente: [
    { id: 'inicio', txt: 'Inicio', ico: 'casa', ir: pantallaInicio },
    { id: 'aula', txt: 'Mi aula', ico: 'aula', ir: pantallaAulaDocente },
    { id: 'pendientes', txt: 'Bandeja', ico: 'mensaje', ir: pantallaPendientes },
    { id: 'legajo', txt: 'Legajo', ico: 'perfil', ir: pantallaLegajo }
  ],
  // Todo el resto del equipo: Oficina en lugar de Aula. Comunicar, Seguimiento, Pagos y Recibos viven adentro
  direccion: [
    { id: 'inicio', txt: 'Inicio', ico: 'casa', ir: pantallaInicio },
    { id: 'oficina', txt: 'Oficina', ico: 'edificio', ir: pantallaOficina },
    { id: 'pendientes', txt: 'Bandeja', ico: 'mensaje', ir: pantallaPendientes },
    { id: 'legajo', txt: 'Legajo', ico: 'perfil', ir: pantallaLegajo }
  ],
  admin: [
    { id: 'inicio', txt: 'Inicio', ico: 'casa', ir: pantallaInicio },
    { id: 'oficina', txt: 'Oficina', ico: 'edificio', ir: pantallaOficina },
    { id: 'pendientes', txt: 'Bandeja', ico: 'mensaje', ir: pantallaPendientes },
    { id: 'legajo', txt: 'Legajo', ico: 'perfil', ir: pantallaLegajo }
  ]
};

function crearNav() {
  if (nav) nav.remove();
  const ps = PESTANAS[U.rol];
  nav = document.createElement('nav');
  nav.className = 'barra-nav';
  nav.style.setProperty('--n', ps.length);
  nav.classList.toggle('cinco', ps.length > 4);
  nav.setAttribute('aria-label', 'Secciones');
  nav.innerHTML = '<span class="nav-pastilla" aria-hidden="true"></span>' + ps.map(p => `
    <button class="nav-tab" data-tab="${p.id}">
      <span class="nav-ico">${ICONO[p.ico]}</span><span class="nav-txt">${p.txt}</span>
      ${p.id === 'pendientes' ? '<span class="nav-insignia roja" hidden></span>' : (p.id === 'aula' || p.id === 'oficina') && U.rol !== 'familia' ? '<span class="nav-insignia roja tareas" hidden></span>' : ''}
    </button>`).join('');
  nav.addEventListener('click', ev => {
    const b = ev.target.closest('.nav-tab');
    if (!b) return;
    if ((b.dataset.tab === 'aula' || b.dataset.tab === 'oficina' || b.dataset.tab === 'legajo') && tab === b.dataset.tab && (vista.aulaLista || vista.ofi || vista.aulaSub || vista.rep || vista.salasLista || vista.salaOfi || (vista.espPila || []).length)) { if (vista.salaOfi) vista.diaAbierto = null; vista.salasLista = false; vista.salaOfi = false; vista.sala = null; vista.aulaLista = false; vista.rep = false; vista.ofi = null; vista.aulaSub = null; vista.bolG = null; vista.espPila = []; sonar('pestana'); refrescar(); return; }
    if (b.dataset.tab === 'inicio' && tab === 'inicio' && (vista.diaAbierto || vista.verMes)) { vista.diaAbierto = null; vista.verMes = false; vista.sala = null; sonar('pestana'); pantallaInicio(); return; }
    sonar('pestana'); vibrar('tap');
    if (b.dataset.tab === tab) { const i = b.querySelector('.nav-ico'); i.classList.remove('rebota'); void i.offsetWidth; i.classList.add('rebota'); return; }
    irA(b.dataset.tab);
  });
  raiz.appendChild(nav);
}
function irA(id) {
  // Las herramientas que antes eran pestañas (Comunicar, Seguimiento, Pagos, Recibos) se abren dentro de Oficina
  const sub = OFI_HERRAMIENTAS[id] && U.rol !== 'docente' ? id : null;
  if (sub) id = 'oficina';
  const subAula = U.rol === 'docente' && AULA_HERRAMIENTAS[id] ? id : null;
  if (subAula) id = 'aula';
  const p = PESTANAS[U.rol].find(x => x.id === id) || PESTANAS[U.rol][0];
  if (p.id !== tab) { if (vista.salaOfi) vista.diaAbierto = null; vista.sala = null; vista.salaOfi = false; vista.salasLista = false; vista.aulaLista = false; vista.rep = false; vista.ofi = null; vista.aulaSub = null; vista.bolG = null; vista.busca = {}; vista.espPila = []; }
  if (sub) vista.ofi = sub;
  if (subAula) vista.aulaSub = { t: subAula };
  tab = p.id;
  const i = PESTANAS[U.rol].indexOf(p);
  nav.style.setProperty('--activa', i);
  nav.querySelectorAll('.nav-tab').forEach((b, k) => {
    const act = k === i;
    if (act && !b.classList.contains('activa')) { const ic = b.querySelector('.nav-ico'); ic.classList.remove('rebota'); void ic.offsetWidth; ic.classList.add('rebota'); }
    b.classList.toggle('activa', act);
    if (act) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  p.ir();
  insignias();
}
function refrescar() { const p = PESTANAS[U.rol].find(x => x.id === tab); if (p) { const sc = raiz.querySelector('.pantalla:not(.saliendo) .desplaza'); const y = sc ? sc.scrollTop : 0; p.ir(); const n = raiz.querySelector('.pantalla:not(.saliendo)'); if (n) { n.classList.remove('entra'); const sc2 = n.querySelector('.desplaza'); if (sc2) sc2.scrollTop = y; } } insignias(); }
let ultN = null;   // cuántas cosas esperaban la última vez: si pasa de algo a cero, se festeja
function insignias() {
  const bt = nav && nav.querySelector('.nav-insignia.tareas');
  if (bt) { const nt = itemsTareas().filter(x => x.punto).length; bt.hidden = !nt; bt.textContent = nt; }
  const b = nav && nav.querySelector('.nav-insignia.roja:not(.tareas)');
  if (!b) return;
  const n = itemsBandeja().filter(x => x.punto).length;
  if (n && b.hidden) { b.classList.remove('salta'); void b.offsetWidth; b.classList.add('salta'); }
  b.hidden = !n; b.textContent = n;
  if (ultN && !n) celebrar();
  ultN = n;
}
// La Bandeja quedó en cero: sonido de logro, racha del día y la ficha "Estás al día"
function celebrar() {
  const dias = S.sumarRacha(U.id);
  vista.celebra = true;
  setTimeout(() => { sonar('logro'); vibrar('exito'); toast(dias > 1 ? `¡Estás al día! Van ${dias} días seguidos` : '¡Estás al día!', 3000); }, 380);
}

// ---------- Bienvenida: cuenta (simulada) e inducción corta ----------
// Urpi, la mascota: reemplaza a la ficha azul con el check. Da un saltito y pestañea solo en reposo
const URPI_SVG = '<svg viewBox="2 0 196 196" aria-hidden="true"><g class="urpi-cuerpo"><g transform="translate(92 54) rotate(-38) scale(0.74)"><path d="M0 0 C-8 -9 -10 -27 -3 -44 C1 -46 6 -40 8 -30 C10 -18 6 -7 0 0Z" fill="#2F5FD6"></path></g><g transform="translate(108 54) scale(-1 1) rotate(-38) scale(0.7)"><path d="M0 0 C-8 -9 -10 -27 -3 -44 C1 -46 6 -40 8 -30 C10 -18 6 -7 0 0Z" fill="#2F5FD6"></path></g><g transform="translate(100 52) rotate(4) scale(1.02)"><path d="M0 0 C-8 -9 -10 -27 -3 -44 C1 -46 6 -40 8 -30 C10 -18 6 -7 0 0Z" fill="#4C7DF5"></path></g><path d="M86 60 Q100 50 114 60 Z" fill="#4C7DF5"></path><clipPath id="urpi139-cab"><path d="M180.00 120.00 L179.93 131.54 L179.73 137.56 L179.40 142.42 L178.94 146.63 L178.34 150.42 L177.60 153.86 L176.74 157.05 L175.73 160.00 L174.60 162.76 L173.32 165.33 L171.91 167.74 L170.36 170.00 L168.66 172.11 L166.83 174.09 L164.84 175.93 L162.71 177.64 L160.42 179.22 L157.97 180.68 L155.35 182.02 L152.56 183.24 L149.57 184.34 L146.38 185.32 L142.95 186.18 L139.26 186.93 L135.26 187.57 L130.88 188.08 L125.99 188.48 L120.36 188.77 L113.38 188.94 L100.00 189.00 L86.62 188.94 L79.64 188.77 L74.01 188.48 L69.12 188.08 L64.74 187.57 L60.74 186.93 L57.05 186.18 L53.62 185.32 L50.43 184.34 L47.44 183.24 L44.65 182.02 L42.03 180.68 L39.58 179.22 L37.29 177.64 L35.16 175.93 L33.17 174.09 L31.34 172.11 L29.64 170.00 L28.09 167.74 L26.68 165.33 L25.40 162.76 L24.27 160.00 L23.26 157.05 L22.40 153.86 L21.66 150.42 L21.06 146.63 L20.60 142.42 L20.27 137.56 L20.07 131.54 L20.00 120.00 L20.07 108.46 L20.27 102.44 L20.60 97.58 L21.06 93.37 L21.66 89.58 L22.40 86.14 L23.26 82.95 L24.27 80.00 L25.40 77.24 L26.68 74.67 L28.09 72.26 L29.64 70.00 L31.34 67.89 L33.17 65.91 L35.16 64.07 L37.29 62.36 L39.58 60.78 L42.03 59.32 L44.65 57.98 L47.44 56.76 L50.43 55.66 L53.62 54.68 L57.05 53.82 L60.74 53.07 L64.74 52.43 L69.12 51.92 L74.01 51.52 L79.64 51.23 L86.62 51.06 L100.00 51.00 L113.38 51.06 L120.36 51.23 L125.99 51.52 L130.88 51.92 L135.26 52.43 L139.26 53.07 L142.95 53.82 L146.38 54.68 L149.57 55.66 L152.56 56.76 L155.35 57.98 L157.97 59.32 L160.42 60.78 L162.71 62.36 L164.84 64.07 L166.83 65.91 L168.66 67.89 L170.36 70.00 L171.91 72.26 L173.32 74.67 L174.60 77.24 L175.73 80.00 L176.74 82.95 L177.60 86.14 L178.34 89.58 L178.94 93.37 L179.40 97.58 L179.73 102.44 L179.93 108.46Z"></path></clipPath><path d="M180.00 120.00 L179.93 131.54 L179.73 137.56 L179.40 142.42 L178.94 146.63 L178.34 150.42 L177.60 153.86 L176.74 157.05 L175.73 160.00 L174.60 162.76 L173.32 165.33 L171.91 167.74 L170.36 170.00 L168.66 172.11 L166.83 174.09 L164.84 175.93 L162.71 177.64 L160.42 179.22 L157.97 180.68 L155.35 182.02 L152.56 183.24 L149.57 184.34 L146.38 185.32 L142.95 186.18 L139.26 186.93 L135.26 187.57 L130.88 188.08 L125.99 188.48 L120.36 188.77 L113.38 188.94 L100.00 189.00 L86.62 188.94 L79.64 188.77 L74.01 188.48 L69.12 188.08 L64.74 187.57 L60.74 186.93 L57.05 186.18 L53.62 185.32 L50.43 184.34 L47.44 183.24 L44.65 182.02 L42.03 180.68 L39.58 179.22 L37.29 177.64 L35.16 175.93 L33.17 174.09 L31.34 172.11 L29.64 170.00 L28.09 167.74 L26.68 165.33 L25.40 162.76 L24.27 160.00 L23.26 157.05 L22.40 153.86 L21.66 150.42 L21.06 146.63 L20.60 142.42 L20.27 137.56 L20.07 131.54 L20.00 120.00 L20.07 108.46 L20.27 102.44 L20.60 97.58 L21.06 93.37 L21.66 89.58 L22.40 86.14 L23.26 82.95 L24.27 80.00 L25.40 77.24 L26.68 74.67 L28.09 72.26 L29.64 70.00 L31.34 67.89 L33.17 65.91 L35.16 64.07 L37.29 62.36 L39.58 60.78 L42.03 59.32 L44.65 57.98 L47.44 56.76 L50.43 55.66 L53.62 54.68 L57.05 53.82 L60.74 53.07 L64.74 52.43 L69.12 51.92 L74.01 51.52 L79.64 51.23 L86.62 51.06 L100.00 51.00 L113.38 51.06 L120.36 51.23 L125.99 51.52 L130.88 51.92 L135.26 52.43 L139.26 53.07 L142.95 53.82 L146.38 54.68 L149.57 55.66 L152.56 56.76 L155.35 57.98 L157.97 59.32 L160.42 60.78 L162.71 62.36 L164.84 64.07 L166.83 65.91 L168.66 67.89 L170.36 70.00 L171.91 72.26 L173.32 74.67 L174.60 77.24 L175.73 80.00 L176.74 82.95 L177.60 86.14 L178.34 89.58 L178.94 93.37 L179.40 97.58 L179.73 102.44 L179.93 108.46Z" fill="#2F5FD6"></path><g clip-path="url(#urpi139-cab)"><path d="M180.00 120.00 L179.93 131.54 L179.73 137.56 L179.40 142.42 L178.94 146.63 L178.34 150.42 L177.60 153.86 L176.74 157.05 L175.73 160.00 L174.60 162.76 L173.32 165.33 L171.91 167.74 L170.36 170.00 L168.66 172.11 L166.83 174.09 L164.84 175.93 L162.71 177.64 L160.42 179.22 L157.97 180.68 L155.35 182.02 L152.56 183.24 L149.57 184.34 L146.38 185.32 L142.95 186.18 L139.26 186.93 L135.26 187.57 L130.88 188.08 L125.99 188.48 L120.36 188.77 L113.38 188.94 L100.00 189.00 L86.62 188.94 L79.64 188.77 L74.01 188.48 L69.12 188.08 L64.74 187.57 L60.74 186.93 L57.05 186.18 L53.62 185.32 L50.43 184.34 L47.44 183.24 L44.65 182.02 L42.03 180.68 L39.58 179.22 L37.29 177.64 L35.16 175.93 L33.17 174.09 L31.34 172.11 L29.64 170.00 L28.09 167.74 L26.68 165.33 L25.40 162.76 L24.27 160.00 L23.26 157.05 L22.40 153.86 L21.66 150.42 L21.06 146.63 L20.60 142.42 L20.27 137.56 L20.07 131.54 L20.00 120.00 L20.07 108.46 L20.27 102.44 L20.60 97.58 L21.06 93.37 L21.66 89.58 L22.40 86.14 L23.26 82.95 L24.27 80.00 L25.40 77.24 L26.68 74.67 L28.09 72.26 L29.64 70.00 L31.34 67.89 L33.17 65.91 L35.16 64.07 L37.29 62.36 L39.58 60.78 L42.03 59.32 L44.65 57.98 L47.44 56.76 L50.43 55.66 L53.62 54.68 L57.05 53.82 L60.74 53.07 L64.74 52.43 L69.12 51.92 L74.01 51.52 L79.64 51.23 L86.62 51.06 L100.00 51.00 L113.38 51.06 L120.36 51.23 L125.99 51.52 L130.88 51.92 L135.26 52.43 L139.26 53.07 L142.95 53.82 L146.38 54.68 L149.57 55.66 L152.56 56.76 L155.35 57.98 L157.97 59.32 L160.42 60.78 L162.71 62.36 L164.84 64.07 L166.83 65.91 L168.66 67.89 L170.36 70.00 L171.91 72.26 L173.32 74.67 L174.60 77.24 L175.73 80.00 L176.74 82.95 L177.60 86.14 L178.34 89.58 L178.94 93.37 L179.40 97.58 L179.73 102.44 L179.93 108.46Z" transform="translate(0 -5)" fill="#4C7DF5"></path></g><clipPath id="urpi139-pan"><path d="M164.00 115.00 L163.95 124.13 L163.80 128.40 L163.56 131.77 L163.22 134.64 L162.78 137.18 L162.24 139.48 L161.60 141.58 L160.86 143.51 L160.03 145.31 L159.08 146.98 L158.04 148.53 L156.89 149.99 L155.63 151.34 L154.27 152.60 L152.79 153.77 L151.20 154.85 L149.48 155.86 L147.64 156.78 L145.66 157.62 L143.55 158.39 L141.27 159.08 L138.83 159.70 L136.19 160.24 L133.33 160.71 L130.20 161.10 L126.74 161.43 L122.83 161.68 L118.25 161.86 L112.43 161.96 L100.00 162.00 L87.57 161.96 L81.75 161.86 L77.17 161.68 L73.26 161.43 L69.80 161.10 L66.67 160.71 L63.81 160.24 L61.17 159.70 L58.73 159.08 L56.45 158.39 L54.34 157.62 L52.36 156.78 L50.52 155.86 L48.80 154.85 L47.21 153.77 L45.73 152.60 L44.37 151.34 L43.11 149.99 L41.96 148.53 L40.92 146.98 L39.97 145.31 L39.14 143.51 L38.40 141.58 L37.76 139.48 L37.22 137.18 L36.78 134.64 L36.44 131.77 L36.20 128.40 L36.05 124.13 L36.00 115.00 L36.05 105.87 L36.20 101.60 L36.44 98.23 L36.78 95.36 L37.22 92.82 L37.76 90.52 L38.40 88.42 L39.14 86.49 L39.97 84.69 L40.92 83.02 L41.96 81.47 L43.11 80.01 L44.37 78.66 L45.73 77.40 L47.21 76.23 L48.80 75.15 L50.52 74.14 L52.36 73.22 L54.34 72.38 L56.45 71.61 L58.73 70.92 L61.17 70.30 L63.81 69.76 L66.67 69.29 L69.80 68.90 L73.26 68.57 L77.17 68.32 L81.75 68.14 L87.57 68.04 L100.00 68.00 L112.43 68.04 L118.25 68.14 L122.83 68.32 L126.74 68.57 L130.20 68.90 L133.33 69.29 L136.19 69.76 L138.83 70.30 L141.27 70.92 L143.55 71.61 L145.66 72.38 L147.64 73.22 L149.48 74.14 L151.20 75.15 L152.79 76.23 L154.27 77.40 L155.63 78.66 L156.89 80.01 L158.04 81.47 L159.08 83.02 L160.03 84.69 L160.86 86.49 L161.60 88.42 L162.24 90.52 L162.78 92.82 L163.22 95.36 L163.56 98.23 L163.80 101.60 L163.95 105.87Z"></path></clipPath><path d="M164.00 115.00 L163.95 124.13 L163.80 128.40 L163.56 131.77 L163.22 134.64 L162.78 137.18 L162.24 139.48 L161.60 141.58 L160.86 143.51 L160.03 145.31 L159.08 146.98 L158.04 148.53 L156.89 149.99 L155.63 151.34 L154.27 152.60 L152.79 153.77 L151.20 154.85 L149.48 155.86 L147.64 156.78 L145.66 157.62 L143.55 158.39 L141.27 159.08 L138.83 159.70 L136.19 160.24 L133.33 160.71 L130.20 161.10 L126.74 161.43 L122.83 161.68 L118.25 161.86 L112.43 161.96 L100.00 162.00 L87.57 161.96 L81.75 161.86 L77.17 161.68 L73.26 161.43 L69.80 161.10 L66.67 160.71 L63.81 160.24 L61.17 159.70 L58.73 159.08 L56.45 158.39 L54.34 157.62 L52.36 156.78 L50.52 155.86 L48.80 154.85 L47.21 153.77 L45.73 152.60 L44.37 151.34 L43.11 149.99 L41.96 148.53 L40.92 146.98 L39.97 145.31 L39.14 143.51 L38.40 141.58 L37.76 139.48 L37.22 137.18 L36.78 134.64 L36.44 131.77 L36.20 128.40 L36.05 124.13 L36.00 115.00 L36.05 105.87 L36.20 101.60 L36.44 98.23 L36.78 95.36 L37.22 92.82 L37.76 90.52 L38.40 88.42 L39.14 86.49 L39.97 84.69 L40.92 83.02 L41.96 81.47 L43.11 80.01 L44.37 78.66 L45.73 77.40 L47.21 76.23 L48.80 75.15 L50.52 74.14 L52.36 73.22 L54.34 72.38 L56.45 71.61 L58.73 70.92 L61.17 70.30 L63.81 69.76 L66.67 69.29 L69.80 68.90 L73.26 68.57 L77.17 68.32 L81.75 68.14 L87.57 68.04 L100.00 68.00 L112.43 68.04 L118.25 68.14 L122.83 68.32 L126.74 68.57 L130.20 68.90 L133.33 69.29 L136.19 69.76 L138.83 70.30 L141.27 70.92 L143.55 71.61 L145.66 72.38 L147.64 73.22 L149.48 74.14 L151.20 75.15 L152.79 76.23 L154.27 77.40 L155.63 78.66 L156.89 80.01 L158.04 81.47 L159.08 83.02 L160.03 84.69 L160.86 86.49 L161.60 88.42 L162.24 90.52 L162.78 92.82 L163.22 95.36 L163.56 98.23 L163.80 101.60 L163.95 105.87Z" fill="#14172E"></path><g clip-path="url(#urpi139-pan)"><path d="M164.00 115.00 L163.95 124.13 L163.80 128.40 L163.56 131.77 L163.22 134.64 L162.78 137.18 L162.24 139.48 L161.60 141.58 L160.86 143.51 L160.03 145.31 L159.08 146.98 L158.04 148.53 L156.89 149.99 L155.63 151.34 L154.27 152.60 L152.79 153.77 L151.20 154.85 L149.48 155.86 L147.64 156.78 L145.66 157.62 L143.55 158.39 L141.27 159.08 L138.83 159.70 L136.19 160.24 L133.33 160.71 L130.20 161.10 L126.74 161.43 L122.83 161.68 L118.25 161.86 L112.43 161.96 L100.00 162.00 L87.57 161.96 L81.75 161.86 L77.17 161.68 L73.26 161.43 L69.80 161.10 L66.67 160.71 L63.81 160.24 L61.17 159.70 L58.73 159.08 L56.45 158.39 L54.34 157.62 L52.36 156.78 L50.52 155.86 L48.80 154.85 L47.21 153.77 L45.73 152.60 L44.37 151.34 L43.11 149.99 L41.96 148.53 L40.92 146.98 L39.97 145.31 L39.14 143.51 L38.40 141.58 L37.76 139.48 L37.22 137.18 L36.78 134.64 L36.44 131.77 L36.20 128.40 L36.05 124.13 L36.00 115.00 L36.05 105.87 L36.20 101.60 L36.44 98.23 L36.78 95.36 L37.22 92.82 L37.76 90.52 L38.40 88.42 L39.14 86.49 L39.97 84.69 L40.92 83.02 L41.96 81.47 L43.11 80.01 L44.37 78.66 L45.73 77.40 L47.21 76.23 L48.80 75.15 L50.52 74.14 L52.36 73.22 L54.34 72.38 L56.45 71.61 L58.73 70.92 L61.17 70.30 L63.81 69.76 L66.67 69.29 L69.80 68.90 L73.26 68.57 L77.17 68.32 L81.75 68.14 L87.57 68.04 L100.00 68.00 L112.43 68.04 L118.25 68.14 L122.83 68.32 L126.74 68.57 L130.20 68.90 L133.33 69.29 L136.19 69.76 L138.83 70.30 L141.27 70.92 L143.55 71.61 L145.66 72.38 L147.64 73.22 L149.48 74.14 L151.20 75.15 L152.79 76.23 L154.27 77.40 L155.63 78.66 L156.89 80.01 L158.04 81.47 L159.08 83.02 L160.03 84.69 L160.86 86.49 L161.60 88.42 L162.24 90.52 L162.78 92.82 L163.22 95.36 L163.56 98.23 L163.80 101.60 L163.95 105.87Z" transform="translate(0 3)" fill="#1E2140"></path></g><g class="urpi-ojos"><g class="urpi-parpado"><rect x="67.5" y="99" width="15" height="26" rx="7.5" fill="#FFF"></rect><rect x="117.5" y="99" width="15" height="26" rx="7.5" fill="#FFF"></rect></g></g><path d="M91 128 Q100 123 109 128 Q104 140 100 140 Q96 140 91 128Z" fill="#FFA53D"></path></g></svg>';
const marca = (t = 56, clase = '') => `<span class="marca urpi ${clase}" style="--t:${t}px" aria-hidden="true">${URPI_SVG}</span>`;
const ficha = (tipo, t, ico = '') => `<span class="ficha ficha-${tipo}" style="--t:${t}px">${ico}</span>`;
const LOGO_APPLE = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M16.4 12.7c0-2.4 2-3.5 2-3.6-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9s-1.8-.8-3-.8c-1.5 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3 .7c1.3 0 2.1-1.1 2.8-2.3.9-1.3 1.3-2.6 1.3-2.6s-2.5-1-2.5-3.7zM14.2 5.6c.6-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1.1.1 2.1-.6 2.8-1.4z"/></svg>';
const LOGO_GOOGLE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.6 12.2c0-.7-.1-1.3-.2-1.9H12v3.7h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z" fill="#4285F4"/><path d="M12 22c2.7 0 5-.9 6.6-2.5l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z" fill="#34A853"/><path d="M6.4 13.9a6 6 0 0 1 0-3.8V7.5H3.1a10 10 0 0 0 0 9z" fill="#FBBC05"/><path d="M12 6c1.5 0 2.8.5 3.8 1.5l2.8-2.8A10 10 0 0 0 3.1 7.5l3.3 2.6C7.2 7.8 9.4 6 12 6z" fill="#EA4335"/></svg>';
const icoChico = ico => ico.replace('<svg', '<svg width="15" height="15" style="vertical-align:-3px;margin-right:4px"');
const ROL_TXT = { docente: 'Docente de aula', direccion: 'Dirección', admin: 'Administración', familia: 'Familia' };
const SUB_INICIO = {
  familia: 'Todo lo del colegio de tus hijos, en un solo lugar.',
  docente: 'Avisos a las familias de tu grupo, con confirmación de lectura.',
  direccion: 'Comunicación con todas las familias, con seguimiento.',
  admin: 'Cuotas y recibos de cada familia, al día.'
};
let bienvenidaU = null;
function pantallaCuenta(u) {
  bienvenidaU = u;
  if (nav) { nav.remove(); nav = null; }
  montar(`
    <div class="inicio-barra">
      <button class="boton-icono" data-acc="a-perfiles" aria-label="Elegir otro perfil">${ICONO.atras}</button>
      <span class="inicio-perfil"><span class="av-ini" style="--c:${u.color}">${esc(iniciales(u.nombre))}</span>${esc(ROL_TXT[u.rol])}</span>
    </div>
    <div class="inicio-centro">
      <div class="inicio-fichas">
        <span class="pop" style="--del:0ms">${ficha('T', 22)}</span>
        <span class="pop" style="--del:60ms">${ficha('R', 22)}</span>
        <span class="pop" style="--del:120ms">${ficha('P', 22)}</span>
      </div>
      <div class="pop flota" style="--del:150ms">${marca(150)}</div>
      <div class="sube" style="--del:350ms">
        <h1 class="inicio-titulo">${logotipo('grande')}</h1>
        <p class="inicio-sub">${esc(SUB_INICIO[u.rol])}</p>
      </div>
    </div>
    <div class="botones sube" style="--del:500ms">
      <button class="boton boton-primario" data-acc="cuenta" data-id="crear">CREAR CUENTA</button>
      <button class="boton boton-secundario" data-acc="cuenta" data-id="entrar">YA TENGO CUENTA</button>
    </div>`, { conNav: false, clase: 'inicio' });
}
let modoCuenta = 'crear';
function abrirCuenta(modo) {
  modoCuenta = modo;
  const crear = modo === 'crear';
  abrirHoja(`<div class="guardar-hoja">
    <div class="guardar-maia pop">${marca(88, 'flota')}</div>
    <h2>${crear ? 'Creá tu cuenta' : 'Entrá a tu cuenta'}</h2>
    <p>${crear ? (U && U.rol === 'familia' && !SIN_MAIL ? 'Usá el mail al que te llegó la invitación. Con otro no se puede entrar.' : `Con la cuenta del colegio recibís los avisos en este teléfono y en la compu.`) : 'Usá la misma cuenta con la que la creaste.'}</p>
    <button class="boton boton-apple" data-acc="cuenta-ok">${LOGO_APPLE}Continuar con Apple</button>
    <button class="boton boton-google" data-acc="cuenta-ok">${LOGO_GOOGLE}Continuar con Google</button>
    <button class="boton boton-secundario" data-acc="cuenta-ok">${ICONO.enviar}Con mi correo</button>
    <div class="guardar-ya"><span>${crear ? '¿Ya tenés cuenta?' : '¿Todavía no tenés cuenta?'}</span><button class="guardar-entrar" data-acc="cuenta-cambia" data-id="${crear ? 'entrar' : 'crear'}">${crear ? 'Entrar' : 'Crear una'}</button></div>
    <p class="guardar-nota">Es una demo: no se crea ninguna cuenta de verdad.</p>
  </div>`);
}

// Inducción por perfil: se aprende haciendo, con los datos reales de la demo (como el primer nivel de HUMAIA).
// Un paso con "hacer" muestra una acción de verdad; el botón de abajo dice "Lo hago después" hasta que la hacés.
function pasosInduccion(u) {
  const fila = (tipo, ico, b, s, der, del) => `<div class="rk-fila sube" style="--del:${del}ms">${ficha(tipo, 40, ico)}<span class="rk-txt"><b>${esc(b)}</b><small>${esc(s)}</small></span>${der}</div>`;
  const nombre = u.rol === 'familia' ? u.cargo.split(' y ')[0] + ' y ' + u.cargo.split(' y ')[1].split(' ')[0] : u.nombre.split(' ')[0];
  const fin = (titulo, txt) => ({ fin: titulo, finTxt: txt });
  // Recordar a quienes faltan en un aviso real (maestra y Dirección)
  const pasoRecordar = (avisoId, grupos, txt, ok) => {
    const a = S.aviso(avisoId);
    const seg = S.seguimiento(a, grupos);
    return {
      txt, ok,
      vis: `<div class="onb-centro estirado">
        <div class="rk-fila sube" style="--del:120ms">${icoAviso(a)}<span class="rk-txt"><b>${esc(a.titulo)}</b><small>${esc(textoAlcance(a.alcance))} · ${esc(hace(a.fecha))}</small></span></div>
        <div class="tarjeta-gris estirada sube" style="--del:200ms"><div class="det-dato"><i>${ICONO.ojo}</i>Lo vieron ${seg.leyeron}/${seg.total} · Respondieron ${seg.respondieron}/${seg.total}</div></div>
        <div class="centro-chico sube onb-accion" style="--del:300ms"><button class="mini-boton" data-onb="hacer">Recordar a ${seg.faltan.length} familias</button></div></div>`,
      hacer: cont => {
        S.recordar(a.id, seg.faltan.length);
        cont.querySelector('.onb-accion').innerHTML = `<span class="rk-estado bien">${ICONO.check}Recordatorio enviado a ${seg.faltan.length} familias</span>`;
        sonar('fija');
      }
    };
  };
  if (u.rol === 'familia') {
    const f = S.familia(u.familia);
    const a = S.aviso('a2');
    const al = f.alumnos.find(x => x.grupo === a.alcance.id);
    const ya = (S.lectura(a.id, f.id) || {}).resp;
    return [
      { hola: `¡Hola, ${nombre}! Te muestro cómo funciona, con lo tuyo de verdad.` },
      { txt: 'Estos son tus hijos. Te llega lo de sus grupos y lo de todo el colegio.', vis: `<div class="onb-centro estirado"><div class="hijos">${f.alumnos.map((x, k) => { const g = grupoPorId(x.grupo); return `<div class="hijo pop" style="--del:${160 + k * 120}ms">${avIni(`${x.nombre} ${apellido(f)}`, 42)}<div><b>${esc(x.nombre)}</b><small>${esc(g.nombre)} · ${esc(g.docente)}</small></div></div>`; }).join('')}</div></div>` },
      { txt: 'Activá los avisos. Lo urgente te suena siempre; lo demás te llega sin ruido.', ok: 'Listo. Si pasa algo urgente, te enterás al momento.',
        vis: `<div class="onb-centro estirado">
          <button class="interruptor-fila sube" style="--del:140ms" role="switch" aria-checked="false" data-onb="hacer" data-sin-sonido>${ICONO.campana.replace('<svg', '<svg width="20" height="20"')} Avisos en este teléfono<span class="interruptor"><i></i></span></button>
          ${fila('P', ICONO.megafono, 'Avisos urgentes', 'Suenan aunque el teléfono esté en silencio', '', 220)}
          ${fila('P', ICONO.megafono, 'Los demás avisos', 'Llegan sin sonido y quedan en tu Bandeja', '', 300)}</div>`,
        hacer: cont => { const b = cont.querySelector('[data-onb]'); b.setAttribute('aria-checked', 'true'); sonar('interruptor', true); } },
      { txt: `Probá ahora: ${grupoPorId(a.alcance.id).docente.split(' ')[0]} pide la autorización para la salida de ${al.nombre}.`, ok: `¡Listo! ${grupoPorId(a.alcance.id).docente.split(' ')[0]} ya lo ve. Así de fácil es todo acá.`, hecho: !!ya,
        vis: `<div class="onb-centro estirado">
          <div class="rk-fila sube onb-fila" style="--del:140ms">${icoAviso(a)}<span class="rk-txt"><b>${esc(a.titulo)}</b><small>${esc(al.nombre)} · ${esc(cap(fDiaCorto(a.evento.dia)))} · ${esc(a.evento.hora)}</small></span>
            <span class="onb-accion">${ya ? `<span class="rk-estado bien">${ICONO.check}${PASADO.autorizar}</span>` : '<button class="mini-boton" data-onb="hacer">Autorizo</button>'}</span></div>
          <p class="nota sube" style="--del:260ms">Lo que pide una respuesta, lo respondés con un toque.</p></div>`,
        hacer: cont => {
          S.responder(a.id, f.id, 'si');
          cont.querySelector('.onb-accion').innerHTML = `<span class="rk-estado bien">${ICONO.check}Autorizo</span>`;
          const r = cont.querySelector('.onb-fila'); r.classList.remove('sube'); r.classList.add('late-fila');
          sonar('sello');
        } },
      fin('Listo, ya estás adentro', 'Todo llega a tu Bandeja: lo urgente arriba, y cuando respondés todo, quedás al día.')
    ];
  }
  if (u.rol === 'docente') return [
    { hola: `¡Hola, ${nombre}! Acá hablás con las familias de tu grupo, sin grupos de WhatsApp.` },
    { txt: 'Todo lo que pasa en Comunica es de uno de estos tres tipos. En Mi aula publicás avisos solo para tu grupo.', vis: `<div class="onb-centro">
        <div class="fila-fichas grande">${['aviso', 'consulta', 'tramite'].map((k, i) => `<span class="pop con-nombre" style="--del:${160 + i * 90}ms">${fichaTipo(k, 72)}<b>${TIPO[k][2]}</b></span>`).join('')}</div>
        <div class="tarjeta-gris sube" style="--del:460ms"><p>Aviso: lo que informa el colegio. Mensaje: una charla de ida y vuelta. Tarea: algo que alguien le pide a otro.</p></div></div>` },
    pasoRecordar('a2', u.grupos, 'Probá: a la salida al museo le faltan autorizaciones. Recordales con un toque.', 'Listo. Les llega solo a las que faltan, y vos lo seguís en Mi aula.'),
    fin('Listo, a comunicar', 'Tu grupo ya te está esperando.')
  ];
  if (u.rol === 'direccion') return [
    { hola: `¡Hola, ${nombre}! Desde acá hablás con todas las familias.` },
    { txt: 'Elegís a quién le llega cada aviso: a todo el colegio, a un nivel o a un grupo.', vis: `<div class="onb-centro estirado">
        ${fila('R', ICONO.edificio, 'Todo el colegio', `${S.estado().familias.length} familias`, '', 140)}
        ${fila('T', ICONO.grupo, 'Un nivel', 'Inicial, Primaria o Secundaria', '', 220)}
        ${fila('P', ICONO.aula, 'Un grupo', 'Por ejemplo, 3° A', '', 300)}</div>` },
    pasoRecordar('a1', null, 'Probá: el aviso del paro todavía no lo leyó todo el colegio. Recordales.', 'Listo. Les llega solo a quienes faltan. Esto lo ves debajo de cada aviso, en Ver a cada persona.'),
    fin('Listo, a comunicar', 'Un solo canal oficial para todo el colegio.')
  ];
  // Administración: registrar un pago real del mes
  const meses = mesesCuota();
  const pago = S.pagosDelMes(meses[meses.length - 1].id).find(p => p.estado !== 'pagado' && p.familia !== 'f-pereira');
  const fam = S.familia(pago.familia);
  return [
    { hola: `¡Hola, ${nombre}! Acá llevás las cuotas y los recibos de cada familia.` },
    { txt: `Probá: ${fam.nombre} pagó la cuota por transferencia. Registralo.`, ok: 'Listo. El recibo ya le llegó a su Legajo, sin planillas ni correos.',
      vis: `<div class="onb-centro estirado">
        <div class="rk-fila sube" style="--del:140ms">${avFamilia(fam, null, 40)}<span class="rk-txt"><b>${esc(fam.nombre)}</b><small>Cuota de ${esc(fMesCorto(pago.mes))} · ${esc(pesos(pago.monto))}</small></span><span class="onb-accion"><button class="mini-boton" data-onb="hacer">Registrar</button></span></div>
        <p class="nota sube" style="--del:260ms">Cada pago genera su recibo y le llega a la familia.</p></div>`,
      hacer: cont => {
        const p = S.registrarPago(pago.id, 'Transferencia');
        cont.querySelector('.onb-accion').innerHTML = `<span class="rk-estado bien">${ICONO.check}Recibo ${p.recibo}</span>`;
        sonar('sello');
      } },
    fin('Listo, todo en orden', 'Las cuentas claras, sin planillas sueltas.')
  ];
}
function pantallaInduccion(u) {
  const pasos = pasosInduccion(u);
  const N = pasos.length;
  const el = montar(`
    <div class="onb-barra">
      <button class="boton-icono volver" aria-label="Volver">${ICONO.atras}</button>
      <div class="progreso" role="progressbar" aria-valuemin="0" aria-valuemax="${N - 1}"><span></span></div>
    </div>
    <div class="onb-paso"></div>
    <div class="onb-pie"><button class="boton boton-primario seguir"></button></div>`, { conNav: false, clase: 'onboarding' });
  const barra = el.querySelector('.onb-barra');
  const progEl = el.querySelector('.progreso');
  const prog = progEl.querySelector('span');
  const paso = el.querySelector('.onb-paso');
  const btn = el.querySelector('.seguir');
  const reducido = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let i = 0, hojaActual = null;
  const contenido = p => {
    if (p.hola) return `<div class="onb-centro"><div class="pop flota" style="--del:40ms">${marca(150)}</div><div class="burbuja burbuja-centro globo" style="--del:140ms">${esc(p.hola)}</div></div>`;
    if (p.fin) return `<div class="onb-centro"><div class="pop">${marca(120)}</div><h2 class="titulo-grande sube" style="--del:120ms">${esc(p.fin)}</h2><p class="texto-centro sube" style="--del:200ms">${esc(p.finTxt)}</p></div>`;
    return `<div class="maia-fila sube">${marca(64, 'flota')}<div class="burbuja globo">${esc(p.hecho && p.ok ? p.ok : p.txt)}</div></div>${p.vis}`;
  };
  // El texto de la burbuja se va escribiendo (ya ocupa su lugar: nada salta)
  function tipear(globo) {
    if (!globo || reducido || typeof requestAnimationFrame !== 'function') return;
    const texto = globo.textContent;
    const ya = document.createElement('span'), falta = document.createElement('span');
    falta.className = 'tipeo-falta';
    globo.replaceChildren(ya, falta);
    let k = 0;
    const porLetra = Math.max(9, Math.min(22, 900 / texto.length));
    const t0 = performance.now() + 200;
    const tic = ahora => {
      if (!globo.isConnected) return;
      const n = Math.max(0, Math.min(texto.length, Math.floor((ahora - t0) / porLetra)));
      if (n !== k) { k = n; ya.textContent = texto.slice(0, k); falta.textContent = texto.slice(k); }
      if (k < texto.length) requestAnimationFrame(tic);
    };
    ya.textContent = ''; falta.textContent = texto;
    requestAnimationFrame(tic);
  }
  // Botón de abajo: mientras falta la acción del paso, invita a hacerla después
  function boton() {
    const p = pasos[i];
    const espera = p.hacer && !p.hecho;
    btn.className = `boton ${espera ? 'boton-fantasma' : 'boton-primario'} seguir`;
    btn.textContent = espera ? 'LO HAGO DESPUÉS' : i === N - 1 ? 'EMPEZAR' : 'CONTINUAR';
  }
  function pintar(dir = 0) {
    barra.classList.toggle('oculta', i === 0 || i === N - 1);
    prog.style.transform = `scaleX(${(i / (N - 1)).toFixed(3)})`;
    progEl.setAttribute('aria-valuenow', String(i));
    if (dir) sonar('paso', i);
    if (dir > 0 && i > 0 && i < N - 1) { progEl.classList.remove('avanza'); void progEl.offsetWidth; progEl.classList.add('avanza'); }
    const hoja = document.createElement('div');
    hoja.className = 'onb-hoja';
    hoja.innerHTML = contenido(pasos[i]);
    const vieja = hojaActual;
    hojaActual = hoja;
    paso.appendChild(hoja);
    if (vieja) {
      if (reducido || !dir) vieja.remove();
      else {
        vieja.classList.add('saliendo', dir > 0 ? 'sale-izq' : 'sale-der');
        hoja.classList.add(dir > 0 ? 'entra-der' : 'entra-izq');
        setTimeout(() => vieja.remove(), 240);
      }
    }
    tipear(hoja.querySelector('.burbuja'));
    boton();
    if (i === N - 1) { btn.classList.remove('aparece'); void btn.offsetWidth; btn.classList.add('aparece'); }
  }
  // La acción de verdad del paso: se hace, suena, la burbuja lo celebra y aparece CONTINUAR
  paso.addEventListener('click', ev => {
    const b = ev.target.closest('[data-onb]');
    const p = pasos[i];
    if (!b || !p.hacer || p.hecho) return;
    ev.stopPropagation();
    p.hecho = true;
    p.hacer(hojaActual);
    vibrar('exito');
    const globo = hojaActual.querySelector('.burbuja');
    if (globo && p.ok) { globo.textContent = p.ok; globo.classList.remove('globo'); void globo.offsetWidth; globo.classList.add('globo'); tipear(globo); }
    boton(); btn.classList.remove('aparece'); void btn.offsetWidth; btn.classList.add('aparece');
  });
  btn.addEventListener('click', () => {
    if (i < N - 1) { i++; pintar(1); return; }
    P.pedirPermiso(u.id); // momento natural, como en HUMAIA: al terminar de entrar
    sonar('ascenso'); S.marcarBienvenida(u.id); S.entrar(u.id); bienvenidaU = null; iniciarSesion();
  });
  el.querySelector('.volver').addEventListener('click', () => { if (i > 0) { i--; pintar(-1); } });
  pintar();
}

// ---------- Entrada (login simulado) ----------
function pantallaEntrada() {
  if (nav) { nav.remove(); nav = null; }
  montar(`
    <div class="entrada-cab sube">
      ${logotipo('grande')}
      <p>Avisos del colegio con prioridad, agenda de los próximos días y confirmación de lectura.</p>
      <span class="entrada-inst">${ICONO.edificio.replace('<svg', '<svg width="16" height="16"')} ${esc(INSTITUCION.nombre)} · demo</span>
    </div>
    <p class="etiqueta" style="margin:4px 2px 0">ENTRAR COMO</p>
    <div class="perfiles">
      ${USUARIOS.map((u, k) => `
        <button class="perfil-op sube" style="--del:${80 + k * 50}ms" data-acc="entrar" data-id="${u.id}">
          <span class="av-ini" style="--t:48px;--c:${u.color}">${esc(iniciales(u.nombre))}</span>
          <div><b>${esc(u.etiqueta || { docente: 'Docente de aula', direccion: 'Dirección', admin: 'Administración', familia: 'Familia' }[u.rol])}</b>
          <small>${esc(u.nombre)} · ${esc(u.desc)}</small></div>
          <span class="ajuste-chev">${ICONO.chevron}</span>
        </button>`).join('')}
    </div>
    <p class="entrada-pie">${P.maqueta ? 'Maqueta con datos inventados. Lo que hagas queda solo en este navegador.' : 'Es una demo con datos inventados. Lo que hagas lo ven todos los que entran a la demo.'}</p>
  `, { conNav: false, clase: 'entrada' });
}
function logotipo(clase = '') {
  return `<span class="logotipo ${clase}" aria-label="Enterado"><span>enter</span><span class="logo-res">ado${ICONO.check}</span></span>`;
}

// ---------- Inicio: lo que necesita de vos, tu semana y lo último ----------
// Reemplaza a la Agenda como primera pestaña. Arriba, el saludo con cuántas cosas te esperan; después la
// semana (la misma casilla del calendario, en una fila; el mes completo queda a un toque) y "Para vos"
// (máx. 3, se responden desde la fila). Todo lo demás vive en la Bandeja y en cada pestaña.
function saludo() {
  const h = new Date().getHours();
  return h < 6 ? 'Buenas noches' : h < 13 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
}
const nombreSaludo = u => (u.rol === 'familia' && u.cargo ? u.cargo : u.nombre).split(' ')[0];
function semanaHtml() {
  const h = new Date();
  const lunes = new Date(h.getFullYear(), h.getMonth(), h.getDate()); // los próximos 7 días, empezando hoy
  const porDia = {};
  for (const a of eventosPara(U)) (porDia[a.evento.dia] = porDia[a.evento.dia] || []).push(a);
  const hoyI = hoyIso();
  const celdas = Array.from({ length: 7 }, (_, k) => {
    const d = new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + k);
    const iso = isoDia(d);
    const es = porDia[iso] || [];
    const clase = iso === hoyI ? 'actual' : iso < hoyI ? 'bloqueado' : es.length ? 'hecho' : 'abierto';
    const pie = es.length && iso > hoyI ? `<span class="cal-sellos" aria-hidden="true">${es.slice(0, 3).map(() => '<i></i>').join('')}</span>` : '';
    const punto = es.length && iso <= hoyI ? ' en-curso' : '';
    return `<button class="cal-dia ${clase}${punto}" style="--k:${k}" data-acc="dia" data-id="${iso}" aria-label="${esc(fDiaLargo(iso))}${es.length ? `, ${es.length} ${es.length === 1 ? 'actividad' : 'actividades'}` : ''}"><b>${d.getDate()}</b>${pie}</button>`;
  });
  const hoyEvs = porDia[hoyI] || [];
  return { html: `<div class="cal semana ${vista.semEntra ? '' : 'entra'}" style="--cols:7">${Array.from({ length: 7 }, (_, k) => `<span class="cal-cabeza">${['DO', 'LU', 'MA', 'MI', 'JU', 'VI', 'SA'][(h.getDay() + k) % 7]}</span>`).join('')}${celdas.join('')}</div>`, hoy: hoyEvs };
}
function pantallaInicio() {
  if (vista.diaAbierto) { pantallaDia(); return; }
  if (vista.verMes) { pantallaAgenda(); return; }
  const arriba = new Set(avisosDestacados().map(a => a.id));
  const todos = itemsBandeja().filter(x => x.punto);
  const n = todos.filter(x => !arriba.has(x.avisoId)).length;
  // Para vos: lo más reciente, avisos, mensajes y tareas juntos (en Aula/Oficina y Bandeja van separados)
  const fecha = x => (x.t ? new Date(x.t).getTime() : Infinity);
  const pide = [...itemsBandeja(), ...itemsTareas()].filter(x => !arriba.has(x.avisoId)).sort((x, y) => fecha(y) - fecha(x)).slice(0, 3);
  const sem = semanaHtml();
  const sub = sem.hoy.length ? `Hoy: ${sem.hoy.map(a => a.titulo + (a.evento.hora ? ' · ' + a.evento.hora : '')).join(', ')}` : 'Hoy no hay nada en la agenda';
  const dias = S.rachaHoy(U.id);
  const hoyD = new Date();
  // El + del Inicio: Aviso, Mensaje o Tarea, cada uno con lo que ya permite tu rol
  const masInicio = puede('aviso') || puede('mensaje') || (U.rol !== 'familia' && puede('tarea'));
  montar(`
    <div class="desplaza">
      <header class="mundo-tarjeta inicio-tarjeta">
        <div><span class="mundo-etiqueta">${esc(hoyD.toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase())}</span><b>${esc(saludo())}, ${esc(nombreSaludo(U))}</b><span class="mundo-sub">${esc(sub)}</span></div>
        ${dias > 1 ? `<div class="mundo-acciones"><span class="mundo-avance" aria-label="${dias} días seguidos al día">${dias} días</span></div>` : ''}
      </header>
      ${ticketDestacado()}
      <div class="seccion">Próximos 7 días <button class="ver-todos" data-acc="ver-mes">Ver el mes</button></div>
      ${sem.html}
      ${!pide.length && arriba.size ? '' : `<p class="seccion">Para vos${n ? ` <b>${n}</b>` : ''}</p>`}
      ${!pide.length && arriba.size ? '' : pide.length ? `<div class="lista">${pide.map(x => x.html).join('')}</div>${n > 3 ? `<div class="centro-chico"><button class="ver-todos" data-acc="ir-bandeja">Ver las ${todos.length} en la Bandeja</button></div>` : ''}`
        : `<div class="todo-listo"><span class="sello-ok">${ICONO.check}</span><b>Estás al día</b><p>${dias > 1 ? `Van ${dias} días seguidos sin nada pendiente.` : 'No queda nada por responder ni por leer.'}</p></div>`}
      <div style="height:${masInicio ? 80 : 12}px"></div>
    </div>
    ${masInicio ? `<button class="boton-publicar redondo" data-acc="nuevo-inicio" aria-label="Nuevo">${ICONO.mas}</button>` : ''}`, { clase: 'inicio', barra: true });
  iniciarCarrusel();
  vista.semEntra = true;
  vista.recien = null;
}

// ---------- Avisos destacados: la tarjeta bajo la bienvenida ----------
// Los ve quien recibe el aviso hasta que responde con su botón o pasa la fecha. Si hay varios, pasan de a uno
// (se deslizan con el dedo o solos cada 6 s), del más próximo al más lejano, con los puntitos de HUMAIA debajo.
function avisosDestacados() {
  if (U.rol !== 'familia') return [];
  const hoy = hoyIso();
  const l = avisosPara().filter(a => a.destacado && a.accion && !respuestaFamilia(a) && !(a.evento && a.evento.dia < hoy));
  return l.sort((a, b) => ((a.evento ? a.evento.dia + (a.evento.hora || '') : '9') ).localeCompare(b.evento ? b.evento.dia + (b.evento.hora || '') : '9'));
}
function ticketDestacado() {
  const l = avisosDestacados();
  if (!l.length) return '';
  if (l.length === 1) return tarjetaDestacada(l[0]);
  return `<div class="dest-carrusel" aria-roledescription="carrusel">${l.map(tarjetaDestacada).join('')}</div>
    <div class="dest-puntos"><div class="mapa-puntos">${l.map((a, k) => `<button class="mapa-punto" data-acc="dest-ir" data-i="${k}" aria-label="Destacado ${k + 1} de ${l.length}"></button>`).join('')}<span class="mapa-gusano"></span></div></div>`;
}
// Mueve el carrusel a una tarjeta y el puntito oscuro con él
function destIr(k, suave = true) {
  const c = document.querySelector('.pantalla:not(.saliendo) .dest-carrusel');
  if (!c) return;
  const n = c.children.length; k = ((k % n) + n) % n;
  const x = k * destPaso(c);
  if (c.scrollTo) c.scrollTo({ left: x, behavior: suave ? 'smooth' : 'auto' }); else c.scrollLeft = x;
  destPunto(k);
}
const destPaso = c => (c.children.length > 1 ? c.children[1].offsetLeft - c.children[0].offsetLeft : c.clientWidth) || 1;
const destActual = c => Math.round(c.scrollLeft / destPaso(c));
function destPunto(k) { const g = document.querySelector('.pantalla:not(.saliendo) .dest-puntos .mapa-gusano'); if (g) g.style.transform = `translateX(${k * 22}px)`; }
let destTimer = null;
function iniciarCarrusel() {
  clearInterval(destTimer); destTimer = null;
  const c = document.querySelector('.pantalla:not(.saliendo) .dest-carrusel');
  if (!c) return;
  let quieto = false;
  const parar = () => { quieto = true; clearInterval(destTimer); destTimer = null; };
  c.addEventListener('pointerdown', parar, { passive: true });
  c.addEventListener('touchstart', parar, { passive: true });
  c.addEventListener('scroll', () => destPunto(destActual(c)), { passive: true });
  const reducido = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducido) return;
  destTimer = setInterval(() => {
    if (quieto || !c.isConnected) { clearInterval(destTimer); destTimer = null; return; }
    if (document.hidden) return;
    destIr(destActual(c) + 1);
  }, 6000);
}
function tarjetaDestacada(a) {
  const ev = a.evento;
  const cuando = variosDias(a) ? diasTxt(a) : ev ? fDiaCorto(ev.dia) + (ev.hora ? ' · ' + ev.hora : '') : '';
  const sub = ev ? [ev.lugar, textoAlcance(a.alcance)].filter(Boolean).join(' · ') : textoAlcance(a.alcance);
  return `<div class="cal-ticket destacado" data-acc="aviso" data-id="${a.id}" role="button" tabindex="0" aria-label="Aviso importante: ${esc(a.titulo)}">
    <span class="tk-maia">${ICONO.megafono}</span>
    <span class="tk-t"><small>Importante${cuando ? ' · ' + esc(cuando) : ''}</small><b>${esc(a.titulo)}</b><span>${esc(sub)}</span></span>
    <button class="tk-x2" ${accResp(a)} data-id="${a.id}">${RESP_CORTA[a.accion]}</button>
  </div>`;
}

// ---------- Agenda: el calendario (mes, casillas y una línea de ayuda) ----------
// Los avisos de cuotas los ven la familia, quien los mandó y quien tiene "Ver cuotas y recibos" en Gestión > Roles
const veCobro = a => !(a.cobro || a.recibo) || !U || U.rol === 'familia' || a.autorId === U.id || puede('pagos');
const avisosPara = () => S.avisosPara(U).filter(veCobro), avisosTodos = () => S.avisosOrdenados().filter(veCobro);
function diasForma(r) {
  if (!esAus(r) || !r.hasta || r.hasta <= r.dia) return [r.dia];
  const l = [], d = deIso(r.dia);
  for (let k = 0; k < 92; k++) { const iso = isoDia(new Date(d.getFullYear(), d.getMonth(), d.getDate() + k)); if (iso > r.hasta) break; l.push(iso); }
  return l;
}
function eventosPara(u) {
  // Cada aviso va al calendario de quien lo manda y de quien está en su Para (las familias elegidas o las personas del equipo).
  // Los docentes ven además todo lo que se manda a sus grupos
  const lista = avisosPara().filter(a => u.rol === 'familia' || u.rol === 'docente' || S.eqIds(a).includes(u.id) || autorAviso(a) === u.id);
  const tareas = S.tareasPara(u).filter(t => t.vence).flatMap(t => itemsTarea(t).map(x => ({ id: x.id, titulo: x.txt, evento: { dia: t.vence, hora: t.venceHora || '' }, tareaItem: x })));
  // Retiro, Ausencia y Compra: en el calendario de quien lo mandó y de quien lo recibe (el Para). La ausencia, en cada día de Desde a Hasta
  const formas = S.estado().avisos.filter(r => r.forma && r.dia && (S.esMio(r, u) || S.tocaRetiro(r, u)))
    .flatMap(r => diasForma(r).map(dia => ({ id: r.id, titulo: tituloPre(r), evento: { dia, hora: esAus(r) || esCompra(r) ? '' : r.hora || '' }, formaItem: r })));
  // Tus reservas de sala (las que avisaron a alguien ya entran como aviso)
  const res = u.rol === 'familia' ? [] : S.reservas().filter(r => !r.avisoId && (r.autorId === u.id || (r.para || []).includes(u.id))).map(itemReserva);
  return [...lista.filter(a => a.evento).flatMap(a => enAgenda(a, u)), ...tareas, ...formas, ...res].sort((a, b) => (a.evento.dia + (a.evento.hora || '')).localeCompare(b.evento.dia + (b.evento.hora || '')));
}
// Reunión con Agenda: la familia ve su turno (antes de elegir, cada día con su horario).
// El equipo ve cada turno tomado con la familia; el día que nadie eligió, su horario entero
function enAgenda(a, u) {
  if (a.accion !== 'agendar' || !a.agenda) return [a];
  const fin = h => { const [x, y] = h.split(':').map(Number), t = x * 60 + y + (+a.agenda.min || 15); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
  const turno = (k, titulo) => { const [dia, hora] = k.split(' '); return { ...a, titulo, evento: { ...a.evento, dia, hora, fin: fin(hora) } }; };
  const delDia = d => ({ ...a, evento: { ...a.evento, dia: d.dia, hora: d.desde, fin: d.hasta } });
  if (u.rol === 'familia') { const t = (S.lectura(a.id, u.familia) || {}).turno; return t ? [turno(t, a.titulo)] : diasAgenda(a).filter(d => d.dia).map(delDia); }
  const tom = Object.entries(S.turnosTomados(a.id)).sort(([p], [q]) => p.localeCompare(q));
  return diasAgenda(a).filter(d => d.dia).flatMap(d => { const l = tom.filter(([k]) => k.startsWith(d.dia + ' ')).map(([k, fid]) => turno(k, `${a.titulo} · ${apellido(S.familia(fid) || { nombre: '' })}`)); return l.length ? l : [delDia(d)]; });
}
// Una reserva en el calendario: la sala, de qué hora a qué hora y quién la hizo
const itemReserva = r => ({ id: r.id, titulo: r.titulo, evento: { dia: r.dia, hora: r.desde, fin: r.hasta, lugar: (S.sala(r.sala) || {}).nombre || '' }, reservaItem: r });
const eventosSala = id => S.reservasDe(id).map(itemReserva);
const quienReserva = r => (r.autorId ? nomCorto((USUARIOS.find(u => u.id === r.autorId) || {}).nombre || '') : 'Horario fijo');
// Debajo del calendario: las salas. Tocar una abre su calendario; tocarla de nuevo vuelve al tuyo
const chipsSalas = () => (U.rol === 'familia' || !S.salas().length ? '' : `<p class="seccion">Salas</p>
      <div class="opciones">${S.salas().map(x => `<button class="opcion ${vista.sala === x.id ? 'sel' : ''}" data-acc="cal-sala" data-id="${x.id}" aria-pressed="${vista.sala === x.id}">${esc(x.nombre)}</button>`).join('')}</div>`);
const evsCal = () => { if (vista.sala && !S.sala(vista.sala)) vista.sala = null; return vista.sala ? eventosSala(vista.sala) : eventosPara(U); };
const MESES_ATRAS = 1, MESES_ADELANTE = 3;
function pantallaAgenda() {
  if (vista.diaAbierto) { pantallaDia(); return; }
  const hoy = new Date();
  vista.mesOff = vista.mesOff ?? 0;
  const off = vista.mesOff;
  const m = new Date(hoy.getFullYear(), hoy.getMonth() + off, 1);
  const evs = evsCal();
  const porDia = {};
  for (const a of evs) (porDia[a.evento.dia] = porDia[a.evento.dia] || []).push(a);
  const hoyI = hoyIso();
  const delMes = evs.filter(a => a.evento.dia.slice(0, 7) === isoDia(m).slice(0, 7)).filter((a, k, l) => !a.formaItem || l.findIndex(x => x.formaItem && x.id === a.id) === k);

  // Casillas: semana de lunes a domingo; los huecos fuera del mes no se tocan
  const desfase = (m.getDay() + 6) % 7;
  const diasMes = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  const celdas = [];
  for (let i = 0; i < desfase; i++) celdas.push('<span class="cal-dia vacio" aria-hidden="true"></span>');
  for (let n = 1; n <= diasMes; n++) {
    const iso = isoDia(new Date(m.getFullYear(), m.getMonth(), n));
    const es = porDia[iso] || [];
    const clase = iso === hoyI ? 'actual' : iso < hoyI ? 'bloqueado' : es.length ? 'hecho' : 'abierto';
    const pie = es.length && iso !== hoyI && iso >= hoyI ? `<span class="cal-sellos" aria-hidden="true">${es.slice(0, 3).map(() => '<i></i>').join('')}</span>` : '';
    const punto = es.length && (iso < hoyI || iso === hoyI) ? ' en-curso' : '';
    celdas.push(`<button class="cal-dia ${clase}${punto}" style="--k:${desfase + n}" data-acc="dia" data-id="${iso}" aria-label="${esc(fDiaLargo(iso))}${es.length ? `, ${es.length} ${es.length === 1 ? 'actividad' : 'actividades'}` : ''}"><b>${n}</b>${pie}</button>`);
  }
  const resto = (7 - (celdas.length % 7)) % 7;
  for (let i = 0; i < resto; i++) celdas.push('<span class="cal-dia vacio" aria-hidden="true"></span>');

  const sub = vista.sala ? S.sala(vista.sala).nombre : U.rol === 'familia' ? S.familia(U.familia).alumnos.map(a => `${a.nombre} · ${grupoPorId(a.grupo).nombre}`).join('  ·  ')
    : U.rol === 'docente' ? `${U.grupos.map(g => grupoPorId(g).nombre).join(', ')} · ${INSTITUCION.nombre}` : INSTITUCION.nombre;
  const total = MESES_ATRAS + MESES_ADELANTE + 1;
  montar(`
    <div class="dia-barra">${vista.salaOfi ? `<button class="boton-icono" data-acc="salas-volver" aria-label="Volver a Salas">${ICONO.atras}</button><span>SALAS</span>` : `<button class="boton-icono" data-acc="mes-volver" aria-label="Volver al inicio">${ICONO.atras}</button><span>INICIO</span>`}</div>
    <div class="desplaza">
      <header class="mundo-tarjeta">
        <div><span class="mundo-etiqueta">${m.getFullYear()}${off === 0 ? ' · ESTE MES' : ''}</span><b>${esc(cap(m.toLocaleDateString(LOC, { month: 'long' })))}</b><span class="mundo-sub">${esc(sub)}</span></div>
        <div class="mundo-acciones"><span class="mundo-avance" aria-label="${delMes.length} actividades este mes">${delMes.length}</span></div>
      </header>
      <nav class="mapa-nav" aria-label="Meses">
        <button class="boton-icono" data-acc="mes" data-id="-1" aria-label="Mes anterior" ${off <= -MESES_ATRAS ? 'disabled' : ''}>${ICONO.atras}</button>
        <div class="mapa-puntos">${Array.from({ length: total }, (_, k) => `<button class="mapa-punto" data-acc="mes-ir" data-id="${k - MESES_ATRAS}" aria-label="${esc(cap(fMes(new Date(hoy.getFullYear(), hoy.getMonth() + k - MESES_ATRAS, 1))))}"></button>`).join('')}<i class="mapa-gusano" style="transform:translate3d(${(off + MESES_ATRAS) * 22}px,0,0)" aria-hidden="true"></i></div>
        <button class="boton-icono" data-acc="mes" data-id="1" aria-label="Mes siguiente" ${off >= MESES_ADELANTE ? 'disabled' : ''}>${ICONO.sig}</button>
      </nav>
      <div class="cal ${vista.calEntra ? '' : 'entra'}" style="--cols:7">
        ${['LU', 'MA', 'MI', 'JU', 'VI', 'SA', 'DO'].map(d => `<span class="cal-cabeza">${d}</span>`).join('')}
        ${celdas.join('')}
      </div>
      ${chipsSalas()}
    </div>`, { clase: 'mapa' });
  vista.calEntra = true;
}
// ---------- Un día: sus actividades y hasta 3 próximas ----------
function pantallaDia() {
  const iso = vista.diaAbierto;
  const d = deIso(iso);
  const evs = evsCal();
  const delDia = evs.filter(a => a.evento.dia === iso);
  // Una ausencia de varios días aparece una sola vez en Próximos (y no si ya está en este día)
  const vistos = new Set(delDia.filter(a => a.formaItem).map(a => a.id));
  const proximos = evs.filter(a => a.evento.dia > iso && a.evento.dia >= hoyIso()).filter(a => !a.formaItem || (!vistos.has(a.id) && vistos.add(a.id))).slice(0, 3);
  const etiqueta = iso === hoyIso() ? 'HOY' : iso === isoDiaRel(1) ? 'MAÑANA' : iso < hoyIso() ? 'YA PASÓ' : enCuanto(iso).toUpperCase();
  montar(`
    <div class="dia-barra"><button class="boton-icono" data-acc="dia-volver" aria-label="Volver">${ICONO.atras}</button><span>${vista.verMes || vista.salaOfi ? 'MES' : 'INICIO'}</span></div>
    <div class="desplaza">
      <header class="rk-cab"><p class="rk-etiqueta">${esc(etiqueta)}${vista.sala ? ' · ' + esc(S.sala(vista.sala).nombre.toUpperCase()) : ''}</p><h1>${esc(cap(d.toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long' })))}</h1></header>
      ${vista.sala ? `${semanaSala(iso)}<div data-franjas style="display:flex;flex-direction:column;gap:12px">${franjasSala(vista.sala, iso)}</div>` : delDia.length ? `<div class="lista">${delDia.map(filaDelDia).join('')}</div>` : '<div class="tarjeta-gris"><p>No hay nada este día.</p></div>'}
      ${proximos.length && !vista.sala ? `<p class="seccion">Próximos</p><div class="lista">${proximos.map(filaProxima).join('')}</div>` : ''}
    </div>`, { clase: 'dia-pantalla' });
}
// Ficha normal de un evento del día: ícono, título, hora y lugar, y el estado
function filaDelDia(a) {
  if (a.reservaItem) return filaReserva(a, fichaTipo('aviso'), `${a.evento.hora} a ${a.evento.fin}`);
  if (a.formaItem) return itemRetiro(a.formaItem).html;
  if (a.tareaItem) return filaCalTarea(a, fichaTipo('tramite'), `Fecha límite${a.evento.hora ? ' · ' + a.evento.hora : ''}`);
  const ev = a.evento;
  const hora = ev.hora ? ev.hora + (ev.fin ? ' a ' + ev.fin : '') : 'Todo el día';
  return filaU({ acc: 'aviso', id: a.id, ico: icoAviso(a), titulo: a.titulo, sub: hora + (ev.lugar ? ' · ' + ev.lugar : ''), nuevo: true, sinPunto: true, der: derEstadoAviso(a) });
}
function filaProxima(a) {
  const d = deIso(a.evento.dia);
  const fecha = `<span class="rk-fecha"><b>${d.getDate()}</b><small>${esc(d.toLocaleDateString(LOC, { weekday: 'short' }).replace('.', ''))}</small></span>`;
  const cuando = cap(enCuanto(a.evento.dia)) + (a.evento.hora ? ' · ' + a.evento.hora : '');
  if (a.tareaItem) return filaCalTarea(a, fecha, `${cuando} · Fecha límite`);
  if (a.reservaItem) return filaReserva(a, fecha, cuando);
  if (a.formaItem) return itemRetiro(a.formaItem, fecha).html;
  return filaU({ acc: 'aviso', id: a.id, ico: fecha, titulo: a.titulo, sub: cuando, nuevo: true, sinPunto: true, der: derEstadoAviso(a) });
}
// En el calendario de una sala se ve quién la reservó; en el tuyo, qué sala
function filaReserva(a, ico, sub) {
  const r = a.reservaItem;
  return filaU({ acc: 'reserva', id: r.id, ico, titulo: a.titulo, sub: `${sub} · ${vista.sala ? quienReserva(r) : a.evento.lugar}`, nuevo: true, sinPunto: true, der: null });
}
// Un día de una sala: bloques (30 minutos por defecto) dentro de su horario. Ocupado dice qué y quién; libre se reserva desde acá
const aMin = h => { const [x, y] = h.split(':').map(Number); return x * 60 + y; };
const aHora = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
// Las horas seguidas que están igual se juntan en una fila. Una libre se abre en sus bloques para elegir
function franjasSala(id, iso) {
  const del = S.reservasDe(id).filter(r => r.dia === iso);
  const ahora = iso === hoyIso() ? new Date().getHours() * 60 + new Date().getMinutes() : iso < hoyIso() ? 24 * 60 : 0;
  const puedo = puede('reservar');
  const ico = ficha('T', 40, ICONO.calendario);
  const sx = S.sala(id), bl = sx.bloque, fin = aMin(sx.cierra);
  const grupos = [];
  for (let m = aMin(sx.abre); m < fin; m += bl) {
    const z = Math.min(m + bl, fin), r = del.find(r => aMin(r.desde) < z && aMin(r.hasta) > m);
    const k = r ? 'r' + r.id : z <= ahora ? 'pasado' : 'libre';
    const g = grupos[grupos.length - 1];
    if (g && g.k === k) g.hasta = z; else grupos.push({ k, r, desde: m, hasta: z });
  }
  if (!grupos.length) return '<div class="tarjeta-gris"><p>Esta sala no tiene horario para reservar.</p></div>';
  const sel = vista.salaSel && vista.salaSel.dia === iso ? vista.salaSel : null;
  if (puedo) return `<div class="lista">${diaSala(sx, iso, sel, 'sala-bloque', true)}</div>${sel ? `<button class="boton boton-primario" data-acc="sala-sel-reservar" style="width:100%">Reservar de ${sel.desde} a ${sel.hasta}</button>` : ''}`;
  // Al entrar a un día queda abierto el primer tramo libre; tocar otro lo cierra y abre ese
  if (vista.salaAbierto === undefined && puedo) { const g = grupos.find(g => g.k === 'libre'); vista.salaAbierto = g ? `${iso}|${aHora(g.desde)}` : null; }
  let html = '', fila = '';
  for (const g of grupos) {
    const x = aHora(g.desde), y = aHora(g.hasta), hora = `${x} a ${y}`;
    if (g.r) fila += filaU({ acc: 'reserva', id: g.r.id, ico, titulo: hora, sub: `Ocupada · ${g.r.titulo} · ${quienReserva(g.r)}`, nuevo: true, sinPunto: true, apagada: true, der: null });
    else if (g.k === 'pasado') fila += filaU({ acc: 'bloque-pasado', id: `${iso}|${x}|${y}`, ico, titulo: hora, sub: 'Ya pasó', nuevo: true, sinPunto: true, apagada: true, der: null });
    else if (!puedo) fila += `<div class="rk-fila" style="cursor:default">${ico}<span class="rk-txt"><b>${hora}</b><small>Libre</small></span></div>`;
    else {
      const abierto = vista.salaAbierto === `${iso}|${x}`;
      fila += filaU({ acc: 'sala-grupo', id: `${iso}|${x}`, ico, titulo: hora, sub: abierto ? 'Libre · elegí los horarios' : 'Libre', nuevo: true, sinPunto: true, der: null });
      if (abierto) {
        const chips = [];
        for (let m = g.desde; m < g.hasta; m += bl) { const h = aHora(m), en = sel && m >= aMin(sel.desde) && m < aMin(sel.hasta);
          chips.push(`<button class="opcion ${en ? 'sel' : ''}" data-acc="sala-bloque" data-id="${iso}|${h}" style="flex:0 0 calc(25% - 6px);justify-content:center">${h}</button>`); }
        html += `<div class="lista">${fila}</div><div class="opciones">${chips.join('')}</div>`
          + (sel ? `<button class="boton boton-primario" data-acc="sala-sel-reservar" style="width:100%">Reservar de ${sel.desde} a ${sel.hasta}</button>` : '');
        fila = '';
      }
    }
  }
  return html + (fila ? `<div class="lista">${fila}</div>` : '');
}
// Los tramos del día de una sala: libre u ocupado, sin lo que ya pasó
function tramosSala(id, iso) {
  const del = S.reservasDe(id).filter(r => r.dia === iso);
  const ahora = iso === hoyIso() ? new Date().getHours() * 60 + new Date().getMinutes() : iso < hoyIso() ? 24 * 60 : 0;
  const sx = S.sala(id), bl = sx.bloque, fin = aMin(sx.cierra), l = [];
  for (let m = aMin(sx.abre); m < fin; m += bl) {
    const z = Math.min(m + bl, fin), r = del.find(r => aMin(r.desde) < z && aMin(r.hasta) > m);
    if (z <= ahora) continue;
    const k = r ? 'r' + r.id : 'libre', g = l[l.length - 1];
    if (g && g.k === k && g.hasta === m) g.hasta = z; else l.push({ k, r, desde: m, hasta: z });
  }
  return l;
}
// Un tramo libre abierto en sus horarios: lo elegido se ve marcado
function fichasLibres(sx, iso, g, sel, acc) {
  const a = sel ? aMin(sel.desde) : -1, z = sel ? aMin(sel.hasta) : -1, l = [];
  for (let m = g.desde; m < g.hasta; m += sx.bloque) l.push(m);
  return `<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px">${l.map(m => { const on = m >= a && m < z; return `<button class="opcion ${on ? 'sel' : ''}" data-acc="${acc}" data-id="${iso}|${aHora(m)}" aria-pressed="${on}" style="justify-content:center;padding:0;min-width:0">${aHora(m)}</button>`; }).join('')}</div>`;
}
// Un día de una sala como en Booking: una ficha con su horario y, debajo, solo los horarios que se pueden reservar
function diaSala(sx, iso, sel, acc, verOcupada, sinFicha = false) {
  const ts = tramosSala(sx.id, iso), libres = [], ocup = ts.filter(g => g.r);
  ts.filter(g => !g.r).forEach(g => { for (let m = g.desde; m < g.hasta; m += sx.bloque) libres.push(m); });
  const a = sel ? aMin(sel.desde) : -1, z = sel ? aMin(sel.hasta) : -1;
  const n = libres.length;
  const cuantos = n ? `${n === 1 ? '1 horario libre' : n + ' horarios libres'} · de ${sx.bloque} min` : 'Ya no quedan horarios libres';
  return `${sinFicha ? `<p class="seccion" style="margin:2px 2px 0">${n ? 'Horarios libres' : 'Sin horarios libres'} · ${sx.abre} a ${sx.cierra} hs</p>` : `<div class="rk-fila" style="cursor:default">${ficha('T', 40, ICONO.calendario)}<span class="rk-txt"><b>De ${sx.abre} a ${sx.cierra} hs</b><small>${cuantos}</small></span></div>`}
    ${n ? `<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px">${libres.map(m => { const on = m >= a && m < z; return `<button class="opcion ${on ? 'sel' : ''}" data-acc="${acc}" data-id="${iso}|${aHora(m)}" aria-pressed="${on}" style="justify-content:center;padding:0;min-width:0">${aHora(m)}</button>`; }).join('')}</div>` : ''}
    ${ocup.map(g => { const t = `Ocupada de ${aHora(g.desde)} a ${aHora(g.hasta)} · ${esc(g.r.titulo)}`; return verOcupada ? `<button class="ver-todos" data-acc="reserva" data-id="${g.r.id}" style="justify-content:flex-start;text-align:left;color:var(--gris);font-size:13px">${t}</button>` : `<p class="cab-sub" style="margin:0 2px;font-size:13px">${t}</p>`; }).join('')}`;
}
// Tocar un bloque: empieza la elección, la estira o la achica por las puntas
function rangoBloques(sx, s, h, dia) {
  const m = aMin(h), z = Math.min(m + sx.bloque, aMin(sx.cierra));
  const a = s ? aMin(s.desde) : -1, b = s ? aMin(s.hasta) : -1;
  let n;
  if (!s) n = [m, z];
  // Tocar uno más adelante (o más atrás) suma todo lo del medio, si nada del medio está ocupado
  else if (dia && (m > b || z < a)) { const x = Math.min(a, m), y = Math.max(b, z); n = S.chocaReserva(sx.id, dia, aHora(x), aHora(y)) ? [m, z] : [x, y]; }
  else if (m === b) n = [a, z];
  else if (z === a) n = [m, b];
  else if (m === a && b > z) n = [z, b];
  else if (z === b && m > a) n = [a, m];
  else if (m === a) n = null;
  else n = [m, z];
  return n ? [aHora(n[0]), aHora(n[1])] : null;
}
// La semana del día abierto, para pasar de un día a otro sin volver al mes
function semanaSala(iso) {
  const d = deIso(iso), lun = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  const dias = [0, 1, 2, 3, 4].map(k => isoDiaDe(new Date(lun.getFullYear(), lun.getMonth(), lun.getDate() + k)));
  return `<div class="opciones" style="flex-wrap:nowrap">${dias.map(x => `<button class="opcion ${x === iso ? 'sel' : ''}" data-acc="sala-dia" data-id="${x}" style="flex:1 1 0;min-width:0;justify-content:center;padding:0">${esc(deIso(x).toLocaleDateString(LOC, { weekday: 'short' }).replace('.', ''))} ${deIso(x).getDate()}</button>`).join('')}</div>`;
}
function redibujarFranjas() {
  const c = raiz.querySelector('.pantalla:not(.saliendo) [data-franjas]');
  if (c) c.innerHTML = franjasSala(vista.sala, vista.diaAbierto); else pantallaDia();
}
// Un bloque que ya pasó: se ve, pero no se reserva
function abrirBloquePasado(id) {
  const [dia, x, y] = id.split('|');
  hojaGestion('data-hoja-res', `<div class="form pub-form" data-hoja-res="1">
    <div class="barra-arriba"><h2 style="margin:0;font-size:22px;font-weight:900">Ya pasó</h2></div>
    <div class="rk-fila hecha" style="cursor:default">${ficha('T', 40, ICONO.calendario)}<span class="rk-txt"><b>${esc((S.sala(vista.sala) || {}).nombre || '')}</b><small>${esc(cap(fDiaLargo(dia)))} · ${x} a ${y}</small></span></div>
    <p class="cab-sub">Este horario ya no se puede reservar.</p>
    <div class="barra-abajo"><button class="boton boton-primario" data-acc="cerrar">Volver</button></div>
  </div>`);
}
function abrirReserva(id, borrar = false) {
  const r = S.reservas().find(x => x.id === id);
  if (!r) return;
  const mia = r.autorId === U.id;
  const avisados = (r.para || []).map(x => nomCorto((USUARIOS.find(u => u.id === x) || {}).nombre || '')).filter(Boolean);
  hojaGestion('data-hoja-res', `<div class="form pub-form" data-hoja-res="1">
    <div class="barra-arriba"><h2 style="margin:0;font-size:22px;font-weight:900">${esc(r.titulo)}</h2></div>
    <div class="rk-fila hecha" style="cursor:default">${ficha('T', 40, ICONO.calendario)}<span class="rk-txt"><b>${esc((S.sala(r.sala) || {}).nombre || '')}</b><small>${esc(cap(fDiaLargo(r.dia)))} · ${r.desde} a ${r.hasta}</small></span></div>
    <p class="cab-sub">${r.autorId ? `Reservó ${esc(quienReserva(r))}` : 'Horario fijo de la sala'}${avisados.length ? ` · Le avisó a ${esc(unirY(avisados))}` : ''}</p>
    ${r.texto ? `<p style="margin:0;white-space:pre-wrap">${esc(r.texto)}</p>` : ''}
    ${mia ? (borrar ? `<p class="cab-sub">${r.avisoId ? 'Se cancela la reserva y se borra el aviso que mandaste.' : 'La sala queda libre en ese horario.'}</p>
      <div class="dos-botones"><button class="boton boton-secundario" data-acc="reserva" data-id="${r.id}">Volver</button><button class="boton boton-primario" data-acc="reserva-cancelar-ok" data-id="${r.id}">Cancelar la reserva</button></div>`
      : `<div class="centro-chico"><button class="ver-todos" data-acc="reserva-cancelar" data-id="${r.id}">Cancelar la reserva</button></div>`) : ''}
    ${mia && borrar ? '' : '<div class="barra-abajo"><button class="boton boton-primario" data-acc="cerrar">Volver</button></div>'}
  </div>`);
}
// Una tarea en el calendario: su fecha límite, con la misma fila y el mismo botón o estado que en el Aula
function filaCalTarea(a, ico, sub) {
  const x = a.tareaItem;
  return filaU({ acc: x.acc, id: x.id, ico, titulo: a.titulo, sub, nuevo: true, sinPunto: true, der: x.der });
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
function isoDiaRel(n) { const h = new Date(); return isoDia(new Date(h.getFullYear(), h.getMonth(), h.getDate() + n)); }
function enCuanto(iso) {
  const n = Math.round((deIso(iso) - deIso(hoyIso())) / 864e5);
  if (n === 0) return 'hoy'; if (n === 1) return 'mañana'; if (n === -1) return 'ayer'; if (n < 0) return `hace ${-n} días`; return `en ${n} días`;
}
// Fila de aviso: ficha de color, título y estado
function filaAviso(a) {
  const yo = meToca(a) && autorAviso(a) !== U.id, r = yo ? S.lectura(a.id, claveResp()) : null;
  const sub = a.evento ? `${cap(fDiaCorto(a.evento.dia))}${a.evento.hora ? ' · ' + a.evento.hora : ''}` : `${autorNombre(a)} · ${hace(a.fecha)}`;
  return filaU({ acc: 'aviso', id: a.id, ico: icoAviso(a), titulo: a.titulo, sub, extra: U.rol !== 'familia' && !sub.includes(textoAlcance(a.alcance)) ? esc(textoAlcance(a.alcance)) : '',
    nuevo: yo && !r, urg: a.prioridad === 'urgente', der: derEstadoAviso(a) });
}
// A la derecha: quien lo recibe, el check verde cuando respondió; quien lo mandó, cuántos respondieron
function derEstadoAviso(a) {
  if (meToca(a) && autorAviso(a) !== U.id) {
    const r = S.lectura(a.id, claveResp());
    if (r && r.resp) return derCheck(PASADO[a.accion] || 'Enterado');
    return a.accion === 'agendar' ? derBtn('turno-elegir', a.id, 'Elegir horario') : derBtn('resp-fila', a.id, CTA_TXT[a.accion || 'enterado']);
  }
  const x = personasEstado('aviso', a.id);
  return x && x.filas.length ? derTxt(chipVieron(x)) : null;
}
function estadoFila(a) {
  const d = derEstadoAviso(a);
  return !d ? `<span class="rk-chev">${ICONO.chevron}</span>` : d.k === 'check' ? `<span class="rk-estado bien">${ICONO.check}${esc(d.t)}</span>` : `<span class="rk-estado">${esc(d.t)}</span>`;
}
const gruposUsuario = () => (U.rol === 'docente' ? U.grupos : null);
const claveResp = () => (U.rol === 'familia' ? U.familia : 'u:' + U.id);
const meToca = a => U.rol === 'familia' || (S.eqIds(a).includes(U.id) && a.accion !== 'agendar');
const respondido = a => respuestaFamilia(a) === 'si';
function respuestaFamilia(a) { const r = S.lectura(a.id, claveResp()); return r ? r.resp || null : null; }

// ---------- Adjuntos: imagen, PDF o link (en avisos y en las respuestas de una consulta) ----------
// En la demo se guardan en la base: las imágenes se achican y los PDF tienen un tope.
const ADJ = new Map(); let adjN = 0;
const regAdj = x => { const k = 'adj' + (++adjN); ADJ.set(k, x); return k; };
const icoAdj = t => (t === 'pdf' ? ICONO.documento : t === 'imagen' ? ICONO.imagen : ICONO.link);
const FICHA_ADJ = { pdf: 'P', imagen: 'R', link: 'T' };
const SUB_ADJ = { pdf: 'PDF · tocá para abrirlo', imagen: 'Imagen · tocá para verla', link: 'Link · se abre aparte' };
// La imagen va como fila con una miniatura recortada: nunca a tamaño completo, así no rompe el aviso
const miniAdj = x => `<img src="${esc(x.url)}" alt="" style="width:40px;height:40px;object-fit:cover;border-radius:12px;flex-shrink:0;display:block">`;
function filaAdjunto(x, enMensaje = false) {
  return `<button class="rk-fila" ${enMensaje ? 'style="background:var(--papel)"' : ''} data-acc="abrir-adj" data-k="${regAdj(x)}">${x.tipo === 'imagen' ? miniAdj(x) : ficha(FICHA_ADJ[x.tipo], 40, icoAdj(x.tipo))}<span class="rk-txt"><b>${esc(x.nombre)}</b><small>${SUB_ADJ[x.tipo]}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`;
}
function htmlAdjuntos(l) {
  if (!l || !l.length) return '';
  return l.map(x => filaAdjunto(x)).join('');
}
function abrirAdjunto(k) {
  const x = ADJ.get(k);
  if (!x) return;
  if (x.tipo === 'link') { if (/^https?:\/\//i.test(x.url)) window.open(x.url, '_blank', 'noopener'); return; }
  // Guardado en el servidor: se abre su dirección
  if (!x.url.startsWith('data:')) { if (!window.open(x.url, '_blank')) location.href = x.url; return; }
  try {
    const coma = x.url.indexOf(',');
    const cab = x.url.slice(5, coma), datos = x.url.slice(coma + 1);
    const bytes = cab.includes(';base64') ? Uint8Array.from(atob(datos), ch => ch.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(datos));
    const url = URL.createObjectURL(new Blob([bytes], { type: cab.split(';')[0] }));
    const w = window.open(url, '_blank');
    if (!w) { const a = document.createElement('a'); a.href = url; a.download = x.nombre; document.body.appendChild(a); a.click(); a.remove(); }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { toast('No se pudo abrir el adjunto'); }
}
// Lo que se va adjuntando antes de enviar: en un aviso nuevo (hasta 3) o en una respuesta (1)
const pendAdj = { pub: [], cc: [], ent: [] };
const TOPE_ADJ = { pub: 3, cc: 1, ent: 1 };
const pesoTxt = url => { const n = Math.round(url.length * 0.75 / 1024); return n > 1024 ? (n / 1024).toFixed(1).replace('.', ',') + ' MB' : n + ' KB'; };
const filasPendientes = (k, conX) => pendAdj[k].map((x, i) => `<div class="rk-fila">${ficha(FICHA_ADJ[x.tipo], 40, icoAdj(x.tipo))}<span class="rk-txt"><b>${esc(x.nombre)}</b><small>${x.tipo === 'link' ? esc(x.url) : pesoTxt(x.url)}</small></span>${conX
  ? `<button class="boton-icono quitar" data-acc="adj-quitar" data-k="${k}" data-i="${i}" aria-label="Quitar ${esc(x.nombre)}">${ICONO.cerrar}</button>`
  : `<button class="mini-boton sec" data-acc="adj-quitar" data-k="${k}" data-i="${i}">Quitar</button>`}</div>`).join('');
const botonArchivo = (k, clase, txt) => `<label class="boton ${clase}" style="cursor:pointer">${ICONO.clip} ${txt}<input type="file" accept="image/*,application/pdf" data-adj="${k}" hidden></label>`;
const zonaAdj = k => `${filasPendientes(k)}${pendAdj[k].length < TOPE_ADJ[k] ? botonArchivo(k, 'boton-fantasma', 'Adjuntar imagen o PDF') : ''}`;
const comoDataURL = f => new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = mal; r.readAsDataURL(f); });
const cargarImg = url => new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = url; });
async function leerArchivo(f) {
  if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
    if (f.size > 1.5 * 1024 * 1024) throw new Error('El PDF pesa más de 1,5 MB y en la demo no entra');
    return { tipo: 'pdf', nombre: f.name, url: await comoDataURL(f) };
  }
  if (!f.type.startsWith('image/')) throw new Error('Se pueden adjuntar imágenes o PDF');
  const url = await comoDataURL(f);
  if (f.type === 'image/svg+xml' || f.type === 'image/gif') {
    if (f.size > 1024 * 1024) throw new Error('La imagen pesa demasiado para la demo');
    return { tipo: 'imagen', nombre: f.name, url };
  }
  const img = await cargarImg(url);
  const k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return { tipo: 'imagen', nombre: f.name.replace(/\.[^.]+$/, '') + '.jpg', url: c.toDataURL('image/jpeg', 0.8) };
}
function redibujarAdj(k) {
  if (k === 'pub') { if (capaActual && capaActual.querySelector('.pub-form')) dibujarPublicar(); return; }
  const z = capaActual && capaActual.querySelector(`[data-adj-zona="${k}"]`);
  if (z) z.innerHTML = z.dataset.solo ? filasPendientes(k) : zonaAdj(k);
}
// El campo de la conversación crece con lo que escribís, hasta un tope
document.addEventListener('input', ev => { const t = ev.target; if (t && t.matches && t.matches('.cc-escribir textarea')) { t.style.height = 'auto'; t.style.height = Math.min(120, t.scrollHeight) + 'px'; } });
document.addEventListener('change', async ev => {
  const k = ev.target.dataset && ev.target.dataset.adj;
  if (!k || !pendAdj[k] || !ev.target.files || !ev.target.files[0]) return;
  const f = ev.target.files[0]; ev.target.value = '';
  if (pendAdj[k].length >= TOPE_ADJ[k]) { toast(`Hasta ${TOPE_ADJ[k]} adjuntos`); return; }
  try { pendAdj[k].push(await leerArchivo(f)); sonar('fija'); } catch (e) { toast(e.message || 'No se pudo leer el archivo'); return; }
  if (k === 'pub' && borrador.unificado && borrador.tipo === 'consulta') borrador.panel = null;
  redibujarAdj(k);
});

// Reportes: elegir otro mes o la semana de un día
document.addEventListener('change', ev => {
  const k = ev.target.dataset && ev.target.dataset.rep;
  if (!k || !ev.target.value) return;
  vista.repP = (k === 'mes' ? 'm:' : 'd:') + ev.target.value; sonar('interruptor'); refrescar();
});

// ---------- Detalle de un aviso ----------
function abrirAviso(id) {
  const a = S.aviso(id);
  if (!a || !veCobro(a)) return;
  if (meToca(a) && S.marcarLeido(a.id, claveResp())) { insignias(); }
  const ev = a.evento;
  const datos = [];
  if (ev) {
    if (variosDias(a)) {
      datos.push(`<div class="det-dato"><i>${ICONO.calendario}</i>${esc(cap(diasTxt(a)))} · ${esc(enCuanto(ev.dia))}</div>`);
      datos.push(`<div class="det-dato"><i>${ICONO.reloj}</i>Turnos de ${a.agenda.min} min</div>`);
    } else {
    datos.push(`<div class="det-dato"><i>${ICONO.calendario}</i>${esc(cap(fDiaLargo(ev.dia)))} · ${esc(enCuanto(ev.dia))}</div>`);
    datos.push(`<div class="det-dato"><i>${ICONO.reloj}</i>${ev.hora ? esc(ev.hora + (ev.fin ? ' a ' + ev.fin : '')) : 'Todo el día'}</div>`);
    }
    if (ev.lugar) datos.push(`<div class="det-dato"><i>${ICONO.lugar}</i>${esc(ev.lugar)}</div>`);
  }
  datos.push(`<div class="det-dato"><i>${ICONO.grupo}</i>Para: ${esc(textoAlcance(a.alcance))}</div>`);

  let accion = '';
  if (meToca(a) && a.accion) {
    const r = respuestaFamilia(a);
    if (a.accion === 'agendar') {
      const t = (S.lectura(a.id, U.familia) || {}).turno;
      accion = t ? `<div class="respuesta-hecha">${ICONO.check}<span>Turno elegido · ${esc(txtTurno(t))}</span><button data-acc="turno-elegir" data-id="${a.id}">Cambiar</button></div>`
        : `<button class="boton boton-primario" data-acc="turno-elegir" data-id="${a.id}">${ICONO.reloj} Elegir horario</button>`;
    } else if (r === 'si') {
      // Resuelto: check verde con la misma palabra que en la lista
      accion = `<div class="respuesta-hecha">${ICONO.check}<span>${PASADO[a.accion]}</span><button data-acc="responder" data-id="${a.id}" data-r="">Cambiar</button></div>`;
    } else {
      // Un solo botón: Estoy enterado, Autorizo o Asisto
      accion = `<button class="boton boton-primario" data-acc="responder" data-id="${a.id}" data-r="si">${ICONO.check} ${a.accion === 'enterado' ? 'Estoy enterado' : RESP_TXT[a.accion].si}</button>`;
    }
  }
  let seg = '';
  const veoSeg = autorAviso(a) === U.id || (U.rol !== 'familia' && a.alcance.tipo !== 'equipo' && (gruposDeAlcance(a.alcance).some(g => gruposQueVeo().includes(g)) || (a.accion === 'agendar' && S.eqIds(a).includes(U.id))));
  if (veoSeg) seg = bloqueVieron('aviso', a.id);
  // Las tareas viven en el Aula, no adentro del aviso
  // Si algo pide entregar algo para una fecha, es una Tarea aparte: el aviso no lleva tareas
  const tareas = '';
  const tag = ['AVISO', a.prioridad === 'urgente' ? 'URGENTE' : '', a.accion ? ACCION_TXT[a.accion].toUpperCase() : ''].filter(Boolean).join(' · ');
  const html = `<div class="det" data-hoja-aviso="${a.id}">
    <div class="det-tag">${icoAviso(a, 44)}<span class="rk-etiqueta">${esc(tag)}</span>${meToca(a) && autorAviso(a) !== U.id && respondido(a) ? chipEstado(PASADO[a.accion || 'enterado'], 'bien') : ''}${U.rol !== 'familia' && autorAviso(a) === U.id ? linksEdArriba('aviso', a.id) : ''}</div>
    <h2>${esc(a.titulo)}</h2>
    <p class="det-texto">${esc(a.texto)}</p>
    ${htmlAdjuntos(a.adjuntos)}
    <div class="det-filas">${datos.join('')}</div>
    ${a.boletin ? filasBoletinAviso(a) : ''}
    <div class="det-pie"><div class="det-acc">${accion}</div>${seg}${tareas}${linkConsultar(a)}
    <p class="det-firma">${esc(autorNombre(a))} · ${esc(fHora(a.fecha))}${a.editado ? ' · Editado' : ''}</p>
    ${U.rol !== 'familia' && autorAviso(a) === U.id ? `<div class="det-ed">${menuEnviado('aviso', a.id)}</div>` : ''}</div>
  </div>`;
  enLugar(`[data-hoja-aviso="${a.id}"]`, html, () => { vista.edit = null; refrescar(); });
}
// Redibuja la hoja si ya está abierta (sin animación); si no, la abre
function enLugar(sel, html, alCerrar) {
  if (capaActual && capaActual.querySelector(sel)) { const m = capaActual.querySelector('.modal'), y = m.scrollTop; m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = y; return; }
  abrirHoja(html, { alCerrar });
}
// ---------- Editar y borrar lo que mandaste: aviso, mensaje o tarea ----------
// Dos links chicos al pie. Si alguien ya respondió, lo dice antes. Lo editado queda marcado "Editado".
const QUE_ED = { aviso: 'el aviso', consulta: 'el mensaje', tarea: 'la tarea' };
function menuEnviado(tipo, id) {
  const ed = vista.edit && vista.edit.tipo === tipo && vista.edit.id === id ? vista.edit : null;
  const n = S.respuestasDe(tipo, id);
  const ya = n ? `Ya ${n === 1 ? 'respondió 1 persona' : `respondieron ${n}`}.` : '';
  if (ed && ed.modo === 'editar') return `<div class="lista" data-ed-form style="gap:8px">
      ${ya ? `<p class="cab-sub" style="margin:0;text-align:center;font-size:13px">${ya} Van a ver que lo editaste.</p>` : ''}
      <label class="campo"><input data-ed="titulo" maxlength="80" aria-label="Título" value="${esc(ed.titulo)}"></label>
      <label class="campo"><textarea data-ed="texto" maxlength="600" rows="3" aria-label="Texto">${esc(ed.texto)}</textarea></label>
      <div class="dos-botones"><button class="boton boton-secundario" data-acc="ed-cancelar">Cancelar</button><button class="boton boton-primario" data-acc="ed-guardar">${ICONO.check} Guardar</button></div></div>`;
  if (ed && ed.modo === 'borrar') return `<p class="cab-sub" style="margin:0;text-align:center;font-size:13px">${ya ? `${ya} Si borrás ${QUE_ED[tipo]}, se pierde también eso.` : `¿Borrás ${QUE_ED[tipo]}? No se puede deshacer.`}</p>
      <div class="dos-botones"><button class="boton boton-secundario" data-acc="ed-cancelar">Cancelar</button><button class="boton boton-primario" data-acc="ed-borrar-ok">Borrar</button></div>`;
  return linksEd(tipo, id);
}
// Editar · Borrar. En el teléfono van al pie; en escritorio, arriba a la derecha de la ficha (el pie queda solo con el estado y el botón)
const linksEd = (tipo, id) => `<div class="centro-chico ed-links" style="gap:24px"><button class="ver-todos" data-acc="ed-abrir" data-t="${tipo}" data-id="${id}" data-m="editar">Editar</button><button class="ver-todos" data-acc="ed-abrir" data-t="${tipo}" data-id="${id}" data-m="borrar">Borrar</button></div>`;
const linksEdArriba = (tipo, id) => (vista.edit && vista.edit.tipo === tipo && vista.edit.id === id ? '' : linksEd(tipo, id));
const datoEd = (tipo, id) => { const x = tipo === 'aviso' ? S.aviso(id) : tipo === 'tarea' ? S.tarea(id) : S.consulta(id); return x ? { titulo: tipo === 'consulta' ? x.asunto : x.titulo, texto: x.texto || '' } : null; };
const reabrirEd = (tipo, id) => (tipo === 'aviso' ? abrirAviso(id) : tipo === 'tarea' ? abrirTarea(id) : abrirConsulta(id));
document.addEventListener('input', ev => { if (ev.target.matches && ev.target.matches('[data-ed]') && vista.edit) vista.edit[ev.target.dataset.ed] = ev.target.value; });
// Agenda: los turnos libres del aviso. El tuyo se ve marcado; los de otras familias no aparecen
function abrirTurnos(id) {
  const a = S.aviso(id);
  if (!a) return;
  const tom = S.turnosTomados(a.id);
  const mio = (S.lectura(a.id, U.familia) || {}).turno;
  const libres = turnosDe(a).filter(h => !tom[h] || tom[h] === U.familia);
  const porDia = diasAgenda(a).map(d => [d.dia, libres.filter(k => k.startsWith(d.dia + ' '))]).filter(([, l]) => l.length);
  abrirHoja(`<div class="det" data-hoja-turnos="${a.id}">
    <div class="det-tag">${icoAviso(a, 44)}<span class="rk-etiqueta">ELEGIR HORARIO</span></div>
    <h2>${esc(a.titulo)}</h2>
    <div class="det-filas"><div class="det-dato"><i>${ICONO.reloj}</i>Turnos de ${a.agenda.min} min${a.evento.lugar ? ' · ' + esc(a.evento.lugar) : ''}</div></div>
    ${porDia.length ? porDia.map(([dia, l]) => `<p class="seccion">${esc(cap(fDiaCorto(dia)))} <b>${l.filter(k => k !== mio).length}</b></p>
      <div class="opciones">${l.map(k => `<button class="opcion ${k === mio ? 'sel' : ''}" data-acc="turno" data-id="${a.id}" data-h="${k}" style="flex:0 0 calc(25% - 6px);justify-content:center">${k.split(' ')[1]}</button>`).join('')}</div>`).join('')
      : '<p class="dia-vacio">No quedan turnos libres.</p>'}
    <div class="barra-abajo"><button class="boton boton-secundario" data-acc="aviso" data-id="${a.id}">${ICONO.atras} Volver</button></div>
  </div>`, { alCerrar: () => refrescar() });
}
function barras(a, s) {
  let h = `<div class="barra-et"><span>Leyeron</span><span class="barra"><i style="width:${pct(s.pLeido)}"></i></span><b>${s.leyeron}/${s.total}</b></div>`;
  if (a.accion) h += `<div class="barra-et"><span>${a.accion === 'confirmar' ? 'Confirmaron' : a.accion === 'autorizar' ? 'Autorizaron' : 'Enterados'}</span><span class="barra"><i class="verde" style="width:${pct(s.si / (s.total || 1))}"></i></span><b>${s.si}/${s.total}</b></div>`;
  return h;
}

// ---------- Familia: Aula ----------
function pantallaAulaFamilia() {
  if (vista.aulaSub && vista.aulaSub.t === 'alumnos') return pantallaAlumnosAula(vista.aulaSub.g);
  const f = S.familia(U.familia);
  // El Aula de la familia: solo tareas y personas (los avisos están en la Bandeja)
  const pills = f.alumnos.map(al => ({ id: al.grupo, txt: `${al.nombre} · ${grupoPorId(al.grupo).nombre}` }));
  vista.aula = vista.aula && pills.some(p => p.id === vista.aula) ? vista.aula : pills[0].id;
  // La misma línea del aula que ve el personal: docentes y alumnos; tocándola se abre el aula
  const cabeza = lineaAula(vista.aula, false);
  montar(`
    <header class="cab"><div><p class="etiqueta">SOLO DE TU GRUPO</p><h1>Aula</h1></div></header>
    <div class="seg-scroll">${pills.map(p => `<button class="pildora ${p.id === vista.aula ? 'sel' : ''}" data-acc="aula-filtro" data-id="${p.id}">${esc(p.txt)}</button>`).join('')}</div>
    ${cubitosTareas()}
    ${cabeza}
    <div class="desplaza">
      ${seccionTareas('hacer')}
      <div style="height:4px"></div>
    </div>`);
}

// ---------- Bandeja (en lugar del ranking): una sola lista, lo último que entró o se movió arriba ----------
// Avisos de la familia que todavía piden algo (también los usa el aviso de urgentes al entrar)
function pendientesFamilia() {
  if (!U || U.rol !== 'familia') return [];
  return avisosPara().filter(a => {
    if (a.evento && a.evento.dia < hoyIso()) return false;
    const r = S.lectura(a.id, U.familia);
    return !r || (a.accion && !r.resp);
  });
}
// Cada ítem: cuándo se movió por última vez, si lleva punto (pide algo o no se leyó) y su fila.
// Los eventos viven en la Agenda; en la Bandeja solo entran cuando piden confirmar o autorizar.
// Orden: lo urgente sin resolver siempre arriba; después, lo último que entró o se movió.
// Las tareas del personal viven en Aula u Oficina, con su propio + Nueva tarea
const tabTareas = () => (U.rol === 'familia' ? 'pendientes' : PESTANAS[U.rol][1].id);
// Orden: lo vencido primero y después por fecha límite; lo listo, lo último arriba
const ordenTareas = (x, y) => (x.est === 'listo' ? new Date(y.t) - new Date(x.t) : x.vence.localeCompare(y.vence) || (y.urg ? 1 : 0) - (x.urg ? 1 : 0));
const itemsTareas = () => (U ? S.tareasPara(U).flatMap(itemsTarea).sort(ordenTareas) : []);
// Arriba: Pendientes · Para revisar · Listos, con cuántas hay. Tocar uno deja solo ese estado; tocarlo de nuevo muestra todo
function filtrosTareas() {
  const c = { hacer: 0, revisar: 0, listo: 0 };
  itemsTareas().forEach(x => { c[x.est]++; });
  return `<div class="seg-scroll">${ETAPAS.map(([k, t]) => `<button class="pildora ${vista.tFiltro === k ? 'sel' : ''}" data-acc="t-filtro" data-f="${k}">${t} ${c[k]}</button>`).join('')}</div>`;
}
// En Mi aula los filtros son tres cubitos con número, y de entrada se ven los pendientes
function cubitosTareas() {
  const c = { hacer: 0, revisar: 0, listo: 0 }, f = vista.tFiltro || 'hacer', tono = { hacer: 'c-urg', revisar: 'c-leer', listo: 'c-conf' };
  itemsTareas().forEach(x => { c[x.est]++; });
  return `<div class="pend-resumen">${ETAPAS.map(([k, t]) => `<button class="pend-caja ${f === k ? 'sel' : tono[k]}" data-acc="t-filtro" data-f="${k}" aria-pressed="${f === k}"><span>${t}</span><b>${c[k]}</b></button>`).join('')}</div>`;
}
function seccionTareas(def = null) {
  const its = itemsTareas();
  const fil = vista.tFiltro || def;
  const ks = fil ? ETAPAS.filter(([k]) => k === fil) : ETAPAS;
  const vacio = { hacer: 'No tenés tareas pendientes.', revisar: 'Nada para revisar.', listo: 'Todavía nada listo.' };
  const html = ks.map(([k, t]) => { const l = its.filter(x => x.est === k); return !l.length && !fil ? '' : `<p class="seccion">${t}</p>${l.length ? `<div class="lista" style="gap:6px">${l.map(x => x.html).join('')}</div>` : `<p class="dia-vacio">${vacio[k]}</p>`}`; }).join('');
  return html || '<p class="seccion">Tareas</p><p class="dia-vacio">No tenés tareas. Se piden desde + Nueva tarea.</p>';
}
function itemsBandeja() {
  if (!U) return [];
  const items = [];
  if (U.rol === 'familia') {
    avisosPara().forEach(a => {
      if (a.evento && (a.evento.dia < hoyIso() || (a.accion !== 'confirmar' && a.accion !== 'autorizar' && a.accion !== 'agendar'))) return;
      items.push({ ...itemAviso(a), tipo: 'aviso', txt: a.titulo, avisoId: a.id });
    });
  } else avisosPara().filter(a => S.eqIds(a).includes(U.id) && autorAviso(a) !== U.id).forEach(a => items.push({ ...itemAviso(a), tipo: 'aviso', txt: a.titulo, avisoId: a.id }));
  S.consultasPara(U).forEach(c => items.push({ ...itemConsulta(c), tipo: tipoConsulta(c), txt: c.asunto }));
  S.retirosPara(U).forEach(r => items.push({ ...itemRetiro(r), tipo: 'aviso', txt: tituloPre(r) }));
  return items.sort((x, y) => (y.urg ? 1 : 0) - (x.urg ? 1 : 0) || new Date(y.t) - new Date(x.t));
}
// A cuál de los hijos le toca un aviso (si es para todos los hijos, no hace falta decirlo)
function hijosDelAviso(a) {
  if (!U || U.rol !== 'familia') return '';
  const f = S.familia(U.familia);
  const gs = gruposDeAlcance(a.alcance);
  const al = f.alumnos.filter(x => gs.includes(x.grupo));
  if (!al.length || (f.alumnos.length > 1 && al.length === f.alumnos.length)) return '';
  return al.map(x => x.nombre).join(' y ');
}
const RESP_CORTA = { autorizar: 'Autorizo', confirmar: 'Asisto', enterado: 'Enterado', agendar: 'Elegir horario' };
// El botón de respuesta: en Agenda abre los turnos libres en lugar de responder de una
// Una Agenda de varios días se muestra junta: "mié 16, jue 17 y vie 18 dic"
const diasTxt = a => {
  const ds = diasAgenda(a).map(d => d.dia);
  const mes = new Set(ds.map(d => d.slice(0, 7))).size === 1;
  const l = ds.map((d, i) => mes && i < ds.length - 1 ? deIso(d).toLocaleDateString(LOC, { weekday: 'short', day: 'numeric' }).replace('.', '') : fDiaCorto(d).replace(',', ''));
  return l.length > 1 ? l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1] : l[0] || '';
};
const variosDias = a => a.accion === 'agendar' && diasAgenda(a).length > 1;
// Un turno se muestra con su día: "Mié, 16 dic · 18:15"
const txtTurno = k => { const [d, h] = k.split(' '); return `${cap(fDiaCorto(d))} · ${h}`; };
const accResp = a => (a.accion === 'agendar' ? 'data-acc="turno-elegir"' : 'data-acc="responder" data-r="si"');
function itemAviso(a) {
  const r = S.lectura(a.id, claveResp());
  const pide = !!a.accion && !(r && r.resp);
  const nuevo = !r;
  const urg = a.prioridad === 'urgente';
  const cuando = a.evento ? `${cap(fDiaCorto(a.evento.dia))}${a.evento.hora ? ' · ' + a.evento.hora : ''}` : `${autorNombre(a)} · ${hace(a.fecha)}`;
  const sub = [hijosDelAviso(a), cuando].filter(Boolean).join(' · ');
  const lejos = pide && !!a.evento && a.evento.dia > isoDiaRel(7);
  // El botón está adentro del aviso; en la fila, el check verde cuando ya respondiste
  const html = filaU({ acc: 'aviso', id: a.id, ico: icoAviso(a), titulo: a.titulo, sub, nuevo, urg, der: derEstadoAviso(a) });
  return { t: a.fecha, punto: nuevo || pide, nuevo, pend: pide, urg: urg && pide, lejos, html };
}
// Una consulta se mueve cuando alguien escribe o cuando el equipo la cierra
function itemConsulta(c) {
  const e = estadoC(c);
  const hijo = U.rol === 'familia' && c.destino === 'docente' ? S.familia(c.familia).alumnos.filter(x => x.grupo === c.grupo).map(x => x.nombre).join(' y ') : '';
  const sub = [hijo, motivoConsulta(c)].filter(Boolean).join(' · ');
  return { t: S.movida(c), punto: e.punto, nuevo: e.nuevo, pend: e.pend, urg: c.prioridad === 'urgente' && e.pend, lejos: false,
    html: filaU({ acc: 'consulta', id: c.id, ico: fichaTipo(tipoConsulta(c)), titulo: c.asunto, sub, nuevo: e.nuevo, urg: c.prioridad === 'urgente', der: derC(c, e) }) };
}
// Fila universal de aviso, mensaje y tarea: no leído en negrita (como el correo), Urgente en rojo arriba del título,
// y a la derecha una sola cosa: un check verde con su palabra, un dato ("Lo abrió", "6 de 10"), un botón o la flecha
const derC = (c, e) => (e.hecha ? derCheck(e.et) : e.btn ? derBtn('consulta-resp', c.id, e.et) : derTxt(e.et)), derCheck = t => ({ k: 'check', t }), derTxt = t => (t ? { k: 'txt', t } : null), derBtn = (acc, id, t) => ({ k: 'btn', acc, id, t });
function filaU(o) {
  const txt = `<span class="rk-txt">${o.urg ? '<span class="rk-urgente">URGENTE</span>' : ''}<b>${esc(o.titulo)}</b><small>${esc(o.sub || '')}${o.extra ? (o.sub ? ' · ' : '') + o.extra : ''}</small></span>`;
  // Lo no leído lleva el puntito, como antes; lo resuelto, el título en gris
  const d = o.der, cls = `rk-fila${o.nuevo && !o.sinPunto ? '' : ' leida'}${(d && d.k === 'check') || o.apagada ? ' hecha' : ''}${vista.recien === o.id ? ' late-fila' : ''}`;
  // Lo no leído se ve con su color y lo leído apagado: ya no lleva puntito rojo
  const punto = '';
  if (d && d.k === 'btn') return `<div class="${cls}"><button class="rk-toca" data-acc="${o.acc}" data-id="${o.id}">${o.ico}${txt}${punto}</button><button class="mini-boton" data-acc="${d.acc}" data-id="${d.id}">${esc(d.t)}</button></div>`;
  const der = !d ? `<span class="rk-chev">${ICONO.chevron}</span>` : d.k === 'check' ? `<span class="rk-estado bien">${ICONO.check}${esc(d.t)}</span>` : `<span class="rk-estado">${esc(d.t)}</span>`;
  return `<button class="${cls}" data-acc="${o.acc}" data-id="${o.id}">${o.ico}${txt}${punto}${der}</button>`;
}
// Lo que queda escrito cuando ya respondiste un aviso
const PASADO = { enterado: 'Enterado', autorizar: 'Autorizado', confirmar: 'Asiste', agendar: 'Turno elegido' };
function filaBandeja(acc, id, ico, titulo, sub, et, punto, hecha, clase = '', extra = '') {
  return filaU({ acc, id, ico, titulo, sub, extra, nuevo: punto, der: hecha ? derCheck(et) : derTxt(et) });
}
// ---------- Buscador tipo Gmail: solo la barra; al tocarla aparecen los filtros en una fila ----------
const FILTROS_BUSCA = [['aviso', 'Avisos'], ['tramite', 'Tareas'], ['consulta', 'Mensajes'], ['sinleer', 'No leídos']];
// El personal también ve en la Bandeja lo que mandó, con cuántos faltan: es el único lugar de los mensajes
const filtrosBusca = k => (k === 'bandeja' && U && U.rol === 'familia' ? FILTROS_BUSCA.filter(([id]) => id !== 'tramite') : k === 'bandeja' && U ? [['enviados', 'Enviados'], ...FILTROS_BUSCA.filter(([id]) => id !== 'tramite').map(([id, t]) => [id, id === 'sinleer' && estadoBusca(k).enviados ? 'Faltan' : t])] : FILTROS_BUSCA);
function estadoBusca(k) { vista.busca = vista.busca || {}; return (vista.busca[k] = vista.busca[k] || { q: '', tipo: null, sinLeer: false, enviados: false, abierto: false }); }
const buscaActiva = k => { const e = estadoBusca(k); return !!(e.q.trim() || e.tipo || e.sinLeer || e.enviados); };
function buscador(k) {
  const e = estadoBusca(k), ver = e.abierto || buscaActiva(k);
  return `<div class="busca">
    <label class="campo"><input data-busca="${k}" type="search" placeholder="Buscar por asunto" aria-label="Buscar por asunto" value="${esc(e.q)}"></label>
    <div class="filtros-fila" ${ver ? '' : 'hidden'}>${filtrosBusca(k).map(([id, t]) => `<button class="pildora ${(id === 'sinleer' ? e.sinLeer : id === 'enviados' ? e.enviados : e.tipo === id) ? 'sel' : ''}" data-acc="busca-f" data-k="${k}" data-id="${id}">${t}</button>`).join('')}</div>
  </div>`;
}
const pasaBusca = (k, tipo, sinLeer) => { const e = estadoBusca(k); return (!e.tipo || e.tipo === tipo) && (!e.sinLeer || sinLeer); };
// El texto se filtra sin redibujar, para no perder el teclado
const sinTildes = t => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function filtrarBusca(k) {
  if (k === 'ofi') return filtrarPersonas();
  const q = sinTildes(estadoBusca(k).q.trim());
  const p = [...raiz.querySelectorAll(`[data-busca="${k}"]`)].pop()?.closest('.pantalla');
  if (!p) return;
  let n = 0;
  for (const x of p.querySelectorAll('.desplaza [data-txt]')) { const ok = x.hasAttribute('data-solo-busca') ? !!q && sinTildes(x.dataset.txt).includes(q) : !q || sinTildes(x.dataset.txt).includes(q); x.style.display = ok ? '' : 'none'; if (ok) n++; }
  const nada = p.querySelector('[data-busca-nada]');
  if (nada) nada.style.display = n ? 'none' : '';
}
document.addEventListener('input', ev => { const k = ev.target.dataset && ev.target.dataset.busca; if (k) { estadoBusca(k).q = ev.target.value; filtrarBusca(k); } });
// Al salir del buscador, la fila se esconde solo si no quedó texto ni filtro marcado
document.addEventListener('focusout', ev => {
  const k = ev.target.dataset && ev.target.dataset.busca;
  if (!k) return;
  setTimeout(() => {
    const e = estadoBusca(k);
    if (document.activeElement && document.activeElement.dataset && document.activeElement.dataset.busca === k) return;
    e.abierto = false;
    if (buscaActiva(k)) return;
    for (const f of raiz.querySelectorAll(`[data-busca="${k}"]`)) { const fila = f.closest('.busca').querySelector('.filtros-fila'); if (fila) fila.hidden = true; }
  }, 250);
});
document.addEventListener('focusin', ev => { const k = ev.target.dataset && ev.target.dataset.busca; if (k) { estadoBusca(k).abierto = true; const f = ev.target.closest('.busca').querySelector('.filtros-fila'); if (f) f.hidden = false; } });
function pantallaPendientes() {
  if (vista.verEnviados) { vista.busca = {}; const e = estadoBusca('bandeja'); Object.assign(e, { enviados: true, sinLeer: vista.verEnviados === 'faltan', abierto: true }); vista.verEnviados = null; }
  const env = U.rol !== 'familia' && estadoBusca('bandeja').enviados;
  const items = (env ? misComunicaciones(U.rol === 'docente' ? U.grupos : GRUPOS.map(g => g.id)).map(x => ({ t: x.fecha, tipo: x.tipo, punto: x.sinLeer, nuevo: x.sinLeer, txt: x.titulo, html: filaCom(x) })) : itemsBandeja())
    .map(x => ({ ...x, nuevo: x.nuevo ?? x.punto, pend: x.pend ?? x.punto }));
  const n = env ? 0 : items.filter(x => x.nuevo).length, pendientes = env ? 0 : items.filter(x => x.nuevo || x.pend).length;
  const sub = env ? `${items.length} enviados · ${items.filter(x => x.punto).length} con gente que falta` : n ? `${n} sin leer · lo urgente y lo último arriba` : 'Lo último arriba';
  // El personal compone desde la misma pantalla Nuevo que en el aula y en Comunicar
  const nuevo = puede('aviso') || puede('mensaje') ? `<button class="boton-publicar ancho" data-acc="nuevo">${ICONO.mas} Nuevo</button>` : '';
  // Los eventos para más adelante se juntan en una sola fila que se despliega
  const buscando = buscaActiva('bandeja');
  let filas = items.filter(x => pasaBusca('bandeja', x.tipo, x.nuevo)).map(x => ({ ...x, html: x.html.replace(/^(\s*<\w+ )/, `$1data-txt="${esc((x.txt || (x.html.match(/<b>(.*?)<\/b>/) || [])[1] || '').toLowerCase())}" `) }));
  // Al escribir, el buscador también encuentra lo que mandaste (misma regla para todos)
  if (!env && U.rol !== 'familia') {
    const ya = new Set(filas.map(x => (x.html.match(/data-id="([^"]*)"/) || [])[1]));
    misComunicaciones(U.rol === 'docente' ? U.grupos : GRUPOS.map(g => g.id)).filter(x => !ya.has(x.id) && pasaBusca('bandeja', x.tipo, x.sinLeer))
      .forEach(x => filas.push({ soloBusca: true, html: filaCom(x).replace(/^<button /, '<button data-solo-busca style="display:none" ') }));
  }
  const lejos = filas.filter(x => x.lejos);
  if (lejos.length > 1 && !vista.verLejos && !buscando) {
    const k = filas.indexOf(lejos[0]);
    filas = filas.filter(x => !x.lejos);
    filas.splice(k, 0, { html: `<button class="rk-fila" data-acc="ver-lejos">${fichaTipo('aviso')}<span class="rk-txt"><b>${lejos.length} eventos más adelante</b><small>Para responder con tiempo</small></span><span class="rk-chev">${ICONO.chevron}</span></button>` });
  }
  const dias = S.rachaHoy(U.id);
  const alDia = pendientes || buscando ? '' : `<div class="todo-listo"><span class="sello-ok">${ICONO.check}</span><b>Estás al día</b><p>${dias > 1 ? `Van ${dias} días seguidos sin nada pendiente.` : 'No queda nada por responder ni por leer.'}</p></div>`;
  vista.celebra = false;
  montar(`
    <header class="cab"><div><p class="etiqueta">TODO EN UN LUGAR</p><h1>Bandeja</h1><p class="cab-sub">${sub}</p></div></header>
    ${buscador('bandeja')}
    <div class="desplaza">
      ${alDia}
      ${filas.length ? (alDia && filas.some(x => !x.soloBusca) ? '<p class="seccion">Lo último</p>' : '') + filas.map(x => x.html).join('') : ''}
      <p class="dia-vacio" data-busca-nada style="display:${filas.some(x => !x.soloBusca) || alDia ? 'none' : ''}">${env && !items.length ? 'Todavía no mandaste nada.' : buscando ? 'No hay nada con eso.' : 'Todavía no hay nada acá.'}</p>
      <div style="height:4px"></div>
    </div>${nuevo}`);
  vista.recien = null;  filtrarBusca('bandeja');
}

// ---------- Consultas y mensajes ----------
// No es un chat: cada consulta tiene asunto, va atada a un aviso o a un tema, llega a una sola persona
// (la docente del grupo o Dirección) y queda abierta hasta que el equipo la marca resuelta. Llega como un ítem más de la Bandeja.
const TEMA_TXT = { comunicado: 'Sobre un aviso', clase: 'Algo de la clase', pedido: 'Un pedido', reclamo: 'Un reclamo', pago: 'Un pago', documento: 'Un documento', otro: 'Otro tema' };
// En un mensaje entre dos del personal, cada uno es su propio lado
const ladoU = (c = null) => (c && c.interno ? U.id : U.rol === 'familia' ? 'familia' : 'personal');
const otroInterno = c => nomUsr(c.autorId === U.id ? c.paraId : c.autorId);
const nombrePersonal = c => (c.destino === 'docente' ? grupoPorId(c.grupo).docente : secTxt(c.destino) || 'Dirección');
function nombreFamilia(c) {
  const f = S.familia(c.familia);
  const al = f.alumnos.filter(a => a.grupo === c.grupo).map(a => a.nombre).join(', ');
  return `${f.nombre}${al ? ' · ' + al : ''}`;
}
const otroLado = c => (c.interno ? otroInterno(c) : U.rol === 'familia' ? nombrePersonal(c) : nombreFamilia(c));
// En qué está la consulta para quien mira. Solo el equipo la cierra; la familia responde o marca enterado.
// punto: le toca a este usuario (algo nuevo sin abrir, un mensaje que pide respuesta, o una consulta para cerrar).
// Cobro: el trámite de una cuota. Te toca (pagar y subir el comprobante) → En revisión → Listo.
// Etiqueta de estado arriba a la derecha, igual en toda hoja: naranja te toca, gris esperando, verde listo, rojo urgente
const chipEstado = (et, tono = '') => `<span class="rk-estado ${tono}" style="margin-left:auto">${tono === 'bien' ? ICONO.check : ''}${esc(et)}</span>`;
const pagoCobro = c => (c.cobro ? S.pagosDe(c.familia).find(p => p.mes === c.cobro) : null);
// Mismo vocabulario para toda consulta o trámite: Nuevo / Te toca (naranja), Esperando (gris), Listo (verde)
function estadoC(c) {
  const lado = ladoU(c), u = S.ultimo(c), nuevo = S.sinVer(c, lado);
  // El otro lado de la conversación: un compañero, la familia o el personal
  const otro = c.interno ? (c.autorId === U.id ? c.paraId : c.autorId) : lado === 'familia' ? 'personal' : 'familia';
  if (S.resuelta(c)) return { et: 'Listo', hecha: true, nuevo, pend: false, punto: nuevo };
  // Si lo último lo escribiste vos: si el otro lo abrió o no. Si lo escribió el otro: nada (negrita hasta abrirlo)
  if (u.de === lado) return { et: S.sinVer(c, otro) ? 'No lo abrió' : 'Lo abrió', nuevo, pend: false, punto: nuevo };
  return { et: 'Responder', btn: true, nuevo, pend: true, punto: true };
}
function motivoConsulta(c) {
  const lado = ladoU(c), u = S.ultimo(c), h = S.hilo(c);
  const p = pagoCobro(c);
  if (p && p.estado !== 'pagado' && lado === 'familia' && !S.resuelta(c)) {
    const m = mesesCuota().find(x => x.id === p.mes);
    return `${pesos(p.monto)} · ${m && m.vence < new Date() ? 'venció' : 'vence'} el ${m ? m.vence.getDate() : 10} de ${fMesCorto(p.mes).toLowerCase()}`;
  }
  if (S.resuelta(c) && !S.sinVer(c, lado)) return `Con ${otroLado(c)} · resuelta ${hace(c.cerrada.el)}`;
  if (u.de !== lado) {
    if (u.enterado) return `${otroLado(c)} marcó enterado · ${hace(u.el)}`;
    if (h.length === 1) return `${TIPO[tipoConsulta(c)][2]} de ${otroLado(c)} · ${hace(u.el)}`;
    return `${c.de === lado ? 'Respondida por' : 'Respuesta de'} ${otroLado(c)} · ${hace(u.el)}`;
  }
  return h.length === 1 ? `Para ${otroLado(c)} · ${hace(u.el)}` : `Respondiste · ${hace(u.el)}`;
}
function estadoConsulta(c) {
  const e = estadoC(c);
  if (e.hecha) return `<span class="rk-estado bien">${ICONO.check}${esc(e.et)}</span>`;
  return e.et && !e.btn ? `<span class="rk-estado">${esc(e.et)}</span>` : `<span class="rk-chev">${ICONO.chevron}</span>`;
}
// Fila de historial (Aula, Mi aula, Comunicar)
function filaConsultaLista(c) {
  const e = estadoC(c);
  return filaU({ acc: 'consulta', id: c.id, ico: fichaTipo(tipoConsulta(c)), titulo: c.asunto, sub: motivoConsulta(c), nuevo: e.nuevo, urg: c.prioridad === 'urgente', der: derC(c, e) });
}
// En el Aula, la familia solo tiene el link para consultar; las consultas viven en la Bandeja
function bloqueConsultasFamilia(pill) {
  const para = pill === 'colegio' ? unirY(rut('consulta').map(secTxt)) : grupoPorId(pill).docente;
  const datos = pill === 'colegio' ? `data-destino="consulta"` : `data-grupo="${pill}"`;
  return `<div class="centro-chico"><button class="ver-todos" data-acc="consultar" ${datos}>${ICONO.mensaje.replace('<svg', '<svg width="15" height="15" style="vertical-align:-3px;margin-right:4px"')}Consultar a ${esc(para)}</button></div>`;
}
// Link chico al pie de un aviso (familia). Si ya consultó sobre ese aviso, lleva a esa consulta.
function linkConsultar(a) {
  if (U.rol !== 'familia') return '';
  const ya = S.consultasPara(U).find(c => c.avisoId === a.id);
  if (ya) return `<p class="seccion">Consultaste esto</p>${filaConsultaLista(ya)}`;
  return `<div class="centro-chico"><button class="ver-todos" data-acc="consultar" data-aviso="${a.id}">Consultar sobre este aviso</button></div>`;
}

// Hoja de una consulta o trámite, como una conversación: arriba qué es, con quién y en qué está;
// en el medio el ida y vuelta (lo tuyo a la derecha); abajo, una sola acción principal si la hay y el campo para escribir.
const horaCorta = iso => new Date(iso).toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: ZONA });
function diaHilo(iso) { const d = isoDia(new Date(iso)); return d === hoyIso() ? 'Hoy' : d === isoDiaRel(-1) ? 'Ayer' : cap(fDiaCorto(d)); }
function hiloHtml(c, lado, nombre, desde = 0) {
  let dia = '', antes = null;
  return S.hilo(c).slice(desde).map(x => {
    let out = '';
    const d = diaHilo(x.el);
    if (d !== dia) { out += `<p class="cc-dia">${esc(d)}</p>`; dia = d; antes = null; }
    if (x.enterado) { antes = null; return out + `<p class="cc-nota">${esc(x.de === lado ? 'Marcaste enterado' : `${nombre(x)} marcó enterado`)} · ${esc(horaCorta(x.el))}</p>`; }
    const mio = x.de === lado;
    const quien = !mio && antes !== x.de ? `<small class="cc-quien">${esc(nombre(x))}</small>` : '';
    antes = x.de;
    return out + `<div class="cc-b ${mio ? 'mio' : ''}">${quien}<div class="cc-globo">${x.texto ? `<p>${esc(x.texto)}</p>` : ''}${x.adjunto ? filaAdjunto(x.adjunto, true) : ''}${(x.adjuntos || []).map(y => filaAdjunto(y, true)).join('')}<time>${esc(horaCorta(x.el))}</time></div></div>`;
  }).join('');
}
const campoEscribir = c => `<div class="lista" data-adj-zona="cc" data-solo="1">${filasPendientes('cc')}</div>
  <div class="cc-escribir"><label class="boton-icono cc-clip" aria-label="Adjuntar imagen o PDF">${ICONO.clip}<input type="file" accept="image/*,application/pdf" data-adj="cc" hidden></label>
    <textarea data-cc="respuesta" rows="1" maxlength="400" placeholder="Escribí un mensaje"></textarea>
    <button class="cc-enviar" data-acc="cc-responder" data-id="${c.id}" aria-label="Enviar">${ICONO.enviar}</button></div>`;
function abrirConsulta(id) {
  const c = S.consulta(id);
  if (!c) return;
  const lado = ladoU(c);
  pendAdj.cc = [];
  if (S.marcarVisto(c.id, lado)) insignias();
  const a = c.avisoId ? S.aviso(c.avisoId) : null;
  const fam = c.interno ? '' : nombreFamilia(c).split(' · ')[0], per = c.interno ? otroInterno(c) : nombrePersonal(c);
  const nombre = x => (c.interno ? nomUsr(x.de) : x.de === 'familia' ? fam : per);
  const tipo = tipoConsulta(c), e = estadoC(c);
  const chip = e.hecha ? chipEstado('Listo', 'bien') : e.et && !e.btn ? chipEstado(e.et) : '';
  const tag = [TIPO[tipo][2].toUpperCase(), c.prioridad === 'urgente' ? 'URGENTE' : '', c.cobro ? 'CUOTA' : c.interno ? '' : esc(TEMA_TXT[c.tema].toUpperCase())].filter(Boolean).join(' · ');
  const u = S.ultimo(c);
  // El pie es igual para todos los tipos: si te piden algo, un botón para responder que sí; siempre, el campo para escribir;
  // y el equipo la cierra con el mismo link chico. Lo que cambia por tipo es solo el color y el código.
  let pie;
  if (S.resuelta(c)) {
    pie = `<div class="respuesta-hecha">${ICONO.check}<span>${tipo === 'tramite' ? 'Hecha' : c.interno ? 'Resuelta' : lado === 'personal' ? 'La marcaste resuelta' : `${esc(per)} la dio por resuelta`} · ${esc(diaHilo(c.cerrada.el).toLowerCase())} ${esc(horaCorta(c.cerrada.el))}</span></div>`;
  } else {
    // Una sola regla de botón por tipo. Aviso: quien lo recibe tiene "Estoy enterado".
    // Mensaje: nunca botón, solo el campo. Tarea: quien la tiene que hacer tiene "Hecho".
    const haceLaTarea = tipo === 'tramite' && (c.de === 'familia' ? lado === 'personal' : lado === 'familia');
    const enterado = tipo === 'aviso' && lado === 'familia' && !S.hilo(c).some(x => x.de === 'familia');
    const boton = enterado ? `<button class="boton boton-primario" data-acc="cc-enterado" data-id="${c.id}">${ICONO.check} Estoy enterado</button>`
      : haceLaTarea ? `<button class="boton boton-primario" data-acc="cc-resolver" data-id="${c.id}">${ICONO.check} Hecho</button>` : '';
    const cerrar = (lado === 'personal' || c.interno) && !haceLaTarea ? `<div class="centro-chico"><button class="ver-todos" data-acc="cc-resolver" data-id="${c.id}">${icoChico(ICONO.check)}Marcar resuelta</button></div>` : '';
    pie = `<div class="det-acc">${boton}</div><div class="det-campo">${campoEscribir(c)}</div>` + cerrar;
  }
  // Si lo empezó el equipo, es un aviso: el mensaje y toda su información arriba, y debajo las respuestas
  const esAviso = tipo === 'aviso';
  let cuerpo = '';
  if (esAviso) {
    const p = pagoCobro(c), datos = [];
    if (p) {
      datos.push(`<div class="det-dato"><i>${ICONO.pagos}</i>${pesos(p.monto)} · cuota de ${esc(fMesCorto(p.mes).toLowerCase())}</div>`);
      const m = mesesCuota().find(x => x.id === p.mes), mesTxt = esc(fMesCorto(p.mes).toLowerCase());
      const vencio = m && m.vence < new Date();
      datos.push(`<div class="det-dato"><i>${ICONO.calendario}</i>${p.estado === 'pagado' ? `Pagada · recibo N.º ${String(p.recibo).padStart(6, '0')}` : `${vencio ? 'Venció' : 'Vence'} el ${m ? m.vence.getDate() : 10} de ${mesTxt}`}</div>`);
      datos.push(`<div class="det-dato"><i>${ICONO.info}</i>Por transferencia o en Administración</div>`);
    }
    cuerpo = `<p class="det-texto">${esc(c.texto)}</p>${c.adjunto ? filaAdjunto(c.adjunto) : ''}${datos.length ? `<div class="det-filas">${datos.join('')}</div>` : ''}`;
  }
  const quien = esAviso ? (lado === 'familia' ? `De ${per} · ${hace(c.el)}` : `Para ${fam} · ${hace(c.el)}`) : `Con ${lado === 'familia' || c.interno ? per : fam}`;
  const resto = S.hilo(c).length > (esAviso ? 1 : 0) ? `<div class="cc-hilo">${hiloHtml(c, lado, nombre, esAviso ? 1 : 0)}</div>` : '';
  const mio = U.rol === 'familia' ? c.de === 'familia' && c.familia === U.familia && !c.autorId : autorConsulta(c) === U.id;
  const html = `<div class="det cc-det" data-hoja-cc="${c.id}">
    <div class="det-tag">${fichaTipo(tipo, 44)}<span class="rk-etiqueta">${tag}</span>${chip}${mio ? linksEdArriba('consulta', c.id) : ''}</div>
    <div><h2>${esc(c.asunto)}</h2><p class="cab-sub">${esc(quien)}${c.editado ? ' · Editado' : ''}</p></div>
    ${a ? `<button class="rk-fila" data-acc="aviso" data-id="${a.id}">${icoAviso(a)}<span class="rk-txt"><b>${esc(a.titulo)}</b><small>El aviso relacionado</small></span><span class="rk-chev">${ICONO.chevron}</span></button>` : ''}
    ${cuerpo}
    ${resto}
    <div class="det-pie">${pie}
    ${mio ? bloqueVieron('consulta', c.lote || c.id) : bloqueOtroC(c, e, c.interno ? otroInterno(c) : lado === 'familia' ? per : fam)}
    ${mio ? `<div class="det-ed">${menuEnviado('consulta', c.id)}</div>` : ''}</div>
  </div>`;
  enLugar(`[data-hoja-cc="${c.id}"]`, html, () => { vista.edit = null; refrescar(); });
}
// Cuota: cuando la familia manda un adjunto en el trámite, es el comprobante. En la maqueta,
// Administración lo confirma sola a los pocos segundos para poder ver el recorrido completo desde Familia.
function simularConfirmacion(id) {
  setTimeout(() => {
    const c = S.consulta(id);
    if (!U || U.rol !== 'familia' || !c || S.resuelta(c)) return;
    confirmarCobro(id);
    insignias(); sonar('sello'); toast('Administración confirmó tu pago y te mandó el recibo.', 3600);
    if (capaActual && capaActual.querySelector('.cc-det')) abrirConsulta(id); else refrescar();
  }, 7000);
}
// Cerrar una cuota es confirmar el pago: queda registrado y el recibo va como Aviso a la familia
function confirmarCobro(id) {
  const c = S.consulta(id), p = pagoCobro(c);
  if (!p) { S.cerrarConsulta(id); return; }
  if (p.estado !== 'pagado') S.registrarPago(p.id, 'Transferencia');
  enviarReciboAviso(p);
  S.responderConsulta(id, 'Pago confirmado. Te mandé el recibo.', 'personal', true);
}
// El recibo es un Aviso a la familia con el PDF y Estoy enterado: queda en su Bandeja, en su Legajo y en Enviados de quien lo manda
function enviarReciboAviso(p) {
  const nro = String(p.recibo).padStart(6, '0'), mes = fMesCorto(p.mes).toLowerCase(), f = S.familia(p.familia);
  const pdf = { tipo: 'pdf', nombre: `Recibo N.º ${nro} · cuota de ${mes}.pdf`,
    url: pdfSimple(`Recibo N.º ${nro}`, [`Cuota de ${mes} · ${f.nombre}`, '', `Importe: ${pesos(p.monto)}`, `Medio: ${p.medio}`, `Fecha: ${fDiaLargo(p.pagadoEl)}`], INSTITUCION.nombre) };
  return S.publicar({ titulo: `Recibo de ${mes}`, texto: `N.º ${nro} · cuota de ${mes}.`, autor: U.rol, autorId: U.id, alcance: { tipo: 'todos', familias: [f.id] },
    prioridad: 'info', accion: 'enterado', evento: null, adjuntos: [pdf], recibo: p.id });
}
// Marcar resuelta: el mismo link para todo. Si escribiste algo, primero se manda.
// En una cuota confirma el pago; en un pedido de documento, si todavía no se mandó, se arma y se manda el PDF.
function resolverUI(id) {
  const t = capaActual && capaActual.querySelector('[data-cc="respuesta"]');
  const txt = t ? t.value.trim() : '', adj = pendAdj.cc[0] || null;
  if ((txt || adj) && !S.responderConsulta(id, txt, ladoU(S.consulta(id)), false, adj)) { toast('El adjunto pesa demasiado para la demo'); return; }
  pendAdj.cc = [];
  const c = S.consulta(id);
  if (c.cobro) { confirmarCobro(id); toast('Pago confirmado. A la familia le llega el recibo.'); }
  else { S.cerrarConsulta(id); toast(tipoConsulta(c) === 'tramite' ? 'Listo, quedó hecha' : 'Marcada como resuelta'); }
  insignias(); sonar('sello'); vibrar('exito');
  abrirConsulta(id);
}
// El equipo puede responder y, en el mismo paso, marcarla resuelta
function campoRespuesta(c, equipo = false, sumar = false) {
  const campo = `<label class="campo"><span>${sumar ? 'Agregar algo más' : 'Tu respuesta'}</span><textarea data-cc="respuesta" maxlength="400" placeholder="${sumar ? 'Si te faltó algo, sumalo acá' : 'Escribí la respuesta'}"></textarea></label>
    <div class="lista" data-adj-zona="cc">${zonaAdj('cc')}</div>`;
  if (!equipo) return `${campo}<button class="boton boton-primario" data-acc="cc-responder" data-id="${c.id}">${ICONO.enviar} ${sumar ? 'Agregar' : 'Responder'}</button>`;
  return `${campo}<div class="dos-botones"><button class="boton boton-secundario" data-acc="cc-responder" data-id="${c.id}">Responder</button>
    <button class="boton boton-primario" data-acc="cc-responder" data-id="${c.id}" data-cerrar="1">Responder y cerrar</button></div>
    <button class="boton boton-fantasma" data-acc="cc-cerrar" data-id="${c.id}">Marcar resuelta sin responder</button>`;
}
function responderConsultaUI(id, cerrar = false) {
  const t = capaActual && capaActual.querySelector('[data-cc="respuesta"]');
  const txt = t ? t.value.trim() : '';
  const adj = pendAdj.cc[0] || null;
  if (!txt && !adj) { toast('Falta la respuesta'); if (t) t.focus(); return; }
  const c = S.responderConsulta(id, txt, ladoU(S.consulta(id)), cerrar, adj);
  if (!c) { toast('El adjunto pesa demasiado para la demo. Probá con uno más liviano.', 3600); return; }
  pendAdj.cc = [];
  insignias(); sonar('sello'); vibrar('exito');
  const para = c.interno ? otroInterno(c) : U.rol === 'familia' ? nombrePersonal(c) : S.familia(c.familia).nombre;
  if (c.cobro && adj && U.rol === 'familia') simularConfirmacion(id);
  toast(cerrar ? `Respuesta enviada y consulta resuelta` : U.rol === 'familia' || c.interno ? `Le llegó a ${para}, en la misma consulta` : `Respuesta enviada a ${para}`);
  abrirConsulta(id);
}
function cerrarConsultaUI(id) {
  if (U.rol === 'familia') return;
  S.cerrarConsulta(id); insignias(); sonar('sello'); vibrar('exito'); toast('Marcada como resuelta');
  abrirConsulta(id);
}

// Nueva consulta (familia) o mensaje a una familia (docente)
const bc = {};
function abrirNuevaConsulta({ aviso = null, grupo = null, destino = null } = {}) {
  const a = aviso ? S.aviso(aviso) : null;
  for (const k of Object.keys(bc)) delete bc[k];
  if (U.rol === 'familia') {
    const f = S.familia(U.familia);
    let g = grupo;
    if (a) g = (f.alumnos.find(x => gruposDeAlcance(a.alcance).includes(x.grupo)) || f.alumnos[0]).grupo;
    if (!g) g = f.alumnos[0].grupo;
    // La familia no elige a quién: la docente del grupo, o la sección que recibe consultas generales o pagos
    const pago = !a && destino === 'pago';
    const dest = a ? (a.autor === 'docente' ? 'docente' : rut('consulta')[0]) : pago ? rut('pago')[0] : destino === 'consulta' ? rut('consulta')[0] : 'docente';
    Object.assign(bc, { avisoId: a ? a.id : null, grupo: g, destino: dest, esPago: pago, tema: a ? 'comunicado' : pago ? 'pago' : 'clase', asunto: a ? a.titulo.slice(0, 60) : '', texto: '', familia: U.familia });
  } else {
    const fams = familiasParaEscribir();
    const destino = U.rol === 'docente' ? 'docente' : areaU();
    Object.assign(bc, { avisoId: null, grupo: U.rol === 'docente' ? grupoActivo() : null, destino, tema: destino === 'administracion' ? 'pago' : 'clase', asunto: '', texto: '', familia: fams[0].id });
  }
  dibujarNuevaConsulta();
}
// La maestra escribe a las familias de su grupo; Dirección y Administración, a cualquiera
function familiasParaEscribir() {
  const todas = S.estado().familias;
  return U.rol === 'docente' ? todas.filter(x => x.alumnos.some(y => U.grupos.includes(y.grupo))) : todas;
}
const alumnosTxt = f => (U.rol === 'docente' ? f.alumnos.filter(x => U.grupos.includes(x.grupo)) : f.alumnos).map(x => x.nombre).join(', ');
function dibujarNuevaConsulta() {
  const fam = U.rol === 'familia';
  const para = fam ? (bc.destino === 'docente' ? `${grupoPorId(bc.grupo).docente} · ${grupoPorId(bc.grupo).nombre}` : secTxt(bc.destino)) : null;
  const a = bc.avisoId ? S.aviso(bc.avisoId) : null;
  const temas = bc.esPago || (!fam && bc.destino === 'administracion') ? ['pago', 'otro'] : fam ? ['clase', 'pedido', 'reclamo', 'otro'] : ['clase', 'pedido', 'otro'];
  const fams = fam ? [] : familiasParaEscribir();
  // En escritorio se escribe como en una conversación: la caja de escribir con enviar, abajo de todo
  const ancho = !!(window.matchMedia && window.matchMedia('(min-width: 1100px)').matches);
  const info = `<p class="cab-sub" style="margin:0;font-size:13px">${fam ? `Le llega solo a ${esc(para)}. Pueden ir y venir hasta que la marquen como resuelta.` : 'Le llega solo a esa familia, en su Bandeja. Puede responder o marcarlo enterado; vos la marcás resuelta cuando corresponda.'}</p>`;
  const html = `<div class="form cc-nueva">
    <h2 style="margin:0;font-size:22px;font-weight:900">${fam ? 'Consultar' : 'Escribir a una familia'}</h2>
    ${fam ? `<div class="campo"><span>Para</span><div class="opciones"><span class="opcion sel">${ICONO.perfil}${esc(para)}</span></div></div>`
      : `<label class="campo"><span>Familia</span><select data-cc="familia">${fams.map(f => `<option value="${f.id}" ${f.id === bc.familia ? 'selected' : ''}>${esc(f.nombre)} · ${esc(alumnosTxt(f))}</option>`).join('')}</select></label>`}
    ${a ? `<div class="campo"><span>Sobre</span><div class="opciones"><span class="opcion sel">${ICONO.megafono}${esc(a.titulo)}</span></div></div>`
      : `<div class="campo"><span>Tema</span><div class="opciones">${temas.map(t => `<button class="opcion ${bc.tema === t ? 'sel' : ''}" data-acc="cc-op" data-k="tema" data-v="${t}">${TEMA_TXT[t]}</button>`).join('')}</div></div>`}
    <label class="campo"><span>Asunto</span><input data-cc="asunto" maxlength="60" placeholder="${fam ? 'Ej.: Horario de salida del jueves' : 'Ej.: Sofía dejó la carpeta'}" value="${esc(bc.asunto)}"></label>
    ${ancho ? `${info}
    <div class="det-pie"><div class="cc-escribir"><textarea data-cc="texto" rows="1" maxlength="400" placeholder="${fam ? 'Lo que querés consultar' : 'Lo que la familia tiene que saber'}" aria-label="Mensaje">${esc(bc.texto)}</textarea>
      <button class="cc-enviar" data-acc="cc-enviar" aria-label="Enviar">${ICONO.enviar}</button></div></div>`
    : `<label class="campo"><span>Mensaje</span><textarea data-cc="texto" maxlength="400" placeholder="${fam ? 'Lo que querés consultar' : 'Lo que la familia tiene que saber'}">${esc(bc.texto)}</textarea></label>
    ${info}
    <button class="boton boton-primario" data-acc="cc-enviar">${ICONO.enviar} Enviar</button>`}
  </div>`;
  const abierta = capaActual && capaActual.querySelector('.cc-nueva');
  if (abierta) { const m = capaActual.querySelector('.modal'); const y = m.scrollTop; m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = y; }
  else abrirHoja(html);
}
document.addEventListener('input', ev => {
  const k = ev.target.dataset && ev.target.dataset.cc;
  if (k && k !== 'respuesta') bc[k] = ev.target.value;
});
document.addEventListener('change', ev => {
  const k = ev.target.dataset && ev.target.dataset.cc;
  if (k && k !== 'respuesta') bc[k] = ev.target.value;
});
function enviarConsulta() {
  if (!bc.asunto.trim()) { toast('Falta el asunto'); capaActual.querySelector('[data-cc="asunto"]').focus(); return; }
  if (!bc.texto.trim()) { toast('Falta el mensaje'); capaActual.querySelector('[data-cc="texto"]').focus(); return; }
  if (U.rol !== 'familia' && U.rol !== 'docente') bc.grupo = S.familia(bc.familia).alumnos[0].grupo;
  const id = S.nuevaConsulta({ de: ladoU(), familia: bc.familia, grupo: bc.grupo, destino: bc.destino, avisoId: bc.avisoId, tema: bc.tema, asunto: bc.asunto.trim(), texto: bc.texto.trim() });
  const c = S.consulta(id);
  cerrarHoja(true);
  sonar('sello'); vibrar('exito');
  const mostrar = () => { const f = raiz.querySelector(`.pantalla:not(.saliendo) [data-acc="consulta"][data-id="${id}"]`); if (f && f.scrollIntoView) f.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  irA('pendientes'); setTimeout(mostrar, 350);
  toast(U.rol === 'familia' ? 'Tu consulta quedó arriba de todo en tu Bandeja. Te avisamos cuando respondan.' : `Tu mensaje a ${S.familia(c.familia).nombre} quedó arriba de todo en tu Bandeja.`, 4200);
}

// ---------- Tareas: una sola forma para todo lo que alguien le pide a otro ----------
// Se reparte en partes: una por persona o familia (en un boletín, una por curso y área). Cada parte pasa por las
// mismas tres etapas: Por hacer → Para revisar → Listo. A quien la hace le llega su parte a la Bandeja; quien revisa
// la aprueba o la devuelve con un comentario; quien la pidió sigue las tres etapas.
const nombreU = id => { const u = USUARIOS.find(x => x.id === id); if (!u) return ''; return `${u.nombre} · ${u.rol === 'docente' ? grupoPorId(u.grupos[0]).nombre : u.cargo}`; };
const quienAsigna = t => (U.rol === 'familia' ? autorNombre({ autor: t.autor }) : nombreU(t.autor));
const nombreClave = k => (k.startsWith('f:') ? S.familia(k.slice(2)).nombre : k.startsWith('u:') ? nombreU(k.slice(2)) : k.slice(2));
const subClave = (k, t) => {
  if (k.startsWith('n:')) { const g = GRUPOS.find(x => x.docente === k.slice(2)); return g ? `Docente de ${g.nombre}` : 'Del equipo'; }
  if (!k.startsWith('f:')) { const u = USUARIOS.find(x => x.id === k.slice(2)); return u ? u.cargo : ''; }
  const f = S.familia(k.slice(2)); const a = t.avisoId ? S.aviso(t.avisoId) : null;
  const gs = a ? gruposDeAlcance(a.alcance) : null;
  return f.alumnos.filter(x => !gs || gs.includes(x.grupo)).map(x => `${x.nombre} (${grupoPorId(x.grupo).nombre})`).join(', ');
};
function paraTxt(t) {
  if (t.entrega === 'boletin') return `${docentesBol(t.grupos).length} docentes`;
  const fams = t.para.filter(k => k.startsWith('f:'));
  if (fams.length === t.para.length) return fams.length === 1 ? nombreClave(fams[0]) : `${fams.length} familias`;
  return t.para.length > 3 ? `${t.para.length} personas` : unirY(t.para.map(k => nombreClave(k).split(' · ')[0]));
}
const venceTxt = t => (t.vence ? `Para ${t.vence === hoyIso() ? 'hoy' : t.vence === isoDiaRel(1) ? 'mañana' : 'el ' + fDiaCorto(t.vence)}` : '');
const nomCorto = n => (n || '').split(' ')[0];
const ETAPAS = [['hacer', 'Pendientes'], ['revisar', 'Para revisar'], ['listo', 'Listos']];
// El plazo de una tarea: gris si falta, naranja si vence hoy, rojo si ya venció
function plazoT(t) {
  if (!t.vence) return null;
  const n = Math.round((deIso(t.vence) - deIso(hoyIso())) / 864e5);
  if (n < 0) return { txt: n === -1 ? 'Vencida ayer' : `Vencida hace ${-n} días`, c: 'vencida' };
  if (n === 0) return { txt: 'Vence hoy', c: 'hoy' };
  return { txt: n === 1 ? 'Vence mañana' : `Vence en ${n} días`, c: '' };
}
const plazoHtml = t => { const x = plazoT(t); return x ? `<span class="plazo ${x.c}">${esc(x.txt)}</span>` : ''; };
const ENTREGA_TAG = { archivo: 'CON ARCHIVO', boletin: 'BOLETÍN', compra: 'COMPRA' };
// Compra: tarea para Compras de Administración. Se aprueba si se pidió con 10 días hábiles o más antes de para cuándo hace falta
const esCompraT = t => (t.para || []).some(x => comprasIds().includes(String(x).slice(2)));
const enPlazoT = t => !!t.vence && diasHabiles(isoDiaDe(t.creada), t.vence) >= 10;
const comprasIds = () => USUARIOS.filter(u => u.rol !== 'familia' && rut('compra').includes(S.areaDe(u))).map(u => u.id);
const estadoCompraT = (t, e) => (e.etapa === 'listo' ? 'Listo' : e.etapa === 'revisar' ? 'Para revisar' : 'Pendiente');
// Quién revisa, en palabras: "Vos", "La maestra del grupo y Dirección"
function revisanTxt(t) {
  if (!(t.revisan || []).length) return '';
  return unirY(t.revisan.map(r => (r === 'grupo' ? 'la maestra del grupo' : r === 'autor' ? (t.autor === U.id ? 'vos' : nomCorto((USUARIOS.find(u => u.id === t.autor) || {}).nombre)) : nomCorto((USUARIOS.find(u => 'u:' + u.id === r) || {}).nombre))));
}
const tituloParte = (t, p) => (t.entrega === 'boletin' ? `${t.titulo} · ${parteTxt(p.g, p.area)}` : t.titulo);
const misPartes = t => S.partesTarea(t).filter(p => S.esMiParte(p, U));
const paraRevisar = t => S.partesTarea(t).filter(p => S.revisaAhora(t, p) === U.nombre);
// Lo que ve cada uno: quien la pidió, todo; los demás, sus partes y las que revisan
const alcanceT = t => (t.autor === U.id ? S.partesTarea(t) : S.partesTarea(t).filter(p => S.esMiParte(p, U) || S.revisores(t, p).includes(U.nombre)));
const cursosListos = t => (t.entrega === 'boletin' ? t.grupos.filter(g => S.grupoCompleto(t, g) && !(t.entregados || {})[g]) : []);
const ultimoMov = t => [t.creada, ...Object.values(t.est || {}).map(e => e.el || (e.devuelta && e.devuelta.el)), ...Object.values(t.hechas || {})].filter(Boolean).sort().pop();
const idParte = (t, p) => `${t.id}~${p.id}`;
const deIdParte = s => { const i = s.indexOf('~'); const t = S.tarea(s.slice(0, i)); return { t, p: t && S.parteDe(t, s.slice(i + 1)) }; };
// El estado de una parte, visto por quien mira
function chipParte(t, p) {
  // Mismo criterio que las filas: check verde con su palabra, Revisar para quien revisa, y para quien pidió si lo abrió
  const e = S.etapa(t, p), mia = S.esMiParte(p, U);
  if (e.etapa === 'listo') return chipEstado('Listo', 'bien');
  if (e.etapa === 'revisar') return S.revisaAhora(t, p) === U.nombre ? chipEstado('Revisar', 'pend') : mia ? chipEstado('Hecho', 'bien') : chipEstado('Lo abrió');
  if (mia) return '';
  return (t.vistas || {})[p.id] ? chipEstado('Lo abrió') : chipEstado('No lo abrió');
}
// Las tres etapas en una fila: la actual resaltada
function pasosParte(t, p) {
  const e = S.etapa(t, p), con = S.revisores(t, p).length > 0;
  const l = con ? ETAPAS : [ETAPAS[0], ETAPAS[2]];
  const i = l.findIndex(([k]) => k === e.etapa);
  return `<div class="opciones" style="flex-wrap:nowrap;gap:6px">${l.map(([k, txt], j) => `<span class="rk-estado ${j < i || e.etapa === 'listo' ? 'bien' : j === i ? (k === 'revisar' ? 'info' : 'pend') : ''}" style="margin:0;flex:1 1 0;justify-content:center">${j < i || e.etapa === 'listo' ? ICONO.check : ''}${txt}</span>`).join('')}</div>`;
}

// Bandeja: una fila por cada parte propia; quien revisa, una fila con lo que tiene para revisar; quien la pidió, el avance
function itemsTarea(t) {
  // Un solo indicador por fila: Hecho (botón), "6 de 10" (con alumnos), Revisar N (botón) o el check verde; y el vencimiento
  const ico = fichaTipo('tramite'), l = [], base = { tipo: 'tramite', lejos: false, vence: t.vence || '9999' }, urg = t.prioridad === 'urgente';
  for (const p of misPartes(t)) {
    const e = S.etapa(t, p), hacer = e.etapa === 'hacer', titulo = tituloParte(t, p), listo = e.etapa === 'listo', pid = idParte(t, p);
    const sub = hacer && e.devuelta ? `${nomCorto(e.devuelta.quien)}: ${e.devuelta.texto}` : `Te pidió ${quienAsigna(t)}`;
    const pz = listo ? '' : plazoHtml(t), nuevo = hacer && !(t.vistas || {})[p.id];
    const tot = t.entrega === 'boletin' ? S.alumnos(p.g).length : 0;
    const der = listo ? derCheck('Listo') : !hacer ? derCheck('Hecho') : tot ? derTxt(`${tot - S.faltanNotas(t, p.g, p.area).length} de ${tot}`)
      : derBtn(t.entrega === 'hecho' && !e.devuelta ? 'parte-entregar' : 'parte', pid, 'Hecho');
    const html = filaU({ acc: 'parte', id: pid, ico, titulo, sub, extra: pz, nuevo, urg: urg && hacer, der });
    l.push({ ...base, est: e.etapa, t: e.el || (e.devuelta && e.devuelta.el) || (t.recordados || {})[p.id] || t.creada, punto: hacer, nuevo, pend: hacer, urg: hacer && urg, html, txt: titulo, acc: 'parte', id: pid, der });
  }
  const rev = paraRevisar(t);
  const revisar = rev.length ? derBtn('parte', idParte(t, rev[0]), `Revisar ${rev.length}`) : null;
  if (t.autor === U.id) {
    const c = S.cuentas(t), env = cursosListos(t).length, todo = c.listo === c.total && !env;
    // Lo que pediste nunca es Pendiente tuyo: hasta que esté todo listo va en Para revisar
    const est = todo ? 'listo' : 'revisar';
    const der = todo ? derCheck('Listo') : revisar || derTxt(`${c.revisar + c.listo} de ${c.total}`);
    const html = filaU({ acc: 'tarea', id: t.id, ico, titulo: t.titulo, sub: `Pediste a ${paraTxt(t)}`, extra: todo ? '' : plazoHtml(t), nuevo: false, urg: urg && !todo, der });
    l.push({ ...base, est, t: ultimoMov(t), punto: rev.length > 0 || env > 0, nuevo: false, pend: rev.length > 0 || env > 0, urg: false, html, txt: t.titulo, acc: 'tarea', id: t.id, der });
  } else if (rev.length) {
    const gs = t.entrega === 'boletin' ? unirY([...new Set(rev.map(p => grupoPorId(p.g).nombre))]) : '';
    l.push({ ...base, est: 'revisar', t: rev.map(p => S.etapa(t, p).el).sort().pop(), punto: true, nuevo: false, pend: true, urg: false, txt: t.titulo, acc: 'tarea', id: t.id, der: revisar,
      html: filaU({ acc: 'tarea', id: t.id, ico, titulo: t.titulo, sub: [`Te pidió revisar ${quienAsigna(t)}`, gs].filter(Boolean).join(' · '), extra: plazoHtml(t), nuevo: false, urg, der: revisar }) });
  }
  return l;
}

// El detalle: avance, las tres etapas y quién está en cada una. Quien solo tiene su parte va directo a su parte.
const filtroTarea = {};
function abrirTarea(id) {
  const t = S.tarea(id);
  if (!t) return;
  const mias = misPartes(t), rev = paraRevisar(t), autor = t.autor === U.id;
  if (!autor) mias.forEach(p => S.verParte(t, p.id));
  const ps = alcanceT(t);
  if (!autor && mias.length === 1 && ps.length === 1) return abrirParteT(idParte(t, mias[0]));
  const c = S.cuentas(t, ps), bol = t.entrega === 'boletin';
  const f = filtroTarea[t.id] || (rev.length ? 'revisar' : c.hacer ? 'hacer' : c.revisar ? 'revisar' : 'listo');
  const vis = ps.filter(p => S.etapa(t, p).etapa === f);
  const a = t.avisoId ? S.aviso(t.avisoId) : null, tv = t.tareaId ? S.tarea(t.tareaId) : null;
  const datos = [`<div class="det-dato"><i>${ICONO.perfil}</i>${autor ? 'Pediste a ' + esc(paraTxt(t)) : 'Te pidió ' + esc(quienAsigna(t))}</div>`];
  if (t.vence) datos.push(`<div class="det-dato"><i>${ICONO.calendario}</i>Para el ${esc(fDiaLargo(t.vence))}${t.venceHora ? ' · ' + esc(t.venceHora) : ''}${ps.every(p => S.etapa(t, p).etapa === 'listo') ? '' : ' · ' + plazoHtml(t)}</div>`);
  if (!autor) datos.push(`<div class="det-dato"><i>${ICONO.grupo}</i>${mias.length ? 'Tu parte y ' : ''}${ps.length - mias.length} para revisar</div>`);
  if (revisanTxt(t)) datos.push(`<div class="det-dato"><i>${ICONO.ojo}</i>Revisa ${esc(revisanTxt(t))}</div>`);
  if (t.vinculo) datos.push(datoVinculo(t));
  // Las filas: por persona, o en un boletín, por curso
  let filas;
  if (bol) {
    const gs = t.grupos.filter(g => vis.some(p => p.g === g));
    filas = NIVELES.map(n => { const del = gs.filter(g => grupoPorId(g).nivel === n.id); return del.length ? `<p class="seccion">${esc(n.nombre)}</p><div class="lista" style="gap:6px">${del.map(g => filaCursoBol(t, g, ps)).join('')}</div>` : ''; }).join('');
  } else filas = `<div class="lista" style="gap:6px">${vis.map(p => filaParteT(t, p)).join('')}</div>`;
  const vacio = { hacer: 'No falta nadie', revisar: 'Nada para revisar', listo: 'Todavía nada' }[f];
  const hacer = ps.filter(p => S.etapa(t, p).etapa === 'hacer');
  const todo = c.listo === c.total;
  const acciones = [
    rev.length ? `<button class="boton boton-primario" data-acc="parte" data-id="${idParte(t, rev[0])}">${ICONO.ojo} Revisar ${rev.length === 1 ? 'la entrega' : `las ${rev.length}`}</button>` : '',
    autor && hacer.length && f === 'hacer' ? `<button class="boton boton-secundario" data-acc="tarea-recordar" data-id="${t.id}">${ICONO.campana} ${hacer.length === 1 ? `Recordar a ${esc(nomCorto(hacer[0].quien))}` : `Recordar a los ${hacer.length}`}</button>` : ''
  ].join('');
  const html = `<div class="det" data-hoja-tarea="${t.id}">
    <div class="det-tag">${fichaTipo('tramite', 44)}<span class="rk-etiqueta">${['TAREA', ENTREGA_TAG[t.entrega], t.prioridad === 'urgente' ? 'URGENTE' : ''].filter(Boolean).join(' · ')}</span>${todo ? chipEstado('Listo', 'bien') : ''}${autor ? linksEdArriba('tarea', t.id) : ''}</div>
    <h2>${esc(t.titulo)}</h2>
    ${t.texto ? `<p class="det-texto">${esc(t.texto)}</p>` : ''}
    ${htmlAdjuntos(t.adjuntos)}
    <div class="det-filas">${datos.join('')}</div>
    ${a ? `<button class="rk-fila" data-acc="aviso" data-id="${a.id}">${icoAviso(a)}<span class="rk-txt"><b>${esc(a.titulo)}</b><small>El aviso de la tarea</small></span><span class="rk-chev">${ICONO.chevron}</span></button>` : ''}
    ${tv ? `<button class="rk-fila" data-acc="tarea" data-id="${tv.id}">${fichaTipo('tramite', 40)}<span class="rk-txt"><b>${esc(tv.titulo)}</b><small>La tarea vinculada</small></span><span class="rk-chev">${ICONO.chevron}</span></button>` : ''}
    ${mias.length && !autor && ps.length > mias.length ? `<p class="seccion">${mias.length === 1 ? 'Tu parte' : 'Tus partes'}</p><div class="lista" style="gap:6px">${mias.map(p => filaParteT(t, p, true)).join('')}</div>` : ''}
    ${autor ? bloqueVieron('tramite', t.id) : `<div class="of-meta" style="cursor:default"><div class="of-fila-et"><span class="rk-etiqueta">LISTO</span><b>${c.listo} de ${c.total}</b></div><span class="of-barra-meta"><i style="width:${pct(c.listo / (c.total || 1))}"></i></span></div>`}
    ${todo ? `<div class="respuesta-hecha ${vista.festejoT === t.id ? 'bol-festejo' : ''}">${ICONO.check}<span>¡Está todo listo!</span></div>` : ''}
    <div class="pend-resumen">${ETAPAS.map(([k, txt]) => `<button class="pend-caja ${f === k ? 'sel' : { hacer: 'c-urg', revisar: 'c-leer', listo: 'c-conf' }[k]}" data-acc="tarea-filtro" data-id="${t.id}" data-f="${k}" aria-pressed="${f === k}"><span>${txt}</span><b>${c[k]}</b></button>`).join('')}</div>
    ${vis.length ? filas : `<p class="dia-vacio">${vacio}</p>`}
    <div class="det-pie"><div class="det-acc">${acciones}</div>
    ${t.recordada && autor ? `<p class="det-firma">Último recordatorio: ${esc(hace(t.recordada))}.</p>` : ''}
    <p class="det-firma">Pedida el ${esc(fHora(t.creada))}${t.editado ? ' · Editado' : ''}</p>
    ${autor ? `<div class="det-ed">${menuEnviado('tarea', t.id)}</div>` : ''}</div>
  </div>`;
  // Cambiar de etapa (Por hacer, Para revisar, Listo) redibuja en el lugar, sin abrir otra hoja
  const abierta = capaActual && capaActual.querySelector(`[data-hoja-tarea="${t.id}"]`);
  if (abierta) { const m = capaActual.querySelector('.modal'), y = m.scrollTop; m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = y; }
  else abrirHoja(html, { alCerrar: () => { vista.festejoT = null; vista.edit = null; refrescar(); } });
}
// Quien aprobó último puede deshacerlo: la parte vuelve a Para revisar
const puedeReabrir = (t, p, e) => e.etapa === 'listo' && !(t.entregados || {})[p.g] && ((e.ok || []).slice(-1)[0] || {}).quien === U.nombre;
const btnReabrir = (t, p, e, pid) => (puedeReabrir(t, p, e) ? `<button data-acc="parte-reabrir" data-id="${esc(pid)}">Deshacer</button>` : '');
// Una persona y su parte
function filaParteT(t, p, propia = false) {
  const e = S.etapa(t, p);
  const sub = propia ? tituloParte(t, p) : e.etapa === 'hacer' && e.devuelta ? `Corregir · lo pidió ${nomCorto(e.devuelta.quien)}` : e.etapa === 'revisar' ? `Envió ${hace(e.entregada || e.el)} · revisa ${nomCorto(S.revisaAhora(t, p))}` : e.etapa === 'listo' ? `Listo ${hace(e.el)}` : (t.recordados || {})[p.id] ? 'Recordado' : p.clave ? subClave(p.clave, t) : '';
  const nombre = t.entrega === 'boletin' ? parteTxt(p.g, p.area) : propia ? 'Vos' : p.quien;
  return `<button class="rk-fila" data-acc="parte" data-id="${idParte(t, p)}">${avIni(p.quien, 40, 'redondo')}<span class="rk-txt"><b>${esc(nombre)}</b><small>${esc(sub)}</small></span>${chipParte(t, p)}</button>`;
}
// Un curso del boletín: cuántas partes están listas y qué falta
function filaCursoBol(t, g, ps) {
  const del = ps.filter(p => p.g === g), listas = del.filter(p => S.etapa(t, p).etapa === 'listo').length, rev = del.filter(p => S.revisaAhora(t, p) === U.nombre).length;
  const ent = (t.entregados || {})[g], completo = S.grupoCompleto(t, g);
  const chip = ent ? chipEstado('Enviado', 'bien') : completo ? (t.autor === U.id ? chipEstado('Enviar', 'pend') : chipEstado('Listo', 'bien')) : rev ? chipEstado(`Revisar ${rev}`, 'pend') : chipEstado(`${listas} de ${del.length}`);
  return `<button class="rk-fila" data-acc="bol-curso" data-id="${t.id}" data-g="${g}">${anillo(listas, del.length)}<span class="rk-txt"><b>${esc(grupoPorId(g).nombre)}</b><small>${esc(docGrupo(g))}</small></span>${chip}</button>`;
}

// La parte: lo que hay que hacer, lo entregado y el paso que sigue. Quien hace, entrega; quien revisa, aprueba o devuelve.
const pendDevolver = { id: null };
function abrirParteT(pid) {
  const { t, p } = deIdParte(pid);
  if (!p) return;
  if (S.esMiParte(p, U)) S.verParte(t, p.id); // quien la tiene que hacer la abrió
  // Boletín: quien revisa entra directo a ver alumno por alumno; el docente ve primero la tarea y un solo botón, Completar
  const bol = t.entrega === 'boletin';
  if (bol && !S.esMiParte(p, U)) { vista.bolLista = null; return abrirParte(`${t.id}|${p.id}`); }
  const e = S.etapa(t, p), mia = S.esMiParte(p, U), turno = S.revisaAhora(t, p) === U.nombre, revs = S.revisores(t, p), autor = t.autor === U.id;
  const datos = [`<div class="det-dato"><i>${ICONO.perfil}</i>${mia ? 'Te pidió ' + esc(quienAsigna(t)) : 'La hace ' + esc(p.clave ? nombreClave(p.clave) : p.quien)}</div>`];
  if (t.vence) datos.push(`<div class="det-dato"><i>${ICONO.calendario}</i>Para el ${esc(fDiaLargo(t.vence))}${t.venceHora ? ' · ' + esc(t.venceHora) : ''}${e.etapa === 'listo' ? '' : ' · ' + plazoHtml(t)}</div>`);
  if (revs.length) datos.push(`<div class="det-dato"><i>${ICONO.ojo}</i>Revisa ${esc(unirY(revs.map(n => (n === U.nombre ? 'vos' : nomCorto(n)))))}</div>`);
  if (t.vinculo) datos.push(datoVinculo(t));
  const nAl = bol ? S.alumnos(p.g).length : 0, cargados = bol ? nAl - S.faltanNotas(t, p.g, p.area).length : 0, bid = bol ? `${t.id}|${p.id}` : '';
  if (bol) datos.unshift(`<div class="det-dato"><i>${ICONO.aula}</i>Tu parte: ${esc(parteTxt(p.g, p.area))} · ${nAl} alumnos</div>`);
  const devuelta = e.etapa === 'hacer' && e.devuelta ? `<div class="rk-fila" style="cursor:default;align-items:flex-start">${avIni(e.devuelta.quien, 40, 'redondo')}<span class="rk-txt"><b>${esc(nomCorto(e.devuelta.quien))} pidió una corrección</b><small style="white-space:normal">${esc(e.devuelta.texto)}</small></span></div>` : '';
  const arch = e.archivo ? `<p class="seccion">${mia ? 'Lo que entregaste' : 'Lo que entregó'}</p>${htmlAdjuntos([e.archivo])}` : '';
  let cuerpo;
  if (mia && e.etapa === 'hacer' && bol) {
    cuerpo = cargados < nAl ? `<button class="boton boton-primario" data-acc="bol-abrir" data-id="${bid}">${ICONO.firma} Completar · ${cargados} de ${nAl}</button>`
      : `<button class="boton boton-secundario" data-acc="bol-abrir" data-id="${bid}">${ICONO.ojo} Ver lo cargado · ${nAl} de ${nAl}</button><button class="boton boton-primario" data-acc="bol-hecho" data-id="${bid}">${ICONO.check} Hecho</button>`;
  } else if (mia && e.etapa === 'hacer') {
    cuerpo = `<div data-adj-zona="ent">${zonaAdj('ent')}</div>
        ${pendAdj.ent.length ? '' : `<label class="campo"><input data-entlink type="url" inputmode="url" placeholder="Link (opcional)" value="${esc(entLink.url)}"></label>`}
        <button class="boton boton-primario" data-acc="parte-entregar" data-id="${pid}">${ICONO.check} Hecho</button>`;
  } else if (mia && e.etapa === 'revisar') {
    cuerpo = `<div class="respuesta-hecha">${ICONO.check}<span>Hecha · la revisa ${esc(nomCorto(S.revisaAhora(t, p)))}</span>${(e.ok || []).length ? '' : `<button data-acc="parte-deshacer" data-id="${pid}">Deshacer</button>`}</div>`;
  } else if (mia) {
    const ok = (e.ok || []).slice(-1)[0];
    cuerpo = `<div class="respuesta-hecha ${vista.festejoT === pid ? 'bol-festejo' : ''}">${ICONO.check}<span>${ok ? `Aprobada por ${esc(nomCorto(ok.quien))}` : 'La marcaste hecha'} · ${esc(fHora(e.el))}</span>${revs.length ? '' : `<button data-acc="parte-deshacer" data-id="${pid}">Deshacer</button>`}</div>`;
  } else if (turno) {
    cuerpo = pendDevolver.id === pid
      ? `<label class="campo"><textarea data-devolver maxlength="300" rows="3" placeholder="Qué hay que cambiar" aria-label="Comentario">${esc(pendDevolver.txt || '')}</textarea></label>
        <div class="dos-botones"><button class="boton boton-secundario" data-acc="parte-devolver" data-id="${pid}">Cancelar</button><button class="boton boton-primario" data-acc="parte-devolver-ok" data-id="${pid}">${ICONO.enviar} Enviar corrección</button></div>`
      : `<div class="dos-botones"><button class="boton boton-secundario" data-acc="parte-devolver" data-id="${pid}">Pedir corrección</button><button class="boton boton-primario" data-acc="parte-aprobar" data-id="${pid}">${ICONO.check} Aprobar</button></div>`;
  } else {
    const r = S.revisaAhora(t, p);
    cuerpo = e.etapa === 'listo' ? `<div class="respuesta-hecha">${ICONO.check}<span>Lista · ${esc(fHora(e.el))}</span>${btnReabrir(t, p, e, pid)}</div>`
      : e.etapa === 'revisar' ? `<p class="cab-sub" style="margin:0;text-align:center;font-size:13px">La está revisando ${esc(r)}</p>`
        : autor ? `<button class="boton boton-secundario" data-acc="parte-recordar" data-id="${pid}">${ICONO.campana} Recordar a ${esc(nomCorto(p.quien))}</button>${(t.recordados || {})[p.id] ? `<p class="det-firma">Último recordatorio: ${esc(hace(t.recordados[p.id]))}.</p>` : ''}` : '';
  }
  const varias = S.partesTarea(t).length > 1 && !(mia && alcanceT(t).length === 1);
  const html = `<div class="det" data-hoja-parte="${esc(pid)}">
    <div class="det-tag">${fichaTipo('tramite', 44)}<span class="rk-etiqueta">${['TAREA', ENTREGA_TAG[t.entrega], t.prioridad === 'urgente' ? 'URGENTE' : ''].filter(Boolean).join(' · ')}</span>${chipParte(t, p)}</div>
    <h2>${esc(t.titulo)}</h2>
    ${t.texto ? `<p class="det-texto">${esc(t.texto)}</p>` : ''}
    ${htmlAdjuntos(t.adjuntos)}
    <div class="det-filas">${datos.join('')}</div>
    ${pasosParte(t, p)}
    ${devuelta}${arch}
    <div class="det-pie">${cuerpo}
    ${bol && e.etapa !== 'hacer' ? `<div class="centro-chico"><button class="ver-todos" data-acc="bol-abrir" data-id="${bid}">Ver lo cargado</button></div>` : ''}
    ${varias ? `<div class="centro-chico"><button class="ver-todos" data-acc="tarea" data-id="${t.id}">Ver toda la tarea</button></div>` : ''}</div>
  </div>`;
  const abierta = capaActual && capaActual.querySelector('[data-hoja-parte]');
  if (abierta) { const m = capaActual.querySelector('.modal'); m.innerHTML = '<div class="hoja-asa"></div>' + html; }
  else abrirHoja(html, { alCerrar: () => { pendAdj.ent = []; entLink.url = ''; pendDevolver.id = null; vista.festejoT = null; refrescar(); } });
}
document.addEventListener('input', ev => { if (ev.target.matches && ev.target.matches('[data-devolver]')) pendDevolver.txt = ev.target.value; });
// El link que se entrega con Hecho (opcional)
const entLink = { url: '' };
document.addEventListener('input', ev => { if (ev.target.matches && ev.target.matches('[data-entlink]')) entLink.url = ev.target.value; });
function linkEntrega() {
  let u = (entLink.url || '').trim();
  if (!u) return null;
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  let host = '';
  try { host = new URL(u).hostname; } catch (e) { host = ''; }
  if (!host || !host.includes('.')) return false;
  return { tipo: 'link', nombre: host.replace(/^www\./, ''), url: u };
}
// Después de aprobar o devolver: la que sigue para revisar, o el detalle con el festejo
function siguienteRevision(t) {
  const sig = paraRevisar(t)[0];
  if (sig) { pendDevolver.id = null; if (t.entrega === 'boletin') { cerrarHoja(true); abrirParte(`${t.id}|${sig.id}`); } else abrirParteT(idParte(t, sig)); return true; }
  return false;
}
function entregarParteUI(pid, el) {
  const { t, p } = deIdParte(pid);
  if (!p) return;
  const lk = linkEntrega();
  if (lk === false) { toast('Ese link no parece válido'); return; }
  const e = S.entregarParte(t.id, p.id, pendAdj.ent[0] || lk || null);
  pendAdj.ent = []; entLink.url = '';
  vista.recien = t.id; insignias(); sonar(e.etapa === 'listo' ? 'ascenso' : 'sello'); vibrar('exito');
  toast(e.etapa === 'listo' ? 'Listo, quedó hecha' : `Entregada. La revisa ${nomCorto(S.revisaAhora(t, p))}`);
  if (e.etapa === 'listo') vista.festejoT = pid;
  if (capaActual && el.closest('.capa')) reabrirDesde(el); else refrescar();
}
// Después de marcar o recordar, vuelve a dibujar la hoja abierta (la de la tarea, la parte o el aviso)
function reabrirDesde(el, alFinal) {
  const det = el.closest('.capa') && el.closest('.capa').querySelector('[data-hoja-tarea], [data-hoja-aviso], [data-hoja-parte]');
  if (!det) { refrescar(); return; }
  if (det.dataset.hojaTarea) abrirTarea(det.dataset.hojaTarea); else if (det.dataset.hojaParte) abrirParteT(det.dataset.hojaParte); else abrirAviso(det.dataset.hojaAviso);
  if (alFinal) alFinal();
}

// Asignar una tarea: a familias (de un grupo) o a alguien del equipo
const bt = {};
function abrirNuevaTarea(avisoId = null) {
  for (const k of Object.keys(bt)) delete bt[k];
  const a = avisoId ? S.aviso(avisoId) : null;
  const grupo = U.rol === 'docente' ? grupoActivo() : a ? gruposDeAlcance(a.alcance)[0] : GRUPOS[0].id;
  const vence = a && a.evento && a.evento.dia >= hoyIso() ? a.evento.dia : isoDiaRel(2);
  Object.assign(bt, { avisoId, a: 'familias', grupo, familias: [], equipo: [], titulo: '', texto: '', vence });
  dibujarNuevaTarea();
}
const famsDeGrupo = g => S.estado().familias.filter(f => f.alumnos.some(x => x.grupo === g));
function dibujarNuevaTarea() {
  const a = bt.avisoId ? S.aviso(bt.avisoId) : null;
  const fams = famsDeGrupo(bt.grupo);
  const todas = fams.length > 0 && fams.every(f => bt.familias.includes(f.id));
  const gruposOp = a ? gruposDeAlcance(a.alcance) : GRUPOS.map(g => g.id);
  const equipo = USUARIOS.filter(u => u.rol !== 'familia' && u.id !== U.id);
  const paraFam = bt.a === 'familias';
  const html = `<div class="form tarea-nueva">
    <h2 style="margin:0;font-size:22px;font-weight:900">Asignar una tarea</h2>
    ${a ? `<div class="campo"><span>Sobre</span><div class="opciones"><span class="opcion sel">${ICONO.megafono}${esc(a.titulo)}</span></div></div>` : ''}
    <div class="campo"><span>Para</span><div class="opciones">
      <button class="opcion ${paraFam ? 'sel' : ''}" data-acc="ta-op" data-k="a" data-v="familias">${ICONO.grupo}Familias</button>
      <button class="opcion ${paraFam ? '' : 'sel'}" data-acc="ta-op" data-k="a" data-v="equipo">${ICONO.perfil}El equipo</button></div></div>
    ${paraFam ? `
      ${U.rol === 'docente' ? '' : `<label class="campo"><span>Grupo</span><select data-ta="grupo">${gruposOp.map(id => `<option value="${id}" ${id === bt.grupo ? 'selected' : ''}>${esc(grupoPorId(id).nombre)} · ${esc(nivelPorId(grupoPorId(id).nivel).nombre)}</option>`).join('')}</select></label>`}
      <div class="campo"><span>Familias${U.rol === 'docente' ? ' de ' + esc(grupoPorId(bt.grupo).nombre) : ''} · ${bt.familias.length} ${bt.familias.length === 1 ? 'elegida' : 'elegidas'}</span><div class="opciones">
        <button class="opcion ${todas ? 'sel' : ''}" data-acc="ta-todas">Todas (${fams.length})</button>
        ${fams.map(f => `<button class="opcion ${bt.familias.includes(f.id) ? 'sel' : ''}" data-acc="ta-fam" data-id="${f.id}">${esc(f.alumnos.filter(x => x.grupo === bt.grupo).map(x => x.nombre).join(', '))} ${esc(apellido(f))}</button>`).join('')}
      </div></div>`
    : `<div class="campo"><span>Quién</span><div class="opciones">${equipo.map(u => `<button class="opcion ${bt.equipo.includes(u.id) ? 'sel' : ''}" data-acc="ta-eq" data-id="${u.id}">${esc(nombreU(u.id))}</button>`).join('')}</div></div>`}
    <label class="campo"><span>Qué hay que hacer</span><input data-ta="titulo" maxlength="70" placeholder="${paraFam ? 'Ej.: Traer la autorización firmada' : 'Ej.: Mandar la lista de la salida'}" value="${esc(bt.titulo)}"></label>
    <label class="campo"><span>Detalle (opcional)</span><textarea data-ta="texto" maxlength="300" placeholder="Lo que haga falta saber">${esc(bt.texto)}</textarea></label>
    <label class="campo"><span>Para cuándo</span><input type="date" data-ta="vence" value="${bt.vence}" min="${hoyIso()}"></label>
    <p class="cab-sub" style="margin:0;font-size:13px">${paraFam ? 'Les llega a su Bandeja con un botón Hecho. Ves quién la hizo y podés recordar a los que faltan.' : 'Le llega a su Bandeja con un botón Hecho. Ves cuándo la marca hecha.'}</p>
    <button class="boton boton-primario" data-acc="ta-enviar">${ICONO.enviar} Asignar</button>
  </div>`;
  const abierta = capaActual && capaActual.querySelector('.tarea-nueva');
  if (abierta) { const m = capaActual.querySelector('.modal'); const y = m.scrollTop; m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = y; }
  else abrirHoja(html);
}
document.addEventListener('input', ev => { const k = ev.target.dataset && ev.target.dataset.ta; if (k) bt[k] = ev.target.value; });
document.addEventListener('change', ev => {
  const k = ev.target.dataset && ev.target.dataset.ta;
  if (!k) return;
  bt[k] = ev.target.value;
  if (k === 'grupo') { bt.familias = []; dibujarNuevaTarea(); }
});
function enviarTarea() {
  const para = bt.a === 'familias' ? bt.familias.map(id => 'f:' + id) : bt.equipo.map(id => 'u:' + id);
  if (!para.length) { toast(bt.a === 'familias' ? 'Elegí al menos una familia' : 'Elegí a quién'); return; }
  if (!bt.titulo.trim()) { toast('Falta qué hay que hacer'); capaActual.querySelector('[data-ta="titulo"]').focus(); return; }
  const id = S.nuevaTarea({ autor: U.id, titulo: bt.titulo.trim(), texto: bt.texto.trim(), avisoId: bt.avisoId, vence: bt.vence || null, para });
  cerrarHoja(true); sonar('ascenso'); vibrar('exito');
  vista.recien = id; irA(tabTareas());
  toast(para.length === 1 ? `Tarea asignada a ${nombreClave(para[0]).split(' · ')[0]}` : `Tarea asignada a ${para.length} ${bt.a === 'familias' ? 'familias' : 'personas'}`);
}

// ---------- Retiros y ausencias: avisos pre armados ----------
// Retiro: la familia avisa quién retira a sus hijos. Ausencia: la familia avisa que un hijo falta, o alguien del personal avisa que falta él.
// Las dos llegan a quienes se eligió (por defecto, docente a cargo y Dirección; para el personal, Dirección y Administración).
const diaTxt = d => (d === hoyIso() ? 'Hoy' : d === isoDiaRel(1) ? 'Mañana' : d === isoDiaRel(-1) ? 'Ayer' : cap(fDiaCorto(d)));
const primeraLinea = s => (s || '').split('\n')[0].trim();
const restoLineas = s => (s || '').split('\n').slice(1).join('\n').trim();
const esAus = r => r.clase === 'ausencia';
// Compra: el personal pide algo a Compras de Administración. Se aprueba si se pidió con 10 días hábiles o más de anticipación.
const esCompra = r => r.clase === 'compra';
function diasHabiles(desde, hasta) {
  let n = 0; const d = new Date(desde + 'T12:00:00'), h = new Date(hasta + 'T12:00:00');
  for (d.setDate(d.getDate() + 1); d <= h; d.setDate(d.getDate() + 1)) if (d.getDay() % 6) n++;
  return n;
}
const enPlazo = r => diasHabiles(isoDiaDe(r.creada), r.dia) >= 10;
const isoDiaDe = t => { const d = new Date(t); const z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
const estadoCompra = r => (r.visto ? (r.visto.aprobada ? 'Aprobada' : 'Enterado') : enPlazo(r) ? 'Esperando' : 'Fuera de plazo');
// Ausencia: un día o de un día a otro
// Motivo de una ausencia: lo elige quien avisa. Las de antes, sin motivo, cuentan como Otra
const motivoAus = r => { const l = motivosAus(); return l.some(([v]) => v === r.motivo) ? r.motivo : l[l.length - 1][0]; };
const motivoAusTxt = r => ({ justificada: 'Justificada', injustificada: 'Injustificada', otra: 'Otro motivo' })[motivoAus(r)];
const rangoAus = r => (r.hasta && r.hasta !== r.dia ? `${diaTxt(r.dia)} al ${fDiaCorto(r.hasta)}` : diaTxt(r.dia));
const tituloPre = r => (esCompra(r) ? `Compra: ${primeraLinea(r.texto)}` : esAus(r) ? `Ausencia de ${r.familia ? r.alumno : r.autor}` : `${primeraLinea(r.quien)} retira a ${r.alumno}`);
// Nombre corto de alguien del equipo: Dirección y Administración por su cargo, el resto por el nombre
const nomEquipo = u => (SECCIONES[S.areaDe(u)] || u.nombre.split(' ')[0]);
function nomDest(d) {
  if (d.tipo === 'docente') return grupoPorId(d.grupo).docente.split(' ')[0];
  if (d.tipo === 'seccion') return secTxt(d.s);
  if (d.tipo === 'tema') return d.t === 'pago' ? 'Pagos y cuotas' : 'Consulta general';
  if (d.tipo === 'direccion') return 'Dirección';
  if (d.tipo === 'administracion') return 'Administración';
  const u = USUARIOS.find(x => x.id === d.id);
  return u ? nomEquipo(u) : '';
}
const unirY = l => (l.length > 1 ? l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1] : l[0] || '');
const quienesPre = r => unirY(r.dests ? r.dests.map(nomDest) : [grupoPorId(r.grupo).docente.split(' ')[0], 'Secretaría']);
const mioPre = r => S.esMio(r, U);
function itemRetiro(r, icoCal) {
  const ico = icoCal || fichaTipo(esAus(r) ? 'ausencia' : 'retiro');
  const titulo = tituloPre(r), com = esCompra(r);
  const cuando = com ? 'Para el ' + fDiaCorto(r.dia) : esAus(r) ? rangoAus(r) : `${diaTxt(r.dia)}${r.hora ? ' · ' + r.hora : ''}`;
  // Quien lo mandó: la misma línea de quién lo vio. Quien lo recibe: Nuevo hasta abrirlo y el botón hasta responder
  if (!com && mioPre(r)) {
    const x = personasEstado('aviso', r.id), todos = x.filas.length > 0 && x.filas.every(y => y.est === 'resp');
    return { t: r.visto ? r.visto.el : r.creada, punto: false, urg: false, lejos: false, html: filaU({ acc: 'retiro', id: r.id, ico, titulo, sub: cuando, nuevo: false, der: derTxt(chipVieron(x)) }) };
  }
  if (!com) {
    const yo = S.lectura(r.id, 'u:' + U.id) || null;
    const de0 = r.familia ? `${apellido(S.familia(r.familia))} · ${[...new Set((r.alumnos || [{ grupo: r.grupo }]).map(x => grupoPorId(x.grupo).nombre))].join(', ')}` : (USUARIOS.find(u => u.id === r.autorId) || {}).cargo || '';
    if (yo && yo.resp) return { t: yo.respEl || r.creada, punto: false, urg: false, lejos: false, html: filaBandeja('retiro', r.id, ico, titulo, `${cuando} · ${de0}`, 'Enterado', false, true) };
    // Sin botón en la fila: el botón Estoy enterado está adentro, como en todo aviso
    const html = filaU({ acc: 'retiro', id: r.id, ico, titulo, sub: `${cuando} · ${de0}`, nuevo: !yo, der: derBtn('retiro-visto', r.id, 'Estoy enterado') });
    return { t: r.creada, punto: true, nuevo: !yo, pend: true, urg: r.dia === hoyIso(), lejos: false, html };
  }
  if (mioPre(r)) {
    const sub = `${cuando} · ${r.visto ? 'Lo vio ' + r.visto.quien.split(' ')[0] : 'Le llegó a ' + quienesPre(r)}`;
    return { t: r.visto ? r.visto.el : r.creada, punto: false, urg: false, lejos: false, html: filaBandeja('retiro', r.id, ico, titulo, sub, com ? estadoCompra(r) : r.visto ? 'Enterado' : 'Esperando', false, !!r.visto) };
  }
  const de = r.familia ? `${apellido(S.familia(r.familia))} · ${[...new Set((r.alumnos || [{ grupo: r.grupo }]).map(x => grupoPorId(x.grupo).nombre))].join(', ')}` : (USUARIOS.find(u => u.id === r.autorId) || {}).cargo || '';
  const sub = `${cuando} · ${de}`;
  if (r.visto) return { t: r.visto.el, punto: false, urg: false, lejos: false, html: filaBandeja('retiro', r.id, ico, titulo, sub, com ? estadoCompra(r) : 'Enterado', false, true) };
  const html = `<div class="rk-fila ${vista.recien === r.id ? 'late-fila' : ''}"><button class="rk-toca" data-acc="retiro" data-id="${r.id}">${ico}<span class="rk-txt"><b>${esc(titulo)}</b><small>${esc(sub)}</small></span></button>
    <button class="mini-boton" data-acc="retiro-visto" data-id="${r.id}">${com && enPlazo(r) ? 'Aprobar' : 'Estoy enterado'}</button></div>`;
  return { t: r.creada, punto: true, urg: r.dia === hoyIso(), lejos: false, html };
}
function abrirRetiro(id) {
  const r = S.retiro(id);
  if (!r) return;
  const aus = esAus(r), mio = mioPre(r), com = esCompra(r);
  const f = r.familia ? S.familia(r.familia) : null;
  const autorU = r.autorId ? USUARIOS.find(u => u.id === r.autorId) : null;
  const alumnos = r.alumnos && r.alumnos.length ? r.alumnos : r.familia ? [{ nombre: r.alumno, grupo: r.grupo }] : [];
  const mas = com ? restoLineas(r.texto) : aus ? r.texto : [restoLineas(r.quien), r.nota].filter(Boolean).join('\n');
  const plazo = com && !enPlazo(r) ? `<p class="cab-sub" style="margin:0;text-align:center;font-size:13px">Fuera de plazo: se pidió con menos de 10 días hábiles.</p>` : '';
  // Cada persona que lo recibe: abrirlo cuenta como visto; "Estoy enterado" es su respuesta
  const dest = !com && !mio && S.tocaRetiro(r, U);
  if (dest && S.marcarLeido(r.id, 'u:' + U.id)) insignias();
  const yo = dest ? S.lectura(r.id, 'u:' + U.id) || {} : null;
  let pie;
  if (!com) pie = dest ? (yo.resp ? `<div class="respuesta-hecha">${ICONO.check}<span>Enterado · ${esc(fHora(yo.respEl))}</span></div>` : `<button class="boton boton-primario" data-acc="retiro-visto" data-id="${r.id}">${ICONO.check} Estoy enterado</button>`)
    : bloqueVieron('aviso', r.id);
  else if (r.visto) pie = `<div class="respuesta-hecha">${ICONO.check}<span>${com && r.visto.aprobada ? 'Aprobada por ' + esc(!mio && r.visto.quien === U.nombre ? 'vos' : r.visto.quien) : !mio && r.visto.quien === U.nombre ? 'Lo viste' : 'Lo vio ' + esc(r.visto.quien)} · ${esc(fHora(r.visto.el))}</span></div>`;
  else if (mio) pie = `${plazo}<p class="cab-sub" style="margin:0;text-align:center;font-size:13px">Le llegó a ${esc(quienesPre(r))}. Te avisamos cuando lo vean.</p>`;
  else pie = `${plazo}<button class="boton boton-primario" data-acc="retiro-visto" data-id="${r.id}">${ICONO.check} ${com && enPlazo(r) ? 'Aprobar' : 'Estoy enterado'}</button>`;
  abrirHoja(`<div class="det" data-hoja-retiro="${r.id}">
    <div class="det-tag">${fichaTipo('aviso', 44)}<span class="rk-etiqueta">AVISO · ${com ? 'COMPRA' : aus ? 'AUSENCIA' : 'RETIRO'}</span>${!com ? (dest && yo.resp ? chipEstado('Enterado', 'bien') : '') : r.visto ? chipEstado(r.visto.aprobada ? 'Aprobada' : 'Listo', 'bien') : mio ? chipEstado('Esperando') : ''}</div>
    <h2>${esc(tituloPre(r))}</h2>
    ${mas ? `<p class="det-texto" style="white-space:pre-line">${esc(mas)}</p>` : ''}
    ${htmlAdjuntos(r.adjuntos)}
    <div class="det-filas">
      <div class="det-dato"><i>${ICONO.calendario}</i>${com ? `Para el ${esc(fDiaLargo(r.dia))}` : aus && r.hasta && r.hasta !== r.dia ? `Del ${esc(fDiaLargo(r.dia))} al ${esc(fDiaLargo(r.hasta))}` : `${esc(diaTxt(r.dia))} · ${esc(fDiaLargo(r.dia))}`}</div>
      ${aus ? `<div class="det-dato"><i>${ICONO.info}</i>${esc(motivoAusTxt(r))}</div>` : ''}
      ${r.hora && !aus ? `<div class="det-dato"><i>${ICONO.reloj}</i>${esc(r.hora)}</div>` : ''}
      ${alumnos.map(x => `<div class="det-dato"><i>${ICONO.aula}</i>${esc(x.nombre)} · ${esc(grupoPorId(x.grupo).nombre)} · ${esc(grupoPorId(x.grupo).docente)}</div>`).join('')}
      <div class="det-dato"><i>${ICONO.perfil}</i>${com ? 'Pidió' : 'Avisó'} ${mio ? (f ? 'tu familia' : 'vos') : esc(f ? f.nombre : autorU ? autorU.nombre + ' · ' + autorU.cargo : '')}</div>
    </div>
    <div class="det-pie"><div class="det-acc">${pie}</div>
    <p class="det-firma">${com ? "Pedido" : "Avisado"} el ${esc(fHora(r.creada))}. Si cambia algo, avisá de nuevo.</p></div>
  </div>`, { alCerrar: () => refrescar() });
}


// ---------- Boletín: una Tarea de equipo con plantilla ----------
// Cada docente recibe su parte (un curso y un área) en la Bandeja, la carga alumno por alumno y la entrega.
// La revisa la maestra del grupo y después quien lo pidió, como cualquier otra tarea. Con todo Listo: PDF y Aviso a las familias.
const ORD = ['1er', '2do', '3er', '4to'];
const tituloBoletinNuevo = () => `Boletín ${ORD[Math.min(new Set(S.boletines().map(b => b.titulo.split(' · ')[0])).size, 3)]} período`;
const parteTxt = (g, area) => `${AREAS[area]} · ${grupoPorId(g).nombre}`;
const deParte = id => { const [bid, g, area] = id.split('|'); return { b: S.boletin(bid), g, area }; };
const venceBol = b => venceTxt(b);
const docentesBol = gs => [...new Set(gs.flatMap(g => Object.values(AREAS_GRUPO[g] || {})))];
const tonoEscala = e => (e === ESCALA[0] ? 'bien' : e === ESCALA[1] ? 'info' : 'pend');
const docGrupo = g => grupoPorId(g).docente;
const nFamilias = g => new Set(S.alumnos(g).map(a => a.familia)).size;

// La parte de un docente: un alumno a la vez, casi a pantalla completa. Escala de un toque, texto que se guarda solo,
// Siguiente o deslizar. Cuando no falta nadie, un festejo y Entregar. Quien revisa la ve igual, sin poder escribir.
const cargaBol = {};
const faltaAntes = {};
function abrirParte(pid, i = null) {
  const { b, g, area } = deParte(pid);
  if (!b) return;
  const p = S.parteDe(b, `${g}|${area}`);
  if (!p) return;
  const e = S.etapa(b, p), mia = S.esMiParte(p, U), turno = S.revisaAhora(b, p) === U.nombre, ptid = idParte(b, p);
  const al = S.alumnos(g), faltan = S.faltanNotas(b, g, area), soloVer = !mia || e.etapa !== 'hacer';
  const falta = new Set(faltan.map(x => x.k)); // se compara por alumno (k): cada llamada arma objetos nuevos
  if (i == null) i = cargaBol[pid] != null ? cargaBol[pid] : soloVer ? 0 : Math.max(0, al.findIndex(a => falta.has(a.k)));
  i = Math.max(0, Math.min(al.length - 1, i));
  cargaBol[pid] = i;
  // Festejo: justo cuando se completa el último
  const festejo = faltaAntes[pid] > 0 && !faltan.length && !soloVer;
  faltaAntes[pid] = faltan.length;
  if (festejo) { sonar('ascenso'); vibrar('exito'); }
  const a = al[i], n = S.nota(b, g, area, a.k);
  const lista = vista.bolLista === pid, listos = al.length - faltan.length;
  const primeroFalta = al.findIndex(x => falta.has(x.k));
  const sig = i < al.length - 1 ? `<button class="boton boton-primario" data-acc="bol-ir" data-id="${pid}" data-i="${i + 1}">Siguiente ${ICONO.chevron}</button>`
    : faltan.length && !soloVer ? `<button class="boton boton-primario" data-acc="bol-ir" data-id="${pid}" data-i="${primeroFalta}">Al que falta</button>`
      : `<button class="boton boton-secundario" disabled>Siguiente ${ICONO.chevron}</button>`;
  const cuerpo = lista
    ? `<div class="lista" style="gap:6px">${al.map((x, j) => { const ok = !falta.has(x.k), nx = S.nota(b, g, area, x.k); return `<button class="rk-fila" data-acc="bol-ir" data-id="${pid}" data-i="${j}"><span class="rk-txt"><b>${esc(x.nombre)}</b><small>${ok ? esc(nx.e) : nx.e ? 'Falta el texto' : 'Falta'}</small></span>${ok ? chipEstado('Listo', 'bien') : chipEstado('Falta', 'pend')}</button>`; }).join('')}</div>`
    : `<div class="bol-carga" data-swipe="${pid}">
      <div class="bol-alumno"><b>${esc(a.nombre)}</b><small>${i + 1} de ${al.length}</small></div>
      <div class="opciones bol-escala">${ESCALA.map(x => `<button class="opcion ${n.e === x ? 'sel' : ''}" data-acc="bol-escala" data-id="${pid}" data-v="${esc(x)}" ${soloVer ? 'disabled' : ''}>${esc(x)}</button>`).join('')}</div>
      <label class="campo"><textarea data-bol="${pid}" data-k="${esc(a.k)}" maxlength="300" rows="4" placeholder="Cómo le fue en ${esc(AREAS[area])}" aria-label="Veredicto de ${esc(a.nombre)}" ${soloVer ? 'readonly' : ''}>${esc(n.t || '')}</textarea></label>
      <div class="bol-pasos"><button class="boton boton-secundario" data-acc="bol-ir" data-id="${pid}" data-i="${i - 1}" ${i ? '' : 'disabled'} aria-label="Anterior">${ICONO.atras}</button>${sig}</div>
    </div>`;
  const devuelta = mia && e.etapa === 'hacer' && e.devuelta ? `<div class="rk-fila" style="cursor:default;align-items:flex-start">${avIni(e.devuelta.quien, 40, 'redondo')}<span class="rk-txt"><b>${esc(nomCorto(e.devuelta.quien))} pidió una corrección</b><small style="white-space:normal">${esc(e.devuelta.texto)}</small></span></div>` : '';
  let pie;
  if (mia && e.etapa === 'hacer') {
    pie = !faltan.length ? `<div class="respuesta-hecha ${festejo ? 'bol-festejo' : ''}">${ICONO.check}<span>¡Están los ${al.length}!</span></div>
      <button class="boton boton-primario" data-acc="bol-hecho" data-id="${pid}">${ICONO.check} Hecho</button>` : '';
  } else if (mia && e.etapa === 'revisar') {
    pie = `<div class="respuesta-hecha">${ICONO.check}<span>Enviada · la revisa ${esc(nomCorto(S.revisaAhora(b, p)))}</span>${(e.ok || []).length ? '' : `<button data-acc="parte-deshacer" data-id="${ptid}">Corregir</button>`}</div>`;
  } else if (mia) {
    pie = `<div class="respuesta-hecha">${ICONO.check}<span>Lista · ${esc(fHora(e.el))}</span></div>`;
  } else if (turno) {
    pie = pendDevolver.id === ptid
      ? `<label class="campo"><textarea data-devolver maxlength="300" rows="3" placeholder="Qué hay que cambiar" aria-label="Comentario">${esc(pendDevolver.txt || '')}</textarea></label>
        <div class="dos-botones"><button class="boton boton-secundario" data-acc="parte-devolver" data-id="${ptid}">Cancelar</button><button class="boton boton-primario" data-acc="parte-devolver-ok" data-id="${ptid}">${ICONO.enviar} Enviar corrección</button></div>`
      : `<div class="dos-botones"><button class="boton boton-secundario" data-acc="parte-devolver" data-id="${ptid}">Pedir corrección</button><button class="boton boton-primario" data-acc="parte-aprobar" data-id="${ptid}">${ICONO.check} Aprobar</button></div>`;
  } else {
    pie = e.etapa === 'listo' ? `<div class="respuesta-hecha">${ICONO.check}<span>Lista · ${esc(fHora(e.el))}</span>${btnReabrir(b, p, e, ptid)}</div>`
      : `<p class="cab-sub" style="margin:0;text-align:center;font-size:13px">${e.etapa === 'revisar' ? `La está revisando ${esc(S.revisaAhora(b, p))}` : `La está cargando ${esc(p.quien)}`}</p>`;
  }
  const html = `<div class="det" data-hoja-bol="${pid}">
    <div class="det-tag">${fichaTipo('tramite', 44)}<span class="rk-etiqueta">TAREA · ${esc(b.titulo.toUpperCase())}</span>${chipParte(b, p)}</div>
    <h2>${esc(parteTxt(g, area))}</h2>
    ${mia ? '' : `<p class="det-texto" style="margin:0">${esc(p.quien)}</p>`}
    ${pasosParte(b, p)}
    <div class="of-meta" style="cursor:default"><div class="of-fila-et"><span class="rk-etiqueta">CARGADOS</span><b>${listos} de ${al.length}</b></div>
      <span class="of-barra-meta"><i style="width:${pct(listos / (al.length || 1))}"></i></span><small>${esc(venceBol(b))}</small></div>
    ${devuelta}
    ${cuerpo}
    ${pie}
    <div class="centro-chico" style="gap:20px;flex-wrap:wrap"><button class="ver-todos" data-acc="bol-lista" data-id="${pid}">${lista ? 'Volver al alumno' : 'Ver la lista'}</button>${mia ? `<button class="ver-todos" data-acc="bol-tarea" data-id="${ptid}">Volver a la tarea</button>` : `<button class="ver-todos" data-acc="bol-curso" data-id="${b.id}" data-g="${g}">Ver ${esc(grupoPorId(g).nombre)}</button>`}</div>
  </div>`;
  const abierta = capaActual && capaActual.querySelector(`[data-hoja-bol="${pid}"]`);
  if (abierta) capaActual.querySelector('.modal').innerHTML = '<div class="hoja-asa"></div>' + html;
  else abrirHoja(html, { alCerrar: () => { vista.bolLista = null; pendDevolver.id = null; refrescar(); } }).classList.add('alta');
}
// Guarda el texto que está escrito antes de cambiar de alumno
function guardarTextoBol(pid) {
  const ta = capaActual && capaActual.querySelector(`[data-hoja-bol="${pid}"] textarea[data-bol]`);
  if (!ta || ta.readOnly) return;
  clearTimeout(bolTimer);
  const { b, g, area } = deParte(pid);
  if (b && ta.value !== (S.nota(b, g, area, ta.dataset.k).t || '')) S.ponerNota(b.id, g, area, ta.dataset.k, 't', ta.value);
}
function irAlumnoBol(pid, i) {
  const { g } = deParte(pid);
  if (i < 0 || i >= S.alumnos(g).length) return;
  guardarTextoBol(pid); vista.bolLista = null; sonar('fija'); vibrar('tap'); abrirParte(pid, i);
}
// Deslizar a los costados pasa de alumno (no sobre el texto, para poder seleccionar)
let toqueBol = null;
document.addEventListener('touchstart', ev => {
  const z = ev.target.closest && ev.target.closest('[data-swipe]');
  toqueBol = z && !ev.target.closest('textarea') ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY, pid: z.dataset.swipe } : null;
}, { passive: true });
document.addEventListener('touchend', ev => {
  if (!toqueBol) return;
  const t = ev.changedTouches[0], dx = t.clientX - toqueBol.x, dy = t.clientY - toqueBol.y, pid = toqueBol.pid;
  toqueBol = null;
  if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
  irAlumnoBol(pid, (cargaBol[pid] || 0) + (dx < 0 ? 1 : -1));
}, { passive: true });
// El texto se guarda mientras escribe (sin redibujar, para no perder el foco)
let bolTimer = null;
document.addEventListener('input', ev => {
  const pid = ev.target.dataset && ev.target.dataset.bol;
  if (!pid || ev.target.readOnly) return;
  const { b, g, area } = deParte(pid);
  const k = ev.target.dataset.k;
  if (!b) return;
  S.notaEnCurso(b.id, g, area, k, 't', ev.target.value);
  clearTimeout(bolTimer);
  bolTimer = setTimeout(() => { S.ponerNota(b.id, g, area, k, 't', ev.target.value); pieParte(pid); }, 350);
});
// Solo el pie y el avance cambian al escribir
function pieParte(pid) {
  const hoja = capaActual && capaActual.querySelector(`[data-hoja-bol="${pid}"]`);
  if (!hoja) return;
  const ta = hoja.querySelector('textarea[data-bol]');
  const pos = ta ? [ta.selectionStart, ta.selectionEnd] : null;
  const y = capaActual.querySelector('.modal').scrollTop;
  abrirParte(pid, cargaBol[pid]);
  const nt = capaActual.querySelector('textarea[data-bol]');
  if (nt && pos) { nt.focus(); nt.setSelectionRange(pos[0], pos[1]); }
  capaActual.querySelector('.modal').scrollTop = y;
}

// Un curso del boletín: sus partes, quién revisa ahora y, con todo Listo, el envío a las familias
function abrirCursoBol(tid, g) {
  const b = S.boletin(tid);
  if (!b || !b.grupos.includes(g)) return;
  const ps = S.partesTarea(b).filter(p => p.g === g), al = S.alumnos(g), autor = b.autor === U.id;
  const listas = ps.filter(p => S.etapa(b, p).etapa === 'listo').length, completo = listas === ps.length, ent = (b.entregados || {})[g];
  const rev = ps.filter(p => S.revisaAhora(b, p) === U.nombre), hacer = ps.filter(p => S.etapa(b, p).etapa === 'hacer');
  const nFam = nFamilias(g);
  const fila = p => { const e = S.etapa(b, p), yo = p.quien === U.nombre, n = al.length - S.faltanNotas(b, g, p.area).length;
    const sub = e.etapa === 'hacer' ? (e.devuelta ? `Corregir · lo pidió ${nomCorto(e.devuelta.quien)}` : `${n} de ${al.length} alumnos`) : e.etapa === 'revisar' ? `Revisa ${nomCorto(S.revisaAhora(b, p))}` : `Lista ${hace(e.el)}`;
    return `<button class="rk-fila" data-acc="parte" data-id="${idParte(b, p)}">${avIni(p.quien, 40, 'redondo')}<span class="rk-txt"><b>${esc(AREAS[p.area])}</b><small>${esc((yo ? 'Vos' : p.quien) + ' · ' + sub)}</small></span>${chipParte(b, p)}</button>`; };
  let paso = '';
  if (ent) paso = `<div class="respuesta-hecha">${ICONO.check}<span>Enviado a ${nFam} familias · ${esc(fHora(ent.el))}</span></div>${botonPdf(b, g)}`;
  else if (completo && autor) paso = `<div class="respuesta-hecha ${vista.festejoT === tid + g ? 'bol-festejo' : ''}">${ICONO.check}<span>¡Está todo listo!</span></div>
    <button class="boton boton-primario" data-acc="bol-entregar" data-id="${tid}" data-g="${g}">${ICONO.enviar} Enviar a ${nFam} familias</button>${botonPdf(b, g)}`;
  else if (completo) paso = `<div class="respuesta-hecha">${ICONO.check}<span>Todo listo · lo envía ${esc(nomCorto(nombreU(b.autor)))}</span></div>`;
  else if (rev.length > 1) paso = `<button class="boton boton-primario" data-acc="bol-aprobar-curso" data-id="${tid}" data-g="${g}">${ICONO.check} Aprobar las ${rev.length} partes</button>
    <button class="boton boton-secundario" data-acc="parte" data-id="${idParte(b, rev[0])}">${ICONO.ojo} Revisar una por una</button>`;
  else if (rev.length) paso = `<button class="boton boton-primario" data-acc="parte" data-id="${idParte(b, rev[0])}">${ICONO.ojo} Revisar ${esc(AREAS[rev[0].area])}</button>`;
  if (!ent && autor && hacer.length) paso += `<button class="boton boton-secundario" data-acc="bol-recordar" data-id="${tid}" data-g="${g}">${ICONO.campana} Recordar a ${esc(hacer.length === 1 ? nomCorto(hacer[0].quien) : hacer.length + ' docentes')}</button>`;
  const chip = ent ? chipEstado('Enviado', 'bien') : completo ? (autor ? chipEstado('Enviar', 'pend') : chipEstado('Listo', 'bien')) : rev.length ? chipEstado(`Revisar ${rev.length}`, 'pend') : chipEstado(`${listas} de ${ps.length}`);
  const html = `<div class="det" data-hoja-curso="${tid}|${g}">
    <div class="det-tag">${fichaTipo('tramite', 44)}<span class="rk-etiqueta">TAREA · ${esc(b.titulo.toUpperCase())}</span>${chip}</div>
    <h2>${esc(grupoPorId(g).nombre)}</h2>
    <p class="det-texto" style="margin:0">${al.length} alumnos · ${esc(docGrupo(g))}</p>
    <div class="of-meta" style="cursor:default"><div class="of-fila-et"><span class="rk-etiqueta">LISTO</span><b>${listas} de ${ps.length}</b></div><span class="of-barra-meta"><i style="width:${pct(listas / (ps.length || 1))}"></i></span><small>${esc(venceBol(b))}</small></div>
    ${paso}
    <p class="seccion">Partes</p>
    <div class="lista" style="gap:6px">${ps.map(fila).join('')}</div>
    <div class="centro-chico" style="gap:20px;flex-wrap:wrap"><button class="ver-todos" data-acc="bol-rev" data-id="${tid}" data-g="${g}" data-i="0">Ver los boletines</button><button class="ver-todos" data-acc="tarea" data-id="${tid}">Ver toda la tarea</button></div>
  </div>`;
  const abierta = capaActual && capaActual.querySelector(`[data-hoja-curso="${tid}|${g}"]`);
  if (abierta) capaActual.querySelector('.modal').innerHTML = '<div class="hoja-asa"></div>' + html;
  else abrirHoja(html, { alCerrar: () => { vista.festejoT = null; refrescar(); } });
}
function aprobarCursoBol(tid, g) {
  const b = S.boletin(tid);
  if (!b) return;
  const rev = S.partesTarea(b).filter(p => p.g === g && S.revisaAhora(b, p) === U.nombre);
  rev.forEach(p => S.aprobarParte(tid, p.id, U.nombre));
  insignias(); sonar('ascenso'); vibrar('exito');
  toast(rev.length === 1 ? 'Aprobaste la parte' : `Aprobaste las ${rev.length} partes de ${grupoPorId(g).nombre}`);
  if (S.grupoCompleto(b, g)) vista.festejoT = tid + g;
  abrirCursoBol(tid, g);
}

// El diseño pre armado: lo que ve la familia. Encabezado, alumno y una fila por área.
// El año lectivo: en noviembre y diciembre ya se prepara el del año que viene
const anioLectivo = () => S.anio();
const anioBol = b => b.anio || anioLectivo();
function htmlBoletin(b, g, al, areas = AREAS_GRUPO[g]) {
  return `<div class="bol-hoja">
    <div class="bol-cab"><div><b>${esc(b.titulo)} ${anioBol(b)}</b></div></div>
    <div class="bol-alumno"><b>${esc(al.nombre)}</b><small>${esc(grupoPorId(g).nombre)}</small></div>
    ${Object.entries(areas || {}).map(([area, doc]) => { const n = S.nota(b, g, area, al.k); return `<div class="bol-area">
      <div class="bol-area-cab"><span class="rk-etiqueta">${esc(AREAS[area].toUpperCase())}</span>${n.e ? `<span class="rk-estado ${tonoEscala(n.e)}">${esc(n.e)}</span>` : '<span class="rk-estado pend">Falta</span>'}</div>
      <p>${esc(n.t || 'Sin cargar')}</p><small>${esc(doc)}</small></div>`; }).join('')}
  </div>`;
}
function abrirBoletinAlumno(bid, g, k, avisoId = null) {
  const b = S.boletin(bid);
  if (!b) return;
  if (U.rol === 'familia' && (!S.grupoCompleto(b, g) || !S.reunionHecha(bid, k))) { toast('Se abre después de la reunión de acompañamiento'); return; }
  const al = S.alumnos(g).find(x => x.k === k);
  if (!al) return;
  abrirHoja(`<div class="det">${htmlBoletin(b, g, al)}${(b.entregados || {})[g] || U.rol === 'familia' ? `<button class="boton boton-secundario" data-acc="bol-pdf" data-id="${bid}" data-g="${g}" data-k="${esc(k)}">${ICONO.documento} Descargar PDF</button>` : ''}${avisoId ? `<button class="boton boton-fantasma" data-acc="aviso" data-id="${avisoId}">Volver al aviso</button>` : ''}</div>`);
}

// PDF: junta las partes de todos los docentes en el diseño pre armado. Un curso entero solo cuando están todas listas.
const listaY = l => (l.length > 1 ? l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1] : l[0] || '');
const faltanTxt = (b, g) => listaY(Object.keys(AREAS_GRUPO[g] || {}).filter(area => !S.areaLista(b, g, area)).map(area => `${AREAS[area]} de ${AREAS_GRUPO[g][area]}`));
const hojaPdf = (b, g, al) => ({ institucion: INSTITUCION.nombre, titulo: `${b.titulo} ${anioBol(b)}`, alumno: al.nombre, curso: grupoPorId(g).nombre,
  areas: Object.entries(AREAS_GRUPO[g] || {}).map(([area, doc]) => { const n = S.nota(b, g, area, al.k); return { area: AREAS[area], docente: doc, escala: n.e || '', tono: n.e ? tonoEscala(n.e) : 'pend', texto: n.t || 'Sin cargar' }; }) });
function exportarBoletin(bid, g, k = null) {
  const b = S.boletin(bid);
  if (!b) return;
  if (!S.grupoCompleto(b, g)) { toast(`Todavía falta ${faltanTxt(b, g)}`, 3600); return; }
  const als = S.alumnos(g).filter(x => !k || x.k === k);
  if (!als.length) return;
  const nombre = k ? `${b.titulo} · ${als[0].nombre}.pdf` : `${b.titulo} · ${grupoPorId(g).nombre}.pdf`;
  abrirAdjunto(regAdj({ tipo: 'pdf', nombre, url: pdfBoletines(als.map(al => hojaPdf(b, g, al))) }));
  if (!k) toast(`PDF con ${als.length} boletines de ${grupoPorId(g).nombre}`);
}
const botonPdf = (b, g) => `<button class="boton boton-secundario" data-acc="bol-pdf" data-id="${b.id}" data-g="${g}">${ICONO.documento} Exportar PDF</button>`;

// Los boletines de un curso, un alumno por vez, como los va a ver la familia
const revBol = {};
function abrirRevision(bid, g, i = 0) {
  const b = S.boletin(bid);
  if (!b) return;
  const al = S.alumnos(g);
  i = Math.max(0, Math.min(al.length - 1, i));
  revBol[bid + g] = i;
  const html = `<div class="det" data-hoja-rev="${bid}|${g}">
    <div class="det-tag">${fichaTipo('tramite', 44)}<span class="rk-etiqueta">BOLETINES · ${esc(grupoPorId(g).nombre.toUpperCase())}</span>${(b.entregados || {})[g] ? chipEstado('Enviado', 'bien') : ''}</div>
    ${htmlBoletin(b, g, al[i])}
    <div class="dos-botones"><button class="boton boton-secundario" data-acc="bol-rev" data-id="${bid}" data-g="${g}" data-i="${i - 1}" ${i ? '' : 'disabled'}>${ICONO.atras} Anterior</button><button class="boton boton-secundario" data-acc="bol-rev" data-id="${bid}" data-g="${g}" data-i="${i + 1}" ${i < al.length - 1 ? '' : 'disabled'}>Siguiente ${ICONO.sig}</button></div>
    <p class="cab-sub" style="margin:0;text-align:center;font-size:13px">${i + 1} de ${al.length}</p>
    ${S.grupoCompleto(b, g) ? botonPdf(b, g) : ''}
    <div class="centro-chico"><button class="ver-todos" data-acc="bol-curso" data-id="${bid}" data-g="${g}">Volver a ${esc(grupoPorId(g).nombre)}</button></div>
  </div>`;
  const abierta = capaActual && capaActual.querySelector('[data-hoja-rev]');
  if (abierta) capaActual.querySelector('.modal').innerHTML = '<div class="hoja-asa"></div>' + html;
  else abrirHoja(html, { alCerrar: () => refrescar() });
}
// Con todo Listo, quien lo pidió lo manda: un Aviso al curso con el PDF de cada hijo
function entregarBoletin(bid, g) {
  const b = S.boletin(bid);
  if (!b || !S.grupoCompleto(b, g) || (b.entregados || {})[g] || b.autor !== U.id) return;
  const id = S.publicar({ titulo: `${b.titulo} ${anioBol(b)} · ${grupoPorId(g).nombre}`, texto: 'Ya está el boletín del período. Lo ves en el Legajo, con su PDF, después de la reunión de acompañamiento.', autor: U.rol, autorId: U.id, alcance: { tipo: 'grupo', id: g }, prioridad: 'info', accion: 'enterado', evento: null, boletin: { id: bid, g } });
  if (!id) return;
  S.marcarEntregado(bid, g, id);
  sonar('ascenso'); vibrar('exito');
  toast(`Le llegó a ${nFamilias(g)} familias de ${grupoPorId(g).nombre}`);
  vista.festejoT = null;
  abrirCursoBol(bid, g);
}
// Las filas del aviso de entrega: la familia ve el de cada hijo de ese curso; el personal, el curso
function filasBoletinAviso(a) {
  const b = S.boletin(a.boletin.id), g = a.boletin.g;
  if (!b) return '';
  if (U.rol === 'familia') {
    return S.alumnos(g).filter(x => x.familia === U.familia).map(x => !S.reunionHecha(b.id, x.k) ? `<div class="rk-fila" style="cursor:default">${fichaTipo('aviso', 40)}<span class="rk-txt"><b>Boletín de ${esc(x.nombre.split(' ')[0])}</b><small>Se abre después de la reunión de acompañamiento</small></span>${chipEstado('Bloqueado')}</div>` : `<button class="rk-fila" data-acc="bol-ver" data-id="${b.id}" data-g="${g}" data-k="${esc(x.k)}" data-aviso="${a.id}">${fichaTipo('aviso', 40)}<span class="rk-txt"><b>Boletín de ${esc(x.nombre.split(' ')[0])}</b><small>${esc(b.titulo)}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`).join('');
  }
  return `<button class="rk-fila" data-acc="bol-rev" data-id="${b.id}" data-g="${g}" data-i="0">${fichaTipo('aviso', 40)}<span class="rk-txt"><b>Ver los boletines</b><small>${S.alumnos(g).length} alumnos</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`;
}
// El anillo: cuánto falta de un vistazo
function anillo(hechas, total, t = 44) {
  const r = 18, c = +(2 * Math.PI * r).toFixed(2), p = total ? Math.min(1, hechas / total) : 0;
  return `<span class="anillo ${p >= 1 ? 'lleno' : ''}" style="--t:${t}px" aria-label="${hechas} de ${total}"><svg class="aro" viewBox="0 0 44 44"><circle cx="22" cy="22" r="${r}" class="aro-fondo"/><circle cx="22" cy="22" r="${r}" class="aro-valor" stroke-dasharray="${c}" stroke-dashoffset="${(c * (1 - p)).toFixed(2)}"/></svg>${p >= 1 ? ICONO.check : `<b>${hechas}/${total}</b>`}</span>`;
}
const esDir = () => areaU() === 'direccion';

// Las tareas de equipo que sigue quien mira (las pidió o le toca revisar): con sus tres etapas
const deEquipo = t => t.entrega === 'boletin' || (t.para || []).some(k => !k.startsWith('f:'));
const tareasEquipo = () => S.estado().tareas.filter(t => deEquipo(t) && (t.autor === U.id || S.partesTarea(t).some(p => S.esMiParte(p, U) || S.revisores(t, p).includes(U.nombre))));
function cuerpoTareasEquipo() {
  const ts = tareasEquipo().slice().sort((x, y) => (ultimoMov(y) || '').localeCompare(ultimoMov(x) || ''));
  if (!ts.length) return '<p class="dia-vacio">No hay tareas del equipo. Se piden desde + Nueva tarea.</p>';
  return `<div class="lista" style="gap:8px">${ts.map(t => {
    const ps = alcanceT(t), c = S.cuentas(t, ps), rev = paraRevisar(t).length, mias = misPartes(t).filter(p => S.etapa(t, p).etapa === 'hacer').length;
    const chip = rev ? chipEstado(`Revisar ${rev}`, 'pend') : c.listo === c.total ? chipEstado('Listo', 'bien') : '';
    return `<button class="seg-fila" data-acc="tarea" data-id="${t.id}"><div class="seg-top">${anillo(c.listo, c.total, 40)}<div><b>${esc(t.titulo)}</b><span class="aviso-meta">${esc([t.autor === U.id ? 'Pediste a ' + paraTxt(t) : 'Te pidió ' + nomCorto(nombreU(t.autor)), venceTxt(t)].filter(Boolean).join(' · '))}</span></div>${chip}</div>
      <div class="stats" style="--n:3">${ETAPAS.map(([k, txt]) => `<div class="stat"><span>${txt}</span><b${k === 'revisar' && c[k] ? ' style="color:var(--P-txt)"' : k === 'listo' && c[k] ? ' style="color:var(--V-txt)"' : ''}>${c[k]}</b></div>`).join('')}</div></button>`;
  }).join('')}</div>`;
}
function pantallaTareasEquipo() {
  montar(`${barraAula()}<header class="cab"><div><p class="etiqueta">HERRAMIENTAS</p><h1>Tareas del equipo</h1><p class="cab-sub">Por hacer, para revisar y listo</p></div></header>
    <div class="desplaza">${cuerpoTareasEquipo()}<div style="height:4px"></div></div>`);
}

// Componer: Tarea con la plantilla Boletín (Dirección). Se elige quién la hace igual que en cualquier tarea:
// todo el colegio, un nivel, un grupo o algunas personas del equipo. Cada docente recibe su parte por separado.
const esBoletin = b => b.tipo === 'tramite' && b.plantilla === 'boletin';
// Tareas prearmadas: se eligen al escribir qué hay que hacer. Boletín viene de fábrica (se completa en el legajo);
// las demás las arma Gestión y se entregan como Hecho. Quién usa cada una se prende o apaga en Gestión > Roles
// Avisos prearmados: lo mismo, para Aviso (título, texto, qué pide y, si Gestión quiere, a quién va)
// Boletín viene de fábrica: Gestión edita su detalle, su plazo y quién lo usa, pero no su nombre ni a quién va
const PRE_BOLETIN = { id: 'boletin', nombre: 'Boletín', fija: true };
const preBoletin = () => ({ ...(S.prearmadas().find(p => p.id === 'boletin') || {}), ...PRE_BOLETIN });
// Receta: qué partes tiene cada aviso o tarea. Es el mismo motor para todo; Gestión prende o apaga cada parte en el prearmado
// fecha: obligatoria, opcional o sin fecha (Mi ausencia: desde y hasta). lugar: libre, solo salas o sin lugar. motivo: sus opciones
const RECETA_BASE = {
  aviso: { fecha: 'obligatoria', lugar: 'libre', turnos: true, adjuntos: true, motivo: null },
  tramite: { fecha: 'obligatoria', adjuntos: true, vincular: true },
  consulta: { fecha: 'no', adjuntos: true }
};
// Mi ausencia, Reunión y Reserva vienen de fábrica: Gestión cambia su nombre, sus partes y quién los usa; no se borran.
// Lo que hacen al enviar (la ausencia queda registrada, la reserva ocupa la sala) no cambia
const PRE_FIJOS = [
  { id: 'f-ausencia', tipo: 'aviso', base: 'ausencia', nombre: 'Mi ausencia', receta: { fecha: 'rango', lugar: 'no', turnos: false, adjuntos: true, motivo: ['Justificada', 'Injustificada', 'Otra'] } },
  { id: 'f-reunion', tipo: 'aviso', base: 'reunion', nombre: 'Reunión', accion: 'confirmar', receta: { fecha: 'obligatoria', lugar: 'libre', turnos: true, adjuntos: true, motivo: null } },
  { id: 'f-reserva', tipo: 'aviso', base: 'reserva', nombre: 'Reserva', receta: { fecha: 'obligatoria', lugar: 'sala', turnos: false, adjuntos: true, motivo: null } }
];
const preFijo = d => { const g = S.prearmadas().find(p => p.id === d.id) || {}; return { ...d, ...g, id: d.id, base: d.base, tipo: 'aviso', receta: { ...d.receta, ...(g.receta || {}) } }; };
const recetaDe = p => ({ ...RECETA_BASE[p && p.tipo === 'aviso' ? 'aviso' : 'tramite'], ...((p && p.receta) || {}) });
const recetaB = b => b.receta || RECETA_BASE[b.tipo] || RECETA_BASE.aviso;
const preFijoDe = k => preFijo(PRE_FIJOS.find(d => d.base === k));
// Las opciones de motivo de una ausencia: las de la receta de Mi ausencia (las usan también las familias y Reportes)
const slugMot = t => sinTildes(t).toLowerCase().trim().replace(/\s+/g, '-');
const motivosAus = () => { const l = (preFijoDe('ausencia').receta.motivo || []).filter(Boolean); return (l.length ? l : ['Justificada', 'Injustificada', 'Otra']).map(t => [slugMot(t), t]); };
const preTodas = () => [preBoletin(), ...PRE_FIJOS.map(preFijo), ...S.prearmadas().filter(p => p.id !== 'boletin' && !PRE_FIJOS.some(d => d.id === p.id))];
const prearmadas = () => preTodas().filter(p => p.tipo !== 'aviso');
const avisosPre = () => preTodas().filter(p => p.tipo === 'aviso');
const prePorId = id => preTodas().find(p => p.id === id) || null;
const misPrearmadas = () => prearmadas().filter(p => puede('p:' + p.id));
const misAvisosPre = () => avisosPre().filter(p => puede('p:' + p.id));
// Las que puede elegir quien escribe, según lo que está mandando
const preDeTipo = (b, tipo = b.tipo) => (tipo === 'aviso' ? misAvisosPre().filter(p => !p.base) : tipo === 'tramite' ? misPrearmadas() : []);
// Quién usa cada una: los roles que la tienen prendida en Gestión > Roles
const ROLES_PRE = () => ROLES.filter(([k]) => k !== 'familia');
const rolesPre = id => ROLES_PRE().filter(([r]) => valorRol(r, 'p:' + id)).map(([r]) => r);
function txtRolesPre(rs) {
  if (!rs.length) return 'Nadie la usa';
  if (rs.length === ROLES_PRE().length) return 'Todo el personal';
  return unirY(rs.map(r => ROLES.find(x => x[0] === r)[1]));
}
// El boletín lo pide solo Dirección (salvo que Gestión se lo prenda a otro rol)
const puedeBoletin = () => puede('p:boletin');
// La compra la pide cualquiera del equipo, menos Compras
const puedeCompra = () => U.rol !== 'familia' && !rut('compra').includes(areaU());
const GRUPOS_BOL = Object.keys(AREAS_GRUPO);
// Los cursos y las personas del pedido, según lo elegido en "Quién la hace"
function bolPedido(b) {
  if ((b.docs || []).length) {
    const solo = b.docs.slice();
    return { grupos: GRUPOS_BOL.filter(g => Object.values(AREAS_GRUPO[g]).some(n => solo.includes(n))), solo };
  }
  const a = b.alc;
  const grupos = a.tipo === 'grupo' ? GRUPOS_BOL.filter(g => g === a.id) : a.tipo === 'nivel' ? GRUPOS_BOL.filter(g => grupoPorId(g).nivel === a.id) : GRUPOS_BOL.slice();
  return { grupos, solo: null };
}
const docentesPedido = b => { const { grupos, solo } = bolPedido(b); return docentesBol(grupos).filter(n => !solo || solo.includes(n)); };
// Toda tarea lleva fecha límite. A Compras se le pide con 10 días hábiles o más
function minVence(b) {
  if (!b.equipo || !b.equipo.some(id => comprasIds().includes(id))) return hoyIso();
  const d = new Date(hoyIso() + 'T12:00:00'); let n = 0;
  while (n < 10) { d.setDate(d.getDate() + 1); if (d.getDay() % 6) n++; }
  return isoDiaDe(d);
}
function faltaPlazo(b) {
  if (recetaB(b).fecha !== 'obligatoria' && !b.vence) return true;
  if (!b.vence || b.vence < hoyIso()) { toast('Elegí para cuándo'); b.panel = 'vence'; b.eligiendoFecha = true; b.fechaRecien = true; if (!b.vence || b.vence < hoyIso()) b.vence = isoDiaRel(2); dibujarPublicar(); return false; }
  const cp = comprasIds();
  if (b.equipo.some(id => cp.includes(id)) && diasHabiles(hoyIso(), b.vence) < 10) { toast('A Compras se le pide con 10 días hábiles o más'); b.panel = 'vence'; b.eligiendoFecha = true; b.fechaRecien = true; dibujarPublicar(); return false; }
  return true;
}
function enviarBoletinPedido(b) {
  if (!b.titulo.trim()) { toast('Falta qué hay que hacer'); capaActual.querySelector('[data-campo="titulo"]').focus(); return; }
  if (!linkPendiente()) return;
  const { grupos, solo } = bolPedido(b), n = docentesPedido(b).length;
  if (!n) { toast('Elegí quién la hace'); return; }
  if (!faltaPlazo(b)) return;
  const v = b.vinculo || {};
  const t = { autor: U.id, titulo: b.titulo.trim(), texto: b.texto.trim(), avisoId: v.tipo === 'aviso' ? v.id : null, tareaId: v.tipo === 'tarea' ? v.id : null, vence: b.vence || null, venceHora: (b.vence && b.venceHora) || null, entrega: 'boletin', revisan: ['autor'], grupos, para: S.paraAreas(grupos, solo), recordados: {}, entregados: {}, prioridad: b.prioridad, ...vinculoT(v) };
  if (pendAdj.pub.length) t.adjuntos = pendAdj.pub.slice();
  const id = S.nuevaTarea(t);
  pendAdj.pub = [];
  cerrarHoja(true); sonar('ascenso'); vibrar('exito');
  vista.recien = id; irA(tabTareas());
  toast(`Tarea asignada a ${n} ${n === 1 ? 'docente' : 'docentes'}`);
}

// ---------- Documentos: la familia pide una constancia; Administración la manda en PDF ----------
const DOCS = ['Constancia de inscripción', 'Constancia de asistencia', 'Certificado de escolaridad', 'Otro'];
const bd = {};
function abrirPedirDocumento() {
  const f = S.familia(U.familia);
  for (const k of Object.keys(bd)) delete bd[k];
  Object.assign(bd, { tipo: DOCS[0], otro: '', grupo: f.alumnos[0].grupo, nota: '' });
  dibujarPedirDocumento();
}
function dibujarPedirDocumento() {
  const f = S.familia(U.familia);
  const html = `<div class="form doc-nuevo">
    <h2 style="margin:0;font-size:22px;font-weight:900">Pedir un documento</h2>
    <div class="campo"><span>Qué documento</span><div class="opciones">${DOCS.map(d => `<button class="opcion ${bd.tipo === d ? 'sel' : ''}" data-acc="dc-op" data-k="tipo" data-v="${d}">${d}</button>`).join('')}</div></div>
    ${bd.tipo === 'Otro' ? `<label class="campo"><span>Cuál</span><input data-dc="otro" maxlength="50" placeholder="Ej.: Pase a otro colegio" value="${esc(bd.otro)}"></label>` : ''}
    <div class="campo"><span>De quién</span><div class="opciones">${f.alumnos.map(x => `<button class="opcion ${x.grupo === bd.grupo ? 'sel' : ''}" data-acc="dc-op" data-k="grupo" data-v="${x.grupo}">${esc(x.nombre)} · ${esc(grupoPorId(x.grupo).nombre)}</button>`).join('')}</div></div>
    <label class="campo"><span>Para qué (opcional)</span><input data-dc="nota" maxlength="120" placeholder="Ej.: Para presentar en el trabajo" value="${esc(bd.nota)}"></label>
    <p class="cab-sub" style="margin:0;font-size:13px">Le llega a Administración. Cuando esté, te llega el PDF a la Bandeja y queda guardado en tu Legajo.</p>
    <button class="boton boton-primario" data-acc="dc-enviar">${ICONO.enviar} Pedir</button>
  </div>`;
  const abierta = capaActual && capaActual.querySelector('.doc-nuevo');
  if (abierta) { const m = capaActual.querySelector('.modal'); const y = m.scrollTop; m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = y; }
  else abrirHoja(html);
}
document.addEventListener('input', ev => { const k = ev.target.dataset && ev.target.dataset.dc; if (k) bd[k] = ev.target.value; });
function enviarPedidoDocumento() {
  const doc = bd.tipo === 'Otro' ? bd.otro.trim() : bd.tipo;
  if (!doc) { toast('Falta qué documento'); capaActual.querySelector('[data-dc="otro"]').focus(); return; }
  const f = S.familia(U.familia), al = f.alumnos.find(x => x.grupo === bd.grupo);
  const id = S.nuevaConsulta({ de: 'familia', familia: f.id, grupo: al.grupo, destino: 'administracion', avisoId: null, tema: 'documento',
    asunto: `${doc} · ${al.nombre}`, texto: bd.nota.trim() || `Necesito ${doc.charAt(0).toLowerCase() + doc.slice(1)} de ${al.nombre}. Gracias.`, doc, docLibre: bd.tipo === 'Otro', alumno: al.nombre });
  cerrarHoja(true); sonar('sello'); vibrar('exito');
  vista.recien = id; irA('pendientes');
  toast('Se lo pediste a Administración. El PDF te llega a la Bandeja.', 3600);
}
// Lo que la familia ya recibió o pidió, para el Legajo
function documentosFamilia() {
  return S.consultasPara(U).filter(c => c.tema === 'documento').sort((x, y) => new Date(y.el) - new Date(x.el)).map(c => {
    const r = (c.respuestas || []).filter(x => x.adjunto).pop();
    if (r) return filaAdjunto(r.adjunto);
    return `<button class="rk-fila" data-acc="consulta" data-id="${c.id}">${fichaTipo('tramite')}<span class="rk-txt"><b>${esc(c.asunto)}</b><small>Lo pediste ${esc(hace(c.el))} · lo prepara Administración</small></span><span class="rk-estado">Pedido</span></button>`;
  });
}

// Hoja de notificaciones (campanita de la barra de arriba): activar en este teléfono, urgentes con sonido y qué recibir
function abrirNotificaciones() {
  const fila = (acc, ico, txt, on, mb = true) => `<button class="interruptor-fila"${mb ? ' style="margin-bottom:8px"' : ''} role="switch" aria-checked="${on}" data-acc="${acc}" data-sin-sonido>${ico.replace('<svg', '<svg width="20" height="20"')} ${txt}<span class="interruptor"><i></i></span></button>`;
  const on = pushActivo();
  const html = `<div class="form notif-hoja"><h2 style="margin:0;font-size:22px;font-weight:900">Notificaciones</h2>
    ${fila('ajuste-avisos', ICONO.campana, 'En este teléfono', on)}
    ${fila('ajuste-urg', ICONO.alerta, 'Urgentes con sonido', ajuste('urgSonido'))}
    <p class="seccion" style="margin:4px 0 0">Qué recibir</p>
    ${fila('ajuste-r', ICONO.megafono, 'Avisos', ajuste('rAvisos')).replace('data-acc="ajuste-r"', 'data-acc="ajuste-r" data-id="rAvisos"')}
    ${fila('ajuste-r', ICONO.check, 'Tareas', ajuste('rTareas')).replace('data-acc="ajuste-r"', 'data-acc="ajuste-r" data-id="rTareas"')}
    ${fila('ajuste-r', ICONO.mensaje, 'Mensajes', ajuste('rMensajes')).replace('data-acc="ajuste-r"', 'data-acc="ajuste-r" data-id="rMensajes"')}
    ${fila('ajuste-r', ICONO.reloj || ICONO.campana, 'Lo que no es urgente, en un resumen a las 18:00', ajuste('resumen'), false).replace('data-acc="ajuste-r"', 'data-acc="ajuste-r" data-id="resumen"')}
    <button class="boton boton-fantasma" data-acc="cerrar">Listo</button></div>`;
  const abierta = capaActual && capaActual.querySelector('.notif-hoja');
  if (abierta) capaActual.querySelector('.modal').innerHTML = '<div class="hoja-asa"></div>' + html;
  else abrirHoja(html);
}
// El puntito de la campanita se va apenas se activan
function campanaAlDia() {
  const b = raiz.querySelector('.pantalla:not(.saliendo) .boton-ajustes.campana');
  if (!b) return;
  const pt = b.querySelector('.punto-rojo');
  if (pushActivo() && pt) pt.remove();
  if (!pushActivo() && !pt) b.insertAdjacentHTML('beforeend', '<i class="punto-rojo"></i>');
}

// Hoja de ajustes (engranaje del Legajo)
function abrirAjustes() {
  const fila = (acc, ico, txt, on) => `<button class="interruptor-fila" role="switch" aria-checked="${on}" data-acc="${acc}" data-sin-sonido>${ico.replace('<svg', '<svg width="20" height="20"')} ${txt}<span class="interruptor"><i></i></span></button>`;
  const html = `<div class="form ajustes-hoja"><h2 style="margin:0;font-size:22px;font-weight:900">Ajustes</h2>
    ${fila('ajuste-sonidos', ICONO.campana, 'Sonidos', ajuste('sonidos'))}
    ${fila('ajuste-vibracion', ICONO.mano, 'Vibración', ajuste('vibracion'))}
    <div class="campo"><span>Pantalla</span><div class="seg">${[['claro', 'Clara'], ['oscuro', 'Oscura'], ['auto', 'Automática']].map(([k, t]) => `<button class="${tema() === k ? 'sel' : ''}" data-acc="ajuste-tema" data-id="${k}">${t}</button>`).join('')}</div></div>
    <button class="boton boton-fantasma" data-acc="cerrar">Listo</button></div>`;
  const abierta = capaActual && capaActual.querySelector('.ajustes-hoja');
  if (abierta) capaActual.querySelector('.modal').innerHTML = '<div class="hoja-asa"></div>' + html;
  else abrirHoja(html);
}

// ---------- Docente: Mi aula. Lo de esta semana, lo último que mandó y todo lo enviado con buscador ----------
// Un docente puede tener varios grupos (ej. Ciencias): elige uno o "Todos" con fichas arriba.
function grupoActivo() { return U.grupos.includes(vista.grupoAula) ? vista.grupoAula : U.grupos[0]; }
const gruposVista = () => (U.rol !== 'docente' ? GRUPOS.map(g => g.id) : U.grupos.length > 1 && !U.grupos.includes(vista.grupoAula) ? U.grupos : [grupoActivo()]);
const VERBO = { leer: 'Leyeron', enterado: 'Confirmaron', confirmar: 'Asisten', autorizar: 'Autorizaron', agendar: 'Agendaron' };
const autorAviso = a => a.autorId || a.autor;
const autorConsulta = c => c.autorId || (c.de === 'personal' && c.destino === 'docente' ? c.docenteId || 'docente' : null);
// Todo lo que mandó quien mira, con su avance, en los grupos que está viendo
function misComunicaciones(gs) {
  // Lo que mandaste, con la misma cuenta en todo: quiénes lo vieron y quiénes respondieron
  const l = [], item = (tipo, id, titulo, fecha, ico) => { const x = personasEstado(tipo, id); if (!x || !x.filas.length) return;
    const { n, r } = cuentaVieron(x); l.push({ tipo, id, titulo, fecha, linea: lineaVieron(x), faltan: n - r, sinLeer: r < n, ico }); };
  for (const a of S.estado().avisos) {
    if (a.forma) continue;
    if (autorAviso(a) !== U.id || (a.alcance.tipo !== 'equipo' && !gruposDeAlcance(a.alcance).some(g => gs.includes(g)))) continue;
    item('aviso', a.id, a.titulo, a.fecha, icoAviso(a));
  }
  for (const t of S.estado().tareas) {
    if (t.autor !== U.id || deEquipo(t)) continue; // las del equipo se siguen en Tareas del equipo
    const ks = t.para.filter(k => !k.startsWith('f:') || S.familia(k.slice(2)).alumnos.some(x => gs.includes(x.grupo)));
    if (!ks.length) continue;
    item('tramite', t.id, t.titulo, t.creada, fichaTipo('tramite'));
  }
  const lotes = {};
  for (const c of S.estado().consultas) {
    if (autorConsulta(c) !== U.id || (c.grupo && !gs.includes(c.grupo))) continue;
    const k = c.lote || c.id;
    (lotes[k] = lotes[k] || []).push(c);
  }
  for (const [k, cs] of Object.entries(lotes)) item('consulta', k, cs[0].asunto, cs[0].el, fichaTipo('consulta'));
  return l.sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
}
function filaCom(x) {
  return `<button class="rk-fila" data-acc="avance" data-t="${x.tipo}" data-id="${x.id}" data-txt="${esc(x.titulo.toLowerCase())}">${x.ico}<span class="rk-txt"><b>${esc(x.titulo)}</b><small>${esc(x.linea)}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`;
}
function pantallaAulaDocente() {
  if (vista.rep && misReportes().length) return pantallaReportes();
  if (vista.aulaSub && vista.aulaSub.t === 'alumnos') return pantallaAlumnosAula(vista.aulaSub.g);
  if (vista.aulaSub && AULA_HERRAMIENTAS[vista.aulaSub.t]) return AULA_HERRAMIENTAS[vista.aulaSub.t].ir();
  if (vista.aulaLista) return pantallaListadoAula();
  const gs = gruposVista(), varios = U.grupos.length > 1, todos = gs.length > 1;
  const fams = S.estado().familias.filter(x => x.alumnos.some(y => gs.includes(y.grupo)));
  const g = grupoPorId(gs[0]);
  const fichas = varios ? `<div class="seg-scroll">${[['todos', 'Todos'], ...U.grupos.map(id => [id, grupoPorId(id).nombre])].map(([id, t]) => `<button class="pildora ${(todos ? 'todos' : gs[0]) === id ? 'sel' : ''}" data-acc="aula-grupo" data-id="${id}">${esc(t)}</button>`).join('')}</div>` : '';
  montar(`
    <header class="cab"><div><p class="etiqueta">${todos ? 'TUS GRUPOS' : 'TU GRUPO'}</p><h1>${todos ? 'Todos' : esc(g.nombre)}</h1><p class="cab-sub">${todos ? esc(U.grupos.map(id => grupoPorId(id).nombre).join(' y ')) : esc(nivelPorId(g.nivel).nombre)} · ${fams.length} familias</p></div></header>
    <div class="busca"><label class="campo"><input data-busca="ofi" type="search" placeholder="Buscar una persona o tarea" aria-label="Buscar una persona o tarea" value="${esc(estadoBusca('ofi').q)}"></label></div>
    ${sinBusca(fichas)}
    ${sinBusca(cubitosTareas())}
    ${gs.map(id => sinBusca(lineaAula(id, todos))).join('')}
    ${misReportes().length ? sinBusca(lineaReportes()) : ''}
    <div class="desplaza">
      <div class="lista" style="gap:6px;display:none" data-res></div>
      ${seccionTareas('hacer')}
      <div style="height:4px"></div>
    </div>
    ${puede('tarea') ? `<button class="boton-publicar ancho" data-acc="nueva-tarea" data-sin-busca>${ICONO.mas} Nueva tarea</button>` : ''}`);
  filtrarPersonas();
}
// El mismo buscador de Oficina, en Mi aula: lo que está fuera de la lista se esconde mientras buscás
const sinBusca = h => h.replace(/^<(div|button) class="/, '<$1 data-sin-busca class="');
// El aula en una sola línea: las caritas de los docentes y de los alumnos, y cuántos son. Tocándola se abre el aula
function docentesAula(gid) {
  const g = grupoPorId(gid), docs = {};
  Object.entries(AREAS_GRUPO[gid] || {}).forEach(([area, n]) => { (docs[n] = docs[n] || []).push(AREAS[area]); });
  if (!docs[g.docente]) docs[g.docente] = [];
  return [g.docente, ...Object.keys(docs).filter(n => n !== g.docente)].map(n => ({ n, sub: n === g.docente ? 'Docente del grupo' : unirY(docs[n]) }));
}
function lineaAula(gid, conNombre) {
  const g = grupoPorId(gid), al = S.alumnos(gid), fs = famsDeGrupo(gid), ds = docentesAula(gid);
  const txt = `${conNombre ? g.nombre + ' · ' : ''}${ds.length} ${ds.length === 1 ? 'docente' : 'docentes'} · ${al.length} alumnos`;
  return `<button class="aula-linea" data-acc="aula-alumnos" data-g="${gid}" aria-label="${esc(txt)}">${ds.slice(0, conNombre ? 2 : 3).map(d => avIni(d.n, 26, 'redondo')).join('')}${fs.slice(0, conNombre ? 2 : 3).map((x, k) => avFamilia(x, gid, 26).replace('class="av-ini', k ? 'class="av-ini' : 'class="av-ini sep')).join('')}<small>${esc(txt)}</small><span class="rk-chev">${ICONO.chevron}</span></button>`;
}
// La ficha de arriba del Legajo (la misma de la pestaña Legajo): foto, rol, nombre y cargo
const credencialDe = (nombre, color, rol, cargo) => `<div class="credencial" style="margin-top:22px">
    <span class="cred-clip"><i></i></span>
    <div class="cred-fila">
      <span class="av-ini" style="--t:72px;--c:${color || colorDe(nombre)}">${esc(iniciales(nombre))}</span>
      <div class="cred-datos"><span class="cred-num">${esc(rol.toUpperCase())}</span><div class="cred-nombre"><b>${esc(nombre)}</b></div>
      <span class="cred-rol">${esc(cargo)}</span></div>
    </div>
  </div>`;
// El legajo de otro docente: su ficha y los grupos a cargo. Desde ahí, mandarle un mensaje o pedirle una tarea
function abrirDocenteAula(n, gAula = null) {
  if (n === U.nombre) return;
  const u = USUARIOS.find(x => x.nombre === n && x.rol !== 'familia');
  const gs = GRUPOS.map(g => { const as = Object.entries(AREAS_GRUPO[g.id] || {}).filter(([, x]) => x === n).map(([a]) => AREAS[a]); return g.docente === n || as.length ? { g, sub: g.docente === n ? 'Docente del grupo' : unirY(as) } : null; }).filter(Boolean);
  abrirHoja(`<div class="form pub-form">
    ${credencialDe(n, u && u.color, u && u.rol !== 'docente' ? 'Personal' : 'Docente de aula', u ? u.cargo : (gs[0] ? gs[0].sub : ''))}
    ${gs.length || !u || u.rol === 'docente' ? `<p class="seccion">Grupos a cargo <b>${gs.length}</b></p>
    ${gs.map(x => lineaAula(x.g.id, true)).join('') || '<p class="dia-vacio">Ninguno.</p>'}` : ''}
    ${u ? botonesLegajo('aula-docente', `data-id="${u.id}" data-g="${gAula || ''}"`) : ''}
  </div>`);
}
// Los dos botones del legajo: Enviar mensaje y, debajo en blanco, Pedir tarea. Abren el Mensaje y la Tarea de siempre con esa persona ya en Para
const botonesLegajo = (pre, datos) => `${puede('mensaje') ? `<button class="boton boton-primario" data-acc="${pre}-msj" ${datos}>${ICONO.mensaje} Enviar mensaje</button>` : ''}${puede('tarea') ? `<button class="boton ${puede('mensaje') ? 'boton-secundario' : 'boton-primario'}" data-acc="${pre}-tarea" ${datos}>${ICONO.mas} Pedir tarea</button>` : ''}`;
// Lo del aula va arriba; el papeleo con el equipo va en Herramientas, como en Oficina
const AULA_HERRAMIENTAS = {
  tareas: { txt: 'Tareas del equipo', ico: 'tarea', ir: () => pantallaTareasEquipo(),
    sub: () => { const n = tareasEquipo().reduce((x, t) => x + paraRevisar(t).length + misPartes(t).filter(p => S.etapa(t, p).etapa === 'hacer').length, 0); return n ? `${n} te ${n === 1 ? 'toca' : 'tocan'}` : 'Por hacer, para revisar y listo'; } }
};
const barraAula = () => `<div class="dia-barra"><button class="boton-icono" data-acc="aula-sub-volver" aria-label="Volver">${ICONO.atras}</button><span>${tab === 'oficina' ? 'OFICINA' : tab === 'legajo' ? 'LEGAJO' : 'MI AULA'}</span></div>`;
// El legajo de un grupo o de una persona del personal: lo que se entregó en las tareas vinculadas
function entregasVinc(tipo, id, soloListo) {
  const filas = [];
  for (const t of S.estado().tareas) {
    if (!t.vinculo || t.vinculo.tipo !== tipo || t.vinculo.id !== id) continue;
    for (const p of S.partesTarea(t)) {
      const e = S.etapa(t, p);
      if (soloListo && e.etapa !== 'listo') continue;
      const est = e.etapa === 'listo' ? ['Listo', 'bien'] : e.etapa === 'revisar' ? ['Hecho', 'bien'] : null;
      filas.push({ el: e.el || t.creada, html: `<button class="rk-fila" data-acc="parte" data-id="${idParte(t, p)}">${fichaTipo('tramite')}<span class="rk-txt"><b>${esc(t.titulo)}</b><small>${esc([nomCorto(p.clave ? nombreClave(p.clave) : p.quien), e.etapa === 'listo' && e.el ? fDiaCorto(isoDiaDe(e.el)) : ''].filter(Boolean).join(' · '))}</small></span>${est ? chipEstado(est[0], est[1]) : ''}</button>` });
    }
  }
  return filas.sort((x, y) => String(y.el).localeCompare(String(x.el))).map(f => f.html);
}
const seccionEntregas = (tipo, id, tit) => { const l = entregasVinc(tipo, id, tipo === 'grupo'); return l.length ? seccionLista(tit, l, '') : ''; };
// El listado de alumnos del grupo, por apellido
function pantallaAlumnosAula(g) {
  const al = S.alumnos(g), ds = docentesAula(g), fam = U.rol === 'familia';
  montar(`
    ${barraAula()}
    <header class="cab"><div><h1>${esc(grupoPorId(g).nombre)}</h1><p class="cab-sub">${esc(nivelPorId(grupoPorId(g).nivel).nombre)} · ${ds.length} ${ds.length === 1 ? 'docente' : 'docentes'} · ${al.length} alumnos</p></div></header>
    <div class="desplaza">
      <p class="seccion">Docentes</p>
      <div class="lista" style="gap:6px">${ds.map(d => { const yo = d.n === U.nombre, toca = !yo && USUARIOS.some(x => x.nombre === d.n && x.rol !== 'familia'); return `<${toca ? 'button' : 'div'} class="rk-fila"${toca ? ` data-acc="aula-docente" data-n="${esc(d.n)}" data-g="${g}"` : ' style="cursor:default"'}>${avIni(d.n, 40, 'redondo')}<span class="rk-txt"><b>${esc(yo ? d.n + ' (vos)' : d.n)}</b><small>${esc(d.sub)}</small></span>${toca ? `<span class="rk-chev">${ICONO.chevron}</span>` : ''}</${toca ? 'button' : 'div'}>`; }).join('')}</div>
      <p class="seccion">Alumnos</p>
      <div class="lista" style="gap:6px">${al.map(a => { const f = S.familia(a.familia);
        // La familia ve a los compañeros, sin abrir su legajo
        if (fam) return `<div class="rk-fila" style="cursor:default">${avIni(a.nombre, 40, 'redondo')}<span class="rk-txt"><b>${esc(a.nombre)}</b></span></div>`;
        return `<button class="rk-fila" data-acc="ae-alumno" data-f="${f.id}" data-n="${esc(a.nombre.split(' ')[0])}">${avIni(a.nombre, 40, 'redondo')}<span class="rk-txt"><b>${esc(a.nombre)}</b><small>${esc(primerContacto(f))}</small></span>${chipDebe(f) || chipFam(f) || `<span class="rk-chev">${ICONO.chevron}</span>`}</button>`; }).join('')}</div>
      ${fam ? '' : seccionEntregas('grupo', g, 'Entregas del grupo')}
      <div style="height:4px"></div>
    </div>`);
}
// Lo único que queda como herramienta: Año escolar y Roles, de Gestión. Todo lo demás se hace por tarea o desde los espacios
const OFI_HERRAMIENTAS = {
  roles: { txt: 'Roles', sub: 'Qué puede hacer cada rol', ico: 'perfil', ir: () => pantallaRoles(), roles: ['gestion'] },
  anio: { txt: 'Año escolar', get sub() { return `${S.anio()} · ${S.estado().familias.reduce((t, f) => t + f.alumnos.length, 0)} alumnos`; }, ico: 'calendario', ir: () => pantallaAnioEscolar(), roles: ['gestion'] },
  pre: { txt: 'Tareas prearmadas', get sub() { return unirY(prearmadas().map(p => p.nombre)); }, ico: 'check', ir: () => pantallaPrearmadas('tramite'), roles: ['gestion'] },
  avp: { txt: 'Avisos prearmados', get sub() { return unirY(avisosPre().map(p => p.nombre)) || 'Ninguno todavía'; }, ico: 'megafono', ir: () => pantallaPrearmadas('aviso'), roles: ['gestion'] }
};
// Lo que dice cada prearmada: quién la hace, la fecha y cómo se entrega
const txtReceta = p => { const rc = recetaDe(p), l = [];
  l.push(p.base === 'ausencia' ? 'Desde y hasta' : { obligatoria: 'Con fecha', opcional: 'Fecha opcional', no: 'Sin fecha' }[rc.fecha]);
  if (p.tipo === 'aviso') { if (p.base === 'reserva') l.push('Salas'); else if (rc.lugar !== 'no' && p.base !== 'ausencia') l.push('Lugar'); if (rc.turnos && p.base !== 'ausencia' && p.base !== 'reserva') l.push('Turnos'); if ((rc.motivo || []).length) l.push('Motivo'); }
  if (rc.adjuntos !== false) l.push('Adjuntos'); if (p.tipo !== 'aviso' && rc.vincular !== false) l.push('Vincular');
  return l.join(', '); };
function subPre(p) {
  const usan = txtRolesPre(rolesPre(p.id));
  if (p.base) return `De fábrica · ${txtReceta(p)} · Lo usa ${usan}`;
  if (p.fija) return `Los docentes del grupo, cada uno su área${p.plazo ? ` · Vence a los ${p.plazo} días` : ''} · Lo usa ${usan}`;
  if (p.tipo === 'aviso') return `${p.para ? paraDe({ ...borradorPre(p), prearmar: null }).uno : 'Lo elige quien lo manda'} · ${PIDE[p.accion || 'enterado']} · Lo usa ${usan}`;
  const quien = (p.equipo || []).length ? unirY(p.equipo.map(id => nomCorto((USUARIOS.find(u => u.id === id) || {}).nombre || ''))) : (p.familias || []).length ? `${p.familias.length} ${p.familias.length === 1 ? 'familia' : 'familias'}` : 'Lo elige quien la pide';
  return `${quien}${p.plazo ? ` · Vence a los ${p.plazo} días` : ''} · Lo usa ${usan}`;
}
function pantallaPrearmadas(tipo) {
  vista.preTipo = tipo;
  const av = tipo === 'aviso', l = av ? avisosPre() : prearmadas();
  montar(`
    <header class="cab"><div><p class="etiqueta">GESTIÓN</p><h1>${av ? 'Avisos prearmados' : 'Tareas prearmadas'}</h1><p class="cab-sub">${'Aparecen al escribir el asunto'}</p></div></header>
    <div class="desplaza">
      <div class="lista" style="gap:6px">${l.map(p => `<button class="rk-fila" data-acc="pre-editar" data-id="${p.id}">${fichaTipo(tipo)}<span class="rk-txt"><b>${esc(p.nombre)}</b><small>${esc(subPre(p))}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`).join('') || '<p class="dia-vacio">Todavía no hay ninguno.</p>'}</div>
      <div style="height:4px"></div>
    </div>
    <button class="boton-publicar ancho" data-acc="pre-nueva" data-t="${tipo}">${ICONO.mas} ${av ? 'Nuevo' : 'Nueva'}</button>`);
}
// Armar una prearmada usa la misma pantalla de Nueva tarea: lo que se elige queda guardado en lugar de enviarse
// Un aviso prearmado guarda a quién va solo si Gestión lo eligió; si no, lo elige quien lo manda
// Un docente solo manda a sus grupos: si el aviso prearmado va a otro lado, el Para lo elige él
const paraPreValido = pa => U.rol !== 'docente' || (pa.alc.tipo === 'grupo' && U.grupos.includes(pa.alc.id) && (pa.familias || []).every(id => famsDeGrupo(pa.alc.id).some(f => f.id === id)));
const borradorPre = p => ({ tipo: 'aviso', alc: (p.para && p.para.alc) || { tipo: 'todos' }, familias: ((p.para && p.para.familias) || []).slice(), equipo: ((p.para && p.para.equipo) || []).slice(), sinFam: !p.para || !!p.para.sinFam, famTocado: !!p.para, paraVacio: !p.para, dests: [], docs: [] });
function abrirPrearmar(p, tipo = 'tramite') {
  abrirNuevo();
  const av = tipo === 'aviso';
  Object.assign(borrador, { tipo, soloTarea: true, prearmar: { id: p ? p.id : null, fija: !!(p && p.fija), base: (p && p.base) || null }, preReceta: recetaDe(p || { tipo }), rcMotivos: ((p && p.receta && p.receta.motivo) || (p && p.base === 'ausencia' ? recetaDe(p).motivo : null) || []).join(', '), titulo: p ? p.nombre : '', texto: p ? p.texto || '' : '', equipo: p && !av ? (p.equipo || []).slice() : [], familias: p && !av ? (p.familias || []).slice() : [], prePlazo: p ? p.plazo || null : null,
    preRoles: p ? rolesPre(p.id) : ROLES_PRE().map(([r]) => r) });
  if (av) Object.assign(borrador, borradorPre(p || {}), { accion: (p && p.accion) || 'enterado', turnoMin: (p && p.turnoMin) || '15' });
  dibujarPublicar();
}
function guardarPrearmadaDesde(b) {
  const nombre = b.prearmar.fija ? 'Boletín' : b.titulo.trim();
  const rc = { ...b.preReceta };
  if (b.prearmar.base === 'ausencia' && (rc.motivo || []).length) { const l = (b.rcMotivos || '').split(',').map(x => x.trim()).filter(Boolean).slice(0, 6); rc.motivo = l.length ? l : rc.motivo; }
  if (!nombre) { toast('Falta el nombre'); capaActual.querySelector('[data-campo="titulo"]').focus(); return; }
  const id = b.prearmar.id || 'p' + Date.now().toString(36);
  const av = b.tipo === 'aviso';
  const para = av && !(b.sinFam && !b.familias.length && !b.equipo.length) ? { alc: b.alc, familias: b.familias.slice(), equipo: b.equipo.slice(), sinFam: !!b.sinFam } : null;
  S.guardarPrearmada(av ? { id, tipo: 'aviso', nombre: nombre.slice(0, 40), texto: b.texto.trim(), accion: b.accion || 'enterado', para: b.prearmar.base ? null : para, receta: rc, ...(b.prearmar.base ? { base: b.prearmar.base } : {}), ...(b.accion === 'agendar' ? { turnoMin: String(b.turnoMin || 15) } : {}) }
    : { id, nombre: nombre.slice(0, 40), texto: b.texto.trim(), equipo: b.equipo.slice(), familias: b.familias.slice(), plazo: b.prePlazo || null, ...(b.prearmar.fija ? {} : { receta: rc }) });
  // Quién la usa: se guarda en Roles, el mismo lugar donde Gestión prende o apaga todo
  ROLES_PRE().forEach(([r]) => { const on = b.preRoles.includes(r); if (valorRol(r, 'p:' + id) !== on) S.cambiarRol(r, 'p:' + id, on); });
  cerrarHoja(true); sonar('sello'); vibrar('exito');
  toast(b.prearmar.id ? (av ? 'Guardado' : 'Guardada') : av ? 'Guardado. Ya aparece al escribir el título.' : 'Guardada. Ya aparece al escribir qué hay que hacer.', 3600);
  refrescar();
}
// Al tocar qué hay que hacer aparecen todas las prearmadas de la persona; al escribir, quedan las que coinciden
function coincidePre(p, txt) {
  const ws = sinTildes(txt).split(/\s+/).filter(w => w.length >= 2), ns = sinTildes(p.nombre).split(/\s+/);
  return !ws.length || ws.some(w => ns.some(n => n.startsWith(w)));
}
function mostrarSugerencias(txt) {
  const c = capaActual && capaActual.querySelector('[data-sug]');
  if (!c) return;
  let alguna = false;
  // Se ven tres como mucho; el resto, en "Ver todas"
  let n = 0;
  const fijos = c.querySelectorAll('[data-acc="nv-fijo"]');
  fijos.forEach(x => { const ok = coincidePre({ nombre: x.textContent }, txt); x.style.display = ok ? '' : 'none'; if (ok) n++; });
  // Con el título vacío, solo Mi ausencia, Reunión y Reserva; al escribir, también los prearmados que coinciden
  const tope = fijos.length ? (txt.trim() ? 4 : n) : 3;
  c.querySelectorAll('[data-acc="nv-pre"]').forEach(x => { const ok = n < tope && coincidePre(prePorId(x.dataset.id) || { nombre: '' }, txt); x.style.display = ok ? '' : 'none'; if (ok) n++; });
  alguna = n > 0;
  c.style.display = alguna ? '' : 'none';
  if (alguna) unaLinea(c);
}
// Las sugerencias van en una sola línea: si no entran, quedan dos o una, y "Ver todas" al final
function unaLinea(c) {
  const ver = c.querySelector('[data-acc="pre-todas"],[data-acc="nv-ver-salas"]');
  const vis = () => [...c.querySelectorAll('[data-acc="nv-fijo"],[data-acc="nv-pre"],[data-acc="nv-sala"]')].filter(x => x.style.display !== 'none');
  let l = vis();
  while (l.length > 1 && ver && ver.offsetTop > l[0].offsetTop) { l[l.length - 1].style.display = 'none'; l = vis(); }
}
const conSugerencias = () => borrador.tipo === 'tramite' || borrador.tipo === 'aviso';
document.addEventListener('input', ev => { if (ev.target.matches && ev.target.matches('[data-campo="titulo"]') && conSugerencias()) mostrarSugerencias(ev.target.value); });
document.addEventListener('focusin', ev => { if (ev.target.matches && ev.target.matches('[data-campo="titulo"]') && conSugerencias()) mostrarSugerencias(ev.target.value); });
// Al salir del título se van las sugerencias (si no se tocó una de ellas)
document.addEventListener('focusout', ev => {
  if (!(ev.target.matches && ev.target.matches('[data-campo="titulo"]'))) return;
  const c = capaActual && capaActual.querySelector('[data-sug]');
  if (!c || (ev.relatedTarget && c.contains(ev.relatedTarget))) return;
  setTimeout(() => { const t = capaActual && capaActual.querySelector('[data-campo="titulo"]'); const c2 = capaActual && capaActual.querySelector('[data-sug]'); if (c2 && document.activeElement !== t) c2.style.display = 'none'; }, 200);
});
// ---------- Espacios: grupos de personas anidados. Colegio > Inicial y Primaria (sus aulas) y Departamentos (las secciones del personal) ----------
// Estar en un espacio deja ver todo lo que tiene adentro. Cada uno ve de cada persona lo que su rol le habilita
const genteDepto = sec => equipoTodo().filter(x => !x.doc && x.area === sec);
const deptosConGente = () => Object.keys(SECCIONES).filter(s => genteDepto(s).length);
function hijosEsp(id) {
  if (id === 'colegio') return [...NIVELES.map(n => 'n:' + n.id), 'deptos'];
  if (id.startsWith('n:')) return GRUPOS.filter(g => g.nivel === id.slice(2)).map(g => 'g:' + g.id);
  if (id === 'deptos') return deptosConGente().map(s => 'd:' + s);
  return [];
}
const bajoEsp = id => [id, ...hijosEsp(id).flatMap(bajoEsp)];
const nombreEsp = id => (id === 'colegio' ? 'Colegio' : id === 'deptos' ? 'Departamentos' : id.startsWith('n:') ? nivelPorId(id.slice(2)).nombre : id.startsWith('g:') ? grupoPorId(id.slice(2)).nombre : secTxt(id.slice(2)));
// Los que se pueden asignar en Año escolar a alguien del personal
const ESP_ASIGNABLES = () => ['colegio', ...NIVELES.map(n => 'n:' + n.id), ...Object.keys(SECCIONES).map(s => 'd:' + s)];
// El docente está en sus aulas; el resto, donde lo puso Gestión (si nadie lo tocó: Compras en su departamento y los demás en todo el Colegio)
function espaciosDe(x) {
  const u = USUARIOS.find(y => y.id === x.id);
  if (u && u.rol === 'docente') return (u.grupos || []).map(g => 'g:' + g);
  if (u && u.rol === 'familia') return [];
  const g = S.espaciosGuardados()[x.id];
  if (g && g.length) return g;
  const a = x.area || (u && S.areaDe(u));
  return ['compras', 'recepcion', 'servicios'].includes(a) ? ['d:' + a] : ['colegio'];
}
const misEspacios = () => espaciosDe({ id: U.id, area: areaU() });
const todoMio = () => [...new Set(misEspacios().flatMap(bajoEsp))];
const gruposMios = () => todoMio().filter(x => x.startsWith('g:')).map(x => x.slice(2));
const deptosMios = () => todoMio().filter(x => x.startsWith('d:')).map(x => x.slice(2));
const docentesNivel = nid => [...new Set(GRUPOS.filter(g => g.nivel === nid).flatMap(g => docentesAula(g.id).map(d => d.n)))];
// Cuánta gente tiene un espacio: personas (docentes y personal) y alumnos
function cuentaEsp(id) {
  const ids = bajoEsp(id), gs = ids.filter(x => x.startsWith('g:')).map(x => x.slice(2));
  const per = new Set([...gs.flatMap(g => docentesAula(g).map(d => d.n)), ...ids.filter(x => x.startsWith('d:')).flatMap(x => genteDepto(x.slice(2)).map(y => y.nombre))]);
  return { per: [...per], al: gs.reduce((t, g) => t + S.alumnos(g).length, 0), fams: S.estado().familias.filter(f => f.alumnos.some(a => gs.includes(a.grupo))), gs };
}
const nPer = n => `${n} ${n === 1 ? 'persona' : 'personas'}`;
// La línea de un espacio: la misma del aula, con sus caritas y cuántos son
function lineaEsp(id) {
  if (id.startsWith('g:')) return lineaAula(id.slice(2), true);
  const c = cuentaEsp(id), txt = `${nombreEsp(id)} · ${nPer(c.per.length)}${c.al ? ` · ${c.al} alumnos` : ''}`;
  return `<button class="aula-linea" data-acc="esp-abrir" data-id="${id}" aria-label="${esc(txt)}">${c.per.slice(0, 2).map(n => avIni(n, 26, 'redondo')).join('')}${c.fams.slice(0, 2).map((x, k) => avFamilia(x, null, 26).replace('class="av-ini', k ? 'class="av-ini' : 'class="av-ini sep')).join('')}<small>${esc(txt)}</small><span class="rk-chev">${ICONO.chevron}</span></button>`;
}
// Una persona del personal o un docente: abre su legajo
const filaPersona = (n, sub) => { const yo = n === U.nombre; return `<${yo ? 'div' : 'button'} class="rk-fila"${yo ? ' style="cursor:default"' : ` data-acc="aula-docente" data-n="${esc(n)}"`}>${avIni(n, 40, 'redondo')}<span class="rk-txt"><b>${esc(yo ? n + ' (vos)' : n)}</b><small>${esc(sub)}</small></span>${yo ? '' : `<span class="rk-chev">${ICONO.chevron}</span>`}</${yo ? 'div' : 'button'}>`; };
// Las tareas de un departamento: las que le tocan a alguien de ahí
function tareasDepto(sec) {
  const ns = genteDepto(sec).map(x => x.nombre);
  return S.estado().tareas.filter(t => S.partesTarea(t).some(p => ns.includes(p.quien))).slice().sort((x, y) => (ultimoMov(y) || '').localeCompare(ultimoMov(x) || ''));
}
function filaTareaEsp(t) {
  const ps = S.partesTarea(t), es = ps.map(p => S.etapa(t, p).etapa);
  const [txt, tono] = es.every(e => e === 'listo') ? ['Listo', 'bien'] : es.some(e => e === 'revisar') ? ['Para revisar', 'info'] : ['Pendiente', 'pend'];
  return `<button class="rk-fila" data-acc="tarea" data-id="${t.id}">${fichaTipo('tramite')}<span class="rk-txt"><b>${esc(t.titulo)}</b><small>${esc(nomCorto(nombreU(t.autor)))}${txt === 'Listo' ? '' : ' · ' + plazoHtml(t)}</small></span>${chipEstado(txt, tono)}</button>`;
}
function pantallaEspacio(id) {
  const pills = id === 'colegio' ? [['todos', 'Todos'], ['personal', 'Personal'], ['aulas', 'Aulas'], ...NIVELES.map(n => ['n:' + n.id, n.nombre])] : null;
  const f = pills ? (vista.espF || 'todos') : null;
  const aulas = nid => GRUPOS.filter(g => g.nivel === nid).map(g => lineaAula(g.id, true)).join('');
  const porNiv = () => NIVELES.map(n => `<p class="seccion">${esc(n.nombre)}</p>${aulas(n.id)}`).join('');
  const deptos = () => deptosConGente().map(s => lineaEsp('d:' + s)).join('');
  let cuerpo = '';
  if (id === 'colegio') cuerpo = f === 'todos' ? `${porNiv()}<p class="seccion">Departamentos</p>${deptos()}` : f === 'personal' ? deptos() : f === 'aulas' ? porNiv() : aulas(f.slice(2));
  else if (id.startsWith('n:')) cuerpo = aulas(id.slice(2));
  else if (id === 'deptos') cuerpo = deptos();
  else if (id.startsWith('d:')) {
    const gente = genteDepto(id.slice(2));
    cuerpo = `<p class="seccion">Personas</p><div class="lista" style="gap:6px">${gente.map(x => filaPersona(x.nombre, x.cargo || secTxt(x.area))).join('')}</div>`;
  }
  // Los espacios muestran solo personas
  const c = cuentaEsp(id);
  montar(`
    <div class="dia-barra"><button class="boton-icono" data-acc="esp-volver" aria-label="Volver">${ICONO.atras}</button><span>${tab === 'legajo' ? 'LEGAJO' : 'OFICINA'}</span></div>
    <header class="cab"><div><h1>${esc(nombreEsp(id))}</h1><p class="cab-sub">${esc(nPer(c.per.length))}${c.al ? ` · ${c.al} alumnos` : ''}</p></div></header>
    ${pills ? `<div class="seg-scroll">${pills.map(([k, t]) => `<button class="pildora ${k === f ? 'sel' : ''}" data-acc="esp-filtro" data-id="${k}">${esc(t)}</button>`).join('')}</div>` : ''}
    <div class="desplaza">${cuerpo}<div style="height:4px"></div></div>`);
}
const avisosEsp = gs => { const l = gs.length ? avisosTodos().filter(a => gruposDeAlcance(a.alcance).some(g => gs.includes(g))) : [];
  return l.length ? `<p class="seccion">Avisos <b>${l.length}</b></p>${l.map(filaAviso).join('')}` : ''; };
// El buscador de Oficina: las personas de tus espacios (alumnos, docentes y personal). Cada uno abre lo que su rol le habilita
function personasBuscables() {
  const l = [], vistos = new Set();
  for (const g of gruposMios()) {
    for (const a of S.alumnos(g)) { const f = famDeAlumno(a); if (!f) continue;
      l.push({ txt: [a.nombre, apellido(f), grupoPorId(g).nombre, ...S.contactos(f).map(x => x.nombre)].join(' ').toLowerCase(), html: `<button class="rk-fila" data-acc="ae-alumno" data-f="${f.id}" data-n="${esc(a.nombre.split(' ')[0])}">${avIni(a.nombre, 40, 'redondo')}<span class="rk-txt"><b>${esc(a.nombre)}</b><small>Alumno · ${esc(grupoPorId(g).nombre)}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>` }); }
    for (const d of docentesAula(g)) if (!vistos.has(d.n)) { vistos.add(d.n); l.push({ txt: d.n.toLowerCase(), html: filaPersona(d.n, 'Docente') }); }
  }
  for (const s of deptosMios()) for (const x of genteDepto(s)) if (!vistos.has(x.nombre)) { vistos.add(x.nombre); l.push({ txt: x.nombre.toLowerCase(), html: filaPersona(x.nombre, secTxt(x.area)) }); }
  return l;
}
function filtrarPersonas() {
  const q = sinTildes(estadoBusca('ofi').q.trim());
  const p = [...raiz.querySelectorAll('[data-busca="ofi"]')].pop()?.closest('.pantalla');
  if (!p) return;
  for (const x of p.querySelectorAll('[data-sin-busca], .desplaza > :not([data-res])')) x.style.display = q ? 'none' : '';
  const r = p.querySelector('[data-res]');
  if (!r) return;
  const l = q ? personasBuscables().filter(x => sinTildes(x.txt).includes(q)) : [];
  const ts = q ? itemsTareas().filter(x => sinTildes(x.txt).includes(q)) : [];
  r.style.display = q ? '' : 'none';
  r.innerHTML = q ? (l.slice(0, 20).map(x => x.html).join('') + (ts.length ? `<p class="seccion">Tareas <b>${ts.length}</b></p>${ts.map(x => x.html).join('')}` : '') || '<p class="dia-vacio">No hay nada con eso.</p>') : '';
}
// Roles: un mismo sistema para todos. Cada rol prende o apaga funciones que existen para todos; lo define Gestión en Roles
const ROLES = [['familia', 'Familia'], ['docente', 'Docente'], ['direccion', 'Dirección'], ['secretaria', 'Secretaría'], ['administracion', 'Administración'], ['compras', 'Compras'], ['comunicacion', 'Comunicación'], ['gestion', 'Gestión']];
const CON_OFICINA = r => r !== 'familia' && r !== 'docente';
const funcionesDe = r => [['tarea', 'Crear tarea', 'check'], ['aviso', 'Mandar aviso', 'megafono'], ['mensaje', 'Mandar mensaje', 'mensaje'], ['urgente', 'Urgente', 'alerta'], ['legajo', 'Ver legajo de alumnos', 'perfil'],
  ...(r !== 'familia' ? [['espacios', 'Mandar a un espacio entero', 'grupo'], ['pagos', 'Ver cuotas y recibos', 'pagos'], ['reservar', 'Reservar salas', 'calendario']] : []),
  ...(CON_OFICINA(r) ? Object.entries(OFI_HERRAMIENTAS).map(([k, h]) => ['h:' + k, h.txt, h.ico]) : []),
  ...(r !== 'familia' ? REPORTES.map(x => ['r:' + x.k, x.txt, 'seguimiento']) : []),
  ...(r !== 'familia' ? preTodas().map(p => ['p:' + p.id, p.nombre, p.tipo === 'aviso' ? 'megafono' : 'check']) : [])];
function porDefecto(r, f) {
  if (f.startsWith('h:')) { const h = OFI_HERRAMIENTAS[f.slice(2)]; return !!h && h.roles.includes(r); }
  if (f.startsWith('r:')) { const x = REPORTES.find(y => y.k === f.slice(2)); return !!x && x.roles.includes(r); }
  if (f.startsWith('p:')) return f === 'p:boletin' ? r === 'direccion' : r !== 'familia';
  return { tarea: r !== 'familia', aviso: true, mensaje: true, espacios: CON_OFICINA(r), urgente: r !== 'familia', legajo: r === 'docente' || r === 'direccion' || r === 'secretaria', pagos: r === 'administracion', reservar: r !== 'familia' }[f] || false;
}
const rolDe = u => (u.rol === 'familia' ? 'familia' : S.areaDe(u));
const valorRol = (r, f) => { if (r === 'gestion' && f === 'h:roles') return true; const v = (S.roles()[r] || {})[f]; return v === undefined ? porDefecto(r, f) : v; };
const puede = f => !!U && valorRol(rolDe(U), f);
function pantallaRoles() {
  const r = vista.rolSel || 'familia';
  const fila = ([f, txt, ico]) => { const on = valorRol(r, f), fijo = r === 'gestion' && f === 'h:roles';
    return `<button class="interruptor-fila" style="margin-bottom:8px" role="switch" aria-checked="${on}" data-acc="rol-fn" data-r="${r}" data-f="${f}" data-sin-sonido${fijo ? ' disabled' : ''}>${(ICONO[ico] || ICONO.check).replace('<svg', '<svg width="20" height="20"')} ${esc(txt)}<span class="interruptor"><i></i></span></button>`; };
  const fs = funcionesDe(r);
  montar(`
    <header class="cab"><div><p class="etiqueta">GESTIÓN</p><h1>Roles</h1><p class="cab-sub">Lo mismo para todos; cada rol prende o apaga</p></div></header>
    <div class="seg-scroll">${ROLES.map(([k, t]) => `<button class="pildora ${k === r ? 'sel' : ''}" data-acc="rol-sel" data-id="${k}">${t}</button>`).join('')}</div>
    <div class="desplaza">
      <p class="seccion">Funciones</p>
      ${fs.filter(x => !x[0].startsWith('h:') && !x[0].startsWith('r:') && !x[0].startsWith('p:')).map(fila).join('')}
      ${fs.some(x => x[0].startsWith('r:')) ? `<p class="seccion">Reportes</p>${fs.filter(x => x[0].startsWith('r:')).map(fila).join('')}` : ''}
      ${[['tramite', 'Tareas prearmadas'], ['aviso', 'Avisos prearmados']].map(([t, tit]) => { const l = fs.filter(x => x[0].startsWith('p:') && ((prePorId(x[0].slice(2)) || {}).tipo === 'aviso') === (t === 'aviso'));
        return l.length ? `<p class="seccion">${tit}</p>${l.map(fila).join('')}` : ''; }).join('')}
      ${fs.some(x => x[0].startsWith('h:')) ? `<p class="seccion">Gestión</p>${fs.filter(x => x[0].startsWith('h:')).map(fila).join('')}` : ''}
      ${SEC_RECIBEN.includes(r) ? `<p class="seccion">Recibe</p>${RUTEO_TIPOS.map(t => { const on = rut(t.k).includes(r);
        return `<button class="interruptor-fila" style="margin-bottom:8px" role="switch" aria-checked="${on}" data-acc="rol-rut" data-r="${r}" data-k="${t.k}" data-sin-sonido>${ICONO.mensaje.replace('<svg', '<svg width="20" height="20"')} ${esc(t.txt)}<span class="interruptor"><i></i></span></button>`; }).join('')}` : ''}
      <div style="height:4px"></div>
    </div>`);
}
// ---------- Reportes: un solo módulo para todos. No pide datos nuevos: cuenta lo que ya pasa por la app ----------
// Cada reporte es una función que se prende por rol en Gestión > Roles, y muestra solo lo de tus espacios.
const REPORTES = [
  { k: 'personal', txt: 'Ausencias del personal', corto: 'personal', roles: ['direccion', 'secretaria', 'administracion'] },
  { k: 'alumnos', txt: 'Inasistencias de alumnos', corto: 'alumnos', roles: ['direccion', 'secretaria'] },
  { k: 'cuotas', txt: 'Cuotas', corto: 'cuotas', roles: ['administracion'] },
  { k: 'tareas', txt: 'Tareas', corto: 'tareas', roles: ['direccion'] }
];
const misReportes = () => (U && U.rol !== 'familia' ? REPORTES.filter(x => puede('r:' + x.k)) : []);
// Salas: cada una con su calendario (las mismas que se eligen al reservar)
function lineaSalas() {
  const l = S.salas().map(x => x.nombre), txt = `Salas · ${l.length > 3 ? l.slice(0, 2).join(', ') + ` y ${l.length - 2} más` : unirY(l)}`;
  return `<button class="aula-linea" data-acc="salas-abrir" aria-label="${esc(txt)}">${ficha('T', 26, ICONO.calendario)}<small>${esc(txt)}</small><span class="rk-chev">${ICONO.chevron}</span></button>`;
}
function hoySala(id) {
  const h = S.reservasDe(id).filter(r => r.dia === hoyIso());
  return h.length ? 'Hoy ocupada ' + unirY(h.map(r => `de ${r.desde} a ${r.hasta}`)) : 'Hoy libre';
}
function pantallaSalas() {
  montar(`
    <div class="dia-barra"><button class="boton-icono" data-acc="salas-cerrar" aria-label="Volver">${ICONO.atras}</button><span>OFICINA</span></div>
    <header class="cab"><div><h1>Salas</h1><p class="cab-sub">Tocá una para ver su calendario</p></div></header>
    <div class="desplaza">
      ${S.salas().map(x => `<button class="rk-fila" data-acc="sala-ver" data-id="${x.id}">${ficha('T', 40, ICONO.calendario)}<span class="rk-txt"><b>${esc(x.nombre)}</b><small>${esc(hoySala(x.id))}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`).join('')}
      <div style="height:4px"></div>
    </div>`);
}
function lineaReportes() {
  const txt = `Reportes · ${unirY(misReportes().map(x => x.corto))}`;
  return `<button class="aula-linea" data-acc="rep-abrir" aria-label="${esc(txt)}">${ficha('T', 26, ICONO.seguimiento)}<small>${esc(txt)}</small><span class="rk-chev">${ICONO.chevron}</span></button>`;
}
// El período: esta semana o la pasada (de lunes a domingo), este mes o el pasado
const PERIODOS = [['sem', 'Esta semana'], ['semAnt', 'Semana pasada'], ['mes', 'Este mes'], ['mesAnt', 'Mes pasado']];
// También cualquier mes del año escolar (desde marzo) o la semana de un día que elijas
function mesesRep() {
  const h = new Date(), y = h.getMonth() < 2 ? h.getFullYear() - 1 : h.getFullYear(), l = [];
  for (let d = new Date(y, 2, 1, 12); d <= h; d.setMonth(d.getMonth() + 1)) l.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  return l.reverse();
}
function semanasRep() {
  const h = new Date(); h.setHours(12, 0, 0, 0);
  const y = h.getMonth() < 2 ? h.getFullYear() - 1 : h.getFullYear(), d = new Date(y, 2, 1, 12), l = [];
  d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  for (; d <= h; d.setDate(d.getDate() + 7)) l.push(isoDia(d));
  return l.reverse();
}
function periodoRep() {
  const k = vista.repP || 'mes', h = new Date(); h.setHours(12, 0, 0, 0);
  let ini, fin;
  if (k.startsWith('d:')) { const d = new Date(k.slice(2) + 'T12:00:00'); ini = new Date(d); ini.setDate(d.getDate() - (d.getDay() + 6) % 7); fin = new Date(ini); fin.setDate(ini.getDate() + 6); }
  else if (k.startsWith('m:')) { const [y, m] = k.slice(2).split('-').map(Number); ini = new Date(y, m - 1, 1, 12); fin = new Date(y, m, 0, 12); }
  else if (k.startsWith('sem')) { ini = new Date(h); ini.setDate(h.getDate() - (h.getDay() + 6) % 7 - (k === 'semAnt' ? 7 : 0)); fin = new Date(ini); fin.setDate(ini.getDate() + 6); }
  else { const m = h.getMonth() - (k === 'mesAnt' ? 1 : 0); ini = new Date(h.getFullYear(), m, 1, 12); fin = new Date(h.getFullYear(), m + 1, 0, 12); }
  const dm = d => d.toLocaleDateString(LOC, { day: 'numeric', month: 'long' });
  const esMes = k.startsWith('mes') || k.startsWith('m:');
  const txt = esMes ? cap(ini.toLocaleDateString(LOC, { month: 'long', year: 'numeric' })) : ini.getMonth() === fin.getMonth() ? `Del ${ini.getDate()} al ${dm(fin)}` : `Del ${dm(ini)} al ${dm(fin)}`;
  return { k, ini: isoDia(ini), fin: isoDia(fin), txt };
}
// Lo de tus espacios: Colegio ve todo; el resto, su gente y sus grupos
const veTodoRep = () => todoMio().includes('colegio');
function personaEnMisEsp(id) {
  if (veTodoRep()) return true;
  const x = equipoTodo().find(y => y.id === id);
  if (!x) return false;
  if (x.doc) return ((USUARIOS.find(y => y.id === id) || {}).grupos || []).some(g => gruposMios().includes(g));
  return deptosMios().includes(x.area);
}
const cruzaPeriodo = (r, P) => r.dia <= P.fin && (r.hasta || r.dia) >= P.ini;
const fFila = iso => (iso ? iso.split('-').reverse().join('/') : '');
const cargoDe = id => (equipoTodo().find(y => y.id === id) || {}).cargo || '';
function filaAusRep(r) {
  const titulo = r.familia ? r.alumno : r.autor;
  const de = r.familia ? [...new Set((r.alumnos || []).map(x => grupoPorId(x.grupo).nombre))].join(', ') : cargoDe(r.autorId);
  return `<button class="rk-fila" data-acc="retiro" data-id="${r.id}">${fichaTipo('ausencia')}<span class="rk-txt"><b>${esc(titulo)}</b><small>${esc([rangoAus(r), de, r.texto ? primeraLinea(r.texto) : ''].filter(Boolean).join(' · '))}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`;
}
// Cada reporte: su total y tres cubitos con número; tocar un cubito abre la lista
function datosReporte(k, P) {
  if (k === 'personal' || k === 'alumnos') {
    const l = S.ausencias().filter(r => (k === 'personal' ? !r.familia && personaEnMisEsp(r.autorId) : r.familia && (r.alumnos || []).some(a => gruposMios().includes(a.grupo))) && cruzaPeriodo(r, P));
    const grs = r => [...new Set((r.alumnos || []).map(a => grupoPorId(a.grupo).nombre))].join(', ');
    const xls = r => (r.familia ? [`${r.alumno} ${apellido(S.familia(r.familia))}`, grs(r)] : [r.autor, cargoDe(r.autorId)]).concat([fFila(r.dia), fFila(r.hasta || r.dia), r.texto || '']);
    return { total: l.length, cols: ['Motivo', k === 'personal' ? 'Persona' : 'Alumno', k === 'personal' ? 'Cargo' : 'Grupo', 'Desde', 'Hasta', 'Detalle'], cajas: motivosAus().map(([v, t], i) => { const x = l.filter(r => motivoAus(r) === v); return { t, tono: ['c-conf', 'c-urg', 'c-leer'][i], items: x, filas: x.map(filaAusRep), xls: x.map(xls), pdf: x.map(r => r.familia ? `${r.alumno} ${apellido(S.familia(r.familia))} · ${[...new Set((r.alumnos || []).map(a => grupoPorId(a.grupo).nombre))].join(', ')} · ${rangoAus(r)}` : `${r.autor} · ${cargoDe(r.autorId)} · ${rangoAus(r)}`) }; }) };
  }
  if (k === 'cuotas') {
    const fams = S.estado().familias.filter(f => veTodoRep() || f.alumnos.some(a => gruposMios().includes(a.grupo))), ids = new Set(fams.map(f => f.id));
    const ps = S.estado().pagos.filter(p => ids.has(p.familia));
    const nomF = p => (S.familia(p.familia) || {}).nombre || '';
    const filaP = p => `<button class="pago-fila" data-acc="${p.estado === 'pagado' ? 'ver-recibo' : 'registrar'}" data-id="${p.id}">${fichaTipo('aviso', 38)}<div><b>${esc(nomF(p))}</b><small>Cuota de ${esc(fMesCorto(p.mes).toLowerCase())}${p.estado === 'pagado' ? ' · ' + esc(p.medio) : ''}</small></div><span class="monto">${pesos(p.monto)}</span></button>`;
    const pag = ps.filter(p => p.estado === 'pagado' && p.pagadoEl >= P.ini && p.pagadoEl <= P.fin);
    const sin = ps.filter(p => p.estado !== 'pagado' && p.mes + '-10' <= P.fin);
    const avs = S.estado().avisos.filter(a => (a.cobro || a.recibo) && (a.alcance.familias || []).some(f => ids.has(f)) && isoDia(new Date(a.fecha)) >= P.ini && isoDia(new Date(a.fecha)) <= P.fin);
    const xlsP = p => [nomF(p), cap(fMesCorto(p.mes)), p.monto, p.estado === 'pagado' ? fFila(p.pagadoEl) : '', p.estado === 'pagado' ? p.medio || '' : ''];
    return { total: null, cols: ['Estado', 'Familia', 'Cuota', 'Monto', 'Pagada el', 'Detalle'], cajas: [
      { t: 'Pagadas', tono: 'c-conf', items: pag, filas: pag.map(filaP), xls: pag.map(xlsP), pdf: pag.map(p => `${nomF(p)} · ${fMesCorto(p.mes)} · ${pesos(p.monto)}`) },
      { t: 'Sin pagar', tono: 'c-urg', items: sin, filas: sin.map(filaP), xls: sin.map(xlsP), pdf: sin.map(p => `${nomF(p)} · ${fMesCorto(p.mes)} · ${pesos(p.monto)}`) },
      { t: 'Avisos', tono: 'c-leer', items: avs, xls: avs.map(a => [(a.alcance.familias || []).filter(f => ids.has(f)).map(f => (S.familia(f) || {}).nombre || '').join(', '), '', '', fFila(isoDia(new Date(a.fecha))), a.titulo]), filas: avs.map(a => `<button class="rk-fila" data-acc="aviso" data-id="${a.id}">${fichaTipo('aviso')}<span class="rk-txt"><b>${esc(a.titulo)}</b><small>${esc(fDiaCorto(isoDia(new Date(a.fecha))))}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`), pdf: avs.map(a => a.titulo) }] };
  }
  // Tareas con fecha límite en el período: listas, pendientes y vencidas
  const ts = S.estado().tareas.filter(t => t.vence && t.vence >= P.ini && t.vence <= P.fin && (veTodoRep() || t.autor === U.id || S.partesTarea(t).some(p => { const x = equipoTodo().find(y => y.nombre === p.quien); return x && personaEnMisEsp(x.id); })));
  const listo = t => S.partesTarea(t).every(p => S.etapa(t, p).etapa === 'listo');
  const g = [ts.filter(t => !listo(t) && t.vence >= hoyIso()), ts.filter(t => !listo(t) && t.vence < hoyIso()), ts.filter(listo)];
  return { total: ts.length, cols: ['Estado', 'Tarea', 'Pidió', 'Fecha límite'], cajas: [['Pendientes', 'c-leer'], ['Vencidas', 'c-urg'], ['Listas', 'c-conf']].map(([t, tono], i) => ({ t, tono, items: g[i], filas: g[i].map(filaTareaEsp), xls: g[i].map(x => [x.titulo, nombreU(x.autor).split(' · ')[0], fFila(x.vence)]), pdf: g[i].map(x => `${x.titulo} · ${fDiaCorto(x.vence)}`) })) };
}
// Otro mes u otra semana: la misma píldora, que abre la lista del teléfono
const semCorta = iso => { const a = deIso(iso), b = new Date(a); b.setDate(a.getDate() + 6); const m = d => d.toLocaleDateString(LOC, { month: 'short' }).replace('.', '').toLowerCase(); return a.getMonth() === b.getMonth() ? `${a.getDate()} al ${b.getDate()} ${m(b)}` : `${a.getDate()} ${m(a)} al ${b.getDate()} ${m(b)}`; };
function pildoraElige(k, txt, ops, P) {
  const pre = k === 'mes' ? 'm:' : 'd:', sel = P.k.startsWith(pre) ? P.k.slice(2) : '', elegido = ops.find(o => o[0] === sel);
  return `<label class="pildora elige ${elegido ? 'sel' : ''}">${esc(elegido ? elegido[1] : txt)}<select data-rep="${k}" aria-label="${txt}">${elegido ? '' : `<option value="" selected>${txt}</option>`}${ops.map(([v, t]) => `<option value="${v}" ${v === sel ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
}
// Cada reporte se baja solo, en PDF o en Excel, con los botones de abajo; y si ves más de uno, también todos juntos
const botonesRep = id => `<div class="centro-chico" style="gap:24px"><button class="ver-todos" data-acc="rep-pdf" data-id="${id}">Bajar en PDF</button><button class="ver-todos" data-acc="rep-xls" data-id="${id}">Bajar en Excel</button></div>`;
// Reportes con el mismo lenguaje que la Bandeja: cada reporte es una fila; al tocarla se abre su ficha
const FICHA_REP = { personal: (t = 40) => ficha('P', t, ICONO.perfil), alumnos: (t = 40) => ficha('P', t, ICONO.aula), cuotas: (t = 40) => ficha('P', t, ICONO.pagos), tareas: (t = 40) => fichaTipo('tramite', t) };
const totRep = d => (d.total === null ? d.cajas[0].items.length + d.cajas[1].items.length : d.total);
const cuentaRep = (n, t) => { t = t.toLowerCase(); if (t === 'sin pagar') return `${n} sin pagar`; return `${n} ${n === 1 ? t.replace(/s$/, '') : t.endsWith('s') ? t : t + 's'}`; };
const pildorasRep = P => `<div class="seg-scroll">${PERIODOS.map(([k, t]) => `<button class="pildora ${P.k === k ? 'sel' : ''}" data-acc="rep-per" data-id="${k}">${t}</button>`).join('')}${pildoraElige('mes', 'Otro mes', mesesRep().map(m => [m, cap(fMesCorto(m))]), P)}${pildoraElige('sem', 'Otra semana', semanasRep().map(d => [d, semCorta(d)]), P)}</div>`;
// Al tocar un reporte se abre su ficha, como la de una tarea: arriba el desglose, abajo la lista de lo que cuenta
const filtroRep = {};
function abrirReporte(k) {
  const x = misReportes().find(y => y.k === k);
  if (!x) return;
  const P = periodoRep(), d = datosReporte(k, P);
  const f = d.cajas.some(c => c.t === filtroRep[k]) ? filtroRep[k] : (d.cajas.find(c => c.items.length) || d.cajas[0]).t;
  const c = d.cajas.find(y => y.t === f);
  const html = `<div class="det" data-hoja-rep="${k}">
    <div class="det-tag">${FICHA_REP[k](44)}<span class="rk-etiqueta">REPORTE</span></div>
    <h2>${esc(x.txt)}</h2>
    <div class="det-filas"><div class="det-dato"><i>${ICONO.calendario}</i>${esc(P.txt)}</div><div class="det-dato"><i>${ICONO.seguimiento}</i>${esc(d.cajas.map(y => cuentaRep(y.items.length, y.t)).join(' · '))}</div></div>
    <div class="pend-resumen">${d.cajas.map(y => `<button class="pend-caja ${y.t === f ? 'sel' : y.tono}" data-acc="rep-filtro" data-id="${k}" data-f="${esc(y.t)}" aria-pressed="${y.t === f}"><span>${esc(y.t)}</span><b>${y.items.length}</b></button>`).join('')}</div>
    ${c.items.length ? `<div class="lista" style="gap:6px">${c.filas.join('')}</div>` : `<p class="dia-vacio">No hay nada en este período</p>`}
    ${botonesRep(k)}
  </div>`;
  const abierta = capaActual && capaActual.querySelector(`[data-hoja-rep="${k}"]`);
  if (abierta) { const m = capaActual.querySelector('.modal'), y = m.scrollTop; m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = y; }
  else abrirHoja(html);
}
function pantallaReportes() {
  const P = periodoRep(), mios = misReportes();
  const filas = mios.map(x => { const d = datosReporte(x.k, P); return `<button class="rk-fila" data-acc="rep-ver" data-id="${x.k}">${FICHA_REP[x.k]()}<span class="rk-txt"><b>${esc(x.txt)}</b><small>${esc(d.cajas.map(c => cuentaRep(c.items.length, c.t)).join(' · '))}</small></span><span class="rk-puntos">${totRep(d)}</span></button>`; }).join('');
  montar(`
    <div class="dia-barra"><button class="boton-icono" data-acc="rep-volver" aria-label="Volver">${ICONO.atras}</button><span>${tab === 'aula' ? 'MI AULA' : 'OFICINA'}</span></div>
    <header class="cab"><div><p class="etiqueta">${esc(P.txt.toUpperCase())}</p><h1>Reportes</h1><p class="cab-sub">Tocá uno para ver el detalle</p></div></header>
    ${pildorasRep(P)}
    <div class="desplaza">
      <div class="lista" style="gap:6px">${filas}</div>
      ${mios.length > 1 ? `<div class="dos-botones"><button class="boton boton-secundario" data-acc="rep-pdf">${ICONO.documento} Todo en PDF</button><button class="boton boton-secundario" data-acc="rep-xls">${ICONO.documento} Todo en Excel</button></div>` : ''}
      <div style="height:4px"></div>
    </div>`);
}
const repsDe = k => misReportes().filter(x => !k || x.k === k);
const nomArchRep = (P, k) => `${k ? repsDe(k)[0].txt : 'Reportes'} · ${P.txt}`;
function exportarReportes(k) {
  const P = periodoRep(), lineas = [P.txt, ''];
  for (const x of repsDe(k)) {
    const d = datosReporte(x.k, P);
    lineas.push(d.total === null ? x.txt : `${x.txt}: ${d.total}`);
    for (const c of d.cajas) { lineas.push(`   ${c.t}: ${c.items.length}`); c.pdf.forEach(t => lineas.push(`      ${t}`)); }
    lineas.push('');
  }
  const nombre = `${nomArchRep(P, k)}.pdf`, url = pdfSimple(k ? repsDe(k)[0].txt : 'Reportes', lineas, `${INSTITUCION.nombre} · ${U.nombre}`);
  guardarArchivo(nombre, Uint8Array.from(atob(url.split(',')[1]), ch => ch.charCodeAt(0)), () => abrirAdjunto(regAdj({ tipo: 'pdf', nombre, url })));
}
// En Excel: una hoja de resumen y una hoja por reporte, con una fila por persona, cuota o tarea
function exportarReportesXls(k) {
  const P = periodoRep(), resumen = [['Reporte', 'Categoría', 'Cantidad']], hojas = [];
  for (const x of repsDe(k)) {
    const d = datosReporte(x.k, P);
    d.cajas.forEach(c => resumen.push([x.txt, c.t, c.items.length]));
    hojas.push({ nombre: x.txt, filas: [d.cols, ...d.cajas.flatMap(c => c.xls.map(f => [c.t, ...f]))] });
  }
  const nombre = `${nomArchRep(P, k)}.xlsx`;
  const datos = xlsx([{ nombre: 'Resumen', filas: [[`${k ? repsDe(k)[0].txt : 'Reportes'} · ${P.txt}`], [`${INSTITUCION.nombre} · ${U.nombre}`], [], ...resumen] }, ...hojas]);
  guardarArchivo(nombre, datos, () => {
    const url = URL.createObjectURL(new Blob([datos], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a'); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  });
}
// Guardar un archivo: en la maqueta, con el permiso de descarga de la página; si no está, como se hacía antes
let DESCARGAS = null;
try { if (window.claude && window.claude.use) window.claude.use('downloads').then(d => { DESCARGAS = d; }, () => {}); } catch (e) { /* sin permiso */ }
function guardarArchivo(nombre, datos, siNo) {
  if (!DESCARGAS) { siNo(); return; }
  DESCARGAS.save({ filename: nombre, data: datos }).catch(e => { if (e && e.code === 'declined') return; if (e && e.code === 'rate_limited') { toast('Esperá un momento y probá de nuevo'); return; } siNo(); });
}
// Compras: los pedidos del equipo, con su estado. Quien es de Compras aprueba desde acá o desde la Bandeja
const comprasT = () => S.estado().tareas.filter(esCompraT).slice().sort((x, y) => (ultimoMov(y) || '').localeCompare(ultimoMov(x) || ''));
const comprasPend = () => comprasT().filter(t => S.partesTarea(t).some(p => S.etapa(t, p).etapa !== 'listo'));
function pantallaCompras() {
  const ts = comprasT();
  montar(`<header class="cab"><div><p class="etiqueta">HERRAMIENTAS</p><h1>Compras</h1><p class="cab-sub">Se piden con 10 días hábiles o más</p></div></header>
    <div class="desplaza">${ts.length ? `<div class="lista" style="gap:6px">${ts.map(t => {
      const p = S.partesTarea(t)[0], e = p ? S.etapa(t, p) : { etapa: 'hacer' }, est = estadoCompraT(t, e);
      return `<button class="rk-fila" data-acc="parte" data-id="${p ? idParte(t, p) : ''}">${fichaTipo('tramite')}<span class="rk-txt"><b>${esc(t.titulo)}</b><small>${esc(nomCorto(nombreU(t.autor)))}${e.etapa === 'listo' ? '' : ' · ' + plazoHtml(t)}</small></span>${chipEstado(est, e.etapa === 'listo' ? 'bien' : e.etapa === 'revisar' ? 'info' : 'pend')}</button>`;
    }).join('')}</div>` : '<p class="dia-vacio">No hay pedidos de compra. Se piden desde + Nueva tarea.</p>'}<div style="height:4px"></div></div>`);
}
function pantallaOficina() {
  if (vista.ofi && OFI_HERRAMIENTAS[vista.ofi] && puede('h:' + vista.ofi)) {
    OFI_HERRAMIENTAS[vista.ofi].ir();
    const p = raiz.querySelector('.pantalla:not(.saliendo)');
    if (p && !p.querySelector('.dia-barra')) p.insertAdjacentHTML('afterbegin', `<div class="dia-barra"><button class="boton-icono" data-acc="ofi-volver" aria-label="Volver">${ICONO.atras}</button><span>OFICINA</span></div>`);
    return;
  }
  if (vista.rep && misReportes().length) return pantallaReportes();
  if (vista.salaOfi && S.sala(vista.sala)) return pantallaAgenda();
  if (vista.salasLista) return pantallaSalas();
  // Un aula abierta desde un espacio, o el espacio mismo (se vuelve de a uno)
  if (vista.aulaSub && vista.aulaSub.t === 'alumnos') return pantallaAlumnosAula(vista.aulaSub.g);
  const pila = vista.espPila || [];
  if (pila.length) return pantallaEspacio(pila[pila.length - 1]);
  const hs = Object.entries(OFI_HERRAMIENTAS).filter(([k]) => puede('h:' + k));
  montar(`
    <header class="cab"><div><p class="etiqueta">${esc(U.cargo.toUpperCase())}</p><h1>Oficina</h1><p class="cab-sub">${esc(INSTITUCION.nombre)} · ${S.estado().familias.length} familias</p></div></header>
    <div class="busca"><label class="campo"><input data-busca="ofi" type="search" placeholder="Buscar una persona o tarea" aria-label="Buscar una persona o tarea" value="${esc(estadoBusca('ofi').q)}"></label></div>
    ${sinBusca(cubitosTareas())}
    ${misEspacios().map(id => sinBusca(lineaEsp(id))).join('')}
    ${misReportes().length ? sinBusca(lineaReportes()) : ''}
    <div class="desplaza">
      <div class="lista" style="gap:6px;display:none" data-res></div>
      ${seccionTareas('hacer')}
      ${hs.length ? `<p class="seccion">Gestión</p>
      ${hs.map(([id, h]) => `<button class="rk-fila" data-acc="ofi-ir" data-id="${id}">${ficha('T', 40, ICONO[h.ico])}<span class="rk-txt"><b>${h.txt}</b><small>${h.sub}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`).join('')}` : ''}
      <div style="height:4px"></div>
    </div>
    ${puede('tarea') ? `<button class="boton-publicar ancho" data-acc="nueva-tarea" data-sin-busca>${ICONO.mas} Nueva tarea</button>` : ''}`);
  filtrarPersonas();
}
// Dirección y Administración: los cursos y el legajo de cada alumno (cada uno ve su parte)
function pantallaAlumnosOfi() {
  if (vista.aeG && grupoPorId(vista.aeG)) {
    const g = vista.aeG, al = S.alumnos(g);
    return montar(`
    <div class="dia-barra"><button class="boton-icono" data-acc="ae-volver" aria-label="Volver">${ICONO.atras}</button><span>ALUMNOS</span></div>
    <header class="cab"><div><h1>${esc(grupoPorId(g).nombre)}</h1><p class="cab-sub">${esc(grupoPorId(g).docente)} · ${al.length} alumnos</p></div></header>
    <div class="desplaza">
      ${al.map(a => { const f = famDeAlumno(a); return `<button class="rk-fila" data-acc="ae-alumno" data-f="${f.id}" data-n="${esc(a.nombre.split(' ')[0])}">${avIni(a.nombre, 40, 'redondo')}<span class="rk-txt"><b>${esc(a.nombre)}</b><small>${esc(primerContacto(f))}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`; }).join('') || '<p class="dia-vacio">Todavía no hay alumnos en este curso.</p>'}
      ${seccionEntregas('grupo', g, 'Entregas del grupo')}
      <div style="height:4px"></div>
    </div>`);
  }
  montar(`
    <header class="cab"><div><p class="etiqueta">OFICINA</p><h1>Alumnos</h1><p class="cab-sub">El legajo de cada alumno</p></div></header>
    <div class="desplaza">
      ${porNivel(g => `<button class="rk-fila" data-acc="ae-grupo" data-g="${g.id}">${ficha('T', 40, ICONO.aula)}<span class="rk-txt"><b>${esc(g.nombre)}</b><small>${esc(g.docente)} · ${S.alumnos(g.id).length} alumnos</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`)}
      <div style="height:4px"></div>
    </div>`);
}
// ---------- Gestión: las personas y su sección, y a qué sección llega cada tipo de pedido ----------
const SEC_RECIBEN = ['direccion', 'secretaria', 'comunicacion', 'administracion'];
const SEC_TODAS = [...SEC_RECIBEN, 'gestion', 'recepcion', 'servicios'];
const ORDEN_SEC = [...SEC_TODAS, 'docente'];
const equipoTodo = () => [
  ...USUARIOS.filter(u => u.rol !== 'familia').map(u => ({ id: u.id, nombre: u.nombre, area: S.areaDe(u), doc: u.rol === 'docente', cargo: u.cargo })),
  ...S.personas().map(x => ({ id: x.id, nombre: x.nombre, area: x.area, cargo: x.cargo, extra: true }))
].sort((a, b) => ORDEN_SEC.indexOf(a.area) - ORDEN_SEC.indexOf(b.area) || a.nombre.localeCompare(b.nombre));
const gentes = sec => equipoTodo().filter(x => x.area === sec).map(x => x.nombre).join(', ') || 'Nadie todavía';
function recibeTxt(sec) {
  if (sec === 'direccion') return 'Aprueba y sigue todo';
  if (sec === 'gestion') return 'Perfiles y quién recibe';
  const ts = RUTEO_TIPOS.filter(t => rut(t.k).includes(sec)).map(t => t.txt.toLowerCase());
  return ts.length ? 'Recibe ' + (ts.length > 2 ? `${ts.slice(0, 2).join(', ')} y ${ts.length - 2} más` : unirY(ts)) : 'No recibe pedidos';
}
const elegido = `<span class="rk-estado bien">${ICONO.check}Elegido</span>`;
function pantallaRuteo() {
  montar(`
    <header class="cab"><div><p class="etiqueta">GESTIÓN</p><h1>Quién recibe</h1><p class="cab-sub">Nadie elige a quién va: el tipo ya lo sabe</p></div></header>
    <div class="desplaza">
      ${RUTEO_TIPOS.map(t => `<button class="rk-fila" data-acc="rut-abrir" data-id="${t.k}">${ficha('T', 40, ICONO.mensaje)}<span class="rk-txt"><b>${esc(t.txt)}</b><small>${esc(unirY(rut(t.k).map(secTxt)))}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`).join('')}
      <div style="height:4px"></div>
    </div>`);
}
function hojaGestion(attr, html) {
  const abierta = capaActual && capaActual.querySelector(`[${attr}]`);
  if (abierta) capaActual.querySelector('.modal').innerHTML = '<div class="hoja-asa"></div>' + html;
  else abrirHoja(html, { alCerrar: () => refrescar() });
}
function abrirRuteo(k) {
  const t = RUTEO_TIPOS.find(x => x.k === k), sel = rut(k);
  hojaGestion('data-hoja-rut', `<div class="form pub-form" data-hoja-rut="${k}">
    <div class="barra-arriba"><h2 style="margin:0;font-size:22px;font-weight:900">${esc(t.txt)}</h2><small class="cab-sub" style="margin-top:-8px">Le llega a estas secciones</small></div>
    <div class="lista" style="gap:6px">${SEC_RECIBEN.map(x => `<button class="rk-fila" data-acc="rut-sec" data-k="${k}" data-v="${x}">${ficha('T', 40, ICONO.edificio)}<span class="rk-txt"><b>${secTxt(x)}</b><small>${esc(gentes(x))}</small></span>${sel.includes(x) ? elegido : ''}</button>`).join('')}</div>
    <div class="barra-abajo"><button class="boton boton-primario" data-acc="hoja-listo">${ICONO.check} Listo</button></div>
  </div>`);
}
function pantallaPerfiles() {
  const l = equipoTodo();
  const fila = x => {
    const quieto = x.doc || x.id === U.id;
    const txt = `${avIni(x.nombre, 40, 'redondo')}<span class="rk-txt"><b>${esc(x.nombre)}</b><small>${esc(x.doc ? x.cargo : secTxt(x.area))}</small></span>`;
    return quieto ? `<div class="rk-fila" style="cursor:default">${txt}</div>` : `<button class="rk-fila" data-acc="per-abrir" data-id="${x.id}">${txt}<span class="rk-chev">${ICONO.chevron}</span></button>`;
  };
  montar(`
    <header class="cab"><div><p class="etiqueta">GESTIÓN</p><h1>Perfiles</h1><p class="cab-sub">${l.length} personas</p></div></header>
    <div class="desplaza">
      ${l.map(fila).join('')}
      <button class="boton boton-secundario" data-acc="per-nuevo">${ICONO.mas} Agregar persona</button>
      <div style="height:4px"></div>
    </div>`);
}
function abrirPerfil(id) {
  const x = equipoTodo().find(y => y.id === id);
  if (!x) return;
  hojaGestion('data-hoja-per', `<div class="form pub-form" data-hoja-per="${id}">
    <div class="barra-arriba"><h2 style="margin:0;font-size:22px;font-weight:900">${esc(x.nombre)}</h2><small class="cab-sub" style="margin-top:-8px">Su sección</small></div>
    <div class="lista" style="gap:6px">${SEC_TODAS.map(sec => `<button class="rk-fila" data-acc="per-sec" data-id="${id}" data-v="${sec}">${ficha('T', 40, ICONO.edificio)}<span class="rk-txt"><b>${secTxt(sec)}</b><small>${esc(recibeTxt(sec))}</small></span>${x.area === sec ? elegido : ''}</button>`).join('')}</div>
    <p class="seccion">Espacios</p>
    <div class="lista" style="gap:6px">${ESP_ASIGNABLES().map(e => `<button class="rk-fila" data-acc="per-esp" data-id="${id}" data-v="${e}">${ficha('T', 40, e === 'colegio' ? ICONO.edificio : ICONO.grupo)}<span class="rk-txt"><b>${esc(nombreEsp(e))}</b><small>${esc(e === 'colegio' ? 'Ve todo el colegio' : e.startsWith('n:') ? 'Ve las aulas del nivel' : 'Ve a su gente y sus tareas')}</small></span>${espaciosDe(x).includes(e) ? elegido : ''}</button>`).join('')}</div>
    ${x.extra ? `<div class="centro-chico"><button class="ver-todos" data-acc="per-quitar" data-id="${id}">Quitar a ${esc(x.nombre.split(' ')[0])}</button></div>` : ''}
    <div class="barra-abajo"><button class="boton boton-primario" data-acc="hoja-listo">${ICONO.check} Listo</button></div>
  </div>`);
}
const bp = { nombre: '', area: 'secretaria' };
// Una sala: el nombre, de qué hora a qué hora se reserva, en bloques de cuántos minutos y su horario fijo.
// Quitarla se lleva también sus reservas
const bs = { id: null, nombre: '', quitar: false, abre: '08:00', cierra: '18:00', bloque: 30, fijos: [], fijoEd: null };
const DIAS_SEM = [[1, 'Lunes'], [2, 'Martes'], [3, 'Miércoles'], [4, 'Jueves'], [5, 'Viernes']];
const BLOQUES = [[15, '15 min'], [30, '30 min'], [60, '1 hora']];
const nomDiaSem = n => (DIAS_SEM.find(([k]) => k === n) || [0, ''])[1];
function abrirSala() {
  const x = bs.id ? S.sala(bs.id) : null, n = x ? S.reservasDe(x.id).filter(r => r.dia >= hoyIso() && !r.fijo).length : 0;
  const f = bs.fijoEd !== null ? bs.fijos[bs.fijoEd] : null;
  const cuerpo = f ? `<div class="campo"><span>Horario fijo</span><div class="opciones">${DIAS_SEM.map(([k, nom]) => `<button class="opcion ${f.dia === k ? 'sel' : ''}" data-acc="sf-dia" data-v="${k}" aria-pressed="${f.dia === k}">${nom}</button>`).join('')}</div></div>
    <div class="fila-2"><label class="campo"><span>Desde</span><input type="time" data-bsf="desde" value="${f.desde}"></label><label class="campo"><span>Hasta</span><input type="time" data-bsf="hasta" value="${f.hasta}"></label></div>
    <label class="campo"><input data-bsf="titulo" maxlength="40" placeholder="Qué es (ej. Clases de Informática)" aria-label="Qué es" value="${esc(f.titulo || '')}"></label>
    <div class="dos-botones"><button class="boton boton-secundario" data-acc="sf-quitar">Quitar</button><button class="boton boton-primario" data-acc="sf-listo">Listo</button></div>`
    : `<div class="fila-2"><label class="campo"><span>Se reserva desde</span><input type="time" data-bs="abre" value="${bs.abre}"></label><label class="campo"><span>Hasta</span><input type="time" data-bs="cierra" value="${bs.cierra}"></label></div>
    <div class="campo"><span>Bloques de</span><div class="opciones">${BLOQUES.map(([k, nom]) => `<button class="opcion ${bs.bloque === k ? 'sel' : ''}" data-acc="sala-bloq" data-v="${k}" aria-pressed="${bs.bloque === k}">${nom}</button>`).join('')}</div></div>
    <div class="campo"><span>Horario fijo</span>${bs.fijos.length ? `<div class="lista">${bs.fijos.map((y, i) => `<button class="rk-fila" data-acc="sf-editar" data-id="${i}">${ficha('T', 40, ICONO.calendario)}<span class="rk-txt"><b>${nomDiaSem(y.dia)} · ${y.desde} a ${y.hasta}</b><small>${esc(y.titulo || 'Cada semana')}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`).join('')}</div>` : ''}
      <button class="boton boton-secundario" data-acc="sf-nuevo">${ICONO.mas} Agregar horario fijo</button></div>`;
  hojaGestion('data-hoja-sala', `<div class="form pub-form" data-hoja-sala="1">
    <div class="barra-arriba"><h2 style="margin:0;font-size:22px;font-weight:900">${x ? 'Sala' : 'Agregar sala'}</h2></div>
    <label class="campo"><input data-bs="nombre" maxlength="40" placeholder="Nombre de la sala" aria-label="Nombre de la sala" value="${esc(bs.nombre)}"></label>
    ${x && bs.quitar ? `<p class="cab-sub">${n ? `Tiene ${n} ${n === 1 ? 'reserva' : 'reservas'} por delante y se borran con la sala.` : 'No tiene reservas por delante.'}</p>
      <div class="dos-botones"><button class="boton boton-secundario" data-acc="sala-quitar-no">Volver</button><button class="boton boton-primario" data-acc="sala-quitar-ok">Quitar la sala</button></div>`
      : `${cuerpo}${f ? '' : `${x ? '<div class="centro-chico"><button class="ver-todos" data-acc="sala-quitar">Quitar la sala</button></div>' : ''}
    <div class="barra-abajo"><button class="boton boton-primario" data-acc="sala-guardar">${ICONO.check} ${x ? 'Guardar' : 'Agregar'}</button></div>`}`}
  </div>`);
}
// Un horario fijo bien armado: día, horas en orden y dentro del horario de la sala
function fijoMal(y) {
  if (!y.dia) return 'Elegí el día';
  if (!y.desde || !y.hasta || y.hasta <= y.desde) return 'Elegí de qué hora a qué hora';
  if (y.desde < bs.abre || y.hasta > bs.cierra) return `${nomDiaSem(y.dia)} queda fuera del horario de la sala (${bs.abre} a ${bs.cierra})`;
  if (bs.fijos.some(z => z !== y && z.dia === y.dia && y.desde < z.hasta && z.desde < y.hasta)) return `Ya hay un horario fijo el ${nomDiaSem(y.dia).toLowerCase()} a esa hora`;
  return null;
}
document.addEventListener('input', ev => { const k = ev.target.dataset && ev.target.dataset.bsf; if (k && bs.fijoEd !== null && bs.fijos[bs.fijoEd]) bs.fijos[bs.fijoEd][k] = ev.target.value; });
document.addEventListener('input', ev => { if (ev.target.dataset && ev.target.dataset.bs) bs[ev.target.dataset.bs] = ev.target.value; });
function abrirNuevaPersona() {
  hojaGestion('data-hoja-pn', `<div class="form pub-form" data-hoja-pn="1">
    <div class="barra-arriba"><h2 style="margin:0;font-size:22px;font-weight:900">Agregar persona</h2></div>
    <label class="campo"><input data-pn="nombre" maxlength="40" placeholder="Nombre y apellido" aria-label="Nombre y apellido" value="${esc(bp.nombre)}"></label>
    <div class="campo"><span>Sección</span><div class="opciones">${SEC_TODAS.map(sec => `<button class="opcion ${bp.area === sec ? 'sel' : ''}" data-acc="pn-sec" data-v="${sec}" aria-pressed="${bp.area === sec}">${secTxt(sec)}</button>`).join('')}</div></div>
    <div class="barra-abajo"><button class="boton boton-primario" data-acc="pn-agregar">${ICONO.check} Agregar</button></div>
  </div>`);
}
document.addEventListener('input', ev => { if (ev.target.dataset && ev.target.dataset.pn) bp[ev.target.dataset.pn] = ev.target.value; });
// ---------- Gestión: Año escolar. Los cursos de este año con sus alumnos y contactos: de acá sale todo lo demás ----------
const porNivel = fila => NIVELES.map(n => { const gs = GRUPOS.filter(g => g.nivel === n.id); return gs.length ? `<p class="seccion">${esc(n.nombre)}</p>${gs.map(fila).join('')}` : ''; }).join('');
const famDeAlumno = a => S.familia(a.familia);
// En el sitio las invitaciones por mail todavía no salen: el contacto queda pendiente y no se dice que se invitó
const SIN_MAIL = !P.maqueta;
const PEND = SIN_MAIL ? 'Pendiente' : 'Invitada';
const chipFam = f => (S.familiaActiva(f) ? '' : chipEstado(PEND, 'pend'));
// Quien ve cuotas y recibos ve, en el aula, qué familia tiene una cuota sin pagar
const chipDebe = f => (puede('pagos') && S.pagosDe(f.id).some(p => p.estado !== 'pagado') ? chipEstado('Debe', 'pend') : '');
const chipContacto = c => (c.estado === 'activa' ? chipEstado('Activa', 'bien') : chipEstado(PEND, 'pend'));
const primerContacto = f => { const cs = S.contactos(f); return cs.length ? `${cs[0].nombre} · ${cs[0].vinculo}${cs.length > 1 ? ` y ${cs.length - 1} más` : ''}` : 'Sin contactos'; };
const botonPlanilla = () => `<label class="boton boton-secundario" style="cursor:pointer">${ICONO.documento} Subir planilla<input type="file" accept=".csv,.xlsx,.xls,text/csv,text/plain" data-ae-csv="1" hidden></label>`;
function pantallaAnioEscolar() {
  if (vista.aeG && grupoPorId(vista.aeG)) return pantallaAnioGrupo(vista.aeG);
  const fams = S.estado().familias, nAl = fams.reduce((t, f) => t + f.alumnos.length, 0);
  montar(`
    <header class="cab"><div><p class="etiqueta">GESTIÓN</p><h1>Año escolar ${S.anio()}</h1><p class="cab-sub">${nAl} alumnos · ${fams.length} familias</p></div></header>
    <div class="desplaza">
      <div class="dos-botones">${botonPlanilla()}<button class="boton boton-secundario" data-acc="ae-alta">${ICONO.mas} Agregar alumno</button></div>
      <div class="centro-chico"><button class="ver-todos" data-acc="ae-ejemplo">Probar con una planilla de ejemplo</button></div>
      ${porNivel(g => { const al = S.alumnos(g.id), inv = new Set(al.filter(a => !S.familiaActiva(famDeAlumno(a))).map(a => a.familia)).size;
        return `<button class="rk-fila" data-acc="ae-grupo" data-g="${g.id}">${ficha('T', 40, ICONO.aula)}<span class="rk-txt"><b>${esc(g.nombre)}</b><small>${esc(g.docente)} · ${al.length} alumnos</small></span>${inv ? chipEstado(SIN_MAIL ? `${inv} ${inv === 1 ? 'pendiente' : 'pendientes'}` : `${inv} ${inv === 1 ? 'invitada' : 'invitadas'}`, 'pend') : `<span class="rk-chev">${ICONO.chevron}</span>`}</button>`; })}
      <p class="seccion">Personal</p>
      ${equipoTodo().filter(x => !x.doc).map(x => { const txt = `${avIni(x.nombre, 40, 'redondo')}<span class="rk-txt"><b>${esc(x.nombre)}</b><small>${esc(secTxt(x.area))} · ${esc(espaciosDe(x).map(nombreEsp).join(', '))}</small></span>`;
        return x.id === U.id ? `<div class="rk-fila" style="cursor:default">${txt}</div>` : `<button class="rk-fila" data-acc="per-abrir" data-id="${x.id}">${txt}<span class="rk-chev">${ICONO.chevron}</span></button>`; }).join('')}
      <button class="boton boton-secundario" data-acc="per-nuevo">${ICONO.mas} Agregar persona</button>
      <p class="seccion">Salas</p>
      ${S.salas().map(x => `<button class="rk-fila" data-acc="sala-editar" data-id="${x.id}">${ficha('T', 40, ICONO.calendario)}<span class="rk-txt"><b>${esc(x.nombre)}</b><small>${S.reservasDe(x.id).filter(r => r.dia >= hoyIso()).length} reservas por delante</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`).join('')}
      <button class="boton boton-secundario" data-acc="sala-nueva">${ICONO.mas} Agregar sala</button>
      <div style="height:4px"></div>
    </div>`);
}
function pantallaAnioGrupo(g) {
  const al = S.alumnos(g);
  montar(`
    <div class="dia-barra"><button class="boton-icono" data-acc="ae-volver" aria-label="Volver">${ICONO.atras}</button><span>AÑO ESCOLAR</span></div>
    <header class="cab"><div><h1>${esc(grupoPorId(g).nombre)}</h1><p class="cab-sub">${esc(grupoPorId(g).docente)} · ${al.length} alumnos</p></div></header>
    <div class="desplaza">
      <p class="seccion">Docentes</p>
      <div class="lista" style="gap:6px">${(AREAS_GRUPO[g] ? Object.entries(AREAS_GRUPO[g]) : [['', grupoPorId(g).docente]]).map(([area, n]) => `<button class="rk-fila" data-acc="ae-area" data-g="${g}" data-a="${area}">${avIni(n, 40, 'redondo')}<span class="rk-txt"><b>${esc(n)}</b><small>${area ? esc(AREAS[area]) : 'A cargo'}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`).join('')}</div>
      <p class="seccion">Alumnos</p>
      ${al.map(a => { const f = famDeAlumno(a); return `<button class="rk-fila" data-acc="ae-alumno" data-f="${f.id}" data-n="${esc(a.nombre.split(' ')[0])}">${avIni(a.nombre, 40, 'redondo')}<span class="rk-txt"><b>${esc(a.nombre)}</b><small>${esc(primerContacto(f))}</small></span>${chipFam(f) || `<span class="rk-chev">${ICONO.chevron}</span>`}</button>`; }).join('') || '<p class="dia-vacio">Todavía no hay alumnos en este curso.</p>'}
      <button class="boton boton-secundario" data-acc="ae-alta" data-g="${g}">${ICONO.mas} Agregar alumno</button>
      <div style="height:4px"></div>
    </div>`);
}
// Quién tiene un área en el grupo: se elige de la lista. Lo pendiente le pasa a la persona nueva; lo hecho queda de quien lo hizo.
function abrirArea(g, area) {
  const actual = area ? AREAS_GRUPO[g][area] : grupoPorId(g).docente;
  abrirHoja(`<div class="form pub-form" data-hoja-area="${g}|${area}">
    <div class="barra-arriba"><h2 style="margin:0;font-size:22px;font-weight:900">${area ? esc(AREAS[area]) : 'A cargo'}</h2><small class="cab-sub" style="margin-top:-8px">${esc(grupoPorId(g).nombre)}</small></div>
    <div class="lista" style="gap:6px">${S.docentesTodos().map(n => `<button class="rk-fila" data-acc="ae-area-ok" data-g="${g}" data-a="${area}" data-n="${esc(n)}">${avIni(n, 40, 'redondo')}<span class="rk-txt"><b>${esc(n)}</b></span>${n === actual ? chipEstado('Ahora', 'bien') : ''}</button>`).join('')}</div>
  </div>`, { alCerrar: () => refrescar() });
}
// La ficha de un alumno: su curso y los contactos de su familia. La maestra la ve sin poder cambiarla.
function abrirAlumnoAE(fid, nombre) {
  const f = S.familia(fid), a = f && f.alumnos.find(x => x.nombre === nombre);
  if (!a) return;
  const edita = areaU() === 'gestion', g = grupoPorId(a.grupo);
  const filaC = c => `<${edita ? `button class="rk-fila" data-acc="ae-contacto" data-f="${fid}" data-id="${c.id}" data-n="${esc(nombre)}"` : 'div class="rk-fila" style="cursor:default"'}>${avIni(c.nombre, 40, 'redondo')}<span class="rk-txt"><b>${esc(c.nombre)} · ${esc(c.vinculo)}</b><small>${esc(c.mail)}${c.tel ? ' · ' + esc(c.tel) : ''}</small></span>${chipContacto(c)}</${edita ? 'button' : 'div'}>`;
  abrirHoja(`<div class="form pub-form">
    ${credencialDe(`${a.nombre} ${apellido(f)}`, null, 'Alumno', `${g.nombre} · ${nivelPorId(g.nivel).nombre}`)}
    ${edita ? `<label class="campo"><span>Curso</span><select data-ae-curso="1" data-f="${fid}" data-n="${esc(nombre)}">${GRUPOS.map(x => `<option value="${x.id}" ${x.id === a.grupo ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select></label>` : ''}
    <p class="seccion">Contactos</p>
    <div class="lista" style="gap:6px">${S.contactos(f).map(filaC).join('') || '<p class="dia-vacio">Sin contactos.</p>'}</div>
    ${seccionesLegajo(f, a, () => abrirAlumnoAE(fid, nombre))}
    ${edita ? `<div class="centro-chico"><button class="ver-todos" data-acc="ae-contacto" data-f="${fid}" data-n="${esc(nombre)}">${icoChico(ICONO.mas)}Agregar contacto</button></div>
    <div class="centro-chico"><button class="ver-todos" data-acc="ae-baja" data-f="${fid}" data-n="${esc(nombre)}">Dar de baja</button></div>
    <div class="barra-abajo"><button class="boton boton-primario" data-acc="cerrar">${ICONO.check} Listo</button></div>` : botonesLegajo('leg-fam', `data-f="${fid}" data-g="${a.grupo}"`)}
  </div>`, { alCerrar: () => refrescar() });
}
// Lo entregado y aprobado en tareas a la familia queda en el legajo de cada alumno al que le toca
function deAlumno(t, f, a) {
  if (t.vinculo && t.vinculo.tipo === 'grupo') return t.vinculo.id === a.grupo;
  const av = t.avisoId && S.aviso(t.avisoId);
  if (av) return av.alcance.tipo === 'todos' || gruposDeAlcance(av.alcance).includes(a.grupo);
  const au = USUARIOS.find(u => u.id === t.autor);
  if (au && au.rol !== 'familia' && (au.grupos || []).length && f.alumnos.some(x => au.grupos.includes(x.grupo))) return au.grupos.includes(a.grupo);
  return true;
}
const esAutorizacion = t => /autoriz/i.test(t.titulo) || ((t.avisoId && S.aviso(t.avisoId)) || {}).accion === 'autorizar';
function legajoEntregas(f, alumnos, volver = null) {
  const aut = [], otras = [];
  for (const t of S.estado().tareas) {
    if (t.entrega === 'boletin' || !(t.para || []).includes('f:' + f.id)) continue;
    const p = S.parteDe(t, 'f:' + f.id), e = p && S.etapa(t, p);
    if (!e || e.etapa !== 'listo') continue;
    const als = alumnos.filter(a => deAlumno(t, f, a));
    if (!als.length) continue;
    const quien = alumnos.length > 1 ? unirY(als.map(a => a.nombre)) : '';
    const fila = { el: e.el || t.creada, html: `<button class="rk-fila" data-acc="parte" data-id="${idParte(t, p)}">${fichaTipo('tramite', 40)}<span class="rk-txt"><b>${esc(t.titulo)}</b><small>${esc([quien, e.el ? 'Aprobada el ' + fDiaCorto(isoDiaDe(e.el)) : '', e.archivo ? e.archivo.nombre : ''].filter(Boolean).join(' · '))}</small></span>${chipEstado('Listo', 'bien')}</button>` };
    (esAutorizacion(t) ? aut : otras).push(fila);
  }
  const html = l => l.sort((x, y) => String(y.el).localeCompare(String(x.el))).map(x => x.html);
  return `${seccionLista('Autorizaciones', html(aut), 'Ninguna todavía.', volver)}
    ${otras.length ? seccionLista('Entregas', html(otras), '', volver) : ''}`;
}
// Boletín: aprobado por Dirección queda en el legajo; la familia lo ve recién después de la reunión de acompañamiento
const puedeReunion = g => esDir() || (U.rol === 'docente' && grupoPorId(g).docente === U.nombre);
function filaBoletinLegajo(b, a, k) {
  const areas = Object.keys(AREAS_GRUPO[a.grupo] || {}), n = areas.filter(ar => S.nota(b, a.grupo, ar, k).e).length;
  const datos = `data-id="${b.id}" data-g="${a.grupo}" data-k="${esc(k)}"`;
  if (!S.grupoCompleto(b, a.grupo)) return `<button class="rk-fila" data-acc="bol-ver" ${datos}>${fichaTipo('tramite', 40)}<span class="rk-txt"><b>${esc(b.titulo)}</b><small>${n} de ${areas.length} áreas cargadas</small></span>${n === areas.length ? chipEstado('Completo', 'bien') : chipEstado(`${n} de ${areas.length}`)}</button>`;
  const r = S.reunionHecha(b.id, k);
  const sub = r ? `Reunión hecha el ${fDiaCorto(isoDiaDe(r.el))} · la familia ya lo ve` : 'Aprobado · la familia lo ve después de la reunión';
  return `<div class="rk-fila"><button class="rk-toca" data-acc="bol-ver" ${datos}>${fichaTipo('tramite', 40)}<span class="rk-txt"><b>${esc(b.titulo)}</b><small>${esc(sub)}</small></span></button>${r ? chipEstado('Reunión hecha', 'bien') : puedeReunion(a.grupo) ? `<button class="mini-boton" data-acc="bol-reunion" ${datos}>Reunión hecha</button>` : chipEstado('Aprobado', 'info')}</div>`;
}
// La familia: solo los boletines aprobados; bloqueados hasta la reunión
function boletinesFamilia(f) {
  const filas = f.alumnos.flatMap(a => { const k = `${f.id}:${a.nombre}`;
    return S.boletines().filter(b => (b.grupos || []).includes(a.grupo) && S.grupoCompleto(b, a.grupo)).map(b => S.reunionHecha(b.id, k)
      ? `<button class="rk-fila" data-acc="bol-ver" data-id="${b.id}" data-g="${a.grupo}" data-k="${esc(k)}">${fichaTipo('tramite', 40)}<span class="rk-txt"><b>Boletín de ${esc(a.nombre)}</b><small>${esc(b.titulo)}</small></span>${chipEstado('Listo', 'bien')}</button>`
      : `<div class="rk-fila" style="cursor:default">${fichaTipo('tramite', 40)}<span class="rk-txt"><b>Boletín de ${esc(a.nombre)}</b><small>Se abre después de la reunión de acompañamiento</small></span>${chipEstado('Bloqueado')}</div>`); });
  return seccionLista('Boletines', filas, 'Llegan acá cuando Dirección los aprueba.');
}
// El legajo del alumno: cada uno ve solo lo suyo. Docentes y Dirección: ausencias, boletines e informes. Administración: pagos y recibos.
function seccionesLegajo(f, a, volver) {
  const k = `${f.id}:${a.nombre}`, ve = puede('legajo'), admin = puede('pagos');
  let h = '';
  if (ve) {
    const aus = S.ausencias().filter(r => r.familia === f.id && (r.alumnos || [{ nombre: a.nombre, grupo: r.grupo }]).some(x => x.nombre === a.nombre));
    const bols = S.boletines().filter(b => (b.grupos || []).includes(a.grupo));
    h += `${seccionLista('Ausencias', aus.map(r => filaAusencia(r, 'propia')), 'Ninguna este año.', volver)}
      ${seccionLista('Boletines', bols.map(b => filaBoletinLegajo(b, a, k)), 'Ninguno todavía.', volver)}
      ${legajoEntregas(f, [a], volver)}
      <p class="seccion">Informes</p>
      <p class="dia-vacio">Ninguno todavía.</p>`;
  }
  if (admin) {
    const ps = S.pagosDe(f.id), recs = ps.filter(p => p.estado === 'pagado');
    h += `${seccionLista('Pagos', ps.map(p => `<button class="pago-fila" data-acc="${p.estado === 'pagado' ? 'ver-recibo' : 'registrar'}" data-id="${p.id}">${fichaTipo('aviso', 38)}<div><b>Cuota de ${esc(fMesCorto(p.mes).toLowerCase())}</b><small>${p.estado === 'pagado' ? esc(p.medio) : 'Sin pagar'}</small></div><div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex:none"><span class="monto">${pesos(p.monto)}</span>${p.estado === 'pagado' ? chipEstado('Pagada', 'bien') : chipEstado('Pendiente', 'pend')}</div></button>`), 'Sin cuotas.', volver)}
      ${seccionLista('Recibos', recs.map(p => `<button class="rk-fila" data-acc="ver-recibo" data-id="${p.id}">${ficha('T', 40, ICONO.recibo)}<span class="rk-txt"><b>N.º ${String(p.recibo).padStart(6, '0')}</b><small>${esc(cap(fMesCorto(p.mes)))} · ${esc(fDiaCorto(p.pagadoEl))}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`), 'Ninguno todavía.', volver)}`;
  }
  return h;
}
// Un contacto: lo que se carga es su mail, y solo con ese mail puede entrar
const bc2 = { fid: null, id: null, al: '', nombre: '', vinculo: 'Mamá', mail: '', tel: '' };
const VINCULOS = ['Mamá', 'Papá', 'Tutor', 'Otro'];
const camposContacto = (o, k) => `
    <label class="campo"><input data-${k}="nombre" maxlength="40" placeholder="Nombre y apellido" aria-label="Nombre y apellido" value="${esc(o.nombre)}"></label>
    <div class="campo"><div class="opciones">${VINCULOS.map(v => `<button class="opcion ${o.vinculo === v ? 'sel' : ''}" data-acc="${k}-vinculo" data-v="${v}">${v}</button>`).join('')}</div></div>
    <label class="campo"><input data-${k}="mail" type="email" maxlength="60" placeholder="Mail" aria-label="Mail" value="${esc(o.mail)}"></label>
    <label class="campo"><input data-${k}="tel" type="tel" maxlength="20" placeholder="Teléfono" aria-label="Teléfono" value="${esc(o.tel)}"></label>`;
function abrirContactoAE() {
  const f = S.familia(bc2.fid), c = bc2.id ? S.contactos(f).find(x => x.id === bc2.id) : null;
  hojaGestion('data-hoja-ct', `<div class="form pub-form" data-hoja-ct="1">
    <div class="barra-arriba"><h2 style="margin:0;font-size:22px;font-weight:900">${c ? esc(c.nombre) : 'Agregar contacto'}</h2><small class="cab-sub" style="margin-top:-8px">${c ? (c.estado === 'activa' ? 'Entra con este mail' : SIN_MAIL ? 'Todavía no entró. La invitación por mail aún no sale.' : `Invitación enviada a ${esc(c.mail)}`) : SIN_MAIL ? 'Solo con este mail va a poder entrar. La invitación por mail aún no sale.' : 'Le llega la invitación a este mail y solo con él puede entrar'}</small></div>
    ${camposContacto(bc2, 'ct')}
    ${c && c.estado !== 'activa' && !SIN_MAIL ? `<div class="centro-chico"><button class="ver-todos" data-acc="ae-reenviar">${icoChico(ICONO.enviar)}Reenviar invitación</button></div>` : ''}
    ${c && S.contactos(f).length > 1 ? `<div class="centro-chico"><button class="ver-todos" data-acc="ae-quitar-c">Quitar contacto</button></div>` : ''}
    <div class="barra-abajo"><button class="boton boton-primario" data-acc="ae-guardar-c">${ICONO.check} ${c ? 'Guardar' : SIN_MAIL ? 'Agregar' : 'Agregar e invitar'}</button></div>
  </div>`);
}
// Un alumno nuevo, de a uno
const bal = { nombre: '', apellido: '', grupo: '', c: { nombre: '', vinculo: 'Mamá', mail: '', tel: '' } };
function abrirAltaAE() {
  hojaGestion('data-hoja-al', `<div class="form pub-form" data-hoja-al="1">
    <div class="barra-arriba"><h2 style="margin:0;font-size:22px;font-weight:900">Agregar alumno</h2></div>
    <label class="campo"><input data-al="nombre" maxlength="30" placeholder="Nombre" aria-label="Nombre" value="${esc(bal.nombre)}"></label>
    <label class="campo"><input data-al="apellido" maxlength="30" placeholder="Apellido" aria-label="Apellido" value="${esc(bal.apellido)}"></label>
    <label class="campo"><span>Curso</span><select data-al="grupo">${bal.grupo ? '' : '<option value="" selected>Elegir</option>'}${GRUPOS.map(g => `<option value="${g.id}" ${bal.grupo === g.id ? 'selected' : ''}>${esc(g.nombre)}</option>`).join('')}</select></label>
    <p class="seccion">Contacto</p>
    ${camposContacto(bal.c, 'alc')}
    <div class="barra-abajo"><button class="boton boton-primario" data-acc="ae-guardar-al">${ICONO.check} ${SIN_MAIL ? 'Agregar' : 'Agregar e invitar'}</button></div>
  </div>`);
}
document.addEventListener('input', ev => {
  const d = ev.target.dataset || {};
  if (d.ct) bc2[d.ct] = ev.target.value;
  if (d.al) bal[d.al] = ev.target.value;
  if (d.alc) bal.c[d.alc] = ev.target.value;
});
function errorContacto(c) {
  if (!c.nombre.trim()) return 'Falta el nombre del contacto';
  if (!c.mail.trim()) return 'Falta el mail';
  if (!S.mailOk(c.mail)) return 'Mail no válido';
  return '';
}
// La planilla: una fila por contacto. Si un alumno tiene dos contactos, va en dos filas.
const normG = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[°º.\s]/g, '');
const grupoDeTexto = t => { const n = normG(t); return (GRUPOS.find(g => g.id === n || normG(g.nombre) === n) || {}).id || null; };
const vinculoDe = t => VINCULOS.find(v => normG(v) === normG(t)) || (t ? t.trim().slice(0, 1).toUpperCase() + t.trim().slice(1).toLowerCase() : 'Contacto');
function leerPlanilla(txt) {
  const lineas = txt.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
  const sep = (lineas[0] || '').includes(';') ? ';' : (lineas[0] || '').includes('\t') ? '\t' : ',';
  const filas = lineas.map(l => l.split(sep).map(c => c.trim().replace(/^"|"$/g, '')));
  if (filas.length && /nombre/i.test(filas[0][0] || '')) filas.shift();
  return filas.map(([nombre = '', ap = '', curso = '', cn = '', vinc = '', mail = '', tel = ''], i) => {
    const x = { fila: i + 2, nombre: nombre.trim(), apellido: ap.trim(), curso, grupo: grupoDeTexto(curso), c: { nombre: cn, vinculo: vinculoDe(vinc), mail, tel } };
    x.err = !x.nombre || !x.apellido ? 'Falta el nombre' : !x.grupo ? 'Ese curso no existe' : errorContacto(x.c);
    if (!x.err) { const f = S.familiaDeMail(mail); if (f && f.alumnos.some(a => a.nombre.toLowerCase() === x.nombre.toLowerCase())) x.err = 'Ya está cargado'; }
    return x;
  });
}
const PLANILLA_EJEMPLO = `Nombre;Apellido;Curso;Contacto;Vínculo;Mail;Teléfono
Lola;Martínez;Inicial 4;Carla Martínez;Mamá;carla.martinez@ejemplo.com;099 123 456
Lola;Martínez;Inicial 4;Diego Martínez;Papá;diego.martinez@ejemplo.com;098 222 111
Bruno;Martínez;3° A;Carla Martínez;Mamá;carla.martinez@ejemplo.com;099 123 456
Julia;Rossi;Inicial 4;Paula Rossi;Mamá;paula.rossi@ejemplo.com;091 444 555
Simón;Laborde;1° A;Andrés Laborde;Papá;andres.laborde@ejemplo.com;094 555 120
;Suárez;Inicial 4;Ana Suárez;Mamá;ana.suarez@ejemplo.com;097 111 222
Clara;Bentos;7° A;Inés Bentos;Mamá;ines.bentos@ejemplo.com;099 888 777
Ignacio;Rey;2° Año;Laura Rey;Mamá;laura.rey;093 456 789`;
let previa = [];
function abrirPrevia(filas) {
  previa = filas;
  const ok = filas.filter(x => !x.err), mal = filas.filter(x => x.err);
  const alumnosOk = new Set(ok.map(x => `${x.nombre}|${x.apellido}|${x.grupo}`)).size;
  const fila = x => `<div class="rk-fila" style="cursor:default">${avIni(`${x.nombre || '?'} ${x.apellido}`, 40, 'redondo')}<span class="rk-txt"><b>${esc(`${x.nombre} ${x.apellido}`.trim() || 'Sin nombre')}</b><small>${x.err ? `Fila ${x.fila} · ` : ''}${esc(x.grupo ? grupoPorId(x.grupo).nombre : x.curso || 'Sin curso')} · ${esc(x.c.mail || 'Sin mail')}</small></span>${x.err ? chipEstado(x.err, 'mal') : ''}</div>`;
  abrirHoja(`<div class="form pub-form">
    <div class="barra-arriba"><h2 style="margin:0;font-size:22px;font-weight:900">Vista previa</h2><small class="cab-sub" style="margin-top:-8px">${alumnosOk} ${alumnosOk === 1 ? 'alumno listo' : 'alumnos listos'}${mal.length ? ` · ${mal.length} ${mal.length === 1 ? 'fila' : 'filas'} con error` : ''}</small></div>
    ${mal.length ? `<p class="seccion">Con error</p><div class="lista" style="gap:6px">${mal.map(fila).join('')}</div><p class="cab-sub" style="margin:0;font-size:13px">No se suman. Corregilas en la planilla o cargalas de a uno.</p>` : ''}
    ${ok.length ? `<p class="seccion">Listos</p><div class="lista" style="gap:6px">${[...ok.reduce((m, x) => { const k = `${x.nombre}|${x.apellido}|${x.grupo}`; m.set(k, m.has(k) ? { ...m.get(k), mails: [...m.get(k).mails, x.c.mail] } : { ...x, mails: [x.c.mail] }); return m; }, new Map()).values()].map(x => fila({ ...x, c: { ...x.c, mail: x.mails.join(', ') } })).join('')}</div>` : ''}
    <div class="barra-abajo">${ok.length ? `<button class="boton boton-primario" data-acc="ae-sumar">${ICONO.check} Sumar ${alumnosOk} ${alumnosOk === 1 ? 'alumno' : 'alumnos'}</button>` : `<button class="boton boton-secundario" data-acc="cerrar">Cerrar</button>`}</div>
  </div>`);
}
function sumarPrevia() {
  let n = 0, inv = 0;
  for (const x of previa.filter(y => !y.err)) {
    const ya = S.estado().familias.find(f => f.nombre === 'Familia ' + x.apellido && f.alumnos.some(a => a.nombre === x.nombre && a.grupo === x.grupo));
    if (ya) { if (!S.familiaDeMail(x.c.mail)) { S.agregarContacto(ya.id, x.c); inv++; } continue; }
    const fam = S.familiaDeMail(x.c.mail);
    S.altaAlumno({ nombre: x.nombre, apellido: x.apellido, grupo: x.grupo, contacto: x.c }); n++;
    if (!fam) inv++;
  }
  previa = [];
  cerrarHoja(true); sonar('sello'); vibrar('exito'); refrescar();
  toast(SIN_MAIL ? `${n} ${n === 1 ? 'alumno sumado' : 'alumnos sumados'}. Las invitaciones por mail aún no salen.` : `${n} ${n === 1 ? 'alumno sumado' : 'alumnos sumados'} · ${inv} ${inv === 1 ? 'invitación' : 'invitaciones'} por mail`, SIN_MAIL ? 3600 : undefined);
}
async function leerPlanillaArchivo(file) {
  if (/\.xlsx?$/i.test(file.name)) {
    try {
      const XLSX = await import('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm');
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      return XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]], { FS: ';' });
    } catch (e) { toast('No pude leer ese Excel. Guardalo como CSV y subilo de nuevo'); return null; }
  }
  return file.text ? await file.text() : await new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = mal; r.readAsText(file); });
}
document.addEventListener('change', async ev => {
  const t = ev.target, d = t.dataset || {};
  if (d.al) bal[d.al] = t.value;
  if (d.aeCsv && t.files && t.files[0]) { const f = t.files[0]; t.value = ''; const txt = await leerPlanillaArchivo(f); if (txt != null) abrirPrevia(leerPlanilla(txt)); }
  if (d.aeCurso) { S.cambiarCurso(d.f, d.n, t.value); sonar('pestana'); toast(`${d.n} pasó a ${grupoPorId(t.value).nombre}`); }
});
// Todo lo enviado: el mismo buscador que la Bandeja
function pantallaListadoAula() {
  const gs = gruposVista();
  const com = misComunicaciones(gs).filter(x => pasaBusca('aula', x.tipo, x.sinLeer));
  montar(`
    <div class="dia-barra"><button class="boton-icono" data-acc="aula-volver" aria-label="Volver">${ICONO.atras}</button><span>${U.rol === 'docente' ? 'MI AULA' : 'OFICINA'}</span></div>
    <header class="cab"><div><h1>Todo lo enviado</h1><p class="cab-sub">${U.rol === 'docente' ? esc(gs.map(id => grupoPorId(id).nombre).join(' y ')) : 'Todo el colegio'}</p></div></header>
    ${buscador('aula')}
    <div class="desplaza">
      ${com.map(filaCom).join('')}
      <p class="dia-vacio" data-busca-nada style="display:${com.length ? 'none' : ''}">No hay nada con eso.</p>
      <div style="height:4px"></div>
    </div>
    <button class="boton-publicar ancho" data-acc="nuevo">${ICONO.mas} Nuevo</button>`);
  filtrarBusca('aula');
}
// Adentro de cada aviso, tarea o mensaje: cada persona en uno de tres estados, y Recordar solo a quienes falten
const ESTADOS3 = [['no', 'No lo abrió', 'c-urg'], ['abrio', 'Lo abrió sin responder', 'c-leer'], ['resp', 'Respondió', 'c-conf']];
const gruposQueVeo = () => (U.rol === 'docente' ? U.grupos : U.rol === 'familia' ? [] : gruposMios());
function personasEstado(tipo, id) {
  const fila = (nombre, sub, est, chip, pid = null) => ({ est, nombre, pid, html: `<li>${avIni(nombre, 34, 'redondo')}<div><b>${esc(nombre)}</b><small>${esc(sub)}</small></div>${chip}</li>` });
  const chipNo = '<span class="rk-estado">No lo abrió</span>', chipAbrio = '<span class="rk-estado pend">Lo abrió</span>', chipResp = `<span class="rk-estado bien">${ICONO.check}Respondió</span>`;
  const chip3 = est => (est === 'no' ? chipNo : est === 'abrio' ? chipAbrio : chipResp);
  if (tipo === 'tramite') {
    const t = S.tarea(id);
    if (!t) return null;
    // Respondió = la entregó (después sigue Para revisar y Listo, como siempre)
    const filas = S.partesTarea(t).map(p => { const e = S.etapa(t, p).etapa, est = e !== 'hacer' ? 'resp' : (t.vistas || {})[p.id] ? 'abrio' : 'no';
      return fila(p.quien || '', p.g ? [grupoPorId(p.g).nombre, p.area].filter(Boolean).join(' · ') : '', est, chip3(est), p.id); });
    return { titulo: t.titulo, filas, ver: `<button class="ver-todos" data-acc="tarea" data-id="${t.id}">Ver la tarea</button>`, rec: t.recordada ? { el: t.recordada } : null };
  }
  if (tipo === 'aviso') {
    const a = S.aviso(id);
    if (!a) return null;
    // Ausencias y retiros: le llegan a personas del equipo, cada una con su estado
    if (a.forma) {
      const filas = USUARIOS.filter(u => S.tocaRetiro(a, u)).map(u => { const r = S.lectura(a.id, 'u:' + u.id), est = !r ? 'no' : r.resp ? 'resp' : 'abrio';
        return fila(u.nombre, u.cargo || '', est, chip3(est)); });
      return { titulo: tituloPre(a), filas, ver: `<button class="ver-todos" data-acc="retiro" data-id="${a.id}">Ver el aviso</button>`, rec: S.estado().recordatorios[a.id] };
    }
    const gs = autorAviso(a) === U.id ? (U.rol === 'docente' ? U.grupos : null) : gruposQueVeo();
    const eq = a.alcance.tipo === 'equipo';
    const dest = eq ? a.alcance.ids.map(x => { const u = USUARIOS.find(y => y.id === x) || { nombre: x, cargo: '' }; return { id: 'u:' + x, nombre: u.nombre, sub: u.cargo || '' }; })
      : S.destinatarios(a, gs).map(f => ({ id: f.id, nombre: f.nombre, sub: f.alumnos.filter(y => gruposDeAlcance(a.alcance).includes(y.grupo) && (!gs || gs.includes(y.grupo))).map(y => `${y.nombre} (${grupoPorId(y.grupo).nombre})`).join(', ') }))
        .concat(a.accion === 'agendar' ? [] : S.eqIds(a).map(x => { const u = USUARIOS.find(y => y.id === x) || { nombre: x, cargo: '' }; return { id: 'u:' + x, nombre: u.nombre, sub: u.cargo || '' }; }));
    const filas = dest.map(d => {
      const r = S.lectura(a.id, d.id);
      const est = !r ? 'no' : r.resp === 'si' ? 'resp' : 'abrio';
      const chip = est !== 'resp' ? chip3(est) : `<span class="rk-estado bien">${ICONO.check}${esc(r.turno ? txtTurno(r.turno) : PASADO[a.accion || 'enterado'])}</span>`;
      return fila(d.nombre, d.sub, est, chip);
    });
    return { titulo: a.titulo, filas, ver: `<button class="ver-todos" data-acc="aviso" data-id="${a.id}">Ver el aviso</button>`, rec: S.estado().recordatorios[a.id], agA: a.accion === 'agendar' ? a : null };
  }
  const cs = S.estado().consultas.filter(c => (c.lote || c.id) === id);
  if (!cs.length) return null;
  const filas = cs.map(c => {
    // El otro lado: a quien se le mandó (un compañero, la familia o el personal)
    const otro = c.interno ? c.paraId : c.de === 'familia' ? 'personal' : 'familia';
    const u = c.interno ? USUARIOS.find(x => x.id === c.paraId) : null, f = c.interno ? null : S.familia(c.familia);
    const resp = (c.respuestas || []).some(r => r.de !== c.de) || c.enterado, vio = (c.visto || {})[otro];
    const est = resp ? 'resp' : vio ? 'abrio' : 'no';
    const nombre = u ? u.nombre : otro === 'personal' ? nombrePersonal(c) : f ? f.nombre : '';
    const sub = u ? u.cargo || '' : otro === 'personal' ? '' : f ? f.alumnos.map(y => `${y.nombre} (${grupoPorId(y.grupo).nombre})`).join(', ') : '';
    return fila(nombre, sub, est, chip3(est));
  });
  return { titulo: cs[0].asunto, filas, ver: cs.length === 1 ? `<button class="ver-todos" data-acc="consulta" data-id="${cs[0].id}">Ver el mensaje</button>` : '', rec: cs[0].recordada ? { el: cs[0].recordada } : null };
}
// Quién vio qué: la misma línea en Aviso, Mensaje y Tarea. A una sola persona, solo su estado
const EST3_TXT = { no: 'No lo abrió', abrio: 'Lo abrió', resp: 'Respondió' };
function cuentaVieron(x) { const n = x.filas.length; return { n, v: x.filas.filter(y => y.est !== 'no').length, r: x.filas.filter(y => y.est === 'resp').length }; }
function lineaVieron(x) { const { n, v, r } = cuentaVieron(x); return !n ? 'Todavía no le llegó a nadie' : n === 1 ? `${x.filas[0].nombre} · ${EST3_TXT[x.filas[0].est]}` : `Lo vieron ${v}/${n} · Respondieron ${r}/${n}`; }
// En una fila: el estado de la única persona, o cuántos respondieron
function chipVieron(x) { const { n, r } = cuentaVieron(x); return !n ? '' : n === 1 ? EST3_TXT[x.filas[0].est] : `Respondieron ${r}/${n}`; }
// Debajo de lo que mandaste: la línea y "Ver a cada persona"; a una sola persona, Recordar si falta
function bloqueVieron(tipo, id) {
  const x = personasEstado(tipo, id);
  if (!x || !x.filas.length) return '';
  const uno = x.filas.length === 1, falta = x.filas[0].est !== 'resp'; // la tarea ya tiene su Recordar
  return `<div class="det-filas"><div class="det-dato"><i>${ICONO.ojo}</i>${esc(lineaVieron(x))}</div></div>
    ${uno ? (falta && tipo !== 'tramite' ? `<button class="boton boton-secundario" data-acc="recordar-uno" data-t="${tipo}" data-id="${id}">${ICONO.campana} Recordar a ${esc(nomCorto(x.filas[0].nombre))}</button>` : '')
      : `<button class="boton boton-secundario" data-acc="avance" data-t="${tipo}" data-id="${id}">${ICONO.grupo} Ver a cada persona</button>`}
    ${uno && x.rec ? `<p class="det-firma">Último recordatorio: ${esc(hace(x.rec.el))}.</p>` : ''}`;
}
// En una conversación que no empezaste: la misma línea sobre el otro, cuando lo último lo escribiste vos
function bloqueOtroC(c, e, nombre) {
  if (e.hecha || !e.et) return '';
  return `<div class="det-filas"><div class="det-dato"><i>${ICONO.ojo}</i>${esc(nombre)} · ${esc(e.et)}</div></div>
    <button class="boton boton-secundario" data-acc="recordar-c" data-id="${c.id}">${ICONO.campana} Recordar a ${esc(nomCorto(nombre))}</button>
    ${c.recordada ? `<p class="det-firma">Último recordatorio: ${esc(hace(c.recordada))}.</p>` : ''}`;
}
function abrirAvance(tipo, id, filtro = null) {
  const x = personasEstado(tipo, id);
  if (!x) return;
  const n = Object.fromEntries(ESTADOS3.map(([k]) => [k, x.filas.filter(y => y.est === k).length]));
  const f = filtro || (n.no ? 'no' : n.abrio ? 'abrio' : 'resp'), faltan = n.no + n.abrio;
  let vis = x.filas.filter(y => y.est === f);
  // Agenda: en Respondió, todos los turnos por día, con la familia que lo tomó o Libre
  if (x.agA && f === 'resp') {
    const tom = S.turnosTomados(x.agA.id), ts = turnosDe(x.agA), al = fm => fm.alumnos.map(y => `${y.nombre} (${grupoPorId(y.grupo).nombre})`).join(', ');
    vis = diasAgenda(x.agA).map(d => { const l = ts.filter(k => k.startsWith(d.dia + ' '));
      return { html: `</ul><p class="seccion">${esc(cap(fDiaCorto(d.dia)))} <b>${l.filter(k => tom[k]).length}/${l.length}</b></p><ul class="personas">` + l.map(k => { const fm = tom[k] && S.familia(tom[k]), h = k.split(' ')[1];
        return fm ? `<li>${avIni(fm.nombre, 34, 'redondo')}<div><b>${esc(fm.nombre)}</b><small>${esc(al(fm))}</small></div><span class="rk-estado bien">${h}</span></li>`
          : `<li><div><b style="color:var(--gris)">Libre</b></div><span class="rk-estado">${h}</span></li>`; }).join('') }; });
  }
  const nom = { aviso: 'AVISO', consulta: 'MENSAJE', tramite: 'TAREA' }[tipo];
  const html = `<div class="det" data-hoja-avance="${tipo}:${id}">
    <div class="det-tag">${fichaTipo(tipo, 44)}<span class="rk-etiqueta">${nom}</span></div>
    <h2>${esc(x.titulo)}</h2>
    <div class="pend-resumen">${ESTADOS3.map(([k, t, c]) => `<button class="pend-caja ${f === k ? 'sel' : c}" data-acc="avance-filtro" data-t="${tipo}" data-id="${id}" data-f="${k}" aria-pressed="${f === k}"><span>${t}</span><b>${n[k]}</b></button>`).join('')}</div>
    <ul class="personas">${vis.map(y => y.html).join('') || `<li><div><b>${f === 'resp' ? 'Todavía nadie' : 'Nadie'}</b></div></li>`}</ul>
    ${x.ver ? `<div class="centro-chico">${x.ver}</div>` : ''}
    ${x.rec ? `<p class="det-firma">Último recordatorio: ${esc(hace(x.rec.el))}.</p>` : ''}
    ${faltan ? `<div class="barra-abajo"><button class="boton boton-primario" data-acc="avance-recordar" data-t="${tipo}" data-id="${id}">${ICONO.campana} Recordar a ${faltan === 1 ? 'quien falta' : `los ${faltan} que faltan`}</button></div>` : ''}
  </div>`;
  const abierta = capaActual && capaActual.querySelector(`[data-hoja-avance="${tipo}:${id}"]`);
  if (abierta) { const m = capaActual.querySelector('.modal'), y = m.scrollTop; m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = y; }
  else abrirHoja(html, { alCerrar: () => refrescar() });
}
function recordarAvance(tipo, id) {
  const x = personasEstado(tipo, id);
  if (!x) return;
  const faltan = x.filas.filter(y => y.est !== 'resp').length;
  if (tipo === 'aviso') S.recordar(id, faltan);
  else if (tipo === 'tramite') S.recordarPartes(id, x.filas.filter(y => y.est !== 'resp').map(y => y.pid));
  else { const el = new Date().toISOString(); S.estado().consultas.filter(c => (c.lote || c.id) === id).forEach(c => { c.recordada = el; }); S.guardar(); }
  sonar('fija'); toast(`Recordatorio enviado a ${faltan === 1 ? 'quien falta' : faltan}`);
}

// ---------- Dirección: Comunicar ----------
function pantallaComunicacion() {
  vista.com = vista.com || 'todos';
  const filtros = [{ id: 'todos', txt: 'Todos' }, { id: 'col', txt: 'Todo el colegio' }, ...NIVELES.map(n => ({ id: n.id, txt: n.nombre }))];
  let lista = avisosTodos();
  if (vista.com === 'col') lista = lista.filter(a => a.alcance.tipo === 'todos');
  else if (vista.com !== 'todos') lista = lista.filter(a => gruposDeAlcance(a.alcance).some(g => grupoPorId(g).nivel === vista.com) && a.alcance.tipo !== 'todos');
  const urg = avisosTodos().filter(a => a.prioridad === 'urgente').length;
  montar(`
    <header class="cab"><div><p class="etiqueta">DIRECCIÓN Y COMUNICACIÓN</p><h1>Comunicar</h1></div></header>
    <div class="seg-scroll">${filtros.map(p => `<button class="pildora ${p.id === vista.com ? 'sel' : ''}" data-acc="com-filtro" data-id="${p.id}">${esc(p.txt)}</button>`).join('')}</div>
    <div class="desplaza">
      <div class="stats" style="--n:3">
        <div class="stat"><span>Avisos</span><b>${S.estado().avisos.filter(a => !a.forma).length}</b></div>
        <div class="stat"><span>Urgentes</span><b>${urg}</b></div>
        <div class="stat"><span>Familias</span><b>${S.estado().familias.length}</b></div>
      </div>
      <p class="seccion">Avisos <b>${lista.length}</b></p>
      ${lista.map(filaAviso).join('') || '<p class="dia-vacio">No hay avisos con este filtro.</p>'}
      <div style="height:4px"></div>
    </div>
    <button class="boton-publicar ancho" data-acc="nuevo">${ICONO.mas} Nuevo</button>`);
}

// Prioridad, qué se pide a las familias y fecha en el calendario: lo mismo en Nuevo aviso y en Nuevo del aula
function prioridadHtml(b) {
  return `<div class="campo"><span>Prioridad</span><div class="opciones">
      <button class="opcion ${b.prioridad === 'info' ? 'sel' : ''}" data-acc="pub" data-k="prioridad" data-v="info">${ICONO.info}Informativo</button>
      <button class="opcion urgente ${b.prioridad === 'urgente' ? 'sel' : ''}" data-acc="pub" data-k="prioridad" data-v="urgente">${ICONO.alerta}Urgente</button></div>
      <small class="cab-sub" style="font-size:12px">${b.prioridad === 'urgente' ? 'Suena aunque el teléfono esté en silencio de avisos. Usalo solo para lo que no puede esperar.' : 'Llega sin sonido y entra en el resumen del día.'}</small></div>`;
}
function opcionesAviso(b) {
  return `    ${prioridadHtml(b)}
    <div class="campo"><span>Pedir a las familias</span><div class="opciones">
      ${[['enterado', 'Enterado'], ['confirmar', 'Confirmar asistencia'], ['autorizar', 'Autorización']].map(([v, t]) => `<button class="opcion ${b.accion === v ? 'sel' : ''}" data-acc="pub" data-k="accion" data-v="${v ?? ''}">${t}</button>`).join('')}</div></div>
    <button class="interruptor-fila" role="switch" aria-checked="${b.esEvento}" data-acc="pub" data-k="esEvento" data-v="${!b.esEvento}">${ICONO.calendario.replace('<svg', '<svg width="20" height="20"')} Agregar al calendario<span class="interruptor"><i></i></span></button>
    ${b.esEvento ? `<div class="fila-2"><label class="campo"><span>Día</span><input type="date" data-campo="dia" value="${b.dia}" min="${hoyIso()}"></label>
      <label class="campo"><span>Hora</span><input type="time" data-campo="hora" value="${b.hora}"></label></div>
      <label class="campo"><span>Lugar</span><input data-campo="lugar" maxlength="60" placeholder="Ej.: Salón de actos" value="${esc(b.lugar)}"></label>` : ''}`;
}
function adjuntosAviso(b) {
  return `<div class="campo"><span>Adjuntos</span>
      ${filasPendientes('pub')}
      ${pendAdj.pub.length < TOPE_ADJ.pub ? `<div class="dos-botones">${botonArchivo('pub', 'boton-secundario', 'Imagen o PDF')}<button class="boton boton-secundario" data-acc="pub-link">${ICONO.link} Link</button></div>` : ''}
      ${b.linkAbierto ? `<label class="campo"><input data-campo="linkUrl" type="url" inputmode="url" placeholder="https://…" value="${esc(b.linkUrl)}"></label>
        <label class="campo"><input data-campo="linkNombre" maxlength="60" placeholder="Cómo se llama (opcional)" value="${esc(b.linkNombre)}"></label>
        <button class="boton boton-fantasma" data-acc="pub-link-ok">Agregar el link</button>` : ''}
      <small class="cab-sub" style="font-size:12px">Hasta ${TOPE_ADJ.pub}. Las imágenes se ven dentro ${b.unificado && b.tipo === 'tramite' ? 'de la tarea' : b.unificado && b.tipo === 'consulta' ? 'del mensaje' : 'del aviso'}; el PDF y el link, como una fila para abrir.</small></div>`;
}

// ---------- Nuevo (aula): un solo botón para todo lo que sale del aula ----------
// Arriba elegís el tipo (Aviso, Tarea o Mensaje) y para quién: todo el grupo o algunas familias.
// El aviso puede llevar una tarea adentro, como la salida al museo.
// ---------- Nuevo (familia): la misma pantalla, con menos opciones ----------
// Mensaje o Aviso (Retiro o Ausencia), desde la Bandeja. Para viene puesto con la docente del primer hijo y se puede cambiar.
// Retiro y Ausencia son pre armados (hijos, día, hora, dos líneas, adjunto) y llegan por defecto al docente a cargo y a Dirección.
function abrirNuevoFamilia() {
  const f = S.familia(U.familia);
  const g = f.alumnos[0].grupo;
  abrirPublicar();
  Object.assign(borrador, { unificado: true, paraVacio: false, eligiendo: false, panel: null, tipo: 'consulta', familias: [], equipo: [],
    dests: [{ tipo: 'docente', grupo: g }], ...preVacio(), rHijos: [g] });
  if (!puede('mensaje')) borrador.tipo = 'aviso';
  dibujarPublicar();
}
// Lo propio de Retiro y Ausencia: arranca en hoy, sin hora y con las dos líneas vacías
const preVacio = () => ({ rDia: hoyIso(), rHasta: hoyIso(), rHora: '', rQuien: '', rTexto: '', rMotivo: '' });
const esPre = t => t === 'retiro' || t === 'ausencia' || t === 'compra';
// Retiro y Ausencia viven adentro de Aviso como formularios ya armados: forma(b) dice cuál está elegido
const forma = b => (b.tipo === 'aviso' && esPre(b.forma) ? b.forma : null);
function entrarForma(b, v) {
  const antes = forma(b);
  b.forma = v;
  if (!antes) Object.assign(b, preVacio());
  b.familias = [];
  destPorDefecto(b);
}
// Retiro y Ausencia no se eligen: el tipo ya sabe a quién va (lo decide Gestión). La familia suma la docente de cada hijo.
const clavePre = b => (forma(b) === 'retiro' ? 'retiro' : forma(b) === 'compra' ? 'compra' : U.rol === 'familia' ? 'ausFam' : 'ausPer');
function destPorDefecto(b) {
  const secs = rut(clavePre(b)).map(s => ({ tipo: 'seccion', s }));
  b.dests = U.rol === 'familia' ? [...new Set(b.rHijos)].map(g => ({ tipo: 'docente', grupo: g })).concat(secs) : secs;
}
// El Mensaje de la familia: elige de qué se trata (su docente, una consulta general o un pago) y llega a quien corresponde
function destinosFamilia() {
  const f = S.familia(U.familia);
  const llega = k => 'Le llega a ' + unirY(rut(k).map(secTxt));
  const otros = al => docentesAula(al.grupo).slice(1).map(d => ({ d, u: USUARIOS.find(x => x.nombre === d.n && x.rol === 'docente') })).filter(x => x.u)
    .map(({ d, u }) => ({ tipo: 'docente', grupo: al.grupo, id: u.id, nom: d.n, sub: `${d.sub} · ${grupoPorId(al.grupo).nombre}`, av: avIni(d.n, 40, 'redondo') }));
  return [...f.alumnos.flatMap(al => [{ tipo: 'docente', grupo: al.grupo, nom: grupoPorId(al.grupo).docente, sub: `Docente de ${al.nombre} · ${grupoPorId(al.grupo).nombre}`, av: avIni(grupoPorId(al.grupo).docente, 40, 'redondo') }, ...otros(al)]),
    { tipo: 'tema', t: 'consulta', nom: 'Consulta general', sub: llega('consulta'), av: ficha('T', 40, ICONO.edificio) },
    { tipo: 'tema', t: 'pago', nom: 'Pagos y cuotas', sub: llega('pago'), av: ficha('T', 40, ICONO.pagos) }];
}
const mismoDest = (a, b) => a.tipo === b.tipo && (a.tipo !== 'docente' || (a.grupo === b.grupo && (a.id || null) === (b.id || null))) && (a.tipo !== 'tema' || a.t === b.t) && (a.tipo !== 'seccion' || a.s === b.s);
// Lo que elige la familia, ya repartido: la docente, o cada sección que recibe ese tema
const repartir = ds => ds.flatMap(d => (d.tipo === 'tema' ? rut(d.t).map(s => ({ tipo: 'seccion', s, t: d.t })) : [d]));
function dibujarNuevoFamilia(b) {
  const f = S.familia(U.familia);
  if (b.eligiendo) {
    const html = `<div class="form pub-form">
      <div class="barra-arriba"><h2 style="margin:0;font-size:22px;font-weight:900">Para</h2><small class="cab-sub" style="margin-top:-8px">Podés elegir más de uno</small></div>
      <div class="lista" style="gap:6px">${destinosFamilia().map(d => `<button class="rk-fila" data-acc="nvf-dest" data-t="${d.tipo}" data-g="${d.grupo || ''}" data-id="${d.id || ''}" data-v="${d.t || ''}">${d.av}<span class="rk-txt"><b>${esc(d.nom)}</b><small>${esc(d.sub)}</small></span>${b.dests.some(x => mismoDest(d, x)) ? `<span class="rk-estado bien">${ICONO.check}Elegido</span>` : ''}</button>`).join('')}</div>
      <div class="barra-abajo"><button class="boton boton-primario" data-acc="nv-listo">${ICONO.check} Listo${b.dests.length > 1 ? ` · ${b.dests.length} destinatarios` : ''}</button></div>
    </div>`;
    const m = capaActual && capaActual.querySelector('.modal');
    if (m) { m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = 0; } else abrirHoja(html);
    return;
  }
}
function enviarNuevoFamilia(b) {
  const f = S.familia(U.familia);
  const foco = k => { const i = capaActual.querySelector(`[data-campo="${k}"]`); if (i) i.focus(); };
  if (forma(b)) return enviarPre(b);
  if (esBoletin(b)) return enviarBoletinPedido(b);
  if (!linkPendiente()) return;
  if (!b.titulo.trim()) { toast('Falta el asunto'); foco('titulo'); return; }
  if (!b.texto.trim()) { toast('Falta el mensaje'); foco('texto'); return; }
  if (!b.dests.length) { toast('Elegí de qué se trata'); return; }
  // Un mensaje por destinatario, del mismo lote: cada uno responde por su lado
  const adj = pendAdj.pub.length ? { adjuntos: pendAdj.pub.slice() } : {};
  const lote = 'l' + Date.now().toString(36);
  const todos = repartir(b.dests);
  let id = null;
  for (const dt of todos) {
    const grupo = dt.tipo === 'docente' ? dt.grupo : f.alumnos[0].grupo;
    const x = S.nuevaConsulta({ de: 'familia', familia: f.id, grupo, ...(dt.id ? { docenteId: dt.id } : {}), destino: dt.tipo === 'docente' ? 'docente' : dt.s, avisoId: null, tema: dt.t === 'pago' ? 'pago' : dt.tipo === 'docente' ? 'clase' : 'otro', asunto: b.titulo.trim().slice(0, 60), texto: b.texto.trim(), prioridad: 'info', lote, ...adj });
    if (!x) { toast('Los adjuntos pesan demasiado para la demo. Probá con menos o más livianos.', 3600); return; }
    id = id || x;
  }
  pendAdj.pub = [];
  cerrarHoja(true); sonar('sello'); vibrar('exito');
  vista.recien = id; irA('pendientes');
  toast(todos.length > 1 ? `Tus ${todos.length} mensajes quedaron arriba de todo en tu Bandeja. Te avisamos cuando respondan.` : 'Tu mensaje quedó arriba de todo en tu Bandeja. Te avisamos cuando respondan.', 3600);
}

// Manda un Retiro o una Ausencia: queda como aviso pre armado para quienes se eligió
function enviarPre(b) {
  const fam = U.rol === 'familia', aus = forma(b) === 'ausencia';
  const foco = k => { const i = capaActual.querySelector(`[data-campo="${k}"]`); if (i) i.focus(); };
  if (!linkPendiente()) return;
  if (forma(b) === 'compra') return enviarCompra(b, foco);
  if (aus && !fam && !b.rMotivo && (recetaB(b).motivo || []).length) { b.panel = null; b.hojaMod = 'info'; b.fechaRecien = true; b.previa = false; dibujarPublicar(); toast('Elegí el motivo'); return; }
  if (!b.rDia) { toast(aus ? 'Falta desde cuándo' : 'Falta el día'); foco('rDia'); return; }
  if (aus && b.rHasta && b.rHasta < b.rDia) { toast('Hasta tiene que ser el mismo día o después'); foco('rHasta'); return; }
  if (aus && !b.rMotivo) { toast('Elegí el motivo'); return; }
  if (!aus && b.rDia < hoyIso()) { toast('Elegí un día de hoy en adelante'); foco('rDia'); return; }
  if (!aus && !b.rHora) { toast('Falta la hora'); foco('rHora'); return; }
  if (!aus && !b.rQuien.trim()) { toast('Falta quién lo retira'); foco('rQuien'); return; }
  destPorDefecto(b);
  const dests = b.dests.slice();
  if (!dests.length) { toast('Nadie recibe esto todavía. Lo define Gestión.'); return; }
  let datos;
  if (fam) {
    const f = S.familia(U.familia);
    const al = f.alumnos.filter(x => b.rHijos.includes(x.grupo)).map(x => ({ nombre: x.nombre, grupo: x.grupo }));
    if (!al.length) { toast(aus ? 'Elegí quién falta' : 'Elegí a quién retiran'); return; }
    datos = { familia: f.id, alumnos: al, alumno: unirY(al.map(x => x.nombre)), grupo: al[0].grupo };
  } else datos = { familia: null, autorId: U.id, autor: U.nombre, alumnos: [], alumno: '', grupo: null };
  const adj = pendAdj.pub.length ? { adjuntos: pendAdj.pub.slice() } : {};
  const id = S.nuevoRetiro({ clase: aus ? 'ausencia' : 'retiro', ...datos, dia: b.rDia, hora: aus ? '' : b.rHora || '', ...(aus && b.rHasta && b.rHasta > b.rDia ? { hasta: b.rHasta } : {}), quien: aus ? '' : b.rQuien.trim(), texto: aus ? b.rTexto.trim() : '', ...(aus ? { motivo: b.rMotivo } : {}), dests, ...adj });
  if (!id) { toast('Los adjuntos pesan demasiado para la demo. Probá con menos o más livianos.', 3600); return; }
  pendAdj.pub = [];
  cerrarHoja(true); sonar('sello'); vibrar('exito');
  vista.recien = id; irA('pendientes');
  const r = S.retiro(id);
  toast(`Listo. ${quienesPre(r)} ya lo ${dests.length > 1 ? 'tienen' : 'tiene'}.`);
}

function enviarCompra(b, foco) {
  if (!b.rDia || b.rDia < hoyIso()) { toast('Elegí para cuándo'); foco('rDia'); return; }
  if (!b.rTexto.trim()) { toast('Falta qué hace falta'); foco('rTexto'); return; }
  destPorDefecto(b);
  const dests = b.dests.slice();
  if (!dests.length) { toast('Nadie recibe esto todavía. Lo define Gestión.'); return; }
  const adj = pendAdj.pub.length ? { adjuntos: pendAdj.pub.slice() } : {};
  const id = S.nuevoRetiro({ clase: 'compra', familia: null, autorId: U.id, autor: U.nombre, alumnos: [], alumno: '', grupo: null, dia: b.rDia, hora: '', quien: '', texto: b.rTexto.trim(), dests, ...adj });
  if (!id) { toast('Los adjuntos pesan demasiado para la demo. Probá con menos o más livianos.', 3600); return; }
  pendAdj.pub = [];
  cerrarHoja(true); sonar('sello'); vibrar('exito');
  vista.recien = id; irA('pendientes');
  const r = S.retiro(id);
  toast(enPlazo(r) ? `Listo. ${quienesPre(r)} ya lo tiene.` : `Le llegó a ${quienesPre(r)}, pero con menos de 10 días hábiles no se puede aprobar.`, 3600);
}

function abrirNuevo() {
  if (U.rol === 'familia') return abrirNuevoFamilia();
  abrirPublicar();
  Object.assign(borrador, { unificado: true, paraVacio: false, eligiendo: false, busca: '', panel: null, soloTarea: false, tipo: 'aviso', familias: [], equipo: [], alc: U.rol === 'docente' ? { tipo: 'grupo', id: grupoActivo() } : { tipo: 'todos' }, vence: '', tareaOn: false, tareaTitulo: '', tareaTexto: '', tareaVence: '', eligiendoTarea: null, tareaExistente: null, vinculo: null, venceHora: '', destacado: false, dias: [], turnoMin: '15', entrega: 'hecho', plantilla: null, docs: [], forma: null, conEquipo: false, sinFam: false, famTocado: false, reunion: false, reserva: false, sala: null, fin: '', eligiendoPre: false, preFiltro: null, previa: false, verResp: false, eligiendoFecha: false, hojaMod: null, verCal: false, tramo: undefined, esEvento: true, dia: hoyIso(), hora: proximaMedia() });
  if (!puede('aviso')) borrador.tipo = 'consulta';
  dibujarPublicar();
}
// Una sola pantalla para componer, para todo el personal. La docente escribe a su grupo;
// Dirección y Administración, a todo el colegio, a un nivel, a un grupo o a algunas familias.
// Una tarea también puede ir a alguien del equipo.
const famsDeNivel = n => S.estado().familias.filter(f => f.alumnos.some(x => grupoPorId(x.grupo).nivel === n));
function famsDelAlc(b) {
  const a = b.alc;
  if (a.tipo === 'grupo') return famsDeGrupo(a.id);
  if (a.tipo === 'nivel') return famsDeNivel(a.id);
  return S.estado().familias;
}
const nombreAlU = f => `${(U.rol === 'docente' ? f.alumnos.filter(x => U.grupos.includes(x.grupo)) : f.alumnos).map(x => x.nombre).join(', ')} ${apellido(f)}`;
const equipoU = () => USUARIOS.filter(u => u.rol !== 'familia' && u.id !== U.id);
function paraDe(b) {
  // Al armar un prearmado: Boletín va siempre a los docentes del grupo; un aviso, a quien elija Gestión o a quien elija quien lo manda
  if (b.prearmar && b.prearmar.fija) return { uno: 'Los docentes del grupo', sub: 'Cada uno su área · Completar legajo', av: ficha('T', 40, ICONO.grupo), enviar: '', fijo: true };
  if (b.prearmar && b.tipo === 'aviso' && b.sinFam && !b.equipo.length && !b.familias.length) return { uno: 'Lo elige quien lo manda', sub: 'Opcional', av: ficha('T', 40, ICONO.grupo), enviar: '' };
  if (b.tipo === 'aviso' && b.reserva && !forma(b) && !b.reunion && b.sinFam && !b.equipo.length) return { uno: 'Nadie más', sub: 'Opcional · a quién le avisa la reserva', av: ficha('T', 40, ICONO.grupo), enviar: '' };
  if (b.tipo === 'aviso' && !forma(b) && !esBoletin(b) && b.sinFam && !b.equipo.length) return { uno: 'Elegí a quién', sub: 'Familias o personas del equipo', av: ficha('T', 40, ICONO.grupo), enviar: '…' };
  // Familias y personas del equipo en el mismo aviso
  if (b.tipo === 'aviso' && !forma(b) && b.equipo.length && !b.sinFam && !esBoletin(b)) {
    const f = paraDe({ ...b, equipo: [] }), us = b.equipo.map(id => USUARIOS.find(u => u.id === id)), eq = us.length === 1 ? us[0].nombre : `${us.length} del equipo`;
    return { uno: `${f.uno} y ${eq}`, sub: `${f.sub} · ${us.map(u => u.nombre).join(', ')}`, av: f.av, enviar: `${f.enviar} y ${eq}` };
  }
  if (forma(b)) {
    // Retiro y Ausencia: va solo, a la docente (si es de la familia) y a la sección que lo recibe
    const ns = b.dests.map(nomDest);
    const sub = U.rol === 'familia' ? b.dests.map(d => (d.tipo === 'docente' ? `Docente de ${grupoPorId(d.grupo).nombre}` : secTxt(d.s))).join(' · ')
      : b.dests.map(d => gentes(d.s)).join(', ');
    return { uno: unirY(ns), sub, av: ficha('T', 40, ICONO.grupo), enviar: unirY(ns), fijo: true };
  }
  if (U.rol === 'familia') {
    const ds = destinosFamilia().filter(x => b.dests.some(y => mismoDest(x, y)));
    if (!ds.length) return { uno: 'Elegí de qué se trata', sub: 'Tu docente, una consulta general o un pago', av: ficha('T', 40, ICONO.grupo), enviar: '…' };
    if (ds.length === 1) return { uno: ds[0].nom, sub: ds[0].sub, av: ds[0].av, enviar: ds[0].nom };
    const nombres = unirY(ds.map(d => d.nom));
    const cabe = nombres.length <= 24;
    return { uno: cabe ? nombres : `${ds.length} destinatarios`, sub: (cabe && ds.filter(d => d.tipo === 'docente').map(d => d.sub).join(' · ')) || ds.map(d => d.nom).join(', '), av: ficha('T', 40, ICONO.grupo), enviar: cabe ? nombres : `${ds.length} destinatarios` };
  }
  if (esBoletin(b) && (b.docs || []).length) {
    const ds = b.docs;
    return { uno: ds.length === 1 ? ds[0] : `${ds.length} docentes`, sub: ds.length === 1 ? 'Su parte de cada alumno' : ds.map(nomCorto).join(', '), av: avIni(ds[0], 40, 'redondo'), enviar: ds.length === 1 ? ds[0] : `${ds.length} docentes` };
  }
  if (esBoletin(b)) {
    const ds = docentesPedido(b), n = ds.length, txt = `${n} ${n === 1 ? 'docente' : 'docentes'}`;
    const nom = b.alc.tipo === 'todos' ? 'Todo el colegio' : b.alc.tipo === 'nivel' ? nivelPorId(b.alc.id).nombre : grupoPorId(b.alc.id).nombre;
    return { uno: `${nom} · ${txt}`, sub: n > 6 ? 'Cada uno su área' : ds.map(nomCorto).join(', '), av: ficha('T', 40, b.alc.tipo === 'todos' ? ICONO.edificio : ICONO.grupo), enviar: txt };
  }
  if (b.equipo.length) {
    const us = b.equipo.map(id => USUARIOS.find(u => u.id === id));
    return { uno: us.length === 1 ? us[0].nombre : `${us.length} personas del equipo`, sub: us.length === 1 ? 'Equipo · ' + us[0].cargo : us.map(u => u.nombre).join(', '), av: avIni(us[0].nombre, 40, 'redondo'), enviar: us.length === 1 ? us[0].nombre : `${us.length} personas` };
  }
  if (b.familias.length) {
    const el = b.familias.map(id => S.familia(id));
    const uno = el.length === 1 ? nombreAlU(el[0]) : el.length + ' familias';
    return { uno, sub: el.length === 1 ? el[0].nombre : el.slice(0, 3).map(nombreAlU).join(', ') + (el.length > 3 ? ' y ' + (el.length - 3) + ' más' : ''), av: avIni(el[0].nombre, 40, 'redondo'), enviar: uno };
  }
  if (b.prearmar && b.tipo !== 'aviso') return { uno: 'Lo elige quien la pide', sub: 'Opcional', av: ficha('T', 40, ICONO.grupo), enviar: '' };
  const n = famsDelAlc(b).length;
  if (U.rol === 'docente') return { uno: 'Todo el grupo', sub: `${grupoPorId(b.alc.id).nombre} · ${n} familias`, av: ficha('T', 40, ICONO.grupo), enviar: 'todo el grupo' };
  if (b.alc.tipo === 'todos') return { uno: 'Todo el colegio', sub: `${n} familias`, av: ficha('T', 40, ICONO.edificio), enviar: 'todo el colegio' };
  const nom = b.alc.tipo === 'nivel' ? nivelPorId(b.alc.id).nombre : grupoPorId(b.alc.id).nombre;
  return { uno: nom, sub: `${b.alc.tipo === 'nivel' ? 'Nivel' : 'Grupo'} · ${n} familias`, av: ficha('T', 40, ICONO.grupo), enviar: nom };
}
// "Qué hay que hacer": elegida una prearmada, queda como pastilla adentro del campo y lo escrito sigue al lado.
// Si no, debajo aparecen las prearmadas que coinciden con lo que se va escribiendo
const FIJOS = { ausencia: 'Mi ausencia', reunion: 'Reunión', reserva: 'Reserva' };
const fijosDe = b => (b.tipo !== 'aviso' || b.prearmar || U.rol === 'familia' ? [] : ['ausencia', 'reunion', ...(puede('reservar') && S.salas().length ? ['reserva'] : [])].filter(k => puede('p:f-' + k)));
const nomFijo = k => preFijoDe(k).nombre || FIJOS[k];
// El resto del título al lado de la pastilla: en Reunión, "Reunión de ..."; en Reserva, para qué
const tituloFijo = (b, resto) => (b.fijo === 'reunion' ? `Reunión ${resto}`.trim() : resto.trim());
function campoTitulo(b, ph) {
  if (b.fijo && b.tipo === 'aviso') {
    const resto = b.fijo === 'reunion' ? b.titulo.replace(/^Reuni[oó]n\s*/i, '') : b.titulo;
    const quita = `<button type="button" class="opcion sel" data-acc="nv-fijo-quitar" aria-label="Quitar ${esc(nomFijo(b.fijo))}">${esc(nomFijo(b.fijo))}${ICONO.cerrar}</button>`;
    return `<label class="campo"><span class="campo-pre">${quita}${b.fijo === 'ausencia' ? '' : `<input data-campo="tituloResto" maxlength="60" placeholder="${b.fijo === 'reserva' ? 'Para qué (opcional)' : 'Agregá un detalle (opcional)'}" aria-label="${esc(ph)}" value="${esc(resto)}">`}</span></label>`;
  }
  const p = (b.tipo === 'tramite' || b.tipo === 'aviso') && b.plantilla ? prePorId(b.plantilla) : null;
  if (p) {
    const resto = sinTildes(b.titulo).startsWith(sinTildes(p.nombre)) ? b.titulo.slice(p.nombre.length).trim() : b.titulo;
    return `<label class="campo"><span class="campo-pre"><button type="button" class="opcion sel" data-acc="nv-pre-quitar" aria-label="Quitar ${esc(p.nombre)}">${esc(p.nombre)}${ICONO.cerrar}</button><input data-campo="tituloResto" maxlength="60" placeholder="Agregá un detalle (opcional)" aria-label="${esc(ph)}" value="${esc(resto)}"></span></label>`;
  }
  if (b.prearmar && b.prearmar.fija) return `<label class="campo"><input data-campo="titulo" readonly aria-label="${ph}" value="Boletín"></label>`;
  const ps = !b.prearmar && !forma(b) ? preDeTipo(b) : [];
  const fj = !forma(b) ? fijosDe(b) : [];
  const vis = new Set(ps.filter(p2 => coincidePre(p2, b.titulo)).slice(0, 3).map(p2 => p2.id));
  return `<label class="campo"><input data-campo="titulo" maxlength="80" placeholder="${ph}" aria-label="${ph}" value="${esc(b.titulo)}"></label>
    ${ps.length || fj.length ? `<div class="opciones" data-sug${b.titulo.trim() && vis.size ? '' : ' style="display:none"'}>${fj.map(k => `<button class="opcion" data-acc="nv-fijo" data-v="${k}">${esc(nomFijo(k))}</button>`).join('')}${ps.map(p2 => `<button class="opcion" data-acc="nv-pre" data-id="${p2.id}"${vis.has(p2.id) ? '' : ' style="display:none"'}>${esc(p2.nombre)}</button>`).join('')}${ps.length ? `<button class="ver-todos" data-acc="pre-todas">${fj.length ? 'Otros' : 'Ver todas'}</button>` : ''}</div>` : ''}`;
}
// El texto de un prearmado entra si el campo está vacío o tiene el de otro prearmado; lo que escribió la persona no se pisa
function ponerTextoPre(b, p) {
  const libre = !b.texto.trim() || b.texto === b.preTexto;
  if (libre) { b.texto = p.texto || ''; b.preTexto = b.texto; }
}
// Debajo del editor de un prearmado: quién lo usa (lo mismo que Gestión > Roles) y Borrar
// Las partes del prearmado: el mismo motor para todo; Gestión prende o apaga cada una
const sw = (acc, k, on, ico, txt, bloqueado) => `<button class="interruptor-fila" style="margin-bottom:8px" role="switch" aria-checked="${on}" data-acc="${acc}" data-k="${k}" data-sin-sonido${bloqueado ? ' disabled' : ''}>${(ICONO[ico] || ICONO.check).replace('<svg', '<svg width="20" height="20"')} ${txt}<span class="interruptor"><i></i></span></button>`;
function partesPre(b) {
  const av = b.tipo === 'aviso', rc = b.preReceta, base = b.prearmar.base;
  if (b.prearmar.fija) return '';
  const fechas = base === 'ausencia' ? '' : `<p class="etiqueta" style="margin:2px 2px 0">${av ? 'FECHA' : 'PARA CUÁNDO'}</p>
    <div class="seg">${[['obligatoria', 'Obligatoria'], ['opcional', 'Opcional'], ...(base === 'reserva' ? [] : [['no', 'Sin fecha']])].map(([v, t]) => `<button class="${rc.fecha === v ? 'sel' : ''}" data-acc="rc-fecha" data-v="${v}" aria-pressed="${rc.fecha === v}">${t}</button>`).join('')}</div>`;
  const partes = av ? [
    base === 'ausencia' ? '<p class="cab-sub" style="margin:0 2px;font-size:13px">Fecha: desde y hasta, por días.</p>' : '',
    base === 'reserva' ? '<p class="cab-sub" style="margin:0 2px;font-size:13px">Lugar: solo las salas del colegio.</p>' : base === 'ausencia' ? '' : sw('rc-sw', 'lugar', rc.lugar !== 'no', 'lugar', 'Lugar'),
    base === 'ausencia' || base === 'reserva' ? '' : sw('rc-sw', 'turnos', !!rc.turnos, 'reloj', 'Las personas eligen un horario'),
    base === 'ausencia' ? sw('rc-sw', 'motivo', !!(rc.motivo || []).length, 'mano', 'Motivo') : '',
    base === 'ausencia' && (rc.motivo || []).length ? `<label class="campo"><span>Opciones del motivo, separadas por coma</span><input data-campo="rcMotivos" maxlength="120" value="${esc(b.rcMotivos)}"></label>` : '',
    sw('rc-sw', 'adjuntos', rc.adjuntos !== false, 'clip', 'Adjuntos')
  ] : [sw('rc-sw', 'adjuntos', rc.adjuntos !== false, 'clip', 'Adjuntos'), sw('rc-sw', 'vincular', rc.vincular !== false, 'link', 'Vincular')];
  return `<p class="seccion">Partes</p>
    <p class="cab-sub" style="margin:-6px 2px 4px;font-size:13px">Lo que tiene el formulario al elegir ${av ? 'este aviso' : 'esta tarea'}.</p>
    ${fechas}${partes.join('')}`;
}
function editorPre(b, panel) {
  const av = b.tipo === 'aviso';
  const libre = av && !(b.sinFam && !b.familias.length && !b.equipo.length) && !panel ? `<div class="centro-chico"><button class="ver-todos" data-acc="pre-para-libre">Que lo elija quien lo manda</button></div>` : '';
  return `${b.prearmar.base ? '' : libre}${panel ? '' : partesPre(b)}<p class="seccion">${av ? 'Quién lo usa' : 'Quién la usa'}</p>
    <div class="opciones">${ROLES_PRE().map(([r, t]) => { const on = b.preRoles.includes(r); return `<button class="opcion ${on ? 'sel' : ''}" data-acc="pre-rol" data-v="${r}" aria-pressed="${on}">${on ? ICONO.check : ''}${t}</button>`; }).join('')}</div>
    ${b.prearmar.id && !b.prearmar.fija && !b.prearmar.base && !panel ? '<div class="centro-chico"><button class="ver-todos" data-acc="pre-borrar">Borrar</button></div>' : ''}
    ${b.prearmar.base ? '<p class="cab-sub" style="margin:0 2px;font-size:13px;text-align:center">Viene de fábrica: no se borra. Para que nadie lo use, apagá todos los roles.</p>' : ''}`;
}
// "Ver todas": todos los prearmados que puede usar la persona, con buscador y Avisos · Tareas arriba
function dibujarTodasPre(b) {
  const deja = tiposNuevo(b).map(([k]) => k);
  const tipos = [['aviso', 'Avisos'], ['tramite', 'Tareas']].filter(([t]) => (t === b.tipo || deja.includes(t)) && preDeTipo(b, t).length);
  const f = tipos.some(([t]) => t === b.preFiltro) ? b.preFiltro : b.tipo;
  const l = preDeTipo(b, f);
  const sub = p => p.texto || (p.fija ? 'Cada docente completa su área en el legajo' : 'Sin texto');
  const html = `<div class="form pub-form">
    <div class="barra-arriba">
    <h2 style="margin:0;font-size:22px;font-weight:900">Prearmados</h2>
    <label class="campo"><input data-nv-busca type="search" placeholder="Buscar" value="${esc(b.busca || '')}"></label></div>
    ${tipos.length > 1 ? `<div class="opciones">${tipos.map(([t, txt]) => `<button class="opcion ${f === t ? 'sel' : ''}" data-acc="pre-filtro" data-v="${t}" aria-pressed="${f === t}">${fichaTipo(t, 20)}${txt}</button>`).join('')}</div>` : ''}
    <div class="lista" style="gap:6px">${l.map(p => `<button class="rk-fila" data-acc="nv-pre" data-id="${p.id}" data-txt="${esc(sinTildes(p.nombre + ' ' + (p.texto || '')))}">${fichaTipo(f, 40)}<span class="rk-txt"><b>${esc(p.nombre)}</b><small>${esc(sub(p))}</small></span></button>`).join('')}</div>
    <p class="dia-vacio" data-nv-nada style="display:none">No hay ninguno con ese nombre.</p>
    <div class="barra-abajo">
      <button class="boton boton-secundario" data-acc="pre-todas-volver">${ICONO.atras} Volver</button></div>
  </div>`;
  const m = capaActual && capaActual.querySelector('.modal');
  if (m) { m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = 0; }
  else abrirHoja(html);
  filtrarPara();
}
// Los tipos que se eligen arriba. Desde el + del Inicio, el personal también puede pedir una Tarea
const tiposNuevo = b => (U.rol === 'familia' ? [['consulta', 'Mensaje'], ['aviso', 'Aviso']] : b.soloTarea ? [] : [['aviso', 'Aviso'], ['consulta', 'Mensaje'], ...(b.conTarea ? [['tramite', 'Tarea']] : [])])
  .filter(([k]) => puede(k === 'consulta' ? 'mensaje' : k === 'tramite' ? 'tarea' : 'aviso'));
function dibujarNuevo() {
  const b = borrador;
  const fam = U.rol === 'familia';
  if (fam && b.eligiendo) return dibujarNuevoFamilia(b);
  if (b.tipo !== 'tramite' && b.entrega === 'compra') b.entrega = 'hecho';
  if (b.tipo !== 'tramite' && b.tipo !== 'consulta' && b.tipo !== 'aviso' && b.equipo.length) b.equipo = [];
  if (b.eligiendo) return dibujarPara(b);
  if (b.eligiendoTarea === 'vinculo') return dibujarVincular(b);
  if (b.eligiendoTarea) return dibujarExistentes(b);
  if (b.eligiendoPre) return dibujarTodasPre(b);
  if (b.eligiendoSala) return dibujarSalasLista(b);
  if (b.previa) return dibujarPrevia(b);
  // Mi ausencia, Reunión y Reserva se eligen al escribir el título: fuera de Aviso no quedan
  if (b.fijo && (b.tipo !== 'aviso' || (b.fijo === 'ausencia' && !forma(b)))) { b.fijo = null; b.reunion = false; b.reserva = false; b.sala = null; }
  const pd = paraDe(b);
  // Con una reserva y nadie en el Para, el aviso es solo la reserva
  const rsv = b.tipo === 'aviso' && b.reserva && !forma(b) && !b.reunion && !b.prearmar && b.sinFam && !b.equipo.length;
  // Mi ausencia (personal) usa el mismo formulario que todo aviso: título, texto y la fila de fichas
  const ausP = forma(b) === 'ausencia' && !fam;
  // Retiro y Ausencia de la familia: su formulario ya armado
  const pre = !!forma(b) && !ausP;
  const tar = b.tipo === 'tramite';
  // La receta decide qué partes se ven: fecha, lugar, turnos, motivo, adjuntos, vincular
  const rcb = recetaB(b);
  // Pensado para el celular: arriba urgente y tipo, después a quién y lo que escribís.
  // Lo opcional vive en una fila de fichas que se abre solo si la usás; Enviar queda siempre a la vista.
  // Los mismos tipos para todos. La familia manda Mensaje o Aviso (su aviso es Retiro o Ausencia); el personal, Aviso, Tarea o Mensaje.
  // Adentro de Aviso, los formularios ya armados: la familia elige Retiro o Ausencia; el personal puede marcar Ausencia (la suya). Lo pre armado va sin Urgente
  const tipos = tiposNuevo(b);
  const bol = esBoletin(b);
  // Toda tarea es igual: quien la recibe la marca Hecha y quien la pidió la aprueba o pide corrección
  const formas = b.tipo !== 'aviso' || b.prearmar || !fam ? '' : fam
    ? `<div class="opciones" style="flex-wrap:nowrap">${[['retiro', 'Retiro'], ['ausencia', 'Ausencia']].map(([v, t]) => `<button class="opcion ${forma(b) === v ? 'sel' : ''}" data-acc="nv-forma" data-v="${v}" aria-pressed="${forma(b) === v}" style="flex:1 1 0;min-width:0;justify-content:center">${esc(t)}</button>`).join('')}</div>`
    : `<div class="opciones">${[['ausencia', 'Mi ausencia'], ['reunion', 'Reunión']].map(([v, t]) => { const on = v === 'reunion' ? !!b.reunion && !forma(b) : v === 'reserva' ? !!b.reserva && !forma(b) : forma(b) === v; return `<button class="opcion ${on ? 'sel' : ''}" data-acc="nv-forma" data-v="${v}" aria-pressed="${on}">${on ? ICONO.check : ''}${t}</button>`; }).join('')}</div>`;
  const para = pd.fijo ? `<div class="rk-fila" style="cursor:default">${pd.av}<span class="rk-txt"><b>${esc(pd.uno)}</b><small>${tar ? 'Quién la hace' : 'Para'} · ${esc(pd.sub)}</small></span></div>`
    : `<button class="rk-fila" data-acc="nv-para">${pd.av}<span class="rk-txt"><b>${esc(pd.uno)}</b><small>${tar ? 'Quién la hace' : 'Para'} · ${esc(pd.sub)}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`;
  const ph = { aviso: [b.prearmar ? 'Nombre' : 'Asunto', b.prearmar ? 'Texto (quien lo manda puede cambiarlo)' : 'Lo que tienen que saber'], tramite: [b.prearmar ? 'Nombre de la tarea' : 'Asunto', b.prearmar ? 'Detalle (opcional)' : 'Lo que tienen que saber'], consulta: ['Asunto', fam ? 'Lo que querés decir' : 'Lo que tienen que saber'] }[b.tipo] || ['', ''];
  // Fichas de opciones: muestran lo elegido y abren su panel
  const ic = k => ICONO[k];
  const nAdj = pendAdj.pub.length;
  // Todas las fichas entran en una sola línea: el clip va sin palabra (con la cantidad si hay) y la fecha, corta
  // En Tarea (y en escritorio, donde sobra lugar) el clip lleva su palabra
  // Las tres fichas con ícono y texto, en el mismo orden en los tres: Adjuntar, la fecha y lo propio de cada uno
  const fichas = [['adj', ic('clip'), `Adjuntar${nAdj ? ' · ' + nAdj : ''}`, nAdj > 0, 'Adjuntar']];
  if (ausP) {
    fichas.push(['motivo', ic('mano'), b.rMotivo ? (motivosAus().find(([v]) => v === b.rMotivo) || [, 'Motivo'])[1] : 'Motivo', !!b.rMotivo]);
  } else if (b.tipo === 'aviso') {
    // Fecha y lugar van juntos; Respuesta se ve marcada solo si pide algo más que Enterado
    // La respuesta se elige en la vista previa; acá solo queda abierta para armar los turnos de Elegir horario
    // Un aviso prearmado guarda solo qué pide: la fecha y lo adjunto los pone quien lo manda
    if (b.prearmar) fichas.splice(0, fichas.length, ...(b.prearmar.base === 'ausencia' || b.prearmar.base === 'reserva' ? [] : [['pide', ic('mano'), PIDE[b.accion || 'enterado'], true]]));
  }
  if (b.tipo === 'tramite') {
    // Las mismas fichas que en Aviso: la fecha se ve igual y "Entrega" cambia el botón que ve quien la hace
    // Toda tarea se entrega como Hecho (el Boletín, completando el legajo): no hay nada que elegir
    // Al armar una prearmada la fecha es un plazo: vence a tantos días de cuando se pide
    if (b.prearmar) { fichas.length = 0; fichas.push(['plazo', ic('calendario'), b.prePlazo ? `${b.prePlazo} días` : 'Fecha', !!b.prePlazo]); }
    else fichas.push(['vinculo', ic('link'), 'Vincular', !!b.vinculo]);
  }
  // Mensaje no tiene fecha ni pedido: en lugar de un clip suelto, una fila ancha como los campos, con lo adjuntado debajo
  const msj = b.tipo === 'consulta';
  const adjMsj = () => `${pendAdj.pub.length < TOPE_ADJ.pub ? `<button class="campo-adj" data-acc="nv-panel" data-v="adj" aria-expanded="${b.panel === 'adj'}">${ICONO.clip}${nAdj ? 'Adjuntar otro' : 'Adjuntar archivo o link'}</button>` : ''}
    ${b.panel === 'adj' && pendAdj.pub.length < TOPE_ADJ.pub ? `<div class="dos-botones">${botonArchivo('pub', 'boton-secundario', 'Imagen o PDF')}<button class="boton boton-secundario" data-acc="pub-link">${ICONO.link} Link</button></div>
      ${b.linkAbierto ? `<label class="campo"><input data-campo="linkUrl" type="url" inputmode="url" placeholder="https://…" value="${esc(b.linkUrl)}"></label>
        <label class="campo"><input data-campo="linkNombre" maxlength="60" placeholder="Cómo se llama (opcional)" value="${esc(b.linkNombre)}"></label>
        <button class="boton boton-fantasma" data-acc="pub-link-ok">Agregar el link</button>` : ''}` : ''}
    ${filasPendientes('pub', true)}`;
  // En Aviso queda solo Adjuntar: una línea fina, como en Mensaje
  const adjLinea = msj || (b.tipo === 'aviso' && !b.prearmar && !ausP && !pre && fichas.length === 1 && fichas[0][0] === 'adj');
  const fila = adjLinea ? adjMsj() : `<div class="opciones" style="flex-wrap:nowrap;overflow-x:auto">${fichas.map(([k, i, t, sel, nom]) => `<button class="opcion ${sel || b.panel === k ? 'sel' : ''}" data-acc="nv-panel" data-v="${k}" aria-expanded="${b.panel === k}"${nom ? ` aria-label="${nom}${t ? ': ' + t : ''}"` : ''} style="flex:${t && fichas.length > 1 ? '1 1 auto' : '0 0 auto'};min-width:0;justify-content:center;padding:0 ${t ? 10 : 12}px;gap:4px;white-space:nowrap">${i}${esc(t)}</button>`).join('')}</div>`;
  const quitar = (k, t) => `<div class="centro-chico"><button class="ver-todos" data-acc="nv-quitar" data-v="${k}">${t}</button></div>`;
  // Los turnos de Elegir horario: días, de qué hora a qué hora y cuánto dura cada uno
  const agendaCfg = () => `${b.prearmar ? '' : b.dias.map((d, i) => `<div class="fila-2" style="grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) minmax(0,1fr) ${b.dias.length > 1 ? '28px' : ''};gap:8px;align-items:center">
          <label class="campo">${i ? '' : '<span>Día</span>'}<input type="date" data-ag="${i}" data-k="dia" value="${d.dia}" min="${hoyIso()}" aria-label="Día ${i + 1}"></label>
          <label class="campo">${i ? '' : '<span>Desde</span>'}<input type="time" data-ag="${i}" data-k="desde" value="${d.desde}" aria-label="Desde"></label>
          <label class="campo">${i ? '' : '<span>Hasta</span>'}<input type="time" data-ag="${i}" data-k="hasta" value="${d.hasta}" aria-label="Hasta"></label>
          ${b.dias.length > 1 ? (i ? `<button class="boton-icono quitar" data-acc="ag-quitar" data-i="${i}" aria-label="Quitar este día">${ICONO.cerrar}</button>` : '<span></span>') : ''}</div>`).join('')}
        <div class="opciones" style="flex-wrap:nowrap">${['10', '15', '20', '30'].map(m => `<button class="opcion ${String(b.turnoMin) === m ? 'sel' : ''}" data-acc="pub" data-k="turnoMin" data-v="${m}" style="flex:1 1 0;min-width:0;justify-content:center">${m} min</button>`).join('')}</div>
        ${b.prearmar ? '' : `<div class="centro-chico"><button class="ver-todos" data-acc="ag-mas">${icoChico(ICONO.mas)}Otro día</button></div>`}`;
  const paneles = {
    adj: () => adjuntosAviso(b),
    fecha: () => `${b.accion === 'agendar' ? agendaCfg() : `<div class="fila-2" style="grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) minmax(0,1fr)"><label class="campo"><span>Día</span><input type="date" data-campo="dia" value="${b.dia}" min="${hoyIso()}"${b.sala ? ' data-sala-dia' : ''}></label>
      <label class="campo"><span>Desde</span><input type="time" data-campo="hora" value="${b.hora}"${b.sala ? ' data-sala-hora' : ''}></label>
      <label class="campo"><span>Hasta</span><input type="time" data-campo="fin" value="${b.fin || ''}" placeholder="Opcional"${b.sala ? ' data-sala-fin' : ''}></label></div>`}
      ${b.tipo === 'aviso' && !b.prearmar && rcb.lugar !== 'no' ? campoDonde(b) : ''}
      ${b.sala && b.accion !== 'agendar' ? elegirEnSala(b) : ''}
      ${b.sala || (!rcb.turnos && b.accion !== 'agendar') ? '' : `<button class="interruptor-fila" role="switch" aria-checked="${b.accion === 'agendar'}" data-acc="nv-turnos" data-sin-sonido>${ICONO.reloj.replace('<svg', '<svg width="20" height="20"')} Las personas eligen un horario<span class="interruptor"><i></i></span></button>
      ${b.accion === 'agendar' ? '' : '<p class="cab-sub" style="margin:-4px 2px 0;font-size:13px">Para reuniones o entrevistas: se arman turnos y cada persona elige el suyo para reunirse contigo.</p>'}`}`,
    ausfecha: () => `<div class="fila-2"><label class="campo"><span>Desde</span><input type="date" data-campo="rDia" value="${b.rDia}"></label>
      <label class="campo"><span>Hasta</span><input type="date" data-campo="rHasta" value="${b.rHasta || b.rDia}" min="${b.rDia}"></label></div>
      <label class="campo" style="opacity:.5"><input disabled placeholder="Dónde · no aplica en una ausencia" aria-label="Dónde (no aplica en una ausencia)"></label>`,
    motivo: () => `<div class="opciones" style="flex-wrap:nowrap">${motivosAus().map(([v, t]) => { const on = b.rMotivo === v; return `<button class="opcion ${on ? 'sel' : ''}" data-acc="nv-motivo" data-v="${v}" aria-pressed="${on}" style="flex:1 1 0;min-width:0;justify-content:center">${esc(t)}</button>`; }).join('')}</div>`,
    pide: () => `<div class="opciones" style="flex-wrap:nowrap">${Object.entries(PIDE).filter(([v]) => v !== (b.accion || 'enterado')).map(([v, t]) => `<button class="opcion" data-acc="nv-pide" data-v="${v}" style="flex:1 1 0;min-width:0;justify-content:center;padding:0 6px">${t}</button>`).join('')}</div>
      <p class="cab-sub" style="margin:0 2px;font-size:13px;text-align:center">Es el botón que le aparece a la gente: «${CTA_TXT[b.accion || 'enterado']}».</p>
      ${b.accion === 'agendar' ? agendaCfg() : ''}`,
    tarea: () => `<label class="campo"><input data-campo="tareaTitulo" maxlength="70" placeholder="Qué hay que hacer" value="${esc(b.tareaTitulo)}"></label>
      <label class="campo"><textarea data-campo="tareaTexto" maxlength="400" rows="2" style="min-height:0" placeholder="Descripción" aria-label="Descripción de la tarea">${esc(b.tareaTexto || '')}</textarea></label>
      <label class="campo"><span>Para cuándo</span><input type="date" data-campo="tareaVence" value="${b.tareaVence || (b.esEvento && b.dia) || b.vence}" min="${hoyIso()}"></label>
      <div class="centro-chico" style="gap:20px;flex-wrap:wrap"><button class="ver-todos" data-acc="nv-tex-abrir" data-v="aviso">Usar una tarea que ya existe</button><button class="ver-todos" data-acc="nv-quitar" data-v="tarea">Sin tarea</button></div>`,
    vence: () => `<div class="fila-2"><label class="campo"><span>Día</span><input type="date" data-campo="vence" value="${b.vence}" min="${minVence(b)}"></label>
      <label class="campo"><span>Hora</span><input type="time" data-campo="venceHora" value="${esc(b.venceHora || '')}"></label></div>`,
    plazo: () => `<div class="opciones" style="flex-wrap:nowrap">${[3, 5, 10, 15].map(n => `<button class="opcion ${b.prePlazo === n ? 'sel' : ''}" data-acc="pre-plazo" data-v="${n}" style="flex:1 1 0;min-width:0;justify-content:center">${n} días</button>`).join('')}</div>${b.prePlazo ? quitar('plazo', 'Que la elija quien la pide') : ''}`
  };
  // Una tarea que ya existe se adjunta tal cual: se ve como ficha, no se copia en los campos
  // En Aviso, la tarea que ya existe va adentro del aviso. En Tarea, lo vinculado (un aviso u otra tarea) queda como ficha debajo
  const tex = b.tipo === 'aviso' && b.tareaExistente && S.estado().tareas.find(x => x.id === b.tareaExistente);
  if (tex && b.panel === 'tarea') b.panel = null;
  const vin = tar && b.vinculo ? fichaVinculo(b.vinculo) : '';
  const panel = !pre && b.panel && paneles[b.panel] ? paneles[b.panel]() : '';
  // Fecha y lugar: una ficha propia debajo del texto, como la de Para. Su panel se abre justo debajo
  // Lo mismo en Mi ausencia (desde y hasta) y en Tarea (para cuándo)
  const kFecha = pre || (rcb.fecha === 'no' && !ausP) ? null : b.tipo === 'aviso' && !ausP && !b.prearmar ? 'fecha' : ausP ? 'ausfecha' : tar && !b.prearmar ? 'vence' : null;
  const conFecha = !!kFecha;
  const lugarF = b.sala && S.sala(b.sala) ? S.sala(b.sala).nombre : (b.lugar || '').trim();
  const nDias = (x, y) => Math.round((deIso(y) - deIso(x)) / 864e5) + 1;
  const turnos = b.accion === 'agendar' && b.dias && b.dias.length;
  const [tF, sF] = kFecha === 'fecha' && turnos ? [`${cap(fDiaLargo(b.dias[0].dia))}${b.dias.length > 1 ? ` y ${b.dias.length - 1} día${b.dias.length > 2 ? 's' : ''} más` : ` · ${b.dias[0].desde} a ${b.dias[0].hasta}`}`, `Turnos de ${b.turnoMin || 15} min${lugarF ? ' · ' + lugarF : ''}`]
    : kFecha === 'fecha' ? [b.esEvento ? cap(fDiaLargo(b.dia)) + (b.hora ? ' · ' + b.hora + (b.fin && b.fin > b.hora ? ' a ' + b.fin : '') : '') : 'Fecha y lugar', b.esEvento ? lugarF || (rcb.lugar === 'no' ? '' : 'Sin lugar') : rcb.fecha === 'opcional' ? 'Opcional' : 'Elegí la fecha y la hora']
    : kFecha === 'ausfecha' ? (b.rHasta && b.rHasta > b.rDia ? [`Del ${fDiaCorto(b.rDia)} al ${fDiaCorto(b.rHasta)}`, `${nDias(b.rDia, b.rHasta)} días`] : [cap(fDiaLargo(b.rDia)), 'Todo el día'])
    : kFecha === 'vence' ? (b.vence ? [cap(fDiaLargo(b.vence)) + (b.venceHora ? ' · hasta las ' + b.venceHora : ''), 'Fecha límite'] : ['Para cuándo', rcb.fecha === 'opcional' ? 'Opcional' : 'Elegí la fecha límite']) : ['', ''];
  const tarjetaFecha = !conFecha ? '' : `<button class="rk-fila" data-acc="nv-panel" data-v="${kFecha}" aria-expanded="${b.panel === kFecha}">${ficha('T', 40, ICONO.calendario)}<span class="rk-txt"><b>${esc(tF)}</b><small>${esc(sF)}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`;
  const urg = b.prioridad === 'urgente';
  // Información adicional: el mismo módulo para todo; muestra solo las partes que tiene cada caso
  const conInfo = !pre && !b.prearmar;
  const partes = [ausP && (rcb.motivo || []).length ? 'motivo' : null, rcb.adjuntos !== false || nAdj ? 'adj' : null, tar && rcb.vincular !== false ? 'vincular' : null].filter(Boolean);
  const motTxt = b.rMotivo ? (motivosAus().find(([v]) => v === b.rMotivo) || [, ''])[1] : '';
  const vinTxt = !b.vinculo ? '' : b.vinculo.tipo === 'persona' || b.vinculo.tipo === 'grupo' ? nomVinculo(b.vinculo) : ((b.vinculo.tipo === 'aviso' ? S.aviso(b.vinculo.id) : S.tarea(b.vinculo.id)) || {}).titulo || '';
  const hechos = [ausP && motTxt ? 'Motivo: ' + motTxt : '', nAdj ? (nAdj === 1 ? '1 adjunto' : `${nAdj} adjuntos`) : '', tar && vinTxt ? 'Vinculada a ' + vinTxt : ''].filter(Boolean);
  const ofrece = partes.map(k => ({ motivo: 'motivo', adj: 'archivo o link', vincular: 'vincular' })[k]).join(', ');
  const tarjetaInfo = !conInfo || !partes.length ? '' : `<button class="rk-fila" data-acc="nv-mod" data-v="info">${ficha('T', 40, ICONO.clip)}<span class="rk-txt"><b>${hechos.length ? esc(hechos.join(' · ')) : 'Información adicional'}</b><small>${hechos.length ? 'Información adicional' : esc(cap(ofrece))}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`;
  if (conInfo && b.hojaMod === 'info') {
    const tope = pendAdj.pub.length < TOPE_ADJ.pub;
    const archivo = (accept, ico, t) => `<label class="boton boton-secundario" style="cursor:pointer;flex:1 1 0;min-width:0;padding:0 8px">${ico} ${t}<input type="file" accept="${accept}" data-adj="pub" hidden></label>`;
    const sec = {
      motivo: () => `<p class="etiqueta" style="margin:2px 2px 0">MOTIVO</p>${paneles.motivo()}`,
      adj: () => `<p class="etiqueta" style="margin:2px 2px 0">ADJUNTOS</p>
        ${tope ? `<div style="display:flex;gap:8px">${archivo('image/*', ICONO.imagen, 'Foto')}${archivo('application/pdf', ICONO.clip, 'Archivo')}<button class="boton boton-secundario" data-acc="pub-link" style="flex:1 1 0;min-width:0;padding:0 8px">${ICONO.link} Link</button></div>
        <p class="cab-sub" style="margin:0 2px;font-size:13px">Sumá una foto, un PDF o un link a una página (hasta ${TOPE_ADJ.pub}). Quien lo recibe los ve como una fila que toca para abrir.</p>` : `<p class="cab-sub" style="margin:0 2px;font-size:13px">Ya están los ${TOPE_ADJ.pub}. Quitá uno para sumar otro.</p>`}
        ${b.linkAbierto ? `<label class="campo"><input data-campo="linkUrl" type="url" inputmode="url" placeholder="https://…" value="${esc(b.linkUrl)}"></label>
          <label class="campo"><input data-campo="linkNombre" maxlength="60" placeholder="Cómo se llama (opcional)" value="${esc(b.linkNombre)}"></label>
          <button class="boton boton-fantasma" data-acc="pub-link-ok">Agregar el link</button>` : ''}
        ${filasPendientes('pub', true)}`,
      vincular: () => `<p class="etiqueta" style="margin:2px 2px 0">VINCULAR</p>
        ${b.vinculo ? fichaVinculo(b.vinculo) : `<button class="rk-fila" data-acc="nv-panel" data-v="vinculo">${ficha('T', 40, ICONO.link)}<span class="rk-txt"><b>Vincular</b><small>Un aviso, una tarea, un grupo o una persona</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`}`
    };
    const hi = `<div class="form pub-form">
      <h2 style="margin:0;font-size:22px;font-weight:900">Información adicional</h2>
      ${partes.map(k => sec[k]()).join('')}
      <div class="barra-abajo"><button class="boton boton-primario" data-acc="mod-listo">${ICONO.check} Listo</button></div>
    </div>`;
    const m1 = capaActual && capaActual.querySelector('.modal');
    if (m1) { const y = m1.scrollTop; m1.innerHTML = '<div class="hoja-asa"></div>' + hi; m1.scrollTop = b.fechaRecien ? 0 : y; b.fechaRecien = false; }
    else abrirHoja(hi);
    return;
  }
  if (b.eligiendoFecha && conFecha) {
    const tit = { fecha: 'Fecha y lugar', ausfecha: 'Fechas de la ausencia', vence: 'Para cuándo' }[kFecha];
    const hf = `<div class="form pub-form">
      <h2 style="margin:0;font-size:22px;font-weight:900">${tit}</h2>
      ${paneles[kFecha]()}
      ${rcb.fecha === 'opcional' && (kFecha === 'fecha' ? b.esEvento : kFecha === 'vence' && b.vence) ? `<div class="centro-chico"><button class="ver-todos" data-acc="fecha-quitar">${kFecha === 'vence' ? 'Sin fecha límite' : 'Sin fecha'}</button></div>` : ''}
      <div class="barra-abajo"><button class="boton boton-primario" data-acc="fecha-listo">${ICONO.check} Listo</button></div>
    </div>`;
    const m0 = capaActual && capaActual.querySelector('.modal');
    if (m0) { const y = m0.scrollTop; m0.innerHTML = '<div class="hoja-asa"></div>' + hf; m0.scrollTop = b.fechaRecien ? 0 : y; b.fechaRecien = false; }
    else abrirHoja(hf);
    return;
  }
  const imps = fam || pre || ausP || b.prearmar ? [] : [...(b.tipo === 'aviso' ? [['destacado', 'Destacado']] : []), ...(puede('urgente') ? [['urgente', 'Urgente']] : [])];
  const impSel = urg ? 'urgente' : b.tipo === 'aviso' && b.destacado ? 'destacado' : 'normal';
  const importancia = imps.length ? `<div class="seg" style="flex:0 1 auto">${imps.map(([k, t]) => `<button class="${impSel === k ? 'sel' : ''}" data-acc="nv-imp" data-v="${k}" aria-pressed="${impSel === k}" style="display:flex;align-items:center;justify-content:center;gap:5px;padding:0 12px${impSel === k && k === 'urgente' ? ';background:var(--error);color:#fff' : ''}">${(k === 'urgente' ? ICONO.alerta : ICONO.estrella).replace('<svg', '<svg width="18" height="18" style="flex-shrink:0"')}${t}</button>`).join('')}</div>` : '';
  const html = `<div class="form pub-form">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px"><h2 style="margin:0;font-size:22px;font-weight:900">${b.prearmar ? (b.tipo === 'aviso' ? (b.prearmar.id ? 'Aviso prearmado' : 'Nuevo aviso prearmado') : (b.prearmar.id ? 'Tarea prearmada' : 'Nueva tarea prearmada')) : b.soloTarea ? 'Nueva tarea' : 'Nuevo'}</h2>
      ${importancia}</div>
    ${tipos.length ? `<div class="seg">${tipos.map(([k, t]) => `<button class="${b.tipo === k ? 'sel' : ''}" data-acc="pub" data-k="tipo" data-v="${k}" style="display:flex;align-items:center;justify-content:center;gap:6px">${tipos.length < 4 ? fichaTipo(k, 20) : ''}${t}</button>`).join('')}</div>` : ''}
    ${formas}
    ${pre ? `${para}${formPre(b, adjMsj)}` : `${campoTitulo(b, ph[0])}
    ${ausP ? `<label class="campo"><textarea data-campo="rTexto" maxlength="240" placeholder="${ph[1]}" aria-label="${ph[1]}">${esc(b.rTexto)}</textarea></label>`
      : `<label class="campo"><textarea data-campo="texto" maxlength="600" placeholder="${ph[1]}" aria-label="${ph[1]}">${esc(b.texto)}</textarea></label>`}
    <p class="etiqueta" style="margin:6px 2px -4px">DETALLES</p>
    ${b.prearmar && b.prearmar.base ? '' : para}
    ${tarjetaFecha}${conFecha && b.panel === kFecha ? panel : ''}
    ${conInfo ? tarjetaInfo : fila}
    ${tex ? adjunta(tex) : ''}${conInfo ? '' : vin}
    ${(conFecha && b.panel === kFecha) || (adjLinea && b.panel === 'adj') ? '' : panel}${bol && !panel ? '<div class="centro-chico"><button class="ver-todos" data-acc="bol-diseno">Ver cómo lo completan</button></div>' : ''}${b.prearmar ? editorPre(b, panel) : ''}`}
    <div class="barra-abajo">
      ${b.prearmar ? `<button class="boton boton-primario" data-acc="pub-enviar">${ICONO.check} Guardar</button>` : conPrevia(b) ? `<button class="boton boton-primario" data-acc="nv-previa">${ICONO.ojo || ''} Ver cómo queda</button>` : rsv ? `<button class="boton boton-primario" data-acc="pub-enviar">${ICONO.check} Reservar</button>` : conPrevia(b) ? `<button class="boton boton-primario" data-acc="nv-previa">${ICONO.ojo || ''} Ver cómo queda</button>` : `<button class="boton boton-primario" data-acc="pub-enviar"${urg ? ' style="background:var(--error);color:#fff;box-shadow:inset 0 -4px 0 rgba(0,0,0,.18)"' : ''}>${ICONO.enviar} Enviar${urg ? ' urgente' : ''} a ${esc(pd.enviar)}</button>`}</div>
  </div>`;
  const abierta = capaActual && capaActual.querySelector('.pub-form');
  if (abierta) { const m = capaActual.querySelector('.modal'); const y = m.scrollTop; m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = y; }
  else abrirHoja(html);
  const sg = capaActual && capaActual.querySelector('[data-sug]');
  if (sg && sg.style.display !== 'none') unaLinea(sg);
  const sl = capaActual && capaActual.querySelector('[data-salas]');
  if (sl && sl.style.display !== 'none') mostrarSalas(b.lugar);
}
// Qué tiene que hacer la familia con el aviso: tres verbos del mismo criterio, en una sola fila.
const PIDE = { enterado: 'Confirma', confirmar: 'Asiste', autorizar: 'Autoriza', agendar: 'Agenda' };
// "15/12 9:00": la fecha elegida entra en la ficha sin agrandar la fila
const fechaCorta = (dia, hora) => { const [, m, d] = (dia || '').split('-'); return `${+d}/${+m}${hora ? ' ' + hora.replace(/^0/, '') : ''}`; };
// La tarea existente adjunta: su ficha, su título y su descripción; la X la saca
function adjunta(t) {
  return `<div class="rk-fila">${fichaTipo('tramite', 40)}<span class="rk-txt"><b>${esc(t.titulo)}</b><small>${esc(t.texto || 'Tarea que ya existe')}</small></span><button class="boton-icono quitar" data-acc="nv-tex-quitar" aria-label="Quitar la tarea">${ICONO.cerrar}</button></div>`;
}
// Retiro y Ausencia pre armados: (familia) qué hijos, día y hora, dos líneas para escribir y adjuntar como en Mensaje
function formPre(b, adj) {
  if (forma(b) === 'compra') return `<label class="campo"><span>Para cuándo</span><input type="date" data-campo="rDia" value="${b.rDia}" min="${hoyIso()}"></label>
    <label class="campo"><textarea data-campo="rTexto" maxlength="240" rows="2" style="min-height:0" placeholder="Qué hace falta&#10;Cantidad, detalle" aria-label="Qué hace falta">${esc(b.rTexto)}</textarea></label>
    ${adj()}`;
  const aus = forma(b) === 'ausencia';
  const f = U.rol === 'familia' ? S.familia(U.familia) : null;
  const hijos = f && f.alumnos.length > 1 ? `<div class="opciones" style="flex-wrap:nowrap">${f.alumnos.map(x => { const on = b.rHijos.includes(x.grupo); return `<button class="opcion ${on ? 'sel' : ''}" data-acc="nv-hijo" data-v="${x.grupo}" aria-pressed="${on}" style="flex:1 1 0;min-width:0;justify-content:center">${on ? ICONO.check : ''}${esc(x.nombre)}</button>`; }).join('')}</div>` : '';
  const [k, ph, et] = aus ? ['rTexto', 'Detalle (opcional)&#10;Algo más que quieras contar', 'Detalle'] : ['rQuien', 'Quién lo retira&#10;Algo más, si hace falta', 'Quién lo retira'];
  const mot = aus ? `<div class="campo"><span>Motivo</span><div class="opciones" style="flex-wrap:nowrap">${motivosAus().map(([v, t]) => { const on = b.rMotivo === v; return `<button class="opcion ${on ? 'sel' : ''}" data-acc="nv-motivo" data-v="${v}" aria-pressed="${on}" style="flex:1 1 0;min-width:0;justify-content:center">${esc(t)}</button>`; }).join('')}</div></div>` : '';
  return `${hijos}
    ${mot}
    ${aus ? `<div class="fila-2"><label class="campo"><span>Desde</span><input type="date" data-campo="rDia" value="${b.rDia}"></label>
      <label class="campo"><span>Hasta</span><input type="date" data-campo="rHasta" value="${b.rHasta || b.rDia}" min="${b.rDia}"></label></div>`
    : `<div class="fila-2"><label class="campo"><span>Día</span><input type="date" data-campo="rDia" value="${b.rDia}" min="${hoyIso()}"></label>
      <label class="campo"><span>Hora</span><input type="time" data-campo="rHora" value="${esc(b.rHora)}"></label></div>`}
    <label class="campo"><textarea data-campo="${k}" maxlength="240" rows="2" style="min-height:0" placeholder="${ph}" aria-label="${et}">${esc(b[k])}</textarea></label>
    ${adj()}`;
}
// Lo vinculado a una tarea: un aviso, otra tarea, una persona del equipo o un grupo de alumnos
const nomUsr = id => (USUARIOS.find(x => x.id === id) || {}).nombre || '';
const vinculoT = v => (v.tipo === 'persona' || v.tipo === 'grupo' ? { vinculo: { tipo: v.tipo, id: v.id } } : {});
const nomVinculo = v => (v.tipo === 'persona' ? nomUsr(v.id) : grupoPorId(v.id).nombre);
const datoVinculo = t => (t.vinculo && (t.vinculo.tipo === 'persona' ? nomUsr(t.vinculo.id) : grupoPorId(t.vinculo.id)) ? `<div class="det-dato"><i>${ICONO.link}</i>Sobre ${esc(nomVinculo(t.vinculo))}${t.vinculo.tipo === 'grupo' ? ` · ${S.alumnos(t.vinculo.id).length} alumnos` : ''}</div>` : '');
function fichaVinculo(v) {
  if (v.tipo === 'persona' || v.tipo === 'grupo') {
    const per = v.tipo === 'persona';
    return `<div class="rk-fila">${per ? avIni(nomUsr(v.id), 40, 'redondo') : ficha('T', 40, ICONO.grupo)}<span class="rk-txt"><b>${esc(nomVinculo(v))}</b><small>${per ? 'Persona vinculada' : `Grupo vinculado · ${S.alumnos(v.id).length} alumnos`}</small></span><button class="boton-icono quitar" data-acc="nv-vin-quitar" aria-label="Quitar lo vinculado">${ICONO.cerrar}</button></div>`;
  }
  const x = v.tipo === 'aviso' ? S.aviso(v.id) : S.tarea(v.id);
  if (!x) return '';
  return `<div class="rk-fila">${fichaTipo(v.tipo === 'aviso' ? 'aviso' : 'tramite', 40)}<span class="rk-txt"><b>${esc(x.titulo)}</b><small>${v.tipo === 'aviso' ? 'Aviso vinculado' : 'Tarea vinculada'}</small></span><button class="boton-icono quitar" data-acc="nv-vin-quitar" aria-label="Quitar lo vinculado">${ICONO.cerrar}</button></div>`;
}
function avisosParaVincular() {
  const l = avisosTodos();
  if (U.rol !== 'docente') return l;
  return l.filter(a => a.alcance.tipo === 'todos' || gruposDeAlcance(a.alcance).some(g => U.grupos.includes(g)));
}
function dibujarVincular(b) {
  const fila = (acc, t, x, sub) => `<button class="rk-fila" data-acc="nv-vin" data-t="${t}" data-id="${x.id}" data-txt="${esc((x.titulo + ' ' + (x.texto || '')).toLowerCase())}">${fichaTipo(t === 'aviso' ? 'aviso' : 'tramite', 40)}<span class="rk-txt"><b>${esc(x.titulo)}</b><small>${esc(sub)}</small></span></button>`;
  const avs = avisosParaVincular(), ts = tareasExistentes();
  const html = `<div class="form pub-form">
    <div class="barra-arriba">
    <h2 style="margin:0;font-size:22px;font-weight:900">Vincular</h2>
    <label class="campo"><input data-nv-busca type="search" placeholder="Buscar" value="${esc(b.busca || '')}"></label></div>
    <p class="seccion" style="margin:4px 2px 0">Grupos de alumnos</p>
    <div class="lista" style="gap:6px">${GRUPOS.filter(g => U.rol !== 'docente' || U.grupos.includes(g.id)).map(g => `<button class="rk-fila" data-acc="nv-vin" data-t="grupo" data-id="${g.id}" data-txt="${esc(g.nombre.toLowerCase())}">${ficha('T', 40, ICONO.grupo)}<span class="rk-txt"><b>${esc(g.nombre)}</b><small>${S.alumnos(g.id).length} alumnos</small></span></button>`).join('')}</div>
    <p class="seccion" style="margin:4px 2px 0">Personas</p>
    <div class="lista" style="gap:6px">${equipoU().map(u => `<button class="rk-fila" data-acc="nv-vin" data-t="persona" data-id="${u.id}" data-txt="${esc((u.nombre + ' ' + u.cargo).toLowerCase())}">${avIni(u.nombre, 40, 'redondo')}<span class="rk-txt"><b>${esc(u.nombre)}</b><small>${esc(u.cargo)}</small></span></button>`).join('')}</div>
    <p class="seccion" style="margin:4px 2px 0">Avisos</p>
    <div class="lista" style="gap:6px">${avs.map(a => fila('nv-vin', 'aviso', a, textoAlcance(a.alcance))).join('') || '<p class="dia-vacio">No hay avisos.</p>'}</div>
    <p class="seccion" style="margin:4px 2px 0">Tareas</p>
    <div class="lista" style="gap:6px">${ts.map(t => fila('nv-vin', 'tarea', t, t.texto || 'Sin descripción')).join('') || '<p class="dia-vacio">Todavía no hay tareas.</p>'}</div>
    <p class="dia-vacio" data-nv-nada style="display:none">No hay nada con ese nombre.</p>
    <div class="barra-abajo">
      <button class="boton boton-secundario" data-acc="nv-tex-volver">${ICONO.atras} Volver</button></div>
  </div>`;
  const m = capaActual && capaActual.querySelector('.modal');
  if (m) { m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = 0; }
  else abrirHoja(html);
  filtrarPara();
}
// Usar una tarea que ya existe: se adjunta la misma tarea y se manda a quienes elegiste ahora
function tareasExistentes() {
  const vistas = new Set();
  return S.tareasPara(U).slice().reverse().filter(t => t.titulo && t.entrega !== 'boletin' && !vistas.has(t.titulo.trim().toLowerCase()) && vistas.add(t.titulo.trim().toLowerCase()));
}
function dibujarExistentes(b) {
  const ts = tareasExistentes();
  const html = `<div class="form pub-form">
    <div class="barra-arriba">
    <h2 style="margin:0;font-size:22px;font-weight:900">Usar una tarea</h2>
    <label class="campo"><input data-nv-busca type="search" placeholder="Buscar tarea" value="${esc(b.busca || '')}"></label></div>
    <div class="lista" style="gap:6px">${ts.map(t => `<button class="rk-fila" data-acc="nv-tex" data-id="${t.id}" data-txt="${esc((t.titulo + ' ' + (t.texto || '')).toLowerCase())}">${fichaTipo('tramite', 40)}<span class="rk-txt"><b>${esc(t.titulo)}</b><small>${esc(t.texto || 'Sin descripción')}</small></span></button>`).join('') || '<p class="dia-vacio">Todavía no hay tareas para reusar.</p>'}</div>
    <p class="dia-vacio" data-nv-nada style="display:none">No hay tareas con ese nombre.</p>
    <div class="barra-abajo">
      <button class="boton boton-secundario" data-acc="nv-tex-volver">${ICONO.atras} Volver</button></div>
  </div>`;
  const m = capaActual && capaActual.querySelector('.modal');
  if (m) { m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = 0; }
  else abrirHoja(html);
  filtrarPara();
}
// Selector de destinatarios: buscador, "Todo el grupo" y una fila por familia
function dibujarPara(b) {
  const doc = U.rol === 'docente';
  // Por alumno: cursos o docentes, nunca familias
  const bol = esBoletin(b), docsBol = bol ? docentesBol(GRUPOS_BOL) : null;
  const marca = (sel, t = 'Elegida') => (sel ? `<span class="rk-estado bien">${ICONO.check}${t}</span>` : '');
  const nada = !b.familias.length && !b.equipo.length && !(bol && b.docs.length);
  const varios = doc && U.grupos.length > 1;
  const fams = doc ? (varios ? S.estado().familias.filter(f => f.alumnos.some(x => U.grupos.includes(x.grupo))) : famsDeGrupo(b.alc.id)) : S.estado().familias;
  // En Aviso, las familias (todo el grupo, un nivel o algunas) y el equipo se suman
  const mix = b.tipo === 'aviso' && !forma(b) && !bol;
  const famTodo = mix ? !b.sinFam && !b.familias.length : nada;
  const todoSel = famTodo && (doc || b.alc.tipo === 'todos');
  const todo = doc
    ? `${U.grupos.length > 1 ? `<div class="opciones">${U.grupos.map(g => `<button class="opcion ${b.alc.id === g ? 'sel' : ''}" data-acc="nv-alc" data-t="grupo" data-v="${g}">${esc(grupoPorId(g).nombre)}</button>`).join('')}</div>` : ''}
      <button class="rk-fila" data-acc="nv-todo">${ficha('T', 40, ICONO.grupo)}<span class="rk-txt"><b>Todo el grupo</b><small>${esc(grupoPorId(b.alc.id).nombre)} · ${famsDeGrupo(b.alc.id).length} familias</small></span>${marca(todoSel, 'Elegido')}</button>`
    : `<button class="rk-fila" data-acc="nv-todo">${ficha('T', 40, ICONO.edificio)}<span class="rk-txt"><b>Todo el colegio</b><small>${bol ? docsBol.length + ' docentes' : fams.length + ' familias'}</small></span>${marca(todoSel, 'Elegido')}</button>
      <p class="seccion" style="margin:4px 2px 0">Un nivel o un grupo</p>
      <div class="opciones">${[...NIVELES.map(n => ['nivel', n.id, n.nombre]), ...GRUPOS.map(g => ['grupo', g.id, g.nombre])].map(([t, id, nom]) => `<button class="opcion ${famTodo && b.alc.tipo === t && b.alc.id === id ? 'sel' : ''}" data-acc="nv-alc" data-t="${t}" data-v="${id}">${esc(nom)}</button>`).join('')}</div>`;
  const soloEq = forma(b) === 'ausencia';
  // Por alumno: los docentes, cada uno con sus áreas y cursos
  const areasDe = n => unirY([...new Set(GRUPOS_BOL.flatMap(g => Object.entries(AREAS_GRUPO[g]).filter(([, q]) => q === n).map(([a]) => AREAS[a])))]);
  const equipo = bol ? `<p class="seccion" style="margin:4px 2px 0">O algunos docentes${b.docs.length ? ` <b>${b.docs.length}</b>` : ''}</p>
    <div class="lista" style="gap:6px">${docsBol.slice().sort((x, y) => x.localeCompare(y)).map(n => `<button class="rk-fila" data-acc="nv-doc" data-id="${esc(n)}" data-txt="${esc((n + ' ' + areasDe(n)).toLowerCase())}">${avIni(n, 40, 'redondo')}<span class="rk-txt"><b>${esc(n)}</b><small>${esc(areasDe(n))}</small></span>${marca(b.docs.includes(n))}</button>`).join('')}</div>`
    : b.tipo === 'tramite' || soloEq || mix || (b.conEquipo && b.tipo === 'consulta') ? `<p class="seccion" style="margin:4px 2px 0">${soloEq ? 'Del equipo' : 'O alguien del equipo'}${b.equipo.length ? ` <b>${b.equipo.length}</b>` : ''}</p>
    <div class="lista" style="gap:6px">${equipoU().map(u => `<button class="rk-fila" data-acc="nv-eq" data-id="${u.id}" data-txt="${esc((u.nombre + ' ' + u.cargo).toLowerCase())}">${avIni(u.nombre, 40, 'redondo')}<span class="rk-txt"><b>${esc(u.nombre)}</b><small>${esc(u.cargo)}</small></span>${marca(b.equipo.includes(u.id))}</button>`).join('')}</div>` : '';
  // Un espacio entero: las mismas de Oficina (tus espacios y lo que tienen adentro). Elige a todas sus personas
  const esps = soloEq || bol || !puede('espacios') ? [] : espaciosParaElegir();
  const espHtml = esps.length ? `<p class="seccion" style="margin:4px 2px 0">O un espacio entero</p>
    <div class="opciones">${esps.map(([id, ids]) => `<button class="opcion ${ids.every(x => b.equipo.includes(x)) ? 'sel' : ''}" data-acc="nv-esp" data-id="${id}">${esc(nombreEsp(id))} · ${ids.length}</button>`).join('')}</div>` : '';
  const listo = mix && b.equipo.length ? `Listo · ${paraDe(b).uno}` : nada ? 'Listo' : bol ? `Listo · ${b.docs.length} ${b.docs.length === 1 ? 'docente' : 'docentes'}` : soloEq ? `Listo · ${b.equipo.length} ${b.equipo.length === 1 ? 'persona' : 'personas'}` : b.equipo.length ? `Listo · ${b.equipo.length} ${b.equipo.length === 1 ? 'persona' : 'personas'}` : `Listo · ${b.familias.length} ${b.familias.length === 1 ? 'familia' : 'familias'}`;
  const html = `<div class="form pub-form">
    <div class="barra-arriba">
    <h2 style="margin:0;font-size:22px;font-weight:900">${b.tipo === 'tramite' ? 'Quién la hace' : 'Para'}</h2>
    <label class="campo"><input data-nv-busca type="search" placeholder="Buscar por nombre o apellido" value="${esc(b.busca || '')}"></label></div>
    ${soloEq ? '' : todo}
    ${espHtml}
    ${equipo}
    ${soloEq || bol ? '' : `<p class="seccion" style="margin:4px 2px 0">O algunas familias${b.familias.length ? ` <b>${b.familias.length}</b>` : ''}</p>
    <div class="lista" style="gap:6px">${fams.map(f => `<button class="rk-fila" data-acc="nv-fam" data-id="${f.id}" data-txt="${esc((nombreAlU(f) + ' ' + f.nombre).toLowerCase())}">${avIni(f.nombre, 40, 'redondo')}<span class="rk-txt"><b>${esc(nombreAlU(f))}</b><small>${esc(f.nombre)}${doc && !varios ? '' : ' · ' + esc([...new Set(f.alumnos.filter(x => !doc || U.grupos.includes(x.grupo)).map(x => grupoPorId(x.grupo).nombre))].join(', '))}</small></span>${marca(b.familias.includes(f.id))}</button>`).join('')}</div>`}
    <p class="dia-vacio" data-nv-nada style="display:none">No hay nadie con ese nombre.</p>
    <div class="barra-abajo">
      <button class="boton boton-primario" data-acc="nv-listo">${ICONO.check} ${listo}</button></div>
  </div>`;
  const m = capaActual && capaActual.querySelector('.modal');
  if (m) { const y = m.scrollTop; m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = y; }
  else abrirHoja(html);
  filtrarPara();
}
// Tus espacios y los de adentro, cada uno con las personas del equipo que tienen cuenta (sin vos)
function idsEsp(id) {
  const ns = cuentaEsp(id).per;
  return equipoU().filter(u => ns.includes(u.nombre)).map(u => u.id);
}
const espaciosParaElegir = () => todoMio().map(id => [id, idsEsp(id)]).filter(([, ids]) => ids.length);
function filtrarPara() {
  const q = (borrador.busca || '').trim().toLowerCase();
  const filas = capaActual ? [...capaActual.querySelectorAll('[data-acc="nv-fam"], [data-acc="nv-eq"], [data-acc="nv-doc"], [data-acc="nv-tex"], [data-acc="nv-vin"], .lista > [data-acc="nv-pre"], .lista > [data-acc="nv-sala-lista"]')] : [];
  let n = 0;
  for (const f of filas) { const ok = !q || (f.dataset.acc === 'nv-pre' || f.dataset.acc === 'nv-sala-lista' ? f.dataset.txt.includes(sinTildes(q)) : f.dataset.txt.includes(q)); f.style.display = ok ? '' : 'none'; if (ok) n++; }
  const nada = capaActual && capaActual.querySelector('[data-nv-nada]');
  if (nada) nada.style.display = n > 0 ? 'none' : '';
}
document.addEventListener('input', ev => { if (ev.target.matches && ev.target.matches('[data-nv-busca]')) { borrador.busca = ev.target.value; filtrarPara(); } });
// En Aviso, familias y equipo van juntos. Si nadie tocó las familias, elegir a alguien del equipo deja solo al equipo (como siempre);
// después, tocar Todo el grupo (o un nivel, o algunas familias) las suma
const mixPara = b => b.tipo === 'aviso' && !forma(b) && !esBoletin(b);
function antesDeEquipo(b) { if (!mixPara(b)) { b.familias = []; return; } if (!b.equipo.length && !b.famTocado && !b.familias.length) b.sinFam = true; }
function despuesDeEquipo(b) { if (mixPara(b) && !b.equipo.length && !b.familias.length && !(b.paraVacio && !b.famTocado)) b.sinFam = false; }
// Al dejar Reunión sin haber elegido a nadie, el Para vuelve a ser el de siempre
// ---------- Reserva de sala: la sala, el día y de qué hora a qué hora. Si está ocupada, se ven los huecos libres ----------
const finDefecto = h => { const [x, y] = (h || '09:00').split(':').map(Number), t = Math.min(x * 60 + y + 60, 23 * 60); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
// Los bloques libres del día: se toca el primero y el último. Lo ocupado y lo que ya pasó no aparece
// Dónde: una sala, que queda como pastilla adentro del campo y se reserva, o un lugar escrito.
// Las salas aparecen recién al tocar el campo: una o dos y "Ver todas", en una sola línea
function campoDonde(b) {
  const sx = b.sala && S.sala(b.sala);
  if (sx) return `<label class="campo"><span class="campo-pre"><button type="button" class="opcion sel" data-acc="nv-sala" data-v="${sx.id}" aria-label="Quitar ${esc(sx.nombre)}">${ICONO.lugar}${esc(sx.nombre)}${ICONO.cerrar}</button></span></label>`;
  const salas = puede('reservar') ? S.salas() : [];
  return `<label class="campo"><input data-campo="lugar" maxlength="60" placeholder="Dónde (opcional)" aria-label="Dónde" value="${esc(b.lugar)}"></label>
    ${salas.length ? `<div class="opciones" data-salas${b.verSalas ? '' : ' style="display:none"'}>${salas.map(x => `<button class="opcion" data-acc="nv-sala" data-v="${x.id}" data-txt="${esc(sinTildes(x.nombre))}">${ICONO.lugar}${esc(x.nombre)}</button>`).join('')}<button class="ver-todos" data-acc="nv-ver-salas">Ver todas</button></div>` : ''}`;
}
// Las salas al tocar Dónde: las que coinciden con lo escrito, dos como mucho, y "Ver todas"
function mostrarSalas(txt) {
  const c = capaActual && capaActual.querySelector('[data-salas]');
  if (!c) return;
  const q = sinTildes(txt || '').trim();
  let n = 0;
  c.querySelectorAll('[data-acc="nv-sala"]').forEach(x => { const ok = !q || q.split(/\s+/).some(w => x.dataset.txt.split(/\s+/).some(y => y.startsWith(w))); x.style.display = ok ? '' : 'none'; if (ok) n++; });
  c.style.display = n || !q ? '' : 'none';
  // Todas en una línea junto a Ver todas; si no entran, queda una sola y el link dice Otras
  const ver = c.querySelector('[data-acc="nv-ver-salas"]');
  if (ver) ver.textContent = 'Ver todas';
  const vis = [...c.querySelectorAll('[data-acc="nv-sala"]')].filter(x => x.style.display !== 'none');
  if (ver && vis.length > 1 && ver.offsetTop > vis[0].offsetTop) { vis.slice(1).forEach(x => { x.style.display = 'none'; }); ver.textContent = 'Otras'; }
}
document.addEventListener('focusin', ev => { if (ev.target.matches && ev.target.matches('[data-campo="lugar"]')) mostrarSalas(ev.target.value); });
document.addEventListener('input', ev => { if (ev.target.matches && ev.target.matches('[data-campo="lugar"]')) mostrarSalas(ev.target.value); });
document.addEventListener('focusout', ev => {
  if (!(ev.target.matches && ev.target.matches('[data-campo="lugar"]'))) return;
  const c = capaActual && capaActual.querySelector('[data-salas]');
  if (!c || (ev.relatedTarget && c.contains(ev.relatedTarget))) return;
  setTimeout(() => { const i = capaActual && capaActual.querySelector('[data-campo="lugar"]'); const c2 = capaActual && capaActual.querySelector('[data-salas]'); if (c2 && document.activeElement !== i && !borrador.verSalas) c2.style.display = 'none'; }, 200);
});
// "Ver todas": las salas en una lista con buscador, igual que los prearmados
function dibujarSalasLista(b) {
  const html = `<div class="form pub-form">
    <div class="barra-arriba">
    <h2 style="margin:0;font-size:22px;font-weight:900">Salas</h2>
    <label class="campo"><input data-nv-busca type="search" placeholder="Buscar" value="${esc(b.busca || '')}"></label></div>
    <div class="lista" style="gap:6px">${S.salas().map(x => `<button class="rk-fila" data-acc="nv-sala-lista" data-v="${x.id}" data-txt="${esc(sinTildes(x.nombre))}">${ficha('T', 40, ICONO.lugar)}<span class="rk-txt"><b>${esc(x.nombre)}</b><small>Se reserva de ${x.abre} a ${x.cierra}</small></span></button>`).join('')}</div>
    <p class="dia-vacio" data-nv-nada style="display:none">No hay ninguna con ese nombre.</p>
    <div class="barra-abajo">
      <button class="boton boton-secundario" data-acc="salas-lista-volver">${ICONO.atras} Volver</button></div>
  </div>`;
  const m = capaActual && capaActual.querySelector('.modal');
  if (m) { m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = 0; }
  else abrirHoja(html);
  filtrarPara();
}
// El primer horario libre del día (desde ahora si es hoy), del largo pedido o lo que quepa
function primerLibre(sx, dia, dur) {
  const ahora = dia === hoyIso() ? new Date().getHours() * 60 + new Date().getMinutes() : 0;
  const h = S.libresDe(sx.id, dia).map(([x, y]) => [Math.max(aMin(x), Math.ceil(ahora / sx.bloque) * sx.bloque), aMin(y)]).find(([x, y]) => y - x >= Math.min(dur, sx.bloque));
  return h ? [h[0], Math.min(h[0] + dur, h[1])] : null;
}
// Con una sala: los próximos días hábiles, Ver calendario (cualquier fecha) y los horarios del día, con lo elegido marcado
function elegirEnSala(b) {
  const sx = S.sala(b.sala), sel = b.hora && b.fin && b.fin > b.hora ? { desde: b.hora, hasta: b.fin } : null;
  return `<div class="lista">${diaSala(sx, b.dia, sel, 'nv-bloque', false, true)}</div>`;
}
// La próxima media hora de hoy (hasta las 23:30): la hora que trae Nuevo de entrada
const proximaMedia = () => { const d = new Date(), m = Math.min(Math.ceil((d.getHours() * 60 + d.getMinutes() + 1) / 30) * 30, 23 * 60 + 30); return aHora(m); };
// Cambiar de día con una sala: queda elegido el primer horario libre de una hora
function salaEnDia(b, dia) {
  b.dia = dia; b.hora = ''; b.fin = ''; b.tramo = undefined;
  const l = primerLibre(S.sala(b.sala), dia, 60);
  if (l) { b.hora = aHora(l[0]); b.fin = aHora(l[1]); }
  else b.hora = dia === hoyIso() ? proximaMedia() : '09:00';
}
document.addEventListener('change', ev => {
  if (!(ev.target.matches && borrador.sala && ev.target.value)) return;
  if (ev.target.matches('[data-sala-dia]')) { salaEnDia(borrador, ev.target.value); dibujarPublicar(); }
  else if (ev.target.matches('[data-sala-fin]')) { const b = borrador; b.fin = ev.target.value; b.tramo = undefined; dibujarPublicar(); }
  else if (ev.target.matches('[data-sala-hora]')) { const b = borrador; b.hora = ev.target.value; b.fin = aHora(Math.min(aMin(b.hora) + 60, aMin(S.sala(b.sala).cierra))); b.tramo = undefined; dibujarPublicar(); }
});
// Libre u ocupada, y el primer horario libre de ese día para tocar
function libreSala(b) {
  const sx = S.sala(b.sala);
  if (!sx || !b.dia || !b.hora || !b.fin || b.fin <= b.hora) return '';
  if (b.hora < sx.abre || b.fin > sx.cierra) return `<small class="cab-sub" style="font-size:12px">${esc(sx.nombre)} se reserva de ${sx.abre} a ${sx.cierra}.</small>`;
  const c = S.chocaReserva(sx.id, b.dia, b.hora, b.fin);
  if (!c) return `<small class="cab-sub" style="font-size:12px">Libre.</small>`;
  const sug = primerLibre(sx, b.dia, aMin(b.fin) - aMin(b.hora));
  return `<small class="cab-sub" style="font-size:12px">Ocupada de ${c.desde} a ${c.hasta}${sug ? '' : '. Ese día no queda nada libre'}.</small>
    ${sug ? `<div class="opciones"><button class="opcion" data-acc="nv-libre" data-v="${aHora(sug[0])}|${aHora(sug[1])}">Libre de ${aHora(sug[0])} a ${aHora(sug[1])}</button></div>` : ''}`;
}
function revisarReserva(b) {
  const mal = t => { toast(t); b.panel = 'fecha'; dibujarPublicar(); return null; };
  if (!S.sala(b.sala)) { b.verSalas = true; b.panel = null; toast('Elegí la sala'); dibujarPublicar(); return null; }
  if (!b.dia) return mal('Elegí el día');
  if (!b.hora || !b.fin || b.fin <= b.hora) return mal('Elegí de qué hora a qué hora');
  const sx = S.sala(b.sala);
  if (b.hora < sx.abre || b.fin > sx.cierra) return mal(`${sx.nombre} se reserva de ${sx.abre} a ${sx.cierra}`);
  const c = S.chocaReserva(b.sala, b.dia, b.hora, b.fin);
  if (c) return mal(`${S.sala(b.sala).nombre} está ocupada de ${c.desde} a ${c.hasta}`);
  return { sala: b.sala, dia: b.dia, desde: b.hora, hasta: b.fin };
}
function sinReunionVacia(b) { if (b.paraVacio && !b.famTocado && !b.equipo.length && !b.familias.length) b.sinFam = false; b.paraVacio = false; }
const grupoDeFam = fid => (S.familia(fid).alumnos.find(x => U.grupos.includes(x.grupo)) || {}).grupo;
// ---------- Vista previa del aviso: así lo ve quien lo recibe, antes de enviarlo ----------
// Solo en Aviso común (no Retiro, Ausencia, Boletín, prearmados ni una reserva sola)
const conPrevia = b => U.rol !== 'familia' && !b.prearmar && (b.tipo === 'aviso' || b.tipo === 'tramite');
const reservaSola = b => b.tipo === 'aviso' && b.reserva && !b.reunion && !forma(b) && b.sinFam && !b.equipo.length;
function puedePrevia(b) {
  const comun = !forma(b) && !reservaSola(b);
  const foco = c => { const i = capaActual.querySelector(`[data-campo="${c}"]`); if (i) i.focus(); };
  if (b.tipo === 'aviso' && comun && b.sinFam && !b.equipo.length) { toast('Elegí a quién va'); return false; }
  if (comun && !b.titulo.trim()) { toast('Falta el asunto'); foco('titulo'); return false; }
  if (b.tipo === 'aviso' && comun && !b.texto.trim()) { toast('Falta el mensaje'); foco('texto'); return false; }
  if (b.tipo === 'tramite' && !b.prearmar && !esBoletin(b) && !faltaPlazo(b)) return false;
  return linkPendiente();
}
function dibujarPrevia(b) {
  const pd = paraDe(b), urg = b.prioridad === 'urgente', acc = b.accion || 'enterado';
  const aus = forma(b) === 'ausencia', tar = b.tipo === 'tramite', sola = reservaSola(b), comun = !aus && !tar && !sola;
  const dato = (i, t) => `<div class="det-dato"><i>${i}</i>${esc(t)}</div>`;
  const datos = [];
  if (aus) datos.push(dato(ICONO.calendario, b.rHasta && b.rHasta > b.rDia ? `Del ${fDiaCorto(b.rDia)} al ${fDiaCorto(b.rHasta)}` : cap(fDiaLargo(b.rDia))));
  else if (tar) { if (b.vence) datos.push(dato(ICONO.calendario, `Para el ${fDiaLargo(b.vence)}${b.venceHora ? ' · hasta las ' + b.venceHora : ''}`)); }
  else if (acc === 'agendar' && comun && b.dias && b.dias.length) {
    datos.push(dato(ICONO.calendario, b.dias.map(d => `${cap(fDiaCorto(d.dia))} de ${d.desde} a ${d.hasta}`).join(' · ')));
    datos.push(dato(ICONO.reloj, `Turnos de ${b.turnoMin || 15} min`));
  } else if (b.esEvento) {
    datos.push(dato(ICONO.calendario, `${cap(fDiaLargo(b.dia))} · ${enCuanto(b.dia)}`));
    datos.push(dato(ICONO.reloj, b.hora ? b.hora + (b.fin && b.fin > b.hora ? ' a ' + b.fin : '') : 'Todo el día'));
  }
  if (aus && b.rMotivo) datos.push(dato(ICONO.mano, (motivosAus().find(([v]) => v === b.rMotivo) || [, ''])[1]));
  const lugar = b.sala && S.sala(b.sala) ? S.sala(b.sala).nombre : (b.lugar || '').trim();
  if (lugar && !aus && !tar) datos.push(dato(ICONO.lugar, lugar));
  datos.push(dato(ICONO.grupo, (tar ? 'Quién la hace: ' : 'Para: ') + pd.uno));
  const tag = (tar ? ['TAREA', urg ? 'URGENTE' : ''] : aus ? ['AVISO', 'AUSENCIA'] : sola ? ['RESERVA'] : ['AVISO', urg ? 'URGENTE' : b.destacado ? 'DESTACADO' : '', ACCION_TXT[acc].toUpperCase()]).filter(Boolean).join(' · ');
  const titulo = aus ? `Ausencia de ${U.nombre}` : sola && !b.titulo.trim() ? 'Reserva de ' + lugar : b.titulo.trim();
  const texto = aus ? (b.rTexto || '').trim() : (b.texto || '').trim();
  const boton = sola ? '' : tar ? `${ICONO.check} Hecho` : aus ? `${ICONO.check} Estoy enterado` : `${acc === 'agendar' ? ICONO.reloj : ICONO.check} ${esc(CTA_TXT[acc])}`;
  const html = `<div class="form pub-form">
    <p class="etiqueta" style="margin:0 2px;text-align:center">ASÍ LO VAN A VER</p>
    <div class="det" style="border:2px solid var(--niebla);border-radius:20px;padding:16px">
      <div class="det-tag">${tar ? fichaTipo('tramite', 44) : icoAviso({}, 44)}<span class="rk-etiqueta">${esc(tag)}</span></div>
      <h2>${esc(titulo)}</h2>
      ${texto ? `<p class="det-texto">${esc(texto)}</p>` : ''}
      ${pendAdj.pub.length ? htmlAdjuntos(pendAdj.pub) : ''}
      <div class="det-filas">${datos.join('')}</div>
      ${boton ? `<div class="boton boton-primario" aria-hidden="true" style="pointer-events:none">${boton}</div>` : ''}
      ${!comun ? '' : b.verResp ? `<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">${(acc === 'agendar' ? ['agendar'] : ['enterado', 'confirmar', 'autorizar']).map(v => `<button class="opcion ${acc === v ? 'sel' : ''}" data-acc="prev-pide" data-v="${v}" aria-pressed="${acc === v}" style="justify-content:center;padding:0 6px">${CTA_TXT[v]}</button>`).join('')}</div>`
        : acc === 'agendar' ? '<p class="cab-sub" style="margin:0;text-align:center;font-size:13px">Los turnos se cambian en la fecha.</p>' : `<div class="centro-chico"><button class="ver-todos" data-acc="prev-resp">Cambiar lo que tienen que responder</button></div>`}
      <p class="det-firma">${esc(U.nombre)} · Ahora</p>
    </div>
    <div class="dos-botones">
      <button class="boton boton-secundario" data-acc="nv-previa-volver">${ICONO.atras} Editar</button>
      <button class="boton boton-primario" data-acc="prev-enviar"${urg ? ' style="background:var(--error);color:#fff;box-shadow:inset 0 -4px 0 rgba(0,0,0,.18)"' : ''}>${sola ? `${ICONO.check} Reservar` : `${ICONO.enviar} Enviar${urg ? ' urgente' : ''}`}</button>
    </div>
    ${pd.enviar ? `<p class="cab-sub" style="margin:0;text-align:center;font-size:13px">Va a ${esc(pd.enviar)}.</p>` : ''}
  </div>`;
  const abierta = capaActual && capaActual.querySelector('.pub-form');
  if (abierta) { const m = capaActual.querySelector('.modal'); m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = 0; }
  else abrirHoja(html);
}

function enviarNuevo() {
  const b = borrador;
  if (U.rol === 'familia') return enviarNuevoFamilia(b);
  if (forma(b)) return enviarPre(b);
  if (b.prearmar) return guardarPrearmadaDesde(b);
  if (esBoletin(b)) return enviarBoletinPedido(b);
  const doc = U.rol === 'docente';
  const fams = b.familias.length ? b.familias : famsDelAlc(b).map(f => f.id);
  const tex = b.tipo === 'aviso' && b.tareaExistente && S.estado().tareas.find(x => x.id === b.tareaExistente);
  const rsv = b.tipo === 'aviso' && b.reserva ? revisarReserva(b) : null;
  if (b.tipo === 'aviso' && b.reserva && !rsv) return;
  // La reserva es el único aviso que se puede mandar sin Para: queda en el calendario de la sala y en el tuyo
  if (rsv && !b.reunion && b.sinFam && !b.equipo.length) {
    S.reservar({ ...rsv, titulo: b.titulo.trim() || 'Reserva de ' + S.sala(rsv.sala).nombre, texto: b.texto.trim(), autorId: U.id, para: [] });
    cerrarHoja(); sonar('ascenso'); vibrar('exito');
    toast(`Reservaste ${S.sala(rsv.sala).nombre} el ${fDiaCorto(rsv.dia)} de ${rsv.desde} a ${rsv.hasta}`); refrescar(); return;
  }
  if (rsv) { if (!b.titulo.trim()) b.titulo = 'Reserva de ' + S.sala(rsv.sala).nombre; if (!b.texto.trim()) b.texto = `${S.sala(rsv.sala).nombre}, ${fDiaCorto(rsv.dia)} de ${rsv.desde} a ${rsv.hasta}.`; b.lugar = S.sala(rsv.sala).nombre; }
  if (b.tipo === 'aviso' && b.sinFam && !b.equipo.length) { toast('Elegí a quién va'); return; }
  if (!b.titulo.trim()) { toast('Falta el asunto'); capaActual.querySelector('[data-campo="titulo"]').focus(); return; }
  if (b.tipo !== 'tramite' && !b.texto.trim()) { toast('Falta el mensaje'); capaActual.querySelector('[data-campo="texto"]').focus(); return; }
  if (!linkPendiente()) return;
  soltarTareaVacia(b);
  if (b.tipo === 'aviso' && !tex && b.tareaOn && !b.tareaTitulo.trim()) { toast('Falta qué hay que hacer en la tarea'); b.panel = 'tarea'; dibujarPublicar(); const i = capaActual.querySelector('[data-campo="tareaTitulo"]'); if (i) i.focus(); return; }
  if (b.tipo === 'aviso' && !tex && b.tareaOn && !(b.tareaVence || (b.esEvento && b.dia) || b.vence)) { toast('Elegí para cuándo es la tarea'); b.panel = 'tarea'; dibujarPublicar(); return; }
  if (b.tipo === 'tramite' && !faltaPlazo(b)) return;
  if (b.tipo === 'tramite') {
    const v = b.vinculo || {};
    const t = { autor: U.id, titulo: b.titulo.trim(), texto: b.texto.trim(), avisoId: v.tipo === 'aviso' ? v.id : null, tareaId: v.tipo === 'tarea' ? v.id : null, vence: b.vence || null, venceHora: (b.vence && b.venceHora) || null, para: b.equipo.length ? b.equipo.map(id => 'u:' + id) : fams.map(id => 'f:' + id), prioridad: b.prioridad, entrega: 'hecho', revisan: ['autor'], ...vinculoT(v) };
    if (pendAdj.pub.length) t.adjuntos = pendAdj.pub.slice();
    const id = S.nuevaTarea(t);
    pendAdj.pub = [];
    cerrarHoja(true); sonar('ascenso'); vibrar('exito');
    vista.recien = id; irA(tabTareas());
    toast(b.equipo.length ? `Tarea asignada a ${paraDe(b).enviar}` : fams.length === 1 ? `Tarea asignada a ${S.familia(fams[0]).nombre}` : `Tarea asignada a ${fams.length} familias`);
    return;
  }
  if (b.tipo === 'consulta' && b.equipo.length) {
    // Mensaje entre dos del personal: el mismo Mensaje verde, una conversación con cada uno
    let ultimo = null;
    const adj = pendAdj.pub.length ? { adjuntos: pendAdj.pub.slice() } : {};
    for (const id of b.equipo) ultimo = S.nuevaConsulta({ interno: true, de: U.id, autorId: U.id, paraId: id, familia: null, grupo: null, destino: 'interno', avisoId: null, tema: 'clase', asunto: b.titulo.trim().slice(0, 60), texto: b.texto.trim(), prioridad: b.prioridad, ...adj });
    if (!ultimo) { toast('Los adjuntos pesan demasiado para la demo. Probá con menos o más livianos.', 3600); return; }
    pendAdj.pub = [];
    cerrarHoja(true); sonar('sello'); vibrar('exito');
    vista.recien = ultimo; irA('pendientes');
    toast(`Tu mensaje a ${paraDe(b).enviar} quedó arriba de todo en tu Bandeja.`, 4200);
    return;
  }
  if (b.tipo === 'consulta') {
    let ultimo = null;
    const lote = 'l' + Date.now().toString(36);
    const adj = pendAdj.pub.length ? { adjuntos: pendAdj.pub.slice() } : {};
    for (const fid of fams) ultimo = S.nuevaConsulta({ de: ladoU(), autorId: U.id, lote, ...(doc ? { docenteId: U.id } : {}), familia: fid, grupo: doc ? (b.familias.length ? grupoDeFam(fid) : b.alc.id) : null, destino: doc ? 'docente' : areaU(), avisoId: null, tema: areaU() === 'administracion' ? 'pago' : 'clase', asunto: b.titulo.trim().slice(0, 60), texto: b.texto.trim(), prioridad: b.prioridad, ...adj });
    if (!ultimo) { toast('Los adjuntos pesan demasiado para la demo. Probá con menos o más livianos.', 3600); return; }
    pendAdj.pub = [];
    cerrarHoja(true); sonar('sello'); vibrar('exito');
    vista.recien = ultimo; irA('pendientes');
    toast(fams.length === 1 ? `Tu mensaje a ${S.familia(fams[0]).nombre} quedó arriba de todo en tu Bandeja.` : `Mandaste el mensaje a ${fams.length} familias, cada una en su conversación.`, 4200);
    return;
  }
  const gsFam = doc && b.familias.length ? [...new Set(b.familias.map(grupoDeFam))] : [];
  const alEq = b.tipo === 'aviso' && b.equipo.length && b.sinFam ? { tipo: 'equipo', ids: b.equipo.slice() } : null;
  const conEq = b.tipo === 'aviso' && b.equipo.length && !b.sinFam ? b.equipo.slice() : null;
  const alcance = alEq || (gsFam.length > 1 ? { tipo: 'grupos', ids: gsFam } : gsFam.length ? { tipo: 'grupo', id: gsFam[0] } : doc ? { tipo: 'grupo', id: b.alc.id } : b.familias.length ? { tipo: 'todos' } : { ...b.alc });
  if (b.familias.length && !alEq) alcance.familias = b.familias.slice();
  if (conEq) alcance.equipo = conEq;
  const paraT = alEq ? alEq.ids.map(x => 'u:' + x) : [...fams.map(x => 'f:' + x), ...(conEq || []).map(x => 'u:' + x)];
  const ag = b.accion === 'agendar';
  const dias = ag ? b.dias.filter(d => d.dia).slice().sort((x, y) => (x.dia + x.desde).localeCompare(y.dia + y.desde)) : [];
  if (ag && dias.length) { b.dia = dias[0].dia; b.hora = dias[0].desde; b.fin = dias[0].hasta; }
  const a = {
    titulo: b.titulo.trim(), texto: b.texto.trim(), autor: U.rol, autorId: U.id, alcance, prioridad: b.prioridad, accion: b.accion || 'enterado', ...(b.destacado ? { destacado: true } : {}), ...(b.cobro ? { cobro: b.cobro } : {}),
    evento: b.esEvento || ag ? { dia: b.dia || isoDiaRel(1), hora: b.hora || null, fin: ag || rsv ? b.fin : (b.fin && b.hora && b.fin > b.hora ? b.fin : null), lugar: b.lugar.trim() || null } : null,
    ...(ag ? { agenda: { min: +b.turnoMin || 15, dias } } : {})
  };
  if (ag && !turnosDe(a).length) { toast('Con ese horario no entra ni un turno'); b.panel = 'pide'; dibujarPublicar(); return; }
  if (pendAdj.pub.length) a.adjuntos = pendAdj.pub.slice();
  const id = S.publicar(a);
  if (!id) { toast('Los adjuntos pesan demasiado para la demo. Probá con menos o más livianos.', 3600); return; }
  pendAdj.pub = [];
  if (rsv) S.reservar({ ...rsv, titulo: a.titulo, texto: a.texto, autorId: U.id, para: b.equipo.slice(), avisoId: id });
  const vence = b.tareaVence || (b.esEvento && b.dia) || b.vence || null;
  if (tex) S.nuevaTarea({ autor: U.id, titulo: tex.titulo, texto: tex.texto || '', avisoId: id, vence, base: tex.id, para: paraT, ...(tex.adjuntos ? { adjuntos: tex.adjuntos.slice() } : {}) });
  else if (b.tareaOn) S.nuevaTarea({ autor: U.id, titulo: b.tareaTitulo.trim(), texto: (b.tareaTexto || '').trim(), avisoId: id, vence, para: paraT });
  cerrarHoja();
  sonar('ascenso'); vibrar('exito');
  const yEq = conEq ? ` y ${conEq.length === 1 ? nomUsr(conEq[0]) : conEq.length + ' del equipo'}` : '';
  if (rsv) { toast(`Reservaste ${S.sala(rsv.sala).nombre} y le avisaste a ${paraDe(b).enviar}`); refrescar(); return; }
  if (ag) { toast(`Aviso enviado a ${fams.length} ${fams.length === 1 ? 'familia' : 'familias'}${yEq}, con ${turnosDe(a).length} turnos`); refrescar(); return; }
  toast(`Aviso${b.destacado ? ' destacado' : ''} enviado a ${alEq ? textoAlcance(alcance) : `${fams.length} ${fams.length === 1 ? 'familia' : 'familias'}${yEq}`}${tex || b.tareaOn ? ', con su tarea' : ''}`);
  refrescar();
}

// ---------- Publicar aviso ----------
const borrador = {};
function abrirPublicar() {
  Object.assign(borrador, {
    titulo: '', texto: '', prioridad: 'info', accion: 'enterado', esEvento: false, fijo: null, verSalas: false, eligiendoSala: false, sala: null, reserva: false, reunion: false, dia: isoDiaRel(2), hora: '09:00', lugar: '',
    alcTipo: U.rol === 'docente' ? 'grupo' : 'todos', alcId: U.rol === 'docente' ? grupoActivo() : 'pri',
    linkAbierto: false, linkUrl: '', linkNombre: '', unificado: false, cobro: null, prearmar: null, prePlazo: null, conTarea: false
  });
  pendAdj.pub = [];
  dibujarPublicar();
}
function dibujarPublicar() {
  if (borrador.unificado) return dibujarNuevo();
  const b = borrador;
  const esDoc = U.rol === 'docente';
  const alcance = esDoc
    ? `<div class="opciones"><span class="opcion sel">${ICONO.aula}${esc(grupoPorId(grupoActivo()).nombre)}</span></div>`
    : `<div class="opciones">${[['todos', 'Todo el colegio'], ['nivel', 'Un nivel'], ['grupo', 'Un grupo']].map(([id, t]) => `<button class="opcion ${b.alcTipo === id ? 'sel' : ''}" data-acc="pub" data-k="alcTipo" data-v="${id}">${t}</button>`).join('')}</div>
       ${b.alcTipo === 'nivel' ? `<label class="campo"><select data-campo="alcId">${NIVELES.map(n => `<option value="${n.id}" ${b.alcId === n.id ? 'selected' : ''}>${n.nombre}</option>`).join('')}</select></label>` : ''}
       ${b.alcTipo === 'grupo' ? `<label class="campo"><select data-campo="alcId">${GRUPOS.map(g => `<option value="${g.id}" ${b.alcId === g.id ? 'selected' : ''}>${g.nombre} · ${nivelPorId(g.nivel).nombre}</option>`).join('')}</select></label>` : ''}`;
  const adjuntos = adjuntosAviso(b);
  const html = `<div class="form pub-form">
    <h2 style="margin:0;font-size:22px;font-weight:900">Nuevo aviso</h2>
    <label class="campo"><span>Título</span><input data-campo="titulo" maxlength="80" placeholder="Ej.: Salida didáctica del jueves" value="${esc(b.titulo)}"></label>
    <label class="campo"><span>Mensaje</span><textarea data-campo="texto" maxlength="600" placeholder="Lo que las familias tienen que saber">${esc(b.texto)}</textarea></label>
    ${adjuntos}
    <div class="campo"><span>Para</span>${alcance}</div>
    ${opcionesAviso(b)}
    <button class="boton boton-primario" data-acc="pub-enviar">${ICONO.enviar} Publicar</button>
  </div>`;
  const abierta = capaActual && capaActual.querySelector('.pub-form');
  if (abierta) { const m = capaActual.querySelector('.modal'); const y = m.scrollTop; m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = y; }
  else abrirHoja(html);
}
function agregarLink(redibujar = true) {
  const b = borrador;
  let u = (b.linkUrl || '').trim();
  if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u;
  let host = '';
  try { host = new URL(u).hostname; } catch (e) { host = ''; }
  if (!host || !host.includes('.')) { toast('Ese link no parece válido'); const i = capaActual.querySelector('[data-campo="linkUrl"]'); if (i) i.focus(); return false; }
  pendAdj.pub.push({ tipo: 'link', nombre: (b.linkNombre || '').trim() || host.replace(/^www\./, ''), url: u });
  Object.assign(b, { linkAbierto: false, linkUrl: '', linkNombre: '' });
  if (b.unificado && b.tipo === 'consulta') b.panel = null;
  sonar('fija'); if (redibujar) dibujarPublicar();
  return true;
}
// Si escribiste un link y no tocaste "Agregar el link", se agrega solo al salir de los adjuntos o al enviar
function linkPendiente() {
  const b = borrador;
  if (!b.linkAbierto || !(b.linkUrl || '').trim()) { b.linkAbierto = false; return true; }
  if (agregarLink(false)) return true;
  b.panel = 'adj'; dibujarPublicar(); return false;
}
// Una tarea sin título ni descripción no cuenta: la ficha se desmarca y no se envía
const tareaVacia = b => !(b.tareaTitulo || '').trim() && !(b.tareaTexto || '').trim();
function soltarTareaVacia(b) { if (b.tareaOn && tareaVacia(b)) b.tareaOn = false; }
document.addEventListener('input', ev => {
  const k = ev.target.dataset && ev.target.dataset.campo;
  if (k) borrador[k] = ev.target.value;
  // Con una sala: al cambiar día u hora se ve al momento si está libre
  if (borrador.sala && k === 'hora' && borrador.hora && (!borrador.fin || borrador.fin <= borrador.hora) && capaActual) { borrador.fin = aHora(Math.min(aMin(borrador.hora) + 60, 23 * 60 + 59)); const f = capaActual.querySelector('[data-campo="fin"]'); if (f) f.value = borrador.fin; }
  if (borrador.sala && (k === 'dia' || k === 'hora' || k === 'fin') && capaActual) { const e = capaActual.querySelector('[data-res-libre]'); if (e) e.innerHTML = libreSala(borrador); }
  if (k === 'tituloResto') { if (borrador.fijo) borrador.titulo = tituloFijo(borrador, ev.target.value); else { const p = prePorId(borrador.plantilla); borrador.titulo = `${p ? p.nombre : ''} ${ev.target.value}`.trim(); } }
  // Ausencia: si "Desde" pasa a "Hasta", Hasta lo acompaña
  if (k === 'rDia' && capaActual) { const h = capaActual.querySelector('[data-campo="rHasta"]'); if (h) { h.min = ev.target.value; if (!borrador.rHasta || borrador.rHasta < ev.target.value) { borrador.rHasta = ev.target.value; h.value = ev.target.value; } } }
  const ag = ev.target.dataset && ev.target.dataset.ag;
  if (ag != null && borrador.dias && borrador.dias[+ag]) borrador.dias[+ag][ev.target.dataset.k] = ev.target.value;
});
function enviarPublicacion() {
  if (borrador.unificado) return enviarNuevo();
  const b = borrador;
  if (!b.titulo.trim()) { toast('Falta el asunto'); capaActual.querySelector('[data-campo="titulo"]').focus(); return; }
  if (!b.texto.trim()) { toast('Falta el mensaje'); capaActual.querySelector('[data-campo="texto"]').focus(); return; }
  const alcance = b.alcTipo === 'todos' ? { tipo: 'todos' } : { tipo: b.alcTipo, id: b.alcId };
  if (b.alcTipo === 'nivel' && !NIVELES.some(n => n.id === b.alcId)) alcance.id = 'pri';
  if (b.alcTipo === 'grupo' && !GRUPOS.some(g => g.id === b.alcId)) alcance.id = GRUPOS[0].id;
  const a = {
    titulo: b.titulo.trim(), texto: b.texto.trim(), autor: U.rol, autorId: U.id, alcance, prioridad: b.prioridad, accion: b.accion || 'enterado',
    evento: b.esEvento ? { dia: b.dia || isoDiaRel(1), hora: b.hora || null, fin: null, lugar: b.lugar.trim() || null } : null
  };
  if (pendAdj.pub.length) a.adjuntos = pendAdj.pub.slice();
  const id = S.publicar(a);
  if (!id) { toast('Los adjuntos pesan demasiado para la demo. Probá con menos o más livianos.', 3600); return; }
  pendAdj.pub = [];
  const n = S.destinatarios(S.aviso(id)).length;
  cerrarHoja();
  sonar('ascenso'); vibrar('exito');
  toast(`Aviso enviado a ${n} familias`);
  refrescar();
}

// ---------- Seguimiento (personal): opción 1 lectura + opción 2 eventos ----------
// Filas de ausencias (Legajo y Seguimiento): tocar abre la misma ficha que en la Bandeja
const motivo = r => primeraLinea(r.texto) || 'Sin motivo';
function filaAusencia(r, modo) {
  const ico = fichaTipo('ausencia');
  // Quien la recibe ve lo suyo; los demás, la misma línea de quién la vio
  const yo = !S.esMio(r, U) && S.tocaRetiro(r, U) ? S.lectura(r.id, 'u:' + U.id) || {} : null, x = yo ? null : personasEstado('aviso', r.id);
  const listo = yo ? !!yo.resp : x.filas.length > 0 && x.filas.every(y => y.est === 'resp');
  const et = yo ? (yo.resp ? 'Enterado' : '') : chipVieron(x), nuevo = !!yo && !yo.leido;
  // Quien la recibe y no respondió: el mismo botón Estoy enterado de adentro
  if (yo && !yo.resp) {
    const t0 = modo === 'familia' ? r.alumno : modo === 'propia' ? rangoAus(r) : r.familia ? r.alumno : r.autor;
    const s0 = modo === 'familia' ? `${rangoAus(r)} · ${motivo(r)}` : modo === 'propia' ? motivo(r) : `${rangoAus(r)} · ${r.familia ? `${apellido(S.familia(r.familia))} · ${[...new Set(r.alumnos.map(x => grupoPorId(x.grupo).nombre))].join(', ')}` : (USUARIOS.find(u => u.id === r.autorId) || {}).cargo || 'Equipo'}`;
    return filaU({ acc: 'retiro', id: r.id, ico, titulo: t0, sub: s0, nuevo, der: derBtn('retiro-visto', r.id, 'Estoy enterado') });
  }
  if (modo === 'familia') return filaBandeja('retiro', r.id, ico, r.alumno, `${rangoAus(r)} · ${motivo(r)}`, et, nuevo, listo);
  if (modo === 'propia') return filaBandeja('retiro', r.id, ico, rangoAus(r), motivo(r), et, nuevo, listo);
  const de = r.familia ? `${apellido(S.familia(r.familia))} · ${[...new Set(r.alumnos.map(x => grupoPorId(x.grupo).nombre))].join(', ')}` : (USUARIOS.find(u => u.id === r.autorId) || {}).cargo || 'Equipo';
  return filaBandeja('retiro', r.id, ico, r.familia ? r.alumno : r.autor, `${rangoAus(r)} · ${de}`, et, nuevo, listo);
}
function pantallaSeguimiento() {
  vista.seg = vista.seg || 'avisos';
  const gr = gruposUsuario();
  const avisos = avisosPara().filter(a => !(a.evento && a.evento.dia < isoDiaRel(-7)));
  let cuerpo;
  if (vista.seg === 'avisos') {
    const segs = avisos.map(a => [a, S.seguimiento(a, gr)]);
    const prom = segs.reduce((s, [, x]) => s + x.pLeido, 0) / (segs.length || 1);
    const sinResp = segs.reduce((s, [a, x]) => s + (a.accion ? x.total - x.respondieron : 0), 0);
    const porGrupo = (gr || GRUPOS.map(g => g.id)).map(gid => {
      const ss = avisos.filter(a => gruposDeAlcance(a.alcance).includes(gid)).map(a => S.seguimiento(a, [gid]));
      const p = ss.reduce((s, x) => s + x.pLeido, 0) / (ss.length || 1);
      return { g: grupoPorId(gid), p };
    });
    cuerpo = `
      <div class="stats" style="--n:3">
        <div class="stat"><span>Lectura</span><b>${pct(prom)}</b></div>
        <div class="stat"><span>Sin responder</span><b>${sinResp}</b></div>
        <div class="stat"><span>Avisos</span><b>${avisos.length}</b></div>
      </div>
      ${U.rol === 'direccion' ? `<p class="seccion">Lectura por grupo</p>${porGrupo.map(({ g, p }) => `<div class="grupo-fila"><b>${esc(g.nombre)}</b><span class="barra"><i class="${p > .85 ? 'verde' : ''}" style="width:${pct(p)}"></i></span><span>${pct(p)}</span></div>`).join('')}` : ''}
      <p class="seccion">Por aviso</p>
      ${segs.map(([a, s]) => `<button class="seg-fila" data-acc="seguimiento-aviso" data-id="${a.id}">
        <div class="seg-top">${icoAviso(a)}<div><b>${esc(a.titulo)}</b><span class="aviso-meta">${esc(textoAlcance(a.alcance))} · ${esc(hace(a.fecha))}${S.estado().recordatorios[a.id] ? ' · recordado' : ''}</span></div></div>
        <div class="barra-doble">${barras(a, s)}</div></button>`).join('')}`;
  } else if (vista.seg === 'tareas') {
    cuerpo = cuerpoTareasEquipo();
  } else if (vista.seg === 'ausencias') {
    // Ausencias de alumnos y del personal, de la más nueva a la más vieja
    const l = S.ausencias().filter(r => (r.familia ? !gr || r.alumnos.some(x => gr.includes(x.grupo)) : !gr) && r.dia >= isoDiaRel(-30));
    const n = (desde, hasta = desde) => l.filter(r => (r.hasta || r.dia) >= desde && r.dia <= hasta).length;
    cuerpo = `
      <div class="stats" style="--n:3">
        <div class="stat"><span>Hoy</span><b>${n(hoyIso())}</b></div>
        <div class="stat"><span>7 días</span><b>${n(isoDiaRel(-6), hoyIso())}</b></div>
        <div class="stat"><span>Del equipo</span><b>${l.filter(r => !r.familia).length}</b></div>
      </div>
      <p class="seccion">Últimos 30 días</p>
      <div class="lista" style="gap:6px">${l.map(r => filaAusencia(r)).join('') || '<p class="dia-vacio">No hubo ausencias.</p>'}</div>`;
  } else {
    const evs = avisos.filter(a => a.evento && a.evento.dia >= hoyIso() && (a.accion === 'confirmar' || a.accion === 'autorizar')).sort((a, b) => a.evento.dia.localeCompare(b.evento.dia));
    cuerpo = `<p class="dia-vacio" style="text-align:left">Confirmaciones y autorizaciones de cada evento próximo${gr ? ' de tu grupo' : ''}.</p>
      ${evs.map(a => {
        const s = S.seguimiento(a, gr);
        return `<button class="seg-fila" data-acc="evento-det" data-id="${a.id}">
          <div class="seg-top">${icoAviso(a)}<div><b>${esc(a.titulo)}</b><span class="aviso-meta">${esc(cap(fDiaCorto(a.evento.dia)))} · ${esc(enCuanto(a.evento.dia))} · ${esc(textoAlcance(a.alcance))}</span></div></div>
          <div class="stats" style="--n:3"><div class="stat"><span>${a.accion === 'autorizar' ? 'Autorizan' : 'Asisten'}</span><b style="color:var(--V-txt)">${s.si}</b></div>
          <div class="stat"><span>${a.accion === 'autorizar' ? 'No autorizan' : 'No asisten'}</span><b>${s.no}</b></div>
          <div class="stat"><span>Sin responder</span><b style="color:var(--P-txt)">${s.total - s.respondieron}</b></div></div></button>`;
      }).join('') || '<p class="dia-vacio">No hay eventos próximos que pidan confirmar.</p>'}`;
  }
  montar(`
    <header class="cab"><div><p class="etiqueta">${gr ? 'TU GRUPO · ' + esc(grupoPorId(gr[0]).nombre.toUpperCase()) : 'TODO EL COLEGIO'}</p><h1>Seguimiento</h1></div></header>
    <div class="seg"><button class="${vista.seg === 'avisos' ? 'sel' : ''}" data-acc="seg-filtro" data-id="avisos">Lectura</button><button class="${vista.seg === 'eventos' ? 'sel' : ''}" data-acc="seg-filtro" data-id="eventos">Eventos</button><button class="${vista.seg === 'tareas' ? 'sel' : ''}" data-acc="seg-filtro" data-id="tareas">Tareas</button><button class="${vista.seg === 'ausencias' ? 'sel' : ''}" data-acc="seg-filtro" data-id="ausencias">Ausencias</button></div>
    <div class="desplaza">${cuerpo}</div>`);
}
function abrirSeguimientoAviso(id, filtro = 'faltan') {
  const a = S.aviso(id);
  const gr = gruposUsuario();
  const s = S.seguimiento(a, gr);
  const dest = S.destinatarios(a, gr);
  const filas = dest.map(f => {
    const r = S.lectura(a.id, f.id);
    const al = f.alumnos.filter(x => gruposDeAlcance(a.alcance).includes(x.grupo) && (!gr || gr.includes(x.grupo))).map(x => `${x.nombre} (${grupoPorId(x.grupo).nombre})`).join(', ');
    let chip;
    if (!r) chip = '<span class="rk-estado">Sin leer</span>';
    else if (r.resp === 'si') chip = `<span class="rk-estado bien">${ICONO.check}${PASADO[a.accion || 'enterado']}</span>`;
    else if (a.accion) chip = '<span class="rk-estado pend">Leyó, falta responder</span>';
    else chip = '<span class="rk-estado bien">Leyó</span>';
    const falta = !r || (a.accion && !r.resp);
    return { falta, html: `<li>${avIni(f.nombre, 34, 'redondo')}<div><b>${esc(f.nombre)}</b><small>${esc(al)}${r ? ' · ' + esc(hace(r.leido)) : ''}</small></div>${chip}</li>` };
  });
  const vis = filtro === 'faltan' ? filas.filter(x => x.falta) : filas;
  const rec = S.estado().recordatorios[a.id];
  abrirHoja(`<div class="det">
    <p class="etiqueta" style="margin:0">SEGUIMIENTO</p>
    <h2>${esc(a.titulo)}</h2>
    <div class="barra-doble">${barras(a, s)}</div>
    <div class="seg"><button class="${filtro === 'faltan' ? 'sel' : ''}" data-acc="seg-det-filtro" data-id="${a.id}" data-f="faltan">Faltan (${s.faltan.length})</button><button class="${filtro === 'todos' ? 'sel' : ''}" data-acc="seg-det-filtro" data-id="${a.id}" data-f="todos">Todas (${s.total})</button></div>
    <ul class="personas">${vis.map(x => x.html).join('') || '<li><div><b>Todas las familias están al día</b></div></li>'}</ul>
    ${s.faltan.length ? `<button class="boton boton-primario" data-acc="recordar" data-id="${a.id}">${ICONO.campana} Recordar a ${s.faltan.length} ${s.faltan.length === 1 ? 'familia' : 'familias'}</button>` : ''}
    ${rec ? `<p class="det-firma">Último recordatorio: ${esc(hace(rec.el))}, a ${rec.n} familias.</p>` : ''}
  </div>`);
}
function abrirEventoDetalle(id) {
  const a = S.aviso(id);
  const gr = gruposUsuario() || gruposDeAlcance(a.alcance);
  const filas = gr.filter(g => gruposDeAlcance(a.alcance).includes(g)).map(gid => {
    const s = S.seguimiento(a, [gid]);
    return `<div class="grupo-fila" style="flex-wrap:wrap"><b>${esc(grupoPorId(gid).nombre)}</b><span class="barra"><i class="verde" style="width:${pct(s.si / (s.total || 1))}"></i></span><span>${s.si}/${s.total}</span></div>`;
  });
  const s = S.seguimiento(a, gruposUsuario());
  abrirHoja(`<div class="det">
    <p class="etiqueta" style="margin:0">PARTICIPACIÓN</p>
    <h2>${esc(a.titulo)}</h2>
    <div class="det-filas"><div class="det-dato"><i>${ICONO.calendario}</i>${esc(cap(fDiaLargo(a.evento.dia)))}${a.evento.hora ? ' · ' + a.evento.hora : ''}</div>
    ${a.evento.lugar ? `<div class="det-dato"><i>${ICONO.lugar}</i>${esc(a.evento.lugar)}</div>` : ''}</div>
    <div class="stats" style="--n:3"><div class="stat"><span>${a.accion === 'autorizar' ? 'Autorizan' : 'Asisten'}</span><b style="color:var(--V-txt)">${s.si}</b></div><div class="stat"><span>No</span><b>${s.no}</b></div><div class="stat"><span>Sin resp.</span><b style="color:var(--P-txt)">${s.total - s.respondieron}</b></div></div>
    <p class="seccion">Por grupo</p>${filas.join('')}
    <button class="boton boton-secundario" data-acc="seguimiento-aviso" data-id="${a.id}">${ICONO.grupo} Ver familias</button>
  </div>`);
}

// ---------- Administración: pagos y recibos ----------
function abrirRegistrar(id) {
  const p = S.estado().pagos.find(x => x.id === id);
  const f = S.familia(p.familia);
  vista.medio = vista.medio || 'Transferencia';
  abrirHoja(`<div class="hoja-centro">
    ${avIni(f.nombre, 56)}
    <h2>${esc(f.nombre)}</h2>
    <p class="texto">Cuota de ${esc(fMesCorto(p.mes))} · ${pesos(p.monto)}</p>
    <div class="campo" style="width:100%;text-align:left"><span>Medio de pago</span><div class="opciones">${['Transferencia', 'Efectivo', 'Débito', 'Crédito'].map(m => `<button class="opcion ${vista.medio === m ? 'sel' : ''}" data-acc="medio" data-id="${id}" data-v="${m}">${m}</button>`).join('')}</div></div>
    <div class="botones"><button class="boton boton-primario" data-acc="confirmar-pago" data-id="${id}">${ICONO.recibo} Registrar y emitir recibo</button>
    <button class="boton boton-fantasma" data-acc="cerrar">Cancelar</button></div>
  </div>`);
}
function htmlRecibo(p, nuevo = false) {
  const f = S.familia(p.familia);
  return `<div class="recibo">
    <div class="recibo-cab"><div><small>RECIBO · ${esc(INSTITUCION.nombre.toUpperCase())}</small><b>N.º ${String(p.recibo).padStart(6, '0')}</b></div><span class="rk-estado bien">${ICONO.check}Pagado</span></div>
    <div class="recibo-linea"><span>Fecha</span><b>${esc(cap(fDiaCorto(p.pagadoEl)))}</b></div>
    <div class="recibo-linea"><span>Recibimos de</span><b>${esc(f.nombre)}</b></div>
    <div class="recibo-linea"><span>Concepto</span><b>Cuota de ${esc(fMesCorto(p.mes))}</b></div>
    ${f.alumnos.map(a => `<div class="recibo-linea"><span>${esc(a.nombre)} · ${esc(grupoPorId(a.grupo).nombre)}</span><b>${pesos(p.monto / f.alumnos.length)}</b></div>`).join('')}
    <div class="recibo-linea"><span>Medio</span><b>${esc(p.medio)}</b></div>
    <div class="recibo-total"><span>Total</span><b>${pesos(p.monto)}</b></div>
  </div>`;
}
function abrirRecibo(id, nuevo = false) {
  const p = S.estado().pagos.find(x => x.id === id);
  abrirHoja(`<div class="hoja-centro">${htmlRecibo(p, nuevo)}
    <div class="botones"><button class="boton boton-secundario" data-acc="compartir-recibo" data-id="${id}">${ICONO.enviar} Enviar a la familia</button>
    <button class="boton boton-fantasma" data-acc="cerrar">Cerrar</button></div></div>`);
}
function pantallaRecibos() {
  const pagos = S.estado().pagos.filter(p => p.estado === 'pagado').sort((a, b) => b.recibo - a.recibo);
  vista.recMes = vista.recMes || 'todos';
  const meses = mesesCuota();
  const lista = vista.recMes === 'todos' ? pagos : pagos.filter(p => p.mes === vista.recMes);
  montar(`
    <header class="cab"><div><p class="etiqueta">ADMINISTRACIÓN</p><h1>Recibos</h1><p class="cab-sub">${pagos.length} emitidos</p></div></header>
    <div class="seg-scroll"><button class="pildora ${vista.recMes === 'todos' ? 'sel' : ''}" data-acc="rec-mes" data-id="todos">Todos</button>${meses.slice().reverse().map(x => `<button class="pildora ${x.id === vista.recMes ? 'sel' : ''}" data-acc="rec-mes" data-id="${x.id}">${esc(cap(fMesCorto(x.id)))}</button>`).join('')}</div>
    <div class="desplaza">${lista.slice(0, 80).map(p => {
      const f = S.familia(p.familia);
      return `<button class="pago-fila" data-acc="ver-recibo" data-id="${p.id}">${fichaTipo('aviso', 38)}
        <div><b>N.º ${String(p.recibo).padStart(6, '0')} · ${esc(f.nombre)}</b><small>${esc(cap(fMesCorto(p.mes)))} · ${esc(p.medio)} · ${esc(fDiaCorto(p.pagadoEl))}</small></div><span class="monto">${pesos(p.monto)}</span></button>`;
    }).join('') || '<p class="dia-vacio">No hay recibos.</p>'}</div>`);
}

// ---------- Legajo (perfil) ----------
function pantallaLegajo() {
  if (vista.aulaSub && vista.aulaSub.t === 'alumnos') return pantallaAlumnosAula(vista.aulaSub.g);
  if ((vista.espPila || []).length) return pantallaEspacio(vista.espPila[vista.espPila.length - 1]);
  LISTAS.clear();
  const rolTxt = { docente: 'Docente de aula', direccion: 'Dirección', admin: 'Administración', familia: 'Familia' }[U.rol];
  let extra = '';
  if (U.rol === 'familia') {
    const f = S.familia(U.familia);
    const pagos = S.pagosDe(f.id);
    const actual = pagos[0];
    extra = `
      <p class="seccion">Hijos</p>
      <div class="hijos">${f.alumnos.map(a => { const g = grupoPorId(a.grupo); return `<div class="hijo">${avIni(`${a.nombre} ${apellido(f)}`, 42)}<div><b>${esc(a.nombre)}</b><small>${esc(g.nombre)} · ${esc(nivelPorId(g.nivel).nombre)} · ${esc(g.docente)}</small></div></div>`; }).join('')}</div>
      ${seccionLista('Ausencias', S.ausencias().filter(r => r.familia === f.id).map(r => filaAusencia(r, 'familia')), 'Ninguna este año.')}
      ${boletinesFamilia(f)}
      ${legajoEntregas(f, f.alumnos)}
      ${seccionLista('Cuotas y recibos', pagos.filter(p => p.estado === 'pagado').map(p => `<button class="pago-fila" data-acc="ver-recibo-fam" data-id="${p.id}">${fichaTipo('aviso', 38)}<div><b>${esc(cap(fMesCorto(p.mes)))}</b><small>Recibo N.º ${String(p.recibo).padStart(6, '0')} · ${esc(p.medio)}</small></div><span class="monto">${pesos(p.monto)}</span></button>`), '', null, `${actual && actual.estado !== 'pagado' ? `<div class="of-meta" style="cursor:default"><div class="of-fila-et"><span class="rk-etiqueta" style="color:var(--P-txt)">CUOTA DE ${esc(fMesCorto(actual.mes).toUpperCase())}</span><b>${pesos(actual.monto)}</b></div><small>Pendiente. Pagás como siempre; Administración registra el pago y te llega el recibo acá.</small></div>` : ''}`)}
      <div class="centro-chico"><button class="ver-todos" data-acc="consultar" data-destino="pago">${icoChico(ICONO.mensaje)}Consultar a ${esc(secTxt(rut('pago')[0]))}</button></div>
      ${seccionLista('Documentos', documentosFamilia(), 'Constancias y certificados que pidas llegan acá, en PDF.')}
      <div class="centro-chico"><button class="ver-todos" data-acc="doc-pedir">${icoChico(ICONO.documento)}Pedir un documento</button></div>
`;
  } else {
    extra = `<p class="seccion">${U.rol === 'docente' ? 'Tu grupo' : 'Grupos a cargo'}${gruposMios().length ? ` <b>${gruposMios().length}</b>` : ''}</p>
      ${U.rol === 'docente' ? U.grupos.map(g => lineaAula(g, true)).join('') : misEspacios().map(lineaEsp).join('')}`;
  }
  if (U.rol !== 'familia') extra += `${seccionLista('Tus ausencias', S.ausencias().filter(r => r.autorId === U.id).map(r => filaAusencia(r, 'propia')), 'Ninguna este año.')}
      ${seccionEntregas('persona', U.id, 'Tus entregas')}`;
  montar(`
    <header class="cab"><div><p class="etiqueta">TU PERFIL</p><h1>Legajo</h1></div>
      <div class="cab-botones">${botonCampana()}<button class="boton-ajustes" data-acc="ajustes" aria-label="Ajustes">${ICONO.engranaje}</button></div></header>
    <div class="desplaza" style="padding-top:18px">
      <div class="credencial">
        <span class="cred-clip"><i></i></span>
        <div class="cred-fila">
          <span class="av-ini" style="--t:72px;--c:${U.color}">${esc(iniciales(U.nombre))}</span>
          <div class="cred-datos"><span class="cred-num">${esc(rolTxt.toUpperCase())}</span><div class="cred-nombre"><b>${esc(U.nombre)}</b></div>
          <span class="cred-rol">${esc(U.cargo)}</span></div>
        </div>
      </div>
      ${extra}
      <div class="ajustes-filas" style="margin-top:6px">
        <button class="ajuste-fila" data-acc="salir"><span class="ajuste-ico">${ICONO.salir}</span><b>Cambiar de perfil</b><span class="ajuste-chev">${ICONO.chevron}</span></button>
        <button class="ajuste-fila" data-acc="reiniciar"><span class="ajuste-ico">${ICONO.reiniciar}</span><b>Reiniciar la demo</b><span class="ajuste-chev">${ICONO.chevron}</span></button>
      </div>
      <p class="ajustes-version">Enterado · MVP de prueba · datos simulados</p>
    </div>`);
}

// Cada sección del legajo con lista: el número en el título, las 2 más recientes y "Ver todos" en una pantalla aparte
const LISTAS = new Map(); let listaN = 0;
function seccionLista(tit, filas, vacio, volver = null, arriba = '') {
  const n = filas.length, k = 'l' + (++listaN);
  if (n > 2) LISTAS.set(k, { tit, filas, volver });
  return `<p class="seccion">${esc(tit)}${n ? ` <b>${n}</b>` : ''}</p>${arriba}
      <div class="lista" style="gap:6px">${filas.slice(0, 2).join('') || (vacio ? `<p class="dia-vacio">${vacio}</p>` : '')}</div>${n > 2 ? `<div class="centro-chico"><button class="ver-todos" data-acc="leg-todos" data-id="${k}">Ver todos</button></div>` : ''}`;
}
function abrirListaTodos(k) {
  const l = LISTAS.get(k);
  if (!l) return;
  abrirHoja(`<div class="form pub-form">
    <div class="barra-arriba"><h2 style="margin:0;font-size:22px;font-weight:900">${esc(l.tit)}</h2><small class="cab-sub" style="margin-top:-8px">${l.filas.length}</small></div>
    <div class="lista" style="gap:6px">${l.filas.join('')}</div>
    <button class="boton boton-secundario" data-acc="leg-todos-volver" data-id="${k}">${ICONO.atras} Volver</button>
  </div>`);
}
// Desde un legajo: abre el Mensaje o la Tarea de siempre con esa persona sola en Para
function abrirConPara(tipo, para) {
  cerrarHoja(true); abrirNuevo();
  Object.assign(borrador, { tipo, soloTarea: tipo === 'tramite', eligiendo: false, docs: [], conEquipo: !!(para.equipo && para.equipo.length), sinFam: !!(para.equipo && para.equipo.length) }, para);
  dibujarPublicar();
}
// ---------- Acciones (delegadas) ----------
// Una línea de aula o de espacio tocada dentro de una hoja: se cierra la hoja; si la pestaña no muestra aulas, se va al Aula u Oficina
function lugarDeLinea(el) {
  if (!(capaActual && el && el.closest('.capa'))) return;
  cerrarHoja(true);
  if (!['aula', 'oficina', 'legajo'].includes(tab)) irA(PESTANAS[U.rol].some(p => p.id === 'oficina') ? 'oficina' : 'aula');
}
const ACC = {
  entrar: d => {
    if (S.bienvenidaVista(d.id)) { S.entrar(d.id); iniciarSesion(); return; }
    pantallaCuenta(USUARIOS.find(u => u.id === d.id));
  },
  'a-perfiles': () => { bienvenidaU = null; pantallaEntrada(); },
  cuenta: d => abrirCuenta(d.id),
  'cuenta-cambia': d => { cerrarHoja(true); abrirCuenta(d.id); },
  'cuenta-ok': (d, el) => {
    const u = bienvenidaU; if (!u) return;
    el.closest('.guardar-hoja').querySelectorAll('button').forEach(b => { b.disabled = true; });
    if (modoCuenta !== 'crear') P.pedirPermiso(u.id); // quien ya tiene cuenta entra directo: se pide acá, en el toque
    setTimeout(() => {
      cerrarHoja(true);
      if (modoCuenta === 'crear') { pantallaInduccion(u); return; }
      // Quien ya tiene cuenta no repite la inducción
      sonar('ascenso'); S.marcarBienvenida(u.id); S.entrar(u.id); bienvenidaU = null; iniciarSesion();
      toast(`Hola de nuevo, ${u.rol === 'familia' ? u.cargo.split(' ')[0] : u.nombre.split(' ')[0]}`);
    }, 450);
  },
  salir: () => { P.soltarPush(); S.salir(); U = null; Object.keys(vista).forEach(k => delete vista[k]); cerrarHoja(true); pantallaEntrada(); },
  reiniciar: () => {
    abrirHoja(`<div class="hoja-centro"><h2>¿Reiniciar la demo?</h2><p class="texto">Vuelven los datos de ejemplo para todos los perfiles: se borran los avisos publicados, las respuestas, las consultas y los pagos registrados.</p>
      <div class="botones"><button class="boton boton-primario" data-acc="reiniciar-si">Reiniciar</button><button class="boton boton-fantasma" data-acc="cerrar">Cancelar</button></div></div>`);
  },
  'reiniciar-si': () => { S.reiniciar(); vista.aeG = null; cerrarHoja(true); toast('Demo reiniciada'); refrescar(); },
  ajustes: () => abrirAjustes(),
  'ajuste-sonidos': () => { cambiarAjuste('sonidos', !ajuste('sonidos')); sonar('interruptor', ajuste('sonidos')); abrirAjustes(); },
  notificaciones: () => { vibrar('tap'); abrirNotificaciones(); },
  'ajuste-urg': () => { cambiarAjuste('urgSonido', !ajuste('urgSonido')); sonar('interruptor', ajuste('urgSonido')); abrirNotificaciones(); },
  'ajuste-r': d => { cambiarAjuste(d.id, !ajuste(d.id)); sonar('interruptor', ajuste(d.id)); abrirNotificaciones(); },
  'ajuste-avisos': () => {
    if (P.maqueta) { cambiarAjuste('pushDemo', !ajuste('pushDemo')); sonar('interruptor', ajuste('pushDemo')); abrirNotificaciones(); campanaAlDia(); if (ajuste('pushDemo')) toast('Listo: este teléfono recibe las notificaciones'); return; }
    const on = ajuste('avisos') && P.permiso() === 'granted';
    if (on) { cambiarAjuste('avisos', false); P.desactivarPush(); sonar('interruptor', false); abrirNotificaciones(); campanaAlDia(); return; }
    if (!P.soportado()) { toast(P.esIOS() && !P.instalada() ? 'En iPhone, agregá Enterado a la pantalla de inicio (Compartir → Agregar a inicio) y abrila desde ahí.' : 'Este navegador no recibe notificaciones.', 4200); return; }
    if (P.permiso() === 'denied') { toast('Las notificaciones están bloqueadas. Activalas en los ajustes del navegador.', 3800); return; }
    cambiarAjuste('avisos', true);
    P.pedirPermiso(U.id).then(p => { if (p === 'granted') { P.activarPush(U.id); sonar('interruptor', true); } else { cambiarAjuste('avisos', false); if (p === 'denied') toast('Las notificaciones están bloqueadas. Activalas en los ajustes del navegador.', 3800); } if (capaActual && capaActual.querySelector('.notif-hoja')) abrirNotificaciones(); campanaAlDia(); });
  },
  'ajuste-tema': d => { cambiarTema(d.id); sonar('interruptor'); abrirAjustes(); },
  'ajuste-vibracion': () => { cambiarAjuste('vibracion', !ajuste('vibracion')); vibrar('medio'); sonar('interruptor', ajuste('vibracion')); abrirAjustes(); },
  consulta: d => abrirConsulta(d.id),
  consultar: d => abrirNuevaConsulta({ aviso: d.aviso || null, grupo: d.grupo || null, destino: d.destino || null }),
  'escribir-familia': () => abrirNuevaConsulta(),
  'cc-op': d => { bc[d.k] = d.v; dibujarNuevaConsulta(); },
  'cc-enviar': () => enviarConsulta(),
  'cc-responder': d => responderConsultaUI(d.id, d.cerrar === '1'),
  'cc-cerrar': d => cerrarConsultaUI(d.id),
  'cc-resolver': d => resolverUI(d.id),
  'cc-enterado': (d, el) => {
    S.enteradoConsulta(d.id); insignias(); sonar('sello'); vibrar('exito'); toast('Listo, quedó como enterado');
    if (capaActual && el.closest('.capa')) abrirConsulta(d.id); else refrescar();
  },
  'doc-pedir': () => abrirPedirDocumento(),
  'dc-op': d => { bd[d.k] = d.v; dibujarPedirDocumento(); },
  'dc-enviar': () => enviarPedidoDocumento(),
  'abrir-adj': d => abrirAdjunto(d.k),
  'adj-quitar': d => { pendAdj[d.k].splice(Number(d.i), 1); redibujarAdj(d.k); },
  'pub-link': () => { borrador.linkAbierto = !borrador.linkAbierto; dibujarPublicar(); const i = capaActual && capaActual.querySelector('[data-campo="linkUrl"]'); if (i) i.focus(); },
  'pub-link-ok': () => agregarLink(),
  tarea: d => abrirTarea(d.id),
  'tarea-filtro': d => { filtroTarea[d.id] = d.f; vibrar('tap'); abrirTarea(d.id); },
  'ed-abrir': d => { const x = datoEd(d.t, d.id); if (!x) return; vista.edit = { tipo: d.t, id: d.id, modo: d.m, ...x }; vibrar('tap'); reabrirEd(d.t, d.id); const i = capaActual && capaActual.querySelector('[data-ed="titulo"]'); if (i) i.focus(); },
  'ed-cancelar': () => { const e = vista.edit; vista.edit = null; if (e) reabrirEd(e.tipo, e.id); },
  'ed-guardar': () => {
    const e = vista.edit; if (!e) return;
    if (!e.titulo.trim()) { toast('Falta el título'); return; }
    if (e.tipo !== 'tarea' && !e.texto.trim()) { toast('Falta el texto'); return; }
    S.editarEnviado(e.tipo, e.id, e.titulo.trim(), e.texto.trim());
    vista.edit = null; sonar('sello'); vibrar('exito'); toast('Guardado. Se ve como editado.');
    reabrirEd(e.tipo, e.id);
  },
  'ed-borrar-ok': () => {
    const e = vista.edit; if (!e) return;
    S.borrarEnviado(e.tipo, e.id);
    vista.edit = null; cerrarHoja(); insignias(); sonar('fija'); vibrar('tap');
    toast(`Borraste ${QUE_ED[e.tipo]}`); refrescar();
  },
  parte: d => abrirParteT(d.id),
  'parte-entregar': (d, el) => entregarParteUI(d.id, el),
  'parte-deshacer': (d, el) => { const { t, p } = deIdParte(d.id); if (!p || !S.deshacerParte(t.id, p.id)) { toast('Ya la empezaron a revisar'); return; } insignias(); vibrar('tap'); if (t.entrega === 'boletin') abrirParte(`${t.id}|${p.id}`); else reabrirDesde(el); },
  'parte-recordar': (d, el) => { const { t, p } = deIdParte(d.id); S.recordarPartes(t.id, [p.id]); sonar('fija'); toast(`Le recordamos a ${nomCorto(p.quien)}`); reabrirDesde(el); },
  'parte-reabrir': (d, el) => { const { t, p } = deIdParte(d.id); if (!p || !S.reabrirParte(t.id, p.id, U.nombre)) { toast('Ya no se puede deshacer'); return; } insignias(); vibrar('tap'); toast('Volvió a Para revisar'); if (t.entrega === 'boletin') abrirParte(`${t.id}|${p.id}`); else reabrirDesde(el); },
  'parte-aprobar': d => {
    const { t, p } = deIdParte(d.id);
    if (!p || !S.aprobarParte(t.id, p.id, U.nombre)) return;
    insignias(); sonar('sello'); vibrar('exito');
    const e = S.etapa(t, p);
    toast(e.etapa === 'listo' ? `Aprobada. ${t.entrega === 'boletin' ? AREAS[p.area] : nomCorto(p.quien)} quedó lista` : `Aprobada. Ahora la revisa ${nomCorto(S.revisaAhora(t, p))}`);
    if (siguienteRevision(t)) return;
    cerrarHoja(true);
    if (t.entrega === 'boletin') { if (S.grupoCompleto(t, p.g)) vista.festejoT = t.id + p.g; abrirCursoBol(t.id, p.g); }
    else { if (S.cuentas(t).listo === S.cuentas(t).total) vista.festejoT = t.id; abrirTarea(t.id); }
  },
  'parte-devolver': d => {
    const { t, p } = deIdParte(d.id);
    if (pendDevolver.id === d.id) pendDevolver.id = null; else { pendDevolver.id = d.id; pendDevolver.txt = ''; }
    if (t.entrega === 'boletin') abrirParte(`${t.id}|${p.id}`); else abrirParteT(d.id);
    const ta = capaActual && capaActual.querySelector('[data-devolver]'); if (ta) ta.focus();
  },
  'parte-devolver-ok': d => {
    const { t, p } = deIdParte(d.id), txt = (pendDevolver.txt || '').trim();
    if (!txt) { toast('Escribí qué hay que cambiar'); return; }
    if (!S.devolverParte(t.id, p.id, U.nombre, txt)) return;
    pendDevolver.id = null; insignias(); sonar('fija'); vibrar('tap');
    toast(`Le pediste la corrección a ${nomCorto(p.quien)}`);
    if (siguienteRevision(t)) return;
    cerrarHoja(true);
    if (t.entrega === 'boletin') abrirCursoBol(t.id, p.g); else abrirTarea(t.id);
  },
  'bol-curso': d => { cerrarHoja(true); abrirCursoBol(d.id, d.g); },
  'bol-aprobar-curso': d => aprobarCursoBol(d.id, d.g),
  'tarea-nueva': d => abrirNuevaTarea(d.aviso || null),
  'tarea-hecha': (d, el) => {
    S.marcarTarea(d.id, S.claveDe(U), true); vista.recien = d.id; insignias(); sonar('sello'); vibrar('exito'); toast('Listo, quedó hecha');
    if (capaActual && el.closest('.capa')) reabrirDesde(el); else refrescar();
  },
  'tarea-deshacer': (d, el) => { S.marcarTarea(d.id, S.claveDe(U), false); insignias(); reabrirDesde(el); },
  'tarea-recordar': (d, el) => { S.recordarTarea(d.id); sonar('fija'); toast('Recordatorio enviado'); reabrirDesde(el); },
  'ta-op': d => { bt[d.k] = d.v; dibujarNuevaTarea(); },
  'ta-todas': () => { const ids = famsDeGrupo(bt.grupo).map(f => f.id); bt.familias = ids.every(id => bt.familias.includes(id)) ? [] : ids; dibujarNuevaTarea(); },
  'ta-fam': d => { bt.familias = bt.familias.includes(d.id) ? bt.familias.filter(x => x !== d.id) : [...bt.familias, d.id]; dibujarNuevaTarea(); },
  'ta-eq': d => { bt.equipo = bt.equipo.includes(d.id) ? bt.equipo.filter(x => x !== d.id) : [...bt.equipo, d.id]; dibujarNuevaTarea(); },
  'ta-enviar': () => enviarTarea(),
  retiro: d => abrirRetiro(d.id),
  'retiro-visto': (d, el) => {
    const r0 = S.retiro(d.id), ap = !!(r0 && esCompra(r0) && enPlazo(r0));
    const r = S.verRetiro(d.id, U.nombre, ap, U.id); vista.recien = d.id; insignias(); sonar('sello'); vibrar('exito'); toast(`Listo. ${r && r.autor ? r.autor.split(' ')[0] : 'La familia'} ya sabe que ${ap ? 'la aprobaste' : 'lo viste'}.`);
    if (capaActual && el.closest('.capa')) abrirRetiro(d.id); else refrescar();
  },
  'cc-abrir-respuesta': () => { const c = capaActual && capaActual.querySelector('.cc-respuesta'); if (c) { c.hidden = false; c.style.display = ''; const t = c.querySelector('textarea'); if (t) t.focus(); } const b = capaActual && capaActual.querySelector('.cc-botones'); if (b) b.style.display = 'none'; },
  cerrar: () => cerrarHoja(),
  dia: d => { sonar('tap'); vibrar('tap'); vista.diaAbierto = d.id; vista.salaAbierto = undefined; vista.salaSel = null; pantallaDia(); },
  'dia-volver': () => { vista.diaAbierto = null; if (vista.salaOfi) pantallaAgenda(); else pantallaInicio(); },
  // Reservar una franja libre: abre Nuevo con Reserva ya elegida, la sala, el día y una hora (o lo que quede libre)
  'sala-grupo': d => { sonar('tap'); vibrar('tap'); const abre = vista.salaAbierto !== d.id; vista.salaAbierto = abre ? d.id : null; vista.salaSel = null; redibujarFranjas(); },
  'sala-bloque': d => {
    const [dia, h] = d.id.split('|'), s = vista.salaSel && vista.salaSel.dia === dia ? vista.salaSel : null;
    const n = rangoBloques(S.sala(vista.sala), s, h, dia);
    vista.salaSel = n ? { dia, desde: n[0], hasta: n[1] } : null;
    vibrar('tap'); redibujarFranjas();
  },
  'sala-sel-reservar': () => { const s = vista.salaSel; if (!s) return; vista.salaSel = null; vista.salaAbierto = undefined; ACC['sala-reservar']({ id: `${s.dia}|${s.desde}|${s.hasta}`, todo: true }); },
  'sala-dia': d => { if (d.id === vista.diaAbierto) return; sonar('tap'); vibrar('tap'); vista.diaAbierto = d.id; vista.salaAbierto = undefined; vista.salaSel = null; pantallaDia(); },
  'bloque-pasado': d => { sonar('pagina'); abrirBloquePasado(d.id); },
  'sala-reservar': d => {
    const [dia, x, y] = d.id.split('|');
    if (!S.sala(vista.sala) || !puede('reservar')) return;
    abrirNuevo();
    const b = borrador;
    b.conTarea = true; b.tipo = 'aviso';
    Object.assign(b, { fijo: 'reserva', titulo: '', reserva: true, reunion: false, forma: null, esEvento: true, accion: 'enterado', panel: 'fecha', sala: vista.sala, dia, hora: x, fin: d.todo ? y : aHora(Math.min(aMin(x) + 60, aMin(y))), sinFam: true, paraVacio: true });
    vibrar('tap'); dibujarPublicar();
  },
  'cal-sala': d => { sonar('pagina'); vibrar('tap'); vista.sala = vista.salaOfi || vista.sala !== d.id ? d.id : null; vista.calEntra = false; pantallaAgenda(); },
  'salas-volver': () => { vista.sala = null; vista.salaOfi = false; vista.diaAbierto = null; refrescar(); },
  'salas-abrir': () => { vista.salasLista = true; sonar('pestana'); refrescar(); },
  'salas-cerrar': () => { vista.salasLista = false; refrescar(); },
  'sala-ver': d => { sonar('pagina'); vista.sala = d.id; vista.salaOfi = true; vista.mesOff = 0; vista.calEntra = false; vista.diaAbierto = null; pantallaAgenda(); },
  reserva: d => abrirReserva(d.id),
  'reserva-cancelar': d => abrirReserva(d.id, true),
  'reserva-cancelar-ok': d => { S.cancelarReserva(d.id); sonar('sello'); vibrar('exito'); cerrarHoja(); toast('Cancelaste la reserva'); },
  'ver-mes': () => { sonar('pagina'); vibrar('tap'); vista.verMes = true; vista.mesOff = 0; vista.calEntra = false; pantallaInicio(); },
  'mes-volver': () => { vista.verMes = false; vista.sala = null; pantallaInicio(); },
  mes: d => { sonar('pagina'); vista.mesOff = Math.max(-MESES_ATRAS, Math.min(MESES_ADELANTE, (vista.mesOff || 0) + Number(d.id))); vista.calEntra = false; pantallaAgenda(); },
  'mes-ir': d => { sonar('pagina'); vista.mesOff = Number(d.id); vista.calEntra = false; pantallaAgenda(); },
  aviso: d => abrirAviso(d.id),
  responder: (d, el) => {
    const a = S.aviso(d.id);
    const r = d.r || null;
    S.responder(a.id, claveResp(), r);
    vista.recien = a.id;
    insignias();
    if (r) { sonar('sello'); vibrar('exito'); toast(a.accion === 'enterado' ? 'Listo, quedó como enterado' : `Listo: ${PASADO[a.accion]}`); }
    if (capaActual && el.closest('.capa')) abrirAviso(a.id); else refrescar();
  },
  'resp-fila': (d, el) => ACC.responder({ id: d.id, r: 'si' }, el),
  'consulta-resp': d => { abrirConsulta(d.id); ACC['cc-abrir-respuesta'](); },
  'ir-bandeja': () => { sonar('pestana'); irA('pendientes'); },
  't-filtro': d => { vista.tFiltro = vista.tFiltro === d.f ? null : d.f; sonar('interruptor'); refrescar(); },
  'leg-todos': d => abrirListaTodos(d.id),
  'leg-todos-volver': d => { const l = LISTAS.get(d.id); if (l && l.volver) l.volver(); else cerrarHoja(); },
  'esp-abrir': (d, el) => { lugarDeLinea(el); vista.espPila = [...(vista.espPila || []), d.id]; vista.espF = null; sonar('pestana'); refrescar(); },
  'esp-volver': () => { vista.espPila = (vista.espPila || []).slice(0, -1); refrescar(); },
  'esp-filtro': d => { vista.espF = d.id; refrescar(); },
  'ofi-ir': d => { vista.ofi = d.id; refrescar(); },
  'rep-abrir': () => { vista.rep = true; sonar('pestana'); refrescar(); },
  'rep-ver': d => abrirReporte(d.id),
  'rep-filtro': d => { filtroRep[d.id] = d.f; sonar('interruptor'); abrirReporte(d.id); },
  'rep-volver': () => { vista.rep = false; refrescar(); },
  'rep-per': d => { vista.repP = d.id; sonar('interruptor'); refrescar(); },
  'rep-lista': d => { const l = LISTAS.get(d.id); if (!l || !l.filas.length) { toast('No hay nada en este período'); return; } abrirListaTodos(d.id); },
  'rep-pdf': d => exportarReportes(d.id),
  'rep-xls': d => exportarReportesXls(d.id),
  'ofi-volver': () => { vista.ofi = null; vista.bolG = null; vista.aeG = null; refrescar(); },
  'aula-ir': d => { vista.aulaSub = { t: d.id }; sonar('pestana'); refrescar(); },
  'aula-docente': d => { abrirDocenteAula(d.n, d.g); },
  'rol-sel': d => { vista.rolSel = d.id; sonar('pestana'); refrescar(); },
  'rol-fn': d => { if (d.r === 'gestion' && d.f === 'h:roles') return; S.cambiarRol(d.r, d.f, !valorRol(d.r, d.f)); vibrar('tap'); refrescar(); },
  'leg-fam-tarea': d => abrirConPara('tramite', { familias: [d.f], equipo: [], alc: U.rol === 'docente' ? { tipo: 'grupo', id: d.g } : { tipo: 'todos' } }),
  'leg-fam-msj': d => abrirConPara('consulta', { familias: [d.f], equipo: [], alc: U.rol === 'docente' ? { tipo: 'grupo', id: d.g } : { tipo: 'todos' } }),
  'aula-docente-msj': d => { if (U.rol !== 'familia') return abrirConPara('consulta', { equipo: [d.id], familias: [] });
    // La familia le escribe a ese docente, desde el aula de su hijo
    cerrarHoja(true); abrirNuevo(); const u = USUARIOS.find(x => x.id === d.id), ppal = u && grupoPorId(d.g).docente === u.nombre; Object.assign(borrador, { tipo: 'consulta', eligiendo: false, dests: [{ tipo: 'docente', grupo: d.g, ...(ppal ? {} : { id: d.id }) }] }); dibujarPublicar(); },
  'aula-docente-tarea': d => abrirConPara('tramite', { equipo: [d.id], familias: [] }),
  'aula-alumnos': (d, el) => { lugarDeLinea(el); vista.aulaSub = { t: 'alumnos', g: d.g }; sonar('pestana'); refrescar(); },
  'aula-sub-volver': () => { vista.aulaSub = null; vista.bolG = null; refrescar(); },
  'ver-lejos': () => { vista.verLejos = true; sonar('pagina'); refrescar(); },
  'aula-filtro': d => { vista.aula = d.id; refrescar(); },
  'com-filtro': d => { vista.com = d.id; refrescar(); },
  'seg-filtro': d => { vista.seg = d.id; refrescar(); },
  'seguimiento-aviso': d => abrirSeguimientoAviso(d.id),
  'aula-grupo': d => { vista.grupoAula = d.id; sonar('pestana'); refrescar(); },
  'aula-ver': d => { vista.verEnviados = d.faltan ? 'faltan' : 'todo'; irA('pendientes'); },
  'aula-volver': () => { vista.aulaLista = false; refrescar(); },
  'busca-f': d => { const e = estadoBusca(d.k); if (d.id === 'sinleer') e.sinLeer = !e.sinLeer; else if (d.id === 'enviados') e.enviados = !e.enviados; else e.tipo = e.tipo === d.id ? null : d.id; sonar('interruptor'); refrescar(); },
  avance: d => abrirAvance(d.t, d.id),
  'recordar-uno': d => { recordarAvance(d.t, d.id); const a = d.t === 'aviso' && S.aviso(d.id);
    if (d.t === 'tramite') abrirTarea(d.id); else if (d.t === 'consulta') { const c = S.estado().consultas.find(x => (x.lote || x.id) === d.id); if (c) abrirConsulta(c.id); }
    else if (a && a.forma) abrirRetiro(d.id); else abrirAviso(d.id); },
  'recordar-c': d => { const c = S.consulta(d.id); if (!c) return; c.recordada = new Date().toISOString(); S.guardar(); sonar('fija'); toast('Recordatorio enviado'); abrirConsulta(d.id); },
  'avance-filtro': d => abrirAvance(d.t, d.id, d.f),
  'avance-recordar': d => { recordarAvance(d.t, d.id); abrirAvance(d.t, d.id); },
  'seg-det-filtro': d => abrirSeguimientoAviso(d.id, d.f),
  'evento-det': d => abrirEventoDetalle(d.id),
  recordar: d => {
    const a = S.aviso(d.id); const s = S.seguimiento(a, gruposUsuario());
    S.recordar(a.id, s.faltan.length); sonar('fija'); cerrarHoja(); toast(`Recordatorio enviado a ${s.faltan.length} familias`); refrescar();
  },
  publicar: () => abrirPublicar(),
  nuevo: () => abrirNuevo(),
  'nuevo-inicio': () => {
    abrirNuevo();
    if (U.rol === 'familia') return;
    borrador.conTarea = true;
    const ts = tiposNuevo(borrador);
    if (ts.length && !ts.some(([k]) => k === borrador.tipo)) borrador.tipo = ts[0][0];
    dibujarPublicar();
  },
  'nueva-tarea': () => { abrirNuevo(); Object.assign(borrador, { tipo: 'tramite', soloTarea: true }); dibujarPublicar(); },
  'nv-mod': d => { const b = borrador; if (!linkPendiente()) return; b.hojaMod = d.v; b.fechaRecien = true; b.panel = null; vibrar('tap'); dibujarPublicar(); },
  'mod-listo': () => { const b = borrador; if (!linkPendiente()) return; b.hojaMod = null; b.panel = null; vibrar('tap'); dibujarPublicar(); },
  'fecha-quitar': () => { const b = borrador; if (b.tipo === 'tramite') { b.vence = ''; b.venceHora = ''; } else { b.esEvento = false; b.sala = null; b.reserva = false; if (b.accion === 'agendar') b.accion = 'enterado'; } b.eligiendoFecha = false; b.panel = null; vibrar('tap'); dibujarPublicar(); },
  'fecha-listo': () => { const b = borrador; b.eligiendoFecha = false; b.panel = null; vibrar('tap'); dibujarPublicar(); },
  'nv-turnos': () => { const b = borrador; if (b.accion === 'agendar') b.accion = 'enterado'; else ACC['nv-pide']({ v: 'agendar' }); vibrar('tap'); dibujarPublicar(); },
  'nv-panel': d => {
    const b = borrador;
    if (['fecha', 'ausfecha', 'vence'].includes(d.v) && !b.prearmar) { b.eligiendoFecha = true; b.fechaRecien = true; if (d.v === 'fecha') b.esEvento = true; if (d.v === 'vence' && !b.vence) b.vence = isoDiaRel(2); dibujarPublicar(); return; }
    if (d.v === 'vinculo') { if (!linkPendiente()) return; b.eligiendoTarea = 'vinculo'; b.busca = ''; dibujarPublicar(); return; }
    if (d.v === 'existente') { if (!linkPendiente()) return; b.eligiendoTarea = 'tramite'; b.busca = ''; dibujarPublicar(); return; }
    if (d.v === 'tarea' && b.tareaExistente) return; // la tarea adjunta ya se ve abajo; la X la saca
    if (b.panel === 'adj' && !linkPendiente()) return;
    if (b.panel === 'tarea') soltarTareaVacia(b);
    b.panel = b.panel === d.v ? null : d.v;
    if (b.panel === 'fecha') b.esEvento = true;
    if (b.panel === 'vence' && !b.vence) b.vence = isoDiaRel(2);
    if (b.panel === 'tarea') b.tareaOn = true;
    dibujarPublicar();
  },
  'nv-tex-abrir': d => { borrador.eligiendoTarea = d.v; borrador.busca = ''; dibujarPublicar(); },
  'nv-tex-volver': () => { borrador.eligiendoTarea = null; dibujarPublicar(); },
  'nv-tex': d => {
    const b = borrador, t = S.estado().tareas.find(x => x.id === d.id);
    if (t) Object.assign(b, { tareaExistente: t.id, tareaOn: false, tareaTitulo: '', tareaTexto: '', panel: null });
    b.eligiendoTarea = null; dibujarPublicar();
  },
  'nv-vin': d => { const b = borrador; b.vinculo = { tipo: d.t, id: d.id }; b.eligiendoTarea = null; b.panel = null; dibujarPublicar(); },
  'nv-vin-quitar': () => { borrador.vinculo = null; dibujarPublicar(); },
  'nv-tex-quitar': () => { const b = borrador; b.tareaExistente = null; dibujarPublicar(); },
  'nv-quitar': d => { const b = borrador; if (d.v === 'fecha') { b.esEvento = false; if (b.sala) { b.sala = null; b.reserva = false; if (!b.reunion) sinReunionVacia(b); } } if (d.v === 'vence') { b.vence = ''; b.venceHora = ''; } if (d.v === 'tarea') { b.tareaOn = false; b.tareaTitulo = ''; b.tareaTexto = ''; b.tareaExistente = null; } if (d.v === 'plazo') b.prePlazo = null; b.panel = null; dibujarPublicar(); },
  'nv-previa': () => { const b = borrador; if (!puedePrevia(b)) return; if (b.panel === 'tarea') soltarTareaVacia(b); b.panel = null; b.previa = true; dibujarPublicar(); },
  'prev-enviar': () => { const b = borrador; b.previa = false; b.verResp = false; dibujarPublicar(); ACC['pub-enviar'](); },
  'prev-resp': () => { borrador.verResp = true; dibujarPublicar(); },
  'prev-pide': d => {
    const b = borrador;
    // Elegir horario necesita los días y los turnos: vuelve a la pantalla con eso abierto
    if (d.v === 'agendar') { ACC['nv-pide']({ v: 'agendar' }); b.previa = false; b.verResp = false; b.panel = 'pide'; dibujarPublicar(); toast('Elegí los días y los horarios de los turnos'); return; }
    b.accion = d.v; b.verResp = false; vibrar('tap'); dibujarPublicar();
  },
  'nv-previa-volver': () => { borrador.previa = false; dibujarPublicar(); },
  'nv-imp': d => {
    const b = borrador, ya = d.v === 'urgente' ? b.prioridad === 'urgente' : !!b.destacado && b.prioridad !== 'urgente';
    b.prioridad = !ya && d.v === 'urgente' ? 'urgente' : 'info'; b.destacado = !ya && d.v === 'destacado';
    dibujarPublicar();
    if (!ya) toast(d.v === 'urgente' ? 'Urgente: suena aunque tengan los avisos en silencio. Usalo solo para lo que no puede esperar.' : 'Destacado: aparece arriba en el Inicio de quien lo recibe hasta que responda.', 3600);
  },
  'nv-destacado': () => { const b = borrador; b.destacado = !b.destacado; dibujarPublicar(); if (b.destacado) toast('Destacado: aparece arriba en el Inicio de quien lo recibe hasta que responda.', 3600); },
  'nv-urgente': () => { const b = borrador; b.prioridad = b.prioridad === 'urgente' ? 'info' : 'urgente'; dibujarPublicar(); if (b.prioridad === 'urgente') toast('Urgente: suena aunque tengan los avisos en silencio. Usalo solo para lo que no puede esperar.', 3600); },
  'nv-para': () => { const b = borrador; if (b.panel === 'adj' && !linkPendiente()) return; if (b.panel === 'tarea') { soltarTareaVacia(b); b.panel = null; } b.eligiendo = true; b.busca = ''; dibujarPublicar(); },
  'nvf-dest': d => {
    const b = borrador, x = d.t === 'docente' ? { tipo: 'docente', grupo: d.g, ...(d.id ? { id: d.id } : {}) } : { tipo: 'tema', t: d.v };
    const i = b.dests.findIndex(y => mismoDest(x, y));
    if (i >= 0) b.dests.splice(i, 1); else b.dests.push(x);
    dibujarPublicar();
  },
  'nv-listo': () => { if (U.rol === 'familia' && !borrador.dests.length) { toast('Elegí de qué se trata'); return; } borrador.eligiendo = false; dibujarPublicar(); const m = capaActual && capaActual.querySelector('.modal'); if (m) m.scrollTop = 0; },
  // En Aviso las familias y el equipo se suman: tocar lo ya elegido lo saca, si queda alguien del equipo
  'nv-todo': () => { const b = borrador, mx = mixPara(b), era = !b.sinFam && !b.familias.length && (U.rol === 'docente' || b.alc.tipo === 'todos'); b.familias = []; b.docs = []; if (!mx) b.equipo = []; b.alc = U.rol === 'docente' ? { tipo: 'grupo', id: b.alc.id } : { tipo: 'todos' }; b.sinFam = mx && b.equipo.length > 0 && era; b.famTocado = true; dibujarPublicar(); },
  'nv-alc': d => { const b = borrador, mx = mixPara(b), era = !b.sinFam && !b.familias.length && b.alc.tipo === d.t && b.alc.id === d.v; b.familias = []; b.docs = []; if (!mx) b.equipo = []; b.alc = { tipo: d.t, id: d.v }; b.sinFam = mx && b.equipo.length > 0 && era; b.famTocado = true; dibujarPublicar(); },
  'nv-doc': d => { const b = borrador, ds = b.docs; b.docs = ds.includes(d.id) ? ds.filter(x => x !== d.id) : [...ds, d.id]; dibujarPublicar(); },
  'nv-esp': d => { const b = borrador, ids = idsEsp(d.id), todos = ids.every(x => b.equipo.includes(x)); antesDeEquipo(b); b.equipo = todos ? b.equipo.filter(x => !ids.includes(x)) : [...new Set([...b.equipo, ...ids])]; despuesDeEquipo(b); dibujarPublicar(); },
  'nv-eq': d => { const b = borrador; antesDeEquipo(b); b.equipo = b.equipo.includes(d.id) ? b.equipo.filter(x => x !== d.id) : [...b.equipo, d.id]; despuesDeEquipo(b); dibujarPublicar(); },
  'nv-pide': d => {
    const b = borrador; b.accion = d.v;
    // Agenda deja el panel abierto: día, desde, hasta y cada cuántos minutos. Los turnos salen solos
    if (d.v === 'agendar') {
      b.esEvento = true; b.turnoMin = b.turnoMin || '15';
      if (!b.dias || !b.dias.length) { const [h, m] = b.hora.split(':').map(Number); b.dias = [{ dia: b.dia, desde: b.hora, hasta: String(Math.min(23, h + 2)).padStart(2, '0') + ':' + String(m).padStart(2, '0') }]; }
    }
    else b.panel = null;
    dibujarPublicar();
  },
  // Agenda: otro día con el mismo horario que el último (el siguiente día hábil); la X lo saca
  'ag-mas': () => {
    const b = borrador, u = b.dias[b.dias.length - 1];
    const f = deIso(u.dia); do f.setDate(f.getDate() + 1); while (f.getDay() === 0 || f.getDay() === 6);
    b.dias.push({ dia: isoDia(f), desde: u.desde, hasta: u.hasta }); dibujarPublicar();
  },
  'ag-quitar': d => { const b = borrador; b.dias.splice(+d.i, 1); dibujarPublicar(); },
  'dest-ir': d => { clearInterval(destTimer); destTimer = null; destIr(+d.i); },
  'turno-elegir': d => abrirTurnos(d.id),
  turno: d => {
    const a = S.aviso(d.id);
    if (!S.elegirTurno(a.id, U.familia, d.h)) { toast('Ese turno se acaba de ocupar. Elegí otro.'); abrirTurnos(a.id); return; }
    sonar('sello'); vibrar('exito'); insignias();
    toast(`Tu turno: ${txtTurno(d.h)}`);
    abrirAviso(a.id);
  },
  'nv-fam': d => { const b = borrador, f = b.familias; if (!mixPara(b)) b.equipo = []; b.sinFam = false; b.famTocado = true; if (U.rol !== 'docente') b.alc = { tipo: 'todos' }; b.familias = f.includes(d.id) ? f.filter(x => x !== d.id) : [...f, d.id]; dibujarPublicar(); },
  pub: d => {
    const v = d.v, b = borrador;
    // El personal sale de su ausencia al cambiar de tipo. La familia, al pasar a Aviso, arranca en Retiro (o en el que tenía)
    if (d.k === 'tipo' && b.tipo !== v) {
      if (U.rol !== 'familia') { if (forma(b) === 'ausencia') b.equipo = []; b.forma = null; if (v === 'aviso' && b.equipo.length && !b.familias.length) b.sinFam = true; if (b.plantilla) { b.plantilla = null; b.docs = []; if (b.titulo === tituloBoletinNuevo()) b.titulo = ''; } }
      else if (v === 'aviso') entrarForma(b, b.forma || 'retiro');
      else if (forma(b)) b.dests = [...new Set(b.rHijos)].map(g => ({ tipo: 'docente', grupo: g }));
    }
    if (d.k === 'tipo' && b.tipo !== v) b.panel = null;
    b[d.k] = d.k === 'esEvento' || d.k === 'tareaOn' ? v === 'true' : (v === '' ? null : v); if (d.k === 'alcTipo') b.alcId = v === 'nivel' ? 'pri' : v === 'grupo' ? GRUPOS[0].id : null; dibujarPublicar();
  },
  // Formularios ya armados de Aviso: la familia elige uno; el personal prende o apaga su ausencia
  // Boletín: cambia a quién va (docentes, cada uno su área)
  'nv-bol': () => {
    const b = borrador; if (b.plantilla === 'boletin') return;
    b.plantilla = 'boletin'; b.docs = []; b.familias = []; b.equipo = [];
    if (!b.titulo.trim()) b.titulo = tituloBoletinNuevo();
    b.panel = null; vibrar('tap'); sonar('fija'); dibujarPublicar();
  },
  'nv-ent': d => { const b = borrador; if (b.plantilla === 'boletin') { b.plantilla = null; b.docs = []; if (b.titulo === tituloBoletinNuevo()) b.titulo = ''; }
    if (d.v === 'compra') { b.equipo = comprasIds(); b.familias = []; } else if (b.entrega === 'compra') b.equipo = [];
    b.entrega = d.v; vibrar('tap'); dibujarPublicar(); },
  // Elegir una prearmada al escribir qué hay que hacer. Boletín hace lo mismo que antes; las demás traen lo que armó Gestión
  'nv-pre': d => {
    const b = borrador, p = prePorId(d.id); if (!p) return;
    b.eligiendoPre = false;
    if (p.base) { if (b.tipo !== 'aviso') ACC.pub({ k: 'tipo', v: 'aviso' }); ACC['nv-fijo']({ v: p.base }); return; }
    b.receta = recetaDe(p);
    if (b.receta.fecha !== 'obligatoria') { b.esEvento = false; }
    else if (p.tipo === 'aviso' && !b.esEvento) { b.esEvento = true; if (!b.hora) b.hora = proximaMedia(); }
    const t = p.tipo === 'aviso' ? 'aviso' : 'tramite';
    if (b.tipo !== t) ACC.pub({ k: 'tipo', v: t });
    // Aviso prearmado: llena título, texto y qué pide; a quién va, solo si Gestión lo dejó elegido. Todo se puede cambiar
    if (t === 'aviso') {
      b.plantilla = p.id; b.titulo = p.nombre; ponerTextoPre(b, p);
      if (p.para && paraPreValido(p.para)) { const x = borradorPre(p); Object.assign(b, { alc: x.alc, familias: x.familias, equipo: x.equipo, sinFam: x.sinFam, famTocado: true, paraVacio: false }); }
      b.panel = null;
      if (p.turnoMin) b.turnoMin = p.turnoMin;
      if ((p.accion || 'enterado') !== (b.accion || 'enterado')) ACC['nv-pide']({ v: p.accion || 'enterado' });
      // Con Agenda queda abierto Pide: quien lo manda pone los días y el horario
      if (b.accion === 'agendar') { b.panel = null; b.esEvento = true; b.eligiendoFecha = true; b.fechaRecien = true; }
      vibrar('tap'); sonar('fija'); dibujarPublicar(); return;
    }
    if (p.fija) {
      b.titulo = ''; ACC['nv-bol']();
      ponerTextoPre(b, p);
      if (p.plazo) { const v = isoDiaRel(p.plazo); b.vence = v < minVence(b) ? minVence(b) : v; }
      dibujarPublicar(); return;
    }
    b.plantilla = p.id; b.docs = []; b.titulo = p.nombre;
    ponerTextoPre(b, p);
    if ((p.equipo || []).length || (p.familias || []).length) { b.equipo = (p.equipo || []).slice(); b.familias = (p.familias || []).slice(); }
    if (p.plazo) { const v = isoDiaRel(p.plazo); b.vence = v < minVence(b) ? minVence(b) : v; }
    b.panel = null; vibrar('tap'); sonar('fija'); dibujarPublicar();
  },
  'nv-pre-quitar': () => {
    const b = borrador, p = prePorId(b.plantilla);
    // Se va la pastilla y queda solo lo escrito al lado
    if (b.plantilla === 'boletin') { b.docs = []; if (b.titulo === tituloBoletinNuevo()) b.titulo = ''; }
    if (p && sinTildes(b.titulo).startsWith(sinTildes(p.nombre))) b.titulo = b.titulo.slice(p.nombre.length).trim();
    if (b.preTexto && b.texto === b.preTexto) { b.texto = ''; b.preTexto = ''; }
    b.plantilla = null; vibrar('tap'); dibujarPublicar();
    const i = capaActual && capaActual.querySelector('[data-campo="titulo"]'); if (i) i.focus();
  },
  'pre-nueva': d => abrirPrearmar(null, d.t || 'tramite'),
  'pre-editar': d => { const p = prePorId(d.id); if (p) abrirPrearmar(p, p.tipo === 'aviso' ? 'aviso' : 'tramite'); },
  'rc-fecha': d => { borrador.preReceta.fecha = d.v; vibrar('tap'); dibujarPublicar(); },
  'rc-sw': d => {
    const rc = borrador.preReceta;
    if (d.k === 'lugar') rc.lugar = rc.lugar === 'no' ? 'libre' : 'no';
    else if (d.k === 'motivo') { rc.motivo = (rc.motivo || []).length ? null : (borrador.rcMotivos || 'Justificada, Injustificada, Otra').split(',').map(x => x.trim()).filter(Boolean); if (rc.motivo && !borrador.rcMotivos) borrador.rcMotivos = rc.motivo.join(', '); }
    else rc[d.k] = rc[d.k] === false || !rc[d.k] ? true : false;
    vibrar('tap'); dibujarPublicar();
  },
  'pre-rol': d => { const b = borrador, l = b.preRoles; b.preRoles = l.includes(d.v) ? l.filter(x => x !== d.v) : [...l, d.v]; vibrar('tap'); dibujarPublicar(); },
  'pre-para-libre': () => { Object.assign(borrador, { familias: [], equipo: [], alc: { tipo: 'todos' }, sinFam: true, famTocado: false, paraVacio: true }); vibrar('tap'); dibujarPublicar(); },
  'pre-todas': () => { const b = borrador; b.eligiendoPre = true; b.preFiltro = b.tipo; b.busca = ''; vibrar('tap'); dibujarPublicar(); },
  'pre-todas-volver': () => { borrador.eligiendoPre = false; dibujarPublicar(); },
  'pre-filtro': d => { borrador.preFiltro = d.v; vibrar('tap'); dibujarPublicar(); },
  'pre-plazo': d => { borrador.prePlazo = +d.v; borrador.panel = null; vibrar('tap'); dibujarPublicar(); },
  'pre-borrar': () => { const id = borrador.prearmar && borrador.prearmar.id; if (!id) return; S.borrarPrearmada(id); cerrarHoja(true); toast(borrador.tipo === 'aviso' ? 'Borrado' : 'Borrada'); refrescar(); },
  'bol-diseno': () => {
    const g = bolPedido(borrador).grupos[0] || GRUPOS_BOL[0], al = S.alumnos(g)[0];
    const notas = {}; Object.keys(AREAS_GRUPO[g]).forEach((area, i) => { notas[`${g}|${area}|${al.k}`] = { e: ESCALA[i % ESCALA.length], t: 'Acá va lo que escribe el docente de esta área.' }; });
    abrirHoja(`<div class="det">${htmlBoletin({ titulo: borrador.titulo || tituloBoletinNuevo(), notas }, g, al)}<button class="boton boton-fantasma" data-acc="bol-diseno-volver">Volver</button></div>`);
  },
  'bol-diseno-volver': () => dibujarPublicar(),

  'bol-ir': d => irAlumnoBol(d.id, +d.i),
  'bol-lista': d => { vista.bolLista = vista.bolLista === d.id ? null : d.id; abrirParte(d.id); },
  'bol-escala': d => {
    const { b, g, area } = deParte(d.id), al = S.alumnos(g)[cargaBol[d.id] || 0];
    const ta = capaActual && capaActual.querySelector('textarea[data-bol]');
    if (ta) S.ponerNota(b.id, g, area, al.k, 't', ta.value);
    S.ponerNota(b.id, g, area, al.k, 'e', d.v); vibrar('tap'); sonar('fija'); abrirParte(d.id);
  },
  'bol-hecho': d => {
    const { b, g, area } = deParte(d.id);
    const f = S.faltanNotas(b, g, area);
    if (f.length) { toast(f.length === 1 ? `Falta ${f[0].nombre}` : `Faltan ${f.length} alumnos. Te llevo al primero.`); vista.bolLista = null; abrirParte(d.id, S.alumnos(g).findIndex(x => x.k === f[0].k)); return; }
    guardarTextoBol(d.id);
    const e = S.entregarParte(b.id, `${g}|${area}`); sonar(e && e.etapa === 'listo' ? 'ascenso' : 'sello'); vibrar('exito'); insignias();
    toast(e && e.etapa === 'revisar' ? `Hecha. La revisa ${nomCorto(S.revisaAhora(b, S.parteDe(b, `${g}|${area}`)))}` : 'Listo, tu parte quedó hecha');
    cerrarHoja(true); abrirParteT(idParte(b, S.parteDe(b, `${g}|${area}`)));
  },
  'bol-abrir': d => { vista.bolLista = null; cerrarHoja(true); abrirParte(d.id); },
  'bol-tarea': d => { const { t, p } = deIdParte(d.id); if (t && p) guardarTextoBol(`${t.id}|${p.id}`); cerrarHoja(true); abrirParteT(d.id); },
  'bol-ver': d => abrirBoletinAlumno(d.id, d.g, d.k, d.aviso || null),
  'bol-reunion': d => { if (!puedeReunion(d.g) || S.reunionHecha(d.id, d.k)) return; S.marcarReunion(d.id, d.k, U.nombre); sonar('ascenso'); vibrar('exito'); toast('Listo. La familia ya ve el boletín'); const al = S.alumnos(d.g).find(x => x.k === d.k); if (al) { const [fid, ...n] = d.k.split(':'); abrirAlumnoAE(fid, n.join(':')); } },
  'bol-rev': d => abrirRevision(d.id, d.g, +d.i || 0),
  'bol-entregar': d => entregarBoletin(d.id, d.g),
  'bol-pdf': d => exportarBoletin(d.id, d.g, d.k || null),
  'bol-recordar': d => {
    const b = S.boletin(d.id), ps = S.partesTarea(b).filter(p => p.g === d.g && S.etapa(b, p).etapa === 'hacer');
    S.recordarPartes(d.id, ps.map(p => p.id)); sonar('fija'); vibrar('tap');
    toast(`Le recordamos a ${unirY(ps.map(p => nomCorto(p.quien)))}`); abrirCursoBol(d.id, d.g);
  },
  'boletin-grupo': d => { const [bid, g] = d.id.split('|'); abrirCursoBol(bid, g); },
  'rut-abrir': d => abrirRuteo(d.id),
  'rol-rut': d => {
    const sel = rut(d.k);
    if (sel.includes(d.r) && sel.length === 1) { toast('Tiene que llegarle al menos a una sección'); return; }
    S.cambiarRuteo(d.k, SEC_RECIBEN.filter(x => (x === d.r ? !sel.includes(x) : sel.includes(x)))); sonar('fija'); vibrar('tap'); refrescar();
  },
  'rut-sec': d => {
    const sel = rut(d.k);
    if (sel.includes(d.v) && sel.length === 1) { toast('Tiene que llegarle al menos a una sección'); return; }
    const nuevo = SEC_RECIBEN.filter(x => (x === d.v ? !sel.includes(x) : sel.includes(x)));
    S.cambiarRuteo(d.k, nuevo); sonar('fija'); vibrar('tap');
    abrirRuteo(d.k);
  },
  'hoja-listo': () => cerrarHoja(),
  'per-abrir': d => abrirPerfil(d.id),
  'per-esp': d => {
    const x = equipoTodo().find(y => y.id === d.id); if (!x) return;
    const sel = espaciosDe(x), nuevo = sel.includes(d.v) ? sel.filter(e => e !== d.v) : [...sel, d.v];
    if (!nuevo.length) { toast('Tiene que estar en al menos un espacio'); return; }
    S.cambiarEspacios(d.id, nuevo); sonar('fija'); vibrar('tap'); abrirPerfil(d.id);
  },
  'ae-grupo': d => { vista.aeG = d.g; sonar('pestana'); refrescar(); },
  'ae-volver': () => { vista.aeG = null; refrescar(); },
  'ae-area': d => abrirArea(d.g, d.a || ''),
  'ae-area-ok': d => {
    const actual = d.a ? AREAS_GRUPO[d.g][d.a] : grupoPorId(d.g).docente;
    if (d.n === actual) { cerrarHoja(); return; }
    S.asignar(d.g, d.a || null, d.n); cerrarHoja(true); sonar('fija'); vibrar('exito');
    toast(`${d.a ? AREAS[d.a] : 'El grupo'} de ${grupoPorId(d.g).nombre}: ahora ${d.n}`); refrescar();
  },
  'ae-alumno': d => abrirAlumnoAE(d.f, d.n),
  'ae-ejemplo': () => abrirPrevia(leerPlanilla(PLANILLA_EJEMPLO)),
  'ae-sumar': () => sumarPrevia(),
  'ae-alta': d => { Object.assign(bal, { nombre: '', apellido: '', grupo: d.g || '', c: { nombre: '', vinculo: 'Mamá', mail: '', tel: '' } }); abrirAltaAE(); },
  'alc-vinculo': d => { bal.c.vinculo = d.v; abrirAltaAE(); },
  'ct-vinculo': d => { bc2.vinculo = d.v; abrirContactoAE(); },
  'ae-guardar-al': () => {
    const err = !bal.nombre.trim() || !bal.apellido.trim() ? 'Falta el nombre del alumno' : !bal.grupo ? 'Falta el curso' : errorContacto(bal.c);
    if (err) { toast(err); return; }
    const { familia: f, hermano } = S.altaAlumno({ nombre: bal.nombre, apellido: bal.apellido, grupo: bal.grupo, contacto: bal.c });
    sonar('sello'); vibrar('exito'); cerrarHoja(); refrescar();
    toast(hermano ? `${bal.nombre.trim()} se sumó a ${f.nombre}` : SIN_MAIL ? `${bal.nombre.trim()} quedó en ${f.nombre}. La invitación por mail aún no sale.` : `Invitación enviada a ${bal.c.mail.trim().toLowerCase()}`, SIN_MAIL && !hermano ? 3600 : undefined);
  },
  'ae-contacto': d => {
    const f = S.familia(d.f), c = d.id ? S.contactos(f).find(x => x.id === d.id) : null;
    Object.assign(bc2, { fid: d.f, id: d.id || null, al: d.n, nombre: c ? c.nombre : '', vinculo: c ? c.vinculo : 'Mamá', mail: c ? c.mail : '', tel: c ? c.tel : '' });
    cerrarHoja(true); abrirContactoAE();
  },
  'ae-guardar-c': () => {
    const err = errorContacto(bc2); if (err) { toast(err); return; }
    const otra = S.familiaDeMail(bc2.mail);
    if (otra && otra.id !== bc2.fid) { toast(`Ese mail ya es de ${otra.nombre}`); return; }
    let msj;
    if (bc2.id) { const r = S.editarContacto(bc2.fid, bc2.id, bc2); msj = r && r.cambia && !SIN_MAIL ? `Invitación enviada a ${r.contacto.mail}` : 'Contacto guardado'; }
    else { const n = S.agregarContacto(bc2.fid, bc2); msj = SIN_MAIL ? 'Contacto guardado. La invitación por mail aún no sale.' : `Invitación enviada a ${n.mail}`; }
    sonar('sello'); cerrarHoja(true); abrirAlumnoAE(bc2.fid, bc2.al); toast(msj);
  },
  'ae-reenviar': () => { const c = S.reenviarInvitacion(bc2.fid, bc2.id); sonar('fija'); toast(`Invitación reenviada a ${c.mail}`); },
  'ae-quitar-c': () => { S.quitarContacto(bc2.fid, bc2.id); cerrarHoja(true); abrirAlumnoAE(bc2.fid, bc2.al); },
  'ae-baja': d => {
    const f = S.familia(d.f), a = f.alumnos.find(x => x.nombre === d.n);
    cerrarHoja(true);
    abrirHoja(`<div class="hoja-centro"><h2>¿Dar de baja a ${esc(d.n)}?</h2><p class="texto">Sale de ${esc(grupoPorId(a.grupo).nombre)}.${f.alumnos.length === 1 ? ' Su familia deja de recibir avisos y no puede entrar.' : ''}</p>
      <div class="botones"><button class="boton boton-primario" data-acc="ae-baja-si" data-f="${d.f}" data-n="${esc(d.n)}">Dar de baja</button><button class="boton boton-fantasma" data-acc="cerrar">Cancelar</button></div></div>`, { alCerrar: () => refrescar() });
  },
  'ae-baja-si': d => { S.bajaAlumno(d.f, d.n); cerrarHoja(); sonar('fija'); toast(`${d.n} quedó dado de baja`); },
  'per-sec': d => {
    const x = equipoTodo().find(y => y.id === d.id);
    if (!x || x.area === d.v) return;
    if (x.extra) S.cambiarPersona(d.id, d.v); else S.cambiarArea(d.id, d.v);
    sonar('fija'); vibrar('tap'); toast(`${x.nombre.split(' ')[0]} ahora está en ${secTxt(d.v)}`);
    abrirPerfil(d.id);
  },
  'per-quitar': d => { S.quitarPersona(d.id); cerrarHoja(); toast('Listo, lo quitamos'); },
  'sala-nueva': () => { Object.assign(bs, { id: null, nombre: '', quitar: false, abre: '08:00', cierra: '18:00', bloque: 30, fijos: [], fijoEd: null }); abrirSala(); },
  'sala-editar': d => { const x = S.sala(d.id); if (!x) return; Object.assign(bs, { id: x.id, nombre: x.nombre, quitar: false, abre: x.abre, cierra: x.cierra, bloque: x.bloque, fijos: x.fijos.map(y => ({ ...y })), fijoEd: null }); abrirSala(); },
  'sala-bloq': d => { bs.bloque = Number(d.v); vibrar('tap'); abrirSala(); },
  'sf-nuevo': () => { bs.fijos.push({ id: 'fj' + Date.now().toString(36), dia: 0, desde: bs.abre, hasta: finDefecto(bs.abre) > bs.cierra ? bs.cierra : finDefecto(bs.abre), titulo: '', nuevo: true }); bs.fijoEd = bs.fijos.length - 1; abrirSala(); },
  'sf-editar': d => { bs.fijoEd = Number(d.id); abrirSala(); },
  'sf-dia': d => { bs.fijos[bs.fijoEd].dia = Number(d.v); vibrar('tap'); abrirSala(); },
  'sf-quitar': () => { bs.fijos.splice(bs.fijoEd, 1); bs.fijoEd = null; abrirSala(); },
  'sf-listo': () => { const y = bs.fijos[bs.fijoEd], mal = fijoMal(y); if (mal) { toast(mal); return; } delete y.nuevo; bs.fijoEd = null; vibrar('tap'); abrirSala(); },
  'sala-quitar': () => { bs.quitar = true; abrirSala(); },
  'sala-quitar-no': () => { bs.quitar = false; abrirSala(); },
  'sala-quitar-ok': () => { const x = S.sala(bs.id); if (!x) return; S.quitarSala(x.id); sonar('sello'); cerrarHoja(); toast(`Quitaste ${x.nombre}`); },
  'sala-guardar': () => {
    const n = bs.nombre.trim();
    if (!n) { toast('Falta el nombre'); const i = capaActual && capaActual.querySelector('[data-bs="nombre"]'); if (i) i.focus(); return; }
    if (S.salas().some(x => x.id !== bs.id && x.nombre.toLowerCase() === n.toLowerCase())) { toast('Ya hay una sala con ese nombre'); return; }
    if (!bs.abre || !bs.cierra || bs.cierra <= bs.abre) { toast('Elegí de qué hora a qué hora se reserva'); return; }
    const mal = bs.fijos.map(fijoMal).find(Boolean);
    if (mal) { toast(mal); return; }
    const datos = { nombre: n, abre: bs.abre, cierra: bs.cierra, bloque: bs.bloque, fijos: bs.fijos.map(({ id, dia, desde, hasta, titulo }) => ({ id, dia, desde, hasta, titulo: (titulo || '').trim() })) };
    if (bs.id) S.guardarSala(bs.id, datos); else S.nuevaSala(datos);
    sonar('sello'); vibrar('exito'); cerrarHoja(); toast(bs.id ? 'Guardado' : `${n} quedó en Salas`);
  },
  'per-nuevo': () => { bp.nombre = ''; bp.area = 'secretaria'; abrirNuevaPersona(); },
  'pn-sec': d => { bp.area = d.v; abrirNuevaPersona(); },
  'pn-agregar': () => {
    if (!bp.nombre.trim()) { toast('Falta el nombre'); const i = capaActual && capaActual.querySelector('[data-pn="nombre"]'); if (i) i.focus(); return; }
    S.agregarPersona(bp.nombre.trim(), bp.area); sonar('sello'); vibrar('exito');
    cerrarHoja(); toast(`${bp.nombre.trim().split(' ')[0]} quedó en ${secTxt(bp.area)}`);
  },
  'nv-forma': d => {
    const b = borrador;
    // Reunión es un Aviso como cualquiera, ya con fecha y "Asiste" (se cambia en Pide; con Agenda cada familia elige su turno)
    // Reserva: un aviso con sala, día y horario. Empieza sin nadie en el Para y se puede mandar así
    if (d.v === 'reserva') {
      const on = !(b.reserva && !forma(b));
      if (forma(b)) { if (forma(b) === 'ausencia') b.equipo = []; b.forma = null; }
      if (b.reunion) { b.reunion = false; b.accion = 'enterado'; }
      b.reserva = on; b.sala = null; b.verSalas = on; b.panel = null; b.eligiendoFecha = on; b.fechaRecien = on; if (on) b.esEvento = true;
      if (on) { if (!b.famTocado && !b.equipo.length && !b.familias.length) { b.sinFam = true; b.paraVacio = true; } }
      else { b.esEvento = false; sinReunionVacia(b); }
      dibujarPublicar(); return;
    }
    if (d.v === 'reunion') {
      const on = !(b.reunion && !forma(b));
      if (forma(b)) { if (forma(b) === 'ausencia') b.equipo = []; b.forma = null; }
      b.reunion = on; b.esEvento = on; b.accion = on ? 'confirmar' : 'enterado'; b.panel = null; b.eligiendoFecha = on; b.fechaRecien = on;
      // La reunión empieza sin nadie en el Para: se elige a quién va
      if (on && !b.famTocado && !b.equipo.length && !b.familias.length) { b.sinFam = true; b.paraVacio = true; }
      if (!on) sinReunionVacia(b);
      dibujarPublicar(); return;
    }
    if (b.reunion) { b.reunion = false; b.esEvento = false; b.accion = 'enterado'; sinReunionVacia(b); }
    if (b.reserva) { b.reserva = false; b.sala = null; b.esEvento = false; sinReunionVacia(b); }
    if (U.rol !== 'familia' && forma(b) === d.v) { b.forma = null; b.equipo = []; } else entrarForma(b, d.v);
    b.panel = null; dibujarPublicar();
  },
  'nv-sala': d => {
    const b = borrador;
    // Tocar la sala elegida la suelta. Elegir una deja el Para vacío si no lo tocaste: sin nadie, es solo la reserva
    if (b.sala === d.v) { b.sala = null; b.reserva = b.fijo === 'reserva'; if (b.panel === 'fecha' && !b.reserva) b.panel = null; if (!b.reunion && !b.reserva) sinReunionVacia(b); vibrar('tap'); dibujarPublicar(); return; }
    b.sala = d.v; b.reserva = true; b.lugar = ''; b.esEvento = true; b.panel = 'fecha'; b.tramo = undefined;
    if (!b.dia || b.dia < hoyIso()) b.dia = hoyIso();
    if (b.hora && (!b.fin || b.fin <= b.hora)) b.fin = aHora(Math.min(aMin(b.hora) + 60, 23 * 60 + 59));
    // Sin hora todavía: se propone el primer horario libre de una hora
    if (!b.hora || S.chocaReserva(d.v, b.dia, b.hora, b.fin) || b.hora < S.sala(d.v).abre || b.fin > S.sala(d.v).cierra) salaEnDia(b, b.dia);
    if (!b.reunion && !b.famTocado && !b.equipo.length && !b.familias.length) { b.sinFam = true; b.paraVacio = true; }
    vibrar('tap'); dibujarPublicar();
  },
  'nv-tramo': d => { const b = borrador; b.tramo = b.tramo === d.id ? null : d.id; vibrar('tap'); dibujarPublicar(); },
  'nv-sala-dia': d => { salaEnDia(borrador, d.v); vibrar('tap'); dibujarPublicar(); },
  'nv-ver-cal': () => { borrador.verCal = true; dibujarPublicar(); const i = capaActual && capaActual.querySelector('[data-sala-dia]'); if (i) { i.focus(); try { i.showPicker(); } catch (e) { /* sin selector */ } } },
  'nv-bloque': d => {
    const b = borrador, [dia, h] = d.id.split('|'), sx = S.sala(b.sala);
    if (!sx) return;
    const n = rangoBloques(sx, b.hora && b.fin && b.dia === dia ? { desde: b.hora, hasta: b.fin } : null, h, dia);
    b.hora = n ? n[0] : ''; b.fin = n ? n[1] : ''; vibrar('tap'); dibujarPublicar();
  },
  'nv-ver-salas': () => { borrador.eligiendoSala = true; borrador.busca = ''; vibrar('tap'); dibujarPublicar(); },
  'nv-sala-lista': d => { const b = borrador; b.eligiendoSala = false; b.busca = ''; if (b.sala === d.v) { dibujarPublicar(); return; } ACC['nv-sala']({ v: d.v }); },
  'salas-lista-volver': () => { borrador.eligiendoSala = false; borrador.busca = ''; dibujarPublicar(); },
  // Mi ausencia, Reunión y Reserva: se eligen al escribir el título y quedan como pastilla
  'nv-fijo': d => {
    const b = borrador; if (!FIJOS[d.v]) return;
    if (b.fijo) ACC['nv-fijo-quitar']({ sin: true });
    b.plantilla = null;
    ACC['nv-forma']({ v: d.v });
    b.fijo = d.v; b.titulo = d.v === 'reunion' ? 'Reunión' : '';
    if (d.v === 'ausencia') b.panel = null;
    const pf = preFijoDe(d.v); b.receta = recetaDe(pf);
    if (d.v === 'reunion' && pf.accion) b.accion = pf.accion;
    if (pf.texto) ponerTextoPre(b, pf);
    if (b.receta.fecha === 'no' || b.receta.fecha === 'opcional') { b.esEvento = false; b.eligiendoFecha = false; }
    vibrar('tap'); sonar('fija'); dibujarPublicar();
  },
  'nv-fijo-quitar': d => {
    const b = borrador, v = b.fijo; if (!v) return;
    b.fijo = null; b.receta = null;
    if (v === 'reunion' || v === 'reserva' || forma(b) === 'ausencia') ACC['nv-forma']({ v });
    if (b.tipo === 'aviso' && !b.esEvento) { b.esEvento = true; if (!b.hora) b.hora = proximaMedia(); }
    if (v === 'reunion') b.titulo = b.titulo.replace(/^Reuni[oó]n\s*/i, '');
    if (v === 'reserva') { b.sala = null; b.verSalas = false; }
    b.panel = null;
    if (d && d.sin) return;
    vibrar('tap'); dibujarPublicar();
    const i = capaActual && capaActual.querySelector('[data-campo="titulo"]'); if (i) i.focus();
  },
  'nv-libre': d => { const b = borrador, [x, y] = d.v.split('|'); b.hora = x; b.fin = y; vibrar('tap'); dibujarPublicar(); },
  'nv-motivo': d => { borrador.rMotivo = d.v; dibujarPublicar(); },
  'nv-hijo': d => {
    const b = borrador;
    if (b.rHijos.includes(d.v)) { if (b.rHijos.length === 1) return; b.rHijos = b.rHijos.filter(g => g !== d.v); } else b.rHijos = [...b.rHijos, d.v];
    if (forma(b)) destPorDefecto(b);
    dibujarPublicar();
  },
  'pub-enviar': () => enviarPublicacion(),
  registrar: d => abrirRegistrar(d.id),
  medio: d => { vista.medio = d.v; abrirRegistrar(d.id); },
  'confirmar-pago': d => { sonar('sello'); vibrar('exito'); S.registrarPago(d.id, vista.medio || 'Transferencia'); refrescar(); abrirRecibo(d.id, true); toast('Pago registrado y recibo emitido'); },
  'ver-recibo': d => abrirRecibo(d.id),
  'ver-recibo-fam': d => { const p = S.estado().pagos.find(x => x.id === d.id); abrirHoja(`<div class="hoja-centro">${htmlRecibo(p)}<div class="botones"><button class="boton boton-fantasma" data-acc="cerrar">Cerrar</button></div></div>`); },
  'compartir-recibo': d => { const p = S.estado().pagos.find(x => x.id === d.id); const ok = p && enviarReciboAviso(p); cerrarHoja(); if (!ok) { toast('No se pudo mandar el recibo'); return; } sonar('sello'); vibrar('exito'); toast(`Recibo enviado a ${S.familia(p.familia).nombre}`); refrescar(); },
  'rec-mes': d => { vista.recMes = d.id; refrescar(); },

};
raiz.addEventListener('click', ev => {
  const el = ev.target.closest('[data-acc]');
  if (!el || !raiz.contains(el)) return;
  const f = ACC[el.dataset.acc];
  if (f) { ev.preventDefault(); f(el.dataset, el); }
});
document.addEventListener('touchstart', () => {}, { passive: true }); // iOS: habilita :active
// Sonido y vibración al tocar cualquier botón (el calendario y la barra tienen el suyo)
document.addEventListener('pointerdown', ev => {
  const b = ev.target.closest && ev.target.closest('button, a[href]');
  if (!b || b.disabled || b.closest('.cal-dia, .cal-ticket, .nav-tab, [data-sin-sonido]')) return;
  sonar('boton'); vibrar('tap');
}, true);
iniciarSonido();

// ---------- Arranque ----------
function iniciarSesion() {
  U = S.sesion();
  if (!U) { pantallaEntrada(); return; }
  P.activarPush(U.id);
  S.avisarVencimientos(hoyIso(), isoDiaRel(1)); // el día antes de vencer, aviso a quien la tiene que hacer
  ultN = null;
  crearNav();
  irA(PESTANAS[U.rol][0].id);
}
// Datos compartidos: se traen del servidor al abrir, al volver a la app, cada tanto y cuando llega un push.
let datosPendientes = false;
function datosNuevos() {
  if (!U) return;
  if (capaActual) { datosPendientes = true; return; } // no se cambia lo que está abierto: se actualiza al cerrar
  datosPendientes = false;
  refrescar();
}
async function traer() { if (await S.sincronizar()) datosNuevos(); }
window.addEventListener('enterado:datos', datosNuevos);
window.addEventListener('enterado:sin-guardar', () => toast('No se pudo guardar. Revisá la conexión.', 3200));
window.addEventListener('enterado:turno-ocupado', () => toast('Ese horario lo acaba de tomar otra familia. Elegí otro.', 3600));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') traer(); });
setInterval(() => { if (document.visibilityState === 'visible') traer(); }, 20000);
// Tocar una notificación abre lo que avisa.
async function abrirDesdeUrl(url) {
  try {
    const q = new URL(url, location.href).searchParams;
    const k = ['aviso', 'tarea', 'mensaje', 'retiro'].find(x => q.get(x));
    if (!k || !U) return;
    const id = q.get(k);
    const hay = () => k === 'aviso' ? S.aviso(id) : k === 'tarea' ? S.tarea(id) : k === 'mensaje' ? S.consulta(id) : S.retiro(id);
    if (!hay()) await traer();
    if (!hay()) return;
    if (k === 'tarea' && tab !== tabTareas()) irA(tabTareas());
    if (k === 'aviso') abrirAviso(id); else if (k === 'tarea') abrirTarea(id); else if (k === 'mensaje') abrirConsulta(id); else abrirRetiro(id);
  } catch (e) { /* nada */ }
}
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', ev => { if (ev.data && ev.data.tipo === 'abrir') abrirDesdeUrl(ev.data.url); });
P.registrar();
await S.cargar();
iniciarSesion();
if (/[?&](aviso|tarea|mensaje|retiro)=/.test(location.search)) { const u = location.href; history.replaceState(null, '', location.pathname); abrirDesdeUrl(u); }


// Enterado: MVP de comunicación institucional (datos de prueba en la base de Neon, compartidos por los 4 perfiles).
// Navegación: barra inferior de 4 pestañas, hojas que suben, toasts arriba.
import { ICONO } from './iconos.js';
import { INSTITUCION, NIVELES, GRUPOS, USUARIOS, grupoPorId, nivelPorId, textoAlcance, gruposDeAlcance, isoDia, mesesCuota, constancia, turnosDe, diasAgenda } from './datos.js';
import * as S from './estado.js';
import { iniciarSonido, sonar } from './sonido.js';
import { vibrar } from './haptica.js';
import { ajuste, cambiarAjuste } from './ajustes.js';
import * as P from './push.js';
import { pdfSimple } from './pdf.js';

const raiz = document.getElementById('app');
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
const fDiaCorto = iso => deIso(iso).toLocaleDateString(LOC, { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '');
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
const fichaTipo = (k, t = 40) => ficha(TIPO[k][0], t, ICONO[TIPO[k][1]]);
// Aviso: lo que informa el colegio o Administración. Mensaje: una charla de ida y vuelta, la empiece quien la empiece.
// Tarea: alguien le pide algo concreto a otro (en los dos sentidos y entre el personal).
const tipoConsulta = c => (c.tema === 'documento' || c.tema === 'pedido' ? 'tramite' : c.de === 'personal' && c.destino === 'administracion' ? 'aviso' : 'consulta');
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
const pushActivo = () => ajuste('avisos') && P.permiso() === 'granted';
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
      ${p.id === 'pendientes' ? '<span class="nav-insignia roja" hidden></span>' : ''}
    </button>`).join('');
  nav.addEventListener('click', ev => {
    const b = ev.target.closest('.nav-tab');
    if (!b) return;
    if ((b.dataset.tab === 'aula' || b.dataset.tab === 'oficina') && tab === b.dataset.tab && (vista.aulaLista || vista.ofi)) { vista.aulaLista = false; vista.ofi = null; sonar('pestana'); refrescar(); return; }
    if (b.dataset.tab === 'inicio' && tab === 'inicio' && (vista.diaAbierto || vista.verMes)) { vista.diaAbierto = null; vista.verMes = false; sonar('pestana'); pantallaInicio(); return; }
    sonar('pestana'); vibrar('tap');
    if (b.dataset.tab === tab) { const i = b.querySelector('.nav-ico'); i.classList.remove('rebota'); void i.offsetWidth; i.classList.add('rebota'); return; }
    irA(b.dataset.tab);
  });
  raiz.appendChild(nav);
}
function irA(id) {
  // Las herramientas que antes eran pestañas (Comunicar, Seguimiento, Pagos, Recibos) se abren dentro de Oficina
  const sub = OFI_HERRAMIENTAS[id] ? id : null;
  if (sub) id = 'oficina';
  const p = PESTANAS[U.rol].find(x => x.id === id) || PESTANAS[U.rol][0];
  if (p.id !== tab) { vista.aulaLista = false; vista.ofi = null; vista.busca = {}; }
  if (sub) vista.ofi = sub;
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
  const b = nav && nav.querySelector('.nav-insignia.roja');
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
const marca = (t = 56, clase = '') => `<span class="marca ${clase}" style="--t:${t}px" aria-hidden="true">${ICONO.check}</span>`;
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
    <p>${crear ? `Con la cuenta del colegio recibís los avisos en este teléfono y en la compu.` : 'Usá la misma cuenta con la que la creaste.'}</p>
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
    const et = a.accion === 'autorizar' ? 'Autorizaron' : a.accion === 'confirmar' ? 'Confirmaron' : 'Enterados';
    return {
      txt, ok,
      vis: `<div class="onb-centro estirado">
        <div class="rk-fila sube" style="--del:120ms">${icoAviso(a)}<span class="rk-txt"><b>${esc(a.titulo)}</b><small>${esc(textoAlcance(a.alcance))} · ${esc(hace(a.fecha))}</small></span></div>
        <div class="tarjeta-gris estirada sube" style="--del:200ms"><div class="barra-doble">
          <div class="barra-et"><span>Leyeron</span><span class="barra"><i style="width:${pct(seg.pLeido)}"></i></span><b>${seg.leyeron}/${seg.total}</b></div>
          <div class="barra-et"><span>${et}</span><span class="barra"><i class="verde" style="width:${pct(seg.si / (seg.total || 1))}"></i></span><b>${seg.si}/${seg.total}</b></div></div></div>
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
            <span class="onb-accion">${ya ? `<span class="rk-estado bien">${ICONO.check}${RESP_TXT.autorizar[ya]}</span>` : '<button class="mini-boton" data-onb="hacer">Autorizo</button>'}</span></div>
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
    pasoRecordar('a1', null, 'Probá: el aviso del paro todavía no lo leyó todo el colegio. Recordales.', 'Listo. Les llega solo a quienes faltan. Todo esto lo seguís en Seguimiento.'),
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
    <p class="entrada-pie">Es una demo con datos inventados. Lo que hagas lo ven todos los que entran a la demo.</p>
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
// Administración: la cuota del mes también es algo que espera
function itemCuotas() {
  if (U.rol !== 'admin') return null;
  const ms = mesesCuota(); const m = ms[ms.length - 1];
  const pend = S.pagosDelMes(m.id).filter(p => p.estado !== 'pagado');
  if (!pend.length) return null;
  const vencida = new Date() > m.vence;
  return { punto: true, html: `<button class="rk-fila" data-acc="ir-pagos">${fichaTipo('aviso')}<span class="rk-txt"><b>Cuotas de ${esc(fMesCorto(m.id).toLowerCase())}</b><small>${pend.length} familias sin pagar · ${vencida ? 'vencida el' : 'vence el'} ${m.vence.getDate()}</small></span><span class="rk-estado pend">${vencida ? 'Vencida' : 'Pendiente'}</span></button>` };
}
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
  const cuotas = itemCuotas();
  const arriba = new Set(avisosDestacados().map(a => a.id));
  const todos = [...(cuotas ? [cuotas] : []), ...itemsBandeja().filter(x => x.punto)];
  const pide = todos.filter(x => !arriba.has(x.avisoId));
  const n = pide.length;
  const sem = semanaHtml();
  const sub = sem.hoy.length ? `Hoy: ${sem.hoy.map(a => a.titulo + (a.evento.hora ? ' · ' + a.evento.hora : '')).join(', ')}` : 'Hoy no hay nada en la agenda';
  const dias = S.rachaHoy(U.id);
  const hoyD = new Date();
  montar(`
    <div class="desplaza">
      <header class="mundo-tarjeta inicio-tarjeta">
        <div><span class="mundo-etiqueta">${esc(hoyD.toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase())}</span><b>${esc(saludo())}, ${esc(nombreSaludo(U))}</b><span class="mundo-sub">${esc(sub)}</span></div>
        ${dias > 1 ? `<div class="mundo-acciones"><span class="mundo-avance" aria-label="${dias} días seguidos al día">${dias} días</span></div>` : ''}
      </header>
      ${ticketDestacado()}
      <div class="seccion">Próximos 7 días <button class="ver-todos" data-acc="ver-mes">Ver el mes</button></div>
      ${sem.html}
      ${!n && arriba.size ? '' : `<p class="seccion">Para vos${n ? ` <b>${n}</b>` : ''}</p>`}
      ${!n && arriba.size ? '' : n ? `<div class="lista">${pide.slice(0, 3).map(x => x.html).join('')}</div>${n > 3 ? `<div class="centro-chico"><button class="ver-todos" data-acc="ir-bandeja">Ver las ${todos.length} en la Bandeja</button></div>` : ''}`
        : `<div class="todo-listo"><span class="sello-ok">${ICONO.check}</span><b>Estás al día</b><p>${dias > 1 ? `Van ${dias} días seguidos sin nada pendiente.` : 'No queda nada por responder ni por leer.'}</p></div>`}
      <div style="height:12px"></div>
    </div>`, { clase: 'inicio', barra: true });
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
  const l = S.avisosPara(U).filter(a => a.destacado && a.accion && !respuestaFamilia(a) && !(a.evento && a.evento.dia < hoy));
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
function eventosPara(u) {
  const lista = u.rol === 'admin' ? S.avisosOrdenados() : S.avisosPara(u);
  return lista.filter(a => a.evento).sort((a, b) => (a.evento.dia + (a.evento.hora || '')).localeCompare(b.evento.dia + (b.evento.hora || '')));
}
const MESES_ATRAS = 1, MESES_ADELANTE = 3;
function pantallaAgenda() {
  if (vista.diaAbierto) { pantallaDia(); return; }
  const hoy = new Date();
  vista.mesOff = vista.mesOff ?? 0;
  const off = vista.mesOff;
  const m = new Date(hoy.getFullYear(), hoy.getMonth() + off, 1);
  const evs = eventosPara(U);
  const porDia = {};
  for (const a of evs) (porDia[a.evento.dia] = porDia[a.evento.dia] || []).push(a);
  const hoyI = hoyIso();
  const delMes = evs.filter(a => a.evento.dia.slice(0, 7) === isoDia(m).slice(0, 7));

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

  const hoyEvs = porDia[hoyI] || [];
  const linea = off !== 0 ? 'Tocá un día para ver qué hay.'
    : hoyEvs.length ? `Hoy hay ${hoyEvs.length === 1 ? 'una actividad' : hoyEvs.length + ' actividades'}. Tocá el día para verla${hoyEvs.length === 1 ? '' : 's'}.`
    : 'Tocá un día para ver qué hay.';
  const sub = U.rol === 'familia' ? S.familia(U.familia).alumnos.map(a => `${a.nombre} · ${grupoPorId(a.grupo).nombre}`).join('  ·  ')
    : U.rol === 'docente' ? `${U.grupos.map(g => grupoPorId(g).nombre).join(', ')} · ${INSTITUCION.nombre}` : INSTITUCION.nombre;
  const total = MESES_ATRAS + MESES_ADELANTE + 1;
  montar(`
    <div class="dia-barra"><button class="boton-icono" data-acc="mes-volver" aria-label="Volver al inicio">${ICONO.atras}</button><span>INICIO</span></div>
    <nav class="mapa-nav" aria-label="Meses">
      <button class="boton-icono" data-acc="mes" data-id="-1" aria-label="Mes anterior" ${off <= -MESES_ATRAS ? 'disabled' : ''}>${ICONO.atras}</button>
      <div class="mapa-puntos">${Array.from({ length: total }, (_, k) => `<button class="mapa-punto" data-acc="mes-ir" data-id="${k - MESES_ATRAS}" aria-label="${esc(cap(fMes(new Date(hoy.getFullYear(), hoy.getMonth() + k - MESES_ATRAS, 1))))}"></button>`).join('')}<i class="mapa-gusano" style="transform:translate3d(${(off + MESES_ATRAS) * 22}px,0,0)" aria-hidden="true"></i></div>
      <button class="boton-icono" data-acc="mes" data-id="1" aria-label="Mes siguiente" ${off >= MESES_ADELANTE ? 'disabled' : ''}>${ICONO.sig}</button>
    </nav>
    <div class="desplaza">
      <header class="mundo-tarjeta">
        <div><span class="mundo-etiqueta">${m.getFullYear()}${off === 0 ? ' · ESTE MES' : ''}</span><b>${esc(cap(m.toLocaleDateString(LOC, { month: 'long' })))}</b><span class="mundo-sub">${esc(sub)}</span></div>
        <div class="mundo-acciones"><span class="mundo-avance" aria-label="${delMes.length} actividades este mes">${delMes.length}</span></div>
      </header>
      <div class="cal ${vista.calEntra ? '' : 'entra'}" style="--cols:7">
        ${['LU', 'MA', 'MI', 'JU', 'VI', 'SA', 'DO'].map(d => `<span class="cal-cabeza">${d}</span>`).join('')}
        ${celdas.join('')}
      </div>
      <div class="cal-maia">${marca(50)}<p class="burbuja cal-burbuja">${esc(linea)}</p></div>
    </div>`, { clase: 'mapa' });
  vista.calEntra = true;
}
// ---------- Un día: sus actividades y hasta 3 próximas ----------
function pantallaDia() {
  const iso = vista.diaAbierto;
  const d = deIso(iso);
  const evs = eventosPara(U);
  const delDia = evs.filter(a => a.evento.dia === iso);
  const proximos = evs.filter(a => a.evento.dia > iso && a.evento.dia >= hoyIso()).slice(0, 3);
  const etiqueta = iso === hoyIso() ? 'HOY' : iso === isoDiaRel(1) ? 'MAÑANA' : iso < hoyIso() ? 'YA PASÓ' : enCuanto(iso).toUpperCase();
  montar(`
    <div class="dia-barra"><button class="boton-icono" data-acc="dia-volver" aria-label="Volver">${ICONO.atras}</button><span>${vista.verMes ? 'MES' : 'INICIO'}</span></div>
    <div class="desplaza">
      <header class="rk-cab"><p class="rk-etiqueta">${esc(etiqueta)}</p><h1>${esc(cap(d.toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long' })))}</h1></header>
      ${delDia.length ? `<div class="lista">${delDia.map(filaDelDia).join('')}</div>` : '<div class="tarjeta-gris"><p>No hay nada este día.</p></div>'}
      ${proximos.length ? `<p class="seccion">Próximos</p><div class="lista">${proximos.map(filaProxima).join('')}</div>` : ''}
    </div>`, { clase: 'dia-pantalla' });
}
// Ficha normal de un evento del día: ícono, título, hora y lugar, y el estado
function filaDelDia(a) {
  const ev = a.evento;
  const hora = ev.hora ? ev.hora + (ev.fin ? ' a ' + ev.fin : '') : 'Todo el día';
  return `<button class="rk-fila" data-acc="aviso" data-id="${a.id}">
    ${icoAviso(a)}<span class="rk-txt"><b>${esc(a.titulo)}</b><small>${esc(hora)}${ev.lugar ? ' · ' + esc(ev.lugar) : ''}</small></span>${estadoFila(a)}</button>`;
}
function filaProxima(a) {
  const d = deIso(a.evento.dia);
  return `<button class="rk-fila" data-acc="aviso" data-id="${a.id}">
    <span class="rk-fecha"><b>${d.getDate()}</b><small>${esc(d.toLocaleDateString(LOC, { weekday: 'short' }).replace('.', ''))}</small></span>
    <span class="rk-txt"><b>${esc(a.titulo)}</b><small>${esc(cap(enCuanto(a.evento.dia)))}${a.evento.hora ? ' · ' + a.evento.hora : ''}</small></span>
    ${estadoFila(a)}</button>`;
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
function isoDiaRel(n) { const h = new Date(); return isoDia(new Date(h.getFullYear(), h.getMonth(), h.getDate() + n)); }
function enCuanto(iso) {
  const n = Math.round((deIso(iso) - deIso(hoyIso())) / 864e5);
  if (n === 0) return 'hoy'; if (n === 1) return 'mañana'; if (n === -1) return 'ayer'; if (n < 0) return `hace ${-n} días`; return `en ${n} días`;
}
// Fila de aviso: ficha de color, título y estado
function filaAviso(a) {
  const sinLeer = U.rol === 'familia' && !S.lectura(a.id, U.familia);
  const sub = a.evento ? `${cap(fDiaCorto(a.evento.dia))}${a.evento.hora ? ' · ' + a.evento.hora : ''}` : `${autorNombre(a)} · ${hace(a.fecha)}`;
  return `<button class="rk-fila ${sinLeer ? 'sin-leer' : ''}" data-acc="aviso" data-id="${a.id}">
    ${icoAviso(a)}<span class="rk-txt"><b>${esc(a.titulo)}</b><small>${esc(sub)}${U.rol !== 'familia' && !sub.includes(textoAlcance(a.alcance)) ? ' · ' + esc(textoAlcance(a.alcance)) : ''}</small></span>${estadoFila(a)}</button>`;
}
// Estado a la derecha según el rol: la familia ve lo suyo; el personal, el % de lectura
function estadoFila(a) {
  if (U.rol === 'familia') {
    const leido = S.lectura(a.id, U.familia);
    if (!a.accion) return leido ? '' : '<i class="rk-punto" aria-label="Sin leer"></i>';
    const r = respuestaFamilia(a);
    if (r === 'si') return `<span class="rk-estado bien">${ICONO.check}${RESP_TXT[a.accion].si}</span>`;
    if (r === 'no') return `<span class="rk-estado">${RESP_TXT[a.accion].no}</span>`;
    return `<span class="rk-estado pend">${a.accion === 'autorizar' ? 'Autorizar' : a.accion === 'confirmar' ? 'Confirmar' : 'Enterado'}</span>`;
  }
  if (U.rol === 'admin') return '';
  return `<span class="rk-estado">${pct(S.seguimiento(a, gruposUsuario()).pLeido)} leyó</span>`;
}
const gruposUsuario = () => (U.rol === 'docente' ? U.grupos : null);
function respuestaFamilia(a) { const r = S.lectura(a.id, U.familia); return r ? r.resp || null : null; }

// ---------- Adjuntos: imagen, PDF o link (en avisos y en las respuestas de una consulta) ----------
// En la demo se guardan en la base: las imágenes se achican y los PDF tienen un tope.
const ADJ = new Map(); let adjN = 0;
const regAdj = x => { const k = 'adj' + (++adjN); ADJ.set(k, x); return k; };
const icoAdj = t => (t === 'pdf' ? ICONO.documento : t === 'imagen' ? ICONO.imagen : ICONO.link);
const FICHA_ADJ = { pdf: 'P', imagen: 'R', link: 'T' };
const SUB_ADJ = { pdf: 'PDF · tocá para abrirlo', imagen: 'Imagen · tocá para verla', link: 'Link · se abre aparte' };
function filaAdjunto(x, enMensaje = false) {
  return `<button class="rk-fila" ${enMensaje ? 'style="background:var(--papel)"' : ''} data-acc="abrir-adj" data-k="${regAdj(x)}">${ficha(FICHA_ADJ[x.tipo], 40, icoAdj(x.tipo))}<span class="rk-txt"><b>${esc(x.nombre)}</b><small>${SUB_ADJ[x.tipo]}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`;
}
function htmlAdjuntos(l) {
  if (!l || !l.length) return '';
  return l.map(x => (x.tipo === 'imagen'
    ? `<button data-acc="abrir-adj" data-k="${regAdj(x)}" aria-label="${esc(x.nombre)}" style="border:0;padding:0;background:none;display:block;width:100%;flex-shrink:0"><img src="${esc(x.url)}" alt="${esc(x.nombre)}" style="width:100%;border-radius:16px;display:block"></button>`
    : filaAdjunto(x))).join('');
}
function abrirAdjunto(k) {
  const x = ADJ.get(k);
  if (!x) return;
  if (x.tipo === 'link') { if (/^https?:\/\//i.test(x.url)) window.open(x.url, '_blank', 'noopener'); return; }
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
const pendAdj = { pub: [], cc: [] };
const TOPE_ADJ = { pub: 3, cc: 1 };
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

// ---------- Detalle de un aviso ----------
function abrirAviso(id) {
  const a = S.aviso(id);
  if (!a) return;
  if (U.rol === 'familia' && S.marcarLeido(a.id, U.familia)) { insignias(); }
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
  if (U.rol === 'familia' && a.accion) {
    const r = respuestaFamilia(a);
    if (a.accion === 'agendar') {
      const t = (S.lectura(a.id, U.familia) || {}).turno;
      accion = t ? `<div class="respuesta-hecha">${ICONO.check}<span>Tu turno: ${esc(txtTurno(t))}</span><button data-acc="turno-elegir" data-id="${a.id}">Cambiar</button></div>`
        : `<button class="boton boton-primario" data-acc="turno-elegir" data-id="${a.id}">${ICONO.reloj} Elegir horario</button>`;
    } else if (r) {
      accion = `<div class="respuesta-hecha ${r === 'no' ? 'no' : ''}">${r === 'si' ? ICONO.check : ICONO.cerrar}<span>Respondiste: ${RESP_TXT[a.accion][r]}</span><button data-acc="responder" data-id="${a.id}" data-r="">Cambiar</button></div>`;
    } else if (a.accion === 'enterado') {
      accion = `<button class="boton boton-primario" data-acc="responder" data-id="${a.id}" data-r="si">${ICONO.check} Estoy enterado</button>`;
    } else {
      accion = `<p class="etiqueta">${a.accion === 'autorizar' ? 'NECESITA TU AUTORIZACIÓN' : 'CONFIRMÁ SI VAN'}</p>
        <div class="dos-botones"><button class="boton boton-secundario" data-acc="responder" data-id="${a.id}" data-r="no">${RESP_TXT[a.accion].no}</button>
        <button class="boton boton-primario" data-acc="responder" data-id="${a.id}" data-r="si">${RESP_TXT[a.accion].si}</button></div>`;
    }
  }
  let seg = '';
  if (U.rol === 'docente' || U.rol === 'direccion') {
    const s = S.seguimiento(a, gruposUsuario());
    seg = `<div class="barra-doble">${barras(a, s)}</div>
      <button class="boton boton-secundario" data-acc="seguimiento-aviso" data-id="${a.id}">${ICONO.grupo} Ver quién leyó</button>`;
  }
  const tareasAv = S.tareasPara(U).filter(t => t.avisoId === a.id);
  const tareas = (tareasAv.length ? `<p class="seccion">${tareasAv.length === 1 ? 'Tarea' : 'Tareas'}</p>${tareasAv.map(t => itemTarea(t).html).join('')}` : '')
    + (U.rol === 'docente' || U.rol === 'direccion' ? `<div class="centro-chico"><button class="ver-todos" data-acc="tarea-nueva" data-aviso="${a.id}">${icoChico(ICONO.tarea)}Asignar una tarea sobre este aviso</button></div>` : '');
  const tag = ['AVISO', a.prioridad === 'urgente' ? 'URGENTE' : '', a.accion ? ACCION_TXT[a.accion].toUpperCase() : ''].filter(Boolean).join(' · ');
  abrirHoja(`<div class="det" data-hoja-aviso="${a.id}">
    <div class="det-tag">${icoAviso(a, 44)}<span class="rk-etiqueta">${esc(tag)}</span>${U.rol === 'familia' ? (a.accion && !respuestaFamilia(a) ? chipEstado('Te toca', 'pend') : a.prioridad === 'urgente' && !a.accion ? chipEstado('Urgente', 'mal') : chipEstado('Listo', 'bien')) : U.rol === 'admin' ? '' : chipEstado(`${pct(S.seguimiento(a, gruposUsuario()).pLeido)} leyó`)}</div>
    <h2>${esc(a.titulo)}</h2>
    <p class="det-texto">${esc(a.texto)}</p>
    ${htmlAdjuntos(a.adjuntos)}
    <div class="det-filas">${datos.join('')}</div>
    ${accion}${seg}${tareas}${linkConsultar(a)}
    <p class="det-firma">${esc(autorNombre(a))} · ${esc(fHora(a.fecha))} · No se puede borrar</p>
  </div>`, { alCerrar: () => refrescar() });
}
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
  const f = S.familia(U.familia);
  const pills = f.alumnos.map(al => ({ id: al.grupo, txt: `${al.nombre} · ${grupoPorId(al.grupo).nombre}` }));
  pills.push({ id: 'colegio', txt: 'Del colegio' });
  vista.aula = vista.aula && pills.some(p => p.id === vista.aula) ? vista.aula : pills[0].id;
  const todos = S.avisosPara(U);
  let lista, cabeza;
  if (vista.aula === 'colegio') {
    lista = todos.filter(a => a.alcance.tipo !== 'grupo' && a.alcance.tipo !== 'grupos');
    cabeza = `<div class="of-tarjeta"><div class="of-cab"><span>DIRECCIÓN</span><b>${esc(INSTITUCION.nombre)}</b></div><p class="cab-sub" style="margin:0">Avisos para todo el colegio o para un nivel.</p></div>`;
  } else {
    const g = grupoPorId(vista.aula);
    const al = f.alumnos.find(x => x.grupo === g.id);
    const n = S.estado().familias.filter(x => x.alumnos.some(y => y.grupo === g.id)).length;
    lista = todos.filter(a => (a.alcance.tipo === 'grupo' || a.alcance.tipo === 'grupos') && gruposDeAlcance(a.alcance).includes(g.id));
    cabeza = `<div class="of-tarjeta">
      <div class="of-cab"><span>AULA DE ${esc(al.nombre.toUpperCase())}</span><b>${esc(g.nombre)} · ${esc(nivelPorId(g.nivel).nombre)}</b></div>
      <div class="hijo" style="background:var(--papel)">${avIni(g.docente, 40)}<div><b>${esc(g.docente)}</b><small>Docente del grupo</small></div></div>
      <div class="of-caras">${S.estado().familias.filter(x => x.alumnos.some(y => y.grupo === g.id)).slice(0, 7).map(x => avFamilia(x, g.id)).join('')}<span class="cab-sub" style="margin-left:16px">${n} familias</span></div>
    </div>`;
  }
  montar(`
    <header class="cab"><div><p class="etiqueta">SOLO DE TU GRUPO</p><h1>Aula</h1></div></header>
    <div class="seg-scroll">${pills.map(p => `<button class="pildora ${p.id === vista.aula ? 'sel' : ''}" data-acc="aula-filtro" data-id="${p.id}">${esc(p.txt)}</button>`).join('')}</div>
    <div class="desplaza">
      ${cabeza}
      <p class="seccion">Avisos <b>${lista.length}</b></p>
      ${lista.length ? lista.map(filaAviso).join('') : '<p class="dia-vacio">Todavía no hay avisos acá.</p>'}
      <div style="height:4px"></div>
    </div>`);
}

// ---------- Bandeja (en lugar del ranking): una sola lista, lo último que entró o se movió arriba ----------
// Avisos de la familia que todavía piden algo (también los usa el aviso de urgentes al entrar)
function pendientesFamilia() {
  if (!U || U.rol !== 'familia') return [];
  return S.avisosPara(U).filter(a => {
    if (a.evento && a.evento.dia < hoyIso()) return false;
    const r = S.lectura(a.id, U.familia);
    return !r || (a.accion && !r.resp);
  });
}
// Cada ítem: cuándo se movió por última vez, si lleva punto (pide algo o no se leyó) y su fila.
// Los eventos viven en la Agenda; en la Bandeja solo entran cuando piden confirmar o autorizar.
// Orden: lo urgente sin resolver siempre arriba; después, lo último que entró o se movió.
function itemsBandeja() {
  if (!U) return [];
  const items = [];
  if (U.rol === 'familia') {
    S.avisosPara(U).forEach(a => {
      if (a.evento && (a.evento.dia < hoyIso() || (a.accion !== 'confirmar' && a.accion !== 'autorizar' && a.accion !== 'agendar'))) return;
      items.push({ ...itemAviso(a), tipo: 'aviso', txt: a.titulo, avisoId: a.id });
    });
  }
  S.consultasPara(U).forEach(c => items.push({ ...itemConsulta(c), tipo: tipoConsulta(c), txt: c.asunto }));
  S.tareasPara(U).forEach(t => items.push({ ...itemTarea(t), tipo: 'tramite', txt: t.titulo }));
  S.retirosPara(U).forEach(r => items.push({ ...itemRetiro(r), tipo: 'tramite', txt: null }));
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
  const r = S.lectura(a.id, U.familia);
  const pide = !!a.accion && !(r && r.resp);
  const punto = !r || pide;
  const urg = a.prioridad === 'urgente' && punto;
  const cuando = a.evento ? `${cap(fDiaCorto(a.evento.dia))}${a.evento.hora ? ' · ' + a.evento.hora : ''}` : `${autorNombre(a)} · ${hace(a.fecha)}`;
  const sub = [hijosDelAviso(a), cuando].filter(Boolean).join(' · ');
  const lejos = pide && !!a.evento && a.evento.dia > isoDiaRel(7);
  // Lo urgente se abre para leerlo; lo que pide una respuesta simple se responde desde la fila
  if (urg) return { t: a.fecha, punto, urg, lejos: false, html: filaBandeja('aviso', a.id, icoAviso(a), a.titulo, sub, 'Urgente', true, false, 'mal') };
  if (pide) {
    const html = `<div class="rk-fila ${vista.recien === a.id ? 'late-fila' : ''}"><button class="rk-toca" data-acc="aviso" data-id="${a.id}">${icoAviso(a)}<span class="rk-txt"><b>${esc(a.titulo)}</b><small>${esc(sub)}</small></span></button>
      <button class="mini-boton" ${accResp(a)} data-id="${a.id}">${esc(RESP_CORTA[a.accion])}</button></div>`;
    return { t: a.fecha, punto, urg: false, lejos, html };
  }
  const et = !r ? 'Nuevo' : a.accion ? RESP_TXT[a.accion][r.resp] : 'Leído';
  return { t: a.fecha, punto, urg: false, lejos: false, html: filaBandeja('aviso', a.id, icoAviso(a), a.titulo, sub, et, punto, !punto) };
}
// Una consulta se mueve cuando alguien escribe o cuando el equipo la cierra
function itemConsulta(c) {
  const e = estadoC(c);
  const hijo = U.rol === 'familia' && c.destino === 'docente' ? S.familia(c.familia).alumnos.filter(x => x.grupo === c.grupo).map(x => x.nombre).join(' y ') : '';
  const sub = [hijo, motivoConsulta(c)].filter(Boolean).join(' · ');
  return { t: S.movida(c), punto: e.punto, urg: c.prioridad === 'urgente' && e.punto, lejos: false, html: filaBandeja('consulta', c.id, fichaTipo(tipoConsulta(c)), c.asunto, sub, e.et, e.punto, e.hecha) };
}
function filaBandeja(acc, id, ico, titulo, sub, et, punto, hecha, clase = '') {
  return `<button class="rk-fila ${hecha ? 'hecha' : ''} ${vista.recien === id ? 'late-fila' : ''}" data-acc="${acc}" data-id="${id}">${ico}<span class="rk-txt"><b>${esc(titulo)}</b><small>${esc(sub)}</small></span>${punto && !clase ? '<i class="rk-punto" aria-label="Sin leer"></i>' : ''}<span class="rk-estado ${clase || (hecha ? 'bien' : punto ? 'pend' : '')}">${hecha ? ICONO.check : ''}${esc(et)}</span></button>`;
}
// ---------- Buscador tipo Gmail: solo la barra; al tocarla aparecen los filtros en una fila ----------
const FILTROS_BUSCA = [['aviso', 'Avisos'], ['tramite', 'Tareas'], ['consulta', 'Mensajes'], ['sinleer', 'Sin leer']];
function estadoBusca(k) { vista.busca = vista.busca || {}; return (vista.busca[k] = vista.busca[k] || { q: '', tipo: null, sinLeer: false, abierto: false }); }
const buscaActiva = k => { const e = estadoBusca(k); return !!(e.q.trim() || e.tipo || e.sinLeer); };
function buscador(k) {
  const e = estadoBusca(k), ver = e.abierto || buscaActiva(k);
  return `<div class="busca">
    <label class="campo"><input data-busca="${k}" type="search" placeholder="Buscar por asunto" aria-label="Buscar por asunto" value="${esc(e.q)}"></label>
    <div class="filtros-fila" ${ver ? '' : 'hidden'}>${FILTROS_BUSCA.map(([id, t]) => `<button class="pildora ${(id === 'sinleer' ? e.sinLeer : e.tipo === id) ? 'sel' : ''}" data-acc="busca-f" data-k="${k}" data-id="${id}">${t}</button>`).join('')}</div>
  </div>`;
}
const pasaBusca = (k, tipo, sinLeer) => { const e = estadoBusca(k); return (!e.tipo || e.tipo === tipo) && (!e.sinLeer || sinLeer); };
// El texto se filtra sin redibujar, para no perder el teclado
function filtrarBusca(k) {
  const q = estadoBusca(k).q.trim().toLowerCase();
  const p = [...raiz.querySelectorAll(`[data-busca="${k}"]`)].pop()?.closest('.pantalla');
  if (!p) return;
  let n = 0;
  for (const x of p.querySelectorAll('.desplaza [data-txt]')) { const ok = !q || x.dataset.txt.includes(q); x.style.display = ok ? '' : 'none'; if (ok) n++; }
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
  const items = itemsBandeja();
  const n = items.filter(x => x.punto).length;
  const sub = n ? `${n} por hacer o sin leer · lo urgente y lo último arriba` : 'Lo último arriba';
  // El personal compone desde la misma pantalla Nuevo que en el aula y en Comunicar
  const nuevo = `<button class="boton-publicar ancho" data-acc="nuevo">${ICONO.mas} Nuevo</button>`;
  // Los eventos para más adelante se juntan en una sola fila que se despliega
  const buscando = buscaActiva('bandeja');
  let filas = items.filter(x => pasaBusca('bandeja', x.tipo, x.punto)).map(x => ({ ...x, html: x.html.replace(/^(\s*<\w+ )/, `$1data-txt="${esc((x.txt || (x.html.match(/<b>(.*?)<\/b>/) || [])[1] || '').toLowerCase())}" `) }));
  const lejos = filas.filter(x => x.lejos);
  if (lejos.length > 1 && !vista.verLejos && !buscando) {
    const k = filas.indexOf(lejos[0]);
    filas = filas.filter(x => !x.lejos);
    filas.splice(k, 0, { html: `<button class="rk-fila" data-acc="ver-lejos">${fichaTipo('aviso')}<span class="rk-txt"><b>${lejos.length} eventos más adelante</b><small>Para responder con tiempo</small></span><i class="rk-punto" aria-hidden="true"></i><span class="rk-chev">${ICONO.chevron}</span></button>` });
  }
  const dias = S.rachaHoy(U.id);
  const alDia = n || buscando ? '' : `<div class="todo-listo"><span class="sello-ok">${ICONO.check}</span><b>Estás al día</b><p>${dias > 1 ? `Van ${dias} días seguidos sin nada pendiente.` : 'No queda nada por responder ni por leer.'}</p></div>`;
  vista.celebra = false;
  montar(`
    <header class="cab"><div><p class="etiqueta">TODO EN UN LUGAR</p><h1>Bandeja</h1><p class="cab-sub">${sub}</p></div></header>
    ${buscador('bandeja')}
    <div class="desplaza">
      ${alDia}
      ${filas.length ? (alDia ? '<p class="seccion">Lo último</p>' : '') + filas.map(x => x.html).join('') : ''}
      <p class="dia-vacio" data-busca-nada style="display:${filas.length || alDia ? 'none' : ''}">${buscando ? 'No hay nada con eso.' : 'Todavía no hay nada acá.'}</p>
      <div style="height:4px"></div>
    </div>${nuevo}`);
  vista.recien = null;  filtrarBusca('bandeja');
}

// ---------- Consultas y mensajes ----------
// No es un chat: cada consulta tiene asunto, va atada a un aviso o a un tema, llega a una sola persona
// (la docente del grupo o Dirección) y queda abierta hasta que el equipo la marca resuelta. Llega como un ítem más de la Bandeja.
const TEMA_TXT = { comunicado: 'Sobre un aviso', clase: 'Algo de la clase', pedido: 'Un pedido', reclamo: 'Un reclamo', pago: 'Un pago', documento: 'Un documento', otro: 'Otro tema' };
const ladoU = () => (U.rol === 'familia' ? 'familia' : 'personal');
const nombrePersonal = c => (c.destino === 'docente' ? grupoPorId(c.grupo).docente : c.destino === 'administracion' ? 'Administración' : 'Dirección');
function nombreFamilia(c) {
  const f = S.familia(c.familia);
  const al = f.alumnos.filter(a => a.grupo === c.grupo).map(a => a.nombre).join(', ');
  return `${f.nombre}${al ? ' · ' + al : ''}`;
}
const otroLado = c => (U.rol === 'familia' ? nombrePersonal(c) : nombreFamilia(c));
// En qué está la consulta para quien mira. Solo el equipo la cierra; la familia responde o marca enterado.
// punto: le toca a este usuario (algo nuevo sin abrir, un mensaje que pide respuesta, o una consulta para cerrar).
// Cobro: el trámite de una cuota. Te toca (pagar y subir el comprobante) → En revisión → Listo.
// Etiqueta de estado arriba a la derecha, igual en toda hoja: naranja te toca, gris esperando, verde listo, rojo urgente
const chipEstado = (et, tono = '') => `<span class="rk-estado ${tono}" style="margin-left:auto">${tono === 'bien' ? ICONO.check : ''}${esc(et)}</span>`;
const pagoCobro = c => (c.cobro ? S.pagosDe(c.familia).find(p => p.mes === c.cobro) : null);
// Mismo vocabulario para toda consulta o trámite: Nuevo / Te toca (naranja), Esperando (gris), Listo (verde)
function estadoC(c) {
  const lado = ladoU(), u = S.ultimo(c), nuevo = S.sinVer(c, lado);
  if (S.resuelta(c)) return nuevo ? { et: 'Nuevo', punto: true } : { et: 'Listo', hecha: true };
  if (lado === 'familia') {
    if (c.de === 'personal' && !S.hilo(c).some(x => x.de === 'familia')) return { et: 'Te toca', punto: true };
    return nuevo ? { et: 'Nuevo', punto: true } : { et: 'Esperando' };
  }
  if (u.de === 'familia') return { et: 'Te toca', punto: true };
  return { et: 'Esperando' };
}
function motivoConsulta(c) {
  const lado = ladoU(), u = S.ultimo(c), h = S.hilo(c);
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
  return `<span class="rk-estado ${e.punto ? 'pend' : ''}">${esc(e.et)}</span>`;
}
// Fila de historial (Aula, Mi aula, Comunicar)
function filaConsultaLista(c) {
  return `<button class="rk-fila" data-acc="consulta" data-id="${c.id}">${fichaTipo(tipoConsulta(c))}<span class="rk-txt"><b>${esc(c.asunto)}</b><small>${esc(motivoConsulta(c))}</small></span>${estadoConsulta(c)}</button>`;
}
// En el Aula, la familia solo tiene el link para consultar; las consultas viven en la Bandeja
function bloqueConsultasFamilia(pill) {
  const para = pill === 'colegio' ? 'Dirección' : grupoPorId(pill).docente;
  const datos = pill === 'colegio' ? `data-destino="direccion"` : `data-grupo="${pill}"`;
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
  const lado = ladoU();
  pendAdj.cc = [];
  if (S.marcarVisto(c.id, lado)) insignias();
  const a = c.avisoId ? S.aviso(c.avisoId) : null;
  const fam = nombreFamilia(c).split(' · ')[0], per = nombrePersonal(c);
  const nombre = x => (x.de === 'familia' ? fam : per);
  const tipo = tipoConsulta(c), e = estadoC(c);
  const chip = chipEstado(e.et, e.hecha ? 'bien' : e.punto ? 'pend' : '');
  const tag = [TIPO[tipo][2].toUpperCase(), c.prioridad === 'urgente' ? 'URGENTE' : '', c.cobro ? 'CUOTA' : esc(TEMA_TXT[c.tema].toUpperCase())].filter(Boolean).join(' · ');
  const u = S.ultimo(c);
  // El pie es igual para todos los tipos: si te piden algo, un botón para responder que sí; siempre, el campo para escribir;
  // y el equipo la cierra con el mismo link chico. Lo que cambia por tipo es solo el color y el código.
  let pie;
  if (S.resuelta(c)) {
    pie = `<div class="respuesta-hecha">${ICONO.check}<span>${tipo === 'tramite' ? 'Hecha' : lado === 'personal' ? 'La marcaste resuelta' : `${esc(per)} la dio por resuelta`} · ${esc(diaHilo(c.cerrada.el).toLowerCase())} ${esc(horaCorta(c.cerrada.el))}</span></div>`;
  } else {
    // Una sola regla de botón por tipo. Aviso: quien lo recibe tiene "Estoy enterado".
    // Mensaje: nunca botón, solo el campo. Tarea: quien la tiene que hacer tiene "Hecho".
    const haceLaTarea = tipo === 'tramite' && (c.de === 'familia' ? lado === 'personal' : lado === 'familia');
    const enterado = tipo === 'aviso' && lado === 'familia' && !S.hilo(c).some(x => x.de === 'familia');
    const boton = enterado ? `<button class="boton boton-primario" data-acc="cc-enterado" data-id="${c.id}">${ICONO.check} Estoy enterado</button>`
      : haceLaTarea ? `<button class="boton boton-primario" data-acc="cc-resolver" data-id="${c.id}">${ICONO.check} Hecho</button>` : '';
    const cerrar = lado === 'personal' && !haceLaTarea ? `<div class="centro-chico"><button class="ver-todos" data-acc="cc-resolver" data-id="${c.id}">${icoChico(ICONO.check)}Marcar resuelta</button></div>` : '';
    pie = boton + campoEscribir(c) + cerrar;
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
  const quien = esAviso ? (lado === 'familia' ? `De ${per} · ${hace(c.el)}` : `Para ${fam} · ${hace(c.el)}`) : `Con ${lado === 'familia' ? per : fam}`;
  const resto = S.hilo(c).length > (esAviso ? 1 : 0) ? `<div class="cc-hilo">${hiloHtml(c, lado, nombre, esAviso ? 1 : 0)}</div>` : '';
  abrirHoja(`<div class="det cc-det">
    <div class="det-tag">${fichaTipo(tipo, 44)}<span class="rk-etiqueta">${tag}</span>${chip}</div>
    <div><h2>${esc(c.asunto)}</h2><p class="cab-sub">${esc(quien)}</p></div>
    ${a ? `<button class="rk-fila" data-acc="aviso" data-id="${a.id}">${icoAviso(a)}<span class="rk-txt"><b>${esc(a.titulo)}</b><small>El aviso relacionado</small></span><span class="rk-chev">${ICONO.chevron}</span></button>` : ''}
    ${cuerpo}
    ${resto}
    ${pie}
  </div>`, { alCerrar: () => refrescar() });
}
// Cerrar una cuota es confirmar el pago: queda registrado y el recibo va como adjunto en el mismo trámite
function confirmarCobro(id) {
  const c = S.consulta(id), p = pagoCobro(c);
  if (!p) { S.cerrarConsulta(id); return; }
  if (p.estado !== 'pagado') S.registrarPago(p.id, 'Transferencia');
  const nro = String(p.recibo).padStart(6, '0'), mes = fMesCorto(p.mes).toLowerCase();
  const recibo = { tipo: 'pdf', nombre: `Recibo N.º ${nro} · cuota de ${mes}.pdf`,
    url: pdfSimple(`Recibo N.º ${nro}`, [`Cuota de ${mes} · ${S.familia(c.familia).nombre}`, '', `Importe: ${pesos(p.monto)}`, `Medio: ${p.medio}`, `Fecha: ${fDiaLargo(hoyIso())}`], INSTITUCION.nombre) };
  if (!S.responderConsulta(id, 'Pago confirmado. Te dejo el recibo; queda también en tu Legajo.', 'personal', true, recibo)) S.responderConsulta(id, 'Pago confirmado. El recibo queda en tu Legajo.', 'personal', true);
}
// Marcar resuelta: el mismo link para todo. Si escribiste algo, primero se manda.
// En una cuota confirma el pago; en un pedido de documento, si todavía no se mandó, se arma y se manda el PDF.
function resolverUI(id) {
  const t = capaActual && capaActual.querySelector('[data-cc="respuesta"]');
  const txt = t ? t.value.trim() : '', adj = pendAdj.cc[0] || null;
  if ((txt || adj) && !S.responderConsulta(id, txt, ladoU(), false, adj)) { toast('El adjunto pesa demasiado para la demo'); return; }
  pendAdj.cc = [];
  const c = S.consulta(id);
  if (c.cobro) { confirmarCobro(id); toast('Pago confirmado. A la familia le llega el recibo.'); }
  else if (c.tema === 'documento' && c.doc && !c.docLibre && !(c.respuestas || []).some(x => x.de === 'personal' && x.adjunto)) { enviarDocumentoUI(id); return; }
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
  const c = S.responderConsulta(id, txt, ladoU(), cerrar, adj);
  if (!c) { toast('El adjunto pesa demasiado para la demo. Probá con uno más liviano.', 3600); return; }
  pendAdj.cc = [];
  insignias(); sonar('sello'); vibrar('exito');
  const para = U.rol === 'familia' ? nombrePersonal(c) : S.familia(c.familia).nombre;
  toast(cerrar ? `Respuesta enviada y consulta resuelta` : U.rol === 'familia' ? `Le llegó a ${para}, en la misma consulta` : `Respuesta enviada a ${para}`);
  abrirConsulta(id);
}
function enviarDocumentoUI(id) {
  const c = S.consulta(id);
  if (!c || U.rol !== 'admin') return;
  const f = S.familia(c.familia);
  const al = c.alumno || (f.alumnos.find(x => x.grupo === c.grupo) || f.alumnos[0]).nombre;
  const g = grupoPorId(c.grupo);
  const adj = { tipo: 'pdf', nombre: `${c.doc} · ${al}.pdf`, url: constancia(c.doc, `${al} ${apellido(f)}`, `${g.nombre} · ${nivelPorId(g.nivel).nombre}`) };
  if (!S.responderConsulta(id, 'Te envío el documento. Queda también en tu Legajo.', 'personal', true, adj)) { toast('No se pudo guardar el documento'); return; }
  insignias(); sonar('sello'); vibrar('exito'); toast(`Documento enviado a ${f.nombre}`);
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
    const dest = a ? (a.autor === 'docente' ? 'docente' : 'direccion') : (destino || 'docente');
    Object.assign(bc, { avisoId: a ? a.id : null, grupo: g, destino: dest, tema: a ? 'comunicado' : dest === 'administracion' ? 'pago' : 'clase', asunto: a ? a.titulo.slice(0, 60) : '', texto: '', familia: U.familia });
  } else {
    const fams = familiasParaEscribir();
    const destino = { docente: 'docente', direccion: 'direccion', admin: 'administracion' }[U.rol];
    Object.assign(bc, { avisoId: null, grupo: U.rol === 'docente' ? grupoActivo() : null, destino, tema: U.rol === 'admin' ? 'pago' : 'clase', asunto: '', texto: '', familia: fams[0].id });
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
  const para = fam ? (bc.destino === 'docente' ? `${grupoPorId(bc.grupo).docente} · ${grupoPorId(bc.grupo).nombre}` : bc.destino === 'administracion' ? 'Administración' : 'Dirección') : null;
  const a = bc.avisoId ? S.aviso(bc.avisoId) : null;
  const temas = bc.destino === 'administracion' ? ['pago', 'otro'] : fam ? ['clase', 'pedido', 'reclamo', 'otro'] : ['clase', 'pedido', 'otro'];
  const fams = fam ? [] : familiasParaEscribir();
  const html = `<div class="form cc-nueva">
    <h2 style="margin:0;font-size:22px;font-weight:900">${fam ? 'Consultar' : 'Escribir a una familia'}</h2>
    ${fam ? `<div class="campo"><span>Para</span><div class="opciones"><span class="opcion sel">${ICONO.perfil}${esc(para)}</span></div></div>`
      : `<label class="campo"><span>Familia</span><select data-cc="familia">${fams.map(f => `<option value="${f.id}" ${f.id === bc.familia ? 'selected' : ''}>${esc(f.nombre)} · ${esc(alumnosTxt(f))}</option>`).join('')}</select></label>`}
    ${a ? `<div class="campo"><span>Sobre</span><div class="opciones"><span class="opcion sel">${ICONO.megafono}${esc(a.titulo)}</span></div></div>`
      : `<div class="campo"><span>Tema</span><div class="opciones">${temas.map(t => `<button class="opcion ${bc.tema === t ? 'sel' : ''}" data-acc="cc-op" data-k="tema" data-v="${t}">${TEMA_TXT[t]}</button>`).join('')}</div></div>`}
    <label class="campo"><span>Asunto</span><input data-cc="asunto" maxlength="60" placeholder="${fam ? 'Ej.: Horario de salida del jueves' : 'Ej.: Sofía dejó la carpeta'}" value="${esc(bc.asunto)}"></label>
    <label class="campo"><span>Mensaje</span><textarea data-cc="texto" maxlength="400" placeholder="${fam ? 'Lo que querés consultar' : 'Lo que la familia tiene que saber'}">${esc(bc.texto)}</textarea></label>
    <p class="cab-sub" style="margin:0;font-size:13px">${fam ? `Le llega solo a ${esc(para)}. Pueden ir y venir hasta que la marquen como resuelta.` : 'Le llega solo a esa familia, en su Bandeja. Puede responder o marcarlo enterado; vos la marcás resuelta cuando corresponda.'}</p>
    <button class="boton boton-primario" data-acc="cc-enviar">${ICONO.enviar} Enviar</button>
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

// ---------- Tareas: algo concreto que alguien tiene que hacer, a familias o dentro del equipo ----------
// Llegan a la Bandeja de quien la tiene que hacer con un botón Hecho; quien la asignó ve quién falta.
const nombreU = id => { const u = USUARIOS.find(x => x.id === id); if (!u) return ''; return `${u.nombre} · ${u.rol === 'docente' ? grupoPorId(u.grupos[0]).nombre : u.cargo}`; };
const quienAsigna = t => (U.rol === 'familia' ? autorNombre({ autor: t.autor }) : nombreU(t.autor));
const nombreClave = k => (k.startsWith('f:') ? S.familia(k.slice(2)).nombre : nombreU(k.slice(2)));
const subClave = (k, t) => {
  if (!k.startsWith('f:')) { const u = USUARIOS.find(x => x.id === k.slice(2)); return u ? u.cargo : ''; }
  const f = S.familia(k.slice(2)); const a = t.avisoId ? S.aviso(t.avisoId) : null;
  const gs = a ? gruposDeAlcance(a.alcance) : null;
  return f.alumnos.filter(x => !gs || gs.includes(x.grupo)).map(x => `${x.nombre} (${grupoPorId(x.grupo).nombre})`).join(', ');
};
function paraTxt(t) {
  const fams = t.para.filter(k => k.startsWith('f:'));
  if (fams.length === t.para.length) return fams.length === 1 ? nombreClave(fams[0]) : `${fams.length} familias`;
  return t.para.map(k => nombreClave(k).split(' · ')[0]).join(', ');
}
const venceTxt = t => (t.vence ? `Para ${t.vence === hoyIso() ? 'hoy' : t.vence === isoDiaRel(1) ? 'mañana' : 'el ' + fDiaCorto(t.vence)}` : '');
function itemTarea(t) {
  const k = S.claveDe(U), ico = fichaTipo('tramite');
  if (t.para.includes(k)) {
    const sub = [`De ${quienAsigna(t)}`, venceTxt(t)].filter(Boolean).join(' · ');
    if (t.hechas[k]) return { t: t.hechas[k], punto: false, urg: false, lejos: false, html: filaBandeja('tarea', t.id, ico, t.titulo, sub, 'Hecha', false, true) };
    const html = `<div class="rk-fila ${vista.recien === t.id ? 'late-fila' : ''}"><button class="rk-toca" data-acc="tarea" data-id="${t.id}">${ico}<span class="rk-txt"><b>${esc(t.titulo)}</b><small>${esc(sub)}</small></span></button>
      <button class="mini-boton" data-acc="tarea-hecha" data-id="${t.id}">Hecho</button></div>`;
    return { t: t.creada, punto: true, urg: t.prioridad === 'urgente', lejos: false, html };
  }
  // La asignó quien mira: cuántos la hicieron
  const n = t.para.length, h = t.para.filter(x => t.hechas[x]).length;
  const ult = Object.values(t.hechas).sort().pop();
  const sub = [`Para ${paraTxt(t)}`, venceTxt(t)].filter(Boolean).join(' · ');
  const et = h === n ? (n === 1 ? 'Hecha' : 'Todas hechas') : n === 1 ? 'Pendiente' : `Faltan ${n - h}`;
  return { t: ult && ult > t.creada ? ult : t.creada, punto: false, urg: false, lejos: false, html: filaBandeja('tarea', t.id, ico, t.titulo, sub, et, false, h === n) };
}
const filtroTarea = { id: null, f: null };
function abrirTarea(id) {
  const t = S.tarea(id);
  if (!t) return;
  const k = S.claveDe(U), mia = t.para.includes(k);
  const a = t.avisoId ? S.aviso(t.avisoId) : null;
  const datos = [`<div class="det-dato"><i>${ICONO.perfil}</i>De ${esc(quienAsigna(t))}</div>`];
  if (t.vence) datos.push(`<div class="det-dato"><i>${ICONO.calendario}</i>Para el ${esc(fDiaLargo(t.vence))} · ${esc(enCuanto(t.vence))}${t.venceHora ? ' · ' + esc(t.venceHora) : ''}</div>`);
  const tv = t.tareaId ? S.tarea(t.tareaId) : null;
  if (!mia) datos.push(`<div class="det-dato"><i>${ICONO.grupo}</i>Para ${esc(paraTxt(t))}</div>`);
  let cuerpo;
  if (mia) {
    const h = t.hechas[k];
    cuerpo = h ? `<div class="respuesta-hecha">${ICONO.check}<span>La marcaste hecha · ${esc(fHora(h))}</span><button data-acc="tarea-deshacer" data-id="${t.id}">Deshacer</button></div>`
      : `<button class="boton boton-primario" data-acc="tarea-hecha" data-id="${t.id}">${ICONO.check} Hecho</button>`;
  } else {
    const faltan = t.para.filter(x => !t.hechas[x]).length;
    // Con varias personas, quien la pidió ve Faltan / Listo, igual que en Mi aula
    const varios = t.para.length > 1;
    const fil = varios ? (filtroTarea.id === t.id ? filtroTarea.f : (faltan ? 'faltan' : 'listo')) : null;
    const lista = varios ? t.para.filter(x => (fil === 'faltan') === !t.hechas[x]) : t.para;
    const filas = lista.map(x => `<li>${avIni(nombreClave(x), 34, 'redondo')}<div><b>${esc(nombreClave(x))}</b><small>${esc(subClave(x, t))}${t.hechas[x] ? ' · ' + esc(hace(t.hechas[x])) : ''}</small></div>${t.hechas[x] ? `<span class="rk-estado bien">${ICONO.check}Hecha</span>` : '<span class="rk-estado pend">Falta</span>'}</li>`).join('');
    cuerpo = `${varios ? `<div class="seg"><button class="${fil === 'faltan' ? 'sel' : ''}" data-acc="tarea-filtro" data-id="${t.id}" data-f="faltan">Faltan (${faltan})</button><button class="${fil === 'listo' ? 'sel' : ''}" data-acc="tarea-filtro" data-id="${t.id}" data-f="listo">Listo (${t.para.length - faltan})</button></div>` : '<p class="seccion">Quién la hace</p>'}
      <ul class="personas">${filas || `<li><div><b>${fil === 'faltan' ? 'No falta nadie' : 'Todavía nadie'}</b></div></li>`}</ul>
      ${faltan ? `<button class="boton boton-secundario" data-acc="tarea-recordar" data-id="${t.id}">${ICONO.campana} ${t.para.length === 1 ? 'Recordar' : faltan === 1 ? 'Recordar a quien falta' : `Recordar a los ${faltan} que faltan`}</button>` : ''}
      ${t.recordada ? `<p class="det-firma">Último recordatorio: ${esc(hace(t.recordada))}.</p>` : ''}`;
  }
  abrirHoja(`<div class="det" data-hoja-tarea="${t.id}">
    <div class="det-tag">${fichaTipo('tramite', 44)}<span class="rk-etiqueta">TAREA${t.prioridad === 'urgente' ? ' · URGENTE' : ''}</span>${mia ? (t.hechas[k] ? chipEstado('Listo', 'bien') : chipEstado('Te toca', 'pend')) : t.para.every(x => t.hechas[x]) ? chipEstado('Listo', 'bien') : chipEstado('Esperando')}</div>
    <h2>${esc(t.titulo)}</h2>
    ${t.texto ? `<p class="det-texto">${esc(t.texto)}</p>` : ''}
    ${htmlAdjuntos(t.adjuntos)}
    <div class="det-filas">${datos.join('')}</div>
    ${a ? `<button class="rk-fila" data-acc="aviso" data-id="${a.id}">${icoAviso(a)}<span class="rk-txt"><b>${esc(a.titulo)}</b><small>El aviso de la tarea</small></span><span class="rk-chev">${ICONO.chevron}</span></button>` : ''}
    ${tv ? `<button class="rk-fila" data-acc="tarea" data-id="${tv.id}">${fichaTipo('tramite', 40)}<span class="rk-txt"><b>${esc(tv.titulo)}</b><small>La tarea vinculada</small></span><span class="rk-chev">${ICONO.chevron}</span></button>` : ''}
    ${cuerpo}
    <p class="det-firma">Asignada el ${esc(fHora(t.creada))}</p>
  </div>`, { alCerrar: () => refrescar() });
}
// Después de marcar o recordar, vuelve a dibujar la hoja abierta (la de la tarea o la del aviso)
function reabrirDesde(el, alFinal) {
  const det = el.closest('.capa') && el.closest('.capa').querySelector('[data-hoja-tarea], [data-hoja-aviso]');
  if (!det) { refrescar(); return; }
  if (det.dataset.hojaTarea) abrirTarea(det.dataset.hojaTarea); else abrirAviso(det.dataset.hojaAviso);
  if (alFinal) alFinal();
}

// Asignar una tarea: a familias (de un grupo) o a alguien del equipo
const bt = {};
function abrirNuevaTarea(avisoId = null) {
  for (const k of Object.keys(bt)) delete bt[k];
  const a = avisoId ? S.aviso(avisoId) : null;
  const grupo = U.rol === 'docente' ? grupoActivo() : a ? gruposDeAlcance(a.alcance)[0] : GRUPOS[0].id;
  const vence = a && a.evento && a.evento.dia >= hoyIso() ? a.evento.dia : isoDiaRel(2);
  Object.assign(bt, { avisoId, a: U.rol === 'admin' ? 'equipo' : 'familias', grupo, familias: [], equipo: [], titulo: '', texto: '', vence });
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
  vista.recien = id; irA('pendientes');
  toast(para.length === 1 ? `Tarea asignada a ${nombreClave(para[0]).split(' · ')[0]}` : `Tarea asignada a ${para.length} ${bt.a === 'familias' ? 'familias' : 'personas'}`);
}

// ---------- Retiros: la familia avisa quién retira a su hijo; la docente y Dirección lo ven ----------
const diaTxt = d => (d === hoyIso() ? 'Hoy' : d === isoDiaRel(1) ? 'Mañana' : cap(fDiaCorto(d)));
function itemRetiro(r) {
  const ico = fichaTipo('tramite');
  const titulo = `${r.quien} retira a ${r.alumno}`;
  if (U.rol === 'familia') {
    const sub = `${diaTxt(r.dia)} · ${r.hora} · ${r.visto ? 'Hecha por ' + r.visto.quien.split(' ')[0] : 'Le llegó a ' + grupoPorId(r.grupo).docente.split(' ')[0]}`;
    return { t: r.visto ? r.visto.el : r.creada, punto: false, urg: false, lejos: false, html: filaBandeja('retiro', r.id, ico, titulo, sub, r.visto ? 'Hecha' : 'Esperando', false, !!r.visto) };
  }
  const f = S.familia(r.familia);
  const sub = `${diaTxt(r.dia)} · ${r.hora} · ${apellido(f)} · ${grupoPorId(r.grupo).nombre}`;
  if (r.visto) return { t: r.visto.el, punto: false, urg: false, lejos: false, html: filaBandeja('retiro', r.id, ico, titulo, sub, 'Hecha', false, true) };
  const html = `<div class="rk-fila ${vista.recien === r.id ? 'late-fila' : ''}"><button class="rk-toca" data-acc="retiro" data-id="${r.id}">${ico}<span class="rk-txt"><b>${esc(titulo)}</b><small>${esc(sub)}</small></span></button>
    <button class="mini-boton" data-acc="retiro-visto" data-id="${r.id}">Hecho</button></div>`;
  return { t: r.creada, punto: true, urg: r.dia === hoyIso(), lejos: false, html };
}
function abrirRetiro(id) {
  const r = S.retiro(id);
  if (!r) return;
  const f = S.familia(r.familia), g = grupoPorId(r.grupo);
  let pie;
  if (r.visto) pie = `<div class="respuesta-hecha">${ICONO.check}<span>${U.rol !== 'familia' && r.visto.quien === U.nombre ? 'La marcaste hecha' : esc(r.visto.quien) + ' la marcó hecha'} · ${esc(fHora(r.visto.el))}</span></div>`;
  else if (U.rol === 'familia') pie = `<p class="cab-sub" style="margin:0;text-align:center;font-size:13px">Le llegó a ${esc(g.docente)} y a Dirección. Te avisamos cuando lo vean.</p>`;
  else pie = `<button class="boton boton-primario" data-acc="retiro-visto" data-id="${r.id}">${ICONO.check} Hecho</button>`;
  abrirHoja(`<div class="det" data-hoja-retiro="${r.id}">
    <div class="det-tag">${fichaTipo('tramite', 44)}<span class="rk-etiqueta">TAREA · RETIRO</span>${r.visto ? chipEstado('Listo', 'bien') : U.rol === 'familia' ? chipEstado('Esperando') : chipEstado('Te toca', 'pend')}</div>
    <h2>${esc(r.quien)} retira a ${esc(r.alumno)}</h2>
    ${r.nota ? `<p class="det-texto">${esc(r.nota)}</p>` : ''}
    <div class="det-filas">
      <div class="det-dato"><i>${ICONO.calendario}</i>${esc(diaTxt(r.dia))} · ${esc(fDiaLargo(r.dia))}</div>
      <div class="det-dato"><i>${ICONO.reloj}</i>${esc(r.hora)}</div>
      <div class="det-dato"><i>${ICONO.aula}</i>${esc(r.alumno)} · ${esc(g.nombre)} · ${esc(g.docente)}</div>
      <div class="det-dato"><i>${ICONO.perfil}</i>Avisó ${U.rol === 'familia' ? 'tu familia' : esc(f.nombre)}</div>
    </div>
    ${pie}
    <p class="det-firma">Avisado el ${esc(fHora(r.creada))}. Si cambia algo, avisá de nuevo.</p>
  </div>`, { alCerrar: () => refrescar() });
}
const br = {};
function abrirNuevoRetiro(grupo) {
  const f = S.familia(U.familia);
  const al = f.alumnos.find(x => x.grupo === grupo) || f.alumnos[0];
  for (const k of Object.keys(br)) delete br[k];
  Object.assign(br, { grupo: al.grupo, cuando: 'hoy', dia: isoDiaRel(2), hora: '', quien: '', nota: '' });
  dibujarNuevoRetiro();
}
function dibujarNuevoRetiro() {
  const f = S.familia(U.familia), g = grupoPorId(br.grupo);
  const html = `<div class="form retiro-nuevo">
    <h2 style="margin:0;font-size:22px;font-weight:900">Avisar quién retira</h2>
    <div class="campo"><span>A quién</span><div class="opciones">${f.alumnos.map(x => `<button class="opcion ${x.grupo === br.grupo ? 'sel' : ''}" data-acc="rt-op" data-k="grupo" data-v="${x.grupo}">${esc(x.nombre)} · ${esc(grupoPorId(x.grupo).nombre)}</button>`).join('')}</div></div>
    <div class="campo"><span>Cuándo</span><div class="opciones">${[['hoy', 'Hoy'], ['manana', 'Mañana'], ['otro', 'Otro día']].map(([v, t]) => `<button class="opcion ${br.cuando === v ? 'sel' : ''}" data-acc="rt-op" data-k="cuando" data-v="${v}">${t}</button>`).join('')}</div></div>
    <div class="fila-2">${br.cuando === 'otro' ? `<label class="campo"><span>Día</span><input type="date" data-rt="dia" value="${br.dia}" min="${hoyIso()}"></label>` : ''}
      <label class="campo"><span>Hora</span><input type="time" data-rt="hora" value="${esc(br.hora)}"></label></div>
    <label class="campo"><span>Quién retira</span><input data-rt="quien" maxlength="50" placeholder="Ej.: Rosa, la abuela" value="${esc(br.quien)}"></label>
    <label class="campo"><span>Nota (opcional)</span><input data-rt="nota" maxlength="120" placeholder="Ej.: Tiene la cédula para mostrar" value="${esc(br.nota)}"></label>
    <p class="cab-sub" style="margin:0;font-size:13px">Le llega a ${esc(g.docente)} y a Dirección. Te avisamos cuando lo vean.</p>
    <button class="boton boton-primario" data-acc="rt-enviar">${ICONO.enviar} Avisar</button>
  </div>`;
  const abierta = capaActual && capaActual.querySelector('.retiro-nuevo');
  if (abierta) { const m = capaActual.querySelector('.modal'); const y = m.scrollTop; m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = y; }
  else abrirHoja(html);
}
document.addEventListener('input', ev => { const k = ev.target.dataset && ev.target.dataset.rt; if (k) br[k] = ev.target.value; });
document.addEventListener('change', ev => { const k = ev.target.dataset && ev.target.dataset.rt; if (k) br[k] = ev.target.value; });
function enviarRetiro() {
  if (!br.hora) { toast('Falta la hora'); capaActual.querySelector('[data-rt="hora"]').focus(); return; }
  if (!br.quien.trim()) { toast('Falta quién retira'); capaActual.querySelector('[data-rt="quien"]').focus(); return; }
  const dia = br.cuando === 'hoy' ? hoyIso() : br.cuando === 'manana' ? isoDiaRel(1) : br.dia;
  if (!dia || dia < hoyIso()) { toast('Elegí un día de hoy en adelante'); return; }
  const f = S.familia(U.familia), al = f.alumnos.find(x => x.grupo === br.grupo);
  const id = S.nuevoRetiro({ familia: f.id, alumno: al.nombre, grupo: al.grupo, dia, hora: br.hora, quien: br.quien.trim(), nota: br.nota.trim() });
  cerrarHoja(true); sonar('sello'); vibrar('exito');
  vista.recien = id; irA('pendientes');
  toast(`Listo. ${grupoPorId(al.grupo).docente.split(' ')[0]} y Dirección ya lo tienen.`);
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
  return S.consultasPara(U).filter(c => c.tema === 'documento').map(c => {
    const r = (c.respuestas || []).filter(x => x.adjunto).pop();
    if (r) return filaAdjunto(r.adjunto);
    return `<button class="rk-fila" data-acc="consulta" data-id="${c.id}">${fichaTipo('tramite')}<span class="rk-txt"><b>${esc(c.asunto)}</b><small>Lo pediste ${esc(hace(c.el))} · lo prepara Administración</small></span><span class="rk-estado">Pedido</span></button>`;
  }).join('');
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
    ${fila('ajuste-r', ICONO.mensaje, 'Mensajes', ajuste('rMensajes'), false).replace('data-acc="ajuste-r"', 'data-acc="ajuste-r" data-id="rMensajes"')}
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
  const l = [];
  for (const a of S.estado().avisos) {
    if (autorAviso(a) !== U.id || !gruposDeAlcance(a.alcance).some(g => gs.includes(g))) continue;
    const s = S.seguimiento(a, gs);
    l.push({ tipo: 'aviso', id: a.id, titulo: a.titulo, fecha: a.fecha, total: s.total, si: a.accion ? s.si : s.leyeron, verbo: VERBO[a.accion || 'leer'], faltan: s.faltan.length, sinLeer: s.leyeron < s.total, ico: icoAviso(a) });
  }
  for (const t of S.estado().tareas) {
    if (t.autor !== U.id) continue;
    const ks = t.para.filter(k => !k.startsWith('f:') || S.familia(k.slice(2)).alumnos.some(x => gs.includes(x.grupo)));
    if (!ks.length) continue;
    const h = ks.filter(k => t.hechas[k]).length;
    l.push({ tipo: 'tramite', id: t.id, titulo: t.titulo, fecha: t.creada, total: ks.length, si: h, verbo: 'Hechas', faltan: ks.length - h, sinLeer: h < ks.length, ico: fichaTipo('tramite') });
  }
  const lotes = {};
  for (const c of S.estado().consultas) {
    if (autorConsulta(c) !== U.id || (c.grupo && !gs.includes(c.grupo))) continue;
    const k = c.lote || c.id;
    (lotes[k] = lotes[k] || []).push(c);
  }
  for (const [k, cs] of Object.entries(lotes)) {
    const si = cs.filter(c => (c.visto || {}).familia).length;
    l.push({ tipo: 'consulta', id: k, titulo: cs[0].asunto, fecha: cs[0].el, total: cs.length, si, verbo: 'Leyeron', faltan: cs.length - si, sinLeer: si < cs.length, ico: fichaTipo('consulta') });
  }
  return l.sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
}
function filaCom(x) {
  return `<button class="rk-fila" data-acc="avance" data-t="${x.tipo}" data-id="${x.id}" data-txt="${esc(x.titulo.toLowerCase())}">${x.ico}<span class="rk-txt"><b>${esc(x.titulo)}</b><small>${x.verbo} ${x.si}/${x.total}</small></span>
    ${x.faltan ? `<span class="rk-estado pend">Faltan ${x.faltan}</span>` : `<span class="rk-estado bien">${ICONO.check}Al día</span>`}</button>`;
}
function pantallaAulaDocente() {
  if (vista.aulaLista) return pantallaListadoAula();
  const gs = gruposVista(), varios = U.grupos.length > 1, todos = gs.length > 1;
  const fams = S.estado().familias.filter(x => x.alumnos.some(y => gs.includes(y.grupo)));
  const com = misComunicaciones(gs);
  const semana = com.filter(x => Date.now() - new Date(x.fecha) < 7 * 864e5);
  const faltan = semana.reduce((n, x) => n + x.faltan, 0);
  const tetoca = itemsBandeja().filter(x => x.punto).length;
  const g = grupoPorId(gs[0]);
  const fichas = varios ? `<div class="seg-scroll">${[['todos', 'Todos'], ...U.grupos.map(id => [id, grupoPorId(id).nombre])].map(([id, t]) => `<button class="pildora ${(todos ? 'todos' : gs[0]) === id ? 'sel' : ''}" data-acc="aula-grupo" data-id="${id}">${esc(t)}</button>`).join('')}</div>` : '';
  montar(`
    <header class="cab"><div><p class="etiqueta">${todos ? 'TUS GRUPOS' : 'TU GRUPO'}</p><h1>${todos ? 'Todos' : esc(g.nombre)}</h1><p class="cab-sub">${todos ? esc(U.grupos.map(id => grupoPorId(id).nombre).join(' y ')) : esc(nivelPorId(g.nivel).nombre)} · ${fams.length} familias</p></div></header>
    ${fichas}
    <div class="desplaza">
      <p class="seccion">Esta semana</p>
      <div class="pend-resumen">
        <button class="pend-caja" data-acc="aula-ver" style="border:0;font:inherit;text-align:left;color:inherit"><span>Enviados</span><b>${semana.length}</b></button>
        <button class="pend-caja c-urg" data-acc="aula-ver" style="border:0;font:inherit;text-align:left;color:inherit"><span>Faltan</span><b>${faltan}</b></button>
        <button class="pend-caja c-leer" data-acc="ir-bandeja" style="border:0;font:inherit;text-align:left;color:inherit"><span>Te toca</span><b>${tetoca}</b></button>
      </div>
      <p class="seccion">Lo último</p>
      ${com.slice(0, 3).map(filaCom).join('') || '<p class="dia-vacio">Todavía no mandaste nada.</p>'}
      ${com.length > 3 ? `<div class="centro-chico"><button class="ver-todos" data-acc="aula-ver">Ver todo (${com.length})</button></div>` : ''}
      ${todos ? '' : `<div class="of-tarjeta">
        <div class="of-cab"><span>FAMILIAS DEL GRUPO</span><b>${fams.length}</b></div>
        <div class="of-caras">${fams.slice(0, 7).map(x => avFamilia(x, g.id)).join('')}<button class="of-vacio" data-acc="invitar" aria-label="Invitar familias">${ICONO.mas}</button></div>
      </div>`}
      <div style="height:4px"></div>
    </div>
    <button class="boton-publicar ancho" data-acc="nuevo">${ICONO.mas} Nuevo</button>`);
}
// ---------- Oficina: Dirección, Comunicación, Administración. Igual que Mi aula, con sus herramientas abajo ----------
const OFI_HERRAMIENTAS = {
  comunicacion: { txt: 'Comunicar', sub: 'Avisos por nivel y grupo', ico: 'megafono', ir: () => pantallaComunicacion(), roles: ['direccion'] },
  seguimiento: { txt: 'Seguimiento', sub: 'Quién leyó y confirmó', ico: 'seguimiento', ir: () => pantallaSeguimiento(), roles: ['direccion'] },
  pagos: { txt: 'Pagos', sub: 'Cuotas del mes', ico: 'pagos', ir: () => pantallaPagos(), roles: ['admin'] },
  recibos: { txt: 'Recibos', sub: 'Los emitidos', ico: 'recibo', ir: () => pantallaRecibos(), roles: ['admin'] }
};
function pantallaOficina() {
  if (vista.ofi && OFI_HERRAMIENTAS[vista.ofi]) {
    OFI_HERRAMIENTAS[vista.ofi].ir();
    const p = raiz.querySelector('.pantalla:not(.saliendo)');
    if (p) p.insertAdjacentHTML('afterbegin', `<div class="dia-barra"><button class="boton-icono" data-acc="ofi-volver" aria-label="Volver">${ICONO.atras}</button><span>OFICINA</span></div>`);
    return;
  }
  if (vista.aulaLista) return pantallaListadoAula();
  const com = misComunicaciones(gruposVista());
  const semana = com.filter(x => Date.now() - new Date(x.fecha) < 7 * 864e5);
  const faltan = semana.reduce((n, x) => n + x.faltan, 0);
  const tetoca = itemsBandeja().filter(x => x.punto).length;
  const hs = Object.entries(OFI_HERRAMIENTAS).filter(([, h]) => h.roles.includes(U.rol));
  montar(`
    <header class="cab"><div><p class="etiqueta">${esc(U.cargo.toUpperCase())}</p><h1>Oficina</h1><p class="cab-sub">${esc(INSTITUCION.nombre)} · ${S.estado().familias.length} familias</p></div></header>
    <div class="desplaza">
      <p class="seccion">Esta semana</p>
      <div class="pend-resumen">
        <button class="pend-caja" data-acc="aula-ver" style="border:0;font:inherit;text-align:left;color:inherit"><span>Enviados</span><b>${semana.length}</b></button>
        <button class="pend-caja c-urg" data-acc="aula-ver" style="border:0;font:inherit;text-align:left;color:inherit"><span>Faltan</span><b>${faltan}</b></button>
        <button class="pend-caja c-leer" data-acc="ir-bandeja" style="border:0;font:inherit;text-align:left;color:inherit"><span>Te toca</span><b>${tetoca}</b></button>
      </div>
      <p class="seccion">Lo último</p>
      ${com.slice(0, 3).map(filaCom).join('') || '<p class="dia-vacio">Todavía no mandaste nada.</p>'}
      ${com.length > 3 ? `<div class="centro-chico"><button class="ver-todos" data-acc="aula-ver">Ver todo (${com.length})</button></div>` : ''}
      ${hs.length ? `<p class="seccion">Herramientas</p>
      ${hs.map(([id, h]) => `<button class="rk-fila" data-acc="ofi-ir" data-id="${id}">${ficha('T', 40, ICONO[h.ico])}<span class="rk-txt"><b>${h.txt}</b><small>${h.sub}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`).join('')}` : ''}
      <div style="height:4px"></div>
    </div>
    <button class="boton-publicar ancho" data-acc="nuevo">${ICONO.mas} Nuevo</button>`);
}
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
// El avance de una comunicación: barra, Faltan / Listo y Recordar a los que faltan
function abrirAvance(tipo, id, filtro = 'faltan') {
  const gs = gruposVista();
  const x = misComunicaciones(gs).find(y => y.tipo === tipo && y.id === id);
  if (!x) return;
  const alumnos = (f, g2 = gs) => f.alumnos.filter(y => g2.includes(y.grupo)).map(y => `${y.nombre} (${grupoPorId(y.grupo).nombre})`).join(', ');
  let filas = [], ver = '', rec = null;
  if (tipo === 'aviso') {
    const a = S.aviso(id);
    filas = S.destinatarios(a, gs).map(f => {
      const r = S.lectura(a.id, f.id);
      const falta = !r || (a.accion && !r.resp);
      const chip = !r ? '<span class="rk-estado">Sin leer</span>' : a.accion && !r.resp ? '<span class="rk-estado pend">Leyó</span>' : r.turno ? `<span class="rk-estado bien">${esc(txtTurno(r.turno))}</span>`
        : `<span class="rk-estado ${!a.accion || r.resp === 'si' ? 'bien' : ''}">${a.accion ? RESP_TXT[a.accion][r.resp] : 'Leyó'}</span>`;
      return { falta, html: `<li>${avIni(f.nombre, 34, 'redondo')}<div><b>${esc(f.nombre)}</b><small>${esc(alumnos(f, gs.filter(g2 => gruposDeAlcance(a.alcance).includes(g2))))}</small></div>${chip}</li>` };
    });
    ver = `<button class="ver-todos" data-acc="aviso" data-id="${a.id}">Ver el aviso</button>`;
    rec = S.estado().recordatorios[a.id];
  } else if (tipo === 'tramite') {
    const t = S.tarea(id);
    filas = t.para.filter(k => !k.startsWith('f:') || S.familia(k.slice(2)).alumnos.some(y => gs.includes(y.grupo))).map(k => ({ falta: !t.hechas[k],
      html: `<li>${avIni(nombreClave(k), 34, 'redondo')}<div><b>${esc(nombreClave(k))}</b><small>${esc(k.startsWith('f:') ? alumnos(S.familia(k.slice(2))) : subClave(k, t))}</small></div>${t.hechas[k] ? `<span class="rk-estado bien">${ICONO.check}Hecha</span>` : '<span class="rk-estado pend">Falta</span>'}</li>` }));
    ver = `<button class="ver-todos" data-acc="tarea" data-id="${t.id}">Ver la tarea</button>`;
    rec = t.recordada ? { el: t.recordada } : null;
  } else {
    const cs = S.estado().consultas.filter(c => (c.lote || c.id) === id);
    filas = cs.map(c => { const f = S.familia(c.familia), v = (c.visto || {}).familia; return { falta: !v,
      html: `<li>${avIni(f.nombre, 34, 'redondo')}<div><b>${esc(f.nombre)}</b><small>${esc(alumnos(f))}</small></div>${v ? `<span class="rk-estado bien">${ICONO.check}Leyó</span>` : '<span class="rk-estado">Sin leer</span>'}</li>` }; });
    if (cs.length === 1) ver = `<button class="ver-todos" data-acc="consulta" data-id="${cs[0].id}">Ver el mensaje</button>`;
    rec = cs[0].recordada ? { el: cs[0].recordada } : null;
  }
  const nF = filas.filter(y => y.falta).length, nL = filas.length - nF;
  let vis = filas.filter(y => (filtro === 'faltan') === y.falta);
  // Agenda: en lugar de "Listo", todos los turnos en orden, con la familia que lo tomó o Libre
  const agA = tipo === 'aviso' && S.aviso(id).accion === 'agendar' ? S.aviso(id) : null;
  let tabListo = `Listo (${nL})`;
  if (agA) {
    const tom = S.turnosTomados(agA.id), ts = turnosDe(agA);
    tabListo = `Turnos (${ts.filter(h => tom[h]).length}/${ts.length})`;
    // Agrupados por día: un título con cuántos están tomados ese día y, debajo, cada turno
    if (filtro === 'listo') vis = diasAgenda(agA).map(d => { const l = ts.filter(k => k.startsWith(d.dia + ' '));
      return { html: `</ul><p class="seccion">${esc(cap(fDiaCorto(d.dia)))} <b>${l.filter(k => tom[k]).length}/${l.length}</b></p><ul class="personas">` + l.map(k => { const f = tom[k] && S.familia(tom[k]), h = k.split(' ')[1];
        return f ? `<li>${avIni(f.nombre, 34, 'redondo')}<div><b>${esc(f.nombre)}</b><small>${esc(alumnos(f))}</small></div><span class="rk-estado bien">${h}</span></li>`
          : `<li><div><b style="color:var(--gris)">Libre</b></div><span class="rk-estado">${h}</span></li>`; }).join('') }; });
  }
  const nom = { aviso: 'AVISO', tramite: 'TAREA', consulta: 'MENSAJE' }[tipo];
  abrirHoja(`<div class="det" data-hoja-avance="${tipo}:${id}">
    <div class="det-tag">${fichaTipo(tipo, 44)}<span class="rk-etiqueta">${nom}</span></div>
    <h2>${esc(x.titulo)}</h2>
    <div class="grupo-fila"><b>${x.verbo}</b><span class="barra"><i class="verde" style="width:${pct(x.si / (x.total || 1))}"></i></span><span>${x.si}/${x.total}</span></div>
    <div class="seg"><button class="${filtro === 'faltan' ? 'sel' : ''}" data-acc="avance-filtro" data-t="${tipo}" data-id="${id}" data-f="faltan">Faltan (${nF})</button><button class="${filtro === 'listo' ? 'sel' : ''}" data-acc="avance-filtro" data-t="${tipo}" data-id="${id}" data-f="listo">${tabListo}</button></div>
    <ul class="personas">${vis.map(y => y.html).join('') || `<li><div><b>${filtro === 'faltan' ? 'No falta nadie' : 'Todavía nadie'}</b></div></li>`}</ul>
    ${ver ? `<div class="centro-chico">${ver}</div>` : ''}
    ${rec ? `<p class="det-firma">Último recordatorio: ${esc(hace(rec.el))}.</p>` : ''}
    ${nF ? `<div class="barra-abajo"><button class="boton boton-primario" data-acc="avance-recordar" data-t="${tipo}" data-id="${id}">${ICONO.campana} Recordar a ${nF === 1 ? 'quien falta' : `los ${nF} que faltan`}</button></div>` : ''}
  </div>`, { alCerrar: () => refrescar() });
}
function recordarAvance(tipo, id) {
  const gs = gruposVista();
  const x = misComunicaciones(gs).find(y => y.tipo === tipo && y.id === id);
  if (tipo === 'aviso') S.recordar(id, x.faltan);
  else if (tipo === 'tramite') S.recordarTarea(id);
  else S.recordarMensaje(id);
  sonar('fija'); toast(`Recordatorio enviado a ${x.faltan === 1 ? 'quien falta' : x.faltan}`);
}

// ---------- Dirección: Comunicar ----------
function pantallaComunicacion() {
  vista.com = vista.com || 'todos';
  const filtros = [{ id: 'todos', txt: 'Todos' }, { id: 'col', txt: 'Todo el colegio' }, ...NIVELES.map(n => ({ id: n.id, txt: n.nombre }))];
  let lista = S.avisosOrdenados();
  if (vista.com === 'col') lista = lista.filter(a => a.alcance.tipo === 'todos');
  else if (vista.com !== 'todos') lista = lista.filter(a => gruposDeAlcance(a.alcance).some(g => grupoPorId(g).nivel === vista.com) && a.alcance.tipo !== 'todos');
  const urg = S.avisosOrdenados().filter(a => a.prioridad === 'urgente').length;
  montar(`
    <header class="cab"><div><p class="etiqueta">DIRECCIÓN Y COMUNICACIÓN</p><h1>Comunicar</h1></div></header>
    <div class="seg-scroll">${filtros.map(p => `<button class="pildora ${p.id === vista.com ? 'sel' : ''}" data-acc="com-filtro" data-id="${p.id}">${esc(p.txt)}</button>`).join('')}</div>
    <div class="desplaza">
      <div class="stats" style="--n:3">
        <div class="stat"><span>Avisos</span><b>${S.estado().avisos.length}</b></div>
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
// Solo Mensaje o Retiro, desde la Bandeja. Para viene puesto con la docente del primer hijo y se puede cambiar.
// El retiro es pre armado (hijo, cuándo, quién retira, nota) y le llega al docente y a Dirección como Tarea.
function abrirNuevoFamilia() {
  const f = S.familia(U.familia);
  const g = f.alumnos[0].grupo;
  abrirPublicar();
  Object.assign(borrador, { unificado: true, eligiendo: false, panel: null, tipo: 'consulta', familias: [], equipo: [],
    dests: [{ tipo: 'docente', grupo: g }],
    rGrupo: g, rCuando: 'hoy', rDia: isoDiaRel(1), rHora: '', rQuien: '', rNota: '' });
  dibujarPublicar();
}
function destinosFamilia() {
  const f = S.familia(U.familia);
  return [...f.alumnos.map(al => ({ tipo: 'docente', grupo: al.grupo, nom: grupoPorId(al.grupo).docente, sub: `Docente de ${al.nombre} · ${grupoPorId(al.grupo).nombre}`, av: avIni(grupoPorId(al.grupo).docente, 40, 'redondo') })),
    { tipo: 'direccion', nom: 'Dirección', sub: INSTITUCION.nombre, av: ficha('T', 40, ICONO.edificio) },
    { tipo: 'administracion', nom: 'Administración', sub: 'Cuotas y pagos', av: ficha('T', 40, ICONO.pagos) }];
}
const mismoDest = (a, b) => a.tipo === b.tipo && (a.tipo !== 'docente' || a.grupo === b.grupo);
function dibujarNuevoFamilia(b) {
  const f = S.familia(U.familia);
  if (b.eligiendo) {
    const html = `<div class="form pub-form">
      <div class="barra-arriba"><h2 style="margin:0;font-size:22px;font-weight:900">Para</h2><small class="cab-sub" style="margin-top:-8px">Podés elegir más de uno</small></div>
      <div class="lista" style="gap:6px">${destinosFamilia().map(d => `<button class="rk-fila" data-acc="nvf-dest" data-t="${d.tipo}" data-g="${d.grupo || ''}">${d.av}<span class="rk-txt"><b>${esc(d.nom)}</b><small>${esc(d.sub)}</small></span>${b.dests.some(x => mismoDest(d, x)) ? `<span class="rk-estado bien">${ICONO.check}Elegido</span>` : ''}</button>`).join('')}</div>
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
  if (b.tipo === 'tramite') {
    if (!b.rHora) { toast('Falta la hora'); foco('rHora'); return; }
    if (!b.rQuien.trim()) { toast('Falta quién lo retira'); foco('rQuien'); return; }
    const dia = b.rCuando === 'hoy' ? hoyIso() : b.rCuando === 'manana' ? isoDiaRel(1) : b.rDia;
    if (!dia || dia < hoyIso()) { toast('Elegí un día de hoy en adelante'); return; }
    const al = f.alumnos.find(x => x.grupo === b.rGrupo) || f.alumnos[0];
    const id = S.nuevoRetiro({ familia: f.id, alumno: al.nombre, grupo: al.grupo, dia, hora: b.rHora, quien: b.rQuien.trim(), nota: b.rNota.trim() });
    cerrarHoja(true); sonar('sello'); vibrar('exito');
    vista.recien = id; irA('pendientes');
    toast(`Listo. ${grupoPorId(al.grupo).docente.split(' ')[0]} y Dirección ya lo tienen.`);
    return;
  }
  if (!linkPendiente()) return;
  if (!b.titulo.trim()) { toast('Falta el asunto'); foco('titulo'); return; }
  if (!b.texto.trim()) { toast('Falta el mensaje'); foco('texto'); return; }
  if (!b.dests.length) { toast('Elegí a quién se lo mandás'); return; }
  // Un mensaje por destinatario, del mismo lote: cada uno responde por su lado
  const adj = pendAdj.pub.length ? { adjuntos: pendAdj.pub.slice() } : {};
  const lote = 'l' + Date.now().toString(36);
  let id = null;
  for (const dt of b.dests) {
    const grupo = dt.tipo === 'docente' ? dt.grupo : f.alumnos[0].grupo;
    const x = S.nuevaConsulta({ de: 'familia', familia: f.id, grupo, destino: dt.tipo, avisoId: null, tema: dt.tipo === 'administracion' ? 'pago' : dt.tipo === 'docente' ? 'clase' : 'otro', asunto: b.titulo.trim().slice(0, 60), texto: b.texto.trim(), prioridad: 'info', lote, ...adj });
    if (!x) { toast('Los adjuntos pesan demasiado para la demo. Probá con menos o más livianos.', 3600); return; }
    id = id || x;
  }
  pendAdj.pub = [];
  cerrarHoja(true); sonar('sello'); vibrar('exito');
  vista.recien = id; irA('pendientes');
  toast(b.dests.length > 1 ? `Tus ${b.dests.length} mensajes quedaron arriba de todo en tu Bandeja. Te avisamos cuando respondan.` : 'Tu mensaje quedó arriba de todo en tu Bandeja. Te avisamos cuando respondan.', 3600);
}

function abrirNuevo() {
  if (U.rol === 'familia') return abrirNuevoFamilia();
  abrirPublicar();
  Object.assign(borrador, { unificado: true, eligiendo: false, busca: '', panel: null, tipo: 'aviso', familias: [], equipo: [], alc: U.rol === 'docente' ? { tipo: 'grupo', id: grupoActivo() } : { tipo: 'todos' }, vence: isoDiaRel(2), tareaOn: false, tareaTitulo: '', tareaTexto: '', tareaVence: '', eligiendoTarea: null, tareaExistente: null, vinculo: null, venceHora: '', destacado: false, dias: [], turnoMin: '15' });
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
  if (U.rol === 'familia') {
    const ds = destinosFamilia().filter(x => b.dests.some(y => mismoDest(x, y)));
    if (!ds.length) return { uno: 'Elegí a quién', sub: 'Docente, Dirección o Administración', av: ficha('T', 40, ICONO.grupo), enviar: '…' };
    if (ds.length === 1) return { uno: ds[0].nom, sub: ds[0].sub, av: ds[0].av, enviar: ds[0].nom };
    return { uno: `${ds.length} destinatarios`, sub: ds.map(d => d.nom).join(', '), av: ficha('T', 40, ICONO.grupo), enviar: `${ds.length} destinatarios` };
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
  const n = famsDelAlc(b).length;
  if (U.rol === 'docente') return { uno: 'Todo el grupo', sub: `${grupoPorId(b.alc.id).nombre} · ${n} familias`, av: ficha('T', 40, ICONO.grupo), enviar: 'todo el grupo' };
  if (b.alc.tipo === 'todos') return { uno: 'Todo el colegio', sub: `${n} familias`, av: ficha('T', 40, ICONO.edificio), enviar: 'todo el colegio' };
  const nom = b.alc.tipo === 'nivel' ? nivelPorId(b.alc.id).nombre : grupoPorId(b.alc.id).nombre;
  return { uno: nom, sub: `${b.alc.tipo === 'nivel' ? 'Nivel' : 'Grupo'} · ${n} familias`, av: ficha('T', 40, ICONO.grupo), enviar: nom };
}
function dibujarNuevo() {
  const b = borrador;
  const fam = U.rol === 'familia';
  if (fam && b.eligiendo) return dibujarNuevoFamilia(b);
  if (b.tipo !== 'tramite' && b.equipo.length) b.equipo = [];
  if (b.eligiendo) return dibujarPara(b);
  if (b.eligiendoTarea === 'vinculo') return dibujarVincular(b);
  if (b.eligiendoTarea) return dibujarExistentes(b);
  const pd = paraDe(b);
  // La familia solo puede mandar una tarea de retiro: viene pre armada y va al docente a cargo y a Dirección
  const ret = fam && b.tipo === 'tramite';
  const tar = b.tipo === 'tramite';
  // Pensado para el celular: arriba urgente y tipo, después a quién y lo que escribís.
  // Lo opcional vive en una fila de fichas que se abre solo si la usás; Enviar queda siempre a la vista.
  // La familia manda Mensaje o Retiro (que por dentro es una Tarea pre armada): sin Urgente
  const tipos = fam ? [['consulta', 'Mensaje'], ['tramite', 'Retiro']] : [['aviso', 'Aviso'], ['tramite', 'Tarea'], ['consulta', 'Mensaje']];
  const fRet = fam ? S.familia(U.familia) : null;
  const alR = fam ? (fRet.alumnos.find(x => x.grupo === b.rGrupo) || fRet.alumnos[0]) : null;
  const para = ret
    ? `<div class="rk-fila">${avIni(grupoPorId(alR.grupo).docente, 40, 'redondo')}<span class="rk-txt"><b>${esc(grupoPorId(alR.grupo).docente)} y Dirección</b><small>Para · ${esc(alR.nombre)} · ${esc(grupoPorId(alR.grupo).nombre)}</small></span></div>`
    : `<button class="rk-fila" data-acc="nv-para">${pd.av}<span class="rk-txt"><b>${esc(pd.uno)}</b><small>${tar ? 'Quién la hace' : 'Para'} · ${esc(pd.sub)}</small></span><span class="rk-chev">${ICONO.chevron}</span></button>`;
  const ph = { aviso: ['Título', 'Lo que las familias tienen que saber'], tramite: ['Qué hay que hacer', 'Detalle (opcional)'], consulta: ['Asunto', fam ? 'Lo que querés decir' : 'Lo que la familia tiene que saber'] }[b.tipo];
  // Fichas de opciones: muestran lo elegido y abren su panel
  const ic = k => ICONO[k];
  const nAdj = pendAdj.pub.length;
  // Todas las fichas entran en una sola línea: el clip va sin palabra (con la cantidad si hay) y la fecha, corta
  const fichas = [['adj', ic('clip'), nAdj ? String(nAdj) : '', nAdj > 0, 'Adjuntar']];
  if (b.tipo === 'aviso') {
    fichas.push(['fecha', ic('calendario'), b.esEvento ? fechaCorta(b.dia, b.hora) : 'Fecha', b.esEvento]);
    fichas.push(['pide', ic('mano'), PIDE[b.accion || 'enterado'], true]); // siempre hay una elegida: se ve marcada como las demás
    fichas.push(['tarea', ic('documento'), 'Tarea', !!b.tareaExistente || (b.tareaOn && !tareaVacia(b))]);
  }
  if (b.tipo === 'tramite') {
    fichas.push(['vence', ic('calendario'), b.vence ? (b.venceHora ? fechaCorta(b.vence, b.venceHora) : 'Para el ' + fDiaCorto(b.vence)) : 'Para cuándo', !!b.vence]);
    fichas.push(['vinculo', ic('link'), 'Vincular', !!b.vinculo]);
  }
  // Mensaje no tiene fecha ni pedido: en lugar de un clip suelto, una fila ancha como los campos, con lo adjuntado debajo
  const msj = b.tipo === 'consulta';
  const adjMsj = () => `${pendAdj.pub.length < TOPE_ADJ.pub ? `<button class="campo-adj" data-acc="nv-panel" data-v="adj" aria-expanded="${b.panel === 'adj'}">${ICONO.clip}${nAdj ? 'Adjuntar otro' : 'Adjuntar archivo o link'}</button>` : ''}
    ${b.panel === 'adj' && pendAdj.pub.length < TOPE_ADJ.pub ? `<div class="dos-botones">${botonArchivo('pub', 'boton-secundario', 'Imagen o PDF')}<button class="boton boton-secundario" data-acc="pub-link">${ICONO.link} Link</button></div>
      ${b.linkAbierto ? `<label class="campo"><input data-campo="linkUrl" type="url" inputmode="url" placeholder="https://…" value="${esc(b.linkUrl)}"></label>
        <label class="campo"><input data-campo="linkNombre" maxlength="60" placeholder="Cómo se llama (opcional)" value="${esc(b.linkNombre)}"></label>
        <button class="boton boton-fantasma" data-acc="pub-link-ok">Agregar el link</button>` : ''}` : ''}
    ${filasPendientes('pub', true)}`;
  const fila = msj ? adjMsj() : `<div class="opciones" style="flex-wrap:nowrap;overflow-x:auto">${fichas.map(([k, i, t, sel, nom]) => `<button class="opcion ${sel || b.panel === k ? 'sel' : ''}" data-acc="nv-panel" data-v="${k}" aria-expanded="${b.panel === k}"${nom ? ` aria-label="${nom}${t ? ': ' + t : ''}"` : ''} style="flex:${t ? '1 1 auto' : '0 0 auto'};min-width:0;justify-content:center;padding:0 ${t ? 10 : 12}px;gap:4px;white-space:nowrap">${i}${esc(t)}</button>`).join('')}</div>`;
  const quitar = (k, t) => `<div class="centro-chico"><button class="ver-todos" data-acc="nv-quitar" data-v="${k}">${t}</button></div>`;
  const paneles = {
    adj: () => adjuntosAviso(b),
    fecha: () => `<div class="fila-2"><label class="campo"><span>Día</span><input type="date" data-campo="dia" value="${b.dia}" min="${hoyIso()}"></label>
      <label class="campo"><span>Hora</span><input type="time" data-campo="hora" value="${b.hora}"></label></div>
      <label class="campo"><input data-campo="lugar" maxlength="60" placeholder="Lugar (opcional)" value="${esc(b.lugar)}"></label>${quitar('fecha', 'Sin fecha')}`,
    pide: () => `<div class="opciones" style="flex-wrap:nowrap">${Object.entries(PIDE).map(([v, t]) => `<button class="opcion ${(b.accion || 'enterado') === v ? 'sel' : ''}" data-acc="nv-pide" data-v="${v}" style="flex:1 1 0;min-width:0;justify-content:center;padding:0 6px">${t}</button>`).join('')}</div>
      ${b.accion === 'agendar' ? `${b.dias.map((d, i) => `<div class="fila-2" style="grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) minmax(0,1fr) ${b.dias.length > 1 ? '28px' : ''};gap:8px;align-items:center">
          <label class="campo">${i ? '' : '<span>Día</span>'}<input type="date" data-ag="${i}" data-k="dia" value="${d.dia}" min="${hoyIso()}" aria-label="Día ${i + 1}"></label>
          <label class="campo">${i ? '' : '<span>Desde</span>'}<input type="time" data-ag="${i}" data-k="desde" value="${d.desde}" aria-label="Desde"></label>
          <label class="campo">${i ? '' : '<span>Hasta</span>'}<input type="time" data-ag="${i}" data-k="hasta" value="${d.hasta}" aria-label="Hasta"></label>
          ${b.dias.length > 1 ? (i ? `<button class="boton-icono quitar" data-acc="ag-quitar" data-i="${i}" aria-label="Quitar este día">${ICONO.cerrar}</button>` : '<span></span>') : ''}</div>`).join('')}
        <div class="opciones" style="flex-wrap:nowrap">${['10', '15', '20', '30'].map(m => `<button class="opcion ${String(b.turnoMin) === m ? 'sel' : ''}" data-acc="pub" data-k="turnoMin" data-v="${m}" style="flex:1 1 0;min-width:0;justify-content:center">${m} min</button>`).join('')}</div>
        <div class="centro-chico"><button class="ver-todos" data-acc="ag-mas">${icoChico(ICONO.mas)}Otro día</button></div>` : ''}`,
    tarea: () => `<label class="campo"><input data-campo="tareaTitulo" maxlength="70" placeholder="Qué hay que hacer" value="${esc(b.tareaTitulo)}"></label>
      <label class="campo"><textarea data-campo="tareaTexto" maxlength="400" rows="2" style="min-height:0" placeholder="Descripción" aria-label="Descripción de la tarea">${esc(b.tareaTexto || '')}</textarea></label>
      <label class="campo"><span>Para cuándo</span><input type="date" data-campo="tareaVence" value="${b.tareaVence || (b.esEvento && b.dia) || b.vence}" min="${hoyIso()}"></label>
      <div class="centro-chico" style="gap:20px;flex-wrap:wrap"><button class="ver-todos" data-acc="nv-tex-abrir" data-v="aviso">Usar una tarea que ya existe</button><button class="ver-todos" data-acc="nv-quitar" data-v="tarea">Sin tarea</button></div>`,
    vence: () => `<div class="fila-2"><label class="campo"><span>Día</span><input type="date" data-campo="vence" value="${b.vence}" min="${hoyIso()}"></label>
      <label class="campo"><span>Hora (opcional)</span><input type="time" data-campo="venceHora" value="${esc(b.venceHora || '')}"></label></div>`
  };
  // Una tarea que ya existe se adjunta tal cual: se ve como ficha, no se copia en los campos
  // En Aviso, la tarea que ya existe va adentro del aviso. En Tarea, lo vinculado (un aviso u otra tarea) queda como ficha debajo
  const tex = b.tipo === 'aviso' && b.tareaExistente && S.estado().tareas.find(x => x.id === b.tareaExistente);
  if (tex && b.panel === 'tarea') b.panel = null;
  const vin = tar && !ret && b.vinculo ? fichaVinculo(b.vinculo) : '';
  const panel = !msj && b.panel && paneles[b.panel] ? paneles[b.panel]() : '';
  const urg = b.prioridad === 'urgente';
  const html = `<div class="form pub-form">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px"><h2 style="margin:0;font-size:22px;font-weight:900">Nuevo</h2>
      ${fam ? '' : `<div style="display:flex;gap:8px">${b.tipo === 'aviso' ? `<button class="opcion ${b.destacado ? 'sel' : ''}" data-acc="nv-destacado" aria-pressed="${!!b.destacado}">${ICONO.estrella}Destacado</button>` : ''}<button class="opcion urgente ${urg ? 'sel' : ''}" data-acc="nv-urgente" aria-pressed="${urg}">${ICONO.alerta}Urgente</button></div>`}</div>
    ${tipos.length ? `<div class="seg">${tipos.map(([k, t]) => `<button class="${b.tipo === k ? 'sel' : ''}" data-acc="pub" data-k="tipo" data-v="${k}" style="display:flex;align-items:center;justify-content:center;gap:6px">${fichaTipo(k, 20)}${t}</button>`).join('')}</div>` : ''}
    ${para}
    ${ret ? formRetiro(b, fRet) : `<label class="campo"><input data-campo="titulo" maxlength="80" placeholder="${ph[0]}" aria-label="${ph[0]}" value="${esc(b.titulo)}"></label>
    <label class="campo"><textarea data-campo="texto" maxlength="600" placeholder="${ph[1]}" aria-label="${ph[1]}">${esc(b.texto)}</textarea></label>
    ${fila}
    ${tex ? adjunta(tex) : ''}${vin}
    ${panel}`}
    <div class="barra-abajo">
      <button class="boton boton-primario" data-acc="pub-enviar">${ICONO.enviar} Enviar a ${ret ? esc(grupoPorId(alR.grupo).docente) + ' y Dirección' : esc(pd.enviar)}</button></div>
  </div>`;
  const abierta = capaActual && capaActual.querySelector('.pub-form');
  if (abierta) { const m = capaActual.querySelector('.modal'); const y = m.scrollTop; m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = y; }
  else abrirHoja(html);
}
// Qué tiene que hacer la familia con el aviso: tres verbos del mismo criterio, en una sola fila.
const PIDE = { enterado: 'Confirma', confirmar: 'Asiste', autorizar: 'Autoriza', agendar: 'Agenda' };
// "15/12 9:00": la fecha elegida entra en la ficha sin agrandar la fila
const fechaCorta = (dia, hora) => { const [, m, d] = (dia || '').split('-'); return `${+d}/${+m}${hora ? ' ' + hora.replace(/^0/, '') : ''}`; };
// La tarea existente adjunta: su ficha, su título y su descripción; la X la saca
function adjunta(t) {
  return `<div class="rk-fila">${fichaTipo('tramite', 40)}<span class="rk-txt"><b>${esc(t.titulo)}</b><small>${esc(t.texto || 'Tarea que ya existe')}</small></span><button class="boton-icono quitar" data-acc="nv-tex-quitar" aria-label="Quitar la tarea">${ICONO.cerrar}</button></div>`;
}
// Retiro pre armado de la familia: qué hijo, cuándo, a qué hora, quién lo retira y una nota
function formRetiro(b, f) {
  const chips = (k, ops) => `<div class="opciones" style="flex-wrap:nowrap">${ops.map(([v, t]) => `<button class="opcion ${b[k] === v ? 'sel' : ''}" data-acc="pub" data-k="${k}" data-v="${v}" style="flex:1 1 0;min-width:0;justify-content:center">${esc(t)}</button>`).join('')}</div>`;
  return `${f.alumnos.length > 1 ? chips('rGrupo', f.alumnos.map(x => [x.grupo, x.nombre])) : ''}
    ${chips('rCuando', [['hoy', 'Hoy'], ['manana', 'Mañana'], ['otro', 'Otro día']])}
    <div class="fila-2">${b.rCuando === 'otro' ? `<label class="campo"><span>Día</span><input type="date" data-campo="rDia" value="${b.rDia}" min="${hoyIso()}"></label>` : ''}
      <label class="campo"><span>Hora</span><input type="time" data-campo="rHora" value="${esc(b.rHora)}"></label></div>
    <label class="campo"><input data-campo="rQuien" maxlength="50" placeholder="Quién lo retira" aria-label="Quién lo retira" value="${esc(b.rQuien)}"></label>
    <label class="campo"><input data-campo="rNota" maxlength="120" placeholder="Nota (opcional)" aria-label="Nota" value="${esc(b.rNota)}"></label>`;
}
// Lo vinculado a una tarea (un aviso u otra tarea): una ficha con su X, como en Aviso
function fichaVinculo(v) {
  const x = v.tipo === 'aviso' ? S.aviso(v.id) : S.tarea(v.id);
  if (!x) return '';
  return `<div class="rk-fila">${fichaTipo(v.tipo === 'aviso' ? 'aviso' : 'tramite', 40)}<span class="rk-txt"><b>${esc(x.titulo)}</b><small>${v.tipo === 'aviso' ? 'Aviso vinculado' : 'Tarea vinculada'}</small></span><button class="boton-icono quitar" data-acc="nv-vin-quitar" aria-label="Quitar lo vinculado">${ICONO.cerrar}</button></div>`;
}
function avisosParaVincular() {
  const l = S.avisosOrdenados();
  if (U.rol !== 'docente') return l;
  return l.filter(a => a.alcance.tipo === 'todos' || gruposDeAlcance(a.alcance).some(g => U.grupos.includes(g)));
}
function dibujarVincular(b) {
  const fila = (acc, t, x, sub) => `<button class="rk-fila" data-acc="nv-vin" data-t="${t}" data-id="${x.id}" data-txt="${esc((x.titulo + ' ' + (x.texto || '')).toLowerCase())}">${fichaTipo(t === 'aviso' ? 'aviso' : 'tramite', 40)}<span class="rk-txt"><b>${esc(x.titulo)}</b><small>${esc(sub)}</small></span></button>`;
  const avs = avisosParaVincular(), ts = tareasExistentes();
  const html = `<div class="form pub-form">
    <div class="barra-arriba">
    <h2 style="margin:0;font-size:22px;font-weight:900">Vincular</h2>
    <label class="campo"><input data-nv-busca type="search" placeholder="Buscar aviso o tarea" value="${esc(b.busca || '')}"></label></div>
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
  return S.tareasPara(U).slice().reverse().filter(t => t.titulo && !vistas.has(t.titulo.trim().toLowerCase()) && vistas.add(t.titulo.trim().toLowerCase()));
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
  const marca = (sel, t = 'Elegida') => (sel ? `<span class="rk-estado bien">${ICONO.check}${t}</span>` : '');
  const nada = !b.familias.length && !b.equipo.length;
  const varios = doc && U.grupos.length > 1;
  const fams = doc ? (varios ? S.estado().familias.filter(f => f.alumnos.some(x => U.grupos.includes(x.grupo))) : famsDeGrupo(b.alc.id)) : S.estado().familias;
  const todoSel = nada && (doc || b.alc.tipo === 'todos');
  const todo = doc
    ? `${U.grupos.length > 1 ? `<div class="opciones">${U.grupos.map(g => `<button class="opcion ${b.alc.id === g ? 'sel' : ''}" data-acc="nv-alc" data-t="grupo" data-v="${g}">${esc(grupoPorId(g).nombre)}</button>`).join('')}</div>` : ''}
      <button class="rk-fila" data-acc="nv-todo">${ficha('T', 40, ICONO.grupo)}<span class="rk-txt"><b>Todo el grupo</b><small>${esc(grupoPorId(b.alc.id).nombre)} · ${famsDeGrupo(b.alc.id).length} familias</small></span>${marca(todoSel, 'Elegido')}</button>`
    : `<button class="rk-fila" data-acc="nv-todo">${ficha('T', 40, ICONO.edificio)}<span class="rk-txt"><b>Todo el colegio</b><small>${fams.length} familias</small></span>${marca(todoSel, 'Elegido')}</button>
      <p class="seccion" style="margin:4px 2px 0">Un nivel o un grupo</p>
      <div class="opciones">${[...NIVELES.map(n => ['nivel', n.id, n.nombre]), ...GRUPOS.map(g => ['grupo', g.id, g.nombre])].map(([t, id, nom]) => `<button class="opcion ${nada && b.alc.tipo === t && b.alc.id === id ? 'sel' : ''}" data-acc="nv-alc" data-t="${t}" data-v="${id}">${esc(nom)}</button>`).join('')}</div>`;
  const equipo = b.tipo === 'tramite' ? `<p class="seccion" style="margin:4px 2px 0">O alguien del equipo${b.equipo.length ? ` <b>${b.equipo.length}</b>` : ''}</p>
    <div class="lista" style="gap:6px">${equipoU().map(u => `<button class="rk-fila" data-acc="nv-eq" data-id="${u.id}" data-txt="${esc((u.nombre + ' ' + u.cargo).toLowerCase())}">${avIni(u.nombre, 40, 'redondo')}<span class="rk-txt"><b>${esc(u.nombre)}</b><small>${esc(u.cargo)}</small></span>${marca(b.equipo.includes(u.id))}</button>`).join('')}</div>` : '';
  const listo = nada ? 'Listo' : b.equipo.length ? `Listo · ${b.equipo.length} ${b.equipo.length === 1 ? 'persona' : 'personas'}` : `Listo · ${b.familias.length} ${b.familias.length === 1 ? 'familia' : 'familias'}`;
  const html = `<div class="form pub-form">
    <div class="barra-arriba">
    <h2 style="margin:0;font-size:22px;font-weight:900">${b.tipo === 'tramite' ? 'Quién la hace' : 'Para'}</h2>
    <label class="campo"><input data-nv-busca type="search" placeholder="Buscar por nombre o apellido" value="${esc(b.busca || '')}"></label></div>
    ${todo}
    ${equipo}
    <p class="seccion" style="margin:4px 2px 0">O algunas familias${b.familias.length ? ` <b>${b.familias.length}</b>` : ''}</p>
    <div class="lista" style="gap:6px">${fams.map(f => `<button class="rk-fila" data-acc="nv-fam" data-id="${f.id}" data-txt="${esc((nombreAlU(f) + ' ' + f.nombre).toLowerCase())}">${avIni(f.nombre, 40, 'redondo')}<span class="rk-txt"><b>${esc(nombreAlU(f))}</b><small>${esc(f.nombre)}${doc && !varios ? '' : ' · ' + esc([...new Set(f.alumnos.filter(x => !doc || U.grupos.includes(x.grupo)).map(x => grupoPorId(x.grupo).nombre))].join(', '))}</small></span>${marca(b.familias.includes(f.id))}</button>`).join('')}</div>
    <p class="dia-vacio" data-nv-nada style="display:none">No hay nadie con ese nombre.</p>
    <div class="barra-abajo">
      <button class="boton boton-primario" data-acc="nv-listo">${ICONO.check} ${listo}</button></div>
  </div>`;
  const m = capaActual && capaActual.querySelector('.modal');
  if (m) { const y = m.scrollTop; m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = y; }
  else abrirHoja(html);
  filtrarPara();
}
function filtrarPara() {
  const q = (borrador.busca || '').trim().toLowerCase();
  const filas = capaActual ? [...capaActual.querySelectorAll('[data-acc="nv-fam"], [data-acc="nv-eq"], [data-acc="nv-tex"], [data-acc="nv-vin"]')] : [];
  let n = 0;
  for (const f of filas) { const ok = !q || f.dataset.txt.includes(q); f.style.display = ok ? '' : 'none'; if (ok) n++; }
  const nada = capaActual && capaActual.querySelector('[data-nv-nada]');
  if (nada) nada.style.display = n > 0 ? 'none' : '';
}
document.addEventListener('input', ev => { if (ev.target.matches && ev.target.matches('[data-nv-busca]')) { borrador.busca = ev.target.value; filtrarPara(); } });
const grupoDeFam = fid => (S.familia(fid).alumnos.find(x => U.grupos.includes(x.grupo)) || {}).grupo;
function enviarNuevo() {
  const b = borrador;
  if (U.rol === 'familia') return enviarNuevoFamilia(b);
  const doc = U.rol === 'docente';
  const fams = b.familias.length ? b.familias : famsDelAlc(b).map(f => f.id);
  const tex = b.tipo === 'aviso' && b.tareaExistente && S.estado().tareas.find(x => x.id === b.tareaExistente);
  if (!b.titulo.trim()) { toast(b.tipo === 'tramite' ? 'Falta qué hay que hacer' : 'Falta el título'); capaActual.querySelector('[data-campo="titulo"]').focus(); return; }
  if (b.tipo !== 'tramite' && !b.texto.trim()) { toast('Falta el mensaje'); capaActual.querySelector('[data-campo="texto"]').focus(); return; }
  if (!linkPendiente()) return;
  soltarTareaVacia(b);
  if (b.tipo === 'aviso' && !tex && b.tareaOn && !b.tareaTitulo.trim()) { toast('Falta qué hay que hacer en la tarea'); b.panel = 'tarea'; dibujarPublicar(); const i = capaActual.querySelector('[data-campo="tareaTitulo"]'); if (i) i.focus(); return; }
  if (b.tipo === 'tramite') {
    const v = b.vinculo || {};
    const t = { autor: U.id, titulo: b.titulo.trim(), texto: b.texto.trim(), avisoId: v.tipo === 'aviso' ? v.id : null, tareaId: v.tipo === 'tarea' ? v.id : null, vence: b.vence || null, venceHora: (b.vence && b.venceHora) || null, para: b.equipo.length ? b.equipo.map(id => 'u:' + id) : fams.map(id => 'f:' + id), prioridad: b.prioridad };
    if (pendAdj.pub.length) t.adjuntos = pendAdj.pub.slice();
    const id = S.nuevaTarea(t);
    pendAdj.pub = [];
    cerrarHoja(true); sonar('ascenso'); vibrar('exito');
    vista.recien = id; irA('pendientes');
    toast(b.equipo.length ? `Tarea asignada a ${paraDe(b).enviar}` : fams.length === 1 ? `Tarea asignada a ${S.familia(fams[0]).nombre}` : `Tarea asignada a ${fams.length} familias`);
    return;
  }
  if (b.tipo === 'consulta') {
    let ultimo = null;
    const lote = 'l' + Date.now().toString(36);
    const adj = pendAdj.pub.length ? { adjuntos: pendAdj.pub.slice() } : {};
    for (const fid of fams) ultimo = S.nuevaConsulta({ de: ladoU(), autorId: U.id, lote, ...(doc ? { docenteId: U.id } : {}), familia: fid, grupo: doc ? (b.familias.length ? grupoDeFam(fid) : b.alc.id) : null, destino: { docente: 'docente', direccion: 'direccion', admin: 'administracion' }[U.rol], avisoId: null, tema: U.rol === 'admin' ? 'pago' : 'clase', asunto: b.titulo.trim().slice(0, 60), texto: b.texto.trim(), prioridad: b.prioridad, ...adj });
    if (!ultimo) { toast('Los adjuntos pesan demasiado para la demo. Probá con menos o más livianos.', 3600); return; }
    pendAdj.pub = [];
    cerrarHoja(true); sonar('sello'); vibrar('exito');
    vista.recien = ultimo; irA('pendientes');
    toast(fams.length === 1 ? `Tu mensaje a ${S.familia(fams[0]).nombre} quedó arriba de todo en tu Bandeja.` : `Mandaste el mensaje a ${fams.length} familias, cada una en su conversación.`, 4200);
    return;
  }
  const gsFam = doc && b.familias.length ? [...new Set(b.familias.map(grupoDeFam))] : [];
  const alcance = gsFam.length > 1 ? { tipo: 'grupos', ids: gsFam } : gsFam.length ? { tipo: 'grupo', id: gsFam[0] } : doc ? { tipo: 'grupo', id: b.alc.id } : b.familias.length ? { tipo: 'todos' } : { ...b.alc };
  if (b.familias.length) alcance.familias = b.familias.slice();
  const ag = b.accion === 'agendar';
  const dias = ag ? b.dias.filter(d => d.dia).slice().sort((x, y) => (x.dia + x.desde).localeCompare(y.dia + y.desde)) : [];
  if (ag && dias.length) { b.dia = dias[0].dia; b.hora = dias[0].desde; b.fin = dias[0].hasta; }
  const a = {
    titulo: b.titulo.trim(), texto: b.texto.trim(), autor: U.rol, autorId: U.id, alcance, prioridad: b.prioridad, accion: b.accion || 'enterado', ...(b.destacado ? { destacado: true } : {}),
    evento: b.esEvento || ag ? { dia: b.dia || isoDiaRel(1), hora: b.hora || null, fin: ag ? b.fin : null, lugar: b.lugar.trim() || null } : null,
    ...(ag ? { agenda: { min: +b.turnoMin || 15, dias } } : {})
  };
  if (ag && !turnosDe(a).length) { toast('Con ese horario no entra ni un turno'); b.panel = 'pide'; dibujarPublicar(); return; }
  if (pendAdj.pub.length) a.adjuntos = pendAdj.pub.slice();
  const id = S.publicar(a);
  if (!id) { toast('Los adjuntos pesan demasiado para la demo. Probá con menos o más livianos.', 3600); return; }
  pendAdj.pub = [];
  const vence = b.tareaVence || (b.esEvento && b.dia) || b.vence || null;
  if (tex) S.nuevaTarea({ autor: U.id, titulo: tex.titulo, texto: tex.texto || '', avisoId: id, vence, base: tex.id, para: fams.map(x => 'f:' + x), ...(tex.adjuntos ? { adjuntos: tex.adjuntos.slice() } : {}) });
  else if (b.tareaOn) S.nuevaTarea({ autor: U.id, titulo: b.tareaTitulo.trim(), texto: (b.tareaTexto || '').trim(), avisoId: id, vence, para: fams.map(x => 'f:' + x) });
  cerrarHoja();
  sonar('ascenso'); vibrar('exito');
  if (ag) { toast(`Aviso enviado a ${fams.length} ${fams.length === 1 ? 'familia' : 'familias'}, con ${turnosDe(a).length} turnos`); refrescar(); return; }
  toast(`Aviso${b.destacado ? ' destacado' : ''} enviado a ${fams.length} ${fams.length === 1 ? 'familia' : 'familias'}${tex || b.tareaOn ? ', con su tarea' : ''}`);
  refrescar();
}

// ---------- Publicar aviso ----------
const borrador = {};
function abrirPublicar() {
  Object.assign(borrador, {
    titulo: '', texto: '', prioridad: 'info', accion: 'enterado', esEvento: false, dia: isoDiaRel(2), hora: '09:00', lugar: '',
    alcTipo: U.rol === 'docente' ? 'grupo' : 'todos', alcId: U.rol === 'docente' ? grupoActivo() : 'pri',
    linkAbierto: false, linkUrl: '', linkNombre: '', unificado: false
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
  const ag = ev.target.dataset && ev.target.dataset.ag;
  if (ag != null && borrador.dias && borrador.dias[+ag]) borrador.dias[+ag][ev.target.dataset.k] = ev.target.value;
});
function enviarPublicacion() {
  if (borrador.unificado) return enviarNuevo();
  const b = borrador;
  if (!b.titulo.trim()) { toast('Falta el título'); capaActual.querySelector('[data-campo="titulo"]').focus(); return; }
  if (!b.texto.trim()) { toast('Falta el mensaje'); capaActual.querySelector('[data-campo="texto"]').focus(); return; }
  const alcance = b.alcTipo === 'todos' ? { tipo: 'todos' } : { tipo: b.alcTipo, id: b.alcId };
  if (b.alcTipo === 'nivel' && !NIVELES.some(n => n.id === b.alcId)) alcance.id = 'pri';
  if (b.alcTipo === 'grupo' && !GRUPOS.some(g => g.id === b.alcId)) alcance.id = GRUPOS[0].id;
  const a = {
    titulo: b.titulo.trim(), texto: b.texto.trim(), autor: U.rol, autorId: U.id, alcance, prioridad: b.prioridad, accion: b.accion || null,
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
function pantallaSeguimiento() {
  vista.seg = vista.seg || 'avisos';
  const gr = gruposUsuario();
  const avisos = S.avisosPara(U).filter(a => !(a.evento && a.evento.dia < isoDiaRel(-7)));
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
  } else {
    const evs = avisos.filter(a => a.evento && a.evento.dia >= hoyIso() && (a.accion === 'confirmar' || a.accion === 'autorizar')).sort((a, b) => a.evento.dia.localeCompare(b.evento.dia));
    cuerpo = `<p class="dia-vacio" style="text-align:left">Confirmaciones y autorizaciones de cada evento próximo${gr ? ' de tu grupo' : ''}.</p>
      ${evs.map(a => {
        const s = S.seguimiento(a, gr);
        return `<button class="seg-fila" data-acc="evento-det" data-id="${a.id}">
          <div class="seg-top">${icoAviso(a)}<div><b>${esc(a.titulo)}</b><span class="aviso-meta">${esc(cap(fDiaCorto(a.evento.dia)))} · ${esc(enCuanto(a.evento.dia))} · ${esc(textoAlcance(a.alcance))}</span></div></div>
          <div class="stats" style="--n:3"><div class="stat"><span>${a.accion === 'autorizar' ? 'Autorizan' : 'Asisten'}</span><b style="color:var(--T-osc)">${s.si}</b></div>
          <div class="stat"><span>${a.accion === 'autorizar' ? 'No autorizan' : 'No asisten'}</span><b>${s.no}</b></div>
          <div class="stat"><span>Sin responder</span><b style="color:var(--P-osc)">${s.total - s.respondieron}</b></div></div></button>`;
      }).join('') || '<p class="dia-vacio">No hay eventos próximos que pidan confirmar.</p>'}`;
  }
  montar(`
    <header class="cab"><div><p class="etiqueta">${gr ? 'TU GRUPO · ' + esc(grupoPorId(gr[0]).nombre.toUpperCase()) : 'TODO EL COLEGIO'}</p><h1>Seguimiento</h1></div></header>
    <div class="seg"><button class="${vista.seg === 'avisos' ? 'sel' : ''}" data-acc="seg-filtro" data-id="avisos">Lectura de avisos</button><button class="${vista.seg === 'eventos' ? 'sel' : ''}" data-acc="seg-filtro" data-id="eventos">Eventos</button></div>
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
    else if (a.accion && r.resp) chip = `<span class="rk-estado ${r.resp === 'si' ? 'bien' : ''}">${RESP_TXT[a.accion][r.resp]}</span>`;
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
    <div class="stats" style="--n:3"><div class="stat"><span>${a.accion === 'autorizar' ? 'Autorizan' : 'Asisten'}</span><b style="color:var(--T-osc)">${s.si}</b></div><div class="stat"><span>No</span><b>${s.no}</b></div><div class="stat"><span>Sin resp.</span><b style="color:var(--P-osc)">${s.total - s.respondieron}</b></div></div>
    <p class="seccion">Por grupo</p>${filas.join('')}
    <button class="boton boton-secundario" data-acc="seguimiento-aviso" data-id="${a.id}">${ICONO.grupo} Ver familias</button>
  </div>`);
}

// ---------- Administración: pagos y recibos ----------
function pantallaPagos() {
  const meses = mesesCuota();
  vista.mesPago = vista.mesPago || meses[meses.length - 1].id;
  vista.pagoFiltro = vista.pagoFiltro || 'pendiente';
  const del = S.pagosDelMes(vista.mesPago);
  const pag = del.filter(p => p.estado === 'pagado');
  const pend = del.filter(p => p.estado !== 'pagado');
  const montoPend = pend.reduce((s, p) => s + p.monto, 0);
  const total = del.reduce((s, p) => s + p.monto, 0);
  const cobrado = total - montoPend;
  const m = meses.find(x => x.id === vista.mesPago);
  const vencida = new Date() > m.vence;
  const lista = vista.pagoFiltro === 'pendiente' ? pend : vista.pagoFiltro === 'pagado' ? pag : del;
  const rec = S.estado().recordatorios['pago-' + vista.mesPago];
  montar(`
    <header class="cab"><div><p class="etiqueta">ADMINISTRACIÓN</p><h1>Cuotas</h1><p class="cab-sub">Vence el ${m.vence.getDate()} de ${esc(fMesCorto(m.id))}${vencida ? ' · vencida' : ''}</p></div></header>
    <div class="seg-scroll">${meses.map(x => `<button class="pildora ${x.id === vista.mesPago ? 'sel' : ''}" data-acc="mes-pago" data-id="${x.id}">${esc(cap(fMesCorto(x.id)))}</button>`).join('')}</div>
    <div class="desplaza">
      <div class="of-meta" style="cursor:default"><div class="of-fila-et"><span class="rk-etiqueta">COBRADO</span><b>${pesos(cobrado)} de ${pesos(total)}</b></div>
        <span class="of-barra-meta"><i style="width:${pct(cobrado / (total || 1))}"></i></span><small>${pag.length} de ${del.length} familias pagaron</small></div>
      <div class="stats" style="--n:2"><div class="stat"><span>Pendientes</span><b style="color:#C2333B">${pend.length}</b></div><div class="stat"><span>Por cobrar</span><b>${pesos(montoPend)}</b></div></div>
      ${pend.length ? `<button class="boton boton-secundario" data-acc="recordar-pago">${ICONO.campana} Recordar a ${pend.length} familias</button>` : ''}
      ${rec ? `<p class="det-firma" style="border:0;padding:0;margin-top:-4px">Último recordatorio: ${esc(hace(rec.el))}.</p>` : ''}
      <div class="seg"><button class="${vista.pagoFiltro === 'pendiente' ? 'sel' : ''}" data-acc="pago-filtro" data-id="pendiente">Pendientes</button><button class="${vista.pagoFiltro === 'pagado' ? 'sel' : ''}" data-acc="pago-filtro" data-id="pagado">Pagadas</button><button class="${vista.pagoFiltro === 'todos' ? 'sel' : ''}" data-acc="pago-filtro" data-id="todos">Todas</button></div>
      ${lista.map(filaPago).join('') || '<p class="dia-vacio">Nada para mostrar.</p>'}
    </div>`);
}
function filaPago(p) {
  const f = S.familia(p.familia);
  const al = f.alumnos.map(a => `${a.nombre} (${grupoPorId(a.grupo).nombre})`).join(', ');
  const chip = p.estado === 'pagado' ? `<span class="rk-estado bien">Recibo ${p.recibo}</span>` : `<span class="rk-estado pend">Pendiente</span>`;
  return `<button class="pago-fila" data-acc="${p.estado === 'pagado' ? 'ver-recibo' : 'registrar'}" data-id="${p.id}">
    ${avIni(f.nombre, 38, 'redondo')}<div><b>${esc(f.nombre)}</b><small>${esc(al)}</small></div>
    <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex:none"><span class="monto">${pesos(p.monto)}</span>${chip}</div></button>`;
}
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
    <div class="botones"><button class="boton boton-secundario" data-acc="compartir-recibo">${ICONO.enviar} Enviar a la familia</button>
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
  const rolTxt = { docente: 'Docente de aula', direccion: 'Dirección', admin: 'Administración', familia: 'Familia' }[U.rol];
  let extra = '';
  if (U.rol === 'familia') {
    const f = S.familia(U.familia);
    const pagos = S.pagosDe(f.id);
    const actual = pagos[0];
    extra = `
      <p class="seccion">Hijos</p>
      <div class="hijos">${f.alumnos.map(a => { const g = grupoPorId(a.grupo); return `<div class="hijo">${avIni(`${a.nombre} ${apellido(f)}`, 42)}<div><b>${esc(a.nombre)}</b><small>${esc(g.nombre)} · ${esc(nivelPorId(g.nivel).nombre)} · ${esc(g.docente)}</small></div></div>`; }).join('')}</div>
      <p class="seccion">Cuotas y recibos</p>
      ${actual && actual.estado !== 'pagado' ? `<div class="of-meta" style="cursor:default"><div class="of-fila-et"><span class="rk-etiqueta" style="color:var(--P-osc)">CUOTA DE ${esc(fMesCorto(actual.mes).toUpperCase())}</span><b>${pesos(actual.monto)}</b></div><small>Pendiente. Pagás como siempre; Administración registra el pago y te llega el recibo acá.</small></div>` : ''}
      ${pagos.filter(p => p.estado === 'pagado').map(p => `<button class="pago-fila" data-acc="ver-recibo-fam" data-id="${p.id}">${fichaTipo('aviso', 38)}<div><b>${esc(cap(fMesCorto(p.mes)))}</b><small>Recibo N.º ${String(p.recibo).padStart(6, '0')} · ${esc(p.medio)}</small></div><span class="monto">${pesos(p.monto)}</span></button>`).join('')}
      <div class="centro-chico"><button class="ver-todos" data-acc="consultar" data-destino="administracion">${icoChico(ICONO.mensaje)}Consultar a Administración</button></div>
      <p class="seccion">Documentos</p>
      ${documentosFamilia() || '<p class="dia-vacio">Constancias y certificados que pidas llegan acá, en PDF.</p>'}
      <div class="centro-chico"><button class="ver-todos" data-acc="doc-pedir">${icoChico(ICONO.documento)}Pedir un documento</button></div>
`;
  } else if (U.rol === 'docente' || U.rol === 'direccion') {
    const gs = U.grupos.map(grupoPorId);
    extra = `<p class="seccion">${U.rol === 'docente' ? 'Tu grupo' : 'Grupos a cargo'} <b>${gs.length}</b></p>
      <div class="hijos">${(U.rol === 'docente' ? gs : gs.slice(0, 3)).map(g => `<div class="hijo">${avIni(g.nombre, 40)}<div><b>${esc(g.nombre)}</b><small>${esc(nivelPorId(g.nivel).nombre)} · ${S.estado().familias.filter(x => x.alumnos.some(y => y.grupo === g.id)).length} familias</small></div></div>`).join('')}
      ${U.rol !== 'docente' && gs.length > 3 ? `<p class="cab-sub" style="margin:0;font-size:13px">Y ${gs.length - 3} grupos más: ${esc(gs.slice(3).map(g => g.nombre).join(', '))}.</p>` : ''}</div>
      <p class="seccion">Invitación</p>
      <div class="codigo-caja"><span><small>LINK PARA FAMILIAS${U.rol === 'docente' ? ' DE ' + esc(gs[0].nombre.toUpperCase()) : ''}</small>enterado.app/i/${U.rol === 'docente' ? '3a-7K2Q' : 'demo-X9P4'}</span><button data-acc="invitar" aria-label="Copiar link">${ICONO.link}</button></div>`;
  } else {
    const cobrados = S.estado().pagos.filter(p => p.estado === 'pagado').length;
    extra = `<p class="seccion">Resumen</p><div class="stats" style="--n:2"><div class="stat"><span>Familias</span><b>${S.estado().familias.length}</b></div><div class="stat"><span>Recibos</span><b>${cobrados}</b></div></div>`;
  }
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

// ---------- Acciones (delegadas) ----------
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
  'reiniciar-si': () => { S.reiniciar(); cerrarHoja(true); toast('Demo reiniciada'); refrescar(); },
  ajustes: () => abrirAjustes(),
  'ajuste-sonidos': () => { cambiarAjuste('sonidos', !ajuste('sonidos')); sonar('interruptor', ajuste('sonidos')); abrirAjustes(); },
  notificaciones: () => { vibrar('tap'); abrirNotificaciones(); },
  'ajuste-urg': () => { cambiarAjuste('urgSonido', !ajuste('urgSonido')); sonar('interruptor', ajuste('urgSonido')); abrirNotificaciones(); if (U) P.activarPush(U.id); },
  'ajuste-r': d => { cambiarAjuste(d.id, !ajuste(d.id)); sonar('interruptor', ajuste(d.id)); abrirNotificaciones(); if (U) P.activarPush(U.id); },
  'ajuste-avisos': () => {
    const on = ajuste('avisos') && P.permiso() === 'granted';
    if (on) { cambiarAjuste('avisos', false); P.desactivarPush(); sonar('interruptor', false); abrirNotificaciones(); campanaAlDia(); return; }
    if (!P.soportado()) { toast(P.esIOS() && !P.instalada() ? 'En iPhone, agregá Enterado a la pantalla de inicio (Compartir → Agregar a inicio) y abrila desde ahí.' : 'Este navegador no recibe notificaciones.', 4200); return; }
    if (P.permiso() === 'denied') { toast('Las notificaciones están bloqueadas. Activalas en los ajustes del navegador.', 3800); return; }
    cambiarAjuste('avisos', true);
    P.pedirPermiso(U.id).then(p => { if (p === 'granted') { P.activarPush(U.id); sonar('interruptor', true); } else { cambiarAjuste('avisos', false); if (p === 'denied') toast('Las notificaciones están bloqueadas. Activalas en los ajustes del navegador.', 3800); } if (capaActual && capaActual.querySelector('.notif-hoja')) abrirNotificaciones(); campanaAlDia(); });
  },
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
  'doc-enviar': d => enviarDocumentoUI(d.id),
  'doc-pedir': () => abrirPedirDocumento(),
  'dc-op': d => { bd[d.k] = d.v; dibujarPedirDocumento(); },
  'dc-enviar': () => enviarPedidoDocumento(),
  'abrir-adj': d => abrirAdjunto(d.k),
  'adj-quitar': d => { pendAdj[d.k].splice(Number(d.i), 1); redibujarAdj(d.k); },
  'pub-link': () => { borrador.linkAbierto = !borrador.linkAbierto; dibujarPublicar(); const i = capaActual && capaActual.querySelector('[data-campo="linkUrl"]'); if (i) i.focus(); },
  'pub-link-ok': () => agregarLink(),
  tarea: d => abrirTarea(d.id),
  'tarea-filtro': d => { filtroTarea.id = d.id; filtroTarea.f = d.f; abrirTarea(d.id); },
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
  'retiro-nuevo': d => abrirNuevoRetiro(d.grupo),
  'rt-op': d => { br[d.k] = d.v; dibujarNuevoRetiro(); },
  'rt-enviar': () => enviarRetiro(),
  'retiro-visto': (d, el) => {
    S.verRetiro(d.id, U.nombre); vista.recien = d.id; insignias(); sonar('sello'); vibrar('exito'); toast('Listo, quedó hecha. La familia ya lo sabe.');
    if (capaActual && el.closest('.capa')) abrirRetiro(d.id); else refrescar();
  },
  'cc-abrir-respuesta': () => { const c = capaActual && capaActual.querySelector('.cc-respuesta'); if (c) { c.hidden = false; c.style.display = ''; const t = c.querySelector('textarea'); if (t) t.focus(); } const b = capaActual && capaActual.querySelector('.cc-botones'); if (b) b.style.display = 'none'; },
  cerrar: () => cerrarHoja(),
  dia: d => { sonar('tap'); vibrar('tap'); vista.diaAbierto = d.id; pantallaDia(); },
  'dia-volver': () => { vista.diaAbierto = null; pantallaInicio(); },
  'ver-mes': () => { sonar('pagina'); vibrar('tap'); vista.verMes = true; vista.mesOff = 0; vista.calEntra = false; pantallaInicio(); },
  'mes-volver': () => { vista.verMes = false; pantallaInicio(); },
  'ir-pagos': () => { sonar('pestana'); irA('pagos'); },
  mes: d => { sonar('pagina'); vista.mesOff = Math.max(-MESES_ATRAS, Math.min(MESES_ADELANTE, (vista.mesOff || 0) + Number(d.id))); vista.calEntra = false; pantallaAgenda(); },
  'mes-ir': d => { sonar('pagina'); vista.mesOff = Number(d.id); vista.calEntra = false; pantallaAgenda(); },
  aviso: d => abrirAviso(d.id),
  responder: (d, el) => {
    const a = S.aviso(d.id);
    const r = d.r || null;
    S.responder(a.id, U.familia, r);
    vista.recien = a.id;
    insignias();
    if (r) { sonar('sello'); vibrar('exito'); toast(a.accion === 'enterado' ? 'Listo, quedó como enterado' : `Respondiste: ${RESP_TXT[a.accion][r]}`); }
    if (capaActual && el.closest('.capa')) abrirAviso(a.id); else refrescar();
  },
  'ir-bandeja': () => { sonar('pestana'); irA('pendientes'); },
  'ofi-ir': d => { vista.ofi = d.id; refrescar(); },
  'ofi-volver': () => { vista.ofi = null; refrescar(); },
  'ver-lejos': () => { vista.verLejos = true; sonar('pagina'); refrescar(); },
  'aula-filtro': d => { vista.aula = d.id; refrescar(); },
  'com-filtro': d => { vista.com = d.id; refrescar(); },
  'seg-filtro': d => { vista.seg = d.id; refrescar(); },
  'seguimiento-aviso': d => abrirSeguimientoAviso(d.id),
  'aula-grupo': d => { vista.grupoAula = d.id; sonar('pestana'); refrescar(); },
  'aula-ver': () => { vista.aulaLista = true; vista.busca && delete vista.busca.aula; sonar('pestana'); refrescar(); },
  'aula-volver': () => { vista.aulaLista = false; refrescar(); },
  'busca-f': d => { const e = estadoBusca(d.k); if (d.id === 'sinleer') e.sinLeer = !e.sinLeer; else e.tipo = e.tipo === d.id ? null : d.id; sonar('interruptor'); refrescar(); },
  avance: d => abrirAvance(d.t, d.id),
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
  'nv-panel': d => {
    const b = borrador;
    if (d.v === 'vinculo') { if (!linkPendiente()) return; b.eligiendoTarea = 'vinculo'; b.busca = ''; dibujarPublicar(); return; }
    if (d.v === 'existente') { if (!linkPendiente()) return; b.eligiendoTarea = 'tramite'; b.busca = ''; dibujarPublicar(); return; }
    if (d.v === 'tarea' && b.tareaExistente) return; // la tarea adjunta ya se ve abajo; la X la saca
    if (b.panel === 'adj' && !linkPendiente()) return;
    if (b.panel === 'tarea') soltarTareaVacia(b);
    b.panel = b.panel === d.v ? null : d.v;
    if (b.panel === 'fecha') b.esEvento = true;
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
  'nv-quitar': d => { const b = borrador; if (d.v === 'fecha') b.esEvento = false; if (d.v === 'tarea') { b.tareaOn = false; b.tareaTitulo = ''; b.tareaTexto = ''; b.tareaExistente = null; } b.panel = null; dibujarPublicar(); },
  'nv-destacado': () => { const b = borrador; b.destacado = !b.destacado; dibujarPublicar(); if (b.destacado) toast('Destacado: aparece arriba en el Inicio de quien lo recibe hasta que responda.', 3600); },
  'nv-urgente': () => { const b = borrador; b.prioridad = b.prioridad === 'urgente' ? 'info' : 'urgente'; dibujarPublicar(); if (b.prioridad === 'urgente') toast('Urgente: suena aunque tengan los avisos en silencio. Usalo solo para lo que no puede esperar.', 3600); },
  'nv-para': () => { const b = borrador; if (b.panel === 'adj' && !linkPendiente()) return; if (b.panel === 'tarea') { soltarTareaVacia(b); b.panel = null; } b.eligiendo = true; b.busca = ''; dibujarPublicar(); },
  'nvf-dest': d => {
    const b = borrador, x = d.t === 'docente' ? { tipo: 'docente', grupo: d.g } : { tipo: d.t };
    const i = b.dests.findIndex(y => mismoDest(x, y));
    if (i >= 0) b.dests.splice(i, 1); else b.dests.push(x);
    dibujarPublicar();
  },
  'nv-listo': () => { if (U.rol === 'familia' && !borrador.dests.length) { toast('Elegí a quién se lo mandás'); return; } borrador.eligiendo = false; dibujarPublicar(); const m = capaActual && capaActual.querySelector('.modal'); if (m) m.scrollTop = 0; },
  'nv-todo': () => { const b = borrador; b.familias = []; b.equipo = []; b.alc = U.rol === 'docente' ? { tipo: 'grupo', id: b.alc.id } : { tipo: 'todos' }; dibujarPublicar(); },
  'nv-alc': d => { const b = borrador; b.familias = []; b.equipo = []; b.alc = { tipo: d.t, id: d.v }; dibujarPublicar(); },
  'nv-eq': d => { const b = borrador; b.familias = []; b.equipo = b.equipo.includes(d.id) ? b.equipo.filter(x => x !== d.id) : [...b.equipo, d.id]; dibujarPublicar(); },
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
  'nv-fam': d => { const b = borrador, f = b.familias; b.equipo = []; if (U.rol !== 'docente') b.alc = { tipo: 'todos' }; b.familias = f.includes(d.id) ? f.filter(x => x !== d.id) : [...f, d.id]; dibujarPublicar(); },
  pub: d => { const v = d.v; if (d.k === 'tipo' && borrador.tipo !== v) borrador.panel = null; borrador[d.k] = d.k === 'esEvento' || d.k === 'tareaOn' ? v === 'true' : (v === '' ? null : v); if (d.k === 'alcTipo') borrador.alcId = v === 'nivel' ? 'pri' : v === 'grupo' ? GRUPOS[0].id : null; dibujarPublicar(); },
  'pub-enviar': () => enviarPublicacion(),
  invitar: () => { try { navigator.clipboard && navigator.clipboard.writeText('https://enterado.app/i/demo'); } catch (e) { /* sin portapapeles */ } toast('Link de invitación copiado (es de prueba)'); },
  'mes-pago': d => { vista.mesPago = d.id; refrescar(); },
  'pago-filtro': d => { vista.pagoFiltro = d.id; refrescar(); },
  registrar: d => abrirRegistrar(d.id),
  medio: d => { vista.medio = d.v; abrirRegistrar(d.id); },
  'confirmar-pago': d => { sonar('sello'); vibrar('exito'); S.registrarPago(d.id, vista.medio || 'Transferencia'); refrescar(); abrirRecibo(d.id, true); toast('Pago registrado y recibo emitido'); },
  'ver-recibo': d => abrirRecibo(d.id),
  'ver-recibo-fam': d => { const p = S.estado().pagos.find(x => x.id === d.id); abrirHoja(`<div class="hoja-centro">${htmlRecibo(p)}<div class="botones"><button class="boton boton-fantasma" data-acc="cerrar">Cerrar</button></div></div>`); },
  'compartir-recibo': () => { cerrarHoja(); toast('Recibo enviado al Legajo de la familia'); },
  'recordar-pago': () => { const n = S.pagosDelMes(vista.mesPago).filter(p => p.estado !== 'pagado').length; S.recordarPago(vista.mesPago, n); toast(`Recordatorio de pago enviado a ${n} familias`); refrescar(); },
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
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') traer(); });
setInterval(() => { if (document.visibilityState === 'visible') traer(); }, 20000);
window.addEventListener('enterado:turno-ocupado', () => toast('Ese horario lo acaba de tomar otra familia. Elegí otro.', 3600));
// Al tocar una notificación se abre lo que avisa: aviso, tarea, mensaje o retiro
function abrirDesdeUrl(url) {
  try {
    const q = new URL(url, location.href).searchParams;
    if (!U) return;
    const a = q.get('aviso'), t = q.get('tarea'), m = q.get('mensaje'), r = q.get('retiro');
    if (a && S.aviso(a)) abrirAviso(a);
    else if (t && S.tarea(t)) abrirTarea(t);
    else if (m && S.consulta(m)) abrirConsulta(m);
    else if (r && S.retiro(r)) abrirRetiro(r);
  } catch (e) { /* nada */ }
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', ev => {
    const m = ev.data || {};
    if (m.tipo === 'datos') traer();
    if (m.tipo === 'abrir') traer().then(() => abrirDesdeUrl(m.url));
  });
}
P.registrar();
await S.cargar();
iniciarSesion();
if (/[?&](aviso|tarea|mensaje|retiro)=/.test(location.search)) { abrirDesdeUrl(location.href); history.replaceState(null, '', '/'); }

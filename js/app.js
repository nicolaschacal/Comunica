// Enterado: MVP de comunicación institucional (datos de prueba en la base de Neon, compartidos por los 4 perfiles).
// Navegación: barra inferior de 4 pestañas, hojas que suben, toasts arriba.
import { ICONO } from './iconos.js';
import { INSTITUCION, NIVELES, GRUPOS, USUARIOS, grupoPorId, nivelPorId, textoAlcance, gruposDeAlcance, isoDia, mesesCuota, constancia } from './datos.js';
import * as S from './estado.js';
import { iniciarSonido, sonar } from './sonido.js';
import { vibrar } from './haptica.js';
import { ajuste, cambiarAjuste } from './ajustes.js';
import * as P from './push.js';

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
const ACCION_TXT = { confirmar: 'Confirmar asistencia', autorizar: 'Autorizar', enterado: 'Marcar enterado' };
const RESP_TXT = {
  confirmar: { si: 'Asisto', no: 'No asisto' },
  autorizar: { si: 'Autorizo', no: 'No autorizo' },
  enterado: { si: 'Enterado', no: 'No' }
};

function icoAviso(a, t = 40) {
  if (a.prioridad === 'urgente') return ficha('P', t, ICONO.alerta);
  if (a.evento) return ficha('T', t, ICONO.calendario);
  return ficha('R', t, ICONO.megafono);
}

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
function montar(html, { conNav = true, clase = '' } = {}) {
  const vieja = raiz.querySelector('.pantalla:not(.saliendo)');
  const p = document.createElement('main');
  p.className = `pantalla ${conNav ? 'con-nav' : ''} ${clase} entra`;
  p.innerHTML = html;
  if (vieja) { vieja.classList.add('saliendo'); setTimeout(() => vieja.remove(), 260); }
  raiz.insertBefore(p, nav && nav.parentNode === raiz ? nav : null);
  return p;
}

// Pestañas por rol
const PESTANAS = {
  familia: [
    { id: 'agenda', txt: 'Agenda', ico: 'calendario', ir: pantallaAgenda },
    { id: 'aula', txt: 'Aula', ico: 'aula', ir: pantallaAulaFamilia },
    { id: 'pendientes', txt: 'Bandeja', ico: 'pendientes', ir: pantallaPendientes },
    { id: 'legajo', txt: 'Legajo', ico: 'perfil', ir: pantallaLegajo }
  ],
  docente: [
    { id: 'aula', txt: 'Mi aula', ico: 'aula', ir: pantallaAulaDocente },
    { id: 'agenda', txt: 'Agenda', ico: 'calendario', ir: pantallaAgenda },
    { id: 'pendientes', txt: 'Bandeja', ico: 'pendientes', ir: pantallaPendientes },
    { id: 'legajo', txt: 'Legajo', ico: 'perfil', ir: pantallaLegajo }
  ],
  direccion: [
    { id: 'agenda', txt: 'Agenda', ico: 'calendario', ir: pantallaAgenda },
    { id: 'comunicacion', txt: 'Comunicar', ico: 'megafono', ir: pantallaComunicacion },
    { id: 'pendientes', txt: 'Bandeja', ico: 'pendientes', ir: pantallaPendientes },
    { id: 'seguimiento', txt: 'Seguimiento', ico: 'seguimiento', ir: pantallaSeguimiento },
    { id: 'legajo', txt: 'Legajo', ico: 'perfil', ir: pantallaLegajo }
  ],
  admin: [
    { id: 'pagos', txt: 'Pagos', ico: 'pagos', ir: pantallaPagos },
    { id: 'recibos', txt: 'Recibos', ico: 'recibo', ir: pantallaRecibos },
    { id: 'pendientes', txt: 'Bandeja', ico: 'pendientes', ir: pantallaPendientes },
    { id: 'agenda', txt: 'Agenda', ico: 'calendario', ir: pantallaAgenda },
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
    if (b.dataset.tab === 'agenda' && vista.diaAbierto) { vista.diaAbierto = null; if (tab === 'agenda') { pantallaAgenda(); return; } }
    sonar('pestana'); vibrar('tap');
    if (b.dataset.tab === tab) { const i = b.querySelector('.nav-ico'); i.classList.remove('rebota'); void i.offsetWidth; i.classList.add('rebota'); return; }
    irA(b.dataset.tab);
  });
  raiz.appendChild(nav);
}
function irA(id) {
  const p = PESTANAS[U.rol].find(x => x.id === id) || PESTANAS[U.rol][0];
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
          ${fila('P', ICONO.alerta, 'Urgentes', 'Suenan aunque el teléfono esté en silencio', '', 220)}
          ${fila('R', ICONO.megafono, 'Informativos', 'Llegan sin sonido y quedan en tu Bandeja', '', 300)}</div>`,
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
    { txt: 'En Mi aula publicás avisos solo para tu grupo. Elegís qué tipo de aviso es.', vis: `<div class="onb-centro">
        <div class="fila-fichas grande">${[['R', ICONO.megafono, 'Aviso'], ['T', ICONO.calendario, 'Evento'], ['P', ICONO.alerta, 'Urgente']].map(([t, i, n], k) => `<span class="pop con-nombre" style="--del:${160 + k * 90}ms">${ficha(t, 72, i)}<b>${n}</b></span>`).join('')}</div>
        <div class="tarjeta-gris sube" style="--del:460ms"><p>Si pide respuesta, las familias confirman o autorizan con un toque.</p></div></div>` },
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
          <div><b>${esc({ docente: 'Docente de aula', direccion: 'Dirección', admin: 'Administración', familia: 'Familia' }[u.rol])}</b>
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
    : U.rol === 'docente' ? `${grupoPorId(U.grupos[0]).nombre} · ${INSTITUCION.nombre}` : INSTITUCION.nombre;
  const total = MESES_ATRAS + MESES_ADELANTE + 1;
  montar(`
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
    <div class="dia-barra"><button class="boton-icono" data-acc="dia-volver" aria-label="Volver al calendario">${ICONO.atras}</button><span>AGENDA</span></div>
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
const filasPendientes = k => pendAdj[k].map((x, i) => `<div class="rk-fila">${ficha(FICHA_ADJ[x.tipo], 40, icoAdj(x.tipo))}<span class="rk-txt"><b>${esc(x.nombre)}</b><small>${x.tipo === 'link' ? esc(x.url) : pesoTxt(x.url)}</small></span><button class="mini-boton sec" data-acc="adj-quitar" data-k="${k}" data-i="${i}">Quitar</button></div>`).join('');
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
  if (z) z.innerHTML = zonaAdj(k);
}
document.addEventListener('change', async ev => {
  const k = ev.target.dataset && ev.target.dataset.adj;
  if (!k || !pendAdj[k] || !ev.target.files || !ev.target.files[0]) return;
  const f = ev.target.files[0]; ev.target.value = '';
  if (pendAdj[k].length >= TOPE_ADJ[k]) { toast(`Hasta ${TOPE_ADJ[k]} adjuntos`); return; }
  try { pendAdj[k].push(await leerArchivo(f)); sonar('fija'); } catch (e) { toast(e.message || 'No se pudo leer el archivo'); return; }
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
    datos.push(`<div class="det-dato"><i>${ICONO.calendario}</i>${esc(cap(fDiaLargo(ev.dia)))} · ${esc(enCuanto(ev.dia))}</div>`);
    datos.push(`<div class="det-dato"><i>${ICONO.reloj}</i>${ev.hora ? esc(ev.hora + (ev.fin ? ' a ' + ev.fin : '')) : 'Todo el día'}</div>`);
    if (ev.lugar) datos.push(`<div class="det-dato"><i>${ICONO.lugar}</i>${esc(ev.lugar)}</div>`);
  }
  datos.push(`<div class="det-dato"><i>${ICONO.grupo}</i>Para: ${esc(textoAlcance(a.alcance))}</div>`);

  let accion = '';
  if (U.rol === 'familia' && a.accion) {
    const r = respuestaFamilia(a);
    if (r) {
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
  const tag = [a.prioridad === 'urgente' ? 'URGENTE' : a.evento ? 'EVENTO' : 'AVISO', a.accion ? ACCION_TXT[a.accion].toUpperCase() : ''].filter(Boolean).join(' · ');
  abrirHoja(`<div class="det" data-hoja-aviso="${a.id}">
    <div class="det-tag">${icoAviso(a, 44)}<span class="rk-etiqueta">${esc(tag)}</span></div>
    <h2>${esc(a.titulo)}</h2>
    <p class="det-texto">${esc(a.texto)}</p>
    ${htmlAdjuntos(a.adjuntos)}
    <div class="det-filas">${datos.join('')}</div>
    ${accion}${seg}${tareas}${linkConsultar(a)}
    <p class="det-firma">${esc(autorNombre(a))} · ${esc(fHora(a.fecha))} · No se puede borrar</p>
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
    lista = todos.filter(a => a.alcance.tipo !== 'grupo');
    cabeza = `<div class="of-tarjeta"><div class="of-cab"><span>DIRECCIÓN</span><b>${esc(INSTITUCION.nombre)}</b></div><p class="cab-sub" style="margin:0">Avisos para todo el colegio o para un nivel.</p></div>`;
  } else {
    const g = grupoPorId(vista.aula);
    const al = f.alumnos.find(x => x.grupo === g.id);
    const n = S.estado().familias.filter(x => x.alumnos.some(y => y.grupo === g.id)).length;
    lista = todos.filter(a => a.alcance.tipo === 'grupo' && a.alcance.id === g.id);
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
      ${bloqueConsultasFamilia(vista.aula)}
      ${vista.aula === 'colegio' ? '' : `<div class="centro-chico"><button class="ver-todos" data-acc="retiro-nuevo" data-grupo="${vista.aula}">${icoChico(ICONO.puerta)}Avisar quién retira a ${esc(f.alumnos.find(x => x.grupo === vista.aula).nombre)}</button></div>`}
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
      if (a.evento && (a.evento.dia < hoyIso() || (a.accion !== 'confirmar' && a.accion !== 'autorizar'))) return;
      items.push(itemAviso(a));
    });
  }
  S.consultasPara(U).forEach(c => items.push(itemConsulta(c)));
  S.tareasPara(U).forEach(t => items.push(itemTarea(t)));
  S.retirosPara(U).forEach(r => items.push(itemRetiro(r)));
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
const RESP_CORTA = { autorizar: 'Autorizo', confirmar: 'Asisto', enterado: 'Enterado' };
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
      <button class="mini-boton" data-acc="responder" data-id="${a.id}" data-r="si">${esc(RESP_CORTA[a.accion])}</button></div>`;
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
  return { t: S.movida(c), punto: e.punto, urg: false, lejos: false, html: filaBandeja('consulta', c.id, ficha('R', 40, ICONO.mensaje), c.asunto, sub, e.et, e.punto, e.hecha) };
}
function filaBandeja(acc, id, ico, titulo, sub, et, punto, hecha, clase = '') {
  return `<button class="rk-fila ${hecha ? 'hecha' : ''} ${vista.recien === id ? 'late-fila' : ''}" data-acc="${acc}" data-id="${id}">${ico}<span class="rk-txt"><b>${esc(titulo)}</b><small>${esc(sub)}</small></span>${punto && !clase ? '<i class="rk-punto" aria-label="Sin leer"></i>' : ''}<span class="rk-estado ${clase || (hecha ? 'bien' : punto ? 'pend' : '')}">${hecha ? ICONO.check : ''}${esc(et)}</span></button>`;
}
function pantallaPendientes() {
  const items = itemsBandeja();
  const n = items.filter(x => x.punto).length;
  const sub = n ? `${n} por hacer o sin leer · lo urgente y lo último arriba` : 'Lo último arriba';
  const escribir = U.rol === 'familia' ? '' : `<div class="centro-chico" style="gap:20px;flex-wrap:wrap"><button class="ver-todos" data-acc="escribir-familia">${icoChico(ICONO.mensaje)}Escribir a una familia</button><button class="ver-todos" data-acc="tarea-nueva">${icoChico(ICONO.tarea)}Asignar una tarea</button></div>`;
  // Los eventos para más adelante se juntan en una sola fila que se despliega
  const lejos = items.filter(x => x.lejos);
  let filas = items;
  if (lejos.length > 1 && !vista.verLejos) {
    const k = items.indexOf(lejos[0]);
    filas = items.filter(x => !x.lejos);
    filas.splice(k, 0, { html: `<button class="rk-fila" data-acc="ver-lejos">${ficha('T', 40, ICONO.calendario)}<span class="rk-txt"><b>${lejos.length} eventos más adelante</b><small>Para responder con tiempo</small></span><i class="rk-punto" aria-hidden="true"></i><span class="rk-chev">${ICONO.chevron}</span></button>` });
  }
  const dias = S.rachaHoy(U.id);
  const alDia = n ? '' : `<div class="todo-listo"><span class="sello-ok">${ICONO.check}</span><b>Estás al día</b><p>${dias > 1 ? `Van ${dias} días seguidos sin nada pendiente.` : 'No queda nada por responder ni por leer.'}</p></div>`;
  vista.celebra = false;
  montar(`
    <header class="cab"><div><p class="etiqueta">TODO EN UN LUGAR</p><h1>Bandeja</h1><p class="cab-sub">${sub}</p></div></header>
    <div class="desplaza">
      ${alDia}
      ${filas.length ? (alDia ? '<p class="seccion">Lo último</p>' : '') + filas.map(x => x.html).join('') : alDia ? '' : '<p class="dia-vacio">Todavía no hay nada acá.</p>'}
      ${escribir}
      <div style="height:20px"></div>
    </div>`);
  vista.recien = null;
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
function estadoC(c) {
  const lado = ladoU(), u = S.ultimo(c), nuevo = S.sinVer(c, lado);
  if (S.resuelta(c)) return nuevo ? { et: 'Respondida', punto: true } : { et: 'Resuelta', hecha: true };
  if (lado === 'familia') {
    const debeResponder = c.de === 'personal' && !S.hilo(c).some(x => x.de === 'familia');
    if (debeResponder) return { et: 'Nuevo', punto: true };
    if (u.de === 'personal') return nuevo ? { et: 'Respondida', punto: true } : { et: 'Respondida' };
    return { et: 'Esperando respuesta' };
  }
  if (u.de === 'familia') return { et: u.enterado ? 'Enterado' : 'Por responder', punto: true };
  return { et: 'Esperando a la familia' };
}
function motivoConsulta(c) {
  const lado = ladoU(), u = S.ultimo(c), h = S.hilo(c);
  if (S.resuelta(c) && !S.sinVer(c, lado)) return `Con ${otroLado(c)} · resuelta ${hace(c.cerrada.el)}`;
  if (u.de !== lado) {
    if (u.enterado) return `${otroLado(c)} marcó enterado · ${hace(u.el)}`;
    if (h.length === 1) return `${c.de === 'familia' ? 'Consulta' : 'Mensaje'} de ${otroLado(c)} · ${hace(u.el)}`;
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
  return `<button class="rk-fila" data-acc="consulta" data-id="${c.id}">${ficha('R', 40, ICONO.mensaje)}<span class="rk-txt"><b>${esc(c.asunto)}</b><small>${esc(motivoConsulta(c))}</small></span>${estadoConsulta(c)}</button>`;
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

// Hoja de una consulta: el asunto una vez arriba y debajo el ida y vuelta, en orden, cada mensaje con
// quién lo escribió y cuándo. Al pie, lo que corresponde hacer. Queda abierta hasta que el equipo la marca resuelta.
function mensajeHilo(nombre, cuando, texto, mio, adjunto = null) {
  return `<div class="maia-fila" style="align-items:flex-start${mio ? ';flex-direction:row-reverse' : ''}">${avIni(nombre, 36, 'redondo')}
    <div class="of-tarjeta cc-msj" style="flex:1;min-width:0"><small>${esc(mio ? 'Vos' : nombre)} · ${esc(fHora(cuando))}</small>${texto ? `<p>${esc(texto)}</p>` : ''}${adjunto ? filaAdjunto(adjunto, true) : ''}</div></div>`;
}
function abrirConsulta(id) {
  const c = S.consulta(id);
  if (!c) return;
  const lado = ladoU();
  pendAdj.cc = [];
  if (S.marcarVisto(c.id, lado)) insignias();
  const a = c.avisoId ? S.aviso(c.avisoId) : null;
  const fam = nombreFamilia(c), per = nombrePersonal(c);
  const nombre = x => (x.de === 'familia' ? fam : per);
  const hilo = S.hilo(c).map(x => x.enterado
    ? `<p class="cab-sub" style="margin:0;text-align:center;font-size:13px">${esc(x.de === lado ? 'Marcaste enterado' : `${nombre(x).split(' · ')[0]} marcó enterado`)} · ${esc(fHora(x.el))}</p>`
    : mensajeHilo(nombre(x), x.el, x.texto, x.de === lado, x.adjunto));
  const u = S.ultimo(c);
  const nota = t => `<p class="cab-sub" style="margin:0;text-align:center;font-size:13px">${esc(t)}</p>`;
  let pie = '';
  if (S.resuelta(c)) {
    pie = `<div class="respuesta-hecha">${ICONO.check}<span>${lado === 'personal' ? 'Consulta resuelta' : `${esc(per)} la marcó resuelta`} · ${esc(fHora(c.cerrada.el))}</span></div>`;
  } else if (lado === 'familia') {
    const primera = c.de === 'personal' && !S.hilo(c).some(x => x.de === 'familia');
    if (primera) {
      pie = `<div class="cc-respuesta form" style="display:none">${campoRespuesta(c)}</div>
        <div class="dos-botones cc-botones"><button class="boton boton-secundario" data-acc="cc-abrir-respuesta">Responder</button>
        <button class="boton boton-primario" data-acc="cc-enterado" data-id="${c.id}">${ICONO.check} Enterado</button></div>`;
    } else if (u.de === 'personal' || u.enterado) {
      pie = `<div class="cc-respuesta form">${campoRespuesta(c)}</div>${nota(`${per} la da por resuelta cuando corresponda.`)}`;
    } else {
      pie = `${nota(`Le llegó a ${per}. Te avisamos cuando responda.`)}<div class="cc-respuesta form">${campoRespuesta(c, false, true)}</div>`;
    }
  } else if (c.tema === 'documento' && c.doc && !c.docLibre && U.rol === 'admin') {
    // Pedido de documento: Administración lo genera y lo manda en un toque
    const al = c.alumno || (S.familia(c.familia).alumnos.find(x => x.grupo === c.grupo) || {}).nombre || '';
    pie = `${nota(`Se arma ${c.doc.toLowerCase()} de ${al} con los datos del colegio y le llega en PDF.`)}
      <div class="cc-respuesta form" style="display:none">${campoRespuesta(c, true)}</div>
      <div class="dos-botones cc-botones"><button class="boton boton-secundario" data-acc="cc-abrir-respuesta">Escribir</button>
      <button class="boton boton-primario" data-acc="doc-enviar" data-id="${c.id}">${ICONO.documento} Enviar PDF</button></div>`;
  } else if (u.de === 'familia' && !u.enterado) {
    pie = `<div class="cc-respuesta form">${campoRespuesta(c, true)}</div>`;
  } else {
    pie = `${u.de === 'personal' ? nota('Esperando a la familia.') : ''}
      <div class="cc-respuesta form" style="display:none">${campoRespuesta(c, true)}</div>
      <div class="dos-botones cc-botones"><button class="boton boton-secundario" data-acc="cc-abrir-respuesta">Escribir</button>
      <button class="boton boton-primario" data-acc="cc-cerrar" data-id="${c.id}">${ICONO.check} Marcar resuelta</button></div>`;
  }
  abrirHoja(`<div class="det">
    <div class="det-tag">${ficha('R', 44, ICONO.mensaje)}<span class="rk-etiqueta">${c.de === 'familia' ? 'CONSULTA' : 'MENSAJE'} · ${esc(TEMA_TXT[c.tema].toUpperCase())}</span></div>
    <h2>${esc(c.asunto)}</h2>
    ${a ? `<button class="rk-fila" data-acc="aviso" data-id="${a.id}">${icoAviso(a)}<span class="rk-txt"><b>${esc(a.titulo)}</b><small>El aviso de la consulta</small></span><span class="rk-chev">${ICONO.chevron}</span></button>` : ''}
    <p class="seccion">${esc(fam.split(' · ')[0])} y ${esc(per)}</p>
    <div class="lista">${hilo.join('')}</div>
    ${pie}
    <p class="det-firma">Mientras esté abierta, se puede seguir escribiendo acá. Solo el equipo la marca como resuelta.</p>
  </div>`, { alCerrar: () => refrescar() });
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
  S.cerrarConsulta(id); insignias(); sonar('sello'); vibrar('exito'); toast('Consulta marcada como resuelta');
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
    Object.assign(bc, { avisoId: null, grupo: U.rol === 'docente' ? U.grupos[0] : null, destino, tema: U.rol === 'admin' ? 'pago' : 'clase', asunto: '', texto: '', familia: fams[0].id });
  }
  dibujarNuevaConsulta();
}
// La maestra escribe a las familias de su grupo; Dirección y Administración, a cualquiera
function familiasParaEscribir() {
  const todas = S.estado().familias;
  return U.rol === 'docente' ? todas.filter(x => x.alumnos.some(y => y.grupo === U.grupos[0])) : todas;
}
const alumnosTxt = f => (U.rol === 'docente' ? f.alumnos.filter(x => x.grupo === U.grupos[0]) : f.alumnos).map(x => x.nombre).join(', ');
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
const nombreU = id => { const u = USUARIOS.find(x => x.id === id); if (!u) return ''; return `${u.nombre} · ${u.rol === 'docente' ? grupoPorId(u.grupos[0]).nombre : u.rol === 'direccion' ? 'Dirección' : 'Administración'}`; };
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
  const k = S.claveDe(U), ico = ficha('T', 40, ICONO.tarea);
  if (t.para.includes(k)) {
    const sub = [`De ${quienAsigna(t)}`, venceTxt(t)].filter(Boolean).join(' · ');
    if (t.hechas[k]) return { t: t.hechas[k], punto: false, urg: false, lejos: false, html: filaBandeja('tarea', t.id, ico, t.titulo, sub, 'Hecha', false, true) };
    const html = `<div class="rk-fila ${vista.recien === t.id ? 'late-fila' : ''}"><button class="rk-toca" data-acc="tarea" data-id="${t.id}">${ico}<span class="rk-txt"><b>${esc(t.titulo)}</b><small>${esc(sub)}</small></span></button>
      <button class="mini-boton" data-acc="tarea-hecha" data-id="${t.id}">Hecho</button></div>`;
    return { t: t.creada, punto: true, urg: false, lejos: false, html };
  }
  // La asignó quien mira: cuántos la hicieron
  const n = t.para.length, h = t.para.filter(x => t.hechas[x]).length;
  const ult = Object.values(t.hechas).sort().pop();
  const sub = [`Para ${paraTxt(t)}`, venceTxt(t)].filter(Boolean).join(' · ');
  const et = h === n ? (n === 1 ? 'Hecha' : 'Todas hechas') : n === 1 ? 'Pendiente' : `Faltan ${n - h}`;
  return { t: ult && ult > t.creada ? ult : t.creada, punto: false, urg: false, lejos: false, html: filaBandeja('tarea', t.id, ico, t.titulo, sub, et, false, h === n) };
}
function abrirTarea(id) {
  const t = S.tarea(id);
  if (!t) return;
  const k = S.claveDe(U), mia = t.para.includes(k);
  const a = t.avisoId ? S.aviso(t.avisoId) : null;
  const datos = [`<div class="det-dato"><i>${ICONO.perfil}</i>De ${esc(quienAsigna(t))}</div>`];
  if (t.vence) datos.push(`<div class="det-dato"><i>${ICONO.calendario}</i>Para el ${esc(fDiaLargo(t.vence))} · ${esc(enCuanto(t.vence))}</div>`);
  if (!mia) datos.push(`<div class="det-dato"><i>${ICONO.grupo}</i>Para ${esc(paraTxt(t))}</div>`);
  let cuerpo;
  if (mia) {
    const h = t.hechas[k];
    cuerpo = h ? `<div class="respuesta-hecha">${ICONO.check}<span>La marcaste hecha · ${esc(fHora(h))}</span><button data-acc="tarea-deshacer" data-id="${t.id}">Deshacer</button></div>`
      : `<button class="boton boton-primario" data-acc="tarea-hecha" data-id="${t.id}">${ICONO.check} Marcar hecha</button>`;
  } else {
    const faltan = t.para.filter(x => !t.hechas[x]).length;
    const filas = t.para.map(x => `<li>${avIni(nombreClave(x), 34, 'redondo')}<div><b>${esc(nombreClave(x))}</b><small>${esc(subClave(x, t))}${t.hechas[x] ? ' · ' + esc(hace(t.hechas[x])) : ''}</small></div>${t.hechas[x] ? `<span class="rk-estado bien">${ICONO.check}Hecha</span>` : '<span class="rk-estado pend">Falta</span>'}</li>`).join('');
    cuerpo = `<p class="seccion">${t.para.length === 1 ? 'Quién la hace' : `Hechas <b>${t.para.length - faltan}/${t.para.length}</b>`}</p><ul class="personas">${filas}</ul>
      ${faltan ? `<button class="boton boton-secundario" data-acc="tarea-recordar" data-id="${t.id}">${ICONO.campana} ${t.para.length === 1 ? 'Recordar' : faltan === 1 ? 'Recordar a quien falta' : `Recordar a los ${faltan} que faltan`}</button>` : ''}
      ${t.recordada ? `<p class="det-firma">Último recordatorio: ${esc(hace(t.recordada))}.</p>` : ''}`;
  }
  abrirHoja(`<div class="det" data-hoja-tarea="${t.id}">
    <div class="det-tag">${ficha('T', 44, ICONO.tarea)}<span class="rk-etiqueta">TAREA</span></div>
    <h2>${esc(t.titulo)}</h2>
    ${t.texto ? `<p class="det-texto">${esc(t.texto)}</p>` : ''}
    <div class="det-filas">${datos.join('')}</div>
    ${a ? `<button class="rk-fila" data-acc="aviso" data-id="${a.id}">${icoAviso(a)}<span class="rk-txt"><b>${esc(a.titulo)}</b><small>El aviso de la tarea</small></span><span class="rk-chev">${ICONO.chevron}</span></button>` : ''}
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
  const grupo = U.rol === 'docente' ? U.grupos[0] : a ? gruposDeAlcance(a.alcance)[0] : GRUPOS[0].id;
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
  const ico = ficha('P', 40, ICONO.puerta);
  const titulo = `${r.quien} retira a ${r.alumno}`;
  if (U.rol === 'familia') {
    const sub = `${diaTxt(r.dia)} · ${r.hora} · ${r.visto ? 'Lo vio ' + r.visto.quien.split(' ')[0] : 'Le llegó a ' + grupoPorId(r.grupo).docente.split(' ')[0]}`;
    return { t: r.visto ? r.visto.el : r.creada, punto: false, urg: false, lejos: false, html: filaBandeja('retiro', r.id, ico, titulo, sub, r.visto ? 'Visto' : 'Avisado', false, !!r.visto) };
  }
  const f = S.familia(r.familia);
  const sub = `${diaTxt(r.dia)} · ${r.hora} · ${apellido(f)} · ${grupoPorId(r.grupo).nombre}`;
  if (r.visto) return { t: r.visto.el, punto: false, urg: false, lejos: false, html: filaBandeja('retiro', r.id, ico, titulo, sub, 'Visto', false, true) };
  const html = `<div class="rk-fila ${vista.recien === r.id ? 'late-fila' : ''}"><button class="rk-toca" data-acc="retiro" data-id="${r.id}">${ico}<span class="rk-txt"><b>${esc(titulo)}</b><small>${esc(sub)}</small></span></button>
    <button class="mini-boton" data-acc="retiro-visto" data-id="${r.id}">Visto</button></div>`;
  return { t: r.creada, punto: true, urg: r.dia === hoyIso(), lejos: false, html };
}
function abrirRetiro(id) {
  const r = S.retiro(id);
  if (!r) return;
  const f = S.familia(r.familia), g = grupoPorId(r.grupo);
  let pie;
  if (r.visto) pie = `<div class="respuesta-hecha">${ICONO.check}<span>${U.rol !== 'familia' && r.visto.quien === U.nombre ? 'Lo marcaste visto' : 'Lo vio ' + esc(r.visto.quien)} · ${esc(fHora(r.visto.el))}</span></div>`;
  else if (U.rol === 'familia') pie = `<p class="cab-sub" style="margin:0;text-align:center;font-size:13px">Le llegó a ${esc(g.docente)} y a Dirección. Te avisamos cuando lo vean.</p>`;
  else pie = `<button class="boton boton-primario" data-acc="retiro-visto" data-id="${r.id}">${ICONO.check} Visto</button>`;
  abrirHoja(`<div class="det" data-hoja-retiro="${r.id}">
    <div class="det-tag">${ficha('P', 44, ICONO.puerta)}<span class="rk-etiqueta">RETIRO</span></div>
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
    return `<button class="rk-fila" data-acc="consulta" data-id="${c.id}">${ficha('P', 40, ICONO.documento)}<span class="rk-txt"><b>${esc(c.asunto)}</b><small>Lo pediste ${esc(hace(c.el))} · lo prepara Administración</small></span><span class="rk-estado">Pedido</span></button>`;
  }).join('');
}

// Hoja de ajustes (engranaje del Legajo)
function abrirAjustes() {
  const fila = (acc, ico, txt, on) => `<button class="interruptor-fila" role="switch" aria-checked="${on}" data-acc="${acc}" data-sin-sonido>${ico.replace('<svg', '<svg width="20" height="20"')} ${txt}<span class="interruptor"><i></i></span></button>`;
  const html = `<div class="form ajustes-hoja"><h2 style="margin:0;font-size:22px;font-weight:900">Ajustes</h2>
    ${fila('ajuste-sonidos', ICONO.campana, 'Sonidos', ajuste('sonidos'))}
    ${fila('ajuste-vibracion', ICONO.mano, 'Vibración', ajuste('vibracion'))}
    ${fila('ajuste-avisos', ICONO.megafono, 'Notificaciones', ajuste('avisos') && P.permiso() === 'granted')}
    <button class="boton boton-fantasma" data-acc="cerrar">Listo</button></div>`;
  const abierta = capaActual && capaActual.querySelector('.ajustes-hoja');
  if (abierta) capaActual.querySelector('.modal').innerHTML = '<div class="hoja-asa"></div>' + html;
  else abrirHoja(html);
}

// ---------- Docente: Mi aula (inicio de la maestra): lo que falta, y cada aviso con quién leyó ----------
function pantallaAulaDocente() {
  const g = grupoPorId(U.grupos[0]);
  const fams = S.estado().familias.filter(x => x.alumnos.some(y => y.grupo === g.id));
  const lista = S.avisosPara(U).filter(a => a.alcance.tipo === 'grupo' && a.alcance.id === g.id && !(a.evento && a.evento.dia < isoDiaRel(-7)));
  const deColegio = S.avisosPara(U).filter(a => a.alcance.tipo !== 'grupo').length;
  const segs = lista.map(a => [a, S.seguimiento(a, U.grupos)]);
  const sinLeer = segs.reduce((n, [, x]) => n + (x.total - x.leyeron), 0);
  const sinResp = segs.reduce((n, [a, x]) => n + (a.accion ? x.total - x.respondieron : 0), 0);
  const consultas = itemsBandeja().filter(x => x.punto).length;
  const fila = ([a, x]) => {
    const resp = a.accion ? ` · ${a.accion === 'confirmar' ? 'Confirmaron' : a.accion === 'autorizar' ? 'Autorizaron' : 'Enterados'} ${x.si}/${x.total}` : '';
    const n = x.faltan.length;
    return `<button class="rk-fila" data-acc="seguimiento-aviso" data-id="${a.id}">${icoAviso(a)}<span class="rk-txt"><b>${esc(a.titulo)}</b><small>Leyeron ${x.leyeron}/${x.total}${esc(resp)}</small></span>
      ${n ? `<span class="rk-estado pend">Faltan ${n}</span>` : `<span class="rk-estado bien">${ICONO.check}Al día</span>`}</button>`;
  };
  montar(`
    <header class="cab"><div><p class="etiqueta">TU GRUPO</p><h1>${esc(g.nombre)}</h1><p class="cab-sub">${esc(nivelPorId(g.nivel).nombre)} · ${fams.length} familias</p></div></header>
    <div class="desplaza">
      <div class="pend-resumen">
        <div class="pend-caja c-leer"><span>Sin leer</span><b>${sinLeer}</b></div>
        <div class="pend-caja c-urg"><span>Sin responder</span><b>${sinResp}</b></div>
        <button class="pend-caja" data-acc="ir-bandeja" style="border:0;font:inherit;text-align:left;color:inherit"><span>En bandeja</span><b>${consultas}</b></button>
      </div>
      <p class="seccion">Tus avisos <b>${lista.length}</b></p>
      ${segs.map(fila).join('') || '<p class="dia-vacio">Todavía no publicaste nada.</p>'}
      <p class="cab-sub" style="margin:0 2px;font-size:13px">Tocá un aviso para ver qué familias faltan y recordarles. ${deColegio} avisos de Dirección también llegan a tus familias; están en la Agenda.</p>
      <div class="of-tarjeta">
        <div class="of-cab"><span>FAMILIAS DEL GRUPO</span><b>${fams.length}</b></div>
        <div class="of-caras">${fams.slice(0, 7).map(x => avFamilia(x, g.id)).join('')}<button class="of-vacio" data-acc="invitar" aria-label="Invitar familias">${ICONO.mas}</button></div>
      </div>
      <div style="height:60px"></div>
    </div>
    <button class="boton-publicar" data-acc="publicar">${ICONO.mas} Nuevo aviso</button>`);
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
      <div style="height:60px"></div>
    </div>
    <button class="boton-publicar" data-acc="publicar">${ICONO.mas} Nuevo aviso</button>`);
}

// ---------- Publicar aviso ----------
const borrador = {};
function abrirPublicar() {
  Object.assign(borrador, {
    titulo: '', texto: '', prioridad: 'info', accion: null, esEvento: false, dia: isoDiaRel(2), hora: '09:00', lugar: '',
    alcTipo: U.rol === 'docente' ? 'grupo' : 'todos', alcId: U.rol === 'docente' ? U.grupos[0] : 'pri',
    linkAbierto: false, linkUrl: '', linkNombre: ''
  });
  pendAdj.pub = [];
  dibujarPublicar();
}
function dibujarPublicar() {
  const b = borrador;
  const esDoc = U.rol === 'docente';
  const alcance = esDoc
    ? `<div class="opciones"><span class="opcion sel">${ICONO.aula}${esc(grupoPorId(U.grupos[0]).nombre)}</span></div>`
    : `<div class="opciones">${[['todos', 'Todo el colegio'], ['nivel', 'Un nivel'], ['grupo', 'Un grupo']].map(([id, t]) => `<button class="opcion ${b.alcTipo === id ? 'sel' : ''}" data-acc="pub" data-k="alcTipo" data-v="${id}">${t}</button>`).join('')}</div>
       ${b.alcTipo === 'nivel' ? `<label class="campo"><select data-campo="alcId">${NIVELES.map(n => `<option value="${n.id}" ${b.alcId === n.id ? 'selected' : ''}>${n.nombre}</option>`).join('')}</select></label>` : ''}
       ${b.alcTipo === 'grupo' ? `<label class="campo"><select data-campo="alcId">${GRUPOS.map(g => `<option value="${g.id}" ${b.alcId === g.id ? 'selected' : ''}>${g.nombre} · ${nivelPorId(g.nivel).nombre}</option>`).join('')}</select></label>` : ''}`;
  const adjuntos = `<div class="campo"><span>Adjuntos</span>
      ${filasPendientes('pub')}
      ${pendAdj.pub.length < TOPE_ADJ.pub ? `<div class="dos-botones">${botonArchivo('pub', 'boton-secundario', 'Imagen o PDF')}<button class="boton boton-secundario" data-acc="pub-link">${ICONO.link} Link</button></div>` : ''}
      ${b.linkAbierto ? `<label class="campo"><input data-campo="linkUrl" type="url" inputmode="url" placeholder="https://…" value="${esc(b.linkUrl)}"></label>
        <label class="campo"><input data-campo="linkNombre" maxlength="60" placeholder="Cómo se llama (opcional)" value="${esc(b.linkNombre)}"></label>
        <button class="boton boton-fantasma" data-acc="pub-link-ok">Agregar el link</button>` : ''}
      <small class="cab-sub" style="font-size:12px">Hasta ${TOPE_ADJ.pub}. Las imágenes se ven dentro del aviso; el PDF y el link, como una fila para abrir.</small></div>`;
  const html = `<div class="form pub-form">
    <h2 style="margin:0;font-size:22px;font-weight:900">Nuevo aviso</h2>
    <label class="campo"><span>Título</span><input data-campo="titulo" maxlength="80" placeholder="Ej.: Salida didáctica del jueves" value="${esc(b.titulo)}"></label>
    <label class="campo"><span>Mensaje</span><textarea data-campo="texto" maxlength="600" placeholder="Lo que las familias tienen que saber">${esc(b.texto)}</textarea></label>
    ${adjuntos}
    <div class="campo"><span>Para</span>${alcance}</div>
    <div class="campo"><span>Prioridad</span><div class="opciones">
      <button class="opcion ${b.prioridad === 'info' ? 'sel' : ''}" data-acc="pub" data-k="prioridad" data-v="info">${ICONO.info}Informativo</button>
      <button class="opcion urgente ${b.prioridad === 'urgente' ? 'sel' : ''}" data-acc="pub" data-k="prioridad" data-v="urgente">${ICONO.alerta}Urgente</button></div>
      <small class="cab-sub" style="font-size:12px">${b.prioridad === 'urgente' ? 'Suena aunque el teléfono esté en silencio de avisos. Usalo solo para lo que no puede esperar.' : 'Llega sin sonido y entra en el resumen del día.'}</small></div>
    <div class="campo"><span>Pedir a las familias</span><div class="opciones">
      ${[[null, 'Nada'], ['enterado', 'Enterado'], ['confirmar', 'Confirmar asistencia'], ['autorizar', 'Autorización']].map(([v, t]) => `<button class="opcion ${b.accion === v ? 'sel' : ''}" data-acc="pub" data-k="accion" data-v="${v ?? ''}">${t}</button>`).join('')}</div></div>
    <button class="interruptor-fila" role="switch" aria-checked="${b.esEvento}" data-acc="pub" data-k="esEvento" data-v="${!b.esEvento}">${ICONO.calendario.replace('<svg', '<svg width="20" height="20"')} Agregar al calendario<span class="interruptor"><i></i></span></button>
    ${b.esEvento ? `<div class="fila-2"><label class="campo"><span>Día</span><input type="date" data-campo="dia" value="${b.dia}" min="${hoyIso()}"></label>
      <label class="campo"><span>Hora</span><input type="time" data-campo="hora" value="${b.hora}"></label></div>
      <label class="campo"><span>Lugar</span><input data-campo="lugar" maxlength="60" placeholder="Ej.: Salón de actos" value="${esc(b.lugar)}"></label>` : ''}
    <button class="boton boton-primario" data-acc="pub-enviar">${ICONO.enviar} Publicar</button>
  </div>`;
  const abierta = capaActual && capaActual.querySelector('.pub-form');
  if (abierta) { const m = capaActual.querySelector('.modal'); const y = m.scrollTop; m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = y; }
  else abrirHoja(html);
}
function agregarLink() {
  const b = borrador;
  let u = (b.linkUrl || '').trim();
  if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u;
  let host = '';
  try { host = new URL(u).hostname; } catch (e) { host = ''; }
  if (!host || !host.includes('.')) { toast('Ese link no parece válido'); const i = capaActual.querySelector('[data-campo="linkUrl"]'); if (i) i.focus(); return; }
  pendAdj.pub.push({ tipo: 'link', nombre: (b.linkNombre || '').trim() || host.replace(/^www\./, ''), url: u });
  Object.assign(b, { linkAbierto: false, linkUrl: '', linkNombre: '' });
  sonar('fija'); dibujarPublicar();
}
document.addEventListener('input', ev => {
  const k = ev.target.dataset && ev.target.dataset.campo;
  if (k) borrador[k] = ev.target.value;
});
function enviarPublicacion() {
  const b = borrador;
  if (!b.titulo.trim()) { toast('Falta el título'); capaActual.querySelector('[data-campo="titulo"]').focus(); return; }
  if (!b.texto.trim()) { toast('Falta el mensaje'); capaActual.querySelector('[data-campo="texto"]').focus(); return; }
  const alcance = b.alcTipo === 'todos' ? { tipo: 'todos' } : { tipo: b.alcTipo, id: b.alcId };
  if (b.alcTipo === 'nivel' && !NIVELES.some(n => n.id === b.alcId)) alcance.id = 'pri';
  if (b.alcTipo === 'grupo' && !GRUPOS.some(g => g.id === b.alcId)) alcance.id = GRUPOS[0].id;
  const a = {
    titulo: b.titulo.trim(), texto: b.texto.trim(), autor: U.rol, alcance, prioridad: b.prioridad, accion: b.accion || null,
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
    if (!r) chip = '<span class="rk-estado info">Sin leer</span>';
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
  const chip = p.estado === 'pagado' ? `<span class="rk-estado bien">Recibo ${p.recibo}</span>` : `<span class="rk-estado mal">Pendiente</span>`;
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
      return `<button class="pago-fila" data-acc="ver-recibo" data-id="${p.id}">${ficha('P', 38, ICONO.recibo)}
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
      ${pagos.filter(p => p.estado === 'pagado').map(p => `<button class="pago-fila" data-acc="ver-recibo-fam" data-id="${p.id}">${ficha('P', 38, ICONO.recibo)}<div><b>${esc(cap(fMesCorto(p.mes)))}</b><small>Recibo N.º ${String(p.recibo).padStart(6, '0')} · ${esc(p.medio)}</small></div><span class="monto">${pesos(p.monto)}</span></button>`).join('')}
      <div class="centro-chico"><button class="ver-todos" data-acc="consultar" data-destino="administracion">${icoChico(ICONO.mensaje)}Consultar a Administración</button></div>
      <p class="seccion">Documentos</p>
      ${documentosFamilia() || '<p class="dia-vacio">Constancias y certificados que pidas llegan acá, en PDF.</p>'}
      <div class="centro-chico"><button class="ver-todos" data-acc="doc-pedir">${icoChico(ICONO.documento)}Pedir un documento</button></div>
      <p class="seccion">Cómo te avisamos</p>
      <div class="ajustes-filas">
        <button class="interruptor-fila" style="margin-bottom:8px" role="switch" aria-checked="true" data-acc="pref-urgente">${ICONO.alerta.replace('<svg', '<svg width="20" height="20"')} Urgentes con sonido<span class="interruptor"><i></i></span></button>
        <button class="interruptor-fila" role="switch" aria-checked="${!!vista.resumen}" data-acc="pref-resumen">${ICONO.campana.replace('<svg', '<svg width="20" height="20"')} Informativos en un resumen a las 18:00<span class="interruptor"><i></i></span></button>
      </div>`;
  } else if (U.rol === 'docente' || U.rol === 'direccion') {
    const gs = U.grupos.map(grupoPorId);
    extra = `<p class="seccion">${U.rol === 'docente' ? 'Tu grupo' : 'Grupos a cargo'} <b>${gs.length}</b></p>
      <div class="hijos">${(U.rol === 'docente' ? gs : gs.slice(0, 3)).map(g => `<div class="hijo">${ficha('R', 40, ICONO.aula)}<div><b>${esc(g.nombre)}</b><small>${esc(nivelPorId(g.nivel).nombre)} · ${S.estado().familias.filter(x => x.alumnos.some(y => y.grupo === g.id)).length} familias</small></div></div>`).join('')}
      ${U.rol !== 'docente' && gs.length > 3 ? `<p class="cab-sub" style="margin:0;font-size:13px">Y ${gs.length - 3} grupos más: ${esc(gs.slice(3).map(g => g.nombre).join(', '))}.</p>` : ''}</div>
      <p class="seccion">Invitación</p>
      <div class="codigo-caja"><span><small>LINK PARA FAMILIAS${U.rol === 'docente' ? ' DE ' + esc(gs[0].nombre.toUpperCase()) : ''}</small>enterado.app/i/${U.rol === 'docente' ? '3a-7K2Q' : 'demo-X9P4'}</span><button data-acc="invitar" aria-label="Copiar link">${ICONO.link}</button></div>`;
  } else {
    const cobrados = S.estado().pagos.filter(p => p.estado === 'pagado').length;
    extra = `<p class="seccion">Resumen</p><div class="stats" style="--n:2"><div class="stat"><span>Familias</span><b>${S.estado().familias.length}</b></div><div class="stat"><span>Recibos</span><b>${cobrados}</b></div></div>`;
  }
  montar(`
    <header class="cab"><div><p class="etiqueta">${esc(INSTITUCION.nombre.toUpperCase())}</p><h1>Legajo</h1></div>
      <button class="boton-ajustes" data-acc="ajustes" aria-label="Ajustes">${ICONO.engranaje}</button></header>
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
  'ajuste-avisos': () => {
    const on = ajuste('avisos') && P.permiso() === 'granted';
    if (on) { cambiarAjuste('avisos', false); P.desactivarPush(); sonar('interruptor', false); abrirAjustes(); return; }
    if (!P.soportado()) { toast(P.esIOS() && !P.instalada() ? 'En iPhone, agregá Enterado a la pantalla de inicio (Compartir → Agregar a inicio) y abrila desde ahí.' : 'Este navegador no recibe notificaciones.', 4200); return; }
    if (P.permiso() === 'denied') { toast('Las notificaciones están bloqueadas. Activalas en los ajustes del navegador.', 3800); return; }
    cambiarAjuste('avisos', true);
    P.pedirPermiso(U.id).then(p => { if (p === 'granted') { P.activarPush(U.id); sonar('interruptor', true); } else { cambiarAjuste('avisos', false); if (p === 'denied') toast('Las notificaciones están bloqueadas. Activalas en los ajustes del navegador.', 3800); } if (capaActual && capaActual.querySelector('.ajustes-hoja')) abrirAjustes(); });
  },
  'ajuste-vibracion': () => { cambiarAjuste('vibracion', !ajuste('vibracion')); vibrar('medio'); sonar('interruptor', ajuste('vibracion')); abrirAjustes(); },
  consulta: d => abrirConsulta(d.id),
  consultar: d => abrirNuevaConsulta({ aviso: d.aviso || null, grupo: d.grupo || null, destino: d.destino || null }),
  'escribir-familia': () => abrirNuevaConsulta(),
  'cc-op': d => { bc[d.k] = d.v; dibujarNuevaConsulta(); },
  'cc-enviar': () => enviarConsulta(),
  'cc-responder': d => responderConsultaUI(d.id, d.cerrar === '1'),
  'cc-cerrar': d => cerrarConsultaUI(d.id),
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
    S.verRetiro(d.id, U.nombre); vista.recien = d.id; insignias(); sonar('sello'); vibrar('exito'); toast('Marcado como visto. La familia ya lo sabe.');
    if (capaActual && el.closest('.capa')) abrirRetiro(d.id); else refrescar();
  },
  'cc-abrir-respuesta': () => { const c = capaActual && capaActual.querySelector('.cc-respuesta'); if (c) { c.hidden = false; c.style.display = ''; const t = c.querySelector('textarea'); if (t) t.focus(); } const b = capaActual && capaActual.querySelector('.cc-botones'); if (b) b.style.display = 'none'; },
  cerrar: () => cerrarHoja(),
  dia: d => { sonar('tap'); vibrar('tap'); vista.diaAbierto = d.id; pantallaDia(); },
  'dia-volver': () => { vista.diaAbierto = null; pantallaAgenda(); },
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
  'ver-lejos': () => { vista.verLejos = true; sonar('pagina'); refrescar(); },
  'aula-filtro': d => { vista.aula = d.id; refrescar(); },
  'com-filtro': d => { vista.com = d.id; refrescar(); },
  'seg-filtro': d => { vista.seg = d.id; refrescar(); },
  'seguimiento-aviso': d => abrirSeguimientoAviso(d.id),
  'seg-det-filtro': d => abrirSeguimientoAviso(d.id, d.f),
  'evento-det': d => abrirEventoDetalle(d.id),
  recordar: d => {
    const a = S.aviso(d.id); const s = S.seguimiento(a, gruposUsuario());
    S.recordar(a.id, s.faltan.length); sonar('fija'); cerrarHoja(); toast(`Recordatorio enviado a ${s.faltan.length} familias`); refrescar();
  },
  publicar: () => abrirPublicar(),
  pub: d => { const v = d.v; borrador[d.k] = d.k === 'esEvento' ? v === 'true' : (v === '' ? null : v); if (d.k === 'alcTipo') borrador.alcId = v === 'nivel' ? 'pri' : v === 'grupo' ? GRUPOS[0].id : null; dibujarPublicar(); },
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
  'pref-urgente': () => toast('Los urgentes siempre suenan'),
  'pref-resumen': () => { vista.resumen = !vista.resumen; sonar('interruptor', vista.resumen); refrescar(); }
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
function abrirDesdeUrl(url) {
  try { const id = new URL(url, location.href).searchParams.get('aviso'); if (id && U && S.aviso(id)) abrirAviso(id); } catch (e) { /* nada */ }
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
if (location.search.includes('aviso=')) { abrirDesdeUrl(location.href); history.replaceState(null, '', '/'); }

// Enterado: MVP de comunicación institucional (datos simulados, sin servidor).
// Navegación: barra inferior de 4 pestañas, hojas que suben, toasts arriba.
import { ICONO } from './iconos.js';
import { INSTITUCION, NIVELES, GRUPOS, USUARIOS, grupoPorId, nivelPorId, textoAlcance, gruposDeAlcance, isoDia, mesesCuota } from './datos.js';
import * as S from './estado.js';

const raiz = document.getElementById('app');
let U = null;          // usuario en sesión
let tab = null;        // pestaña actual
let nav = null;
const vista = {};      // estado de cada pantalla (mes del calendario, filtros…)

// ---------- Utilidades ----------
const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const LOC = 'es-UY';
const deIso = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const hoyIso = () => isoDia(new Date());
const fDiaLargo = iso => deIso(iso).toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long' });
const fDiaCorto = iso => deIso(iso).toLocaleDateString(LOC, { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '');
const fMes = d => d.toLocaleDateString(LOC, { month: 'long', year: 'numeric' });
const fMesCorto = id => deIso(id + '-01').toLocaleDateString(LOC, { month: 'long' });
const pesos = n => '$ ' + n.toLocaleString(LOC);
const pct = x => Math.round(x * 100) + '%';
const iniciales = n => n.replace(/^Familia /, '').split(/\s+/).map(p => p[0]).slice(0, 2).join('').toUpperCase();
const COLORES = ['#8B6CF6', '#1FB59A', '#FF8A5B', '#1E2140', '#E2A91F', '#4A9FE8', '#E25A8C'];
const colorDe = s => COLORES[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORES.length];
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

function icoAviso(a) {
  if (a.prioridad === 'urgente') return `<span class="aviso-ico urgente">${ICONO.alerta}</span>`;
  if (a.evento) return `<span class="aviso-ico evento">${ICONO.calendario}</span>`;
  return `<span class="aviso-ico">${ICONO.megafono}</span>`;
}

// ---------- Toast (aviso arriba) ----------
let toastT = null;
function toast(txt) {
  let t = document.querySelector('.aviso');
  if (!t) { t = document.createElement('div'); t.className = 'aviso'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.innerHTML = `<span class="aviso-ok">${ICONO.check}</span><p>${esc(txt)}</p>`;
  requestAnimationFrame(() => t.classList.add('visible'));
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('visible'), 2600);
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
  capaActual = capa;
  return capa.querySelector('.modal');
}
function cerrarHoja(inmediato = false) {
  const capa = capaActual;
  if (!capa) return;
  capaActual = null;
  if (capa._alCerrar) capa._alCerrar();
  if (inmediato) { capa.remove(); return; }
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
    { id: 'pendientes', txt: 'Pendientes', ico: 'pendientes', ir: pantallaPendientes },
    { id: 'legajo', txt: 'Legajo', ico: 'perfil', ir: pantallaLegajo }
  ],
  docente: [
    { id: 'agenda', txt: 'Agenda', ico: 'calendario', ir: pantallaAgenda },
    { id: 'aula', txt: 'Mi aula', ico: 'aula', ir: pantallaAulaDocente },
    { id: 'seguimiento', txt: 'Seguimiento', ico: 'seguimiento', ir: pantallaSeguimiento },
    { id: 'legajo', txt: 'Legajo', ico: 'perfil', ir: pantallaLegajo }
  ],
  direccion: [
    { id: 'agenda', txt: 'Agenda', ico: 'calendario', ir: pantallaAgenda },
    { id: 'comunicacion', txt: 'Comunicar', ico: 'megafono', ir: pantallaComunicacion },
    { id: 'seguimiento', txt: 'Seguimiento', ico: 'seguimiento', ir: pantallaSeguimiento },
    { id: 'legajo', txt: 'Legajo', ico: 'perfil', ir: pantallaLegajo }
  ],
  admin: [
    { id: 'pagos', txt: 'Pagos', ico: 'pagos', ir: pantallaPagos },
    { id: 'recibos', txt: 'Recibos', ico: 'recibo', ir: pantallaRecibos },
    { id: 'agenda', txt: 'Agenda', ico: 'calendario', ir: pantallaAgenda },
    { id: 'legajo', txt: 'Legajo', ico: 'perfil', ir: pantallaLegajo }
  ]
};

function crearNav() {
  if (nav) nav.remove();
  const ps = PESTANAS[U.rol];
  nav = document.createElement('nav');
  nav.className = 'barra-nav';
  nav.setAttribute('aria-label', 'Secciones');
  nav.innerHTML = '<span class="nav-pastilla" aria-hidden="true"></span>' + ps.map(p => `
    <button class="nav-tab" data-tab="${p.id}">
      <span class="nav-ico">${ICONO[p.ico]}</span><span class="nav-txt">${p.txt}</span>
      ${p.id === 'pendientes' ? '<span class="nav-insignia amarilla" hidden></span>' : ''}
    </button>`).join('');
  nav.addEventListener('click', ev => {
    const b = ev.target.closest('.nav-tab');
    if (!b) return;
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
function insignias() {
  const b = nav && nav.querySelector('.nav-insignia.amarilla');
  if (!b) return;
  const n = pendientesFamilia().length;
  b.hidden = !n; b.textContent = n;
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
    <p class="entrada-pie">Es una demo con datos inventados. Lo que hagas queda guardado solo en este navegador.</p>
  `, { conNav: false, clase: 'entrada' });
}
function logotipo(clase = '') {
  return `<span class="logotipo ${clase}" aria-label="Enterado"><span>enter</span><span class="logo-res">ado${ICONO.check}</span></span>`;
}

// ---------- Agenda (calendario + agenda del día + próximos días) ----------
function eventosPara(u) {
  const lista = u.rol === 'admin' ? S.avisosOrdenados() : S.avisosPara(u);
  return lista.filter(a => a.evento);
}
function pantallaAgenda() {
  const hoy = new Date();
  vista.mes = vista.mes || new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  vista.dia = vista.dia || hoyIso();
  const evs = eventosPara(U);
  const porDia = {};
  for (const a of evs) (porDia[a.evento.dia] = porDia[a.evento.dia] || []).push(a);
  const hoyEvs = porDia[hoyIso()] || [];
  const semana = evs.filter(a => a.evento.dia > hoyIso() && a.evento.dia <= isoDiaRel(7)).length;

  // Grilla del mes (semana de lunes a domingo)
  const m = vista.mes;
  const primero = new Date(m.getFullYear(), m.getMonth(), 1);
  const desfase = (primero.getDay() + 6) % 7;
  const diasMes = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  const celdas = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(m.getFullYear(), m.getMonth(), 1 - desfase + i);
    if (i >= 35 && d.getMonth() !== m.getMonth()) break;
    const iso = isoDia(d);
    const fuera = d.getMonth() !== m.getMonth();
    const finde = d.getDay() === 0 || d.getDay() === 6;
    const es = porDia[iso] || [];
    const puntos = es.slice(0, 3).map(a => `<i class="${a.prioridad === 'urgente' ? 'urg' : (U.rol === 'familia' && respuestaFamilia(a) === 'si') ? 'ok' : ''}"></i>`).join('');
    celdas.push(`<button class="cal-dia ${fuera ? 'fuera' : ''} ${finde && !fuera ? 'finde' : ''} ${iso === hoyIso() ? 'hoy' : ''} ${iso === vista.dia && iso !== hoyIso() ? 'sel' : ''}" data-acc="dia" data-id="${iso}" aria-label="${fDiaLargo(iso)}${es.length ? `, ${es.length} eventos` : ''}"><b>${d.getDate()}</b><span class="cal-puntos">${puntos}</span></button>`);
  }
  void diasMes;

  const selEvs = porDia[vista.dia] || [];
  const proximos = evs.filter(a => a.evento.dia > vista.dia).sort((a, b) => (a.evento.dia + (a.evento.hora || '')).localeCompare(b.evento.dia + (b.evento.hora || ''))).slice(0, 8);
  const gruposProx = {};
  for (const a of proximos) (gruposProx[a.evento.dia] = gruposProx[a.evento.dia] || []).push(a);

  montar(`
    <header class="cab">
      <div><p class="etiqueta">${esc(INSTITUCION.nombre.toUpperCase())}</p><h1>Agenda</h1></div>
    </header>
    <div class="desplaza">
      <div class="hoy-tarjeta sube">
        <div><span class="etiqueta">HOY</span><b>${esc(cap(fDiaLargo(hoyIso())))}</b>
        <small>${hoyEvs.length ? `${hoyEvs.length} ${hoyEvs.length === 1 ? 'actividad' : 'actividades'} hoy` : 'Nada para hoy'} · ${semana} en los próximos 7 días</small></div>
        <span class="hoy-num">${hoy.getDate()}<small>${hoy.toLocaleDateString(LOC, { month: 'short' }).replace('.', '').toUpperCase()}</small></span>
      </div>
      <div class="mes-barra">
        <button class="boton-icono" data-acc="mes" data-id="-1" aria-label="Mes anterior">${ICONO.atras}</button>
        <b>${esc(cap(fMes(m)))}</b>
        <button class="boton-icono" data-acc="mes" data-id="1" aria-label="Mes siguiente">${ICONO.sig}</button>
      </div>
      <div class="cal">${['LU', 'MA', 'MI', 'JU', 'VI', 'SA', 'DO'].map(x => `<span class="cal-cabeza">${x}</span>`).join('')}${celdas.join('')}</div>
      <div class="dia-grupo">
        <div class="dia-titulo"><b>${vista.dia === hoyIso() ? 'Hoy' : esc(cap(fDiaLargo(vista.dia)))}</b>${vista.dia === hoyIso() ? `<span>${esc(fDiaLargo(vista.dia))}</span>` : ''}</div>
        ${selEvs.length ? selEvs.map(tarjetaEvento).join('') : '<p class="dia-vacio">No hay actividades este día.</p>'}
      </div>
      <p class="seccion">Próximos días</p>
      ${Object.keys(gruposProx).length ? Object.entries(gruposProx).map(([d, es]) => `
        <div class="dia-grupo"><div class="dia-titulo"><b>${esc(cap(fDiaLargo(d)))}</b><span>${esc(enCuanto(d))}</span></div>${es.map(tarjetaEvento).join('')}</div>`).join('')
        : '<p class="dia-vacio">No hay nada cargado más adelante.</p>'}
    </div>
  `);
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
function isoDiaRel(n) { const h = new Date(); return isoDia(new Date(h.getFullYear(), h.getMonth(), h.getDate() + n)); }
function enCuanto(iso) {
  const n = Math.round((deIso(iso) - deIso(hoyIso())) / 864e5);
  if (n === 0) return 'hoy'; if (n === 1) return 'mañana'; if (n < 0) return `hace ${-n} días`; return `en ${n} días`;
}
function tarjetaEvento(a) {
  const ev = a.evento;
  const chips = [];
  chips.push(`<span class="chip">${ICONO.reloj}${ev.hora ? esc(ev.hora + (ev.fin ? '–' + ev.fin : '')) : 'Todo el día'}</span>`);
  if (ev.lugar) chips.push(`<span class="chip">${ICONO.lugar}${esc(ev.lugar)}</span>`);
  chips.push(chipEstado(a));
  return `<button class="aviso-t ${U.rol === 'familia' && !S.lectura(a.id, U.familia) ? 'sin-leer' : ''}" data-acc="aviso" data-id="${a.id}">
    ${icoAviso(a)}
    <div class="aviso-cuerpo"><b>${esc(a.titulo)}</b><span class="aviso-meta">${esc(textoAlcance(a.alcance))} · ${esc(autorNombre(a))}</span>
    <div class="chips">${chips.join('')}</div></div></button>`;
}
// Chip de estado según rol: la familia ve su respuesta; el personal ve el % de lectura
function chipEstado(a) {
  if (U.rol === 'familia') {
    if (!a.accion) return S.lectura(a.id, U.familia) ? '<span class="chip ok">Leído</span>' : '<span class="chip info">Sin leer</span>';
    const r = respuestaFamilia(a);
    if (r === 'si') return `<span class="chip ok">${ICONO.check}${RESP_TXT[a.accion].si}</span>`;
    if (r === 'no') return `<span class="chip no">${RESP_TXT[a.accion].no}</span>`;
    return `<span class="chip pend">Falta ${a.accion === 'autorizar' ? 'autorizar' : a.accion === 'confirmar' ? 'confirmar' : 'marcar enterado'}</span>`;
  }
  if (U.rol === 'admin') return '';
  const s = S.seguimiento(a, gruposUsuario());
  return `<span class="chip ${s.pLeido > .85 ? 'ok' : 'info'}">${ICONO.ojo}${pct(s.pLeido)} leyó</span>`;
}
const gruposUsuario = () => (U.rol === 'docente' ? U.grupos : null);
function respuestaFamilia(a) { const r = S.lectura(a.id, U.familia); return r ? r.resp || null : null; }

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
  const chips = [`<span class="chip ${a.prioridad === 'urgente' ? 'urgente' : 'info'}">${a.prioridad === 'urgente' ? ICONO.alerta + 'Urgente' : 'Informativo'}</span>`];
  if (a.accion) chips.push(`<span class="chip">${ACCION_TXT[a.accion]}</span>`);
  abrirHoja(`<div class="det">
    <div class="chips" style="margin:0">${chips.join('')}</div>
    <h2>${esc(a.titulo)}</h2>
    <p class="det-texto">${esc(a.texto)}</p>
    <div class="det-filas">${datos.join('')}</div>
    ${accion}${seg}
    <p class="det-firma">${esc(autorNombre(a))} · ${new Date(a.fecha).toLocaleString(LOC, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · No se puede borrar</p>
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
      <div class="of-caras">${S.estado().familias.filter(x => x.alumnos.some(y => y.grupo === g.id)).slice(0, 7).map(x => avIni(x.nombre, 38, 'redondo')).join('')}<span class="cab-sub" style="margin-left:16px">${n} familias</span></div>
    </div>`;
  }
  montar(`
    <header class="cab"><div><p class="etiqueta">SOLO DE TU GRUPO</p><h1>Aula</h1></div></header>
    <div class="seg-scroll">${pills.map(p => `<button class="pildora ${p.id === vista.aula ? 'sel' : ''}" data-acc="aula-filtro" data-id="${p.id}">${esc(p.txt)}</button>`).join('')}</div>
    <div class="desplaza">
      ${cabeza}
      <p class="seccion">Avisos <b>${lista.length}</b></p>
      ${lista.length ? lista.map(tarjetaAviso).join('') : '<p class="dia-vacio">Todavía no hay avisos acá.</p>'}
    </div>`);
}
function tarjetaAviso(a) {
  const sinLeer = U.rol === 'familia' && !S.lectura(a.id, U.familia);
  const chips = [];
  if (a.prioridad === 'urgente') chips.push(`<span class="chip urgente">${ICONO.alerta}Urgente</span>`);
  if (a.evento) chips.push(`<span class="chip">${ICONO.calendario}${esc(fDiaCorto(a.evento.dia))}</span>`);
  const ce = chipEstado(a); if (ce) chips.push(ce);
  return `<button class="aviso-t ${sinLeer ? 'sin-leer' : ''}" data-acc="aviso" data-id="${a.id}">
    ${icoAviso(a)}
    <div class="aviso-cuerpo"><b>${esc(a.titulo)}</b><span class="aviso-meta">${esc(autorNombre(a))} · ${esc(hace(a.fecha))}${U.rol !== 'familia' ? ' · ' + esc(textoAlcance(a.alcance)) : ''}</span>
    <span class="aviso-resumen">${esc(a.texto)}</span><div class="chips">${chips.join('')}</div></div></button>`;
}

// ---------- Familia: Pendientes (en lugar del ranking) ----------
function pendientesFamilia() {
  if (!U || U.rol !== 'familia') return [];
  return S.avisosPara(U).filter(a => {
    if (a.evento && a.evento.dia < hoyIso()) return false;
    const r = S.lectura(a.id, U.familia);
    return !r || (a.accion && !r.resp);
  });
}
function pantallaPendientes() {
  vista.pend = vista.pend || 'pend';
  const pend = pendientesFamilia().sort((a, b) => (b.prioridad === 'urgente') - (a.prioridad === 'urgente') || ((a.evento && a.evento.dia) || '9').localeCompare((b.evento && b.evento.dia) || '9'));
  const sinLeer = pend.filter(a => !S.lectura(a.id, U.familia)).length;
  const porResp = pend.filter(a => a.accion).length;
  const urg = pend.filter(a => a.prioridad === 'urgente').length;
  let cuerpo;
  if (vista.pend === 'pend') {
    cuerpo = `
      <div class="pend-resumen">
        <div class="pend-caja c-leer"><span>Sin leer</span><b>${sinLeer}</b></div>
        <div class="pend-caja c-conf"><span>Responder</span><b>${porResp}</b></div>
        <div class="pend-caja c-urg"><span>Urgentes</span><b>${urg}</b></div>
      </div>
      ${pend.length ? pend.map(filaPendiente).join('') : `<div class="todo-listo"><span class="sello-ok">${ICONO.check}</span><b>Estás al día</b><p>No te falta leer, confirmar ni autorizar nada.</p></div>`}`;
  } else {
    // Opción 2: participación en eventos (mis confirmaciones)
    const evs = S.avisosPara(U).filter(a => a.evento && a.evento.dia >= hoyIso()).sort((a, b) => a.evento.dia.localeCompare(b.evento.dia));
    const conf = evs.filter(a => a.accion === 'confirmar' || a.accion === 'autorizar');
    const resp = conf.filter(a => respuestaFamilia(a)).length;
    cuerpo = `
      <div class="of-meta" style="cursor:default"><div class="of-fila-et"><span class="rk-etiqueta">RESPONDISTE</span><b>${resp} de ${conf.length} eventos</b></div>
      <span class="of-barra-meta"><i style="width:${pct(resp / (conf.length || 1))}"></i></span><small>Los eventos que piden confirmar o autorizar, de hoy en adelante.</small></div>
      ${evs.map(a => filaEvento(a)).join('') || '<p class="dia-vacio">No hay eventos próximos.</p>'}`;
  }
  montar(`
    <header class="cab"><div><p class="etiqueta">LO QUE TE FALTA</p><h1>Pendientes</h1></div></header>
    <div class="seg"><button class="${vista.pend === 'pend' ? 'sel' : ''}" data-acc="pend-filtro" data-id="pend">Pendientes ${pend.length ? `(${pend.length})` : ''}</button><button class="${vista.pend === 'eventos' ? 'sel' : ''}" data-acc="pend-filtro" data-id="eventos">Mis eventos</button></div>
    <div class="desplaza">${cuerpo}</div>`);
}
function filaPendiente(a) {
  const leido = !!S.lectura(a.id, U.familia);
  let acc;
  if (!a.accion || a.accion === 'enterado') acc = `<button class="mini-boton ${leido ? '' : 'sec'}" data-acc="${a.accion === 'enterado' && leido ? 'responder' : 'aviso'}" data-id="${a.id}" data-r="si">${a.accion === 'enterado' && leido ? 'Enterado' : 'Leer'}</button>`;
  else acc = `<button class="mini-boton" data-acc="responder" data-id="${a.id}" data-r="si">${RESP_TXT[a.accion].si}</button>`;
  const motivo = !leido && a.accion ? `Sin leer · ${ACCION_TXT[a.accion].toLowerCase()}` : !leido ? 'Sin leer' : ACCION_TXT[a.accion];
  return `<div class="pend-fila">
    <button class="aviso-ico-b" data-acc="aviso" data-id="${a.id}" style="border:0;background:none;padding:0">${icoAviso(a)}</button>
    <button class="aviso-cuerpo" data-acc="aviso" data-id="${a.id}" style="border:0;background:none;padding:0;text-align:left;font:inherit;color:inherit">
      <b>${esc(a.titulo)}</b><span class="aviso-meta">${esc(motivo)}${a.evento ? ' · ' + esc(enCuanto(a.evento.dia)) : ''}</span></button>
    <div class="pend-accion">${acc}</div></div>`;
}
function filaEvento(a) {
  const r = respuestaFamilia(a);
  const pide = a.accion === 'confirmar' || a.accion === 'autorizar';
  let estado = '';
  if (pide) estado = r ? `<span class="chip ${r === 'si' ? 'ok' : 'no'}">${RESP_TXT[a.accion][r]}</span>` : `<button class="mini-boton" data-acc="responder" data-id="${a.id}" data-r="si">${RESP_TXT[a.accion].si}</button>`;
  return `<div class="pend-fila">
    <span class="aviso-ico evento">${ICONO.calendario}</span>
    <button class="aviso-cuerpo" data-acc="aviso" data-id="${a.id}" style="border:0;background:none;padding:0;text-align:left;font:inherit;color:inherit">
      <b>${esc(a.titulo)}</b><span class="aviso-meta">${esc(cap(fDiaCorto(a.evento.dia)))}${a.evento.hora ? ' · ' + a.evento.hora : ''} · ${esc(enCuanto(a.evento.dia))}</span></button>
    <div class="pend-accion">${estado}</div></div>`;
}

// ---------- Docente: Mi aula ----------
function pantallaAulaDocente() {
  const g = grupoPorId(U.grupos[0]);
  const fams = S.estado().familias.filter(x => x.alumnos.some(y => y.grupo === g.id));
  const lista = S.avisosPara(U).filter(a => a.alcance.tipo === 'grupo' && a.alcance.id === g.id);
  const deColegio = S.avisosPara(U).filter(a => a.alcance.tipo !== 'grupo').length;
  montar(`
    <header class="cab"><div><p class="etiqueta">SOLO DE TU GRUPO</p><h1>${esc(g.nombre)}</h1><p class="cab-sub">${esc(nivelPorId(g.nivel).nombre)} · ${fams.length} familias</p></div></header>
    <div class="desplaza">
      <div class="of-tarjeta">
        <div class="of-cab"><span>FAMILIAS DEL GRUPO</span><b>${fams.length}</b></div>
        <div class="of-caras">${fams.slice(0, 7).map(x => avIni(x.nombre, 38, 'redondo')).join('')}<button class="of-vacio" data-acc="invitar" aria-label="Invitar familias">${ICONO.mas}</button></div>
      </div>
      <p class="seccion">Avisos de ${esc(g.nombre)} <b>${lista.length}</b></p>
      ${lista.map(tarjetaAviso).join('') || '<p class="dia-vacio">Todavía no publicaste nada.</p>'}
      <p class="dia-vacio" style="text-align:left">${deColegio} avisos más de Dirección llegan también a tus familias. Los ves en Agenda y Seguimiento.</p>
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
      ${lista.map(tarjetaAviso).join('') || '<p class="dia-vacio">No hay avisos con este filtro.</p>'}
      <div style="height:60px"></div>
    </div>
    <button class="boton-publicar" data-acc="publicar">${ICONO.mas} Nuevo aviso</button>`);
}

// ---------- Publicar aviso ----------
const borrador = {};
function abrirPublicar() {
  Object.assign(borrador, {
    titulo: '', texto: '', prioridad: 'info', accion: null, esEvento: false, dia: isoDiaRel(2), hora: '09:00', lugar: '',
    alcTipo: U.rol === 'docente' ? 'grupo' : 'todos', alcId: U.rol === 'docente' ? U.grupos[0] : 'pri'
  });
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
  const html = `<div class="form">
    <h2 style="margin:0;font-size:22px;font-weight:900">Nuevo aviso</h2>
    <label class="campo"><span>Título</span><input data-campo="titulo" maxlength="80" placeholder="Ej.: Salida didáctica del jueves" value="${esc(b.titulo)}"></label>
    <label class="campo"><span>Mensaje</span><textarea data-campo="texto" maxlength="600" placeholder="Lo que las familias tienen que saber">${esc(b.texto)}</textarea></label>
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
  const abierta = capaActual && capaActual.querySelector('.form');
  if (abierta) { const m = capaActual.querySelector('.modal'); const y = m.scrollTop; m.innerHTML = '<div class="hoja-asa"></div>' + html; m.scrollTop = y; }
  else abrirHoja(html);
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
  const id = S.publicar(a);
  const n = S.destinatarios(S.aviso(id)).length;
  cerrarHoja();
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
          <div class="stat"><span>Sin responder</span><b style="color:#9A6A00">${s.total - s.respondieron}</b></div></div></button>`;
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
    if (!r) chip = '<span class="chip info">Sin leer</span>';
    else if (a.accion && r.resp) chip = `<span class="chip ${r.resp === 'si' ? 'ok' : 'no'}">${RESP_TXT[a.accion][r.resp]}</span>`;
    else if (a.accion) chip = '<span class="chip pend">Leyó, falta responder</span>';
    else chip = '<span class="chip ok">Leyó</span>';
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
    <div class="stats" style="--n:3"><div class="stat"><span>${a.accion === 'autorizar' ? 'Autorizan' : 'Asisten'}</span><b style="color:var(--T-osc)">${s.si}</b></div><div class="stat"><span>No</span><b>${s.no}</b></div><div class="stat"><span>Sin resp.</span><b style="color:#9A6A00">${s.total - s.respondieron}</b></div></div>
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
  const chip = p.estado === 'pagado' ? `<span class="chip ok">Recibo ${p.recibo}</span>` : `<span class="chip urgente">Pendiente</span>`;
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
    <div class="recibo-cab"><div><small>RECIBO</small><b>N.º ${String(p.recibo).padStart(6, '0')}</b></div><div style="text-align:right"><small>${esc(INSTITUCION.nombre.toUpperCase())}</small><b style="font-size:14px">${esc(fDiaCorto(p.pagadoEl))}</b></div></div>
    <div class="recibo-linea"><span>Recibimos de</span><b>${esc(f.nombre)}</b></div>
    <div class="recibo-linea"><span>Concepto</span><b>Cuota de ${esc(fMesCorto(p.mes))}</b></div>
    ${f.alumnos.map(a => `<div class="recibo-linea"><span>${esc(a.nombre)} · ${esc(grupoPorId(a.grupo).nombre)}</span><b>${pesos(p.monto / f.alumnos.length)}</b></div>`).join('')}
    <div class="recibo-linea"><span>Medio</span><b>${esc(p.medio)}</b></div>
    <div class="recibo-total"><span>Total</span><b>${pesos(p.monto)}</b></div>
    <span class="recibo-sello" style="${nuevo ? '' : 'animation:none'}">PAGADO</span>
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
      return `<button class="pago-fila" data-acc="ver-recibo" data-id="${p.id}"><span class="aviso-ico pago" style="width:38px;height:38px">${ICONO.recibo}</span>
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
      <div class="hijos">${f.alumnos.map(a => { const g = grupoPorId(a.grupo); return `<div class="hijo">${avIni(a.nombre + ' ' + g.nombre, 42)}<div><b>${esc(a.nombre)}</b><small>${esc(g.nombre)} · ${esc(nivelPorId(g.nivel).nombre)} · ${esc(g.docente)}</small></div></div>`; }).join('')}</div>
      <p class="seccion">Cuotas y recibos</p>
      ${actual && actual.estado !== 'pagado' ? `<div class="of-meta" style="cursor:default;background:#FFF4D6"><div class="of-fila-et"><span class="rk-etiqueta" style="color:#9A6A00">CUOTA DE ${esc(fMesCorto(actual.mes).toUpperCase())}</span><b>${pesos(actual.monto)}</b></div><small>Pendiente. Pagás como siempre; Administración registra el pago y te llega el recibo acá.</small></div>` : ''}
      ${pagos.filter(p => p.estado === 'pagado').map(p => `<button class="pago-fila" data-acc="ver-recibo-fam" data-id="${p.id}"><span class="aviso-ico pago" style="width:38px;height:38px">${ICONO.recibo}</span><div><b>${esc(cap(fMesCorto(p.mes)))}</b><small>Recibo N.º ${String(p.recibo).padStart(6, '0')} · ${esc(p.medio)}</small></div><span class="monto">${pesos(p.monto)}</span></button>`).join('')}
      <p class="seccion">Cómo te avisamos</p>
      <div class="ajustes-filas">
        <button class="interruptor-fila" style="margin-bottom:8px" role="switch" aria-checked="true" data-acc="pref-urgente">${ICONO.alerta.replace('<svg', '<svg width="20" height="20"')} Urgentes con sonido<span class="interruptor"><i></i></span></button>
        <button class="interruptor-fila" role="switch" aria-checked="${!!vista.resumen}" data-acc="pref-resumen">${ICONO.campana.replace('<svg', '<svg width="20" height="20"')} Informativos en un resumen a las 18:00<span class="interruptor"><i></i></span></button>
      </div>`;
  } else if (U.rol === 'docente' || U.rol === 'direccion') {
    const gs = U.grupos.map(grupoPorId);
    extra = `<p class="seccion">${U.rol === 'docente' ? 'Tu grupo' : 'Grupos a cargo'} <b>${gs.length}</b></p>
      <div class="chips">${gs.map(g => `<span class="chip">${esc(g.nombre)}</span>`).join('')}</div>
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
  entrar: d => { S.entrar(d.id); iniciarSesion(); },
  salir: () => { S.salir(); U = null; Object.keys(vista).forEach(k => delete vista[k]); cerrarHoja(true); pantallaEntrada(); },
  reiniciar: () => {
    abrirHoja(`<div class="hoja-centro"><h2>¿Reiniciar la demo?</h2><p class="texto">Se borran los avisos que publicaste, las respuestas y los pagos registrados en este navegador.</p>
      <div class="botones"><button class="boton boton-primario" data-acc="reiniciar-si">Reiniciar</button><button class="boton boton-fantasma" data-acc="cerrar">Cancelar</button></div></div>`);
  },
  'reiniciar-si': () => { S.reiniciar(); cerrarHoja(true); toast('Demo reiniciada'); refrescar(); },
  ajustes: () => ACC.salir(),
  cerrar: () => cerrarHoja(),
  dia: d => { vista.dia = d.id; const dd = deIso(d.id); if (dd.getMonth() !== vista.mes.getMonth()) vista.mes = new Date(dd.getFullYear(), dd.getMonth(), 1); refrescar(); },
  mes: d => { vista.mes = new Date(vista.mes.getFullYear(), vista.mes.getMonth() + Number(d.id), 1); refrescar(); },
  aviso: d => abrirAviso(d.id),
  responder: (d, el) => {
    const a = S.aviso(d.id);
    const r = d.r || null;
    S.responder(a.id, U.familia, r);
    insignias();
    if (r) toast(a.accion === 'enterado' ? 'Listo, quedó como enterado' : `Respondiste: ${RESP_TXT[a.accion][r]}`);
    if (capaActual && el.closest('.capa')) abrirAviso(a.id); else refrescar();
  },
  'aula-filtro': d => { vista.aula = d.id; refrescar(); },
  'pend-filtro': d => { vista.pend = d.id; refrescar(); },
  'com-filtro': d => { vista.com = d.id; refrescar(); },
  'seg-filtro': d => { vista.seg = d.id; refrescar(); },
  'seguimiento-aviso': d => abrirSeguimientoAviso(d.id),
  'seg-det-filtro': d => abrirSeguimientoAviso(d.id, d.f),
  'evento-det': d => abrirEventoDetalle(d.id),
  recordar: d => {
    const a = S.aviso(d.id); const s = S.seguimiento(a, gruposUsuario());
    S.recordar(a.id, s.faltan.length); cerrarHoja(); toast(`Recordatorio enviado a ${s.faltan.length} familias`); refrescar();
  },
  publicar: () => abrirPublicar(),
  pub: d => { const v = d.v; borrador[d.k] = d.k === 'esEvento' ? v === 'true' : (v === '' ? null : v); if (d.k === 'alcTipo') borrador.alcId = v === 'nivel' ? 'pri' : v === 'grupo' ? GRUPOS[0].id : null; dibujarPublicar(); },
  'pub-enviar': () => enviarPublicacion(),
  invitar: () => { try { navigator.clipboard && navigator.clipboard.writeText('https://enterado.app/i/demo'); } catch (e) { /* sin portapapeles */ } toast('Link de invitación copiado (es de prueba)'); },
  'mes-pago': d => { vista.mesPago = d.id; refrescar(); },
  'pago-filtro': d => { vista.pagoFiltro = d.id; refrescar(); },
  registrar: d => abrirRegistrar(d.id),
  medio: d => { vista.medio = d.v; abrirRegistrar(d.id); },
  'confirmar-pago': d => { S.registrarPago(d.id, vista.medio || 'Transferencia'); refrescar(); abrirRecibo(d.id, true); toast('Pago registrado y recibo emitido'); },
  'ver-recibo': d => abrirRecibo(d.id),
  'ver-recibo-fam': d => { const p = S.estado().pagos.find(x => x.id === d.id); abrirHoja(`<div class="hoja-centro">${htmlRecibo(p)}<div class="botones"><button class="boton boton-fantasma" data-acc="cerrar">Cerrar</button></div></div>`); },
  'compartir-recibo': () => { cerrarHoja(); toast('Recibo enviado al Legajo de la familia'); },
  'recordar-pago': () => { const n = S.pagosDelMes(vista.mesPago).filter(p => p.estado !== 'pagado').length; S.recordarPago(vista.mesPago, n); toast(`Recordatorio de pago enviado a ${n} familias`); refrescar(); },
  'rec-mes': d => { vista.recMes = d.id; refrescar(); },
  'pref-urgente': () => toast('Los urgentes siempre suenan'),
  'pref-resumen': () => { vista.resumen = !vista.resumen; refrescar(); }
};
raiz.addEventListener('click', ev => {
  const el = ev.target.closest('[data-acc]');
  if (!el || !raiz.contains(el)) return;
  const f = ACC[el.dataset.acc];
  if (f) { ev.preventDefault(); f(el.dataset, el); }
});
document.addEventListener('touchstart', () => {}, { passive: true }); // iOS: habilita :active

// ---------- Arranque ----------
function iniciarSesion() {
  U = S.sesion();
  if (!U) { pantallaEntrada(); return; }
  crearNav();
  irA(PESTANAS[U.rol][0].id);
  if (U.rol === 'familia') {
    const urg = pendientesFamilia().filter(a => a.prioridad === 'urgente' && !S.lectura(a.id, U.familia));
    if (urg.length) setTimeout(() => toast(`Tenés ${urg.length} aviso urgente sin leer`), 500);
  }
}
S.cargar();
iniciarSesion();

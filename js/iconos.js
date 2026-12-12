// Íconos de trazo (currentColor).
const svg = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;

export const ICONO = {
  atras: svg('<path d="M15 5l-7 7 7 7"/>'),
  sig: svg('<path d="M9 5l7 7-7 7"/>'),
  cerrar: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7"/>', 'stroke-width="3.2"'),
  chevron: svg('<path d="M9 5l7 7-7 7"/>', 'stroke-width="2.6"'),
  calendario: svg('<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>', 'stroke-width="2.2"'),
  aula: svg('<path d="M3 9.5L12 4l9 5.5-9 5.5z"/><path d="M7 12v4.5c1.5 1.5 3 2 5 2s3.5-.5 5-2V12"/><path d="M21 9.5v5"/>', 'stroke-width="2.2"'),
  megafono: svg('<path d="M4 10v4a1 1 0 0 0 1 1h2l6 4V5L7 9H5a1 1 0 0 0-1 1z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11"/>', 'stroke-width="2.2"'),
  pendientes: svg('<rect x="4.5" y="3.5" width="15" height="17.5" rx="3"/><path d="M9 3.5V2.2h6v1.3"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/><path d="M8.5 18h7"/>', 'stroke-width="2.2"'),
  seguimiento: svg('<rect x="3.5" y="12" width="5" height="8" rx="1.5"/><rect x="9.5" y="6" width="5" height="14" rx="1.5"/><rect x="15.5" y="9.5" width="5" height="10.5" rx="1.5"/>', 'stroke-width="2.2"'),
  perfil: svg('<rect x="4" y="4" width="16" height="17" rx="3"/><circle cx="12" cy="10.5" r="2.8"/><path d="M7.5 17.5c1-2 2.6-3 4.5-3s3.5 1 4.5 3"/>', 'stroke-width="2.2"'),
  pagos: svg('<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10.5h18M7 15h4"/>', 'stroke-width="2.2"'),
  recibo: svg('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>', 'stroke-width="2.2"'),
  campana: svg('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>', 'stroke-width="2.2"'),
  alerta: svg('<path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.5v.01"/>', 'stroke-width="2.4"'),
  info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.8v.01"/>', 'stroke-width="2.4"'),
  reloj: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', 'stroke-width="2.4"'),
  lugar: svg('<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>', 'stroke-width="2.2"'),
  grupo: svg('<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5"/><circle cx="17" cy="9.5" r="2.4"/><path d="M15.5 14.7c2.2.1 4 1.4 4.8 4.3"/>', 'stroke-width="2.2"'),
  ojo: svg('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>', 'stroke-width="2.2"'),
  firma: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>', 'stroke-width="2.2"'),
  mano: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 'stroke-width="2.6"'),
  mas: svg('<path d="M12 5v14M5 12h14"/>', 'stroke-width="3"'),
  enviar: svg('<path d="M4 12l16-8-6 16-2.5-6.5z"/><path d="M11.5 13.5L20 4"/>', 'stroke-width="2.2"'),
  engranaje: svg('<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>', 'stroke-width="2"'),
  salir: svg('<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M10 16l-4-4 4-4M6 12h10"/>', 'stroke-width="2.2"'),
  reiniciar: svg('<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/>', 'stroke-width="2.4"'),
  link: svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>', 'stroke-width="2.2"'),
  edificio: svg('<path d="M4 21V5.5A1.5 1.5 0 0 1 5.5 4h8A1.5 1.5 0 0 1 15 5.5V21M15 9.5h3.5A1.5 1.5 0 0 1 20 11v10M2.5 21h19M8 8h3M8 12h3M8 16h3"/>', 'stroke-width="2.2"')
};

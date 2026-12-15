// PDF mínimo de una página, armado en el navegador (para constancias y adjuntos de ejemplo).
// Texto en Helvetica con codificación WinAnsi, así entran tildes y eñes. Devuelve un data URL.
function esc(t) {
  return String(t).replace(/[\\()]/g, m => '\\' + m).replace(/[^\x20-\xFF]/g, '?');
}
export function pdfSimple(titulo, lineas, pie = '') {
  // Si no entra en una hoja, sigue en la próxima (el título va solo en la primera; el pie, en todas)
  const hojas = [];
  let cuerpo = [`BT /F2 18 Tf 60 770 Td (${esc(titulo)}) Tj ET`], y = 730;
  const cerrar = () => { if (pie) cuerpo.push(`BT /F1 10 Tf 60 60 Td (${esc(pie)}) Tj ET`); hojas.push(cuerpo.join('\n')); };
  for (const l of lineas) {
    if (y < 90) { cerrar(); cuerpo = []; y = 780; }
    if (l === '') { y -= 10; continue; }
    cuerpo.push(`BT /F1 12 Tf 60 ${y} Td (${esc(l)}) Tj ET`);
    y -= 20;
  }
  cerrar();
  // 1 catálogo, 2 páginas, 3 y 4 fuentes, después cada hoja con su contenido
  const n = hojas.length, pag = i => 5 + i * 2;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${hojas.map((_, i) => pag(i) + ' 0 R').join(' ')}] /Count ${n} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
  ];
  hojas.forEach((c, i) => {
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pag(i) + 1} 0 R >>`);
    objs.push(`<< /Length ${c.length} >>\nstream\n${c}\nendstream`);
  });
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return 'data:application/pdf;base64,' + btoa(out);
}

// ---------- Boletín en PDF: el mismo diseño pre armado, una hoja por alumno ----------
// Anchos de Helvetica (por 1000) para cortar el texto en líneas sin pasarse del recuadro.
const ANCHO = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const ancho = (t, tam, negrita = false) => {
  let s = 0;
  for (const ch of String(t).normalize('NFD').replace(/[̀-ͯ]/g, '')) { const c = ch.charCodeAt(0); s += c >= 32 && c <= 126 ? ANCHO[c - 32] : 556; }
  return s * tam / 1000 * (negrita ? 1.07 : 1);
};
function cortar(t, tam, max) {
  const out = []; let l = '';
  for (const p of String(t).split(/\s+/).filter(Boolean)) {
    const c = l ? l + ' ' + p : p;
    if (ancho(c, tam) > max && l) { out.push(l); l = p; } else l = c;
  }
  if (l) out.push(l);
  return out;
}
const col = hex => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map(v => v.toFixed(3)).join(' '); };
// Rectángulo redondeado como trazado
function rr(x, y, w, h, r) {
  const k = r * 0.5523;
  return `${x + r} ${y} m ${x + w - r} ${y} l ${x + w - r + k} ${y} ${x + w} ${y + r - k} ${x + w} ${y + r} c ${x + w} ${y + h - r} l ${x + w} ${y + h - r + k} ${x + w - r + k} ${y + h} ${x + w - r} ${y + h} c ${x + r} ${y + h} l ${x + r - k} ${y + h} ${x} ${y + h - r + k} ${x} ${y + h - r} c ${x} ${y + r} l ${x} ${y + r - k} ${x + r - k} ${y} ${x + r} ${y} c h`;
}
const TONO = { bien: ['#E3F7F1', '#14917A'], info: ['#EFEBFE', '#6A4BD8'], pend: ['#FFF1F1', '#E2683A'] };
// hojas: [{ institucion, titulo, alumno, curso, areas: [{ area, docente, escala, tono, texto }] }]
export function pdfBoletines(hojas) {
  const W = 595, H = 842, M = 56, ANCHO_UTIL = W - 2 * M;
  const T = (x, y, txt, tam, neg, c) => `${col(c)} rg BT /${neg ? 'F2' : 'F1'} ${tam} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${esc(txt)}) Tj ET`;
  const paginas = hojas.map((h, idx) => {
    const o = [];
    let y = H - M;
    // Encabezado: marca amarilla sobre azul, institución y período
    o.push(`${col('#1E2140')} rg ${rr(M, y - 40, 40, 40, 12)} f`);
    o.push(`${col('#FFC83D')} rg ${rr(M + 12, y - 28, 16, 16, 4)} f`);
    o.push(T(M + 54, y - 17, h.institucion, 15, true, '#1E2140'));
    o.push(T(M + 54, y - 34, h.titulo, 11, false, '#6B7090'));
    y -= 78;
    // Alumno y curso
    o.push(T(M, y, h.alumno, 24, true, '#1E2140'));
    const cur = h.curso;
    o.push(T(W - M - ancho(cur, 11, true), y + 2, cur, 11, true, '#6B7090'));
    y -= 26;
    for (const a of h.areas) {
      const lineas = cortar(a.texto || 'Sin cargar', 11.5, ANCHO_UTIL - 32);
      const alto = 16 + 12 + 10 + lineas.length * 16 + 14 + 14;
      y -= alto;
      o.push(`${col('#F5F4F9')} rg ${rr(M, y, ANCHO_UTIL, alto, 16)} f`);
      let ty = y + alto - 16 - 9;
      o.push(T(M + 16, ty, a.area.toUpperCase(), 9, true, '#6B7090'));
      if (a.escala) {
        const [fondo, letra] = TONO[a.tono] || TONO.info;
        const aw = ancho(a.escala, 10, true) + 20;
        o.push(`${col(fondo)} rg ${rr(W - M - 16 - aw, ty - 6, aw, 20, 10)} f`);
        o.push(T(W - M - 16 - aw + 10, ty, a.escala, 10, true, letra));
      }
      ty -= 22;
      for (const l of lineas) { o.push(T(M + 16, ty, l, 11.5, false, '#1E2140')); ty -= 16; }
      o.push(T(M + 16, ty - 2, a.docente, 9, false, '#8A8EA8'));
      y -= 10;
    }
    o.push(T(M, 40, `${h.institucion} · ${h.titulo}`, 8.5, false, '#8A8EA8'));
    const pie = `${idx + 1} de ${hojas.length}`;
    o.push(T(W - M - ancho(pie, 8.5), 40, pie, 8.5, false, '#8A8EA8'));
    return o.join('\n');
  });
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
  ];
  const kids = [];
  for (const c of paginas) {
    const nPag = objs.length + 1, nCont = objs.length + 2;
    kids.push(`${nPag} 0 R`);
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${nCont} 0 R >>`);
    objs.push(`<< /Length ${c.length} >>\nstream\n${c}\nendstream`);
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((ob, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${ob}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return 'data:application/pdf;base64,' + btoa(out);
}

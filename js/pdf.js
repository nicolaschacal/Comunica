// PDF mínimo de una página, armado en el navegador (para constancias y adjuntos de ejemplo).
// Texto en Helvetica con codificación WinAnsi, así entran tildes y eñes. Devuelve un data URL.
function esc(t) {
  return String(t).replace(/[\\()]/g, m => '\\' + m).replace(/[^\x20-\xFF]/g, '?');
}
export function pdfSimple(titulo, lineas, pie = '') {
  const cuerpo = [];
  cuerpo.push(`BT /F2 18 Tf 60 770 Td (${esc(titulo)}) Tj ET`);
  let y = 730;
  for (const l of lineas) {
    if (l === '') { y -= 10; continue; }
    cuerpo.push(`BT /F1 12 Tf 60 ${y} Td (${esc(l)}) Tj ET`);
    y -= 20;
  }
  if (pie) cuerpo.push(`BT /F1 10 Tf 60 60 Td (${esc(pie)}) Tj ET`);
  const contenido = cuerpo.join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`
  ];
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return 'data:application/pdf;base64,' + btoa(out);
}

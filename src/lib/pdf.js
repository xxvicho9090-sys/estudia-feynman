// El lector de PDF es pesado: se carga recién al subir el primer archivo (así la app abre más rápido).
let cargado;
const cargarPdfjs = () => (cargado ||= Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]).then(([pdfjs, w]) => {
  pdfjs.GlobalWorkerOptions.workerSrc = w.default;
  return pdfjs;
}));

// PDF → texto por páginas (reconstruye líneas por la posición vertical).
export async function textoDePdf(file, onPage) {
  const pdfjs = await cargarPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  const paginas = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const content = await page.getTextContent();
    let y = null;
    let linea = '';
    const lineas = [];
    for (const it of content.items) {
      if (!('str' in it)) continue;
      const iy = Math.round(it.transform[5]);
      if (y !== null && Math.abs(iy - y) > 3) { lineas.push(linea.trim()); linea = ''; }
      y = iy;
      linea += it.str + (it.hasEOL ? '\n' : '');
    }
    lineas.push(linea.trim());
    paginas.push(lineas.filter(Boolean).join('\n'));
    page.cleanup();
    onPage?.(n, pdf.numPages);
  }
  await pdf.destroy();
  return paginas;
}

// Trozos de ~maxChars cortando en saltos de línea, para mandarlos a la IA uno por uno.
export function trocear(texto, maxChars = 6000) {
  const trozos = [];
  let actual = '';
  for (const l of texto.split('\n')) {
    if (actual.length + l.length + 1 > maxChars && actual) { trozos.push(actual); actual = ''; }
    actual += (actual ? '\n' : '') + l;
  }
  if (actual.trim()) trozos.push(actual);
  return trozos;
}

// PDF → líneas con su sangría (x del primer trozo), para separar títulos al margen de listas internas (cedularios).
export async function lineasDePdf(file, onPage, lib) {
  lib ||= await cargarPdfjs();
  const data = file instanceof Uint8Array ? file : new Uint8Array(await file.arrayBuffer());
  const pdf = await lib.getDocument({ data, isEvalSupported: false }).promise;
  const out = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const content = await page.getTextContent();
    let y = null;
    let actual = null;
    for (const it of content.items) {
      if (!('str' in it)) continue;
      const iy = Math.round(it.transform[5]);
      if (actual && y !== null && Math.abs(iy - y) > 3) { out.push(actual); actual = null; }
      y = iy;
      if (!actual) { if (!it.str.trim()) continue; actual = { texto: '', x: Math.round(it.transform[4]) }; }
      actual.texto += it.str;
    }
    if (actual) out.push(actual);
    page.cleanup();
    onPage?.(n, pdf.numPages);
  }
  await pdf.destroy();
  return out.map((l) => ({ ...l, texto: l.texto.replace(/\s+/g, ' ').trim() })).filter((l) => l.texto && !/^\d{1,3}$/.test(l.texto)); // sin números de página sueltos
}

// Cedularios: un PDF con preguntas numeradas ya respondidas ("1. Título" + su respuesta debajo).
// Se separan las preguntas de sus respuestas para que la app te las pregunte y te evalúe contra la respuesta del cedulario.
import { nuevoId } from './concepts.js';

// Línea de texto con su sangría (x): los títulos de pregunta van pegados al margen, las listas internas ("1. …") van más adentro.
// lineas: [{ texto, x }] (en orden de lectura, todas las páginas seguidas).
const RX_NUM = /^\s*(\d{1,3})\s*[.)-]\s+(\S.*)$/;
const RX_PREG = /^\s*(?:pregunta|cédula|cedula)\s*(?:n[°ºo.]*\s*)?(\d{1,3})\s*[.:)-]?\s*(.*)$/i;
const RX_SECCION = /^\s*([IVXL]{1,6})\s*[.)-]\s+(\S.*)$/;

export function parsearCedulario(lineas, nombre = 'Cedulario') {
  const ls = lineas.map((l) => (typeof l === 'string' ? { texto: l, x: 0 } : l)).filter((l) => l.texto?.trim());
  const xs = ls.map((l) => l.x).filter((x) => Number.isFinite(x));
  const margen = xs.length ? Math.min(...xs) : 0;
  const alMargen = (l) => !Number.isFinite(l.x) || l.x - margen < 8;

  const preguntas = [];
  let titulo = '';
  let seccion = '';
  let actual = null;
  let esperado = null; // número que debería tener la próxima pregunta
  let tituloAbierto = false; // el título de la pregunta sigue en la línea siguiente

  const cerrar = () => {
    if (actual) { actual.respuesta = unirLineas(actual.respuesta); preguntas.push(actual); }
    actual = null;
  };
  for (const l of ls) {
    const t = l.texto.trim();
    const m = t.match(RX_PREG) || t.match(RX_NUM);
    const n = m ? Number(m[1]) : null;
    const pareceTitulo = m && alMargen(l) && (esperado == null ? n <= 3 : n === esperado || (n > esperado && n <= esperado + 2));
    if (pareceTitulo) {
      cerrar();
      actual = { id: nuevoId(), n, pregunta: m[2].trim(), respuesta: [], seccion };
      esperado = n + 1;
      tituloAbierto = !/[.?!:)]$/.test(m[2].trim()) && m[2].trim().length > 40;
      continue;
    }
    const s = t.match(RX_SECCION);
    if (s && alMargen(l)) { cerrar(); seccion = s[2].replace(/\s*\(preguntas?[^)]*\)\s*$/i, '').trim(); tituloAbierto = false; continue; }
    if (!actual) { if (!titulo) titulo = t; continue; }
    // Títulos largos que siguen en la línea de abajo: "…; características del Derecho del Trabajo;" + "orden público laboral".
    if (tituloAbierto && actual.respuesta.length === 0 && t.length < 90 && /^[a-záéíóúñ"(]/.test(t)) {
      actual.pregunta += ' ' + t;
      tituloAbierto = !/[.?!:)]$/.test(t);
      continue;
    }
    tituloAbierto = false;
    actual.respuesta.push(t);
  }
  cerrar();
  let validas = preguntas.filter((p) => p.pregunta && p.respuesta.length >= 20);
  if (validas.length < 3) { const alt = porSignos(ls); if (alt.length > validas.length) validas = alt; } // sin numeración: cada línea que termina en "?" es una pregunta
  return { id: nuevoId(), nombre: limpiarNombre(nombre), titulo, creado: Date.now(), preguntas: validas.map((p) => ({ ...p, intentos: [] })) };
}

// Une las líneas cortadas por el ancho de la página; deja salto antes de viñetas, listas y después de punto final.
export function unirLineas(lineas) {
  let out = '';
  for (const t of lineas) {
    if (!out) { out = t; continue; }
    const nuevaLinea = /^([•\-–*▪●]|\d{1,2}[.)]\s|[a-z][.)]\s|\(?[ivx]+\)\s)/i.test(t) || /[.:]$/.test(out) && /^[A-ZÁÉÍÓÚÑ¿]/.test(t);
    if (nuevaLinea) out += '\n' + t;
    else if (/[a-záéíóúñ]-$/.test(out)) out = out.slice(0, -1) + t; // palabra cortada con guion
    else out += ' ' + t;
  }
  return out.trim();
}

function porSignos(ls) {
  const out = [];
  let actual = null;
  for (const { texto } of ls) {
    const t = texto.trim();
    if (/\?\s*$/.test(t) && t.length < 260) { if (actual) out.push(actual); actual = { id: nuevoId(), n: out.length + 1, pregunta: t.replace(/^\s*\d{1,3}\s*[.)-]\s*/, ''), respuesta: [], seccion: '' }; continue; }
    if (actual) actual.respuesta.push(t);
  }
  if (actual) out.push(actual);
  return out.map((p) => ({ ...p, respuesta: unirLineas(p.respuesta) })).filter((p) => p.respuesta.length >= 20);
}

const limpiarNombre = (n) => String(n).replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').trim() || 'Cedulario';

// Enunciado listo para preguntar: si el título ya es una pregunta se deja; si es un tema, se pide explicarlo.
export function enunciado(p) {
  const t = p.pregunta.trim();
  if (/[?¿]/.test(t) || /^(explique|explica|defina|define|señale|indique|analice|distinga|compare|qué|cuál|cómo|por qué)/i.test(t)) return t;
  return `Explica: ${t.replace(/[.;:]$/, '')}.`;
}

// ---- Progreso y orden de repaso ----
export const ultimaNota = (p) => (p.intentos?.length ? p.intentos[p.intentos.length - 1].nota : null);

export function resumen(ced) {
  const ps = ced.preguntas;
  const notas = ps.map(ultimaNota).filter((x) => x != null);
  return {
    total: ps.length,
    respondidas: notas.length,
    aprobadas: notas.filter((x) => x >= 4).length,
    debiles: notas.filter((x) => x < 4).length,
    promedio: notas.length ? Math.round((notas.reduce((a, b) => a + b, 0) / notas.length) * 10) / 10 : null,
  };
}

// Prioridad de repaso (menor = antes): nunca respondidas, luego notas bajas, luego las que hace más tiempo no ves.
// Una pregunta respondida hace poco con buena nota se deja para el final (repaso espaciado simple).
export function prioridad(p, ahora = Date.now()) {
  const nota = ultimaNota(p);
  if (nota == null) return 0;
  const ult = p.intentos[p.intentos.length - 1].fecha || 0;
  const dias = (ahora - ult) / 864e5;
  const intervalo = nota >= 6 ? 4 : nota >= 5 ? 2 : nota >= 4 ? 1 : 0; // días que "aguanta" según qué tan bien te fue
  return 1 + nota - Math.min(dias / Math.max(intervalo, 0.25), 3);
}

// Arma la ronda: modo 'repaso' (lo que más necesitas), 'azar', 'orden' o 'debiles' (solo las con nota < 4).
export function armarRonda(ced, { modo = 'repaso', n = 10, seccion = '', rand = Math.random } = {}) {
  let ps = ced.preguntas.filter((p) => !seccion || p.seccion === seccion);
  if (modo === 'debiles') ps = ps.filter((p) => { const x = ultimaNota(p); return x != null && x < 4; });
  if (modo === 'orden') return ps.slice(0, n).map((p) => p.id);
  const barajadas = ps.map((p) => ({ p, r: rand() }));
  if (modo === 'azar') return barajadas.sort((a, b) => a.r - b.r).slice(0, n).map((x) => x.p.id);
  return barajadas.sort((a, b) => prioridad(a.p) - prioridad(b.p) || a.r - b.r).slice(0, n).map((x) => x.p.id);
}

export const secciones = (ced) => [...new Set(ced.preguntas.map((p) => p.seccion).filter(Boolean))];

// Autoevaluación sin IA: "lo sabía / más o menos / no lo sabía" → nota.
export const AUTO = { si: 6.5, medio: 4.5, no: 2 };

// "reemplaza": la nota de la IA corrige la nota rápida recién puesta (no cuenta como otro intento).
export function registrarIntento(ced, preguntaId, { reemplaza, ...intento }) {
  return { ...ced, usado: Date.now(), preguntas: ced.preguntas.map((p) => {
    if (p.id !== preguntaId) return p;
    const prev = p.intentos || [];
    const base = reemplaza && prev.length ? prev.slice(0, -1) : prev;
    return { ...p, intentos: [...base, { fecha: Date.now(), ...intento }].slice(-10) };
  }) };
}

export const reiniciarProgreso = (ced) => ({ ...ced, preguntas: ced.preguntas.map((p) => ({ ...p, intentos: [] })) });

// ---- Corrección instantánea (sin IA) ----
// Parte la respuesta del cedulario en ideas (frases y viñetas) y mira cuántas palabras clave de cada una dijiste.
// Es aproximada, pero sale al instante; la IA la afina después si está disponible.
const VACIAS = new Set('para como entre sobre desde hasta donde cuando porque aunque tambien siempre puede pueden debe deben tiene tienen sera seran esta estan este estos estas esas esos otra otras otro otros cada todo todos toda todas mismo misma dentro fuera segun mediante durante antes despues ademas solo sino ellos ellas parte caso casos forma tipo cual cuales quien quienes dicho dicha hace hacer sobre trabajo trabajador trabajadores empleador'.split(' '));
const sinTildes = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const raiz = (w) => w.slice(0, 6);
export const claves = (t) => [...new Set(sinTildes(t).match(/[a-zñ]{5,}/g)?.filter((w) => !VACIAS.has(w)).map(raiz) || [])];

export function ideasDe(respuesta, max = 6) {
  const trozos = respuesta.split(/\n|(?<=[.;])\s+(?=[A-ZÁÉÍÓÚÑ(])/).map((t) => t.replace(/^[•\-–*▪●\d.)\s]+/, '').trim()).filter((t) => claves(t).length >= 2);
  if (trozos.length <= max) return trozos;
  // Muchas frases: se juntan en grupos seguidos para no pasar de "max" ideas.
  const tam = Math.ceil(trozos.length / max);
  const out = [];
  for (let i = 0; i < trozos.length; i += tam) out.push(trozos.slice(i, i + tam).join(' '));
  return out;
}

const corto = (t, n = 70) => (t.length > n ? t.slice(0, n).replace(/\s+\S*$/, '') + '…' : t);

export function corregirRapido(respuesta, dicho) {
  const mias = new Set(claves(dicho));
  const ideas = ideasDe(respuesta).map((t) => {
    const ks = claves(t);
    const hits = ks.filter((k) => mias.has(k)).length;
    const tengo = hits / ks.length;
    const estado = tengo >= 0.45 && hits >= 2 ? 'bien' : tengo >= 0.2 ? 'parcial' : 'falta';
    return { idea: corto(t), estado, comentario: estado === 'bien' ? '' : corto(t, 140) };
  });
  return { ideas, resumen: '', rapida: true };
}

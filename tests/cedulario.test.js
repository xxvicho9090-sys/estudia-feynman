import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsearCedulario, unirLineas, enunciado, armarRonda, registrarIntento, resumen, prioridad } from '../src/lib/cedulario.js';

const L = (texto, x = 85) => ({ texto, x });
const relleno = 'texto de respuesta suficientemente largo para contar';

test('cedulario: títulos al margen son preguntas; listas internas con sangría no', () => {
  const c = parsearCedulario([
    L('Cedulario de prueba'), L('I. Primera parte (Preguntas 1–3)'),
    L('1. Concepto de contrato'), L(relleno),
    L('2. Principios y sus funciones'), L('Los principios son:'), L('1. Protector.', 103), L('3. Razonabilidad.', 103), L(relleno),
    L('3. Principio de continuidad'), L(relleno),
  ], 'Mi_cedulario.pdf');
  assert.equal(c.nombre, 'Mi cedulario');
  assert.deepEqual(c.preguntas.map((p) => p.n), [1, 2, 3]);
  assert.equal(c.preguntas[0].seccion, 'Primera parte');
  assert.match(c.preguntas[1].respuesta, /Protector/);
});

test('cedulario: sin x, la numeración secuencial evita confundir listas con preguntas', () => {
  const c = parsearCedulario(['1. Tema uno', relleno, '1. ítem', '2. Tema dos', relleno].map((t) => ({ texto: t })));
  assert.deepEqual(c.preguntas.map((p) => p.pregunta), ['Tema uno', 'Tema dos']);
});

test('cedulario: sin numeración usa las líneas con signo de pregunta', () => {
  const c = parsearCedulario(['¿Qué es el feriado?', relleno, '¿Qué es la jornada?', relleno, '¿Qué es el fuero?', relleno]);
  assert.equal(c.preguntas.length, 3);
  assert.equal(enunciado(c.preguntas[0]), '¿Qué es el feriado?');
});

test('unirLineas junta renglones cortados y respeta viñetas', () => {
  assert.equal(unirLineas(['El contrato es', 'consensual.', '• Regla uno', 'sigue', 'Final.']), 'El contrato es consensual.\n• Regla uno sigue Final.');
  assert.equal(unirLineas(['subordi-', 'nación']), 'subordinación');
});

test('enunciado convierte un tema en instrucción', () => {
  assert.equal(enunciado({ pregunta: 'Contrato indefinido' }), 'Explica: Contrato indefinido.');
});

test('repaso: primero las no respondidas, después las de nota baja', () => {
  let c = parsearCedulario([1, 2, 3].flatMap((n) => [L(`${n}. Tema ${n}`), L(relleno)]));
  const [a, b] = c.preguntas;
  c = registrarIntento(c, a.id, { nota: 6.8 });
  c = registrarIntento(c, b.id, { nota: 2.5 });
  const ronda = armarRonda(c, { n: 3 });
  assert.equal(ronda[0], c.preguntas[2].id);
  assert.equal(ronda[1], b.id);
  assert.ok(prioridad(c.preguntas[0]) > prioridad(c.preguntas[1]));
  assert.deepEqual(armarRonda(c, { modo: 'debiles' }), [b.id]);
  const r = resumen(c);
  assert.equal(r.respondidas, 2); assert.equal(r.aprobadas, 1); assert.equal(r.promedio, 4.7);
});

test('corrección rápida: reconoce las ideas dichas con otras palabras parecidas', async () => {
  const { corregirRapido } = await import('../src/lib/cedulario.js');
  const ref = 'El contrato es consensual y se perfecciona por el solo consentimiento. Debe escriturarse dentro de quince días. La falta de escrituración se sanciona con multa administrativa.';
  const r = corregirRapido(ref, 'Es consensual, se perfecciona con el consentimiento de las partes y si no se escritura hay multa administrativa');
  assert.equal(r.ideas.length, 3);
  assert.equal(r.ideas[0].estado, 'bien');
  assert.notEqual(r.ideas[1].estado, 'bien');
  assert.equal(r.ideas[2].estado, 'bien');
});

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { construirAnalisis } from '../lib/analisis.js';
import { armarLeccion, conPreludio, familiaApertura, resumir } from '../lib/panel.js';
import { dominado, pendientes, programar } from '../lib/repaso.js';

const DIA = 86_400_000;
const crudos = JSON.parse(await readFile(new URL('datos/demo.json', import.meta.url), 'utf8'));
const analisis = crudos.map(({ partida, evaluaciones }) => construirAnalisis(partida, evaluaciones));

test('el panel cuadra con las partidas', () => {
  const panel = resumir('demo', analisis, {}, 0);
  const errores = analisis.flatMap((partida) => partida.errores);
  assert.deepEqual(panel.marca, { ganadas: 1, tablas: 0, perdidas: 3 });
  assert.equal(panel.rating, 1198);
  assert.equal(panel.fugas.reduce((suma, { veces }) => suma + veces, 0), errores.length);
  assert.deepEqual(panel.fugas.map(({ costo }) => costo), panel.fugas.map(({ costo }) => costo).toSorted((a, b) => b - a));
  assert.equal(panel.partidas[0].rival, 'rival_cuatro');
  assert.ok(!('cambio' in panel.fugas[0]));
});

test('las fugas cuentan hechos, sin declarar tendencias con tan pocas partidas', async () => {
  const codigo = await readFile(new URL('../publico/js/panel.js', import.meta.url), 'utf8');
  assert.doesNotMatch(codigo, /getting worse|improving|steady/);
});

test('un usuario sin partidas recibe un panel vacío', () => {
  assert.deepEqual(resumir('nadie', [], {}, 0), { usuario: 'nadie', partidas: [] });
  assert.equal(armarLeccion([], {}, ''), null);
});

test('la lección usa la fuga principal y el preludio llega justo a la posición', () => {
  const leccion = armarLeccion(analisis, {}, '');
  assert.equal(leccion.tema, resumir('demo', analisis, {}, 0).fugas[0].tema);
  for (const ejercicio of conPreludio(leccion.ejercicios, analisis)) {
    assert.equal(ejercicio.preludio.at(-1).fen, ejercicio.antes);
    assert.ok(ejercicio.aceptadas.includes(ejercicio.ideal[0].uci));
    assert.ok(!ejercicio.aceptadas.includes(ejercicio.uci));
  }
});

test('el repaso espacia los aciertos y regresa los fallos', () => {
  let ficha = programar(undefined, true, 0);
  assert.equal(ficha.proxima, DIA);
  ficha = programar(ficha, true, DIA);
  assert.equal(ficha.proxima, 4 * DIA);
  const fallada = programar(ficha, false, 4 * DIA);
  assert.deepEqual([fallada.caja, fallada.proxima, fallada.aciertos, fallada.fallos], [0, 4 * DIA, 2, 1]);
  for (let i = 0; i < 10; i += 1) ficha = programar(ficha, true, ficha.proxima);
  assert.equal(programar(ficha, true, ficha.proxima).proxima - ficha.proxima, 35 * DIA);
  assert.ok(dominado(ficha) && !dominado(fallada) && !dominado(undefined));
});

test('repetir la lección el mismo día no adelanta el repaso', () => {
  const primera = programar(undefined, true, 0);
  const repetida = programar(programar(primera, true, 10), true, 20);
  assert.deepEqual([repetida.caja, repetida.proxima, repetida.aciertos], [1, DIA, 3]);
});

test('la sesión de repaso tiene un tope de diez', () => {
  const errores = Array.from({ length: 30 }, (_, n) => ({ id: `e${n}`, perdida: 20 }));
  const fichas = Object.fromEntries(errores.map(({ id }) => [id, { proxima: 0 }]));
  assert.equal(pendientes(errores, fichas, 1).length, 10);
});

test('primero lo vencido, luego lo más caro sin ver', () => {
  const errores = [{ id: 'a', perdida: 10 }, { id: 'b', perdida: 40 }, { id: 'c', perdida: 20 }, { id: 'd', perdida: 30 }];
  const fichas = { a: { proxima: 5 }, d: { proxima: 50 } };
  assert.deepEqual(pendientes(errores, fichas, 10).map(({ id }) => id), ['a', 'b', 'c']);
  assert.deepEqual(pendientes(errores, fichas, 10, 1).map(({ id }) => id), ['a', 'b']);
});

test('agrupa variantes de una misma apertura', () => {
  assert.equal(familiaApertura('Sicilian Defense Najdorf Variation'), 'Sicilian Defense');
  assert.equal(familiaApertura('Sin clasificar'), 'Sin clasificar');
});

test('el ejercicio nunca acepta la jugada marcada como error', () => {
  const { partida, evaluaciones } = structuredClone(crudos.find((crudo) => construirAnalisis(crudo.partida, crudo.evaluaciones).errores.length));
  const [{ n, uci }] = construirAnalisis(partida, evaluaciones).errores;
  evaluaciones[n][1] = { ...evaluaciones[n][0], pv: [uci] };
  const error = construirAnalisis(partida, evaluaciones).errores.find((candidato) => candidato.n === n);
  assert.ok(error.aceptadas.length > 0 && !error.aceptadas.includes(uci));
});

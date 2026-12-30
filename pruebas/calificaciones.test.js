import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { clasificar, construirAnalisis } from '../lib/analisis.js';
import { Chess } from 'chess.js';
import { trazarFlecha } from '../publico/js/flechas.js';
import { CLASES } from '../publico/js/insignias.js';
import { JUEGOS, leerJuego } from '../publico/js/juegos.js';

const jugada = (perdida, probDespues = 50, esMejor = false) => ({ perdida, probDespues, esMejor });

test('cada pérdida recibe su calificación', () => {
  const casos = [[0, 'excelente'], [1.9, 'excelente'], [2, 'buena'], [4.9, 'buena'], [5, 'imprecision'], [10, 'error'], [15, 'grave']];
  for (const [perdida, clase] of casos) assert.equal(clasificar(jugada(perdida)), clase, `${perdida}`);
  assert.equal(clasificar(jugada(0, 50, true)), 'mejor');
  assert.equal(clasificar(jugada(0, 50, true), { destacada: true }), 'gran');
});

test('omisión: el rival falló, no se aprovechó y la partida sigue pareja', () => {
  assert.equal(clasificar(jugada(20, 50), { regalo: 20 }), 'omision');
  assert.equal(clasificar(jugada(20, 30), { regalo: 20 }), 'grave');
  assert.equal(clasificar(jugada(20, 50), { regalo: 4 }), 'grave');
});

test('las jugadas de ambos lados tienen una calificación con insignia', async () => {
  const crudos = JSON.parse(await readFile(new URL('datos/demo.json', import.meta.url), 'utf8'));
  for (const { partida, evaluaciones } of crudos) {
    const { jugadas, errores } = construirAnalisis(partida, evaluaciones);
    for (const { clase } of jugadas) assert.ok(CLASES[clase], clase);
    for (const { n, clase } of errores) assert.equal(clase, jugadas[n].clase);
  }
});

test('la flecha es recta salvo en el salto de caballo, que dobla en L', () => {
  assert.equal(trazarFlecha([0.5, 0.5], [0.5, 4.5]).linea.match(/L/g).length, 1);
  assert.equal(trazarFlecha([0.5, 0.5], [3.5, 3.5]).linea.match(/L/g).length, 1);
  assert.match(trazarFlecha([6.5, 7.5], [5.5, 5.5]).linea, /L6\.5 5\.5L/);
  assert.match(trazarFlecha([2.5, 2.5], [0.5, 1.5]).linea, /L0\.5 2\.5L/);
});

test('las partidas de la portada son legales, terminan en mate y muestran los íconos pedidos', () => {
  const vistas = new Set();
  for (const juego of JUEGOS) {
    const { pasos } = leerJuego(juego, Chess);
    assert.ok(new Chess(pasos.at(-1).fen).isCheckmate(), juego.nombre);
    for (const { clase } of pasos) vistas.add(clase);
  }
  for (const clase of ['gran', 'mejor', 'excelente', 'grave']) assert.ok(vistas.has(clase), clase);
  for (const clase of vistas) assert.ok(CLASES[clase], clase);
});

test('el rojo del tablero queda para los errores: los movimientos se resaltan en amarillo', async () => {
  const estilo = await readFile(new URL('../publico/estilo.css', import.meta.url), 'utf8');
  for (const nombre of ['ultima', 'elegida', 'meta', 'pista']) {
    const reglas = estilo.split('\n').filter((renglon) => new RegExp(`\\.${nombre} \\{`).test(renglon));
    assert.equal(reglas.length, 1, nombre);
    assert.match(reglas[0], /var\(--resalte\)/, nombre);
  }
});

test('el peón parpadea, mira a los lados y brinca, salvo si se pidió menos movimiento', async () => {
  const estilo = await readFile(new URL('../publico/estilo.css', import.meta.url), 'utf8');
  for (const nombre of ['parpadeo', 'mirada', 'brinco']) {
    assert.match(estilo, new RegExp(`animation: ${nombre} `), nombre);
    assert.match(estilo, new RegExp(`@keyframes ${nombre} `), nombre);
  }
  assert.match(estilo, /prefers-reduced-motion: reduce\) \{[^}]*animation: none !important/);
});

test('My stats dice de quién es el análisis', async () => {
  const codigo = await readFile(new URL('../publico/js/panel.js', import.meta.url), 'utf8');
  assert.match(codigo, /'My stats'\), h\('p', \{ class: 'de-quien' \}, panel\.usuario\)/);
});

test('el ícono de la pestaña usa el verde del tablero', async () => {
  const [icono, estilo] = await Promise.all(['icono.svg', 'estilo.css'].map((nombre) => readFile(new URL(`../publico/${nombre}`, import.meta.url), 'utf8')));
  const [, verde] = estilo.match(/--oscura: (#[0-9a-f]{6})/);
  assert.ok(icono.includes(`fill="${verde}"`));
});

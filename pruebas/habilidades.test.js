import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { comparar, medirHabilidades } from '../lib/habilidades.js';

const partida = (errores = [], { jugadas = 20, fase = 'medio' } = {}) => ({
  url: 'https://www.chess.com/game/live/1', color: 'w', errores, jugadas: Array.from({ length: jugadas * 2 }, (_, n) => ({ color: n % 2 ? 'b' : 'w', fase })),
});
const varias = (cuantas, ...resto) => Array.from({ length: cuantas }, () => partida(...resto));
const ver = (partidas, ritmo = 'rápida', rating = 409) => Object.fromEntries(medirHabilidades(partidas, ritmo, rating).lista.map((habilidad) => [habilidad.clave, habilidad]));

test('solo afirma una diferencia cuando es clara', () => {
  assert.equal(comparar(6, 29, 72, 200), 'normal');
  assert.equal(comparar(1, 29, 72, 200), 'mejor');
  assert.equal(comparar(25, 29, 72, 200), 'peor');
  assert.equal(comparar(0, 9, 72, 200), 'pocas');
  assert.equal(comparar(0, 20, 0, 200), 'normal');
});

test('cuenta partidas con falla, no errores, e ignora las muy cortas', () => {
  const colgada = { tema: 'colgada', fase: 'apertura' };
  const { atencion, apertura, tactica } = ver([partida([colgada, colgada]), ...varias(3), partida([colgada], { jugadas: 9 })]);
  assert.deepEqual([atencion.fallidas, atencion.partidas, atencion.porcentaje], [1, 4, 25]);
  assert.deepEqual([apertura.fallidas, tactica.fallidas], [1, 0]);
});

test('compara con el rango propio y el siguiente, y el final va sin comparación', () => {
  const partidas = varias(12, [], { fase: 'final' });
  assert.deepEqual(medirHabilidades(partidas, 'rápida', 409).rangos, ['300–499', '500–699']);
  assert.deepEqual(medirHabilidades(partidas, 'rápida', 500).rangos, ['500–699', '700–899']);
  assert.deepEqual(medirHabilidades(partidas, 'rápida', 1500).rangos, ['1200–1599']);
  const { atencion, final } = ver(partidas);
  assert.equal(atencion.otros.length, 2);
  assert.deepEqual([final.partidas, final.otros, final.veredicto], [12, [], null]);
  assert.equal(ver(varias(12)).final.porcentaje, null);
});

test('sin un rango medido no hay comparación', () => {
  for (const [ritmo, rating] of [['blitz', 409], ['rápida', 250], ['rápida', 1600], ['rápida', null]]) {
    const { rangos, lista } = medirHabilidades(varias(12), ritmo, rating);
    assert.deepEqual([rangos, lista.map(({ veredicto }) => veredicto)], [[], [null, null, null, null]]);
  }
});

test('un rating de otro sitio no se compara con los rangos de Chess.com', () => {
  for (const url of [null, 'https://lichess.org/abcd1234', 'https://lichess.org/?x=https://www.chess.com/']) {
    assert.deepEqual(medirHabilidades([...varias(12), { ...partida(), url }], 'rápida', 950).rangos, []);
  }
});

test('los rangos guardan solo promedios', async () => {
  const codigo = await readFile(new URL('../lib/habilidades.js', import.meta.url), 'utf8');
  assert.doesNotMatch(codigo, /game\/live|username|rival/);
});

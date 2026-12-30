import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Chess } from 'chess.js';
import { armarMision, armarPractica } from '../lib/mision.js';
import { recorrerLinea } from '../lib/notacion.js';
import { FRASE_DEL_MODO, modoDeColgar, patronDe } from '../lib/patrones.js';
import { motivo, saludo } from '../publico/js/frases.js';

const modo = (antes, mia, suya) => {
  const [jugada, golpe] = recorrerLinea(antes, [mia, suya]);
  return modoDeColgar({ antes, jugada, golpe, color: new Chess(antes).turn() });
};
const colgada = (n, extra = {}) => ({ id: `p${n}-0`, partida: `p${n}`, tema: 'colgada', perdida: 20 + n, gastado: 20, apuro: false, detalle: { modo: null, pieza: 'p' }, ...extra });
const con = (cuantas, total, extra) => Array.from({ length: total }, (_, n) => colgada(n, n < cuantas ? extra : {}));

test('reconoce cómo se colgó la pieza', () => {
  assert.equal(modo('3rk3/8/8/8/8/8/5K2/7Q w - - 0 1', 'h1d1', 'd8d1'), 'entregada');
  assert.equal(modo('3rk3/8/8/8/3N4/8/7P/4K3 w - - 0 1', 'h2h3', 'd8d4'), 'amenazada');
  assert.equal(modo('4k3/8/8/2p5/3N4/4P3/7P/4K3 w - - 0 1', 'h2h3', 'c5d4'), 'amenazada');
  assert.equal(modo('3rk3/8/8/8/3R4/4B3/8/4K3 w - - 0 1', 'e3f2', 'd8d4'), null);
  assert.equal(modo('3rk3/8/8/8/3R4/4K3/8/8 w - - 0 1', 'e3e2', 'd8d4'), 'sin_guardia');
  assert.equal(modo('3rk3/8/3P4/8/3N4/8/8/4K3 w - - 0 1', 'd6d7', 'd8d7'), 'entregada');
  assert.equal(modo('4k3/8/5b2/4P3/3N4/8/8/4K3 w - - 0 1', 'e5e6', 'f6d4'), 'linea_abierta');
  assert.equal(modo('8/8/8/3k4/3R4/4B3/8/4K3 w - - 0 1', 'e3h6', 'd5d4'), 'sin_guardia');
  assert.notEqual(modo('3k4/8/8/2b5/3N4/4K3/8/3R4 w - - 0 1', 'd1h1', 'c5d4'), null);
  assert.equal(modo('4k3/4r3/8/8/N3R3/3K4/8/8 w - - 0 1', 'd3d2', 'e7e4'), 'sin_guardia');
});

test('el tip cuenta lo que más se repite y calla si no hay un patrón', () => {
  assert.equal(patronDe(con(7, 14, { gastado: 4 })).dato, 'You hung 7 of 14 pieces in under 5 seconds.');
  assert.equal(patronDe(con(6, 10, { detalle: { modo: 'amenazada', pieza: 'b' } })).dato, '6 of your 10 hung pieces were already under attack.');
  assert.equal(patronDe(con(5, 10, { detalle: { modo: null, pieza: 'q' } })).dato, '5 of your 10 hung pieces were queens.');
  assert.equal(patronDe(con(2, 4, { gastado: 1 })), null);
  assert.equal(patronDe(con(3, 10, { gastado: 1 })), null);
  assert.equal(patronDe(con(5, 5, { gastado: 1, apuro: true })), null);
  assert.equal(patronDe(con(5, 5, { gastado: null })), null);
  assert.equal(patronDe([]), null);
});

test('la misión y la práctica usan el patrón, y no cambia mientras está en curso', () => {
  const partida = (n, error) => ({ id: `p${n}`, fecha: n, color: 'w', rival: 'r', resultado: 0, jugadas: Array.from({ length: 12 }, () => ({ color: 'w', fase: 'medio' })), errores: error ? [error] : [] });
  const analisis = [1, 2, 3, 4, 5, 6].map((n) => partida(n, colgada(n, n <= 3 ? { gastado: 2 } : {})));
  const mision = armarMision(analisis, null, {});
  assert.equal(mision.dato, 'You hung 3 of 6 pieces in under 5 seconds.');
  assert.equal(mision.ejemplo, 'p3-0');
  const practica = armarPractica(analisis, null, {});
  assert.deepEqual(practica.ejercicios.map(({ id }) => id), ['p3-0', 'p2-0', 'p1-0']);
  assert.equal(practica.regla, mision.regla);
  const despues = [...analisis, ...[11, 12, 13, 14, 15, 16].map((n) => partida(n, colgada(n)))];
  assert.equal(armarMision(despues, { actual: { tema: 'colgada', desde: 10 }, logros: [] }, {}).regla, mision.regla);
});

test('después de superar la misión, el tip y el ejemplo salen de la recaída', () => {
  const partida = (n, error) => ({ id: `p${n}`, fecha: n, color: 'w', rival: 'r', resultado: 0, jugadas: [], errores: error ? [error] : [] });
  const viejas = [1, 2, 3, 4].map((n) => partida(n, colgada(n, { gastado: 2, perdida: 90 })));
  const nuevas = [21, 22].map((n) => partida(n, colgada(n, { gastado: 40 })));
  const { tema, dato, ejemplo } = armarMision([...viejas, ...nuevas], { actual: null, logros: [{ tema: 'colgada', fecha: 15 }] }, {});
  assert.deepEqual([tema, dato, ejemplo], ['colgada', null, 'p22-0']);
});

test('los tips personales caben en 12 palabras', () => {
  const casos = [{ gastado: 1 }, ...Object.keys(FRASE_DEL_MODO).map((nombre) => ({ detalle: { modo: nombre, pieza: 'p' } })), ...['n', 'b', 'r', 'q'].map((pieza) => ({ detalle: { modo: null, pieza } }))];
  for (const extra of casos) {
    const { dato, regla } = patronDe(con(20, 30, extra));
    const dichos = [dato, regla, saludo({ etapa: 'practica', dato }), motivo({ decisivas: 12, derrotas: 15 })];
    for (const texto of dichos) assert.ok(texto.split(/\s+/).length <= 12, texto);
  }
  for (const frase of Object.values(FRASE_DEL_MODO)) assert.ok(`Black takes your knight. ${frase}`.split(/\s+/).length <= 12, frase);
});

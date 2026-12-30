import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { Almacen } from '../lib/almacen.js';
import { Finales, LIMITE_RENDICIONES, candidatas, probabilidadPropia, resumirFinales } from '../lib/finales.js';

const BLANCAS = '6k1/5ppp/8/8/8/8/5PPP/3QR1K1 w - - 0 30';
const NEGRAS = '6k1/5ppp/8/8/8/8/5PPP/3QR1K1 b - - 0 30';

let datos;
before(async () => { datos = await mkdtemp(join(tmpdir(), 'mychess-finales-')); });
after(() => rm(datos, { recursive: true }));

const partida = (n, cambios = {}) => ({
  url: `https://www.chess.com/game/live/${n}`, fecha: n * 1000, color: 'w', rival: `rival_${n}`,
  resultado: 0, final: 'resigned', jugadas: 40, fen: BLANCAS, previa: null, ...cambios,
});

function motorFalso({ cp = 0, falla = false } = {}) {
  const pedidas = [];
  return {
    pedidas,
    async analizar(fen) {
      pedidas.push(fen);
      if (falla) throw new Error('The engine stopped');
      return [{ cp, mate: null, pv: [] }];
    },
  };
}

const armar = (carpeta, motor, reloj) => new Finales({ almacen: new Almacen(join(datos, carpeta)), motor, reloj });

test('la probabilidad es la tuya aunque le toque mover al rival', () => {
  const linea = { cp: null, mate: 3 };
  assert.equal(probabilidadPropia(linea, BLANCAS, 'w'), 100);
  assert.equal(probabilidadPropia(linea, NEGRAS, 'w'), 0);
});

test('cuenta cómo terminan las derrotas e ignora las partidas muy cortas', () => {
  const resumen = resumirFinales([
    partida(1), partida(2, { final: 'checkmated' }), partida(3, { final: 'timeout' }), partida(4, { final: 'abandoned' }),
    partida(5, { jugadas: 9 }), partida(6, { resultado: 1 }), partida(7, { resultado: 0.5, final: 'agreed' }),
  ], {});
  assert.equal(resumen.derrotas, 4);
  assert.deepEqual(resumen.motivos, { resigned: 1, checkmated: 1, timeout: 1, abandoned: 1 });
});

test('solo evalúa rendiciones y ahogados, hasta el límite y empezando por lo reciente', () => {
  const muchas = Array.from({ length: LIMITE_RENDICIONES + 5 }, (_, n) => partida(n + 1));
  const lista = candidatas([...muchas, partida(900, { final: 'checkmated' }), partida(901, { resultado: 0.5, final: 'stalemate', previa: NEGRAS })]);
  assert.equal(lista.length, LIMITE_RENDICIONES + 1);
  assert.equal(lista[0].url, partida(LIMITE_RENDICIONES + 5).url);
  assert.equal(lista.at(-1).fen, NEGRAS);
  assert.equal(resumirFinales(muchas, {}).rendiciones.total, LIMITE_RENDICIONES + 5);
});

test('«sin ir perdiendo» exige 50%; muestra tres, las mejores y a igualdad las recientes', () => {
  const partidas = [1, 2, 3, 4, 5].map((n) => partida(n));
  const probabilidades = Object.fromEntries(partidas.map(({ url }, i) => [url, [90, 49.9, 50, 90, 55][i]]));
  const { sinPerder } = resumirFinales(partidas, probabilidades);
  assert.equal(sinPerder.cuantas, 4);
  assert.deepEqual(sinPerder.muestras.map(({ rival }) => rival), ['rival_4', 'rival_1', 'rival_5']);
});

test('un ahogado solo cuenta si ibas ganando claramente', () => {
  const tablas = { resultado: 0.5, final: 'stalemate', previa: BLANCAS };
  const partidas = [partida(1, tablas), partida(2, tablas)];
  const { ahogados } = resumirFinales(partidas, { [partidas[0].url]: 80, [partidas[1].url]: 79 });
  assert.deepEqual(ahogados, { cuantas: 1, url: partidas[0].url });
});

test('responde sin esperar, no duplica trabajo y no vuelve a evaluar', async () => {
  const motor = motorFalso();
  const finales = armar('uno', motor);
  const partidas = [1, 2, 3, 4, 5, 6, 7].map((n) => partida(n));
  const [primera, segunda] = await Promise.all([finales.ver('Demo', partidas), finales.ver('demo', partidas)]);
  assert.equal(primera.pendientes, 7);
  assert.equal(segunda.pendientes, 7);
  await finales.trabajos.get('demo');
  assert.equal(motor.pedidas.length, 7);
  const lista = await finales.ver('demo', partidas);
  assert.equal(lista.pendientes, 0);
  assert.equal(lista.sinPerder.cuantas, 7);
  const otroMotor = motorFalso();
  assert.equal((await armar('uno', otroMotor).ver('demo', partidas)).pendientes, 0);
  assert.equal(otroMotor.pedidas.length, 0);
});

test('si el motor falla, deja de insistir y lo intenta más tarde', async () => {
  let ahora = 0;
  const motor = motorFalso({ falla: true });
  const finales = armar('dos', motor, () => ahora);
  const partidas = [1, 2, 3, 4, 5, 6, 7].map((n) => partida(n));
  await finales.ver('demo', partidas);
  await finales.trabajos.get('demo');
  assert.equal(motor.pedidas.length, 3);
  const despues = await finales.ver('demo', partidas);
  assert.equal(despues.pendientes, 0);
  assert.equal(despues.rendiciones.revisadas, 0);
  assert.equal(finales.trabajos.size, 0);
  ahora = 200_000;
  assert.equal((await finales.ver('demo', partidas)).pendientes, 7);
  await finales.trabajos.get('demo');
});

test('lo guardado de partidas que ya salieron del límite no entra en las cuentas', () => {
  const partidas = Array.from({ length: LIMITE_RENDICIONES + 5 }, (_, n) => partida(n + 1));
  const probabilidades = Object.fromEntries(partidas.map(({ url }) => [url, 90]));
  const { rendiciones, sinPerder } = resumirFinales(partidas, probabilidades);
  assert.equal(rendiciones.revisadas, LIMITE_RENDICIONES);
  assert.equal(sinPerder.cuantas, LIMITE_RENDICIONES);
});

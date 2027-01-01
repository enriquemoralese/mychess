import assert from 'node:assert/strict';
import { test } from 'node:test';
import { descargarPartidas } from '../lib/chesscom.js';
import { ErrorSitio } from '../lib/descarga.js';
import { usuarioValido } from '../lib/sitios.js';

const juego = (id, rules = 'chess') => ({ url: id, rules, pgn: 'x' });
const MESES = {
  archives: ['https://api.chess.com/pub/player/a/games/2026/10', 'https://api.chess.com/pub/player/a/games/2026/11', 'https://api.chess.com/pub/player/a/games/2026/12'],
};

function servicio(respuestas) {
  const pedidas = [];
  let activas = 0;
  const buscar = async (url, opciones) => {
    activas += 1;
    assert.equal(activas, 1, 'las consultas van en serie');
    assert.match(opciones.headers['User-Agent'], /mychess/);
    pedidas.push(url.split('/games/')[1]);
    await new Promise((resolver) => setTimeout(resolver, 2));
    activas -= 1;
    return Response.json(respuestas[url.split('/games/')[1]]);
  };
  return { buscar, pedidas };
}

test('baja de lo más reciente a lo más viejo y se detiene al completar', async () => {
  const { buscar, pedidas } = servicio({ archives: MESES, '2026/12': { games: [juego('1'), juego('2')] }, '2026/11': { games: [juego('3'), juego('4', 'chess960'), juego('5')] } });
  const partidas = await descargarPartidas('A', 3, buscar);
  assert.deepEqual(partidas.map(({ url }) => url), ['2', '1', '5']);
  assert.deepEqual(pedidas, ['archives', '2026/12', '2026/11']);
});

test('explica los errores del servicio', async () => {
  const con = (status) => async () => new Response('{}', { status });
  await assert.rejects(descargarPartidas('a', 5, con(404)), /find that username/);
  await assert.rejects(descargarPartidas('a', 5, con(429)), /slow down/);
  await assert.rejects(descargarPartidas('a', 5, con(403)), { estado: 403, pasajero: false });
  await assert.rejects(descargarPartidas('a', 5, async () => { throw new TypeError('red'); }), ErrorSitio);
});

test('valida el usuario', () => {
  assert.ok(usuarioValido('Mi_usuario-9'));
  for (const malo of ['', 'a', '../x', 'a b', 'x'.repeat(31), undefined]) assert.equal(usuarioValido(malo), false);
});

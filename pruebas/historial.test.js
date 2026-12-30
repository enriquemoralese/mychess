import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { Almacen } from '../lib/almacen.js';
import { descargarFoto } from '../lib/chesscom.js';
import { Cuentas } from '../lib/cuenta.js';
import { Historial, resumirPartida } from '../lib/historial.js';
import { chesscomDePrueba } from './apoyo/chesscom.js';

const AHORA = Date.parse('2026-12-29T12:00:00Z');
let datos;
before(async () => { datos = await mkdtemp(join(tmpdir(), 'mychess-historial-')); });
after(() => rm(datos, { recursive: true }));

test('el historial completo se baja una vez; después solo el mes en curso', async () => {
  const { buscar, pedidas } = chesscomDePrueba();
  const historial = new Historial({ almacen: new Almacen(datos), buscar, reloj: () => AHORA });
  await historial.actualizar('Demo');
  const { avance, partidas } = await historial.consultar('demo');
  assert.equal(avance.completo, true);
  assert.equal(partidas.length, 160);
  assert.ok(partidas.every((partida, i) => !i || partida.fecha >= partidas[i - 1].fecha));
  assert.ok(pedidas.length > 6);
  pedidas.length = 0;
  await historial.actualizar('demo');
  assert.deepEqual(pedidas, []);
  await historial.actualizar('demo', { urgente: true });
  assert.deepEqual(pedidas, ['player/demo/games/archives', 'player/demo/games/2026/12']);
  assert.equal((await historial.consultar('demo')).partidas.length, 160);
});

test('un corte a medio camino conserva los meses ya bajados', async () => {
  const falso = chesscomDePrueba();
  let quedan = 4;
  const buscar = async (url) => (quedan-- > 0 ? falso.buscar(url) : new Response('{}', { status: 429 }));
  const historial = new Historial({ almacen: new Almacen(join(datos, 'corte')), buscar, reloj: () => AHORA });
  await historial.actualizar('demo');
  const { avance } = await historial.consultar('demo');
  assert.match(avance.error, /slow down/);
  assert.equal(avance.completo, false);
  const parciales = (await historial.consultar('demo')).partidas.length;
  assert.ok(parciales > 0 && parciales < 160);
  quedan = 100;
  await historial.actualizar('demo', { urgente: true });
  assert.equal((await historial.consultar('demo')).partidas.length, 160);
});

for (const [nombre, estado, cuerpo, aviso] of [['averiado', 500, '{}', /error 500/], ['ilegible', 200, '<html>', /couldn't read/]]) test(`un mes ${nombre} no bloquea a los demás`, async () => {
  const falso = chesscomDePrueba();
  const buscar = async (url) => (url.endsWith('/2026/08') ? new Response(cuerpo, { status: estado }) : falso.buscar(url));
  const historial = new Historial({ almacen: new Almacen(join(datos, nombre)), buscar, reloj: () => AHORA });
  await historial.actualizar('demo');
  const { avance, partidas } = await historial.consultar('demo');
  const meses = new Set(partidas.map(({ fecha }) => new Date(fecha).toISOString().slice(0, 7)));
  assert.ok(meses.has('2026-07') && meses.has('2026-09') && !meses.has('2026-08'));
  assert.deepEqual([avance.completo, avance.hechos], [false, avance.total - 1]);
  assert.match(avance.error, aviso);
});

test('resume cada partida desde el lado del usuario', () => {
  const registro = { url: 'u', end_time: 10, time_class: 'rapid', rated: true, tcn: 'mCZR', fen: 'f', eco: 'https://www.chess.com/openings/Italian-Game-3.Bc4', pgn: '[A "b"]\n\n1. e4 e5', white: { username: 'Otro', rating: 900, result: 'win' }, black: { username: 'Demo', rating: 880, result: 'resigned' } };
  assert.deepEqual(resumirPartida(registro, 'demo'), { url: 'u', fecha: 10_000, color: 'b', rival: 'Otro', rating: 880, ratingRival: 900, ritmo: 'rápida', oficial: true, resultado: 0, final: 'resigned', apertura: 'Italian Game', primera: 'e4', jugadas: 2, fen: 'f', previa: null });
  assert.equal(resumirPartida(registro, 'nadie'), null);
});

test('la cuenta trae foto, liga y récord de acertijos, y sobrevive sin conexión', async () => {
  const almacen = new Almacen(join(datos, 'cuenta'));
  let ahora = AHORA;
  let caido = false;
  const falso = chesscomDePrueba();
  const cuentas = new Cuentas({ almacen, reloj: () => ahora, buscar: async (url) => (caido ? new Response('{}', { status: 503 }) : falso.buscar(url)) });
  const cuenta = await cuentas.ver('demo');
  assert.deepEqual([cuenta.foto, cuenta.liga, cuenta.mejorAcertijos], [true, 'Champion', 1910]);
  assert.equal((await cuentas.foto('demo')).tipo, 'image/png');
  caido = true;
  ahora += 86_400_000;
  assert.deepEqual(await cuentas.ver('demo'), cuenta);
  assert.equal(await cuentas.ver('otro'), null);
});

test('la foto solo sale del servidor de imágenes de Chess.com', async () => {
  const buscar = async () => { throw new Error('no debe consultar'); };
  for (const mala of ['http://images.chesscomfiles.com/a.png', 'https://127.0.0.1/a.png', 'https://images.chesscomfiles.com.malo.com/a.png']) assert.equal(await descargarFoto(mala, buscar), null);
  assert.equal(await descargarFoto('https://images.chesscomfiles.com/a.svg', async () => new Response('<svg/>', { headers: { 'content-type': 'image/svg+xml' } })), null);
});

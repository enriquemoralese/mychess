import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Almacen } from '../lib/almacen.js';
import { Cuentas } from '../lib/cuenta.js';
import { ErrorSitio } from '../lib/descarga.js';
import { Historial, resumirPartida } from '../lib/historial.js';
import { abrirMeses, comoRegistro, descargarMeses, descargarPartidas } from '../lib/lichess.js';
import { leerPartida } from '../lib/partida.js';
import { descargarPerfil, esDeLichess, nombreDe, usuarioValido } from '../lib/sitios.js';
import { lineaCuenta } from '../publico/js/cuenta.js';
import { sitioDe } from '../publico/js/sitio.js';
import { crearServidor } from '../servidor.js';

const CREADA = Date.UTC(2026, 11, 29, 14, 40);
const juego = (n, cambios = {}) => ({
  id: `partida${n}`, rated: true, variant: 'standard', speed: 'rapid', createdAt: CREADA - n * 60_000, lastMoveAt: CREADA - n * 60_000 + 30_000, status: 'resign', winner: 'black',
  players: { white: { user: { name: 'Otra', id: 'otra' }, rating: 1907 }, black: { user: { name: 'Alumna', id: 'alumna' }, rating: 1832 } },
  opening: { eco: 'B23', name: 'Sicilian Defense: Closed' }, moves: 'e4 c5 Nc3 d6 f4 Nc6 Nf3 Nf6 Bc4 Bg4', lastFen: 'r2qkb1r/pp2pppp/2np1n2/2p5/2B1PPb1/2N2N2/PPPP2PP/R1BQK2R w KQkq - 3 6',
  pgn: '[Event "rated rapid game"]\n[White "Otra"]\n[Black "Alumna"]\n[Result "0-1"]\n[WhiteElo "1907"]\n[BlackElo "1832"]\n[Variant "Standard"]\n[TimeControl "600+0"]\n[ECO "B23"]\n[Opening "Sicilian Defense: Closed"]\n\n1. e4 { [%clk 0:10:00] } 1... c5 { [%clk 0:10:00] } 2. Nc3 { [%clk 0:09:58] } 2... d6 { [%clk 0:09:51] } 3. f4 3... Nc6 4. Nf3 Nf6 5. Bc4 Bg4 0-1',
  ...cambios,
});
const ndjson = (lista) => new Response(lista.map((uno) => JSON.stringify(uno)).join('\n'));

test('una partida de Lichess se lee igual que una de Chess.com', () => {
  const registro = comoRegistro(juego(0));
  const partida = leerPartida(registro, 'alumna');
  assert.deepEqual([partida.color, partida.resultado, partida.rating, partida.ratingRival, partida.ritmo, partida.apertura, partida.url], ['b', 1, 1832, 1907, 'rápida', 'Sicilian Defense: Closed', 'https://lichess.org/partida0']);
  assert.equal(partida.fecha, CREADA + 30_000);
  assert.equal(partida.jugadas[3].gastado, 9);
  const resumen = resumirPartida(registro, 'Otra');
  assert.deepEqual([resumen.resultado, resumen.final, resumen.jugadas, resumen.primera, resumen.apertura, resumen.oficial], [0, 'resigned', 10, 'e4', 'Sicilian Defense: Closed', true]);
});

test('cada desenlace de Lichess se cuenta como lo que fue', () => {
  const final = (status, winner) => resumirPartida(comoRegistro(juego(0, { status, winner })), 'otra');
  assert.equal(final('mate', 'black').final, 'checkmated');
  assert.equal(final('outoftime', 'black').final, 'timeout');
  assert.equal(final('timeout', 'black').final, 'abandoned');
  assert.equal(final('cheat', 'black').final, 'cheat');
  assert.deepEqual([final('draw').resultado, final('outoftime').resultado, final('timeout').resultado, final('stalemate').final], [0.5, 0.5, 0.5, 'stalemate']);
});

test('deja fuera variantes, computadoras y partidas sin terminar', () => {
  assert.equal(comoRegistro(juego(0, { variant: 'chess960' })), null);
  assert.equal(comoRegistro(juego(0, { variant: 'fromPosition' })), null);
  assert.equal(comoRegistro(juego(0, { speed: 'ultraBullet' })), null);
  assert.equal(comoRegistro(juego(0, { players: { white: { aiLevel: 3 }, black: { user: { name: 'Alumna' } } } })), null);
  for (const status of ['aborted', 'noStart', 'unknownFinish']) assert.equal(comoRegistro(juego(0, { status, winner: undefined })), null);
});

test('si una página trae partidas que no sirven, pide la siguiente', async () => {
  const pedidas = [];
  const paginas = [[juego(1), juego(2, { variant: 'atomic' })], [juego(3), juego(4)]];
  const buscar = async (direccion) => {
    const { hostname, pathname, searchParams } = new URL(direccion);
    pedidas.push([hostname, pathname, searchParams.get('until')]);
    return ndjson(paginas[pedidas.length - 1]);
  };
  const partidas = await descargarPartidas('Alumna', 2, buscar);
  assert.deepEqual(partidas.map(({ url }) => url.at(-1)), ['1', '3']);
  assert.deepEqual(pedidas, [['lichess.org', '/api/games/user/alumna', null], ['lichess.org', '/api/games/user/alumna', String(CREADA - 120_000 - 1)]]);
});

test('el historial va mes por mes desde que se abrió la cuenta', async () => {
  const perfil = async () => Response.json({ username: 'Alumna', createdAt: Date.UTC(2026, 9, 31, 23) });
  assert.deepEqual(await descargarMeses('alumna', perfil, Date.UTC(2027, 0, 1)), ['2026/10', '2026/11', '2026/12', '2027/01']);
});

function lichessCon(fechas) {
  const consultas = [];
  const todas = fechas.map((createdAt, n) => juego(n, { createdAt, lastMoveAt: createdAt })).toSorted((a, b) => b.createdAt - a.createdAt);
  const buscar = async (direccion) => {
    const { searchParams } = new URL(direccion);
    const [since, until, max] = ['since', 'until', 'max'].map((cual) => Number(searchParams.get(cual)));
    consultas.push([since, until].map((cual) => new Date(cual).toISOString().slice(0, 10)));
    return ndjson(todas.filter(({ createdAt }) => createdAt >= since && createdAt <= until).slice(0, max));
  };
  return { buscar, consultas };
}

test('los meses seguidos llegan en una sola consulta y cada partida cae en su mes', async () => {
  const { buscar, consultas } = lichessCon([Date.UTC(2026, 11, 1), Date.UTC(2026, 10, 30, 23, 59, 59, 999), Date.UTC(2026, 8, 5), Date.UTC(2026, 9, 5)]);
  const meses = ['2026/12', '2026/11', '2026/10', '2026/09'];
  const traer = abrirMeses('alumna', meses, buscar);
  const cuentas = [];
  for (const mes of meses) cuentas.push((await traer(mes)).length);
  assert.deepEqual(cuentas, [1, 1, 1, 1]);
  assert.deepEqual(consultas, [['2026-09-01', '2026-12-31']]);
});

test('un mes con más partidas que la página se completa y los meses ya guardados no se piden', async () => {
  const diciembre = Array.from({ length: 1100 }, (_, n) => Date.UTC(2026, 11, 2) + n * 60_000);
  const { buscar, consultas } = lichessCon([...diciembre, Date.UTC(2026, 10, 9), Date.UTC(2026, 8, 9), Date.UTC(2026, 7, 9)]);
  const meses = ['2026/12', '2026/09', '2026/08'];
  const traer = abrirMeses('alumna', meses, buscar);
  const cuentas = [];
  for (const mes of meses) cuentas.push((await traer(mes)).length);
  assert.deepEqual(cuentas, [1100, 1, 1]);
  assert.deepEqual(consultas.map(([desde]) => desde), ['2026-12-01', '2026-12-01', '2026-12-01', '2026-08-01']);
});

test('una partida por correspondencia que termina el mes siguiente entra al historial', async () => {
  const creada = Date.UTC(2026, 9, 28);
  const terminada = Date.UTC(2026, 10, 10);
  let ahora = Date.UTC(2026, 10, 5);
  const buscar = async (direccion) => {
    if (!direccion.includes('/games/')) return Response.json({ username: 'Alumna', createdAt: Date.UTC(2026, 9, 1) });
    return ndjson(ahora > terminada ? [juego(0, { speed: 'correspondence', createdAt: creada, lastMoveAt: terminada })] : []);
  };
  const historial = new Historial({ almacen: new Almacen(await mkdtemp(join(tmpdir(), 'mychess-lichess-'))), buscar, reloj: () => ahora });
  await historial.actualizar('alumna@lichess');
  assert.equal((await historial.consultar('alumna@lichess')).partidas.length, 0);
  ahora = Date.UTC(2026, 10, 20);
  await historial.actualizar('alumna@lichess', { urgente: true });
  assert.equal((await historial.consultar('alumna@lichess')).partidas.length, 1);
});

test('si Lichess falla no se insiste mes por mes', async () => {
  let veces = 0;
  const traer = abrirMeses('alumna', ['2026/12', '2026/11'], async () => (veces += 1, new Response('', { status: 500 })));
  await assert.rejects(traer('2026/12'), ErrorSitio);
  await assert.rejects(traer('2026/11'), ErrorSitio);
  assert.equal(veces, 1);
});

test('los errores dicen de qué sitio vienen', async () => {
  const con = (status) => async () => new Response('', { status });
  await assert.rejects(descargarPartidas('alumna', 2, con(404)), /^Error: Lichess couldn't find that username/);
  await assert.rejects(descargarPartidas('alumna', 2, con(429)), (error) => error instanceof ErrorSitio && error.pasajero);
});

test('las consultas a Lichess van en serie', async () => {
  let activas = 0;
  const buscar = async (direccion) => {
    activas += 1;
    assert.equal(activas, 1);
    await new Promise((resolver) => setTimeout(resolver, 3));
    activas -= 1;
    return direccion.includes('/games/') ? ndjson([]) : Response.json({ username: 'Alumna', createdAt: CREADA });
  };
  await Promise.all([descargarPartidas('alumna', 2, buscar), descargarPerfil('alumna@lichess', buscar), abrirMeses('alumna', ['2026/12'], buscar)('2026/12')]);
});

test('el mismo nombre en cada sitio son dos cuentas', async () => {
  assert.ok(usuarioValido('alumna@lichess') && esDeLichess('Alumna@Lichess'));
  for (const malo of ['alumna@otro', '@lichess', 'a@lichess', '../x@lichess', 'alumna@lichess/..']) assert.equal(usuarioValido(malo), false);
  assert.equal(nombreDe('alumna@lichess'), 'alumna');
  assert.deepEqual([sitioDe('alumna@lichess').sitio, sitioDe('alumna').sitio], ['Lichess', 'Chess.com']);
  const almacen = new Almacen('/x');
  assert.notEqual(almacen.ruta('alumna'), almacen.ruta('alumna@lichess'));
});

test('la cuenta de Lichess no pide foto y dice de dónde es', async () => {
  const almacen = new Almacen(await mkdtemp(join(tmpdir(), 'mychess-lichess-')));
  const pedidas = [];
  const cuentas = new Cuentas({ almacen, buscar: async (direccion) => (pedidas.push(new URL(direccion).hostname), Response.json({ username: 'Alumna', createdAt: Date.UTC(2024, 4, 9) })) });
  const cuenta = await cuentas.ver('alumna@lichess');
  assert.deepEqual([cuenta.nombre, cuenta.foto, cuenta.liga], ['Alumna', false, null]);
  assert.deepEqual(pedidas, ['lichess.org']);
  assert.equal(lineaCuenta(cuenta, 'Lichess'), 'on Lichess since May 2024');
});

test('una cuenta de Lichess recorre el análisis y sus bots bajan a la escala de Chess.com', async (t) => {
  const motor = { analizar: async () => [{ cp: 20, mate: null, pv: ['e2e4'] }], cerrar() {} };
  const servidor = crearServidor({ datos: await mkdtemp(join(tmpdir(), 'mychess-lichess-')), motor, motorHondo: motor, buscar: async (direccion) => (direccion.includes('/games/') ? ndjson([juego(1), juego(2, { pgn: juego(2).pgn.replace('Otra', 'Rival') })]) : Response.json({ username: 'Alumna', createdAt: CREADA })) });
  await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  t.after(() => (servidor.close(), servidor.closeAllConnections()));
  const pedir = async (ruta, cuerpo) => (await fetch(`http://127.0.0.1:${servidor.address().port}/api/${ruta}`, cuerpo && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) })).json();
  await pedir('analizar', { usuario: 'Alumna@lichess', limite: 5 });
  await servidor.entrenador.trabajos.get('alumna@lichess').promesa;
  const panel = await pedir('panel/alumna@lichess');
  assert.deepEqual([panel.usuario, panel.rating, panel.partidas.length], ['Alumna', 1832, 2]);
  assert.deepEqual(await pedir('usuarios'), ['alumna@lichess']);
  const { bots, rating } = await pedir('bots/alumna@lichess');
  assert.equal(rating, 1832);
  const guardian = bots.find(({ id }) => id === 'gatekeeper');
  assert.deepEqual([guardian.rating, guardian.nivel], [1925, 1813]);
});

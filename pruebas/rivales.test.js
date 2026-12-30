import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ErrorChesscom } from '../lib/chesscom.js';
import { Rivales, aconsejar, jugadaEnPalabras } from '../lib/rivales.js';
import { crearServidor } from '../servidor.js';
import { chesscomDePrueba } from './apoyo/chesscom.js';

const AHORA = Date.parse('2026-12-29T12:00:00Z');
const palabras = (texto) => texto.split(/\s+/).length;
const jugada = (rival, resultado, dia) => ({ rival, resultado, fecha: dia, color: 'w', url: `u${dia}`, apertura: 'Italian Game' });

function partidaCruda(n, { blancas = true, primera = 'e4', respuesta = 'c5', gana = false, final = 'timeout' } = {}) {
  const propio = { username: 'Rival', rating: 1500, result: gana ? 'win' : final };
  const otro = { username: 'otro', rating: 1500, result: gana ? 'resigned' : 'win' };
  return {
    url: `https://www.chess.com/game/live/${n}`, end_time: 1_790_000_000 + n, rules: 'chess', time_class: 'rapid',
    pgn: `[Event "x"]\n\n1. ${primera} {[%clk 0:09:58]} 1... ${respuesta} {[%clk 0:09:57]} *`,
    eco: 'https://www.chess.com/openings/Sicilian-Defense-2.Nf3',
    white: blancas ? propio : otro, black: blancas ? otro : propio,
  };
}

function chesscomCon(meses) {
  const pedidas = [];
  const buscar = async (direccion) => {
    const ruta = new URL(direccion).pathname.replace('/pub/player/rival', '');
    pedidas.push(ruta);
    if (ruta === '') return Response.json({ username: 'rival', url: 'https://www.chess.com/member/Rival', title: 'FM' });
    if (ruta === '/stats') return Response.json({ chess_rapid: { last: { rating: 1500 } } });
    if (ruta === '/games/archives') return Response.json({ archives: Object.keys(meses).map((mes) => `https://api.chess.com/pub/player/rival/games/${mes}`) });
    return Response.json({ games: meses[ruta.replace('/games/', '')] });
  };
  return { buscar, pedidas };
}

const lote = (cuantas, desde, opciones) => Array.from({ length: cuantas }, (_, i) => partidaCruda(desde + i, opciones));

test('los rivales conocidos salen por repetición y por fecha, con su marcador', () => {
  const lista = new Rivales({}).frecuentes([jugada('Ana', 1, 1), jugada('beto', 0, 2), jugada('ana', 0, 3), jugada('ana', 0.5, 4), jugada('caro', 1, 5)]);
  assert.equal(lista.total, 5);
  assert.deepEqual(lista.repetidos.map(({ rival, partidas, ganadas, tablas, perdidas }) => [rival, partidas, ganadas, tablas, perdidas]), [['ana', 3, 1, 1, 1]]);
  assert.deepEqual(lista.recientes.map(({ rival }) => rival), ['caro', 'ana', 'beto']);
});

test('el reporte cuenta solo lo que pasó', async () => {
  const meses = { '2026/10': [...lote(9, 0), ...lote(1, 9, { primera: 'd4' }), ...lote(10, 20, { blancas: false }), ...lote(2, 40, { blancas: false, respuesta: 'e5', gana: true })] };
  const { buscar } = chesscomCon(meses);
  const reporte = await new Rivales({ buscar }).reporte('RIVAL', [jugada('rival', 1, 1), jugada('nadie', 0, 2)], 'yo');
  assert.deepEqual([reporte.rival.usuario, reporte.rival.titulo, reporte.rival.ritmos], ['Rival', 'FM', [{ ritmo: 'rápida', rating: 1500 }]]);
  assert.equal(reporte.muestra.partidas, 22);
  assert.deepEqual([reporte.contigo.partidas, reporte.contigo.ganadas], [1, 1]);
  assert.deepEqual(reporte.blancas.primeras.map(({ jugada: san, veces }) => [san, veces]), [['e4', 9], ['d4', 1]]);
  assert.deepEqual(reporte.negras.contra[0].respuestas.map(({ jugada: san, veces }) => [san, veces]), [['c5', 10], ['e5', 2]]);
  assert.deepEqual(reporte.blancas.aperturas, [{ nombre: 'Sicilian Defense', partidas: 10, ganadas: 0, tablas: 0, perdidas: 10 }]);
  assert.deepEqual(reporte.derrotas, { total: 20, formas: [{ final: 'timeout', veces: 20 }] });
  assert.equal(reporte.consejo, "Expect e4 when they're White: 9 of 10 games.");
  assert.equal(reporte.tablero.orientacion, 'b');
  assert.equal(reporte.tablero.uci, 'e2e4');
});

test('solo se leen las partidas recientes: hasta 100, y tres meses si ya hay muestra suficiente', async () => {
  const lleno = chesscomCon({ '2026/09': lote(5, 0), '2026/10': lote(80, 100), '2026/11': lote(80, 300) });
  assert.equal((await new Rivales({ buscar: lleno.buscar }).reporte('rival', [], 'yo')).muestra.partidas, 100);
  assert.ok(!lleno.pedidas.includes('/games/2026/09'));
  const justo = chesscomCon({ '2026/07': lote(5, 0), '2026/08': lote(12, 100), '2026/09': [], '2026/10': lote(12, 200), '2026/11': lote(12, 300) });
  const { muestra } = await new Rivales({ buscar: justo.buscar }).reporte('rival', [], 'yo');
  assert.equal(muestra.partidas, 36);
  assert.equal(muestra.ritmos.reduce((total, { partidas }) => total + partidas, 0), 36);
  assert.ok(!justo.pedidas.includes('/games/2026/07'));
  const flojo = chesscomCon({ '2026/07': lote(5, 0), '2026/08': lote(5, 10), '2026/10': lote(5, 20), '2026/11': lote(5, 30) });
  assert.equal((await new Rivales({ buscar: flojo.buscar }).reporte('rival', [], 'yo')).muestra.partidas, 20);
});

test('la descarga se comparte, vence a los diez minutos y tiene tope', async () => {
  let ahora = AHORA;
  const { buscar, pedidas } = chesscomDePrueba();
  const rivales = new Rivales({ buscar, reloj: () => ahora });
  const perfiles = () => pedidas.filter((ruta) => ruta === 'player/ana').length;
  await Promise.all([rivales.reporte('ana', [], 'yo'), rivales.reporte('Ana', [], 'yo')]);
  assert.equal(perfiles(), 1);
  ahora += 599_000;
  await rivales.reporte('ana', [], 'yo');
  assert.equal(perfiles(), 1);
  ahora += 2000;
  await rivales.reporte('ana', [], 'yo');
  assert.equal(perfiles(), 2);
  await Promise.all(Array.from({ length: 60 }, (_, i) => rivales.reporte(`jugador${i}`, [], 'yo')));
  assert.equal(rivales.cache.size, 50);
});

test('un fallo no se guarda en la caché y el propio usuario no es rival', async () => {
  const { buscar, pedidas } = chesscomDePrueba();
  const rivales = new Rivales({ buscar });
  await assert.rejects(rivales.reporte('fantasma', [], 'yo'), ErrorChesscom);
  await assert.rejects(rivales.reporte('fantasma', [], 'yo'), /couldn't find that username/);
  assert.equal(pedidas.length, 2);
  await assert.rejects(rivales.reporte('YO', [], 'yo'), /That's you/);
  assert.equal(pedidas.length, 2);
});

test('una respuesta rota de Chess.com llega como mensaje legible y no se guarda', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const respuesta of [() => new Response('<html>'), () => Response.json({ games: null, archives: null })]) {
    const rivales = new Rivales({ buscar: async () => respuesta() });
    await assert.rejects(rivales.reporte('ana', [], 'yo'), (error) => error instanceof ErrorChesscom && /couldn't read/.test(error.message));
    assert.equal(rivales.cache.size, 0);
  }
});

test('sin evidencia clara el entrenador no inventa un patrón', () => {
  const juego = (veces, total) => ({ blancas: { partidas: total, primeras: total ? [{ jugada: 'e4', nombre: 'Pawn to e4', veces }] : [] }, negras: { contra: [] } });
  const sinDerrotas = { total: 0, formas: [] };
  const casos = [
    aconsejar(40, juego(20, 40), sinDerrotas),
    aconsejar(7, juego(7, 7), sinDerrotas),
    aconsejar(1, juego(1, 1), sinDerrotas),
    aconsejar(0, juego(0, 0), sinDerrotas),
    aconsejar(100, juego(20, 40), { total: 100, formas: [{ final: 'timeout', veces: 100 }] }),
    aconsejar(100, juego(20, 40), { total: 100, formas: [{ final: 'checkmated', veces: 100 }] }),
    aconsejar(100, juego(100, 100), sinDerrotas),
  ].map(({ consejo }) => consejo);
  assert.equal(casos[0], 'No clear habit here. Just play your own game.');
  assert.equal(casos[1], 'Only 7 recent games. Too few to guess.');
  assert.equal(casos[2], 'Only 1 recent game. Too few to guess.');
  const pocas = aconsejar(16, juego(6, 7), sinDerrotas);
  assert.equal(pocas.consejo, 'Too few games to call anything a habit.');
  assert.match(pocas.tablero.texto, /6 of 7 games/);
  assert.ok(palabras(pocas.consejo) <= 12);
  const conGrupoChico = juego(20, 40);
  conGrupoChico.negras.contra = [{ jugada: 'd4', nombre: 'Pawn to d4', partidas: 3, respuestas: [{ jugada: 'd5', nombre: 'Pawn to d5', veces: 3 }] }];
  assert.equal(aconsejar(43, conGrupoChico, sinDerrotas).consejo, 'No clear habit here. Just play your own game.');
  assert.match(casos[4], /on time/);
  assert.match(casos[5], /mate/);
  const conNegras = aconsejar(100, { blancas: { partidas: 0, primeras: [] }, negras: { contra: [{ jugada: 'e4', nombre: 'Pawn to e4', partidas: 100, respuestas: [{ jugada: 'Nf6', nombre: 'Knight to f6', veces: 100 }] }] } }, sinDerrotas);
  assert.equal(conNegras.tablero.orientacion, 'w');
  assert.deepEqual([...casos, conNegras.consejo].filter((texto) => palabras(texto) > 12), []);
  assert.equal(jugadaEnPalabras('Nf3'), 'Knight to f3');
});

test('el rival no deja rastro en el disco', async (t) => {
  const datos = await mkdtemp(join(tmpdir(), 'mychess-rivales-'));
  await mkdir(join(datos, 'demo', 'partidas'), { recursive: true });
  const servidor = crearServidor({ datos, buscar: chesscomDePrueba().buscar, motor: { cerrar() {} } });
  await new Promise((listo) => servidor.listen(0, '127.0.0.1', listo));
  t.after(async () => {
    servidor.close();
    await rm(datos, { recursive: true, force: true });
  });
  const respuesta = await fetch(`http://127.0.0.1:${servidor.address().port}/api/rival/demo/secreto`);
  assert.equal(respuesta.status, 200);
  assert.equal((await respuesta.json()).rival.usuario, 'secreto');
  const archivos = await readdir(datos, { recursive: true, withFileTypes: true });
  for (const archivo of archivos) {
    assert.doesNotMatch(archivo.name, /secreto/);
    if (archivo.isFile()) assert.doesNotMatch(await readFile(join(archivo.parentPath, archivo.name), 'utf8'), /secreto/);
  }
});

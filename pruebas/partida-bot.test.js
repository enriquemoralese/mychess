import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { Chess } from 'chess.js';
import { construirAnalisis } from '../lib/analisis.js';
import { crearServidor } from '../servidor.js';

const INICIO = new Chess().fen();
let servidor;
let datos;
let base;

before(async () => {
  datos = await mkdtemp(join(tmpdir(), 'mychess-bots-'));
  servidor = crearServidor({ datos, reloj: () => Date.parse('2026-12-29T12:00:00Z'), azar: () => 0.4, buscar: async () => Response.json({}, { status: 404 }) });
  const crudos = JSON.parse(await readFile(new URL('datos/demo.json', import.meta.url), 'utf8'));
  await Promise.all(crudos.map(({ partida, evaluaciones }) => servidor.almacen.guardarPartida('demo', construirAnalisis(partida, evaluaciones))));
  await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
after(async () => {
  servidor.close();
  servidor.closeAllConnections();
  await rm(datos, { recursive: true });
});

const pedir = async (ruta, cuerpo) => {
  const respuesta = await fetch(`${base}/api/${ruta}`, cuerpo && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  return { estado: respuesta.status, datos: await respuesta.json() };
};

test('un bot abre, contesta legal y frena al alumno cuando regala la dama', async () => {
  const { datos: { bots } } = await pedir('bots/demo');
  assert.ok(bots.some(({ id }) => id === 'gatekeeper') && bots.some(({ id }) => id === 'opening-blancas'));
  const abre = await pedir('bot/demo/gatekeeper', { fen: INICIO, jugadas: [] });
  assert.equal(abre.estado, 200);
  assert.equal(abre.datos.juicio, null);
  assert.equal(new Chess(INICIO).move(abre.datos.respuesta.san).after, abre.datos.respuesta.fen);
  const fen = 'rnbqkbnr/ppp1pppp/8/3p4/8/4P3/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  const { datos: regalo } = await pedir('bot/demo/gatekeeper', { fen, uci: 'd1g4', jugadas: ['e2e3', 'd7d5'] });
  assert.match(regalo.juicio.aviso.texto, /queen/);
  assert.equal(regalo.fin, null);
});

test('el sparring enseña el plan y la partida contra él cuenta para el día', async () => {
  const { datos: bot } = await pedir('bot/demo/opening-blancas');
  assert.ok(new Chess(INICIO).moves().includes(bot.plan.san));
  const { datos: sigue } = await pedir('bot/demo/opening-blancas', { fen: INICIO, uci: bot.plan.uci, jugadas: [] });
  assert.ok(new Chess(sigue.respuesta.fen).moves().includes(sigue.plan.san));
  const antes = (await pedir('dia/demo')).datos.hechas;
  assert.equal((await pedir('resultado/demo/opening-blancas', { resultado: 1, jugadas: 20 })).datos.nivel, 50);
  assert.equal((await pedir('dia/demo')).datos.hechas, antes + 1);
  await pedir('resultado/demo/opening-blancas', { resultado: 0, jugadas: 2 });
  assert.equal((await pedir('dia/demo')).datos.hechas, antes + 1);
});

test('la guía sigue después de la apertura y no cambia el nivel del bot', async () => {
  const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
  const { datos: consejo } = await pedir('consejo', { fen });
  assert.equal(consejo.san, 'Qxf7#');
  assert.ok(consejo.nota.startsWith('Qxf7#'));
  assert.equal((await pedir('consejo', { fen: consejo.fen })).estado, 400);
  assert.equal((await pedir('consejo', { fen: 'x' })).estado, 400);
  const antes = (await pedir('bot/demo/opening-contra-e4')).datos.rating;
  const { datos: marca } = await pedir('resultado/demo/opening-contra-e4', { resultado: 1, jugadas: 20, guiada: true });
  assert.deepEqual([marca.nivel, marca.ganadas], [0, 1]);
  assert.equal((await pedir('bot/demo/opening-contra-e4')).datos.rating, antes);
});

test('aprender una línea y cambiar de apertura se guardan', async () => {
  const { datos: { lineas, otras } } = await pedir('apertura/demo/blancas');
  const { datos: resumen } = await pedir('apertura/demo', { lado: 'blancas', linea: lineas[0].id, acierto: true });
  assert.equal(resumen.lados[0].avance.sabidas, 1);
  const { datos: cambiado } = await pedir('apertura/demo', { lado: 'blancas', id: otras[0].id });
  assert.equal(cambiado.lados[0].elegida.id, otras[0].id);
});

test('rechaza lo que no cuadra', async () => {
  assert.equal((await pedir('bot/demo/gatekeeper', { fen: INICIO, uci: 'e2e5', jugadas: [] })).estado, 400);
  assert.equal((await pedir('bot/demo/gatekeeper', { fen: 'x', jugadas: [] })).estado, 400);
  assert.equal((await pedir('bot/demo/gatekeeper', { fen: INICIO, jugadas: ['zz'] })).estado, 400);
  assert.equal((await pedir('bot/demo/nadie')).estado, 404);
  assert.equal((await pedir('bots/nadie')).estado, 404);
  assert.equal((await pedir('resultado/demo/gatekeeper', { resultado: 7, jugadas: 3 })).estado, 400);
  assert.equal((await pedir('apertura/demo', { lado: 'blancas', linea: 'falsa', acierto: true })).estado, 400);
  assert.equal((await pedir('apertura/demo', { lado: 'otro', id: 'x' })).estado, 400);
});

test('en la partida no salen insignias y las flechas solo recorren, nunca retiran una jugada', async () => {
  const codigo = await readFile(new URL('../publico/js/bots.js', import.meta.url), 'utf8');
  assert.doesNotMatch(codigo, /calificar\(/);
  const mover = codigo.slice(codigo.indexOf('mover = (sentido)'), codigo.indexOf("class: 'leccion'"));
  assert.match(mover, /if \(ocupado\) return void verEn/);
  assert.doesNotMatch(mover, /retirar|pop\(/);
});

test('si el alumno recorría jugadas, la respuesta del bot parte de la última posición y sin sonido de más', async () => {
  const codigo = await readFile(new URL('../publico/js/bots.js', import.meta.url), 'utf8');
  assert.match(codigo, /async function recibir\([^)]*\) \{\n\s+volverAlFinal\(\);/);
  assert.match(codigo, /volverAlFinal = \(\) => \{\n.*verEn\(jugadas\.length, \{ callado: true \}\)/);
});

test('el menú de coronación ofrece primero la dama', async () => {
  const codigo = await readFile(new URL('../publico/js/tablero.js', import.meta.url), 'utf8');
  assert.match(codigo, /const CORONAS = \['q', 'n', 'r', 'b'\];/);
});

test('el toque que abre el menú de coronación no elige pieza', async () => {
  const codigo = await readFile(new URL('../publico/js/tablero.js', import.meta.url), 'utf8');
  const menu = codigo.slice(codigo.indexOf('  pedirCoronacion('), codigo.indexOf('  devolver('));
  assert.match(menu, /'pointerdown', \(\) => \{ propio = true; \}/);
  assert.match(menu, /evento\.detail && !propio\) evento\.stopPropagation\(\); \}, true\)/);
});

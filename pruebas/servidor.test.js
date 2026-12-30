import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { crearServidor } from '../servidor.js';

let servidor;
let datos;
let base;
let ahora = Date.parse('2026-12-29T12:00:00Z');

before(async () => {
  datos = await mkdtemp(join(tmpdir(), 'mychess-prueba-'));
  servidor = crearServidor({ datos, reloj: () => ahora, buscar: async () => Response.json({}, { status: 404 }) });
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
const crudo = (ruta, headers = {}) => new Promise((resolver) => {
  request({ host: '127.0.0.1', port: servidor.address().port, path: ruta, headers }, (respuesta) => { respuesta.resume(); resolver(respuesta.statusCode); }).end();
});

test('solo atiende al equipo local y no sale de su carpeta', async () => {
  assert.equal(await crudo('/', { Host: 'sitio-ajeno.com' }), 403);
  assert.equal(await crudo('/%2e%2e%2fpackage.json'), 404);
  assert.equal(await crudo('/..%2fservidor.js'), 404);
  assert.equal(await crudo('/%zz'), 400);
  assert.equal(await crudo('/js/app.js'), 200);
  assert.equal(await crudo('/lesson/demo'), 200);
});

test('rechaza entradas inválidas', async () => {
  assert.equal((await pedir('analizar', { usuario: '../otro' })).estado, 400);
  assert.equal((await pedir('panel/..%2f..')).estado, 400);
  assert.equal((await pedir('partida/demo/..%2frepaso')).estado, 404);
  assert.equal((await pedir('preparar', { fen: 'x' })).estado, 400);
  assert.equal((await pedir('preparar', {})).estado, 400);
  assert.equal((await pedir('juzgar', { fen: 'x', uci: 'e2e4' })).estado, 400);
  assert.equal((await pedir('juzgar', { fen: '4k3/8/8/8/8/8/8/4K3 w - - 0 1', uci: 'e1e5' })).estado, 400);
  assert.equal((await fetch(`${base}/api/analizar`, { method: 'POST', body: '{"usuario":"demo"}' })).status, 415);
  assert.equal((await pedir('nada')).estado, 404);
});

test('informa cuando el usuario no existe', async () => {
  await pedir('analizar', { usuario: 'fantasma' });
  await servidor.entrenador.iniciar('fantasma');
  const { datos: estado } = await pedir('estado/fantasma');
  assert.deepEqual([estado.etapa, estado.error], ['error', 'Chess.com couldn\'t find that username.']);
});

test('recorre importar, diagnosticar, entrenar y repasar', async () => {
  const pgn = await readFile(new URL('datos/demo.pgn', import.meta.url), 'utf8');
  await pedir('analizar', { usuario: 'Demo', pgn });
  await servidor.entrenador.trabajos.get('demo').promesa;
  assert.equal((await pedir('estado/demo')).datos.etapa, 'listo');
  const { datos: panel } = await pedir('panel/demo');
  assert.equal(panel.partidas.length, 4);
  const { datos: leccion } = await pedir(`leccion/demo/${panel.fugas[0].tema}`);
  const [{ id }] = leccion.ejercicios;
  const ficha = await pedir('repaso/demo', { id, acierto: true });
  assert.equal(ficha.datos.proxima, ahora + 86_400_000);
  const ids = async () => (await pedir('repaso/demo')).datos.ejercicios.map((ejercicio) => ejercicio.id);
  assert.ok(!(await ids()).includes(id));
  ahora += 2 * 86_400_000;
  assert.equal((await ids())[0], id);
  assert.equal((await pedir('repaso/demo', { id: 'inventado-1', acierto: true })).estado, 400);

  await pedir('analizar', { usuario: 'demo', pgn });
  await servidor.entrenador.trabajos.get('demo').promesa;
  assert.equal((await pedir('estado/demo')).datos.nuevas, 0);
});

test('avisa si llega un PGN mientras hay un análisis en curso', async () => {
  const pgn = await readFile(new URL('datos/demo.pgn', import.meta.url), 'utf8');
  servidor.entrenador.trabajos.set('ocupado', { etapa: 'analizando' });
  const respuesta = await pedir('analizar', { usuario: 'ocupado', pgn });
  assert.equal(respuesta.estado, 409);
});

test('la misión se guarda al terminar la práctica y no se salta', async () => {
  const { datos: { mision } } = await pedir('panel/demo');
  assert.equal(mision.etapa, 'practica');
  const { datos: practica } = await pedir('practica/demo');
  assert.equal(practica.tema, mision.tema);
  assert.ok(practica.ejercicios.length > 0 && practica.ejercicios.length <= 3);
  assert.equal((await pedir('mision/demo', { accion: 'practicada', tema: 'constructor' })).estado, 400);
  assert.equal((await pedir('mision/demo', { accion: 'otra' })).estado, 400);
  assert.equal((await pedir('mision/demo', { accion: 'practicada', tema: mision.tema })).datos.etapa, 'juego');
  assert.equal((await pedir('mision/demo', { accion: 'siguiente' })).datos.etapa, 'juego');
  assert.equal((await pedir('panel/demo')).datos.mision.tema, mision.tema);
  assert.equal((await pedir('practica/nadie')).estado, 404);
});

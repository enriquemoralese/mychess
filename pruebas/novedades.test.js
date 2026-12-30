import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Almacen } from '../lib/almacen.js';
import { Entrenador } from '../lib/entrenador.js';
import { leerPartida, separarPgn } from '../lib/partida.js';
import { progreso, tocaRevisar } from '../publico/js/novedades.js';

test('al jugar otra partida solo se analiza esa, y un fallo no pierde lo guardado', async () => {
  const datos = await mkdtemp(join(tmpdir(), 'mychess-novedades-'));
  const juegos = separarPgn(await readFile(new URL('datos/demo.pgn', import.meta.url), 'utf8')).map(({ pgn }) => ({ rules: 'chess', pgn, end_time: leerPartida({ pgn }, 'demo').fecha / 1000 })).toSorted((a, b) => a.end_time - b.end_time);
  const demo = JSON.parse(await readFile(new URL('datos/demo.json', import.meta.url), 'utf8'));
  let publicadas = juegos.slice(0, -1);
  let caido = false;
  let evaluadas = 0;
  let tope = Number.POSITIVE_INFINITY;
  const lineas = new Map(demo.flatMap(({ partida, evaluaciones }) => [partida.jugadas[0].antes, ...partida.jugadas.map(({ despues }) => despues)].map((fen, n) => [fen, evaluaciones[n]])));
  const motor = { analizar: async (fen, profundo) => { evaluadas += profundo ? 0 : 1; if (evaluadas > tope) throw new Error('motor caído'); return lineas.get(fen); } };
  const buscar = async (url) => (caido ? new Response('{}', { status: 503 }) : Response.json(url.endsWith('archives') ? { archives: ['x/2026/12'] } : { games: publicadas }));
  const almacen = new Almacen(datos);
  const entrenador = new Entrenador({ almacen, motor, buscar });
  const revisar = async (opciones = { soloNuevas: true }) => {
    evaluadas = 0;
    await entrenador.iniciar('demo', opciones);
    return entrenador.estado('demo');
  };
  try {
    assert.equal((await revisar({ limite: 1 })).nuevas, 1);
    const sinJugar = await revisar();
    assert.deepEqual([sinJugar.nuevas, sinJugar.total, evaluadas], [0, 1, 0]);
    assert.equal((await revisar({ limite: 30 })).nuevas, juegos.length - 2);
    const estado = await revisar();
    assert.deepEqual([estado.etapa, estado.nuevas, evaluadas], ['listo', 0, 0]);
    assert.equal(tocaRevisar(estado), false);
    const previas = new Set((await almacen.analisis('demo')).map(({ id }) => id));
    publicadas = juegos;
    assert.equal((await revisar()).nuevas, 1);
    const nueva = (await almacen.analisis('demo')).find(({ id }) => !previas.has(id));
    assert.equal(evaluadas, nueva.jugadas.length + 1);
    caido = true;
    const fallo = await revisar();
    assert.equal(fallo.etapa, 'error');
    assert.equal(tocaRevisar(fallo), false);
    assert.equal((await almacen.analisis('demo')).length, juegos.length);
    caido = false;
    tope = 50;
    await rm(join(datos, 'demo'), { recursive: true });
    const consola = console.error;
    console.error = () => {};
    const cortada = await revisar({ limite: 30 }).finally(() => { console.error = consola; });
    assert.equal(cortada.etapa, 'error');
    assert.ok((await almacen.analisis('demo')).length < juegos.length);
    tope = Number.POSITIVE_INFINITY;
    assert.equal((await revisar()).etapa, 'listo');
    assert.equal((await almacen.analisis('demo')).length, juegos.length);
  } finally {
    await rm(datos, { recursive: true });
  }
});

test('revisa sola tras el descanso y nunca encima de otra revisión', () => {
  assert.equal(tocaRevisar({ etapa: 'libre' }), true);
  assert.equal(tocaRevisar({ etapa: 'listo', terminado: 1_000_000 }, 1_119_000), false);
  assert.equal(tocaRevisar({ etapa: 'listo', terminado: 1_000_000 }, 1_121_000), true);
  assert.equal(tocaRevisar({ etapa: 'analizando' }), false);
});

test('el avance cuenta solo las partidas nuevas', () => {
  assert.equal(progreso({ etapa: 'descargando' }), 'Checking Chess.com');
  assert.equal(progreso({ etapa: 'analizando', total: 30, hechas: 28, nuevas: 2 }), 'Reading new game 1 of 2');
  assert.equal(progreso({ etapa: 'analizando', total: 30, hechas: 29, nuevas: 2 }), 'Reading new game 2 of 2');
  assert.equal(progreso({ etapa: 'analizando', total: 30, hechas: 30, nuevas: 2 }), 'Reading new game 2 of 2');
  assert.equal(progreso({ etapa: 'analizando', total: 30, hechas: 30, nuevas: 0 }), 'Checking Chess.com');
});

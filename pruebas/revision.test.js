import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { Chess } from 'chess.js';
import { construirAnalisis } from '../lib/analisis.js';
import { armarRevision, decisivaDe, desdeBlancas, evaluarAFondo } from '../lib/revision.js';
import { crearServidor } from '../servidor.js';

const crudos = JSON.parse(await readFile(new URL('datos/demo.json', import.meta.url), 'utf8'));
const lineas = new Map(crudos.flatMap(({ partida, evaluaciones }) => [partida.jugadas[0].antes, ...partida.jugadas.map(({ despues }) => despues)].map((fen, n) => [fen, evaluaciones[n]])));
const pedidos = { ligero: 0, hondo: 0 };
const fingir = (nombre) => ({ analizar: async (fen) => { pedidos[nombre] += 1; return lineas.get(fen) ?? [{ cp: 20, mate: null, pv: [new Chess(fen).moves({ verbose: true })[0].lan] }]; }, cerrar() {}, adelantar() {} });
const linea = (cp, ...pv) => [{ cp, mate: null, pv }, { cp: cp - 30, mate: null, pv: [] }];
const mate = (jugadas, ...pv) => [{ cp: null, mate: jugadas, pv }];

function partidaCon(ucis, datos = {}) {
  const tablero = new Chess();
  const jugadas = ucis.map((uci, n) => {
    const jugada = tablero.move({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
    return { n, color: jugada.color, san: jugada.san, uci, antes: jugada.before, despues: jugada.after, captura: jugada.captured ?? null, reloj: 300, gastado: 2 };
  });
  return { id: 'a'.repeat(16), usuario: 'yo', rival: 'otro', color: 'w', resultado: 1, base: 600, jugadas, ...datos };
}

const DAMA = ['e2e4', 'e7e5', 'g1f3', 'd8g5', 'f3g5'];
const evaluacionesDama = [linea(20, 'e2e4'), linea(-20, 'e7e5'), linea(30, 'g1f3'), linea(-30, 'b8c6'), linea(900, 'f3g5'), linea(-900, 'b8c6')];

test('el mismo error se cuenta distinto si es del alumno o del rival', () => {
  const deRival = armarRevision(partidaCon(DAMA), evaluacionesDama);
  const suyo = deRival.jugadas[3].comentario;
  assert.match(suyo.texto, /their queen on g5/);
  assert.match(suyo.mejor, /^Best was Nc6/);
  assert.deepEqual(suyo.notas, ['You took the chance with Nxg5.', 'Played in 2 s with 5:00 on the clock.']);
  const propio = armarRevision(partidaCon(DAMA, { color: 'b', resultado: 0 }), evaluacionesDama).jugadas[3].comentario;
  assert.match(propio.texto, /your queen on g5/);
  assert.equal(propio.notas[0], 'They made you pay with Nxg5.');
});

test('el informe mide a los dos lados y nombra la jugada decisiva', () => {
  const revision = armarRevision(partidaCon(DAMA), evaluacionesDama);
  assert.deepEqual(revision.decisiva, { n: 3, propia: false });
  assert.deepEqual(revision.lados.w.oportunidades, { total: 1, tomadas: 1 });
  assert.equal(revision.lados.b.clases.grave, 1);
  assert.equal(revision.lados.b.problema.tema, 'colgada');
  assert.deepEqual(revision.momentos, [3]);
  assert.ok(revision.lados.w.precision > revision.lados.b.precision);
});

test('permitir un mate corto siempre es grave, aunque la partida ya estuviera perdida', () => {
  const partida = partidaCon(['f2f3', 'e7e5', 'g2g4', 'd8h4'], { resultado: 0 });
  const revision = armarRevision(partida, [linea(-900, 'e2e4'), linea(900, 'e7e5'), linea(-900, 'e2e4'), mate(1, 'd8h4'), mate(0)]);
  assert.equal(revision.jugadas[2].clase, 'grave');
  assert.equal(revision.jugadas[2].seria, true);
  assert.match(revision.jugadas[2].comentario.texto, /allows mate in 1, starting with Qh4#/);
  assert.equal(revision.jugadas.at(-1).blancas, 0);
});

test('la decisiva es la última vez que se soltó la partida, y avisa si acabó con ventaja', () => {
  const jugadas = [[60, 'w', 0], [20, 'w', 40], [55, 'b', 35], [10, 'w', 45], [5, 'w', 5]].map(([blancas, color, perdida], n) => ({ n, blancas, color, perdida }));
  assert.deepEqual(decisivaDe({ color: 'w', resultado: 0 }, jugadas, 50), { n: 3, propia: true });
  assert.deepEqual(decisivaDe({ color: 'b', resultado: 1 }, jugadas, 50), { n: 3, propia: false });
  assert.deepEqual(decisivaDe({ color: 'w', resultado: 0 }, jugadas.slice(0, 3), 50), { n: null, propia: true, chance: 55 });
  assert.equal(decisivaDe({ color: 'w', resultado: 0.5 }, jugadas, 50), null);
});

test('las evaluaciones se leen desde las blancas', () => {
  const [negras] = desdeBlancas('8/8/8/8/8/8/8/K6k b - - 0 1', [{ cp: 120, mate: null, pv: [], hondura: 9 }]);
  assert.deepEqual([negras.cp, negras.mate], [-120, null]);
  assert.equal(desdeBlancas('8/8/8/8/8/8/8/K6k b - - 0 1', mate(2))[0].mate, -2);
});

test('toda jugada de las partidas reales queda comentada sin huecos y las dudosas pasan por el motor completo', async () => {
  for (const { partida } of crudos) {
    const avances = [];
    const evaluaciones = await evaluarAFondo(partida, { ligero: fingir('ligero'), hondo: fingir('hondo') }, (hechas, total) => avances.push([hechas, total]));
    assert.deepEqual(avances.at(-1)[0], avances.at(-1)[1]);
    const { jugadas, lineas: abanicos } = armarRevision(partida, evaluaciones);
    assert.equal(abanicos.length, jugadas.length + 1);
    for (const { comentario, perdida, seria } of jugadas) {
      assert.doesNotMatch([comentario.texto, comentario.mejor ?? '', ...comentario.notas].join(' '), /undefined|null|NaN/);
      if (seria || perdida >= 5) assert.ok(comentario.texto);
    }
  }
  assert.ok(pedidos.hondo > 0 && pedidos.hondo < pedidos.ligero);
});

let servidor;
let datos;
let base;
before(async () => {
  datos = await mkdtemp(join(tmpdir(), 'mychess-revision-'));
  servidor = crearServidor({ datos, motor: fingir('ligero'), motorHondo: fingir('hondo'), reloj: () => Date.parse('2026-12-30T12:00:00Z'), buscar: async () => Response.json({}, { status: 404 }) });
  for (const crudo of crudos) {
    await servidor.almacen.guardarCrudo('demo', crudo.partida.id, crudo);
    await servidor.almacen.guardarPartida('demo', construirAnalisis(crudo.partida, crudo.evaluaciones));
  }
  await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  base = `http://127.0.0.1:${servidor.address().port}/api/`;
});
after(async () => {
  servidor.close();
  servidor.closeAllConnections();
  await rm(datos, { recursive: true });
});
const pedir = async (ruta, cuerpo) => {
  const respuesta = await fetch(base + ruta, cuerpo && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  return { estado: respuesta.status, datos: await respuesta.json() };
};
async function terminar(ruta) {
  for (;;) {
    const { datos: estado } = await pedir(ruta);
    if (estado.etapa !== 'analizando') return estado;
    await new Promise((resolver) => setTimeout(resolver, 10));
  }
}

test('una partida se analiza una vez y queda guardada', async () => {
  const { datos: { partidas } } = await pedir('recientes/demo');
  assert.equal(partidas.length, crudos.length);
  assert.ok(partidas.every(({ revisada }, i) => !revisada && (!i || partidas[i - 1].fecha >= partidas[i].fecha)));
  const ruta = `revision/demo/${partidas[0].id}`;
  assert.deepEqual((await pedir(ruta)).datos, { etapa: 'libre', rapida: true });
  await pedir(ruta, {});
  const estado = await terminar(ruta);
  assert.equal(estado.etapa, 'lista');
  const antes = pedidos.ligero;
  await pedir(ruta, {});
  await terminar(ruta);
  assert.equal(pedidos.ligero, antes);
  assert.equal((await pedir('recientes/demo')).datos.partidas[0].revisada, true);
  assert.equal((await pedir(`revision/demo/${'0'.repeat(16)}`)).estado, 404);
  assert.equal((await pedir('revision/demo/..%2Fcrudo')).estado, 404);
});

test('una partida contra un bot queda en el historial y también se analiza', async () => {
  const { datos: bot } = await pedir('bot/demo/gatekeeper');
  assert.equal(bot.inicio, new Chess().fen());
  const movimientos = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'd2d3', 'f8c5', 'c2c3', 'd7d6'];
  const corta = await pedir('resultado/demo/gatekeeper', { resultado: 0, jugadas: 2, color: 'w', movimientos: movimientos.slice(0, 4) });
  assert.equal(corta.datos.partida, null);
  const { datos: { partida: id } } = await pedir('resultado/demo/gatekeeper', { resultado: 1, jugadas: 5, color: 'w', movimientos });
  const { datos: { partidas } } = await pedir('recientes/demo');
  assert.deepEqual([partidas[0].id, partidas[0].bot, partidas[0].precision], [id, 'gatekeeper', null]);
  assert.equal((await pedir('panel/demo')).datos.partidas.length, crudos.length);
  const ruta = `revision/demo/${id}`;
  await pedir(ruta, {});
  assert.equal((await terminar(ruta)).revision.jugadas.length, movimientos.length);
  assert.equal(typeof (await pedir('recientes/demo')).datos.partidas[0].precision, 'number');
  assert.equal((await pedir('resultado/demo/gatekeeper', { resultado: 1, jugadas: 5, color: 'w', movimientos: ['zz'] })).estado, 400);
});

test('probar una jugada suelta devuelve su calificación y cómo sigue', async () => {
  const fen = new Chess().fen();
  const { datos: sondeo } = await pedir('sondeo', { fen, uci: 'e2e4' });
  assert.ok(sondeo.clase && sondeo.mejor && sondeo.lineas.length);
  assert.equal((await pedir('sondeo', { fen, uci: 'e2e5' })).estado, 400);
  assert.equal((await pedir('sondeo', { fen: 'x', uci: 'e2e4' })).estado, 400);
});

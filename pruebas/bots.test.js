import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, test } from 'node:test';
import { Chess } from 'chess.js';
import { construirAnalisis } from '../lib/analisis.js';
import { anotarBot, armarBots, Bots, finDe, repertorioPropio } from '../lib/bots.js';
import { describir, pesosDe, RASGOS, repartir, sortear } from '../lib/humano.js';
import { abrirLibro, claveDe } from '../lib/libro.js';
import { GrupoDeMotores } from '../lib/motor.js';

const INICIO = new Chess().fen();
const crudos = JSON.parse(await readFile(new URL('datos/demo.json', import.meta.url), 'utf8'));
const analisis = crudos.map(({ partida, evaluaciones }) => construirAnalisis(partida, evaluaciones));
const motor = new GrupoDeMotores(2);
after(() => motor.cerrar());
const lineasDe = (fen, valores) => new Chess(fen).moves({ verbose: true }).map(({ lan }) => ({ cp: valores[lan] ?? 0, mate: null, pv: [lan] }));

test('la persona simulada reparte probabilidades completas y falla menos con más nivel', () => {
  const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  const jugadas = describir(fen, lineasDe(fen, { d1g4: -900, e1e2: -300 }));
  assert.ok(jugadas.every(({ rasgos }) => rasgos.length === RASGOS.length && rasgos.every(Number.isFinite)));
  const riesgo = (rating) => {
    const partes = repartir(jugadas, pesosDe(rating));
    assert.ok(Math.abs(partes.reduce((a, b) => a + b, 0) - 1) < 1e-9);
    return partes[jugadas.findIndex(({ uci }) => uci === 'd1g4')];
  };
  assert.ok(riesgo(400) > riesgo(1500));
  assert.ok(riesgo(400) < 0.1);
});

test('el sorteo respeta los pesos', () => {
  assert.equal(sortear(['a', 'b'], [1, 3], () => 0.2), 'a');
  assert.equal(sortear(['a', 'b'], [1, 3], () => 0.3), 'b');
  assert.equal(sortear(['a', 'b'], [1, 3], () => 1), 'b');
});

test('cada bot sale de las partidas del alumno', () => {
  const bots = armarBots({ rating: 800, analisis, lados: [] });
  assert.equal(new Set(bots.map(({ id }) => id)).size, bots.length);
  const revancha = bots.find(({ id }) => id === 'rematch');
  if (revancha) {
    const partida = analisis.find(({ id }) => id === revancha.partida);
    assert.equal(partida.resultado, 0);
    assert.ok(partida.errores.some(({ antes }) => antes === revancha.inicio));
    assert.equal(revancha.inicio.split(' ')[1], partida.color);
  }
  const escapada = bots.find(({ id }) => id === 'escape');
  if (escapada) {
    const partida = analisis.find(({ id }) => id === escapada.partida);
    const { blancas } = partida.jugadas.find(({ fen }) => fen === escapada.inicio);
    assert.ok((partida.color === 'w' ? blancas : 100 - blancas) >= 85);
    assert.ok(partida.resultado < 1);
  }
  assert.equal(bots.find(({ id }) => id === 'gatekeeper').rating, 925);
});

test('los bots que arrancan a media partida traen las jugadas que llevaron ahí', () => {
  const perdida = { ...analisis.find(({ errores }) => errores.some(({ n, probAntes }) => n > 2 && probAntes >= 50)), resultado: 0 };
  const revancha = armarBots({ rating: 800, analisis: [perdida], lados: [] }).find(({ id }) => id === 'rematch');
  const tablero = new Chess(revancha.origen);
  for (const { uci, fen } of revancha.antes) assert.equal(tablero.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).after, fen);
  assert.ok(revancha.antes.length > 0);
  assert.equal(tablero.fen(), revancha.inicio);
  assert.equal(revancha.antes.at(-1).uci, revancha.previas.at(-1));
});

test('el bot de la debilidad ataca lo mismo que la misión', () => {
  const temas = new Set(analisis.flatMap(({ errores }) => errores.map(({ tema }) => tema)));
  for (const [tema, nombre] of [['colgada', 'The Thief'], ['tactica_perdida', 'The Generous One']]) {
    if (temas.has(tema)) assert.equal(armarBots({ rating: 800, analisis, lados: [], mision: tema }).find(({ id }) => id === 'weakness').nombre, nombre);
  }
});

test('ganar sube el nivel del bot, perder lo baja y hay tope', () => {
  const bot = { id: 'gatekeeper' };
  let estado = anotarBot(null, bot, 1);
  assert.deepEqual(estado.gatekeeper, { jugadas: 1, ganadas: 1, nivel: 50, indice: 1 });
  estado = anotarBot(estado, bot, 0);
  assert.deepEqual(estado.gatekeeper, { jugadas: 2, ganadas: 1, nivel: 0, indice: 1 });
  for (let i = 0; i < 20; i += 1) estado = anotarBot(estado, bot, 1);
  assert.equal(estado.gatekeeper.nivel, 300);
  assert.equal(armarBots({ rating: 800, analisis, lados: [], estado }).find(({ id }) => id === 'gatekeeper').rating, 1225);
});

test('el gemelo solo repite aperturas que el alumno jugó', () => {
  const nodos = repertorioPropio(analisis);
  for (const cuentas of Object.values(nodos)) assert.ok(Object.values(cuentas).every((veces) => veces > 0));
  const blancas = analisis.filter(({ color }) => color === 'w');
  const primeras = nodos[claveDe(INICIO)] ?? {};
  assert.equal(Object.values(primeras).reduce((a, b) => a + b, 0), blancas.length);
});

test('contesta jugadas legales, avisa al regalar una pieza y el ladrón la toma', async () => {
  const bots = new Bots({ motor, abrir: abrirLibro, azar: () => 0.5 });
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
  const juicio = await bots.juzgar(fen, 'f3g5', 40);
  assert.equal(juicio.aviso.tema, 'colgada');
  assert.match(juicio.aviso.texto, /knight/);
  const { after: despues } = new Chess(fen).move('Ng5');
  const respuesta = await bots.mover({ rating: 600, estilo: {}, castiga: true, libro: 'nivel' }, { fen: despues, previas: ['f3g5'], numero: 40, regalo: true, analisis: [] });
  assert.equal(respuesta.uci, 'd8g5');
  const buena = await bots.juzgar(fen, 'f1c4', 40);
  assert.equal(buena.aviso, null);
});

test('reconoce el final de la partida', () => {
  assert.equal(finDe(INICIO), null);
  assert.equal(finDe('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'), 'b');
  assert.equal(finDe('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'), 'tablas');
  assert.equal(finDe(INICIO, true), 'tablas');
});

test('el bot nunca sortea una captura al paso que ya no se puede', async () => {
  const tablero = new Chess();
  for (const san of ['e4', 'd5', 'e5', 'e6']) tablero.move(san);
  assert.ok(abrirLibro().jugadas(tablero.fen(), 0).some(({ uci }) => uci === 'e5d6'));
  for (let i = 0; i < 50; i += 1) {
    const sorteo = new Bots({ motor: { analizar: async () => [{ cp: 0, mate: null, pv: [] }] }, abrir: abrirLibro, azar: () => (i + 0.5) / 50 });
    const { san } = await sorteo.mover({ rating: 600 }, { fen: tablero.fen(), previas: [], numero: 4, analisis: [] });
    assert.ok(tablero.moves().includes(san), san);
  }
});

test('ahogar al rival con la partida ganada es un error grave, y el mate sigue siendo lo mejor', async () => {
  const juez = new Bots({ motor, abrir: abrirLibro });
  const ahogado = await juez.juzgar('k7/8/1K6/8/8/8/8/2Q5 w - - 0 60', 'c1c7', 100);
  assert.equal(ahogado.clase, 'grave');
  assert.match(ahogado.aviso.texto, /draw/);
  assert.ok(ahogado.aviso.mejor.san);
  assert.deepEqual(await juez.juzgar('k7/8/1K6/8/8/8/8/2Q5 w - - 0 60', 'c1c8', 100), { clase: 'mejor', perdida: 0, aviso: null });
});

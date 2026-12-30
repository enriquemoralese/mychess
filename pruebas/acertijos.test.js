import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Acertijos, convertir } from '../lib/acertijos.js';
import { ErrorChesscom } from '../lib/chesscom.js';

const FEN = '1b1q1r2/pp3bp1/2p1p1p1/P1Nn2k1/1P6/3R4/2P1B1PP/5RK1 w - - 0 16';
const OTRO_FEN = '2r3k1/p1r2pp1/1q2pn1p/4n3/1PBR3B/P7/2Q2PPP/2NR2K1 w - - 0 1';
const HOY = Date.parse('2026-12-29T12:00:00Z');

const crudo = (cambios = {}) => ({ title: 'Spin', url: 'https://www.chess.com/daily/2026-12-29', publish_time: Date.parse('2026-12-29T08:00:00Z') / 1000, fen: FEN, pgn: `[Result "1-0"]\n[FEN "${FEN}"]\n\n16. Ne4+ Kh6 17. Rh3+ Qh4 18. Rxh4# 1-0`, ...cambios });
const otroCrudo = crudo({ fen: OTRO_FEN, pgn: '[Result "*"]\r\n[FEN "x"]\r\n\r\n1. Rd8+ Ne8 2. Qa4\r\n*' });
const sanes = (pgn, fen = FEN) => convertir(crudo({ pgn, fen }))?.pasos.map(({ san }) => san);

function falso(...respuestas) {
  const pedidas = [];
  const buscar = async (direccion) => {
    pedidas.push(direccion);
    return Response.json(respuestas.length > 1 ? respuestas.shift() : respuestas[0]);
  };
  return { buscar, pedidas };
}

test('convierte la solución jugada por jugada desde la posición', () => {
  const acertijo = convertir(crudo());
  assert.equal(acertijo.color, 'w');
  assert.equal(acertijo.titulo, 'Spin');
  assert.equal(acertijo.fecha, Date.parse('2026-12-29T08:00:00Z'));
  assert.deepEqual(acertijo.pasos.map(({ uci }) => uci), ['c5e4', 'g5h6', 'd3h3', 'd8h4', 'h3h4']);
  assert.match(acertijo.pasos[0].fen, / b /);
});

test('ignora saltos de Windows, variantes, comentarios, anotaciones y resultado abierto', () => {
  assert.deepEqual(convertir(otroCrudo).pasos.map(({ san }) => san), ['Rd8+', 'Ne8', 'Qa4']);
  assert.deepEqual(sanes('16. Ne4+! {a (note) here} (16. Rg3+ Kf6 (16... Kh4)) Kh6 $1 ; rest\r\n17. Rh3+?! *'), ['Ne4+', 'Kh6', 'Rh3+']);
});

test('recorta la solución que termina en jugada del rival', () => {
  assert.deepEqual(sanes('16. Ne4+ Kh6 *'), ['Ne4+']);
});

test('descarta un pgn vacío, ilegal o una posición inválida', () => {
  for (const cambios of [{ pgn: '' }, { pgn: '[Result "*"]\n\n*' }, { pgn: '1. Qxh8' }, { pgn: '16. -- Kh6' }, { pgn: undefined }, { fen: 'nada' }]) assert.equal(convertir(crudo(cambios)), null);
});

test('solo enlaza a Chess.com', () => {
  assert.equal(convertir(crudo({ url: 'javascript:alert(1)' })).url, null);
  assert.equal(convertir(crudo({ url: 'https://chess.com.example/x' })).url, null);
});

test('el diario se guarda hasta que cambia el día', async () => {
  let ahora = HOY;
  const { buscar, pedidas } = falso(crudo());
  const acertijos = new Acertijos({ buscar, reloj: () => ahora });
  await acertijos.traer(false);
  ahora += 8 * 3_600_000;
  await acertijos.traer(false);
  assert.equal(pedidas.length, 1);
  ahora += 6 * 3_600_000;
  await acertijos.traer(false);
  assert.equal(pedidas.length, 2);
});

test('si Chess.com aún da el diario de ayer, lo vuelve a pedir tras una hora', async () => {
  let ahora = Date.parse('2026-12-30T01:00:00Z');
  const { buscar, pedidas } = falso(crudo());
  const acertijos = new Acertijos({ buscar, reloj: () => ahora });
  await acertijos.traer(false);
  ahora += 60_000;
  await acertijos.traer(false);
  assert.equal(pedidas.length, 1);
  ahora += 3_600_000;
  await acertijos.traer(false);
  assert.equal(pedidas.length, 2);
});

test('un diario que no se puede jugar da un error claro', async () => {
  const acertijos = new Acertijos({ ...falso(crudo({ pgn: '' })), reloj: () => HOY });
  await assert.rejects(acertijos.traer(false), ErrorChesscom);
});

test('al azar salta los inválidos y no repite el anterior', async () => {
  const { buscar, pedidas } = falso(crudo({ pgn: '' }), crudo(), crudo(), otroCrudo);
  const acertijos = new Acertijos({ buscar, reloj: () => HOY });
  assert.equal((await acertijos.traer(true)).fen, FEN);
  assert.equal((await acertijos.traer(true)).fen, OTRO_FEN);
  assert.equal(pedidas.length, 4);
});

test('al azar se rinde tras tres intentos', async () => {
  const { buscar, pedidas } = falso(crudo({ pgn: '' }));
  await assert.rejects(new Acertijos({ buscar }).traer(true), /^ErrorChesscom|No new puzzle/);
  assert.equal(pedidas.length, 3);
});

test('si falla la nueva consulta, sigue el diario que ya tenía ese día', async () => {
  let ahora = Date.parse('2026-12-30T01:00:00Z');
  let caido = false;
  const acertijos = new Acertijos({ buscar: async () => (caido ? Promise.reject(new Error('sin red')) : Response.json(crudo())), reloj: () => ahora });
  const primero = await acertijos.traer(false);
  caido = true;
  ahora += 2 * 3_600_000;
  assert.equal(await acertijos.traer(false), primero);
  ahora += 24 * 3_600_000;
  await assert.rejects(acertijos.traer(false), ErrorChesscom);
});

test('una respuesta rara de Chess.com da un aviso que habla del acertijo', async () => {
  for (const respuesta of [() => new Response('<html>'), () => Response.json({}, { status: 500 }), () => Response.json({}, { status: 404 })]) {
    const acertijos = new Acertijos({ buscar: async () => respuesta(), reloj: () => HOY });
    await assert.rejects(acertijos.traer(false), { name: 'Error', message: 'Chess.com couldn\'t send a puzzle. Try again later.' });
    await assert.rejects(acertijos.traer(true), ErrorChesscom);
  }
});
